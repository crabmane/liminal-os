'use strict';
// Counts-only interoperable view of the existing operational DB. Never opens
// the Harness, runs migrations, starts a Runner, reads private prose into JS,
// grants approval, or exports identities. The caller owns scope verification.
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {SCHEMA}=require('./db'),{TASK_STATES}=require('./events');
const LIMIT=1000000;
const APPROVAL_STATES=Object.freeze(['pending','approved','denied','used','void']);
const RUN_STATES=Object.freeze(['running','waiting','done','failed','cancelled']);
const STEP_STATES=Object.freeze(['pending','running','waiting','done','failed','skipped','cancelled']);
const TABLES=Object.freeze(['projects','agents','tasks','tool_calls','approvals','workflows','workflow_runs','workflow_steps']);
const OPEN_TASKS="('queued','running','approval','waiting')";

function bounded(value){
  if(!Number.isSafeInteger(value)||value<0||value>LIMIT)throw Error('Operations counts are outside the reviewed limits.');
  return value;
}
function partition(db,table,states,total){
  // Both names and status strings are fixed source constants, never inputs.
  const row=db.prepare('SELECT '+states.map(s=>"COUNT(CASE WHEN status='"+s+"' THEN 1 END) AS "+s).join(',')+' FROM '+table).get();
  const result={total};
  let sum=0;
  for(const state of states){result[state]=bounded(row[state]);sum+=result[state];}
  if(sum!==total)throw Error('Unknown operations status.');
  return result;
}

function snapshotOperations(dir){
  const file=path.join(dir,'harness.db'),st=fs.lstatSync(file);
  if(!st.isFile()||st.nlink!==1||fs.realpathSync(file)!==file)throw Error('Choose an existing private world database.');
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=2000; BEGIN;');
    if(db.prepare('PRAGMA user_version').get().user_version!==SCHEMA)
      throw Error('Open this world in a matching edition before reviewing.');
    const get=(sql,...args)=>db.prepare(sql).get(...args);
    const totals={};
    for(const table of TABLES){
      // Do not accept a view or virtual table pretending to be an operational
      // store. Check count bounds before targeted SQLite integrity checks.
      if(get("SELECT type FROM pragma_table_list() WHERE schema='main' AND name=?",table)?.type!=='table')
        throw Error('Operations schema is unavailable.');
      totals[table]=bounded(get('SELECT COUNT(*) n FROM '+table).n);
      if(get("PRAGMA quick_check('"+table+"')")?.quick_check!=='ok')
        throw Error('Operations database is damaged.');
    }
    // Broken relationships must not become invented project/approval totals.
    if(get(`SELECT 1 FROM tasks t LEFT JOIN projects p ON p.id=t.project_id
      LEFT JOIN agents e ON e.id=t.agent_id WHERE p.id IS NULL OR e.id IS NULL LIMIT 1`) ||
       get(`SELECT 1 FROM approvals a LEFT JOIN tasks t ON t.id=a.task_id
      LEFT JOIN tool_calls c ON c.id=a.call_id WHERE t.id IS NULL OR c.id IS NULL
      OR c.task_id IS NOT a.task_id OR c.digest IS NOT a.digest LIMIT 1`) ||
       get(`SELECT 1 FROM workflows w LEFT JOIN projects p ON p.id=w.project_id
      WHERE p.id IS NULL LIMIT 1`) ||
       get(`SELECT 1 FROM workflow_runs r LEFT JOIN workflows w ON w.id=r.workflow_id
      WHERE w.id IS NULL LIMIT 1`) ||
       get(`SELECT 1 FROM workflow_steps s LEFT JOIN workflow_runs r ON r.id=s.run_id
      WHERE r.id IS NULL LIMIT 1`) ||
       get(`SELECT 1 FROM workflow_steps s LEFT JOIN tasks t ON t.id=s.task_id
      WHERE s.task_id IS NOT NULL AND t.id IS NULL LIMIT 1`))throw Error('Operations references are invalid.');
    const tasks=partition(db,'tasks',TASK_STATES,totals.tasks);
    const toolApprovals=partition(db,'approvals',APPROVAL_STATES,totals.approvals);
    // Validate the status partitions behind the workflow gate count too.
    partition(db,'workflow_runs',RUN_STATES,totals.workflow_runs);
    partition(db,'workflow_steps',STEP_STATES,totals.workflow_steps);
    const unfinished=bounded(get(`SELECT COUNT(DISTINCT project_id) n FROM tasks WHERE status IN ${OPEN_TASKS}`).n);
    const waiting=bounded(get(`SELECT COUNT(DISTINCT t.project_id) n FROM approvals a JOIN tasks t ON t.id=a.task_id WHERE a.status='pending'`).n);
    // Same waiting predicate as Automation.waiting(); counts only, including
    // check approvals. Never deserialize the private workflow definitions.
    const workflowWaiting=bounded(get(`SELECT COUNT(*) n FROM workflow_steps s JOIN workflow_runs r ON r.id=s.run_id
      WHERE s.status='waiting' AND r.status IN ('running','waiting')`).n);
    if(unfinished>totals.projects||waiting>totals.projects||workflowWaiting>totals.workflow_steps)
      throw Error('Operations project/approval counts are invalid.');
    const result={format:'liminal-organization-operations/1',edition:'electron',scope:'selected-original-world',
      projects:{total:totals.projects,withUnfinishedTasks:unfinished,withPendingToolApprovals:waiting},
      tasks,toolApprovals,workflowApprovals:{waitingSteps:workflowWaiting}};
    db.exec('COMMIT');
    return result;
  }finally{db.close();}
}
module.exports={snapshotOperations};
