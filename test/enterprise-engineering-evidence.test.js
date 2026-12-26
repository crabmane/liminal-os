'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),{HarnessHub}=require('../src/harness/desktop');
const {roster,review}=require('../src/harness/engineering-evidence');
const {removeLater}=require('./tempdir');
const home=()=>removeLater(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'engineering-evidence-'))));
test('actual local pass/failure, pending approval and historical check definition are scoped read-only evidence',async t=>{
  let now=Date.now();const h=new Harness(home(t),{now:()=>now++}),runner=new Runner(h);
  t.after(()=>{runner.close();h.close();});
  const p=h.createProject({name:'Engineering fixture'}),other=h.createProject({name:'Separate fixture'});
  const pass=h.dev.saveCheck(null,{projectId:p.id,name:'test',program:'node',args:['-e','console.log("private fixture output")']});
  const fail=h.dev.saveCheck(null,{projectId:p.id,name:'lint',program:'node',args:['-e','process.exit(3)']});
  h.dev.saveCheck(null,{projectId:p.id,name:'unused',program:'node',args:['-e','1']});
  const cross=h.dev.saveCheck(null,{projectId:other.id,name:'other',program:'node',args:['-e','1']});
  assert.equal((await h.dev.startCheck(pass.id).done).status,'passed');
  assert.equal((await h.dev.startCheck(fail.id).done).status,'failed');
  assert.equal((await h.dev.startCheck(cross.id).done).status,'passed');
  const agent=h.createAgent({name:'Fixture',provider:{kind:'scripted',script:[{tool:{name:'write_file',arguments:{path:'proof.txt',content:'never approved'}}}]}});
  const task=h.createTask({projectId:p.id,agentId:agent.id,title:'Private title',goal:'Fixture private goal'});
  runner.start();
  for(let i=0;i<6;i++){await runner.idle();await new Promise(r=>setImmediate(r));}
  assert.equal(h.task(task.id).status,'approval');assert.equal(fs.existsSync(path.join(p.workspace,'proof.txt')),false);
  const before=h.events.list({limit:1000}),e=review(h,p.id);
  assert.deepEqual(roster(h).projects.map(x=>x.id),[p.id,other.id]);
  assert.equal(e.pendingApprovals,1);assert.equal(e.counts.approval,1);
  assert.deepEqual(e.checks.map(x=>[x.name,x.outcome,x.exitCode]),[['test','passed',0],['lint','failed',3],['unused','not-run',null]]);
  assert.equal(e.checks[0].configuration,'recorded-definition-looks-unchanged');
  assert.equal(e.releaseReady,false);assert.equal(e.sourceRevisionVerified,false);
  assert.doesNotMatch(JSON.stringify(e),/private fixture output|Private title|Fixture private goal|never approved|console\.log/);
  assert.deepEqual(h.events.list({limit:1000}),before);
  h.dev.saveCheck(pass.id,{args:['-e','process.exit(1)']});
  const changed=review(h,p.id).checks[0];assert.equal(changed.outcome,'passed');assert.equal(changed.configuration,'changed-since-run');
  assert.equal(review(h,other.id).pendingApprovals,0);assert.equal(review(h,other.id).checks[0].name,'other');
  // Hostile or inconsistent local record is never presented as a successful run.
  h.run('UPDATE check_runs SET exit_code=2 WHERE check_id=?',pass.id);
  assert.equal(review(h,p.id).checks[0].outcome,'record-invalid');
  // SQLite INTEGER larger than a safe JS number must be bounded in the query.
  const latestFailure=await h.dev.startCheck(fail.id).done;
  h.run('UPDATE check_runs SET started_at=9223372036854775807 WHERE id=?',latestFailure.id);
  assert.equal(review(h,p.id).checks[1].outcome,'record-invalid');
  h.run('UPDATE check_runs SET started_at=-1 WHERE id=?',latestFailure.id);
  assert.equal(review(h,p.id).checks[1].outcome,'record-invalid');
  const hidden=h.dev.saveCheck(null,{projectId:p.id,name:'sk-abcdefghijklmnopqrst',program:'node',args:['-e','1']});
  const safe=review(h,p.id);
  assert.equal(safe.invalid,1);assert.ok(!safe.checks.some(c=>c.id===hidden.id));
  assert.doesNotMatch(JSON.stringify(safe),/sk-abcdefghijklmnopqrst/);

});
test('scope rejects unopened queued world, foreign project, duplicate/root and stale view, and performs no Git or check work',async t=>{
 const base=home(t),one=path.join(base,'one'),two=path.join(base,'two'),h=new Harness(path.join(one,'harness'));
 const p=h.createProject({name:'Queued fixture'}),a=h.createAgent({name:'Fixture',provider:{kind:'scripted',script:[{say:'must not dispatch'}]}});
 const task=h.createTask({projectId:p.id,agentId:a.id,title:'Pending',goal:'No dispatch'});h.close();fs.mkdirSync(two);
 let root=one,paused=false,calls=0;const hub=new HarnessHub({chat:async()=>{calls++;throw Error('No inference');}}),api=hub.actions(()=>({id:'world',root,paused}));t.after(()=>hub.closeAll());
 assert.match(api.harnessEngineeringEvidenceList().reason,/No runtime/);
 assert.throws(()=>api.harnessEngineeringEvidence('world','forged',p.id));
 await new Promise(r=>setTimeout(r,30));assert.equal(calls,0);assert.equal(hub.worlds.size,0);
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(path.join(one,'harness','harness.db'),{readOnly:true});assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(task.id).status,'queued');db.close();
 root=two;paused=true;const project=api.harnessProjectCreate({name:'Local project'});const list=api.harnessEngineeringEvidenceList();
 assert.throws(()=>api.harnessEngineeringEvidence('wrong',list.scope,project.id));
 assert.throws(()=>api.harnessEngineeringEvidence('world',list.scope,p.id));
 assert.equal(api.harnessEngineeringEvidence('world',list.scope,project.id).checks.length,0);
 root=one;assert.throws(()=>api.harnessEngineeringEvidence('world',list.scope,project.id));root=two;
 hub.close('world');api.harnessProjectCreate({name:'Newer project'});
 assert.throws(()=>api.harnessEngineeringEvidence('world',list.scope,project.id));
});
