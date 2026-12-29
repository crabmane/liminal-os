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

// The Memory Archive from the window: browse, add, edit with versions, search, delete, file a
// pasted document and a project file, and merge duplicates, all against a real harness.
test('the Memory Archive adds, edits, searches, deletes, files documents and merges duplicates', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-memory-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w3', root, paused: true }));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w3', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: true, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: () => {},
  };
  const project = actions.harnessProjectCreate({ name: 'Moon garden' });
  actions.harnessMemoryCreate({ scope: 'colony', title: 'Quiet hours', body: 'No construction after midnight.' });
  await import('../src/ui/app.mjs?memory');
  const until = async (ok, label) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const notice = document.getElementById('notice');
  const btn = (text, scope = panel) => [...scope.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const titles = () => [...panel.querySelectorAll('[data-memory] strong')].map((s) => s.textContent);
  const total = () => actions.harnessMemories({}).total;

  document.getElementById('command-open').click();
  await until(() => btn('Open the memory archive (1)'), 'memory button in Command Mode');
  btn('Open the memory archive (1)').click();
  await until(() => panel.querySelector('.memory-list'), 'archive list');
  assert.equal(panel.querySelector('h2').textContent, 'Memory Archive · colony memory');
  assert.deepEqual(titles(), ['Quiet hours']);
  assert.match(panel.querySelector('[data-memory]').textContent, /colony knowledge · written by the user · version 1/);

  choose('New memory layer', 'project');
  await until(() => panel.querySelector('[aria-label="New memory owner"]'), 'owner picker');
  assert.equal(panel.querySelector('[aria-label="New memory owner"]').value, project.id);
  assert.equal(btn('Save memory').disabled, true);
  field('Memory title', 'Frost cover');
  field('Memory text', 'Cover seedlings below four degrees.');
  assert.equal(btn('Save memory').disabled, false);
  await acted(() => btn('Save memory').click(), 'memory saved');
  assert.equal(total(), 2);
  await until(() => panel.querySelector('[data-open-memory]'), 'new memory opened');
  assert.match(panel.querySelector('[data-open-memory]').textContent, /project memory \(Moon garden\)/);

  await acted(() => btn('Edit').click(), 'edit form');
  field('Memory text', 'Cover seedlings below five degrees.');
  await acted(() => btn('Save changes').click(), 'edit saved');
  await until(() => /Earlier versions/.test(panel.textContent), 'history');
  assert.match(panel.querySelector('.memory-history').textContent, /Version 1 · \d{4}-\d\d-\d\d · Frost cover/);
  assert.match(panel.querySelector('.memory-body').textContent, /five degrees/);

  field('Search memories', 'seedling');
  await acted(() => btn('Search').click(), 'searched');
  await until(() => titles().length === 1, 'search narrowed');
  assert.deepEqual(titles(), ['Frost cover']);
  field('Search memories', '');
  await acted(() => btn('Search').click(), 'search cleared');
  await until(() => titles().length === 2, 'search cleared');

  await acted(() => btn('Delete').click(), 'delete asked');
  assert.match(panel.textContent, /Agents can no longer recall it/);
  await acted(() => btn('Delete for good').click(), 'deleted');
  assert.equal(total(), 1);
  assert.equal(notice.textContent, 'Memory deleted.');

  field('Document name', 'Pump manual');
  field('Document text', 'Prime the pump before the first watering.\n\nDrain it before frost.');
  await acted(() => btn('File pasted text').click(), 'document filed');
  assert.equal(notice.textContent, 'Filed 1 part of “Pump manual”.');
  fs.mkdirSync(path.join(project.workspace, 'notes'));
  fs.writeFileSync(path.join(project.workspace, 'notes', 'beds.md'), 'Bed three gets the beans.');
  field('File in the project workspace', '../outside.md');
  btn('File from the project').click();
  await until(() => /inside the project workspace/.test(notice.textContent), 'a path outside the workspace is refused');
  field('File in the project workspace', 'notes/beds.md');
  await acted(() => btn('File from the project').click(), 'file filed');
  assert.equal(notice.textContent, 'Filed 1 part of “notes/beds.md”.');
  await until(() => titles().includes('notes/beds.md'), 'file listed');
  assert.match(panel.querySelector('[data-layer="project"]').textContent, /from document/);

  actions.harnessMemoryCreate({ scope: 'colony', title: 'Quiet hours again', body: 'No construction after midnight.' });
  await acted(() => btn('Find exact duplicates').click(), 'duplicates listed');
  assert.match(panel.querySelector('.memory-duplicates').textContent, /Quiet hours.*2 copies, the oldest is kept/);
  assert.equal(total(), 4, 'nothing is removed before the person confirms');
  await acted(() => btn('Merge these duplicates').click(), 'merged');
  assert.equal(panel.querySelector('.memory-duplicates'), null);
  assert.equal(notice.textContent, '1 duplicate memory merged.');
  assert.equal(total(), 3);
  // accept-ui reads the first "#<number>" on the page as a receipt id; the archive adds none.
  assert.doesNotMatch(panel.querySelector('.memory-archive').textContent, /#\d/);
});
