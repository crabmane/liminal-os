"""Cross-edition arithmetic oracle and real 2D Station headless keyboard/form rehearsal."""
from pathlib import Path
import os
import json
import math
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]

def main():
    godot = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    assert godot, "Godot not found"
    with tempfile.TemporaryDirectory(prefix="liminal-calculator-") as d:
        tmp = Path(d)
        env = dict(os.environ)
        env.update({k: str(tmp) for k in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        oracle = subprocess.run(["node", str(PROJECT/"tests/calculator_oracle.mjs")], check=True, capture_output=True)
        fixture = tmp / "oracle.json"
        fixture.write_bytes(oracle.stdout)
        base = [godot, "--headless", "--path", str(PROJECT)]
        # Initialize a disposable baseline profile. The actual desktop journey
        # must preserve profile bytes and modification time.
        init = subprocess.run(base + ["--script","res://tests/mall_hub_desktop_stage.gd","--","--mall-hub-desktop-stage","prepare"], env=env, capture_output=True, text=True, timeout=45)
        assert init.returncode == 0 and "MALL_HUB_DESKTOP_OK:prepare" in init.stdout and "SCRIPT ERROR" not in init.stdout + init.stderr, init.stdout + init.stderr
        profiles = list(tmp.rglob("colony-v1.json"))
        assert len(profiles) == 1, profiles
        profile = profiles[0]
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
        run = subprocess.run(base + ["--script","res://tests/calculator_desktop_smoke.gd","--","--calculator-fixtures",str(fixture)],
                             env=env, capture_output=True, text=True, timeout=45)
        logs = run.stdout + run.stderr
        assert run.returncode == 0 and "CALCULATOR_DESKTOP_OK:" in logs and "SCRIPT ERROR" not in logs, logs
        actual, = [json.loads(line.split(":",1)[1]) for line in logs.splitlines() if line.startswith("CALCULATOR_ORACLE:")]
        expected = json.loads(oracle.stdout)
        assert len(actual) == len(expected)
        for i,(a,e) in enumerate(zip(actual, expected)):
            assert a["ok"] == e["ok"], (i,a,e)
            if a["ok"]:
                # Independent Python's decimal-to-double parse avoids Godot JSON
                # reparsing the expected value. Compare binary64 results within
                # 4 ulps for engine conversion/formatting differences, exactly 0.
                x,y = float(a["value"]),float(e["value"])
                assert x == y or y != 0 and abs(x-y) <= 4*math.ulp(y), (i,x,y,e)
            else:
                assert a["error"] == e["error"], (i,a,e)
        print(f"Cross-edition oracle: {len(expected)} cases")
        assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp
        assert not profile.with_name(profile.name+".writer").exists()
        print("\n".join(line for line in logs.splitlines() if not line.startswith("CALCULATOR_ORACLE:")))

if __name__ == "__main__":
    main()
