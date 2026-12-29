'use strict';
// The files of the Media Studio (Enterprise District, phase 6d): images, videos and sound files in
// a project's workspace. This file says what a file is, hashes it, lists the ones a production
// could take, and copies one the owner picked into the workspace. It also checks subtitles.
// - What a file is comes from its first bytes, never from its name. A file this app does not take
//   is named in plain words, so the owner reads what it is and not only that it was refused.
// - Only ordinary files count. A link, a pipe or a device is never followed or waited for, and a
//   repository folder (.git) is never entered: tools.inside is the one judge of names.
// - A hash is of a file that stood still. If its size, its time or the file at that place is
//   another one after the read, there is no hash and the owner is told.
// - Nothing is overwritten. A file is brought in under a name that was free, and only once every
//   byte of it has been written.
// File names and contents are untrusted. Nothing here runs, draws or decodes them: no length in
// seconds and no size in pixels is measured, so none is reported.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const tools = require('./tools');

const KB = 1024, MB = 1024 * KB, GB = 1024 * MB;
const freezeAll = (map) => Object.freeze(Object.fromEntries(Object.entries(map).map(([k, v]) => [k, Object.freeze({ ...v, ext: Object.freeze(v.ext) })])));
// ext has no dot, as a system dialog's filter wants it. The first one is given to a file whose own does not fit.
const TYPES = freezeAll({
  png: { kind: 'image', label: 'PNG', ext: ['png'] },
  jpeg: { kind: 'image', label: 'JPEG', ext: ['jpg', 'jpeg', 'jfif'] },
  gif: { kind: 'image', label: 'GIF', ext: ['gif'] },
  webp: { kind: 'image', label: 'WebP', ext: ['webp'] },
  svg: { kind: 'image', label: 'SVG', ext: ['svg'] },
  mp4: { kind: 'video', label: 'MP4', ext: ['mp4', 'm4v'] },
  webm: { kind: 'video', label: 'WebM', ext: ['webm'] },
  mp3: { kind: 'audio', label: 'MP3', ext: ['mp3'] },
  wav: { kind: 'audio', label: 'WAV', ext: ['wav'] },
});
const MEDIA_KINDS = Object.freeze({ image: 'image', thumbnail: 'image', video: 'video', audio: 'audio' });
// list: files shown. walk: entries looked at. depth: folders below the workspace. subtitles: characters.
const LIMITS = Object.freeze({ bytes: 2 * GB, list: 500, walk: 5000, depth: 8, subtitles: 500000, cues: 5000 });

const HEAD = 4096;        // the most that is read to tell what a file is
const CHUNK = 256 * KB;   // read and hashed in one go; the app's other work runs between two of them
const FOLDER = 'media';   // where a file that is brought in goes, inside the workspace
const NAME = 80;          // the longest name such a file gets
const TRIES = 999;
const PART = /^\.bring-in-[0-9a-f-]{36}\.part$/; // a copy that is still being written
const REPO = /^(\.git|git~\d+)[ .]*$/i; // the repository folder, in the spellings the file tools refuse
const DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;
const NONBLOCK = fs.constants.O_NONBLOCK || 0;
const NOUN = Object.freeze({ image: 'image', video: 'video', audio: 'sound file' });

