import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const view=(over={})=>({simulation:true,tick:4,tickMs:30000,jobs:{auto:'Role default',hydroponics:'Hydroponics',generator:'Generator',workshop:'Workshop',archive:'Archive'},
  resources:{rations:30,power:22,parts:5},
  crew:[{id:'a',label:'Ada',role:'Builder',faction:'lantern',working:true,duty:'work',job:'auto',energy:70,mood:55,social:40},
    {id:'b',label:'Bo',role:'Reviewer',faction:'tidewater',working:false,duty:'rest',job:'generator',energy:20,mood:35,social:60}],
  factions:[{id:'lantern',name:'Lantern Guild',color:'#ffcf6e',motto:'We keep the lights on.',members:1},{id:'tidewater',name:'Tidewater Circle',color:'#6ee7d8',motto:'',members:1}],
  relations:[{a:'lantern',b:'tidewater',value:10}],
  events:[{id:2,tick:4,at:0,kind:'real',text:'Bo finished a real session: Docs'},{id:1,tick:3,at:0,kind:'sim',text:'A supply drop docked: rations and spare parts.'}],...over});

// The colony is a labelled simulation: it adds lines to the dock and the floor but never lights a real-work lamp.
test('the dock and floor show the colony as simulation, and the Colony panel changes only game state',async(t)=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  const calls=[];
  window.mall={call:async(name,...args)=>{
    calls.push([name,...args]);
    if(name==='summary')return {worldLabel:'W',projects:[{id:'p1',label:'Sample'}],receipts:[],jobs:[],paused:false,events:[]};
    if(name==='staffSummary')return {profiles:[{id:'a',label:'Ada',role:'Builder'},{id:'b',label:'Bo',role:'Reviewer'}],sessions:[{staff:'a',status:'active'}]};
    if(name==='colonySummary')return view();
    if(name==='colonyJob'||name==='factionJoin'||name==='factionCreate'||name==='factionTruce')return view();
    throw Error('unexpected '+name);
  }};
  await import('../src/ui/app.mjs?colony');
  const until=async(ok,label)=>{for(let i=0;i<80;i++){if(ok())return;await new Promise((r)=>setTimeout(r,5));}assert.fail(label);};
  const roster=document.getElementById('crew-roster');
  await until(()=>roster.textContent.includes('Sim: Tidewater Circle'),'sim line in roster');
  const rows=[...roster.querySelectorAll('li')];
  assert.ok(rows[0].querySelector('.lamp.on'),'the real active session still lights the lamp');
  assert.equal(rows[1].querySelector('.lamp.on'),null,'a resting sim crew member stays dark');
  assert.match(rows[1].textContent,/Sim: Tidewater Circle · mood 35 · energy 20/);
  assert.equal(document.getElementById('colony-stats').textContent,'Tick 4 · rations 30 · power 22 · parts 5');
  assert.match(document.querySelector('.dock-note').textContent,/simulation layered on your crew/);
  assert.doesNotMatch(document.querySelector('.crew-dock').textContent,/#\d/);
  const bo=document.querySelector('[data-crew="b"]');
  assert.equal(bo.getAttribute('data-duty'),'rest');
  assert.ok(bo.querySelector('rect[fill="#6ee7d8"]'),'the avatar shadow wears the faction color');
  assert.match(bo.querySelector('title').textContent,/Tidewater Circle \(sim: rest\)/);
  assert.equal(document.querySelector('[data-crew="a"]').getAttribute('data-duty'),'','real work keeps the role post');
  document.getElementById('colony-open').click();
  const panel=document.getElementById('panel');
  await until(()=>panel.querySelector('[data-colony-crew="b"]'),'colony panel');
  assert.match(panel.textContent,/^Colony · simulation/);
  assert.match(panel.textContent,/Nothing here starts or changes real work/);
  assert.match(panel.textContent,/Lantern Guild and Tidewater Circle: 10 \(neutral\)/);
  assert.match(panel.textContent,/REALBo finished a real session/);
  const job=panel.querySelector('[data-colony-crew="b"] select');
  assert.equal(job.value,'generator');
  job.querySelector('option[selected]').removeAttribute('selected');job.querySelector('option[value="hydroponics"]').selected=true;job.dispatchEvent(new window.Event('change'));
  await until(()=>calls.some((c)=>c[0]==='colonyJob'),'job call');
  assert.deepEqual(calls.find((c)=>c[0]==='colonyJob').slice(1),['p1',{staff:'b',job:'hydroponics'}]);
  const at=calls.findIndex((c)=>c[0]==='colonyJob');
  await until(()=>calls.slice(at).filter((c)=>c[0]==='colonySummary').length>=2&&panel.querySelector('[data-relation]'),'panel re-rendered');
  await new Promise((r)=>setTimeout(r,20));
  [...panel.querySelectorAll('button')].find((b)=>b.textContent.startsWith('Host a truce feast')).click();
  await until(()=>calls.some((c)=>c[0]==='factionTruce'),'truce call');
  assert.deepEqual(calls.find((c)=>c[0]==='factionTruce').slice(1),['p1',{a:'lantern',b:'tidewater'}]);
  assert.ok(!calls.some((c)=>/^staff(Transition|Assign|Create)$/.test(c[0])),'the colony never touches real sessions');
});

test('no test in this file leaves its window or document behind',()=>{
  assert.equal(Object.hasOwn(globalThis,'document'),false);
  assert.equal(Object.hasOwn(globalThis,'window'),false);
});
