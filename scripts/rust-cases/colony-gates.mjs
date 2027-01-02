import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
const { generateWing, ColonyExpansion } = createRequire(import.meta.url)('../../src/core/colony-expansion.js');
const at = { side: 'N', block: 0 }, change = (o, seed = 'alpha') => ['change', [seed, o]], look = (seed, side, block, how) => ['open', how ? [seed, side, block, how] : [seed, side, block]];
const visit = (o) => change({ ...at, action: 'visit', ...o }), survey = (room) => change({ ...at, action: 'discover', room }), build = (o) => change({ ...at, action: 'build', room: 2, name: 'June’s Lab', use: 0, ...o });
export default {
  open(dir) { const db = new DatabaseSync(path.join(dir, 'colony.db')); return { db, wing: new ColonyExpansion(db), close: () => db.close() }; },
  call: (x, op, a) => (op === 'wing' ? generateWing(...a) : x.wing[op](...a)),
  cases: [
    { name: 'the shape of a block', steps: [...'NESW'].flatMap((s) => [0, 1, 8, 4095].map((b) => ['wing', [s < 'S' ? 'after-hours' : 'ötherʼs "one"', s, b]])) },
    { name: 'blocks that are refused', steps: [['', 'N', 0], [5, 'N', 0], [null, 'N', 0], ['x'.repeat(32), 'N', 0], ['x'.repeat(33), 'N', 0], ['🌃'.repeat(17), 'N', 0], ['a', 'bad', 0], ['a', 'n', 0], ['a', '', 0], ['a', null, 0], ['a', ['N'], 0], ['a', 'toString', 0], ['a', 'N', -1], ['a', 'N', 4096], ['a', 'N', 0.5], ['a', 'N', '0'], ['a', 'N', null]].map((a) => ['wing', a]).concat([look('a', 'X', 0), visit({ block: 9999 }), ['@db', ['colony.db']]]) },
    { name: 'visiting, surveying and naming', steps: [look('alpha', 'N', 0), survey(2), visit(), build(), survey(2), build(), survey(0), survey(5), build({ room: 5, name: '  Bay\u00a0', use: 1 }), build({ name: 'x'.repeat(40), use: 1 }), visit({ block: 1 }), visit(), look('alpha', 'E', 3, { discover: true }), look('alpha', 'E', 3, {}), look('other', 'N', 0), ['@reopen'], look('alpha', 'N', 0), look('alpha', 'N', 1), ['@db', ['colony.db']]] },
    { name: 'Unicode bay names match the original scalar categories', steps: [visit(), survey(2),
      build({ name: 'Café 東京 🌃' }), build({ name: 'x\u0378y' }), build({ name: 'x\u0380y' }),
      build({ name: 'x\u{2fa1e}y' }), build({ name: 'x\u{10ffff}y' }),
      build({ name: 'x\u{f0000}y' }), build({ name: 'x\u2065y' }), build({ name: 'x\u00ady' }),
      look('alpha', 'N', 0), build({ name: 'x\u2028y' }), build({ name: 'x\u1c89y' }),
      build({ name: 'x\u{1f6d8}y' }), ['@reopen'], look('alpha', 'N', 0), ['@db', ['colony.db']]] },
    { name: 'steps that are refused', steps: [visit(), survey(2), ...[null, 5, 'visit', [], {}, { action: 'fly', ...at }, { action: ['visit'], ...at }, { action: 'toString', ...at }, { action: 'visit', ...at, room: 1 }, { action: 'discover', ...at, name: 'x' }, { action: 'build', ...at, path: '../unsafe' }, { action: 'visit' }].map((o) => change(o)),
      ...[-1, 6, 1.5, '2', null].map(survey), survey(), ...[{ room: 0 }, { room: 3 }, { room: 7 }, { name: '' }, { name: '  ' }, { name: 5 }, { name: 'x'.repeat(41) }, { name: '🌃'.repeat(21) }, { name: 'a\u0007b' }, { name: 'a\u200bb' }, { name: 'a\ue000b' }, { name: 'a\ufdd0b' }, { name: 'a\u2028b' }, { name: 'a\u3000b{}\\e\u0301' }, { use: 2 }, { use: '0' }, { use: null }, { use: true }, { use: undefined }].map(build), survey(0), build({ room: 0 }), ['@db', ['colony.db']]] },
  ],
};
