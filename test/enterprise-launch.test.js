'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),{HarnessHub}=require('../src/harness/desktop');
const {previewLaunch,saveLaunch}=require('../src/harness/launch-plan');
const settle=async r=>{for(let i=0;i<4;i++){await r.idle();await new Promise(ok=>setImmediate(ok));}};
test('deterministic launch plan preview, exact disabled save and actual scripted workflow artifacts',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'launch-planner-')),h=new Harness(dir),r=new Runner(h);
  t.after(()=>{r.close();h.close();fs.rmSync(dir,{recursive:true,force:true});});
  const p=h.createProject({name:'Local launch'}),input={name:'Launch draft',projectId:p.id,objective:'A local sample launch'};
  const files={research:'research.md',campaign:'campaign.md',website:'index.html',review:'review.md'};
  for(const [role,file] of Object.entries(files))input[role]=h.createAgent({name:role,provider:{kind:'scripted',script:[{tool:{name:'write_file',arguments:{path:file,content:'Scripted test fixture '+role}}},{say:'Scripted fixture complete'}]}}).id;
  const plan=previewLaunch(h,input);
  assert.deepEqual(previewLaunch(h,input),plan);assert.equal(h.automation.list().length,0);assert.equal(h.tasks().length,0);
  assert.throws(()=>previewLaunch(h,{...input,objective:'{{input}}'}));assert.throws(()=>previewLaunch(h,{...input,trigger:{on:'task.done'}}));assert.throws(()=>previewLaunch(h,{...input,website:'other'}));
  assert.throws(()=>saveLaunch(h,{...input,objective:'changed'},plan.fingerprint),/changed/);
  const w=saveLaunch(h,input,plan.fingerprint);
  assert.equal(w.enabled,false);assert.equal(w.schedule,null);assert.equal(w.trigger,null);assert.equal(h.automation.runs().length,0);assert.equal(h.tasks().length,0);
  r.start();let run=h.automation.start(w.id);assert.equal(run.steps[0].status,'waiting');assert.equal(h.tasks().length,0);
  h.automation.decide(run.id,'intake','approved');
  for(const [role,file] of Object.entries(files)){
    await settle(r);run=h.automation.run(run.id);
    const step=run.steps.find(s=>s.id===role);assert.ok(step.taskId);
    const pending=h.approvals();assert.equal(pending.length,1);assert.equal(pending[0].taskId,step.taskId);
    assert.equal(fs.existsSync(path.join(p.workspace,file)),false);h.decide(pending[0].id,'approved');
    await settle(r);assert.equal(fs.readFileSync(path.join(p.workspace,file),'utf8'),'Scripted test fixture '+role);
  }
  run=h.automation.run(run.id);assert.equal(run.steps.find(s=>s.id==='accept').status,'waiting');
  h.automation.decide(run.id,'accept','approved');assert.equal(h.automation.run(run.id).status,'done');
  assert.equal(h.tasks().length,4);
});
test('desktop save requires native approval, exact preview hash and current world',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'launch-native-'));let worldId='one',allow=false,change=null;
  const hub=new HarnessHub({confirmLaunchPlan:async()=>{if(change)change();return allow;}}),api=hub.actions(()=>({id:worldId,root:dir,paused:true}));
  t.after(()=>{hub.closeAll();fs.rmSync(dir,{recursive:true,force:true});});
  const p=api.harnessProjectCreate({name:'Project'}),a=api.harnessAgentCreate({name:'Employee',provider:{kind:'scripted'}});
  const input={name:'Launch',projectId:p.id,objective:'Local draft',research:a.id,campaign:a.id,website:a.id,review:a.id};
  const plan=api.harnessLaunchPreview('one',input),h=hub.worlds.get('one').harness;
  assert.equal(await api.harnessLaunchSave('one',input,plan.fingerprint),null);assert.equal(h.automation.list().length,0);
  allow=true;change=()=>{worldId='two';};await assert.rejects(api.harnessLaunchSave('one',input,plan.fingerprint),/world changed/);
  worldId='one';change=()=>h.updateAgent(a.id,{name:'Changed'});await assert.rejects(api.harnessLaunchSave('one',input,plan.fingerprint),/changed/);
  assert.equal(h.automation.list().length,0);change=null;const next=api.harnessLaunchPreview('one',input);
  const saved=await api.harnessLaunchSave('one',input,next.fingerprint);assert.equal(saved.enabled,false);assert.equal(h.tasks().length,0);
});
