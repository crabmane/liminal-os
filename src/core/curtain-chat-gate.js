'use strict';
// Data-only foundation for future explicitly authorized chat adapters.
// No account, transport, publication, renderer effects, or privileged tool calls.
const EVENT_SCHEMA='liminal-chat-event/1',PROPOSAL_SCHEMA='liminal-cosmetic-proposal/1';
const PLATFORMS=Object.freeze(['twitch','youtube','kick']);
const COMMANDS=Object.freeze({'!lights':'lights-accent','!dance':'dance-gesture','!weather':'weather-mist'});
const LIMITS=Object.freeze({messageChars:500,idChars:128,freshnessMs:120000,replayMs:240000,replayEntries:512,globalWindowMs:60000,globalProposals:4,authorCooldownMs:15000,effectCooldownMs:5000});
const ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const unsafeText=/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const fields=(o,required,optional=[])=>{
  if(!o||typeof o!=='object'||Array.isArray(o)||![Object.prototype,null].includes(Object.getPrototypeOf(o)))return false;
  const k=Reflect.ownKeys(o);
  return required.every(x=>Object.hasOwn(o,x))&&k.every(x=>typeof x==='string'&&(required.includes(x)||optional.includes(x))&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,x),'value'));
};
const id=x=>typeof x==='string'&&ID.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const validAllow=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length<=Object.keys(COMMANDS).length&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>Object.getOwnPropertyDescriptor(a,String(i))).every(d=>d&&Object.hasOwn(d,'value')&&typeof d.value==='string'&&Object.hasOwn(COMMANDS,d.value))&&new Set(a).size===a.length;
const validScope=s=>fields(s,['platform','channelId','sessionId'])&&PLATFORMS.includes(s.platform)&&id(s.channelId)&&id(s.sessionId);
function validateEvent(raw){
  if(!fields(raw,['schema','platform','channelId','sessionId','messageId','authorId','receivedAtMs','text'])||
      raw.schema!==EVENT_SCHEMA||!PLATFORMS.includes(raw.platform)||!id(raw.channelId)||!id(raw.sessionId)||!id(raw.messageId)||!id(raw.authorId)||!time(raw.receivedAtMs)||
      typeof raw.text!=='string'||raw.text.length<1||raw.text.length>LIMITS.messageChars||unsafeText.test(raw.text))return null;
  // Copy only normalized data. No interpreted roles, author badges, links, tags,
  // callbacks, permissions, user-defined actions or raw provider objects.
  return {schema:EVENT_SCHEMA,platform:raw.platform,channelId:raw.channelId,sessionId:raw.sessionId,messageId:raw.messageId,authorId:raw.authorId,receivedAtMs:raw.receivedAtMs,text:raw.text};
}
function createChatGate(config={},now=Date.now){
  if(!fields(config,[],['enabled','scope','allow'])||typeof now!=='function')throw Error('Invalid local chat gate configuration.');
  const enabled=config.enabled===undefined?false:config.enabled,scope=config.scope,allow=config.allow===undefined?[]:config.allow;
  if(typeof enabled!=='boolean'||(scope!==undefined&&!validScope(scope))||!validAllow(allow)||
      (enabled&&(!validScope(scope)||allow.length===0)))throw Error('Explicit local scope and known cosmetic command allowlist required.');
  const selected=scope===undefined?null:{platform:scope.platform,channelId:scope.channelId,sessionId:scope.sessionId},allowed=new Set(allow);
  const seen=new Map(),authorAt=new Map(),effectAt=new Map(),recent=[];
  let stopped=false,lastNow=-1;
  const deny=reason=>({status:'ignored',reason});
  function prune(map,at,window){for(const [k,v] of map)if(at-v>=window)map.delete(k);}
  function review(raw){
    if(stopped)return deny('stopped');
    if(!enabled)return deny('disabled');
    const e=validateEvent(raw);
    if(!e)return deny('invalid-event');
    if(e.platform!==selected.platform||e.channelId!==selected.channelId||e.sessionId!==selected.sessionId)return deny('foreign-scope');
    // The receipt clock must be assigned by a trusted adapter, not the chat
    // text or remote sender. Event time never advances the gate clock.
    let at;
    try{at=now();}catch{return deny('clock-unavailable');}
    if(!time(at)||at<lastNow)return deny('clock-unavailable');
    lastNow=at;
    if(e.receivedAtMs>at||at-e.receivedAtMs>=LIMITS.freshnessMs)return deny('stale-or-future');
    prune(seen,at,LIMITS.replayMs);prune(authorAt,at,LIMITS.authorCooldownMs);prune(effectAt,at,LIMITS.effectCooldownMs);
    while(recent.length&&at-recent[0]>=LIMITS.globalWindowMs)recent.shift();
    if(seen.has(e.messageId))return deny('duplicate');
    // Hold IDs for the full replay window, including denied command attempts.
    // Never evict a recent ID to make room for attacker traffic.
    if(seen.size>=LIMITS.replayEntries)return deny('replay-capacity');
    seen.set(e.messageId,at);
    // Exact case-sensitive command only; no parsing of instructions, arguments,
    // prefixes, URLs, markdown, escape sequences or privileged aliases.
    if(!Object.hasOwn(COMMANDS,e.text))return deny('not-cosmetic-command');
    if(!allowed.has(e.text))return deny('command-not-allowed');
    const effect=COMMANDS[e.text];
    if(recent.length>=LIMITS.globalProposals)return deny('global-rate-limit');
    if(authorAt.has(e.authorId))return deny('author-cooldown');
    if(effectAt.has(effect))return deny('effect-cooldown');
    recent.push(at);authorAt.set(e.authorId,at);effectAt.set(effect,at);
    return {status:'proposed',proposal:{schema:PROPOSAL_SCHEMA,kind:'cosmetic-only',effect}};
  }
  // Terminal for this instance. A future trusted owner controller must
  // explicitly construct a new gate; chat messages cannot resume it.
  function stop(){stopped=true;seen.clear();authorAt.clear();effectAt.clear();recent.length=0;}
  function status(){return {enabled:enabled&&!stopped,stopped,heldMessageIds:seen.size,heldAuthorCooldowns:authorAt.size,heldEffectCooldowns:effectAt.size,heldProposalTimes:recent.length};}
  return Object.freeze({review,stop,status});
}
module.exports={EVENT_SCHEMA,PROPOSAL_SCHEMA,PLATFORMS,COMMANDS,LIMITS,validateEvent,createChatGate};
