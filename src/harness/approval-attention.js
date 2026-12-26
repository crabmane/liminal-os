'use strict';

// An owner-local, read-only projection of the two established approval queues.
// No title, prompt, call ID, user content, task arguments or workflow definition
// is read into JavaScript. These records are not authority to approve anything.
const FORMAT='liminal-approval-attention/1';
const LIMIT=1000;
const MAX_TIME=8640000000000000;
const timestamp=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_TIME;
const unavailable=reason=>({status:'unavailable',reason,count:null,oldestAt:null,newestAt:null});
function collect(h,sql){
  const rows=h.all(sql,LIMIT+1);
  if(rows.length>LIMIT)return unavailable('record-limit');
  if(rows.some(r=>!timestamp(r.at)))return unavailable('invalid-time');
  const values=rows.map(r=>r.at);
  return {status:'recorded',reason:null,count:values.length,oldestAt:values.length?Math.min(...values):null,newestAt:values.length?Math.max(...values):null};
}
function approvalSnapshot(h){
  if(!h?.db?.isOpen||!h.db.isTransaction)throw Error('The approval attention snapshot is unavailable.');
    // Match the existing queues' status predicates, without reading their
    // potentially sensitive tool summaries or parsing workflow definitions.
    // CASE keeps malformed SQLite INTEGER-affinity values out of the bridge.
    const tools=collect(h,`SELECT CASE WHEN typeof(created_at)='integer' AND created_at BETWEEN 0 AND ${MAX_TIME} THEN created_at END at
      FROM approvals WHERE status='pending' LIMIT ?`);
    const workflows=collect(h,`SELECT CASE WHEN typeof(s.started_at)='integer' AND s.started_at BETWEEN 0 AND ${MAX_TIME} THEN s.started_at END at
      FROM workflow_steps s JOIN workflow_runs r ON r.id=s.run_id
      WHERE s.status='waiting' AND r.status IN ('running','waiting') LIMIT ?`);
    return {tools,workflows};
}
function approvalAttention(h){
  if(!h?.db?.isOpen||h.db.isTransaction)throw Error('The approval attention snapshot is unavailable.');
  h.db.exec('BEGIN');
  try{
    const {tools,workflows}=approvalSnapshot(h);
    const takenAt=Date.now();if(!timestamp(takenAt))throw Error('The local clock is unavailable.');
    h.db.exec('COMMIT');
    return {format:FORMAT,takenAt,tools,workflows};
  }catch(e){try{h.db.exec('ROLLBACK');}catch{}throw e;}
}
module.exports={approvalAttention,approvalSnapshot,LIMIT,FORMAT};
