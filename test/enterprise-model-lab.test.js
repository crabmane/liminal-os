'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {modelLabRoster,compareModels}=require('../src/harness/model-lab');
test('local-first bounded read-only review, exact manual rates and no configuration secrets',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'model-lab-')),h=new Harness(dir);
  t.after(()=>{h.close();fs.rmSync(dir,{recursive:true,force:true});});
  const mk=(name,provider)=>h.createAgent({name,provider});
  const a=mk('Loopback', {kind:'openai-compatible',model:'local',endpoint:'http://127.0.0.1:8080/private-endpoint',keyEnv:'PRIVATE_KEY_ENV'});
  const b=mk('Ollama',{kind:'ollama',model:'fixture:v1'});
  const c=mk('Remote',{kind:'openai-compatible',model:'remote',endpoint:'https://secret-endpoint.example/v1',remote:true,keyEnv:'REMOTE_PRIVATE_KEY'});
  const d=mk('Claude',{kind:'claude-code',model:'sonnet'});
  const e=mk('Worker',{kind:'worker',provider:{kind:'ollama',model:'fixture:v1'}});
  const f=mk('Scripted',{kind:'scripted',script:[{say:'sensitive script fixture'}]});
  const g=mk('Hidden',{kind:'magnitude',model:'sk-abcdefghijklmnopqrstuvwxyz0123456789'});
  const sw=mk('Script worker',{kind:'worker',provider:{kind:'scripted',script:[{say:'another secret fixture'}]}});
  h.events.append('step.model',{seq:1,provider:'ollama',model:'fixture:v1',tokensIn:120,tokensOut:10,estimated:false,ms:2,toolCalls:0});
  const before=h.events.list({limit:1000}),agents=h.agents(),roster=modelLabRoster(h);
  assert.doesNotMatch(JSON.stringify(roster),/private-endpoint|PRIVATE_KEY|secret-endpoint|sensitive script|sk-abcdefghijklmnopqrstuvwxyz/);
  assert.equal(roster.usage.models[0].reportedTokensIn,120);
  assert.equal(roster.candidates.find(x=>x.id===g.id).model,null);
  assert.equal(roster.candidates.find(x=>x.id===sw.id).route,'scripted-worker');
  assert.doesNotMatch(JSON.stringify(roster),/another secret fixture/);
  const row=(agent,inputRate='',outputRate='')=>({agentId:agent.id,configRevision:roster.candidates.find(x=>x.id===agent.id).configRevision,inputRate,outputRate});
  const input={inputTokens:1000,outputTokens:200,candidates:[row(c,'0','0'),row(a,'3','2'),row(f),row(e),row(d),row(b,'1','2')]};
  const answer=compareModels(h,input);
  assert.deepEqual(answer.candidates.map(x=>x.id),[b.id,a.id,e.id,d.id,c.id,f.id]);
  assert.equal(answer.candidates[0].estimate,'$0.0014');assert.equal(answer.actualCost,null);
  assert.equal(answer.candidates[5].scripted,true);assert.equal(answer.candidates[5].estimate,null);
  assert.equal(answer.availabilityVerified,false);
  assert.ok(answer.candidates.every(x=>x.capability==='unknown'&&x.availability==='unknown'));
  for(const forged of [{...input,inputTokens:-1},{...input,outputTokens:1.2},{...input,inputTokens:10000001},{...input,candidates:[row(a,'1','')]},{...input,candidates:[row(a,'1e3','1')]},{...input,candidates:[row(f,'0','0')]},{...input,candidates:[row(g,'1','2')]},{...input,candidates:[row(a),row(a)]},{...input,candidates:[{...row(a),model:'forged'}]},{...input,candidates:[{...row(a),configRevision:'bad'}]},{...input,projectId:'bad'}])assert.throws(()=>compareModels(h,forged));
  assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
  h.updateAgent(a.id,{provider:{kind:'ollama',model:'changed:v1'}});
  assert.throws(()=>compareModels(h,{...input,candidates:[row(a)]}),/changed/);
});
test('desktop lab rejects stale worlds and other organization identifiers',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lab-scope-')),one=path.join(dir,'one'),two=path.join(dir,'two');
  fs.mkdirSync(one);fs.mkdirSync(two);let id='one',root=one;
  const hub=new HarnessHub({chat:async()=>{assert.fail('model lab must not infer');}}),api=hub.actions(()=>({id,root,paused:true}));
  t.after(()=>{hub.closeAll();fs.rmSync(dir,{recursive:true,force:true});});
  assert.equal(api.harnessModelLab().candidates.length,0);assert.match(api.harnessModelLab().reason,/No runtime was started/);assert.equal(hub.worlds.size,0);assert.equal(fs.existsSync(path.join(one,'harness')),false);assert.throws(()=>api.harnessModelCompare('one',{}),/No open harness/);
  const a=api.harnessAgentCreate({name:'A',provider:{kind:'ollama',model:'fixture:v1'}});
  const c=api.harnessModelLab().candidates[0];
  const input={inputTokens:1,outputTokens:0,candidates:[{agentId:a.id,configRevision:c.configRevision,inputRate:'',outputRate:''}]};
  assert.equal(api.harnessModelCompare('one',input).candidates[0].id,a.id);
  root=two;assert.equal(api.harnessModelLab().candidates.length,0);assert.throws(()=>api.harnessModelCompare('one',input),/No open harness/);assert.equal(fs.existsSync(path.join(two,'harness')),false);
  id='two';root=two;assert.throws(()=>api.harnessModelCompare('one',input),/world changed/);
  assert.throws(()=>api.harnessModelCompare('two',input));assert.equal(api.harnessModelLab().candidates.length,0);
  // A different organization's process can have the same world ID, but has a separate root and Harness.
  const third=path.join(dir,'third');fs.mkdirSync(third);const otherHub=new HarnessHub();t.after(()=>otherHub.closeAll());
  const other=otherHub.actions(()=>({id:'one',root:third,paused:true}));
  assert.throws(()=>other.harnessModelCompare('one',input));assert.equal(other.harnessModelLab().candidates.length,0);assert.equal(otherHub.worlds.size,0);assert.equal(fs.existsSync(path.join(third,'harness')),false);
  const b=other.harnessAgentCreate({name:'B',provider:{kind:'scripted'}});assert.notEqual(b.id,a.id);assert.throws(()=>other.harnessModelCompare('one',input));
});

test('unopened preexisting world with queued work is never started by model laboratory',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lab-queued-')),root=path.join(dir,'world'),h=new Harness(path.join(root,'harness'));
  const p=h.createProject({name:'Queued'}),a=h.createAgent({name:'Queued employee',provider:{kind:'scripted',script:[{say:'must not run'}]}});
  const task=h.createTask({projectId:p.id,agentId:a.id,title:'Pending',goal:'No dispatch'});
  const events=h.events.list({limit:1000}).length;h.close();
  let calls=0;const hub=new HarnessHub({chat:async()=>{calls++;assert.fail('Model lab must not start queued work');}}),api=hub.actions(()=>({id:'w',root,paused:false}));
  t.after(()=>{hub.closeAll();fs.rmSync(dir,{recursive:true,force:true});});
  assert.match(api.harnessModelLab().reason,/No runtime was started/);assert.throws(()=>api.harnessModelCompare('w',{}),/No open harness/);
  assert.equal(hub.worlds.size,0);assert.equal(calls,0);
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(path.join(root,'harness','harness.db'),{readOnly:true});
  try{assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(task.id).status,'queued');assert.equal(db.prepare('SELECT COUNT(*) n FROM events').get().n,events);}
  finally{db.close();}
});
