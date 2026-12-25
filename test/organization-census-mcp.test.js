'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const readline = require('node:readline');
const { OrganizationRegistry } = require('../src/core/organizations');
const { Harness } = require('../src/harness');
const { DatabaseSync } = require('node:sqlite');
const { tempDir } = require('./tempdir');
const SCRIPT = path.resolve(__dirname,'../scripts/mcp-receipts.js');
const hello = {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'local-integration-test',version:'1'}}};
const initialized = {jsonrpc:'2.0',method:'notifications/initialized'};
const req = (id, name='organization_census', args={}) => ({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}});
const list = {jsonrpc:'2.0',id:2,method:'tools/list'};
function run(base,id,messages=[hello,initialized,list,req(3)]) {
  return spawnSync(process.execPath,[SCRIPT,'--organization-census',base,id],
    {input:messages.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:10000});
}
function makeWorld(root,n,prefix) {
  const dir=path.join(root,'harness'),h=new Harness(dir);
  const department=h.createDepartment({name:prefix+' confidential department'});
  const agents=[];
  for(let i=0;i<n;i++)agents.push(h.createAgent({name:prefix+' private employee '+i,profession:'Engineer',provider:{kind:'scripted',script:[{say:prefix+' private output'}]}}));
  h.assignDepartment(agents[0].id,department.id);
  const project=h.createProject({name:prefix+' private project'});
  const task=h.createTask({projectId:project.id,agentId:agents[0].id,title:prefix+' private task',goal:prefix+' private goal'});
  h.close();
  return {dir,file:path.join(dir,'harness.db'),task:task.id};
}
function setup() {
  const base=path.join(tempDir('organization-census-mcp-'),'profile');
  const r=new OrganizationRegistry(base);
  const a=r.create({name:'alpha private org',mission:'alpha private mission'});
  const b=r.create({name:'beta private org',mission:'beta private mission'});
  const aRoot=r.profileFor(a.id),bRoot=r.profileFor(b.id);
  const aw=makeWorld(aRoot,2,'ALPHA'),bw=makeWorld(bRoot,3,'BETA');
  const legacy=makeWorld(base,1,'LEGACY');
  r.select(a.id);
  return {base,r,a,b,aRoot,bRoot,aw,bw,legacy};
}
const getTask=({file,task})=>{
  const db=new DatabaseSync(file,{readOnly:true});
  try{return db.prepare('SELECT status FROM tasks WHERE id=?').get(task).status;}
  finally{db.close();}
};
function census(reply) {
  assert.ok(!reply.error);
  return JSON.parse(reply.result.content[0].text);
}

test('actual stdio census returns only selected original-world counts and does not open a runtime',()=>{
  const {base,a,b,aw,bw,legacy,r}=setup();
  const before=[aw,bw,legacy].map(w=>fs.readFileSync(w.file));
  const catalogue=fs.readFileSync(r.catalogue);
  const original=run(base,a.id,[hello,initialized,list,req(3),req(4,'receipt_list'),req(5,'organization_census',{organizationId:b.id}),req(6,'organization_census',{world:'other'}),req(7,'shell',{command:'unused'})]);
  assert.equal(original.status,0,original.stderr);
  const lines=original.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(lines[0].result.protocolVersion,'2025-11-25');
  assert.equal(lines[0].result.serverInfo.name,'liminal-organization-census');
  assert.deepEqual(lines[1].result.tools.map(t=>t.name),['organization_census']);
  assert.deepEqual(census(lines[2]),{format:'liminal-civilization/1',edition:'electron',active:2,former:0,departments:1,assigned:1,unassigned:1,office:'vacant'});
  assert.deepEqual(lines.slice(3).map(x=>x.error.code),[-32602,-32602,-32602,-32602]);
  assert.doesNotMatch(original.stdout,/ALPHA|BETA|LEGACY|private employee|private mission|harness\.db/);
  assert.ok(!original.stdout.includes(a.id)&&!original.stdout.includes(b.id)); // no IDs
  for(const id of ['legacy',b.id,'../x']) {
    const denied=run(base,id);
    assert.notEqual(denied.status,0);assert.equal(denied.stdout,'');
    assert.doesNotMatch(denied.stderr,/ALPHA|BETA|LEGACY|private employee|private mission|harness\.db/);
  }
  for(const [i,w] of [aw,bw,legacy].entries()){
    assert.deepEqual(fs.readFileSync(w.file),before[i]);assert.equal(getTask(w),'queued');
  }
  assert.deepEqual(fs.readFileSync(r.catalogue),catalogue);
  r.select(b.id);
  const picked=run(base,b.id);
  assert.equal(picked.status,0,picked.stderr);
  assert.equal(census(picked.stdout.trim().split('\n').map(JSON.parse)[2]).active,3);
});

