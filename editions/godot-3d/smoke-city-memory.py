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

# Actual selected-organization MCP stdio results, never invented panel data.
# This fixture only creates disposable scripted identities and queued tasks;
# an explicit local approval-only workflow waits, no Runner/model/tool runs.
def operations_fixture(base, env):
    script = r"""
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {OrganizationRegistry}=require('./src/core/organizations');
const {Harness}=require('./src/harness');
const base=path.resolve(process.argv[1]),registry=new OrganizationRegistry(base);
const a=registry.create({name:'ALPHA synthetic owner'}),b=registry.create({name:'BETA synthetic owner'});
function world(id,label,projects,tasks,waiting){
  const dir=path.join(registry.profileFor(id),'harness'),h=new Harness(dir);
  try{
    const agent=h.createAgent({name:label+' synthetic agent',provider:{kind:'scripted',script:[{say:'Never executed synthetic fixture'}]}});
    const ps=Array.from({length:projects},(_,i)=>h.createProject({name:label+' synthetic project '+i}));
    for(let i=0;i<tasks;i++) assert.equal(h.createTask({projectId:ps[0].id,agentId:agent.id,title:label+' fixture '+i,goal:'Never dispatch'}).status,'queued');
    if(waiting){
      const workflow=h.automation.create({name:'Synthetic approval only',projectId:ps[0].id,steps:[{id:'review',kind:'approval',prompt:'Do not approve synthetic gate'}]});
      assert.equal(h.automation.start(workflow.id).status,'waiting');
    }
  }finally{h.close();}
  return path.join(dir,'harness.db');
}
const files=[world(a.id,'ALPHA',2,3,true),world(b.id,'BETA',1,1,false)];
const bytes=files.map(p=>fs.readFileSync(p));
function call(id){
  const messages=[{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'city-operations-fixture',version:'1'}}},{jsonrpc:'2.0',method:'notifications/initialized'},{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'organization_operations',arguments:{}}}];
  return spawnSync(process.execPath,['scripts/mcp-receipts.js','--organization-operations',base,id],{input:messages.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:15000});
}
function read(id,other){
  registry.select(id);
  const selected=call(id),denied=call(other);
  assert.equal(selected.status,0,selected.stderr);
  assert.notEqual(denied.status,0);assert.equal(denied.stdout,'');
  const lines=selected.stdout.trim().split('\n').map(JSON.parse);
  const result=lines.find(x=>x.id===2).result.content[0].text;
  assert.doesNotMatch(result,/ALPHA|BETA|harness\.db/i);
  for(const idValue of [a.id,b.id]) assert.ok(!result.includes(idValue));
  return result;
}
const first=read(a.id,b.id),second=read(b.id,a.id);
const x=JSON.parse(first),y=JSON.parse(second);
assert.equal(x.projects.total,2);assert.equal(x.tasks.queued,3);assert.equal(x.workflowApprovals.waitingSteps,1);
assert.equal(y.projects.total,1);assert.equal(y.tasks.queued,1);assert.equal(y.workflowApprovals.waitingSteps,0);
for(let i=0;i<files.length;i++){
  assert.deepEqual(fs.readFileSync(files[i]),bytes[i]);
  assert.equal(fs.existsSync(path.join(path.dirname(files[i]),'harness.lock')),false);
}
process.stdout.write(JSON.stringify([first,second]));
"""
    # This local synthetic fixture has no reason to see a provider/API key,
    # real home configuration, or arbitrary caller environment.
    home, scratch = base.parent / "fixture-home", base.parent / "fixture-tmp"
    home.mkdir(exist_ok=True)
    scratch.mkdir(exist_ok=True)
    fixture_env = {key: env[key] for key in ("PATH", "SystemRoot", "WINDIR", "LANG", "LC_ALL") if key in env}
    fixture_env.update(HOME=str(home), USERPROFILE=str(home), TMPDIR=str(scratch), TMP=str(scratch), TEMP=str(scratch),
                       XDG_DATA_HOME=str(home / "data"), XDG_CONFIG_HOME=str(home / "config"), XDG_CACHE_HOME=str(home / "cache"))
    outcome = subprocess.run(["node", "-e", script, str(base)], cwd=REPO, env=fixture_env,
                             text=True, capture_output=True, timeout=50)
    assert outcome.returncode == 0, "Isolated local MCP fixture failed (status %s)" % outcome.returncode
    reports = json.loads(outcome.stdout)
    assert len(reports) == 2
    print("Actual selected-organization MCP fixture reports, isolated and read-only")
    return reports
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
    for args in ([], ["research"], ["enterprise", first, second], ["reopen"]):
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
