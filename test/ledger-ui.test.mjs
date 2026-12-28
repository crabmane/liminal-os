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
test('the Ledger records and changes an entry, posts what comes round only on a press, and shows model cost as an estimate at the owner\'s price', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-ledger-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const project = api.harnessProjectCreate({ name: 'Charts' });
  harness.events.append('step.model', { seq: 1, provider: 'ollama', model: 'qwen3:8b', tokensIn: 2000000, tokensOut: 1000000, estimated: false, ms: 5, toolCalls: 0 });
  await import('../src/ui/app.mjs?ledger');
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
  const today = new Date().toISOString().slice(0, 10);

  await until(() => document.querySelector('#district-strip [data-district="observatory"]'));
  document.querySelector('#district-strip [data-district="observatory"]').click();
  await until(() => btn('Ledger'));
  btn('Ledger').click();
  await until(() => btn('Save new entry'));
  assert.match(panel.textContent, /Nothing here pays, charges or asks a provider for a bill/);
  assert.match(panel.textContent, /No entries in these days\./);
  // With no price written, a model call is listed with its tokens and no cost.
  assert.match(panel.textContent, /ollama qwen3:8b12,000,0001,000,000no price written/);
  assert.match(panel.textContent, /1 model has no price and is in no total\./);
  assert.doesNotMatch(panel.textContent, /Estimated: about/);

  // An amount that is not a figure is refused; nothing is recorded.
  field('New entry amount', 'a lot'); field('New entry currency', 'eur');
  btn('Save new entry').click();
  await until(() => /whole number of hundredths, above 0/.test(notice()));
  assert.equal(book().total, 0);
  choose('New entry kind', 'revenue'); field('New entry amount', '2500'); field('New entry currency', 'eur');
  field('New entry category', 'sales'); field('New entry memo', 'Harbour Charts order'); choose('New entry project', project.id);
  btn('Save new entry').click();
  await until(() => /Recorded 2,500\.00 EUR on \d{4}-\d{2}-\d{2}\. Nothing was paid or charged\./.test(notice()));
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
  await until(() => /Saved: every month, next on \d{4}-\d{2}-\d{2}\. Nothing was recorded yet\./.test(notice()));
  assert.equal(book().total, 1);
  await until(() => starts('Record rent 1,200.00 EUR for '));
  assert.match(panel.textContent, /Expense · 1,200\.00 EUR · every month · rent/);
  starts('Record rent 1,200.00 EUR for ').click();
  await until(() => book().total === 2 && /Recorded for \d{4}-\d{2}-\d{2}\. Next on \d{4}-\d{2}-\d{2}\./.test(notice()));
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
