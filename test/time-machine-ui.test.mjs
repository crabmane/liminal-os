import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { timeMachinePanel } from '../src/ui/time-machine-panel.mjs';
import { useDocument } from './dom.mjs';

const require = createRequire(import.meta.url);
const { Multiverse } = require('../src/core/multiverse.js');
const { Harness } = require('../src/harness');
const { timeMachineApi } = require('../src/desktop/time-machine-api.js');
const { tempDir } = require('./tempdir.js');

function page(t, call) {
  const { document } = parseHTML('<main></main>');
  useDocument(t, document);
  const node = (tag, value, attrs = {}) => { const e = document.createElement(tag); if (value != null) e.textContent = value; for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v === true ? '' : String(v)); return e; };
  const wrap = (name) => (...c) => { const d = node('div', null, { class: name }); d.append(...c); return d; };
  let pending, section, said = '', acts = 0;
  const ctx = { node, text: (v) => node('p', v), box: wrap('readout'), row: wrap('row'), call, say: (m) => { said = m; }, open: () => {},
    button: (label, fn) => { const b = node('button', label); b.onclick = fn; return b; },
    act: (fn) => { acts++; pending = Promise.resolve().then(fn).catch((e) => { said = e.message; }); return pending; } };
  const draw = async (panel) => { section = await panel(ctx); document.querySelector('main').replaceChildren(section); return section; };
  const buttons = () => [...document.querySelector('main').querySelectorAll('button')];
  const press = async (label, panel) => {
    const b = buttons().find((x) => x.textContent === label || x.textContent.startsWith(label));
    assert.ok(b, `no button ${label}: ${buttons().map((x) => x.textContent).join(' | ')}`);
    b.onclick(); await pending; await draw(panel);
  };
  return { draw, press, buttons, said: () => said, acts: () => acts, section: () => document.querySelector('main').firstElementChild ?? section };
}

test('the archive shows a sealed backup, looks inside it and brings one file back', async (t) => {
  const base = fs.realpathSync(tempDir('time-machine-ui-')), worlds = new Multiverse(path.join(base, 'profile'));
  const harness = new Harness(path.join(worlds.active.root, 'harness'));
  t.after(() => { harness.close(); worlds.close(); });
  const project = harness.createProject({ name: 'Atlas' }), file = path.join(project.workspace, 'notes.txt');
  fs.writeFileSync(file, 'first words');
  const api = timeMachineApi({ profile: path.join(base, 'profile'), worlds: () => worlds, choose: {}, confirm: async () => true,
    current: () => ({ id: 'default', label: 'Closing Shift', mall: worlds.active, harness }) });
  const p = page(t, async (name, ...args) => api.actions[name](...args));
  await p.draw(timeMachinePanel);
  const type = (label, value) => { const e = p.section().querySelector(`input[aria-label="${label}"]`); e.value = value; e.dispatchEvent(new e.ownerDocument.defaultView.Event('input')); };
  type('Passphrase for the new backup', 'correct horse battery');
  type('Passphrase again', 'correct horse battery');
  await p.press('Back up now', timeMachinePanel);
  assert.match(p.section().textContent, / · sealed · checked /, p.said());
  assert.ok(!p.section().innerHTML.includes('correct horse'), 'the passphrase is not left on the page');

  fs.writeFileSync(file, 'second words');
  await p.press('Open ', timeMachinePanel);
  type('Passphrase of the opened backup', 'correct horse battery');
  await p.press('Look inside', timeMachinePanel);
  assert.match(p.section().textContent, /Compared with Atlas now: 0 not in the backup, 1 changed, 0 gone\./, p.said());
  await p.press('Compare the picked file of Atlas', timeMachinePanel);
  assert.deepEqual([...p.section().querySelectorAll('pre')].map((e) => e.textContent), ['first words', 'second words']);
  await p.press('Bring back the picked file of Atlas', timeMachinePanel);
  assert.equal(fs.readFileSync(file, 'utf8'), 'first words');
  assert.match(p.section().textContent, /A safety backup was made first\./);

  const names = p.buttons().map((b) => b.textContent).concat([...p.section().querySelectorAll('input,select')].map((e) => e.getAttribute('aria-label') ?? e.parentNode.textContent));
  assert.equal(new Set(names).size, names.length, 'every control has a name of its own: ' + names.filter((n, i) => names.indexOf(n) !== i));
});

test('Time Machine claims nothing about the operating system except that it is not covered', () => {
  const { NOTE } = require('../src/core/time-machine.js'), { FILES_NOTE } = require('../src/core/backup.js');
  const read = (file) => fs.readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
  const all = [NOTE, FILES_NOTE, read('core/time-machine.js'), read('desktop/time-machine-api.js'), read('ui/time-machine-panel.mjs'), read('ui/panels.mjs'), read('core/city/types.mjs')].join('\n');
  const claims = all.split(/(?<=[.!?])\s|\n/).filter((s) => /operating system|whole computer|system restore/i.test(s));
  assert.ok(claims.length, 'the page says what it does not cover');
  for (const sentence of claims) assert.match(sentence, /does not/, sentence);
});

function world(t) {
  const base = fs.realpathSync(tempDir('time-machine-ui-')), worlds = new Multiverse(path.join(base, 'profile'));
  const harness = new Harness(path.join(worlds.active.root, 'harness'));
  t.after(() => { harness.close(); worlds.close(); });
  const project = harness.createProject({ name: 'Atlas' });
  const put = (name, value) => fs.writeFileSync(path.join(project.workspace, name), value);
  let active = 'default';
  const api = timeMachineApi({ profile: path.join(base, 'profile'), worlds: () => worlds, choose: {}, confirm: async () => true,
    current: () => ({ id: active, label: 'Closing Shift', mall: worlds.active, harness }) });
  return { base, project, put, api, go: (id) => { active = id; } };
}
const typer = (p) => (label, value) => { const e = p.section().querySelector(`input[aria-label="${label}"]`); e.value = value; e.dispatchEvent(new e.ownerDocument.defaultView.Event('input')); };

