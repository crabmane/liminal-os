'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createObsSession}=require('../src/desktop/obs-session');
const {createObsOverlay}=require('../src/core/obs-overlay');
const selected={providers:['twitch','youtube']},tick=()=>new Promise(r=>setImmediate(r));
const makeScope=()=>({organizationId:'private-org',worldId:'private-world',instance:{},owner:{}});
function fixture({confirmStart=async()=>true,confirmReveal=async()=>true,reveal,observe=()=> 'unknown',holdBind=false,holdClose=false}={}){
 let area=makeScope(),server,calls=0,chooser=0,bind,closeCb,overlay,timerId=0;
 const revealed=[],observed=[],timers=new Map();
 const manager=createObsSession({scope:()=>area,confirmStart:async x=>{chooser++;return confirmStart(x);},confirmReveal,
   reveal:reveal??(async take=>{revealed.push(take());}),observe:p=>{observed.push(p);return observe(p);},
   overlayFactory:(cfg,deps)=>{calls++;overlay=createObsOverlay(cfg,{...deps,createServer:()=>{
     server=new EventEmitter();server.listening=false;server.address=()=>({address:'127.0.0.1',family:'IPv4',port:49152});
     server.listen=()=>{bind=()=>{server.listening=true;server.emit('listening');};if(!holdBind)queueMicrotask(bind);};
     server.close=cb=>{server.listening=false;if(holdClose)closeCb=cb;else cb();};return server;
   }});return overlay;},
   setTimer:(fn,ms)=>{assert.equal(ms,5000);const id=++timerId;timers.set(id,fn);return id;},clearTimer:id=>timers.delete(id)});
 return {manager,a:manager.actions,calls:()=>calls,chooses:()=>chooser,observed,revealed,timers,bind:()=>bind(),close:err=>closeCb(err),change:()=>{area=makeScope();},server:()=>server,overlay:()=>overlay};
}
const safe=v=>assert.doesNotMatch(JSON.stringify(v),/http:|\/overlay\/|private-org|private-world/);
test('inert status and strict selection; separate native approval for start and reveal; no capability in projected view',async()=>{
 for(const bad of [{providers:[]},{providers:['twitch','twitch']},{providers:['secret']},{providers:['twitch'],url:'secret'}]){
   const f=fixture();await assert.rejects(f.a.broadcastObsBegin(bad));assert.equal(f.chooses(),0);assert.equal(f.calls(),0);
 }
 const denied=fixture({confirmStart:async()=>false});assert.equal((await denied.a.broadcastObsBegin(selected)).state,'cancelled');assert.equal(denied.calls(),0);
 const f=fixture({confirmReveal:async()=>false});assert.equal(f.a.broadcastObsStatus().state,'idle');assert.deepEqual(f.observed,[]);
 const ready=await f.a.broadcastObsBegin(selected);safe(ready);assert.equal(ready.state,'listening');assert.deepEqual(f.observed,['twitch','youtube']);assert.deepEqual(f.revealed,[]);
 const notRevealed=await f.a.broadcastObsReveal(ready.ticket);safe(notRevealed);assert.equal(notRevealed.busy,false);assert.deepEqual(f.revealed,[]);
 assert.throws(()=>f.a.broadcastObsStop('foreign'));assert.equal(f.a.broadcastObsStatus().state,'listening');assert.equal(f.a.broadcastObsStop(ready.ticket).state,'stopped');assert.equal(f.timers.size,0);
 const g=fixture();const live=await g.a.broadcastObsBegin(selected);safe(await g.a.broadcastObsReveal(live.ticket));assert.equal(g.revealed.length,1);assert.match(g.revealed[0],/^http:\/\/127\.0\.0\.1:49152\/overlay\/[A-Za-z0-9_-]{43}$/);g.manager.clear();
});
test('foreign scope or stop during native approval, bind, reveal authorization and delayed native retrieval cannot expose URL',async()=>{
 let release;const f=fixture({confirmStart:()=>new Promise(r=>release=r)});
 const pend=f.a.broadcastObsBegin(selected);await tick();f.change();assert.equal(f.a.broadcastObsStatus().state,'idle');await assert.rejects(f.a.broadcastObsBegin(selected));release(true);safe(await pend);assert.equal(f.calls(),0);
 const g=fixture({holdBind:true}),start=g.a.broadcastObsBegin(selected);await tick();const t=g.a.broadcastObsStatus().ticket;assert.equal(g.a.broadcastObsStop(t).cleanupPending,true);await start;g.bind();assert.equal(g.a.broadcastObsStatus().state,'stopped');assert.deepEqual(g.observed,[]);
 const h=fixture({confirmReveal:()=>new Promise(r=>release=r)}),ready=await h.a.broadcastObsBegin(selected),asking=h.a.broadcastObsReveal(ready.ticket);
 await tick();h.change();h.a.broadcastObsStatus();release(true);safe(await asking);assert.deepEqual(h.revealed,[]);
 let lateTake;const k=fixture({reveal:take=>{lateTake=take;return new Promise(r=>release=r);}}),started=await k.a.broadcastObsBegin(selected),revealing=k.a.broadcastObsReveal(started.ticket);
 await tick();assert.equal(typeof lateTake,'function');k.a.broadcastObsStop(started.ticket);assert.throws(()=>lateTake());release();safe(await revealing);
});
test('retiring source requires actual close evidence, sticky delayed failure blocks new start',async()=>{
 for(const error of [false,true]){
   const f=fixture({holdClose:true}),ready=await f.a.broadcastObsBegin(selected);
   const stopped=f.a.broadcastObsStop(ready.ticket);assert.equal(stopped.state,'cleanup-blocked');assert.equal(stopped.cleanupPending,true);assert.equal(f.server().listening,false);assert.equal(f.timers.size,0);
   await assert.rejects(f.a.broadcastObsBegin(selected));
   f.close(error?Error('synthetic secret error'):undefined);
   const after=f.a.broadcastObsStatus();safe(after);assert.equal(after.state,error?'cleanup-blocked':'stopped');assert.equal(after.cleanupFailed,error);
   if(error)await assert.rejects(f.a.broadcastObsBegin(selected));
 }
});

