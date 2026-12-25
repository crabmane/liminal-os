import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {decodeRetailLayout,reviewRetailLayout} from '../src/ui/retail-layout-panel.mjs';

const canonical=(seed,decor,retail)=>JSON.stringify(retail!==undefined?{decor,retail,seed,version:3}:decor!==undefined?{decor,seed,version:2}:{seed,version:1});
const fixed=canonical(42,'original','display-counters');
const invalid=['{"seed":42,"version":1} ','{"seed":42.0,"version":1}','{"seed":42,"seed":42,"version":1}',
  '{"seed":42,"version":1,"path":"../../user.json"}','{"seed":true,"version":1}',
  '{"seed":-1,"version":1}','{"seed":10000,"version":1}','{"seed":42,"version":4}',
  '{"decor":"original","retail":"unknown","seed":42,"version":3}',
  '{"decor":"unknown","seed":42,"version":2}','{"seed":42,"version":1}\n'];
test('79 existing layout contract fixtures, six exact shelf colors and two furniture positions; hostile alternatives refused',async()=>{
  const palette=['#80938a','#949c7a','#79928e','#aa9483','#858b77'];
  let valid=0;
  for(const seed of [0,42,731,9999]){
    for(const [decor,retail] of [[undefined,undefined],...['original','quiet-plaza','open-skyline','minimal'].flatMap(d=>[[d,undefined],...['original','display-counters','quiet-seating'].map(r=>[d,r])])]){
      const input=canonical(seed,decor,retail),actual=await reviewRetailLayout(input);valid++;
      assert.deepEqual(actual.record,{version:retail?3:decor?2:1,seed,decor:decor??'original',retail:retail??'original'});
      assert.deepEqual(actual.bays,Array.from({length:6},(_,i)=>({id:'retail_v1_bay_'+i,x:27+6*(i%3),z:i<3?16.2:27.8,width:3.6,depth:1.4,color:palette[createHash('sha256').update('retail-v1:'+seed+':'+i).digest().readUInt32BE(0)%5]})));
      assert.deepEqual(actual.furniture,retail==='display-counters'?[{x:30,z:19,width:2.8,depth:.9},{x:39,z:25,width:2.8,depth:.9}]:retail==='quiet-seating'?[{x:30,z:25,width:2.6,depth:.9},{x:39,z:19,width:2.6,depth:.9}]:[]);
    }
  }
  assert.equal(valid,68);assert.equal(valid+invalid.length,79);
  for(const bad of [...invalid, '',null,{},[], 'x'.repeat(129),'{"version":1,"seed":42}','{"seed":4e1,"version":1}','{"seed":-0,"version":1}',
    '{"seed":42,"versi\\u006fn":1}','{"seed":42,"version":1}\r','{"seed":42,"version":1}\u00a0','{"__proto__":{},"seed":42,"version":1}']){
    assert.equal(decodeRetailLayout(bad),null);
    assert.equal(await reviewRetailLayout(bad),null);
  }
  const registry=JSON.parse(fs.readFileSync(new URL('../src/core/city-layout.json',import.meta.url),'utf8'));
  assert.equal(registry.version,10);
  const marker=registry.buildings.find(b=>b.id==='commercial.assets');assert.deepEqual([marker.x,marker.z],[36,22]);
});

