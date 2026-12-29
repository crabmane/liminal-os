import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';
import { studioPanel, place, visible, COMPARE, MOVED } from '../src/ui/studio-panel.mjs';
import { commandPanel } from '../src/ui/command-panel.mjs';

const require = createRequire(import.meta.url);
const mediaFiles = require('../src/harness/media-files.js');
const { FILE, STALE } = require('../src/harness/media.js');

// What stands over a form whose text was typed against another one, before and after its first save was refused.
const FIRST_SAVE = 'The saved text changed after you began to write here. Compare it with what stands below. The first save is refused, so that nothing is lost unseen; a second one puts what stands below in its place.';
const NEXT_SAVE = 'The saved text changed after you began to write here. Saving puts what stands below in its place.';

// The way a control's name is heard: case, runs of spaces and the Unicode form of a letter make no difference.
const heard = s => String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const pause = () => new Promise(r => setTimeout(r, 3)); // records made in order, never in one millisecond
const sha = b => createHash('sha256').update(b).digest('hex');
const hex = s => Buffer.from(s.replace(/\s/g, ''), 'hex');
// A PNG's real header, and one more letter after it, so each letter is another file. Nothing here needs an image program.
const png = (letter = '') => Buffer.concat([hex('89504e470d0a1a0a 0000000d'), Buffer.from('IHDR'), hex('00000001 00000001 08060000001f15c489'), Buffer.from(letter)]);
const SRT = '1\n00:00:01,000 --> 00:00:03,500\nThe tide is in.\n\n2\n00:00:04,000 --> 00:00:06,000\nCome and see.';

// The screen drawn by its own module over a real harness in a paused world. Only the page helpers
// are the test's own, so a press goes to the real action, and a press is over when its action is.
// Every draw checks that no two controls on the page are heard the same, and that the page holds
// nothing that would load, show, play or run a file.
function stage(t, prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const hub = new HarnessHub();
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
  // As the app does it: what is handed over is appended, so a missing piece would be written on the page as a word.
  const group = (...els) => { const d = node('div'); for (const e of els) assert.ok(e?.nodeType, 'a row or a box is handed elements only'); d.append(...els); return d; };
  const said = [], opened = [];
  let acting = null;
  const ctx = { call: async (key, ...args) => { if (args.length > 3 || !Object.hasOwn(api, key)) throw Error('Unknown operation.'); return api[key](...args); },
    act: fn => { acting = (async () => { try { await fn(); } catch (e) { said.push('Refused: ' + e.message); } })(); return acting; },
    say(m) { said.push(m); }, open(id) { opened.push(id); }, node,
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; },
    row: group, box: group, text: s => node('p', s) };
  const event = name => new document.defaultView.Event(name);
  const draw = async () => {
    const el = await studioPanel(ctx);
    const names = [...el.querySelectorAll('button, summary')].map(b => b.textContent)
      .concat([...el.querySelectorAll('[aria-label]')].map(x => x.getAttribute('aria-label')));
    const all = names.map(heard);
    assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two controls on the screen are heard the same');
    assert.equal(el.querySelectorAll('img, svg, video, audio, picture, source, iframe, object, embed, script, link, a, [src], [href], [onload], [onclick], [onerror]').length, 0, 'no part of the page is a file or loads one');
    const only = (found, name) => { assert.equal(found.length, 1, name); return found[0]; };
    return { el, names, text: el.textContent, lines: [...el.querySelectorAll('p')].map(p => p.textContent), has: name => names.includes(name),
      box: name => only([...el.querySelectorAll('details')].filter(x => x.querySelector('summary').textContent === name), name),
      field: name => only([...el.querySelectorAll('[aria-label]')].filter(x => x.getAttribute('aria-label') === name), name),
      press: async name => { acting = null; only([...el.querySelectorAll('button')].filter(x => x.textContent === name), name).dispatchEvent(event('click')); await acting; await pause(); } };
  };
  // What an owner does to a field, a list or a box: change it, and the page hears of it.
  const type = (el, value) => { el.value = value; el.dispatchEvent(event('input')); };
  const pick = (el, words) => {
    const options = [...el.querySelectorAll('option')], want = options.filter(o => o.textContent.includes(words));
    assert.equal(want.length, 1, words);
    for (const o of options) o.removeAttribute('selected');
    want[0].setAttribute('selected', ''); el.dispatchEvent(event('change'));
  };
  const fold = (el, open) => { el.open = open; el.dispatchEvent(event('toggle')); };
  const writer = (name = 'Ada') => harness.createAgent({ name, profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  const project = (name = 'Launch') => { api.harnessProjectCreate({ name }); const p = api.harnessState().projects.find(x => x.name === name); return harness.project(p.id); };
  // Files are given a time in the past, so a later write always has another one.
  let age = 0;
  const put = (p, rel, bytes) => { const abs = path.join(p.workspace, ...rel.split('/')); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, bytes); age += 60; fs.utimesSync(abs, 1700000000 + age, 1700000000 + age); return abs; };
  const item = name => api.harnessMediaItem(api.harnessMedia().productions.find(p => p.name === name).id);
  // A scripted agent's task ends with this report, as the runner ends it.
  const report = (name, result) => harness.finish(item(name).proposalTaskId, 'done', { result });
  return { api, harness, root, ctx, draw, said, opened, event, type, pick, fold, writer, project, put, item, report };
}

test('no two controls of the Media Studio are called the same, whatever a production is named', async t => {
  const { api, draw, project, put, item, writer } = stage(t, 'liminal-ui-media-names-');
  const p = project(); writer();
  // Named like the page's own labels, like another production's second press, and twice the same word in two Unicode forms.
  const names = ['Tide', 'new production', 'start a  production', 'Tide for good', 'the proposal for Tide', 'Tide back to draft', 'a file for Tide', 'Caf\u00e9', 'Cafe\u0301', 'TIDE'];
  const made = [];
  for (const [i, name] of names.entries()) { made.push(api.harnessMediaCreate({ projectId: p.id, kind: i % 2 ? 'image' : 'script', name }).id); await pause(); }
  assert.deepEqual(api.harnessMedia().productions.map(x => x.name), names, 'the names are kept as they were written');
  put(p, 'art/one.png', png('a')); put(p, 'art/two.png', png('b'));
  let page = await draw();
  const shown = page.names.filter(n => n.startsWith('Open ')).map(n => n.slice(5));
  assert.equal(shown.length, names.length);
  // One that reads like a label of the page, or like a control written with another, carries the
  // start of its own id; one that reads like nothing else keeps its plain name.
  const marked = i => names[i].replace(/\s+/g, ' ') + ' (' + made[i].slice(0, 6) + ')';
  assert.deepEqual(shown, [marked(0), marked(1), marked(2), marked(3), 'the proposal for Tide', 'Tide back to draft', 'a file for Tide', marked(7), marked(8), marked(9)],
    'a plain name is kept only where it could not be taken for a label of the page or a control written with another');
  // Every production in turn: with something in it, being changed, one press from removal, and in review. The draw itself checks the names.
  for (const [i, name] of shown.entries()) {
    await page.press('Open ' + name);
    page = await draw();
    let x = item(names[i]);
    if (i % 2) {
      for (const rel of ['art/one.png', 'art/two.png']) x = await api.harnessMediaRegister(x.id, { path: rel }, x.revision);
      await page.press('Look for files for ' + name);
    } else x = api.harnessMediaUpdate(x.id, { body: 'Words.' }, x.revision);
    page = await draw();
    if (i % 2) for (const v of [1, 2]) assert.ok(page.has('Verify ' + name + ', version ' + v), name);
    await page.press('Remove ' + name);
    page = await draw();
    assert.ok(page.has('Remove ' + name + ' for good'));
    await page.press('Keep ' + name);
    page = await draw();
    await page.press('Change ' + name);
    page = await draw();
    await page.press('Leave ' + name + ' as it is');
    page = await draw();
    await page.press('Send ' + name + ' for review');
    page = await draw();
    assert.ok(page.has('Approve ' + name + (i % 2 ? ' as this file' : ' as this text')), name);
    await page.press('Close ' + name);
    page = await draw();
  }
});

