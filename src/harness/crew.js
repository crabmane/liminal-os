'use strict';
// Crew pairings. Both halves are about real work; neither is a simulation.
//  - reviews(): which pairs of agents have a completed review between them, read from the task
//    and workflow records. A review counts when a finished task that is a review (a workflow
//    station or a hand-off whose title says so) followed another agent's finished task.
//  - pairings(): the pairs the founder saved as a suggested assignment for future reviews.
//    A suggestion only: it assigns nothing, starts nothing, delays nothing and grants nothing.
// Friendships, scenes and decorations are fiction and live in the colony save, not here.
const KEY = 'crew.pairings';
const MAX_PAIRINGS = 40;
const RUNS = 200;
const REVIEW = /\breview/i;
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

class Crew {
  constructor(harness) { this.h = harness; }

  // One entry per pair of agents, the newest completed review first.
  reviews() {
    const h = this.h, found = new Map(), names = new Map(h.all('SELECT id, name FROM agents').map(a => [a.id, a.name]));
    const task = (id) => (id ? h.get("SELECT id, agent_id, title, finished_at FROM tasks WHERE id=? AND status='done'", id) : null);
    const add = (work, review, via) => {
      if (!work || !review || work.agent_id === review.agent_id || !names.has(work.agent_id) || !names.has(review.agent_id)) return;
      const key = pairKey(work.agent_id, review.agent_id), seen = found.get(key);
      const entry = { key, a: key.split('|')[0], b: key.split('|')[1], count: (seen?.count ?? 0) + 1, via,
        author: { id: work.agent_id, name: names.get(work.agent_id) }, reviewer: { id: review.agent_id, name: names.get(review.agent_id) },
        work: { taskId: work.id, title: work.title }, review: { taskId: review.id, title: review.title, finishedAt: review.finished_at } };
      if (!seen || review.finished_at >= seen.review.finishedAt) found.set(key, entry); else seen.count += 1;
    };
    // The task whose finish set an event run going is recorded as that run's context.
    const triggers = new Map(h.all("SELECT task_id, json_extract(data,'$.runId') AS run FROM events WHERE type='workflow.run' AND task_id IS NOT NULL").map(r => [r.run, r.task_id]));
    for (const run of h.all('SELECT id, definition, trigger FROM workflow_runs ORDER BY started_at DESC LIMIT ?', RUNS)) {
      const def = JSON.parse(run.definition), by = new Map(def.steps.map(s => [s.id, s]));
      const rows = new Map(h.all('SELECT step_id, status, task_id FROM workflow_steps WHERE run_id=?', run.id).map(r => [r.step_id, r]));
      const done = (id) => { const x = rows.get(id); return x && x.status === 'done' ? task(x.task_id) : null; };
      for (const s of def.steps) {
        if (s.kind !== 'agent' || !(REVIEW.test(s.id) || REVIEW.test(s.title ?? ''))) continue;
        const review = done(s.id);
        if (!review) continue;
        // The work under review: the nearest agent stations this one waited for.
        const works = [], seen = new Set();
        const walk = (ids) => { for (const id of ids) { if (seen.has(id)) continue; seen.add(id); const z = by.get(id); if (!z) continue; if (z.kind === 'agent') { const t = done(id); if (t) works.push(t); } else walk(z.after ?? []); } };
        walk(s.after ?? []);
        if (!works.length && run.trigger === 'event') works.push(task(triggers.get(run.id)));
        for (const work of works) add(work, review, `workflow “${def.name}”`);
      }
    }
    for (const r of h.all(`SELECT c.id AS review, p.id AS work, c.title FROM tasks c JOIN tasks p ON p.id=c.parent_id
        WHERE c.status='done' AND p.status='done' AND c.agent_id<>p.agent_id ORDER BY c.finished_at DESC LIMIT ?`, RUNS)) {
      if (REVIEW.test(r.title)) add(task(r.work), task(r.review), 'a hand-off');
    }
    return [...found.values()].sort((x, y) => y.review.finishedAt - x.review.finishedAt);
  }

  stored() {
    const r = this.h.get('SELECT value FROM settings WHERE key=?', KEY);
    if (!r) return [];
    try { const list = JSON.parse(r.value); return Array.isArray(list) ? list.filter(p => p && typeof p.a === 'string' && typeof p.b === 'string') : []; }
    catch { return []; }
  }
  keep(list) {
    if (list.length) this.h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', KEY, JSON.stringify(list));
    else this.h.run('DELETE FROM settings WHERE key=?', KEY);
  }
  // Saved pairings whose two agents still exist, with the names to show.
  pairings() {
    const names = new Map(this.h.all('SELECT id, name FROM agents WHERE fired_at IS NULL').map(a => [a.id, a.name]));
    return this.stored().filter(p => names.has(p.a) && names.has(p.b)).map(p => ({ ...p, key: pairKey(p.a, p.b),
      names: [names.get(p.a), names.get(p.b)], authorName: names.get(p.author) ?? null, reviewerName: names.get(p.reviewer) ?? null }));
  }
  // Who a saved pairing suggests for an agent's next review, either way round.
  partners(agentId) {
    return this.pairings().filter(p => p.a === agentId || p.b === agentId).map(p => ({ id: p.a === agentId ? p.b : p.a, name: p.names[p.a === agentId ? 1 : 0] }));
  }
  pair(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['a', 'b'].includes(k))
      || typeof input.a !== 'string' || typeof input.b !== 'string') throw Error('Name the two agents of the pairing.');
    if (input.a === input.b) throw Error('A pairing needs two different agents.');
    const a = this.h.activeAgent(input.a), b = this.h.activeAgent(input.b);
    return { key: pairKey(a.id, b.id), names: a.id < b.id ? [a.name, b.name] : [b.name, a.name] };
  }
  savePairing(input) {
    const { key, names } = this.pair(input), list = this.stored();
    const found = this.reviews().find(r => r.key === key);
    if (!found) throw Error('Save a pairing after one of the two has completed a review of the other’s finished work.');
    if (!list.some(p => pairKey(p.a, p.b) === key)) {
      if (list.length >= MAX_PAIRINGS) throw Error(`Up to ${MAX_PAIRINGS} pairings are kept. Remove one first.`);
      this.h.events.transaction(() => {
        this.keep([...list, { a: found.a, b: found.b, savedAt: this.h.now(), author: found.author.id, reviewer: found.reviewer.id, taskId: found.review.taskId, title: found.review.title }]);
        this.h.events.append('crew.pairing', { a: names[0], b: names[1], status: 'saved' });
      });
      this.h.changed();
    }
    return this.pairings().find(p => p.key === key);
  }
  removePairing(input) {
    const { key, names } = this.pair(input), list = this.stored();
    if (!list.some(p => pairKey(p.a, p.b) === key)) throw Error('That pairing is not saved.');
    this.h.events.transaction(() => {
      this.keep(list.filter(p => pairKey(p.a, p.b) !== key));
      this.h.events.append('crew.pairing', { a: names[0], b: names[1], status: 'removed' });
    });
    this.h.changed();
    return true;
  }
}

module.exports = { Crew, pairKey };
