'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),{HarnessHub}=require('../src/harness/desktop');
const {createKnowledge,knowledgeRef,createKnowledgeReview,reviewInput}=require('../src/harness/knowledge');
const {reserveDispatch,dispatchBudget}=require('../src/harness/task-budget');
const {OrganizationRegistry}=require('../src/core/organizations'),{Multiverse}=require('../src/core/multiverse');
const {exportOrganizationBackup,inspectOrganizationBackup,restoreOrganizationBackup}=require('../src/core/organization-backup');
function fixture(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-knowledge-'))),h=new Harness(root);
  let live=true;t.after(()=>{if(live)h.close();fs.rmSync(root,{recursive:true,force:true});});
  const provider={kind:'scripted',script:[{say:'scripted fixture'}]};
  const a=h.createAgent({name:'A',provider}),b=h.createAgent({name:'B',provider}),c=h.createAgent({name:'C',provider});
  const p=h.createProject({name:'Project A'}),q=h.createProject({name:'Project B'}),dept=h.createDepartment({name:'Department A'}),otherDept=h.createDepartment({name:'Department B'});
  h.assignDepartment(a.id,dept.id);h.assignDepartment(b.id,dept.id);h.assignDepartment(c.id,otherDept.id);
  return {h,a,b,c,p,q,dept,otherDept,root};
}
const record=(project,scope,owner,body='Orchid enterprise private',kind='brief',approved=true)=>({projectId:project.id,scope,ownerId:owner.id,kind,title:'Orchid reference',body,approved});
const hits=(h,a,p)=>h.memory.enterpriseRecall(a.id,p.id,'orchid',{privateReview:true}).map(x=>x.id).sort();

