"""Actual imported original CRT bounds and same-size byte tamper fallback."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-broadcast-asset-") as temp:
    root=Path(temp)
    paths=[root/name for name in ("data","config","cache")]
    env=dict(os.environ,XDG_DATA_HOME=str(paths[0]),XDG_CONFIG_HOME=str(paths[1]),XDG_CACHE_HOME=str(paths[2]))
    invalid=root/"tampered"
    shutil.copytree(project,invalid,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
    asset=invalid/"broadcast_assets"/"BROADCAST_CRT.glb.raw"
    original=asset.read_bytes()
    asset.write_bytes(original[:-1]+bytes([original[-1]^1]))
    for folder,args,marker in [(project,[],"GODOT_3D_BROADCAST_ASSET_OK"),(invalid,["invalid"],"GODOT_3D_BROADCAST_ASSET_FALLBACK_OK")]:
        result=subprocess.run([sys.argv[1],"--headless","--path",str(folder),"--script","res://smoke_broadcast_assets.gd","--",*args],
                              env=env,text=True,capture_output=True,timeout=60)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and marker in result.stdout and "SCRIPT ERROR" not in result.stderr
print("GODOT_3D_BROADCAST_ASSET_AND_FALLBACK_OK")
