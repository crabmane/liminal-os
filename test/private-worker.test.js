'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrivateWorker,makeCheckEnvelope,runPrivateCheck}=require('../src/core/private-worker');
const worldId=randomUUID(),projectId=randomUUID();
const scope={worldId,projectId};
const sample={readme:'# Readme\n[Existing](docs/setup.md)\n[Missing](docs/missing.md)\n',files:['docs/setup.md']};
const setup=()=>{
  let now=10_000, allowed=true;
  const worker=new PrivateWorker({now:()=>now,authorize:(scope)=>allowed&&scope.worldId===worldId&&scope.projectId===projectId});
  const grant=worker.pair({...scope,approved:true,ttlMs:100});
  return {worker,grant,elapse(n){now+=n;},deny(){allowed=false;}};
};
test('authenticated check is pure and returns actual line-level results; replay is rejected',async()=>{
  const {worker,grant}=setup();
  let last;
  const result=await runPrivateCheck({grant,sequence:1,sample,transport:(wire)=>{last=wire;return worker.receive(wire);}});
  assert.equal(result.status,'complete');
  assert.equal(result.count,2);
  assert.deepEqual(result.missing,[{line:3,target:'docs/missing.md'}]);
  assert.throws(()=>worker.receive(last),/denied/);
  assert.equal(last.includes(grant.secret),false);
});
test('scope, tamper, oversize, traversal and caller-selected operations fail closed',()=>{
  const {worker,grant}=setup();
  const request=makeCheckEnvelope({grant,sequence:1,sample});
  assert.throws(()=>worker.pair({...scope,approved:false}),/Approve/);
  assert.throws(()=>worker.pair({...scope,projectId:randomUUID(),approved:true}),/Approve/);
  assert.throws(()=>worker.receive(request.replace('markdown-links','shell')),/denied/);
  assert.throws(()=>worker.receive(request.replace('docs/missing.md','docs/replaced.md')),/denied/);
  assert.throws(()=>worker.receive(request.replace(worldId,'default')),/denied/);
  assert.throws(()=>worker.receive(' '.repeat(25*1024)),/denied/);
  assert.throws(()=>makeCheckEnvelope({grant,sequence:1,sample:{readme:'',files:['../secret.md']}}),/bounded/);
  assert.throws(()=>makeCheckEnvelope({grant,sequence:1,sample:{readme:'',files:[],path:'/etc/shadow'}}),/bounded/);
  assert.doesNotThrow(()=>worker.receive(request));
});
test('revoked grants, expiry and changes to world authorization cannot execute jobs',async()=>{
  const {worker,grant,elapse,deny}=setup();
  const request=makeCheckEnvelope({grant,sequence:1,sample});
  deny();
  assert.throws(()=>worker.receive(request),/denied/);
  const next=setup();
  next.elapse(100);
  assert.throws(()=>next.worker.receive(makeCheckEnvelope({grant:next.grant,sequence:1,sample})),/denied/);
  const third=setup();
  assert.ok(third.worker.revoke(third.grant.grantId));
  assert.throws(()=>third.worker.receive(makeCheckEnvelope({grant:third.grant,sequence:1,sample})),/denied/);
  const result=await runPrivateCheck({grant:third.grant,sequence:2,sample,transport:wire=>third.worker.receive(wire)});
  assert.equal(result.status,'rejected');
});
test('lost reply after execution is unknown and never retried; altered or mismatched replies are unknown',async()=>{
  const {worker,grant}=setup();
  let calls=0, wire;
  const unknown=await runPrivateCheck({grant,sequence:1,sample,timeoutMs:15,transport:(w)=>{
    calls++;wire=w;worker.receive(w);
    return new Promise(()=>{});
  }});
  assert.equal(unknown.status,'unknown');
  assert.equal(calls,1);
  assert.throws(()=>worker.receive(wire),/denied/);
  const forged=await runPrivateCheck({grant,sequence:2,sample,transport:w=>worker.receive(w).replace('missing.md','forged.md')});
  assert.equal(forged.status,'unknown');
  const wrong=await runPrivateCheck({grant,sequence:3,sample,transport:w=>worker.receive(w).replace(projectId,randomUUID())});
  assert.equal(wrong.status,'unknown');
});
test('opt-in listener serves authenticated requests only at an explicit loopback port',async t=>{
  const {listenPrivateWorker,loopbackPrivateTransport}=require('../src/core/private-worker');
  const {worker,grant}=setup();
  await assert.rejects(()=>listenPrivateWorker(worker,{approved:false}),/Approve/);
  let runtime;
  try{runtime=await listenPrivateWorker(worker,{approved:true});}
  catch(err){if(['EACCES','EPERM'].includes(err.code)){t.skip('Network loopback unavailable');return;}throw err;}
  t.after(()=>runtime.close());
  const transport=loopbackPrivateTransport(runtime.port);
  const outcome=await runPrivateCheck({grant,sequence:1,sample,transport});
  assert.equal(outcome.status,'complete');
  const hostile=await fetch('http://127.0.0.1:'+runtime.port+'/v1/check',{
    method:'POST',headers:{origin:'https://example.org','content-type':'application/json'},
    body:makeCheckEnvelope({grant,sequence:2,sample}),
  });
  assert.equal(hostile.status,403);
  assert.equal((await runPrivateCheck({grant,sequence:2,sample,transport})).status,'complete');
  worker.revokeAll();
  const denied=await runPrivateCheck({grant,sequence:3,sample,transport});
  // A bare network error/status is not a signed rejection receipt.
  assert.equal(denied.status,'unknown');
});
test('a logical request cannot repeat under a new sequence; grants have a fixed job allowance',()=>{
  const {worker,grant}=setup();
  const requestId=randomUUID();
  worker.receive(makeCheckEnvelope({grant,sequence:1,sample,requestId}));
  assert.throws(()=>worker.receive(makeCheckEnvelope({grant,sequence:2,sample,requestId})),/denied/);
  for(let sequence=2;sequence<=32;sequence++)worker.receive(makeCheckEnvelope({grant,sequence,sample}));
  assert.throws(()=>worker.receive(makeCheckEnvelope({grant,sequence:33,sample})),/denied/);
});
