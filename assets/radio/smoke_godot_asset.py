"""Prove the proposed fixed loader against disposable actual Godot projects."""
import argparse
import os
from pathlib import Path
import shutil
import sys
import tempfile
from validate_asset import validate

HERE=Path(__file__).resolve().parent
PROJECT=HERE.parents[1]/"editions"/"godot-3d"
sys.path.insert(0,str(PROJECT))
from package_distribution import copy_project, run

def exercise(editor):
    validate(HERE/"generated")
    with tempfile.TemporaryDirectory(prefix="lounge-radio-fixture-") as work:
        root=Path(work)
        for mode in ("valid","cache-tamper","missing","invalid"):
            project=root/mode
            copy_project(project)
            raw=project/"radio_assets"/"LOUNGE_RADIO.glb.raw"
            raw.parent.mkdir()
            if mode!="missing": shutil.copyfile(HERE/"generated"/"LOUNGE_RADIO.glb",raw)
            shutil.copyfile(HERE/"proposed_loader.gd",project/"lounge_radio_asset.gd")
            if mode=="cache-tamper": (project/".radio-test-copy").write_text("disposable radio cache fixture")
            elif mode=="invalid":
                data=raw.read_bytes()
                raw.write_bytes(data[:-1]+bytes([data[-1]^1]))
            profile=root/(mode+"-profile")
            profile.mkdir()
            env=dict(os.environ,HOME=str(profile),XDG_DATA_HOME=str(profile/"data"),
                     XDG_CONFIG_HOME=str(profile/"config"),XDG_CACHE_HOME=str(profile/"cache"))
            out=run([str(editor),"--headless","--path",str(project),"--script",
                          str(HERE/"smoke_godot_asset.gd"),"--",mode],env)
            if "LOUNGE_RADIO_GODOT_ASSET_OK" not in out: raise ValueError("Missing radio fixture success: "+mode)
            print("LOUNGE_RADIO_FIXTURE_OK",mode)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--godot",type=Path,default=Path("/usr/local/bin/godot"))
    exercise(p.parse_args().godot)
