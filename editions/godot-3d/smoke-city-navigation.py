"""Run the actual Central map and approach travel with a disposable profile."""
import os
from pathlib import Path
import subprocess
import shutil
import sys
import tempfile

project = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-city-navigation-") as temp:
    base = Path(temp)
    data, config, cache = [base / name for name in ("data", "config", "cache")]
    for directory in (data, config, cache):
        directory.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(data), XDG_CONFIG_HOME=str(config), XDG_CACHE_HOME=str(cache))
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_navigation.gd"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_NAVIGATION_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_navigation.gd", "--", "all-sites"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_NAVIGATION_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    for stage in ("marker-guide", "marker-guide-raised"):
        result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                                 "--script", "res://smoke_city_navigation.gd", "--", stage],
                                env=env, text=True, capture_output=True, timeout=100)
        print(result.stdout, result.stderr)
        assert result.returncode == 0 and "GODOT_3D_CITY_NAVIGATION_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    # The search rehearsal uses a separate actual persisted cosmetic layout
    # and existing note; no unreviewed change to either may be made by travel.
    search = base / "search"
    for name in ("data", "config", "cache"):
        (search / name).mkdir(parents=True)
    profile = search / "data" / "liminal-os-3d-preview"
    profile.mkdir()
    layout = profile / "city-layout-v1.json"
    note = profile / "archive-preview-v1.txt"
    layout.write_bytes(b'{"decor":"original","seed":731,"version":2}')
    note.write_bytes(b"Existing search rehearsal note.")
    expected = (layout.read_bytes(), note.read_bytes())
    search_env = dict(env,XDG_DATA_HOME=str(search/"data"),XDG_CONFIG_HOME=str(search/"config"),XDG_CACHE_HOME=str(search/"cache"))
    invalid = base / "tampered"
    shutil.copytree(project, invalid, ignore=shutil.ignore_patterns(".godot","build","__pycache__"))
    registry = invalid / "city-layout.json"
    canonical = registry.read_bytes()
    registry.write_bytes(canonical.replace(b'"x": 40, "z": 150',b'"x": 41, "z": 150'))
    for target,stage in [(project,"search"),(project,"search-reopen"),(invalid,"search-invalid")]:
        result=subprocess.run([sys.argv[1],"--headless","--path",str(target),"--script","res://smoke_city_navigation.gd","--",stage],env=search_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_NAVIGATION_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert (layout.read_bytes(),note.read_bytes())==expected
    print("GODOT_3D_CITY_SEARCH_PERSISTENCE_AND_REFUSAL_OK")
