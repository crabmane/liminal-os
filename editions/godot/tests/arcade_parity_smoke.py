"""Run one approved Arcade sample through each entry point and compare what was saved.

Three disposable profiles queue the same sample through the desktop scene's own form.
One is approved and run in the desktop, one is handed to the Godot one-shot worker and
one to the repository's Node client. Each is a separate process. The bundled sample
uses no model, network, shell or user file. A separate profile checks that a
Node-completed task unblocks a second task without granting it permission to run.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
NODE_CLIENT = PROJECT.parent.parent / "scripts" / "run-arcade-worker.js"
TITLE = "Entry point parity sample"
ENTRY_POINTS = ("desktop", "worker", "node")


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]

    def process(command, env, code):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        return result

    def last_line(command, env, code=0):
        result = process(command, env, code)
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage):
        result = process(engine + ["res://tests/arcade_parity_stage.gd", "--",
                                   "--arcade-parity-stage", stage], env, 0)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert f"ARCADE_PARITY_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def summary(queued, done):
        return {"version": 1, "operation": "core_summary", "edition": "godot", "available": True,
                "dispatch_paused": False,
                "tasks": {"queued": queued, "running": 0, "waiting": 0, "done": done,
                          "failed": 0, "cancelled": 0, "other": 0}}

    def trace(state, recent):
        return {"version": 1, "operation": "task_trace", "edition": "godot",
                "available": True, "state": state, "recent": recent}

    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]
    client = ["node", str(NODE_CLIENT)]
    saved = {}
    proofs = {}
    with tempfile.TemporaryDirectory(prefix="liminal-arcade-parity-") as tmp:
        root = Path(tmp)
        bindir = root / "bin"
        bindir.mkdir()
        (bindir / "godot").symlink_to(godot)
        for entry in ENTRY_POINTS:
            home = root / entry
            home.mkdir()
            env = dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ["PATH"])
            env.update({key: str(home) for key in
                        ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

            def unchanged(action, before):
                stamp = profile.stat().st_mtime_ns
                value = action()
                assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, entry
                assert not lock.exists() and not profile.with_suffix(".json.tmp").exists(), entry
                return value

            # Queue through the desktop's own form. Nothing has run or been approved yet.
            desktop(env, "queue")
            profile, = home.rglob("colony-v1.json")
            lock = profile.with_name(profile.name + ".writer")
            queued = profile.read_bytes()
            stored = json.loads(queued)
            row, = stored["workbench"]["tasks"]
            assert (row["title"], row["recipe"], row["crew"], row["state"], row["result"]) == (
                TITLE, "fixture", "June", "queued", {}), row
            assert not stored["worker_handoff"] and not stored["notes"] and not stored["crew_chat"]
            assert unchanged(lambda: observe(env, "--task-trace", "1"), queued) == trace("queued", ["queued"])
            assert unchanged(lambda: observe(env, "--core-summary"), queued) == summary(1, 0)
            # With no approval saved, neither worker entry point may start the queued task.
            assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1), queued)
            assert json.loads(unchanged(lambda: last_line(client, env, 1), queued)) == {
                "version": 1, "ok": False, "state": "refused_or_unsaved"}

            if entry == "desktop":
                desktop(env, "run")
            else:
                desktop(env, "handoff")
                staged = profile.read_bytes()
                stored = json.loads(staged)
                ticket = stored["worker_handoff"]
                assert set(ticket) == {"version", "id", "task_proof", "at", "expires"}, ticket
                assert ticket["version"] == 3 and ticket["id"] == 1
                assert stored["workbench"] == json.loads(queued)["workbench"], "Staging changed the board"
                proofs[entry] = ticket["task_proof"]
                assert unchanged(lambda: observe(env, "--task-trace", "1"), staged) == trace("queued", ["queued"])
                if entry == "worker":
                    assert unchanged(lambda: observe(env, "--worker-preflight"), staged) == {
                        "version": 1, "operation": "worker_preflight", "state": "ready_for_worker_check"}
                    reply = json.loads(last_line(worker, env))
                else:
                    assert json.loads(unchanged(lambda: last_line(client + ["--preflight"], env), staged)) == {
                        "version": 1, "ok": True, "operation": "arcade_preflight",
                        "state": "ready_for_worker_check"}
                    reply = json.loads(last_line(client, env))
                assert reply == {"version": 1, "ok": True, "task": 1, "state": "done"}, reply

            finished = profile.read_bytes()
            stored = json.loads(finished)
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists(), entry
            assert not stored["worker_handoff"] and not stored["notes"] and not stored["crew_chat"]
            row, = stored["workbench"]["tasks"]
            result = dict(row["result"])
            # The completion time is the only field allowed to differ between entry points.
            assert isinstance(result.pop("at"), str) and row["state"] == "done", row
            saved[entry] = {
                "task": {**row, "result": result},
                "events": [(event["id"], event["action"]) for event in stored["workbench"]["events"]],
                "next": stored["workbench"]["next"],
                "paused": stored["workbench"]["paused"],
                "trace": unchanged(lambda: observe(env, "--task-trace", "1"), finished),
                "summary": unchanged(lambda: observe(env, "--core-summary"), finished),
            }
            # A finished task is closed at every entry point, whichever one finished it.
            assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1), finished)
            assert json.loads(unchanged(lambda: last_line(client, env, 1), finished)) == {
                "version": 1, "ok": False, "state": "refused_or_unsaved"}
            assert json.loads(unchanged(lambda: last_line(client + ["--preflight"], env), finished)) == {
                "version": 1, "ok": True, "operation": "arcade_preflight", "state": "no_ticket"}
            unchanged(lambda: desktop(env, "reopen"), finished)

        # A separate two-task profile exercises the transition from a blocked
        # desktop task to one enabled by a predecessor completed through Node.
        entry = "dependent"
        home = root / entry
        home.mkdir()
        env = dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ["PATH"])
        env.update({key: str(home) for key in
                    ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "queue")
        desktop(env, "queue-followup")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        initial = profile.read_bytes()
        followup_before = json.loads(initial)["workbench"]["tasks"][1]
        assert (followup_before["id"], followup_before["after"], followup_before["crew"],
                followup_before["state"], followup_before["result"]) == (2, 1, "Kit", "queued", {})
        unchanged(lambda: desktop(env, "followup-blocked"), initial)
        desktop(env, "handoff")
        staged = profile.read_bytes()
        assert json.loads(staged)["worker_handoff"]["id"] == 1
        unchanged(lambda: desktop(env, "followup-blocked"), staged)
        assert json.loads(last_line(client, env)) == {"version": 1, "ok": True, "task": 1, "state": "done"}
        waiting = profile.read_bytes()
        after_parent = json.loads(waiting)
        assert not after_parent["worker_handoff"]
        assert after_parent["workbench"]["tasks"][1] == followup_before
        assert unchanged(lambda: observe(env, "--core-summary"), waiting) == summary(1, 1)
        unchanged(lambda: desktop(env, "reopen"), waiting)
        assert json.loads(unchanged(lambda: last_line(client, env, 1), waiting)) == {
            "version": 1, "ok": False, "state": "refused_or_unsaved"}

        desktop(env, "run-followup")
        finished = profile.read_bytes()
        final = json.loads(finished)
        parent, followup = final["workbench"]["tasks"]
        assert parent == after_parent["workbench"]["tasks"][0] and parent["state"] == "done"
        assert {**followup, "state": "queued", "result": {}} == followup_before
        assert followup["state"] == "done" and followup["result"]["draft_passed"] is True
        assert [(event["id"], event["action"]) for event in final["workbench"]["events"]] == [
            (1, "queued"), (2, "queued"), (1, "completed"), (2, "completed")]
        assert not final["worker_handoff"] and not final["notes"] and not final["crew_chat"]
        unchanged(lambda: desktop(env, "reopen-followup"), finished)
        assert unchanged(lambda: observe(env, "--core-summary"), finished) == summary(0, 2)
        assert json.loads(unchanged(lambda: last_line(client + ["--trace-task", "2"], env), finished)) == {
            **trace("done", ["queued", "done"]), "ok": True}

    reference = saved["desktop"]
    assert reference["task"]["result"] == {
        "kind": "Scoped offline fixture (not AI)",
        "original": "[Opening guide](docs/missing.md)", "draft": "[Opening guide](docs/opening.md)",
        "original_passed": False, "draft_passed": True,
        "approval": reference["task"]["result"]["approval"]}, reference
    assert len(reference["task"]["result"]["approval"]) == 64
    assert reference["events"] == [(1, "queued"), (1, "completed")], reference["events"]
    assert reference["trace"] == trace("done", ["queued", "done"]), reference["trace"]
    assert reference["summary"] == summary(0, 1), reference["summary"]
    for entry in ("worker", "node"):
        assert saved[entry] == reference, f"{entry} saved a different record than the desktop"
    # Both saved approvals were bound to the same exact task.
    assert proofs["worker"] == proofs["node"] and len(proofs["worker"]) == 64, proofs
    print("GODOT_ARCADE_ENTRY_POINT_PARITY_OK")


if __name__ == "__main__":
    main()
