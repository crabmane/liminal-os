'use strict';
// Privileged opt-in coordinator. No desktop/renderer wiring, background startup,
// public binding, proxy deployment, account registration or automatic retry.
const {randomBytes,createHmac,timingSafeEqual}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {createKickAppAuth,createKickPublicKeyFetch}=require('./kick-app-auth');
const {createStagedKickRelayHttp,HOST}=require('./kick-relay-http');
const {createKickSubscriptions,EVENT,VERSION,METHOD,LIMITS:SUB}=require('./kick-subscriptions');
const {validatedKickPublicKey}=require('./kick-rsa-public-key');
const {reflectsCredential}=require('./credential-reflection');
const {createPrivateProjectionGuard}=require('./private-projection-guard');
const LIMITS=Object.freeze({sessionMs:15*60*1000,operationMs:SUB.timeoutMs,events:128});
const failure=()=>Error('Kick reader operation failed or was refused.');
const exact=(o,keys)=>!!o&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const local=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const remote=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const opaque=x=>typeof x==='string'&&x.length>=16&&x.length<=2048&&/^[A-Za-z0-9._~+/-]+={0,2}$/.test(x);
const subId=x=>typeof x==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(x);
const approved=x=>exact(x,['approved'])&&x.approved===true;
const STATES=['preparing','prepared','subscribing','awaiting-delivery','receiving','stopped','failed','expired'];
const PUBLIC_FIELDS=[...STATES,'localListenerOpen','localCleanupPending','localCleanupFailed','remoteCleanupPending','remoteCleanupFailed','forwardingConfirmed','cleanupApproved'];
const terminalState=x=>['stopped','failed','expired'].includes(x);
// Retain only length, rolling prefilter and keyed comparison tag after
// the raw app secret is wiped. Use the same BASE=257 unsigned rolling
// computation as credentialFingerprintGuard, with HMAC confirmation rather
// than a plain digest. A shared candidate budget covers all decode passes
// and (when draining) the complete queue. Exhaustion refuses candidates;
// no hash-only match is ever allowed to pass as nonsecret.
const MATCH_BASE=257,MATCH_CONFIRMATIONS=64;
function secretMatcher(value){
  const key=randomBytes(32),tag=createHmac('sha256',key).update(value).digest();
  let length=value.length,expected=0,power=1,cleared=false;
  for(let i=0;i<length;i++){
    expected=(Math.imul(expected,MATCH_BASE)+value.charCodeAt(i))>>>0;
    if(i)power=Math.imul(power,MATCH_BASE)>>>0;
  }
  value=null;
  function candidate(text,budget){
    if(text.length<length)return false;
    let rolling=0;
    for(let i=0;i<length;i++)rolling=(Math.imul(rolling,MATCH_BASE)+text.charCodeAt(i))>>>0;
    for(let i=0;;i++){
      if(rolling===expected){
        if(budget.left<=0)return true;
        budget.left--;
        const digest=createHmac('sha256',key).update(text.slice(i,i+length)).digest(),same=timingSafeEqual(digest,tag);digest.fill(0);
        if(same)return true;
      }
      if(i+length===text.length)return false;
      rolling=(Math.imul((rolling-Math.imul(text.charCodeAt(i),power))>>>0,MATCH_BASE)+text.charCodeAt(i+length))>>>0;
    }
  }
  return {has(text,budget={left:MATCH_CONFIRMATIONS}){
    if(cleared||typeof text!=='string')return false;
    if(text.length>4096)return true;
    for(let pass=0;pass<=2;pass++){
      if(candidate(text,budget))return true;
      const decoded=text.replace(/%([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));if(decoded===text)break;text=decoded;
    }
    return false;
  },clear(){if(!cleared){cleared=true;key.fill(0);tag.fill(0);length=expected=power=0;}}};
}
function createKickReaderCoordinator(config={enabled:false},deps={}){
  const disabled=exact(config,['enabled'])&&config.enabled===false;
  if(!disabled&&(!exact(config,['enabled','ownerId','routeId','clientId','clientSecret','appId','broadcasterId','channelSlug','sessionId'])||
    config.enabled!==true||!local(config.ownerId)||!local(config.sessionId)||typeof config.routeId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(config.routeId)||
    !remote(config.clientId)||config.clientId.length<16||!opaque(config.clientSecret)||!remote(config.appId)||!remote(config.channelSlug)||!Number.isSafeInteger(config.broadcasterId)||config.broadcasterId<1))throw failure();
  const scope=disabled?null:Object.freeze({ownerId:config.ownerId,routeId:config.routeId,clientId:config.clientId,appId:config.appId,broadcasterId:config.broadcasterId,channelSlug:config.channelSlug,sessionId:config.sessionId});
  let appSecret=disabled?null:config.clientSecret;
  if(!disabled&&[JSON.stringify(scope),...PUBLIC_FIELDS].some(v=>reflectsCredential(v,appSecret)))throw failure();
  const secretTag=disabled?null:secretMatcher(appSecret);
  config=null; // do not retain caller's credential container
  const wall=deps.now??Date.now,mono=deps.monotonic??(()=>performance.now());
  const sessionMs=deps.sessionMs??LIMITS.sessionMs;
  if(typeof wall!=='function'||typeof mono!=='function'||!Number.isInteger(sessionMs)||sessionMs<1||sessionMs>LIMITS.sessionMs)throw failure();
  let state=disabled?'disabled':'idle',auth=null,keyFetch=null,relay=null,subs=null,token=null,publicKey=null,ticket=null,localUrl=null,ownedId=null,cleanupApproved=false,outputGuard=null;
  let lastWall=-1,lastMono=-1,sessionWall=0,sessionMono=0,tokenWall=0,tokenMono=0,timer,stopPromise=null;
  let remoteCleanupPending=false,remoteCleanupFailed=false,localCleanupFailed=false;
  function clock(){
    const w=wall(),m=mono();
    if(!Number.isSafeInteger(w)||w<0||w>Number.MAX_SAFE_INTEGER-10000000000||!Number.isFinite(m)||m<0||m>Number.MAX_SAFE_INTEGER-10000000000||w<lastWall||m<lastMono)throw failure();
    lastWall=w;lastMono=m;return {w,m};
  }
  function tokenRemaining(t){return token?Math.min(tokenWall-t.w,tokenMono-t.m):-1;}
  function remaining(t){return Math.min(sessionWall-t.w,sessionMono-t.m,token?tokenRemaining(t):Infinity);}
  function fresh(margin=0){const t=clock();if(terminalState(state)||remaining(t)<=margin)throw failure();return t;}
  function schedule(){
    if(timer!==undefined)clearTimeout(timer);const delay=Math.ceil(remaining(clock()));
    if(delay<=0)throw failure();
    timer=setTimeout(()=>{void finish('expired');},delay);timer.unref?.();
  }
  function credentialsIn(value,budget){
    return (token&&reflectsCredential(value,token))||secretTag?.has(value,budget);
  }
  function localEvidence(){
    if(!relay)return {localListenerOpen:false,localCleanupPending:false};
    try{const s=relay.status();if(s.cleanupFailed)localCleanupFailed=true;
      return {localListenerOpen:s.listenerOpen,localCleanupPending:s.cleanupPending||s.bindingPending};}
    catch{localCleanupFailed=true;return {localListenerOpen:null,localCleanupPending:true};}
  }
  function view(){
    const local=localEvidence();
    return {state,...local,localCleanupFailed,remoteCleanupPending,remoteCleanupFailed};
  }
  // Other-provider consent and quit observations must never trigger expiry,
  // remote cleanup, latch mutation or intake. No call to status/checkActive.
  function observeCleanup(){
    if(!relay)return {state,localListenerOpen:false,localCleanupPending:false,localCleanupFailed,remoteCleanupPending,remoteCleanupFailed};
    try{const s=relay.observe();return {state,localListenerOpen:s.listenerOpen,localCleanupPending:s.cleanupPending||s.bindingPending,localCleanupFailed:localCleanupFailed||s.cleanupFailed,remoteCleanupPending,remoteCleanupFailed};}
    catch{return {state,localListenerOpen:null,localCleanupPending:true,localCleanupFailed:true,remoteCleanupPending,remoteCleanupFailed};}
  }
  function checkActive(){
    if(!['preparing','prepared','subscribing','awaiting-delivery','receiving'].includes(state))return;
    try{
      if(remaining(clock())<=0){void finish('expired');return;}
      if(relay){
        const s=relay.status(),reading=['awaiting-delivery','receiving'].includes(state);
        if(s.cleanupFailed||(state!=='preparing'&&(s.state!=='listening'||s.listenerOpen!==true||s.routeActive!==reading))||
          (state==='preparing'&&!['starting','listening'].includes(s.state)))throw failure();
      }
    }catch{void finish('failed');}
  }
  function status(){checkActive();return view();}
  function tokenClock(){
    const t=clock();if(tokenRemaining(t)<=0)throw failure();return t;
  }
  function ownedProjection(r,kind){
    return exact(r,['status','subscriptionId','broadcasterId','event','version','method'])&&r.status===kind&&subId(r.subscriptionId)&&r.broadcasterId===scope.broadcasterId&&r.event===EVENT&&r.version===VERSION&&r.method===METHOD&&!credentialsIn(JSON.stringify(r));
  }
  function finish(reason='stopped'){
    if(state==='disabled')return Promise.resolve(view());
    if(stopPromise)return stopPromise;
    if(terminalState(state))return Promise.resolve(view());
    // Stop local intake and all preparation immediately, before any remote
    // cleanup. Promise is installed before cleanup begins to prevent reentry.
    state=reason;ticket=localUrl=null;outputGuard?.clear();outputGuard=null;if(timer!==undefined){clearTimeout(timer);timer=undefined;}
    let resolveStop;stopPromise=new Promise(resolve=>resolveStop=resolve);
    try{auth?.stop();}catch{}try{keyFetch?.stop();}catch{}
    try{relay?.stop();}catch{localCleanupFailed=true;}
    appSecret=publicKey=null;
    const sub=subs,id=ownedId;
    let phase=null;
    try{phase=sub?.status().phase??null;}catch{remoteCleanupFailed=true;}
    let canRemove=false;
    if(sub&&phase==='verified'&&id&&cleanupApproved){
      try{canRemove=tokenRemaining(clock())>LIMITS.operationMs;}catch{}
    }
    if(canRemove){
      remoteCleanupPending=true;
      // Only this exact private receipt and original bearer are used once,
      // for cleanup explicitly approved at subscription confirmation.
      void (async()=>{
        try{const r=await sub.remove(token,id);if(!ownedProjection(r,'deleted')||r.subscriptionId!==id)remoteCleanupFailed=true;}
        catch{remoteCleanupFailed=true;}
        finally{remoteCleanupPending=false;release();}
      })();
    }else{
      if(sub&&phase!=='ready'&&phase!=='deleted'&&phase!==null)remoteCleanupFailed=true;
      // If create is in-flight, phase already records whether mutation was
      // attempted. Stop prevents a ready preflight from reaching its POST.
      release();
    }
    function release(){
      try{sub?.stop();}catch{remoteCleanupFailed=true;}
      token=ownedId=null;secretTag?.clear();resolveStop(view());
    }
    return stopPromise;
  }
  async function prepare(consent){
    if(state!=='idle'||!approved(consent))throw failure();
    state='preparing';
    try{
      const start=clock();sessionWall=start.w+sessionMs;sessionMono=start.m+sessionMs;schedule();
      auth=createKickAppAuth({enabled:true,clientId:scope.clientId,clientSecret:appSecret},{...deps.authDeps,now:wall,monotonic:mono,onToken:r=>{
        const t=fresh();
        if(state!=='preparing'||!exact(r,['accessToken','clientId','tokenType','scopes','expiresAtMs'])||!opaque(r.accessToken)||r.clientId!==scope.clientId||r.tokenType!=='app'||!Array.isArray(r.scopes)||r.scopes.length||!Number.isSafeInteger(r.expiresAtMs)||r.expiresAtMs<=t.w||
          [JSON.stringify(scope),...PUBLIC_FIELDS].some(v=>reflectsCredential(v,r.accessToken))||secretTag.has(r.accessToken))throw failure();
        token=r.accessToken;tokenWall=r.expiresAtMs;tokenMono=t.m+(r.expiresAtMs-t.w);
      }});
      await auth.begin({approved:true});if(state!=='preparing'||!token)throw failure();fresh();appSecret=null;auth.stop();schedule();
      keyFetch=createKickPublicKeyFetch({enabled:true},{...deps.keyDeps,now:wall,monotonic:mono,onKey:r=>{
        fresh();if(state!=='preparing'||!validatedKickPublicKey(r?.publicKey))throw failure();publicKey=r.publicKey;
      }});
      await keyFetch.begin({approved:true});if(state!=='preparing'||!publicKey)throw failure();fresh();keyFetch.stop();
      relay=createStagedKickRelayHttp({enabled:true,route:{routeId:scope.routeId,ownerId:scope.ownerId,broadcasterId:scope.broadcasterId,channelSlug:scope.channelSlug,sessionId:scope.sessionId},publicKey},
        {...deps.relayDeps,now:()=>{try{if(!['awaiting-delivery','receiving'].includes(state))return NaN;return fresh().w;}catch{return NaN;}}});
      publicKey=null;
      const bind=await relay.start({approved:true});if(state!=='preparing')throw failure();fresh();
      if(bind.listenerOpen!==true||bind.routeActive!==false||bind.cleanupFailed||!Number.isInteger(bind.port)||bind.port<1||bind.port>65535)throw failure();
      ticket=randomBytes(32).toString('base64url');localUrl='http://'+HOST+':'+bind.port+'/kick/'+scope.routeId;
      const out={status:'prepared',ticket,localUrl};
      if(credentialsIn(JSON.stringify(out)))throw failure();
      outputGuard=createPrivateProjectionGuard([ticket,localUrl]);
      state='prepared';return out; // only trusted operator, never renderer status
    }catch{await finish(terminalState(state)?state:'failed');throw failure();}
  }
  async function subscribe(consent){
    if(state!=='prepared'||!exact(consent,['approved','ticket','localUrl','forwardingConfirmed','cleanupApproved'])||consent.approved!==true||
      consent.ticket!==ticket||consent.localUrl!==localUrl||consent.forwardingConfirmed!==true||consent.cleanupApproved!==true)throw failure();
    try{
      fresh(LIMITS.operationMs);const bound=relay.status();
      if(bound.listenerOpen!==true||bound.routeActive!==false||bound.cleanupFailed||localUrl!=='http://'+HOST+':'+bound.port+'/kick/'+scope.routeId)throw failure();
      cleanupApproved=true;state='subscribing';ticket=localUrl=null;
      subs=createKickSubscriptions({enabled:true,relay:{authorized:true,...scope}},{...deps.subscriptionDeps,now:()=>tokenClock().w,monotonic:()=>tokenClock().m});
      const receipt=await subs.create(token);
      if(state!=='subscribing')throw failure();
      if(!ownedProjection(receipt,'verified'))throw failure();
      ownedId=receipt.subscriptionId;if(!outputGuard)throw failure();outputGuard.add(ownedId);
      fresh();const active=relay.activate(ownedId);
      if(active.routeActive!==true||active.listenerOpen!==true||active.cleanupFailed)throw failure();
      state='awaiting-delivery';return {status:state};
    }catch{await finish(terminalState(state)?state:'failed');throw failure();}
  }
  function drain(ownerId){
    checkActive();
    if(!['awaiting-delivery','receiving'].includes(state)||ownerId!==scope.ownerId)return [];
    const rows=relay.drain(ownerId);
    // Relay returns bounded verified plain-message projections. Refuse
    // credential-reflecting rows before handing to any renderer coordinator.
    const budget={left:MATCH_CONFIRMATIONS};
    const safe=rows.slice(0,LIMITS.events).filter(r=>exact(r,['platform','receivedAtMs','text'])&&r.platform==='kick'&&Number.isSafeInteger(r.receivedAtMs)&&typeof r.text==='string'&&r.text.length<=500&&!credentialsIn(JSON.stringify(r),budget)&&!!outputGuard&&!outputGuard.has(r.text,budget));
    if(safe.length)state='receiving';return safe;
  }
  return Object.freeze({prepare,subscribe,drain,stop:()=>finish(),status,observeCleanup});
}
module.exports={createKickReaderCoordinator,LIMITS};
