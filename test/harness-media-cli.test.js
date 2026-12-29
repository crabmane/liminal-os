'use strict';
// Enterprise District, phase 6d: the Media Studio on the command line. The owner is shown the exact
// text, or the file's name, size and hash, and approves by that hash; a proposal is taken by the
// revision that was read; a script's draft is called scripted (not AI) wherever it is named; and a
// file's size and time are never called a proof. The agent is a script (a test fixture, not
// inference). The files are small real headers: nothing here needs a media program.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Harness } = require('../src/harness');
const { STALE, NOT_SEEN, LIMITS } = require('../src/harness/media');
const { LIMITS: FILES } = require('../src/harness/media-files');
const { main } = require('../src/harness/cli');
const { tempDir } = require('./tempdir');

const sha = (b) => createHash('sha256').update(b).digest('hex');
const PNG = (letter) => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex'), Buffer.from(letter)]);
const exactly = (message) => (e) => { assert.equal(e.message, message); return true; };

// A world with a project, and the command line on it. put() writes into the project's folder, with
// a time in the past that differs by `age`, so a later write always has another one.
async function world() {
  const dir = tempDir('harness-media-cli-');
  const cli = async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (l) => lines.push(String(l))); return { code, text: lines.join('\n') }; };
  await cli('project', 'add', '--name', 'Launch');
  const folder = (() => { const h = new Harness(dir); try { return h.projects()[0].workspace; } finally { h.close(); } })();
  const put = (rel, body, age = 0) => { const to = path.join(folder, ...rel.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); fs.utimesSync(to, 1700000000 + age, 1700000000 + age); };
  const make = async (kind, name, ...more) => /^Production ([0-9a-f]{8}) /.exec((await cli('media', 'new', '--project', 'launch', '--kind', kind, '--name', name, ...more)).text)[1];
  const item = async (id) => JSON.parse((await cli('media', 'show', id, '--json')).text);
  // A project file registered and approved, and its short id.
  const approvedFile = async (name, rel, body) => {
    put(rel, body);
    const id = await make('image', name);
    await cli('media', 'register', id, '--path', rel);
    for (const verb of ['submit', 'approve']) await cli('media', verb, id, '--sha', sha(body));
    return { id, file: (await item(id)).assets[0].id.slice(0, 8) };
  };
  const piece = async (title) => {
    const camp = /Campaign ([0-9a-f]{8}) /.exec((await cli('campaign', 'new', '--project', 'launch', '--name', 'Spring charts')).text)[1];
    return /Added piece ([0-9a-f]{8}) /.exec((await cli('campaign', 'piece', camp, '--kind', 'post', '--title', title, '--body', 'The charts are in.')).text)[1];
  };
  const revision = async (id) => JSON.parse((await cli('campaign', 'show', id, '--json')).text).revision;
  return { dir, folder, cli, put, make, item, approvedFile, piece, revision };
}

