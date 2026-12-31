import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';
import { namer } from '../src/ui/names.mjs';
import { campaignsPanel } from '../src/ui/campaigns-panel.mjs';
import { COMPARE, MOVED } from '../src/ui/studio-panel.mjs';

// The way a control's name is heard: case, runs of spaces and the Unicode form of a letter make no difference.
const heard = s => String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const pause = () => new Promise(r => setTimeout(r, 3)); // records made in order, never in one millisecond

// The screen drawn by its own module over a real harness in a paused world. Only the page helpers
// (node, button, row, text, box) are the test's own, so a press goes to the real action. Every
// draw checks that no two controls on the page are heard the same.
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
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const said = []; // every notice the page gave, in order
  let acting = null; // a press is over when its action is: one that reads a file takes longer than a pause
  const ctx = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return api[key](...args); }, act: fn => (acting = fn()), say(m) { said.push(m); }, open() {}, node,
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; },
    row: group, box: group, text: s => node('p', s) };
  const draw = async () => {
    const el = await campaignsPanel(ctx);
    const names = [...el.querySelectorAll('button, summary')].map(b => b.textContent)
      .concat([...el.querySelectorAll('[aria-label]')].map(x => x.getAttribute('aria-label')));
    const said = names.map(heard);
    assert.deepEqual(said.filter((n, i) => said.indexOf(n) !== i), [], 'no two controls on the screen are heard the same');
    return { el, names, count: name => names.filter(n => n === name).length,
      press: async name => { const b = [...el.querySelectorAll('button')].filter(x => x.textContent === name); assert.equal(b.length, 1, name); acting = null; b[0].dispatchEvent(new document.defaultView.Event('click')); await acting; await pause(); } };
  };
  return { api, harness, draw, said };
}

test('no two controls of the Campaign Desk are called the same, whatever a piece is titled', async t => {
  // A name is given only when no control written with it is taken, in any Unicode form.
  assert.deepEqual(['Tide', 'Tide for good', 'Caf\u00e9', 'Cafe\u0301', 'new one'].map(namer(['Remove new one'], n => ['Remove ' + n, 'Remove ' + n + ' for good'])),
    ['Tide', 'Tide for good (2)', 'Caf\u00e9', 'Cafe\u0301 (2)', 'new one (2)']);

  const { api, harness, draw } = stage(t, 'liminal-ui-campaign-names-');
  harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  api.harnessProjectCreate({ name: 'Launch' });
  const projectId = api.harnessState().projects[0].id;
  const spring = api.harnessCampaignCreate({ projectId, name: 'Spring' }); await pause();
  api.harnessCampaignCreate({ projectId, name: 'Tide' }); await pause(); // stays closed: only its "Open" is on the page
  // Titled like the campaign, like the page's own labels, like another piece's second press, and twice
  // the same word in two Unicode forms (one é, and e with a combining accent).
  const titles = ['Spring', 'new campaign', 'state of Spring', 'Tide', 'Tide for good', 'Caf\u00e9', 'Cafe\u0301', 'Spring and its 8 pieces'];
  for (const title of titles) { api.harnessPieceAdd(spring.id, { kind: 'post', title, body: 'Words.' }); await pause(); }
  const kept = () => api.harnessCampaign(spring.id).list.map(p => p.title);
  assert.deepEqual(kept(), titles, 'the titles are kept as they were written');
  // Each of these reads like another control, so each carries the start of its own id.
  const named = api.harnessCampaign(spring.id).list.map(p => p.title + ' (' + p.id.slice(0, 6) + ')');

  let page = await draw();
  assert.deepEqual(page.names.filter(n => n.startsWith('Open ')), ['Open Spring', 'Open Tide']);
  await page.press('Open Spring');
  page = await draw();
  assert.deepEqual(page.names.filter(n => n.startsWith('Reword ')), named.map(n => 'Reword ' + n));
  assert.deepEqual(page.names.filter(n => n.startsWith('Ask an agent for a draft')), named.map(n => 'Ask an agent for a draft of ' + n), 'each piece\'s request has a heading of its own');
  // Every piece in turn, being reworded and then one press from removal.
  for (const name of named) {
    await page.press('Reword ' + name);
    page = await draw();
    assert.deepEqual([page.count('Save ' + name), page.count('Text of ' + name)], [1, 1]);
    await page.press('Leave ' + name + ' as it is');
    page = await draw();
    await page.press('Remove ' + name);
    page = await draw();
    assert.deepEqual([page.count('Remove ' + name + ' for good'), page.count('Keep ' + name)], [1, 1]);
    await page.press('Keep ' + name);
    page = await draw();
  }
  assert.deepEqual(kept(), titles);
  // "Remove Spring" is the campaign's own, and a first press only asks.
  await page.press('Remove Spring');
  page = await draw();
  assert.deepEqual([page.count('Remove Spring and its 8 pieces for good'), page.count('Keep Spring'), kept().length], [1, 1, 8]);
  await page.press('Keep Spring');
  page = await draw();
  // "Remove Tide for good" is the second press on the piece titled Tide, and on nothing else.
  await page.press('Remove ' + named[3]);
  page = await draw();
  await page.press('Remove ' + named[3] + ' for good');
  assert.deepEqual(kept(), titles.filter(x => x !== 'Tide'));
  page = await draw();
  await page.press('Close Spring');
  assert.deepEqual((await draw()).names.filter(n => n.startsWith('Open ')), ['Open Spring', 'Open Tide']);
});

