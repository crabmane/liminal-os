import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import * as T from './broadcast-twitch-wire-fixture.mjs';
import * as Y from './broadcast-youtube-wire-fixture.mjs';
const require=createRequire(import.meta.url);
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createBroadcastSession}=require('../src/desktop/broadcast-session');
const scope=()=>({organizationId:'fixture-org',worldId:'world-one',instance:{},owner:{}});
const tick=()=>new Promise(r=>setImmediate(r));
test('actual privileged guard rejects concurrent dialog, changed scope, blocked cleanup and thrown observations',async()=>{
  let current=scope(),blocked=false,release;
  const guard=createBroadcastConsentGuard({scope:()=>current,blocked:()=>{if(blocked==='throw')throw Error('private');return blocked;}});
  const pending=guard.dialog('twitch',()=>new Promise(r=>{release=r;}));
  await assert.rejects(guard.dialog('youtube',()=>assert.fail('Concurrent dialog')));
  blocked=true;release({response:1});assert.equal(await pending,null);
  assert.equal(guard.canProceed('youtube'),false);await assert.rejects(guard.open('youtube',()=>assert.fail('Blocked browser')));
  blocked=false;const moved=guard.dialog('youtube',()=>new Promise(r=>{release=r;}));current={...current,instance:{}};release({response:1});assert.equal(await moved,null);
  const opening=guard.open('youtube',()=>new Promise(r=>{release=r;}));blocked=true;release();await assert.rejects(opening);
  blocked='throw';assert.equal(guard.canProceed('twitch'),false);assert.equal(await guard.dialog('twitch',()=>assert.fail('Blocked dialog')),null);
});
test('actual managers and main guard refuse late cleanup failure after Twitch prompt, YouTube picker, before and during Google Open',async t=>{
  let current=scope(),blocked=false,release;
  const guard=createBroadcastConsentGuard({scope:()=>current,blocked:()=>blocked});
  const tw=T.fixture({confirm:()=>guard.dialog('twitch',()=>new Promise(r=>{release=r;})),deps:{canProceed:()=>guard.canProceed('twitch')}});
  t.after(()=>tw.manager.clear());
  const pending=tw.a.broadcastTwitchBegin(T.SELECT);await tick();blocked=true;release(true);
  assert.equal((await pending).state,'cancelled');assert.equal(tw.dc.calls.length,0);
  blocked=false;release=null;
  let yt=Y.fixture(t,{confirmation:()=>guard.dialog('youtube',async()=>true),picker:()=>guard.dialog('youtube',()=>new Promise(r=>{release=r;})),canProceed:()=>guard.canProceed('youtube')});
  const choosing=yt.a.broadcastYouTubeBegin({liveChatId:Y.CHAT});await tick();assert.ok(release);blocked=true;release(yt.file);
  assert.equal((await choosing).state,'cancelled');assert.equal(yt.server(),undefined);assert.equal(yt.tokenCalls.length,0);
  blocked=false;yt=Y.fixture(t,{confirmation:()=>guard.dialog('youtube',async()=>true),canProceed:()=>guard.canProceed('youtube')});
  let ready=await yt.a.broadcastYouTubeBegin({liveChatId:Y.CHAT});assert.equal(ready.state,'awaiting-browser');
  blocked=true;assert.equal((await yt.a.broadcastYouTubeOpen(ready.ticket)).state,'failed');assert.equal(yt.opens(),0);assert.equal(yt.server().listening,false);
  blocked=false;release=null;
  yt=Y.fixture(t,{confirmation:()=>guard.dialog('youtube',async()=>true),canProceed:()=>guard.canProceed('youtube'),openBrowser:()=>guard.open('youtube',()=>new Promise(r=>{release=r;}))});
  ready=await yt.a.broadcastYouTubeBegin({liveChatId:Y.CHAT});const opening=yt.a.broadcastYouTubeOpen(ready.ticket);await tick();assert.ok(release);
  blocked=true;const cb=yt.callback();await tick();assert.notEqual(cb.res.status,200);assert.equal(yt.tokenCalls.length,0);assert.equal(yt.readers(),0);
  release();assert.notEqual((await opening).state,'reading');assert.equal(yt.server().listening,false);
});
test('pure other-provider cleanup observation detects failure without reconciling or stopping unrelated provider',async()=>{
  let s=scope(),cleanupFailed=false,stops=0,grant;
  const manager=createBroadcastSession({scope:()=>s,confirm:async()=>true,
    deviceFactory:(_config,deps)=>{grant=deps.onToken;return {begin:async()=>({status:'awaiting-authorization',verificationUri:T.ACTIVATE,userCode:T.CODE}),
      status:()=>({state:'awaiting-authorization'}),stop(){}};},
    liveFactory:()=>({start:async()=>({state:'receiving'}),status:()=>({state:'receiving',cleanupFailed,queuedEvents:0,trackedSockets:1}),stop(){stops++;return {cleanupFailed};}}),
    now:()=>1000});
  const started=await manager.actions.broadcastTwitchBegin(T.SELECT);assert.equal(started.state,'awaiting-authorization');
  grant({accessToken:T.ACCESS,scope:T.SCOPE,expiresAtMs:100000});await tick();
  assert.equal(manager.coexistenceBlocked(),false);cleanupFailed=true;assert.equal(manager.coexistenceBlocked(),true);assert.equal(stops,0);
  s={...s,instance:{}};assert.equal(manager.coexistenceBlocked(),true);assert.equal(stops,0);
  manager.clear();assert.equal(stops,1);assert.equal(manager.coexistenceBlocked(),true);
});
test('throwing start guard fails closed after approval, without binding or device request',async t=>{
  const tw=T.fixture({deps:{canProceed:()=>{throw Error('private');}}});t.after(()=>tw.manager.clear());
  assert.equal((await tw.a.broadcastTwitchBegin(T.SELECT)).state,'cancelled');assert.equal(tw.dc.calls.length,0);
  const yt=Y.fixture(t,{canProceed:()=>{throw Error('private');}});
  assert.equal((await yt.a.broadcastYouTubeBegin({liveChatId:Y.CHAT})).state,'cancelled');assert.equal(yt.server(),undefined);
});
test('YouTube stale-scope cleanup observation is pure and cleanup failure remains blocked',async t=>{
  const yt=Y.fixture(t,{cleanupFailure:true});
  const ready=await yt.a.broadcastYouTubeBegin({liveChatId:Y.CHAT});assert.equal(ready.state,'awaiting-browser');
  assert.equal(yt.manager.coexistenceBlocked(),false);
  yt.change({instance:{}});assert.equal(yt.manager.coexistenceBlocked(),true);
  assert.equal(yt.server().listening,true,'Observation did not stop stale unrelated listener');
  yt.manager.clear();assert.equal(yt.server().listening,false);assert.equal(yt.manager.coexistenceBlocked(),true);
});
