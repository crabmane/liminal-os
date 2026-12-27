'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {Multiverse}=require('../src/core/multiverse');
const {exportBackup,restoreBackup}=require('../src/core/backup');
const {tempDir}=require('./tempdir');
const {KEY,LIMITS,readTimeTracker,changeTimeTracker,decodeTimeTracker}=require('../src/harness/time-tracker');
const base=Date.UTC(2026,11,25,12);
const start=(h,revision=null,projectId=null)=>changeTimeTracker(h,{op:'start',expectedRevision:revision,projectId});
const stop=(h,r,op='stop')=>changeTimeTracker(h,{op,expectedRevision:r.revision,id:r.active.id});

test('real SQLite timer persists across restart, exact project/revision, no task authority, explicit elapsed/interrupt',t=>{
  const dir=tempDir('time-tracker-');let now=base;
  let h=new Harness(dir,{now:()=>now});t.after(()=>h.close());
  const p=h.createProject({name:'Fixture project'});
  const initial=readTimeTracker(h);assert.equal(initial.revision,null);
  assert.throws(()=>start(h,null,'00000000-0000-0000-0000-000000000000'),/existing project/);
  const running=start(h,null,p.id);assert.equal(running.active.startedAt,base);assert.equal(running.elapsedMs,0);
  assert.throws(()=>start(h,running.revision),/existing timer/);
  assert.throws(()=>stop(h,{...running,revision:null}),/changed/);
  now+=3000;assert.equal(readTimeTracker(h).elapsedMs,3000);
  h.close();now+=7000;h=new Harness(dir,{now:()=>now});
  const reopened=readTimeTracker(h);assert.equal(reopened.revision,running.revision);assert.equal(reopened.elapsedMs,10000);
  const ended=stop(h,reopened);assert.equal(ended.history[0].elapsedMs,10000);
  assert.equal(ended.history[0].projectId,p.id);assert.equal(ended.history[0].outcome,'stopped');
  assert.throws(()=>stop(h,reopened),/changed/);
  const second=start(h,ended.revision);now+=500;const interrupted=stop(h,second,'interrupt');
  assert.deepEqual(interrupted.history[1],{...second.active,endedAt:null,elapsedMs:null,outcome:'interrupted'});
  assert.equal(h.tasks().length,0);assert.deepEqual(h.approvals(),[]);
  assert.equal(decodeTimeTracker(h.get('SELECT value FROM settings WHERE key=?',KEY).value).history.length,2);
});

test('clock rollback and limit are sticky for the observed active timer, no guessed duration',t=>{
  let now=base;const h=new Harness(tempDir('time-clock-'),{now:()=>now});t.after(()=>h.close());
  const r=start(h);now+=10000;assert.equal(readTimeTracker(h).elapsedMs,10000);
  now-=1000;assert.equal(readTimeTracker(h).status,'clock-refused');assert.equal(readTimeTracker(h).elapsedMs,null);
  now+=100000;assert.throws(()=>stop(h,r),/Interrupt/);
  const interrupted=stop(h,r,'interrupt');assert.equal(interrupted.history[0].elapsedMs,null);
  const r2=start(h,interrupted.revision);now+=LIMITS.maxElapsedMs+1;assert.equal(readTimeTracker(h).status,'clock-refused');
  assert.throws(()=>stop(h,r2),/24-hour/);
  assert.equal(stop(h,r2,'interrupt').history[1].endedAt,null);
  const r3=start(h,readTimeTracker(h).revision);now=base-1;
  assert.throws(()=>stop(h,r3),/clock/i);
  assert.equal(stop(h,r3,'interrupt').status,'clock-refused');
  assert.throws(()=>start(h,readTimeTracker(h).revision),/earlier/);
});