test('the Campaign Desk says a scripted agent is scripted (not AI) where it is picked and while it writes', async t => {
  const { api, harness, draw } = stage(t, 'liminal-ui-campaign-scripted-');
  harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'The new tide charts are in.' }] } }); await pause();
  harness.createAgent({ name: 'Bo', profession: 'Scout', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  api.harnessProjectCreate({ name: 'Launch' });
  const camp = api.harnessCampaignCreate({ projectId: api.harnessState().projects[0].id, name: 'Spring charts' });
  api.harnessPieceAdd(camp.id, { kind: 'post', title: 'By the script', dueDay: Date.UTC(2027, 2, 5) }); await pause();
  api.harnessPieceAdd(camp.id, { kind: 'post', title: 'By the model' });
  let page = await draw();
  await page.press('Open Spring charts');
  page = await draw();
  const picker = title => page.el.querySelector('[aria-label="Agent to draft ' + title + '"]');
  assert.deepEqual([...picker('By the script').querySelectorAll('option')].map(o => o.textContent).sort(), ['Ada (scripted, not AI)', 'Bo']);
  const choose = (title, label) => {
    picker(title).querySelector('option[selected]')?.removeAttribute('selected');
    [...picker(title).querySelectorAll('option')].find(o => o.textContent === label).setAttribute('selected', '');
  };
  choose('By the script', 'Ada (scripted, not AI)');
  await page.press('Ask for a draft of By the script');
  page = await draw();
  choose('By the model', 'Bo');
  await page.press('Ask for a draft of By the model');
  page = await draw();
  // The world is paused, so both tasks wait: the page names who writes, and which of them is a script.
  const lines = [...page.el.querySelectorAll('p')].map(p => p.textContent).filter(s => / is asked for a draft/.test(s));
  assert.deepEqual(lines, ['Ada (scripted, not AI) is asked for a draft, and the task waits for its turn.', 'Bo is asked for a draft, and the task waits for its turn.']);
  assert.deepEqual(api.harnessCampaign(camp.id).list.map(p => [p.proposalBy, p.proposalScripted]), [['Ada', true], ['Bo', false]]);

  // The window's calendar action hands the rows over with the number the range holds, and refuses a range read backwards.
  const month = await api.harnessCampaignCalendar({ from: Date.UTC(2027, 2, 1), to: Date.UTC(2027, 2, 31) });
  assert.deepEqual([month.pieces.map(p => [p.title, p.campaign]), month.total], [[['By the script', 'Spring charts']], 1]);
  assert.throws(() => api.harnessCampaignCalendar({ from: Date.UTC(2027, 2, 31), to: Date.UTC(2027, 2, 1) }), /The last day is before the first\./);
  await page.press('Close Spring charts');
});

