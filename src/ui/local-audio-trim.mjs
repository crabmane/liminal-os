// Owner-selected, session-only lossless PCM crop. No codec, generation,
// source metadata, microphone, network, filesystem write or player here.
export const MAX_WAV_BYTES=4*1024*1024;
export const CLIP_NAME='liminal-local-clip.wav';
const HEADER=44;
const fail=()=>Error('Choose an uncompressed canonical PCM16 mono or stereo WAV, 8–48 kHz, up to 4 MiB, with only fmt and data chunks.');
const byteLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
const blobSize=Object.getOwnPropertyDescriptor(Blob.prototype,'size').get;
const blobType=Object.getOwnPropertyDescriptor(Blob.prototype,'type').get;
// At most one unsettled actual Blob read per shared radio, including across
// panel remounts. A cancelled read still owns that slot until it settles.
const readBlob=Blob.prototype.arrayBuffer,pendingReads=new WeakMap();
const magic=(view,offset,tag)=>[...tag].every((c,i)=>view.getUint8(offset+i)===c.charCodeAt(0));

export function inspectCanonicalWav(buffer){
 let size,view;
 try{size=byteLength.call(buffer);if(size<HEADER+2||size>MAX_WAV_BYTES)throw fail();view=new DataView(buffer);}catch{throw fail();}
 if(!magic(view,0,'RIFF')||view.getUint32(4,true)!==size-8||!magic(view,8,'WAVE')||
    !magic(view,12,'fmt ')||view.getUint32(16,true)!==16||view.getUint16(20,true)!==1||
    !magic(view,36,'data')||view.getUint32(40,true)!==size-HEADER)throw fail();
 const channels=view.getUint16(22,true),sampleRate=view.getUint32(24,true),block=view.getUint16(32,true);
 if(![1,2].includes(channels)||sampleRate<8000||sampleRate>48000||block!==channels*2||
    view.getUint16(34,true)!==16||view.getUint32(28,true)!==sampleRate*block||(size-HEADER)%block)throw fail();
 const frames=(size-HEADER)/block;
 if(!Number.isSafeInteger(frames)||frames<1)throw fail();
 return Object.freeze({channels,sampleRate,frames,bytes:size});
}

const frameNumber=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,6})$/.test(value)?Number(value):null;

export function renderWavClip(buffer,first,end){
 const info=inspectCanonicalWav(buffer),start=frameNumber(first),stop=frameNumber(end);
 if(start===null||stop===null||start>=stop||stop>info.frames||start===0&&stop===info.frames)
  throw Error('Choose a smaller nonempty interval of whole sample frames (end exclusive).');
 const block=info.channels*2,frames=stop-start,size=HEADER+frames*block;
 const output=new Uint8Array(size),source=new Uint8Array(buffer);
 output.set(source.subarray(0,HEADER));
 output.set(source.subarray(HEADER+start*block,HEADER+stop*block),HEADER);
 const header=new DataView(output.buffer);
 header.setUint32(4,size-8,true);header.setUint32(40,size-HEADER,true);
 const checked=inspectCanonicalWav(output.buffer);
 if(checked.frames!==frames||checked.sampleRate!==info.sampleRate||checked.channels!==info.channels)throw fail();
 return {bytes:output.buffer,frames,start,end:stop,sampleRate:info.sampleRate,channels:info.channels};
}

// The real File picker supplies an immutable Blob; use browser intrinsics
// rather than reading source paths, names or caller-provided accessors.
function pickedFile(file){
 if(typeof File!=='function'||!(file instanceof File))throw fail();
 const size=blobSize.call(file),type=blobType.call(file);
 if(!Number.isSafeInteger(size)||size<HEADER+2||size>MAX_WAV_BYTES||
    !['','audio/wav','audio/x-wav','audio/wave','audio/vnd.wave'].includes(type))throw fail();
 return size;
}

