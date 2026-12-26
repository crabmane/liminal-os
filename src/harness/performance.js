'use strict';
// Owner-accepted checked task records, not XP or automatic quality claims. There is no
// new store or grant: accepted evidence is a typed append-only event in the existing log.
const { createHash }=require('node:crypto');
const { check: eventData }=require('./events');
const tools=require('./tools');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
const CHECK=/^[a-z][a-z0-9-]{0,31}$/;
const id=v=>typeof v==='string'&&UUID.test(v);
const stamp=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const own=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const excerpt=(v,n=600)=>tools.redact(typeof v==='string'?v:'').slice(0,n);
const RECENT=12, SCAN=50;

// Parse only known event structures, including from a restored database. Never treat
// an accepted event or a passed-looking string alone as evidence.
function eventRow(row,type) {
  if(!row||row.type!==type||!Number.isSafeInteger(row.id)||row.id<1||!stamp(row.at))return null;
  let data;try{data=JSON.parse(row.data);eventData(type,data);}catch{return null;}
  return {...row,data};
}
function scoped(h,agentId,taskId,type,predicate) {
  for(const row of h.all('SELECT id,at,type,agent_id,task_id,data FROM events WHERE agent_id=? AND task_id=? AND type=? ORDER BY id DESC LIMIT 1000',agentId,taskId,type)){
    const e=eventRow(row,type);if(e&&predicate(e.data))return e;
  }
  return null;
}
function exactEvent(h,eventId,type,agentId,taskId) {
  return eventRow(h.get('SELECT id,at,type,agent_id,task_id,data FROM events WHERE id=? AND agent_id=? AND task_id=? AND type=?',eventId,agentId,taskId,type),type);
}
function taskRecord(h,agentId,taskId){
  if(!id(agentId)||!id(taskId))return null;
  const t=h.get("SELECT id,project_id,title,result,finished_at FROM tasks WHERE id=? AND agent_id=? AND status='done'",taskId,agentId);
  if(!t||!id(t.project_id)||!stamp(t.finished_at))return null;
  const done=scoped(h,agentId,taskId,'task.state',d=>d.status==='done');
  const created=scoped(h,agentId,taskId,'task.created',()=>true);
  const project=h.get('SELECT name FROM projects WHERE id=?',t.project_id);
  return done&&created&&created.id<done.id&&project?{t,done,created,project}:null;
}
function callRecord(h,agentId,taskId,callId,checkName) {
  if(!id(callId)||typeof checkName!=='string'||!CHECK.test(checkName))return null;
  const call=h.get(`SELECT c.id,c.digest,CASE WHEN typeof(c.args)='text' AND length(CAST(c.args AS BLOB))<=32768 THEN CAST(c.args AS BLOB) END argsBytes,a.id AS aid,a.digest AS approval_digest FROM tool_calls c
    JOIN approvals a ON a.call_id=c.id AND a.task_id=c.task_id
    WHERE c.id=? AND c.task_id=? AND c.tool='run_check' AND c.state='done' AND c.risk='command' AND a.status='used'`,callId,taskId);
  if(!call||!id(call.aid)||call.digest!==call.approval_digest)return null;
  let args;try{
    if(!(call.argsBytes instanceof Uint8Array))return null;
    const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(call.argsBytes);
    args=JSON.parse(raw);
    // Harness stores JSON.stringify(args). Do not validate an ambiguous
    // duplicate property or invalid UTF-8 via the semantic digest alone.
    if(!Buffer.from(JSON.stringify(args),'utf8').equals(Buffer.from(call.argsBytes)))return null;
  }catch{return null;}
  if(!own(args,['name'])||typeof args.name!=='string'||args.name.trim().toLowerCase()!==checkName||tools.digest('run_check',args)!==call.digest)return null;
  const approval=scoped(h,agentId,taskId,'approval.decided',d=>d.approvalId===call.aid&&d.decision==='approved');
  const finished=scoped(h,agentId,taskId,'step.tool',d=>d.callId===callId&&d.tool==='run_check'&&d.outcome==='ok');
  return approval&&finished?{call,approval,finished}:null;
}
function checkRecord(h,agentId,taskId,run){
  if(!run||!id(run.id)||run.task_id!==taskId||run.by!=='agent'||run.status!=='passed'||run.exit_code!==0||!stamp(run.finished_at))return null;
  const pass=scoped(h,agentId,taskId,'check.run',d=>d.runId===run.id&&d.by==='agent'&&d.status==='passed'&&d.exitCode===0&&d.check===run.name&&id(d.callId));
  if(!pass)return null; // Older unlinked check runs cannot be retrospectively attributed.
  const call=callRecord(h,agentId,taskId,pass.data.callId,run.name);
  return call&&call.approval.id<pass.id&&pass.id<call.finished.id?{pass,...call}:null;
}

