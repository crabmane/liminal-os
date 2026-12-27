"""Actual 2D UI and byte-identical 2D/3D parser of real Electron reports."""
import os
from pathlib import Path
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parents[1]
THREE_D = PROJECT.parent / "godot-3d"
spec = importlib.util.spec_from_file_location("portable_counts_fixtures", REPO / "test/portable-counts-fixtures.py")
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)
assert (PROJECT / "src/portable_counts_review.gd").read_bytes() == (THREE_D / "portable_counts_review.gd").read_bytes()

with tempfile.TemporaryDirectory(prefix="liminal-portable-counts-") as tmp:
    base = Path(tmp)
    data, config, cache = (base / name for name in ("data", "config", "cache"))
    for directory in (data, config, cache):
        directory.mkdir()
    env = dict(os.environ, XDG_DATA_HOME=str(data), XDG_CONFIG_HOME=str(config), XDG_CACHE_HOME=str(cache))
    first, second = fixture.operations_fixture(base / "fixture-profile", env)
    scoped, assigned = fixture.workforce_fixture(base / "workforce-fixture", env)
    inputs = [{"text": s, "valid": True} for s in (scoped, first, assigned, second)]
    def changed(mutator):
        x=json.loads(scoped)
        mutator(x)
        return json.dumps(x,separators=(",",":"))
    bad = [
        scoped.replace('"roster":3','"roster":4'),
        scoped.replace('"roster":3','"roster":3,"name":"PRIVATE"'),
        scoped.replace('"roster":3','"roster":3,"roster":3'),
        scoped.replace('"roster":3','"roster":03'),
        scoped.replace('"roster":3','"roster":3.0'),
        scoped.replace('"projectFiltered":1','"projectFiltered":2'),
        scoped.replace('"employeeFiltered":0','"employeeFiltered":1'),
        scoped.replace('"unassignedOnly":0','"unassignedOnly":1'),
        scoped.replace('"running":1','"running":0'),
        scoped + " " * 1025, scoped + ",", scoped + "\u202e",
        changed(lambda x: x["categories"].update({"no-scoped-work":0,"unknown":1})),
        changed(lambda x: x["categories"].update({"active":0,"no-scoped-work":2})),
        changed(lambda x: (x["categories"].update({"active":0,"blocked":0,"no-scoped-work":3}),x["tasks"].update({"running":0,"queued":0,"total":1}))),
        changed(lambda x: (x["categories"].update({"active":0,"blocked":0,"no-scoped-work":3}),x["tasks"].update({"running":0,"approval":0,"total":1}))),
        first.replace('"queued":3','"queued":7'),
    ]
    assert all(s not in [scoped,first,assigned,second] for s in bad)
    inputs += [{"text": s, "valid": False} for s in bad]
    corpus = base / "corpus.json"
    corpus.write_text(json.dumps(inputs))
    outputs = []
    for i, (project, resource) in enumerate(((PROJECT, "src/portable_counts_review.gd"), (THREE_D, "portable_counts_review.gd"))):
        script = base / f"parity-{i}.gd"
        script.write_text(f'''extends SceneTree
const Review=preload("res://{resource}")
func _initialize():
	var records=[]
	var inputs: Array=JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
	for row: Dictionary in inputs:
		var r:=Review.review(row.text)
		if r.ok!=row.valid: quit(1); return
		records.append({{"ok":r.ok,"report":r.report,"display":Review.format_review(r)}} if r.ok else {{"ok":false}})
	print("COUNTS_PARITY "+JSON.stringify(records))
	quit()
''')
        run = subprocess.run([sys.argv[1], "--headless", "--path", str(project), "--script", str(script), "--", str(corpus)], env=env, capture_output=True, text=True, timeout=45)
        assert run.returncode == 0 and "SCRIPT ERROR" not in run.stderr, run.stdout + run.stderr
        outputs.append(json.loads(next(row.removeprefix("COUNTS_PARITY ") for row in run.stdout.splitlines() if row.startswith("COUNTS_PARITY "))))
    assert outputs[0] == outputs[1] and len(outputs[0]) == len(inputs)
    print("GODOT_2D_3D_COUNTS_PARITY_OK", len(inputs))
    def stage(project, name):
        run = subprocess.run([sys.argv[1], "--headless", "--path", str(project), "--script", "res://tests/portable_counts_smoke.gd", "--", name, str(corpus)], env=env, capture_output=True, text=True, timeout=60)
        assert run.returncode == 0 and "GODOT_2D_PORTABLE_COUNTS_OK:"+name in run.stdout and "SCRIPT ERROR" not in run.stderr, run.stdout + run.stderr
        print("GODOT_2D_PORTABLE_COUNTS_OK:"+name)
    stage(PROJECT,"review")
    stage(PROJECT,"reopen")
    invalid = base / "tampered"
    shutil.copytree(PROJECT, invalid, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
    registry = invalid / "data/city-layout.json"
    registry.write_bytes(registry.read_bytes().replace(b'"service": "archive"', b'"service": "shell"'))
    stage(invalid,"invalid")
