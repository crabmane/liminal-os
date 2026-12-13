import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import shift from '../src/core/shift.js';
import { ROOMS, accessible, walkPath, drawMap } from '../src/ui/map.mjs';
import { SPRITES, stamp } from '../src/ui/sprites.mjs';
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

test('decorative art preserves the tile grid and the real Passage Gate hit target',()=>{
  const {document,Event}=parseHTML('<svg id="map"></svg>');
  globalThis.document=document;
  const root=document.querySelector('#map'), calls=[];
  drawMap(root,ROOMS.atrium.at,'atrium',{},(...args)=>calls.push(args));
  assert.equal(root.querySelectorAll('[data-tile]').length,144);
  for(const key of ['rose-glass-vault','upper-gallery','dreamworld-banner','directory-kiosk','passage-arch','floor-glint'])
    assert.ok(root.querySelector('[data-scenery="'+key+'"]'),key);
  assert.equal(root.querySelector('.architecture').getAttribute('pointer-events'),'none');
  assert.ok(root.querySelectorAll('[data-scenery="floor-glint"]').length<60);
  const at=ROOMS.passage.at;
  root.querySelector('[data-tile="'+at.join(':')+'"]').dispatchEvent(new Event('click'));
  assert.deepEqual(calls,[[at,'passage']]);
});

test('map movement reuses the artwork and moves the pixel actor on the new tile', ()=>{
  const {window}=parseHTML('<html><body><svg id="map"></svg></body></html>');
  globalThis.document=window.document;
  const root=document.getElementById('map');
  drawMap(root,ROOMS.atrium.at,'atrium',{},()=>{});
  const tile=root.querySelector('.tile'), roof=root.querySelector('.architecture');
  const before=root.querySelector('#walker .pixel-sprite').innerHTML;
  drawMap(root,[5,9],'atrium',{},()=>{});
  assert.equal(root.querySelector('.tile'),tile);
  assert.equal(root.querySelector('.architecture'),roof);
  assert.notEqual(root.querySelector('#walker .pixel-sprite').innerHTML,before);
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

test('renderer controls drive a real check, ambiguity and the restored Outbox through a test bridge', async (t)=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-2d-ui-'));
  let wall=Date.now(), mall=new Mall(dir,{now:()=>wall});
  t.after(()=>{ mall.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  const bindings=()=>{
    const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
    Object.assign(globalThis,{window,document:window.document});
    window.mall={call:async(name,...args)=>name==='choose'?
      mall.run(mall.receipt(args[0]).project,true,args[0],args[1]):mall[name](...args)};
  };
  async function until(lookup, label){
    for(let i=0;i<50;i++){const found=lookup();if(found)return found;await new Promise((res)=>setTimeout(res,5));}
    assert.fail('Missing: '+label);
  }
  async function click(label){
    const b=await until(()=>[...document.querySelectorAll('button')].find((b)=>b.textContent===label),label);b.click();
  }
  const has=(s)=>document.querySelector('#panel').textContent.includes(s);
  bindings();
  await import('../src/ui/app.mjs?first');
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

test('night ambience is decorative, never blocks clicks, and block sides follow the palette',async()=>{
  const {mix}=await import('../src/ui/map.mjs');
  assert.equal(mix('#000000','#ffffff',.5),'#808080');
  assert.equal(mix('#53756d','#53756d',.7),'#53756d');
  const {document}=parseHTML('<svg id="map"></svg>');
  globalThis.document=document;
  const root=document.querySelector('#map');
  drawMap(root,ROOMS.atrium.at,'atrium',{},()=>{});
  for(const key of ['night-light','dust-motes','vignette']){
    const layer=root.querySelector('[data-scenery="'+key+'"]');
    assert.ok(layer,key);assert.equal(layer.getAttribute('pointer-events'),'none',key);
  }
  assert.ok(root.querySelectorAll('.star').length>20);
  assert.ok(!root.innerHTML.includes('#243236'),'old teal side faces are gone');
  drawMap(root,[5,9],'atrium',{},()=>{});
  assert.ok(root.querySelector('#walker'),'actor still draws when animate() is unavailable');
});

test('staff avatars stand at role posts with a status badge and never block walking',async()=>{
  const {crewSpots}=await import('../src/ui/map.mjs');
  const crew=['Coordinator','Builder','Reviewer','Researcher','Builder'].map((role,i)=>({id:'p'+i,label:'Agent '+i,role,status:['active','blocked','review','queued','idle'][i]}));
  const spots=crewSpots(crew);
  assert.equal(spots.length,5);
  assert.equal(new Set(spots.map(([,p])=>p.join(':'))).size,5,'one agent per tile');
  for(const [,p] of spots){assert.ok(accessible(...p));assert.ok(!Object.values(ROOMS).some((r)=>r.at.join(':')===p.join(':')));}
  const {document}=parseHTML('<svg id="map"></svg>');
  globalThis.document=document;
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
