'use strict';
// Narrow, read-only projection for an already-open Harness; no messages or
// full task/provider/tool payloads are sent to the renderer.
const {check,TASK_STATES}=require('./events');
const {redact}=require('./tools');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id=v=>typeof v==='string'&&UUID.test(v);
const label=v=>typeof v==='string'&&v.length<=120&&v.length>0&&redact(v)===v&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v)?v:'Label unavailable';
const date=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const number=v=>Number.isSafeInteger(v)&&v>=0?String(v):'unavailable';
const outcomes={
  'task.created':d=>d.scripted?'Task created (scripted, not AI)':'Task created (not marked scripted)',
  'task.state':d=>'Recorded task state: '+d.status,
  'task.budget':d=>'Budget limit recorded ('+number(d.used)+' of '+number(d.max)+')',
  'task.budget_unavailable':()=> 'Budget unavailable',
  'step.dispatch':d=>'Dispatch attempt reserved: '+number(d.ordinal),
  'step.model':d=>d.provider==='scripted'?'Scripted response recorded (not AI)':'Model response recorded (capability not independently verified)',
  'step.tool':d=>'Tool outcome: '+d.outcome,
  'approval.requested':()=> 'Approval requested',
  'approval.decided':d=>'Approval decision: '+d.decision,
  'provider.error':()=> 'Provider error recorded',
  'performance.accepted':()=> 'Owner accepted checked task evidence'
};
function roster(h){
  const rows=h.all(`SELECT CASE WHEN length(t.id)=36 THEN t.id END id,
    CASE WHEN typeof(t.title)='text' AND length(CAST(t.title AS BLOB))<=480 THEN t.title END title,
    CASE WHEN typeof(p.name)='text' AND length(CAST(p.name AS BLOB))<=480 THEN p.name END project,
    CASE WHEN t.status IN ('queued','running','approval','waiting','done','failed','cancelled') THEN t.status END status
    FROM tasks t JOIN projects p ON p.id=t.project_id ORDER BY t.created_at DESC,t.id LIMIT 51`);
  return {tasks:rows.slice(0,50).filter(r=>id(r.id)).map(r=>({id:r.id,title:label(r.title),project:label(r.project),status:TASK_STATES.includes(r.status)?r.status:'unavailable'})),omitted:rows.length>50};
}
function projectEvents(rows,taskId){
  if(!id(taskId)||!Array.isArray(rows)||rows.length>101)throw Error('Invalid event selection.');
  let prior=0,invalid=0,unrecognized=0;
  const events=[];
  for(const [index,e] of rows.entries()){
    if(index>=100)break;
    if(!e||e.taskId!==taskId||!Number.isSafeInteger(e.id)||e.id<=prior||!date(e.at))throw Error('Invalid event selection.');
    prior=e.id;
    if(typeof e.type!=='string'){invalid++;continue;}
    if(!Object.hasOwn(outcomes,e.type)){unrecognized++;continue;}
    try{
      if(typeof e.data!=='string'||e.data.length>8192)throw Error('Invalid data');
      const parsed=JSON.parse(e.data);
      // EventLog stores exactly this checked serialization. A duplicate key,
      // malformed or noncanonical old row is never represented as a fact.
      if(check(e.type,parsed)!==e.data)throw Error('Invalid serialization');
      events.push({id:e.id,at:new Date(e.at).toISOString(),label:outcomes[e.type](parsed)});
    }catch{invalid++;}
  }
  return {events,capped:rows.length>100,invalid,unrecognized};
}
function review(h,taskId){
  const task=roster(h).tasks.find(t=>t.id===taskId);
  if(!task)throw Error('Choose a listed task.');
  const rows=h.all(`SELECT id,at,task_id AS taskId,CASE WHEN typeof(type)='text' AND length(CAST(type AS BLOB))<=128 THEN type END type,
    CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=32768 THEN data END data
    FROM events WHERE task_id=? ORDER BY id LIMIT 101`,task.id);
  return {task,...projectEvents(rows,task.id)};
}
module.exports={roster,review,projectEvents};
