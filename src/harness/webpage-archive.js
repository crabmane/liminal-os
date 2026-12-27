'use strict';
const {randomUUID}=require('node:crypto');
const memory=require('./webpage-memory');
const {roster,projectFor}=require('./project-export');
const LEASE=60000000000n;
const fail=()=>Error('Webpage snapshot unavailable or changed. Review the exact current project and pasted text again.');
const projectIdentity=p=>JSON.stringify([p.id,p.name,p.folder,p.createdAt]);
const same=(a,b)=>!!a&&!!b&&a.h===b.h&&a.h.db.isOpen&&a.worldId===b.worldId&&a.scope===b.scope&&a.identity&&a.identity===b.identity&&a.epoch===b.epoch;
function createWebpageArchive({current,confirm,otherOpen=()=>false}){
 let slot=null,generation=0,pending=false;
 function clear(){generation++;slot=null;}
 const scope=(worldId,token)=>{const c=current();if(!c?.h.db.isOpen||!c.identity||typeof worldId!=='string'||c.worldId!==worldId||token!==undefined&&c.scope!==token)throw fail();return c;};
 const project=(h,id)=>projectIdentity(projectFor(h,id));
 function list(worldId){
  if(pending||otherOpen())throw fail();clear();const g=generation,c=scope(worldId),result=roster(c.h);
  if(g!==generation||!same(c,current()))throw fail();
  return {worldId,scope:c.scope,...result};
 }
 function preview(worldId,token,input){
  if(pending||otherOpen()||typeof token!=='string')throw fail();clear();
  const g=generation,c=scope(worldId,token),draft=memory.prepare(input),identity=project(c.h,draft.projectId);
  if(g!==generation||!same(c,current())||project(c.h,draft.projectId)!==identity)throw fail();
  const started=process.hrtime.bigint(),ticket=randomUUID();
  slot={c,g,draft,identity,started,deadline:started+LEASE,ticket,phase:'previewed'};
  const {projectId,title,url,body,bytes,bodySha256}=draft;
  return {worldId,scope:token,ticket,projectId,title,url,body,bytes,bodySha256};
 }
 function cancel(worldId,token,ticket){
  const s=slot;if(!s||s.c.worldId!==worldId||s.c.scope!==token||s.ticket!==ticket)return false;
  clear();return true;
 }
 async function save(worldId,token,ticket){
  const s=slot;
  if(pending||otherOpen()||!s||s.phase!=='previewed'||s.ticket!==ticket||s.c.worldId!==worldId||s.c.scope!==token||typeof confirm!=='function')throw fail();
  s.phase='saving';pending=true;const {draft}=s,h=s.c.h;
  const check=()=>{
   const time=process.hrtime.bigint();
   if(slot!==s||generation!==s.g||s.phase!=='saving'||time<s.started||time>=s.deadline||!same(s.c,current())||project(h,draft.projectId)!==s.identity||slot!==s||generation!==s.g||process.hrtime.bigint()>=s.deadline)throw fail();
  };
  try{
   check();const p=projectFor(h,draft.projectId);
   const allowed=await confirm({projectName:p.name,projectId:draft.projectId,title:draft.title,url:draft.url,bytes:draft.bytes,bodySha256:draft.bodySha256});
   if(allowed!==true)return null;
   check();return h.events.transaction(()=>{
    check();
    const saved=h.memory.create({scope:'project',ownerId:draft.projectId,title:draft.title,body:draft.body,source:'document',sourceRef:draft.sourceRef},{ownerWebpageApproved:true});
    if(saved.scope!=='project'||saved.ownerId!==draft.projectId||saved.version!==1||saved.title!==draft.title||saved.body!==draft.body||saved.source!=='document'||saved.sourceRef!==draft.sourceRef||saved.agentId!==null||saved.taskId!==null)throw fail();
    check();return {worldId,scope:token,projectId:draft.projectId,ticket,memoryId:saved.id,version:saved.version,status:'saved',bytes:draft.bytes,bodySha256:draft.bodySha256};
   });
  }catch{throw fail();}finally{pending=false;if(slot===s)clear();}
 }
 return Object.freeze({list,preview,cancel,save,clear,isPending:()=>pending});
}
module.exports={createWebpageArchive};
