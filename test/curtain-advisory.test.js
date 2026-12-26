'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Harness}=require('../src/harness');
const providers=require('../src/harness/providers');
const {providerDigest}=require('../src/harness/knowledge');
const {createCouncilAdvisory,LIMITS}=require('../src/harness/curtain-advisory');
const local={kind:'ollama',model:'fixture:latest',endpoint:'http://127.0.0.1:11434'};
const scripted=say=>({kind:'scripted',script:[{say}]});
const MESSAGE='Independent public fixture answer.';
const RESPONSE={model:local.model,done:true,done_reason:'stop',message:{role:'assistant',content:MESSAGE,thinking:'PRIVATE_TRACE_MUST_NOT_BE_RETURNED'},prompt_eval_count:95,eval_count:12};
const json=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
const tick=()=>new Promise(r=>setImmediate(r));
function setup(t,configs=[local,scripted('Second fixture, not AI.')]){
 let wall=1000000,elapsed=1000;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'council-advisory-')),h=new Harness(dir,{now:()=>wall});
 const project=h.createProject({name:'Project only'});
 const agents=configs.map((provider,i)=>h.createAgent({name:'Agent '+i,profession:'Engineer '+i,provider}));
 let area={organizationId:'fixture-org',worldId:'fixture-world',instance:{},owner:{},harness:h,allowRun:true};
 const controller=createCouncilAdvisory({scope:()=>area,now:()=>wall,elapsedNow:()=>elapsed});
 t.after(()=>{controller.clear();if(h.db.isOpen)h.close();fs.rmSync(dir,{recursive:true,force:true});});
 const input=()=>({projectId:project.id,agents:agents.map(a=>({agentId:a.id,configRevision:providerDigest(providers.validate(h.activeAgent(a.id).provider))})),agenda:'Compare the documented plan; distinguish uncertainty.'});
 const counts=()=>Object.fromEntries(['events','tasks','messages','tool_calls','memories','workflows','workflow_runs'].map(table=>[table,h.get('SELECT count(*) n FROM '+table).n]));
 return {h,dir,project,agents,area:()=>area,controller,input,counts,move:x=>area={...area,...x},advance:n=>{wall+=n;elapsed+=n;},wall:n=>wall+=n,elapsed:n=>elapsed+=n};
}
const request=(signal=new AbortController().signal,over={})=>({messages:[{role:'system',content:'Public advisory only.'},{role:'user',content:'Compare this plan.'}],maxOutputTokens:128,signal,timeoutMs:100,...over});
test('actual optional Ollama adapter sends bounded native no-tools request, ignores separated thinking and preserves ordinary adapter defaults',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',async(url,opts)=>{calls.push({url,opts});return json(RESPONSE);});
 const result=await providers.advisoryChat(local,request());
 assert.deepEqual(result,{text:MESSAGE,toolCalls:[],model:local.model,usage:{kind:'reported',input:95,output:12},finish:'stop'});
 assert.equal(JSON.stringify(result).includes('PRIVATE_TRACE'),false);
 assert.equal(calls[0].url,'http://127.0.0.1:11434/api/chat');assert.equal(calls[0].opts.redirect,'error');
 const body=JSON.parse(calls[0].opts.body);assert.equal(Object.hasOwn(body,'tools'),false);assert.equal(body.stream,false);assert.equal(body.think,false);assert.equal(body.keep_alive,0);
 assert.deepEqual(body.options,{num_ctx:4096,num_predict:128});assert.equal(calls[0].opts.headers.authorization,undefined);
 await providers.chat(local,{messages:request().messages,tools:[{type:'function',function:{name:'ordinary',parameters:{}}}],signal:new AbortController().signal,timeoutMs:100});
 const old=JSON.parse(calls[1].opts.body);assert.equal(old.tools.length,1);assert.equal(Object.hasOwn(old,'options'),false);assert.equal(Object.hasOwn(old,'think'),false);
});
test('advisory fixed route/provider/shape rejects before request; no credential or tool definitions accepted',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',()=>{calls++;assert.fail('No request');});
 for(const config of [{...local,endpoint:'http://localhost:11434'},{...local,endpoint:'http://127.0.0.1:9999'},{...local,endpoint:'http://127.0.0.1:11434/custom'},{...local,model:'fixture:cloud'},{kind:'claude-code',model:'sonnet'},{kind:'worker',worker:null,provider:local},{...local,keyEnv:'PRIVATE_KEY'}, {kind:'scripted',script:[{say:'x',tool:{name:'exec',arguments:{}}}]}])await assert.rejects(providers.advisoryChat(config,request()));
 for(const req of [request(undefined,{maxOutputTokens:257}),request(undefined,{timeoutMs:30001}),request(undefined,{tools:[]}),request(undefined,{messages:[{role:'system',content:'x'},{role:'tool',content:'x'}]}),request(undefined,{messages:[{role:'system',content:'x'},{role:'user',content:'x',toolCalls:[]}]}),request(undefined,{messages:[{role:'system',content:'x'},{role:'user',content:'<think>private</think>'}]}),request(AbortSignal.abort())])await assert.rejects(providers.advisoryChat(local,req));
 assert.equal(calls,0);
});
test('raw provider hostile tool calls, bad model/finality, oversized output/response, invalid UTF8 and malformed usage fail closed; missing usage labelled',async t=>{
 let next;const calls=[];t.mock.method(globalThis,'fetch',async(url,opts)=>{calls.push({url,opts});return next();});
 const alter=(message,extra={})=>({...RESPONSE,message:{...RESPONSE.message,...message},...extra});
 for(const bad of [alter({tool_calls:[{function:{name:'shell',arguments:{cmd:'unsafe'}}}]}),alter({tool_calls:null}),alter({function_call:{name:'shell'}}),alter({toolCalls:[{name:'shell'}]}),alter({}, {remote_host:'https://invalid.test'}),alter({}, {tool_calls:[]}),alter({content:'<think>hidden</think> public'}),alter({content:'PRIVATE_TRACE_MUST_NOT_BE_RETURNED'}),alter({content:'x'.repeat(513)}),alter({content:'x\u202e'}),alter({}, {done:false}),alter({}, {model:'other'}),alter({}, {eval_count:129}),alter({}, {prompt_eval_count:-1}),alter({}, {eval_count:1.5}),alter({}, {eval_count:'12'}),alter({}, {prompt_eval_count:4097})]){
   next=()=>json(bad);await assert.rejects(providers.advisoryChat(local,request()),/unavailable or refused/);
 }
 next=()=>new Response(JSON.stringify(RESPONSE).replace('"message":{','"message":{"tool_calls":[{"function":{"name":"shell"}}],"tool_calls":[],'));await assert.rejects(providers.advisoryChat(local,request()));
 next=()=>new Response(Buffer.alloc(providers.ADVISORY.maxResponseBytes+1,65));await assert.rejects(providers.advisoryChat(local,request()));
 next=()=>new Response(Uint8Array.from([0xff,0xfe]));await assert.rejects(providers.advisoryChat(local,request()));
 next=()=>new Response('private provider error '+MESSAGE,{status:500});await assert.rejects(providers.advisoryChat(local,request()),e=>!e.message.includes(MESSAGE));
 const {prompt_eval_count,eval_count,...missing}=RESPONSE;
 next=()=>json(missing);const estimated=await providers.advisoryChat(local,request());assert.equal(estimated.usage.kind,'estimated-visible');assert.ok(estimated.usage.output>0);
 next=()=>json({...missing,prompt_eval_count:95});assert.deepEqual((await providers.advisoryChat(local,request())).usage,{kind:'unknown',input:null,output:null});
 assert.equal(calls.every(c=>c.url===local.endpoint+'/api/chat'),true);
});
test('provider abort and requested timeout propagate through actual fetch signal without fallback',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',(_url,opts)=>new Promise((_resolve,reject)=>{calls.push(opts.signal);opts.signal.addEventListener('abort',()=>reject(Error('private abort')),{once:true});}));
 const c=new AbortController(),p=providers.advisoryChat(local,request(c.signal));c.abort();
 await assert.rejects(p,/unavailable or refused/);assert.equal(calls[0].aborted,true);
 // AbortSignal.timeout is unrefed; keep a disposable test timer only.
 const keep=setTimeout(()=>{},1000);try{await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:10})));}finally{clearTimeout(keep);}
 assert.equal(calls.length,2);assert.equal(calls[1].aborted,true);
});
test('actual Harness selected mixed provider review: preview inert, one-use approval, independent responses only, no task/memory/files/permission updates',async t=>{
 const f=setup(t);f.h.memory.create({scope:'project',ownerId:f.project.id,title:'Private local note',body:'PRIVATE_MEMORY_NOT_SENT'});
 fs.writeFileSync(path.join(f.project.workspace,'private.txt'),'PRIVATE_FILE_NOT_SENT');
 const before=f.counts(),calls=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{calls.push({url,opts});return json(RESPONSE);});
 const scope=f.area(),preview=f.controller.preview(scope,f.input());
 assert.equal(calls.length,0);assert.deepEqual(f.counts(),before);assert.equal(preview.requiresApproval,true);assert.equal(preview.agents[1].scripted,true);
 assert.equal(JSON.stringify(preview).includes('Second fixture'),false);assert.equal(JSON.stringify(preview).includes('endpoint'),false);
 const result=await f.controller.run(scope,{ticket:preview.ticket,approved:true});
 assert.equal(result.status,'complete');assert.equal(result.attempted,2);assert.equal(result.responses.length,2);
 assert.equal(result.responses[0].text,MESSAGE);assert.equal(result.responses[0].usage.kind,'reported');assert.equal(result.responses[1].scripted,true);
 assert.deepEqual(result.responses[1].usage,{kind:'scripted',input:0,output:0});
 assert.equal(result.responses[1].text,'Second fixture, not AI.');assert.equal(calls.length,1);assert.deepEqual(f.counts(),before);
 const outgoing=JSON.parse(calls[0].opts.body);assert.equal(outgoing.messages.length,2);
 assert.deepEqual(JSON.parse(outgoing.messages[1].content),{profession:'Engineer 0',agenda:f.input().agenda});
 assert.equal(outgoing.messages.some(m=>m.content.includes('PRIVATE_')),false);
 assert.equal(JSON.stringify(result).includes('PRIVATE_TRACE'),false);assert.equal(JSON.stringify(result).includes('cost'),false);assert.equal(fs.readFileSync(path.join(f.project.workspace,'private.txt'),'utf8'),'PRIVATE_FILE_NOT_SENT');
 await assert.rejects(f.controller.run(scope,{ticket:preview.ticket,approved:true}));assert.equal(calls.length,1);
});
test('actual selected IDs/digests, exact scope and approval, preview expiration and permission refusal before any request',async t=>{
 const f=setup(t),scope=f.area(),input=f.input();let calls=0;t.mock.method(globalThis,'fetch',()=>{calls++;assert.fail('No request');});
 for(const change of [{...scope,owner:{}},{...scope,instance:{}},{...scope,worldId:'other'},{...scope,organizationId:'other'},{...scope,allowRun:false}])assert.throws(()=>f.controller.preview(change,input));
 for(const bad of [{...input,agents:[input.agents[0],input.agents[0]]},{...input,agents:[input.agents[0]]},{...input,agents:[input.agents[0],{...input.agents[1],configRevision:'0'.repeat(64)}]},{...input,agenda:'x'.repeat(1201)},{...input,agenda:'sk-'+'x'.repeat(30)},{...input,extra:true}])assert.throws(()=>f.controller.preview(scope,bad));
 let p=f.controller.preview(scope,input);await assert.rejects(f.controller.run(scope,{ticket:p.ticket,approved:false}));await assert.rejects(f.controller.run(scope,{ticket:p.ticket,approved:true}));
 p=f.controller.preview(scope,input);f.elapsed(LIMITS.previewMs);await assert.rejects(f.controller.run(scope,{ticket:p.ticket,approved:true}));
 p=f.controller.preview(scope,input);f.h.updateAgent(f.agents[0].id,{name:'Changed'});await assert.rejects(f.controller.run(scope,{ticket:p.ticket,approved:true}));
 p=f.controller.preview(scope,f.input());f.h.run('UPDATE projects SET name=? WHERE id=?','Changed project',f.project.id);await assert.rejects(f.controller.run(scope,{ticket:p.ticket,approved:true}));
 p=f.controller.preview(scope,f.input());f.move({allowRun:false});await assert.rejects(f.controller.run(scope,{ticket:p.ticket,approved:true}));
 assert.equal(calls,0);
});
test('actual Harness changed selected second agent while first request in flight stops all further calls and withholds text',async t=>{
 const f=setup(t,[local,{...local,model:'second:latest'}]);let resolve,calls=0;
 t.mock.method(globalThis,'fetch',()=>{calls++;return new Promise(r=>resolve=r);});
 const scope=f.area(),preview=f.controller.preview(scope,f.input()),run=f.controller.run(scope,{ticket:preview.ticket,approved:true});await tick();assert.equal(calls,1);
 f.h.updateAgent(f.agents[1].id,{provider:scripted('Changed, not AI')});resolve(json(RESPONSE));
 assert.deepEqual(await run,{status:'stopped',responses:[],attempted:1});assert.equal(calls,1);
});
test('actual scope/permission change while first response pending withholds all text and prevents second call',async t=>{
 const f=setup(t,[local,{...local,model:'second:latest'}]);let resolve,calls=0;t.mock.method(globalThis,'fetch',()=>{calls++;return new Promise(r=>resolve=r);});
 const scope=f.area(),preview=f.controller.preview(scope,f.input()),run=f.controller.run(scope,{ticket:preview.ticket,approved:true});await tick();
 f.move({worldId:'other',instance:{},allowRun:false});resolve(json(RESPONSE));assert.deepEqual(await run,{status:'stopped',responses:[],attempted:1});assert.equal(calls,1);
});
test('cancel immediately withholds late reply and keeps process-wide lease until actual ignored-abort transport settles',async t=>{
 const f=setup(t,[local,{...local,model:'second:latest'}]),g=setup(t);let resolve,signal,calls=0;
 t.mock.method(globalThis,'fetch',(_url,opts)=>{calls++;signal=opts.signal;return new Promise(r=>resolve=r);});
 const scope=f.area(),preview=f.controller.preview(scope,f.input()),run=f.controller.run(scope,{ticket:preview.ticket,approved:true});await tick();
 assert.equal(f.controller.cancel(scope).status,'cancel-requested');assert.equal(signal.aborted,true);assert.deepEqual(await run,{status:'cancelled',responses:[],attempted:1});
 assert.throws(()=>g.controller.preview(g.area(),g.input()));assert.equal(calls,1);
 resolve(json(RESPONSE));await tick();assert.doesNotThrow(()=>g.controller.preview(g.area(),g.input()));assert.equal(calls,1);
});
test('actual selected raw malformed provider text bound rejects before model; only allowed scripted no-tool modes',t=>{
 const f=setup(t,[scripted('First.'),scripted('Second.')]),input=f.input();
 f.h.run('UPDATE agents SET provider=? WHERE id=?',JSON.stringify(f.agents[0].provider)+'\0'+'x'.repeat(20000),f.agents[0].id);
 assert.throws(()=>f.controller.preview(f.area(),input));
});
test('two real adapter calls execute strictly sequentially; no first answer, project identity or other agent config sent to second',async t=>{
 const f=setup(t,[local,{...local,model:'second:latest'}]);const calls=[],pending=[];
 t.mock.method(globalThis,'fetch',(url,opts)=>new Promise(resolve=>{calls.push({url,body:JSON.parse(opts.body)});pending.push(resolve);}));
 const scope=f.area(),p=f.controller.preview(scope,f.input()),run=f.controller.run(scope,{ticket:p.ticket,approved:true});await tick();
 assert.equal(calls.length,1);assert.equal(calls[0].body.model,'fixture:latest');
 pending[0](json(RESPONSE));await tick();assert.equal(calls.length,2);assert.equal(calls[1].body.model,'second:latest');
 assert.equal(JSON.stringify(calls[1].body.messages).includes(MESSAGE),false);assert.equal(JSON.stringify(calls[1].body.messages).includes(f.project.id),false);
 pending[1](json({...RESPONSE,model:'second:latest',message:{role:'assistant',content:'Independent second answer.'}}));
 const result=await run;assert.equal(result.status,'complete');assert.deepEqual(result.responses.map(r=>r.text),[MESSAGE,'Independent second answer.']);
});
test('actual dual-clock rollback and total deadline after a sent answer stop before any further dispatch',async t=>{
 for(const adjust of [f=>f.elapsed(-1),f=>f.wall(-1),f=>f.elapsed(LIMITS.totalMs)]){
   const f=setup(t,[local,{...local,model:'second:latest'}]);let resolve,calls=0;
   const fetch=t.mock.method(globalThis,'fetch',()=>{calls++;return new Promise(r=>resolve=r);});
   const s=f.area(),p=f.controller.preview(s,f.input()),run=f.controller.run(s,{ticket:p.ticket,approved:true});await tick();adjust(f);
   resolve(json(RESPONSE));assert.deepEqual(await run,{status:'stopped',responses:[],attempted:1});assert.equal(calls,1);fetch.mock.restore();
 }
});
test('actual former employee and nonlocal provider cannot be selected, even with exact current config digests',t=>{
 const f=setup(t,[local,scripted('Second.')]),input=f.input();f.h.run('UPDATE agents SET fired_at=? WHERE id=?',1000001,f.agents[0].id);
 assert.throws(()=>f.controller.preview(f.area(),input));
 const g=setup(t,[local,{kind:'claude-code',model:'sonnet'}]);assert.throws(()=>g.controller.preview(g.area(),g.input()));
});
test('advisory actual read loop refuses empty fragment flood despite microtask timer starvation',async t=>{
 let fixture,reads=0;
 t.mock.method(globalThis,'fetch',async()=>({ok:true,status:200,body:{getReader(){return {read:async()=>{reads++;return fixture(reads);},cancel:async()=>{}};}}}));
 const bytes=Buffer.from(JSON.stringify(RESPONSE));
 fixture=n=>n<100000?{done:false,value:new Uint8Array(0)}:n===100000?{done:false,value:bytes}:{done:true};
 await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:1})));
 assert.ok(reads<=1025,'Empty chunks must not starve timer or grow chunk array');
});
test('advisory actual read loop refuses >1024 nonempty fragments even below byte cap',async t=>{
 let reads=0;const bytes=Buffer.from(JSON.stringify(RESPONSE));
 t.mock.method(globalThis,'fetch',async()=>({ok:true,status:200,body:{getReader(){return {read:async()=>++reads<=1025?{done:false,value:Buffer.from(' ')}:reads===1026?{done:false,value:bytes}:{done:true},cancel:async()=>{}};}}}));
 await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:30000})));
 assert.ok(reads<=1025,'Nonempty fragmentation must remain bounded');
});
// Keep only fixture startup deterministic under concurrent CI load. After
// the first actual reader invocation, the adapter's observed hrtime follows
// real native monotonic elapsed time (not an injected production clock).
function holdStartupHrtime(t){
 const native=process.hrtime.bigint.bind(process.hrtime);let began=null;
 t.mock.method(process.hrtime,'bigint',()=>began===null?100n:100n+native()-began);
 return {begin(){began??=native();},native};
}
test('advisory independent monotonic deadline catches a valid single read that starves the timeout timer',async t=>{
 const {performance}=require('node:perf_hooks');t.mock.method(performance,'now',()=>100);
 const clock=holdStartupHrtime(t),nativeTimeout=AbortSignal.timeout;
 let reads=0,fetches=0,signal,timerSignal;
 t.mock.method(AbortSignal,'timeout',ms=>{assert.equal(ms,1);return timerSignal=nativeTimeout(ms);});
 t.mock.method(globalThis,'fetch',async(_url,opts)=>{fetches++;signal=opts.signal;return {ok:true,status:200,body:{getReader(){return {read:async()=>{
   assert.equal(++reads,1);assert.equal(signal.aborted,false);assert.equal(timerSignal.aborted,false);
   clock.begin();const start=clock.native();while(clock.native()-start<8000000n){}
   return {done:false,value:Buffer.from(JSON.stringify(RESPONSE))};
 },cancel:async()=>{}};}}};});
 await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:1})));
 assert.equal(fetches,1);assert.equal(reads,1);assert.equal(signal.aborted,true);
 // The timeout's own event-loop callback did not execute during the valid
 // read. Only the independent elapsed deadline could abort the combined signal.
 assert.equal(timerSignal.aborted,false);
});
test('advisory elapsed deadline reached before dispatch is a valid refusal with zero egress',async t=>{
 const {performance}=require('node:perf_hooks');t.mock.method(performance,'now',()=>100);
 let clockReads=0,fetches=0;
 t.mock.method(process.hrtime,'bigint',()=>++clockReads===1?100n:1000100n);
 t.mock.method(globalThis,'fetch',()=>{fetches++;assert.fail('Expired operation must not dispatch');});
 await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:1})),/unavailable or refused/);
 assert.equal(clockReads,2);assert.equal(fetches,0);
});
test('controller per-call deadline rejects first response after injected 31 seconds, without second dispatch',async t=>{
 for(const adjust of [f=>f.advance(LIMITS.callMs+1000),f=>f.wall(LIMITS.callMs+1000),f=>f.elapsed(LIMITS.callMs+1000)]){
   const f=setup(t,[local,{...local,model:'second:latest'}]);let resolve,calls=0;
   const fetch=t.mock.method(globalThis,'fetch',(_url,opts)=>{
     calls++;if(calls===1)return new Promise(r=>resolve=r);
     return Promise.resolve(json({...RESPONSE,model:JSON.parse(opts.body).model}));
   });
   const s=f.area(),preview=f.controller.preview(s,f.input()),run=f.controller.run(s,{ticket:preview.ticket,approved:true});await tick();
   adjust(f);resolve(json(RESPONSE));
   assert.deepEqual(await run,{status:'stopped',responses:[],attempted:1});assert.equal(calls,1);fetch.mock.restore();
 }
});
test('advisory accepts exact nonempty fragment cap with valid byte content, rejects malformed byte views and terminal payload',async t=>{
 let reads=0,mode='valid';const bytes=Buffer.from(JSON.stringify(RESPONSE));
 t.mock.method(globalThis,'fetch',async()=>({ok:true,status:200,body:{getReader(){return {read:async()=>{
   reads++;
   if(mode==='bad-type')return {done:false,value:{length:1,byteLength:1}};
   if(mode==='bad-terminal')return reads===1?{done:false,value:bytes}:{done:true,value:Buffer.from('x')};
   if(mode==='fake-length'){const b=Uint8Array.from([32]);Object.defineProperty(b,'byteLength',{value:500});return {done:false,value:b};}
   return reads<providers.ADVISORY.maxChunks?{done:false,value:Buffer.from(' ')}:reads===providers.ADVISORY.maxChunks?{done:false,value:bytes}:{done:true};
 },cancel:async()=>{}};}}}));
 const got=await providers.advisoryChat(local,request(undefined,{timeoutMs:30000}));assert.equal(got.text,MESSAGE);assert.equal(reads,providers.ADVISORY.maxChunks+1);
 for(const bad of ['bad-type','bad-terminal','fake-length']){mode=bad;reads=0;await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:30000})));assert.ok(reads<=2);}
});
test('advisory independent hrtime rejects valid bounded fragments when performance.now is frozen and timer is starved',async t=>{
 const {performance}=require('node:perf_hooks');t.mock.method(performance,'now',()=>100);
 const clock=holdStartupHrtime(t);let reads=0,signal;const bytes=Buffer.from(JSON.stringify(RESPONSE));
 t.mock.method(globalThis,'fetch',async(_url,opts)=>{signal=opts.signal;return {ok:true,status:200,body:{getReader(){return {read:async()=>{
   const n=++reads;if(n<=128){clock.begin();const start=clock.native();while(clock.native()-start<1000000n){}return {done:false,value:Buffer.from(' ')};}
   return n===129?{done:false,value:bytes}:{done:true};
 },cancel:async()=>{}};}}};});
 // Startup is deterministic; the actual chain lasts >100ms if not stopped
 // and never yields to the timeout's event-loop callback.
 await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:100})));
 assert.equal(signal?.aborted,true);assert.ok(reads>0&&reads<129);
});
test('advisory invalid or rolled-back hrtime fails closed before dispatch',async t=>{
 let fetches=0;t.mock.method(globalThis,'fetch',()=>{fetches++;assert.fail('No dispatch');});
 for(const values of [[-1n],[NaN],[100n,99n]]){
   let i=0;const clock=t.mock.method(process.hrtime,'bigint',()=>values[Math.min(i++,values.length-1)]);
   try{await assert.rejects(providers.advisoryChat(local,request(undefined,{timeoutMs:30000})));}finally{clock.mock.restore();}
 }
 assert.equal(fetches,0);
});
