'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const {createHostCpuAction,SAMPLE_MS,MIN_MS,MAX_MS}=require('../src/core/cpu-utilization');
const scope=()=>({organizationId:'private-org',worldId:'private-world',owner:{},instance:{}});
const times=(user,nice,sys,idle,irq)=>({user,nice,sys,idle,irq});
const cpu=t=>({times:t,get model(){throw Error('must not read model');},get speed(){throw Error('must not read speed');}});
const pair=[
  [cpu(times(100,20,30,200,1)),cpu(times(10,2,3,20,1))],
  [cpu(times(140,30,40,240,1)),cpu(times(60,12,3,60,1))]
];
function fixture({reads=pair, ticks=[10,260,261], stamp=1760000000000}={}){
  let selected=scope(),count=0,scheduled=0,cancelled=0,callback=null;
  const action=createHostCpuAction({os:{cpus:()=>reads[count++]},current:()=>selected,mono:()=>ticks.shift(),wall:()=>stamp,
    schedule:(fn,ms)=>{assert.equal(ms,SAMPLE_MS);scheduled++;callback=fn;return {fn};},
    unschedule:()=>{cancelled++;}});
  return {action,count:()=>count,scheduled:()=>scheduled,cancelled:()=>cancelled,move:()=>selected=scope(),pause:()=>selected=null,
    fire:()=>{const fn=callback;callback=null;fn();}};
}
test('two copied aggregate snapshots, exact busy fraction, no raw hardware identity, single flight and no args',async()=>{
  const f=fixture();
  assert.equal(f.count(),0);
  assert.throws(()=>f.action.read({intervalMs:10}),/no arguments/);
  const read=f.action.read();
  assert.equal(f.count(),1);assert.equal(f.scheduled(),1);
  assert.deepEqual(await f.action.read(),{status:'unavailable'});
  f.fire();
  const result=await read;
  assert.deepEqual(result,{status:'measured',measuredAt:new Date(1760000000000).toISOString(),intervalMs:251,busyTenths:600});
  assert.doesNotMatch(JSON.stringify(result),/private|model|speed|cpuThreads|times/);
  assert.equal(f.count(),2);assert.equal(f.cancelled(),1);
  f.action.clear();assert.equal(f.cancelled(),1);
});
test('precision, zeros and aggregate arithmetic beyond Number safe integer',async()=>{
  for(const [before,after,want] of [
    [[cpu(times(0,0,0,0,0))],[cpu(times(1,0,0,2,0))],333],
    [[cpu(times(0,0,0,0,0))],[cpu(times(0,0,0,3,0))],0],
    [[cpu(times(0,0,0,0,0))],[cpu(times(1,1,1,0,1))],1000],
    [[cpu(times(0,0,0,0,0)),cpu(times(0,0,0,0,0))],
     [cpu(times(Number.MAX_SAFE_INTEGER,0,0,Number.MAX_SAFE_INTEGER,0)),cpu(times(Number.MAX_SAFE_INTEGER,0,0,Number.MAX_SAFE_INTEGER,0))],500]
  ]){
    const f=fixture({reads:[before,after]});const result=f.action.read();f.fire();assert.equal((await result).busyTenths,want);
  }
});
test('malformed, reset, topology changes, zero delta and invalid/early/late clocks refuse',async()=>{
  for(const reads of [
    [[],pair[1]], [new Array(1),pair[1]], [new Array(10001),pair[1]],
    [[cpu(times(-1,0,0,0,0))],pair[1]], [[cpu(times(1.1,0,0,0,0))],pair[1]],
    [[cpu(times(NaN,0,0,0,0))],pair[1]], [[cpu(times(Number.MAX_SAFE_INTEGER+1,0,0,0,0))],pair[1]],
    [[cpu(times(1,0,0,0,undefined))],pair[1]], [pair[0],pair[0]],
    [pair[0],[pair[1][0]]], [pair[0],[cpu(times(0,20,30,200,1)),pair[1][1]]],
    [pair[0],[pair[1][0],cpu(times(60,12,3,60,0))]], [pair[0],null]
  ]){
    const f=fixture({reads}),p=f.action.read();
    if(f.scheduled())f.fire();
    assert.deepEqual(await p,{status:'unavailable'});
  }
  for(const ticks of [[NaN],[10,9],[10,10+MIN_MS-1],[10,10+MAX_MS+1],[10,260,259],[10,260,2011]]) {
    const f=fixture({ticks}),p=f.action.read();if(f.scheduled())f.fire();assert.deepEqual(await p,{status:'unavailable'});
  }
  const f=fixture({stamp:Infinity}),p=f.action.read();f.fire();assert.deepEqual(await p,{status:'unavailable'});
});
test('stale native scope, pause, explicit clear and late callback cannot sample or repaint',async()=>{
  for(const revoke of ['move','pause','clear']){
    const f=fixture();const p=f.action.read();
    if(revoke==='clear')f.action.clear();else f[revoke]();
    f.fire();assert.deepEqual(await p,{status:'unavailable'});assert.equal(f.count(),1);assert.equal(f.cancelled(),1);
  }
  // Each element is independently pinned; same world text alone cannot
  // make another organization, owner window, or reopened instance current.
  for(const [field,value] of [['organizationId','other'],['worldId','other'],['owner',{}],['instance',{}]]){
    let selected=scope(),reads=0,finish;
    const a=createHostCpuAction({current:()=>selected,os:{cpus:()=>pair[reads++]},mono:()=>10,schedule:fn=>(finish=fn,1),unschedule:()=>{}});
    const pending=a.read();selected={...selected,[field]:value};finish();
    assert.deepEqual(await pending,{status:'unavailable'});assert.equal(reads,1);
  }
  const selected=scope();let active=selected,reads=0,finish;
  const action=createHostCpuAction({current:()=>active,os:{cpus:()=>{if(++reads===2)active=scope();return pair[reads-1];}},
    mono:(()=>{const t=[10,260,261];return ()=>t.shift();})(),schedule:fn=>(finish=fn,1),unschedule:()=>{}});
  const p=action.read();finish();assert.deepEqual(await p,{status:'unavailable'});assert.equal(reads,2);
});
test('actual local OS snapshot interval returns an honestly measured or unavailable result',async t=>{
  const selected=scope(),action=createHostCpuAction({os,current:()=>selected});
  const result=await action.read();
  if(result.status==='measured'){
    assert(Number.isInteger(result.busyTenths)&&result.busyTenths>=0&&result.busyTenths<=1000);
    assert(result.intervalMs>=MIN_MS&&result.intervalMs<=MAX_MS);
    assert.equal(new Date(result.measuredAt).toISOString(),result.measuredAt);
    t.diagnostic('Actual local OS busy share sample measured over '+result.intervalMs+' ms.');
  }else{
    assert.deepEqual(result,{status:'unavailable'});
    t.diagnostic('Actual local OS sample unavailable on this runner; no reading inferred.');
  }
  let calls=0;const stopped=createHostCpuAction({os:{cpus:()=>{calls++;return pair[0];}},current:()=>selected});
  const pending=stopped.read();stopped.clear();assert.deepEqual(await pending,{status:'unavailable'});
  await new Promise(r=>setTimeout(r,SAMPLE_MS+30));assert.equal(calls,1);
});
