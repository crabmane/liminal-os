'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {randomUUID}=require('node:crypto');
const {prepareLocalEmbedding,LIMIT}=require('../src/harness/local-embedding-review');
function fixture(){
  const projectId=randomUUID(),digest='a'.repeat(64);
  const state={worldId:'mall',instance:randomUUID(),generation:randomUUID(),projectId,model:'embeddinggemma:latest',digest,dimensions:2,query:'query one',records:[
    {id:randomUUID(),projectId,version:1,sha256:'b'.repeat(64),title:'first',source:'document',snippet:'selected first text'},
    {id:randomUUID(),projectId,version:2,sha256:'c'.repeat(64),title:'second',source:'user',snippet:'selected second text'}]};
  const tags={models:[{name:state.model,model:state.model,digest,details:{format:'gguf'}}]};
  const reply={model:state.model,embeddings:[[1,0],[0,1],[0.8,0.6]],prompt_eval_count:12};
  return {state,tags,reply,read:()=>structuredClone(state)};
}
function transport(f,mutate=()=>{}){
  const calls=[],destroyed=[];
  const requestImpl=(options,callback)=>{
    const req=new EventEmitter();req.destroy=()=>destroyed.push('request');
    req.end=body=>{
      const call={options,body};calls.push(call);
      const plan={data:options.path==='/api/tags'?structuredClone(f.tags):structuredClone(f.reply),headers:{'content-type':'application/json'},status:200,delay:0};
      mutate(plan,call,calls.length);
      if(plan.never)return;
      const respond=()=>{
        const res=new EventEmitter();res.statusCode=plan.status;res.headers=plan.headers;res.destroy=()=>destroyed.push('response');
        callback(res);
        const chunks=plan.chunks??[Buffer.from(JSON.stringify(plan.data))];
        for(const chunk of chunks)res.emit('data',chunk);
        res.emit('end');
      };
      if(plan.delay)setTimeout(respond,plan.delay);else queueMicrotask(respond);
    };
    return req;
  };
  return {requestImpl,calls,destroyed};
}
const approve=p=>({approved:true,fingerprint:p.fingerprint});
test('exact review, canonical local model, bounded real cosine and no vectors/private snippets in result',async()=>{
  const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f);
  assert.ok(Object.isFrozen(p.review.body.input));assert.ok(Object.isFrozen(p.review.snapshot.records[0]));
  assert.deepEqual(p.review.body.input,[f.state.query,...f.state.records.map(r=>r.snippet)]);
  assert.match(p.review.disclosure,/may relay/);
  assert.equal(t.calls.length,0);
  const r=await p.run(approve(p),{requestImpl:t.requestImpl});
  assert.deepEqual(t.calls.map(c=>c.options.path),['/api/tags','/api/embed','/api/tags']);
  assert.ok(t.calls.every(c=>c.options.hostname==='127.0.0.1'&&c.options.port===11434&&c.options.agent===false));
  assert.deepEqual(JSON.parse(t.calls[1].body),{model:f.state.model,input:p.review.body.input,truncate:false,dimensions:2,keep_alive:'0s'});
  assert.deepEqual(r.ranking.map(x=>[x.id,x.score]),[[f.state.records[1].id,0.8],[f.state.records[0].id,0]]);
  assert.equal(r.inputTokens,12);assert.equal(r.usageSource,'reported');
  assert.doesNotMatch(JSON.stringify(r),/query one|selected first text|embeddings/);
  await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));assert.equal(t.calls.length,3);
});
test('invalid scope, credential-shaped text, cloud or noncanonical tag and malformed selection rejected at preparation',()=>{
  for(const modify of [s=>s.model='embed:cloud',s=>s.model='embed',s=>s.model='https://x/model:tag',s=>s.records[0].projectId=null,
    s=>s.records[1].id=s.records[0].id,s=>s.query='sk-abcdefghijklmnopqrstuvwxyz0123456789',s=>s.records[0].snippet='x'.repeat(LIMIT.textBytes+1),
    s=>s.records[0].version=0,s=>s.dimensions=LIMIT.dimensions+1,s=>s.records[0].source='private',s=>s.records[0].extra='unsafe']){
    const f=fixture();modify(f.state);assert.throws(()=>prepareLocalEmbedding(f.read));
  }
});
test('scope/version/generation drift and local digest/remote metadata fail before sending text or ranking',async()=>{
  for(const drift of [s=>s.generation=randomUUID(),s=>s.records[0].version++,s=>s.records[0].snippet+=' edited',s=>s.instance=randomUUID()]){
    const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f,(_,c)=>{if(c.options.path==='/api/tags')drift(f.state);});
    await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));assert.equal(t.calls.length,1);
  }
  for(const mutate of [d=>d.models[0].remote_host='example.com',d=>d.models[0].digest='b'.repeat(64),d=>d.models.push(structuredClone(d.models[0])),d=>d.models.push({...d.models[0],remote_host:"remote.example"})]){
    const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f,plan=>mutate(plan.data));
    await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));assert.equal(t.calls.length,1);
  }
  for(const late of ['scope','digest']){
    const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f,(plan,_,n)=>{if(n===3){if(late==='scope')f.state.instance=randomUUID();else plan.data.models[0].digest='b'.repeat(64);}});
    await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));assert.equal(t.calls.length,3);
  }
});
test('malformed vectors, redirects, unbounded and inconsistent bodies refuse and never rank',async()=>{
  const cases=[
    p=>p.data.embeddings=[[1,0],[0,1]],p=>p.data.embeddings[1]=[1],p=>p.data.embeddings[1]=[0,0],p=>p.data.embeddings[1]=[1,1],
    p=>p.data.embeddings[1]=['1',0],p=>p.data.embeddings[1]=[Infinity,0],p=>p.data.model='another:model',p=>p.data.tool_calls=[],
    p=>p.status=302,p=>p.headers['content-length']='1',p=>p.headers['content-encoding']='gzip',p=>p.chunks=[Buffer.alloc(0)],
    p=>p.chunks=Array.from({length:LIMIT.fragments+1},()=>Buffer.from(' ')),p=>p.chunks=[Buffer.alloc(LIMIT.responseBytes+1)],
    p=>p.chunks=[Buffer.from([0xff])]
  ];
  for(const bad of cases){
    const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f,(plan,c)=>{if(c.options.path==='/api/embed')bad(plan);});
    await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));assert.equal(t.calls.length,2);
  }
});
test('abort before dispatch and deadline/late transport cleanup, no retry',async()=>{
  const f=fixture(),controller=new AbortController(),p=prepareLocalEmbedding(f.read),t=transport(f);
  controller.abort();await assert.rejects(p.run(approve(p),{signal:controller.signal,requestImpl:t.requestImpl}));assert.equal(t.calls.length,0);
  const q=prepareLocalEmbedding(f.read,{timeoutMs:15}),late=transport(f,plan=>{plan.delay=40;});
  await assert.rejects(q.run(approve(q),{requestImpl:late.requestImpl}));await new Promise(r=>setTimeout(r,60));
  assert.equal(late.calls.length,1);assert.ok(late.destroyed.includes('request'));assert.ok(late.destroyed.includes('response'));
  const a=new AbortController(),pending=prepareLocalEmbedding(f.read),wait=transport(f,plan=>{plan.never=true;setTimeout(()=>a.abort(),5);});
  await assert.rejects(pending.run(approve(pending),{signal:a.signal,requestImpl:wait.requestImpl}));assert.equal(wait.calls.length,1);assert.ok(wait.destroyed.includes('request'));
});

