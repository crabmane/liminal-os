'use strict';
// Privileged loopback-only transport. Construction opens no sockets. A future
// explicitly approved native coordinator must authorize start and owner drain.
const http=require('node:http');
const {PassThrough}=require('node:stream');
const {createKickRelay,LIMITS:RELAY}=require('./kick-relay');
const {LIMITS:VERIFY}=require('./kick-webhook');
const {validatedKickPublicKey}=require('./kick-rsa-public-key');
const HOST='127.0.0.1';
const LIMITS=Object.freeze({sockets:8,headerBytes:RELAY.headerBytes,headerPairs:VERIFY.headerPairs,connectionMs:5000,bindMs:5000,bodyMs:RELAY.timeoutMs,requestsPerSocket:1});
const generic=()=>Error('Local Kick relay transport failed or was refused.');
const fixedSocketReply='HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\nCache-Control: no-store\r\n\r\n';
const approved=o=>o!==null&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Reflect.ownKeys(o).length===1&&Object.getOwnPropertyDescriptor(o,'approved')?.value===true;
const exact=(o,keys)=>o!==null&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
function prepareScope(config){
  if(!exact(config,['enabled','route','publicKey'])||config.enabled!==true)throw generic();
  const r=config.route,key=validatedKickPublicKey(config.publicKey);
  const local=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
  if(!key||!exact(r,['routeId','ownerId','broadcasterId','channelSlug','sessionId'])||!local(r.ownerId)||!local(r.sessionId)||
    typeof r.routeId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(r.routeId)||!Number.isSafeInteger(r.broadcasterId)||r.broadcasterId<1||
    typeof r.channelSlug!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(r.channelSlug))throw generic();
  return {route:{...r},publicKey:key.publicKey};
}
function createKickRelayHttp(config={},deps={}){return createHttp(config,deps,false);}
// A prepared port refuses every event until the trusted coordinator supplies
// the exact subscription ID received and verified for its immutable route.
function createStagedKickRelayHttp(config,deps={}){return createHttp(config,deps,true);}
function createHttp(config,deps,staged){
  const relayDeps={now:deps.now??Date.now,timeoutMs:deps.bodyTimeoutMs??RELAY.timeoutMs};
  let pendingScope=staged?prepareScope(config):null;
  // Core validates every active route, key, owner and broadcaster relation.
  let relay=staged?null:createKickRelay(config,relayDeps);
  const enabled=staged||relay.status().enabled,serverFactory=deps.serverFactory??http.createServer,bindMs=deps.bindTimeoutMs??LIMITS.bindMs;
  if(typeof serverFactory!=='function'||!Number.isInteger(bindMs)||bindMs<1||bindMs>LIMITS.bindMs)throw generic();
  const routes=new Set(!staged&&enabled?config.routes.map(r=>r.routeId):[]);
  let state=enabled?'idle':'disabled',server=null,port=null,startReject=null;
  let bindingPending=false,bindTimer,closeConfirmed=true,closeGeneration=0,cleanupFailed=false;
  const sockets=new Map();
  const terminal=()=>['stopped','failed'].includes(state);
  function readListener(){
    if(!server)return false;
    try{if(typeof server.listening==='boolean')return server.listening;}catch{}
    return null;
  }
  function listenerOpen(){const v=readListener();if(v===null)cleanupFailed=true;return v;}
  function snapshot(record=true){
    const listening=readListener();let actualPort=null,failed=cleanupFailed||listening===null;
    if(listening===true){
      try{const a=server.address();if(a?.address===HOST&&a.family==='IPv4'&&Number.isInteger(a.port)&&a.port>0&&a.port<=65535)actualPort=a.port;else failed=true;}
      catch{failed=true;}
    }
    if(record&&failed)cleanupFailed=true;
    const cleanupPending=terminal()&&(bindingPending||!closeConfirmed||listening!==false||sockets.size!==0);
    return {state,port:actualPort,sockets:sockets.size,listenerOpen:listening,bindingPending,cleanupPending,cleanupFailed:failed,...(staged?{routeActive:state==='listening'&&relay!==null}: {})};
  }
  const status=()=>snapshot(true),observe=()=>snapshot(false);
  function closeSocket(socket){
    try{socket.destroy();}
    catch{cleanupFailed=true;if(!terminal())stop('failed');}
  }
  function closeServer(){
    if(!server){closeConfirmed=true;return;}
    closeConfirmed=false;const generation=++closeGeneration;
    try{server.close(err=>{
      // A callback that errors, or reports success while still listening,
      // cannot attest closure. Keep failure sticky even after a later close.
      if(err||listenerOpen()!==false){cleanupFailed=true;return;}
      if(generation===closeGeneration)closeConfirmed=true;
    });}catch{cleanupFailed=true;}
  }
  function settledBinding(){
    bindingPending=false;if(bindTimer!==undefined){clearTimeout(bindTimer);bindTimer=undefined;}
  }
  function bindingDeadline(){
    if(!bindingPending)return;bindTimer=undefined;cleanupFailed=true;
    if(!terminal())stop('failed');
    // No binding completion proof arrived before the deadline. Attempt a
    // defensive close, but retain bindingPending until an actual event;
    // any late listener is still closed by the listening handler.
    closeServer();
  }
  function stop(to='stopped'){
    if(state==='disabled'||terminal())return status();
    state=to;relay?.stop();pendingScope=null;routes.clear();
    const reject=startReject;startReject=null;if(reject)reject(generic());
    // Retain every observed socket until its actual close event. A failed
    // destroy cannot make an active connection disappear from status.
    for(const [socket,rec] of sockets){clearTimeout(rec.timer);closeSocket(socket);}
    // A same-turn stop before Node finishes listen() can otherwise produce
    // ERR_SERVER_NOT_RUNNING. Suppress intake now and await the bounded bind
    // event; it will close a late listener without ever activating it.
    if(!bindingPending&&!closeConfirmed)closeServer();
    return status();
  }
  function rejectSocket(socket){
    // Only sockets already validated at the connection event may receive even
    // a constant response; no reflected HTTP parser diagnostic or packet.
    if(!sockets.get(socket)?.accepted||socket.destroyed){closeSocket(socket);return;}
    try{socket.end(fixedSocketReply,()=>closeSocket(socket));}catch{closeSocket(socket);}
  }
  function connection(socket){
    const accepted=state==='listening'&&socket.remoteAddress===HOST&&socket.localAddress===HOST&&
      socket.localPort===port&&sockets.size<LIMITS.sockets;
    const rec={used:false,accepted,routeReady:relay!==null,timer:setTimeout(()=>closeSocket(socket),LIMITS.connectionMs)};
    rec.timer.unref?.();sockets.set(socket,rec);
    socket.on('error',()=>closeSocket(socket));
    socket.once('close',()=>{clearTimeout(rec.timer);sockets.delete(socket);});
    if(!accepted)closeSocket(socket);
  }
  function routeFor(req){
    const raw=req.rawHeaders;
    if(req.method!=='POST'||req.httpVersion!=='1.1'||typeof req.url!=='string'||req.url.length>70||
      !Array.isArray(raw)||raw.length%2||raw.length>LIMITS.headerPairs*2)return null;
    const matched=/^\/kick\/([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/.exec(req.url);
    if(!matched||matched[0]!==req.url||!routes.has(matched[1]))return null;
    let hostCount=0,total=0;
    for(let i=0;i<raw.length;i+=2){
      const name=raw[i],value=raw[i+1];
      if(typeof name!=='string'||typeof value!=='string')return null;
      total+=Buffer.byteLength(name)+Buffer.byteLength(value)+4;if(total>LIMITS.headerBytes)return null;
      const key=name.toLowerCase();
      if(key==='host'){if(++hostCount!==1||value!==HOST+':'+port)return null;}
      else if(['forwarded','expect','upgrade','trailer','proxy-connection'].includes(key)||key.startsWith('x-forwarded-'))return null;
    }
    return hostCount===1?matched[1]:null;
  }
  function response(res,ok){
    try{
      if(res.destroyed||res.writableEnded)return;
      res.shouldKeepAlive=false;res.statusCode=ok?204:400;
      res.setHeader('Connection','close');res.setHeader('Cache-Control','no-store');
      if(!ok)res.setHeader('Content-Length','0');
      res.end();
    }catch{closeSocket(res.socket);}
  }
  function receive(req,res){
    const socket=req.socket,rec=sockets.get(socket);
    if(state!=='listening'||!rec?.accepted||rec.used||socket.remoteAddress!==HOST||socket.localAddress!==HOST||socket.localPort!==port){
      rejectSocket(socket);return;
    }
    rec.used=true;
    // Use a bounded pass-through instead of letting a core preflight refusal
    // destroy the underlying HTTP socket before its generic rejection reply.
    const route=routeFor(req);
    req.on('error',()=>{});res.on('error',()=>closeSocket(socket));
    if(!route||!rec.routeReady){req.pause();response(res,false);return;}
    const body=new PassThrough({highWaterMark:16*1024});
    const abort=()=>{if(!body.destroyed)body.destroy();};
    req.once('aborted',abort);req.once('error',abort);req.once('close',()=>{if(!req.complete)abort();});
    res.once('close',abort);
    req.once('end',()=>{
      // Do not accept a body until HTTP framing has completed. No trailers
      // may silently smuggle additional routing/signature metadata.
      if(!req.complete||!Array.isArray(req.rawTrailers)||req.rawTrailers.length)abort();
      else if(!body.destroyed)body.end();
    });
    let result;
    try{result=relay.receive(route,'POST',req.rawHeaders,body);if(!body.destroyed)req.pipe(body,{end:false});}
    catch{abort();req.pause();response(res,false);return;}
    Promise.resolve(result).then(value=>{
      req.unpipe(body);req.pause();
      response(res,state==='listening'&&value?.status==='verified');
    },()=>{abort();req.unpipe(body);req.pause();response(res,false);});
  }
  function start(consent){
    if(state!=='idle'||!approved(consent))return Promise.reject(generic());
    state='starting';
    return new Promise((resolve,reject)=>{
      startReject=reject;
      try{
        server=serverFactory({maxHeaderSize:LIMITS.headerBytes,insecureHTTPParser:false,requireHostHeader:true,
          requestTimeout:LIMITS.bodyMs,headersTimeout:LIMITS.bodyMs,connectionsCheckingInterval:1000,keepAliveTimeout:1000},receive);
        // Node's maxHeadersCount truncates raw header arrays. Set unlimited
        // count with a strict parser byte cap and reject the complete count.
        server.maxHeadersCount=0;server.maxConnections=LIMITS.sockets;server.maxRequestsPerSocket=LIMITS.requestsPerSocket;
        closeConfirmed=false;server.on('connection',connection);server.on('error',()=>{
          const wasBinding=bindingPending;settledBinding();
          // An observed bind failure plus no actual listener proves there is
          // no listener to close. This is not a successful authorization/start.
          if(wasBinding&&listenerOpen()===false)closeConfirmed=true;
          if(!terminal())stop('failed');else if(!closeConfirmed)closeServer();
        });
        server.on('clientError',(_err,socket)=>rejectSocket(socket));
        const refuseExpectation=(req,res)=>{
          const rec=sockets.get(req.socket);if(state!=='listening'||!rec?.accepted||rec.used){rejectSocket(req.socket);return;}
          rec.used=true;req.on('error',()=>{});res.on('error',()=>closeSocket(req.socket));req.pause();response(res,false);
        };
        server.on('checkContinue',refuseExpectation);
        server.on('checkExpectation',refuseExpectation);
        for(const type of ['upgrade','connect','dropRequest'])server.on(type,(_req,socket)=>rejectSocket(socket));
        server.on('listening',()=>{
          settledBinding();closeConfirmed=false;
          if(state!=='starting'){if(!terminal())stop('failed');else closeServer();return;}
          try{
            const addr=server.address();
            if(listenerOpen()!==true||!addr||addr.address!==HOST||addr.family!=='IPv4'||!Number.isInteger(addr.port)||addr.port<1||addr.port>65535){stop('failed');return;}
            port=addr.port;state='listening';startReject=null;resolve(status());
          }catch{stop('failed');}
        });
        bindingPending=true;bindTimer=setTimeout(bindingDeadline,bindMs);
        server.listen({host:HOST,port:0,exclusive:true,backlog:LIMITS.sockets});
      }catch{
        const wasBinding=bindingPending;settledBinding();
        if(wasBinding&&listenerOpen()===false)closeConfirmed=true;
        stop('failed');
      }
    });
  }
  function activate(subscriptionId){
    if(!staged||state!=='listening'||cleanupFailed||!pendingScope||relay!==null||typeof subscriptionId!=='string'||!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(subscriptionId))throw generic();
    const next=createKickRelay({enabled:true,routes:[{...pendingScope.route,subscriptionId}],publicKey:pendingScope.publicKey},relayDeps);
    // Connections opened before activation are never allowed to become
    // authorized by a later subscription receipt.
    for(const socket of sockets.keys())closeSocket(socket);
    if(state!=='listening'||cleanupFailed){next.stop();throw generic();}
    routes.add(pendingScope.route.routeId);pendingScope=null;relay=next;return status();
  }
  function drain(ownerId){return state==='listening'&&relay?relay.drain(ownerId):[];}
  return Object.freeze({start,stop:()=>stop(),status,observe,drain,...(staged?{activate}: {})});
}
module.exports={createKickRelayHttp,createStagedKickRelayHttp,HOST,LIMITS};