test('strict canonical settings and corruption untouched including duplicate fields, NUL byte overflow, wrong project and non-object request',t=>{
  const h=new Harness(tempDir('time-invalid-'),{now:()=>base});t.after(()=>h.close());
  const r=start(h);
  const original=h.get('SELECT value FROM settings WHERE key=?',KEY).value;
  for(const raw of [' '+original,original.replace('"version":1','"version":1,"version":1'),original+'\0'+'X'.repeat(100000),
    original.replace('"projectId":null','"projectId":"00000000-0000-0000-0000-000000000000"'),original.replace('"startedAt":'+base,'"startedAt":0')]){
    h.run('UPDATE settings SET value=? WHERE key=?',raw,KEY);
    assert.throws(()=>readTimeTracker(h),/invalid/);
    assert.throws(()=>stop(h,r),/invalid/);
    // compare raw bytes because SQLite TEXT may stop at embedded NUL.
    assert.equal(h.get('SELECT hex(CAST(value AS BLOB)) value FROM settings WHERE key=?',KEY).value,Buffer.from(raw).toString('hex').toUpperCase());
  }
  h.run('UPDATE settings SET value=? WHERE key=?',original,KEY);
  for(const input of [{op:'stop',expectedRevision:r.revision,id:r.active.id,agentId:'bad'},new Proxy({},{get(){throw Error('getter');}}),
    {op:'stop',expectedRevision:r.revision,get id(){throw Error('getter');}}])assert.throws(()=>changeTimeTracker(h,input),/Invalid/);
  assert.equal(readTimeTracker(h).revision,r.revision);
});

test('Hub binds exact opened world and process scope, no timer read opens runtime',t=>{
  let active={id:'a',root:tempDir('time-a-'),paused:true};
  const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
  assert.throws(()=>api.harnessTimeTracker(),/no open harness/);
  api.harnessState();
  const a=api.harnessTimeTracker(),r=api.harnessTimeTrackerChange(a.worldId,a.scope,{op:'start',projectId:null,expectedRevision:null});
  active={id:'b',root:tempDir('time-b-'),paused:true};
  api.harnessState();const b=api.harnessTimeTracker();
  assert.equal(b.active,null);
  assert.throws(()=>api.harnessTimeTrackerChange(a.worldId,a.scope,{op:'stop',id:r.active.id,expectedRevision:r.revision}),/scope changed/);
  assert.throws(()=>api.harnessTimeTrackerChange(b.worldId,a.scope,{op:'start',projectId:null,expectedRevision:null}),/scope changed/);
  assert.equal(api.harnessTimeTracker().revision,null);
});

test('actual world backup restore preserves completed row but interrupts in-flight timer and changes revision',t=>{
  const parent=tempDir('time-backup-'), worlds=new Multiverse(path.join(parent,'source')),mall=worlds.active;
  t.after(()=>worlds.close());
  let now=base;
  const h=new Harness(path.join(mall.root,'harness'),{now:()=>now});t.after(()=>h.close());
  const p=h.createProject({name:'Backup fixture'});
  const first=start(h,null,p.id);now+=6000;const done=stop(h,first);
  const running=start(h,done.revision,p.id);
  const archive=exportBackup(mall,parent);
  const out=restoreBackup(archive.folder,path.join(parent,'restored'));
  const restored=new Harness(path.join(out,'harness'),{now:()=>now+50000});t.after(()=>restored.close());
  const view=readTimeTracker(restored);
  assert.equal(view.active,null);assert.notEqual(view.revision,running.revision);
  assert.deepEqual(view.history[0],done.history[0]);
  assert.deepEqual(view.history[1],{...running.active,endedAt:null,elapsedMs:null,outcome:'interrupted'});
  assert.throws(()=>start(restored,running.revision),/changed/);
  assert.equal(readTimeTracker(h).active.id,running.active.id);
});

test('actual device wall time measured on real reopen; timestamps bound rather than a synthetic count',async t=>{
  const dir=tempDir('time-real-');let h=new Harness(dir);t.after(()=>h.close());
  const r=start(h);h.close();await new Promise(resolve=>setTimeout(resolve,25));
  h=new Harness(dir);const reopened=readTimeTracker(h);
  assert.equal(reopened.active.id,r.active.id);
  assert.ok(reopened.elapsedMs>=0);
  const end=stop(h,reopened);
  assert.equal(end.history[0].elapsedMs,end.history[0].endedAt-end.history[0].startedAt);
  assert.ok(end.history[0].endedAt>=r.active.startedAt);
});

test('history bound never silently evicts an owner record',t=>{
  let now=base;const h=new Harness(tempDir('time-cap-'),{now:()=>now});t.after(()=>h.close());
  let revision=null;
  for(let n=0;n<LIMITS.history;n++){
    const r=start(h,revision);now++;revision=stop(h,r).revision;now++;
  }
  const before=readTimeTracker(h);
  assert.equal(before.history.length,LIMITS.history);
  assert.throws(()=>start(h,revision),/full/);
  assert.deepEqual(readTimeTracker(h).history,before.history);
});
