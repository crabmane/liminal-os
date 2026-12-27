'use strict';
// Retained task metadata for the previous UTC day of an immutable workflow
// run. Bounded local read only, no screen capture, model, files or new store.
const DAY=86400000, MAX_TIME=8640000000000000, SCAN_LIMIT=50000, DAILY_LIMIT=1000;
const UNAVAILABLE='Recorded project activity is unavailable: invalid retained task metadata or run time.';
const BOUND='Recorded project activity is unavailable: more than 50,000 world task rows or 1,000 matching daily records. No partial count is shown.';
const unavailable=()=>Error(UNAVAILABLE);
const bound=()=>Error(BOUND);
const validTime=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TIME;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TERMINAL=new Set(['done','failed','cancelled']);
function summarizeProjectActivity(h,projectId,startedAt){
 if(!h?.db?.isOpen||!h.db.isTransaction||typeof projectId!=='string'||!UUID.test(projectId)||!validTime(startedAt)||startedAt<DAY||
    !h.get('SELECT 1 FROM projects WHERE id=? COLLATE BINARY',projectId))throw unavailable();
 const end=Math.floor(startedAt/DAY)*DAY,start=end-DAY;
 // No project index exists on the retained task table. Limit the world
 // scan before any selected-project traversal, without projecting world totals.
 const size=h.get('SELECT COUNT(*) n FROM (SELECT 1 FROM tasks LIMIT ?)',SCAN_LIMIT+1)?.n;
 if(!Number.isSafeInteger(size)||size<0||size>SCAN_LIMIT+1)throw unavailable();
 if(size>SCAN_LIMIT)throw bound();
 // Invalid metadata in this exact project could hide an in-window record.
 // Reject rather than silently count it as absent. Do not read task content.
 const invalid=h.get(`SELECT 1 FROM tasks WHERE project_id=? COLLATE BINARY AND (
   typeof(created_at)<>'integer' OR created_at<0 OR created_at>${MAX_TIME}
   OR typeof(status)<>'text' OR status COLLATE BINARY NOT IN ('queued','running','approval','waiting','done','failed','cancelled')
   OR (status COLLATE BINARY IN ('done','failed','cancelled') AND
       (typeof(finished_at)<>'integer' OR finished_at<created_at OR finished_at>${MAX_TIME}))
   OR (status COLLATE BINARY IN ('queued','running','approval','waiting') AND finished_at IS NOT NULL)
 ) LIMIT 1`,projectId);
 if(invalid)throw unavailable();
 const rows=h.all(`SELECT created_at created,finished_at finished,status FROM tasks WHERE project_id=? COLLATE BINARY
   AND ((created_at>=? AND created_at<?) OR (finished_at>=? AND finished_at<?)) LIMIT ?`,projectId,start,end,start,end,DAILY_LIMIT+1);
 if(rows.length>DAILY_LIMIT)throw bound();
 let created=0;const finished={done:0,failed:0,cancelled:0};
 for(const r of rows){
   if(!validTime(r.created)||!(TERMINAL.has(r.status)?validTime(r.finished)&&r.finished>=r.created:r.finished===null&&['queued','running','approval','waiting'].includes(r.status)))throw unavailable();
   if(r.created>=start&&r.created<end)created++;
   if(r.finished!==null&&r.finished>=start&&r.finished<end)finished[r.status]++;
 }
 return [
  'Recorded project task activity — previous UTC calendar day',
  'Window (UTC, end exclusive): '+new Date(start).toISOString()+' to '+new Date(end).toISOString(),
  'Tasks created: '+created,
  'Recorded terminal tasks finished: '+(finished.done+finished.failed+finished.cancelled),
  'Done: '+finished.done+' · Failed: '+finished.failed+' · Cancelled: '+finished.cancelled,
  'Retained task records with a creation or finish this day: '+rows.length,
  'Counts reflect retained project task rows at this run; not computer activity, work time, model execution proof, or a complete activity log.'
 ].join('\n');
}
module.exports={summarizeProjectActivity,SCAN_LIMIT,DAILY_LIMIT,UNAVAILABLE,BOUND};
