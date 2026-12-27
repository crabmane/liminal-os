import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {Harness} from '../src/harness/index.js';
import {changeCalendar,readCalendar} from '../src/harness/calendar.js';
import {list,projects,current} from '../src/harness/calendar-tasks.js';
import {dailyAgenda} from '../src/harness/daily-agenda.js';
import {Multiverse} from '../src/core/multiverse.js';
import {exportBackup,restoreBackup} from '../src/core/backup.js';
const KEY='living-hypernet.calendar.v1',start=Date.UTC(2027,0,15,12),end=start+3600000,provider={kind:'scripted',script:[{say:'never executes'}]};
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const create=(revision,title='Appointment')=>({op:'create',expectedRevision:revision,title,start,end});
const edit=(revision,e,title=e.title)=>({op:'update',expectedRevision:revision,id:e.id,title,start:e.start,end:e.end});
const raw=h=>h.get('SELECT value FROM settings WHERE key=?',KEY)?.value;
function seed(h){
 const p=h.createProject({name:'Project A'}),p2=h.createProject({name:'Project B'}),a=h.createAgent({name:'Engineer',profession:'Engineer',provider}),b=h.createAgent({name:'Archivist',profession:'Archivist',provider});
 const make=(project,agent,title)=>h.createTask({projectId:project.id,agentId:agent.id,title,goal:'PRIVATE_GOAL'});
 const task=make(p,a,'Review deliverable'),other=make(p2,b,'PRIVATE_OTHER_PROJECT_TASK');
 return {p,p2,agent:a,otherAgent:b,task,other};
}
function fixture(t){
 const a={id:'calendar-world',root:tempDir('calendar-task-a-'),paused:true},b={id:'other-world',root:tempDir('calendar-task-b-'),paused:true};let active=a;
 const hub=new HarnessHub();t.after(()=>hub.closeAll());const api=hub.actions(()=>active),h=hub.open(a.id,a.root,{paused:true}).harness,s=seed(h);
 const cal=()=>api.harnessCalendar(),roster=()=>api.harnessCalendarTaskProjects(a.id,cal().revision),choose=(p=s.p)=>{const r=roster();return api.harnessCalendarTaskChoices(a.id,r.scope,r.revision,p.id);},save=(r,input,taskLink)=>api.harnessCalendarTaskChange(a.id,r.scope,{...input,taskLink});
 return {a,b,hub,api,h,...s,cal,roster,choose,save,active:()=>active,move:v=>{active=v;}};
}
test('actual v1/v2 untouched reads, explicit task-link v3 migration and prior appointment preservation; no task execution',t=>{
 const f=fixture(t),first=f.api.harnessCalendarChange(create(null,'Legacy owner')),legacy=raw(f.h);
 assert.equal(first.version,1);f.roster();f.choose();assert.equal(raw(f.h),legacy);
 const e=f.api.harnessCalendarEmployeeRoster(),second=f.api.harnessCalendarEmployeeChange(e.worldId,e.scope,{...create(first.revision,'Legacy employee'),employeeId:f.otherAgent.id}),v2=raw(f.h);
 assert.equal(second.version,2);const q=f.choose();assert.equal(raw(f.h),v2);assert.equal(q.choices.length,1);assert.equal(q.choices[0].id,f.task.id);assert.doesNotMatch(JSON.stringify(q),/PRIVATE_GOAL|PRIVATE_OTHER_PROJECT_TASK/);
 const taskCount=f.h.tasks().length,events=f.h.get('SELECT COUNT(*) n FROM events').n;
 const saved=f.save(q,create(second.revision,'Task review'),q.choices[0]),linked=saved.events.find(x=>x.taskId===f.task.id);assert.equal(saved.version,3);
 for(const old of second.events)assert.deepEqual(saved.events.find(x=>x.id===old.id),{...old,taskId:null,taskProjectId:null});
 assert.equal(linked.taskProjectId,f.p.id);assert.equal(linked.employeeId,f.agent.id);assert.equal(f.h.task(f.task.id).status,'queued');assert.equal(f.h.tasks().length,taskCount);assert.equal(f.h.get('SELECT COUNT(*) n FROM events').n,events);assert.equal(f.h.approvals().length,0);
 const report=f.api.harnessCalendarTaskCurrent(f.a.id,saved.revision,linked.id);assert.equal(report.task.id,f.task.id);assert.equal(report.task.status,'queued');
 const next=f.api.harnessCalendarChange(edit(saved.revision,linked,'Review later'));assert.equal(next.events.find(x=>x.id===linked.id).taskId,f.task.id);
 const employee=f.api.harnessCalendarEmployeeRoster();assert.throws(()=>f.api.harnessCalendarEmployeeChange(f.a.id,employee.scope,{...edit(next.revision,linked),employeeId:f.otherAgent.id}),/Unlink the task/);
 const before=raw(f.h);assert.throws(()=>f.api.harnessCalendarChange({...edit(next.revision,linked),taskLink:null}));assert.equal(raw(f.h),before);
 f.hub.close(f.a.id);const h=f.hub.open(f.a.id,f.a.root,{paused:true}).harness;assert.deepEqual(readCalendar(h),next);assert.equal(raw(h),before);assert.equal(h.tasks().length,taskCount);
});
test('actual stale/foreign/tampered candidate, exact world aliases and mid-write scope rollback',t=>{
 const f=fixture(t),q=f.choose(),input=create(q.revision),task=q.choices[0],before=raw(f.h);
 for(const bad of [{...task,projectId:f.p2.id},{...task,employeeId:f.otherAgent.id},{...task,id:f.other.id},{...task,title:'Forged title'},{...task,updatedAt:task.updatedAt+1},{...task,employmentVersion:task.employmentVersion+1},new Proxy(task,{get(){throw Error('getter');}}),Object.defineProperty({...task},'title',{get(){throw Error('getter');}})])assert.throws(()=>f.save(q,input,bad));
 assert.equal(raw(f.h),before);f.h.setStatus(f.task.id,'waiting');assert.throws(()=>f.save(q,input,task));const fresh=f.choose(),r=fresh.choices[0];assert.equal(r.status,'waiting');
 const original=f.h.get;let reads=0;f.h.get=function(...args){reads++;return original.apply(this,args);};
 try{
  f.hub.worlds.set('alias-world',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.api.harnessCalendarTaskProjects(f.a.id,null),/retained read scope/);assert.throws(()=>f.save(fresh,input,r),/retained read scope/);}finally{f.hub.worlds.delete('alias-world');}
  assert.equal(reads,0);f.move(f.b);assert.throws(()=>f.api.harnessCalendarTaskProjects(f.b.id,null));assert.throws(()=>f.save(fresh,input,r));assert.equal(f.hub.worlds.has(f.b.id),false);f.move(f.a);
  const alias=path.join(f.h.folder,'cal-alias');try{fs.linkSync(path.join(f.h.folder,'harness.db'),alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
  if(fs.existsSync(alias)){assert.throws(()=>f.save(fresh,input,r),/retained read scope/);assert.equal(reads,0);fs.unlinkSync(alias);}
 }finally{f.h.get=original;f.move(f.a);}
 f.h.get=function(sql,...args){const value=original.call(this,sql,...args);if(sql.includes('t.id=? COLLATE BINARY'))f.move(f.b);return value;};
 try{assert.throws(()=>f.save(fresh,input,r),/changed/);}finally{f.h.get=original;f.move(f.a);}
 assert.equal(raw(f.h),before);
 // A task moved to another employee in the same project is refused before
 // fetching that employee's task metadata, not merely hidden afterward.
 f.h.run('UPDATE tasks SET agent_id=? WHERE id=?',f.otherAgent.id,f.task.id);
 let selectedRows=0;f.h.get=function(sql,...args){const value=original.call(this,sql,...args);if(sql.includes('t.id=? COLLATE BINARY')){assert.match(sql,/t.agent_id=\? COLLATE BINARY/);assert.deepEqual(args,[f.task.id,f.p.id,f.agent.id]);assert.equal(value,undefined);selectedRows++;}return value;};
 try{assert.throws(()=>f.save(fresh,input,r));}finally{f.h.get=original;}
 assert.equal(selectedRows,1);assert.equal(raw(f.h),before);f.h.run('UPDATE tasks SET agent_id=? WHERE id=?',f.agent.id,f.task.id);
 const good=f.save(fresh,input,r);assert.equal(good.version,3);assert.throws(()=>f.save(fresh,input,r),/calendar changed/);assert.equal(f.cal().events.length,1);
});
test('historical moved then deleted task reference remains unchanged until explicit task unlink; agenda and malformed v3 refusal',t=>{
 const f=fixture(t),q=f.choose(),saved=f.save(q,create(null),q.choices[0]),e=saved.events[0];
 const copy=raw(f.h);f.h.run('UPDATE tasks SET project_id=? WHERE id=?',f.p2.id,f.task.id);
 let historical=f.api.harnessCalendarTaskCurrent(f.a.id,saved.revision,e.id);assert.equal(historical.status,'unavailable');assert.equal(historical.task,null);assert.equal(raw(f.h),copy);
 f.h.run('DELETE FROM messages WHERE task_id=?',f.task.id);f.h.run('DELETE FROM tasks WHERE id=?',f.task.id);assert.equal(f.h.get('SELECT 1 FROM tasks WHERE id=?',f.task.id),undefined);
 assert.equal(f.api.harnessCalendarTaskCurrent(f.a.id,saved.revision,e.id).status,'unavailable');assert.equal(raw(f.h),copy);
 const ordinary=f.api.harnessCalendarChange(edit(saved.revision,e,'Historical appointment'));assert.equal(ordinary.events[0].taskProjectId,f.p.id);
 const day=new Date(start).toLocaleDateString('en-CA',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone});assert.ok(dailyAgenda(f.h,day).appointments.some(a=>a.id===e.id&&a.employeeLinked));
 historical=f.api.harnessCalendarTaskCurrent(f.a.id,ordinary.revision,e.id);const removed=f.save(historical,edit(ordinary.revision,ordinary.events[0]),null);assert.equal(removed.events[0].taskId,null);assert.equal(removed.events[0].taskProjectId,null);assert.equal(removed.events[0].employeeId,f.agent.id);
 const valid=raw(f.h);for(const bad of [valid.replace('"taskId":null','"taskId":null,"taskId":null'),JSON.stringify({...removed,worldId:undefined,scope:undefined,events:[{...removed.events[0],taskId:f.task.id}]}),JSON.stringify({version:3,revision:removed.revision,events:[{...removed.events[0],taskId:f.task.id,taskProjectId:f.p.id,employeeId:null}]})]){
  f.h.run('UPDATE settings SET value=? WHERE key=?',bad,KEY);assert.throws(()=>f.cal(),/invalid/);assert.throws(()=>f.roster());assert.equal(raw(f.h),bad);
 }f.h.run('UPDATE settings SET value=? WHERE key=?',valid,KEY);
});
test('actual v1-only checksummed backup restores unchanged appointments without upgrading payload',t=>{
 const root=tempDir('calendar-task-v1-backup-'),worlds=new Multiverse(path.join(root,'worlds')),h=new Harness(path.join(worlds.active.root,'harness'));t.after(()=>{h.close();worlds.close();});
 const first=changeCalendar(h,create(null,'Owner-only appointment')),source=raw(h);assert.equal(first.version,1);
 const b=exportBackup(worlds.active,root),file=path.join(b.folder,'harness','harness.db'),bytes=fs.readFileSync(file),restored=new Harness(path.join(restoreBackup(b.folder,path.join(root,'restored')),'harness'));
 try{const v=readCalendar(restored);assert.equal(v.version,1);assert.deepEqual(v.events,first.events);assert.notEqual(v.revision,first.revision);assert.deepEqual(projects(restored,v.revision).projects,[]);assert.equal(readCalendar(restored).version,1);}finally{restored.close();}
 assert.equal(raw(h),source);assert.deepEqual(fs.readFileSync(file),bytes);
});
test('actual checksummed v3 backup/restore preserves task refs (including historical moved) and rotates calendar revision',t=>{
 const root=tempDir('calendar-task-backup-'),worlds=new Multiverse(path.join(root,'worlds')),h=new Harness(path.join(worlds.active.root,'harness'));t.after(()=>{h.close();worlds.close();});
 const s=seed(h),first=changeCalendar(h,create(null,'Legacy')),choice=list(h,first.revision,s.p.id).choices[0],second=changeCalendar(h,{...create(first.revision,'Historical task link'),taskLink:choice},{taskLinks:true});
 const otherChoice=list(h,second.revision,s.p2.id).choices[0],v3=changeCalendar(h,{...create(second.revision,'Other task review'),taskLink:otherChoice},{taskLinks:true});
 h.run('UPDATE tasks SET project_id=? WHERE id=?',s.p2.id,s.task.id);const source=raw(h),backup=exportBackup(worlds.active,root),file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
 const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(root,'restored')),'harness'));try{
  const v=readCalendar(restored);assert.equal(v.version,3);assert.deepEqual(v.events,v3.events);assert.notEqual(v.revision,v3.revision);const e=v.events.find(x=>x.taskId===s.task.id),other=v.events.find(x=>x.taskId===s.other.id);assert.equal(current(restored,v.revision,e.id).status,'unavailable');const review=current(restored,v.revision,other.id);assert.equal(review.status,'recorded');assert.equal(review.task.status,'cancelled');assert.equal(restored.approvals().length,0);
  assert.throws(()=>changeCalendar(restored,create(v3.revision)),/calendar changed/);
 }finally{restored.close();}assert.equal(raw(h),source);assert.deepEqual(fs.readFileSync(file),bytes);
});
test('former employees cannot receive a new task link; existing link remains historical with no retarget',t=>{
 const f=fixture(t),employee=f.h.hr.hire({leadId:f.agent.id,name:'Hired helper',profession:'Engineer'},p=>p),task=f.h.createTask({projectId:f.p.id,agentId:employee.id,title:'Hired task',goal:'PRIVATE_GOAL'});
 const q=f.choose(),choice=q.choices.find(x=>x.id===task.id),saved=f.save(q,create(null,'Review hire'),choice),e=saved.events[0];
 f.h.hr.fire(f.h.hr.review(employee.id));const historical=f.api.harnessCalendarTaskCurrent(f.a.id,saved.revision,e.id);assert.equal(historical.status,'unavailable');
 const fresh=f.choose();assert.ok(!fresh.choices.some(x=>x.id===task.id));assert.throws(()=>f.save(fresh,create(saved.revision,'Former link'),choice));assert.equal(f.cal().events[0].taskId,task.id);assert.equal(f.cal().events[0].employeeId,employee.id);
});
test('actual scoped native IPC requires caller world and sender; bounded task list refuses >100',async t=>{
 const f=fixture(t),r=f.roster();
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),i=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),j=main.indexOf('\n  });',i);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(i,j+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.deepEqual(await bridge.scopedCall(f.a.id,'harnessCalendarTaskProjects',f.a.id,null),r);await assert.rejects(bridge.call('harnessCalendarTaskProjects',f.a.id,null),/active world changed/);assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessCalendarTaskProjects',[f.a.id,null],f.a.id)).error,'Invalid sender.');
 for(let i=0;i<100;i++)f.h.createTask({projectId:f.p.id,agentId:f.agent.id,title:'Task '+i,goal:'PRIVATE_BODY'});
 assert.throws(()=>f.choose());assert.equal(raw(f.h),undefined);
});
test('actual mounted Calendar explicit project/task link save, current review/unlink, stale route and Stop/Resume controls',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),second=f.h.createTask({projectId:f.p.id,agentId:f.otherAgent.id,title:'Second task',goal:'PRIVATE_GOAL'});const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let update,hold=null,release,heldPause=false,pauseRelease;const calls=[];
 async function call(name,...args){calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='pause'){if(heldPause)return new Promise(r=>pauseRelease=()=>{f.active().paused=args[0];r(true);});f.active().paused=args[0];return true;}
  const v=f.api[name](...args);if(name===hold)return new Promise(r=>release=()=>r(v));return v;}
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?calendar-task-link');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Appointment task association"]'),btn=(s,scope=panel)=>[...scope.querySelectorAll('button')].find(x=>x.textContent===s),field=(name,v)=>{const e=panel.querySelector('[aria-label="'+name+'"]');e.value=v;e.dispatchEvent(new window.Event('input'));},choose=(name,v)=>{const e=section().querySelector('[aria-label="'+name+'"]');for(const o of e.querySelectorAll('option')){if(o.value===v)o.setAttribute('selected','');else o.removeAttribute('selected');}e.dispatchEvent(new window.Event('change'));};
 await wait(()=>document.getElementById('desktop-open'),'desktop');document.getElementById('desktop-open').click();await wait(()=>panel.querySelector('[data-launch-app="calendar"]'),'launcher');panel.querySelector('[data-launch-app="calendar"]').click();await wait(section,'calendar');assert.equal(calls.filter(x=>x.startsWith('harnessCalendarTask')).length,0);
 field('Appointment title','Task review');field('Appointment start','2027-01-15T12:00');field('Appointment end','2027-01-15T13:00');
 btn('Choose task association',section()).click();await wait(()=>section().querySelector('[aria-label="Task association project"]'),'project choices');choose('Task association project',f.p.id);btn('Read tasks in selected project',section()).click();await wait(()=>section().querySelector('[aria-label="Appointment task"]'),'task choices');choose('Appointment task',f.task.id);btn('Use selected task on next Save',section()).click();assert.match(section().textContent,/Selected task: Review deliverable/);assert.equal(f.cal().events.length,0);
 choose('Appointment task',second.id);assert.match(section().textContent,/invalidated/);const changedBefore=calls.filter(x=>x==='harnessCalendarTaskChange'||x==='harnessCalendarChange').length;btn('Save appointment').click();await wait(()=>btn('Save appointment')&&!btn('Save appointment').disabled,'stale choice save refused');assert.equal(calls.filter(x=>x==='harnessCalendarTaskChange'||x==='harnessCalendarChange').length,changedBefore);assert.equal(f.cal().events.length,0);
 // Explicit repeated read of the same project, then a different project, then
 // switch back and explicitly choose the original task. No stale control can
 // reuse the unconfirmed second task or a previous project's result.
 let readCount=calls.filter(x=>x==='harnessCalendarTaskChoices').length;
 btn('Read tasks in selected project',section()).click();await wait(()=>calls.filter(x=>x==='harnessCalendarTaskChoices').length===readCount+1&&section().querySelector('[aria-label="Appointment task"]'),'repeated project read');
 const oldChoice=btn('Use selected task on next Save',section());choose('Task association project',f.p2.id);assert.equal(section().querySelector('[aria-label="Appointment task"]'),null);oldChoice.click();assert.match(section().textContent,/invalidated/);
 hold='harnessCalendarTaskChoices';release=null;btn('Read tasks in selected project',section()).click();await wait(()=>release,'held project B task list');
 choose('Task association project',f.p.id);release();await new Promise(r=>setTimeout(r,20));assert.equal(section().querySelector('[aria-label="Appointment task"]'),null);hold=null;
 btn('Read tasks in selected project',section()).click();await wait(()=>section().querySelector('option[value="'+f.task.id+'"]'),'return project');oldChoice.click();assert.match(section().textContent,/invalidated/);
 choose('Appointment task',second.id);btn('Use selected task on next Save',section()).click();assert.match(section().textContent,/Selected task: Second task/);assert.match(section().textContent,/Older app versions cannot read or restore v3/);
 btn('Save appointment').click();const e=await wait(()=>f.cal().events.find(x=>x.taskId===second.id),'saved newly confirmed exact task');assert.equal(e.employeeId,f.otherAgent.id);await wait(()=>btn('Task review'),'event mounted');btn('Task review').click();btn('Review saved linked task',section()).click();await wait(()=>btn('Unlink task on next Save',section()),'read actual linked task');assert.match(section().textContent,/recorded queued/);btn('Unlink task on next Save',section()).click();btn('Save appointment').click();await wait(()=>f.cal().events.find(x=>x.id===e.id&&!x.taskId),'explicit unlink');assert.equal(f.cal().events.find(x=>x.id===e.id).employeeId,f.otherAgent.id);assert.equal(f.h.tasks().length,3);assert.equal(f.h.approvals().length,0);await wait(()=>btn('Choose task association',section())&&!btn('Choose task association',section()).disabled,'calendar save settled');
 // Held read after same-route explicit Finder reopen cannot repaint. Old retained callback makes zero calls.
 hold='harnessCalendarTaskProjects';release=null;const old=btn('Choose task association',section());old.click();await wait(()=>release,'held project read');
 document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>Calendar';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));await wait(()=>btn('Choose task association',section())!==old,'same route reset');
 const n=calls.length;old.click();assert.equal(calls.length,n);release();await new Promise(r=>setTimeout(r,20));assert.equal(section().querySelector('[aria-label="Task association project"]'),null);hold=null;
 for(let i=0;i<2;i++){heldPause=true;pauseRelease=null;const old=btn('Choose task association',section());document.getElementById('stop').click();await wait(()=>pauseRelease,'held native pause');const before=calls.length;old.click();btn('Choose task association',section()).click();assert.equal(calls.length,before);pauseRelease();await wait(()=>document.getElementById('notice').textContent.includes(i===0?'Dispatch resumed':'Dispatch stopped'),'pause acknowledgement');heldPause=false;}
 assert.equal(f.cal().events.length,1);assert.equal(calls.filter(x=>x==='harnessCalendarTaskChange').length,2);
});
