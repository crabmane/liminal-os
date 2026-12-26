'use strict';
// Two fixed native diagnostic profiles share one implementation. No inference,
// credentials, arbitrary endpoint, daemon start or retry.
const http=require('node:http');
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {types}=require('node:util');
const {parseLmStudioInventory,LIMIT:LM_LIMIT}=require('./lm-studio-inventory');
const LIMIT=Object.freeze({bytes:1024,headers:4096,fragments:128,reviewMs:30000,readMs:3000});
const fail=()=>Error('Local read-only diagnostic unavailable or stopped.');
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!types.isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const fields=['organizationId','worldId','instance','owner'];
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=s=>exact(s,fields)&&typeof s.organizationId==='string'&&s.organizationId.length>0&&typeof s.worldId==='string'&&s.worldId.length>0&&ref(s.owner)&&ref(s.instance);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&fields.every(k=>a[k]===b[k]);
const clock=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER;
// A deliberately narrow official version response; reject custom/development
// builds outside the bounded grammar, do not expose arbitrary server strings.
const versionOk=x=>typeof x==='string'&&x.length<=40&&/^(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})(?:-(?:alpha|beta|rc)(?:[.-]?(?:0|[1-9][0-9]{0,3}))?)?(?![\s\S])/.test(x);
function parseVersion(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>LIMIT.bytes||!bytes.every(x=>x<=127))throw fail();
 // Single literal key and unescaped semantic version; duplicate keys, BOM,
 // unknown members, escaped or Unicode content cannot slip through JSON.parse.
 const m=/^[ \t\r\n]*\{[ \t\r\n]*"version"[ \t\r\n]*:[ \t\r\n]*"([A-Za-z0-9.-]+)"[ \t\r\n]*\}[ \t\r\n]*(?![\s\S])/.exec(bytes.toString('ascii'));
 if(!m||!versionOk(m[1]))throw fail();return m[1];
}
function responseLength(res,limit){
 if(res.statusCode!==200||res.httpVersion!=='1.1'||!Array.isArray(res.rawHeaders)||res.rawHeaders.length%2||res.rawHeaders.length>64)throw fail();
 const h=new Map();let size=0;
 for(let i=0;i<res.rawHeaders.length;i+=2){
  const n=res.rawHeaders[i],v=res.rawHeaders[i+1];
  if(typeof n!=='string'||typeof v!=='string'||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(n)||/[^\x20-\x7e]/.test(v))throw fail();
  const k=n.toLowerCase();size+=n.length+v.length+4;
  if(size>LIMIT.headers||h.has(k)||k==='via'||k==='forwarded'||k.startsWith('x-forwarded-')||k.startsWith('proxy-')||['upgrade','location','trailer','set-cookie'].includes(k))throw fail();
  h.set(k,v);
 }
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(h.get('content-type')??'')||
   (h.has('content-encoding')&&h.get('content-encoding').toLowerCase()!=='identity')||
   (h.has('transfer-encoding')&&(h.get('transfer-encoding').toLowerCase()!=='chunked'||h.has('content-length'))))throw fail();
 const len=h.get('content-length');
 if(len===undefined)return null;
 if(!/^(?:0|[1-9][0-9]{0,5})$/.test(len)||+len<1||+len>limit)throw fail();
 return +len;
}
function createOllamaVersionNativeConsent({guard,dialog}){
 return async owner=>(await guard.dialog('advisory',w=>w===owner?dialog.showMessageBox(w,{type:'question',title:'Review local Ollama version check?',
  message:'Approve one request to the local version endpoint?',
  detail:'Fixed GET http://127.0.0.1:11434/api/version. No authentication, model names, prompts, body, execution, installation, polling, fallback or persistent permission. A local process may impersonate or relay this endpoint. A version response does not verify Ollama identity, inference health or privacy. After approval, separately choose Read approved local version in the still-open Server Room.',
  buttons:['Cancel','Approve one local version read'],defaultId:0,cancelId:0,noLink:true}):null))?.response===1;
}
function createLmStudioNativeConsent({guard,dialog}){
 return async owner=>(await guard.dialog('advisory',w=>w===owner?dialog.showMessageBox(w,{type:'question',title:'Review local LM Studio model counts?',
  message:'Approve one read-only model inventory request?',
  detail:'Fixed GET http://127.0.0.1:1234/api/v1/models. No credentials, prompts, body, model execution, load/unload, download, polling, fallback or persistent permission. The native process discards names, IDs and configurations; only reported counts by type and loaded counts are shown. Protected endpoints are unavailable; do not disable authentication. A local process may impersonate or relay this endpoint. After approval, separately choose Read approved LM Studio counts in the still-open Server Room.',
  buttons:['Cancel','Approve one local model count read'],defaultId:0,cancelId:0,noLink:true}):null))?.response===1;
}
// These fixed configurations are module-private, never chosen by renderer data.
const OLLAMA=Object.freeze({port:11434,path:'/api/version',prefix:'ollamaVersion',bytes:LIMIT.bytes,fragments:LIMIT.fragments,
 project:bytes=>({version:parseVersion(bytes)})});
