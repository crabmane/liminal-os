'use strict';
// A site is a folder of files in a project's workspace. These tests hold the listing and the hash
// to one fixed rule, keep links, pipes and repository folders out of both, and keep the single
// files handed to the preview inside the site folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const site = require('../src/harness/site-files');
const tools = require('../src/harness/tools');
const { removeLater } = require('./tempdir');

const POSIX = process.platform !== 'win32';
const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const FOLDER = 'Give the site a folder inside the project, such as site or sites/quay: letters, digits, dots, dashes and underscores.';

function put(root, files) {
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
}
function workspace(files = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'site-files-'));
  removeLater(ws);
  fs.mkdirSync(path.join(ws, 'site'));
  put(ws, files);
  return ws;
}
// The rule, written out a second time: name, a zero byte, the length, a zero byte, the bytes.
function shaOf(list) {
  const h = createHash('sha256');
  for (const [rel, body] of list) { const b = Buffer.from(body); h.update(Buffer.from(rel, 'utf8')); h.update('\0' + String(b.length) + '\0'); h.update(b); }
  return h.digest('hex');
}

const SITE = {
  'site/index.html': '<!doctype html><title>Quay</title><link rel="stylesheet" href="style.css">',
  'site/about/index.htm': '<!doctype html><title>About</title>',
  'site/app.js': 'document.title = "ran"',
  'site/img/dot.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="4"/></svg>',
  'site/B.txt': 'upper case sorts first',
  'site/_c.txt': 'then the underscore',
  'site/a-b/x.txt': 'a dash is before a dot',
  'site/a.txt': 'a dot is before a slash',
  'site/a/x.txt': 'last of the three',
};
// Plain order of the characters' numbers. The order of a language would put B.txt after a.txt.
const ORDER = ['B.txt', '_c.txt', 'a-b/x.txt', 'a.txt', 'a/x.txt', 'about/index.htm', 'app.js', 'img/dot.svg', 'index.html'];

test('a site folder has a plain name inside the project', () => {
  assert.equal(site.folderName('site'), 'site');
  assert.equal(site.folderName('sites/quay'), 'sites/quay');
  assert.equal(site.folderName(' Sites\\Quay_2/ '), 'Sites/Quay_2');
  assert.equal(site.folderName('a/b.c/d-e'), 'a/b.c/d-e');
  assert.equal(site.folderName('x'.repeat(60)), 'x'.repeat(60));
  const refused = ['', ' ', '/', 'a/b/c/d', '..', '../site', 'site/..', '/site', 'C:/site', 'a//b', './site', '.git', '.hidden', 'my site', 's\u00eete', 'x'.repeat(61),
    'site.', 'sites/quay.', 'con', 'sites/NUL', 'aux.txt', 'com1/site', 'si\nte', 'site\0', undefined, null, 7, ['site']];
  for (const text of refused) assert.throws(() => site.folderName(text), { message: FOLDER }, JSON.stringify(text));
});