test('the Campaign Desk names who is writing apart from who wrote what waits, lets a proposal be dropped on a piece that moved on, shows a restored record\'s note, and says what a removal stopped', async t => {
  const { api, harness, draw, said } = stage(t, 'liminal-ui-campaign-seams-');
  const ada = harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Charts, by the script.' }] } }); await pause();
  const bea = harness.createAgent({ name: 'Bea', profession: 'Writer', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  api.harnessProjectCreate({ name: 'Launch' });
  const camp = api.harnessCampaignCreate({ projectId: api.harnessState().projects[0].id, name: 'Spring charts' });
  const piece = () => api.harnessCampaign(camp.id).list[0];
  api.harnessPieceAdd(camp.id, { kind: 'post', title: 'Tide charts', body: 'The charts are in.' });
  const taskOf = () => harness.get('SELECT proposal_task_id AS id FROM campaign_pieces WHERE id=?', piece().id).id;

  // Ada, a script, is asked and her task ends: her line waits as a proposal.
  api.harnessPieceAskDraft(piece().id, { agentId: ada.id, ask: 'Short.' }, piece().revision);
  harness.finish(taskOf(), 'done', { result: 'Charts, by the script.' });
  // Then Bea, a model, is asked too. While Bea's task waits, Ada's line is still the proposal.
  api.harnessPieceAskDraft(piece().id, { agentId: bea.id, ask: 'Longer.' }, piece().revision);
  assert.deepEqual((({ proposal, proposalBy, proposalScripted, writingBy, writingScripted }) => ({ proposal, proposalBy, proposalScripted, writingBy, writingScripted }))(piece()),
    { proposal: 'Charts, by the script.', proposalBy: 'Ada', proposalScripted: true, writingBy: 'Bea', writingScripted: false });
  let page = await draw();
  await page.press('Open Spring charts');
  page = await draw();
  const lines = () => [...page.el.querySelectorAll('p')].map(p => p.textContent);
  assert.ok(lines().includes('Bea is asked for a draft, and the task waits for its turn. The proposal below stays until that draft arrives.'), 'the writer is named, and is not called a script');
  assert.ok(lines().includes('Proposal by Ada (scripted, not AI). It is not the piece until you use it:'), 'what waits keeps its own author and its label');
  assert.equal(lines().some(s => /Bea \(scripted/.test(s) || /^Ada.* is (writing|asked)/.test(s)), false);

  // Bea's task ends without a report, and the owner sends the piece on. The proposal can still
  // be dropped there, and can no longer be used.
  harness.finish(taskOf(), 'failed', { error: 'The model could not be reached.' });
  api.harnessPieceSubmit(piece().id, piece().revision);
  page = await draw();
  assert.deepEqual([page.count('Drop the proposal for Tide charts'), page.count('Use the proposal for Tide charts')], [1, 0]);
  assert.ok(lines().includes('Proposal by Ada (scripted, not AI). It is not the piece until you use it:'), 'the label stays on a proposal whose newest task was another agent\'s');
  await page.press('Drop the proposal for Tide charts');
  assert.deepEqual([piece().proposal, piece().state, said.at(-1)], ['', 'review', 'Proposal dropped.']);

  // A published record kept from a restored backup shows the note that says so.
  api.harnessPieceApprove(piece().id, piece().revision);
  await api.harnessPiecePublished(piece().id, { url: 'https://example.com/news/1' }, piece().revision); // attached files are read first, so this is over later
  harness.run('UPDATE campaign_pieces SET note=? WHERE id=?', 'This record came from a restored backup. Its approval cannot be checked here.', piece().id);
  page = await draw();
  assert.ok(lines().includes('This record came from a restored backup. Its approval cannot be checked here.'));
  assert.equal(lines().some(s => /^Sent back: /.test(s)), false, 'a note on a published record is not called a reason it was sent back');

  // Removing a piece whose draft is being written cancels that task, and the page says so.
  api.harnessPieceAdd(camp.id, { kind: 'post', title: 'Second piece', body: 'Soon.' });
  const second = () => api.harnessCampaign(camp.id).list.find(p => p.title === 'Second piece');
  api.harnessPieceAskDraft(second().id, { agentId: ada.id, ask: 'Short.' }, second().revision);
  const writing = harness.get('SELECT proposal_task_id AS id FROM campaign_pieces WHERE id=?', second().id).id;
  page = await draw();
  await page.press('Remove Second piece');
  page = await draw();
  await page.press('Remove Second piece for good');
  assert.deepEqual([said.at(-1), harness.task(writing).status], ['Piece removed. 1 task that was writing a draft for it was cancelled.', 'cancelled']);
  page = await draw();
  await page.press('Close Spring charts');
});

// Enterprise District, phase 6d: a piece carries files that the owner approved in the Media Studio.
test('a piece carries approved files of its own project, and is recorded as published only with the files that were approved', async t => {
  const { api, harness, draw, said } = stage(t, 'liminal-ui-campaign-files-');
  const project = name => { api.harnessProjectCreate({ name }); return harness.project(api.harnessState().projects.find(p => p.name === name).id); };
  const launch = project('Launch'), other = project('Other');
  // A PNG's real header with one more letter after it: another letter is another file.
  const png = letter => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d', 'hex'), Buffer.from('IHDR'), Buffer.from('000000010000000108060000001f15c489', 'hex'), Buffer.from(letter)]);
  let age = 0;
  const put = (p, rel, letter) => { const abs = path.join(p.workspace, rel); fs.writeFileSync(abs, png(letter)); age += 60; fs.utimesSync(abs, 1700000000 + age, 1700000000 + age); return abs; };
  const newest = x => api.harnessMediaItem(x.id);
  const approve = async x => { x = newest(x); const sha = x.kind === 'script' ? x.sha : x.assets[0].sha256; await api.harnessMediaSubmit(x.id, { sha }, x.revision); return api.harnessMediaApprove(x.id, { sha }, newest(x).revision); };
  const image = async (p, name, rel, letter) => { put(p, rel, letter); const x = api.harnessMediaCreate({ projectId: p.id, kind: 'image', name }); await pause(); return api.harnessMediaRegister(x.id, { path: rel }, x.revision); };
  const camp = api.harnessCampaignCreate({ projectId: launch.id, name: 'Spring' }); await pause();
  for (const title of ['Tide', 'Detach file 1 from Tide']) { api.harnessPieceAdd(camp.id, { kind: 'post', title, body: 'Words.' }); await pause(); }
  const piece = () => api.harnessCampaign(camp.id).list[0];
  let page, lines;
  const redraw = async () => { page = await draw(); lines = [...page.el.querySelectorAll('p')].map(p => p.textContent); };
  const option = label => [...[...page.el.querySelectorAll('select')].find(s => s.getAttribute('aria-label') === label).querySelectorAll('option')];
  const refused = async name => { const before = said.length; await assert.rejects(page.press(name)); assert.equal(said.length, before); };
  await redraw();
  await page.press('Open Spring');

  // Nothing approved yet: the screen says so and offers no attaching.
  const cover = await image(launch, 'Cover <b>x</b>', 'cover\u202egnp.png', 'a'), draft = await image(launch, 'Not approved', 'draft.png', 'b');
  await redraw();
  assert.ok(lines.includes('A piece can carry files that you approved in the Media Studio for this project. None is approved now.'));
  assert.deepEqual(page.names.filter(n => /attach/i.test(n) && !/ Detach file 1 from Tide/.test(n)), []);

  // Offered: the approved files of this project. A text is not a file, a draft is not approved, and another project's file is not this one's.
  await approve(cover); await approve(await image(other, 'Foreign', 'foreign.png', 'c'));
  const words = api.harnessMediaCreate({ projectId: launch.id, kind: 'script', name: 'Words' });
  await approve(api.harnessMediaUpdate(words.id, { body: 'Come and see.' }, words.revision));
  await redraw();
  assert.deepEqual(option('File to attach to Tide').map(o => o.textContent), ['Cover <b>x</b> \u00b7 Image']);
  assert.equal(page.el.querySelectorAll('b, img, svg').length, 0, 'a name is written as it is, never as markup');
  assert.equal(api.harnessMediaItem(draft.id).state, 'draft');

  // Attaching ends an approval: what was approved did not carry this file.
  api.harnessPieceSubmit(piece().id, piece().revision); api.harnessPieceApprove(piece().id, piece().revision);
  await redraw();
  await page.press('Attach the picked file to Tide');
  assert.deepEqual([said.at(-1), piece().state, piece().attachments.length], ['Attached, version 1: it was read whole just now. The piece is a draft again.', 'draft', 1]);
  await redraw();
  assert.ok(lines.includes('File 1: Cover <b>x</b> \u00b7 Image \u00b7 version 1 \u00b7 PNG image \u00b7 cover?gnp.png \u00b7 approved \u00b7 as registered, by its size and date'), lines.join('\n'));
  assert.equal(page.count('Attach the picked file to Tide'), 0, 'there is no second file to attach');
  assert.deepEqual([page.count('Detach file 1 from Tide'), page.count('Reword Detach file 1 from Tide (2)') + page.count('Reword Detach file 1 from Tide')], [1, 1]);
  // While the piece is being reworded its files are listed and stay as they are.
  await page.press('Reword Tide'); await redraw();
  assert.deepEqual([page.count('Detach file 1 from Tide'), lines.some(s => s.startsWith('File 1: '))], [0, true]);
  await page.press('Leave Tide as it is'); await redraw();
  await page.press('Detach file 1 from Tide');
  assert.deepEqual([said.at(-1), piece().attachments.length, api.harnessMediaItem(cover.id).state], ['Detached. The file and its production stay as they are.', 0, 'approved']);
  await redraw();
  await page.press('Attach the picked file to Tide');
  assert.equal(said.at(-1), 'Attached, version 1: it was read whole just now.', 'a draft stays a draft, and nothing says otherwise');

  // The file goes missing after the piece was approved: no record can be made, and the screen says why.
  api.harnessPieceSubmit(piece().id, piece().revision); api.harnessPieceApprove(piece().id, piece().revision);
  const file = path.join(launch.workspace, 'cover\u202egnp.png');
  fs.renameSync(file, file + '.away');
  await redraw();
  assert.ok(lines.includes('It cannot be recorded as published with \u201cCover <b>x</b>\u201d: that file is not there now. Detach it, or see to it in the Media Studio.'), lines.join('\n'));
  assert.equal(page.count('Record Tide as published by me'), 0);
  fs.renameSync(file + '.away', file);

  // Other contents in the file, of the same size: the button is there, and the record is refused when the file is read.
  put(launch, 'cover\u202egnp.png', 'z');
  await redraw();
  assert.ok(lines.some(s => s.startsWith('File 1: ') && s.endsWith('approved \u00b7 not known to be the registered file')), lines.join('\n'));
  await refused('Record Tide as published by me');
  assert.equal(piece().state, 'approved');
  put(launch, 'cover\u202egnp.png', 'a');

  // The approval of the file ends in the Media Studio: the piece can no longer be recorded with it.
  put(launch, 'cover-2.png', 'd');
  await api.harnessMediaRegister(cover.id, { path: 'cover-2.png' }, newest(cover).revision);
  await redraw();
  assert.ok(lines.some(s => s.startsWith('File 1: ') && s.includes(' \u00b7 no longer approved \u00b7 ')), lines.join('\n'));
  assert.ok(lines.includes('It cannot be recorded as published with \u201cCover <b>x</b>\u201d: that file is no longer approved. Detach it, or see to it in the Media Studio.'));
  assert.equal(page.count('Record Tide as published by me'), 0);

  // Version 2 is approved and goes in the place of version 1; then the record is made, after each file was read again.
  await approve(cover);
  await redraw();
  await page.press('Detach file 1 from Tide');
  assert.equal(said.at(-1), 'Detached. The file and its production stay as they are. The piece is a draft again.');
  await redraw();
  await page.press('Attach the picked file to Tide');
  assert.equal(said.at(-1), 'Attached, version 2: it was read whole just now.');
  api.harnessPieceSubmit(piece().id, piece().revision); api.harnessPieceApprove(piece().id, piece().revision);
  await redraw();
  await page.press('Record Tide as published by me');
  assert.deepEqual([said.at(-1), piece().state], ['Recorded as published by you. The app published nothing. Each attached file was read again and is the approved one.', 'published']);
  await redraw();
  assert.ok(lines.some(s => s.startsWith('File 1: Cover <b>x</b> \u00b7 Image \u00b7 version 2 ')), 'what went out is kept as it went out');
  assert.equal(page.count('Detach file 1 from Tide'), 0);
  await page.press('Close Spring');
});

// Enterprise District, phase 6c: the Campaign Desk screen, driven through the page's own controls
// over a real harness. The agent that drafts is scripted (not AI), so the proposal is the script's.
// What the desk's tests below share: a page that is drawn again after every press, and its fields by name.
async function desk(t, prefix) {
  const s = stage(t, prefix), { api, harness } = s;
  api.harnessProjectCreate({ name: 'Launch' });
  const project = harness.project(api.harnessState().projects[0].id), camp = api.harnessCampaignCreate({ projectId: project.id, name: 'Spring' });
  const d = { ...s, project, camp, page: null };
  const named = name => { const found = [...d.page.el.querySelectorAll('[aria-label]')].filter(x => x.getAttribute('aria-label') === name); assert.equal(found.length, 1, name); return found[0]; };
  const event = name => new d.page.el.ownerDocument.defaultView.Event(name);
  d.redraw = async () => { d.page = await s.draw(); };
  d.press = async (...names) => { for (const name of names) { await d.page.press(name); await d.redraw(); } };
  d.refused = async (name, why) => { await assert.rejects(d.page.press(name), why); await d.redraw(); };
  d.field = named;
  d.type = (name, value) => { const el = named(name); el.value = value; el.dispatchEvent(event('input')); };
  d.options = name => [...named(name).querySelectorAll('option')];
  d.pick = (name, words) => { const all = d.options(name), want = all.filter(o => o.textContent.includes(words)); assert.equal(want.length, 1, words); for (const o of all) o.removeAttribute('selected'); want[0].setAttribute('selected', ''); named(name).dispatchEvent(event('change')); };
  d.fold = (name, open) => { const el = [...d.page.el.querySelectorAll('details')].find(x => x.querySelector('summary').textContent === name); el.open = open; el.dispatchEvent(event('toggle')); };
  d.isOpen = name => [...d.page.el.querySelectorAll('details')].find(x => x.querySelector('summary').textContent === name).open;
  d.lines = () => [...d.page.el.querySelectorAll('p')].map(p => p.textContent);
  d.piece = title => api.harnessCampaign(camp.id).list.find(p => p.title === title);
  d.add = async (title, body = 'Words.') => { api.harnessPieceAdd(camp.id, { kind: 'post', title, body }); await pause(); };
  // An approved image of the project: a PNG's real header and one more letter.
  d.image = async (name, rel, letter) => {
    fs.writeFileSync(path.join(project.workspace, rel), Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d', 'hex'), Buffer.from('IHDR'), Buffer.from('000000010000000108060000001f15c489', 'hex'), Buffer.from(letter)]));
    let x = api.harnessMediaCreate({ projectId: project.id, kind: 'image', name }); await pause();
    x = await api.harnessMediaRegister(x.id, { path: rel }, x.revision);
    x = await api.harnessMediaSubmit(x.id, { sha: x.sha }, x.revision);
    return api.harnessMediaApprove(x.id, { sha: x.sha }, x.revision);
  };
  await d.redraw();
  await d.press('Open Spring');
  return d;
}

test('what is typed at the Campaign Desk is kept when a file is attached, when the page is drawn again and when a press is refused', async t => {
  const d = await desk(t, 'liminal-ui-campaign-kept-'), { api, harness, said, press, refused, type, field, fold, isOpen, piece } = d;
  harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  await d.image('Poster', 'poster.png', 'a');
  for (const title of ['One', 'Two']) await d.add(title, 'Old ' + title + '.');
  await d.redraw();
  await press('Reword One');
  type('Text of One', 'An hour of new words.');
  type('New piece title', 'Three'); type('New piece text', 'Its text.'); type('New piece day', 'soon');
  type('New campaign name', 'Summer'); type('New campaign goal', 'Fill the pier.');
  type('Request for the draft of Two', 'Short and dry.'); fold('Ask an agent for a draft of Two', true);
  const kept = () => ['Text of One', 'New piece title', 'New piece text', 'New piece day', 'New campaign name', 'New campaign goal', 'Request for the draft of Two'].map(n => field(n).value);
  const all = ['An hour of new words.', 'Three', 'Its text.', 'soon', 'Summer', 'Fill the pier.', 'Short and dry.'];
  await press('Attach the picked file to Two');
  assert.match(said.at(-1), /^Attached, version 1/);
  assert.deepEqual([kept(), isOpen('Ask an agent for a draft of Two')], [all, true]);
  await press('Detach file 1 from Two');
  assert.deepEqual([kept(), isOpen('Ask an agent for a draft of Two')], [all, true]);
  // Refused, for a day the calendar does not have: nothing is lost, and it is taken once the day is put right.
  await refused('Save new piece');
  assert.deepEqual(kept(), all);
  type('New piece day', '2027-03-01');
  await press('Save new piece');
  assert.deepEqual([said.at(-1), piece('Three').body, field('New piece title').value, field('New piece text').value, field('New piece day').value], ['Added “Three”, a draft.', 'Its text.', '', '', '']);
  await press('Save One');
  assert.deepEqual([said.at(-1), piece('One').body], ['Saved.', 'An hour of new words.']);
  await press('Ask for a draft of Two');
  assert.equal(piece('Two').proposalTaskStatus, 'queued');

  // The reason, the address and the state of the campaign, each through a refusal.
  await press('Send One for review');
  type('Reason to send back One', 'Too long.');
  await d.redraw();
  assert.equal(field('Reason to send back One').value, 'Too long.');
  await press('Approve One as worded');
  type('Where One was published', 'not an address');
  await refused('Record One as published by me');
  assert.equal(field('Where One was published').value, 'not an address');
  d.pick('State of Spring', 'Running');
  const c = api.harnessCampaign(d.camp.id);
  api.harnessCampaignUpdate(c.id, { goal: 'Another goal.' }, c.revision);
  await refused('Save state of Spring', e => e.message === MOVED);
  assert.equal(d.options('State of Spring').find(o => o.selected).textContent, 'Running');
  await press('Save state of Spring');
  assert.deepEqual([said.at(-1), api.harnessCampaign(c.id).run, api.harnessCampaign(c.id).goal], ['Spring is running.', 'running', 'Another goal.']);
  // The new campaign goes with its own save.
  await press('Save new campaign');
  assert.deepEqual([field('New campaign name').value, field('New campaign goal').value], ['', '']);
});

test('new wording typed over a piece that changed since is said to be so and saved only on purpose', async t => {
  const d = await desk(t, 'liminal-ui-campaign-newer-'), { api, said, press, refused, type, field, piece, lines } = d;
  await d.add('One', 'First.');
  await d.redraw();
  await press('Reword One');
  type('Text of One', 'Mine.');
  const p = piece('One');
  api.harnessPieceUpdate(p.id, { body: 'Theirs.' }, p.revision);
  const first = 'The saved text changed after you began to write here. Compare it with what stands below. The first save is refused, so that nothing is lost unseen; a second one puts what stands below in its place.';
  const next = 'The saved text changed after you began to write here. Saving puts what stands below in its place.';
  const warned = () => lines().filter(l => l === first || l === next);
  await d.redraw();
  await press('Close Spring', 'Open Spring', 'Reword One');
  assert.deepEqual([field('Text of One').value, warned()], ['Mine.', [first]]);
  await refused('Save One', e => e.message === COMPARE);
  assert.deepEqual([piece('One').body, field('Text of One').value, warned()], ['Theirs.', 'Mine.', [next]]);
  await press('Save One');
  assert.deepEqual([said.at(-1), piece('One').body], ['Saved.', 'Mine.']);
  // Words that were left are gone: the next form begins from the record.
  await press('Reword One');
  type('Text of One', 'Not this.');
  await press('Leave One as it is', 'Reword One');
  assert.deepEqual([field('Text of One').value, warned()], ['Mine.', []]);
});

test('the Campaign Desk names a model off this computer before a draft is asked for, and says what goes', async t => {
  const d = await desk(t, 'liminal-ui-campaign-off-'), { harness, press, lines } = d;
  harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } }); await pause();
  harness.createAgent({ name: 'Cy', profession: 'Writer', provider: { kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true } });
  await d.add('One');
  await d.redraw();
  const said = () => lines().filter(l => l.startsWith('This agent has'));
  assert.deepEqual([d.options('Agent to draft One').map(o => o.textContent), said()], [['Ada (scripted, not AI)', 'Cy (a model off this computer)'], []]);
  d.pick('Agent to draft One', 'Cy');
  const cy = 'This agent has a model at a service on the internet (openai-compatible big-model). When that model is used, the campaign, this piece, your brand notes and what you ask for are sent there.';
  assert.deepEqual(said(), [cy]);
  await d.redraw();
  assert.deepEqual(said(), [cy], 'said of a pick that was kept, too');
  assert.ok(lines().some(l => l.includes('your three newest active brand notes from headquarters, each shortened if it is long,')));
  await press('Send One for review');
  assert.deepEqual(said(), []);
});

test('at the Campaign Desk a hidden character of a title or a text is a code, counted before the approval', async t => {
  const d = await desk(t, 'liminal-ui-campaign-hidden-'), { api, harness, press, piece, lines } = d, title = 'Tide\u200b', body = 'Pay \u202eoot\u202c 10.';
  const ada = harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  await d.add(title, '');
  await d.redraw();
  const only = () => api.harnessCampaign(d.camp.id).list[0], name = d.page.names.find(n => n.startsWith('Reword ')).slice(7);
  api.harnessPieceAskDraft(only().id, { agentId: ada.id, ask: '' }, only().revision);
  harness.finish(only().proposalTaskId, 'done', { result: body });
  await d.redraw();
  const pres = () => [...d.page.el.querySelectorAll('pre')].map(p => p.textContent), shown = 'Pay \\u{202e}oot\\u{202c} 10.';
  assert.deepEqual(pres(), [shown]);
  assert.ok(lines().includes('2 characters in this text cannot be seen or change its direction. Each is written above as a code that begins with \\u.'));
  await press('Use the proposal for ' + name, 'Send ' + name + ' for review');
  assert.deepEqual([pres(), [...d.page.el.querySelectorAll('strong')].map(s => s.textContent)], [[shown], ['Spring', 'Tide\\u{200b}']]);
  const approve = [...d.page.el.querySelectorAll('button')].find(b => b.textContent === 'Approve ' + name + ' as worded');
  assert.equal(approve.parentNode.previousElementSibling.textContent, '3 characters in this text cannot be seen or change its direction. Each is written above as a code that begins with \\u. Your approval is for the text with them in it.');
  await press('Approve ' + name + ' as worded');
  assert.deepEqual([only().state, only().title, only().body, only().approvalHolds], ['approved', title, body, true]);
});

test('two approved files that were named alike are told apart where one is picked, and called there what the Media Studio calls them', async t => {
  const d = await desk(t, 'liminal-ui-campaign-alike-'), { api, press, piece, lines } = d;
  const a = await d.image('Poster', 'a.png', 'a'), b = await d.image('poster ', 'b.png', 'b');
  await d.image('Cover', 'c.png', 'c');
  await d.add('One');
  await d.redraw();
  const hash = x => x.assets[0].sha256.slice(0, 8), options = d.options('File to attach to One').map(o => o.textContent);
  assert.deepEqual([...options].sort(), ['Cover · Image', 'Poster (' + a.id.slice(0, 6) + ') · Image · version 1, hash ' + hash(a), 'poster (' + b.id.slice(0, 6) + ') · Image · version 1, hash ' + hash(b)]);
  assert.notEqual(hash(a), hash(b));
  d.pick('File to attach to One', hash(b));
  await press('Attach the picked file to One');
  assert.deepEqual(piece('One').attachments.map(x => x.sha256 ?? api.harnessMediaItem(x.productionId).sha), [b.assets[0].sha256]);
  assert.ok(lines().some(l => l.startsWith('File 1: poster (' + b.id.slice(0, 6) + ') · Image · version 1')));
  // What is no longer there to be used is called the same.
  let p = piece('One');
  api.harnessPieceSubmit(p.id, p.revision); p = piece('One');
  await api.harnessPieceApprove(p.id, p.revision);
  fs.rmSync(path.join(d.project.workspace, 'b.png'));
  await d.redraw();
  assert.ok(lines().includes('It cannot be recorded as published with “poster (' + b.id.slice(0, 6) + ')”: that file is not there now. Detach it, or see to it in the Media Studio.'));
});

test('the Campaign Desk plans a campaign, shows an agent’s draft as a proposal, and holds an approval to the exact wording', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-campaigns-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  // The world is not paused here: the hub's own runner carries the scripted task.
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: false };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'The new tide charts are in.' }] } });
  api.harnessProjectCreate({ name: 'Launch' });
  await import('../src/ui/app.mjs?campaigns');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 2500) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const camp = () => api.harnessCampaign(api.harnessCampaigns().campaigns[0].id);
  const piece = () => camp().list[0];

  await until(() => document.querySelector('#district-strip [data-district="mall"]'));
  document.querySelector('#district-strip [data-district="mall"]').click();
  await until(() => btn('Campaign Desk'));
  btn('Campaign Desk').click();
  await until(() => btn('Save new campaign'));
  assert.match(panel.textContent, /Nothing here publishes, mails or buys an advertisement/);
  btn('Save new campaign').click();
  await until(() => /Enter the name/.test(notice()));
  assert.equal(api.harnessCampaigns().campaigns.length, 0);
  field('New campaign name', 'Spring charts'); field('New campaign goal', 'Sell the new tide charts.'); field('New campaign audience', 'Harbour masters');
  field('New campaign first day', '2027-03-01'); field('New campaign last day', '2027-03-31');
  btn('Save new campaign').click();
  await until(() => btn('Close Spring charts') && btn('Save new piece'));
  assert.deepEqual([camp().name, camp().startsOn, camp().endsOn, camp().run], ['Spring charts', Date.UTC(2027, 2, 1), Date.UTC(2027, 2, 31), 'planned']);

  field('New piece title', 'Tide charts are here'); field('New piece channel', 'Harbour board'); field('New piece day', '2027-03-05');
  btn('Save new piece').click();
  await until(() => btn('Send Tide charts are here for review'));
  assert.match(panel.textContent, /Post · Harbour board · for 2027-03-05 · Draft/);
  assert.match(panel.textContent, /No text yet\./);
  // Without text there is nothing to review.
  btn('Send Tide charts are here for review').click();
  await until(() => /Write the text before sending it for review/.test(notice()));
  assert.equal(piece().state, 'draft');

  // An agent's draft arrives as a proposal beside the piece; the piece itself is unchanged until the owner uses it.
  await until(() => btn('Ask for a draft of Tide charts are here'));
  assert.deepEqual([...control('Agent to draft Tide charts are here').querySelectorAll('option')].map(o => o.textContent), ['Ada (scripted, not AI)'], 'the agent to pick is named as what it is');
  field('Request for the draft of Tide charts are here', 'Warm and short.');
  btn('Ask for a draft of Tide charts are here').click();
  await until(() => piece().proposal === 'The new tide charts are in.');
  assert.equal(piece().body, '');
  btn('Close Spring charts').click();
  await until(() => btn('Open Spring charts'));
  btn('Open Spring charts').click();
  await until(() => btn('Use the proposal for Tide charts are here'));
  assert.match(panel.textContent, /Proposal by Ada \(scripted, not AI\)\. It is not the piece until you use it:/);
  btn('Use the proposal for Tide charts are here').click();
  await until(() => piece().body === 'The new tide charts are in.' && /It is still a draft\./.test(notice()));

  await until(() => btn('Send Tide charts are here for review'));
  btn('Send Tide charts are here for review').click();
  await until(() => btn('Approve Tide charts are here as worded'));
  assert.equal(btn('Record Tide charts are here as published by me'), undefined, 'a piece in review cannot be recorded as published');
  btn('Approve Tide charts are here as worded').click();
  await until(() => piece().state === 'approved' && /Approved as it is worded now\. Nothing was published\./.test(notice()));
  await until(() => btn('Reword Tide charts are here') && /Approved · approved as worded/.test(panel.textContent));

  // New wording after the approval: back to draft, and there is no way to record it as published.
  btn('Reword Tide charts are here').click();
  await until(() => btn('Save Tide charts are here'));
  assert.match(panel.textContent, /New wording is a new thing to approve: the piece goes back to draft\./);
  field('Text of Tide charts are here', 'The new tide charts are in. Half price!');
  btn('Save Tide charts are here').click();
  await until(() => piece().state === 'draft' && /It is a draft again: the approval was for the earlier wording\./.test(notice()));
  await until(() => btn('Send Tide charts are here for review'));
  assert.equal(btn('Record Tide charts are here as published by me'), undefined);
  btn('Send Tide charts are here for review').click();
  await until(() => btn('Send Tide charts are here back'));
  field('Reason to send back Tide charts are here', 'No prices.');
  btn('Send Tide charts are here back').click();
  await until(() => piece().state === 'draft' && /Sent back: No prices\./.test(panel.textContent));
  btn('Reword Tide charts are here').click();
  await until(() => btn('Save Tide charts are here'));
  field('Text of Tide charts are here', 'The new tide charts are in.');
  btn('Save Tide charts are here').click();
  await until(() => piece().body === 'The new tide charts are in.' && btn('Send Tide charts are here for review'));
  btn('Send Tide charts are here for review').click();
  await until(() => btn('Approve Tide charts are here as worded'));
  btn('Approve Tide charts are here as worded').click();
  await until(() => btn('Record Tide charts are here as published by me'));
  field('Where Tide charts are here was published', 'http://example.com/x');
  btn('Record Tide charts are here as published by me').click();
  await until(() => /full https link/.test(notice()));
  assert.equal(piece().state, 'approved');
  await until(() => btn('Record Tide charts are here as published by me'));
  field('Where Tide charts are here was published', 'https://example.com/news/tide-charts');
  btn('Record Tide charts are here as published by me').click();
  await until(() => piece().state === 'published' && /Recorded as published by you\. The app published nothing\./.test(notice()));
  await until(() => /Published by you/.test(panel.textContent) && /Where: https:\/\/example\.com\/news\/tide-charts/.test(panel.textContent));
  assert.equal(btn('Reword Tide charts are here'), undefined, 'what went out is kept as it went out');

  choose('State of Spring charts', 'finished');
  btn('Save state of Spring charts').click();
  await until(() => camp().run === 'finished' && /Spring charts is finished\./.test(notice()) && /Finished · project Launch/.test(panel.textContent) && btn('Remove Spring charts'));
  btn('Remove Spring charts').click();
  await until(() => btn('Keep Spring charts'));
  assert.equal(api.harnessCampaigns().campaigns.length, 1);
  btn('Remove Spring charts and its 1 piece for good').click();
  await until(() => api.harnessCampaigns().campaigns.length === 0 && /None yet\. Plan one below\./.test(panel.textContent));
  assert.equal(api.harnessState().approvals.length, 0, 'nothing here asked for a tool approval');
});

