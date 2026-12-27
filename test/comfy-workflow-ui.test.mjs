import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {parseHTML} from 'linkedom';import {keepGlobals} from './dom.mjs';import {OrganizationRegistry} from '../src/core/organizations.js';import {Multiverse} from '../src/core/multiverse.js';import {HarnessHub} from '../src/harness/desktop.js';import os from 'node:os';import path from 'node:path';import display from '../src/core/display.js';

test('mounted HQ inspector is explicit, inert, project/world-bound and scrubbed synchronously on route, modal and pause transitions',async t=>{
 keepGlobals(t,'window','document','fetch');
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-comfy-ui-'))),registry=new OrganizationRegistry(root),activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile),first={id:worlds.activeId,root:worlds.active.root},otherRoot=path.join(root,'other-world');fs.mkdirSync(otherRoot);
 let selected=first,paused=true,holdState=false,stateDone,pauseDone,update;
 const hub=new HarnessHub({chat:()=>assert.fail('No inference')}),api=hub.actions(()=>({...selected,paused}));
 t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
 hub.open(first.id,first.root,{paused:true});hub.open('other',otherRoot,{paused:true});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let projects=[{id:'project-1',name:'Project 1'},{id:'project-2',name:'Project 2'}],network=0;
 globalThis.fetch=window.fetch=()=>{network++;assert.fail('No external request')};
 const calls=[];
 const call=async(name,...args)=>{calls.push(name);
  if(name==='summary')return {worldId:selected.id,worldLabel:'Mall',projects,receipts:[],jobs:[],events:[],paused};
  if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
  if(name==='cinematicGet')return {opening:false};
  if(name==='organizationsList')return {...registry.list(),activeId};
  if(name==='pause')return new Promise((resolve,reject)=>pauseDone=ok=>{if(!ok){reject(Error('Pause failed'));return;}paused=args[0];if(paused)hub.stopAll();else hub.resume(selected.id);resolve({paused});});
  if(name==='harnessState'&&holdState)return new Promise(r=>stateDone=()=>r(api[name](...args)));
  if(api[name])return api[name](...args);throw Error('Unavailable fixture action');
 };
 window.mall={call,scopedCall:(world,name,...args)=>world===selected.id?call(name,...args):Promise.reject(Error('Old world scope')),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?comfy-workflow-ui');
 const panel=document.getElementById('panel'),btn=(s,r=panel)=>[...r.querySelectorAll('button')].find(b=>b.textContent===s),field=s=>panel.querySelector('[aria-label="'+s+'"]'),section=()=>field('Offline ComfyUI workflow inspector'),input=()=>field('Pasted ComfyUI API-format JSON'),report=()=>field('Offline ComfyUI graph report');
 const wait=async(fn,why)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why||panel.textContent.slice(0,1000));};
 const originalHQ=await wait(()=>btn('Executive Headquarters'));originalHQ.click();
 const open=async()=>{const b=await wait(()=>{const el=btn('Open ComfyUI Workflow Inspector');return el&&!el.disabled?el:null});b.click();await wait(input);};
 const value=JSON.stringify({'1':{class_type:'CLIPTextEncode',inputs:{text:'PRIVATE_PROMPT <img src="https://localhost.invalid/secret">'}},'2':{class_type:'PRIVATE_CUSTOM',inputs:{secretName:['1',2]},_meta:{title:'PRIVATE_TITLE'}}});
 function enter(v=value){input().value=v;input().dispatchEvent(new window.Event('input'));btn('Inspect supplied workflow locally').click();}
 async function read(){await open();const count=calls.length;enter();await wait(report);assert.match(report().textContent,/2 nodes · 1 recorded links · 1 unrecognized class nodes/);assert.match(report().textContent,/Node 1 output 2 → node 2/);assert.doesNotMatch(report().textContent,/PRIVATE_|secretName|localhost/);assert.equal(report().querySelectorAll('a,img,script').length,0);assert.equal(calls.length,count);return {old:input(),inspect:btn('Inspect supplied workflow locally'),report:report()};}
 function scrubbed(s){assert.equal(s.old.value,'');assert.equal(report(),null);s.old.value=value;s.inspect.click();assert.equal(report(),null);s.old.value='';}
 let stale=await read();enter('{"nodes":[],"links":[]}');assert.equal(report(),null);assert.match(section().textContent,/Inspection unavailable/);enter();await wait(report);
 // Finder clears a still-mounted input and report, even before modal return.
 const finder=document.getElementById('finder-dialog');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 document.getElementById('finder-open').click();scrubbed(stale);document.getElementById('finder-close').click();stale=await read();
 // Old HQ retained route action is a real explicit same-route reopen.
 originalHQ.click();scrubbed(stale);
 async function reopen(){const back=btn('Back to Atrium')||btn('Back to the wing')||btn('Back to colony map');assert.ok(back);back.click();(await wait(()=>btn('Executive Headquarters'))).click();return await read();}
 stale=await reopen();
 // An accepted automatic selected-project replacement during held refresh must clear immediately.
 holdState=true;stateDone=null;projects=[projects[1]];const pending=update();await wait(()=>stateDone,'held state');scrubbed(stale);holdState=false;stateDone();await pending;
 stale=await reopen();
 // Map-only transition and mode switch are synchronous, even when normal holder remains.
 document.getElementById('map-toggle').click();scrubbed(stale);
 stale=await reopen();const target=document.querySelector('#mall-map [data-district="engineering"]');assert.ok(target);target.dispatchEvent(new window.Event('click',{bubbles:true}));scrubbed(stale);
 stale=await reopen();document.getElementById('stop').click();scrubbed(stale);await wait(()=>pauseDone);pauseDone(false);await new Promise(r=>setTimeout(r,30));assert.equal(report(),null);
 stale=await reopen();pauseDone=null;document.getElementById('stop').click();scrubbed(stale);await wait(()=>pauseDone);pauseDone(true);await new Promise(r=>setTimeout(r,35));assert.equal(paused,false);
 stale=await reopen();holdState=true;stateDone=null;selected={id:'other',root:otherRoot};const next=update();await wait(()=>stateDone);scrubbed(stale);holdState=false;stateDone();await next;
 assert.equal(network,0);assert.equal(calls.filter(n=>/comfy|workflow.*(?:save|execute)|screenplay.*(?:preview|save)/i.test(n)).length,0);assert.equal(hub.worlds.get(first.id).harness.tasks().length,0);assert.equal(hub.worlds.get(first.id).harness.approvals().length,0);
});
