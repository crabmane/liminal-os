'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { Readable } = require('node:stream');
const { writeVault, readVault, peekVault, CHANGED, DAMAGED, CHUNK } = require('../src/core/vault');
const { tempDir } = require('./tempdir');

const PASS = 'correct horse battery';
const META = { made: '2026-12-29T00:00:00.000Z', app: '1.2.3', world: 'Secret Garden' };
const big = randomBytes(CHUNK * 2 + 100);
const entry = (name, data) => ({ name, size: data.length, open: () => data });
const sample = () => [entry('big.bin', big), entry('empty', Buffer.alloc(0)), { name: 'dir/é.txt', size: 5, open: () => Readable.from([Buffer.from('hel'), Buffer.from('lo')]) }];
async function make(options = {}, entries = sample()) {
  const dir = tempDir('vault-'), file = path.join(dir, 'x.liminalbackup');
  const written = await writeVault(file, entries, { meta: META, ...options });
  return { dir, file, written };
}
// Reads everything, closing the handle whether or not it passes.
async function open(file, options) {
  const vault = await readVault(file, options);
  try {
    const got = {};
    await vault.verify();
    for (const e of vault.entries) got[e.name] = await vault.extract(e.name);
    return { vault, got };
  } finally { await vault.close(); }
}
const changed = (file, at, edit = (b) => { b[at] ^= 1; return b; }) => {
  const copy = file + '.bad';
  fs.writeFileSync(copy, edit(Buffer.from(fs.readFileSync(file))));
  return copy;
};
const lead = (file) => { const b = fs.readFileSync(file); return 17 + 4 + b.readUInt32BE(17); };

for (const sealed of [false, true]) {
  const passphrase = sealed ? PASS : null, sentence = sealed ? CHANGED : DAMAGED;
  test(`${sealed ? 'sealed' : 'unsealed'}: every byte comes back, over several chunks`, async () => {
    const { file, written } = await make({ passphrase });
    const { vault, got } = await open(file, { passphrase });
    assert.ok(got['big.bin'].equals(big));
    assert.equal(got.empty.length, 0);
    assert.equal(got['dir/é.txt'].toString(), 'hello');
    assert.deepEqual(vault.meta, META);
    assert.equal(vault.entries[0].sha256, createHash('sha256').update(big).digest('hex'));
    assert.equal(written.entries, 3);
    assert.equal(written.bytes, fs.statSync(file).size);
    assert.equal(written.sha256, createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  });
  test(`${sealed ? 'sealed' : 'unsealed'}: a cut, changed or reordered file is refused`, async () => {
    const { file } = await make({ passphrase });
    const start = lead(file), step = CHUNK + (sealed ? 16 : 32), size = fs.statSync(file).size;
    for (const length of [start, start + 10, start + step, start + 2 * step, size - 1])
      await assert.rejects(open(changed(file, 0, (b) => b.subarray(0, length)), { passphrase }), { message: sentence }, `cut at ${length}`);
    // A byte of the header's time, of a chunk, and of a chunk's tag or hash.
    for (const at of [fs.readFileSync(file).indexOf('2026-12-29'), start + 500, start + step - 1, size - 1])
      await assert.rejects(open(changed(file, at), { passphrase }), { message: sentence }, `byte ${at}`);
    const swapped = changed(file, 0, (b) => Buffer.concat([b.subarray(0, start), b.subarray(start + step, start + 2 * step), b.subarray(start, start + step), b.subarray(start + 2 * step)]));
    await assert.rejects(open(swapped, { passphrase }), { message: sentence });
    await assert.rejects(open(changed(file, 0, (b) => Buffer.concat([b, Buffer.from('x')])), { passphrase }), { message: sentence });
  });
}
test('a sealed file shows only that it is sealed, when and by which version', async () => {
  const { file } = await make({ passphrase: PASS });
  const raw = fs.readFileSync(file);
  assert.equal(raw.includes('Secret Garden'), false);
  assert.equal(raw.includes('big.bin'), false);
  assert.deepEqual(await peekVault(file), { sealed: true, made: META.made, app: META.app });
});
test('a wrong or missing passphrase, and a short one, are refused without repeating it', async () => {
  const { file, dir } = await make({ passphrase: PASS });
  await assert.rejects(readVault(file, { passphrase: 'correct horse batterz' }), { message: CHANGED });
  await assert.rejects(readVault(file), { code: 'PASSPHRASE' });
  for (const passphrase of ['', 'eleven char'])
    await assert.rejects(writeVault(path.join(dir, 'y'), sample(), { passphrase }), (e) => /12 characters/.test(e.message));
  // The same letters typed in another Unicode form open it.
  const other = path.join(dir, 'z');
  await writeVault(other, [], { passphrase: 'ｃａｆé-passphrase' });
  await (await readVault(other, { passphrase: 'café-passphrase' })).close();
});
test('bad names, repeated names, a wrong size and the size limit leave nothing behind', async () => {
  const dir = tempDir('vault-'), file = path.join(dir, 'x');
  const one = Buffer.from('a');
  for (const name of ['../a', '/a', 'C:/a', 'a\\b', 'a\nb', 'a//b', 'x'.repeat(401)])
    await assert.rejects(writeVault(file, [entry(name, one)]), /not allowed/, JSON.stringify(name));
  for (const pair of [['A.txt', 'a.txt'], ['é', 'e\u0301']])
    await assert.rejects(writeVault(file, pair.map((n) => entry(n, one))), /same name/);
  await assert.rejects(writeVault(file, [{ name: 'a', size: 2, open: () => one }]), /changed size/);
  await assert.rejects(writeVault(file, [entry('a', big)], { limitBytes: 1000 }), /size limit/);
  assert.deepEqual(fs.readdirSync(dir), []);
});
test('an existing file is never replaced', async () => {
  const { file, dir } = await make();
  const before = fs.readFileSync(file);
  await assert.rejects(writeVault(file, []), /Nothing was overwritten/);
  assert.ok(fs.readFileSync(file).equals(before));
  assert.deepEqual(fs.readdirSync(dir), ['x.liminalbackup']);
});
test('a hostile header cannot ask for huge key work, and a link is not followed', async (t) => {
  const { file, dir } = await make({ passphrase: PASS });
  const raw = fs.readFileSync(file), header = JSON.parse(raw.subarray(21, lead(file)).toString());
  for (const kdf of [{ N: 2 ** 24 }, { N: 1048576, r: 8 }, { r: 64 }, { p: 100 }, { N: 3000 }]) {
    const json = Buffer.from(JSON.stringify({ ...header, kdf: { ...header.kdf, ...kdf } })), length = Buffer.alloc(4);
    length.writeUInt32BE(json.length);
    const hostile = path.join(dir, 'h');
    fs.writeFileSync(hostile, Buffer.concat([raw.subarray(0, 17), length, json, raw.subarray(lead(file))]));
    await assert.rejects(readVault(hostile, { passphrase: PASS }), { message: CHANGED });
  }
  await assert.rejects(readVault(file, { passphrase: PASS, limitBytes: 100 }), /size limit/);
  const link = path.join(dir, 'link');
  try { fs.symlinkSync(file, link); } catch { return t.diagnostic('links cannot be made here'); }
  await assert.rejects(readVault(link, { passphrase: PASS }), /not a backup file/);
});
