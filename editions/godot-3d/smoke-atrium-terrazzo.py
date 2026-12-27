"""Deterministic original bake and actual Atrium pin/fallback lifecycle."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
generator=project.parents[1]/"assets"/"surface_maps"/"generate_terrazzo.py"
source=project/"surface_maps"
godot=sys.argv[1]
manifest=json.loads((source/"manifest.json").read_text())
files={field:entry["file"] for field,entry in manifest["maps"].items()}
files["manifest"]="manifest.json"
originals={field:(source/name).read_bytes() for field,name in files.items()}

with tempfile.TemporaryDirectory(prefix="liminal-atrium-terrazzo-") as temp:
    root=Path(temp)
    # No existing files overwritten: each independent output is new.
    for name in ("bake-one","bake-two"):
        output=root/name
        subprocess.run([sys.executable,str(generator),str(output)],check=True,timeout=90)
        assert {p.name for p in output.iterdir()}==set(files.values())
        assert all((output/name).read_bytes()==originals[field] for field,name in files.items())
    for field,name in files.items():
        for case in ("missing","tamper"):
            folder=root/f"{case}-{field}"
            shutil.copytree(project,folder,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
            (folder/".atrium-terrazzo-test-copy").write_text("disposable terrazzo pin fixture")
            if case=="missing":
                (folder/"surface_maps"/name).unlink()
            env=dict(os.environ,XDG_DATA_HOME=str(root/f"{case}-{field}-data"),
                     XDG_CONFIG_HOME=str(root/f"{case}-{field}-config"),XDG_CACHE_HOME=str(root/f"{case}-{field}-cache"))
            result=subprocess.run([godot,"--headless","--path",str(folder),"--script","res://smoke_city_atmosphere.gd","--","atrium-terrazzo-fallback",case,field],
                                  env=env,text=True,capture_output=True,timeout=90)
            print(result.stdout,result.stderr)
            assert result.returncode==0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
            if case=="tamper":
                # Actual test restores the single altered byte only after
                # verifying the resumed 256 fallback and explicit retry.
                assert (folder/"surface_maps"/name).read_bytes()==originals[field]
            else:
                assert not (folder/"surface_maps"/name).exists()
            assert all((source/name).read_bytes()==originals[field] for field,name in files.items())

    folder=root/"linked-file"
    shutil.copytree(project,folder,ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
    target=root/"same-pinned-bytes.png"
    target.write_bytes(originals["albedo"])
    linked=folder/"surface_maps"/files["albedo"]
    linked.unlink()
    try:
        linked.symlink_to(target)
    except (OSError,NotImplementedError) as exc:
        print("SKIP platform cannot create raw pin symlink:",type(exc).__name__)
    else:
        env=dict(os.environ,XDG_DATA_HOME=str(root/"linked-data"),XDG_CONFIG_HOME=str(root/"linked-config"),XDG_CACHE_HOME=str(root/"linked-cache"))
        result=subprocess.run([godot,"--headless","--path",str(folder),"--script","res://smoke_city_atmosphere.gd","--","atrium-terrazzo-fallback","linked"],
                              env=env,text=True,capture_output=True,timeout=90)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert linked.is_symlink() and target.read_bytes()==originals["albedo"]
print("GODOT_3D_ATRIUM_TERRAZZO_BAKES_AND_FALLBACK_OK")
