'use strict';
// M12 hardening: attacks on each boundary the threat model names, written as an attacker would try
// them. Each test names its threat (docs/dream-colony/THREAT_MODEL.md). These complement the
// milestone tests, which show the boundaries working for an honest caller.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const tools = require('../src/harness/tools');
const P = require('../src/harness/plugins');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');

const FIX = path.join(__dirname, 'fixtures', 'plugins');
const TALLY = path.join(P.CATALOG, 'text-tally');
const posixOnly = process.platform === 'win32' && 'POSIX file system features';

function tmp(t, prefix = 'harden-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('T2: a hard link in the workspace is never written through, and overwrites leave no old bytes', { skip: posixOnly }, t => {
  const ws = tmp(t), outside = tmp(t);
  const target = path.join(outside, 'precious.txt');
  fs.writeFileSync(target, 'do not change me');
  fs.linkSync(target, path.join(ws, 'alias.txt'));
  assert.throws(() => tools.run('write_file', { path: 'alias.txt', content: 'gotcha' }, ws), /hard link.*not changed/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'do not change me', 'the file outside is untouched, not even truncated');
  assert.equal(tools.run('read_file', { path: 'alias.txt' }, ws), 'do not change me', 'reading a linked file is allowed');
  fs.writeFileSync(path.join(ws, 'plain.txt'), 'a much longer first version');
  assert.equal(tools.run('write_file', { path: 'plain.txt', content: 'short' }, ws), 'Wrote 5 bytes to plain.txt.');
  assert.equal(fs.readFileSync(path.join(ws, 'plain.txt'), 'utf8'), 'short');
  assert.equal(tools.run('write_file', { path: 'fresh/new.txt', content: 'new' }, ws), 'Wrote 3 bytes to fresh/new.txt.');
});

test('T2: a named pipe in the workspace cannot hang a file tool', { skip: posixOnly, timeout: 10000 }, t => {
  const ws = tmp(t);
  execFileSync('mkfifo', [path.join(ws, 'pipe')]);
  fs.writeFileSync(path.join(ws, 'note.txt'), 'findme');
  const t0 = Date.now();
  assert.throws(() => tools.run('read_file', { path: 'pipe' }, ws), /not a file/);
  assert.throws(() => tools.run('write_file', { path: 'pipe', content: 'x' }, ws), /not a file/);
  assert.match(tools.run('search_files', { query: 'findme' }, ws), /^note\.txt:1: findme$/);
  assert.match(tools.run('list_files', {}, ws), /note\.txt\npipe/);
  assert.ok(Date.now() - t0 < 2000, 'answered at once');
});

test('T2: path forms from other systems, devices and links part way down are all refused', { skip: posixOnly }, t => {
  const ws = tmp(t), outside = tmp(t);
  fs.mkdirSync(path.join(ws, 'sub'));
  fs.writeFileSync(path.join(ws, 'notes.txt'), 'x');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside');
  fs.symlinkSync(outside, path.join(ws, 'sub', 'link'));
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(ws, 'sub', 'file-link'));
  const attempts = ['..\\x', 'a\\..\\..\\x', '\\\\server\\share\\x', '//server/share/x', '\\\\?\\C:\\x', 'C:x', 'c:/x',
    'notes.txt::$DATA', 'notes.txt:stream', 'CON', 'aux.txt', 'nul.md', 'com1', 'LPT9.log', 'x.', 'x ', 'sub/x.', 'a/./../..',
    'sub/link/secret.txt', 'sub/link', 'sub/file-link', 'a'.repeat(401), 'a\u0000b', 'a\nb', 'a\tb', 'que?.txt', 'a|b', '<a>', '"a"'];
  for (const p of attempts) {
    for (const name of ['read_file', 'write_file']) {
      assert.throws(() => tools.run(name, { path: p, content: 'x' }, ws), Error, `${name} ${JSON.stringify(p)}`);
    }
  }
  assert.deepEqual(fs.readdirSync(outside), ['secret.txt'], 'nothing was written outside');
  assert.equal(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'outside');
  assert.throws(() => tools.run('list_files', { path: 'sub/link' }, ws), /Symbolic links/);
  assert.doesNotMatch(tools.run('search_files', { query: 'outside' }, ws), /secret/, 'search never follows a link');
});

