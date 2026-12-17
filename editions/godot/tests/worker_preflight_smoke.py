"""Check worker approvals from another process without writing or running work."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
GODOT = sys.argv[1] if len(sys.argv) > 1 else "godot"


def run(env, script, args):
    cmd = [GODOT, "--headless", "--path", str(PROJECT), "--script", script, "--", *args]
    result = subprocess.run(cmd, env=env, check=True, capture_output=True, text=True, timeout=15)
    assert not result.stderr, result.stderr
    return result.stdout.strip().splitlines()[-1]


def scenario(fixture, edits):
    with tempfile.TemporaryDirectory(prefix="liminal-preflight-") as tmp:
        root = Path(tmp)
        env = {**os.environ, **{key: tmp for key in
                               ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        assert run(env, "res://tests/worker_stage_smoke.gd",
                   ["--worker-stage-fixture", fixture]) == "GODOT_HANDOFF_STAGED"
        profile, = root.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        for state, edit in edits:
            if edit:
                data = json.loads(profile.read_bytes())
                edit(data)
                profile.write_text(json.dumps(data))
            original = profile.read_bytes()
            fingerprint = profile.stat().st_mtime_ns
            reply = json.loads(run(env, "res://src/runtime_status.gd", ["--worker-preflight"]))
            if state == "not_due":
                assert reply.pop("retry_after") in range(1, 301)
            assert reply == {"version": 1, "operation": "worker_preflight", "state": state}, reply
            assert profile.read_bytes() == original and profile.stat().st_mtime_ns == fingerprint
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()


def alter_times(data, delta):
    ticket = data["worker_handoff"]
    now = time.time()
    ticket.update(at=now + delta, not_before=now + delta, expires=now + delta + 600)


if __name__ == "__main__":
    scenario("--plain-fixture", [
        ("ready_for_worker_check", None),
        ("approval_changed", lambda d: d["notes"].update({"Worker fixture": "Changed"})),
        ("invalid_or_expired", lambda d: alter_times(d, -601)),
    ])
    scenario("--stop-fixture", [("not_due", None)])
    scenario("--custom-worker-revoked-fixture", [("approval_changed", None)])
    print("GODOT_WORKER_PREFLIGHT_OK")
