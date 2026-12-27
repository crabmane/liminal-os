import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {inspectCanonicalWav,renderWavClip,parseWavIntervals,MAX_WAV_BYTES,CLIP_NAME} from '../src/ui/local-audio-trim.mjs';
import {createRadio} from '../src/ui/dream-radio.mjs';

// Inert PCM test vectors, not music. Every byte is checked.
function wav(samples,{channels=1,rate=8000}={}){
 const size=44+samples.length*2,bytes=new ArrayBuffer(size),v=new DataView(bytes),a=new Uint8Array(bytes);
 function tag(at,s){a.set([...s].map(x=>x.charCodeAt(0)),at);}
 tag(0,'RIFF');v.setUint32(4,size-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);
 v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);
 tag(36,'data');v.setUint32(40,samples.length*2,true);samples.forEach((n,i)=>v.setInt16(44+i*2,n,true));return bytes;
}
const raw=b=>Buffer.from(b),copy=b=>b.slice(0);
test('canonical PCM16 stereo/mono crop reproduces exactly selected whole frames and unchanged original bytes',()=>{
 for(const [channels,rate,samples,expected] of [[1,8000,[-32768,0,32767,-1],[0,32767]],
  [2,48000,[-32768,32767,0,-1,7,-8,1,2],[0,-1,7,-8]]]){
  const source=wav(samples,{channels,rate}),before=raw(copy(source)),meta=inspectCanonicalWav(source);
  assert.deepEqual(meta,{channels,sampleRate:rate,frames:4,bytes:source.byteLength});
  const clip=renderWavClip(source,'1','3');
  assert.deepEqual({frames:clip.frames,start:clip.start,end:clip.end,sampleRate:clip.sampleRate,channels:clip.channels},{frames:2,start:1,end:3,sampleRate:rate,channels});
  assert.deepEqual(raw(clip.bytes),raw(wav(expected,{channels,rate})));
  assert.deepEqual(raw(source),before);
  assert.notEqual(clip.bytes,source);
 }
 const b=wav([0,1,2,3]);
 assert.deepEqual(raw(renderWavClip(b,'0','1').bytes),raw(wav([0])));
 assert.deepEqual(raw(renderWavClip(b,'3','4').bytes),raw(wav([3])));
 for(const [x,y] of [['0','4'],['0','0'],['3','2'],['2','5'],['-1','2'],['01','2'],[' 1','3'],['1.0','3'],['1e0','3'],[1,'3'],['1',3],['99999999','3'],['','3']])
  assert.throws(()=>renderWavClip(b,x,y),/whole sample frames/);
});
test('only exact bounded RIFF PCM16 frames are accepted; malformed or metadata-bearing files cannot render',()=>{
 const b=wav([0,1,2,3]),invalid=[null,undefined,raw(b),new SharedArrayBuffer(64),new ArrayBuffer(45),new ArrayBuffer(MAX_WAV_BYTES+1)];
 const mutate=(offset,value,width)=>{const x=copy(b),v=new DataView(x);if(width===1)v.setUint8(offset,value);else if(width===2)v.setUint16(offset,value,true);else v.setUint32(offset,value,true);return x;};
 for(const [offset,value,width] of [[0,0,1],[4,0xffffffff,4],[8,0,1],[12,0,1],[16,18,4],[20,3,2],[22,0,2],[22,3,2],[24,7999,4],[24,48001,4],[28,0,4],[32,3,2],[34,8,2],[36,0,1],[40,0,4],[40,9,4]])invalid.push(mutate(offset,value,width));
 invalid.push(b.slice(0,-1),wav([]));
 // LIST metadata or an extra duplicate data chunk is never silently stripped
 // or interpreted as samples. The accepted input format has exactly 44 header bytes.
 for(const tag of ['LIST','data']){
  const x=new ArrayBuffer(b.byteLength+8),a=new Uint8Array(x);a.set(new Uint8Array(b).slice(0,36));a.set([...tag].map(c=>c.charCodeAt(0)),36);a.set(new Uint8Array(b).slice(36),44);new DataView(x).setUint32(4,x.byteLength-8,true);invalid.push(x);
 }
 for(const x of invalid){assert.throws(()=>inspectCanonicalWav(x),/canonical PCM16/);assert.throws(()=>renderWavClip(x,'0','1'),/canonical PCM16/);}
 const oddStereo=wav([0,1,2],{channels:2});assert.throws(()=>inspectCanonicalWav(oddStereo),/canonical PCM16/);
 const max=new ArrayBuffer(MAX_WAV_BYTES),v=new DataView(max);new Uint8Array(max).set(new Uint8Array(wav([0,0],{channels:2})).slice(0,44));v.setUint32(4,max.byteLength-8,true);v.setUint32(40,max.byteLength-44,true);
 assert.equal(inspectCanonicalWav(max).bytes,MAX_WAV_BYTES);
 const cut=renderWavClip(max,'1','2');assert.equal(cut.bytes.byteLength,48);
});
test('trimmed copy consumes the exact station token, joins the original queue and only explicit Play gets its actual WAV',async()=>{
 const players=[];const radio=createRadio(()=>{},url=>{const a={url,paused:true,play(){this.paused=false;this.onplaying();return Promise.resolve();},pause(){this.paused=true;},removeAttribute(){},load(){}};players.push(a);return a;});
 const b=renderWavClip(wav([0,1,2]),'1','3').bytes,token=radio.clipScope();
 assert.equal(radio.addClip(b,{genre:token.genre}),false);
 assert.equal(radio.addClip(new ArrayBuffer(48),token),false);
 assert.equal(radio.snapshot().count,0);
 radio.tune('Bossa Nova');radio.tune(token.genre);
 assert.equal(radio.addClip(b,token),false,'station ABA');
 const t=radio.clipScope();assert.equal(radio.addClip(b,t),true);
 assert.equal(radio.addClip(b,t),false,'one use');
 assert.equal(radio.snapshot().count,1);assert.equal(radio.snapshot().name,CLIP_NAME);assert.equal(players.length,0);
 await radio.toggle();assert.equal(players.length,1);const blob=resolveObjectURL(players[0].url);assert.ok(blob);
 assert.equal(blob.type,'audio/wav');assert.deepEqual(raw(await blob.arrayBuffer()),raw(b));
 const old=radio.clipScope();radio.stop();assert.equal(radio.addClip(b,old),false);assert.equal(resolveObjectURL(players[0].url),undefined);
 radio.clear();assert.equal(radio.snapshot().count,0);
});
test('generated clip count and byte limits bound session copies without limiting existing regular local queue',()=>{
 const r=createRadio(()=>{}),clip=renderWavClip(wav([0,1]),'0','1').bytes;
 for(let i=0;i<16;i++)assert.equal(r.addClip(clip,r.clipScope()),true);
 assert.equal(r.addClip(clip,r.clipScope()),false);assert.equal(r.snapshot().count,16);
 r.add([new File(['regular'],'owner.wav',{type:'audio/wav'})]);assert.equal(r.snapshot().count,17);
 r.clear();assert.equal(r.snapshot().count,0);
 const max=new ArrayBuffer(MAX_WAV_BYTES),v=new DataView(max);new Uint8Array(max).set(new Uint8Array(wav([0,0],{channels:2})).slice(0,44));v.setUint32(4,max.byteLength-8,true);v.setUint32(40,max.byteLength-44,true);
 for(let i=0;i<8;i++)assert.equal(r.addClip(max,r.clipScope()),true);
 assert.equal(r.addClip(clip,r.clipScope()),false,'32 MiB maximum');
 r.tune('Bossa Nova');assert.equal(r.addClip(clip,r.clipScope()),false,'session-wide cap');
 r.tune('Commercial Vaporwave');r.clear();assert.equal(r.addClip(clip,r.clipScope()),true);
});

