import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {dayWindow,MINUTE} from '../src/core/daily-agenda-model.mjs';
import {HarnessHub} from '../src/harness/desktop.js';

const until=async(fn,label)=>{for(let i=0;i<600;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
async function fixture(t){
  const a={id:'attention-a',root:tempDir('attention-a-'),paused:false},b={id:'attention-b',root:tempDir('attention-b-'),paused:true};
  let active=a,resolve=()=>active;
  const hub=new HarnessHub(),api=hub.actions(()=>resolve());t.after(()=>hub.closeAll());
  const h=hub.open(a.id,a.root).harness;
  const agent=h.createAgent({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted',script:[{tool:{name:'write_file',arguments:{path:'private.txt',content:'PRIVATE_TOOL_BODY'}}},{say:'done'}]}});
  const project=h.createProject({name:'PRIVATE_PROJECT'}),task=h.createTask({agentId:agent.id,projectId:project.id,title:'PRIVATE_TASK',goal:'PRIVATE_GOAL'});
  const w=h.automation.create({name:'PRIVATE_WORKFLOW',projectId:project.id,steps:[{id:'gate',kind:'approval',title:'PRIVATE_GATE',prompt:'PRIVATE_PROMPT'}]});
  const run=h.automation.start(w.id);
  assert.equal(run.status,'waiting');
  const approval=await until(()=>h.approvals()[0],'scripted tool awaits actual approval');
  hub.stopAll();a.paused=true;
  return {a,b,hub,api,h,agent,project,task,w,run,approval,active:()=>active,move:w=>active=w,setResolver:fn=>resolve=fn};
}

const day='2027-03-14',KEY='living-hypernet.calendar.v1',action='harnessWorkdayReview';
const group=count=>({status:'recorded',count,reason:null});
const read=(f,d=day)=>f.api[action](f.active().id,d);
function appointments(f,d=day){
 const w=dayWindow(d),s=w.start,e=w.end,m=MINUTE;
 for(const [title,start,end] of [['PRIVATE_PREVIOUS',s-20*m,s],['PRIVATE_OVERNIGHT',s-20*m,s+20*m],['PRIVATE_OVERLAP',s+10*m,s+30*m],['PRIVATE_LATE',e-10*m,e+10*m],['PRIVATE_TOMORROW',e,e+20*m]]){
  f.api.harnessCalendarChange({op:'create',expectedRevision:f.api.harnessCalendar().revision,title,start,end});
 }
 return w;
}
test('actual task, approval and saved local civil-day counts are a single read-only scope; no task or appointment data leaves the main process',async t=>{
 const oldTZ=process.env.TZ;process.env.TZ='America/New_York';t.after(()=>{if(oldTZ===undefined)delete process.env.TZ;else process.env.TZ=oldTZ;});
 const f=await fixture(t),{h,a,hub}=f,w=appointments(f);
 assert.equal((w.end-w.start)/MINUTE,1380);
 const queued=h.createTask({agentId:f.agent.id,projectId:f.project.id,title:'PRIVATE_QUEUED',goal:'PRIVATE_GOAL'});
 // Seed actual retained status rows solely as state fixtures, not as proof of execution.
 const running=h.createTask({agentId:f.agent.id,projectId:f.project.id,title:'PRIVATE_RUNNING',goal:'PRIVATE_GOAL'});
 const waiting=h.createTask({agentId:f.agent.id,projectId:f.project.id,title:'PRIVATE_DEPENDENCY',goal:'PRIVATE_GOAL'});
 h.run("UPDATE tasks SET status='waiting' WHERE id=?",waiting.id);
 const failed=h.createTask({agentId:f.agent.id,projectId:f.project.id,title:'PRIVATE_FAILED',goal:'PRIVATE_GOAL'});
 h.run("UPDATE tasks SET status='running' WHERE id=?",running.id);
 h.run("UPDATE tasks SET status='failed',finished_at=? WHERE id=?",Date.now(),failed.id);
 const changes=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000}),result=read(f);
 assert.equal(result.format,'liminal-workday-review/1');assert.equal(result.worldId,a.id);assert.deepEqual(result.window,w);
 assert.deepEqual(result.tasks,{queued:group(1),running:group(1),approval:group(1),waiting:group(1),failed:group(1)});
 assert.deepEqual(result.approvals,{tools:group(1),workflows:group(1)});assert.deepEqual(result.appointments,group(3));
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|private\.txt|employeeId|title|revision/);
 for(const id of [queued.id,running.id,waiting.id,failed.id,f.approval.id,f.run.id,f.agent.id,f.project.id,f.task.id])assert(!JSON.stringify(result).includes(id));
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);
 assert.equal(read(f,'2027-03-15').appointments.count,2);assert.deepEqual(read(f,'2027-03-15').tasks,result.tasks);
 // Previous ordinary desks remain authoritative; no action is triggered by read.
 assert.equal(f.api.harnessDailyAgenda(a.id,day).appointments.length,result.appointments.count);
 assert.equal(f.api.harnessApprovalAttention(a.id).tools.count,result.approvals.tools.count);
 assert.equal(h.approval(f.approval.id).status,'pending');assert.equal(h.automation.run(f.run.id).status,'waiting');
 assert.equal(hub.worlds.get(a.id).runner.paused,true);
 hub.close(a.id);assert.throws(()=>read(f),/selection changed/);assert.equal(hub.worlds.has(a.id),false);
 hub.open(a.id,a.root,{paused:true});const reopened=read(f);assert.deepEqual(reopened.appointments,result.appointments);assert.deepEqual(reopened.approvals,result.approvals);
});
test('bounded count limit, independent unavailable groups and no malformed calendar or timestamp represented as zero',async t=>{
 const f=await fixture(t),{h}=f;appointments(f);
 h.run('UPDATE approvals SET created_at=? WHERE id=?',Buffer.alloc(100000),f.approval.id);
 h.run('UPDATE workflow_steps SET started_at=NULL WHERE run_id=?',f.run.id);
 h.run('UPDATE settings SET value=? WHERE key=?','x'.repeat(100001),KEY);
 let r=read(f);assert.deepEqual(r.approvals.tools,{status:'unavailable',reason:'invalid-time',count:null});assert.deepEqual(r.approvals.workflows,r.approvals.tools);
 assert.deepEqual(r.appointments,{status:'unavailable',reason:'invalid-calendar',count:null});assert.equal(r.tasks.approval.count,1);
 // Real SQLite bounded count: 1,001 fixture rows, no dispatch or synthetic success claim.
 const task=f.task.id;h.db.exec('BEGIN');try{
 for(let i=0;i<1000;i++)h.run("INSERT INTO tasks(id,project_id,agent_id,title,goal,status,budget,usage,created_at,updated_at) SELECT ?,project_id,agent_id,title,goal,'queued',budget,usage,created_at,updated_at FROM tasks WHERE id=?",'fixture-queued-'+i,task);
 h.db.exec('COMMIT');}catch(e){h.db.exec('ROLLBACK');throw e;}
 assert.deepEqual(read(f).tasks.queued,group(1000));h.run("INSERT INTO tasks(id,project_id,agent_id,title,goal,status,budget,usage,created_at,updated_at) SELECT ?,project_id,agent_id,title,goal,'queued',budget,usage,created_at,updated_at FROM tasks WHERE id=?",'fixture-queued-1000',task);
 r=read(f);assert.deepEqual(r.tasks.queued,{status:'unavailable',reason:'record-limit',count:null});assert.equal(r.tasks.approval.count,1);
 h.db.exec('BEGIN');try{assert.throws(()=>read(f),/unavailable/);}finally{h.db.exec('ROLLBACK');}
});
test('strict native world/root/alias/after-read scope and no implicit runtime open, malformed date and frame refused',async t=>{
 const f=await fixture(t),{a,b,hub,h}=f;appointments(f);
 for(const args of [[],[a.id],[a.id,null],[a.id,{}],[a.id,new Proxy({},{get(){assert.fail('proxy invoked');}})],[a.id,day,true],[b.id,day]])assert.throws(()=>f.api[action](...args),/selection changed/);
 for(const date of ['2027-02-30','2027-03-14T00:00','1999-12-31','2101-01-01'])assert.throws(()=>read(f,date),/valid local calendar day/);
 f.move(b);assert.throws(()=>read(f),/selection changed/);assert.equal(hub.worlds.has(b.id),false);f.move({...a,root:b.root});assert.throws(()=>read(f),/selection changed/);f.move(a);
 const get=h.get.bind(h),all=h.all.bind(h);let queries=0;h.get=(...args)=>{queries++;return get(...args);};h.all=(...args)=>{queries++;return all(...args);};
 try{hub.worlds.set('alias',hub.worlds.get(a.id));assert.throws(()=>read(f),/retained read scope/);assert.equal(queries,0);}finally{hub.worlds.delete('alias');h.get=get;h.all=all;}
 h.get=(...args)=>{const v=get(...args);if(String(args[0]).includes('FROM settings'))f.move(b);return v;};try{assert.throws(()=>read(f),/selection changed/);}finally{h.get=get;f.move(a);}
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
 const finish=end;assert.ok(start>=0&&finish>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,finish+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.equal((await bridge.scopedCall(a.id,action,a.id,day)).appointments.count,3);await assert.rejects(bridge.call(action,a.id,day),/active world changed/);
 await assert.rejects(bridge.scopedCall(b.id,action,a.id,day));await assert.rejects(bridge.scopedCall(a.id,action,b.id,day));
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},action,[a.id,day],a.id)).error,'Invalid sender.');
});

