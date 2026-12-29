'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Multiverse } = require('../src/core/multiverse');
const { openHarnessDb } = require('../src/harness/db');
const { startFailure } = require('../src/desktop/start-failure');
const { errorWords } = require('../src/desktop/error-words');
const { tempDir } = require('./tempdir');

const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'desktop', 'main.js'), 'utf8').replace(/\r\n/g, '\n');

test('a broken world catalogue is explained in plain words, with the folder and what to do', () => {
  const profile = tempDir('liminal-start-');
  fs.mkdirSync(path.join(profile, '.multiverse'));
  fs.writeFileSync(path.join(profile, '.multiverse', 'catalogue.json'), '{broken');
  let thrown;
  try { new Multiverse(profile); } catch (e) { thrown = e; }
  const { title, content } = startFailure(thrown, profile);
  assert.equal(title, 'LIMINAL OS could not start');
  for (const words of ['the list of worlds', 'World catalogue is unreadable', 'Nothing was deleted', profile, 'scripts/restore-backup.js', 'only the first world is then listed'])
    assert.ok(content.includes(words), words);
  assert.doesNotMatch(content, /\n\s+at /);
});

test('a system error that names a path is reduced to its code', () => {
  const err = Object.assign(Error("ENOENT: no such file or directory, lstat '/home/someone/secret'"), { code: 'ENOENT' });
  const { content } = startFailure(err, '/p');
  assert.match(content, /Could not open a saved world\.\n\nReason: Error code ENOENT\./);
  assert.doesNotMatch(content, /someone/);
});

test('a world that is gone or damaged is named, and a missing folder is not called damaged', () => {
  const profile = tempDir('liminal-start-'), said = () => { try { new Multiverse(profile).close(); } catch (e) { return startFailure(e, profile).content; } assert.fail('opened'); };
  const made = new Multiverse(profile), id = made.create('North wing').id;
  made.close();
  const folder = path.join(profile, '.multiverse', id);
  fs.renameSync(folder, folder + '-moved');
  assert.match(said(), /The folder of the world “North wing” is missing\./);
  assert.doesNotMatch(said(), /damaged/);
  fs.renameSync(folder + '-moved', folder);
  fs.writeFileSync(path.join(profile, 'mall.db'), 'not a database at all, not even close to one');
  assert.match(said(), /Could not open the world “[^”]+”\.[\s\S]*starts empty/);
});

test('main.js shows that explanation and exits when the worlds cannot be opened', () => {
  assert.match(main, /try \{ worlds = new Multiverse\(PROFILE\); \}\s*catch \(err\) \{[\s\S]{0,120}startFailure\(err, PROFILE\);\s*dialog\.showErrorBox\(title, content\);\s*app\.exit\(1\);\s*return;/);
});

test('the window is given the words written for the owner, and only the code of a system error', () => {
  const coded = (code, message) => Object.assign(Error(message), { code });
  for (const code of ['CITY_DAMAGED', 'HARNESS_DB_DAMAGED', 'NOT_FOUND', 'DUPLICATE_ID', 'TRACE_EXPIRED'])
    assert.equal(errorWords(coded(code, 'Words for the owner.')), 'Words for the owner.', code);
  assert.equal(errorWords(coded('EACCES', "open '/home/someone/x'")), 'Local operation could not finish (EACCES).');
  assert.equal(errorWords(Error('Plain refusal.')), 'Plain refusal.');
  assert.match(main, /catch \(err\) \{ return \{ error: errorWords\(err\) \}; \}/);
});

test('a damaged harness.db is reported without a path, and keeps its recovery advice', () => {
  const file = path.join(tempDir('liminal-damaged-'), 'harness.db');
  const open = (why) => {
    try { openHarnessDb(file, { migrations: [() => { throw Error(why); }] }); } catch (e) { return e; }
    assert.fail('opened');
  };
  const err = open('database disk image is malformed: /home/someone/harness.db');
  assert.equal(err.code, 'HARNESS_DB_DAMAGED');
  assert.doesNotMatch(errorWords(err), /[\\/]/);
  assert.match(errorWords(err), /Restore a world backup, or move harness\.db aside/);
  assert.match(open('database disk image is malformed').message, /damaged \(database disk image is malformed\)/);
});