test('independent hrtime enforces the exact total deadline during tags and embedding despite a frozen performance clock',async()=>{
  const {performance}=require('node:perf_hooks'),{hrtime}=require('node:process');
  const priorPerformance=Object.getOwnPropertyDescriptor(performance,'now'),priorHr=Object.getOwnPropertyDescriptor(hrtime,'bigint');
  let clock=1000000000n;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>100});
  Object.defineProperty(hrtime,'bigint',{...priorHr,value:()=>clock});
  try{
    // Same 10ms production deadline; the independent clock advances only at
    // the chosen synthetic transport stage, so a scheduler delay cannot
    // accidentally make the embedding-specific case expire during tags.
    // Positive control: valid replies with neither clock advancing.
    {
      const f=fixture(),p=prepareLocalEmbedding(f.read,{timeoutMs:10}),t=transport(f);
      const result=await p.run(approve(p),{requestImpl:t.requestImpl});
      assert.deepEqual(t.calls.map(c=>c.options.path),['/api/tags','/api/embed','/api/tags']);
      assert.equal(result.ranking.length,2);
      assert.deepEqual(t.destroyed,[]);
    }
    // Early deadline expiry is correct after tags only. Expiry during
    // embedding must prevent ranking and the post-inference digest check.
    // The response still arrives after the controlled clock advance; the
    // native transport must destroy both request and late response.
    for(const [stallRoute,expected] of [
      ['/api/tags',['/api/tags']],
      ['/api/embed',['/api/tags','/api/embed']]
    ]){
      const f=fixture(),p=prepareLocalEmbedding(f.read,{timeoutMs:10}),start=clock;
      const t=transport(f,(_,c)=>{if(c.options.path===stallRoute)clock+=30000000n;});
      await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));
      assert.equal(clock-start,30000000n);
      assert.deepEqual(t.calls.map(c=>c.options.path),expected);
      assert.ok(t.destroyed.includes('request'));
      assert.ok(t.destroyed.includes('response'));
      await new Promise(resolve=>setImmediate(resolve));
      assert.deepEqual(t.calls.map(c=>c.options.path),expected,'no late ranking or post-inference dispatch');
      await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));
      assert.deepEqual(t.calls.map(c=>c.options.path),expected,'consumed review cannot retry');
    }
  }finally{
    Object.defineProperty(hrtime,'bigint',priorHr);
    if(priorPerformance)Object.defineProperty(performance,'now',priorPerformance);else delete performance.now;
  }
});

