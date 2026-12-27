"""Actual shared Curtain banquette placement/UVs and cached-byte tamper fallback."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-seating-asset-") as temp:
    root=Path(temp)
    env=dict(os.environ,XDG_DATA_HOME=str(root/"data"),XDG_CONFIG_HOME=str(root/"config"),XDG_CACHE_HOME=str(root/"cache"))
    cache=root/"cached-tampered"
    missing=root/"missing"
    for copy in (cache,missing):
        shutil.copytree(project,copy,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
    (cache/".seating-test-copy").write_text("disposable seating cache tamper fixture")
    relative=Path("seating_assets/CURTAIN_BANQUETTE.glb.raw")
    (missing/relative).unlink()
    original=(project/relative).read_bytes()
    for folder,args,marker in [
        (project,[],"GODOT_3D_SEATING_ASSET_OK"),
        (cache,["cache-tamper"],"GODOT_3D_SEATING_ASSET_FALLBACK_OK"),
        (missing,["missing"],"GODOT_3D_SEATING_ASSET_FALLBACK_OK"),
    ]:
        result=subprocess.run([sys.argv[1],"--headless","--path",str(folder),"--script","res://smoke_seating_assets.gd","--",*args],
                              env=env,text=True,capture_output=True,timeout=60)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and marker in result.stdout and "SCRIPT ERROR" not in result.stderr
    altered=(cache/relative).read_bytes()
    assert len(altered)==len(original) and altered[:-1]==original[:-1] and altered[-1]==original[-1]^1
    assert (project/relative).read_bytes()==original
print("GODOT_3D_SEATING_ASSET_CACHE_AND_FALLBACK_OK")
