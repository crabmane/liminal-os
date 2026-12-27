"""Actual physical radio mount and route, with disposable pin/audio refusals."""
import argparse
import os
from pathlib import Path
import tempfile
from package_distribution import PROJECT, copy_project, run

def exercise(editor):
    with tempfile.TemporaryDirectory(prefix="liminal-lounge-radio-") as work:
        root=Path(work)
        for mode in ("valid","cache-tamper","missing","invalid","audio-missing","registry-invalid"):
            project=root/mode
            copy_project(project)
            raw=project/"radio_assets"/"LOUNGE_RADIO.glb.raw"
            if mode=="cache-tamper": (project/".radio-test-copy").write_text("disposable radio cache fixture")
            elif mode=="missing": raw.unlink()
            elif mode=="invalid":
                data=raw.read_bytes()
                raw.write_bytes(data[:-1]+bytes([data[-1]^1]))
            elif mode=="audio-missing": (project/"data"/"radio"/"skylight-at-887.wav.raw").unlink()
            elif mode=="registry-invalid":
                registry=project/"city-layout.json"
                previous=registry.read_bytes()
                altered=previous.replace(b'"x": 40, "z": 150',b'"x": 41, "z": 150')
                if previous==altered: raise ValueError("Enterprise registry fixture not found")
                registry.write_bytes(altered)
            profile=root/(mode+"-profile")
            profile.mkdir()
            env=dict(os.environ,HOME=str(profile),XDG_DATA_HOME=str(profile/"data"),
                     XDG_CONFIG_HOME=str(profile/"config"),XDG_CACHE_HOME=str(profile/"cache"))
            out=run([str(editor),"--headless","--path",str(project),"--script",
                     str(PROJECT/"smoke_lounge_radio.gd"),"--",mode],env)
            if "LOUNGE_RADIO_PHYSICAL_OK" not in out: raise ValueError("Missing physical radio fixture success: "+mode)
            print("LOUNGE_RADIO_PHYSICAL_FIXTURE_OK",mode)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--godot",type=Path,default=Path("/usr/local/bin/godot"))
    exercise(p.parse_args().godot)
