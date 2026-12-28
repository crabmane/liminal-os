'use strict';
// Enterprise District, phase 6b: the Ledger. The owner's own record of money in and out, items
// that come round and are never posted by themselves, and an estimate of model cost that is
// recorded tokens times a price the owner wrote. Nothing here moves money.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { later, LIMITS, STALE, DAY } = require('../src/harness/ledger');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const D = (y, m, d) => Date.UTC(y, m - 1, d);

function world(t, at = Date.UTC(2027, 0, 31, 12)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-ledger-'));
  removeLater(dir);
  const clock = { at };
  const h = new Harness(dir, { now: () => clock.at });
  t.after(() => { try { h.close(); } catch {} });
  const events = (type) => h.events.list({ limit: 1000 }).filter((e) => e.type === type);
  return { dir, h, clock, events };
}

test('an entry is the owner\'s record: checked, dated, changed with its revision, summed per currency and never across them', (t) => {
  const { h, events } = world(t);
  const l = h.ledger;
  const charts = h.createProject({ name: 'Charts' }), dept = h.createDepartment({ name: 'Sales' });
  const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Hello.' }] } });

  const base = { kind: 'expense', amount: 1999, currency: 'EUR' };
  assert.throws(() => l.add({ ...base, kind: 'gift' }), /An entry is one of: revenue, expense/);
  for (const amount of [0, -5, 12.5, '1999', LIMITS.amount + 1]) assert.throws(() => l.add({ ...base, amount }), /whole number of hundredths, above 0/);
  assert.throws(() => l.add({ ...base, currency: 'eur' }), /three capital letters/);
  assert.throws(() => l.add({ ...base, day: D(2027, 1, 3) + 5 }), /Give the day as a date/);
  assert.throws(() => l.add({ ...base, projectId: 'nowhere' }), /Choose a project of this organization, or none/);
  assert.throws(() => l.add({ ...base, memo: 'two\nlines' }), /memo is one line/);
  assert.throws(() => l.add({ ...base, paid: true }), /has no field “paid”/);
  assert.equal(l.list().total, 0);

  const sale = l.add({ kind: 'revenue', amount: 250000, currency: 'EUR', category: 'sales', memo: 'Harbour Charts order', projectId: charts.id, departmentId: dept.id, agentId: ada.id });
  assert.deepEqual([sale.day, sale.projectName, sale.departmentName, sale.agentName, sale.revision], [D(2027, 1, 31), 'Charts', 'Sales', 'Ada', 1], 'the day defaults to today');
  const host = l.add({ ...base, category: 'hosting', day: D(2027, 1, 15) });
  l.add({ kind: 'expense', amount: 500, currency: 'USD', category: 'tools', day: D(2027, 1, 3) });
  l.add({ kind: 'expense', amount: 700, currency: 'EUR', category: 'hosting', day: D(2026, 12, 31) }); // last month

  assert.throws(() => l.update(host.id, { amount: 2099 }, 9), new RegExp(STALE));
  assert.equal(l.update(host.id, { amount: 1999 }, host.revision).revision, 1, 'an unchanged save changes nothing');
  const changed = l.update(host.id, { amount: 2099, departmentId: dept.id }, host.revision);
  assert.deepEqual([changed.amount, changed.departmentName, changed.revision, changed.day], [2099, 'Sales', 2, D(2027, 1, 15)]);
  assert.throws(() => l.update(host.id, { kind: 'revenue' }, changed.revision), /has no field “kind”/);

  // This month by default. One line per currency; nothing is converted or added across them.
  const s = l.summary();
  assert.deepEqual([s.from, s.to], [D(2027, 1, 1), D(2027, 1, 31)]);
  assert.deepEqual(s.totals, [{ currency: 'EUR', revenue: 250000, expense: 2099, net: 247901, entries: 2 }, { currency: 'USD', revenue: 0, expense: 500, net: -500, entries: 1 }]);
  assert.deepEqual(s.byCategory.map((x) => [x.currency, x.name, x.revenue, x.expense]), [['EUR', 'hosting', 0, 2099], ['EUR', 'sales', 250000, 0], ['USD', 'tools', 0, 500]]);
  assert.deepEqual([s.byProject.map((x) => [x.name, x.revenue]), s.byDepartment.map((x) => [x.name, x.revenue, x.expense]), s.byAgent.map((x) => x.name)], [[['Charts', 250000]], [['Sales', 250000, 2099]], ['Ada']]);
  assert.deepEqual(l.summary({ from: D(2026, 12, 1), to: D(2026, 12, 31) }).totals, [{ currency: 'EUR', revenue: 0, expense: 700, net: -700, entries: 1 }]);
  assert.throws(() => l.summary({ from: D(2027, 2, 1), to: D(2027, 1, 1) }), /last day is before the first/);
  assert.deepEqual(l.list({ kind: 'revenue' }).entries.map((e) => e.memo), ['Harbour Charts order']);
  assert.deepEqual(l.list().entries.map((e) => e.amount), [250000, 2099, 500], 'newest day first');

  assert.throws(() => l.remove(host.id, 1), new RegExp(STALE));
  assert.deepEqual(l.remove(host.id, changed.revision), { removed: true });
  assert.throws(() => l.update(host.id, { amount: 1 }, 2), /Unknown entry/);
  // The log says that an entry was added, changed or removed: never an amount or a memo.
  assert.deepEqual(events('ledger.entry').map((e) => e.data.state), ['added', 'added', 'added', 'added', 'changed', 'removed']);
  assert.doesNotMatch(JSON.stringify(events('ledger.entry')), /250000|Harbour|hosting/);
});

