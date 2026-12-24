'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { HarnessHub } = require('../src/harness/desktop');
const { routes } = require('../src/harness/api');
const { main } = require('../src/harness/cli');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');
const { MAX_ROWS } = require('../src/harness/economy');
const { tempDir } = require('./tempdir');
const script = (...script) => ({ kind: 'scripted', script });
const row = (ledger, id) => ledger.rows.find(x => x.departmentId === id);
const fixture = () => {
  const dir = tempDir('liminal-treasury-'), h = new Harness(dir);
  const project = h.createProject({ name: 'Library' });
  return { dir, h, project };
};
const task = (h, project, a, title='Read') => h.createTask({ projectId: project.id, agentId: a.id, title, goal: 'Inspect the workspace.' });

// Execute the actual offline scripted provider and approval gate. Nothing is billed or
// inferred. Reassignment changes the next step's allocation, never the earlier step's.
test('approved scripted steps retain their department after transfer, removal and restart', async () => {
  const {dir,h,project} = fixture();
  let runner = new Runner(h);
  let closed=false;
  try {
    const a = h.createAgent({name:'Worker',provider:script({tool:{name:'write_file',arguments:{path:'record.txt',content:'actual local output'}}},{say:'Done'})});
    const first = h.createDepartment({name:'Engineering'}), second=h.createDepartment({name:'Research'});
    h.assignDepartment(a.id,first.id);
    const t=task(h,project,a);
    runner.start(); await runner.idle();
    assert.equal(h.task(t.id).status,'approval');
    assert.equal(fs.existsSync(path.join(project.workspace,'record.txt')),false);
    assert.equal(row(h.usage().historicalLedger,first.id).scriptedSteps,1);
    h.assignDepartment(a.id,second.id);
    h.decide(h.approvals()[0].id,'approved');
    await runner.idle();
    assert.equal(h.task(t.id).status,'done');
    assert.equal(fs.readFileSync(path.join(project.workspace,'record.txt'),'utf8'),'actual local output');
    const initial=h.usage().historicalLedger;
    assert.equal(row(initial,first.id).scriptedSteps,1);
    assert.equal(row(initial,second.id).scriptedSteps,1);
    assert.equal(initial.totals.reportedSteps,0);
    assert.equal(initial.totals.estimatedSteps,0);
    assert.equal(initial.apiCost,null);
    assert.equal(h.usage().departments[second.id].steps,2,'existing current-membership aggregate remains compatible');
    h.removeDepartment(first.id); h.removeDepartment(second.id);
    const newDept=h.createDepartment({name:'Engineering'});
    h.assignDepartment(a.id,newDept.id);
    assert.notEqual(newDept.id,first.id);
    assert.deepEqual(h.usage().historicalLedger,initial);
    runner.close(); h.close(); closed=true;
    const reopened=new Harness(dir);
    try { assert.deepEqual(reopened.usage().historicalLedger,initial); } finally { reopened.close(); }
  } finally { if(!closed){runner.close();h.close();} }
});

// No network: injected transport fixture emulates two replies. Transfer during an outstanding
// call must use the identity snapshot from before dispatch, not the late reply's membership.
test('in-flight transfer records the dispatch department and separates reported and estimated fixture counts', async () => {
  const {h,project}=fixture();
  let calls=0, release, entered;
  const started=new Promise(r=>{entered=r;});
  const gate=new Promise(r=>{release=r;});
  const runner=new Runner(h,{chat:async()=>{
    if(++calls===1){entered();await gate;return {text:'',model:'test fixture',toolCalls:[{id:'read',name:'list_files',arguments:{path:'.'}}],usage:{input:120,output:11,estimated:false}};}
    if(calls===2)return {text:'fixture report',model:'test fixture',toolCalls:[],usage:{input:30,output:7,estimated:true}};
    throw Error('fixture provider failed without returning usage');
  }});
  try {
    const a=h.createAgent({name:'Ada',provider:{kind:'ollama',model:'fixture'}});
    const first=h.createDepartment({name:'First'}), second=h.createDepartment({name:'Second'});
    h.assignDepartment(a.id,first.id);
    const t=task(h,project,a);
    runner.start(); await started;
    h.assignDepartment(a.id,second.id); h.removeDepartment(first.id); release();
    await runner.idle(); assert.equal(h.task(t.id).status,'done');
    const failure=task(h,project,a,'Fails'); await runner.idle(); assert.equal(h.task(failure.id).status,'failed');
    const ledger=h.usage().historicalLedger, old=row(ledger,first.id), next=row(ledger,second.id);
    assert.deepEqual([old.departmentName,old.attribution,old.reportedSteps,old.reportedTokensIn,old.reportedTokensOut,old.estimatedSteps],['First','assigned',1,120,11,0]);
    assert.deepEqual([next.departmentName,next.estimatedSteps,next.estimatedTokensIn,next.estimatedTokensOut,next.reportedSteps],['Second',1,30,7,0]);
    assert.equal(ledger.totals.steps,2);
    assert.equal(ledger.apiCost,null);
    assert.equal(calls,3);
    assert.equal(h.events.list({taskId:failure.id}).filter(e=>e.type==='step.model').length,0);
  } finally { release();runner.close();h.close(); }
});

