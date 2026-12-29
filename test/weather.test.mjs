import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { setImmediate as settle } from 'node:timers/promises';
import { keepGlobals } from './dom.mjs';
import { tempDir } from './tempdir.js';
import { grid, reading, weatherStation } from '../src/core/weather.js';
import { atmosphere, phase, weatherDesk } from '../src/ui/weather.mjs';
import { applyDisplay, applySky, currentSky } from '../src/ui/comfort.mjs';
import { retroWorkspace } from '../src/ui/retro-workspace.mjs';

const start = 1800000000000;
function data(time = start) {
  return {current:{time:time/1000,weather_code:63,precipitation:1.2,cloud_cover:85,wind_speed_10m:16,
    wind_direction_10m:270,temperature_2m:10.5,is_day:1},
    daily:{sunrise:[start/1000,start/1000+86400],sunset:[start/1000+40000,start/1000+126400]}};
}

test('no request without consent, strict grid bounds, fixed URL and coarse location only on disk',async () => {
  const dir = tempDir('forecast-');
  const requests = [];
  let approved = false;
  const options = {now:()=>start,confirm:async point=>{
    assert.deepEqual(point,{lat:51.5,lon:-.1});
    return approved;
  },request:async (url,init)=>{
    requests.push({url,init});
    return Response.json(data());
  }};
  const w = weatherStation(dir,options);
  for (const v of [NaN,Infinity,'56',null,{},-91,91]) assert.throws(()=>grid(v,0));
  await assert.rejects(w.enable(0,-181));
  assert.equal((await w.enable(51.515,-.118)).status,'off');
  assert.equal(requests.length,0);
  assert.deepEqual(fs.readdirSync(dir),[]);
  approved = true;
  await w.enable(51.515,-.118);
  await settle();
  assert.equal(w.view().status,'current');
  assert.equal(requests.length,1);
  const {url,init} = requests[0];
  assert.equal(url.origin+url.pathname,'https://api.open-meteo.com/v1/forecast');
  assert.equal(url.searchParams.get('longitude'),'-0.1');
  assert.equal(init.redirect,'error');
  assert.equal(init.credentials,'omit');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'weather-location.json'))),{version:1,enabled:true,lat:51.5,lon:-.1});
  const reopened = weatherStation(dir,options);
  reopened.view();
  assert.equal(requests.length,2);
  reopened.disable();
  await settle();
  assert.deepEqual(fs.readdirSync(dir),[]);
  assert.equal(reopened.view().status,'off');
  assert.equal(reopened.view().sample,null);
  assert.ok(requests[1].init.signal.aborted);
});

test('single flight, refresh, failed retry, stale expiry, resume and malformed responses',async ()=>{
  let time = start, hits = 0, answer = () => Response.json(data(time));
  const w = weatherStation(tempDir('forecast-'),{now:()=>time,confirm:async()=>true,
    request:async()=>{hits++;return answer();}});
  await w.enable(0,0);
  await settle();
  time+=899999;
  assert.equal(w.view().status,'current');
  assert.equal(hits,1);
  answer = ()=>new Response('x'.repeat(32769));
  time++;
  w.view();w.view();
  assert.equal(hits,2);
  await settle();
  assert.equal(w.view().status,'cached');
  time+=180000;
  answer = ()=>Response.json({current:{}});
  w.view();
  await settle();
  assert.equal(hits,3);
  time = start+1800001;
  assert.equal(w.view().sample,null);
  await settle();
  assert.equal(w.view().status,'offline');
  answer = ()=>Response.json(data(time));
  time+=86400000;
  w.view();
  await settle();
  assert.equal(w.view().sample.time,time);
  w.disable();
});

test('model time, wind, night, drizzle, snow and fog use bounded readings',()=>{
  for (const [key,value] of [['time',1],['time',start/1000+301],['weather_code',9],['is_day',null],['cloud_cover',101],['wind_speed_10m',-1],['temperature_2m','NaN']]) {
    const bad = data();
    bad.current[key]=value;
    assert.throws(()=>reading(bad,start));
  }
  const r = reading(data(),start);
  assert.equal(phase(r,start),'dawn');
  assert.equal(phase(r,start+3600000),'day');
  assert.equal(phase(r,start+40000000),'dusk');
  assert.equal(phase({...r,day:false,solar:[]},start),'night');
  assert.ok(atmosphere(r).drift>0);
  for (const [code,label,fall] of [[45,'Fog','dry'],[51,'Drizzle','rain'],[85,'Snow','snow'],[95,'Thunderstorm','rain'],[0,'Clear','dry']]) {
    const air = atmosphere({...r,code,mm:0});
    assert.equal(air.label,label);
    assert.equal(air.fall,fall);
  }
});

