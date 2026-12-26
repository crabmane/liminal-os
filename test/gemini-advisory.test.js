'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createGeminiAdvisory,ORIGIN,LIMITS}=require('../src/harness/gemini-advisory');
const KEY='fixture-Gemini-API-key-8XvN7s2J',MODEL='gemini-3-flash-preview',URL=ORIGIN+'/v1beta/models/'+MODEL+':generateContent';
const scope={organizationId:'org-one',worldId:'world-one',instance:{},owner:{}};
const config={enabled:true,model:MODEL,keyEnv:'FIXTURE_GEMINI_KEY'};
const input={approved:true,scope,messages:[{role:'system',content:'Be concise'},{role:'user',content:'Give advice'},{role:'assistant',content:'Earlier note'},{role:'user',content:'Next?'}],maxOutputTokens:128};
const good={candidates:[{content:{role:'model',parts:[{text:'hidden synthetic thought',thought:true},{text:'Useful ',thoughtSignature:'fixture-signature'},{text:'advice.'}]},finishReason:'STOP',index:0}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:4,thoughtsTokenCount:6,totalTokenCount:30,cachedContentTokenCount:0},modelVersion:'fixture-version',responseId:'fixture-response'};
function response(v=good,opts={}){
 const r=new Response(typeof v==='string'?v:JSON.stringify(v),{status:opts.status??200,headers:{'content-type':'application/json; charset=utf-8',...opts.headers}});
 Object.defineProperty(r,'url',{value:opts.url??URL});Object.defineProperty(r,'redirected',{value:opts.redirected??false});return r;
}
function fixture({reply=()=>response(),currentScope=()=>scope,timeoutMs=1000,readEnv,fetch}={}){
 const calls=[],reads=[];
 const adapter=createGeminiAdvisory(config,{currentScope,timeoutMs,readEnv:name=>{reads.push(name);return readEnv?readEnv(name):KEY;},fetch:async(url,opts)=>{calls.push({url,opts});return fetch?fetch(url,opts):reply();}});
 return {adapter,calls,reads};
}
const safe=v=>assert.doesNotMatch(JSON.stringify(v),/fixture-Gemini|hidden synthetic thought|fixture-signature|fixture-response|fixture-version/);
test('inert default and explicit exact approval before key lookup/request, fixed official request body and only answer projection',async()=>{
 let calls=0;const disabled=createGeminiAdvisory(undefined,{readEnv(){calls++;return KEY;},fetch(){calls++;}});
 await assert.rejects(disabled.run(input));assert.equal(calls,0);
 for(const model of ['https://evil.invalid','gemini-a:generateContent','models/gemini-3','gemini-a?key=x','gemini-a/../b'])assert.throws(()=>createGeminiAdvisory({...config,model}));
 const f=fixture();await assert.rejects(f.adapter.run({...input,approved:false}));assert.equal(f.reads.length,0);
 const result=await f.adapter.run(input);safe(result);assert.deepEqual(result,{text:'Useful advice.',toolCalls:[],usage:{source:'reported',prompt:20,output:4,thinking:6,cached:0,total:30}});
 assert.deepEqual(f.reads,['FIXTURE_GEMINI_KEY']);assert.equal(f.calls.length,1);const {url,opts}=f.calls[0];assert.equal(url,URL);assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.equal(opts.headers['x-goog-api-key'],KEY);
 const b=JSON.parse(opts.body);assert.deepEqual(b.contents.map(x=>x.role),['user','model','user']);assert.equal(b.generationConfig.maxOutputTokens,128);assert.match(b.systemInstruction.parts[0].text,/Be concise/);assert.equal(Object.hasOwn(b,'tools'),false);assert.doesNotMatch(opts.body,/fixture-Gemini/);
});
test('strict no tools, role and scope, malformed credentials and input reflection refused before transport',async()=>{
 const bad=[{...input,scope:{...scope,instance:{}}},{...input,messages:[{role:'tool',content:'x'}]},{...input,messages:[{role:'user',content:'x',toolCalls:[]}]},{...input,messages:[{role:'user',content:KEY}]},{...input,messages:[{role:'user',content:'x'.repeat(32769)}]},{...input,maxOutputTokens:4097}];
 for(const x of bad){const f=fixture();await assert.rejects(f.adapter.run(x),e=>{assert.doesNotMatch(e.message,/fixture-Gemini/);return true;});assert.equal(f.calls.length,0);}
 const f=fixture({readEnv:()=> 'short'});await assert.rejects(f.adapter.run(input));assert.equal(f.calls.length,0);
 const g=fixture({currentScope:()=>({...scope,owner:{}})});await assert.rejects(g.adapter.run(input));assert.equal(g.reads.length,0);
});
test('tool parts, noncomplete responses, duplicate keys, oversized/malformed/foreign response, usage and key reflection fail closed',async()=>{
 const encoded=Array.from(KEY,c=>'%'+c.charCodeAt(0).toString(16)).join('');
 const change=parts=>({...good,candidates:[{content:{role:'model',parts},finishReason:'STOP'}]});
 const bad=[change([{functionCall:{name:'send',args:{}}}]),change([{text:'x',functionCall:{name:'send'}}]),change([{text:KEY}]),change([{text:encoded}]),change([{text:KEY.slice(0,15)},{text:KEY.slice(15)}]),
  change([{text:'secret thought',thought:true}]),change([{text:'x',thought:'false'}]),{...good,candidates:[{...good.candidates[0],finishReason:'MAX_TOKENS'}]},
  {...good,usageMetadata:{promptTokenCount:3,candidatesTokenCount:129,totalTokenCount:132}},{...good,usageMetadata:{promptTokenCount:3,cachedContentTokenCount:4}},{...good,usageMetadata:{promptTokenCount:3,candidatesTokenCount:4,totalTokenCount:6}},
  '{"candidates":[{"content":{"role":"model","parts":[{"functionCall":{},"functionCall":{},"text":"x"}]},"finishReason":"STOP"}]}',
  JSON.stringify(good).replace('"candidates":','"candidates":[],"candidates":'),'x'.repeat(LIMITS.responseBytes+1)];
 for(const r of bad){const f=fixture({reply:()=>response(r)});await assert.rejects(f.adapter.run(input),e=>{assert.equal(e.message,'Gemini advisory request was refused or could not complete.');return true;});assert.equal(f.calls.length,1);}
 for(const opts of [{status:429},{url:'https://evil.invalid'},{redirected:true},{headers:{'content-length':'999999'}},{headers:{'content-type':'text/html'}}]){
   const f=fixture({reply:()=>response(good,opts)});await assert.rejects(f.adapter.run(input));assert.equal(f.calls.length,1);
 }
 const f=fixture({reply:()=>response({candidates:good.candidates})});assert.deepEqual((await f.adapter.run(input)).usage,{source:'unknown',prompt:null,output:null,thinking:null,cached:null,total:null});
});
test('bounded timeout/cancel and late stale scope, no retry, no late output or key error',async()=>{
 let release;const f=fixture({timeoutMs:10,fetch:()=>new Promise(r=>release=r)});
 await assert.rejects(f.adapter.run(input));assert.equal(f.calls.length,1);assert.equal(f.calls[0].opts.signal.aborted,true);release(response());
 const ctrl=new AbortController(),g=fixture({fetch:()=>new Promise(r=>release=r)}),pending=g.adapter.run(input,{signal:ctrl.signal});ctrl.abort();await assert.rejects(pending);release(response());assert.equal(g.calls.length,1);
 let current=scope;const h=fixture({currentScope:()=>current,fetch:()=>new Promise(r=>release=r)}),late=h.adapter.run(input);current={...scope,owner:{}};release(response());await assert.rejects(late);assert.equal(h.calls.length,1);
 const i=fixture({fetch:()=>{throw Error(KEY);}});await assert.rejects(i.adapter.run(input),e=>{assert.doesNotMatch(e.message,/fixture-Gemini/);return true;});
});
test('bounded body reader cancels an oversized or hanging stream, never response.text()',async()=>{
 let cancelled=0;
 const huge={status:200,redirected:false,url:URL,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({read:async()=>({done:false,value:new Uint8Array(LIMITS.responseBytes+1)}),cancel(){cancelled++;}})},text(){assert.fail('unbounded read');}};
 const f=fixture({reply:()=>huge});await assert.rejects(f.adapter.run(input));assert.equal(cancelled,1);
 const hang={...huge,body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel(){cancelled++;}})}};
 const g=fixture({timeoutMs:10,reply:()=>hang});await assert.rejects(g.adapter.run(input));assert.equal(cancelled,2);
});

