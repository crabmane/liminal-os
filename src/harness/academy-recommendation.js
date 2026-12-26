'use strict';
// Follow-up practice, not certification, performance rating, task or grant.
// Re-use the canonical bounded acceptance validator used by the department report.
const {CATALOG}=require('./classes');
const {acceptedRecord}=require('./performance');
const {read,canonicalEvent,boundedEvidence,LIMITS}=require('./department-performance');
const FORMAT='liminal-academy-practice-recommendation/1';
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const PRACTICE=Object.freeze({id:'quality-assurance-engineer',title:CATALOG.find(c=>c.id==='quality-assurance-engineer').title});
function recommend(h,agentId){
 if(!uuid(agentId))throw Error('Choose a current employee.');
 return read(h,()=>{
  if(!h.get('SELECT 1 FROM agents WHERE id=? AND fired_at IS NULL',agentId))throw Error('Choose a current employee.');
  const unavailable=(reason)=>({format:FORMAT,agentId,status:'unavailable',reason,practice:null,evidence:null});
  const rows=h.all(`SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END id,
 CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END at,
 CASE WHEN typeof(task_id)='text' AND length(CAST(task_id AS BLOB))=36 THEN task_id END task_id,
 CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=32768 THEN CAST(data AS BLOB) END bytes
 FROM events WHERE agent_id=? AND type='performance.accepted' COLLATE BINARY ORDER BY id LIMIT ?`,agentId,LIMITS.acceptances+1);
  if(rows.length>LIMITS.acceptances)return unavailable('record-limit');
  const seen=new Set();let latest=null;
  try{
   for(const r of rows){
    const d=canonicalEvent('performance.accepted',r.bytes);
    if(!d||!uuid(r.task_id)||!positive(r.id)||!Number.isSafeInteger(r.at)||r.at<0||seen.has(r.task_id)||!boundedEvidence(h,r.task_id,agentId,d.checkRunId))continue;
    const evidence=acceptedRecord(h,{id:r.id,at:r.at,type:'performance.accepted',agent_id:agentId,task_id:r.task_id,data:Buffer.from(r.bytes).toString('utf8')},agentId);
    if(!evidence||!uuid(d.projectId)||!uuid(evidence.checkRunId)||!positive(evidence.checkEventId)||typeof evidence.scripted!=='boolean')continue;
    seen.add(r.task_id);
    latest={acceptanceEventId:evidence.eventId,taskId:evidence.taskId,projectId:d.projectId,checkRunId:evidence.checkRunId,checkEventId:evidence.checkEventId,scripted:evidence.scripted};
   }
  }catch(e){if(e.message==='Department performance evidence exceeds reviewed bounds.')return unavailable('evidence-limit');throw e;}
  return latest?{format:FORMAT,agentId,status:'recommended',reason:'accepted-checked-task',practice:PRACTICE,evidence:latest}:unavailable('no-validated-acceptance');
 });
}
module.exports={recommend,FORMAT};
