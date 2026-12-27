import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {FORMAT} from '../src/harness/task-triage-link.js';
import {captureReadScope} from '../src/harness/read-scope.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
 const a={id:'triage-link-A',root:tempDir('triage-link-A-'),paused:true},b={id:'triage-link-B',root:tempDir('triage-link-B-'),paused:true};let world=a,clock=Date.parse('2026-12-25T00:00:00Z');
 const hub=new HarnessHub({chat:()=>assert.fail('No provider')});t.after(()=>hub.closeAll());const api=hub.actions(()=>world),open=()=>hub.open(world.id,world.root,{paused:true}).harness,h=open();h.now=()=>++clock;
 const project=h.createProject({name:'Local engineering'}),otherProject=h.createProject({name:'Other local project'}),agent=h.createAgent({name:'Local employee',profession:'Engineer',provider:{kind:'scripted',script:[{say:'PRIVATE_MODEL_RESULT'}]}});
 const make=(title,priority='normal',p=project)=>h.createTask({agentId:agent.id,projectId:p.id,title,goal:'PRIVATE_GOAL',priority});
 const old=make('Older task to review','high');h.setStatus(old.id,'waiting','PRIVATE_WAIT_REASON');h.setStatus(old.id,'queued','PRIVATE_QUEUED_REASON');
 const waiting=make('Other waiting task');h.setStatus(waiting.id,'waiting','PRIVATE_OTHER_REASON');const failed=make('Failed task to review','normal',otherProject);h.finish(failed.id,'failed',{error:'PRIVATE_PROVIDER_ERROR',result:'PRIVATE_TASK_RESULT'});
 const recent=make('New queued task','low');for(let i=0;i<55;i++){const x=make('Recent completed '+i);h.cancelTask(x.id);}
 const read=(filter='queued')=>api.harnessTaskTriage(world.id,filter),link=(page,taskId=old.id,more={})=>api.harnessTaskTriageRetrospective(page.worldId,page.filter,{ticket:page.linkTicket,taskId,...more});
 return {a,b,hub,api,h,open,project,otherProject,agent,old,waiting,failed,recent,make,read,link,world:()=>world,move:v=>{hub.clearAdvisory();world=v;}};
}
test('actual older retained task exact scoped link uses real Archive event projection without writes, raw data or current runtime start',t=>{
 const f=fixture(t),h=f.h;assert.equal(h.state().tasks.some(t=>t.id===f.old.id),false);const n=h.get('SELECT total_changes() n').n;
 const p=f.read(),r=f.link(p);assert.equal(r.format,FORMAT);assert.deepEqual(r.task,p.rows.find(x=>x.id===f.old.id));assert.deepEqual(r.events.map(x=>x.label),['Task created (scripted, not AI)','Recorded task state: waiting','Recorded task state: queued']);assert.equal(r.invalid,0);assert.equal(r.unrecognized,0);assert.equal(r.capped,false);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|projectId|employeeId|linkTicket|goal|result|error/);assert.throws(()=>f.link(p),/expired/);
 const stopped=f.link(f.read('failed'),f.failed.id);assert.equal(stopped.filter,'failed');assert(stopped.events.some(e=>e.label==='Recorded task state: failed'));assert.doesNotMatch(JSON.stringify(stopped),/PRIVATE_/);assert.equal(h.get('SELECT total_changes() n').n,n);assert.equal(f.hub.worlds.get(f.a.id).runner.paused,true);
 // Exact task records persist and a freshly reread link works after reopen.
 const oldPage=f.read();f.hub.close(f.a.id);assert.throws(()=>f.link(oldPage));assert.equal(f.read().reason,'not-open');assert.equal(f.hub.worlds.has(f.a.id),false);f.open();assert.deepEqual(f.link(f.read()).events,r.events);
 const held=f.read();f.move(f.b);assert.throws(()=>f.link(held));assert.equal(f.read().reason,'not-open');assert.equal(f.hub.worlds.has(f.b.id),false);f.move(f.a);assert.throws(()=>f.link(held));
});

