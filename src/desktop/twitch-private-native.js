'use strict';
// Source-only privileged native handoff to an in-process protected receiver.
// No IPC/renderer/clipboard/browser/subprocess arguments or public OBS route.
const http=require('node:http');
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {createPrivateTwitchSnapshot,TTL,VERSION}=require('../core/twitch-private-snapshot');
const fail=()=>Error('Private Twitch handoff unavailable.');
const keys=['organizationId','worldId','owner','instance','platform','channelId','sessionId'];
const MAX_ROWS=8,MAX_BYTES=2048,IO_MS=3000;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
function copy(x,ks){
 if(!x||typeof x!=='object'||isProxy(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==ks.length)throw fail();
 const o=Object.create(null);for(const k of ks){const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!Object.hasOwn(d,'value'))throw fail();o[k]=d.value;}return o;
}
function binding(x){
 const b=copy(x,['scope','revision']),s=copy(b.scope,keys);
 if(!id(b.revision)||!id(s.organizationId)||!id(s.worldId)||!s.owner||!s.instance||s.platform!=='twitch'||!id(s.channelId)||!id(s.sessionId))throw fail();
 return {scope:s,revision:b.revision};
}
function selected(input){
 const d=copy(input,['scope','revision','rows']),b=binding({scope:d.scope,revision:d.revision}),a=d.rows;
 if(!a||isProxy(a)||!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length<1||a.length>MAX_ROWS||Reflect.ownKeys(a).length!==a.length+1)throw fail();
 let bytes=0;const rows=[];
 for(let i=0;i<a.length;i++){
   const r=copy(Object.getOwnPropertyDescriptor(a,String(i))?.value,['text','receivedAtMs','receivedElapsedMs']);
   if(typeof r.text!=='string'||r.text.length<1||r.text.length>500||!r.text.trim()||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(r.text)||!Number.isSafeInteger(r.receivedAtMs)||r.receivedAtMs<0||r.receivedAtMs>8640000000000000||!Number.isSafeInteger(r.receivedElapsedMs)||r.receivedElapsedMs<0)throw fail();
   bytes+=Buffer.byteLength(r.text);if(bytes>MAX_BYTES)throw fail();rows.push(r);
 }
 return {...b,rows};
}
const matches=(a,b)=>a.revision===b.revision&&keys.every(k=>a.scope[k]===b.scope[k]);
const closed=s=>s?.closeConfirmed===true&&s.bindingPending===false&&s.listenerOpen===false&&s.cleanupPending===false&&s.trackedSockets===0&&s.cleanupFailed===false;
// Trusted in-process receiver: capability only exists in this lexical call.
// No arbitrary host or request options, no redirect handling.
function receive(url,expected,signal,active){
 if(typeof url!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/private-twitch\/[A-Za-z0-9_-]{43}$/.test(url))throw fail();
 const u=new URL(url);if(u.href!==url||Number(u.port)>65535||!active()||signal.aborted)throw fail();
 const bytes=Buffer.from(expected,'utf8'),deadline=process.hrtime.bigint()+BigInt(IO_MS)*1000000n;
 return new Promise((resolve,reject)=>{
  let req,res,timer,done=false;let read=0;const buffer=Buffer.alloc(bytes.length);
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);if(!ok){req?.destroy();res?.destroy();buffer.fill(0);return reject(fail());}buffer.fill(0);resolve(true);};
  const cancel=()=>finish(false),current=()=>!done&&!signal.aborted&&active()&&process.hrtime.bigint()<deadline;
  signal.addEventListener('abort',cancel,{once:true});timer=setTimeout(cancel,IO_MS);
  try{
   if(!current())return cancel();
   req=http.request({hostname:'127.0.0.1',port:Number(u.port),path:u.pathname,method:'GET',agent:false,headers:{Connection:'close',Accept:'application/json'},maxHeaderSize:4096,insecureHTTPParser:false},r=>{
    res=r;
    if(!current()||r.statusCode!==200||r.headers['content-type']!=='application/json; charset=utf-8'||r.headers['content-length']!==String(bytes.length)||r.headers['transfer-encoding']||r.headers['content-encoding'])return cancel();
    r.on('data',chunk=>{if(!current()||!Buffer.isBuffer(chunk)||!chunk.length||chunk.length>buffer.length-read)return cancel();chunk.copy(buffer,read);read+=chunk.length;});
    r.on('aborted',cancel);r.on('error',cancel);r.on('end',()=>finish(current()&&r.complete&&r.rawTrailers.length===0&&read===bytes.length&&buffer.equals(bytes)));
   });
   req.on('error',cancel);if(!current())return cancel();req.end();
  }catch{cancel();}
 });
}
function createNativePrivateTwitchHandoff({selection,current,guard,dialog,now=Date.now,elapsed=()=>Math.floor(performance.now())}={}){
 if([selection,current,now,elapsed].some(f=>typeof f!=='function')||typeof guard?.dialog!=='function'||typeof guard?.canProceed!=='function'||typeof dialog?.showMessageBox!=='function')throw fail();
 let slot=null,sticky=false;
 function observe(){const v=slot?.source?.observe();return {busy:!!slot,cleanupPending:!!v&&!closed(v),cleanupFailed:sticky||v?.cleanupFailed===true};}
 function stop(){const s=slot;if(s){s.cancelled=true;s.batch=null;s.receipt=null;s.controller.abort();s.source?.stop();if(s.phase==='approved'){clearTimeout(s.timer);slot=null;}}return observe();}
 function valid(s){
  if(slot!==s||s.cancelled)return false;
  try{
   if(!guard.canProceed('twitch')||slot!==s||s.cancelled||!matches(s.batch,binding(current()))||slot!==s||s.cancelled)return false;
   const w=now(),m=elapsed(),h=process.hrtime.bigint();
   if(slot!==s||s.cancelled||!Number.isSafeInteger(w)||!Number.isSafeInteger(m)||w<s.wall||m<s.mono||h<s.hr||h>=s.deadline||
      !s.batch.rows.every(r=>r.receivedAtMs<=w&&r.receivedElapsedMs<=m&&w-r.receivedAtMs<TTL&&m-r.receivedElapsedMs<TTL))return false;
   if(!matches(s.batch,binding(current()))||slot!==s||s.cancelled||process.hrtime.bigint()>=s.deadline)return false;
   s.wall=w;s.mono=m;s.hr=h;return true;
  }catch{return false;}
 }
 async function review(){
  if(slot||sticky)throw fail();
  // Reserve slot before invoking any trusted callback; stop cannot revive it.
  const s={phase:'confirming',receipt:null,cancelled:false,controller:new AbortController(),source:null,timer:null,hr:process.hrtime.bigint()};
  slot=s;let result='unavailable';
  try{
   s.batch=selected(selection());s.wall=now();s.mono=elapsed();
   if(!Number.isSafeInteger(s.wall)||!Number.isSafeInteger(s.mono))throw fail();
   const remaining=Math.min(...s.batch.rows.map(r=>Math.min(TTL-(s.wall-r.receivedAtMs),TTL-(s.mono-r.receivedElapsedMs))));
   if(!Number.isSafeInteger(remaining)||remaining<=0||remaining>TTL)throw fail();
   s.deadline=s.hr+BigInt(remaining)*1000000n;if(!valid(s))throw fail();
   s.timer=setTimeout(()=>{if(slot===s)stop();},Math.max(0,Number((s.deadline-process.hrtime.bigint())/1000000n)));s.timer.unref?.();
   const detail='Exact selected manual Twitch receipts (untrusted literal text; may include self-disclosed personal information). Deliver once to the bundled private in-process local receiver. No browser, public OBS, model, publication, clipboard, or persistence. Expires within 30 seconds of original receipt.\n\n'+
     s.batch.rows.map((r,i)=>String(i+1)+'. UTC '+new Date(r.receivedAtMs).toISOString()+' — '+JSON.stringify(r.text)).join('\n');
   const answer=await guard.dialog('twitch',owner=>valid(s)&&owner===s.batch.scope.owner?dialog.showMessageBox(owner,{type:'question',title:'Private local Twitch snapshot',message:'Approve exactly these selected literal messages for one local delivery?',detail,buttons:['Cancel','Approve one local delivery'],defaultId:0,cancelId:0,noLink:true}):null);
   if(!answer||isProxy(answer)||Object.getOwnPropertyDescriptor(answer,'response')?.value!==1||!valid(s)){result='cancelled';throw fail();}
   s.receipt=randomUUID();s.phase='approved';
   return {status:'approved-awaiting-dispatch',receipt:s.receipt,cleanupFailed:false};
  }catch{
   clearTimeout(s.timer);s.batch=null;s.receipt=null;if(slot===s)slot=null;
   return {status:result,cleanupFailed:sticky};
  }
 }
 async function dispatch(receipt){
  const s=slot;
  if(!s||s.phase!=='approved'||typeof receipt!=='string'||receipt!==s.receipt)throw fail();
  s.receipt=null;s.phase='dispatching';let result='unavailable';
  try{
   if(!valid(s))throw fail();
   s.source=createPrivateTwitchSnapshot({scope:()=>valid(s)?s.batch.scope:null,now,elapsed});
   if(!valid(s))throw fail();
   const capability=await s.source.start({approved:true,scope:s.batch.scope,rows:s.batch.rows});
   if(!valid(s))throw fail();
   const expected=JSON.stringify({version:VERSION,platform:'twitch',messages:s.batch.rows.map(r=>({text:r.text,receivedAtMs:r.receivedAtMs}))});
   if(await receive(capability.url,expected,s.controller.signal,()=>valid(s))&&valid(s))result='delivered';
  }catch{}
  finally{
   clearTimeout(s.timer);s.source?.stop();
   if(s.source){
    const until=process.hrtime.bigint()+4000000000n;
    while(!closed(s.source.observe())&&process.hrtime.bigint()<until&&s.source.observe().cleanupFailed===false)await new Promise(r=>setTimeout(r,10));
    if(!closed(s.source.observe())){sticky=true;result='cleanup-unconfirmed';}
   }
   if(result==='delivered'&&!valid(s))result='cancelled';
   s.batch=null;if(slot===s)slot=null;
  }
  return {status:result,cleanupFailed:sticky};
 }
 return Object.freeze({review,dispatch,stop,observe});
}
module.exports={createNativePrivateTwitchHandoff};