test('bounded render intervals reject malformed, duplicate and whole-file jobs before any render',()=>{
 const src=wav([0,1,2,3]);
 assert.deepEqual(parseWavIntervals(src,'0:1\n1:3\n3:4'),[{first:'0',end:'1'},{first:'1',end:'3'},{first:'3',end:'4'}]);
 for(const draft of [null,undefined,{},'','0:4','1:1','1:5','1:2\n1:2','1:2\n',' 1:2','01:2','1:2\r\n2:3','1:2:3','1:2\n2:3\n0:1\n3:4\n0:3','1:2\u0000','1:99999999'])assert.throws(()=>parseWavIntervals(src,draft));
});
test('atomic clip batch preserves existing player and queue, no partial add on malformed/capacity/stale input',async()=>{
 const players=[];const r=createRadio(()=>{},url=>{const a={url,paused:true,play(){this.paused=false;this.onplaying();return Promise.resolve();},pause(){this.paused=true;},removeAttribute(){},load(){}};players.push(a);return a;});
 const source=wav([0,1,2,3]),clips=['0','1','2','3'].map((x,i)=>renderWavClip(source,x,String(i+1)).bytes);
 const token=r.clipScope();let getterCalls=0;const bad=[clips[0],clips[1]];Object.defineProperty(bad,'1',{get(){getterCalls++;return clips[1];}});
 for(const batch of [null,[],Array(2),bad,[clips[0],new ArrayBuffer(48)],[...clips,clips[0]]]){assert.equal(r.addClips(batch,token),false);assert.equal(r.snapshot().count,0);assert.equal(r.clipScope(),token);}
 assert.equal(getterCalls,0);
 assert.equal(r.addClips(clips,token),true);assert.equal(r.addClips(clips,token),false);assert.equal(players.length,0);
 for(let i=0;i<4;i++){
  if(i===0)await r.toggle();else r.next();
  const player=players[i],blob=resolveObjectURL(player.url);assert.ok(blob);assert.deepEqual(raw(await blob.arrayBuffer()),raw(wav([i])));
 }
 assert.equal(players.length,4);
 for(let i=0;i<11;i++)assert.equal(r.addClip(clips[0],r.clipScope()),true);
 const live=r.clipScope();assert.equal(r.addClips(clips.slice(0,2),live),false);assert.equal(r.snapshot().count,15);assert.equal(r.snapshot().at,3);assert.equal(r.clipScope(),live);
 assert.equal(r.addClip(clips[0],live),true);assert.equal(r.snapshot().count,16);
 r.tune('Bossa Nova');assert.equal(r.addClips(clips,r.clipScope()),false);assert.equal(r.snapshot().count,0);
 r.tune('Commercial Vaporwave');assert.equal(r.snapshot().count,16);r.stop();r.clear();
 const max=new ArrayBuffer(MAX_WAV_BYTES),v=new DataView(max);new Uint8Array(max).set(new Uint8Array(wav([0,0],{channels:2})).slice(0,44));v.setUint32(4,max.byteLength-8,true);v.setUint32(40,max.byteLength-44,true);
 assert.equal(r.addClips([max,max,max,max],r.clipScope()),true);
 assert.equal(r.addClips([max,max,max],r.clipScope()),true);
 assert.equal(r.addClips([max,clips[0]],r.clipScope()),false);assert.equal(r.snapshot().count,7);
 assert.equal(r.addClip(max,r.clipScope()),true);assert.equal(r.snapshot().count,8);
});

