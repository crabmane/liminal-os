"""Actual city outdoor atmosphere test using a disposable profile."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-city-atmosphere-") as temp:
    base = Path(temp)
    data, config, cache = [base / name for name in ("data", "config", "cache")]
    for directory in (data, config, cache):
        directory.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(data), XDG_CONFIG_HOME=str(config), XDG_CACHE_HOME=str(cache))
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "mist"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "atrium-light"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "transit-detail"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "atrium-surfaces"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "transit-high"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "central-high"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "curtain-high"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    result = subprocess.run([sys.argv[1], "--headless", "--path", str(project),
                             "--script", "res://smoke_city_atmosphere.gd", "--", "graphics-profile"],
                            env=env, text=True, capture_output=True, timeout=100)
    print(result.stdout, result.stderr)
    assert result.returncode == 0 and "GODOT_3D_CITY_ATMOSPHERE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
