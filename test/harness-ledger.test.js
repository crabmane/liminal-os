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

// The clock starts at ten in the morning of 31 January 2027 on this computer's calendar, so "today"
// is the 31st in every time zone. That moment is also in January by UTC anywhere from UTC-12 to
// UTC+14, which the model-cost estimate needs: it counts recorded calls by UTC day.
function world(t, at = new Date(2027, 0, 31, 10).getTime()) {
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
  assert.doesNotMatch(JSON.stringify(events('ledger.entry')), /\b250000\b|Harbour|hosting/);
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

// ---- Review fixes (L1, L2, L6, L10). The clock is fixed at noon UTC on the 15th, which is the
// same month in every time zone, and every day below is named, so these hold anywhere.
const { Runner } = require('../src/harness/runner');
const MID = Date.UTC(2027, 0, 15, 12);
const JAN = { from: D(2027, 1, 1), to: D(2027, 1, 31) };
const cliIn = (dir) => async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, text: lines.join('\n') }; };

test('a scripted step is not a model call: it is in no estimate and takes no price', async (t) => {
  const { dir, h, events } = world(t, MID);
  const l = h.ledger, r = new Runner(h);
  try {
    // A real run of the scripted provider through the real runner. Not AI.
    const project = h.createProject({ name: 'Charts' });
    const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Hello.' }] } });
    const task = h.createTask({ projectId: project.id, agentId: ada.id, title: 'Say hello', goal: 'Say hello.' });
    r.start(); await r.idle();
    assert.equal(h.task(task.id).status, 'done');
  } finally { r.close(); }
  assert.deepEqual(events('step.model').map((e) => [e.data.provider, e.data.tokensIn, e.data.tokensOut]), [['scripted', 0, 0]], 'the record holds the scripted step');

  let c = l.modelCosts(JAN);
  assert.deepEqual([c.models, c.totals, c.unpriced], [[], [], 0], 'and the estimate lists no model for it, priced or not');
  for (const provider of ['scripted', ' Scripted '])
    assert.throws(() => l.setPrice({ provider, model: 'script', inputPerMillion: 0, outputPerMillion: 0, currency: 'EUR' }, null), /A script is not a model: the scripted provider is not AI, uses no tokens and has no price\. Write a price for a model the record shows\./);
  assert.deepEqual(l.prices(), []);

  // A model's call in the same days is listed as before.
  h.events.append('step.model', { seq: 1, provider: 'ollama', model: 'qwen3:8b', tokensIn: 2000000, tokensOut: 0, estimated: false, ms: 5, toolCalls: 0 });
  l.setPrice({ provider: 'ollama', model: 'qwen3:8b', inputPerMillion: 50, outputPerMillion: 150, currency: 'EUR' }, null);
  // A price for the script that an earlier build saved changes nothing, and can be removed.
  h.run("INSERT INTO model_prices(provider,model,input_per_million,output_per_million,currency,revision,updated_at) VALUES('scripted','script',900,900,'EUR',1,?)", MID);
  c = l.modelCosts(JAN);
  assert.deepEqual(c.models.map((m) => [m.provider, m.model, m.calls, m.cost]), [['ollama', 'qwen3:8b', 1, 100]]);
  assert.deepEqual([c.totals, c.unpriced], [[{ currency: 'EUR', cost: 100 }], 0]);
  assert.deepEqual(l.removePrice('scripted', 'script', 1).map((p) => p.provider), ['ollama']);

  h.close();
  const cli = cliIn(dir);
  const costs = (await cli('ledger', 'costs', '--from', '2027-01-01', '--to', '2027-01-31')).text;
  assert.match(costs, /ollama qwen3:8b\s+1 call\(s\)/);
  assert.doesNotMatch(costs, /script/i, 'the command line lists no scripted step among the models');
  await assert.rejects(cli('ledger', 'price', '--provider', 'scripted', '--model', 'script', '--in-price', '0', '--out-price', '0', '--currency', 'EUR'), /A script is not a model/);
});

test('a department the ledger names can be removed: its entries and recurring items stay, and name no department', (t) => {
  const { h, events } = world(t, MID);
  const l = h.ledger;
  const sales = h.createDepartment({ name: 'Sales' }), ops = h.createDepartment({ name: 'Ops' });
  const sale = l.add({ kind: 'revenue', amount: 250000, currency: 'EUR', category: 'sales', day: D(2027, 1, 10), departmentId: sales.id });
  l.add({ kind: 'expense', amount: 700, currency: 'EUR', category: 'tools', day: D(2027, 1, 11), departmentId: ops.id });
  const rent = l.addRecurring({ kind: 'expense', amount: 120000, currency: 'EUR', category: 'rent', every: 'month', nextDay: D(2027, 1, 10), departmentId: sales.id });
  // An ended item can only stay as it is: no action changes or deletes it.
  const lease = l.addRecurring({ kind: 'expense', amount: 9000, currency: 'EUR', category: 'old lease', every: 'year', nextDay: D(2027, 1, 10), departmentId: sales.id });
  l.endRecurring(lease.id, lease.revision);
  const byDepartment = () => l.summary(JAN).byDepartment.map((x) => [x.name, x.revenue, x.expense]).sort();
  assert.deepEqual(byDepartment(), [['Ops', 0, 700], ['Sales', 250000, 0]]);
  const totals = l.summary(JAN).totals;

  let shown = null;
  try { h.removeDepartment(sales.id); } catch (e) { shown = e; }
  assert.equal(shown, null, 'the owner is shown no database error');
  assert.deepEqual(h.departments().map((d) => d.name), ['Ops']);
  assert.equal(events('department.removed').length, 1);

  // Everything the owner recorded is still there. What named Sales names no department now.
  const kept = l.list(JAN);
  assert.equal(kept.total, 2);
  assert.deepEqual(kept.entries.map((e) => [e.category, e.amount, e.departmentId, e.departmentName]), [['tools', 700, ops.id, 'Ops'], ['sales', 250000, null, null]]);
  assert.deepEqual(l.recurring().map((x) => [x.category, x.departmentId, x.departmentName, x.endedAt != null]), [['rent', null, null, false], ['old lease', null, null, true]]);
  assert.deepEqual(l.summary(JAN).totals, totals, 'no sum of the record changed');
  assert.deepEqual(byDepartment(), [['Ops', 0, 700]]);

  // The copy the owner had open still saves, and the item still comes round, for no department.
  assert.equal(l.update(sale.id, { memo: 'Harbour Charts order' }, sale.revision).departmentName, null);
  const posted = l.post(rent.id, rent.revision);
  assert.deepEqual([posted.entry.amount, posted.entry.day, posted.entry.departmentId], [120000, D(2027, 1, 10), null]);
  // A department with nothing in the ledger goes as before.
  h.removeDepartment(ops.id);
  assert.deepEqual([h.departments().length, l.list(JAN).total], [0, 3]);
});

