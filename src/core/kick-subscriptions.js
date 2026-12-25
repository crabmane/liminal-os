'use strict';
// Privileged owner-requested subscription control, not an OAuth flow, relay,
// public listener, startup worker, renderer IPC, or automatic retry service.
const https=require('node:https');
const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {TextDecoder}=require('node:util');
const {reflectsCredential}=require('./credential-reflection');
const EVENT='chat.message.sent',VERSION=1,METHOD='webhook',USER_SCOPE='events:subscribe';
const INTROSPECT='https://id.kick.com/oauth/token/introspect',SUBSCRIPTIONS='https://api.kick.com/public/v1/events/subscriptions';
const LIMITS=Object.freeze({responseBytes:65536,headers:16384,chunks:1024,rows:256,tokenChars:2048,timeoutMs:8000});
const object=v=>v!==null&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>object(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const localId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const routeId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v);
const remoteId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const ulid=v=>typeof v==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const tokenOk=v=>typeof v==='string'&&v.length>=16&&v.length<=LIMITS.tokenChars&&/^[A-Za-z0-9._~+/-]+={0,2}$/.test(v);
const failure=()=>Error('Kick subscription action refused or unavailable.');
const refused=reason=>({status:'refused',reason});
function selectRelay(r) {
  if(!exact(r,['authorized','ownerId','routeId','clientId','appId','broadcasterId','channelSlug','sessionId'])||r.authorized!==true||
    !localId(r.ownerId)||!routeId(r.routeId)||!remoteId(r.clientId)||!remoteId(r.appId)||!positive(r.broadcasterId)||
    !remoteId(r.channelSlug)||!localId(r.sessionId))throw failure();
  return Object.freeze({...r});
}
// Reject duplicate, escape-equivalent object keys and excessive nesting.
function decode(bytes,token) {
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  if(!text||text.charCodeAt(0)===0xfeff||reflectsCredential(text,token))throw failure();
  const data=JSON.parse(text), stack=[],tokens=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;
  let tokenized;
  while((tokenized=tokens.exec(text))){
    const t=tokenized[0];
    if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>32)throw failure();}
    else if(t==='}'||t===']')stack.pop();
    else if(t[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(tokens.lastIndex))){
      const key=JSON.parse(t),keys=stack.at(-1);if(keys.has(key))throw failure();keys.add(key);
    }
  }
  if(reflectsCredential(JSON.stringify(data),token))throw failure();
  return data;
}
function responseHeaders(raw) {
  if(!Array.isArray(raw)||raw.length%2||raw.length>128)throw failure();
  let total=0;const h=new Map();
  for(let i=0;i<raw.length;i+=2){
    const k=raw[i],v=raw[i+1];
    if(typeof k!=='string'||k.length>128||typeof v!=='string'||v.length>8192||/[\r\n\x00]/.test(v))throw failure();
    total+=Buffer.byteLength(k)+Buffer.byteLength(v)+4;if(total>LIMITS.headers)throw failure();
    const n=k.toLowerCase();if(['content-length','content-type','content-encoding','transfer-encoding'].includes(n)){
      if(h.has(n))throw failure();h.set(n,v);
    }
  }
  const encoding=h.get('content-encoding'),length=h.get('content-length'),transfer=h.get('transfer-encoding');
  if(encoding!==undefined&&encoding.toLowerCase()!=='identity')throw failure();
  if(length!==undefined&&(!/^(0|[1-9][0-9]{0,4})$/.test(length)||+length>LIMITS.responseBytes||transfer!==undefined))throw failure();
  if(transfer!==undefined&&transfer.toLowerCase()!=='chunked')throw failure();
  return {length:length===undefined?null:+length,type:h.get('content-type')};
}

