import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import core from '../src/core/amd-gpu-busy.js';
import fixtureMod from './amd-gpu-fixture.js';
const {createAmdGpuBusyAction}=core;
const {fixture}=fixtureMod;
test('actual Station Server Room explicit GPU fixture, stale scope, Stop All, unavailable platform and old CPU/storage controls',{skip:process.platform!=='linux'},async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture();f.card(0,'0\n');f.card(2,'73\n');
 let scope={organizationId:'org',worldId:'world-one',owner:{},instance:{}},paused=false,platform='linux',update,held=null,harnessHold=null,spoof=false;
 const stamp='2026-12-25T07:00:00.000Z';
 const gpu=createAmdGpuBusyAction({platform:'linux',io:f.io,current:()=>paused?null:scope,wall:()=>Date.parse(stamp)});
 const measured={measuredAt:stamp,system:{platform,arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
 window.mall={call:async(name,...args)=>{
   if(name==='summary')return {worldId:scope.worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
   if(name==='serverRoom')return {...measured,system:{...measured.system,platform}};
   if(name==='harnessState'&&harnessHold)return new Promise(resolve=>harnessHold.resolve=resolve);
   if(name==='serverRoomGpu'){
     const r=await gpu.read(...args);
     if(held!==null)return new Promise(resolve=>held.release=()=>resolve(r));
     return spoof?{...r,readings:[101]}:r;
   }
   if(name==='pause'){paused=args[0];if(paused)gpu.clear();return null;}
   if(name==='displayGet')return {prefs:{},gpu:{}};
   throw Error('Unavailable');
 },onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?amd-gpu-busy-actual');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Measure AMDGPU utilization'));};
 const measure=()=>btn('Measure AMDGPU utilization');
 await open();assert.equal(f.probes.length,0);
 assert(btn('Measure local CPU utilization'));assert(btn('Measure profile storage'));assert(btn('Review local Docker read'));
 measure().click();await until(()=>panel.textContent.includes('Supported GPU reading 2: 73% busy'));
 assert.match(panel.textContent,/Supported GPU reading 1: 0% busy/);assert.doesNotMatch(panel.textContent,/card0|gpu_busy_percent|\/sys\/devices/);
 assert.equal(f.opens.length,2);
 spoof=true;measure().click();assert.doesNotMatch(panel.textContent,/73% busy/);
 await until(()=>panel.textContent.includes('AMDGPU utilization unavailable'));spoof=false;
 // A completed, genuine old response held in IPC may not repaint after detach.
 held={};measure().click();await until(()=>held.release);
 const old=measure();document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
 const release=held.release;held=null;release();await open();assert.doesNotMatch(panel.textContent,/73% busy/);
 const count=f.opens.length;old.click();assert.equal(f.opens.length,count);
 measure().click();await until(()=>panel.textContent.includes('73% busy'));
 scope={...scope,worldId:'world-two',instance:{}};gpu.clear();harnessHold={};
 const changed=update();await until(()=>harnessHold.resolve);
 assert.doesNotMatch(panel.textContent,/73% busy/);assert.equal(measure(),undefined);
 const finishRefresh=harnessHold.resolve;harnessHold=null;finishRefresh({agents:[],tasks:[],plugins:{}});await changed;
 await open();
 // Real open descriptor is blocked at its first read, then Stop All cancels
 // user result immediately, retains pending cleanup, and makes no second I/O.
 let releaseRead;
 f.overrides.beforeRead=()=>new Promise(resolve=>releaseRead=resolve);
 measure().click();await until(()=>releaseRead);const before=f.reads.length;
 document.getElementById('stop').click();await until(()=>paused&&measure()?.disabled);
 assert.match(panel.textContent,/GPU sampling is paused/);
 assert.deepEqual(gpu.observeCleanup(),{active:false,pending:true,failed:false});
 releaseRead();await until(()=>!gpu.observeCleanup().pending);assert.equal(f.reads.length,before);
 f.overrides.beforeRead=null;
 document.getElementById('stop').click();await until(()=>!paused&&measure()&&!measure().disabled);
 platform='win32';btn('Measure again').click();await until(()=>measure()?.disabled&&panel.textContent.includes('AMDGPU utilization unavailable on this platform'));
 const beforeUnsupported=f.probes.length;measure().click();assert.equal(f.probes.length,beforeUnsupported);
});
