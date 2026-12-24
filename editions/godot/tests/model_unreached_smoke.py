"""A local model that does not take the connection is given up after seconds; a slow answer is waited for.

Where no model server runs, Linux refuses the connection at once and the app says so. Windows does
not: the engine goes on trying for half a minute. The same is made here on Linux with a listening
socket whose queue is full, so that the app's connection is neither taken nor refused.

Two runs of the real core, headless, each with a new data folder. In the first the queue stays
full: after the app's own limit and before the engine's it must say that nothing answered and keep
the question. In the second a server takes the connection at once and answers only after that
limit has passed: the answer must be saved, since the limit is for being reached and not for the
reply. No real model, no key, and nothing leaves this computer.
"""
import contextlib
import http.server
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

PROJECT = Path(__file__).resolve().parents[1]
ADDRESS = ("127.0.0.1", 11434)
LIMIT = float(re.search(r"const LOCAL_CONNECT := ([\d.]+)", (PROJECT / "src" / "crew_chat.gd").read_text(encoding="utf-8"))[1])
SAID = "Nothing answered at Ollama · local, so nothing was sent. Start it, then ask again."


@contextlib.contextmanager
def full():
    """A listening socket at the model's address that has no room for another connection."""
    waiting = []
    with socket.socket() as server:
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind(ADDRESS)
        server.listen(0)
        try:
            for _ in range(8):
                guest = socket.socket()
                waiting.append(guest)
                guest.settimeout(1)
                try:
                    guest.connect(ADDRESS)
                except TimeoutError:
                    break
            else:
                raise AssertionError("The queue did not fill; this system cannot show the case.")
            yield
        finally:
            for guest in waiting:
                guest.close()


class Slow(http.server.BaseHTTPRequestHandler):
    posts = []

    def do_POST(self):
        self.posts.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        time.sleep(LIMIT + 2)
        body = json.dumps({"done": True, "message": {"role": "assistant", "content": "Late but here."}}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def ask(engine):
    with tempfile.TemporaryDirectory(prefix="liminal-model-unreached-") as home:
        env = {**os.environ, "XDG_DATA_HOME": home, "XDG_CONFIG_HOME": home, "XDG_CACHE_HOME": home}
        done = subprocess.run(engine, env=env, capture_output=True, text=True, timeout=60)
        lines = [line.split(":", 1)[1] for line in done.stdout.splitlines() if line.startswith("MODEL_UNREACHED_SEEN:")]
        assert done.returncode == 0 and len(lines) == 1 and "SCRIPT ERROR" not in done.stderr, done.stdout + done.stderr
        seen = json.loads(lines[0])
        assert seen["sent"] == {"ok": True} and seen["running"] == "", seen
        return seen


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/model_unreached_stage.gd", "--", "--model-unreached-stage"]
    with full():
        lost = ask(engine)
    # A scene timer counts whole frames, a long one before the request included, so it may end a little early.
    assert LIMIT - 1 < lost["seconds"] < LIMIT + 5, lost
    assert (lost["said"], lost["unanswered"], lost["answers"]) == (SAID, "Is anybody there", []), lost
    with http.server.HTTPServer(ADDRESS, Slow) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        late = ask(engine)
        server.shutdown()
    assert late["seconds"] > LIMIT + 1 and len(Slow.posts) == 1, (late, Slow.posts)
    assert (late["said"], late["unanswered"], late["answers"]) == ("Reply received and saved.", "", ["Late but here."]), late
    print("GODOT_MODEL_UNREACHED_OK " + json.dumps({"gave_up_after": round(lost["seconds"], 1), "waited_for_an_answer": round(late["seconds"], 1)}))


if __name__ == "__main__":
    main()
