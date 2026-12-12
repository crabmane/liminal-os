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

test('main mall floor gate enters the generated canvas, saves a real prop and returns to the same tile',async t=>{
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
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
  const goEast=()=>{for(let i=0;i<4;i++)click('East');};
  const host=()=>document.getElementById('expedition-world');
  const enter=()=>{
    document.querySelector('#mall-map [data-tile="'+ROOMS.passage.at.join(':')+'"]').dispatchEvent(new window.Event('click'));
    assert.equal(document.getElementById('mall-map').hasAttribute('hidden'),true);
    assert.equal(host().hidden,false);
    assert.equal(host().querySelectorAll('[data-tile]').length,49);
    assert.ok(host().querySelector('[data-atrium-portal]'));
  };

  await start('initial');
  enter();goEast();await pause();
  assert.equal(wingReads,1);
  assert.match(document.getElementById('panel').textContent,/wing 1, 0/);
  const select=document.getElementById('expedition-prop');
  assert.equal(select.disabled,false);
  select.querySelector('option[value="lamp"]').selected=true;
  click('Save wing nook');
  await pause();
  assert.equal(layout.wingState('after-hours',[1,0]),'lamp');
  const nook=host().querySelector('[data-wing-nook="lamp"]');
  assert.ok(nook?.querySelector('path'));
  click('East');click('West');
  assert.equal(wingReads,1,'moving within a wing does not read storage again');

  click('Return to passage hub');click('Step through Passage Gate to atrium');
  assert.equal(host().hidden,true);
  assert.equal(document.getElementById('mall-map').hasAttribute('hidden'),false);
  assert.match(document.getElementById('panel').textContent,/Atrium/);
  // Keyboard entry at the threshold confirms the atrium actor did not teleport.
  const event=new window.Event('keydown',{bubbles:true,cancelable:true});
  Object.defineProperty(event,'key',{value:'e'});
  window.dispatchEvent(event);
  assert.equal(host().hidden,false);

  await start('reopened');
  enter();goEast();await pause();
  assert.ok(host().querySelector('[data-wing-nook="lamp"] path'));
  assert.equal(host().querySelectorAll('[data-tile]').length,49);
});
