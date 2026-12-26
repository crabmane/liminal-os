import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {Harness} from '../src/harness/index.js';
import {Runner} from '../src/harness/runner.js';
import {REFUSED,executionPolicy,review,change} from '../src/harness/agent-tool-policy.js';
import {SCHEMA,MIGRATIONS,openHarnessDb} from '../src/harness/db.js';
import {Multiverse} from '../src/core/multiverse.js';
import {exportBackup,restoreBackup} from '../src/core/backup.js';
import providers from '../src/harness/providers.js';
import plugins from '../src/harness/plugins.js';
const scripted=(...script)=>({kind:'scripted',script});
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const idle=async runner=>{for(let i=0;i<3;i++){await runner.idle();await new Promise(r=>setImmediate(r));}};
const selection=a=>({agentId:a.id,employmentVersion:a.employmentVersion});
const write={tool:{name:'write_file',arguments:{path:'effect.txt',content:'PRIVATE_EFFECT'}}};
const read={tool:{name:'read_file',arguments:{path:'source.txt'}}};
function fixture(t,{paused=true,confirm,chat}={}){
 const a={id:'policy-world',root:tempDir('agent-policy-a-'),paused},b={id:'other',root:tempDir('agent-policy-b-'),paused:true};let active=a;
 const requests=[],hub=new HarnessHub({confirmToolPolicyRestore:confirm,chat:async(c,r)=>{requests.push({kind:c.kind,tools:r.tools,messages:r.messages});return chat?chat(c,r):providers.chat(c,r);}});
 t.after(()=>hub.closeAll());const api=hub.actions(()=>active),w=hub.open(a.id,a.root,{paused}),h=w.harness,p=h.createProject({name:'Owner project'});
 fs.writeFileSync(path.join(p.workspace,'source.txt'),'OWNED SOURCE');
 const makeAgent=(name,...script)=>h.createAgent({name,profession:'Engineer',provider:scripted(...script)});
 const task=(agent,title='Actual assignment')=>h.createTask({agentId:agent.id,projectId:p.id,title,goal:'Fixture only'});
 const pause=()=>{hub.stopAll();a.paused=true;},resume=()=>{a.paused=false;hub.resume(a.id);};
 const get=agent=>api.harnessToolPolicyReview(a.id,selection(agent)),restrict=agent=>api.harnessToolPolicyRestrict(a.id,get(agent).ticket);
 return {a,b,hub,api,h,w,p,requests,makeAgent,task,pause,resume,get,restrict,active:()=>active,move:x=>{active=x;}};
}
test('actual restricted provider requests expose no tools; malicious read/write/remember/commit/check/plugin/delegate proposals never run',async t=>{
 const f=fixture(t),child=f.makeAgent('Child',{say:'not executed'});f.h.dev.saveCheck(null,{projectId:f.p.id,name:'owned-check',program:'node',args:['-e',"require('fs').writeFileSync('check-effect.txt','x')"],ask:false});
 const turns=[read,write,{tool:{name:'remember',arguments:{scope:'project',title:'Note',body:'PRIVATE_NOTE'}}},{tool:{name:'git_commit',arguments:{message:'No commit'}}},{tool:{name:'run_check',arguments:{name:'owned-check'}}},{tool:{name:'plugin__text-tally__tally',arguments:{input:'PRIVATE_PLUGIN_INPUT'}}},{tool:{name:'delegate',arguments:{agent:'Child',title:'Child task',goal:'Do not delegate'}}}];
 const tasks=[];for(const [i,turn] of turns.entries()){const a=f.makeAgent('Restricted '+i,turn,{say:'Never reached'});assert.equal(f.get(a).value.mode,'standard');const v=f.restrict(a);assert.equal(v.value.mode,'text-only');tasks.push(f.task(a));}
 const plain=f.makeAgent('Plain text',{say:'Actual plain answer'});f.restrict(plain);const plainTask=f.task(plain);
 const eventsBefore=f.h.get("SELECT COUNT(*) n FROM events WHERE type='plugin.run'").n;
 assert.equal(f.requests.length,0);f.resume();await idle(f.w.runner);
 for(const task of tasks){assert.equal(f.h.task(task.id).status,'failed');assert.equal(f.h.task(task.id).error,REFUSED);assert.equal(f.h.get('SELECT COUNT(*) n FROM tool_calls WHERE task_id=?',task.id).n,0);assert.ok(f.h.events.list({taskId:task.id,limit:1000}).some(e=>e.type==='agent.tool-refused'));assert.doesNotMatch(JSON.stringify(f.h.messages(task.id)),/PRIVATE_EFFECT|PRIVATE_NOTE|PRIVATE_PLUGIN_INPUT/);}
 assert.equal(f.h.task(plainTask.id).status,'done');assert.equal(f.h.task(plainTask.id).result,'Actual plain answer');assert.equal(f.requests.length,turns.length+1);assert.ok(f.requests.every(r=>r.tools.length===0));
 assert.equal(f.h.approvals().length,0);assert.equal(f.h.tasks({limit:100}).length,turns.length+1);assert.equal(f.h.dev.checkRuns({projectId:f.p.id}).length,0);assert.equal(f.h.get("SELECT COUNT(*) n FROM events WHERE type='plugin.run'").n,eventsBefore);
 assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);assert.equal(fs.existsSync(path.join(f.p.workspace,'check-effect.txt')),false);assert.doesNotMatch(JSON.stringify(f.h.memory.list({scope:'project',q:'PRIVATE_NOTE'})),/PRIVATE_NOTE/);
});
test('restriction while paused voids actual pending and approved writes; restore cannot revive old proposals, new work still asks',async t=>{
 let allow=false;const confirms=[];const f=fixture(t,{paused:false,confirm:async r=>{confirms.push(r);return allow;}});
 const a=f.makeAgent('Worker',write,{say:'Continued after blocked tool'}),one=f.task(a,'First'),two=f.task(a,'Second');
 await wait(()=>f.h.approvals().length===2,'two actual pending write approvals');f.pause();await idle(f.w.runner);
 const approvals=f.h.approvals();f.h.decide(approvals[0].id,'approved');const displayed=f.get(a);assert.equal(displayed.value.pending,1);assert.equal(displayed.value.approved,1);
 const before=f.requests.length,restricted=f.api.harnessToolPolicyRestrict(f.a.id,displayed.ticket);assert.equal(restricted.value.mode,'text-only');assert.equal(restricted.value.pending,0);assert.equal(restricted.value.approved,0);
 assert.ok(approvals.every(x=>f.h.approval(x.id).status==='void'));assert.throws(()=>f.h.decide(approvals[1].id,'approved'),/void/);assert.equal(f.h.task(one.id).status,'queued');assert.equal(f.h.task(two.id).status,'queued');assert.equal(f.requests.length,before);assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);
 let ticket=f.get(a).ticket;assert.equal((await f.api.harnessToolPolicyRestore(f.a.id,ticket)).status,'cancelled');assert.equal(executionPolicy(f.h,a.id).mode,'text-only');assert.throws(()=>f.api.harnessToolPolicyRestrict(f.a.id,ticket));
 allow=true;const restore=await f.api.harnessToolPolicyRestore(f.a.id,f.get(a).ticket);assert.equal(restore.value.mode,'standard');assert.notEqual(restore.value.revision,restricted.value.revision);assert.equal(confirms.length,2);assert.equal(f.requests.length,before);assert.ok(confirms.every(x=>x.mode==='text-only'));
 f.resume();await idle(f.w.runner);assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);assert.ok([one,two].every(x=>f.h.task(x.id).status==='done'));assert.equal(f.h.approvals().length,0);
 const newTask=f.task(a,'Fresh assignment');await idle(f.w.runner);const pending=f.h.approvals()[0];assert.equal(pending.taskId,newTask.id);assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);
 f.h.decide(pending.id,'approved');await idle(f.w.runner);assert.equal(fs.readFileSync(path.join(f.p.workspace,'effect.txt'),'utf8'),'PRIVATE_EFFECT');assert.equal(f.h.approval(pending.id).status,'used');assert.equal(f.h.task(newTask.id).status,'done');
});
test('actual reentrant restriction at provider working receipt prevents transport, Resume offers text-only',async t=>{
 const f=fixture(t,{paused:false}),a=f.makeAgent('Provider worker',write,{say:'Never run'});
 let changed=false,err;const off=f.h.events.on(e=>{if(!changed&&e.agentId===a.id&&e.type==='agent.state'&&e.data.state==='working'){changed=true;try{f.pause();f.restrict(a);}catch(e){err=e;}}});t.after(off);
 const task=f.task(a);await idle(f.w.runner);assert.equal(err,undefined);assert.ok(changed);assert.equal(f.requests.length,0);assert.equal(f.h.task(task.id).status,'queued');assert.equal(executionPolicy(f.h,a.id).mode,'text-only');
 f.resume();await idle(f.w.runner);assert.equal(f.requests.length,1);assert.deepEqual(f.requests[0].tools,[]);assert.equal(f.h.task(task.id).error,REFUSED);assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);
});
test('actual reentrant restriction at check running receipt stops spawn and invalidates policy proposal',async t=>{
 const f=fixture(t,{paused:false}),a=f.makeAgent('Check worker',{tool:{name:'run_check',arguments:{name:'owned-check'}}},{say:'Done'});
 f.h.dev.saveCheck(null,{projectId:f.p.id,name:'owned-check',program:'node',args:['-e',"require('fs').writeFileSync('effect-check.txt','x')"],ask:false});
 let changed=false,err;const off=f.h.events.on(e=>{if(!changed&&e.type==='check.run'&&e.data.status==='running'){changed=true;try{f.pause();f.restrict(a);}catch(e){err=e;}}});t.after(off);
 const task=f.task(a);await idle(f.w.runner);assert.equal(err,undefined);assert.equal(changed,true);assert.equal(executionPolicy(f.h,a.id).mode,'text-only');
 assert.equal(fs.existsSync(path.join(f.p.workspace,'effect-check.txt')),false);assert.equal(f.h.dev.checkRuns({projectId:f.p.id})[0].status,'cancelled');
 assert.equal(f.h.task(task.id).status,'queued');assert.equal(f.h.get('SELECT state FROM tool_calls WHERE task_id=?',task.id).state,'error');
});
test('actual reentrant restriction after durable write running marker cannot invoke filesystem write',async t=>{
 const f=fixture(t,{paused:false}),a=f.makeAgent('Write worker',write,{say:'Done'}),task=f.task(a);await wait(()=>f.h.approvals().length===1,'actual pending write');const approval=f.h.approvals()[0];
 let changed=false,err;const off=f.h.events.on(e=>{if(!changed&&e.taskId===task.id&&e.type==='agent.state'&&e.data.state==='tool'){changed=true;try{
  // A separate read-only SQLite handle sees the running marker after the
  // transaction commits and before any workspace write can be invoked.
  const db=new DatabaseSync(path.join(f.h.folder,'harness.db'),{readOnly:true});
  try{assert.equal(db.prepare('SELECT state FROM tool_calls WHERE task_id=?').get(task.id).state,'running');}finally{db.close();}
  f.pause();f.restrict(a);
 }catch(e){err=e;}}});t.after(off);
 f.h.decide(approval.id,'approved');await idle(f.w.runner);assert.equal(err,undefined);assert.ok(changed);assert.equal(f.h.approval(approval.id).status,'void');assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);assert.equal(f.h.get('SELECT state FROM tool_calls WHERE task_id=?',task.id).state,'error');
});
test('actual approved plugin loses authorization at reentrant tool-state receipt before file read or host spawn',async t=>{
 const f=fixture(t,{paused:false}),pkg=f.h.plugins.catalogPackage('text-tally');f.h.plugins.install(pkg,{digest:plugins.digestOf(pkg),source:'catalog'});f.h.plugins.enable('text-tally',true);
 const a=f.makeAgent('Plugin worker',{tool:{name:'plugin__text-tally__tally',arguments:{path:'source.txt'}}},{say:'Done'}),task=f.task(a);
 await wait(()=>f.h.approvals().length===1,'actual pending plugin approval');const approval=f.h.approvals()[0];
 let changed=false,err;const off=f.h.events.on(e=>{if(!changed&&e.taskId===task.id&&e.type==='agent.state'&&e.data.state==='tool'){changed=true;try{f.pause();f.restrict(a);}catch(e){err=e;}}});t.after(off);
 let invoked=0;const original=f.h.plugins.runForAgent;f.h.plugins.runForAgent=function(...args){invoked++;return original.apply(this,args);};
 f.h.decide(approval.id,'approved');await idle(f.w.runner);assert.equal(err,undefined);assert.ok(changed);assert.equal(invoked,0);assert.equal(f.h.approval(approval.id).status,'void');
 assert.equal(f.h.get("SELECT COUNT(*) n FROM events WHERE type='plugin.run' AND task_id=?",task.id).n,0);assert.equal(f.h.get('SELECT state FROM tool_calls WHERE task_id=?',task.id).state,'error');assert.equal(executionPolicy(f.h,a.id).mode,'text-only');
});
test('restricting pending task A preserves actual working state for another held task B ignoring Stop abort',async t=>{
 let release,calls=0;
 const f=fixture(t,{paused:false,chat:async(c,r)=>{
  if(++calls===2)return new Promise(resolve=>release=()=>resolve({text:'Late text',model:'script',toolCalls:[],usage:{input:0,output:0,estimated:false}}));
  return providers.chat(c,r);
 }});
 const a=f.makeAgent('Two assignments',write,{say:'Returned'}),first=f.task(a,'Task A');
 await wait(()=>f.h.approvals().some(x=>x.taskId===first.id),'task A pending approval');
 const second=f.task(a,'Task B');await wait(()=>release,'task B transport held');
 assert.equal(f.h.task(second.id).status,'running');assert.equal(f.h.agent(a.id).state,'working');
 f.pause();const restricted=f.restrict(a);assert.equal(restricted.value.mode,'text-only');
 assert.equal(f.h.task(first.id).status,'queued');assert.equal(f.h.task(second.id).status,'running');assert.equal(f.h.agent(a.id).state,'working');assert.equal(f.h.approvals().length,0);
 release();await idle(f.w.runner);assert.equal(f.h.task(second.id).status,'queued');assert.equal(f.h.agent(a.id).state,'idle');assert.equal(f.requests.length,2);assert.equal(fs.existsSync(path.join(f.p.workspace,'effect.txt')),false);
});
test('native review scope, paused prerequisite, stale employment and held restore across Stop/Resume/world ABA deny without changing mode',async t=>{
 let release,entered=0;const f=fixture(t,{paused:false,confirm:()=>{entered++;return new Promise(r=>release=r);}}),a=f.makeAgent('Worker',{say:'No model'});
 assert.equal(f.get(a).ticket,null);f.pause();const r=f.get(a),alias=path.join(f.h.folder,'policy-alias');let reads=0,original=f.h.get;f.h.get=function(...args){reads++;return original.apply(this,args);};
 try{
  f.hub.worlds.set('aliased',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.get(a),/retained read scope/);}finally{f.hub.worlds.delete('aliased');}
  try{fs.linkSync(path.join(f.h.folder,'harness.db'),alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
  if(fs.existsSync(alias)){assert.throws(()=>f.get(a),/retained read scope/);fs.unlinkSync(alias);}assert.equal(reads,0);
 }finally{f.h.get=original;}
 f.move(f.b);assert.throws(()=>f.api.harnessToolPolicyReview(f.b.id,selection(a)));assert.equal(f.hub.worlds.has(f.b.id),false);assert.throws(()=>f.api.harnessToolPolicyRestrict(f.a.id,r.ticket));f.move(f.a);
 const other=f.makeAgent('Another',{say:'No run'}),mutable=f.get(a),otherView=f.get(other);Object.assign(mutable.value,otherView.value);const restricted=f.api.harnessToolPolicyRestrict(f.a.id,mutable.ticket);assert.equal(restricted.value.agentId,a.id);assert.equal(restricted.value.mode,'text-only');assert.equal(executionPolicy(f.h,other.id).mode,'standard');
 const old=f.get(a);const pending=f.api.harnessToolPolicyRestore(f.a.id,old.ticket);await wait(()=>release,'native restore held');
 f.resume();f.pause();release(true);await assert.rejects(pending,/changed|Stop dispatch/);assert.equal(executionPolicy(f.h,a.id).mode,'text-only');assert.equal(entered,1);
 const hold=f.api.harnessToolPolicyRestore(f.a.id,f.get(a).ticket);await wait(()=>entered===2,'second native restore');f.move(f.b);f.hub.clearAdvisory();f.move(f.a);release(true);await assert.rejects(hold,/changed/);assert.equal(executionPolicy(f.h,a.id).mode,'text-only');
 assert.throws(()=>f.api.harnessToolPolicyReview(f.a.id,{...selection(a),employmentVersion:a.employmentVersion+1}));assert.throws(()=>f.api.harnessToolPolicyReview(f.a.id,{...selection(a),root:'/outside'}));assert.equal(f.requests.length,0);
});
test('schema10 read opens schema11 baseline and actual restricted backup/reopen still blocks tools without rearming tasks',async t=>{
 assert.equal(SCHEMA,11);const root=tempDir('tool-policy-backup-'),worlds=new Multiverse(path.join(root,'worlds')),folder=path.join(worlds.active.root,'harness');fs.mkdirSync(folder,{recursive:true});
 const file=path.join(folder,'harness.db'),old=openHarnessDb(file,{migrations:MIGRATIONS.slice(0,10)});old.close();
 const h=new Harness(folder);t.after(()=>{h.close();worlds.close();});assert.equal(h.schema,11);
 const agent=h.createAgent({name:'Archived agent',profession:'Engineer',provider:scripted(write)}),p=h.createProject({name:'Archive'}),task=h.createTask({projectId:p.id,agentId:agent.id,title:'Dormant',goal:'Do not run'});assert.equal(executionPolicy(h,agent.id).mode,'standard');
 const changed=change(h,review(h,selection(agent)),'text-only');assert.equal(changed.mode,'text-only');
 assert.throws(()=>openHarnessDb(file,{migrations:MIGRATIONS.slice(0,10)}),/newer/);
 const b=exportBackup(worlds.active,root),backup=path.join(b.folder,'harness','harness.db'),bytes=fs.readFileSync(backup),restored=new Harness(path.join(restoreBackup(b.folder,path.join(root,'restored')),'harness'));
 try{
  assert.deepEqual(executionPolicy(restored,agent.id),executionPolicy(h,agent.id));assert.equal(restored.task(task.id).status,'cancelled');assert.equal(restored.approvals().length,0);
  let requests=0;const runner=new Runner(restored,{chat:async(c,r)=>{requests++;assert.deepEqual(r.tools,[]);return providers.chat(c,r);}});
  try{const fresh=restored.createTask({agentId:agent.id,projectId:p.id,title:'Explicit restored fixture',goal:'Restricted test'});runner.start();await idle(runner);assert.equal(requests,1);assert.equal(restored.task(fresh.id).error,REFUSED);assert.equal(restored.task(task.id).status,'cancelled');assert.equal(restored.approvals().length,0);}finally{runner.close();}
 }finally{restored.close();}
 assert.deepEqual(fs.readFileSync(backup),bytes);assert.equal(h.task(task.id).status,'queued');assert.equal(executionPolicy(h,agent.id).mode,'text-only');
});
test('interrupted write with durable running marker but still-unused approved ticket is voided on recovery, never replayed',async t=>{
 const root=tempDir('policy-interrupted-write-');let h=new Harness(root),runner=new Runner(h);t.after(()=>{if(h.db.isOpen){runner.close();h.close();}});
 const p=h.createProject({name:'Recovery project'}),a=h.createAgent({name:'Recovery employee',profession:'Engineer',provider:scripted(write,{say:'Recovered'})}),task=h.createTask({agentId:a.id,projectId:p.id,title:'Actual request',goal:'Write once'});
 runner.start();await idle(runner);const approval=h.approvals()[0];assert.ok(approval);runner.stopAll();h.decide(approval.id,'approved');
 // The exact pre-invocation durable marker is present, but the process
 // died before final approval consumption. No task replay is warranted.
 h.events.transaction(()=>{h.callState(approval.callId,'running');h.setStatus(task.id,'running');});runner.close();h.close();
 h=new Harness(root);assert.equal(h.approval(approval.id).status,'void');assert.equal(h.toolCall(approval.callId).state,'error');assert.equal(fs.existsSync(path.join(p.workspace,'effect.txt')),false);
 runner=new Runner(h);runner.start();await idle(runner);assert.equal(h.task(task.id).status,'done');assert.equal(h.approval(approval.id).status,'void');assert.equal(fs.existsSync(path.join(p.workspace,'effect.txt')),false);assert.equal(h.approvals().length,0);
});
test('actual main-owned restore dialog Cancel-default and exact owner world, IPC sender/scope checks',async t=>{
 const f=fixture(t),a=f.makeAgent('Worker',{say:'No run'});f.restrict(a);const review=f.get(a).value;
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf('confirmToolPolicyRestore:async review=>{'),end=main.indexOf('  confirmWebsiteExport:',start);
 assert.ok(start>=0&&end>start);let choice=0,dialogArgs,release;const win={isDestroyed:()=>false},worlds={activeId:f.a.id},sandbox={win,worlds,mall:()=>({isPaused:()=>true}),dialog:{showMessageBox:async(owner,args)=>{assert.equal(owner,win);dialogArgs=args;if(choice==='held')return new Promise(r=>release=r);return {response:choice};}}};
 const fn=vm.runInNewContext('('+main.slice(start,end).trim().replace(/^confirmToolPolicyRestore:/,'').replace(/,$/,'')+')',sandbox);
 assert.equal(await fn({worldId:f.a.id,...review}),false);assert.equal(dialogArgs.defaultId,0);assert.equal(dialogArgs.cancelId,0);assert.deepEqual(Array.from(dialogArgs.buttons),['Cancel','Restore existing tool policy']);assert.match(dialogArgs.detail,new RegExp(review.revision));
 choice=1;assert.equal(await fn({worldId:f.a.id,...review}),true);choice='held';const pending=fn({worldId:f.a.id,...review});await wait(()=>release,'native pending');worlds.activeId=f.b.id;release({response:1});assert.equal(await pending,false);worlds.activeId=f.a.id;
 const i=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),j=main.indexOf('\n  });',i),owner={webContents:{mainFrame:{}}},event={sender:owner.webContents,senderFrame:owner.webContents.mainFrame};let handler,bridge;
 vm.runInNewContext(main.slice(i,j+6),{api:f.api,win:owner,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.equal((await bridge.scopedCall(f.a.id,'harnessToolPolicyReview',f.a.id,selection(a))).value.mode,'text-only');await assert.rejects(bridge.call('harnessToolPolicyReview',f.a.id,selection(a)),/active world changed/);assert.equal((await handler({sender:owner.webContents,senderFrame:{}},'harnessToolPolicyReview',[f.a.id,selection(a)],f.a.id)).error,'Invalid sender.');
});
test('actual mounted HR explicit policy review, restrict and native restore; same-route and held Stop/Resume stale controls refuse',async t=>{
 keepGlobals(t,'window','document');let confirmCount=0,approve=false;const f=fixture(t,{confirm:async()=>{confirmCount++;return approve;}}),a=f.makeAgent('Worker',{say:'Do not run'});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let holdState=false,stateRelease,holdPause=false,pauseRelease;const calls=[];
 async function call(name,...args){calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='pause'){const action=()=>{if(args[0])f.pause();else f.resume();return true;};if(holdPause)return new Promise(r=>pauseRelease=()=>r(action()));return action();}
  const v=f.api[name](...args);if(name==='harnessState'&&holdState)return new Promise(r=>stateRelease=()=>r(v));return v;}
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?employee-tool-policy');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[data-tool-policy-agent="'+a.id+'"]'),btn=(s,scope=section())=>[...scope.querySelectorAll('button')].find(b=>b.textContent===s);
 const openHR=()=>{document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>HR Department';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));};
 await wait(()=>document.getElementById('finder-open'),'finder');openHR();await wait(section,'HR policy card');assert.equal(calls.filter(x=>x==='harnessToolPolicyReview').length,0);
 btn('Review employee tool policy').click();await wait(()=>btn('Apply text-only tool restriction'),'restriction await');btn('Apply text-only tool restriction').click();await wait(()=>executionPolicy(f.h,a.id).mode==='text-only'&&section().textContent.includes('changed'),'restriction saved');
 btn('Review employee tool policy').click();await wait(()=>btn('Restore existing tool rules (native review)'),'restore exact');btn('Restore existing tool rules (native review)').click();await wait(()=>section().textContent.includes('cancelled'),'cancelled');assert.equal(executionPolicy(f.h,a.id).mode,'text-only');approve=true;
 btn('Review employee tool policy').click();await wait(()=>btn('Restore existing tool rules (native review)'),'restore reviewed');btn('Restore existing tool rules (native review)').click();await wait(()=>executionPolicy(f.h,a.id).mode==='standard'&&section().textContent.includes('changed'),'restore saved');assert.equal(confirmCount,2);
 const old=btn('Review employee tool policy');holdState=true;stateRelease=null;openHR();await wait(()=>stateRelease,'same-route held native state');const n=calls.length;old.click();assert.equal(calls.length,n);stateRelease();holdState=false;await wait(()=>section()&&btn('Review employee tool policy')!==old&&!btn('Review employee tool policy').disabled,'new mounted review');
 for(let i=0;i<2;i++){holdPause=true;pauseRelease=null;const button=btn('Review employee tool policy');document.getElementById('stop').click();await wait(()=>pauseRelease,'held native pause');const before=calls.length;button.click();assert.equal(calls.length,before);pauseRelease();holdPause=false;await wait(()=>document.getElementById('notice').textContent.includes(i===0?'Dispatch resumed':'Dispatch stopped'),'native acknowledged');openHR();await wait(()=>section()&&btn('Review employee tool policy')&&!btn('Review employee tool policy').disabled,'new HR view');}
 assert.equal(f.h.tasks().length,0);assert.equal(f.requests.length,0);
});
