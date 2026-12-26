"""Actual headless PCM, opt-in and audio lifecycle checks; not audible playback."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
project=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-room-hum-") as root:
    env=dict(os.environ,XDG_DATA_HOME=root+"/data",XDG_CONFIG_HOME=root+"/config",XDG_CACHE_HOME=root+"/cache")
    run=subprocess.run([sys.argv[1],"--headless","--path",str(project),"--script","res://smoke_room_ambience.gd"],env=env,capture_output=True,text=True,timeout=45)
    print(run.stdout,run.stderr)
    assert run.returncode==0 and "GODOT_3D_ROOM_AMBIENCE_OK" in run.stdout and "SCRIPT ERROR:" not in run.stderr and "ERROR:" not in run.stderr and "ObjectDB instances were leaked" not in run.stderr
