"""Exercise the real loopback adapter with a synthetic, authenticated responder."""
import http.server
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

REQUESTS = []


class Fixture(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        REQUESTS.append((self.path, self.headers.get("Authorization"), data))
        encoded = json.dumps({
            "choices": [{"finish_reason": "stop", "message": {
                "role": "assistant", "content": "Local protocol receipt."
            }}],
            "usage": {"prompt_tokens": 8, "completion_tokens": 3},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


if __name__ == "__main__":
    project = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix="liminal-magnitude-fixture-") as scope:
        # Exclusive binding: refuse to run tests if a daemon owns the port.
        with http.server.HTTPServer(("127.0.0.1", 10100), Fixture) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                env = dict(os.environ, XDG_DATA_HOME=scope, XDG_CACHE_HOME=scope,
                           XDG_CONFIG_HOME=scope, MAGNITUDE_API_KEY="synthetic-local-token")
                result = subprocess.run(
                    [sys.argv[1], "--headless", "--path", str(project),
                     "--script", "res://tests/magnitude_smoke.gd"],
                    capture_output=True, text=True, timeout=20, env=env,
                )
            finally:
                server.shutdown()
                thread.join()
        assert result.returncode == 0 and "GODOT_MAGNITUDE_LOOPBACK_OK" in result.stdout, result.stdout + result.stderr
        assert len(REQUESTS) == 1
        endpoint, auth, body = REQUESTS[0]
        assert endpoint == "/inference/v1/chat/completions" and auth == "Bearer synthetic-local-token"
        assert set(body) == {"model", "messages", "max_tokens", "stream"}
        assert body["model"] == "fixture:gguf:q4" and body["max_tokens"] == 512 and body["stream"] is False
        assert len(body["messages"]) == 2 and body["messages"][0]["role"] == "system"
        assert body["messages"][1] == {"role": "user", "content": "Test the local adapter"}
        profile = next(Path(scope).rglob("colony-v1.json")).read_text()
        assert "synthetic-local-token" not in profile and "Local protocol receipt." in profile
        print("GODOT_MAGNITUDE_LOOPBACK_OK")
