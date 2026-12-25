'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareAdvisoryRoute}=require('../src/harness/advisory-route');
const {ORIGIN}=require('../src/harness/gemini-advisory');
const {ENDPOINT}=require('../src/harness/anthropic-advisory');
const scope={organizationId:'fixture-org',worldId:'fixture-world',instance:{},owner:{}};
const local={kind:'ollama',model:'fixture:latest',endpoint:'http://127.0.0.1:11434'};
const script={kind:'scripted',script:[{say:'Scripted fixture only.'}]};
const gemini={kind:'gemini-advisory',model:'gemini-fixture',keyEnv:'FIXTURE_GEMINI_KEY'};
const anthropic={kind:'anthropic-advisory',model:'claude-fixture',keyEnv:'ANTHROPIC_FIXTURE_API_KEY'};
const GKEY='fixture-gemini-key-1234567890',AKEY='sk-ant-fixture-key-1234567890';
const GURL=ORIGIN+'/v1beta/models/'+gemini.model+':generateContent';
const input=()=>({scope,messages:[{role:'system',content:'Give only public advisory text.'},{role:'user',content:'Compare the owner plan.'}],maxOutputTokens:128,timeoutMs:1000});
const approval=(p,remote=p.review.external)=>({approved:true,approvedExternal:remote,fingerprint:p.fingerprint});
const signal=()=>new AbortController().signal;
function response(v,url){const r=new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});if(url)Object.defineProperty(r,'url',{value:url});return r;}
const gbody={candidates:[{content:{role:'model',parts:[{text:'Private thought fixture',thought:true},{text:'Public Gemini answer.'}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:4,thoughtsTokenCount:2,totalTokenCount:16}};
const abody={type:'message',role:'assistant',model:anthropic.model,stop_reason:'end_turn',content:[{type:'thinking',thinking:'Private thought fixture',signature:'private-signature'},{type:'text',text:'Public Claude answer.'}],usage:{input_tokens:12,output_tokens:5}};
const lbody={model:local.model,done:true,done_reason:'stop',message:{role:'assistant',content:'Public local answer.',thinking:'Private thought fixture'},prompt_eval_count:14,eval_count:6};
const safe=v=>assert.doesNotMatch(JSON.stringify(v),/fixture-gemini-key|sk-ant-fixture|FIXTURE_GEMINI_KEY|ANTHROPIC_FIXTURE_API_KEY|127\.0\.0\.1|generativelanguage\.googleapis|api\.anthropic\.com|Private thought fixture|private-signature/);
test('actual selected local/scripted and remote adapters, immutable profile, no fallback and uniform usage',async t=>{
 const localCalls=[],cloudCalls=[],reads=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{localCalls.push({url,opts});return response(lbody);});
 const deps={currentScope:()=>scope,readEnv:name=>{reads.push(name);return name===gemini.keyEnv?GKEY:AKEY;},fetchImpl:async(url,opts)=>{cloudCalls.push({url,opts});return url===GURL?response(gbody,GURL):response(abody,ENDPOINT);}};
 for(const cfg of [local,script,gemini,anthropic]){
   const p=prepareAdvisoryRoute(cfg,input(),deps);safe(p.review);assert.equal(Object.isFrozen(p.review.messages[0]),true);
   const r=await p.run(approval(p),{signal:signal()});safe(r);assert.equal(r.providerKind,cfg.kind);assert.equal(r.cost,'unknown');
   if(cfg===script){assert.equal(r.scripted,true);assert.equal(r.model,null);assert.equal(r.usage.source,'scripted');}
   else assert.equal(r.usage.source,'reported');
   await assert.rejects(p.run(approval(p),{signal:signal()}));
 }
 assert.equal(localCalls.length,1);assert.equal(localCalls[0].url,local.endpoint+'/api/chat');assert.equal(cloudCalls.length,2);assert.deepEqual(cloudCalls.map(x=>x.url),[GURL,ENDPOINT]);
 assert.deepEqual(reads,[gemini.keyEnv,anthropic.keyEnv]);assert.equal(cloudCalls[0].opts.headers['x-goog-api-key'],GKEY);assert.equal(cloudCalls[1].opts.headers.authorization,'Bearer '+AKEY);
 for(const {opts} of [...localCalls,...cloudCalls])assert.equal(Object.hasOwn(JSON.parse(opts.body),'tools'),false);
});
test('approval and scope before key lookup, strict shape/credentials, immutable request snapshot',async()=>{
 let reads=0,calls=0,current=scope;
 const deps={currentScope:()=>current,readEnv:()=>{reads++;return GKEY;},fetchImpl:async()=>{calls++;return response(gbody,GURL);}};
 for(const cfg of [{...gemini,endpoint:'https://evil.invalid'},{...anthropic,keyEnv:'OTHER_KEY'},{kind:'openai-compatible',model:'x'},{...local,endpoint:'http://localhost:11434'},{kind:'scripted',script:[{say:'x',tool:{name:'execute'}}]}])assert.throws(()=>prepareAdvisoryRoute(cfg,input(),deps));
 for(const bad of [{...input(),messages:[{role:'system',content:'x'},{role:'tool',content:'y'}]},{...input(),messages:[{role:'system',content:'x'},{role:'user',content:'<think>private</think>'}]},{...input(),maxOutputTokens:257},{...input(),tools:[]}])assert.throws(()=>prepareAdvisoryRoute(gemini,bad,deps));
 const p=prepareAdvisoryRoute(gemini,input(),deps);
 await assert.rejects(p.run(approval(p,false),{signal:signal()}));assert.equal(reads,0);
 await assert.rejects(p.run(approval(p),{signal:signal()}));assert.equal(reads,0);
 const stale=prepareAdvisoryRoute(gemini,input(),deps);current={...scope,instance:{}};await assert.rejects(stale.run(approval(stale),{signal:signal()}));assert.equal(reads,0);assert.equal(calls,0);
 current=scope;const cfg={...gemini},req=input(),snapshot=prepareAdvisoryRoute(cfg,req,deps);cfg.model='gemini-foreign';req.messages[1].content='Mutated private';req.scope={...scope,owner:{}};
 assert.equal(snapshot.review.model,gemini.model);assert.equal(snapshot.review.messages[1].content,'Compare the owner plan.');await snapshot.run(approval(snapshot),{signal:signal()});assert.equal(reads,1);assert.equal(calls,1);
});
test('actual cloud malformed tool or hidden output and failures never fallback, stale/abort results withheld',async()=>{
 for(const [cfg,b,url,key] of [[gemini,{...gbody,candidates:[{content:{role:'model',parts:[{functionCall:{name:'exec'}}]},finishReason:'STOP'}]},GURL,GKEY],
   [anthropic,{...abody,content:[{type:'tool_use',name:'exec',input:{}}]},ENDPOINT,AKEY],
   [gemini,{...gbody,candidates:[{content:{role:'model',parts:[{text:'<think>private</think>'}]},finishReason:'STOP'}]},GURL,GKEY]]){
   let calls=0;const p=prepareAdvisoryRoute(cfg,input(),{currentScope:()=>scope,readEnv:()=>key,fetchImpl:async()=>{calls++;return response(b,url);}});
   await assert.rejects(p.run(approval(p),{signal:signal()}));assert.equal(calls,1);
 }
 let current=scope,release,calls=0;
 const make=()=>prepareAdvisoryRoute(gemini,input(),{currentScope:()=>current,readEnv:()=>GKEY,fetchImpl:()=>{calls++;return new Promise(r=>release=r);}});
 const p=make(),pending=p.run(approval(p),{signal:signal()});current={...scope,owner:{}};release(response(gbody,GURL));await assert.rejects(pending);assert.equal(calls,1);
 current=scope;const q=make(),ctrl=new AbortController(),aborted=q.run(approval(q),{signal:ctrl.signal});ctrl.abort();await assert.rejects(aborted);release(response(gbody,GURL));assert.equal(calls,2);
});
test('cloud route cannot read named credentials while denied/stale or dispatch if scope changes during credential lookup; local failure stays local',async t=>{
 for(const cfg of [gemini,anthropic]){
   let active=scope,reads=0,calls=0;
   const deps={currentScope:()=>active,readEnv:()=>{reads++;active={...scope,owner:{}};return cfg===gemini?GKEY:AKEY;},fetchImpl:()=>{calls++;assert.fail('stale scope cannot dispatch');}};
   const denied=prepareAdvisoryRoute(cfg,input(),deps);await assert.rejects(denied.run(approval(denied,false),{signal:signal()}));assert.equal(reads,0);
   await assert.rejects(denied.run(approval(denied),{signal:signal()}));assert.equal(reads,0);
   const stale=prepareAdvisoryRoute(cfg,input(),deps);active={...scope,worldId:'world-two'};await assert.rejects(stale.run(approval(stale),{signal:signal()}));assert.equal(reads,0);
   active=scope;const late=prepareAdvisoryRoute(cfg,input(),deps);await assert.rejects(late.run(approval(late),{signal:signal()}));assert.equal(reads,1);assert.equal(calls,0);
 }
 let localCalls=0;t.mock.method(globalThis,'fetch',()=>{localCalls++;throw Error('synthetic local failure');});
 const p=prepareAdvisoryRoute(local,input(),{currentScope:()=>scope,readEnv:()=>assert.fail('No credential path'),fetchImpl:()=>assert.fail('No cloud fallback')});
 await assert.rejects(p.run(approval(p),{signal:signal()}));assert.equal(localCalls,1);
});

test('every run attempt consumes exact prepared approval, including denied, wrong fingerprint and aborted request',async()=>{
 let reads=0,calls=0;
 for(const cfg of [gemini,anthropic]){
   const deps={currentScope:()=>scope,readEnv:()=>{reads++;return GKEY;},fetchImpl:()=>{calls++;assert.fail('No dispatch');}};
   for(const invalid of [p=>({...approval(p),approved:false}),p=>({...approval(p),approvedExternal:false}),p=>({...approval(p),fingerprint:'wrong'}),p=>({...approval(p),extra:true})]){
     const p=prepareAdvisoryRoute(cfg,input(),deps);await assert.rejects(p.run(invalid(p),{signal:signal()}));await assert.rejects(p.run(approval(p),{signal:signal()}));
   }
   const a=prepareAdvisoryRoute(cfg,input(),deps);await assert.rejects(a.run(approval(a),{signal:AbortSignal.abort()}));await assert.rejects(a.run(approval(a),{signal:signal()}));
 }
 assert.equal(reads,0);assert.equal(calls,0);
});
