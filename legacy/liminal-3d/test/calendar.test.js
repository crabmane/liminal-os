// Calendar (§83): only real records, recurring runs expanded, conflicts reported but never resolved.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { calendarEvents } = require('../src/kernel/calendar');

const DAY = 86400e3;
const T0 = Date.UTC(2027, 0, 4, 0, 0); // Monday 4 Jan 2027, 00:00 UTC

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cal-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj);
  const k = new Kernel({ dataDir: path.join(base, 'data'), findCli: () => 'x' });
  const p = k.addProject(proj);
  const daily = (title, at, extra = {}) => {
    const g = k.goals.create({ title, projectId: p.id, schedule: { every: 'day', at, tz: 'UTC' }, ...extra });
    const [h, m] = at.split(':').map(Number);
    k.db.prepare('UPDATE goals SET next_run_at = ? WHERE id = ?').run(T0 + h * 3600e3 + m * 60e3, g.id);
    return g;
  };
  return { k, p, daily, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

test('an empty install has an empty calendar, and a bad range is refused', () => {
  const { k, done } = setup();
  const c = calendarEvents(k, { from: T0, to: T0 + 7 * DAY, now: T0 });
  assert.deepEqual([c.events, c.conflicts, c.truncated], [[], [], []]);
  assert.throws(() => calendarEvents(k, { from: T0, to: T0 }), /end after the start/);
  assert.throws(() => calendarEvents(k, { from: T0, to: T0 + 401 * DAY }), /400 days/);
  done();
});

test('deadlines, expanded daily runs, agent runs and backups appear with their categories', async () => {
  const { k, p, daily, done } = setup();
  daily('Nightly check', '09:00', { deadline: T0 + 2 * DAY + 12 * 3600e3 });
  const t = k.tasks.create({ kind: 'inspect', projectId: p.id });
  for (let i = 0; i < 30 && k.tasks.running.size; i++) await k.tasks.drain();
  k.db.prepare("UPDATE tasks SET status = 'done', started_at = ?, finished_at = ? WHERE id = ?").run(T0 + 3600e3, T0 + 3700e3, t.id);
  const c = calendarEvents(k, { from: T0, to: T0 + 3 * DAY, now: T0 });
  const kinds = c.events.map((e) => `${e.kind}:${new Date(e.at).toISOString().slice(5, 16)}`);
  assert.deepEqual(kinds.filter((x) => x.startsWith('workflow')), ['workflow:01-04T09:00', 'workflow:01-05T09:00', 'workflow:01-06T09:00']);
  assert.ok(kinds.includes('milestone:01-06T12:00'), 'the deadline');
  const run = c.events.find((e) => e.kind === 'agent');
  assert.deepEqual([run.end, run.status, run.projectName], [T0 + 3700e3, 'done', 'demo']);
  assert.ok(c.events.every((e) => c.categories[e.kind] && e.privacy === 'local'), 'every item is labelled');
  assert.equal(c.events.find((e) => e.kind === 'milestone').status, 'due');
  assert.equal(calendarEvents(k, { from: T0, to: T0 + 3 * DAY, now: T0 + 5 * DAY }).events.find((e) => e.kind === 'milestone').status, 'missed');
  k.backups.create('manual');
  const now = Date.now();
  assert.equal(calendarEvents(k, { from: now - DAY, to: now + DAY }).events.filter((e) => e.kind === 'maintenance').length, 1);
  done();
});

test('a run after the deadline and two goals within 30 minutes on one project are flagged, nothing moves', () => {
  const { k, daily, done } = setup();
  const a = daily('Build', '09:00', { deadline: T0 + DAY });
  daily('Lint', '09:20');
  const before = k.db.prepare('SELECT id, next_run_at, schedule FROM goals ORDER BY id').all();
  const c = calendarEvents(k, { from: T0, to: T0 + 2 * DAY, now: T0 });
  assert.deepEqual(c.conflicts.map((x) => [x.kind, x.count]), [['overlap', 2], ['after-deadline', 1]], 'a daily clash is one entry, not one per day');
  assert.match(c.conflicts[0].text, /"Build" and "Lint" run within 30 minutes on demo/);
  assert.deepEqual(c.conflicts[1].ids, [`run-${a.id}-${T0 + DAY + 9 * 3600e3}`]);
  assert.deepEqual(k.db.prepare('SELECT id, next_run_at, schedule FROM goals ORDER BY id').all(), before, 'the calendar never reschedules');
  done();
});

test('runs before the window are skipped, a cancelled goal has none, and a long window is capped', () => {
  const { k, daily, done } = setup();
  const g = daily('Daily', '06:00');
  const c = calendarEvents(k, { from: T0 + 10 * DAY, to: T0 + 12 * DAY, now: T0 });
  assert.deepEqual(c.events.map((e) => e.at), [T0 + 10 * DAY + 6 * 3600e3, T0 + 11 * DAY + 6 * 3600e3]);
  const long = calendarEvents(k, { from: T0, to: T0 + 300 * DAY, now: T0 });
  assert.equal(long.events.length, 100);
  assert.deepEqual(long.truncated, [{ goalId: g.id, title: 'Daily', shown: 100 }]);
  k.goals.cancel(g.id);
  assert.equal(calendarEvents(k, { from: T0, to: T0 + 3 * DAY, now: T0 }).events.length, 0);
  done();
});
