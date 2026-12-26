import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {FORMAT,MAX_ROSTER,MAX_PROJECTS,MAX_TASKS,MAX_TIES} from '../src/harness/workload-preview.js';
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const ENGINEER='software-engineer',RESEARCHER='researcher';
function fixture(t){
 const a={id:'default',root:fs.realpathSync(tempDir('workload-preview-a-')),paused:true},b={id:randomUUID(),root:fs.realpathSync(tempDir('workload-preview-b-')),paused:true};let active=a,eventFn,providerCalls=0;
 const hub=new HarnessHub({send:(worldId,event)=>eventFn?.({worldId,event}),chat:async()=>{providerCalls++;throw Error('No provider may run in this fixture.');}}),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
 const open=()=>hub.open(active.id,active.root,{paused:true}).harness,h=open();
 const make=(name)=>h.createAgent({name,profession:'Engineer',provider:{kind:'scripted',script:[{say:'PRIVATE_RESPONSE'}]}});
 const p=h.createProject({name:'Project visible to owner'}),q=h.createProject({name:'PRIVATE_OTHER_PROJECT'});
 const assign=(a,classId)=>api.harnessClassAssign({agentId:a.id,classId,expectedRevision:api.harnessClasses().members.find(x=>x.agentId===a.id).revision});
 const task=(a,pj=p,status='queued',parentId=null)=>{
   const task=h.createTask({agentId:a.id,projectId:pj.id,title:'PRIVATE_TASK_TITLE',goal:'PRIVATE_TASK_GOAL',...(parentId?{parentId}:{})});
   if(['running','approval','waiting'].includes(status))h.setStatus(task.id,status);
   else if(['done','failed'].includes(status))h.finish(task.id,status,{result:status==='done'?'PRIVATE_RESULT':null,error:status==='failed'?'PRIVATE_ERROR':null});
   else if(status==='cancelled')h.cancelTask(task.id);
   return task;
 };
 const read=(projectId=p.id,classId=null)=>api.harnessWorkloadPreview(active.id,{projectId,classId});
 return {a,b,hub,api,h,p,q,make,assign,task,open,read,active:()=>active,move:x=>active=x,events:fn=>eventFn=fn,providerCalls:()=>providerCalls};
}
function populate(f){
 const {h,p,q,task,make,assign}=f;
 const names=['Lead A','Engineer B','Engineer C','Engineer D','Researcher E','No class F','Offline G','Blocked H','Running I','Uncertain J'];
 const [A,B,C,D,E,F,G,H,I,J]=names.map(make),K=f.api.harnessHire({leadId:A.id,name:'Former K',profession:'Engineer'});
 for(const a of [A,B,C,D,G,H,I,J,K])assign(a,ENGINEER);assign(E,RESEARCHER);
 task(A,p);task(A,q);
 task(B,q);task(C,p);task(D,q);
 // Actual completed/cancelled fixture transitions do not consume a queue slot.
 task(B,p,'done');task(C,q,'done');task(D,p,'failed');task(E,p,'cancelled');
 h.agentState(G.id,'offline');task(H,q,'waiting');task(I,p,'running');h.agentState(J.id,'working');
 h.hr.fire(h.hr.review(K.id));
 return {A,B,C,D,E,F,G,H,I,J,K};
}
const files=h=>Object.fromEntries(['harness.db','harness.db-wal'].filter(x=>fs.existsSync(path.join(h.folder,x))).map(n=>[n,fs.readFileSync(path.join(h.folder,n))]));
test('real cross-project queued task statuses and exact saved class filter, transparent equal score and conservative exclusions; no task mutation or dispatch',t=>{
 const f=fixture(t),h=f.h,a=populate(f),before=files(h),changes=h.get('SELECT total_changes() n').n,events=h.get('SELECT COUNT(*) n FROM events').n,allTasks=h.all('SELECT id,status FROM tasks ORDER BY id');
 const r=f.read(f.p.id,ENGINEER);
 assert.equal(r.format,FORMAT);assert.equal(r.reviewedEmployees,11);assert.equal(r.eligible,4);assert.equal(r.tied,2);
 assert.deepEqual(r.excluded,{former:1,offline:1,classMissing:1,classMismatch:1,blocked:1,running:1,uncertain:1});
 assert.deepEqual(r.recommendations.map(x=>x.id),[a.B.id,a.D.id].sort());
 assert.ok(r.recommendations.every(x=>x.worldQueued===1&&x.projectQueued===0&&x.classId===ENGINEER&&['completed','failed'].includes(x.state)));
 const other=f.read(f.q.id,ENGINEER);assert.equal(other.tied,1);assert.equal(other.recommendations[0].id,a.C.id);assert.equal(other.recommendations[0].worldQueued,1);assert.equal(other.recommendations[0].projectQueued,0);
 const any=f.read();assert.equal(any.eligible,6);assert.equal(any.tied,2);assert.deepEqual(any.recommendations.map(x=>x.id),[a.E.id,a.F.id].sort());assert.ok(any.recommendations.every(x=>x.worldQueued===0));
 const none=f.read(f.p.id,'video-producer');assert.equal(none.eligible,0);assert.equal(none.tied,0);assert.deepEqual(none.recommendations,[]);
 const payload=JSON.stringify([r,other,any]);assert.doesNotMatch(payload,/PRIVATE_|provider|goal|scripted|permission|budget/);assert.ok(!payload.includes(a.H.id));assert.ok(!payload.includes(a.I.id));
 assert.deepEqual(files(h),before);assert.equal(h.get('SELECT total_changes() n').n,changes);assert.equal(h.get('SELECT COUNT(*) n FROM events').n,events);assert.deepEqual(h.all('SELECT id,status FROM tasks ORDER BY id'),allTasks);assert.equal(f.providerCalls(),0);
 // Actual overlapping retained conditions are counted once, by the published
 // first-match precedence rather than inflating separate exclusion counts.
 f.assign(a.H,RESEARCHER);f.assign(a.J,null);let overlap=f.read(f.p.id,ENGINEER);
 assert.equal(overlap.excluded.blocked,1);assert.equal(overlap.excluded.uncertain,1);assert.equal(overlap.excluded.classMismatch,1);assert.equal(overlap.excluded.classMissing,1);
 h.agentState(a.H.id,'offline');overlap=f.read(f.p.id,ENGINEER);assert.equal(overlap.excluded.offline,2);assert.equal(overlap.excluded.blocked,0);assert.equal(overlap.excluded.classMismatch,1);
});
test('actual delegated queued tasks count separately, selected scope survives reopen, no historical terminal counts or tie-breaking preference',t=>{
 const f=fixture(t),h=f.h,a=f.make('First'),b=f.make('Second');f.assign(a,ENGINEER);f.assign(b,ENGINEER);
 const parent=f.task(a);f.task(a,f.p,'queued',parent.id);f.task(b,f.q);
 const r=f.read(f.p.id,ENGINEER);assert.equal(r.tied,1);assert.equal(r.recommendations[0].id,b.id);assert.equal(r.recommendations[0].worldQueued,1);
 f.hub.close(f.a.id);assert.throws(()=>f.read(f.p.id,ENGINEER),/selection changed/);assert.equal(f.hub.worlds.has(f.a.id),false);f.open();assert.deepEqual(f.read(f.p.id,ENGINEER),r);
 const g=fixture(t);for(let i=0;i<MAX_TIES+3;i++)g.make('Equal '+i);const ties=g.read();
 assert.equal(ties.eligible,MAX_TIES+3);assert.equal(ties.tied,MAX_TIES+3);assert.equal(ties.recommendations.length,MAX_TIES);
 assert.deepEqual(ties.recommendations.map(x=>x.id),g.h.all('SELECT id FROM agents ORDER BY id LIMIT ?',MAX_TIES).map(a=>a.id));assert.ok(ties.recommendations.every(x=>x.worldQueued===0&&x.projectQueued===0));
});
test('invalid project before global roster lookup, exact request, malformed active/terminal retained task fields refuse instead of hidden load',t=>{
 const f=fixture(t),h=f.h,a=f.make('Active');f.assign(a,ENGINEER);const t0=f.task(a,f.p,'done'),t1=f.task(a),baseline=f.read();
 let scans=0;const all=h.all;h.all=function(...a){scans++;return all.call(this,...a);};
 try{assert.throws(()=>f.read(randomUUID(),null),/unavailable/);assert.equal(scans,0);}finally{h.all=all;}
 for(const q of [null,{},[],{projectId:f.p.id,classId:'fake'},{projectId:f.p.id,classId:null,extra:true},{projectId:f.p.id,get classId(){assert.fail('must not invoke getter');}},{...{projectId:f.p.id},classId:undefined}])assert.throws(()=>f.api.harnessWorkloadPreview(f.a.id,q),/unavailable/);
 for(const [col,bad] of [['status','unknown'],['status',Buffer.from('done')],['depth',1]]){
  const prev=h.get('SELECT '+col+' v FROM tasks WHERE id=?',t0.id).v;h.run('UPDATE tasks SET '+col+'=? WHERE id=?',bad,t0.id);assert.throws(()=>f.read(),/unavailable/);h.run('UPDATE tasks SET '+col+'=? WHERE id=?',prev,t0.id);
 }
 h.run('UPDATE tasks SET parent_id=? WHERE id=?',t1.id,t1.id);assert.throws(()=>f.read(),/unavailable/);h.run('UPDATE tasks SET parent_id=NULL WHERE id=?',t1.id);
 h.db.exec('PRAGMA foreign_keys=OFF');try{h.run('UPDATE tasks SET project_id=? WHERE id=?',randomUUID(),t0.id);assert.throws(()=>f.read(),/unavailable/);h.run('UPDATE tasks SET project_id=? WHERE id=?',f.p.id,t0.id);}finally{h.db.exec('PRAGMA foreign_keys=ON');}
 for(const [col,bad] of [['class_id','unknown'],['class_id',Buffer.from(ENGINEER)],['class_revision',null],['state','unknown'],['name','X'.repeat(241)],['name',Buffer.from('Active')],['fired_at','PRIVATE_TIME']]){
  const prev=h.get('SELECT '+col+' v FROM agents WHERE id=?',a.id).v;h.run('UPDATE agents SET '+col+'=? WHERE id=?',bad,a.id);assert.throws(()=>f.read(),/unavailable/);h.run('UPDATE agents SET '+col+'=? WHERE id=?',prev,a.id);
 }
 h.run("UPDATE agents SET name=CAST(X'ff' AS TEXT) WHERE id=?",a.id);assert.throws(()=>f.read(),/unavailable/);h.run("UPDATE agents SET name='Active' WHERE id=?",a.id);
 assert.deepEqual(f.read(),baseline);h.db.exec('BEGIN');try{assert.throws(()=>f.read(),/unavailable/);}finally{h.db.exec('ROLLBACK');}
});
test('bounded roster/project/task scans refuse instead of partial result',t=>{
 const f=fixture(t),h=f.h,a=f.make('Seed'),seed=f.task(a),p=f.p.id;
 h.run(`WITH RECURSIVE n(i) AS(SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?)
   INSERT INTO tasks(id,project_id,agent_id,parent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority)
   SELECT printf('f0000000-0000-4000-8000-%012x',i),project_id,agent_id,NULL,0,'fixture','private','done',budget,usage,created_at,updated_at,priority FROM n JOIN tasks ON tasks.id=?`,MAX_TASKS,seed.id);
 assert.throws(()=>f.read(),/unavailable/);
 const pfix=fixture(t);for(let i=0;i<MAX_PROJECTS-1;i++)pfix.h.createProject({name:'Fixture project '+i});assert.throws(()=>pfix.read(),/unavailable/);
 const afix=fixture(t);for(let i=0;i<MAX_ROSTER+1;i++)afix.make('Fixture agent '+i);assert.throws(()=>afix.read(),/unavailable/);
});
test('unique physically open current Harness scope, foreign project denied, aliases and mid-read drift; actual main handler/preload scoped sender',async t=>{
 const f=fixture(t),h=f.h,a=f.make('Agent');f.task(a);const v=f.read(),query={projectId:f.p.id,classId:null};
 assert.throws(()=>f.api.harnessWorkloadPreview(f.a.id,query,true),/selection changed/);
 f.move(f.b);assert.throws(()=>f.read(),/selection changed/);assert.equal(f.hub.worlds.has(f.b.id),false);assert.throws(()=>f.api.harnessWorkloadPreview(f.a.id,query),/selection changed/);
 const foreign=f.open(),foreignProject=foreign.createProject({name:'Foreign project'});assert.throws(()=>f.read(),/unavailable/);f.move(f.a);assert.throws(()=>f.read(foreignProject.id,null),/unavailable/);
 f.move({...f.a,root:f.b.root});assert.throws(()=>f.read(),/selection changed/);f.move(f.a);
 const get=h.get,alias=path.join(h.folder,'workload-alias');let reads=0;h.get=function(...args){reads++;return get.call(this,...args);};
 try{fs.linkSync(path.join(h.folder,'harness.db'),alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
 try{if(fs.existsSync(alias))assert.throws(()=>f.read(),/retained read scope/);f.hub.worlds.set('alias-world',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.read(),/retained read scope/);}finally{f.hub.worlds.delete('alias-world');}assert.equal(reads,0);}finally{h.get=get;if(fs.existsSync(alias))fs.unlinkSync(alias);}
 h.get=function(...args){const r=get.call(this,...args);f.move(f.b);return r;};try{assert.throws(()=>f.read(),/selection changed/);}finally{h.get=get;f.move(f.a);}assert.equal(h.db.isTransaction,false);assert.deepEqual(f.read(),v);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.deepEqual(await bridge.scopedCall(f.a.id,'harnessWorkloadPreview',f.a.id,query),v);await assert.rejects(bridge.call('harnessWorkloadPreview',f.a.id,query),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessWorkloadPreview',[f.a.id,query],f.a.id)).error,'Invalid sender.');
});
test('actual mounted HR project/class preview, recorded event invalidation, held same-route/Stop/Resume/world and no queue form mutation',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),a=populate(f),hostile=f.h.createProject({name:'Project visible to owner\u202e'}),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let update,hold=false,release,forge=null,pauseHold=false,pauseRelease,holdState=false,stateRelease;const calls=[];
 const call=async(name,...args)=>{
  calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  if(name==='pause'){if(pauseHold)return new Promise(resolve=>pauseRelease=()=>{f.active().paused=args[0];resolve(true);});f.active().paused=args[0];return true;}
  const r=f.api[name](...args);if(name==='harnessState'&&holdState){holdState=false;return new Promise(resolve=>stateRelease=()=>resolve(r));}if(name==='harnessWorkloadPreview'&&forge)return {...r,...forge};if(name==='harnessWorkloadPreview'&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){update=fn;},onHarness(fn){f.events(fn);}};
 await import('../src/ui/app.mjs?workload-preview-actual');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Next assignment workload preview"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label),reads=()=>calls.filter(x=>x==='harnessWorkloadPreview').length,status=s=>s.querySelector('[role="status"]');
 const project=s=>s.querySelector('[aria-label="Next assignment project"]'),classPick=s=>s.querySelector('[aria-label="Next assignment saved class"]'),read=s=>btn('Preview next assignment workload',s);
 function select(el,v){for(const opt of el.options)opt.removeAttribute('selected');const opt=[...el.options].find(o=>o.value===v);assert.ok(opt);opt.selected=true;el.dispatchEvent(new window.Event('change'));}
 function choose(s,p=f.p.id,c=ENGINEER){select(project(s),p);select(classPick(s),c);}
 function finder(){document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>HR Department';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));}
 async function launch(){document.getElementById('desktop-open').click();(await wait(()=>panel.querySelector('[data-launch-app="hr"]'),'launcher')).click();return wait(section,'workload preview');}
 await wait(()=>document.querySelector('#district-strip [data-district="residential"]'),'map');document.querySelector('#district-strip [data-district="residential"]').click();btn('HR Department').click();let s=await wait(section,'physical HR');assert.equal(reads(),0);assert.equal(read(s).disabled,true);
 const hostileOption=[...project(s).options].find(o=>o.value===hostile.id),normalOption=[...project(s).options].find(o=>o.value===f.p.id);
 assert.ok(hostileOption.textContent.includes('\\u{202E}')&&hostileOption.textContent.includes(hostile.id.slice(0,8)));assert.ok(normalOption.textContent.includes(f.p.id.slice(0,8)));assert.doesNotMatch(hostileOption.textContent,/\u202e/u);
 choose(s);read(s).click();await wait(()=>status(s).textContent.includes('2 share the lowest'),'actual scoped tie');assert.match(s.textContent,/Engineer B.*1 queued in this world \/ 0 in the selected project/);assert.match(s.textContent,/Engineer D/);assert.doesNotMatch(s.textContent,/PRIVATE_TASK|PRIVATE_GOAL|Researcher E/);assert.doesNotMatch(s.querySelector('[aria-label="Workload preview results"]').textContent,/PRIVATE_OTHER_PROJECT|Project visible to owner/);assert.equal(calls.filter(n=>n==='harnessTaskCreate').length,0);
 for(const patch of [{worldId:f.b.id},{projectId:f.q.id},{classId:RESEARCHER},{tied:999},{recommendations:[{...f.read(f.p.id,ENGINEER).recommendations[0],name:'PRIVATE_INJECTED',worldQueued:-1}]},{recommendations:f.read(f.p.id,ENGINEER).recommendations.map(a=>({...a,worldQueued:MAX_TASKS}))}]){
  forge=patch;read(s).click();await wait(()=>status(s).textContent.startsWith('Preview unavailable'),'malformed refused');assert.doesNotMatch(s.textContent,/PRIVATE_INJECTED|Engineer B.*queued in this world/);
 }forge=null;
 const holdRead=async s=>{hold=true;release=null;read(s).click();await wait(()=>release,'held preview');};
 await holdRead(s);select(project(s),f.q.id);release();hold=false;await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(status(s).textContent,/share the lowest/);read(s).click();await wait(()=>status(s).textContent.includes('1 share'),'new project winner');assert.match(s.textContent,/Engineer C/);
 // A real recorded task event invalidates the old snapshot immediately.
 const n=reads();f.task(a.C,f.q);assert.doesNotMatch(s.textContent,/Engineer C.*queued in this world/);assert.equal(reads(),n);
 choose(s);await holdRead(s);const old=s,oldButton=read(old);holdState=true;stateRelease=null;finder();await wait(()=>stateRelease,'held next HR model');assert.equal(oldButton.disabled,true);assert.doesNotMatch(old.textContent,/share the lowest/);const before=reads();oldButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),before);release();hold=false;stateRelease();s=await wait(()=>section()&&section()!==old&&section(),'fresh HR mount');assert.equal(read(s).disabled,true);
 choose(s);await holdRead(s);const mapOld=s,mapCount=reads();document.querySelector('#mall-map [data-district="nexus"]').dispatchEvent(new window.Event('click',{bubbles:true}));release();hold=false;assert.equal(read(mapOld).disabled,true);assert.doesNotMatch(mapOld.textContent,/share the lowest/);read(mapOld).dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),mapCount);
 s=await launch();choose(s);read(s).click();await wait(()=>status(s).textContent.includes('share'),'fresh preview');document.getElementById('finder-open').click();assert.doesNotMatch(status(s).textContent,/share the lowest/);const modalReads=reads();read(s).dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),modalReads);dialog.close();dialog.dispatchEvent(new window.Event('close'));
 for(let i=0;i<2;i++){
  s=await launch();choose(s);await holdRead(s);pauseHold=true;pauseRelease=null;const stale=s,staleButton=read(stale);document.getElementById('stop').click();await wait(()=>pauseRelease,'held pause acknowledgement');release();hold=false;assert.equal(staleButton.disabled,true);assert.doesNotMatch(stale.textContent,/share the lowest/);const cnt=reads();staleButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),cnt);pauseRelease();pauseHold=false;await wait(()=>document.getElementById('notice').textContent.includes(i?'Dispatch stopped':'Dispatch resumed'),'acknowledgement');staleButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),cnt);
 }
 s=await launch();choose(s);await holdRead(s);f.move(f.b);await update();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),null);assert.doesNotMatch(s.textContent,/share the lowest/);assert.equal(calls.filter(n=>n==='harnessTaskCreate').length,0);assert.equal(f.providerCalls(),0);
});
