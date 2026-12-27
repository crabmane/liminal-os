'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {prepareOpenAI,validateOpenAI,ENDPOINT,LIMIT}=require('../src/harness/openai-advisory');
const key='sk-proj-synthetic-Only_1234567890';
const config={kind:'openai-advisory',model:'gpt-6.2-sol',keyEnv:'OPENAI_COUNCIL_API_KEY'};
const messages=[{role:'system',content:'Provide advisory text only.'},{role:'user',content:'Review the plan.'}];
const reply=()=>({object:'chat.completion',model:config.model,id:'chatcmpl-fixture',choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:'Advisory only.',refusal:null,annotations:[]},logprobs:null}],usage:{prompt_tokens:30,completion_tokens:12,total_tokens:42,prompt_tokens_details:{cached_tokens:4},completion_tokens_details:{reasoning_tokens:7}}});
const json=(r)=>new Response(JSON.stringify(r),{status:200,headers:{'content-type':'application/json'}});
const approve=p=>({approved:true,approvedExternal:true,fingerprint:p.fingerprint});
function make(overrides={},fetchImpl=async()=>json(reply())){
  const scope={organizationId:'org',worldId:'world',instance:{},owner:{}};
  let current=scope,reads=0,calls=0;
  const signal=new AbortController();
  const input={scope,messages:structuredClone(messages),maxOutputTokens:128,timeoutMs:1000,...overrides};
  const p=prepareOpenAI(config,input,{currentScope:()=>current,readEnv:n=>{assert.equal(n,config.keyEnv);reads++;return key;},fetchImpl:(...a)=>{calls++;return fetchImpl(...a);}});
  return {p,input,signal,calls:()=>calls,reads:()=>reads,change:()=>current={...scope,owner:{}},run:(a=approve(p))=>p.run(a,{signal:signal.signal})};
}
test('exact immutable review, no secret before approval, direct one request and honest usage',async()=>{
 const f=make({},async(url,init)=>{
  assert.equal(url,ENDPOINT);assert.equal(init.method,'POST');assert.equal(init.redirect,'error');
  assert.equal(init.headers.authorization,'Bearer '+key);assert.equal(init.headers['accept-encoding'],'identity');
  assert.deepEqual(JSON.parse(init.body),{model:config.model,messages:[{role:'developer',content:messages[0].content},messages[1]],max_completion_tokens:128,n:1,stream:false,store:false});
  assert(!init.body.includes(key));return json(reply());
 });
 assert.equal(f.reads(),0);assert.equal(f.calls(),0);assert(Object.isFrozen(f.p.review.body.messages[0]));
 f.input.messages[1].content='mutated';
 assert.notEqual(f.p.fingerprint,make().p.fingerprint);
 assert.deepEqual(await f.run(),{text:'Advisory only.',toolCalls:[],stopReason:'stop',usage:{source:'reported',inputTokens:30,outputTokens:12,reasoningTokens:7,cacheReadInputTokens:4,totalTokens:42,requestedMaxTokens:128}});
 await assert.rejects(f.run(),/Approval/);assert.equal(f.calls(),1);assert.equal(f.reads(),1);
});
test('unapproved, foreign scope, stale ticket and abort are consumed without key or request',async()=>{
 for(const action of [f=>f.run({...approve(f.p),approvedExternal:false}),f=>f.run(approve(make().p)),f=>{f.change();return f.run();},f=>{f.signal.abort();return f.run();}]){
  const f=make();await assert.rejects(action(f));await assert.rejects(f.run());assert.equal(f.reads(),0);assert.equal(f.calls(),0);
 }
});
test('reject arbitrary config, credential input, malformed chat, hidden accessors and other endpoints',()=>{
 for(const x of [{model:'https://other.invalid'},{model:'gpt-6\n'},{keyEnv:'HOME'},{keyEnv:'OPENAI_API_KEY\n'},{endpoint:'https://other.invalid'},{keyEnv:key}])assert.throws(()=>validateOpenAI({...config,...x}));
 for(const m of [[{role:'tool',content:'x'}],[{role:'user',content:key}],[{role:'user',content:'x',tools:[]}],[{role:'user',content:'<thinking>private</thinking>'}],[{role:'user',content:'x'.repeat(LIMIT.requestBytes+1)}],[{role:'user',get content(){assert.fail('getter accessed');}}]])assert.throws(()=>make({messages:m}));
});
test('only visible response; ignore private auxiliary fields, no unknown usage fabricated',async()=>{
 let r=reply();r.choices[0].message.reasoning='hidden synthetic detail';delete r.usage;
 const f=make({},async()=>json(r));const v=await f.run();assert.equal(v.text,'Advisory only.');assert.equal(v.usage.source,'unknown');assert.equal(v.usage.outputTokens,null);assert(!JSON.stringify(v).includes('hidden synthetic detail'));
 r=reply();r.choices[0].finish_reason='length';assert.equal((await make({},async()=>json(r)).run()).stopReason,'length');
});
test('refuse tools, malformed role/model, refusal, annotations, modality, counts and private tags',async()=>{
 for(const mutate of [r=>r.model='gpt-different',r=>r.choices.push(r.choices[0]),r=>r.choices[0].finish_reason='tool_calls',r=>r.choices[0].message.tool_calls=[{}],r=>r.choices[0].message.function_call={},r=>r.choices[0].message.refusal='declined',r=>r.choices[0].message.role='user',r=>r.choices[0].message.annotations=[{}],r=>r.choices[0].message.audio={},r=>r.choices[0].message.content='<analysis>text</analysis>',r=>r.usage.completion_tokens=129,r=>r.usage.total_tokens=50,r=>r.usage.completion_tokens_details.reasoning_tokens=13,r=>r.usage.prompt_tokens_details.cached_tokens=31,r=>r.usage.prompt_tokens='30',r=>r.usage.prompt_tokens_details.audio_tokens=1]){
  const r=reply();mutate(r);await assert.rejects(make({},async()=>json(r)).run(),/failed/);
 }
});
test('reflected key raw, encoded, hidden, request encoded, provider errors never returned',async()=>{
 const b=Buffer.from(key);
 for(const variant of [key,b.toString('base64'),b.toString('base64url'),b.toString('hex').toUpperCase(),[...b].map(x=>'%'+x.toString(16)).join(''),[...b].map(x=>'\\u00'+x.toString(16)).join(''),[...b].map(x=>'&#'+x+';').join('')]){
  const r=reply();r.choices[0].message.content=variant;await assert.rejects(make({},async()=>json(r)).run(),e=>!String(e.stack).includes(variant));
 }
 const hidden=reply();hidden.extra=key;await assert.rejects(make({},async()=>json(hidden)).run(),/failed/);
 const f=make({messages:[{role:'user',content:b.toString('base64')}]});await assert.rejects(f.run(),/Credentials/);assert.equal(f.calls(),0);
 await assert.rejects(make({},async()=>{throw Error(key);}).run(),e=>!String(e.stack).includes(key));
});
test('invalid wire, duplicates, depth, redirect, encoding, length and UTF8 rejected',async()=>{
 const strings=['not json','{"object":"chat.completion","object":"chat.completion"}',JSON.stringify(reply()).replace('"role":"assistant"','"role":"assistant","r\\u006fle":"assistant"'),JSON.stringify({...reply(),extra:'['.repeat(70)}).replace('"extra":"'+ '['.repeat(70)+'"','"extra":'+'['.repeat(70)+'null'+']'.repeat(70))];
 const rs=strings.map(s=>new Response(s,{headers:{'content-type':'application/json'}}));
 rs.push(new Response('bad',{status:302}),new Response('bad',{status:401}),new Response('{}',{headers:{'content-type':'application/json','content-encoding':'gzip'}}),new Response('{}',{headers:{'content-type':'application/json','content-length':'1'}}),new Response(new Uint8Array([255]),{headers:{'content-type':'application/json'}}),new Response(new Uint8Array(LIMIT.responseBytes+1),{headers:{'content-type':'application/json'}}));
 for(const r of rs)await assert.rejects(make({},async()=>r).run(),/failed/);
});
test('fragment cap, stale scope after fetch and cancellation of late ignored-abort body',async()=>{
 let cancels=0;const r=new Response(new ReadableStream({pull(c){c.enqueue(new Uint8Array([32]));},cancel(){cancels++;}}),{headers:{'content-type':'application/json'}});
 await assert.rejects(make({},async()=>r).run());assert.equal(cancels,1);
 let f;f=make({},async()=>{f.change();return json(reply());});await assert.rejects(f.run(),/failed/);
 let release;let lateCancel=0;f=make({timeoutMs:25},()=>new Promise(r=>release=r));const pending=f.run();await assert.rejects(pending,/timed out/);
 release(new Response(new ReadableStream({cancel(){lateCancel++;}}),{headers:{'content-type':'application/json'}}));await new Promise(r=>setTimeout(r,20));assert.equal(lateCancel,1);assert.equal(f.calls(),1);
});
test('scope changes during key lookup or fragmented response cannot egress or publish',async()=>{
 const scope={organizationId:'org',worldId:'world',instance:{},owner:{}};let current=scope,calls=0;
 const p=prepareOpenAI(config,{scope,messages,maxOutputTokens:128,timeoutMs:1000},{currentScope:()=>current,readEnv:()=>{current={...scope,instance:{}};return key;},fetchImpl:()=>{calls++;}});
 await assert.rejects(p.run(approve(p),{signal:new AbortController().signal}));assert.equal(calls,0);
 let f;const raw=Buffer.from(JSON.stringify(reply()));f=make({},async()=>new Response(new ReadableStream({start(c){c.enqueue(raw.subarray(0,5));},pull(c){f.change();c.enqueue(raw.subarray(5));c.close();}}),{headers:{'content-type':'application/json'}}));await assert.rejects(f.run());
});
test('frozen performance clock cannot defeat native monotonic deadline during endless fragments',async()=>{
 const {performance}=require('node:perf_hooks'),{hrtime}=require('node:process');
 const original=Object.getOwnPropertyDescriptor(performance,'now'),originalHr=Object.getOwnPropertyDescriptor(hrtime,'bigint');
 let clock=1000000000n;
 Object.defineProperty(performance,'now',{configurable:true,value:()=>10});
 Object.defineProperty(hrtime,'bigint',{...originalHr,value:()=>clock});
 try{
  // A real 20 ms total budget can legitimately expire before fetch. Drive
  // the independent monotonic clock at explicit fixture stages, not across
  // a wall-time busy wait, so this fragment test cannot accidentally expire
  // in credential validation under a loaded scheduler.
  const positive=make({timeoutMs:20});
  assert.equal((await positive.run()).text,'Advisory only.');assert.equal(positive.calls(),1);
  let cancelled=0,reads=0,transportSignal;const start=clock;
  const f=make({timeoutMs:20},async(_url,init)=>{
   transportSignal=init.signal;
   return {status:200,url:ENDPOINT,redirected:false,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({
    read:async()=>{reads++;clock+=5000000n;return {done:false,value:new Uint8Array([32])};},
    cancel:()=>{cancelled++;}
   })}};
  });
  await assert.rejects(f.run(),/timed out/);
  assert.equal(clock-start,20000000n);assert.equal(reads,4);
  assert.equal(cancelled,1);assert.equal(f.calls(),1);assert.equal(f.reads(),1);assert.equal(transportSignal.aborted,true);
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(f.run(),/Approval/);
  assert.equal(reads,4);assert.equal(cancelled,1);assert.equal(f.calls(),1);

  // The same exact budget expiring after the approved named key read
  // legitimately performs zero fetches and has no response body to cancel.
  let keyReads=0,calls=0,earlyCancel=0;const before=clock,scope={organizationId:'org',worldId:'world',instance:{},owner:{}};
  const early=prepareOpenAI(config,{scope,messages,maxOutputTokens:128,timeoutMs:20},{
   currentScope:()=>scope,readEnv:n=>{assert.equal(n,config.keyEnv);keyReads++;clock+=20000000n;return key;},
   fetchImpl:async()=>{calls++;return {status:200,url:ENDPOINT,redirected:false,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({read:async()=>({done:true}),cancel:()=>{earlyCancel++;}})}};}
  });
  const signal=new AbortController().signal;
  await assert.rejects(early.run(approve(early),{signal}),/timed out/);
  assert.equal(clock-before,20000000n);assert.equal(keyReads,1);assert.equal(calls,0);assert.equal(earlyCancel,0);
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(early.run(approve(early),{signal}),/Approval/);
  assert.equal(keyReads,1);assert.equal(calls,0);assert.equal(earlyCancel,0);
 }finally{
  Object.defineProperty(hrtime,'bigint',originalHr);
  if(original)Object.defineProperty(performance,'now',original);else delete performance.now;
 }
});
test('intrinsic typed-array bounds reject spoofed view properties and malformed terminal read records',async()=>{
 const good=Buffer.from(JSON.stringify(reply()));
 const padded=Buffer.from(JSON.stringify({...reply(),extra:'x'.repeat(LIMIT.responseBytes+1000)}));
 Object.defineProperty(padded,'byteLength',{value:1});
 const short=Buffer.from(good);Object.defineProperty(short,'byteOffset',{value:0});
 const buffered=Buffer.from(good);Object.defineProperty(buffered,'buffer',{value:new ArrayBuffer(1)});
 const sequences=[[{done:false,value:padded},{done:true}], [{done:false,value:short},{done:true}],
   [{done:false,value:buffered},{done:true}],[{done:0,value:good},{done:true}],[{done:false,value:good},{done:true,value:Buffer.from('ignored')}],
   [{get done(){assert.fail('done getter invoked');},value:good}]];
 for(const sequence of sequences){
  let cancel=0,i=0;
  const f=make({},async()=>({status:200,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({read:async()=>sequence[i++],cancel:()=>{cancel++;}})}}));
  await assert.rejects(f.run(),/failed/);assert.equal(cancel,1);
 }
 // Ordinary actual subview with nonzero offset must still work, only the
 // intrinsic byte span is counted and copied, not the entire backing buffer.
 const backing=Buffer.concat([Buffer.from('prefix'),good,Buffer.from('suffix')]);
 let i=0;const f=make({},async()=>({status:200,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({read:async()=>i++===0?{done:false,value:backing.subarray(6,6+good.length)}:{done:true},cancel(){}})}}));
 assert.equal((await f.run()).text,'Advisory only.');
});
test('reject root and choice tool metadata, reflected known private trace including nested data, unknown fields',async()=>{
 for(const mutate of [r=>r.tool_calls=[{}],r=>r.choices[0].tool_calls=[{}],r=>r.choices[0].message.reasoning_content=r.choices[0].message.content,r=>r.choices[0].message.reasoning_details={detail:r.choices[0].message.content},r=>r.reasoning_trace='prefix '+r.choices[0].message.content,r=>r.choices[0].analysis=r.choices[0].message.content,r=>r.choices[0].unknown='unexpected']){
  const r=reply();mutate(r);await assert.rejects(make({},async()=>json(r)).run(),/failed/);
 }
});
test('split encoded credential across approved text messages is refused before egress',async()=>{
 const encoded=Buffer.from(key).toString('base64');
 const f=make({messages:[{role:'system',content:encoded.slice(0,20)},{role:'user',content:encoded.slice(20)}]});
 await assert.rejects(f.run(),/Credentials/);assert.equal(f.calls(),0);
});
