"""Actual Memory, Technology, Agent and Research annex walks, local notebook continuity and restarted process."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="liminal-city-memory-") as temp:
    base = Path(temp)
    data, config, cache = (base / name for name in ("data", "config", "cache"))
    for directory in (data, config, cache):
        directory.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(data), XDG_CONFIG_HOME=str(config), XDG_CACHE_HOME=str(cache))
    command = [sys.argv[1], "--headless", "--path", str(PROJECT), "--script", "res://smoke_city_memory.gd"]
    panel = subprocess.run([sys.argv[1], "--headless", "--path", str(PROJECT), "--script", "res://smoke_research_panel.gd"], env=env, text=True, capture_output=True, timeout=100)
    print(panel.stdout,panel.stderr)
    assert panel.returncode==0 and "City research panel checks passed" in panel.stdout and "SCRIPT ERROR" not in panel.stderr
    for args in ([], ["research"], ["reopen"]):
        result = subprocess.run(command + ["--", *args], env=env, text=True, capture_output=True, timeout=100)
        print(result.stdout, result.stderr)
        assert result.returncode == 0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    note = data / "liminal-os-3d-preview" / "archive-preview-v1.txt"
    assert note.read_text() == "Memory annex continuity."
    assert not (note.parent / "city-layout-v1.json").exists()
    invalid = base / "tampered"
    shutil.copytree(PROJECT, invalid, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
    registry = invalid / "city-layout.json"
    # Valid shape/version, only one reviewed coordinate differs.
    canonical = registry.read_bytes()
    for old, changed in ((b'"x": 34, "z": 118', b'"x": 35, "z": 118'),
                         (b'"x": -34, "z": 118', b'"x": -35, "z": 118'),
                         (b'"x": -4, "z": 152', b'"x": -5, "z": 152'),
                         (b'"x": 10, "z": 152', b'"x": 11, "z": 152')):
        assert old in canonical
        registry.write_bytes(canonical.replace(old, changed))
        result = subprocess.run([sys.argv[1], "--headless", "--path", str(invalid), "--script",
                                 "res://smoke_city_memory.gd", "--", "invalid"],
                                env=env, text=True, capture_output=True, timeout=100)
        print(result.stdout, result.stderr)
        assert result.returncode == 0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert note.read_text() == "Memory annex continuity."
