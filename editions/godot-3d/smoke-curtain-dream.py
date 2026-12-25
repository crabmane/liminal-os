"""Run actual finite dream corridor physics and keyboard checks in an isolated profile."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-curtain-dream-") as root:
    env=dict(os.environ,XDG_DATA_HOME=root+"/data",XDG_CONFIG_HOME=root+"/config",XDG_CACHE_HOME=root+"/cache")
    run=subprocess.run([sys.argv[1],"--headless","--fixed-fps","60","--path",str(project),"--script","res://smoke_curtain_dream.gd"],env=env,capture_output=True,text=True,timeout=120)
    print(run.stdout,run.stderr)
    assert run.returncode==0 and "GODOT_3D_CURTAIN_DREAM_OK" in run.stdout and "SCRIPT ERROR:" not in run.stderr and "ERROR:" not in run.stderr
