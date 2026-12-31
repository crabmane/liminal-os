'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { examine } = require('../src/core/health');
const { leakWatch } = require('../src/core/leak-watch');
const safeStart = require('../src/desktop/safe-start');
const { healthApi, report } = require('../src/desktop/health-api');
const { HarnessHub } = require('../src/harness/desktop');
const { tempDir } = require('./tempdir');
const { DatabaseSync } = require('node:sqlite');

const check = (result, id) => result.checks.find((c) => c.id === id);

test('a probe that was not run or threw is "not checked", and never makes the overall state good', () => {
  const r = examine({ catalogue: { worlds: 1 }, disk: { failed: 'it could not be read (EIO)' } });
  assert.equal(check(r, 'catalogue').state, 'good');
  assert.equal(check(r, 'disk').state, 'not-checked');
  assert.match(check(r, 'disk').line, /EIO/);
  assert.equal(check(r, 'tools').state, 'not-checked');
  assert.equal(r.overall, 'not-checked');
  assert.equal(examine({ disk: { freeBytes: 100 * 1024 ** 2 } }).overall, 'bad');
  assert.equal(check(examine({ disk: { freeBytes: 2 * 1024 ** 3 } }), 'disk').state, 'attention');
  assert.equal(check(examine({ backup: { none: true } }), 'backup').line, 'This app has no record of a backup.');
  assert.equal(check(examine({ tools: [{ name: 'git', found: false, needed: false }] }), 'tools').state, 'good');
  assert.equal(check(examine({ tools: [{ name: 'git', found: false, needed: true }] }), 'tools').state, 'attention');
});

test('memory counts as rising only past sixty samples, half again and 300 MB more', () => {
  const run = (first, later) => { const w = leakWatch(); for (let i = 0; i < 80; i++) w.add({ at: i, appMB: i < 40 ? first : later }); return w.verdict().state; };
  const short = leakWatch();
  for (let i = 0; i < 59; i++) short.add({ at: i, appMB: 100 + i * 50 });
  assert.match(short.verdict().line, /Not enough readings yet/);
  assert.equal(run(500, 900), 'rising');
  assert.equal(run(100, 350), 'steady', 'over the ratio but not 300 MB more');
  assert.equal(run(2000, 2500), 'steady', '300 MB more but not half again');
});

test('safe mode is offered only after two starts in a row did not finish, and a damaged mark file is left alone', () => {
  const dir = tempDir('marks-');
  const start = () => safeStart.startMarks(dir);
  start().begin();
  const second = start();
  assert.equal(second.ask, false);
  second.begin();
  const third = start();
  assert.equal(third.ask, true);
  third.begin(); third.finish();
  assert.equal(start().ask, false);
  fs.writeFileSync(path.join(dir, safeStart.FILE), 'nonsense');
  const damaged = start();
  damaged.begin(); damaged.finish();
  assert.equal(damaged.ask, false);
  assert.equal(fs.readFileSync(path.join(dir, safeStart.FILE), 'utf8'), 'nonsense');
  assert.equal(safeStart.wanted({ argv: ['x', '--safe-mode'] }), true);
  assert.equal(safeStart.wanted({ env: { LIMINAL_SAFE_MODE: '1' } }), true);
  assert.equal(safeStart.wanted({ argv: ['x'], env: {} }), false);
});

test('a window that dies twice in two minutes asks, three graphics crashes suggest a setting, and quitting is no crash', () => {
  let at = 0;
  const rules = safeStart.crashRules({ now: () => at });
  assert.equal(rules.renderer('killed', true), 'ignore');
  assert.equal(rules.renderer('crashed', false), 'reload');
  at += 60000;
  assert.equal(rules.renderer('crashed', false), 'ask');
  at += 300000;
  assert.equal(rules.renderer('oom', false), 'reload');
  assert.deepEqual([1, 2, 3].map(() => rules.gpu('crashed', false)), ['note', 'note', 'suggest']);
});

