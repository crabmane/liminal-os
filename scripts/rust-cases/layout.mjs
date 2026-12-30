import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { LayoutStore, generateLayout, parseLayout } = require('../../src/core/layout.js');
const S = 'after-hours', DB = 'housing.db';
const rooms = { a: 'lamp', b: 'sofa', c: 'plant', d: 'terminal' };
const text = (v) => JSON.stringify(v);
const stock = { version: 1, seed: 'cool', rooms };
const three = { b: 'sofa', c: 'plant', d: 'terminal' };
const nooks = (n, seed = S, y = 10) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<${n}) INSERT INTO wing_furnishing SELECT '${seed}',i,${y},'lamp' FROM n`;
export default {
  open: (dir) => new LayoutStore(dir),
  call(m, op, args) {
    if (op === 'generate') return generateLayout(args[0]);
    if (op === 'parse') return parseLayout(args[0]);
    if (['current', 'state', 'export', 'set', 'seed', 'import', 'undo', 'wingOverview', 'wingState', 'wingSet', 'wingSetMany', 'wingClear', 'wingUndo'].includes(op)) return m[op](...args);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a fresh world', steps: [['state'], ['export'], ['undo'], ['wingOverview', [S]], ['@db', [DB]], ['@files']] },
    { name: 'layouts grown from a seed', steps: ['Rain 1', 'Rain 2', 'moonbean', '0', 'a_b-c d', 'Z'.repeat(32), 'after-hours'].map((s) => ['generate', [s]]) },
    { name: 'seeds that are refused', steps: ['', ' a', 'a ', '-a', '_a', 'a\n', 'é', 'aé', 'Z'.repeat(33), '<svg onload=print()>', 7, null, ['a']].flatMap((s) => [['generate', [s]], ['seed', [s]]]).concat([['state']]) },
    { name: 'seed, edit, import and undo over restarts', steps: [['seed', ['Rain 1']], ['export'], ['set', ['b', 'sofa']], ['set', ['b', 'lamp']], ['set', ['b', 'lamp']], ['export', [], 'e'], ['@reopen'], ['export'], ['undo'], ['undo'], ['undo'], ['undo'], ['export'],
      ['import', [{ $: 'e' }]], ['export'], ['import', [{ $: 'e' }]], ['@db', [DB]]] },
    { name: 'twelve steps back and no more', steps: [...Array.from({ length: 14 }, (_, i) => ['seed', ['step ' + i]]), ['@db', [DB]], ...Array.from({ length: 13 }, () => ['undo'])] },
    { name: 'layouts that are refused', steps: [...['{', '', 'null', '[]', '7', '"x"', '{} {}', '\ufeff' + text(stock), ' '.repeat(2049), 'é'.repeat(1025), null, 4, stock,
      text({ version: 2 }), text({ ...stock, file: '/etc/passwd' }), text({ ...stock, version: '1' }), text({ ...stock, version: 2 }), text({ ...stock, rooms: three }), text({ ...stock, rooms: { ...rooms, e: 'lamp' } }),
      text({ ...stock, rooms: ['lamp', 'sofa', 'plant', 'lamp'] }), text({ ...stock, rooms: null }), text({ ...stock, rooms: { ...rooms, a: 'throne' } }), text({ ...stock, rooms: { ...rooms, a: ['lamp'] } }), text({ ...stock, seed: ' x' }), text({ ...stock, seed: 5 }),
      '{"version":1,"seed":"cool","rooms":{"a":"lamp","b":"sofa","c":"plant","__proto__":"terminal"}}', '{"version":1,"seed":"\\ud800","rooms":' + text(rooms) + '}', '['.repeat(1000) + ']'.repeat(1000), '{"version":1e999,"seed":"x","rooms":' + text(rooms) + '}',
    ].map((v) => ['import', [v]]), ['parse', [text(stock)]], ['parse', ['{"rooms":' + text(rooms) + ',"seed":"a","seed":"b","version":1.0e0}']], ['parse', [text(stock).padEnd(2048)]],
      ['set', ['__proto__', 'sofa']], ['set', ['e', 'sofa']], ['set', ['a', '../../app']], ['set', ['a', { type: 'lamp' }]], ['set', [null, null]], ['state'], ['@db', [DB]]] },
    { name: 'a saved layout that was damaged', steps: [['seed', ['Rain 1']], ['@sql', [DB, "UPDATE layout SET body='{'"]], ['state'], ['export'], ['set', ['a', 'sofa']], ['seed', ['new']], ['wingOverview', [S]], ['@reopen'], ['current'], ['undo'],
      ['@sql', [DB, `INSERT INTO history(body) VALUES('{"version":1}')`]], ['undo'], ['state'], ['@db', [DB]], ['@sql', [DB, "UPDATE layout SET body=x'7b7d'"]], ['state']] },
    { name: 'a profile from before the passage', steps: [['@sql', [DB, 'DROP TABLE wing_furnishing; DROP TABLE wing_bulk_undo; DELETE FROM layout']], ['@reopen'], ['wingOverview', [S]], ['wingSet', [S, [1, 0], 'lamp']], ['state'], ['@db', [DB]]] },
    { name: 'one nook at a time', steps: [['wingState', [S, [1, 0]]], ['wingSet', [S, [1, 0], 'lamp']], ['wingSet', [S, [1, 0], 'sofa']], ['wingSet', [S, [4096, -4096], 'plant']], ['wingSet', [S, [-3, 1], 'terminal']], ['wingState', [S, [1, 0]]], ['wingOverview', [S]],
      ['wingSet', [S, [1, 0], 'empty']], ['wingSet', [S, [1, 0], 'empty']], ['wingState', [S, [1, 0]]], ['wingState', [S, [-3, 1]]], ['wingUndo', [S]],
      ...[[0, 0], [4097, 0], [0, -4097], [1.5, 0], [1], [1, 2, 3], ['1', 0], [null, 1], null, 'a', [-1, 1], [-2, 2]].flatMap((at) => [['wingState', [S, at]], ['wingSet', [S, at, 'lamp']]]),
      ['wingSet', [S, [1, 0], 'throne']], ['wingSet', [S, [1, 0], null]], ['wingSet', ['other', [1, 0], 'lamp']], ['wingState', ['', [1, 0]]], ['wingOverview', ['other']], ['wingOverview', [null]], ['wingClear', ['other']], ['wingUndo', ['other']], ['@db', [DB]]] },
    { name: 'nooks belong to their seed', steps: [['wingSet', [S, [1, 0], 'lamp']], ['wingSetMany', [S, [[2, 0]], 'sofa']], ['seed', ['moonbean']], ['wingState', ['moonbean', [1, 0]]], ['wingState', [S, [1, 0]]], ['wingOverview', ['moonbean']], ['wingUndo', ['moonbean']], ['wingSet', ['moonbean', [1, 0], 'plant']], ['undo'], ['wingOverview', [S]], ['wingState', [S, [1, 0]]], ['wingUndo', [S]]] },
    { name: 'many nooks at once, and one step back', steps: [['wingSet', [S, [2, 0], 'sofa']], ['wingSetMany', [S, [[1, 0], [2, 0], [-1, 0]], 'lamp']], ['wingSetMany', [S, [[1, 0], [2, 0]], 'lamp']], ['@reopen'], ['wingSet', [S, [2, 0], 'plant']], ['wingUndo', [S]], ['wingUndo', [S]], ['wingState', [S, [2, 0]]],
      ['wingSetMany', [S, [[5, 5], [6, 5]], 'terminal']], ['wingSetMany', [S, [[5, 5], [7, 5]], 'empty']], ['wingUndo', [S]], ['wingClear', [S]], ['wingOverview', [S]], ['wingClear', [S]], ['wingUndo', [S]], ['@db', [DB]],
      ['wingSetMany', [S, [], 'lamp']], ['wingSetMany', [S, Array.from({ length: 26 }, (_, i) => [i + 1, 0]), 'lamp']], ['wingSetMany', [S, null, 'lamp']], ['wingSetMany', [S, [[1, 0], [1, 0]], 'lamp']], ['wingSetMany', [S, [[8, 0], [0, 0]], 'lamp']], ['wingSetMany', [S, [[8, 0], null], 'lamp']],
      ['wingSetMany', [S, [[8, 0], [-1, 2]], 'lamp']], ['wingSetMany', [S, [[8, 0]], 'throne']], ['wingSetMany', ['other', [[8, 0]], 'lamp']], ['wingSetMany', [S, Array.from({ length: 25 }, (_, i) => [i + 1, 7]), 'lamp']], ['wingOverview', [S]]] },
    { name: 'the limit of 256 nooks', steps: [['@sql', [DB, nooks(250)]], ['wingSetMany', [S, [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]], 'sofa']], ['wingOverview', [S]], ['wingSet', [S, [7, 1], 'sofa']], ['wingSet', [S, [1, 1], 'lamp']], ['wingSetMany', [S, [[7, 1], [8, 1]], 'sofa']], ['wingSetMany', [S, [[1, 1], [2, 1]], 'plant']],
      ['wingSetMany', [S, [[1, 1], [2, 1], [3, 1]], 'empty']], ['wingSet', [S, [20, 20], 'lamp']], ['wingSet', [S, [21, 20], 'lamp']], ['wingUndo', [S]], ['wingSet', [S, [20, 20], 'empty']], ['wingUndo', [S]], ['wingSet', [S, [21, 20], 'empty']], ['wingUndo', [S]], ['wingOverview', [S]],
      ['@sql', [DB, nooks(20, 'other seed')]], ['wingOverview', [S]], ['wingSetMany', [S, [[1, 10], [9, 9]], 'sofa']], ['wingSetMany', [S, [[1, 10], [2, 10]], 'empty']], ['wingSet', [S, [9, 9], 'sofa']]] },
    { name: 'rows this version does not know', steps: [['@sql', [DB, `INSERT INTO wing_furnishing VALUES('${S}',-1,1,'lamp'),('${S}',3,0,'throne'),('${S}',4,0,'empty'),('${S}',5,0,'sofa'),('${S}','far',0,'sofa')`]], ['wingState', [S, [3, 0]]], ['wingOverview', [S]], ['wingClear', [S]], ['@db', [DB]], ['wingUndo', [S]],
      ['@sql', [DB, "DELETE FROM wing_furnishing WHERE typeof(x)='text'; DELETE FROM wing_bulk_undo WHERE typeof(x)='text'"]], ['wingUndo', [S]],
      ['@sql', [DB, `INSERT INTO wing_bulk_undo VALUES('${S}',5,0,'throne','sofa'),('${S}',6,0,'lamp','empty'),('${S}',7,0,'empty','sofa')`]], ['wingUndo', [S]], ['@sql', [DB, `INSERT INTO wing_bulk_undo VALUES('${S}',-1,1,'lamp','empty')`]], ['wingUndo', [S]], ['@db', [DB]]] },
  ],
};