test('native URL accessor expires synchronously on callback return, even inside queued microtask or async continuation',async()=>{
 for(const deferred of ['microtask','async']){
   let got=false,refused=false,done;
   const f=fixture({reveal:take=>{
     const attempt=()=>{try{take();got=true;}catch{refused=true;}};
     if(deferred==='microtask'){done=new Promise(resolve=>queueMicrotask(()=>{attempt();resolve();}));return;}
     return Promise.resolve().then(attempt);
   }});
   const ready=await f.a.broadcastObsBegin(selected);const view=await f.a.broadcastObsReveal(ready.ticket);
   await done;safe(view);assert.equal(got,false);assert.equal(refused,true);assert.equal(view.state,'listening');f.manager.clear();
 }
 const f=fixture({reveal:take=>{assert.match(take(),/^http:\/\/127\.0\.0\.1:/);assert.throws(()=>take());}});
 const ready=await f.a.broadcastObsBegin(selected);safe(await f.a.broadcastObsReveal(ready.ticket));f.manager.clear();
});

test('cleanup observation across stale scope is pure and does not close actual source or mutate manager',async()=>{
 const f=fixture(),ready=await f.a.broadcastObsBegin(selected);
 assert.equal(ready.state,'listening');assert.equal(f.server().listening,true);
 f.change();assert.deepEqual(f.manager.observeCleanup(),{active:true,pending:false,failed:false});
 assert.equal(f.overlay().observe().state,'listening');assert.equal(f.server().listening,true);
 assert.equal(f.a.broadcastObsStatus().state,'idle');assert.equal(f.server().listening,false);
 assert.deepEqual(f.manager.observeCleanup(),{active:false,pending:false,failed:false});
});
