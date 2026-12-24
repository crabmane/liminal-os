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
const DAY=86400000;
// The same local wall-clock time i nights later, as the scheduler computes it.
const nightOf=(due,i)=>{const d=new Date(due);d.setDate(d.getDate()+i);return d.getTime();};
const byDue=(mall)=>mall.jobs().sort((a,b)=>a.due-b.due);
test('a nightly series queues one independent shift per night under one approval',t=>{
  const f=fixture(t);
  const p=f.mall.claim('single'), due=f.now()+60000;
  for(const nights of [0,8,2.5,'3',null]) assert.throws(()=>f.mall.schedule(p.id,{due,approved:true,nights}),/1 to 7 nights/);
  assert.throws(()=>f.mall.schedule(p.id,{due,approved:false,nights:3}),/approve/);
  assert.throws(()=>f.mall.schedule(p.id,{due:f.now()+5*DAY,approved:true,nights:4}),/within 7 days/);
  assert.equal(f.mall.jobs().length,0);
  const series=f.mall.schedule(p.id,{due,approved:true,nights:3});
  const rows=byDue(f.mall);
  assert.deepEqual(rows.map(j=>j.due),[0,1,2].map(i=>nightOf(due,i)));
  assert.ok(rows.every((j,i)=>j.series===series&&j.status==='queued'&&j.cutoff===j.due+15*60000&&(!i||Math.abs(j.due-rows[i-1].due-DAY)<=3600000)));
  assert.equal(rows[0].id,series);
  assert.equal(f.mall.schedule(p.id,{due,approved:true,nights:3}),series);
  assert.equal(f.mall.schedule(p.id,{due,approved:true}),series);
  assert.throws(()=>f.mall.schedule(p.id,{due,approved:true,nights:2}),/already queued/);
  assert.throws(()=>f.mall.schedule(p.id,{due:nightOf(due,2),approved:true,nights:2}),/already queued/);
  assert.equal(f.mall.jobs().length,3);
  assert.equal(f.mall.events().filter(e=>e.kind==='night.series.queued').length,1);

  f.advance(60000);
  const first=f.mall.tick();
  assert.equal(first.mode,'scheduled-offline');
  assert.equal(first.jobId,series);
  assert.equal(f.mall.tick(),null);
  // The app stays closed through the second night's window: that night is missed, the third still runs.
  f.advance(nightOf(due,1)-due+16*60000);
  const later=f.reopen();
  assert.equal(later.tick(),null);
  f.advance(nightOf(due,2)-nightOf(due,1)-16*60000);
  const third=later.tick();
  assert.equal(third.jobId,rows[2].id);
  assert.deepEqual(byDue(later).map(j=>j.status),['finished','missed','finished']);
  assert.equal(later.summary().receipts.length,2);
});
test('a changed sample blocks only the nights after the change',t=>{
  const f=fixture(t);
  const p=f.mall.claim('single'), due=f.now()+60000;
  f.mall.schedule(p.id,{due,approved:true,nights:2});
  f.advance(60000);
  assert.ok(f.mall.tick()?.id);
  fs.appendFileSync(path.join(f.temp,p.id,'README.md'),'Changed after approval.\n');
  f.advance(nightOf(due,1)-due);
  assert.equal(f.mall.tick(),null);
  assert.deepEqual(byDue(f.mall).map(j=>j.status),['finished','blocked']);
  assert.equal(f.mall.summary().receipts.length,1);
});
test('cancelling a nightly series stops its queued nights and nothing else',t=>{
  const f=fixture(t);
  const p=f.mall.claim('single'), other=f.mall.claim('two'), due=f.now()+60000;
  const single=f.mall.schedule(other.id,{due:due+30000,approved:true});
  const series=f.mall.schedule(p.id,{due,approved:true,nights:4});
  for(const bad of [0,-1,1.5,'1',null]) assert.throws(()=>f.mall.cancelSeries(bad),/Invalid/);
  assert.equal(f.mall.cancelSeries(single),0);
  f.advance(60000);
  assert.equal(f.mall.tick().jobId,series);
  assert.equal(f.mall.cancelSeries(series),3);
  assert.equal(f.mall.cancelSeries(series),0);
  const mine=byDue(f.mall).filter(j=>j.project===p.id);
  assert.deepEqual(mine.map(j=>j.status),['finished','cancelled','cancelled','cancelled']);
  assert.ok(mine.slice(1).every(j=>j.reason==='Cancelled before dispatch.'));
  assert.equal(f.mall.jobs().find(j=>j.id===single).status,'queued');
  assert.equal(f.mall.events().filter(e=>e.kind==='night.series.cancelled').length,1);
  f.advance(30000);
  assert.equal(f.mall.tick().jobId,single);
  f.advance(8*DAY);
  assert.equal(f.reopen().tick(),null);
});
test('a nightly series fits the 12 shift queue whole or not at all',t=>{
  const f=fixture(t);
  const p=f.mall.claim('single'), due=f.now()+60000;
  f.mall.schedule(p.id,{due,approved:true,nights:7});
  assert.throws(()=>f.mall.schedule(p.id,{due:due+3600000,approved:true,nights:6}),/limited to 12/);
  assert.equal(f.mall.jobs().length,7);
  f.mall.schedule(p.id,{due:due+3600000,approved:true,nights:5});
  assert.equal(f.mall.jobs().filter(j=>j.status==='queued').length,12);
  assert.throws(()=>f.mall.schedule(p.id,{due:due+7200000,approved:true}),/limited to 12/);
  f.mall.pause(true);
  assert.throws(()=>f.mall.schedule(p.id,{due:due+7200000,approved:true,nights:2}),/stopped/);
});
test('a nightly series that cannot be recorded leaves no partial shifts',t=>{
  const f=fixture(t),p=f.mall.claim('single');
  f.mall.audit=(kind)=>{if(kind==='night.series.queued') throw Error('injected storage fault');};
  assert.throws(()=>f.mall.schedule(p.id,{due:f.now()+60000,approved:true,nights:5}),/storage fault/);
  assert.equal(f.mall.jobs().length,0);
});
test('queued shifts stay listed with their place in the series, however much newer history there is',t=>{
  const f=fixture(t);
  const p=f.mall.claim('single'), due=f.now()+60000;
  const series=f.mall.schedule(p.id,{due,approved:true,nights:3});
  const single=f.mall.schedule(p.id,{due:due+30000,approved:true});
  const nights=byDue(f.mall).filter(j=>j.series===series);
  assert.deepEqual(nights.map(j=>[j.night,j.nights]),[[1,3],[2,3],[3,3]]);
  const one=f.mall.jobs().find(j=>j.id===single);
  assert.deepEqual([one.series,one.night,one.nights],[null,null,null]);
  f.advance(60000);
  assert.equal(f.mall.tick().jobId,series);
  // 40 newer shifts come and go. History is capped at the newest 30; a queued shift is never dropped.
  for(let i=0;i<40;i++) assert.equal(f.mall.cancelJob(f.mall.schedule(p.id,{due:f.now()+3600000+i*1000,approved:true})),true);
  const listed=f.mall.jobs();
  assert.deepEqual(listed.filter(j=>j.status==='queued').map(j=>j.id).sort((a,b)=>a-b),[nights[1].id,nights[2].id,single].sort((a,b)=>a-b));
  assert.equal(listed.filter(j=>j.status!=='queued').length,30);
  assert.ok(!listed.some(j=>j.id===series),'the finished first night has left the capped history');
  assert.deepEqual(listed.map(j=>j.id),listed.map(j=>j.id).sort((a,b)=>b-a));
  // The place in the series is counted over the whole series, not over the rows still listed.
  assert.deepEqual(listed.filter(j=>j.series===series).sort((a,b)=>a.due-b.due).map(j=>[j.night,j.nights]),[[2,3],[3,3]]);
  assert.equal(f.mall.summary().jobs.length,listed.length);
});
test('a nightly series keeps its local time across a daylight saving change',t=>{
  const zone=process.env.TZ;
  t.after(()=>{if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone;});
  process.env.TZ='America/New_York';
  if(new Date(2027,0,15,12).getTimezoneOffset()!==300||new Date(2027,6,15,12).getTimezoneOffset()!==240)return t.skip('this runtime cannot switch time zones');
  const f=fixture(t);
  f.advance(new Date(2027,2,12,12).getTime()-f.now()); // noon on the Friday before the US clocks go forward
  const p=f.mall.claim('single'), due=new Date(2027,2,12,22).getTime();
  f.mall.schedule(p.id,{due,approved:true,nights:4});
  const rows=byDue(f.mall);
  assert.deepEqual(rows.map(j=>[new Date(j.due).getDate(),new Date(j.due).getHours()]),[[12,22],[13,22],[14,22],[15,22]]);
  assert.deepEqual(rows.slice(1).map((j,i)=>(j.due-rows[i].due)/3600000),[24,23,24]);
});
test('a profile from before nightly series keeps its queued shift and gains the series column',t=>{
  const {DatabaseSync}=require('node:sqlite');
  const f=fixture(t);
  const p=f.mall.claim('single'), due=f.now()+60000;
  const old=f.mall.schedule(p.id,{due,approved:true});
  const raw=new DatabaseSync(path.join(f.temp,'mall.db'));
  raw.exec('ALTER TABLE night_jobs DROP COLUMN series');
  assert.ok(!raw.prepare('PRAGMA table_info(night_jobs)').all().some(c=>c.name==='series'));
  raw.close();
  const mall=f.reopen();
  assert.deepEqual(mall.jobs().map(j=>[j.id,j.status,j.series]),[[old,'queued',null]]);
  const series=mall.schedule(p.id,{due:due+3600000,approved:true,nights:2});
  assert.equal(mall.jobs().filter(j=>j.series===series).length,2);
  f.advance(60000);
  assert.equal(mall.tick().jobId,old);
  assert.equal(f.reopen().jobs().length,3);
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

test('Night Shift does what the evidence shared with the Godot edition says',t=>{
  const {start,cases}=require('../editions/godot/tests/fixtures/night-parity.json');
  assert.equal(cases.length,80);
  for(const steps of cases){
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-nights-'));
    let now=start;
    const mall=new Mall(temp,{now:()=>now*1000});
    try{
      const ids=Object.fromEntries(['single','two','varied'].map((sample)=>[sample,mall.claim(sample).id]));
      for(const [wait,what,...rest] of steps){
        const after=rest.pop(), want=rest.pop();
        now+=wait;
        const act={schedule:(sample,due,nights)=>mall.schedule(ids[sample],{due:(start+due)*1000,approved:true,nights}),cancel:(id)=>Number(mall.cancelJob(id)),
          'cancel series':(id)=>mall.cancelSeries(id),tick:()=>Number(mall.tick()!==null),pause:(paused)=>{mall.pause(paused);return 1;}}[what];
        if(typeof want==='string')assert.throws(()=>act(...rest),{message:want});
        else assert.equal(act(...rest),want);
        assert.equal(mall.db.prepare('SELECT status,receipt FROM night_jobs ORDER BY id').all().map((job)=>job.status[0]+(job.receipt??'')).join(' '),after);
      }
    }finally{mall.close();fs.rmSync(temp,{recursive:true,force:true});}
  }
});
