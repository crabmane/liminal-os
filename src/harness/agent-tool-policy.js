'use strict';
// Owner-selected restriction of Harness provider-proposed tools only. The
// existing approval-gated baseline is unchanged; no model or tool grants.
const {randomUUID,createHash}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {redact}=require('./tools');
const REFUSED='The employee tool policy is restricted or changed. This proposed tool was not run; review the current policy before requesting new work.';
const CHANGED='The employee tool policy or selected world changed. Stop dispatch and review the employee again.';
const MAX_APPROVALS=1000;
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const mode=v=>v==='standard'||v==='text-only';
const revision=(v,m)=>v===null?m==='standard':uuid(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const fail=()=>Error(CHANGED);
const blocked=()=>Object.assign(Error(REFUSED),{code:'AGENT_TOOL_POLICY'});
const stopped=()=>Object.assign(Error('Stopped before tool invocation.'),{code:'AGENT_TOOL_STOPPED'});
function plain(v,keys){if(!v||typeof v!=='object'||isProxy(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw fail();
 const own=Reflect.ownKeys(v);if(own.length!==keys.length||!keys.every(k=>own.includes(k)))throw fail();
 const out={};for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,'value'))throw fail();out[k]=d.value;}return out;}
function cleanLabel(s){if(typeof s!=='string'||!s.length||s.length>40||!s.isWellFormed()||s.trim()!==s||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(s)||redact(s)!==s)throw fail();return s;}
const bytes=(c,n)=>`CASE WHEN typeof(${c})='text' AND length(CAST(${c} AS BLOB))<=${n} THEN CAST(${c} AS BLOB) END`;
function decode(b,n){if(!(b instanceof Uint8Array)||!b.length||b.byteLength>n)throw fail();return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);}
function executionPolicy(h,agentId){
 if(!uuid(agentId))throw blocked();
 const r=h.get(`SELECT ${bytes('id',36)} id,${bytes('tool_mode',16)} mode,
  ${bytes('tool_policy_revision',36)} revision,typeof(tool_policy_revision) revisionKind,typeof(fired_at) employmentKind,
  CASE WHEN typeof(employment_version)='integer' AND employment_version BETWEEN 0 AND 9007199254740991 THEN employment_version END employmentVersion FROM agents WHERE id=? COLLATE BINARY`,agentId);
 try{
  if(!r||decode(r.id,36)!==agentId||r.employmentKind!=='null'||!count(r.employmentVersion))throw blocked();
  const m=decode(r.mode,16),rev=r.revisionKind==='null'?null:decode(r.revision,36);
  if(!mode(m)||!revision(rev,m))throw blocked();return {mode:m,revision:rev,employmentVersion:r.employmentVersion};
 }catch{throw blocked();}
}
const fields=['agentId','name','employmentVersion','mode','revision','pending','approved','approvalFingerprint'];
function binding(v){const x=plain(v,fields);if(!uuid(x.agentId)||!count(x.employmentVersion)||!mode(x.mode)||!revision(x.revision,x.mode)||!count(x.pending)||!count(x.approved)||x.pending+x.approved>MAX_APPROVALS||typeof x.approvalFingerprint!=='string'||!/^[0-9a-f]{64}$/.test(x.approvalFingerprint))throw fail();cleanLabel(x.name);return x;}
function selection(v){const x=plain(v,['agentId','employmentVersion']);if(!uuid(x.agentId)||!count(x.employmentVersion))throw fail();return x;}
function approvalRows(h,agentId){
 const rows=h.all(`SELECT ${bytes('a.id',36)} id,${bytes('a.call_id',36)} callId,${bytes('a.task_id',36)} taskId,
  ${bytes('a.status',16)} approvalStatus,${bytes('c.state',16)} callState,${bytes('c.task_id',36)} callTaskId,${bytes('t.status',16)} taskStatus
 FROM approvals a JOIN tasks t ON t.id=a.task_id LEFT JOIN tool_calls c ON c.id=a.call_id
 WHERE t.agent_id=? COLLATE BINARY AND a.status IN ('pending','approved') ORDER BY a.id LIMIT ?`,agentId,MAX_APPROVALS+1);
 if(rows.length>MAX_APPROVALS)throw fail();
 return rows.map(r=>{
  const a={id:decode(r.id,36),callId:decode(r.callId,36),taskId:decode(r.taskId,36),status:decode(r.approvalStatus,16),callState:decode(r.callState,16),taskStatus:decode(r.taskStatus,16)};
  if(!uuid(a.id)||!uuid(a.callId)||!uuid(a.taskId)||decode(r.callTaskId,36)!==a.taskId||!['pending','approved'].includes(a.status)||!['pending','approved','planned','invalid','denied','running','waiting','done','rejected','error'].includes(a.callState)||!['queued','running','approval','waiting','done','failed','cancelled'].includes(a.taskStatus))throw fail();
  return a;
 });
}
function insideSnapshot(h,input){
 const s=selection(input),p=executionPolicy(h,s.agentId);if(p.employmentVersion!==s.employmentVersion)throw fail();
 const name=cleanLabel(decode(h.get(`SELECT ${bytes('name',160)} name FROM agents WHERE id=? COLLATE BINARY`,s.agentId)?.name,160));
 const rows=approvalRows(h,s.agentId),pending=rows.filter(r=>r.status==='pending').length;
 const value=binding({agentId:s.agentId,name,employmentVersion:p.employmentVersion,mode:p.mode,revision:p.revision,pending,approved:rows.length-pending,approvalFingerprint:createHash('sha256').update(JSON.stringify(rows)).digest('hex')});
 return {value,rows};
}
function review(h,input){if(!h?.db?.isOpen||h.db.isTransaction)throw fail();h.db.exec('BEGIN');try{const r=insideSnapshot(h,input);h.db.exec('COMMIT');return r.value;}catch{try{h.db.exec('ROLLBACK');}catch{}throw fail();}}
function match(h,expected){const v=binding(expected),now=insideSnapshot(h,{agentId:v.agentId,employmentVersion:v.employmentVersion});if(JSON.stringify(v)!==JSON.stringify(now.value))throw fail();return now;}
function change(h,expected,next,validateScope=()=>{}){
 if(!mode(next))throw fail();if(!h?.db?.isOpen||h.db.isTransaction)throw fail();
 const result=h.events.transaction(()=>{
  const {value,rows}=match(h,expected);if(value.mode===next)throw fail();validateScope();
  const rev=randomUUID(),at=h.now(),wake=new Set();
  h.run('UPDATE agents SET tool_mode=?,tool_policy_revision=? WHERE id=?',next,rev,value.agentId);
  // Every unused prior approval is revoked on restriction (and conservatively
  // on restore). Already executing/used effects cannot be undone.
  for(const r of rows){
   h.run("UPDATE approvals SET status='void',decided_at=? WHERE id=? AND status IN ('pending','approved')",at,r.id);
   h.events.append('approval.decided',{approvalId:r.id,decision:'void'},{agentId:value.agentId,taskId:r.taskId});
   if(['pending','approved','planned'].includes(r.callState))h.callState(r.callId,'denied');
   if(r.taskStatus==='approval')wake.add(r.taskId);
  }
  // Changes are available only with dispatch paused. Previously approval-
  // waiting assignments can continue under the new restriction only on Resume.
  for(const taskId of wake)h.setStatus(taskId,'queued','Earlier tool approval revoked by employee policy change.');
  // A different assignment of this employee may still be executing or
  // waiting after Stop All (a transport can ignore its abort signal). Keep
  // the actual recorded state until its own lifecycle finishes; only an
  // otherwise unblocked roster can be marked idle here.
  if(wake.size&&!h.get("SELECT 1 FROM tasks WHERE agent_id=? AND status IN ('running','waiting','approval') LIMIT 1",value.agentId))h.agentState(value.agentId,'idle');
  h.events.append('agent.tool-policy',{mode:next,revision:rev,revoked:rows.length},{agentId:value.agentId});
  const after=insideSnapshot(h,{agentId:value.agentId,employmentVersion:value.employmentVersion}).value;validateScope();return after;
 });h.changed();return result;
}
// Called at actual proposal/invocation boundaries, with exact task & proposal
// identity. New restrictions and restore revisions never revive older calls.
function assertCall(h,taskId,callId,agentId=null,projectId=null){
 if(!uuid(taskId)||!uuid(callId))throw blocked();
 const row=h.get(`SELECT ${bytes('t.agent_id',36)} agent,${bytes('t.project_id',36)} project,
  ${bytes('c.tool_policy_revision',36)} revision,typeof(c.tool_policy_revision) revisionKind,${bytes('t.status',16)} status
 FROM tool_calls c JOIN tasks t ON t.id=c.task_id WHERE c.id=? COLLATE BINARY AND t.id=? COLLATE BINARY`,callId,taskId);
 try{
  if(!row)throw blocked();const a=decode(row.agent,36),p=decode(row.project,36),rev=row.revisionKind==='null'?null:decode(row.revision,36);
  if(!uuid(a)||!uuid(p)||agentId!==null&&a!==agentId||projectId!==null&&p!==projectId||!revision(rev,'standard')||!['queued','running','approval','waiting'].includes(decode(row.status,16)))throw blocked();
  const policy=executionPolicy(h,a);if(policy.mode!=='standard'||policy.revision!==rev)throw blocked();
 }catch{throw blocked();}
}
function invocation(h,taskId,callId,fn,{consume=true,signal=null,agentId=null,projectId=null}={}){
 // BEGIN IMMEDIATE holds other policy writers only until the synchronous
 // invocation starts (never across its completion). Same-process event
 // notifications run after commit. This is not a rollback or OS sandbox.
 return h.events.transaction(()=>{
  assertCall(h,taskId,callId,agentId,projectId);
  const c=h.get(`SELECT c.state,c.risk,c.digest,t.status taskStatus,a.id approvalId,a.status approvalStatus,a.digest approvalDigest
    FROM tool_calls c JOIN tasks t ON t.id=c.task_id LEFT JOIN approvals a ON a.call_id=c.id WHERE c.id=? AND t.id=?`,callId,taskId);
  if(!c||c.state!=='running'||c.taskStatus!=='running')throw blocked();if(signal?.aborted)throw stopped();
  if(c.approvalId!==null&&(c.approvalStatus!=='approved'||c.approvalDigest!==c.digest)||['write','plugin'].includes(c.risk)&&c.approvalId===null)throw blocked();
  if(consume&&c.approvalId!==null)h.run("UPDATE approvals SET status='used',decided_at=COALESCE(decided_at,?) WHERE id=? AND status='approved'",h.now(),c.approvalId);
  return fn();
 });
}
function refuseCall(h,t,call){
 h.events.transaction(()=>{
  const existing=h.get('SELECT state,task_id FROM tool_calls WHERE id=?',call.id);
  if(!existing||existing.task_id!==t.id||['done','rejected','error'].includes(existing.state))return;
  const a=h.get("SELECT id FROM approvals WHERE call_id=? AND status IN ('pending','approved')",call.id);
  if(a){h.run("UPDATE approvals SET status='void',decided_at=? WHERE id=?",h.now(),a.id);h.events.append('approval.decided',{approvalId:a.id,decision:'void'},{agentId:t.agentId,taskId:t.id});}
  h.completeCall(call,'error',REFUSED,'refused');
 });return false;
}
function isRefusal(e){return e?.code==='AGENT_TOOL_POLICY';}
module.exports={REFUSED,CHANGED,MAX_APPROVALS,executionPolicy,review,change,binding,selection,assertCall,invocation,refuseCall,isRefusal,blocked,stopped};
