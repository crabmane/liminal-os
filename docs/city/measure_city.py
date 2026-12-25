"""Headless Linux process and scene lifecycle evidence. Never measures FPS/GPU."""
import json
import os
from pathlib import Path
import resource
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[2] / "editions/godot-3d"
PROBE = Path(__file__).with_suffix(".gd")


def run(godot, project, profile, argument=None):
    env = dict(os.environ)
    for key, name in (("XDG_DATA_HOME", "data"), ("XDG_CONFIG_HOME", "config"), ("XDG_CACHE_HOME", "cache")):
        target = profile / name
        target.mkdir(exist_ok=True, parents=True)
        env[key] = str(target)
    args = [godot, "--headless", "--path", str(project), "--script", str(PROBE)]
    if argument is not None:
        args += ["--", argument]
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    start = time.monotonic()
    result = subprocess.run(args, env=env, text=True, capture_output=True, timeout=90)
    wall = time.monotonic() - start
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    assert result.returncode == 0 and "GODOT_CITY_MEASURE_OK" in result.stdout and "ERROR:" not in result.stderr, result.stdout + result.stderr
    metrics = next((json.loads(line.split(" ",1)[1]) for line in result.stdout.splitlines() if line.startswith("CITY_GATE_METRICS ")), {})
    report = {"argument":argument or "first", "wall_seconds":round(wall,3), "child_user_cpu_seconds":round(after.ru_utime-before.ru_utime,3), "child_system_cpu_seconds":round(after.ru_stime-before.ru_stime,3), "max_child_rss_kib_so_far":after.ru_maxrss, "scene":metrics}
    print(json.dumps(report, sort_keys=True), flush=True)


if __name__ == "__main__":
    # Linux resource.ru_maxrss is cumulative max of reaped children in KiB, not
    # per-run peak and not GPU memory. Run this script in a fresh Python process.
    assert sys.platform == "linux", "This RSS reporting convention assumes Linux."
    godot = sys.argv[1]
    with tempfile.TemporaryDirectory(prefix="liminal-city-m11-") as temp:
        base = Path(temp)
        profile = base / "profile"
        run(godot, PROJECT, profile)
        run(godot, PROJECT, profile, "reopen")
        tampered = base / "tampered"
        shutil.copytree(PROJECT, tampered, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
        file = tampered / "city-layout.json"
        registry = json.loads(file.read_text())
        a,b = registry["buildings"][:2]
        a["x"],b["x"] = b["x"],a["x"]
        a["z"],b["z"] = b["z"],a["z"]
        file.write_text(json.dumps(registry))
        run(godot, tampered, base / "invalid", "invalid-registry")
    print("CITY_HEADLESS_LIFECYCLE_GATE_OK")
