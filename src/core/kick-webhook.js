'use strict';
// Offline verification/normalization only. No transport, key fetching, or action dispatch.
const { createPublicKey, KeyObject, verify, constants } = require('node:crypto');
const { TextDecoder } = require('node:util');
const { validateEvent } = require('./curtain-chat-gate');
const LIMITS = Object.freeze({ rawBytes: 64 * 1024, headerPairs: 64, keyBytes: 8192, freshnessMs: 120000, replayEntries: 512, nesting: 32 });
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const LOCAL_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const SLUG = /^[A-Za-z0-9_-]{1,128}$/;
const wanted = new Set(['kick-event-message-id','kick-event-subscription-id','kick-event-signature','kick-event-message-timestamp','kick-event-type','kick-event-version']);
const record = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const numericId = n => Number.isSafeInteger(n) && n > 0;
const time = n => Number.isSafeInteger(n) && n >= LIMITS.freshnessMs && n <= Number.MAX_SAFE_INTEGER-LIMITS.freshnessMs;
const ignored = reason => ({ status:'ignored',reason });

function timestamp(value) {
  if (typeof value !== 'string') return null;
  // Require real calendar dates and explicit RFC3339 offset; omit leap seconds.
  const m = /^([0-9]{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!m) return null;
  const [,y,mo,d,h,mi,s,,zone]=m;
  const year=+y,month=+mo,day=+d;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  if(year<1000||month<1||month>12||day<1||day>[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]||+h>23||+mi>59||+s>59||
      (zone!=='Z'&&(+zone.slice(1,3)>23||+zone.slice(4,6)>59||zone==='-00:00')))return null;
  const ms=Date.parse(value);return time(ms)?ms:null;
}
function headers(raw) {
  // Node HTTP rawHeaders format; using coalesced headers would hide duplicates.
  if(!Array.isArray(raw)||raw.length%2||raw.length>LIMITS.headerPairs*2)return null;
  const found=new Map();
  for(let i=0;i<raw.length;i+=2){
    const k=raw[i],v=raw[i+1];
    if(typeof k!=='string'||k.length>128||typeof v!=='string'||v.length>8192)return null;
    const key=k.toLowerCase();if(!wanted.has(key))continue;
    if(found.has(key)||!v||/[^\x21-\x7e]/.test(v))return null;
    found.set(key,v);
  }
  return found.size===wanted.size?found:null;
}
function keyFor(publicKey) {
  try{
    const key=publicKey instanceof KeyObject?publicKey:
      typeof publicKey==='string'&&Buffer.byteLength(publicKey)<=LIMITS.keyBytes&&publicKey.startsWith('-----BEGIN PUBLIC KEY-----')?createPublicKey(publicKey):null;
    if(!key||key.type!=='public'||key.asymmetricKeyType!=='rsa')return null;
    const bits=key.asymmetricKeyDetails?.modulusLength;
    return Number.isInteger(bits)&&bits>=2048&&bits<=8192?key:null;
  }catch{return null;}
}
function signature(text,key) {
  if(typeof text!=='string'||!/^([A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)||text.length>1400)return null;
  const bytes=Buffer.from(text,'base64');
  return bytes.length===Math.ceil(key.asymmetricKeyDetails.modulusLength/8)&&bytes.toString('base64')===text?bytes:null;
}

// JSON.parse validates syntax; scan tokens afterwards to reject any duplicate
// object keys, including escape-equivalent keys, and bound nesting.
function parseBody(raw) {
  try{
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
    if(text.charCodeAt(0)===0xfeff)return null;
    const value=JSON.parse(text),stack=[];
    const tokens=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;
    let token;
    while((token=tokens.exec(text))){
      const t=token[0];
      if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>LIMITS.nesting)return null;}
      else if(t==='}'||t===']')stack.pop();
      else if(t[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(tokens.lastIndex))){
        const set=stack.at(-1),name=JSON.parse(t);if(set.has(name))return null;set.add(name);
      }
    }
    return record(value)?value:null;
  }catch{return null;}
}

// A group shares both deduplication and monotonic receipt time across all
// configured receivers. Only successfully verified, scoped events claim IDs.
function replayLedger(now) {
  const deliveries=new Map(),messages=new Map();let lastNow=-1;
  function clock(){
    let at;try{at=now();}catch{return null;}
    if(!time(at)||at<lastNow)return null;lastNow=at;return at;
  }
  function claim(channel,message,eventId,at,sentAt,created){
    for(const map of [deliveries,messages])for(const [id,until] of map)if(at>=until)map.delete(id);
    const eventKey=channel+':'+eventId;
    if(deliveries.has(message)||messages.has(eventKey))return 'duplicate';
    if(deliveries.size>=LIMITS.replayEntries||messages.size>=LIMITS.replayEntries)return 'replay-capacity';
    deliveries.set(message,sentAt+LIMITS.freshnessMs);
    messages.set(eventKey,Math.max(sentAt,created)+LIMITS.freshnessMs);
    return null;
  }
  function clear(){deliveries.clear();messages.clear();}
  return {clock,claim,clear};
}

