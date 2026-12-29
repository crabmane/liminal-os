import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 6b: the Ledger screen, driven through the page's own controls over a
// real harness. No model runs here; one recorded model call is written into the record by hand so
// the estimate has something to count.
//
// The harness's clock is fixed, late in a UTC day: at that moment it is still the 15th west of
// Greenwich and already the 16th east of it. Every expected day is built from this computer's
// calendar, the way the harness builds it, so the file holds in any time zone and at any hour.
const NOW = Date.UTC(2027, 0, 15, 23, 30);
const HERE = new Date(NOW), two = n => String(n).padStart(2, '0');
const TODAY = HERE.getFullYear() + '-' + two(HERE.getMonth() + 1) + '-' + two(HERE.getDate());
const NEXT_MONTH = '2027-02-' + two(HERE.getDate());
const THIS_MONTH = /From 2027-01-01 to 2027-01-31/;

// A window of its own over a world of its own, with the Ledger open.
async function ledgerPage(t, tag) {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-ledger-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  harness.now = harness.events.now = () => NOW;
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const project = api.harnessProjectCreate({ name: 'Charts' });
  harness.events.append('step.model', { seq: 1, provider: 'ollama', model: 'qwen3:8b', tokensIn: 2000000, tokensOut: 1000000, estimated: false, ms: 5, toolCalls: 0 });
  await import('../src/ui/app.mjs?ledger-' + tag);
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const starts = prefix => [...panel.querySelectorAll('button')].find(b => b.textContent.startsWith(prefix));
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 2500) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const book = () => api.harnessLedger({});
  const openLedger = async () => {
    await until(() => document.querySelector('#district-strip [data-district="observatory"]'));
    document.querySelector('#district-strip [data-district="observatory"]').click();
    await until(() => btn('Ledger'));
    btn('Ledger').click();
    await until(() => btn('Save new entry'));
  };
  await openLedger();
  return { api, project, panel, notice, btn, starts, until, control, field, choose, book, openLedger };
}

