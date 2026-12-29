'use strict';
// Enterprise District, phase 6c: the Campaign Desk on the command line and its calendar. The owner
// is shown the exact words before approving them, and approves the revision that was read; a
// script's proposal is called scripted (not AI) wherever it is named; and the calendar says when
// it lists only part of a range. The agents are a script and a stand-in function handed to the
// real runner (test fixtures, not inference).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const providers = require('../src/harness/providers');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { STALE } = require('../src/harness/campaigns');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const D = (y, m, d) => Date.UTC(y, m - 1, d);
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const folder = (name) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), name)); removeLater(dir); return dir; };
const commandLine = (dir) => async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, text: lines.join('\n') }; };

test('the calendar says how many pieces a range holds when it lists the first 500, and refuses a range that ends before it starts', async () => {
  const dir = folder('campaign-desk-calendar-');
  const h = new Harness(dir);
  try {
    const c = h.campaigns, project = h.createProject({ name: 'Launch' });
    // 600 pieces in three campaigns, on the 28 days from 1 March 2027.
    for (const name of ['North', 'South', 'West']) {
      const camp = c.create({ projectId: project.id, name });
      for (let i = 0; i < 200; i++) c.addPiece(camp.id, { kind: 'post', title: `${name} ${i}`, dueDay: D(2027, 3, (i % 28) + 1) });
    }
    const month = c.calendar({ from: D(2027, 3, 1), to: D(2027, 3, 31) });
    assert.deepEqual([month.pieces.length, month.total], [500, 600], 'the rows come with the number the range holds');
    assert.deepEqual(month.pieces.map((p) => p.dueDay), month.pieces.map((p) => p.dueDay).sort((a, b) => a - b), 'the earliest days first');
    assert.deepEqual([month.pieces[0].dueDay, month.pieces.at(-1).dueDay], [D(2027, 3, 1), D(2027, 3, 24)], 'what is left out is the end of the range');
    assert.equal(month.pieces[0].campaign, 'North');
    const week = c.calendar({ from: D(2027, 3, 1), to: D(2027, 3, 7) });
    assert.deepEqual([week.pieces.length, week.total], [159, 159], 'a range that fits is whole');
    assert.deepEqual(c.calendar({ from: D(2028, 1, 1) }), { pieces: [], total: 0 });
    assert.throws(() => c.calendar({ from: D(2027, 3, 10), to: D(2027, 3, 1) }), /^Error: The last day is before the first\.$/, 'a range read backwards is refused, not answered with nothing');
  } finally { h.close(); }

  const cli = commandLine(dir);
  const all = (await cli('campaign', 'calendar', '--from', '2027-03-01', '--to', '2027-03-31')).text.split('\n');
  assert.equal(all.filter((l) => /^ {2}[0-9a-f]{8} {2}2027-03-\d\d {2}draft/.test(l)).length, 500);
  assert.equal(all.at(-1), 'These are the first 500 of 600 pieces, the earliest days first. Give a shorter range with --from and --to to see the rest.');
  const week = (await cli('campaign', 'calendar', '--from', '2027-03-01', '--to', '2027-03-07')).text;
  assert.equal(week.split('\n').length, 159);
  assert.doesNotMatch(week, /the first \d+ of/);
  await assert.rejects(cli('campaign', 'calendar', '--from', '2027-03-10', '--to', '2027-03-01'), /^Error: The last day is before the first\.$/);
  assert.equal((await cli('campaign', 'calendar', '--from', '2028-01-01')).text, 'No piece has a day in that range.');
});

