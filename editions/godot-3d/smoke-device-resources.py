"""Actual Godot local OS counters and existing Technology routes; no profile writes."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile
PROJECT=Path(__file__).resolve().parent
godot=shutil.which(sys.argv[1] if len(sys.argv)==2 else "godot")
assert godot
with tempfile.TemporaryDirectory(prefix="liminal-device-resource-smoke-") as d:
    root=Path(d)
    data,config,cache=(root/name for name in ("data","config","cache"))
    for path in (data,config,cache):path.mkdir()
    env=dict(os.environ,XDG_DATA_HOME=str(data),XDG_CONFIG_HOME=str(config),XDG_CACHE_HOME=str(cache))
    profile=data/"liminal-os-3d-preview";profile.mkdir()
    (profile/"city-layout-v1.json").write_bytes(b'{"decor":"original","seed":731,"version":2}')
    (profile/"archive-preview-v1.txt").write_bytes(b"Existing Technology profile note.")
    before={p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in profile.iterdir()}
    for stage in ("read","reopen"):
        run=subprocess.run([godot,"--headless","--path",str(PROJECT),"--script","res://smoke_device_resources.gd"],env=env,capture_output=True,text=True,timeout=45)
        logs=run.stdout+run.stderr
        assert run.returncode==0 and "GODOT_3D_LOCAL_DEVICE_RESOURCES_OK" in logs and "SCRIPT ERROR" not in logs,logs
        evidence = "TECHNOLOGY_RACK_SURFACES shared_triangles=[44, 380] mounted_triangles=13944 raw_vertex_normal_bytes=30528"
        assert evidence in logs,logs
        print(evidence)
        assert {p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in profile.iterdir() if p.is_file()}==before
        print("GODOT_3D_LOCAL_DEVICE_RESOURCES_OK:"+stage)