function candidate(h,agentId,taskId,run){
  const tr=taskRecord(h,agentId,taskId), cr=checkRecord(h,agentId,taskId,run);
  if(!tr||!cr||tr.t.project_id!==run.project_id||tr.created.id>=cr.approval.id||cr.finished.id>=tr.done.id||run.finished_at>tr.t.finished_at)return null;
  const scripted=tr.created.data.scripted||!!scoped(h,agentId,taskId,'step.model',d=>d.provider==='scripted');
  const evidence={projectId:tr.t.project_id,checkRunId:run.id,checkName:run.name,callId:cr.call.id,approvalId:cr.call.aid,
    approvalEventId:cr.approval.id,checkEventId:cr.pass.id,toolEventId:cr.finished.id,doneEventId:tr.done.id,scripted};
  const fingerprint=digest([agentId,taskId,evidence,tr.t.title,tr.project.name,tr.t.finished_at,tr.t.result,run.finished_at,run.command,run.output]);
  return {agentId,taskId,title:excerpt(tr.t.title,100),project:excerpt(tr.project.name,100),taskFinishedAt:tr.t.finished_at,
    report:excerpt(tr.t.result),checkOutput:excerpt(run.output),checkFinishedAt:run.finished_at,exitCode:0,...evidence,fingerprint};
}

// Verify a saved acceptance against durable task/call/approval and linked check events.
// The detailed check-run cache may be pruned later; the typed check event remains.
// A backup is not signed proof of authenticity; this is a validated stored history.
function acceptedRecord(h,row,agentId){
  const e=eventRow(row,'performance.accepted'), t=e&&taskRecord(h,agentId,e.task_id), d=e?.data;
  if(!t||e.agent_id!==agentId||!id(d.projectId)||d.projectId!==t.t.project_id||!id(d.checkRunId)||!id(d.callId)||!id(d.approvalId)
    ||!CHECK.test(d.checkName)||!HEX.test(d.fingerprint)||d.doneEventId!==t.done.id||e.id<=t.done.id)return null;
  const pass=exactEvent(h,d.checkEventId,'check.run',agentId,e.task_id);
  const call=callRecord(h,agentId,e.task_id,d.callId,d.checkName);
  if(!pass||!call||pass.data.runId!==d.checkRunId||pass.data.callId!==d.callId||pass.data.check!==d.checkName||pass.data.by!=='agent'
    ||pass.data.status!=='passed'||pass.data.exitCode!==0||call.call.aid!==d.approvalId||call.approval.id!==d.approvalEventId
    ||call.finished.id!==d.toolEventId||!(t.created.id<call.approval.id&&call.approval.id<pass.id&&pass.id<call.finished.id&&call.finished.id<t.done.id))return null;
  const scripted=t.created.data.scripted||!!scoped(h,agentId,e.task_id,'step.model',x=>x.provider==='scripted');
  if(d.scripted!==scripted)return null;
  const run=h.get('SELECT id,task_id,project_id,name,command,by,status,exit_code,output,finished_at FROM check_runs WHERE id=?',d.checkRunId);
  if(run&&candidate(h,agentId,e.task_id,run)?.fingerprint!==d.fingerprint)return null;
  return {eventId:e.id,acceptedAt:e.at,agentId,taskId:e.task_id,title:excerpt(t.t.title,100),project:excerpt(t.project.name,100),
    checkName:d.checkName,checkRunId:d.checkRunId,checkEventId:pass.id,checkFinishedAt:pass.at,scripted:!!scripted,detailRetained:!!run};
}

