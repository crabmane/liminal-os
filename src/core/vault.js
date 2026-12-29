'use strict';
// One file holding many named streams, in chunks that are each checked before a byte of them is
// handed out: AES-256-GCM when sealed with a passphrase, SHA-256 when not. It knows nothing about
// worlds. Memory stays at a chunk or two whatever the size.
//
// Layout: the magic line, a 4-byte header length, the JSON header, then the chunks. The chunks'
// plain text is, per file, a 4-byte length, a JSON {name,size} and the bytes; then a 4-byte length
// and a JSON summary with every file's SHA-256, the count and the meta. The header's hash, the
// chunk's number and the "last chunk" flag are bound into each chunk, so a changed, moved or
// missing chunk is refused.
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const { Readable } = require('node:stream');
const { createHash, createCipheriv, createDecipheriv, randomBytes, scrypt } = require('node:crypto');

const MAGIC = Buffer.from('LIMINAL-BACKUP/3\n');
const CHUNK = 1048576;
const MAX_HEADER = 4096, MAX_INDEX = 4096, MAX_SUMMARY = 32 * 1024 * 1024, MAX_ENTRIES = 200000, MAX_NAME = 400;
const DEFAULT_LIMIT = 64 * 1024 ** 3;
const KDF = Object.freeze({ N: 131072, r: 8, p: 1 });
const MAXMEM = 256 * 1024 * 1024;
const MIN_PASSPHRASE = 12;
const CHANGED = 'The passphrase is wrong, or the file was changed.';
const DAMAGED = 'The backup file is damaged or incomplete.';

const sha = (...parts) => parts.reduce((h, p) => h.update(p), createHash('sha256')).digest();
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
// The key two names share when a case-insensitive or normalising disk would take them for one file.
// The dotless i is its own letter everywhere; upper-casing would make it an "i". The sharp s stays
// folded to "ss" because macOS takes those two for one name.
const fold = (name) => name.normalize('NFC').split('\u0131').map(p => p.toUpperCase().toLowerCase()).join('\u0131').normalize('NFC');

function validName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= MAX_NAME && !/[\x00-\x1f\x7f\\]/.test(name)
    && !/^[a-zA-Z]:/.test(name) && !name.split('/').some(p => p === '' || p === '.' || p === '..');
}

function checkPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || [...passphrase.normalize('NFKC')].length < MIN_PASSPHRASE || passphrase.length > 1024)
    throw Error(`A passphrase needs ${MIN_PASSPHRASE} characters or more.`);
}
const deriveKey = (passphrase, { N, r, p, salt }) =>
  promisify(scrypt)(Buffer.from(passphrase.normalize('NFKC'), 'utf8'), Buffer.from(salt, 'base64'), 32, { N, r, p, maxmem: MAXMEM });

// What the key and header make of one chunk, both ways.
function chunkCodec(key, headerHash, prefix) {
  const nonce = (n, last) => Buffer.concat([prefix, u32(n), Buffer.from([last ? 1 : 0])]);
  const overhead = key ? 16 : 32;
  return {
    overhead,
    seal(n, last, plain) {
      if (!key) return Buffer.concat([plain, sha(headerHash, nonce(n, last), plain)]);
      const c = createCipheriv('aes-256-gcm', key, nonce(n, last));
      c.setAAD(headerHash);
      return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
    },
    open(n, last, stored) {
      const body = stored.subarray(0, stored.length - overhead), mark = stored.subarray(stored.length - overhead);
      if (!key) return sha(headerHash, nonce(n, last), body).equals(mark) ? body : null;
      const d = createDecipheriv('aes-256-gcm', key, nonce(n, last));
      d.setAAD(headerHash);
      d.setAuthTag(mark);
      try { return Buffer.concat([d.update(body), d.final()]); } catch { return null; }
    },
  };
}

