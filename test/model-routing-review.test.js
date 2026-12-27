'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {HarnessHub}=require('../src/harness/desktop');
const {compareModels}=require('../src/harness/model-lab');
const {plannedCostLimit}=require('../src/core/model-cost.mjs');
const policy=(p={})=>({route:'loopback-address',requireVerifiedTools:false,requireVerifiedContext:false,maxEstimatedUSD:'0.000001',...p});
test('current configured routes and exact manual threshold determine a review-only result; no execution or DB changes',t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-routing-'))),other=path.join(root,'other');fs.mkdirSync(other);
  let world={id:'routing',root,paused:true},transport=0;
  const hub=new HarnessHub({chat:async()=>{transport++;assert.fail('No provider call');}}),api=hub.actions(()=>world);
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const h=hub.open(world.id,root,{paused:true}).harness;
  const mk=(name,provider)=>h.createAgent({name,provider});
  const equal=mk('Equal',{kind:'ollama',model:'fixture:v1'}),over=mk('Over',{kind:'openai-compatible',model:'fixture',endpoint:'http://127.0.0.1:7777/secret-path',keyEnv:'PRIVATE_LOCAL_ENV'}),
    unknown=mk('Unknown',{kind:'ollama',model:'fixture:v2'}),remote=mk('Remote',{kind:'openai-compatible',model:'remote',endpoint:'https://private.example.invalid/v1',remote:true,keyEnv:'PRIVATE_REMOTE_ENV'}),
    worker=mk('Worker',{kind:'worker',provider:{kind:'ollama',model:'fixture:v1'}}),claude=mk('Claude',{kind:'claude-code',model:'sonnet'}),
    scripted=mk('Demo',{kind:'scripted',script:[{say:'private script sentinel'}]}),hidden=mk('Hidden',{kind:'magnitude',model:'sk-abcdefghijklmnopqrstuvwxyz0123456789'});
  const roster=api.harnessModelLab(),row=(a,inputRate='',outputRate='')=>({agentId:a.id,configRevision:roster.candidates.find(x=>x.id===a.id).configRevision,inputRate,outputRate});
  const input={inputTokens:1,outputTokens:0,candidates:[row(over,'1.000001','0'),row(equal,'1','0'),row(unknown),row(remote,'0','0'),row(worker,'0','0'),row(claude,'0','0'),row(scripted),row(hidden)]};
  const snapshot=()=>JSON.stringify(['agents','tasks','events','approvals','tool_calls'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY id')));
  const before=snapshot(), legacy=api.harnessModelCompare(world.id,input);
  assert.equal(Object.hasOwn(legacy,'routing'),false);
  const evaluate=p=>api.harnessModelCompare(world.id,{...input,policy:policy(p)});
  const v=evaluate(),r=v.routing,byId=id=>r.admissions.find(x=>x.agentId===id);
  assert.equal(v.worldId,world.id);assert.equal(r.format,'liminal-model-routing/1');
  assert.deepEqual(v.candidates,legacy.candidates);
  assert.deepEqual(r.recommended,{agentId:equal.id,route:'loopback'});
  assert.equal(r.executionAuthorized,false);
  assert.deepEqual(byId(equal.id).reasons,[]);assert.equal(byId(equal.id).eligibleForReview,true);
  assert.deepEqual(byId(over.id).reasons,['cost-over-cap']);assert.deepEqual(byId(unknown.id).reasons,['cost-unknown']);
  for(const a of [remote,worker,claude])assert.deepEqual(byId(a.id).reasons,['route-not-loopback']);
  assert.deepEqual(byId(scripted.id).reasons,['not-ai','route-not-loopback']);
  assert.deepEqual(byId(hidden.id).reasons,['model-name-unavailable','cost-unknown']);
  assert.equal(v.candidates.find(x=>x.id===over.id).estimate,'$0.000001000001');
  assert.equal(v.candidates.find(x=>x.id===equal.id).estimate,'$0.000001');
  assert.equal(plannedCostLimit('0.000001'),'1000000');assert.equal(plannedCostLimit('0'),'0');assert.equal(plannedCostLimit('100000'),'100000000000000000');assert.equal(plannedCostLimit('100000.000001'),null);
  assert.doesNotMatch(JSON.stringify(v),/secret-path|PRIVATE_LOCAL_ENV|private.example|PRIVATE_REMOTE_ENV|private script sentinel|sk-abcdefghijklmnopqrstuvwxyz/);
  const any=evaluate({route:'configured-ai',maxEstimatedUSD:'0'}).routing;
  assert.deepEqual(any.recommended,{agentId:worker.id,route:'worker'});
  assert.deepEqual(any.admissions.filter(a=>a.eligibleForReview).map(a=>a.agentId),[worker.id,claude.id,remote.id]);
  const unpriced=evaluate({maxEstimatedUSD:''}).routing;
  assert.deepEqual(unpriced.admissions.filter(a=>a.eligibleForReview).map(a=>a.agentId),[equal.id,over.id,unknown.id]);
  for(const p of [{route:'verified-private'},{requireVerifiedTools:true},{requireVerifiedContext:true}]){
    const z=evaluate(p).routing;assert.equal(z.recommended,null);assert(z.admissions.every(a=>!a.eligibleForReview));
  }
  for(const bad of [null,{},policy({route:'local-guaranteed'}),policy({requireVerifiedTools:'true'}),policy({requireVerifiedContext:1}),policy({maxEstimatedUSD:0}),policy({maxEstimatedUSD:'-1'}),policy({maxEstimatedUSD:'1e3'}),policy({maxEstimatedUSD:'0.0000001'}),policy({maxEstimatedUSD:'100000.000001'}),policy({maxEstimatedUSD:'9'.repeat(8193)}),{...policy(),extra:true}])
    assert.throws(()=>api.harnessModelCompare(world.id,{...input,policy:bad}));
  for(const bad of [{...input,candidates:[...input.candidates,row(equal)]},{...input,candidates:[row(equal),row(equal)]},{...input,inputTokens:10000001},{...input,candidates:[{...row(equal),configRevision:'x'}]},{...input,candidates:[row(equal,'1','')]}])
    assert.throws(()=>api.harnessModelCompare(world.id,{...bad,policy:policy()}));
  assert.deepEqual(api.harnessModelCompare(world.id,input),legacy);assert.equal(snapshot(),before);assert.equal(transport,0);assert.equal(h.db.isTransaction,false);
  // A selected store with ambiguous physical identity cannot return a contextual report.
  const alias=path.join(other,'db-alias');fs.linkSync(path.join(h.folder,'harness.db'),alias);
  try{assert.throws(()=>evaluate(),/scope|changed/);assert.equal(snapshot(),before);}finally{fs.unlinkSync(alias);}
  assert.deepEqual(evaluate(),v);
  // Read-only policy refuses both stale selected world and stale actual provider revision.
  const saved=world;world={id:'another',root:other,paused:true};
  assert.throws(()=>api.harnessModelCompare('routing',{...input,policy:policy()}));assert.throws(()=>api.harnessModelCompare('another',{...input,policy:policy()}));assert(!fs.existsSync(path.join(other,'harness')));
  world=saved;
  h.updateAgent(equal.id,{provider:{kind:'ollama',model:'changed:v1'}});
  const changed=snapshot();assert.throws(()=>api.harnessModelCompare(world.id,{...input,policy:policy()}),/model changed/);assert.equal(snapshot(),changed);assert.equal(h.db.isTransaction,false);
  h.db.exec('BEGIN');try{assert.throws(()=>compareModels(h,{...input,policy:policy()}),/unavailable/);}finally{h.db.exec('ROLLBACK');}
  assert.equal(transport,0);
});

test('contextual request copies immutable own data before any scope callback; hostile getters, Proxy traps and hidden extra keys never run',t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-routing-data-')));
  let callbacks=0,transport=0,getters=0,traps=0,mutate=null;
  const hub=new HarnessHub({chat:async()=>{transport++;assert.fail('No provider call');}});
  const api=hub.actions(()=>{callbacks++;mutate?.();return {id:'strict-routing',root,paused:true};});
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const h=hub.open('strict-routing',root,{paused:true}).harness;
  const a=h.createAgent({name:'Local fixture',provider:{kind:'ollama',model:'fixture:v1'}});
  const c=api.harnessModelLab().candidates[0];
  const packet=()=>({inputTokens:1,outputTokens:0,candidates:[{agentId:a.id,configRevision:c.configRevision,inputRate:'0',outputRate:'0'}],
    policy:policy({route:'verified-private',requireVerifiedTools:true,requireVerifiedContext:true,maxEstimatedUSD:'0'})});
  const get=(o,k,values)=>{let index=0;Object.defineProperty(o,k,{enumerable:true,configurable:true,get(){getters++;return values[Math.min(index++,values.length-1)];}});return o;};
  const proxy=o=>new Proxy(o,{get(){traps++;throw Error('get trap');},getPrototypeOf(){traps++;throw Error('prototype trap');},getOwnPropertyDescriptor(){traps++;throw Error('descriptor trap');},ownKeys(){traps++;throw Error('keys trap');}});
  const extra=(o,key,enumerable=true)=>{Object.defineProperty(o,key,{value:true,enumerable});return o;};
  const hidden=(o,k)=>{Object.defineProperty(o,k,{value:o[k],enumerable:false});return o;};
  const make=fn=>{const q=packet();fn(q);return q;};
  const revoked=Proxy.revocable(packet(),{});revoked.revoke();
  const revokedRows=Proxy.revocable(packet().candidates,{});revokedRows.revoke();
  const hostile=[
    // The actual independently reproduced getter toggles strict privacy to an unknown route.
    make(q=>get(q.policy,'route',['verified-private','unexpected'])),
    make(q=>get(q.policy,'requireVerifiedTools',[true,false])),
    make(q=>get(q.policy,'requireVerifiedContext',[true,false])),
    make(q=>get(q.policy,'maxEstimatedUSD',['0',''])),
    make(q=>get(q,'policy',[policy({route:'verified-private'}),policy({route:'configured-ai'})])),
    make(q=>get(q,'inputTokens',[1,0])),
    make(q=>get(q,'candidates',[q.candidates,[]])),
    make(q=>get(q.candidates,'0',[q.candidates[0],{}])),
    make(q=>get(q.candidates[0],'agentId',[a.id,'foreign'])),
    make(q=>get(q.candidates[0],'inputRate',['0','100000'])),
    proxy(packet()),revoked.proxy,
    make(q=>{q.policy=proxy(q.policy);}),
    make(q=>{q.candidates=proxy(q.candidates);}),
    make(q=>{q.candidates=revokedRows.proxy;}),
    make(q=>{q.candidates[0]=proxy(q.candidates[0]);}),
    ...[Symbol('extra'),'hiddenExtra'].flatMap(k=>[
      make(q=>extra(q,k,typeof k==='symbol')),
      make(q=>extra(q.policy,k,typeof k==='symbol')),
      make(q=>extra(q.candidates,k,typeof k==='symbol')),
      make(q=>extra(q.candidates[0],k,typeof k==='symbol'))
    ]),
    make(q=>hidden(q,'policy')),make(q=>hidden(q.policy,'route')),
    make(q=>hidden(q.candidates,'0')),make(q=>hidden(q.candidates[0],'configRevision')),
    make(q=>{q.candidates.length=2;}),
    make(q=>{q.candidates=Array.from({length:9},()=>q.candidates[0]);}),
    make(q=>{q.candidates=Object.assign(new (class extends Array{})(),q.candidates);}),
    make(q=>{q.policy=Object.assign(Object.create({route:'configured-ai'}),q.policy);}),
    make(q=>{q.candidates[0]=Object.assign(Object.create({extra:true}),q.candidates[0]);}),
    make(q=>{q.policy.route='unexpected';}),
  ];
  const snapshot=()=>JSON.stringify(['agents','tasks','events','approvals','tool_calls'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY id'))),before=snapshot();
  for(const q of hostile){
    const start=callbacks;
    assert.throws(()=>api.harnessModelCompare('strict-routing',q),/Invalid contextual routing request/);
    assert.equal(callbacks,start,'malformed request must fail before world scope callback');
    assert.throws(()=>compareModels(h,q),/Invalid contextual routing request/);
    assert.equal(h.db.isTransaction,false);
  }
  assert.equal(getters,0);assert.equal(traps,0);assert.equal(snapshot(),before);assert.equal(transport,0);
  // Even if the legitimate scope callback changes the caller's ordinary object,
  // it cannot relax the already-normalized exact request or change its chosen row.
  const q=packet();
  mutate=()=>{q.policy.route='configured-ai';q.policy.requireVerifiedTools=false;q.policy.requireVerifiedContext=false;q.policy.maxEstimatedUSD='';q.candidates[0].inputRate='100000';};
  const v=api.harnessModelCompare('strict-routing',q);mutate=null;
  assert.deepEqual(v.routing.policy,packet().policy);
  assert.equal(v.routing.recommended,null);assert.deepEqual(v.routing.admissions[0].reasons,['private-processing-unverified','tool-capability-unverified','context-capacity-unverified']);
  assert.equal(v.candidates[0].estimate,'$0');assert.equal(v.routing.executionAuthorized,false);
  const {routingPolicy,assessRouting}=require('../src/core/model-routing.mjs');
  assert.equal(routingPolicy(get(policy(),'route',['verified-private','unexpected'])),null);
  assert.throws(()=>assessRouting([],policy({route:'unexpected'})),/Invalid contextual routing policy/);
  assert.throws(()=>assessRouting([],get(policy(),'requireVerifiedTools',[true,false])),/Invalid contextual routing policy/);
  assert.equal(getters,0);assert.equal(traps,0);assert.equal(snapshot(),before);assert.equal(transport,0);
  const nullObject=x=>Object.assign(Object.create(null),x),valid=packet();
  valid.policy=nullObject(valid.policy);valid.candidates[0]=nullObject(valid.candidates[0]);
  assert.deepEqual(api.harnessModelCompare('strict-routing',nullObject(valid)),v);
});