test('the page says what the app does not do: it makes nothing, shows nothing and publishes nothing', async t => {
  const { draw, project, opened, said } = stage(t, 'liminal-ui-media-words-');
  let page = await draw();
  assert.match(page.text, /The app makes no image, no video and no voice itself: you make the file with another program and register it here\. Nothing here is published\.Your approval/);
  assert.ok(!/published or sent/.test(page.text), 'what an agent is handed can be sent to its model: the page does not say that nothing is');
  assert.match(page.text, /Your approval is for exactly one text or one file, known by its hash\. Another text, or other contents in the file, is another thing to approve\./);
  assert.match(page.text, /Create a project first\./, 'without a project there is no form that would refuse');
  assert.ok(!page.has('Save new production'));
  // Each thing that is not there, with what it would take, as the harness says it.
  for (const [what, makes] of [['Images', 'images'], ['Video', 'video'], ['A voice from text', 'a voice from text']])
    assert.ok(page.lines.includes(what + ': not configured. What it needs: A program or a service that makes ' + makes + '. None is connected to this app.'), what);
  const looked = page.lines.find(s => s.startsWith('Looked for by name on this computer: '));
  assert.match(looked, /^Looked for by name on this computer: ffmpeg was (not )?found, ffprobe was (not )?found, magick was (not )?found\. This screen runs none of them\.$/);
  assert.ok(!page.names.some(n => /generate|publish|preview|play|render|export/i.test(n)), 'and no button stands for a thing that is not there');
  await page.press('Campaign Desk'); await page.press('Executive Headquarters');
  assert.deepEqual([opened, said], [['campaigns', 'hq'], []]);
  project();
  page = await draw();
  assert.ok(page.has('Save new production'));
  assert.deepEqual([...page.field('New production kind').querySelectorAll('option')].map(o => o.textContent), ['Script: a text, written here', 'Storyboard: a text, written here', 'Subtitles: a text, written here', 'Carousel copy: a text, written here',
    'Voice script: a text, written here', 'Image: a file you make elsewhere', 'Thumbnail: a file you make elsewhere', 'Video: a file you make elsewhere', 'Sound file: a file you make elsewhere']);
});

test('a text goes from a brief to an approved text on the page, with a script’s draft as a proposal that is used or dropped', async t => {
  const { api, harness, draw, said, type, pick, writer, project, item, report } = stage(t, 'liminal-ui-media-text-');
  writer(); project();
  let page = await draw();
  type(page.field('New production name'), 'Harbour film');
  type(page.field('New production brief'), 'Two minutes about the tide charts.');
  page = await draw();
  assert.deepEqual([page.field('New production name').value, page.field('New production brief').value], ['Harbour film', 'Two minutes about the tide charts.'], 'a live event draws the page again and keeps what was typed');
  await page.press('Save new production');
  assert.equal(said.at(-1), 'Started “Harbour film”, a draft.');
  page = await draw();
  assert.equal(page.field('New production name').value, '', 'and a saved form starts empty again');
  assert.match(page.text, /Script · Draft · project Launch · no text yet/);
  // Nothing written: no button that would refuse, and a sentence that says what is missing.
  assert.ok(!page.has('Send Harbour film for review'));
  assert.ok(page.lines.includes('Write the text first: there is nothing to look at yet.'));

  // Ada is a script. She is asked, writes, and what she reports waits: it is not the text.
  assert.match(page.field('Agent to draft Harbour film').textContent, /^Ada \(scripted, not AI\)$/);
  type(page.field('Request for the draft of Harbour film'), 'Calm, short.');
  await page.press('Ask for a draft of Harbour film');
  assert.equal(said.at(-1), 'Asked. The draft is shown here as a proposal when the task ends.');
  assert.match(harness.task(item('Harbour film').proposalTaskId).goal, /What the owner asks for: Calm, short\.[\s\S]*<<<\nBrief:\nTwo minutes about the tide charts\.\n>>>/);
  page = await draw();
  assert.match(page.text, /no text yet · Ada \(scripted, not AI\) is asked for a draft, and the task waits for its turn/, 'the row says it too');
  assert.ok(page.lines.includes('Ada (scripted, not AI) is asked for a draft, and the task waits for its turn.'));
  assert.ok(!page.has('Ask for a draft of Harbour film'), 'one draft at a time');
  report('Harbour film', 'Scene 1. The harbour at dawn, by the script.');
  page = await draw();
  assert.ok(page.lines.includes('Proposal by Ada (scripted, not AI). It is not the text until you use it:'), 'the label stays with the words');
  assert.equal(page.el.querySelector('.studio-proposal').textContent, 'Scene 1. The harbour at dawn, by the script.');
  assert.ok(page.lines.includes('No text yet.'));
  assert.equal(item('Harbour film').body, '');
  assert.match(page.text, /a proposal waits for you/);

  // Dropped: gone, and nothing was written. Asked again and used: now it is the text, and still a draft.
  await page.press('Drop the proposal for Harbour film');
  assert.deepEqual([said.at(-1), item('Harbour film').body, item('Harbour film').proposal], ['Proposal dropped.', '', '']);
  page = await draw();
  assert.equal(page.el.querySelector('.studio-proposal'), null);
  await page.press('Ask for a draft of Harbour film');
  report('Harbour film', 'Scene 1. Boats, by the script.');
  page = await draw();
  await page.press('Use the proposal for Harbour film');
  assert.deepEqual([said.at(-1), item('Harbour film').body, item('Harbour film').state], ['The proposal is now the text. It is still a draft.', 'Scene 1. Boats, by the script.', 'draft']);

  // The owner looks, sends it back with a reason, changes it and approves exactly those words.
  page = await draw();
  await page.press('Send Harbour film for review');
  page = await draw();
  assert.ok(page.lines.includes('Approving is for exactly the text above, character for character.'));
  assert.ok(!page.has('Use the proposal for Harbour film') && !page.has('Ask for a draft of Harbour film'), 'a text in review is not handed to an agent');
  type(page.field('Reason to send back Harbour film'), 'Name the charts.');
  await page.press('Send Harbour film back to draft');
  page = await draw();
  assert.ok(page.lines.includes('Sent back: Name the charts.'));
  await page.press('Change Harbour film');
  page = await draw();
  assert.equal(page.field('Text of Harbour film').value, 'Scene 1. Boats, by the script.');
  type(page.field('Text of Harbour film'), 'Scene 1. The tide charts.');
  await page.press('Save Harbour film');
  assert.equal(said.at(-1), 'Saved.');
  page = await draw();
  await page.press('Send Harbour film for review');
  page = await draw();
  await page.press('Approve Harbour film as this text');
  assert.equal(said.at(-1), 'Approved, for exactly this text. Nothing was published.');
  assert.deepEqual([item('Harbour film').approvedSha, item('Harbour film').approvalHolds], [sha('Scene 1. The tide charts.'), true]);
  page = await draw();
  assert.match(page.text, /Script · Approved · project Launch/);
  assert.match(page.text, /Approved .*, for exactly this text\. A new text ends the approval\./);

  // A new name keeps the approval. A new text ends it, and the page says so.
  await page.press('Change Harbour film');
  page = await draw();
  assert.ok(page.lines.includes('A new text is a new thing to approve: this becomes a draft again. A new name or brief does not change that.'));
  type(page.field('Name of Harbour film'), 'Harbour short');
  await page.press('Save Harbour film');
  assert.deepEqual([said.at(-1), item('Harbour short').state], ['Saved.', 'approved']);
  page = await draw();
  await page.press('Change Harbour short');
  page = await draw();
  type(page.field('Text of Harbour short'), 'Scene 1. The new tide charts.');
  await page.press('Save Harbour short');
  assert.deepEqual([said.at(-1), item('Harbour short').state, item('Harbour short').approvedSha], ['Saved. It is a draft again: the approval was for the earlier text.', 'draft', null]);

  // A proposal that still waits when the text is sent on can be dropped there, and cannot be used.
  page = await draw();
  await page.press('Ask for a draft of Harbour short');
  report('Harbour short', 'Scene 1. Late, by the script.');
  page = await draw();
  await page.press('Send Harbour short for review');
  page = await draw();
  assert.ok(page.has('Drop the proposal for Harbour short') && !page.has('Use the proposal for Harbour short'));
  assert.ok(page.lines.includes('Proposal by Ada (scripted, not AI). It is not the text until you use it:'));
  await page.press('Drop the proposal for Harbour short');
  page = await draw();
  await page.press('Send Harbour short back to draft');
  assert.deepEqual([item('Harbour short').state, item('Harbour short').body, item('Harbour short').proposal], ['draft', 'Scene 1. The new tide charts.', '']);

  // Subtitles are read before they go on: the refusal names the line, and nothing moved.
  page = await draw();
  type(page.field('New production name'), 'Harbour words'); pick(page.field('New production kind'), 'Subtitles');
  await page.press('Save new production');
  let x = item('Harbour words');
  assert.equal(x.kind, 'subtitles');
  x = api.harnessMediaUpdate(x.id, { body: SRT.replace('00:00:03,500', '3.5 seconds') }, x.revision);
  page = await draw();
  assert.match(page.text, /every cue needs times that can be read\. SRT and WebVTT are taken\./);
  await page.press('Send Harbour words for review');
  assert.match(said.at(-1), /^Refused: Line 2: /);
  assert.equal(item('Harbour words').state, 'draft');
  api.harnessMediaUpdate(x.id, { body: SRT }, x.revision);
  page = await draw();
  await page.press('Send Harbour words for review');
  assert.deepEqual([said.at(-1), item('Harbour words').state], ['In review, for the text as it is now.', 'review']);

  // Removing one cancels the draft being written for it, and the page says so.
  page = await draw();
  await page.press('Close Harbour words');
  page = await draw();
  await page.press('Open Harbour short');
  page = await draw();
  await page.press('Ask for a draft of Harbour short');
  const task = item('Harbour short').proposalTaskId;
  page = await draw();
  assert.ok(page.lines.includes('An agent’s task for a draft is still open. Its draft is taken only if this is a draft when the task ends.'));
  await page.press('Remove Harbour short');
  page = await draw();
  await page.press('Remove Harbour short for good');
  assert.deepEqual([said.at(-1), harness.task(task).status], ['Production removed, with its text. 1 task that was writing a draft for it was cancelled.', 'cancelled']);
});

