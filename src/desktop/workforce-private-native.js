'use strict';
// Native-only one-shot local capability. No renderer URL, arbitrary body, host,
// file, route, model, or provider. This source is inert until explicitly wired.
const net=require('node:net');
const {randomBytes,randomUUID,timingSafeEqual}=require('node:crypto');
const {portable,query,exact}=require('../harness/workforce-portable');
const HOST='127.0.0.1',TTL=30000,IO=3000,MAX_SOCKETS=4;
const fail=()=>Error('Private workforce snapshot unavailable.');
const keys=['organizationId','worldId','scope','owner','instance','harness'];
function scope(x){
 const s=exact(x,keys);
 if(![s.organizationId,s.worldId,s.scope].every(v=>typeof v==='string'&&v.length>0&&v.length<=128)||!s.owner||!s.instance||!s.harness?.db.isOpen)throw fail();
 return s;
}
const same=(a,b)=>keys.every(k=>a[k]===b[k]);
function createWorkforcePrivateNative({current,confirm,reveal,copy,now=Date.now,elapsed=()=>Math.floor(performance.now())}={}){
 if([current,confirm,reveal,copy,now,elapsed].some(f=>typeof f!=='function'))throw fail();
 let slot=null,terminalRecord=null,sticky=false,lastState='idle';
 const status=()=>({state:slot?.state??(sticky?'cleanup-failed':lastState),ticket:slot?.ticket??null,cleanupPending:!!slot?.terminal&&!settled(slot),cleanupFailed:sticky});
 const settled=s=>!s.pending&&s.confirmed&&!s.server?.listening&&s.sockets.size===0;
 function cleanup(s){
  if(!s.terminal)return;
  if(settled(s)){clearTimeout(s.closeTimer);if(slot===s){lastState=s.state;terminalRecord=s.binding?{ticket:s.ticket,binding:s.binding,state:s.state,cleanupFailed:sticky}:null;slot=null;}return;}
  if(!s.closeTimer){s.closeTimer=setTimeout(()=>{if(!settled(s))sticky=true;},IO);s.closeTimer.unref?.();}
 }
 function destroy(sock){try{sock.destroy();}catch{sticky=true;}}
 function close(s){
  if(s.server&&!s.pending&&!s.confirmed&&!s.closing){
   s.closing=true;
   try{s.server.close(err=>{if(err||s.server.listening)sticky=true;else s.confirmed=true;cleanup(s);});}catch{sticky=true;}
  }
 }
 function stop(s=slot,to='stopped',keep=null){
  if(!s||slot!==s)return status();
  if(!s.terminal){s.terminal=true;s.state=to;s.body=s.token=s.url=s.scope=s.query=null;clearTimeout(s.timer);s.reject?.(fail());s.reject=null;}
  for(const sock of s.sockets.keys())if(sock!==keep)destroy(sock);
  close(s);cleanup(s);return status();
 }
 function valid(s){
  if(slot!==s||s.terminal)return false;
  try{
   const c=scope(current()),w=now(),m=elapsed(),h=process.hrtime.bigint();
   if(slot!==s||s.terminal||!same(s.scope,c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(m)||w<s.wall||m<s.mono||w-s.startWall>=TTL||m-s.startMono>=TTL||h>=s.deadline)return false;
   const next=portable(c.harness,s.query);
   if(slot!==s||s.terminal||next!==s.body||!same(s.scope,scope(current()))||slot!==s||s.terminal||process.hrtime.bigint()>=s.deadline)return false;
   s.wall=w;s.mono=m;return true;
  }catch{return false;}
 }
 async function review(worldId,scopeTicket,input){
  if(slot||sticky)throw fail();
  const s={state:'confirming',ticket:randomUUID(),terminal:false,sockets:new Map(),confirmed:true,pending:false,deadline:process.hrtime.bigint()+BigInt(TTL)*1000000n};
  terminalRecord=null;slot=s;
  try{
   s.query=query(input);s.scope=scope(current());s.binding=s.scope;s.startWall=s.wall=now();s.startMono=s.mono=elapsed();
   if(s.scope.worldId!==worldId||s.scope.scope!==scopeTicket||!Number.isSafeInteger(s.wall)||!Number.isSafeInteger(s.mono))throw fail();
   s.body=portable(s.scope.harness,s.query);if(!valid(s))throw fail();
   s.timer=setTimeout(()=>stop(s),Math.max(0,Number((s.deadline-process.hrtime.bigint())/1000000n)));s.timer.unref?.();
   const allow=await confirm(s.scope.owner,{message:'Approve this exact counts-only historical workforce snapshot for one local Godot read?',detail:s.body+'\n\nNo names or IDs. Other local processes could read the one-time capability if shared. Not live or authenticated metrics. Expires within 30 seconds; no public or OBS use.',buttons:['Cancel','Approve one local read'],defaultId:0,cancelId:0,noLink:true});
   if(allow!==true||!valid(s)){stop(s);return {status:'cancelled'};}
   s.state='approved-awaiting-dispatch';return {status:s.state,ticket:s.ticket};
  }catch{stop(s);return {status:'unavailable'};}
 }
 async function dispatch(ticket){
  const s=slot;
  if(!s||s.state!=='approved-awaiting-dispatch'||ticket!==s.ticket)throw fail();
  s.state='binding';if(!valid(s)){stop(s);throw fail();}
  s.token=randomBytes(32).toString('base64url');
  s.pending=true;s.confirmed=false;s.attempts=0;
  return new Promise((resolve,reject)=>{
   s.reject=reject;
   try{
    s.server=net.createServer({allowHalfOpen:false,pauseOnConnect:false},sock=>{
     if(++s.attempts>32){stop(s);destroy(sock);return;}
     if(s.state!=='listening'||s.sockets.size>=MAX_SOCKETS||sock.remoteAddress!==HOST||sock.localAddress!==HOST||sock.localPort!==s.port){destroy(sock);return;}
     const expected=Buffer.from('GET /private-workforce/'+s.token+' HTTP/1.1\r\nHost: '+HOST+':'+s.port+'\r\nAccept: application/json\r\nConnection: close\r\n\r\n','ascii');
     let offset=0,used=false;const timer=setTimeout(()=>destroy(sock),IO);timer.unref?.();s.sockets.set(sock,timer);
     sock.on('error',()=>destroy(sock));sock.once('close',()=>{clearTimeout(timer);s.sockets.delete(sock);cleanup(s);});
     sock.on('data',chunk=>{
      if(used||slot!==s||s.state!=='listening'||!Buffer.isBuffer(chunk)||!chunk.length||chunk.length>expected.length-offset||
       !timingSafeEqual(chunk,expected.subarray(offset,offset+chunk.length))){destroy(sock);return;}
      offset+=chunk.length;if(offset!==expected.length)return;
      used=true;
      if(!valid(s)){stop(s);return;}
      const body=s.body,response='HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nConnection: close\r\nCache-Control: no-store, private, max-age=0\r\n\r\n'+body;
      stop(s,'consumed',sock);try{sock.end(response,'ascii');}catch{destroy(sock);}
     });
    });
    s.server.maxConnections=MAX_SOCKETS;
    s.server.on('error',()=>{clearTimeout(s.bindTimer);const pending=s.pending;s.pending=false;if(pending&&!s.server.listening)s.confirmed=true;else sticky=true;stop(s);});
    s.server.once('listening',()=>{
     clearTimeout(s.bindTimer);s.pending=false;
     if(s.terminal||!valid(s)){stop(s);close(s);cleanup(s);return;}
     const addr=s.server.address();if(!addr||addr.address!==HOST||!Number.isInteger(addr.port)||addr.port<1||addr.port>65535){stop(s);return;}
     s.port=addr.port;s.url='http://'+HOST+':'+s.port+'/private-workforce/'+s.token;s.state='listening';s.reject=null;resolve({status:'listening',ticket:s.ticket});
    });
    s.bindTimer=setTimeout(()=>{if(s.pending){sticky=true;stop(s);}},IO);s.bindTimer.unref?.();
    s.server.listen({host:HOST,port:0,exclusive:true,backlog:MAX_SOCKETS});
   }catch{clearTimeout(s.bindTimer);s.pending=false;s.confirmed=!s.server?.listening;stop(s);}
  });
 }
 async function copyUrl(ticket){
  const s=slot;
  if(!s||s.state!=='listening'||s.ticket!==ticket||s.revealing||s.copied)return {status:'unavailable'};
  if(!valid(s)){stop(s);return {status:'unavailable'};}
  s.revealing=true;
  try{
   // Native detail only, renderer never sees capability. Separate deliberate
   // copy choice, recheck exact source and deadline after native dialog.
   const yes=await reveal(s.scope.owner,{message:'One-time private local workforce URL',detail:s.url+'\n\nOnly paste into trusted local Godot workforce review. Other local processes or clipboard synchronization can expose it. Never share publicly or use for OBS. Expires in 30 seconds of review.',buttons:['Cancel','Copy one-time URL'],defaultId:0,cancelId:0,noLink:true});
   if(!valid(s)){stop(s);return {status:'cancelled'};}
   if(yes!==true)return {status:'cancelled'};
   s.copied=true;copy(s.url);return {status:'copied'};
  }catch{return {status:'unavailable'};}finally{s.revealing=false;}
 }
 const unavailable=()=>({state:'unavailable',cleanupPending:false,cleanupFailed:false});
 function ticketRecord(ticket){
  if(typeof ticket!=='string')return null;
  const r=slot?.ticket===ticket?slot:terminalRecord?.ticket===ticket?terminalRecord:null;
  if(!r?.binding)return null;
  let c=null;try{c=scope(current());}catch{}
  if(!(slot===r||terminalRecord===r))return null;
  if(!r.binding||!c||!same(r.binding,c)){
   if(terminalRecord===r)terminalRecord=null;
   if(slot===r){r.binding=null;stop(r);}
   return null;
  }
  return r;
 }
 function statusFor(ticket){
  const r=ticketRecord(ticket);if(!r)return unavailable();
  if(slot===r)return {state:r.state,cleanupPending:r.terminal&&!settled(r),cleanupFailed:sticky};
  return {state:r.state,cleanupPending:false,cleanupFailed:r.cleanupFailed===true};
 }
 function stopFor(ticket){
  const r=ticketRecord(ticket);if(!r)return unavailable();
  if(slot===r)stop(r);
  return statusFor(ticket);
 }
 function clear(){
  terminalRecord=null;
  if(slot)slot.binding=null;
  return stop();
 }
 return Object.freeze({review,dispatch,copyUrl,observe:status,observeCleanup:()=>({active:!!slot&&!slot.terminal,pending:!!slot?.terminal&&!settled(slot),failed:sticky}),statusFor,clear,stop:stopFor});
}
module.exports={createWorkforcePrivateNative};
