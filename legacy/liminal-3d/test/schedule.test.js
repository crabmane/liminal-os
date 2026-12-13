// Recurring schedules keep local wall-clock time across daylight saving, in the user's IANA zone.
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSchedule, nextRun, describeSchedule, localToUtc } = require('../src/kernel/schedule');

const iso = (t) => new Date(t).toISOString();

test('daily at 09:00 London stays 09:00 local across the spring change', () => {
  const s = validateSchedule({ every: 'day', at: '09:00', tz: 'Europe/London' });
  const before = Date.UTC(2026, 2, 28, 12, 0); // Sat 28 Mar 2026, GMT
  const a = nextRun(s, before);
  assert.equal(iso(a), '2026-03-29T08:00:00.000Z', 'Sunday 09:00 BST = 08:00 UTC');
  assert.equal(iso(nextRun(s, a)), '2026-03-30T08:00:00.000Z');
  assert.equal(iso(nextRun(s, Date.UTC(2026, 2, 27, 8, 59))), '2026-03-27T09:00:00.000Z', 'same day, still GMT');
});

test('weekly picks the right weekday, never the same instant twice', () => {
  const s = validateSchedule({ every: 'week', weekday: 1, at: '07:30', tz: 'America/New_York' });
  const mon = nextRun(s, Date.UTC(2026, 11, 7, 12, 31)); // Mon 7 Dec 2026, 07:31 EST: just missed
  assert.equal(iso(mon), '2026-12-14T12:30:00.000Z');
  assert.equal(new Date(mon).getUTCDay(), 1);
  assert.equal(iso(nextRun(s, mon)), '2026-12-21T12:30:00.000Z');
});

test('a time inside the spring-forward gap runs at the first real instant after it', () => {
  const t = localToUtc(2026, 2, 29, 1, 30, 'Europe/London'); // 01:30 does not exist that night
  assert.equal(iso(t), '2026-03-29T01:30:00.000Z', 'shown locally as 02:30 BST');
});

test('every N hours, validation and descriptions', () => {
  const s = validateSchedule({ every: 'hours', hours: 6 });
  assert.equal(nextRun(s, 1000), 1000 + 6 * 3600e3);
  assert.equal(validateSchedule(null), null);
  assert.throws(() => validateSchedule({ every: 'day', at: '25:00', tz: 'UTC' }), /HH:MM/);
  assert.throws(() => validateSchedule({ every: 'day', at: '09:00', tz: 'Mars/Olympus' }), /time zone/);
  assert.throws(() => validateSchedule({ every: 'week', at: '09:00', tz: 'UTC' }), /weekday/);
  assert.throws(() => validateSchedule({ every: 'hours', hours: 0 }), /1–168/);
  assert.throws(() => validateSchedule({ every: 'minute' }), /daily, weekly/);
  assert.equal(describeSchedule(validateSchedule({ every: 'week', weekday: 5, at: '17:00', tz: 'UTC' })), 'every Friday at 17:00 (UTC)');
});
