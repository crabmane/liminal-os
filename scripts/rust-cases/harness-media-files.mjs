// The files of the Media Studio: what a file is by its first bytes, its hash, the list, bringing one in, and
// subtitles. The heads and subtitles are those of the original's own test (lib/media-heads.json).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { put } from './lib/media-samples.mjs';
const files = createRequire(import.meta.url)('../../src/harness/media-files.js');
const own = JSON.parse(fs.readFileSync(new URL('./lib/media-heads.json', import.meta.url), 'utf8'));
const w = (rel, kind, salt = '', at = 0, times = 1) => ['put', ['work/' + rel, kind, salt, at, times]], look = (rel, kind, limits) => ['inspect', [rel, { kind, limits }]], list = (kind, limits) => ['list', [{ kind, limits }]], bring = (from, kind, more) => ['bringIn', [from, { kind, ...more }]], link = (to, at) => ['link', [to, at]];
const id = (c) => c.repeat(8) + '-0000-4000-8000-' + c.repeat(12), kinds = ['png', 'jpeg', 'gif', 'mp4', 'webm', 'mp3', 'wav', '<svg/>', 'pdf', 'm4a', 'words'];
async function answer(dir, op, a) {
  const work = path.join(dir, 'work'), at = (n) => n.replace(/^~/, dir);
  if (op === 'types') return [files.TYPES, files.MEDIA_KINDS, files.LIMITS];
  if (op === 'sniff') return files.sniff(Buffer.from(own.heads[a[0]], 'base64'));
  if (op === 'subtitles') return files.parseSubtitles(own.subtitles[a[0]]);
  if (op === 'long') return files.parseSubtitles(a.map(([s, n]) => s.repeat(n)).join(''));
  if (op === 'cues') return files.parseSubtitles(Array.from({ length: a[0] }, (_, i) => `1\n00:00:01,000 --> 00:00:02,000\n${i}\n`).join('\n'));
  if (op === 'put') return put(dir, ...a);
  if (op === 'inspect') return files.inspect(work, ...a);
  if (op === 'list') return files.list(work, a[0]);
  if (op === 'link') { fs.symlinkSync(at(a[0]), at(a[1])); return null; }
  if (op === 'bringIn') { const { has, ...how } = a[1]; return files.bringIn(at(a[0]), work, { ...how, ...(has ? { known: () => (has === 'fail' ? Promise.reject(Error('It broke.')) : { path: has }) } : {}) }); }
  if (op === 'taken') { for (let i = 1; i < 1000; i++) fs.writeFileSync(path.join(work, 'media', i > 1 ? `a-${i}.png` : 'a.png'), ''); return null; }
  if (op === 'names') return fs.readdirSync(path.join(dir, a[0])).sort();
  throw Error('No such call ' + op);
}
export default {
  open: (dir) => dir,
  async call(dir, op, a) { try { return await answer(dir, op, a); } catch (e) { throw Error(e.message.replaceAll(dir, '<profile>')); } },
  cases: [
    { name: 'what a file is', steps: [['types'], ...own.heads.map((_, i) => ['sniff', [i]])] },
    { name: 'subtitles', steps: [...own.subtitles.map((_, i) => ['subtitles', [i]]), ['cues', [5000]], ['cues', [5001]], ['long', [['x', 500001]]], ['long', [['WEBVTT\n\n', 1], ['00:01.000 --> 00:02.000\n', 1], ['-', 400000]]], ['long', [['1\n', 1], ['1:1-', 100000]]]] },
    { name: 'one file is read, typed and hashed', steps: [look('a.png'), ...kinds.map((k, i) => w('f' + i, k, 'x', i)), ...kinds.map((_, i) => look('f' + i)), ...['image', 'thumbnail', 'video', 'audio', 'script'].flatMap((k) => [0, 3, 5, 8, 9].map((i) => look('f' + i, k))), w('ns.svg', '<n:svg xmlns:n="http://www.w3.org/2000/svg"/>'), look('ns.svg', 'image'), look('ns.svg', 'audio'), w('empty', ''), look('empty'), w('big', 'png', 'x', 0, 300000), look('big', 'image'), look('big', 'image', { bytes: 300015 }), look('big', 'image', { bytes: 1024 }), w('d/a.png', 'png', 'é'), look('d/./a.png'), look('d'), look('.'), look(''), look('../x'), look('/etc/passwd'), look('.git/x'), look('f0/x'), look('d/none.png'), link('a.png', '~/work/d/l.png'), look('d/l.png'), link('d', '~/work/up'), look('up/a.png'), look('x\u202ey' + 'z'.repeat(90)), ['@remove', ['work']], look('a')] },
    { name: 'the list', steps: [['list', [{}]], ...kinds.map((k, i) => w('f' + i, k, 'x', i % 4)), w('deep/er/a.png', 'png', 'x', 99), w('.git/a.png', 'png'), w('deep/.GIT/a.png', 'png'), w('con.png', 'png'), w('aux/a.png', 'png'), w('aux/b.mp3', 'mp3'), w('media/.bring-in-' + id('a') + '.part', 'png'), link('f0', '~/work/l.png'), link('deep', '~/work/way'), list(), list('image'), list('thumbnail'), list('video'), list('audio'), list('script'), list('image', { list: 2 }), list('image', { depth: 0 }), list('image', { depth: 1 }), list('image', { bytes: 7 }), list(undefined, { walk: 0 }), list(undefined, { walk: 200 })] },
    { name: 'a file is brought in', steps: [['put', ['out/Quay é No. 1.PNG', 'png', 'x']], bring('~/out/Quay é No. 1.PNG', 'image'), ['put', ['work/f', 'png']], ...['a.txt', 'take 1.2', '..hidden', '.png', 'con.png', 'COM1', 'ﬁne Ünï—cödé (2).jpeg', '---', 'x'.repeat(120) + '.png', 'a.b.c', 'com10.png', '日本.gif', 'a.7z', 'a_b..png'].flatMap((n) => [['put', ['out/' + n, 'png', n]], bring('~/out/' + n, 'image')]), bring('~/out/a.txt', 'image'), bring('~/out/a.txt'), ['names', ['work/media']], bring('~/out/a.txt', 'image', { has: 'old/a.png' }), bring('~/out/a.txt', 'image', { has: 'fail' }), bring('~/out/a.txt', 'audio'), bring('~/out/a.txt', 'script'), bring('~/out/a.txt', 'image', { limits: { bytes: 5 } }), bring('~/out/none', 'image'), bring('~/out', 'image'), bring('out/a.txt', 'image'), bring('', 'image'), ['put', ['out/w.txt', 'words']], bring('~/out/w.txt'), ['put', ['out/v', 'mp4']], bring('~/out/v', 'video'), bring('~/out/v', 'image'), link('a.txt', '~/out/l'), bring('~/out/l', 'image'), ['put', ['work/media/.bring-in-' + id('b') + '.part', 'png']], bring('~/out/a.txt', 'image'), ['names', ['work/media']]] },
    { name: 'where nothing is brought in', steps: [['put', ['out/a.png', 'png']], bring('~/out/a.png'), ['put', ['work/media', 'words']], bring('~/out/a.png'), ['@remove', ['work/media']], ['put', ['else/x', 'png']], link('../else', '~/work/media'), ['put', ['else/.bring-in-' + id('c') + '.part', 'png']], bring('~/out/a.png'), ['names', ['else']], ['@remove', ['work']], ['put', ['work/media/x', 'png']], ['taken'], bring('~/out/a.png'), ['put', ['out/b.png', 'png']], bring('~/out/b.png')] },
  ],
};
