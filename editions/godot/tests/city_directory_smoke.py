"""Actual 2D city-directory keyboard reference, with a tampered disposable project."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="liminal-city-2d-") as temp:
    base = Path(temp)
    invalid = base / "tampered"
    shutil.copytree(PROJECT, invalid, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
    file = invalid / "data/city-layout.json"
    file.write_bytes(file.read_bytes().replace(b'"service": "archive"', b'"service": "shell"'))
    for i, project in enumerate((PROJECT, invalid)):
        dirs = [base / f"{i}-{name}" for name in ("data", "config", "cache")]
        for path in dirs:
            path.mkdir()
        env = dict(os.environ, XDG_DATA_HOME=str(dirs[0]), XDG_CONFIG_HOME=str(dirs[1]), XDG_CACHE_HOME=str(dirs[2]))
        args = [sys.argv[1], "--headless", "--path", str(project), "--script", "res://tests/city_directory_smoke.gd"]
        if i:
            args += ["--", "invalid"]
        result = subprocess.run(args, env=env, text=True, capture_output=True, timeout=45)
        assert result.returncode == 0 and "GODOT_2D_CITY_DIRECTORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr, result.stdout + result.stderr
print("GODOT_2D_CITY_DIRECTORY_AND_REFUSAL_OK")
