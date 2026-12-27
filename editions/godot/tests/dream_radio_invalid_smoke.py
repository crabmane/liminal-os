"""Radio fixed raw source loads fresh; missing or altered bytes stay unavailable."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

project = Path(__file__).resolve().parents[1]
asset = Path("data/radio/skylight-at-887.wav.raw")
with tempfile.TemporaryDirectory(prefix="liminal-radio-raw-") as temp:
    base = Path(temp)
    copy = base / "source"
    shutil.copytree(project, copy, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
    original = (copy / asset).read_bytes()
    for case in ("valid", "missing", "tampered"):
        if case == "missing":
            (copy / asset).unlink()
        elif case == "tampered":
            (copy / asset).write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
        dirs = [base / f"{case}-{name}" for name in ("data", "config", "cache")]
        for folder in dirs:
            folder.mkdir()
        env = dict(os.environ, XDG_DATA_HOME=str(dirs[0]), XDG_CONFIG_HOME=str(dirs[1]), XDG_CACHE_HOME=str(dirs[2]))
        args = [sys.argv[1], "--headless", "--path", str(copy), "--script", "res://tests/dream_radio.gd", "--", "--hr-smoke"]
        expected = "Dream Radio real Station controls"
        if case != "valid":
            args += ["--radio-unavailable"]
            expected = "Dream Radio refused unavailable asset"
        result = subprocess.run(args, env=env, text=True, capture_output=True, timeout=30)
        assert result.returncode == 0 and expected in result.stdout and "SCRIPT ERROR" not in result.stderr, result.stdout + result.stderr
print("Dream Radio fresh, missing and tampered asset checks passed")
