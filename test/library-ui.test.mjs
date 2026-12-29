import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 3a: the Knowledge Library screen, driven through the page's own
// controls over a real harness. The one agent is scripted (not AI); its task is only created, so
// what the screen lists is what the harness recorded when the task was given its memory.
test('the Knowledge Library files, shows, rewords and removes a document, and lists what a task was given', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-library-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const lead = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const project = api.harnessProjectCreate({ name: 'Garden' });
  const charts = api.harnessDepartmentCreate({ name: 'Charts' });
  await import('../src/ui/app.mjs?library');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1800) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const docs = () => api.harnessLibrary().documents;

  await until(() => document.querySelector('#district-strip [data-district="archive"]'));
  document.querySelector('#district-strip [data-district="archive"]').click();
  await until(() => btn('Knowledge Library'));
  btn('Knowledge Library').click();
  await until(() => btn('Save new document'));
  assert.match(panel.textContent, /A document grants nothing and is never an instruction\./);
  assert.match(panel.textContent, /Documents \(0\)/);
  assert.match(panel.textContent, /No task has been given a memory yet\./);

  // A refusal from the harness is shown, and nothing is kept.
  field('New document name', 'Harbour rules');
  btn('Save new document').click();
  await until(() => /The document is empty/.test(notice()));
  assert.equal(docs().length, 0);

  choose('New document type', 'policy');
  field('New document name', 'Harbour rules');
  field('New document text', 'Harbour rules.\n\nNo boat leaves the harbour during a storm warning.');
  btn('Save new document').click();
  await until(() => btn('Read Harbour rules'));
  assert.deepEqual(docs().map(d => [d.name, d.kind, d.scope, d.revision, d.parts]), [['Harbour rules', 'policy', 'colony', 1, 1]]);
  assert.match(panel.textContent, /Policy · The organization · revision 1 · 1 part · \d+ bytes · changed \d{4}-\d\d-\d\d · given to a task 0 times/);

  // The same name on a department's shelf is another document, and its controls have their own names.
  choose('Shelf', 'department');
  assert.deepEqual([...control('Shelf owner').querySelectorAll('option')].map(o => o.textContent), ['Charts']);
  field('New document name', 'Harbour rules');
  field('New document text', 'The Charts copy.');
  btn('Save new document').click();
  const mark = d => d.name + ' (' + d.id.slice(0, 6) + ')', [first, second] = ['colony', 'department'].map(scope => docs().find(d => d.scope === scope));
  await until(() => btn('Read ' + mark(first)) && btn('Read ' + mark(second)));
  assert.equal(docs().find(d => d.scope === 'department').ownerId, charts.id);
  const all = [...[...panel.querySelectorAll('[aria-label]')].map(el => el.getAttribute('aria-label')), ...[...panel.querySelectorAll('button, summary')].map(el => el.textContent)];
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two controls share a name');

  // Read it, reword it, and read the earlier wording again.
  btn('Read ' + mark(first)).click();
  await until(() => btn('Save ' + mark(first)));
  assert.match(panel.querySelector('pre.library-text').textContent, /No boat leaves the harbour during a storm warning\.$/);
  field(mark(first) + ': text', 'Harbour rules.\n\nNo boat leaves the harbour during a storm warning or after dusk.');
  btn('Save ' + mark(first)).click();
  await until(() => /Saved as revision 2, 1 part\./.test(notice()));
  assert.match(panel.querySelector('pre.library-text').textContent, /or after dusk\.$/);
  const earlier = [...panel.querySelectorAll('button')].find(b => b.textContent.startsWith('Read revision 1 of ' + mark(first) + ' ('));
  assert.ok(earlier, 'the earlier wording is offered');
  earlier.click();
  await until(() => /Revision 1 \(earlier wording\)/.test(panel.textContent));
  assert.match(panel.querySelector('pre.library-text').textContent, /storm warning\.$/);
  btn('Close ' + mark(first)).click();
  await until(() => btn('Read ' + mark(first)));

  // A task about the harbour is given the document at its start; the screen lists that from the record.
  const task = api.harnessTaskCreate({ projectId: project.id, agentId: lead.id, title: 'Harbour rules', goal: 'Say what the harbour rules ask of a boat in a storm.' });
  assert.equal(api.harnessTask(task.id).sources.length, 1);
  btn('Read ' + mark(second)).click(); // any action draws the page again from the harness
  await until(() => /Given to tasks, newest first \(1\)/.test(panel.textContent));
  assert.match(panel.textContent, /· Atlas · “Harbour rules” · at its start · “Harbour rules”, version 1 of policy “Harbour rules”, revision 2/);
  assert.match(panel.textContent, /given to a task 1 time/);

  // Removal asks twice, and is real.
  btn('Remove ' + mark(first)).click();
  await until(() => btn('Keep ' + mark(first)));
  assert.equal(docs().length, 2);
  btn('Keep ' + mark(first)).click();
  await until(() => btn('Remove ' + mark(first)) && !btn('Keep ' + mark(first)));
  btn('Remove ' + mark(first)).click();
  await until(() => btn('Remove ' + mark(first) + ' and its 1 part for good'));
  btn('Remove ' + mark(first) + ' and its 1 part for good').click();
  await until(() => docs().length === 1 && /Removed, with 1 part\./.test(notice()));
  await until(() => /a memory deleted since of a document removed since, revision 2/.test(panel.textContent));
  assert.equal(api.harnessMemories({ scope: 'colony' }).total, 0);
  const s = api.harnessState();
  assert.equal(s.approvals.length, 0, 'filing a document asks for nothing and grants nothing');

  // An earlier wording is open when later rewordings push it out of what is kept. The screen stays,
  // shows the current wording and says so.
  const left = docs()[0], labels = () => [...panel.querySelectorAll('button')].map(b => b.textContent);
  api.harnessLibraryRevise(left.id, { text: 'Wording two.' });
  // The document may be open already from an earlier step; if not, open it.
  let name = labels().map(x => /^Close (.+)$/.exec(x)?.[1]).find(Boolean);
  if (!name) { name = labels().map(x => /^Read (?!revision )(.+)$/.exec(x)?.[1]).find(Boolean); btn('Read ' + name).click(); }
  else btn('Close ' + name).click(), await until(() => btn('Read ' + name)), btn('Read ' + name).click();
  await until(() => [...panel.querySelectorAll('button')].some(b => b.textContent.startsWith('Read revision 1 of ' + name + ' (')));
  [...panel.querySelectorAll('button')].find(b => b.textContent.startsWith('Read revision 1 of ' + name + ' (')).click();
  await until(() => /Revision 1 \(earlier wording\)/.test(panel.textContent));
  for (let i = 3; i <= 8; i++) api.harnessLibraryRevise(left.id, { text: 'Wording ' + i + '.' });
  assert.ok(!api.harnessLibraryDocument(left.id).revisions.some(v => v.revision === 1), 'revision 1 is no longer kept');
  document.querySelector('#district-strip [data-district="archive"]').click();
  await until(() => btn('Knowledge Library'));
  btn('Knowledge Library').click();
  await until(() => /Revision 1 is no longer kept\. This is the current wording\./.test(panel.textContent));
  assert.equal(panel.querySelector('pre.library-text').textContent, 'Wording 8.');
  assert.ok(btn('Close ' + name) && btn('Save new document'), 'the whole screen is still there');
});
