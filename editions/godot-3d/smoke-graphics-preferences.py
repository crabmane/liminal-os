"""Actual multi-process, fixed-profile graphics preference and hostile-path tests."""
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
godot=sys.argv[1]
rooms=("atrium","central","curtain","transit")
def payload(values):
    return json.dumps({"format":"liminal-3d-display/1","requests":dict(zip(rooms,values))},
                      sort_keys=True,separators=(",",":")).encode()
ALL=payload([True]*4)
THREE=payload([True,False,True,True])
OTHER=payload([False,True,False,True])
NONE=payload([False]*4)
LEGACY={
    "archive-preview-v1.txt":b"Existing synthetic note: keep unchanged.",
    "city-layout-v1.json":b'{"decor":"original","seed":42,"version":2}',
    "traveler-v1.json":b'{"format":"liminal-3d-traveler/1","id":"01234567-89ab-4cde-8f01-23456789abcd","name":"Synthetic graphics traveler"}',
}

def invoke(env,folder,args,expect=True):
    result=subprocess.run([godot,"--headless","--path",str(folder),"--script","res://smoke_graphics_preferences.gd","--",*args],
                          env=env,text=True,capture_output=True,timeout=90)
    print(result.stdout,result.stderr)
    assert result.returncode==0 and "SCRIPT ERROR" not in result.stderr
    if expect:
        assert "GODOT_3D_GRAPHICS_PREFERENCES_OK" in result.stdout
    return result.stdout

def profile(root,name,folder=project):
    base=root/name
    base.mkdir()
    env=dict(os.environ,HOME=str(base/"home"),XDG_DATA_HOME=str(base/"data"),XDG_CONFIG_HOME=str(base/"config"),
             XDG_CACHE_HOME=str(base/"cache"),APPDATA=str(base/"appdata"),LOCALAPPDATA=str(base/"localappdata"))
    for key in ("HOME","XDG_DATA_HOME","XDG_CONFIG_HOME","XDG_CACHE_HOME","APPDATA","LOCALAPPDATA"):
        Path(env[key]).mkdir()
    output=invoke(env,folder,["path"],False)
    line=next(line for line in output.splitlines() if line.startswith("GRAPHICS_PROFILE_ROOT "))
    actual=Path(line.removeprefix("GRAPHICS_PROFILE_ROOT ")).resolve()
    # Never seed, alter, or inspect actual user data if the platform
    # ignored the disposable profile environment.
    assert actual.is_relative_to(base.resolve()), "Godot profile is not isolated; refuse test"
    actual.mkdir(parents=True,exist_ok=True)
    (actual/".graphics-preference-test").write_text("disposable graphics preferences fixture")
    for file,raw in LEGACY.items(): (actual/file).write_bytes(raw)
    return env,actual

def old_unchanged(path):
    assert all((path/file).read_bytes()==raw for file,raw in LEGACY.items())

def snapshot(path):
    info=path.lstat()
    if stat.S_ISLNK(info.st_mode): return ("link",os.readlink(path))
    if stat.S_ISDIR(info.st_mode): return ("dir",sorted((p.name,p.read_bytes()) for p in path.iterdir()))
    if stat.S_ISREG(info.st_mode): return ("file",path.read_bytes())
    if stat.S_ISFIFO(info.st_mode): return ("fifo",)
    raise AssertionError("Unexpected synthetic fixture type")

