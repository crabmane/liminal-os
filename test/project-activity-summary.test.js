'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Harness}=require('../src/harness');
const {Runner}=require('../src/harness/runner');
const {main}=require('../src/harness/cli');
const {summarizeProjectActivity,SCAN_LIMIT,DAILY_LIMIT}=require('../src/harness/project-activity-summary');
const {tempDir}=require('./tempdir');
const DAY=86400000,START=Date.parse('2026-12-26T00:00:00Z'),END=START+DAY,RUN=END+7*3600000;
function fixture(t){
 const dir=tempDir('daily-recorded-activity-');let h=new Harness(dir),clock=START-DAY,closed=false;h.now=()=>clock;h.events.now=()=>clock;
 t.after(()=>{if(!closed)h.close();});
 const project=h.createProject({name:'Selected project'}),other=h.createProject({name:'PRIVATE_OTHER_PROJECT'});
 const agent=h.createAgent({name:'Fixture worker',provider:{kind:'scripted',script:[{say:'not run'}]}});
 const make=(at,p=project)=>{clock=at;return h.createTask({projectId:p.id,agentId:agent.id,title:'PRIVATE_TASK_TITLE',goal:'PRIVATE_GOAL'});};
 const finish=(task,status,at)=>{clock=at;if(status==='cancelled')h.cancelTask(task.id);else h.finish(task.id,status,{result:'PRIVATE_RESULT',error:status==='failed'?'PRIVATE_ERROR':null});};
 const select=()=>h.automation.fromTemplate({templateId:'daily-recorded-activity',projectId:project.id});
 const arm=w=>h.automation.update(w.id,{enabled:true,reviewToken:h.automation.get(w.id).reviewToken});
 return {dir,h,project,other,agent,make,finish,select,arm,clock:v=>clock=v,getClock:()=>clock,close:()=>{h.close();closed=true;}};
}
const read=(h,r)=>h.automation.run(r.id).steps[0];
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
test('actual disabled-by-default scheduled report counts retained previous UTC day boundaries, persists and never dispatches',async t=>{
 const f=fixture(t),{h,project,other,make,finish,select,arm}=f;
 const wf=select();assert.deepEqual(wf.steps.map(s=>s.kind),['activity-summary']);assert.equal(wf.enabled,false);assert.equal(wf.nextRunAt,null);
 assert.throws(()=>h.automation.update(wf.id,{enabled:true}),/review/i);
 const prior=make(START-1);finish(prior,'done',START);
 const first=make(START);finish(first,'done',END-1);
 const failed=make(START+100);finish(failed,'failed',START+200);
 const canceled=make(START+300);finish(canceled,'cancelled',START+400);
 const queued=make(START+500);assert.equal(h.task(queued.id).status,'queued');
 const end=make(END-1);finish(end,'done',END);
 make(END);const foreign=make(START+800,other);finish(foreign,'done',START+900);
 const old=make(START-DAY);finish(old,'done',START-1);
 // Disabled: no automatic run or task dispatch.
 f.clock(RUN);h.automation.tick();assert.equal(h.automation.runs({workflowId:wf.id}).length,0);
 f.clock(START);const enabled=arm(wf);assert(enabled.enabled&&enabled.nextRunAt<=RUN);
 const before=h.tasks().length,mem=h.get("SELECT COUNT(*) n FROM memories").n;
 f.clock(RUN);h.automation.tick();const run=h.automation.runs({workflowId:wf.id})[0];assert.equal(run.trigger,'schedule');assert.equal(run.startedAt,RUN);assert.equal(run.status,'done');
 const step=read(h,run);assert.equal(step.status,'done');assert.match(step.output,/2026-12-26T00:00:00.000Z to 2026-12-27T00:00:00.000Z/);
 assert.match(step.output,/Tasks created: 5\nRecorded terminal tasks finished: 4\nDone: 2 · Failed: 1 · Cancelled: 1\nRetained task records with a creation or finish this day: 6/);
 assert.doesNotMatch(step.output,/PRIVATE_|Selected project/);assert.equal(h.tasks().length,before);assert.equal(h.get("SELECT COUNT(*) n FROM memories").n,mem);assert.equal(h.events.list({limit:100}).filter(e=>e.type==='step.model'||e.type==='step.dispatch').length,0);
 assert.equal(h.events.list({limit:100}).filter(e=>e.type==='workflow.step'&&e.data.runId===run.id&&e.data.kind==='activity-summary'&&e.data.status==='done').length,1);
 const saved=step.output;f.close();const reopened=new Harness(f.dir);t.after(()=>reopened.close());reopened.now=()=>RUN;reopened.events.now=()=>RUN;
 assert.equal(reopened.automation.run(run.id).steps[0].output,saved);
 assert.equal(reopened.automation.get(wf.id).enabled,true);
 assert.equal(reopened.automation.runs({workflowId:wf.id}).length,1);
 // Missed days produce one new run for the previous actual UTC day, never
 // fabricated backfill. No retained activity in that day is a true zero.
 reopened.now=()=>RUN+3*DAY;reopened.events.now=()=>RUN+3*DAY;reopened.automation.tick();
 const runs=reopened.automation.runs({workflowId:wf.id});assert.equal(runs.length,2);
 assert.match(reopened.automation.run(runs[0].id).steps[0].output,/2026-12-29T00:00:00.000Z to 2026-12-30T00:00:00.000Z/);
 assert.match(reopened.automation.run(runs[0].id).steps[0].output,/Tasks created: 0\nRecorded terminal tasks finished: 0/);
 reopened.automation.tick();assert.equal(reopened.automation.runs({workflowId:wf.id}).length,2);
 reopened.automation.update(wf.id,{enabled:false});reopened.now=()=>RUN+5*DAY;reopened.automation.tick();assert.equal(reopened.automation.runs({workflowId:wf.id}).length,2);
});
test('bounded counts fail closed on malformed selected-project metadata or daily/world scan cap, while foreign data cannot contaminate results',t=>{
 const f=fixture(t),{h,make,other,project,select}=f;const task=make(START),foreign=make(START,other);f.clock(RUN);const wf=select();
 assert.throws(()=>summarizeProjectActivity(h,project.id,RUN),/unavailable/);
 h.run("UPDATE tasks SET created_at='invalid' WHERE id=?",foreign.id);
 const run=h.automation.start(wf.id);assert.equal(run.status,'done');assert.match(read(h,run).output,/Tasks created: 1/);
 for(const [column,value,restore] of [['created_at','bad',START],['status','mystery','queued'],['finished_at',START+1,null],['created_at',-1,START]]){
  h.run('UPDATE tasks SET '+column+'=? WHERE id=?',value,task.id);const x=h.automation.start(wf.id);assert.equal(x.status,'failed',column);assert.equal(read(h,x).output,null);assert.match(read(h,x).error,/unavailable/);h.run('UPDATE tasks SET '+column+'=? WHERE id=?',restore,task.id);
 }
 // Synthetic metadata fixture only, not actual task execution.
 h.db.exec('BEGIN');
 try{for(let i=0;i<DAILY_LIMIT;i++)h.run(`INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority)
 SELECT ?,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority FROM tasks WHERE id=?`,'daily-fixture-'+i,task.id);h.db.exec('COMMIT');}catch(e){h.db.exec('ROLLBACK');throw e;}
 let x=h.automation.start(wf.id);assert.equal(x.status,'failed');assert.equal(read(h,x).output,null);assert.match(read(h,x).error,/record.*No partial count/);
 h.run("DELETE FROM tasks WHERE id LIKE 'daily-fixture-%'");
 h.run(`WITH RECURSIVE cnt(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM cnt WHERE x<?)
 INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority)
 SELECT 'world-fixture-'||cnt.x,t.project_id,t.agent_id,t.depth,t.title,t.goal,t.status,t.budget,t.usage,t.created_at,t.updated_at,t.priority FROM cnt CROSS JOIN tasks t WHERE t.id=?`,SCAN_LIMIT,foreign.id);
 x=h.automation.start(wf.id);assert.equal(x.status,'failed');assert.equal(read(h,x).output,null);assert.match(read(h,x).error,/50,000 world task rows/);
});
test('actual runner Stop prevents a due automatic summary, Resume performs one recorded run; CLI template needs no agent',async t=>{
 const dir=tempDir('daily-summary-no-agent-'),h=new Harness(dir),r=new Runner(h,{chat:()=>assert.fail('No model')});let closed=false;t.after(()=>{if(!closed){r.close();h.close();}});
 let clock=START;h.now=()=>clock;h.events.now=()=>clock;const p=h.createProject({name:'Quiet project'});
 const w=h.automation.fromTemplate({templateId:'daily-recorded-activity',projectId:p.id});assert.equal(h.agents().length,0);assert.equal(h.tasks().length,0);
 const enabled=h.automation.update(w.id,{enabled:true,reviewToken:w.reviewToken});assert(enabled.enabled);
 r.stopAll();r.start();clock=RUN;r.schedule();await new Promise(r=>setTimeout(r,40));assert.equal(h.automation.runs({workflowId:w.id}).length,0);
 r.resume();await until(()=>h.automation.runs({workflowId:w.id}).length===1,'actual runner schedule');
 const run=h.automation.run(h.automation.runs({workflowId:w.id})[0].id);assert.equal(run.status,'done');assert.match(run.steps[0].output,/Tasks created: 0/);r.stopAll();assert.equal(h.tasks().length,0);
 r.close();h.close();closed=true;
 const logs=[];assert.equal(await main(['workflow','new','--template','daily-recorded-activity','--project','Quiet project','--name','CLI activity','--dir',dir],s=>logs.push(s)),0);
 assert.match(logs.join('\n'),/off until review/);
 const launch=[];assert.equal(await main(['workflow','start','CLI activity','--dir',dir],v=>launch.push(v)),0);
 const runId=/Started ([0-9a-f-]+)/.exec(launch.join('\n'))?.[1];assert(runId);
 const status=[];assert.equal(await main(['workflow','status',runId,'--dir',dir],v=>status.push(v)),0);
 assert.match(status.join('\n'),/Recorded project task activity/);assert.match(status.join('\n'),/Tasks created: 0/);

});


test('a delayed approval uses the immutable run start UTC day, not the later continuation time',t=>{
 const f=fixture(t),{h,project}=f;f.make(START+100);f.make(END+100);
 f.clock(RUN);
 const w=h.automation.create({name:'Delayed activity',projectId:project.id,steps:[{id:'gate',kind:'approval',title:'Review'},{id:'activity',kind:'activity-summary',title:'Recorded day',after:['gate']}]});
 const run=h.automation.start(w.id,{input:'PRIVATE_RUN_INPUT'});assert.equal(run.status,'waiting');assert.equal(run.startedAt,RUN);
 f.clock(RUN+2*DAY);const result=h.automation.decide(run.id,'gate','approved');
 assert.equal(result.status,'done');assert.equal(result.startedAt,RUN);assert.match(result.steps[1].output,/2026-12-26T00:00:00.000Z to 2026-12-27T00:00:00.000Z/);
 assert.match(result.steps[1].output,/Tasks created: 1/);assert.doesNotMatch(result.steps[1].output,/PRIVATE_/);
});
