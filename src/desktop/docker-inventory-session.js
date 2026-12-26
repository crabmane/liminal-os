'use strict';
// Main-process only, explicit native consent then separate renderer dispatch.
const {randomUUID}=require('node:crypto');
const {prepareDockerInventory,SOCKET,PATH,STATES,LIMIT}=require('../core/docker-inventory');
const elapsed=process.hrtime.bigint.bind(process.hrtime);
const fail=()=>Error('Local Docker measurement unavailable or stopped.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const scopeOk=s=>exact(s,['organizationId','worldId','instance','owner'])&&typeof s.organizationId==='string'&&typeof s.worldId==='string'&&s.instance&&s.owner;
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
function createDockerNativeConsent({guard,dialog}){
  return async review=>{
    const selected=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'warning',title:'Review a local Docker inventory?',
      message:'Allow one counts-only read of the trusted local Docker Engine?',
      detail:'Organization: '+review.organizationId+'\nWorld: '+review.worldId+'\nDocker control socket access is privileged. Fixed Linux socket: '+SOCKET+'. Fixed request: GET '+PATH+'. '+(LIMIT.timeoutMs/1000)+'-second cap. This request only lists container states and returns aggregate counts, never names, container paths, images or commands. No changes, discovery, install, remote access or retry. Approving only creates a short receipt. A separate action in the still-open Server Room sends one GET; Cancel or Stop All clears the review. Do not approve unless you already trust this local daemon.',
      buttons:['Cancel','Approve one local read'],defaultId:0,cancelId:0,noLink:true}));
    return selected?.response===1;
  };
}
function createDockerInventorySession({scope,canProceed,confirm,prepare=prepareDockerInventory,platform=process.platform,now=()=>new Date().toISOString()}={}){
  if([scope,canProceed,confirm,prepare,now].some(f=>typeof f!=='function'))throw fail();
  let slot=null;
  function actual(){try{const s=scope();return scopeOk(s)?{...s}:null;}catch{return null;}}
  function allowed(){try{return canProceed()===true;}catch{return false;}}
  function valid(item){return slot===item&&!item.cancelled&&same(item.scope,actual())&&allowed();}
  function stop(item){
    if(!item)return;
    item.cancelled=true;item.abort.abort();
    // Keep an in-flight review/read leased until the promise settles.
    if(slot===item&&item.phase==='ready')slot=null;
  }
  function clear(){stop(slot);}
  async function review(input){
    if(platform!=='linux'||!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
    // A fresh explicit review can discard an unused receipt left behind by
    // a detached renderer whose cancellation message was lost. This never
    // dispatches either review, and a pending dialog/read retains its lease.
    if(slot?.phase==='ready')stop(slot);
    if(slot)throw fail();
    const selected=actual();if(!selected||!allowed())throw fail();
    const item={ticket:input.ticket,scope:selected,phase:'review',cancelled:false,abort:new AbortController()};
    slot=item;
    try{
      if(!valid(item))throw fail();
      item.prepared=prepare({scope:selected},{currentScope:()=>valid(item)?actual():null});
      // The core only prepares an inert review, no socket preflight.
      if(!valid(item)||await confirm(item.prepared.review)!==true||!valid(item))return {status:'cancelled',ticket:item.ticket};
      item.receipt=randomUUID();item.expires=elapsed()+30000000000n;item.phase='ready';
      return {status:'approved-awaiting-dispatch',ticket:item.ticket,receipt:item.receipt};
    }catch{return {status:'unavailable',ticket:item.ticket};}
    finally{if(slot===item&&item.phase!=='ready')slot=null;}
  }
  async function dispatch(input){
    if(!exact(input,['ticket','receipt'])||!uuid(input.ticket)||!uuid(input.receipt))throw fail();
    const item=slot;
    if(!item||item.phase!=='ready'||item.ticket!==input.ticket||item.receipt!==input.receipt)throw fail();
    item.phase='reading';item.receipt=null;
    try{
      if(!valid(item)||elapsed()>=item.expires)throw fail();
      const r=await item.prepared.run({approved:true,approvedLocalDocker:true,fingerprint:item.prepared.fingerprint},{signal:item.abort.signal});
      if(!valid(item)||!exact(r,['version','total','states'])||r.version!=='liminal-docker-inventory/1'||!Number.isSafeInteger(r.total)||r.total<0||r.total>LIMIT.rows||
         !exact(r.states,STATES)||!STATES.every(k=>Number.isSafeInteger(r.states[k])&&r.states[k]>=0&&r.states[k]<=LIMIT.rows)||STATES.reduce((n,k)=>n+r.states[k],0)!==r.total)throw fail();
      const measuredAt=now();
      if(typeof measuredAt!=='string'||!Number.isFinite(Date.parse(measuredAt))||new Date(measuredAt).toISOString()!==measuredAt||!valid(item))throw fail();
      return {status:'measured',ticket:item.ticket,measuredAt,total:r.total,states:Object.fromEntries(STATES.map(k=>[k,r.states[k]]))};
    }catch{return {status:'unavailable',ticket:item.ticket};}
    finally{if(slot===item)slot=null;}
  }
  function cancel(input){
    if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
    const item=slot;
    if(!item||item.ticket!==input.ticket)return {status:'not-active',ticket:input.ticket};
    stop(item);return {status:'cancel-requested',ticket:item.ticket};
  }
  return Object.freeze({clear,actions:Object.freeze({dockerInventoryReview:review,dockerInventoryDispatch:dispatch,dockerInventoryCancel:cancel})});
}
module.exports={createDockerInventorySession,createDockerNativeConsent};