test('empty chunk and fragment microtask floods cannot starve independent deadline; frozen and rollback clocks fail closed',async()=>{
 let reads=0,cancelled=0;
 function responder(read){return {status:200,redirected:false,url:URL,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({read,cancel(){cancelled++;}})}};}
 const make=(reply,elapsedNow=()=>0,timeoutMs=1000)=>createGeminiAdvisory(config,{currentScope:()=>scope,readEnv:()=>KEY,fetch:async()=>reply,elapsedNow,timeoutMs});
 const empty=responder(async()=>{reads++;return reads<999999?{done:false,value:new Uint8Array(0)}:{done:false,value:Buffer.from(JSON.stringify(good))};});
 await assert.rejects(make(empty,()=>0,100).run(input));assert.equal(reads,1);assert.equal(cancelled,1);
 reads=0;
 const flood=responder(async()=>{reads++;return {done:false,value:new Uint8Array([32])};});
 await assert.rejects(make(flood).run(input));assert.equal(reads,LIMITS.chunks+1);assert.equal(cancelled,2);
 let elapsed=0;reads=0;
 const late=responder(async()=>{reads++;elapsed=20;return {done:false,value:Buffer.from(JSON.stringify(good))};});
 await assert.rejects(make(late,()=>elapsed,10).run(input));assert.equal(reads,1);assert.equal(cancelled,3);
 let time=100;const early=createGeminiAdvisory(config,{currentScope:()=>scope,elapsedNow:()=>time,readEnv:()=>{time=99;return KEY;},fetch:()=>assert.fail('rollback must refuse fetch')});
 await assert.rejects(early.run(input));
 const invalid=createGeminiAdvisory(config,{currentScope:()=>scope,elapsedNow:()=>NaN,readEnv:()=>assert.fail('invalid clock must refuse key'),fetch:()=>assert.fail('invalid clock must refuse fetch')});
 await assert.rejects(invalid.run(input));
 const preflight=createGeminiAdvisory(config,{currentScope:()=>scope,elapsedNow:()=>time,timeoutMs:1,readEnv:()=>{time+=2;return KEY;},fetch:()=>assert.fail('deadline must refuse fetch')});
 await assert.rejects(preflight.run(input));
});
test('safe dotted credential alphabet remains header-only and reflected dotted key is refused',async()=>{
 const dotted='fixture.Gemini.key.8XvN7s2J';
 const f=fixture({readEnv:()=>dotted});const r=await f.adapter.run(input);assert.equal(r.text,'Useful advice.');assert.equal(f.calls[0].opts.headers['x-goog-api-key'],dotted);assert.doesNotMatch(f.calls[0].url,/fixture/);
 const g=fixture({readEnv:()=>dotted,reply:()=>response({...good,candidates:[{...good.candidates[0],content:{role:'model',parts:[{text:dotted}]}}]})});await assert.rejects(g.adapter.run(input));
});