// Existing event schema didn't save department: don't attribute it to today's roster.
test('legacy events stay unknown rather than claiming an unassigned department, and ledger reads change nothing', async()=>{
  const {dir,h,project}=fixture();
  const r=new Runner(h); let closed=false;
  try {
    const a=h.createAgent({name:'A',provider:script({say:'ok'})});
    const t=task(h,project,a);
    h.events.append('step.model',{seq:1,provider:'ollama',model:'historical fixture',tokensIn:10,tokensOut:5,estimated:false,ms:12,toolCalls:0},{agentId:a.id,taskId:t.id});
    h.addUsage(t.id,{steps:1,tokensIn:10,tokensOut:5,ms:12});
    h.finish(t.id,'done',{result:'historical fixture'});
    const current=h.createDepartment({name:'New'}); h.assignDepartment(a.id,current.id);
    h.assignDepartment(a.id,null); const actual=task(h,project,a,'Script');r.start();await r.idle();assert.equal(h.task(actual.id).status,'done');
    h.assignDepartment(a.id,current.id);
    const before=h.events.list({limit:1000});
    const ledger=h.usage().historicalLedger;
    assert.equal(ledger.rows.length,2);
    assert.equal(ledger.rows.find(x=>x.attribution==='legacy').reportedTokensIn,10);
    assert.equal(ledger.rows.find(x=>x.attribution==='unassigned').scriptedSteps,1);
    assert.ok(ledger.rows.every(x=>x.departmentId===null));
    const route=routes(h,r).find(x=>x.method==='GET'&&x.path.test('/v1/usage'));
    assert.deepEqual(route.run().historicalLedger,ledger);
    assert.deepEqual(h.events.list({limit:1000}),before);
    r.close();h.close();closed=true;
    const lines=[]; assert.equal(await main(['usage','--dir',dir],line=>lines.push(line)),0);
    assert.match(lines.join('\n'),/Unknown historical department: 10\/5 reported/);
    assert.match(lines.join('\n'),/No department at dispatch: 0\/0 reported.*1 scripted \(not AI\)/);
    assert.match(lines.join('\n'),/cost unknown/);
  } finally { if(!closed){r.close();h.close();} }
});

test('historical rows are bounded while totals include oldest groups',()=>{
  const {h}=fixture();
  try {
    for(let n=0;n<MAX_ROWS+3;n++) h.events.append('step.model',{seq:1,provider:'ollama',model:'test fixture',tokensIn:n,tokensOut:1,estimated:false,ms:2,toolCalls:0,departmentId:randomUUID(),departmentName:'Group '+n});
    const ledger=h.usage().historicalLedger;
    assert.equal(ledger.rows.length,MAX_ROWS);
    assert.equal(ledger.omittedDepartments,3);
    assert.equal(ledger.rows[0].departmentName,'Group '+(MAX_ROWS+2));
    assert.equal(ledger.totals.steps,MAX_ROWS+3);
    assert.equal(ledger.totals.reportedTokensIn,(MAX_ROWS+2)*(MAX_ROWS+3)/2);
  } finally { h.close(); }
});

