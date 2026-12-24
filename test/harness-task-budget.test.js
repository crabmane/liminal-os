'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {Harness}=require('../src/harness');
const {Runner}=require('../src/harness/runner');
const {dispatchBudget,reserveDispatch}=require('../src/harness/task-budget');
const {HarnessHub}=require('../src/harness/desktop');
const {routes}=require('../src/harness/api');
const {main}=require('../src/harness/cli');
const {Multiverse}=require('../src/core/multiverse');
const {exportBackup,restoreBackup}=require('../src/core/backup');
const {tempDir}=require('./tempdir');
const local={kind:'ollama',model:'fixture'};
const scripted=(...script)=>({kind:'scripted',script});
const reply=(input=0,output=0)=>({text:'Fixture output',toolCalls:[],model:'fixture',usage:{input,output,estimated:false}});
function fixture(t,provider=local,budget={maxSteps:1}){
  const dir=tempDir('liminal-attempts-'),h=new Harness(dir),agent=h.createAgent({name:'Tester',provider}),project=h.createProject({name:'Fixture'});
  const task=h.createTask({projectId:project.id,agentId:agent.id,title:'Work',goal:'Inspect the fixture',budget});
  let runner=null,closed=false;
  t.after(()=>{if(!closed){runner?.close();h.close();}});
  return {dir,h,agent,project,task,run:(opts={})=>{runner=new Runner(h,opts);runner.start();return runner;},close:()=>{runner?.close();h.close();closed=true;}};
}
const view=(h,task)=>dispatchBudget(h,h.task(task.id));
const events=(h,task,type)=>h.events.list({taskId:task.id,limit:1000}).filter(e=>e.type===type);

// This is the actual scripted provider and user approval path, not a live model.
test('reservation counts scripted turns without bypassing approval; exhausted task may finish its already approved write only',async t=>{
  const f=fixture(t,scripted({tool:{name:'write_file',arguments:{path:'approved.txt',content:'approved fixture'}}},{say:'Done'}));
  const {h,task,project}=f,r=f.run();
  await r.idle();assert.equal(h.task(task.id).status,'approval');
  assert.equal(view(h,task).attemptsUsed,1);assert.equal(view(h,task).attemptsRemaining,0);
  assert.equal(view(h,task).recordedReplies,1);assert.equal(fs.existsSync(path.join(project.workspace,'approved.txt')),false);
  h.decide(h.approvals()[0].id,'approved');await r.idle();
  assert.equal(fs.readFileSync(path.join(project.workspace,'approved.txt'),'utf8'),'approved fixture');
  assert.equal(h.task(task.id).status,'failed');assert.match(h.task(task.id).error,/1 dispatch attempts/);
  assert.equal(events(h,task,'step.dispatch').length,1);assert.equal(events(h,task,'step.model').length,1);
  assert.equal(events(h,task,'step.model')[0].data.attemptId,events(h,task,'step.dispatch')[0].data.attemptId);
  assert.equal(view(h,task).apiCost,null);
});

test('denying a write still performs no filesystem work and spends no extra dispatch slot at the limit',async t=>{
  const f=fixture(t,scripted({tool:{name:'write_file',arguments:{path:'denied.txt',content:'no'}}},{say:'Done'}));
  const {h,task,project}=f,r=f.run();await r.idle();
  h.decide(h.approvals()[0].id,'denied');await r.idle();
  assert.equal(fs.existsSync(path.join(project.workspace,'denied.txt')),false);
  assert.equal(h.task(task.id).status,'failed');assert.equal(view(h,task).attemptsUsed,1);
  assert.match(h.messages(task.id).find(m=>m.role==='tool').content,/did not approve/);
});

// An injected adapter observes a real Stop All. No model or network is contacted.
test('Stop All never refunds an unreturned attempt; Resume cannot dispatch beyond the cap',async t=>{
  const f=fixture(t),{h,task}=f;let calls=0,entered;
  const ready=new Promise(r=>{entered=r;});
  const runner=f.run({chat:(_c,{signal})=>{calls++;entered();return new Promise((_ok,reject)=>signal.addEventListener('abort',()=>reject(Error('stopped')),{once:true}));}});
  await ready;runner.stopAll();await runner.idle();
  assert.equal(h.task(task.id).status,'queued');assert.equal(view(h,task).unreturnedReservations,1);
  assert.equal(view(h,task).recordedReplies,0);assert.equal(view(h,task).attemptsRemaining,0);
  runner.resume();await runner.idle();assert.equal(calls,1);assert.equal(h.task(task.id).status,'failed');
  assert.deepEqual(events(h,task,'task.budget')[0].data,{limit:'dispatch_attempts',used:1,max:1});
});

