import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash,randomUUID} from 'node:crypto';import {resolveObjectURL} from 'node:buffer';import {execFileSync} from 'node:child_process';
import {parseHTML} from 'linkedom';import display from '../src/core/display.js';import {keepGlobals} from './dom.mjs';import {createRadio} from '../src/ui/dream-radio.mjs';import nativeSpeech from '../src/desktop/local-speech-session.js';
const phrase='Liminal local speech test.',sha=s=>createHash('sha256').update(s).digest('hex');
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label||'mount timed out');};
const fixtureWav=()=>new Uint8Array(nativeSpeech.canonicalWav(Buffer.from([1,0,254,255,0,0,2,0])));
class Player{constructor(url){this.src=url;this.url=url;this.paused=true;this.count=0;}play(){this.paused=false;this.count++;this.onplaying?.();return Promise.resolve();}pause(){this.paused=true;}removeAttribute(n){assert.equal(n,'src');this.src='';}load(){}}
test('existing audio owner plays one private speech preview once, no station queue mutation, stale permits and late callbacks refuse',async()=>{
 const players=[],before=[];const radio=createRadio(()=>{},url=>{const p=new Player(url);players.push(p);return p;},()=>before.push('other stopped'));
 const a=new File([fixtureWav()],'fixture-a.wav',{type:'audio/wav'}),b=new File([fixtureWav()],'fixture-b.wav',{type:'audio/wav'});
 radio.add([a,b]);radio.next();radio.setVolume(27);const q=radio.snapshot();assert.equal(q.at,1);assert.equal(q.count,2);
 radio.toggle();assert.equal(players.length,1);assert.equal(players[0].paused,false);
 let token=radio.speechScope();assert.equal(radio.playSpeech(fixtureWav().buffer,token),true);assert.equal(players.length,2);assert.equal(players[0].paused,true);assert.equal(resolveObjectURL(players[0].url),undefined);
 assert.equal(players[1].count,1);assert.equal(players[1].volume,.27);assert.equal(radio.snapshot().speech,true);assert.equal(radio.snapshot().name,'Local speech preview');assert.equal(radio.snapshot().at,1);assert.equal(radio.snapshot().count,2);
 assert.deepEqual(new Uint8Array(await resolveObjectURL(players[1].url).arrayBuffer()),fixtureWav());assert.equal(radio.playSpeech(fixtureWav().buffer,token),false);
 players[1].onended();assert.equal(players[1].paused,true);assert.equal(resolveObjectURL(players[1].url),undefined);assert.equal(radio.snapshot().speech,undefined);assert.equal(radio.snapshot().at,1);assert.equal(players.length,2);
 token=radio.speechScope();radio.tune('Bossa Nova');radio.tune(q.genre);assert.equal(radio.playSpeech(fixtureWav().buffer,token),false);
 token=radio.speechScope();assert.equal(radio.playSpeech(fixtureWav().buffer,token),true);radio.clearSpeech(token);players[2].onplaying();assert.equal(players[2].paused,true);assert.equal(resolveObjectURL(players[2].url),undefined);
 const fresh=radio.speechScope();assert.equal(radio.playSpeech(fixtureWav().buffer,fresh),true);radio.clearSpeech(token);assert.equal(players[3].paused,false);radio.toggle();assert.equal(players[3].paused,true);assert.equal(radio.snapshot().at,1);assert.equal(players.length,4);
 radio.toggle();assert.equal(players.length,5);assert.equal(radio.snapshot().name,'fixture-b.wav');radio.stop();assert.equal(players[4].paused,true);assert.equal(before.length,5);
});
test('mounted Settings actual speech bytes, no autoplay/queue, exact draft and stale Finder/idle/Orientation/route/Stop/world lifecycle',async t=>{
 keepGlobals(t,'window','document','Audio','fetch','requestAnimationFrame','cancelAnimationFrame');globalThis.fetch=()=>assert.fail('No network');
 const scope={organizationId:'o',worldId:'a',owner:{},instance:{}},engine=nativeSpeech.createLocalSpeechSession({scope:()=>scope,canProceed:()=>true,confirm:async()=>true});
 // Genuine local engine bytes if the optional installation supports this
 // platform; the separate core test requires real recognition when present.
 let supported=false;try{nativeSpeech.engineIdentity();const d=nativeSpeech.anonymousText(phrase);d.close();supported=execFileSync('/usr/bin/ffmpeg',['-hide_banner','-h','filter=flite'],{encoding:'utf8',timeout:3000,maxBuffer:32768,env:{PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8'}}).includes('Filter flite');}catch{}
 const result=await engine.actions.localSpeechRun({ticket:randomUUID(),text:phrase});if(supported)assert.equal(result.status,'rendered');
 const wav=result.status==='rendered'?result.wav:fixtureWav();
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));let world='a',paused=false,update,held,runs=0,cancels=0,clock=0,holdOrientation=false,orientationRelease;const players=[],calls=[];
 Object.assign(globalThis,{window,document:window.document,Audio:class extends Player{constructor(url){super(url);players.push(this);}}});window.Element.prototype.focus=function(){};
 const court=document.getElementById('idle-court');court.showModal=()=>{court.open=true;};court.close=()=>{court.open=false;};document.hasFocus=()=>true;
 const originalPerformance=Object.getOwnPropertyDescriptor(window,'performance');Object.defineProperty(window,'performance',{value:{now:()=>clock},configurable:true,writable:true});t.after(()=>{if(originalPerformance)Object.defineProperty(window,'performance',originalPerformance);else delete window.performance;});
 window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};const canvasProto=Object.getPrototypeOf(court.querySelector('canvas')),oldContext=canvasProto.getContext;
 canvasProto.getContext=()=>new Proxy({}, {get:(_o,key)=>key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}});t.after(()=>{canvasProto.getContext=oldContext;});
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:world,worldLabel:'Local',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='displayGet'){const prefs=display.normalize({idleMinutes:1,motion:'reduce',effects:'balanced'});return {prefs,appearance:display.appearanceText(prefs),gpu:{drawing:true}};}
  if(name==='presenceGet')return {prefs:{on:false,world:false},available:true,state:'off',code:0,preview:{plain:[],world:[]}};
  if(name==='cinematicGet'){const prefs={opening:false,closing:false,tutorial:false,shortened:false};if(holdOrientation){holdOrientation=false;return new Promise(r=>orientationRelease=()=>r(prefs));}return prefs;}
  if(name==='pause'){paused=args[0];return paused;}
  if(name==='localSpeechRun'){runs++;return new Promise(r=>held={input:args[0],resolve:r});}
  if(name==='localSpeechCancel'){cancels++;return {status:'cancel-requested',ticket:args[0].ticket};}
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(w,...args)=>w===world?call(...args):Promise.reject(Error('old world')),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?local-speech-mounted');
 const panel=document.getElementById('panel'),root=()=>panel.querySelector('[aria-label="Local speech preview"]'),btn=(label,r=root())=>r&&[...r.querySelectorAll('button')].find(b=>b.textContent===label),input=()=>root().querySelector('[aria-label="Text for local speech"]'),status=()=>root().querySelector('[role=status]').textContent,queue=()=>panel.querySelector('[data-setting="radio"] [role=status]').textContent;
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const settings=async()=>{const old=root();window.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'?'}));await until(()=>root()&&root()!==old,'fresh Settings');};
 const fill=()=>{input().value=phrase;input().dispatchEvent(new window.Event('input'));};
 const begin=async()=>{fill();held=null;btn('Review and render local speech…').click();return until(()=>held,'scoped speech request');};
 const finish=(r,override={})=>r.resolve({status:'rendered',ticket:r.input.ticket,sha256:sha(r.input.text),wav,...override});
 const render=async()=>{const r=await begin();finish(r);await until(()=>!btn('Play local speech once').disabled,'reviewed speech preview');};
 const play=async()=>{const n=players.length;btn('Play local speech once').click();await until(()=>players.length===n+1,'one explicit player');return players.at(-1);};
 await settings();assert.equal(players.length,0);assert.match(queue(),/No tracks yet/);
 await render();assert.equal(players.length,0);assert.match(queue(),/No tracks yet/);
 input().value='Changed without input event';btn('Play local speech once').click();assert.equal(players.length,0);
 await render();const p=await play();assert.deepEqual(new Uint8Array(await resolveObjectURL(p.url).arrayBuffer()),wav);assert.match(queue(),/Local speech preview \(not a station track\)/);assert.equal(p.count,1);p.onended();assert.equal(p.paused,true);assert.equal(resolveObjectURL(p.url),undefined);assert.match(queue(),/No tracks yet/);
 await render();const q=await play();document.getElementById('finder-open').click();assert.equal(input().value,'');assert.equal(q.paused,true);assert.equal(resolveObjectURL(q.url),undefined);document.getElementById('finder-close').click();
 const prior=await begin(),n=cancels;document.getElementById('finder-open').click();assert.ok(cancels>n);document.getElementById('finder-close').click();const fresh=await begin();finish(prior);await new Promise(r=>setTimeout(r,20));assert.ok(btn('Play local speech once').disabled);finish(fresh);await until(()=>!btn('Play local speech once').disabled);
 const idle=async()=>{clock+=60001;await until(()=>court.open,'real Palm Court cover');assert.equal(input().value,'');assert.ok(btn('Play local speech once').disabled);window.dispatchEvent(new window.Event('blur'));await until(()=>!court.open,'Palm Court wake');};
 const idlePlayer=await play();await idle();assert.equal(idlePlayer.paused,true);assert.equal(resolveObjectURL(idlePlayer.url),undefined);
 const pendingIdle=await begin();await idle();finish(pendingIdle);await new Promise(r=>setTimeout(r,20));assert.ok(btn('Play local speech once').disabled);
 // Delayed real Orientation opens across same-route Settings refresh.
 for(const pending of [false,true]){
  const resume=await until(()=>{const b=btn('Resume Employee Orientation',panel);return b&&!b.disabled?b:null;},'enabled orientation');
  holdOrientation=true;orientationRelease=null;resume.click();await until(()=>orientationRelease,'held Orientation preference');await settings();
  const r=await begin();let player=null;if(!pending){finish(r);await until(()=>!btn('Play local speech once').disabled);player=await play();}
  const field=input();orientationRelease();const arrival=document.getElementById('cinematic-overlay');await until(()=>!arrival.hidden&&arrival.dataset.mode==='tutorial','real Orientation cover');assert.equal(field.value,'');if(player){assert.equal(player.paused,true);assert.equal(resolveObjectURL(player.url),undefined);}if(pending)finish(r);
  await new Promise(r=>setTimeout(r,20));assert.ok(btn('Play local speech once').disabled);[...arrival.querySelectorAll('button')].find(b=>b.textContent==='Skip orientation').click();await until(()=>arrival.hidden);await settings();
 }
 await render();const old=root(),oldPlay=btn('Play local speech once'),running=await play();document.getElementById('desktop-open').click();await until(()=>!old.isConnected,'route detached');assert.equal(running.paused,true);assert.equal(resolveObjectURL(running.url),undefined);const count=players.length;oldPlay.click();assert.equal(players.length,count);
 await settings();const stopPending=await begin();document.getElementById('stop').click();finish(stopPending);await new Promise(r=>setTimeout(r,35));assert.ok(btn('Play local speech once').disabled);
 document.getElementById('stop').click();await new Promise(r=>setTimeout(r,40));await settings();const w=await begin(),oldField=input();world='b';await update();world='a';await update();finish(w);await new Promise(r=>setTimeout(r,25));assert.equal(oldField.value,'');assert.equal(players.length,count);
 await settings();await render();const unloadField=input(),unload=await play();window.dispatchEvent(new window.Event('beforeunload'));assert.equal(unloadField.value,'');assert.equal(unload.paused,true);assert.equal(resolveObjectURL(unload.url),undefined);
 const oldRun=btn('Review and render local speech…'),beforeUnload=runs;oldRun.click();assert.equal(runs,beforeUnload);
 await settings();await render();const hide=await play();window.dispatchEvent(new window.Event('pagehide'));assert.equal(input().value,'');assert.equal(hide.paused,true);assert.equal(resolveObjectURL(hide.url),undefined);
 assert.equal(calls.some(n=>/save|archive|model|network/i.test(n)&&!['harnessState'].includes(n)),false);
});
test('exact pending speech permit cancellation during synchronous beforePlay or makeAudio prevents any stale playback',()=>{
 for(const seam of ['beforePlay','makeAudio']){
  let radio,old,available,calls=0;const players=[];
  const clear=()=>{available=radio.speechScope();radio.clearSpeech(old);assert.equal(radio.speechScope(),available);};
  radio=createRadio(()=>{},url=>{calls++;const p=new Player(url);players.push(p);if(seam==='makeAudio')clear();return p;},()=>{if(seam==='beforePlay')clear();});
  radio.add([new File([fixtureWav()],'original.wav',{type:'audio/wav'})]);radio.setVolume(41);old=radio.speechScope();
  assert.equal(radio.playSpeech(fixtureWav().buffer,old),false);assert.equal(radio.speechScope(),available);assert.equal(radio.snapshot().count,1);assert.equal(radio.snapshot().at,0);assert.equal(radio.snapshot().volume,41);assert.equal(radio.snapshot().speech,undefined);assert.equal(radio.snapshot().state,'Ready');
  assert.equal(calls,seam==='beforePlay'?0:1);for(const p of players){assert.equal(p.count,0);assert.equal(p.paused,true);assert.equal(p.src,'');assert.equal(resolveObjectURL(p.url),undefined);}
 }
});
test('newer reentrant speech reservation supersedes old beforePlay/makeAudio without old cleanup revoking replacement',()=>{
 for(const seam of ['beforePlay','makeAudio']){
  let radio,old,fresh,once=false;const players=[];
  const supersede=()=>{if(once)return;once=true;fresh=radio.speechScope();assert.notEqual(fresh,old);assert.equal(radio.playSpeech(fixtureWav().buffer,fresh),true);radio.clearSpeech(old);};
  radio=createRadio(()=>{},url=>{const p=new Player(url);players.push(p);if(seam==='makeAudio')supersede();return p;},()=>{if(seam==='beforePlay')supersede();});
  radio.add([new File([fixtureWav()],'first.wav',{type:'audio/wav'}),new File([fixtureWav()],'second.wav',{type:'audio/wav'})]);radio.next();radio.setVolume(17);old=radio.speechScope();
  assert.equal(radio.playSpeech(fixtureWav().buffer,old),false);const active=players.find(p=>p.count===1);assert.ok(active);assert.equal(active.paused,false);assert.equal(active.volume,.17);assert.ok(resolveObjectURL(active.url));assert.equal(radio.snapshot().speech,true);assert.equal(radio.snapshot().count,2);assert.equal(radio.snapshot().at,1);
  for(const p of players.filter(p=>p!==active)){assert.equal(p.count,0);assert.equal(p.paused,true);assert.equal(resolveObjectURL(p.url),undefined);}
  radio.clearSpeech(old);assert.equal(active.paused,false);radio.clearSpeech(fresh);assert.equal(active.paused,true);assert.equal(resolveObjectURL(active.url),undefined);assert.equal(radio.snapshot().at,1);
 }
 // Clearing the distinct available (not-yet-used) token must not cancel the
 // previously approved pending reservation. The new token itself is retired.
 let radio,old,other;const players=[];
 radio=createRadio(()=>{},url=>{const p=new Player(url);players.push(p);return p;},()=>{other=radio.speechScope();radio.clearSpeech(other);});
 old=radio.speechScope();assert.equal(radio.playSpeech(fixtureWav().buffer,old),true);assert.notEqual(radio.speechScope(),other);assert.equal(players[0].count,1);radio.clearSpeech(old);assert.equal(players[0].paused,true);
});
test('late actual Settings fill scrubs old speech using its owning document after global window teardown',async t=>{
 const {fill}=await import('../src/ui/mount.mjs');keepGlobals(t,'window');
 const {window}=parseHTML('<html><body><div id="holder"><section aria-label="Local speech preview"><textarea>private synthetic draft</textarea></section></div></body></html>');
 globalThis.window=window;const holder=window.document.getElementById('holder'),old=holder.firstElementChild,draft=old.querySelector('textarea');let cleared=0;
 old.addEventListener('liminal-speech-close',()=>{draft.value='';cleared++;});
 // Same actual Settings fill callback and exact production cleanup function,
 // held asynchronously while its original global window is no longer bound.
 const application=fs.readFileSync(new URL('../src/ui/app.mjs',import.meta.url),'utf8');
 const source=application.match(/^function resetLocalSpeech\(.*\}$/m)?.[0];assert.ok(source);
 const cleanup=Function('return ('+source+');')();
 let resolve;const next=window.document.createElement('section');next.textContent='fresh settings';
 const p=fill(holder,()=>new Promise(r=>resolve=r),()=>assert.fail('unexpected Settings failure'),undefined,()=>cleanup(holder));
 await until(()=>resolve,'held Settings fill');delete globalThis.window;resolve(next);
 assert.equal(await p,true);assert.equal(cleared,1);assert.equal(draft.value,'');assert.equal(holder.firstElementChild,next);assert.equal(old.isConnected,false);
});
