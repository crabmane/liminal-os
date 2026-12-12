import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {SIZE,HUB,createChunk,routeInChunk,expeditionStep,expeditionPanel} from '../src/ui/expedition.mjs';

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

test('walking crosses each boundary on the aligned gate and reverses back to the hub',()=>{
  for(const [out,back] of [['north','south'],['east','west'],['south','north'],['west','east']]){
    let p=HUB;
    for(let i=0;i<51;i++)p=expeditionStep('test world','a',p,out);
    assert.notDeepEqual(p.slice(0,2),[0,0]);
    for(let i=0;i<51;i++)p=expeditionStep('test world','a',p,back);
    assert.deepEqual(p,HUB);
  }
  assert.deepEqual(expeditionStep('a','b',[0,0,3,0],'east'),[0,0,3,0]);
  assert.deepEqual(expeditionStep('a','b',[4096,0,6,3],'east'),[4096,0,6,3]);
});

test('expedition UI crosses gates with buttons and always keeps 49 rendered tiles, then returns to hub',()=>{
  const {document}=parseHTML('<html><body></body></html>');
  globalThis.document=document;
  const node=(tag,label,attrs={})=>{
    const n=document.createElement(tag);
    if(label!=null)n.textContent=label;
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    return n;
  };
  function group(tag,...args){const el=node(tag);el.append(...args);return el;}
  const panel=expeditionPanel({
    node,button:(label,action)=>{const b=node('button',label);b.addEventListener('click',action);return b;},
    row:(...args)=>group('div',...args),text:(x)=>node('p',x),box:(...args)=>group('section',...args),
    seed:'rain',worldId:'test',
  });
  document.body.append(panel);
  const click=(name)=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name).click();
  assert.match(panel.textContent,/Atrium passage hub/);
  for(let i=0;i<20;i++)click('East');
  assert.match(panel.textContent,/wing 3, 0/);
  assert.equal(panel.querySelectorAll('[data-tile]').length,49);
  assert.equal(panel.querySelectorAll('[data-position="player"]').length,1);
  click('Return to passage hub');
  assert.match(panel.textContent,/Atrium passage hub\. Tile 4, 4/);
  const map=panel.querySelector('svg');
  const event=new document.defaultView.Event('keydown',{cancelable:true,bubbles:true});
  Object.defineProperty(event,'key',{value:'ArrowUp'});
  map.dispatchEvent(event);
  assert.match(panel.textContent,/Tile 4, 3/);
  assert.equal(event.defaultPrevented,true);
});
