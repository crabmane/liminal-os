'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createNativePrivateTwitchHandoff}=require('../src/desktop/twitch-private-native');
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
function fixture(){
 let scope={organizationId:'o',worldId:'w',owner:{},instance:{},platform:'twitch',channelId:'123',sessionId:'id:1'},revision='rev1',wall=100000,mono=100000,yes=false,hold=null,blocked=false;
 const rows=[{text:'<script>literal</script>',receivedAtMs:99900,receivedElapsedMs:99900},{text:'A question?',receivedAtMs:99950,receivedElapsedMs:99950}],dialogs=[];
 const guard=createBroadcastConsentGuard({scope:()=>scope,blocked:()=>blocked});
 const dialog={showMessageBox(owner,options){assert.equal(owner,scope.owner);dialogs.push(options);if(hold)return new Promise(r=>hold.resolve=r);return Promise.resolve({response:yes?1:0});}};
 const c=createNativePrivateTwitchHandoff({selection:()=>({scope,revision,rows}),current:()=>({scope,revision}),guard,dialog,now:()=>wall,elapsed:()=>mono});
 return {c,rows,dialogs,approve:()=>yes=true,hold:()=>hold={},move:()=>{scope={...scope,sessionId:'id:2'};},change:()=>{revision='rev2';},expire:()=>{mono+=31000;},block:()=>{blocked=true;}};
}
const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('not reached');};
test('actual native cancel-default review, no local bind before approval, actual fixed private delivery gives status only',async t=>{
 const real=http.createServer;let binds=0;http.createServer=(...args)=>{binds++;return real(...args);};t.after(()=>{http.createServer=real;});
 const f=fixture();assert.deepEqual(await f.c.review(),{status:'cancelled',cleanupFailed:false});
 assert.equal(f.dialogs[0].defaultId,0);assert.equal(f.dialogs[0].cancelId,0);assert.match(f.dialogs[0].detail,/<script>literal<\/script>/);
 assert.doesNotMatch(f.dialogs[0].detail,/private-twitch\/|channelId|id:1/);
 if(process.env.LIMINAL_TEST_LOOPBACK!=='1')return t.skip('actual local receiver opt-in');
 f.approve();const r=await f.c.review();assert.equal(r.status,'approved-awaiting-dispatch');assert.equal(f.c.observe().cleanupPending,false);assert.equal(binds,0);await assert.rejects(f.c.dispatch('wrong'));assert.equal(binds,0);assert.deepEqual(await f.c.dispatch(r.receipt),{status:'delivered',cleanupFailed:false});await assert.rejects(f.c.dispatch(r.receipt));assert.equal(binds,1);assert.deepEqual(f.c.observe(),{busy:false,cleanupPending:false,cleanupFailed:false});
});
test('pending native consent cannot revive on Stop, new revision, world/transport scope, clock expiry or blocked lane',async()=>{
 for(const revoke of [f=>f.c.stop(),f=>f.change(),f=>f.move(),f=>f.expire(),f=>f.block()]){
  const f=fixture(),h=f.hold(),p=f.c.review();await until(()=>h.resolve);assert.equal(f.c.observe().cleanupPending,false);
  await assert.rejects(f.c.review());revoke(f);h.resolve({response:1});
  assert.deepEqual(await p,{status:'cancelled',cleanupFailed:false});assert.equal(f.c.observe().busy,false);
 }
});
test('original exact selected rows copied before native confirmation; invalid data refuses before consent',async t=>{
 if(process.env.LIMINAL_TEST_LOOPBACK!=='1')return t.skip('actual local receiver opt-in');
 const f=fixture(),h=f.hold(),pending=f.c.review();await until(()=>h.resolve);
 f.rows[0].text='MUTATED AFTER REVIEW';h.resolve({response:1});
 const r=await pending;assert.equal(r.status,'approved-awaiting-dispatch');assert.deepEqual(await f.c.dispatch(r.receipt),{status:'delivered',cleanupFailed:false});assert.doesNotMatch(f.dialogs[0].detail,/MUTATED/);
 const g=fixture();g.rows.push({...g.rows[0],userId:'not permitted'});assert.deepEqual(await g.c.review(),{status:'unavailable',cleanupFailed:false});assert.equal(g.dialogs.length,0);
});
test('approved receipt expires on scope change, elapsed expiry or explicit stop without binding',async()=>{
 for(const revoke of [f=>f.change(),f=>f.move(),f=>f.expire(),f=>f.c.stop(),f=>f.block()]){
  const f=fixture();f.approve();const r=await f.c.review();assert.equal(r.status,'approved-awaiting-dispatch');assert.equal(f.c.observe().cleanupPending,false);
  revoke(f);try{const result=await f.c.dispatch(r.receipt);assert.notEqual(result.status,'delivered');}catch{}
  assert.equal(f.c.observe().cleanupPending,false);await assert.rejects(f.c.dispatch(r.receipt));
 }
});
