'use strict';
// A read-only EventSub protocol controller with injected trusted transport.
// This module never opens a socket itself, reads tokens, calls models or posts.
const {TextDecoder}=require('node:util');
const {EVENT_SCHEMA,validateEvent}=require('./curtain-chat-gate');
const SOCKET='wss://eventsub.wss.twitch.tv/ws',SUBSCRIBE='https://api.twitch.tv/helix/eventsub/subscriptions';
const TYPE='channel.chat.message',VERSION='1',SCOPE='user:read:chat';
const LIMITS=Object.freeze({frameBytes:65536,replayEntries:2048,replayMs:300000,pastMs:120000,futureMs:5000,welcomeMs:10000,handoffMs:30000,authMs:3600000,reconnectUrlChars:2048});
const decimal=x=>typeof x==='string'&&/^[1-9]\d{0,24}$/.test(x);
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const whole=x=>Number.isSafeInteger(x)&&x>=0;
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,required,optional=[])=>object(x)&&required.every(k=>Object.hasOwn(x,k))&&Reflect.ownKeys(x).every(k=>typeof k==='string'&&(required.includes(k)||optional.includes(k))&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),'value'));
const fixedStatus=(status,reason)=>reason?{status,reason}:{status};
// Twitch uses UTC RFC3339 timestamps, often with nanosecond precision.
// Reject invalid calendar dates instead of letting Date.parse normalize them.
function stamp(x){
  if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(x))return null;
  const [head,frac='']=x.slice(0,-1).split('.'),canonical=head+'.'+frac.padEnd(3,'0').slice(0,3)+'Z',ms=Date.parse(canonical);
  return whole(ms)&&new Date(ms).toISOString()===canonical?ms:null;
}
function reconnectUrl(raw){
  // The documented reconnect URL is opaque and must be used unchanged.
  // Narrow official origin plus only the documented socket paths; no port,
  // credentials, fragment, redirects or whitespace.
  if(typeof raw!=='string'||raw.length>LIMITS.reconnectUrlChars||!/^wss:\/\/eventsub\.wss\.twitch\.tv(?:\/ws|\/)?\?[^\s#\\]+$/.test(raw)||/[\u0000-\u0020\u007f-\u009f]/.test(raw))return null;
  let u;try{u=new URL(raw);}catch{return null;}
  if(u.protocol!=='wss:'||u.hostname!=='eventsub.wss.twitch.tv'||u.port||u.username||u.password||u.hash||!['/','/ws'].includes(u.pathname))return null;
  return raw;
}
function decode(raw){
  let bytes;if(typeof raw==='string'){if(raw.length>LIMITS.frameBytes||/[\p{Cs}]/u.test(raw))return null;bytes=Buffer.from(raw,'utf8');}else if(Buffer.isBuffer(raw))bytes=raw;else return null;
  if(bytes.length<1||bytes.length>LIMITS.frameBytes)return null;
  try{
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),x=JSON.parse(text);
    return object(x)&&object(x.metadata)&&object(x.payload)?x:null;
  }catch{return null;}
}
function createTwitchReader(config={},transport={},clocks={}){
  if(!exact(config,[],['enabled','broadcasterId','readAsUserId','localSessionId'])||
    (config.enabled!==undefined&&typeof config.enabled!=='boolean')||
    (config.enabled===true&&(!decimal(config.broadcasterId)||!decimal(config.readAsUserId)||!identifier(config.localSessionId))))throw Error('Explicit Twitch read-only channel, user, session and consent required.');
  const enabled=config.enabled===true,broadcasterId=config.broadcasterId,userId=config.readAsUserId,localSessionId=config.localSessionId;
  const wall=clocks.wallNow??Date.now,elapsed=clocks.elapsedNow??(()=>Math.floor(performance.now()));
  if(typeof wall!=='function'||typeof elapsed!=='function'||(enabled&&(!['open','subscribe','close'].every(k=>typeof transport[k]==='function'))))throw Error('Trusted transport and clocks required.');
  const open=transport.open?.bind(transport),subscribe=transport.subscribe?.bind(transport),close=transport.close?.bind(transport);
  let state=enabled?'ready':'disabled',reason=null,gap=false,cleanupFailed=false,serial=0,active=null,pending=null,subscriptionId=null,lastElapsed=-1,lastWall=-1,authDeadline=-1,authExpires=-1,authExpiresWall=-1,lastValidatedAt=-1;
  const deliveries=new Map(),messages=new Map();
  const stopped=()=>state==='disabled'||state==='stopped'||state==='revoked'||state==='disconnected';
  function end(next,why,mayGap){
    if(stopped())return fixedStatus(state,reason);
    const sockets=[active,pending].filter(Boolean);active=null;pending=null;subscriptionId=null;state=next;reason=why;gap=gap||mayGap;
    deliveries.clear();messages.clear();
    for(const s of sockets){try{close(s.generation);}catch{cleanupFailed=true;/* transport owns cleanup; no external text reported */}}
    return fixedStatus(state,reason);
  }
  function now(){
    let w,e;try{w=wall();e=elapsed();}catch{return null;}
    if(!whole(w)||!whole(e)||e<lastElapsed||w<lastWall)return null;
    lastElapsed=e;lastWall=w;return {w,e};
  }
  function authValid(a,t){
    // Attestation is supplied only by future trusted caller after official
    // token validation; this does NOT authenticate a token itself.
    return exact(a,['kind','userId','scopes','validatedAtMs','expiresAtMs'])&&a.kind==='validated-user-token'&&a.userId===userId&&
      Array.isArray(a.scopes)&&a.scopes.length<=64&&a.scopes.every(s=>typeof s==='string'&&s.length<=128)&&a.scopes.includes(SCOPE)&&whole(a.validatedAtMs)&&whole(a.expiresAtMs)&&
      a.validatedAtMs<=t.w&&t.w-a.validatedAtMs<LIMITS.authMs&&a.expiresAtMs>t.w;
  }
  function setAuth(a,t){
    authDeadline=t.e+LIMITS.authMs-(t.w-a.validatedAtMs);authExpires=t.e+Math.min(LIMITS.authMs,a.expiresAtMs-t.w);authExpiresWall=a.expiresAtMs;lastValidatedAt=a.validatedAtMs;
  }
  function check(t){
    if(!t)return end('disconnected','clock-unavailable',!!active);
    if(t.e>=authDeadline||t.e>=authExpires||t.w>=authExpiresWall)return end('disconnected','authorization-revalidation-required',true);
    if(active&&t.e>=active.deadline)return end('disconnected','socket-timeout',true);
    if(pending&&t.e>=pending.deadline)return end('disconnected','handoff-timeout',true);
    return null;
  }
  function newSocket(t,deadline){return {generation:++serial,session:null,deadline:t.e+deadline,timeout:null};}
  function start(attestation){
    if(state!=='ready')return fixedStatus(state,reason);
    const t=now();if(!t||!authValid(attestation,t))return end('stopped','authorization-required',false);
    setAuth(attestation,t);state='awaiting-welcome';active=newSocket(t,LIMITS.welcomeMs);
    try{open({generation:active.generation,url:SOCKET});}catch{return end('disconnected','transport-open-failed',true);}
    return fixedStatus(state,reason);
  }
  function revalidate(attestation){
    if(stopped()||state==='ready')return fixedStatus(state,reason);
    const t=now();if(!t||!authValid(attestation,t))return end('revoked','authorization-invalid',true);
    const failed=check(t);if(failed)return failed;
    if(attestation.validatedAtMs<=lastValidatedAt)return fixedStatus('ignored','stale-authorization-attestation');
    setAuth(attestation,t);return fixedStatus(state);
  }
  function validSub(s,socket,status){
    return object(s)&&identifier(s.id)&&s.type===TYPE&&s.version===VERSION&&s.status===status&&
      exact(s.condition,['broadcaster_user_id','user_id'])&&s.condition.broadcaster_user_id===broadcasterId&&s.condition.user_id===userId&&
      object(s.transport)&&s.transport.method==='websocket'&&s.transport.session_id===socket.session;
  }
  function subscriptionResult(generation,httpStatus,raw){
    if(stopped()||state==='ready')return fixedStatus(state,reason);
    if(!active||generation!==active.generation||state!=='awaiting-subscription')return fixedStatus('ignored','stale-callback');
    const t=now(),failed=check(t);if(failed)return failed;
    let x;
    try{if(typeof raw!=='string'||raw.length>LIMITS.frameBytes||Buffer.byteLength(raw)>LIMITS.frameBytes)throw Error();x=JSON.parse(raw);}catch{return end('disconnected','subscription-refused',true);}
    if(httpStatus!==202||!object(x)||!Array.isArray(x.data)||x.data.length!==1||!validSub(x.data[0],active,'enabled'))return end('disconnected','subscription-refused',true);
    subscriptionId=x.data[0].id;state='receiving';active.deadline=t.e+active.timeout;
    return fixedStatus(state);
  }
  function remember(map,id,at){
    for(const [k,v] of map)if(at-v>=LIMITS.replayMs)map.delete(k);
    if(map.has(id))return 'duplicate';
    if(map.size>=LIMITS.replayEntries)return 'replay-capacity';
    map.set(id,at);return null;
  }
  function receive(generation,raw){
    if(stopped()||state==='ready')return fixedStatus(state,reason);
    const socket=active?.generation===generation?active:pending?.generation===generation?pending:null;
    if(!socket)return fixedStatus('ignored','stale-callback');
    const t=now(),failed=check(t);if(failed)return failed;
    const x=decode(raw);
    if(!x)return end('disconnected','invalid-envelope',true);
    const m=x.metadata,p=x.payload,ts=stamp(m.message_timestamp);
    if(!identifier(m.message_id)||ts===null||ts>t.w+LIMITS.futureMs||t.w-ts>=LIMITS.pastMs||
      !['session_welcome','session_keepalive','notification','session_reconnect','revocation'].includes(m.message_type))return end('disconnected','invalid-envelope',true);
    const duplicate=remember(deliveries,m.message_id,t.e);if(duplicate)return duplicate==='duplicate'?fixedStatus('ignored',duplicate):end('disconnected',duplicate,true);
    if(m.message_type==='session_welcome'){
      const s=p.session;
      if(socket.session!==null||!object(s)||!identifier(s.id)||s.status!=='connected'||s.reconnect_url!==null||!Number.isInteger(s.keepalive_timeout_seconds)||s.keepalive_timeout_seconds<10||s.keepalive_timeout_seconds>600||stamp(s.connected_at)===null)return end('disconnected','invalid-welcome',true);
      socket.session=s.id;socket.timeout=s.keepalive_timeout_seconds*1000;socket.deadline=t.e+socket.timeout;
      if(socket===pending){
        if(state!=='handoff'||!active||active.session===socket.session)return end('disconnected','invalid-handoff',true);
        const old=active;active=socket;pending=null;state='receiving';try{close(old.generation);}catch{cleanupFailed=true;return end('disconnected','transport-close-failed',true);}
        return fixedStatus(state);
      }
      if(state!=='awaiting-welcome')return end('disconnected','invalid-welcome',true);
      state='awaiting-subscription';
      // No credential goes through this object; the trusted transport attaches
      // the already validated user-token credential at exactly this endpoint.
      try{subscribe({generation,url:SUBSCRIBE,method:'POST',requiredScope:SCOPE,body:{type:TYPE,version:VERSION,condition:{broadcaster_user_id:broadcasterId,user_id:userId},transport:{method:'websocket',session_id:socket.session}}});}
      catch{return end('disconnected','subscription-request-failed',true);}
      return fixedStatus(state);
    }
    if(socket!==active||socket.session===null)return end('disconnected','unexpected-message',true);
    if(m.message_type==='session_keepalive'){
      if(!['receiving','handoff'].includes(state)||Object.keys(p).length!==0)return end('disconnected','unexpected-message',true);
      socket.deadline=t.e+socket.timeout;return fixedStatus(state);
    }
    if(m.message_type==='session_reconnect'){
      const s=p.session,url=object(s)?reconnectUrl(s.reconnect_url):null;
      if(state!=='receiving'||!subscriptionId||!url||s.id!==socket.session||s.status!=='reconnecting'||s.keepalive_timeout_seconds!==null||stamp(s.connected_at)===null)return end('disconnected','invalid-reconnect',true);
      pending=newSocket(t,LIMITS.handoffMs);state='handoff';
      try{open({generation:pending.generation,url});}catch{return end('disconnected','transport-open-failed',true);}
      return fixedStatus(state);
    }
    if(m.subscription_type!==TYPE||m.subscription_version!==VERSION||!['receiving','handoff','awaiting-subscription'].includes(state))return end('disconnected','unexpected-subscription',true);
    if(m.message_type==='revocation'){
      const s=p.subscription;
      if(!object(s)||!['authorization_revoked','user_removed','version_removed','chat_user_banned'].includes(s.status)||!validSub(s,socket,s.status)||(subscriptionId&&s.id!==subscriptionId))return end('disconnected','unexpected-subscription',true);
      return end('revoked','subscription-revoked',true);
    }
    if(!validSub(p.subscription,socket,'enabled')||(subscriptionId&&p.subscription.id!==subscriptionId))return end('disconnected','unexpected-subscription',true);
    const e=p.event;
    if(!object(e)||e.broadcaster_user_id!==broadcasterId||!decimal(e.chatter_user_id)||!identifier(e.message_id)||!object(e.message)||typeof e.message.text!=='string')return end('disconnected','invalid-chat-event',true);
    if(state==='awaiting-subscription'){
      // A notification can race the API response. Do not show an event until
      // the matching subscription is confirmed, and surface the observed gap.
      gap=true;return fixedStatus('ignored','subscription-unconfirmed');
    }
    socket.deadline=t.e+socket.timeout;
    // Hold IDs even when the normalized content will be denied. Do not admit
    // an edited retransmission of a refused chat message.
    const seen=remember(messages,e.message_id,t.e);if(seen)return seen==='duplicate'?fixedStatus('ignored',seen):end('disconnected',seen,true);
    // Only the provider's explicit null source fields attest that this is not
    // a copied shared-chat message. Missing/unknown source fields are denied.
    if(e.source_broadcaster_user_id!==null||e.source_message_id!==null)return fixedStatus('ignored','shared-chat-copy-or-unknown');
    const normalized=validateEvent({schema:EVENT_SCHEMA,platform:'twitch',channelId:broadcasterId,sessionId:localSessionId,messageId:e.message_id,authorId:e.chatter_user_id,receivedAtMs:t.w,text:e.message.text});
    if(!normalized)return fixedStatus('ignored','unsupported-chat-text');
    // Only the trusted consumer receives inert normalized data. No badges,
    // raw envelope, subscription secrets, remote media or command invocation.
    return {status:'event',event:normalized,receivedElapsedMs:t.e};
  }
  function tick(){
    if(stopped()||state==='ready')return fixedStatus(state,reason);
    return check(now())??fixedStatus(state);
  }
  function socketClosed(generation){
    if(stopped()||state==='ready')return fixedStatus(state,reason);
    if(active?.generation!==generation&&pending?.generation!==generation)return fixedStatus('ignored','stale-callback');
    return end('disconnected','socket-lost',true);
  }
  function stop(){return end('stopped','owner-stop',false);}
  function status(){return {state,reason,gap,cleanupFailed,trackedSockets:Number(!!active)+Number(!!pending),heldDeliveryIds:deliveries.size,heldMessageIds:messages.size};}
  return Object.freeze({start,revalidate,receive,subscriptionResult,tick,socketClosed,stop,status});
}
module.exports={SOCKET,SUBSCRIBE,TYPE,VERSION,SCOPE,LIMITS,reconnectUrl,createTwitchReader};
