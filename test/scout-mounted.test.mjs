import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {createRequire} from 'node:module';
import {keepGlobals} from './dom.mjs';
const require=createRequire(import.meta.url);
const {scoutApi}=require('../src/desktop/scout-api');
const display=require('../src/core/display.js');
const until=async(fn,label)=>{for(let n=0;n<400;n++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const gate=()=>{let release;const promise=new Promise(r=>release=r);return {promise,release};};

test('actual mounted Scout controls cannot adopt another world, route, or Stop generation',async t=>{
  keepGlobals(t,'window','document','requestAnimationFrame','cancelAnimationFrame');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  const finder=document.getElementById('finder-dialog');finder.showModal=()=>finder.open=true;finder.close=()=>finder.open=false;
  const court=document.getElementById('idle-court');court.showModal=()=>court.open=true;court.close=()=>court.open=false;document.hasFocus=()=>true;
  let clock=0;const oldPerf=Object.getOwnPropertyDescriptor(window,'performance');Object.defineProperty(window,'performance',{value:{now:()=>clock},configurable:true,writable:true});t.after(()=>{if(oldPerf)Object.defineProperty(window,'performance',oldPerf);else delete window.performance;});
  window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};
  const proto=Object.getPrototypeOf(court.querySelector('canvas')),oldContext=proto.getContext;proto.getContext=()=>new Proxy({},{get:(_o,k)=>['createLinearGradient','createRadialGradient'].includes(k)?()=>({addColorStop(){}}):()=>{}});t.after(()=>{proto.getContext=oldContext;});
  let world='a',paused=false,available=true,refreshListener,holdCase=null,holdPause=null,holdRead=null,holdWrite=null,summaryCalls=0;
  const writes=[],reads=[],api=scoutApi({now:()=>1700000000000});
  const transport=async(name,...args)=>{
    if(name==='summary'){summaryCalls++;return {worldId:world,worldLabel:world,projects:[],receipts:[],jobs:[],events:[],paused,scoutAvailable:available};}
    if(name==='displayGet')return {prefs:display.normalize({idleMinutes:1})};
    if(name==='cinematicGet')return {opening:false,tutorial:false};
    if(name==='caseBook'&&holdCase){const held=holdCase;held.entered=true;await held.promise;return null;}
    if(name==='pause'){paused=args[0];if(paused)api.clear();if(holdPause){const held=holdPause;held.entered=true;await held.promise;}return paused;}
    if(Object.hasOwn(api.actions,name)){
      if(!available)throw Error('Scout tools are unavailable for this organization selection.');
      const response=api.actions[name](...args);
      if(name==='scoutState'){
        reads.push(world);
        if(holdRead){const held=holdRead;holdRead=null;held.entered=true;await held.promise;}
      }else {
        writes.push([world,name,...args]);
        if(holdWrite){const held=holdWrite;holdWrite=null;held.entered=true;await held.promise;if(held.fail)throw Error('Old world error sentinel');}
      }
      return response;
    }
    throw Error('unexpected '+name);
  };
  window.mall={call:transport,scopedCall:async(scope,name,...args)=>{if(scope!==world)throw Error('foreign world');return transport(name,...args);},onUpdate:fn=>{refreshListener=fn;},onHarness:()=>{}};
  await import('../src/ui/app.mjs?scout-mounted');
  const panel=document.getElementById('panel'),button=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const kill=()=>button('Turn kill switch on ($0)');
  const pick=()=>document.getElementById('district-strip').querySelector('[data-district="observatory"]').click();
  const open=async()=>{pick();const b=await until(()=>button('Scout tools'),'actual Observatory Scout link');b.click();return until(kill,'actual Scout controls');};
  let old=await open();
  assert.match(panel.textContent,/no envelope set/);
  // Actual previously reproduced failure: the old control remains on the
  // mounted page after summary installs B, but before held case read ends.
  world='b';api.clear();holdCase=gate();
  const changed=refreshListener();await until(()=>holdCase.entered,'held B case read');
  assert.equal(old.isConnected,true);
  old.click();assert.equal(writes.length,0);
  assert.equal(api.actions.scoutState().budget,null);
  const c=holdCase;holdCase=null;c.release();await changed;
  let fresh=await until(()=>kill()!==old&&kill(),'fresh B control');
  fresh.click();await until(()=>api.actions.scoutState().budget?.limitCents===0,'fresh B budget action');
  assert.deepEqual(writes,[['b','scoutBudgetSet',{limitCents:0}]]);
  old=await until(()=>kill()!==fresh&&kill(),'refreshed B control');

  // Stop is revoked at ingress, not only once the next summary arrives.
  holdPause=gate();document.getElementById('stop').click();
  await until(()=>holdPause.entered,'held Stop response');
  assert.equal(old.isConnected,true);
  old.click();assert.equal(writes.length,1);assert.equal(api.actions.scoutState().budget,null);
  const p=holdPause;holdPause=null;p.release();
  fresh=await until(()=>kill()!==old&&kill(),'fresh stopped Scout control');
  // Current local Scout controls remain available while dispatch is paused.
  button('Reset patrol').click();await until(()=>writes.length===2,'fresh reset action');
  assert.deepEqual(writes[1],['b','scoutPatrolReset']);
  old=await until(()=>kill()!==fresh&&kill(),'refresh after reset');

  pick();assert.equal(old.isConnected,false);
  old.click();assert.equal(writes.length,2);
  fresh=await open();old.click();assert.equal(writes.length,2);
  fresh.click();await until(()=>writes.length===3,'fresh reopened Scout control');
  assert.deepEqual(writes[2],['b','scoutBudgetSet',{limitCents:0}]);
  await until(()=>kill()!==fresh&&kill(),'refresh after budget');

  // Hold A/B-specific data, then move to C without ever adopting the
  // delayed old result. The real local fixture contains no private data.
  pick();api.actions.scoutBudgetSet({limitCents:999});
  holdRead=gate();const held=holdRead;button('Scout tools').click();
  await until(()=>held.entered,'old exact Scout response held');
  world='c';api.clear();await refreshListener();
  await until(()=>kill()&&panel.textContent.includes('no envelope set'),'C local Scout empty');
  held.release();await new Promise(r=>setTimeout(r,0));
  assert.match(panel.textContent,/no envelope set/);
  assert.doesNotMatch(panel.textContent,/\$9\.99/);
  assert.equal(writes.length,3);
  assert.ok(reads.includes('a')&&reads.includes('b')&&reads.includes('c'));

  // A valid local C mutation already entered the fixture before the route
  // was closed. It is not retried or rolled back; its held late completion
  // must not refresh, focus or overwrite the current route's notice.
  holdWrite=gate();const write=holdWrite;kill().click();
  await until(()=>write.entered,'held legitimate C mutation');
  assert.equal(writes.length,4);
  assert.deepEqual(writes[3],['c','scoutBudgetSet',{limitCents:0}]);
  pick();
  await refreshListener('Current Observatory notice');
  const beforeSummary=summaryCalls,heading=panel.querySelector('h2');
  assert.equal(document.getElementById('notice').textContent,'Current Observatory notice');
  write.release();await new Promise(r=>setTimeout(r,0));
  assert.equal(summaryCalls,beforeSummary,'late stale completion did not refresh');
  assert.equal(panel.querySelector('h2'),heading,'late stale completion did not render');
  assert.equal(document.getElementById('notice').textContent,'Current Observatory notice');
  assert.equal(writes.length,4);
  fresh=await open();
  button('Reset patrol').click();await until(()=>writes.length===5,'action lock released after stale completion');
  assert.deepEqual(writes[4],['c','scoutPatrolReset']);
  await until(()=>kill()!==fresh&&kill(),'fresh valid action still refreshes');
  assert.equal(document.getElementById('notice').textContent,'Patrol reset.');

  // A backend world switch can arrive while an old legitimate action is
  // busy. The renderer has not seen D until the action refreshes summary.
  // Its successful C reply must not publish a C success into D.
  holdWrite=gate();const pendingWrite=holdWrite;kill().click();
  await until(()=>pendingWrite.entered,'held legitimate C write before D');
  assert.equal(writes.length,6);
  assert.deepEqual(writes[5],['c','scoutBudgetSet',{limitCents:0}]);
  world='d';api.clear();await refreshListener('Current D event');
  assert.equal(document.getElementById('notice').textContent,'Current D event');
  pendingWrite.release();
  await until(()=>panel.textContent.includes('no envelope set')&&reads.includes('d'),'fresh D verified summary and Scout');
  assert.equal(api.actions.scoutState().budget,null);
  assert.equal(document.getElementById('notice').textContent,'Current D event');
  assert.equal(writes.length,6);
  button('Reset patrol').click();
  await until(()=>writes.length===7&&document.getElementById('notice').textContent==='Patrol reset.','fresh D action notice after verified scope');
  assert.deepEqual(writes[6],['d','scoutPatrolReset']);

  // Even a delayed error is scoped: if the backend moved to E while
  // busy, do not publish the old D error into E's current notice.
  holdWrite={...gate(),fail:true};const failed=holdWrite;kill().click();
  await until(()=>failed.entered,'held D error');
  assert.equal(writes.length,8);
  assert.deepEqual(writes[7],['d','scoutBudgetSet',{limitCents:0}]);
  world='e';api.clear();await refreshListener('Current E event');
  failed.release();
  await until(()=>panel.textContent.includes('no envelope set')&&reads.includes('e'),'fresh E summary after old error');
  assert.equal(document.getElementById('notice').textContent,'Current E event');
  assert.equal(api.actions.scoutState().budget,null);
  assert.equal(writes.length,8);



  // Accepted organization choice may leave the old organization/world open
  // until normal restart. Its local Scout state must be unavailable, not
  // silently re-created by a held completion or a stale control.
  fresh=kill();holdWrite=gate();const orgWrite=holdWrite;fresh.click();
  await until(()=>orgWrite.entered,'held current organization mutation');
  assert.equal(writes.length,9);
  available=false;api.clear();await refreshListener('Organization selection recorded');
  orgWrite.release();
  await until(()=>panel.textContent.includes('Scout selection changed or is unavailable'),'organization closed Scout scope');
  fresh.click();assert.equal(writes.length,9);
  assert.equal(api.actions.scoutState().budget,null);
  assert.equal(document.getElementById('notice').textContent,'Organization selection recorded');
  available=true;await refreshListener();fresh=await until(kill,'new allowed organization scope');
  fresh.click();await until(()=>writes.length===10,'fresh organization action');
  await until(()=>kill()!==fresh&&kill(),'fresh organization redraw');

  // Finder opening is an actual route cover even if it closes without
  // choosing a result. Old Scout controls and held responses are revoked.
  old=kill();document.getElementById('finder-open').click();
  await until(()=>finder.open,'actual Finder opens');old.click();assert.equal(writes.length,10);
  document.getElementById('finder-close').click();old.click();assert.equal(writes.length,10);
  fresh=await open();old.click();assert.equal(writes.length,10);
  button('Reset patrol').click();await until(()=>writes.length===11,'fresh after Finder');
  await until(()=>kill()!==fresh&&kill(),'fresh after reset');

  // Real Palm Court lifecycle with simulated DOM clock/canvas only: the
  // actual idle callback revokes the mounted panel, including a held read.
  old=kill();pick();holdRead=gate();const idleRead=holdRead;button('Scout tools').click();
  await until(()=>idleRead.entered,'held Scout read before idle');
  clock+=60001;await until(()=>court.open,'actual idle modal');
  idleRead.release();await new Promise(r=>setTimeout(r,0));assert.equal(old.isConnected,false);
  old.click();assert.equal(writes.length,11);
  window.dispatchEvent(new window.Event('blur'));await until(()=>!court.open,'actual idle wake');
  old.click();assert.equal(writes.length,11);
  fresh=await open();button('Reset patrol').click();await until(()=>writes.length===12,'fresh after idle');
  await until(()=>kill()!==fresh&&kill(),'fresh action after idle cover');

});