test('T5: common key shapes are masked before a model or the record sees them', t => {
  const ws = tmp(t);
  const keys = ['sk-ant-api03-' + 'A1b2C3d4'.repeat(6), 'sk-proj-' + 'Z9'.repeat(16), 'github_pat_' + '11ABCDEFG0'.repeat(5),
    'ghp_' + 'a1B2c3D4e5'.repeat(4), 'glpat-' + 'xY_z'.repeat(6), 'sk_live_' + '4eC39HqLyjWDarjtT1zdp7dc'.slice(0, 24),
    'rk_test_' + 'q'.repeat(20), 'hf_' + 'AbCdEfGhIj'.repeat(4), 'npm_' + 'a1b2c3d4e5f6'.repeat(3), 'AKIAIOSFODNN7EXAMPLE',
    'xoxb-123456789012-abcdefghij', 'AIza' + 'S'.repeat(35)];
  const pem = '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----';
  fs.writeFileSync(path.join(ws, 'env.txt'), keys.map((k, i) => `KEY${i}=${k}`).join('\n') + '\n' + pem + '\n');
  const out = tools.run('read_file', { path: 'env.txt' }, ws);
  for (const k of keys) assert.ok(!out.includes(k), `masked: ${k.slice(0, 12)}…`);
  assert.ok(!out.includes('b3BlbnNzaC1rZXktdjEAAAAA'), 'the private key body is masked');
  assert.equal(out.match(/\[redacted secret\]/g).length, keys.length + 1);
  assert.match(tools.run('search_files', { query: 'KEY3' }, ws), /^env\.txt:4: KEY3=\[redacted secret\]$/);
  assert.equal(tools.redact('a plain sentence with sk_ and hf_ in it'), 'a plain sentence with sk_ and hf_ in it', 'short look-alikes stay');
});

// A minimal module, section by section, so the module reader can be tried on shapes no assembler
// would emit by default. inspectWasm only reads sections; nothing here is compiled.
function wasm(sections) {
  const u32 = (n) => { const out = []; do { let b = n & 0x7f; n = Math.floor(n / 128); if (n) b |= 0x80; out.push(b); } while (n); return out; };
  const name = (s) => [...u32(Buffer.byteLength(s)), ...Buffer.from(s)];
  const body = [];
  for (const [id, bytes] of sections) body.push(id, ...u32(bytes.length), ...bytes);
  return Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...body]);
}
const ABI = ['alloc', 'run', 'out_ptr', 'out_len'];
const exportsOf = (memoryKind = 2, extra = []) => [7, [ABI.length + 1 + extra.length, ...ABI.flatMap((n, i) => [Buffer.byteLength(n), ...Buffer.from(n), 0, i]),
  6, ...Buffer.from('memory'), memoryKind, 0, ...extra.flat()]];

test('T14: the module reader refuses memories and exports an engine would otherwise accept', () => {
  const ok = wasm([[5, [1, 1, 1, 2]], exportsOf()]);
  assert.deepEqual(P.inspectWasm(ok), { maxPages: 2 }, 'a well-formed module passes');
  const cases = [
    [wasm([[5, [2, 1, 1, 2, 1, 1, 2]], exportsOf()]), /exactly one memory/, 'two memories in one section'],
    [wasm([[5, [1, 1, 1, 2]], [5, [1, 1, 1, 2]], exportsOf()]), /exactly one memory/, 'two memory sections'],
    [wasm([exportsOf()]), /exactly one memory/, 'no memory'],
    [wasm([[5, [1, 0, 1]], exportsOf()]), /no maximum/, 'unbounded memory'],
    [wasm([[5, [1, 3, 1, 2]], exportsOf()]), /shared or 64-bit/, 'shared memory'],
    [wasm([[5, [1, 5, 1, 2]], exportsOf()]), /shared or 64-bit/, '64-bit memory'],
    [wasm([[5, [1, 1, 1, 0x81, 0x02]], exportsOf()]), /past 16384 KB/, 'a maximum of 257 pages'],
    [wasm([[5, [1, 1, 1, 2]], exportsOf(0)]), /export its memory/, '"memory" exported as a function'],
    [wasm([[2, [1, 1, 0x61, 1, 0x62, 0, 0]], [5, [1, 1, 1, 2]], exportsOf()]), /imports/, 'one function import'],
    [wasm([[5, [1, 1, 1, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f]], exportsOf()]), /malformed number/, 'a number longer than 5 bytes'],
    [Buffer.concat([wasm([[5, [1, 1, 1, 2]]]), Buffer.from([7, 0xff, 0x01, 1])]), /cut short/, 'a section longer than the file'],
    [wasm([[5, [1, 1, 1, 2]], [7, [1, 50, 0x61]]]), /cut short/, 'an export name longer than its section'],
    [Buffer.from([0, 0x61, 0x73, 0x6d, 2, 0, 0, 0]), /version 1/, 'another binary version'],
  ];
  for (const [bytes, re, what] of cases) assert.throws(() => P.inspectWasm(bytes), re, what);
});

