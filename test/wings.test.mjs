import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import layout from '../src/core/layout.js';
import shift from '../src/core/shift.js';
import { ROOMS } from '../src/ui/map.mjs';
const {LayoutStore}=layout;
const {Mall}=shift;

function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-wings-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('generated nook is isolated by world, seed and chunk and survives reopen',t=>{
  const dir=temp(t);
  const a=path.join(dir,'world-a'), b=path.join(dir,'world-b');
  const first=new LayoutStore(a), other=new LayoutStore(b);
  try {
    assert.equal(first.wingState('after-hours',[-1,2]),'empty');
    assert.equal(first.wingSet('after-hours',[-1,2],'lamp'),'lamp');
    assert.equal(first.wingSet('after-hours',[1,-2],'sofa'),'sofa');
    assert.equal(other.wingState('after-hours',[-1,2]),'empty');
    first.seed('daylight');
    assert.equal(first.wingState('daylight',[-1,2]),'empty');
    assert.throws(()=>first.wingSet('after-hours',[-1,2],'plant'),/seed changed/);
    assert.equal(first.wingSet('daylight',[-1,2],'terminal'),'terminal');
    for(const coords of [[0,0],[4097,1],[1.1,0],['1',0],[,1],[-2,-1,3],{x:1,y:2},null])
      assert.throws(()=>first.wingSet('daylight',coords,'plant'),/supported passage/);
    assert.throws(()=>first.wingSet('daylight',[-1,2],'script'),/listed passage furnishing/);
    assert.equal(first.wingState('daylight',[-1,2]),'terminal');
    first.undo();
    assert.equal(first.wingState('after-hours',[-1,2]),'lamp');
  }finally{first.close();other.close();}

  const reopened=new LayoutStore(a);
  try{
    assert.equal(reopened.wingState('after-hours',[-1,2]),'lamp');
    assert.equal(reopened.wingState('after-hours',[1,-2]),'sofa');
    assert.equal(reopened.wingSet('after-hours',[-1,2],'empty'),'empty');
    assert.equal(reopened.wingState('after-hours',[-1,2]),'empty');
    reopened.seed('daylight');
    assert.equal(reopened.wingState('daylight',[-1,2]),'terminal');
  }finally{reopened.close();}
});

test('world furnishing limit accepts updates and can free a slot',t=>{
  const profile=new LayoutStore(temp(t));
  try{
    for(let x=1;x<=256;x++)profile.wingSet('after-hours',[x,0],'sofa');
    assert.throws(()=>profile.wingSet('after-hours',[257,0],'sofa'),/256 furnished wings/);
    assert.equal(profile.wingSet('after-hours',[256,0],'terminal'),'terminal');
    profile.wingSet('after-hours',[1,0],'empty');
    assert.equal(profile.wingSet('after-hours',[257,0],'lamp'),'lamp');
  }finally{profile.close();}
});

