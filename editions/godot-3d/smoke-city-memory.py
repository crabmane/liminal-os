"""Actual Memory, Technology, Agent, Research, Enterprise and Retail annex walks, local notebook continuity and restarted process."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
REPO = PROJECT.parents[1]

import importlib.util
fixture_spec = importlib.util.spec_from_file_location("portable_counts_fixtures", REPO / "test/portable-counts-fixtures.py")
fixture_module = importlib.util.module_from_spec(fixture_spec)
fixture_spec.loader.exec_module(fixture_module)
operations_fixture, workforce_fixture = fixture_module.operations_fixture, fixture_module.workforce_fixture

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
    operations = subprocess.run([sys.argv[1], "--headless", "--path", str(PROJECT), "--script", "res://smoke_operations_panel.gd"], env=env, text=True, capture_output=True, timeout=100)
    print(operations.stdout, operations.stderr)
    assert operations.returncode == 0 and "City operations panel checks passed" in operations.stdout and "SCRIPT ERROR" not in operations.stderr
    broadcast = subprocess.run([sys.argv[1], "--headless", "--path", str(PROJECT), "--script", "res://smoke_broadcast_panel.gd"], env=env, text=True, capture_output=True, timeout=100)
    print(broadcast.stdout, broadcast.stderr)
    assert broadcast.returncode == 0 and "GODOT_3D_BROADCAST_OK" in broadcast.stdout and "SCRIPT ERROR" not in broadcast.stderr
    first, second = operations_fixture(base / "fixture-profile", env)
    scoped, assigned = workforce_fixture(base / "workforce-fixture", env)
    for args in ([], ["research"], ["enterprise", first, second, scoped, assigned], ["reopen"]):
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
                         (b'"x": 10, "z": 152', b'"x": 11, "z": 152'),
                         (b'"x": 40, "z": 150', b'"x": 41, "z": 150'),
                         (b'"x": 36, "z": 22', b'"x": 37, "z": 22'),
                         (b'"x": -36, "z": 22', b'"x": -37, "z": 22'),
                         (b'"x": 24, "z": 97', b'"x": 25, "z": 97'),
                         (b'"x": 28, "z": 70', b'"x": 29, "z": 70')):
        assert old in canonical
        registry.write_bytes(canonical.replace(old, changed))
        result = subprocess.run([sys.argv[1], "--headless", "--path", str(invalid), "--script",
                                 "res://smoke_city_memory.gd", "--", "invalid"],
                                env=env, text=True, capture_output=True, timeout=100)
        print(result.stdout, result.stderr)
        assert result.returncode == 0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert note.read_text() == "Memory annex continuity."

    # Original open shelving is a passive view using the actual existing
    # Notebook/Recovery routes; isolate its note/restart from older fixtures.
    shelves = base / "shelves"
    for name in ("data", "config", "cache"):
        (shelves / name).mkdir(parents=True)
    shelves_env = dict(env, XDG_DATA_HOME=str(shelves/"data"), XDG_CONFIG_HOME=str(shelves/"config"), XDG_CACHE_HOME=str(shelves/"cache"))
    for stage in ("memory-shelves", "memory-shelves-reopen"):
        result = subprocess.run(command+["--",stage],env=shelves_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert "MEMORY_SHELVING_SURFACES [224, 12, 24] shared_triangles=260 six_instances=1560 raw_vertex_normal_bytes=18720" in result.stdout
        assert (shelves/"data"/"liminal-os-3d-preview"/"archive-preview-v1.txt").read_text()=="Original shelves, real notebook."
        assert note.read_text()=="Memory annex continuity."

    # Existing Research/Operations sources are manually reviewed on the
    # exact registered physical consoles; no live provider, no note writes.
    consoles = base / "consoles"
    for name in ("data", "config", "cache"):
        (consoles / name).mkdir(parents=True)
    console_env = dict(env, XDG_DATA_HOME=str(consoles/"data"), XDG_CONFIG_HOME=str(consoles/"config"), XDG_CACHE_HOME=str(consoles/"cache"))
    for _run in range(2):
        result = subprocess.run(command+["--","work-consoles",first],env=console_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert result.stdout.count("body=228 display=60 raw_vertex_normal_bytes=20736")==2
        assert not list((consoles/"data"/"liminal-os-3d-preview").glob("*.txt"))
        assert note.read_text()=="Memory annex continuity."

    # The retail Save test uses its own disposable profile, leaving the
    # previously verified Memory note and no-layout fixture untouched.
    retail = base / "retail"
    for name in ("data","config","cache"):
        (retail/name).mkdir(parents=True)
    retail_env = dict(env,XDG_DATA_HOME=str(retail/"data"),XDG_CONFIG_HOME=str(retail/"config"),XDG_CACHE_HOME=str(retail/"cache"))
    for stage,seed in (("retail",777),("retail-reopen",999)):
        result = subprocess.run(command+["--",stage], env=retail_env, text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        layout = retail/"data"/"liminal-os-3d-preview"/"city-layout-v1.json"
        assert json.loads(layout.read_text())=={"decor":"original","seed":seed,"version":2}
    # Restore the valid registry in a disposable project copy, then alter
    # just one trusted asset byte (same size). No source-project edits.
    registry.write_bytes(canonical)
    asset=invalid/"city_assets"/"CITY_OfficeTower.glb.raw"
    asset_bytes=asset.read_bytes()
    asset.write_bytes(asset_bytes[:-1]+bytes([asset_bytes[-1]^1]))
    broken = base/"asset-profile"
    for name in ("data","config","cache"):
        (broken/name).mkdir(parents=True)
    broken_env=dict(env,XDG_DATA_HOME=str(broken/"data"),XDG_CONFIG_HOME=str(broken/"config"),XDG_CACHE_HOME=str(broken/"cache"))
    result=subprocess.run([sys.argv[1],"--headless","--path",str(invalid),"--script","res://smoke_city_memory.gd","--","retail-tampered-asset"],env=broken_env,text=True,capture_output=True,timeout=100)
    print(result.stdout,result.stderr)
    assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    assert note.read_text()=="Memory annex continuity."
    # The existing renderer may hold a reviewed cache. The explicit geometry
    # action must recheck the raw bytes even then, and fail when absent.
    asset.write_bytes(asset_bytes)
    (invalid/".geometry-test-copy").write_text("disposable geometry cache tamper fixture")
    for stage in ("retail-geometry-cache-tamper","retail-geometry-missing"):
        if stage.endswith("missing"): asset.unlink()
        result=subprocess.run([sys.argv[1],"--headless","--path",str(invalid),"--script","res://smoke_city_memory.gd","--",stage],env=broken_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        if stage.endswith("tamper"): assert asset.read_bytes()==asset_bytes[:-1]+bytes([asset_bytes[-1]^1])
        else: assert not asset.exists()
        assert note.read_text()=="Memory annex continuity."
    asset.write_bytes(asset_bytes)
    (invalid/".geometry-test-copy").unlink()

    # Personal reflection gets a fresh profile, never the Archive fixture.
    def curtain_profile(name):
        profile = base / name
        for sub in ("data","config","cache"): (profile/sub).mkdir(parents=True)
        folder = profile/"data"/"liminal-os-3d-preview"
        folder.mkdir()
        return dict(env,XDG_DATA_HOME=str(profile/"data"),XDG_CONFIG_HOME=str(profile/"config"),XDG_CACHE_HOME=str(profile/"cache")), folder
    curtain_env, folder = curtain_profile("curtain")
    for stage,expected in (("curtain","Dream of an empty theatre."),("curtain-reopen","External edit kept.")):
        result=subprocess.run(command+["--",stage],env=curtain_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert (folder/"curtain-journal-v1.txt").read_text()==expected
        assert not (folder/"archive-preview-v1.txt").exists()
    for kind in ("invalid-bytes","directory","pending","pending-link","journal-link","oversize","journal-hardlink"):
        item_env, folder = curtain_profile("curtain-"+kind)
        name = folder/"curtain-journal-v1.txt"
        pending = folder/"curtain-journal-v1.txt.tmp"
        outside = base/("outside-"+kind)
        outside.write_text("Outside fixture unchanged.")
        if kind=="invalid-bytes": name.write_bytes(b"\xff")
        elif kind=="directory": name.mkdir()
        elif kind=="pending": pending.write_text("Existing pending unchanged.")
        elif kind=="pending-link": pending.symlink_to(outside)
        elif kind=="journal-link": name.symlink_to(outside)
        elif kind=="journal-hardlink":
            # Godot DirAccess.is_link detects symlinks, not hardlink aliases.
            # This deliberately uses only synthetic data inside the fixture.
            os.link(outside,name)
            assert os.path.samefile(outside,name)
        result=subprocess.run(command+["--","curtain-invalid","pending" if kind=="pending-link" else kind],env=item_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert outside.read_text()=="Outside fixture unchanged."
        if kind=="invalid-bytes": assert name.read_bytes()==b"\xff"
        elif kind=="directory": assert name.is_dir()
        elif kind=="pending": assert pending.read_text()=="Existing pending unchanged." and not name.exists()
        elif kind=="pending-link": assert pending.is_symlink() and not name.exists()
        elif kind=="journal-link": assert name.is_symlink()
        elif kind=="journal-hardlink":
            assert name.read_text()=="Replacement reflection." and not os.path.samefile(outside,name)
        else: assert not name.exists()

    # The 3D visitor transfer is fictional and session-local: no profile writes.
    transit_env, folder=curtain_profile("transit")
    result=subprocess.run(command+["--","transit"],env=transit_env,text=True,capture_output=True,timeout=100)
    print(result.stdout,result.stderr)
    assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    assert not list(folder.glob("*.txt")) and not (folder/"city-layout-v1.json").exists()

    custom_env, folder=curtain_profile("retail-custom")
    for stage,seed in (("retail-custom",42),("retail-custom-reopen",999)):
        result=subprocess.run(command+["--",stage],env=custom_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert json.loads((folder/"city-layout-v1.json").read_text())=={"version":3,"seed":seed,"decor":"original","retail":"quiet-seating"}
        assert not (folder/"archive-preview-v1.txt").exists()

    for stage in ("retail-custom-original","retail-custom-original-reopen"):
        result=subprocess.run(command+["--",stage],env=custom_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert (folder/"city-layout-v1.json").read_text()=='{"decor":"original","seed":999,"version":2}'
    for i,hostile in enumerate((b'{"decor":"original","retail":"../path","seed":4,"version":3}', b'{"decor":"original","retail":false,"seed":4,"version":3}', b'{"decor":"original","retail":"quiet-seating","retail":"display-counters","seed":4,"version":3}')):
        invalid_env, invalid_folder=curtain_profile("retail-custom-invalid-"+str(i))
        invalid_file=invalid_folder/"city-layout-v1.json"
        invalid_file.write_bytes(hostile)
        result=subprocess.run(command+["--","retail-custom-invalid"],env=invalid_env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
        assert invalid_file.read_bytes()==hostile

    boundary_env,boundary_folder=curtain_profile("retail-custom-boundary")
    boundary_file=boundary_folder/"city-layout-v1.json"
    boundary_bytes=b'{"decor":"original","retail":"display-counters","seed":42,"version":3}'
    boundary_file.write_bytes(boundary_bytes)
    result=subprocess.run(command+["--","retail-custom-boundary"],env=boundary_env,text=True,capture_output=True,timeout=100)
    print(result.stdout,result.stderr)
    assert result.returncode==0 and "GODOT_3D_CITY_MEMORY_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
    assert boundary_file.read_bytes()==boundary_bytes
