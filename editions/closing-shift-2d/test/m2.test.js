const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Mall}=require('../src/core/shift');
const {Ollama}=require('../src/core/ollama');
const NAME='local-fixture-model:test';
const DIGEST='a'.repeat(64);
const local={name:NAME,model:NAME,digest:DIGEST,details:{format:'gguf'}};
const result=(target)=>({model:NAME,done:true,message:{role:'assistant',content:JSON.stringify({target})},prompt_eval_count:54,eval_count:11});
function fixture(t,fn){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-m2-'));
  let clock=1797073200000,mall;
  const reopen=()=>{mall?.close();return mall=new Mall(temp,{now:()=>clock,ollama:new Ollama(fn??(()=>{throw Error('No transport allowed');}))});};
  t.after(()=>{mall?.close();fs.rmSync(temp,{recursive:true,force:true});});
  return {temp,mall:reopen(),reopen,advance:(ms)=>clock+=ms,now:()=>clock};
}
const consent={model:NAME,approved:true,cloudDisabled:true};

test('local-model seam discovers installed GGUF only and checks both real filename variants',async(t)=>{
  const requestLog=[];
  const {mall,temp}=fixture(t,async(route,payload)=>{
    requestLog.push([route,payload]);
    if(route==='tags')return {models:[local,{...local,name:'unsafe:cloud',model:'unsafe:cloud'},{...local,name:'remote:latest',model:'remote:latest',remote_host:'other'}]};
    const input=JSON.parse(payload.messages[1].content);
    assert.deepEqual(Object.keys(input),['missing','guides']);
    assert.equal(payload.stream,false);
    assert.equal(payload.options.num_predict,128);
    assert.equal(payload.tools,undefined);
    return result(input.guides.find(g=>g.heading==='# Getting Started').path);
  });
  assert.deepEqual(await mall.models(true),[{name:NAME,digest:DIGEST}]);
  assert.throws(()=>mall.claim('unknown'),/supported/);
  const standard=mall.claim('single'), variety=mall.claim('varied');
  const before=fs.readFileSync(path.join(temp,variety.id,'README.md'),'utf8');
  const a=await mall.runModel(standard.id,consent),b=await mall.runModel(variety.id,consent);
  assert.equal(a.after[0].target,'docs/getting-started.md');
  assert.equal(b.after[0].target,'docs/orientation.md');
  assert.equal(b.mode,'local-ollama');
  assert.equal(b.model.promptTokens,54);
  assert.equal(b.cloudUsd,0);
  assert.equal(fs.readFileSync(path.join(temp,variety.id,'README.md'),'utf8'),before);
  assert.equal(requestLog.filter(([route])=>route==='chat').length,2);
  assert.ok(!JSON.stringify(requestLog).includes('facilities team'));
});
test('ambiguous samples require human input without calling local inference',async(t)=>{
  const {mall}=fixture(t,()=>assert.fail('ambiguous should not reach transport'));
  const p=mall.claim('two');
  const response=await mall.runModel(p.id,consent);
  assert.equal(response.status,'choice');
  assert.equal(response.patch,null);
  assert.equal(response.mode,'scripted-offline');
});
test('requires explicit offline configuration and blocks wrong or unavailable proposals',async(t)=>{
  let tags=0;
  const {mall}=fixture(t,async(route)=>route==='tags'? (++tags,{models:[local]}):result('docs/repair-notes.md'));
  const p=mall.claim('varied');
  await assert.rejects(mall.runModel(p.id,{...consent,approved:false}),/approve/);
  await assert.rejects(mall.runModel(p.id,{...consent,cloudDisabled:false}),/disabled/);
  assert.equal(tags,0);
  const cloud=await mall.runModel(p.id,{...consent,model:'gpt:cloud'});
  assert.equal(cloud.status,'blocked'); assert.equal(cloud.patch,null); assert.equal(tags,0);
  const missing=await mall.runModel(p.id,{...consent,model:'not-installed:latest'});
  assert.equal(missing.mode,'local-model-attempt'); assert.equal(missing.patch,null);
  const wrong=await mall.runModel(p.id,consent);
  assert.equal(wrong.mode,'local-ollama'); assert.equal(wrong.status,'blocked'); assert.equal(wrong.patch,null);
});
test('rejects arbitrary commands and path choices from an untrusted model reply',async(t)=>{
  const {mall}=fixture(t,async(route)=>route==='tags'?{models:[local]}:result('../README.md'));
  const r=await mall.runModel(mall.claim('single').id,consent);
  assert.equal(r.status,'blocked'); assert.equal(r.patch,null);
  assert.match(r.note,/allowed guide/);
});
test('Stop All prevents an in-flight reply from producing a receipt even after resume',async(t)=>{
  let release, enter;
  const reached=new Promise(r=>{enter=r;});
  const {mall}=fixture(t,async(route)=>route==='tags'?{models:[local]}:new Promise(resolve=>{release=resolve;enter();}));
  const p=mall.claim('single');
  const pending=mall.runModel(p.id,consent);
  await reached;
  await assert.rejects(mall.runModel(p.id,consent),/Another local-model/);
  mall.pause(true);mall.pause(false);
  release(result('docs/getting-started.md'));
  await assert.rejects(pending,/stopped/);
  assert.equal(mall.summary().receipts.length,0);
});
test('Night Shift survives restart, dispatches exactly once and links the actual receipt',t=>{
  const f=fixture(t);
  const p=f.mall.claim('single'), due=f.now()+10000;
  assert.throws(()=>f.mall.schedule(p.id,{due,approved:false}),/approve/);
  const id=f.mall.schedule(p.id,{due,approved:true});
  assert.equal(f.mall.schedule(p.id,{due,approved:true}),id);
  assert.equal(f.mall.tick(),null);
  f.advance(10000);
  const reopened=f.reopen();
  const receipt=reopened.tick();
  assert.equal(receipt.mode,'scheduled-offline');
  assert.equal(receipt.status,'review');
  assert.equal(receipt.jobId,id);
  assert.equal(reopened.jobs()[0].receipt,receipt.id);
  const again=f.reopen();
  assert.equal(again.tick(),null);
  assert.equal(again.summary().receipts.length,1);
});
test('Night Shift respects cutoff, pause, cancellation and scope changes',t=>{
  const f=fixture(t);
  const p=f.mall.claim('two'), due=f.now()+10000;
  f.mall.schedule(p.id,{due,approved:true});
  const cancelled=f.mall.schedule(p.id,{due:due+5000,approved:true});
  assert.equal(f.mall.cancelJob(cancelled),true);
  f.mall.pause(true);
  f.advance(10000);
  assert.equal(f.mall.tick(),null);
  f.advance(15*60000);
  assert.equal(f.mall.tick(),null);
  assert.ok(f.mall.jobs().some(j=>j.status==='missed'));
  f.mall.pause(false);
  f.mall.schedule(p.id,{due:f.now()+8000,approved:true});
  fs.appendFileSync(path.join(f.temp,p.id,'README.md'),'Changed after approval.\n');
  f.advance(8000);
  assert.equal(f.mall.tick(),null);
  assert.equal(f.mall.jobs()[0].status,'blocked');
  assert.equal(f.mall.summary().receipts.length,0);
});
test('a failed atomic scheduled write is recoverable without duplicates',t=>{
  const f=fixture(t),p=f.mall.claim('single');
  f.mall.schedule(p.id,{due:f.now()+8000,approved:true});
  f.advance(8000);
  f.mall.audit=(kind)=>{if(kind==='night.finished') throw Error('injected storage fault');};
  assert.throws(()=>f.mall.tick(),/storage fault/);
  assert.equal(f.mall.summary().receipts.length,0);
  assert.equal(f.mall.jobs()[0].status,'queued');
  const reopened=f.reopen();
  assert.ok(reopened.tick()?.id);
  assert.equal(reopened.tick(),null);
});

test('M2 acceptance command applies all three gates without retaining or printing sample data',async()=>{
  const {acceptance}=require('../scripts/smoke-local-model');
  let dir,calls=0;
  await assert.rejects(acceptance(NAME,'--skip-consent'),/Usage/);
  const report=await acceptance(NAME,'--ollama-cloud-disabled',[],profile=>{
    dir=profile;
    return new Mall(profile,{ollama:new Ollama(async(route,payload)=>{
      if(route==='tags')return {models:[local]};
      calls++;
      return result(JSON.parse(payload.messages[1].content).guides.find(g=>g.heading==='# Getting Started').path);
    })});
  });
  assert.equal(calls,2);
  assert.equal(report.passed,true);
  assert.equal(report.daemonEgressVerified,false);
  assert.deepEqual(report.cases.map(r=>r.status),['review','review','choice']);
  assert.match(report.modelDigest,/^[a-f0-9]{64}$/);
  assert.ok(report.cases.every(r=>r.originalUnchanged));
  assert.equal(fs.existsSync(dir),false);
  assert.ok(!JSON.stringify(report).includes('README.md'));
});