test('the exact text is shown under marks with its hash, and it is approved by that hash and no other', async () => {
  const { dir, cli, make, item } = await world();
  assert.equal((await cli('media')).text, 'No productions.');
  const id = await make('script', 'Harbour film', '--body', 'One minute.\nCalm.');
  assert.match((await cli('media', 'show', id)).text, new RegExp(`^${id} {2}draft {5}script {7}Harbour film {2}\\[Launch\\]\\n {2}revision 1\\n {6}brief \\| One minute\\.\\n {6}brief \\| Calm\\.\\n {2}no text yet\\.\\n`));
  await assert.rejects(cli('media', 'text', id), exactly('Use: media text <id> --body TEXT | --file F'));
  const words = 'Open on the lighthouse.\nCut to the quay.', hash = sha(words);
  await assert.rejects(cli('media', 'text', id, '--body', words, '--file', 'x'), exactly('Use: media text <id> --body TEXT | --file F'));
  assert.equal((await cli('media', 'text', id, '--body', words)).text, `Saved the text of “Harbour film”. It is a draft. Hash of this text: ${hash}`);
  const shown = (await cli('media', 'show', id)).text;
  assert.ok(shown.includes(`\n  the text:\n      | Open on the lighthouse.\n      | Cut to the quay.\n  hash of this text: ${hash}\nNothing is made or published from here.`), shown);

  // A decision names the hash of what was read. Without it, or with another, nothing is done.
  for (const verb of ['submit', 'approve']) await assert.rejects(cli('media', verb, id), exactly(`Use: media ${verb} <id> --sha HASH. HASH is what "media show" prints for the text or the newest file, so that you ${verb} what you looked at and nothing else.`));
  await assert.rejects(cli('media', 'submit', id, '--sha', sha('other words')), exactly(NOT_SEEN));
  assert.equal((await item(id)).state, 'draft');
  assert.equal((await cli('media', 'submit', id, '--sha', hash)).text, `“Harbour film” is in review, for the text with hash ${hash}.`);
  await assert.rejects(cli('media', 'approve', id, '--sha', hash.slice(0, 8)), exactly(NOT_SEEN));
  assert.match((await cli('media')).text, new RegExp(`^${id} {2}in review script {7}Harbour film`));
  assert.equal((await cli('media', 'approve', id, '--sha', hash)).text, `Approved “Harbour film” for exactly the text with hash ${hash}. Nothing was published.`);
  assert.match((await cli('media', 'show', id)).text, /\n {2}approved \d{4}-\d\d-\d\d \d\d:\d\d UTC, for this text\.\n/);
  assert.match((await cli('media')).text, new RegExp(`^${id} {2}approved {2}script`));

  // A text from a file: a new text ends the approval, and only UTF-8 text of a fair size is read.
  const from = path.join(dir, 'words.txt'), bad = path.join(dir, 'bad.txt'), long = path.join(dir, 'long.txt');
  fs.writeFileSync(from, '\ufeffRewritten.\r\n'); fs.writeFileSync(bad, Buffer.from([0x68, 0xff, 0xfe])); fs.writeFileSync(long, Buffer.alloc(400 * 1024 + 1, 'x'));
  await assert.rejects(cli('media', 'text', id, '--file', bad), exactly('That file is not UTF-8 text.'));
  await assert.rejects(cli('media', 'text', id, '--file', long), exactly('Choose a text file of at most 400 KB.'));
  await assert.rejects(cli('media', 'text', id, '--file', dir), exactly('Choose a text file of at most 400 KB.'));
  assert.equal((await item(id)).state, 'approved', 'a refused file changes nothing');
  assert.equal((await cli('media', 'text', id, '--file', from)).text, `Saved the text of “Harbour film”. It is a draft: a new text is a new thing to approve. Hash of this text: ${sha('Rewritten.')}`);
  assert.equal((await cli('media', 'text', id, '--file', from)).text, 'Nothing changed.');

  assert.equal((await cli('media', 'edit', id, '--name', 'Harbour')).text, 'Saved “Harbour”.');
  assert.equal((await cli('media', 'edit', id)).text, 'Nothing changed.');
  await cli('media', 'submit', id, '--sha', sha('Rewritten.'));
  assert.equal((await cli('media', 'back', id, '--note', 'Shorter, please.')).text, '“Harbour” is a draft again. Its approval, if it had one, has ended.');
  assert.match((await cli('media', 'show', id)).text, /\n {2}sent back: Shorter, please\.\n/);
  await assert.rejects(cli('media', 'register', id, '--path', 'a.png'), /This production is a text and takes no file/);
  await assert.rejects(cli('media', 'show', 'ffffffff'), exactly('No production with id ffffffff.'));
  await assert.rejects(cli('media', 'show', '%'), exactly('No production with id %.'));
  await assert.rejects(cli('media', 'publish', id), /^Error: Use: media list\|show\|new/);
  assert.equal((await cli('media', 'remove', id)).text, 'Removed “Harbour” and its text.');
  assert.equal((await cli('media')).text, 'No productions.');
});