test('a file is registered from the list, approved as exactly that file, and the page says when it is another one', async t => {
  const { draw, said, type, pick, fold, project, put, item } = stage(t, 'liminal-ui-media-file-');
  const p = project();
  put(p, 'art/poster.png', png('a'));
  put(p, 'art/notes.png', '<!doctype html><p>not a picture</p>'); // a name says nothing
  put(p, 'music.wav', Buffer.concat([Buffer.from('RIFF'), hex('24000000'), Buffer.from('WAVEfmt ')]));
  let page = await draw();
  type(page.field('New production name'), 'Poster'); pick(page.field('New production kind'), 'Image:');
  await page.press('Save new production');
  page = await draw();
  assert.match(page.text, /Image · Draft · project Launch · no file yet/);
  assert.ok(page.lines.includes('There is no preview: the app does not show or play a file. It tells you the type by its first bytes, the size, the date and a hash of the whole contents. It does not know a length, a picture size or a sound level.'));
  assert.ok(page.lines.includes('No agent can make this file: nothing that makes an image is connected to this app.'));
  assert.ok(page.lines.includes('Register a file first: there is nothing to look at yet.'));
  assert.ok(!page.has('Send Poster for review') && !page.has('Text of Poster') && !page.has('Agent to draft Poster'));

  // Looked for when asked: only what is an image by its first bytes.
  await page.press('Look for files for Poster');
  assert.equal(said.at(-1), '1 file found.');
  page = await draw();
  const options = [...page.field('File to register for Poster').querySelectorAll('option')].map(o => o.textContent);
  assert.equal(options.length, 1);
  assert.match(options[0], /^art\/poster\.png · PNG image · 34 bytes · /);
  await page.press('Register the picked file for Poster');
  assert.equal(said.at(-1), 'Registered as version 1.');
  page = await draw();
  assert.ok(!page.has('File to register for Poster'), 'the list is put away once it was used');
  const first = item('Poster').assets[0];
  assert.deepEqual([first.path, first.sha256], ['art/poster.png', sha(png('a'))]);
  assert.match(page.text, /Version 1PNG image · 34 bytes · art\/poster\.png · registered /);
  assert.equal(page.el.querySelector('.studio-hash').textContent, sha(png('a')));
  // "As registered" is a comparison, and the page does not let it pass for more.
  assert.ok(page.lines.includes('The file is as registered, by its size and date. That is a comparison, not a proof: Verify reads the whole file.'));

  await page.press('Send Poster for review');
  assert.equal(said.at(-1), 'In review, for version 1 as it is now.');
  page = await draw();
  await page.press('Approve Poster as this file');
  assert.equal(said.at(-1), 'Approved, for exactly this file: it was read whole just now. Nothing was published.');
  page = await draw();
  assert.match(page.text, /Image · Approved · project Launch · 1 version/);
  assert.match(page.text, /Approved .*, for exactly version 1\. The file is read again whenever the approval is used\./);

  // Changed on disk. The page says it on the next draw, and a row that was not opened claims nothing.
  put(p, 'art/poster.png', png('b'));
  page = await draw();
  assert.match(page.text, /Image · Approved, but what is at the file’s place is not known to be the approved file · /);
  assert.ok(page.lines.includes('The file is not known to be the registered file: its size or date is another one, nobody has read it since a backup was restored, or reading it found other contents. Verify reads the whole file and tells which.'));
  assert.ok(page.lines.includes('The approval was for version 1, and the file is not known to be the registered file. Verify it: if it holds other contents, the approval is not for them.'));
  assert.ok(!page.lines.some(s => /^Approved .*, for exactly version/.test(s)), 'an approval that does not hold is not shown as one');
  await page.press('Verify Poster, version 1');
  assert.equal(said.at(-1), 'Read whole: art/poster.png does not hold what was registered as version 1. Your approval is not for it. Register it to make it a new version.');
  page = await draw();
  await page.press('Close Poster');
  page = await draw();
  assert.match(page.text, /Image · Approved \(open it to see whether the file is still the approved one\) · /);
  assert.ok(!/Image · Approved ·/.test(page.text));
  await page.press('Open Poster');

  // The same contents with another date: only a full read tells, and Verify makes it "as registered" again.
  fs.writeFileSync(path.join(p.workspace, 'art', 'poster.png'), png('a'));
  page = await draw();
  assert.match(page.text, /The file is not known to be the registered file/);
  await page.press('Verify Poster, version 1');
  assert.equal(said.at(-1), 'Read whole: art/poster.png holds exactly what was registered as version 1.');
  page = await draw();
  assert.match(page.text, /for exactly version 1\. The file is read again/);

  // Gone, and back.
  fs.renameSync(path.join(p.workspace, 'art', 'poster.png'), path.join(p.workspace, 'elsewhere.png'));
  page = await draw();
  assert.ok(page.lines.includes('The file is not there now.'));
  assert.ok(page.lines.includes('The approval was for version 1, and that file is not there now. Put it back, or register another file and have it approved.'));
  await page.press('Look for files for Poster');
  page = await draw();
  await page.press('Register the picked file for Poster');
  assert.equal(said.at(-1), 'These contents are registered here already, as version 1. Its place is now elsewhere.png.');
  assert.deepEqual([item('Poster').state, item('Poster').assets.length, item('Poster').assets[0].path], ['approved', 1, 'elsewhere.png'], 'the same contents in another place are the approved file');

  // Another file is a new version and a draft again. The first stays behind a fold, kept as the owner left it.
  put(p, 'art/second.png', png('b'));
  page = await draw();
  await page.press('Look for files for Poster');
  page = await draw();
  pick(page.field('File to register for Poster'), 'art/second.png');
  page = await draw();
  assert.equal([...page.field('File to register for Poster').querySelectorAll('option')].find(o => o.hasAttribute('selected')).getAttribute('value'), 'art/second.png', 'what was picked is kept through a redraw');
  await page.press('Register the picked file for Poster');
  assert.equal(said.at(-1), 'Registered as version 2. It is a draft again: the approval was for another file.');
  assert.deepEqual([item('Poster').state, item('Poster').approvedSha], ['draft', null]);
  page = await draw();
  assert.equal(page.box('Earlier versions of Poster').open, false);
  assert.match(page.box('Earlier versions of Poster').textContent, /Version 1PNG image/);
  fold(page.box('Earlier versions of Poster'), true);
  page = await draw();
  assert.equal(page.box('Earlier versions of Poster').open, true);

  // In review the file changes under the approval: the page takes the button away, and the harness refuses it anyway.
  await page.press('Send Poster for review');
  const inReview = await draw();
  put(p, 'art/second.png', png('c'));
  await inReview.press('Approve Poster as this file');
  assert.match(said.at(-1), /^Refused: This is not what you looked at\. Look again\. The file art\/second\.png is no longer what was registered as version 2\./);
  assert.equal(item('Poster').state, 'review');
  page = await draw();
  assert.ok(!page.has('Approve Poster as this file'));
  assert.ok(page.lines.includes('The newest file is not known to be the registered file. Verify it first. If it holds other contents, register them, or put the file of version 2 back.'));

  // Removing the production leaves the files.
  await page.press('Remove Poster');
  page = await draw();
  await page.press('Remove Poster for good');
  assert.equal(said.at(-1), 'Production removed. Its files were left where they are.');
  assert.ok(fs.existsSync(path.join(p.workspace, 'elsewhere.png')) && fs.existsSync(path.join(p.workspace, 'art', 'second.png')));
});