function performanceView(h,agentId){
  if(!id(agentId))throw Error('Select an employee.');
  const a=h.agent(agentId);
  const accepted=[], seen=new Set(), rows=h.all("SELECT id,at,type,agent_id,task_id,data FROM events WHERE agent_id=? AND type='performance.accepted' ORDER BY id ASC",agentId);
  let invalidRecords=0;
  for(const row of rows){
    const r=acceptedRecord(h,row,agentId);
    if(!r||seen.has(r.taskId)){invalidRecords++;continue;}
    seen.add(r.taskId);accepted.push(r);
  }
  accepted.sort((a,b)=>b.eventId-a.eventId);
  const candidates=[], listed=new Set();
  if(a.firedAt==null) for(const run of h.all(`SELECT r.id,r.task_id,r.project_id,r.name,r.command,r.by,r.status,r.exit_code,r.output,r.finished_at FROM check_runs r JOIN tasks t ON t.id=r.task_id
    WHERE t.agent_id=? AND t.status='done' AND r.by='agent' AND r.status='passed' AND r.exit_code=0
    AND NOT EXISTS(SELECT 1 FROM events e WHERE e.task_id=t.id AND e.type='performance.accepted')
    ORDER BY r.finished_at DESC,r.rowid DESC LIMIT ?`,agentId,SCAN)){
    const c=candidate(h,agentId,run.task_id,run);
    if(c&&!listed.has(c.taskId)){listed.add(c.taskId);candidates.push(c);}
    if(candidates.length===RECENT)break;
  }
  // Count every validated, deduplicated record, not just the latest 12 displayed.
  const acceptedScriptedTotal=accepted.filter(r=>r.scripted).length;
  return {version:1,agentId,former:a.firedAt!=null,acceptedTotal:accepted.length,acceptedScriptedTotal,
    acceptedOtherTotal:accepted.length-acceptedScriptedTotal,invalidRecords,accepted:accepted.slice(0,RECENT),candidates};
}

function acceptPerformance(h,input){
  if(!own(input,['agentId','taskId','checkRunId','fingerprint'])||![input.agentId,input.taskId,input.checkRunId].every(id)
    ||typeof input.fingerprint!=='string'||!HEX.test(input.fingerprint))throw Error('Review an exact checked task first.');
  return h.events.transaction(()=>{
    h.activeAgent(input.agentId);
    if(h.get("SELECT 1 FROM events WHERE task_id=? AND type='performance.accepted'",input.taskId))throw Error('This task already has an accepted review record.');
    const c=candidate(h,input.agentId,input.taskId,h.get('SELECT id,task_id,project_id,name,command,by,status,exit_code,output,finished_at FROM check_runs WHERE id=?',input.checkRunId));
    if(!c||c.fingerprint!==input.fingerprint)throw Error('The checked task evidence changed or is not eligible. Review it again.');
    const {projectId,checkRunId,checkName,callId,approvalId,approvalEventId,checkEventId,toolEventId,doneEventId,fingerprint,scripted}=c;
    const e=h.events.append('performance.accepted',{projectId,checkRunId,checkName,callId,approvalId,approvalEventId,checkEventId,toolEventId,doneEventId,fingerprint,scripted},
      {agentId:input.agentId,taskId:input.taskId});
    return {eventId:e.id,taskId:input.taskId};
  });
}
module.exports={performanceView,acceptPerformance,acceptedRecord};
