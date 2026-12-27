"""Reproduce two differently ordered original editor packs; no distribution."""
from __future__ import annotations
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
from unittest.mock import patch
from verify_pack import MAX_PACK, read_regular, refuse, verify_known
from repack_experiment import VERSION

REPO=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(REPO/"editions/godot-3d"))
import package_distribution as distribution


def recreate(source:Path,destination:Path,reverse:bool) -> None:
    destination.mkdir()
    for path in sorted(source.iterdir(),key=lambda p:p.name,reverse=reverse):
        target=destination/path.name
        kind=path.lstat().st_mode
        if stat.S_ISDIR(kind): recreate(path,target,reverse)
        elif stat.S_ISREG(kind): shutil.copyfile(path,target)
        else: raise ValueError("Unexpected nonregular staging input")


def export(editor:Path, seed:Path, stage_root:Path, reverse:bool) -> tuple[bytes,list[str],list[str]]:
    refuse(stat.S_ISDIR(stage_root.lstat().st_mode),"Use an ordinary staging root")
    with tempfile.TemporaryDirectory(prefix="isolated-original-export-",dir=stage_root) as folder:
        root=Path(folder)
        source=root/"godot-3d"
        recreate(seed,source,reverse)
        # Preserve both exact approved cross-edition parity inputs; no other
        # sibling edition files/config/credentials are copied.
        reference=root/"godot"
        for relative in [Path("addons/sealed_export"),Path("data/radio")]:
            dest=reference/relative;dest.parent.mkdir(parents=True,exist_ok=True)
            recreate(REPO/"editions/godot"/relative,dest,reverse)
        staged=root/"staged"
        with patch.object(distribution,"PROJECT",source): distribution.copy_project(staged)
        input_order=os.listdir(source/"city_assets");staged_order=os.listdir(staged/"city_assets")
        env=dict(os.environ,HOME=str(root/"home"),XDG_DATA_HOME=str(root/"data"),XDG_CONFIG_HOME=str(root/"config"),XDG_CACHE_HOME=str(root/"cache"))
        for key in ("HOME","XDG_DATA_HOME","XDG_CONFIG_HOME","XDG_CACHE_HOME"): Path(env[key]).mkdir()
        version=distribution.run([str(editor),"--version"],env)
        refuse(version.strip()==VERSION,"Official pinned editor version required")
        distribution.run([str(editor),"--headless","--path",str(staged),"--editor","--import","--quit"],env)
        pack=root/"raw.pck"
        distribution.run([str(editor),"--headless","--path",str(staged),"--export-pack","Linux x64 Preview",str(pack)],env)
        data=read_regular(pack,MAX_PACK);verify_known(data)
        return data,input_order,staged_order


def main(args):
    editor=args.editor.resolve(strict=True)
    refuse(stat.S_ISREG(editor.lstat().st_mode),"Expected regular editor executable")
    refuse(not args.out.exists() and not args.out.is_symlink() and stat.S_ISDIR(args.out.parent.lstat().st_mode),"Expected unused evidence folder")
    with tempfile.TemporaryDirectory(prefix="isolated-seed-",dir=args.first_stage) as folder:
        seed=Path(folder)/"seed";distribution.copy_project(seed)
        a,ai,astage=export(editor,seed,args.first_stage,False)
        b,bi,bstage=export(editor,seed,args.second_stage,True)
    refuse(ai!=bi and astage!=bstage,"Did not reproduce divergent actual directory enumeration")
    refuse(a!=b and verify_known(a)==verify_known(b),"Did not reproduce distinct whole-pack bytes with identical known members")
    args.out.mkdir(mode=0o700)
    for index,raw in enumerate([a,b]):
        with (args.out/f"raw{index}.pck").open("xb") as fs:fs.write(raw)
        print(f"PACK{index} {len(raw)} {hashlib.sha256(raw).hexdigest()}")
    print(f"Actual input enumeration: {ai} / {bi}\nActual staged enumeration: {astage} / {bstage}")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for flag in ["editor","out","first-stage","second-stage"]:parser.add_argument("--"+flag,type=Path,required=True)
    try:main(parser.parse_args())
    except (ValueError,OSError,subprocess.SubprocessError) as error:parser.exit(1,f"Experiment refused: {error}\n")