const size = (n) => (n >= GB ? `${+(n / GB).toFixed(2)} GB` : n >= MB ? `${+(n / MB).toFixed(1)} MB` : n >= KB ? `${+(n / KB).toFixed(1)} KB` : `${n} bytes`);
// `why` is for the caller: missing, link, not a file, empty, too large, changed, type, unreadable, stopped.
const refusal = (why, message) => Object.assign(Error(message), { why });
const an = (word) => (/^[MSia]/.test(word) ? 'an' : 'a'); // an MP4, an SVG, an image, an audio production
const either = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0]);
// A name as it goes into a sentence: no control or direction-changing character, and not too long.
const shown = (name) => { const s = name.replace(/[\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '?'); return s.length > NAME ? s.slice(0, NAME - 1) + '…' : s; };

// ---- What a file is, from its first bytes ----

const latin = (b, from, to) => b.toString('latin1', from, to);
const starts = (b, bytes) => b.length >= bytes.length && bytes.every((x, i) => b[i] === x);

// The files that begin with a box called ftyp, by the brand they put first.
// - M4V is MP4 video under Apple's name: the same container with pictures in it, so it is taken.
// - M4A is the same container with sound only. Every MP4 counts as a video here, so taking it
//   would call a sound file a video. It is named and refused.
// - A sound-only file that calls itself isom or mp42 cannot be told from a video by its first
//   bytes. It is taken as MP4.
function boxed(b) {
  const brand = latin(b, 8, 12);
  if (/^(isom|iso[2-9]|mp4[12]|avc1|dash|M4V[ HP])$/.test(brand)) return { type: 'mp4' };
  const others = [];
  for (let at = 16; at + 4 <= Math.min(b.length, b.readUInt32BE(0)); at += 4) others.push(latin(b, at, at + 4));
  const saw = /^avi[fs]$/.test(brand) || (/^m(if|sf)1$/.test(brand) && others.some((x) => /^avi[fs]$/.test(x))) ? 'an AVIF image'
    : /^(he(ic|ix|im|is|vc|vx|vm|vs)|mif1|msf1)$/.test(brand) ? 'a HEIC image'
    : brand === 'qt  ' ? 'a QuickTime video'
    : /^M4[AB] $/.test(brand) ? 'an M4A sound file'
    : /^3g/.test(brand) ? 'a 3GP video' : 'a relative of MP4 that this app does not take';
  return { type: null, saw };
}

// A number of an EBML file (WebM, Matroska): the first byte says how many bytes the number has.
function vint(b, at, whole = false) {
  const first = b[at];
  if (!first) return null;
  const len = Math.clz32(first) - 23;
  if (at + len > b.length) return null;
  let n = whole ? first : first & (0xff >> len);
  for (let i = 1; i < len; i++) n = n * 256 + b[at + i];
  return { n, next: at + len };
}
// WebM and Matroska begin alike. Only the DocType in the header tells them apart.
function docType(b) {
  const header = vint(b, 4);
  for (let at = header ? header.next : b.length; at < b.length && at < header.next + header.n;) {
    const id = vint(b, at, true), len = id && vint(b, id.next);
    if (!len) return null;
    if (id.n === 0x4282) return latin(b, len.next, Math.min(b.length, len.next + len.n)).split('\0')[0];
    at = len.next + len.n;
  }
  return null;
}

// The four bytes that begin a frame of MP3. Each part has values that never occur in one, which
// keeps out text in UTF-16 (it begins with the same eight bits) and AAC (it has no layer).
const frame = (b) => b.length >= 4 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] >> 3 & 3) !== 1 && (b[1] >> 1 & 3) === 1
  && b[2] >> 4 !== 0 && b[2] >> 4 !== 15 && (b[2] >> 2 & 3) !== 3;
// A tag in front of the sound. Three letters alone could begin a text, so its version and the four
// bytes of its length (each below 128) have to be right as well.
const tagged = (b) => b.length >= 10 && latin(b, 0, 3) === 'ID3' && b[3] >= 2 && b[3] <= 4 && b[4] !== 0xff && b.subarray(6, 10).every((x) => x < 0x80);

// Other sound may carry the same tag. It is named when it is seen right behind a tag that ends inside
// the head. A longer tag (one with a cover) or anything else behind it counts as MP3.
function behindTag(b) {
  const at = 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]) + (b[5] & 0x10 ? 10 : 0), mark = latin(b, at, at + 4);
  return mark === 'fLaC' ? 'a FLAC sound file' : mark === 'OggS' ? 'an Ogg file' : b[at] === 0xff && (b[at + 1] & 0xf6) === 0xf0 ? 'an AAC sound file' : null;
}

