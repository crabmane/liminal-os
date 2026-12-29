'use strict';
// Enterprise District, phase 4c: workflow schedules by cron expression. Times are this computer's
// local time, like the daily schedule; the tests build every date from local parts, so they hold
// in any time zone. The agent is scripted (not AI).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { parseCron, cronNext, nextRun } = require('../src/harness/automation');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const at = (y, mo, d, h = 0, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime();

test('a cron expression names minutes in local time: lists, ranges, steps, and either day rule', () => {
  // 2027-01-01 is a Friday.
  assert.equal(new Date(at(2027, 1, 1)).getDay(), 5);
  const next = (expr, ...from) => cronNext(expr, at(...from));
  assert.equal(next('0 7 * * *', 2027, 1, 1, 6, 59, 30), at(2027, 1, 1, 7, 0));
  assert.equal(next('0 7 * * *', 2027, 1, 1, 7, 0), at(2027, 1, 2, 7, 0), 'the minute it is asked in is not the next one');
  assert.equal(next('0 7 * * 1-5', 2027, 1, 1, 8, 0), at(2027, 1, 4, 7, 0), 'from Friday morning, weekdays next come on Monday');
  assert.equal(next('*/15 9-10 * * *', 2027, 1, 1, 9, 7), at(2027, 1, 1, 9, 15));
  assert.equal(next('*/15 9-10 * * *', 2027, 1, 1, 10, 45), at(2027, 1, 2, 9, 0));
  assert.equal(next('5,35 0 1 * *', 2027, 1, 1, 0, 5), at(2027, 1, 1, 0, 35));
  assert.equal(next('30 6 * * 7', 2027, 1, 1), at(2027, 1, 3, 6, 30), '7 is Sunday, as 0 is');
  assert.equal(next('30 6 * * 0', 2027, 1, 1), at(2027, 1, 3, 6, 30));
  assert.equal(next('0 12 13 * 5', 2027, 1, 1), at(2027, 1, 1, 12, 0), 'with both day fields limited, a Friday counts though it is not the 13th');
  assert.equal(next('0 12 13 * 5', 2027, 1, 9), at(2027, 1, 13, 12, 0), 'and so does the 13th though it is a Wednesday');
  // A day field that starts with * is not a limit of the either-one kind, as in cron: then a day must match both.
  assert.equal(next('0 0 */2 * 1', 2027, 1, 1), at(2027, 1, 11), 'every second day and Mondays: a Monday on an odd day, not Sunday the 3rd or Monday the 4th');
  assert.equal(next('0 0 */2 * 1', 2027, 1, 11), at(2027, 1, 25));
  assert.equal(next('0 0 13 * */2', 2027, 1, 1), at(2027, 2, 13), 'the 13th and every second weekday: a 13th that is such a day, not Saturday the 2nd');
  assert.equal(next('0 0 */2 * *', 2027, 1, 1), at(2027, 1, 3), 'alone, every second day of the month is what it says');
  assert.equal(next('0 0 1-31/2 * 1', 2027, 1, 1), at(2027, 1, 3), 'written without the star, both fields are limited and either one counts');
  assert.deepEqual([parseCron('0 0 */2 * 1').anyDom, parseCron('0 0 1-31/2 * 1').anyDom, parseCron('0 0 * * */2').anyDow], [true, false, true]);
  assert.equal(next('0 0 29 2 *', 2027, 1, 1), at(2028, 2, 29), 'a leap day is found years ahead');
  assert.equal(next('0 0 1 1 *', 2027, 1, 1, 0, 0), at(2028, 1, 1));
  assert.equal(next('10-20/5 3 * * *', 2027, 1, 1, 3, 11), at(2027, 1, 1, 3, 15));
  assert.equal(cronNext('0 0 31 2 *', at(2027, 1, 1)), null, 'a day that never comes has no next time');
  assert.equal(nextRun({ cron: '0 7 * * *' }, at(2027, 1, 1, 6)), at(2027, 1, 1, 7));
  assert.equal(parseCron('  0   7 * *  1-5 ').text, '0 7 * * 1-5');
  for (const bad of ['', '* * * *', '* * * * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 13 *', '* * * * 8', '*/0 * * * *', '5-1 * * * *', 'MON * * * *', '@daily', '1.5 * * * *', '-1 * * * *', '*-5 * * * *', 7, null, 'x'.repeat(200)])
    assert.throws(() => parseCron(bad), /cron schedule/, String(bad));
});

test('a workflow on a cron schedule starts at that minute, once, and a schedule that never comes is refused', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-cron-'));
  removeLater(dir);
  const clock = { now: at(2027, 1, 1, 6, 58) };
  const h = new Harness(dir, { now: () => clock.now }), r = new Runner(h, {});
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  const project = h.createProject({ name: 'Garden' }), bo = h.createAgent({ name: 'Bo', provider: { kind: 'scripted', script: [{ say: 'Hello.' }] } });
  const steps = [{ id: 'hold', kind: 'approval', title: 'Hold', prompt: 'Go on?' }];
  assert.throws(() => h.automation.create({ name: 'Never', projectId: project.id, steps, schedule: { cron: '0 0 31 2 *' } }), /names a day that never comes/);
  assert.throws(() => h.automation.create({ name: 'Bad', projectId: project.id, steps, schedule: { cron: '0 25 * * *' } }), /hour field of a cron schedule goes from 0 to 23/);
  assert.throws(() => h.automation.create({ name: 'Both', projectId: project.id, steps, schedule: { cron: '0 7 * * *', daily: '07:00' } }), /A schedule/);
  r.start();
  const w = h.automation.create({ name: 'Weekday start', projectId: project.id, steps, schedule: { cron: '0 7 * * 1-5' }, enabled: true });
  assert.deepEqual([w.schedule, w.nextRunAt], [{ cron: '0 7 * * 1-5' }, at(2027, 1, 1, 7, 0)]);
  r.schedule();
  assert.equal(h.automation.runs().length, 0, 'nothing starts before its minute');
  clock.now = at(2027, 1, 1, 7, 0, 20);
  r.schedule(); r.schedule();
  const runs = h.automation.runs();
  assert.deepEqual(runs.map((x) => [x.trigger, x.status]), [['schedule', 'waiting']], 'one run, started by the schedule');
  assert.equal(h.automation.get(w.id).nextRunAt, at(2027, 1, 4, 7, 0), 'the next one is Monday, not Saturday');
  void bo;
});

test('the command line sets a cron schedule and refuses a bad one', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-cron-cli-'));
  removeLater(dir);
  const cli = async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, text: lines.join('\n') }; };
  const script = path.join(dir, 'bo.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Hello.' }]));
  assert.equal((await cli('agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', script)).code, 0);
  assert.equal((await cli('project', 'add', '--name', 'Atlas')).code, 0);
  assert.equal((await cli('workflow', 'new', '--template', 'daily-digest', '--project', 'atlas', '--agent', 'bo', '--name', 'Digest')).code, 0);
  assert.match((await cli('workflow', 'schedule', 'Digest', '--cron', '30 6 * * 1-5')).text, /“Digest” runs cron 30 6 \* \* 1-5/);
  assert.match((await cli('workflow', 'list')).text, /Digest\s+off\s+.*cron 30 6 \* \* 1-5/);
  await assert.rejects(cli('workflow', 'schedule', 'Digest', '--cron', '30 6 * *'), /five fields/);
  await assert.rejects(cli('workflow', 'schedule', 'Digest', '--cron', '0 0 30 2 *'), /never comes/);
  assert.match((await cli('workflow', 'schedule', 'Digest', '--none')).text, /“Digest” runs by hand/);
});
