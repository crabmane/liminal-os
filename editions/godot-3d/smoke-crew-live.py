"""Real opt-in per-identity Electron runner, source Godot 3D client. Scripted tasks, no model."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

PROJECT=Path(__file__).resolve().parent
REPO=PROJECT.parents[1]
GODOT=sys.argv[1]

with tempfile.TemporaryDirectory(prefix="liminal-crew-live-") as tmp:
    root=Path(tmp)
    world=root/"world"
    turns=root/"turns.json"
    turns.write_text('[{"say":"Scripted (not AI)"}]')
    env=dict(os.environ,XDG_DATA_HOME=str(root/"data"),XDG_CONFIG_HOME=str(root/"config"),XDG_CACHE_HOME=str(root/"cache"))
    cli=["node",str(REPO/"src/harness/cli.js")]
    def call(*args):
        result=subprocess.run(cli+list(args)+["--dir",str(world)],cwd=REPO,env=env,capture_output=True,text=True,timeout=30)
        assert result.returncode==0,result.stdout+result.stderr
    for person in ["Ada","Bea"]: call("agent","add","--name",person,"--provider","scripted","--script",str(turns))
    call("project","add","--name","Test")
    for i,person in enumerate(["Ada","Bea","Bea"]):
        call("task","add","--agent",person,"--project","Test","--title",f"Private task {i}","--goal","Synthetic")
    card=root/"crew.json"
    call("agent","export","--out",str(card))
    # A legal long imported display label can differ from the source name.
    # Keep the actual exported UUID and real scoped Electron observer.
    imported=json.loads(card.read_bytes())
    imported["identities"][0]["name"]="W"*64
    card.write_text(json.dumps(imported),encoding="utf8")
    card_bytes=card.read_bytes()
    first,other=imported["identities"]
    followed=[]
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
    class Revoked(BaseHTTPRequestHandler):
        def do_GET(self):
            body=json.dumps({"version":1,"operation":"crew_summary","edition":"electron",
                "agent_id":first["id"],"available":False,"tasks":None}).encode()
            self.send_response(200)
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self,*args): pass
    class Maximum(BaseHTTPRequestHandler):
        def do_GET(self):
            body=json.dumps({"version":1,"operation":"crew_summary","edition":"electron",
                "agent_id":first["id"],"available":True,
                "tasks":{key:1000000000 for key in ["queued","running","waiting","done","failed","cancelled","other"]}}).encode()
            self.send_response(200)
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self,*args): pass
    maximum=ThreadingHTTPServer(("127.0.0.1",0),Maximum)
    revoked=ThreadingHTTPServer(("127.0.0.1",0),Revoked)
    redirect=ThreadingHTTPServer(("127.0.0.1",0),Redirect)
    slow=ThreadingHTTPServer(("127.0.0.1",0),Slow)
    for server in [redirect,slow,revoked,maximum]: threading.Thread(target=server.serve_forever,daemon=True).start()
    logpath=root/"runner.log"
    with logpath.open("wb") as log:
        child=subprocess.Popen(cli+["serve","--dir",str(world),"--port","0","--crew-observer-port","0","--crew-observer-agent",first["id"]],cwd=REPO,env=env,stdout=log,stderr=subprocess.STDOUT)
        try:
            deadline=time.monotonic()+15
            match=None
            while time.monotonic()<deadline:
                text=logpath.read_text(errors="replace")
                match=re.search(r"Read-only crew observer on http://127\.0\.0\.1:(\d+)/",text)
                if match or child.poll() is not None: break
                time.sleep(.1)
            assert match and child.poll() is None,text
            token=(world/("crew-observer-token-"+first["id"]+"-v0")).read_text().strip()
            req=urllib.request.Request(f"http://127.0.0.1:{match[1]}/v1/crew-summary",headers={"Authorization":"Bearer "+token})
            report=None
            while time.monotonic()<deadline:
                with urllib.request.urlopen(req,timeout=2) as response: report=json.load(response)
                if report["tasks"]["done"]==1: break
                time.sleep(.1)
            assert report and report["tasks"]["done"]==1 and report["agent_id"]==first["id"],report
            plan=root/"plan.json"
            plan.write_text(json.dumps({"port":int(match[1]),"token":token,"maximum_port":maximum.server_port,"revoked_port":revoked.server_port,"redirect_port":redirect.server_port,"slow_port":slow.server_port,"id":first["id"],"other":other["id"],"card":str(card)}))
            result=subprocess.run([GODOT,"--headless","--path",str(PROJECT),"--script","res://smoke_crew_live.gd","--",str(plan)],env=env,capture_output=True,text=True,timeout=45)
            assert result.returncode==0 and "GODOT_3D_CREW_LIVE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr,result.stdout+result.stderr
            assert token not in result.stdout+result.stderr+logpath.read_text(errors="replace")
            assert followed==["/v1/crew-summary"],followed
            assert card.read_bytes()==card_bytes
        finally:
            child.terminate()
            try: child.wait(timeout=10)
            except subprocess.TimeoutExpired: child.kill();child.wait()
            for server in [redirect,slow,revoked,maximum]: server.shutdown();server.server_close()
print("GODOT_3D_REAL_CREW_OBSERVER_OK")
