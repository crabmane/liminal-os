'use strict';
// One explicit, project-only offline research packet. No database writes,
// external fetch, current workspace access, model or agent action.
const {createHash,randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {redact}=require('./tools');
const {revisionFingerprint}=require('./memory-citation');
const {REPORT,renderResearchBriefing}=require('../core/retained-research-briefing.mjs');
const LIST='liminal-research-collection-page/1',FORMAT='liminal-research-collection/1',PROVENANCE='liminal-research-provenance/1',GRAPH='liminal-research-links/1';
const PAGE=12,MAX_ITEMS=6,MAX_BYTES=128*1024,MAX_OFFSET=10000,LEASE=60000000000n;
const origins=['user','agent','document','task','import'];
const validId=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1;
const hash=v=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');
const bad=()=>Error('Choose a current project research page and exact reviewed records.');
const unavailable=()=>Error('The selected research records are unavailable, changed or exceed the collection limit.');
function fields(v,keys){
 if(!v||typeof v!=='object'||isProxy(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw bad();
 const found=Reflect.ownKeys(v);if(found.length!==keys.length||!keys.every(k=>found.includes(k)))throw bad();
 const o=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw bad();o[k]=d.value;}return o;
}
function items(v){
 if(!Array.isArray(v)||isProxy(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<1||v.length>MAX_ITEMS||Reflect.ownKeys(v).length!==v.length+1)throw bad();
 const ret=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!d.enumerable||!Object.hasOwn(d,'value')||!validId(d.value)||ret.includes(d.value))throw bad();ret.push(d.value);}return ret;
}
const bytes=(col,max)=>`CASE WHEN typeof(${col})='text' AND length(CAST(${col} AS BLOB))<=${max} THEN CAST(${col} AS BLOB) END`;
function decode(v,max,multiline){
 if(!(v instanceof Uint8Array)||v.byteLength>max*4)throw unavailable();
 let s;try{s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(v);}catch{throw unavailable();}
 if(!s.trim()||s.length>max||/[\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u.test(s)||(multiline?/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u:/[\p{Cc}]/u).test(s)||redact(s)!==s)throw unavailable();return s;
}
const projection=`${bytes('m.id',36)} id,${bytes('m.title',480)} title,${bytes('m.body',32000)} body,
 CASE WHEN typeof(m.version)='integer' AND m.version BETWEEN 1 AND 9007199254740991 THEN m.version END version,
 CASE WHEN typeof(m.updated_at)='integer' AND m.updated_at BETWEEN 0 AND 8640000000000000 THEN m.updated_at END storedAt,
 CASE WHEN typeof(m.source)='text' AND m.source IN ('user','agent','document','task','import') THEN m.source END origin`;
// Metadata belongs to the current memory row, not to each historical
// version. Only a bounded, in-process fingerprint and category are retained;
// neither the reference, the linked IDs nor a name are returned. An unsafe
// or absent value must not be mistaken for a verified source/author.
const metadataProjection=`m.source_ref IS NULL refAbsent,${bytes('m.source_ref',1600)} sourceRef,
 m.agent_id IS NULL agentAbsent,${bytes('m.agent_id',36)} agentLink,
 m.task_id IS NULL taskAbsent,${bytes('m.task_id',36)} taskLink`;
function metadataField(absent,raw,max,validate=()=>true){
 if(absent===1)return {state:'not-recorded',tag:null};
 if(!(raw instanceof Uint8Array)||raw.byteLength>max*4)return {state:'unavailable',tag:null};
 // Include exact bounded bytes in a backend-only tag, even if decoding
 // fails. No value/identifier or tag from this metadata reaches the UI.
 const tag=createHash('sha256').update(raw).digest('hex');
 try{const value=decode(raw,max,false);return {state:validate(value)?'recorded':'unavailable',tag};}
 catch{return {state:'unavailable',tag};}
}
function metadata(r){
 const ref=metadataField(r.refAbsent,r.sourceRef,400),agent=metadataField(r.agentAbsent,r.agentLink,36,validId),task=metadataField(r.taskAbsent,r.taskLink,36,validId);
 return {sourceReference:ref.state,agentLink:agent.state,taskLink:task.state,tag:hash([ref,agent,task])};
}
function record(r){
 if(!r)throw unavailable();const id=decode(r.id,36,false),title=decode(r.title,120,false),body=decode(r.body,8000,true);
 if(!validId(id)||!version(r.version)||!Number.isSafeInteger(r.storedAt)||r.storedAt<0||!origins.includes(r.origin))throw unavailable();
 return {memoryId:id,version:r.version,origin:r.origin,storedAt:r.storedAt,title,body,sha256:revisionFingerprint(id,r.version,title,body)};
}
function snapshot(h,fn){
 if(!h?.db?.isOpen||h.db.isTransaction)throw unavailable();h.db.exec('BEGIN');
 try{const result=fn();h.db.exec('COMMIT');return result;}catch{try{h.db.exec('ROLLBACK');}catch{}throw unavailable();}
}
const match=(a,b)=>!!a&&!!b&&a.h===b.h&&a.worldId===b.worldId&&a.scope===b.scope&&!!a.identity&&a.identity===b.identity&&a.h.db.isOpen;
function createResearchCollection({current}){
 let selected=null,epoch=0;
 function clear(){epoch++;selected=null;}
 function list(worldId,scope,input){
  clear();const {projectId,offset}=fields(input,['projectId','offset']);
  if(!validId(projectId)||!Number.isSafeInteger(offset)||offset<0||offset>MAX_OFFSET)throw bad();
  const generation=epoch,c=current();if(generation!==epoch||!c?.h.db.isOpen||!c.identity||c.worldId!==worldId||c.scope!==scope)throw bad();
  const page=snapshot(c.h,()=>{
   if(!c.h.get('SELECT 1 found FROM projects WHERE id=?',projectId))throw unavailable();
   const rows=c.h.all(`SELECT ${projection},${metadataProjection} FROM memories m WHERE m.scope='project' COLLATE BINARY AND m.owner_id=? ORDER BY m.n DESC LIMIT ? OFFSET ?`,projectId,PAGE+1,offset);
   const meta=rows.slice(0,PAGE).map(r=>{const x=record(r);return {memoryId:x.memoryId,version:x.version,origin:x.origin,title:x.title,sha256:x.sha256,recordDigest:hash(x),metadataTag:metadata(r).tag};});
   return {meta,more:rows.length>PAGE&&offset+PAGE<=MAX_OFFSET};
  });
  const after=current();if(generation!==epoch||!match(c,after))throw bad();const now=process.hrtime.bigint(),ticket=randomUUID();
  selected={binding:c,generation,projectId,entries:page.meta.map(e=>({...e})),ticket,started:now,deadline:now+LEASE};
  return {format:LIST,worldId,scope,projectId,offset,ticket,entries:page.meta.map(({metadataTag,...entry})=>entry),more:page.more};
 }
 function build(worldId,scope,input){
  const v=fields(input,['projectId','ticket','memoryIds','approved']),s=selected;
  if(!s||!validId(v.ticket)||s.ticket!==v.ticket)throw bad();selected=null;
  const ids=items(v.memoryIds),c=current(),now=process.hrtime.bigint();
  if(v.approved!==true||v.projectId!==s.projectId||s.generation!==epoch||!match(s.binding,c)||c.worldId!==worldId||c.scope!==scope||now<s.started||now>=s.deadline||ids.some(id=>!s.entries.some(e=>e.memoryId===id)))throw bad();
  const packet=snapshot(c.h,()=>{
   const records=ids.map(id=>{
    const entry=s.entries.find(e=>e.memoryId===id),r=record(c.h.get(`SELECT ${projection} FROM memories m JOIN projects p ON p.id=m.owner_id WHERE m.scope='project' COLLATE BINARY AND m.owner_id=? AND m.id=? AND typeof(m.version)='integer' AND m.version=?`,s.projectId,id,entry.version));
    if(hash(r)!==entry.recordDigest)throw unavailable();return r;
   });
   const body={format:FORMAT,projectId:s.projectId,records},packet={...body,sha256:hash(body)};
   if(Buffer.byteLength(JSON.stringify(packet,null,2),'utf8')>MAX_BYTES)throw unavailable();return packet;
  });
  const after=current(),done=process.hrtime.bigint();if(s.generation!==epoch||!match(s.binding,after)||done<now||done>=s.deadline)throw bad();
  return {worldId,scope,packet};
 }
 function report(worldId,scope,input){
  const v=fields(input,['projectId','ticket','memoryIds','approved']),s=selected;
  if(!s||!validId(v.ticket)||s.ticket!==v.ticket)throw bad();selected=null;
  const ids=items(v.memoryIds),c=current(),now=process.hrtime.bigint();
  if(v.approved!==true||v.projectId!==s.projectId||s.generation!==epoch||!match(s.binding,c)||c.worldId!==worldId||c.scope!==scope||
    now<s.started||now>=s.deadline||ids.some(id=>!s.entries.some(e=>e.memoryId===id)))throw bad();
  const packet=snapshot(c.h,()=>{
   const records=ids.map(id=>{
    const entry=s.entries.find(e=>e.memoryId===id),row=c.h.get(`SELECT ${projection},${metadataProjection} FROM memories m JOIN projects p ON p.id=m.owner_id
      WHERE m.scope='project' COLLATE BINARY AND m.owner_id=? AND m.id=? AND typeof(m.version)='integer' AND m.version=?`,s.projectId,id,entry.version);
    const r=record(row),m=metadata(row);
    if(hash(r)!==entry.recordDigest||m.tag!==entry.metadataTag)throw unavailable();
    return {...r,retained:'match-current',revision:r.version===1?'initial':'revised',sourceReference:m.sourceReference,agentLink:m.agentLink,taskLink:m.taskLink,externalAuthor:'not-verified',credibility:'not-assessed'};
   });
   const body={format:REPORT,projectId:s.projectId,records},packet={...body,sha256:hash(body)};
   if(Buffer.byteLength(JSON.stringify(packet,null,2),'utf8')>MAX_BYTES||Buffer.byteLength(renderResearchBriefing(packet),'utf8')>MAX_BYTES)throw unavailable();
   return packet;
  });
  const after=current(),done=process.hrtime.bigint();if(s.generation!==epoch||!match(s.binding,after)||done<now||done>=s.deadline)throw bad();
  return {worldId,scope,packet};
 }
 function review(worldId,scope,input,graph=false){
  const v=fields(input,['projectId','ticket','memoryIds']),s=selected;
  if(!s||!validId(v.ticket)||s.ticket!==v.ticket)throw bad();selected=null;
  const ids=items(v.memoryIds),c=current(),now=process.hrtime.bigint();
  if(graph&&ids.length<2||v.projectId!==s.projectId||s.generation!==epoch||!match(s.binding,c)||c.worldId!==worldId||c.scope!==scope||
    now<s.started||now>=s.deadline||ids.some(id=>!s.entries.some(e=>e.memoryId===id)))throw bad();
  const records=snapshot(c.h,()=>{const checked=ids.map(id=>{
   const entry=s.entries.find(e=>e.memoryId===id);
   const row=c.h.get(`SELECT ${projection},${metadataProjection} FROM memories m JOIN projects p ON p.id=m.owner_id
      WHERE m.scope='project' COLLATE BINARY AND m.owner_id=? AND m.id=? AND typeof(m.version)='integer' AND m.version=?`,s.projectId,id,entry.version);
   const r=record(row),m=metadata(row);
   if(hash(r)!==entry.recordDigest||m.tag!==entry.metadataTag)throw unavailable();
   // Correspondence only: exact retained fingerprint matches the page.
   // Links are recorded identifiers, not proof of identity or truth.
   const publicRecord={memoryId:r.memoryId,version:r.version,origin:r.origin,sha256:r.sha256,retained:'match-current',
    revision:r.version===1?'initial':'revised',sourceReference:m.sourceReference,agentLink:m.agentLink,taskLink:m.taskLink,
    externalAuthor:'not-verified',credibility:'not-assessed'};
   if(!graph)return publicRecord;
   // Only recorded safe bounded values can establish byte equality.
   // Absent, unavailable or unsafe values never form an edge.
   return {node:{memoryId:r.memoryId,version:r.version,sha256:r.sha256},
    refs:[m.sourceReference==='recorded'?row.sourceRef:null,m.agentLink==='recorded'?row.agentLink:null,m.taskLink==='recorded'?row.taskLink:null]};
  });
  if(!graph)return checked;
  const edges=[],types=['same-recorded-source-reference','same-recorded-agent-identifier','same-recorded-task-identifier'];
  for(let i=0;i<checked.length;i++)for(let j=i+1;j<checked.length;j++)for(let k=0;k<types.length;k++){
   const a=checked[i].refs[k],b=checked[j].refs[k];
   if(a&&b&&Buffer.compare(a,b)===0)edges.push({from:checked[i].node.memoryId,to:checked[j].node.memoryId,relation:types[k]});
  }
  return {nodes:checked.map(x=>x.node),edges};
  });
  const after=current(),done=process.hrtime.bigint();
  if(s.generation!==epoch||!match(s.binding,after)||done<now||done>=s.deadline)throw bad();
  return graph?{format:GRAPH,worldId,scope,projectId:s.projectId,...records}:{format:PROVENANCE,worldId,scope,projectId:s.projectId,records};
 }
 return Object.freeze({list,build,report,assess:(...args)=>review(...args),graph:(worldId,scope,input)=>review(worldId,scope,input,true),clear});
}
module.exports={createResearchCollection,LIST,FORMAT,PROVENANCE,GRAPH,REPORT,PAGE,MAX_ITEMS,MAX_BYTES};
