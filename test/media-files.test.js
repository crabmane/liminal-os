'use strict';
// The files of the Media Studio. These tests hold what a file is to its bytes and never its name,
// keep links, pipes and repository folders out, hold a hash to a file that stood still, and keep a
// file that is brought in from ever replacing another. Nothing here needs a media program: each
// type is a small real header written out below.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const media = require('../src/harness/media-files');
const { tempDir } = require('./tempdir');

const POSIX = process.platform !== 'win32';
const { O_NOFOLLOW } = fs.constants;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const hex = (s) => Buffer.from(s.replace(/\s/g, ''), 'hex');
const cat = (...parts) => Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)));

const ftyp = (...brands) => { const b = cat(hex('00000000'), 'ftyp', brands[0], hex('00000200'), ...brands.slice(1)); b.writeUInt32BE(b.length); return cat(b, hex('00000008'), 'free'); };
const riff = (form, rest = '') => cat('RIFF', hex('24000000'), form, rest);
// An EBML header: version 1, longest id 4, longest size 8, the DocType, its version 4 and 2.
const ebml = (doc) => { const body = cat(hex('42868101 42f78101 42f28104 42f38108 4282'), Buffer.from([0x80 | doc.length]), doc, hex('42878104 42858102')); return cat(hex('1a45dfa3'), Buffer.from([0x80 | body.length]), body, hex('18538067 01ffffffffffffff')); };
const PNG = cat(hex('89504e470d0a1a0a 0000000d'), 'IHDR', hex('00000001 00000001 08060000001f15c489'));
const JPEG = cat(hex('ffd8ffe00010'), 'JFIF', hex('00010100000100010000'));
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="4"/></svg>';
const ILLUSTRATOR = `\ufeff<?xml version="1.0" encoding="utf-8"?>\n<!-- made by hand <svg> is not here -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [\n\t<!ENTITY a "http://example.com/">\n]>\n<!-- second -->\n${SVG}`;
const MP4 = ftyp('isom', 'isom', 'iso2', 'avc1', 'mp41');
const WEBM = ebml('webm');
const MP3 = cat(hex('fffb9064'), Buffer.alloc(413));
const WAV = riff('WAVE', cat('fmt ', hex('1000000001000100401f0000803e00000200100064617461')));
const HTML = '<!doctype html>\n<title>Not a picture</title>\n<body><svg width="8" height="8"></svg></body>';

function put(root, files) {
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
}
const workspace = (files = {}) => { const ws = fs.realpathSync(tempDir('media-files-')); put(ws, files); return ws; };
const age = (ws, rel, seconds) => fs.utimesSync(path.join(ws, ...rel.split('/')), 1700000000 + seconds, 1700000000 + seconds);
const parts = (ws) => (fs.existsSync(path.join(ws, 'media')) ? fs.readdirSync(path.join(ws, 'media')).sort() : []);
// Every refusal is a sentence for the owner: no path of this computer in it and no error code.
const refused = (promise, message, ws) => assert.rejects(promise, (e) => {
  if (message instanceof RegExp) assert.match(e.message, message); else assert.equal(e.message, message);
  assert.doesNotMatch(e.message, /\bE[A-Z]{3,}\b/);
  if (ws) assert.equal(e.message.includes(ws), false, e.message);
  return true;
});
// Watches the files that are opened through fs.promises. `onRead` runs after each read of a file
// opened for reading; `onOpen` runs before a file is opened.
function watch(t, { onRead = () => {}, onOpen = () => {}, flags = (f) => f } = {}) {
  const open = fs.promises.open, seen = { opened: [], reads: 0 };
  t.mock.method(fs.promises, 'open', async (file, how, ...rest) => {
    onOpen(file, how);
    const handle = await open.call(fs.promises, file, flags(how), ...rest);
    seen.opened.push(file);
    if (how === 'wx') return handle;
    const read = handle.read.bind(handle);
    handle.read = async (...args) => { const got = await read(...args); seen.reads++; onRead(seen.reads, file); return got; };
    return handle;
  });
  return seen;
}

test('the lists the rest of the studio builds on', () => {
  assert.deepEqual(Object.keys(media).sort(), ['LIMITS', 'MEDIA_KINDS', 'TYPES', 'bringIn', 'inspect', 'list', 'parseSubtitles', 'sniff', 'stopBringIns']);
  assert.deepEqual(Object.keys(media.TYPES), ['png', 'jpeg', 'gif', 'webp', 'svg', 'mp4', 'webm', 'mp3', 'wav']);
  assert.deepEqual({ ...media.TYPES.jpeg }, { kind: 'image', label: 'JPEG', ext: ['jpg', 'jpeg', 'jfif'] });
  assert.deepEqual({ ...media.MEDIA_KINDS }, { image: 'image', thumbnail: 'image', video: 'video', audio: 'audio' });
  assert.deepEqual({ ...media.LIMITS }, { bytes: 2147483648, list: 500, walk: 5000, depth: 8, subtitles: 500000, cues: 5000 });
  for (const x of [media.TYPES, media.TYPES.png, media.TYPES.png.ext, media.LIMITS, media.MEDIA_KINDS]) assert.equal(Object.isFrozen(x), true);
});

test('every type is told from its first bytes', () => {
  const cases = [
    ['png', PNG], ['jpeg', JPEG], ['jpeg', hex('ffd8ffe1 0010 45786966')], ['gif', cat('GIF87a', hex('01000100'))], ['gif', cat('GIF89a', hex('01000100'))],
    ['webp', riff('WEBP', 'VP8 ')], ['wav', WAV], ['webm', WEBM],
    ['webm', cat(hex('1a45dfa3 01000000000000 1f'), ebml('webm').subarray(5))], // the length written out in eight bytes, as some encoders do
    ['mp3', MP3], ['mp3', hex('fff388c4')], ['mp3', cat('ID3', hex('0300000000000a'), Buffer.alloc(20))], ['mp3', cat('ID3', hex('04000000007f7f'))],
    ['svg', Buffer.from(SVG)], ['svg', Buffer.from(ILLUSTRATOR)], ['svg', Buffer.from('<!-- first --><!DOCTYPE svg>\r\n\t<svg>')], ['svg', Buffer.from('<svg/>')],
    ['svg', Buffer.from('<?xml version="1.0" encoding="iso-8859-1"?><!-- caf\u00e9 --><svg/>', 'latin1')],
    ...['isom', 'iso2', 'iso5', 'iso6', 'iso9', 'mp41', 'mp42', 'avc1', 'dash', 'M4V ', 'M4VH', 'M4VP'].map((b) => ['mp4', ftyp(b, 'isom')]),
  ];
  for (const [type, head] of cases) assert.deepEqual(media.sniff(head), { type }, head.toString('latin1').slice(0, 40));
});