function ui(t) {
  keepGlobals(t,'document','window');
  const {window:win} = parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  const doc=win.document;
  Object.assign(globalThis,{document:doc,window:win});
  const node=(tag,value,attrs={})=>{
    const el=doc.createElement(tag);
    if(value!=null)el.textContent=value;
    for(const [k,v] of Object.entries(attrs))if(v!==false)el.setAttribute(k,v);
    return el;
  };
  const button=(value,fn)=>{const b=node('button',value);b.addEventListener('click',fn);return b;};
  const row=(...items)=>{const el=node('div');el.append(...items);return el;};
  return {win,doc,node,button,text:v=>node('p',v),row};
}

test('real controls enable and forget, fixed light wins, weather clears from the map',async t=>{
  const ctx=ui(t), {doc}=ctx;
  const calls=[];
  const w=weatherDesk(doc,async (op,...args)=>{
    calls.push([op,...args]);
    return op==='weatherEnable'?{point:{lat:0,lon:0},sample:reading(data(Date.now()),Date.now()),status:'current'}:{status:'off'};
  });
  const form=w.panel(ctx);
  doc.body.append(form);
  applyDisplay({lighting:'night',effects:'full',motion:'reduce'});
  const toggle=form.querySelector('button');
  toggle.click();
  assert.equal(calls.length,0);
  for(const el of form.querySelectorAll('input'))el.value='0';
  toggle.click();
  await settle();
  assert.deepEqual(calls,[['weatherEnable',0,0]]);
  assert.equal(doc.documentElement.dataset.lighting,'night');
  assert.equal(doc.getElementById('sky-layer').dataset.fall,'rain');
  assert.equal(currentSky().label,'Rain');
  assert.match(form.textContent,/Current model/);
  toggle.click();
  await settle();
  assert.equal(doc.getElementById('sky-layer').hidden,true);
  assert.equal(currentSky(),null);
  applySky(null,null);
});

test('classic desktop opens real apps, suspends camera on minimize and yields to approvals',t=>{
  const ctx=ui(t),{win,doc}=ctx;
  const desk=doc.getElementById('retro-workspace');
  desk.showModal=()=>{desk.open=true;};
  desk.close=()=>{desk.open=false;};
  let called,scheduled,refresh,blocked=false;
  const frames=[];
  const surface={document:doc,addEventListener:()=>{},requestAnimationFrame:fn=>{scheduled=fn;return 1;},
    cancelAnimationFrame:()=>{scheduled=null;},setInterval:fn=>{refresh=fn;return 1;},clearInterval:()=>{refresh=null;},
    ResizeObserver:class {observe(){} disconnect(){}}};
  applyDisplay({lighting:'local',effects:'full',motion:'full'});
  const retro=retroWorkspace({...ctx,win:surface,open:id=>{called=id;},blocked:()=>blocked,
    makeCourt:()=>({resize(){},frame(time){frames.push(time);}}),weather:{summary:()=>'Weather off'},
    snapshot:()=>({world:'Test Mall',jobs:0,projects:3,receipts:2})});
  assert.equal(retro.show(['office']),true);
  assert.match(desk.querySelector('pre').textContent,/Projects   3/);
  assert.ok(scheduled);
  scheduled(1000);
  const pause = [...desk.querySelectorAll('button')].find(el=>el.textContent==='Pause');
  pause.click();
  const count = frames.length;
  assert.equal(scheduled,null);
  doc.documentElement.dataset.lighting = doc.documentElement.dataset.lighting==='night' ? 'day' : 'night';
  refresh();
  refresh();
  assert.equal(frames.length,count+1);
  assert.equal(frames.at(-1),frames.at(-2));
  assert.equal(scheduled,null);
  pause.click();
  assert.ok(scheduled);
  desk.querySelector('[aria-label="Minimize Palm Court"]').click();
  assert.equal(scheduled,null);
  doc.documentElement.dataset.lighting = 'dusk';
  refresh();
  assert.equal(frames.length,count+1);
  desk.querySelector('.retro-icons button').click();
  assert.equal(called,'office');
  assert.equal(retro.active(),false);
  assert.equal(refresh,null);
  retro.show();
  blocked=true;
  refresh();
  assert.equal(retro.active(),false);
  assert.equal(desk.children.length,0);
  assert.equal(retro.show(),false);
});

test('the weather panel says safe mode holds it and offers no enable form', async (t) => {
  const ctx = ui(t);
  const w = weatherDesk(ctx.doc, async () => ({ point: null, sample: null, status: 'off', pending: false, held: true }));
  const form = w.panel(ctx);
  ctx.doc.body.append(form);
  w.tick(Date.now());
  await settle();
  assert.match(form.textContent, /Held by safe mode/);
  assert.equal(form.querySelector('[data-weather-toggle]').disabled, true);
  assert.equal(form.querySelector('[data-location]').hidden, true);
});