test('a proposal is labelled with who wrote it, and is used only at the revision that was read', async () => {
  const { dir, cli, make, item } = await world();
  const script = path.join(dir, 'bo.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Slide one: the tide.\nSlide two: the lamp.' }]));
  await cli('agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', script);
  const id = await make('carousel', 'Tide slides', '--body', 'b'.repeat(4000));
  await assert.rejects(cli('media', 'draft', id), exactly('Use: media draft <id> --agent N [--body REQUEST]'));
  await cli('media', 'text', id, '--body', 't'.repeat(3000));
  const asked = (await cli('media', 'draft', id, '--agent', 'bo', '--body', 'Short.')).text;
  assert.match(asked, /^Asked Bo \(scripted, not AI\) for a draft: task [0-9a-f]{8}\. Its report is a proposal; the text does not change until you use it\.\nA task's goal holds only so much: the agent was handed .*of 3000 characters of the text so far/);
  assert.match((await cli('media')).text, / · Bo \(scripted, not AI\) is asked for a draft, and the task waits for its turn$/);
  await cli('run');
  assert.match((await cli('media')).text, / · a proposal waits, written by Bo \(scripted, not AI\)$/);
  const x = await item(id), shown = (await cli('media', 'show', id)).text;
  assert.ok(shown.includes('\n  PROPOSAL by Bo (scripted, not AI). It is not the text until you use it:\n      ? Slide one: the tide.\n      ? Slide two: the lamp.\n'), shown);
  assert.ok(shown.includes(`\n  revision ${x.revision}\n`));

  await assert.rejects(cli('media', 'use', id), /^Error: Use: media use <id> --revision N\. N is the revision "media show" prints beside the proposal/);
  await assert.rejects(cli('media', 'use', id, '--revision', String(x.revision - 1)), exactly(STALE));
  assert.equal((await item(id)).body, 't'.repeat(3000));
  const words = 'Slide one: the tide.\nSlide two: the lamp.';
  assert.equal((await cli('media', 'use', id, '--revision', String(x.revision))).text, `The proposal by Bo (scripted, not AI) that you read at revision ${x.revision} is now the text of “Tide slides”. It is still a draft. It is now revision ${x.revision + 1}. The text:\n      | Slide one: the tide.\n      | Slide two: the lamp.\n  hash of this text: ${sha(words)}`);

  await cli('media', 'draft', id, '--agent', 'bo');
  await cli('run');
  assert.equal((await cli('media', 'drop', id)).text, 'Proposal dropped.');
  assert.equal((await item(id)).proposal, '');
  await cli('media', 'draft', id, '--agent', 'bo');
  assert.equal((await cli('media', 'remove', id)).text, 'Removed “Tide slides” and its text. 1 task(s) writing a draft for it were cancelled.');
});

test('a script\'s line stays labelled as one while a model is asked again, and a writer the record does not name is never shown as a model', async () => {
  const { dir, cli, make } = await world(), script = path.join(dir, 'bo.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Slide one: the tide.' }]));
  await cli('agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', script);
  const id = await make('carousel', 'Tide slides');
  await cli('media', 'draft', id, '--agent', 'bo');
  await cli('run');
  const inside = (fn) => { const h = new Harness(dir); try { return fn(h); } finally { h.close(); } };
  inside((h) => h.updateAgent(h.agents()[0].id, { provider: { kind: 'ollama', model: 'qwen3:8b' } }));
  assert.match((await cli('media', 'draft', id, '--agent', 'bo')).text, /^Asked Bo for a draft: task /, 'the task just made is a model\'s');
  assert.match((await cli('media')).text, / · a proposal waits, written by Bo \(scripted, not AI\)  · Bo is asked for a draft, and the task waits for its turn$/);
  assert.match((await cli('media', 'show', id)).text, /\n  PROPOSAL by Bo \(scripted, not AI\)\. It is not the text until you use it:\n/);
  inside((h) => h.run("DELETE FROM events WHERE type='media.proposal'"));
  assert.match((await cli('media')).text, / · a proposal waits, written by a writer the record does not name \(counted as scripted, not AI\)  · Bo is asked for a draft, and the task waits for its turn$/);
  assert.match((await cli('media', 'show', id)).text, /\n  PROPOSAL by a writer the record does not name \(counted as scripted, not AI\)\. /);
});

