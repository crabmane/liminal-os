'use strict';
// Owner-visible retained citation comparison. This module deliberately reads
// one selected project revision only; no linked task, current file, network,
// agent recall, provider, or writes. Citation hashes identify stored text.
const {createHash,randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {redact}=require('./tools');
const workspace=require('./workspace-memory');
const webpage=require('./webpage-memory');
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const FORMAT='liminal-memory-citation/1',CHECK_FORMAT='liminal-memory-citation-check/1';
const id=v=>typeof v==='string'&&v.length===36&&ID.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1;
const unavailable=()=>({format:CHECK_FORMAT,status:'unavailable',workspaceEvidence:null});
function revisionFingerprint(memoryId,number,title,body){
 return createHash('sha256').update(JSON.stringify([memoryId,number,title,body]),'utf8').digest('hex');
}
function ownFields(input,allowed){
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw Error('Choose an exact stored project citation.');
 const keys=Reflect.ownKeys(input);
 if(keys.length!==allowed.length||!allowed.every(k=>keys.includes(k)))throw Error('Choose an exact stored project citation.');
 const values=Object.create(null);
 for(const key of allowed){const d=Object.getOwnPropertyDescriptor(input,key);if(!d||!Object.hasOwn(d,'value'))throw Error('Choose an exact stored project citation.');values[key]=d.value;}
 return values;
}
function selected(values){
 const {projectId,memoryId,version:number}=values;
 if(!id(projectId)||!id(memoryId)||!version(number))throw Error('Choose an exact stored project citation.');
 return {projectId,memoryId,number};
}
function parseSelection(input){
 const values=ownFields(input,['projectId','memoryId','version','reference']),{projectId,memoryId,number}=selected(values),reference=values.reference;
 if(typeof reference!=='string'||reference.length>256||Buffer.byteLength(reference,'utf8')>256)throw Error('Choose an exact stored project citation.');
 // Require the exact displayed reference as copied, not an arbitrary path,
 // JSON object, instructions, alternate spelling, whitespace or hidden line.
 const prefix=FORMAT+' · '+memoryId+' · version '+number+' · SHA-256 ';
 const digest=reference.slice(prefix.length);
 if(reference!==prefix+digest||digest.length!==64||!/^[a-f0-9]{64}$/.test(digest))throw Error('Paste the exact reference for this selected revision.');
 return {projectId,memoryId,number,digest};
}
function decode(bytes,maxLength){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>maxLength*4)return null;
 try{const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);return s.length<=maxLength?s:null;}catch{return null;}
}
const bytes=(column,limit)=>`CASE WHEN typeof(${column})='text' AND length(CAST(${column} AS BLOB))<=${limit} THEN CAST(${column} AS BLOB) END`;
function originalWorkspaceStatus(meta,number,body,projectId){
 if(meta.source!=='document')return 'not-workspace-proof';
 if(meta.refAbsent)return 'not-workspace-proof';
 const ref=decode(meta.sourceRef,400);
 if(ref===null)return 'workspace-unavailable';
 if(webpage.reserved(ref)){
  const info=webpage.record({source:'document',scope:'project',owner_id:projectId,source_ref:ref,agent_id:meta.noAgent?null:'present',task_id:meta.noTask?null:'present'});
  if(!info)return 'webpage-unavailable';
  if(number!==1)return 'webpage-edited';
  return webpage.bodyValid(body)&&webpage.sha(body)===info.bodySha256?'webpage-original-text-match':'webpage-mismatch';
 }
 if(!workspace.reserved(ref))return 'not-workspace-proof';
 const info=workspace.record({source:'document',scope:'project',owner_id:projectId,source_ref:ref,
   agent_id:meta.noAgent?null:'present',task_id:meta.noTask?null:'present'});
 if(!info||info.sourceSha256.length!==64||info.bodySha256.length!==64||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(info.path))return 'workspace-unavailable';
 if(number!==1)return 'workspace-edited';
 // The recorded source file digest is historical. Only the saved body can
 // be compared here; never reopen a path solely because it was in a record.
 return workspace.safeText(body)&&workspace.sha(body)===info.bodySha256?'workspace-original-body-match':'workspace-mismatch';
}
function verifyCitation(h,input){
 const {projectId,memoryId,number,digest}=parseSelection(input);
 if(!h?.db?.isOpen||h.db.isTransaction)throw Error('The citation scope changed.');
 h.db.exec('BEGIN');
 try{
  const meta=h.get(`SELECT CASE WHEN typeof(m.version)='integer' AND m.version BETWEEN 1 AND 9007199254740991 THEN m.version END currentVersion,
   CASE WHEN typeof(m.source)='text' AND m.source IN ('user','agent','document','task','import') THEN m.source END source,
   m.source_ref IS NULL refAbsent,${bytes('m.source_ref',400)} sourceRef,m.agent_id IS NULL noAgent,m.task_id IS NULL noTask
   FROM memories m JOIN projects p ON p.id=m.owner_id WHERE m.id=? AND m.scope='project' COLLATE BINARY AND m.owner_id=?`,memoryId,projectId);
  let result=unavailable();
  if(meta&&version(meta.currentVersion)&&meta.source&&number<=meta.currentVersion){
   // Strictly one row: current version in memories, older exact version in
   // memory_versions. The owner/project bind is repeated in the row query.
   const current=number===meta.currentVersion;
   const row=current?h.get(`SELECT ${bytes('m.title',480)} title,${bytes('m.body',32000)} body FROM memories m JOIN projects p ON p.id=m.owner_id
      WHERE m.id=? AND m.scope='project' COLLATE BINARY AND m.owner_id=? AND typeof(m.version)='integer' AND m.version=?`,memoryId,projectId,number):
      h.get(`SELECT ${bytes('v.title',480)} title,${bytes('v.body',32000)} body FROM memory_versions v JOIN memories m ON m.id=v.memory_id JOIN projects p ON p.id=m.owner_id
      WHERE m.id=? AND m.scope='project' COLLATE BINARY AND m.owner_id=? AND typeof(v.version)='integer' AND v.version=? AND m.version>v.version`,memoryId,projectId,number);
   const title=decode(row?.title,120),body=decode(row?.body,8000);
   if(title&&body&&title.trim()&&body.trim()&&!/[\u0000-\u001f\u007f]/u.test(title)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body)&&redact(title)===title&&redact(body)===body){
    const matches=revisionFingerprint(memoryId,number,title,body)===digest;
    result=matches?{format:CHECK_FORMAT,status:current?'match-current':'match-historical',workspaceEvidence:originalWorkspaceStatus(meta,number,body,projectId)}:{format:CHECK_FORMAT,status:'mismatch',workspaceEvidence:null};
   }
  }
  h.db.exec('COMMIT');return result;
 }catch(e){try{h.db.exec('ROLLBACK');}catch{}throw Error('The citation could not be checked.');}
}
// One process-local, short-lived selection ticket. Generic world scope tokens
// are reused when an open world is revisited; clear on a world transition so
// an old A→B→A citation request cannot acquire a new read merely because A is
// selected again. No timer or persistent state; a new selection replaces it.
function createCitationReview({current}){
 let held=null,epoch=0;
 const scopeError=()=>Error('The active citation scope changed. Reopen the Memory Archive.');
 const same=(a,b)=>!!a&&!!b&&a.h===b.h&&a.worldId===b.worldId&&a.scope===b.scope&&a.h.db.isOpen;
 function clear(){epoch++;held=null;}
 function begin(input){
  const selection=selected(ownFields(input,['projectId','memoryId','version'])),generation=epoch,c=current();held=null;
  if(generation!==epoch)throw scopeError();
  if(!c?.h.db.isOpen)return {reason:'The selected world has no open harness. No runtime was started.'};
  const started=process.hrtime.bigint(),ticket=randomUUID();
  held={binding:{h:c.h,worldId:c.worldId,scope:c.scope},selection,ticket,generation,started,deadline:started+60000000000n};
  return {worldId:c.worldId,scope:c.scope,ticket};
 }
 function check(worldId,scope,input){
  const v=ownFields(input,['projectId','memoryId','version','reference','ticket']),s=held;
  if(!s||!id(v.ticket)||s.ticket!==v.ticket)throw scopeError();
  held=null; // matching ticket is consumed even if selection or reference is invalid
  const wanted=selected(v),c=current(),now=process.hrtime.bigint();
  if(s.generation!==epoch||!same(s.binding,c)||c.worldId!==worldId||c.scope!==scope||now<s.started||now>=s.deadline||
    wanted.projectId!==s.selection.projectId||wanted.memoryId!==s.selection.memoryId||wanted.number!==s.selection.number)throw scopeError();
  const result=verifyCitation(c.h,{projectId:v.projectId,memoryId:v.memoryId,version:v.version,reference:v.reference});
  const after=current(),finished=process.hrtime.bigint();
  if(s.generation!==epoch||!same(s.binding,after)||finished<now||finished>=s.deadline)throw scopeError();
  return {worldId:c.worldId,scope:c.scope,...result};
 }
 return Object.freeze({begin,check,clear});
}
module.exports={revisionFingerprint,verifyCitation,createCitationReview,CHECK_FORMAT};