test('a look-alike is named for what it is and is no type', () => {
  const saw = {
    'an AVIF image': [ftyp('avif', 'mif1'), ftyp('avis'), ftyp('mif1', 'miaf', 'avif')],
    'a HEIC image': [ftyp('heic', 'mif1'), ftyp('heix'), ftyp('mif1', 'heic'), ftyp('msf1', 'hevc')],
    'a QuickTime video': [ftyp('qt  ', 'qt  ')],
    'an M4A sound file': [ftyp('M4A ', 'isom', 'mp42'), ftyp('M4B ')],
    'a 3GP video': [ftyp('3gp4', 'isom')],
    'a relative of MP4 that this app does not take': [ftyp('jp2 '), ftyp('iso1'), ftyp('ISOM')],
    'a Matroska video': [ebml('matroska')],
    'a relative of WebM that this app does not take': [ebml('webmx'), hex('1a45dfa3'), hex('1a45dfa3 9f 4286'), hex('1a45dfa3 00 00')],
    'an AVI video': [riff('AVI ', 'LIST')],
    'a RIFF file that is neither WebP nor WAV': [riff('RMID'), riff('webp')],
    'an HTML page': [Buffer.from(HTML), Buffer.from('<html><svg></svg></html>'), Buffer.from('<!DOCTYPE html><svg></svg>'), Buffer.from('<!-- x --><body><svg>')],
    'an XML file': [Buffer.from('<?xml version="1.0"?><rss><svg/></rss>'), Buffer.from('<?xml version="1.0"?><svg:svg/>')],
    'plain text': [Buffer.from('just words'), Buffer.from('ID3 is a kind of tag, and this is a text about it.'), Buffer.from('text with <svg> later'), Buffer.from('<svgx>'), Buffer.from('<SVG'), Buffer.from('<?php ?><svg>'), Buffer.from('\u00e9'.repeat(3000)).subarray(0, 4095)],
    'text with no first element in its first 4 KB': [Buffer.from('<!-- never closed <svg>'), Buffer.from(`<!--${'x'.repeat(5000)}-->${SVG}`), Buffer.from('<!DOCTYPE svg [ <svg>')],
    'an empty file': [Buffer.alloc(0), null, undefined, 'text'],
    'a PDF': [Buffer.from('%PDF-1.7')],
    'a FLAC sound file': [Buffer.from('fLaC\0')],
    'a file of a kind this app does not know': [
      hex('fff1508001'), // AAC: the same first bits as MP3, and no layer
      hex('fffbf064'), hex('fffb0064'), hex('fffb9c64'), hex('ffeb9064'), hex('fffd9064'), // a bitrate, a rate, a version and a layer that no MP3 has
      hex('fffb90'), hex('fffe3c0073007600'), // cut short; text in UTF-16
      hex('ffd8'), hex('89504e470d0a1a'), hex('89504e470a1a0a00'), cat('ID3', hex('ff000000000000')), cat('ID3', hex('03000000800000')), cat('ID3', hex('03ff0000000000')),
      cat('<svg>', hex('00'))],
  };
  for (const [words, heads] of Object.entries(saw)) for (const head of heads) assert.deepEqual(media.sniff(head), { type: null, saw: words }, String(head).slice(0, 40));
});

test('a file of the workspace is read, typed and hashed', async () => {
  const big = cat(PNG, Buffer.alloc(700 * 1024, 7)); // more than two pieces
  const ws = workspace({ 'media/a.png': PNG, 'deep/er/b.dat': big, 'notes.txt': 'words' });
  age(ws, 'media/a.png', 5.5);
  assert.deepEqual(await media.inspect(ws, 'media/a.png', { kind: 'image' }), { rel: 'media/a.png', sha256: sha(PNG), bytes: PNG.length, type: 'png', mtimeMs: 1700000005500 });
  const got = await media.inspect(ws, '.\\deep\\er/b.dat', { kind: 'thumbnail' });
  assert.equal(got.rel, 'deep/er/b.dat');
  assert.equal(got.sha256, sha(big));
  assert.equal(got.bytes, big.length);
  assert.equal(got.type, 'png', 'the type is the bytes, whatever the name says');
  assert.equal(Number.isSafeInteger(got.mtimeMs), true);
  // Without a production's kind any file is hashed, so a registered file that became another one can still be compared.
  assert.deepEqual({ ...await media.inspect(ws, 'notes.txt'), mtimeMs: 0 }, { rel: 'notes.txt', sha256: sha('words'), bytes: 5, type: null, mtimeMs: 0 });
});

test('other sound behind an ID3 tag is named and not taken for an MP3', async () => {
  // A tag of `n` bytes, as some programs also put in front of AAC and FLAC. With bit 4 of the flags the tag has a footer of ten more.
  const id3 = (n, rest, footer = false) => cat('ID3', Buffer.from([4, 0, footer ? 0x10 : 0, 0, n >> 14, n >> 7 & 127, n & 127]), Buffer.alloc(n + (footer ? 10 : 0)), rest);
  const aac = cat(hex('fff150800d7ffc'), Buffer.alloc(200));
  for (const [body, saw] of [[aac, 'an AAC sound file'], ['fLaC', 'a FLAC sound file'], ['OggS', 'an Ogg file']]) {
    for (const head of [id3(35, body), id3(300, body), id3(35, body, true)]) assert.deepEqual(media.sniff(head), { type: null, saw });
  }
  const ws = workspace({ 'song.mp3': id3(35, aac), 'real.mp3': id3(35, MP3) });
  await refused(media.inspect(ws, 'song.mp3', { kind: 'audio' }), 'song.mp3 is an AAC sound file, and an audio production takes MP3 or WAV.', ws);
  assert.deepEqual(media.list(ws, { kind: 'audio' }).files.map((f) => f.rel), ['real.mp3']);
  // Anything else behind the tag, and a tag that is longer than what is read, stays an MP3.
  for (const head of [id3(35, MP3), id3(35, Buffer.alloc(300)), id3(35, ''), id3(17269, aac).subarray(0, 4096), id3(4086, aac).subarray(0, 4096)]) assert.deepEqual(media.sniff(head), { type: 'mp3' });
});

test('an SVG with a namespace prefix is refused as what it is', async () => {
  const words = 'an SVG whose elements carry a namespace prefix, which this app does not take', ns = 'http://www.w3.org/2000/svg';
  const et = `<ns0:svg xmlns:ns0="${ns}" width="8" height="8"><ns0:circle r="4" /></ns0:svg>`;
  for (const head of [et, `<?xml version='1.0' encoding='utf-8'?>\n${et}`, `<svg:svg width="${'8'.repeat(200)}" xmlns="http://example.com/" xmlns:svg = '${ns}'>`]) assert.deepEqual(media.sniff(Buffer.from(head)), { type: null, saw: words });
  // A prefix that is not bound to SVG in that same tag makes it no SVG.
  for (const head of ['<svg:svg/>', '<a:svg xmlns:a="http://example.com/">', `<a:svg xmlns:b="${ns}">`, `<a:svg><b xmlns:a="${ns}"/>`]) {
    assert.deepEqual(media.sniff(Buffer.from(head)), { type: null, saw: 'plain text' });
    assert.deepEqual(media.sniff(Buffer.from('<?xml version="1.0"?>' + head)), { type: null, saw: 'an XML file' });
  }
  const ws = workspace({ 'et.svg': et });
  await refused(media.inspect(ws, 'et.svg', { kind: 'image' }), `et.svg is ${words}. Save it as plain SVG, then try again.`, ws);
  await refused(media.inspect(ws, 'et.svg', { kind: 'audio' }), `et.svg is ${words}, and an audio production takes MP3 or WAV.`, ws);
});

test('a type that does not fit the production is refused with what the bytes are', async () => {
  const ws = workspace({ 'clip.mp4': MP4, 'page.png': HTML, 'words.mp3': 'just words', 'movie.png': MP4, 'photo.jpg': ftyp('heic'), 'a.webm': ebml('matroska'), 'song.wav': MP3, 'pic.svg': SVG, 'voice.webm': WEBM });
  const images = 'PNG, JPEG, GIF, WebP or SVG.';
  await refused(media.inspect(ws, 'clip.mp4', { kind: 'image' }), `clip.mp4 is an MP4 file, and this app takes MP4 as video. An image production takes ${images}`, ws);
  await refused(media.inspect(ws, 'movie.png', { kind: 'thumbnail' }), `movie.png is an MP4 file, and this app takes MP4 as video. A thumbnail production takes ${images}`, ws);
  await refused(media.inspect(ws, 'voice.webm', { kind: 'audio' }), 'voice.webm is a WebM file, and this app takes WebM as video. An audio production takes MP3 or WAV.', ws);
  await refused(media.inspect(ws, 'page.png', { kind: 'image' }), `page.png is an HTML page, and an image production takes ${images}`, ws);
  await refused(media.inspect(ws, 'photo.jpg', { kind: 'image' }), `photo.jpg is a HEIC image, and an image production takes ${images}`, ws);
  await refused(media.inspect(ws, 'words.mp3', { kind: 'audio' }), 'words.mp3 is plain text, and an audio production takes MP3 or WAV.', ws);
  await refused(media.inspect(ws, 'a.webm', { kind: 'video' }), 'a.webm is a Matroska video, and a video production takes MP4 or WebM.', ws);
  await refused(media.inspect(ws, 'song.wav', { kind: 'video' }), 'song.wav is an MP3 sound file, and a video production takes MP4 or WebM.', ws);
  await refused(media.inspect(ws, 'pic.svg', { kind: 'audio' }), 'pic.svg is an SVG image, and an audio production takes MP3 or WAV.', ws);
  for (const kind of ['script', '__proto__', 'toString', 7, {}]) await refused(media.inspect(ws, 'clip.mp4', { kind }), 'Only image, thumbnail, video or audio productions take a file.');
  assert.throws(() => media.list(ws, { kind: 'subtitles' }), { message: 'Only image, thumbnail, video or audio productions take a file.' });
});

