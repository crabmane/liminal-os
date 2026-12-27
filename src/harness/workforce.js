'use strict';
// Owner-selected, open world only. Counts from actual persisted assignment and
// task status; no provider, task prose, memory, schedule or dispatch authority.
const {AGENT_STATES,TASK_STATES}=require('./events');
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_ROSTER=500, MAX_TASKS=1000000;
const CATEGORIES=['unavailable','active','blocked','queued','idle','no-scoped-work','unknown'];
const id=v=>typeof v==='string'&&ID.test(v);
// SQLite's historical TEXT PRIMARY KEY is nullable. Validate actual matched
// IDs in SQL, rather than projecting raw/corrupt IDs or counting a nullable key.
const UUID_GLOB=[8,4,4,4,12].map(n=>'[0-9a-f]'.repeat(n)).join('-');
const validSqlId=col=>`(typeof(${col})='text' AND length(CAST(${col} AS BLOB))=36 AND instr(${col},char(0))=0 AND ${col} GLOB '${UUID_GLOB}')`;
function bounded(n,max=MAX_TASKS){if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('Workforce snapshot exceeds reviewed limits.');return n;}
function label(v){
  if(typeof v!=='string'||!v.trim()||v.length>60||Buffer.byteLength(v,'utf8')>240||/[\x00-\x1f\x7f]/.test(v))throw Error('Workforce roster is invalid.');
  // Literal display names, not executable instructions or direction overrides.
  return v.replace(/\\|[\p{Cf}\p{Zl}\p{Zp}]/gu,ch=>ch==='\\'?'\\\\':'\\u{'+ch.codePointAt(0).toString(16).toUpperCase()+'}');
}
function rosterRows(h,table){
  // Only fixed source-owned table names call this helper.
  const rows=h.all(`SELECT CASE WHEN typeof(id)='text' AND length(CAST(id AS BLOB))=36 AND instr(id,char(0))=0 THEN id ELSE NULL END id,CASE WHEN typeof(name)='text' AND length(CAST(name AS BLOB))<=240
    AND instr(name,char(0))=0 THEN name ELSE NULL END name FROM ${table} ORDER BY name,id LIMIT ?`,MAX_ROSTER+1);
  bounded(rows.length,MAX_ROSTER);
  return rows.map(r=>{if(!id(r.id))throw Error('Workforce roster is invalid.');return {id:r.id,name:label(r.name)};});
}
function workforceRoster(h){
  h.db.exec('BEGIN');
  try{
    const result={projects:rosterRows(h,'projects'),departments:rosterRows(h,'departments')};
    h.db.exec('COMMIT');return result;
  }catch(e){h.db.exec('ROLLBACK');throw e;}
}
function classify(row,projectId){
  if(row.former||row.state==='offline')return 'unavailable';
  if(row.running)return 'active';
  if(row.approval||row.waiting)return 'blocked';
  if(row.queued)return 'queued';
  if(projectId!==null)return 'no-scoped-work';
  return ['idle','completed','failed'].includes(row.state)?'idle':'unknown';
}
function workforceView(h,q){
  h.db.exec('BEGIN');
  try{const result=workforceViewSnapshot(h,q);h.db.exec('COMMIT');return result;}
  catch(e){h.db.exec('ROLLBACK');throw e;}
}
// Internal only: reuse the exact validated scoped counts inside a single read
// snapshot for the department report, without a second database/snapshot.
function workforceViewSnapshot(h,q){
  if(!h.db.isTransaction)throw Error('The workforce snapshot is not open.');
  if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).length!==3||
     !['projectId','department','employeeId'].every(k=>Object.hasOwn(q,k))||
     !(q.projectId===null||id(q.projectId))||
     !(q.department==='all'||q.department==='unassigned'||id(q.department))||
     !(q.employeeId===null||id(q.employeeId)))throw Error('Choose an explicit workforce scope.');
  const {projectId,department,employeeId}=q;
  {
    const projects=rosterRows(h,'projects'),departments=rosterRows(h,'departments');
    const project=projectId===null?null:projects.find(p=>p.id===projectId);
    const selectedDepartment=['all','unassigned'].includes(department)?null:departments.find(d=>d.id===department);
    if(projectId!==null&&!project||!['all','unassigned'].includes(department)&&!selectedDepartment)throw Error('The selected workforce scope changed. Reopen the review.');
    if(employeeId!==null&&!h.get('SELECT 1 FROM agents WHERE id=?',employeeId))throw Error('The selected employee is unavailable.');
    // Project-scoped results never read or return a different project's tasks.
    // Include roster-only employees; no open scoped work is not global idleness.
    if(h.get(`SELECT 1 FROM tasks t LEFT JOIN agents a ON a.id=t.agent_id
        LEFT JOIN projects p ON p.id=t.project_id
      WHERE (?1 IS NULL OR t.project_id=?1) AND
      (a.id IS NULL OR p.id IS NULL OR NOT ${validSqlId('t.agent_id')} OR NOT ${validSqlId('t.project_id')}) LIMIT 1`,projectId))
      throw Error('Workforce task references are invalid.');
    // Bound the selected roster and task scan before aggregation; never
    // silently truncate a complete count into an apparently exact report.
    bounded(h.get(`SELECT COUNT(*) n FROM (SELECT 1 FROM agents a
      WHERE (?1='all' OR (?1='unassigned' AND a.department_id IS NULL) OR a.department_id=?1)
      AND (?2 IS NULL OR a.id=?2) LIMIT ?3)`,department,employeeId,MAX_ROSTER+1).n,MAX_ROSTER);
    const matched=h.get(`SELECT COUNT(*) n,
      COUNT(CASE WHEN valid_id THEN 1 END) valid_ids,
      COUNT(CASE WHEN valid_status THEN 1 END) valid_statuses,
      COUNT(CASE WHEN valid_parent THEN 1 END) valid_parents
      FROM (SELECT ${validSqlId('t.id')} valid_id,
      (typeof(t.status)='text' AND t.status IN (${TASK_STATES.map(s=>"'"+s+"'").join(',')})) valid_status,
      (t.parent_id IS NULL OR (${validSqlId('t.parent_id')} AND EXISTS(SELECT 1 FROM tasks parent WHERE parent.id=t.parent_id))) valid_parent
      FROM tasks t JOIN agents a ON a.id=t.agent_id
      WHERE (?1 IS NULL OR t.project_id=?1) AND (?2='all' OR (?2='unassigned' AND a.department_id IS NULL) OR a.department_id=?2)
      AND (?3 IS NULL OR a.id=?3) LIMIT ?4)`,projectId,department,employeeId,MAX_TASKS+1);
    const matchedCount=bounded(matched.n);
    if(matched.valid_ids!==matchedCount||matched.valid_parents!==matchedCount)throw Error('Workforce task references are invalid.');
    if(matched.valid_statuses!==matchedCount)throw Error('Workforce task status is unknown.');
    const rows=h.all(`SELECT CASE WHEN typeof(a.id)='text' AND length(CAST(a.id AS BLOB))=36
        AND instr(a.id,char(0))=0 THEN a.id ELSE NULL END id,CASE WHEN typeof(a.name)='text' AND length(CAST(a.name AS BLOB))<=240
        AND instr(a.name,char(0))=0 THEN a.name ELSE NULL END name,
      CASE WHEN a.department_id IS NULL THEN NULL WHEN typeof(a.department_id)='text'
        AND length(CAST(a.department_id AS BLOB))=36 AND instr(a.department_id,char(0))=0
        THEN a.department_id ELSE 'invalid' END department_id,
      CASE WHEN typeof(a.state)='text' AND length(CAST(a.state AS BLOB))<=32 AND instr(a.state,char(0))=0
        THEN a.state ELSE NULL END state,
      CASE WHEN a.fired_at IS NULL OR typeof(a.fired_at)='integer' THEN a.fired_at ELSE -1 END fired_at,
      COUNT(t.agent_id) total,${TASK_STATES.map(s=>"COUNT(CASE WHEN t.status='"+s+"' THEN 1 END) "+s).join(',')}
      FROM agents a LEFT JOIN tasks t ON t.agent_id=a.id AND (?1 IS NULL OR t.project_id=?1)
      WHERE (?2='all' OR (?2='unassigned' AND a.department_id IS NULL) OR a.department_id=?2)
      AND (?3 IS NULL OR a.id=?3)
      GROUP BY a.id ORDER BY a.fired_at IS NOT NULL,a.name,a.id LIMIT ?4`,projectId,department,employeeId,MAX_ROSTER+1);
    bounded(rows.length,MAX_ROSTER);
    const categories=Object.fromEntries(CATEGORIES.map(x=>[x,0]));
    const totals=Object.fromEntries(TASK_STATES.map(x=>[x,0]));
    let allTasks=0;
    const entries=rows.map(r=>{
      if(!id(r.id)||!AGENT_STATES.includes(r.state)||r.fired_at!==null&&(!Number.isSafeInteger(r.fired_at)||r.fired_at<0)||
         r.department_id!==null&&!departments.some(d=>d.id===r.department_id))throw Error('Workforce roster is invalid.');
      const counts=Object.fromEntries(TASK_STATES.map(s=>[s,bounded(r[s])]));
      if(Object.values(counts).reduce((a,b)=>a+b,0)!==bounded(r.total))throw Error('Workforce task status is unknown.');
      allTasks=bounded(allTasks+r.total);
      for(const s of TASK_STATES)totals[s]=bounded(totals[s]+counts[s]);
      const former=r.fired_at!==null;
      const category=classify({...counts,former,state:r.state},projectId);
      categories[category]++;
      return {id:r.id,name:label(r.name),department:departments.find(d=>d.id===r.department_id)?.name??null,former,
        // Do not expose global active state in a project-filtered view.
        state:projectId===null?r.state:null,category,counts};
    });
    if(allTasks!==matchedCount)throw Error('Workforce task count is inconsistent.');
    const result={project,department:department==='all'?'all':department==='unassigned'?'unassigned':selectedDepartment,
      employeeId,entries,categories,totals,schedule:null};
    return result;
  }
}
const departmentRoster=h=>rosterRows(h,'departments');
module.exports={workforceRoster,workforceView,workforceViewSnapshot,departmentRoster};