function pluginWorld(t) {
  const dir = tmp(t, 'harden-plugins-');
  const h = new Harness(path.join(dir, 'colony'));
  const r = new Runner(h);
  r.start();
  t.after(() => { if (h.db.isOpen) { r.close(); h.close(); } });
  let v = 1;
  const installHostile = (name, timeoutMs = 3000) => {
    const files = P.readPackage(TALLY);
    const m = JSON.parse(files.get(P.MANIFEST));
    m.version = `1.0.${v++}`;
    m.contributes.tools[0].timeoutMs = timeoutMs;
    files.set(P.MANIFEST, Buffer.from(JSON.stringify(m)));
    files.set('tally.wasm', fs.readFileSync(path.join(FIX, name + '.wasm')));
    files.delete('tally.wat');
    h.plugins.install(files, { digest: P.digestOf(files), source: 'folder' });
  };
  return { h, installHostile };
}

test('T14: hostile WebAssembly at run time is stopped, refused or contained, and the colony carries on', async (t) => {
  const { h, installHostile } = pluginWorld(t);
  installHostile('startspin', 400);
  let t0 = Date.now();
  await assert.rejects(h.plugins.tryTool('text-tally', 'tally', 'x'), (e) => e.outcome === 'timeout');
  assert.ok(Date.now() - t0 < 5000, 'a start function that spins is stopped at the limit');
  installHostile('grow');
  await assert.rejects(h.plugins.tryTool('text-tally', 'tally', 'x'), /reported failure \(9\)/, 'growing past the declared maximum is refused by the engine');
  installHostile('recurse');
  t0 = Date.now();
  await assert.rejects(h.plugins.tryTool('text-tally', 'tally', 'x'), (e) => e.outcome === 'error' && /stack/i.test(e.message));
  assert.ok(Date.now() - t0 < 5000);
  installHostile('bigout');
  await assert.rejects(h.plugins.tryTool('text-tally', 'tally', 'x'), /larger than/);
  assert.equal(h.plugins.live.size, 0, 'no host process is left behind');
  const files = P.readPackage(TALLY);
  h.plugins.install(files, { digest: P.digestOf(files), source: 'catalog' });
  assert.equal((await h.plugins.tryTool('text-tally', 'tally', 'one two')).text, 'lines 1, words 2, bytes 7', 'an honest plugin still runs afterwards');
});

test('T14: the plugin host refuses to run with any permission wider than reading itself', () => {
  const input = JSON.stringify({ wasm: fs.readFileSync(path.join(TALLY, 'tally.wasm')).toString('base64'), input: '', outMax: 100 });
  const env = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};
  const run = (extra, more = {}) => spawnSync(process.execPath, ['--permission', `--allow-fs-read=${P.HOST}`, ...extra, P.HOST], { input, encoding: 'utf8', env: { ...env, ...more } });
  assert.equal(run([]).status, 0, 'the launch the harness makes runs');
  for (const extra of [['--allow-fs-write=*'], ['--allow-fs-read=*'], [`--allow-fs-read=${os.tmpdir()}`], ['--allow-child-process'], ['--allow-worker'], ['--allow-addons'], ['--allow-wasi']]) {
    const r = run(extra);
    assert.equal(r.status, 3, `${extra} → ${r.stdout}`);
    assert.equal(JSON.parse(r.stdout.trim()).isolation, false);
  }
  const viaEnv = run([], { NODE_OPTIONS: '--allow-addons' });
  assert.equal(viaEnv.status, 3, 'a grant slipped in through NODE_OPTIONS is refused too');
});
