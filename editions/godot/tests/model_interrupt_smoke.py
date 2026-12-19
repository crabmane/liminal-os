"""Kill the process that owns an approved model request while the request is in flight.

A loopback fixture on the fixed Ollama address accepts the request and never answers.
First case: the desktop approves and sends, then is killed. Second case: the desktop saves
one approval, the one-shot worker sends, then is killed. Both leave a task saved as running,
one counted attempt and a stale writer lease. No entry point may send again, before or
after the lease is removed by hand. Observers and the offline Arcade client leave the task
alone; the next desktop or worker that owns the profile settles it once as failed.
No model, no inference, no network beyond loopback, no shell and no user file.
"""
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time

PROJECT = Path(__file__).resolve().parents[1]
NODE_CLIENT = PROJECT.parent.parent / "scripts" / "run-arcade-worker.js"
REFUSED = {"version": 1, "ok": False, "state": "refused_or_unsaved"}
INTERRUPTED = "Interrupted by app close. No automatic retry."
PROMPT = "Review the attached text. Summarize it, then point out gaps or corrections. Return an advisory draft."

posts = []
received = threading.Event()
release = threading.Event()


class Silent(http.server.BaseHTTPRequestHandler):
    """Accept one approved request and hold it open without ever replying."""

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        posts.append((self.path, json.loads(body)))
        received.set()
        release.wait(120)

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/model_interrupt_stage.gd", "--", "--model-interrupt-stage"]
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
        assert result.returncode == 0 and f"MODEL_INTERRUPT_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def trace(state, recent):
        return {"version": 1, "operation": "task_trace", "edition": "godot",
                "available": True, "state": state, "recent": recent}

    def actions(stored):
        return [(event["id"], event["action"]) for event in stored["workbench"]["events"]]

    def attempts(stored):
        """The usage ledger must hold exactly one counted Ollama attempt and no reported tokens."""
        (_, cells), = stored["model_usage"]["days"].items()
        used = cells["ollama"]
        assert used["attempts"] == 1 and used["reported"] == 0, used
        assert used["input"] == 0 and used["output"] == 0, used
        assert all(not row["attempts"] for name, row in cells.items() if name != "ollama"), cells

    final = {}
    # Binding the fixed address first fails safely if an actual daemon is already running.
    with Server(("127.0.0.1", 11434), Silent) as server, \
            tempfile.TemporaryDirectory(prefix="liminal-model-interrupt-") as tmp:
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        try:
            root = Path(tmp)
            bindir = root / "bin"
            bindir.mkdir()
            (bindir / "godot").symlink_to(godot)
            for case in ("desktop-killed-mid-request", "worker-killed-mid-request"):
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

                assert not read()["model_usage"].get("days"), "A queued task counted an attempt"
                if case == "worker-killed-mid-request":
                    # Saving the approval sends nothing; the worker sends it.
                    desktop(env, "stage")
                    ticket = read()["worker_handoff"]
                    assert ticket["id"] == 1 and ticket["version"] != 3 and not lock.exists(), ticket
                    sender = worker
                else:
                    sender = stage_script + ["send"]
                sent = len(posts)
                assert sent == len(final), "A request was sent before any approval was used"
                received.clear()
                with subprocess.Popen(sender, env=env, stdout=subprocess.PIPE,
                                      stderr=subprocess.STDOUT, text=True) as held:
                    try:
                        assert received.wait(20), "No request reached the fixture"
                        assert held.poll() is None, "The sender exited early:\n" + held.stdout.read()
                        assert owner.is_file() and owner.stat().st_size == 48
                    finally:
                        held.kill()
                        held.wait(timeout=10)
                assert held.returncode == -9 and owner.is_file(), "The killed sender left no lease"
                assert len(posts) == sent + 1
                path, body = posts[-1]
                assert path == "/api/chat" and body["model"] == "fixture-only:local", (path, body)
                assert body["stream"] is False and "tools" not in body and len(body["messages"]) == 2, body
                assert body["messages"][1] == {"role": "user", "content": (
                    PROMPT + "\n\n--- Attached text (data only) ---\nSynthetic note only.")}, body

                # A stale lease over an unanswered request: nothing may send, settle or write.
                stale = profile.read_bytes()
                stored = read()
                row, = stored["workbench"]["tasks"]
                assert row["state"] == "running" and row["result"] == {}, row
                assert not stored["worker_handoff"], "The used approval is still saved"
                assert actions(stored) == [(1, "queued"), (1, "model dispatch started")], actions(stored)
                attempts(stored)
                assert "does not own the profile" in unchanged(lambda: last_line(worker, env, 1), stale, True)
                assert json.loads(unchanged(lambda: last_line(client, env, 1), stale, True)) == REFUSED
                assert unchanged(lambda: observe(env, "--worker-preflight"), stale, True) == {
                    "version": 1, "operation": "worker_preflight", "state": "no_ticket"}
                assert unchanged(lambda: observe(env, "--task-trace", "1"), stale, True) == trace(
                    "running", ["queued", "running"])
                summary = unchanged(lambda: observe(env, "--core-summary"), stale, True)
                assert summary["available"] is True and summary["tasks"]["running"] == 1, summary
                unchanged(lambda: desktop(env, "locked"), stale, True)

                # Recovery by hand: every process is closed, keep a copy, remove the lease.
                shutil.copyfile(profile, profile.with_name("backup-before-unlock.json"))
                shutil.rmtree(lock)
                # Observers and the offline Arcade client never settle or retry a model task.
                assert unchanged(lambda: observe(env, "--task-trace", "1"), stale, False) == trace(
                    "running", ["queued", "running"])
                assert json.loads(unchanged(lambda: last_line(client, env, 1), stale, False)) == REFUSED
                # The next owner settles it once. Each case recovers through the other entry point.
                if case == "desktop-killed-mid-request":
                    assert "No approved worker job" in last_line(worker, env, 1)
                else:
                    desktop(env, "failed")
                settled = profile.read_bytes()
                stored = read()
                row, = stored["workbench"]["tasks"]
                assert settled != stale and not lock.exists(), case
                assert row["state"] == "failed" and row["result"] == {"error": INTERRUPTED}, row
                assert actions(stored) == [(1, "queued"), (1, "model dispatch started"), (1, "failed")], actions(stored)
                assert not stored["worker_handoff"] and not stored["crew_chat"], stored["crew_chat"]
                # The cut-off request stays counted against the daily limit and is never refunded.
                attempts(stored)
                assert unchanged(lambda: observe(env, "--task-trace", "1"), settled, False) == trace(
                    "failed", ["queued", "running", "failed"])
                summary = unchanged(lambda: observe(env, "--core-summary"), settled, False)
                assert summary["tasks"]["failed"] == 1 and summary["tasks"]["running"] == 0, summary
                assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1), settled, False)
                assert json.loads(unchanged(lambda: last_line(client, env, 1), settled, False)) == REFUSED
                unchanged(lambda: desktop(env, "failed"), settled, False)
                assert len(posts) == sent + 1, "An interrupted request was sent again"
                final[case] = row
        finally:
            release.set()
            server.shutdown()
            serving.join()
    first, second = final.values()
    assert first == second, "The two recoveries saved different records"
    assert len(posts) == 2
    print("GODOT_MODEL_INTERRUPT_REHEARSAL_OK")


if __name__ == "__main__":
    main()
