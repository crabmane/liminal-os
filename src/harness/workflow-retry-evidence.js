'use strict';
// A conservative local automatic-retry gate. It is NOT an idempotency proof
// for provider requests or external actions. No tool is executed here.
const {canonicalEvent}=require('./department-performance');
const {validUsage}=require('./task-budget');
const tools=require('./tools');
const READS=new Set(['list_files','read_file','search_files','recall','git_status','git_diff','git_log']);
const MAX_CALLS=256,MAX_EVENTS=1024,MAX_BODY=32768,MAX_BYTES=2*1024*1024,MAX_RUN_SCAN=32768;
const benign=new Set(['task.created','task.state','task.priority','agent.state','workflow.step','step.model','step.dispatch','step.tool','provider.error','task.budget','task.budget_unavailable','memory.business-context']);
const BLOCK='Automatic retry withheld: prior attempts contain non-read or unverified tool/task evidence. Review earlier work before starting a new run.';
const positive=x=>Number.isSafeInteger(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0&&!Object.is(x,-0);
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const invalid=()=>Error(BLOCK);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const bytes=(col,n)=>`CASE WHEN typeof(${col})='text' AND length(CAST(${col} AS BLOB))<=${n} THEN CAST(${col} AS BLOB) END`;
function decode(b,n){if(!(b instanceof Uint8Array)||b.byteLength<1||b.byteLength>n)throw invalid();const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);if(s.charCodeAt(0)===0xfeff)throw invalid();return s;}
function id(b){const s=decode(b,36);if(!uuid(s))throw invalid();return s;}
function readUsage(b){const raw=decode(b,512),v=JSON.parse(raw);if(!exact(v,['steps','tokensIn','tokensOut','estimated','ms'])||!validUsage(v)||JSON.stringify({steps:v.steps,tokensIn:v.tokensIn,tokensOut:v.tokensOut,estimated:v.estimated,ms:v.ms})!==raw)throw invalid();return v;}
function inspectAttempt(h,q,row,taskId){
 const usage=readUsage(row.usage);
 // Any child, approval, recorded project check or saved task memory makes
 // this attempt ineligible, including denials and unclear historical states.
 if(h.get('SELECT 1 FROM tasks WHERE parent_id=? LIMIT 1',taskId)||h.get('SELECT 1 FROM approvals WHERE task_id=? LIMIT 1',taskId)||h.get('SELECT 1 FROM check_runs WHERE task_id=? LIMIT 1',taskId)||h.get('SELECT 1 FROM memories WHERE task_id=? LIMIT 1',taskId))throw invalid();
 const calls=h.all(`SELECT ${bytes('id',36)} id,${bytes('tool',32)} tool,${bytes('risk',16)} risk,${bytes('state',16)} state,${bytes('args',MAX_BODY)} args,${bytes('digest',64)} digest,typeof(child_id) childKind,
 CASE WHEN typeof(seq)='integer' AND seq BETWEEN 0 AND 9007199254740991 THEN seq END seq FROM tool_calls WHERE task_id=? COLLATE BINARY ORDER BY seq LIMIT ?`,taskId,MAX_CALLS+1);
 if(calls.length>MAX_CALLS||calls.reduce((n,c)=>n+(c.args?.byteLength??0),0)>MAX_BYTES)throw invalid();
 const byCall=new Map(),seqs=new Set();
 for(const c of calls){
  const callId=id(c.id),tool=decode(c.tool,32),risk=decode(c.risk,16),state=decode(c.state,16),digest=decode(c.digest,64),raw=decode(c.args,MAX_BODY),args=JSON.parse(raw);
  if(byCall.has(callId)||!count(c.seq)||seqs.has(c.seq)||c.childKind!=='null'||!READS.has(tool)||!Object.hasOwn(tools.TOOLS,tool)||tools.TOOLS[tool].risk!=='read'||risk!=='read'||!['done','error'].includes(state)||
    tools.checkArgs(tool,args)!==null||JSON.stringify(args)!==raw||!/^[a-f0-9]{64}$/.test(digest)||tools.digest(tool,args)!==digest)throw invalid();
  seqs.add(c.seq);byCall.set(callId,{tool,risk,state,seq:c.seq});
 }
 // Bounded actual task-specific typed lifecycle receipts. The count of model
 // tool requests and every settled tool record have to correspond. Do not
 // rely on an empty call table if retained events say work was requested.
 const ev=h.all(`SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END id,CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END at,
 ${bytes('agent_id',36)} agent,${bytes('type',32)} type,${bytes('data',MAX_BODY)} data FROM events
 WHERE task_id=? COLLATE BINARY ORDER BY id LIMIT ?`,taskId,MAX_EVENTS+1);
 if(ev.length>MAX_EVENTS||ev.reduce((n,e)=>n+(e.data?.byteLength??0),0)>MAX_BYTES)throw invalid();
 const events=ev.map(e=>{const type=decode(e.type,32),data=canonicalEvent(type,e.data);if(!positive(e.id)||!count(e.at)||id(e.agent)!==q.agentId||!data||!benign.has(type)||type==='memory.business-context'&&data.privateReview||type==='step.dispatch'&&data.provider==='worker')throw invalid();return {id:e.id,at:e.at,type,data};});
 const created=events.filter(e=>e.type==='task.created'),terminal=events.filter(e=>e.type==='task.state'&&['done','failed','cancelled'].includes(e.data.status));
 if(created.length!==1||created[0].data.parentId!==null||terminal.length!==1||terminal[0].data.status!=='failed'||created[0].id>=terminal[0].id||terminal[0].at<row.finishedAt||terminal[0].at-row.finishedAt>1000)throw invalid();
 const workflow=events.filter(e=>e.type==='workflow.step'),running=workflow.filter(e=>e.data.status==='running'),retry=workflow.filter(e=>e.data.status==='retrying');
 if(running.length!==1||workflow.length!==running.length+retry.length||!positive(running[0].data.attempt)||running[0].data.attempt>q.attempt||workflow.some(e=>e.data.runId!==q.runId||e.data.step!==q.stepId||e.data.kind!=='agent'||e.data.attempt!==running[0].data.attempt)||!(created[0].id<running[0].id&&running[0].id<terminal[0].id))throw invalid();
 const attempt=running[0].data.attempt,needRetry=q.phase==='due'||attempt<q.attempt;
 if(retry.length!==(needRetry?1:0)||retry.length&&retry[0].id<=terminal[0].id||(attempt===q.attempt)!==(taskId===q.taskId))throw invalid();
 const models=events.filter(e=>e.type==='step.model'),results=events.filter(e=>e.type==='step.tool');
 if(models.length!==usage.steps||models.reduce((n,e)=>n+e.data.toolCalls,0)!==calls.length||results.length!==calls.length||models.some((e,i)=>e.data.seq!==i+1||!count(e.data.toolCalls)||e.data.toolCalls>4))throw invalid();
 if(events.some(e=>e.id<created[0].id||e.id>terminal[0].id&&e.type!=='workflow.step'&&!(e.type==='agent.state'&&e.data.state==='failed')))throw invalid();
 const dispatches=events.filter(e=>e.type==='step.dispatch'),dispatchById=new Map();
 for(const [i,e] of dispatches.entries()){if(!uuid(e.data.attemptId)||dispatchById.has(e.data.attemptId)||e.data.ordinal!==i+1||e.id<=running[0].id||e.id>=terminal[0].id)throw invalid();dispatchById.set(e.data.attemptId,e);}
 const used=new Set(),latestBefore=e=>dispatches.findLast(d=>d.id<e.id);
 for(const e of models){const d=dispatchById.get(e.data.attemptId);if(!d||d!==latestBefore(e)||used.has(e.data.attemptId)||d.data.provider!==e.data.provider||e.data.worker!=null)throw invalid();used.add(e.data.attemptId);}
 // A working-state receipt is emitted after reservation and before reply.
 // Its presence cannot corroborate a missing or already settled reservation.
 const worked=new Set();
 for(const e of events.filter(e=>e.type==='agent.state'&&e.data.state==='working')){
  const d=latestBefore(e);if(!d||worked.has(d.data.attemptId)||models.some(m=>m.data.attemptId===d.data.attemptId&&m.id<e.id))throw invalid();worked.add(d.data.attemptId);
 }
 // A reservation abandoned before another one can be legitimate only
 // across an actual Stop All/restart queue-and-running transition. The
 // final unresolved reservation must instead have recorded provider failure
 // or that same interruption path (e.g. resume reached the dispatch budget).
 for(const [i,d] of dispatches.entries()){
  if(used.has(d.data.attemptId))continue;
  const next=dispatches[i+1]?.id??terminal[0].id,between=events.filter(e=>e.id>d.id&&e.id<next);
  const queue=between.find(e=>e.type==='task.state'&&e.data.status==='queued'&&['Stopped with Stop All.','Resumed after a restart.'].includes(e.data.reason));
  const resumed=queue&&between.some(e=>e.id>queue.id&&e.type==='task.state'&&e.data.status==='running');
  if(!(resumed||i===dispatches.length-1&&between.some(e=>e.type==='provider.error')))throw invalid();
 }
 // Each settled result must follow the model turn and precede terminal failure.
 for(const [i,m] of models.entries()){
  const nextDispatch=dispatches.find(d=>d.id>m.id)?.id??terminal[0].id;
  if(results.filter(e=>e.id>m.id&&e.id<nextDispatch).length!==m.data.toolCalls)throw invalid();
 }
 for(const e of results)if(e.id<=running[0].id||e.id>=terminal[0].id)throw invalid();
 const seen=new Set();for(const e of results){const d=e.data,c=byCall.get(d.callId);if(!c||seen.has(d.callId)||d.tool!==c.tool||d.risk!==c.risk||d.seq!==c.seq||d.outcome!==(c.state==='done'?'ok':'error'))throw invalid();seen.add(d.callId);}
 return {attempt,runningId:running[0].id,terminalId:terminal[0].id,retryId:retry[0]?.id??null,retryAt:retry[0]?.at??null};
}
// A reset pointer and missing workflow_tasks row cannot make a prior
// dispatch into a fresh station. Scan a fixed recent ledger window; if the
// run's beginning isn't in it, evidence is insufficient. Raw task data stays
// in the existing DB, and only bounded workflow lifecycle payloads are read.
function stationHistory(h,q){
 try{
  if(!h?.db?.isTransaction||!h.events.pending||!uuid(q.runId))return null;
  const floor=h.get('SELECT id FROM events ORDER BY id DESC LIMIT 1 OFFSET ?',MAX_RUN_SCAN-1)?.id??1;
  const ev=h.all(`SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END id,
  CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END at,
  ${bytes('type',32)} type,${bytes('data',MAX_BODY)} data,
  ${bytes('agent_id',36)} agent,typeof(agent_id) agentKind,${bytes('task_id',36)} task,typeof(task_id) taskKind
  FROM events WHERE id>=? AND CAST(type AS TEXT) LIKE 'workflow.%' AND
   CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=${MAX_BODY} AND json_valid(data)
    THEN CASE WHEN json_type(data,'$.runId')='text' THEN (json_extract(data,'$.runId')=? OR instr(data,?)>0)
      ELSE (CAST(type AS TEXT) IN ('workflow.run','workflow.step') OR instr(data,?)>0) END
    ELSE CAST(type AS TEXT) IN ('workflow.run','workflow.step') END ORDER BY id LIMIT ?`,floor,q.runId,q.runId,q.runId,MAX_EVENTS+1);
  if(ev.length>MAX_EVENTS||ev.reduce((n,e)=>n+(e.data?.byteLength??0),0)>MAX_BYTES)return null;
  let state=null,latest=null,begin=null;const steps=new Map(q.steps.map(s=>[s.id,s])),station=[],lifecycles=new Map();
  for(const e of ev){
   const type=decode(e.type,32),d=canonicalEvent(type,e.data);
   if(!positive(e.id)||!count(e.at)||!d||!['workflow.run','workflow.step'].includes(type)||d.runId!==q.runId)return null;
   if(type==='workflow.run'){
    if(d.workflow!==q.name||d.trigger!==q.trigger||!['running','waiting'].includes(d.status)||d.status===state)return null;
    if(state===null){if(d.status!=='running'||!count(q.startedAt)||e.at<q.startedAt||e.at-q.startedAt>1000)return null;begin=e.id;}
    state=d.status;latest=e.id;
   }else{
    const s=steps.get(d.step);if(!begin||!s||s.kind!==d.kind||!count(d.attempt)||d.attempt>4)return null;
    if(s.kind==='agent'){
      if(id(e.agent)!==s.agentId)return null;
      if(['running','retrying'].includes(d.status)){if(e.taskKind!=='text'||!uuid(id(e.task)))return null;}
      else if(e.taskKind!=='null')return null;
    }else if(e.agentKind!=='null'||e.taskKind!=='null')return null;
    const taskId=e.taskKind==='null'?null:id(e.task),old=lifecycles.get(d.step),settled=['done','failed','cancelled','skipped'];
    if(old&&settled.includes(old.status))return null;
    if(s.kind==='agent'){
      if(d.status==='running'){
        if(old?(old.status!=='retrying'||d.attempt!==old.attempt+1):d.attempt!==1)return null;
        if(old?.latestTask===taskId)return null;
      }else if(d.status==='retrying'){
        if(old?.status!=='running'||old.attempt!==d.attempt||old.latestTask!==taskId||d.attempt>s.retries)return null;
      }else if(!settled.includes(d.status)||(old?d.attempt!==old.attempt:!(d.attempt===0&&['cancelled','skipped'].includes(d.status)||d.attempt===1&&d.status==='failed')))return null;
    }else if(s.kind==='approval'){
      if(d.attempt!==0||d.status==='waiting'&&old||d.status!=='waiting'&&(!settled.includes(d.status)||old?.status!=='waiting'&&!['cancelled','skipped'].includes(d.status)))return null;
    }else if(s.kind==='check'){
      if(d.status==='waiting'){if(old||d.attempt!==1)return null;}
      else if(d.status==='running'){if(old&&old.status!=='waiting'||d.attempt!==1)return null;}
      else if(!settled.includes(d.status)||d.attempt!==(old?.attempt??0))return null;
    }else if(old||d.attempt!==0||!settled.includes(d.status))return null;
    lifecycles.set(d.step,{status:d.status,attempt:d.attempt,latestTask:taskId??old?.latestTask??null});
    if(d.step===q.stepId)station.push({id:e.id,status:d.status,attempt:d.attempt,taskId});
   }
  }
  if(!begin||!latest||state!==q.runStatus)return null;
  const rows=h.all('SELECT step_id,status,attempt,task_id FROM workflow_steps WHERE run_id=? LIMIT 25',q.runId);
  if(rows.length!==steps.size)return null;
  for(const x of rows){const old=lifecycles.get(x.step_id);if(!steps.has(x.step_id)||x.status!==(old?.status==='retrying'?'pending':old?.status??'pending')||x.attempt!==(old?.attempt??0)||x.task_id!==(old?.latestTask??null))return null;}
  return station;
 }catch{return null;}
}
function safeRetry(h,q){
 // Called only inside the existing workflow writer transaction; there is no
 // renderer authority or new network/dispatch path.
 try{
  if(!h?.db?.isOpen||!h.db.isTransaction||!h.events.pending||!uuid(q.runId)||!uuid(q.projectId)||!uuid(q.agentId)||!uuid(q.taskId)||typeof q.stepId!=='string'||q.stepId.length>32||!(/^[a-z][a-z0-9-]*$/.test(q.stepId))||!positive(q.attempt)||q.attempt>3||!['schedule','due'].includes(q.phase))return false;
  const rows=h.all(`SELECT ${bytes('w.task_id',36)} id,${bytes('t.project_id',36)} project,${bytes('t.agent_id',36)} agent,${bytes('t.status',16)} status,typeof(t.parent_id) parentKind,
    CASE WHEN typeof(t.depth)='integer' THEN t.depth END depth,CASE WHEN typeof(t.finished_at)='integer' AND t.finished_at BETWEEN 0 AND 8640000000000000 THEN t.finished_at END finishedAt,${bytes('t.usage',512)} usage
    FROM workflow_tasks w LEFT JOIN tasks t ON t.id=w.task_id WHERE w.run_id=? COLLATE BINARY AND w.step_id=? COLLATE BINARY LIMIT 4`,q.runId,q.stepId);
  if(rows.length!==q.attempt||!Array.isArray(q.history)||q.history.length!==q.attempt*2-(q.phase==='schedule'?1:0))return false;
  const byAttempt=new Map(),ids=new Set();
  for(const row of rows){const taskId=id(row.id);if(ids.has(taskId)||id(row.project)!==q.projectId||id(row.agent)!==q.agentId||decode(row.status,16)!=='failed'||row.parentKind!=='null'||row.depth!==0||!count(row.finishedAt))throw invalid();ids.add(taskId);const e=inspectAttempt(h,q,row,taskId);if(byAttempt.has(e.attempt))throw invalid();byAttempt.set(e.attempt,e);}
  let prior=null;for(let i=1;i<=q.attempt;i++){const e=byAttempt.get(i),running=q.history[(i-1)*2],retry=q.history[(i-1)*2+1];if(!e||prior&&!(prior.retryId!==null&&prior.retryId<e.runningId)||running?.id!==e.runningId||running.status!=='running'||running.attempt!==i||(e.retryId===null?retry!==undefined:retry?.id!==e.retryId||retry.status!=='retrying'||retry.attempt!==i))throw invalid();prior=e;}
  if(q.phase==='due'&&(!count(q.retryAt)||!count(q.retryBase)||q.retryAt!==prior.retryAt+q.retryBase*2**(q.attempt-1)))return false;
  return true;
 }catch{return false;}
}
module.exports={safeRetry,stationHistory,BLOCK,MAX_CALLS,MAX_EVENTS,MAX_RUN_SCAN};