test('exact one-use visible row, status/page and hidden identity changes, bounded canonical events and hostile input refused',t=>{
 const f=fixture(t),h=f.h;
 let p=f.read();assert.throws(()=>f.link(p,f.waiting.id));assert.throws(()=>f.link(p));
 for(const invalid of [{taskId:randomUUID()},{taskId:'../all'},{extra:'http://invalid'}, {ticket:'wrong'}]){const page=f.read();assert.throws(()=>f.link(page,f.old.id,invalid));}
 p=f.read();assert.throws(()=>f.api.harnessTaskTriageRetrospective(p.worldId,p.filter,new Proxy({},{ownKeys(){assert.fail('proxy trap');}})));assert.throws(()=>f.api.harnessTaskTriageRetrospective(p.worldId,p.filter,Object.defineProperty({ticket:p.linkTicket,taskId:f.old.id},'taskId',{get(){assert.fail('getter');}})));
 p=f.read();f.read('waiting');assert.throws(()=>f.link(p));p=f.read();assert.throws(()=>f.api.harnessTaskTriageRetrospective(p.worldId,'failed',{ticket:p.linkTicket,taskId:f.old.id}));assert.throws(()=>f.link(p));
 p=f.read();h.setStatus(f.old.id,'waiting','PRIVATE');assert.throws(()=>f.link(p));h.setStatus(f.old.id,'queued');
 // Same display name cannot stand in for changed underlying employee/project identity.
 p=f.read();h.run('UPDATE tasks SET project_id=? WHERE id=?',f.otherProject.id,f.old.id);assert.throws(()=>f.link(p));h.run('UPDATE tasks SET project_id=? WHERE id=?',f.project.id,f.old.id);
 const secondAgent=h.createAgent({name:'Different employee',profession:'Engineer',provider:{kind:'scripted',script:[{say:'local fixture'}]}});h.run('UPDATE agents SET name=? WHERE id=?',f.agent.name,secondAgent.id);p=f.read();h.run('UPDATE tasks SET agent_id=? WHERE id=?',secondAgent.id,f.old.id);assert.throws(()=>f.link(p));h.run('UPDATE tasks SET agent_id=? WHERE id=?',f.agent.id,f.old.id);
 p=f.read();h.run('UPDATE tasks SET priority=0 WHERE id=?',f.old.id);assert.throws(()=>f.link(p));h.run('UPDATE tasks SET priority=2 WHERE id=?',f.old.id);
 for(let i=0;i<25;i++)f.make('Additional high queued '+i,'high');p=f.read();assert.equal(p.rows.length,24);assert(!p.rows.some(x=>x.id===f.recent.id));assert.throws(()=>f.link(p,f.recent.id));
 p=f.read();f.move(f.b);f.move(f.a);assert.throws(()=>f.link(p));p=f.read();f.hub.clearTaskTriageLink();assert.throws(()=>f.link(p));p=f.read();f.hub.stopAll();assert.throws(()=>f.link(p));
 const real=process.hrtime.bigint;let clock=real();process.hrtime.bigint=()=>clock;try{p=f.read();clock+=60000000000n;assert.throws(()=>f.link(p));p=f.read();clock-=1n;assert.throws(()=>f.link(p));}finally{process.hrtime.bigint=real;}
 // Canonical event projector refuses malformed payloads; never echoes raw data.
 const now=h.now();const inject=(data,type='task.state',at=now)=>h.run('INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,?,?,?,?)',at,type,f.agent.id,f.old.id,data);
 inject('{"status":"queued","status":"failed","reason":"PRIVATE_DUP"}');inject(Buffer.alloc(32769,65));inject('{"status":"queued","reason":"PRIVATE_EVENT"}', 'unknown.event');
 h.run("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?, 'task.state', ?, ?, CAST(X'ff' AS TEXT))",now,f.agent.id,f.old.id);
 const report=f.link(f.read());assert.equal(report.invalid,3);assert.equal(report.unrecognized,1);assert.doesNotMatch(JSON.stringify(report),/PRIVATE_/);
 inject('{"status":"queued"}','task.state','bad-time');assert.throws(()=>f.link(f.read()),/unavailable/);h.run("DELETE FROM events WHERE task_id=? AND at='bad-time'",f.old.id);
 for(let i=0;i<110;i++)h.events.append('task.state',{status:'queued'},{agentId:f.agent.id,taskId:f.old.id});const capped=f.link(f.read());assert.equal(capped.capped,true);assert.equal(capped.events.length+capped.invalid+capped.unrecognized,100);
});

