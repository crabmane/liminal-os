'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Harness}=require('../src/harness');
const {createCouncilAdvisory,runSharedLocalReview}=require('../src/harness/curtain-advisory');
const {providerDigest}=require('../src/harness/knowledge');
const local={kind:'ollama',model:'fixture:latest',endpoint:'http://127.0.0.1:11434'},script={kind:'scripted',script:[{say:'Independent fixture.'}]};
const tick=()=>new Promise(r=>setImmediate(r));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'shared-lease-')),h=new Harness(root),p=h.createProject({name:'Fixture'}),agents=[local,script].map(provider=>h.createAgent({name:provider.kind,provider}));
 let scope={organizationId:'org',worldId:'world',instance:{},owner:{},harness:h,allowRun:true};
 const c=createCouncilAdvisory({scope:()=>scope});
 const input={projectId:p.id,agents:agents.map(a=>({agentId:a.id,configRevision:providerDigest(a.provider)})),agenda:'Review plan.'};
 const req=(signal=new AbortController().signal,timeoutMs=1000)=>({scope,currentScope:()=>scope,signal,timeoutMs,approved:true,mounted:true});
 t.after(()=>{c.clear();h.close();fs.rmSync(root,{recursive:true,force:true});});
 return {c,input,agents,scope:()=>scope,move:()=>scope={...scope,instance:{}},req};
}
const response=()=>new Response(JSON.stringify({model:local.model,done:true,done_reason:'stop',message:{role:'assistant',content:'Public answer.'},prompt_eval_count:10,eval_count:4}));
test('trusted shared review denies false/stale scope and holds same Council lease until actual callback and tracked reader settle after cancel',async t=>{
 const f=fixture(t),other=fixture(t),outer=new AbortController(),work=deferred(),read=deferred();let context;
 for(const req of [{...f.req(),approved:false},{...f.req(),mounted:false},{...f.req(),currentScope:()=>other.scope()},{...f.req(),timeoutMs:30001}])assert.throws(()=>runSharedLocalReview(req,()=>assert.fail('No dispatch')));
 const run=runSharedLocalReview(f.req(outer.signal),async ctx=>{context=ctx;ctx.trackSettlement(read.promise);return work.promise;});
 await tick();assert.ok(context);assert.throws(()=>other.c.preview(other.scope(),other.input));assert.throws(()=>runSharedLocalReview(other.req(),()=>assert.fail('No overlap')));
 outer.abort();await assert.rejects(run);assert.equal(context.signal.aborted,true);
 work.resolve('withheld');await tick();assert.throws(()=>other.c.preview(other.scope(),other.input));
 read.resolve();await tick();assert.doesNotThrow(()=>other.c.preview(other.scope(),other.input));
});
test('ordinary Council and synthesis reciprocally exclude shared review, no release on ignored abort',async t=>{
 const f=fixture(t),other=fixture(t);let hold=null,signal;
 t.mock.method(globalThis,'fetch',(_u,o)=>{signal=o.signal;return hold?hold.promise:Promise.resolve(response());});
 let v=f.c.preview(f.scope(),f.input);hold=deferred();const ordinary=f.c.run(f.scope(),{ticket:v.ticket,approved:true});await tick();
 assert.throws(()=>runSharedLocalReview(other.req(),()=>assert.fail('No overlap')));f.c.cancel(f.scope());await ordinary;assert.equal(signal.aborted,true);assert.throws(()=>runSharedLocalReview(other.req(),()=>assert.fail('No overlap')));
 hold.resolve(response());await tick();hold=null;v=f.c.preview(f.scope(),f.input);const r=await f.c.run(f.scope(),{ticket:v.ticket,approved:true});
 const a=f.input.agents[0],input={sourceRunId:r.sourceRunId,selectedAnswerIds:r.responses.map(x=>x.agentId),synthesisAgentId:a.agentId,synthesisConfigRevision:a.configRevision};
 const prepared=f.c.synthesisPreview(f.scope(),input),block=deferred(),shared=runSharedLocalReview(other.req(),()=>block.promise);
 assert.throws(()=>f.c.synthesisRevalidate(f.scope(),prepared.ticket));block.resolve('ok');assert.equal(await shared,'ok');
 hold=deferred();const synth=f.c.synthesisRun(f.scope(),{ticket:prepared.ticket,approved:true,approvedLocalData:true});await tick();assert.throws(()=>runSharedLocalReview(other.req(),()=>assert.fail('No overlap')));
 f.c.cancel(f.scope());await synth;assert.throws(()=>runSharedLocalReview(other.req(),()=>assert.fail('No overlap')));hold.resolve(response());await tick();assert.equal(await runSharedLocalReview(other.req(),()=>42),42);
});
test('successful result waits tracked settlement, scope loss/timeout/rejection fail closed without freeing outstanding lease',async t=>{
 const f=fixture(t),other=fixture(t),read=deferred();let settled=false;
 const a=runSharedLocalReview(f.req(),ctx=>{ctx.trackSettlement(read.promise);return 'answer';});a.then(()=>settled=true);await tick();assert.equal(settled,false);read.resolve();assert.equal(await a,'answer');
 for(const mode of ['stale','timeout','reader-error']){
   const work=deferred(),reader=deferred();let signal;
   const p=runSharedLocalReview(f.req(undefined,mode==='timeout'?20:1000),ctx=>{signal=ctx.signal;ctx.trackSettlement(reader.promise);return work.promise;});
   await tick();if(mode==='stale')f.move();if(mode==='reader-error')reader.reject(Error('private'));
   await assert.rejects(p);assert.equal(signal.aborted,true);assert.throws(()=>runSharedLocalReview(other.req(),()=>1));work.resolve('not released');reader.resolve();await tick();assert.equal(await runSharedLocalReview(other.req(),()=>2),2);
 }
});
test('blocking scope callback cannot wedge a stale deadline through reservation or trusted pre-egress check',async t=>{
 const f=fixture(t);let invoked=0,egress=0;
 for(const blockAt of [1,2,3]){
   let calls=0;const req={...f.req(undefined,20),currentScope:()=>{if(++calls===blockAt){const start=process.hrtime.bigint();while(process.hrtime.bigint()-start<40000000n){}}return f.scope();}};
   await assert.rejects(async()=>runSharedLocalReview(req,ctx=>{invoked++;ctx.check();egress++;return 'late';}));
   assert.equal(egress,0);assert.equal(invoked,blockAt===3?1:0);invoked=0;
 }
 assert.equal(await runSharedLocalReview(f.req(),()=>42),42);
});
test('scope callback cancelling outer owner signal before action or pre-egress cannot dispatch',async t=>{
 const f=fixture(t);
 for(const abortAt of [2,3]){
   const outer=new AbortController();let calls=0,invoked=0,egress=0;
   const req={...f.req(outer.signal),currentScope:()=>{if(++calls===abortAt)outer.abort();return f.scope();}};
   await assert.rejects(runSharedLocalReview(req,ctx=>{invoked++;ctx.check();egress++;}));
   assert.equal(egress,0);assert.equal(invoked,abortAt===3?1:0);
 }
});
