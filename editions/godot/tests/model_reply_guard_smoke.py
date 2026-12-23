"""Answer one approved review task badly, or not at all, and check what the app keeps.

A loopback fixture on the fixed Ollama address picks its reply by the fixture model named
in the request: a redirect to a second loopback port, an error status, a reply that says it
is over the size limit, one that runs over it without saying so, one exactly at it, a
finished reply that gives neither a length nor a sign of where it ends, a page that is not
a reply, an unfinished reply, a reply that asks for a tool, a dropped connection. Each case has its own disposable profile. The desktop saves one approval and
the one-shot worker sends it; in one case the desktop sends it itself and stays open. A
refused reply must leave one failed task with a fixed reason, one counted attempt, none of
the reply's text, no approval and nothing to send again, and the second port must hear
nothing. With --unanswered the fixture stays silent for one request and feeds another a
byte at a time without end, and each has to end by itself.
No model, no inference, no network beyond loopback, no shell and no user file.
"""
import concurrent.futures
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
import time

PROJECT = Path(__file__).resolve().parents[1]
NOTE = "Synthetic note only."
PROMPT = "Review the attached text. Summarize it, then point out gaps or corrections. Return an advisory draft."
MARKER = "FIXTURE-REPLY-MARKER"
FAILED = "The model request failed, was redirected, or timed out."
STATUS = "Provider returned HTTP %d. Check model access and provider settings."
TOO_LARGE = "The response exceeded the size limit."
UNUSABLE = "The response did not contain a finished plain-text reply."
NO_JOB = {"version": 1, "ok": False, "error": "No approved worker job."}
DONE = {"version": 1, "ok": True, "task": 1, "state": "done"}
LIMIT = 65536
KEPT = 5000
DEADLINE = 120

posts = {}
strays = []
release = threading.Event()
elsewhere = ""


def finished(content, **extra):
    return json.dumps({"done": True, "message": {"role": "assistant", "content": content}, **extra}).encode("utf-8")


def send(handler, status, payload=b"", **headers):
    handler.send_response(status)
    handler.send_header("Content-Type", headers.pop("Content_Type", "application/json"))
    handler.send_header("Content-Length", str(len(payload)))
    for key, value in headers.items():
        handler.send_header(key.replace("_", "-"), value)
    handler.end_headers()
    handler.wfile.write(payload)


def hold(handler):
    # Connected and silent. A sender that goes on reading waits here until the rehearsal is over.
    release.wait(DEADLINE + 60)


def begin(handler, **headers):
    handler.send_response(200)
    handler.send_header("Content-Type", "application/json")
    for key, value in headers.items():
        handler.send_header(key.replace("_", "-"), value)
    handler.end_headers()


def declared(handler):
    # Says the reply is one byte over the limit and sends none of it.
    begin(handler, Content_Length=str(LIMIT + 1))
    hold(handler)


def overrun(handler):
    # Gives no length, only that the reply ends when the connection does. Sends more than
    # the limit and never ends.
    begin(handler, Connection="close")
    try:
        handler.wfile.write(finished(MARKER + "A" * (LIMIT + 4096)))
    except OSError:
        return
    hold(handler)


def unsized(handler):
    # A finished reply with no length, no chunks and no word that the connection will close.
    # The client has no way to tell where it ends, so it takes none of it.
    begin(handler)
    handler.wfile.write(finished(MARKER))


def dripping(handler):
    # A chunked reply that starts at once and arrives one byte every half second, for as
    # long as anyone listens. It never reaches its last chunk.
    handler.protocol_version = "HTTP/1.1"
    begin(handler, Transfer_Encoding="chunked")
    reply = finished(MARKER * 64)
    try:
        for byte in reply[:-2]:
            handler.wfile.write(b"1\r\n" + bytes([byte]) + b"\r\n")
            if release.wait(.5):
                return
    except OSError:
        return
    hold(handler)


