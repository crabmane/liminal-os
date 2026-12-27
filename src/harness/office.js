'use strict';
// Living Hypernet: one physical desk in the Engineering District, bound to an existing
// Harness employee. The office is a location, not an authority: no tool grants, model
// invocations, approvals or task ownership are changed here.
const { randomUUID } = require('node:crypto');
const { dispatchBudget } = require('./task-budget');
const KEY = 'living-hypernet.office.v1';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idOrNull = id => id === null || typeof id === 'string' && ID.test(id);
const keys = (o, want) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).length === want.length && want.every(k => Object.hasOwn(o,k));
const RECENT = 12, MAX_RECORD_BYTES = 512;
// Shared strict decoder for runtime and untrusted backup material. A caller never
// reuses the original JSON bytes; the accepted fields are copied into a new record.
function decodeAssignment(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value,'utf8') > MAX_RECORD_BYTES) return null;
  let a;
  try { a = JSON.parse(value); } catch { return null; }
  if (!keys(a,['version','agentId','assignedAt','revision']) || a.version !== 1 || !idOrNull(a.agentId)
      || !Number.isSafeInteger(a.assignedAt) || a.assignedAt < 0
      || typeof a.revision !== 'string' || !ID.test(a.revision)) return null;
  return { version: 1, agentId: a.agentId, assignedAt: a.assignedAt, revision: a.revision };
}
function readAssignment(h) {
  const row = h.get('SELECT value FROM settings WHERE key=?', KEY);
  if (!row) return null;
  const a = decodeAssignment(row.value);
  if (!a || (a.agentId && !h.get('SELECT 1 FROM agents WHERE id=?', a.agentId))) throw Error('This office record is invalid.');
  return a;
}

// Called only inside the verified backup's disarm transaction. Copy one occupied,
// data-only office record if it refers to an employee retained in this database.
// Never use the backup's revision in the newly restored profile; a former employee
// is still a historical occupant. This function cannot restore permissions or tasks.
function officeBackupRecord(db) {
  const row = db.prepare(`SELECT value FROM settings WHERE key=? AND typeof(value)='text'
    AND length(CAST(value AS BLOB))<=?`).get(KEY, MAX_RECORD_BYTES);
  const a = row && decodeAssignment(row.value);
  if (!a?.agentId || !db.prepare('SELECT 1 FROM agents WHERE id=?').get(a.agentId)) return null;
  return { key: KEY, value: JSON.stringify({ ...a, revision: randomUUID() }) };
}

// Owner-only desktop action. Checking the old assignment prevents a stale UI from
// replacing a different employee. HR archival does not erase their desk or history.
function assignOffice(h, input) {
  if (!keys(input,['agentId','expectedAgentId','expectedRevision']) || ![input.agentId,input.expectedAgentId,input.expectedRevision].every(idOrNull))
    throw Error('Choose an employee from the current office roster.');
  return h.events.transaction(() => {
    const old = readAssignment(h);
    if ((old?.agentId ?? null) !== input.expectedAgentId || (old?.revision ?? null) !== input.expectedRevision)
      throw Error('This office has changed. Open it again.');
    const a = input.agentId === null ? null : h.activeAgent(input.agentId);
    if ((a?.id ?? null) === (old?.agentId ?? null)) return old;
    // A vacant desk keeps a revision too: even A → B → A or vacant → occupied → vacant
    // rejects a stale click. The revision is a UI concurrency check, not a permission.
    const next = { version: 1, agentId: a?.id ?? null, assignedAt: h.now(), revision: randomUUID() };
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', KEY, JSON.stringify(next));
    h.events.append('office.assigned', { previousId: old?.agentId ?? null, occupantId: a?.id ?? null }, { agentId: a?.id ?? null });
    return next;
  });
}

const brief = a => ({ id: a.id, name: a.name, profession: a.profession, providerLabel: a.providerLabel,
  scripted: a.scripted, state: a.state, former: a.firedAt != null, departmentId: a.departmentId });

