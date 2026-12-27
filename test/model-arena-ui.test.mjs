import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import providers from '../src/harness/providers.js';
import {OrganizationRegistry} from '../src/core/organizations.js';
import {Multiverse} from '../src/core/multiverse.js';
import display from '../src/core/display.js';
test('actual mounted HQ selects project and retained answers; reference edits, stale scope and forged reports fail closed',async t=>{
 keepGlobals(t,'window','document','requestAnimationFrame','cancelAnimationFrame');
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-arena-ui-'))),registry=new OrganizationRegistry(root);
 const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile),original=worlds.activeId;
 let paused=false,update,held=false,release=null,forge=null,transport=0,failPause=false,clock=0,holdOrientation=false,orientationRelease=null;
 const hub=new HarnessHub({chat:async(c,r)=>{if(c.kind==='scripted')return providers.chat(c,r);transport++;assert.fail('No inference');}});
 t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
 const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused}));
 const {harness:h,runner:r}=hub.open(original,worlds.active.root,{paused:false});
 const p=h.createProject({name:'Test project'}),otherProject=h.createProject({name:'Other project'});
 const agents=['yes','no'].map((say,i)=>h.createAgent({name:'Fixture '+i,provider:{kind:'scripted',script:[{say}]}}));
 const tasks=agents.map(a=>h.createTask({projectId:p.id,agentId:a.id,title:'Exact challenge',goal:'Owner supplied test'}));
 for(let i=0;i<8;i++){await r.idle();await new Promise(res=>setImmediate(res));}
 assert(tasks.every(t=>h.task(t.id).status==='done'));paused=true;
 const other=worlds.create('Other world').id;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const finder=document.getElementById('finder-dialog');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 // Exercise real Palm Court modal lifecycle and clock; canvas is a local
 // no-pixel drawing fixture, not native rendering evidence.
 const court=document.getElementById('idle-court');
 court.showModal=()=>{court.open=true;};court.close=()=>{court.open=false;};
 document.hasFocus=()=>true;
 const originalPerformance=Object.getOwnPropertyDescriptor(window,'performance');
 Object.defineProperty(window,'performance',{value:{now:()=>clock},configurable:true,writable:true});
 t.after(()=>{if(originalPerformance)Object.defineProperty(window,'performance',originalPerformance);else delete window.performance;});
 window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};
 const canvasProto=Object.getPrototypeOf(court.querySelector('canvas'));
 const originalContext=canvasProto.getContext;
 canvasProto.getContext=()=>new Proxy({}, {get:(_obj,key)=>key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}});
 t.after(()=>{canvasProto.getContext=originalContext;});
 display.save(profile,display.normalize({idleMinutes:1,motion:'reduce',effects:'balanced'}));
 const calls=[];
 window.mall={call:async(name,...args)=>{
  calls.push({name,args});
  if(name==='summary')return {...worlds.active.summary(),worldId:worlds.activeId,worldLabel:'Mall',paused};
  if(name==='pause'){if(failPause)throw Error('fixture pause refused');paused=args[0];return true;}
  if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
  if(name==='presenceGet')return {prefs:{on:false,world:false},available:true,state:'off',code:0,preview:{plain:[],world:[]}};
  if(name==='cinematicGet'){
   const prefs={opening:false,closing:false,tutorial:false,shortened:false};
   if(holdOrientation){holdOrientation=false;return new Promise(resolve=>orientationRelease=()=>resolve(prefs));}return prefs;
  }
  if(name==='organizationsList')return {...registry.list(),activeId};
  if(!api[name])throw Error('Unavailable fixture capability: '+name);
  const result=api[name](...args);
  if(name==='harnessModelArena'&&args[1]?.operation==='compare'){
   if(held){held=false;return new Promise(resolve=>release=()=>resolve(result));}
   if(forge)return forge(result);
  }
  return result;
 },onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?retained-arena');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async(fn,msg)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(msg??panel.textContent);};
 const select=value=>{const f=field('Arena Harness project');[...f.options].find(o=>o.value===value).selected=true;f.dispatchEvent(new window.Event('change'));};
 const check=(id,value)=>{const f=field('Arena answer '+id);f.checked=value;f.dispatchEvent(new window.Event('change'));};
 const write=v=>{const f=field('Independent expected answer');f.value=v;f.dispatchEvent(new window.Event('input'));};
 const report=()=>field('Retained answer comparison result'),count=()=>calls.filter(c=>c.name==='harnessModelArena'&&c.args[1]?.operation==='compare').length;
 const open=async()=>{(await until(()=>btn('Executive Headquarters'))).click();(await until(()=>btn('Open retained answer arena'))).click();await until(()=>field('Arena Harness project'));};
 const setup=async()=>{select(p.id);btn('Load retained answers').click();await until(()=>field('Independent expected answer'));for(const t of tasks)check(t.id,true);write('yes');};
 const compare=async(pattern=/Retained answer comparison · exact text only/)=>{btn('Compare retained answers').click();await until(()=>pattern.test(report()?.textContent??''));};
 const state=()=>JSON.stringify(['tasks','events','messages','tool_calls','approvals','agents'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY rowid'))),before=state();
 await open();await setup();await compare();
 assert.match(report().textContent,/Fixture 0 · Exact match/);assert.match(report().textContent,/Fixture 1 · Different answer/);assert.match(report().textContent,/Scripted, not AI/);
 assert.doesNotMatch(report().textContent,/Owner supplied test/);
 write('no');assert.equal(report().textContent,'');await compare();assert.match(report().textContent,/Fixture 1 · Exact match/);
 for(const bad of [v=>({...v,executionAuthorized:true}),v=>({...v,projectId:otherProject.id}),v=>({...v,expectedDigest:'0'.repeat(64)}),v=>({...v,rows:v.rows.map((r,i)=>i===0?{...r,matches:!r.matches}:r)}),v=>({...v,rows:v.rows.map((r,i)=>i===0?{...r,output:'secret'}:r)})]){
  forge=bad;await compare(/unavailable or changed/);assert.doesNotMatch(report().textContent,/Exact match/);
 }
 forge=null;
 const hold=async()=>{held=true;release=null;btn('Compare retained answers').click();await until(()=>release);};
 const finish=async()=>{release();await until(()=>!btn('Compare retained answers')?.disabled);};
 await hold();write('yes');write('no');await finish();assert.equal(report().textContent,'');
 await hold();check(tasks[0].id,false);check(tasks[0].id,true);await finish();assert.equal(report().textContent,'');
 await hold();const old=btn('Compare retained answers');select(otherProject.id);select(p.id);release();await setup();const prior=count();old.click();assert.equal(count(),prior);await compare();
 await hold();document.getElementById('finder-open').click();document.getElementById('finder-close').click();release();await until(()=>!field('Independent expected answer'));assert.equal(report().textContent,'');
 btn('Open retained answer arena').click();await until(()=>field('Arena Harness project'));await setup();await hold();await update();release();await until(()=>!field('Independent expected answer'));assert.equal(report().textContent,'');
 btn('Open retained answer arena').click();await until(()=>field('Arena Harness project'));await setup();await hold();
 const oldReport=report(),oldButton=btn('Compare retained answers');document.getElementById('desktop-open').click();release();await until(()=>!oldReport.isConnected);const past=count();oldButton.click();assert.equal(count(),past);
 await open();await setup();await hold();failPause=true;document.getElementById('stop').click();release();await until(()=>!field('Independent expected answer'));assert.doesNotMatch(report()?.textContent??'',/Exact match/);failPause=false;
 const reopen=async()=>{await update();await new Promise(r=>setImmediate(r));panel.querySelector('button').click();await open();await setup();};
 await reopen();await hold();const pendingResume=report();document.getElementById('stop').click();release();await until(()=>!paused&&!field('Independent expected answer'));assert.doesNotMatch(pendingResume.textContent,/Exact match/);
 await reopen();await hold();const pendingStop=report();document.getElementById('stop').click();release();await until(()=>paused&&!field('Independent expected answer'));assert.doesNotMatch(pendingStop.textContent,/Exact match/);
 await reopen();await hold();const pendingWorld=report(),oldWorld=btn('Compare retained answers');worlds.switch(other);await update();worlds.switch(original);await update();release();await until(()=>!pendingWorld.isConnected);const oldCount=count();oldWorld.click();assert.equal(count(),oldCount);assert.doesNotMatch(pendingWorld.textContent,/Exact match/);
 await open();await setup();await compare();
 // Same mounted HQ covered by real idle timer and wake. Completed data and
 // held response must both be discarded synchronously before the modal.
 const expectedBefore=field('Independent expected answer'),idleButton=btn('Compare retained answers'),idleReport=report();
 const prefsBefore=JSON.stringify(display.load(profile));
 const idle=async()=>{clock+=60001;await until(()=>court.open,'real Palm Court did not open');assert.equal(report().textContent,'');assert(!field('Independent expected answer'));window.dispatchEvent(new window.Event('blur'));await until(()=>!court.open,'Palm Court did not wake');};
 const priorIdle=count();await idle();assert.equal(expectedBefore.value,'');idleButton.click();assert.equal(count(),priorIdle);assert.equal(idleReport.textContent,'');
 btn('Open retained answer arena').click();await until(()=>field('Arena Harness project'));await setup();await hold();const pendingIdle=report(),pendingField=field('Independent expected answer'),pendingButton=btn('Compare retained answers');
 await idle();release();await new Promise(res=>setImmediate(res));assert.equal(pendingField.value,'');assert.equal(pendingIdle.textContent,'');const afterIdle=count();pendingButton.click();assert.equal(count(),afterIdle);
 assert.equal(JSON.stringify(display.load(profile)),prefsBefore);
 // Actual Settings Resume Orientation can be delayed during its own
 // preference read until after HQ has reopened and made a fresh review.
 for(const pending of [false,true]){
  document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="settings"]'))).click();
  const resume=await until(()=>btn('Resume Employee Orientation'));holdOrientation=true;orientationRelease=null;resume.click();await until(()=>orientationRelease,'held orientation preference');
  document.getElementById('desktop-open').click();await open();await setup();if(pending)await hold();else await compare();
  const coverField=field('Independent expected answer'),coverButton=btn('Compare retained answers'),coverReport=report();
  orientationRelease();const arrival=document.getElementById('cinematic-overlay');await until(()=>!arrival.hidden&&arrival.dataset.mode==='tutorial','actual orientation did not open');
  assert.equal(coverField.value,'');assert.equal(coverReport.textContent,'');assert(!field('Independent expected answer'));
  [...arrival.querySelectorAll('button')].find(b=>b.textContent==='Skip orientation').click();await until(()=>arrival.hidden);if(pending)release();await new Promise(res=>setImmediate(res));
  const afterCover=count();coverButton.click();assert.equal(count(),afterCover);assert.equal(coverReport.textContent,'');
  btn('Open retained answer arena').click();await until(()=>field('Arena Harness project'));await setup();await compare();
 }
 assert.equal(state(),before);assert.equal(transport,0);
});
