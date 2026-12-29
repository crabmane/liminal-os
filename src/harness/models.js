'use strict';
// The Model Lab (Enterprise District, phase 5a). An agent has the one model the owner chose for
// it. The owner may add up to three more to fall back to, in order, when the one before cannot be
// reached; the runner then uses the next and the record says which model really answered.
//
// - A fallback is the owner's choice, never the app's. Nothing is routed to a model the owner did
//   not put on that agent's list.
// - A fallback that sends a task's text off this computer, for an agent whose own model runs on
//   this computer, needs the owner to say so in the same call.
// - A script is not a model: it cannot stand in for one, and a scripted agent has no fallbacks.
// - A health check sends no prompt and no task text: it asks a provider which models it has.
//   Keys come only from environment variables and never appear in a result, an event or an error.
// - A consumer subscription is not assumed to give programmatic access: only the providers this
//   app can already call (providers.js) can be on a route.
const providers = require('./providers');
const netLog = require('../core/net-log');
const { TERMINAL } = require('./events');

const MAX_FALLBACKS = 3;
const CHECK_TIMEOUT_MS = 4000;
const MAX_BODY = 512 * 1024;
const STALE = 'This route changed since you opened it. Reload and try again.';
const WHERE = Object.freeze({ here: 'on this computer', worker: 'on another machine of yours', cloud: 'at a service on the internet' });

// Where a provider runs. A remote endpoint and Claude Code send the task's text off this computer.
function where(c) {
  if (c.kind === 'worker') return 'worker';
  if (c.kind === 'claude-code' || (c.kind === 'openai-compatible' && c.remote)) return 'cloud';
  return 'here';
}
const key = (c) => JSON.stringify(c.kind === 'worker' ? [c.kind, c.worker, c.provider.kind, c.provider.model ?? null] : [c.kind, c.model ?? null, c.endpoint ?? null]);
function describe(c) {
  const b = providers.base(c);
  return { kind: c.kind, label: providers.label(c), model: b.model ?? null, where: where(c), place: WHERE[where(c)], scripted: providers.isScripted(c) };
}