test('the list is in one fixed order and the hash is the one the rule gives', () => {
  const ws = workspace(SITE);
  const got = site.scan(ws, 'site');
  assert.equal(got.folder, 'site');
  assert.deepEqual(got.files.map((f) => f.rel), ORDER);
  assert.deepEqual(got.pages, ['about/index.htm', 'index.html']);
  assert.equal(got.sha, shaOf(ORDER.map((rel) => [rel, SITE['site/' + rel]])));
  assert.equal(got.bytes, ORDER.reduce((n, rel) => n + Buffer.byteLength(SITE['site/' + rel]), 0));
  assert.deepEqual(got.skipped, []);
  const one = (rel) => got.files.find((f) => f.rel === rel);
  assert.deepEqual(one('index.html'), { rel: 'index.html', bytes: Buffer.byteLength(SITE['site/index.html']), type: 'text/html; charset=utf-8' });
  assert.equal(one('about/index.htm').type, 'text/html; charset=utf-8');
  assert.equal(one('img/dot.svg').type, 'image/svg+xml');
  assert.equal(one('B.txt').type, 'text/plain; charset=utf-8');
  assert.equal(one('app.js').type, null, 'a script is listed and hashed, with no type to serve it as');

  // The same files made in the opposite order, in a folder with another name.
  const other = workspace();
  put(other, Object.fromEntries(Object.entries(SITE).reverse().map(([rel, body]) => [rel.replace(/^site\//, 'sites/quay/'), body])));
  const again = site.scan(other, 'sites\\quay/');
  assert.equal(again.folder, 'sites/quay');
  assert.equal(again.sha, got.sha);
  assert.deepEqual(again.files, got.files);
});

test('the hash changes with one byte, a rename, an added file and an emptied file', () => {
  const base = { 'site/index.html': '<p>one</p>', 'site/notes.txt': 'kept' };
  const sha = (files) => site.scan(workspace(files), 'site').sha;
  const shas = {
    base: sha(base),
    byte: sha({ ...base, 'site/index.html': '<p>onf</p>' }),
    renamed: sha({ 'site/index.html': '<p>one</p>', 'site/note.txt': 'kept' }),
    added: sha({ ...base, 'site/more.txt': '' }),
    emptied: sha({ ...base, 'site/notes.txt': '' }),
    removed: sha({ 'site/index.html': '<p>one</p>' }),
    moved: sha({ 'site/index.html': '<p>one</p>kept', 'site/notes.txt': '' }),
  };
  assert.equal(new Set(Object.values(shas)).size, Object.keys(shas).length, JSON.stringify(shas));
  assert.equal(sha(base), shas.base, 'the same files give the same hash again');
});

test('an empty folder has the hash of no input and no pages', () => {
  const ws = workspace();
  fs.mkdirSync(path.join(ws, 'site', 'empty', 'inside'), { recursive: true });
  assert.deepEqual(site.scan(ws, 'site'), { folder: 'site', files: [], pages: [], bytes: 0, sha: EMPTY_SHA, skipped: [] });
});

test('a repository folder is not entered, is reported, and is not in the hash', () => {
  const plain = { 'site/index.html': '<p>page</p>', 'site/sub/a.txt': 'a' };
  const ws = workspace({ ...plain, 'site/.git/config': '[core]\n\tmarker = x\n', 'site/.git/hooks/pre-commit': '#!/bin/sh\n',
    'site/sub/.GIT/config': 'y', 'site/other/git~1/config': 'z' });
  const got = site.scan(ws, 'site');
  assert.deepEqual(got.files.map((f) => f.rel), ['index.html', 'sub/a.txt']);
  assert.deepEqual(got.skipped, [{ rel: '.git', why: 'repository folder' }, { rel: 'other/git~1', why: 'repository folder' }, { rel: 'sub/.GIT', why: 'repository folder' }]);
  assert.equal(got.sha, site.scan(workspace(plain), 'site').sha);
  assert.equal(got.bytes, 12);
});

test('links and pipes are skipped and reported, and their bytes are not in the hash', { skip: !POSIX }, () => {
  const plain = { 'site/index.html': '<p>page</p>', 'site/sub/ok.txt': 'ok' };
  const ws = workspace({ ...plain, 'secret.txt': 'outside the site', 'private/inner.txt': 'also outside' });
  const at = (...parts) => path.join(ws, 'site', ...parts);
  fs.symlinkSync(path.join(ws, 'secret.txt'), at('leak.txt'));
  fs.symlinkSync(path.join(ws, 'private'), at('linked'));
  fs.symlinkSync('..', at('sub', 'loop'));
  fs.symlinkSync('nowhere', at('broken.html'));
  execFileSync('mkfifo', [at('pipe.txt')]);
  const got = site.scan(ws, 'site');
  assert.deepEqual(got.files.map((f) => f.rel), ['index.html', 'sub/ok.txt']);
  assert.deepEqual(got.pages, ['index.html']);
  assert.deepEqual(got.skipped, [{ rel: 'broken.html', why: 'link' }, { rel: 'leak.txt', why: 'link' }, { rel: 'linked', why: 'link' },
    { rel: 'pipe.txt', why: 'not a file' }, { rel: 'sub/loop', why: 'link' }]);
  assert.equal(got.sha, site.scan(workspace(plain), 'site').sha);
  assert.equal(got.bytes, 13);
});

test('a name the file tools refuse is skipped and reported', { skip: !POSIX }, () => {
  const plain = { 'site/index.html': '<p>page</p>' };
  const ws = workspace({ ...plain, 'site/what?.html': 'x', 'site/back\\slash.txt': 'x', 'site/trail.': 'x', 'site/nul/inner.txt': 'x' });
  const got = site.scan(ws, 'site');
  assert.deepEqual(got.files.map((f) => f.rel), ['index.html']);
  assert.deepEqual(got.skipped, ['back\\slash.txt', 'nul', 'trail.', 'what?.html'].map((rel) => ({ rel, why: 'name not allowed' })));
  assert.equal(got.sha, site.scan(workspace(plain), 'site').sha);
});

test('a file swapped for a link or a pipe after it was listed is not followed and does not hang', { skip: !POSIX }, (t) => {
  const ws = workspace({ 'site/a.txt': 'first', 'site/b.txt': 'was a file', 'site/c.txt': 'was a file too', 'secret.txt': 'outside the site' });
  const b = path.join(ws, 'site', 'b.txt'), c = path.join(ws, 'site', 'c.txt');
  const open = fs.openSync;
  let swapped = false;
  // The listing is finished by the time the first file is opened: that is the moment of the swap.
  t.mock.method(fs, 'openSync', (...args) => {
    if (!swapped) {
      swapped = true;
      fs.rmSync(b); fs.symlinkSync(path.join(ws, 'secret.txt'), b);
      fs.rmSync(c); execFileSync('mkfifo', [c]);
    }
    return open.apply(fs, args);
  });
  const got = site.scan(ws, 'site');
  assert.equal(swapped, true);
  assert.deepEqual(got.files, [{ rel: 'a.txt', bytes: 5, type: 'text/plain; charset=utf-8' }]);
  assert.deepEqual(got.skipped, [{ rel: 'b.txt', why: 'link' }, { rel: 'c.txt', why: 'not a file' }]);
  assert.equal(got.sha, shaOf([['a.txt', 'first']]));
});

test('each limit refuses with a sentence that names it, and a site at the limit is listed', () => {
  assert.deepEqual(site.LIMITS, { files: 200, bytes: 20 * 1024 * 1024, file: 5 * 1024 * 1024, pages: 50, depth: 6, folders: 500, skipped: 200, path: 400 });
  const three = { 'site/a.txt': 'aaaaaa', 'site/b.txt': 'bbbbbb', 'site/sub/c.txt': 'cccccc' };
  const ws = workspace(three);
  assert.equal(site.scan(ws, 'site', { limits: { files: 3 } }).files.length, 3);
  assert.throws(() => site.scan(ws, 'site', { limits: { files: 2 } }), { message: 'The site has more than 2 files, which is the most a site may hold. Take some files out and try again.' });
  assert.equal(site.scan(ws, 'site', { limits: { bytes: 18 } }).bytes, 18);
  assert.throws(() => site.scan(ws, 'site', { limits: { bytes: 17 } }), { message: 'The site holds more than 17 bytes in all, which is the most a site may hold. Take some files out or make them smaller.' });
  assert.equal(site.scan(ws, 'site', { limits: { file: 6 } }).files.length, 3);
  assert.throws(() => site.scan(ws, 'site', { limits: { file: 5 } }), { message: 'a.txt is larger than 5 bytes, which is the most one file of a site may be. Make it smaller or take it out of the site.' });
  assert.throws(() => site.scan(ws, 'site', { limits: { file: 2048 * 1024, bytes: 3 } }), /more than 3 bytes in all/);

  const pages = workspace({ 'site/index.html': '1', 'site/two.htm': '2', 'site/sub/three.HTML': '3', 'site/notes.txt': 'not a page' });
  assert.deepEqual(site.scan(pages, 'site', { limits: { pages: 3 } }).pages, ['index.html', 'sub/three.HTML', 'two.htm']);
  assert.throws(() => site.scan(pages, 'site', { limits: { pages: 2 } }), { message: 'The site has more than 2 pages, which is the most a site may hold. Take some pages out and try again.' });

  const deep = workspace({ 'site/one/two/x.txt': 'x' });
  assert.equal(site.scan(deep, 'site', { limits: { depth: 2 } }).files[0].rel, 'one/two/x.txt');
  fs.mkdirSync(path.join(deep, 'site', 'one', 'two', 'three'));
  assert.throws(() => site.scan(deep, 'site', { limits: { depth: 2 } }),
    { message: 'The site has folders nested deeper than 2 levels, which is the most a site may have. Move the files in one/two/three/ closer to the top.' });
  assert.equal(site.scan(deep, 'site').files.length, 1, 'the usual limits allow six levels');

  // The usual size limits, said in the units a person reads.
  const big = workspace({ 'site/index.html': '<p>page</p>' });
  fs.writeFileSync(path.join(big, 'site', 'film.txt'), Buffer.alloc(5 * 1024 * 1024 + 1));
  assert.throws(() => site.scan(big, 'site'), { message: /^film\.txt is larger than 5 MB, which is the most one file of a site may be\./ });
});

const SKIPPED = (n) => ({ message: `The site folder holds more than ${n} entries that are left out of a site, such as links and names that are not allowed, which is the most a site folder may hold. Take those entries out and try again.` });

test('too many skipped entries or too many folders refuse the site, and the copy with it', () => {
  // Repository folders are skipped entries that can be made on every system.
  const ws = workspace({ 'site/index.html': '<p>page</p>' });
  for (const n of [1, 2, 3]) fs.mkdirSync(path.join(ws, 'site', `git~${n}`));
  assert.equal(site.scan(ws, 'site', { limits: { skipped: 3 } }).skipped.length, 3, 'a folder at the limit is listed');
  fs.mkdirSync(path.join(ws, 'site', 'git~4'));
  assert.throws(() => site.scan(ws, 'site', { limits: { skipped: 3 } }), SKIPPED(3));
  assert.throws(() => site.exportTo(ws, 'site', path.join(ws, 'out'), { limits: { skipped: 3 } }), SKIPPED(3));
  assert.equal(fs.existsSync(path.join(ws, 'out')), false);
  assert.equal(site.scan(ws, 'site').skipped.length, 4, 'the usual limit allows these four');

  const FOLDERS = { message: 'The site has more than 3 folders, which is the most a site may hold. Take some folders out and try again.' };
  const many = workspace({ 'site/a/x.txt': 'x', 'site/a/b/y.txt': 'y', 'site/c/z.txt': 'z' });
  assert.equal(site.scan(many, 'site', { limits: { folders: 3 } }).files.length, 3, 'a site at the limit is listed');
  fs.mkdirSync(path.join(many, 'site', 'c', 'empty'));
  assert.throws(() => site.scan(many, 'site', { limits: { folders: 3 } }), FOLDERS);
  assert.throws(() => site.exportTo(many, 'site', path.join(many, 'out'), { limits: { folders: 3 } }), FOLDERS);
  assert.equal(fs.existsSync(path.join(many, 'out')), false);
  assert.equal(site.scan(many, 'site').files.length, 3);
});

test('a folder of very many links is refused after the first few hundred entries, not after all of them', { skip: !POSIX }, (t) => {
  const ws = workspace({ 'site/index.html': '<p>page</p>', 'secret.txt': 'outside the site' });
  const link = (n) => fs.symlinkSync(path.join(ws, 'secret.txt'), path.join(ws, 'site', `link-${n}.txt`));
  for (let n = 0; n < 200; n++) link(n);
  assert.equal(site.scan(ws, 'site').skipped.length, 200, 'two hundred are listed');
  for (let n = 200; n < 2000; n++) link(n);
  const opendir = fs.opendirSync;
  let entries = 0;
  t.mock.method(fs, 'opendirSync', (...args) => {
    const dir = opendir.apply(fs, args), next = dir.readSync.bind(dir);
    dir.readSync = () => { const e = next(); if (e) entries++; return e; };
    return dir;
  });
  assert.throws(() => site.scan(ws, 'site'), SKIPPED(200));
  assert.ok(entries >= 201 && entries <= 202, `${entries} of 2001 entries were looked at`);
});

test('a file whose path is longer than the file tools take is refused by name, at the length they refuse', () => {
  // Five folders of sixty characters: 304 with their slashes, one more slash, then the file's name.
  const dirs = ['a', 'b', 'c', 'd', 'e'].map((c) => c.repeat(60)).join('/');
  const fits = `${dirs}/${'p'.repeat(85)}.html`, over = `${dirs}/${'q'.repeat(86)}.html`;
  assert.equal(`site/${fits}`.length, site.LIMITS.path);
  assert.equal(`site/${over}`.length, site.LIMITS.path + 1);
  const LONG = (rel, n) => ({ message: `${rel} has a path of ${n} characters with the site folder in front, and 400 is the longest a file of a site may have. Give the file or the folders it is in shorter names.` });

  const ws = workspace({ [`site/${fits}`]: '<p>deep</p>', 'site/index.html': '<p>home</p>' });
  assert.deepEqual(site.scan(ws, 'site').pages, [fits, 'index.html'], 'a path of exactly that length is listed');
  assert.equal(tools.inside(ws, `site/${fits}`).rel, `site/${fits}`, 'and the file tools take it');
  assert.equal(site.resolve(ws, 'site', `/${fits}`).rel, fits, 'and the preview is handed it');

  put(ws, { [`site/${over}`]: '<p>deeper</p>' });
  assert.throws(() => tools.inside(ws, `site/${over}`), { message: 'Give a short relative path.' });
  assert.equal(site.resolve(ws, 'site', `/${over}`), null);
  assert.throws(() => site.scan(ws, 'site'), LONG(over, 401));
  assert.throws(() => site.exportTo(ws, 'site', path.join(ws, 'out')), LONG(over, 401));
  assert.equal(fs.existsSync(path.join(ws, 'out')), false);

  // The site folder's own name counts: the file that fits under site/ does not fit under sites/quay/.
  const named = workspace({ [`sites/quay/${fits}`]: '<p>deep</p>' });
  assert.throws(() => site.scan(named, 'sites/quay'), LONG(fits, 406));
  assert.equal(site.scan(named, 'sites/quay', { limits: { path: 406 } }).files.length, 1);
});

test('a folder that is missing or is not a real folder is refused in a sentence', () => {
  const ws = workspace({ 'file': 'not a folder' });
  assert.throws(() => site.scan(ws, 'sites/quay'), { message: 'There is no folder sites/quay/ in this project yet.' });
  assert.throws(() => site.scan(path.join(ws, 'gone'), 'site'), { message: 'There is no folder site/ in this project yet.' });
  assert.throws(() => site.scan(ws, 'file'), { message: 'file/ is not a real folder. A site has to be an ordinary folder inside the project, not a link or a file.' });
  assert.throws(() => site.scan(ws, '../site'), { message: FOLDER });
  assert.throws(() => site.scan(ws, '.git'), { message: FOLDER });
  if (POSIX) {
    fs.symlinkSync(path.join(ws, 'site'), path.join(ws, 'alias'));
    assert.throws(() => site.scan(ws, 'alias'), { message: /^alias\/ is not a real folder\./ });
    fs.mkdirSync(path.join(ws, 'real', 'inner'), { recursive: true });
    fs.symlinkSync(path.join(ws, 'real'), path.join(ws, 'door'));
    assert.throws(() => site.scan(ws, 'door/inner'), { message: /^door\/inner\/ is not a real folder\./ });
  }
});

test('only these kinds of file are served', () => {
  assert.deepEqual(site.TYPES, { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8' });
  const names = ['a.html', 'a.css', 'a.PNG', 'a.woff2', 'a.js', 'a.mjs', 'a.json', 'a.map', 'a.pdf', 'a.xml', 'a.wasm', 'a.woff', 'a.html.bak', 'html', 'constructor'];
  const ws = workspace(Object.fromEntries(names.map((n) => ['site/' + n, 'x'])));
  const served = names.filter((n) => site.resolve(ws, 'site', '/' + n));
  assert.deepEqual(served, ['a.html', 'a.css', 'a.PNG', 'a.woff2']);
  assert.equal(site.resolve(ws, 'site', '/a.PNG').type, 'image/png');
  for (const f of site.scan(ws, 'site').files) assert.equal(f.type !== null, served.includes(f.rel), f.rel);
});

test('an address is resolved to one file inside the site', () => {
  const ws = workspace({ 'site/index.html': '<p>home</p>', 'site/about/index.html': '<p>about us</p>', 'site/img/a b.png': 'png bytes', 'site/style.css': 'p{}' });
  const real = fs.realpathSync(ws);
  const home = { abs: path.join(real, 'site', 'index.html'), rel: 'index.html', type: 'text/html; charset=utf-8', bytes: 11 };
  assert.deepEqual(site.resolve(ws, 'site', '/'), home);
  assert.deepEqual(site.resolve(ws, 'site', ''), home);
  assert.deepEqual(site.resolve(ws, 'site', '/index.html'), home);
  assert.deepEqual(site.resolve(ws, 'site', 'about/'), { abs: path.join(real, 'site', 'about', 'index.html'), rel: 'about/index.html', type: 'text/html; charset=utf-8', bytes: 15 });
  assert.equal(site.resolve(ws, 'site', '/about/').rel, 'about/index.html');
  assert.deepEqual(site.resolve(ws, 'site', 'img/a%20b.png'), { abs: path.join(real, 'site', 'img', 'a b.png'), rel: 'img/a b.png', type: 'image/png', bytes: 9 });
  assert.equal(site.resolve(ws, 'site', '/style.css').type, 'text/css; charset=utf-8');
  assert.equal(site.resolve(ws, 'site', '/style.css', { limits: { file: 3 } }).bytes, 3, 'a file at the limit is served');
});

test('an address that leaves the site, or names something that is not a served file, resolves to nothing', () => {
  const ws = workspace({ 'secret.txt': 'outside the site', 'site/index.html': '<p>home</p>', 'site/app.js': 'x', 'site/img/a b.png': 'png bytes', 'site/big.txt': '123456',
    'site/.git/info.txt': 'in the repository folder', 'site/folder.css/inner.txt': 'x', 'site/%2e%2e/secret.txt': 'a folder really named %2e%2e' });
  assert.ok(site.resolve(ws, 'site', '/img/a%20b.png'), 'the site itself resolves');
  const outside = path.join(ws, 'secret.txt'), inside = path.join(ws, 'site', 'index.html');
  const refused = ['..', '../secret.txt', '/../secret.txt', '%2e%2e/secret.txt', '/%2e%2e/secret.txt', '%2E%2E%2Fsecret.txt', '%2E%2E%5Csecret.txt', '..%5Csecret.txt',
    '..\\secret.txt', 'img/../../secret.txt', 'img/%2e%2e/index.html', '%00', 'index.html%00', 'index.html%00.txt', 'index.html%0a', 'index%7f.html',
    'a\\b', 'img\\a b.png', 'img%5Ca%20b.png', '//etc/passwd', '//index.html', '/img//a%20b.png', './index.html', 'img/./a%20b.png', '/etc/passwd',
    outside, inside, outside.split(path.sep).join('/'), 'C:/Windows/win.ini', 'file:///etc/passwd', '.git/info.txt', '.GIT/info.txt', 'app.js', 'folder.css', 'img',
    'img/', 'missing.html', 'index.html/', '%', '%E0%A4%A', 'index.html.', 'index.html ', 'con.txt'];
  for (const pathname of refused) assert.equal(site.resolve(ws, 'site', pathname), null, JSON.stringify(pathname));
  assert.equal(site.resolve(ws, 'site', '/big.txt', { limits: { file: 5 } }), null, 'a file over the limit');
  assert.equal(site.resolve(ws, 'site', '/big.txt', { limits: { file: 6 } }).bytes, 6);
  assert.equal(site.resolve(ws, 'site', '%252e%252e/secret.txt').rel, '%2e%2e/secret.txt', 'decoded once: this is the folder with that name, inside the site');
  // Never an error, whatever it is asked.
  assert.equal(site.resolve(ws, '../site', '/'), null);
  assert.equal(site.resolve(ws, 'nowhere', '/'), null);
  assert.equal(site.resolve(path.join(ws, 'gone'), 'site', '/'), null);
  assert.equal(site.resolve(ws, 'site', undefined), null);
  assert.equal(site.resolve(ws, 'site', null), null);
});

test('a link or a pipe inside the site resolves to nothing', { skip: !POSIX }, () => {
  const ws = workspace({ 'secret.txt': 'outside the site', 'private/inner.txt': 'also outside', 'site/index.html': '<p>home</p>', 'held/index.html': '<p>held</p>' });
  fs.symlinkSync(path.join(ws, 'secret.txt'), path.join(ws, 'site', 'leak.txt'));
  fs.symlinkSync(path.join(ws, 'site', 'index.html'), path.join(ws, 'site', 'same.html'));
  fs.symlinkSync(path.join(ws, 'private'), path.join(ws, 'site', 'linked'));
  fs.symlinkSync(path.join(ws, 'held'), path.join(ws, 'alias'));
  execFileSync('mkfifo', [path.join(ws, 'site', 'pipe.txt')]);
  for (const pathname of ['/leak.txt', '/same.html', '/linked/inner.txt', '/pipe.txt']) assert.equal(site.resolve(ws, 'site', pathname), null, pathname);
  assert.equal(site.resolve(ws, 'alias', '/'), null, 'a site folder that is a link');
  assert.ok(site.resolve(ws, 'held', '/'));
});

test('a file is read only if it is an ordinary file within the size given', () => {
  const ws = workspace({ 'site/a.txt': 'twelve bytes', 'site/empty.txt': '' });
  const a = path.join(ws, 'site', 'a.txt');
  assert.deepEqual(site.read(a, 12), Buffer.from('twelve bytes'));
  assert.equal(site.read(path.join(ws, 'site', 'empty.txt'), 0).length, 0);
  assert.throws(() => site.read(a, 11), { message: 'That file is larger than 11 bytes.' });
  assert.throws(() => site.read(path.join(ws, 'site'), 100));
  assert.throws(() => site.read(path.join(ws, 'site', 'missing.txt'), 100), { code: 'ENOENT' });
  if (POSIX) {
    fs.symlinkSync(a, path.join(ws, 'site', 'link.txt'));
    execFileSync('mkfifo', [path.join(ws, 'site', 'pipe.txt')]);
    assert.throws(() => site.read(path.join(ws, 'site', 'link.txt'), 100), { code: 'ELOOP' });
    assert.throws(() => site.read(path.join(ws, 'site', 'pipe.txt'), 100), { message: 'That is not a file.' });
    assert.throws(() => site.read(path.join(ws, 'site'), 100), { message: 'That is not a file.' });
    assert.throws(() => site.read('/dev/zero', 100), { message: 'That is not a file.' });
  }
});

test('the copy holds exactly the scanned files and has the same hash', () => {
  const ws = workspace({ ...SITE, 'site/.git/config': 'not copied', 'site/empty.txt': '' });
  const before = site.scan(ws, 'site');
  const dest = path.join(ws, 'out', 'copy');
  const got = site.exportTo(ws, 'site', dest);
  assert.deepEqual(got, { files: ORDER.length + 1, bytes: before.bytes, sha: before.sha, dest: path.resolve(dest), skipped: [{ rel: '.git', why: 'repository folder' }] });
  for (const rel of ORDER) assert.equal(fs.readFileSync(path.join(dest, ...rel.split('/')), 'utf8'), SITE['site/' + rel], rel);
  assert.equal(fs.existsSync(path.join(dest, '.git')), false, 'a skipped entry is not copied');
  const copy = site.scan(ws, 'out/copy');
  assert.equal(copy.sha, before.sha);
  assert.deepEqual(copy.files, before.files);
  assert.deepEqual(site.scan(ws, 'site'), before, 'the site is as it was');

  // An existing empty folder is taken too, and an empty site makes an empty copy.
  const empty = path.join(ws, 'empty');
  fs.mkdirSync(empty);
  assert.equal(site.exportTo(ws, 'site', empty).sha, before.sha);
  const bare = workspace();
  assert.deepEqual(site.exportTo(bare, 'site', path.join(bare, 'out')), { files: 0, bytes: 0, sha: EMPTY_SHA, dest: path.join(bare, 'out'), skipped: [] });
  assert.deepEqual(fs.readdirSync(path.join(bare, 'out')), []);
});

test('links and pipes in the site are not copied', { skip: !POSIX }, () => {
  const ws = workspace({ 'site/index.html': '<p>page</p>', 'secret.txt': 'outside the site' });
  fs.symlinkSync(path.join(ws, 'secret.txt'), path.join(ws, 'site', 'leak.txt'));
  execFileSync('mkfifo', [path.join(ws, 'site', 'pipe.txt')]);
  const got = site.exportTo(ws, 'site', path.join(ws, 'out'));
  assert.deepEqual(got.skipped, [{ rel: 'leak.txt', why: 'link' }, { rel: 'pipe.txt', why: 'not a file' }]);
  assert.deepEqual(fs.readdirSync(path.join(ws, 'out')), ['index.html']);
});

test('the copy goes only to a new or empty folder that is outside the site and does not hold it', (t) => {
  const ws = workspace({ 'site/index.html': '<p>page</p>', 'site/sub/a.txt': 'a', 'full/kept.txt': 'kept', 'file.txt': 'a file' });
  fs.mkdirSync(path.join(ws, 'site', 'hollow'));
  const before = site.scan(ws, 'site');
  const refuse = (dest, message) => assert.throws(() => site.exportTo(ws, 'site', dest), message, String(dest));
  const NAMED = { message: 'Give the full path of a new or empty folder to copy the site into.' };
  // Relative to where the test runs, yet inside the temp folder: were the rule lost, the copy would
  // land there and not in the repository. On Windows a folder on another drive has no relative path.
  const rel = path.relative(process.cwd(), path.join(ws, 'relative'));
  const relative = path.isAbsolute(rel) ? [] : [rel, `.${path.sep}${rel}`];
  for (const dest of [...relative, '', undefined, null, path.join(ws, 'a\0b')]) refuse(dest, NAMED);
  assert.equal(fs.existsSync(path.join(ws, 'relative')), false);
  refuse(path.join(ws, 'full'), { message: `${path.join(ws, 'full')} is not empty. Choose a new or empty folder, so that nothing is overwritten.` });
  refuse(path.join(ws, 'file.txt'), { message: `${path.join(ws, 'file.txt')} is not a folder. Choose a new or empty folder.` });
  refuse(path.join(ws, 'file.txt', 'under'), { message: `${path.join(ws, 'file.txt', 'under')} cannot be reached. Choose a new or empty folder.` });
  // Windows says of a place under a file that it is not there, and not that the file is no folder.
  const native = fs.realpathSync.native, lstat = fs.lstatSync;
  const asWindows = [t.mock.method(fs.realpathSync, 'native', (p, ...rest) => { try { return native(p, ...rest); } catch (e) { throw e.code === 'ENOTDIR' ? Object.assign(e, { code: 'ENOENT' }) : e; } }),
    t.mock.method(fs, 'lstatSync', (p, how) => { try { return lstat(p, how); } catch (e) { if (e.code === 'ENOTDIR' && how?.throwIfNoEntry === false) return undefined; throw e; } })];
  refuse(path.join(ws, 'file.txt', 'under', 'deeper'), { message: `${path.join(ws, 'file.txt', 'under', 'deeper')} cannot be reached. Choose a new or empty folder.` });
  for (const m of asWindows) m.mock.restore();
  assert.equal(fs.readFileSync(path.join(ws, 'file.txt'), 'utf8'), 'a file');
  const INSIDE = { message: 'The copy cannot go inside the site folder itself. Choose a new or empty folder outside the site.' };
  for (const dest of [path.join(ws, 'site'), path.join(ws, 'site', 'out'), path.join(ws, 'site', 'hollow'), path.join(ws, 'site', 'sub', 'new', 'deeper'), path.join(ws, 'full', '..', 'site', 'out')]) refuse(dest, INSIDE);
  refuse(ws, { message: `${ws} holds the site folder, so the copy cannot go there. Choose a new or empty folder somewhere else.` });
  refuse(path.dirname(ws), /holds the site folder, so the copy cannot go there\./);
  if (POSIX) {
    fs.symlinkSync(path.join(ws, 'site', 'hollow'), path.join(ws, 'door'));
    refuse(path.join(ws, 'door'), INSIDE);
    refuse(path.join(ws, 'door', 'new'), INSIDE);
    fs.symlinkSync(path.join(ws, 'nowhere'), path.join(ws, 'dangling'));
    refuse(path.join(ws, 'dangling'), /is not a folder\. Choose a new or empty folder\.$/);
  }
  assert.deepEqual(site.scan(ws, 'site'), before, 'no refusal left anything in the site');
  assert.deepEqual(fs.readdirSync(path.join(ws, 'full')), ['kept.txt']);
  assert.equal(fs.existsSync(path.join(ws, 'out')), false);
  // A site that cannot be scanned is not copied.
  assert.throws(() => site.exportTo(ws, 'site', path.join(ws, 'out'), { limits: { files: 1 } }), /more than 1 files/);
  assert.throws(() => site.exportTo(ws, 'nowhere', path.join(ws, 'out')), { message: 'There is no folder nowhere/ in this project yet.' });
  assert.equal(fs.existsSync(path.join(ws, 'out')), false);
});

test('a file that appears in the new folder during the copy is never overwritten', (t) => {
  const ws = workspace({ 'site/a.txt': 'from the site', 'site/b.txt': 'second' });
  const dest = path.join(ws, 'out');
  const mkdir = fs.mkdirSync;
  let planted = false;
  // The folder was new when it was checked. Something else writes a.txt into it before the copy does.
  t.mock.method(fs, 'mkdirSync', (...args) => {
    const made = mkdir.apply(fs, args);
    if (!planted) { planted = true; fs.writeFileSync(path.join(dest, 'a.txt'), 'already here'); }
    return made;
  });
  assert.throws(() => site.exportTo(ws, 'site', dest), { message: `The copy stopped at a.txt, which could not be written. Nothing was removed; look in ${dest}.` });
  assert.equal(planted, true);
  assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf8'), 'already here');
  assert.equal(fs.readFileSync(path.join(ws, 'site', 'a.txt'), 'utf8'), 'from the site');
});

test('a copy that is not the site as scanned is reported, and nothing is removed', (t) => {
  const ws = workspace({ 'site/a.txt': 'from the site', 'site/sub/b.txt': 'second' });
  const dest = path.join(ws, 'out');
  const write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (file, data, options) => write.call(fs, file, String(file).endsWith('b.txt') ? 'sEcond' : data, options));
  assert.throws(() => site.exportTo(ws, 'site', dest), { message: `The copy does not match the site. Nothing was removed; look in ${dest}.` });
  assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf8'), 'from the site');
  assert.equal(fs.readFileSync(path.join(dest, 'sub', 'b.txt'), 'utf8'), 'sEcond');
  assert.equal(fs.readFileSync(path.join(ws, 'site', 'sub', 'b.txt'), 'utf8'), 'second');
});

test('a site that does not have the expected hash is not copied, and no folder is made for it', () => {
  const ws = workspace({ 'site/index.html': '<p>approved</p>', 'site/sub/a.txt': 'a' });
  const index = path.join(ws, 'site', 'index.html'), dest = path.join(ws, 'made', 'out');
  const approved = site.scan(ws, 'site').sha;
  const REFUSED = { message: 'The files are not the ones that were approved. Nothing was copied.' };
  fs.writeFileSync(index, '<p>changed after the approval</p>');
  assert.throws(() => site.exportTo(ws, 'site', dest, { expect: approved }), REFUSED);
  // Any value but undefined is compared, so an approval that is missing copies nothing.
  for (const expect of [null, '', 0, false, EMPTY_SHA, [approved]]) assert.throws(() => site.exportTo(ws, 'site', dest, { expect }), REFUSED, JSON.stringify(expect));
  assert.equal(fs.existsSync(path.join(ws, 'made')), false, 'not even the folder above the copy was made');
  assert.equal(fs.readFileSync(index, 'utf8'), '<p>changed after the approval</p>');

  fs.writeFileSync(index, '<p>approved</p>');
  const got = site.exportTo(ws, 'site', dest, { expect: approved });
  assert.equal(got.sha, approved);
  assert.equal(got.files, 2);
  assert.equal(fs.readFileSync(path.join(dest, 'index.html'), 'utf8'), '<p>approved</p>');
});

test('the copy holds the bytes that were hashed, whatever happens to a file after the scan', (t) => {
  const ws = workspace({ 'site/a.txt': 'as scanned', 'site/sub/b.txt': 'second' });
  const dest = path.join(ws, 'out');
  const before = site.scan(ws, 'site');
  const mkdir = fs.mkdirSync;
  let rewritten = false;
  // The scan is over when the first folder of the copy is made. Something else rewrites a.txt then.
  t.mock.method(fs, 'mkdirSync', (...args) => {
    if (!rewritten) { rewritten = true; fs.writeFileSync(path.join(ws, 'site', 'a.txt'), 'rewritten after the scan'); }
    return mkdir.apply(fs, args);
  });
  const got = site.exportTo(ws, 'site', dest, { expect: before.sha });
  assert.equal(rewritten, true);
  assert.equal(got.sha, before.sha);
  assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf8'), 'as scanned');
  assert.equal(fs.readFileSync(path.join(dest, 'sub', 'b.txt'), 'utf8'), 'second');
  assert.equal(site.scan(ws, 'out').sha, before.sha);
});
