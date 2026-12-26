"""Non-shipping experiment; no input PCK ever mounted or manually rewritten."""
from __future__ import annotations
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
from verify_pack import MAX_PACK, read_regular, refuse, verify_known

VERSION = "4.8.stable.official.6b1d9928d"
WRITER = Path(__file__).with_name("write_sorted.gd").resolve()


def official_pack(editor: Path, members: dict[str, bytes], stage_root: Path) -> bytes:
    refuse(stat.S_ISDIR(stage_root.lstat().st_mode), "Use an ordinary staging directory")
    with tempfile.TemporaryDirectory(prefix="isolated-pck-writer-",dir=stage_root) as folder:
        stage = Path(folder)
        (stage / "project.godot").write_text('config_version=5\n[application]\nconfig/name="Offline PCK experiment"\n')
        rows = [{"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "base64": base64.b64encode(data).decode("ascii")} for name,data in sorted(members.items())]
        (stage / "validated_payloads.json").write_text(json.dumps(rows,sort_keys=True,separators=(",",":")))
        env=dict(os.environ,HOME=str(stage/"home"),XDG_DATA_HOME=str(stage/"data"),XDG_CONFIG_HOME=str(stage/"config"),XDG_CACHE_HOME=str(stage/"cache"))
        for key in ("HOME","XDG_DATA_HOME","XDG_CONFIG_HOME","XDG_CACHE_HOME"):
            Path(env[key]).mkdir()
        version=subprocess.run([str(editor),"--version"],env=env,capture_output=True,text=True,timeout=10,check=True)
        refuse(version.stdout.strip()==VERSION,"Official pinned editor version required")
        result=subprocess.run([str(editor),"--headless","--path",str(stage),"--script",str(WRITER)],env=env,capture_output=True,text=True,timeout=60)
        refuse(result.returncode==0 and "OFFICIAL_PCKPACKER_OK:109" in result.stdout and "ERROR:" not in (result.stdout+result.stderr),"Official writer failed: "+result.stdout[-1000:]+result.stderr[-1000:])
        output=read_regular(stage/"canonical.pck",MAX_PACK)
        refuse(verify_known(output)==members,"Official writer changed expected payloads")
        return output


def run(editor:Path, first:Path, second:Path, out:Path, first_stage:Path, second_stage:Path) -> None:
    editor=editor.resolve(strict=True)
    refuse(stat.S_ISREG(editor.lstat().st_mode),"Expected regular editor executable")
    refuse(not out.exists() and not out.is_symlink() and stat.S_ISDIR(out.parent.lstat().st_mode),"Expected an unused output folder")
    a=verify_known(read_regular(first,MAX_PACK));b=verify_known(read_regular(second,MAX_PACK))
    refuse(a==b,"Input members differ")
    repacked_a=official_pack(editor,a,first_stage)
    repacked_b=official_pack(editor,b,second_stage)
    refuse(repacked_a==repacked_b,"Official writer did not reproduce exact pack")
    again=official_pack(editor,verify_known(repacked_a),second_stage)
    refuse(again==repacked_a,"Official writer not idempotent")
    # Only after all three validated equal, create non-release outputs.
    out.mkdir(mode=0o700)
    for name,data in [("canonical-a.pck",repacked_a),("canonical-b.pck",repacked_b)]:
        with (out/name).open("xb") as fs: fs.write(data)
    print(json.dumps({"members":len(a),"bytes":len(repacked_a),"sha256":hashlib.sha256(repacked_a).hexdigest(),"idempotent":True,"releaseReady":False}))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--editor",type=Path,required=True)
    p.add_argument("--first",type=Path,required=True)
    p.add_argument("--second",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--first-stage",type=Path,required=True)
    p.add_argument("--second-stage",type=Path,required=True)
    args=p.parse_args()
    try: run(args.editor,args.first,args.second,args.out,args.first_stage,args.second_stage)
    except (ValueError,OSError,subprocess.SubprocessError) as e:
        p.exit(1,f"Experiment refused: {e}\n")