function makeVerifier(config,ledger,ownsLedger) {
  if(!record(config)||(config.enabled!==undefined&&typeof config.enabled!=='boolean'))throw Error('Invalid local Kick verifier configuration.');
  if(config.enabled!==true)return Object.freeze({accept:()=>ignored('disabled'),preflight:()=>ignored('disabled'),stop(){}});
  const { broadcasterId,channelSlug,subscriptionId,sessionId,publicKey }=config;
  const key=keyFor(publicKey);
  if(!key||!numericId(broadcasterId)||typeof channelSlug!=='string'||!SLUG.test(channelSlug)||
      typeof subscriptionId!=='string'||!ULID.test(subscriptionId)||typeof sessionId!=='string'||!LOCAL_ID.test(sessionId))throw Error('Explicit Kick scope and trusted RSA public key required.');
  let stopped=false;
  function inspect(rawHeaders) {
    if(stopped)return ignored('stopped');
    const h=headers(rawHeaders);if(!h)return ignored('invalid-headers');
    const message=h.get('kick-event-message-id'),subscription=h.get('kick-event-subscription-id'),sent=h.get('kick-event-message-timestamp');
    if(!ULID.test(message)||!ULID.test(subscription))return ignored('invalid-headers');
    if(h.get('kick-event-type')!=='chat.message.sent'||h.get('kick-event-version')!=='1')return ignored('unsupported-event');
    if(subscription!==subscriptionId)return ignored('foreign-scope');
    const at=ledger.clock();if(at===null)return ignored('clock-unavailable');
    const sentAt=timestamp(sent);if(sentAt===null||Math.abs(at-sentAt)>=LIMITS.freshnessMs)return ignored('stale-or-future');
    const sig=signature(h.get('kick-event-signature'),key);if(!sig)return ignored('invalid-signature');
    return {status:'ready',message,sent,at,sentAt,sig};
  }
  function preflight(rawHeaders) {
    const result=inspect(rawHeaders);
    return result.status==='ready'?{status:'ready'}:result;
  }
  function accept(rawHeaders,rawBody) {
    if(stopped)return ignored('stopped');
    if(!Buffer.isBuffer(rawBody)||!rawBody.length||rawBody.length>LIMITS.rawBytes)return ignored('invalid-body');
    const prepared=inspect(rawHeaders);if(prepared.status!=='ready')return prepared;
    const {message,sent,at,sentAt,sig}=prepared;
    // Subscription, event type and version are not in Kick's signed string.
    // Bind the signed body to the explicitly selected broadcaster and slug too.
    try{
      if(!verify('sha256',Buffer.concat([Buffer.from(message+'.'+sent+'.','utf8'),rawBody]),{key,padding:constants.RSA_PKCS1_PADDING},sig))return ignored('invalid-signature');
    }catch{return ignored('invalid-signature');}
    const body=parseBody(rawBody);if(!body)return ignored('invalid-body');
    if(!record(body.broadcaster)||body.broadcaster.user_id!==broadcasterId||body.broadcaster.channel_slug!==channelSlug)return ignored('foreign-scope');
    if(!record(body.sender)||body.sender.is_anonymous!==false||!numericId(body.sender.user_id))return ignored('invalid-event');
    const created=timestamp(body.created_at);if(created===null||Math.abs(at-created)>=LIMITS.freshnessMs)return ignored('stale-or-future');
    const event=validateEvent({schema:'liminal-chat-event/1',platform:'kick',channelId:String(broadcasterId),sessionId,
      messageId:body.message_id,authorId:String(body.sender.user_id),receivedAtMs:at,text:body.content});
    if(!event)return ignored('invalid-event');
    const reason=ledger.claim(String(broadcasterId),message,event.messageId,at,sentAt,created);
    if(reason)return ignored(reason);
    return {status:'verified',event};
  }
  function stop(){stopped=true;if(ownsLedger)ledger.clear();}
  return Object.freeze({accept,preflight,stop});
}

function createKickWebhookVerifier(config={}, now=Date.now) {
  if(typeof now!=='function')throw Error('Invalid local Kick verifier configuration.');
  return makeVerifier(config,replayLedger(now),true);
}

// Internal privileged relay composition; group lifetime owns replay entries,
// not individual routes. No HTTP transport or key fetching is provided.
function createKickWebhookVerifierGroup(configs,now=Date.now) {
  if(!Array.isArray(configs)||!configs.length||configs.length>32||typeof now!=='function')throw Error('Invalid Kick receiver group.');
  const ledger=replayLedger(now),receivers=configs.map(config=>makeVerifier(config,ledger,false));
  return Object.freeze({receivers:Object.freeze(receivers),stop(){for(const r of receivers)r.stop();ledger.clear();}});
}

module.exports={createKickWebhookVerifier,createKickWebhookVerifierGroup,LIMITS};