test('a hostile name, file name or picture never becomes markup', async t => {
  const { api, draw, said, type, writer, project, put, item, report } = stage(t, 'liminal-ui-media-hostile-');
  const EVIL = '<img src=x onerror=alert(1)><svg onload=alert(2)>';
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(3)"><script>alert(4)</script><image href="https://example.com/beacon.png"/></svg>';
  const p = project('Launch <b>loud</b>'); writer('Ada <i>x</i>');
  // Letters of a file name that hide or turn the reading direction round would make one file look like another.
  assert.deepEqual([...'\u0007\u00ad\u061c\u200b\u200f\u2028\u202a\u2060\u2069\ufeff'].map(c => place('a' + c + 'b.png')), Array(10).fill('a?b.png'));
  assert.equal(place('art/caf\u00e9 \u6e2f.png'), 'art/caf\u00e9 \u6e2f.png', 'and any other letter is shown as it is');
  const rel = 'art/a&amp;onerror=alert(5) \u202egnp.svg';
  put(p, rel, SVG);
  api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: EVIL, brief: EVIL });
  let page = await draw();
  await page.press('Open ' + EVIL);
  page = await draw();
  await page.press('Look for files for ' + EVIL);
  page = await draw();
  assert.match(page.field('File to register for ' + EVIL).textContent, /^art\/a&amp;onerror=alert\(5\) \?gnp\.svg · SVG image · /);
  await page.press('Register the picked file for ' + EVIL);
  assert.equal(said.at(-1), 'Registered as version 1.');
  assert.equal(item(EVIL).assets[0].path, rel, 'the file that is meant is the one the harness was given, whatever is shown');
  page = await draw(); // the draw itself refuses an element that loads, shows or runs anything
  assert.ok(page.text.includes(EVIL) && page.text.includes('art/a&amp;onerror=alert(5) ?gnp.svg') && page.text.includes('Launch <b>loud</b>'), 'they are words on the page');
  assert.ok(!page.text.includes('beacon') && !page.el.outerHTML.includes('beacon'), 'nothing of what the picture holds is on the page');
  assert.equal(page.el.querySelectorAll('b, i').length, 0);
  await page.press('Verify ' + EVIL + ', version 1');
  assert.ok(!said.at(-1).includes('\u202e'));
  await page.press('Close ' + EVIL);

  // The same for a text, a request's answer and a reason.
  api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Quiet' });
  page = await draw();
  await page.press('Open Quiet');
  page = await draw();
  await page.press('Ask for a draft of Quiet');
  report('Quiet', EVIL + '\n' + SVG);
  page = await draw();
  assert.equal(page.el.querySelector('.studio-proposal').textContent, EVIL + '\n' + SVG);
  assert.equal(page.el.querySelector('.studio-proposal').children.length, 0);
  assert.match(page.text, /Proposal by Ada <i>x<\/i> \(scripted, not AI\)\./);
  await page.press('Use the proposal for Quiet');
  page = await draw();
  assert.equal(page.el.querySelector('.studio-text').children.length, 0);
  await page.press('Send Quiet for review');
  page = await draw();
  type(page.field('Reason to send back Quiet'), EVIL);
  await page.press('Send Quiet back to draft');
  page = await draw();
  assert.ok(page.lines.includes('Sent back: ' + EVIL));
});

test('what was typed or picked is kept through a redraw and is never shown for another production', async t => {
  const { api, draw, type, pick, fold, writer, project, item, said } = stage(t, 'liminal-ui-media-kept-');
  const p = project(); writer('Ada'); writer('Bea');
  const one = api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'One' }); await pause();
  api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Two' }); await pause();
  let page = await draw();
  await page.press('Open One');
  page = await draw();
  fold(page.box('Ask an agent for a draft of One'), true);
  type(page.field('Request for the draft of One'), 'Only for One.');
  pick(page.field('Agent to draft One'), 'Bea');
  // Renamed elsewhere: the entries belong to the record, not to what it is called.
  api.harnessMediaUpdate(one.id, { name: 'Uno' }, one.revision);
  page = await draw();
  assert.deepEqual([page.field('Request for the draft of Uno').value, page.box('Ask an agent for a draft of Uno').open], ['Only for One.', true]);
  assert.match(page.field('Agent to draft Uno').querySelector('option[selected]').textContent, /^Bea/);
  fold(page.box('Ask an agent for a draft of Uno'), false);
  page = await draw();
  assert.equal(page.box('Ask an agent for a draft of Uno').open, false, 'a box shut by the owner stays shut');
  await page.press('Open Two');
  page = await draw();
  assert.deepEqual([page.field('Request for the draft of Two').value, page.box('Ask an agent for a draft of Two').open], ['', false]);
  assert.match(page.field('Agent to draft Two').querySelector('option[selected]').textContent, /^Ada/);
  await page.press('Open Uno');
  page = await draw();
  assert.equal(page.field('Request for the draft of Uno').value, 'Only for One.');

  // The form of a change: kept too, and it says when the record moved on under it.
  await page.press('Change Uno');
  page = await draw();
  type(page.field('Text of Uno'), 'My words.');
  page = await draw();
  assert.equal(page.field('Text of Uno').value, 'My words.');
  assert.ok(!page.lines.some(s => s.startsWith('The saved ')));
  const now = item('Uno');
  api.harnessMediaUpdate(now.id, { body: 'Words from elsewhere.', brief: 'A new brief.' }, now.revision);
  page = await draw();
  assert.equal(page.field('Text of Uno').value, 'My words.');
  assert.ok(page.lines.includes(FIRST_SAVE), 'nothing is overwritten without a word');
  await page.press('Leave Uno as it is');
  page = await draw();
  await page.press('Change Uno');
  page = await draw();
  assert.deepEqual([page.field('Text of Uno').value, page.field('Brief of Uno').value], ['Words from elsewhere.', 'A new brief.'], 'what was left is gone, and the form starts from what is saved');
  // A press made from a page that is out of date is refused, and what was typed is still there.
  type(page.field('Text of Uno'), 'Mine again.');
  const again = item('Uno');
  api.harnessMediaUpdate(again.id, { brief: 'Newer.' }, again.revision);
  await page.press('Save Uno');
  assert.equal(said.at(-1), 'Refused: ' + COMPARE);
  assert.equal(item('Uno').body, 'Words from elsewhere.');
  page = await draw();
  assert.equal(page.field('Text of Uno').value, 'Mine again.');
  await page.press('Leave Uno as it is');

  // Its entries go with the record: a later production of the same name starts clean.
  page = await draw();
  const last = item('Uno');
  api.harnessMediaRemove(last.id, last.revision);
  api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Uno' });
  page = await draw();
  assert.ok(page.has('Open Uno'), 'a production that is gone is not left open');
  await page.press('Open Uno');
  page = await draw();
  assert.equal(page.field('Request for the draft of Uno').value, '');
});

test('a production with a file on a campaign piece says so and is not removed from under it', async t => {
  const { api, draw, project, put } = stage(t, 'liminal-ui-media-attached-');
  const p = project();
  put(p, 'poster.png', png('a'));
  let x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  x = await api.harnessMediaRegister(x.id, { path: 'poster.png' }, x.revision);
  x = await api.harnessMediaSubmit(x.id, { sha: x.sha }, x.revision);
  x = await api.harnessMediaApprove(x.id, { sha: x.sha }, x.revision);
  const camp = api.harnessCampaignCreate({ projectId: p.id, name: 'Spring' }), piece = api.harnessPieceAdd(camp.id, { kind: 'post', title: 'Tide charts', body: 'The charts are in.' });
  const y = await api.harnessMediaAttach(piece.id, { assetId: x.assets[0].id }, piece.revision);
  assert.deepEqual(api.harnessCampaign(camp.id).list[0].attachments.map(a => [a.name, a.version, a.now, a.approved]), [['Poster', 1, 'as_registered', true]]);
  let page = await draw();
  assert.match(page.text, /attached to a campaign piece/);
  await page.press('Open Poster');
  page = await draw();
  assert.match(page.text, /the approved version · attached to 1 campaign piece/);
  assert.ok(page.lines.includes('A file of this production is attached to a campaign piece, so it cannot be removed. Detach it at the Campaign Desk first.'));
  assert.ok(!page.has('Remove Poster'));
  const z = api.harnessMediaDetach(piece.id, { assetId: x.assets[0].id }, y.revision);
  assert.deepEqual(z.attachments, []);
  page = await draw();
  assert.ok(page.has('Remove Poster'));
});

