'use strict';
// Typed harness events. Every state change the harness makes is one of these, validated,
// appended to the events table and then pushed to subscribers (the window, the headless
// event stream). Avatars and the Observatory draw only from these.

// Real execution states from the spec (section 7). Nothing else may be shown as an agent's state.
const AGENT_STATES = Object.freeze(['idle', 'planning', 'working', 'tool', 'collaborating', 'approval',
  'dependencies', 'testing', 'blocked', 'failed', 'completed', 'offline']);
const TASK_STATES = Object.freeze(['queued', 'running', 'approval', 'waiting', 'done', 'failed', 'cancelled']);
const TERMINAL = Object.freeze(['done', 'failed', 'cancelled']);

// What an organization writes down about itself (src/harness/org.js).
const ORG_KINDS = Object.freeze(['objective', 'product', 'customer', 'brand', 'procedure', 'policy', 'kpi', 'budget']);

// Field kinds: s string, s? optional string, i integer >= 0, i? optional, n? optional integer (any sign), b boolean, o plain object.
const TYPES = Object.freeze({
  'academy.saved': { instructionId: 's', scope: ['colony', 'department', 'project', 'agent'], kind: ['instruction', 'procedure', 'correction'], title: 's', version: 'i', created: 'b' },
  'academy.retired': { instructionId: 's', title: 's', retired: 'b' },
  'academy.applied': { count: 'i' },
  'treasury.limit': { limitId: 's', scope: ['agent', 'department', 'organization'], period: ['day', 'month', 'total'], tokens: 'i', removed: 'b' },
  'treasury.paused': { limitId: 's', scope: ['agent', 'department', 'organization'], period: ['day', 'month', 'total'], tokens: 'i', used: 'i' },
  'treasury.resumed': { limitId: 's', scope: ['agent', 'department', 'organization'], period: ['day', 'month', 'total'] },
  'org.created': { orgId: 's', name: 's' },
  'org.updated': { orgId: 's', name: 's', fields: 'o' },
  'org.record.saved': { orgId: 's', recordId: 's', kind: ORG_KINDS, title: 's', created: 'b', revision: 'i' },
  'org.record.archived': { orgId: 's', recordId: 's', kind: ORG_KINDS, title: 's', archived: 'b' },
  'hr.hired': { name: 's', leadId: 's', rehire: 'b' },
  'hr.title': { name: 's', title: 's?' },
  'hr.reviewed': { name: 's', reviewId: 's', rating: ['commended', 'noted', 'corrected'] },
  'hr.autonomy': { name: 's', from: 'i', to: 'i' },
  'hr.suspended': { name: 's', suspended: 'b' },
  'hr.rank': { name: 's', from: 'i', to: 'i', xp: 'i' },
  'hr.fired': { name: 's', leadId: 's', cancelled: 'i', workflows: 'i' },
  'agent.created': { name: 's', profession: 's', provider: 's', origin: ['godot', undefined] },
  'agent.updated': { fields: 'o' },
  'agent.class': { previousId: 's?', classId: 's?' },
  'office.assigned': { previousId: 's?', occupantId: 's?' },
  'agent.state': { state: AGENT_STATES, reason: 's?' },
  'project.created': { name: 's' },
  'task.created': { title: 's', parentId: 's?', scripted: 'b', priority: ['low', 'normal', 'high', undefined] },
  'task.priority': { priority: ['low', 'normal', 'high'] },
  'department.created': { name: 's' },
  'department.removed': { name: 's' },
  'agent.department': { department: 's?' },
  'crew.pairing': { a: 's', b: 's', status: ['saved', 'removed'] },
  'memory.created': { scope: ['agent', 'department', 'project', 'colony'], title: 's', source: ['user', 'agent', 'document', 'task', 'import'], redacted: 'b' },
  'memory.updated': { scope: ['agent', 'department', 'project', 'colony'], title: 's', version: 'i' },
  'memory.deleted': { scope: ['agent', 'department', 'project', 'colony'], count: 'i' },
  'memory.ingested': { scope: ['agent', 'department', 'project', 'colony'], document: 's', count: 'i', redacted: 'b' },
  'memory.consolidated': { removed: 'i' },
  'memory.imported': { added: 'i', skipped: 'i' },
  // The Knowledge Library (Enterprise District). A new document still reports as memory.ingested.
  'library.filed': { scope: ['agent', 'department', 'project', 'colony'], document: 's', count: 'i' },
  'library.revised': { scope: ['agent', 'department', 'project', 'colony'], document: 's', kind: 's', revision: 'i', count: 'i', redacted: 'b' },
  'library.removed': { scope: ['agent', 'department', 'project', 'colony'], document: 's', count: 'i' },
  'library.retrieved': { via: ['context', 'recall', 'summary'], count: 'i', documents: 'i' },
  // The Memory Bank: the owner's retention rules, what they removed, and a summary asked of an agent.
  'memory.retention': { scope: 's?', source: ['user', 'agent', 'task', 'import'], days: 'i', removed: 'b' },
  'memory.expired': { scope: 's?', source: ['user', 'agent', 'task', 'import'], days: 'i', count: 'i' },
  'memory.summary': { scope: ['agent', 'department', 'project', 'colony'], count: 'i' },
  // The Planning Room. A step's own progress is its task's events; these say what the plan did.
  'plan.saved': { planId: 's', title: 's', steps: 'i' },
  'plan.state': { planId: 's', status: ['active', 'stopped', 'done'] },
  // held: a ready step could not be given its task, with the reason, so a plan never stalls silently.
  'plan.step': { planId: 's', seq: 'i', state: ['dispatched', 'done', 'failed', 'held'], reason: 's?' },
  'plan.proposal': { planId: 's', state: ['asked', 'accepted'] },
  'workflow.saved': { workflow: 's', version: 'i', created: 'b' },
  'workflow.deleted': { workflow: 's' },
  'workflow.run': { runId: 's', workflow: 's', status: ['running', 'waiting', 'done', 'failed', 'cancelled'], trigger: ['manual', 'schedule', 'event'], reason: 's?' },
  'workflow.step': { runId: 's', step: 's', kind: ['agent', 'approval', 'condition', 'archive', 'check', 'commit'],
    status: ['running', 'waiting', 'done', 'failed', 'skipped', 'cancelled', 'retrying'], attempt: 'i', reason: 's?' },
  'workflow.skipped': { workflow: 's', trigger: ['schedule', 'event'], reason: 's' },
  // What a watch or a webhook did. Never a file name, a commit subject, what a caller sent or a secret.
  'workflow.trigger': { workflow: 's', kind: ['file', 'commit', 'webhook'], state: ['armed', 'noticed', 'started', 'problem'], count: 'i?', reason: 's?' },
  'git.repo': { project: 's', action: ['init', 'import'] },
  'git.commit': { project: 's', sha: 's', files: 'i', by: ['user', 'agent', 'workflow'] },
  'check.saved': { check: 's', project: 's', created: 'b' },
  'check.deleted': { check: 's', project: 's' },
  'check.run': { runId: 's', check: 's', project: 's', status: ['running', 'passed', 'failed', 'timeout', 'cancelled', 'error', 'interrupted'],
    by: ['user', 'agent', 'workflow'], exitCode: 'n?', ms: 'i?' },
  'plugin.changed': { plugin: 's', version: 's?', action: ['installed', 'updated', 'enabled', 'disabled', 'rolled-back', 'removed', 'theme'], theme: 's?' },
  'plugin.run': { plugin: 's', tool: 's', by: ['agent', 'user'], outcome: ['ok', 'error', 'timeout', 'refused', 'stopped'], ms: 'i' },
  'worker.enrolled': { worker: 's', name: 's' },
  'worker.link': { worker: 's', name: 's', state: ['online', 'offline'], reason: 's?' },
  // The saved link opened by itself after it could not at first.
  'worker.listening': { host: 's', port: 'i' },
  'worker.revoked': { worker: 's', name: 's' },
  'worker.job': { jobId: 's', need: 's', worker: 's?', outcome: ['done', 'failed', 'requeued', 'cancelled', 'timeout'], attempt: 'i', ms: 'i?', reason: 's?' },
  'task.state': { status: TASK_STATES, reason: 's?' },
  'task.budget': { limit: 's', used: 'i', max: 'i' },
  'step.model': { seq: 'i', provider: 's', model: 's', tokensIn: 'i', tokensOut: 'i', estimated: 'b', ms: 'i', toolCalls: 'i', worker: 's?', departmentId: 's?', departmentName: 's?' },
  'step.tool': { seq: 'i', callId: 's', tool: 's', risk: 's', outcome: ['ok', 'error', 'denied', 'refused'], summary: 's?' },
  'approval.requested': { approvalId: 's', callId: 's', tool: 's', summary: 's', target: 's?' },
  'approval.decided': { approvalId: 's', decision: ['approved', 'denied', 'void'] },
  'provider.error': { provider: 's', message: 's' },
  // The Model Lab: the owner's fallbacks for an agent, a call that moved to the next model, and a
  // provider asked whether it can be reached (no prompt is sent for that).
  'route.saved': { fallbacks: 'i', offDevice: 'b' },
  'route.fallback': { from: 's', to: 's', reason: 's' },
  'provider.health': { provider: 's', model: 's', target: 's', ok: ['yes', 'no', 'unknown'], ms: 'i', message: 's' },
  // The Sales Floor: ids and states only. A contact's name or address is never part of an event.
  'crm.contact': { contactId: 's', state: ['added', 'changed', 'archived', 'restored', 'removed'] },
  'crm.stage': { contactId: 's', from: ['lead', 'contacted', 'qualified', 'proposal', 'won', 'lost'], to: ['lead', 'contacted', 'qualified', 'proposal', 'won', 'lost'] },
  'crm.consent': { contactId: 's', state: ['unknown', 'granted', 'refused'] },
  'crm.entry': { contactId: 's', kind: ['note', 'call', 'meeting', 'message'] },
  'crm.draft': { contactId: 's', state: ['asked', 'filed', 'ended'], offDevice: 'b' },
  'crm.imported': { added: 'i', skipped: 'i' },
  // The Campaign Desk: a campaign, a piece and an agent's proposal, by id and state.
  'campaign.saved': { campaignId: 's', state: ['created', 'changed', 'removed', 'planned', 'running', 'finished'] },
  'campaign.piece': { campaignId: 's', pieceId: 's', state: ['added', 'changed', 'submitted', 'approved', 'sent_back', 'reopened', 'published', 'removed'] },
  'campaign.proposal': { pieceId: 's', state: ['asked', 'ready', 'ended', 'used', 'dropped'] },
  // The Web Studio: a site by id and state, and counts. No page text, file name or address.
  'site.saved': { siteId: 's', state: ['created', 'changed', 'removed', 'submitted', 'approved', 'sent_back'] },
  'site.task': { siteId: 's', state: ['asked', 'ended'] },
  'site.checked': { siteId: 's', pages: 'i', findings: 'i' },
  'site.previewed': { siteId: 's', width: 'i', blank: 'b' },
  'site.exported': { siteId: 's', files: 'i' },
  // The Media Studio: a production, a version of its file and an agent's proposal, by id and state.
  // No name, brief, wording, file name or path.
  'media.production': { productionId: 's', state: ['created', 'changed', 'submitted', 'approved', 'sent_back', 'reopened', 'removed'] },
  'media.asset': { productionId: 's', assetId: 's', state: ['registered', 'moved', 'attached', 'detached'] },
  'media.proposal': { productionId: 's', state: ['asked', 'ready', 'ended', 'used', 'dropped'] },
  // The Ledger: ids and states. An amount is read from the entry itself, never from the log.
  'ledger.entry': { entryId: 's', kind: ['revenue', 'expense'], state: ['added', 'changed', 'removed'] },
  'ledger.recurring': { recurringId: 's', state: ['added', 'posted', 'ended'] },
  'ledger.price': { provider: 's', model: 's', removed: 'b' },
  // The Communications Tower: ids and states. What was asked and answered is never in the log.
  'mcp.grant': { grantId: 's', state: ['created', 'revoked'] },
  'mcp.call': { grantId: 's', tool: 's', outcome: ['ok', 'refused', 'error'] },
  'mcp.request': { requestId: 's', grantId: 's', tool: 's', state: ['pending', 'approved', 'denied', 'done', 'failed', 'void'] },
  'harness.recovered': { tasks: 'i' },
  'harness.restored': { tasks: 'i', approvals: 'i', checks: 'i', workflows: 'i', plugins: 'i', workers: 'i', agents: 'i' },
  'harness.stop': { stopped: 'b' },
});
const MAX_DATA = 8192;
const { tx } = require('./db');

