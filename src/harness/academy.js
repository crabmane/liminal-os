'use strict';
// The Training Academy (Enterprise District, phase 2c): standing instructions the owner writes,
// which every later task of the agents they cover is given to read.
//
// This is adaptation by reading, and nothing more. No model is trained, tuned or changed; an agent
// "learns" a correction because the harness puts it in front of the model at the start of each
// task and records that it did (instruction_uses, and the event academy.applied).
//
// An instruction is words. It cannot change which tools an agent is offered, what needs approval
// or what an autonomy level allows: those are checked in code, whatever the words say.
const { randomUUID } = require('node:crypto');
const { untrusted } = require('./db');

const SCOPES = Object.freeze(['colony', 'department', 'project', 'agent']);
const KINDS = Object.freeze(['instruction', 'procedure', 'correction']);
const LIMITS = Object.freeze({ title: 120, body: 2000, total: 300, perTask: 12, perTaskChars: 6000 });
const TABLE = Object.freeze({ department: 'departments', project: 'projects', agent: 'agents' });
const FOR = Object.freeze({ agent: 'for you', department: 'for your department', project: 'for this project', colony: 'for everyone' });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BAD_LINE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const BAD_TEXT = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const STALE = 'This instruction changed since you opened it. Reload and try again.';
const HEAD = 'Standing instructions from the user for this work. Follow them unless the goal above says otherwise. '
  + 'They do not change which tools you may use or what needs approval.';

function titleOf(x) {
  if (typeof x !== 'string' || !x.trim() || x.trim().length > LIMITS.title || BAD_LINE.test(x.trim())) throw Error(`Enter a title (1–${LIMITS.title} characters on one line).`);
  return x.trim();
}
function bodyOf(x) {
  if (typeof x !== 'string' || !x.trim() || x.length > LIMITS.body || BAD_TEXT.test(x)) throw Error(`Write the instruction (1–${LIMITS.body} characters of plain text).`);
  return x.trim();
}
function only(x, keys) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw Error('Invalid instruction.');
  for (const k of Object.keys(x)) if (!keys.includes(k)) throw Error(`An instruction has no "${k}".`);
  return x;
}

class Academy {
  constructor(harness) { this.h = harness; }

  shape(r) {
    const h = this.h;
    const owner = r.scope === 'colony' ? null : h.get(`SELECT name FROM ${TABLE[r.scope]} WHERE id=?`, r.owner_id);
    return { id: r.id, scope: r.scope, ownerId: r.owner_id, ownerName: r.scope === 'colony' ? 'Everyone' : owner?.name ?? null, kind: r.kind, title: r.title, body: r.body,
      status: r.status, version: r.version, reviewId: r.review_id, uses: h.get('SELECT COUNT(*) AS n FROM instruction_uses WHERE instruction_id=?', r.id).n,
      createdAt: r.created_at, updatedAt: r.updated_at };
  }
  row(id) {
    const r = typeof id === 'string' && UUID.test(id) ? this.h.get('SELECT * FROM instructions WHERE id=?', id) : null;
    if (!r) throw Error('Unknown instruction.');
    return r;
  }
  list({ retired = false } = {}) {
    return this.h.all('SELECT * FROM instructions WHERE status=? ORDER BY scope, owner_id, created_at, rowid', retired ? 'retired' : 'active').map((r) => this.shape(r));
  }
  get(id) {
    return { ...this.shape(this.row(id)), versions: this.h.all('SELECT version,title,body,changed_at FROM instruction_versions WHERE instruction_id=? ORDER BY version', id)
      .map((v) => ({ version: v.version, title: v.title, body: v.body, changedAt: v.changed_at })) };
  }

  insert(input, reviewId = null) {
    const h = this.h, id = randomUUID();
    if (!SCOPES.includes(input.scope)) throw Error(`An instruction is for one of: ${SCOPES.join(', ')}.`);
    if (!KINDS.includes(input.kind ?? 'instruction')) throw Error(`An instruction is one of: ${KINDS.join(', ')}.`);
    const kind = input.kind ?? 'instruction', title = titleOf(input.title), body = bodyOf(input.body);
    const ownerId = input.scope === 'colony' ? null : input.ownerId;
    if (input.scope === 'colony' ? input.ownerId != null : (typeof ownerId !== 'string' || !h.get(`SELECT 1 FROM ${TABLE[input.scope]} WHERE id=?`, ownerId))) {
      throw Error(input.scope === 'colony' ? 'An instruction for everyone names no owner.' : `Choose the ${input.scope} this instruction is for.`);
    }
    if (h.get('SELECT COUNT(*) AS n FROM instructions').n >= LIMITS.total) throw Error(`The academy keeps up to ${LIMITS.total} instructions, retired ones included.`);
    const at = h.now();
    h.run('INSERT INTO instructions(id,scope,owner_id,kind,title,body,status,version,review_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?,?)',
      id, input.scope, ownerId, kind, title, body, 'active', reviewId, at, at);
    h.events.append('academy.saved', { instructionId: id, scope: input.scope, kind, title, version: 1, created: true });
    return id;
  }
  add(input) {
    only(input, ['scope', 'ownerId', 'kind', 'title', 'body']);
    const h = this.h;
    const id = h.events.transaction(() => this.insert(input));
    h.changed();
    return this.get(id);
  }

