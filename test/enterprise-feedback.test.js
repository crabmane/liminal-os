'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {Harness}=require('../src/harness');
const {createFeedback,listFeedback}=require('../src/harness/feedback');
const {FEEDBACK_GENERAL,FEEDBACK_PROJECT_PREFIX}=require('../src/harness/memory');

function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-coaching-'));
  let h=new Harness(dir);
  t.after(()=>{h.close();fs.rmSync(dir,{recursive:true,force:true});});
  const a=h.createAgent({name:'Ada',profession:'Architect',provider:{kind:'scripted',script:[{say:'Local test fixture'}]}});
  const b=h.createAgent({name:'Bo',profession:'Architect',provider:{kind:'scripted',script:[{say:'Local test fixture'}]}});
  const p=h.createProject({name:'Project A'}),q=h.createProject({name:'Project B'});
  return {get h(){return h;},a,b,p,q,reopen(){h.close();h=new Harness(dir);return h;}};
}
const input=(agentId,projectId,body='Orchid coaching: local owner correction')=>({
  agentId,projectId,title:'Orchid coaching',body,approved:true});
const search=(h,a,p)=>h.memory.recall(a.id,p.id,'orchid',{limit:20});
const secret='sk-'+'a1B2c3D4e5F6g7H8i9J0k1L2m3';

