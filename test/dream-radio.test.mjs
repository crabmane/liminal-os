import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { createDreamRadio } from '../src/ui/dream-radio-panel.mjs';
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
test('original bytes are identical and CSP only admits inline media',()=>{
  const bytes=Buffer.from(RECORDING,'base64');
  assert.equal(bytes.length,729976);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'e5cdc707367660a6b60f025322008d73dec1b1ae07551e0e79907eed72a68217');
  assert.deepEqual(bytes,fs.readFileSync(new URL('../editions/godot/data/radio/skylight-at-887.wav.raw',import.meta.url)));
  const html=fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8');
  assert.match(html,/media-src data:;/);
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
  Object.assign(globalThis,{window,document:window.document,Audio:class extends Player{constructor(){super();players.push(this);}}});
  window.mall={
    call:async(name)=>{
      calls.push(name);
      if(name==='summary')return {worldId:world,worldLabel:'Local',projects:[],receipts:[],jobs:[],paused:true,events:[]};
      if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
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