// Writes `file`, which must not exist, through a temporary name beside it. Each entry is
// {name, size, x, open()}, where open gives a Buffer or a readable of exactly `size` bytes and `x` says
// the owner may run the file. `signal` stops between chunks; `onPiece` hears the length of each piece.
// `meta.made` and `meta.app` can be read without the passphrase; all of `meta` is inside.
async function writeVault(file, entries, { passphrase = null, meta = {}, limitBytes = DEFAULT_LIMIT, signal = null, onPiece = null } = {}) {
  const sealed = passphrase !== null && passphrase !== undefined;
  if (sealed) checkPassphrase(passphrase);
  const target = path.resolve(file);
  const taken = () => Error('Choose a new name. Nothing was overwritten.');
  if (fs.existsSync(target)) throw taken();
  const header = {
    version: 3, sealed, kdf: sealed ? { name: 'scrypt', ...KDF, salt: randomBytes(16).toString('base64') } : null,
    chunk: CHUNK, nonce: randomBytes(7).toString('base64'), meta: { made: meta.made, app: meta.app },
  };
  const headerBytes = Buffer.from(JSON.stringify(header));
  if (headerBytes.length > MAX_HEADER) throw Error('The backup header is too large.');
  const lead = Buffer.concat([MAGIC, u32(headerBytes.length), headerBytes]);
  const codec = chunkCodec(sealed ? await deriveKey(passphrase, header.kdf) : null, sha(headerBytes), Buffer.from(header.nonce, 'base64'));
  const temp = path.join(path.dirname(target), '.writing-' + randomBytes(8).toString('hex'));
  const handle = await fs.promises.open(temp, 'wx', 0o600);
  const whole = createHash('sha256'), buffer = Buffer.alloc(CHUNK);
  let used = 0, counter = 0, bytes = 0;
  const store = async (data) => {
    signal?.throwIfAborted();
    bytes += data.length;
    if (bytes > limitBytes) throw Error('The backup is larger than the size limit.');
    whole.update(data);
    for (let at = 0; at < data.length;) at += (await handle.write(data, at, data.length - at)).bytesWritten;
  };
  // A full buffer is only written once more arrives, because the last chunk has to say it is last.
  const put = async (data) => {
    for (let at = 0; at < data.length;) {
      if (used === CHUNK) { await store(codec.seal(counter++, false, buffer)); used = 0; }
      const n = data.copy(buffer, used, at);
      used += n;
      at += n;
    }
  };
  const record = async (value) => { const json = Buffer.from(JSON.stringify(value)); await put(u32(json.length)); await put(json); return json.length; };
  try {
    await store(lead);
    const seen = new Set(), hashes = [];
    for await (const entry of entries) {
      const { name, size } = entry;
      signal?.throwIfAborted();
      if (!validName(name)) throw Error('A file name is not allowed in a backup.');
      if (!Number.isSafeInteger(size) || size < 0) throw Error('A file has no size.');
      if (seen.has(fold(name))) throw Error(`Two files would have the same name: ${name}`);
      seen.add(fold(name));
      if (seen.size > MAX_ENTRIES) throw Error(`A backup holds at most ${MAX_ENTRIES} files.`);
      const index = { name, size, ...(entry.x ? { x: true } : {}) };
      if (Buffer.byteLength(JSON.stringify(index)) > MAX_INDEX) throw Error('A file name is too long for a backup.');
      await record(index);
      const source = await entry.open(), hash = createHash('sha256');
      let got = 0;
      for await (const piece of Buffer.isBuffer(source) ? [source] : source) {
        got += piece.length;
        if (got > size) break;
        signal?.throwIfAborted();
        hash.update(piece);
        await put(piece);
        onPiece?.(piece.length);
      }
      if (got !== size) throw Error(`A file changed size while it was being backed up: ${name}`);
      hashes.push(hash.digest('hex'));
    }
    if (await record({ end: true, count: hashes.length, sha256: hashes, meta }) > MAX_SUMMARY) throw Error('The backup summary is too large.');
    await store(codec.seal(counter, true, buffer.subarray(0, used)));
    await handle.sync();
    await handle.close();
    signal?.throwIfAborted();
    // A hard link publishes without ever replacing a file; disks without links get a last look and a rename.
    try { fs.linkSync(temp, target); } catch (e) {
      if (e.code === 'EEXIST' || fs.existsSync(target)) throw taken();
      fs.renameSync(temp, target);
    }
    return { bytes, entries: hashes.length, sha256: whole.digest('hex') };
  } finally {
    await handle.close().catch(() => {});
    fs.rmSync(temp, { force: true });
  }
}