test('a path that leaves the workspace, a folder, a missing file and an empty file are refused', async () => {
  const ws = workspace({ 'in/a.png': PNG, 'in/empty.png': '', 'in/.git/b.png': PNG, 'out.png': PNG });
  const inn = path.join(ws, 'in');
  await refused(media.inspect(inn, '../out.png'), 'Paths must stay inside the project workspace.', ws);
  await refused(media.inspect(inn, 'x/../../out.png'), 'Paths must stay inside the project workspace.', ws);
  await refused(media.inspect(inn, path.join(inn, 'a.png')), 'Use a path relative to the project workspace.');
  await refused(media.inspect(inn, 'C:\\a.png'), 'Use a path relative to the project workspace.');
  await refused(media.inspect(inn, '.GIT/b.png'), /repository folder/);
  await refused(media.inspect(inn, '.'), '. is a folder, not a file.', ws);
  await refused(media.inspect(ws, 'in'), 'in is a folder, not a file.', ws);
  await refused(media.inspect(inn, 'none.png'), 'none.png cannot be found.', ws);
  await refused(media.inspect(inn, 'a.png/b.png'), 'a.png/b.png cannot be found.', ws);
  await refused(media.inspect(inn, 'empty.png'), 'empty.png is empty.', ws);
  await refused(media.inspect(inn, 'empty.png', { kind: 'image' }), 'empty.png is empty.', ws);
  for (const rel of [undefined, null, 7, 'a\nb']) await refused(media.inspect(inn, rel), 'Give a short relative path.');
  await refused(media.inspect(path.join(ws, 'gone'), 'a.png'), 'The folder of this project cannot be opened.', ws);
  assert.throws(() => media.list(path.join(ws, 'gone')), { message: 'The folder of this project cannot be opened.' });
  for (const [rel, why] of [['none.png', 'missing'], ['empty.png', 'empty'], ['.', 'not a file']]) await assert.rejects(media.inspect(inn, rel), { why });
});

test('a link is refused, in the file and in the folders before it', { skip: !POSIX }, async (t) => {
  const ws = workspace({ 'in/a.png': PNG, 'secret/s.png': PNG });
  const inn = path.join(ws, 'in');
  fs.symlinkSync(path.join(ws, 'secret', 's.png'), path.join(inn, 'l.png'));
  fs.symlinkSync(path.join(ws, 'secret'), path.join(inn, 'door'));
  await refused(media.inspect(inn, 'l.png'), 'Symbolic links are not followed.');
  await refused(media.inspect(inn, 'door/s.png'), 'Symbolic links are not followed.');

  // The file becomes a link after its path was checked: what it points to is never opened.
  const a = path.join(inn, 'a.png');
  const seen = watch(t, { onOpen: () => { fs.rmSync(a); fs.symlinkSync(path.join(ws, 'secret', 's.png'), a); } });
  await refused(media.inspect(inn, 'a.png'), 'a.png is a link. Links are not followed: choose the file itself.', ws);
  assert.deepEqual(seen.opened, []);
});

test('a folder that becomes a link while the file is opened gives no hash of what is behind it', { skip: !POSIX }, async (t) => {
  for (const back of [false, true]) await t.test(back ? 'and is put back at once' : 'and stays one', async (t2) => {
    const ws = workspace({ 'in/sub/a.png': PNG, 'secret/a.png': cat(PNG, 'secret') });
    const sub = path.join(ws, 'in', 'sub'), kept = path.join(ws, 'kept');
    const undo = () => { fs.rmSync(sub); fs.renameSync(kept, sub); };
    watch(t2, { onOpen: () => { fs.renameSync(sub, kept); fs.symlinkSync(path.join(ws, 'secret'), sub); } });
    if (back) { const lstat = fs.promises.lstat; let once = false; t2.mock.method(fs.promises, 'lstat', (...args) => { if (!once) { once = true; undo(); } return lstat.apply(fs.promises, args); }); }
    await refused(media.inspect(path.join(ws, 'in'), 'sub/a.png'), back ? /^sub\/a\.png changed while it was read/ : 'Symbolic links are not followed.', ws);
  });
});

test('a named pipe is refused and does not hang', { skip: !POSIX }, async () => {
  const ws = workspace();
  const pipe = path.join(ws, 'pipe.png');
  execFileSync('mkfifo', [pipe]);
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(Error('it waited for the pipe')), 3000); });
  try {
    await refused(Promise.race([media.inspect(ws, 'pipe.png'), late]), 'pipe.png is not an ordinary file.');
    await refused(Promise.race([media.bringIn(pipe, ws), late]), 'pipe.png is not an ordinary file.');
  } finally {
    clearTimeout(timer);
    fs.closeSync(fs.openSync(pipe, fs.constants.O_RDWR | fs.constants.O_NONBLOCK)); // lets a reader that did wait go
  }
  assert.deepEqual(media.list(ws), { files: [], more: false, leftOut: 0, tooLarge: 0 });
});

test('a file that changes while it is read gives no hash', async (t) => {
  const size = 600 * 1024;
  const changes = {
    'it grows': (abs) => fs.appendFileSync(abs, 'more'),
    'it shrinks': (abs) => fs.truncateSync(abs, 300 * 1024),
    'it is written over, at the same length': (abs) => { const fd = fs.openSync(abs, 'r+'); fs.writeSync(fd, 'X', 100); fs.closeSync(fd); fs.utimesSync(abs, 1700000100, 1700000100); },
    'it grows after its last byte was read, and its time is put back': { at: 4, change: (abs) => { fs.appendFileSync(abs, 'more'); fs.utimesSync(abs, 1700000000, 1700000000); } },
    'it is short for a moment, and its size and time are put back': { at: 3, first: (abs) => fs.truncateSync(abs, 300 * 1024), change: (abs) => { fs.truncateSync(abs, size); fs.utimesSync(abs, 1700000000, 1700000000); } },
    // Windows does not let a file be put over one that is open. There the open one is moved aside first.
    ...(process.platform === 'win32' ? {} : { 'another file takes its place': (abs) => { fs.writeFileSync(abs + '.new', Buffer.alloc(size)); fs.renameSync(abs + '.new', abs); } }),
    'it is moved aside and another file takes its place': (abs) => { fs.renameSync(abs, abs + '.old'); fs.writeFileSync(abs, Buffer.alloc(size)); fs.utimesSync(abs, 1700000000, 1700000000); },
    'it is removed': (abs) => fs.rmSync(abs),
  };
  for (const [what, change] of Object.entries(changes)) await t.test(what, async (t2) => {
    const ws = workspace({ 'a.png': cat(PNG, Buffer.alloc(size - PNG.length)), 'home/x': '' });
    age(ws, 'a.png', 0);
    const abs = path.join(ws, 'a.png');
    const { at = 1, first = null, change: then = change } = change;
    watch(t2, { onRead: (n) => { if (first && n === 1) first(abs); if (n === at) then(abs); } });
    const words = what === 'it is removed' ? 'a.png cannot be found.' : 'a.png changed while it was read. Wait until nothing writes to it, then try again.';
    await refused(media.inspect(ws, 'a.png'), words, ws);
  });
  await t.test('it grows without end', async (t2) => {
    const ws = workspace({ 'a.png': cat(PNG, Buffer.alloc(size)) });
    const abs = path.join(ws, 'a.png');
    const seen = watch(t2, { onRead: () => { if (seen.reads < 50) fs.appendFileSync(abs, Buffer.alloc(300 * 1024)); } });
    await refused(media.inspect(ws, 'a.png'), /changed while it was read/);
    assert.ok(seen.reads <= 4, `${seen.reads} reads: it followed the file`);
  });
});

