import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');

// Enterprise District, phase 3b: the Memory Bank's controls in the Memory Archive, driven through
// the page over a real harness. The agent is scripted (not AI); its summary task is only created.
test('the Memory Archive labels a memory, keeps the owner\'s retention rules and asks an agent for a summary', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-memory-bank-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  let world = { id: 'w4', root, paused: true };
  const actions = hub.actions(() => world);
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: world.id, worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: true, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: () => {},
  };
  const project = actions.harnessProjectCreate({ name: 'Moon garden' });
  const atlas = actions.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  actions.harnessMemoryCreate({ scope: 'colony', title: 'Quiet hours', body: 'No construction after midnight.' });
  await import('../src/ui/app.mjs?memorybank');
  const until = async (ok, label) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label + ' | ' + notice.textContent + ' | ' + panel.textContent.slice(-900)); };
  const panel = document.getElementById('panel');
  const notice = document.getElementById('notice');
  const btn = (text, scope = panel) => [...scope.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); assert.ok(el, label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    assert.ok(sel, label);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const titles = () => [...panel.querySelectorAll('[data-memory] strong')].map((s) => s.textContent);
  const bank = () => actions.harnessMemoryBank();

  document.getElementById('command-open').click();
  await until(() => btn('Open the memory archive (1)'), 'memory button in Command Mode');
  btn('Open the memory archive (1)').click();
  await until(() => btn('Save retention rule'), 'the memory bank controls');
  assert.match(panel.textContent, /Retention \(0\)/);
  assert.match(panel.textContent, /Removal is for good\./);

  // A memory with a kind, and the filter that finds it.
  choose('New memory kind', 'preference');
  field('Memory title', 'Units');
  field('Memory text', 'Metric units everywhere.');
  btn('Save memory').click();
  await until(() => titles().includes('Units'), 'the new memory');
  assert.match(panel.querySelector('[data-open-memory]').textContent, /colony knowledge · preference · written by the user · version 1/);
  choose('Filter kind', 'preference');
  await until(() => titles().length === 1 && titles()[0] === 'Units', 'only the preference is listed');
  choose('Filter kind', '');
  await until(() => titles().length === 2, 'both again');

  // A new label alone keeps the version.
  btn('Edit').click();
  await until(() => panel.querySelector('[aria-label="Memory kind"]'), 'the kind picker');
  choose('Memory kind', 'decision');
  btn('Save changes').click();
  await until(() => /The words are the same, so the version is too\./.test(notice.textContent), 'the label was saved');
  assert.deepEqual(actions.harnessMemories({ kind: 'decision' }).memories.map((m) => [m.title, m.version]), [['Units', 1]]);

  // A retention rule: a refusal is shown, a rule is saved and removes nothing, applying asks twice.
  btn('Save retention rule').click();
  await until(() => /whole number of days/.test(notice.textContent), 'an empty number of days is refused');
  assert.equal(bank().rules.length, 0);
  choose('Retention source', 'user');
  field('Days to keep', '30');
  btn('Save retention rule').click();
  await until(() => btn('Remove rule: Notes you wrote in every layer'), 'the rule');
  assert.deepEqual(bank().rules.map((r) => [r.source, r.scope, r.days, r.due]), [['user', null, 30, 0]]);
  assert.match(panel.textContent, /Notes you wrote in every layer · kept 30 days/);
  assert.match(panel.textContent, /Nothing is past it now\./);
  assert.equal(actions.harnessMemories({}).total, 2, 'saving a rule removed nothing');
  btn('Apply retention rules now').click();
  await until(() => /Nothing is past a rule\./.test(notice.textContent), 'nothing to remove');

  // One memory is now past two rules. Applying asks first, names one memory (not two), can be
  // called off, and deletes only on the second press.
  hub.open('w4', root, { paused: true }).harness.run('UPDATE memories SET updated_at=updated_at-? WHERE title=?', 100 * 86400000, 'Quiet hours');
  choose('Retention source', 'user'); choose('Retention layer', 'colony');
  field('Days to keep', '10');
  btn('Save retention rule').click();
  await until(() => btn('Remove rule: Notes you wrote in colony memory'), 'the second rule');
  assert.deepEqual([bank().rules.map((r) => r.due), bank().due], [[1, 1], 1], 'two rules cover the one old memory');
  btn('Apply retention rules now').click();
  await until(() => btn('Delete 1 memory for good') && btn('Keep them for now'), 'the question before deleting');
  assert.equal(btn('Delete 2 memories for good'), undefined);
  assert.equal(actions.harnessMemories({}).total, 2, 'the first press deleted nothing');
  btn('Keep them for now').click();
  await until(() => btn('Apply retention rules now') && !btn('Delete 1 memory for good'), 'called off');
  assert.equal(actions.harnessMemories({}).total, 2);
  btn('Apply retention rules now').click();
  await until(() => btn('Delete 1 memory for good'), 'asked again');
  btn('Delete 1 memory for good').click();
  await until(() => /1 memory removed by the retention rules\./.test(notice.textContent), 'removed on the second press');
  assert.deepEqual(actions.harnessMemories({}).memories.map((m) => m.title), ['Units']);
  btn('Remove rule: Notes you wrote in colony memory').click();
  await until(() => bank().rules.length === 1 && !btn('Remove rule: Notes you wrote in colony memory') && /Retention \(1\)/.test(panel.textContent), 'one rule left on the page');
  btn('Remove rule: Notes you wrote in every layer').click();
  await until(() => /Rule removed\. Nothing was deleted\./.test(notice.textContent) && bank().rules.length === 0, 'the rule is gone');

  // A summary is asked of an agent as a real task; the page says what was handed over.
  choose('Summary of', 'colony');
  btn('Ask for a summary').click();
  await until(() => /Asked for “Summary of colony knowledge” from 1 memory\./.test(notice.textContent), 'the summary task');
  const state = actions.harnessState();
  const task = state.tasks.find((x) => x.title === 'Summary of colony knowledge');
  assert.deepEqual([task.agentId, task.projectId, task.status], [atlas.id, project.id, 'queued']);
  assert.deepEqual(actions.harnessTask(task.id).sources.map((s) => [s.via, s.title]).sort(), [['summary', 'Units']]);
  assert.equal(state.approvals.length, 0);

  // Another world is opened in the same window. The form sends the agent and project it shows
  // there, not the ones it held from the world before.
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-memory-bank-b-'));
  t.after(() => fs.rmSync(other, { recursive: true, force: true }));
  world = { id: 'w5', root: other, paused: true };
  const pool = actions.harnessProjectCreate({ name: 'Tide pool' });
  const bryn = actions.harnessAgentCreate({ name: 'Bryn', profession: 'Scout', provider: { kind: 'scripted' } });
  actions.harnessMemoryCreate({ scope: 'colony', title: 'Salt', body: 'Salt keeps.' });
  document.getElementById('command-open').click();
  await until(() => btn('Open the memory archive (1)'), 'the other world in Command Mode');
  btn('Open the memory archive (1)').click();
  await until(() => /Bryn/.test(panel.querySelector('[aria-label="Summary by"]')?.textContent ?? '') && !/Atlas/.test(panel.querySelector('[aria-label="Summary by"]').textContent), 'the other world\'s agent in the form');
  assert.equal(panel.querySelector('[aria-label="Summary by"] option[value="' + bryn.id + '"]').textContent, 'Bryn (scripted, not AI)', 'who writes the summary is labelled');
  btn('Ask for a summary').click();
  await until(() => /Asked for “Summary of colony knowledge” from 1 memory\./.test(notice.textContent), 'the summary task in the other world');
  const there = actions.harnessState().tasks.find((x) => x.title === 'Summary of colony knowledge');
  assert.deepEqual([there.agentId, there.projectId], [bryn.id, pool.id]);
});
