"""Send one approved review task from the desktop and from the one-shot worker; compare.

A loopback fixture on the fixed Ollama address answers each request with a fixed reply
and fixed token counts. In one disposable profile the desktop previews the exact request
and sends it with its approve button. In another the desktop saves one approval and the
one-shot worker sends it. Both must put the same bytes on the wire, save the same task
record and count the same usage. A finished task is never sent again.
No model, no inference, no network beyond loopback, no shell and no user file.
"""
import hashlib
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

PROJECT = Path(__file__).resolve().parents[1]
NODE_CLIENT = PROJECT.parent.parent / "scripts" / "run-arcade-worker.js"
REFUSED = {"version": 1, "ok": False, "state": "refused_or_unsaved"}
DONE = {"version": 1, "ok": True, "task": 1, "state": "done"}
ANSWER = "Loopback protocol verified."
NOTE = "Synthetic note only."
PROMPT = "Review the attached text. Summarize it, then point out gaps or corrections. Return an advisory draft."

posts = []


class Answering(http.server.BaseHTTPRequestHandler):
    """Record the exact request, then return one finished reply with token counts."""

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        posts.append((self.path, self.headers.get("Authorization"), body))
        payload = json.dumps({"done": True, "prompt_eval_count": 7, "eval_count": 3,
                              "message": {"role": "assistant", "content": ANSWER}}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *args):
        pass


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

    saved = {}
    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.HTTPServer(("127.0.0.1", 11434), Answering) as server, \
            tempfile.TemporaryDirectory(prefix="liminal-model-parity-") as tmp:
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        try:
            root = Path(tmp)
            bindir = root / "bin"
            bindir.mkdir()
            (bindir / "godot").symlink_to(godot)
            for entry in ("desktop", "worker"):
                home = root / entry
                home.mkdir()
                env = dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ["PATH"])
                env.update({key: str(home) for key in
                            ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
                desktop(env, "queue")
                profile, = home.rglob("colony-v1.json")
                lock = profile.with_name(profile.name + ".writer")

                def read():
                    return json.loads(profile.read_bytes())

                def unchanged(action, before):
                    stamp = profile.stat().st_mtime_ns
                    value = action()
                    assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, entry
                    assert not lock.exists() and not profile.with_suffix(".json.tmp").exists(), entry
                    return value

                sent = len(posts)
                assert sent == len(saved), "A request was sent before any approval was used"
                assert not read()["model_usage"].get("days"), "A queued task counted an attempt"
                if entry == "desktop":
                    desktop(env, "complete")
                else:
                    # Saving the approval sends and counts nothing; the worker sends it once.
                    desktop(env, "stage")
                    staged = profile.read_bytes()
                    ticket = read()["worker_handoff"]
                    assert ticket["id"] == 1 and ticket["version"] != 3, ticket
                    assert not read()["model_usage"].get("days") and len(posts) == sent
                    assert unchanged(lambda: observe(env, "--worker-preflight"), staged) == {
                        "version": 1, "operation": "worker_preflight", "state": "ready_for_worker_check"}
                    # The offline Arcade client never uses a model approval.
                    assert json.loads(unchanged(lambda: last_line(client, env, 1), staged)) == REFUSED
                    assert json.loads(last_line(worker, env)) == DONE
                assert len(posts) == sent + 1 and not lock.exists(), entry

                finished = profile.read_bytes()
                stored = read()
                row, = stored["workbench"]["tasks"]
                assert row["state"] == "done" and row["recipe"] == "model", row
                assert row["result"] == {
                    "answer": ANSWER, "usage": {"input": 7, "output": 3}, "provider": "ollama",
                    "model": "fixture-only:local",
                    "input_sha256": hashlib.sha256(NOTE.encode("utf-8")).hexdigest()}, row["result"]
                assert [(event["id"], event["action"]) for event in stored["workbench"]["events"]] == [
                    (1, "queued"), (1, "model dispatch started"), (1, "done")], stored["workbench"]["events"]
                (_, cells), = stored["model_usage"]["days"].items()
                assert cells == {"ollama": {"attempts": 1, "reported": 1, "input": 7, "output": 3}}, cells
                # A task reply is not chat history, and the reviewed note is left as it was.
                assert not stored["worker_handoff"] and not stored["crew_chat"], entry
                assert stored["notes"]["Interrupt fixture"] == NOTE, stored["notes"]
                assert unchanged(lambda: observe(env, "--task-trace", "1"), finished) == trace(
                    "done", ["queued", "running", "done"])
                summary = unchanged(lambda: observe(env, "--core-summary"), finished)
                assert summary["tasks"]["done"] == 1 and summary["tasks"]["running"] == 0, summary
                # Nothing is left to send: every entry point refuses and writes nothing.
                assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1), finished)
                assert json.loads(unchanged(lambda: last_line(client, env, 1), finished)) == REFUSED
                unchanged(lambda: desktop(env, "done"), finished)
                assert len(posts) == sent + 1, "A finished task was sent again"
                saved[entry] = {"task": row, "usage": cells, "next": stored["workbench"]["next"],
                                "paused": stored["workbench"]["paused"], "notes": stored["notes"],
                                "agent_policy": stored["agent_policy"]}
        finally:
            server.shutdown()
            serving.join()
    assert saved["desktop"] == saved["worker"], "The desktop and the worker saved different records"
    assert len(posts) == 2 and posts[0] == posts[1], "The worker did not send the request the desktop sends"
    path, authorization, body = posts[0]
    request = json.loads(body)
    assert path == "/api/chat" and authorization is None, (path, authorization)
    assert request["model"] == "fixture-only:local" and request["stream"] is False, request
    assert "tools" not in request and len(request["messages"]) == 2, request
    assert request["messages"][1] == {"role": "user", "content": (
        PROMPT + "\n\n--- Attached text (data only) ---\n" + NOTE)}, request
    print("GODOT_MODEL_TASK_PARITY_OK")


if __name__ == "__main__":
    main()