test('the Ledger records and changes an entry, posts what comes round only on a press, and shows model cost as an estimate at the owner\'s price', async t => {
  const { api, project, panel, notice, btn, starts, until, field, choose, book } = await ledgerPage(t, 'record');
  const today = TODAY;
  assert.match(panel.textContent, /Nothing here pays, charges or asks a provider for a bill/);
  assert.match(panel.textContent, /No entries in these days\./);
  // With no price written, a model call is listed with its tokens and no cost.
  assert.match(panel.textContent, /ollama qwen3:8b12,000,0001,000,000no price written/);
  assert.match(panel.textContent, /1 model has no price and is in no total\./);
  assert.doesNotMatch(panel.textContent, /Estimated: about/);

  // An amount that is not a figure is refused; nothing is recorded.
  field('New entry amount', 'a lot'); field('New entry currency', 'eur');
  btn('Save new entry').click();
  await until(() => /Give the amount like 12\.50/.test(notice()));
  assert.equal(book().total, 0);
  choose('New entry kind', 'revenue'); field('New entry amount', '2500'); field('New entry currency', 'eur');
  field('New entry category', 'sales'); field('New entry memo', 'Harbour Charts order'); choose('New entry project', project.id);
  btn('Save new entry').click();
  await until(() => notice() === 'Recorded 2,500.00 EUR on ' + today + '. Nothing was paid or charged.');
  field('New entry amount', '19.99'); field('New entry currency', 'EUR'); field('New entry category', 'hosting');
  btn('Save new entry').click();
  await until(() => book().total === 2 && /EUR: revenue 2,500\.00 · expenses 19\.99 · net 2,480\.01 · 2 entries/.test(panel.textContent));
  assert.deepEqual(book().entries.map(e => [e.kind, e.amount, e.currency, e.category, e.projectName]).sort(), [['expense', 1999, 'EUR', 'hosting', null], ['revenue', 250000, 'EUR', 'sales', 'Charts']]);
  assert.match(panel.textContent, /By categoryCurrencyRevenueExpenseshostingEUR0\.0019\.99salesEUR2,500\.000\.00/);
  assert.match(panel.textContent, /By projectCurrencyRevenueExpensesChartsEUR2,500\.000\.00/);

  // Changing an entry needs no second record; removing one asks twice.
  const hosting = today + ' hosting 19.99 EUR';
  btn('Change ' + hosting).click();
  await until(() => btn('Save entry'));
  field('Entry amount', '21');
  btn('Save entry').click();
  await until(() => /Entry saved\./.test(notice()) && book().entries.some(e => e.amount === 2100));
  await until(() => btn('Remove ' + today + ' hosting 21.00 EUR'));
  btn('Remove ' + today + ' hosting 21.00 EUR').click();
  await until(() => btn('Keep ' + today + ' hosting 21.00 EUR'));
  assert.equal(book().total, 2, 'the first press removes nothing');
  btn('Remove ' + today + ' hosting 21.00 EUR for good').click();
  await until(() => book().total === 1 && /Entry removed\./.test(notice()));

  // Something that comes round is saved without recording anything, and recorded only on a press.
  field('New recurring item amount', '1200'); field('New recurring item currency', 'EUR'); field('New recurring item category', 'rent');
  btn('Save new recurring item').click();
  await until(() => notice() === 'Saved: every month, next on ' + today + '. Nothing was recorded yet.');
  assert.equal(book().total, 1);
  await until(() => btn('Record rent 1,200.00 EUR for ' + today));
  assert.match(panel.textContent, /Expense · 1,200\.00 EUR · every month · rent/);
  btn('Record rent 1,200.00 EUR for ' + today).click();
  await until(() => book().total === 2 && notice() === 'Recorded for ' + today + '. Next on ' + NEXT_MONTH + '.');
  await until(() => !starts('Record rent 1,200.00 EUR for ') && btn('End rent 1,200.00 EUR'));
  assert.deepEqual(book().recurring.map(r => [r.due, r.endedAt]), [[false, null]], 'the next occurrence is not due, so there is nothing to press');
  btn('End rent 1,200.00 EUR').click();
  await until(() => /Ended\. Its recorded entries are kept\./.test(notice()) && /What comes round \(0\)/.test(panel.textContent));
  assert.equal(book().total, 2);

  // The owner writes a price: the same recorded tokens now show an estimate, marked as one.
  field('New price provider', 'ollama'); field('New price model', 'qwen3:8b');
  field('New price per million tokens in', '0.50'); field('New price per million tokens out', '1.5'); field('New price currency', 'eur');
  btn('Save new price').click();
  await until(() => /Your price for ollama qwen3:8b is saved\./.test(notice()) && /Estimated: about 2\.50 EUR/.test(panel.textContent));
  assert.match(panel.textContent, /ollama qwen3:8b12,000,0001,000,000about 2\.50 EUR/);
  assert.match(panel.textContent, /An estimate: recorded tokens times the price you wrote for each model\. It is not what a provider charged/);
  assert.equal(book().total, 2, 'an estimate is not an entry');
  btn('Remove price for ollama qwen3:8b').click();
  await until(() => /Price removed\./.test(notice()) && !/Estimated: about/.test(panel.textContent));

  // Another range of days is read from the harness.
  field('Ledger from', '2020-01-01'); field('Ledger to', '2020-01-31');
  btn('Show these days').click();
  await until(() => /From 2020-01-01 to 2020-01-31/.test(panel.textContent) && /No entries in these days\./.test(panel.textContent));
  btn('This month').click();
  await until(() => /Entries \(2\)/.test(panel.textContent));
  assert.equal(api.harnessState().tasks.length, 0, 'nothing here made a task or ran a model');
});

