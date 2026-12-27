'use strict';
// M13 release checks: versions agree, the licence audit refuses what must not ship, the notice
// file follows the lockfile, manifests are compared file by file, and the release archive is the
// same bytes whatever the files' times, owners or the umask they were made under. The Windows ZIP
// is made from a small folder that the real packager assembles, and read back byte by byte.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { execFileSync, spawnSync } = require('node:child_process');
const rc = require('../scripts/release-check');
const { writeZip } = require('../scripts/zip');
const { assemblePortable } = require('../scripts/package-win');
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
  assert.ok(real.rows.length > 10);
  assert.deepStrictEqual(real.rows.filter(r=>!r.dev),[{name:'ws',version:'8.23.4',license:'MIT',dev:false}]);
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

// A made Windows portable folder: small files, a real checksum file, no Electron.
function windowsFolder(t, parent, own = {}) {
  const base = path.join(tmp(t), parent);
  const put = (rel, data) => { const f = path.join(base, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  const PE = Buffer.alloc(70); PE.writeUInt16LE(0x5a4d); PE.writeUInt32LE(64, 60); PE.writeUInt32LE(0x4550, 64); PE.writeUInt16LE(0x8664, 68);
  put('electron/electron.exe', PE);
  put('electron/icudtl.dat', crypto.createHash('sha512').update('does not get smaller').digest());
  put('electron/locales/en-US.pak', 'word '.repeat(5000));
  put('electron/empty.bin', '');
  put('electron/version', '45.6.1');
  put('project/package.json', JSON.stringify({ name: 'liminal-test', version: '0.2.0', main: 'src/desktop/main.js', devDependencies: { electron: '45.6.1' } }));
  put('project/package-lock.json', JSON.stringify({ packages: { 'node_modules/electron': { version: '45.6.1' } } }));
  for (const f of ['src/core/shift.js', 'src/harness/index.js', 'src/harness/worker-cli.js', 'src/plugins/demo/liminal-plugin.json', 'src/desktop/main.js', 'src/desktop/preload.js', 'src/ui/index.html', 'scripts/smoke-windows.ps1', 'docs/M6-packaging.md']) put('project/' + f, own[f] ?? 'made: ' + f);
  return assemblePortable({ projectRoot: path.join(base, 'project'), electronDist: path.join(base, 'electron'), output: path.join(base, 'Pkg-win-x64'), arch: 'x64' }).output;
}

// Reads a ZIP by its list at the end, and holds every file's own header against its line there.
function readZip(file) {
  const b = fs.readFileSync(file), end = b.length - 22, found = new Map(), order = [];
  assert.strictEqual(b.readUInt32LE(end), 0x06054b50, 'the end record is the last thing in the file');
  const count = b.readUInt16LE(end + 10);
  assert.strictEqual(b.readUInt16LE(end + 8), count);
  let at = b.readUInt32LE(end + 16), next = 0;
  assert.strictEqual(at + b.readUInt32LE(end + 12), end);
  const start = at;
  for (let i = 0; i < count; i++) {
    assert.strictEqual(b.readUInt32LE(at), 0x02014b50);
    const size = b.readUInt16LE(at + 28), name = b.toString('latin1', at + 46, at + 46 + size), local = b.readUInt32LE(at + 42);
    assert.strictEqual(b.readUInt32LE(at + 30), 0, 'no extra field and no comment');
    assert.strictEqual(b.readUInt32LE(at + 38), 0, 'no owner or mode');
    assert.strictEqual(local, next, 'the files follow each other with nothing between them');
    assert.strictEqual(b.readUInt32LE(local), 0x04034b50);
    assert.deepStrictEqual(b.subarray(local + 4, local + 30), b.subarray(at + 6, at + 32), 'both headers say the same of ' + name);
    assert.strictEqual(b.toString('latin1', local + 30, local + 30 + size), name);
    const method = b.readUInt16LE(at + 10), packed = b.readUInt32LE(at + 20), body = b.subarray(local + 30 + size, local + 30 + size + packed);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.ok(method === 8 || method === 0);
    assert.strictEqual(data.length, b.readUInt32LE(at + 24));
    assert.strictEqual(zlib.crc32(data), b.readUInt32LE(at + 16), 'the checksum of ' + name);
    found.set(name, { data, method, date: b.readUInt16LE(at + 14), time: b.readUInt16LE(at + 12) });
    order.push(name);
    next = local + 30 + size + packed;
    at += 46 + size;
  }
  assert.strictEqual(next, start);
  return { found, order };
}

test('M13: the Windows ZIP is the same bytes whatever the file times, and holds the folder exactly', async (t) => {
  const one = windowsFolder(t, 'one'), two = windowsFolder(t, 'two');
  const later = new Date(Date.now() + 86400e3), names = [];
  const walk = (dir, prefix) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) e.isDirectory() ? walk(path.join(dir, e.name), prefix + e.name + '/') : names.push(prefix + e.name); };
  walk(two, '');
  for (const f of names) fs.utimesSync(path.join(two, ...f.split('/')), later, later);
  const epoch = Date.UTC(2026, 11, 23, 13, 45, 31) / 1000;
  const a = await rc.archive(one, epoch), b = await rc.archive(two, epoch);
  assert.strictEqual(a.archive, fs.realpathSync(one) + '.zip');
  assert.strictEqual(a.sha256, b.sha256);
  assert.strictEqual(sha(a.archive), a.sha256);
  assert.strictEqual(a.bytes, fs.statSync(a.archive).size);
  const { found, order } = readZip(a.archive);
  assert.deepStrictEqual(order, names.sort().map((n) => 'Pkg-win-x64/' + n), 'one folder, sorted names, the checksum file too');
  for (const n of names) assert.ok(found.get('Pkg-win-x64/' + n).data.equals(fs.readFileSync(path.join(one, ...n.split('/')))), n);
  for (const f of found.values()) assert.deepStrictEqual([f.date, f.time], [(46 << 9) | (12 << 5) | 23, (13 << 11) | (45 << 5) | 15]);
  assert.strictEqual(found.get('Pkg-win-x64/locales/en-US.pak').method, 8, 'text is compressed');
  assert.strictEqual(found.get('Pkg-win-x64/icudtl.dat').method, 0, 'a file that would grow is stored as it is');
  await assert.rejects(rc.archive(one, epoch), /Pkg-win-x64\.zip already exists/);
  fs.rmSync(b.archive);
  assert.notStrictEqual((await rc.archive(two, epoch + 2)).sha256, a.sha256, 'the fixed time is part of the archive');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(two)).sort(), ['Pkg-win-x64', 'Pkg-win-x64.zip', 'electron', 'project'], 'nothing half-made is left');
});