test('invalid stored count records are excluded with an incomplete-report warning',()=>{
  const {h}=fixture();
  try {
    // This simulates damaged or externally supplied legacy event data, not accepted input
    // through EventLog. Valid runtime events still pass the exact typed validator.
    h.run("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)",'{broken');
    h.run("INSERT INTO events(at,type,data) VALUES(2,'step.model',?)",JSON.stringify({provider:'ollama',estimated:false,tokensIn:-500,tokensOut:4,ms:3}));
    h.run("INSERT INTO events(at,type,data) VALUES(3,'step.model',?)",'{"provider":"ollama","estimated":false,"tokensIn":9223372036854775807,"tokensOut":0,"ms":0}');
    h.events.append('step.model',{seq:1,provider:'ollama',model:'fixture',tokensIn:6,tokensOut:3,estimated:false,ms:3,toolCalls:0,departmentId:null,departmentName:null});
    const ledger=h.usage().historicalLedger;
    assert.equal(ledger.available,true);
    assert.equal(ledger.unreadableSteps,3);
    assert.equal(ledger.totals.steps,1);
    assert.equal(ledger.totals.reportedTokensIn,6);
    assert.equal(ledger.rows.length,1);
  } finally { h.close(); }
});

test('historical department names use the same UTF-16 and control rules as creation',()=>{
  const {h}=fixture();
  try {
    const a=h.createDepartment({name:'🚉'.repeat(20)});
    const event={seq:1,provider:'ollama',model:'fixture',tokensIn:1,tokensOut:0,estimated:false,ms:0,toolCalls:0,departmentId:a.id};
    h.events.append('step.model',{...event,departmentName:a.name});
    h.events.append('step.model',{...event,departmentName:'🚉'.repeat(21)});
    h.events.append('step.model',{...event,departmentName:'\u0001unreadable'});
    h.events.append('step.model',{...event,departmentId:'not-a-uuid',departmentName:'Untrusted'});
    const ledger=h.usage().historicalLedger;
    assert.equal(row(ledger,a.id).reportedTokensIn,1);
    assert.equal(ledger.rows.find(x=>x.attribution==='legacy').reportedTokensIn,3);
    assert.equal(ledger.totals.reportedTokensIn,4);
  } finally { h.close(); }
});

test('unsafe aggregate totals fail closed across groups, within a group, and on SQLite overflow',()=>{
  const {h}=fixture();
  try {
    const event={seq:1,provider:'ollama',model:'fixture',tokensIn:Number.MAX_SAFE_INTEGER,tokensOut:0,estimated:false,ms:0,toolCalls:0};
    h.events.append('step.model',{...event,departmentId:null,departmentName:null});
    assert.equal(h.usage().historicalLedger.totals.reportedTokensIn,Number.MAX_SAFE_INTEGER);
    h.events.append('step.model',{...event,tokensIn:1,departmentId:randomUUID(),departmentName:'Group'});
    assert.equal(h.usage().historicalLedger.available,false,'sum across groups unsafe');
    assert.equal(h.usage().historicalLedger.totals,null);
    h.events.append('step.model',{...event,tokensIn:1,departmentId:null,departmentName:null});
    assert.equal(h.usage().historicalLedger.available,false,'one group unsafe');
    h.events.transaction(()=>{
      for(let i=0;i<1024;i++)h.events.append('step.model',{...event,departmentId:null,departmentName:null});
    });
    const ledger=h.usage().historicalLedger;
    assert.equal(ledger.available,false,'SQLite SUM integer overflow');
    assert.deepEqual(ledger.rows,[]);
    assert.equal(ledger.totals,null);
    assert.match(ledger.reason,/exact integer range/);
    assert.equal(ledger.apiCost,null);
  } finally { h.close(); }
});

test('verified backup retains historical allocation after restore; desktop usage returns the same ledger without dispatch',async()=>{
  const parent=tempDir('liminal-treasury-backup-');
  const m=new Multiverse(path.join(parent,'source')); let h, runner;
  const hub=new HarnessHub();
  try {
    h=new Harness(path.join(m.active.root,'harness'));runner=new Runner(h);
    const a=h.createAgent({name:'Clerk',provider:script({say:'Filed'})});
    const p=h.createProject({name:'Archive'}), d=h.createDepartment({name:'Archive Authority'});
    h.assignDepartment(a.id,d.id);task(h,p,a);runner.start();await runner.idle();runner.close();runner=null;
    h.removeDepartment(d.id);
    const ledger=h.usage().historicalLedger;
    const archive=exportBackup(m.active,parent), restored=path.join(parent,'restored');
    restoreBackup(archive.folder,restored);
    const actions=hub.actions(()=>({id:'restored',root:restored,paused:true}));
    assert.deepEqual(actions.harnessUsage().historicalLedger,ledger);
    assert.equal(actions.harnessState().tasks[0].status,'done');
    assert.equal(row(ledger,d.id).scriptedSteps,1);
  } finally { hub.closeAll();if(runner)runner.close();if(h)h.close();m.close(); }
});