test('the size limit is judged before the file is read', async (t) => {
  const ws = workspace({ 'a.png': PNG, 'b.png': cat(PNG, Buffer.alloc(3000)) });
  const seen = watch(t);
  assert.equal((await media.inspect(ws, 'a.png', { limits: { bytes: PNG.length } })).bytes, PNG.length);
  const reads = seen.reads;
  await refused(media.inspect(ws, 'b.png', { limits: { bytes: 2048 } }), 'b.png is 3 KB, and 2 KB is the most a media file may be.', ws);
  await refused(media.bringIn(path.join(ws, 'b.png'), ws, { limits: { bytes: 2048 } }), 'b.png is 3 KB, and 2 KB is the most a media file may be.', ws);
  assert.equal(seen.reads, reads);
  assert.deepEqual(parts(ws), []);
});

test('a file that cannot be opened or read is told in a sentence, without its path or a code', async (t) => {
  const ws = workspace({ 'a.png': PNG }), says = 'a.png could not be read. Check that the file can be opened, then try again.';
  const no = (code) => { throw Object.assign(Error(`${code}: no luck, open '${path.join(ws, 'a.png')}'`), { code }); };
  await t.test('at opening', async (t2) => {
    watch(t2, { onOpen: () => no('EACCES') });
    await refused(media.inspect(ws, 'a.png'), says, ws);
  });
  await t.test('at a read', async (t2) => {
    watch(t2, { onRead: () => no('EIO') });
    await refused(media.inspect(ws, 'a.png'), says, ws);
  });
});

test('reading can be stopped', async (t) => {
  const ws = workspace({ 'a.png': cat(PNG, Buffer.alloc(2 * 1024 * 1024)) });
  const stop = new AbortController();
  const seen = watch(t, { onRead: (n) => { if (n === 2) stop.abort(); } });
  await refused(media.inspect(ws, 'a.png', { signal: stop.signal }), 'Reading a.png was stopped.', ws);
  assert.equal(seen.reads, 2);
});

test('hashing a large file leaves the app running', async () => {
  const ws = workspace({ 'a.png': PNG });
  fs.truncateSync(path.join(ws, 'a.png'), 64 * 1024 * 1024);
  let ticks = 0;
  const timer = setInterval(() => { ticks++; }, 1);
  try {
    const got = await media.inspect(ws, 'a.png', { kind: 'image' });
    assert.equal(got.bytes, 64 * 1024 * 1024);
  } finally { clearInterval(timer); }
  assert.ok(ticks >= 5, `the timer fired ${ticks} times`);
});

test('the list holds the files that fit, newest first', () => {
  const ws = workspace({ 'old.png': PNG, 'media/new.dat': JPEG, 'media/deep/mid.svg': SVG, 'b/same.png': PNG, 'a/same.png': PNG, 'clip.mp4': MP4, 'song.mp3': MP3, 'fake.png': HTML, 'notes.txt': 'x', 'empty.png': '' });
  for (const [i, rel] of ['clip.mp4', 'old.png', 'b/same.png', 'media/deep/mid.svg', 'song.mp3', 'media/new.dat'].entries()) age(ws, rel, i * 10);
  age(ws, 'a/same.png', 20);
  const images = media.list(ws, { kind: 'thumbnail' });
  assert.deepEqual(images.files.map((f) => f.rel), ['media/new.dat', 'media/deep/mid.svg', 'a/same.png', 'b/same.png', 'old.png']);
  assert.equal(images.more, false);
  assert.deepEqual(images.files[0], { rel: 'media/new.dat', bytes: JPEG.length, mtimeMs: 1700000050000, type: 'jpeg' });
  assert.deepEqual(media.list(ws, { kind: 'audio' }).files.map((f) => f.rel), ['song.mp3']);
  assert.deepEqual(media.list(ws, { kind: 'video' }).files.map((f) => f.type), ['mp4']);
  assert.equal(media.list(ws).files.length, 7, 'without a kind, every file of a known type');
});

test('the list stays within its limits and says when there is more', () => {
  const ws = workspace({ '1.png': PNG, '2.png': PNG, '3.png': PNG, 'a/4.png': PNG, 'a/b/5.png': PNG });
  ['3.png', '1.png', '2.png', 'a/4.png', 'a/b/5.png'].forEach((rel, i) => age(ws, rel, -i));
  const get = (limits) => { const got = media.list(ws, { kind: 'image', limits }); return [got.files.map((f) => f.rel).join(' '), got.more]; };
  assert.deepEqual(get(), ['3.png 1.png 2.png a/4.png a/b/5.png', false]);
  assert.deepEqual(get({ list: 5 }), ['3.png 1.png 2.png a/4.png a/b/5.png', false]);
  assert.deepEqual(get({ list: 2 }), ['3.png 1.png', true]);
  assert.deepEqual(get({ depth: 2 }), ['3.png 1.png 2.png a/4.png a/b/5.png', false]);
  assert.deepEqual(get({ depth: 1 }), ['3.png 1.png 2.png a/4.png', true]);
  assert.deepEqual(get({ depth: 0 }), ['3.png 1.png 2.png', true]);
  // Seven entries in all: five files and two folders. The ones near the top are seen first.
  assert.deepEqual(get({ walk: 7 }), ['3.png 1.png 2.png a/4.png a/b/5.png', false]);
  assert.deepEqual(get({ walk: 6 }), ['3.png 1.png 2.png a/4.png', true]);
  assert.deepEqual(get({ walk: 4 }), ['3.png 1.png 2.png', true]);
});

test('a walk that reached its limit reads no further', (t) => {
  const ws = workspace(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`${i}.png`, PNG])));
  const open = fs.openSync;
  let opened = 0;
  t.mock.method(fs, 'openSync', (...args) => { opened++; return open.apply(fs, args); });
  const got = media.list(ws, { limits: { walk: 10 } });
  assert.deepEqual([got.files.length, got.more, opened], [10, true, 10]);
});

test('no more than the first 4096 bytes of a file are read for the list', (t) => {
  const ws = workspace({ 'a.png': cat(PNG, Buffer.alloc(100000)) });
  const read = fs.readSync;
  let bytes = 0;
  t.mock.method(fs, 'readSync', (...args) => { const n = read.apply(fs, args); bytes += n; return n; });
  assert.equal(media.list(ws).files.length, 1);
  assert.equal(bytes, 4096);
});

test('a repository folder, a name the file tools refuse and a copy that is not finished are not listed', () => {
  const ws = workspace({ 'a.png': PNG, '.git/b.png': PNG, 'sub/.GIT/c.png': PNG, 'other/git~1/d.png': PNG, 'x/.g\u200cit/e.png': PNG,
    'media/.bring-in-0f0f0f0f-0000-4000-8000-000000000000.part': PNG, 'media/.mine.png': PNG });
  if (POSIX) put(ws, { 'nul/f.png': PNG, 'con.png': PNG, 'what?.png': PNG, 'back\\slash.png': PNG });
  put(ws, { 'back/slash.png': PNG });
  assert.deepEqual(media.list(ws).files.map((f) => f.rel).sort(), ['a.png', 'back/slash.png', 'media/.mine.png']);
});