// Read the live authoritative records in a single SQLite snapshot, not the UI's limited
// task board. Recent task and memory lists are bounded; counters cover the selected employee's entire history.
function officeView(h) {
  h.db.exec('BEGIN');
  try {
    const record = readAssignment(h);
    const assignment = record?.agentId ? record : null;
    const choices = h.agents().map(brief);
    const base = { version: 1, location: 'engineering:employee-office', assignment, revision: record?.revision ?? null, choices };
    let result = { ...base, employee: null, ledger: null, tasks: [], memories: [] };
    if (assignment) {
      const a = h.agent(assignment.agentId), id = a.id;
      const raw = h.get(`SELECT COUNT(*) tasks,
        COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) done,
        COALESCE(SUM(CASE WHEN status IN ('queued','running','approval','waiting') THEN 1 ELSE 0 END),0) open,
        COALESCE(SUM(CASE WHEN status IN ('failed','cancelled') THEN 1 ELSE 0 END),0) stopped,
        COALESCE(SUM(json_extract(usage,'$.tokensIn')),0) tokensIn,
        COALESCE(SUM(json_extract(usage,'$.tokensOut')),0) tokensOut,
        COALESCE(SUM(json_extract(usage,'$.steps')),0) steps,
        COALESCE(SUM(json_extract(usage,'$.ms')),0) ms,
        COALESCE(MAX(json_extract(usage,'$.estimated')),0) estimated FROM tasks WHERE agent_id=?`, id);
      const ledger = { ...raw, estimated: !!raw.estimated, apiCost: null };
      // Only successful recorded scripted steps are known to have zero model cost.
      // Failed/unreported calls, hardware and subscriptions are never priced here.
      const recorded = h.get(`SELECT COUNT(*) n FROM events
        WHERE agent_id=? AND type='step.model' AND json_extract(data,'$.provider')='scripted'`, id);
      ledger.scriptedSteps = recorded.n;
      const tasks = h.all('SELECT id FROM tasks WHERE agent_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?', id, RECENT)
        .map(({id}) => {
          const t = h.task(id);
          return { id, projectId: t.projectId, title: t.title, status: t.status, budget: t.budget, usage: t.usage, dispatchBudget: dispatchBudget(h,t), tokensLeft: Math.max(0, h.tokenBudget(id).left) };
        });
      const memoryWhere = `m.source='task' AND m.agent_id=? AND t.agent_id=m.agent_id AND m.owner_id=t.project_id AND m.scope='project'`;
      const memoryCount = h.get(`SELECT COUNT(*) n FROM memories m JOIN tasks t ON t.id=m.task_id WHERE ${memoryWhere}`, id).n;
      const memories = h.all(`SELECT m.id FROM memories m JOIN tasks t ON t.id=m.task_id WHERE ${memoryWhere}
        ORDER BY m.updated_at DESC, m.n DESC LIMIT ?`, id, RECENT).map(({id}) => {
          const m = h.memory.get(id);
          return { id, title: m.title, attribution: m.attribution, taskId: m.taskId, version: m.version,
            excerpt: m.body.slice(0, 600) };
        });
      result = { ...base, employee: { ...brief(a), department: a.departmentId ? h.department(a.departmentId).name : null },
        ledger, tasks, memories, memoryCount };
    }
    h.db.exec('COMMIT');
    return result;
  } catch (e) { h.db.exec('ROLLBACK'); throw e; }
}
// Recent actual receipt evidence only. Calendar appointments are owner-only
// and have no employee association. Desk changes do not establish attendance,
// hours, work schedule or availability. Never expose another occupant's ID.
const HISTORY_LIMIT=100,HISTORY_WINDOW=5000;
const historyFail=()=>Error('Office assignment evidence unavailable. Reopen the selected office.');
function historyBinding(input){
 const fail=historyFail;
 const {types:{isProxy}}=require('node:util');
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==2)throw fail();
 const read=k=>{const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value'))throw fail();return d.value;};
 const employeeId=read('employeeId'),revision=read('revision');
 if(typeof employeeId!=='string'||!ID.test(employeeId)||typeof revision!=='string'||!ID.test(revision))throw fail();
 return {employeeId,revision};
}
const decodeHistoryBytes=bytes=>{
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)throw historyFail();
 return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
};
function requireCurrentAssignment(h,{employeeId,revision}){
 const saved=h.get(`SELECT CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN CAST(value AS BLOB) ELSE NULL END bytes FROM settings WHERE key=?`,MAX_RECORD_BYTES,KEY);
 const raw=decodeHistoryBytes(saved?.bytes),assignment=decodeAssignment(raw);
 if(!assignment||JSON.stringify(assignment)!==raw||assignment.agentId!==employeeId||assignment.revision!==revision||!h.get('SELECT 1 FROM agents WHERE id=?',employeeId))throw historyFail();
}
function assignmentCurrent(h,input){
 const binding=historyBinding(input);
 h.db.exec('BEGIN');
 try{requireCurrentAssignment(h,binding);h.db.exec('COMMIT');return {version:1,...binding,current:true};}
 catch{h.db.exec('ROLLBACK');throw historyFail();}
}
function assignmentHistory(h,input){
 const binding=historyBinding(input),{employeeId,revision}=binding,fail=historyFail;
 h.db.exec('BEGIN');
 try{
  requireCurrentAssignment(h,binding);
  const high=h.get('SELECT COALESCE(MAX(id),0) id FROM events').id;
  if(!Number.isSafeInteger(high)||high<0)throw fail();
  const lower=Math.max(0,high-HISTORY_WINDOW);
  const rows=h.all(`SELECT id,at,typeof(agent_id) agentKind,
    CASE WHEN typeof(agent_id)='text' AND length(CAST(agent_id AS BLOB))=36 THEN agent_id ELSE NULL END occupant,
    typeof(task_id) taskKind,
    CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=160 THEN CAST(data AS BLOB) ELSE NULL END bytes
    FROM events WHERE id>? AND id<=? AND type='office.assigned' ORDER BY id DESC LIMIT ?`,lower,high,HISTORY_LIMIT+1);
  const records=[];
  for(const row of rows.slice(0,HISTORY_LIMIT)){
   const raw=decodeHistoryBytes(row.bytes),data=JSON.parse(raw);
   if(!keys(data,['previousId','occupantId'])||![data.previousId,data.occupantId].every(idOrNull)||
     data.previousId===data.occupantId||JSON.stringify({previousId:data.previousId,occupantId:data.occupantId})!==raw||
     !Number.isSafeInteger(row.id)||row.id<=0||!Number.isSafeInteger(row.at)||row.at<0||row.at>8640000000000000||
     row.taskKind!=='null'||(data.occupantId===null?row.agentKind!=='null':row.agentKind!=='text'||row.occupant!==data.occupantId))throw fail();
   if(data.occupantId===employeeId)records.push({receiptId:row.id,at:row.at,change:'assigned'});
   else if(data.previousId===employeeId)records.push({receiptId:row.id,at:row.at,change:data.occupantId===null?'vacated':'replaced'});
  }
  h.db.exec('COMMIT');
  return {version:1,employeeId,revision,records,truncated:lower>0||rows.length>HISTORY_LIMIT,schedule:null,availability:null};
 }catch{h.db.exec('ROLLBACK');throw fail();}
}

