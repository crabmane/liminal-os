"""Source-only cross-profile refusal by the existing Godot workforce receivers."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile

REPO=Path(__file__).resolve().parents[1]
GODOT2D=REPO/"editions/godot"
GODOT3D=REPO/"editions/godot-3d"

def main():
    godot=shutil.which(sys.argv[1] if len(sys.argv)==2 else "godot")
    assert godot
    with tempfile.TemporaryDirectory(prefix="liminal-history-profile-boundary-") as d:
        tmp=Path(d);home=tmp/"godot";home.mkdir()
        env=dict(os.environ,XDG_DATA_HOME=str(home),XDG_CONFIG_HOME=str(home),XDG_CACHE_HOME=str(home))
        raw=subprocess.run(["node",str(GODOT2D/"tests/time_tracker_history_fixture.cjs"),str(tmp/"electron")],capture_output=True,text=True,check=True,env=env)
        body=json.loads(raw.stdout)[1]
        packet=("HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: "+str(len(body.encode()))+"\r\nConnection: close\r\nCache-Control: no-store, private, max-age=0\r\n\r\n"+body)
        fixture=tmp/"packet.txt";fixture.write_text(packet)
        for project,resource in [(GODOT2D,"src/portable_counts_link.gd"),(GODOT3D,"portable_counts_link.gd")]:
            script=tmp/"probe.gd"
            script.write_text('''extends SceneTree
const Existing=preload("res://'''+resource+'''")
func _initialize():
	var token:="A".repeat(43)
	var good:="http://127.0.0.1:12345/private-workforce/"+token
	var history:="http://127.0.0.1:12345/private-time-history/"+token
	var packet:=FileAccess.get_file_as_bytes(OS.get_cmdline_user_args()[0])
	if Existing.endpoint(good).is_empty() or not Existing.endpoint(history).is_empty() or not Existing.projection(packet).is_empty():
		printerr("Existing workforce receiver accepted cross-profile history.")
		quit(1)
		return
	print("WORKFORCE_REJECTS_TIME_HISTORY")
	quit(0)
''')
            result=subprocess.run([godot,"--headless","--path",str(project),"--script",str(script),"--",str(fixture)],env=env,capture_output=True,text=True,timeout=45)
            assert result.returncode==0 and "WORKFORCE_REJECTS_TIME_HISTORY" in result.stdout and "SCRIPT ERROR" not in result.stdout+result.stderr,result.stdout+result.stderr
            print(project.name+": WORKFORCE_REJECTS_TIME_HISTORY")
if __name__=="__main__":main()