test('safe mode holds runners, offers nothing from plugins and opens no worker link', async (t) => {
  const root = tempDir('safe-'), hub = new HarnessHub({ safe: true });
  t.after(() => hub.closeAll());
  const w = hub.open('default', root);
  assert.equal(w.runner.paused, true);
  assert.throws(() => w.runner.resume(), /Safe mode is on/);
  hub.resume('default');
  assert.equal(w.runner.paused, true);
  assert.equal(w.harness.plugins.definitions().length, 0);
  assert.deepEqual(w.harness.plugins.themes(), []);
  assert.throws(() => w.harness.plugins.enable('text-tally', true), /Safe mode/);
  await assert.rejects(hub.listenWorkers('default', root, {}), /Safe mode/);
});

function desk(t, extra = {}) {
  const profile = tempDir('health-'), hub = new HarnessHub();
  t.after(() => hub.closeAll());
  const w = hub.open('default', profile);
  const api = healthApi({ profile, world: () => ({ id: 'default', root: profile, open: () => w }), worlds: () => [1],
    programs: () => [], seal: async () => ({ damaged: false, broken: null, trouble: null, checkedAt: 1 }), listen: async () => null,
    statfs: () => ({ bavail: 100, bsize: 1024 ** 3 }), clearCache: async () => {}, saveReport: async (text) => text, ...extra });
  return { profile, w, api };
}

test('a run checks the real databases and settings, and a damaged file is set aside only when approved', async (t) => {
  const { profile, api } = desk(t);
  fs.writeFileSync(path.join(profile, 'display.json'), '{broken');
  const { last } = await api.actions.healthRun();
  assert.equal(check(last, 'databases').state, 'good');
  assert.equal(check(last, 'settings').state, 'attention');
  assert.equal(check(last, 'settings').repair, 'set-aside-settings');
  assert.equal(check(last, 'backup').line, 'This app has no record of a backup.');
  await assert.rejects(api.actions.healthRepair('set-aside-settings'), /Approve/);
  await assert.rejects(api.actions.healthRepair('delete-everything', true), /Unknown repair/);
  const done = await api.actions.healthRepair('set-aside-settings', true);
  assert.equal(fs.existsSync(path.join(profile, 'display.json')), false);
  assert.ok(fs.readdirSync(profile).some((n) => n.startsWith('display.json.damaged-')));
  assert.equal(done.history[0].kind, 'repair');
  assert.match((await api.actions.healthRepair('rebuild-search', true)).done, /rebuilt/);
});

test('a damaged history is left alone', async (t) => {
  const { profile, api } = desk(t);
  fs.writeFileSync(path.join(profile, 'health.json'), 'nonsense');
  const view = await api.actions.healthRun();
  assert.equal(view.historyDamaged, true);
  assert.equal(fs.readFileSync(path.join(profile, 'health.json'), 'utf8'), 'nonsense');
});

test('known count labels stay readable even when a name matches, and values and unknown fields stay private', () => {
  const text = report({
    gpu: [], counts: { agents: 'not reported', projects: 2, 'tasks by state': { active: 3 },
      'AGENT workstation': 'agent', note: 'agent-projects', custom: { name: 'Agent' }, password: 'Redwood-Lighthouse-378' },
    hide: { user: 'agent', computer: 'projects' },
  }, { history: [], errors: [] });
  assert.doesNotMatch(text, /Redwood-Lighthouse/);
  assert.match(text, /^- agents: not reported$/m);
  assert.match(text, /^- projects: 2$/m);
  assert.match(text, /^- tasks by state: \{"active":3\}$/m);
  assert.match(text, /^- <user> workstation: <user>$/m);
  assert.match(text, /^- note: <user>-<computer>$/m);
  assert.doesNotMatch(text.replace(/^- (agents|projects):/gm, ''), /agent|projects/i);
});

