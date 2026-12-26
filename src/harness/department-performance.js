'use strict';
// Read-only owner report. Current active membership, all retained tasks in
// this world, no historic department attribution, no performance scores.
const {TASK_STATES,check:eventData}=require('./events');
const {workforceViewSnapshot,departmentRoster}=require('./workforce');
const {acceptedRecord}=require('./performance');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id=v=>typeof v==='string'&&v.length===36&&UUID.test(v);
const FORMAT='liminal-department-performance/1';
const LIMITS=Object.freeze({acceptances:32,events:1000,relatedRows:256,bytes:2*1024*1024});
const limitError=()=>Error('Department performance evidence exceeds reviewed bounds.');
function read(h,fn){
 if(!h?.db?.isOpen||h.db.isTransaction)throw Error('The department report is unavailable.');
 h.db.exec('BEGIN');try{const r=fn();h.db.exec('COMMIT');return r;}catch(e){try{h.db.exec('ROLLBACK');}catch{}throw e;}
}
function reportRoster(h){return read(h,()=>({departments:departmentRoster(h)}));}
// All SQL fragments below are fixed source-owned table/column lists. Bound
// complete evidence, including numeric-affinity columns (SQLite does not
// enforce rigid types), before invoking the accepted-record validator;
// never invoke unbounded employee performanceView per roster member.
function size(h,table,columns,where,args,rowLimit){
 const expression=columns.map(c=>`COALESCE(length(CAST(${c} AS BLOB)),0)`).join('+');
 const r=h.get(`SELECT COUNT(*) n,COALESCE(SUM(bytes),0) bytes FROM (SELECT ${expression} bytes FROM ${table} WHERE ${where} LIMIT ?)`,...args,rowLimit+1);
 if(!Number.isSafeInteger(r.n)||r.n>rowLimit||!Number.isSafeInteger(r.bytes)||r.bytes>LIMITS.bytes)throw limitError();return r.bytes;
}
function canonicalEvent(type,bytes){
 try{
  if(!(bytes instanceof Uint8Array)||bytes.byteLength>32768)throw Error();
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);if(raw.length>8192)throw Error();
  const obj=JSON.parse(raw);if(!Buffer.from(eventData(type,obj),'utf8').equals(Buffer.from(bytes)))throw Error();
  return obj;
 }catch{return null;}
}
function boundedEvidence(h,taskId,agentId,checkRunId){
 // Resolve the task first; do not look up a foreign project's prose or
 // an unrelated check run just because a corrupt receipt names one.
 const t=h.get(`SELECT CASE WHEN typeof(project_id)='text' AND length(CAST(project_id AS BLOB))=36 THEN project_id END projectId
 FROM tasks WHERE id=? AND agent_id=? AND status='done'`,taskId,agentId);
 if(!t||!id(t.projectId)||!id(checkRunId))return false;
 const checkLink=h.get(`SELECT CASE WHEN typeof(task_id)='text' AND length(CAST(task_id AS BLOB))=36 THEN task_id END taskId FROM check_runs WHERE id=?`,checkRunId);
 if(checkLink&&checkLink.taskId!==taskId)return false;
 let bytes=0;
 bytes+=size(h,'tasks',['id','project_id','agent_id','parent_id','depth','title','goal','status','budget','usage','result','error','created_at','updated_at','finished_at','priority'],'id=? AND agent_id=?',[taskId,agentId],1);
 bytes+=size(h,'projects',['id','name','folder','created_at','git_base','git_source'],'id=?',[t.projectId],1);
 bytes+=size(h,'events',['id','at','type','agent_id','task_id','data'],'task_id=? AND agent_id=?',[taskId,agentId],LIMITS.events);
 bytes+=size(h,'tool_calls',['id','task_id','seq','tool','args','digest','risk','state','output','created_at','updated_at','ref','child_id'],'task_id=?',[taskId],LIMITS.relatedRows);
 bytes+=size(h,'approvals',['id','call_id','task_id','digest','summary','status','created_at','decided_at'],'task_id=?',[taskId],LIMITS.relatedRows);
 bytes+=size(h,'check_runs',['id','check_id','project_id','name','command','by','task_id','run_id','step_id','status','pid','exit_code','output','started_at','finished_at'],'id=? AND task_id=?',[checkRunId,taskId],1);
 if(bytes>LIMITS.bytes)throw limitError();
 // Retained typed evidence must decode strictly. Do not allow a duplicate
 // JSON key or invalid UTF-8 to become a seemingly valid checked event.
 const evidence=h.all(`SELECT type,CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=32768 THEN CAST(data AS BLOB) END bytes
 FROM events WHERE task_id=? AND agent_id=? AND type IN ('task.state','task.created','approval.decided','step.tool','check.run','step.model') LIMIT ?`,taskId,agentId,LIMITS.events+1);
 return evidence.every(e=>canonicalEvent(e.type,e.bytes)!==null);
}
const unavailable=reason=>({status:'unavailable',reason,records:null,unique:null,scripted:null,other:null,invalid:null});
function checked(h,departmentId,done){
 const rows=h.all(`SELECT CASE WHEN e.id BETWEEN 1 AND 9007199254740991 THEN e.id END id,
 CASE WHEN typeof(e.at)='integer' AND e.at BETWEEN 0 AND 8640000000000000 THEN e.at END at,
 CASE WHEN typeof(e.agent_id)='text' AND length(CAST(e.agent_id AS BLOB))=36 THEN e.agent_id END agent_id,
 CASE WHEN typeof(e.task_id)='text' AND length(CAST(e.task_id AS BLOB))=36 THEN e.task_id END task_id,
 CASE WHEN typeof(e.data)='text' AND length(CAST(e.data AS BLOB))<=32768 THEN CAST(e.data AS BLOB) END bytes
 FROM events e JOIN agents a ON a.id=e.agent_id
 WHERE a.department_id=? AND a.fired_at IS NULL AND e.type='performance.accepted' COLLATE BINARY
 ORDER BY e.id LIMIT ?`,departmentId,LIMITS.acceptances+1);
 if(rows.length>LIMITS.acceptances)return unavailable('record-limit');
 const seen=new Set();let scripted=0,other=0,invalid=0;
 try{
  for(const r of rows){
   const d=canonicalEvent('performance.accepted',r.bytes);
   if(!d||!id(r.agent_id)||!id(r.task_id)||!Number.isSafeInteger(r.id)||r.id<1||!Number.isSafeInteger(r.at)||r.at<0||seen.has(r.task_id)||!boundedEvidence(h,r.task_id,r.agent_id,d.checkRunId)){invalid++;continue;}
   const verified=acceptedRecord(h,{id:r.id,at:r.at,type:'performance.accepted',agent_id:r.agent_id,task_id:r.task_id,data:Buffer.from(r.bytes).toString('utf8')},r.agent_id);
   if(!verified){invalid++;continue;}
   seen.add(r.task_id);if(verified.scripted)scripted++;else other++;
  }
 }catch(e){if(e.message===limitError().message)return unavailable('evidence-limit');throw e;}
 if(seen.size>done||scripted+other!==seen.size||seen.size+invalid!==rows.length)throw Error('Department evidence counts are inconsistent.');
 return {status:'revalidated',reason:null,records:rows.length,unique:seen.size,scripted,other,invalid};
}
function departmentPerformance(h,departmentId){
 if(!id(departmentId))throw Error('Choose one listed department.');
 return read(h,()=>{
  const snapshot=workforceViewSnapshot(h,{projectId:null,department:departmentId,employeeId:null});
  const active=snapshot.entries.filter(e=>!e.former);
  const states=Object.fromEntries(TASK_STATES.map(state=>[state,active.reduce((n,e)=>n+e.counts[state],0)]));
  const total=Object.values(states).reduce((a,b)=>a+b,0),terminal=states.done+states.failed+states.cancelled;
  if(!Number.isSafeInteger(total)||total<0||total>1000000)throw Error('Department performance counts are inconsistent.');
  return {format:FORMAT,departmentId,activeMembers:active.length,recorded:{total,terminal,states},accepted:checked(h,departmentId,states.done)};
 });
}
module.exports={departmentPerformance,reportRoster,FORMAT,LIMITS,read,canonicalEvent,boundedEvidence};