test('the window reaches the Media Studio through these actions, and none of them takes a place outside the project', async t => {
  const { api, ctx, project, put, writer, report } = stage(t, 'liminal-ui-media-actions-');
  assert.deepEqual(Object.keys(api).filter(k => /^harnessMedia/.test(k)).sort(), ['harnessMedia', 'harnessMediaApprove', 'harnessMediaAskDraft', 'harnessMediaAttach', 'harnessMediaCandidates', 'harnessMediaCreate',
    'harnessMediaDetach', 'harnessMediaDropProposal', 'harnessMediaItem', 'harnessMediaRegister', 'harnessMediaRemove', 'harnessMediaSendBack', 'harnessMediaSubmit', 'harnessMediaTools', 'harnessMediaUpdate', 'harnessMediaUseProposal', 'harnessMediaVerify']);
  for (const k of Object.keys(api).filter(x => /^harnessMedia/.test(x))) assert.ok(api[k].length <= 3, k + ' takes what the window passes');
  const p = project(), abs = put(p, 'poster.png', png('a')), x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  for (const place of [abs, '../../poster.png', 'C:\\poster.png']) await assert.rejects(api.harnessMediaRegister(x.id, { path: place }, x.revision), /relative to the project workspace|stay inside the project workspace/);
  assert.equal(api.harnessMediaItem(x.id).assets.length, 0);

  // Every event of the studio has a line of its own in Command Mode, with no name, wording or path in it.
  let y = await api.harnessMediaRegister(x.id, { path: 'poster.png' }, x.revision);
  // What is sent on and approved is what the owner looked at: the window hands over that hash, and another one is refused.
  await assert.rejects(api.harnessMediaSubmit(y.id, { sha: sha(png('b')) }, y.revision), /^Error: This is not what you looked at\. Look again\./);
  assert.equal(api.harnessMediaItem(y.id).state, 'draft');
  y = await api.harnessMediaSubmit(y.id, { sha: y.sha }, y.revision);
  await assert.rejects(api.harnessMediaApprove(y.id, { sha: sha(png('b')) }, y.revision), /^Error: This is not what you looked at\. Look again\./);
  y = await api.harnessMediaApprove(y.id, { sha: y.sha }, y.revision);
  api.harnessMediaSendBack(y.id, {}, y.revision);
  y = api.harnessMediaItem(y.id);
  y = await api.harnessMediaRegister(y.id, { path: 'poster.png' }, y.revision);
  // The board shows the latest events only, so it is read once here and once after the drafts.
  const lines = async () => [...(await commandPanel(ctx)).querySelectorAll('ol.activity li')].map(li => li.textContent.split(' · ').slice(1).join(' · '));
  let told = await lines();
  assert.deepEqual(told.filter(s => s.startsWith('Media Studio')).sort(), ['Media Studio: a file was registered', 'Media Studio: a production was approved', 'Media Studio: a production was created', 'Media Studio: a production was sent back to draft', 'Media Studio: a production was sent for review']);
  const ada = writer(), words = api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Secret film' });
  for (const [ask, end] of [['Short.', 'use'], ['Shorter.', 'drop']]) {
    let z = api.harnessMediaItem(words.id);
    z = api.harnessMediaAskDraft(z.id, { agentId: ada.id, ask }, z.revision);
    report('Secret film', 'Scene 1.');
    z = api.harnessMediaItem(z.id);
    api[end === 'use' ? 'harnessMediaUseProposal' : 'harnessMediaDropProposal'](z.id, z.revision);
  }
  told = await lines();
  assert.deepEqual(told.filter(s => s.startsWith('Media Studio: a draft')), ['Media Studio: a draft proposal was dropped', 'Media Studio: a draft proposal was used']);
  assert.equal(told.some(s => /Secret film|Scene 1|Short/.test(s) && !s.includes('“')), false, 'no event names the production or quotes the ask');
});

// The one action that starts from the system's own dialog lives in the main process. Its own text is
// read from there and run over a real harness, with a stand-in for the dialog only.
test('a file is brought in from the system’s own dialog, and nothing is copied when it should not be', async t => {
  const { api, harness, project, item, root } = stage(t, 'liminal-ui-media-bring-');
  const main = fs.readFileSync(new URL('../src/desktop/main.js', import.meta.url), 'utf8');
  const from = main.indexOf('  harnessMediaBringIn:'), source = main.slice(from + '  harnessMediaBringIn:'.length, main.indexOf('\n  },\n', from) + 4);
  assert.ok(from > 0 && source.startsWith('async(id,revision)=>{'));
  const asked = [], worlds = { activeId: 'w' };
  let answer = { canceled: true }, during = () => {};
  const dialog = { showOpenDialog: async (win, options) => { asked.push(options); during(); return answer; } };
  const bringIn = Function('worlds', 'hub', 'mall', 'dialog', 'win', 'MEDIA_FILE', 'MEDIA_STALE', 'mediaFiles', 'return (' + source + ')')(
    worlds, { open: () => ({ harness }) }, () => ({ root, isPaused: () => true }), dialog, {}, FILE, STALE, mediaFiles);
  const p = project(), outside = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-media-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const picked = path.join(outside, 'My poster.png'), other = path.join(outside, 'page.png');
  fs.writeFileSync(picked, png('a')); fs.writeFileSync(other, '<!doctype html><p>x</p>');
  const x = api.harnessMediaCreate({ projectId: p.id, kind: 'thumbnail', name: 'Poster' }), words = api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Words' });
  const copied = () => { try { return fs.readdirSync(path.join(p.workspace, 'media')); } catch { return []; } };

  // Refused before the dialog: there is no point in picking a file for it.
  await assert.rejects(bringIn(words.id, words.revision), /This production is a text and takes no file\./);
  await assert.rejects(bringIn(x.id, x.revision + 1), e => e.message === STALE);
  assert.equal(asked.length, 0);
  // Cancelled: nothing, and no error.
  assert.equal(await bringIn(x.id, x.revision), null);
  assert.deepEqual([asked[0].properties, asked[0].filters], [['openFile'], [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'svg'] }]]);
  answer = { canceled: false, filePaths: [] };
  assert.equal(await bringIn(x.id, x.revision), null);
  // The world was changed, or the production, while the dialog was open: the file is not copied into the wrong place.
  answer = { canceled: false, filePaths: [picked] };
  during = () => { worlds.activeId = 'another'; };
  await assert.rejects(bringIn(x.id, x.revision), /^Error: The active world changed\. Open the Media Studio and bring the file in again\.$/);
  worlds.activeId = 'w';
  during = () => { api.harnessMediaUpdate(x.id, { brief: 'Newer.' }, x.revision); };
  await assert.rejects(bringIn(x.id, x.revision), e => e.message === STALE);
  during = () => {};
  assert.deepEqual([copied(), item('Poster').assets.length], [[], 0], 'nothing was copied');
  // What is not an image is refused by its first bytes, whatever it is called.
  const now = item('Poster');
  answer = { canceled: false, filePaths: [other] };
  await assert.rejects(bringIn(now.id, now.revision), /page\.png/);
  assert.deepEqual(copied(), []);
  // A file that is what it says, and not what this production takes, is not copied either.
  const sound = path.join(outside, 'sound.wav');
  fs.writeFileSync(sound, Buffer.concat([Buffer.from('RIFF'), hex('24000000'), Buffer.from('WAVEfmt ')]));
  answer = { canceled: false, filePaths: [sound] };
  await assert.rejects(bringIn(now.id, now.revision), /sound\.wav is a WAV sound/);
  assert.deepEqual(copied(), []);
  // Copied, registered, and the picked file is where it was.
  answer = { canceled: false, filePaths: [picked] };
  const y = await bringIn(now.id, now.revision);
  assert.deepEqual([y.registered.result, y.registered.version, y.assets[0].sha256], ['registered', 1, sha(png('a'))]);
  assert.deepEqual(copied(), [path.posix.basename(y.assets[0].path)]);
  assert.ok(y.assets[0].path.startsWith('media/') && fs.existsSync(picked));
  // Registering fails after the copy: the sentence says where the copy is.
  const register = harness.media.register;
  harness.media.register = async () => { throw Error('A production keeps up to 50 versions of its file.'); };
  fs.writeFileSync(picked, png('b'));
  await assert.rejects(bringIn(y.id, y.revision), /^Error: A production keeps up to 50 versions of its file\. The copy is in the project as media\/[\w.-]+ and can be registered from the list of its files\.$/);
  harness.media.register = register;
});

test('on the page, a file that is brought in is registered or, when the dialog is left, nothing happens', async t => {
  const { api, draw, said, project, put, item } = stage(t, 'liminal-ui-media-bring-page-');
  const p = project();
  put(p, 'media/poster.png', png('a'));
  api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  const calls = [];
  let answer = async () => null;
  api.harnessMediaBringIn = (...args) => { calls.push(args); return answer(...args); }; // the main process adds this action to the ones above
  let page = await draw();
  await page.press('Open Poster');
  page = await draw();
  const x = item('Poster');
  await page.press('Bring in a file for Poster');
  assert.deepEqual([said.at(-1), calls], ['Nothing was brought in.', [[x.id, x.revision]]]);
  answer = (id, revision) => api.harnessMediaRegister(id, { path: 'media/poster.png' }, revision);
  page = await draw();
  await page.press('Bring in a file for Poster');
  assert.equal(said.at(-1), 'Registered as version 1.');
  page = await draw();
  await page.press('Bring in a file for Poster');
  assert.equal(said.at(-1), 'These contents are registered here already, as version 1.');
  assert.equal(item('Poster').assets.length, 1);
});

