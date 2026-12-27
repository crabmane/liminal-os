import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import sessionMod from '../src/desktop/home-assistant-session.js';
import guardMod from '../src/desktop/broadcast-consent-guard.js';
import shutdownMod from '../src/desktop/broadcast-shutdown.js';
import core from '../src/core/home-assistant-reachability.js';
const {createHomeAssistantSession,createHomeAssistantNativeConsent}=sessionMod;
const {createBroadcastConsentGuard}=guardMod;
const delay=()=>new Promise(r=>setImmediate(r));
function fixture(){
  let scope={organizationId:'org',worldId:'world-one',owner:{},instance:{}},paused=false,approve=false,hold=null,calls=0,reading=null,code=401,blocked=false;
  const dialogs=[],guard=createBroadcastConsentGuard({scope:()=>scope,blocked:()=>blocked});
  const dialog={showMessageBox(owner,opts){assert.equal(owner,scope.owner);dialogs.push(opts);return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:approve?1:0});}};
  const prepare=(i,o)=>core.prepareHomeAssistantReachability(i,{...o,requestImpl:(opts,cb)=>{
    calls++;assert.equal(opts.hostname,core.HOST);assert.equal(opts.port,core.PORT);assert.equal(opts.path,core.PATH);assert.equal(opts.method,'GET');
    assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.agent,false);
    const req=new EventEmitter(),res=new EventEmitter(),raw=Buffer.from(code===200?'{"message":"API running."}':'private body text');
    let reqClosed=false,resClosed=false;
    req.destroy=()=>{if(!reqClosed){reqClosed=true;queueMicrotask(()=>req.emit('close'));}};
    res.destroy=()=>{if(!resClosed){resClosed=true;queueMicrotask(()=>res.emit('close'));}};
    req.end=()=>queueMicrotask(async()=>{
      Object.assign(res,{statusCode:code,httpVersion:'1.1',rawHeaders:['Content-Type',code===200?'application/json':'text/plain','Content-Length',String(raw.length)],complete:true,rawTrailers:[]});
      if(reading)await new Promise(r=>reading.resolve=r);
      cb(res);if(!resClosed){res.emit('data',raw);res.emit('end');}
    });return req;
  }});
  const session=createHomeAssistantSession({scope:()=>scope,canProceed:()=>!paused&&guard.canProceed('advisory'),confirm:createHomeAssistantNativeConsent({guard,dialog}),prepare,now:()=>new Date('2026-12-25T07:00:00Z').toISOString()});
  return {session,api:session.actions,dialogs,calls:()=>calls,guard,approve:x=>approve=x,hold:()=>hold={},release:()=>hold=null,
    pause:x=>{paused=x;if(x)session.clear();},move:()=>{session.clear();scope={...scope,instance:{},worldId:'world-two'};},scope:()=>scope,organization:()=>{scope={...scope,organizationId:'other-org'};},
    code:x=>code=x,reading:()=>reading={},block:x=>blocked=x};
}
test('native Cancel-default approval, exact receipt, shared dialog lane and separate fixed read',async()=>{
  const f=fixture(),t=randomUUID();
  assert.deepEqual(await f.api.homeAssistantReview({ticket:t}),{status:'cancelled',ticket:t});assert.equal(f.calls(),0);
  f.approve(true);let ticket=randomUUID(),v=await f.api.homeAssistantReview({ticket});
  assert.equal(v.status,'approved-awaiting-dispatch');assert.equal(f.calls(),0);
  assert.match(f.dialogs.at(-1).detail,/failed login.*IP ban/);assert.match(f.dialogs.at(-1).detail,/127\.0\.0\.1:8123\/api\//);
  assert.equal(f.dialogs.at(-1).cancelId,0);assert.equal(f.dialogs.at(-1).defaultId,0);
  await assert.rejects(f.api.homeAssistantDispatch({ticket,receipt:randomUUID()}));
  assert.deepEqual(await f.api.homeAssistantDispatch({ticket,receipt:v.receipt}),{status:'observed',ticket,measuredAt:'2026-12-25T07:00:00.000Z',httpStatus:401,observation:'http-authentication-required',authenticated:false,identityVerified:false});
  await delay();assert.equal(f.calls(),1);await assert.rejects(f.api.homeAssistantDispatch({ticket,receipt:v.receipt}));
  const hold=f.hold();ticket=randomUUID();const pending=f.api.homeAssistantReview({ticket});await delay();
  await assert.rejects(f.guard.dialog('advisory',()=>assert.fail('dialog overlap')));
  await assert.rejects(f.api.homeAssistantReview({ticket:randomUUID()}));
  f.api.homeAssistantCancel({ticket});hold.resolve({response:1});assert.equal((await pending).status,'cancelled');f.release();assert.equal(f.calls(),1);
});
test('world move, pause or blocked authority irrevocably refuses receipt; clear closes active request, no late projection',async()=>{
  const f=fixture();f.approve(true);
  let ticket=randomUUID(),v=await f.api.homeAssistantReview({ticket});f.move();
  await assert.rejects(f.api.homeAssistantDispatch({ticket,receipt:v.receipt}));assert.equal(f.calls(),0);
  ticket=randomUUID();v=await f.api.homeAssistantReview({ticket});f.block(true);
  assert.equal((await f.api.homeAssistantDispatch({ticket,receipt:v.receipt})).status,'unavailable');assert.equal(f.calls(),0);f.block(false);
  ticket=randomUUID();v=await f.api.homeAssistantReview({ticket});const hold=f.reading(),pending=f.api.homeAssistantDispatch({ticket,receipt:v.receipt});
  for(let i=0;i<10&&!hold.resolve;i++)await delay();assert.ok(hold.resolve);
  assert.equal(f.session.observeCleanup().active,true);
  assert.equal(f.api.homeAssistantCancel({ticket:randomUUID()}).status,'not-active');
  f.pause(true);assert.equal((await pending).status,'unavailable');hold.resolve();await delay();
  assert.equal(f.session.observeCleanup().active,false);assert.equal(f.calls(),1);
  await assert.rejects(f.api.homeAssistantReview({ticket:randomUUID()}));
});
test('organization change fails closed without relying on cancel IPC and normal shutdown observes local transport',async()=>{
  const f=fixture();f.approve(true);
  let ticket=randomUUID(),v=await f.api.homeAssistantReview({ticket});
  f.organization();assert.equal((await f.api.homeAssistantDispatch({ticket,receipt:v.receipt})).status,'unavailable');assert.equal(f.calls(),0);
  ticket=randomUUID();v=await f.api.homeAssistantReview({ticket});const hold=f.reading(),pending=f.api.homeAssistantDispatch({ticket,receipt:v.receipt});
  for(let i=0;i<10&&!hold.resolve;i++)await delay();assert.ok(hold.resolve);
  let prevented=0,quit=0,warning=0;
  const {createBroadcastShutdown,observeBroadcastCleanup}=shutdownMod;
  const shutdown=createBroadcastShutdown({clear:()=>f.session.clear(),observe:()=>observeBroadcastCleanup(f.session),warn:async()=>{warning++;return false;},quit:()=>{quit++;},sleep:delay});
  assert.equal(shutdown.beforeQuit({preventDefault:()=>prevented++}),false);
  assert.equal(prevented,1);assert.equal(shutdown.canBegin(),false);
  assert.equal((await pending).status,'unavailable');hold.resolve();
  for(let i=0;i<10&&!quit;i++)await delay();
  assert.equal(quit,1);assert.equal(warning,0);assert.deepEqual(observeBroadcastCleanup(f.session),{active:false,pending:false,failed:false});
});
test('native projection rejects injected fields, false authentication, mismatched status and bad time',async()=>{
  const s={organizationId:'org',worldId:'world',owner:{},instance:{}};
  const good={version:'liminal-home-assistant-reachability/1',status:'documented-api-signature',httpStatus:200,authenticated:false,identityVerified:false};
  for(const bad of [{...good,raw:'secret'},{...good,authenticated:true},{...good,identityVerified:true},{...good,httpStatus:401}]){
    const x=createHomeAssistantSession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,prepare:()=>({review:{},fingerprint:'internal',run:async()=>bad})});
    const ticket=randomUUID(),v=await x.actions.homeAssistantReview({ticket});assert.equal((await x.actions.homeAssistantDispatch({ticket,receipt:v.receipt})).status,'unavailable');
  }
  const x=createHomeAssistantSession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,now:()=> 'invalid',prepare:()=>({review:{},fingerprint:'internal',run:async()=>good})});
  const ticket=randomUUID(),v=await x.actions.homeAssistantReview({ticket});assert.equal((await x.actions.homeAssistantDispatch({ticket,receipt:v.receipt})).status,'unavailable');
});
test('native receipt and dialog expire absolutely, including scope callback that consumes final millisecond',async()=>{
  const require=createRequire(import.meta.url),entry=require.resolve('../src/desktop/home-assistant-session.js'),cached=require.cache[entry],real=process.hrtime.bigint;
  let clock=0n,Fresh;
  try{process.hrtime.bigint=()=>clock;delete require.cache[entry];Fresh=require(entry).createHomeAssistantSession;}
  finally{process.hrtime.bigint=real;require.cache[entry]=cached;}
  const s={organizationId:'org',worldId:'world',owner:{},instance:{}};
  let calls=0,advance=false,late=false;
  const x=Fresh({scope:()=>{if(advance){clock+=1000000n;advance=false;}return s;},canProceed:()=>true,
    confirm:async()=>{if(late)clock+=30000000000n;return true;},prepare:()=>({review:{},fingerprint:'internal',run:async()=>{calls++;return null;}})});
  let ticket=randomUUID();late=true;
  assert.equal((await x.actions.homeAssistantReview({ticket})).status,'cancelled');assert.equal(calls,0);
  late=false;ticket=randomUUID();let v=await x.actions.homeAssistantReview({ticket});
  assert.equal(v.status,'approved-awaiting-dispatch');
  clock+=14999000000n;advance=true;
  assert.equal((await x.actions.homeAssistantDispatch({ticket,receipt:v.receipt})).status,'unavailable');assert.equal(calls,0);
  await assert.rejects(x.actions.homeAssistantDispatch({ticket,receipt:v.receipt}));
});
test('actual Station Server Room, both older tools retained, no auto request, late native approval, detached callback, Stop All and renderer validation',async t=>{
  keepGlobals(t,'window','document');const f=fixture();
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let cancelLost=false,stopLost=false,spoof=false,paused=false,update;
  const measured={measuredAt:'2026-12-25T07:00:00.000Z',system:{platform:'linux',arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
  const call=async(name,...args)=>{
    if(name==='summary')return {worldId:f.scope().worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
    if(name==='serverRoom')return measured;
    if(name==='serverRoomStorage')return {status:'measured',measuredAt:measured.measuredAt,totalBytes:'1000',freeBytes:'500',availableBytes:'400'};
    if(name==='pause'){if(stopLost)throw Error('Stop IPC lost');paused=args[0];f.pause(paused);return null;}
    if(name==='displayGet')return {prefs:{},gpu:{}};
    if(name==='homeAssistantCancel'&&cancelLost)return new Promise(()=>{});
    if(name==='homeAssistantDispatch'&&spoof){const real=await f.api[name](...args);return {...real,authenticated:true};}
    if(f.api[name])return f.api[name](...args);throw Error('Unavailable');
  };
  window.mall={call,scopedCall:async(w,...args)=>{if(w!==f.scope().worldId)throw Error('Foreign scope');return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?home-assistant-server-room');
  const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
  const until=async fn=>{for(let i=0;i<400;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Review local Home Assistant check'));};
  const review=()=>btn('Review local Home Assistant check'),dispatch=()=>btn('Check approved local Home Assistant address');
  await open();assert(btn('Review local Docker read'));assert(btn('Review scoped local resource MCP connection'));assert(btn('Measure profile storage'));assert.equal(f.calls(),0);
  review().click();await until(()=>panel.textContent.includes('Home Assistant review cancelled'));assert.equal(f.calls(),0);
  f.approve(true);review().click();await until(()=>!dispatch().disabled);assert.equal(f.calls(),0);
  dispatch().click();await until(()=>panel.textContent.includes('HTTP 401'));assert.equal(f.calls(),1);assert.match(panel.textContent,/Service identity unverified. Not authenticated/);
  assert.doesNotMatch(panel.textContent,/private body/);
  // Native review returns late after ordinary navigation, both cancellation IPCs lost.
  const late=f.hold();review().click();await until(()=>late.resolve);
  const stale=dispatch();cancelLost=true;document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
  late.resolve({response:1});f.release();await delay();stale.click();assert.equal(f.calls(),1);
  await open();assert.equal(f.calls(),1);assert(dispatch().disabled);cancelLost=false;
  // Fresh approval discards unused stale receipt; 200 is distinct and still unverified.
  f.code(200);review().click();await until(()=>!dispatch().disabled);dispatch().click();await until(()=>panel.textContent.includes('HTTP 200'));assert.equal(f.calls(),2);
  // Separate renderer projection refuses false authentication from an otherwise valid reply.
  spoof=true;review().click();await until(()=>!dispatch().disabled);dispatch().click();await until(()=>panel.textContent.includes('No service state inferred'));assert.equal(f.calls(),3);spoof=false;
  // Stop All invalidates mounted state before the pause IPC, even if that IPC
  // and cancellation IPC are both lost while native consent is underway.
  const stopHold=f.hold();review().click();await until(()=>stopHold.resolve);const stopped=dispatch();
  cancelLost=true;stopLost=true;document.getElementById('stop').click();await delay();stopHold.resolve({response:1});f.release();await delay();stopped.click();
  assert.equal(f.calls(),3);stopLost=false;cancelLost=false;
  await open();assert(dispatch().disabled);assert.equal(f.calls(),3);
  // Real Stop All round trip leaves the new control unavailable while paused.
  const stopAgain=f.hold();review().click();await until(()=>stopAgain.resolve);document.getElementById('stop').click();await until(()=>paused);
  stopAgain.resolve({response:1});f.release();await delay();assert.equal(f.calls(),3);
  await until(()=>review()?.disabled&&panel.textContent.includes('Dispatch stopped. No Home Assistant request sent.'));
});
