const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { notificationFor, inQuietHours } = require('../src/main/notify');

const at = (h) => new Date(2026, 0, 1, h, 30);

test('quiet hours work within a day and across midnight', () => {
  assert.equal(inQuietHours('', at(3)), false);
  assert.equal(inQuietHours('22-7', at(23)), true);
  assert.equal(inQuietHours('22-7', at(3)), true);
  assert.equal(inQuietHours('22-7', at(7)), false);
  assert.equal(inQuietHours('22-7', at(12)), false);
  assert.equal(inQuietHours('9-17', at(12)), true);
  assert.equal(inQuietHours('9-17', at(18)), false);
  assert.equal(inQuietHours('25-3', at(1)), false);
  assert.equal(inQuietHours('5-5', at(5)), false);
});

test('only the events that matter become notifications', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-n-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj);
  const k = new Kernel({ dataDir: path.join(base, 'data'), runCli: async () => ({ is_error: false, result: '{"action":"answer","text":"All good"}', usage: {} }), findCli: () => 'x' });
  const p = k.addProject(proj);
  const seen = [];
  k.onEvent((e) => { const n = notificationFor(e, k); if (n) seen.push(n); });

  k.tasks.create({ kind: 'agent', projectId: p.id, options: { goal: 'Say hi' } });
  await k.tasks.drain();
  assert.equal(seen.length, 1);
  assert.match(seen[0].title, /Claude finished/);
  assert.match(seen[0].body, /All good/);

  await k.broker.invoke({ projectId: p.id }, 'fs.write', { path: 'a.txt', content: 'x' });
  assert.match(seen.at(-1).title, /approval needed/);

  const g = k.goals.create({ title: 'Ship it', projectId: p.id });
  k.goals.plan(g.id, { steps: ['one'] }); // the verify step makes no tool call → blocked
  for (let i = 0; i < 10 && k.tasks.running.size; i++) await k.tasks.drain();
  assert.equal(seen.filter((n) => /Claude finished/.test(n.title)).length, 1, 'goal steps do not notify one by one');
  assert.match(seen.at(-1).title, /goal blocked/);
  assert.match(seen.at(-1).body, /Ship it/);

  assert.equal(notificationFor({ type: 'task.done', taskId: 9999 }, k), null);
  assert.equal(notificationFor({ type: 'settings.changed', data: {} }, k), null);
  k.setSetting('quietHours', '22-7');
  assert.throws(() => k.setSetting('quietHours', 'nightly'));
  assert.throws(() => k.setSetting('startWithWindows', 'yes'));
  k.close();
  fs.rmSync(base, { recursive: true, force: true });
});

test('deadline reminders and held scheduled runs become notifications', () => {
  const k = { goals: { get: () => ({ title: 'Ship it', status: 'active' }) } };
  assert.deepEqual(notificationFor({ type: 'goal.deadline', data: { goalId: 1, stage: 'soon' } }, k), { title: 'LIMINAL OS · deadline tomorrow', body: 'Ship it (active)' });
  assert.equal(notificationFor({ type: 'goal.deadline', data: { goalId: 1, stage: 'overdue' } }, k).title, 'LIMINAL OS · deadline passed');
  assert.match(notificationFor({ type: 'goal.held', data: { goalId: 1 } }, k).body, /autonomy level 4/);
});