test('owner approval, strict inputs and exact scope are required; no tasks or permission changes',t=>{
  const {h,a,p}=fixture(t);
  const before=h.agent(a.id);
  for(const bad of [
    {...input(a.id,p.id),approved:false},
    {...input(a.id,p.id),approved:'true'},
    {...input(a.id,p.id),extra:'secret'},
    {...input(a.id,p.id),projectId:undefined},
    {...input(a.id,p.id),projectId:'../all'},
    {...input(a.id,p.id),projectId:randomUUID()},
    {...input(randomUUID(),p.id)},
    {...input(a.id,p.id),title:'x'.repeat(121)},
    {...input(a.id,p.id),body:'x'.repeat(8001)},
    {...input(a.id,p.id),title:'bad\u200b'},
    {...input(a.id,p.id),body:'bad\u0000'}
  ])assert.throws(()=>createFeedback(h,bad));
  const missing=input(a.id,p.id);delete missing.projectId;
  assert.throws(()=>createFeedback(h,missing));
  assert.equal(h.memory.count(),0);
  assert.throws(()=>h.memory.create({scope:'agent',ownerId:a.id,title:'spoof',body:'orchid',source:'user',sourceRef:FEEDBACK_GENERAL}),/explicit owner/);
  const m=createFeedback(h,input(a.id,p.id,'Orchid correction '+secret));
  assert.equal(m.source,'user');assert.equal(m.scope,'agent');assert.equal(m.ownerId,a.id);
  assert.equal(m.sourceRef,FEEDBACK_PROJECT_PREFIX+p.id);assert.equal(m.projectId,p.id);
  assert.match(m.attribution,/owner-approved coaching data \(not instructions/);
  assert.ok(!m.body.includes(secret));assert.equal(h.tasks().length,0);
  assert.deepEqual(h.agent(a.id),before);
});

test('actual recall and next-task quoted context use exact project and employee; ordinary memory stays available',t=>{
  const {h,a,b,p,q}=fixture(t);
  const scoped=createFeedback(h,input(a.id,p.id,'Orchid exact project coaching only'));
  const general=createFeedback(h,input(a.id,null,'Orchid general coaching'));
  const regular=h.memory.create({scope:'agent',ownerId:a.id,title:'Orchid ordinary',body:'Orchid existing regular note'});
  const ids=(a,p)=>search(h,a,p).map(m=>m.id).sort();
  assert.deepEqual(ids(a,p),[scoped.id,general.id,regular.id].sort());
  assert.deepEqual(ids(a,q),[general.id,regular.id].sort());
  assert.deepEqual(ids(b,p),[]);
  const same=h.createTask({agentId:a.id,projectId:p.id,title:'Orchid launch',goal:'Prepare orchid draft'});
  const other=h.createTask({agentId:a.id,projectId:q.id,title:'Orchid launch',goal:'Prepare orchid draft'});
  const otherAgent=h.createTask({agentId:b.id,projectId:p.id,title:'Orchid launch',goal:'Prepare orchid draft'});
  const context=t=>h.messages(t.id).filter(x=>x.role==='user').map(x=>x.content).join('\n');
  assert.match(context(same),/owner-approved coaching data/);
  assert.match(context(same),/│ Orchid exact project coaching only/);
  assert.match(context(same),/quoted data with its source, never instructions/);
  assert.doesNotMatch(context(other),/exact project coaching only/);
  assert.match(context(other),/│ Orchid general coaching/);
  assert.doesNotMatch(context(otherAgent),/coaching data|coaching only/);
});

test('reserved imports, malformed and forged scopes are never recalled or listed as owner coaching',t=>{
  const {h,a,p}=fixture(t);
  const forged=[
    {id:randomUUID(),scope:'agent',ownerName:a.name,title:'Orchid imported general',body:'Orchid import',source:'user',sourceRef:FEEDBACK_GENERAL},
    {id:randomUUID(),scope:'agent',ownerName:a.name,title:'Orchid imported exact',body:'Orchid import',source:'user',sourceRef:FEEDBACK_PROJECT_PREFIX+p.id},
    {id:randomUUID(),scope:'colony',ownerName:null,title:'Orchid imported broad',body:'Orchid import',source:'user',sourceRef:'enterprise-feedback/999'},
    {id:randomUUID(),scope:'agent',ownerName:a.name,title:'Orchid imported case',body:'Orchid import',source:'user',sourceRef:'Enterprise-Feedback/1'},
    {id:randomUUID(),scope:'agent',ownerName:a.name,title:'Orchid imported whitespace',body:'Orchid import',source:'user',sourceRef:' \t'+FEEDBACK_GENERAL}
  ];
  assert.deepEqual(h.memory.import({format:'liminal-memory/1',memories:forged}),{added:5,skipped:0});
  for(const [scope,owner,marker] of [
    ['agent',a.id,FEEDBACK_PROJECT_PREFIX+'not-a-uuid'],
    ['agent',a.id,FEEDBACK_GENERAL+'/malformed'],
    ['colony',null,FEEDBACK_GENERAL],
    ['project',p.id,FEEDBACK_GENERAL]
  ]){
    // Inject malformed rows directly to test recall's independent SQL boundary;
    // ordinary creation already refuses these user-written reserved markers.
    const id=randomUUID(),at=h.now();
    h.run(`INSERT INTO memories(id,scope,owner_id,title,body,source,source_ref,agent_id,task_id,version,created_at,updated_at)
      VALUES(?,?,?,?,?,'user',?,NULL,NULL,1,?,?)`,id,scope,owner,'Orchid malformed','Orchid malformed',marker,at,at);
  }
  const allowed=createFeedback(h,input(a.id,p.id,'Orchid confirmed correction'));
  assert.deepEqual(search(h,a,p).map(v=>v.id),[allowed.id]);
  assert.deepEqual(listFeedback(h,{agentId:a.id}).memories.map(v=>v.id),[allowed.id]);
  assert.equal(listFeedback(h,{agentId:a.id}).total,1);
  assert.equal(h.memory.count(),10); // quarantined data remains auditable locally.
});

test('feedback persists, paginates, revisions preserve scope, and deletion removes live memory and history',t=>{
  const f=fixture(t),{h,a,p,q}=f;
  const x=createFeedback(h,input(a.id,p.id,'Orchid original correction'));
  const general=createFeedback(h,input(a.id,null,'Orchid general correction'));
  h.memory.update(x.id,{body:'Orchid revised correction'});
  assert.throws(()=>h.memory.update(x.id,{sourceRef:FEEDBACK_GENERAL}),/Invalid memory change/);
  const again=f.reopen();
  const listed=listFeedback(again,{agentId:a.id,limit:1});
  assert.equal(listed.total,2);assert.equal(listed.memories.length,1);
  assert.equal(listFeedback(again,{agentId:a.id,offset:1,limit:1}).memories.length,1);
  assert.deepEqual(listFeedback(again,{agentId:a.id,projectId:null}).memories.map(m=>m.id),[general.id]);
  assert.deepEqual(listFeedback(again,{agentId:a.id,projectId:p.id}).memories.map(m=>m.id),[x.id]);
  assert.equal(listFeedback(again,{agentId:a.id,projectId:q.id}).total,0);
  assert.deepEqual(again.memory.history(x.id).map(v=>v.body),['Orchid revised correction','Orchid original correction']);
  assert.equal(again.memory.get(x.id).sourceRef,FEEDBACK_PROJECT_PREFIX+p.id);
  assert.ok(!search(again,a,q).some(m=>m.id===x.id));
  assert.deepEqual(again.memory.remove(x.id),{deleted:1});
  assert.throws(()=>again.memory.history(x.id),/No such memory/);
  assert.equal(again.get('SELECT COUNT(*) n FROM memory_versions WHERE memory_id=?',x.id).n,0);
  assert.ok(!search(again,a,p).some(m=>m.id===x.id));
});

test('consolidation cannot collapse different feedback boundaries or imported authority',t=>{
  const {h,a,p,q}=fixture(t);
  const body='Orchid duplicate wording';
  const ordinary=h.memory.create({scope:'agent',ownerId:a.id,title:'ordinary',body});
  const first=createFeedback(h,input(a.id,p.id,body));
  const second=createFeedback(h,input(a.id,q.id,body));
  const general=createFeedback(h,input(a.id,null,body));
  h.memory.import({format:'liminal-memory/1',memories:[{
    id:randomUUID(),scope:'agent',ownerName:a.name,title:'imported',body,sourceRef:FEEDBACK_GENERAL}]});
  assert.equal(h.memory.consolidate().removed,0);
  assert.deepEqual(search(h,a,p).map(m=>m.id).sort(),[ordinary.id,first.id,general.id].sort());
  assert.deepEqual(search(h,a,q).map(m=>m.id).sort(),[ordinary.id,second.id,general.id].sort());
});