test('a file swapped for a link or a pipe after it was seen is not followed, not waited for and not read', { skip: !POSIX }, (t) => {
  const ws = workspace({ 'in/a.png': PNG, 'in/b.png': PNG, 'secret.png': PNG }), b = path.join(ws, 'in', 'b.png');
  const open = fs.openSync, stat = fs.fstatSync, read = fs.readSync;
  let become = null, reads = 0;
  t.mock.method(fs, 'openSync', (at, ...rest) => { if (at === b && become) { fs.rmSync(b); become(); become = null; } return open.call(fs, at, ...rest); });
  t.mock.method(fs, 'fstatSync', (...args) => { const st = stat.apply(fs, args); if (!st.isFile()) st.size = 8; return st; }); // a pipe tells how much it holds, as on macOS
  t.mock.method(fs, 'readSync', (...args) => { reads++; return read.apply(fs, args); });
  for (const as of [() => fs.symlinkSync(path.join(ws, 'secret.png'), b), () => execFileSync('mkfifo', [b])]) {
    fs.rmSync(b, { force: true });
    fs.writeFileSync(b, PNG);
    become = as;
    reads = 0;
    assert.deepEqual(media.list(path.join(ws, 'in')).files.map((f) => f.rel), ['a.png']);
    assert.equal(reads, 1);
  }
});

test('files the file tools refuse by name are counted, and only those that fit', { skip: !POSIX }, () => {
  const ws = workspace({ 'a.png': PNG, 'Ready?.png': PNG, 'Scene 1: intro.png': PNG, 'back\\slash.png': PNG, 'What?.txt': 'words', 'Why?.mp3': MP3,
    'Act 1: shots/one.png': PNG, 'Act 1: shots/deeper/two.png': PNG, 'Act 1: shots/three.txt': 'words', '.git/x.png': PNG, 'Act 1: shots/.GIT/y.png': PNG, 'Git: how to.png': PNG });
  fs.symlinkSync(path.join(ws, 'a.png'), path.join(ws, 'Link?.png'));
  fs.writeFileSync(path.join(ws, '.bring-in-00000000-0000-4000-8000-000000000000.part'), PNG);
  const got = media.list(ws, { kind: 'image' });
  assert.deepEqual([got.files.map((f) => f.rel), got.leftOut, got.tooLarge, got.more], [['a.png'], 6, 0, false]);
  assert.equal(media.list(ws, { kind: 'audio' }).leftOut, 1);
  assert.equal(media.list(ws, { kind: 'video' }).leftOut, 0);
});

test('a file over the size limit is not offered, and is counted', async () => {
  const ws = workspace({ 'small.mp4': MP4, 'large.mp4': cat(MP4, Buffer.alloc(100)), 'large.png': cat(PNG, Buffer.alloc(4000)) }), limits = { bytes: MP4.length };
  const got = media.list(ws, { kind: 'video', limits });
  assert.deepEqual([got.files.map((f) => f.rel), got.tooLarge, got.leftOut, got.more], [['small.mp4'], 1, 0, false]);
  assert.equal((await media.inspect(ws, 'small.mp4', { kind: 'video', limits })).bytes, MP4.length, 'what is listed is taken');
  await refused(media.inspect(ws, 'large.mp4', { kind: 'video', limits }), /is the most a media file may be/);
  assert.equal(media.list(ws, { kind: 'video' }).files.length, 2);
});

test('links are not listed and not followed', { skip: !POSIX }, () => {
  const ws = workspace({ 'in/a.png': PNG, 'secret/s.png': PNG });
  fs.symlinkSync(path.join(ws, 'secret', 's.png'), path.join(ws, 'in', 'l.png'));
  fs.symlinkSync(path.join(ws, 'secret'), path.join(ws, 'in', 'door'));
  fs.symlinkSync('..', path.join(ws, 'in', 'loop'));
  assert.deepEqual(media.list(path.join(ws, 'in')).files.map((f) => f.rel), ['a.png']);
});

test('a file or a folder that cannot be read is left out, and the rest is listed', (t) => {
  const ws = workspace({ 'a.png': PNG, 'b.png': PNG, 'c/d.png': PNG, 'e/f.png': PNG });
  const open = fs.openSync, opendir = fs.opendirSync;
  const no = (at) => { throw Object.assign(Error(`EACCES: permission denied, open '${at}'`), { code: 'EACCES' }); };
  let lost = ''; // the first file that is opened, so that others come after it whatever the order
  t.mock.method(fs, 'openSync', (at, ...rest) => { if (!lost || at === lost) no(lost = at); return open.call(fs, at, ...rest); });
  t.mock.method(fs, 'opendirSync', (at, ...rest) => (path.basename(String(at)) === 'c' ? no(at) : opendir.call(fs, at, ...rest)));
  const files = media.list(ws).files.map((f) => f.rel).sort();
  assert.deepEqual(files, ['a.png', 'b.png', 'e/f.png'].filter((rel) => path.join(ws, rel) !== lost));
  assert.equal(files.length, 2);
});

test('a file is brought in once, whole, under media/', async (t) => {
  const from = workspace({ 'My Clip.mp4': cat(MP4, Buffer.alloc(700 * 1024, 3)) }), ws = workspace();
  const body = fs.readFileSync(path.join(from, 'My Clip.mp4'));
  const seen = watch(t);
  assert.deepEqual(await media.bringIn(path.join(from, 'My Clip.mp4'), ws, { kind: 'video' }), { rel: 'media/My-Clip.mp4', sha256: sha(body), bytes: body.length, type: 'mp4' });
  assert.equal(seen.opened.filter((f) => f.startsWith(from)).length, 1, 'the file is opened once');
  assert.deepEqual(parts(ws), ['My-Clip.mp4']);
  assert.deepEqual(fs.readFileSync(path.join(ws, 'media', 'My-Clip.mp4')), body);
  assert.deepEqual(fs.readFileSync(path.join(from, 'My Clip.mp4')), body, 'the owner\'s file is as it was');
  assert.equal((await media.inspect(ws, 'media/My-Clip.mp4', { kind: 'video' })).sha256, sha(body));
});

test('the copy gets a safe name whose extension fits what the file is', async () => {
  const from = workspace(), ws = workspace();
  const cases = [
    ['a b (1).PNG', PNG, 'a-b-1.png'], ['noext', PNG, 'noext.png'], ['clip.mp4', PNG, 'clip.png'], ['photo.JPEG', JPEG, 'photo.jpeg'], ['photo.heic', JPEG, 'photo.jpg'],
    ['...png', PNG, 'image.png'], ['.png', PNG, 'png.png'], ['take 1.2', WAV, 'take-1.2.wav'], ['\u00dcber caf\u00e9.svg', Buffer.from(SVG), 'Uber-cafe.svg'],
    ['\u6771\u4eac.webm', WEBM, 'video.webm'], ['--help.gif', cat('GIF89a', hex('0100')), 'help.gif'], ['.git', PNG, 'git.png'], ['git~1', PNG, 'git-1.png'],
    ['\u202egnp.exe', PNG, 'gnp.png'], ['x'.repeat(200) + '.webp', riff('WEBP'), 'x'.repeat(74) + '.webp'], ['film.m4v', MP4, 'film.m4v'],
    ...(POSIX ? [['CON.png', PNG, '_CON.png'], ['con', PNG, '_con.png'], ['nul.tar.mp3', MP3, '_nul.tar.mp3'], ['com\u00b9.png', PNG, '_com1.png'], ['a\nb<c>:d|e?.png', PNG, 'a-b-c-d-e.png'], ['up\\..\\x.png', PNG, 'up-..-x.png'], ['end. .png', PNG, 'end.png']] : []),
  ];
  for (const [name, body, want] of cases) {
    fs.writeFileSync(path.join(from, name), body);
    const got = await media.bringIn(path.join(from, name), ws);
    assert.equal(got.rel, `media/${want}`, JSON.stringify(name));
    assert.ok(want.length <= 80 && /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(want));
    assert.equal((await media.inspect(ws, got.rel)).sha256, sha(body), 'the file tools take the name');
    fs.rmSync(path.join(from, name));
    fs.rmSync(path.join(ws, ...got.rel.split('/')));
  }
  await refused(media.bringIn(path.join(from, 'sub') + path.sep + '..', ws), /cannot be found|is a folder/);
  fs.mkdirSync(path.join(from, 'sub'));
  await refused(media.bringIn(path.join(from, 'sub') + path.sep + '..', ws), '.. is a folder, not a file.', from);
});

