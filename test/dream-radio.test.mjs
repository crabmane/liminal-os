import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { createDreamRadio } from '../src/ui/dream-radio-panel.mjs';
import display from '../src/core/display.js';
import { RECORDING } from '../src/ui/dream-radio-recording.mjs';

const until = async (ok,label) => {
  for(let i=0;i<300;i++){const value=ok();if(value)return value;await new Promise(r=>setTimeout(r,5));}
  assert.fail(label);
};
class Player {
  paused=true; currentTime=0; count=0; events={};
  addEventListener(name,fn){this.events[name]=fn;}
  async play(){this.paused=false;this.count++;}
  pause(){this.paused=true;}
}
test('original bytes are identical and CSP only admits inline and session-local blob media',()=>{
  const bytes=Buffer.from(RECORDING,'base64');
  assert.equal(bytes.length,729976);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'e5cdc707367660a6b60f025322008d73dec1b1ae07551e0e79907eed72a68217');
  assert.deepEqual(bytes,fs.readFileSync(new URL('../editions/godot/data/radio/skylight-at-887.wav.raw',import.meta.url)));
  const html=fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8');
  assert.match(html,/media-src data: blob:;/);
  assert.doesNotMatch(html,/media-src[^;]*(?:file:|https?:|\*)/);
  const generated=new URL('../src/ui/dream-radio-recording.mjs',import.meta.url);
  const before=fs.statSync(generated,{bigint:true}).mtimeNs;
  assert.match(execFileSync(process.execPath,['scripts/generate-electron-radio.js','--check'],{encoding:'utf8'}),/exact generated source/);
  assert.equal(fs.statSync(generated,{bigint:true}).mtimeNs,before,'check never rewrites the module');
});
test('pending lazy import cannot resurrect stopped or paused playback',async()=>{
  let resolve,loads=0,players=0;
  const radio=createDreamRadio(()=>{players++;return new Player();},()=>{loads++;return new Promise(r=>resolve=r);});
  assert.equal(loads,0);
  const first=radio.play();radio.stop();resolve({RECORDING});await first;
  assert.equal(players,0);assert.equal(radio.read().state,'Stopped');
  const second=radio.play();radio.pause();resolve({RECORDING});await second;
  assert.equal(players,0);assert.equal(radio.read().state,'Paused');
  const third=radio.play();resolve({RECORDING});await third;
  assert.equal(players,1);assert.equal(radio.read().state,'Playing offline');
});
test('real Station Desktop route controls one player; detached controls inert, no radio IPC writes',async(t)=>{
  keepGlobals(t,'window','document','Audio');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  const players=[],calls=[];
  let world="radio-world", update;
  Object.assign(globalThis,{window,document:window.document,Audio:class extends Player{constructor(url){super();this.src=url;players.push(this);}async play(){await super.play();this.onplaying?.();}removeAttribute(name){assert.equal(name,'src');this.src='';}load(){}}});
  window.mall={
    call:async(name)=>{
      calls.push(name);
      if(name==='summary')return {worldId:world,worldLabel:'Local',projects:[],receipts:[],jobs:[],paused:true,events:[]};
      if(name==='displayGet'){const prefs=display.normalize();return {prefs,appearance:display.appearanceText(prefs),gpu:{drawing:true}};}
      if(name==='presenceGet')return {prefs:{on:false,world:false},available:false,state:'off',code:0,preview:{plain:['a'],world:['b']}};
      if(name==='cinematicGet')return {opening:false,closing:false,tutorial:false,shortened:false};
      throw Error('Unexpected '+name);
    },onUpdate:fn=>{update=fn;},onHarness:()=>{},
  };
  await import('../src/ui/app.mjs?radio-dom');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const desktop=async()=>{document.getElementById('desktop-open').click();await until(()=>btn('Dream Radio 88.7'),'desktop button');};
  const radio=async()=>{btn('Dream Radio 88.7').click();await until(()=>btn('Play / resume'),'radio opened');};
  const mall=[...document.querySelectorAll('#district-strip button')].find(b=>b.title.includes('Infinite Mall'));
  assert.ok(mall,'mall district route');mall.click();
  await until(()=>btn('Dream Radio 88.7'),'mall radio entry');
  await radio();
  assert.equal(players.length,0,'opening radio in mall does not autoplay');
  btn('Back to Station desktop').click();await until(()=>btn('Dream Radio 88.7'),'desktop launcher after mall route');
  await radio();
  assert.equal(players.length,0,'no playback on route');
  btn('Play / resume').click();
  await until(()=>players[0]?.count===1&&panel.textContent.includes('Playing offline'),'actual player');
  assert.equal(players[0].src,'data:audio/wav;base64,'+RECORDING);
  assert.equal(players[0].autoplay,false);assert.equal(players[0].loop,true);
  const host=panel.querySelector('[aria-label="Dream Radio 88.7"]').parentElement;
  host.inert=true;
  btn('Pause').click();btn('Stop').click();btn('Back to Station desktop').click();
  assert.equal(players[0].paused,false,'inert controls cannot pause or stop accepted playback');
  assert.ok(btn('Back to Station desktop'),'inert back cannot navigate');
  const staleSlider=panel.querySelector('input[type=range]');
  staleSlider.value='90';staleSlider.dispatchEvent(new window.Event('input'));
  assert.equal(players[0].volume,.25,'inert slider cannot change volume');
  host.inert=false;
  const slider=panel.querySelector('input[type=range]');
  slider.value='45';slider.dispatchEvent(new window.Event('input'));assert.equal(players[0].volume,.45);
  btn('Pause').click();assert.equal(players[0].paused,true);
  host.setAttribute('inert','');btn('Play / resume').click();assert.equal(players[0].count,1,'inert Play cannot resume');host.removeAttribute('inert');
  const detached=btn('Play / resume');
  btn('Back to Station desktop').click();await until(()=>btn('Dream Radio 88.7'),'back to launcher');
  detached.click();assert.equal(players[0].count,1);
  await radio();assert.match(panel.textContent,/Paused/);btn('Play / resume').click();
  await until(()=>players[0].count===2&&panel.textContent.includes('Playing offline'),'resume');
  assert.equal(players.length,1);
  const oldStop=btn('Stop');
  world='radio-world-two';
  await update();
  assert.equal(btn('Stop'),undefined,'world change unmounts stale radio controls');
  oldStop.click();assert.equal(players[0].paused,false,'stale stop cannot operate after epoch change');
  await desktop();await radio();
  assert.match(panel.textContent,/Playing offline/,'one device player remains available under the new world');
  btn('Stop').click();assert.equal(players[0].paused,true);assert.equal(players[0].currentTime,0);
  const settings=async()=>{
    const e=Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'?'});
    window.dispatchEvent(e);await until(()=>panel.querySelector('[data-setting=radio]'),'local radio settings');
    return panel.querySelector('[data-setting=radio]');
  };
  btn('Play / resume').click();await until(()=>!players[0].paused,'built-in resumed');
  let local=await settings();
  const picker=local.querySelector('[type=file]');
  picker.files=[track('fixture')];picker.dispatchEvent(new window.Event('change'));
  [...local.querySelectorAll('button')].find(b=>b.textContent==='Play').click();
  await until(()=>players[1]&&!players[1].paused,'local file explicitly playing');
  const blob=players[1].src;assert.ok(resolveObjectURL(blob));assert.equal(players[0].paused,true);
  const stale=local.querySelector('[type=file]');world='radio-world-three';await update();
  assert.equal(stale.isConnected,false);
  stale.files=[track('stale')];stale.dispatchEvent(new window.Event('change'));
  await desktop();await radio();btn('Play / resume').click();await until(()=>!players[0].paused,'built-in exclusive again');
  assert.equal(players[1].paused,true);assert.equal(resolveObjectURL(blob),undefined);
  local=await settings();assert.match(local.querySelector('[role=status]').textContent,/1\/1 · fixture/);
  btn('Back to Atrium')?.click();
  assert.ok(!calls.some(c=>/radio|displaySet/i.test(c)),'no radio IPC or preference writes');
});
test('pending player completion cannot revive stopped playback',async()=>{
  let finish;
  class PendingPlayer extends Player {
    play(){return new Promise(resolve=>{finish=()=>{this.paused=false;resolve();};});}
  }
  const player=new PendingPlayer();
  const radio=createDreamRadio(()=>player,async()=>({RECORDING}));
  const play=radio.play();
  await until(()=>finish,'pending media start');
  radio.stop();finish();await play;
  assert.equal(player.paused,true);assert.equal(radio.read().state,'Stopped');
});