test('actual Station triage per-row deep link opens exact read-only Curtain Archive destination, stale/forged/operation/world guards and native scope',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=null,release,forge=null,update,pauseHold=false,pauseRelease;const calls=[];
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.world().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.world().paused};if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};if(name==='pause'){f.world().paused=args[0];f.hub.clearAdvisory();if(pauseHold)return new Promise(resolve=>pauseRelease=()=>resolve(true));return true;}if(!f.api[name])throw Error('Unavailable');const r=f.api[name](...args);if(name==='harnessTaskTriageRetrospective'&&forge)return forge(r);if(name===hold)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?task-triage-deep-link');const panel=document.getElementById('panel'),triage=()=>panel.querySelector('[aria-label="Task triage inbox"]'),target=()=>panel.querySelector('[aria-label="Linked task retrospective"]'),btn=(s,where=panel)=>[...where.querySelectorAll('button')].find(b=>b.textContent===s);
 async function launch(){document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="taskTriage"]'),'desktop triage')).click();return until(triage,'triage');}
 const choose=(s,v)=>{const el=s.querySelector('select');for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===v).selected=true;el.dispatchEvent(new window.Event('change'));};
 let view=await launch();async function read(){btn('Read retained tasks',view).click();await until(()=>view.querySelector('[data-task-triage-record="'+f.old.id+'"]'),'old row');}const oldLink=()=>btn('Open exact task in Curtain Archive',view.querySelector('[data-task-triage-record="'+f.old.id+'"]'));
 assert.equal(calls.filter(x=>x==='harnessTaskTriageRetrospective').length,0);const writes=f.h.get('SELECT total_changes() n').n;await read();let prior=view,retained=oldLink();retained.click();const dest=await until(target,'exact Archive destination');assert.equal(dest.dataset.linkedTask,f.old.id);assert.match(dest.textContent,/Older task to review.*Recorded task state: waiting/);assert.doesNotMatch(dest.textContent,/Other waiting task|PRIVATE_/);assert.equal(panel.querySelector('[aria-label="Curtain Archive"]')!==null,true);assert.ok(btn('Choose recorded task'));assert.equal(calls.includes('harnessRetrospectiveList'),false);assert.equal(calls.includes('harnessTask'),false);assert.equal(f.h.get('SELECT total_changes() n').n,writes);
 const oldArchiveBack=btn('Return to Task triage inbox',dest);oldArchiveBack.click();view=await until(triage,'return inbox');assert.equal(prior.isConnected,false);assert.equal(target(),null);const n=calls.filter(x=>x==='harnessTaskTriageRetrospective').length;retained.click();assert.equal(calls.filter(x=>x==='harnessTaskTriageRetrospective').length,n);assert.match(view.textContent,/Not read yet/);oldArchiveBack.click();assert.equal(triage(),view);assert.equal(target(),null);
 // Forged response cannot substitute a different task or arbitrary event text.
 for(const fake of [r=>({...r,task:{...r.task,id:f.recent.id}}),r=>({...r,events:r.events.map(e=>({...e,label:'PRIVATE_FORGED'}))}),r=>({...r,route:'external'})]){await read();forge=fake;oldLink().click();await until(()=>view.textContent.includes('Task link unavailable'),'forged link');assert.equal(target(),null);assert.doesNotMatch(view.textContent,/PRIVATE_FORGED/);}forge=null;
 await read();f.h.run('UPDATE tasks SET priority=0 WHERE id=?',f.old.id);oldLink().click();await until(()=>view.textContent.includes('Task link unavailable'),'stale priority');assert.equal(target(),null);f.h.run('UPDATE tasks SET priority=2 WHERE id=?',f.old.id);
 await read();hold='harnessTaskTriageRetrospective';release=null;oldLink().click();await until(()=>release,'held filter');choose(view,'waiting');choose(view,'queued');release();await new Promise(r=>setTimeout(r,20));assert.equal(target(),null);hold=null;
 // Finder >TRI reopens the same route; old retained control and held link cannot navigate.
 const dialog=document.getElementById('finder-dialog'),input=document.getElementById('finder-query');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};const reopen=()=>{document.getElementById('finder-open').click();input.value='>TRI';input.dispatchEvent(new window.Event('input'));input.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));};
 await read();prior=view;retained=oldLink();hold='harnessTaskTriageRetrospective';release=null;retained.click();await until(()=>release,'held before Finder');reopen();view=await until(()=>{const v=triage();return v&&v!==prior&&v;},'reopened triage');release();await new Promise(r=>setTimeout(r,20));assert.equal(target(),null);assert.equal(prior.isConnected,false);const before=calls.filter(x=>x==='harnessTaskTriageRetrospective').length;retained.click();assert.equal(calls.filter(x=>x==='harnessTaskTriageRetrospective').length,before);hold=null;
 // Resume or Stop invalidates even before the awaited summary or pause response.
 await read();hold='harnessTaskTriageRetrospective';release=null;oldLink().click();await until(()=>release,'held before resume');pauseHold=true;pauseRelease=null;document.getElementById('stop').click();await until(()=>pauseRelease,'held resume');release();await new Promise(r=>setTimeout(r,20));assert.equal(target(),null);pauseHold=false;pauseRelease();hold=null;await new Promise(r=>setTimeout(r,50));view=await launch();
 // Now unpaused: Stop All invalidates in-flight route before its response.
 await read();hold='harnessTaskTriageRetrospective';release=null;oldLink().click();await until(()=>release,'held before Stop');pauseHold=true;pauseRelease=null;document.getElementById('stop').click();await until(()=>pauseRelease,'held Stop');release();await new Promise(r=>setTimeout(r,20));assert.equal(target(),null);pauseHold=false;pauseRelease();hold=null;await new Promise(r=>setTimeout(r,50));view=await launch();
 // Leaving a linked Archive for its ordinary route cannot resurrect the
 // transferred snapshot or let a retained old Back control steer the app.
 await read();oldLink().click();const linked=await until(target,'second linked destination'),staleBack=btn('Return to Task triage inbox',linked);document.querySelector('#district-strip [data-district="nexus"]').click();btn('Curtain Archive').click();await until(()=>panel.querySelector('[aria-label="Curtain Archive"]'),'ordinary Archive');assert.equal(target(),null);staleBack.click();assert.equal(triage(),null);assert.equal(target(),null);view=await launch();
 await read();hold='harnessTaskTriageRetrospective';release=null;oldLink().click();await until(()=>release,'held world link');f.move(f.b);await update();release();await new Promise(r=>setTimeout(r,20));assert.equal(target(),null);assert.equal(view.isConnected,false);f.move(f.a);hold=null;
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await assert.rejects(bridge.call('harnessTaskTriage',f.a.id,'queued'),/active world changed/);const p=await bridge.scopedCall(f.a.id,'harnessTaskTriage',f.a.id,'queued'),args=[f.a.id,'queued',{ticket:p.linkTicket,taskId:f.old.id}];await assert.rejects(bridge.call('harnessTaskTriageRetrospective',...args),/active world changed/);await assert.rejects(bridge.scopedCall('foreign','harnessTaskTriageRetrospective',...args));await assert.rejects(bridge.scopedCall(f.a.id,'harnessTaskTriageRetrospective',...args,1));assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessTaskTriageRetrospective',args,f.a.id)).error,'Invalid sender.');assert.equal((await bridge.scopedCall(f.a.id,'harnessTaskTriageRetrospective',...args)).task.id,f.old.id);await assert.rejects(bridge.scopedCall(f.a.id,'harnessTaskTriageRetrospective',...args));
 assert(calls.every(n=>!['harnessTaskCreate','harnessCancel','harnessPriority','harnessDecide','harnessWorkflowRun','harnessTask','runModel'].includes(n)));
});

