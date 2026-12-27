'use strict';
// Existing local Calendar, explicit task association only. No task/action or scheduler.
const {types:{isProxy}}=require('node:util');
const {TASK_STATES}=require('./events');
const {redact}=require('./tools');
const LIMIT=100,PROJECTS=500,MAX_TIME=8640000000000000;
const id=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TIME;
const invalid=()=>Error('Calendar task association is unavailable or changed. Read the selected project again.');
const bytes=(c,n)=>`CASE WHEN typeof(${c})='text' AND length(CAST(${c} AS BLOB))<=${n} THEN CAST(${c} AS BLOB) END`;
function plain(value,keys){
 if(!value||typeof value!=='object'||isProxy(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw invalid();
 const own=Reflect.ownKeys(value);if(own.length!==keys.length||!keys.every(k=>own.includes(k)))throw invalid();
 const copy={};for(const k of keys){const d=Object.getOwnPropertyDescriptor(value,k);if(!d||!Object.hasOwn(d,'value'))throw invalid();copy[k]=d.value;}return copy;
}
function decode(b,n){if(!(b instanceof Uint8Array)||!b.byteLength||b.byteLength>n)throw invalid();return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);}
function uuid(b){const v=decode(b,36);if(!id(v))throw invalid();return v;}
function validLabel(v,n){return typeof v==='string'&&v.length>0&&v.length<=n&&v.isWellFormed()&&v.trim()===v&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(v)&&redact(v)===v;}
function label(b,n){const v=decode(b,n*4);if(!validLabel(v,n))throw invalid();return v;}
const FIELDS=['id','projectId','employeeId','title','project','employee','status','updatedAt','employmentVersion'];
function taskBinding(value){
 const v=plain(value,FIELDS);
 if(!id(v.id)||!id(v.projectId)||!id(v.employeeId)||!validLabel(v.title,80)||!validLabel(v.project,60)||!validLabel(v.employee,60)||!TASK_STATES.includes(v.status)||!time(v.updatedAt)||!Number.isSafeInteger(v.employmentVersion)||v.employmentVersion<0)throw invalid();return v;
}
function calendar(h,revision){
 if(revision!==null&&!id(revision))throw invalid();
 const cal=require('./calendar').readCalendar(h,{strict:true});if(cal.revision!==revision)throw invalid();return cal;
}
function snapshot(h,fn){if(!h?.db?.isOpen||h.db.isTransaction)throw invalid();h.db.exec('BEGIN');try{const value=fn();h.db.exec('COMMIT');return value;}catch{try{h.db.exec('ROLLBACK');}catch{}throw invalid();}}
function projects(h,revision){return snapshot(h,()=>{
 calendar(h,revision);
 const rows=h.all(`SELECT ${bytes('id',36)} id,${bytes('name',240)} name FROM projects ORDER BY id LIMIT ?`,PROJECTS+1);if(rows.length>PROJECTS)throw invalid();
 return {revision,projects:rows.map(r=>({id:uuid(r.id),name:label(r.name,60)}))};
});}
function project(h,projectId){if(!id(projectId))throw invalid();const p=h.get(`SELECT ${bytes('id',36)} id,${bytes('name',240)} name FROM projects WHERE id=? COLLATE BINARY`,projectId);if(!p||uuid(p.id)!==projectId)throw invalid();return label(p.name,60);}
const select=`SELECT ${bytes('t.id',36)} id,${bytes('t.project_id',36)} projectId,${bytes('t.agent_id',36)} employeeId,
 ${bytes('t.title',320)} title,${bytes('a.name',240)} employee,${bytes('t.status',16)} status,
 CASE WHEN typeof(t.updated_at)='integer' AND t.updated_at BETWEEN 0 AND ${MAX_TIME} THEN t.updated_at END updatedAt,
 CASE WHEN typeof(a.employment_version)='integer' AND a.employment_version BETWEEN 0 AND 9007199254740991 THEN a.employment_version END employmentVersion,
 typeof(a.fired_at) employmentKind FROM tasks t LEFT JOIN agents a ON a.id=t.agent_id WHERE`;
function row(r,projectId,projectName){if(!r||r.employmentKind!=='null')throw invalid();return taskBinding({id:uuid(r.id),projectId:uuid(r.projectId),employeeId:uuid(r.employeeId),title:label(r.title,80),project:projectName,employee:label(r.employee,60),status:decode(r.status,16),updatedAt:r.updatedAt,employmentVersion:r.employmentVersion});}
function list(h,revision,projectId){return snapshot(h,()=>{
 calendar(h,revision);const name=project(h,projectId);
 const rows=h.all(`${select} t.project_id=? COLLATE BINARY AND (a.fired_at IS NULL OR a.id IS NULL) ORDER BY t.id LIMIT ?`,projectId,LIMIT+1);
 if(rows.length>LIMIT)throw invalid();const choices=rows.map(r=>row(r,projectId,name));
 if(choices.some(x=>x.projectId!==projectId)||new Set(choices.map(x=>x.id)).size!==choices.length)throw invalid();
 return {revision,projectId,project:name,choices};
});}
function exactTask(h,projectId,taskId,employeeId){if(!id(taskId)||!id(employeeId))throw invalid();const name=project(h,projectId),r=h.get(`${select} t.id=? COLLATE BINARY AND t.project_id=? COLLATE BINARY AND t.agent_id=? COLLATE BINARY`,taskId,projectId,employeeId),result=row(r,projectId,name);if(result.id!==taskId||result.projectId!==projectId||result.employeeId!==employeeId)throw invalid();return result;}
function verifyTask(h,binding){if(!h.db.isTransaction)throw invalid();const v=taskBinding(binding),actual=exactTask(h,v.projectId,v.id,v.employeeId);if(JSON.stringify(actual)!==JSON.stringify(v))throw invalid();return actual;}
function current(h,revision,appointmentId){return snapshot(h,()=>{
 const cal=calendar(h,revision);if(!id(appointmentId))throw invalid();const e=cal.events.find(x=>x.id===appointmentId);if(!e||!e.taskId)throw invalid();
 const base={revision,appointmentId,taskId:e.taskId,projectId:e.taskProjectId,employeeId:e.employeeId};
 let linked;try{linked=exactTask(h,e.taskProjectId,e.taskId,e.employeeId);}catch{return {...base,status:'unavailable',task:null};}
 if(linked.employeeId!==e.employeeId)return {...base,status:'unavailable',task:null};
 return {...base,status:'recorded',task:linked};
});}
module.exports={projects,list,current,taskBinding,verifyTask,LIMIT,PROJECTS};