test('retry after Stop All can use one remaining slot but unknown attempt and successful reply are distinct',async t=>{
  const f=fixture(t,local,{maxSteps:2}),{h,task}=f;let calls=0,entered;
  const ready=new Promise(r=>{entered=r;});
  const runner=f.run({chat:(_c,{signal})=>{if(++calls===2)return Promise.resolve(reply(4,2));entered();return new Promise((_ok,reject)=>signal.addEventListener('abort',()=>reject(Error('stopped')),{once:true}));}});
  await ready;runner.stopAll();await runner.idle();runner.resume();await runner.idle();
  assert.equal(calls,2);assert.equal(h.task(task.id).status,'done');
  assert.deepEqual([view(h,task).attemptsUsed,view(h,task).recordedReplies,view(h,task).unreturnedReservations],[2,1,1]);
  assert.deepEqual([h.task(task.id).usage.tokensIn,h.task(task.id).usage.tokensOut],[4,2]);
  assert.equal(view(h,task).apiCost,null);
});

test('a process exiting in the adapter keeps its reserved slot through actual restart recovery',async t=>{
  const f=fixture(t);f.close();
  // Child exits FROM the adapter callback, after the runner persisted the reservation. The
  // default provider is never called. The parent now opens that actual interrupted profile.
  const code=`const {Harness}=require(${JSON.stringify(require.resolve('../src/harness'))});const {Runner}=require(${JSON.stringify(require.resolve('../src/harness/runner'))});const h=new Harness(process.argv[1]);const r=new Runner(h,{chat:()=>process.exit(17)});r.start();setTimeout(()=>process.exit(18),5000);`;
  const child=spawnSync(process.execPath,['-e',code,f.dir],{encoding:'utf8',timeout:10000});
  assert.equal(child.status,17,child.stderr);
  const h=new Harness(f.dir);let calls=0;const r=new Runner(h,{chat:()=>{calls++;return reply();}});
  try{
    assert.equal(h.task(f.task.id).status,'queued');assert.equal(view(h,f.task).unreturnedReservations,1);
    r.start();await r.idle();assert.equal(calls,0);assert.equal(h.task(f.task.id).status,'failed');
    assert.equal(view(h,f.task).attemptsUsed,1);assert.equal(view(h,f.task).recordedReplies,0);
  }finally{r.close();h.close();}
});

test('unknown provider configuration is rejected before reservation, provider failure reserves without a fabricated cost',async t=>{
  const bad=fixture(t);let calls=0;
  bad.h.run('UPDATE agents SET provider=? WHERE id=?',JSON.stringify({kind:'unknown'}),bad.agent.id);
  await bad.run({chat:()=>{calls++;return reply();}}).idle();
  assert.equal(calls,0);assert.equal(bad.h.task(bad.task.id).status,'failed');assert.equal(view(bad.h,bad.task).attemptsUsed,0);
  const failure=fixture(t);
  await failure.run({chat:()=>{throw Error('fixture provider failed before returning usage');}}).idle();
  assert.equal(failure.h.task(failure.task.id).status,'failed');
  assert.equal(view(failure.h,failure.task).attemptsUsed,1);assert.equal(view(failure.h,failure.task).unreturnedReservations,1);assert.equal(view(failure.h,failure.task).apiCost,null);
  assert.equal(events(failure.h,failure.task,'step.model').length,0);
});

test('missing usage and overflowing usage cannot create a successful reply or fake recorded totals',async t=>{
  for(const response of [{text:'x',toolCalls:[],model:'fixture'},{...reply(Number.MAX_SAFE_INTEGER,1)}]){
    const f=fixture(t);
    await f.run({chat:()=>response}).idle();
    assert.equal(f.h.task(f.task.id).status,'failed');assert.match(f.h.task(f.task.id).error,/usage|integer range/i);
    assert.equal(view(f.h,f.task).unreturnedReservations,1);assert.equal(view(f.h,f.task).recordedReplies,0);
    assert.equal(f.h.task(f.task.id).usage.tokensIn,0);assert.equal(events(f.h,f.task,'step.model').length,0);
  }
});

test('remaining recorded time clamps the next client timeout request; token and time guards refuse subsequent attempts',async t=>{
  const f=fixture(t,local,{maxSteps:2,maxMs:10000,callTimeoutMs:9000});let requested;
  f.h.addUsage(f.task.id,{ms:9500});
  await f.run({chat:(_c,req)=>{requested=req.timeoutMs;return reply();}}).idle();
  assert.equal(requested,500);assert.equal(events(f.h,f.task,'step.dispatch')[0].data.timeoutMs,500);
  for(const usage of [{ms:10000},{tokensIn:1000}]){
    const g=fixture(t,local,{maxMs:10000,maxTokens:1000});let calls=0;g.h.addUsage(g.task.id,usage);
    await g.run({chat:()=>{calls++;return reply();}}).idle();
    assert.equal(calls,0);assert.equal(g.h.task(g.task.id).status,'failed');assert.equal(view(g.h,g.task).attemptsUsed,0);
  }
});

test('legacy completed steps consume the old task allowance without inventing historic failures',async t=>{
  const f=fixture(t);let calls=0;f.h.addUsage(f.task.id,{steps:1,tokensIn:3,tokensOut:1});
  assert.equal(view(f.h,f.task).legacyRecordedSteps,1);assert.equal(view(f.h,f.task).unreturnedReservations,0);
  await f.run({chat:()=>{calls++;return reply();}}).idle();
  assert.equal(calls,0);assert.equal(f.h.task(f.task.id).status,'failed');assert.equal(view(f.h,f.task).attemptsUsed,1);
});