test('a range typed backwards is refused before it is kept, and a range the harness will not show gives way to this month: the page keeps its controls', async t => {
  const { panel, notice, btn, until, control, field, book, openLedger } = await ledgerPage(t, 'range');
  const whole = () => !!(btn('Show these days') && btn('This month') && btn('Save new entry'));
  const shown = () => [control('Ledger from').value, control('Ledger to').value];
  assert.match(panel.textContent, THIS_MONTH);

  // Backwards: said in the notice, and nothing is kept. The typed days are still there to correct.
  field('Ledger from', '2027-03-31'); field('Ledger to', '2027-03-01');
  btn('Show these days').click();
  await until(() => notice() !== '');
  assert.equal(notice(), 'The last day is before the first. Put the earlier day in From and the later in To.');
  assert.ok(whole(), 'the page is still the page');
  assert.match(panel.textContent, THIS_MONTH);
  assert.deepEqual(shown(), ['2027-03-31', '2027-03-01']);
  // Leaving the Ledger and coming back shows this month: no range was kept.
  await openLedger();
  assert.ok(whole());
  assert.match(panel.textContent, THIS_MONTH);
  assert.deepEqual(shown(), ['2027-01-01', '2027-01-31']);
  // The same two days the right way round are shown.
  field('Ledger from', '2027-03-01'); field('Ledger to', '2027-03-31');
  btn('Show these days').click();
  await until(() => /From 2027-03-01 to 2027-03-31/.test(panel.textContent));

  // Two days of the calendar the harness does not keep (it stops at the year 3000): the range is
  // forgotten, this month is drawn and the notice says why.
  field('Ledger from', '9999-01-01'); field('Ledger to', '9999-12-31');
  btn('Show these days').click();
  await until(() => notice() !== '' && THIS_MONTH.test(panel.textContent) && whole());
  assert.equal(notice(), 'Those days cannot be shown: Give the day as a date. This month is shown instead.');
  assert.deepEqual(shown(), ['2027-01-01', '2027-01-31']);
  await openLedger();
  assert.ok(whole(), 'and it is not asked for again on the next draw');
  assert.match(panel.textContent, THIS_MONTH);
  assert.equal(book().total, 0);
});

test('a mistyped amount or price is answered in the form it is typed, and nothing is recorded', async t => {
  const { api, panel, notice, btn, until, field, book } = await ledgerPage(t, 'typed');
  const AMOUNT = 'Give the amount like 12.50: above 0, digits only, with a point before the decimals and at most two of them.';
  const PRICE = 'Give each price like 0.50: digits only, with a point before the decimals and at most two of them, from 0 to 10000000.00.';
  const refused = async (press, message, note) => {
    btn(press).click();
    await until(() => notice() !== '');
    assert.equal(notice(), message, note);
  };

  // The harness's own wording is for a caller that sends a figure: on the page it would tell the
  // owner to type 1250 for 12.50, and 1250 typed here is 1,250.00.
  for (const typed of ['a lot', '12,50', '1,234.50', '€12.50', '12.5 EUR', '.50', '12.505', '-5', '0', '0.00', '']) {
    field('New entry amount', typed); field('New entry currency', 'eur');
    await refused('Save new entry', AMOUNT, 'typed: ' + typed);
    assert.equal(book().total, 0, 'typed: ' + typed);
  }
  field('New recurring item amount', '1.200,00'); field('New recurring item currency', 'EUR');
  await refused('Save new recurring item', AMOUNT);
  assert.equal(book().recurring.length, 0);

  // Typed as the notice says, it is recorded as that amount.
  field('New entry amount', '12.50'); field('New entry currency', 'eur'); field('New entry category', 'post');
  btn('Save new entry').click();
  await until(() => notice() === 'Recorded 12.50 EUR on ' + TODAY + '. Nothing was paid or charged.' && btn('Change ' + TODAY + ' post 12.50 EUR'));
  assert.deepEqual(book().entries.map(e => e.amount), [1250]);
  // The same check when an entry is changed.
  btn('Change ' + TODAY + ' post 12.50 EUR').click();
  await until(() => btn('Save entry'));
  field('Entry amount', '21,00');
  await refused('Save entry', AMOUNT);
  assert.deepEqual(book().entries.map(e => [e.amount, e.revision]), [[1250, 1]]);
  btn('Leave entry as it is').click();
  await until(() => !btn('Save entry') && btn('Change ' + TODAY + ' post 12.50 EUR'));

  // A price: 0 is a price, a comma is not a point, and the most a price can be is said in the same form.
  field('New price provider', 'ollama'); field('New price model', 'qwen3:8b'); field('New price currency', 'EUR');
  for (const [inn, out] of [['0,50', '1.50'], ['0.50', '1,5'], ['', '1.50'], ['0.505', '1.50'], ['10000000.01', '1.50'], ['0.50', '99999999999']]) {
    field('New price per million tokens in', inn); field('New price per million tokens out', out);
    await refused('Save new price', PRICE, 'typed: ' + inn + ' and ' + out);
    assert.equal(book().prices.length, 0);
  }
  field('New price per million tokens in', '0'); field('New price per million tokens out', '10000000.00');
  btn('Save new price').click();
  await until(() => notice() === 'Your price for ollama qwen3:8b is saved.' && /Your prices \(1\)/.test(panel.textContent));
  assert.deepEqual(book().prices.map(p => [p.inputPerMillion, p.outputPerMillion, p.currency]), [[0, 1000000000, 'EUR']]);
  assert.equal(api.harnessState().tasks.length, 0);
});

