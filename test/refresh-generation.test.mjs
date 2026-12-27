import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';

test('actual app reordered summary and all later async projections cannot regress accepted world or rerender an older caller',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let world='one',labelOverride=null,hold=null,release,update,harnessListener;const calls=[];
 const result=(name,w)=>{
  const first=w==='one',mark=first?'OLD':'NEW';
  if(name==='summary')return {worldId:w,worldLabel:labelOverride??w,projects:[{id:w+'-project',label:mark+' project'}],receipts:[],jobs:[],events:[],paused:first};
  if(name==='colonySummary')return {tick:first?111:222,resources:{rations:1,power:2,parts:3},crew:[],factions:[]};
  if(name==='harnessState')return {agents:[{id:w+'-agent',name:mark+' AGENT',state:'working',profession:'Engineer',avatar:{outfit:'#667788'}}],tasks:[],projects:[],approvals:first?[{}]:[],plugins:{installed:0,enabled:0,theme:{colors:{accent:first?'#ff0000':'#00ff00'}}}};
  if(name==='staffSummary')return {profiles:[{id:w+'-staff',name:mark,label:mark+' STAFF',role:'Builder',color:'#667788'}],sessions:[]};
  if(name==='caseBook')return {title:mark+' CASE',now:[{at:'botanical',prompt:mark+' PROMPT',label:'Look'}]};
  if(name==='researchList')return first?[{id:'transit',kept:true}]:[];
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(name==='buildings')return [];
  throw Error('Unavailable');
 };
 const call=async(name,...args)=>{
  const w=world;calls.push([name,w,...args]);const value=result(name,w);
  if(hold===name){hold=null;return new Promise(resolve=>release=()=>resolve(value));}return value;
 };
 window.mall={call,scopedCall:(w,...args)=>{if(w!==world)throw Error('Foreign scope');return call(...args);},onUpdate(fn){update=fn;},onHarness(fn){harnessListener=fn;}};
 await import('../src/ui/app.mjs?refresh-generation');
 const by=id=>document.getElementById(id),panel=by('panel'),context=by('world-context'),district=id=>by('district-strip').querySelector('[data-district="'+id+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('not reached');};
 function assertNew(){
  assert.equal(context.textContent,'two');assert.match(by('crew-roster').textContent,/NEW AGENT|NEW STAFF/);assert.doesNotMatch(by('crew-roster').textContent,/OLD AGENT|OLD STAFF/);
  assert.match(by('colony-stats').textContent,/222/);assert.equal(document.documentElement.style.getPropertyValue('--accent'),'#00ff00');
  district('botanical').click();assert.match(panel.textContent,/NEW CASE/);assert.doesNotMatch(panel.textContent,/OLD CASE|Take the garden shortcut/);
 }
 for(const stage of ['summary','colonySummary','harnessState','staffSummary','caseBook','researchList']){
  world='one';await update();assert.equal(context.textContent,'one');
  hold=stage;release=null;const previous=update();await until(()=>release);
  world='two';await update();assertNew();
  const count=calls.length,heading=panel.querySelector('h2');
  release();await previous;assert.equal(calls.length,count);assert.equal(panel.querySelector('h2'),heading);assertNew();
 }
 world='one';await update();hold='harnessState';release=null;harnessListener({worldId:'one',event:{type:'unknown'}});
 await until(()=>release);world='two';await update();assertNew();const count=calls.length;
 release();await new Promise(r=>setTimeout(r,30));assert.equal(calls.length,count);assertNew();
 labelOverride='old same world';hold='summary';release=null;const same=update();await until(()=>release);
 labelOverride='new same world';await update();assert.equal(context.textContent,'new same world');const latestHeading=panel.querySelector('h2');
 release();await same;assert.equal(context.textContent,'new same world');assert.equal(panel.querySelector('h2'),latestHeading);
 world='one';labelOverride='old A';hold='summary';release=null;const aba=update();await until(()=>release);
 world='two';labelOverride='B';await update();assert.equal(context.textContent,'B');
 world='one';labelOverride='new A';await update();assert.equal(context.textContent,'new A');const n=calls.length;
 release();await aba;assert.equal(context.textContent,'new A');assert.equal(calls.length,n);
});