// Explicit current-desk read of the same owner's already-linked local
// appointments. Both revisions bind the snapshot; no scheduling or dispatch.
function appointmentBinding(input,verify){
 const fail=()=>Error('Office appointment evidence unavailable. Reopen the selected office.');
 if(!verify)return historyBinding(input);
 const {types:{isProxy}}=require('node:util');
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==3)throw fail();
 const copy={};
 for(const key of ['employeeId','revision','calendarRevision']){
  const d=Object.getOwnPropertyDescriptor(input,key);if(!d||!Object.hasOwn(d,'value'))throw fail();copy[key]=d.value;
 }
 const binding=historyBinding({employeeId:copy.employeeId,revision:copy.revision});
 if(!(copy.calendarRevision===null||typeof copy.calendarRevision==='string'&&ID.test(copy.calendarRevision)))throw fail();
 return {...binding,calendarRevision:copy.calendarRevision};
}
function linkedAppointments(h,input,{verify=false}={}){
 const fail=()=>Error('Office appointment evidence unavailable. Reopen the selected office.');
 const binding=appointmentBinding(input,verify);
 h.db.exec('BEGIN');
 try{
  requireCurrentAssignment(h,binding);
  const calendar=require('./calendar').readCalendar(h);
  if(verify&&calendar.revision!==binding.calendarRevision)throw fail();
  const base={version:1,employeeId:binding.employeeId,revision:binding.revision,calendarRevision:calendar.revision};
  const result=verify?{...base,current:true}:{...base,appointments:calendar.version>=2?calendar.events.filter(e=>e.employeeId===binding.employeeId).map(({id,title,start,end})=>({id,title,start,end})):[],schedule:null,availability:null};
  h.db.exec('COMMIT');return result;
 }catch{h.db.exec('ROLLBACK');throw fail();}
}

module.exports = { assignOffice, officeView, officeBackupRecord, readAssignment, assignmentHistory, assignmentCurrent, linkedAppointments };