// A bounded GET that reads JSON. The error never repeats a header, so a key cannot leak through it.
async function getJSON(url, { headers = {}, timeoutMs = CHECK_TIMEOUT_MS, name }) {
  let res;
  try { res = await netLog.sent({ to: url, why: 'model', by: 'health' }, () => fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' })); }
  catch (e) { throw Error(e?.name === 'TimeoutError' ? `${name} did not answer within ${Math.round(timeoutMs / 1000)} s.` : `Could not reach ${name} at ${new URL(url).origin}. Is it running?`); }
  if (res.status >= 300 && res.status < 400) { try { await res.body?.cancel(); } catch {} throw Error(`${name} at ${new URL(url).origin} answered with a redirect (HTTP ${res.status}) and was not followed. Check its address.`); }
  if (res.status === 401 || res.status === 403) { try { await res.body?.cancel(); } catch {} throw Error(`${name} refused the key (HTTP ${res.status}).`); }
  if (!res.ok) { try { await res.body?.cancel(); } catch {} throw Error(`${name} answered HTTP ${res.status}.`); }
  const reader = res.body?.getReader(), chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = reader ? await reader.read() : { done: true };
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) { await reader.cancel(); throw Error(`${name}'s list of models was larger than ${MAX_BODY / 1024} KB.`); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Error(`${name} did not answer with JSON.`); }
}

// Asks one provider whether it can be reached and has the model. ok is true, false, or null when
// this app has no way to ask without running the model.
async function health(config, { env = process.env, timeoutMs = CHECK_TIMEOUT_MS } = {}) {
  const c = providers.validate(config), started = Date.now();
  const done = (ok, message) => ({ ok, ms: Date.now() - started, message });
  try {
    if (c.kind === 'scripted') return done(null, 'A script, not a model. There is nothing to reach.');
    if (c.kind === 'ollama') {
      const j = await getJSON(c.endpoint + '/api/tags', { timeoutMs, name: 'Ollama' });
      const names = Array.isArray(j?.models) ? j.models.flatMap(m => [m?.name, m?.model]).filter(x => typeof x === 'string') : [];
      return names.includes(c.model) ? done(true, `Ollama is running and has ${c.model}.`) : done(false, `Ollama is running, but ${c.model} is not pulled.`);
    }
    if (c.kind === 'openai-compatible') {
      const headers = {}, name = new URL(c.endpoint).host;
      if (c.keyEnv) {
        if (!env[c.keyEnv]) return done(false, `The environment variable ${c.keyEnv} is not set, so nothing was sent.`);
        headers.authorization = 'Bearer ' + env[c.keyEnv];
      }
      const j = await getJSON(c.endpoint + '/models', { headers, timeoutMs, name });
      const ids = Array.isArray(j?.data) ? j.data.map(m => m?.id).filter(x => typeof x === 'string') : [];
      const listed = ids.length ? ` Its models: ${ids.slice(0, 10).map(x => x.slice(0, 80)).join(', ')}${ids.length > 10 ? ` and ${ids.length - 10} more` : ''}.` : ' It lists no model.';
      return ids.includes(c.model) ? done(true, `${name} answered and lists ${c.model}.` + listed) : done(null, `${name} answered, but does not list ${c.model}. It is tried when a task uses it.` + listed);
    }
    return done(null, 'Not asked here. It is tried when a task uses it.');
  } catch (e) { return done(false, String(e.message || e).slice(0, 300)); }
}

class Models {
  constructor(harness) { this.h = harness; }

  row(agentId) {
    const r = typeof agentId === 'string' && this.h.get('SELECT id, name, provider, fallbacks, file_revision, fired_at FROM agents WHERE id=?', agentId);
    if (!r) throw Error('No such agent.');
    return r;
  }
  // The stored fallbacks, as they are. The runner validates each again before it uses it.
  fallbacks(agentId) {
    try { const list = JSON.parse(this.row(agentId).fallbacks); return Array.isArray(list) ? list.slice(0, MAX_FALLBACKS) : []; } catch { return []; }
  }
  // The latest health result recorded for each provider of this agent.
  checked(agentId) {
    const last = new Map();
    for (const e of this.h.all("SELECT data, at FROM events WHERE type='provider.health' AND agent_id=? ORDER BY id DESC LIMIT 40", agentId)) {
      // `target` names one provider at one place (its endpoint or worker), so the same model at
      // two endpoints keeps two results.
      const d = JSON.parse(e.data), k = d.target;
      if (typeof k === 'string' && !last.has(k)) last.set(k, { ok: d.ok === 'yes' ? true : d.ok === 'no' ? false : null, ms: d.ms, message: d.message, at: e.at });
    }
    return last;
  }
  route(agentId) {
    const r = this.row(agentId), primary = JSON.parse(r.provider), last = this.checked(r.id);
    const one = (c) => { let d; try { d = describe(providers.validate(c)); } catch (e) { return { kind: String(c?.kind ?? '?'), label: 'a setting this build refuses', model: null, where: 'here', place: WHERE.here, scripted: false, problem: String(e.message), health: null }; }
      // config is the setting itself (a key is never part of one: only the name of its variable).
      return { ...d, config: providers.validate(c), health: last.get(key(providers.validate(c))) ?? null }; };
    return { agentId: r.id, name: r.name, onStaff: r.fired_at == null, revision: r.file_revision, primary: one(primary), fallbacks: this.fallbacks(r.id).map(one), max: MAX_FALLBACKS };
  }
  routes() { return this.h.all('SELECT id FROM agents WHERE fired_at IS NULL ORDER BY created_at').map(a => this.route(a.id)); }
  // Model calls that had to move to the next model on a route, newest first.
  moved(limit = 20) {
    return this.h.all(`SELECT e.data, e.at, e.task_id, a.name, t.title FROM events e LEFT JOIN agents a ON a.id=e.agent_id LEFT JOIN tasks t ON t.id=e.task_id
      WHERE e.type='route.fallback' ORDER BY e.id DESC LIMIT ?`, Math.max(1, Math.min(100, limit))).map(e => ({ ...JSON.parse(e.data), at: e.at, agentName: e.name, taskId: e.task_id, taskTitle: e.title }));
  }

  // Replaces an agent's fallbacks. allowOffDevice is the owner saying that a fallback may send the
  // task's text off this computer, for an agent whose own model runs here.
  setFallbacks(agentId, list, expected, { allowOffDevice = false } = {}) {
    if (!Array.isArray(list) || list.length > MAX_FALLBACKS) throw Error(`An agent has at most ${MAX_FALLBACKS} fallbacks.`);
    if (typeof allowOffDevice !== 'boolean') throw Error('Invalid choice.');
    const h = this.h;
    return h.events.transaction(() => {
      const agent = h.activeAgent(agentId), r = this.row(agentId);
      if (!Number.isSafeInteger(expected) || expected !== r.file_revision) throw Error(STALE);
      if (agent.scripted) throw Error(`${agent.name} runs a script, not a model, so it has nothing to fall back from.`);
      const primary = providers.validate(agent.provider), seen = new Set([key(primary)]);
      const clean = list.map((c, i) => {
        const v = providers.validate(c);
        if (v.kind === 'scripted' || (v.kind === 'worker' && v.provider.kind === 'scripted')) throw Error('A script is not a model. It cannot stand in for one.');
        if (seen.has(key(v))) throw Error(`Fallback ${i + 1} is the same model as one before it on this route.`);
        seen.add(key(v));
        return v;
      });
      const off = clean.filter(c => where(c) !== 'here');
      if (off.length && where(primary) === 'here' && !allowOffDevice) throw Error(`${agent.name}'s own model runs on this computer. ${providers.label(off[0])} would send the task's text off it. Say that you allow this, or choose a model on this computer.`);
      // A contact's record handed to this agent for models on this computer only stays there:
      // while such a task is open, no model elsewhere joins the route, allowed or not.
      if (off.length && h.all(`SELECT id FROM tasks WHERE agent_id=? AND status NOT IN (${TERMINAL.map(() => '?').join(',')})`, r.id, ...TERMINAL).some((t) => { const d = h.crm.holds(t.id); return d && !d.offDevice; })) {
        throw Error(`${agent.name} has an open task that was handed a contact's record for models on this computer only. Finish or cancel it before adding a model that runs elsewhere.`);
      }
      h.run('UPDATE agents SET fallbacks=?, file_revision=file_revision+1 WHERE id=?', JSON.stringify(clean), r.id);
      h.events.append('route.saved', { fallbacks: clean.length, offDevice: off.length > 0 }, { agentId: r.id });
      return this.route(r.id);
    });
  }
  // Asks every provider on an agent's route whether it can be reached, and records each answer.
  async check(agentId, opts = {}) {
    const r = this.row(agentId), list = [JSON.parse(r.provider), ...this.fallbacks(r.id)];
    for (const c of list) {
      let d, result, target;
      try { const v = providers.validate(c); d = describe(v); target = key(v); result = await health(c, opts); } catch (e) { continue; }
      if (!this.h.db.isOpen) return null;
      this.h.events.transaction(() => this.h.events.append('provider.health', { provider: d.kind, model: d.model ?? '-', target, ok: result.ok === true ? 'yes' : result.ok === false ? 'no' : 'unknown', ms: Math.max(0, Math.round(result.ms)), message: String(result.message).slice(0, 300) }, { agentId: r.id }));
    }
    return this.route(r.id);
  }
}

// A restored backup's fallbacks could send a task's text to another machine on the word of a file
// the owner did not write through this code. They are dropped: the owner sets routes again.
function restoreModels(db) { db.exec("UPDATE agents SET fallbacks='[]'"); }

module.exports = { Models, restoreModels, health, where, describe, MAX_FALLBACKS, STALE };