test('nothing is overwritten: a taken name gets a number', async (t) => {
  const from = workspace({ 'a.png': PNG, ['y'.repeat(90) + '.png']: PNG }), ws = workspace({ 'media/a.png': 'mine', 'media/a-2.png/inside.txt': 'a folder' });
  const src = path.join(from, 'a.png');
  assert.equal((await media.bringIn(src, ws)).rel, 'media/a-3.png');
  assert.equal((await media.bringIn(src, ws)).rel, 'media/a-4.png');
  if (POSIX) {
    fs.symlinkSync(path.join(from, 'nowhere.png'), path.join(ws, 'media', 'a-5.png'));
    assert.equal((await media.bringIn(src, ws)).rel, 'media/a-6.png', 'a link that leads nowhere is a taken name');
    assert.equal(fs.existsSync(path.join(from, 'nowhere.png')), false);
  }
  const two = await Promise.all([1, 2].map(() => media.bringIn(path.join(from, 'y'.repeat(90) + '.png'), ws)));
  assert.deepEqual(two.map((x) => x.rel).sort(), [`media/${'y'.repeat(74)}-2.png`, `media/${'y'.repeat(75)}.png`]);
  assert.equal(fs.readFileSync(path.join(ws, 'media', 'a.png'), 'utf8'), 'mine');

  // A file turns up under the free name at the last moment, when the copy is complete.
  const open = fs.openSync;
  let turned = 0;
  t.mock.method(fs, 'openSync', (file, how, ...rest) => { if (how === 'wx' && String(file).endsWith('late.png') && !turned++) fs.writeFileSync(file, 'just in time'); return open.call(fs, file, how, ...rest); });
  fs.renameSync(src, path.join(from, 'late.png'));
  assert.equal((await media.bringIn(path.join(from, 'late.png'), ws)).rel, 'media/late-2.png');
  assert.equal(fs.readFileSync(path.join(ws, 'media', 'late.png'), 'utf8'), 'just in time');
  assert.equal(turned, 1);
  assert.equal(parts(ws).some((f) => f.endsWith('.part')), false);
});

test('nothing can be written under the name between its claim and the copy', async () => {
  const from = workspace({ 'logo.png': PNG }), ws = workspace();
  const to = path.join(ws, 'media', 'logo.png');
  for (let round = 0; round < 25; round++) {
    // Another part of the app, in the moments in which this one waits for something.
    let done = false, empty = 0;
    const look = () => { if (done) return; try { if (!fs.statSync(to).size) { empty++; fs.writeFileSync(to, 'an approved write'); } } catch { /* not there yet */ } setImmediate(look); };
    look();
    try { assert.equal((await media.bringIn(path.join(from, 'logo.png'), ws)).rel, 'media/logo.png'); } finally { done = true; }
    assert.equal(empty, 0, 'the empty file that holds the name was seen, and what was written into it is lost');
    fs.rmSync(to);
  }
});

test('contents that are known already are not kept twice', async (t) => {
  const from = workspace({ 'copy.png': PNG }), ws = workspace({ 'art/logo.png': PNG }), src = path.join(from, 'copy.png');
  const is = { sha256: sha(PNG), bytes: PNG.length, type: 'png' }, asked = [];
  const got = await media.bringIn(src, ws, { kind: 'image', known: async (hash) => { asked.push([hash, parts(ws).length, parts(ws)[0].endsWith('.part')]); return { assetId: 'x', version: 3, path: 'art/logo.png' }; } });
  assert.deepEqual(got, { rel: 'art/logo.png', ...is, already: true });
  assert.deepEqual(asked, [[sha(PNG), 1, true]], 'asked once, before the copy has a name');
  assert.deepEqual(parts(ws), []);
  assert.deepEqual(await media.bringIn(src, ws, { known: async () => null }), { rel: 'media/copy.png', ...is });
  await t.test('and a question that fails leaves nothing behind', async () => {
    await assert.rejects(media.bringIn(src, ws, { known: async () => { throw Error('The database is closed.'); } }), { message: 'The database is closed.' });
    assert.deepEqual(parts(ws), ['copy.png']);
  });
});

test('what a crash left of a copy is removed by the next one, and a copy that still runs is not', async (t) => {
  const id = '00000000-0000-4000-8000-00000000000', left = (n) => `.bring-in-${id}${n}.part`;
  const from = workspace({ 'a.png': PNG, 'b.png': cat(PNG, Buffer.alloc(600 * 1024)) });
  const keep = { 'media/x.part': 'mine', ['media/' + left(3) + '.txt']: 'mine', ['media/sub/' + left(4)]: 'mine', [left(5)]: 'mine', ['media/' + left(6) + '/x.txt']: 'a folder' };
  const ws = workspace({ ['media/' + left(1)]: 'half', ['media/' + left(2)]: 'half', ...keep });
  assert.equal(media.list(ws).files.length, 0);
  assert.equal(parts(ws).includes(left(1)), true, 'looking at the files removes nothing: the command line does that too, beside the window');
  let first = null;
  watch(t, { onRead: (n, file) => {
    if (first || !file.endsWith('b.png') || !parts(ws).some((f) => /^\.bring-in-.*\.part$/.test(f) && !f.includes(id))) return; // not before its part file is there
    first = media.bringIn(path.join(from, 'a.png'), ws);
  } });
  const second = await media.bringIn(path.join(from, 'b.png'), ws);
  assert.deepEqual([second.rel, second.bytes, (await first).rel], ['media/b.png', PNG.length + 600 * 1024, 'media/a.png']);
  for (const rel of Object.keys(keep)) assert.equal(fs.existsSync(path.join(ws, ...rel.split('/'))), true, rel);
  assert.deepEqual(parts(ws), [left(3) + '.txt', left(6), 'a.png', 'b.png', 'sub', 'x.part'].sort());
});

test('nothing is swept through a link', { skip: !POSIX }, async () => {
  const name = '.bring-in-00000000-0000-4000-8000-000000000001.part', outside = workspace({ [name]: 'not ours', 'x.txt': 'x' }), from = workspace({ 'a.png': PNG });
  const ws = workspace(), other = workspace({ 'media/y.txt': 'y' });
  fs.symlinkSync(outside, path.join(ws, 'media'));
  await refused(media.bringIn(path.join(from, 'a.png'), ws), /is not a real folder/);
  assert.equal(fs.readFileSync(path.join(outside, name), 'utf8'), 'not ours');
  fs.symlinkSync(path.join(outside, 'x.txt'), path.join(other, 'media', name));
  await media.bringIn(path.join(from, 'a.png'), other);
  assert.equal(fs.lstatSync(path.join(other, 'media', name)).isSymbolicLink(), true);
});

test('when the app quits, a copy that runs stops and leaves nothing', async (t) => {
  const from = workspace({ 'a.png': cat(PNG, Buffer.alloc(900 * 1024)) }), ws = workspace(), src = path.join(from, 'a.png');
  let during = null, after = null;
  const seen = watch(t, { onRead: (n) => { if (n === 2) { during = parts(ws); media.stopBringIns(); after = parts(ws); } } });
  await refused(media.bringIn(src, ws), 'Reading a.png was stopped.', from);
  assert.match(during.join(), /^\.bring-in-[0-9a-f-]{36}\.part$/);
  assert.deepEqual([after, parts(ws)], [[], []], 'it is gone before the call returns: the app does not wait');
  assert.equal(seen.reads, 2);
  // At the very end, when all is copied and only the name is missing.
  t.mock.restoreAll();
  await refused(media.bringIn(src, ws, { known: async () => { media.stopBringIns(); return null; } }), 'Bringing in a.png was stopped.', from);
  assert.deepEqual(parts(ws), []);
  // Stopping is about the copies of that moment. The next one is not refused for it.
  media.stopBringIns();
  assert.equal((await media.bringIn(src, ws)).rel, 'media/a.png');
});

test('a name that is taken 999 times is refused', async () => {
  const from = workspace({ 'a.png': PNG }), ws = workspace({ 'media/a.png': '' });
  for (let n = 2; n <= 999; n++) fs.writeFileSync(path.join(ws, 'media', `a-${n}.png`), '');
  await refused(media.bringIn(path.join(from, 'a.png'), ws), 'media/ already holds 999 files with this name. Give the file another name and try again.', ws);
  assert.equal(parts(ws).length, 999);
});

