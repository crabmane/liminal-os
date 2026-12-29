'use strict';
// Enterprise District, phase 6b: whose days the Ledger counts. An entry's day, "today" and "this
// month" are days of this computer's calendar. Only the model-cost estimate counts recorded calls
// by the day in UTC, and the command line says which is which. Every clock and zone here is set by
// the test, so the file holds wherever and whenever it runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const D = (y, m, d) => Date.UTC(y, m - 1, d);
function folder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-days-'));
  removeLater(dir);
  return dir;
}
function zone(t, name) {
  const before = process.env.TZ;
  process.env.TZ = name;
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
}
// A world in one time zone with its clock held at one moment, and one model call recorded then.
function at(t, tz, now) {
  zone(t, tz);
  const h = new Harness(folder(), { now: () => now });
  t.after(() => { try { h.close(); } catch {} });
  h.events.append('step.model', { seq: 1, provider: 'ollama', model: 'qwen3:8b', tokensIn: 1000000, tokensOut: 0, estimated: false, ms: 5, toolCalls: 0 });
  return h.ledger;
}
const calls = (c) => c.models.map((m) => [m.model, m.calls]);

test('the command line says whose days it shows: a range is given as its days and nothing else, and only the model-cost estimate speaks of UTC', async () => {
  const dir = folder();
  const cli = async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, lines, text: lines.join('\n') }; };
  const january = ['--from', '2027-01-01', '--to', '2027-01-31'];
  await cli('ledger', 'add', '--kind', 'expense', '--amount', '5', '--currency', 'EUR', '--category', 'post', '--day', '2027-01-05');

  const list = await cli('ledger', 'list', ...january);
  assert.equal(list.lines[0], 'Entries from 2027-01-01 to 2027-01-31');
  assert.match(list.text, /2027-01-05  expense\s+5\.00 EUR  post/);
  const summary = await cli('ledger', 'summary', ...january);
  assert.equal(summary.lines[0], 'From 2027-01-01 to 2027-01-31. Currencies are never added together.');
  assert.doesNotMatch(list.text + summary.text, /UTC/, 'an entry\'s day is a day of this computer\'s calendar');
  const costs = await cli('ledger', 'costs', ...january);
  assert.equal(costs.lines[0], 'Model calls recorded from 2027-01-01 to 2027-01-31, counted by UTC day');

  const help = (await cli('help')).text.split('\n').filter((line) => /^\s+ledger |\[--project N\] \[--department N\] \[--agent N\]\s+your own record/.test(line)).join('\n');
  assert.match(help, /entries of a range of days \(default: this month on this computer's calendar\)/);
  assert.match(help, /your own record, dated today here unless you give a day; nothing is paid or charged/);
  assert.match(help, /recorded tokens times your prices \(an estimate; calls are counted by UTC day\)/);
  assert.equal(help.match(/UTC/g).length, 1, 'UTC is said once, of the model-cost estimate');
});

test('far east of Greenwich in the first hours of a new year, today and this month are the new year\'s, and a model call made then is counted in the UTC day it was made', (t) => {
  // Two in the morning of 1 January 2027 on Kiritimati (UTC+14) is noon of 31 December 2026 in UTC.
  const l = at(t, 'Pacific/Kiritimati', Date.UTC(2026, 11, 31, 12));
  assert.equal(l.add({ kind: 'expense', amount: 500, currency: 'EUR' }).day, D(2027, 1, 1), 'dated today, here');
  const month = l.list();
  assert.deepEqual([month.from, month.to, month.total], [D(2027, 1, 1), D(2027, 1, 31), 1], 'this month is January here');
  const here = l.modelCosts();
  assert.deepEqual([here.from, here.to, calls(here)], [D(2027, 1, 1), D(2027, 1, 31), []], 'the call is not in January: by UTC it was made on 31 December');
  assert.deepEqual(calls(l.modelCosts({ from: D(2026, 12, 31), to: D(2026, 12, 31) })), [['qwen3:8b', 1]]);
});

test('far west of Greenwich on the last evening of a month, today and this month are still that month\'s, and a model call made then is counted in the next UTC day', (t) => {
  // Six in the evening of 31 January 2027 at UTC-12 is six in the morning of 1 February in UTC.
  const l = at(t, 'Etc/GMT+12', Date.UTC(2027, 1, 1, 6));
  assert.equal(l.add({ kind: 'expense', amount: 500, currency: 'EUR' }).day, D(2027, 1, 31), 'dated today, here');
  const month = l.list();
  assert.deepEqual([month.from, month.to, month.total], [D(2027, 1, 1), D(2027, 1, 31), 1], 'this month is January here');
  assert.deepEqual(calls(l.modelCosts()), [], 'the call is not in January: by UTC it was made on 1 February');
  assert.deepEqual(calls(l.modelCosts({ from: D(2027, 2, 1), to: D(2027, 2, 1) })), [['qwen3:8b', 1]]);
});
