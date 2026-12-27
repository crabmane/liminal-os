'use strict';
// Real SQLite organization profiles and existing Runner/Scheduler. This synthetic
// fixture's fixed scripted output is not AI and makes no external provider call.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {OrganizationRegistry}=require('../src/core/organizations'),{Multiverse}=require('../src/core/multiverse');
const {Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),providers=require('../src/harness/providers');

test('owner-armed recurring work catches up once after restart only in its original organization, waits for exact approvals and disarms on edit',async t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-enterprise-scheduler-')));
  const registry=new OrganizationRegistry(path.join(root,'base'));
  const a=registry.create({name:'Alpha routine'}),b=registry.create({name:'Beta routine'});
  const clock={now:Date.UTC(2026,11,24,12)};
  const opened=new Set(),providerCalls=[];
  const open=id=>{
    const worlds=new Multiverse(registry.profileFor(id)),h=new Harness(path.join(worlds.active.root,'harness'),{now:()=>clock.now});
    const r=new Runner(h,{chat:async(c,req)=>{
      assert.equal(c.kind,'scripted','no external provider use');
      providerCalls.push(id);
      return providers.chat(c,req);
    }});
    const scope={worlds,h,r,close(){r.close();h.close();worlds.close();opened.delete(scope);}};
    opened.add(scope);return scope;
  };
  t.after(()=>{for(const scope of opened)scope.close();fs.rmSync(root,{recursive:true,force:true});});
  const settle=async r=>{for(let i=0;i<5;i++){await r.idle();await new Promise(ok=>setImmediate(ok));}};
  registry.select(a.id);
  let alpha=open(registry.selectedId);
  const project=alpha.h.createProject({name:'Same project name'});
  const agent=alpha.h.createAgent({name:'Same employee name',provider:{kind:'scripted',script:[
    {tool:{name:'write_file',arguments:{path:'routine.md',content:'Owner-approved scripted fixture (not AI).\n'}}},
    {say:'Scripted routine finished.'},
  ]}});
  const workflow=alpha.h.automation.create({name:'Recurring review',projectId:project.id,schedule:{every:5},steps:[
    {id:'intake',kind:'approval',prompt:'Approve this scheduled fixture run?'},
    {id:'work',kind:'agent',agentId:agent.id,goal:'Write the scripted fixture',after:['intake']},
    {id:'accept',kind:'approval',prompt:'Accept completed fixture?',after:['work']},
  ]});
  assert.deepEqual([workflow.enabled,workflow.nextRunAt],[false,null]);
  const file=path.join(project.workspace,'routine.md');
  assert.equal(alpha.r.start(),true);
  clock.now+=60*60000;alpha.r.schedule();
  assert.equal(alpha.h.automation.runs().length,0);assert.deepEqual(providerCalls,[]);
  const armed=alpha.h.automation.update(workflow.id,{enabled:true,reviewToken:workflow.reviewToken});
  assert.equal(armed.nextRunAt,clock.now+5*60000);
  // Choosing a next startup organization does not mutate this open profile.
  registry.select(b.id);clock.now=armed.nextRunAt;alpha.r.schedule();
  const first=alpha.h.automation.runs()[0];
  assert.equal(first.trigger,'schedule');assert.equal(first.status,'waiting');
  assert.equal(alpha.h.automation.waiting()[0].step,'intake');
  assert.deepEqual(alpha.h.tasks(),[]);assert.deepEqual(providerCalls,[]);
  const beta=open(registry.selectedId);
  const other=beta.h.createProject({name:project.name});
  assert.notEqual(other.id,project.id);assert.notEqual(other.workspace,project.workspace);
  assert.equal(beta.r.start(),true);
  assert.deepEqual(beta.h.automation.list(),[]);
  assert.throws(()=>beta.h.automation.get(workflow.id),/No such workflow/);
  assert.throws(()=>beta.h.automation.update(workflow.id,{enabled:true}),/No such workflow/);
  assert.throws(()=>beta.h.automation.decide(first.id,'intake','approved'),/No such workflow run/);
  assert.equal(alpha.h.automation.run(first.id).status,'waiting');
  alpha.h.automation.decide(first.id,'intake','denied');
  assert.equal(alpha.h.automation.run(first.id).status,'failed');
  assert.equal(fs.existsSync(file),false);
  assert.deepEqual(providerCalls,[]);
  // Close the original process scope. The selected Beta scope has no access to
  // the missed times, approvals, tasks or bytes while Alpha remains closed.
  alpha.close();clock.now+=3*24*60*60000;beta.r.schedule();
  assert.deepEqual(beta.h.automation.runs(),[]);assert.deepEqual(beta.h.tasks(),[]);
  assert.equal(fs.existsSync(path.join(other.workspace,'routine.md')),false);
  beta.close();registry.select(a.id);
  const reopenedRegistry=new OrganizationRegistry(registry.base);
  alpha=open(reopenedRegistry.selectedId);
  assert.equal(alpha.h.automation.get(workflow.id).enabled,true);
  assert.equal(alpha.r.start(),true);
  alpha.r.schedule();alpha.r.schedule();
  assert.equal(alpha.h.automation.runs().length,2,'one missed occurrence, not a backlog');
  const second=alpha.h.automation.runs()[0];
  assert.notEqual(second.id,first.id);assert.equal(second.status,'waiting');assert.equal(second.trigger,'schedule');
  assert.equal(alpha.h.automation.get(workflow.id).nextRunAt,clock.now+5*60000);
  alpha.h.automation.decide(second.id,'intake','approved');
  await settle(alpha.r);
  let run=alpha.h.automation.run(second.id);
  const work=run.steps.find(s=>s.id==='work');
  assert.equal(alpha.h.task(work.taskId).status,'approval');
  assert.equal(alpha.h.approvals().length,1);
  assert.equal(fs.existsSync(file),false,'workflow approval is not a tool write approval');
  const approval=alpha.h.approvals()[0];assert.equal(approval.taskId,work.taskId);
  alpha.h.decide(approval.id,'approved');
  await settle(alpha.r);
  assert.equal(fs.readFileSync(file,'utf8'),'Owner-approved scripted fixture (not AI).\n');
  assert.equal(alpha.h.automation.waiting()[0].step,'accept');
  alpha.h.automation.decide(second.id,'accept','approved');
  assert.equal(alpha.h.automation.run(second.id).status,'done');
  assert.ok(providerCalls.length>0);assert.ok(providerCalls.every(id=>id===a.id));
  assert.equal(alpha.h.usage().modelUsage.apiCost,null);
  assert.equal(alpha.h.usage().projects[project.id].tokensIn,0);
  // Changing the reviewed execution policy revokes future starts; Stop All
  // remains effective and a later resume cannot undo the revoked arm.
  alpha.r.stopAll();
  const changed=alpha.h.automation.update(workflow.id,{schedule:{every:10}});
  assert.deepEqual([changed.enabled,changed.nextRunAt],[false,null]);
  clock.now+=24*60*60000;alpha.r.schedule();alpha.r.resume();
  assert.equal(alpha.h.automation.runs().length,2);
  const final=alpha.h.automation.runs().map(r=>r.status).sort();
  assert.deepEqual(final,['done','failed']);
});