// No control character but tabs and line ends. The encoding is not judged here: an SVG may be in an
// older one than UTF-8, and the signs that matter below are the same in both.
const isText = (b) => b.every((x) => x > 31 || (x > 8 && x < 14));
const UNKNOWN = 'a file of a kind this app does not know';
const PREFIXED = 'an SVG whose elements carry a namespace prefix, which this app does not take';
// The first element of a text, past a mark for the encoding, an XML declaration, a doctype and comments.
function firstElement(t) {
  let at = t.startsWith('\ufeff') ? 1 : 0, xml = false, doctype = '';
  for (;;) {
    while (/\s/.test(t.charAt(at))) at++;
    const close = t.startsWith('<?xml', at) ? '?>' : t.startsWith('<!--', at) ? '-->' : '';
    const doc = close || doctype ? null : /^<!doctype\s+([^\s>[]+)/i.exec(t.slice(at, at + 200));
    if (!close && !doc) { const el = /^<([a-z][^\s/>]*)[\s/>]/i.exec(t.slice(at, at + 100)); return { xml, doctype, name: el ? el[1] : '', at }; }
    let end = t.indexOf(close || '>', at + 4);
    if (doc) {
      doctype = doc[1].toLowerCase();
      const more = t.indexOf('[', at); // declarations of its own, between [ and ], with > in them
      if (more >= 0 && more < end) end = t.indexOf(']', more) < 0 ? -1 : t.indexOf('>', t.indexOf(']', more));
    } else if (close === '?>') xml = true;
    if (end < 0) return null;
    at = end + (close || '>').length;
  }
}
// <ns0:svg xmlns:ns0="http://www.w3.org/2000/svg">, as some tools write it: the prefix has to be bound in that same tag.
function prefixedSvg(t, { name, at }) {
  const prefix = /^([\w.-]+):svg$/.exec(name)?.[1];
  return !!prefix && t.slice(at).split('>', 1)[0].split(`xmlns:${prefix}`).slice(1).some((x) => /^\s{0,9}=\s{0,9}(["'])http:\/\/www\.w3\.org\/2000\/svg\1/.test(x));
}
function text(b) {
  const t = b.toString('utf8'), first = firstElement(t);
  if (!first) return { type: null, saw: `text with no first element in its first ${size(HEAD)}` };
  // A page may well have an <svg> as its first element: <!doctype html><svg>. The doctype decides.
  if (first.name === 'svg' && (!first.doctype || first.doctype === 'svg')) return { type: 'svg' };
  if (first.doctype === 'html' || /^(html|head|body|title|meta|script|style|div|p)$/i.test(first.name)) return { type: null, saw: 'an HTML page' };
  if (prefixedSvg(t, first)) return { type: null, saw: PREFIXED };
  if (first.xml) return { type: null, saw: 'an XML file' };
  // Only the head was read, so a character that is cut off at its end is no fault.
  try { new TextDecoder('utf-8', { fatal: true }).decode(b, { stream: true }); } catch { return { type: null, saw: UNKNOWN }; }
  return { type: null, saw: 'plain text' };
}

const OTHERS = Object.freeze([['%PDF-', 'a PDF'], ['PK\x03\x04', 'a ZIP archive or an office document'], ['OggS', 'an Ogg file'], ['fLaC', 'a FLAC sound file'], ['II*\0', 'a TIFF image'], ['MM\0*', 'a TIFF image']]);

function sniff(head) {
  const b = Buffer.isBuffer(head) ? head.subarray(0, HEAD) : Buffer.alloc(0);
  if (!b.length) return { type: null, saw: 'an empty file' };
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { type: 'png' };
  if (starts(b, [0xff, 0xd8, 0xff])) return { type: 'jpeg' };
  if (/^GIF8[79]a$/.test(latin(b, 0, 6))) return { type: 'gif' };
  if (latin(b, 0, 4) === 'RIFF' && b.length >= 12) {
    const form = latin(b, 8, 12);
    return form === 'WEBP' ? { type: 'webp' } : form === 'WAVE' ? { type: 'wav' } : { type: null, saw: form === 'AVI ' ? 'an AVI video' : 'a RIFF file that is neither WebP nor WAV' };
  }
  if (latin(b, 4, 8) === 'ftyp' && b.length >= 12) return boxed(b);
  if (starts(b, [0x1a, 0x45, 0xdf, 0xa3])) {
    const doc = docType(b);
    return doc === 'webm' ? { type: 'webm' } : { type: null, saw: doc === 'matroska' ? 'a Matroska video' : 'a relative of WebM that this app does not take' };
  }
  if (tagged(b)) { const saw = behindTag(b); return saw ? { type: null, saw } : { type: 'mp3' }; }
  if (frame(b)) return { type: 'mp3' };
  const other = OTHERS.find(([mark]) => latin(b, 0, mark.length) === mark);
  if (other) return { type: null, saw: other[1] };
  return isText(b) ? text(b) : { type: null, saw: UNKNOWN };
}

// ---- Reading one file ----

const wanted = (kind) => {
  if (kind === undefined || kind === null) return null;
  if (typeof kind !== 'string' || !Object.hasOwn(MEDIA_KINDS, kind)) throw Error(`Only ${either(Object.keys(MEDIA_KINDS))} productions take a file.`);
  return MEDIA_KINDS[kind];
};
// The sentence says what the bytes are, whatever the name says.
function misfit(name, { type, saw }, kind) {
  const want = wanted(kind), t = type && TYPES[type];
  const takes = either(Object.values(TYPES).filter((x) => !want || x.kind === want).map((x) => x.label));
  if (saw === PREFIXED && (!want || want === 'image')) return refusal('type', `${name} is ${saw}. Save it as plain SVG, then try again.`);
  // Whether there is a picture in an MP4 or a WebM is not known here, so neither is called a video.
  if (t?.kind === 'video') return refusal('type', `${name} is ${an(t.label)} ${t.label} file, and this app takes ${t.label} as video. ${an(kind) === 'an' ? 'An' : 'A'} ${kind} production takes ${takes}.`);
  const is = t ? `${an(t.label)} ${t.label} ${NOUN[t.kind]}` : saw;
  return refusal('type', `${name} is ${is}, and ${want ? `${an(kind)} ${kind}` : 'a'} production takes ${takes}.`);
}
function notOpened(e, name) {
  if (e.code === 'ELOOP' || e.code === 'EMLINK') return refusal('link', `${name} is a link. Links are not followed: choose the file itself.`);
  if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return refusal('missing', `${name} cannot be found.`);
  if (e.code === 'ENXIO' || e.code === 'ENODEV') return refusal('not a file', `${name} is not an ordinary file.`);
  return refusal('unreadable', `${name} could not be read. Check that the file can be opened, then try again.`);
}
function workspace(root) {
  try { return fs.realpathSync(root); } catch { throw Error('The folder of this project cannot be opened.'); }
}

// Reads one file once, from its first byte to its last, and returns what it is and its hash.
// - It is opened without following a link and without waiting, then judged by what was opened: a
//   pipe cannot hang the app, and a file swapped after it was looked at is not taken for the first.
// - Every read is handed to the system and waited for between pieces, so the window, the timers
//   and the other agents keep going through a file of any size.
// - `begin` is called once the type is accepted and returns what takes the same bytes as they are
//   read. `still` is asked at the end whether the place itself is still one that may be read.
async function readThrough(abs, name, { kind, limits, signal, typed = false, begin = null, still = null }) {
  const lim = { ...LIMITS, ...limits }, want = wanted(kind);
  const changed = () => refusal('changed', `${name} changed while it was read. Wait until nothing writes to it, then try again.`);
  const failed = (e) => { throw notOpened(e, name); };
  const file = await fs.promises.open(abs, fs.constants.O_RDONLY | NOFOLLOW | NONBLOCK).catch(failed);
  try {
    const st = await file.stat();
    // The file at that place has to be the file that was opened. Where the system has no way to
    // refuse a link at opening (Windows), this is what refuses it.
    const same = async () => {
      const at = await fs.promises.lstat(abs).catch(failed);
      if (at.isSymbolicLink()) failed({ code: 'ELOOP' });
      return at.ino === st.ino && at.dev === st.dev;
    };
    if (!await same()) throw changed();
    if (st.isDirectory()) throw refusal('not a file', `${name} is a folder, not a file.`);
    if (!st.isFile()) throw refusal('not a file', `${name} is not an ordinary file.`);
    if (!st.size) throw refusal('empty', `${name} is empty.`);
    if (st.size > lim.bytes) throw refusal('too large', `${name} is ${size(st.size)}, and ${size(lim.bytes)} is the most a media file may be.`);
    const hash = createHash('sha256'), buf = Buffer.allocUnsafe(CHUNK);
    let n = 0, type = null, write = null;
    for (;;) {
      if (signal?.aborted) throw refusal('stopped', `Reading ${name} was stopped.`);
      const { bytesRead } = await file.read(buf, 0, buf.length, n).catch(failed);
      if (!bytesRead) break;
      const piece = buf.subarray(0, bytesRead);
      if (!n) {
        const seen = sniff(piece);
        if (seen.type ? want && TYPES[seen.type].kind !== want : want || typed) throw misfit(name, seen, kind);
        type = seen.type;
        if (begin) write = await begin();
      }
      n += bytesRead;
      if (n > st.size) throw changed(); // it grows: do not follow it for ever
      hash.update(piece);
      if (write) await write(piece);
    }
    const end = await file.stat();
    if (still) still();
    if (n !== st.size || end.size !== st.size || end.mtimeMs !== st.mtimeMs || !await same()) throw changed();
    return { sha256: hash.digest('hex'), bytes: n, type, mtimeMs: Math.trunc(st.mtimeMs) };
  } finally { await file.close().catch(() => {}); }
}

// One file of the workspace. With a production's kind, a file that does not fit it is refused.
// Without one, any file is hashed, and `type` is null when it is none of TYPES.
async function inspect(root, rel, { kind, limits, signal } = {}) {
  const top = workspace(root), name = shown(String(rel)) || 'That place';
  const place = () => { try { return tools.inside(top, rel ?? null); } catch (e) { throw e.code ? notOpened(e, name) : e; } };
  const at = place();
  return { rel: at.rel, ...await readThrough(at.abs, name, { kind, limits, signal, still: place }) };
}

// ---- The files a production could take ----

// Opened as readThrough opens a file, for its head alone.
function peek(abs) {
  const fd = fs.openSync(abs, fs.constants.O_RDONLY | NOFOLLOW | NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return null;
    const buf = Buffer.alloc(Math.min(st.size, HEAD));
    const n = buf.length ? fs.readSync(fd, buf, 0, buf.length, 0) : 0;
    return { bytes: st.size, mtimeMs: Math.trunc(st.mtimeMs), type: sniff(buf.subarray(0, n)).type };
  } finally { fs.closeSync(fd); }
}

// The nearest folders are looked at first, so a folder of very many files deep down does not use up
// the walk before the files near the top are seen. `more` says that this is not everything: there
// were more entries, deeper folders or more files than the limits allow. Files that fit the kind and
// still cannot be registered are counted and not listed, so nobody is told that there are none:
// `leftOut` for those the file tools refuse by name (their own, or that of a folder they are in), and
// `tooLarge` for those over the limit.
function list(root, { kind, limits } = {}) {
  const lim = { ...LIMITS, ...limits }, want = wanted(kind), top = workspace(root);
  const files = [], folders = [{ prefix: '', level: 0 }];
  let seen = 0, more = false, leftOut = 0, tooLarge = 0;
  for (let i = 0; i < folders.length && seen <= lim.walk; i++) {
    const { prefix, level, refused } = folders[i];
    let handle;
    try { handle = fs.opendirSync(path.join(top, prefix)); } catch { if (!i) throw Error('The folder of this project cannot be opened.'); continue; }
    try {
      for (let e = handle.readSync(); e; e = handle.readSync()) {
        if (++seen > lim.walk) { more = true; break; }
        if (PART.test(e.name)) continue;
        const rel = prefix + e.name;
        // What the file tools would refuse could never be registered: a link, .git in every spelling
        // and a name that is not allowed. A backslash in a name reads as a folder, so it is left out too.
        let named = false;
        if (!refused) try { named = tools.inside(top, rel).rel === rel; } catch { /* refused */ }
        if (!named && REPO.test(e.name.replace(/[^ -~]/g, ''))) continue; // its files are Git's own, so they are not counted either
        if (e.isDirectory()) {
          if (level >= lim.depth) more = true;
          else folders.push({ prefix: rel + '/', level: level + 1, refused: !named });
        } else if (e.isFile()) {
          let got = null;
          try { got = peek(path.join(top, prefix, e.name)); } catch { /* one file that cannot be read is left out */ }
          if (!got || !got.type || (want && TYPES[got.type].kind !== want)) continue;
          if (!named) leftOut++;
          else if (got.bytes > lim.bytes) tooLarge++;
          else files.push({ rel, ...got });
        }
      }
    } catch { /* a folder that cannot be read to its end: what was seen of it stays */ } finally { handle.closeSync(); }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.rel < b.rel ? -1 : 1));
  return { files: files.slice(0, lim.list), more: more || files.length > lim.list, leftOut, tooLarge };
}

// ---- Bringing a file in ----

// The name a file gets in the workspace, without its extension, and the extension that fits what it is.
function safeName(source, type) {
  const base = path.basename(source), own = path.extname(base);
  const ext = TYPES[type].ext.find((x) => own.toLowerCase() === `.${x}`) || TYPES[type].ext[0];
  // Only what looks like an extension is taken off: the end of "take 1.2" stays in the name.
  const bare = /^\.\d*[a-z][a-z0-9]*$/i.test(own) && own.length <= 6 ? base.slice(0, -own.length) : base;
  // An accented letter becomes the plain one; every other character that is not allowed becomes a dash.
  const plain = bare.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-')
    .replace(/^[.-]+/, '').slice(0, NAME - ext.length - 2).replace(/[.-]{1,80}$/, '');
  const stem = plain || TYPES[type].kind;
  return { stem: DEVICE.test(stem) ? `_${stem}` : stem, ext };
}

// Gives the finished copy its name. The name is claimed first with an empty file that is only made
// if nothing is there, and the copy then takes the place of that empty file: a file that turns up
// at the last moment is never replaced. Nothing is waited for from the claim to the rename: another
// part of this app could write into the empty file in between, and that would be lost.
function settle(part, dir, { stem, ext }) {
  for (let n = 1; n <= TRIES; n++) {
    const tail = `${n > 1 ? `-${n}` : ''}.${ext}`, name = stem.slice(0, NAME - tail.length) + tail, to = path.join(dir, name);
    try { fs.closeSync(fs.openSync(to, 'wx')); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    try { fs.renameSync(part, to); } catch (e) { try { fs.rmSync(to, { force: true }); } catch { /* the first fault is the one to tell */ } throw e; }
    return name;
  }
  throw Error(`${FOLDER}/ already holds ${TRIES} files with this name. Give the file another name and try again.`);
}

// The copies this process is writing: the part file of each, and what stops it.
const running = new Map();
// A copy that a crash or a power cut ended is never finished, and list does not show it. Only the
// app's window brings files in, so a part file that is not one of ours is such a leftover.
function sweep(dir) {
  try {
    if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir) !== dir) return; // never through a link
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const part = path.join(dir, e.name);
      if (PART.test(e.name) && e.isFile() && !running.has(part)) fs.rmSync(part, { force: true });
    }
  } catch { /* no media/ yet, or it cannot be read: the copy itself says what is wrong */ }
}
// For the moment the app quits: the copies stop, and their part files go at once, as no code that
// waits would still run.
function stopBringIns() {
  for (const [part, stop] of running) {
    stop.abort();
    try { fs.rmSync(part, { force: true }); } catch { /* the next bring-in sweeps it */ }
  }
}

// Copies one file the owner picked, from anywhere on this computer, into <workspace>/media. The
// file is read once: the bytes that are checked, the bytes that are hashed and the bytes that are
// written are the same ones. The copy has a name of its own until it is complete.
// `known(sha256)` may answer { path }, the place in the workspace where the caller already has these
// contents. The copy is dropped then, and the answer is that place with `already`.
async function bringIn(source, root, { kind, limits, known = null } = {}) {
  if (typeof source !== 'string' || source.includes('\0') || !path.isAbsolute(source)) throw Error('Choose one file on this computer.');
  const dir = path.join(workspace(root), FOLDER), part = path.join(dir, `.bring-in-${randomUUID()}.part`);
  const name = shown(path.basename(source)) || 'That place';
  const unwritten = (e) => { throw e.code ? Error(`${name} could not be copied into ${FOLDER}/ of this project. Check that the folder can be written to and that the disk has room, then try again.`) : e; };
  const elsewhere = () => Error(`${FOLDER}/ in this project is not a real folder. Nothing is written through a link or over a file: move it away and try again.`);
  const stop = new AbortController();
  const going = () => { if (stop.signal.aborted) throw refusal('stopped', `Bringing in ${name} was stopped.`); };
  let out = null;
  sweep(dir);
  running.set(part, stop);
  try {
    const got = await readThrough(source, name, { kind, limits, signal: stop.signal, typed: true, begin: async () => {
      try {
        going();
        try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
        if (!fs.lstatSync(dir).isDirectory()) throw elsewhere();
        out = await fs.promises.open(part, 'wx');
        if (fs.realpathSync(part) !== part) throw elsewhere(); // the folder was swapped for a link just now
      } catch (e) { unwritten(e); }
      return (piece) => out.appendFile(piece).catch(unwritten);
    } });
    const file = out;
    out = null;
    await file.close().catch(unwritten);
    const is = { sha256: got.sha256, bytes: got.bytes, type: got.type }, at = known ? await known(got.sha256) : null;
    if (at) return { rel: at.path, ...is, already: true };
    going();
    let as;
    try { as = settle(part, dir, safeName(source, got.type)); } catch (e) { unwritten(e); }
    return { rel: `${FOLDER}/${as}`, ...is };
  } finally {
    if (out) await out.close().catch(() => {});
    await fs.promises.rm(part, { force: true }).catch(() => {}); // gone already when the copy got its name
    running.delete(part);
  }
}

// ---- Subtitles ----

// Each pattern is held to the start of one line and has no repeat inside a repeat, so the time it
// takes grows with the length of the text and no faster.
const SRT_TIMES = /^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})[ \t]+-->[ \t]+(\d{2}):([0-5]\d):([0-5]\d),(\d{3})[ \t]*$/;
const VTT_TIMES = /^(?:(\d{2,4}):)?([0-5]\d):([0-5]\d)\.(\d{3})[ \t]+-->[ \t]+(?:(\d{2,4}):)?([0-5]\d):([0-5]\d)\.(\d{3})(?:[ \t].*)?$/;
const VTT_BLOCK = /^(NOTE|STYLE|REGION)(?:[ \t]|$)/;
// A line of an SRT text that is meant as times, well written or not. An arrow anywhere else is text.
const TIMED = /^[ \t]*\d{1,4}:\d{1,2}[^>]{0,40}-->[ \t]*\d{1,4}:\d/;
const millis = (h, m, s, ms) => ((Number(h || 0) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms);

function parseSubtitles(input) {
  if (typeof input !== 'string') throw Error('Give the subtitles as text.');
  if (input.length > LIMITS.subtitles) throw Error(`The subtitles are ${input.length} characters long, and ${LIMITS.subtitles} is the most they may be.`);
  const lines = input.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
  const vtt = /^WEBVTT(?:[ \t]|$)/.test(lines[0]);
  const fault = (i, words) => Error(`Line ${Math.min(i, lines.length - 1) + 1}: ${words}`);
  // WebVTT ends a block only at a line with nothing in it. SRT readers take a line of spaces as well.
  const over = (i) => i >= lines.length || (vtt ? lines[i] === '' : lines[i].trim() === '');
  let at = 0, cues = 0, before = 0;
  // The lines up to the next empty one. Times among them are a cue that would go uncounted here and
  // that a player may well show, so they are refused. WebVTT allows no arrow here at all.
  const rest = (what) => {
    const from = at;
    for (; !over(at); at++) {
      if (TIMED.test(lines[at])) throw fault(at, `there are times inside ${what}. Leave an empty line, without even a space in it, before the next cue.`);
      if (vtt && lines[at].includes('-->')) throw fault(at, `WebVTT does not allow --> in ${what}. Write it in another way, such as ->.`);
    }
    return at - from;
  };
  if (vtt) rest('the lines under WEBVTT');
  for (;;) {
    while (at < lines.length && over(at)) at++;
    if (at >= lines.length) break;
    const block = vtt && VTT_BLOCK.exec(lines[at]);
    if (block) { rest(`a ${block[1]} block`); continue; }
    if (vtt) { if (!lines[at].includes('-->')) at++; } // a cue may have a name in front of its times
    else if (/^\d{1,9}[ \t]*$/.test(lines[at])) at++;
    else throw fault(at, 'a cue begins with its number, such as 1. Subtitles in the WebVTT format have the word WEBVTT on the first line instead.');
    const m = over(at) ? null : (vtt ? VTT_TIMES : SRT_TIMES).exec(lines[at]);
    if (!m) throw fault(at, `the times of a cue belong here, written as ${vtt ? '00:01.000 --> 00:04.000' : '00:00:01,000 --> 00:00:04,000'}.`);
    const start = millis(...m.slice(1, 5)), end = millis(...m.slice(5, 9));
    if (end <= start) throw fault(at, 'this cue does not end after it starts.');
    if (start < before) throw fault(at, 'this cue starts before the one above it. Put the cues in the order they are shown.');
    if (++cues > LIMITS.cues) throw fault(at, `this is cue ${cues}, and ${LIMITS.cues} is the most there may be.`);
    before = start;
    const times = at++;
    if (!rest('the text of a cue') && !vtt) throw fault(times, 'this cue has no text under its times.');
  }
  if (!cues) throw fault(0, 'there is no cue in these subtitles.');
  return { format: vtt ? 'vtt' : 'srt', cues };
}

module.exports = { TYPES, LIMITS, MEDIA_KINDS, sniff, inspect, list, bringIn, stopBringIns, parseSubtitles };
