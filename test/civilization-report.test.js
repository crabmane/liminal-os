'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Harness } = require('../src/harness');
const { assignOffice } = require('../src/harness/office');
const { snapshotCivilization } = require('../src/harness/civilization-report');
const { tempDir } = require('./tempdir');
const CLI = path.join(__dirname,'../src/harness/cli.js');
const ROOT = path.join(__dirname,'..');
function fixture(root) {
  const h = new Harness(root);
  const lead = h.createAgent({name:'Private lead',profession:'Engineer',provider:{kind:'scripted',script:[{say:'done'}]}});
  const hire = h.hr.hire({leadId:lead.id,name:'Private employee',profession:'Archivist'}, p=>p);
  const department = h.createDepartment({name:'Private department'});
  h.assignDepartment(lead.id,department.id);
  assignOffice(h,{agentId:hire.id,expectedAgentId:null,expectedRevision:null});
  h.hr.fire(h.hr.review(hire.id));
  return h;
}

test('actual offline command emits only persistent counts, opens no Harness and cannot overwrite', () => {
  const root = tempDir('civilization-');
  const dir = path.join(root,'world');
  const h = fixture(dir);
  const project = h.createProject({name:'Private project'});
  const agent = h.agents()[0];
  const task = h.createTask({projectId:project.id,agentId:agent.id,title:'Private task',goal:'Private goal'});
  h.setStatus(task.id,'running');
  h.close();
  const before = fs.readFileSync(path.join(dir,'harness.db'));
  const file = path.join(root,'report.json');
  const run = spawnSync(process.execPath,[CLI,'civilization','export','--dir',dir,'--out',file],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  const bytes = fs.readFileSync(file);
  assert.deepEqual(JSON.parse(bytes),{format:'liminal-civilization/1',edition:'electron',active:1,former:1,departments:1,assigned:1,unassigned:0,office:'former'});
  assert.deepEqual(fs.readFileSync(path.join(dir,'harness.db')),before);
  const retry=spawnSync(process.execPath,[CLI,'civilization','export','--dir',dir,'--out',file],{encoding:'utf8'});
  assert.notEqual(retry.status,0); assert.deepEqual(fs.readFileSync(file),bytes);
  if (process.env.LIMINAL_CIVILIZATION_GODOT) {
    const xdg=path.join(root,'xdg');
    const stage=spawnSync(process.env.LIMINAL_CIVILIZATION_GODOT,['--headless','--path',path.join(__dirname,'../editions/godot'),'--script','res://tests/civilization_report_smoke.gd','--',file],{encoding:'utf8', timeout:30000,env:{...process.env,XDG_DATA_HOME:xdg,XDG_CONFIG_HOME:xdg,XDG_CACHE_HOME:xdg}});
    assert.equal(stage.status,0,stage.stdout+stage.stderr);
    assert.match(stage.stdout,/GODOT_CIVILIZATION_REPORT_OK/);
    const core2d=fs.readFileSync(path.join(ROOT,'editions/godot/src/civilization_contract.gd'));
    assert.deepEqual(fs.readFileSync(path.join(ROOT,'editions/godot-3d/civilization_contract.gd')),core2d);
    const xdg3d=path.join(root,'xdg-3d');
    fs.mkdirSync(xdg3d);
    const linked=process.platform === 'win32' ? '' : path.join(root,'linked-census.json');
    if (linked) fs.symlinkSync(file,linked);
    const city=spawnSync(process.env.LIMINAL_CIVILIZATION_GODOT,['--headless','--path',path.join(ROOT,'editions/godot-3d'),'--script','res://smoke_city_census.gd','--',file,linked],{encoding:'utf8',timeout:30000,env:{...process.env,XDG_DATA_HOME:xdg3d,XDG_CONFIG_HOME:xdg3d,XDG_CACHE_HOME:xdg3d}});
    assert.equal(city.status,0,city.stdout+city.stderr);
    assert.match(city.stdout,/GODOT_3D_CITY_CENSUS_OK/);
    assert.doesNotMatch(city.stderr,/SCRIPT ERROR/);
    assert.deepEqual(fs.readFileSync(file),bytes);
    assert.deepEqual(fs.readFileSync(path.join(dir,'harness.db')),before);
  }
});
test('missing or corrupt office records refuse instead of reporting empty data',()=>{
  const root=tempDir('civilization-invalid-');
  assert.throws(()=>snapshotCivilization(path.join(root,'missing')));
  const h=fixture(root);
  try {
    h.run("UPDATE settings SET value='{}' WHERE key='living-hypernet.office.v1'");
    assert.throws(()=>snapshotCivilization(root),/invalid/i);
  } finally { h.close(); }
});
