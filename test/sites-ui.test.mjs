import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { HarnessHub } from '../src/harness/desktop.js';
import { sitesPanel } from '../src/ui/sites-panel.mjs';

// The way a control's name is heard: case, runs of spaces and the Unicode form of a letter make no difference.
const heard = s => String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const pause = () => new Promise(r => setTimeout(r, 3)); // records made in order, never in one millisecond
const GOOD = fs.readFileSync(new URL('../src/harness/site-templates/plain/index.html', import.meta.url), 'utf8');
// A stand-in for the app window's drawing. The real one is src/desktop/site-preview.js, checked in
// the real window by scripts/accept-ui.js.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('stand-in picture')]);

// The screen drawn by its own module over a real harness in a paused world. Only the page helpers
// are the test's own, so a press goes to the real action. Every draw checks that no two controls
// on the page are heard the same.
function stage(t, prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const drawn = [];
  const hub = new HarnessHub({ renderSite: async (req) => { drawn.push(req); return { png: PNG, width: req.width, height: 667, served: 2, blocked: 3, blank: false }; } });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const said = [];
  const ctx = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return api[key](...args); }, act: async fn => { try { await fn(); } catch (e) { said.push('Refused: ' + e.message); } }, say(m) { said.push(m); }, open() {}, node,
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; },
    row: group, box: group, text: s => node('p', s) };
  const draw = async () => {
    const el = await sitesPanel(ctx);
    const names = [...el.querySelectorAll('button, summary')].map(b => b.textContent)
      .concat([...el.querySelectorAll('[aria-label]')].map(x => x.getAttribute('aria-label')));
    const all = names.map(heard);
    assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two controls on the screen are heard the same');
    return { el, names, text: el.textContent, field: name => { const f = [...el.querySelectorAll('[aria-label]')].filter(x => x.getAttribute('aria-label') === name); assert.equal(f.length, 1, name); return f[0]; },
      press: async name => { const b = [...el.querySelectorAll('button')].filter(x => x.textContent === name); assert.equal(b.length, 1, name); await b[0].dispatchEvent(new document.defaultView.Event('click')); await pause(); await pause(); } };
  };
  return { api, harness, draw, said, drawn, root, event: name => new document.defaultView.Event(name) };
}

test('no two controls of the Web Studio are called the same, whatever a site is named', async t => {
  const { api, harness, draw } = stage(t, 'liminal-ui-site-names-');
  api.harnessProjectCreate({ name: 'Quay' });
  const projectId = api.harnessState().projects[0].id;
  // Named like the page's own labels, like another site's second press, and twice the same word in two Unicode forms.
  const names = ['Quay', 'new site', 'Start a site', 'Quay for good', 'the record of Quay', 'Caf\u00e9', 'Cafe\u0301'];
  const made = [];
  for (const [i, name] of names.entries()) { made.push(api.harnessSiteCreate({ projectId, name, folder: 'site' + i })); await pause(); }
  assert.deepEqual(api.harnessSites().sites.map(s => s.name), names, 'the names are kept as they were written');
  const shown = ['Quay', 'new site (2)', 'Start a site (2)', 'Quay for good (2)', 'the record of Quay', 'Caf\u00e9', 'Cafe\u0301 (2)'];
  let page = await draw();
  assert.deepEqual(page.names.filter(n => n.startsWith('Open ')), shown.map(n => 'Open ' + n));
  // Every site in turn, open and one press from removal: the draw itself checks the names.
  for (const [i, name] of shown.entries()) {
    fs.writeFileSync(path.join(harness.project(projectId).workspace, 'site' + i, 'index.html'), GOOD);
    await page.press('Open ' + name);
    page = await draw();
    await page.press('Remove the record of ' + name);
    page = await draw();
    assert.ok(page.names.includes('Remove the record of ' + name + ' for good'));
    await page.press('Keep ' + name);
    page = await draw();
    await page.press('Close ' + name);
    page = await draw();
  }
  void made;
});