with tempfile.TemporaryDirectory(prefix="liminal-graphics-preference-") as tmp:
    root=Path(tmp)
    env,path=profile(root,"normal")
    invoke(env,project,["write"])
    assert (path/"display-v1.json").read_bytes()==THREE and not (path/"display-v1.json.tmp").exists()
    old_unchanged(path)
    invoke(env,project,["low"])
    assert (path/"display-v1.json").read_bytes()==THREE
    old_unchanged(path)
    invoke(env,project,["read"])
    assert (path/"display-v1.json").read_bytes()==NONE
    old_unchanged(path)
    invoke(env,project,["lightweight"])
    assert (path/"display-v1.json").read_bytes()==NONE
    old_unchanged(path)

    bads={
        "empty":b"",
        "duplicate":ALL.replace(b'"atrium":true',b'"atrium":true,"atrium":true'),
        "unknown":ALL.replace(b'"curtain":true',b'"curtain":true,"extra":false'),
        "future":ALL.replace(b"display/1",b"display/2"),
        "integer":ALL.replace(b'"transit":true',b'"transit":1'),
        "bad-utf8":b"\xff\xfe\x00",
        "overlong":b"x"*129,
        "noncanonical":ALL+b"\n",
    }
    for name,raw in bads.items():
        env,path=profile(root,"invalid-"+name)
        target=path/"display-v1.json"
        target.write_bytes(raw)
        invoke(env,project,["invalid"])
        assert target.read_bytes()==raw and not (path/"display-v1.json.tmp").exists()
        old_unchanged(path)

    for target_kind in ["directory","symlink","broken-link","fifo"]:
        env,path=profile(root,"invalid-"+target_kind)
        target=path/"display-v1.json"
        sentinel=path/"separate-sentinel"
        sentinel.write_bytes(ALL)
        try:
            if target_kind=="directory":
                target.mkdir(); (target/"keep").write_bytes(b"keep")
            elif target_kind=="symlink": target.symlink_to(sentinel)
            elif target_kind=="broken-link": target.symlink_to(path/"absent")
            elif hasattr(os,"mkfifo"): os.mkfifo(target)
            else:
                print("SKIP special FIFO fixture unsupported");continue
        except (OSError,NotImplementedError) as exc:
            print("SKIP platform cannot create",target_kind,type(exc).__name__);continue
        before=snapshot(target)
        invoke(env,project,["invalid"])
        assert snapshot(target)==before and sentinel.read_bytes()==ALL and not (path/"display-v1.json.tmp").exists()
        old_unchanged(path)

    for mode in ("stale","stale-absent","stale-delete"):
        env,path=profile(root,mode)
        target=path/"display-v1.json"
        if mode!="stale-absent": target.write_bytes(THREE)
        invoke(env,project,[mode])
        assert (not target.exists() if mode=="stale-delete" else target.read_bytes()==OTHER) and not (path/"display-v1.json.tmp").exists()
        old_unchanged(path)

    for temp_kind in ["file","directory","symlink","fifo"]:
        env,path=profile(root,"conflict-"+temp_kind)
        pending=path/"display-v1.json.tmp"
        sentinel=path/"separate-sentinel"
        sentinel.write_bytes(b"untouched")
        try:
            if temp_kind=="file": pending.write_bytes(b"foreign temporary data")
            elif temp_kind=="directory": pending.mkdir(); (pending/"keep").write_bytes(b"keep")
            elif temp_kind=="symlink": pending.symlink_to(sentinel)
            elif hasattr(os,"mkfifo"): os.mkfifo(pending)
            else:
                print("SKIP special temp FIFO fixture unsupported");continue
        except (OSError,NotImplementedError) as exc:
            print("SKIP platform cannot create temp",temp_kind,type(exc).__name__);continue
        before=snapshot(pending)
        invoke(env,project,["conflict"])
        assert snapshot(pending)==before and sentinel.read_bytes()==b"untouched" and not (path/"display-v1.json").exists()
        old_unchanged(path)

    env,path=profile(root,"conflict-existing")
    (path/"display-v1.json").write_bytes(THREE)
    (path/"display-v1.json.tmp").write_bytes(b"foreign temporary data")
    invoke(env,project,["conflict-existing"])
    assert (path/"display-v1.json").read_bytes()==THREE and (path/"display-v1.json.tmp").read_bytes()==b"foreign temporary data"
    old_unchanged(path)

    pins={"drape":Path("curtain_assets/CURTAIN_DRAPE.glb.raw"),
          "seat":Path("seating_assets/CURTAIN_BANQUETTE.glb.raw")}
    originals={name:(project/rel).read_bytes() for name,rel in pins.items()}
    for name,rel in pins.items():
        for case in ["missing","tamper"]:
            folder=root/f"project-{name}-{case}"
            shutil.copytree(project,folder,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
            (folder/".graphics-remember-pin-copy").write_text("disposable graphics pin fixture")
            if case=="missing": (folder/rel).unlink()
            env,path=profile(root,f"pin-{name}-{case}",folder)
            (path/"display-v1.json").write_bytes(ALL)
            invoke(env,folder,["pin",case,name])
            assert (path/"display-v1.json").read_bytes()==ALL
            old_unchanged(path)
            if case=="tamper":
                altered=(folder/rel).read_bytes()
                assert altered[:-1]==originals[name][:-1] and altered[-1]==originals[name][-1]^1
            else:
                assert not (folder/rel).exists()
            assert all((project/file).read_bytes()==originals[key] for key,file in pins.items())
print("GODOT_3D_GRAPHICS_PREFERENCES_MULTIPROCESS_AND_REFUSALS_OK")