test('a name in a sentence is short and cannot turn the line around', { skip: !POSIX }, async () => {
  const from = workspace(), ws = workspace();
  fs.writeFileSync(path.join(from, 'a\nb\u202egnp.html'), HTML);
  await refused(media.bringIn(path.join(from, 'a\nb\u202egnp.html'), ws, { kind: 'audio' }), 'a?b?gnp.html is an HTML page, and an audio production takes MP3 or WAV.');
  await refused(media.inspect(ws, 'z\u202e' + 'z'.repeat(200)), `z?${'z'.repeat(77)}\u2026 cannot be found.`);
  // What shows nothing is a “?” too, as on the page: two names that look alike are told apart.
  await refused(media.inspect(ws, 'a\u200b\u00ad\u061c\u2060\u2800\ufeff.png'), 'a??????.png cannot be found.');
});

test('a file of the wrong type is refused before anything is written', async () => {
  const from = workspace({ 'page.png': HTML, 'clip.mp4': MP4, 'empty.png': '' }), ws = workspace();
  const at = (name) => path.join(from, name);
  await refused(media.bringIn(at('page.png'), ws, { kind: 'image' }), 'page.png is an HTML page, and an image production takes PNG, JPEG, GIF, WebP or SVG.', from);
  await refused(media.bringIn(at('clip.mp4'), ws, { kind: 'image' }), 'clip.mp4 is an MP4 file, and this app takes MP4 as video. An image production takes PNG, JPEG, GIF, WebP or SVG.', from);
  await refused(media.bringIn(at('page.png'), ws), 'page.png is an HTML page, and a production takes PNG, JPEG, GIF, WebP, SVG, MP4, WebM, MP3 or WAV.', from);
  await refused(media.bringIn(at('empty.png'), ws), 'empty.png is empty.', from);
  await refused(media.bringIn(at('none.png'), ws), 'none.png cannot be found.', from);
  await refused(media.bringIn(from, ws), /is a folder, not a file\.$/, from);
  for (const source of ['page.png', './page.png', '', undefined, null, 7, at('a\0.png')]) await refused(media.bringIn(source, ws), 'Choose one file on this computer.');
  await refused(media.bringIn(at('clip.mp4'), ws, { kind: 'carousel' }), /^Only image/);
  assert.equal(fs.existsSync(path.join(ws, 'media')), false, 'not even the folder is made');
});

test('a link as the file to bring in is refused, whether or not the system can refuse it at opening', { skip: !POSIX }, async (t) => {
  const from = workspace({ 'secret.png': PNG }), ws = workspace();
  const link = path.join(from, 'l.png'), words = 'l.png is a link. Links are not followed: choose the file itself.';
  fs.symlinkSync(path.join(from, 'secret.png'), link);
  const seen = watch(t);
  await refused(media.bringIn(link, ws), words, from);
  assert.deepEqual(seen.opened, [], 'what it points to is not opened');
  t.mock.restoreAll();
  const without = watch(t, { flags: (f) => (typeof f === 'number' ? f & ~O_NOFOLLOW : f) }); // as on Windows
  await refused(media.bringIn(link, ws), words, from);
  assert.equal(without.reads, 0);
  assert.deepEqual(parts(ws), []);
});

test('a media folder that is a link or a file is refused, and nothing goes through it', { skip: !POSIX }, async (t) => {
  const from = workspace({ 'a.png': PNG }), src = path.join(from, 'a.png');
  const words = 'media/ in this project is not a real folder. Nothing is written through a link or over a file: move it away and try again.';
  const outside = workspace(), ws = workspace();
  fs.symlinkSync(outside, path.join(ws, 'media'));
  await refused(media.bringIn(src, ws), words, ws);
  assert.deepEqual(fs.readdirSync(outside), []);
  await refused(media.bringIn(src, workspace({ media: 'a file' })), words);
  const dangling = workspace();
  fs.symlinkSync(path.join(outside, 'none'), path.join(dangling, 'media'));
  await refused(media.bringIn(src, dangling), words);
  assert.equal(fs.existsSync(path.join(outside, 'none')), false);

  // The folder is swapped for a link after it was looked at, just before the copy is begun.
  const late = workspace({ 'media/x.txt': 'x' });
  watch(t, { onOpen: (file, how) => { if (how === 'wx') { fs.renameSync(path.join(late, 'media'), path.join(late, 'was')); fs.symlinkSync(outside, path.join(late, 'media')); } } });
  await refused(media.bringIn(src, late), words, late);
  assert.deepEqual(fs.readdirSync(outside), [], 'the partial file is removed there too');
});

