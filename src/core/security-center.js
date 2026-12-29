'use strict';
// What the Security Center shows, read from the world's record and the connection log. It reads and
// decides nothing: every row names an action that already exists and can only narrow what it has.
const providers = require('../harness/providers');
const tools = require('../harness/tools');

const DAY = 86400000, WEEK = 7 * DAY, FAILS = 5, REFUSED_AT = 3, HOUR = 3600000;
const isLoopback = (url) => { try { return /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(new URL(url).hostname); } catch { return false; } };
// Where one provider sends a task's text.
function goes(c) {
  if (c.kind === 'scripted') return { leaves: false, words: 'scripted (not AI): no text is sent' };
  if (c.kind === 'worker') return { leaves: true, words: 'sends text to a worker computer' };
  if (c.kind === 'claude-code') return { leaves: true, words: 'sends text off this computer through Claude Code' };
  if (c.kind === 'magnitude' || isLoopback(c.endpoint)) return { leaves: false, words: 'sends text to a model service on this computer' };
  return { leaves: true, words: `sends text to ${new URL(c.endpoint).host}` };
}

function reach({ harness: h, plugins = h.plugins, workers = h.workers, services = {} }) {
  const rows = [{ id: 'window', kind: 'window', name: 'The window', on: true, narrow: null,
    can: ['No network', 'No files', 'Permission requests are refused'] }];
  const endpoints = new Map();
  for (const a of h.agents()) {
    const level = h.autonomy.of(a.id);
    const choices = [a.provider, ...h.models.fallbacks(a.id)].map((c) => { try { return { c, ...goes(c) }; } catch { return { c, leaves: null, words: 'a fallback that could not be read' }; } });
    const offered = h.autonomy.offered(a.id, [...tools.definitions(), ...plugins.definitions()], (n) => tools.TOOLS[n]?.risk ?? 'plugin').map((d) => d.function.name); // as the runner offers them
    for (const { c, leaves } of choices) if (leaves && c.endpoint) endpoints.set(new URL(c.endpoint).host, true);
    rows.push({ id: 'agent:' + a.id, kind: 'agent', name: a.name, on: !level.suspended, leaves: choices.some((x) => x.leaves !== false),
      can: [`Autonomy ${level.level}, ${level.name}: ${level.allows}`, `Tools offered: ${offered.join(', ') || 'none'}`,
        ...choices.map((x, i) => (i ? 'Fallback ' : 'Model ') + x.words)],
      narrow: level.suspended ? null : { label: 'Suspend ' + a.name, action: 'harnessAutonomySuspend', args: [a.id, level.revision, true] } });
  }
  for (const p of plugins.list()) {
    let unchanged = true;
    try { plugins.verify(p); } catch { unchanged = false; }
    rows.push({ id: 'plugin:' + p.id, kind: 'plugin', name: p.name, on: p.enabled, unchanged,
      can: [...p.permissions.map((x) => x.text), unchanged ? 'Files match what was installed' : 'Files do not match what was installed'],
      narrow: p.enabled ? { label: 'Turn off ' + p.name, action: 'harnessPluginEnable', args: [p.id, false] } : null });
  }
  for (const w of workers.list()) {
    if (w.status !== 'active') continue;
    rows.push({ id: 'worker:' + w.id, kind: 'worker', name: w.name, on: true, can: w.offers.length ? w.offers : ['Not reported'],
      narrow: { label: 'Revoke ' + w.name, action: 'harnessWorkerRevoke', args: [w.id] } });
  }
  const service = (id, name, on, can, narrow) => rows.push({ id: 'service:' + id, kind: 'service', name, on, can, narrow: on ? narrow : null });
  const known = (s) => (s ? !!s.on : null); // null: not checked
  service('weather', 'Weather', known(services.weather), ['Sends a rounded location to api.open-meteo.com'], { label: 'Disconnect weather', action: 'weatherDisable', args: [] });
  service('discord', 'Discord status', known(services.discord), ['Tells Discord on this computer that the app is open'], { label: 'Turn Discord off', action: 'presenceSet', args: [{ on: false }] });
  for (const host of endpoints.keys()) rows.push({ id: 'endpoint:' + host, kind: 'endpoint', name: host, on: true, narrow: null, can: ['Receives the text of tasks for agents set to use it'] });
  return rows;
}