test('independent native hrtime refuses within-cap late valid response even with frozen injected elapsed clock',async()=>{
 let reads=0,cancelled=0;
 const raw=Buffer.from(JSON.stringify(good));
 const reply={status:200,redirected:false,url:URL,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>({read:async()=>{
   reads++;if(reads===1){const until=process.hrtime.bigint()+120000000n;while(process.hrtime.bigint()<until){}return {done:false,value:raw};}
   return {done:true};
 },cancel(){cancelled++;}})}};
 const f=createGeminiAdvisory(config,{currentScope:()=>scope,readEnv:()=>KEY,fetch:async()=>reply,elapsedNow:()=>0,timeoutMs:100});
 await assert.rejects(f.run(input));assert.equal(reads,1);assert.equal(cancelled,1);
});

test('common reversible credential encodings and split output are refused, never returned or sent as prompt',async()=>{
 const b=Buffer.from(KEY),b64=b.toString('base64');
 const variants=[b64,b64.replace(/=+$/,''),b.toString('base64url'),b.toString('hex').toUpperCase(),Array.from(KEY,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join(''),Array.from(KEY,c=>'\\x'+c.charCodeAt(0).toString(16)).join('')];
 for(const encoded of variants){
   const bad=fixture({reply:()=>response({...good,candidates:[{...good.candidates[0],content:{role:'model',parts:[{text:encoded.slice(0,Math.ceil(encoded.length/2))},{text:encoded.slice(Math.ceil(encoded.length/2))}]}}]})});
   await assert.rejects(bad.adapter.run(input),e=>{assert.equal(e.message,'Gemini advisory request was refused or could not complete.');return true;});
   const request=fixture();await assert.rejects(request.adapter.run({...input,messages:[{role:'user',content:encoded}]}));assert.equal(request.calls.length,0);
 }
});
