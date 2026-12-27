"""Disposable actual Godot fixture, including cache and same-size pin refusal."""
import argparse
import os
from pathlib import Path
import tempfile
from package_distribution import PROJECT, copy_project, run

def exercise(editor):
    with tempfile.TemporaryDirectory(prefix="atrium-console-") as work:
        root=Path(work)
        for mode in ("valid","cache-tamper","missing","invalid"):
            project=root/mode
            copy_project(project)
            raw=project/"calculator_assets"/"ATRIUM_CALCULATOR.glb.raw"
            if mode=="cache-tamper":
                (project/".calculator-test-copy").write_text("disposable calculator cache tamper fixture")
            elif mode=="missing":
                raw.unlink()
            elif mode=="invalid":
                data=raw.read_bytes()
                raw.write_bytes(data[:-1]+bytes([data[-1]^1]))
            profile=root/(mode+"-profile")
            profile.mkdir()
            env=dict(os.environ,HOME=str(profile),XDG_DATA_HOME=str(profile/"data"),
                     XDG_CONFIG_HOME=str(profile/"config"),XDG_CACHE_HOME=str(profile/"cache"))
            output=run([str(editor),"--headless","--path",str(project),"--script",
                        str(PROJECT/"smoke_calculator_asset.gd"),"--",mode],env)
            if "ATRIUM_CALCULATOR_GODOT_ASSET_OK" not in output:
                raise ValueError("Missing actual calculator asset fixture success: "+mode)
            print("ATRIUM_CALCULATOR_FIXTURE_OK",mode)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--godot",type=Path,default=Path("/usr/local/bin/godot"))
    args=parser.parse_args()
    exercise(args.godot)
