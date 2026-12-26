'use strict';
// Owner-selected current Harness only. This projection cannot open a runtime,
// read raw goals/results/memory or decide whether any recorded work is complete.
const {redact}=require('./tools');
const LIMITS=Object.freeze({tasks:50,emptyProjects:30});
const ACTIVE=Object.freeze(['queued','running','approval','waiting']);
const KNOWN=Object.freeze([...ACTIVE,'failed']);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const date=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const label=v=>typeof v==='string'&&v.length>0&&v.length<=120&&redact(v)===v&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v)?v:'Label unavailable';
const dateIso=v=>date(v)?new Date(v).toISOString():null;
function report(h){
  // All strings crossing SQLite are bounded before allocation; statuses and
  // timestamps are known/validated, not inferred from another project or agent.
  // SQLite length(TEXT) stops at an embedded NUL: bound bytes on the cast,
  // never character length, and reject non-text identifiers and NUL labels.
  const updateExpr="CASE WHEN typeof(t.updated_at)='integer' AND t.updated_at BETWEEN 0 AND 8640000000000000 AND typeof(t.created_at)='integer' AND t.created_at BETWEEN 0 AND t.updated_at THEN t.updated_at END";
  const rows=h.all(`SELECT CASE WHEN typeof(t.id)='text' AND length(CAST(t.id AS BLOB))=36 THEN t.id END id, CASE WHEN typeof(p.id)='text' AND length(CAST(p.id AS BLOB))=36 THEN p.id END projectId,
    CASE WHEN typeof(t.title)='text' AND length(CAST(t.title AS BLOB))<=480 AND instr(t.title,char(0))=0 THEN t.title END title,
    CASE WHEN typeof(p.name)='text' AND length(CAST(p.name AS BLOB))<=480 AND instr(p.name,char(0))=0 THEN p.name END project,
    t.status, ${updateExpr} lastUpdate
    FROM tasks t JOIN projects p ON t.project_id=p.id WHERE t.status IN ('queued','running','approval','waiting','failed')
    ORDER BY lastUpdate IS NULL,lastUpdate,t.id LIMIT ?`,LIMITS.tasks+1);
  const tasks=rows.slice(0,LIMITS.tasks).filter(r=>uuid(r.id)&&uuid(r.projectId)&&KNOWN.includes(r.status)).map(r=>({
    id:r.id,projectId:r.projectId,title:label(r.title),project:label(r.project),status:r.status,
    lastRecordedUpdate:dateIso(r.lastUpdate),category:ACTIVE.includes(r.status)?'unfinished-record':'failed-record'
  }));
  const pieces=h.all(`SELECT CASE WHEN typeof(p.id)='text' AND length(CAST(p.id AS BLOB))=36 THEN p.id END id,
    CASE WHEN typeof(p.name)='text' AND length(CAST(p.name AS BLOB))<=480 AND instr(p.name,char(0))=0 THEN p.name END title,
    CASE WHEN typeof(p.created_at)='integer' AND p.created_at BETWEEN 0 AND 8640000000000000 THEN p.created_at END created
    FROM projects p WHERE NOT EXISTS (SELECT 1 FROM tasks t WHERE t.project_id=p.id)
    ORDER BY created IS NULL,created,p.id LIMIT ?`,LIMITS.emptyProjects+1);
  const emptyProjects=pieces.slice(0,LIMITS.emptyProjects).filter(r=>uuid(r.id)).map(r=>({id:r.id,title:label(r.title),recordedCreation:dateIso(r.created)}));
  return {tasks,emptyProjects,taskLimitReached:rows.length>LIMITS.tasks,projectLimitReached:pieces.length>LIMITS.emptyProjects,
    invalidRows:Math.min(rows.length,LIMITS.tasks)-tasks.length+Math.min(pieces.length,LIMITS.emptyProjects)-emptyProjects.length};
}
module.exports={report,LIMITS};
