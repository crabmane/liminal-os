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
        result = json.loads(call(client, env, 0 if offline else 1))
        if offline:
            assert result == {"version": 1, "ok": True, "task": 1, "state": "done"}
            stored = json.loads(profile.read_bytes())
            assert not stored["worker_handoff"] and not stored["crew_chat"]
            task = stored["workbench"]["tasks"][0]
            assert task["state"] == "done" and task["result"]["draft_passed"] is True
            original = profile.read_bytes()
        else:
            assert result == {"version": 1, "ok": False, "state": "refused_or_unsaved"}
        assert json.loads(call(client, env, 1))["state"] == "refused_or_unsaved"
        assert profile.read_bytes() == original
        assert not profile.with_name(profile.name + ".writer").exists()
print("GODOT_NODE_ARCADE_WORKER_OK")