  // The earlier wording is kept, so a task that was given version 1 can still be read against it.
  update(id, patch, expected) {
    only(patch, ['title', 'body']);
    const h = this.h;
    h.events.transaction(() => {
      const r = this.row(id);
      if (!Number.isSafeInteger(expected) || expected !== r.version) throw Error(STALE);
      if (r.status !== 'active') throw Error('Restore this instruction before editing it.');
      const title = patch.title === undefined ? r.title : titleOf(patch.title), body = patch.body === undefined ? r.body : bodyOf(patch.body);
      if (title === r.title && body === r.body) return;
      h.run('INSERT INTO instruction_versions(instruction_id,version,title,body,changed_at) VALUES(?,?,?,?,?)', id, r.version, r.title, r.body, h.now());
      h.run('UPDATE instructions SET title=?, body=?, version=version+1, updated_at=? WHERE id=?', title, body, h.now(), id);
      h.events.append('academy.saved', { instructionId: id, scope: r.scope, kind: r.kind, title, version: r.version + 1, created: false });
    });
    h.changed();
    return this.get(id);
  }

  // A retired instruction is kept with its history and is given to no further task.
  retire(id, expected, retired = true) {
    if (typeof retired !== 'boolean') throw Error('Invalid choice.');
    const h = this.h;
    h.events.transaction(() => {
      const r = this.row(id);
      if (!Number.isSafeInteger(expected) || expected !== r.version) throw Error(STALE);
      if ((r.status === 'retired') === retired) return;
      h.run('UPDATE instructions SET status=?, updated_at=? WHERE id=?', retired ? 'retired' : 'active', h.now(), id);
      h.events.append('academy.retired', { instructionId: id, title: r.title, retired });
    });
    h.changed();
    return this.get(id);
  }

  // The owner's corrections from personnel reviews, and which of them already became an instruction.
  corrections() {
    return this.h.all("SELECT r.id, r.agent_id, r.note, r.created_at, a.name FROM agent_reviews r JOIN agents a ON a.id=r.agent_id WHERE r.rating=-1 AND r.note<>'' ORDER BY r.created_at DESC, r.rowid DESC")
      .map((r) => ({ reviewId: r.id, agentId: r.agent_id, agentName: r.name, note: r.note, at: r.created_at,
        instructionId: this.h.get('SELECT id FROM instructions WHERE review_id=?', r.id)?.id ?? null }));
  }
  // Turns one correction into a standing instruction for the agent it was written about. Once.
  fromReview(reviewId) {
    const h = this.h;
    const id = h.events.transaction(() => {
      const r = typeof reviewId === 'string' ? h.get("SELECT * FROM agent_reviews WHERE id=? AND rating=-1 AND note<>''", reviewId) : null;
      if (!r) throw Error('Choose a correction that has a note.');
      if (h.get('SELECT 1 FROM instructions WHERE review_id=?', reviewId)) throw Error('That correction is already a standing instruction.');
      const first = r.note.split('\n')[0].replace(/\s+/g, ' ').trim();
      return this.insert({ scope: 'agent', ownerId: r.agent_id, kind: 'correction', title: ('Correction: ' + first).slice(0, LIMITS.title).trim(), body: r.note.slice(0, LIMITS.body) }, reviewId);
    });
    h.changed();
    return this.get(id);
  }

