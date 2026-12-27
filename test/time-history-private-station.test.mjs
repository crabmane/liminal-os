import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {createWorkforcePrivateNative} from '../src/desktop/workforce-private-native.js';
import {createBroadcastConsentGuard} from '../src/desktop/broadcast-consent-guard.js';
import {tempDir} from './tempdir.js';
const loopback=process.env.LIMINAL_TEST_LOOPBACK==='1';
const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg);};
const unavailable={state:'unavailable',cleanupPending:false,cleanupFailed:false};
function wire(url){
 const u=new URL(url);
 return new Promise((resolve,reject)=>{let out='';const s=net.createConnection({host:'127.0.0.1',port:Number(u.port)},()=>s.write('GET '+u.pathname+' HTTP/1.1\r\nHost: '+u.host+'\r\nAccept: application/json\r\nConnection: close\r\n\r\n'));s.setTimeout(1500,()=>s.destroy());s.on('data',b=>out+=b.toString('ascii'));s.on('error',reject);s.on('end',()=>resolve(out));s.on('close',()=>resolve(out));});
}
test('actual Station Time History native review, separate dispatch/copy, reciprocal profile isolation and stale approval no dispatch', {skip:!loopback},async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const a={id:'A',root:tempDir('time-history-private-ui-'),paused:true},b={id:'B',root:tempDir('time-history-private-B-'),paused:true},owner={},instance={};
 let world=a,now=Date.UTC(2026,11,25,12);
 const hub=new HarnessHub(),api=hub.actions(()=>world);
 const h=hub.open(world.id,world.root,{paused:true}).harness;h.now=()=>now;
 const p=api.harnessProjectCreate({name:'PRIVATE_PROJECT'});api.harnessAgentCreate({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted'}});
 let v=api.harnessTimeTracker();v=api.harnessTimeTrackerChange(v.worldId,v.scope,{op:'start',projectId:p.id,expectedRevision:v.revision});
 now+=12345;api.harnessTimeTrackerChange(v.worldId,v.scope,{op:'stop',id:v.active.id,expectedRevision:v.revision});
 // Existing runner remains paused: this fixture authorizes only the native UI lane.
 world.paused=false;
 let release,hold=false,allow=true,loseStop=false,copied=null,reviewOptions=null,copyOptions=null,dispatches=0,stops=0,passive,holdHarness=null,enteredHarness;
 const scope=()=>({organizationId:'org',worldId:world.id,owner,instance});
 const guard=createBroadcastConsentGuard({scope,blocked:()=>world.paused});
 const manager=createWorkforcePrivateNative({current:()=>{const c=hub.workforceScope();return c&&!world.paused?{...scope(),scope:c.scope,harness:c.h}:null;},
 confirm:async(o,options)=>(await guard.dialog('advisory',async actual=>{assert.equal(o,actual);reviewOptions=options;if(hold)return new Promise(r=>release=r);return {response:allow?1:0};}))?.response===1,
 reveal:async(o,options)=>(await guard.dialog('advisory',actual=>{assert.equal(o,actual);copyOptions=options;return {response:1};}))?.response===1,
 copy:url=>{copied=url;}});
 t.after(()=>{manager.clear();hub.closeAll();});
 const actions={...api,timeHistoryPrivateReview:manager.reviewTimeHistory,timeHistoryPrivateDispatch:id=>{dispatches++;return manager.dispatchTimeHistory(id);},
 timeHistoryPrivateCopy:manager.copyTimeHistoryUrl,timeHistoryPrivateStatus:manager.statusTimeHistory,
 timeHistoryPrivateStop:id=>{stops++;if(loseStop)throw Error('all stop IPC lost');return manager.stopTimeHistory(id);},
 pause:async value=>{if(value){world.paused=true;manager.clear();}else world.paused=false;return true;}};
 const call=async(name,...args)=>{
  if(name==='summary')return {worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:world.paused};
  if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
  if(name==='harnessState'&&holdHarness){enteredHarness();await holdHarness;}
  if(!Object.hasOwn(actions,name))throw Error('unexpected '+name);
  return actions[name](...args);
 };
 window.mall={call,scopedCall:async(s,name,...args)=>{if(s!==world.id)throw Error('World changed.');return call(name,...args);},onUpdate(fn){passive=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?time-history-private-actual');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),click=label=>{const b=btn(label);assert.ok(b&&!b.disabled,label);b.click();};
 const status=()=>panel.querySelector('[data-time-history-private-status]')?.textContent||'';
 const open=async()=>{
  await until(()=>document.querySelector('#district-strip [data-district="nexus"]'),'map');
  document.querySelector('#district-strip [data-district="nexus"]').click();click('Time Tracker');
  await until(()=>btn('Review private Time History read'),'timer private controls');
 };
 await open();
 allow=false;click('Review private Time History read');await until(()=>status().includes('cancelled'),'native deny');
 assert.equal(dispatches,0);assert.equal(copied,null);assert.equal(reviewOptions.defaultId,0);assert.equal(reviewOptions.cancelId,0);assert.doesNotMatch(reviewOptions.detail,/PRIVATE|[a-f0-9]{8}-/);
 allow=true;click('Review private Time History read');await until(()=>status().includes('Approved, not listening'),'approved');assert.equal(dispatches,0);assert.equal(copied,null);
 const ticket=manager.observe().ticket;
 assert.deepEqual(manager.statusFor(ticket),unavailable);assert.deepEqual(manager.stop(ticket),unavailable);
 await assert.rejects(()=>manager.review(world.id,hub.workforceScope().scope,{projectId:null,department:'all',employeeId:null}));
 click('Start one-time Time History listener');await until(()=>status().includes('listener prepared'),'bound');
 assert.equal(dispatches,1);assert.equal(copied,null);
 click('Copy Time History URL in native dialog');await until(()=>status().includes('Native copy confirmed'),'copied');
 assert.equal(copyOptions.defaultId,0);assert.equal(copyOptions.cancelId,0);assert.match(copied,/^http:\/\/127\.0\.0\.1:\d+\/private-time-history\//);
 assert.doesNotMatch(panel.textContent,/127\.0\.0\.1:|private-time-history\//);
 const response=await wire(copied);assert.match(response,/^HTTP\/1.1 200 OK/);
 const body=JSON.parse(response.split('\r\n\r\n')[1]);assert.equal(body.recordedWallMs,12345);assert.equal(body.counts.stopped,1);assert.doesNotMatch(response,/PRIVATE|[a-f0-9]{8}-/);
 await until(()=>!manager.observe().cleanupPending,'observed closure');click('Check Time History handoff status');await until(()=>status().includes('listener closure observed'),'observed response');
 // Old replaced control cannot start again, and explicit reload invalidates a prepared receipt.
 const staleReview=btn('Review private Time History read');click('Review private Time History read');await until(()=>status().includes('Approved, not listening'),'second approval');
 const project=panel.querySelector('[aria-label="Optional existing project"]');
 for(const option of project.querySelectorAll('option'))option.selected=option.value===p.id;
 project.dispatchEvent(new window.Event('change',{bubbles:true}));
 await until(()=>!manager.observeCleanup().active,'selection change revoked old receipt');
 click('Review private Time History read');await until(()=>status().includes('Approved, not listening'),'third approval');
 click('Refresh elapsed / reload');await until(()=>panel.textContent.includes('Time Tracker refreshed.'),'reload');
 await until(()=>!manager.observeCleanup().active,'reload revoked old receipt');
 const before=manager.observe().ticket;staleReview.click();assert.equal(manager.observe().ticket,before);
 // Lost all cleanup IPC after a native modal resolves from a departed route:
 // old approval must never auto-dispatch; main-owned TTL still bounds receipt.
 hold=true;loseStop=true;release=null;const stopsBefore=stops;click('Review private Time History read');await until(()=>release,'pending modal');
 document.getElementById('desktop-open').click();await until(()=>panel.textContent.includes('Station desktop'),'route left');
 release({response:1});await until(()=>stops>=stopsBefore+2,'late cleanup twice attempted');
 assert.equal(dispatches,1);assert.equal(manager.observe().state,'approved-awaiting-dispatch');assert.equal(btn('Start one-time Time History listener'),undefined);
 manager.clear();assert.deepEqual(manager.observeCleanup(),{active:false,pending:false,failed:false});
 // A genuine approved handoff is revoked by Stop All while later summary
 // work is held; local personal timer records remain.
 hold=false;loseStop=false;await open();
 click('Review private Time History read');await until(()=>status().includes('Approved, not listening'),'third approval');
 click('Start one-time Time History listener');await until(()=>status().includes('listener prepared'),'third bind');
 click('Copy Time History URL in native dialog');await until(()=>status().includes('Native copy confirmed'),'third copy');
 const oldURL=copied;
 // Explicit main lifecycle pause clears the same manager; the accepted
 // pause state rebuilds the Time Tracker private section even if harness is held.
 let releaseHarness;holdHarness=new Promise(r=>releaseHarness=r);const entered=new Promise(r=>enteredHarness=r);
 document.getElementById('stop').click();await entered;
 try{assert.equal(btn('Review private Time History read'),undefined);assert.equal(panel.querySelector('.local-time-tracker'),null);}
 finally{releaseHarness();holdHarness=null;}
 await until(()=>panel.textContent.includes('unavailable while dispatch is stopped'),'new paused Time Tracker view');
 await until(()=>!manager.observeCleanup().pending,'pause cleanup closure');
 await assert.rejects(()=>wire(oldURL));
 assert.match(panel.textContent,/unavailable while dispatch is stopped/);
 assert.equal(api.harnessTimeTracker().history[0].elapsedMs,12345);
 // Other world opens with no history and no old receipt. Main switch path
 // uses same clear; fixture performs it explicitly without external action.
 world=b;manager.clear();await passive();assert.equal(panel.querySelector('.local-time-tracker'),null);
 assert.deepEqual(manager.statusTimeHistory(ticket),unavailable);
 assert.equal(api.harnessTimeTracker().history.length,0);
});

test('native main routes all Time History actions to one existing controller, shared consent and lifecycle clear',()=>{
 const src=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
 assert.equal([...src.matchAll(/createWorkforcePrivateNative\(\{/g)].length,1);
 for(const [action,arity,method] of [
  ['Review',3,'reviewTimeHistory'],['Dispatch',1,'dispatchTimeHistory'],['Copy',1,'copyTimeHistoryUrl'],
  ['Status',1,'statusTimeHistory'],['Stop',1,'stopTimeHistory']
 ])assert.match(src,new RegExp('timeHistoryPrivate'+action+':\\(\\.\\.\\.args\\)=>\\{if\\(args.length!=='+arity+'\\).*?return workforcePrivate\\.'+method+'\\('));
 assert.match(src,/confirm:async\(owner,options\)=>\(await broadcastGuard\.dialog\('advisory'/);
 assert.match(src,/reveal:async\(owner,options\)=>\(await broadcastGuard\.dialog\('advisory'/);
 assert.match(src,/copy:url=>clipboard\.writeText\(url\)/);
 assert.match(src,/workforcePrivate\.clear\(\)/);
 assert.match(src,/observeBroadcastCleanup\([^;]*workforcePrivate/);
 assert.match(src,/worldsSwitch:\(id\)=>\{[^}]*clearBroadcast\(\)/);
 assert.match(src,/if\(value\)\{[^}]*clearBroadcast\(\);hub\.stopAll\(\)/);
});
