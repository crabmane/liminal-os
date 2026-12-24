"""Real reports from disposable Electron and Godot 2D runtime state, presented in 3D."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
REPO = PROJECT.parents[1]
FLAT = REPO / "editions/godot"
GODOT = sys.argv[1]
with tempfile.TemporaryDirectory(prefix="liminal-3d-reports-") as tmp:
    root = Path(tmp)
    def env(where):
        where.mkdir(exist_ok=True)
        return {**os.environ, **{k: str(where) for k in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
    def run(cmd, where):
        result = subprocess.run(cmd, cwd=REPO, env=env(where), text=True, capture_output=True, timeout=90)
        assert result.returncode == 0 and "SCRIPT ERROR" not in result.stderr, result.stdout + result.stderr
        return result.stdout.strip().splitlines()[-1]
    flat = root / "flat"
    cmd = [GODOT, "--headless", "--path", str(FLAT), "--script"]
    assert run(cmd + ["res://tests/worker_stage_smoke.gd", "--", "--worker-stage-fixture", "--offline-fixture"], flat) == "GODOT_HANDOFF_STAGED"
    profile, = flat.rglob("colony-v1.json")
    before = profile.read_bytes()
    summary = json.loads(run(cmd + ["res://src/runtime_status.gd", "--", "--core-summary"], flat))
    trace = json.loads(run(cmd + ["res://src/runtime_status.gd", "--", "--task-trace", "1"], flat))
    assert summary["tasks"]["queued"] == 1 and trace["state"] == "queued"
    assert before == profile.read_bytes() and not profile.with_name(profile.name + ".writer").exists()
    # Direct invocation of the existing route handler reads the same real harness database.
    # Deliberately avoids a network listener or provider; the task is never executed.
    world = root / "electron"
    script = """
const {Harness} = require('./src/harness');
const {Runner} = require('./src/harness/runner');
const {routes} = require('./src/harness/api');
const h = new Harness(process.argv[1]); const r = new Runner(h);
try {
  const a = h.createAgent({name:'Example', profession:'Engineer', provider:{kind:'scripted',script:[{say:'never executed'}]}});
  const p = h.createProject({name:'Example'});
  const t = h.createTask({agentId:a.id, projectId:p.id, title:'Synthetic',goal:'Never run'});
  const rs = routes(h,r);
  const read = path => {const route = rs.find(x=>x.method==='GET'&&x.path.test(path)); return route.run(path.match(route.path));};
  console.log(JSON.stringify([read('/v1/core-summary'),read('/v1/task-trace/'+t.id)]));
} finally {r.close();h.close();}
"""
    es, et = json.loads(run(["node", "-e", script, str(world)], root / "node"))
    assert es["tasks"]["queued"] == 1 and et["recent"] == ["queued"]
    rows = []
    def add(name, data, contains):
        path = root / (name + ".json")
        path.write_text(json.dumps(data), encoding="utf8")
        rows.append({"path":str(path),"contains":contains})
    add("flat-summary",summary,["Godot 2D", "not live", "Queued 1"])
    add("flat-trace",trace,["Godot 2D","Task state at capture: queued","Recent: queued"])
    add("electron-summary",es,["Electron","not live","Queued 1"])
    add("electron-trace",et,["Electron","Task state at capture: queued"])
    add("unavailable",{"version":1,"operation":"core_summary","edition":"godot","available":False,"dispatch_paused":None,"tasks":None},["Source reported unavailable"])
    for index,data in enumerate([
        {**es,"version":2}, {**es,"secret":"fake"}, {**es,"tasks":{**es["tasks"],"running":-1}},
        {**es,"tasks":{**es["tasks"],"done":0.5}}, {**es,"tasks":{**es["tasks"],"done":True}},
        {**et,"state":"invented"}, {**et,"recent":["queued"]*17}, {**et,"available":False},
        {**es,"available":False}, {"version":1}, ["not a report"], {**es,"edition":[]},
    ]):
        add("invalid-"+str(index),data,["Not a supported LIMINAL CORE report"])
    add("oversize","x"*5000,["Report exceeds 4 KiB"])
    plan = root / "plan.json"
    plan.write_text(json.dumps(rows), encoding="utf8")
    prior = {r["path"]:Path(r["path"]).read_bytes() for r in rows}
    assert run([GODOT,"--headless","--path",str(PROJECT),"--script","res://smoke_core_snapshot.gd","--",str(plan)],root/"3d") == "GODOT_3D_CORE_SNAPSHOT_OK"
    assert all(Path(p).read_bytes() == b for p,b in prior.items()) and profile.read_bytes() == before
print("GODOT_3D_REAL_CORE_REPORTS_OK")
