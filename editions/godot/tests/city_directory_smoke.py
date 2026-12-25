"""Actual 2D city-directory keyboard reference, with a tampered disposable project."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="liminal-city-2d-") as temp:
    base = Path(temp)
    invalid = base / "tampered"
    shutil.copytree(PROJECT, invalid, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
    file = invalid / "data/city-layout.json"
    file.write_bytes(file.read_bytes().replace(b'"service": "archive"', b'"service": "shell"'))
    for i, project in enumerate((PROJECT, invalid)):
        dirs = [base / f"{i}-{name}" for name in ("data", "config", "cache")]
        for path in dirs:
            path.mkdir()
        env = dict(os.environ, XDG_DATA_HOME=str(dirs[0]), XDG_CONFIG_HOME=str(dirs[1]), XDG_CACHE_HOME=str(dirs[2]))
        args = [sys.argv[1], "--headless", "--path", str(project), "--script", "res://tests/city_directory_smoke.gd"]
        if i:
            args += ["--", "invalid"]
        result = subprocess.run(args, env=env, text=True, capture_output=True, timeout=45)
        assert result.returncode == 0 and "GODOT_2D_CITY_DIRECTORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr, result.stdout + result.stderr
print("GODOT_2D_CITY_DIRECTORY_AND_REFUSAL_OK")

# Cross-edition contract check: compare the 2D parsed records and actual
# projected bay/furniture geometry/colors with the current 3D runtime nodes.
import json
with tempfile.TemporaryDirectory(prefix="liminal-retail-layout-parity-") as temp:
    base = Path(temp)
    fixtures = []
    for seed in (0, 42, 731, 9999):
        fixtures.append(json.dumps({"seed": seed, "version": 1}, sort_keys=True, separators=(",", ":")))
        for decor in ("original", "quiet-plaza", "open-skyline", "minimal"):
            fixtures.append(json.dumps({"decor": decor, "seed": seed, "version": 2}, sort_keys=True, separators=(",", ":")))
            for retail in ("original", "display-counters", "quiet-seating"):
                fixtures.append(json.dumps({"decor": decor, "retail": retail, "seed": seed, "version": 3}, sort_keys=True, separators=(",", ":")))
    fixtures.extend([
        '{"seed":42,"version":1} ', '{"seed":42.0,"version":1}', '{"seed":42,"seed":42,"version":1}',
        '{"seed":42,"version":1,"path":"../../user.json"}', '{"seed":true,"version":1}',
        '{"seed":-1,"version":1}', '{"seed":10000,"version":1}', '{"seed":42,"version":4}',
        '{"decor":"original","retail":"unknown","seed":42,"version":3}',
        '{"decor":"unknown","seed":42,"version":2}', '{"seed":42,"version":1}\n',
    ])
    fixture_path = base/"fixtures.json"
    fixture_path.write_text(json.dumps(fixtures))
    scripts = {
        PROJECT: '''extends SceneTree
const Review=preload("res://src/retail_layout_review.gd")
func _initialize():
	var inputs: Array=JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
	var results: Array=[]
	for text: String in inputs:
		var record:=Review.decode(text)
		if record.is_empty():
			results.append({})
		else:
			record.erase("version")
			results.append({"record":record,"bays":Review.bays(record.seed),"furniture":Review.furniture(record.retail)})
	print("LAYOUT_PARITY "+JSON.stringify(results))
	quit()
''',
        PROJECT.parent/"godot-3d": '''extends SceneTree
const City=preload("res://city.gd")
func _initialize():
	call_deferred("_run")
func _run():
	var city:=City.new()
	root.add_child(city)
	var inputs: Array=JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
	var results: Array=[]
	for text: String in inputs:
		var record:=City.decode_layout(text)
		if record.is_empty():
			results.append({})
			continue
		record["retail"]=record.get("retail","original")
		city.preview_layout(record.seed)
		city.retail_layout=record.retail
		city._apply_retail_furniture()
		var bays: Array=[]
		for shelf in city.retail_shelves:
			var body: StaticBody3D=shelf.get_parent()
			var width: Vector3=shelf.mesh.size
			bays.append({"id":str(body.name),"x":snappedf(body.global_position.x,.01),"z":snappedf(body.global_position.z,.01),"width":snappedf(width.x,.01),"depth":snappedf(width.z,.01),"color":"#"+shelf.material_override.albedo_color.to_html(false)})
		var furniture: Array=[]
		if city.retail_layout!="original":
			for body in city.retail_furniture[city.retail_layout].bodies:
				var width: Vector3=body.get_child(0).mesh.size
				furniture.append({"x":snappedf(body.global_position.x,.01),"z":snappedf(body.global_position.z,.01),"width":snappedf(width.x,.01),"depth":snappedf(width.z,.01)})
		results.append({"record":record,"bays":bays,"furniture":furniture})
	print("LAYOUT_PARITY "+JSON.stringify(results))
	quit()
''',
    }
    results = []
    for i, (project, script) in enumerate(scripts.items()):
        path = base/f"review{i}.gd"
        path.write_text(script)
        profiles = [base/f"{i}-{name}" for name in ("data", "config", "cache")]
        for profile in profiles:
            profile.mkdir()
        env = dict(os.environ, XDG_DATA_HOME=str(profiles[0]), XDG_CONFIG_HOME=str(profiles[1]), XDG_CACHE_HOME=str(profiles[2]))
        run = subprocess.run([sys.argv[1], "--headless", "--path", str(project), "--script", str(path), "--", str(fixture_path)], env=env, capture_output=True, text=True, timeout=45)
        assert run.returncode == 0 and "SCRIPT ERROR" not in run.stderr, run.stdout[-2000:] + run.stderr[-2000:]
        line = next(row.removeprefix("LAYOUT_PARITY ") for row in run.stdout.splitlines() if row.startswith("LAYOUT_PARITY "))
        results.append(json.loads(line))
    assert len(results[0]) == len(fixtures) == len(results[1])
    for fixture, first, second in zip(fixtures, *results):
        assert first == second, (fixture, first, second)
    assert sum(bool(row) for row in results[0]) == 68
    print("GODOT_2D_3D_PORTABLE_LAYOUT_PARITY_OK", len(fixtures))
