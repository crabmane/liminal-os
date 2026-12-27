"""Actual bounded procedural Retail navigation, existing save/reopen and isolated lifecycle."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project = Path(__file__).resolve().parent
command = [sys.argv[1], "--headless", "--path", str(project), "--script", "res://smoke_retail_expedition.gd"]
with tempfile.TemporaryDirectory(prefix="liminal-retail-expedition-") as temp:
    base = Path(temp)
    paths = [base / name for name in ("data", "config", "cache")]
    for path in paths:
        path.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(paths[0]), XDG_CONFIG_HOME=str(paths[1]), XDG_CACHE_HOME=str(paths[2]))
    def run(*args):
        result = subprocess.run(command + ["--", *args], env=env, text=True, capture_output=True, timeout=120)
        print(result.stdout, result.stderr)
        assert result.returncode == 0 and "GODOT_3D_RETAIL_EXPEDITION_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        return result.stdout
    original = run()
    signature = next(line.split()[1] for line in original.splitlines() if line.startswith("RETAIL_EXPEDITION_MESH_HASH "))
    file = paths[0] / "liminal-os-3d-preview" / "city-layout-v1.json"
    assert file.read_text() == '{"decor":"original","seed":731,"version":2}'
    saved = file.read_bytes()
    run("reopen", signature)
    run("lifecycle")
    assert file.read_bytes() == saved
    # Separate profile: full physical forward/reverse 24 and 48 sectors
    # using the fixed headless frame driver (not a rendering benchmark).
    longer = [base / f"long-{name}" for name in ("data","config","cache")]
    for item in longer: item.mkdir()
    limit_env=dict(env,XDG_DATA_HOME=str(longer[0]),XDG_CONFIG_HOME=str(longer[1]),XDG_CACHE_HOME=str(longer[2]))
    result=subprocess.run(command[:2]+["--fixed-fps","60"]+command[2:]+["--","long"],env=limit_env,text=True,capture_output=True,timeout=240)
    print(result.stdout,result.stderr)
    assert result.returncode==0 and "GODOT_3D_RETAIL_EXPEDITION_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    assert not (longer[0]/"liminal-os-3d-preview"/"city-layout-v1.json").exists()
print("GODOT_3D_RETAIL_EXPEDITION_REOPEN_AND_LIFECYCLE_OK")
