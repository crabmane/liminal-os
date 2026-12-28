import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 2d: the Treasury screen, driven through the page's own controls
// over a real harness. No model runs here, so recorded use is zero and the screen says so.
test('the Treasury shows recorded use, says no price is known, and sets, changes and removes a limit', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-treasury-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const lead = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  api.harnessOrgFound({ name: 'Tidewater Works' });
  api.harnessOrgRecordAdd({ kind: 'budget', title: 'Charts, monthly', data: { period: 'month', tokens: 2000000, amount: 15000, currency: 'USD' } });
  await import('../src/ui/app.mjs?treasury');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1500) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const limits = () => api.harnessTreasury().limits;

  await until(() => document.querySelector('#district-strip [data-district="observatory"]'));
  document.querySelector('#district-strip [data-district="observatory"]').click();
  await until(() => btn('Treasury'));
  btn('Treasury').click();
  await until(() => btn('Save new limit'));
  assert.match(panel.textContent, /Cost: unknown\. No price is known to the app, so no amount of money is shown\./);
  assert.match(panel.textContent, /The organization000/, 'with no model call recorded, every count is zero');
  assert.match(panel.textContent, /Spending limits \(0\)/);
  assert.match(panel.textContent, /Budgets written at headquarters \(1\)/);
  assert.match(panel.textContent, /They pause nothing; a limit above is what holds work\./);
  assert.match(panel.textContent, /month · 2,000,000 tokens · 15,000 USD in its smallest unit \(your own figure\)/, 'the amount is shown as it was written, not divided by a guessed unit');

  // A refusal from the harness is shown, and nothing is kept.
  btn('Save new limit').click();
  await until(() => /whole number of tokens/.test(notice()));
  assert.equal(limits().length, 0);

  field('New limit in tokens', '5000000');
  btn('Save new limit').click();
  await until(() => btn('Remove limit for The organization, each month'));
  assert.deepEqual(limits().map(l => [l.scope, l.ownerId, l.period, l.tokens, l.reached]), [['organization', null, 'month', 5000000, false]]);
  assert.match(panel.textContent, /0 of 5,000,000 tokens recorded · 5,000,000 left/);

  // For one agent, each day; zero tokens holds a model's work at once, and the screen says so.
  choose('Limit is for', 'agent');
  assert.deepEqual([...control('Limit owner').querySelectorAll('option')].map(o => o.textContent), ['Atlas']);
  choose('Limit period', 'day');
  field('New limit in tokens', '0');
  btn('Save new limit').click();
  await until(() => btn('Remove limit for agent: Atlas, each day'));
  assert.match(panel.textContent, /Holding work now\. It goes on when the period turns over or you raise the limit\./);
  assert.deepEqual(limits().find(l => l.scope === 'agent').ownerId, lead.id);

  field('Tokens for agent: Atlas, each day', '750');
  btn('Save limit for agent: Atlas, each day').click();
  await until(() => limits().find(l => l.scope === 'agent').tokens === 750 && /0 of 750 tokens recorded/.test(panel.textContent));
  assert.doesNotMatch(panel.textContent, /Holding work now/);

  // Clearing the field of a limit is refused. It is not read as a limit of zero, which would hold all of that agent's work.
  field('Tokens for agent: Atlas, each day', '');
  btn('Save limit for agent: Atlas, each day').click();
  await until(() => /whole number of tokens/.test(notice()));
  assert.equal(limits().find(l => l.scope === 'agent').tokens, 750);

  btn('Remove limit for agent: Atlas, each day').click();
  await until(() => limits().length === 1 && !btn('Remove limit for agent: Atlas, each day'));
  const s = api.harnessState();
  assert.deepEqual([s.tasks.length, s.approvals.length], [0, 0]);
});