test('a copy that fails leaves no partial file and no name behind', async (t) => {
  const body = cat(PNG, Buffer.alloc(600 * 1024));
  const written = 'a.png could not be copied into media/ of this project. Check that the folder can be written to and that the disk has room, then try again.';
  const full = () => Object.assign(Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
  const make = () => ({ from: workspace({ 'a.png': body }), ws: workspace() });
  await t.test('the file changes while it is copied', async (t2) => {
    const { from, ws } = make(), src = path.join(from, 'a.png');
    let during = null;
    watch(t2, { onRead: (n) => { if (n === 2) { during = parts(ws); fs.appendFileSync(src, 'more'); } } });
    await refused(media.bringIn(src, ws), /^a\.png changed while it was read/, from);
    assert.match(during.join(), /^\.bring-in-[0-9a-f-]{36}\.part$/, 'until it is complete the copy has a name of its own');
    assert.deepEqual(parts(ws), []);
  });
  await t.test('the disk is full', async (t2) => {
    const { from, ws } = make();
    const open = fs.promises.open;
    t2.mock.method(fs.promises, 'open', async (file, how, ...rest) => { const h = await open.call(fs.promises, file, how, ...rest); if (how === 'wx') h.appendFile = async () => { throw full(); }; return h; });
    await refused(media.bringIn(path.join(from, 'a.png'), ws), written, ws);
    assert.deepEqual(parts(ws), []);
  });
  await t.test('the finished copy cannot be given its name', async (t2) => {
    const { from, ws } = make();
    t2.mock.method(fs, 'renameSync', () => { throw full(); });
    await refused(media.bringIn(path.join(from, 'a.png'), ws), written, ws);
    assert.deepEqual(parts(ws), []);
  });
});

// ---- Subtitles ----

const SRT = '1\n00:00:01,000 --> 00:00:04,000\nHello there.\nSecond line.\n\n2\n00:00:04,500 --> 00:01:00,000\n<i>Goodbye.</i>\n';
const VTT = 'WEBVTT - made by hand\nKind: captions\nLanguage: en\n\nNOTE a word\nto the reader\n\nSTYLE\n::cue { color: white }\n\nREGION\nid:one\n\nintro\n00:01.000 --> 00:04.000 align:start position:10%\nHello there.\n\n01:00:04.500 --> 01:01:00.000\nGoodbye.\n\n100:00:00.000 --> 100:00:01.000\n';
const vtt = (body) => `WEBVTT\n\n${body}`;

test('subtitles in both formats are counted', () => {
  const srt = { format: 'srt', cues: 2 };
  assert.deepEqual(media.parseSubtitles(SRT), srt);
  assert.deepEqual(media.parseSubtitles(SRT.replace(/\n/g, '\r\n')), srt);
  assert.deepEqual(media.parseSubtitles('\ufeff\n\n' + SRT.replace(/\n/g, '\r').trimEnd()), srt);
  assert.deepEqual(media.parseSubtitles(SRT.replace('\n\n2', '\n \n\n2 ')), srt, 'spaces on the empty line and after a number');
  assert.deepEqual(media.parseSubtitles(VTT), { format: 'vtt', cues: 3 });
  assert.deepEqual(media.parseSubtitles('\ufeff' + VTT.replace(/\n/g, '\r\n')), { format: 'vtt', cues: 3 });
  assert.deepEqual(media.parseSubtitles(vtt('00:01.000 --> 00:05.000\na\n\n00:01.000 --> 00:02.000\nb, at the same time')), { format: 'vtt', cues: 2 });
});

test('a fault in subtitles is refused with its line', () => {
  const srtTimes = 'the times of a cue belong here, written as 00:00:01,000 --> 00:00:04,000.', vttTimes = 'the times of a cue belong here, written as 00:01.000 --> 00:04.000.';
  const number = 'a cue begins with its number, such as 1. Subtitles in the WebVTT format have the word WEBVTT on the first line instead.';
  const stray = (what) => `there are times inside ${what}. Leave an empty line, without even a space in it, before the next cue.`;
  const order = 'this cue starts before the one above it. Put the cues in the order they are shown.', none = 'there is no cue in these subtitles.';
  const cases = [
    ['', 1, none], ['\n \n', 1, none], ['WEBVTT', 1, none], [vtt('NOTE only a note'), 1, none],
    ['Hello', 1, number], ['WEBVTTX\n\n' + SRT, 1, number], ['\n\nWEBVTT\n', 3, number], ['webvtt\n', 1, number], [SRT + '\nthree\n', 10, number], ['00:00:01,000 --> 00:00:04,000\nHello', 1, number],
    ['1', 1, srtTimes], ['1\n\n00:00:01,000 --> 00:00:04,000\nx', 2, srtTimes], [SRT.replace('01,000', '01.000'), 2, srtTimes], [SRT.replace('00:00:01', '0:00:01'), 2, srtTimes],
    [SRT.replace('00:00:04,500', '00:60:04,500'), 7, srtTimes], [SRT.replace(' --> 00:00:04', ' -> 00:00:04'), 2, srtTimes], [SRT.replace('04,000', '04,000 X1:10'), 2, srtTimes],
    ['1\n00:00:01,000 --> 00:00:04,000\n\n2\n', 2, 'this cue has no text under its times.'], ['1\n00:00:01,000 --> 00:00:04,000', 2, 'this cue has no text under its times.'],
    [SRT.replace('\n\n2', '\n2'), 6, stray('the text of a cue')],
    [SRT.replace('00:01:00,000', '00:00:04,400'), 7, 'this cue does not end after it starts.'], [SRT.replace('00:01:00,000', '00:00:04,500'), 7, 'this cue does not end after it starts.'],
    [SRT.replace('00:00:04,500', '00:00:00,999'), 7, order],
    [vtt('00:01,000 --> 00:02,000\nx'), 3, vttTimes], [vtt('name\nHello'), 4, vttTimes], [vtt('name'), 3, vttTimes], [vtt('name\n'), 4, vttTimes], [vtt('1:00:01.000 --> 1:00:02.000\nx'), 3, vttTimes],
    [vtt('00:01.000 --> 00:02.000align:start\nx'), 3, vttTimes], [vtt('00:01.000-->00:02.000\nx'), 3, vttTimes],
    [vtt('00:05.000 --> 00:04.000\nx'), 3, 'this cue does not end after it starts.'], [vtt('01:00:00.000 --> 01:00:01.000\nx\n\n59:59.000 --> 01:00:02.000\ny'), 6, order],
    // A player shows these as cues, although they stand where a reader sees a note or the text of another cue.
    [vtt('NOTE hidden\n00:01.000 --> 00:02.000\nBuy now'), 4, stray('a NOTE block')], [vtt('STYLE\n00:01.000 --> 00:02.000\nx'), 4, stray('a STYLE block')],
    ['WEBVTT\n00:01.000 --> 00:02.000\nx', 2, stray('the lines under WEBVTT')], [vtt('00:01.000 --> 00:02.000\nx\n \n00:03.000 --> 00:04.000\ny'), 6, stray('the text of a cue')],
  ];
  for (const [text, line, words] of cases) assert.throws(() => media.parseSubtitles(text), { message: `Line ${line}: ${words}` }, JSON.stringify(text));
  for (const text of [undefined, null, 7, Buffer.from(SRT)]) assert.throws(() => media.parseSubtitles(text), { message: 'Give the subtitles as text.' });
});

test('an arrow in the text of a cue is text in SRT, and is told as what it is in WebVTT', () => {
  const words = ['Press File --> Export', '-->', 'a --> b --> c', 'At 10:30 --> 11:15', '12 --> 14', '--> 00:00:02,000'];
  for (const line of words) {
    assert.deepEqual(media.parseSubtitles(SRT.replace('Second line.', line)), { format: 'srt', cues: 2 }, line);
    assert.throws(() => media.parseSubtitles(vtt(`00:01.000 --> 00:02.000\n${line}`)), { message: 'Line 4: WebVTT does not allow --> in the text of a cue. Write it in another way, such as ->.' }, line);
  }
  assert.throws(() => media.parseSubtitles(vtt('NOTE a --> b')), { message: 'Line 3: WebVTT does not allow --> in a NOTE block. Write it in another way, such as ->.' });
  // Times under a missing empty line are a cue that would be lost, also when they are not well written.
  for (const times of ['00:00:05,000 --> 00:00:06,000', '0:00:05.000 --> 0:00:06.000', ' 00:05-->00:06', '00:00:05,000  -->  00:00:06,000 X1:1']) {
    assert.throws(() => media.parseSubtitles(SRT.replace('Second line.', times)), { message: 'Line 4: there are times inside the text of a cue. Leave an empty line, without even a space in it, before the next cue.' }, times);
  }
});

test('subtitles have a limit of characters and of cues', () => {
  const cues = (n) => vtt(Array.from({ length: n }, () => '00:01.000 --> 00:02.000\nx\n').join('\n'));
  assert.equal(media.parseSubtitles(cues(5000)).cues, 5000);
  assert.throws(() => media.parseSubtitles(cues(5001)), { message: 'Line 15003: this is cue 5001, and 5000 is the most there may be.' });
  const pad = (n) => SRT + '\n'.repeat(n - SRT.length);
  assert.equal(media.parseSubtitles(pad(500000)).cues, 2);
  assert.throws(() => media.parseSubtitles(pad(500001)), { message: 'The subtitles are 500001 characters long, and 500000 is the most they may be.' });
});

test('hostile subtitles of the full length are judged in a moment', () => {
  const n = media.LIMITS.subtitles, fill = (start, s, end = '') => start + s.repeat(Math.floor((n - start.length - end.length) / s.length)) + end;
  const texts = [fill('', '\n'), fill('', ' '), fill('', '\r'), fill('', '1'), fill('', '1\n'), fill('', '1 ', 'x'), fill('1', ' ', 'x'), fill('1\n00:00:01,000', ' ', 'x'), fill('1\n00:00:01,000 --> 00:00:02,000', ' ', 'x'),
    fill('1\n00:00:01,000 --> 00:00:02,000\n', ' \t', 'x'), fill('1\n00:00:01,000 --> 00:00:02,000\n', '-- >'), fill('', '-->'), fill('1\n', '00:'),
    fill('WEBVTT', ' '), fill('WEBVTT\n', 'a\n'), fill('WEBVTT\n\n', '1'), fill('WEBVTT\n\n', '00:'), fill('WEBVTT\n\n', 'NOTE\n\n'), fill('WEBVTT\n\n00:01.000', '\t', 'x'),
    fill('WEBVTT\n\n00:01.000 --> 00:02.000', ' ', '\u2028'), fill('WEBVTT\n\n00:01.000 --> 00:02.000 ', 'a:b '), fill('WEBVTT\n\n00:01.000 --> 00:02.000\n', '--'),
    ...['00:', '0', '00:00', '1:1 --', '1:1 -->'].map((x) => fill('1\n00:00:01,000 --> 00:00:02,000\n', x))];
  for (const text of texts) {
    assert.ok(text.length > n - 10 && text.length <= n);
    const from = process.hrtime.bigint();
    try { media.parseSubtitles(text); } catch (e) { assert.match(e.message, /^Line \d+: /); }
    const ms = Number(process.hrtime.bigint() - from) / 1e6;
    assert.ok(ms < 1000, `${JSON.stringify(text.slice(0, 40))} took ${Math.round(ms)} ms`);
  }
});
