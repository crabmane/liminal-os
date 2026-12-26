"""Run real City Central source rehearsals in an isolated, offline profile."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
ROOT = PROJECT.parents[1]
assert (ROOT / "src/core/city-layout.json").read_bytes() == (PROJECT / "city-layout.json").read_bytes()
with tempfile.TemporaryDirectory(prefix="liminal-city-") as temp:
    base = Path(temp)
    data, config, cache = [base / name for name in ("data", "config", "cache")]
    for directory in (data, config, cache):
        directory.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(data), XDG_CONFIG_HOME=str(config), XDG_CACHE_HOME=str(cache))
    command = [sys.argv[1], "--headless", "--path", str(PROJECT), "--script", "res://smoke_city.gd"]
    def run(*args):
        result = subprocess.run(command + ["--", *args], env=env, text=True, capture_output=True, timeout=100)
        assert result.returncode == 0 and "GODOT_3D_CITY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr, result.stdout + result.stderr
    run()
    run("reopen")
    save = data / "liminal-os-3d-preview" / "city-layout-v1.json"
    # Exact canonical v1 bytes emitted by the previous seed-only writer.
    save.write_text('{"seed":231,"version":1}', encoding="utf-8")
    run("migrate")
    run("migrated")
    save.write_text("{invalid", encoding="utf-8")
    run("malformed")
    assert save.read_text() == "{invalid"
    for invalid in (b" " * 129, b'{"seed":4,"version":1,"seed":5}', b"\xff",
                    b'{"decor":"../asset","seed":4,"version":2}',
                    b'{"decor":"minimal","seed":4,"version":2,"x":3}',
                    b'{"decor":"minimal","decor":"original","seed":4,"version":2}',
                    b'{"decor":"minimal","seed":4.0,"version":2}',
                    b'{"decor":"minimal","seed":4,"version":3}',
                    b'{"decor":"original","retail":"../path","seed":4,"version":3}',
                    b'{"decor":"original","retail":false,"seed":4,"version":3}',
                    b'{"decor":"original","retail":"quiet-seating","seed":4,"version":3,"x":1}',
                    b'{"decor":"original","retail":"quiet-seating","retail":"display-counters","seed":4,"version":3}',
                    b'{"decor":"original","retail":"quiet-seating","seed":4.0,"version":3}',
                    b'{"decor":false,"seed":4,"version":2}' ):
        save.write_bytes(invalid)
        run("refused")
        assert save.read_bytes() == invalid
    if os.name != "nt":
        # A linked profile record cannot redirect City Layout writes.
        outside = base / "untouched.json"
        outside.write_bytes(b'{"seed":231,"version":1}')
        save.unlink()
        save.symlink_to(outside)
        run("refused")
        assert save.is_symlink() and outside.read_bytes() == b'{"seed":231,"version":1}'
print("GODOT_3D_CITY_REAL_ROUTE_AND_PERSISTENCE_OK")