// The same screen in the app itself: from the Dreamscape, with the app's own page helpers, and drawn again when the harness records something.
test('words typed over a text that changed since are kept, said to be so, and saved only on purpose', async t => {
  const { api, draw, said, type, project, item } = stage(t, 'liminal-ui-media-kept-');
  const p = project();
  for (const name of ['Tide', 'Other']) { api.harnessMediaCreate({ projectId: p.id, kind: 'script', name }); await pause(); }
  const elsewhere = patch => { const x = item('Tide'); api.harnessMediaUpdate(x.id, patch, x.revision); };
  let page;
  const press = async (...names) => { for (const name of names) { await page.press(name); page = await draw(); } };
  const warned = () => page.lines.filter(l => l === FIRST_SAVE || l === NEXT_SAVE), text = () => page.field('Text of Tide').value;
  elsewhere({ body: 'First.' });
  page = await draw();
  await press('Open Tide', 'Change Tide');
  type(page.field('Text of Tide'), 'Mine.');
  elsewhere({ body: 'Theirs.' });
  // No way out of the form and back makes the kept words look like words begun from what is saved now.
  for (const way of [['Close Tide', 'Open Tide', 'Change Tide'], ['Open Other', 'Open Tide', 'Change Tide'], ['Remove Tide', 'Keep Tide', 'Change Tide']]) {
    await press(...way);
    assert.deepEqual([text(), warned()], ['Mine.', [FIRST_SAVE]], way.join(', '));
    assert.ok(page.text.includes('Theirs.'), 'what is saved stands above it, to compare');
  }
  // Going on with them does not make them newer than what they were begun from.
  type(page.field('Text of Tide'), 'Mine.');
  page = await draw();
  assert.deepEqual(warned(), [FIRST_SAVE]);
  // The harness refuses the first save, for it names the text the words were typed against. Then the owner has been told.
  await press('Save Tide');
  assert.deepEqual([said.at(-1), item('Tide').body, text(), warned()], ['Refused: ' + COMPARE, 'Theirs.', 'Mine.', [NEXT_SAVE]]);
  // One more change after that is one more thing nobody has seen.
  elsewhere({ body: 'Theirs again.' });
  await press('Save Tide');
  assert.deepEqual([said.at(-1), item('Tide').body, text(), warned()], ['Refused: ' + COMPARE, 'Theirs again.', 'Mine.', [NEXT_SAVE]]);
  await press('Save Tide');
  assert.deepEqual([said.at(-1), item('Tide').body], ['Saved.', 'Mine.']);
  // A change of something the owner did not type about stands in no save's way once it is on the page, and is not undone by it.
  await press('Change Tide');
  type(page.field('Text of Tide'), 'Mine, second.');
  elsewhere({ brief: 'Their brief.' });
  page = await draw();
  assert.deepEqual(warned(), []);
  await press('Save Tide');
  assert.deepEqual([said.at(-1), item('Tide').body, item('Tide').brief], ['Saved.', 'Mine, second.', 'Their brief.']);
  // Words that were left are gone: the next form begins from the record.
  await press('Change Tide');
  type(page.field('Text of Tide'), 'Not this.');
  await press('Leave Tide as it is', 'Change Tide');
  assert.deepEqual([text(), warned()], ['Mine, second.', []]);
});

test('a press that is refused draws the page again, with what stood in its way and what was typed', async t => {
  const { api, draw, said, type, project, item } = stage(t, 'liminal-ui-media-refused-');
  api.harnessMediaCreate({ projectId: project().id, kind: 'script', name: 'Tide' });
  let x = item('Tide');
  x = api.harnessMediaUpdate(x.id, { body: 'Words.' }, x.revision);
  let page = await draw();
  await page.press('Open Tide');
  page = await draw();
  x = api.harnessMediaUpdate(x.id, { body: 'Other words.' }, x.revision);
  await page.press('Send Tide for review');
  assert.deepEqual([said.at(-1), item('Tide').state], ['Refused: ' + MOVED, 'draft']);
  assert.ok(!said.some(m => /Reload/.test(m)), 'a page that was just drawn again never says to reload it');
  // Any other refusal keeps the harness' own words.
  page = await draw();
  await page.press('Change Tide');
  page = await draw();
  type(page.field('Name of Tide'), '');
  await page.press('Save Tide');
  assert.match(said.at(-1), /^Refused: .*name/);
  assert.notEqual(said.at(-1), 'Refused: ' + MOVED);
});

test('an agent with a model off this computer is told apart, and where the words go is said before the owner asks', async t => {
  const { api, harness, draw, pick, writer, project } = stage(t, 'liminal-ui-media-off-');
  const p = project(); writer(); await pause();
  harness.createAgent({ name: 'Cy', profession: 'Writer', provider: { kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true } }); await pause();
  const eve = harness.createAgent({ name: 'Eve', profession: 'Writer', provider: { kind: 'ollama', model: 'small' } });
  harness.run('UPDATE agents SET fallbacks=? WHERE id=?', JSON.stringify([{ kind: 'mystery', model: 'x' }]), eve.id);
  api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Tide', brief: 'Secret launch.' });
  let page = await draw();
  assert.match(page.lines[0], /Nothing here is published\.$/);
  assert.ok(!/published or sent/.test(page.text));
  await page.press('Open Tide');
  page = await draw();
  const agents = () => page.field('Agent to draft Tide'), now = () => [...page.el.querySelectorAll('p')].map(x => x.textContent).filter(l => l.startsWith('This agent has'));
  assert.deepEqual([...agents().querySelectorAll('option')].map(o => o.textContent), ['Ada (scripted, not AI)', 'Cy (a model off this computer)', 'Eve (a model setting this build refuses)']);
  assert.deepEqual(now(), []);
  const cy = 'This agent has a model at a service on the internet (openai-compatible big-model). When that model is used, the brief, the text so far, your brand notes and what you ask for are sent there.';
  const refused = 'This agent has a model setting this build refuses, so where it runs cannot be told. Fix it in the Model Lab before you ask.';
  pick(agents(), 'Cy');
  assert.deepEqual(now(), [cy]);
  pick(agents(), 'Eve');
  assert.deepEqual(now(), [refused]);
  page = await draw();
  assert.deepEqual(now(), [refused], 'said of a pick that was kept, too');
  pick(agents(), 'Ada');
  assert.deepEqual(now(), []);
  // Three notes go and each may be cut, and the form says both.
  assert.ok(page.lines.some(l => l.includes('your three newest active brand notes from headquarters, each shortened if it is long,')));
});

test('a character that hides itself or turns the reading direction is shown as a code and counted before the approval', async t => {
  // What hides or turns is written as its code. What writing needs is left as it is.
  const family = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', scotland = '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}';
  for (const [s, shown, hidden] of [['Pay \u202eoot\u202c 10.\u200b\u{e0041}\u{e0042}', 'Pay \\u{202e}oot\\u{202c} 10.\\u{200b}\\u{e0041}\\u{e0042}', 5], ['a\ufe0fb', 'a\\u{fe0f}b', 1], ['a\u200db', 'a\\u{200d}b', 1],
    ['\u3164\u2800\ufff9', '\\u{3164}\\u{2800}\\u{fff9}', 3], ['a\rb\u0007', 'a\\u{d}b\\u{7}', 2], ['Pay \u200fnow', 'Pay \\u{200f}now', 1], ['\u{1f3f4}\u{e0067}', '\u{1f3f4}\\u{e0067}', 1]]) assert.deepEqual(visible(s), { shown, hidden }, JSON.stringify(s));
  for (const s of ['a\tb\r\nc\n', family, '1\ufe0f\u20e3', '\u2764\ufe0f', scotland, '\u0645\u06cc\u200c\u0631\u0648\u0645', '\u05e9\u05dc\u05d5\u05dd (a)\u200f.', '\u845b\u{e0100}']) assert.deepEqual(visible(s), { shown: s, hidden: 0 }, JSON.stringify(s));

  const { api, draw, project, writer, item, report } = stage(t, 'liminal-ui-media-hidden-');
  const exact = 'Pay \u202eoot\u202c 10.\u200b\u{e0041}\u{e0042} Buy now.', shown = 'Pay \\u{202e}oot\\u{202c} 10.\\u{200b}\\u{e0041}\\u{e0042} Buy now.';
  const said5 = '5 characters in this text cannot be seen or change its direction. Each is written above as a code that begins with \\u.';
  const p = project(), ada = writer(), x = api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Tide', brief: 'One\u200b.' });
  api.harnessMediaAskDraft(x.id, { agentId: ada.id, ask: '' }, x.revision);
  report('Tide', exact);
  let page = await draw();
  const press = async (...names) => { for (const name of names) { await page.press(name); page = await draw(); } };
  const pres = () => [...page.el.querySelectorAll('pre')].map(e => e.textContent), clean = () => assert.ok(!/[\u202e\u202c\u200b\u{e0041}\u{e0042}]/u.test(page.text), 'none of them is on the page itself');
  await press('Open Tide');
  assert.deepEqual(pres(), ['One\\u{200b}.', shown]);
  assert.ok(page.lines.includes('1 character in this text cannot be seen or changes its direction. It is written above as a code that begins with \\u.'));
  assert.ok(page.lines.includes(said5));
  clean();
  await press('Use the proposal for Tide', 'Send Tide for review');
  assert.deepEqual(pres(), ['One\\u{200b}.', shown]);
  clean();
  // Said right before the button that approves, and the approval is for the text with them in it.
  const approve = [...page.el.querySelectorAll('button')].find(b => b.textContent === 'Approve Tide as this text');
  assert.equal(approve.parentNode.previousElementSibling.textContent, said5 + ' Your approval is for the text with them in it.');
  await press('Approve Tide as this text');
  assert.deepEqual([item('Tide').state, item('Tide').body, item('Tide').sha], ['approved', exact, sha(exact)]);
  // A text with nothing hidden in it says nothing.
  const y = api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Plain' });
  api.harnessMediaUpdate(y.id, { body: 'Plain words.' }, y.revision);
  page = await draw();
  await press('Open Plain', 'Send Plain for review');
  assert.ok(!/cannot be seen/.test(page.text));
});

