'use strict';
// Native review lease and separate mounted Station dispatch. Never accept a
// renderer path, executable, org selector, tool name, query or credentials.
const {randomUUID}=require('node:crypto'),{types}=require('node:util'),path=require('node:path');
const {prepareResourceUsageClient,projectResourceUsage}=require('../core/mcp-resource-client');
const elapsed=process.hrtime.bigint.bind(process.hrtime);
const fail=()=>Error('Local resource MCP connection unavailable or stopped.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&!types.isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)&&x.length===36;
const keys=['base','organizationId','worldId','instance','owner'];
const scopeOk=s=>exact(s,keys)&&typeof s.base==='string'&&path.isAbsolute(s.base)&&typeof s.organizationId==='string'&&(s.organizationId==='legacy'||uuid(s.organizationId))&&typeof s.worldId==='string'&&s.worldId.length>0&&s.worldId.length<=128&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s.worldId)&&!!s.instance&&!!s.owner;
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&keys.every(k=>a[k]===b[k]);
function createResourceMcpNativeConsent({guard,dialog}){
 return async review=>{
  const selected=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'question',title:'Review local resource MCP connection?',
   message:'Approve one read-only resource usage connection test?',
   detail:'Selected organization: '+review.organizationId+'\nRead scope: original/default world only. Current active world: '+review.worldId+' (this may be a different child world).\nFixed bundled script: scripts/mcp-receipts.js --organization-resource-usage; sole tool: organization_resource_usage with empty arguments. Local stdio only. No model, provider, employee names, private records, billing or credentials. The child reads counts only, then closes; no network, write, retry or persistent permission. Native approval creates a short one-use receipt. Choose Test approved scoped local resource MCP connection separately in the still-open Server Room to start the child. Cancel or Stop All invalidates it.',
   buttons:['Cancel','Approve one local connection test'],defaultId:0,cancelId:0,noLink:true}));
  return selected?.response===1;
 };
}
function createResourceMcpSession({scope,canProceed,confirm,prepare=prepareResourceUsageClient,now=()=>new Date().toISOString()}={}){
 if([scope,canProceed,confirm,prepare,now].some(f=>typeof f!=='function'))throw fail();
 let slot=null;
 function actual(){try{const s=scope();return scopeOk(s)?{...s}:null;}catch{return null;}}
 function allowed(){try{return canProceed()===true;}catch{return false;}}
 function active(item){return slot===item&&!item.cancelled&&!item.abort.signal.aborted&&elapsed()<item.expires;}
 // Check permission before sampling native authority, with the same reentrant
 // cancellation/expiry/ownership rules as the underlying one-shot client.
 function valid(item){return active(item)&&allowed()&&active(item)&&same(item.scope,actual())&&active(item);}
 function stop(item){
  if(!item)return;
  item.cancelled=true;item.abort.abort();
  if(slot===item&&item.phase==='ready')slot=null;
 }
 function clear(){stop(slot);}
 function observeCleanup(){return {active:slot?.phase==='reading',pending:slot?.phase==='reading',failed:false};}
 async function review(input){
  if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
  if(slot?.phase==='ready')stop(slot);
  if(slot||!allowed())throw fail();
  const selected=actual();if(!selected||slot)throw fail();
  const item={ticket:input.ticket,scope:selected,phase:'review',cancelled:false,abort:new AbortController(),expires:elapsed()+30000000000n};
  slot=item;
  try{
   if(!valid(item))throw fail();
   // Capture the original identity before native consent, then keep this
   // exact inert preparation. No process or ledger read starts here.
   item.prepared=prepare({scope:()=>active(item)?actual():null,canProceed:()=>valid(item)});
   if(!valid(item)||await confirm(item.prepared.review)!==true||!valid(item))return {status:'cancelled',ticket:item.ticket};
   item.receipt=randomUUID();item.phase='ready';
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
   if(!valid(item))throw fail();
   const value=await item.prepared.run({approved:true,approvedLocalResourceMcp:true,fingerprint:item.prepared.fingerprint},{signal:item.abort.signal});
   const snapshot=projectResourceUsage(value);
   if(!valid(item))throw fail();
   const measuredAt=now();
   if(typeof measuredAt!=='string'||!Number.isFinite(Date.parse(measuredAt))||new Date(measuredAt).toISOString()!==measuredAt||!valid(item))throw fail();
   return {status:'measured-closed',ticket:item.ticket,measuredAt,snapshot};
  }catch{return {status:'unavailable',ticket:item.ticket};}
  finally{if(slot===item)slot=null;}
 }
 function cancel(input){
  if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();
  const item=slot;if(!item||item.ticket!==input.ticket)return {status:'not-active',ticket:input.ticket};
  stop(item);return {status:'cancel-requested',ticket:item.ticket};
 }
 return Object.freeze({clear,observeCleanup,actions:Object.freeze({resourceMcpReview:review,resourceMcpDispatch:dispatch,resourceMcpCancel:cancel})});
}
module.exports={createResourceMcpSession,createResourceMcpNativeConsent};
