import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
  const a={id:'triage-a',root:tempDir('triage-a-'),paused:true},b={id:'triage-b',root:tempDir('triage-b-'),paused:true};let active=a,clock=Date.parse('2026-12-25T00:00:00Z');
  const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
  const h=hub.open(a.id,a.root,{paused:true}).harness;h.now=()=>++clock;
  const p=h.createProject({name:'Local engineering'}),p2=h.createProject({name:'Local research'});
  const agent=h.createAgent({name:'Local employee',profession:'Engineer',provider:{kind:'scripted',script:[{say:'PRIVATE_MODEL_RESULT'}]}});
  const make=(title,priority='normal',project=p)=>h.createTask({agentId:agent.id,projectId:project.id,title,goal:'PRIVATE_GOAL_DO_NOT_PROJECT',priority});
  const old=make('Old queued task','high'),wait=make('Waiting task'),failed=make('Failed task','low',p2);
  h.setStatus(wait.id,'waiting','PRIVATE_WAIT_REASON');
  h.finish(failed.id,'failed',{error:'PRIVATE_PROVIDER_ERROR',result:'PRIVATE_RESULT'});
  const recent=make('New queued task','high',p2),low=make('Low priority queued task','low');
  const done=make('Done task');h.finish(done.id,'done',{result:'PRIVATE_COMPLETED_REPORT'});
  const approve=make('Approval only');h.setStatus(approve.id,'approval');
  const running=make('Interrupted fixture');h.setStatus(running.id,'running');
  return {a,b,hub,api,h,p,p2,agent,make,old,wait,failed,recent,low,done,approve,running,active:()=>active,move:w=>{active=w;}};
}
const read=(f,filter)=>f.api.harnessTaskTriage(f.active().id,filter);
test('actual retained queued/waiting/failed tasks across projects beyond latest 50, current scope, restart recovery and zero writes',t=>{
  const f=fixture(t),{h,old,wait,failed,recent,low,running}=f;
  for(let i=0;i<55;i++){const task=f.make('Later cancelled '+i);h.cancelTask(task.id);}
  assert(!h.state().tasks.some(t=>t.id===old.id),'older queued task outside regular recent view');
  const before=h.get('SELECT total_changes() n').n;
  let q=read(f,'queued');assert.equal(q.count,3);assert.deepEqual(q.rows.map(r=>r.id),[old.id,recent.id,low.id]);
  assert.deepEqual(q.rows.map(r=>r.project),['Local engineering','Local research','Local engineering']);
  assert.equal(q.rows[0].title,old.title);assert.equal(q.rows[0].employee,f.agent.name);
  const w=read(f,'waiting'),s=read(f,'failed');
  assert.deepEqual(w.rows.map(r=>r.id),[wait.id]);assert.deepEqual(s.rows.map(r=>r.id),[failed.id]);
  assert.deepEqual(read(f,'approval').rows.map(r=>r.id),[f.approve.id]);
  assert.equal(w.rows[0].finishedAt,null);assert.equal(s.rows[0].finishedAt,h.task(failed.id).finishedAt);
  for(const r of [q,w,s]){
    assert.doesNotMatch(JSON.stringify(r),/PRIVATE_/);
    assert.equal(r.rows.some(x=>[f.done.id,f.approve.id,running.id].includes(x.id)),false);
    assert.equal(Object.keys(r.rows[0]).sort().join(','),'createdAt,employee,finishedAt,id,priority,project,title,updatedAt');
  }
  assert.equal(h.get('SELECT total_changes() n').n,before);assert.equal(f.hub.worlds.get(f.a.id).runner.paused,true);
  f.hub.close(f.a.id);assert.equal(read(f,'queued').reason,'not-open');assert.equal(f.hub.worlds.has(f.a.id),false);
  const restored=f.hub.open(f.a.id,f.a.root,{paused:true}).harness;
  assert.equal(restored.task(running.id).status,'queued','existing recovery moves running record to queue');
  q=read(f,'queued');assert.equal(q.count,4);assert(q.rows.some(x=>x.id===running.id));assert.deepEqual(read(f,'waiting').rows,w.rows);
  assert.deepEqual(read(f,'failed').rows,s.rows);
  f.move(f.b);assert.throws(()=>f.api.harnessTaskTriage(f.a.id,'queued'),/selection changed/);
  assert.equal(read(f,'queued').reason,'not-open');assert.equal(f.hub.worlds.has(f.b.id),false);
  f.move({...f.a,root:f.b.root});assert.equal(read(f,'queued').reason,'not-open');
  for(const args of [[],[f.a.id],[f.a.id,'queued','more'],[f.a.id,null],[f.a.id,'all'],[f.a.id,'approved'],[f.a.id,{}]])assert.throws(()=>f.api.harnessTaskTriage(...args),/selection changed/);
});
test('fixed limit, bounded real metadata projection, exact preview count, no corrupt affinity becoming valid data',t=>{
  const f=fixture(t),{h,old}=f;
  for(let i=0;i<25;i++)f.make('Extra queued '+i,'high');
  const q=read(f,'queued');assert.equal(q.count,28);assert.equal(q.rows.length,24);assert.equal(q.rows[0].id,old.id);
  for(const [column,bad] of [['title','x'.repeat(65536)],['title',Buffer.from([0xff])],['title','bad\u202eLabel'],['created_at','broken'],['updated_at',Buffer.alloc(65536)],['priority',3],['finished_at','bad']]){
    const saved=h.get('SELECT '+column+' v FROM tasks WHERE id=?',old.id).v;
    h.run('UPDATE tasks SET '+column+'=? WHERE id=?',bad,old.id);
    const r=read(f,'queued');assert.equal(r.status,'unavailable',column);assert.equal(r.reason,'invalid-metadata');assert.equal(r.count,null);assert.deepEqual(r.rows,[]);
    h.run('UPDATE tasks SET '+column+'=? WHERE id=?',saved,old.id);
  }
  assert.equal(read(f,'queued').count,28);
  h.run("UPDATE tasks SET title=CAST(X'ff' AS TEXT) WHERE id=?",old.id);assert.equal(read(f,'queued').reason,'invalid-metadata');
  h.run("UPDATE tasks SET title=? WHERE id=?",old.title,old.id);
  h.db.exec('PRAGMA foreign_keys=OFF');
  try{h.run("UPDATE tasks SET project_id=? WHERE id=?",'missing',old.id);assert.equal(read(f,'queued').reason,'invalid-metadata');h.run("UPDATE tasks SET project_id=? WHERE id=?",f.p.id,old.id);}
  finally{h.db.exec('PRAGMA foreign_keys=ON');}
  h.run("UPDATE agents SET name=? WHERE id=?",Buffer.alloc(65536),f.agent.id);assert.equal(read(f,'queued').reason,'invalid-metadata');
  h.run("UPDATE agents SET name=? WHERE id=?",f.agent.name,f.agent.id);
  // Synthetic malformed/huge fixture rows test fail-closed cap, not task dispatch.
  h.db.exec('BEGIN');
  try{for(let i=0;i<973;i++)h.run(`INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority)
      SELECT ?,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority FROM tasks WHERE id=?`,randomUUID(),old.id);h.db.exec('COMMIT');}catch(e){h.db.exec('ROLLBACK');throw e;}
  const n=h.get('SELECT total_changes() n').n,r=read(f,'queued');
  assert.equal(r.reason,'record-limit');assert.equal(r.count,null);assert.deepEqual(r.rows,[]);assert.equal(h.get('SELECT total_changes() n').n,n);
  assert.equal(read(f,'failed').count,1);
  h.db.exec('BEGIN');try{assert.throws(()=>read(f,'queued'),/unavailable/);}finally{h.db.exec('ROLLBACK');}
});
test('mounted Station task triage: explicit filter/read, old tasks, source desk navigation, stale replies and bound current world',async t=>{
  keepGlobals(t,'window','document');
  const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  for(let i=0;i<55;i++){const task=f.make('Later cancelled '+i);f.h.cancelTask(task.id);}
  assert(!f.h.state().tasks.some(t=>t.id===f.old.id));
  let passive,hold=null,release=null,forge=null,failed=false;
  const calls=[];
  const call=async(name,...args)=>{
    calls.push([f.active().id,name,...args]);
    if(name==='summary')return {worldId:f.active().id,worldLabel:f.active().id,projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
    if(!Object.hasOwn(f.api,name))throw Error('Unavailable fixture action');
    if(name==='harnessTaskTriage'&&failed)throw Error('PRIVATE_RAW_ERROR');
    const r=f.api[name](...args);
    if(name==='harnessTaskTriage'&&forge)return {...r,...forge};
    if(name==='harnessTaskTriage'&&hold)return new Promise(resolve=>release=()=>resolve(r));
    return r;
  };
  window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){passive=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?task-triage-actual');
  const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Task triage inbox"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label),reads=()=>calls.filter(c=>c[1]==='harnessTaskTriage').length;
  async function launch(){
    document.getElementById('desktop-open').click();
    (await until(()=>panel.querySelector('[data-launch-app="taskTriage"]'),'direct launcher')).click();
    return until(section,'triage panel');
  }
  const select=(s,value)=>{
    const el=s.querySelector('select');
    for(const option of el.options)option.removeAttribute('selected');
    [...el.options].find(o=>o.value===value).selected=true;
    el.dispatchEvent(new window.Event('change'));
  };
  const n=f.h.get('SELECT total_changes() n').n,s=await launch();
  assert.equal(reads(),0);assert.match(s.textContent,/Not read yet/);
  btn('Read retained tasks',s).click();await until(()=>s.textContent.includes('3 recorded queued tasks'),'actual queued records');
  assert.equal(s.querySelector('[data-task-triage-record]').dataset.taskTriageRecord,f.old.id);
  assert.match(s.textContent,/Old queued task.*Local engineering/);assert.doesNotMatch(s.textContent,/PRIVATE_/);
  assert.equal(f.h.get('SELECT total_changes() n').n,n);
  await passive();assert.equal(section(),s);assert.equal(reads(),1);
  select(s,'waiting');assert.doesNotMatch(s.textContent,/Old queued task/);assert.equal(reads(),1);
  btn('Read retained tasks',s).click();await until(()=>s.textContent.includes('1 recorded waiting task'),'waiting');
  assert.match(s.textContent,/Waiting task/);assert.doesNotMatch(s.textContent,/PRIVATE_WAIT_REASON/);
  hold={};btn('Read retained tasks',s).click();await until(()=>release,'held waiting read');select(s,'failed');release();hold=null;await until(()=>btn('Read retained tasks',s).getAttribute('aria-disabled')===null,'held read finished');
  assert.doesNotMatch(s.textContent,/Waiting task/);
  btn('Read retained tasks',s).click();await until(()=>s.textContent.includes('1 recorded failed task'),'failed');assert.match(s.textContent,/Failed task/);assert.doesNotMatch(s.textContent,/PRIVATE_PROVIDER_ERROR/);
  select(s,'approval');btn('Read retained tasks',s).click();await until(()=>s.textContent.includes('1 recorded approval task'),'approval-state');assert.match(s.textContent,/Approval only/);assert.match(s.textContent,/not necessarily a pending request/);select(s,'failed');
  for(const bad of [{worldId:'other'},{filter:'queued'},{count:2},{rows:[{unexpected:'PRIVATE_INJECTION'}]},{private:'PRIVATE_INJECTION'}]){
    forge=bad;btn('Read retained tasks',s).click();await until(()=>btn('Read retained tasks',s).getAttribute('aria-disabled')===null,'bad reply');
    assert.match(s.textContent,/could not be read/);assert.doesNotMatch(s.textContent,/Failed task|PRIVATE_/);
  }
  forge=null;failed=true;btn('Read retained tasks',s).click();await until(()=>btn('Read retained tasks',s).getAttribute('aria-disabled')===null,'read error');
  assert.match(s.textContent,/could not be read/);assert.doesNotMatch(s.textContent,/PRIVATE_RAW_ERROR/);failed=false;
  const oldRead=btn('Read retained tasks',s),oldNavigate=btn('Open Command Mode task board',s);
  const fresh=await launch();assert.equal(s.isConnected,false);const previous=reads();oldRead.click();oldNavigate.click();assert.equal(reads(),previous);
  btn('Open Command Mode task board',fresh).click();await until(()=>panel.textContent.includes('Task board'),'established source desk');
  assert.equal(f.h.get('SELECT total_changes() n').n,n);
  const latest=await launch();hold={};release=null;btn('Read retained tasks',latest).click();await until(()=>release,'held cross-world read');
  f.move(f.b);await passive();assert.equal(latest.isConnected,false);release();hold=null;await new Promise(r=>setTimeout(r,15));assert(!panel.textContent.includes('Old queued task'));
  const other=await launch();btn('Read retained tasks',other).click();await until(()=>other.textContent.includes('0 recorded queued tasks'),'isolated second world');
  assert(calls.every(c=>!['harnessTaskCreate','harnessCancel','harnessPriority','harnessDecide','harnessWorkflowDecide','harnessWorkflowRun','pause'].includes(c[1])));
});
test('actual main IPC/preload world and main-frame checks refuse wrong scope and arbitrary task filter',async t=>{
  const f=fixture(t),a=f.a;
  const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert(start>=0&&end>start);
  const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:a.id};let handler,bridge;
  vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(ch,fn)=>{assert.equal(ch,'liminal2d:call');handler=fn;}}});
  vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:m=>{assert.equal(m,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
  assert.equal((await bridge.scopedCall(a.id,'harnessTaskTriage',a.id,'queued')).count,3);
  await assert.rejects(bridge.call('harnessTaskTriage',a.id,'queued'),/active world changed/);
  await assert.rejects(bridge.scopedCall('other','harnessTaskTriage',a.id,'queued'),/active world changed/);
  await assert.rejects(bridge.scopedCall(a.id,'harnessTaskTriage','other','queued'),/selection changed/);
  await assert.rejects(bridge.scopedCall(a.id,'harnessTaskTriage',a.id,'all'),/selection changed/);
  assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessTaskTriage',[a.id,'queued'],a.id)).error,'Invalid sender.');
});

