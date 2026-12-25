import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import cpuCore from '../src/core/cpu-utilization.js';
const {createHostCpuAction}=cpuCore;
test('actual Station Server Room explicitly samples CPU and discards detached or changed-world response',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let scope={organizationId:'org',worldId:'world-one',owner:{},instance:{}},paused=false,reads=0,now=0,finish,update,held=null,harnessHold=null,spoof=false;
  const stamp='2026-12-25T07:00:00.000Z';
  const sampler=createHostCpuAction({current:()=>paused?null:scope,os:{cpus:()=>{reads++;return [{times:{user:reads%2?100:160,nice:0,sys:0,idle:reads%2?100:140,irq:0}}];}},
    mono:()=>now,wall:()=>Date.parse(stamp),schedule:fn=>(finish=()=>{now+=250;fn();},1),unschedule:()=>{}});
  const measured={measuredAt:stamp,system:{platform:'linux',arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
  window.mall={call:async(name,...args)=>{
    if(name==='summary')return {worldId:scope.worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
    if(name==='serverRoom')return measured;
    if(name==='harnessState'&&harnessHold)return new Promise(resolve=>harnessHold.resolve=resolve);
    if(name==='serverRoomCpu'){
      const r=await sampler.read(...args);
      if(held!==null)return new Promise(resolve=>held.release=()=>resolve(r));
      return spoof?{...r,busyTenths:1001}:r;
    }
    if(name==='pause'){paused=args[0];if(paused)sampler.clear();return null;}
    if(name==='displayGet')return {prefs:{},gpu:{}};
    throw Error('Unavailable');
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?cpu-utilization-actual');
  const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
  const until=async fn=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Measure local CPU utilization'));};
  const measure=()=>btn('Measure local CPU utilization');
  await open();assert.equal(reads,0);assert.match(panel.textContent,/Not measured\. Choose Measure/);assert.match(panel.textContent,/8 CPU threads/);
  measure().click();assert.equal(reads,1);assert.equal(measure().disabled,true);finish();
  await until(()=>panel.textContent.includes('CPU utilization: 60.0% busy'));assert.equal(reads,2);
  assert.match(panel.textContent,/250 ms/);
  spoof=true;measure().click();assert.doesNotMatch(panel.textContent,/60\.0% busy/);finish();
  await until(()=>panel.textContent.includes('CPU utilization unavailable'));spoof=false;
  // A genuine completed result delayed in IPC must not paint another panel.
  held={};measure().click();finish();await until(()=>held.release);
  const old=measure();document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
  const release=held.release;held=null;release();await open();assert.doesNotMatch(panel.textContent,/60\.0% busy/);const readsBefore=reads;old.click();assert.equal(reads,readsBefore);
  // Scope changes before the slower harness refresh; old measured values vanish synchronously.
  measure().click();finish();await until(()=>panel.textContent.includes('CPU utilization: 60.0% busy'));
  scope={...scope,worldId:'world-two',instance:{}};sampler.clear();harnessHold={};
  const changed=update();await until(()=>harnessHold.resolve);
  assert.doesNotMatch(panel.textContent,/60\.0% busy/);assert.equal(measure(),undefined);
  const resume=harnessHold.resolve;harnessHold=null;resume({agents:[],tasks:[],plugins:{}});await changed;await open();
  // Stop All invalidates pending native sample; no second counter access and the paused control is disabled.
  measure().click();const count=reads;document.getElementById('stop').click();
  await until(()=>paused&&measure()?.disabled);assert.equal(reads,count);assert.match(panel.textContent,/CPU sampling is paused/);
  document.getElementById('stop').click();await until(()=>!paused&&measure()&&!measure().disabled);
  assert.equal(reads,count);
});
