'use strict';
// Living Hypernet Phase 8: one optional field folio, in the colony save only. A real local
// task receipt is verified from the authority; the account it inspires is fixed fiction.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { Colony } = require('../src/core/colony');
const { CrewLife } = require('../src/core/crew-life');
const { Casebook,caseActions } = require('../src/core/casebook');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup,restoreBackup,inspectBackup } = require('../src/core/backup');
const { tempDir } = require('./tempdir');

const settle = async r => { for(let i=0;i<6;i++){ await r.idle(); await new Promise(res=>setImmediate(res)); } };
const action = (desk,what,extra={})=>desk.caseStep({do:'bureau-'+what,...extra}).bureau;
function open(root){
  const h=new Harness(path.join(root,'harness')),colony=new Colony(root),life=new CrewLife(colony.db),book=new Casebook(colony.db);
  return {h,colony,book,desk:caseActions(h,book,life),close(){h.close();colony.close();}};
}
const snap = h => JSON.stringify({
  agents:h.all('SELECT * FROM agents'),tasks:h.all('SELECT * FROM tasks'),
  events:h.all('SELECT * FROM events'),approvals:h.all('SELECT * FROM approvals'),
  calls:h.all('SELECT * FROM tool_calls'),memory:h.all('SELECT * FROM memories'),settings:h.all('SELECT * FROM settings')
});

test('optional folio uses recorded completion only, persists branch, stays apart from authority and Platform 13',async t=>{
  const root=tempDir('midnight-folio-'),world=open(root),{h,desk,book}=world;
  const runner=new Runner(h);
  t.after(()=>{runner.close(); if(h.db.isOpen) world.close();});
  const project=h.createProject({name:'Private project'});
  const staff=h.createAgent({name:'Juniper',provider:{kind:'scripted',script:[{say:'Private report contents'}]}});
  const queued=h.createTask({agentId:staff.id,projectId:project.id,title:'PRIVATE TASK TITLE',goal:'PRIVATE GOAL'});
  const before=snap(h);
  assert.deepEqual(desk.caseBook().bureau,{enabled:false});
  assert.throws(()=>action(desk,'file'),/Enable the fictional folio first/);
  assert.equal(action(desk,'enable').phase,'empty');
  assert.throws(()=>action(desk,'file'),/No recorded completed task/);
  assert.throws(()=>action(desk,'file',{event_id:77}),/Invalid fictional folio action/);
  assert.equal(snap(h),before,'no real activity on enable, empty or rejected commands');
  // A queued task did not qualify. Execute through the real offline runtime.
  runner.start(); await settle(runner);
  assert.equal(h.task(queued.id).status,'done');
  const event=h.events.list({taskId:queued.id}).find(e=>e.type==='task.state'&&e.data.status==='done');
  assert.ok(event);
  runner.close();
  const evidenceBefore=snap(h);
  const filed=action(desk,'file');
  assert.deepEqual(filed.source,{eventId:event.id,taskId:queued.id,at:event.at});
  assert.equal(filed.phase,'filed');
  assert.equal(filed.fiction.clue,null);
  assert.ok(!JSON.stringify(filed).includes('PRIVATE'));
  assert.ok(!JSON.stringify(filed).includes('Private report contents'));
  assert.throws(()=>action(desk,'file'),/Finish the current/);
  assert.throws(()=>action(desk,'decide',{choice:'archive'}),/not available/);
  const clue=action(desk,'examine');
  assert.equal(clue.phase,'examined'); assert.ok(clue.fiction.clue);
  assert.throws(()=>action(desk,'decide',{choice:'security'}),/not available/);
  assert.throws(()=>action(desk,'decide',{choice:{}}),/not available/);
  const resolved=action(desk,'decide',{choice:'seal'});
  assert.equal(resolved.phase,'resolved'); assert.match(resolved.fiction.ending,/imagined room/);
  assert.throws(()=>action(desk,'file'),/already filed/);
  assert.deepEqual(action(desk,'disable'),{enabled:false});
  assert.throws(()=>action(desk,'examine'),/Enable/);
  assert.deepEqual(action(desk,'enable'),resolved);
  desk.caseStep({do:'act',at:'hypernet'});
  desk.caseStep({do:'shelve'});
  assert.deepEqual(desk.caseBook().bureau,resolved,'the folio is independent of the main case');
  desk.caseStep({do:'reset'});
  assert.deepEqual(book.row(),{ticket:'booth',lead_where:0,lead_when:0,lead_how:0,rode:0,ending:null,shelved:0});
  assert.equal(snap(h),evidenceBefore,'all authoritative data unchanged on filing, clues, choice and main case reset');
  world.close();
  const reopened=open(root);
  try {
    assert.deepEqual(reopened.desk.caseBook().bureau,resolved,'same story and source after both DBs reopen');
    assert.equal(snap(reopened.h),evidenceBefore);
    // A completion in another world is not evidence for this folio; a stale source
    // (simulating local history deletion/correction, not a supported narrative action) hides lore.
    reopened.colony.db.prepare('UPDATE midnight_folio_v1 SET event_at=event_at+1 WHERE id=1').run();
    assert.deepEqual(reopened.desk.caseBook().bureau,{enabled:true,phase:'unavailable',source:null});
    assert.throws(()=>action(reopened.desk,'decide',{choice:'archive'}),/not available/);
    assert.equal(snap(reopened.h),evidenceBefore);
  } finally{reopened.close();}
});

