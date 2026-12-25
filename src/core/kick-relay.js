'use strict';
// Privileged in-process intake only: no listener, OAuth, tunnel, key fetch,
// renderer IPC, file persistence, provider call, or chat command dispatch.
const { Readable }=require('node:stream');
const { performance }=require('node:perf_hooks');
const { createKickWebhookVerifierGroup,LIMITS:VERIFY_LIMITS }=require('./kick-webhook');
const { redact }=require('../harness/tools');
const LIMITS=Object.freeze({routes:32,headerBytes:16*1024,bodyBytes:VERIFY_LIMITS.rawBytes,bodyChunks:1024,inFlight:8,queued:128,timeoutMs:3000});
const LOCAL_ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const ROUTE_ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const own=(o,keys)=>o!==null&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const id=value=>typeof value==='string'&&LOCAL_ID.test(value);
const ignore=reason=>({status:'ignored',reason});
const validRoute=r=>own(r,['routeId','ownerId','broadcasterId','channelSlug','subscriptionId','sessionId'])&&typeof r.routeId==='string'&&ROUTE_ID.test(r.routeId)&&id(r.ownerId)&&id(r.sessionId);
const validRouteList=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length>0&&a.length<=LIMITS.routes&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>Object.getOwnPropertyDescriptor(a,String(i))).every(d=>d&&Object.hasOwn(d,'value'));

// The transport-facing input is already a trusted caller's selected local
// route identifier, not a header, URL parser, unsigned subscription lookup,
// or a renderer-provided owner. Validate all framing before touching a body.
function framing(rawHeaders) {
  if(!Array.isArray(rawHeaders)||rawHeaders.length%2||rawHeaders.length>VERIFY_LIMITS.headerPairs*2)return null;
  let total=0;const selected=new Map();
  for(let i=0;i<rawHeaders.length;i+=2){
    const name=rawHeaders[i],value=rawHeaders[i+1];
    if(typeof name!=='string'||name.length>128||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)||typeof value!=='string'||value.length>8192||/[\x00-\x08\x0a-\x1f\x7f]/.test(value))return null;
    total+=Buffer.byteLength(name)+Buffer.byteLength(value)+4;if(total>LIMITS.headerBytes)return null;
    const lower=name.toLowerCase();
    if(['content-type','content-length','transfer-encoding','content-encoding'].includes(lower)){
      if(selected.has(lower))return null;selected.set(lower,value);
    }
  }
  const contentType=selected.get('content-type');
  if(typeof contentType!=='string'||!/^application\/json(?:;[ \t]*charset=utf-8)?$/i.test(contentType))return null;
  const encoding=selected.get('content-encoding');
  if(encoding!==undefined&&encoding.toLowerCase()!=='identity')return null;
  const length=selected.get('content-length'),transfer=selected.get('transfer-encoding');
  if(length!==undefined){
    if(transfer!==undefined||!/^[1-9][0-9]{0,4}$/.test(length)||+length>LIMITS.bodyBytes)return null;
    return {length:+length};
  }
  return typeof transfer==='string'&&transfer.toLowerCase()==='chunked'?{length:null}:null;
}
const guardedStreams=new WeakSet();
function guardLateErrors(stream) {
  // A real Readable may emit an asynchronous destroy/close error even when
  // intake has already settled. Avoid an unhandled error on this boundary.
  if(!(stream instanceof Readable)||stream.closed||guardedStreams.has(stream))return;
  guardedStreams.add(stream);const swallow=()=>{};
  stream.on('error',swallow);stream.once('close',()=>stream.removeListener('error',swallow));
}
function discard(stream) {
  if(!(stream instanceof Readable))return;
  guardLateErrors(stream);if(!stream.destroyed)stream.destroy();
}

