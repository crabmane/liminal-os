import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 4a: the Planning Room screen, driven through the page's own controls
// over a real harness. The agents are scripted (not AI) and the world is paused, so a step's task
// is ended here by the harness's own call; what the screen then shows is the record.
test('the Planning Room writes a plan, adds steps, starts it and shows each step\'s real state', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-planning-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const ada = api.harnessAgentCreate({ name: 'Ada', profession: 'Engineer', provider: { kind: 'scripted' } });
  const bo = api.harnessAgentCreate({ name: 'Bo', profession: 'Scout', provider: { kind: 'scripted' } });
  api.harnessProjectCreate({ name: 'Garden' });
  await import('../src/ui/app.mjs?planning');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 2200) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const plan = () => api.harnessPlan(api.harnessPlans()[0].id);
  const step = n => panel.querySelector('li[data-step="' + n + '"]');

  await until(() => document.querySelector('#district-strip [data-district="nexus"]'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Planning Room'));
  btn('Planning Room').click();
  await until(() => btn('Save new plan'));
  assert.match(panel.textContent, /A plan grants nothing: each task goes through the same approvals, autonomy levels and spending limits as any other\./);
  assert.match(panel.textContent, /Plans \(0\)/);

  // A refusal from the harness is shown, and nothing is kept.
  field('New plan title', 'Spring beds');
  btn('Save new plan').click();
  await until(() => /An objective is needed/.test(notice()));
  assert.equal(api.harnessPlans().length, 0);

  field('New plan title', 'Spring beds');
  field('New plan objective', 'Get the beds dug and sown.');
  field('New plan budget in tokens', '1000');
  field('New plan deadline', '2020-01-01');
  btn('Save new plan').click();
  await until(() => btn('Start Spring beds') === undefined && btn('Add step to Spring beds'));
  assert.match(panel.textContent, /Draft · Garden · 0 of 0 steps done · due 2020-01-01 \(overdue\)/);
  assert.match(panel.textContent, /Tokens: estimate not given · recorded 0 · budget 1,000/);

  // Two steps, the second after the first. A step that follows a later one is refused.
  field('Spring beds: new step title', 'Dig');
  field('Spring beds: new step goal', 'Dig the three beds.');
  field('Spring beds: new step estimate in tokens', '400');
  btn('Add step to Spring beds').click();
  await until(() => step(1));
  field('Spring beds: new step title', 'Sow');
  field('Spring beds: new step goal', 'Sow beans.');
  choose('Spring beds: new step agent', bo.id);
  field('Spring beds: new step follows', '2');
  btn('Add step to Spring beds').click();
  await until(() => /may only follow steps before it/.test(notice()));
  assert.equal(plan().steps.length, 1);
  field('Spring beds: new step title', 'Sow');
  field('Spring beds: new step goal', 'Sow beans.');
  choose('Spring beds: new step agent', bo.id);
  field('Spring beds: new step follows', '1');
  btn('Add step to Spring beds').click();
  await until(() => step(2));
  assert.match(step(1).textContent, /Ada \(scripted, not AI\) · ready, no task yet · estimate 400 · recorded nothing yet/);
  assert.match(step(2).textContent, /Bo \(scripted, not AI\) · waits for earlier steps · after step 1 · estimate not given/);
  assert.equal(api.harnessState().tasks.length, 0, 'a draft makes no task');

  // Starting makes the first step's task only. Ending it makes the second, handed the first report.
  btn('Start Spring beds').click();
  await until(() => btn('Stop Spring beds'));
  assert.deepEqual(plan().steps.map(s => [s.state, !!s.taskId]), [['queued', true], ['pending', false]]);
  assert.match(step(1).textContent, /Ada \(scripted, not AI\) · queued/);
  const { harness } = hub.open('w', root, { paused: true });
  harness.finish(plan().steps[0].taskId, 'done', { result: 'All three beds are dug.' });
  btn('Close Spring beds').click();
  await until(() => btn('Open Spring beds'));
  assert.match(panel.textContent, /Running · Garden · 1 of 2 steps done/);
  btn('Open Spring beds').click();
  await until(() => step(2) && /Bo \(scripted, not AI\) · queued/.test(step(2).textContent));
  assert.match(step(1).textContent, /Ada \(scripted, not AI\) · done/);
  const second = plan().steps[1].taskId;
  assert.match(harness.messages(second).map(m => m.content).join('\n'), /Step 1 “Dig”, report by Ada:\n│ All three beds are dug\./);

  // A failed step says so and can be tried again; the plan is done when every step is.
  harness.finish(second, 'failed', { error: 'The model endpoint is down.' });
  btn('Close Spring beds').click();
  await until(() => btn('Open Spring beds'));
  btn('Open Spring beds').click();
  await until(() => btn('Try step 2 of Spring beds again'));
  assert.match(step(2).textContent, /Bo \(scripted, not AI\) · failed[^]*Stopped: The model endpoint is down\./);
  btn('Try step 2 of Spring beds again').click();
  await until(() => plan().steps[1].taskId !== second && /Bo \(scripted, not AI\) · queued/.test(step(2).textContent));
  harness.finish(plan().steps[1].taskId, 'done', { result: 'Beans are sown.' });
  btn('Close Spring beds').click();
  await until(() => /Done · Garden · 2 of 2 steps done/.test(panel.textContent));
  assert.equal(plan().status, 'done');
  assert.equal(api.harnessState().approvals.length, 0, 'the plan asked for nothing and granted nothing');
  void ada;
});