test('a file is registered by its place in the project, and what is said of it afterwards is only what was looked at', async () => {
  const { folder, cli, put, make, item } = await world();
  put('media/poster.png', PNG('a')); put('notes.txt', 'Notes.');
  const id = await make('image', 'Poster');
  assert.match((await cli('media', 'show', id)).text, /\n {2}no file registered yet\. "media files <id>" lists the ones in the project that fit\.\n/);
  assert.equal((await cli('media', 'files', id)).text, '  media/poster.png  png, 34 bytes');
  assert.equal(JSON.parse((await cli('media', 'files', id, '--json')).text).files[0].rel, 'media/poster.png');
  await assert.rejects(cli('media', 'register', id), /^Error: Use: media register <id> --path REL\./);
  await assert.rejects(cli('media', 'register', id, '--path', '../../harness.db'), /Error/);
  await assert.rejects(cli('media', 'register', id, '--path', 'notes.txt'), /Error/);
  assert.deepEqual((await item(id)).assets, []);
  const first = (await cli('media', 'register', id, '--path', 'media/poster.png')).text;
  const file = /\(([0-9a-f]{8})\)/.exec(first)[1];
  assert.equal(first, `Registered media/poster.png as version 1 (${file}): png, 34 bytes, hash ${sha(PNG('a'))}.`);
  assert.equal((await cli('media', 'register', id, '--path', 'media/poster.png')).text, `These contents are version 1 already (${file}). Nothing changed.`);
  fs.renameSync(path.join(folder, 'media', 'poster.png'), path.join(folder, 'media', 'final.png'));
  assert.equal((await cli('media', 'register', id, '--path', 'media/final.png')).text, `These contents are version 1 already (${file}). The record now says they are at media/final.png.`);

  let shown = (await cli('media', 'show', id)).text;
  assert.match(shown, /same size and time as when it was last read \(no proof: "media verify" reads it again\); hash [0-9a-f]{64}\n/);
  assert.match(shown, /\n {2}Open the file itself before you approve it: only its name, size and hash are printed here\.\n/);
  assert.equal((await cli('media', 'submit', id, '--sha', sha(PNG('a')))).text, `“Poster” is in review, for the file with hash ${sha(PNG('a'))}.`);
  await cli('media', 'approve', id, '--sha', sha(PNG('a')));
  assert.match((await cli('media')).text, new RegExp(`^${id} {2}approved\\? image {8}Poster {2}\\[Launch\\] {2}1 version\\(s\\)\\napproved\\?: a file was approved\\.`));
  assert.equal((await cli('media', 'verify', file)).text, `Read media/final.png again: it is the file that was registered as version 1, hash ${sha(PNG('a'))}.`);

  // Other contents at the same place, then none.
  put('media/final.png', PNG('b'), 60);
  shown = (await cli('media', 'show', id)).text;
  assert.match(shown, new RegExp(`^${id} {2}approved\\? `));
  assert.match(shown, /not known to be the registered file: "media verify" reads it; hash /);
  assert.match(shown, new RegExp(`for the file with hash ${sha(PNG('a'))}\\. What is at its place now is not known to be that file\\.\\n`));
  assert.equal((await cli('media', 'verify', file)).text, `Read media/final.png again: it is NOT the file that was registered as version 1. Registered hash: ${sha(PNG('a'))}. Hash now: ${sha(PNG('b'))}. Register it to make it a new version.`);
  assert.equal(JSON.parse((await cli('media', 'verify', file, '--json')).text).state, 'changed');
  assert.match((await cli('media', 'register', id, '--path', 'media/final.png')).text, /^Registered media\/final\.png as version 2 \([0-9a-f]{8}\): .*\. “Poster” is a draft again: a new file is a new thing to approve\.$/);
  await assert.rejects(cli('media', 'submit', id, '--sha', sha(PNG('a'))), exactly(NOT_SEEN));
  fs.unlinkSync(path.join(folder, 'media', 'final.png'));
  assert.match((await cli('media', 'show', id)).text, /NOT THERE now; hash /);
  assert.equal((await cli('media', 'verify', file)).text, `There is no file at media/final.png now. Version 1 was registered with hash ${sha(PNG('a'))}.`);
  put('media/kept.png', PNG('b'));
  assert.equal((await cli('media', 'remove', id)).text, 'Removed “Poster”. Its files were left where they are.');
  assert.ok(fs.existsSync(path.join(folder, 'media', 'kept.png')));
});

