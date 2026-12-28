'use strict';
// The Treasury (Enterprise District, phase 2d): what the recorded work used, and the owner's
// spending limits that pause it.
//
// Everything here is counted from step.model events: tokens a provider reported, or that the
// harness estimated and marked as estimated. No amount of money is shown, because nothing in the
// app knows a price yet; a limit is therefore set in tokens.
//
// A limit is checked before each model call. When the tokens already recorded in the limit's
// period have reached it, the task goes back to the queue and waits; nothing is cancelled and
// nothing is lost. One call can still carry the total past the limit by the size of its own
// reply, so this is a pause at a threshold, not a guarantee about a bill. Work by the scripted
// provider uses no tokens and is never paused. Only the owner sets or removes a limit.
const { randomUUID } = require('node:crypto');
const { untrusted } = require('./db');

const SCOPES = Object.freeze(['agent', 'department', 'organization']);
const PERIODS = Object.freeze(['day', 'month', 'total']);
const TABLE = Object.freeze({ agent: 'agents', department: 'departments' });
const MAX_LIMITS = 100;
const MAX_TOKENS = 1e12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STALE = 'This limit changed since you opened it. Reload and try again.';
// A recorded call counts only if it is one the harness could have written: valid JSON with whole,
// non-negative token counts no single call could exceed. Anything else (a hand-edited or restored
// row) is left out of the total and reported as `incomplete`, so it can neither hide use from a
// limit nor make the count fail. The nested CASE keeps the JSON functions off invalid text.
const MAX_STEP = 1e9;
const GOOD = `CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'$.tokensIn')='integer' AND json_type(data,'$.tokensOut')='integer'
  AND json_extract(data,'$.tokensIn') BETWEEN 0 AND ${MAX_STEP} AND json_extract(data,'$.tokensOut') BETWEEN 0 AND ${MAX_STEP} THEN 1 ELSE 0 END ELSE 0 END`;
const SUM = `COALESCE(SUM(CASE WHEN ${GOOD}=1 THEN json_extract(data,'$.tokensIn')+json_extract(data,'$.tokensOut') ELSE 0 END),0) AS tokens,
  COALESCE(SUM(${GOOD}),0) AS steps, COALESCE(SUM(1-${GOOD}),0) AS excluded,
  COALESCE(MAX(CASE WHEN ${GOOD}=1 AND json_extract(data,'$.estimated') IN (1, json('true')) THEN 1 ELSE 0 END),0) AS estimated`;
const DEPT = "CASE WHEN json_valid(data) THEN json_extract(data,'$.departmentId') END";

