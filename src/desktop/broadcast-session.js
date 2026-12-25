'use strict';
// Privileged desktop session only: one explicitly authorized Twitch reader.
// No renderer credential input, storage, logs, model, posting or effects.
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {types:{isProxy}}=require('node:util');
const {createNativePrivateTwitchHandoff}=require('./twitch-private-native');
const {createTwitchDeviceOAuth,ACTIVATE,SCOPE}=require('../core/twitch-device-oauth');
const {createTwitchLiveReader,LIMITS}=require('../core/twitch-live-reader');
const {validateEvent,COMMANDS}=require('../core/curtain-chat-gate');
const {createCommunityReview}=require('../core/curtain-community-review');
const {prepareTwitchReview,LIMITS:REVIEW_LIMITS}=require('../core/twitch-review');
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
function createBroadcastSession({scope,confirm,confirmCommunity=async()=>false,confirmBroadcaster=async()=>false,privateGuard,privateDialog,communityElapsedNow,sampleElapsedNow=()=>Math.floor(performance.now()),sampleSetTimer=setTimeout,sampleClearTimer=clearTimeout,deviceFactory=createTwitchDeviceOAuth,liveFactory=createTwitchLiveReader,now=Date.now,canProceed=()=>true}={}){
  if([scope,confirm,confirmCommunity,confirmBroadcaster,sampleElapsedNow,sampleSetTimer,sampleClearTimer,deviceFactory,liveFactory,now,canProceed].some(f=>typeof f!=='function'))throw Error('Privileged local Broadcast owner required.');
  let current=null,cleanupBlocked=false,reviewPending=null,reviewEnabled=false,samplePending=null,sample=null,privateHandoff=null,privateCleanupFailed=false,display=null;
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
  function cancelSampleTimer(s){if(s?.timer!==null&&s?.timer!==undefined){try{sampleClearTimer(s.timer);}catch{}s.timer=null;}if(s)s.timerToken=null;}
  function retirePrivate(){const h=privateHandoff;if(h){const v=h.observe();if(v.cleanupFailed)privateCleanupFailed=true;if(!v.busy&&privateHandoff===h)privateHandoff=null;}}
  function stopPrivate(){privateHandoff?.stop();retirePrivate();}
  function clearSample(){samplePending=null;clearDisplay();stopPrivate();cancelSampleTimer(sample);sample=null;}
  const emptySample=()=>({enabled:false,revision:null,rows:[]});
  function sampleBinding(){const binding=reviewBinding();return binding?.scope??null;}
  function sampleActive(slot){if(!sample)return false;if(sample.slot!==slot||!sameReview(sample.scope,sampleBinding())){clearSample();return false;}return true;}
  function sampleClock(slot){
    if(!sampleActive(slot))return null;
    let wall,elapsed;try{wall=now();elapsed=sampleElapsedNow();}catch{clearSample();return null;}
    if(!Number.isSafeInteger(wall)||wall<0||!Number.isSafeInteger(elapsed)||elapsed<0||!sampleActive(slot)||
       (sample.lastClock&&(wall<sample.lastClock.wall||elapsed<sample.lastClock.elapsed))){clearSample();return null;}
    sample.lastClock={wall,elapsed};return sample.lastClock;
  }
  function freshReceipt(r,t){return Number.isSafeInteger(r.receivedAtMs)&&r.receivedAtMs>=0&&Number.isSafeInteger(r.receivedElapsedMs)&&r.receivedElapsedMs>=0&&
    r.receivedAtMs<=t.wall&&r.receivedElapsedMs<=t.elapsed&&t.wall-r.receivedAtMs<REVIEW_LIMITS.ageMs&&t.elapsed-r.receivedElapsedMs<REVIEW_LIMITS.ageMs;}
  function sampleRows(slot){
    const t=sampleClock(slot);if(!t)return false;
    if(sample.rows.some(r=>!freshReceipt(r,t))){clearSample();return false;}return true;
  }
  function scheduleSampleExpiry(slot){
    const t=sampleClock(slot);if(!t)return;
    const s=sample;cancelSampleTimer(s);if(!s.rows.length)return;
    const remaining=Math.min(...s.rows.map(r=>REVIEW_LIMITS.ageMs-Math.max(t.wall-r.receivedAtMs,t.elapsed-r.receivedElapsedMs)));
    if(!Number.isFinite(remaining)||remaining<=0){clearSample();return;}
    const token={};s.timerToken=token;
    try{s.timer=sampleSetTimer(()=>{if(sample===s&&s.timerToken===token)clearSample();},remaining);s.timer?.unref?.();}catch{clearSample();}
  }
  function sampleView(ticket){
    const slot=slotFor(ticket);if(!sampleRows(slot))return emptySample();
    return {enabled:true,revision:sample.revision,rows:sample.rows.map(r=>({text:r.text,receivedAtMs:r.receivedAtMs}))};
  }
  async function sampleBegin(ticket){
    const slot=slotFor(ticket),selected=sampleBinding();if(!selected||samplePending||sample)throw error();
    const pending={slot,selected};samplePending=pending;
    try{
      const approved=await confirmBroadcaster({broadcasterId:slot.selected.broadcasterId,readAsUserId:slot.selected.readAsUserId});
      if(samplePending!==pending||current!==slot||!sameReview(selected,sampleBinding())||approved!==true)return emptySample();
      sample={slot,scope:selected,revision:randomUUID(),rows:[],lastClock:null,timer:null,timerToken:null};return sampleView(ticket);
    }catch{throw error();}finally{if(samplePending===pending)samplePending=null;}
  }
  function sampleObserve(ticket,revision){
    if(!current||ticket!==current.ticket||typeof revision!=='string'||!/^[0-9a-f-]{36}$/.test(revision))throw error();
    if(!sampleRows(current))return {enabled:false,current:false};
    return {enabled:true,current:sample.revision===revision};
  }
  function sampleClear(ticket){const slot=slotFor(ticket);if(!sampleActive(slot))return emptySample();clearDisplay();stopPrivate();cancelSampleTimer(sample);sample.rows=[];sample.revision=randomUUID();return sampleView(ticket);}
  function sampleStop(ticket){slotFor(ticket);clearSample();return {status:'stopped'};}
  function samplePrepare(ticket,request){
    const slot=slotFor(ticket);
    if(!exact(request,['revision','indices'])||typeof request.revision!=='string'||!Array.isArray(request.indices)||request.indices.length>REVIEW_LIMITS.messages||
       Reflect.ownKeys(request.indices).length!==request.indices.length+1||!sampleRows(slot)||sample.revision!==request.revision)throw error();
    const indices=[];
    for(let i=0;i<request.indices.length;i++){const d=Object.getOwnPropertyDescriptor(request.indices,String(i)),n=d?.value;if(!d||!Object.hasOwn(d,'value')||!Number.isInteger(n)||n<1||n>sample.rows.length||indices.includes(n))throw error();indices.push(n);}
    const owned=sample,revision=sample.revision,events=indices.sort((a,b)=>a-b).map(i=>({text:sample.rows[i-1].text,receivedAtMs:sample.rows[i-1].receivedAtMs}));
    const selected={...slot.scope};
    return prepareTwitchReview({approved:true,platform:'twitch',scope:selected,ticket,events},{now,current:()=>{
      if(sample!==owned||sample.revision!==revision||!sampleRows(slot)||current!==slot)return null;
      return {active:true,platform:'twitch',scope:{...slot.scope},ticket:slot.ticket};
    }});
  }
  async function sampleHandoff(ticket,request){
    retirePrivate();if(privateHandoff||privateCleanupFailed||!privateGuard||!privateDialog||!request||isProxy(request)||!exact(request,['revision','indices']))throw error();
    const requestedRevision=Object.getOwnPropertyDescriptor(request,'revision').value,raw=Object.getOwnPropertyDescriptor(request,'indices').value;
    if(typeof requestedRevision!=='string'||!raw||isProxy(raw)||!Array.isArray(raw)||Object.getPrototypeOf(raw)!==Array.prototype||raw.length<1||raw.length>8||Reflect.ownKeys(raw).length!==raw.length+1)throw error();
    const indices=[];
    for(let i=0;i<raw.length;i++){
      const d=Object.getOwnPropertyDescriptor(raw,String(i)),n=d?.value;
      if(!d||!Object.hasOwn(d,'value')||!Number.isInteger(n)||n<1||indices.includes(n))throw error();indices.push(n);
    }
    const slot=slotFor(ticket);
    if(!sampleRows(slot)||privateHandoff||privateCleanupFailed||sample.revision!==requestedRevision||indices.some(n=>n>sample.rows.length))throw error();
    const owned=sample,revision=owned.revision,selectedScope={...owned.scope};
    let selectedRows=indices.sort((a,b)=>a-b).map(i=>{const r=owned.rows[i-1];return {text:r.text,receivedAtMs:r.receivedAtMs,receivedElapsedMs:r.receivedElapsedMs};});
    const binding=()=>{if(sample!==owned||sample.revision!==revision||current!==slot||!sampleRows(slot)||sample!==owned||!sameReview(selectedScope,sampleBinding()))return null;return {scope:selectedScope,revision};};
    const handoff=createNativePrivateTwitchHandoff({selection:()=>{const rows=selectedRows;selectedRows=null;return {...binding(),rows};},current:binding,guard:privateGuard,dialog:privateDialog,now,elapsed:sampleElapsedNow});
    privateHandoff=handoff;
    try{
      const result=await handoff.review();if(result.cleanupFailed)privateCleanupFailed=true;
      return result;
    }finally{retirePrivate();}
  }
  async function sampleHandoffDispatch(ticket,receipt){
    retirePrivate();const slot=slotFor(ticket),h=privateHandoff;
    if(!h||!sampleRows(slot)||privateHandoff!==h||typeof receipt!=='string')throw error();
    try{return await h.dispatch(receipt);}finally{retirePrivate();}
  }
  const DISPLAY_TTL=30000;
  function clearDisplay(record=display){
    if(!record||display!==record)return;
    display=null;clearTimeout(record.timer);record.owned=null;record.indices=[];record.receipt=null;record.lease=null;
  }
  function displayCurrent(record){
    if(display!==record||!record.owned||current!==record.slot)return null;
    try{
      if(!privateGuard?.canProceed('twitch')||display!==record||!sampleRows(record.slot)||display!==record||sample!==record.owned||sample.revision!==record.revision)return null;
      const rows=record.indices.map(i=>sample.rows[i-1]),clock=sample.lastClock,hr=process.hrtime.bigint();
      if(display!==record||!rows.every(r=>r&&freshReceipt(r,clock))||hr<record.lastHr||hr>=record.deadline)return null;
      const remaining=Math.min(Number((record.deadline-hr)/1000000n),...rows.map(r=>DISPLAY_TTL-Math.max(clock.wall-r.receivedAtMs,clock.elapsed-r.receivedElapsedMs)));
      if(!Number.isSafeInteger(remaining)||remaining<1)return null;
      record.lastHr=hr;return {rows,remaining};
    }catch{return null;}
  }
  async function sampleDisplayReview(ticket,request){
    // Revoke the prior local display selection before starting a new native
    // review, but never accept renderer-supplied text or receipt timestamps.
    if(!privateGuard||!privateDialog||!request||isProxy(request)||!exact(request,['revision','indices']))throw error();
    const revision=Object.getOwnPropertyDescriptor(request,'revision').value,raw=Object.getOwnPropertyDescriptor(request,'indices').value;
    if(typeof revision!=='string'||!raw||isProxy(raw)||!Array.isArray(raw)||Object.getPrototypeOf(raw)!==Array.prototype||raw.length<1||raw.length>8||Reflect.ownKeys(raw).length!==raw.length+1)throw error();
    const indices=[];for(let i=0;i<raw.length;i++){const d=Object.getOwnPropertyDescriptor(raw,String(i)),n=d?.value;if(!d||!Object.hasOwn(d,'value')||!Number.isInteger(n)||n<1||indices.includes(n))throw error();indices.push(n);}
    const slot=slotFor(ticket);
    if(!sampleRows(slot)||sample.revision!==revision||indices.some(n=>n>sample.rows.length)||!privateGuard.canProceed('twitch')||!sampleRows(slot)||sample.revision!==revision)throw error();
    if(display?.phase==='confirming')throw error();
    clearDisplay();
    const hr=process.hrtime.bigint(),record={slot,owned:sample,revision,indices:indices.sort((a,b)=>a-b),lastHr:hr,deadline:hr+BigInt(DISPLAY_TTL)*1000000n,phase:'confirming',timer:null,receipt:null,lease:null};
    display=record;
    try{
      let selected=displayCurrent(record);
      if(!selected||selected.rows.reduce((n,r)=>n+Buffer.byteLength(r.text,'utf8'),0)>2048)throw error();
      record.deadline=hr+BigInt(selected.remaining)*1000000n;
      record.timer=setTimeout(()=>clearDisplay(record),selected.remaining);record.timer.unref?.();
      const detail='Exact selected literal Twitch messages and UTC receipt times. Local physical CRT display only, never OBS or public output. No extra provider request. Visible for at most 30 seconds from original receipt; leaving or hiding clears it. Text may include self-disclosed information.\n\n'+selected.rows.map((r,i)=>String(i+1)+'. '+new Date(r.receivedAtMs).toISOString()+' — '+JSON.stringify(r.text)).join('\n');
      selected=null;
      const choice=await privateGuard.dialog('twitch',owner=>displayCurrent(record)&&owner===slot.scope.owner?privateDialog.showMessageBox(owner,{type:'question',title:'Review private physical Twitch display',message:'Approve only these exact selected messages for a private local CRT snapshot?',detail,buttons:['Cancel','Approve local display'],defaultId:0,cancelId:0,noLink:true}):null);
      const accepted=choice&&!isProxy(choice)&&Object.getOwnPropertyDescriptor(choice,'response')?.value===1?displayCurrent(record):null;
      if(!accepted){clearDisplay(record);return {status:'cancelled'};}
      record.phase='approved';record.receipt=randomUUID();
      return {status:'approved-awaiting-display',receipt:record.receipt,ttlMs:accepted.remaining};
    }catch{clearDisplay(record);return {status:'unavailable'};}
  }
  function sampleDisplayShow(ticket,receipt){
    const slot=slotFor(ticket),record=display;
    if(!record||record.slot!==slot||record.phase!=='approved'||typeof receipt!=='string'||receipt!==record.receipt)throw error();
    record.receipt=null;record.phase='active';
    const selected=displayCurrent(record);
    if(!selected){clearDisplay(record);throw error();}
    record.lease=randomUUID();
    return {status:'displayed',lease:record.lease,ttlMs:selected.remaining,rows:selected.rows.map(r=>({text:r.text,receivedAtMs:r.receivedAtMs}))};
  }
  function sampleDisplayObserve(ticket,lease){
    const record=display;
    if(!record||record.slot?.ticket!==ticket||record.phase!=='active'||typeof lease!=='string'||lease!==record.lease)return {current:false};
    if(!displayCurrent(record)){clearDisplay(record);return {current:false};}
    return {current:true};
  }
  function sampleDisplayClear(ticket,token){
    const record=display;
    if(record&&record.slot?.ticket===ticket&&typeof token==='string'&&(token===record.receipt||token===record.lease))clearDisplay(record);
    return {status:'cleared'};
  }
  function collectSample(slot,events){
    if(!sampleRows(slot))return;clearDisplay();stopPrivate();const clock=sample.lastClock;
    // Only the existing manual drain's already validated literal projection.
    sample.rows.push(...events.filter(r=>freshReceipt(r,clock)&&typeof r.text==='string'&&r.text.trim().length>0&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(r.text)).map(r=>({...r})));
    sample.rows=sample.rows.slice(-REVIEW_LIMITS.messages);
    while(sample.rows.reduce((n,r)=>n+Buffer.byteLength(r.text,'utf8'),0)>REVIEW_LIMITS.totalBytes)sample.rows.shift();
    sample.revision=randomUUID();scheduleSampleExpiry(slot);
  }
  function coexistenceBlocked(){
    if(cleanupBlocked||privateCleanupFailed)return true;
    try{
      if(current?.live&&!sameScope(current.scope,actual()))return true;
      const v=current?.coordinator?.status();
      if(current?.coordinator&&(!v||typeof v.cleanupFailed!=='boolean'))return true;
      return v?.cleanupFailed===true||v?.reason==='cleanup-failed'||v?.state==='cleanup-blocked'||!!(v&&TERMINAL.has(v.state)&&v.trackedSockets>0);
    }catch{return true;}
  }
  // The Twitch transport stop invalidates its local generation and socket tracking;
  // this reports logical stop/failure, not observed physical WebSocket closure.
  function observeCleanup(){const s=privateHandoff?.observe();return {active:!!current?.live,pending:!!s?.cleanupPending,failed:coexistenceBlocked()||s?.cleanupFailed===true};}
  // Narrow, non-reconciling local connection observation for owner-approved
  // overlay only. No chat access, provider operations, or stream-live claim.
  function observeConnection(){
    try{
      if(cleanupBlocked||privateCleanupFailed)return 'unknown';
      if(!current?.live)return 'disconnected';
      if(!sameScope(current.scope,actual()))return 'unknown';
      const v=current.coordinator?.status();
      if(!v||v.cleanupFailed!==false)return 'unknown';
      if(v.state==='receiving')return 'live';
      return TERMINAL.has(v.state)?'disconnected':'unknown';
    }catch{return 'unknown';}
  }
  function idleView(){const failed=cleanupBlocked||privateCleanupFailed;return {state:failed?'failed':'idle',ticket:null,busy:false,device:null,queuedEvents:0,gap:failed,reason:failed?'cleanup-failed':null};}
  function finish(slot,state,reason,gap=false){
    if(!slot.live)return;
    // Invalidate this slot before invoking any cancellation callbacks.
    clearCommunity();clearSample();slot.live=false;slot.state=state;slot.reason=reason;slot.gap=slot.gap||gap;
    slot.device=null;slot.busy=false;slot.starting=false;slot.sessionId=null;slot.queued=0;
    try{slot.oauth?.stop();}catch{cleanupBlocked=true;}
    try{const stopped=slot.coordinator?.stop();if(stopped?.cleanupFailed===true||slot.coordinator?.status()?.cleanupFailed===true)cleanupBlocked=true;}catch{cleanupBlocked=true;}
    if(cleanupBlocked){slot.reason='cleanup-failed';slot.gap=true;}
    slot.oauth=null;slot.coordinator=null;
  }
  function clear(){
    clearCommunity();clearSample();const old=current;current=null;if(old)finish(old,'stopped','owner-stop');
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
        slot.state=s.state;slot.queued=s.queuedEvents;if(s.state!=='receiving'){clearCommunity();clearSample();}else if(sample&&!sameReview(sample.scope,sampleBinding()))clearSample();return;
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
      slot.coordinator=liveFactory({enabled:true,organizationId:slot.scope.organizationId,...slot.selected},{onReviewInvalidated:()=>{if(current===slot)clearSample();}});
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
    status();retirePrivate();if(cleanupBlocked||privateCleanupFailed||privateHandoff||current?.live)throw error();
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
      const receiptMode=!!sample&&typeof slot.coordinator.drainEventsWithReceipt==='function';
      const receipts=receiptMode?slot.coordinator.drainEventsWithReceipt(slot.scope.organizationId):null;
      const rows=receiptMode?receipts.map(r=>r.event):slot.coordinator.drainEvents(slot.scope.organizationId);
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
      if(sample)try{
        if(!receiptMode){clearSample();}
        else{const gen=slot.coordinator.observeReviewGeneration(slot.scope.organizationId);
          const candidates=events.map((e,i)=>({...e,receivedElapsedMs:receipts[i].receivedElapsedMs,generation:receipts[i].generation})).filter(e=>e.generation===gen);
          collectSample(slot,candidates);
        }
      }catch{clearSample();}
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
    broadcastBroadcasterBegin:(...a)=>{args(a,1);return sampleBegin(a[0]);},
    broadcastBroadcasterView:(...a)=>{args(a,1);return sampleView(a[0]);},
    broadcastBroadcasterObserve:(...a)=>{args(a,2);return sampleObserve(a[0],a[1]);},
    broadcastBroadcasterDisplayReview:(...a)=>{args(a,2);return sampleDisplayReview(a[0],a[1]);},
    broadcastBroadcasterDisplayShow:(...a)=>{args(a,2);return sampleDisplayShow(a[0],a[1]);},
    broadcastBroadcasterDisplayObserve:(...a)=>{args(a,2);return sampleDisplayObserve(a[0],a[1]);},
    broadcastBroadcasterDisplayClear:(...a)=>{args(a,2);return sampleDisplayClear(a[0],a[1]);},
    broadcastBroadcasterHandoffDispatch:(...a)=>{args(a,2);return sampleHandoffDispatch(a[0],a[1]);},
    broadcastBroadcasterHandoff:(...a)=>{args(a,2);return sampleHandoff(a[0],a[1]);},
    broadcastBroadcasterPrepare:(...a)=>{args(a,2);return samplePrepare(a[0],a[1]);},
    broadcastBroadcasterClear:(...a)=>{args(a,1);return sampleClear(a[0]);},
    broadcastBroadcasterStop:(...a)=>{args(a,1);return sampleStop(a[0]);},
    broadcastBroadcasterStopIfRevision:(...a)=>{args(a,2);const slot=slotFor(a[0]);if(sampleActive(slot)&&sample.revision===a[1])clearSample();return {status:'stopped'};},
    broadcastCommunityBegin:(...a)=>{args(a,2);return beginReview(a[0],a[1]);},
    broadcastCommunityView:(...a)=>{args(a,1);return reviewView(a[0]);},
    broadcastCommunityObserve:(...a)=>{args(a,1);return reviewObserve(a[0]);},
    broadcastCommunityDecide:(...a)=>{args(a,2);return reviewAction(a[0],a[1]);},
    broadcastCommunityReset:(...a)=>{args(a,1);return reviewReset(a[0]);},
    broadcastCommunityStop:(...a)=>{args(a,1);return reviewStop(a[0]);}
  });
  return Object.freeze({actions,clear,observeCleanup,observeConnection,coexistenceBlocked,exclusiveBlocked:()=>!!current?.live||!!privateHandoff||coexistenceBlocked()});
}
module.exports={createBroadcastSession};
