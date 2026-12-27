import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import sessionMod from '../src/desktop/docker-inventory-session.js';
import guardMod from '../src/desktop/broadcast-consent-guard.js';
import core from '../src/core/docker-inventory.js';
const {createDockerInventorySession,createDockerNativeConsent}=sessionMod;
const {createBroadcastConsentGuard}=guardMod;
const states=Object.fromEntries(core.STATES.map(k=>[k,k==='running'?1:0]));
const delay=()=>new Promise(r=>setImmediate(r));
function fixture(){
 let scope={organizationId:'org',worldId:'world-one',owner:{},instance:{}},paused=false,approve=false,hold=null,reads=0,calls=0,malformed=false,reading=null;
 const dialogs=[],guard=createBroadcastConsentGuard({scope:()=>scope,blocked:()=>false});
 const dialog={showMessageBox(owner,opts){assert.equal(owner,scope.owner);dialogs.push(opts);return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:approve?1:0});}};
 const stat=type=>({dev:1,ino:2,isSymbolicLink:()=>false,isDirectory:()=>type==='directory',isSocket:()=>type==='socket'});
 const prepare=(i,o)=>core.prepareDockerInventory(i,{...o,platform:'linux',lstat:p=>{reads++;return stat(p==='/run'?'directory':'socket');},realpath:p=>p==='/var/run'?'/run':'/run/docker.sock',request:(opts,cb)=>{
  calls++;assert.equal(opts.socketPath,core.SOCKET);assert.equal(opts.method,'GET');assert.equal(opts.path,core.PATH);
  const req=new EventEmitter();req.destroy=()=>{};req.end=()=>queueMicrotask(()=>{
   const r=new EventEmitter(),raw=Buffer.from(JSON.stringify([{Id:'a'.repeat(64),State:malformed?'invalid':'running',Names:['private-container'],Mounts:[{Source:'/private/path'}],Labels:{secret:'private-value'}}]));
   r.destroy=()=>{};Object.assign(r,{statusCode:200,httpVersion:'1.1',rawHeaders:['Content-Type','application/json'],complete:true,rawTrailers:[],
    [Symbol.asyncIterator](){let done=false;return{next:async()=>{if(done)return{done:true};done=true;if(reading)await new Promise(resolve=>reading.resolve=resolve);return{done:false,value:raw};}};}});
   cb(r);
  });return req;
 }});
 const session=createDockerInventorySession({scope:()=>scope,canProceed:()=>!paused,confirm:createDockerNativeConsent({guard,dialog}),prepare,platform:'linux',now:()=>new Date('2026-12-25T07:00:00Z').toISOString()});
 return {session,api:session.actions,dialogs,reads:()=>reads,calls:()=>calls,approve:x=>approve=x,hold:()=>hold={},release:()=>hold=null,pause:x=>{paused=x;if(x)session.clear();},move:()=>{session.clear();scope={...scope,instance:{},worldId:'world-two'};},scope:()=>scope,malformed:x=>malformed=x,reading:()=>reading={}};
}
test('native review and separate one-use dispatch, current exact scope stop, malformed and late native yes',async()=>{
 const f=fixture();let ticket=randomUUID();
 assert.deepEqual(await f.api.dockerInventoryReview({ticket}),{status:'cancelled',ticket});assert.equal(f.reads(),0);
 f.approve(true);ticket=randomUUID();let review=await f.api.dockerInventoryReview({ticket});assert.equal(review.status,'approved-awaiting-dispatch');assert.equal(f.reads(),0);assert.equal(f.calls(),0);
 assert.deepEqual(await f.api.dockerInventoryDispatch({ticket,receipt:review.receipt}),{status:'measured',ticket,measuredAt:'2026-12-25T07:00:00.000Z',total:1,states});
 await assert.rejects(f.api.dockerInventoryDispatch({ticket,receipt:review.receipt}));
 assert.equal(f.calls(),1);const readCount=f.reads();
 ticket=randomUUID();review=await f.api.dockerInventoryReview({ticket});f.move();await assert.rejects(f.api.dockerInventoryDispatch({ticket,receipt:review.receipt}));assert.equal(f.reads(),readCount);
 ticket=randomUUID();const h=f.hold(),pending=f.api.dockerInventoryReview({ticket});await delay();assert.ok(h.resolve);f.api.dockerInventoryCancel({ticket});h.resolve({response:1});assert.equal((await pending).status,'cancelled');f.release();assert.equal(f.calls(),1);
 ticket=randomUUID();review=await f.api.dockerInventoryReview({ticket});f.malformed(true);assert.equal((await f.api.dockerInventoryDispatch({ticket,receipt:review.receipt})).status,'unavailable');
 assert.equal(f.dialogs.every(d=>d.defaultId===0&&d.cancelId===0),true);assert.match(f.dialogs[0].detail,/privileged.*separate action/s);
});
test('Stop All during real synthetic read aborts, no late result; foreign ticket cannot cancel owner review',async()=>{
 const f=fixture();f.approve(true);const ticket=randomUUID(),approved=await f.api.dockerInventoryReview({ticket});
 assert.equal(f.api.dockerInventoryCancel({ticket:randomUUID()}).status,'not-active');
 const hold=f.reading();const pending=f.api.dockerInventoryDispatch({ticket,receipt:approved.receipt});
 for(let i=0;i<10&&!hold.resolve;i++)await delay();assert.ok(hold.resolve);f.pause(true);
 assert.equal((await pending).status,'unavailable');hold.resolve();await delay();assert.equal(f.calls(),1);
});
test('actual Station Server Room DOM with production session/core and synthetic native approvals; lost cancellation cannot dispatch',async t=>{
 keepGlobals(t,'window','document');const f=fixture();
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let cancelLost=false,spoofCounts=false,platform='linux',paused=false,update;
 const measured={measuredAt:'2026-12-25T07:00:00.000Z',system:{platform,arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
 const call=async(name,...args)=>{
  if(name==='summary')return {worldId:f.scope().worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
  if(name==='serverRoom')return {...measured,system:{...measured.system,platform}};
  if(name==='serverRoomStorage')return {status:'measured',measuredAt:measured.measuredAt,totalBytes:'1000',freeBytes:'500',availableBytes:'400'};
  if(name==='pause'){paused=args[0];f.pause(paused);return null;}
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(name==='dockerInventoryCancel'&&cancelLost)return new Promise(()=>{});
  if(name==='dockerInventoryDispatch'&&spoofCounts){const real=await f.api[name](...args);return {...real,total:9};}
  if(f.api[name])return f.api[name](...args);
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:async(w,...args)=>{if(w!==f.scope().worldId)throw Error('Foreign scope');return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?docker-server-room');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const until=async fn=>{for(let i=0;i<400;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Review local Docker read'));};
 await open();assert.match(panel.textContent,/8 CPU threads/);assert.match(panel.textContent,/2048 of 4096 MB/);assert.equal(f.reads(),0);
 btn('Measure profile storage').click();await until(()=>panel.textContent.includes('Filesystem capacity:'));assert.equal(f.reads(),0);
 btn('Review local Docker read').click();await until(()=>panel.textContent.includes('Docker review cancelled'));assert.equal(f.calls(),0);
 f.approve(true);btn('Review local Docker read').click();await until(()=>panel.textContent.includes('Approved. Choose Measure'));assert.equal(f.reads(),0);
 btn('Measure approved Docker snapshot').click();await until(()=>panel.textContent.includes('Total containers: 1'));assert.equal(f.calls(),1);assert.match(panel.textContent,/running: 1/);assert.doesNotMatch(panel.textContent,/private-container|private-value|private\/path/);
 // A new review clears the old measured snapshot immediately.
 const wait=f.hold();btn('Review local Docker read').click();await until(()=>wait.resolve);assert.doesNotMatch(panel.textContent,/Total containers:/);
 cancelLost=true;document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
 wait.resolve({response:1});f.release();await delay();assert.equal(f.calls(),1);
 // Fresh explicit native review can discard the unused detached receipt.
 cancelLost=false;await open();assert.doesNotMatch(panel.textContent,/Total containers:/);assert.equal(f.calls(),1);
 f.malformed(true);btn('Review local Docker read').click();await until(()=>panel.textContent.includes('Approved. Choose Measure'));btn('Measure approved Docker snapshot').click();await until(()=>panel.textContent.includes('No counts inferred'));assert.doesNotMatch(panel.textContent,/Total containers:/);
 // Renderer independently refuses malformed aggregate sums even if native fixture completed.
 f.malformed(false);spoofCounts=true;btn('Review local Docker read').click();await until(()=>panel.textContent.includes('Approved. Choose Measure'));btn('Measure approved Docker snapshot').click();await until(()=>panel.textContent.includes('No counts inferred'));assert.doesNotMatch(panel.textContent,/Total containers:/);spoofCounts=false;
 // Stop All while native review is pending cannot authorize a late response.
 const stopHold=f.hold();btn('Review local Docker read').click();await until(()=>stopHold.resolve);document.getElementById('stop').click();await until(()=>paused);stopHold.resolve({response:1});f.release();await delay();assert.equal(f.calls(),3);
 await until(()=>btn('Review local Docker read')?.disabled&&panel.textContent.includes('Dispatch stopped. No Docker access requested.'));document.getElementById('stop').click();await until(()=>!paused&&btn('Review local Docker read')&&!btn('Review local Docker read').disabled);
 // Platform unavailable never starts native review.
 platform='win32';btn('Measure again').click();await until(()=>panel.textContent.includes('Unavailable on this platform'));assert(btn('Review local Docker read').disabled);
 assert.equal(f.calls(),3);
});
test('native projection rejects malformed counts, fields and timestamps even after a trusted synthetic read',async()=>{
 for(const bad of [{version:'liminal-docker-inventory/1',total:2,states},{version:'liminal-docker-inventory/1',total:1,states,raw:'secret'},
   {version:'liminal-docker-inventory/1',total:1,states:{...states,running:'1'}}]){
  const s={organizationId:'org',worldId:'world',instance:{},owner:{}};
  const x=createDockerInventorySession({scope:()=>s,canProceed:()=>true,platform:'linux',confirm:async()=>true,prepare:()=>({review:{},fingerprint:'internal',run:async()=>bad})});
  const ticket=randomUUID(),v=await x.actions.dockerInventoryReview({ticket});assert.equal((await x.actions.dockerInventoryDispatch({ticket,receipt:v.receipt})).status,'unavailable');
 }
 const s={organizationId:'org',worldId:'world',instance:{},owner:{}};
 const x=createDockerInventorySession({scope:()=>s,canProceed:()=>true,platform:'linux',confirm:async()=>true,now:()=> 'not a date',prepare:()=>({review:{},fingerprint:'internal',run:async()=>({version:'liminal-docker-inventory/1',total:1,states})})});
 const ticket=randomUUID(),v=await x.actions.dockerInventoryReview({ticket});assert.equal((await x.actions.dockerInventoryDispatch({ticket,receipt:v.receipt})).status,'unavailable');
});
test('native approved receipt residual is one fixed same-scope read, not privileged DOM attestation',async()=>{
 const f=fixture(),ticket=randomUUID();
 // Native manager cannot see DOM mount state. An unapproved forged
 // dispatch fails, genuine native approval alone still does no preflight.
 await assert.rejects(f.api.dockerInventoryDispatch({ticket,receipt:randomUUID()}));assert.equal(f.reads(),0);
 f.approve(true);const r=await f.api.dockerInventoryReview({ticket});
 assert.equal(r.status,'approved-awaiting-dispatch');assert.equal(f.reads(),0);assert.equal(f.calls(),0);
 const detail=f.dialogs.at(-1).detail;
 assert.ok(detail.includes('/var/run/docker.sock'));assert.ok(detail.includes('GET /containers/json?all=1'));
 assert.match(detail,/3-second cap/);assert.match(detail,/aggregate counts.*commands/);
 // Manual same-world use of an already-approved exact receipt may execute
 // precisely the one approved operation, even without a DOM callback.
 const measured=await f.api.dockerInventoryDispatch({ticket,receipt:r.receipt});
 assert.deepEqual(measured,{status:'measured',ticket,measuredAt:'2026-12-25T07:00:00.000Z',total:1,states});
 await assert.rejects(f.api.dockerInventoryDispatch({ticket,receipt:r.receipt}));assert.equal(f.calls(),1);
});