test('actual Hub scoped triage and link reject injected initial ID/root drift and simultaneous physical aliases before task SQL',t=>{
 const rootA=fs.realpathSync(tempDir('triage-scope-A-')),rootB=fs.realpathSync(tempDir('triage-scope-B-')),a={id:'scope-A',root:rootA,paused:true},b={id:'scope-B',root:rootB,paused:true};
 let sequence=[],current=a;const hub=new HarnessHub();t.after(()=>hub.closeAll());const api=hub.actions(()=>sequence.length?sequence.shift():current);
 const ha=hub.open(a.id,a.root,{paused:true}).harness,hb=hub.open(b.id,b.root,{paused:true}).harness;
 function seed(h,title){const p=h.createProject({name:title}),employee=h.createAgent({name:'Employee',profession:'Engineer',provider:{kind:'scripted',script:[{say:'fixture'}]}});return h.createTask({agentId:employee.id,projectId:p.id,title,goal:'Private goal'});}
 const task=seed(ha,'A_ONLY');seed(hb,'B_ONLY');
 function watch(h){let n=0;for(const method of ['get','all']){const original=h[method];h[method]=function(...args){n++;return original.apply(this,args);};}return ()=>n;}
 const readsA=watch(ha),readsB=watch(hb),list=id=>api.harnessTaskTriage(id,'queued'),resolve=page=>api.harnessTaskTriageRetrospective(page.worldId,'queued',{ticket:page.linkTicket,taskId:task.id});
 for(const drift of [b,{...a,root:rootB},{...b,root:rootA}]){
  const n=readsA()+readsB();sequence=[a,drift];assert.throws(()=>list(a.id));assert.equal(readsA()+readsB(),n);
  sequence=[];const page=list(a.id),m=readsA()+readsB();sequence=[a,drift];assert.throws(()=>resolve(page));assert.equal(readsA()+readsB(),m);
 }
 sequence=[a,a,b];const bn=readsB();assert.throws(()=>list(a.id));assert.equal(readsB(),bn);sequence=[];
 for(const aliasRoot of [rootA,rootA+'/.',pathForSymlink(rootA)]){
  const page=list(a.id),alias={id:'scope-alias',root:aliasRoot,paused:true},other=hub.open(alias.id,alias.root,{paused:true}).harness;assert.notEqual(other,ha);assert.equal(other.folder,ha.folder);const aliasReads=watch(other),n=readsA()+readsB()+aliasReads();
  assert.throws(()=>resolve(page));assert.throws(()=>list(a.id));current=alias;
  // A symlink lexical root may fail as not-open, but must never reveal A.
  try{const p=list(alias.id);assert.equal(p.reason,'not-open');assert.deepEqual(p.rows,[]);}catch(e){assert.match(e.message,/scope|changed|unavailable/);}
  assert.equal(readsA()+readsB()+aliasReads(),n);hub.close(alias.id);current=a;assert.equal(list(a.id).rows[0].id,task.id);
 }
 const hardlink=tempDir('triage-scope-hardlink-')+'/db',page=list(a.id),before=readsA()+readsB();fs.linkSync(ha.folder+'/harness.db',hardlink);try{assert.throws(()=>resolve(page));assert.throws(()=>list(a.id));assert.equal(readsA()+readsB(),before);}finally{fs.unlinkSync(hardlink);}assert.equal(list(a.id).rows[0].id,task.id);
 function pathForSymlink(target){const parent=tempDir('triage-scope-symlink-'),link=parent+'/alias';fs.symlinkSync(target,link,process.platform==='win32'?'junction':'dir');return link;}
});

