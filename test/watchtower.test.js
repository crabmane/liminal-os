'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createWatchtower, MONITOR_KINDS } = require('../src/core/watchtower');

const T0 = 1_700_000_000_000;

function towerWithMonitor(overrides = {}) {
  const tower = createWatchtower();
  tower.addMonitor({
    id: 'mall-http',
    label: 'Mall HTTP',
    kind: 'http',
    target: 'https://example.invalid/health',
    intervalMs: 60_000,
    ...overrides,
  });
  return tower;
}

test('addMonitor: registers all four kinds and lists copies', () => {
  const tower = createWatchtower();
  assert.deepEqual([...MONITOR_KINDS], ['http', 'tcp', 'keyword', 'ping']);
  for (const kind of MONITOR_KINDS) {
    const config = tower.addMonitor({
      id: `m-${kind}`, label: kind, kind, target: 'host', intervalMs: 1000,
    });
    assert.equal(config.kind, kind);
  }
  const listed = tower.listMonitors();
  assert.equal(listed.length, 4);
  listed[0].label = 'tampered';
  assert.equal(tower.listMonitors()[0].label, 'http');
});

test('addMonitor: rejects bad kinds, duplicates, and malformed configs', () => {
  const tower = towerWithMonitor();
  const base = { id: 'x', label: 'X', kind: 'http', target: 't', intervalMs: 1000 };
  assert.throws(() => tower.addMonitor({ ...base, kind: 'dns' }), /kind must be one of/);
  assert.throws(() => tower.addMonitor({ ...base, kind: undefined }), RangeError);
  assert.throws(() => tower.addMonitor({ ...base, id: 'mall-http' }), /duplicate monitor id/);
  assert.throws(() => tower.addMonitor({ ...base, id: '' }), TypeError);
  assert.throws(() => tower.addMonitor({ ...base, label: '  ' }), TypeError);
  assert.throws(() => tower.addMonitor({ ...base, target: '' }), TypeError);
  assert.throws(() => tower.addMonitor({ ...base, intervalMs: 0 }), RangeError);
  assert.throws(() => tower.addMonitor({ ...base, intervalMs: -5 }), RangeError);
  assert.throws(() => tower.addMonitor({ ...base, intervalMs: '60s' }), RangeError);
  assert.throws(() => tower.addMonitor(null), TypeError);
  assert.equal(tower.listMonitors().length, 1);
});

test('status: a monitor with no checks is unknown with null uptime, never healthy', () => {
  const tower = towerWithMonitor();
  assert.deepEqual(tower.status('mall-http', T0), {
    state: 'unknown',
    sinceMs: null,
    lastCheckedAt: null,
    uptimePct: null,
    checks: 0,
    failures: 0,
  });
  assert.equal(tower.lastCheck('mall-http'), null);
  assert.deepEqual(tower.incidents('mall-http'), []);
});

test('status: up and down follow the latest recorded check', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: true, latencyMs: 42, now: T0 });
  let status = tower.status('mall-http', T0 + 10_000);
  assert.equal(status.state, 'up');
  assert.equal(status.sinceMs, 10_000);
  assert.equal(status.lastCheckedAt, T0);
  assert.equal(status.uptimePct, 100);
  assert.equal(status.checks, 1);
  assert.equal(status.failures, 0);

  tower.record('mall-http', { ok: false, detail: 'HTTP 503', now: T0 + 60_000 });
  status = tower.status('mall-http', T0 + 75_000);
  assert.equal(status.state, 'down');
  assert.equal(status.sinceMs, 15_000);
  assert.equal(status.uptimePct, 50);
  assert.equal(status.checks, 2);
  assert.equal(status.failures, 1);
});

test('status: unknown results are never up and are excluded from uptime', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: true, now: T0 });
  tower.record('mall-http', { ok: false, now: T0 + 60_000 });
  tower.record('mall-http', { ok: true, now: T0 + 120_000 });
  tower.record('mall-http', { ok: null, detail: 'probe blocked', now: T0 + 180_000 });

  const status = tower.status('mall-http', T0 + 180_000);
  assert.equal(status.state, 'unknown'); // not 'up'
  assert.equal(status.checks, 4);
  assert.equal(status.failures, 1);
  // 2 successes / (2 successes + 1 failure); the unknown counts neither way.
  assert.ok(Math.abs(status.uptimePct - (200 / 3)) < 1e-9);
});

test('status: only-unknown checks give null uptime, not 0 or 100', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: null, now: T0 });
  tower.record('mall-http', { ok: null, now: T0 + 60_000 });
  const status = tower.status('mall-http', T0 + 60_000);
  assert.equal(status.state, 'unknown');
  assert.equal(status.uptimePct, null);
  assert.equal(status.checks, 2);
  assert.equal(status.failures, 0);
  assert.equal(status.sinceMs, 60_000); // unknown since the first unknown check
});

