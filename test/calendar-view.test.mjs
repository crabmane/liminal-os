import test from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, dayKey, byDay } from '../src/renderer/calendar.js';

test('the month grid is six Monday-first weeks that contain the whole month', () => {
  const g = monthGrid(2027, 1); // February 2027 starts on a Monday
  assert.equal(g.days.length, 42);
  assert.deepEqual([g.days[0].getDate(), g.days[0].getMonth()], [1, 1]);
  assert.ok(g.days.every((d) => d.getDay() === [1, 2, 3, 4, 5, 6, 0][g.days.indexOf(d) % 7]));
  const m = monthGrid(2026, 2); // March 2026 starts on a Sunday: the grid starts the Monday before
  assert.deepEqual([m.days[0].getDate(), m.days[0].getMonth(), m.days[6].getDate()], [23, 1, 1]);
  assert.equal(m.to, new Date(2026, 3, 6).getTime());
  assert.equal(new Set(m.days.map((d) => dayKey(d.getTime()))).size, 42, 'no day is repeated or skipped across a DST change');
});

test('events are grouped by local day, and hidden categories are left out', () => {
  const a = new Date(2027, 0, 5, 9).getTime(), b = new Date(2027, 0, 5, 23, 30).getTime(), c = new Date(2027, 0, 6, 0, 10).getTime();
  const ev = [{ at: a, kind: 'workflow' }, { at: b, kind: 'agent' }, { at: c, kind: 'milestone' }];
  const all = byDay(ev);
  assert.deepEqual([...all.keys()], ['2027-1-5', '2027-1-6']);
  assert.equal(all.get('2027-1-5').length, 2);
  assert.deepEqual([...byDay(ev, new Set(['agent', 'milestone'])).values()].flat().map((e) => e.kind), ['workflow']);
});

test('week and day ranges, stepping, and all-day items first', async () => {
  const { weekGrid, dayGrid, step, dayOrder } = await import('../src/renderer/calendar.js');
  const w = weekGrid(new Date(2027, 0, 7, 15)); // a Thursday
  assert.deepEqual(w.days.map((d) => d.getDate()), [4, 5, 6, 7, 8, 9, 10]);
  assert.equal(w.to, new Date(2027, 0, 11).getTime());
  const d = dayGrid(new Date(2027, 0, 7, 15));
  assert.deepEqual([d.from, d.to], [new Date(2027, 0, 7).getTime(), new Date(2027, 0, 8).getTime()]);
  assert.equal(step('Week', new Date(2027, 0, 7), -1).getDate(), 31);
  assert.equal(step('Day', new Date(2027, 0, 31), 1).getMonth(), 1);
  assert.deepEqual([step('Month', new Date(2027, 0, 31), 1).getMonth(), step('Agenda', new Date(2027, 0, 31), 1).getDate()], [1, 1]);
  assert.deepEqual(dayOrder([{ at: 5 }, { at: 9, allDay: true }, { at: 1 }]).map((e) => e.at), [9, 1, 5]);
});