const LM_STUDIO=Object.freeze({port:1234,path:'/api/v1/models',prefix:'lmStudioInventory',bytes:LM_LIMIT.bytes,fragments:LM_LIMIT.fragments,
 project:bytes=>({snapshot:parseLmStudioInventory(bytes)})});
function createOllamaVersionSession(options){return createLocalDiagnosticSession(OLLAMA,options);}
function createLmStudioInventorySession(options){return createLocalDiagnosticSession(LM_STUDIO,options);}
function createLocalDiagnosticSession(profile,{scope,canProceed,confirm,request=http.request,mono=()=>performance.now(),wall=Date.now}={}){
 if([scope,canProceed,confirm,request,mono,wall].some(x=>typeof x!=='function'))throw fail();
 let slot=null,failed=false;
 function actual(){try{const s=scope();return scopeOk(s)?{...s}:null;}catch{return null;}}
 function checkTime(item,deadline){
  const t=mono();
  if(slot!==item||item.cancelled||failed||!clock(t)||t<item.last||t>=deadline)throw fail();
  item.last=t;
 }
 function valid(item,deadline=item.expires){
  try{
   checkTime(item,deadline);
   if(canProceed()!==true||!same(item.scope,actual()))return false;
   checkTime(item,deadline);return true;
  }catch{return false;}
 }
 function stop(item){
  if(!item||slot!==item)return;
  item.cancelled=true;item.receipt=null;
  if(item.phase==='ready')slot=null;
  else if(item.phase==='reading')item.stop?.();
 }
 async function review(input){
  if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
  if(slot?.phase==='ready')stop(slot);
  if(slot||failed)throw fail();
  const start=mono();if(!clock(start))throw fail();
  const item={ticket:input.ticket,scope:null,last:start,expires:start+LIMIT.reviewMs,phase:'review',cancelled:false,receipt:null};slot=item;
  try{
   item.scope=actual();if(!valid(item)||await confirm(item.scope.owner)!==true||!valid(item))return {status:'cancelled',ticket:item.ticket};
   item.receipt=randomUUID();item.phase='ready';
   return {status:'approved-awaiting-dispatch',ticket:item.ticket,receipt:item.receipt};
  }catch{return {status:'unavailable',ticket:item.ticket};}
  finally{if(slot===item&&item.phase!=='ready')slot=null;}
 }
 function dispatch(input){
  if(!exact(input,['ticket','receipt'])||!uuid(input.ticket)||!uuid(input.receipt))throw fail();
  const item=slot;
  if(!item||item.phase!=='ready'||item.ticket!==input.ticket||item.receipt!==input.receipt)throw fail();
  item.phase='reading';item.receipt=null;
  const unavailable={status:'unavailable',ticket:item.ticket};
  return new Promise(resolve=>{
   let req,res,timer,requestClosed=false,responseClosed=true,attached=false,complete=false,delivered=false,result=unavailable;
   const sockets=new Set();
   const deliver=v=>{if(!delivered){delivered=true;resolve(v);}};
   const closed=()=>{
    if(!attached||!requestClosed||!responseClosed||sockets.size||slot!==item)return;
    clearTimeout(timer);
    if(!complete||item.cancelled||failed||!valid(item,deadline))result=unavailable;
    deliver(result);item.stop=null;slot=null;
   };
   const track=s=>{
    if(!s||sockets.has(s))return;
    // The actual HTTP socket is attached before request completion; its
    // observed close, not destroy(), establishes cleanup.
    sockets.add(s);s.once('close',()=>{sockets.delete(s);closed();});
   };
   function stopRead(){
    item.cancelled=true;clearTimeout(timer);deliver(unavailable);
    try{res?.destroy();}catch{failed=true;}
    try{req?.destroy();}catch{failed=true;}
   }
   item.stop=stopRead;
   let deadline=item.expires;
   function check(){if(!valid(item,deadline)){stopRead();return false;}return true;}
   try{
    const start=mono();if(!clock(start)||start<item.last)throw fail();
    deadline=Math.min(item.expires,start+LIMIT.readMs);
    if(!check())throw fail();
    timer=setTimeout(stopRead,Math.ceil(deadline-item.last));
    if(!check())throw fail();
    req=request({hostname:'127.0.0.1',port:profile.port,path:profile.path,method:'GET',agent:false,maxHeaderSize:LIMIT.headers,
     headers:{Accept:'application/json','Accept-Encoding':'identity',Connection:'close'}},r=>{
     res=r;responseClosed=false;r.once('close',()=>{responseClosed=true;closed();});track(r.socket);
     r.on('error',stopRead);r.on('aborted',stopRead);
     if(item.cancelled||!check()){stopRead();return;}
     try{
      const declared=responseLength(r,profile.bytes);let size=0;const chunks=[];
      r.on('data',part=>{
       if(item.cancelled||!check())return;
       try{
        if(!Buffer.isBuffer(part)||Object.hasOwn(part,'length')||Object.hasOwn(part,'byteLength')||part.length<1||chunks.length>=profile.fragments||part.length>profile.bytes-size||(declared!==null&&part.length>declared-size))throw fail();
        size+=part.length;chunks.push(Buffer.from(part));
       }catch{stopRead();}
      });
      r.on('end',()=>{
       if(item.cancelled||!check())return;
       try{
        if(r.complete!==true||r.rawTrailers?.length||(declared!==null&&size!==declared))throw fail();
        const projection=profile.project(Buffer.concat(chunks,size)),stamp=wall();
        if(!Number.isSafeInteger(stamp)||stamp<0||stamp>8640000000000000||!check())throw fail();
        result={status:'reported-closed',ticket:item.ticket,...projection,measuredAt:new Date(stamp).toISOString()};complete=true;
       }catch{stopRead();}
      });
     }catch{stopRead();}
    });
    req.on('error',stopRead);req.on('socket',track);track(req.socket);
    req.once('close',()=>{requestClosed=true;closed();});
    req.on('upgrade',(_r,s)=>{track(s);s.destroy();stopRead();});
    req.on('connect',(_r,s)=>{track(s);s.destroy();stopRead();});
    attached=true;
    if(!check())throw fail();
    req.end();
   }catch{
    stopRead();
    if(!req){attached=requestClosed=true;closed();}
    else if(!attached)failed=true; // unknown request closure must not reopen authority
   }
  });
 }
 function cancel(input){
  if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
  if(!slot||slot.ticket!==input.ticket)return {status:'not-active',ticket:input.ticket};
  stop(slot);return {status:'cancel-requested',ticket:input.ticket};
 }
 return Object.freeze({clear:()=>stop(slot),observeCleanup:()=>({active:slot?.phase==='reading'&&!slot.cancelled||false,pending:slot?.phase==='reading'&&slot.cancelled||false,failed}),
  actions:Object.freeze({[profile.prefix+'Review']:review,[profile.prefix+'Dispatch']:dispatch,[profile.prefix+'Cancel']:cancel})});
}
module.exports={createOllamaVersionSession,createOllamaVersionNativeConsent,createLmStudioInventorySession,createLmStudioNativeConsent,versionOk,parseVersion,LIMIT};
