'use strict';
// Enterprise District: what depends on this computer's own clock, tried in named time zones. A
// cron schedule through the hour that comes twice when the clock is set back, and through the
// hour it skips; and a contact's follow-up day, which is due from the start of that day here.
// Each test sets the time zone it speaks of (Node reads TZ again when it is set) and puts the
// old one back. The agent is scripted (not AI).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { cronNext, nextRun } = require('../src/harness/automation');
const { removeLater } = require('./tempdir');

function zone(t, name) {
  const before = process.env.TZ;
  process.env.TZ = name;
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
}
const utc = (text) => Date.parse(text + 'Z');
const MIN = 60000, HOUR = 60 * MIN;

test('in the hour that comes twice, a cron schedule never names a time already gone, and a fixed time is met once', (t) => {
  zone(t, 'America/Chicago');
  // Sunday 7 November 2027: 02:00 CDT becomes 01:00 CST, so 01:00 to 01:59 comes twice.
  const first = utc('2027-11-07T06:10:00'), second = utc('2027-11-07T07:10:00');
  assert.deepEqual([new Date(first).getHours(), new Date(second).getHours(), new Date(first).getTimezoneOffset(), new Date(second).getTimezoneOffset()], [1, 1, 300, 360]);

  // Asked in the first pass: the time is ahead, in this pass.
  assert.equal(cronNext('30 1 * * *', first), first + 20 * MIN);
  assert.equal(cronNext('*/15 * * * *', first), first + 5 * MIN);
  // Asked in the second pass: 01:30 was met in the first, so the next one is tomorrow.
  assert.equal(cronNext('30 1 * * *', second), utc('2027-11-08T07:30:00'));
  // A schedule for every hour goes on through the second pass, a quarter at a time.
  assert.equal(cronNext('*/15 * * * *', second), second + 5 * MIN);
  assert.equal(cronNext('15 * * * *', second), second + 5 * MIN);
  assert.equal(cronNext('*/15 * * * *', second + 40 * MIN), utc('2027-11-07T08:00:00'), 'after the last quarter of the second pass comes 02:00');
  // Later the same day nothing is odd.
  assert.equal(cronNext('0 7 * * *', second), utc('2027-11-07T13:00:00'));
  // Stepping from one firing to the next through the change: always later, never twice the same instant.
  let now = utc('2027-11-07T05:20:00');
  const seen = [];
  for (let i = 0; i < 8; i++) { const next = cronNext('*/30 * * * *', now); assert.ok(next > now, new Date(now).toString()); seen.push((next - utc('2027-11-07T05:00:00')) / MIN); now = next; }
  assert.deepEqual(seen, [30, 60, 90, 120, 150, 180, 210, 240], 'every half hour of real time, both passes of the hour included');
  for (const expr of ['30 1 * * *', '*/15 * * * *', '0 * * * *', '59 1 * * *', '0 1 7 11 *'])
    for (let at = utc('2027-11-07T05:00:00'); at <= utc('2027-11-07T09:00:00'); at += 7 * MIN) assert.ok(cronNext(expr, at) > at, `${expr} asked at ${new Date(at).toString()}`);

  // The daily schedule holds too.
  assert.equal(nextRun({ daily: '01:30' }, second), utc('2027-11-08T07:30:00'));
  assert.ok(nextRun({ daily: '01:30' }, first) > first);

  // The hour the clock skips (14 March 2027, 02:00 to 02:59) is not a time that day.
  assert.equal(cronNext('30 2 * * *', utc('2027-03-14T06:00:00')), utc('2027-03-15T07:30:00'));
  assert.equal(cronNext('*/30 * * * *', utc('2027-03-14T07:40:00')), utc('2027-03-14T08:00:00'), '01:40 CST is followed by 03:00 CDT');
});

test('the same holds east of Greenwich', (t) => {
  zone(t, 'Europe/Berlin');
  // Sunday 31 October 2027: 03:00 CEST becomes 02:00 CET.
  const second = utc('2027-10-31T01:10:00');
  assert.deepEqual([new Date(second).getHours(), new Date(second).getTimezoneOffset()], [2, -60]);
  assert.equal(cronNext('30 2 * * *', second), utc('2027-11-01T01:30:00'));
  assert.equal(cronNext('30 2 * * *', second - HOUR), second - HOUR + 20 * MIN);
  assert.equal(cronNext('*/20 * * * *', second), second + 10 * MIN);
});

