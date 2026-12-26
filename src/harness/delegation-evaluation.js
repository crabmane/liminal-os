'use strict';
// A fixed evidence rubric for one real retained settled collaboration handoff.
// No task dispatch, model, evaluation score, certification, promotion or grant.
const {types:{isProxy}}=require('node:util');
const {canonicalEvent,read}=require('./department-performance');
const {TERMINAL}=require('./events');
const {MAX_DEPTH,cleanName}=require('./index');
const tools=require('./tools');
const FORMAT='liminal-delegation-evidence-evaluation/1',WINDOW=10000,EVENTS=256,EVENT_BYTES=32768,TOTAL_BYTES=2*1024*1024;
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0);
const fail=()=>Error('Choose a current employee and reopen the delegation evaluation.');
const invalid=()=>Error('Invalid retained delegation evidence.');
const limit=()=>Error('Delegation evidence exceeds reviewed bounds.');
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function binding(input){
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==2)throw fail();
 const result={};for(const k of ['agentId','employmentVersion']){const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)throw fail();result[k]=d.value;}
 if(!uuid(result.agentId)||!count(result.employmentVersion))throw fail();return result;
}
// Use bounded exact TEXT/BLOB projections rather than pulling whole task,
// call, employee, provider or project records into the report path.
const text=(col,n)=>`CASE WHEN typeof(${col})='text' AND length(CAST(${col} AS BLOB))<=${n} THEN CAST(${col} AS BLOB) END`;
function decode(bytes,max){if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>max)throw invalid();try{const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);if(s.charCodeAt(0)===0xfeff)throw invalid();return s;}catch{throw invalid();}}
function identifier(bytes){const s=decode(bytes,36);if(!uuid(s))throw invalid();return s;}
function terminal(bytes){const s=decode(bytes,16);if(!TERMINAL.includes(s))throw invalid();return s;}
function events(h,taskId,agentId){
 const rows=h.all(`SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END id,CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END at,type,${text('data',EVENT_BYTES)} bytes
 FROM events WHERE task_id=? COLLATE BINARY AND agent_id=? COLLATE BINARY AND type IN ('task.created','task.state','step.tool','step.model') ORDER BY id LIMIT ?`,taskId,agentId,EVENTS+1);
 if(rows.length>EVENTS||rows.reduce((n,r)=>n+(r.bytes?.byteLength??0),0)>TOTAL_BYTES)throw limit();
 let last=0;return rows.map(r=>{const data=canonicalEvent(r.type,r.bytes);if(!data||!count(r.id)||r.id<=last||!count(r.at)||r.at>8640000000000000)throw invalid();last=r.id;return {id:r.id,type:r.type,data};});
}
function taskProof(ev,parentId,status){
 const created=ev.filter(e=>e.type==='task.created'),ended=ev.filter(e=>e.type==='task.state'&&TERMINAL.includes(e.data.status));
 if(created.length!==1||ended.length!==1||created[0].data.parentId!==parentId||typeof created[0].data.scripted!=='boolean'||ended[0].data.status!==status||created[0].id>=ended[0].id||ev.some(e=>e.id<created[0].id||e.id>ended[0].id))throw invalid();
 return {created:created[0],ended:ended[0],scripted:created[0].data.scripted||ev.some(e=>e.type==='step.model'&&e.data.provider==='scripted')};
}
function evaluate(h,input){
 const q=binding(input);return read(h,()=>{
  if(!h.get(`SELECT 1 FROM agents WHERE id=? COLLATE BINARY AND fired_at IS NULL AND typeof(employment_version)='integer' AND employment_version=?`,q.agentId,q.employmentVersion))throw fail();
  const high=h.get('SELECT CASE WHEN COALESCE(MAX(rowid),0) BETWEEN 0 AND 9007199254740991 THEN COALESCE(MAX(rowid),0) END high FROM tool_calls').high;if(!count(high))throw invalid();
  const lower=Math.max(0,high-WINDOW),base={format:FORMAT,...q,windowLimited:lower>0},unknown=reason=>({...base,status:'unavailable',reason,evaluation:null});
  // Choose the most recently inserted retained linked settled delegate call
  // for this employee whose parent is terminal. Do not cherry-pick successes.
  const r=h.get(`SELECT ${text('c.id',36)} callId,${text('c.task_id',36)} parentId,${text('c.child_id',36)} childId,${text('c.args',EVENT_BYTES)} args,${text('c.digest',64)} digest,${text('c.risk',16)} risk,${text('c.state',16)} callState,
 CASE WHEN typeof(c.seq)='integer' AND c.seq BETWEEN 0 AND 9007199254740991 THEN c.seq END seq,
 ${text('t.project_id',36)} projectId,typeof(t.parent_id) parentKind,${text('t.parent_id',36)} ancestorId,${text('t.status',16)} parentStatus,
 CASE WHEN typeof(t.depth)='integer' AND t.depth BETWEEN 0 AND ${MAX_DEPTH} THEN t.depth END depth,
 CASE WHEN typeof(t.finished_at)='integer' AND t.finished_at BETWEEN 0 AND 8640000000000000 THEN t.finished_at END finishedAt
 FROM tool_calls c JOIN tasks t ON t.id=c.task_id WHERE c.rowid>? AND c.rowid<=? AND t.agent_id=? COLLATE BINARY AND c.tool='delegate' COLLATE BINARY AND c.child_id IS NOT NULL AND c.state IN ('done','error') AND t.status IN ('done','failed','cancelled') ORDER BY c.rowid DESC LIMIT 1`,lower,high,q.agentId);
  if(!r)return unknown('no-settled-handoff');
  try{
   const callId=identifier(r.callId),parentId=identifier(r.parentId),childId=identifier(r.childId),projectId=identifier(r.projectId),parentStatus=terminal(r.parentStatus),ancestorId=r.parentKind==='null'?null:identifier(r.ancestorId),state=decode(r.callState,16);
   if(new Set([callId,parentId,childId,projectId]).size!==4||parentId===ancestorId||!count(r.finishedAt)||!count(r.seq)||!count(r.depth)||r.depth>=MAX_DEPTH||(r.depth===0)!==(ancestorId===null)||decode(r.risk,16)!=='delegate'||!['done','error'].includes(state)||!h.get('SELECT 1 FROM projects WHERE id=? COLLATE BINARY',projectId))throw invalid();
   const raw=decode(r.args,EVENT_BYTES),args=JSON.parse(raw),digest=decode(r.digest,64);
   if(!exact(args,['agent','title','goal'])||tools.checkArgs('delegate',args)!==null||JSON.stringify(args)!==raw||!/^[a-f0-9]{64}$/.test(digest)||tools.digest('delegate',args)!==digest||!args.agent.trim()||args.agent.trim().length>40||!args.goal.trim()||args.goal.length>4000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(args.goal))throw invalid();
   const title=cleanName(args.title,'task',80);
   // Read only the explicitly linked child in the same project/parent and
   // confirm title/goal correspondence via SQLite comparisons, not output.
   const child=h.get(`SELECT ${text('agent_id',36)} agentId,${text('status',16)} status,CASE WHEN typeof(depth)='integer' AND depth BETWEEN 0 AND ${MAX_DEPTH} THEN depth END depth,
 CASE WHEN typeof(finished_at)='integer' AND finished_at BETWEEN 0 AND 8640000000000000 THEN finished_at END finishedAt
 FROM tasks WHERE id=? COLLATE BINARY AND project_id=? COLLATE BINARY AND parent_id=? COLLATE BINARY AND title=? COLLATE BINARY AND goal=? COLLATE BINARY`,childId,projectId,parentId,title,args.goal.trim());
   if(!child||!count(child.finishedAt)||child.depth!==r.depth+1)throw invalid();const childAgent=identifier(child.agentId),childStatus=terminal(child.status);
   if(childAgent===q.agentId||!h.get('SELECT 1 FROM agents WHERE id=? COLLATE BINARY',childAgent)||h.get('SELECT 1 FROM tool_calls WHERE task_id=? AND child_id=? AND id<>? LIMIT 1',parentId,childId,callId))throw invalid();
   const pe=events(h,parentId,q.agentId),ce=events(h,childId,childAgent),p=taskProof(pe,ancestorId,parentStatus),c=taskProof(ce,parentId,childStatus);
   const returns=pe.filter(e=>e.type==='step.tool'&&e.data.callId===callId),waits=pe.filter(e=>e.type==='task.state'&&e.data.status==='waiting'&&e.id>c.created.id&&e.id<c.ended.id);
   const childDone=childStatus==='done',parentDone=parentStatus==='done',outcome=childDone?'ok':'error';
   if(returns.length!==1||!waits.length||returns[0].data.seq!==r.seq||returns[0].data.tool!=='delegate'||returns[0].data.risk!=='delegate'||returns[0].data.outcome!==outcome||state!==(childDone?'done':'error')||
      c.created.data.title!==title||!(p.created.id<c.created.id&&c.created.id<c.ended.id&&c.ended.id<returns[0].id&&returns[0].id<p.ended.id))throw invalid();
   // Only IDs, fixed status/criteria and script provenance markers are returned.
   return {...base,status:'evaluated',reason:null,evaluation:{projectId,parentId,childId,callId,parentStatus,childStatus,parentScripted:p.scripted,childScripted:c.scripted,
    receipts:{parentCreated:p.created.id,childCreated:c.created.id,parentWaiting:waits[0].id,childTerminal:c.ended.id,returned:returns[0].id,parentTerminal:p.ended.id},
    criteria:{sameProjectLineage:'pass',linkedReturn:'pass',childRecordedDone:childDone?'pass':'not-met',parentRecordedDone:parentDone?'pass':'not-met'}}};
  }catch(e){return unknown(e.message===limit().message?'evidence-limit':'invalid-evidence');}
 });
}
module.exports={evaluate,binding,FORMAT,WINDOW,EVENTS};
