import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseHTML} from 'linkedom';
import {SIZE,createChunk,routeInChunk} from '../src/ui/expedition.mjs';
import {openWorld,tileOf,locate} from '../src/ui/world.mjs';
import {ROOMS,accessible} from '../src/ui/map.mjs';
import {wingConsole} from '../src/ui/wing-console.mjs';
import { useDocument } from './dom.mjs';

const gates=[[3,0],[6,3],[3,6],[0,3]];
test('seeded chunks change appearance deterministically and every open tile reaches all four aligned gates',()=>{
  const signatures=new Set();
  for(const seed of ['rain','after-hours','metro','1','fern','mosaic']){
    for(const [cx,cy] of [[0,0],[2,-3],[-6,9]]){
      const chunk=createChunk(seed,cx,cy,'world-test');
      assert.deepEqual(createChunk(seed,cx,cy,'world-test'),chunk);
      assert.equal(chunk.grid.length,SIZE);
      signatures.add(JSON.stringify(chunk.grid));
      for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(chunk.grid[y][x]){
        for(const gate of gates){
          if(x!==gate[0]||y!==gate[1])assert.deepEqual(routeInChunk(chunk,[x,y],gate).at(-1),gate);
        }
      }
    }
  }
  assert.ok(signatures.size>=12);
});

test('the wing fixture shared with the Godot edition is what this generator draws',()=>{
  // editions/godot/tests/wings_smoke.gd holds the Godot port to the same file, so both editions
  // draw the same deck and district for the same seed and place.
  const fixture=JSON.parse(readFileSync(new URL('../editions/godot/tests/fixtures/wings-parity.json',import.meta.url),'utf8'));
  assert.ok(fixture.wings.length>=40);
  const districts=new Set();
  for(const {seed,cx,cy,rows,district} of fixture.wings){
    const chunk=createChunk(seed,cx,cy,fixture.world);
    assert.deepEqual(chunk.grid.map((row)=>row.map((open)=>open?'1':'0').join('')),rows,`${seed} ${cx},${cy}`);
    assert.equal(chunk.district,district,`${seed} ${cx},${cy}`);
    districts.add(district);
  }
  assert.ok(districts.size>=8&&districts.has('hidden'));
});

test('walking crosses each wing boundary on the aligned gate and reverses back to the hub',()=>{
  const world=openWorld({seed:'test world',worldId:'a',atrium:accessible});
  const hub=tileOf(0,0,3,3);
  const walk=(from,[dx,dy],steps)=>{
    let p=from;
    for(let i=0;i<steps;i++){const q=[p[0]+dx,p[1]+dy];if(world.walkable(...q))p=q;}
    return p;
  };
  for(const [out,back] of [[[0,-1],[0,1]],[[1,0],[-1,0]],[[0,1],[0,-1]]]){
    const far=walk(hub,out,51);
    assert.deepEqual(far,[hub[0]+51*out[0],hub[1]+51*out[1]],'nothing blocks a gate line');
    const at=locate(...far);
    assert.notDeepEqual([at.cx,at.cy],[0,0]);
    assert.deepEqual(walk(far,back,51),hub);
  }
  // West of the hub is the atrium: the gate line runs straight onto the Passage Gate tile.
  assert.deepEqual(walk(hub,[-1,0],4),ROOMS.passage.at);
  // A wall beside a gate and the edge of the supported map both stop a step.
  assert.equal(world.walkable(...tileOf(0,0,4,0)),false);
  assert.equal(world.walkable(...tileOf(4096,0,6,3)),true);
  assert.equal(world.walkable(...tileOf(4097,0,0,3)),false);
});