test('approval-state filter uses updated time not priority, bounded oldest 24 and rejects invalid retained metadata or over-cap',t=>{
 const f=fixture(t),{h}=f;
 const old=f.approve, recent=f.make('High priority approval','high');
 h.setStatus(recent.id,'approval');h.run('UPDATE tasks SET updated_at=? WHERE id=?',h.task(old.id).updatedAt+1,recent.id);
 for(let i=0;i<25;i++){const x=f.make('Later approval '+i);h.setStatus(x.id,'approval');}
 let r=read(f,'approval');assert.equal(r.count,27);assert.equal(r.rows.length,24);assert.deepEqual(r.rows.slice(0,2).map(x=>x.id),[old.id,recent.id]);
 const before=h.get('SELECT total_changes() n').n;assert.deepEqual(read(f,'approval').rows,r.rows);assert.equal(h.get('SELECT total_changes() n').n,before);
 h.run('UPDATE tasks SET finished_at=? WHERE id=?',1,old.id);assert.equal(read(f,'approval').reason,'invalid-metadata');h.run('UPDATE tasks SET finished_at=NULL WHERE id=?',old.id);
 h.run("UPDATE tasks SET title=CAST(X'ff' AS TEXT) WHERE id=?",recent.id);assert.equal(read(f,'approval').reason,'invalid-metadata');h.run('UPDATE tasks SET title=? WHERE id=?',recent.title,recent.id);
 h.db.exec('BEGIN');
 try{for(let i=0;i<974;i++)h.run(`INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority)
 SELECT ?,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at,priority FROM tasks WHERE id=?`,randomUUID(),old.id);h.db.exec('COMMIT');}catch(e){h.db.exec('ROLLBACK');throw e;}
 r=read(f,'approval');assert.deepEqual({status:r.status,reason:r.reason,count:r.count,rows:r.rows},{status:'unavailable',reason:'record-limit',count:null,rows:[]});assert.equal(read(f,'queued').count,3);assert.equal(read(f,'waiting').count,1);assert.equal(read(f,'failed').count,1);
});
