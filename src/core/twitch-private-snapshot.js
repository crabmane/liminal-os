'use strict';
// Privileged, one-shot local snapshot. Never wire this to public OBS, a
// renderer-controlled text input, a browser navigation, or an external relay.
const http=require('node:http');
const {types:{isProxy}}=require('node:util');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const HOST='127.0.0.1',VERSION='liminal-private-twitch-snapshot/1';
const TTL=30000, LIMIT=32768,MAX_WIRE=65536,SOCKETS=4,IO_MS=3000;
const fail=()=>Error('Private local Twitch snapshot unavailable.');
function copyExact(x,keys){
 // isProxy is a native predicate; refuse before invoking any reflection trap.
 if(!x||typeof x!=='object'||isProxy(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length)return null;
 const copy=Object.create(null);
 for(const key of keys){const d=Object.getOwnPropertyDescriptor(x,key);if(!d||!Object.hasOwn(d,'value'))return null;copy[key]=d.value;}
 return copy;
}
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeKeys=['organizationId','worldId','owner','instance','platform','channelId','sessionId'];
const validScope=s=>!!s&&id(s.organizationId)&&id(s.worldId)&&ref(s.owner)&&ref(s.instance)&&s.platform==='twitch'&&id(s.channelId)&&id(s.sessionId);
const same=(a,b)=>{const c=copyExact(b,scopeKeys);return validScope(a)&&validScope(c)&&scopeKeys.every(k=>a[k]===c[k]);};
const ms=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const literal=x=>typeof x==='string'&&x.length>0&&x.length<=500&&x.trim().length>0&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
function collect(rows){
 if(!rows||isProxy(rows)||!Array.isArray(rows)||Object.getPrototypeOf(rows)!==Array.prototype)throw fail();
 const length=Object.getOwnPropertyDescriptor(rows,'length')?.value;
 if(!Number.isInteger(length)||length<1||length>50||Reflect.ownKeys(rows).length!==length+1)throw fail();
 let bytes=0;const out=[];
 for(let i=0;i<length;i++){
  const d=Object.getOwnPropertyDescriptor(rows,String(i)),r=copyExact(d?.value,['text','receivedAtMs','receivedElapsedMs']);
  if(!d||!Object.hasOwn(d,'value')||!r||!literal(r.text)||!ms(r.receivedAtMs)||!ms(r.receivedElapsedMs))throw fail();
  bytes+=Buffer.byteLength(r.text);if(bytes>LIMIT)throw fail();
  out.push({text:r.text,receivedAtMs:r.receivedAtMs,receivedElapsedMs:r.receivedElapsedMs});
 }
 return out;
}
function createPrivateTwitchSnapshot({scope,now=Date.now,elapsed=()=>Math.floor(performance.now())}={}){
 if([scope,now,elapsed].some(f=>typeof f!=='function'))throw fail();
 let state='ready',owner=null,rows=null,body=null,token=null,port=null,server=null,
     pending=false,confirmed=true,issued=false,failed=false,timer=null,bindTimer=null,closeTimer=null,resolveStart=null,rejectStart=null,last=null,deadline=null;
 const sockets=new Map();let requests=0;
 const status=()=>({state,bindingPending:pending,listenerOpen:server?.listening??false,closeConfirmed:confirmed,trackedSockets:sockets.size,cleanupPending:['stopped','failed','consumed'].includes(state)&&!settled(),cleanupFailed:failed});
 const settled=()=>confirmed&&!pending&&!server?.listening&&sockets.size===0;
 const terminal=()=>['stopped','failed','consumed'].includes(state);
 const active=()=>['binding','listening'].includes(state);
 function alive(){
  if(!active())return false;
  try{
   const before=state,current=scope();
   if(state!==before||!same(owner,current))return false;
   const wall=now(),mono=elapsed(),hr=process.hrtime.bigint();
   if(state!==before||!ms(wall)||!ms(mono)||last&&(wall<last.wall||mono<last.mono||hr<last.hr)||deadline!==null&&hr>=deadline)return false;
   if(!rows||rows.some(r=>r.receivedAtMs>wall||r.receivedElapsedMs>mono||wall-r.receivedAtMs>=TTL||mono-r.receivedElapsedMs>=TTL))return false;
   if(!same(owner,scope())||state!==before)return false;
   // A slow/reentrant scope callback cannot extend native elapsed deadline.
   if(deadline!==null&&process.hrtime.bigint()>=deadline)return false;
   last={wall,mono,hr};return true;
  }catch{return false;}
 }
 function cleanupWatch(){
  if(settled()){clearTimeout(closeTimer);closeTimer=null;return;}
  if(terminal()&&!closeTimer&&!failed){closeTimer=setTimeout(()=>{closeTimer=null;if(!settled())failed=true;},IO_MS);closeTimer.unref?.();}
 }
 function destroy(s){try{s.destroy();}catch{failed=true;}}
 function closeServer(){
  if(!server||pending||confirmed||issued)return;
  issued=true;
  try{server.close(error=>{if(error||server.listening)failed=true;else confirmed=true;cleanupWatch();});}catch{failed=true;}
 }
 function stop(to='stopped',keep=null){
  if(terminal()){if(!keep)for(const s of sockets.keys())destroy(s);return status();}
  state=to;owner=rows=body=token=port=last=deadline=null;
  clearTimeout(timer);timer=null;
  if(rejectStart){const reject=rejectStart;resolveStart=rejectStart=null;reject(fail());}
  for(const s of sockets.keys())if(s!==keep)destroy(s);
  closeServer();cleanupWatch();return status();
 }
 function refuse(res){try{res.shouldKeepAlive=false;res.writeHead(404,headers(0));res.end();}catch{destroy(res.socket);}}
 function headers(n){return {'Content-Type':'application/json; charset=utf-8','Content-Length':n,'Cache-Control':'no-store, private, max-age=0','Pragma':'no-cache','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox",'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Connection':'close'};}
 function connection(s){
  if(sockets.size>=SOCKETS||state!=='listening'||s.remoteAddress!==HOST||s.localAddress!==HOST||s.localPort!==port)return destroy(s);
  const rec={used:false,timer:setTimeout(()=>destroy(s),IO_MS)};rec.timer.unref?.();sockets.set(s,rec);
  s.on('error',()=>destroy(s));s.once('close',()=>{clearTimeout(rec.timer);sockets.delete(s);cleanupWatch();});
 }
 function matches(req){
  const raw=req.rawHeaders;
  if(req.method!=='GET'||req.httpVersion!=='1.1'||typeof req.url!=='string'||!token||req.url.length!==token.length||!timingSafeEqual(Buffer.from(req.url),Buffer.from(token))||!Array.isArray(raw)||raw.length%2||raw.length>64)return false;
  const names=new Set();let size=0;
  for(let i=0;i<raw.length;i+=2){
   const name=raw[i],v=raw[i+1],k=name.toLowerCase();size+=Buffer.byteLength(name)+Buffer.byteLength(v)+4;
   if(size>4096||names.has(k)||/[^\x20-\x7e]/.test(v))return false;names.add(k);
   // Deliberately only native HTTP client headers; browser-specific metadata,
   // origin/referrer/cookies/authorization and proxies are not supported.
   if(!['host','connection','content-length','accept','user-agent'].includes(k)||k==='host'&&v!==HOST+':'+port||k==='content-length'&&v!=='0'||k==='connection'&&v.toLowerCase()!=='close')return false;
  }
  return names.has('host');
 }
 function receive(req,res){
  const s=req.socket,rec=sockets.get(s);
  if(!rec||rec.used)return destroy(s);
  if(!alive()){if(active())stop();return destroy(s);}
  rec.used=true;
  if(++requests>32){stop();return destroy(s);}
  req.on('error',()=>destroy(s));res.on('error',()=>destroy(s));
  let match=false;try{match=matches(req);}catch{}
  if(!match){req.pause();return refuse(res);}
  let data=false;req.on('data',()=>{data=true;destroy(s);});req.on('aborted',()=>destroy(s));
  req.once('end',()=>{
   if(data||!req.complete||req.rawTrailers.length||state!=='listening')return destroy(s);
   if(!alive()){if(active())stop();return destroy(s);}
   const result=body;
   // Consume exact snapshot and revoke before sending; no second request can
   // race the first. Keep only this response socket until flush or timeout.
   stop('consumed',s);
   try{res.shouldKeepAlive=false;res.writeHead(200,headers(Buffer.byteLength(result)));res.end(result);}catch{destroy(s);}
  });
 }
 async function start(input){
  if(state!=='ready')throw fail();
  const request=copyExact(input,['approved','scope','rows']);
  if(!request||request.approved!==true)throw fail();
  const selected=copyExact(request.scope,scopeKeys);
  if(!validScope(selected))throw fail();
  // Snapshot before trusted callbacks, bind only after freshness/consent.
  const copy=collect(request.rows);
  if(state!=='ready')throw fail();
  state='binding';owner=selected;rows=copy;
  // Native deadline includes potentially blocking initial callbacks.
  const initialHr=process.hrtime.bigint();deadline=initialHr+BigInt(TTL)*1000000n;
  if(!alive()){if(active())stop();throw fail();}
  const remain=Math.min(...rows.map(r=>Math.min(TTL-(last.wall-r.receivedAtMs),TTL-(last.mono-r.receivedElapsedMs))));
  deadline=initialHr+BigInt(remain)*1000000n;
  if(!alive()){if(active())stop();throw fail();}
  body=JSON.stringify({version:VERSION,platform:'twitch',messages:rows.map(r=>({text:r.text,receivedAtMs:r.receivedAtMs}))});
  if(Buffer.byteLength(body)>MAX_WIRE){stop();throw fail();}
  token='/private-twitch/'+randomBytes(32).toString('base64url');
  // Reject the astronomically unlikely token reflection in selected text.
  if(body.includes(token)||body.includes(token.slice('/private-twitch/'.length))){stop();throw fail();}
  if(state!=='binding')throw fail();
  pending=true;confirmed=false;
  timer=setTimeout(()=>stop(),Math.max(0,Number((deadline-process.hrtime.bigint())/1000000n)));timer.unref?.();
  return new Promise((resolve,reject)=>{
   resolveStart=resolve;rejectStart=reject;
   try{
    server=http.createServer({maxHeaderSize:4096,insecureHTTPParser:false,requireHostHeader:true,requestTimeout:IO_MS,headersTimeout:IO_MS,keepAliveTimeout:1000},receive);
    server.maxConnections=SOCKETS;server.maxRequestsPerSocket=1;server.maxHeadersCount=0;
    server.on('connection',connection);server.on('clientError',(_e,s)=>destroy(s));
    for(const e of ['upgrade','connect','dropRequest'])server.on(e,(_r,s)=>destroy(s));
    for(const e of ['checkContinue','checkExpectation'])server.on(e,(r)=>destroy(r.socket));
    server.on('error',()=>{const was=pending;pending=false;clearTimeout(bindTimer);if(was&&!server.listening&&!sockets.size)confirmed=true;else failed=true;if(!terminal())stop('failed');else{closeServer();cleanupWatch();}});
    server.once('listening',()=>{
     pending=false;clearTimeout(bindTimer);
     if(state!=='binding'||!alive()){if(!terminal())stop();else{closeServer();cleanupWatch();}return;}
     const addr=server.address();if(!addr||addr.address!==HOST||!Number.isInteger(addr.port)||addr.port<1||addr.port>65535){stop('failed');return;}
     port=addr.port;state='listening';
     const ready=resolveStart;resolveStart=rejectStart=null;ready({url:'http://'+HOST+':'+port+token});
    });
    bindTimer=setTimeout(()=>{if(pending){failed=true;stop('failed');}},IO_MS);bindTimer.unref?.();
    server.listen({host:HOST,port:0,exclusive:true,backlog:SOCKETS});
   }catch{pending=false;clearTimeout(bindTimer);if(!server?.listening)confirmed=true;else failed=true;stop('failed');}
  });
 }
 return Object.freeze({start,observe:status,stop:()=>stop(),clear:()=>stop()});
}
module.exports={createPrivateTwitchSnapshot,VERSION,TTL};