test('overlapping old completion and current rejection never leave hidden playback; stale errors cannot stop newer accepted play',async()=>{
  const requests=[];
  class OverlapPlayer extends Player {
    error=null;
    play(){return new Promise((resolve,reject)=>requests.push({
      complete:()=>{this.paused=false;resolve();},
      reject:()=>{this.paused=false;reject(Error('playback rejected'));},
    }));}
  }
  const player=new OverlapPlayer();
  const radio=createDreamRadio(()=>player,async()=>({RECORDING}));
  const old=radio.play();await until(()=>requests.length===1,'first start');
  radio.stop();
  const next=radio.play();await until(()=>requests.length===2,'second start');
  requests[1].reject();await next;
  assert.match(radio.read().state,/Unavailable/);
  assert.equal(player.paused,true,'latest rejection pauses actual player');
  requests[0].complete();await old;
  assert.equal(player.paused,true,'stale completion cannot revive unavailable audio');
  const oldRejection=radio.play();await until(()=>requests.length===3,'third start');
  radio.stop();
  const accepted=radio.play();await until(()=>requests.length===4,'fourth start');
  requests[3].complete();await accepted;
  requests[2].reject();await oldRejection;
  assert.equal(radio.read().state,'Playing offline');
  assert.equal(player.paused,false,'stale rejection does not stop accepted newer play');
  player.events.error();
  assert.equal(radio.read().state,'Playing offline','queued event without current MediaError ignored');
  player.error={code:3};
  player.events.error();
  assert.match(radio.read().state,/Unavailable/);
  assert.equal(player.paused,true,'actual media failure stops playback');
});