test('batch accepts only a bounded dense own-data snapshot; hostile Proxy cannot enlarge or reenter clip add',()=>{
 const r=createRadio(()=>{}),clip=renderWavClip(wav([0,1]),'0','1').bytes,scope=r.clipScope();
 let lengthGets=0,descriptorReads=0,attempted=false;
 const fluctuating=new Proxy([clip,clip,clip,clip,clip],{get(target,key,receiver){
  if(key==='length')return ++lengthGets<3?4:5;
  return Reflect.get(target,key,receiver);
 }});
 const extras=[clip];extras.extra=true;
 const symbols=[clip];symbols[Symbol('extra')]=true;
 const hidden=[clip];Object.defineProperty(hidden,'0',{enumerable:false});
 const syntheticTooLong=new Proxy([clip],{getOwnPropertyDescriptor(target,key){if(key==='length')return {value:1000000,writable:true,enumerable:false,configurable:false};return Reflect.getOwnPropertyDescriptor(target,key);}});
 const omitted=new Proxy([clip,clip],{ownKeys(){return ['length','0'];}});
 const extraKeys=new Proxy([clip],{ownKeys(){return ['length','0','other'];}});
 const accessor=new Proxy([clip],{getOwnPropertyDescriptor(target,key){if(key==='0')return {get(){assert.fail('must not invoke getter');},enumerable:true,configurable:true};return Reflect.getOwnPropertyDescriptor(target,key);}});
 for(const x of [fluctuating,extras,symbols,hidden,syntheticTooLong,omitted,extraKeys,accessor,[,clip]]){assert.equal(r.addClips(x,scope),false);assert.equal(r.snapshot().count,0);assert.equal(r.clipScope(),scope);}
 assert.equal(lengthGets,0);
 const current=new Proxy([clip,clip],{getOwnPropertyDescriptor(target,key){
  if(key==='length')descriptorReads++;
  if(key==='0'){attempted=true;assert.equal(r.addClip(clip,scope),false);}
  return Reflect.getOwnPropertyDescriptor(target,key);
 }});
 assert.equal(r.addClips(current,scope),true);assert.equal(descriptorReads,1);assert.equal(attempted,true);assert.equal(r.snapshot().count,2);
 const old=r.clipScope(),stale=new Proxy([clip],{getOwnPropertyDescriptor(target,key){
  if(key==='0'){r.tune('Bossa Nova');r.tune('Commercial Vaporwave');}
  return Reflect.getOwnPropertyDescriptor(target,key);
 }});
 assert.equal(r.addClips(stale,old),false);assert.equal(r.snapshot().count,2);assert.notEqual(r.clipScope(),old);
});
