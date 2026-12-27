'use strict';
// Native consent then separate ephemeral dispatch; renderer chooses no host,
// network data, credentials, provider, command or Home Assistant service.
const {randomUUID}=require('node:crypto'),{types:{isProxy}}=require('node:util');
const {prepareHomeAssistantReachability,observeHomeAssistantReachability,HOST,PORT,PATH,LIMIT}=require('../core/home-assistant-reachability');
const elapsed=process.hrtime.bigint.bind(process.hrtime);
const fail=()=>Error('Local Home Assistant reachability check unavailable or stopped.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&!isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=s=>exact(s,['organizationId','worldId','instance','owner'])&&id(s.organizationId)&&id(s.worldId)&&ref(s.instance)&&ref(s.owner);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&['organizationId','worldId','instance','owner'].every(k=>a[k]===b[k]);
const projection=r=>exact(r,['version','status','httpStatus','authenticated','identityVerified'])&&r.version==='liminal-home-assistant-reachability/1'&&
  r.authenticated===false&&r.identityVerified===false&&((r.status==='http-authentication-required'&&r.httpStatus===401)||(r.status==='documented-api-signature'&&r.httpStatus===200));
function createHomeAssistantNativeConsent({guard,dialog}){
  return async review=>{
    const selected=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'warning',title:'Review one local Home Assistant reachability check?',
      message:'Allow one unauthenticated HTTP GET to the fixed local address?',
      detail:'Organization: '+review.organizationId+'\nWorld: '+review.worldId+'\nFixed request: GET http://'+HOST+':'+PORT+PATH+'. Up to '+(LIMIT.timeoutMs/1000)+' seconds. No credentials or device data. A 401 can be logged as a failed login and contribute to an IP ban; do not poll or repeat denied checks. Only approve if you expect and already trust this local service. Supervisor/Home Assistant OS default port 80, other ports, TLS and remote endpoints are not supported. A service can imitate or relay the response: this does not verify identity, authentication or device access. Approval makes a short one-use receipt. Choose Check approved local Home Assistant address separately in the still-open Server Room. Cancel or Stop All invalidates it. No retry, login, service control or saved permission.',
      buttons:['Cancel','Approve one unauthenticated check'],defaultId:0,cancelId:0,noLink:true}));
    return selected?.response===1;
  };
}
function createHomeAssistantSession({scope,canProceed,confirm,prepare=prepareHomeAssistantReachability,observe=observeHomeAssistantReachability,now=()=>new Date().toISOString()}={}){
  if([scope,canProceed,confirm,prepare,observe,now].some(f=>typeof f!=='function'))throw fail();
  let slot=null;
  function actual(){try{const s=scope();return scopeOk(s)?{...s}:null;}catch{return null;}}
  function allowed(){try{return canProceed()===true;}catch{return false;}}
  function active(item){const now=elapsed();if(now<item.last)return false;item.last=now;return slot===item&&!item.cancelled&&!item.abort.signal.aborted&&now<item.expires;}
  function current(item){
    if(!active(item)||!allowed()||!active(item))return null;
    const s=actual();
    return same(item.scope,s)&&active(item)?s:null;
  }
  const valid=item=>current(item)!==null;
  function busy(){try{const s=observe();return !s||!['active','pending','failed'].every(k=>s[k]===false);}catch{return true;}}
  function stop(item){if(!item)return;item.cancelled=true;item.abort.abort();if(slot===item&&item.phase==='ready')slot=null;}
  function clear(){stop(slot);}
  function observeCleanup(){const network=observe(),reading=slot?.phase==='reading';return {active:reading||network.active,pending:reading||network.pending,failed:network.failed};}
  async function review(input){
    if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
    if(slot?.phase==='ready')stop(slot);
    if(slot||busy()||!allowed())throw fail();
    const selected=actual();if(!selected||slot||busy())throw fail();
    const start=elapsed(),item={ticket:input.ticket,scope:selected,phase:'review',cancelled:false,abort:new AbortController(),last:start,expires:start+30000000000n};
    slot=item;
    try{
      if(!valid(item))throw fail();
      item.prepared=prepare({scope:selected},{currentScope:()=>current(item)});
      if(!valid(item)||await confirm(item.prepared.review)!==true||!valid(item))return {status:'cancelled',ticket:item.ticket};
      const receiptDeadline=elapsed()+15000000000n;
      if(receiptDeadline<item.expires)item.expires=receiptDeadline;
      if(!valid(item))return {status:'cancelled',ticket:item.ticket};
      item.receipt=randomUUID();if(!valid(item))return {status:'cancelled',ticket:item.ticket};item.phase='ready';
      return {status:'approved-awaiting-dispatch',ticket:item.ticket,receipt:item.receipt};
    }catch{return {status:'unavailable',ticket:item.ticket};}
    finally{if(slot===item&&item.phase!=='ready')slot=null;}
  }
  async function dispatch(input){
    if(!exact(input,['ticket','receipt'])||!uuid(input.ticket)||!uuid(input.receipt))throw fail();
    const item=slot;
    if(!item||item.phase!=='ready'||item.ticket!==input.ticket||item.receipt!==input.receipt)throw fail();
    item.phase='reading';item.receipt=null;
    let timer;
    try{
      if(!valid(item)||busy()||!valid(item))throw fail();
      timer=setTimeout(()=>stop(item),Math.max(0,Math.ceil(Number(item.expires-elapsed())/1000000)));
      if(!valid(item))throw fail();
      const r=await item.prepared.run({approved:true,approvedLocalHomeAssistant:true,fingerprint:item.prepared.fingerprint},{signal:item.abort.signal});
      if(!valid(item)||!projection(r))throw fail();
      const measuredAt=now();
      if(typeof measuredAt!=='string'||!Number.isFinite(Date.parse(measuredAt))||new Date(measuredAt).toISOString()!==measuredAt||!valid(item))throw fail();
      return {status:'observed',ticket:item.ticket,measuredAt,httpStatus:r.httpStatus,observation:r.status,authenticated:false,identityVerified:false};
    }catch{return {status:'unavailable',ticket:item.ticket};}
    finally{clearTimeout(timer);if(slot===item)slot=null;}
  }
  function cancel(input){
    if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
    const item=slot;if(!item||item.ticket!==input.ticket)return {status:'not-active',ticket:input.ticket};
    stop(item);return {status:'cancel-requested',ticket:item.ticket};
  }
  return Object.freeze({clear,observeCleanup,actions:Object.freeze({homeAssistantReview:review,homeAssistantDispatch:dispatch,homeAssistantCancel:cancel})});
}
module.exports={createHomeAssistantSession,createHomeAssistantNativeConsent};
