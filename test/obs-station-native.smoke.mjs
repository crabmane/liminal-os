import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
const require=createRequire(import.meta.url);
const {createObsSession}=require('../src/desktop/obs-session');
const {createObsNativeConsent}=require('../src/desktop/obs-native-consent');
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createBroadcastShutdown,observeBroadcastCleanup}=require('../src/desktop/broadcast-shutdown');
const get=url=>new Promise((resolve,reject)=>http.get(url,{agent:false,timeout:3000},r=>{let body='';r.setEncoding('utf8');r.on('data',x=>body+=x);r.on('end',()=>resolve(JSON.parse(body)));}).on('error',reject));
test('real Station DOM to native consent manager and actual localhost HTML/JSON, provider switch and exact shutdown',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const area={organizationId:'private-org',worldId:'world-one',instance:{},owner:{}},scope=()=>area;
 let nativeAnswer=0,held=null,copied=[],refresh,prompts=[],observed=[],calls=[],quit=0;
 const values={twitch:'live',youtube:'unknown',kick:'live'};
 const guard=createBroadcastConsentGuard({scope,blocked:()=>!shutdown.canBegin()});
 const native=createObsNativeConsent({guard,dialog:{showMessageBox:(owner,opts)=>{
   assert.equal(owner,area.owner);assert.equal(opts.defaultId,0);assert.equal(opts.cancelId,0);prompts.push(opts);
   return held?new Promise(r=>{held.release=r;}):Promise.resolve({response:nativeAnswer});
 }},clipboard:{writeText:url=>copied.push(url)}});
 const manager=createObsSession({scope,...native,canProceed:()=>guard.canProceed('obs'),observe:p=>{observed.push(p);return values[p];},
   setTimer:(fn,ms)=>{assert.equal(ms,5000);refresh=fn;return 42;},clearTimer:()=>{refresh=null;}});
 const shutdown=createBroadcastShutdown({clear:manager.clear,observe:()=>observeBroadcastCleanup(manager),warn:async()=>false,quit:()=>quit++});
 t.after(()=>manager.clear());
 const call=async(name,...args)=>{
   calls.push({name,args});
   if(name==='summary')return {worldId:area.worldId,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
   if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
   if(name==='cinematicGet')return {opening:false,openingSeen:true,tutorial:false,tutorialChapter:0,tutorialCompleted:false,shortened:true};
   if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
   if(Object.hasOwn(manager.actions,name)){const result=await manager.actions[name](...args);assert.doesNotMatch(JSON.stringify(result),/http:|\/overlay\/|private-org/);return result;}
   throw Error('Unavailable fixture operation: '+name);
 };
 window.mall={call,scopedCall:(id,...args)=>{assert.equal(id,area.worldId);return call(...args);},onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?obs-station-native');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
 const field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{(await until(()=>btn('Broadcast District'))).click();await until(()=>field('Local OBS overlay controls'));};
 const select=()=>{for(const k of ['Twitch','YouTube']){const f=field('Include '+k+' local reader status in OBS');f.checked=true;f.dispatchEvent(new window.Event('change'));}};
 const state=()=>field('Local OBS overlay controls').textContent;
 await open();assert.equal(btn('Start local OBS overlay').disabled,true);assert.equal(btn('Copy local OBS URL').disabled,true);assert.deepEqual(prompts,[]);
 select();btn('Start local OBS overlay').click();await until(()=>state().includes('Cancelled.'));assert.equal(copied.length,0);assert.deepEqual(observed,[]);
 nativeAnswer=1;select();btn('Start local OBS overlay').click();await until(()=>state().includes('Local overlay active.'));assert.equal(copied.length,0);assert.deepEqual(observed,['twitch','youtube']);
 const ticket=manager.actions.broadcastObsStatus().ticket;
 nativeAnswer=0;btn('Copy local OBS URL').click();await until(()=>!btn('Copy local OBS URL').disabled);assert.equal(copied.length,0);
 nativeAnswer=1;btn('Copy local OBS URL').click();await until(()=>copied.length===1&&state().includes('Native clipboard copy completed.'));const url=copied[0];
 assert.doesNotMatch(panel.outerHTML,/http:\/\/127\.0\.0\.1|\/overlay\//);assert.doesNotMatch(JSON.stringify(prompts),/http:\/\/127\.0\.0\.1|\/overlay\//);
 assert.deepEqual(await get(url+'/state'),{version:'liminal-obs-overlay/1',providers:{twitch:'live',youtube:'unknown'}});
 btn('YouTube').click();assert.equal(manager.actions.broadcastObsStatus().ticket,ticket);assert.equal(btn('Stop local OBS overlay').disabled,false);
 values.twitch='private-chat';values.youtube='disconnected';const fire=refresh;refresh=null;fire();assert.deepEqual(await get(url+'/state'),{version:'liminal-obs-overlay/1',providers:{twitch:'unknown',youtube:'disconnected'}});
 btn('Stop local OBS overlay').click();await until(()=>!manager.actions.broadcastObsStatus().cleanupPending);await assert.rejects(get(url+'/state'));assert.equal(manager.observeCleanup().active,false);
 // A native quit barrier closes authorization before clearing and awaits the
 // real local listener. No native copy/start after quit is pending.
 btn('Refresh OBS overlay status').click();await until(()=>!btn('Refresh OBS overlay status').disabled);select();btn('Start local OBS overlay').click();await until(()=>state().includes('Local overlay active.'));
 held={};btn('Copy local OBS URL').click();await until(()=>held.release);
 const event={preventDefault(){}};shutdown.beforeQuit(event);held.release({response:1});
 await until(()=>quit>0);assert.equal(copied.length,1);assert.equal(shutdown.canBegin(),false);assert.deepEqual(manager.observeCleanup(),{active:false,pending:false,failed:false});
 await assert.rejects(manager.actions.broadcastObsReveal(ticket));assert.equal(copied.length,1);
 assert.ok(calls.filter(x=>x.name.startsWith('broadcastObs')).every(x=>!JSON.stringify(x.args).includes(url)));
});
