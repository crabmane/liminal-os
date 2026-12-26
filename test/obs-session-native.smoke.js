'use strict';
// Optional native loopback only, actual manager + core served JSON. Native
// consent and copy callbacks are synthetic; no OBS/provider or clipboard.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createObsSession}=require('../src/desktop/obs-session');
const {VERSION}=require('../src/core/obs-overlay');
const get=url=>new Promise((resolve,reject)=>http.get(url,{agent:false,timeout:3000},res=>{let body='';res.setEncoding('utf8');res.on('data',x=>body+=x);res.on('end',()=>resolve(JSON.parse(body)));}).on('error',reject));
test('actual OBS manager local source displays only approved provider enums and clears on exact scope change',async t=>{
 let area={organizationId:'private-org',worldId:'private-world',instance:{},owner:{}},url,refresh;
 const observed=[],values={twitch:'live',youtube:'disconnected',kick:'live'};
 const manager=createObsSession({scope:()=>area,confirmStart:async x=>{assert.deepEqual(x,{providers:['twitch','youtube']});return true;},
   confirmReveal:async x=>{assert.deepEqual(x,{providers:['twitch','youtube']});return true;},
   reveal:take=>{url=take();assert.throws(()=>take());},observe:p=>{observed.push(p);return values[p];},
   setTimer:(fn,ms)=>{assert.equal(ms,5000);refresh=fn;return 42;},clearTimer:()=>{refresh=null;}});
 t.after(()=>manager.clear());const a=manager.actions;
 const ready=await a.broadcastObsBegin({providers:['youtube','twitch']});assert.equal(url,undefined);assert.equal(ready.state,'listening');assert.deepEqual(observed,['twitch','youtube']);
 const revealed=await a.broadcastObsReveal(ready.ticket);assert.match(url,/^http:\/\/127\.0\.0\.1:/);assert.doesNotMatch(JSON.stringify(revealed),/http:|\/overlay\/|private/);
 assert.deepEqual(await get(url+'/state'),{version:VERSION,providers:{twitch:'live',youtube:'disconnected'}});
 const fire=()=>{const fn=refresh;refresh=null;fn();};
 values.twitch='private-data';values.youtube=undefined;fire();
 assert.deepEqual(await get(url+'/state'),{version:VERSION,providers:{twitch:'unknown',youtube:'unknown'}});
 assert.deepEqual(observed,['twitch','youtube','twitch','youtube']);
 area={...area,instance:{}};fire();assert.equal(refresh,null);
 for(let i=0;i<200&&a.broadcastObsStatus().cleanupPending;i++)await new Promise(r=>setTimeout(r,5));
 const stopped=a.broadcastObsStatus();assert.equal(stopped.state,'idle');assert.equal(stopped.cleanupFailed,false);assert.equal(stopped.cleanupPending,false);
 await assert.rejects(get(url+'/state'));assert.throws(()=>a.broadcastObsStop(ready.ticket));
});
