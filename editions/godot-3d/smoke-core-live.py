"""Run the actual opt-in CLI observer and read it through the Godot 3D scene."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.request

PROJECT = Path(__file__).resolve().parent
REPO = PROJECT.parents[1]
GODOT = sys.argv[1]

with tempfile.TemporaryDirectory(prefix="liminal-3d-live-") as tmp:
    root = Path(tmp)
    world = root / "world"
    turns = root / "turns.json"
    turns.write_text('[{"say":"Synthetic result (not AI)"}]', encoding="utf8")
    cli = ["node", str(REPO / "src/harness/cli.js")]
    env = dict(os.environ, XDG_DATA_HOME=str(root/"data"), XDG_CONFIG_HOME=str(root/"config"), XDG_CACHE_HOME=str(root/"cache"))
    def call(*args):
        result = subprocess.run(cli + list(args) + ["--dir",str(world)], cwd=REPO, env=env, text=True, capture_output=True, timeout=30)
        assert result.returncode == 0, result.stdout + result.stderr
    call("agent","add","--name","Ada","--provider","scripted","--script",str(turns))
    call("project","add","--name","Test")
    call("task","add","--agent","Ada","--project","Test","--title","Test task","--goal","Synthetic fixture only")
    followed = []
    class Redirect(BaseHTTPRequestHandler):
        def do_GET(self):
            followed.append(self.path)
            self.send_response(302)
            self.send_header("Location",f"http://127.0.0.1:{self.server.server_port}/redirected")
            self.end_headers()
        def log_message(self,*args): pass
    class Slow(BaseHTTPRequestHandler):
        def do_GET(self):
            time.sleep(2)
            self.send_response(503)
            self.end_headers()
        def log_message(self,*args): pass
    redirect = ThreadingHTTPServer(("127.0.0.1",0),Redirect)
    slow = ThreadingHTTPServer(("127.0.0.1",0),Slow)
    for server in (redirect,slow):
        threading.Thread(target=server.serve_forever,daemon=True).start()
    logpath = root / "runner.log"
    with logpath.open("wb") as log:
        child = subprocess.Popen(cli + ["serve","--dir",str(world),"--port","0","--observer-port","0"], cwd=REPO, env=env, stdout=log, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic()+15
            while time.monotonic()<deadline:
                text = logpath.read_text(errors="replace")
                match = re.search(r"Read-only CORE observer on http://127\.0\.0\.1:(\d+)/", text)
                if match:
                    break
                if child.poll() is not None: break
                time.sleep(.1)
            assert match and child.poll() is None, text
            # Synthetic task has executed. Only the observer's restricted token is sent to 3D.
            token = (world/"observer-token").read_text().strip()
            request = urllib.request.Request(f"http://127.0.0.1:{match[1]}/v1/core-summary",headers={"Authorization":"Bearer "+token})
            report = None
            while time.monotonic()<deadline:
                with urllib.request.urlopen(request,timeout=2) as response:
                    report = json.load(response)
                if report["tasks"]["done"]==1: break
                time.sleep(.1)
            assert report and report["tasks"]["done"]==1, report
            plan = root/"plan.json"
            plan.write_text(json.dumps({"port":int(match[1]),"token":token,"redirect_port":redirect.server_port,"slow_port":slow.server_port}), encoding="utf8")
            out = subprocess.run([GODOT,"--headless","--path",str(PROJECT),"--script","res://smoke_core_live.gd","--",str(plan)], env=env, text=True, capture_output=True, timeout=30)
            assert out.returncode == 0 and "GODOT_3D_CORE_LIVE_OK" in out.stdout and "SCRIPT ERROR" not in out.stderr, out.stdout + out.stderr
            assert token not in out.stdout+out.stderr+text
            assert followed == ["/v1/core-summary"], followed
        finally:
            child.terminate()
            try: child.wait(timeout=10)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
            for server in (redirect,slow):
                server.shutdown()
                server.server_close()
print("GODOT_3D_CORE_LIVE_OK")
