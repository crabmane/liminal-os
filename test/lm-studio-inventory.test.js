'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {randomUUID}=require('node:crypto');
const {parseLmStudioInventory}=require('../src/desktop/lm-studio-inventory');
const {createLmStudioInventorySession,createLmStudioNativeConsent,createOllamaVersionSession}=require('../src/desktop/ollama-version-session');
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createBroadcastShutdown,observeBroadcastCleanup}=require('../src/desktop/broadcast-shutdown');
const {model,inventory}=require('./lm-studio-inventory-fixture');
const owner=()=>({organizationId:'org',worldId:'world',instance:{},owner:{}});
const clean={active:false,pending:false,failed:false};
const expected={total:4,types:{llm:2,embedding:1,decision:1},loadedModels:2,loadedInstances:3};
const delay=()=>new Promise(r=>setTimeout(r,5));
const until=async f=>{for(let i=0;i<500;i++){if(f())return;await delay();}assert.fail('fixture did not settle');};
const json=x=>Buffer.from(JSON.stringify(x));
async function fixture(t,respond){
 const calls=[],sockets=new Set();
 const server=http.createServer((req,res)=>{calls.push({url:req.url,method:req.method,headers:req.headers});respond(req,res);});
 server.on('connection',s=>{sockets.add(s);s.once('close',()=>sockets.delete(s));});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 t.after(async()=>{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));});
 const request=(options,callback)=>{
  assert.equal(options.hostname,'127.0.0.1');assert.equal(options.port,1234);assert.equal(options.path,'/api/v1/models');assert.equal(options.method,'GET');
  assert.equal(options.agent,false);assert.deepEqual(options.headers,{Accept:'application/json','Accept-Encoding':'identity',Connection:'close'});
  return http.request({...options,port:server.address().port},callback);
 };
 return {request,calls,sockets};
}
const send=(res,body=JSON.stringify(inventory()),status=200,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(body);};
const approve=async a=>{const ticket=randomUUID(),r=await a.actions.lmStudioInventoryReview({ticket});assert.equal(r.status,'approved-awaiting-dispatch');return {ticket,receipt:r.receipt};};

