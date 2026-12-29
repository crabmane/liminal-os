'use strict';
// The personnel file (Enterprise District, phase 2a): a job title, the owner's reviews, experience
// and rank for one agent.
//
// Experience is never stored. It is counted, each time it is asked for, from what the harness
// already recorded: finished tasks, writes the owner approved that then ran and succeeded (the approval is marked used), checks an agent
// ran that passed (each check once for a task), and reviews in which the owner commended the agent. Tokens spent, steps taken
// and time passed count for nothing, and work done by the scripted provider ("scripted (not AI)")
// counts for nothing.
//
// A rank is a name on the file. The owner gives it, and only up to what the experience supports.
// Neither experience nor rank changes what an agent may do: no tool, approval, budget, department,
// model or autonomy level follows from either. Tests hold this in place.
const { randomUUID } = require('node:crypto');
const { untrusted } = require('./db');

const RANKS = Object.freeze([
  ['Intern', 0], ['Junior Associate', 50], ['Associate', 150], ['Specialist', 300], ['Senior Specialist', 500],
  ['Team Lead', 800], ['Department Manager', 1200], ['Director', 1700], ['Executive', 2300], ['Chief Operator', 3000],
].map(([name, needs]) => Object.freeze({ name, needs })));
const POINTS = Object.freeze({ task: 10, subtask: 5, approvedWrite: 5, passedCheck: 5, commendation: 15 });
const LIMITS = Object.freeze({ title: 60, note: 1000, reviews: 200, reviewTasks: 50 });
const RATINGS = Object.freeze({ commended: 1, noted: 0, corrected: -1 });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BAD_LINE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const BAD_TEXT = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const STALE = 'This file changed since you opened it. Reload and try again.';
// A task counts only if the harness recorded, when it was queued, that a model (not a script) would do it.
const REAL = "EXISTS(SELECT 1 FROM events c WHERE c.task_id=t.id AND c.type='task.created' AND json_extract(c.data,'$.scripted')=0)";

const eligibleFor = (xp) => RANKS.reduce((best, r, i) => (xp >= r.needs ? i : best), 0);
function titleOf(x) {
  if (x === undefined || x === null || x === '') return null;
  if (typeof x !== 'string' || !x.trim() || x.trim().length > LIMITS.title || BAD_LINE.test(x.trim())) throw Error(`A job title is up to ${LIMITS.title} characters on one line.`);
  return x.trim();
}
function noteOf(x) {
  if (x === undefined || x === null || x === '') return '';
  if (typeof x !== 'string' || x.length > LIMITS.note || BAD_TEXT.test(x)) throw Error(`A review note can be up to ${LIMITS.note} characters of plain text.`);
  return x.trim();
}
function stale(have, expected) {
  if (!Number.isSafeInteger(expected) || expected !== have) throw Error(STALE);
}

class Personnel {
  constructor(harness) { this.h = harness; }

  ladder() { return { ranks: RANKS.map((r, index) => ({ index, ...r })), points: { ...POINTS }, ratings: Object.keys(RATINGS), limits: { ...LIMITS } }; }

  // Counted from the record every time; nothing here is a stored total.
  experience(id) {
    const h = this.h, n = (sql, ...args) => h.get(sql, ...args).n;
    const count = {
      tasks: n(`SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id=? AND t.status='done' AND t.depth=0 AND ${REAL}`, id),
      subtasks: n(`SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id=? AND t.status='done' AND t.depth>0 AND ${REAL}`, id),
      approvedWrites: n(`SELECT COUNT(*) AS n FROM events s JOIN tasks t ON t.id=s.task_id
        WHERE s.type='step.tool' AND s.agent_id=? AND json_extract(s.data,'$.outcome')='ok' AND json_extract(s.data,'$.risk')='write' AND ${REAL}
          AND EXISTS(SELECT 1 FROM approvals a WHERE a.call_id=json_extract(s.data,'$.callId') AND a.status='used')`, id),
      // One check counts once for a task, however many times the task ran it.
      passedChecks: n(`SELECT COUNT(DISTINCT s.task_id || ':' || json_extract(s.data,'$.check')) AS n FROM events s JOIN tasks t ON t.id=s.task_id
        WHERE s.type='check.run' AND s.agent_id=? AND json_extract(s.data,'$.status')='passed' AND json_extract(s.data,'$.by')='agent' AND ${REAL}`, id),
      commendations: n('SELECT COUNT(*) AS n FROM agent_reviews WHERE agent_id=? AND rating=1', id),
    };
    const parts = { tasks: count.tasks * POINTS.task, subtasks: count.subtasks * POINTS.subtask, approvedWrites: count.approvedWrites * POINTS.approvedWrite,
      passedChecks: count.passedChecks * POINTS.passedCheck, commendations: count.commendations * POINTS.commendation };
    const scriptedTasks = n(`SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id=? AND t.status='done' AND NOT ${REAL}`, id);
    return { total: Object.values(parts).reduce((a, b) => a + b, 0), parts, count, scriptedTasks };
  }