test('M13: a Windows folder that was changed after it was made is not archived', async (t) => {
  const dir = windowsFolder(t, 'one'), left = () => fs.readdirSync(path.dirname(dir)).filter((n) => n.startsWith('Pkg')).sort();
  fs.appendFileSync(path.join(dir, 'locales', 'en-US.pak'), '!');
  await assert.rejects(rc.archive(dir, 1700000000), /did not match: locales\/en-US\.pak/);
  fs.writeFileSync(path.join(dir, 'locales', 'en-US.pak'), 'word '.repeat(5000));
  fs.writeFileSync(path.join(dir, 'added.txt'), 'x');
  await assert.rejects(rc.archive(dir, 1700000000), /missing or unexpected files/);
  fs.rmSync(path.join(dir, 'added.txt'));
  assert.deepStrictEqual(left(), ['Pkg-win-x64']);
  await assert.rejects(rc.archive(dir, 300000000), /between 1980 and 2107/);
  assert.deepStrictEqual(left(), ['Pkg-win-x64']);
  await rc.archive(dir, 1700000000);
  assert.deepStrictEqual(left(), ['Pkg-win-x64', 'Pkg-win-x64.zip']);
});

test('M13: the ZIP writer refuses a name that could land outside its folder, or land twice', (t) => {
  const root = tmp(t), out = path.join(root, 'x.zip');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  const write = (files, folder = 'Pkg') => writeZip({ out, root, folder, files, epoch: 1700000000 });
  for (const bad of [['../a.txt'], ['/a.txt'], ['b\\a.txt'], ['C:a.txt'], ['./a.txt'], [''], ['a.txt', 'A.TXT']]) assert.throws(() => write(bad), /unsafe or repeated name/, JSON.stringify(bad));
  assert.throws(() => write(['a.txt'], '..'), /unsafe or repeated name/);
  assert.throws(() => write([]), /between 1 and 65,534 files/);
  assert.throws(() => write(Array(65535).fill('a.txt')), /between 1 and 65,534 files/);
  fs.writeFileSync(out + '.part', 'somebody else is writing this');
  assert.throws(() => write(['a.txt']), /EEXIST/);
  assert.strictEqual(fs.readFileSync(out + '.part', 'utf8'), 'somebody else is writing this');
  fs.rmSync(out + '.part');
  assert.deepStrictEqual(fs.readdirSync(root), ['a.txt']);
  write(['a.txt']);
  assert.deepStrictEqual(readZip(out).order, ['Pkg/a.txt']);
});

