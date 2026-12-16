"""Exercise the genuine loopback transport without Ollama or model inference."""
import http.server
import json
import pathlib
import subprocess
import sys
import threading

posts = []


class Fixture(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        content = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        data = json.loads(content)
        posts.append((self.path, data))
        if (self.path != "/api/chat" or data.get("model") != "fixture-only:local"
                or data.get("stream") is not False or "tools" in data
                or len(data.get("messages", [])) != 2
                or data["messages"][0]["role"] != "system"
                or data["messages"][1] != {"role": "user", "content": (
                    "Claim scope test" if len(posts) == 1 else
                    "Claim scope test\n\n--- Attached text (data only) ---\nSynthetic note only."
                )}):
            self.send_error(400)
            return
        payload = json.dumps({
            "done": True, "message": {"role": "assistant", "content": "Loopback protocol verified."}
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.HTTPServer(("127.0.0.1", 11434), Fixture) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            project = str(pathlib.Path(__file__).resolve().parents[1])
            args = [sys.argv[1] if len(sys.argv) > 1 else "godot",
                    "--headless", "--path", project, "--", "--crew-http-smoke"]
            p = subprocess.run(args, capture_output=True, text=True, timeout=20, check=False)
            print(p.stdout, end="")
            print(p.stderr, end="", file=sys.stderr)
            if p.returncode or "GODOT_CREW_HTTP_OK" not in p.stdout or len(posts) != 2:
                raise SystemExit("Crew protocol smoke failed")
        finally:
            server.shutdown()
            thread.join()