  reviews(id) {
    return this.h.all(`SELECT r.*, t.title AS task_title, t.status AS task_status
      FROM agent_reviews r LEFT JOIN tasks t ON t.id=r.task_id AND t.agent_id=r.agent_id
      WHERE r.agent_id=? ORDER BY r.created_at DESC, r.id`, id)
      .map((r) => ({ id: r.id, rating: Object.keys(RATINGS).find((k) => RATINGS[k] === r.rating), note: r.note, taskId: r.task_id, at: r.created_at,
        task: r.task_title == null ? null : { title: r.task_title, status: r.task_status } }));
  }

  // The review chooser needs only this agent's recent finished work, not task goals,
  // results, project contents or messages. Existing reviews resolve older titles separately.
  reviewTasks(id) {
    return this.h.all(`SELECT id, title, status, finished_at FROM tasks
      WHERE agent_id=? AND status IN ('done','failed','cancelled')
      ORDER BY finished_at DESC, id DESC LIMIT ?`, id, LIMITS.reviewTasks)
      .map((t) => ({ id: t.id, title: t.title, status: t.status, finishedAt: t.finished_at }));
  }

  // One agent's file. A former employee's file stays readable; it is the record of their work.
  file(id) {
    const h = this.h, a = h.agent(id), r = h.get('SELECT title, rank, file_revision FROM agents WHERE id=?', id);
    const xp = this.experience(id), eligible = eligibleFor(xp.total), next = RANKS[eligible + 1] ?? null;
    return { agentId: a.id, name: a.name, profession: a.profession, onStaff: a.firedAt == null, scripted: a.scripted, title: r.title ?? '',
      rank: { index: r.rank, name: RANKS[r.rank].name }, eligible: { index: eligible, name: RANKS[eligible].name },
      next: next ? { name: next.name, needs: next.needs, short: next.needs - xp.total } : null, xp, reviews: this.reviews(id), reviewTasks: this.reviewTasks(id),
      autonomy: (({ level, name, allows, suspended }) => ({ level, name, allows, suspended }))(h.autonomy.of(id)), revision: r.file_revision };
  }
  files() { return Object.fromEntries(this.h.all('SELECT id FROM agents ORDER BY created_at').map(({ id }) => [id, this.file(id)])); }

  setTitle(id, title, expected) {
    const h = this.h, clean = titleOf(title);
    h.events.transaction(() => {
      const a = h.activeAgent(id), r = h.get('SELECT title, file_revision FROM agents WHERE id=?', id);
      stale(r.file_revision, expected);
      if ((r.title ?? null) === clean) return;
      h.run('UPDATE agents SET title=?, file_revision=file_revision+1, updated_at=? WHERE id=?', clean, h.now(), id);
      h.events.append('hr.title', { name: a.name, title: clean }, { agentId: id });
    });
    h.changed();
    return this.file(id);
  }