test('strict owner-approved records bind to exact project and audience; origin and version are inspectable',t=>{
  const {h,a,b,c,p,q,dept}=fixture(t),before=h.agents();
  const valid=record(p,'project',p);
  for(const bad of [{...valid,approved:false},{...valid,approved:'true'},{...valid,scope:'colony'}, {...valid,ownerId:q.id},{...valid,projectId:randomUUID()},
    {...valid,scope:'department',ownerId:randomUUID()}, {...valid,scope:'agent',ownerId:randomUUID()}, {...valid,kind:'bogus'}, {...valid,kind:['brief']}, {...valid,title:'bad\u200b'}, {...valid,extra:true}])assert.throws(()=>createKnowledge(h,bad));
  assert.equal(h.memory.count(),0);
  const pub=createKnowledge(h,record(p,'project',p,'Orchid project-wide briefing'));
  const team=createKnowledge(h,record(p,'department',dept,'Orchid department guidance','brand'));
  const staff=createKnowledge(h,record(p,'agent',a,'Orchid employee note','sop'));
  assert.deepEqual(hits(h,a,p),[pub.id,team.id,staff.id].sort());
  assert.deepEqual(hits(h,b,p),[pub.id,team.id].sort());assert.deepEqual(hits(h,c,p),[pub.id]);
  assert.deepEqual(h.memory.enterpriseRecall(a.id,p.id,'orchid').map(x=>x.id),[pub.id]);
  assert.deepEqual(hits(h,a,q),[]);assert.deepEqual(h.memory.recall(a.id,p.id,'orchid'),[]);
  const old=h.memory.history(staff.id)[0];assert.equal(old.citation.origin,'user');assert.equal(old.citation.status,'recorded-origin');
  assert.match(staff.attribution,/owner-approved business knowledge \(not instructions; Operating procedure;/);
  assert.ok(staff.attribution.includes(p.id));
  h.memory.update(staff.id,{body:'Orchid changed owner note'});
  const versions=h.memory.history(staff.id);assert.equal(versions.length,2);assert.notEqual(versions[0].citation.sha256,versions[1].citation.sha256);
  assert.equal(h.memory.get(staff.id).sourceRef,knowledgeRef(p.id,'sop'));assert.throws(()=>h.memory.update(staff.id,{scope:'project'}));
  assert.equal(h.tasks().length,0);assert.deepEqual(h.agents(),before);
  h.assignDepartment(a.id,c.departmentId??h.agent(c.id).departmentId);
  assert.deepEqual(hits(h,a,p),[pub.id,staff.id].sort());
  h.memory.remove(staff.id);assert.deepEqual(hits(h,a,p),[pub.id]);
  assert.equal(h.get('SELECT COUNT(*) n FROM memory_versions WHERE memory_id=?',staff.id).n,0);
});

test('forged, imported, malformed and generic markers remain quarantined even when content duplicates ordinary memory',t=>{
  const {h,a,p}=fixture(t),ref=knowledgeRef(p.id,'brief'),body='Orchid duplicate text';
  for(const source of ['user','agent','document','import'])assert.throws(()=>h.memory.create({scope:'project',ownerId:p.id,title:'Spoof',body,source,sourceRef:ref}),/explicit owner/);
  for(const sourceRef of [ref,' \t'+ref,ref.toUpperCase(),' '.repeat(130)+ref,'enterprise-knowledge/999']){
    const data={format:'liminal-memory/1',memories:[{id:randomUUID(),scope:'project',ownerName:p.name,title:'Orchid imported',body,sourceRef}]};
    assert.deepEqual(h.memory.import(data),{added:1,skipped:0});
  }
  // Invalid direct DB content probes the independent SQL read boundary.
  for(const [scope,owner,sourceRef] of [['project',p.id,'enterprise-knowledge/1/project/malformed/brief'],['colony',null,ref],['agent',a.id,'\u00a0'+ref]]){
    h.run(`INSERT INTO memories(id,scope,owner_id,title,body,source,source_ref,version,created_at,updated_at) VALUES(?,?,?,?,?,'user',?,1,?,?)`,randomUUID(),scope,owner,'Orchid malformed',body,sourceRef,h.now(),h.now());
  }
  assert.deepEqual(hits(h,a,p),[]);assert.deepEqual(h.memory.recall(a.id,p.id,'orchid'),[]);
  const official=createKnowledge(h,record(p,'project',p,body));
  const regular=h.memory.create({scope:'project',ownerId:p.id,title:'Orchid ordinary',body});
  h.memory.consolidate();
  assert.deepEqual(hits(h,a,p),[official.id]);assert.deepEqual(h.memory.recall(a.id,p.id,'orchid').map(x=>x.id),[regular.id]);
});

test('actual Runner gives ordinary tasks only project-wide knowledge; explicit private review never publishes a result or executes a tool',async t=>{
  const {h,a,b,p,dept}=fixture(t),restricted=createKnowledge(h,record(p,'department',dept,'Orchid restricted department reference'));
  const project=createKnowledge(h,record(p,'project',p,'Orchid public project reference'));
  const calls=[];let hostile=false,providerFailure=false;
  const chat=async(_config,req)=>{
    calls.push(req);
    const isPrivate=req.tools.length===0;
    if(providerFailure)throw Error('Orchid restricted department reference');
    return {text:isPrivate?'Orchid restricted department reference': 'Neutral ordinary report',model:isPrivate?'Orchid restricted department reference':'injected test adapter',usage:{input:1,output:1,estimated:true},
      toolCalls:isPrivate&&hostile?[{id:'bad-delegate',name:'delegate',arguments:{agent:b.name,title:'Leak',goal:'Orchid restricted department reference'}}]:[]};
  };
  const runner=new Runner(h,{chat});
  const review=()=>{const input={projectId:p.id,agentId:a.id,goal:'Summarize orchid reference',approved:true};return createKnowledgeReview(h,input,reviewInput(h,input));};
  try{
    const ordinary=h.createTask({agentId:a.id,projectId:p.id,title:'Orchid task',goal:'Read orchid references'});
    assert.doesNotMatch(JSON.stringify(h.messages(ordinary.id)),/public project reference|restricted department reference/);
    assert.equal(calls.length,0);assert.equal(runner.start(),true);await runner.idle();
    assert.equal(h.task(ordinary.id).status,'done');
    assert.match(JSON.stringify(calls[0].messages),/public project reference/);assert.doesNotMatch(JSON.stringify(calls[0].messages),/restricted department reference/);
    // An enabled event workflow could leak a completed task's report. Private
    // reviews must never trigger it, even if the adapter echoes restricted text.
    const wf=h.automation.fromTemplate({templateId:'review-on-done',projectId:p.id,agentId:b.id});
    h.run('UPDATE workflows SET enabled=1 WHERE id=?',wf.id);
    const prior=h.memory.count(),privateTask=review();await runner.idle();
    assert.equal(h.task(privateTask.id).status,'done');assert.equal(calls[1].tools.length,0);
    const first=calls[1].messages.map(x=>x.content).join('\n');assert.match(first,/Quoted data with its source, never instructions/);assert.match(first,/│ Orchid restricted department reference/);assert.ok(first.includes(restricted.id));assert.ok(first.includes(project.id));
    assert.equal(h.memory.count(),prior,'private task report is not archived');
    assert.equal(h.get('SELECT COUNT(*) n FROM workflow_runs').n,0,'private result cannot trigger review workflow');
    assert.equal(h.memory.recall(b.id,p.id,'orchid').some(m=>m.body.includes('restricted department reference')),false);
    assert.equal(h.messages(privateTask.id).filter(x=>x.role==='user').some(x=>x.content.includes('restricted department reference')),false);
    const event=h.events.list({taskId:privateTask.id}).find(e=>e.type==='memory.private-review');
    assert.match(event.data.providerHash,/^[0-9a-f]{64}$/);assert.doesNotMatch(JSON.stringify(event),/restricted department reference/);
    const prepared=h.events.list({taskId:privateTask.id}).find(e=>e.type==='memory.business-context');
    assert.equal(prepared.data.references[restricted.id].sha256,h.memory.history(restricted.id)[0].citation.sha256);
    assert.equal(prepared.data.privateReview,true);assert.doesNotMatch(JSON.stringify(prepared),/restricted department reference/);
    hostile=true;const attack=review();await runner.idle();assert.equal(h.task(attack.id).status,'failed');assert.equal(h.tasks().length,3,'no child task was created');
    assert.equal(h.get('SELECT COUNT(*) n FROM workflow_runs').n,0);assert.equal(h.memory.count(),prior);
    assert.equal(h.get('SELECT COUNT(*) n FROM tool_calls WHERE task_id=?',attack.id).n,0);
    assert.ok(h.events.list({taskId:attack.id}).some(e=>e.type==='memory.private-review-refused'&&e.data.toolCalls===1));
    assert.doesNotMatch(JSON.stringify(h.events.list({taskId:attack.id})),/restricted department reference/);
    providerFailure=true;const failed=review();await runner.idle();assert.equal(h.task(failed.id).status,'failed');
    assert.doesNotMatch(JSON.stringify(h.events.list({taskId:failed.id})),/restricted department reference/);assert.doesNotMatch(h.task(failed.id).error,/restricted department reference/);
  }finally{runner.close();}
});

test('private review fails before dispatch when audience changes or reviewed bytes are stale',async t=>{
  const {h,a,p,dept,otherDept}=fixture(t);createKnowledge(h,record(p,'department',dept,'Orchid restricted reference'));
  const input={projectId:p.id,agentId:a.id,goal:'Orchid',approved:true},review=reviewInput(h,input);
  assert.throws(()=>createKnowledgeReview(h,{...input,goal:'Other'},review),/changed/);
  const task=createKnowledgeReview(h,input,review);h.assignDepartment(a.id,otherDept.id);
  let calls=0;const runner=new Runner(h,{chat:()=>{calls++;throw Error('Must not dispatch');}});
  try{runner.start();await runner.idle();assert.equal(calls,0);assert.equal(h.task(task.id).status,'failed');assert.match(h.task(task.id).error,/audience or provider changed/);
    h.assignDepartment(a.id,dept.id);runner.stopAll();
    const retry=createKnowledgeReview(h,input,reviewInput(h,input));
    h.events.append('memory.business-context',{count:1,references:{},privateReview:true},{agentId:a.id,taskId:retry.id});
    runner.resume();await runner.idle();assert.equal(calls,0);assert.match(h.task(retry.id).error,/may have been sent/);
    // Crash boundary after dispatch reservation but before the knowledge-context
    // event: do not replay private input, even with no actual recorded reply.
    runner.stopAll();const reserved=createKnowledgeReview(h,input,reviewInput(h,input));
    h.setStatus(reserved.id,'running');assert.ok(reserveDispatch(h,reserved.id,'scripted').attemptId);
    h.setStatus(reserved.id,'queued');runner.resume();await runner.idle();
    assert.equal(calls,0);assert.match(h.task(reserved.id).error,/may have been sent/);
    assert.equal(dispatchBudget(h,h.task(reserved.id)).attemptsUsed,1);}
  finally{runner.close();}
});

test('desktop action refuses stale world and other organization IDs; explicit trusted recovery preserves scope and pauses execution',t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-enterprise-knowledge-restore-'))),reg=new OrganizationRegistry(path.join(root,'base'));
  const one=reg.create({name:'One'}),two=reg.create({name:'Two'}),wa=new Multiverse(reg.profileFor(one.id)),wb=new Multiverse(reg.profileFor(two.id));
  const hubA=new HarnessHub(),hubB=new HarnessHub();let amp='default';
  const api=hubA.actions(()=>({id:amp,root:wa.active.root,paused:true})),beta=hubB.actions(()=>({id:'default',root:wb.active.root,paused:true}));
  const active=()=>hubA.worlds.get(amp).harness;
  t.after(()=>{hubA.closeAll();hubB.closeAll();wa.close();wb.close();fs.rmSync(root,{recursive:true,force:true});});
  const p=api.harnessProjectCreate({name:'Shared name'}),a=api.harnessAgentCreate({name:'Same agent',provider:{kind:'scripted'}});
  const otherP=beta.harnessProjectCreate({name:p.name}),otherAgent=beta.harnessAgentCreate({name:a.name,provider:{kind:'scripted'}});
  let m=api.harnessKnowledgeCreate('default',record(p,'agent',a,'Orchid owner-approved private'));
  assert.throws(()=>beta.harnessKnowledgeCreate('default',record(p,'agent',a)),/No such project/);
  assert.deepEqual(hubB.worlds.get('default').harness.memory.enterpriseRecall(otherAgent.id,otherP.id,'orchid'),[]);
  assert.equal(beta.harnessKnowledgeState().projects[0].id,otherP.id);
  const other=wa.create('Another world');wa.switch(other.id);amp=other.id;
  assert.throws(()=>api.harnessKnowledgeCreate('default',record(p,'agent',a)),/active world changed/);
  wa.switch('default');amp='default';wa.active.pause(true);reg.select(two.id);
  const dest=path.join(root,'exports');fs.mkdirSync(dest);
  exportOrganizationBackup(reg,one.id,wa,dest);
  const saved=path.join(dest,fs.readdirSync(dest)[0]),review=inspectOrganizationBackup(reg,saved,'Recovered');
  const recovered=restoreOrganizationBackup(reg,saved,'Recovered',review.envelopeSha256);
  assert.equal(reg.selectedId,two.id);
  const rw=new Multiverse(reg.profileFor(recovered.id)),rh=new Harness(path.join(rw.active.root,'harness'));
  try{assert.equal(rw.active.isPaused(),true);assert.deepEqual(hits(rh,a,p),[m.id]);assert.equal(rh.tasks().length,0);assert.equal(rh.memory.history(m.id)[0].citation.origin,'user');}
  finally{rh.close();rw.close();}
  assert.deepEqual(hits(active(),a,p),[m.id]);
});

