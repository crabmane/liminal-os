import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';

const until=async(fn,label)=>{for(let i=0;i<600;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
async function fixture(t){
  const a={id:'attention-a',root:tempDir('attention-a-'),paused:false},b={id:'attention-b',root:tempDir('attention-b-'),paused:true};
  let active=a;
  const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
  const h=hub.open(a.id,a.root).harness;
  const agent=h.createAgent({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted',script:[{tool:{name:'write_file',arguments:{path:'private.txt',content:'PRIVATE_TOOL_BODY'}}},{say:'done'}]}});
  const project=h.createProject({name:'PRIVATE_PROJECT'}),task=h.createTask({agentId:agent.id,projectId:project.id,title:'PRIVATE_TASK',goal:'PRIVATE_GOAL'});
  const w=h.automation.create({name:'PRIVATE_WORKFLOW',projectId:project.id,steps:[{id:'gate',kind:'approval',title:'PRIVATE_GATE',prompt:'PRIVATE_PROMPT'}]});
  const run=h.automation.start(w.id);
  assert.equal(run.status,'waiting');
  const approval=await until(()=>h.approvals()[0],'scripted tool awaits actual approval');
  hub.stopAll();a.paused=true;
  return {a,b,hub,api,h,agent,project,task,w,run,approval,active:()=>active,move:w=>active=w};
}
const read=f=>f.api.harnessApprovalAttention(f.active().id);
test('real retained tool and workflow approval records, read-only while stopped, restart and current-world isolation',async t=>{
  const f=await fixture(t),{h,api,a,b,hub,approval,run}=f;
  const changes=h.get('SELECT total_changes() n').n, r=read(f);
  assert.equal(h.get('SELECT total_changes() n').n,changes);
  assert.equal(hub.worlds.get(a.id).runner.paused,true);
  const ts=h.get('SELECT started_at at FROM workflow_steps WHERE run_id=? AND step_id=?',run.id,'gate').at;
  assert.deepEqual(r.tools,{status:'recorded',reason:null,count:1,oldestAt:approval.createdAt,newestAt:approval.createdAt});
  assert.deepEqual(r.workflows,{status:'recorded',reason:null,count:1,oldestAt:ts,newestAt:ts});
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|private\.txt/);
  for(const id of [approval.id,run.id,f.agent.id,f.project.id,f.task.id])assert(!JSON.stringify(r).includes(id));
  assert.equal(h.approval(approval.id).status,'pending');assert.equal(h.automation.run(run.id).status,'waiting');
  hub.close(a.id);
  assert.equal(read(f).reason,'not-open');assert.equal(hub.worlds.has(a.id),false);
  const reopened=hub.open(a.id,a.root,{paused:true}).harness;
  const restored=read(f);assert.deepEqual(restored.tools,r.tools);assert.deepEqual(restored.workflows,r.workflows);
  // Explicit decisions remain unchanged and the read reflects actual source transitions.
  reopened.decide(approval.id,'denied');
  reopened.automation.decide(run.id,'gate','denied');
  const cleared=read(f);for(const g of [cleared.tools,cleared.workflows])assert.deepEqual(g,{status:'recorded',reason:null,count:0,oldestAt:null,newestAt:null});
  f.move(b);assert.throws(()=>api.harnessApprovalAttention(a.id),/world changed/);
  assert.equal(read(f).reason,'not-open');assert.equal(hub.worlds.has(b.id),false);
  f.move({...a,root:b.root});assert.equal(read(f).reason,'not-open');
  for(const args of [[],[null],[{}],[a.id,'extra']])assert.throws(()=>api.harnessApprovalAttention(...args),/world changed/);
});
test('bounds and malformed recorded timestamps fail unavailable, not a fabricated total',async t=>{
  const f=await fixture(t),{h,approval,run}=f;
  for(const invalid of ['x'.repeat(65536),Buffer.alloc(65536),-1,8640000000000001,1.5]){
    h.run('UPDATE approvals SET created_at=? WHERE id=?',invalid,approval.id);
    const r=read(f);assert.deepEqual(r.tools,{status:'unavailable',reason:'invalid-time',count:null,oldestAt:null,newestAt:null});assert.equal(r.workflows.count,1);
  }
  h.run('UPDATE approvals SET created_at=? WHERE id=?',approval.createdAt,approval.id);
  const changes=h.get('SELECT total_changes() n').n;h.db.exec('BEGIN');
  try{assert.throws(()=>read(f),/unavailable/);}finally{h.db.exec('ROLLBACK');}
  assert.equal(h.get('SELECT total_changes() n').n,changes);
  h.run('UPDATE workflow_steps SET started_at=NULL WHERE run_id=?',run.id);
  assert.equal(read(f).workflows.reason,'invalid-time');
  h.run('UPDATE workflow_steps SET started_at=0 WHERE run_id=?',run.id);
  // Deliberately malformed many rows exercise the fixed record cap; these
  // synthetic rows are not claimed as workflow execution evidence.
  for(let i=0;i<1000;i++)h.run("INSERT INTO workflow_steps(run_id,step_id,status,started_at) VALUES(?,?,'waiting',?)",run.id,'fixture'+i,i);
  const before=h.get('SELECT total_changes() n').n;
  assert.deepEqual(read(f).workflows,{status:'unavailable',reason:'record-limit',count:null,oldestAt:null,newestAt:null});
  assert.equal(h.get('SELECT total_changes() n').n,before);
});
test('actual mounted Station: explicit read, fixed desk routes, passive refresh, pending/error and world invalidation',async t=>{
  keepGlobals(t,'window','document');
  const f=await fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const calls=[];let passive,hold,release,fail=false,foreign=false;
  const call=async(name,...args)=>{
    calls.push([f.active().id,name,...args]);
    if(name==='summary')return {worldId:f.active().id,worldLabel:f.active().id,projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
    if(!Object.hasOwn(f.api,name))throw Error('Unavailable fixture action');
    if(name==='harnessApprovalAttention'&&fail)throw Error('PRIVATE_ERROR');
    const r=f.api[name](...args);
    if(name==='harnessApprovalAttention'&&foreign)return {...r,worldId:'other'};
    if(name==='harnessApprovalAttention'&&hold)return new Promise(resolve=>release=()=>resolve(r));
    return r;
  };
  window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){passive=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?approval-attention-actual');
  const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Approval attention inbox"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label),reads=()=>calls.filter(c=>c[1]==='harnessApprovalAttention').length;
  async function launch(){
    document.getElementById('desktop-open').click();
    const b=await until(()=>panel.querySelector('[data-launch-app="approvalAttention"]'),'direct app launcher');b.click();
    return until(section,'inbox');
  }
  const s=await launch();assert.equal(reads(),0);assert.match(s.textContent,/Not read yet/);
  const n=f.h.get('SELECT total_changes() n').n;
  btn('Read approval attention',s).click();await until(()=>s.textContent.includes('2 recorded items across both queues'),'real snapshot');
  assert.equal(reads(),1);assert.equal(f.h.get('SELECT total_changes() n').n,n);assert.doesNotMatch(s.textContent,/PRIVATE_/);
  await passive();assert.equal(section(),s);assert.equal(reads(),1);
  fail=true;btn('Read approval attention',s).click();await until(()=>s.textContent.includes('could not be read'),'generic error');
  assert.doesNotMatch(s.textContent,/2 recorded items|PRIVATE_ERROR/);fail=false;
  foreign=true;btn('Read approval attention',s).click();await until(()=>s.textContent.includes('could not be read'),'foreign result refused');foreign=false;
  const oldRead=btn('Read approval attention',s),oldRoute=btn('Review exact tool requests in Command Mode',s);
  hold=true;oldRead.click();await until(()=>release,'held read');oldRead.click();assert.equal(reads(),4);
  const next=await launch();assert.notEqual(next,s);release();hold=false;await new Promise(r=>setTimeout(r,10));
  assert.match(next.textContent,/Not read yet/);oldRead.click();oldRoute.click();assert.equal(reads(),4);
  btn('Review exact workflow requests in Automation Plant',next).click();
  await until(()=>panel.textContent.includes('Waiting for you (1)'),'native source review desk');
  assert.ok(f.h.automation.run(f.run.id).status==='waiting');
  const latest=await launch();hold=true;release=null;btn('Read approval attention',latest).click();await until(()=>release,'held second world read');
  f.move(f.b);await passive();assert.equal(latest.isConnected,false);
  release();hold=false;await new Promise(r=>setTimeout(r,10));assert(!panel.textContent.includes('2 recorded items across both queues'));
  // Refresh initializes the new world's normal shell, not the inbox itself.
  const other=await launch();btn('Read approval attention',other).click();await until(()=>other.textContent.includes('0 recorded items across both queues'),'other world isolated');
  assert(calls.every(c=>!['harnessDecide','harnessWorkflowDecide','harnessWorkflowRun','harnessQueue','pause'].includes(c[1])));
});

test('actual native preload and main boundary accepts only active main frame and exact world',async t=>{
  const f=await fixture(t),a=f.a;
  const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
  assert.ok(start>=0&&end>start);
  const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:a.id};let handler,bridge;
  vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(ch,fn)=>{assert.equal(ch,'liminal2d:call');handler=fn;}}});
  vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:m=>{assert.equal(m,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
  assert.equal((await bridge.scopedCall(a.id,'harnessApprovalAttention',a.id)).tools.count,1);
  await assert.rejects(bridge.call('harnessApprovalAttention',a.id),/active world changed/);
  await assert.rejects(bridge.scopedCall('other','harnessApprovalAttention',a.id),/active world changed/);
  await assert.rejects(bridge.scopedCall(a.id,'harnessApprovalAttention','other'),/world changed/);
  await assert.rejects(bridge.scopedCall(a.id,'harnessApprovalAttention',a.id,'extra'),/world changed/);
  assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessApprovalAttention',[a.id],a.id)).error,'Invalid sender.');
});

test('owner-only workflow gate without agents remains reviewable through actual inbox; no automatic decision or draft',async t=>{
  keepGlobals(t,'window','document');
  const world={id:'owner-only-gate',root:tempDir('attention-no-agent-'),paused:true};
  const hub=new HarnessHub(),api=hub.actions(()=>world);t.after(()=>hub.closeAll());
  const h=hub.open(world.id,world.root,{paused:true}).harness;
  const project=h.createProject({name:'Owner-only project'});
  const wf=h.automation.create({name:'Owner-only workflow',projectId:project.id,steps:[{id:'gate',kind:'approval',title:'Owner review',prompt:'Review this exact local gate'}]});
  const run=h.automation.start(wf.id);assert.equal(run.status,'waiting');assert.equal(h.agents().length,0);
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const calls=[];
  const call=async(name,...args)=>{
    calls.push([name,...args]);
    if(name==='summary')return {worldId:world.id,worldLabel:world.id,projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
    if(!Object.hasOwn(api,name))throw Error('Unavailable fixture action');
    return api[name](...args);
  };
  window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,world.id);return call(...args);},onUpdate(){},onHarness(){}};
  await import('../src/ui/app.mjs?approval-attention-owner-only');
  const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Approval attention inbox"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label);
  async function open(){
    document.getElementById('desktop-open').click();
    (await until(()=>panel.querySelector('[data-launch-app="approvalAttention"]'),'launcher')).click();
    const inbox=await until(section,'inbox');
    btn('Read approval attention',inbox).click();
    await until(()=>inbox.textContent.includes('1 recorded items across both queues'),'one actual gate');
    btn('Review exact workflow requests in Automation Plant',inbox).click();
    return until(()=>panel.querySelector('[data-gate]'),'owner-only gate exposed');
  }
  const before=h.get('SELECT total_changes() n').n,gate=await open();
  assert.equal(h.get('SELECT total_changes() n').n,before);assert.equal(h.automation.run(run.id).status,'waiting');
  assert.match(gate.textContent,/Owner-only workflow · Owner review/);assert.match(gate.textContent,/Review this exact local gate/);
  assert(btn('Approve',gate)&&btn('Deny',gate));assert.equal(btn('Inspect run',gate),undefined);
  assert.equal(panel.querySelector('.automation-new'),null);assert.equal(btn('Create workflow'),undefined);
  const staleDeny=btn('Deny',gate),fresh=await open();assert.equal(gate.isConnected,false);
  staleDeny.click();assert.equal(h.automation.run(run.id).status,'waiting');assert(!calls.some(c=>c[0]==='harnessWorkflowDecide'));
  btn('Deny',fresh).click();
  await until(()=>h.automation.run(run.id).status==='failed','explicit deny reaches existing engine');
  await until(()=>!panel.querySelector('[data-gate]'),'gate cleared');
  assert.deepEqual(calls.filter(c=>c[0]==='harnessWorkflowDecide'),[['harnessWorkflowDecide',run.id,'gate','denied']]);
  assert.equal(h.tasks().length,0);assert.equal(h.agents().length,0);assert.equal(h.automation.list().length,1);
  assert.equal(api.harnessApprovalAttention(world.id).workflows.count,0);
});
