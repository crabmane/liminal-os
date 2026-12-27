'use strict';
// Privileged local desktop session; no main/preload/renderer registration.
// Credential path, app IDs, app secret, bearer, provider IDs and local route
// URL stay out of every renderer-facing action projection.
const {randomUUID}=require('node:crypto');
const {createKickReaderCoordinator,LIMITS}=require('../core/kick-reader-coordinator');
const {HOST}=require('../core/kick-relay-http');
const {createPrivateProjectionGuard,LIMITS:GUARD}=require('../core/private-projection-guard');
const {readConfig}=require('./kick-config');
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,p),'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const validScope=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const sameScope=(a,b)=>validScope(a)&&validScope(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const decimal=x=>typeof x==='string'&&/^[1-9]\d{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const route=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const slug=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const textOk=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
const timeOk=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const fail=()=>Error('The local Kick session is unavailable or changed. Reopen Broadcast.');
const COORD_STATES=['idle','preparing','prepared','subscribing','awaiting-delivery','receiving','stopped','failed','expired'];
// Enumerate every renderer-facing state, reason, field and action label.
// A registered secret/identifier may not coincide with our own fixed text.
const PUBLIC_FIELDS=[...COORD_STATES,'confirming-prepare','selecting-config','confirming-forwarding','cancelled','cleanup-pending','cleanup-blocked',
  'owner-stop','owner-cancelled','cleanup-failed','session-expired','reader-ended','config-refused','prepare-failed','forwarding-not-confirmed','subscribe-failed','event-projection-refused',
  'provider-busy','state','ticket','busy','queuedEvents','gap','reason','localListenerOpen','localCleanupPending','remoteCleanupPending','cleanupPending','cleanupFailed','view','events','text','receivedAtMs','forwardingConfirmed','cleanupApproved','broadcasterId','channelSlug','routeId','localUrl',
  'broadcastKickStatus','broadcastKickBegin','broadcastKickSubscribe','broadcastKickDrain','broadcastKickStop'];
