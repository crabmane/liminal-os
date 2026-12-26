'use strict';
// Trusted main-process data boundary ONLY. Never wire ingest/enable to
// renderer, chat, a model, plugins or an arbitrary callback.
const {randomBytes,randomUUID,createHmac}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {PROPOSAL_SCHEMA,PLATFORMS,LIMITS:GATE,validateEvent,createChatGate}=require('./curtain-chat-gate');
const LIMITS=Object.freeze({pending:3,proposalMs:30000,lightsMs:8000,mistMs:10000,gestureMs:4000,processSessions:128,sessionMs:15*60*1000});
const EFFECT_MS=Object.freeze({'lights-accent':LIMITS.lightsMs,'weather-mist':LIMITS.mistMs,'dance-gesture':LIMITS.gestureMs});
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const scopeFields=['organizationId','worldId','instance','owner','platform','channelId','sessionId'];
const validScope=s=>exact(s,scopeFields)&&id(s.organizationId)&&id(s.worldId)&&ref(s.instance)&&ref(s.owner)&&PLATFORMS.includes(s.platform)&&id(s.channelId)&&id(s.sessionId);
const same=(a,b)=>validScope(a)&&validScope(b)&&scopeFields.every(k=>a[k]===b[k]);
const timestamp=x=>Number.isSafeInteger(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER-LIMITS.sessionMs;
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const fail=()=>Error('Local cosmetic review unavailable or scope changed.');
const deny=reason=>({status:'ignored',reason});
// One active controller process-wide, no replacement without a clear. Store
// only keyed fingerprints of used provider sessions, never raw scope IDs.
// A finite process cap fails closed (restart with a fresh provider session).
// Restart itself is not replay protection: a fresh authorized adapter session
// must also be supplied by a trusted future integration.
const processKey=randomBytes(32),usedSessions=new Set();
let activeController=null;
function digest(key,kind,value){return createHmac('sha256',key).update(kind+'\0').update(value).digest('hex');}
const monotonic=x=>Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER-LIMITS.sessionMs;
const expired=(row,at)=>at.wall>=row.expiresAtMs||at.elapsed>=row.expiresElapsed;
const deadlines=(at,ms,session=null)=>({expiresAtMs:Math.min(at.wall+ms,session?.expiresAtMs??Infinity),expiresElapsed:Math.min(at.elapsed+ms,session?.expiresElapsed??Infinity)});
function createCommunityReview({scope,now=Date.now,elapsedNow=()=>performance.now()}={}){
  if(typeof scope!=='function'||typeof now!=='function'||typeof elapsedNow!=='function')throw fail();
  const ownerMarker={};let lane=null,lastWall=-1,lastElapsed=-1;
  function actual(){try{const s=scope();return validScope(s)?{...s}:null;}catch{return null;}}
  function clear(){
    if(lane){lane.gate.stop();lane.key.fill(0);lane.pending.clear();lane.effect=null;lane=null;}
    if(activeController===ownerMarker)activeController=null;
  }
  function clock(){
    let wall,elapsed;try{wall=now();elapsed=elapsedNow();}catch{clear();throw fail();}
    if(!timestamp(wall)||!monotonic(elapsed)||wall<lastWall||elapsed<lastElapsed){clear();throw fail();}
    lastWall=wall;lastElapsed=elapsed;return {wall,elapsed};
  }
  function current(){
    if(!lane)return null;
    if(!same(lane.scope,actual())){clear();return null;}
    let at;try{at=clock();}catch{return null;}
    if(expired(lane,at)){clear();return null;}
    // Gate cooldown/replay uses only monotonic elapsed, so jumping the wall
    // forward cannot age entries out early. Receipt freshness conservatively
    // uses both wall and a wall projection advanced by monotonic elapsed.
    lane.gateAt=GATE.freshnessMs+Math.floor(at.elapsed-lane.enabledElapsed);
    const projected=lane.anchorWall+Math.floor(at.elapsed-lane.anchorElapsed);
    if(at.wall>projected){lane.anchorWall=at.wall;lane.anchorElapsed=at.elapsed;}
    const freshnessAt=Math.max(at.wall,projected);
    for(const [id,row] of lane.pending)if(expired(row,at))lane.pending.delete(id);
    if(lane.effect&&expired(lane.effect,at))lane.effect=null;
    return {slot:lane,at,freshnessAt};
  }
  function authorize(expected){
    const active=current();
    if(!active||!same(expected,active.slot.scope))throw fail();
    return active;
  }
  function enable(request){
    if(!exact(request,['approved','scope','allow'])||request.approved!==true||!validScope(request.scope)||!same(request.scope,actual())||lane||activeController!==null)throw fail();
    const at=clock(),s={...request.scope};
    const tag=digest(processKey,'session',JSON.stringify([s.platform,s.channelId,s.sessionId]));
    if(usedSessions.has(tag)||usedSessions.size>=LIMITS.processSessions)throw fail();
    // Existing gate performs strict array/descriptor/allowlist validation and
    // copies the config. It is fed the same trusted clock sampled once per
    // operation so the receipt and gate do not race on an injected clock.
    let gate;try{gate=createChatGate({enabled:true,scope:{platform:s.platform,channelId:s.channelId,sessionId:s.sessionId},allow:request.allow},()=>lane?.gateAt??GATE.freshnessMs);}catch{throw fail();}
    const key=randomBytes(32);
    usedSessions.add(tag);activeController=ownerMarker;
    lane={scope:s,gate,key,enabledAtMs:at.wall,enabledElapsed:at.elapsed,anchorWall:at.wall,anchorElapsed:at.elapsed,gateAt:GATE.freshnessMs,...deadlines(at,LIMITS.sessionMs),pending:new Map(),effect:null};
    return {enabled:true};
  }
  function ingest(raw){
    const active=current();if(!active)return deny('disabled-or-stale');
    const {slot,at,freshnessAt}=active;let event;
    try{event=validateEvent(raw);}catch{return deny('invalid-event');}
    if(!event)return deny('invalid-event');
    if(event.platform!==slot.scope.platform||event.channelId!==slot.scope.channelId||event.sessionId!==slot.scope.sessionId)return deny('foreign-scope');
    // Strictly post-enable receipt; no already buffered/event-at-boundary
    // rows enter the review session.
    if(event.receivedAtMs<=slot.enabledAtMs)return deny('before-enable');
    const age=freshnessAt-event.receivedAtMs;
    if(event.receivedAtMs>at.wall||age>=GATE.freshnessMs)return deny('stale-or-future');
    // HMAC pseudonyms preserve per-message replay and per-author cooldown
    // without retaining raw viewer identifiers. Text remains transient;
    // existing exact command gate stores neither ordinary nor command text.
    const result=slot.gate.review({...event,receivedAtMs:slot.gateAt-age,messageId:digest(slot.key,'message',event.messageId),authorId:digest(slot.key,'author',event.authorId)});
    if(result.status!=='proposed')return result;
    const p=result.proposal;
    if(!exact(p,['schema','kind','effect'])||p.schema!==PROPOSAL_SCHEMA||p.kind!=='cosmetic-only'||!Object.hasOwn(EFFECT_MS,p.effect))return deny('invalid-proposal');
    // Gate has already consumed replay/rate evidence even if queue is full.
    if(slot.pending.size>=LIMITS.pending)return deny('queue-capacity');
    const proposalId=randomUUID();
    if(slot.pending.has(proposalId)){clear();return deny('id-unavailable');}
    slot.pending.set(proposalId,{id:proposalId,effect:p.effect,...deadlines(at,LIMITS.proposalMs,slot),viewed:false});
    // Trusted adapter learns acceptance only, no owner review ID or text.
    return {status:'queued'};
  }
  const disabled=()=>({enabled:false,proposals:[],cosmetic:null});
  function view(expected){
    const active=current();
    if(!active)return disabled();
    if(!same(expected,active.slot.scope))throw fail();
    const {slot}=active;
    const proposals=[];
    for(const row of slot.pending.values()){row.viewed=true;proposals.push({id:row.id,effect:row.effect,expiresAtMs:row.expiresAtMs});}
    return {enabled:true,proposals,cosmetic:slot.effect?{effect:slot.effect.effect,expiresAtMs:slot.effect.expiresAtMs}:null};
  }
  // Non-review observation for a short-lived local visual lease. It never
  // marks proposals viewed or discloses their IDs.
  function observeCosmetic(expected){
    const active=current();if(!active)return {enabled:false,cosmetic:null};
    if(!same(expected,active.slot.scope))throw fail();
    const c=active.slot.effect;
    return {enabled:true,cosmetic:c?{effect:c.effect,expiresAtMs:c.expiresAtMs}:null};
  }
  function decide(expected,request){
    const {slot,at}=authorize(expected);
    if(!exact(request,['id','decision'])||!uuid(request.id)||!['approve','reject'].includes(request.decision))throw fail();
    const row=slot.pending.get(request.id);
    if(!row||!row.viewed)throw fail();
    slot.pending.delete(row.id);
    if(request.decision==='reject')return {status:'rejected'};
    // One bounded cosmetic state; explicit new approval replaces it.
    slot.effect={effect:row.effect,...deadlines(at,EFFECT_MS[row.effect],slot)};
    return {status:'cosmetic-state-set'};
  }
  function reset(expected){const {slot}=authorize(expected);slot.effect=null;return {status:'cosmetic-state-reset'};}
  function stop(expected){authorize(expected);clear();return {status:'stopped'};}
  // Renderer must never be handed this object; future main-side integration
  // exposes only scoped view/decide/reset/stop with separately native consent.
  return Object.freeze({enable,ingest,view,observeCosmetic,decide,reset,stop,clear});
}
module.exports={createCommunityReview,LIMITS};
