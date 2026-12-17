import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import shift from '../src/core/shift.js';
import { ROOMS, accessible, walkPath, drawMap, stationWorld } from '../src/ui/map.mjs';
import { hoodOpen } from '../src/ui/neighborhood.mjs';
import { SPRITES, stamp } from '../src/ui/sprites.mjs';
import { keepGlobals, useDocument } from './dom.mjs';
const { Mall } = shift;

test('original bitmap sprites use defined colors and an integer pixel grid', ()=>{
  for(const [name,sprite] of Object.entries(SPRITES)){
    assert.ok(sprite.rows.length>10,name);
    for(const row of sprite.rows)for(const glyph of row)assert.ok(glyph==='.'||Object.hasOwn(sprite.colors,glyph),name+' '+glyph);
    const paths=stamp(sprite,1,3);
    assert.ok(paths.length>3,name);
    for(const {d} of paths)assert.ok((d.match(/-?\d+/g)??[]).every((n)=>Number(n)%2===0));
  }
  assert.notDeepEqual(stamp(SPRITES.actor,0,0,{flip:true}),stamp(SPRITES.actor,0,0));
});

test('decorative art preserves the tile grid and the real Passage Gate hit target',(t)=>{
  const {document,Event}=parseHTML('<svg id="map"></svg>');
  useDocument(t,document);
  const root=document.querySelector('#map'), calls=[];
  drawMap(root,ROOMS.atrium.at,'atrium',{},(...args)=>calls.push(args));
  assert.equal(root.querySelectorAll('[data-tile]').length,144);
  for(const key of ['ground','back-wall','cutaway-wall','directory-kiosk','passage-arch','floor-glint'])
    assert.ok(root.querySelector('[data-scenery="'+key+'"]'),key);
  assert.equal(root.querySelector('.architecture').getAttribute('pointer-events'),'none');
  assert.ok(root.querySelectorAll('[data-scenery="floor-glint"]').length<60);
  const at=ROOMS.passage.at;
  root.querySelector('[data-tile="'+at.join(':')+'"]').dispatchEvent(new Event('click'));
  assert.deepEqual(calls,[[at,'passage']]);
});

test('a new selection reuses the artwork and moves only the cursor',(t)=>{
  const {window}=parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t,window.document);
  const root=document.getElementById('map');
  drawMap(root,ROOMS.atrium.at,'atrium',{},()=>{});
  const tile=root.querySelector('.tile'), roof=root.querySelector('.architecture');
  const cursor=root.querySelector('#cursor'), path=cursor.firstChild;
  const before=cursor.getAttribute('transform'), stage=root.querySelector('[data-layer="station"]');
  drawMap(root,[5,9],'atrium',{},()=>{});
  assert.equal(root.querySelector('.tile'),tile);
  assert.equal(root.querySelector('.architecture'),roof);
  assert.equal(root.querySelectorAll('#cursor').length,1);
  assert.equal(root.querySelector('#cursor'),cursor);
  assert.equal(cursor.firstChild,path);
  assert.equal(before,'translate(-84,182)');
  assert.equal(cursor.getAttribute('transform'),'translate(-112,196)');
  assert.equal(root.querySelector('#cursor').getAttribute('pointer-events'),'none','the cursor never takes a click');
  assert.equal(stage.hasAttribute('transform'),false,'selecting inside the atrium never moves the camera');
});

test('every pair of room markers is connected by valid four-way steps', ()=>{
  for(const a of Object.values(ROOMS)) for(const b of Object.values(ROOMS)){
    assert.ok(accessible(...a.at)); assert.ok(accessible(...b.at));
    if(a===b) continue;
    const route=walkPath(a.at,b.at);
    assert.deepEqual(route.at(-1),b.at);
    let last=a.at;
    for(const p of route){ assert.ok(accessible(...p)); assert.equal(Math.abs(last[0]-p[0])+Math.abs(last[1]-p[1]),1); last=p; }
  }
  assert.deepEqual(walkPath([1,1],ROOMS.atrium.at),[]);
});