// Opens a vault file by one handle and reads its header. Nothing here is authenticated yet.
async function openHeader(file, limitBytes, bad) {
  const named = fs.lstatSync(file);
  if (!named.isFile()) throw Error('That is not a backup file.');
  const handle = await fs.promises.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = await handle.stat();
    if (!st.isFile() || st.nlink !== 1) throw Error('That is not a backup file.');
    if (st.size > limitBytes) throw Error('The backup is larger than the size limit.');
    const read = async (at, length) => {
      const out = Buffer.alloc(length);
      for (let n = 0; n < length;) {
        const { bytesRead } = await handle.read(out, n, length - n, at + n);
        if (!bytesRead) throw bad();
        n += bytesRead;
      }
      return out;
    };
    if (st.size < MAGIC.length + 4 || !(await read(0, MAGIC.length)).equals(MAGIC)) throw Error('That is not a LIMINAL backup file.');
    const length = (await read(MAGIC.length, 4)).readUInt32BE();
    const start = MAGIC.length + 4 + length;
    if (length > MAX_HEADER || start > st.size) throw bad();
    const raw = await read(MAGIC.length + 4, length);
    let header;
    try { header = JSON.parse(raw.toString('utf8')); } catch { throw bad(); }
    const k = header?.kdf;
    if (header?.version !== 3 || typeof header.sealed !== 'boolean' || header.chunk !== CHUNK ||
      typeof header.nonce !== 'string' || Buffer.from(header.nonce, 'base64').length !== 7) throw bad();
    // A hostile header must not be able to make the key derivation take the machine's memory.
    if (header.sealed && !(k?.name === 'scrypt' && Number.isSafeInteger(k.N) && k.N >= 2 && k.N <= 1048576 && (k.N & (k.N - 1)) === 0 &&
      Number.isSafeInteger(k.r) && k.r >= 1 && k.r <= 8 && Number.isSafeInteger(k.p) && k.p >= 1 && k.p <= 4 &&
      128 * k.r * (k.N + k.p + 2) <= MAXMEM && typeof k.salt === 'string' && Buffer.from(k.salt, 'base64').length === 16)) throw bad();
    const meta = { made: typeof header.meta?.made === 'string' ? header.meta.made.slice(0, 40) : null, app: typeof header.meta?.app === 'string' ? header.meta.app.slice(0, 40) : null };
    return { handle, size: st.size, start, header, raw, meta, read };
  } catch (e) { await handle.close(); throw e; }
}

// What can be told without the passphrase. It is a claim of the file's, not yet checked.
async function peekVault(file, { limitBytes = DEFAULT_LIMIT } = {}) {
  const { handle, header, meta } = await openHeader(file, limitBytes, () => Error(DAMAGED));
  await handle.close();
  return { sealed: header.sealed, ...meta };
}

