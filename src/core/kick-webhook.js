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

function createKickWebhookVerifier(config={}, now=Date.now) {
  if(!record(config)||typeof now!=='function'||(config.enabled!==undefined&&typeof config.enabled!=='boolean'))throw Error('Invalid local Kick verifier configuration.');
  if(config.enabled!==true)return Object.freeze({accept:()=>ignored('disabled'),stop(){}});
  const { broadcasterId,channelSlug,subscriptionId,sessionId,publicKey }=config;
  const key=keyFor(publicKey);
  if(!key||!numericId(broadcasterId)||typeof channelSlug!=='string'||!SLUG.test(channelSlug)||
      typeof subscriptionId!=='string'||!ULID.test(subscriptionId)||typeof sessionId!=='string'||!LOCAL_ID.test(sessionId))throw Error('Explicit Kick scope and trusted RSA public key required.');
  const seenDelivery=new Map(),seenMessage=new Map();
  let stopped=false,lastNow=-1;
  function accept(rawHeaders,rawBody) {
    if(stopped)return ignored('stopped');
    if(!Buffer.isBuffer(rawBody)||!rawBody.length||rawBody.length>LIMITS.rawBytes)return ignored('invalid-body');
    const h=headers(rawHeaders);if(!h)return ignored('invalid-headers');
    const message=h.get('kick-event-message-id'),subscription=h.get('kick-event-subscription-id'),sent=h.get('kick-event-message-timestamp');
    if(!ULID.test(message)||!ULID.test(subscription))return ignored('invalid-headers');
    if(h.get('kick-event-type')!=='chat.message.sent'||h.get('kick-event-version')!=='1')return ignored('unsupported-event');
    if(subscription!==subscriptionId)return ignored('foreign-scope');
    let at;
    try{at=now();}catch{return ignored('clock-unavailable');}
    if(!time(at)||at<lastNow)return ignored('clock-unavailable');lastNow=at;
    const sentAt=timestamp(sent);if(sentAt===null||Math.abs(at-sentAt)>=LIMITS.freshnessMs)return ignored('stale-or-future');
    const sig=signature(h.get('kick-event-signature'),key);if(!sig)return ignored('invalid-signature');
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
    for(const map of [seenDelivery,seenMessage])for(const [id,until] of map)if(at>=until)map.delete(id);
    if(seenDelivery.has(message)||seenMessage.has(event.messageId))return ignored('duplicate');
    if(seenDelivery.size>=LIMITS.replayEntries||seenMessage.size>=LIMITS.replayEntries)return ignored('replay-capacity');
    seenDelivery.set(message,sentAt+LIMITS.freshnessMs);
    seenMessage.set(event.messageId,Math.max(sentAt,created)+LIMITS.freshnessMs);
    return {status:'verified',event};
  }
  function stop(){stopped=true;seenDelivery.clear();seenMessage.clear();}
  return Object.freeze({accept,stop});
}
module.exports={createKickWebhookVerifier,LIMITS};
