import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import sessionMod from '../src/desktop/resource-mcp-session.js';
import guardMod from '../src/desktop/broadcast-consent-guard.js';
import shutdownMod from '../src/desktop/broadcast-shutdown.js';
import core from '../src/core/mcp-resource-client.js';
import registryMod from '../src/core/organizations.js';
import harnessMod from '../src/harness/index.js';
import tempMod from './tempdir.js';
const {createResourceMcpSession,createResourceMcpNativeConsent}=sessionMod,{createBroadcastConsentGuard}=guardMod,{createBroadcastShutdown,observeBroadcastCleanup}=shutdownMod,{OrganizationRegistry}=registryMod,{Harness}=harnessMod,{tempDir}=tempMod;
const delay=ms=>new Promise(r=>setTimeout(r,ms??0));
async function until(fn,description='condition'){for(let i=0;i<500;i++){const r=fn();if(r)return r;await delay(5);}assert.fail(description);}
function fixture(){
 const base=path.join(tempDir('resource-mcp-server-room-'),'profile'),registry=new OrganizationRegistry(base);
 const a=registry.create({name:'private alpha'}),b=registry.create({name:'private beta'}),files=[];
 for(const org of [a,b]){
  const dir=path.join(registry.profileFor(org.id),'harness'),h=new Harness(dir);
  try{
   for(const [tokensIn,tokensOut,estimated,provider] of [[org===a?23:51,4,false,'ollama'],[5,6,true,'ollama'],[0,0,false,'scripted'],[9,9,false,'unknown']])
    h.events.append('step.model',{model:'private-model',provider,tokensIn,tokensOut,estimated,seq:1,ms:1,toolCalls:0});
  }finally{h.close();}
  files.push(path.join(dir,'harness.db'));
 }
 registry.select(a.id);
 let scope={base,organizationId:a.id,worldId:'active-child',instance:{},owner:{}},paused=false,yes=false,hold=null,starts=0,closes=0,slow=false,ready=false,moves=0;
 const dialogs=[],guard=createBroadcastConsentGuard({scope:()=>scope,blocked:()=>false});
 const dialog={showMessageBox(owner,opts){assert.equal(owner,scope.owner);dialogs.push(opts);return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:yes?1:0});}};
 // Actual bundled stdio in the normal path. A real isolated child which
 // ignores SIGTERM permits observing the forced-close lease on cancellation.
 const prepare=opts=>core.prepareResourceUsageClient({...opts,spawnImpl:(exe,args,options)=>{
  starts++;assert.equal(exe,process.execPath);assert.equal(args[1],'--organization-resource-usage');assert.deepEqual(args.slice(2),[base,a.id]);assert.equal(options.shell,false);
  const code='process.on("SIGTERM",()=>{});process.stdin.once("data",()=>process.stdout.write("ready"));setInterval(()=>{},1000);';
  const c=slow?spawn(exe,['-e',code],options):spawn(exe,args,options);
  if(slow)c.stdout.once('data',()=>{ready=true;});
  c.once('close',()=>{closes++;});return c;
 }});
 const session=createResourceMcpSession({scope:()=>scope,canProceed:()=>!paused&&registry.selectedId===a.id,confirm:createResourceMcpNativeConsent({guard,dialog}),prepare,now:()=>new Date('2026-12-25T07:00:00Z').toISOString()});
 return {session,api:session.actions,dialogs,files,registry,a,b,scope:()=>scope,starts:()=>starts,closes:()=>closes,ready:()=>ready,
  approve:x=>yes=x,hold:()=>hold={},release:()=>hold=null,slow:x=>{slow=x;ready=false;},pause:x=>{paused=x;if(x)session.clear();},move:()=>{session.clear();scope={...scope,worldId:'other-child-'+(++moves),instance:{}};}};
}
const expected={format:'liminal-organization-resource-usage/1',edition:'electron',scope:'selected-original-world',reported:{steps:1,tokensIn:23,tokensOut:4},estimated:{steps:1,tokensIn:5,tokensOut:6},scriptedSteps:1,unknownSteps:1,omittedModelSteps:0,inspectedSteps:4,olderHistoryOmitted:false,apiCost:null};
test('native explicit fixed selected original-world consent then one-shot real bundled connection closes; no scope inheritance',async()=>{
 const f=fixture(),before=f.files.map(x=>fs.readFileSync(x));let ticket=randomUUID();
 await assert.rejects(f.api.resourceMcpDispatch({ticket,receipt:randomUUID()}));assert.equal(f.starts(),0);
 assert.deepEqual(await f.api.resourceMcpReview({ticket}),{status:'cancelled',ticket});assert.equal(f.starts(),0);
 f.approve(true);ticket=randomUUID();let approved=await f.api.resourceMcpReview({ticket});assert.equal(approved.status,'approved-awaiting-dispatch');assert.equal(f.starts(),0);
 const detail=f.dialogs.at(-1);assert.equal(detail.defaultId,0);assert.equal(detail.cancelId,0);
 assert(detail.detail.includes(f.a.id));assert.match(detail.detail,/original\/default world only.*active-child/s);assert.match(detail.detail,/scripts\/mcp-receipts.js --organization-resource-usage.*empty arguments.*Local stdio only/s);
 assert.deepEqual(await f.api.resourceMcpDispatch({ticket,receipt:approved.receipt}),{status:'measured-closed',ticket,measuredAt:'2026-12-25T07:00:00.000Z',snapshot:expected});
 assert.equal(f.starts(),1);assert.equal(f.closes(),1);assert.deepEqual(f.files.map(x=>fs.readFileSync(x)),before);
 await assert.rejects(f.api.resourceMcpDispatch({ticket,receipt:approved.receipt}));assert.equal(f.starts(),1);
 ticket=randomUUID();approved=await f.api.resourceMcpReview({ticket});f.move();await assert.rejects(f.api.resourceMcpDispatch({ticket,receipt:approved.receipt}));assert.equal(f.starts(),1);
 // Re-selected catalogue changes even if selected organization returns to original.
 ticket=randomUUID();approved=await f.api.resourceMcpReview({ticket});f.registry.select(f.b.id);f.registry.select(f.a.id);
 assert.equal((await f.api.resourceMcpDispatch({ticket,receipt:approved.receipt})).status,'unavailable');assert.equal(f.starts(),1);
 const h=f.hold();ticket=randomUUID();const pending=f.api.resourceMcpReview({ticket});await until(()=>h.resolve);
 f.api.resourceMcpCancel({ticket});h.resolve({response:1});assert.equal((await pending).status,'cancelled');assert.equal(f.starts(),1);
});
test('actual child cancellation and normal quit barrier retain reading lease until forced close',async()=>{
 const f=fixture();f.approve(true);f.slow(true);
 const ticket=randomUUID(),approved=await f.api.resourceMcpReview({ticket});
 let done=false;const pending=f.api.resourceMcpDispatch({ticket,receipt:approved.receipt});pending.then(()=>done=true);
 await until(f.ready);assert.deepEqual(f.session.observeCleanup(),{active:true,pending:true,failed:false});
 assert.equal(f.api.resourceMcpCancel({ticket:randomUUID()}).status,'not-active');
 let requested=0,warnings=0;
 const shutdown=createBroadcastShutdown({clear:f.session.clear,observe:()=>observeBroadcastCleanup(f.session),warn:async()=>{warnings++;return false;},quit:()=>requested++});
 let prevented=0;assert.equal(shutdown.beforeQuit({preventDefault(){prevented++;}}),false);assert.equal(prevented,1);
 await delay(100);assert.equal(done,false);assert.equal(f.closes(),0);assert.equal(requested,0);
 await assert.rejects(f.api.resourceMcpReview({ticket:randomUUID()}));
 assert.equal((await pending).status,'unavailable');assert.equal(f.closes(),1);
 await until(()=>requested===1);assert.equal(warnings,0);assert.deepEqual(f.session.observeCleanup(),{active:false,pending:false,failed:false});
 assert.equal(shutdown.beforeQuit({preventDefault(){assert.fail();}}),true);
});
test('actual Station DOM, real bundled client, explicit approval, detach/lost cancel, malformed renderer result, Stop All and prior machine measures',async t=>{
 keepGlobals(t,'window','document');const f=fixture();
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let cancelLost=false,spoof=false,paused=false,dockerTicket=null,dockerCancelled=false,dockerReply=null,update=null,harnessHold=null,delayedDispatch=null;const scopedAttempts=[];
 const stamp='2026-12-25T07:00:00.000Z',machine={measuredAt:stamp,system:{platform:'linux',arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
 const call=async(name,...args)=>{
  if(name==='summary')return {worldId:f.scope().worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
  if(name==='harnessState'&&harnessHold)return new Promise(resolve=>{harnessHold.resolve=resolve;});
  if(name==='serverRoom')return machine;
  if(name==='serverRoomStorage')return {status:'measured',measuredAt:stamp,totalBytes:'1000',freeBytes:'500',availableBytes:'400'};
  if(name==='pause'){paused=args[0];f.pause(paused);return null;}
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(name==='dockerInventoryReview'){dockerTicket=args[0].ticket;return new Promise(resolve=>{dockerReply=resolve;});}
  if(name==='dockerInventoryCancel'){assert.equal(args[0].ticket,dockerTicket);dockerCancelled=true;return {status:'cancel-requested',ticket:dockerTicket};}
  if(name==='resourceMcpCancel'&&cancelLost)return new Promise(()=>{});
  if(name==='resourceMcpDispatch'&&delayedDispatch){const real=await f.api[name](...args);return new Promise(resolve=>{delayedDispatch.release=()=>resolve(real);});}
  if(name==='resourceMcpDispatch'&&spoof){const real=await f.api[name](...args);return {...real,snapshot:{...real.snapshot,apiCost:0}};}
  if(f.api[name])return f.api[name](...args);
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:async(w,...args)=>{scopedAttempts.push({w,name:args[0]});if(w!==f.scope().worldId)throw Error('Foreign scope');return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?resource-mcp-server-room');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const review='Review scoped local resource MCP connection',dispatch='Test approved scoped local resource MCP connection';
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn(review),panel.textContent);};
 await open();assert.match(panel.textContent,/8 CPU threads/);assert.match(panel.textContent,/2048 of 4096 MB/);assert.equal(f.starts(),0);assert(btn(dispatch).disabled);
 btn('Measure profile storage').click();await until(()=>panel.textContent.includes('Filesystem capacity:'));assert.equal(f.starts(),0);
 btn(review).click();await until(()=>panel.textContent.includes('Resource MCP review cancelled'));assert.equal(f.starts(),0);
 f.approve(true);btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));assert.equal(f.starts(),0);
 btn(dispatch).click();await until(()=>panel.textContent.includes('Provider-reported: 1 steps · 23 input tokens'));assert.equal(f.starts(),1);assert.equal(f.closes(),1);
 assert.match(panel.textContent,/bundled child closed/);assert.match(panel.textContent,/Actual API cost: unknown/);assert.match(panel.textContent,/Unknown steps: 1/);
 assert.doesNotMatch(panel.textContent,/private-model|private alpha|private beta/);
 // Both optional blocks register cleanup together, so the MCP lease cannot
 // replace Docker's detach cleanup. Lost cancel plus late yes cannot spawn.
 let wait=f.hold();btn(review).click();await until(()=>wait.resolve);assert.doesNotMatch(panel.textContent,/Provider-reported:/);
 cancelLost=true;document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
 wait.resolve({response:1});f.release();await delay();assert.equal(f.starts(),1);
 cancelLost=false;await open();assert.doesNotMatch(panel.textContent,/Provider-reported:/);btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));
 spoof=true;btn(dispatch).click();await until(()=>panel.textContent.includes('No counts inferred'));assert.doesNotMatch(panel.textContent,/Provider-reported:/);spoof=false;
 wait=f.hold();btn(review).click();await until(()=>wait.resolve);document.getElementById('stop').click();await until(()=>paused);
 wait.resolve({response:1});f.release();await delay();assert.equal(f.starts(),2);
 await until(()=>btn(review)?.disabled&&panel.textContent.includes('Dispatch stopped. No resource MCP subprocess requested.'));
 document.getElementById('stop').click();await until(()=>!paused&&btn(review)&&!btn(review).disabled);
 assert(btn('Review local Docker read'));assert.equal(f.starts(),2);assert.equal(f.closes(),2);
 // Detach while a real native resource child is running, and while the
 // neighboring Docker panel has its own review. Both cleanup hooks run.
 f.slow(true);btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));
 btn(dispatch).click();await until(f.ready);assert.equal(f.starts(),3);
 btn('Review local Docker read').click();await until(()=>dockerReply);
 document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));
 await until(()=>dockerCancelled);dockerReply({status:'approved-awaiting-dispatch',ticket:dockerTicket,receipt:randomUUID()});
 await until(()=>f.closes()===3);await open();assert.doesNotMatch(panel.textContent,/Provider-reported:|bundled child closed/);assert.equal(f.starts(),3);
 // A new world summary arrives before the slower harness refresh. Clear the
 // measured old world immediately, not after the held harness state resolves.
 f.slow(false);btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));
 btn(dispatch).click();await until(()=>panel.textContent.includes('Provider-reported: 1 steps · 23 input tokens'));
 harnessHold={};f.move();let refreshing=update();await until(()=>harnessHold.resolve);
 assert.doesNotMatch(panel.textContent,/Provider-reported:|bundled child closed/);
 assert.equal(btn(dispatch),undefined);
 let release=harnessHold.resolve;harnessHold=null;release({agents:[],tasks:[],plugins:{}});await refreshing;
 await open();assert.doesNotMatch(panel.textContent,/Provider-reported:/);
 // A second transition while an unused native approval receipt is visible
 // and both panel cleanup hooks are mounted must clear the receipt before
 // the same held harness response. No extra subprocess may start.
 btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));
 const staleDispatch=btn(dispatch);assert(!staleDispatch.disabled);
 dockerCancelled=false;dockerReply=null;btn('Review local Docker read').click();await until(()=>dockerReply);
 const oldWorld=f.scope().worldId,attemptsBefore=scopedAttempts.length;
 harnessHold={};f.move();refreshing=update();await until(()=>harnessHold.resolve);
 await until(()=>scopedAttempts.length>=attemptsBefore+2);
 assert.deepEqual(scopedAttempts.slice(attemptsBefore,attemptsBefore+2).map(x=>x.name).sort(),['dockerInventoryCancel','resourceMcpCancel']);
 assert(scopedAttempts.slice(attemptsBefore,attemptsBefore+2).every(x=>x.w===oldWorld));
 assert.equal(btn(dispatch),undefined);assert.doesNotMatch(panel.textContent,/Approved. Choose Test/);
 staleDispatch.click();await delay();assert.equal(f.starts(),4);
 // Old-scoped cancellation may be refused after native world switch; the
 // main scope was already cleared and neither old reply can repaint.
 dockerReply({status:'approved-awaiting-dispatch',ticket:dockerTicket,receipt:randomUUID()});
 release=harnessHold.resolve;harnessHold=null;release({agents:[],tasks:[],plugins:{}});await refreshing;
 await open();assert(btn(dispatch).disabled);assert.doesNotMatch(panel.textContent,/Approved. Choose Test|Provider-reported:/);
 // A genuine completed native response delayed in transport may arrive
 // while the next world's harness refresh is still held. It cannot repaint.
 delayedDispatch={};btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));
 btn(dispatch).click();await until(()=>delayedDispatch.release);assert.equal(f.starts(),5);assert.equal(f.closes(),5);
 harnessHold={};f.move();refreshing=update();await until(()=>harnessHold.resolve);
 delayedDispatch.release();delayedDispatch=null;await delay();
 assert.doesNotMatch(panel.textContent,/Provider-reported:|bundled child closed/);assert.equal(btn(dispatch),undefined);
 release=harnessHold.resolve;harnessHold=null;release({agents:[],tasks:[],plugins:{}});await refreshing;await open();
 assert.doesNotMatch(panel.textContent,/Provider-reported:/);
 // External pause changes use the same synchronous invalidation, even when
 // Stop All was not initiated by this renderer.
 btn(review).click();await until(()=>panel.textContent.includes('Approved. Choose Test'));
 harnessHold={};paused=true;f.pause(true);refreshing=update();await until(()=>harnessHold.resolve);
 assert.equal(btn(dispatch),undefined);assert.doesNotMatch(panel.textContent,/Approved. Choose Test/);
 release=harnessHold.resolve;harnessHold=null;release({agents:[],tasks:[],plugins:{}});await refreshing;
 await until(()=>btn(review)?.disabled);assert.equal(f.starts(),5);
});
test('native projection fails closed for malformed counts and timestamps even from a synthetic preparation',async()=>{
 const f=fixture();
 for(const bad of [{...expected,apiCost:0},{...expected,reported:{...expected.reported,steps:0}},{...expected,raw:'private'},{...expected,inspectedSteps:5}]){
  const session=createResourceMcpSession({scope:f.scope,canProceed:()=>true,confirm:async()=>true,prepare:()=>({review:{},fingerprint:'internal',run:async()=>bad})});
  const ticket=randomUUID(),r=await session.actions.resourceMcpReview({ticket});
  assert.equal((await session.actions.resourceMcpDispatch({ticket,receipt:r.receipt})).status,'unavailable');
 }
 const session=createResourceMcpSession({scope:f.scope,canProceed:()=>true,confirm:async()=>true,now:()=> 'bad',prepare:()=>({review:{},fingerprint:'internal',run:async()=>expected})});
 const ticket=randomUUID(),r=await session.actions.resourceMcpReview({ticket});assert.equal((await session.actions.resourceMcpDispatch({ticket,receipt:r.receipt})).status,'unavailable');
});
