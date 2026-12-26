import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {Harness} from '../src/harness/index.js';
import {Runner} from '../src/harness/runner.js';
import {HarnessHub} from '../src/harness/desktop.js';
import providers from '../src/harness/providers.js';
import {RETRY_BASE_MS} from '../src/harness/automation.js';
import {BLOCK,MAX_CALLS,MAX_EVENTS,MAX_RUN_SCAN} from '../src/harness/workflow-retry-evidence.js';
const T0=Date.UTC(2027,0,15,12),scripted=(...script)=>({kind:'scripted',script});
const write={tool:{name:'write_file',arguments:{path:'effect.txt',content:'PRIVATE_EFFECT_ARGUMENT'}}},read={tool:{name:'read_file',arguments:{path:'source.txt'}}},remember={tool:{name:'remember',arguments:{title:'PRIVATE_NOTE',body:'PRIVATE_MEMORY',scope:'project'}}};
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const idle=async runner=>{for(let i=0;i<4;i++){await runner.idle();await new Promise(r=>setImmediate(r));}};
function fixture(t,{turn=null,failAttempts=99,onFailure='stop',retries=2,chatOverride=null}={}){
 const root=tempDir('workflow-retry-safety-'),clock={now:T0};let h=new Harness(root,{now:()=>clock.now}),runner,failures=0;const requests=[];
 const chat=async(config,request)=>{const turns=request.messages.filter(m=>m.role==='assistant').length;requests.push({turns,goal:request.messages.find(m=>m.role==='user')?.content});if(chatOverride)return chatOverride(config,request);if((!turn||turns>0)&&failures++<failAttempts)throw Error('PRIVATE_PROVIDER_FAILURE');return providers.chat(config,request);};
 const openRunner=()=>{runner=new Runner(h,{chat});return runner;};openRunner();
 const project=h.createProject({name:'Retry project'}),agent=h.createAgent({name:'Worker',profession:'Engineer',provider:turn?scripted(turn,{say:'completed'}):scripted({say:'completed'})});fs.writeFileSync(path.join(project.workspace,'source.txt'),'owned fixture');
 const steps=[{id:'work',kind:'agent',agentId:agent.id,goal:'Process selected fixture',retries,onFailure}];if(onFailure==='continue')steps.push({id:'branch',kind:'condition',after:['work'],step:'work',test:'failed'});
 const workflow=h.automation.create({name:'Retry line',projectId:project.id,steps});
 t.after(()=>{if(h.db.isOpen){runner.close();h.close();}});
 const start=async()=>{runner.start();const run=h.automation.start(workflow.id);await idle(runner);return run.id;};
 const next=async(ms=RETRY_BASE_MS)=>{clock.now+=ms;runner.schedule();await idle(runner);};
 const restart=()=>{runner.close();h.close();h=new Harness(root,{now:()=>clock.now});openRunner();return h;};
 const run=id=>h.automation.run(id),links=id=>h.all('SELECT task_id FROM workflow_tasks WHERE run_id=? ORDER BY rowid',id).map(x=>x.task_id);
 return {get h(){return h;},get runner(){return runner;},root,clock,project,agent,workflow,start,next,restart,run,links,requests};
}
test('real approved workflow write followed by provider failure does not retry; fixed reason no argument leak, continue branch preserved',async t=>{
 const f=fixture(t,{turn:write,onFailure:'continue'}),id=await f.start(),pending=f.h.approvals()[0];assert.equal(pending.tool,'write_file');const before=f.run(id);assert.equal(before.steps[0].status,'running');
 f.h.decide(pending.id,'approved');await idle(f.runner);let r=f.run(id);assert.equal(r.status,'done');assert.equal(r.steps[0].status,'failed');assert.equal(r.steps[0].attempt,1);assert.equal(r.steps[0].retryAt,null);assert.equal(r.steps[0].error,BLOCK);assert.doesNotMatch(r.steps[0].error,/PRIVATE_/);assert.equal(r.steps[1].output,'yes');assert.equal(f.h.approval(pending.id).status,'used');assert.equal(fs.readFileSync(path.join(f.project.workspace,'effect.txt'),'utf8'),'PRIVATE_EFFECT_ARGUMENT');
 const records=f.links(id),calls=f.requests.length;await f.next(RETRY_BASE_MS*10);assert.deepEqual(f.links(id),records);assert.equal(f.requests.length,calls);assert.equal(fs.readFileSync(path.join(f.project.workspace,'effect.txt'),'utf8'),'PRIVATE_EFFECT_ARGUMENT');assert.equal(r.steps[0].attempt,1);
});
test('denied writes, approved memory writes, unknown tools, actual check and delegated child are not blindly retried',async t=>{
 const denied=fixture(t,{turn:write}),deniedId=await denied.start();denied.h.decide(denied.h.approvals()[0].id,'denied');await idle(denied.runner);assert.equal(denied.run(deniedId).steps[0].error,BLOCK);assert.equal(denied.run(deniedId).status,'failed');assert.equal(fs.existsSync(path.join(denied.project.workspace,'effect.txt')),false);assert.equal(denied.links(deniedId).length,1);
 const m=fixture(t,{turn:remember}),mid=await m.start();m.h.decide(m.h.approvals()[0].id,'approved');await idle(m.runner);assert.equal(m.run(mid).steps[0].error,BLOCK);assert.equal(m.links(mid).length,1);assert.ok(m.h.memory.list({scope:'project',q:'PRIVATE_MEMORY'}).memories.length);
 const unknown=fixture(t,{turn:{tool:{name:'arbitrary_plugin',arguments:{}}}}),uid=await unknown.start();assert.equal(unknown.run(uid).steps[0].error,BLOCK);assert.equal(unknown.links(uid).length,1);
 const check=fixture(t,{turn:{tool:{name:'run_check',arguments:{name:'local-check'}}}});check.h.dev.saveCheck(null,{projectId:check.project.id,name:'local-check',program:'node',args:['-e',"console.log('owned check fixture')"],ask:false});const cid=await check.start();await wait(()=>check.run(cid).status==='failed','actual check followed by failure');assert.equal(check.run(cid).steps[0].error,BLOCK);assert.equal(check.links(cid).length,1);assert.ok(check.h.dev.checkRuns({projectId:check.project.id}).some(r=>r.status==='passed'));
 const delegation=fixture(t,{turn:{tool:{name:'delegate',arguments:{agent:'Child',title:'Work',goal:'Child task'}}},chatOverride:async(config,req)=>{const goal=req.messages.find(m=>m.role==='user').content;if(goal.startsWith('Process')&&req.messages.some(m=>m.role==='assistant'))throw Error('failed parent');return providers.chat(config,req);}});delegation.h.createAgent({name:'Child',profession:'Archivist',provider:scripted({say:'child reply'})});const did=await delegation.start();assert.equal(delegation.run(did).steps[0].error,BLOCK);assert.equal(delegation.links(did).length,1);assert.ok(delegation.h.tasks().some(x=>x.parentId===delegation.links(did)[0]&&x.status==='done'));
});
test('ordinary verified read-only retry succeeds at exact backoff after restart and uses immutable original run revision despite workflow edit',async t=>{
 const f=fixture(t,{turn:read,failAttempts:1}),id=await f.start(),pending=f.run(id);assert.equal(pending.steps[0].status,'pending');assert.equal(pending.steps[0].attempt,1);assert.equal(pending.steps[0].retryAt,T0+RETRY_BASE_MS);assert.equal(f.links(id).length,1);
 f.h.automation.update(f.workflow.id,{steps:[{id:'replacement',kind:'agent',agentId:f.agent.id,goal:'REPLACEMENT'}]});f.restart();f.runner.start();await idle(f.runner);assert.equal(f.links(id).length,1);await f.next(RETRY_BASE_MS-1);assert.equal(f.links(id).length,1);await f.next(1);assert.equal(f.run(id).status,'done');assert.equal(f.run(id).version,pending.version);assert.equal(f.run(id).steps[0].id,'work');assert.equal(f.run(id).steps[0].attempt,2);assert.equal(f.links(id).length,2);assert.ok(f.h.task(f.links(id)[1]).goal.startsWith('Process selected fixture'));
});
test('persisted legacy unsafe pending retry is revalidated after restart before any automatic dispatch',async t=>{
 const f=fixture(t,{turn:write}),gate=f.h.automation.retryEvidence;f.h.automation.retryEvidence=function(r,s,x,phase){return phase==='schedule'?true:gate.call(this,r,s,x,phase);}; // old scheduler accepted all failed tasks
 const id=await f.start();f.h.decide(f.h.approvals()[0].id,'approved');await idle(f.runner);const old=f.run(id);assert.equal(old.steps[0].status,'pending');assert.equal(old.steps[0].retryAt,T0+RETRY_BASE_MS);assert.equal(f.links(id).length,1);const bytes=fs.readFileSync(path.join(f.project.workspace,'effect.txt'));
 f.clock.now+=RETRY_BASE_MS;const n=f.requests.length;f.restart();f.runner.start();await idle(f.runner);const r=f.run(id);assert.equal(r.status,'failed');assert.equal(r.steps[0].error,BLOCK);assert.equal(r.steps[0].attempt,1);assert.equal(f.links(id).length,1);assert.equal(f.requests.length,n);assert.deepEqual(fs.readFileSync(path.join(f.project.workspace,'effect.txt')),bytes);
});
test('due recheck covers all prior attempts, incomplete/forged history and reset pointer cannot re-dispatch',async t=>{
 const f=fixture(t,{turn:read,retries:3}),id=await f.start();assert.equal(f.run(id).steps[0].retryAt,T0+RETRY_BASE_MS);await f.next();assert.equal(f.run(id).steps[0].attempt,2);assert.equal(f.links(id).length,2);const first=f.links(id)[0];f.h.run("UPDATE tool_calls SET tool='write_file',risk='read' WHERE task_id=?",first);const n=f.requests.length;await f.next(RETRY_BASE_MS*2);assert.equal(f.run(id).status,'failed');assert.equal(f.run(id).steps[0].error,BLOCK);assert.equal(f.links(id).length,2);assert.equal(f.requests.length,n);
 for(const kind of ['missing-call','duplicate-event','wrong-pointer','reset-step','pending-child','unknown-scope']){
  const q=fixture(t,{turn:read}),rid=await q.start(),taskId=q.links(rid)[0];assert.equal(q.run(rid).steps[0].status,'pending');
  if(kind==='missing-call')q.h.run('DELETE FROM tool_calls WHERE task_id=?',taskId);
  if(kind==='duplicate-event'){const e=q.h.events.list({taskId,limit:1000}).find(e=>e.type==='step.tool');q.h.events.append('step.tool',e.data,{agentId:q.agent.id,taskId});}
  if(kind==='wrong-pointer'){const other=q.h.createTask({agentId:q.agent.id,projectId:q.project.id,title:'Other',goal:'Do not dispatch'});q.h.run('UPDATE workflow_steps SET task_id=? WHERE run_id=? AND step_id=?',other.id,rid,'work');q.h.cancelTask(other.id);}
  if(kind==='reset-step')q.h.run("UPDATE workflow_steps SET attempt=0,task_id=NULL,retry_at=NULL WHERE run_id=? AND step_id='work'",rid);
  if(kind==='pending-child'){const child=q.h.createAgent({name:'Child',provider:scripted({say:'x'})});const c=q.h.createTask({agentId:child.id,projectId:q.project.id,parentId:taskId,title:'Uncertain child',goal:'Never replay'});q.h.cancelTask(c.id);}
  if(kind==='unknown-scope'){const foreign=q.h.createProject({name:'Other project'});q.h.run('UPDATE tasks SET project_id=? WHERE id=?',foreign.id,taskId);}
  q.clock.now+=RETRY_BASE_MS;const calls=q.requests.length;
  if(kind==='reset-step')q.h.events.transaction(()=>q.h.automation.advance(rid));else {q.runner.schedule();await idle(q.runner);}
  assert.equal(q.run(rid).status,'failed',kind);assert.equal(q.run(rid).steps[0].error,BLOCK,kind);assert.equal(q.links(rid).length,1,kind);assert.equal(q.requests.length,calls,kind);
 }
});
test('actual approved write cannot become fresh after both task linkage and full station pointer are erased after restart',async t=>{
 const f=fixture(t,{turn:write,onFailure:'continue'}),gate=f.h.automation.retryEvidence;
 f.h.automation.retryEvidence=function(r,s,x,phase){return phase==='schedule'?true:gate.call(this,r,s,x,phase);};
 const id=await f.start();f.h.decide(f.h.approvals()[0].id,'approved');await idle(f.runner);assert.equal(f.run(id).steps[0].status,'pending');
 const prior=f.links(id)[0],all=f.h.tasks().length,requests=f.requests.length,bytes=fs.readFileSync(path.join(f.project.workspace,'effect.txt'));
 f.h.run('DELETE FROM workflow_tasks WHERE run_id=? AND step_id=?',id,'work');
 f.h.run("UPDATE workflow_steps SET attempt=0,task_id=NULL,retry_at=NULL,started_at=NULL,finished_at=NULL,error=NULL WHERE run_id=? AND step_id='work'",id);
 f.restart();f.clock.now+=RETRY_BASE_MS;f.h.events.transaction(()=>f.h.automation.advance(id));f.runner.start();await idle(f.runner);
 assert.equal(f.run(id).status,'failed');assert.equal(f.run(id).steps[0].error,BLOCK);assert.equal(f.run(id).steps[1].status,'cancelled');assert.equal(f.h.tasks().length,all);assert.equal(f.links(id).length,0);assert.equal(f.requests.length,requests);assert.equal(f.h.task(prior).status,'failed');assert.deepEqual(fs.readFileSync(path.join(f.project.workspace,'effect.txt')),bytes);
});
test('due retry rejects unknown authority, malformed dispatch, identity/order and deadline evidence',async t=>{
 for(const kind of ['malformed-dispatch','missing-dispatch','wrong-ordinal','unknown-effect','private-review','git-commit','invalid-retry-at','early-retry-at','too-many-events','run-scan-window','unknown-run-event','malformed-run-scope']){
  const f=fixture(t,{turn:read,onFailure:'continue'}),id=await f.start(),taskId=f.links(id)[0],requests=f.requests.length,tasks=f.h.tasks().length;assert.equal(f.run(id).steps[0].status,'pending');
  if(kind==='malformed-dispatch')f.h.run("UPDATE events SET data='{}' WHERE task_id=? AND type='step.dispatch'",taskId);
  if(kind==='missing-dispatch')f.h.run("DELETE FROM events WHERE task_id=? AND type='step.dispatch'",taskId);
  if(kind==='wrong-ordinal'){const e=f.h.events.list({taskId,limit:1000}).find(e=>e.type==='step.dispatch');f.h.run('UPDATE events SET data=? WHERE id=?',JSON.stringify({...e.data,ordinal:2}),e.id);}
  if(kind==='unknown-effect')f.h.run('INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,?,?,?,?)',f.clock.now,'future.unknown-effect',f.agent.id,taskId,'{}');
  if(kind==='private-review')f.h.events.append('memory.private-review',{projectId:f.project.id,providerHash:'untrusted',departmentId:null,employmentVersion:1},{agentId:f.agent.id,taskId});
  if(kind==='git-commit')f.h.events.append('git.commit',{project:f.project.id,sha:'untrusted',files:1,by:'agent'},{agentId:f.agent.id,taskId});
  if(kind==='invalid-retry-at')f.h.run("UPDATE workflow_steps SET retry_at='bad' WHERE run_id=? AND step_id='work'",id);
  if(kind==='early-retry-at')f.h.run("UPDATE workflow_steps SET retry_at=retry_at-1 WHERE run_id=? AND step_id='work'",id);
  if(kind==='too-many-events')f.h.run("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<?) INSERT INTO events(at,type,agent_id,task_id,data) SELECT ?,'agent.state',?,?,? FROM n",MAX_EVENTS+1,f.clock.now,f.agent.id,taskId,JSON.stringify({state:'failed'}));
  if(kind==='run-scan-window')f.h.run("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<?) INSERT INTO events(at,type,data) SELECT ?,'project.created',? FROM n",MAX_RUN_SCAN,f.clock.now,JSON.stringify({name:'Other event'}));
  if(kind==='unknown-run-event')f.h.run('INSERT INTO events(at,type,data) VALUES(?,?,?)',f.clock.now,'workflow.future',JSON.stringify({runId:id}));
  if(kind==='malformed-run-scope'){const r=f.h.get('SELECT definition FROM workflow_runs WHERE id=?',id);f.h.run('UPDATE workflow_runs SET definition=? WHERE id=?',r.definition+' ',id);}
  f.clock.now+=RETRY_BASE_MS;f.restart();f.runner.start();await idle(f.runner);
  assert.equal(f.run(id).steps[0].error,BLOCK,kind);assert.notEqual(f.run(id).status,'running',kind);assert.equal(f.links(id).length,1,kind);assert.equal(f.requests.length,requests,kind);assert.equal(f.h.tasks().length,tasks,kind);
 }
});
test('real Stop All abandonment and Resume require each settled model to bind its latest reservation',async t=>{
 for(const tampered of [false,true,'lost-stop']){
  let calls=0;
  const f=fixture(t,{turn:read,chatOverride:async(config,req)=>{
   if(++calls===1)return new Promise((resolve,reject)=>req.signal.addEventListener('abort',()=>reject(Object.assign(Error('Stopped'),{aborted:true})),{once:true}));
   if(calls===3)throw Error('PRIVATE_PROVIDER_FAILURE');return providers.chat(config,req);
  }});
  f.runner.start();const id=f.h.automation.start(f.workflow.id).id;
  await wait(()=>calls===1,'first reservation reached transport');f.runner.stopAll();await idle(f.runner);
  const taskId=f.links(id)[0];assert.equal(f.h.task(taskId).status,'queued');f.runner.resume();await idle(f.runner);
  assert.equal(f.run(id).steps[0].status,'pending');assert.equal(calls,3);
  const events=f.h.events.list({taskId,limit:1000}),reservations=events.filter(e=>e.type==='step.dispatch'),model=events.find(e=>e.type==='step.model');assert.equal(reservations.length,3);assert.equal(model.data.attemptId,reservations[1].data.attemptId);
  if(tampered===true)f.h.run('UPDATE events SET data=? WHERE id=?',JSON.stringify({...model.data,attemptId:reservations[0].data.attemptId}),model.id);
  if(tampered==='lost-stop'){const stop=events.find(e=>e.type==='task.state'&&e.data.reason==='Stopped with Stop All.');assert.ok(stop);f.h.run('DELETE FROM events WHERE id=?',stop.id);}
  f.clock.now+=RETRY_BASE_MS;f.restart();f.runner.start();await idle(f.runner);
  assert.equal(f.run(id).status,tampered?'failed':'done');assert.equal(f.links(id).length,tampered?1:2);assert.equal(calls,tampered?3:5);
  if(tampered)assert.equal(f.run(id).steps[0].error,BLOCK);
 }
 const f=fixture(t),id=await f.start(),taskId=f.links(id)[0],requests=f.requests.length;assert.equal(f.run(id).steps[0].status,'pending');
 assert.ok(f.h.events.list({taskId,limit:1000}).some(e=>e.type==='agent.state'&&e.data.state==='working'));
 f.h.run("DELETE FROM events WHERE task_id=? AND type='step.dispatch'",taskId);f.clock.now+=RETRY_BASE_MS;f.restart();f.runner.start();await idle(f.runner);
 assert.equal(f.run(id).steps[0].error,BLOCK);assert.equal(f.requests.length,requests);assert.equal(f.links(id).length,1);
});
test('actual mounted Automation Plant displays retry policy and terminal withheld reason, Stop/Resume cannot replay approved write',async t=>{
 keepGlobals(t,'window','document');const root=tempDir('retry-safety-ui-');let now=T0,active={id:'retry-world',root,paused:false},update;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let requests=0;const hub=new HarnessHub({chat:async(config,req)=>{requests++;if(req.messages.some(m=>m.role==='assistant'))throw Error('PRIVATE_PROVIDER_FAILURE');return providers.chat(config,req);}});t.after(()=>hub.closeAll());const api=hub.actions(()=>active),h=hub.open(active.id,active.root,{paused:false}).harness;h.now=()=>now;h.events.now=()=>now;
 const p=h.createProject({name:'Retry project'}),a=h.createAgent({name:'Worker',profession:'Engineer',provider:scripted(write,{say:'completed'})}),w=h.automation.create({name:'Retry line',projectId:p.id,steps:[{id:'work',kind:'agent',agentId:a.id,goal:'Process fixture',retries:2}]});
 window.mall={call:async(name,...args)=>{if(name==='summary')return {worldId:active.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:active.paused};if(name==='pause'){active.paused=args[0];if(active.paused)hub.stopAll();else hub.resume(active.id);return true;}return api[name](...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?retry-safety');const panel=document.getElementById('panel'),btn=(text,scope=panel)=>[...scope.querySelectorAll('button')].find(b=>b.textContent===text),desk=()=>panel.querySelector('[data-open-workflow="'+w.id+'"]');
 await wait(()=>document.querySelector('#district-strip [data-district="enterprise"]')||document.querySelector('#district-strip [data-district="engineering"]')||document.querySelector('#district-strip [data-district]'),'map');
 const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>Automation Plant';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));
 const list=await wait(()=>panel.querySelector('[data-workflow="'+w.id+'"]'),'actual workflow');btn('Open',list).click();await wait(desk,'workflow detail');desk().querySelector('[data-step="work"]').click();await wait(()=>desk().textContent.includes('Automatic retries require verified prior failed attempts'),'retry policy');
 btn('Run now',desk()).click();const approval=await wait(()=>h.approvals()[0],'actual workflow write approval');h.decide(approval.id,'approved');await wait(()=>h.automation.runs({workflowId:w.id})[0]?.status==='failed','actual withheld retry');await update();await wait(()=>desk()?.textContent.includes(BLOCK),'visible static blocked reason');assert.doesNotMatch(BLOCK,/PRIVATE_/);const r=h.automation.runs({workflowId:w.id})[0],before=requests,links=h.all('SELECT task_id FROM workflow_tasks WHERE run_id=?',r.id).length;
 document.getElementById('stop').click();await wait(()=>active.paused===true&&document.getElementById('notice').textContent.includes('Dispatch stopped'),'stopped');now+=RETRY_BASE_MS*10;document.getElementById('stop').click();await wait(()=>active.paused===false&&document.getElementById('notice').textContent.includes('Dispatch resumed'),'resumed');await idle(hub.worlds.get(active.id).runner);assert.equal(requests,before);assert.equal(h.all('SELECT task_id FROM workflow_tasks WHERE run_id=?',r.id).length,links);assert.equal(h.automation.run(r.id).steps[0].error,BLOCK);
});