test('M13: a package made from a checkout that rewrote line ends is named, file by file', (t) => {
  const said = (own) => rc.lineEnds(windowsFolder(t, 'one', own));
  assert.deepStrictEqual(said({}), [], 'the command files that the packager writes keep their Windows line ends and are not named');
  assert.deepStrictEqual(said({ 'src/core/shift.js': 'a\nb\r' }), [], 'one carriage return is not a Windows line end');
  assert.deepStrictEqual(said({ 'src/ui/index.html': Buffer.from('\0a\r\nb') }), [], 'a file that is not text is left alone');
  const one = said({ 'src/core/shift.js': 'a\r\nb\n' });
  assert.strictEqual(one.length, 1);
  assert.match(one[0], /than the commit in resources\/app\/src\/core\/shift\.js, so .* fresh clone\.$/);
  assert.match(said({ 'docs/M6-packaging.md': 'a\r\n', 'scripts/smoke-windows.ps1': 'b\r\n' })[0], /in PORTABLE-READ-ME\.md, smoke-windows\.ps1, so/);
  const five = Object.fromEntries(['src/core/shift.js', 'src/desktop/main.js', 'src/desktop/preload.js', 'src/harness/index.js', 'src/ui/index.html'].map((f) => [f, 'x\r\n']));
  assert.match(said(five)[0], /core\/shift\.js, .*main\.js, .*preload\.js and 2 more, so/);
  assert.deepStrictEqual(rc.lineEnds(tmp(t)), [], 'a folder with no checksum file has nothing to name');
});

test('M13: archiving a folder from the command line fails when line ends were rewritten, and still makes the ZIP', (t) => {
  const run = (own) => {
    const dir = windowsFolder(t, 'one', own);
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'release-check.js'), 'archive', dir], { env: { ...process.env, SOURCE_DATE_EPOCH: '1700000000' }, encoding: 'utf8' });
    const said = JSON.parse(r.stdout);
    assert.strictEqual(said.sha256, sha(dir + '.zip'));
    return [r.status, said.problems.length];
  };
  assert.deepStrictEqual(run({}), [0, 0]);
  assert.deepStrictEqual(run({ 'src/core/shift.js': 'a\r\n' }), [1, 1]);
});