test('the Passage Gate opens onto the same floor: walk into a wing, save a real prop and return to the same tile',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-wings-'));
  const mall=new Mall(dir), layout=new LayoutStore(dir);
  t.after(()=>{layout.close();mall.close();fs.rmSync(dir,{recursive:true,force:true});});
  let wingReads=0;
  const start=async key=>{
    const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
    Object.assign(globalThis,{window,document:window.document});
    window.matchMedia=()=>({matches:true});
    const worldId='test-world';
    window.mall={
      call:async(name)=>{
        assert.equal(name,'summary');
        return {...mall.summary(),worldId,layout:layout.state()};
      },
      scopedCall:async(scope,name,...args)=>{
        assert.equal(scope,worldId);
        if(name==='wingFurnishing'){wingReads++;return layout.wingState(...args);}
        if(name==='furnishWing')return layout.wingSet(...args);
        throw Error('Unexpected IPC '+name);
      }
    };
    await import('../src/ui/app.mjs?wing-'+key);
  };
  const click=label=>{
    const btn=[...document.querySelectorAll('button')].find(b=>b.textContent===label);
    assert.ok(btn,label);btn.click();
  };
  const press=key=>{
    const event=new window.Event('keydown',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'key',{value:key});
    window.dispatchEvent(event);
  };
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
  const map=()=>document.getElementById('mall-map');
  const panel=()=>document.getElementById('panel').textContent;
  const place=()=>document.getElementById('floor-context').textContent;
  const tile=at=>map().querySelector('[data-world-tile="'+at.join(':')+'"]');
  // The gate tile is at the atrium's east edge, so eight steps east end on wing 1,0's own gate.
  const goEast=()=>{for(let i=0;i<8;i++)click('East');};
  const enter=()=>{
    map().querySelector('[data-tile="'+ROOMS.passage.at.join(':')+'"]').dispatchEvent(new window.Event('click'));
    assert.match(panel(),/Passage Gate/);
    assert.match(panel(),/Atrium · tile 12, 9\./,'opening the console does not move the walker');
    assert.equal(map().hasAttribute('hidden'),false,'the station map stays on screen');
    assert.equal(document.getElementById('expedition-world'),null,'there is no second canvas');
    assert.equal(map().querySelectorAll('[data-tile]').length,144);
    assert.ok(tile([ROOMS.passage.at[0]+1,ROOMS.passage.at[1]]),'the hub deck starts on the tile east of the gate');
  };

  await start('initial');
  assert.equal(place(),'PIXEL EDITION / ATRIUM');
  enter();goEast();await pause();
  assert.equal(wingReads,1);
  assert.match(panel(),/wing 1, 0/);
  assert.match(place(),/^PIXEL EDITION \/ [A-Z ]+ 1,0$/);
  const select=document.getElementById('expedition-prop');
  assert.equal(select.disabled,false);
  select.querySelector('option[value="lamp"]').selected=true;
  click('Save wing nook');
  await pause();
  assert.equal(layout.wingState('after-hours',[1,0]),'lamp');
  const nook=map().querySelector('[data-wing-nook="lamp"]');
  assert.ok(nook?.querySelector('path'));
  assert.equal(nook.getAttribute('data-wing'),'1:0');
  click('East');click('West');
  assert.equal(wingReads,1,'moving within a wing does not read storage again');
  // A button that was just clicked does not swallow the walking keys; the furnishing list keeps its own.
  const keyOn=(el,key)=>{
    const event=new window.Event('keydown',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'key',{value:key});
    el.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const saveButton=[...document.querySelectorAll('button')].find(b=>b.textContent==='Save wing nook');
  assert.equal(keyOn(saveButton,'d'),true);
  assert.match(panel(),/wing 1, 0 · tile 2, 4\./);
  assert.equal(keyOn(select,'d'),false);
  assert.equal(keyOn(select,'ArrowDown'),false);
  assert.equal(keyOn(saveButton,'e'),false);
  assert.match(panel(),/wing 1, 0 · tile 2, 4\./);
  keyOn(saveButton,'a');
  assert.match(panel(),/wing 1, 0 · tile 1, 4\./);

  click('Return to the Atrium');
  assert.match(panel(),/Atrium/);
  assert.doesNotMatch(panel(),/Passage hub|wing 1, 0/);
  assert.equal(place(),'PIXEL EDITION / ATRIUM');
  // Keyboard entry at the threshold confirms the atrium actor did not teleport.
  press('e');
  assert.match(panel(),/Passage Gate/);
  assert.match(panel(),/Atrium · tile 12, 9\./);

  // A click on a deck tile walks there, and stepping off the atrium opens the console unasked.
  click('01 Atrium');
  assert.doesNotMatch(panel(),/After-hours passage/);
  tile([15,8]).dispatchEvent(new window.Event('click'));
  assert.match(panel(),/Passage hub · tile 4, 4\./);
  assert.equal(place(),'PIXEL EDITION / PASSAGE HUB');
  // The same keys walk on both sides of the gate; empty space beside the bridge is not a step.
  press('a');press('ArrowLeft');press('A');
  assert.match(panel(),/Passage hub · tile 1, 4\./);
  press('w');
  assert.match(panel(),/Passage hub · tile 1, 4\./);
  press('a');
  assert.match(panel(),/Atrium · tile 12, 9\./);
  assert.equal(place(),'PIXEL EDITION / ATRIUM');
  press('d');
  assert.match(panel(),/Passage hub · tile 1, 4\./);
  assert.equal(wingReads,1,'the hub has no nook to read');

  await start('reopened');
  enter();goEast();await pause();
  assert.ok(map().querySelector('[data-wing-nook="lamp"] path'));
  assert.equal(map().querySelectorAll('[data-tile]').length,144);
});