// Checks the whole file, then gives its list and the means to read one entry. Call close() when done.
async function readVault(file, { passphrase = null, limitBytes = DEFAULT_LIMIT, signal = null } = {}) {
  const bad = () => Error(passphrase === null || passphrase === undefined ? DAMAGED : CHANGED);
  const vault = await openHeader(file, limitBytes, bad);
  const { handle, header } = vault;
  try {
    let key = null;
    // Anyone can write an unsealed file, so one must not pass for the sealed backup the caller expects.
    if (!header.sealed && passphrase !== null && passphrase !== undefined && passphrase !== '') throw Error(CHANGED);
    if (header.sealed) {
      if (typeof passphrase !== 'string' || !passphrase) throw Object.assign(Error('This backup is sealed. Give its passphrase.'), { code: 'PASSPHRASE' });
      key = await deriveKey(passphrase, header.kdf);
    }
    const codec = chunkCodec(key, sha(vault.raw), Buffer.from(header.nonce, 'base64'));
    const step = CHUNK + codec.overhead, body = vault.size - vault.start;
    const count = Math.ceil(body / step);
    if (!count || body - (count - 1) * step < codec.overhead) throw bad();
    const total = body - count * codec.overhead;
    let held = -1, plain = null;
    const chunk = async (n) => {
      signal?.throwIfAborted();
      if (n !== held) {
        const at = n * step;
        const opened = codec.open(n, n === count - 1, await vault.read(vault.start + at, Math.min(step, body - at)));
        if (!opened) throw bad();
        held = n;
        plain = opened;
      }
      return plain;
    };
    // The plain text between two offsets, as pieces of authenticated chunks.
    async function* span(at, length) {
      if (at + length > total) throw bad();
      for (let end = at + length; at < end;) {
        const offset = at % CHUNK;
        const piece = (await chunk(Math.floor(at / CHUNK))).subarray(offset, offset + end - at);
        at += piece.length;
        yield Buffer.from(piece);
      }
    }
    const whole = async (at, length) => { const out = []; for await (const p of span(at, length)) out.push(p); return Buffer.concat(out); };

    // Every chunk, every entry's hash and the end mark.
    const check = async () => {
      held = -1;
      const found = [], seen = new Set();
      for (let at = 0; ;) {
        const length = (await whole(at, 4)).readUInt32BE();
        if (length > MAX_SUMMARY) throw bad();
        const value = JSON.parse((await whole(at + 4, length)).toString('utf8'));
        at += 4 + length;
        if (value?.end === true) {
          if (at !== total || value.count !== found.length || !Array.isArray(value.sha256) || value.sha256.length !== found.length ||
            found.some((e, i) => e.sha256 !== value.sha256[i])) throw bad();
          return { found, meta: value.meta };
        }
        const { name, size } = value ?? {};
        if (length > MAX_INDEX || !validName(name) || !Number.isSafeInteger(size) || size < 0 || seen.has(fold(name)) || found.length >= MAX_ENTRIES) throw bad();
        seen.add(fold(name));
        const hash = createHash('sha256');
        for await (const piece of span(at, size)) hash.update(piece);
        found.push({ name, size, at, x: value.x === true, sha256: hash.digest('hex') });
        at += size;
      }
    };
    const checked = async () => { try { return await check(); } catch (e) { throw e instanceof SyntaxError ? bad() : e; } };
    const { found, meta } = await checked();
    const byName = new Map(found.map(e => [e.name, e]));
    const pieces = async function* (name) {
      const entry = byName.get(name);
      if (!entry) throw Error('The backup has no such file.');
      const hash = createHash('sha256');
      for await (const piece of span(entry.at, entry.size)) { hash.update(piece); yield piece; }
      if (hash.digest('hex') !== entry.sha256) throw bad();
    };
    const stream = (name) => Readable.from(pieces(name), { objectMode: false });
    const extract = async (name) => { const out = []; for await (const p of pieces(name)) out.push(p); return Buffer.concat(out); };
    const entries = found.map(({ name, size, x, sha256 }) => ({ name, size, x, sha256 }));
    return {
      sealed: header.sealed, meta: { ...vault.meta, ...meta }, entries,
      verify: async () => { await checked(); return true; },
      extract, stream, pieces,
      each: async (fn) => { for (const entry of entries) await fn(entry, pieces(entry.name)); },
      close: () => handle.close(),
    };
  } catch (e) { await handle.close(); throw e; }
}

module.exports = { writeVault, readVault, peekVault, checkPassphrase, validName, fold, CHANGED, DAMAGED, CHUNK, MIN_PASSPHRASE };
