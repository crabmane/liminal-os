'use strict';
// Explicit, read-only session controller. Never connects until start + poll.
const {TextDecoder}=require('node:util');
const ENDPOINT='https://youtube.googleapis.com/youtube/v3/liveChat/messages';
const READ_SCOPE='https://www.googleapis.com/auth/youtube.readonly';
const LIMITS=Object.freeze({responseBytes:524288,items:200,replayEntries:4096,pageEntries:200,polls:240,sessionMs:1800000,timeoutMs:10000,maxDelayMs:120000,minDelayMs:1000,retries:3,pastMs:120000,futureMs:5000});
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>object(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const whole=v=>Number.isSafeInteger(v)&&v>=0;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,256}={0,2}$/.test(v);
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_.~+/=-]{1,2048}$/.test(v);
const eventId=v=>typeof v==='string'&&/^[A-Za-z0-9_.~+/:=-]{1,256}$/.test(v);
const token=v=>typeof v==='string'&&v.length<=4096&&/^[A-Za-z0-9_.~+/=-]{16,4096}$/.test(v);
// Bearer reflection is never allowed in a selected ID, pagination token,
// request URL or returned message. Decode percent escapes as ASCII locally;
// this also catches selectively encoded and mixed-case escapes without
// letting an invalid percent escape hide an adjacent valid one.
function reflectsCredential(value,secret){
  if(typeof value!=='string'||typeof secret!=='string'||!secret)return false;
  let text=value;
  for(let pass=0;pass<=2;pass++){
    if(text.includes(secret)||text.includes(encodeURIComponent(secret)))return true;
    const decoded=text.replace(/%([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
    if(decoded===text)break;
    text=decoded;
  }
  return false;
}
const safeText=v=>typeof v==='string'&&v.length>0&&v.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(v);
function stamp(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(v))return null;
  const [head,frac='']=v.slice(0,-1).split('.'),iso=head+'.'+frac.padEnd(3,'0').slice(0,3)+'Z',ms=Date.parse(iso);
  return whole(ms)&&new Date(ms).toISOString()===iso?ms:null;
}
async function bodyJSON(response,signal){
  const declared=response.headers?.get('content-length');
  if(declared!=null&&(!/^\d{1,10}$/.test(declared)||Number(declared)>LIMITS.responseBytes))throw Error('Invalid response.');
  if(!/^application\/json(?:\s*;|$)/i.test(response.headers?.get('content-type')??''))throw Error('Invalid response.');
  const reader=response.body?.getReader();
  if(!reader)throw Error('Invalid response.');
  const chunks=[];let size=0,done=false;
  try{
    while(!signal.aborted){
      const part=await reader.read();
      if(part.done){done=true;break;}
      if(!(part.value instanceof Uint8Array)||part.value.byteLength===0)throw Error('Invalid response.');
      size+=part.value.byteLength;
      if(size>LIMITS.responseBytes)throw Error('Invalid response.');
      chunks.push(Buffer.from(part.value));
    }
    if(!done||!size)throw Error('Invalid response.');
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,size));
    return JSON.parse(text);
  }finally{
    if(!done)try{void reader.cancel().catch(()=>{});}catch{}
    try{reader.releaseLock();}catch{}
  }
}
function createYouTubeReader(config={enabled:false},options={}){
  if(!object(config)||!['enabled','liveChatId'].every(k=>!Object.hasOwn(config,k)||Object.hasOwn(Object.getOwnPropertyDescriptor(config,k),'value'))||
    Reflect.ownKeys(config).some(k=>!['enabled','liveChatId'].includes(k))||typeof config.enabled!=='boolean'||
    (config.enabled&&!id(config.liveChatId)))throw Error('Explicit YouTube read-only chat selection and consent required.');
  const selected=config.liveChatId;
  const privateGuard=options.privateGuard??(()=>false);
  const fetcher=options.fetch??globalThis.fetch,wall=options.wallNow??Date.now,elapsed=options.elapsedNow??(()=>Math.floor(performance.now()));
  if(typeof fetcher!=='function'||typeof wall!=='function'||typeof elapsed!=='function'||typeof privateGuard!=='function')throw Error('Trusted transport and clocks required.');
  let state=config.enabled?'ready':'disabled',reason=null,accessToken=null,expiresAt=-1,sessionWall=-1,sessionEnd=-1,nextDue=-1,page=null,lastWall=-1,lastElapsed=-1,polls=0,failures=0,flight=null;
  const messages=new Set(),pages=new Set();
  const active=()=>state==='reading';
  // A privileged installed-app caller may additionally reject reflections of
  // its own selected client credential. Never encode that credential into
  // reader configuration or return it as diagnostic text.
  const reflected=value=>{try{return reflectsCredential(value,accessToken)||privateGuard(value)!==false;}catch{return true;}};
  const status=()=>({status:state,...(reason?{reason}:{}),polls});
  function end(why){
    if(state==='disabled'||state==='stopped')return status();
    state='stopped';reason=why;accessToken=null;page=null;messages.clear();pages.clear();
    flight?.abort();return status();
  }
  function now(){
    let w,e;try{w=wall();e=elapsed();}catch{return null;}
    if(!whole(w)||!whole(e)||w<lastWall||e<lastElapsed)return null;
    lastWall=w;lastElapsed=e;return {w,e};
  }
  function checkTime(t){
    if(!t)return end('clock-unavailable');
    if(t.w>=expiresAt||t.e>=sessionEnd||t.w-sessionWall>=LIMITS.sessionMs)return end('authorization-or-session-expired');
    return null;
  }
  function start(auth){
    if(state!=='ready')return status();
    const t=now();
    // A trusted caller must obtain/validate the scope separately; this is not
    // OAuth authentication, acquisition, refresh, or a broader access grant.
    if(!t||!exact(auth,['accessToken','scopes','expiresAtMs','liveChatId'])||auth.liveChatId!==selected||!token(auth.accessToken)||
      !Array.isArray(auth.scopes)||auth.scopes.length!==1||auth.scopes[0]!==READ_SCOPE||!whole(auth.expiresAtMs)||auth.expiresAtMs<=t.w)return end('authorization-required');
    if(reflectsCredential(selected,auth.accessToken)||reflected(selected))return end('credential-reflection-refused');
    accessToken=auth.accessToken;expiresAt=auth.expiresAtMs;sessionWall=t.w;sessionEnd=t.e+LIMITS.sessionMs;nextDue=t.e;state='reading';return status();
  }
  function retry(response,t){
    failures++;
    if(failures>LIMITS.retries)return end('retry-limit');
    const raw=response?.headers?.get('retry-after');
    let delay=1000*2**failures;
    if(raw!==undefined&&raw!==null){
      let wait;
      if(/^\d{1,9}$/.test(raw))wait=Number(raw)*1000;
      else{const at=Date.parse(raw);if(!Number.isFinite(at))return end('invalid-retry-delay');wait=Math.max(0,at-t.w);}
      delay=Math.max(delay,wait);
    }
    if(delay>LIMITS.maxDelayMs)return end('retry-delay-exceeds-session-policy');
    nextDue=t.e+delay;
    return {status:'waiting',reason:'bounded-retry',retryAfterMs:delay};
  }
  async function poll(){
    if(!active())return status();
    let t=now(),blocked=checkTime(t);if(blocked)return blocked;
    if(flight)return {status:'waiting',reason:'request-in-flight'};
    if(t.e<nextDue)return {status:'waiting',reason:'provider-poll-delay',retryAfterMs:nextDue-t.e};
    if(polls>=LIMITS.polls)return end('session-poll-limit');
    const url=new URL(ENDPOINT);url.searchParams.set('part','id,snippet');url.searchParams.set('liveChatId',selected);url.searchParams.set('maxResults',String(LIMITS.items));
    if(page!==null)url.searchParams.set('pageToken',page);
    if(reflected(selected)||reflected(page)||reflected(url.href))return end('credential-reflection-refused');
    polls++;
    const control=new AbortController();flight=control;
    let timer;
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{control.abort();reject(Error('timeout'));},LIMITS.timeoutMs);});
    const aborted=new Promise((_,reject)=>control.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
    let response;
    try{
      const work=(async()=>{
        const r=await fetcher(url.href,{method:'GET',headers:{Authorization:'Bearer '+accessToken,Accept:'application/json'},redirect:'error',credentials:'omit',cache:'no-store',signal:control.signal});
        if(control.signal.aborted||!active()){try{void r.body?.cancel().catch(()=>{});}catch{}throw Error('Aborted.');}
        response=r??{};
        if(!r||r.redirected||r.url!==url.href||!Number.isInteger(r.status))throw Error('Invalid transport.');
        // Revocation and bounded transient statuses need no body. No response
        // prose, headers or bearer token are returned/logged.
        if(r.status===401||(r.status>=500&&r.status<=599)||(r.status===429&&!/^application\/json(?:\s*;|$)/i.test(r.headers?.get('content-type')??''))){
          try{void r.body?.cancel().catch(()=>{});}catch{}return null;
        }
        return bodyJSON(r,control.signal);
      })();
      const data=await Promise.race([work,deadline,aborted]);
      if(!active()||flight!==control)return status();
      t=now();blocked=checkTime(t);if(blocked)return blocked;
      if(response.status===401)return end('authorization-revoked');
      if(response.status>=500&&response.status<=599)return retry(response,t);
      if(response.status!==200){
        const errs=object(data?.error)&&Array.isArray(data.error.errors)?data.error.errors.slice(0,20):[];
        const reasons=errs.map(e=>object(e)?e.reason:null);
        if(reasons.some(r=>['quotaExceeded','dailyLimitExceeded','dailyLimitExceededUnreg'].includes(r)))return end('quota-exhausted');
        if(reasons.includes('liveChatEnded'))return end('live-chat-ended');
        if(reasons.includes('liveChatDisabled'))return end('live-chat-disabled');
        if(reasons.includes('liveChatNotFound'))return end('live-chat-not-found');
        if(response.status===429&&(reasons.length===0||reasons.every(r=>r==='rateLimitExceeded')))return retry(response,t);
        if(response.status===403&&reasons.includes('rateLimitExceeded')&&reasons.every(r=>r==='rateLimitExceeded'))return retry(response,t);
        return end(response.status===403?'authorization-forbidden':'provider-refused');
      }
      if(!object(data)||data.kind!=='youtube#liveChatMessageListResponse')return end('invalid-provider-response');
      if(Object.hasOwn(data,'offlineAt'))return end(stamp(data.offlineAt)!==null?'live-chat-ended':'invalid-provider-response');
      if(!opaque(data.nextPageToken)||!whole(data.pollingIntervalMillis)||data.pollingIntervalMillis>LIMITS.maxDelayMs||
        !Array.isArray(data.items)||data.items.length>LIMITS.items)return end('invalid-provider-response');
      if(reflected(data.nextPageToken))return end('credential-reflection-refused');
      if(pages.has(data.nextPageToken)||pages.size>=LIMITS.pageEntries)return end('page-replay-or-capacity');
      const received=[];
      // Validate exact chat scope on every item, including non-text events.
      for(const item of data.items){
        if(!object(item)||item.kind!=='youtube#liveChatMessage'||!eventId(item.id)||!object(item.snippet)||item.snippet.liveChatId!==selected||
          stamp(item.snippet.publishedAt)===null||typeof item.snippet.type!=='string')return end('foreign-or-invalid-message');
        if([item.id,item.snippet.publishedAt,item.snippet.textMessageDetails?.messageText].some(reflected))return end('credential-reflection-refused');
        if(messages.has(item.id))continue;
        if(messages.size>=LIMITS.replayEntries)return end('message-replay-capacity');
        messages.add(item.id);
        const at=stamp(item.snippet.publishedAt);
        if(at<sessionWall||t.w-at>LIMITS.pastMs||at-t.w>LIMITS.futureMs)continue;
        if(item.snippet.type!=='textMessageEvent')continue;
        if(!object(item.snippet.textMessageDetails)||!safeText(item.snippet.textMessageDetails.messageText))continue;
        received.push({id:item.id,publishedAt:item.snippet.publishedAt,text:item.snippet.textMessageDetails.messageText});
      }
      pages.add(data.nextPageToken);page=data.nextPageToken;failures=0;
      const delay=Math.max(LIMITS.minDelayMs,data.pollingIntervalMillis);nextDue=t.e+delay;
      return {status:'received',messages:received,nextPollAfterMs:delay};
    }catch{
      if(!active()||flight!==control)return status();
      t=now();blocked=checkTime(t);if(blocked)return blocked;
      // A malformed or invalid transport response is terminal, not retried.
      // Network/timeout with no response may retry with bounded backoff.
      return response?end('invalid-provider-response'):retry(null,t);
    }finally{clearTimeout(timer);if(flight===control)flight=null;}
  }
  return Object.freeze({start,poll,stop:()=>end('owner-stopped'),status});
}
module.exports={createYouTubeReader,ENDPOINT,READ_SCOPE,LIMITS};
