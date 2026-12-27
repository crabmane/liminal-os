import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from './broadcast-youtube-wire-fixture.mjs';

test('actual manager retains retiring coordinator after listenerOpen becomes false, until close callback success or error',async t=>{
 for(const error of [false,true]){
   const f=Y.fixture(t,{holdClose:true});
   const ready=await f.a.broadcastYouTubeBegin(Y.selected);
   assert.equal(ready.state,'awaiting-browser');
   const stopped=f.a.broadcastYouTubeStop(ready.ticket);
   assert.equal(f.server().listening,false);assert.equal(f.closePending(),true);
   assert.equal(stopped.state,'cleanup-blocked');assert.equal(stopped.reason,null);
   assert.equal(f.manager.coexistenceBlocked(),true);
   assert.equal(f.a.broadcastYouTubeStatus().state,'cleanup-blocked');
   await assert.rejects(f.a.broadcastYouTubeBegin(Y.selected));
   f.releaseClose(error?Error('synthetic late close error'):undefined);
   assert.equal(f.manager.coexistenceBlocked(),error);
   assert.equal(f.a.broadcastYouTubeStatus().state,error?'cleanup-blocked':'stopped');
   assert.equal(f.a.broadcastYouTubeStatus().reason,error?'cleanup-failed':null);
   assert.equal(f.tokenCalls.length,0);assert.equal(f.opens(),0);
 }
});
test('stop-before-bind retains retiring coordinator until late bind and actual close callback; no new session or exchange',async t=>{
 const f=Y.fixture(t,{holdBind:true,holdClose:true}),begin=f.a.broadcastYouTubeBegin(Y.selected);
 await Y.tick();const ticket=f.a.broadcastYouTubeStatus().ticket;
 assert.equal(f.a.broadcastYouTubeStop(ticket).state,'cleanup-blocked');
 await begin;
 assert.equal(f.manager.coexistenceBlocked(),true);assert.equal(f.closePending(),false);
 f.bind();assert.equal(f.server().listening,false);assert.equal(f.closePending(),true);
 assert.equal(f.manager.coexistenceBlocked(),true);f.releaseClose();
 assert.equal(f.manager.coexistenceBlocked(),false);assert.equal(f.a.broadcastYouTubeStatus().state,'stopped');
 assert.equal(f.tokenCalls.length,0);
});
test('unresolved close deadline becomes sticky, even if a late success subsequently arrives',async t=>{
 const f=Y.fixture(t,{holdClose:true}),ready=await f.a.broadcastYouTubeBegin(Y.selected);
 assert.equal(f.a.broadcastYouTubeStop(ready.ticket).state,'cleanup-blocked');
 const pending=[...f.timers].filter(([,x])=>x.ms===5000);
 assert.equal(pending.length,1);pending[0][1].fn();
 assert.equal(f.manager.coexistenceBlocked(),true);assert.equal(f.a.broadcastYouTubeStatus().reason,'cleanup-failed');
 f.releaseClose();
 assert.equal(f.manager.coexistenceBlocked(),true);assert.equal(f.a.broadcastYouTubeStatus().reason,'cleanup-failed');
});
