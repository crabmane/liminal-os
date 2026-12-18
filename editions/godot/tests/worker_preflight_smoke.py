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
            summary = json.loads(run(env, "res://src/runtime_status.gd", ["--core-summary"]))
            assert summary == {"version": 1, "operation": "core_summary", "edition": "godot",
                               "available": True, "dispatch_paused": False,
                               "tasks": {"queued": 1, "running": 0, "waiting": 0, "done": 0,
                                         "failed": 0, "cancelled": 0, "other": 0}}, summary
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
    scenario("--revoked-fixture", [("no_ticket", None)])
    scenario("--archive-revoked-fixture", [("no_ticket", None)])
    scenario("--legacy-disabled-fixture", [("no_ticket", None)])
    scenario("--custom-worker-revoked-fixture", [("approval_changed", None)])
    with tempfile.TemporaryDirectory(prefix="liminal-core-summary-") as tmp:
        root = Path(tmp)
        env = {**os.environ, **{key: tmp for key in
                               ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        run(env, "res://tests/worker_stage_smoke.gd", ["--worker-stage-fixture"])
        profile, = root.rglob("colony-v1.json")
        profile.write_bytes(b'not-json')
        reply = json.loads(run(env, "res://src/runtime_status.gd", ["--core-summary"]))
        assert reply == {"version": 1, "operation": "core_summary", "edition": "godot",
                         "available": False, "dispatch_paused": None, "tasks": None}, reply
        assert profile.read_bytes() == b'not-json'
        trace = json.loads(run(env, "res://src/runtime_status.gd", ["--task-trace", "1"]))
        assert trace == {"version": 1, "operation": "task_trace", "edition": "godot",
                         "available": False, "state": None, "recent": []}
        bad_args = [GODOT, "--headless", "--path", str(PROJECT), "--script",
                    "res://src/runtime_status.gd", "--", "--task-trace", "1x"]
        invalid = subprocess.run(bad_args, env=env, capture_output=True, text=True, timeout=15)
        assert invalid.returncode == 2 and profile.read_bytes() == b'not-json'
        assert not profile.with_name(profile.name + ".writer").exists()

    for variant in ("run", "edited", "expired", "paused", "revoked"):
        with tempfile.TemporaryDirectory(prefix="liminal-offline-handoff-") as tmp:
            env = {**os.environ, **{key: tmp for key in
                                   ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
            assert run(env, "res://tests/worker_stage_smoke.gd",
                       ["--worker-stage-fixture", "--offline-fixture"]) == "GODOT_HANDOFF_STAGED"
            path, = Path(tmp).rglob("colony-v1.json")
            before = json.loads(path.read_bytes())
            ticket = before["worker_handoff"]
            assert set(ticket) == {"version", "id", "task_proof", "at", "expires"}
            assert ticket["version"] == 3
            if variant == "edited":
                before["workbench"]["tasks"][0]["title"] = "Edited after approval"
                path.write_text(json.dumps(before))
            elif variant == "expired":
                at = time.time() - 601
                ticket.update(at=at, expires=at + 600)
                path.write_text(json.dumps(before))
            elif variant == "paused":
                before["workbench"]["paused"] = True
                path.write_text(json.dumps(before))
            elif variant == "revoked":
                run(env, "res://tests/worker_stage_smoke.gd",
                    ["--worker-stage-fixture", "--revoke-only"])
            expected = {"run": "ready_for_worker_check", "edited": "approval_changed",
                        "expired": "invalid_or_expired", "paused": "paused", "revoked": "no_ticket"}[variant]
            assert json.loads(run(env, "res://src/runtime_status.gd", ["--worker-preflight"]))["state"] == expected
            cmd = [GODOT, "--headless", "--path", str(PROJECT), "--script",
                   "res://src/worker_once.gd", "--", "--worker-once"]
            result = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=15)
            assert not result.stderr, result.stderr
            reply = json.loads(result.stdout.strip().splitlines()[-1])
            after = json.loads(path.read_bytes())
            row = after["workbench"]["tasks"][0]
            assert (after["worker_handoff"] == ticket if variant == "paused"
                    else not after["worker_handoff"])
            assert not after["crew_chat"] and not after["notes"]
            assert not path.with_name(path.name + ".writer").exists()
            if variant == "run":
                assert result.returncode == 0 and reply == {"version": 1, "ok": True,
                                                          "state": "done", "task": 1}
                assert row["state"] == "done" and row["result"]["draft_passed"] is True
                assert row["result"]["original_passed"] is False
            else:
                assert result.returncode == 1 and reply["ok"] is False and row["state"] == "queued"
            original = path.read_bytes()
            trace = json.loads(run(env, "res://src/runtime_status.gd", ["--task-trace", "1"]))
            assert trace == {"version": 1, "operation": "task_trace", "edition": "godot",
                             "available": True, "state": row["state"],
                             "recent": ["queued", "done"] if variant == "run" else ["queued"]}, trace
            missing = json.loads(run(env, "res://src/runtime_status.gd", ["--task-trace", "999"]))
            assert missing == {"version": 1, "operation": "task_trace", "edition": "godot",
                               "available": False, "state": None, "recent": []}
            assert path.read_bytes() == original and not path.with_name(path.name + ".writer").exists()
            replay = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=15)
            assert replay.returncode == 1
            assert ("Dispatch is paused" if variant == "paused" else "No approved worker job") in replay.stdout
            assert path.read_bytes() == original, "Replay changed the profile"
    print("GODOT_WORKER_PREFLIGHT_AND_SUMMARY_OK")
    print("GODOT_OFFLINE_WORKER_HANDOFF_OK")
