'use strict';
// Read-only physical planning board. No meeting transcript, execution, permission or
// inferred project progress. Current department membership is not historical billing.
const {dispatchBudget}=require('./task-budget');
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const valid=v=>v===null||(typeof v==='string'&&v.length===36&&ID.test(v));
const LIM=40;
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
    const result={...base,...summary,tasks};
    h.db.exec('COMMIT');
    return result;
  }catch(e){h.db.exec('ROLLBACK');throw e;}
}
module.exports={conferenceView};
