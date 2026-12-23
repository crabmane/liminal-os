"""A stand-in for the local model server, for journeys through the desktop. It is no model.

It listens where the app sends its Ollama requests, a fixed address on this machine, and
answers every request with one fixed sentence and fixed token counts. It keeps what it was
sent, so that a journey can hold the app to the exact requests it was allowed to make. It
refuses to start where something already answers, a person's own Ollama above all.

`start` and `stop` do what a `with` block does, for a journey in which the server is missing at
first. `alone` only looks whether something else answers there.

`hold` keeps each answer back until `answer` is called, so that what the app saves before an
answer can be read at leisure. Without it an answer comes after `delay` seconds.
"""
import http.server
import json
import socket
import socketserver
import sys
import threading

ADDRESS = ("127.0.0.1", 11434)
COUNTS = {"input": 7, "output": 3}
PATIENCE = 60  # A held answer is given up after this long, so that a failed journey ends.


def reply(prompt):
    return f"A fixed answer to {prompt}."


class _Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = sys.platform != "win32"  # On Windows that option would let two programs share the port.
    daemon_threads = True

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        # HTTPServer would now look up this machine's own name. macOS takes that for a search of the local
        # network, and minutes later asks the person about it, over whatever app is open.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


class StandIn:
    def __init__(self, hold=False, delay=0.0, address=ADDRESS):
        self.hold, self.delay, self.address = hold, delay, address
        self.posts = []  # (path, headers the app has no reason to send, body bytes), in the order they came.
        self.others = []  # Whatever else reached the port: (method, path or first line).
        self.over = []  # The paths of the requests it is done with, answered or given up.
        self.free = threading.Semaphore(0)
        self.server = None

    def answer(self):
        """Let one held answer go, now or as soon as its request comes."""
        self.free.release()

    def strange(self, headers, body):
        """The headers of a request that are not the plain ones the engine and the app send with it."""
        plain = {"content-type": "application/json", "accept": "application/json", "host": "{}:{}".format(*self.address),
                 "content-length": str(len(body))}
        return [(name, value) for name, value in headers.items()
                if value != plain.get(name.lower()) and not (name.lower() == "user-agent" and value.startswith("GodotEngine/"))]

    def __enter__(self):
        self.start()
        return self

    def __exit__(self, *_wrong):
        self.stop()

    def alone(self):
        """End the rehearsal where something already answers at the address."""
        with socket.socket() as probe:
            probe.settimeout(1)
            if probe.connect_ex(self.address) == 0:
                raise SystemExit(f"Something already answers on {self.address[0]}:{self.address[1]}. The stand-in was not started.")

    def start(self):
        self.alone()
        stand_in = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
                stand_in.posts.append((self.path, stand_in.strange(self.headers, body), body))
                try:
                    self.serve(body)
                finally:
                    stand_in.over.append(self.path)

            def serve(self, body):
                if stand_in.hold:
                    if not stand_in.free.acquire(timeout=PATIENCE):
                        return
                else:
                    threading.Event().wait(stand_in.delay)
                said = json.dumps({"done": True, "done_reason": "stop", "prompt_eval_count": COUNTS["input"], "eval_count": COUNTS["output"],
                                   "message": {"role": "assistant", "content": reply(json.loads(body)["messages"][-1]["content"])}}).encode()
                try:
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(said)))
                    self.end_headers()
                    self.wfile.write(said)
                except ConnectionError:
                    pass  # The app has gone; what it saved is the journey's to judge.

            def send_error(self, *said):
                # Every other method ends here, and so does what is no request at all.
                stand_in.others.append((self.command, getattr(self, "path", self.raw_requestline)))
                super().send_error(*said)

            def log_message(self, *_args):
                pass

        self.server = _Server(self.address, Handler)
        self.serving = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.serving.start()

    def stop(self):
        if self.server is None:
            return
        self.server.shutdown()
        self.server.server_close()
        self.serving.join(timeout=10)
        self.server = None
