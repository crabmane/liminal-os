'use strict';
// Retained task metadata for the previous UTC day of an immutable workflow
// run. Bounded local read only, no screen capture, model, files or new store.
const {PROPOSAL_FLAG}=require('../core/project-proposal.mjs');
const DAY=86400000, MAX_TIME=8640000000000000, SCAN_LIMIT=50000, DAILY_LIMIT=1000;
const UNAVAILABLE='Recorded project activity is unavailable: invalid retained task metadata or run time.';
const BOUND='Recorded project activity is unavailable: more than 50,000 world task rows or 1,000 matching daily records. No partial count is shown.';
const unavailable=()=>Error(UNAVAILABLE);
const bound=()=>Error(BOUND);
const validTime=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TIME;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TERMINAL=new Set(['done','failed','cancelled']);
function countProjectActivity(h,projectId,startedAt){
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
 return {start,end,created,finished,records:rows.length};
}
function summarizeProjectActivity(h,projectId,startedAt){
 const {start,end,created,finished,records}=countProjectActivity(h,projectId,startedAt);
 return [
  'Recorded project task activity — previous UTC calendar day',
  'Window (UTC, end exclusive): '+new Date(start).toISOString()+' to '+new Date(end).toISOString(),
  'Tasks created: '+created,
  'Recorded terminal tasks finished: '+(finished.done+finished.failed+finished.cancelled),
  'Done: '+finished.done+' · Failed: '+finished.failed+' · Cancelled: '+finished.cancelled,
  'Retained task records with a creation or finish this day: '+records,
  'Counts reflect retained project task rows at this run; not computer activity, work time, model execution proof, or a complete activity log.'
 ].join('\n');
}
// Deterministic proposal from aggregate retained failure counts, not AI or a
// diagnosis. No task body, report, identity, run input or user-derived text
// enters this fixed marker or proposal wording.
function renderProposal(start,end,failed){
 const proposed=failed>=2;
 return [
  proposed?PROPOSAL_FLAG:'LIMINAL-PROPOSAL:NO',
  'Deterministic local project proposal scan — not AI',
  'Window (UTC, end exclusive): '+new Date(start).toISOString()+' to '+new Date(end).toISOString(),
  'Recorded failed terminal tasks: '+failed+' (threshold: 2)',
  ...(proposed?['Draft title: Reliability follow-up review','Draft objective: Review authorized local failure evidence, identify possible causes, and propose bounded verification and corrective work for the owner to consider.']:['No proposal: fewer than two retained failed terminal tasks in this selected project and day.']),
  'Retained counts alone do not establish failure causes, verified execution, or a complete history.',
  'Review only. No project or task created, assigned or dispatched; no new authority.'
 ].join('\n');
}
function proposeProjectReview(h,projectId,startedAt){
 const {start,end,finished}=countProjectActivity(h,projectId,startedAt);
 return renderProposal(start,end,finished.failed);
}
// Validate the whole bounded receipt against its canonical framing and run day.
function proposalReceiptDecision(output,startedAt){
 if(typeof output!=='string'||output.length>1000||!validTime(startedAt)||startedAt<DAY)return null;
 const lines=output.split('\n');
 const match=/^Recorded failed terminal tasks: (0|[1-9][0-9]{0,3}) \(threshold: 2\)$/.exec(lines[3]??'');
 if(!match)return null;
 const failed=Number(match[1]),end=Math.floor(startedAt/DAY)*DAY;
 if(failed>DAILY_LIMIT||output!==renderProposal(end-DAY,end,failed))return null;
 return failed>=2;
}
module.exports={summarizeProjectActivity,proposeProjectReview,proposalReceiptDecision,SCAN_LIMIT,DAILY_LIMIT,UNAVAILABLE,BOUND};
