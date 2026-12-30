import { createRequire } from 'node:module';
const { createWatchtower, MONITOR_KINDS } = createRequire(import.meta.url)('../../src/core/watchtower.js');
const T = 1_767_000_000_000, MIN = 60000, web = { id: 'web', label: 'Web', kind: 'http', target: 'https://x.example', intervalMs: MIN };
const rec = (n, ok, more) => ['record', ['web', { ok, now: T + n * MIN, ...more }]], one = (more) => ({ ...web, checks: [], ...more }), check = (at, ok = true) => ({ ok, latencyMs: null, detail: null, at });
export default {
  open: () => createWatchtower(),
  call(tower, op, a) {
    if (op === 'kinds') return MONITOR_KINDS;
    if (op === 'fromJSON') { tower.fromJSON(a[0]); return null; }
    if (op === 'fresh') return createWatchtower.fromJSON(a[0]).toJSON();
    if (op === 'again') { tower.fromJSON(JSON.stringify(tower.toJSON())); return null; }
    if (['addMonitor', 'listMonitors', 'record', 'lastCheck', 'status', 'incidents', 'summary', 'toJSON'].includes(op)) return tower[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'monitors', steps: [['kinds'], ['listMonitors'], ...MONITOR_KINDS.map((kind) => ['addMonitor', [{ ...web, id: kind, kind, more: 1 }]]), ['addMonitor', [{ ...web, id: 'http' }]], ...[{ id: '' }, { id: ' ' }, { id: 5 }, { label: null }, { target: '' }, { kind: 'dns' }, { kind: null }, { kind: ['http'] }, { intervalMs: 0 }, { intervalMs: -5 }, { intervalMs: '60' }, { intervalMs: null }].map((m) => ['addMonitor', [{ ...web, ...m }]]), ['addMonitor', [{ id: 'a', label: 'b' }]], ['addMonitor', [null]], ['addMonitor', [[]]], ['addMonitor', ['x']], ['addMonitor', [{ ...web, id: ' web ', intervalMs: 0.5 }]], ['listMonitors'], ['toJSON']] },
    { name: 'results that are recorded or refused', steps: [['addMonitor', [web]], ['lastCheck', ['web']], rec(1, true, { latencyMs: 12.5, detail: '200' }), rec(1, null, { latencyMs: null, detail: null }), rec(2, false, { latencyMs: 0, detail: '', more: 1 }), ['lastCheck', ['web']], rec(1, true), ...[{ ok: 'yes' }, { ok: 1 }, { latencyMs: -1 }, { latencyMs: '5' }, { detail: 5 }, { now: null }, { now: -1 }, { now: '5' }].map((m) => rec(3, true, m)), ['record', ['web', { now: T }]], ['record', ['web', { ok: true }]], ['record', ['web', null]], ['record', ['web', []]], ['record', ['gone', { ok: true, now: T }]], ['record', ['', { ok: true, now: T }]], ['record', [5, {}]], ['lastCheck', ['gone']], ['lastCheck', [null]], ['toJSON']] },
    { name: 'the state of a monitor', steps: [['addMonitor', [web]], ['status', ['web', T]], ...[[1, true], [2, true], [3, false], [4, false], [5, null], [6, null], [7, true]].flatMap(([n, ok]) => [rec(n, ok), ['status', ['web', T + n * MIN + 5]]]), ['status', ['web', T + 9 * MIN]], ['status', ['web', T + 9 * MIN + 1]], ['status', ['web', T + 60 * MIN]], ...[MIN, 3 * MIN, 0.5].map((windowMs) => ['status', ['web', T + 8 * MIN, { windowMs }]]),
      ...[{ windowMs: 0 }, { windowMs: -1 }, { windowMs: '5' }, { windowMs: null }, null, [], 5].map((o) => ['status', ['web', T + 8 * MIN, o]]), ['status', ['web', T + 7 * MIN - 1]], ['status', ['web']], ['status', ['web', 'now']], ['status', ['gone', T]], ['status', ['web', T + 8 * MIN + 0.5]]] },
    { name: 'only unknown results', steps: [['addMonitor', [web]], rec(0, null), rec(1, null), ['status', ['web', T + MIN]], ['incidents', ['web']]] },
    { name: 'a third of the time', steps: [['addMonitor', [web]], rec(0, true), rec(1, false), rec(1, false), ['status', ['web', T + MIN]]] },
    { name: 'incidents', steps: [['addMonitor', [web]], ['incidents', ['web']], ['incidents', ['web', T]], ...[[0, false], [1, false], [2, true], [3, false], [4, null], [5, null], [6, true], [7, false], [9, false]].map(([n, ok]) => rec(n, ok)), ['incidents', ['web']], ['incidents', ['web', T + 10 * MIN]], ['incidents', ['web', T + 8 * MIN]], ['incidents', ['web', null]], ['incidents', ['gone']]] },
    { name: 'all of them at once', steps: [['summary', [T]], ...['up', 'down', 'stale', 'unknown', 'none'].map((id) => ['addMonitor', [{ ...web, id }]]), ['record', ['up', { ok: true, now: T }]], ['record', ['down', { ok: false, now: T }]], ['record', ['unknown', { ok: null, now: T }]], ['record', ['stale', { ok: true, now: T - 3 * MIN }]], ['summary', [T]], ['summary', [T - 1]], ['summary'], ['summary', ['x']]] },
    { name: 'kept and opened again', steps: [['addMonitor', [web]], rec(1, true, { latencyMs: 5, detail: 'é' }), ['again'], ['toJSON'], rec(2, false), ['fresh', [{ monitors: [one({ more: 1, checks: [check(T), { ok: null, at: T, more: 1 }] })] }]], ['fresh', ['{"version":1,"monitors":[]}']],
      ...[null, 5, [], {}, { monitors: {} }, '', '[1,]', 'null', { version: 99, monitors: [] }, { version: '1', monitors: [] }, { version: null, monitors: [] }, { version: [2, 3], monitors: [] }, { monitors: [null] }, { monitors: [[]] }, { monitors: [one({ kind: 'dns' })] }, { monitors: [one({ id: 5 })] }, { monitors: [one(), one({ label: 'A2' })] }, { monitors: [web] }, { monitors: [one({ checks: {} })] }, { monitors: [one({ checks: [null] })] }, { monitors: [one({ checks: [{ ok: 'yes', at: T }] })] }, { monitors: [one({ checks: [{ ok: true, now: T }] })] }, { monitors: [one({ checks: [check(T + 1), check(T)] })] }].map((x) => ['fromJSON', [x]]), ['toJSON'], ['fromJSON', [{ monitors: [one({ id: 'other' })] }]], ['listMonitors']] },
  ],
};