test('another world’s page starts with nothing typed, made or opened in the last one', async (t) => {
  const w = world(t);
  w.put('notes.txt', 'first');
  const p = page(t, async (name, ...args) => w.api.actions[name](...args));
  await p.draw(timeMachinePanel);
  await p.press('Back up now', timeMachinePanel);
  typer(p)('Passphrase for the new backup', 'correct horse battery');
  await p.press('Open ', timeMachinePanel);
  assert.match(p.section().textContent, /Made: .*Opened:/s);
  w.go('22222222-2222-2222-2222-222222222222');
  await p.draw(timeMachinePanel);
  assert.doesNotMatch(p.section().textContent, /Made: |Opened:/);
  assert.equal(p.section().querySelector('input[aria-label="Passphrase for the new backup"]').value, '');
});

test('what was written is said even if the backup cannot be looked into again, and a hard link is not called added', async (t) => {
  const w = world(t);
  w.put('notes.txt', 'first');
  let looks = 0;
  const p = page(t, async (name, ...args) => {
    if (name === 'tmLook' && ++looks > 1) throw Error('That backup is not there any more.');
    return w.api.actions[name](...args);
  });
  await p.draw(timeMachinePanel);
  await p.press('Back up now', timeMachinePanel);
  w.put('notes.txt', 'second');
  fs.linkSync(path.join(w.project.workspace, 'notes.txt'), path.join(w.base, 'other-name'));
  w.put('linked.txt', 'x');
  fs.linkSync(path.join(w.project.workspace, 'linked.txt'), path.join(w.base, 'another'));
  await p.press('Open ', timeMachinePanel);
  await p.press('Look inside', timeMachinePanel);
  assert.match(p.section().textContent, /1 not in the backup/);
  assert.doesNotMatch(p.section().textContent, /added/i);
  fs.unlinkSync(path.join(w.base, 'other-name'));
  await p.press('Bring back the files of Atlas', timeMachinePanel);
  assert.match(p.said(), /1 file written into Atlas\. A safety backup was made first\. It is not sealed\./);
  assert.match(p.section().textContent, /1 file written into Atlas/);
});

test('a picked file that another backup lacks is not what the buttons act on', async (t) => {
  const w = world(t);
  w.put('a.txt', 'a');
  const older = await w.api.actions.tmBackup({ label: 'older' });
  w.put('b.txt', 'b');
  await w.api.actions.tmBackup({ label: 'newer' });
  const asked = [];
  const p = page(t, async (name, ...args) => { asked.push([name, ...args]); return w.api.actions[name](...args); });
  const open = async (label) => {
    const b = p.buttons().find((x) => x.textContent.startsWith('Open ') && x.textContent.endsWith(' ' + label));
    await p.press(b.textContent, timeMachinePanel);
    await p.press('Look inside', timeMachinePanel);
  };
  await p.draw(timeMachinePanel);
  await open('newer');
  const select = p.section().querySelector('select[aria-label="One file of Atlas"]');
  for (const o of select.querySelectorAll('option')) o.selected = o.value === 'b.txt';
  select.dispatchEvent(new select.ownerDocument.defaultView.Event('change'));
  await open('older');
  await p.press('Compare the picked file of Atlas', timeMachinePanel);
  assert.equal(asked.filter(([n]) => n === 'tmFile').at(-1)[2].path, 'a.txt', older.file);
});

test('a page drawn during a backup follows it, and offers no cancel while the second copy is made', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const w = world(t);
  let progress = { bytes: 1024, total: 4096, second: false };
  const p = page(t, async (name, ...args) => (name === 'tmState' ? { ...w.api.actions.tmState(), progress } : w.api.actions[name](...args)));
  await p.draw(timeMachinePanel);
  const cancel = () => p.buttons().find((b) => b.textContent === 'Cancel the backup');
  const settle = async () => { for (let i = 0; i < 6; i++) await null; };
  assert.equal(cancel().hidden, false);
  progress = { bytes: 4096, total: 4096, second: true };
  t.mock.timers.tick(500); await settle();
  assert.match(p.section().textContent, /second folder and reading it back/);
  assert.equal(cancel().hidden, true);
  progress = null;
  t.mock.timers.tick(500); await settle();
  assert.doesNotMatch(p.section().textContent, /reading it back/);
});

test('when a followed backup ends the page is drawn anew without an action, and not while the person types in it', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const w = world(t);
  let progress = { bytes: 1024, total: 4096, second: false }, focused = null;
  const p = page(t, async (name, ...args) => (name === 'tmState' ? { ...w.api.actions.tmState(), progress } : w.api.actions[name](...args)));
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => focused });
  await p.draw(timeMachinePanel);
  const settle = async () => { for (let i = 0; i < 40; i++) await null; };
  const first = p.section(), acts = p.acts();
  focused = first.querySelector('input');
  progress = null;
  t.mock.timers.tick(500); await settle();
  assert.ok(p.section() === first, 'the field being typed in is left alone');
  focused = null;
  t.mock.timers.tick(500); await settle();
  assert.ok(p.section() !== first, 'then the archive is read again');
  assert.equal(p.acts(), acts, 'nothing said was cleared and no focus was moved');
});
