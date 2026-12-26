import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {compareStations} from '../src/harness/automation.js';
const wait=async(fn,label)=>{for(let i=0;i<600;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
 const a={id:'comparison-a',root:tempDir('comparison-a-'),paused:true},b={id:'comparison-b',root:tempDir('comparison-b-'),paused:true};
 let active=a,resolve=()=>active;
 const hub=new HarnessHub(),api=hub.actions(()=>resolve());t.after(()=>hub.closeAll());
 const h=hub.open(a.id,a.root,{paused:true}).harness;
 const project=h.createProject({name:'PRIVATE_PROJECT'});h.createAgent({name:'PRIVATE_AGENT',profession:'Engineer',provider:{kind:'scripted',script:[{say:'not invoked'}]}});
 const steps=[{id:'gate',kind:'approval',title:'PRIVATE_REVIEW',prompt:'PRIVATE_PROMPT'},
  {id:'keep',kind:'approval',prompt:'PRIVATE_KEEP'}, {id:'removed',kind:'archive',after:['gate','keep']}];
 const w=h.automation.create({name:'PRIVATE_WORKFLOW',projectId:project.id,steps});
 const run=h.automation.start(w.id,{input:'PRIVATE_RUN_INPUT'});
 h.automation.decide(run.id,'gate','denied');assert.equal(h.automation.run(run.id).status,'failed');
 assert.deepEqual(compareStations(h,w.id,run.id,1,1).changed,[]);
 const current=h.automation.update(w.id,{steps:[steps[1],{...steps[0],prompt:'PRIVATE_CHANGED'},{id:'added',kind:'archive',after:['gate','keep']}]});
 assert.equal(current.version,2);
 return {a,b,h,hub,api,w,run,current,move:v=>active=v,setResolver:v=>resolve=v,project};
}
const args=f=>[f.a.id,f.w.id,{runId:f.run.id,currentVersion:2,runVersion:1}];
test('retained actual run remains immutable after definition edit, read-only across restart',t=>{
 const f=fixture(t),{h,hub,a,w,run,api}=f;
 const n=h.get('SELECT total_changes() n').n,old=h.get('SELECT definition FROM workflow_runs WHERE id=?',run.id).definition;
 const r=api.harnessWorkflowCompareStations(...args(f));
 assert.deepEqual(r,{format:'liminal-workflow-station-comparison/1',workflowId:w.id,runId:run.id,currentVersion:2,runVersion:1,added:['added'],removed:['removed'],changed:['gate'],orderChanged:true,worldId:a.id});
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_/);assert.equal(h.get('SELECT total_changes() n').n,n);
 assert.equal(h.get('SELECT definition FROM workflow_runs WHERE id=?',run.id).definition,old);
 assert.equal(h.automation.run(run.id).status,'failed');assert.equal(h.tasks().length,0);
 assert.equal(hub.worlds.get(a.id).runner.paused,true);
 hub.close(a.id);assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/selection changed/);assert(!hub.worlds.has(a.id));
 hub.open(a.id,a.root,{paused:true});assert.deepEqual(api.harnessWorkflowCompareStations(...args(f)),r);
});
test('stale versions, wrong run, malformed records and profile change are refused without mutations',t=>{
 const f=fixture(t),{h,w,run,api,project}=f;
 for(const a of [[f.a.id,w.id,{runId:run.id,currentVersion:1,runVersion:1}],[f.a.id,w.id,{runId:run.id,currentVersion:2,runVersion:2}],[f.a.id,w.id,{runId:project.id,currentVersion:2,runVersion:1}],[...args(f),'extra'],[f.a.id,w.id,{runId:run.id,currentVersion:2,runVersion:1,extra:1}]])assert.throws(()=>api.harnessWorkflowCompareStations(...a));
 const original=h.get('SELECT definition FROM workflow_runs WHERE id=?',run.id).definition;
 const malformed=[Buffer.from(original),'\ufeff'+original,original.replace('{"name":','{"name":"duplicate","name":'),original.replace('"kind":"approval"','"kind":"invalid"'),'x'.repeat(1024*1024+1),original.replace(project.id,'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee')];
 for(const def of malformed){
  h.run('UPDATE workflow_runs SET definition=? WHERE id=?',def,run.id);
  const n=h.get('SELECT total_changes() n').n;
  assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/unavailable/);
  assert.equal(h.get('SELECT total_changes() n').n,n);
 }
 h.run('UPDATE workflow_runs SET definition=? WHERE id=?',original,run.id);
 const current=h.get('SELECT definition FROM workflows WHERE id=?',w.id).definition;
 for(const def of [current.replace('"after":[]','"after":[{"private":"PRIVATE_BAD"}]'), current.replace('"after":[]','"after":[],"after":[]'),current.replace('"title":','"extra":"PRIVATE_BAD","title":')]){
  h.run('UPDATE workflows SET definition=? WHERE id=?',def,w.id);
  const n=h.get('SELECT total_changes() n').n;
  assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),e=>e.message==='The retained workflow station comparison is unavailable.');
  assert.equal(h.get('SELECT total_changes() n').n,n);
 }
 h.run('UPDATE workflows SET definition=? WHERE id=?',current,w.id);
 h.db.exec('BEGIN');try{assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/unavailable/);}finally{h.db.exec('ROLLBACK');}
 const other=h.createProject({name:'Other project'});
 h.automation.update(w.id,{projectId:other.id});
 assert.throws(()=>api.harnessWorkflowCompareStations(f.a.id,w.id,{runId:run.id,currentVersion:3,runVersion:1}),/unavailable/);
});
test('orphaned retained and current project references are refused in the same read transaction',t=>{
 const f=fixture(t),{h,w,run,api,project}=f,moved='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
 const original=h.get('SELECT definition FROM workflow_runs WHERE id=?',run.id).definition;
 h.db.exec('PRAGMA foreign_keys=OFF');
 try{
  h.run('UPDATE workflows SET project_id=? WHERE id=?',moved,w.id);
  h.run('UPDATE workflow_runs SET definition=? WHERE id=?',original.replace(project.id,moved),run.id);
  const n=h.get('SELECT total_changes() n').n;
  assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/unavailable/);
  assert.equal(h.get('SELECT total_changes() n').n,n);
  h.run('UPDATE workflows SET project_id=? WHERE id=?',project.id,w.id);
  h.run('UPDATE workflow_runs SET definition=? WHERE id=?',original,run.id);
 }finally{h.db.exec('PRAGMA foreign_keys=ON');}
 assert.deepEqual(api.harnessWorkflowCompareStations(...args(f)).added,['added']);
});
test('native request rejects proxy and accessor traps without evaluating or reading SQLite',t=>{
 const f=fixture(t),{h,api,a,w,run}=f,valid={runId:run.id,currentVersion:2,runVersion:1};
 let traps=0,reads=0;
 const trap=()=>{traps++;throw Error('must not run');};
 const proxy=new Proxy(valid,{get:trap,getPrototypeOf:trap,ownKeys:trap,getOwnPropertyDescriptor:trap});
 const revoked=Proxy.revocable(valid,{});revoked.revoke();
 const accessor={...valid};Object.defineProperty(accessor,'runId',{get:trap,enumerable:true});
 const hidden={...valid};Object.defineProperty(hidden,'runId',{value:run.id,enumerable:false});
 const inherited=Object.assign(Object.create({hidden:true}),valid);
 const get=h.get.bind(h);h.get=(...v)=>{reads++;return get(...v);};
 try{
  for(const data of [proxy,revoked.proxy,accessor,hidden,inherited,{...valid,[Symbol('extra')]:1},[]]){
   assert.throws(()=>api.harnessWorkflowCompareStations(a.id,w.id,data),/selection changed/);
  }
  assert.equal(traps,0);assert.equal(reads,0);
  const passive=Object.assign(Object.create(null),valid);
  assert.deepEqual(api.harnessWorkflowCompareStations(a.id,w.id,passive).added,['added']);
  assert.equal(reads,1);
 }finally{h.get=get;}
});
test('actual simultaneous physical alias and reentrant world resolver cannot read either other world or alias',t=>{
 const f=fixture(t),{h,hub,a,b,api}=f;
 const foreign=hub.open(b.id,b.root,{paused:true}).harness;
 const get=h.get.bind(h),getB=foreign.get.bind(foreign);let queries=0,foreignQueries=0;
 h.get=(...v)=>{queries++;return get(...v);};foreign.get=(...v)=>{foreignQueries++;return getB(...v);};
 let tick=0;f.setResolver(()=>tick++===0?a:b);
 assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/selection changed/);
 assert.equal(queries,0);assert.equal(foreignQueries,0);
 f.setResolver(()=>a);hub.open('alias',a.root,{paused:true});
 queries=foreignQueries=0;
 assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/scope/);
 assert.equal(queries,0);assert.equal(foreignQueries,0);
 hub.close('alias');assert.deepEqual(api.harnessWorkflowCompareStations(...args(f)).added,['added']);
 queries=foreignQueries=0;tick=0;f.setResolver(()=>tick++<2?a:b);
 assert.throws(()=>api.harnessWorkflowCompareStations(...args(f)),/selection changed/);assert.equal(queries,1);assert.equal(foreignQueries,0);
 h.get=get;foreign.get=getB;
});
test('mounted Automation Plant reads only on click, exact comparison and stale detached response ignored',async t=>{
 keepGlobals(t,'window','document');
 const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=false,release,foreign=false,transform=null,passive,active=f.a;
 const calls=[];
 const call=async(name,...v)=>{
  calls.push([name,...v]);
  if(name==='summary')return {worldId:active.id,worldLabel:active.id,projects:[],receipts:[],jobs:[],events:[],paused:active.paused};
  if(name==='pause'){active.paused=v[0];if(v[0])f.hub.stopAll();else f.hub.resume(active.id);return true;}
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  const r=f.api[name](...v);
  if(name==='harnessWorkflowCompareStations'&&hold)return new Promise(res=>release=()=>res(r));
  if(name==='harnessWorkflowCompareStations'&&foreign)return {...r,worldId:'foreign'};
  if(name==='harnessWorkflowCompareStations'&&transform)return transform(r);
  return r;
 };
 window.mall={call,scopedCall:(id,...v)=>{assert.equal(id,active.id);return call(...v);},onUpdate(fn){passive=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?workflow-comparison');
 const panel=document.getElementById('panel'),button=(label,here=panel)=>[...here.querySelectorAll('button')].find(x=>x.textContent===label);
 const count=()=>calls.filter(c=>c[0]==='harnessWorkflowCompareStations').length;
 document.getElementById('command-open').click();
 (await wait(()=>button('Open the Automation Plant (1)'),'Automation Plant route')).click();
 (await wait(()=>button('Open',panel.querySelector('[data-workflow]')??panel),'workflow')).click();
 (await wait(()=>button('Details'),'retained run')).click();
 const section=await wait(()=>panel.querySelector('[aria-label="Retained station comparison"]'),'comparison');
 assert.equal(count(),0);assert.match(section.textContent,/Not compared yet/);
 const n=f.h.get('SELECT total_changes() n').n;
 button('Compare retained run stations',section).click();
 await wait(()=>section.textContent.includes('Added stations (1): added'),'actual comparison');
 assert.match(section.textContent,/Removed stations \(1\): removed/);
 assert.match(section.textContent,/Changed stations \(1\): gate/);
 assert.match(section.textContent,/Relative order of common stations differs/);
 assert.doesNotMatch(section.textContent,/PRIVATE_/);
 assert.equal(f.h.get('SELECT total_changes() n').n,n);assert.equal(count(),1);
 foreign=true;button('Compare retained run stations',section).click();
 await wait(()=>section.textContent.includes('could not be read'),'foreign result refused');foreign=false;
 for(const alter of [r=>({...r,extra:'PRIVATE_FORGED'}),r=>({...r,added:Array(25).fill('x')}),r=>({...r,removed:['added']}),r=>({...r,changed:Array(1)}),r=>({...r,changed:'gate'}),r=>{const x={...r};delete x.orderChanged;return x;}]){
  transform=alter;button('Compare retained run stations',section).click();
  await wait(()=>section.textContent.includes('could not be read'),'malformed UI response refused');assert.doesNotMatch(section.textContent,/PRIVATE_FORGED/);
 }
 transform=null;
 const old=button('Compare retained run stations',section);hold=true;old.click();await wait(()=>release,'held read');old.click();assert.equal(count(),9);
 document.getElementById('command-open').click();
 await wait(()=>!section.isConnected,'detached');release();hold=false;
 await new Promise(r=>setTimeout(r,15));old.click();assert.equal(count(),9);
 assert(!panel.textContent.includes('Added stations (1): added'));
 // The old mounted version is no longer current after an external saved edit,
 // and cannot accidentally compare to the new version.
 (await wait(()=>button('Open the Automation Plant (1)'),'reopen Plant')).click();
 const reopened=await wait(()=>panel.querySelector('[aria-label="Retained station comparison"]'),'reopened comparison');
 f.h.automation.update(f.w.id,{description:'New saved description'});
 button('Compare retained run stations',reopened).click();await wait(()=>reopened.textContent.includes('could not be read'),'stale saved version');
 // Reopen the run at its latest saved version, then invalidate a held
 // read on pause/resume and on an accepted world switch.
 document.getElementById('command-open').click();
 (await wait(()=>button('Open the Automation Plant (1)'),'reopen latest Plant')).click();
 const latest=await wait(()=>panel.querySelector('[aria-label="Retained station comparison"]'),'latest comparison');
 hold=true;release=null;button('Compare retained run stations',latest).click();await wait(()=>release,'hold before resume');
 document.getElementById('stop').click();assert(!latest.isConnected);
 release();hold=false;await wait(()=>active.paused===false,'resume');
 const resumed=await wait(()=>panel.querySelector('[aria-label="Retained station comparison"]'),'resumed comparison');
 hold=true;release=null;button('Compare retained run stations',resumed).click();await wait(()=>release,'hold before stop');
 document.getElementById('stop').click();assert(!resumed.isConnected);
 release();hold=false;await wait(()=>active.paused===true,'stopped');
 const stopped=await wait(()=>panel.querySelector('[aria-label="Retained station comparison"]'),'stopped comparison');
 hold=true;release=null;button('Compare retained run stations',stopped).click();await wait(()=>release,'hold before world');
 f.hub.open(f.b.id,f.b.root,{paused:true});active=f.b;f.move(f.b);await passive();
 assert(!stopped.isConnected);release();hold=false;
 await new Promise(r=>setTimeout(r,15));assert(!panel.textContent.includes('Added stations (1): added'));
 assert(calls.every(c=>!['harnessWorkflowRun','harnessWorkflowDecide','harnessWorkflowSave','harnessWorkflowCancel'].includes(c[0])));
});
test('native main frame and current-world binding remains required',async t=>{
 const f=fixture(t),main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
 const start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
 let handler;const win={webContents:{mainFrame:{}}},worlds={activeId:f.a.id},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 assert.equal((await handler(event,'harnessWorkflowCompareStations',args(f),f.a.id)).value.changed[0],'gate');
 assert.match((await handler(event,'harnessWorkflowCompareStations',args(f),undefined)).error,/active world changed/);
 assert.equal((await handler({...event,senderFrame:{}},'harnessWorkflowCompareStations',args(f),f.a.id)).error,'Invalid sender.');
});

test('disabled recovery refuses ambiguous, unopened, stale and reentrant world scopes; rolls back after an inserted row', t=>{
 const f=fixture(t),{h,hub,a,b,api,w,run,project}=f;
 const req={runId:run.id,workflowId:w.id,projectId:project.id,version:run.version,name:'Recovered line'};
 const recover=(id=a.id,r=req)=>api.harnessRecoverBlueprint(id,r);
 const before=()=>[h.automation.list(),h.events.list({limit:1000}),h.tasks()];
 const snapshot=before();
 let traps=0;
 const trap=()=>{traps++;throw Error('trap');};
 const proxy=new Proxy(req,{get:trap,ownKeys:trap,getPrototypeOf:trap});
 const accessor={...req};Object.defineProperty(accessor,'name',{get:trap,enumerable:true});
 for(const bad of [proxy,accessor,{...req,[Symbol('extra')]:1},{...req,enabled:true},{...req,version:2},{...req,projectId:b.id}]){
   assert.throws(()=>recover(a.id,bad));assert.deepEqual(before(),snapshot);
 }
 assert.equal(traps,0);
 f.move(b);assert.throws(()=>recover());assert.throws(()=>recover(b.id));assert.equal(hub.worlds.has(b.id),false);f.move(a);
 hub.open('alias',a.root,{paused:true});
 assert.throws(()=>recover(),/scope/);assert.deepEqual(before(),snapshot);
 hub.close('alias');
 const foreign=hub.open(b.id,b.root,{paused:true}).harness;
 let turn=0;f.setResolver(()=>turn++===0?a:b);
 assert.throws(()=>recover(),/selection changed/);assert.deepEqual(before(),snapshot);
 f.setResolver(()=>a);
 // Force a real change of selected scope after the SQL INSERT (before commit).
 const realRun=h.run.bind(h);
 h.run=(sql,...v)=>{const result=realRun(sql,...v);if(sql.includes('INSERT INTO workflows'))f.setResolver(()=>b);return result;};
 try{assert.throws(()=>recover(),/selection changed/);}finally{h.run=realRun;f.setResolver(()=>a);}
 assert.deepEqual(before(),snapshot,'insert and pending event rolled back');
 assert.equal(foreign.automation.list().length,0);
 const copy=recover(a.id,Object.assign(Object.create(null),req));
 assert.equal(copy.enabled,false);assert.equal(copy.schedule,null);assert.equal(copy.trigger,null);assert.equal(copy.lastRun,null);
 assert.deepEqual(copy.steps,run.steps.map(({status,attempt,taskId,output,error,retryAt,startedAt,finishedAt,...step})=>step));
 assert.equal(h.automation.list().length,2);assert.equal(h.tasks().length,0);
});