function createKickRelay(config={}, {now=Date.now,timeoutMs=LIMITS.timeoutMs}={}) {
  if(typeof now!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>LIMITS.timeoutMs)throw Error('Invalid Kick relay timing.');
  if(own(config,[])||(own(config,['enabled'])&&config.enabled===false)){
    let stopped=false;
    return Object.freeze({receive:async (_route,_method,_headers,stream)=>{discard(stream);return ignore(stopped?'stopped':'disabled');},drain:()=>[],stop(){stopped=true;},status:()=>({enabled:false,stopped,inFlight:0,queued:0})});
  }
  if(!own(config,['enabled','routes','publicKey'])||config.enabled!==true||!validRouteList(config.routes))throw Error('Explicit configured Kick relay routes and trusted key required.');
  const routeIds=new Set(),scopes=new Map(),slugs=new Map(),subs=new Set(),owners=new Set();
  const routes=config.routes.map(r=>{
    if(!validRoute(r)||routeIds.has(r.routeId)||subs.has(r.subscriptionId))throw Error('Invalid or duplicate Kick relay route.');
    routeIds.add(r.routeId);subs.add(r.subscriptionId);owners.add(r.ownerId);
    // Kick signatures do not authenticate routing headers. Aliases for one
    // signed broadcaster must resolve to the same owner and local session.
    const prior=scopes.get(r.broadcasterId),priorSlug=slugs.get(r.channelSlug);
    if((prior&&(prior.ownerId!==r.ownerId||prior.sessionId!==r.sessionId||prior.channelSlug!==r.channelSlug))||
       (priorSlug!==undefined&&priorSlug!==r.broadcasterId))throw Error('Ambiguous signed Kick broadcaster scope.');
    scopes.set(r.broadcasterId,r);slugs.set(r.channelSlug,r.broadcasterId);
    return {...r};
  });
  const group=createKickWebhookVerifierGroup(routes.map(r=>({enabled:true,broadcasterId:r.broadcasterId,channelSlug:r.channelSlug,subscriptionId:r.subscriptionId,sessionId:r.sessionId,publicKey:config.publicKey})),now);
  const selected=new Map(routes.map((r,i)=>[r.routeId,{ownerId:r.ownerId,verifier:group.receivers[i]}]));
  const pending=new Set(),queue=[];
  let stopped=false;
  function receive(routeId,method,rawHeaders,body) {
    const refuse=reason=>{discard(body);return Promise.resolve(ignore(reason));};
    if(stopped)return refuse('stopped');
    const route=selected.get(routeId);if(!route)return refuse('unknown-route');
    if(method!=='POST')return refuse('unsupported-method');
    const framed=framing(rawHeaders);if(!framed)return refuse('invalid-framing');
    // Copy reviewed headers now; caller mutation during streaming cannot
    // change the signature inputs or the chosen receiver later.
    const headers=rawHeaders.slice();
    const checked=route.verifier.preflight(headers);if(checked.status!=='ready')return refuse(checked.reason);
    if(!(body instanceof Readable)||body.destroyed||!body.readable||body.readableFlowing===true||body.readableDidRead||body.readableEncoding!=null)return refuse('invalid-stream');
    if(pending.size>=LIMITS.inFlight)return refuse('intake-capacity');
    if(queue.length>=LIMITS.queued)return refuse('queue-capacity');
    return new Promise(resolve=>{
      const chunks=[],deadline=performance.now()+timeoutMs;let count=0,bytes=0,done=false,timer;
      const token={cancel:()=>finish(ignore('stopped'),true)};
      function cleanup(){
        clearTimeout(timer);pending.delete(token);
        body.removeListener('data',data);body.removeListener('end',end);
        body.removeListener('error',error);body.removeListener('close',close);
      }
      function finish(result,destroy=false){
        if(done)return;done=true;guardLateErrors(body);cleanup();chunks.length=0;
        if(destroy)discard(body);
        resolve(result);
      }
      function data(chunk){
        if(done)return;
        if(performance.now()>=deadline){finish(ignore('body-timeout'),true);return;}
        if(!Buffer.isBuffer(chunk)||++count>LIMITS.bodyChunks||chunk.length>LIMITS.bodyBytes-bytes||
           (framed.length!==null&&chunk.length>framed.length-bytes)){finish(ignore('body-limit'),true);return;}
        bytes+=chunk.length;if(chunk.length)chunks.push(Buffer.from(chunk));
      }
      function end(){
        if(done)return;
        if(performance.now()>=deadline){finish(ignore('body-timeout'),true);return;}
        if(stopped){finish(ignore('stopped'));return;}
        if(!bytes||(framed.length!==null&&bytes!==framed.length)){finish(ignore('invalid-body'));return;}
        const result=route.verifier.accept(headers,Buffer.concat(chunks,bytes));
        if(result.status!=='verified'){finish(result);return;}
        if(queue.length>=LIMITS.queued){finish(ignore('queue-capacity'));return;}
        // Keep no raw signature, account/channel/sender/message/subscription
        // identifiers, or provider payload in the owner feed. Text stays
        // untrusted plain data; known credential patterns are redacted.
        queue.push({ownerId:route.ownerId,view:{platform:'kick',receivedAtMs:result.event.receivedAtMs,text:redact(result.event.text)}});
        finish({status:'verified'});
      }
      function error(){finish(ignore('stream-error'),true);}
      function close(){finish(ignore('stream-closed'));}
      pending.add(token);
      timer=setTimeout(()=>finish(ignore('body-timeout'),true),timeoutMs);
      body.once('error',error);body.once('close',close);body.once('end',end);body.on('data',data);body.resume();
    });
  }
  // Trusted caller must authenticate its owner externally; this is not IPC
  // or an authentication service. No request controls the owner assignment.
  function drain(ownerId){
    if(stopped||!owners.has(ownerId))return [];
    const out=[];for(let i=0;i<queue.length;){
      if(queue[i].ownerId===ownerId){out.push(queue[i].view);queue.splice(i,1);}else i++;
    }return out;
  }
  function stop(){
    if(stopped)return;stopped=true;group.stop();for(const token of [...pending])token.cancel();queue.length=0;selected.clear();owners.clear();
  }
  function status(){return {enabled:!stopped,stopped,inFlight:pending.size,queued:queue.length};}
  return Object.freeze({receive,drain,stop,status});
}
module.exports={createKickRelay,LIMITS};