function createKickSubscriptions(config={enabled:false},deps={}) {
  const disabled=exact(config,['enabled'])&&config.enabled===false;
  if(!disabled&&(!exact(config,['enabled','relay'])||config.enabled!==true))throw failure();
  const relay=disabled?null:selectRelay(config.relay);
  const request=deps.request??https.request,now=deps.now??Date.now,monotonic=deps.monotonic??performance.now.bind(performance);
  const timeout=deps.timeoutMs??LIMITS.timeoutMs;
  if([request,now,monotonic].some(f=>typeof f!=='function')||!Number.isInteger(timeout)||timeout<1||timeout>LIMITS.timeoutMs)throw failure();
  const correlationKey=randomBytes(32);
  let phase=disabled?'disabled':'ready',stopped=false,busy=false,cancel=null,lastNow=-1,lastMono=-1,tokenTag=null,ownedId=null,deadline=0,timedOut=false;
  const tag=token=>createHmac('sha256',correlationKey).update(token).digest();
  const clearTag=()=>{tokenTag?.fill(0);tokenTag=null;};
  function clock(){
    let at,m;try{at=now();m=monotonic();}catch{throw failure();}
    if(!Number.isSafeInteger(at)||at<0||at<lastNow||!Number.isFinite(m)||m<0||m<lastMono)throw failure();
    lastNow=at;lastMono=m;return {at,m};
  }
  function check(expiresAt=Infinity){
    const {at,m}=clock();if(stopped||timedOut||m>=deadline||at>=expiresAt)throw failure();return at;
  }
  // These are the only endpoints; never follow redirects or accept caller URL.
  function roundTrip(kind,token,expiresAt=Infinity,subscriptionId=null){
    check(expiresAt);
    if(kind==='delete'&&!ulid(subscriptionId))throw failure();
    const auth=kind==='introspect',body=kind==='create'?Buffer.from(JSON.stringify({broadcaster_user_id:relay.broadcasterId,events:[{name:EVENT,version:VERSION}],method:METHOD})):null;
    const path=auth?'/oauth/token/introspect':'/public/v1/events/subscriptions'+(kind==='list'?'?broadcaster_user_id='+relay.broadcasterId:kind==='delete'?'?id='+subscriptionId:'');
    if(reflectsCredential(path,token)||(body&&reflectsCredential(body.toString('utf8'),token)))throw failure();
    const headers={Accept:'application/json','Accept-Encoding':'identity',Authorization:'Bearer '+token};
    if(body){headers['Content-Type']='application/json';headers['Content-Length']=String(body.length);}
    else if(auth)headers['Content-Length']='0';
    const options={protocol:'https:',hostname:auth?'id.kick.com':'api.kick.com',port:443,path,method:auth||kind==='create'?'POST':kind==='delete'?'DELETE':'GET',
      headers,maxHeaderSize:LIMITS.headers,agent:false,rejectUnauthorized:true,minVersion:'TLSv1.2'};
    return new Promise((resolve,reject)=>{
      let req,res,settled=false,parts=[],size=0,count=0;
      function finish(ok,value){
        if(settled)return;settled=true;cancel=null;parts=[];
        if(!ok){try{res?.destroy();}catch{}try{req?.destroy();}catch{}reject(failure());}
        else resolve(value);
      }
      cancel=()=>finish(false);
      try{
        req=request(options,r=>{
          res=r;r.on('error',()=>finish(false));r.on('aborted',()=>finish(false));r.on('close',()=>{if(!settled)finish(false);});
          if(settled){r.destroy();return;}
          let parsed;try{check(expiresAt);parsed=responseHeaders(r.rawHeaders);}catch{finish(false);return;}
          const status=r.statusCode;
          if(!Number.isInteger(status)||status<200||status>599||(status>=300&&status<400)){finish(false);return;}
          r.on('data',chunk=>{
            if(settled)return;
            try{check(expiresAt);}catch{finish(false);return;}
            if(!Buffer.isBuffer(chunk)||++count>LIMITS.chunks||chunk.length>LIMITS.responseBytes-size||(parsed.length!==null&&chunk.length>parsed.length-size)){finish(false);return;}
            if(chunk.length){size+=chunk.length;parts.push(Buffer.from(chunk));}
          });
          r.on('end',()=>{
            if(settled)return;
            try{
              check(expiresAt);
              if(parsed.length!==null&&parsed.length!==size)throw failure();
              if(status===204){if(size!==0)throw failure();finish(true,{status});return;}
              if(status!==200){finish(true,{status});return;}
              if(typeof parsed.type!=='string'||!/^application\/json(?:\s*;|$)/i.test(parsed.type))throw failure();
              finish(true,{status,data:decode(Buffer.concat(parts,size),token)});
            }catch{finish(false);}
          });
        });
        req.on('error',()=>finish(false));
        if(settled){req.destroy();return;}
        if(body)req.end(body);else req.end();
      }catch{finish(false);}
    });
  }
  async function attest(token){
    const {status,data}=await roundTrip('introspect',token),at=check();
    const v=data?.data;
    if(status!==200||!object(v)||v.active!==true||v.client_id!==relay.clientId||typeof v.scope!=='string'||v.scope.length>2048||!positive(v.exp)||v.exp>Math.floor(Number.MAX_SAFE_INTEGER/1000)||v.exp*1000<=at)throw failure();
    // Current Kick docs: user-token POST ignores broadcaster_user_id; the
    // introspection response includes no user ID. Never mutate with that token
    // type, even if it has events:subscribe. App token must explicitly bind ID.
    if(v.token_type==='user')return null;
    if(v.token_type!=='app')throw failure();
    return v.exp*1000;
  }
  async function scopedList(token,expiresAt){
    const r=await roundTrip('list',token,expiresAt);check(expiresAt);
    if(r.status!==200||!object(r.data)||!Array.isArray(r.data.data)||r.data.data.length>LIMITS.rows)throw failure();
    const seen=new Set(),matches=[];
    for(const row of r.data.data){
      if(!object(row)||!ulid(row.id)||seen.has(row.id)||row.app_id!==relay.appId||row.broadcaster_user_id!==relay.broadcasterId||
        typeof row.event!=='string'||!remoteId(row.event.replaceAll('.','_'))||!positive(row.version)||typeof row.method!=='string'||!remoteId(row.method))throw failure();
      seen.add(row.id);
      if(row.event===EVENT)matches.push({id:row.id,version:row.version,method:row.method});
    }
    return matches;
  }
  function onlyOwned(matches){
    return matches.length===1&&matches[0].id===ownedId&&matches[0].version===VERSION&&matches[0].method===METHOD;
  }
  function projection(token,status){
    const out={status,subscriptionId:ownedId,broadcasterId:relay.broadcasterId,event:EVENT,version:VERSION,method:METHOD};
    if(!ulid(ownedId)||reflectsCredential(JSON.stringify(out),token))throw failure();
    return out;
  }
  async function run(token,work,correlated=false){
    if(disabled||stopped||busy||!tokenOk(token))return refused('not-authorized-or-busy');
    if([JSON.stringify(relay),INTROSPECT,SUBSCRIPTIONS,ownedId].some(v=>reflectsCredential(v,token)))return refused('credential-reflection');
    if(correlated){const supplied=tag(token),same=tokenTag!==null&&timingSafeEqual(supplied,tokenTag);supplied.fill(0);if(!same)return refused('different-token');}
    busy=true;timedOut=false;let timer;
    try{
      deadline=clock().m+timeout;
      timer=setTimeout(()=>{timedOut=true;cancel?.();},timeout);
      return await work();
    }catch{return refused('request-refused');}
    finally{if(timer!==undefined)clearTimeout(timer);busy=false;cancel=null;timedOut=false;}
  }
  async function create(token){
    if(phase!=='ready')return refused('not-ready');
    return run(token,async()=>{
      const expiresAt=await attest(token);if(expiresAt===null)return refused('user-token-scope-unverifiable');
      const prior=await scopedList(token,expiresAt);if(prior.length)return refused('existing-chat-subscription');
      check(expiresAt);
      tokenTag=tag(token);phase='uncertain-create'; // never retry after this point
      let r;try{r=await roundTrip('create',token,expiresAt);check(expiresAt);}catch{return {status:'uncertain',reason:'create-outcome-unknown'};}
      if(r.status!==200||!object(r.data)||!Array.isArray(r.data.data)||r.data.data.length!==1)return {status:'uncertain',reason:'create-outcome-unknown'};
      const row=r.data.data[0];
      if(!object(row)||row.name!==EVENT||row.version!==VERSION||!ulid(row.subscription_id)||(Object.hasOwn(row,'error')&&row.error!=='')||reflectsCredential(row.subscription_id,token))return {status:'uncertain',reason:'create-outcome-unknown'};
      ownedId=row.subscription_id;phase='pending-verification';
      try{
        if(!onlyOwned(await scopedList(token,expiresAt)))return {status:'pending',reason:'scope-not-yet-verified'};
        phase='verified';return projection(token,'verified');
      }catch{return {status:'pending',reason:'scope-not-yet-verified'};}
    });
  }
  async function verifyPending(token){
    if(phase!=='pending-verification')return refused('not-pending');
    return run(token,async()=>{
      const expiresAt=await attest(token);if(expiresAt===null)return refused('user-token-scope-unverifiable');
      if(!onlyOwned(await scopedList(token,expiresAt)))return {status:'pending',reason:'scope-not-yet-verified'};
      phase='verified';return projection(token,'verified');
    },true);
  }
  async function remove(token,subscriptionId){
    if(phase!=='verified'||subscriptionId!==ownedId||!ulid(subscriptionId))return refused('not-verified-owned-id');
    return run(token,async()=>{
      const expiresAt=await attest(token);if(expiresAt===null)return refused('user-token-scope-unverifiable');
      if(!onlyOwned(await scopedList(token,expiresAt))){phase='pending-verification';return refused('scope-not-verified');}
      check(expiresAt);phase='uncertain-delete'; // no automatic or manual retry here
      let r;try{r=await roundTrip('delete',token,expiresAt,subscriptionId);check(expiresAt);}catch{return {status:'uncertain',reason:'delete-outcome-unknown'};}
      if(r.status!==204)return {status:'uncertain',reason:'delete-outcome-unknown'};
      phase='deleted';const result=projection(token,'deleted');ownedId=null;clearTag();return result;
    },true);
  }
  function stop(){stopped=true;cancel?.();clearTag();correlationKey.fill(0);}
  function status(){return {enabled:!disabled&&!stopped,stopped,busy,phase};}
  return Object.freeze({create,verifyPending,remove,stop,status});
}
module.exports={createKickSubscriptions,EVENT,VERSION,METHOD,USER_SCOPE,INTROSPECT,SUBSCRIPTIONS,LIMITS};
