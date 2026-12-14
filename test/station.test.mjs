import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

// The station shell must only show recorded state: lamps light for real sessions and real runs.
test('crew roster, standings and run lamp reflect kernel state and nothing else',async (t)=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  let release;
  const summary={worldLabel:'Test World',projects:[{id:'p1',label:'Sample'}],receipts:[],jobs:[],paused:false,
    events:[{kind:'storefront.claimed',at:Date.UTC(2026,0,1,12)}]};
  const staff={profiles:[{id:'a',label:'Ada',role:'Builder'},{id:'b',label:'Bo',role:'Reviewer'}],
    sessions:[{staff:'a',status:'active'},{staff:'b',status:'done'},{staff:'b',status:'done'}]};
  window.mall={call:async(name)=>{
    if(name==='summary')return summary;
    if(name==='staffSummary')return staff;
    if(name==='run')return new Promise((res)=>{release=()=>res({id:1});});
    if(name==='receipt')return {id:1,status:'blocked',project:'p1',created:0,elapsedMs:1,before:[]};
    throw Error('unexpected '+name);
  }};
  await import('../src/ui/app.mjs?station');
  const until=async(ok,label)=>{for(let i=0;i<60;i++){if(ok())return;await new Promise((r)=>setTimeout(r,5));}assert.fail(label);};
  const roster=document.getElementById('crew-roster');
  await until(()=>roster.textContent.includes('Ada'),'roster');
  const rows=[...roster.querySelectorAll('li')];
  assert.equal(rows.length,2);
  assert.ok(rows[0].querySelector('.lamp.on'),'active session lights the lamp');
  assert.equal(rows[1].querySelector('.lamp.on'),null,'idle crew stay dark');
  assert.match(document.getElementById('leaderboard').firstChild.textContent,/^Bo · 2 sessions done/);
  assert.match(document.getElementById('comms-log').textContent,/Storefront claimed/);
  assert.equal(document.getElementById('run-state').dataset.state,'idle');
  assert.equal(document.getElementById('gear-legend').children.length,9);
  // No "#<number>" outside the console panel: acceptance reads the first one as the receipt id.
  assert.doesNotMatch(document.querySelector('.crew-dock').textContent+document.querySelector('.log').textContent+document.querySelector('.hud').textContent,/#\d/);
  const click=(label)=>[...document.querySelectorAll('button')].find((b)=>b.textContent===label).click();
  click('03 Arcade QA');
  click('Approve and run local check');
  await until(()=>document.getElementById('run-state').dataset.state==='running','lamp on during a real run');
  release();
  await until(()=>document.getElementById('run-state').dataset.state==='idle','lamp off after the run');
});

test('no test in this file leaves its window or document behind',()=>{
  assert.equal(Object.hasOwn(globalThis,'document'),false);
  assert.equal(Object.hasOwn(globalThis,'window'),false);
});