test('actual media failure during pending Play invalidates its later completion',async()=>{
  let finish;
  class FailingPlayer extends Player {
    error=null;
    play(){return new Promise(resolve=>{finish=()=>{this.paused=false;resolve();};});}
  }
  const player=new FailingPlayer();
  const radio=createDreamRadio(()=>player,async()=>({RECORDING}));
  const play=radio.play();await until(()=>finish,'pending start');
  player.error={code:3};player.events.error();
  finish();await play;
  assert.match(radio.read().state,/Unavailable/);
  assert.equal(player.paused,true);
});

import { resolveObjectURL } from 'node:buffer';
import { createRadio, GENRES, radioPanel } from '../src/ui/dream-radio.mjs';
import { directory, matches } from '../src/ui/station-finder.mjs';

function fixture() {
  const players = [];
  const radio = createRadio(() => {}, url => {
    const audio = {
      url, paused: true,
      async play() { this.paused = false; this.onplaying(); },
      pause() { this.paused = true; },
      removeAttribute(name) { assert.equal(name, 'src'); },
      load() {},
    };
    players.push(audio);
    return audio;
  });
  return { radio, players };
}
const track = name => new File(['test'], name, { type: 'audio/wav' });

test('Station Finder locates Dream Radio by every listed genre', () => {
  assert.deepEqual(GENRES, [
    'Commercial Vaporwave', 'Mallsoft', 'Weatherwave', 'Synthwave', 'Eccojams',
    'Broken Transmission', 'Slushwave', 'Frutiger Aero', 'Dreampunk', 'Bossa Nova',
  ]);
  const entries = directory({ from: 'nexus' });
  for (const q of ['Dream Radio', ...GENRES]) assert.equal(matches(entries, q)[0].id, 'settings');
});

test('only explicit play starts a station and tuning keeps queues separate', () => {
  const { radio, players } = fixture();
  radio.add([new File(['text'], 'song.txt'), new File([], 'empty', { type: 'audio/wav' })]);
  assert.equal(radio.snapshot().count, 0);
  for (const genre of GENRES) {
    radio.tune(genre);
    radio.add([track(genre)]);
  }
  assert.equal(players.length, 0);
  for (const genre of GENRES) {
    radio.tune(genre);
    assert.equal(radio.snapshot().name, genre);
    assert.equal(radio.snapshot().count, 1);
    assert.equal(radio.snapshot().active, false);
  }
  radio.toggle();
  const first = players[0];
  assert.ok(resolveObjectURL(first.url));
  radio.tune('Mallsoft');
  assert.equal(first.paused, true);
  assert.equal(resolveObjectURL(first.url), undefined);
  radio.toggle();
  first.onended();
  first.onerror();
  assert.equal(players.length, 2);
  assert.equal(radio.snapshot().state, 'Playing');
  radio.clear();
  assert.equal(radio.snapshot().count, 0);
  assert.equal(resolveObjectURL(players[1].url), undefined);
});

test('volume, pause, wraparound, invalid files and manual retry', () => {
  const { radio, players } = fixture();
  radio.add([track('one'), track('two')]);
  radio.toggle();
  radio.setVolume(23);
  assert.equal(players[0].volume, 0.23);
  radio.toggle();
  assert.equal(players[0].paused, true);
  radio.toggle();
  assert.equal(players.length, 1);
  players[0].onended();
  assert.equal(radio.snapshot().name, 'two');
  assert.equal(players[1].volume, 0.23);
  radio.next();
  assert.equal(radio.snapshot().name, 'one');
  players[2].onerror();
  assert.equal(radio.snapshot().active, false);
  assert.match(radio.snapshot().state, /failed/);
  radio.next();
  assert.equal(players.length, 3);
  radio.toggle();
  assert.equal(radio.snapshot().name, 'two');
  radio.clear();
});

