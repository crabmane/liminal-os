import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 2c: the Training Academy screen, driven through the page's own
// controls over a real harness. The lead uses the scripted provider (not AI).
test('the Training Academy writes, rewords, retires and switches on instructions, and turns a correction into one', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-academy-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const lead = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const project = api.harnessProjectCreate({ name: 'Archive Wing' });
  api.harnessPersonnelReview(lead.id, { rating: 'corrected', note: 'Dates go first.' });
  await import('../src/ui/app.mjs?academy');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1200) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const book = () => api.harnessAcademy();

  await until(() => document.querySelector('#district-strip [data-district="residential"]'));
  document.querySelector('#district-strip [data-district="residential"]').click();
  await until(() => btn('HR Department'));
  btn('HR Department').click();
  await until(() => btn('Training Academy'));
  btn('Training Academy').click();
  await until(() => btn('Save instruction'));
  assert.match(panel.textContent, /No model is trained or tuned here, and an instruction cannot change a tool, an approval or an autonomy level\./);
  assert.match(panel.textContent, /Standing instructions \(0\)/);
  assert.equal(control('Instruction owner').disabled, true, 'an instruction for everyone names no owner');

  field('New instruction title', 'Dates first');
  field('New instruction words', 'Start every note with the date.');
  btn('Save instruction').click();
  await until(() => btn('Retire Dates first'));
  assert.deepEqual(book().instructions.map(x => [x.scope, x.ownerId, x.title, x.version]), [['colony', null, 'Dates first', 1]]);
  assert.match(panel.textContent, /Instruction · for Everyone · version 1 · given to 0 task\(s\)/);

  // For one project: the owner list follows the choice.
  choose('Instruction is for', 'project');
  assert.equal(control('Instruction owner').disabled, false);
  assert.deepEqual([...control('Instruction owner').querySelectorAll('option')].map(o => o.textContent), ['Archive Wing']);
  field('New instruction title', 'Shelf marks');
  field('New instruction words', 'Shelf marks are four digits.');
  btn('Save instruction').click();
  await until(() => btn('Retire Shelf marks'));
  assert.deepEqual(book().instructions.find(x => x.title === 'Shelf marks').ownerId, project.id);

  // A task started now is really given both, and the screen counts it.
  const task = api.harnessTaskCreate({ agentId: lead.id, projectId: project.id, title: 'Catalogue', goal: 'List the shelf.' });
  assert.equal(hub.open('w', root).harness.academy.applied(task.id).length, 2);

  field('Dates first: words', 'Start every note with the date, YYYY-MM-DD.');
  btn('Save Dates first').click();
  await until(() => /version 2 · given to 1 task\(s\)/.test(panel.textContent));
  assert.equal(book().instructions.find(x => x.title === 'Dates first').version, 2);

  btn('Make this a standing instruction for Atlas').click();
  await until(() => btn('Retire Correction: Dates go first.'));
  assert.match(panel.textContent, /Corrections from reviews \(0\)/);
  assert.match(panel.textContent, /Correction · for agent: Atlas · version 1/);

  btn('Retire Shelf marks').click();
  await until(() => btn('Switch on Shelf marks'));
  assert.deepEqual([book().instructions.length, book().retired.length], [2, 1]);
  btn('Switch on Shelf marks').click();
  await until(() => btn('Retire Shelf marks'));
  assert.equal(book().retired.length, 0);

  // A refusal from the harness is shown and nothing is kept.
  field('New instruction title', 'Empty');
  btn('Save instruction').click();
  await until(() => /Write the instruction/.test(notice()));
  assert.equal(book().instructions.length, 3);

  // Two instructions may share a title, and one agent may have several corrections. No two controls share a name.
  api.harnessAcademyAdd({ scope: 'colony', title: 'Dates first', body: 'A second one with the same title.' });
  api.harnessPersonnelReview(lead.id, { rating: 'corrected', note: 'Units go last.' });
  api.harnessPersonnelReview(lead.id, { rating: 'corrected', note: 'Sign every table.' });
  btn('Retire Shelf marks').click(); // any action draws the page again from the harness
  const mark = (title, id) => title + ' (' + String(id).slice(0, 6) + ')';
  await until(() => btn('Switch on Shelf marks') && book().instructions.filter(x => x.title === 'Dates first').every(x => btn('Retire ' + mark(x.title, x.id))));
  const all = [...[...panel.querySelectorAll('[aria-label]')].map(el => el.getAttribute('aria-label')), ...[...panel.querySelectorAll('button, summary')].map(el => el.textContent)];
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two controls share a name');
  // Three corrections share the words, so each open one carries the start of its own id.
  const open = book().corrections.filter(c => !c.instructionId);
  assert.equal(open.length, 2);
  assert.ok(!btn('Make this a standing instruction for Atlas') && open.every(c => btn(mark('Make this a standing instruction for Atlas', c.reviewId))));
});