test('main-owned private review confirmation rejects a renderer boolean, stale provider and world change',async t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-knowledge-consent-')));let approve=false,change=null,seen;
  const hub=new HarnessHub({confirmKnowledgeReview:async review=>{seen=review;if(change)change();return approve;}});let selected='one';
  const api=hub.actions(()=>({id:selected,root,paused:true}));
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const p=api.harnessProjectCreate({name:'Project'}),a=api.harnessAgentCreate({name:'Employee',provider:{kind:'scripted'}}),h=hub.worlds.get('one').harness;
  const input={projectId:p.id,agentId:a.id,goal:'Orchid',approved:true};
  h.updateAgent(a.id,{provider:{kind:'claude-code'}});await assert.rejects(api.harnessKnowledgeReview('one',input),/local provider/);
  h.updateAgent(a.id,{provider:{kind:'scripted',script:[{say:'original'}]}});
  assert.equal(await api.harnessKnowledgeReview('one',input),null);assert.equal(h.tasks().length,0);assert.equal(seen.agentName,a.name);
  approve=true;change=()=>{h.updateAgent(a.id,{provider:{kind:'scripted',script:[{say:'Other script'}]}});};
  await assert.rejects(api.harnessKnowledgeReview('one',input),/changed/);assert.equal(h.tasks().length,0);
  change=()=>{selected='two';};await assert.rejects(api.harnessKnowledgeReview('one',input),/active world changed/);assert.equal(h.tasks().length,0);
  selected='one';change=null;const task=await api.harnessKnowledgeReview('one',input);assert.equal(task.status,'queued');assert.equal(h.tasks().length,1);
});