test('the diagnostic report names no key, folder, person, computer, task or world', async (t) => {
  const key = 'sk-ant-api03-' + 'A1b2C3d4'.repeat(5), user = os.userInfo().username, host = os.hostname();
  let planted;
  const { profile, w, api } = desk(t, { facts: async () => planted });
  const agent = w.harness.createAgent({ name: 'June', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const project = w.harness.createProject({ name: 'Secret World Name' });
  w.harness.createTask({ projectId: project.id, agentId: agent.id, title: 'Secret task title', goal: 'x' });
  planted = { app: '1', gpu: [], counts: { note: `${key} ${profile} ${user} ${host}` }, settings: { display: { home: os.homedir() } },
    hide: { home: os.homedir(), profile, user, computer: host } };
  api.noteError('EACCES'); api.noteError(`${profile}/x`);
  await api.actions.healthRun();
  const preview = await api.actions.healthReportPreview();
  const report = await api.actions.healthReport(preview.digest);
  assert.equal(preview.text, report);
  assert.match(report, /EACCES: 1/);
  for (const secret of [key, profile, user, host, 'Secret task title', 'Secret World Name']) {
    if (secret.length > 2) assert.ok(!report.toLowerCase().includes(secret.toLowerCase()), secret);
  }
});

// A desk whose world on screen can be changed, over folders that need not hold an openable harness.
function worldsDesk(t, extra = {}) {
  const profile = tempDir('health-profile-'), hub = new HarnessHub();
  t.after(() => hub.closeAll());
  const roots = { x: tempDir('world-x-'), y: tempDir('world-y-') }, on = { id: 'x' };
  const world = () => { const id = on.id; return { id, root: roots[id], open: () => hub.open(id, roots[id]) }; };
  const api = healthApi({ profile, world, worlds: () => [1, 2], programs: () => [], seal: async () => ({ checkedAt: 1 }), listen: async () => null,
    statfs: () => ({ bavail: 100, bsize: 1024 ** 3 }), clearCache: async () => {}, saveReport: async (text) => text, ...extra });
  return { profile, roots, on, api };
}
const junk = (file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.alloc(8192, 'junk')); };

test('a damaged harness.db is reported as bad, and the settings check, the repair and the report still work', async (t) => {
  const { profile, roots, api } = worldsDesk(t, { facts: async () => ({}) });
  junk(path.join(roots.x, 'harness', 'harness.db'));
  fs.writeFileSync(path.join(profile, 'display.json'), '{broken');
  const { last } = await api.actions.healthRun();
  assert.equal(check(last, 'databases').state, 'bad');
  assert.equal(check(last, 'settings').state, 'attention');
  assert.equal(check(last, 'runner').state, 'not-checked');
  assert.match(check(last, 'runner').line, /HARNESS_DB_DAMAGED/);
  assert.equal(check(last, 'disk').state, 'good');
  assert.match((await api.actions.healthRepair('set-aside-settings', true)).done, /display\.json/);
  assert.match(await api.actions.healthReport(), /Databases: bad/);
});

test('a damaged ecosystem.sqlite is found', async (t) => {
  const { roots, api } = worldsDesk(t);
  junk(path.join(roots.x, 'ecosystem.sqlite'));
  const { last } = await api.actions.healthRun();
  assert.equal(check(last, 'databases').state, 'bad');
  assert.match(check(last, 'databases').detail, /ecosystem\.sqlite: damaged/);
});

test('a database that is only locked is "not checked", not damaged', async (t) => {
  const { roots, api } = worldsDesk(t);
  const holder = new DatabaseSync(path.join(roots.x, 'mall.db'));
  t.after(() => holder.close());
  holder.exec('CREATE TABLE t(x); BEGIN EXCLUSIVE; INSERT INTO t VALUES(1)');
  const found = check((await api.actions.healthRun()).last, 'databases');
  assert.equal(found.state, 'not-checked');
  assert.match(found.detail, /mall\.db: could not be opened \(SQLite code 5\)/);
});

test('each world keeps its own result, and a switch during a run does not mix the two', async (t) => {
  const { roots, on, api } = worldsDesk(t);
  junk(path.join(roots.x, 'mall.db'));
  const running = api.actions.healthRun();
  on.id = 'y';
  assert.equal((await running).last, null, 'the other world has no run of its own');
  assert.equal(api.actions.healthState().last, null);
  assert.equal(check((await api.actions.healthRun()).last, 'databases').state, 'good');
  on.id = 'x';
  assert.equal(check(api.actions.healthState().last, 'databases').state, 'bad');
});

test('schedules of a world another process runs are not said to wait for this one', () => {
  const found = check(examine({ schedules: { enabled: 2, late: 0, dispatch: false, elsewhere: true } }), 'schedules');
  assert.equal(found.state, 'not-checked');
  assert.doesNotMatch(found.line, /Dispatch is stopped/);
});

test('a schedule held by safe mode is not said to be held by Stop All', () => {
  const found = check(examine({ schedules: { enabled: 1, late: 0, dispatch: false, elsewhere: false, safe: true } }), 'schedules');
  assert.match(found.line, /Safe mode holds agents until the app is restarted\.$/);
  assert.doesNotMatch(found.line, /Dispatch is stopped/);
});

test('the page says of a schedule what every other screen says of agents, in all four mixes', async (t) => {
  let safe = false, stopped = false;
  const { api, roots } = worldsDesk(t, { safe: () => safe, stopped: () => stopped });
  const { HarnessHub } = require('../src/harness/desktop'), hub = new HarnessHub();
  const w = hub.open('x', roots.x);
  w.harness.automation.create({ name: 'Morning', projectId: w.harness.createProject({ name: 'Garden' }).id, schedule: { daily: '09:00' }, steps: [{ id: 'a', kind: 'approval', title: 'Yes?' }] });
  w.harness.run('UPDATE workflows SET enabled=1, next_run_at=?', Date.now() + 9e6);
  hub.closeAll();
  const line = async () => check((await api.actions.healthRun()).last, 'schedules').line;
  assert.match(await line(), /on time/);
  stopped = true;
  assert.match(await line(), /Dispatch is stopped/);
  safe = true;
  assert.match(await line(), /Safe mode holds agents .* Dispatch is also stopped/);
  stopped = false;
  assert.doesNotMatch(await line(), /Dispatch/);
});

test('the Time Machine settings are among the files checked', () => {
  const { SETTINGS } = require('../src/desktop/health-api');
  assert.ok(SETTINGS.some((s) => s.name === require('../src/core/time-machine').SETTINGS && s.where === 'profile' && s.version === 1));
});


test('diagnostic preview and chosen save agree byte for byte; changes, invalid digests and switched worlds refuse before save', async t => {
  let count = 1;
  const saved = [];
  const { on, api } = worldsDesk(t, {
    facts: async () => ({ app: 'test', counts: { agents: count } }),
    saveReport: async text => { saved.push(text); return { bytes: Buffer.byteLength(text) }; },
  });
  const p = await api.actions.healthReportPreview();
  assert.match(p.text, /agents: 1/);
  assert.match(p.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(saved, []);
  assert.deepEqual(await api.actions.healthReport(p.digest), { bytes: Buffer.byteLength(p.text) });
  assert.deepEqual(saved, [p.text]);
  count = 2;
  await assert.rejects(api.actions.healthReport(p.digest), /report changed/);
  await assert.rejects(api.actions.healthReport({ text: 'attacker' }), /Preview/);
  const q = await api.actions.healthReportPreview();
  on.id = 'y';
  await assert.rejects(api.actions.healthReport(q.digest), /report changed/);
  assert.deepEqual(saved, [p.text]);
});

test('a world switch while diagnostic facts are collected refuses preview and opens no save', async t => {
  let release, saved = 0;
  const { on, api } = worldsDesk(t, {
    facts: () => new Promise(resolve => { release = resolve; }),
    saveReport: async () => { saved++; },
  });
  const pending = api.actions.healthReportPreview();
  on.id = 'y';
  release({});
  await assert.rejects(pending, /world changed/);
  assert.equal(saved, 0);
});
