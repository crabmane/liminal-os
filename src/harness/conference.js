'use strict';
// Physical planning board with inert owner records. No meeting transcript, execution, permission or
// inferred project progress. Current department membership is not historical billing.
const {dispatchBudget}=require('./task-budget');
const {randomUUID}=require('node:crypto');
const {redact}=require('./tools');
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const valid=v=>v===null||(typeof v==='string'&&v.length===36&&ID.test(v));
const LIM=40, MAX_SCOPES=100, MAX_BYTES=100000;
const PREFIX='living-hypernet.conference.v1.';
const kinds=['agenda','decision','action'];
const keys=(o,k)=>o && typeof o==='object' && !Array.isArray(o) && Object.keys(o).length===k.length && k.every(x=>Object.hasOwn(o,x));
const nonnull=v=>v!==null&&valid(v);
const textValid=v=>typeof v==='string'&&v.length>0&&v.length<=500&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v)&&redact(v)===v;
const keyFor=(p,d)=>PREFIX+p+'.'+(d??'all');
const itemValid=e=>keys(e,['id','kind','text','taskId','done'])&&nonnull(e.id)&&kinds.includes(e.kind)&&textValid(e.text)&&valid(e.taskId)&&typeof e.done==='boolean'&&(e.kind==='action'||!e.done);
function taskLink(h,id,p,d){
  return id===null?null:(h.get("SELECT t.id,t.title FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.id=?1 AND t.project_id=?2 AND (?3 IS NULL OR a.department_id=?3)",id,p,d)??null);
}
// Both ordinary reads and untrusted backup restoration use the same exact
// shape checks. Copy canonical data rather than carrying raw JSON forward.
function decodePlan(value,p,d){
  if(!nonnull(p)||!valid(d)||typeof value!=='string'||Buffer.byteLength(value)>MAX_BYTES)return null;
  try{
    const plan=JSON.parse(value);
    if(!keys(plan,['version','projectId','departmentId','revision','items'])||plan.version!==1||plan.projectId!==p||plan.departmentId!==d||
      !nonnull(plan.revision)||!Array.isArray(plan.items)||plan.items.length>LIM||!plan.items.every(itemValid)||new Set(plan.items.map(e=>e.id)).size!==plan.items.length)
      return null;
    return {version:1,projectId:p,departmentId:d,revision:plan.revision,
      items:plan.items.map(({id,kind,text,taskId,done})=>({id,kind,text,taskId,done}))};
  }catch{return null;}
}
function readPlan(h,p,d){
  const row=h.get('SELECT value FROM settings WHERE key=?',keyFor(p,d));
  if(!row)return {version:1,projectId:p,departmentId:d,revision:null,items:[]};
  const plan=decodePlan(row.value,p,d);
  if(!plan)throw Error('The saved conference plan is invalid; it has not been replaced.');
  return plan;
}
// Verified backup disarm only: at most 100 scopes, bounded values and key
// lengths before materializing. A malformed scope or stale/out-of-scope task
// link drops that entire plan; no foreign task reference is retained. This is
// inert owner text only and cannot trigger a task or grant any capability.
function conferenceBackupRecords(db){
  const rows=db.prepare(`SELECT
    CASE WHEN typeof(key)='text' AND length(CAST(key AS BLOB))<=? THEN key END AS key,
    CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN value END AS value
    FROM settings WHERE substr(key,1,?)=? LIMIT ?`)
    .all(PREFIX.length+73,MAX_BYTES,PREFIX.length,PREFIX,MAX_SCOPES+1);
  if(rows.length>MAX_SCOPES)return [];
  const project=db.prepare('SELECT 1 FROM projects WHERE id=?');
  const department=db.prepare('SELECT 1 FROM departments WHERE id=?');
  const task=db.prepare('SELECT 1 FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.id=?1 AND t.project_id=?2 AND (?3 IS NULL OR a.department_id=?3)');
  const records=[];
  for(const row of rows){
    if(typeof row.key!=='string')continue;
    const [p,scope,...extra]=row.key.slice(PREFIX.length).split('.');
    const d=scope==='all'?null:scope;
    if(extra.length||!nonnull(p)||!valid(d)||row.key!==keyFor(p,d))continue;
    const plan=decodePlan(row.value,p,d);
    if(!plan||!project.get(p)||(d!==null&&!department.get(d)))continue;
    if(plan.items.some(e=>e.taskId!==null&&!task.get(e.taskId,p,d)))continue;
    records.push({key:row.key,value:JSON.stringify({...plan,revision:randomUUID()})});
  }
  return records;
}
function planView(h,p,d,plan=readPlan(h,p,d)){
  return {...plan,items:plan.items.map(e=>{
    const link=taskLink(h,e.taskId,p,d);
    return {...e,taskId:link?.id??null,taskTitle:link?.title??null,unavailableLink:e.taskId!==null&&!link};
  })};
}
function changeConference(h,input){
  const op=input?.op;
  const fields=op==='create'?['op','projectId','departmentId','expectedRevision','kind','text','taskId','done']:
    op==='update'?['op','projectId','departmentId','expectedRevision','id','kind','text','taskId','done']:
    op==='remove'?['op','projectId','departmentId','expectedRevision','id']:null;
  if(!fields||!keys(input,fields)||!nonnull(input.projectId)||!valid(input.departmentId)||!valid(input.expectedRevision)||(op!=='create'&&!nonnull(input.id)))
    throw Error('Invalid conference plan operation.');
  const p=input.projectId,d=input.departmentId;
  let item;
  if(op!=='remove'){
    item={id:op==='create'?randomUUID():input.id,kind:input.kind,text:typeof input.text==='string'?redact(input.text.trim()):null,taskId:input.taskId,done:input.done};
    if(!itemValid(item)||typeof input.text!=='string'||input.text.length>500)throw Error('Choose a valid owner record (maximum 500 characters).');
  }
  return h.events.transaction(()=>{
    h.project(p);if(d)h.department(d);
    const old=readPlan(h,p,d);
    if(old.revision!==input.expectedRevision)throw Error('The conference plan changed. Review the selected project again.');
    const i=old.items.findIndex(e=>e.id===input.id);
    if(op!=='create'&&i<0)throw Error('No such owner record in this scope.');
    if(item?.taskId&&!taskLink(h,item.taskId,p,d))throw Error('The linked task is outside the selected scope.');
    if(op==='create'){
      if(old.items.length>=LIM)throw Error('A conference plan holds at most 40 records.');
      if(old.revision===null&&h.get("SELECT COUNT(*) n FROM settings WHERE key LIKE 'living-hypernet.conference.v1.%'").n>=MAX_SCOPES)
        throw Error('This world holds at most 100 conference plans.');
      old.items.push(item);
    }else if(op==='update')old.items[i]=item;
    else old.items.splice(i,1);
    old.revision=randomUUID();
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',keyFor(p,d),JSON.stringify(old));
    return planView(h,p,d,old);
  });
}
function conferenceView(h,query){
  if (!query || typeof query!=='object'||Array.isArray(query)||
      Object.keys(query).length!==2 || !Object.hasOwn(query,'projectId')||!Object.hasOwn(query,'departmentId')||
      !valid(query.projectId)||!valid(query.departmentId)||(!query.projectId&&query.departmentId))
    throw Error('Select a project and optional department.');
  const {projectId,departmentId}=query;
  h.db.exec('BEGIN');
  try {
    const base={projects:h.projects().map(x=>({id:x.id,name:x.name})),departments:h.departments().map(x=>({id:x.id,name:x.name})),projectId,departmentId};
    if (!projectId){h.db.exec('COMMIT');return {...base,total:0,done:0,tasks:[]};}
    h.project(projectId); if(departmentId)h.department(departmentId);
    const where="FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.project_id=?1 AND (?2 IS NULL OR a.department_id=?2)";
    const summary=h.get("SELECT COUNT(*) total, COALESCE(SUM(t.status='done'),0) done "+where,projectId,departmentId);
    const rows=h.all("SELECT t.id,a.name agentName "+where+" ORDER BY t.priority DESC,t.created_at DESC,t.rowid DESC LIMIT ?",projectId,departmentId,LIM);
    const tasks=rows.map(({id,agentName})=>{
      const t=h.task(id);
      const parent=t.parentId?h.get("SELECT p.id,p.title,p.status FROM tasks p JOIN agents a ON a.id=p.agent_id WHERE p.id=?1 AND p.project_id=?2 AND (?3 IS NULL OR a.department_id=?3)", t.parentId, projectId, departmentId):null;
      const approvals=h.get("SELECT COUNT(*) n FROM approvals WHERE task_id=? AND status='pending'",id).n;
      const scriptedSteps=h.get("SELECT COUNT(*) n FROM events WHERE task_id=? AND type='step.model' AND json_extract(data,'$.provider')='scripted'",id).n;
      const checks=h.all("SELECT id,name,status,exit_code exitCode,finished_at finishedAt FROM check_runs WHERE project_id=? AND task_id=? AND by='agent' ORDER BY started_at DESC,rowid DESC LIMIT 3",projectId,id);
      return {id,title:t.title,agentName,status:t.status,priority:t.priority,parent:parent??null,hasParent:!!t.parentId,approvals,scriptedSteps,budget:t.budget,usage:t.usage,dispatch:dispatchBudget(h,t),checks};
    });
    const result={...base,...summary,tasks,plan:planView(h,projectId,departmentId)};
    h.db.exec('COMMIT');
    return result;
  }catch(e){h.db.exec('ROLLBACK');throw e;}
}
module.exports={conferenceView,changeConference,conferenceBackupRecords};
