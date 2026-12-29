import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { HarnessHub } from '../src/harness/desktop.js';
import { COMMIT_FILE_MAX, resolveProgram, scrubbedEnv } from '../src/harness/devtools.js';
import { labPanel, openLab } from '../src/ui/lab-panel.mjs';

const noGit = resolveProgram('git', scrubbedEnv()) ? false : 'git is not installed';

// The Development Lab drawn by its own module over a real harness in a paused world. Only the page
// helpers are the test's own, so a press goes to the real action.
function stage(t, prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.document = document; // the form of a check makes its boxes from the page itself
  t.after(() => { delete globalThis.document; });
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const said = [];
  const ctx = { call: async (key, ...args) => api[key](...args), act: async fn => { try { await fn(); } catch (e) { said.push('Refused: ' + e.message); } }, say(m) { said.push(m); }, node,
    button: (label, fn, primary, disabled) => { const b = node('button', label); b.disabled = !!disabled; b.addEventListener('click', fn); return b; },
    row: group, box: group, text: s => node('p', s) };
  const event = name => new document.defaultView.Event(name);
  const pause = () => new Promise(r => setTimeout(r, 3));
  const draw = async () => {
    const el = await labPanel(ctx);
    return { el, lines: [...el.querySelectorAll('p')].map(p => p.textContent), text: el.textContent,
      type: (name, value) => { const f = [...el.querySelectorAll('[aria-label]')].filter(x => x.getAttribute('aria-label') === name); assert.equal(f.length, 1, name); f[0].value = value; f[0].dispatchEvent(event('input')); },
      press: async name => { const b = [...el.querySelectorAll('button')].filter(x => x.textContent === name); assert.equal(b.length, 1, name); assert.ok(!b[0].disabled, name + ' can be pressed'); await b[0].dispatchEvent(event('click')); await pause(); await pause(); } };
  };
  return { api, harness, draw, said };
}
// A file of this size that takes no room on the disk.
const sparse = (ws, rel, bytes) => { const f = path.join(ws, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.closeSync(fs.openSync(f, 'a')); fs.truncateSync(f, bytes); };

test('the Lab says which files a commit leaves out: in the status, over a diff and when a commit is made', { skip: noGit }, async t => {
  const { api, harness, draw, said } = stage(t, 'liminal-ui-lab-');
  api.harnessProjectCreate({ name: 'Quay' });
  const p = harness.project(api.harnessState().projects[0].id), ws = p.workspace;
  api.harnessRepoInit(p.id);
  openLab(p.id);
  let page = await draw();
  assert.ok(page.lines.includes('No uncommitted changes.'));
  assert.ok(!/too large for a commit/.test(page.text), 'nothing left out, and nothing said of it');
  await page.press('Show diff');
  page = await draw();
  assert.ok(page.lines.includes('No changes against the last commit.'));
  await page.press('Hide diff');

  // One file, and nothing else changed: neither line says that nothing did.
  sparse(ws, 'raw/take.wav', COMMIT_FILE_MAX + 1);
  const one = '1 file is too large for a commit and left out: raw/take.wav (50.1 MB).';
  page = await draw();
  assert.ok(page.lines.includes('No uncommitted changes that a commit would take.'));
  assert.ok(page.lines.includes(one));
  await page.press('Show diff');
  page = await draw();
  assert.ok(page.lines.includes('Not in this diff: ' + one));
  assert.ok(page.lines.includes('Nothing else changed against the last commit.'));
  assert.ok(!page.lines.includes('No changes against the last commit.'));

  // More than it names, one of them a gigabyte, and one with a character that shows nothing.
  for (const n of [1, 2, 3, 4]) sparse(ws, `raw/${n}.mov`, 1024 ** 3);
  sparse(ws, 'a\u202eb.mov', COMMIT_FILE_MAX + 1);
  fs.writeFileSync(path.join(ws, 'notes.txt'), 'new\n');
  page = await draw();
  const many = page.lines.find(l => l.startsWith('6 files are too large for a commit and left out: '));
  assert.ok(many, page.lines.join(' | '));
  assert.match(many, / and 1 more\.$/);
  assert.match(many, /raw\/1\.mov \(1 GB\)/);
  assert.ok(many.includes('a?b.mov (50.1 MB)') && !many.includes('\u202e'));
  assert.ok(/Uncommitted changes \(1\)/.test(page.text) && /notes\.txt/.test(page.text));

  page.type('Commit message', 'Add notes');
  await page.press('Commit changes');
  assert.match(said.at(-1), /^Committed [0-9a-f]{7} \(1 file\)\. 6 files are too large for a commit and left out: .* and 1 more\.$/);
  // With none left out, the message ends at the commit.
  fs.rmSync(path.join(ws, 'raw'), { recursive: true }); fs.rmSync(path.join(ws, 'a\u202eb.mov'));
  fs.writeFileSync(path.join(ws, 'notes.txt'), 'newer\n');
  page = await draw();
  page.type('Commit message', 'Change notes');
  await page.press('Commit changes');
  assert.match(said.at(-1), /^Committed [0-9a-f]{7} \(1 file\)\.$/);
});