test('what is said of a draft that was asked for is what its task records, and a draft that is not taken is not called nothing', async t => {
  const { api, harness, ctx, draw, writer, project, item, report } = stage(t, 'liminal-ui-media-task-');
  const p = project(), ada = writer(), x = api.harnessMediaCreate({ projectId: p.id, kind: 'script', name: 'Tide' });
  api.harnessMediaUpdate(x.id, { body: 'Words.' }, x.revision);
  const ask = () => api.harnessMediaAskDraft(x.id, { agentId: ada.id, ask: '' }, item('Tide').revision);
  ask();
  let page = await draw();
  await page.press('Open Tide');
  const who = 'Ada (scripted, not AI)', task = item('Tide').proposalTaskId;
  for (const [status, words] of [['queued', who + ' is asked for a draft, and the task waits for its turn'], ['running', who + ' is writing a draft'], ['approval', who + '’s task for a draft waits for your approval of a step'], ['waiting', who + '’s task for a draft waits for other work to end']]) {
    if (item('Tide').proposalTaskStatus !== status) harness.setStatus(task, status);
    page = await draw();
    assert.ok(page.lines.includes(words + '.'), status);
    assert.ok(page.lines.some(l => l.startsWith('Script · Draft · project Launch · ') && l.endsWith(' · ' + words)), 'and in its row');
    assert.equal(/is writing a draft/.test(page.text), status === 'running', status);
  }
  // A second draft on its way while a first one waits: it takes the first one's place only in a draft.
  report('Tide', 'First draft.');
  ask();
  const asked = who + ' is asked for a draft, and the task waits for its turn.';
  page = await draw();
  assert.ok(page.lines.includes(asked + ' The proposal below stays until that draft arrives.'));
  assert.ok(page.lines.includes('An agent’s task for a draft is still open. Its draft is taken only if this is a draft when the task ends.'));
  await page.press('Send Tide for review');
  page = await draw();
  assert.ok(page.lines.includes(asked + ' It is taken only if this is a draft when the task ends.'));
  assert.ok(!/stays until that draft arrives/.test(page.text));
  const second = item('Tide').proposalTaskId;
  report('Tide', 'Second draft, a full page.');
  assert.deepEqual([harness.task(second).result, item('Tide').proposal], ['Second draft, a full page.', 'First draft.']);
  const feed = [...(await commandPanel(ctx)).querySelectorAll('ol.activity li')].map(li => li.textContent);
  assert.ok(feed.some(l => l.includes('Ada’s task for a draft ended, and no draft was taken from it · ')), feed.slice(0, 6).join(' | '));
  assert.ok(!feed.some(l => /nothing to use/.test(l)));
});

test('what is said of a file at a registered place is what was found there, and what is said to do is what works', async t => {
  const { api, harness, draw, said, project, put, item } = stage(t, 'liminal-ui-media-place-');
  const p = project(), at = put(p, 'poster.png', png('a')), disk = api.harnessMedia;
  let x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  const register = async rel => { x = item('Poster'); return api.harnessMediaRegister(x.id, { path: rel }, x.revision); };
  await register('poster.png');
  // Nobody has read an untouched file since a backup was restored. That is not said to be another file.
  const about = 'The file is not known to be the registered file: its size or date is another one, nobody has read it since a backup was restored, or reading it found other contents. Verify reads the whole file and tells which.';
  let page = await draw();
  const press = async (...names) => { for (const name of names) { await page.press(name); page = await draw(); } };
  await press('Open Poster');
  harness.run('UPDATE production_assets SET seen_mtime=NULL');
  page = await draw();
  assert.ok(page.lines.includes(about));
  await press('Verify Poster, version 1');
  assert.equal(said.at(-1), 'Read whole: poster.png holds exactly what was registered as version 1.');
  assert.ok(page.lines.some(l => l.startsWith('The file is as registered')));

  // The next version was saved over the first one: registering what is there again would do nothing, so it is not said.
  put(p, 'poster.png', png('b'));
  await register('poster.png');
  page = await draw();
  await press('Verify Poster, version 1');
  assert.equal(said.at(-1), 'Read whole: poster.png holds what was registered as version 2, not version 1. Version 2 is the newest.');
  // The first contents are back: what the page says to do is taken by the harness, and the page is not stuck.
  put(p, 'poster.png', png('a'));
  page = await draw();
  assert.ok(page.lines.includes('The newest file is not known to be the registered file. Verify it first. If it holds other contents, register them, or put the file of version 2 back.'));
  await press('Verify Poster, version 2');
  assert.equal(said.at(-1), 'Read whole: poster.png holds what was registered as version 1, not version 2. The newest is version 2. Put its file back, or register this one to make it the newest again.');
  await press('Look for files for Poster', 'Register the picked file for Poster');
  assert.equal(said.at(-1), 'These contents were registered here before. They are the newest again, as version 3.');
  assert.ok(page.has('Send Poster for review'));
  // Contents nobody registered.
  put(p, 'poster.png', png('c'));
  page = await draw();
  await press('Verify Poster, version 3');
  assert.equal(said.at(-1), 'Read whole: poster.png does not hold what was registered as version 3. Register it to make it a new version.');
  // Contents this production could not take: registering them is not said to be a step.
  put(p, 'poster.png', 'words, not a picture');
  page = await draw();
  await press('Verify Poster, version 3');
  assert.equal(said.at(-1), 'Read whole: poster.png does not hold what was registered as version 3. What is there now is not a file this production takes. Put the registered file back, or register another one.');
  x = item('Poster');
  await assert.rejects(async () => api.harnessMediaRegister(x.id, { path: 'poster.png' }, x.revision), /^Error: poster\.png is plain text, and an image production takes /, 'and it is refused if it is tried');
  // A folder at the place was not read.
  fs.rmSync(at); fs.mkdirSync(at);
  page = await draw();
  await press('Verify Poster, version 3');
  assert.equal(said.at(-1), 'What is at poster.png now was not read: it is a folder, a link, an empty file or one that is too large. It is not version 3. Put the registered file back, or register another one.');

  // With as many versions as it keeps, nothing says to register another one.
  api.harnessMedia = () => { const d = disk(); return { ...d, limits: { ...d.limits, assets: 2 } }; };
  page = await draw();
  assert.ok(page.lines.includes('The newest file is not known to be the registered file. Verify it first. If it holds other contents, put the file of version 3 back.'));
  await press('Verify Poster, version 3');
  assert.match(said.at(-1), /It is not version 3\. Put the registered file back\.$/);
  fs.rmdirSync(at); put(p, 'poster.png', png('c'));
  page = await draw();
  await press('Verify Poster, version 3');
  assert.equal(said.at(-1), 'Read whole: poster.png does not hold what was registered as version 3. Put the registered file back: this production keeps no more versions.');
  fs.rmSync(at);
  page = await draw();
  assert.ok(page.lines.includes('The newest file is not there now. Put it back before going on.'));
  await press('Verify Poster, version 3');
  assert.equal(said.at(-1), 'There is no file at poster.png now.');
  api.harnessMedia = disk;
});