test('a site goes from files to a checked, drawn and approved set of files on the page, and the page says when they changed', async t => {
  const { api, harness, draw, said, drawn, event } = stage(t, 'liminal-ui-site-flow-');
  const ada = harness.createAgent({ name: 'Ada', profession: 'Web writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  api.harnessProjectCreate({ name: 'Quay' });
  const project = harness.project(api.harnessState().projects[0].id);
  let page = await draw();
  assert.match(page.text, /Nothing here publishes or uploads: the app has no hosting\./);
  assert.match(page.text, /not thereby accessible/);
  // The page is drawn again on every live event: what was typed before one is still there after it.
  page.field('New site name').value = 'Lantern Quay';
  page.field('New site name').dispatchEvent(event('input'));
  page.field('New site brief').value = 'One page for the harbour shop.';
  page.field('New site brief').dispatchEvent(event('input'));
  page = await draw();
  assert.deepEqual([page.field('New site name').value, page.field('New site brief').value], ['Lantern Quay', 'One page for the harbour shop.']);
  await page.press('Save new site');
  assert.match(said.at(-1), /Started “Lantern Quay”\. Its files go in site\/\./);
  const id = api.harnessSites().sites[0].id;

  page = await draw();
  assert.equal(page.field('New site name').value, '', 'and a saved form starts empty again');
  assert.match(page.text, /0 files, 0 bytes\. Pages: none yet/);
  assert.ok(!page.names.includes('Check the pages of Lantern Quay'), 'nothing to check or draw without a page');
  assert.ok(page.names.includes('Agent to write Lantern Quay'));
  assert.match(page.field('Agent to write Lantern Quay').textContent, /Ada \(scripted, not AI\)/);
  await page.press('Add starter pages to Lantern Quay');
  assert.match(said.at(-1), /Starter pages written: index\.html, style\.css\. Every word in them is a placeholder\./);

  page = await draw();
  assert.match(page.text, /2 files, .* Pages: index\.html\./);
  assert.match(page.text, /Not checked yet\./);
  // In review needs a check of these files first.
  await page.press('Send Lantern Quay for review');
  assert.match(said.at(-1), /^Refused: Check these files first/);
  page = await draw();
  await page.press('Check the pages of Lantern Quay');
  assert.match(said.at(-1), /Checked: 0 findings\./);
  page = await draw();
  assert.match(page.text, /0 findings on 1 page\./);

  // A picture: the window's drawing (here a stand-in), shown as an image with words for it.
  await page.press('Draw Lantern Quay');
  assert.deepEqual(drawn, [{ workspace: project.workspace, folder: 'site', page: 'index.html', width: 375 }]);
  assert.match(said.at(-1), /Drawn\. 3 requests were refused while it was drawn\./);
  page = await draw();
  const img = page.el.querySelector('img.sites-picture');
  assert.equal(img.getAttribute('src'), 'data:image/png;base64,' + PNG.toString('base64'));
  assert.equal(img.getAttribute('alt'), 'Picture of index.html at 375 wide');
  assert.match(page.text, /index\.html at 375 wide, drawn .*, of these files\. 3 requests refused\./);
  await page.press('Put the picture away');
  page = await draw();
  assert.equal(page.el.querySelector('img.sites-picture'), null);

  await page.press('Send Lantern Quay for review');
  page = await draw();
  assert.ok(!page.names.includes('Agent to write Lantern Quay'), 'a site in review is not handed to an agent');
  await page.press('Approve Lantern Quay as these files');
  assert.match(said.at(-1), /Approved, for exactly these files\. Nothing was published or copied\./);
  page = await draw();
  assert.match(page.text, /Approved .*, for these files\./);
  assert.ok(page.names.includes('Copy Lantern Quay to a folder'));
  assert.match(page.text, /Hosting: not built\./);

  // A file changes after the approval: the page says so, the picture and the check are old, and there is nothing to copy.
  fs.writeFileSync(path.join(project.workspace, 'site', 'index.html'), GOOD.replace('<html lang="en">', '<html>'));
  page = await draw();
  assert.match(page.text, /The files changed after the approval, so these files are not approved\./);
  assert.match(page.text, /That was for other files: check again\./);
  assert.match(page.text, /of other files: draw it again/);
  assert.ok(!page.names.includes('Copy Lantern Quay to a folder'));
  await page.press('Show Lantern Quay, index.html at 375');
  page = await draw();
  assert.equal(page.el.querySelector('img.sites-picture').getAttribute('alt'), 'Picture of index.html at 375 wide, drawn from other files than the ones there now');
  await page.press('Check the pages of Lantern Quay');
  page = await draw();
  assert.match(page.text, /1 finding on 1 page\./);
  assert.match(page.text, /Line 2 · Accessibility · html-lang: /);
  await page.press('Send Lantern Quay back to draft');
  assert.equal(api.harnessSite(id).state, 'draft');
  void ada;
});