// Days and months are counted in UTC, so the same record gives the same answer on any machine.
function since(period, now) {
  if (period === 'total') return 0;
  const d = new Date(now);
  return period === 'day' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

class Treasury {
  constructor(harness) { this.h = harness; }

  // Tokens recorded for one agent, one department (as it was when each call was sent) or the whole organization.
  usage(scope, ownerId, period) {
    const h = this.h, from = since(period, h.now());
    const r = scope === 'agent' ? h.get(`SELECT ${SUM} FROM events WHERE agent_id=? AND type='step.model' AND at>=?`, ownerId, from)
      : scope === 'department' ? h.get(`SELECT ${SUM} FROM events WHERE type='step.model' AND at>=? AND ${DEPT}=?`, from, ownerId)
        : h.get(`SELECT ${SUM} FROM events WHERE type='step.model' AND at>=?`, from);
    return { tokens: r.tokens, steps: r.steps, estimated: !!r.estimated, incomplete: r.excluded > 0 };
  }

  shape(r) {
    const h = this.h, used = this.usage(r.scope, r.owner_id, r.period);
    const owner = r.scope === 'organization' ? null : h.get(`SELECT name FROM ${TABLE[r.scope]} WHERE id=?`, r.owner_id);
    return { id: r.id, scope: r.scope, ownerId: r.owner_id, ownerName: r.scope === 'organization' ? 'The organization' : owner?.name ?? null, period: r.period, tokens: r.tokens,
      used: used.tokens, estimated: used.estimated, left: Math.max(0, r.tokens - used.tokens), reached: used.tokens >= r.tokens, pausedAt: r.paused_at, revision: r.revision };
  }
  limits() { return this.h.all('SELECT * FROM spend_limits ORDER BY scope, owner_id, period').map((r) => this.shape(r)); }
  row(id) {
    const r = typeof id === 'string' && UUID.test(id) ? this.h.get('SELECT * FROM spend_limits WHERE id=?', id) : null;
    if (!r) throw Error('Unknown limit.');
    return r;
  }

  // One limit for each (who, period). Setting it again changes the number; `expected` is the revision last read.
  setLimit(input, expected) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((k) => !['scope', 'ownerId', 'period', 'tokens'].includes(k))) throw Error('A limit names who it is for, a period and a number of tokens.');
    if (!SCOPES.includes(input.scope)) throw Error(`A limit is for one of: ${SCOPES.join(', ')}.`);
    if (!PERIODS.includes(input.period)) throw Error(`A limit covers one of: ${PERIODS.join(', ')}.`);
    if (!Number.isSafeInteger(input.tokens) || input.tokens < 0 || input.tokens > MAX_TOKENS) throw Error('Give the limit as a whole number of tokens, 0 or more.');
    const h = this.h, ownerId = input.scope === 'organization' ? null : input.ownerId;
    let id;
    h.events.transaction(() => {
      if (input.scope === 'organization' ? input.ownerId != null : (typeof ownerId !== 'string' || !h.get(`SELECT 1 FROM ${TABLE[input.scope]} WHERE id=?`, ownerId))) {
        throw Error(input.scope === 'organization' ? 'A limit for the organization names no owner.' : `Choose the ${input.scope} this limit is for.`);
      }
      const cur = h.get('SELECT * FROM spend_limits WHERE scope=? AND owner_id IS ? AND period=?', input.scope, ownerId, input.period);
      const at = h.now();
      if (cur) {
        if (!Number.isSafeInteger(expected) || expected !== cur.revision) throw Error(STALE);
        id = cur.id;
        if (cur.tokens === input.tokens) return;
        h.run('UPDATE spend_limits SET tokens=?, revision=revision+1, updated_at=? WHERE id=?', input.tokens, at, id);
      } else {
        if (h.get('SELECT COUNT(*) AS n FROM spend_limits').n >= MAX_LIMITS) throw Error(`The treasury keeps up to ${MAX_LIMITS} limits.`);
        id = randomUUID();
        h.run('INSERT INTO spend_limits(id,scope,owner_id,period,tokens,revision,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)', id, input.scope, ownerId, input.period, input.tokens, at, at);
      }
      h.events.append('treasury.limit', { limitId: id, scope: input.scope, period: input.period, tokens: input.tokens, removed: false });
    });
    h.changed();
    return this.shape(this.row(id));
  }
  removeLimit(id, expected) {
    const h = this.h;
    h.events.transaction(() => {
      const r = this.row(id);
      if (!Number.isSafeInteger(expected) || expected !== r.revision) throw Error(STALE);
      h.run('DELETE FROM spend_limits WHERE id=?', id);
      h.events.append('treasury.limit', { limitId: id, scope: r.scope, period: r.period, tokens: r.tokens, removed: true });
    });
    h.changed();
    return this.limits();
  }

  // Asked by the runner before it starts a task and before each model call. Returns null to go on,
  // or what stopped it. Says so once when a limit starts to hold work back, and once when it lets go.
  gate(agentId) {
    // If the record cannot be read at all, a model's work waits rather than run uncounted.
    try { return this.check(agentId); }
    catch (e) { return { limitId: null, reason: `Paused: the recorded use could not be read (${String(e.message || e).slice(0, 120)}). Nothing was sent to a model.` }; }
  }
  check(agentId) {
    const h = this.h, a = h.get('SELECT name, department_id FROM agents WHERE id=?', agentId);
    if (!a) return null;
    const rows = h.all(`SELECT * FROM spend_limits WHERE (scope='agent' AND owner_id=?) OR (scope='department' AND owner_id=?) OR scope='organization'
      ORDER BY CASE scope WHEN 'agent' THEN 0 WHEN 'department' THEN 1 ELSE 2 END, period`, agentId, a.department_id ?? '');
    let stop = null;
    for (const r of rows) {
      const used = this.usage(r.scope, r.owner_id, r.period).tokens, reached = used >= r.tokens;
      if (reached && r.paused_at == null) {
        h.events.transaction(() => {
          h.run('UPDATE spend_limits SET paused_at=? WHERE id=?', h.now(), r.id);
          h.events.append('treasury.paused', { limitId: r.id, scope: r.scope, period: r.period, tokens: r.tokens, used }, { agentId });
        });
      } else if (!reached && r.paused_at != null) {
        h.events.transaction(() => {
          h.run('UPDATE spend_limits SET paused_at=NULL WHERE id=?', r.id);
          h.events.append('treasury.resumed', { limitId: r.id, scope: r.scope, period: r.period });
        });
      }
      if (reached && !stop) {
        const whose = r.scope === 'agent' ? `${a.name}'s` : r.scope === 'department' ? "the department's" : "the organization's";
        const when = r.period === 'day' ? 'for today' : r.period === 'month' ? 'for this month' : 'in total';
        stop = { limitId: r.id, scope: r.scope, period: r.period, tokens: r.tokens, used,
          reason: `Paused at ${whose} spending limit ${when} (${used} of ${r.tokens} tokens recorded). It goes on when the period turns over or you raise the limit.` };
      }
    }
    return stop;
  }

  // What the record holds, by period, for the organization, each department and each agent.
  report() {
    const h = this.h, each = (scope, id) => Object.fromEntries(PERIODS.map((p) => [p, this.usage(scope, id, p)]));
    return {
      organization: each('organization', null),
      departments: h.departments().map((d) => ({ id: d.id, name: d.name, ...each('department', d.id) })),
      agents: h.all('SELECT id, name, fired_at FROM agents ORDER BY created_at').map((a) => ({ id: a.id, name: a.name, onStaff: a.fired_at == null, ...each('agent', a.id) })),
      cost: 'unknown',
      note: 'Tokens are what providers reported or the harness estimated. No price is known to the app, so no amount of money is shown. Days and months are counted in UTC.',
    };
  }
}

