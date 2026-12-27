'use strict';
// One owner inventory lease per desktop hub. No generic path input, model or
// file-writing authority. Exact scoped row selection, consumed before reading.
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {captureWorkspaceInventory,PREVIEW_TTL}=require('./workspace-inventory');
const workspaceMemory=require('./workspace-memory');
const fail=()=>Error('Selected text preview unavailable. Read a fresh inventory.');
const uuid=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
function selection(x){
 if(!x||typeof x!=='object'||isProxy(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==2)throw fail();
 const read=k=>{const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!Object.hasOwn(d,'value'))throw fail();return d.value;};
 const ticket=read('ticket'),index=read('index');if(!uuid(ticket)||!Number.isInteger(index)||index<0||index>=200)throw fail();return {ticket,index};
}
function createWorkspacePreview({current}){
 if(typeof current!=='function')throw fail();
 let slot=null,generation=0;
 function clear(){generation++;const old=slot;slot=null;if(old){clearTimeout(old.timer);old.lease.close();old.draft=null;old.reviewReceipt=null;}}
 function exact(c,worldId,scope){return c?.h?.db.isOpen&&c.worldId===worldId&&c.scope===scope;}
 function same(a,b){return exact(b,a.worldId,a.scope)&&a.h===b.h;}
 function inventory(worldId,scope,projectId){
  const before=generation,c=current();
  if(!exact(c,worldId,scope)||before!==generation)throw fail();
  clear();const epoch=generation;
  const snapshot={h:c.h,worldId:c.worldId,scope:c.scope};
  const result=captureWorkspaceInventory(snapshot.h,projectId);
  try{
   if(epoch!==generation||!same(snapshot,current())||epoch!==generation)throw fail();
   if(!result.lease)return {worldId,scope,...result.view,previewTicket:null,previewable:[]};
   const s={snapshot,projectId,lease:result.lease,ticket:randomUUID(),deadline:process.hrtime.bigint()+BigInt(PREVIEW_TTL)*1000000n,phase:'ready',timer:null};
   slot=s;s.timer=setTimeout(()=>{if(slot===s)clear();},PREVIEW_TTL);s.timer.unref?.();
   return {worldId,scope,...result.view,previewTicket:s.ticket,previewable:[...s.lease.indices]};
  }catch(e){result.lease?.close();throw fail();}
 }
 function preview(worldId,scope,input){
  const {ticket,index}=selection(input),s=slot;
  if(!s||s.ticket!==ticket||s.phase!=='ready'||s.snapshot.worldId!==worldId||s.snapshot.scope!==scope)throw fail();
  const epoch=generation;s.phase='consuming';
  const valid=()=>slot===s&&generation===epoch&&process.hrtime.bigint()<s.deadline&&same(s.snapshot,current())&&slot===s&&generation===epoch&&process.hrtime.bigint()<s.deadline;
  let keep=false;
  try{
   if(!valid())throw fail();
   const result=s.lease.read(index,valid,{retainSelected:true});
   if(!valid()||result.projectId!==s.projectId)throw fail();
   const draft=workspaceMemory.prepare(result);
   if(!draft)return {worldId,scope,ticket,...result,saveTicket:null};
   s.draft=draft;s.saveTicket=randomUUID();s.phase='previewed';
   clearTimeout(s.timer);s.deadline=process.hrtime.bigint()+BigInt(PREVIEW_TTL)*1000000n;
   s.timer=setTimeout(()=>{if(slot===s)clear();},PREVIEW_TTL);s.timer.unref?.();keep=true;
   return {worldId,scope,ticket,...result,saveTicket:s.saveTicket};
  }catch{throw fail();}finally{if(!keep){if(slot===s)clear();else s.lease.close();}}
 }
 function validSave(s,worldId,scope,ticket,phase){
  if(!s||slot!==s||s.phase!==phase||s.saveTicket!==ticket||s.snapshot.worldId!==worldId||s.snapshot.scope!==scope||!s.draft)return false;
  const epoch=generation;
  try{return process.hrtime.bigint()<s.deadline&&same(s.snapshot,current())&&slot===s&&generation===epoch&&s.phase===phase&&process.hrtime.bigint()<s.deadline;}catch{return false;}
 }
 function reviewSave(worldId,scope,ticket){
  const s=slot;
  if(!validSave(s,worldId,scope,ticket,'previewed'))throw fail();
  s.phase='reviewed';s.reviewReceipt=randomUUID();
  const {path,bytes,title,body,sourceSha256,bodySha256,projectId}=s.draft;
  return {worldId,scope,saveTicket:ticket,receipt:s.reviewReceipt,projectId,path,bytes,title,body,sourceSha256,bodySha256,normalized:true};
 }
 function save(worldId,scope,input){
  if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==2)throw fail();
  const read=k=>{const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value'))throw fail();return d.value;};
  const ticket=read('saveTicket'),receipt=read('receipt'),s=slot;
  if(!uuid(ticket)||!uuid(receipt)||s?.reviewReceipt!==receipt||!validSave(s,worldId,scope,ticket,'reviewed'))throw fail();
  s.reviewReceipt=null;s.phase='saving';
  const draft=s.draft,h=s.snapshot.h,check=()=>validSave(s,worldId,scope,ticket,'saving');
  try{
   return h.events.transaction(()=>{
    if(!check())throw fail();
    const fresh=workspaceMemory.prepare(s.lease.reread(check));
    if(!fresh||JSON.stringify(fresh)!==JSON.stringify(draft)||!check())throw fail();
    const memory=h.memory.create({scope:'project',ownerId:draft.projectId,title:draft.title,body:draft.body,source:'document',sourceRef:draft.sourceRef},{ownerWorkspaceApproved:true});
    if(memory.body!==draft.body||memory.sourceRef!==draft.sourceRef||!check())throw fail();
    s.lease.verifyCommit(check);
    if(!check())throw fail();
    return {worldId,scope,projectId:draft.projectId,saveTicket:ticket,status:'saved',memoryId:memory.id,version:memory.version,sourceSha256:draft.sourceSha256,bodySha256:draft.bodySha256};
   });
  }catch{throw fail();}finally{if(slot===s)clear();else s.lease.close();}
 }
 function cancel(worldId,scope,ticket){
  if(typeof ticket!=='string'||(slot?.ticket!==ticket&&slot?.saveTicket!==ticket)||slot.snapshot.worldId!==worldId||slot.snapshot.scope!==scope)return false;
  clear();return true;
 }
 return Object.freeze({inventory,preview,reviewSave,save,cancel,clear});
}
module.exports={createWorkspacePreview};