test('wing console walks the open station with buttons, reads each nook once per visit and returns home',async(t)=>{
  const {document}=parseHTML('<html><body></body></html>');
  useDocument(t,document);
  const node=(tag,label,attrs={})=>{
    const n=document.createElement(tag);
    if(label!=null)n.textContent=label;
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    return n;
  };
  function group(tag,...args){const el=node(tag);el.append(...args);return el;}
  const world=openWorld({seed:'rain',worldId:'test',atrium:accessible});
  let pos=tileOf(0,0,3,3), homes=0;
  const reads=[], saves=[], shown=[];
  const ui=wingConsole({
    node,button:(label,action)=>{const b=node('button',label);b.addEventListener('click',action);return b;},
    row:(...args)=>group('div',...args),text:(x)=>node('p',x),box:(...args)=>group('section',...args),
    world,
    step:(dx,dy)=>{const q=[pos[0]+dx,pos[1]+dy];if(world.walkable(...q)){pos=q;ui.update(pos);}},
    home:()=>{homes++;pos=[...ROOMS.passage.at];ui.update(pos);},
    loadFurnishing:async(seed,coords)=>{reads.push([seed,...coords]);return 'plant';},
    saveFurnishing:async(seed,coords,item)=>{saves.push([seed,...coords,item]);return item;},
    onNook:(cx,cy,item)=>shown.push([cx,cy,item]),
  });
  const panel=ui.element;
  document.body.append(panel);ui.update(pos);
  const click=(name)=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name).click();
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  const editor=()=>panel.querySelector('#expedition-prop').closest('section');
  assert.match(panel.textContent,/Passage hub · tile 4, 4\./);
  assert.equal(editor().hidden,true,'the hub has no nook');
  for(let i=0;i<20;i++)click('East');
  assert.match(panel.textContent,/wing 3, 0 · tile 3, 4\./);
  assert.deepEqual(reads,[['rain',1,0],['rain',2,0],['rain',3,0]],'one storage read per wing entered');
  await tick();
  const select=panel.querySelector('#expedition-prop');
  assert.equal(editor().hidden,false);
  assert.equal(select.disabled,false);
  assert.equal(select.value,'plant');
  assert.match(panel.textContent,/Current furnishing: Fern\./);
  // Only the wing the walker still stands in reaches the editor, but every read reaches the map.
  assert.deepEqual(shown,[[1,0,'plant'],[2,0,'plant'],[3,0,'plant']]);
  select.querySelector('option[value="lamp"]').selected=true;
  click('Save wing nook');
  await tick();
  assert.deepEqual(saves,[['rain',3,0,'lamp']]);
  assert.deepEqual(shown.at(-1),[3,0,'lamp']);
  assert.match(panel.textContent,/Saved in this world and seed\./);
  click('West');click('East');
  assert.equal(reads.length,3,'moving within a wing does not read storage again');
  click('Return to the Atrium');
  assert.equal(homes,1);
  assert.match(panel.textContent,/Atrium · tile 12, 9\./);
  assert.equal(editor().hidden,true);
  // A wall is not a step: the tile north of the gate tile's eastern neighbour is empty space.
  click('East');
  assert.match(panel.textContent,/Passage hub · tile 1, 4\./);
  click('North');
  assert.match(panel.textContent,/Passage hub · tile 1, 4\./);
});

test('the nook editor is never left locked: not by leaving a wing mid-load, and not by a read that fails',async(t)=>{
  const document=useDocument(t,parseHTML('<html><body></body></html>').document);
  const node=(tag,label,attrs={})=>{
    const n=document.createElement(tag);
    if(label!=null)n.textContent=label;
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    return n;
  };
  function group(tag,...args){const el=node(tag);el.append(...args);return el;}
  const world=openWorld({seed:'rain',worldId:'test',atrium:accessible});
  const pending=[];
  const ui=wingConsole({
    node,button:(label,action)=>{const b=node('button',label);b.addEventListener('click',action);return b;},
    row:(...args)=>group('div',...args),text:(x)=>node('p',x),box:(...args)=>group('section',...args),
    world,step:()=>{},home:()=>{},
    loadFurnishing:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),
    saveFurnishing:async(seed,coords,item)=>item,
  });
  document.body.append(ui.element);
  const select=ui.element.querySelector('#expedition-prop');
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  ui.update(tileOf(1,0,3,3));
  assert.equal(select.disabled,true,'locked while the nook loads');
  ui.update(tileOf(0,0,3,3));
  assert.equal(select.disabled,false,'leaving the wings mid-load unlocks the editor');
  pending[0].resolve('plant');await tick();
  assert.equal(select.disabled,false,'the dropped read does not lock it again');
  ui.update(tileOf(2,0,3,3));
  pending[1].reject(new Error('The nook could not be read.'));await tick();
  assert.match(ui.element.textContent,/The nook could not be read\./);
  assert.equal(select.disabled,false,'a failed read leaves the editor usable');
  assert.equal(ui.element.querySelector('button').disabled,false);
  const save=[...ui.element.querySelectorAll('button')].find(b=>b.textContent==='Save wing nook');
  assert.equal(save.disabled,false,'Save works again after a failed read');
});

test('no test in this file leaves its document behind',()=>assert.equal(Object.hasOwn(globalThis,'document'),false));
