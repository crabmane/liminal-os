'use strict';
// Owner-side engineering snapshot, not a release authorization. Nothing runs:
// no Git command, program resolution, check dispatch, file access or mutation.
// A successful historical run is not a check of the current source revision.
const {MAX_CHECKS,CHECK_NAME,CHECK_STATUS,formatCheckCommand}=require('./devtools');
const {TASK_STATES}=require('./events');
const {redact}=require('./tools');
const MAX_PROJECTS=100;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const date=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const label=v=>typeof v==='string'&&v.length<=120&&redact(v)===v&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v)?v:'Project label unavailable';
const safeCount=n=>Number.isSafeInteger(n)&&n>=0?n:0;
function roster(h){
  const rows=h.all("SELECT CASE WHEN length(id)=36 THEN id END id, CASE WHEN typeof(name)='text' AND length(CAST(name AS BLOB))<=480 THEN name END name FROM projects ORDER BY created_at,id LIMIT ?",MAX_PROJECTS+1);
  return {projects:rows.slice(0,MAX_PROJECTS).filter(r=>uuid(r.id)).map(r=>({id:r.id,name:label(r.name)})),omitted:rows.length>MAX_PROJECTS};
}
function latest(h,projectId,c){
  const r=h.get(`SELECT CASE WHEN length(id)=36 THEN id END id,CASE WHEN length(CAST(name AS BLOB))<=128 THEN name END name,CASE WHEN typeof(command)='text' AND length(CAST(command AS BLOB))<=10000 THEN command END command,
    CASE WHEN by IN ('user','agent','workflow') THEN by END by,
    CASE WHEN status IN ('running','passed','failed','timeout','cancelled','error','interrupted') THEN status END status,
    CASE WHEN exit_code IS NULL THEN NULL WHEN typeof(exit_code)='integer' AND exit_code BETWEEN -2147483648 AND 4294967295 THEN exit_code ELSE 'invalid' END exit_code,
    CASE WHEN typeof(started_at)='integer' AND started_at BETWEEN 0 AND 8640000000000000 THEN started_at END started_at,
    CASE WHEN finished_at IS NULL THEN NULL WHEN typeof(finished_at)='integer' AND finished_at BETWEEN 0 AND 8640000000000000 THEN finished_at ELSE -1 END finished_at
    FROM check_runs WHERE check_id=? AND project_id=? ORDER BY (CASE WHEN typeof(check_runs.started_at)='integer' AND check_runs.started_at BETWEEN 0 AND 8640000000000000 THEN 0 ELSE 1 END) DESC,check_runs.started_at DESC,check_runs.rowid DESC LIMIT 1`,c.id,projectId);
  if(!r)return {outcome:'not-run',configuration:'unknown',startedAt:null,finishedAt:null,by:null,exitCode:null};
  if(!uuid(r.id)||!CHECK_STATUS.includes(r.status)||!['user','agent','workflow'].includes(r.by)||!date(r.started_at)||
    (r.status==='running'?r.finished_at!==null:!date(r.finished_at)||r.finished_at<r.started_at)||
    (r.exit_code!==null&&!Number.isSafeInteger(r.exit_code))||(r.status==='passed'&&r.exit_code!==0))
    return {outcome:'record-invalid',configuration:'unknown',startedAt:null,finishedAt:null,by:null,exitCode:null};
  let command=null;
  try{const args=JSON.parse(c.args);
    if(typeof c.program==='string'&&c.program.length<=64&&Array.isArray(args)&&args.length<=20&&args.every(a=>typeof a==='string'&&a.length<=200))
      command=formatCheckCommand(c.program,args);
  }catch{}
  // A same-millisecond edit is ambiguous, and the schema does not retain a
  // definition fingerprint (including timeout and ask policy). Never claim
  // that the run proves the current configuration, workspace, or Git commit.
  const configuration=command===null||typeof r.command!=='string'||!date(c.updated_at)?'unknown':
    c.name!==r.name||command!==r.command||c.updated_at>r.started_at?'changed-since-run':
    c.updated_at===r.started_at?'unknown':'recorded-definition-looks-unchanged';
  return {outcome:r.status,configuration,startedAt:r.started_at,finishedAt:r.finished_at,by:r.by,exitCode:r.exit_code};
}
function review(h,projectId){
  const project=roster(h).projects.find(x=>x.id===projectId);
  if(!project)throw Error('Choose a listed project.');
  const counts=Object.fromEntries([...TASK_STATES,'other'].map(s=>[s,0]));
  const marks=TASK_STATES.map(()=>'?').join(',');
  for(const r of h.all(`SELECT CASE WHEN status IN (${marks}) THEN status ELSE 'other' END AS kind,COUNT(*) n FROM tasks WHERE project_id=? GROUP BY kind`,...TASK_STATES,project.id))
    counts[r.kind]=safeCount(r.n);
  const pending=safeCount(h.get("SELECT COUNT(*) n FROM approvals a JOIN tasks t ON t.id=a.task_id WHERE t.project_id=? AND a.status='pending'",project.id).n);
  const rows=h.all(`SELECT CASE WHEN length(id)=36 THEN id END id,CASE WHEN length(CAST(name AS BLOB))<=128 THEN name END name,CASE WHEN length(CAST(program AS BLOB))<=256 THEN program END program,
    CASE WHEN length(CAST(args AS BLOB))<=24000 THEN args END args,CASE WHEN typeof(updated_at)='integer' AND updated_at BETWEEN 0 AND 8640000000000000 THEN updated_at END updated_at FROM checks WHERE project_id=? ORDER BY created_at,rowid LIMIT ?`,project.id,MAX_CHECKS+1);
  const checks=rows.slice(0,MAX_CHECKS).filter(r=>uuid(r.id)&&typeof r.name==="string"&&r.name.length<=32&&redact(r.name)===r.name&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(r.name)&&CHECK_NAME.test(r.name)).map(c=>({id:c.id,name:c.name,...latest(h,project.id,c)}));
  return {project,counts,pendingApprovals:pending,checks,omitted:rows.length>MAX_CHECKS,invalid:Math.min(rows.length,MAX_CHECKS)-checks.length,
    sourceRevisionVerified:false,releaseReady:false};
}
module.exports={roster,review};
