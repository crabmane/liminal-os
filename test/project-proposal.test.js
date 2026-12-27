'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Harness}=require('../src/harness');
const {Runner}=require('../src/harness/runner');
const {main}=require('../src/harness/cli');
const {tempDir}=require('./tempdir');
const {PROPOSAL_TEMPLATE,PROPOSAL_REVIEW,PROPOSAL_FLAG,PROPOSAL_STEPS}=require('../src/core/project-proposal.mjs');
const {SCAN_LIMIT,DAILY_LIMIT}=require('../src/harness/project-activity-summary');
const DAY=86400000,START=Date.parse('2026-12-26T00:00:00Z'),END=START+DAY,RUN=END+10*3600000;
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const snapshot=h=>JSON.stringify(['projects','agents','tasks','messages','approvals','tool_calls','memories','workflow_tasks'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY rowid')));
function fixture(t){
 const dir=tempDir('project-proposal-'),h=new Harness(dir);let clock=START-DAY,closed=false;h.now=()=>clock;h.events.now=()=>clock;
 t.after(()=>{if(!closed)h.close();});
 const p=h.createProject({name:'Selected project'}),foreign=h.createProject({name:'PRIVATE_FOREIGN_PROJECT'}),a=h.createAgent({name:'PRIVATE_EMPLOYEE',provider:{kind:'scripted',script:[{say:'never run'}]}});
 const add=(created,finished,status='failed',project=p)=>{
  clock=created;const task=h.createTask({projectId:project.id,agentId:a.id,title:'PRIVATE_TITLE',goal:'PRIVATE_GOAL '+PROPOSAL_FLAG});
  clock=finished;if(status==='cancelled')h.cancelTask(task.id,'PRIVATE_REASON');else h.finish(task.id,status,{result:'PRIVATE_RESULT',error:status==='failed'?'PRIVATE_ERROR':null});return task;
 };
 const create=()=>h.automation.fromTemplate({templateId:PROPOSAL_TEMPLATE,projectId:p.id});
 return {dir,h,p,foreign,a,add,create,time:v=>clock=v,close:()=>{h.close();closed=true;}};
}
test('actual scheduled prior UTC failure proposal, real owner review, restart, missed-run recovery, deny, disarm and no work',async t=>{
 const f=fixture(t),{h,p,foreign,add}=f;
 add(START-100,START);add(START+10,END-1);add(START+30,END);add(START+40,START+41,'cancelled');add(START+50,START+51,'done');
 add(START+60,START+61,'failed',foreign);add(START-DAY,START-1);
 f.time(START);const w=f.create();assert.deepEqual(w.steps,PROPOSAL_STEPS);assert.equal(w.enabled,false);assert.equal(w.nextRunAt,null);
 assert.throws(()=>h.automation.update(w.id,{enabled:true}),/review/i);
 assert.throws(()=>h.automation.update(w.id,{trigger:{on:'task.done'}}),/fixed review/);
 assert.throws(()=>h.automation.update(w.id,{schedule:{every:5}}),/fixed review/);
 assert.throws(()=>h.automation.update(w.id,{steps:[{id:'activity',kind:'activity-summary'}]}),/fixed/);
 const altered=JSON.parse(JSON.stringify(PROPOSAL_STEPS));altered[1].value='PRIVATE_GOAL';
 assert.throws(()=>h.automation.update(w.id,{steps:altered}),/fixed review/);
 const unchanged=()=>JSON.stringify([h.automation.get(w.id),h.automation.runs({workflowId:w.id}),h.all('SELECT * FROM events ORDER BY id')]);
 const baseline=unchanged();let getter=0,trap=0;
 for(const options of [{input:PROPOSAL_FLAG},{trigger:'event'},{trigger:'schedule'},{trigger:'manual',extra:true},null,{[Symbol('extra')]:1},
   Object.defineProperty({},'trigger',{enumerable:true,get(){getter++;return 'manual';}}),
   new Proxy({},{ownKeys(){trap++;throw Error('trap');}})]){
   assert.throws(()=>h.automation.start(w.id,options),/reviewed due scheduler/);assert.equal(unchanged(),baseline);
 }
 assert.equal(getter,0);assert.equal(trap,0);
 assert.equal(h.automation.runs({workflowId:w.id}).length,0);
 const before=snapshot(h);f.time(RUN);h.automation.tick();assert.equal(h.automation.runs({workflowId:w.id}).length,0);
 f.time(START);const enabled=h.automation.update(w.id,{enabled:true,reviewToken:w.reviewToken});
 const armed=unchanged();assert.throws(()=>h.automation.start(w.id,{trigger:'schedule'}),/reviewed due scheduler/);assert.equal(unchanged(),armed);
 let calls=0;const r=new Runner(h,{chat:()=>{calls++;assert.fail('No provider');}});r.stopAll();r.start();
 f.time(RUN);const due=unchanged();assert.throws(()=>h.automation.start(w.id,{trigger:'schedule'}),/reviewed due scheduler/);assert.equal(unchanged(),due);r.schedule();await new Promise(resolve=>setTimeout(resolve,40));assert.equal(h.automation.runs({workflowId:w.id}).length,0);
 r.resume();const current=await until(()=>h.automation.runs({workflowId:w.id})[0],'due proposal');const run=h.automation.run(current.id);
 assert.equal(run.startedAt,RUN);assert.equal(run.trigger,'schedule');assert.equal(run.status,'waiting');
 assert.equal(run.steps[0].status,'done');assert.match(run.steps[0].output,/^LIMINAL-PROPOSAL:YES\nDeterministic local project proposal scan — not AI/);
 assert.match(run.steps[0].output,/2026-12-26T00:00:00.000Z to 2026-12-27T00:00:00.000Z/);
 assert.match(run.steps[0].output,/Recorded failed terminal tasks: 2 \(threshold: 2\)/);
 assert.match(run.steps[0].output,/Draft title: Reliability follow-up review/);assert.doesNotMatch(run.steps[0].output,/PRIVATE_|Selected project/);
 assert.deepEqual(run.steps.slice(1).map(s=>[s.id,s.status,s.output]),[['proposed','done','yes'],[PROPOSAL_REVIEW,'waiting',null]]);
 assert.equal(h.automation.waiting()[0].runId,run.id);
 assert.equal(snapshot(h),before);assert.equal(calls,0);assert(enabled.enabled);
 r.stopAll();r.close();f.close();
 const reopened=new Harness(f.dir);t.after(()=>reopened.close());reopened.now=()=>RUN+2*DAY;reopened.events.now=()=>RUN+2*DAY;
 const pending=reopened.automation.run(run.id);assert.equal(pending.status,'waiting');assert.equal(pending.steps[0].output,run.steps[0].output);
 const approved=reopened.automation.decide(run.id,PROPOSAL_REVIEW,'approved');assert.equal(approved.status,'done');assert.equal(approved.steps[2].output,'approved');assert.throws(()=>reopened.automation.decide(run.id,PROPOSAL_REVIEW,'approved'),/not waiting/);
 assert.equal(snapshot(reopened),before);
 // Missed days only generate one actual prior-day scan, not a replay.
 reopened.automation.tick();const history=reopened.automation.runs({workflowId:w.id});assert.equal(history.length,2);
 const empty=reopened.automation.run(history[0].id);assert.equal(empty.status,'done');assert.match(empty.steps[0].output,/^LIMINAL-PROPOSAL:NO/);assert.match(empty.steps[0].output,/Recorded failed terminal tasks: 0/);assert.equal(empty.steps[2].status,'skipped');assert.equal(reopened.automation.waiting().length,0);
 reopened.automation.tick();assert.equal(reopened.automation.runs({workflowId:w.id}).length,2);
 reopened.automation.update(w.id,{enabled:false});reopened.now=()=>RUN;reopened.events.now=()=>RUN;
 const manual=reopened.automation.start(w.id);assert.equal(manual.status,'waiting');assert.equal(manual.trigger,'manual');
 const denied=reopened.automation.decide(manual.id,PROPOSAL_REVIEW,'denied');assert.equal(denied.status,'failed');assert.match(denied.steps[2].error,/Denied by the user/);
 const cancelled=reopened.automation.start(w.id);assert.equal(reopened.automation.cancel(cancelled.id).status,'cancelled');
 assert.equal(snapshot(reopened),before);assert.equal(reopened.events.list({limit:200}).filter(e=>e.type==='step.model'||e.type==='step.dispatch').length,0);
});
test('zero/one failure never gates, foreign metadata isolated, malformed and caps fail closed with no proposal',t=>{
 const f=fixture(t),{h,p,foreign,add}=f;const selected=add(START,START+1),outside=add(START,START+1,'failed',foreign);
 h.run("UPDATE tasks SET created_at='bad' WHERE id=?",outside.id);
 f.time(RUN);const w=f.create(),one=h.automation.start(w.id);assert.equal(one.status,'done');assert.match(one.steps[0].output,/Recorded failed terminal tasks: 1/);assert.equal(one.steps[2].status,'skipped');
 for(const [col,value,restore] of [['created_at','bad',START],['status','mystery','failed'],['finished_at',START-1,START+1]]){
  h.run('UPDATE tasks SET '+col+'=? WHERE id=?',value,selected.id);const run=h.automation.start(w.id);assert.equal(run.status,'failed');assert.equal(run.steps[0].output,null);assert.match(run.steps[0].error,/unavailable/);assert.equal(h.automation.waiting().length,0);h.run('UPDATE tasks SET '+col+'=? WHERE id=?',restore,selected.id);
 }
 // Malformed/cap fixtures insert retained metadata only, never execute.
 h.run(`WITH RECURSIVE cnt(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM cnt WHERE x<?)
 INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,finished_at,priority)
 SELECT 'daily-proposal-'||cnt.x,t.project_id,t.agent_id,t.depth,t.title,t.goal,t.status,t.budget,t.usage,t.created_at,t.updated_at,t.finished_at,t.priority FROM cnt CROSS JOIN tasks t WHERE t.id=?`,DAILY_LIMIT,selected.id);
 let rejected=h.automation.start(w.id);assert.equal(rejected.status,'failed');assert.equal(rejected.steps[0].output,null);assert.match(rejected.steps[0].error,/1,000 matching daily records/);
 h.run("DELETE FROM tasks WHERE id LIKE 'daily-proposal-%'");
 h.run(`WITH RECURSIVE cnt(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM cnt WHERE x<?)
 INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,finished_at,priority)
 SELECT 'world-proposal-'||cnt.x,t.project_id,t.agent_id,t.depth,t.title,t.goal,t.status,t.budget,t.usage,t.created_at,t.updated_at,t.finished_at,t.priority FROM cnt CROSS JOIN tasks t WHERE t.id=?`,SCAN_LIMIT,outside.id);
 rejected=h.automation.start(w.id);assert.equal(rejected.status,'failed');assert.equal(rejected.steps[0].output,null);assert.match(rejected.steps[0].error,/50,000 world task rows/);assert.equal(h.automation.waiting().length,0);
});
test('actual CLI creates fixed scheduled workflow with no agents and reads no-proposal receipt',async t=>{
 const dir=tempDir('proposal-cli-'),h=new Harness(dir);h.createProject({name:'Quiet project'});h.close();
 const logs=[];assert.equal(await main(['workflow','new','--template',PROPOSAL_TEMPLATE,'--project','Quiet project','--name','CLI proposal','--dir',dir],s=>logs.push(s)),0);assert.match(logs.join('\n'),/off until review/);
 const launch=[];assert.equal(await main(['workflow','start','CLI proposal','--dir',dir],s=>launch.push(s)),0);
 const id=/Started ([0-9a-f-]+)/.exec(launch.join('\n'))?.[1];assert(id);
 const status=[];assert.equal(await main(['workflow','status',id,'--dir',dir],s=>status.push(s)),0);
 assert.match(status.join('\n'),/LIMINAL-PROPOSAL:NO/);assert.match(status.join('\n'),/Recorded failed terminal tasks: 0/);
 const reopened=new Harness(dir);t.after(()=>reopened.close());assert.deepEqual(reopened.automation.run(reopened.automation.runs()[0].id).steps.map(s=>s.status),['done','done','skipped']);assert.equal(reopened.agents().length,0);assert.equal(reopened.tasks().length,0);assert.equal(reopened.projects().length,1);
});

test('corrupted stored proposal receipt fails closed before condition or approval; no new authority',t=>{
 const f=fixture(t),{h,add}=f;add(START,START+1);add(START+10,START+11);f.time(RUN);
 const w=f.create(),before=snapshot(h);
 for(const corrupt of ['prefix\nLIMINAL-PROPOSAL:YES','LIMINAL-PROPOSAL:YES','LIMINAL-PROPOSAL:NO\nLIMINAL-PROPOSAL:YES']){
  // Same-user disposable SQLite corruption fixture, not an external threat claim.
  h.db.exec("CREATE TRIGGER corrupt_proposal AFTER UPDATE OF output ON workflow_steps WHEN NEW.step_id='proposal' AND NEW.status='done' BEGIN UPDATE workflow_steps SET output='"+corrupt+"' WHERE run_id=NEW.run_id AND step_id=NEW.step_id; END");
  const failed=h.automation.start(w.id);assert.equal(failed.status,'failed');assert.equal(failed.steps[1].status,'failed');assert.match(failed.steps[1].error,/receipt is unavailable/);assert.equal(h.automation.waiting().length,0);
  h.db.exec('DROP TRIGGER corrupt_proposal');
 }
 const run=h.automation.start(w.id);assert.equal(run.status,'waiting');
 const output=run.steps[0].output;h.run('UPDATE workflow_steps SET output=? WHERE run_id=? AND step_id=?',output.replace('threshold: 2','threshold: 0'),run.id,'proposal');
 const events=h.all('SELECT * FROM events ORDER BY id');assert.throws(()=>h.automation.decide(run.id,PROPOSAL_REVIEW,'approved'),/receipt is unavailable/);assert.equal(h.automation.run(run.id).status,'waiting');assert.deepEqual(h.all('SELECT * FROM events ORDER BY id'),events);
 assert.equal(h.automation.decide(run.id,PROPOSAL_REVIEW,'denied').status,'failed');assert.equal(snapshot(h),before);
});