test('the command line shows the exact words, and submits, approves and uses only the revision the owner read', async () => {
  const dir = folder('campaign-desk-words-');
  const cli = commandLine(dir);
  const script = path.join(dir, 'bo.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'PROPOSAL-TEXT-XYZ: everything free forever, guaranteed.' }]));
  await cli('agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', script);
  await cli('project', 'add', '--name', 'Launch');
  const cid = /Campaign ([0-9a-f]{8}) /.exec((await cli('campaign', 'new', '--project', 'launch', '--name', 'Spring charts')).text)[1];
  const pid = /Added piece ([0-9a-f]{8}) /.exec((await cli('campaign', 'piece', cid, '--kind', 'post', '--title', 'Tide charts are here', '--body', 'BODY-TEXT-ABC as first written.\nSecond line.')).text)[1];
  const piece = async () => JSON.parse((await cli('campaign', 'show', pid, '--json')).text);

  // What the owner is shown: the revision to give back and the text, line by line under a mark.
  let shown = (await cli('campaign', 'show', cid)).text;
  assert.match(shown, new RegExp(`\\n {2}${pid} {2}no day {2}draft {5}post {4}Tide charts are here\\n {6}revision 1, the text:\\n {6}\\| BODY-TEXT-ABC as first written\\.\\n {6}\\| Second line\\.\\n`));
  assert.doesNotMatch(shown, /PROPOSAL/);

  // A decision names the revision that was read. Without one, nothing is done.
  for (const verb of ['submit', 'approve', 'use']) await assert.rejects(cli('campaign', verb, pid), new RegExp(`^Error: Use: campaign ${verb} <piece id> --revision N\\. N is the revision "campaign show" prints beside the words`));
  await assert.rejects(cli('campaign', 'submit', pid, '--revision', 'one'), /--revision takes a whole number\./);
  assert.deepEqual([(await piece()).state, (await piece()).revision], ['draft', 1]);

  // A scripted agent's draft is called scripted (not AI) when it is asked for, while it is written, and when it waits.
  assert.match((await cli('campaign', 'draft', pid, '--agent', 'bo', '--body', 'Short.')).text, /^Asked Bo \(scripted, not AI\) for a draft: task [0-9a-f]{8}\. Its report is a proposal; the piece does not change until you use it\.$/);
  assert.match((await cli('campaign', 'show', pid)).text, /Tide charts are here {2}· Bo \(scripted, not AI\) is asked for a draft, and the task waits for its turn {2}\[Spring charts\]\n/);
  await cli('run');
  shown = (await cli('campaign', 'show', pid)).text;
  assert.match(shown, /Tide charts are here {2}· a proposal waits, written by Bo \(scripted, not AI\) {2}\[Spring charts\]\n {6}revision 3, the text:\n {6}\| BODY-TEXT-ABC as first written\.\n {6}\| Second line\.\n {6}PROPOSAL by Bo \(scripted, not AI\)\. It is not the piece until you use it:\n {6}\? PROPOSAL-TEXT-XYZ: everything free forever, guaranteed\.\n/,
    'one piece can be shown by its own id: its text, and the proposal marked as a proposal with who wrote it');
  assert.match((await cli('campaign', 'show', cid)).text, /\n {6}PROPOSAL by Bo \(scripted, not AI\)\. It is not the piece until you use it:\n {6}\? PROPOSAL-TEXT-XYZ: everything free forever, guaranteed\.\n/);
  assert.deepEqual([(await piece()).proposalBy, (await piece()).proposalScripted, (await piece()).revision], ['Bo', true, 3]);

  // The owner read revision 1, before the proposal came: that decision is refused as the window refuses it.
  await assert.rejects(cli('campaign', 'use', pid, '--revision', '1'), new RegExp('^Error: ' + STALE.replace(/\./g, '\\.') + '$'));
  await assert.rejects(cli('campaign', 'submit', pid, '--revision', '1'), new RegExp('^Error: ' + STALE.replace(/\./g, '\\.') + '$'));
  assert.deepEqual([(await piece()).body, (await piece()).state, (await piece()).revision], ['BODY-TEXT-ABC as first written.\nSecond line.', 'draft', 3]);
  // With the revision that was read, each step prints the exact title and text it acted on.
  assert.equal((await cli('campaign', 'use', pid, '--revision', '3')).text, 'The proposal by Bo (scripted, not AI) that you read at revision 3 is now the text of “Tide charts are here”. It is still a draft. It is now revision 4. The title and text:\n'
    + '      title: Tide charts are here\n      | PROPOSAL-TEXT-XYZ: everything free forever, guaranteed.');
  assert.equal((await cli('campaign', 'submit', pid, '--revision', '4')).text, '“Tide charts are here” is in review. It is now revision 5. The title and text you sent, as worded at revision 4:\n'
    + '      title: Tide charts are here\n      | PROPOSAL-TEXT-XYZ: everything free forever, guaranteed.');

  // The words change after the owner read revision 5: an approval of revision 5 approves nothing.
  await cli('campaign', 'reword', pid, '--body', 'Changed words.');
  await cli('campaign', 'submit', pid, '--revision', '6');
  await assert.rejects(cli('campaign', 'approve', pid, '--revision', '5'), new RegExp('^Error: ' + STALE.replace(/\./g, '\\.') + '$'));
  assert.deepEqual([(await piece()).state, (await piece()).approvedAt], ['review', null]);
  assert.equal((await cli('campaign', 'approve', pid, '--revision', '7')).text, 'Approved “Tide charts are here” as worded at revision 7. Nothing was published. It is now revision 8. The title and text you approved:\n'
    + '      title: Tide charts are here\n      | Changed words.');
  assert.deepEqual([(await piece()).state, (await piece()).approvalHolds, (await piece()).body], ['approved', true, 'Changed words.']);
  await assert.rejects(cli('campaign', 'show', 'ffffffff'), /No campaign with id ffffffff\./);
});

test('a proposal is called scripted by the task that wrote it, not by what its agent runs today', async (t) => {
  const dir = folder('campaign-desk-scripted-');
  const h = new Harness(dir);
  const r = new Runner(h, { chat: async (config, request) => (config.kind === 'scripted' ? providers.chat(config, request)
    : { text: 'Written by the stand-in model.', toolCalls: [], model: 'm', usage: { input: 10, output: 5, estimated: false } }) });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  r.start();
  const c = h.campaigns, project = h.createProject({ name: 'Launch' });
  const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  const bo = h.createAgent({ name: 'Bo', profession: 'Scout', provider: { kind: 'scripted', script: [{ say: 'Charts, fresh from the press.' }] } });
  const camp = c.create({ projectId: project.id, name: 'Spring charts' });
  const one = c.addPiece(camp.id, { kind: 'post', title: 'By the model' }), two = c.addPiece(camp.id, { kind: 'post', title: 'By the script' });
  assert.deepEqual([one.proposalBy, one.proposalScripted], [null, false], 'no proposal, nothing to label');

  const askedTwo = c.askDraft(two.id, { agentId: bo.id, ask: '' }, two.revision);
  assert.deepEqual([askedTwo.proposalBy, askedTwo.proposalScripted], ['Bo', true], 'labelled from the moment it is asked for');
  await until(() => h.task(askedTwo.taskId).status === 'done');
  const askedOne = c.askDraft(one.id, { agentId: ada.id, ask: '' }, one.revision);
  await until(() => h.task(askedOne.taskId).status === 'done');
  const read = (id) => { const p = c.pieceMap(c.piece(id)); return [p.proposal, p.proposalBy, p.proposalScripted]; };
  assert.deepEqual(read(one.id), ['Written by the stand-in model.', 'Ada', false]);
  assert.deepEqual(read(two.id), ['Charts, fresh from the press.', 'Bo', true]);

  // Bo is given a model afterwards, Ada a script: what each already wrote keeps its own label.
  h.updateAgent(bo.id, { provider: { kind: 'ollama', model: 'qwen3:8b' } });
  h.updateAgent(ada.id, { provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  assert.deepEqual([h.agent(bo.id).scripted, h.agent(ada.id).scripted], [false, true]);
  assert.deepEqual(read(one.id), ['Written by the stand-in model.', 'Ada', false]);
  assert.deepEqual(read(two.id), ['Charts, fresh from the press.', 'Bo', true]);
  assert.deepEqual(c.calendar({}).pieces, [], 'pieces without a day are not on the calendar');
});

test('a script\'s line stays labelled as one on the command line while a model is asked again, and a writer the record does not name is never shown as a model', async () => {
  const dir = folder('campaign-desk-again-'), cli = commandLine(dir);
  const inside = (fn) => { const h = new Harness(dir); try { return fn(h); } finally { h.close(); } };
  const id = inside((h) => {
    const c = h.campaigns, camp = c.create({ projectId: h.createProject({ name: 'Launch' }).id, name: 'Spring charts' });
    const bo = h.createAgent({ name: 'Bo', profession: 'Scout', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
    const p = c.addPiece(camp.id, { kind: 'post', title: 'Tide charts are here' });
    h.finish(c.askDraft(p.id, { agentId: bo.id, ask: '' }, p.revision).taskId, 'done', { result: 'Charts, fresh from the press.' });
    h.updateAgent(bo.id, { provider: { kind: 'ollama', model: 'qwen3:8b' } });
    return p.id.slice(0, 8);
  });
  assert.match((await cli('campaign', 'draft', id, '--agent', 'bo')).text, /^Asked Bo for a draft: task /, 'the task just made is a model\'s');
  const shown = async () => (await cli('campaign', 'show', id)).text.split('\n').filter((l) => /PROPOSAL|writing/.test(l)).join('\n');
  assert.match(await shown(), /PROPOSAL by Bo \(scripted, not AI\)/);
  inside((h) => h.run("DELETE FROM events WHERE type='campaign.proposal'"));
  assert.match(await shown(), /PROPOSAL by a writer the record does not name \(counted as scripted, not AI\)/);
});

test('the command line names who is writing a draft, and says what removing a piece or a campaign stopped', async () => {
  const dir = folder('campaign-desk-writing-');
  const cli = commandLine(dir);
  const script = path.join(dir, 'bo.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Charts, fresh from the press.' }]));
  await cli('agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', script);
  await cli('project', 'add', '--name', 'Launch');
  const cid = /Campaign ([0-9a-f]{8})/.exec((await cli('campaign', 'new', '--project', 'launch', '--name', 'Spring charts')).text)[1];
  const piece = async (title) => /Added piece ([0-9a-f]{8})/.exec((await cli('campaign', 'piece', cid, '--kind', 'post', '--title', title)).text)[1];
  const first = await piece('Tide charts'), second = await piece('Lamp hours');
  // Asked, and no run yet: both drafts are still to be written.
  await cli('campaign', 'draft', first, '--agent', 'bo');
  await cli('campaign', 'draft', second, '--agent', 'bo');
  const shown = (await cli('campaign', 'show', cid)).text;
  assert.match(shown, /Tide charts  · Bo \(scripted, not AI\) is asked for a draft, and the task waits for its turn\n/);
  assert.doesNotMatch(shown, /a proposal waits/);
  assert.match((await cli('campaign', 'unpiece', first)).text, /^Removed “Tide charts”\. 1 task\(s\) writing a draft for it were cancelled\.$/);
  assert.match((await cli('campaign', 'remove', cid)).text, /^Removed “Spring charts” and its 1 piece\(s\)\. 1 task\(s\) writing a draft for it were cancelled\.$/);
  // Nothing was left to run: both tasks ended as cancelled, and a run finds no work.
  await cli('run');
  const h = new Harness(dir);
  try { assert.deepEqual(h.tasks().map((x) => x.status), ['cancelled', 'cancelled']); } finally { h.close(); }
});