test('actual Station and colony route; honest visual and coordinates, no privileged calls, clear/refusal/edit and stale-world/detached calculation',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  const calls=[];let world='retail-world',update;
  window.mall={call:async(name,...args)=>{calls.push([name,...args]);
    if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],paused:true,events:[]};
    if(name==='displayGet')return {prefs:{},gpu:{}};
    throw Error('Unexpected '+name);
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?retail-test');
  const panel=document.getElementById('panel');
  const btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const field=()=>panel.querySelector('[data-retail-input]');
  const put=v=>{const x=field();x.value=v;x.dispatchEvent(new window.Event('input',{bubbles:true}));};
  const open=async()=>{document.getElementById('desktop-open').click();await until(()=>btn('Review portable Retail layout'));btn('Review portable Retail layout').click();await until(field);};
  await open();const baseline=calls.length;
  assert.equal(field().getAttribute('aria-label'),'Portable Retail layout JSON');assert.equal(field().value,'');
  put(fixed);btn('Review layout').click();await until(()=>panel.querySelectorAll('[data-footprint]').length===8);
  const layout=await reviewRetailLayout(fixed);
  for(const [i,b] of layout.bays.entries()){
    const rect=panel.querySelector('[data-footprint="'+b.id+'"]');assert.equal(rect.getAttribute('fill'),b.color);
    assert.equal(Number(rect.getAttribute('x')),b.x-9-b.width/2);assert.equal(Number(rect.getAttribute('y')),b.z-14-b.depth/2);
  }
  assert.match(panel.textContent,/seed 42/);assert.match(panel.textContent,/not a live world/);
  assert.match(panel.textContent,/center x 27, z 16.2 m/);assert.match(panel.textContent,/Display counter 2/);
  assert.equal(calls.length,baseline);
  put('{"seed":42,"version":1}<img src=x>');
  assert.equal(panel.querySelectorAll('[data-footprint]').length,0);btn('Review layout').click();
  assert.match(panel.textContent,/Refused/);assert.equal(panel.querySelector('img'),null);
  const old=field();btn('Clear layout review').click();assert.notEqual(field(),old);assert.equal(old.value,'');assert.equal(field().value,'');
  put('x'.repeat(129));assert.equal(field().value,'');assert.match(panel.textContent,/exceeds 128/);
  put(fixed);btn('Review layout').click();await until(()=>panel.querySelectorAll('[data-footprint]').length===8);
  const previous=field();await update();assert.equal(field(),previous);assert.equal(panel.querySelectorAll('[data-footprint]').length,8);
  // Deferred WebCrypto result cannot paint after explicit clear or switch.
  const subtle=globalThis.crypto.subtle,own=Object.getOwnPropertyDescriptor(subtle,'digest'),real=subtle.digest;
  t.after(()=>{if(own)Object.defineProperty(subtle,'digest',own);else delete subtle.digest;});
  let held=[];
  Object.defineProperty(subtle,'digest',{configurable:true,value:(...args)=>new Promise(resolve=>held.push(async()=>resolve(await real.apply(subtle,args))))});
  put(canonical(731));btn('Review layout').click();assert.equal(held.length,6);
  btn('Clear layout review').click();await Promise.all(held.splice(0).map(fn=>fn()));await new Promise(r=>setImmediate(r));assert.equal(panel.querySelectorAll('[data-footprint]').length,0);
  put(fixed);btn('Review layout').click();const prior=field();
  world='other-world';await update();await Promise.all(held.splice(0).map(fn=>fn()));await new Promise(r=>setImmediate(r));
  assert.equal(prior.value,'');assert.equal(panel.querySelector('[data-retail-input]'),null);assert.equal(panel.querySelectorAll('[data-footprint]').length,0);
  await open();assert.equal(field().value,'');
  put(fixed);btn('Review layout').click();const detached=field();
  document.getElementById('desktop-open').click();await until(()=>panel.querySelector('.station-desktop'));
  await Promise.all(held.splice(0).map(fn=>fn()));await new Promise(r=>setImmediate(r));assert.equal(detached.value,'');assert.equal(panel.querySelectorAll('[data-footprint]').length,0);
  // Actually enter from the colony's mall, switch districts, then enter the
  // physical storefront and open the same accessible tool.
  document.getElementById('district-strip').querySelector('[data-district="mall"]').click();
  await until(()=>btn('Review portable Retail layout'));btn('Review portable Retail layout').click();await until(field);
  put(canonical(731));btn('Review layout').click();await Promise.all(held.splice(0).map(fn=>fn()));await until(()=>panel.querySelectorAll('[data-footprint]').length===6);
  const routed=field();document.getElementById('district-strip').querySelector('[data-district="archive"]').click();assert.equal(routed.value,'');assert.equal(field(),null);
  document.getElementById('district-strip').querySelector('[data-district="mall"]').click();btn('Enter Storefront').click();await until(()=>btn('Review portable Retail layout'));
  btn('Review portable Retail layout').click();await until(field);assert.equal(field().value,'');
  put(fixed);btn('Review layout').click();const hidden=field();window.dispatchEvent(new window.Event('pagehide'));
  await Promise.all(held.splice(0).map(fn=>fn()));await new Promise(r=>setImmediate(r));assert.equal(hidden.value,'');assert.equal(panel.querySelectorAll('[data-footprint]').length,0);
  // Existing map route has same actual panel target, not a duplicate runtime.
  const {district}=await import('../src/ui/colony-map.mjs');assert.deepEqual(district('mall').more.find(r=>r[1]==='retailLayout'),['Review portable Retail layout','retailLayout']);
  assert.ok(calls.every(([name])=>['summary','displayGet','crewList','caseState','researchList','harnessState','harnessList','harnessSnapshot','worldsList','harnessAgents','harnessProjects','harnessSummary','crewView','caseStatus','harnessAgentList'].includes(name)||!name.match(/write|save|dispatch|retail|file|network|socket|provider|tool/i)),JSON.stringify(calls));
});