test('an approved file goes with a campaign piece, and the piece is recorded as published only while that file is what was approved', async () => {
  const { cli, put, approvedFile, piece, revision } = await world();
  const { id, file } = await approvedFile('Poster', 'media/poster.png', PNG('a')), p = await piece('Tide charts');
  const through = async () => { for (const verb of ['submit', 'approve']) await cli('campaign', verb, p, '--revision', String(await revision(p))); };
  await assert.rejects(cli('media', 'attach', file), exactly('Use: media attach <file id> --piece <piece id>. "media show" prints the file ids, "campaign show" the piece ids.'));
  await assert.rejects(cli('media', 'attach', id, '--piece', p), exactly(`No registered file with id ${id}.`));
  await through();
  assert.equal((await cli('media', 'attach', file, '--piece', p)).text, 'Attached media/poster.png, version 1, to “Tide charts”, and “Tide charts” is a draft again: approve the piece with what goes with it.');
  assert.match((await cli('campaign', 'show', p)).text, new RegExp(`\\n {6}attached: media/poster\\.png, version 1 of “Poster” \\(${file}\\), approved, same size and time as when it was last read`));
  assert.match((await cli('media')).text, /1 version\(s\) {2}attached to 1 piece\(s\)\n/);
  assert.equal((await cli('media', 'detach', file, '--piece', p)).text, 'Took off media/poster.png, version 1, from “Tide charts”.');
  await cli('media', 'attach', file, '--piece', p);
  await through();

  // One changed byte, with the old time put back: the record is refused and nothing is written.
  put('media/poster.png', PNG('b'));
  await assert.rejects(cli('campaign', 'published', p, '--url', 'https://example.com/tide'), exactly('The file media/poster.png is no longer what was registered as version 1. Register it again to make it a new version.'));
  assert.equal(JSON.parse((await cli('campaign', 'show', p, '--json')).text).state, 'approved');
  put('media/poster.png', PNG('a'));
  // An approval of the file that has ended is said beside the piece, and stops the record too.
  await cli('media', 'back', id);
  assert.match((await cli('campaign', 'show', p)).text, /attached: .*, NOT APPROVED as it is, /);
  await assert.rejects(cli('campaign', 'published', p), exactly('Version 1 of the attached “Poster” is no longer approved. Detach it, or have it approved again.'));
  for (const verb of ['submit', 'approve']) await cli('media', verb, id, '--sha', sha(PNG('a')));
  assert.equal((await cli('campaign', 'published', p, '--url', 'https://example.com/tide')).text, 'Recorded “Tide charts” as published by you at https://example.com/tide. Its 1 attached file(s) were read again and are what you approved. The app published nothing.');
  await assert.rejects(cli('media', 'detach', file, '--piece', p), /published/);
  await assert.rejects(cli('media', 'remove', id), exactly('A file of this production is part of 1 piece recorded as published, and stays there as it went out. The production can be removed only after that piece is removed at the Campaign Desk.'));

  // A piece without a file is recorded as before.
  const plain = await piece('No file');
  for (const verb of ['submit', 'approve']) await cli('campaign', verb, plain, '--revision', String(await revision(plain)));
  assert.equal((await cli('campaign', 'published', plain)).text, 'Recorded “No file” as published by you. The app published nothing.');
  // The log says what happened, and names nothing.
  const log = (await cli('events')).text;
  for (const line of [`production ${id} approved`, `file ${file} of production ${id} registered`, `file ${file} of production ${id} attached`, `file ${file} of production ${id} detached`]) assert.ok(log.includes(line), line);
  assert.doesNotMatch(log.split('\n').filter((l) => /production|file /.test(l)).join('\n'), /Poster|poster\.png/);
});

test('a file that was registered before is said to be the newest version again, and it can be approved', async () => {
  const { cli, put, make, item } = await world(), rel = 'media/poster.png', a = sha(PNG('a'));
  put(rel, PNG('a'));
  const id = await make('image', 'Poster');
  await cli('media', 'register', id, '--path', rel);
  put(rel, PNG('b'), 1);
  await cli('media', 'register', id, '--path', rel);
  put(rel, PNG('a'), 2);
  const file = (await item(id)).assets[1].id.slice(0, 8), said = (n, where) => `These contents were registered before. They are the newest version again, as version ${n} (${file}), and the record says they are at ${where}: hash ${a}.`;
  assert.equal((await cli('media', 'register', id, '--path', rel)).text, said(3, rel), 'a draft stays a draft, and nothing more is said');
  put(rel, PNG('b'), 3);
  await cli('media', 'register', id, '--path', rel);
  for (const verb of ['submit', 'approve']) await cli('media', verb, id, '--sha', sha(PNG('b')));
  put('media/first.png', PNG('a'));
  assert.equal((await cli('media', 'register', id, '--path', 'media/first.png')).text, said(5, 'media/first.png') + ' “Poster” is a draft again: another file is the one to approve now.');
  for (const verb of ['submit', 'approve']) await cli('media', verb, id, '--sha', a);
  assert.deepEqual([(await item(id)).state, (await item(id)).approvalHolds], ['approved', true]);
});