test('malformed filesystem metadata fails scoped capture and post-query read without exposing rows',t=>{
 const f=fixture(t),h=f.h,original=fs.lstatSync,read=(...args)=>original(...args);let n=0;
 for(const filename of [h.folder,h.folder+'/harness.db'])for(const mutation of [{dev:undefined},{ino:undefined},{dev:0},{ino:'1'},{dev:-1n},{ino:-1n},{ino:0n}]){
  let bad=true;fs.lstatSync=(p,...args)=>{const stat=read(p,...args);return p===filename&&bad?Object.assign(stat,mutation):stat;};
  try{captureReadScope(h);bad=false;assert.throws(()=>f.read(),/scope/);captureReadScope(h);const page=f.read();bad=true;assert.throws(()=>f.link(page),/scope/);bad=false;
   // The exact retained task was read before the identity became unavailable,
   // but the post-query scope guard must withhold the response anyway.
   const all=h.all;const p=f.read();h.all=function(...args){const result=all.apply(this,args);bad=true;return result;};
   try{assert.throws(()=>f.link(p),/scope/);n++;}finally{h.all=all;bad=false;}
  }finally{fs.lstatSync=original;captureReadScope(h);}
 }
 assert.equal(n,14);assert.equal(f.link(f.read()).task.id,f.old.id);
});

