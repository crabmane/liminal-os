import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import shift from '../src/core/shift.js';
import { ROOMS, accessible, walkPath } from '../src/ui/map.mjs';
const { Mall } = shift;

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
  let mall=new Mall(dir);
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
  assert.ok(has('Planned, not installed'));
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

  mall.close(); mall=new Mall(dir);
  bindings();
  await import('../src/ui/app.mjs?reopened');
  await click('04 Customer Service');
  await click('Open latest receipt');
  await until(()=>has('docs/quick-start.md: found'),'restored draft check');
});