test('the list says how many pieces carry a file of a production, and how many of those went out', async () => {
  const { cli, put, item, approvedFile, piece, revision } = await world(), { id, file } = await approvedFile('Poster', 'media/poster.png', PNG('a'));
  const [p, out] = [await piece('Tide charts'), await piece('Gone out')], line = async () => (await cli('media')).text.split('\n')[0];
  assert.doesNotMatch(await line(), /attached/);
  for (const x of [p, out]) await cli('media', 'attach', file, '--piece', x);
  assert.match(await line(), /  1 version\(s\)  attached to 2 piece\(s\)$/);
  for (const verb of ['submit', 'approve']) await cli('campaign', verb, out, '--revision', String(await revision(out)));
  await cli('campaign', 'published', out);
  put('media/second.png', PNG('b'));
  await cli('media', 'register', id, '--path', 'media/second.png');
  for (const verb of ['submit', 'approve']) await cli('media', verb, id, '--sha', sha(PNG('b')));
  await cli('media', 'attach', (await item(id)).assets[0].id.slice(0, 8), '--piece', p);
  assert.match(await line(), /  2 version\(s\)  attached to 2 piece\(s\), 1 of them recorded as published$/, 'a piece with two versions is one piece');
  assert.deepEqual([(await item(id)).attached, (await item(id)).published], [2, 1]);
});

test('what the terminal would obey is printed as a code, and the JSON forms are printed as they are', async () => {
  const { cli, put, make, approvedFile, piece } = await world();
  const id = await make('script', 'Harbour'), turned = 'Read me \u202etxt.exe\u202c now.';
  await cli('media', 'text', id, '--body', turned);
  const text = (await cli('media', 'show', id)).text;
  assert.ok(text.includes('      | Read me \\u{202e}txt.exe\\u{202c} now.\n'), text);
  assert.doesNotMatch(text, /[\u202a-\u202e]/);
  assert.equal(JSON.parse((await cli('media', 'show', id, '--json')).text).body, turned);
  assert.ok((await cli('media', 'show', id, '--json')).text.includes('\u202e'));
  // A name of a file is the project's, not the owner's.
  const image = await make('image', 'Poster');
  put('media/\u202egnp.png', PNG('a'));
  const files = (await cli('media', 'files', image)).text;
  assert.equal(files, '  media/\\u{202e}gnp.png  png, 34 bytes');
  assert.ok((await cli('media', 'register', image, '--path', 'media/\u202egnp.png')).text.startsWith('Registered media/\\u{202e}gnp.png as version 1 '));
  const { file } = await approvedFile('Other', 'media/\u202egnp.2.png', PNG('b')), p = await piece('Tide charts');
  await cli('media', 'attach', file, '--piece', p);
  assert.match((await cli('campaign', 'show', p)).text, /\n {6}attached: media\/\\u\{202e\}gnp\.2\.png, version 1 of /);
});

test('what this computer can do is only what was looked for, and the help names every command', async () => {
  const { cli } = await world();
  const lines = (await cli('media', 'tools')).text.split('\n'), json = JSON.parse((await cli('media', 'tools', '--json')).text);
  assert.equal(lines[0], 'Programs looked for by name on this computer. None was started, and nothing here uses them:');
  json.programs.forEach((p, i) => assert.equal(lines[1 + i], `  ${p.name.padEnd(8)} ${p.found ? 'found' : 'not found'}`));
  assert.equal(lines.filter((l) => /^ {2}(image|video|voice) +not configured\. It needs: A program or a service that makes /.test(l)).length, 3);
  const help = (await cli('help')).text;
  for (const sub of ['media [list]', 'media show', 'media tools', 'media new', 'media edit', 'media remove', 'media text', 'media draft', 'media use', 'media drop', 'media files', 'media register', 'media submit|approve', 'media back', 'media verify', 'media attach|detach']) assert.ok(help.includes(sub), sub);
});

