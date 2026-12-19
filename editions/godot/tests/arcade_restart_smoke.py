"""Kill the process that owns the profile at two points of an Arcade handoff, then recover.

First case: the desktop is killed right after it saves the approval. Second case: a
stand-in for the worker removes the saved approval, as the real worker does first, and
is killed before anything runs. Both leave a stale writer lease behind. While it exists
no entry point may run or change anything. After it is removed by hand, a still-valid
approval runs exactly once, and a removed approval is never retried: the task stays
queued until the desktop saves a fresh one. No model, network, shell or user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
NODE_CLIENT = PROJECT.parent.parent / "scripts" / "run-arcade-worker.js"
REFUSED = {"version": 1, "ok": False, "state": "refused_or_unsaved"}
DONE = {"version": 1, "ok": True, "task": 1, "state": "done"}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/arcade_parity_stage.gd", "--", "--arcade-parity-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]
    client = ["node", str(NODE_CLIENT)]

    def last_line(command, env, code=0):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True,
                                text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"ARCADE_PARITY_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def trace(state, recent):
        return {"version": 1, "operation": "task_trace", "edition": "godot",
                "available": True, "state": state, "recent": recent}

    def preflight(operation, state):
        return {"version": 1, "operation": operation, "state": state}

    final = {}
    with tempfile.TemporaryDirectory(prefix="liminal-arcade-restart-") as tmp:
        root = Path(tmp)
        bindir = root / "bin"
        bindir.mkdir()
        (bindir / "godot").symlink_to(godot)
        for case in ("desktop-killed-after-approval", "worker-killed-after-consuming"):
            home = root / case
            home.mkdir()
            env = dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ["PATH"])
            env.update({key: str(home) for key in
                        ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
            desktop(env, "queue")
            profile, = home.rglob("colony-v1.json")
            lock = profile.with_name(profile.name + ".writer")
            owner = lock / "owner"

            def read():
                return json.loads(profile.read_bytes())

            def unchanged(action, before, locked):
                stamp = profile.stat().st_mtime_ns
                value = action()
                assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, case
                assert owner.is_file() == locked and lock.exists() == locked, case
                assert not profile.with_suffix(".json.tmp").exists(), case
                return value

            def kill_owner(stage, ready):
                """Start a stage that keeps the profile, wait for its save, then SIGKILL it."""
                with subprocess.Popen(stage_script + [stage], env=env, stdout=subprocess.PIPE,
                                      stderr=subprocess.STDOUT, text=True) as held:
                    try:
                        deadline = time.monotonic() + 20
                        while time.monotonic() < deadline and held.poll() is None:
                            if owner.is_file() and owner.stat().st_size == 48 and ready(read()):
                                break
                            time.sleep(.025)
                        assert held.poll() is None, "The stage exited early:\n" + held.stdout.read()
                        assert owner.is_file() and ready(read()), "The stage never saved its step"
                    finally:
                        held.kill()
                        held.wait(timeout=10)
                assert held.returncode == -9 and owner.is_file(), "The killed owner left no lease"

            if case == "desktop-killed-after-approval":
                kill_owner("hold", lambda saved: bool(saved["worker_handoff"]))
            else:
                desktop(env, "handoff")
                first_proof = read()["worker_handoff"]["task_proof"]
                assert not lock.exists()
                kill_owner("consume", lambda saved: not saved["worker_handoff"])

            # A stale lease: nothing may run, change the profile or remove the lease.
            stale = profile.read_bytes()
            stored = read()
            row, = stored["workbench"]["tasks"]
            assert row["state"] == "queued" and row["result"] == {}, row
            ticket = stored["worker_handoff"]
            if case == "desktop-killed-after-approval":
                assert ticket["version"] == 3 and ticket["id"] == 1, ticket
                expected = "writer_present"
            else:
                assert ticket == {}, "The interrupted worker's approval was not consumed"
                expected = "no_ticket"
            assert "does not own the profile" in unchanged(lambda: last_line(worker, env, 1), stale, True)
            assert json.loads(unchanged(lambda: last_line(client, env, 1), stale, True)) == REFUSED
            assert unchanged(lambda: observe(env, "--worker-preflight"), stale, True) == preflight(
                "worker_preflight", expected)
            assert json.loads(unchanged(lambda: last_line(client + ["--preflight"], env), stale, True)) == {
                "version": 1, "ok": True, "operation": "arcade_preflight", "state": expected}
            assert unchanged(lambda: observe(env, "--task-trace", "1"), stale, True) == trace("queued", ["queued"])
            # A second desktop can open the task, but its revoke or run button saves nothing.
            unchanged(lambda: desktop(env, "locked"), stale, True)

            # The documented recovery: every process is closed, keep a copy, remove the lease by hand.
            shutil.copyfile(profile, profile.with_name("backup-before-unlock.json"))
            shutil.rmtree(lock)
            if case == "desktop-killed-after-approval":
                # The approval is still inside its ten minutes and was never used: it runs once.
                assert unchanged(lambda: observe(env, "--worker-preflight"), stale, False) == preflight(
                    "worker_preflight", "ready_for_worker_check")
                assert json.loads(last_line(client, env)) == DONE
            else:
                # The approval is gone. Nothing retries; the task waits for a fresh approval.
                assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1), stale, False)
                assert json.loads(unchanged(lambda: last_line(client, env, 1), stale, False)) == REFUSED
                assert unchanged(lambda: observe(env, "--task-trace", "1"), stale, False) == trace(
                    "queued", ["queued"])
                unchanged(lambda: desktop(env, "fresh"), stale, False)
                desktop(env, "handoff")
                renewed = read()["worker_handoff"]
                assert renewed["task_proof"] == first_proof and renewed["version"] == 3, renewed
                assert json.loads(last_line(worker, env)) == DONE

            finished = profile.read_bytes()
            stored = read()
            assert not lock.exists() and not stored["worker_handoff"], case
            row, = stored["workbench"]["tasks"]
            result = dict(row["result"])
            assert isinstance(result.pop("at"), str) and row["state"] == "done", row
            assert result["draft_passed"] is True and result["original_passed"] is False, result
            # One queue event and one completion: the sample ran exactly once.
            assert [(event["id"], event["action"]) for event in stored["workbench"]["events"]] == [
                (1, "queued"), (1, "completed")], stored["workbench"]["events"]
            assert unchanged(lambda: observe(env, "--task-trace", "1"), finished, False) == trace(
                "done", ["queued", "done"])
            assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1), finished, False)
            assert json.loads(unchanged(lambda: last_line(client, env, 1), finished, False)) == REFUSED
            unchanged(lambda: desktop(env, "reopen"), finished, False)
            final[case] = {**row, "result": result}
    first, second = final.values()
    assert first == second, "The two recoveries saved different records"
    print("GODOT_ARCADE_RESTART_REHEARSAL_OK")


if __name__ == "__main__":
    main()
