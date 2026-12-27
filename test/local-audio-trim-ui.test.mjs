import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveObjectURL} from 'node:buffer';
import {parseHTML} from 'linkedom';
import display from '../src/core/display.js';
import {keepGlobals} from './dom.mjs';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
// Inert PCM fixture, not music. Original and selected bytes are inspected.
function pcm(values){
 const b=Buffer.alloc(44+values.length*2);
 b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(values.length*2,40);
 values.forEach((x,i)=>b.writeInt16LE(x,44+i*2));return b;
}
const file=(name,values=[0,1,2,3],type='audio/wav')=>new File([pcm(values)],name,{type,lastModified:9876});
test('actual mounted settings trims selected PCM into same local queue, one-use, no autoplay, old controls/read/station/world/Stop inert',async t=>{
 keepGlobals(t,'window','document','Audio');
 const realRead=Blob.prototype.arrayBuffer;let heldFile=null,rejectFile=null,release=null,reads=0;
 // Only this exact mounted fixture's owner-selected blobs may hold or fail.
 Blob.prototype.arrayBuffer=function(){
  if(this===rejectFile){reads++;return Promise.reject(Error('PRIVATE_READ_SENTINEL'));}
  if(this===heldFile){reads++;const pending=this;return new Promise(resolve=>{release=()=>resolve(realRead.call(pending));});}
  reads++;return realRead.call(this);
 };
 t.after(()=>{Blob.prototype.arrayBuffer=realRead;});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 const players=[],calls=[];let world='audio-world',paused=false,update;
 Object.assign(globalThis,{window,document:window.document,Audio:class{
  constructor(url){this.src=url;this.paused=true;this.count=0;players.push(this);}
  async play(){this.paused=false;this.count++;this.onplaying?.();}
  pause(){this.paused=true;}removeAttribute(name){assert.equal(name,'src');this.src='';}load(){}
 }});
 window.Element.prototype.focus=function(){};
 window.mall={
  call:async(name,...args)=>{
   calls.push([name,...args]);
   if(name==='summary')return {worldId:world,worldLabel:'Local',projects:[],receipts:[],jobs:[],paused,events:[]};
   if(name==='displayGet'){const prefs=display.normalize();return {prefs,appearance:display.appearanceText(prefs),gpu:{drawing:true}};}
   if(name==='presenceGet')return {prefs:{on:false,world:false},available:false,state:'off',code:0,preview:{plain:['a'],world:['b']}};
   if(name==='cinematicGet')return {opening:false,closing:false,tutorial:false,shortened:false};
   if(name==='pause'){paused=args[0];return paused;}
   throw Error('Unexpected '+name);
  },onUpdate:fn=>{update=fn;},onHarness:()=>{},
 };
 await import('../src/ui/app.mjs?local-wav-clip');
 const panel=document.getElementById('panel'),radio=()=>panel.querySelector('[data-setting="radio"]'),
  editor=()=>panel.querySelector('[aria-label="Local WAV clip editor"]'),
  btn=(label,scope=editor())=>scope&&[...scope.querySelectorAll('button')].find(b=>b.textContent===label),
  field=(label,scope=editor())=>scope.querySelector('[aria-label="'+label+'"]'),
  status=(scope=editor())=>scope.querySelector('[role=status]').textContent,
  queueStatus=()=>radio().querySelector('[role=status]').textContent;
 const settings=async()=>{
  const previous=editor(),e=Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'?'});
  window.dispatchEvent(e);return until(()=>editor()&&editor()!==previous&&editor(),'fresh local WAV settings');
 };
 const choose=(f,scope=editor())=>{const picker=field('Choose local PCM WAV',scope);picker.files=f?[f]:[];picker.dispatchEvent(new window.Event('change'));};
 const loaded=async(f,scope=editor())=>{choose(f,scope);await until(()=>!btn('Review WAV trim',scope).disabled,'selected PCM metadata');return scope;};
 const set=(label,value,scope=editor())=>{const input=field(label,scope);input.value=value;input.dispatchEvent(new window.Event('input'));};
 const preview=(scope=editor(),first='1',end='3')=>{
  set('First sample frame',first,scope);set('End sample frame exclusive',end,scope);
  btn('Review WAV trim',scope).click();assert.match(status(scope),/Exact trimmed copy/);return btn('Add trimmed copy to station',scope);
 };
 const tune=name=>{const select=radio().querySelector('#radio-genre');for(const o of select.options)o.removeAttribute('selected');[...select.options].find(o=>o.value===name).selected=true;select.dispatchEvent(new window.Event('change'));};
 let view=await settings();assert.match(queueStatus(),/No tracks yet/);assert.equal(players.length,0);
 // Invalid File type, rejected asynchronous read and malformed bytes never
 // produce a clip, reveal name/path or implicitly use the ordinary queue.
 choose(file('PRIVATE_SOURCE_NAME',undefined,'image/png'),view);
 await until(()=>status(view).includes('Unsupported'),'MIME refusal');
 assert(!view.textContent.includes('PRIVATE_SOURCE_NAME'));
 rejectFile=file('PRIVATE_READ_SENTINEL');choose(rejectFile,view);await until(()=>status(view).includes('Unsupported'),'read refusal');rejectFile=null;
 assert(!view.textContent.includes('PRIVATE_READ_SENTINEL'));
 choose(new File(['not WAV'],'PRIVATE_BAD_BYTES',{type:'audio/wav'}),view);await until(()=>status(view).includes('Unsupported'),'bad bytes refusal');
 assert.match(queueStatus(),/No tracks yet/);
 const original=file('PRIVATE_ORIGINAL_PATH',[0,-32768,32767,12]);const before=Buffer.from(await realRead.call(original));
 view=await loaded(original,view);assert.match(view.textContent,/4 sample frames/);assert(!view.textContent.includes('PRIVATE_ORIGINAL_PATH'));
 let add=preview(view);assert.match(status(view),/2 frames/);assert.equal(players.length,0);assert.match(queueStatus(),/No tracks yet/);
 // Programmatic draft change without an input event still invalidates Add.
 field('End sample frame exclusive',view).value='4';add.click();assert.match(queueStatus(),/No tracks yet/);
 add=preview(view);view.setAttribute('inert','');add.click();view.removeAttribute('inert');assert.match(queueStatus(),/No tracks yet/);
 btn('Clear clip editor',view).click();add.click();assert.match(queueStatus(),/No tracks yet/);
 await loaded(original,view);add=preview(view);
 // Same station name after another station does not make the old approval current.
 tune('Bossa Nova');tune('Commercial Vaporwave');add.click();assert.match(queueStatus(),/No tracks yet/);
 // Pending first file may not own two local reader slots. A replacement
 // invalidates it; after settlement choose again explicitly.
 heldFile=original;release=null;choose(heldFile,view);await until(()=>release,'one actual held Blob read');
 const firstRelease=release,readCount=reads;choose(file('replacement'),view);assert.equal(reads,readCount);
 assert.match(status(view),/still settling/);heldFile=null;firstRelease();await new Promise(r=>setTimeout(r,20));
 assert.equal(btn('Review WAV trim',view).disabled,true);
 // Station change while a native Blob read is held invalidates even if
 // returning to the same exact genre before it settles.
 heldFile=original;release=null;choose(original,view);await until(()=>release,'held station read');const stationRelease=release;
 tune('Bossa Nova');tune('Commercial Vaporwave');heldFile=null;stationRelease();await new Promise(r=>setTimeout(r,20));
 assert.equal(btn('Review WAV trim',view).disabled,true);assert.match(queueStatus(),/No tracks yet/);
 // Detached picker and Add are inert, and a held old read blocks a second
 // actual read across settings remount until the original settles.
 heldFile=original;release=null;choose(original,view);await until(()=>release,'held route read');const routeRelease=release,old=view,oldPicker=field('Choose local PCM WAV',old);
 document.getElementById('desktop-open').click();await until(()=>!old.isConnected,'old settings detached');view=await settings();
 const beforeReads=reads;oldPicker.files=[file('detached')];oldPicker.dispatchEvent(new window.Event('change'));choose(file('new settings'),view);assert.equal(reads,beforeReads);
 heldFile=null;routeRelease();await new Promise(r=>setTimeout(r,20));assert.equal(btn('Review WAV trim',view).disabled,true);
 // Stop and Resume invalidate an exact mounted review, not existing queue
 // playback; a fresh offline editor still works after the transition.
 await loaded(original,view);add=preview(view);document.getElementById('stop').click();add.click();await until(()=>paused,'Stop All');await new Promise(r=>setTimeout(r,30));
 assert.match(queueStatus(),/No tracks yet/);
 document.getElementById('stop').click();await until(()=>!paused,'Resume');await new Promise(r=>setTimeout(r,30));
 view=await settings();await loaded(original,view);add=preview(view);
 world='audio-world-two';await update();world='audio-world';await update();add.click();view=await settings();assert.match(queueStatus(),/No tracks yet/);
 // A fresh selected clip is the exact actual in-memory WAV copy in the
 // original radio queue. It does not create a second player or auto-start.
 await loaded(original,view);add=preview(view);add.click();add.click();
 assert.match(queueStatus(),/1\/1 · liminal-local-clip.wav/);assert.equal(players.length,0);
 assert.equal(Buffer.compare(Buffer.from(await realRead.call(original)),before),0);
 btn('Play',radio()).click();await until(()=>players.length===1&&!players[0].paused,'existing single local player');
 const blob=resolveObjectURL(players[0].src);assert.ok(blob);assert.deepEqual(Buffer.from(await realRead.call(blob)),pcm([-32768,32767]));
 await loaded(file('second',[5,6,7,8]),view);add=preview(view);add.click();
 assert.match(queueStatus(),/1\/2 · liminal-local-clip.wav/);assert.equal(players.length,1);assert.equal(players[0].count,1);
 btn('Clear station',radio()).click();assert.equal(players[0].paused,true);assert.match(queueStatus(),/No tracks yet/);
 assert(!calls.some(([name])=>/radio|clip|displaySet/i.test(name)),'no file, generation, radio IPC or preference write');
});