test('actual owner-gated scripted write appears as an older approval-state task, with read-only exact Archive evidence and stale decision refusal',async t=>{
 keepGlobals(t,'window','document');
 const a={id:'triage-real-approval',root:tempDir('triage-real-approval-'),paused:false},b={id:'triage-other',root:tempDir('triage-other-'),paused:true};
 let active=a;
 const hub=new HarnessHub();t.after(()=>hub.closeAll());
 const api=hub.actions(()=>active),h=hub.open(a.id,a.root).harness;
 const project=h.createProject({name:'Approval project'});
 const agent=h.createAgent({name:'Approval owner',profession:'Engineer',provider:{kind:'scripted',script:[{tool:{name:'write_file',arguments:{path:'private.txt',content:'PRIVATE_TOOL_BODY'}}},{say:'done'}]}});
 const task=h.createTask({agentId:agent.id,projectId:project.id,title:'Older gated write',goal:'PRIVATE_GOAL'});
 const approval=await until(()=>h.approvals()[0],'real approval');
 assert.equal(h.task(task.id).status,'approval');assert.equal(fs.existsSync(project.workspace+'/private.txt'),false);
 hub.stopAll();a.paused=true;
 for(let i=0;i<55;i++){const x=h.createTask({agentId:agent.id,projectId:project.id,title:'Later cancelled '+i,goal:'PRIVATE_GOAL'});h.cancelTask(x.id);}
 assert(!h.state().tasks.some(x=>x.id===task.id));
 const synthetic=h.createTask({agentId:agent.id,projectId:project.id,title:'Later recorded state',goal:'PRIVATE_GOAL'});
 h.setStatus(synthetic.id,'approval'); // Deliberate state-only fixture; not an actual request.
 h.run('UPDATE tasks SET updated_at=? WHERE id=?',h.task(task.id).updatedAt+1,synthetic.id);
 const list=()=>api.harnessTaskTriage(a.id,'approval'),resolve=(p,id)=>api.harnessTaskTriageRetrospective(a.id,'approval',{ticket:p.linkTicket,taskId:id});
 let p=list();assert.equal(p.count,2);assert.deepEqual(p.rows.map(x=>x.id),[task.id,synthetic.id]);assert.equal(p.rows[0].finishedAt,null);
 assert.equal(h.approvals().length,1,'recorded state count is not pending request count');
 assert.throws(()=>resolve(p,randomUUID()));assert.throws(()=>resolve(p,task.id));
 p=list();const syntheticReceipt=resolve(p,synthetic.id);assert(!syntheticReceipt.events.some(e=>e.label==='Approval requested'));
 p=list();const report=resolve(p,task.id);assert(report.events.some(e=>e.label==='Approval requested'));assert(report.events.some(e=>e.label==='Recorded task state: approval'));assert.doesNotMatch(JSON.stringify(report),/PRIVATE_|private\.txt/);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const calls=[];let update;
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:active.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};if(!Object.hasOwn(api,name))throw Error('Unavailable');return api[name](...args);};
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,active.id);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?task-triage-real-approval');const panel=document.getElementById('panel'),triage=()=>panel.querySelector('[aria-label="Task triage inbox"]'),target=()=>panel.querySelector('[aria-label="Linked task retrospective"]'),btn=(s,where=panel)=>[...where.querySelectorAll('button')].find(x=>x.textContent===s);
 async function open(){document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="taskTriage"]'),'direct inbox')).click();const view=await until(triage,'triage');const select=view.querySelector('select');for(const o of select.options)o.removeAttribute('selected');[...select.options].find(o=>o.value==='approval').selected=true;select.dispatchEvent(new window.Event('change'));btn('Read retained tasks',view).click();await until(()=>view.textContent.includes('2 recorded approval tasks'),'state count');return view;}
 const before=h.get('SELECT total_changes() n').n;
 let view=await open();assert.match(view.textContent,/not necessarily a pending request/);assert.doesNotMatch(view.textContent,/PRIVATE_|private\.txt/);
 const taskLink=()=>btn('Open exact task in Curtain Archive',view.querySelector('[data-task-triage-record="'+task.id+'"]'));
 taskLink().click();const dest=await until(target,'Archive approval-state evidence');assert.equal(dest.dataset.linkedTask,task.id);assert.match(dest.textContent,/Recorded state at link: approval.*Approval requested/);assert.doesNotMatch(dest.textContent,/PRIVATE_|private\.txt|Later recorded state/);assert.equal(h.get('SELECT total_changes() n').n,before);
 assert.equal(h.approval(approval.id).status,'pending');assert.equal(fs.existsSync(project.workspace+'/private.txt'),false);
 view=await open();const retained=taskLink();h.decide(approval.id,'denied');assert.notEqual(h.task(task.id).status,'approval');retained.click();await until(()=>view.textContent.includes('Task link unavailable'),'stale selection after real denial');assert.equal(target(),null);assert.equal(fs.existsSync(project.workspace+'/private.txt'),false);assert.equal(list().count,1);
 p=list();hub.clearTaskTriageLink();active=b;await update();assert.equal(view.isConnected,false);assert.throws(()=>resolve(p,synthetic.id));const other=api.harnessTaskTriage(b.id,'approval');assert.equal(other.status,'recorded');assert.equal(other.count,0);assert.deepEqual(other.rows,[]);
 assert(calls.every(n=>!['harnessDecide','harnessCancel','harnessTaskCreate','harnessWorkflowRun','harnessWorkflowDecide','runModel'].includes(n)));
});