test('Campaign Desk creates a website draft from explicitly approved wording without starting work', async t => {
  const { api, harness, draw, said } = stage(t, 'liminal-ui-campaign-website-');
  api.harnessProjectCreate({ name: 'Launch' });
  const project = api.harnessState().projects[0];
  const campaign = api.harnessCampaignCreate({ projectId: project.id, name: 'Launch campaign' });
  let piece = api.harnessPieceAdd(campaign.id, { kind: 'post', title: 'New product', body: 'A local launch only.' });
  let page = await draw();
  await page.press('Open Launch campaign');
  page = await draw();
  assert.equal(page.count('Prepare a website draft for New product'), 0);
  await page.press('Send New product for review');
  page = await draw();
  assert.equal(page.count('Prepare a website draft for New product'), 0);
  await page.press('Approve New product as worded');
  page = await draw();
  assert.equal(page.count('Prepare a website draft for New product'), 1);
  assert.equal(api.harnessSites().sites.length, 0);
  const field = name => page.el.querySelector('[aria-label="' + name + '"]');
  field('Website name for New product').value = 'Launch site';
  field('Website folder for New product').value = 'launch-page';
  await page.press('Create website draft from New product');
  const sites = api.harnessSites().sites;
  assert.equal(sites.length, 1);
  const site = api.harnessSite(sites[0].id);
  assert.equal(site.name, 'Launch site');
  assert.equal(site.folder, 'launch-page');
  assert.equal(site.state, 'draft');
  assert.equal(site.approvalHolds, false);
  assert.match(site.brief, /New product\n\nA local launch only\./);
  assert.deepEqual(fs.readdirSync(path.join(harness.project(project.id).workspace, site.folder)), []);
  assert.equal(harness.tasks({ limit: 10 }).length, 0);
  assert.match(said.at(-1), /Only the brief was copied/);
  piece = api.harnessCampaign(campaign.id).list[0];
  assert.equal(piece.state, 'approved');
  assert.equal(piece.approvalHolds, true);
});