test('status: sinceMs spans the contiguous run of identical results', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: true, now: T0 });
  tower.record('mall-http', { ok: false, now: T0 + 60_000 });
  tower.record('mall-http', { ok: false, now: T0 + 120_000 });
  tower.record('mall-http', { ok: false, now: T0 + 180_000 });
  const status = tower.status('mall-http', T0 + 200_000);
  assert.equal(status.state, 'down');
  assert.equal(status.sinceMs, 140_000); // down since T0+60s, observed at T0+200s
});

test('status: stale only after 2x interval, whatever the last check said', () => {
  for (const ok of [true, false, null]) {
    const tower = towerWithMonitor(); // intervalMs 60_000
    tower.record('mall-http', { ok, now: T0 });
    // Exactly 2x interval: still within tolerance.
    assert.notEqual(tower.status('mall-http', T0 + 120_000).state, 'stale');
    // One ms beyond: stale, even if the last check was up.
    const stale = tower.status('mall-http', T0 + 120_001);
    assert.equal(stale.state, 'stale');
    assert.equal(stale.sinceMs, 1); // stale since lastCheckedAt + 2x interval
    assert.equal(stale.lastCheckedAt, T0);
    // History is still reported honestly while stale.
    assert.equal(stale.checks, 1);
    assert.equal(stale.uptimePct, ok === null ? null : ok ? 100 : 0);
  }
});

test('status: windowMs limits uptime/counts to recent checks', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: false, now: T0 });
  tower.record('mall-http', { ok: true, now: T0 + 60_000 });
  tower.record('mall-http', { ok: true, now: T0 + 120_000 });

  const all = tower.status('mall-http', T0 + 120_000);
  assert.equal(all.checks, 3);
  assert.ok(Math.abs(all.uptimePct - 200 / 3) < 1e-9);

  const windowed = tower.status('mall-http', T0 + 120_000, { windowMs: 60_000 });
  assert.equal(windowed.state, 'up');
  assert.equal(windowed.checks, 2); // boundary check at now-windowMs is included
  assert.equal(windowed.failures, 0);
  assert.equal(windowed.uptimePct, 100);

  assert.throws(() => tower.status('mall-http', T0, { windowMs: 0 }), RangeError);
});

test('record: validates monitor, ok, latency, detail, clock, and ordering', () => {
  const tower = towerWithMonitor();
  assert.throws(() => tower.record('nope', { ok: true, now: T0 }), /unknown monitor: nope/);
  assert.throws(() => tower.record('mall-http', { ok: 'yes', now: T0 }), TypeError);
  assert.throws(() => tower.record('mall-http', { now: T0 }), TypeError); // ok is required
  assert.throws(() => tower.record('mall-http', { ok: true }), TypeError); // now is injected, required
  assert.throws(() => tower.record('mall-http', { ok: true, now: NaN }), TypeError);
  assert.throws(() => tower.record('mall-http', { ok: true, latencyMs: -1, now: T0 }), RangeError);
  assert.throws(() => tower.record('mall-http', { ok: true, detail: 503, now: T0 }), TypeError);

  const stored = tower.record('mall-http', { ok: true, latencyMs: 12, now: T0 + 60_000 });
  assert.deepEqual(stored, {
    monitorId: 'mall-http', ok: true, latencyMs: 12, detail: null, at: T0 + 60_000,
  });
  // Out-of-order checks are rejected; equal timestamps are allowed.
  assert.throws(() => tower.record('mall-http', { ok: false, now: T0 }), RangeError);
  tower.record('mall-http', { ok: false, now: T0 + 60_000 });
  assert.equal(tower.status('mall-http', T0 + 60_000).state, 'down');

  // Unknown monitor is rejected everywhere, and status rejects a past clock.
  assert.throws(() => tower.status('nope', T0), /unknown monitor/);
  assert.throws(() => tower.incidents('nope'), /unknown monitor/);
  assert.throws(() => tower.lastCheck('nope'), /unknown monitor/);
  assert.throws(() => tower.status('mall-http', T0), RangeError);
});

test('lastCheck: returns a copy of the latest check', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: false, detail: 'timeout', now: T0 });
  const last = tower.lastCheck('mall-http');
  assert.deepEqual(last, {
    monitorId: 'mall-http', ok: false, latencyMs: null, detail: 'timeout', at: T0,
  });
  last.ok = true;
  assert.equal(tower.lastCheck('mall-http').ok, false);
});

