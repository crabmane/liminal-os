'use strict';
// Standalone privileged, session-only Browser Source. No OBS or provider API,
// publication, account data, credentials, arbitrary HTML or filesystem access.
const http=require('node:http');
const {randomBytes,createHash}=require('node:crypto');
const HOST='127.0.0.1', VERSION='liminal-obs-overlay/1';
const PROVIDERS=Object.freeze(['twitch','youtube','kick']);
const STATES=Object.freeze(['live','unknown','disconnected']);
const LIMITS=Object.freeze({sockets:8,headerBytes:8192,headerPairs:48,connectionMs:5000,bindMs:5000,cleanupMs:5000,sessionMs:3600000,freshMs:15000,refreshMs:5000,requestWindowMs:10000,requests:32});
const generic=()=>Error('Local overlay request was refused or unavailable.');
const exact=(x,keys)=>x!==null&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const ref=x=>x!==null&&(typeof x==='object'||typeof x==='function');
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const validScope=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const sameScope=(a,b)=>validScope(a)&&validScope(b)&&Object.keys(a).every(k=>a[k]===b[k]);
const SCRIPT=`(()=>{'use strict';const root=document.getElementById('rows'),note=document.getElementById('note');const labels={twitch:'Twitch',youtube:'YouTube',kick:'Kick'},states={live:'Connected',unknown:'Unknown',disconnected:'Disconnected'};let closed=false,interval=null,current=null,reader=null;
function clear(){root.replaceChildren();note.textContent='Local display unavailable • reload source after checking authorization';}
function cancelReader(){if(reader){const old=reader;reader=null;try{Promise.resolve(old.cancel()).catch(()=>{});}catch{}}}
function close(){if(!closed){closed=true;if(interval!==null){clearInterval(interval);interval=null;}if(current)current.abort();cancelReader();}clear();}
async function bounded(r){const len=r.headers.get('content-length'),type=r.headers.get('content-type');
if(!r.ok||type!=='application/json; charset=utf-8'||!r.body||typeof r.body.getReader!=='function'||(len!==null&&(!/^[1-9][0-9]{0,2}$/.test(len)||Number(len)>256)))throw Error();
reader=r.body.getReader();const input=reader,bytes=new Uint8Array(256);let size=0;
try{while(!closed){const item=await input.read();if(closed)throw Error();if(item.done){if(size<1||(len!==null&&size!==Number(len)))throw Error();reader=null;return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size));}if(!(item.value instanceof Uint8Array)||item.value.byteLength>256-size)throw Error();bytes.set(item.value,size);size+=item.value.byteLength;}throw Error();}catch{cancelReader();throw Error();}}
async function refresh(){if(closed||current)return;clear();const ctrl=new AbortController();current=ctrl;const deadline=setTimeout(close,3000);try{const r=await fetch(location.pathname+'/state',{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal});if(closed)throw Error();const raw=await bounded(r);if(closed)throw Error();const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==2||v.version!=='liminal-obs-overlay/1'||!v.providers||typeof v.providers!=='object'||Array.isArray(v.providers)||Object.keys(v.providers).length<1||Object.keys(v.providers).length>3)throw Error();const nodes=[];for(const k of ['twitch','youtube','kick']){if(!Object.hasOwn(v.providers,k))continue;const s=v.providers[k];if(!Object.hasOwn(states,s))throw Error();const li=document.createElement('li');li.textContent=labels[k]+': '+states[s];nodes.push(li);}if(closed||nodes.length!==Object.keys(v.providers).length)throw Error();root.replaceChildren(...nodes);note.textContent='Local connection display • not channel broadcast status';}catch{close();}finally{clearTimeout(deadline);if(current===ctrl)current=null;}}
window.addEventListener('pagehide',close,{once:true});interval=setInterval(refresh,5000);refresh();})();`;
const STYLE='html{color-scheme:dark}body{margin:0;background:transparent;font:18px system-ui,sans-serif;color:#e7f3ee}main{max-width:28rem;background:#172829;padding:1rem;border:1px solid #649286;border-radius:.5rem}h1{font-size:1.25rem;margin:0}p{font-size:.85rem;color:#c3dbd3}ul{padding-left:1.4rem}li{margin:.4rem 0}';
const hash=x=>"'sha256-"+createHash('sha256').update(x).digest('base64')+"'";
const CSP="default-src 'none'; script-src "+hash(SCRIPT)+"; style-src "+hash(STYLE)+"; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'";
const HTML='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LIMINAL OS Connection Display</title><style>'+STYLE+'</style></head><body><main><h1>LIMINAL OS · Broadcast</h1><ul id="rows"></ul><p id="note">Local display unavailable</p></main><script>'+SCRIPT+'</script></body></html>';
function providerSelection(input){
 if(!exact(input,['approved','providers'])||input.approved!==true||!Array.isArray(input.providers)||input.providers.length<1||input.providers.length>3||
   Reflect.ownKeys(input.providers).length!==input.providers.length+1)return null;
 const found=[];
 for(let i=0;i<input.providers.length;i++){
   const d=Object.getOwnPropertyDescriptor(input.providers,String(i));
   if(!d||!Object.hasOwn(d,'value')||!PROVIDERS.includes(d.value)||found.includes(d.value))return null;
   found.push(d.value);
 }
 return PROVIDERS.filter(k=>found.includes(k));
}
function projection(input,selected){
 if(!exact(input,['version','providers'])||input.version!==VERSION||!exact(input.providers,selected))throw generic();
 const providers={};for(const k of selected){const v=input.providers[k];if(!STATES.includes(v))throw generic();providers[k]=v;}
 return {version:VERSION,providers};
}
function createObsOverlay(config={enabled:false},deps={}){
 if(!exact(config,['enabled'])||typeof config.enabled!=='boolean')throw generic();
 const scope=deps.scope??(()=>null),makeServer=deps.createServer??http.createServer,now=deps.now??(()=>performance.now());
 if([scope,makeServer,now].some(x=>typeof x!=='function'))throw generic();
 let state=config.enabled?'ready':'disabled',owner=null,selected=[],snapshot=null,stamp=0,server=null,port=null,route=null,
 startResolve=null,startReject=null,bindingPending=false,closeConfirmed=true,closeIssued=false,cleanupFailed=false,
 bindTimer=null,cleanupTimer=null,sessionTimer=null,requestTimes=[];
 const sockets=new Map();
 const terminal=()=>['stopped','failed'].includes(state);
 function actual(){try{const v=scope();return validScope(v)?v:null;}catch{return null;}}
 function active(){return state==='listening'&&sameScope(owner,actual());}
 function listening(){try{return server?typeof server.listening==='boolean'?server.listening:null:false;}catch{return null;}}
 function settled(){return closeConfirmed&&!bindingPending&&listening()===false&&sockets.size===0;}
 function status(){return {state,listenerOpen:listening(),bindingPending,closeConfirmed,cleanupPending:terminal()&&!settled(),cleanupFailed,trackedSockets:sockets.size};}
 function cancelTimer(v){if(v!==null)clearTimeout(v);}
 function cleanupDeadline(){
   if(settled()){cancelTimer(cleanupTimer);cleanupTimer=null;return;}
   if(terminal()&&!cleanupFailed&&cleanupTimer===null){cleanupTimer=setTimeout(()=>{cleanupTimer=null;if(!settled())cleanupFailed=true;},LIMITS.cleanupMs);cleanupTimer.unref?.();}
 }
 function destroy(socket){try{socket.destroy();}catch{cleanupFailed=true;if(!terminal())stop('failed');}}
 function closeServer(){
   if(!server||bindingPending||closeConfirmed||closeIssued)return;
   closeIssued=true;
   try{server.close(err=>{if(err||listening()!==false)cleanupFailed=true;else closeConfirmed=true;cleanupDeadline();});}catch{cleanupFailed=true;}
 }
 function stop(to='stopped'){
   if(state==='disabled'||terminal())return status();
   state=to;owner=null;selected=[];snapshot=null;stamp=0;route=null;port=null;requestTimes=[];
   cancelTimer(sessionTimer);sessionTimer=null;
   if(startReject){const reject=startReject;startResolve=startReject=null;reject(generic());}
   for(const socket of sockets.keys())destroy(socket);
   closeServer();cleanupDeadline();return status();
 }
 function verifyScope(){if(!active()){if(!terminal())stop('stopped');return false;}return true;}
 function update(input){
   if(!verifyScope())throw generic();
   let next,time;try{next=projection(input,selected);time=now();}catch{snapshot=null;throw generic();}
   if(!Number.isFinite(time)||time<0){snapshot=null;throw generic();}
   snapshot=next;stamp=time;return status();
 }
 function currentProjection(){
   const time=now(),fresh=snapshot&&Number.isFinite(time)&&time>=stamp&&time-stamp<=LIMITS.freshMs;
   return fresh?snapshot:{version:VERSION,providers:Object.fromEntries(selected.map(k=>[k,'unknown']))};
 }
 function connection(socket){
   const accepted=sockets.size<LIMITS.sockets&&active()&&socket.remoteAddress===HOST&&socket.localAddress===HOST&&socket.localPort===port;
   const timer=setTimeout(()=>destroy(socket),LIMITS.connectionMs);timer.unref?.();sockets.set(socket,{accepted,used:false,timer});
   socket.on('error',()=>destroy(socket));socket.once('close',()=>{cancelTimer(timer);sockets.delete(socket);cleanupDeadline();});
   if(!accepted)destroy(socket);
 }
 function requestKind(req){
   const raw=req.rawHeaders;
   if(req.method!=='GET'||req.httpVersion!=='1.1'||typeof req.url!=='string'||(req.url!==route&&req.url!==route+'/state')||
      !Array.isArray(raw)||raw.length%2||raw.length>LIMITS.headerPairs*2)return null;
   let size=0;const names=new Set();
   for(let i=0;i<raw.length;i+=2){
     const name=raw[i],value=raw[i+1];
     if(typeof name!=='string'||typeof value!=='string'||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)||/[^\x20-\x7e]/.test(value))return null;
     size+=Buffer.byteLength(name)+Buffer.byteLength(value)+4;if(size>LIMITS.headerBytes)return null;
     const key=name.toLowerCase();if(names.has(key))return null;names.add(key);
     if(key==='host'&&value!==HOST+':'+port)return null;
     if(['forwarded','expect','upgrade','trailer','proxy-connection','transfer-encoding','origin','referer','cookie','authorization'].includes(key)||key.startsWith('x-forwarded-')||
        (key==='content-length'&&value!=='0')||(key==='connection'&&/(?:^|,)\s*upgrade\s*(?:,|$)/i.test(value))||
        (key==='sec-fetch-site'&&!['none','same-origin'].includes(value)))return null;
   }
   return names.has('host')?(req.url===route?'html':'state'):null;
 }
 function rateAllowed(){const t=now();if(!Number.isFinite(t)||t<0)return false;
   if(requestTimes.length&&t<requestTimes[requestTimes.length-1])return false;
   requestTimes=requestTimes.filter(x=>t-x<LIMITS.requestWindowMs);if(requestTimes.length>=LIMITS.requests)return false;requestTimes.push(t);return true;}
 function respond(res,statusCode,body='',type='text/plain; charset=utf-8'){
   try{if(res.destroyed||res.writableEnded)return;
     res.shouldKeepAlive=false;res.writeHead(statusCode,{'Content-Type':type,'Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store, max-age=0',
       'Pragma':'no-cache','Referrer-Policy':'no-referrer','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
       'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Connection':'close'});res.end(body);
   }catch{destroy(res.socket);}
 }
 function receive(req,res){
   const socket=req.socket,rec=sockets.get(socket);
   if(!verifyScope()||!rec?.accepted||rec.used||socket.remoteAddress!==HOST||socket.localAddress!==HOST||socket.localPort!==port){destroy(socket);return;}
   rec.used=true;req.on('error',()=>destroy(socket));res.on('error',()=>destroy(socket));
   let kind;try{kind=requestKind(req);}catch{}
   if(!kind||!rateAllowed()){req.pause();respond(res,400);return;}
   let hasBody=false;req.on('data',()=>{hasBody=true;destroy(socket);});
   req.once('aborted',()=>destroy(socket));
   req.once('end',()=>{
     if(hasBody||!req.complete||!Array.isArray(req.rawTrailers)||req.rawTrailers.length||!verifyScope())return destroy(socket);
     if(kind==='html')respond(res,200,HTML,'text/html; charset=utf-8');
     else try{respond(res,200,JSON.stringify(currentProjection()),'application/json; charset=utf-8');}catch{respond(res,400);}
   });
 }
 async function start(consent){
   const chosen=providerSelection(consent),a=actual();
   if(state!=='ready'||!chosen||!a)throw generic();
   owner={...a};selected=chosen;route='/overlay/'+randomBytes(32).toString('base64url');state='binding';bindingPending=true;closeConfirmed=false;
   return new Promise((resolve,reject)=>{
     startResolve=resolve;startReject=reject;
     try{
       server=makeServer({maxHeaderSize:LIMITS.headerBytes,insecureHTTPParser:false,requireHostHeader:true,requestTimeout:LIMITS.connectionMs,headersTimeout:LIMITS.connectionMs,keepAliveTimeout:1000},receive);
       server.maxHeadersCount=0;server.maxConnections=LIMITS.sockets;server.maxRequestsPerSocket=1;
       server.on('connection',connection);server.on('clientError',(_e,s)=>destroy(s));
       for(const k of ['checkContinue','checkExpectation'])server.on(k,(req,res)=>{const rec=sockets.get(req.socket);if(!verifyScope()||!rec?.accepted||rec.used)return destroy(req.socket);rec.used=true;req.pause();respond(res,400);});
       for(const k of ['upgrade','connect','dropRequest'])server.on(k,(_req,s)=>destroy(s));
       server.on('error',()=>{
         const pending=bindingPending;bindingPending=false;cancelTimer(bindTimer);bindTimer=null;
         if(pending&&listening()===false&&sockets.size===0)closeConfirmed=true;else cleanupFailed=true;
         if(!terminal())stop('failed');else{closeServer();cleanupDeadline();}
       });
       server.once('listening',()=>{
         bindingPending=false;cancelTimer(bindTimer);bindTimer=null;
         if(state!=='binding'||!sameScope(owner,actual())){if(!terminal())stop('stopped');else{closeServer();cleanupDeadline();}return;}
         const addr=server.address();
         if(listening()!==true||!addr||addr.address!==HOST||!['IPv4',4].includes(addr.family)||!Number.isInteger(addr.port)||addr.port<1||addr.port>65535){stop('failed');return;}
         port=addr.port;state='listening';sessionTimer=setTimeout(()=>stop('stopped'),LIMITS.sessionMs);sessionTimer.unref?.();
         const ready=startResolve;startResolve=startReject=null;ready({url:'http://'+HOST+':'+port+route});
       });
       bindTimer=setTimeout(()=>{bindTimer=null;if(bindingPending){cleanupFailed=true;if(!terminal())stop('failed');}},LIMITS.bindMs);bindTimer.unref?.();
       server.listen({host:HOST,port:0,exclusive:true,backlog:LIMITS.sockets});
     }catch{bindingPending=false;cancelTimer(bindTimer);bindTimer=null;if(listening()===false&&sockets.size===0)closeConfirmed=true;else cleanupFailed=true;stop('failed');}
   });
 }
 return Object.freeze({start,update,observe:status,status:()=>{if(state==='listening'&&!active())stop('stopped');return status();},stop:()=>stop(),clear:()=>stop()});
}
module.exports={createObsOverlay,VERSION,LIMITS};
