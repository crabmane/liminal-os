'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { Harness } = require('../src/harness');
const netLog = require('../src/core/net-log');
const { securityApi, FILE } = require('../src/desktop/security-api');
const sandbox = require('../src/harness/sandbox');
const { tempDir } = require('./tempdir');
const { DatabaseSync } = require('node:sqlite');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');

function world(t, more = {}) {
  const root = tempDir('security-'), h = new Harness(path.join(root, 'harness'));
  t.after(() => { netLog.to(null); h.close(); });
  const w = { id: 'w', root, harness: h }, asked = [], raised = [];
  const log = netLog.createNetLog({ dir: root });
  const build = (extra = {}) => securityApi({ world: () => w, log, confirm: async (q) => { asked.push(q); return false; }, electron: '45.6.1',
    raise: (_, line) => raised.push(line), platform: 'linux', ...more, ...extra }).actions;
  return { root, h, log, asked, raised, build };
}

test('who may do what names only actions that narrow, and scripted agents are said to send nothing', (t) => {
  const { h, build } = world(t);
  const a = h.createAgent({ name: 'Ada', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const state = build().securityState();
  const row = state.reach.find((r) => r.id === 'agent:' + a.id);
  assert.equal(row.leaves, false);
  assert.ok(row.can.includes('Model scripted (not AI): no text is sent'));
  assert.deepEqual([row.narrow.action, row.narrow.args[2]], ['harnessAutonomySuspend', true]);
  assert.equal(state.reach.find((r) => r.id === 'service:weather').on, null, 'not checked, not off');
});

test('alerts come from the record, a new one raises a notice, and dismissing keeps the record', (t) => {
  const { root, h, log, raised, build } = world(t), api = build();
  api.securityState();
  log.record({ to: '10.0.0.9:5', why: 'worker-link', by: 'relay', result: 'refused' });
  const [alert] = api.securityState().alerts;
  assert.equal(alert.level, 'attention');
  assert.deepEqual(raised, [alert.line]);
  api.securityDismiss(alert.id);
  assert.deepEqual(api.securityState().alerts, []);
  assert.equal(log.all().length, 1);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(root, FILE), 'utf8')).dismissed[0]), ['id', 'at']);
  fs.writeFileSync(path.join(root, FILE), '{broken');
  assert.throws(() => api.securityDismiss(alert.id), /could not be read/);
});

test('turning the sandbox on needs no question and turning it off does', async (t) => {
  const { h, asked, build } = world(t), api = build();
  await api.securitySandboxSet(true);
  assert.deepEqual([sandbox.isOn(h), asked.length], [true, 0]);
  assert.equal(await api.securitySandboxSet(false), false);
  assert.deepEqual([sandbox.isOn(h), asked.length], [true, 1]);
  await assert.rejects(build({ platform: 'darwin' }).securitySandboxSet(true), /no sandbox/);
});

test('known faults are asked for only on a press, with one bounded request that is logged', async (t) => {
  const calls = [];
  const { log, build } = world(t);
  const ok = build({ request: async (url, o) => { calls.push([url, o]); return new Response(JSON.stringify({ results: [{ vulns: [{ id: 'GHSA-aaaa-bbbb' }] }] })); } });
  await assert.rejects(ok.securityFaults(false), /Say yes/);
  assert.equal(calls.length, 0);
  assert.deepEqual((await ok.securityFaults(true)).faults, ['GHSA-aaaa-bbbb']);
  assert.equal(calls[0][1].redirect, 'manual');
  assert.equal(log.all()[0].to, 'api.osv.dev:443');
  const down = build({ request: async () => { throw Error('offline'); } });
  assert.equal((await down.securityFaults(true)).status, 'not-checked');
  const huge = build({ request: async () => new Response('x'.repeat(300 * 1024)) });
  assert.match((await huge.securityFaults(true)).why, /too large/);
});

test('the tools an agent is offered include those of plugins', (t) => {
  const { h, build } = world(t);
  h.createAgent({ name: 'Ada', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  h.plugins.definitions = () => [{ type: 'function', function: { name: 'plugin_weigh_it', description: 'd', parameters: {} } }];
  assert.match(build().securityState().reach.find((r) => r.kind === 'agent').can.join('\n'), /Tools offered: .*plugin_weigh_it/);
});

test('a blocked connection stays in the alerts after many ordinary ones', (t) => {
  const { log, build } = world(t);
  log.record({ to: 'https://example.com', why: 'other', by: 'other', result: 'blocked' });
  for (let i = 0; i < 600; i++) log.record({ to: 'https://example.com', why: 'model', by: 'crew', result: 'ok' });
  assert.ok(build().securityState().alerts.some((a) => /1 connection was blocked/.test(a.line)));
});

test('restoring a backup leaves the sandbox on', (t) => {
  const root = fs.realpathSync(tempDir('boxed-backup-')), worlds = new Multiverse(path.join(root, 'source'));
  t.after(() => worlds.close());
  const h = new Harness(path.join(worlds.active.root, 'harness'));
  sandbox.setOn(h, true);
  h.close();
  const out = path.join(root, 'restored');
  restoreBackup(exportBackup(worlds.active, root).folder, out);
  const db = new DatabaseSync(path.join(out, 'harness', 'harness.db'));
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT value FROM settings WHERE key='checks.sandbox'").get()?.value, 'on');
});

test('an alert that arises with no page open is raised, and what was there at the start is not', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { h, log, raised, root } = world(t);
  const api = securityApi({ world: () => ({ id: 'w', root, harness: h }), log, confirm: async () => false, raise: (_, line) => raised.push(line) });
  const settle = async () => { for (let i = 0; i < 5; i++) await null; };
  let refreshed = 0;
  log.record({ to: '10.0.0.9:5', why: 'worker-link', by: 'relay', result: 'refused' });
  t.after(api.start(async () => { refreshed++; }));
  t.mock.timers.tick(15000); await settle();
  assert.deepEqual([refreshed, raised], [1, []]);
  h.plugins.list = () => [{ id: 'p', name: 'Notes', digest: 'a'.repeat(64) }];
  h.plugins.verify = () => { throw Error('changed'); };
  t.mock.timers.tick(60000); await settle();
  assert.deepEqual(raised, ['The files of the plugin Notes changed or cannot be read.']);
  t.mock.timers.tick(60000); await settle();
  assert.equal(raised.length, 1, 'once');
});

test('every alert opens a panel that is in the catalogue', async () => {
  const { alerts } = require('../src/core/security-center');
  const { PANELS } = await import('../src/ui/panels.mjs');
  const now = Date.now(), refused = { id: 1, at: now, agent_id: 'a', data: '{}' };
  const h = { all: (sql) => (sql.includes('step.tool') ? [refused] : sql.includes('task.state') ? Array.from({ length: 5 }, (_, i) => ({ ...refused, id: i, status: 'failed' })) : []),
    plugins: { list: () => [{ id: 'p', name: 'P', digest: 'x' }], verify: () => { throw Error('changed'); } } };
  const found = alerts({ harness: h, now, seal: { broken: { foundAt: now } }, scan: { at: now, project: 'A', found: [1] },
    netLog: { problems: () => [{ at: now, why: 'worker-link', result: 'refused' }, { at: now, why: 'x', result: 'blocked' }] } });
  assert.equal(found.length, 7, 'one of every kind');
  for (const a of found) assert.ok(PANELS.some((p) => p.id === a.open.panel), `${a.line} opens ${a.open.panel}`);
});
