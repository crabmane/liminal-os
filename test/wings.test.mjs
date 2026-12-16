import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseHTML } from 'linkedom';
import layout from '../src/core/layout.js';
import shift from '../src/core/shift.js';
import { ROOMS } from '../src/ui/map.mjs';
import { inHood } from '../src/ui/neighborhood.mjs';
import { keepGlobals } from './dom.mjs';
import { removeLater } from './tempdir.js';
const {LayoutStore}=layout;
const {Mall}=shift;

function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-wings-'));
  removeLater(dir);
  return dir;
}

test('generated nook is isolated by world, seed and chunk and survives reopen',t=>{
  const dir=temp(t);
  const a=path.join(dir,'world-a'), b=path.join(dir,'world-b');
  const first=new LayoutStore(a), other=new LayoutStore(b);
  try {
    assert.equal(first.wingState('after-hours',[-3,2]),'empty');
    assert.equal(first.wingSet('after-hours',[-3,2],'lamp'),'lamp');
    assert.equal(first.wingSet('after-hours',[1,-2],'sofa'),'sofa');
    assert.equal(other.wingState('after-hours',[-3,2]),'empty');
    first.seed('daylight');
    assert.equal(first.wingState('daylight',[-3,2]),'empty');
    assert.throws(()=>first.wingSet('after-hours',[-3,2],'plant'),/seed changed/);
    assert.equal(first.wingSet('daylight',[-3,2],'terminal'),'terminal');
    for(const coords of [[0,0],[-1,2],[-2,1],[4097,1],[1.1,0],['1',0],[,1],[-2,-1,3],{x:1,y:2},null])
      assert.throws(()=>first.wingSet('daylight',coords,'plant'),/supported passage/);
    assert.throws(()=>first.wingSet('daylight',[-3,2],'script'),/listed passage furnishing/);
    assert.equal(first.wingState('daylight',[-3,2]),'terminal');
    first.undo();
    assert.equal(first.wingState('after-hours',[-3,2]),'lamp');
  }finally{first.close();other.close();}

  const reopened=new LayoutStore(a);
  try{
    assert.equal(reopened.wingState('after-hours',[-3,2]),'lamp');
    assert.equal(reopened.wingState('after-hours',[1,-2]),'sofa');
    assert.equal(reopened.wingSet('after-hours',[-3,2],'empty'),'empty');
    assert.equal(reopened.wingState('after-hours',[-3,2]),'empty');
    reopened.seed('daylight');
    assert.equal(reopened.wingState('daylight',[-3,2]),'terminal');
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

// Bulk nook editing (M4). A block is every wing within `r` of a centre wing, hub excluded.
const block=(cx,cy,r=1)=>{
  const out=[];
  for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++)if(x||y)out.push([x,y]);
  return out;
};
const held=(store,seed,list)=>list.map(coords=>store.wingState(seed,coords));

test('one bulk change furnishes a whole block of nooks and reports exactly what changed',t=>{
  const store=new LayoutStore(temp(t));
  try{
    assert.deepEqual(store.wingOverview('after-hours'),{here:0,total:0,limit:256,undo:0});
    store.wingSet('after-hours',[2,1],'lamp');   // already a lamp, so not a change
    store.wingSet('after-hours',[3,1],'sofa');
    const nine=block(2,1);
    assert.equal(nine.length,9);
    const result=store.wingSetMany('after-hours',nine,'lamp');
    assert.deepEqual(result.changed,nine.filter(([x,y])=>!(x===2&&y===1)).map(([x,y])=>[x,y,'lamp']),'in the order asked, without the nook that already matched');
    assert.deepEqual([result.here,result.total,result.limit,result.undo],[9,9,256,8]);
    assert.deepEqual(held(store,'after-hours',nine),Array(9).fill('lamp'));
    assert.equal(store.wingState('after-hours',[4,1]),'empty','nothing outside the block is touched');
    // The same change again is a change of nothing, and it keeps the earlier undo.
    const again=store.wingSetMany('after-hours',nine,'lamp');
    assert.deepEqual([again.changed,again.total,again.undo],[[],9,8]);
    // Empty clears a block the same way, and a block may be as large as 5 x 5.
    const cleared=store.wingSetMany('after-hours',[[1,0],[2,0]],'empty');
    assert.deepEqual(cleared.changed,[[1,0,'empty'],[2,0,'empty']]);
    assert.deepEqual(store.wingOverview('after-hours'),{here:7,total:7,limit:256,undo:2});
    const wide=store.wingSetMany('after-hours',block(10,10,2),'plant');
    assert.equal(wide.changed.length,25);
    assert.deepEqual([wide.here,wide.total,wide.undo],[32,32,25]);
  }finally{store.close();}
});

test('a bulk nook change that is wrong anywhere changes nothing',t=>{
  const store=new LayoutStore(temp(t));
  try{
    store.wingSet('after-hours',[1,0],'sofa');
    store.wingSetMany('after-hours',[[7,7]],'plant');
    const state=()=>[held(store,'after-hours',[[1,0],[2,0],[7,7]]),store.wingOverview('after-hours')];
    const was=state();
    assert.deepEqual(was,[['sofa','empty','plant'],{here:2,total:2,limit:256,undo:1}]);
    for(const [list,item,message] of [
      [[[2,0],[0,0]],'lamp',/supported passage/],        // the hub keeps no nook
      [[[2,0],[4097,1]],'lamp',/supported passage/],
      [[[2,0],'3,0'],'lamp',/supported passage/],
      [[[2,0],,[3,0]],'lamp',/supported passage/],       // a hole in the list is not skipped
      [[[2,0],[3,0],[2,0]],'lamp',/each wing once/],
      [[],'lamp',/1 to 25 wings/],
      [Array.from({length:26},(_,i)=>[i+1,3]),'lamp',/1 to 25 wings/],
      ['2,0','lamp',/1 to 25 wings/],
      [null,'lamp',/1 to 25 wings/],
      [[[2,0]],'script',/listed passage furnishing/],
      [[[2,0]],undefined,/listed passage furnishing/],
    ])assert.throws(()=>store.wingSetMany('after-hours',list,item),message);
    for(const call of [
      ()=>store.wingSetMany('daylight',[[2,0]],'lamp'),
      ()=>store.wingClear('daylight'),
      ()=>store.wingUndo('daylight'),
      ()=>store.wingOverview('daylight'),
    ])assert.throws(call,/seed changed/);
    assert.throws(()=>store.wingOverview('../etc'),/layout seed/);
    assert.deepEqual(state(),was,'a refused change leaves the nooks, the counts and the undo as they were');
  }finally{store.close();}
});

test('a block that would pass the 256 nook limit is refused whole',t=>{
  const store=new LayoutStore(temp(t));
  try{
    for(let x=1;x<=250;x++)store.wingSet('after-hours',[x,0],'sofa');
    const nine=block(2,5);   // nine empty wings: 250 + 9 is over the limit
    assert.throws(()=>store.wingSetMany('after-hours',nine,'plant'),
      /can hold 256 furnished wings and has 250\. This change would add 9\. Clear some nooks or choose a smaller block\./);
    assert.equal(store.wingOverview('after-hours').total,250);
    assert.deepEqual(held(store,'after-hours',nine),Array(9).fill('empty'));
    assert.equal(store.wingSetMany('after-hours',nine.slice(0,6),'plant').total,256);
    // Changing nooks that are already furnished adds nothing, so it fits even when the world is full.
    const swapped=store.wingSetMany('after-hours',[[1,0],[2,0],[3,0]],'lamp');
    assert.deepEqual([swapped.changed.length,swapped.total],[3,256]);
    assert.throws(()=>store.wingSetMany('after-hours',[[4,0],[9,9]],'lamp'),/has 256\. This change would add 1\./);
    assert.equal(store.wingState('after-hours',[4,0]),'sofa','the nook that would have fitted is not changed either');
    // Emptying part of a block makes room in the same world.
    assert.equal(store.wingSetMany('after-hours',[[1,0],[2,0]],'empty').total,254);
    assert.equal(store.wingSetMany('after-hours',[[9,9],[9,8]],'lamp').total,256);
  }finally{store.close();}
});

test('the newest bulk nook change can be undone once, and the undo survives a restart',t=>{
  const dir=temp(t);
  let store=new LayoutStore(dir);
  try{
    store.wingSet('after-hours',[1,0],'sofa');
    store.wingSet('after-hours',[2,0],'plant');
    store.wingSetMany('after-hours',[[9,9]],'terminal');             // an older bulk change
    store.wingSetMany('after-hours',[[3,0],[2,0],[1,0]],'lamp');     // the newest one replaces its undo
    store.close();
    store=new LayoutStore(dir);
    assert.deepEqual(store.wingOverview('after-hours'),{here:4,total:4,limit:256,undo:3});
    const undone=store.wingUndo('after-hours');
    assert.deepEqual(undone.changed,[[1,0,'sofa'],[2,0,'plant'],[3,0,'empty']]);
    assert.deepEqual([undone.skipped,undone.here,undone.total,undone.undo],[0,3,3,0]);
    assert.deepEqual(held(store,'after-hours',[[1,0],[2,0],[3,0],[9,9]]),['sofa','plant','empty','terminal']);
    assert.throws(()=>store.wingUndo('after-hours'),/no bulk nook change to undo/);
    assert.deepEqual(held(store,'after-hours',[[1,0],[2,0],[3,0],[9,9]]),['sofa','plant','empty','terminal']);
  }finally{store.close();}
});

test('undo leaves alone any nook that was edited after the bulk change',t=>{
  const store=new LayoutStore(temp(t));
  try{
    store.wingSet('after-hours',[1,0],'sofa');
    store.wingSetMany('after-hours',[[1,0],[2,0],[3,0],[4,0]],'lamp');
    store.wingSet('after-hours',[2,0],'terminal');   // one nook changed by hand since
    store.wingSet('after-hours',[3,0],'empty');      // one emptied by hand since
    store.wingSet('after-hours',[4,0],'plant');      // one changed and then put back the way the block left it
    store.wingSet('after-hours',[4,0],'lamp');
    assert.equal(store.wingOverview('after-hours').undo,4,'saving one nook keeps the bulk undo');
    const undone=store.wingUndo('after-hours');
    assert.deepEqual(undone.changed,[[1,0,'sofa'],[4,0,'empty']]);
    assert.deepEqual([undone.skipped,undone.here,undone.undo],[2,2,0]);
    assert.deepEqual(held(store,'after-hours',[[1,0],[2,0],[3,0],[4,0]]),['sofa','terminal','empty','empty']);
  }finally{store.close();}
});

test('a nook saved where the Crew Neighborhood now stands is kept but not counted, cleared or offered',t=>{
  const store=new LayoutStore(temp(t));
  try{
    store.wingSet('after-hours',[1,0],'sofa');
    // A world furnished before the neighborhood existed.
    store.db.prepare('INSERT INTO wing_furnishing(seed,x,y,furnishing) VALUES (?,?,?,?)').run('after-hours',-1,2,'lamp');
    assert.deepEqual(store.wingOverview('after-hours'),{here:1,total:1,limit:256,undo:0});
    assert.throws(()=>store.wingState('after-hours',[-1,2]),/Crew Neighborhood keeps no nook/);
    assert.deepEqual(store.wingClear('after-hours').changed,[[1,0,'empty']]);
    assert.equal(store.db.prepare('SELECT furnishing FROM wing_furnishing WHERE x=-1 AND y=2').get().furnishing,'lamp');
  }finally{store.close();}
});

test('clearing a seed empties only that seed and can be undone',t=>{
  const store=new LayoutStore(temp(t));
  try{
    store.wingSet('after-hours',[1,0],'sofa');
    store.wingSet('after-hours',[-3,2],'lamp');
    store.seed('daylight');
    store.wingSet('daylight',[5,5],'terminal');
    store.wingSet('daylight',[1,0],'plant');
    const cleared=store.wingClear('daylight');
    assert.deepEqual(cleared.changed,[[1,0,'empty'],[5,5,'empty']]);
    assert.deepEqual([cleared.here,cleared.total,cleared.undo],[0,2,2]);
    assert.deepEqual(held(store,'daylight',[[1,0],[5,5]]),['empty','empty']);
    const twice=store.wingClear('daylight');
    assert.deepEqual([twice.changed,twice.undo],[[],2],'clearing an empty seed changes nothing and keeps the undo');
    // The other seed kept its nooks, and it has nothing of its own to undo.
    store.undo();
    assert.deepEqual(store.wingOverview('after-hours'),{here:2,total:2,limit:256,undo:0});
    assert.deepEqual(held(store,'after-hours',[[1,0],[-3,2]]),['sofa','lamp']);
    assert.throws(()=>store.wingUndo('after-hours'),/no bulk nook change to undo/);
    store.seed('daylight');
    const undone=store.wingUndo('daylight');
    assert.deepEqual(undone.changed,[[1,0,'plant'],[5,5,'terminal']]);
    assert.deepEqual([undone.skipped,undone.here,undone.total,undone.undo],[0,2,4,0]);
  }finally{store.close();}
});

test('an undo that would not fit under the limit is refused and kept for later',t=>{
  const store=new LayoutStore(temp(t));
  try{
    store.wingSetMany('after-hours',[[1,0],[2,0]],'lamp');
    store.wingClear('after-hours');
    store.seed('daylight');
    for(let x=1;x<=255;x++)store.wingSet('daylight',[x,0],'sofa');   // single saves never touch the bulk undo
    store.seed('after-hours');
    assert.deepEqual(store.wingOverview('after-hours'),{here:0,total:255,limit:256,undo:2});
    assert.throws(()=>store.wingUndo('after-hours'),/can hold 256 furnished wings and has 255\. Undo would add 2\. Clear some nooks first\./);
    assert.deepEqual(store.wingOverview('after-hours'),{here:0,total:255,limit:256,undo:2});
    assert.deepEqual(held(store,'after-hours',[[1,0],[2,0]]),['empty','empty']);
    store.seed('daylight');
    store.wingSet('daylight',[1,0],'empty');
    store.seed('after-hours');
    const undone=store.wingUndo('after-hours');
    assert.deepEqual([undone.changed,undone.total,undone.undo],[[[1,0,'lamp'],[2,0,'lamp']],256,0]);
  }finally{store.close();}
});

test('a bulk nook change that fails part way is rolled back whole',t=>{
  const dir=temp(t);
  const store=new LayoutStore(dir);
  // A second connection makes storage refuse one wing, the way a full disk would part way through.
  const raw=new DatabaseSync(path.join(dir,'housing.db'));
  try{
    store.wingSet('after-hours',[1,0],'sofa');
    store.wingSetMany('after-hours',[[8,8]],'plant');
    raw.exec(`CREATE TRIGGER refuse_third BEFORE INSERT ON wing_furnishing WHEN NEW.x=3
      BEGIN SELECT RAISE(ABORT,'storage refused the write'); END`);
    assert.throws(()=>store.wingSetMany('after-hours',[[1,0],[2,0],[3,0],[4,0]],'lamp'),/storage refused the write/);
    assert.deepEqual(held(store,'after-hours',[[1,0],[2,0],[3,0],[4,0],[8,8]]),['sofa','empty','empty','empty','plant']);
    assert.deepEqual(store.wingOverview('after-hours'),{here:2,total:2,limit:256,undo:1},'the earlier undo is still the one on offer');
    // The same holds for an undo that fails part way: nothing goes back and the undo is kept.
    raw.exec('DROP TRIGGER refuse_third');
    store.wingSetMany('after-hours',[[2,0],[3,0]],'lamp');
    store.wingClear('after-hours');
    raw.exec(`CREATE TRIGGER refuse_third BEFORE INSERT ON wing_furnishing WHEN NEW.x=3
      BEGIN SELECT RAISE(ABORT,'storage refused the write'); END`);
    assert.throws(()=>store.wingUndo('after-hours'),/storage refused the write/);
    assert.deepEqual(store.wingOverview('after-hours'),{here:0,total:0,limit:256,undo:4});
    raw.exec('DROP TRIGGER refuse_third');
    assert.equal(store.wingUndo('after-hours').changed.length,4);
    assert.deepEqual(held(store,'after-hours',[[1,0],[2,0],[3,0],[8,8]]),['sofa','lamp','lamp','plant']);
  }finally{raw.close();store.close();}
});

test('a profile from before bulk nook editing keeps its nooks and gains the undo',t=>{
  const dir=temp(t);
  const first=new LayoutStore(dir);
  first.wingSet('after-hours',[1,0],'sofa');
  first.close();
  const raw=new DatabaseSync(path.join(dir,'housing.db'));
  raw.exec('DROP TABLE wing_bulk_undo');
  raw.close();
  const store=new LayoutStore(dir);
  try{
    assert.deepEqual(store.wingOverview('after-hours'),{here:1,total:1,limit:256,undo:0});
    assert.deepEqual(store.wingSetMany('after-hours',[[1,0],[2,0]],'lamp').changed,[[1,0,'lamp'],[2,0,'lamp']]);
    assert.deepEqual(store.wingUndo('after-hours').changed,[[1,0,'sofa'],[2,0,'empty']]);
  }finally{store.close();}
});

test('the Passage Gate opens onto the same floor: walk into a wing, save a real prop and return to the same tile',async (t)=>{
  keepGlobals(t,'window','document');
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
        if(name==='wingsOverview')return layout.wingOverview(...args);
        throw Error('Unexpected IPC '+name);
      }
    };
    await import('../src/ui/app.mjs?wing-'+key);
    document.getElementById('map-toggle').click();   // the app opens on the colony map; the wings are on the local floor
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
  // A button that was just clicked does not swallow the map keys; the furnishing list keeps its own.
  const keyOn=(el,key)=>{
    const event=new window.Event('keydown',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'key',{value:key});
    el.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const saveButton=[...document.querySelectorAll('button')].find(b=>b.textContent==='Save wing nook');
  assert.equal(keyOn(saveButton,'ArrowRight'),true);
  assert.match(panel(),/wing 1, 0 · tile 2, 4\./);
  assert.equal(keyOn(select,'d'),false);
  assert.equal(keyOn(select,'ArrowDown'),false);
  assert.equal(keyOn(saveButton,'e'),false);
  assert.match(panel(),/wing 1, 0 · tile 2, 4\./);
  keyOn(saveButton,'ArrowLeft');
  assert.match(panel(),/wing 1, 0 · tile 1, 4\./);
  // WASD pans the camera and leaves the selection where it is.
  const stage=()=>map().querySelector('[data-layer="station"]').getAttribute('transform');
  const framed=stage();
  assert.equal(keyOn(saveButton,'d'),true);
  assert.notEqual(stage(),framed,'D pans the view');
  assert.match(panel(),/wing 1, 0 · tile 1, 4\./);
  keyOn(saveButton,'a');
  assert.equal(stage(),framed,'A pans it back');

  click('Return to the Atrium');
  assert.match(panel(),/Atrium/);
  assert.doesNotMatch(panel(),/Passage hub|wing 1, 0/);
  assert.equal(place(),'PIXEL EDITION / ATRIUM');
  // Keyboard entry at the threshold confirms the selection did not jump.
  press('e');
  assert.match(panel(),/Passage Gate/);
  assert.match(panel(),/Atrium · tile 12, 9\./);

  // A click on a deck tile selects it, and selecting past the atrium opens the console unasked.
  click('01 Atrium');
  assert.doesNotMatch(panel(),/After-hours passage/);
  tile([15,8]).dispatchEvent(new window.Event('click'));
  assert.match(panel(),/Passage hub · tile 4, 4\./);
  assert.equal(place(),'PIXEL EDITION / PASSAGE HUB');
  // The same arrow keys move the cursor on both sides of the gate; empty space beside the bridge is not a step.
  press('ArrowLeft');press('ArrowLeft');press('ArrowLeft');
  assert.match(panel(),/Passage hub · tile 1, 4\./);
  press('ArrowUp');
  assert.match(panel(),/Passage hub · tile 1, 4\./);
  press('ArrowLeft');
  assert.match(panel(),/Atrium · tile 12, 9\./);
  assert.equal(place(),'PIXEL EDITION / ATRIUM');
  press('ArrowRight');
  assert.match(panel(),/Passage hub · tile 1, 4\./);
  assert.equal(wingReads,1,'the hub has no nook to read');

  await start('reopened');
  enter();goEast();await pause();
  assert.ok(map().querySelector('[data-wing-nook="lamp"] path'));
  assert.equal(map().querySelectorAll('[data-tile]').length,144);
});

test('the wing console furnishes a block of nooks, clears a seed and undoes the newest bulk change',async (t)=>{
  keepGlobals(t,'window','document');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-wings-'));
  const mall=new Mall(dir), layout=new LayoutStore(dir);
  t.after(()=>{layout.close();mall.close();fs.rmSync(dir,{recursive:true,force:true});});
  const sent=[];
  const routes={wingFurnishing:'wingState',furnishWing:'wingSet',wingsOverview:'wingOverview',
    furnishWings:'wingSetMany',clearWings:'wingClear',undoWings:'wingUndo'};
  const start=async key=>{
    const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
    Object.assign(globalThis,{window,document:window.document});
    window.matchMedia=()=>({matches:true});
    window.mall={
      call:async(name)=>{assert.equal(name,'summary');return {...mall.summary(),worldId:'test-world',layout:layout.state()};},
      scopedCall:async(scope,name,...args)=>{
        assert.equal(scope,'test-world');
        assert.ok(Object.hasOwn(routes,name),'Unexpected IPC '+name);
        sent.push([name,...args]);
        return layout[routes[name]](...args);
      }
    };
    await import('../src/ui/app.mjs?bulk-'+key);
    document.getElementById('map-toggle').click();   // from the colony map to the local floor
    gate();
  };
  const gate=()=>map().querySelector('[data-tile="'+ROOMS.passage.at.join(':')+'"]').dispatchEvent(new window.Event('click'));
  const find=label=>[...document.querySelectorAll('button')].find(b=>b.textContent===label);
  const click=label=>{assert.ok(find(label),label);find(label).click();};
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
  const map=()=>document.getElementById('mall-map');
  const bulk=()=>document.getElementById('nook-bulk');
  const says=()=>[...bulk().querySelectorAll('p')].map(p=>p.textContent);
  const prop=()=>document.getElementById('expedition-prop');
  const reach=()=>document.getElementById('nook-reach');
  const pick=(select,value)=>{
    select.querySelector('option[value="'+value+'"]').selected=true;
    select.dispatchEvent(new window.Event('change'));
  };
  const calls=name=>sent.filter(call=>call[0]===name);
  // Every wing of the block that the map has built shows the furnishing, and no other wing shows one.
  const drawn=()=>[...map().querySelectorAll('[data-wing-nook]')].map(g=>g.getAttribute('data-wing')+'='+g.getAttribute('data-wing-nook')).sort();
  const built=list=>list.filter(([x,y])=>map().querySelector('g[data-wing="'+x+':'+y+'"]:not([data-wing-nook])'));
  const goEast=()=>{for(let i=0;i<8;i++)click('East');};
  const NINE=block(1,0), WIDE=block(1,0,2).filter(([x,y])=>(x>=0||y>=1)&&!inHood(x,y));  // the neighborhood keeps no nook
  assert.deepEqual([NINE.length,WIDE.length],[8,19],'the hub is in the first block; three wings behind the dome and two neighborhood slots are missing from the second');

  await start('first');
  assert.equal(bulk().hasAttribute('hidden'),true,'bulk editing is offered inside a wing, not in the atrium');
  assert.equal(calls('wingsOverview').length,0);
  goEast();
  assert.equal(find('Furnish the block').disabled,true,'not while this wing\'s own nook is still being read');
  await pause();
  assert.match(document.getElementById('panel').textContent,/wing 1, 0/);
  assert.equal(bulk().hasAttribute('hidden'),false);
  assert.deepEqual([...reach().querySelectorAll('option')].map(o=>o.value),['1','2']);
  assert.equal(reach().getAttribute('aria-label'),'Block of wings to furnish');
  assert.equal(calls('wingsOverview').length,1);
  assert.ok(says().includes('Furnished nooks: 0 in this seed, 0 in this world. One world holds 256.'));
  assert.deepEqual([find('Furnish the block').disabled,find('Clear every nook in this seed').disabled,find('Undo last bulk change').disabled],[false,true,true]);
  // Nothing to clear or undo yet: a press on a disabled button sends nothing.
  click('Clear every nook in this seed');click('Undo last bulk change');await pause();
  assert.deepEqual([calls('clearWings').length,calls('undoWings').length],[0,0]);

  // 3 x 3 around wing 1,0 with the furnishing chosen for this wing's own nook.
  pick(prop(),'plant');
  click('Furnish the block');
  assert.deepEqual([find('Furnish the block').disabled,find('Clear every nook in this seed').disabled,find('Undo last bulk change').disabled,reach().disabled],
    [true,true,true,true],'one bulk change at a time');
  click('Furnish the block');await pause();
  assert.deepEqual(calls('furnishWings'),[['furnishWings','after-hours',NINE,'plant']],'a second press while the first runs sends nothing');
  assert.deepEqual(held(layout,'after-hours',NINE),Array(8).fill('plant'));
  assert.ok(says().includes('Furnished 8 nooks with Fern.'));
  assert.ok(says().includes('Furnished nooks: 8 in this seed, 8 in this world. One world holds 256.'));
  assert.ok(built(NINE).length>=4&&built(NINE).some(([x,y])=>x===1&&y===0));
  assert.deepEqual(drawn(),built(NINE).map(([x,y])=>x+':'+y+'=plant').sort());
  assert.equal(prop().value,'plant');
  assert.deepEqual([find('Clear every nook in this seed').disabled,find('Undo last bulk change').disabled],[false,false]);
  // The same block again changes nothing and says so.
  click('Furnish the block');await pause();
  assert.ok(says().includes('Every nook in this block already holds Fern.'));
  assert.equal(layout.wingOverview('after-hours').undo,8);

  // One nook edited by hand, then a 5 x 5 block over the top of everything.
  pick(prop(),'lamp');
  click('Save wing nook');await pause();
  assert.equal(layout.wingState('after-hours',[1,0]),'lamp');
  assert.equal(calls('wingsOverview').length,2,'saving one nook recounts');
  pick(reach(),'2');pick(prop(),'sofa');
  click('Furnish the block');await pause();
  assert.deepEqual(calls('furnishWings')[2],['furnishWings','after-hours',WIDE,'sofa']);
  assert.ok(says().includes('Furnished 19 nooks with Settee.'));
  assert.ok(says().includes('Furnished nooks: 19 in this seed, 19 in this world. One world holds 256.'));
  assert.deepEqual(drawn(),built(WIDE).map(([x,y])=>x+':'+y+'=sofa').sort());
  click('Undo last bulk change');await pause();
  assert.ok(says().includes('Undid the last bulk change: 19 nooks put back.'));
  assert.deepEqual(held(layout,'after-hours',NINE),NINE.map(([x,y])=>x===1&&y===0?'lamp':'plant'));
  assert.equal(layout.wingOverview('after-hours').total,8);
  assert.deepEqual(drawn(),built(NINE).map(([x,y])=>x+':'+y+'='+(x===1&&y===0?'lamp':'plant')).sort());
  assert.equal(prop().value,'lamp','this wing\'s own nook shows what came back');
  assert.equal(find('Undo last bulk change').disabled,true,'one undo, no redo');

  // Clear the seed, then bring it back.
  click('Clear every nook in this seed');await pause();
  assert.ok(says().includes('Cleared 8 nooks in this seed.'));
  assert.ok(says().includes('Furnished nooks: 0 in this seed, 0 in this world. One world holds 256.'));
  assert.deepEqual(drawn(),[]);
  assert.equal(prop().value,'empty');
  assert.deepEqual([find('Clear every nook in this seed').disabled,find('Undo last bulk change').disabled],[true,false]);
  click('Undo last bulk change');await pause();
  assert.ok(says().includes('Undid the last bulk change: 8 nooks put back.'));
  assert.equal(layout.wingState('after-hours',[1,0]),'lamp');

  // Undo never overwrites a nook that was edited after the bulk change.
  pick(reach(),'1');pick(prop(),'terminal');
  click('Furnish the block');await pause();
  assert.ok(says().includes('Furnished 8 nooks with CRT terminal.'));
  pick(prop(),'sofa');
  click('Save wing nook');await pause();
  click('Undo last bulk change');await pause();
  assert.ok(says().includes('Undid the last bulk change: 7 nooks put back. 1 edited since was left alone.'));
  assert.deepEqual(held(layout,'after-hours',NINE),NINE.map(([x,y])=>x===1&&y===0?'sofa':'plant'));
  assert.equal(prop().value,'sofa');
  // Emptying a block uses the same button.
  pick(prop(),'empty');
  click('Furnish the block');await pause();
  assert.ok(says().includes('Emptied 8 nooks in this block.'));
  click('Furnish the block');await pause();
  assert.ok(says().includes('Every nook in this block is already empty.'));
  click('Undo last bulk change');await pause();
  assert.equal(layout.wingOverview('after-hours').total,8);

  // A block that would pass the world's limit is refused whole, and the panel says why.
  for(let x=1;x<=242;x++)layout.wingSet('after-hours',[x,50],'sofa');
  pick(reach(),'2');pick(prop(),'plant');
  const before=held(layout,'after-hours',WIDE);
  click('Furnish the block');await pause();
  assert.ok(says().some(line=>/can hold 256 furnished wings and has 250\. This change would add 11\./.test(line)),says().join(' | '));
  assert.deepEqual(held(layout,'after-hours',WIDE),before);
  assert.equal(find('Furnish the block').disabled,false,'the panel is usable again after a refusal');

  // The list of blocks keeps its own keys; a bulk button does not swallow the walking keys.
  const keyOn=(el,key)=>{
    const event=new window.Event('keydown',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'key',{value:key});
    el.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(keyOn(reach(),'d'),false);
  assert.match(document.getElementById('panel').textContent,/wing 1, 0 · tile 1, 4\./);

  // The newest bulk change is still on offer after the app is closed and opened again.
  pick(reach(),'1');pick(prop(),'lamp');
  click('Furnish the block');await pause();
  assert.ok(says().includes('Furnished 8 nooks with Reading lamp.'));
  await start('reopened');
  goEast();await pause();
  assert.equal(find('Undo last bulk change').disabled,false);
  assert.ok(says().includes('Furnished nooks: 250 in this seed, 250 in this world. One world holds 256.'));
  click('Undo last bulk change');await pause();
  assert.ok(says().includes('Undid the last bulk change: 8 nooks put back.'));
  assert.deepEqual(held(layout,'after-hours',NINE),NINE.map(([x,y])=>x===1&&y===0?'sofa':'plant'));
  // Leaving the wings takes the bulk controls away: gone with the console, and hidden when the gate is opened from the atrium.
  click('Return to the Atrium');
  assert.equal(bulk(),null);
  gate();
  assert.match(document.getElementById('panel').textContent,/Passage Gate/);
  assert.equal(bulk().hasAttribute('hidden'),true);
});

test('no test in this file leaves its window or document behind',()=>{
  assert.equal(Object.hasOwn(globalThis,'document'),false);
  assert.equal(Object.hasOwn(globalThis,'window'),false);
});