test('actual mounted Station workday review explicit read and counts, fixed routes, forged/stale reply, held and failed Stop/Resume, accepted pause and world isolation',async t=>{
 keepGlobals(t,'window','document');const f=await fixture(t);appointments(f);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,hold=false,release,forge,holdPause=false,pauseDone,holdRefresh=false,refreshDone;
 const calls=[];
 const call=async(name,...args)=>{
  calls.push([name,...args]);
  if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  if(name==='pause'){
   if(holdPause)return new Promise((resolve,reject)=>pauseDone=ok=>{if(ok){f.active().paused=args[0];resolve(true);}else reject(Error('PRIVATE_ERROR'));});
   f.active().paused=args[0];return true;
  }
  if(name==='harnessState'&&holdRefresh)return new Promise(resolve=>refreshDone=()=>resolve(f.api[name](...args)));
  if(!f.api[name])throw Error('Unavailable fixture operation');
  const r=f.api[name](...args);
  if(name===action&&forge)return forge(r);
  if(name===action&&hold)return new Promise(resolve=>release=()=>resolve(r));
  return r;
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?workday-review-actual');
 const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Workday review quick action"]'),report=()=>section()?.querySelector('[aria-label="Recorded workday snapshot"]'),btn=(name,root=section())=>[...root.querySelectorAll('button')].find(b=>b.textContent===name),reads=()=>calls.filter(c=>c[0]===action).length;
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const launch=async()=>{document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="workdayReview"]'),'direct desktop')).click();return until(section,'workday desk');};
 const find=async()=>{const old=section();document.getElementById('finder-open').click();query.value='>DAY';query.dispatchEvent(new window.Event('input'));query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));return until(()=>section()&&section()!==old&&section(),'Finder reopen');};
 const choose=d=>{const input=section().querySelector('[aria-label="Planning local date"]');input.value=d;input.dispatchEvent(new window.Event('input'));};
 const load=async()=>{choose(day);btn('Read workday review').click();return until(report,'actual workday snapshot');};
 const held=async()=>{hold=true;release=null;btn('Read workday review').click();await until(()=>release,'held workday reply');};
 await until(()=>document.querySelector('#district-strip [data-district="nexus"]'),'nexus');
 document.querySelector('#district-strip [data-district="nexus"]').click();btn('Workday review',panel).click();const s=await until(section,'physical Nexus route');assert.equal(reads(),0);
 const before=f.h.get('SELECT total_changes() n').n;
 let r=await load();assert.match(r.textContent,/Awaiting approval task records: 1 recorded/);assert.match(r.textContent,/Pending tool approval records: 1 recorded/);assert.match(r.textContent,/Waiting workflow review records: 1 recorded/);assert.match(r.textContent,/Saved appointments: 3 recorded/);assert.doesNotMatch(r.textContent,/PRIVATE_/);
 assert.equal(f.h.get('SELECT total_changes() n').n,before);assert.equal(reads(),1);await update();assert.equal(section(),s);assert.equal(report(),r);assert.equal(reads(),1);
 const route=btn('Open task triage',r);route.click();await until(()=>panel.querySelector('[aria-label="Task triage inbox"]'),'actual task desk');assert.equal(section(),null);
 const fresh=await launch();assert.notEqual(fresh,s);route.click();assert.equal(section(),fresh);
 for(const make of [v=>({...v,worldId:'wrong'}),v=>({...v,tasks:{...v.tasks,queued:{...v.tasks.queued,count:1001}}}),v=>({...v,appointments:{...v.appointments,title:'PRIVATE_FORGED'}}),v=>({...v,approvals:{...v.approvals,tools:{status:'unavailable',reason:'invalid-time',count:0}}})]){
  forge=make;choose(day);btn('Read workday review').click();await until(()=>section().textContent.includes('Workday review unavailable'),'forged result refused');assert.equal(report(),null);assert.doesNotMatch(section().textContent,/PRIVATE_FORGED/);
 }
 forge=null;choose(day);await held();choose('2027-03-15');release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(report(),null);
 choose(day);await held();const oldRead=btn('Read workday review'),prior=section();const n=reads();await find();release();hold=false;await new Promise(r=>setTimeout(r,20));oldRead.click();assert.equal(reads(),n);assert.equal(prior.isConnected,false);assert.equal(report(),null);
 choose(day);const a=section();a.inert=true;const count=reads();btn('Read workday review').click();assert.equal(reads(),count);a.inert=false;
 const modalReport=await load(),modalRoute=btn('Open Calendar',modalReport),modalRead=btn('Read workday review'),modalCount=reads();
 document.getElementById('finder-open').click();modalRoute.click();modalRead.click();assert.equal(section(),a);assert.equal(reads(),modalCount);finder.close();
 choose('2027-03-15');modalRoute.click();assert.equal(section(),a);assert.equal(report(),null);
 choose(day);await held();document.getElementById('finder-open').click();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(report(),null);finder.close();assert.equal(btn('Read workday review').disabled,false);
 await load();holdPause=true;const stop=document.getElementById('stop');
 const press=async(ok)=>{
  const old=section(),saved=report(),retained=btn('Read workday review'),route=btn('Open Calendar',saved),count=reads();pauseDone=null;stop.click();
  assert.equal(section(),null);assert.equal(saved.isConnected,false);assert.equal(old.isConnected,false);
  await until(()=>pauseDone,'held pause ack');retained.click();route.click();assert.equal(reads(),count);assert.equal(section(),null);
  pauseDone(ok);await new Promise(r=>setTimeout(r,30));if(ok)await until(section,'new workday after acknowledgement');else assert.equal(section(),null);
 };
 await press(false);assert.equal(f.a.paused,true);await find();await load();await press(true);assert.equal(f.a.paused,false);
 await load();await press(false);assert.equal(f.a.paused,false);await find();await load();await press(true);assert.equal(f.a.paused,true);holdPause=false;
 await load();const priorPause=section();f.a.paused=false;holdRefresh=true;refreshDone=null;const pending=update();await until(()=>refreshDone,'held later harness refresh');assert.equal(section(),null);assert.equal(priorPause.isConnected,false);
 holdRefresh=false;refreshDone();await pending;await until(section,'fresh accepted pause state');
 choose(day);await held();const oldWorld=section();f.move(f.b);await update();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),null);assert.equal(oldWorld.isConnected,false);assert.doesNotMatch(panel.textContent,/Saved workday review/);
 assert.ok(calls.every(c=>!['harnessDecide','harnessWorkflowDecide','harnessWorkflowRun','harnessQueue','harnessCalendarChange','harnessTimeTrackerChange'].includes(c[0])));
});