test('M13: the package made twice names a missing licence and rewritten line ends', { skip: process.platform !== 'linux' && 'makes the Linux package' }, async (t) => {
  const root = tmp(t), dist = 'node_modules/electron/dist/', set = process.env.SOURCE_DATE_EPOCH;
  const put = (rel, data = 'made\n', mode = 0o644) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); fs.chmodSync(f, mode); };
  const elf = Buffer.alloc(64); elf.writeUInt32BE(0x7f454c46); elf[4] = 2; elf[5] = 1; elf.writeUInt16LE({ x64: 0x3e, arm64: 0xb7 }[process.arch], 18);
  put(dist + 'electron', elf, 0o755);
  for (const f of ['chrome-sandbox', 'chrome_crashpad_handler']) put(dist + f, 'made', 0o755);
  for (const f of ['LICENSE', 'LICENSES.chromium.html', 'icudtl.dat']) put(dist + f, 'made\r\n');
  put(dist + 'version', '45.6.1\n');
  put('package.json', JSON.stringify({ name: 'liminal-test', version: '0.2.0', main: 'src/desktop/main.js', devDependencies: { electron: '45.6.1' } }));
  put('package-lock.json', JSON.stringify({ packages: { 'node_modules/electron': { version: '45.6.1' } } }));
  for (const f of ['LICENSE', 'scripts/liminal_pi.py', 'docs/RASPBERRY-PI.md', 'src/core/shift.js', 'src/harness/index.js', 'src/harness/worker-cli.js', 'src/plugins/demo/liminal-plugin.json', 'src/desktop/main.js', 'src/desktop/preload.js', 'src/ui/index.html']) put(f);
  process.env.SOURCE_DATE_EPOCH = '1700000000';
  try {
    assert.deepStrictEqual((await rc.repro(root)).problems, [], "Electron's own files may have any line ends");
    put('src/core/shift.js', 'made\r\n');
    fs.rmSync(path.join(root, dist, 'LICENSES.chromium.html'));
    const { problems } = await rc.repro(root);
    assert.strictEqual(problems.length, 2);
    assert.match(problems[0], /no LICENSES\.chromium\.html/);
    assert.match(problems[1], /in resources\/app\/src\/core\/shift\.js, so/);
  } finally { if (set === undefined) delete process.env.SOURCE_DATE_EPOCH; else process.env.SOURCE_DATE_EPOCH = set; }
});

test('M13: every checkout gets the committed line ends, also with the settings Git for Windows installs', (t) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const dir = tmp(t), git = (...args) => execFileSync('git', ['-C', dir, '-c', 'core.autocrlf=true', '-c', 'core.eol=crlf', '-c', 'core.safecrlf=false', ...args], { env, encoding: 'utf8' });
  git('init', '-q');
  assert.strictEqual(fs.realpathSync.native(git('rev-parse', '--show-toplevel').trim()), fs.realpathSync.native(dir));
  const files = { 'src/a.js': 'one\ntwo\n', 'docs/b.md': 'one\ntwo\n', 'smoke.ps1': 'one\ntwo\n', LICENSE: 'one\ntwo\n', 'Start.cmd': 'one\ntwo\n', 'p.png': 'one\r\ntwo\n', 'q.wasm': 'one\r\ntwo\n' };
  const put = (rel, data) => { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  const again = () => { for (const f of Object.keys(files)) fs.rmSync(path.join(dir, ...f.split('/'))); git('checkout', '-q', '--', '.'); return Object.fromEntries(Object.keys(files).map((f) => [f, fs.readFileSync(path.join(dir, ...f.split('/')), 'utf8')])); };
  for (const [f, data] of Object.entries(files)) put(f, data);
  git('add', '.');
  assert.strictEqual(again()['src/a.js'], 'one\r\ntwo\r\n', 'without the file this checkout rewrites text, so the test below proves something');
  put('.gitattributes', fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8'));
  for (const [f, data] of Object.entries(files)) put(f, data);
  git('add', '--renormalize', '.');
  assert.deepStrictEqual(again(), { ...files, 'Start.cmd': 'one\r\ntwo\r\n' });
});
