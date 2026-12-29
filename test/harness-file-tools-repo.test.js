'use strict';
// The file tools never reach a repository's own folder. Its config can name a program for Git to
// run (a filter or a text conversion that a .gitattributes line switches on), so one approved
// write there would become a program run, and this app has no shell tool on purpose.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tools = require('../src/harness/tools');
const { removeLater } = require('./tempdir');

function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-tools-repo-'));
  removeLater(dir);
  fs.mkdirSync(path.join(dir, '.git', 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'config'), '[core]\n\tbare = false\n\tmarker = only-in-the-repository-folder\n');
  fs.mkdirSync(path.join(dir, 'site', '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'site', '.git', 'config'), '[core]\n\tmarker = only-in-the-repository-folder\n');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'a marker the search may find: only-in-the-notes\n');
  return dir;
}

// Every spelling a file system can read as the same folder: letter case (Windows, macOS), the
// short name Windows gives it, and the characters macOS ignores when it compares names.
const SPELLINGS = ['.git', '.GIT', '.Git', 'git~1', 'GIT~1', '.g\u200cit', '.gi\u200dt', '\ufeff.git', '.git\u200e'];

test('no file tool writes into a repository folder, however its name is spelled', () => {
  const ws = workspace();
  const before = fs.readFileSync(path.join(ws, '.git', 'config'), 'utf8'), names = fs.readdirSync(ws, { recursive: true }).map(String).sort();
  const driver = '[filter "x"]\n\tclean = touch ran-a-program\n';
  for (const name of SPELLINGS) {
    for (const rel of [`${name}/config`, `${name}/hooks/pre-commit`, `site/${name}/config`, `./${name}/info/attributes`, `${name}\\config`]) {
      assert.throws(() => tools.run('write_file', { path: rel, content: driver }, ws), /repository folder \(\.git\) is not reached through file tools/, rel);
    }
  }
  assert.equal(fs.readFileSync(path.join(ws, '.git', 'config'), 'utf8'), before, 'the repository settings are as they were');
  assert.equal(fs.existsSync(path.join(ws, '.git', 'hooks', 'pre-commit')), false);
  assert.equal(fs.existsSync(path.join(ws, '.git', 'info')), false, 'no folder was made on the way to a refusal');
  // The names as the folder lists them: on Windows git~1 is there already, as the short name of .git.
  assert.deepEqual(fs.readdirSync(ws, { recursive: true }).map(String).sort(), names, 'no look-alike folder was made');
});

test('the repository folder is not read, listed or searched either, and ordinary files still are', () => {
  const ws = workspace();
  assert.throws(() => tools.run('read_file', { path: '.git/config' }, ws), /repository folder/);
  assert.throws(() => tools.run('list_files', { path: '.git' }, ws), /repository folder/);
  assert.throws(() => tools.run('list_files', { path: 'site/.git' }, ws), /repository folder/);
  assert.equal(tools.run('search_files', { query: 'only-in-the-repository-folder' }, ws), 'No matches.');
  assert.match(tools.run('search_files', { query: 'only-in-the-notes' }, ws), /^notes\.txt:1:/);
  // Names that only contain the word are ordinary files.
  for (const rel of ['.gitignore', '.gitattributes', 'docs/.github/notes.md', 'git/readme.txt', 'my.git.txt']) {
    assert.match(tools.run('write_file', { path: rel, content: 'ok\n' }, ws), /^Wrote 3 bytes/, rel);
    assert.equal(tools.run('read_file', { path: rel }, ws), 'ok\n');
  }
  assert.equal(tools.inside(fs.realpathSync(ws), 'site/index.html').rel, 'site/index.html');
});
