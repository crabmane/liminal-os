"""Actual notebook recovery, restart, unsafe target refusal in disposable profiles."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
project=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-notebook-recovery-") as temp:
    root=Path(temp)
    def profile(name):
        base=root/name
        return dict(os.environ,XDG_DATA_HOME=str(base/"data"),XDG_CONFIG_HOME=str(base/"config"),XDG_CACHE_HOME=str(base/"cache")),base/"data"/"liminal-os-3d-preview"/"archive-preview-v1.txt"
    def run(env,*args):
        r=subprocess.run([sys.argv[1],"--headless","--path",str(project),"--script","res://smoke_notebook_recovery.gd","--",*args],env=env,capture_output=True,text=True,timeout=60)
        print(r.stdout,r.stderr)
        assert r.returncode==0 and "GODOT_3D_NOTEBOOK_RECOVERY_OK" in r.stdout and "SCRIPT ERROR:" not in r.stderr and "ERROR:" not in r.stderr
    expected="Recovered plain text: café\nSecond line.".encode()
    env,path=profile("normal")
    run(env)
    assert path.read_bytes()==expected and set(p.name for p in path.parent.iterdir() if p.is_file())=={path.name}
    run(env,"reopen")
    assert path.read_bytes()==expected
    env,path=profile("absent")
    run(env,"absent")
    assert path.read_bytes()==expected
    run(env,"reopen")
    outside=root/"outside-inert.txt";outside.write_bytes(b"outside fixture")
    env,path=profile("unsafe")
    path.parent.mkdir(parents=True)
    path.symlink_to(outside)
    run(env,"unsafe")
    assert path.is_symlink() and outside.read_bytes()==b"outside fixture"
    env,path=profile("invalid")
    path.parent.mkdir(parents=True)
    path.write_bytes(b"too big"+b"x"*8192)
    run(env,"unsafe")
    assert path.read_bytes()==b"too big"+b"x"*8192
    env,path=profile("pending-link")
    path.parent.mkdir(parents=True)
    path.write_bytes(b"Original local notebook.")
    pending=path.with_name(path.name+".tmp")
    pending.symlink_to(outside)
    run(env,"pending-link")
    assert path.read_bytes()==b"Original local notebook." and pending.is_symlink() and outside.read_bytes()==b"outside fixture"
    for linked in (False,True):
        env,path=profile("same-pending-"+str(linked))
        path.parent.mkdir(parents=True)
        path.write_bytes(expected)
        pending=path.with_name(path.name+".tmp")
        if linked: pending.symlink_to(outside)
        else: pending.write_bytes(b"same-content pending fixture")
        run(env,"same-pending")
        assert path.read_bytes()==expected and outside.read_bytes()==b"outside fixture"
        assert pending.is_symlink() if linked else pending.read_bytes()==b"same-content pending fixture"
    env,path=profile("format-controls")
    run(env,"format-controls")
    authored="Before\u202eafter \\u{202E}\u061c\u206a\u200b\u2028\u2029 end".encode()
    assert path.read_bytes()==authored
    # The portable Godot interface cannot detect hardlinks. This synthetic
    # same-user alias proves atomic rename detaches instead of modifying the
    # outside inert file; it does not imply an OS sandbox.
    env,path=profile("alias")
    path.parent.mkdir(parents=True)
    os.link(outside,path)
    run(env,"alias")
    assert path.read_bytes()==expected and outside.read_bytes()==b"outside fixture" and path.stat().st_ino!=outside.stat().st_ino
    env,path=profile("physical-vault")
    path.parent.mkdir(parents=True)
    path.write_bytes(b"Original local notebook.")
    run(env,"physical-vault")
    assert path.read_bytes()==expected and set(p.name for p in path.parent.iterdir() if p.is_file())=={path.name}
    run(env,"reopen")
    assert path.read_bytes()==expected
print("GODOT_3D_NOTEBOOK_RECOVERY_RESTART_AND_REFUSAL_OK")
