'use strict';
// Retained coaching comparison, not a runtime prompt, approval, or rollback.
const {randomUUID,createHash}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {feedbackRef}=require('./memory');
const {revisionFingerprint}=require('./memory-citation');
const {redact}=require('./tools');
const PAGE='liminal-coaching-revisions/1',REPORT='liminal-coaching-comparison/1',LIMIT=12,LEASE=60000000000n;
const id=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const ver=v=>Number.isSafeInteger(v)&&v>=1;
const changed=()=>Error('The selected coaching history changed. Reload the saved feedback.');
const invalid=()=>Error('The retained coaching revisions are unavailable or invalid.');
function fields(input,keys){
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw changed();
 const own=Reflect.ownKeys(input);if(own.length!==keys.length||!keys.every(k=>own.includes(k)))throw changed();const v=Object.create(null);
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value'))throw changed();v[k]=d.value;}return v;
}
function selection(v){
 if(!id(v.agentId)||!id(v.memoryId)||!(v.projectId===null||id(v.projectId))||!ver(v.currentVersion))throw changed();
 return {agentId:v.agentId,projectId:v.projectId,memoryId:v.memoryId,currentVersion:v.currentVersion};
}
const bytes=(column,n)=>`CASE WHEN typeof(${column})='text' AND length(CAST(${column} AS BLOB))<=${n} THEN CAST(${column} AS BLOB) END`;
const integer=(column,min,max)=>`CASE WHEN typeof(${column})='integer' AND ${column} BETWEEN ${min} AND ${max} THEN ${column} END`;
const maxInt=Number.MAX_SAFE_INTEGER,maxTime=8640000000000000;
const projection=(alias,at)=>`${integer(alias+'.version',1,maxInt)} version,${bytes(alias+'.title',480)} title,${bytes(alias+'.body',32000)} body,${integer(alias+'.'+at,0,maxTime)} storedAt`;
function decode(v,max,multi){
 if(!(v instanceof Uint8Array)||v.byteLength>4*max)throw invalid();let text;try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(v);}catch{throw invalid();}
 if(!text.trim()||text.length>max||/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)||(multi?/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u:/[\p{Cc}]/u).test(text)||redact(text)!==text)throw invalid();return text;
}
function revision(row,memoryId){
 if(!row||!ver(row.version)||!Number.isSafeInteger(row.storedAt)||row.storedAt<0||row.storedAt>maxTime)throw invalid();
 const title=decode(row.title,120,false),body=decode(row.body,8000,true);return {version:row.version,storedAt:row.storedAt,title,body,sha256:revisionFingerprint(memoryId,row.version,title,body)};
}
const fingerprint=r=>createHash('sha256').update(JSON.stringify(r),'utf8').digest('hex');
function currentRevision(h,s){
 if(s.projectId!==null&&!h.get('SELECT 1 present FROM projects WHERE id=?',s.projectId))throw invalid();
 const row=h.get(`SELECT ${projection('m','updated_at')},${integer('a.employment_version',0,maxInt)} employmentVersion
 FROM memories m JOIN agents a ON a.id=m.owner_id AND a.fired_at IS NULL WHERE m.id=? AND m.owner_id=?
 AND m.scope='agent' COLLATE BINARY AND m.source='user' COLLATE BINARY AND m.source_ref=? COLLATE BINARY AND m.agent_id IS NULL AND m.task_id IS NULL
 AND typeof(m.version)='integer' AND m.version=?`,s.memoryId,s.agentId,feedbackRef(s.projectId),s.currentVersion);
 if(!row||!Number.isSafeInteger(row.employmentVersion)||row.employmentVersion<0)throw invalid();return {revision:revision(row,s.memoryId),employmentVersion:row.employmentVersion};
}
function historic(h,s,v){
 return revision(h.get(`SELECT ${projection('r','changed_at')} FROM memory_versions r
 JOIN memories m ON m.id=r.memory_id JOIN agents a ON a.id=m.owner_id AND a.fired_at IS NULL
 WHERE r.memory_id=? AND m.owner_id=? AND m.scope='agent' COLLATE BINARY AND m.source='user' COLLATE BINARY AND m.source_ref=? COLLATE BINARY
 AND m.agent_id IS NULL AND m.task_id IS NULL AND typeof(m.version)='integer' AND m.version=? AND typeof(r.version)='integer' AND r.version=? AND r.version<m.version`,s.memoryId,s.agentId,feedbackRef(s.projectId),s.currentVersion,v),s.memoryId);
}
function snapshot(h,fn){if(!h?.db?.isOpen||h.db.isTransaction)throw invalid();h.db.exec('BEGIN');try{const v=fn();h.db.exec('COMMIT');return v;}catch{try{h.db.exec('ROLLBACK');}catch{}throw invalid();}}
const same=(a,b)=>!!a&&!!b&&a.h===b.h&&a.worldId===b.worldId&&a.scope===b.scope&&a.h.db.isOpen;
function createCoachingRevisionReview({current}){
 let held=null,epoch=0;
 const clear=()=>{epoch++;held=null;};
 function list(...args){
  clear();if(args.length!==1)throw changed();const s=selection(fields(args[0],['agentId','projectId','memoryId','currentVersion'])),c=current(),generation=epoch;
  if(!c?.h?.db?.isOpen)throw changed();
  const data=snapshot(c.h,()=>{
   const latest=currentRevision(c.h,s),current=latest.revision;
   // One bounded recent page only. No enumeration of complete history or
   // other memories. Invalid versions in the selected page fail closed.
   const older=c.h.all(`SELECT ${projection('r','changed_at')} FROM memory_versions r WHERE r.memory_id=? ORDER BY r.version DESC LIMIT ?`,s.memoryId,LIMIT);
   const items=[current,...older.slice(0,LIMIT-1).map(v=>revision(v,s.memoryId))];
   if(items.some((v,i)=>i>0&&v.version>=items[i-1].version))throw invalid();
   // The lookahead is not exposed or evaluated as a valid revision.
   const entries=items.map(r=>({version:r.version,storedAt:r.storedAt,sha256:r.sha256,recordDigest:fingerprint(r)}));
   return {employmentVersion:latest.employmentVersion,entries,capped:older.length===LIMIT};
  });
  if(generation!==epoch||!same(c,current()))throw changed();const ticket=randomUUID(),now=process.hrtime.bigint();
  held={binding:c,selection:s,generation,ticket,employmentVersion:data.employmentVersion,entries:data.entries.map(x=>({...x})),started:now,deadline:now+LEASE};
  return {format:PAGE,worldId:c.worldId,scope:c.scope,ticket,...s,entries:data.entries,capped:data.capped};
 }
 function compare(...args){
  if(args.length!==3)throw changed();const [worldId,scope,input]=args,v=fields(input,['ticket','agentId','projectId','memoryId','currentVersion','fromVersion','toVersion','approved']),s=held;
  if(!s||!id(v.ticket)||s.ticket!==v.ticket)throw changed();held=null;
  const selected=selection(v),c=current(),now=process.hrtime.bigint();
  if(v.approved!==true||s.generation!==epoch||!same(s.binding,c)||c.worldId!==worldId||c.scope!==scope||now<s.started||now>=s.deadline||Object.keys(selected).some(k=>selected[k]!==s.selection[k])||!ver(v.fromVersion)||!ver(v.toVersion)||v.fromVersion>=v.toVersion)throw changed();
  const chosen=[v.fromVersion,v.toVersion].map(n=>s.entries.find(e=>e.version===n));if(chosen.some(x=>!x))throw changed();
  const result=snapshot(c.h,()=>{
   const latest=currentRevision(c.h,selected);if(latest.employmentVersion!==s.employmentVersion||fingerprint(latest.revision)!==s.entries[0].recordDigest)throw invalid();
   const records=chosen.map(e=>{const row=e.version===selected.currentVersion?latest.revision:historic(c.h,selected,e.version);if(fingerprint(row)!==e.recordDigest)throw invalid();return row;});
   return {records,titleChanged:records[0].title!==records[1].title,bodyChanged:records[0].body!==records[1].body};
  });
  const finish=process.hrtime.bigint();if(s.generation!==epoch||!same(c,current())||finish<now||finish>=s.deadline)throw changed();
  return {format:REPORT,worldId,scope,...selected,...result};
 }
 return Object.freeze({list,compare,clear});
}
module.exports={createCoachingRevisionReview,PAGE,REPORT,LIMIT};
