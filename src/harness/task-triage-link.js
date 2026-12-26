'use strict';
// One-use local route from a reviewed task-triage row to the existing Curtain
// Archive retrospective projection. No task dispatch, raw messages, or writes.
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {triageSnapshot,FILTERS,FORMAT:TRIAGE}=require('./task-triage');
const {projectEvents}=require('./retrospective');
const {redact}=require('./tools');
const FORMAT='liminal-triage-retrospective/1',LEASE=60000000000n,MAX_TIME=8640000000000000;
const id=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const ticket=v=>id(v)&&v[14]==='4'&&/[89ab]/.test(v[19]);
const changed=()=>Error('The retained task link is unavailable, changed or expired. Read the task triage inbox again.');
function select(v){
 if(!v||typeof v!=='object'||isProxy(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw changed();const keys=Reflect.ownKeys(v);
 if(keys.length!==2||!keys.includes('ticket')||!keys.includes('taskId'))throw changed();
 const t=Object.getOwnPropertyDescriptor(v,'ticket'),task=Object.getOwnPropertyDescriptor(v,'taskId');
 if(!t||!task||!Object.hasOwn(t,'value')||!Object.hasOwn(task,'value')||!ticket(t.value)||!id(task.value))throw changed();return {ticket:t.value,taskId:task.value};
}
const bounded=(column,max)=>`CASE WHEN typeof(${column})='text' AND length(CAST(${column} AS BLOB))<=${max} THEN CAST(${column} AS BLOB) END`;
function decode(v,max){if(!(v instanceof Uint8Array)||v.byteLength>max)return null;try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(v);}catch{return null;}}
function snapshot(h,fn){if(!h?.db?.isOpen||h.db.isTransaction)throw changed();h.db.exec('BEGIN');try{const v=fn();h.db.exec('COMMIT');return v;}catch{try{h.db.exec('ROLLBACK');}catch{}throw changed();}}
function selectedEvents(h,task){
 // Retrospective projector is shared with the existing Curtain Archive. Read
 // only this exact task's bounded event columns; decode original UTF-8 bytes.
 const rows=h.all(`SELECT CASE WHEN typeof(e.id)='integer' AND e.id BETWEEN 1 AND 9007199254740991 THEN e.id END id,
 CASE WHEN typeof(e.at)='integer' AND e.at BETWEEN 0 AND ${MAX_TIME} THEN e.at END at,
 ${bounded('e.task_id',36)} taskId,${bounded('e.type',128)} type,${bounded('e.data',32768)} data
 FROM events e JOIN tasks t ON t.id=e.task_id WHERE e.task_id=? AND t.project_id=? AND t.agent_id=? ORDER BY e.id LIMIT 101`,task.id,task.projectId,task.employeeId);
 return projectEvents(rows.map(r=>({id:r.id,at:r.at,taskId:decode(r.taskId,36),type:decode(r.type,128),data:decode(r.data,32768)})),task.id);
}
const sameSelection=(c,worldId,root)=>!!c&&c.worldId===worldId&&c.root===root;
const same=(a,b)=>!!a&&sameSelection(b,a.worldId,a.root)&&a.h===b.h&&a.scope===b.scope&&a.identity===b.identity&&a.h?.db?.isOpen;
function createTaskTriageLink({current}){
 let held=null,epoch=0;
 const clear=()=>{epoch++;held=null;};
 function list(worldId,filter,root){
  clear();if(typeof worldId!=='string'||typeof root!=='string'||!FILTERS.includes(filter))throw changed();const c=current(),generation=epoch;
  if(!sameSelection(c,worldId,root))throw changed();
  if(!c.h?.db?.isOpen){const after=current();if(generation!==epoch||!sameSelection(after,worldId,root)||after.h!==c.h||after.scope!==c.scope)throw changed();return {format:TRIAGE,filter,worldId,status:'unavailable',reason:'not-open',count:null,rows:[]};}const data=snapshot(c.h,()=>triageSnapshot(c.h,filter));
  if(generation!==epoch||!same(c,current()))throw changed();
  if(data.result.status!=='recorded')return {...data.result,worldId};
  const key=randomUUID(),now=process.hrtime.bigint();held={binding:c,generation,key,filter,rows:data.bindings.map(r=>({...r})),started:now,deadline:now+LEASE};
  return {...data.result,worldId,linkTicket:key};
 }
 function resolve(worldId,filter,input,root){
  const v=select(input),s=held;if(!s||s.key!==v.ticket)throw changed();held=null;
  const c=current(),now=process.hrtime.bigint(),original=s.rows.find(r=>r.id===v.taskId);
  if(!original||s.generation!==epoch||!same(s.binding,c)||!sameSelection(c,worldId,root)||filter!==s.filter||now<s.started||now>=s.deadline)throw changed();
  const detail=snapshot(c.h,()=>{
   // The same exact reviewed row must still belong to the visible triage page
   // and have the same underlying project/employee identity and metadata.
   const latest=triageSnapshot(c.h,filter),task=latest.bindings.find(r=>r.id===v.taskId);
   if(latest.result.status!=='recorded'||!task||JSON.stringify(task)!==JSON.stringify(original)||[task.title,task.project,task.employee].some(x=>redact(x)!==x||/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x)))throw changed();
   const {projectId,employeeId,orderKey,...row}=task;return {task:row,...selectedEvents(c.h,task)};
  });
  const finish=process.hrtime.bigint();if(s.generation!==epoch||!same(s.binding,current())||finish<now||finish>=s.deadline)throw changed();
  return {format:FORMAT,worldId,filter,...detail};
 }
 return Object.freeze({list,resolve,clear});
}
module.exports={createTaskTriageLink,FORMAT};