  // The owner's word on an agent's work, optionally about one of that agent's tasks.
  review(id, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((k) => !['rating', 'note', 'taskId'].includes(k))) throw Error('A review has a rating, a note and, if you like, a task.');
    if (!Object.hasOwn(RATINGS, input.rating)) throw Error(`A review is one of: ${Object.keys(RATINGS).join(', ')}.`);
    const h = this.h, note = noteOf(input.note), reviewId = randomUUID();
    h.events.transaction(() => {
      const a = h.activeAgent(id);
      const taskId = input.taskId === undefined || input.taskId === null ? null : input.taskId;
      if (taskId !== null && (typeof taskId !== 'string' || !h.get('SELECT 1 FROM tasks WHERE id=? AND agent_id=?', taskId, id))) throw Error('That task is not one of this agent\'s.');
      if (h.get('SELECT COUNT(*) AS n FROM agent_reviews WHERE agent_id=?', id).n >= LIMITS.reviews) throw Error(`A file keeps up to ${LIMITS.reviews} reviews.`);
      h.run('INSERT INTO agent_reviews(id,agent_id,task_id,rating,note,created_at) VALUES(?,?,?,?,?,?)', reviewId, id, taskId, RATINGS[input.rating], note, h.now());
      h.run('UPDATE agents SET file_revision=file_revision+1 WHERE id=?', id);
      h.events.append('hr.reviewed', { name: a.name, reviewId, rating: input.rating }, { agentId: id, taskId });
    });
    h.changed();
    return this.file(id);
  }

  // Up only as far as the counted experience supports; down at any time. Changes the name on the file and nothing else.
  setRank(id, to, expected) {
    if (!Number.isSafeInteger(to) || to < 0 || to >= RANKS.length) throw Error('Choose a rank from the ladder.');
    const h = this.h;
    h.events.transaction(() => {
      const a = h.activeAgent(id), r = h.get('SELECT rank, file_revision FROM agents WHERE id=?', id);
      stale(r.file_revision, expected);
      if (to === r.rank) return;
      const xp = this.experience(id).total;
      if (to > r.rank && xp < RANKS[to].needs) throw Error(`${a.name} has ${xp} experience from verified work; ${RANKS[to].name} needs ${RANKS[to].needs}.`);
      h.run('UPDATE agents SET rank=?, file_revision=file_revision+1, updated_at=? WHERE id=?', to, h.now(), id);
      h.events.append('hr.rank', { name: a.name, from: r.rank, to, xp }, { agentId: id });
    });
    h.changed();
    return this.file(id);
  }
}

// For a restored backup (src/core/backup.js): keep only what this file would have written.
function restorePersonnel(db) {
  const stamp = (x) => Number.isSafeInteger(x) && x >= 0;
  let reviews = 0;
  for (const a of untrusted(db, 'SELECT rowid AS rid, title, rank, file_revision FROM agents')) {
    let title = a.title;
    try { if (title !== null && titleOf(title) !== title) title = null; } catch { title = null; }
    const rank = Number.isSafeInteger(a.rank) && a.rank >= 0 && a.rank < RANKS.length ? a.rank : 0;
    const revision = Number.isSafeInteger(a.file_revision) && a.file_revision >= 0 ? a.file_revision : 0;
    if (title !== a.title || rank !== a.rank || revision !== a.file_revision) db.prepare('UPDATE agents SET title=?, rank=?, file_revision=? WHERE rowid=?').run(title, rank, revision, a.rid);
  }
  const kept = new Map();
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM agent_reviews ORDER BY created_at, id')) {
    let ok = false;
    try {
      ok = !r.bad && typeof r.id === 'string' && UUID.test(r.id) && typeof r.agent_id === 'string' && !!db.prepare('SELECT 1 FROM agents WHERE id=?').get(r.agent_id)
        && [-1, 0, 1].includes(r.rating) && typeof r.note === 'string' && noteOf(r.note) === r.note && stamp(r.created_at)
        && (kept.get(r.agent_id) ?? 0) < LIMITS.reviews;
    } catch { ok = false; }
    if (!ok) { db.prepare('DELETE FROM agent_reviews WHERE rowid=?').run(r.rid); continue; }
    if (r.task_id !== null && !(typeof r.task_id === 'string' && db.prepare('SELECT 1 FROM tasks WHERE id=? AND agent_id=?').get(r.task_id, r.agent_id))) db.prepare('UPDATE agent_reviews SET task_id=NULL WHERE rowid=?').run(r.rid);
    kept.set(r.agent_id, (kept.get(r.agent_id) ?? 0) + 1);
    reviews++;
  }
  return { reviews };
}

module.exports = { Personnel, restorePersonnel, RANKS, POINTS, LIMITS, RATINGS, STALE };