test('what is said of a file that is not the registered one ends in a step that works', async () => {
  const { dir, folder, cli, put, make, item } = await world(), rel = 'media/poster.png', a = sha(PNG('a')), b = sha(PNG('b'));
  const id = await make('image', 'Poster'), register = () => cli('media', 'register', id, '--path', rel);
  put(rel, PNG('a')); await register();
  put(rel, PNG('b'), 1); await register();
  const [second, first] = (await item(id)).assets.map((x) => x.id.slice(0, 8));
  const not = (v, hash) => `Read ${rel} again: it is NOT the file that was registered as version ${v}. Registered hash: ${hash}. `, verify = async (file) => (await cli('media', 'verify', file)).text;
  assert.equal(await verify(first), `${not(1, a)}Hash now: ${b}. That is version 2, the newest, which is registered already.`);
  put(rel, PNG('a'), 2);
  assert.equal(await verify(second), `${not(2, b)}Hash now: ${a}. That is version 1. Register it to make it the newest again.`);
  assert.match((await register()).text, /^These contents were registered before\. They are the newest version again, as version 3 /);
  // Nothing that a register refuses is said to be one to register.
  put(rel, 'Only words.');
  assert.equal(await verify(first), `${not(3, a)}Hash now: ${sha('Only words.')}. It is not a file this production takes. Put the registered file back, or register another one.`);
  await assert.rejects(register());
  fs.unlinkSync(path.join(folder, ...rel.split('/'))); fs.mkdirSync(path.join(folder, ...rel.split('/')));
  assert.equal(await verify(first), `${not(3, a)}What is there now is not a file this studio takes. Put the registered file back, or register another one.`);
  await assert.rejects(register());
  fs.rmdirSync(path.join(folder, ...rel.split('/')));
  const h = new Harness(dir);
  try {
    for (let i = 3, x = h.media.list()[0]; i <= LIMITS.assets; i++) { put(rel, PNG(`v${i}`), i); x = await h.media.register(x.id, { path: rel }, x.revision); }
  } finally { h.close(); }
  put(rel, PNG('one more'), 100);
  assert.equal(await verify(first), `${not(3, a)}Hash now: ${sha(PNG('one more'))}. Put the registered file back: this production keeps no more versions.`);
  await assert.rejects(register());
});

test('a name with codes for the terminal in it is printed as codes in an error too', async () => {
  const { dir } = await world(), env = { ...process.env, NODE_NO_WARNINGS: '1' };
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'harness', 'cli.js'), ...args, '--dir', dir], { env, encoding: 'utf8' });
  const r = run('media', 'show', 'a\x1b[2J\u202egnp\u200b');
  assert.deepEqual([r.status, r.stdout, r.stderr], [1, '', 'Error: No production with id a\\u{1b}[2J\\u{202e}gnp\\u{200b}.\n']);
});

test('dropping a proposal where none waits is refused, for both desks', async () => {
  const { cli, make, piece } = await world(), none = exactly('No proposal waits here.');
  const id = await make('script', 'Harbour'), p = await piece('Tide charts');
  await assert.rejects(cli('media', 'drop', id), none);
  await assert.rejects(cli('campaign', 'drop', p), none);
});

test('the JSON form of a piece and of a campaign says which files are attached, as the text form does', async () => {
  const { cli, approvedFile, piece } = await world(), { file } = await approvedFile('Poster', 'media/poster.png', PNG('a')), p = await piece('Tide charts');
  const json = async (id) => JSON.parse((await cli('campaign', 'show', id, '--json')).text);
  assert.deepEqual((await json(p)).attachments, []);
  await cli('media', 'attach', file, '--piece', p);
  const one = await json(p), all = await json(one.campaignId);
  assert.deepEqual(one.attachments.map((a) => [a.assetId.slice(0, 8), a.path, a.version, a.name, a.approved, a.now]), [[file, 'media/poster.png', 1, 'Poster', true, 'as_registered']]);
  assert.deepEqual(all.list.map((x) => x.attachments), [one.attachments]);
  assert.equal(all.name, 'Spring charts');
});

test('an emptied text has no hash to approve, and is said to be empty', async () => {
  const { cli, make, item } = await world(), id = await make('script', 'Harbour');
  await cli('media', 'text', id, '--body', 'Words.');
  assert.equal((await cli('media', 'text', id, '--body', '')).text, 'The text of “Harbour” is empty now, so there is nothing to send for review.');
  assert.equal((await cli('media', 'text', id, '--body', '')).text, 'Nothing changed.');
  await cli('media', 'text', id, '--body', 'Words.');
  for (const verb of ['submit', 'approve']) await cli('media', verb, id, '--sha', sha('Words.'));
  assert.equal((await cli('media', 'text', id, '--body', '')).text, 'The text of “Harbour” is empty now, so there is nothing to send for review. It is a draft again.');
  assert.equal((await item(id)).state, 'draft');
});

