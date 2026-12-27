import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {createLmStudioInventorySession} from '../src/desktop/ollama-version-session.js';
import {inventory} from './lm-studio-inventory-fixture.js';
test('actual Station explicit local model counts, mounted review/read, stale native approval, changed world, Stop All and prior tools',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let calls=0,slow=false,held=null,approval=null,scope={organizationId:'org',worldId:'world-one',instance:{},owner:{}},paused=false,update,harnessHold=null,spoof=false;
 const server=http.createServer((q,r)=>{
  calls++;assert.equal(q.url,'/api/v1/models');assert.equal(q.method,'GET');r.writeHead(200,{'Content-Type':'application/json'});
  if(slow){held=r;r.write('{"models":');}else r.end(JSON.stringify(inventory()));
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
 const session=createLmStudioInventorySession({scope:()=>scope,canProceed:()=>!paused,confirm:()=>new Promise(r=>approval=r),request:(o,cb)=>{
   assert.equal(o.hostname,'127.0.0.1');assert.equal(o.port,1234);assert.equal(o.path,'/api/v1/models');
   return http.request({...o,port:server.address().port},cb);
 }});
 const stamp='2026-12-25T07:00:00.000Z',measured={measuredAt:stamp,system:{platform:'linux',arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
 const api=async(name,...args)=>{
   if(name==='summary')return {worldId:scope.worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
   if(name==='serverRoom')return measured;
   if(name==='harnessState'&&harnessHold)return new Promise(resolve=>harnessHold.resolve=resolve);
   if(session.actions[name]){const r=await session.actions[name](...args);return spoof&&name==='lmStudioInventoryDispatch'?{...r,snapshot:{...r.snapshot,total:99,private:'PRIVATE malicious text'}}:r;}
   if(name==='pause'){paused=args[0];if(paused)session.clear();return null;}
   if(name==='displayGet')return {prefs:{},gpu:{}};
   throw Error('Unavailable');
 };
 window.mall={call:api,scopedCall:async(_scope,name,...args)=>api(name,...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?lm-studio-inventory-real');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Review local LM Studio model counts'));};
 const review=()=>btn('Review local LM Studio model counts'),dispatch=()=>btn('Read approved LM Studio counts');
 const approve=async()=>{review().click();await until(()=>approval);const yes=approval;approval=null;yes(true);await until(()=>dispatch()&&!dispatch().disabled);};
 await open();assert.equal(calls,0);assert(dispatch().disabled);assert(btn('Measure local CPU utilization'));assert(btn('Measure AMDGPU utilization'));assert(btn('Review local Docker read'));assert(btn('Review local Ollama version check'));
 await approve();assert.equal(calls,0);dispatch().click();await until(()=>panel.textContent.includes('Endpoint-reported available models: 4'));assert.equal(calls,1);assert.match(panel.textContent,/does not authenticate LM Studio/);assert.match(panel.textContent,/Loaded instances: 3/);assert.doesNotMatch(panel.textContent,/PRIVATE/);
 spoof=true;await approve();dispatch().click();await until(()=>panel.textContent.includes('Local model counts unavailable or unverified'));assert.doesNotMatch(panel.textContent,/PRIVATE malicious text/);spoof=false;
 // Old review receives affirmative native answer after panel detached.
 review().click();await until(()=>approval);const oldDispatch=dispatch();document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
 const yes=approval;approval=null;yes(true);await open();oldDispatch.click();assert.equal(calls,2);assert(dispatch().disabled);
 await approve();dispatch().click();await until(()=>panel.textContent.includes('Endpoint-reported available models: 4'));assert.equal(calls,3);
 // Changed authoritative world clears displayed result even while refresh waits.
 scope={...scope,worldId:'world-two',instance:{}};session.clear();harnessHold={};const changed=update();await until(()=>harnessHold.resolve);
 assert.doesNotMatch(panel.textContent,/Endpoint-reported available models/);
 const finish=harnessHold.resolve;harnessHold=null;finish({agents:[],tasks:[],plugins:{}});await changed;await open();
 slow=true;await approve();dispatch().click();await until(()=>held);assert.equal(calls,4);
 document.getElementById('stop').click();await until(()=>paused&&review()?.disabled);
 assert.doesNotMatch(panel.textContent,/Endpoint-reported available models/);await until(()=>!session.observeCleanup().active&&!session.observeCleanup().pending);
 assert.equal(calls,4);
});
