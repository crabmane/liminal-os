'use strict';
// M4: construction storage, the Server Room's measurements and recorded token totals.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LayoutStore } = require('../src/core/layout');
const { ConstructionStore, MAX_BUILDINGS } = require('../src/core/construction');
const { machineTelemetry } = require('../src/core/telemetry');
const { HarnessHub } = require('../src/harness/desktop');
const { removeLater } = require('./tempdir');

const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-build-')); removeLater(d); return d; };

test('one building per generated wing, saved per seed, refused where there is no plot', (t) => {
  const dir = temp(t);
  let layout = new LayoutStore(dir), build = new ConstructionStore(layout);
  const seed = layout.current().seed;
  assert.deepEqual(build.catalog().map(c => c.kind), ['command_office', 'hr_department', 'approval_desk', 'project_lab', 'server_room', 'workflow_hall', 'automation_plant', 'engineering_lab', 'plugin_store', 'relay_tower', 'commons']);
  const room = build.build(seed, [1, 0], { kind: 'server_room' }, { now: () => '2026-12-15T00:00:00.000Z' });
  assert.match(room.claim.revision,/^[0-9a-f-]{36}$/);
  assert.deepEqual(room, { cx: 1, cy: 0, kind: 'server_room', label: 'Server Room', opens: 'server', projectId: null, builtAt: '2026-12-15T00:00:00.000Z',claim:{departmentId:null,revision:room.claim.revision} });
  assert.throws(() => build.build(seed, [1, 0], { kind: 'commons' }), /already has a Server Room/);
  assert.throws(() => build.build(seed, [0, 0], { kind: 'commons' }), /hub has no building plot/);
  assert.throws(() => build.build(seed, [-1, 1], { kind: 'commons' }), /Crew Neighborhood has no building plots/);
  assert.throws(() => build.build(seed, [-1, 0], { kind: 'commons' }), /generated wing/);
  assert.throws(() => build.build(seed, [1, 1], { kind: 'casino' }), /from the list/);
  assert.throws(() => build.build(seed, [1, 1], { kind: 'project_lab' }), /agent project/);
  assert.throws(() => build.build(seed, [1, 1], { kind: 'project_lab', projectId: 'p1' }, { projectExists: () => false }), /agent project/);
  const lab = build.build(seed, [1, 1], { kind: 'project_lab', projectId: 'p1' }, { projectExists: (id) => id === 'p1' });
  assert.equal(lab.projectId, 'p1');
  assert.equal(build.build(seed, [2, 0], { kind: 'commons', projectId: 'ignored' }).projectId, null, 'only a lab keeps a project');
  assert.throws(() => build.build('other-seed', [3, 0], { kind: 'commons' }), /seed changed/);
  assert.throws(() => build.demolish(seed, [5, 5]), /no building/);
  assert.deepEqual(build.demolish(seed, [2, 0]), { cx: 2, cy: 0, kind: 'commons' });
  layout.close();
  // Reopened from disk: what was built is still there; untouched wings store nothing.
  layout = new LayoutStore(dir); build = new ConstructionStore(layout);
  assert.deepEqual(build.list(seed).map(b => [b.cx, b.cy, b.kind]), [[1, 0, 'server_room'], [1, 1, 'project_lab']]);
  assert.equal(layout.db.prepare('SELECT COUNT(*) AS n FROM building').get().n, 2);
  // A new passage seed is a new station: its wings start empty, the old seed's buildings stay saved.
  layout.seed('moonbean');
  assert.deepEqual(build.list('moonbean'), []);
  layout.seed(seed);
  assert.equal(build.list(seed).length, 2);
  for (let i = 0; build.list(seed).length < MAX_BUILDINGS; i++) build.build(seed, [10 + i, 3], { kind: 'commons' });
  assert.throws(() => build.build(seed, [9, 9], { kind: 'commons' }), /64 buildings/);
  layout.close();
});