test('the list of files says what it leaves out: names the app cannot use, files that are too large, and more than it lists', { skip: process.platform === 'win32' && 'Windows has no such names' }, async () => {
  const { folder, cli, put, make } = await world(), id = await make('image', 'Poster'), files = async () => (await cli('media', 'files', id)).text;
  const NAMES = '1 file(s) of this kind have a name, or are in a folder with a name, that this app cannot use. Rename what has it, then look again.', LARGE = '1 file(s) of this kind are too large to register. Make a smaller one.';
  assert.equal(await files(), 'No file in this project fits this production.');
  put('media/con.png', PNG('a')); put('media/large.png', PNG('b'));
  fs.truncateSync(path.join(folder, 'media', 'large.png'), FILES.bytes + 1);
  assert.equal(await files(), `No file in this project can be registered for this production as it is.\n${NAMES}\n${LARGE}`);
  put('media/poster.png', PNG('c'));
  assert.equal(await files(), `  media/poster.png  png, 34 bytes\n${NAMES}\n${LARGE}`);
  for (const name of ['con.png', 'large.png']) fs.unlinkSync(path.join(folder, 'media', name));
  assert.equal(await files(), '  media/poster.png  png, 34 bytes', 'and nothing when nothing is left out');
  for (let i = 0; i < FILES.list; i++) put(`more/${i}.png`, PNG('d'));
  const lines = (await files()).split('\n');
  assert.deepEqual([lines.length, lines.at(-1)], [FILES.list + 1, 'There is more in this project than was looked through or listed. A file that is not listed can still be registered by its path.']);
});

test('the lists of both desks say what is true of a task that was asked for a draft: only a running one is being written', async (t) => {
  const { dir, cli, make, piece } = await world(), script = path.join(dir, 'bo.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Slide one.' }]));
  await cli('agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', script);
  const id = await make('carousel', 'Tide slides'), p = await piece('Tide charts');
  await cli('media', 'draft', id, '--agent', 'bo'); await cli('campaign', 'draft', p, '--agent', 'bo');
  // Opening the folder puts a running task back in the queue, so that is left out while the lists are read.
  const { recover } = Harness.prototype;
  t.after(() => { Harness.prototype.recover = recover; });
  Harness.prototype.recover = () => {};
  const said = async (status) => {
    const h = new Harness(dir);
    try { h.run('UPDATE tasks SET status=?', status); } finally { h.close(); }
    const ends = [(await cli('media')).text, (await cli('campaign', 'show', p)).text].map((s) => /  · (Bo .*?)(?:  \[Spring charts\])?$/m.exec(s)?.[1]);
    assert.equal(ends[0], ends[1], 'both desks say the same');
    return ends[0];
  };
  const who = 'Bo (scripted, not AI)';
  assert.equal(await said('queued'), `${who} is asked for a draft, and the task waits for its turn`);
  assert.equal(await said('running'), `${who} is writing a draft`);
  assert.equal(await said('approval'), `${who}’s task for a draft waits for your approval of a step`);
  assert.equal(await said('waiting'), `${who}’s task for a draft waits for other work to end`);
});

test('a character that shows nothing is printed as a code, by the rule the page has, and what writing needs is left alone', async () => {
  const { cli, put, make } = await world(), image = await make('image', 'Poster'), script = await make('script', 'Harbour');
  // A soft hyphen, a zero-width space, a word joiner, a blank braille cell, a joiner between letters, and a sign that turns the direction.
  const names = ['\u00ad', '\u200b', '\u2060', '\u2800', '\u200d', '\u061c'];
  names.forEach((c, i) => put(`media/${i}${c}.png`, PNG('a')));
  assert.equal((await cli('media', 'files', image)).text, names.map((c, i) => `  media/${i}\\u{${c.codePointAt(0).toString(16)}}.png  png, 34 bytes`).join('\n'));
  // In an error of the harness, which the page shows too, it is a “?”.
  await assert.rejects(cli('media', 'register', image, '--path', 'media/none\u200b\u2800.png'), (e) => e.message.includes('media/none??.png'));
  const kept = 'A family \u{1f469}\u200d\u{1f467}, a heart \u2764\ufe0f, a key 1\ufe0f\u20e3, a word \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645.';
  await cli('media', 'text', script, '--body', kept);
  assert.ok((await cli('media', 'show', script)).text.includes(`      | ${kept}\n`));
});
