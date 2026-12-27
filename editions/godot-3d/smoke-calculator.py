"""Actual Godot 3D source Calculator, shared Electron oracle and profile isolation."""
from pathlib import Path
import os
import json
import math
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
GODOT2D = PROJECT.parent / "godot"

def main():
    godot = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    assert godot, "Godot not found"
    assert (PROJECT/"calculator.gd").read_bytes() == (GODOT2D/"src/calculator.gd").read_bytes(), "Calculator parsers diverged"
    with tempfile.TemporaryDirectory(prefix="liminal-calculator-3d-") as d:
        tmp = Path(d)
        data, config, cache = (tmp / name for name in ("data", "config", "cache"))
        for path in (data, config, cache): path.mkdir()
        env = dict(os.environ, XDG_DATA_HOME=str(data), XDG_CONFIG_HOME=str(config), XDG_CACHE_HOME=str(cache))
        oracle = subprocess.run(["node", str(GODOT2D/"tests/calculator_oracle.mjs")], check=True, capture_output=True)
        fixture = tmp / "oracle.json"
        fixture.write_bytes(oracle.stdout)
        profile = data/"liminal-os-3d-preview"
        profile.mkdir()
        layout = profile/"city-layout-v1.json"
        note = profile/"archive-preview-v1.txt"
        layout.write_bytes(b'{"decor":"original","seed":731,"version":2}')
        note.write_bytes(b"Existing calculator rehearsal note.")
        saved = {p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in profile.iterdir()}
        run = subprocess.run([godot,"--headless","--path",str(PROJECT),"--script","res://smoke_calculator.gd",
                              "--","--calculator-fixtures",str(fixture)],env=env,capture_output=True,text=True,timeout=60)
        logs = run.stdout + run.stderr
        assert run.returncode == 0 and "GODOT_3D_CALCULATOR_OK:" in logs and "SCRIPT ERROR" not in logs, logs
        actual, = [json.loads(line.split(":",1)[1]) for line in logs.splitlines() if line.startswith("CALCULATOR_ORACLE:")]
        expected = json.loads(oracle.stdout)
        assert len(actual) == len(expected)
        for i,(a,e) in enumerate(zip(actual,expected)):
            assert a["ok"] == e["ok"], (i,a,e)
            if a["ok"]:
                x,y=float(a["value"]),float(e["value"])
                assert x==y or y!=0 and abs(x-y)<=4*math.ulp(y), (i,x,y,e)
            else:
                assert a["error"] == e["error"], (i,a,e)
        assert {p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in profile.iterdir() if p.is_file()} == saved
        print(f"Identical 2D/3D parser; cross-edition oracle: {len(expected)} cases")
        print("\n".join(line for line in logs.splitlines() if not line.startswith("CALCULATOR_ORACLE:")))

if __name__ == "__main__":
    main()