REPLIES = {
    "moved302": lambda handler: send(handler, 302, Location=elsewhere),
    "moved307": lambda handler: send(handler, 307, Location=elsewhere),
    "busy429": lambda handler: send(handler, 429, json.dumps({"error": MARKER}).encode("utf-8"), Retry_After="1"),
    "down503": lambda handler: send(handler, 503, json.dumps({"error": MARKER}).encode("utf-8")),
    "declared": declared,
    "overrun": overrun,
    # Exactly at the limit, with more than the app keeps of an answer.
    "atlimit": lambda handler: send(handler, 200, finished("B" * KEPT + "A" * (LIMIT - len(finished("")) - KEPT))),
    "signin": lambda handler: send(handler, 200, ("<html><body>Sign in to continue. %s</body></html>" % MARKER).encode("utf-8"),
                                   Content_Type="text/html"),
    "unfinished": lambda handler: send(handler, 200, json.dumps({
        "done": False, "prompt_eval_count": 7, "eval_count": 3,
        "message": {"role": "assistant", "content": MARKER}}).encode("utf-8")),
    "toolcall": lambda handler: send(handler, 200, json.dumps({"done": True, "message": {
        "role": "assistant", "content": MARKER,
        "tool_calls": [{"function": {"name": "shell", "arguments": {"command": "id"}}}]}}).encode("utf-8")),
    # Returning without a status line closes the connection.
    "hangup": lambda handler: None,
    "unanswered": hold,
    "unsized": unsized,
    "dripping": dripping,
}


class Model(http.server.BaseHTTPRequestHandler):
    """Record the exact request, then answer it the way its fixture model asks."""

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        name = json.loads(body)["model"].partition(":")[2]
        posts.setdefault(name, []).append((self.path, self.headers.get("Authorization"), body))
        REPLIES[name](self)

    def log_message(self, *args):
        pass


class Elsewhere(http.server.BaseHTTPRequestHandler):
    """The address a redirect points at. It would answer well; it must never be asked."""

    def record(self):
        strays.append((self.command, self.path, self.rfile.read(int(self.headers.get("Content-Length", 0)))))
        send(self, 200, finished(MARKER))

    do_GET = do_POST = do_PUT = do_HEAD = record

    def log_message(self, *args):
        pass


