import {inspectCanonicalWav} from './local-audio-trim.mjs';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(v,k)??{},'value'));
const typed=Object.getPrototypeOf(Uint8Array.prototype),get=k=>Object.getOwnPropertyDescriptor(typed,k).get;
const digest=async s=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
function speechWav(v){
 if(!(v instanceof Uint8Array)||['length','byteLength','byteOffset','buffer'].some(k=>Object.hasOwn(v,k)))throw Error();
 const n=get('byteLength').call(v);if(n<46||n>480044)throw Error();
 const copy=new Uint8Array(n);copy.set(new Uint8Array(get('buffer').call(v),get('byteOffset').call(v),n));
 const i=inspectCanonicalWav(copy.buffer);if(i.channels!==1||i.sampleRate!==16000||i.frames>240000||!copy.subarray(44).some(x=>x!==0))throw Error();
 return {bytes:copy.buffer,seconds:i.frames/16000};
}
export function localSpeechPanel({node,button,row,text,radio,speechCurrent,speechCall}){
 const root=node('section',null,{'aria-label':'Local speech preview'}),input=node('textarea',null,{'aria-label':'Text for local speech',maxlength:'160',rows:'3'}),status=node('p',null,{role:'status','aria-live':'polite'});
 let epoch=0,ticket=null,held=null,permit=null,obsolete=false;
 const current=()=>!obsolete&&root.isConnected&&speechCurrent();
 function clear({permanent=false,erase=true,notice='Local speech preview cleared.'}={}){
  if(permanent)obsolete=true;
  epoch++;const old=ticket,oldPermit=permit;ticket=null;held=null;permit=null;
  if(erase)input.value='';
  status.textContent=notice;render.disabled=obsolete;play.disabled=true;stop.disabled=obsolete;
  if(oldPermit){try{radio.clearSpeech(oldPermit);}catch{status.textContent='Local speech cleared; playback cleanup could not be confirmed.';}}
  if(old)void Promise.resolve(speechCall('localSpeechCancel',{ticket:old})).catch(()=>{});
 }
 const render=button('Review and render local speech…',async()=>{
  if(!current()||ticket)return;
  const phrase=input.value;
  if(typeof phrase!=='string'||!phrase||phrase.length>160){status.textContent='Enter bounded plain English text.';return;}
  clear({erase:false,notice:'Awaiting one native approval.'});
  const id=globalThis.crypto.randomUUID(),mine=++epoch,scope=radio.speechScope();ticket=id;permit=scope;render.disabled=true;
  const live=()=>mine===epoch&&current()&&input.value===phrase&&radio.speechScope()===scope;
  try{
   const hash=await digest(phrase);if(!live())return;
   const v=await speechCall('localSpeechRun',{ticket:id,text:phrase});if(!live())return;
   if(!exact(v,['status','ticket','sha256','wav'])||v.status!=='rendered'||v.ticket!==id||v.sha256!==hash)throw Error();
   const result=speechWav(v.wav);if(!live())return;
   held={bytes:result.bytes,phrase};status.textContent='Local speech rendered · '+result.seconds.toFixed(2)+' seconds. Press Play to hear it once.';play.disabled=false;
  }catch{if(mine===epoch&&current()){held=null;status.textContent='Local speech unavailable, refused or stopped. Nothing saved.';}}
  finally{if(mine===epoch){ticket=null;render.disabled=obsolete;if(!live())clear({permanent:obsolete});}}
 });
 const play=button('Play local speech once',()=>{
  if(!current()||!held||!permit)return;
  if(radio.speechScope()!==permit||input.value!==held.phrase){clear({notice:'Text or audio selection changed. Render a fresh preview.'});return;}
  const bytes=held.bytes;held=null;play.disabled=true;
  if(radio.playSpeech(bytes,permit))status.textContent='Playback requested on the shared local audio player. Use Stop or Clear to discard.';
  else clear({notice:'Playback unavailable. Render a fresh preview.'});
 },false,true);
 const stop=button('Stop and clear local speech',()=>clear());
 input.addEventListener('input',()=>clear({erase:false,notice:'Text changed. Render a fresh preview.'}));
 root.addEventListener('liminal-speech-close',()=>clear({permanent:true}));
 root.addEventListener('liminal-speech-clear',()=>clear());
 root.append(node('h3','Creative Studio · local speech preview'),text('Type short plain English text (160 ASCII characters, 25 words maximum). Optional installed Linux FFmpeg/libflite uses a synthetic English voice. Review the exact text in the native approval. Play is separate; no microphone, recording, upload, save, genre queue or history. Do not enter sensitive text. Stop and Clear discard this preview.',true),input,row(render,play,stop),status);
 return root;
}
