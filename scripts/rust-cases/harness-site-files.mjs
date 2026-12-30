// The files of a site: how a folder is listed and hashed, which file an address stands for, and the copy.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
const files = createRequire(import.meta.url)('../../src/harness/site-files.js');
const w = (rel, text = rel) => ['@write', ['work/' + rel, text]], scan = (folder, limits) => ['scan', [folder, limits]], res = (p, limits) => ['resolve', ['site', p, limits]], copy = (dest, how) => ['exportTo', ['site', dest, how]], rm = (rel) => ['@remove', [rel]];
const site = [w('site/index.html', '<h1>Quay</h1>'), w('site/style.css', 'h1{}'), w('site/b/Page.HTM', 'é'), w('site/b/data.bin', 'x'), w('site/Z.txt', ''), w('site/é.png', 'p')];
function answer(dir, op, a) {
  const work = path.join(dir, 'work'), at = (n) => (n.startsWith('/') ? n : n.replace(/^~/, dir));
  if (op === 'folderName') return files.folderName(a[0]);
  if (op === 'types') return [files.LIMITS, Object.entries(files.TYPES)];
  if (op === 'scan') return files.scan(work, a[0], { limits: a[1] ?? {} });
  if (op === 'scanCase') {
    // The original lets the disk decide whether letter case aliases a directory.
    const canonical = files.scan(work, 'site');
    if (fs.existsSync(path.join(work, 'SITE'))) {
      assert.deepEqual(files.scan(work, 'SITE'), { ...canonical, folder: 'SITE' });
    } else {
      assert.throws(() => files.scan(work, 'SITE'), { message: 'There is no folder SITE/ in this project yet.' });
    }
    return 'verified';
  }
  if (op === 'resolve') return files.resolve(work, a[0], a[1], { limits: a[2] ?? {} });
  if (op === 'exportTo') { const { expect, ...limits } = a[2] ?? {}; return files.exportTo(work, a[0], at(a[1]), { limits, ...(expect ? { expect } : {}) }); }
  if (op === 'link') { fs.symlinkSync(at(a[0]), at(a[1])); return null; }
  if (op === 'many') { for (let i = 0; i < a[1]; i++) (a[2] ? fs.mkdirSync : fs.writeFileSync)(path.join(work, a[0] + i), ...(a[2] ? [] : ['x'])); return null; }
  throw Error('No such call ' + op);
}
export default {
  open: (dir) => dir,
  call(dir, op, a) { try { return answer(dir, op, a); } catch (e) { throw Error(e.message.replaceAll(dir, '<profile>')); } },
  cases: [
    { name: 'names of folders', steps: [['types'], ...['site', ' sites/quay ', 'a\\b', 'a/b/c', 'a/b/c/d', 'site/', 'site//', '/site', '', '.', '..', 'a/../b', '.git', 'x/.git', 'con', 'nul.txt', 'a.', 'a b', '-a', 'é', 'x'.repeat(60), 'x'.repeat(61), 5, null].map((n) => ['folderName', [n]])] },
    { name: 'a folder is listed in one order and has one hash', steps: [scan('site'), ['@write', ['work/file', 'x']], scan('file'), ...site, scan('site'), scan('site/b'), ['scanCase'], w('site/b/data.bin', 'y'), scan('site'), rm('work/site/b'), scan('site'), rm('work'), scan('site')] },
    { name: 'what is left out', steps: [...site, w('site/.git/HEAD'), w('site/b/.GIT/x'), w('site/con.txt'), w('site/a:b'), w('site/end.'), w('site/end '), w('site/x?.html'), ['link', ['~/work/site/index.html', '~/work/site/link.html']], ['link', ['~/work', '~/work/site/up']], ['link', ['nowhere', '~/work/site/b/gone']], scan('site'), scan('site', { skipped: 9 }), scan('site', { skipped: 10 }), ['link', ['site', '~/work/other']], scan('other'), scan('other/b'), copy('~/out')] },
    { name: 'limits', steps: [...site, ...[{ files: 5 }, { files: 6 }, { bytes: 20 }, { bytes: 21 }, { file: 12 }, { file: 13 }, { pages: 1 }, { pages: 2 }, { depth: 0 }, { folders: 0 }, { path: 13 }, { path: 15 }, { path: 16 }].map((l) => scan('site', l)), w('site/1/2/3/4/5/6/x'), scan('site'), w('site/1/2/3/4/5/6/7/x'), scan('site'), rm('work/site/1'), ['many', ['site/p', 194]], scan('site', { path: 40 }), ['many', ['site/q', 1]], scan('site')] },
    { name: 'one file for an address', steps: [...site, w('site/b/index.html', 'b'), w('site/50%.txt', '%'), ['link', ['index.html', '~/work/site/l.html']], ...['', '/', '/index.html', 'index.html', '/b/', '/b', '/b/Page.HTM', '/%62/Page.HTM', '/b%2fPage.HTM', '/b/data.bin', '/%C3%A9.png', '/é.png', '/%C3.png', '/%E9.png', '/50%25.txt', '/50%.txt', '/%2e%2e/file', '/../file', '/%252e/x', '/./index.html', '//index.html', '/b//Page.HTM', '/b\\Page.HTM', '/index.html%00', '/l.html', '/.git/x', '/none.html', '/index.html/', '/%', '/%zz'].map((p) => res(p)), res('/index.html', { file: 12 }), ['resolve', ['gone', '/', {}]], ['resolve', ['..', '/', {}]]] },
    { name: 'the copy', steps: [...site, copy('out'), copy('~/out\u0000'), scan('site').concat('s'), copy('~/out', { expect: 'x' }), ['@files'], copy('~/a/b/../out', { expect: { $: 's.sha' } }), copy('~/a/out'), ['@write', ['full/x', 'x']], copy('~/full'), copy('~/full/x'), copy('~/full/x/y'), copy('~/work/site'), copy('~/work/site/new'), copy('~/work'), copy('~'), copy('/'), copy('~/work/beside'), ['link', ['~/work/site', '~/way']], copy('~/way/in'), ['link', ['~/nowhere', '~/dead']], copy('~/dead'), rm('dead'), rm('way'), copy('~/out3', { files: 1 }), ...site.map(([, [f]]) => rm(f)), rm('work/site/b'), copy('~/empty'), ['@files']] },
  ],
};