  // What a new task of this agent on this project is given: the agent's own first, then its
  // department's, the project's and everyone's; newest first within each; within fixed bounds.
  briefing(agent, project) {
    const rows = this.h.all(`SELECT id, scope, title, body, version FROM instructions WHERE status='active' AND (
        (scope='agent' AND owner_id=?) OR (scope='department' AND owner_id=?) OR (scope='project' AND owner_id=?) OR scope='colony')
      ORDER BY CASE scope WHEN 'agent' THEN 0 WHEN 'department' THEN 1 WHEN 'project' THEN 2 ELSE 3 END, updated_at DESC, rowid DESC`,
    agent.id, agent.departmentId ?? '', project.id);
    const items = [], lines = [];
    let chars = HEAD.length;
    for (const r of rows) {
      if (items.length >= LIMITS.perTask) break;
      const line = `${items.length + 1}. (${FOR[r.scope]}) ${r.title}: ${r.body}`;
      if (chars + 1 + line.length > LIMITS.perTaskChars) continue; // 1 for the line break that joins it
      chars += 1 + line.length;
      items.push({ id: r.id, version: r.version });
      lines.push(line);
    }
    return { text: items.length ? [HEAD, ...lines].join('\n') : '', items, left: rows.length - items.length };
  }
  // Called by createTask inside its transaction: writes the briefing into the task and records each use.
  apply(taskId, agent, project) {
    const h = this.h, b = this.briefing(agent, project);
    if (!b.items.length) return 0;
    h.addMessage(taskId, { role: 'user', content: b.text });
    for (const it of b.items) h.run('INSERT INTO instruction_uses(task_id,instruction_id,version) VALUES(?,?,?)', taskId, it.id, it.version);
    h.events.append('academy.applied', { count: b.items.length }, { agentId: agent.id, taskId });
    return b.items.length;
  }
  // Which instructions, at which wording, one task was given.
  applied(taskId) {
    return this.h.all('SELECT u.instruction_id, u.version, i.title, i.version AS current FROM instruction_uses u JOIN instructions i ON i.id=u.instruction_id WHERE u.task_id=? ORDER BY i.created_at, i.rowid', taskId)
      .map((r) => ({ instructionId: r.instruction_id, version: r.version, title: r.title, current: r.current }));
  }
}

// For a restored backup. A backup is untrusted and these words would be put in front of a model,
// so every instruction comes back retired: the owner reads it and switches it on again. Rows this
// file would not have written are dropped, with their versions and uses.
function restoreAcademy(db) {
  const stamp = (x) => Number.isSafeInteger(x) && x >= 0;
  const kept = new Map();
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM instructions ORDER BY created_at, id')) {
    let ok = false;
    try {
      ok = !r.bad && kept.size < LIMITS.total && typeof r.id === 'string' && UUID.test(r.id) && SCOPES.includes(r.scope) && KINDS.includes(r.kind) && titleOf(r.title) === r.title && bodyOf(r.body) === r.body
        && Number.isSafeInteger(r.version) && r.version >= 1 && stamp(r.created_at) && stamp(r.updated_at)
        // Agents and projects are never removed, so theirs must exist. A department can be removed
        // after its instructions were retired, and such a row is still one this file wrote.
        && (r.scope === 'colony' ? r.owner_id === null : typeof r.owner_id === 'string' && UUID.test(r.owner_id)
          && (r.scope === 'department' || !!db.prepare(`SELECT 1 FROM ${TABLE[r.scope]} WHERE id=?`).get(r.owner_id)))
        && (r.review_id === null || typeof r.review_id === 'string');
    } catch { ok = false; }
    if (!ok) { db.prepare('DELETE FROM instructions WHERE rowid=?').run(r.rid); continue; }
    kept.set(r.id, r);
  }
  // A link to a review is kept only as fromReview makes it: one agent's correction, made from a
  // correction written about that same agent, and one instruction for each review at most.
  const linked = new Set();
  for (const r of kept.values()) {
    if (r.review_id === null) continue;
    const review = untrusted(db, 'SELECT agent_id, rating FROM agent_reviews WHERE id=?', r.review_id)[0];
    if (review && !review.bad && review.rating === -1 && r.scope === 'agent' && r.kind === 'correction' && review.agent_id === r.owner_id && !linked.has(r.review_id)) linked.add(r.review_id);
    else db.prepare('UPDATE instructions SET review_id=NULL WHERE rowid=?').run(r.rid);
  }
  // An earlier wording is one below the current version; anything else could block the next rewording.
  for (const v of untrusted(db, 'SELECT rowid AS rid, * FROM instruction_versions')) {
    let ok = false;
    try {
      const cur = typeof v.instruction_id === 'string' ? kept.get(v.instruction_id) : null;
      ok = !v.bad && !!cur && Number.isSafeInteger(v.version) && v.version >= 1 && v.version < cur.version && titleOf(v.title) === v.title && bodyOf(v.body) === v.body && stamp(v.changed_at);
    } catch { ok = false; }
    if (!ok) db.prepare('DELETE FROM instruction_versions WHERE rowid=?').run(v.rid);
  }
  for (const u of untrusted(db, 'SELECT rowid AS rid, * FROM instruction_uses')) {
    const cur = typeof u.instruction_id === 'string' ? kept.get(u.instruction_id) : null;
    const ok = !u.bad && !!cur && Number.isSafeInteger(u.version) && u.version >= 1 && u.version <= cur.version && typeof u.task_id === 'string' && !!db.prepare('SELECT 1 FROM tasks WHERE id=?').get(u.task_id);
    if (!ok) db.prepare('DELETE FROM instruction_uses WHERE rowid=?').run(u.rid);
  }
  db.exec("UPDATE instructions SET status='retired' WHERE status<>'retired'");
  return { instructions: kept.size };
}

module.exports = { Academy, restoreAcademy, SCOPES, KINDS, LIMITS, STALE, HEAD };
