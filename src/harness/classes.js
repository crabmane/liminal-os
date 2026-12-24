'use strict';
// Living Hypernet professional classes are explicit descriptive selections. Keep old and
// plugin profession names untouched, and keep class choices out of runner/provider/tool
// decisions. Each entry offers an owner-editable recommendation, not an automatic job.
const { randomUUID } = require('node:crypto');
const entry = (id,name,title,goal) => Object.freeze({id,name,title,goal});
const CATALOG = Object.freeze([
  entry('software-engineer','Software Engineer','Review a software change','Review the selected project workspace files, identify the smallest safe improvement, and explain how to verify it. Propose any edit for explicit approval.'),
  entry('systems-architect','Systems Architect','Draft an architecture decision','Read the project notes available in this workspace. Document requirements, dependencies, alternatives, trade-offs, and a proposed architecture decision with sources.'),
  entry('researcher','Researcher','Compare local research sources','Compare the approved source documents already in the project workspace. Cite the exact source and distinguish observations, inferences, and unresolved questions. Do not gather external data without permission.'),
  entry('security-analyst','Security Analyst','Review defensive security risks','Review only authorized project files for defensive security concerns. Cite specific evidence, explain impact, and recommend bounded remediation. Do not scan external systems or run exploits.'),
  entry('data-scientist','Data Scientist','Plan reproducible data analysis','Inspect the authorized project data and document its schema, quality limitations, and a reproducible analysis plan. Distinguish verified calculations from unavailable data.'),
  entry('creative-designer','Creative Designer','Prepare a design brief','Read the approved design references in the project workspace. Propose an original visual direction, asset list and accessibility checks. Identify where source asset rights need confirmation.'),
  entry('video-producer','Video Producer','Prepare a media production plan','Create a shot and editing plan from authorized source descriptions, with deliverables and licensing checks. Do not claim rendered media or publish it, and do not add assets or audio without authorization.'),
  entry('world-builder','World Builder','Design a seeded district','Prepare a district layout, modular asset plan, seed and reproducible validation steps using existing project constraints. Keep fictional events separate from real system actions.'),
  entry('archivist','Archivist','Organize project evidence','Review the available workspace notes and authorized existing memories. Propose a source-attributed index with duplicates and unresolved sources clearly marked. Request approval for any saved note.'),
  entry('project-manager','Project Manager','Prepare a milestone review','Summarize the project’s actual known work, blockers, dependencies and acceptance criteria from the provided workspace evidence. Do not invent tasks, owners or completion percentages.'),
  entry('infrastructure-engineer','Infrastructure Engineer','Plan an infrastructure review','Review authorized configuration and provided resource measurements. Explain capacity, reliability, recovery and deployment trade-offs. Propose checks and changes; do not connect to hosts or deploy anything.'),
  entry('automation-specialist','Automation Specialist','Draft a gated workflow','Map inputs, actions, approval points, dependencies, cancellation and error recovery for the chosen project workflow. Do not enable schedules or run consequential actions.'),
  entry('quality-assurance-engineer','Quality Assurance Engineer','Prepare acceptance checks','Read the project requirements and actual existing test evidence. Propose focused reproducible acceptance checks, expected outputs and regressions; distinguish tests actually run from plans.'),
  entry('financial-analyst','Financial Analyst','Review recorded resource costs','Summarize authorized recorded token and cost data supplied in this project. Clearly distinguish reported, estimated and unknown values. Propose budget improvements without financial transactions.'),
  entry('executive-coordinator','Executive Coordinator','Draft a coordination agenda','Use available project records to propose a concise agenda, current dependencies, named decision points and candidate actions for owner review. Do not start work or send messages.'),
  entry('paranormal-investigator','Paranormal Investigator','Draft a fictional case file','Create a clearly labeled fictional Midnight Bureau investigation with clues, branching options and continuity notes. Never portray fictional anomalies as actual security incidents or trigger real operations.'),
]);
const ids = new Set(CATALOG.map(c=>c.id));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validId = id => typeof id === 'string' && UUID.test(id);
const validClass = id => id === null || typeof id === 'string' && ids.has(id);
const validRevision = rev => rev === null || validId(rev);
const keys = (obj,want) => obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).length===want.length && want.every(k=>Object.hasOwn(obj,k));
function storedClass(row) {
  const valid = validClass(row.class_id) && validRevision(row.class_revision) && (row.class_id === null || row.class_revision !== null)
    && (row.class_revision === null || validId(row.id));
  return { agentId: row.id, classId: valid ? row.class_id : null, revision: valid ? row.class_revision : null, invalid: !valid };
}

function classView(h) {
  return { version: 1, catalog: CATALOG, members: h.all('SELECT id,class_id,class_revision FROM agents ORDER BY created_at,id').map(storedClass) };
}

// Owner-only selection on an existing active UUID. Never changes profession, model,
// tools, budget, employment, open work, memory or identity. Exact revisions reject
// stale selections even when the class was changed and changed back.
function assignClass(h,input) {
  if (!keys(input,['agentId','classId','expectedRevision']) || !validId(input.agentId) ||
      !validClass(input.classId) || !validRevision(input.expectedRevision)) throw Error('Choose a professional class from the current staff file.');
  return h.events.transaction(()=>{
    h.activeAgent(input.agentId);
    const cur=storedClass(h.get('SELECT id,class_id,class_revision FROM agents WHERE id=?',input.agentId));
    if(cur.invalid)throw Error('The saved professional class is invalid.');
    if(cur.revision!==input.expectedRevision)throw Error('The professional class has changed. Open this staff file again.');
    if(cur.classId===input.classId)return cur;
    const next={agentId:cur.agentId,classId:input.classId,revision:randomUUID(),invalid:false};
    h.run('UPDATE agents SET class_id=?,class_revision=? WHERE id=?',next.classId,next.revision,next.agentId);
    h.events.append('agent.class',{previousId:cur.classId,classId:next.classId},{agentId:next.agentId});
    return next;
  });
}

// Run only within the existing verified backup disarm transaction for schema 10+.
// Invalid data is discarded; valid class metadata uses a fresh revision, not the
// backup writer's revision. Nothing here is a permission or work instruction.
function restoreClasses(db) {
  const write=db.prepare('UPDATE agents SET class_id=?,class_revision=? WHERE id=?');
  for(const row of db.prepare('SELECT id,class_id,class_revision FROM agents WHERE class_id IS NOT NULL OR class_revision IS NOT NULL').all()) {
    const c=storedClass(row);
    write.run(c.invalid ? null : c.classId, c.invalid ? null : randomUUID(), row.id);
  }
}

module.exports={CATALOG,classView,assignClass,restoreClasses};