test('each invocation consumes review including denial and wrong fingerprint',async()=>{
  for(const wrong of [{approved:false},{approved:true,fingerprint:'wrong'}]){
    const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f);
    await assert.rejects(p.run(wrong,{requestImpl:t.requestImpl}));
    await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));
    assert.equal(t.calls.length,0);
  }
});
const duplicateCases=[
    ['/api/tags',f=>`{"models":[{"remote_host":"remote.example"}],"models":${JSON.stringify(f.tags.models)}}`,1],
    ['/api/tags',f=>`{"models":[{"name":"${f.state.model}","model":"${f.state.model}","digest":"${f.state.digest}","remote_host":"remote.example","remote\\u005fhost":"","details":{"format":"gguf"}}]}`,1],
    ['/api/embed',f=>`{"model":"${f.state.model}","embeddings":[[0,0]],"embeddi\\u006egs":${JSON.stringify(f.reply.embeddings)}}`,2],
    ['/api/tags',f=>JSON.stringify({...f.tags,extra:JSON.parse('['.repeat(40)+'0'+']'.repeat(40))}),1]
  ];
for(const [i,[route,body,count]] of duplicateCases.entries())test('strict JSON duplicate/depth '+i+' rejects '+route,async()=>{
  const f=fixture(),p=prepareLocalEmbedding(f.read),t=transport(f,(plan,c)=>{if(c.options.path===route)plan.chunks=[Buffer.from(body(f))];});
  await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));
  assert.equal(t.calls.length,count);
});
test('hostile Buffer length shadow and proxy callback refuse without uncaught callback error',async()=>{
  const f=fixture();
  for(const make of [
    ()=>{const b=Buffer.from(JSON.stringify(f.tags));Object.defineProperty(b,'length',{value:1});return b;},
    ()=>{const b=Buffer.from(JSON.stringify(f.tags));Object.defineProperty(b,'byteLength',{value:1});return b;},
    ()=>new Proxy(Buffer.from(JSON.stringify(f.tags)),{})
  ]){
    const p=prepareLocalEmbedding(f.read,{timeoutMs:100}),t=transport(f,plan=>{plan.chunks=[make()];});
    await assert.rejects(p.run(approve(p),{requestImpl:t.requestImpl}));assert.equal(t.calls.length,1);
  }
});
