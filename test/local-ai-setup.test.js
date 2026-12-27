'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {hardware,choices,memoryBudget,recommend,PROBES,OPTIONS,SYSTEM}=require('../src/core/local-ai-setup');
const {Ollama,installed,setupCatalog}=require('../src/core/ollama');
const {localSetupApi,LIFE_MS}=require('../src/desktop/local-ai-setup-api');
const G=1024**3, A='a'.repeat(64),B='b'.repeat(64);
const raw=(name,size,digest=A,extra={})=>({name,model:name,size,digest,details:{format:'gguf'},...extra});
const tags={models:[raw('large:8b',6*G,B),raw('small:3b',2*G)]};
const request={task:'coding',preference:'balanced',gaming:false};
const host=(totalMB=32768,freeMB=24576,extra={})=>({totalMB,freeMB,...extra});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function harness({transport,approval=()=>true,machine=host(),onMeasure=()=>{}}={}){
  let paused=false,clock=10,scope;
  const seen=[],dialogs=[],measures=[];
  const ollama=new Ollama(async(route,payload,signal)=>{
    seen.push({route,payload,signal});
    if(transport)return transport(route,payload,signal);
    return route==='tags'?tags:{done:true,model:payload.model,message:{role:'assistant',content:'<'},prompt_eval_count:24,eval_count:1};
  });
  const world={ollama,isPaused:()=>paused};scope=world;
  const api=localSetupApi({scope:()=>scope,measure:()=>{measures.push(machine);onMeasure(measures.length);return machine;},confirm:async details=>{
    dialogs.push(details);return approval(details);
  },now:()=>clock});
  return {...api,world,seen,dialogs,measures,
    pause:()=>{paused=true;api.clear();},resume:()=>{paused=false;},
    changeWorld:()=>{scope={...world};api.clear();},time:n=>{clock=n;},machine:v=>{machine=v;}};
}
test('minimal hardware snapshot omits identity data and does not guess GPU or duplicate unified memory',()=>{
  const actual=hardware({platform:()=> 'darwin',arch:()=> 'arm64',availableParallelism:()=>8,totalmem:()=>16*G,freemem:()=>10*G,
    cpus:()=>{throw Error('no full process or CPU list');},hostname:()=>{throw Error('never read identity');}});
  assert.deepEqual(actual,{platform:'darwin',arch:'arm64',cpus:8,totalMB:16384,freeMB:10240,gpu:'unknown',acceleration:'unverified',vramMB:null,freeStorageMB:null});
  assert.deepEqual(memoryBudget({...actual,vramMB:16384},false),{reserveMB:4096,budgetMB:6144});
  assert.equal(hardware({platform:()=> 'linux',arch:()=> 'x64',totalmem:()=>8*G,freemem:()=>16*G}).freeMB,null);
});
test('conservative deterministic recommendations cover memory pressure, gaming, Pi, unknowns, no agent tool claims',()=>{
  const catalog=setupCatalog(tags);
  const r=recommend(host(),catalog,request);
  assert.equal(r.recommended,'small:3b');assert.equal(r.alternative,'large:8b');assert.equal(r.context,2048);assert.equal(r.concurrency,1);
  assert.equal(recommend(host(),[...catalog].reverse(),request).recommended,r.recommended);
  assert.equal(recommend(host(32768,18000),catalog,{...request,gaming:true}).recommended,'small:3b');
  assert.equal(recommend(host(32768,18000),catalog,{...request,gaming:true}).alternative,null);
  assert.equal(recommend(host(8192,5000),catalog,request).recommended,null);
  assert.equal(recommend(host(4096,2500,{arch:'arm64'}),catalog,request).recommended,null);
  assert.equal(recommend(host(16384,10240,{arch:'arm64',vramMB:16384}),catalog,request).recommended,'small:3b');
  assert.equal(recommend(host(16384,10240,{arch:'arm64',vramMB:16384}),catalog,request).alternative,null);
  assert.equal(recommend(host(32768,null),catalog,request).recommended,null);
  assert.equal(recommend(host(32768,0),catalog,request).candidates[0].fit,'over-budget');
  assert.equal(recommend(host(),[{name:'unknown:1b'}],request).candidates[0].fit,'unknown');
  assert.equal(recommend(host(),catalog,{...request,task:'agents'}).recommended,null);
  assert.equal(recommend(host(),[],request).recommended,null);
  assert.equal(recommend(host(),catalog,{...request,preference:'quality'}).recommended,r.recommended);
  assert.throws(()=>choices({...request,endpoint:'http://example.com'}),/supported setup job/);
  assert.throws(()=>choices({...request,gaming:'yes'}),/supported setup job/);
});
test('setup catalog keeps only exact installed local GGUF models and refuses duplicates, malformed digests and limits',()=>{
  const d={models:[raw('good:3b',G),raw('cloud:cloud',G),raw('remote:2b',G,A,{remote_host:'example.com'}),raw('bad:3b',G,[A]),raw('bad:4b',G,A,{details:{format:'other'}}),
    raw('unknown:3b',null),raw('other:4b',G,A,{model:'something:4b'})]};
  assert.deepEqual(setupCatalog(d),[{name:'good:3b',digest:A,sizeBytes:G},{name:'unknown:3b',digest:A,sizeBytes:null}]);
  assert.deepEqual(installed(d),[{name:'good:3b',digest:A},{name:'unknown:3b',digest:A}]);
  assert.throws(()=>setupCatalog({models:[raw('good:3b',G),raw('good:3b',G,B)]}),/ambiguous/);
  assert.throws(()=>setupCatalog({models:[raw('good:3b',G),raw('GOOD:3b',G,B,{remote_host:'example.com'})]}),/ambiguous/);
  assert.throws(()=>setupCatalog({models:[raw('good:3b',G),raw('different:3b',G,B,{model:'good:3b',remote_host:'example.com'})]}),/ambiguous/);
  assert.throws(()=>setupCatalog({models:Array.from({length:129},(_,i)=>raw('model:'+i,G))}),/large/);
  assert.throws(()=>setupCatalog({models:null}),/verified/);
});
test('setup uses native confirmation for discovery and exact one-use test, with no startup calls and no arbitrary prompt',async()=>{
  const h=harness();
  assert.equal(h.seen.length,0);assert.equal(h.measures.length,0);
  const plan=await h.actions.localSetupScan(request);
  assert.deepEqual(h.seen.map(x=>x.route),['tags']);
  assert.match(h.dialogs[0].detail,/GET http:\/\/127\.0\.0\.1:11434\/api\/tags/);
  assert.ok(plan.token);assert.ok(plan.catalogAvailable);assert.equal(plan.recommended,'small:3b');
  assert.ok(!('digest' in plan.candidates[0]));
  await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:false}),/Confirm/);
  await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true,prompt:'PRIVATE'}),/Confirm/);
  assert.equal(h.seen.length,1);
  const r=await h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true});
  assert.deepEqual(h.seen.map(x=>x.route),['tags','tags','chat']);
  assert.deepEqual(h.seen[2].payload,{model:'small:3b',stream:false,keep_alive:0,options:{...OPTIONS},
    messages:[{role:'system',content:SYSTEM},{role:'user',content:PROBES.coding.prompt}]});
  assert.ok(h.dialogs[1].detail.includes(A));assert.ok(h.dialogs[1].detail.includes(PROBES.coding.prompt));assert.match(h.dialogs[1].detail,/stream off; keep_alive 0 requested/);assert.match(h.dialogs[1].detail,/Preflight: GET http:\/\/127\.0\.0\.1:11434\/api\/tags/);
  assert.equal(r.passed,true);assert.equal(r.promptTokens,24);assert.equal(r.outputTokens,1);assert.equal(h.measures.length,2);
  await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true}),/expired/);
  assert.equal(h.seen.length,3);
});
test('denied scan, unavailable daemon, denied model test and expired approval cannot produce inference',async()=>{
  const denied=harness({approval:()=>false});
  assert.equal(await denied.actions.localSetupScan(request),null);assert.equal(denied.seen.length,0);assert.equal(denied.measures.length,0);
  const off=harness({transport:async()=>{throw Error('PRIVATE daemon error');}});
  const unavailable=await off.actions.localSetupScan(request);
  assert.equal(unavailable.catalogAvailable,false);assert.equal(unavailable.recommended,null);assert.ok(!JSON.stringify(unavailable).includes('PRIVATE'));
  assert.equal(off.seen.length,1);
  const none=harness({approval:d=>d.accept==='Check device'});
  const p=await none.actions.localSetupScan(request);
  assert.equal(await none.actions.localSetupProbe({token:p.token,model:p.recommended,cloudDisabled:true}),null);
  await assert.rejects(none.actions.localSetupProbe({token:p.token,model:p.recommended,cloudDisabled:true}),/expired/);assert.equal(none.seen.length,1);
  const late=harness();
  const q=await late.actions.localSetupScan(request);late.time(10+LIFE_MS);
  await assert.rejects(late.actions.localSetupProbe({token:q.token,model:q.recommended,cloudDisabled:true}),/expired/);assert.equal(late.seen.length,1);
});
test('changed digest, changed model bytes and newly insufficient memory are refused before chat',async()=>{
  for(const variant of ['digest','size','memory','alias']){
    let scans=0;
    const h=harness({transport:async(route)=>{
      assert.equal(route,'tags','no test may be dispatched');
      scans++;
      return scans===1||variant==='memory'?tags:variant==='alias'?{models:[...tags.models,raw('other:3b',G,B,{model:'small:3b',remote_host:'example.com'})]}:{models:[raw('small:3b',variant==='size'?3*G:2*G,variant==='digest'?B:A)]};
    }});
    const plan=await h.actions.localSetupScan(request);
    if(variant==='memory')h.machine(host(8192,3000));
    await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true}),/changed|ambiguous/);
    assert.equal(h.seen.length,2);
  }
});
test('Stop All during native approval refuses dispatch; world switch while scan is pending discards late data',async()=>{
  const pending=deferred();const h=harness({approval:()=>pending.promise});
  const scan=h.actions.localSetupScan(request);h.pause();pending.resolve(true);
  await assert.rejects(scan,/stopped/);assert.equal(h.seen.length,0);
  const waiting=deferred();const w=harness({transport:()=>waiting.promise});
  const second=w.actions.localSetupScan(request);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(w.seen.length,1);
  w.changeWorld();await assert.rejects(w.actions.localSetupScan(request),/pending/);
  waiting.resolve(tags);await assert.rejects(second,/stopped/);
});
test('Stop All during the actual synthetic reply prevents late success and retains lease until the transport settles',async()=>{
  const waiting=deferred(),entered=deferred();const h=harness({transport:async(route,payload)=>{
    if(route==='tags')return tags;entered.resolve(payload);return waiting.promise;
  }});
  const p=await h.actions.localSetupScan(request);
  const probe=h.actions.localSetupProbe({token:p.token,model:p.recommended,cloudDisabled:true});
  const payload=await entered.promise;h.pause();h.resume();
  assert.equal(h.seen.at(-1).signal.aborted,true);
  await assert.rejects(h.actions.localSetupScan(request),/pending/);
  waiting.resolve({done:true,model:payload.model,message:{role:'assistant',content:'<'}});
  await assert.rejects(probe,/stopped/);
  assert.equal(h.seen.filter(x=>x.route==='chat').length,1);
});
test('unexpected tool calls are refused; wrong answer is a measured failure with no raw output or fabricated usage',async()=>{
  for(const tools of [null,[{}],{}]){
    const h=harness({transport:async(route,p)=>route==='tags'?tags:{done:true,model:p.model,message:{role:'assistant',content:'<',tool_calls:tools}}});
    const plan=await h.actions.localSetupScan(request);
    await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true}),/unexpected/);
  }
  const h=harness({transport:async(route,p)=>route==='tags'?tags:{done:true,model:p.model,message:{role:'assistant',content:'incorrect PRIVATE'},prompt_eval_count:-1}});
  const plan=await h.actions.localSetupScan(request);
  const result=await h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true});
  assert.equal(result.passed,false);assert.equal(result.promptTokens,null);assert.equal(result.outputTokens,null);assert.ok(!JSON.stringify(result).includes('PRIVATE'));
});