test('the page says whose days these are, and each day field says what leaving it empty does', async t => {
  const { panel, notice, btn, until, control, field, book } = await ledgerPage(t, 'days');
  // Today and this month are this computer's; only the count of model calls goes by UTC days.
  assert.match(panel.textContent, /Today and this month follow this computer's calendar\./);
  assert.match(panel.textContent, /Calls are counted by the day in UTC, which near midnight is not always the day here\./);
  assert.doesNotMatch(panel.textContent, /Days are counted in UTC/);
  assert.match(panel.textContent, THIS_MONTH);

  // On a new entry and a new recurring item an empty day is today, here.
  assert.equal(control('New entry day').getAttribute('placeholder'), 'YYYY-MM-DD, empty for today');
  assert.equal(control('New recurring item day').getAttribute('placeholder'), 'YYYY-MM-DD, empty for today');
  field('New entry amount', '5'); field('New entry currency', 'EUR'); field('New entry category', 'post');
  btn('Save new entry').click();
  await until(() => notice() === 'Recorded 5.00 EUR on ' + TODAY + '. Nothing was paid or charged.' && btn('Change ' + TODAY + ' post 5.00 EUR'));
  field('New entry amount', '7'); field('New entry currency', 'EUR'); field('New entry category', 'rent'); field('New entry day', '2027-01-05');
  btn('Save new entry').click();
  await until(() => notice() === 'Recorded 7.00 EUR on 2027-01-05. Nothing was paid or charged.' && btn('Change 2027-01-05 rent 7.00 EUR'));

  // On an entry that has a day, an empty day keeps it, and the field says so: it is not made today.
  btn('Change 2027-01-05 rent 7.00 EUR').click();
  await until(() => btn('Save entry'));
  assert.equal(control('Entry day').getAttribute('placeholder'), 'YYYY-MM-DD, empty keeps the day');
  assert.equal(control('Entry day').value, '2027-01-05');
  field('Entry day', '');
  btn('Save entry').click();
  await until(() => notice() === 'Nothing changed.' && !btn('Save entry') && btn('Change 2027-01-05 rent 7.00 EUR'));
  assert.deepEqual(book().entries.map(e => [e.amount, new Date(e.day).toISOString().slice(0, 10), e.revision]).sort(), [[500, TODAY, 1], [700, '2027-01-05', 1]]);
});

test('a day the calendar does not have is refused in the day fields and in the range: nothing is recorded, and no other day is shown', async t => {
  const { api, panel, notice, btn, until, field, book } = await ledgerPage(t, 'calendar');
  const anywhere = () => api.harnessLedger({ from: Date.UTC(2027, 0, 1), to: Date.UTC(2027, 11, 31) }).total;
  // 31 February is not moved to 3 March.
  field('New entry amount', '5'); field('New entry currency', 'EUR'); field('New entry day', '2027-02-31');
  btn('Save new entry').click();
  await until(() => notice() !== '');
  assert.equal(notice(), 'Give the day as a date.');
  assert.equal(anywhere(), 0);
  field('New recurring item amount', '5'); field('New recurring item currency', 'EUR'); field('New recurring item day', '2027-02-30');
  btn('Save new recurring item').click();
  await until(() => notice() !== '');
  assert.equal(notice(), 'Give the day as a date.');
  assert.equal(book().recurring.length, 0);

  for (const [from, to] of [['2027-02-31', '2027-03-31'], ['2027-02-01', '2027-02-31'], ['2027-02-29', '2027-03-01']]) {
    field('Ledger from', from); field('Ledger to', to);
    btn('Show these days').click();
    await until(() => notice() !== '');
    assert.equal(notice(), 'Give both days as dates like 2027-03-31.', from + ' to ' + to);
    assert.match(panel.textContent, THIS_MONTH);
  }
  // 2028 has a 29 February.
  field('Ledger from', '2028-02-29'); field('Ledger to', '2028-02-29');
  btn('Show these days').click();
  await until(() => /From 2028-02-29 to 2028-02-29/.test(panel.textContent));
  btn('This month').click();
  await until(() => THIS_MONTH.test(panel.textContent));
  assert.equal(anywhere(), 0);
});