const terminal=x=>['stopped','failed','expired'].includes(x);
function verifiedLocalUrl(raw,routeId,guard){
  if(typeof raw!=='string'||raw.length>128||guard.has(raw))throw fail();
  const match=/^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/kick\/([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/.exec(raw);
  if(!match||match[0]!==raw||Number(match[1])<1||Number(match[1])>65535||match[2]!==routeId)throw fail();
  return 'http://'+HOST+':'+Number(match[1])+'/kick/'+routeId;
}
function validateCoordView(s){
  const fields=['state','localListenerOpen','localCleanupPending','localCleanupFailed','remoteCleanupPending','remoteCleanupFailed'];
  if(!exact(s,fields)||!COORD_STATES.includes(s.state)||![true,false,null].includes(s.localListenerOpen)||fields.slice(2).some(k=>typeof s[k]!=='boolean'))throw fail();
  return s;
}
function coordView(c){return validateCoordView(c.status());}
function createKickSession({scope,confirmPrepare,selectConfig,confirmForwarding,coordinatorFactory=createKickReaderCoordinator,canProceed=()=>true}={}){
  if([scope,confirmPrepare,selectConfig,confirmForwarding,coordinatorFactory,canProceed].some(f=>typeof f!=='function'))throw fail();
  let current=null,retiring=null,cleanupBlocked=false;
  const permitted=()=>{try{return canProceed()===true;}catch{return false;}};
  // Pure conservative cross-provider/quit snapshot: no reconcile or Status,
  // no cleanup calls, no slot retirement or sticky latch mutation.
  function observeCleanup(){
    let pending=false,failed=cleanupBlocked;
    try{
      if(retiring){const s=validateCoordView(retiring.coordinator.observeCleanup());
        pending=retiring.pending||!terminal(s.state)||s.localListenerOpen!==false||s.localCleanupPending||s.remoteCleanupPending;failed=failed||s.localCleanupFailed||s.remoteCleanupFailed;}
      else if(current?.coordinator){const s=validateCoordView(current.coordinator.observeCleanup());failed=failed||s.localCleanupFailed||s.remoteCleanupFailed;pending=s.localCleanupPending||s.remoteCleanupPending;}
    }catch{failed=true;pending=true;}
    return {active:!!current?.live,pending,failed};
  }
  const coexistenceBlocked=()=>{const s=observeCleanup();return s.active||s.pending||s.failed;};
  function actual(){try{const s=scope();return validScope(s)?s:null;}catch{return null;}}
  function observeConnection(){
    try{
      if(cleanupBlocked||retiring)return 'unknown';
      if(!current?.live)return 'disconnected';
      if(!sameScope(current.scope,actual())||!current.coordinator)return 'unknown';
      const v=validateCoordView(current.coordinator.observeCleanup());
      if(v.localCleanupFailed||v.remoteCleanupFailed||v.localCleanupPending||v.remoteCleanupPending)return 'unknown';
      if(v.state==='receiving'&&v.localListenerOpen===true)return 'live';
      return terminal(v.state)?'disconnected':'unknown';
    }catch{return 'unknown';}
  }
  function cleanupStatus(){
    if(!retiring)return {localListenerOpen:false,localCleanupPending:false,remoteCleanupPending:false,cleanupPending:false};
    try{
      const r=retiring,s=coordView(r.coordinator);
      if(s.localCleanupFailed||s.remoteCleanupFailed)cleanupBlocked=true;
      const out={localListenerOpen:s.localListenerOpen,localCleanupPending:s.localCleanupPending||s.localListenerOpen!==false,remoteCleanupPending:s.remoteCleanupPending};
      out.cleanupPending=r.pending||!terminal(s.state)||out.localCleanupPending||out.remoteCleanupPending;
      if(!out.cleanupPending)retiring=null;
      return out;
    }catch{cleanupBlocked=true;return {localListenerOpen:null,localCleanupPending:true,remoteCleanupPending:true,cleanupPending:true};}
  }
  function idle(){
    const c=cleanupStatus();
    return {state:cleanupBlocked?'cleanup-blocked':retiring?'cleanup-pending':'idle',ticket:null,busy:false,queuedEvents:0,gap:cleanupBlocked,
      reason:cleanupBlocked?'cleanup-failed':retiring?'cleanup-pending':null,...c,cleanupFailed:cleanupBlocked};
  }
  function finish(s,state,reason,gap=false){
    if(!s.live)return;
    s.live=false;s.state=state;s.reason=reason;s.gap=s.gap||gap;s.busy=false;
    s.guard?.clear();s.privateTicket=s.localUrl=s.guard=null;
    const c=s.coordinator;s.coordinator=null;
    if(c){
      const r={coordinator:c,pending:true};retiring=r;
      try{
        Promise.resolve(c.stop()).then(result=>{
          try{const ended=validateCoordView(result);if(!terminal(ended.state)||ended.localCleanupFailed||ended.remoteCleanupFailed)cleanupBlocked=true;}catch{cleanupBlocked=true;}
          r.pending=false;cleanupStatus();
        },()=>{cleanupBlocked=true;r.pending=false;cleanupStatus();});
      }catch{cleanupBlocked=true;r.pending=false;}
    }
    cleanupStatus();
    if(cleanupBlocked){s.state='cleanup-blocked';s.reason='cleanup-failed';s.gap=true;}
  }
  function clear(){const old=current;current=null;if(old)finish(old,'stopped','owner-stop');cleanupStatus();}
  function matches(s){if(current!==s)return false;if(!sameScope(s.scope,actual())){clear();return false;}return true;}
  const active=s=>s.live&&matches(s);
  function reconcile(s){
    if(!active(s)||!s.coordinator)return;
    try{
      const v=coordView(s.coordinator);
      if(v.localCleanupFailed||v.remoteCleanupFailed){cleanupBlocked=true;finish(s,'cleanup-blocked','cleanup-failed',true);return;}
      if(terminal(v.state)){finish(s,v.state,v.state==='expired'?'session-expired':v.state==='failed'?'reader-ended':'owner-stop',v.state!=='stopped');return;}
      if(['awaiting-delivery','receiving'].includes(v.state))s.state=v.state;
    }catch{finish(s,'failed','reader-ended',true);}
  }
  function view(s){
    if(!s||!matches(s))return idle();reconcile(s);if(!matches(s))return idle();
    const c=cleanupStatus();
    if(cleanupBlocked||retiring)return {state:cleanupBlocked?'cleanup-blocked':'cleanup-pending',ticket:s.ticket,busy:false,queuedEvents:0,gap:cleanupBlocked||s.gap,
      reason:cleanupBlocked?'cleanup-failed':'cleanup-pending',...c,cleanupFailed:cleanupBlocked};
    let relay=c;
    if(s.live&&s.coordinator){
      try{const v=coordView(s.coordinator);relay={localListenerOpen:v.localListenerOpen,localCleanupPending:v.localCleanupPending,remoteCleanupPending:v.remoteCleanupPending,cleanupPending:v.localCleanupPending||v.remoteCleanupPending};}
      catch{finish(s,'failed','reader-ended',true);return view(s);}
    }
    // The coordinator does not expose a queue size. Unknown while accepting
    // events is deliberately null, not a simulated zero or progress count.
    return {state:s.state,ticket:s.ticket,busy:s.busy,queuedEvents:s.live&&['awaiting-delivery','receiving'].includes(s.state)?null:0,gap:s.gap,
      reason:s.reason,...relay,cleanupFailed:false};
  }
  const status=()=>view(current);
  function slot(ticket){
    const s=current;if(!s||typeof ticket!=='string'||ticket!==s.ticket||!matches(s))throw fail();reconcile(s);if(!matches(s))throw fail();return s;
  }
  async function begin(input){
    if(!exact(input,['broadcasterId','channelSlug','routeId'])||!decimal(input.broadcasterId)||!slug(input.channelSlug)||!route(input.routeId))throw fail();
    status();cleanupStatus();if(cleanupBlocked||retiring||current?.live)throw fail();
    if(!permitted())return {...idle(),state:'cancelled',reason:'provider-busy'};
    const a=actual();if(!a)throw fail();
    const selected=Object.freeze({...input}),s={scope:{...a},selected,ticket:randomUUID(),live:true,state:'confirming-prepare',reason:null,busy:true,gap:false,guard:null,privateTicket:null,localUrl:null,coordinator:null};
    current=s;
    try{
      if(!permitted()){finish(s,'cancelled','provider-busy');return view(s);}
      const approved=await confirmPrepare({...selected});if(!active(s))return idle();
      if(!permitted()){finish(s,'cancelled','provider-busy');return view(s);}
      if(approved!==true){finish(s,'cancelled','owner-cancelled');return view(s);}
      s.state='selecting-config';
      let file=await selectConfig();if(!active(s))return idle();
      if(!permitted()){finish(s,'cancelled','provider-busy');return view(s);}
      if(file===null){finish(s,'cancelled','owner-cancelled');return view(s);}
      let cfg;
      try{
        cfg=readConfig(file);
        s.guard=createPrivateProjectionGuard([cfg.clientSecret,cfg.clientId,cfg.appId,file]);file=null;
        if(s.guard.has(s.ticket)){s.ticket=null;throw fail();}
        if([JSON.stringify(selected),a.organizationId,a.worldId,...PUBLIC_FIELDS].some(v=>s.guard.has(v)))throw fail();
      }catch{finish(s,'failed','config-refused');return view(s);}
      if(!permitted()){finish(s,'cancelled','provider-busy');return view(s);}
      s.state='preparing';
      try{s.coordinator=coordinatorFactory({enabled:true,...cfg,ownerId:a.organizationId,routeId:selected.routeId,broadcasterId:Number(selected.broadcasterId),channelSlug:selected.channelSlug,sessionId:s.ticket});}
      finally{cfg=null;}
      if(!permitted())throw fail();
      const result=await s.coordinator.prepare({approved:true});if(!active(s))return idle();
      if(!exact(result,['status','ticket','localUrl'])||result.status!=='prepared'||!/^[A-Za-z0-9_-]{43}$/.test(result.ticket)||s.guard.has(result.ticket))throw fail();
      s.localUrl=verifiedLocalUrl(result.localUrl,selected.routeId,s.guard);s.privateTicket=result.ticket;
      s.guard.add(s.localUrl);s.guard.add(s.privateTicket);
      const v=coordView(s.coordinator);if(v.state!=='prepared'||v.localListenerOpen!==true||v.localCleanupFailed||v.remoteCleanupFailed)throw fail();
      s.state='prepared';
    }catch{if(active(s))finish(s,'failed','prepare-failed');}
    finally{s.busy=false;}
    return current===s?view(s):idle();
  }
  async function subscribe(ticket){
    const s=slot(ticket);if(!s.live||s.busy||s.state!=='prepared'||!s.localUrl||!s.privateTicket)return view(s);
    if(!permitted()){finish(s,'failed','provider-busy');return view(s);}
    s.busy=true;s.state='confirming-forwarding';s.reason=null;
    try{
      // This is a privileged native dialog input. No renderer route URL or
      // arbitrary external destination is accepted. The affirmative response
      // must attest both already-authorized forwarding and exact cleanup.
      const confirmed=await confirmForwarding({...s.selected,localUrl:s.localUrl});
      if(!active(s))return idle();
      if(!permitted()){finish(s,'failed','provider-busy');return view(s);}
      if(!exact(confirmed,['forwardingConfirmed','cleanupApproved'])||confirmed.forwardingConfirmed!==true||confirmed.cleanupApproved!==true){s.state='prepared';s.reason='forwarding-not-confirmed';s.busy=false;return view(s);}
      s.state='subscribing';
      const attestation={approved:true,ticket:s.privateTicket,localUrl:s.localUrl,forwardingConfirmed:true,cleanupApproved:true};
      s.privateTicket=s.localUrl=null;
      if(!permitted())throw fail();
      const result=await s.coordinator.subscribe(attestation);if(!active(s))return idle();
      if(!exact(result,['status'])||result.status!=='awaiting-delivery')throw fail();
      s.state='awaiting-delivery';reconcile(s);
    }catch{if(active(s))finish(s,'failed','subscribe-failed',true);}
    finally{s.busy=false;}
    return current===s?view(s):idle();
  }
  function drain(ticket){
    const s=slot(ticket);if(!s.live||s.busy||!['awaiting-delivery','receiving'].includes(s.state))return {view:view(s),events:[]};
    try{
      const rows=s.coordinator.drain(s.scope.organizationId);
      if(!active(s)||!Array.isArray(rows)||rows.length>LIMITS.events)throw fail();
      const events=[],budget={left:GUARD.confirmations};
      for(const r of rows){
        if(!exact(r,['platform','receivedAtMs','text'])||r.platform!=='kick'||!textOk(r.text)||!timeOk(r.receivedAtMs)||!s.guard||s.guard.has(r.text,budget)||s.guard.has(String(r.receivedAtMs),budget))throw fail();
        events.push({text:r.text,receivedAtMs:r.receivedAtMs});
      }
      reconcile(s);const next=view(s);
      return {view:next,events:active(s)&&next.ticket===ticket&&next.state==='receiving'?events:[]};
    }catch{if(active(s))finish(s,'failed','event-projection-refused',true);return {view:current===s?view(s):idle(),events:[]};}
  }
  function stop(ticket){const s=slot(ticket);finish(s,'stopped','owner-stop');return view(s);}
  const arity=(a,n)=>{if(a.length!==n)throw fail();};
  return Object.freeze({clear,observeCleanup,observeConnection,coexistenceBlocked,actions:Object.freeze({
    broadcastKickStatus:(...a)=>{arity(a,0);return status();},
    broadcastKickBegin:(...a)=>{arity(a,1);return begin(a[0]);},
    broadcastKickSubscribe:(...a)=>{arity(a,1);return subscribe(a[0]);},
    broadcastKickDrain:(...a)=>{arity(a,1);return drain(a[0]);},
    broadcastKickStop:(...a)=>{arity(a,1);return stop(a[0]);}
  })});
}
module.exports={createKickSession};