test('settings can close and reopen during playback without losing the tuned station', t => {
  keepGlobals(t, 'Audio');
  let player;
  globalThis.Audio = class {
    constructor() { player = this; }
    async play() { this.paused = false; this.onplaying(); }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  };
  const { document, Event } = parseHTML('<html><body></body></html>');
  const node = (tag, label, attrs = {}) => {
    const el = document.createElement(tag);
    if (label != null) el.textContent = label;
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const mount = () => document.body.replaceChildren(radioPanel({
    node, text: value => node('p', value),
    row(...items) { const el = node('div'); el.append(...items); return el; },
    button(label, click) { const el = node('button', label); el.addEventListener('click', click); return el; },
  }));
  mount();
  const find = selector => document.querySelector(selector);
  const action = name => [...document.querySelectorAll('button')].find(b => b.textContent === name);
  assert.equal(action('Play').disabled, true);
  const select = find('#radio-genre');
  select.querySelector('[value="Mallsoft"]').selected = true;
  select.dispatchEvent(new Event('change'));
  const files = find('[type=file]');
  files.files = [track('atrium.wav'), track('plaza.wav')];
  files.dispatchEvent(new Event('change'));
  action('Play').click();
  assert.match(find('[role=status]').textContent, /Playing · 1\/2 · atrium.wav/);
  radioPanel({ node, text: s => node('p', s), row: () => node('div'), button: s => node('button', s) });
  action('Pause').click();
  assert.equal(player.paused, true);
  action('Play').click();
  document.body.replaceChildren();
  player.onended();
  mount();
  assert.equal(find('#radio-genre').value, 'Mallsoft');
  assert.match(find('[role=status]').textContent, /Playing · 2\/2 · plaza.wav/);
  action('Clear station').click();
  assert.equal(player.paused, true);
  assert.equal(action('Play').disabled, true);
});

test('app radio owners mutually exclude pending playback and revoke old blob URLs',async()=>{
  let finishOriginal,finishLocal;
  const original=new Player();
  original.play=()=>new Promise(resolve=>{finishOriginal=()=>{original.paused=false;resolve();};});
  const localPlayers=[];
  const built=createDreamRadio(()=>original,async()=>({RECORDING}),()=>local.stop());
  const local=createRadio(()=>{},url=>{
    const audio={url,paused:true,pause(){this.paused=true;},removeAttribute(){},load(){},
      play(){return new Promise(resolve=>{finishLocal=()=>{this.paused=false;this.onplaying();resolve();};});}};
    localPlayers.push(audio);return audio;
  },()=>built.stop());
  local.add([track('local')]);
  const first=built.play();await until(()=>finishOriginal,'built-in pending');
  local.toggle();finishOriginal();await first;
  assert.equal(original.paused,true);assert.equal(built.read().state,'Stopped');
  const old=localPlayers[0];assert.ok(resolveObjectURL(old.url));
  finishOriginal=null;
  const second=built.play();await until(()=>finishOriginal,'second built-in pending');
  assert.equal(resolveObjectURL(old.url),undefined,'switching source revokes prior local URL');
  finishLocal();await Promise.resolve();assert.equal(old.paused,true);
  finishOriginal();await second;
  assert.equal(built.read().state,'Playing offline');
  assert.equal(local.snapshot().active,false);
  built.stop();
});

test('local picker and playback reject old world, inert and detached controls',()=>{
  const {document,Event}=parseHTML('<html><body></body></html>');
  const {radio,players}=fixture();
  const node=(tag,label,attrs={})=>{
    const el=document.createElement(tag);if(label!=null)el.textContent=label;
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    return el;
  };
  let current=true;
  const panel=radioPanel({node,text:value=>node('p',value),row(...items){const el=node('div');el.append(...items);return el;},
    button(label,click){const el=node('button',label);el.addEventListener('click',click);return el;},
    localRadio:radio,isCurrent:()=>current});
  document.body.append(panel);
  const picker=panel.querySelector('[type=file]'),pick=()=>{picker.files=[track('fixture')];picker.dispatchEvent(new Event('change'));};
  const play=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Play');
  current=false;pick();assert.equal(radio.snapshot().count,0);
  current=true;panel.setAttribute('inert','');pick();assert.equal(radio.snapshot().count,0);
  panel.removeAttribute('inert');pick();assert.equal(radio.snapshot().count,1);
  current=false;play.click();assert.equal(players.length,0);
  current=true;panel.remove();pick();play.click();assert.equal(radio.snapshot().count,1);assert.equal(players.length,0);
});
