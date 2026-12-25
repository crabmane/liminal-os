'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{createHash}=require('node:crypto');
const {createObsOverlay,VERSION}=require('../src/core/obs-overlay');
const makeScope=()=>({organizationId:'private-org',worldId:'private-world',instance:{},owner:{}});
const select={approved:true,providers:['twitch','youtube']};
const fixture=({holdBind=false,holdClose=false}={})=>{
 let area=makeScope(),server,calls=0,closeCb,bind;
 const overlay=createObsOverlay({enabled:true},{scope:()=>area,createServer:(opts,handler)=>{
   calls++;server=new EventEmitter();server.listening=false;server.address=()=>({address:'127.0.0.1',family:'IPv4',port:49152});
   server.listen=opts=>{assert.equal(opts.host,'127.0.0.1');assert.equal(opts.port,0);bind=()=>{server.listening=true;server.emit('listening');};if(!holdBind)queueMicrotask(bind);};
   server.close=fn=>{server.listening=false;if(holdClose)closeCb=fn;else fn();};return server;
 }});
 return {overlay,calls:()=>calls,server:()=>server,bind:()=>bind(),close:err=>closeCb(err),change:()=>{area=makeScope();}};
};
test('disabled, unapproved, invalid selections and foreign scope cannot activate or expose a URL',async()=>{
 const off=createObsOverlay();await assert.rejects(off.start(select));assert.equal(off.status().state,'disabled');
 for(const bad of [{approved:false,providers:['twitch']},{approved:true,providers:[]},{approved:true,providers:['youtube','youtube']},{approved:true,providers:['secret']},{approved:true,providers:['twitch'],title:'private'}]){
   const f=fixture();await assert.rejects(f.overlay.start(bad));assert.equal(f.calls(),0);
 }
 const f=fixture({holdBind:true}),pending=f.overlay.start(select);f.change();f.bind();await assert.rejects(pending);assert.equal(f.overlay.status().state,'stopped');assert.equal(f.overlay.status().closeConfirmed,true);
});
test('stop before bind and delayed native close confirmation are not guessed from listening=false',async()=>{
 const f=fixture({holdBind:true,holdClose:true}),pending=f.overlay.start(select);
 const stopping=f.overlay.stop();assert.equal(stopping.state,'stopped');assert.equal(stopping.bindingPending,true);assert.equal(stopping.cleanupPending,true);await assert.rejects(pending);
 f.bind();assert.equal(f.overlay.status().listenerOpen,false);assert.equal(f.overlay.status().cleanupPending,true);
 f.close();assert.equal(f.overlay.status().cleanupPending,false);assert.equal(f.overlay.status().cleanupFailed,false);
 const g=fixture({holdClose:true}),start=await g.overlay.start(select);assert.match(start.url,/^http:\/\/127\.0\.0\.1:49152\/overlay\/[A-Za-z0-9_-]{43}$/);
 assert.equal(g.overlay.stop().cleanupPending,true);g.close(Error('synthetic late close failure'));
 assert.equal(g.overlay.status().cleanupFailed,true);assert.equal(g.overlay.status().cleanupPending,true);
 assert.doesNotMatch(JSON.stringify(g.overlay.status()),/overlay\/|private/);
});
test('exact enum projection is scoped and no arbitrary data or accessors are accepted',async()=>{
 const f=fixture();await f.overlay.start(select);
 const good={version:VERSION,providers:{twitch:'live',youtube:'unknown'}};
 assert.equal(f.overlay.update(good).state,'listening');
 for(const bad of [{...good,title:'no'},{...good,version:'v0'},{...good,providers:{...good.providers,kick:'live'}},{...good,providers:{twitch:'secret',youtube:'unknown'}},{...good,providers:{twitch:'live'}},{version:VERSION,providers:{get twitch(){assert.fail('getter called');},youtube:'unknown'}}])assert.throws(()=>f.overlay.update(bad));
 f.change();assert.throws(()=>f.overlay.update(good));assert.equal(f.overlay.status().state,'stopped');
});
test('unconfirmed cleanup deadline is sticky even if native closure arrives later',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=fixture({holdClose:true});await f.overlay.start(select);assert.equal(f.overlay.stop().cleanupPending,true);
 t.mock.timers.tick(5000);assert.equal(f.overlay.status().cleanupFailed,true);
 f.close();assert.equal(f.overlay.status().cleanupPending,false);assert.equal(f.overlay.status().cleanupFailed,true);
 const g=fixture({holdBind:true,holdClose:true}),pending=g.overlay.start(select);g.overlay.stop();await assert.rejects(pending);
 t.mock.timers.tick(5000);assert.equal(g.overlay.status().bindingPending,true);assert.equal(g.overlay.status().cleanupFailed,true);
 g.bind();g.close();assert.equal(g.overlay.status().cleanupPending,false);assert.equal(g.overlay.status().cleanupFailed,true);
});
