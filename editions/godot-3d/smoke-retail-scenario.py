"""Actual optional fictional Retail activity and no-persistence restart."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project = Path(__file__).resolve().parent
command = [sys.argv[1], "--headless", "--path", str(project), "--script", "res://smoke_retail_scenario.gd"]
with tempfile.TemporaryDirectory(prefix="liminal-retail-scenario-") as temp:
    base = Path(temp)
    paths = [base / name for name in ("data", "config", "cache")]
    for path in paths:
        path.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(paths[0]), XDG_CONFIG_HOME=str(paths[1]), XDG_CACHE_HOME=str(paths[2]))
    def run(*args):
        result = subprocess.run(command + ["--", *args], env=env, text=True, capture_output=True, timeout=110)
        print(result.stdout, result.stderr)
        assert result.returncode == 0 and "GODOT_3D_RETAIL_SCENARIO_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        return result.stdout
    output = run()
    signature = next(line.split()[1] for line in output.splitlines() if line.startswith("SCENARIO_SEED_SIGNATURE "))
    run("reopen", signature)
    folder = paths[0] / "liminal-os-3d-preview"
    assert not (folder / "city-layout-v1.json").exists()
print("GODOT_3D_RETAIL_SCENARIO_RESTART_OK")