test('explicit navigation cancellation during a pending native test approval never reaches the daemon',async()=>{
  const pending=deferred();
  const h=harness({approval:d=>d.accept==='Check device'?true:pending.promise});
  const plan=await h.actions.localSetupScan(request);
  const probe=h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true});
  assert.equal(h.actions.localSetupCancel(),true);
  pending.resolve(true);
  await assert.rejects(probe,/stopped/);
  assert.equal(h.seen.length,1);
});
test('synthetic request timeout aborts the transport and rejects a late answer',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const waiting=deferred(),entered=deferred();
  const h=harness({transport:async(route,payload,signal)=>{
    if(route==='tags')return tags;
    entered.resolve({payload,signal});
    return waiting.promise;
  }});
  const plan=await h.actions.localSetupScan(request);
  const probe=h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true});
  const {payload,signal}=await entered.promise;
  t.mock.timers.tick(45000);
  assert.equal(signal.aborted,true);
  await assert.rejects(h.actions.localSetupScan(request),/pending/);
  waiting.resolve({done:true,model:payload.model,message:{role:'assistant',content:'<'}});
  await assert.rejects(probe,/stopped/);
});

test('explicit truncated model result cannot pass the synthetic test even if it contains the expected answer',async()=>{
  const h=harness({transport:async(route,p)=>route==='tags'?tags:{done:true,done_reason:'length',model:p.model,message:{role:'assistant',content:'<'}}});
  const plan=await h.actions.localSetupScan(request);
  await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true}),/unexpected/);
});

test('a reply beyond the monotonic test deadline cannot pass even if the timer callback is delayed',async()=>{
  const h=harness({transport:async(route,p)=>{
    if(route==='tags')return tags;
    h.time(45010);
    return {done:true,model:p.model,message:{role:'assistant',content:'<'}};
  }});
  const plan=await h.actions.localSetupScan(request);
  await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true}),/timed out/);
});

test('slow synchronous native memory remeasurement cannot dispatch after test deadline or review expiry',async()=>{
  for(const expiry of [false,true]){
    const h=harness({onMeasure:count=>{
      if(count===2)h.time(expiry?10+LIFE_MS:45011);
    }});
    const plan=await h.actions.localSetupScan(request);
    if(expiry)h.time(90010);
    await assert.rejects(h.actions.localSetupProbe({token:plan.token,model:plan.recommended,cloudDisabled:true}),expiry?/approval expired/:/timed out/);
    assert.deepEqual(h.seen.map(x=>x.route),['tags','tags'],'no synthetic chat is dispatched after either deadline');
  }
});
