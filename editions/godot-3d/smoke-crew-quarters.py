"""Use actual Electron and Godot 2D exported identities; no provider calls."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
REPO = PROJECT.parents[1]
GODOT = sys.argv[1]

with tempfile.TemporaryDirectory(prefix="liminal-3d-crew-") as temp:
    root = Path(temp)
    def run(cmd, home):
        home.mkdir(exist_ok=True)
        env = dict(os.environ, XDG_DATA_HOME=str(home), XDG_CONFIG_HOME=str(home), XDG_CACHE_HOME=str(home))
        if cmd[0] == GODOT:
            cmd = [cmd[0], "--log-file", str(root / "godot-test.log"), *cmd[1:]]
        done = subprocess.run(cmd, cwd=REPO, env=env, capture_output=True, text=True, timeout=90)
        assert done.returncode == 0 and "SCRIPT ERROR" not in done.stderr, done.stdout + done.stderr
        return done.stdout
    world = root / "electron"
    e = root / "electron.json"
    script = root / "script.json"
    script.write_text('[{"say":"never run"}]')
    for name in ["Wren", "Ada", "é"*32, *[f"Crew {i:02d}" for i in range(13)]]:
        run(["node", "src/harness/cli.js", "agent", "add", "--name", name, "--provider", "scripted", "--script", str(script), "--dir", str(world)], root / "node")
    run(["node", "src/harness/cli.js", "agent", "export", "--out", str(e), "--dir", str(world)], root / "node")
    e_rows = json.loads(e.read_text())["identities"]
    assert len(e_rows) == 16
    flat = root / "flat"
    plan = root / "flat-plan.json"
    base = [GODOT, "--headless", "--path", str(REPO / "editions/godot"), "--script", "res://tests/crew_card_export_stage.gd", "--", "--crew-card-export-stage"]
    plan.write_text(json.dumps({"names":["Kit"]}))
    run(base + ["made", str(plan)], flat)
    plan.write_text(json.dumps({"name":"Kit"}))
    run(base + ["saved", str(plan)], flat)
    f, = flat.rglob("crew-identity.json")
    f_rows = json.loads(f.read_text())["identities"]
    invalid = root / "invalid.json"
    invalid.write_text(json.dumps({"format":"liminal-identity/1","identities":[{"id":"fake","name":"fake"}]}))
    home = root / "3d"
    store = home / "liminal-os-3d-preview"
    store.mkdir(parents=True)
    kept = store / "traveler-v1.json"
    held = e_rows[0]
    kept.write_text(json.dumps({"format":"liminal-3d-traveler/1","id":held["id"],"name":held["name"]}))
    (store / "archive-preview-v1.txt").write_text("Kept notebook.")
    jobs = root / "jobs.json"
    jobs.write_text(json.dumps({"electron":str(e),"flat":str(f),"invalid":str(invalid),
                                "e_ids":[r["id"] for r in e_rows],"f_ids":[r["id"] for r in f_rows],
                                "held":held["id"],"held_name":held["name"]}))
    def snapshot():
        return {str(p):p.read_bytes() for d in [store,world,flat] for p in d.rglob("*") if p.is_file()} | {str(p):p.read_bytes() for p in [e,f,invalid]}
    before = snapshot()
    for _ in range(2):
        output = run([GODOT,"--headless","--path",str(PROJECT),"--script","res://smoke_crew_quarters.gd","--",str(jobs)], home)
        assert "GODOT_3D_CREW_QUARTERS_OK" in output, output
        after = snapshot()
        assert before == after, ("Read-only roster changed a source edition or persisted a roster.", [p for p in before.keys() | after.keys() if before.get(p) != after.get(p)])
    # Explicit test-only flag: a third run writes the native UI marker, never
    # roster or task data. The original profile and source cards remain unchanged.
    marker = store / "archive-rehearsal.state"
    assert not marker.exists()
    output = run([GODOT,"--headless","--path",str(PROJECT),"--script","res://smoke_crew_quarters.gd","--",str(jobs),"--archive-rehearsal"], home)
    assert "GODOT_3D_CREW_QUARTERS_OK" in output, output
    assert marker.read_text() == "roster_closed true true\n"
    after = snapshot()
    del after[str(marker)]
    assert after == before, "Rehearsal flag changed saved data other than its state marker."
print("GODOT_3D_REAL_CREW_PORTRAITS_OK")
