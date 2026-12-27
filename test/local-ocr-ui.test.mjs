import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {parseHTML} from 'linkedom';import {keepGlobals} from './dom.mjs';import {HarnessHub} from '../src/harness/desktop.js';import {tempDir} from './tempdir.js';
const wait=async(fn,why)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why||'mount timed out');};
test('mounted Memory Archive clears literal local OCR on Finder, refresh, route, Stop and old-world response, with no memory writes',async t=>{
 keepGlobals(t,'window','document','fetch');globalThis.fetch=()=>assert.fail('No network');
 const a={id:'ocr-A',root:tempDir('ocr-a-'),paused:false},b={id:'ocr-B',root:tempDir('ocr-b-'),paused:false};
 let active=a,paused=false,update,held,runs=0,cancels=0;
 const hub=new HarnessHub({chat:()=>assert.fail('No model')});t.after(()=>hub.closeAll());const api=hub.actions(()=>active),h=hub.open(a.id,a.root,{paused:false}).harness;h.createProject({name:'Local test'});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const call=async(name,...args)=>{
  if(name==='summary')return {worldId:active.id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='pause'){paused=args[0];if(paused)hub.stopAll();else hub.resume(active.id);return {paused};}
  if(name==='localOcrRun'){runs++;return new Promise(r=>held={id:args[0].ticket,resolve:r});}
  if(name==='localOcrCancel'){cancels++;return {status:'cancel-requested',ticket:args[0].ticket};}
  if(!api[name])throw Error('Unavailable');return api[name](...args);
 };
 window.mall={call,scopedCall:(world,...args)=>world===active.id?call(...args):Promise.reject(Error('Old world')),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?local-ocr-rebuilt');
 const panel=document.getElementById('panel'),root=()=>panel.querySelector('[aria-label="Selected local image OCR"]'),btn=(s,r=root())=>r&&[...r.querySelectorAll('button')].find(b=>b.textContent===s);
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const reopen=async()=>{const old=root();document.getElementById('finder-open').click();query.value='>MEM';query.dispatchEvent(new window.Event('input'));query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));await wait(()=>root()&&root()!==old,'new Archive');};
 const begin=async()=>{held=null;btn('Choose image for local OCR…').click();return wait(()=>held,'selected OCR call');};
 const sample='<img src="https://external.invalid"> literal';
 const finish=(v)=>v.resolve({status:'recognized',ticket:v.id,text:sample});
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'));document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive',panel).click();await wait(root);await new Promise(r=>setTimeout(r,25));
 finish(await begin());await wait(()=>root().querySelector('pre').textContent===sample);assert.equal(root().querySelector('img'),null);assert.equal(h.memory.count(),0);
 let old=root().querySelector('pre');document.getElementById('finder-open').click();assert.equal(old.textContent,'');document.getElementById('finder-close').click();
 const pending=await begin(),prior=cancels;document.getElementById('finder-open').click();assert.ok(cancels>prior);document.getElementById('finder-close').click();
 const next=await begin();finish(pending);await new Promise(r=>setTimeout(r,20));assert.equal(root().querySelector('pre').textContent,'');finish(next);await wait(()=>root().querySelector('pre').textContent===sample);
 old=root().querySelector('pre');await update();assert.equal(old.textContent,'');assert.equal(h.memory.count(),0);
 await reopen();const route=await begin();old=root().querySelector('pre');const stale=btn('Choose image for local OCR…');document.querySelector('#mall-map [data-district="nexus"]').dispatchEvent(new window.Event('click',{bubbles:true}));finish(route);await new Promise(r=>setTimeout(r,25));assert.equal(old.textContent,'');const calls=runs;stale.click();assert.equal(runs,calls);
 await reopen();const stopped=await begin();old=root().querySelector('pre');document.getElementById('stop').click();finish(stopped);await new Promise(r=>setTimeout(r,30));assert.equal(old.textContent,'');assert.equal(h.memory.count(),0);
 document.getElementById('stop').click();await new Promise(r=>setTimeout(r,40));await reopen();const world=await begin();old=root().querySelector('pre');hub.open(b.id,b.root,{paused:false});active=b;await update();finish(world);await new Promise(r=>setTimeout(r,25));assert.equal(old.textContent,'');assert.equal(h.memory.count(),0);
});