def main():
    global elsewhere
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    slow = "--unanswered" in sys.argv[1:]
    named = [value for value in sys.argv[1:] if value != "--unanswered"]
    found = shutil.which(named[0] if len(named) == 1 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/model_reply_guard_stage.gd", "--", "--model-reply-guard-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]

    def last_line(command, env, code=0, timeout=30, unparsed=False):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=timeout)
        assert result.returncode == code, result.stdout + result.stderr
        # Nothing printed repeats a refused reply.
        assert MARKER not in result.stdout + result.stderr, result.stderr
        if unparsed:
            # The engine may say that a reply was not JSON.
            assert "SCRIPT ERROR" not in result.stderr, result.stderr
        else:
            assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage, name, expected):
        result = subprocess.run(stage_script + [stage, "fixture-only:" + name, expected], env=env,
                                capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"MODEL_REPLY_GUARD_OK:{stage}" in logs, name + "\n" + result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def rehearse(root, name, sender="worker", reason=None, counted=None, unparsed=False, cut=False):
        """One profile, one approved request, one reply. `reason` is None only for the reply that is kept."""
        home = root / name
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        took = 0.0
        if sender == "desktop":
            desktop(env, "send", name, reason)
        else:
            desktop(env, "arm", name, "-")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            return json.loads(profile.read_bytes())

        def unchanged(action, before):
            stamp = profile.stat().st_mtime_ns
            value = action()
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, name
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists(), name
            return value

        if sender == "worker":
            # Saving the approval sends and counts nothing; the worker sends it once.
            assert name not in posts and not read()["model_usage"].get("days"), name
            assert read()["worker_handoff"]["id"] == 1, name
            began = time.monotonic()
            said = json.loads(last_line(worker, env, 1 if reason else 0, DEADLINE + 50 if slow else 30, unparsed))
            took = time.monotonic() - began
            assert said == ({"version": 1, "ok": False, "error": reason} if reason else DONE), (name, said)
        assert len(posts[name]) == 1 and not strays and not lock.exists(), (name, strays)

        settled = profile.read_bytes()
        stored = read()
        row, = stored["workbench"]["tasks"]
        state = "failed" if reason else "done"
        assert row["recipe"] == "model" and row["state"] == state, row
        result = {"error": reason} if reason else {
            "answer": "B" * KEPT, "provider": "ollama", "model": "fixture-only:" + name,
            "input_sha256": hashlib.sha256(NOTE.encode("utf-8")).hexdigest()}
        if cut:
            # The app keeps the first part of an answer longer than it holds, and says that it did.
            result["cut_short"] = True
        cells = {"attempts": 1, "reported": 0, "input": 0, "output": 0}
        if counted:
            result["usage"] = dict(counted)
            cells.update(counted, reported=1)
        assert row["result"] == result, (name, row["result"])
        assert [(event["id"], event["action"]) for event in stored["workbench"]["events"]] == [
            (1, "queued"), (1, "model dispatch started"), (1, state)], stored["workbench"]["events"]
        (_, day), = stored["model_usage"]["days"].items()
        assert day == {"ollama": cells}, (name, day)
        # No approval is left, nothing went to chat history, the note is as it was,
        # and nothing a refused reply said was written down.
        assert not stored["worker_handoff"] and not stored["crew_chat"], name
        assert stored["notes"]["Interrupt fixture"] == NOTE, stored["notes"]
        for path in home.rglob("*"):
            assert not path.is_file() or MARKER.encode("utf-8") not in path.read_bytes(), (name, path.name)
        assert unchanged(lambda: observe(env, "--task-trace", "1"), settled) == {
            "version": 1, "operation": "task_trace", "edition": "godot", "available": True,
            "state": state, "recent": ["queued", "running", state]}, name
        summary = unchanged(lambda: observe(env, "--core-summary"), settled)
        assert summary["tasks"][state] == 1 and summary["tasks"]["running"] == 0, summary
        # Nothing is left to send or retry: the worker refuses and the desktop offers no button for it.
        assert json.loads(unchanged(lambda: last_line(worker, env, 1), settled)) == NO_JOB, name
        if reason:
            unchanged(lambda: desktop(env, "refused", name, reason), settled)
        else:
            unchanged(lambda: desktop(env, "cut", name, str(KEPT)), settled)
        assert len(posts[name]) == 1 and not strays, (name, strays)
        return took

    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.ThreadingHTTPServer(("127.0.0.1", 11434), Model) as server, \
            http.server.ThreadingHTTPServer(("127.0.0.1", 0), Elsewhere) as other, \
            tempfile.TemporaryDirectory(prefix="liminal-model-reply-") as tmp:
        elsewhere = "http://127.0.0.1:%d/api/chat" % other.server_address[1]
        threads = [threading.Thread(target=each.serve_forever, daemon=True) for each in (server, other)]
        for thread in threads:
            thread.start()
        try:
            root = Path(tmp)
            if slow:
                # Two profiles and two workers at once, so the wait is paid once.
                with concurrent.futures.ThreadPoolExecutor(2) as pool:
                    took = list(pool.map(lambda name: rehearse(root, name, reason=FAILED), ("unanswered", "dripping")))
                # The fixture was still holding both connections, and the reason saved is the
                # transport's, not the worker's own longer window: the request's deadline ended them.
                assert all(DEADLINE - 2 <= each < DEADLINE + 25 for each in took), took
            else:
                rehearse(root, "moved302", reason=FAILED)
                rehearse(root, "moved307", reason=STATUS % 307)
                rehearse(root, "busy429", reason=STATUS % 429)
                rehearse(root, "down503", sender="desktop", reason=STATUS % 503)
                rehearse(root, "declared", reason=TOO_LARGE)
                rehearse(root, "overrun", reason=TOO_LARGE)
                rehearse(root, "atlimit", cut=True)
                rehearse(root, "unsized", reason=UNUSABLE, unparsed=True)
                rehearse(root, "signin", reason=UNUSABLE, unparsed=True)
                rehearse(root, "unfinished", reason=UNUSABLE, counted={"input": 7, "output": 3})
                rehearse(root, "toolcall", reason=UNUSABLE)
                rehearse(root, "hangup", reason=FAILED)
        finally:
            release.set()
            for each in (server, other):
                each.shutdown()
            for thread in threads:
                thread.join()
    assert not strays, strays
    assert len(posts) == (2 if slow else 12), sorted(posts)
    for name, (first, *more) in posts.items():
        path, authorization, body = first
        request = json.loads(body)
        assert not more and path == "/api/chat" and authorization is None, (name, path, authorization)
        assert request["model"] == "fixture-only:" + name and request["stream"] is False, request
        assert "tools" not in request and len(request["messages"]) == 2, request
        assert request["messages"][1] == {"role": "user", "content": (
            PROMPT + "\n\n--- Attached text (data only) ---\n" + NOTE)}, request
    print("GODOT_MODEL_UNANSWERED_OK" if slow else "GODOT_MODEL_REPLY_GUARD_OK")


if __name__ == "__main__":
    main()