test('real selected-world backup preserves a resolved folio and defaults an older save to off; invalid anchor is unavailable',async t=>{
  const parent=fs.realpathSync(tempDir('midnight-restore-')),worlds=new Multiverse(path.join(parent,'old'));
  const mall=worlds.active,world=open(mall.root),{h,desk,colony}=world;
  const runner=new Runner(h);
  t.after(()=>{runner.close(); world.close(); worlds.close();});
  // Simulate a previous build's colony store before the table existed, retain Platform 13.
  desk.caseStep({do:'act',at:'hypernet'});
  colony.db.exec('DROP TABLE midnight_folio_v1');
  const old=exportBackup(mall,parent),oldProfile=restoreBackup(old.folder,path.join(parent,'legacy'));
  const upgraded=open(oldProfile);
  try{
    assert.equal(upgraded.desk.caseBook().ticket,'taken');
    assert.deepEqual(upgraded.desk.caseBook().bureau,{enabled:false});
  }finally{upgraded.close();}
  new Casebook(colony.db); // normal additive upgrade on opening the current store
  const project=h.createProject({name:'Night desk'}),staff=h.createAgent({name:'Kit',provider:{kind:'scripted',script:[{say:'Work recorded'}]}});
  const task=h.createTask({agentId:staff.id,projectId:project.id,title:'Report',goal:'Produce a report'});
  runner.start();await settle(runner);runner.close();
  assert.equal(h.task(task.id).status,'done');
  action(desk,'enable'); action(desk,'file'); action(desk,'examine');
  const resolved=action(desk,'decide',{choice:'archive'});
  const backup=exportBackup(mall,parent),file=path.join(backup.folder,'colony.db'),bytes=fs.readFileSync(file);
  const restored=restoreBackup(backup.folder,path.join(parent,'restore')),newWorld=open(restored);
  try {
    assert.deepEqual(newWorld.desk.caseBook().bureau,resolved);
    assert.equal(newWorld.desk.caseBook().ticket,'taken');
    assert.equal(newWorld.h.task(task.id).status,'done');
    assert.equal(newWorld.h.approvals().length,0);
    assert.deepEqual(fs.readFileSync(file),bytes,'restore never rewrites archive bytes');
  }finally{newWorld.close();}
  // A modified but checksummed backup with a fabricated evidence anchor must not
  // present lore as linked to a real task. Backup content is otherwise local data only.
  const db=new DatabaseSync(file);
  try{db.prepare('UPDATE midnight_folio_v1 SET event_id=event_id+1000000 WHERE id=1').run();}finally{db.close();}
  const edited=fs.readFileSync(file),manifest=path.join(backup.folder,'manifest.json'),m=JSON.parse(fs.readFileSync(manifest));
  Object.assign(m.entries.find(e=>e.file==='colony.db'),{bytes:edited.length,sha256:createHash('sha256').update(edited).digest('hex')});
  fs.writeFileSync(manifest,JSON.stringify(m));inspectBackup(backup.folder);
  const invalid=restoreBackup(backup.folder,path.join(parent,'unmatched')),last=open(invalid);
  try{
    assert.deepEqual(last.desk.caseBook().bureau,{enabled:true,phase:'unavailable',source:null});
    assert.equal(last.h.task(task.id).status,'done');
    assert.equal(last.h.tasks().length,1);
    assert.deepEqual(fs.readFileSync(file),edited);
  }finally{last.close();}
});