export function localAudioTrimPanel({node,button,row,text,radio,isCurrent}){
 const section=node('fieldset',null,{'aria-label':'Local WAV clip editor'});
 const picker=node('input',null,{type:'file',accept:'.wav,audio/wav,audio/x-wav,audio/wave,audio/vnd.wave',hidden:true,'aria-label':'Choose local PCM WAV'});
 const first=node('input',null,{type:'text',inputmode:'numeric',maxlength:7,id:'local-wav-first-frame','aria-label':'First sample frame'});
 const end=node('input',null,{type:'text',inputmode:'numeric',maxlength:7,id:'local-wav-end-frame','aria-label':'End sample frame exclusive'});
 const status=node('p','Choose a local WAV to prepare a clip.',{role:'status','aria-live':'polite'});
 const description=node('p','No local clip selected.',{'aria-live':'polite'});
 let turn=0,source=null,reviewed=null,loadingScope=null;
 const live=(el=section)=>{
  if(!section.isConnected||!el?.isConnected||!section.contains(el)||!isCurrent())return false;
  for(let p=el;p;p=p.parentElement)if(p.inert||p.hasAttribute('inert'))return false;
  return true;
 };
 const scopeCurrent=scope=>scope!==null&&radio.clipScope()===scope;
 const activeSource=()=>live()&&source&&scopeCurrent(source.scope);
 const reset=(message='Choose a local WAV to prepare a clip.')=>{
  turn++;source=null;reviewed=null;loadingScope=null;picker.value='';first.value='';end.value='';
  first.disabled=true;end.disabled=true;review.disabled=true;add.disabled=true;
  description.textContent='No local clip selected.';status.textContent=message;
 };
 const invalidateReview=()=>{
  turn++;reviewed=null;add.disabled=true;
  status.textContent='Review the selected frame interval before adding.';
 };
 const choose=button('Choose local WAV',()=>{if(live(choose))picker.click();});
 const cancel=button('Clear clip editor',()=>{if(live(cancel))reset();});
 const review=button('Review WAV trim',()=>{
  if(!live(review)||!activeSource())return;
  invalidateReview();
  const held=source,scope=held.scope,from=first.value,to=end.value,g=turn;
  try{
   const rendered=renderWavClip(held.buffer,from,to);
   if(!live(review)||turn!==g||source!==held||!scopeCurrent(scope)||first.value!==from||end.value!==to)return;
   reviewed={scope,source:held,from,to,turn:g,bytes:rendered.bytes};
   status.textContent='Exact trimmed copy: '+rendered.frames+' frames · interval ['+rendered.start+', '+rendered.end+') · '+(rendered.frames/rendered.sampleRate).toFixed(3)+' s · '+rendered.bytes.byteLength+
     ' bytes. Ready to add to '+scope.genre+'. Nothing played or added yet.';
   add.disabled=false;
  }catch{if(live(review)&&turn===g)status.textContent='Could not render the selected smaller, nonempty frame interval. Review the bounds and try again.';}
 });
 const add=button('Add trimmed copy to station',()=>{
  const p=reviewed;
  if(!live(add)||!p||p.turn!==turn||p.source!==source||!scopeCurrent(p.scope)||first.value!==p.from||end.value!==p.to)return;
  // Consume this preview before the existing queue notifies any mounted
  // listeners. A second click, copied old button or station ABA cannot add.
  reviewed=null;turn++;add.disabled=true;
  if(radio.addClip(p.bytes,p.scope)){
   reset('Trimmed copy added to '+p.scope.genre+'. Press the station Play control to listen; nothing started automatically.');
  }else if(live(add)){status.textContent='The station changed or the session clip limit was reached. No clip was added.';}
 },true);
 picker.addEventListener('change',async()=>{
  if(!live(picker)){picker.value='';return;}
  const file=picker.files?.length===1?picker.files[0]:null;
  reset();
  if(pendingReads.has(radio)){status.textContent='A previous WAV read is still settling. Choose the file again when it finishes.';return;}
  const g=turn,scope=radio.clipScope(),lease={};loadingScope=scope;
  pendingReads.set(radio,lease);
  status.textContent='Reading selected local WAV…';
  try{
   const size=pickedFile(file),buffer=await readBlob.call(file);
   if(!live(picker)||turn!==g||loadingScope!==scope||!scopeCurrent(scope))return;
   const info=inspectCanonicalWav(buffer);
   if(info.bytes!==size)throw fail();
   if(!live(picker)||turn!==g||loadingScope!==scope||!scopeCurrent(scope))return;
   source={buffer,info,scope};loadingScope=null;
   first.value='0';end.value=String(info.frames);
   first.disabled=false;end.disabled=false;review.disabled=false;
   description.textContent=info.channels+' channel(s) · '+info.sampleRate+' Hz · '+info.frames+' sample frames · '+(info.frames/info.sampleRate).toFixed(3)+' s.';
   status.textContent='Choose a smaller interval of whole sample frames. End is exclusive.';
  }catch{if(live(picker)&&turn===g&&loadingScope===scope&&scopeCurrent(scope))reset('Unsupported or unreadable WAV. Use canonical PCM16 mono/stereo, 8–48 kHz, at most 4 MiB, without extra metadata chunks.');}
  finally{if(pendingReads.get(radio)===lease)pendingReads.delete(radio);}
 });
 for(const input of [first,end])input.addEventListener('input',()=>{if(live(input)&&activeSource())invalidateReview();});
 section.addEventListener('liminal-local-audio-trim-close',()=>reset('Selection cleared. Reopen the clip editor to choose a local WAV.'));
 section.append(node('legend','Local WAV clip editor'),text('Trim an owner-selected PCM16 WAV without changing the original. Only a session copy can be added to the current radio station. No save, autoplay or network.',true),
   row(choose,picker,cancel),description,row(node('label','First frame (0-based)',{for:'local-wav-first-frame'}),first,node('label','End frame (exclusive)',{for:'local-wav-end-frame'}),end),row(review,add),status,
   text('At most 16 generated clips or 32 MiB across stations this session. The normal local-file queues and playback controls are unchanged.',true));
 reset();
 return {section,refresh(){
  if((source&&!scopeCurrent(source.scope))||(loadingScope&&!scopeCurrent(loadingScope)))reset('Station or playback session changed. Choose the local WAV again.');
 }};
}