// For a restored backup: a limit only holds work back, so valid ones are kept; none comes back already holding.
function restoreTreasury(db) {
  const stamp = (x) => Number.isSafeInteger(x) && x >= 0;
  const seen = new Set();
  // Where two rows claim the same (who, period), the lower one is kept: a limit only holds work back.
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM spend_limits ORDER BY tokens, created_at, id')) {
    const key = `${r.scope}|${r.owner_id}|${r.period}`;
    // One limit for each (who, period) and no more than the treasury keeps, as setLimit writes them.
    const ok = !r.bad && seen.size < MAX_LIMITS && !seen.has(key) && typeof r.id === 'string' && UUID.test(r.id) && SCOPES.includes(r.scope) && PERIODS.includes(r.period)
      && Number.isSafeInteger(r.tokens) && r.tokens >= 0 && r.tokens <= MAX_TOKENS && Number.isSafeInteger(r.revision) && r.revision >= 1 && stamp(r.created_at) && stamp(r.updated_at)
      && (r.scope === 'organization' ? r.owner_id === null : typeof r.owner_id === 'string' && !!db.prepare(`SELECT 1 FROM ${TABLE[r.scope]} WHERE id=?`).get(r.owner_id));
    if (!ok) { db.prepare('DELETE FROM spend_limits WHERE rowid=?').run(r.rid); continue; }
    seen.add(key);
  }
  db.exec('UPDATE spend_limits SET paused_at=NULL');
}

module.exports = { Treasury, restoreTreasury, SCOPES, PERIODS, STALE, since };
