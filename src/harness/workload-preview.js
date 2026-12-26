'use strict';
// An explicit planning aid for the next not-yet-queued assignment. It never
// changes a task, employee, provider, permission, budget or schedule.
const {types:{isProxy}}=require('node:util');
const {CATALOG}=require('./classes');
const {TASK_STATES,AGENT_STATES}=require('./events');
const FORMAT='liminal-workload-preview/1',MAX_ROSTER=128,MAX_PROJECTS=128,MAX_TASKS=10000,MAX_TIES=12;
const EXCLUDED=Object.freeze(['former','offline','blocked','running','uncertain','classMissing','classMismatch']);
const classes=new Set(CATALOG.map(c=>c.id)),states=new Set(['idle','completed','failed']);
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const fail=()=>Error('Next assignment workload preview unavailable or selection changed. Reopen HR.');
function binding(v){
 if(!v||typeof v!=='object'||isProxy(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v))||Reflect.ownKeys(v).length!==2)throw fail();
 const out={};for(const k of ['projectId','classId']){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw fail();out[k]=d.value;}
 if(!uuid(out.projectId)||!(out.classId===null||classes.has(out.classId)))throw fail();return out;
}
const bytes=(col,max)=>`CASE WHEN typeof(${col})='text' AND length(CAST(${col} AS BLOB)) BETWEEN 1 AND ${max} THEN CAST(${col} AS BLOB) END`;
function decode(v,max){
 if(!(v instanceof Uint8Array)||v.length<1||v.length>max)throw fail();
 const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(v);if(s.charCodeAt(0)===0xfeff)throw fail();return s;
}
function identifier(v){const s=decode(v,36);if(!uuid(s))throw fail();return s;}
function optional(r,key,max,validator){
 if(r[key+'Kind']==='null'&&r[key]===null)return null;
 const s=decode(r[key],max);if(r[key+'Kind']!=='text'||!validator(s))throw fail();return s;
}
function displayName(v){
 const s=decode(v,240);if(!s.trim()||s.length>60||/[\x00-\x1f\x7f-\x9f]/u.test(s))throw fail();
 return s.replace(/\\|[\p{Cf}\p{Zl}\p{Zp}]/gu,c=>c==='\\'?'\\\\':'\\u{'+c.codePointAt(0).toString(16).toUpperCase()+'}');
}
function workloadPreview(h,input){
 const q=binding(input);
 if(!h?.db?.isOpen||h.db.isTransaction)throw fail();
 h.db.exec('BEGIN');
 try{
  // Reject a foreign/deleted/draft project before reading the world queue.
  const project=h.get(`SELECT ${bytes('id',36)} id FROM projects WHERE id=? COLLATE BINARY`,q.projectId);
  if(!project||identifier(project.id)!==q.projectId)throw fail();
  const projects=h.all(`SELECT ${bytes('id',36)} id FROM projects ORDER BY rowid LIMIT ?`,MAX_PROJECTS+1);if(projects.length>MAX_PROJECTS)throw fail();
  const projectIds=new Set(projects.map(r=>identifier(r.id)));if(projectIds.size!==projects.length||!projectIds.has(q.projectId))throw fail();
  const rows=h.all(`SELECT ${bytes('id',36)} id,typeof(fired_at) firedKind,
   CASE WHEN typeof(fired_at)='integer' AND fired_at BETWEEN 0 AND 8640000000000000 THEN fired_at END fired,
   CASE WHEN fired_at IS NULL THEN ${bytes('name',240)} END name,
   CASE WHEN fired_at IS NULL THEN ${bytes('state',32)} END state,
   typeof(class_id) classKind,CASE WHEN fired_at IS NULL THEN ${bytes('class_id',64)} END class,
   typeof(class_revision) revisionKind,CASE WHEN fired_at IS NULL THEN ${bytes('class_revision',36)} END revision
   FROM agents ORDER BY rowid LIMIT ?`,MAX_ROSTER+1);
  if(rows.length>MAX_ROSTER)throw fail();const crew=new Map();
  for(const r of rows){
   const id=identifier(r.id);if(crew.has(id))throw fail();
   const former=r.firedKind!=='null';if(former&&(r.firedKind!=='integer'||!Number.isSafeInteger(r.fired)||r.fired<0)||!former&&r.fired!==null)throw fail();
   if(former){crew.set(id,{id,former:true,queued:0,projectQueued:0,running:0,approval:0,waiting:0});continue;}
   const state=decode(r.state,32),name=displayName(r.name),classId=optional(r,'class',64,s=>classes.has(s)),revision=optional(r,'revision',36,uuid);
   if(!AGENT_STATES.includes(state)||classId!==null&&revision===null)throw fail();
   crew.set(id,{id,former:false,state,name,classId,queued:0,projectQueued:0,running:0,approval:0,waiting:0});
  }
  // All retained task status metadata, including terminal rows, is bounded
  // and validated. Filtering only queued rows would silently hide corruption.
  const tasks=h.db.prepare(`SELECT ${bytes('id',36)} id,${bytes('agent_id',36)} agent,${bytes('project_id',36)} project,
   typeof(parent_id) parentKind,${bytes('parent_id',36)} parent,${bytes('status',32)} status,
   CASE WHEN typeof(depth)='integer' AND depth BETWEEN 0 AND 2 THEN depth END depth
   FROM tasks ORDER BY rowid LIMIT ?`);
  let count=0;const taskIds=new Map(),parents=[];
  for(const r of tasks.iterate(MAX_TASKS+1)){
   if(++count>MAX_TASKS)throw fail();
   const id=identifier(r.id),agent=identifier(r.agent),projectId=identifier(r.project),parent=optional(r,'parent',36,uuid),status=decode(r.status,32),a=crew.get(agent);
   if(taskIds.has(id)||!a||!projectIds.has(projectId)||!TASK_STATES.includes(status)||!Number.isSafeInteger(r.depth)||r.depth<0||r.depth>2||
     (parent===null?r.depth!==0:r.depth===0||parent===id))throw fail();
   taskIds.set(id,{projectId,depth:r.depth});if(parent!==null)parents.push({parent,projectId,depth:r.depth});
   if(status==='queued'){a.queued++;if(projectId===q.projectId)a.projectQueued++;}
   else if(['running','approval','waiting'].includes(status))a[status]++;
  }
  for(const p of parents){const parent=taskIds.get(p.parent);if(!parent||parent.projectId!==p.projectId||parent.depth!==p.depth-1)throw fail();}
  const excluded=Object.fromEntries(EXCLUDED.map(k=>[k,0])),candidates=[];
  for(const a of crew.values()){
   let reason;
   if(a.former)reason='former';
   else if(a.state==='offline')reason='offline';
   else if(a.approval||a.waiting||['approval','dependencies','blocked'].includes(a.state))reason='blocked';
   else if(a.running)reason='running';
   else if(!states.has(a.state))reason='uncertain';
   else if(q.classId!==null&&a.classId===null)reason='classMissing';
   else if(q.classId!==null&&a.classId!==q.classId)reason='classMismatch';
   if(reason)excluded[reason]++;
   else candidates.push({id:a.id,name:a.name,classId:a.classId,state:a.state,worldQueued:a.queued,projectQueued:a.projectQueued});
  }
  // Lower world queue first, then lower queue in the selected project.
  // Equal scores stay equal; UUID ordering merely caps display examples.
  const order=(a,b)=>a.worldQueued-b.worldQueued||a.projectQueued-b.projectQueued;
  candidates.sort((a,b)=>order(a,b)||(a.id<b.id?-1:a.id>b.id?1:0));
  const tied=candidates.length?candidates.filter(a=>order(a,candidates[0])===0):[];
  const result={format:FORMAT,status:'recorded',...q,reviewedEmployees:crew.size,excluded,eligible:candidates.length,tied:tied.length,recommendations:tied.slice(0,MAX_TIES)};
  h.db.exec('COMMIT');return result;
 }catch{try{h.db.exec('ROLLBACK');}catch{}throw fail();}
}
module.exports={workloadPreview,binding,FORMAT,MAX_ROSTER,MAX_PROJECTS,MAX_TASKS,MAX_TIES,EXCLUDED};
