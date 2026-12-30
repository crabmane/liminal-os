import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { Multiverse } = createRequire(import.meta.url)('../../src/core/multiverse.js');
const T = 1_767_000_000_000, MIN = 60_000, CAT = '.multiverse/catalogue.json';
const A = '00000000-0000-4000-8000-0000000000aa', w = { $: 'w.id' };
const cat = (v) => ['@write', [CAT, typeof v === 'string' ? v : JSON.stringify(v)]];
export default {
  open: (dir, now) => new Multiverse(dir, { now }),
  call(m, op, a) {
    // What the folder of an adopted world is made of: a file in its place, files in it, or an error.
    if (op === 'adopt') return m.adopt((folder) => { if (a[1].fail) throw Error(a[1].fail); if (typeof a[1].file === 'string') return fs.writeFileSync(folder, a[1].file); fs.mkdirSync(folder); for (const [n, text] of Object.entries(a[1])) fs.writeFileSync(path.join(folder, n), text); }, a[0]);
    if (op === 'mall') { const [id, call, ...rest] = a; return m.get(id)[call](...rest); }
    if (['list', 'create', 'switch', 'archive', 'restore', 'stopAll', 'tick', 'authorizeProject'].includes(op)) return m[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a fresh profile', steps: [['list'], ['@files'], ['tick'], ['stopAll'], ['switch', ['default']], ['switch', ['../../escape']], ['switch', [A]]] },
    { name: 'a second world', steps: [['create', ['  Night Annex ']  , 'w'], ['list'], ['@files'], ['create', ['night annex']], ['create', ['closing shift']], ['mall', [w, 'isPaused']], ['mall', [w, 'claim', 'single'], 'p'],
      ['mall', ['default', 'project', { $: 'p.id' }]], ['authorizeProject', [w, { $: 'p.id' }]], ['mall', [w, 'pause', false]], ['authorizeProject', [w, { $: 'p.id' }]], ['authorizeProject', ['default', { $: 'p.id' }]],
      ['switch', [w]], ['@files'], ['@reopen'], ['list'], ['stopAll'], ['mall', [w, 'isPaused']], ['mall', ['default', 'isPaused']]] },
    { name: 'names', steps: ['', '   ', 'x'.repeat(49), 'a\u0007b', 'a\u200bb', '\u00a0\ufeffKiosk\u3000', '🌃'.repeat(48), 'Ünïcode'].map((n) => ['create', [n]]).concat([['create', ['ÜNÏCODE']], ['list']]) },
    { name: 'twelve worlds and no more', steps: [...Array.from({ length: 12 }, (_, i) => ['create', ['World ' + i]]), ['list'], ['@reopen'], ['list']] },
    { name: 'archive and restore', steps: [['create', ['Annex'], 'w'], ['switch', [w]], ['archive', ['default']], ['archive', [w]], ['archive', [w]], ['@files'], ['switch', [w]], ['create', ['annex']], ['@reopen'], ['restore', [w]], ['restore', [w]], ['mall', [w, 'isPaused']],
      ['archive', [w]], ['@move', ['.multiverse/00000000-0000-4000-8000-000000000001/mall.db', 'kept.db']], ['restore', [w]], ['archive', [A]], ['restore', [A]]] },
    { name: 'a world made elsewhere is adopted', steps: [['adopt', [' Restored ', { 'note.txt': 'kept' }], 'w'], ['list'], ['@files'], ['mall', [w, 'isPaused']], ['switch', [w]], ['adopt', ['restored', {}]], ['adopt', ['', {}]], ['adopt', ['x'.repeat(49), {}]], ['adopt', ['Broken', { fail: 'The backup could not be read.' }]],
      ['adopt', ['Broken', { file: 'x' }]], ['adopt', ['Broken', { 'mall.db': 'this is not a database, it is only text that is long enough' }]], ['@files'], ['list'], ['@reopen'], ['list'], ...Array.from({ length: 11 }, (_, i) => ['adopt', ['World ' + i, {}]]), ['list']] },
    { name: 'Night Shift in each world', now: T, steps: [['create', ['Annex'], 'w'], ['mall', [w, 'pause', false]], ['mall', ['default', 'claim', 'single'], 'a'], ['mall', [w, 'claim', 'varied'], 'b'],
      ['mall', ['default', 'schedule', { $: 'a.id' }, { approved: true, due: T + MIN }]], ['mall', [w, 'schedule', { $: 'b.id' }, { approved: true, due: T + MIN }]], ['tick'], ['@clock', [T + MIN]], ['tick'], ['tick'], ['mall', [w, 'jobs']], ['mall', ['default', 'jobs']]] },
    ...[['not JSON', '{'], ['another version', { version: 2, activeId: 'default', worlds: [] }], ['no list', { version: 1, activeId: 'default' }], ['an odd active id', { version: 1, activeId: '../x', worlds: [] }],
      ['an active world that is gone', { version: 1, activeId: A, worlds: [] }], ['a repeated world', { version: 1, activeId: 'default', worlds: [{ id: 'default', label: 'x' }] }], ['a world with no name', { version: 1, activeId: 'default', worlds: [{ id: A, label: 4 }] }],
      ['an odd archive state', { version: 1, activeId: 'default', worlds: [{ id: A, label: 'x', archived: 1 }] }], ['too many', { version: 1, activeId: 'default', worlds: Array(12).fill({ id: A, label: 'x' }) }], ['too large', ' '.repeat(16385)], ['null', 'null']]
      .map(([name, v]) => ({ name: 'a catalogue that is ' + name, steps: [cat(v), ['@reopen']] })),
  ],
};