function alerts({ harness: h, plugins = h.plugins, seal = null, scan = null, netLog = null, dismissed = [], now = Date.now() }) {
  const from = now - WEEK, out = [];
  const add = (id, at, level, line, panel) => out.push({ id, at, level, line, open: { panel } });
  const names = new Map(h.all('SELECT id,name FROM agents').map((r) => [r.id, r.name]));
  const name = (id) => names.get(id) ?? 'A former crew member';
  const refused = new Map();
  for (const r of h.all("SELECT id,at,agent_id,data FROM events WHERE type='step.tool' AND at>=? AND json_extract(data,'$.outcome')='refused' ORDER BY id DESC LIMIT 2000", from)) {
    if (!refused.has(r.agent_id)) refused.set(r.agent_id, []);
    refused.get(r.agent_id).push(r);
  }
  for (const [agent, list] of refused) {
    const busy = list.some((r, i) => list[i + REFUSED_AT - 1] && r.at - list[i + REFUSED_AT - 1].at <= HOUR);
    add(`refused:${agent}:${list[0].id}`, list[0].at, busy ? 'attention' : 'note', `${name(agent)} had ${list.length} refused tool call${list.length === 1 ? '' : 's'} in the last 7 days.`, 'crew');
  }
  const outcomes = new Map();
  for (const r of h.all("SELECT id,at,agent_id,json_extract(data,'$.status') AS status FROM events WHERE type='task.state' AND at>=? AND json_extract(data,'$.status') IN ('done','failed') ORDER BY id DESC LIMIT 5000", from)) {
    if (!outcomes.has(r.agent_id)) outcomes.set(r.agent_id, []);
    outcomes.get(r.agent_id).push(r);
  }
  for (const [agent, list] of outcomes) {
    if (list.length >= FAILS && list.slice(0, FAILS).every((r) => r.status === 'failed'))
      add(`failing:${agent}:${list[0].id}`, list[0].at, 'attention', `The last ${FAILS} finished tasks of ${name(agent)} failed.`, 'crew');
  }
  for (const p of plugins.list()) {
    try { plugins.verify(p); } catch { add(`plugin:${p.id}:${p.digest.slice(0, 12)}`, now, 'attention', `The files of the plugin ${p.name} changed or cannot be read.`, 'market'); }
  }
  for (const b of seal?.breaks ?? []) if (b.foundAt >= from) add('seal:' + b.foundAt, b.foundAt, 'attention', 'The seal over the activity record was found broken.', 'station');
  if (seal?.broken) add('seal:' + seal.broken.foundAt, seal.broken.foundAt, 'attention', 'The seal over the activity record is broken.', 'station');
  const log = netLog ? netLog.problems().filter((e) => e.at >= from) : []; // kept apart, so ordinary calls cannot push them out
  const group = (list, id, level, words, panel) => { if (list.length) add(`${id}:${list.at(-1).at}`, list.at(-1).at, level, words(list.length), panel); };
  group(log.filter((e) => e.why === 'worker-link' && e.result === 'refused'), 'handshake', 'attention', (n) => `${n} worker link connection${n === 1 ? ' was' : 's were'} refused.`, 'relay');
  group(log.filter((e) => e.result === 'blocked'), 'blocked', 'note', (n) => `${n} connection${n === 1 ? ' was' : 's were'} blocked.`, 'security');
  if (scan?.found.length && scan.at >= from) add('secrets:' + scan.at, scan.at, 'attention', `The last scan of ${scan.project} found ${scan.found.length} possible secret${scan.found.length === 1 ? '' : 's'}.`, 'security');
  const gone = new Set(dismissed.map((d) => d.id));
  return out.filter((a) => !gone.has(a.id)).sort((a, b) => b.at - a.at);
}

// netLog null means no log is kept, which the page must say rather than show an empty list.
const connections = (netLog) => (netLog ? { recent: netLog.recent(50), totals: netLog.totals(), ...netLog.status() } : null);

function securityView(input) {
  return { reach: reach(input), alerts: alerts(input), connections: connections(input.netLog) };
}

module.exports = { securityView, reach, alerts, connections };
