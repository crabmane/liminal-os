'use strict';
// Privileged local coordinator. Not imported by any renderer or startup path.
// Explicit in-memory user token only; no OAuth acquisition, storage or posting.
const path=require('node:path'),{randomUUID}=require('node:crypto');
const {verifyInstalledWs}=require('./ws-pin-verifier');
const {SOCKET,SUBSCRIBE,reconnectUrl,createTwitchReader}=require('./twitch-eventsub-reader');
const {createTwitchHttps,VALIDATE}=require('./twitch-https-reader');
const {reflectsCredential}=require('./credential-reflection');
const OPTIONS=Object.freeze({maxPayload:65536,maxFragments:64,maxBufferedChunks:128,maxPendingAutoPongs:4,autoPong:true,perMessageDeflate:false,followRedirects:false,maxRedirects:0,
  rejectUnauthorized:true,minVersion:'TLSv1.2',handshakeTimeout:8000,closeTimeout:1000,maxHeaderSize:8192,skipUTF8Validation:false,allowSynchronousEvents:false,agent:false});
const LIMITS=Object.freeze({queue:100,tickMs:250,renewMs:3000000});
const whole=x=>Number.isSafeInteger(x)&&x>=0;
const decimal=x=>typeof x==='string'&&/^[1-9]\d{0,24}$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const client=x=>typeof x==='string'&&/^[A-Za-z0-9]{1,80}$/.test(x);
const tokenOk=x=>typeof x==='string'&&x.length>=16&&x.length<=2048&&/^[A-Za-z0-9._~-]+$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,p),'value'));
const error=()=>Error('Twitch read-only session could not be started.');
let loadedWs=null;
function loadPinnedWs(){
  // Anchor to this application's exact node_modules, not an ambient npm
  // search path, NODE_PATH or caller-provided module path.
  const entry=verifyInstalledWs(path.resolve(__dirname,'../..'));
  if(loadedWs)return loadedWs;
  const prefix=path.dirname(entry)+path.sep;
  if(Object.keys(require.cache).some(p=>p.startsWith(prefix)))throw Error('Pinned ws was already loaded outside the controlled loader.');
  process.env.WS_NO_BUFFER_UTIL='1';process.env.WS_NO_UTF_8_VALIDATE='1';
  const ws=require(entry);
  if(typeof ws.WebSocket!=='function')throw Error('Pinned WebSocket module unavailable.');
  loadedWs=ws;return ws;
}
const defaultSocket=(url,options)=>new (loadPinnedWs().WebSocket)(url,options);
function createTwitchLiveReader(config={enabled:false},deps={}){
  if(!(exact(config,['enabled'])&&config.enabled===false)&&!(exact(config,['enabled','organizationId','clientId','broadcasterId','readAsUserId'])&&config.enabled===true&&id(config.organizationId)&&client(config.clientId)&&decimal(config.broadcasterId)&&decimal(config.readAsUserId)))throw error();
  const enabled=config.enabled,ownerOrg=enabled?config.organizationId:null,selected=enabled?{clientId:config.clientId,broadcasterId:config.broadcasterId,readAsUserId:config.readAsUserId}:null;
  const invalidateReview=deps.onReviewInvalidated??(()=>{});
  if(typeof invalidateReview!=='function')throw error();
  const factory=deps.socketFactory??defaultSocket,wallNow=deps.wallNow??Date.now,elapsedNow=deps.elapsedNow??(()=>Math.floor(performance.now())),setTick=deps.setInterval??setInterval,clearTick=deps.clearInterval??clearInterval;
  if([factory,wallNow,elapsedNow,setTick,clearTick].some(f=>typeof f!=='function'))throw error();
  let phase=enabled?'ready':'disabled',reason=null,gap=false,cleanupFailed=false,token=null,httpsReader=null,controller=null,interval=null,epoch=0,renewAt=Infinity,authBusy=false,subscriptionBusy=false,localSessionId=null,reviewGeneration=0;
  const sockets=new Map(),events=[];
  const terminal=()=>['disabled','stopped','disconnected','revoked'].includes(phase);
  function current(run,gen){
    return !terminal()&&run===epoch&&(gen===undefined||sockets.has(gen));
  }
  function closeSocket(generation){
    const s=sockets.get(generation);if(!s)return;
    sockets.delete(generation); // stale callbacks lose authority before closing
    try{s.terminate();}catch{cleanupFailed=true;throw Error('Socket cleanup failed.');}
  }
  function finish(next,why,mayGap=false){
    if(terminal())return status();
    try{invalidateReview();}catch{}
    localSessionId=null;phase=next;reason=why;gap=gap||mayGap;epoch++;token=null;events.length=0;authBusy=false;subscriptionBusy=false;
    if(interval!==null){try{clearTick(interval);}catch{cleanupFailed=true;}interval=null;}
    try{httpsReader?.stop();}catch{cleanupFailed=true;}
    try{controller?.stop();}catch{cleanupFailed=true;}
    for(const gen of [...sockets.keys()])try{closeSocket(gen);}catch{}
    return status();
  }
  function reconcile(){
    if(!controller||terminal())return;
    const st=controller.status();gap=gap||st.gap;cleanupFailed=cleanupFailed||st.cleanupFailed;
    if(['stopped','disconnected','revoked'].includes(st.state)){finish(st.state,st.reason,st.gap);return;}
    phase=st.state;
  }
  function closeReason(gen,why){
    if(!sockets.has(gen)||terminal())return;
    // Unexpected loss is terminal; controller flags gaps and closes both
    // generations if handoff was active. Do not forward arbitrary errors.
    controller.socketClosed(gen);reconcile();
    if(!terminal())finish('disconnected',why,true);
  }
  function openSocket({generation,url},run){
    if(!current(run)||!Number.isSafeInteger(generation)||generation<1||generation<=reviewGeneration||sockets.has(generation)||sockets.size>=2||!(url===SOCKET||reconnectUrl(url)))throw error();
    // Never carry our in-memory credential in a WebSocket URL, even if an
    // opaque server reconnect field contains it in encoded form.
    if(reflectsCredential(url,token)){finish('disconnected','credential-reflection-refused',true);throw error();}
    const s=factory(url,{...OPTIONS});
    if(!s||typeof s.on!=='function'||typeof s.terminate!=='function')throw error();
    // A new socket generation permanently invalidates the prior cosmetic
    // review scope, even if handoff begins and completes between reads.
    try{invalidateReview();}catch{}
    reviewGeneration=generation;sockets.set(generation,s);
    try{
      s.on('error',()=>{if(current(run,generation))closeReason(generation,'socket-error');});
      s.on('close',()=>{if(current(run,generation))closeReason(generation,'socket-closed');});
      s.on('unexpected-response',(req,res)=>{
        // No redirect or response-body handling at the WSS upgrade; do not
        // read or expose headers or arbitrary server body.
        try{res?.destroy();}catch{cleanupFailed=true;}try{req?.destroy();}catch{cleanupFailed=true;}
        if(current(run,generation))closeReason(generation,'upgrade-refused');
      });
      s.on('message',(data,binary)=>{
        if(!current(run,generation))return;
        // ws has already enforced pre-consume payload and fragment caps.
        // Reject binary/other data instead of treating it as a text frame.
        if(binary!==false||!Buffer.isBuffer(data)||data.length>OPTIONS.maxPayload){finish('disconnected','binary-or-oversize-frame',true);return;}
        let r;try{r=controller.receive(generation,data);reconcile();}catch{finish('disconnected','frame-processing-failed',true);return;}
        if(r.status==='event'&&current(run,generation)){
          if(reflectsCredential(JSON.stringify(r.event),token)){finish('disconnected','credential-reflection-refused',true);return;}
          if(events.length>=LIMITS.queue){finish('disconnected','local-event-capacity',true);return;}
          events.push({event:r.event,receivedElapsedMs:r.receivedElapsedMs,generation});
        }
      });
    }catch{try{closeSocket(generation);}catch{}throw error();}
  }
  function subscribe(req,run){
    if(!current(run,req.generation)||subscriptionBusy||!token)throw error();
    if(reflectsCredential(JSON.stringify(req),token)){finish('disconnected','credential-reflection-refused',true);throw error();}
    subscriptionBusy=true;
    // Detached promise is guarded by both run epoch and socket generation.
    Promise.resolve().then(()=>{
      if(!current(run,req.generation)||!token)throw error();
      return httpsReader.subscribe(token,req);
    }).then(result=>{
      if(!current(run,req.generation))return;
      subscriptionBusy=false;
      try{
        if(reflectsCredential(JSON.stringify(result),token)){finish('disconnected','credential-reflection-refused',true);return;}
        if(!result||result.generation!==req.generation){finish('disconnected','subscription-response-invalid',true);return;}
        controller.subscriptionResult(req.generation,result.httpStatus,result.body);reconcile();
      }catch{finish('disconnected','subscription-response-invalid',true);}
    },()=>{
      if(!current(run,req.generation))return;
      subscriptionBusy=false;closeReason(req.generation,'subscription-failed');
    });
  }
  function nextRenew(a){
    const t=elapsedNow(),wall=wallNow(),remaining=a.expiresAtMs-wall;
    if(!whole(t)||!whole(wall)||!Number.isSafeInteger(remaining)||remaining<=0)return false;
    renewAt=t+Math.min(LIMITS.renewMs,Math.max(1,Math.floor(remaining/2)));return whole(renewAt);
  }
  function tick(run){
    if(!current(run)||!controller)return;
    controller.tick();reconcile();
    if(!current(run)||!['receiving','handoff'].includes(phase)||authBusy||subscriptionBusy||!token)return;
    const t=elapsedNow();if(!whole(t)){finish('disconnected','clock-unavailable',true);return;}
    if(t<renewAt)return;
    authBusy=true;
    Promise.resolve().then(()=>{
      if(!current(run)||!token)throw error();
      return httpsReader.validate(token);
    }).then(a=>{
      if(!current(run))return;
      authBusy=false;
      try{
        if(reflectsCredential(JSON.stringify(a),token)){finish('disconnected','credential-reflection-refused',true);return;}
        const r=controller.revalidate(a);reconcile();
        if(!current(run))return;
        if(r.status==='ignored'||!nextRenew(a))finish('disconnected','authorization-revalidation-required',true);
      }catch{finish('disconnected','authorization-revalidation-failed',true);}
    },()=>{if(current(run)){authBusy=false;finish('revoked','authorization-revalidation-failed',true);}});
  }
  async function start(value,organizationId){
    if(!enabled||phase!=='ready')return status();
    if(organizationId!==ownerOrg||!tokenOk(value))return {...status(),reason:'authorization-required'};
    if([ownerOrg,selected.clientId,selected.broadcasterId,selected.readAsUserId,SOCKET,VALIDATE,SUBSCRIBE].some(v=>reflectsCredential(v,value)))return finish('stopped','credential-reflection-refused');
    phase='validating';const run=++epoch;token=value;
    try{
      const makeHttps=deps.httpsFactory??createTwitchHttps;
      httpsReader=makeHttps({enabled:true,...selected});
      const a=await httpsReader.validate(token);
      if(!current(run))return status();
      if(reflectsCredential(JSON.stringify(a),token))return finish('disconnected','credential-reflection-refused');
      if(!nextRenew(a))throw error();
      localSessionId=randomUUID();
      controller=createTwitchReader({enabled:true,broadcasterId:selected.broadcasterId,readAsUserId:selected.readAsUserId,localSessionId},
        {open:x=>openSocket(x,run),subscribe:x=>subscribe(x,run),close:closeSocket},{wallNow,elapsedNow});
      controller.start(a);reconcile();
      if(!current(run))return status();
      interval=setTick(()=>{try{tick(run);}catch{finish('disconnected','timer-failed',true);}},LIMITS.tickMs);
      return status();
    }catch{if(current(run))finish('stopped','authorization-or-start-failed');return status();}
  }
  function drainEvents(organizationId){
    if(terminal()||organizationId!==ownerOrg)return [];
    return events.splice(0,events.length).map(r=>r.event);
  }
  function drainEventsWithReceipt(organizationId){if(terminal()||organizationId!==ownerOrg)return [];return events.splice(0,events.length);}
  function stop(){return finish('stopped','owner-stop');}
  function status(){return {state:phase,reason,gap,cleanupFailed,trackedSockets:sockets.size,queuedEvents:events.length};}
  return Object.freeze({start,stop,status,drainEvents,drainEventsWithReceipt,observeSessionId:organizationId=>organizationId===ownerOrg&&phase==='receiving'&&!cleanupFailed?localSessionId:null,
    observeReviewGeneration:organizationId=>organizationId===ownerOrg&&phase==='receiving'&&!cleanupFailed?reviewGeneration:null});
}
module.exports={OPTIONS,LIMITS,loadPinnedWs,createTwitchLiveReader};
