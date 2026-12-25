'use strict';
// Privileged desktop session only: one explicitly authorized Twitch reader.
// No renderer credential input, storage, logs, model, posting or effects.
const {randomUUID}=require('node:crypto');
const {createTwitchDeviceOAuth,ACTIVATE,SCOPE}=require('../core/twitch-device-oauth');
const {createTwitchLiveReader,LIMITS}=require('../core/twitch-live-reader');
const {validateEvent,COMMANDS}=require('../core/curtain-chat-gate');
const {createCommunityReview}=require('../core/curtain-community-review');
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,p),'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const decimal=x=>typeof x==='string'&&/^[1-9]\d{0,24}$/.test(x);
const client=x=>typeof x==='string'&&/^[A-Za-z0-9]{16,80}$/.test(x);
const userCode=x=>typeof x==='string'&&/^[A-Z0-9]{4,12}(?:-[A-Z0-9]{2,8})?$/.test(x);
const token=x=>typeof x==='string'&&/^[A-Za-z0-9._~-]{16,2048}$/.test(x);
const error=()=>Error('The local Twitch session is unavailable or changed. Reopen Broadcast.');
const LIVE=new Set(['validating','awaiting-welcome','awaiting-subscription','receiving','handoff']);
const TERMINAL=new Set(['stopped','revoked','disconnected','failed','expired','cancelled']);
const REASONS=new Set(['owner-stop','authorization-required','credential-reflection-refused','authorization-or-start-failed','authorization-revalidation-required','authorization-revalidation-failed','authorization-invalid','clock-unavailable','socket-timeout','handoff-timeout','socket-lost','invalid-envelope','duplicate','replay-capacity','invalid-welcome','invalid-handoff','unexpected-message','invalid-reconnect','unexpected-subscription','subscription-refused','subscription-revoked','invalid-chat-event','transport-open-failed','transport-close-failed','subscription-request-failed','binary-or-oversize-frame','frame-processing-failed','subscription-response-invalid','local-event-capacity','timer-failed']);
const reference=x=>!!x&&(typeof x==='object'||typeof x==='function');
const validScope=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&reference(x.instance)&&reference(x.owner);
const sameScope=(a,b)=>validScope(a)&&validScope(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const allowedCommands=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length>0&&a.length<=3&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>Object.getOwnPropertyDescriptor(a,String(i))).every(d=>d&&Object.hasOwn(d,'value')&&typeof d.value==='string'&&Object.hasOwn(COMMANDS,d.value))&&new Set(a).size===a.length;
function createBroadcastSession({scope,confirm,confirmCommunity=async()=>false,communityElapsedNow,deviceFactory=createTwitchDeviceOAuth,liveFactory=createTwitchLiveReader,now=Date.now,canProceed=()=>true}={}){
  if([scope,confirm,confirmCommunity,deviceFactory,liveFactory,now,canProceed].some(f=>typeof f!=='function'))throw Error('Privileged local Broadcast owner required.');
  let current=null,cleanupBlocked=false,reviewPending=null,reviewEnabled=false;
  const permitted=()=>{try{return canProceed()===true;}catch{return false;}};
  function actual(){
    try{const s=scope();return validScope(s)?s:null;}catch{return null;}
  }
  // Private adapter session binding: no provider ID or normalized event IPC.
  function reviewBinding(){
    try{
      const s=current;if(!s?.live||!sameScope(s.scope,actual())||!permitted())return null;
      const v=s.coordinator?.status(),adapterSessionId=s.coordinator?.observeSessionId(s.scope.organizationId),generation=s.coordinator?.observeReviewGeneration(s.scope.organizationId);
      if(v?.state!=='receiving'||v.cleanupFailed!==false||!id(adapterSessionId)||(s.sessionId&&s.sessionId!==adapterSessionId)||!Number.isSafeInteger(generation)||generation<1)return null;
      // Ordinary normalized event IDs remain stable across Twitch handoff;
      // only the cosmetic review scope includes the private transport generation.
      const sessionId=adapterSessionId+':'+generation;if(!id(sessionId))return null;
      return {adapterSessionId,scope:{...s.scope,platform:'twitch',channelId:s.selected.broadcasterId,sessionId}};
    }catch{return null;}
  }
  const reviewScope=()=>reviewBinding()?.scope??null;
  const community=createCommunityReview({scope:reviewScope,now,...(communityElapsedNow===undefined?{}:{elapsedNow:communityElapsedNow})});
  function clearCommunity(){reviewPending=null;reviewEnabled=false;community.clear();}
  function sameReview(a,b){return a&&b&&sameScope({organizationId:a.organizationId,worldId:a.worldId,instance:a.instance,owner:a.owner},{organizationId:b.organizationId,worldId:b.worldId,instance:b.instance,owner:b.owner})&&a.platform===b.platform&&a.channelId===b.channelId&&a.sessionId===b.sessionId;}
  const disabledReview=()=>({enabled:false,proposals:[],cosmetic:null});
  async function beginReview(ticket,allow){
    if(!allowedCommands(allow))throw error();
    const slot=slotFor(ticket),selected=reviewScope();if(!selected||reviewPending||reviewEnabled||slot.communitySpent)throw error();
    const commands=[...allow],pending={slot,selected};reviewPending=pending;
    try{
      const approved=await confirmCommunity({organizationId:selected.organizationId,worldId:selected.worldId,broadcasterId:selected.channelId,readAsUserId:slot.selected.readAsUserId,allow:[...commands]});
      if(reviewPending!==pending||current!==slot||!sameReview(selected,reviewScope())||approved!==true)return {enabled:false};
      community.enable({approved:true,scope:selected,allow:commands});slot.communitySpent=true;reviewEnabled=true;
      return {enabled:true};
    }catch{throw error();}finally{if(reviewPending===pending)reviewPending=null;}
  }
  function reviewView(ticket){
    slotFor(ticket);const s=reviewScope();if(!s){clearCommunity();return disabledReview();}
    const v=community.view(s);if(!v.enabled)reviewEnabled=false;return v;
  }
  function reviewObserve(ticket){
    // Pure local observation: never reconcile/stop provider transport here.
    if(!current||typeof ticket!=='string'||ticket!==current.ticket)throw error();
    const s=reviewScope();if(!s){clearCommunity();return {enabled:false,cosmetic:null};}
    const v=community.observeCosmetic(s);if(!v.enabled)reviewEnabled=false;return v;
  }
  function reviewAction(ticket,request){
    slotFor(ticket);const s=reviewScope();if(!s){clearCommunity();throw error();}return community.decide(s,request);
  }
  function reviewReset(ticket){
    slotFor(ticket);const s=reviewScope();if(!s){clearCommunity();throw error();}return community.reset(s);
  }
  function reviewStop(ticket){slotFor(ticket);clearCommunity();return {status:'stopped'};}
  function coexistenceBlocked(){
    if(cleanupBlocked)return true;
    try{
      if(current?.live&&!sameScope(current.scope,actual()))return true;
      const v=current?.coordinator?.status();
      if(current?.coordinator&&(!v||typeof v.cleanupFailed!=='boolean'))return true;
      return v?.cleanupFailed===true||v?.reason==='cleanup-failed'||v?.state==='cleanup-blocked'||!!(v&&TERMINAL.has(v.state)&&v.trackedSockets>0);
    }catch{return true;}
  }
  // The Twitch transport stop invalidates its local generation and socket tracking;
  // this reports logical stop/failure, not observed physical WebSocket closure.
  function observeCleanup(){return {active:!!current?.live,pending:false,failed:coexistenceBlocked()};}
  // Narrow, non-reconciling local connection observation for owner-approved
  // overlay only. No chat access, provider operations, or stream-live claim.
  function observeConnection(){
    try{
      if(cleanupBlocked)return 'unknown';
      if(!current?.live)return 'disconnected';
      if(!sameScope(current.scope,actual()))return 'unknown';
      const v=current.coordinator?.status();
      if(!v||v.cleanupFailed!==false)return 'unknown';
      if(v.state==='receiving')return 'live';
      return TERMINAL.has(v.state)?'disconnected':'unknown';
    }catch{return 'unknown';}
  }
  function idleView(){return {state:cleanupBlocked?'failed':'idle',ticket:null,busy:false,device:null,queuedEvents:0,gap:cleanupBlocked,reason:cleanupBlocked?'cleanup-failed':null};}
  function finish(slot,state,reason,gap=false){
    if(!slot.live)return;
    // Invalidate this slot before invoking any cancellation callbacks.
    clearCommunity();slot.live=false;slot.state=state;slot.reason=reason;slot.gap=slot.gap||gap;
    slot.device=null;slot.busy=false;slot.starting=false;slot.sessionId=null;slot.queued=0;
    try{slot.oauth?.stop();}catch{cleanupBlocked=true;}
    try{const stopped=slot.coordinator?.stop();if(stopped?.cleanupFailed===true||slot.coordinator?.status()?.cleanupFailed===true)cleanupBlocked=true;}catch{cleanupBlocked=true;}
    if(cleanupBlocked){slot.reason='cleanup-failed';slot.gap=true;}
    slot.oauth=null;slot.coordinator=null;
  }
  function clear(){
    clearCommunity();const old=current;current=null;if(old)finish(old,'stopped','owner-stop');
  }
  function currentScope(slot){
    if(current!==slot)return false;
    if(!sameScope(slot.scope,actual())){clear();return false;}
    return true;
  }
  const active=slot=>slot.live&&currentScope(slot);
  function reconcile(slot){
    if(!active(slot))return;
    try{
      if(slot.coordinator){
        const s=slot.coordinator.status();
        if(s.cleanupFailed===true){cleanupBlocked=true;finish(slot,'failed','cleanup-failed',true);return;}
        slot.gap=slot.gap||s.gap===true;
        if(TERMINAL.has(s.state)){finish(slot,s.state,REASONS.has(s.reason)?s.reason:'connection-ended',slot.gap);return;}
        if(!LIVE.has(s.state)||!Number.isSafeInteger(s.queuedEvents)||s.queuedEvents<0||s.queuedEvents>LIMITS.queue){finish(slot,'failed','coordinator-refused',true);return;}
        slot.state=s.state;slot.queued=s.queuedEvents;if(s.state!=='receiving')clearCommunity();return;
      }
      if(slot.oauth){
        const s=slot.oauth.status();
        if(s.state==='expired'){finish(slot,'expired','authorization-expired');return;}
        if(s.state==='failed'||s.state==='stopped'){finish(slot,'failed','device-authorization-failed');return;}
        if(s.state==='authorized'){finish(slot,'failed','authorization-start-failed');return;}
      }
    }catch{finish(slot,'failed','session-failed',true);}
  }
  function view(slot){
    if(!slot||!currentScope(slot))return idleView();
    reconcile(slot);
    if(!currentScope(slot))return idleView();
    return {state:slot.state,ticket:slot.ticket,busy:slot.busy||slot.starting,device:slot.device?{verificationUri:ACTIVATE,userCode:slot.device}:null,
      queuedEvents:slot.queued,gap:slot.gap,reason:slot.reason};
  }
  function status(){return view(current);}
  function slotFor(ticket){
    const slot=current;if(!slot||typeof ticket!=='string'||ticket!==slot.ticket||!currentScope(slot))throw error();
    reconcile(slot);if(!currentScope(slot))throw error();return slot;
  }
  function authorized(slot,grant){
    // OAuth calls synchronously only after its own exact scope/token checks.
    // Do not retain a token or create an unguarded async callback.
    if(!active(slot)||slot.state!=='awaiting-authorization'||slot.coordinator)throw error();
    if(!permitted()){finish(slot,'failed','authorization-start-failed',true);throw error();}
    const stamp=now();
    if(!Number.isSafeInteger(stamp)||stamp<0||!exact(grant,['accessToken','scope','expiresAtMs'])||!token(grant.accessToken)||grant.scope!==SCOPE||!Number.isSafeInteger(grant.expiresAtMs)||grant.expiresAtMs<=stamp)throw error();
    slot.device=null;slot.state='validating';slot.starting=true;
    try{
      slot.coordinator=liveFactory({enabled:true,organizationId:slot.scope.organizationId,...slot.selected});
      // Real coordinator independently validates chosen client/user and
      // read scope via the HTTPS helper before using WebSocket.
      const result=slot.coordinator.start(grant.accessToken,slot.scope.organizationId);
      Promise.resolve(result).then(()=>{
        if(!active(slot))return;slot.starting=false;reconcile(slot);
      },()=>{
        if(active(slot))finish(slot,'failed','authorization-start-failed',true);
      });
    }catch{finish(slot,'failed','authorization-start-failed',true);throw error();}
  }
  async function begin(input){
    if(!exact(input,['clientId','broadcasterId','readAsUserId'])||!client(input.clientId)||!decimal(input.broadcasterId)||!decimal(input.readAsUserId))throw Error('Enter the public Twitch client ID and numeric broadcaster/read-as user IDs.');
    status();if(cleanupBlocked||current?.live)throw error();
    if(!permitted())return {...idleView(),state:'cancelled',reason:'owner-cancelled'};
    const selected={clientId:input.clientId,broadcasterId:input.broadcasterId,readAsUserId:input.readAsUserId},s=actual();
    if(!s)throw error();
    const slot={scope:{...s},selected,ticket:randomUUID(),live:true,state:'confirming',reason:null,busy:true,starting:false,device:null,queued:0,gap:false,oauth:null,coordinator:null,sessionId:null,communitySpent:false};
    current=slot;
    try{
      const approved=await confirm({...selected});
      if(!active(slot))return current===slot?view(slot):idleView();
      if(approved!==true||!permitted()){finish(slot,'cancelled','owner-cancelled');return view(slot);}
      slot.state='requesting-device';
      slot.oauth=deviceFactory({enabled:true,clientId:selected.clientId},{onToken:grant=>authorized(slot,grant)});
      const result=await slot.oauth.begin();
      if(!active(slot))return current===slot?view(slot):idleView();
      // Only the helper's fixed activation URL and public code may leave
      // main process. Never pass the provider's raw result through IPC.
      if(!exact(result,['status','verificationUri','userCode'])||result.status!=='awaiting-authorization'||result.verificationUri!==ACTIVATE||!userCode(result.userCode))throw error();
      slot.device=result.userCode;slot.state='awaiting-authorization';
    }catch{if(active(slot))finish(slot,'failed','device-request-failed');}
    finally{slot.busy=false;}
    return current===slot?view(slot):idleView();
  }
  async function poll(ticket){
    const slot=slotFor(ticket);if(!slot.live||slot.busy||slot.state!=='awaiting-authorization')return view(slot);
    if(!permitted()){finish(slot,'failed','authorization-start-failed');return view(slot);}
    slot.busy=true;
    try{
      const result=await slot.oauth.poll();
      if(!active(slot))return current===slot?view(slot):idleView();
      if(!exact(result,['status'])||!['awaiting-authorization','expired','authorized'].includes(result.status))throw error();
      if(result.status==='expired')finish(slot,'expired','authorization-expired');
      if(result.status==='authorized'&&!slot.coordinator&&slot.live)finish(slot,'failed','authorization-start-failed');
    }catch{if(active(slot))finish(slot,'failed','device-poll-failed');}
    finally{slot.busy=false;}
    return current===slot?view(slot):idleView();
  }
  function drain(ticket){
    const slot=slotFor(ticket);
    if(!slot.live||!['receiving','handoff'].includes(slot.state))return {view:view(slot),events:[]};
    try{
      const rows=slot.coordinator.drainEvents(slot.scope.organizationId);
      if(!active(slot)||!Array.isArray(rows)||rows.length>LIMITS.queue)throw error();
      const events=[],normalized=[];
      for(const row of rows){
        const e=validateEvent(row);
        if(!e||e.platform!=='twitch'||e.channelId!==slot.selected.broadcasterId||(slot.sessionId&&e.sessionId!==slot.sessionId))throw error();
        slot.sessionId=e.sessionId;
        normalized.push(e);events.push({text:e.text,receivedAtMs:e.receivedAtMs});
      }
      reconcile(slot);
      if(!active(slot))return {view:current===slot?view(slot):idleView(),events:[]};
      if(reviewEnabled){
        const binding=reviewBinding();
        if(!binding||normalized.some(e=>e.sessionId!==binding.adapterSessionId))clearCommunity();
        else try{for(const e of normalized)community.ingest({...e,sessionId:binding.scope.sessionId});}catch{clearCommunity();}
      }
      return {view:view(slot),events};
    }catch{if(active(slot))finish(slot,'failed','event-projection-refused',true);return {view:current===slot?view(slot):idleView(),events:[]};}
  }
  function stop(ticket){const slot=slotFor(ticket);finish(slot,'stopped','owner-stop');return view(slot);}
  const args=(given,n)=>{if(given.length!==n)throw error();};
  // Strict fixed action arity also rejects surplus secret-like IPC fields.
  const actions=Object.freeze({
    broadcastTwitchStatus:(...a)=>{args(a,0);return status();},
    broadcastTwitchBegin:(...a)=>{args(a,1);return begin(a[0]);},
    broadcastTwitchPoll:(...a)=>{args(a,1);return poll(a[0]);},
    broadcastTwitchDrain:(...a)=>{args(a,1);return drain(a[0]);},
    broadcastTwitchStop:(...a)=>{args(a,1);return stop(a[0]);},
    broadcastCommunityBegin:(...a)=>{args(a,2);return beginReview(a[0],a[1]);},
    broadcastCommunityView:(...a)=>{args(a,1);return reviewView(a[0]);},
    broadcastCommunityObserve:(...a)=>{args(a,1);return reviewObserve(a[0]);},
    broadcastCommunityDecide:(...a)=>{args(a,2);return reviewAction(a[0],a[1]);},
    broadcastCommunityReset:(...a)=>{args(a,1);return reviewReset(a[0]);},
    broadcastCommunityStop:(...a)=>{args(a,1);return reviewStop(a[0]);}
  });
  return Object.freeze({actions,clear,observeCleanup,observeConnection,coexistenceBlocked,exclusiveBlocked:()=>!!current?.live||coexistenceBlocked()});
}
module.exports={createBroadcastSession};