// Shared by the renderer tests below: they read whichever document is current.
async function until(lookup, label){
  for(let i=0;i<50;i++){const found=lookup();if(found)return found;await new Promise((res)=>setTimeout(res,5));}
  assert.fail('Missing: '+label);
}
async function click(label){
  const b=await until(()=>[...document.querySelectorAll('button')].find((b)=>b.textContent===label),label);b.click();
}
const has=(s)=>document.querySelector('#panel').textContent.includes(s);

test('renderer controls drive a real check, ambiguity and the restored Outbox through a test bridge', async (t)=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-2d-ui-'));
  let wall=Date.now(), mall=new Mall(dir,{now:()=>wall});
  keepGlobals(t,'window','document');
  t.after(()=>{ mall.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  const bindings=()=>{
    const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
    Object.assign(globalThis,{window,document:window.document});
    window.mall={call:async(name,...args)=>name==='choose'?
      mall.run(mall.receipt(args[0]).project,true,args[0],args[1]):mall[name](...args)};
  };
  bindings();
  await import('../src/ui/app.mjs?first');
  // The app opens on the colony map; the storefront flow starts from the Atrium, one click in from the Nexus.
  assert.equal(document.getElementById('mall-map').dataset.mode,'colony');
  await click('Enter Atrium');
  assert.equal(document.getElementById('mall-map').dataset.mode,'local');
  assert.equal(document.querySelectorAll('#mall-map .tile').length,144);
  assert.ok(document.querySelector('#mall-map .fountain'));
  assert.ok(document.querySelector('#mall-map .lift'));
  assert.ok(has('World Directory'));
  await click('Visit storefront');
  await click('Claim two-guide sample');
  await click('Go to Arcade QA');
  await click('Approve and run local check');
  await until(()=>has('Needs your choice'),'ambiguous receipt');
  assert.equal(document.getElementById('patch'),null);
  assert.ok(has('Patch prepared · Waiting'));
  await click('Use docs/quick-start.md');
  await until(()=>has('docs/quick-start.md: found'),'successful draft check');
  assert.ok(document.getElementById('patch').textContent.includes('docs/quick-start.md'));
  assert.ok(has('Draft link verified · Recorded'));
  assert.equal(mall.summary().receipts.length,2);

  await click('03 Arcade QA');
  const night=document.getElementById('night-when');
  const date=new Date(wall+120000);
  night.value=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  await click('Approve one-time Night Shift');
  await until(()=>has('Queued'),'queued shift in the renderer');
  assert.equal(mall.jobs()[0].status,'queued');
  await click('Cancel shift #'+mall.jobs()[0].id);
  await until(()=>has('Cancelled'),'cancelled shift in the renderer');

  mall.close(); mall=new Mall(dir,{now:()=>wall});
  bindings();
  await import('../src/ui/app.mjs?reopened');
  await click('04 Customer Service');
  await click('Open latest receipt');
  await until(()=>has('docs/quick-start.md: found'),'restored draft check');
});

test('the Night Shift panel approves a nightly series, lists every night and cancels the rest together', async (t)=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-2d-ui-'));
  const wall=Date.now(), mall=new Mall(dir,{now:()=>wall}), sent=[];
  keepGlobals(t,'window','document');
  t.after(()=>{ mall.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.mall={call:async(name,...args)=>{sent.push([name,...args]);return mall[name](...args);}};
  const queued=()=>mall.jobs().filter((j)=>j.status==='queued').sort((a,b)=>a.due-b.due);
  const shown=(id)=>document.getElementById(id).textContent;
  const buttons=(start)=>[...document.querySelectorAll('button')].filter((b)=>b.textContent.startsWith(start));
  await import('../src/ui/app.mjs?series');
  await click('Enter Atrium');
  await click('Visit storefront');
  await click('Claim sample');
  await click('Go to Arcade QA');

  const repeat=await until(()=>document.getElementById('night-repeat'),'the nights picker');
  assert.deepEqual([...repeat.querySelectorAll('option')].map((o)=>o.value),['2','3','4','5','6','7']);
  assert.equal(repeat.getAttribute('aria-label'),'Number of nights in a row');
  repeat.querySelector('option[value="3"]').selected=true;
  repeat.dispatchEvent(new window.Event('change'));
  const start=new Date(wall+120000);
  document.getElementById('night-when').value=new Date(start.getTime()-start.getTimezoneOffset()*60000).toISOString().slice(0,16);
  await click('Approve nightly Night Shift series');
  await until(()=>has('night 3 of 3'),'three queued nights in the renderer');
  const nights=queued(), series=nights[0].id;
  assert.equal(nights.length,3);
  assert.ok(nights.every((j)=>j.series===series));
  // One approval reached the kernel, with the count as a number.
  const request=sent.filter((c)=>c[0]==='schedule');
  assert.equal(request.length,1);
  assert.deepEqual(request[0][2],{due:nights[0].due,approved:true,nights:3});
  for(const k of [1,2,3]) assert.ok(has('nightly series #'+series+', night '+k+' of 3'),'night '+k);
  assert.equal(buttons('Cancel shift #').length,3);
  assert.equal(buttons('Cancel nightly series #').length,1);
  assert.equal(shown('hud-shifts'),'NIGHT SHIFTS QUEUED 3');
  assert.ok(shown('comms-log').includes('Nightly series queued'));
  assert.ok(shown('notice').includes('3 nights'));
  // The picker keeps the chosen count when the panel is redrawn.
  assert.equal(document.getElementById('night-repeat').value,'3');

  // One night can be dropped by itself; the series button then takes the rest and nothing else.
  await click('Cancel shift #'+nights[1].id);
  await until(()=>queued().length===2&&buttons('Cancel shift #').length===2,'one night cancelled alone');
  assert.equal(buttons('Cancel nightly series #').length,1);
  await click('Cancel nightly series #'+series);
  await until(()=>queued().length===0&&buttons('Cancel nightly series #').length===0,'the rest of the series cancelled');
  assert.equal(buttons('Cancel shift #').length,0);
  assert.equal(shown('hud-shifts'),'NIGHT SHIFTS QUEUED 0');
  assert.ok(shown('comms-log').includes('Nightly series cancelled'));
  assert.ok(shown('notice').includes('2 queued nights'));
  assert.deepEqual(sent.filter((c)=>c[0]==='cancelSeries'),[['cancelSeries',series]]);
  assert.equal(mall.summary().receipts.length,0);

  // A full queue of twelve, from two series an hour apart: every queued night is on the panel, soonest first.
  const pick=async(count,minutes)=>{
    const picker=document.getElementById('night-repeat'), at=new Date(wall+minutes*60000);
    picker.querySelector('option[value="'+count+'"]').selected=true;
    picker.dispatchEvent(new window.Event('change'));
    document.getElementById('night-when').value=new Date(at.getTime()-at.getTimezoneOffset()*60000).toISOString().slice(0,16);
    await click('Approve nightly Night Shift series');
  };
  await pick(7,2);
  await until(()=>queued().length===7&&buttons('Cancel shift #').length===7,'a week of nights');
  await pick(5,62);
  await until(()=>queued().length===12&&buttons('Cancel shift #').length===12,'twelve queued nights on the panel');
  assert.deepEqual(buttons('Cancel shift #').map((b)=>Number(b.textContent.split('#')[1])),queued().map((j)=>j.id));
  assert.equal(new Set(queued().map((j)=>j.series)).size,2);
  assert.deepEqual(buttons('Cancel nightly series #').map((b)=>Number(b.textContent.split('#')[1])).sort((a,b)=>a-b),
    [...new Set(queued().map((j)=>j.series))].sort((a,b)=>a-b));
  assert.equal(shown('hud-shifts'),'NIGHT SHIFTS QUEUED 12');
  // The queue is full: one more is refused in words, and nothing is added.
  await pick(2,122);
  await until(()=>shown('notice').includes('limited to 12'),'the queue limit in the notice');
  assert.equal(queued().length,12);

  // With dispatch stopped, neither kind of shift can be approved from the panel.
  document.getElementById('stop').click();
  await until(()=>shown('hud-dispatch')==='DISPATCH STOPPED','dispatch stopped');
  for(const label of ['Approve one-time Night Shift','Approve nightly Night Shift series'])
    assert.ok(buttons(label)[0].hasAttribute('disabled'),label);
});

test('night ambience is decorative, never blocks clicks, and block sides follow the palette',async(t)=>{
  const {mix}=await import('../src/ui/map.mjs');
  assert.equal(mix('#000000','#ffffff',.5),'#808080');
  assert.equal(mix('#53756d','#53756d',.7),'#53756d');
  const {document}=parseHTML('<svg id="map"></svg>');
  useDocument(t,document);
  const root=document.querySelector('#map');
  drawMap(root,ROOMS.atrium.at,'atrium',{},()=>{});
  for(const key of ['night-light','dust-motes','ground']){
    const layer=root.querySelector('[data-scenery="'+key+'"]');
    assert.ok(layer,key);assert.equal(layer.getAttribute('pointer-events'),'none',key);
  }
  assert.ok(root.querySelector('pattern#ground-tufts'),'the colony stands on open ground');
  assert.ok(!root.innerHTML.includes('#243236'),'old teal side faces are gone');
  drawMap(root,[5,9],'atrium',{},()=>{});
  assert.ok(root.querySelector('#cursor'),'the cursor still draws when animate() is unavailable');
});

test('staff avatars stand at role posts while working, go home to the neighborhood when idle, and never block walking',async(t)=>{
  const {crewSpots}=await import('../src/ui/map.mjs');
  const crew=['Coordinator','Builder','Reviewer','Researcher','Builder'].map((role,i)=>({id:'p'+i,label:'Agent '+i,role,status:['active','blocked','review','queued','idle'][i]}));
  const spots=crewSpots(crew);
  assert.equal(spots.length,5);
  assert.equal(new Set(spots.map(([,p])=>p.join(':'))).size,5,'one agent per tile');
  for(const [m,p] of spots){
    assert.ok(!Object.values(ROOMS).some((r)=>r.at.join(':')===p.join(':')),'no agent stands on a room marker');
    if(m.status==='idle'){assert.ok(hoodOpen(...p)&&stationWorld().walkable(...p),'idle crew stand on an open, walkable neighborhood tile');continue;}
    assert.ok(accessible(...p));
  }
  const {document}=parseHTML('<svg id="map"></svg>');
  useDocument(t,document);
  const root=document.querySelector('#map');
  drawMap(root,ROOMS.atrium.at,'atrium',{},()=>{},null,crew);
  const drawn=[...root.querySelectorAll('[data-crew]')];
  assert.equal(drawn.length,5);
  assert.deepEqual(drawn.map((g)=>g.getAttribute('data-role')).sort(),['Builder','Builder','Coordinator','Researcher','Reviewer']);
  assert.ok(drawn.every((g)=>g.querySelector('.pixel-sprite')));
  assert.ok(walkPath(ROOMS.atrium.at,ROOMS.shop.at).length>0);
  drawMap(root,ROOMS.atrium.at,'atrium',{},()=>{},null,[]);
  assert.equal(root.querySelectorAll('[data-crew]').length,0,'removed profiles leave the floor');
});

test('no test in this file leaves its window or document behind',()=>{
  assert.equal(Object.hasOwn(globalThis,'document'),false);
  assert.equal(Object.hasOwn(globalThis,'window'),false);
});
