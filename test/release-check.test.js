'use strict';
// M13 release checks: versions agree, the licence audit refuses what must not ship, the notice
// file follows the lockfile, manifests are compared file by file, and the release archive is the
// same bytes whatever the files' times, owners or the umask they were made under.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const rc = require('../scripts/release-check');
const { removeLater } = require('./tempdir');

const ROOT = path.resolve(__dirname, '..');
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-release-')); removeLater(d); return d; };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

test('M13: package.json, the lockfile and the build status name one version, and a mismatch is reported', (t) => {
  assert.deepStrictEqual(rc.versions().problems, []);
  const d = tmp(t);
  fs.mkdirSync(path.join(d, 'docs'));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version: '1.2.3' }));
  fs.writeFileSync(path.join(d, 'package-lock.json'), JSON.stringify({ version: '1.2.3', packages: { '': { version: '1.2.2' } } }));
  fs.writeFileSync(path.join(d, 'docs', 'BUILD_STATUS.md'), '# Build status\n\n## v1.2.3 · x\n');
  assert.deepStrictEqual(rc.versions(d).problems, ['package-lock.json packages[""] says 1.2.2, package.json says 1.2.3.']);
});

test('M13: the licence audit passes the real lockfile and refuses a shipped package, a copyleft licence and a missing one', () => {
  const real = rc.auditLock(JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')));
  assert.deepStrictEqual(real.problems, []);
  assert.ok(real.rows.length > 10 && real.rows.every(r => r.dev));
  const { problems } = rc.auditLock({ packages: { '': {}, 'node_modules/ok': { version: '1.0.0', license: 'MIT', dev: true },
    'node_modules/shipped': { version: '2.0.0', license: 'MIT' }, 'node_modules/copyleft': { version: '3.0.0', license: 'GPL-3.0-only', dev: true },
    'node_modules/a/node_modules/bare': { version: '4.0.0', dev: true } } });
  assert.strictEqual(problems.length, 3, problems.join('\n'));
  assert.match(problems.join('\n'), /shipped 2\.0\.0 would ship/);
  assert.match(problems.join('\n'), /copyleft 3\.0\.0 is under GPL-3\.0-only/);
  assert.match(problems.join('\n'), /a > bare 4\.0\.0 names no licence/);
});

test('M13: docs/THIRD_PARTY_LICENSES.md matches the lockfile', () => {
  assert.deepStrictEqual(rc.licenses().problems, []);
});

test('M13: the notice still matches after a Windows checkout turns its line endings into CRLF, and a real change is caught', (t) => {
  const d = tmp(t);
  fs.mkdirSync(path.join(d, 'docs'));
  fs.copyFileSync(path.join(ROOT, 'package-lock.json'), path.join(d, 'package-lock.json'));
  const doc = path.join(d, 'docs', 'THIRD_PARTY_LICENSES.md');
  const lf = fs.readFileSync(path.join(ROOT, 'docs', 'THIRD_PARTY_LICENSES.md'), 'utf8').replace(/\r\n/g, '\n');
  fs.writeFileSync(doc, lf.replace(/\n/g, '\r\n'));
  assert.deepStrictEqual(rc.licenses(d).problems, []);
  fs.writeFileSync(doc, lf.replace('| MIT |', '| ISC |'));
  assert.match(rc.licenses(d).problems.join('\n'), /does not match the lockfile/);
});

test('M13: manifests are compared file by file', () => {
  const base = { format: 1, platform: 'linux', arch: 'x64', appVersion: '1', electronVersion: '45', files: [
    { file: 'a', bytes: 1, sha256: 'x'.repeat(64), executable: false }, { file: 'b', bytes: 2, sha256: 'y'.repeat(64), executable: true }] };
  const copy = () => JSON.parse(JSON.stringify(base));
  assert.deepStrictEqual(rc.compareManifests(base, copy()), []);
  const changed = copy(); changed.files[1].executable = false; changed.files.push({ file: 'c', bytes: 0, sha256: 'z'.repeat(64), executable: false });
  changed.appVersion = '2';
  assert.deepStrictEqual(rc.compareManifests(base, changed), ['appVersion: 1 / 2', 'differs: b', 'only in the second: c']);
});

test('M13: the release archive is the same bytes whatever the file times, owners or umask', { skip: process.platform !== 'linux' && 'GNU tar on Linux' }, async (t) => {
  const d = tmp(t);
  const make = (where, mask) => {
    const old = process.umask(mask);
    try {
      const root = path.join(d, where, 'Pkg');
      fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
      fs.writeFileSync(path.join(root, 'b.txt'), 'second');
      fs.writeFileSync(path.join(root, 'a.txt'), 'first');
      fs.writeFileSync(path.join(root, 'sub', 'run'), '#!/bin/sh\n', { mode: 0o777 });
      fs.chmodSync(path.join(root, 'sub', 'run'), 0o777 & ~mask);
      return root;
    } finally { process.umask(old); }
  };
  const one = make('one', 0o022), two = make('two', 0o002);
  const later = new Date(Date.now() + 86400e3);
  for (const f of ['b.txt', 'sub/run', 'sub', '']) fs.utimesSync(path.join(two, f), later, later);
  const a = await rc.archive(one, 1700000000), b = await rc.archive(two, 1700000000);
  assert.strictEqual(a.sha256, b.sha256);
  assert.strictEqual(sha(a.archive), a.sha256);
  await assert.rejects(rc.archive(one, 1700000000), /already exists/);
  fs.rmSync(b.archive);
  const c = await rc.archive(two, 1700000001);
  assert.notStrictEqual(c.sha256, a.sha256, 'the fixed time is part of the archive');
});