test('a file that is brought in again is said to be where the record says, never where the owner picked it', async t => {
  const { api, draw, said, project, put, item } = stage(t, 'liminal-ui-media-again-');
  const p = project(), first = put(p, 'media/poster.png', png('a'));
  const x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  await api.harnessMediaRegister(x.id, { path: 'media/poster.png' }, x.revision);
  // As the main process does it when the registered file is gone: a new copy with a name of its own.
  api.harnessMediaBringIn = async (id, revision) => { fs.rmSync(first); put(p, 'media/poster-2.png', png('a')); return api.harnessMediaRegister(id, { path: 'media/poster-2.png' }, revision); };
  let page = await draw();
  await page.press('Open Poster');
  page = await draw();
  await page.press('Bring in a file for Poster');
  assert.equal(said.at(-1), 'These contents are registered here already, as version 1. Its place is now media/poster-2.png.');
  assert.deepEqual(item('Poster').assets.map(a => a.path), ['media/poster-2.png']);
});

test('files that cannot be registered from where they are, are counted and never called absent', async t => {
  const { api, draw, said, project, put } = stage(t, 'liminal-ui-media-left-');
  const p = project(), real = api.harnessMediaCandidates;
  const x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  const found = await real(x.id);
  assert.deepEqual([found.files, found.leftOut, found.tooLarge], [[], 0, 0], 'the harness counts both');
  let page = await draw(), counts = {};
  api.harnessMediaCandidates = async id => ({ ...(await real(id)), ...counts });
  const look = async () => { await page.press('Look for files for Poster'); page = await draw(); };
  await page.press('Open Poster');
  page = await draw();
  await look();
  assert.equal(said.at(-1), 'No image was found.');
  assert.ok(page.lines.includes('No image was found in the project’s folder. A file is known by its first bytes, not by its name.'));
  const names = n => n + ' in the folder under a name, or in a folder with a name, that this app cannot use. Rename what has it, or bring the file in: the copy gets a name that works.';
  counts = { leftOut: 2, tooLarge: 1 };
  await look();
  assert.equal(said.at(-1), 'No image that can be registered was found.');
  assert.ok(page.lines.includes('No image that can be registered was found in the project’s folder. A file is known by its first bytes, not by its name.'));
  assert.ok(page.lines.includes(names('2 files of this kind are')));
  assert.ok(page.lines.includes('1 image is in the folder and too large to register. Make a smaller one.'));
  // Said beside a list as well: one that was found does not hide the others.
  put(p, 'a.png', png('a'));
  counts = { leftOut: 1, tooLarge: 0 };
  await look();
  assert.equal(said.at(-1), '1 file found.');
  assert.ok(page.has('Register the picked file for Poster') && page.lines.includes(names('1 image is')));
});

test('a path never hides a character, on the page or in a refusal', async t => {
  for (const c of ['\u{e0001}', '\u{e0041}', '\u3164', '\uffa0', '\u115f', '\u180e', '\u034f', '\ufe0f', '\u2800', '\ufff9', '\u202e', '\u200b', '\u00ad', '\u2028', '\u0007']) assert.equal(place('a' + c + 'b.png'), 'a?b.png', c.codePointAt(0).toString(16));
  assert.equal(place('Caf\u00e9 \u05d0 \u{1f600}.png'), 'Caf\u00e9 \u05d0 \u{1f600}.png');
  const { api, draw, said, project, put, item } = stage(t, 'liminal-ui-media-turned-');
  const p = project(), rel = 'cover\u202egnp.exe.png', at = put(p, rel, png('a'));
  const x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Cover' });
  await api.harnessMediaRegister(x.id, { path: rel }, x.revision);
  let page = await draw();
  await page.press('Open Cover');
  page = await draw();
  put(p, rel, png('b'));
  await page.press('Send Cover for review');
  assert.equal(said.at(-1), 'Refused: This is not what you looked at. Look again. The file cover?gnp.exe.png is no longer what was registered as version 1. Register it again to make it a new version.');
  put(p, rel, png('a'));
  await api.harnessMediaVerify(item('Cover').assets[0].id);
  page = await draw();
  fs.rmSync(at);
  await page.press('Send Cover for review');
  assert.equal(said.at(-1), 'Refused: The file cover?gnp.exe.png is not there now. Put it back, or register another file.');
});

test('a file on a piece that is recorded as published is not said to be one that can be detached', async t => {
  const { api, draw, project, put } = stage(t, 'liminal-ui-media-out-');
  const p = project();
  put(p, 'poster.png', png('a'));
  let x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name: 'Poster' });
  x = await api.harnessMediaRegister(x.id, { path: 'poster.png' }, x.revision);
  x = await api.harnessMediaSubmit(x.id, { sha: x.sha }, x.revision);
  x = await api.harnessMediaApprove(x.id, { sha: x.sha }, x.revision);
  const camp = api.harnessCampaignCreate({ projectId: p.id, name: 'Spring' });
  const piece = async title => { const y = api.harnessPieceAdd(camp.id, { kind: 'post', title, body: 'The charts are in.' }); await api.harnessMediaAttach(y.id, { assetId: x.assets[0].id }, y.revision); return title; };
  const now = title => api.harnessCampaign(camp.id).list.find(y => y.title === title);
  const publish = async title => { let y = now(title); api.harnessPieceSubmit(y.id, y.revision); y = now(title); api.harnessPieceApprove(y.id, y.revision); y = now(title); await api.harnessPiecePublished(y.id, { url: '' }, y.revision); };
  const says = async () => { const page = await draw(); assert.ok(!page.has('Remove Poster')); return page.lines.filter(l => l.startsWith('A file of this production')); };
  await publish(await piece('One'));
  await (await draw()).press('Open Poster');
  assert.deepEqual(await says(), ['A file of this production is part of a campaign piece recorded as published, and stays there as it went out. The production can be removed only after that piece is removed at the Campaign Desk.']);
  await piece('Two');
  assert.deepEqual(await says(), ['A file of this production is attached to a campaign piece, so it cannot be removed. Detach it at the Campaign Desk first.',
    'A file of this production is also part of a campaign piece recorded as published, and stays there as it went out. The production can be removed only after that piece is removed at the Campaign Desk.']);
  await publish('Two');
  assert.deepEqual(await says(), ['A file of this production is part of 2 campaign pieces recorded as published, and stays there as it went out. The production can be removed only after those pieces are removed at the Campaign Desk.']);
});

test('the app opens the Media Studio from the Dreamscape and draws it again on a live event', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-media-app-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub(), api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  let live = null;
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness(fn) { live = fn; } };
  api.harnessProjectCreate({ name: 'Launch' });
  await import('../src/ui/app.mjs?studio');
  const panel = document.getElementById('panel');
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1500) + ' | notice: ' + document.getElementById('notice').textContent);
  };
  await until(() => document.querySelector('#district-strip [data-district="dreamscape"]'));
  document.querySelector('#district-strip [data-district="dreamscape"]').click();
  await until(() => btn('Media Studio'));
  btn('Media Studio').click();
  await until(() => btn('Save new production'));
  assert.equal(panel.querySelector('h2').textContent, 'Media Studio');
  const name = panel.querySelector('[aria-label="New production name"]');
  name.value = 'Harbour film'; name.dispatchEvent(new window.Event('input'));
  btn('Save new production').click();
  await until(() => btn('Close Harbour film') && /Write the text first: there is nothing to look at yet\./.test(panel.textContent));
  assert.match(document.getElementById('notice').textContent, /Started “Harbour film”, a draft\./);
  // Written elsewhere: the page shows it when the harness says something happened, with no press here.
  const x = api.harnessMedia().productions[0];
  api.harnessMediaUpdate(x.id, { body: 'Scene 1. The harbour.' }, x.revision);
  live({ worldId: 'w', event: { type: 'media.production', data: { productionId: x.id, state: 'changed' } } });
  await until(() => btn('Send Harbour film for review') && /Scene 1\. The harbour\./.test(panel.textContent));
  // A draft arrives while the owner writes, and the page is left alone for that. A save is refused once, and the
  // page then shows why with the words still in the form, so the next one is taken.
  const notice = () => document.getElementById('notice').textContent, words = () => panel.querySelector('[aria-label="Text of Harbour film"]');
  btn('Change Harbour film').click();
  await until(words);
  words().value = 'Scene 2. Mine.'; words().dispatchEvent(new window.Event('input'));
  const ada = harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  const asked = api.harnessMediaAskDraft(x.id, { agentId: ada.id, ask: '' }, api.harnessMediaItem(x.id).revision);
  harness.finish(asked.proposalTaskId, 'done', { result: 'The scene of an agent.' });
  btn('Save Harbour film').click();
  await until(() => notice() === COMPARE && /The scene of an agent\./.test(panel.textContent));
  assert.deepEqual([words().value, api.harnessMediaItem(x.id).body], ['Scene 2. Mine.', 'Scene 1. The harbour.']);
  btn('Save Harbour film').click();
  await until(() => notice() === 'Saved.');
  assert.deepEqual([api.harnessMediaItem(x.id).body, api.harnessMediaItem(x.id).proposal], ['Scene 2. Mine.', 'The scene of an agent.']);
});
