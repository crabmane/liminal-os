import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
const require = createRequire(import.meta.url);
const { securityView } = require('../../src/core/security-center.js'), { createNetLog } = require('../../src/core/net-log.js');
const T = 1_767_000_000_000, HOUR = 3600000, DAY = 24 * HOUR, DB = 'harness.db';
const level = (more) => ({ level: 2, name: 'Assisted', allows: 'reads', revision: 3, suspended: false, ...more });
const agent = (id, provider, more) => ({ id, name: 'Agent ' + id, provider, fallbacks: [], level: level(), tools: ['read_file', 'recall'], ...more });
const event = (id, at, type, who, data) => ['@sql', [DB, `INSERT INTO events VALUES(${id},${at},'${type}',${who === null ? 'NULL' : `'${who}'`},'${JSON.stringify(data)}')`]];
const refused = (id, at, who) => event(id, at, 'step.tool', who, { outcome: 'refused' }), ended = (id, status, who = 'a') => event(id, T - id, 'task.state', who, { status });
const names = ['@sql', [DB, "INSERT INTO agents VALUES('a','June'),('b','Moss')"]], view = (given = {}, signs = {}) => ['view', [{ agents: [], plugins: [], workers: [], ...given }, signs]];
const plugin = (more) => ({ id: 'tally', name: 'Tally', enabled: true, permissions: [{ text: 'Counts words' }], digest: 'abcdef0123456789', unchanged: true, ...more });
export default {
  open(dir, now) {
    const db = new DatabaseSync(path.join(dir, DB));
    db.exec('CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY, name TEXT); CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, type TEXT NOT NULL, agent_id TEXT, data TEXT NOT NULL)');
    return { db, now, log: createNetLog({ dir, now }), close: () => db.close() };
  },
  call({ db, now, log }, op, a) {
    if (op === 'sent') return log.record(a[0]);
    if (op !== 'view') throw Error('No such call ' + op);
    const { agents, plugins, workers, services } = a[0], { seal, scan, dismissed, log: kept } = a[1], of = (id) => agents.find((x) => x.id === id);
    const harness = { agents: () => agents, autonomy: { of: (id) => of(id).level, offered: (id) => of(id).tools.map((name) => ({ function: { name } })) }, models: { fallbacks: (id) => of(id).fallbacks }, all: (sql, ...args) => db.prepare(sql).all(...args),
      plugins: { definitions: () => [], list: () => plugins, verify(p) { if (!p.unchanged) throw Error('changed'); } }, workers: { list: () => workers } };
    return securityView({ harness, services: services ?? {}, seal: seal ?? null, scan: scan ?? null, dismissed: dismissed ?? [], netLog: kept ? log : null, now: now() });
  },
  cases: [
    { name: 'what may reach where', now: T, steps: [view(), view({ agents: [agent('a', { kind: 'scripted' }), agent('b', { kind: 'worker' }, { tools: [] }), agent('c', { kind: 'claude-code' }, { level: level({ suspended: true }) }), agent('d', { kind: 'magnitude' }), agent('e', { kind: 'ollama', endpoint: 'http://127.0.0.1:11434' }), agent('f', { kind: 'openai-compatible', endpoint: 'https://API.example.com/v1' }), agent('g', { kind: 'openai-compatible', endpoint: 'https://api.example.com:8443/v1' }, { fallbacks: [{ kind: 'scripted' }, { kind: 'openai-compatible', endpoint: 'https://api.example.com' }, { kind: 'openai-compatible', endpoint: 'nonsense' }, null, {}] }),
      agent('h', { kind: 'x', endpoint: 'http://[::1]:5/' }), agent('i', { kind: 'x', endpoint: 'http://localhost' }), agent('j', { kind: 'x', endpoint: 'http://LOCALHOST.example' }), agent('k', { kind: 'magnitude', endpoint: 'https://far.example' }), agent('l', { kind: 'worker', endpoint: 'https://worker.example' }), agent('m', { kind: 'scripted' }, { fallbacks: [{ kind: 'x' }] })] }),
      view({ plugins: [plugin(), plugin({ id: 'b', enabled: false, unchanged: false, permissions: [] })], workers: [{ id: 'w', name: 'Attic', status: 'active', offers: ['ollama'] }, { id: 'v', name: 'Old', status: 'revoked', offers: [] }, { id: 'u', name: 'New', status: 'active', offers: [] }] }),
      ...[{}, { weather: { on: true }, discord: { on: false } }, { weather: null, discord: { on: 1 } }].map((services) => view({ services }))] },
    { name: 'refused tool calls', now: T, steps: [names, refused(1, T - 7 * DAY - 1, 'a'), view(), refused(2, T - 7 * DAY, 'a'), view(), refused(3, T - 5 * HOUR, 'b'), refused(4, T - 4.5 * HOUR, 'b'), refused(5, T - 4 * HOUR + 1, 'b'), view(), refused(6, T - 3.5 * HOUR, 'b'), refused(7, T - 2, null), refused(8, T - 1, 'gone'), event(9, T, 'step.tool', 'a', { outcome: 'ok' }), event(10, T, 'step.other', 'a', { outcome: 'refused' }), view(), view({}, { dismissed: [{ id: 'refused:b:6' }, { id: 'nothing' }] })] },
    { name: 'tasks that keep failing', now: T, steps: [names, ...[1, 2, 3, 4].map((n) => ended(n, 'failed')), view(), ended(5, 'failed'), view(), ended(6, 'queued'), view(), ended(7, 'done'), view(), ...[11, 12, 13, 14, 15].map((n) => ended(n, 'failed', 'x')), view()] },
    { name: 'files, seals and scans', now: T, steps: [view({ plugins: [plugin({ unchanged: false }), plugin({ id: 'b' })] }), ...[{ breaks: [] }, { breaks: [{ foundAt: T - 5 }, { foundAt: T - 7 * DAY - 1 }], broken: null }, { breaks: [{ foundAt: 5 }], broken: { foundAt: T - 9 } }, {}].map((seal) => view({}, { seal })), ...[{ at: T - 3, project: 'Garden', found: [{}] }, { at: T - 3, project: 'Garden', found: [{}, {}] }, { at: T - 3, project: 'Garden', found: [] }, { at: T - 8 * DAY, project: 'Garden', found: [{}] }].map((scan) => view({}, { scan }))] },
    { name: 'connections', now: T, steps: [view({}, { log: true }), ['sent', [{ to: 'https://a.example', why: 'model', by: 'crew', result: 'blocked' }]], ['sent', [{ to: { host: '10.0.0.2', port: 5 }, why: 'worker-link', by: 'relay', result: 'refused' }]], ['sent', [{ to: 'https://a.example', why: 'model', by: 'crew', result: 'refused' }]], view({}, { log: true }), ['@clock', [T + 5]], ['sent', [{ to: 'https://a.example', why: 'reader', by: 'other', result: 'blocked' }]], ['sent', [{ to: { host: '10.0.0.2' }, why: 'worker-link', by: 'relay', result: 'refused' }]], ['sent', [{ to: 'https://b.example', why: 'reader', result: 'ok' }]], view({}, { log: true, seal: { broken: { foundAt: T + 2 } } }), view(), ['@clock', [T + 8 * DAY]], view({}, { log: true })] },
  ],
};
