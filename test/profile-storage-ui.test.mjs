import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {parseHTML} from 'linkedom';
import {serverPanel} from '../src/ui/server-panel.mjs';
import {machineTelemetry} from '../src/core/telemetry.js';
import {profileStorageAction} from '../src/core/profile-storage.js';
import {keepGlobals} from './dom.mjs';
import display from '../src/core/display.js';
const until=async predicate=>{for(let i=0;i<120;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Timed out awaiting panel state');};
function fixture(t){
  const {document}=parseHTML('<!doctype html><body></body>');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-storage-ui-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const node=(tag,value,attrs={})=>{const el=document.createElement(tag);if(value!=null)el.textContent=value;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
  const button=(label,fn)=>{const b=node('button',label);b.addEventListener('click',fn);return b;};
  const group=(...items)=>{const el=node('div');el.append(...items);return el;};
  const calls=[];const realAction=profileStorageAction(()=>root);
  let read=()=>realAction();
  return {document,root,calls,setRead:fn=>read=fn,ctx:{node,button,row:group,box:group,text:value=>node('p',value),act:()=>assert.fail('Unexpected action'),call:async(name,...args)=>{
    calls.push([name,args]);assert.equal(args.length,0);
    if(name==='serverRoom')return machineTelemetry({os});
    assert.equal(name,'serverRoomStorage');return read();
  }}};
}
test('Server Room measures actual storage only on an explicit click, handles failure without stale success and leaves disk unchanged',async t=>{
  const x=fixture(t),panel=await serverPanel(x.ctx);x.document.body.append(panel);
  assert.match(panel.textContent,/Not measured/);assert.deepEqual(x.calls,[['serverRoom',[]]]);
  const measure=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Measure profile storage');
  measure.click();await until(()=>panel.textContent.includes('Available to ordinary writes:'));
  assert.deepEqual(x.calls,[['serverRoom',[]],['serverRoomStorage',[]]]);assert.match(panel.textContent,/Filesystem capacity: .*GiB \(/);
  assert.match(panel.textContent,/Volume totals, not the size of the profile/);assert.ok(panel.querySelector('[aria-live="polite"]'));
  x.setRead(()=>({status:'unavailable'}));measure.click();await until(()=>panel.textContent.includes('No reading was inferred'));
  assert.doesNotMatch(panel.textContent,/Filesystem capacity:/);assert.deepEqual(fs.readdirSync(x.root),[]);
});
test('double clicks are suppressed while reading, and late detached panel results are discarded',async t=>{
  const x=fixture(t);let finish;x.setRead(()=>new Promise(r=>finish=r));
  const panel=await serverPanel(x.ctx);x.document.body.append(panel);
  const measure=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Measure profile storage');
  measure.click();measure.click();assert.equal(x.calls.length,2);panel.remove();
  finish(profileStorageAction(()=>x.root)());await until(()=>!measure.disabled);
  assert.doesNotMatch(panel.textContent,/Filesystem capacity:/);measure.click();assert.equal(x.calls.length,2);
});

test('real Station desktop opens scoped Server Room; passive events do not remeasure and changing worlds discards the reading',async t=>{
  keepGlobals(t,'window','document');
  const x=fixture(t),root=x.root;
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const data={worldId:'one',worldLabel:'Local',projects:[],receipts:[],jobs:[],events:[],paused:true};
  const scopes=[];let passiveUpdate,delayStorage=false,finishStorage,finishRefresh;
  window.mall={call:async name=>{
    if(name==='summary')return {...data};
    if(name==='displayGet')return {prefs:display.load(root),gpu:{drawing:true}};
    throw Error('unavailable');
  },scopedCall:async(scope,name,...args)=>{
    if(name==='serverRoomStorage'||name==='serverRoom'){
      assert.equal(scope,data.worldId);assert.equal(args.length,0);scopes.push([scope,name]);
      if(name==='serverRoom')return machineTelemetry({os});
      if(delayStorage)return new Promise(resolve=>finishStorage=resolve);
      return profileStorageAction(()=>root)();
    }
    if(name==='displayGet')return {prefs:display.load(root),gpu:{drawing:true}};
    if(name==='harnessState'&&delayStorage&&scope==='two')return new Promise(resolve=>finishRefresh=resolve);
    throw Error('unavailable');
  },onUpdate:fn=>passiveUpdate=fn,onHarness(){}};
  await import('../src/ui/app.mjs?profile-storage-ui');
  const panel=document.getElementById('panel');
  const byLabel=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  await until(()=>document.getElementById('desktop-open'));
  document.getElementById('desktop-open').click();
  await until(()=>panel.querySelector('[data-launch-app="server"]'));
  panel.querySelector('[data-launch-app="server"]').click();await until(()=>byLabel('Measure profile storage'));
  byLabel('Measure profile storage').click();await until(()=>panel.textContent.includes('Available to ordinary writes:'));
  const snapshot=panel.textContent;assert.deepEqual(scopes,[['one','serverRoom'],['one','serverRoomStorage']]);
  await passiveUpdate();assert.equal(panel.textContent,snapshot);assert.equal(scopes.length,2);
  // A new summary is authoritative even while later harness refresh is held.
  // Both the old button and data must be gone before that refresh resolves;
  // a late genuine storage reply must not repaint the previous world's desk.
  delayStorage=true;const oldMeasure=byLabel('Measure profile storage');oldMeasure.click();await until(()=>finishStorage);
  data.worldId='two';const refreshing=passiveUpdate();await until(()=>finishRefresh);
  assert.equal(byLabel('Measure profile storage'),undefined);assert.equal(oldMeasure.isConnected,false);
  assert.doesNotMatch(panel.textContent,/Filesystem capacity:|Available to ordinary writes:|Measuring local filesystem/);
  finishStorage(profileStorageAction(()=>root)());await until(()=>!oldMeasure.disabled);
  assert.equal(byLabel('Measure profile storage'),undefined);assert.doesNotMatch(panel.textContent,/Filesystem capacity:|Available to ordinary writes:/);
  oldMeasure.click();assert.equal(scopes.length,3); // detached old control cannot remeasure
  delayStorage=false;finishRefresh({agents:[],tasks:[]});await refreshing;
  assert.doesNotMatch(panel.textContent,/Available to ordinary writes:/);
  assert.deepEqual(scopes[2],['one','serverRoomStorage']);
  document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
  panel.querySelector('[data-launch-app="server"]').click();await until(()=>byLabel('Measure profile storage'));
  assert.match(panel.textContent,/Not measured/);byLabel('Measure profile storage').click();
  await until(()=>panel.textContent.includes('Available to ordinary writes:'));
  assert.deepEqual(scopes.slice(3),[['two','serverRoom'],['two','serverRoomStorage']]);
});

test('malformed renderer IPC counts cannot appear as measured even when status says measured',async t=>{
  const x=fixture(t),panel=await serverPanel(x.ctx);x.document.body.append(panel);
  const measure=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Measure profile storage');
  const correct={status:'measured',measuredAt:new Date(0).toISOString(),totalBytes:'100',freeBytes:'50',availableBytes:'25'};
  for(const invalid of [{totalBytes:'0100'},{totalBytes:'18446744073709551616'},{totalBytes:'0',freeBytes:'0',availableBytes:'0'},{freeBytes:'101'},{availableBytes:'51'},{availableBytes:'01'},{availableBytes:'-1'},{totalBytes:100},{measuredAt:'invalid'}]){
    x.setRead(()=>({...correct,...invalid}));measure.click();await until(()=>!measure.disabled);
    assert.match(panel.textContent,/No reading was inferred/);assert.doesNotMatch(panel.textContent,/Filesystem capacity:/);
  }
  x.setRead(()=>({...correct,totalBytes:'18446744073709551615',freeBytes:'0',availableBytes:'0'}));measure.click();await until(()=>!measure.disabled);
  assert.match(panel.textContent,/Filesystem capacity:/);assert.match(panel.textContent,/Free space: 0\.0 GiB \(0 bytes\)/);
});

test('Server Room distinguishes observed zero, missing counters and malformed IPC without triggering storage',async t=>{
  const x=fixture(t);
  let data=machineTelemetry({os,metrics:[
    {type:'Browser',cpu:{percentCPUUsage:0},memory:{workingSetSize:0}},
    {type:'GPU',cpu:{percentCPUUsage:NaN}},
  ]});
  const ctx={...x.ctx,call:async(name,...args)=>{x.calls.push([name,args]);assert.equal(name,'serverRoom');return data;}};
  let panel=await serverPanel(ctx);x.document.body.append(panel);
  assert.match(panel.textContent,/Browser · 0% CPU · 0 MB/);
  assert.match(panel.textContent,/GPU · CPU unavailable · Working set unavailable/);
  assert.match(panel.textContent,/2 processes · Total working set unavailable/);
  assert.match(panel.textContent,/Memory in use: \d+ of \d+ MB/);
  assert.match(panel.textContent,new RegExp('Estimated parallelism available to this process: '+os.availableParallelism()+'\\. OS estimate'));
  data={...data,system:{...data.system,cpus:-1,availableParallelism:-1,totalMB:4,freeMB:5,load:[0,'0',0],uptimeHours:Infinity},app:{processes:[{type:'GPU',cpu:'0',memoryMB:NaN}],memoryMB:0},measuredAt:'invalid'};
  panel=await serverPanel(ctx);x.document.body.append(panel);
  assert.match(panel.textContent,/CPU thread count unavailable/);
  assert.match(panel.textContent,/Estimated parallelism available to this process: unavailable/);
  assert.match(panel.textContent,/Memory in use: unavailable/);
  assert.match(panel.textContent,/Load average: unavailable/);
  assert.match(panel.textContent,/Measurement time unavailable/);
  assert.match(panel.textContent,/GPU · CPU unavailable · Working set unavailable/);
  assert.doesNotMatch(panel.textContent,/NaN|Infinity|undefined|null/);
  data=machineTelemetry({os,metrics:[]});
  panel=await serverPanel(ctx);assert.match(panel.textContent,/0 processes · 0 MB working set/);
  data=machineTelemetry({os});
  panel=await serverPanel(ctx);assert.match(panel.textContent,/Process count unavailable · Total working set unavailable/);
  assert.equal(x.calls.length,4);assert.deepEqual(fs.readdirSync(x.root),[]);
});

test('mounted Server Room displays the independent process estimate and refuses malformed or missing readings',async t=>{
  const x=fixture(t);
  let system={...machineTelemetry({os}).system,cpus:16,availableParallelism:3};
  const ctx={...x.ctx,call:async(name,...args)=>{x.calls.push([name,args]);assert.equal(name,'serverRoom');return {system};}};
  let panel=await serverPanel(ctx);x.document.body.append(panel);
  assert.match(panel.textContent,/16 CPU threads/);
  assert.match(panel.textContent,/Estimated parallelism available to this process: 3\. OS estimate, not physical CPU count, CPU quota, model concurrency or guaranteed capacity/);
  for(const value of [undefined,null,0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'3',true,{}]){
    system={...system,availableParallelism:value};
    panel=await serverPanel(ctx);
    assert.match(panel.textContent,/16 CPU threads/);
    assert.match(panel.textContent,/Estimated parallelism available to this process: unavailable/);
  }
  system={...system,cpus:null,availableParallelism:20};
  panel=await serverPanel(ctx);
  assert.match(panel.textContent,/CPU thread count unavailable/);
  assert.match(panel.textContent,/Estimated parallelism available to this process: 20\. OS estimate/);
  assert.equal(x.calls.length,13);
  assert.ok(x.calls.every(([name,args])=>name==='serverRoom'&&args.length===0));
  assert.deepEqual(fs.readdirSync(x.root),[]);
});

test('mounted Server Room displays runtime memory independently and refuses zero/missing or malformed estimates',async t=>{
  const x=fixture(t);
  let system={...machineTelemetry({os}).system,totalMB:1,freeMB:0,runtimeAvailableBytes:1073741825};
  const ctx={...x.ctx,call:async(name,...args)=>{x.calls.push([name,args]);assert.equal(name,'serverRoom');return {system};}};
  let panel=await serverPanel(ctx);x.document.body.append(panel);
  assert.match(panel.textContent,/Memory in use: 1 of 1 MB/);
  assert.ok(panel.textContent.includes('Runtime-reported memory available to the main process (estimate): 1.0 GiB ('+(1073741825).toLocaleString()+' bytes)'));
  assert.match(panel.textContent,/not a guaranteed allocation, memory limit or model budget/);
  for(const value of [undefined,null,0,-0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'4',true,4n,{}]){
    system={...system,runtimeAvailableBytes:value};
    panel=await serverPanel(ctx);
    assert.match(panel.textContent,/Memory in use: 1 of 1 MB/);
    assert.match(panel.textContent,/Runtime-reported memory available to the main process \(estimate\): unavailable/);
  }
  system={...system,totalMB:null,freeMB:null,runtimeAvailableBytes:Number.MAX_SAFE_INTEGER};
  panel=await serverPanel(ctx);
  assert.match(panel.textContent,/Memory in use: unavailable/);
  assert.ok(panel.textContent.includes('('+Number.MAX_SAFE_INTEGER.toLocaleString()+' bytes)'));
  assert.equal(x.calls.length,15);
  assert.ok(x.calls.every(([name,args])=>name==='serverRoom'&&args.length===0));
  assert.deepEqual(fs.readdirSync(x.root),[]);
});
