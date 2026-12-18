"""Exercise the real repository Node client against the real Godot backend."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
NODE_CLIENT = PROJECT.parent.parent / "scripts" / "run-arcade-worker.js"
GODOT = Path(sys.argv[1]).resolve()


def call(command, env, code):
    result = subprocess.run(command, env=env, text=True, capture_output=True, timeout=20)
    assert result.returncode == code, result.stdout + result.stderr
    assert not result.stderr, result.stderr
    return result.stdout.strip().splitlines()[-1]


with tempfile.TemporaryDirectory(prefix="liminal-arcade-bridge-") as tmp:
    root = Path(tmp)
    bindir = root / "bin"
    bindir.mkdir()
    (bindir / "godot").symlink_to(GODOT)
    for offline in (True, False):
        profile_root = root / ("offline" if offline else "model")
        profile_root.mkdir()
        env = dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ["PATH"])
        env.update({key: str(profile_root) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        stage = [str(GODOT), "--headless", "--path", str(PROJECT), "--script",
                 "res://tests/worker_stage_smoke.gd", "--", "--worker-stage-fixture"]
        assert call(stage + (["--offline-fixture"] if offline else []), env, 0) == "GODOT_HANDOFF_STAGED"
        profile, = profile_root.rglob("colony-v1.json")
        original = profile.read_bytes()
        client = ["node", str(NODE_CLIENT)]
        assert json.loads(call(client + ["--worker-once"], env, 1))["state"] == "invalid_options"
        assert profile.read_bytes() == original
        def preflight(expected, before):
            stamp = profile.stat().st_mtime_ns
            reply = json.loads(call(client + ["--preflight"], env, 0))
            assert reply == {"version": 1, "ok": True, "operation": "arcade_preflight",
                             "state": expected}, reply
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp

        def trace(task_id, state, history, before):
            stamp = profile.stat().st_mtime_ns
            reply = json.loads(call(client + ["--trace-task", task_id], env, 0))
            assert reply == {"version": 1, "ok": True, "operation": "task_trace",
                             "edition": "godot", "available": state is not None,
                             "state": state, "recent": history}, reply
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp

        for invalid in [["--trace-task"], ["--trace-task", "01"], ["--trace-task", "1", "--preflight"]]:
            assert json.loads(call(client + invalid, env, 1))["state"] == "invalid_options"
        trace("1", "queued", ["queued"], original)
        trace("999", None, [], original)
        preflight("ready_for_worker_check" if offline else "not_arcade_ticket", original)
        lock = profile.with_name(profile.name + ".writer")
        assert not lock.exists()
        if offline:
            lock.mkdir()
            preflight("writer_present", original)
            trace("1", "queued", ["queued"], original)
            assert lock.is_dir()
            lock.rmdir()
            # Change a field in the disposable profile's task, not the approval.
            stale = json.loads(original)
            stale["workbench"]["tasks"][0]["title"] += " changed"
            profile.write_text(json.dumps(stale))
            preflight("approval_changed", profile.read_bytes())
            profile.write_bytes(original)
        assert not lock.exists()
        result = json.loads(call(client, env, 0 if offline else 1))
        if offline:
            assert result == {"version": 1, "ok": True, "task": 1, "state": "done"}
            stored = json.loads(profile.read_bytes())
            assert not stored["worker_handoff"] and not stored["crew_chat"]
            task = stored["workbench"]["tasks"][0]
            assert task["state"] == "done" and task["result"]["draft_passed"] is True
            original = profile.read_bytes()
            preflight("no_ticket", original)
            trace("1", "done", ["queued", "done"], original)
        else:
            assert result == {"version": 1, "ok": False, "state": "refused_or_unsaved"}
        assert json.loads(call(client, env, 1))["state"] == "refused_or_unsaved"
        assert profile.read_bytes() == original
        assert not profile.with_name(profile.name + ".writer").exists()
        profile.write_bytes(b"not a profile")
        preflight("profile_unavailable", b"not a profile")
        trace("1", None, [], b"not a profile")
        assert not lock.exists()
print("GODOT_NODE_ARCADE_WORKER_OK")