test('at the ledger\'s own limits every sum is still exact: the most entries, each of the largest amount', (t) => {
  const { h } = world(t, MID);
  const l = h.ledger, on = D(2027, 1, 10);
  assert.ok(LIMITS.entries * LIMITS.amount <= Number.MAX_SAFE_INTEGER, 'the most entries times the largest amount is a whole number JavaScript keeps exactly');
  const most = { kind: 'expense', amount: LIMITS.amount, currency: 'EUR', category: 'most', day: on };
  // The limit is said in plain words, wherever an amount is written.
  const said = /whole number of hundredths, above 0 \(12\.50 is 1250\)\. One entry holds at most 4,000,000,000\.00, so that sums stay exact\./;
  assert.throws(() => l.add({ ...most, amount: LIMITS.amount + 1 }), said);
  assert.throws(() => l.addRecurring({ kind: 'expense', amount: LIMITS.amount + 1, currency: 'EUR', every: 'month' }), said);
  const first = l.add(most);
  assert.equal(first.amount, 400000000000, 'the largest amount itself is accepted');
  assert.throws(() => l.update(first.id, { amount: LIMITS.amount + 1 }, first.revision), said);

  // Fill the ledger to one short of its limit with rows as add() writes them (20000 separate
  // adds would only make this slow), then let add() record the last one.
  h.run(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?)
    INSERT INTO ledger_entries(id,kind,amount,currency,category,memo,on_day,project_id,department_id,agent_id,recurring_id,revision,created_at,updated_at)
    SELECT printf('00000000-0000-4000-8000-%012x', i), 'expense', ?, 'EUR', 'most', '', ?, NULL, NULL, NULL, NULL, 1, ?, ? FROM n`, LIMITS.entries - 2, LIMITS.amount, on, MID, MID);
  l.add(most);
  assert.throws(() => l.add(most), new RegExp(`The ledger keeps up to ${LIMITS.entries} entries\\.`));

  const s = l.summary(JAN), total = LIMITS.entries * LIMITS.amount;
  assert.equal(total, 8000000000000000);
  assert.deepEqual(s.totals, [{ currency: 'EUR', revenue: 0, expense: total, net: -total, entries: LIMITS.entries }]);
  assert.deepEqual(s.byCategory.map((x) => [x.name, x.expense]), [['most', total]]);
  assert.equal(l.list(JAN).total, LIMITS.entries);
});

test('a recurring item takes no agent, and says so instead of dropping one', async (t) => {
  const { dir, h } = world(t, MID);
  const l = h.ledger;
  const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Hello.' }] } }), sales = h.createDepartment({ name: 'Sales' });
  const seat = { kind: 'expense', amount: 2000, currency: 'EUR', category: 'seat', every: 'month', nextDay: D(2026, 6, 1) };
  const said = /A recurring item takes no agent: it keeps a project and a department\. Leave the agent out, and set it on each entry after you record it\./;
  assert.throws(() => l.addRecurring({ ...seat, agentId: ada.id, departmentId: sales.id }), said);
  assert.throws(() => l.addRecurring({ ...seat, agentId: 'nobody' }), said);
  assert.equal(l.recurring().length, 0, 'nothing was saved without its agent');
  // "No agent" is what an item has, however it is said.
  const item = l.addRecurring({ ...seat, agentId: null, departmentId: sales.id });
  assert.deepEqual([item.agentId, item.departmentName], [null, 'Sales']);
  h.close();

  const cli = cliIn(dir);
  await assert.rejects(cli('ledger', 'repeat', '--kind', 'expense', '--amount', '20', '--currency', 'EUR', '--every', 'month', '--category', 'seat', '--agent', 'Ada', '--department', 'Sales'), said);
  const listed = (await cli('ledger', 'recurring')).text;
  assert.equal(listed.split('\n').filter((x) => /every month/.test(x)).length, 1, 'the refused item was not kept');
  // What the sentence tells the owner to do works: record the occurrence, then name the agent.
  const posted = (await cli('ledger', 'post', item.id.slice(0, 8))).text;
  assert.match(posted, /Recorded [0-9a-f]{8}  2026-06-01  expense\s+20\.00 EUR  seat  \[Sales\]/);
  assert.match((await cli('ledger', 'edit', /Recorded ([0-9a-f]{8})/.exec(posted)[1], '--agent', 'Ada')).text, /Now .* expense\s+20\.00 EUR  seat  \[Sales, Ada\]/);
});
