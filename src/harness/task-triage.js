'use strict';
// Owner-local triage across retained task records, not the dispatch queue.
// Never read task goals, output, tool arguments, error strings, memory or
// provider configuration to build this bounded metadata projection.
const FORMAT='liminal-task-triage/1', LIMIT=1000, PAGE=24, MAX_TIME=8640000000000000;
const FILTERS=Object.freeze(['queued','waiting','approval','failed']);
const PRIORITIES=Object.freeze(['low','normal','high']);
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BAD=/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TIME;
const unavailable=(filter,reason)=>({format:FORMAT,filter,status:'unavailable',reason,count:null,rows:[]});
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
function label(v,max){
  if(!(v instanceof Uint8Array)||v.byteLength<1||v.byteLength>4*max)throw Error('Invalid task metadata.');
  const s=decoder.decode(v);
  if(s.length<1||s.length>max||s.trim()!==s||BAD.test(s))throw Error('Invalid task metadata.');
  return s;
}
// Internal projection runs inside the caller's read transaction. Keep the
// exact project/employee IDs private for a selected local deep link.
function triageSnapshot(h,filter){
  if(!FILTERS.includes(filter))throw Error('Choose one task triage filter.');
  if(!h?.db?.isOpen||!h.db.isTransaction)throw Error('The task triage snapshot is unavailable.');
  {
    // LIMIT before sorting: do not allocate or parse unbounded task bodies.
    // SELECT CASE prevents oversized/malformed SQLite affinity values from
    // crossing into JS. Joined names come from this same local Harness only.
    const records=h.all(`SELECT
      CASE WHEN typeof(t.id)='text' AND length(CAST(t.id AS BLOB))=36 THEN CAST(t.id AS BLOB) END id,
      CASE WHEN typeof(t.project_id)='text' AND length(CAST(t.project_id AS BLOB))=36 THEN CAST(t.project_id AS BLOB) END projectId,
      CASE WHEN typeof(t.agent_id)='text' AND length(CAST(t.agent_id AS BLOB))=36 THEN CAST(t.agent_id AS BLOB) END employeeId,
      CASE WHEN typeof(t.title)='text' AND length(CAST(t.title AS BLOB)) BETWEEN 1 AND 320 THEN CAST(t.title AS BLOB) END title,
      CASE WHEN typeof(p.name)='text' AND length(CAST(p.name AS BLOB)) BETWEEN 1 AND 240 THEN CAST(p.name AS BLOB) END project,
      CASE WHEN typeof(a.name)='text' AND length(CAST(a.name AS BLOB)) BETWEEN 1 AND 256 THEN CAST(a.name AS BLOB) END employee,
      CASE WHEN typeof(t.priority)='integer' AND t.priority BETWEEN 0 AND 2 THEN t.priority END priority,
      CASE WHEN typeof(t.created_at)='integer' AND t.created_at BETWEEN 0 AND ${MAX_TIME} THEN t.created_at END createdAt,
      CASE WHEN typeof(t.updated_at)='integer' AND t.updated_at BETWEEN 0 AND ${MAX_TIME} THEN t.updated_at END updatedAt,
      CASE WHEN typeof(t.finished_at)='integer' AND t.finished_at BETWEEN 0 AND ${MAX_TIME} THEN t.finished_at END finishedAt,
      t.finished_at IS NULL unfinished,
      CASE WHEN t.rowid BETWEEN 1 AND 9007199254740991 THEN t.rowid END orderKey
      FROM tasks t LEFT JOIN projects p ON p.id=t.project_id LEFT JOIN agents a ON a.id=t.agent_id
      WHERE t.status=? LIMIT ?`,filter,LIMIT+1);
    let result,bindings=[];
    if(records.length>LIMIT)result=unavailable(filter,'record-limit');
    else try{
      const seen=new Set();
      const mapped=records.map(r=>{
        const id=label(r.id,36);
        if(!ID.test(id)||!ID.test(label(r.projectId,36))||!ID.test(label(r.employeeId,36))||seen.has(id)||!Number.isSafeInteger(r.orderKey)||r.orderKey<1||
          !Number.isInteger(r.priority)||r.priority<0||r.priority>2||!time(r.createdAt)||!time(r.updatedAt)||
          (filter==='failed'?r.unfinished!==0||!time(r.finishedAt):r.unfinished!==1||r.finishedAt!==null))throw Error('Invalid task metadata.');
        seen.add(id);
        return {id,projectId:label(r.projectId,36),employeeId:label(r.employeeId,36),title:label(r.title,80),project:label(r.project,60),employee:label(r.employee,64),
          priority:PRIORITIES[r.priority],priorityRank:r.priority,createdAt:r.createdAt,updatedAt:r.updatedAt,
          finishedAt:r.finishedAt,orderKey:r.orderKey};
      });
      // Same priority/age order as the existing runner's queue scan. It is
      // not a dispatch prediction (busy agents, permissions, budget, etc.).
      mapped.sort((a,b)=>filter==='queued'?b.priorityRank-a.priorityRank||a.createdAt-b.createdAt||a.orderKey-b.orderKey:
        (filter==='waiting'||filter==='approval')?a.updatedAt-b.updatedAt||a.orderKey-b.orderKey:b.finishedAt-a.finishedAt||b.orderKey-a.orderKey);
      const takenAt=Date.now();if(!time(takenAt))throw Error('Invalid local clock.');
      bindings=mapped.slice(0,PAGE).map(({priorityRank,...r})=>r);
      result={format:FORMAT,filter,status:'recorded',reason:null,takenAt,count:mapped.length,
        rows:bindings.map(({projectId,employeeId,orderKey,...r})=>r)};
    }catch{result=unavailable(filter,'invalid-metadata');}
    return {result,bindings};
  }
}
function taskTriage(h,filter){
  if(!h?.db?.isOpen||h.db.isTransaction)throw Error('The task triage snapshot is unavailable.');
  h.db.exec('BEGIN');
  try{const {result}=triageSnapshot(h,filter);h.db.exec('COMMIT');return result;}catch(e){try{h.db.exec('ROLLBACK');}catch{}throw e;}
}
module.exports={taskTriage,triageSnapshot,FORMAT,FILTERS,LIMIT,PAGE};