test('what comes round is never recorded by itself: the owner posts each occurrence when it is due', (t) => {
  const { h, clock } = world(t);
  const l = h.ledger;
  assert.throws(() => l.addRecurring({ kind: 'expense', amount: 120000, currency: 'EUR', every: 'day' }), /every one of: week, month, year/);
  let rent = l.addRecurring({ kind: 'expense', amount: 120000, currency: 'EUR', category: 'rent', memo: 'Workshop', every: 'month', nextDay: D(2027, 1, 31) });
  assert.deepEqual([rent.due, rent.nextDay, l.list().total], [true, D(2027, 1, 31), 0], 'due today, and nothing is recorded by saving it');
  // Time passes and the world is opened again: still nothing recorded.
  clock.at += 40 * DAY;
  assert.equal(l.list({ from: D(2027, 1, 1), to: D(2027, 12, 31) }).total, 0);

  let posted = l.post(rent.id, rent.revision);
  assert.deepEqual([posted.entry.kind, posted.entry.amount, posted.entry.day, posted.entry.category, posted.entry.recurringId], ['expense', 120000, D(2027, 1, 31), 'rent', rent.id], 'recorded on the day it was due');
  assert.equal(posted.recurring.nextDay, D(2027, 2, 28), 'a month without a 31st uses its last day');
  assert.throws(() => l.post(rent.id, rent.revision), new RegExp(STALE));
  posted = l.post(rent.id, posted.recurring.revision); // February is due too: the clock is in March
  assert.deepEqual([posted.entry.day, posted.recurring.nextDay, posted.recurring.due], [D(2027, 2, 28), D(2027, 3, 31), false], 'and the month after goes back to the 31st');
  assert.throws(() => l.post(rent.id, posted.recurring.revision), /not due yet/);
  assert.equal(l.list({ from: D(2027, 1, 1), to: D(2027, 12, 31) }).total, 2);

  const ended = l.endRecurring(rent.id, posted.recurring.revision);
  assert.equal(typeof ended.endedAt, 'number');
  clock.at += 60 * DAY;
  assert.throws(() => l.post(rent.id, ended.revision), /has ended/);
  assert.equal(l.list({ from: D(2027, 1, 1), to: D(2027, 12, 31) }).total, 2, 'its recorded entries are kept');

  // The arithmetic of "next": weeks, year ends and leap days.
  assert.equal(later(D(2027, 1, 4), 'week', 4), D(2027, 1, 11));
  assert.equal(later(D(2027, 12, 15), 'month', 15), D(2028, 1, 15));
  assert.equal(later(D(2028, 2, 29), 'year', 29), D(2029, 2, 28));
  assert.equal(later(D(2029, 2, 28), 'year', 29), D(2030, 2, 28));
  assert.equal(later(D(2027, 2, 28), 'month', 30), D(2027, 3, 30));
});