test('incidents: derives recovered, unknown-ended, and ongoing down-periods', () => {
  const tower = towerWithMonitor();
  const seq = [
    [true, 0],
    [false, 60_000],
    [false, 120_000],
    [true, 180_000], // incident 1 recovered
    [false, 240_000],
    [null, 300_000], // incident 2: observation lost, not a recovery
    [false, 360_000],
    [false, 420_000], // incident 3 still ongoing
  ];
  for (const [ok, offset] of seq) tower.record('mall-http', { ok, now: T0 + offset });

  assert.deepEqual(tower.incidents('mall-http'), [
    {
      monitorId: 'mall-http',
      startedAt: T0 + 60_000,
      endedAt: T0 + 180_000,
      ongoing: false,
      durationMs: 120_000,
      failures: 2,
      endReason: 'recovered',
    },
    {
      monitorId: 'mall-http',
      startedAt: T0 + 240_000,
      endedAt: T0 + 300_000,
      ongoing: false,
      durationMs: 60_000,
      failures: 1,
      endReason: 'unknown',
    },
    {
      monitorId: 'mall-http',
      startedAt: T0 + 360_000,
      endedAt: null,
      ongoing: true,
      durationMs: null,
      failures: 2,
      endReason: 'ongoing',
    },
  ]);

  // With an injected now, the ongoing incident reports its duration so far.
  const withNow = tower.incidents('mall-http', T0 + 480_000);
  assert.equal(withNow[2].durationMs, 120_000);
  assert.equal(withNow[2].endedAt, null);
});

test('summary: counts monitors by state at the injected now', () => {
  const tower = createWatchtower();
  const add = (id) => tower.addMonitor({
    id, label: id, kind: 'ping', target: id, intervalMs: 60_000,
  });
  ['up-1', 'down-1', 'unknown-1', 'stale-1', 'never-checked'].forEach(add);
  tower.record('up-1', { ok: true, now: T0 });
  tower.record('down-1', { ok: false, now: T0 });
  tower.record('unknown-1', { ok: null, now: T0 });
  tower.record('stale-1', { ok: true, now: T0 - 600_000 });

  assert.deepEqual(tower.summary(T0), {
    up: 1, down: 1, unknown: 2, stale: 1, total: 5,
  });
  // Later, everything with data goes stale; never-checked stays unknown.
  assert.deepEqual(tower.summary(T0 + 121_000), {
    up: 0, down: 0, unknown: 1, stale: 4, total: 5,
  });
  assert.throws(() => tower.summary(), TypeError);
});

test('toJSON/fromJSON: round-trips configs and checks via object and string', () => {
  const tower = towerWithMonitor();
  tower.addMonitor({
    id: 'radio-tcp', label: 'Radio TCP', kind: 'tcp', target: 'host:8000', intervalMs: 30_000,
  });
  tower.record('mall-http', { ok: true, latencyMs: 30, now: T0 });
  tower.record('mall-http', { ok: null, detail: 'blocked', now: T0 + 60_000 });
  tower.record('radio-tcp', { ok: false, now: T0 });

  const snapshot = tower.toJSON();
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.monitors.length, 2);

  for (const restored of [
    createWatchtower.fromJSON(snapshot),
    createWatchtower.fromJSON(JSON.stringify(tower)), // toJSON drives JSON.stringify
    createWatchtower().fromJSON(snapshot),
  ]) {
    assert.deepEqual(restored.listMonitors(), tower.listMonitors());
    assert.deepEqual(restored.status('mall-http', T0 + 60_000), tower.status('mall-http', T0 + 60_000));
    assert.deepEqual(restored.incidents('radio-tcp'), tower.incidents('radio-tcp'));
    assert.deepEqual(restored.summary(T0 + 60_000), tower.summary(T0 + 60_000));
  }

  // Restored towers are independent of the original.
  const restored = createWatchtower.fromJSON(snapshot);
  restored.record('mall-http', { ok: false, now: T0 + 120_000 });
  assert.equal(tower.status('mall-http', T0 + 120_000).checks, 2);
});

test('fromJSON: rejects bad snapshots atomically, leaving state untouched', () => {
  const tower = towerWithMonitor();
  tower.record('mall-http', { ok: true, now: T0 });

  const badSnapshots = [
    null,
    {},
    { version: 99, monitors: [] },
    { monitors: [{ id: 'a', label: 'A', kind: 'dns', target: 't', intervalMs: 1, checks: [] }] },
    {
      monitors: [
        { id: 'a', label: 'A', kind: 'http', target: 't', intervalMs: 1, checks: [] },
        { id: 'a', label: 'A2', kind: 'http', target: 't', intervalMs: 1, checks: [] },
      ],
    },
    {
      monitors: [{
        id: 'a', label: 'A', kind: 'http', target: 't', intervalMs: 1,
        checks: [{ ok: 'yes', latencyMs: null, detail: null, at: T0 }],
      }],
    },
    {
      monitors: [{
        id: 'a', label: 'A', kind: 'http', target: 't', intervalMs: 1,
        checks: [
          { ok: true, latencyMs: null, detail: null, at: T0 + 1 },
          { ok: true, latencyMs: null, detail: null, at: T0 },
        ],
      }],
    },
  ];
  for (const bad of badSnapshots) {
    assert.throws(() => tower.fromJSON(bad));
  }
  assert.throws(() => tower.fromJSON('{not json'));

  assert.deepEqual(tower.listMonitors().map((m) => m.id), ['mall-http']);
  assert.equal(tower.status('mall-http', T0).state, 'up');
});
