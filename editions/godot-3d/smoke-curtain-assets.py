"""Actual shared Curtain drape placement/UVs and cached-byte tamper fallback."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-curtain-asset-") as temp:
    root=Path(temp)
    env=dict(os.environ,XDG_DATA_HOME=str(root/"data"),XDG_CONFIG_HOME=str(root/"config"),XDG_CACHE_HOME=str(root/"cache"))
    cache=root/"cached-tampered"
    missing=root/"missing"
    for copy in (cache,missing):
        shutil.copytree(project,copy,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
    (cache/".curtain-test-copy").write_text("disposable curtain cache tamper fixture")
    relative=Path("curtain_assets/CURTAIN_DRAPE.glb.raw")
    (missing/relative).unlink()
    original=(project/relative).read_bytes()
    for folder,args,marker in [
        (project,[],"GODOT_3D_CURTAIN_ASSET_OK"),
        (cache,["cache-tamper"],"GODOT_3D_CURTAIN_ASSET_FALLBACK_OK"),
        (missing,["missing"],"GODOT_3D_CURTAIN_ASSET_FALLBACK_OK"),
    ]:
        result=subprocess.run([sys.argv[1],"--headless","--path",str(folder),"--script","res://smoke_curtain_assets.gd","--",*args],
                              env=env,text=True,capture_output=True,timeout=60)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and marker in result.stdout and "SCRIPT ERROR" not in result.stderr
    altered=(cache/relative).read_bytes()
    assert len(altered)==len(original) and altered[:-1]==original[:-1] and altered[-1]==original[-1]^1
    assert (project/relative).read_bytes()==original
print("GODOT_3D_CURTAIN_ASSET_CACHE_AND_FALLBACK_OK")

# Test both fixed original high-detail pins independently. Actual mounted
# cached scene is tampered only in the explicitly marked disposable copy.
with tempfile.TemporaryDirectory(prefix="liminal-curtain-high-pins-") as temp:
    root=Path(temp)
    assets={"drape":Path("curtain_assets/CURTAIN_DRAPE.glb.raw"),
            "seat":Path("seating_assets/CURTAIN_BANQUETTE.glb.raw")}
    originals={name:(project/relative).read_bytes() for name,relative in assets.items()}
    for name,relative in assets.items():
        for case in ("missing","tamper"):
            folder=root/f"{name}-{case}"
            shutil.copytree(project,folder,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
            (folder/".curtain-high-test-copy").write_text("disposable curtain high pin fixture")
            if case=="missing":
                (folder/relative).unlink()
            env=dict(os.environ,XDG_DATA_HOME=str(root/f"{name}-{case}-data"),
                     XDG_CONFIG_HOME=str(root/f"{name}-{case}-config"),
                     XDG_CACHE_HOME=str(root/f"{name}-{case}-cache"))
            result=subprocess.run([sys.argv[1],"--headless","--path",str(folder),"--script",
                                  "res://smoke_city_atmosphere.gd","--","curtain-high-pin",case,name],
                                  env=env,text=True,capture_output=True,timeout=60)
            print(result.stdout,result.stderr)
            assert result.returncode==0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
            if case=="tamper":
                altered=(folder/relative).read_bytes()
                original=originals[name]
                assert len(altered)==len(original) and altered[:-1]==original[:-1] and altered[-1]==original[-1]^1
            else:
                assert not (folder/relative).exists()
            assert all((project/path).read_bytes()==originals[key] for key,path in assets.items())
print("GODOT_3D_CURTAIN_HIGH_PIN_REFUSALS_OK")