test('model cost is an estimate: recorded tokens times the owner\'s price, and a model with no price is not counted as free', (t) => {
  const { h, clock } = world(t);
  const l = h.ledger;
  const step = (provider, model, tokensIn, tokensOut, estimated = false) => h.events.append('step.model', { seq: 1, provider, model, tokensIn, tokensOut, estimated, ms: 5, toolCalls: 0 });
  step('ollama', 'qwen3:8b', 2000000, 1000000);
  step('ollama', 'qwen3:8b', 500000, 0, true);
  step('claude-code', 'sonnet', 1000, 500);

  let c = l.modelCosts();
  assert.deepEqual(c.models.map((m) => [m.provider, m.model, m.calls, m.tokensIn, m.tokensOut, m.tokensEstimated, m.priced, m.cost]),
    [['claude-code', 'sonnet', 1, 1000, 500, false, false, null], ['ollama', 'qwen3:8b', 2, 2500000, 1000000, true, false, null]]);
  assert.deepEqual([c.totals, c.unpriced], [[], 2], 'with no price written there is no cost to show');
  assert.match(c.note, /An estimate: recorded tokens times the price you wrote/);

  for (const bad of [{ inputPerMillion: -1 }, { outputPerMillion: 1.5 }, { currency: 'euro' }, { model: '' }])
    assert.throws(() => l.setPrice({ provider: 'ollama', model: 'qwen3:8b', inputPerMillion: 50, outputPerMillion: 150, currency: 'EUR', ...bad }, null), /whole number of hundredths per million|three capital letters|names a provider and a model/);
  const price = l.setPrice({ provider: 'ollama', model: 'qwen3:8b', inputPerMillion: 50, outputPerMillion: 150, currency: 'EUR' }, null);
  assert.throws(() => l.setPrice({ provider: 'ollama', model: 'qwen3:8b', inputPerMillion: 60, outputPerMillion: 150, currency: 'EUR' }, null), new RegExp(STALE));
  c = l.modelCosts();
  // 2.5 million in at 0.50 and 1 million out at 1.50, per million: 1.25 + 1.50 = 2.75.
  assert.deepEqual(c.models.find((m) => m.model === 'qwen3:8b').cost, 275);
  assert.deepEqual([c.totals, c.unpriced], [[{ currency: 'EUR', cost: 275 }], 1], 'the model without a price is listed, and is in no total');
  assert.equal(l.list().total, 0, 'an estimate is not an entry: nothing was recorded as spent');

  // A range of days: a call outside it is not counted.
  clock.at += 3 * DAY; // 3 February
  step('ollama', 'qwen3:8b', 4000000, 0);
  assert.equal(l.modelCosts().totals[0].cost, 200, 'February: 4 million in at 0.50');
  assert.equal(l.modelCosts({ from: D(2027, 1, 1), to: D(2027, 2, 28) }).totals[0].cost, 475);
  l.setPrice({ provider: 'ollama', model: 'qwen3:8b', inputPerMillion: 100, outputPerMillion: 150, currency: 'EUR' }, price.revision);
  assert.equal(l.modelCosts().totals[0].cost, 400, 'a changed price changes the estimate, because it is one');
  l.removePrice('ollama', 'qwen3:8b', l.prices()[0].revision);
  assert.deepEqual(l.modelCosts().totals, []);
});