test('actual Station held operational run protects new desktop after A→B→A, same-world Stop, user route or project change; ordinary completion still opens receipt',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});
 let focus=null;window.Element.prototype.focus=function(){focus=this;};
 let world='one',paused=false,releaseRun,worldAfterPause=null,hasReceipt=false;const calls=[];
 const receipt=()=>({id:1,project:world+'-project',status:'blocked',before:[],created:0});
 const call=async(name,...args)=>{
  calls.push([name,world,...args]);
  if(name==='summary')return {worldId:world,worldLabel:world,projects:[{id:world+'-project',label:world+' sample'},{id:world+'-other',label:'Other sample'}],receipts:hasReceipt?[receipt()]:[],jobs:[],events:[],paused};
  if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(name==='pause'){paused=args[0];if(worldAfterPause){world=worldAfterPause;worldAfterPause=null;}return null;}
  if(name==='run')return new Promise(resolve=>releaseRun=()=>{hasReceipt=true;resolve({id:1});});
  if(name==='receipt')return receipt();
  if(name==='buildings')return [];
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,world);return call(...args);},onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?refresh-operational-aba');
 const panel=document.getElementById('panel'),context=document.getElementById('world-context'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const until=async fn=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const startRun=async()=>{
  const back=[...panel.querySelectorAll('button')].find(x=>x.textContent.startsWith('Back to '));if(back)back.click();
  if(document.getElementById('mall-map').dataset.mode!=='colony')document.getElementById('map-toggle').click();
  document.getElementById('district-strip').querySelector('[data-district="engineering"]').click();btn('Enter Arcade QA').click();
  releaseRun=null;btn('Approve and run local check').click();await until(()=>releaseRun);
 };
 const assertLateNoRedirect=async()=>{
  document.getElementById('desktop-open').click();await until(()=>panel.querySelector('.station-desktop'));
  const oldHeading=panel.querySelector('h2'),oldFocus=focus,oldNotice=document.getElementById('notice').textContent,n=calls.length;
  releaseRun();await new Promise(r=>setTimeout(r,30));
  assert.equal(calls.length,n);assert.equal(panel.querySelector('h2'),oldHeading);assert.equal(focus,oldFocus);assert.equal(document.getElementById('notice').textContent,oldNotice);
 };
 await startRun();assert.equal(calls.filter(([n])=>n==='run').length,1);
 worldAfterPause='two';document.getElementById('stop').click();await until(()=>context.textContent==='two');
 worldAfterPause='one';document.getElementById('stop').click();await until(()=>context.textContent==='one');await assertLateNoRedirect();
 await startRun();document.getElementById('stop').click();await until(()=>document.getElementById('stop').textContent==='Resume dispatch');
 await assertLateNoRedirect();assert.equal(context.textContent,'one');
 document.getElementById('stop').click();await until(()=>document.getElementById('stop').textContent==='Stop All');
 await startRun();await assertLateNoRedirect();assert.equal(context.textContent,'one');assert.equal(calls.filter(([n])=>n==='receipt').length,0);
 // New project selection on the Storefront is an explicit interaction too.
 await startRun();document.getElementById('map-toggle').click();document.getElementById('district-strip').querySelector('[data-district="mall"]').click();btn('Enter Storefront').click();
 const pick=panel.querySelector('[aria-label="Current rehearsal project"]');
 for(const opt of pick.options)opt.removeAttribute('selected');[...pick.options].find(opt=>opt.value==='one-other').selected=true;pick.dispatchEvent(new window.Event('change'));
 const before=calls.length,heading=panel.querySelector('h2');releaseRun();await new Promise(r=>setTimeout(r,30));assert.equal(calls.length,before);assert.equal(panel.querySelector('h2'),heading);
 // No newer interaction: the same authorized backend result still receives
 // its usual current-world receipt read and Customer Service navigation.
 await startRun();releaseRun();await until(()=>panel.querySelector('h2')?.textContent==='Customer Service');
 assert.equal(calls.filter(([n])=>n==='receipt').length,1);assert.match(panel.textContent,/Blocked/);
});