test('known legacy step plus one newly reserved reply consumes a two-attempt allowance',async t=>{
  const f=fixture(t,local,{maxSteps:2});let calls=0;
  // A real old-style persisted reply (no reservation ID) matches the saved aggregate.
  f.h.recordStep(f.task.id,f.h.agent(f.agent.id),reply(2,1),3);
  assert.equal(view(f.h,f.task).legacyRecordedSteps,1);
  await f.run({chat:()=>{calls++;return reply(4,1);}}).idle();
  assert.equal(calls,1);assert.equal(f.h.task(f.task.id).status,'done');
  assert.equal(events(f.h,f.task,'step.dispatch')[0].data.ordinal,2);
  assert.deepEqual([view(f.h,f.task).attemptsUsed,view(f.h,f.task).recordedReplies,view(f.h,f.task).legacyRecordedSteps],[2,2,1]);
  assert.equal(view(f.h,f.task).attemptsRemaining,0);
});

test('linked replies cannot settle a single reservation twice; corrupt stored budget/history refuses dispatch',async t=>{
  const f=fixture(t,local,{maxSteps:2});const {h,task}=f;
  h.setStatus(task.id,'running');const permit=reserveDispatch(h,task.id,'ollama');
  h.recordStep(task.id,h.agent(f.agent.id),reply(3,1),0,{},permit.attemptId);
  assert.throws(()=>h.recordStep(task.id,h.agent(f.agent.id),reply(3,1),0,{},permit.attemptId),/no open dispatch reservation/);
  assert.equal(view(h,task).recordedReplies,1);assert.equal(view(h,task).attemptsUsed,1);
  const g=fixture(t);g.h.events.append('step.dispatch',{version:1,attemptId:randomUUID(),ordinal:1,provider:'ollama',timeoutMs:5},{agentId:g.agent.id,taskId:g.task.id});
  g.h.run("UPDATE events SET data=? WHERE task_id=? AND type='step.dispatch'",'{broken',g.task.id);
  assert.equal(view(g.h,g.task).available,false);
  let calls=0;await g.run({chat:()=>{calls++;return reply();}}).idle();
  assert.equal(calls,0);assert.equal(g.h.task(g.task.id).status,'failed');assert.equal(g.h.get("SELECT COUNT(*) n FROM events WHERE task_id=? AND type='task.budget_unavailable'",g.task.id).n,1);
  const malformed=fixture(t);malformed.h.run('UPDATE tasks SET budget=? WHERE id=?',JSON.stringify({...malformed.task.budget,maxSteps:1000}),malformed.task.id);
  await malformed.run({chat:()=>{calls++;return reply();}}).idle();assert.equal(calls,0);assert.equal(view(malformed.h,malformed.task).available,false);
});

test('read-only CLI, API and desktop views report identical persisted counts without new work',async t=>{
  const f=fixture(t,scripted({say:'Saved'}));const runner=f.run();await runner.idle();
  const expected=view(f.h,f.task),before=events(f.h,f.task,'step.dispatch').length;
  const route=routes(f.h,runner).find(r=>r.method==='GET'&&r.path.test('/v1/tasks/'+f.task.id));
  const match=('/v1/tasks/'+f.task.id).match(route.path);assert.deepEqual(route.run(match).dispatchBudget,expected);
  assert.equal(events(f.h,f.task,'step.dispatch').length,before);f.close();
  const lines=[];assert.equal(await main(['task','budget',f.task.id,'--dir',f.dir],x=>lines.push(x)),0);
  assert.match(lines.join('\n'),/1\/1 dispatch attempts reserved/);assert.match(lines.join('\n'),/API cost unknown/);
});

test('backup restore preserves unreturned reservations as history and does not re-arm an interrupted task',()=>{
  const parent=tempDir('liminal-attempts-backup-'), m=new Multiverse(path.join(parent,'source'));
  const h=new Harness(path.join(m.active.root,'harness')),hub=new HarnessHub();
  try{
    const a=h.createAgent({name:'A',provider:local}),p=h.createProject({name:'Work'}),t=h.createTask({agentId:a.id,projectId:p.id,title:'Task',goal:'Inspect',budget:{maxSteps:1}});
    h.setStatus(t.id,'running');assert.ok(reserveDispatch(h,t.id,'ollama').attemptId);
    const expected=view(h,t),archive=exportBackup(m.active,parent),dest=path.join(parent,'restore');
    restoreBackup(archive.folder,dest);const actions=hub.actions(()=>({id:'restore',root:dest,paused:true}));
    assert.deepEqual(actions.harnessTask(t.id).dispatchBudget,expected);
    assert.equal(actions.harnessTask(t.id).task.status,'cancelled');
    assert.equal(expected.unreturnedReservations,1);assert.equal(expected.apiCost,null);
  }finally{hub.closeAll();h.close();m.close();}
});