test('the Server Room reports measured numbers and says what the platform does not report', () => {
  const fakeOs = (platform) => ({ platform: () => platform, arch: () => 'x64', cpus: () => new Array(16), totalmem: () => 32 * 1048576 * 1024,
    freemem: () => 8 * 1048576 * 1024, loadavg: () => [1.234, 0.5, 0.25], uptime: () => 7200 });
  const v = machineTelemetry({ os: fakeOs('linux'), now: 0, harness: { tasks: 1 },
    metrics: [{ type: 'Browser', cpu: { percentCPUUsage: 1.26 }, memory: { workingSetSize: 102400 } }, { type: 'GPU', memory: { workingSetSize: 51200 } }] });
  assert.deepEqual(v.system, { platform: 'linux', arch: 'x64', cpus: 16, totalMB: 32768, freeMB: 8192, load: [1.23, 0.5, 0.25], uptimeHours: 2 });
  assert.deepEqual(v.app, { processes: [{ type: 'Browser', cpu: 1.3, memoryMB: 100 }, { type: 'GPU', cpu: 0, memoryMB: 50 }], memoryMB: 150 });
  assert.equal(v.measuredAt, '1970-01-01T00:00:00.000Z');
  assert.deepEqual(v.harness, { tasks: 1 });
  assert.equal(machineTelemetry({ os: fakeOs('win32') }).system.load, null, 'Windows has no load average');
});

test('recorded token totals come from the tasks the providers reported on', (t) => {
  const root = temp(t);
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => hub.closeAll());
  assert.deepEqual(hub.usage('w', root, { paused: true }), { tasks: 0, calls: 0, tokensIn: 0, tokensOut: 0, estimated: false, modelSeconds: 0 });
  const { harness } = hub.open('w', root);
  const project = harness.createProject({ name: 'Lab' });
  const agent = harness.createAgent({ name: 'Rivet', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const a = harness.createTask({ projectId: project.id, agentId: agent.id, title: 'A', goal: 'g' });
  const b = harness.createTask({ projectId: project.id, agentId: agent.id, title: 'B', goal: 'g' });
  const model = { ...agent, provider: { kind: 'ollama', model: 'm' } };
  const step = (task, who, input, output, ms, estimated = false) => harness.recordStep(task.id, who, { text: 'ok', toolCalls: [], usage: { input, output, estimated } }, ms);
  step(a, model, 120, 30, 1500);
  step(b, model, 80, 20, 500, true);
  step(b, agent, 0, 0, 7000); // a scripted (not AI) step is no model time
  harness.addUsage(a.id, { ms: 9000 }); // neither is a tool that ran
  assert.deepEqual(hub.usage('w', root), { tasks: 2, calls: 2, tokensIn: 200, tokensOut: 50, estimated: true, modelSeconds: 2 });
});

test('buildings are put up, taken down and refused as the evidence shared with the Godot edition says', (t) => {
  const { seed, labels, elsewhere, steps, wings } = require('../editions/godot/tests/fixtures/building-parity.json');
  const layout = new LayoutStore(temp(t)), store = new ConstructionStore(layout);
  assert.deepEqual([layout.current().seed, steps.length, Object.keys(wings).length], [seed, 288, MAX_BUILDINGS]);
  assert.deepEqual(store.catalog().filter(c => !Object.hasOwn(labels, c.kind)).map(c => c.label), elsewhere);
  for (const [kind, label] of Object.entries(labels)) assert.equal(store.catalog().find(c => c.kind === kind).label, label);
  for (const [index, [act, x, y, kind, error, count]] of steps.entries()) {
    let said = null;
    try { if (act === 'build') store.build(seed, [x, y], { kind }); else store.demolish(seed, [x, y]); } catch (e) { said = e.message; }
    assert.deepEqual([said, store.list(seed).length], [error, count], 'step ' + index);
  }
  assert.deepEqual(Object.fromEntries(store.list(seed).map(b => [b.cx + ',' + b.cy, b.kind])), wings);
  layout.close();
});