function check(type, data) {
  const shape = TYPES[type];
  if (!shape) throw Error('Unknown harness event type: ' + type);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error(`Event ${type} needs an object.`);
  for (const key of Object.keys(data)) if (!Object.hasOwn(shape, key)) throw Error(`Event ${type} has an unknown field: ${key}`);
  for (const [key, kind] of Object.entries(shape)) {
    const v = data[key];
    const bad = Array.isArray(kind) ? !kind.includes(v)
      : kind === 's' ? typeof v !== 'string' || !v
      : kind === 's?' ? v !== undefined && v !== null && typeof v !== 'string'
      : kind === 'i' ? !Number.isSafeInteger(v) || v < 0
      : kind === 'i?' ? v !== undefined && (!Number.isSafeInteger(v) || v < 0)
      : kind === 'n?' ? v !== undefined && !Number.isSafeInteger(v)
      : kind === 'b' ? typeof v !== 'boolean'
      : kind === 'o' ? !v || typeof v !== 'object' || Array.isArray(v) : true;
    if (bad) throw Error(`Event ${type} field ${key} is invalid.`);
  }
  const json = JSON.stringify(data);
  if (json.length > MAX_DATA) throw Error(`Event ${type} is too large.`);
  return json;
}

class EventLog {
  constructor(db, { now = Date.now } = {}) {
    this.db = db; this.now = now; this.subs = new Set(); this.pending = null;
    this.insert = db.prepare('INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,?,?,?,?)');
  }
  // Persists first, then notifies. A subscriber that throws never loses the event or stops others.
  append(type, data, { agentId = null, taskId = null } = {}) {
    const json = check(type, data);
    const at = this.now();
    const id = Number(this.insert.run(at, type, agentId, taskId, json).lastInsertRowid);
    const event = { id, at, type, agentId, taskId, data: JSON.parse(json) };
    if (this.pending) this.pending.push(event); else this.notify(event);
    return event;
  }
  notify(event) { for (const fn of this.subs) { try { fn(event); } catch {} } }
  // Runs fn in one transaction; its events reach subscribers only after the commit.
  transaction(fn) {
    if (this.pending) return fn();
    this.pending = [];
    let done;
    try { const out = tx(this.db, fn); done = this.pending; return out; }
    finally { this.pending = null; if (done) done.forEach(e => this.notify(e)); }
  }
  // Inside a transaction: runs fn, and when it throws takes back what it wrote and what it would have told,
  // and nothing else.
  attempt(fn) {
    const told = this.pending.length;
    this.db.exec('SAVEPOINT attempt');
    try { const out = fn(); this.db.exec('RELEASE attempt'); return out; }
    catch (e) { if (this.db.isTransaction) this.db.exec('ROLLBACK TO attempt; RELEASE attempt'); this.pending.length = told; throw e; } // a full disk may have ended the transaction by itself
  }
  on(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  list({ after = 0, limit = 200, taskId = null } = {}) {
    if (!Number.isSafeInteger(after) || after < 0) throw Error('Invalid event cursor.');
    const n = Math.min(Math.max(1, limit | 0), 1000);
    const rows = taskId
      ? this.db.prepare('SELECT * FROM events WHERE id>? AND task_id=? ORDER BY id LIMIT ?').all(after, taskId, n)
      : this.db.prepare('SELECT * FROM events WHERE id>? ORDER BY id LIMIT ?').all(after, n);
    return rows.map(r => ({ id: r.id, at: r.at, type: r.type, agentId: r.agent_id, taskId: r.task_id, data: JSON.parse(r.data) }));
  }
}

module.exports = { EventLog, check, TYPES, AGENT_STATES, TASK_STATES, TERMINAL, ORG_KINDS };
