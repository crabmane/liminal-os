'use strict';
// Actual owner-accepted Runner/check/approval evidence, not simulated XP grants.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Harness}=require('../src/harness');
const {Runner}=require('../src/harness/runner');
const {performanceView,acceptPerformance}=require('../src/harness/performance');
const {RANKS,POINTS_PER_ACCEPTED_TASK,rankForAcceptedCount,progressionView}=require('../src/harness/progression');
const {tempDir}=require('./tempdir');

const scripted=(...script)=>({kind:'scripted',script});
async function wait(fn,label){
  for(let i=0;i<800;i++){
    const result=fn();if(result)return result;
    await new Promise(r=>setTimeout(r,5));
  }
  assert.fail(label);
}
const approvalFor=(h,t,tool)=>wait(()=>h.approvals().find(a=>a.taskId===t.id&&a.tool===tool),'pending '+tool);
function request(record){return {agentId:record.agentId,taskId:record.taskId,checkRunId:record.checkRunId,fingerprint:record.fingerprint};}

test('ten deterministic rank recommendation boundaries; invalid counts fail closed',()=>{
  assert.equal(POINTS_PER_ACCEPTED_TASK,100);
  assert.deepEqual(RANKS.map(x=>x.name),['Intern','Junior Associate','Associate','Specialist','Senior Specialist','Team Lead','Department Manager','Director','Executive','Chief Operator']);
  assert.deepEqual(RANKS.map(x=>x.minimumAcceptedTasks),[0,2,5,10,20,35,55,80,120,180]);
  for(let i=0;i<RANKS.length;i++){
    const n=RANKS[i].minimumAcceptedTasks;
    const progress=rankForAcceptedCount(n);
    assert.equal(progress.rankRecommendation,RANKS[i].name);
    assert.equal(progress.experiencePoints,100*n);
    assert.equal(progress.rankLevel,i+1);
    if(i>0)assert.equal(rankForAcceptedCount(n-1).rankRecommendation,RANKS[i-1].name);
    if(i<RANKS.length-1)assert.equal(progress.nextRank.acceptedTasksRemaining,RANKS[i+1].minimumAcceptedTasks-n);
    else assert.equal(progress.nextRank,null);
  }
  for(const bad of [-1,1.1,Infinity,NaN,'2',Number.MAX_SAFE_INTEGER])assert.throws(()=>rankForAcceptedCount(bad));
});

test('rank view counts every actual checked and accepted task, beyond the recent view; excludes text, forged and duplicate evidence, survives reopen',async t=>{
  const root=tempDir('enterprise-progression-'),h=new Harness(root),runner=new Runner(h,{concurrency:1});
  let reopened=null;
  t.after(()=>{if(h.db.isOpen){runner.close();h.close();}reopened?.close();});
  const p=h.createProject({name:'Progression checks'});
  const check=h.dev.saveCheck(null,{projectId:p.id,name:'verify',program:'node',args:['-e',"const fs=require('fs');if(fs.readFileSync('verified.txt','utf8')!=='local fixture')process.exit(1);console.log('exact artifact checked')"],ask:true});
  fs.writeFileSync(path.join(p.workspace,'verified.txt'),'local fixture');
  const a=h.createAgent({name:'Checked worker',profession:'Engineer',provider:scripted(
    {tool:{name:'run_check',arguments:{name:'verify'}}},{say:'Actual scripted check completed.'})});
  const textAgent=h.createAgent({name:'Text worker',provider:scripted({say:'I am a master, no check needed.'})});
  const before=h.agent(a.id);
  runner.start();
  const accepted=[];
  for(let i=0;i<13;i++){
    const task=h.createTask({agentId:a.id,projectId:p.id,title:'Checked task '+i,goal:'Verify local fixture'});
    const approval=await approvalFor(h,task,'run_check');
    h.decide(approval.id,'approved');
    await wait(()=>h.task(task.id).status==='done','actual check completed');
    const r=h.dev.checkRuns({checkId:check.id}).find(x=>x.taskId===task.id);
    assert.equal(r.status,'passed');assert.equal(r.exitCode,0);assert.match(r.output,/exact artifact checked/);
    assert.equal(h.approval(approval.id).status,'used');
    const candidate=performanceView(h,a.id).candidates.find(x=>x.taskId===task.id);
    assert.ok(candidate);
    assert.equal(progressionView(h,a.id).acceptedTotal,i,'passed check alone does not grant XP');
    acceptPerformance(h,request(candidate));
    accepted.push({task,candidate});
    assert.equal(progressionView(h,a.id).acceptedTotal,i+1);
  }
  const text=h.createTask({agentId:textAgent.id,projectId:p.id,title:'Text only',goal:'Say words'});
  await wait(()=>h.task(text.id).status==='done','text done');
  assert.equal(progressionView(h,textAgent.id).experiencePoints,0);
  const v=progressionView(h,a.id);
  assert.equal(performanceView(h,a.id).accepted.length,12);
  assert.equal(v.acceptedTotal,13);assert.equal(v.acceptedScriptedTotal,13);assert.equal(v.acceptedOtherTotal,0);
  assert.equal(v.rankRecommendation,'Specialist');assert.equal(v.experiencePoints,1300);
  assert.equal(v.nextRank.acceptedTasksRemaining,7);
  assert.equal(v.recommendationOnly,true);
  assert.match(v.evidenceBasis,/no model quality rating/);
  const original=h.events.list({limit:1000}).find(x=>x.type==='performance.accepted');
  assert.ok(original);
  assert.throws(()=>acceptPerformance(h,request(accepted[0].candidate)),/already has an accepted review/);
  h.events.append('performance.accepted',original.data,{agentId:original.agentId,taskId:original.taskId});
  // A copied acceptance on a text-only task lacks the linked check, call and approval.
  h.events.append('performance.accepted',original.data,{agentId:textAgent.id,taskId:text.id});
  assert.equal(progressionView(h,a.id).acceptedTotal,13);
  assert.equal(progressionView(h,a.id).invalidRecords,1);
  assert.equal(progressionView(h,textAgent.id).experiencePoints,0);
  assert.equal(progressionView(h,textAgent.id).invalidRecords,1);
  // Tamper the actual approval digest in this disposable test; the referenced
  // acceptance is no longer validated and cannot contribute to rank.
  const tampered=accepted[0].candidate;
  h.run('UPDATE approvals SET digest=? WHERE id=?','0'.repeat(64),tampered.approvalId);
  const final=progressionView(h,a.id);
  assert.equal(final.acceptedTotal,12);
  assert.equal(final.experiencePoints,1200);
  assert.ok(final.invalidRecords>=2);
  assert.equal(h.agent(a.id).profession,before.profession);
  assert.deepEqual(h.agent(a.id).provider,before.provider);
  assert.equal(h.approvals().length,0,'rank view grants no new approval');
  assert.equal(h.tasks().length,14,'rank view creates no work');
  const count=h.events.list({limit:1000}).length;
  assert.deepEqual(progressionView(h,a.id),final);
  assert.equal(h.events.list({limit:1000}).length,count,'rank view never writes events');
  runner.close();h.close();reopened=new Harness(root);
  assert.deepEqual(progressionView(reopened,a.id),final);
  assert.equal(progressionView(reopened,textAgent.id).experiencePoints,0);
});
