import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import layout from '../src/core/layout.js';
import { ROOMS, HOUSING_SLOTS, accessible, walkPath, drawMap } from '../src/ui/map.mjs';
import { layoutPanel } from '../src/ui/layout-panel.mjs';
import { useDocument } from './dom.mjs';
const { LayoutStore, generateLayout, parseLayout } = layout;

test('all expanded districts have an independent four-way return route to the atrium', () => {
  for (const wing of ['garden','archive','transit','residence']) {
    for (const [from,to] of [[ROOMS.atrium.at,ROOMS[wing].at],[ROOMS[wing].at,ROOMS.atrium.at]]) {
      const steps=walkPath(from,to);
      assert.deepEqual(steps.at(-1),to);
      assert.ok(steps.every((p,i)=>accessible(...p) &&
        p.reduce((n,coord,j)=>n+Math.abs(coord-(steps[i-1]??from)[j]),0)===1));
    }
  }
  for (const slot of Object.values(HOUSING_SLOTS)) assert.equal(accessible(...slot),false);
});

test('housing seed, import, edits and undo persist across process restarts', (t) => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-housing-test-'));
  let store=new LayoutStore(dir);
  t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});});
  const stock=store.export();
  const generated=generateLayout('Rain 1');
  assert.deepEqual(generateLayout('Rain 1'),generated);
  assert.notDeepEqual(generateLayout('Rain 2').rooms,generated.rooms);
  assert.deepEqual(parseLayout((store.seed('Rain 1'),store.export())),generated);
  const replacement=generated.rooms.b==='sofa'?'lamp':'sofa';
  const edited=store.set('b',replacement);
  assert.equal(edited.rooms.b,replacement);
  assert.equal(edited.canUndo,true);
  const exported=store.export();
  store.close();
  store=new LayoutStore(dir);
  assert.equal(store.export(),exported);
  assert.equal(store.undo().rooms.b,generated.rooms.b);
  assert.equal(store.undo().canUndo,false);
  assert.equal(store.export(),stock);
  store.import(exported);
  assert.equal(store.export(),exported);
});

test('malformed and out-of-bounds housing writes are rejected without mutating history', (t) => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-layout-security-'));
  const store=new LayoutStore(dir);
  t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});});
  const prior=store.export();
  const prototype='{"version":1,"seed":"cool","rooms":{"a":"lamp","b":"sofa","c":"plant","__proto__":"terminal"}}';
  const otherKey='{"version":1,"seed":"cool","rooms":{"a":"lamp","b":"sofa","c":"plant","d":"terminal"},"file":"/etc/passwd"}';
  for (const input of ['{', JSON.stringify({version:2}), ' '.repeat(2049), prototype, otherKey, null]) {
    assert.throws(()=>store.import(input));
  }
  assert.throws(()=>store.set('__proto__','sofa'));
  assert.throws(()=>store.set('a','../../app'));
  assert.throws(()=>store.set('a',{type:'lamp'}));
  assert.throws(()=>store.seed('<svg onload=print()>'));
  assert.equal(store.export(),prior);
  assert.equal(store.state().canUndo,false);
  store.undo();
  assert.equal(store.export(),prior);
});

test('housing renderer updates the exact reserved prop without recreating floor tiles',(t)=>{
  const {document}=parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t,document);
  const canvas=document.getElementById('map');
  const start={rooms:{a:'lamp',b:'empty',c:'plant',d:'terminal'}};
  drawMap(canvas,ROOMS.residence.at,'residence',{},()=>{}, start);
  const floor=canvas.querySelector('.tile');
  assert.equal(canvas.querySelector('[data-slot="a"] [data-sprite]').getAttribute('data-sprite'),'lamp');
  drawMap(canvas,ROOMS.residence.at,'residence',{},()=>{}, {rooms:{...start.rooms,a:'sofa'}});
  assert.equal(canvas.querySelector('.tile'),floor);
  assert.equal(canvas.querySelector('[data-slot="a"] [data-sprite]').getAttribute('data-sprite'),'sofa');
});

test('housing panel renders real imported state and exports the same layout without writes',async()=>{
  const {document}=parseHTML('<html><body></body></html>');
  const node=(tag,label,attrs={})=>{
    const el=document.createElement(tag);
    if(label!=null)el.textContent=label;
    for(const [k,v] of Object.entries(attrs))if(v!==false&&v!=null)el.setAttribute(k,v);
    return el;
  };
  const group=(tag,...contents)=>{const el=node(tag);el.append(...contents);return el;};
  const calls=[];
  const generated=generateLayout('local test');
  const panel=layoutPanel({
    call:async(name)=>{calls.push(name);return name==='layoutState'?generated:JSON.stringify(generated);},
    act:(f)=>f(),say:(msg)=>{throw Error(msg);},node,
    button:(label,fn)=>{const b=node('button',label);b.addEventListener('click',fn);return b;},
    row:(...nodes)=>group('div',...nodes),text:(label)=>node('p',label),box:(...nodes)=>group('article',...nodes),room:'residence',
  });
  document.body.append(panel);
  await new Promise((resolve)=>setTimeout(resolve,5));
  assert.equal(panel.querySelector('#layout-seed').value,'local test');
  assert.equal(panel.querySelectorAll('select').length,4);
  [...panel.querySelectorAll('button')].find((b)=>b.textContent==='Show export JSON').click();
  await new Promise((resolve)=>setTimeout(resolve,5));
  assert.deepEqual(parseLayout(panel.querySelector('textarea').value),generated);
  assert.deepEqual(calls,['layoutState','layoutExport']);
});

test('no test in this file leaves its document behind',()=>assert.equal(Object.hasOwn(globalThis,'document'),false));