// Each conflict violates an explicit conditional rule in the official REST
// v1 model list reference. These are also served through actual HTTP below.
const schemaConflicts=[
 ['embedding architecture',d=>{d.models[2].architecture=null;}],
 ['embedding capabilities',d=>{d.models[2].capabilities={vision:false,trained_for_tool_use:false};}],
 ['embedding description',d=>{d.models[2].description=null;}],
 ['decision capabilities',d=>{d.models[3].capabilities={vision:false,trained_for_tool_use:false};}],
 ['decision description',d=>{d.models[3].description=null;}],
 ['LLM decision type',d=>{d.models[0].decision_type='fixture';}],
 ['LLM decision adapter',d=>{d.models[0].has_vision_adapter=false;}],
 ['embedding decision type',d=>{d.models[2].decision_type='fixture';}],
 ['embedding decision adapter',d=>{d.models[2].has_vision_adapter=false;}],
 ...Object.entries({eval_batch_size:32,parallel:1,flash_attention:false,num_experts:0,offload_kv_cache_to_gpu:false}).map(([field,value])=>
  ['embedding config '+field,d=>{d.models[2].loaded_instances[0].config[field]=value;}]),
 ['variants without selected',d=>{delete d.models[0].selected_variant;}],
 ['selected without variants',d=>{delete d.models[0].variants;}],
 ['empty variants with selected',d=>{d.models[0].variants=[];}],
 ['LLM null context',d=>{d.models[0].max_context_length=null;}],
 ['embedding null context',d=>{d.models[2].max_context_length=null;}]
];
test('strict actual documented-shape inventory projection returns zero only for empty list and never identities/config',()=>{
 assert.deepEqual(parseLmStudioInventory(json(inventory())),expected);
 // Optional architecture/capabilities/description/variants are not required
 // on LLMs; decision may report non-null context, optional architecture,
 // and the non-embedding loaded configuration fields.
 const variation=inventory();
 for(const k of ['architecture','capabilities','description','variants','selected_variant'])delete variation.models[0][k];
 variation.models[3].architecture=null;variation.models[3].max_context_length=64;
 variation.models[3].loaded_instances=[{id:'decision-extra',config:{context_length:32,parallel:1}}];
 delete variation.models[3].decision_type;delete variation.models[3].has_vision_adapter;
 assert.deepEqual(parseLmStudioInventory(json(variation)),{...expected,loadedModels:3,loadedInstances:4});
 for(const [name,edit] of schemaConflicts){const d=inventory();edit(d);assert.throws(()=>parseLmStudioInventory(json(d)),name);}

 assert.deepEqual(parseLmStudioInventory(json({models:[]})),{total:0,types:{llm:0,embedding:0,decision:0},loadedModels:0,loadedInstances:0});
 for(const edit of [
  d=>{d.private='marker';},d=>{d.models[0].type='future';},d=>{d.models[0].secret='marker';},d=>{d.models[0].key=d.models[1].key;},
  d=>{d.models[0].loaded_instances[1].id=d.models[2].loaded_instances[0].id;},d=>{d.models[0].loaded_instances[0].config.context_length=NaN;},
  d=>{d.models[0].quantization.bits_per_weight='4';},d=>{d.models[0].size_bytes=Number.MAX_SAFE_INTEGER+1;},
  d=>{d.models[0].capabilities.reasoning.default='high';},d=>{delete d.models[0].key;},d=>{d.models[0].loaded_instances=null;},
  d=>{d.models[0].selected_variant='unknown';},d=>{d.models=Array.from({length:129},(_,i)=>model('llm','key'+i));},
  d=>{d.models[0].loaded_instances=Array.from({length:257},(_,i)=>({id:'i'+i,config:{context_length:1}}));}
 ]){const d=inventory();edit(d);assert.throws(()=>parseLmStudioInventory(json(d)));}
 for(const raw of ['{"models":[],"models":[]}','{"models":[],"mo\\u0064els":[]}','{"models":[{"type":"llm","type":"embedding"}]}','{"models":[]}', '\uFEFF{"models":[]}', '{'+ ' '.repeat(262144)+'}'].filter(x=>x!=='{"models":[]}'))assert.throws(()=>parseLmStudioInventory(Buffer.from(raw)));
 assert.throws(()=>parseLmStudioInventory(Buffer.from([0xff,0xfe])));
});
test('actual native consent and fixed fixture HTTP counts, protected server refused, cross-profile receipt cannot authorize Ollama or another request',async t=>{
 let protectedServer=false;const f=await fixture(t,(_q,r)=>protectedServer?send(r,'PRIVATE authentication required',401):send(r));
 const s=owner(),guard=createBroadcastConsentGuard({scope:()=>s,blocked:()=>false});let choice=0,dialogs=0,ollamaRequests=0;
 const confirm=createLmStudioNativeConsent({guard,dialog:{showMessageBox(w,o){assert.equal(w,s.owner);assert.equal(o.defaultId,0);assert.equal(o.cancelId,0);assert.match(o.detail,/127\.0\.0\.1:1234\/api\/v1\/models/);assert.match(o.detail,/do not disable authentication/);dialogs++;return {response:choice};}}});
 const a=createLmStudioInventorySession({scope:()=>s,canProceed:()=>true,confirm,request:f.request});
 const ollama=createOllamaVersionSession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,request:()=>{ollamaRequests++;assert.fail('wrong profile');}});
 assert.equal((await a.actions.lmStudioInventoryReview({ticket:randomUUID()})).status,'cancelled');assert.equal(f.calls.length,0);
 choice=1;const input=await approve(a);assert.equal(f.calls.length,0);assert.equal(dialogs,2);
 assert.throws(()=>a.actions.lmStudioInventoryDispatch({...input,url:'http://outside.invalid'}));
 const other=await ollama.actions.ollamaVersionReview({ticket:input.ticket});
 assert.equal(other.status,'approved-awaiting-dispatch');
 assert.throws(()=>ollama.actions.ollamaVersionDispatch(input));
 assert.throws(()=>a.actions.lmStudioInventoryDispatch({ticket:input.ticket,receipt:other.receipt}));
 ollama.actions.ollamaVersionCancel({ticket:input.ticket});assert.equal(ollamaRequests,0);
 const p=a.actions.lmStudioInventoryDispatch(input);assert.throws(()=>a.actions.lmStudioInventoryDispatch(input));
 const r=await p;assert.equal(r.status,'reported-closed');assert.deepEqual(r.snapshot,expected);assert.equal(r.ticket,input.ticket);
 assert.deepEqual(Object.keys(r).sort(),['measuredAt','snapshot','status','ticket']);assert.doesNotMatch(JSON.stringify(r),/PRIVATE/);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].headers.authorization,undefined);assert.equal(f.calls[0].headers['content-length'],undefined);assert.deepEqual(a.observeCleanup(),clean);
 protectedServer=true;const next=await approve(a);assert.deepEqual(await a.actions.lmStudioInventoryDispatch(next),{status:'unavailable',ticket:next.ticket});
 await until(()=>!a.observeCleanup().pending);assert.equal(f.calls.length,2);assert.deepEqual(a.observeCleanup(),clean);
});
test('actual malformed and oversized HTTP fixture never projects partial counts or follows redirect',async t=>{
 let response;const f=await fixture(t,(q,r)=>response(q,r));const s=owner(),a=createLmStudioInventorySession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,request:f.request});
 const cases=[
  (_q,r)=>send(r,'PRIVATE',302,{Location:'https://outside.invalid/'}),
  (_q,r)=>send(r,'{"models":[],"models":[]}'),
  (_q,r)=>send(r,'{"models":[]}',200,{'Content-Encoding':'gzip'}),
  (_q,r)=>send(r,'{"models":[]}',200,{Via:'1.1 proxy'}),
  (_q,r)=>send(r,'x'.repeat(262145)),
  (_q,r)=>send(r,'{"models":[]}',200,{'Content-Length':'262145'}),
  (_q,r)=>send(r,JSON.stringify({models:[model('future','PRIVATE')]})),
  (_q,r)=>send(r,'{"models":[{"type":"llm"}]}'),
  ...schemaConflicts.map(([,edit])=>(_q,r)=>{const d=inventory();edit(d);send(r,JSON.stringify(d));})
 ];
 for(const fn of cases){response=fn;const input=await approve(a);assert.deepEqual(await a.actions.lmStudioInventoryDispatch(input),{status:'unavailable',ticket:input.ticket});
  await until(()=>!a.observeCleanup().active&&!a.observeCleanup().pending);assert.deepEqual(a.observeCleanup(),clean);}
 assert.equal(f.calls.length,cases.length);
});
test('late native approval and world change refuse, actual held read cancelled on quit with observed closure',async t=>{
 const f=await fixture(t,(_q,r)=>{r.writeHead(200,{'Content-Type':'application/json'});r.write('{"models":');});
 let s=owner(),release,immediate=false;
 const a=createLmStudioInventorySession({scope:()=>s,canProceed:()=>true,confirm:()=>immediate?true:new Promise(r=>release=r),request:f.request});
 const ticket=randomUUID(),p=a.actions.lmStudioInventoryReview({ticket});await until(()=>release);s={...s,worldId:'changed',instance:{}};release(true);assert.equal((await p).status,'cancelled');assert.equal(f.calls.length,0);
 immediate=true;const input=await approve(a),reading=a.actions.lmStudioInventoryDispatch(input);await until(()=>f.calls.length===1);
 let quit=0;const shutdown=createBroadcastShutdown({clear:()=>a.clear(),observe:()=>observeBroadcastCleanup(a),warn:async()=>assert.fail('clean closure'),quit:()=>quit++,sleep:delay});
 assert.equal(shutdown.beforeQuit({preventDefault(){}}),false);assert.deepEqual(await reading,{status:'unavailable',ticket:input.ticket});assert.equal(quit,0);await until(()=>quit===1);
 assert.deepEqual(a.observeCleanup(),clean);assert.equal(f.calls.length,1);
});