test('live stdio session expires permanently on a changed or reselected catalogue', {timeout:15000},async t=>{
  const {base,a,b,r}=setup();
  const child=spawn(process.execPath,[SCRIPT,'--organization-census',base,a.id],{stdio:['pipe','pipe','pipe']});
  const closed=once(child,'close');t.after(async()=>{child.stdin.end();child.kill();await closed;});
  const ri=readline.createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const send=x=>child.stdin.write(JSON.stringify(x)+'\n');
  const receive=async()=>{const {done,value}=await ri.next();assert.equal(done,false);return JSON.parse(value);};
  send(hello);assert.equal((await receive()).result.protocolVersion,'2025-11-25');
  send(initialized);send(req(2));assert.equal(census(await receive()).active,2);
  // Even if the same ID is reselected before next request, the registry
  // rewrites its catalogue and the prior grant has expired.
  r.select(b.id);r.select(a.id);
  send(req(3));const expired=await receive();assert.equal(expired.error.code,-32603);
  assert.match(expired.error.message,/reopen/);
  send(req(4));assert.equal((await receive()).error.code,-32603);
  child.stdin.end();assert.equal((await closed)[0],0);
});

test('missing, linked or replaced original-world storage never falls back or creates a runtime',t=>{
  const {base,a,aw,aRoot,r}=setup();
  for (const missingBase of ['relative-profile',path.join(base,'not-a-profile')]) {
    const refusal=run(missingBase,a.id);
    assert.notEqual(refusal.status,0);assert.equal(refusal.stdout,'');
  }
  assert.equal(fs.existsSync(path.join(base,'not-a-profile')),false);
  const empty=r.create({name:'Empty company'});
  r.select(empty.id);const root=r.profileFor(empty.id);
  assert.equal(fs.existsSync(path.join(root,'harness')),false);
  const missing=run(base,empty.id);
  assert.notEqual(missing.status,0);assert.equal(missing.stdout,'');
  assert.equal(fs.existsSync(path.join(root,'harness')),false);
  r.select(a.id);
  const hardlink=aw.file+'.backup';
  try{fs.linkSync(aw.file,hardlink);}
  catch(err){if(['EPERM','EACCES','ENOSYS','EXDEV','ENOTSUP'].includes(err.code))return t.skip('Host cannot create hardlinks');throw err;}
  const rejected=run(base,a.id);assert.notEqual(rejected.status,0);assert.equal(rejected.stdout,'');
  fs.unlinkSync(hardlink);
  fs.renameSync(aw.file,aw.file+'.kept');
  fs.writeFileSync(aw.file,'not sqlite');
  const corrupted=run(base,a.id);
  assert.equal(corrupted.status,0,corrupted.stderr);
  const lines=corrupted.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(lines.at(-1).error.code,-32603);
  assert.equal(fs.readFileSync(aw.file,'utf8'),'not sqlite');
  assert.ok(!fs.existsSync(path.join(aRoot,'mall.db')));
});

test('open census rejects a replacement database even with the catalogue unchanged', {timeout:15000}, async t=>{
  const {base,a,aw,bw}=setup();
  const child=spawn(process.execPath,[SCRIPT,'--organization-census',base,a.id],{stdio:['pipe','pipe','pipe']});
  const closed=once(child,'close');t.after(async()=>{child.stdin.end();child.kill();await closed;});
  const ri=readline.createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const send=x=>child.stdin.write(JSON.stringify(x)+'\n');
  const receive=async()=>{const {done,value}=await ri.next();assert.equal(done,false);return JSON.parse(value);};
  send(hello);await receive();send(initialized);send(req(2));assert.equal(census(await receive()).active,2);
  fs.renameSync(aw.file,aw.file+'.kept');
  fs.copyFileSync(bw.file,aw.file);
  send(req(3));assert.equal((await receive()).error.code,-32603);
  fs.unlinkSync(aw.file);fs.renameSync(aw.file+'.kept',aw.file);
  send(req(4));assert.equal((await receive()).error.code,-32603);
  child.stdin.end();assert.equal((await closed)[0],0);
});

test('explicit legacy mode reads original world only even when a child world is selected',()=>{
  const base=path.join(tempDir('organization-census-legacy-'),'profile');
  const {Multiverse}=require('../src/core/multiverse');
  const worlds=new Multiverse(base),child=worlds.create('Another world');
  worlds.switch(child.id);worlds.close();
  const original=makeWorld(base,1,'ORIGINAL');
  const other=makeWorld(path.join(base,'.multiverse',child.id),4,'OTHER');
  const before=fs.readFileSync(other.file);
  const savedSelection=fs.readFileSync(path.join(base,'.multiverse','catalogue.json'));
  const picked=run(base,'legacy');
  assert.equal(picked.status,0,picked.stderr);
  assert.equal(census(picked.stdout.trim().split('\n').map(JSON.parse)[2]).active,1);
  assert.equal(fs.existsSync(path.join(base,'.enterprise')),false);
  assert.deepEqual(fs.readFileSync(other.file),before);
  assert.deepEqual(fs.readFileSync(path.join(base,'.multiverse','catalogue.json')),savedSelection);
  assert.equal(getTask(original),'queued');assert.equal(getTask(other),'queued');
});
