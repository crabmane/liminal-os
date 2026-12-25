"""Optional three-edition source oracle: Godot 4.x and Node 24+ already installed.

Runs the existing 2D city smoke and its 79-case actual 2D/3D node oracle,
then compares the actual renderer module against the exact same fixtures.
No user profile, account, API, files or live scene inputs are used.
"""
import json
from pathlib import Path
import runpy
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    raise SystemExit("Usage: python scripts/check-retail-layout-parity.py /path/to/godot")
oracle = runpy.run_path(str(ROOT / "editions/godot/tests/city_directory_smoke.py"))
fixtures = oracle["fixtures"]
godot_2d, godot_3d = oracle["results"]
code = """
import fs from 'node:fs';
import {reviewRetailLayout} from './src/ui/retail-layout-panel.mjs';
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const output=await Promise.all(input.map(async value=>{
  const r=await reviewRetailLayout(value);
  if(!r)return {};
  delete r.record.version;
  return r;
}));
process.stdout.write(JSON.stringify(output));
"""
run = subprocess.run(["node", "--input-type=module", "-e", code], input=json.dumps(fixtures),
                     capture_output=True, text=True, cwd=ROOT, timeout=45, check=True)
electron = json.loads(run.stdout)
assert len(electron) == len(godot_2d) == len(godot_3d) == 79
for fixture, a, b, c in zip(fixtures, electron, godot_2d, godot_3d):
    assert a == b == c, (fixture, a, b, c)
assert sum(bool(row) for row in electron) == 68
print("ELECTRON_GODOT_2D_3D_PORTABLE_LAYOUT_PARITY_OK", len(fixtures), "68 valid, 11 refused")
