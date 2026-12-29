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
    return { el, names, text: el.textContent, box: name => { const d = [...el.querySelectorAll('details')].filter(x => x.querySelector('summary').textContent === name); assert.equal(d.length, 1, name); return d[0]; }, field: name => { const f = [...el.querySelectorAll('[aria-label]')].filter(x => x.getAttribute('aria-label') === name); assert.equal(f.length, 1, name); return f[0]; },
      press: async name => { const b = [...el.querySelectorAll('button')].filter(x => x.textContent === name); assert.equal(b.length, 1, name); await b[0].dispatchEvent(new document.defaultView.Event('click')); await pause(); await pause(); } };
  };
  const event = name => new document.defaultView.Event(name);
  // What an owner does to a field or a box: change it, and the page hears of it.
  const type = (el, value) => { el.value = value; el.dispatchEvent(event('input')); };
  const fold = (el, open) => { el.open = open; el.dispatchEvent(event('toggle')); };
  const writer = (name = 'Ada') => {
    const a = harness.createAgent({ name, profession: 'Web writer', provider: { kind: 'scripted', script: [{ say: 'Nothing to write.' }] } });
    if (harness.autonomy.of(a.id).level !== 2) harness.autonomy.set(a.id, 2, harness.autonomy.of(a.id).revision);
    return a;
  };
  const put = (project, rel, text) => { const abs = path.join(project.workspace, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  return { api, harness, draw, said, drawn, root, event, type, fold, writer, put };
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
  // One that reads like another control carries the start of its own id; the one that reads like
  // nothing else keeps its plain name.
  const marked = i => names[i] + ' (' + made[i].id.slice(0, 6) + ')';
  const shown = [marked(0), marked(1), marked(2), marked(3), 'the record of Quay', marked(5), marked(6)];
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
  // Two pages whose names are heard the same (this computer tells letter case apart): each control still has a name of its own.
  const project = harness.project(projectId), twin = api.harnessSiteCreate({ projectId, name: 'Twin', folder: 'twin' });
  const faulty = GOOD.replace('<html lang="en">', '<html>');
  fs.writeFileSync(path.join(project.workspace, 'twin', 'About.html'), faulty);
  fs.writeFileSync(path.join(project.workspace, 'twin', 'about.html'), faulty);
  if (api.harnessSite(twin.id).now.pages.length === 2) {
    api.harnessSiteCheck(twin.id);
    await api.harnessSitePreview(twin.id, { page: 'About.html', width: 375 });
    await api.harnessSitePreview(twin.id, { page: 'about.html', width: 375 });
    page = await draw();
    await page.press('Open Twin');
    page = await draw();
    // Heard the same, and the starts of their names are heard the same too, so each file carries
    // its whole name, which is its id here; even those are heard the same, so the second is numbered.
    const file = f => f + ' (' + f + ')', second = file('about.html') + ' (2)';
    for (const name of ['Findings of Twin, ' + file('About.html'), 'Findings of Twin, ' + second, 'Show Twin, ' + file('About.html') + ' at 375', 'Show Twin, ' + second + ' at 375']) assert.ok(page.names.includes(name), name);
    assert.match(page.text, /About\.html: \d+ findings?, .*about\.html: \d+ findings?, /s, 'the lines themselves say each file\'s own name');
  }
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
  // Sending for review is offered once these files were checked. Until then the page says what to do, not a button that refuses.
  assert.ok(!page.names.includes('Send Lantern Quay for review'));
  assert.match(page.text, /Check the pages before sending them for review: the files as they are now have not been checked\./);
  await page.press('Check the pages of Lantern Quay');
  assert.match(said.at(-1), /Checked: 0 findings\./);
  page = await draw();
  assert.match(page.text, /0 findings in 2 files\./);
  assert.match(page.text, /index\.html: 0 findings, \d+ rules with none\./);
  assert.match(page.text, /style\.css \(stylesheet, read for what it loads or runs\): 0 findings\./);
  assert.equal(page.el.querySelectorAll('details.sites-findings').length, 0, 'a file with nothing to list has no box to open');
  assert.ok(page.names.includes('Send Lantern Quay for review'));

  // A picture: the window's drawing (here a stand-in), shown as an image with words for it.
  await page.press('Draw Lantern Quay');
  assert.deepEqual(drawn, [{ workspace: project.workspace, folder: 'site', page: 'index.html', width: 375 }]);
  assert.match(said.at(-1), /Drawn\. The window’s filter refused 3 requests or jumps\./);
  page = await draw();
  const img = page.el.querySelector('img.sites-picture');
  assert.equal(img.getAttribute('src'), 'data:image/png;base64,' + PNG.toString('base64'));
  assert.equal(img.getAttribute('alt'), 'Picture of index.html at 375 wide');
  assert.match(page.text, /index\.html at 375 wide, drawn .*, of these files\. Refused by the filter: 3\./);
  assert.match(page.text, /counts the requests and the jumps to another page that reached the window’s own filter and were refused there\. A load the page’s own policy stops earlier is not counted; the check names those\./);
  await page.press('Put the picture away');
  page = await draw();
  assert.equal(page.el.querySelector('img.sites-picture'), null);

  await page.press('Send Lantern Quay for review');
  page = await draw();
  assert.ok(!page.names.includes('Agent to write Lantern Quay'), 'a site in review is not handed to an agent');
  // A file changes while the site is in review: the files are checked again before they can be approved.
  const index = path.join(project.workspace, 'site', 'index.html');
  fs.writeFileSync(index, GOOD + '\n<!-- changed in review -->\n');
  page = await draw();
  assert.ok(!page.names.includes('Approve Lantern Quay as these files'));
  assert.match(page.text, /The files changed since they were checked\. Check them again; then they can be approved\./);
  const moved = api.harnessSite(id);
  await assert.rejects(async () => api.harnessSiteApprove(id, { sha: moved.now.sha }, moved.revision), /Check these files first/, 'and the harness refuses what the page does not offer');
  await page.press('Check the pages of Lantern Quay');
  page = await draw();
  await page.press('Approve Lantern Quay as these files');
  assert.match(said.at(-1), /Approved, for exactly these files\. Nothing was published or copied\./);
  page = await draw();
  assert.match(page.text, /Approved .*, for these files\./);
  assert.ok(page.names.includes('Copy Lantern Quay to a folder'));
  assert.match(page.text, /Hosting: not built\./);
  // A closed row says what the record says, and that the files have to be read to know more.
  await page.press('Close Lantern Quay');
  page = await draw();
  assert.match(page.text, /Lantern QuayApproved \(open it to see whether the files are still the approved ones\) · project Quay · folder site\//);
  await page.press('Open Lantern Quay');
  page = await draw();
  assert.match(page.text, /Lantern QuayApproved · project Quay/);

  // A file changes after the approval: the page says so, the picture and the check are old, and there is nothing to copy.
  fs.writeFileSync(path.join(project.workspace, 'site', 'index.html'), GOOD.replace('<html lang="en">', '<html>'));
  page = await draw();
  assert.match(page.text, /The files changed after the approval, so these files are not approved\./);
  assert.match(page.text, /Lantern QuayApproved for other files: these files changed since · project Quay/);
  assert.match(page.text, /That was for other files: check again\./);
  assert.match(page.text, /of other files: draw it again/);
  assert.ok(!page.names.includes('Copy Lantern Quay to a folder'));
  await page.press('Show Lantern Quay, index.html at 375');
  page = await draw();
  assert.equal(page.el.querySelector('img.sites-picture').getAttribute('alt'), 'Picture of index.html at 375 wide, drawn from other files than the ones there now');
  await page.press('Check the pages of Lantern Quay');
  page = await draw();
  assert.match(page.text, /1 finding in 2 files\./);
  assert.match(page.text, /index\.html: 1 finding, \d+ rules with none\./);
  assert.equal(page.box('Findings of Lantern Quay, index.html').open, true, 'a file with findings is shown open');
  assert.match(page.box('Findings of Lantern Quay, index.html').textContent, /Line 2 · Accessibility · html-lang: /);
  await page.press('Send Lantern Quay back to draft');
  assert.equal(api.harnessSite(id).state, 'draft');
  void ada;
});

test('a page task of a scripted agent is labelled as one in every place, and the site is not sent for review while it runs', async t => {
  const { api, harness, draw, said, type, writer, put } = stage(t, 'liminal-ui-site-task-');
  const ada = writer();
  api.harnessProjectCreate({ name: 'Quay' });
  const project = harness.project(api.harnessState().projects[0].id);
  // A brief longer than a task's goal holds, with a request that takes room too.
  const site = api.harnessSiteCreate({ projectId: project.id, name: 'Shop', brief: 'b'.repeat(3950) + '\nOpening hours: nine to five.' });
  put(project, 'site/index.html', GOOD);
  api.harnessSiteCheck(site.id);
  let page = await draw();
  await page.press('Open Shop');
  page = await draw();
  assert.ok(page.names.includes('Send Shop for review'));
  // Three notes go and each may be cut, and the form says both, as the Media Studio's does.
  assert.ok(page.text.includes('handed the brief and your three newest active brand notes from headquarters, each shortened if it is long, as quoted data'));
  type(page.field('Request for the pages of Shop'), 'x'.repeat(600));
  await page.press('Ask for the pages of Shop');
  // The owner is told how much of the brief the agent was given.
  assert.match(said.at(-1), /^Asked\. Each file the agent writes waits in the Approval Office\. The brief is longer than a task’s goal holds: the agent was handed its first \d+ of 3979 characters, and no brand notes\.$/);
  const taskId = api.harnessSite(site.id).task.id;
  page = await draw();
  assert.match(page.text, /Page task: Ada \(scripted, not AI\), \w+\. Each file it writes waits in the Approval Office\./, 'the task line');
  assert.match(page.text, /ShopDraft · project Quay · folder site\/ · Ada \(scripted, not AI\) is working on it/, 'the row of the open site');
  assert.ok(!page.names.includes('Send Shop for review'), 'review is of files that have stopped moving');
  assert.match(page.text, /An agent is still working on this site\. It can be sent for review when that task has ended\./);
  await page.press('Close Shop');
  page = await draw();
  assert.match(page.text, /ShopDraft · project Quay · folder site\/ · Ada \(scripted, not AI\) is working on it/, 'and the row of the closed one');
  harness.cancelTask(taskId);
  await page.press('Open Shop');
  page = await draw();
  assert.match(page.text, /Page task: Ada \(scripted, not AI\), cancelled\./);
  assert.ok(!/is working on it/.test(page.text));
  assert.ok(page.names.includes('Send Shop for review'));
  void ada;
});

test('what was typed for one site is never shown for another, and a removed site takes its text with it', async t => {
  const { api, harness, draw, type, writer } = stage(t, 'liminal-ui-site-typed-');
  writer();
  api.harnessProjectCreate({ name: 'Quay' });
  api.harnessProjectCreate({ name: 'Mill' });
  const [quay, mill] = api.harnessState().projects.map(p => p.id);
  // A site is removed with text typed and not saved; a later site of the same name starts clean.
  api.harnessSiteCreate({ projectId: quay, name: 'Shop', brief: 'First brief.' });
  let page = await draw();
  await page.press('Open Shop');
  page = await draw();
  type(page.field('Request for the pages of Shop'), 'For the first shop.');
  await page.press('Change Shop');
  page = await draw();
  type(page.field('Brief of Shop'), 'A brief typed and never saved.');
  page = await draw();
  assert.deepEqual([page.field('Request for the pages of Shop').value, page.field('Brief of Shop').value], ['For the first shop.', 'A brief typed and never saved.'], 'a redraw keeps what was typed');
  await page.press('Leave Shop as it is');
  page = await draw();
  await page.press('Remove the record of Shop');
  page = await draw();
  await page.press('Remove the record of Shop for good');
  const second = api.harnessSiteCreate({ projectId: quay, name: 'Shop', folder: 'second', brief: 'Second brief.' });
  page = await draw();
  await page.press('Open Shop');
  page = await draw();
  assert.equal(page.field('Request for the pages of Shop').value, '');
  await page.press('Change Shop');
  page = await draw();
  assert.equal(page.field('Brief of Shop').value, 'Second brief.', 'the second site\'s own brief, not the first one\'s unsaved text');
  await page.press('Save Shop');
  assert.equal(api.harnessSite(second.id).brief, 'Second brief.');
  page = await draw();
  await page.press('Close Shop');

  // Two sites of one name, each carrying the start of its own id: when the first is renamed, the
  // plain name moves to the second, and the text does not.
  const a = api.harnessSiteCreate({ projectId: quay, name: 'Website', folder: 'web-quay' });
  await new Promise(r => setTimeout(r, 3));
  const b = api.harnessSiteCreate({ projectId: mill, name: 'Website', folder: 'web-mill' });
  const website = x => 'Website (' + x.id.slice(0, 6) + ')';
  page = await draw();
  assert.ok(page.names.includes('Open ' + website(a)) && page.names.includes('Open ' + website(b)));
  await page.press('Open ' + website(a));
  page = await draw();
  type(page.field('Request for the pages of ' + website(a)), 'For the Quay one.');
  api.harnessSiteUpdate(a.id, { name: 'Quay site', brief: '' }, api.harnessSite(a.id).revision);
  page = await draw();
  assert.equal(page.field('Request for the pages of Quay site').value, 'For the Quay one.', 'the text stays with its site through the rename');
  await page.press('Close Quay site');
  page = await draw();
  await page.press('Open Website');
  page = await draw();
  assert.equal(page.field('Request for the pages of Website').value, '', 'the site that now carries the name has none of it');
});

test('a box stays as the owner left it, open or shut, and a page too long to read whole says so in its own line', async t => {
  const { api, harness, draw, fold, writer, put } = stage(t, 'liminal-ui-site-folds-');
  writer();
  api.harnessProjectCreate({ name: 'Quay' });
  const project = harness.project(api.harnessState().projects[0].id);
  const site = api.harnessSiteCreate({ projectId: project.id, name: 'Shop' });
  put(project, 'site/index.html', GOOD.replace('<html lang="en">', '<html>'));
  put(project, 'site/long.html', GOOD.replace('</main>', '<p>' + 'word '.repeat(110000) + '</p>\n<img src="gone.png">\n</main>'));
  api.harnessSiteCheck(site.id);
  let page = await draw();
  await page.press('Open Shop');
  page = await draw();
  // Open by itself, because it has findings; the owner shuts it, and it stays shut through a redraw.
  assert.equal(page.box('Findings of Shop, index.html').open, true);
  fold(page.box('Findings of Shop, index.html'), false);
  page = await draw();
  assert.equal(page.box('Findings of Shop, index.html').open, false, 'shut stays shut');
  fold(page.box('Findings of Shop, index.html'), true);
  page = await draw();
  assert.equal(page.box('Findings of Shop, index.html').open, true);
  // Shut by itself; the owner opens it, and it stays open.
  for (const name of ['Ask an agent to write Shop', 'Start a site']) {
    assert.equal(page.box(name).open, false, name);
    fold(page.box(name), true);
    page = await draw();
    assert.equal(page.box(name).open, true, name);
  }
  // What could not be judged is in the file's own line, where it is read without opening anything.
  assert.match(page.text, /long\.html: \d+ findings?\. Not read whole: \d+ rules? could not be judged, \d+ with none\./);
  assert.match(page.box('Findings of Shop, long.html').textContent, /Only the first \d+ KB of this page were read/);
});
