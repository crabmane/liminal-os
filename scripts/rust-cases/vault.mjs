import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const vault = createRequire(import.meta.url)('../../src/core/vault.js');
const PASS = 'correct horse battery', META = { made: '2026-12-29T10:20:30.000Z', app: '1.2.3', world: 'Secret Garden' };
const small = [['a.txt', 'hello'], ['dir/é.txt', 'é🌃', 2, true], ['empty', '']], big = [['big.bin', '0123456789abcdef', 150000], ...small];
const write = (name, entries, more) => ['write', [name, entries, { meta: META, ...more }]], open = (name, more) => ['open', [name, more ?? {}]], put = (name, bytes) => ['put', [name, bytes.toString('hex')]];
const sha = (...b) => b.reduce((h, x) => h.update(x), createHash('sha256')).digest(), u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
// An unsealed file made by hand, so that it can say what the writer never would.
const header = { version: 3, sealed: false, kdf: null, chunk: vault.CHUNK, nonce: 'AAAAAAAAAQ==', meta: { made: 'm', app: 'a' } };
function made(plain, change = {}, tail = Buffer.alloc(0)) {
  const head = Buffer.from(typeof change === 'string' ? change : JSON.stringify({ ...header, ...change })), body = Buffer.concat(plain.flatMap((x) => { const b = Buffer.isBuffer(x) ? x : Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)); return Buffer.isBuffer(x) ? [b] : [u32(b.length), b]; }));
  const nonce = Buffer.concat([Buffer.from('00000000000001', 'hex'), u32(0), Buffer.from([1])]);
  return Buffer.concat([Buffer.from('LIMINAL-BACKUP/3\n'), u32(head.length), head, body, sha(sha(head), nonce, body), tail]);
}
const X = Buffer.from('x'), xs = sha(X).toString('hex'), end = (list, more) => ({ end: true, count: list.length, sha256: list, meta: {}, ...more }), one = (index) => [index, X, end([xs])];
const kdf = { name: 'scrypt', N: 16, r: 1, p: 1, salt: Buffer.alloc(16, 7).toString('base64') };
// A file whose plain text fills one chunk to the last byte, so that nothing follows it.
const full = vault.CHUNK - 8 - JSON.stringify({ name: 'a', size: 1048000 }).length - JSON.stringify({ end: true, count: 1, sha256: ['0'.repeat(64)], meta: META }).length;
// In the case of several chunks these begin at byte 156, after the header.
export default {
  open: (dir) => dir,
  async call(dir, op, a) {
    const at = (n) => path.join(dir, n);
    if (op === 'write') return vault.writeVault(at(a[0]), a[1].map(([name, text, times = 1, x, size]) => { const b = Buffer.from(text.repeat(times)); return { name, size: size ?? b.length, x, open: () => b }; }), a[2]);
    if (op === 'open') {
      const v = await vault.readVault(at(a[0]), a[1]);
      try { await v.verify(); const texts = {}; for (const e of v.entries) if (e.size < 100) texts[e.name] = (await v.extract(e.name)).toString(); return { sealed: v.sealed, meta: v.meta, entries: v.entries, texts }; } finally { await v.close(); }
    }
    if (op === 'other') { const v = await vault.readVault(at(a[0])); try { await v.extract('nothing'); } finally { await v.close(); } }
    if (op === 'peek') return vault.peekVault(at(a[0]), a[1] ?? undefined);
    if (op === 'hex') return fs.readFileSync(at(a[0])).toString('hex');
    if (op === 'put') return fs.writeFileSync(at(a[0]), Buffer.from(a[1], 'hex'));
    // Copies a file with one byte changed, cut to a length, or with its chunks in another order.
    if (op === 'flip') { const b = fs.readFileSync(at(a[0])); b[a[1] < 0 ? b.length + a[1] : a[1]] ^= 1; return fs.writeFileSync(at(a[2]), b); }
    if (op === 'cut') return fs.writeFileSync(at(a[2]), fs.readFileSync(at(a[0])).subarray(0, a[1]));
    if (op === 'swap') { const b = fs.readFileSync(at(a[0])), [s, n] = a[1]; return fs.writeFileSync(at(a[2]), Buffer.concat([b.subarray(0, s), b.subarray(s + n, s + 2 * n), b.subarray(s, s + n), b.subarray(s + 2 * n)])); }
    if (op === 'link') return fs.symlinkSync(at(a[0]), at(a[1]));
    if (op === 'twin') return fs.linkSync(at(a[0]), at(a[1]));
    if (op === 'names') return fs.readdirSync(dir).sort();
    if (op === 'words') return [vault.CHANGED, vault.DAMAGED, vault.CHUNK, vault.MIN_PASSPHRASE];
    if (op === 'validName' || op === 'fold') return vault[op](a[0]);
    if (op === 'checkPassphrase') { vault.checkPassphrase(a[0]); return null; }
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'names and passphrases', steps: [['words'], ...['a', 'a/b.txt', '../a', '/a', 'a/', 'C:/a', 'c:', '1:/a', 'a:b', 'a\\b', 'a\nb', 'a\u007f', 'a//b', './a', 'a/..', '...', '', 'x'.repeat(400), 'x'.repeat(401), '🌃'.repeat(201), 'é:/'].map((n) => ['validName', [n]]), ...['A.TXT', 'Straße', 'ÉÀ', 'ıI', 'İ', 'ΑΣ', 'ΑΣ.', 'ǅ', '🌃', 'e\u0301', 'é', '\u212b', 'ﬁ.TXT', '각', '\u1100\u1161\u11a8'].map((n) => ['fold', [n]]), ...['', 'eleven char', 'twelve chars', '🌃'.repeat(11), '🌃'.repeat(12), 'x'.repeat(1024), 'x'.repeat(1025), 'ﬃﬃﬃﬃ', 'e\u0301'.repeat(6), 'e\u0301'.repeat(12), 'ｃａｆé-pass', '\u212b'.repeat(12)].map((p) => ['checkPassphrase', [p]])] },
    { name: 'a file that is not sealed', steps: [write('v', small), ['hex', ['v']], ['names'], ['peek', ['v']], open('v'), open('v', { passphrase: '' }), open('v', { passphrase: PASS }), ['other', ['v']], open('v', { limitBytes: 100 }), ['peek', ['v', { limitBytes: 100 }]], write('w', []), open('w'), ['hex', ['w']], write('x', small, { meta: {} }), open('x')] },
    { name: 'a sealed file', steps: [write('v', small, { passphrase: PASS }), ['hex', ['v']], ['peek', ['v']], open('v', { passphrase: PASS }), open('v', { passphrase: 'correct horse batterz' }), open('v'), open('v', { passphrase: '' }), ['flip', ['v', -1, 'b']], open('b', { passphrase: PASS }), ['flip', ['v', 180, 'c']], open('c', { passphrase: PASS })] },
    { name: 'one passphrase in several Unicode forms', steps: [write('v', small, { passphrase: 'ｃａｆé-passphrase' }), ['hex', ['v']], ...['café-passphrase', 'cafe\u0301-passphrase', 'ｃａｆｅ\u0301-passphrase', 'cafe-passphrase', 'CAFÉ-passphrase'].map((passphrase) => open('v', { passphrase })), write('w', [['é.txt', 'a'], ['e\u0301.TXT', 'b']]), write('k', small, { passphrase: '한국어 암호 문장입니다' }), open('k', { passphrase: '한국어 암호 문장입니다'.normalize('NFD') })] },
    { name: 'several chunks', steps: [write('v', big), open('v'), ...[156, 246, 255, 156 + 1048608, 156 + 2 * 1048608].map((n) => ['cut', ['v', n, 'c' + n]]), ...[156, 246, 255, 156 + 1048608, 156 + 2 * 1048608].map((n) => open('c' + n)), ...[60, 750, 156 + 1048607, -1].flatMap((n) => [['flip', ['v', n, 'f']], open('f')]), ['swap', ['v', [156, 1048608], 's']], open('s'), write('p', [['a', 'x', full]]), open('p'), write('p2', [['a', 'x', full + 1]]), open('p2'), write('q', [['a', '0123456789abcdef', 65536]]), open('q')] },
    { name: 'several sealed chunks', steps: [write('v', [['big.bin', '0123456789abcdef', 70000]], { passphrase: PASS }), open('v', { passphrase: PASS })] },
    { name: 'what is refused leaves nothing', steps: [...['../a', '/a', 'a\\b', 'x'.repeat(401)].map((n) => write('v', [[n, 'a']])), write('v', [['A.txt', 'a'], ['a.txt', 'a']]), write('v', [['a', 'x', 1, false, 2]]), write('v', [['a', 'xx', 1, false, 1]]), write('v', [['a', 'x', 1, false, -1]]), write('v', [['a', 'x', 1, false, 1.5]]), write('v', [['a', 'x', 2000]], { limitBytes: 1000 }), write('v', small, { limitBytes: 100 }), write('v', small, { passphrase: 'short' }), write('v', small, { passphrase: '' }), write('v', small, { meta: { made: 'x'.repeat(5000) } }), ['names'], ['@write', ['v', 'mine']], write('v', small), ['@files']] },
    { name: 'files that are no backup', steps: [['@write', ['a', 'nonsense that is long enough']], open('a'), ['peek', ['a']], ['@write', ['b', '']], open('b'), ['@write', ['d/x', '']], open('d'), write('v', small), ['link', ['v', 'l']], open('l'), ['twin', ['v', 't']], open('v'), ...[made([]), made([], '{'), made([], 'null'), ...[{ version: 2 }, { version: '3' }, { sealed: 'no' }, { chunk: 5 }, { nonce: 'AAAA' }, { nonce: 5 }, { meta: null }, { meta: { made: 5, app: 'x'.repeat(41) } }].map((c) => made(one({ name: 'n', size: 1 }), c)), Buffer.concat([Buffer.from('LIMINAL-BACKUP/3\n'), u32(5000), Buffer.alloc(5000)]), Buffer.concat([Buffer.from('LIMINAL-BACKUP/3\n'), u32(50), Buffer.alloc(9)]), Buffer.from('LIMINAL-BACKUP/3\n')].flatMap((b, i) => [put('m' + i, b), ['peek', ['m' + i]], open('m' + i)])] },
    { name: 'headers that ask for too much', steps: [{ N: 2 ** 24 }, { N: 1048576, r: 8 }, { r: 64 }, { p: 100 }, { N: 3000 }, { N: 1 }, { r: 0 }, { name: 'other' }, { salt: 'AAAA' }, { salt: null }, { N: '16' }, null].map((k) => made(one({ name: 'n', size: 1 }), { sealed: true, kdf: k && { ...kdf, ...k } })).concat(made(one({ name: 'n', size: 1 }), { sealed: true, kdf })).flatMap((b, i) => [put('k' + i, b), open('k' + i, { passphrase: PASS })]) },
    { name: 'lists that do not agree', steps: [one({ name: 'n', size: 1 }), one({ name: 'n', size: 1, x: true, more: 1 }), one({ name: 'n', size: 1, x: 'yes' }), one({ name: '../n', size: 1 }), one({ name: 5, size: 1 }), one({ name: 'n', size: -1 }), one({ name: 'n', size: 2 }), one({ name: 'n', size: 1e15 }), one({ size: 1 }), one('not json'), one('null'), [{ name: 'n', size: 1 }, X, { name: 'N', size: 1 }, X, end([xs, xs])], [{ name: 'n', size: 1 }, X, end([xs], { count: 2 })], [{ name: 'n', size: 1 }, X, end([xs, xs])], [{ name: 'n', size: 1 }, X, end([xs.replace(/^./, 'g')])], [{ name: 'n', size: 1 }, X, end(['x'])], [{ name: 'n', size: 1 }, X, end([xs], { sha256: 'x' })], [{ name: 'n', size: 1 }, X, end([xs]), X], [{ name: 'n', size: 1 }, X], [end([], { meta: { made: 'inside', world: 'W' } })], [end([], { meta: null })], [end([], { end: 'yes' })], [u32(33554433)], [{ name: 'n', size: 1, pad: 'x'.repeat(4100) }, X, end([xs])]].flatMap((p, i) => [put('m' + i, made(p)), open('m' + i)]) },
  ],
};