test('a workflow made or missed inside the repeated hour starts once, not on every tick', (t) => {
  zone(t, 'America/Chicago');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-clock-'));
  removeLater(dir);
  const clock = { now: utc('2027-11-06T17:00:00') }; // Saturday noon, the day before
  const h = new Harness(dir, { now: () => clock.now }), r = new Runner(h, {});
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  const project = h.createProject({ name: 'Garden' });
  h.createAgent({ name: 'Bo', provider: { kind: 'scripted', script: [{ say: 'Hello.' }] } });
  const steps = [{ id: 'hold', kind: 'approval', title: 'Hold', prompt: 'Go on?' }];
  r.start();
  const fixed = h.automation.create({ name: 'Night count', projectId: project.id, steps, schedule: { cron: '30 1 * * *' }, enabled: true });
  assert.equal(fixed.nextRunAt, utc('2027-11-07T06:30:00'), '01:30 in the first pass');
  const runs = () => h.automation.runs().filter((x) => x.workflowId === fixed.id);
  const skipped = () => h.events.list({ limit: 1000 }).filter((e) => e.type === 'workflow.skipped').length;

  // The colony was closed through the first pass. It opens at 01:40 in the second: the missed
  // run starts once, late, and the next one is tomorrow.
  clock.now = utc('2027-11-07T07:40:00');
  r.schedule();
  assert.deepEqual(runs().map((x) => [x.trigger, x.status]), [['schedule', 'waiting']]);
  assert.equal(h.automation.get(fixed.id).nextRunAt, utc('2027-11-08T07:30:00'));
  // With that run ended, later ticks of the second pass start nothing more and log nothing.
  h.automation.cancel(runs()[0].id);
  for (const minute of [41, 45, 50, 59]) { clock.now = utc('2027-11-07T07:00:00') + minute * MIN; r.schedule(); r.schedule(); }
  assert.deepEqual([runs().length, skipped()], [1, 0]);

  // A workflow made inside the second pass waits for a time that is still ahead.
  clock.now = utc('2027-11-07T07:10:00');
  const made = h.automation.create({ name: 'Made at ten past', projectId: project.id, steps, schedule: { cron: '30 1 * * *' }, enabled: true });
  assert.equal(made.nextRunAt, utc('2027-11-08T07:30:00'));
  r.schedule(); r.schedule();
  assert.equal(h.automation.runs().filter((x) => x.workflowId === made.id).length, 0);
});

test('a follow-up is due from the start of its day on this computer, west and east of Greenwich', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-clock-crm-'));
  removeLater(dir);
  const clock = { now: 0 };
  const h = new Harness(dir, { now: () => clock.now });
  t.after(() => { try { h.close(); } catch {} });
  const c = h.crm;
  clock.now = utc('2027-03-01T12:00:00');
  const m = c.add({ name: 'Mara Voss', followUpAt: Date.UTC(2027, 2, 31) });
  const due = () => [c.get(m.id).due, c.summary().due, c.list({ due: true }).total];

  zone(t, 'America/Chicago');
  clock.now = utc('2027-03-31T00:30:00'); // Tuesday 30 March, 19:30 in Chicago
  assert.equal(new Date(clock.now).getDate(), 30);
  assert.deepEqual(due(), [false, 0, 0], 'the evening before is not the day');
  clock.now = utc('2027-03-31T05:05:00'); // Wednesday 31 March, 00:05 in Chicago
  assert.deepEqual(due(), [true, 1, 1]);

  process.env.TZ = 'Asia/Tokyo';
  clock.now = utc('2027-03-30T14:55:00'); // Tuesday 30 March, 23:55 in Tokyo
  assert.deepEqual(due(), [false, 0, 0]);
  clock.now = utc('2027-03-30T15:05:00'); // Wednesday 31 March, 00:05 in Tokyo
  assert.equal(new Date(clock.now).getDate(), 31);
  assert.deepEqual(due(), [true, 1, 1], 'due from the first minutes of the day, not hours into it');
});

test('the Ledger dates by this computer\'s calendar: a new entry, a recurring item that falls due, and "this month"', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-clock-ledger-'));
  removeLater(dir);
  const clock = { now: 0 };
  const h = new Harness(dir, { now: () => clock.now });
  t.after(() => { try { h.close(); } catch {} });
  const l = h.ledger, base = { kind: 'expense', amount: 1999, currency: 'EUR' };
  const D = (y, m, d) => Date.UTC(y, m - 1, d);

  zone(t, 'America/Chicago');
  clock.now = utc('2027-01-31T00:30:00'); // Saturday 30 January, 18:30 in Chicago
  assert.equal(new Date(clock.now).getDate(), 30);
  assert.equal(l.add(base).day, D(2027, 1, 30), 'an entry made this evening is dated today here, not tomorrow');
  const rent = l.addRecurring({ ...base, amount: 120000, category: 'rent', every: 'month', nextDay: D(2027, 1, 31) });
  assert.equal(rent.due, false, 'the evening before is not the day');
  assert.throws(() => l.post(rent.id, rent.revision), /not due yet/);
  clock.now = utc('2027-01-31T06:05:00'); // Sunday 31 January, 00:05 in Chicago
  assert.equal(l.recurring().find((x) => x.id === rent.id).due, true);
  assert.equal(l.post(rent.id, rent.revision).entry.day, D(2027, 1, 31));
  // "This month" is January for as long as it is January here.
  clock.now = utc('2027-02-01T01:30:00'); // Sunday 31 January, 19:30 in Chicago
  assert.deepEqual(l.range(), { from: D(2027, 1, 1), to: D(2027, 1, 31) });
  assert.equal(l.list().total, 2);

  process.env.TZ = 'Asia/Tokyo';
  clock.now = utc('2027-02-28T15:05:00'); // Monday 1 March, 00:05 in Tokyo
  assert.deepEqual([l.add(base).day, l.range()], [D(2027, 3, 1), { from: D(2027, 3, 1), to: D(2027, 3, 31) }]);
});