test('the ledger is still there after the world is closed and opened again, and the command line keeps it', async (t) => {
  const { dir, h } = world(t, Date.now());
  h.ledger.add({ kind: 'revenue', amount: 5000, currency: 'EUR', category: 'sales' });
  h.close();
  const cli = async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, text: lines.join('\n') }; };
  assert.match((await cli('ledger', 'list')).text, /revenue\s+50\.00 EUR\s+sales/);
  const added = (await cli('ledger', 'add', '--kind', 'expense', '--amount', '19.99', '--currency', 'EUR', '--category', 'hosting', '--note', 'January')).text;
  assert.match(added, /Recorded [0-9a-f]{8}  \d{4}-\d{2}-\d{2}  expense\s+19\.99 EUR  hosting  January\nThis is your own record\. Nothing was paid or charged\./);
  const id = /Recorded ([0-9a-f]{8})/.exec(added)[1];
  await assert.rejects(cli('ledger', 'add', '--kind', 'expense', '--amount', '19.999', '--currency', 'EUR'), /--amount is an amount like 12\.50/);
  await assert.rejects(cli('ledger', 'add', '--kind', 'expense', '--amount', '5', '--currency', 'EUR', '--day', 'tomorrow'), /--day is a day of the calendar like/);
  await assert.rejects(cli('ledger', 'add', '--kind', 'expense', '--amount', '5', '--currency', 'EUR', '--day', '2027-02-31'), /--day is a day of the calendar like/, 'a day the calendar does not have is refused, not moved');
  assert.match((await cli('ledger', 'edit', id, '--amount', '21')).text, /Now .* expense\s+21\.00 EUR  hosting/);
  assert.match((await cli('ledger', 'summary')).text, /EUR: revenue 50\.00, expenses 21\.00, net 29\.00 \(2 entries\)\nBy category:\n  hosting\s+EUR  revenue 0\.00  expenses 21\.00\n  sales\s+EUR  revenue 50\.00  expenses 0\.00/);

  const made = (await cli('ledger', 'repeat', '--kind', 'expense', '--amount', '1200', '--currency', 'EUR', '--category', 'rent', '--every', 'month')).text;
  assert.match(made, /expense 1200\.00 EUR every month, next \d{4}-\d{2}-\d{2}\. Nothing was recorded yet\./);
  const rid = /Recurring item ([0-9a-f]{8})/.exec(made)[1];
  assert.match((await cli('ledger', 'recurring')).text, new RegExp(rid + '  expense\\s+1200\\.00 EUR  every month  next \\d{4}-\\d{2}-\\d{2} \\(due: ledger post ' + rid + '\\)  rent\\nA recurring item is never recorded by itself'));
  assert.match((await cli('ledger', 'post', rid)).text, /Recorded .* expense\s+1200\.00 EUR  rent\nNext occurrence: \d{4}-\d{2}-\d{2}\./);
  await assert.rejects(cli('ledger', 'post', rid), /not due yet/);
  assert.match((await cli('ledger', 'end', rid)).text, /ended\. Its recorded entries are kept\./);

  assert.match((await cli('ledger', 'price', '--provider', 'ollama', '--model', 'qwen3:8b', '--in-price', '0.50', '--out-price', '1.5', '--currency', 'EUR')).text, /Your price for ollama qwen3:8b: 0\.50 in, 1\.50 out, EUR per million tokens\./);
  assert.match((await cli('ledger', 'costs')).text, /None\.\nAn estimate: recorded tokens times the price you wrote/);
  assert.match((await cli('ledger', 'unprice', '--provider', 'ollama', '--model', 'qwen3:8b')).text, /Price removed\./);
  assert.match((await cli('ledger', 'remove', id)).text, /Entry removed\./);
  await assert.rejects(cli('ledger', 'remove', 'ffff'), /No entry with id ffff/);
  assert.match((await cli('events')).text, /ledger expense [0-9a-f]{8} removed/);
});
