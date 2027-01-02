// The rules of the owner's room, on a room that is held in memory. Rooms are recorded as the text that
// would be saved, which is what has to be the same.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const room = require('../../src/core/home/room.mjs');
const { CATALOG, WALLS, FLOORS, VIEWS, MOODS } = require('../../src/core/home/catalog.mjs');
const { IDEAS } = require('../../src/core/home/ideas.mjs');
const text = JSON.stringify, add = (part, x, z, more) => ['do', [{ do: 'add', part, x, z, ...more }]], move = (id, more) => ['do', [{ do: 'move', id, ...more }]], alter = (id, more) => ['do', [{ do: 'change', id, ...more }]], set = (more) => ['do', [{ do: 'setting', ...more }]];
const bare = room.emptyRoom(), desk = { ...room.DEFAULT_DESK, icons: {} }, dots = '.'.repeat(256), thing = { id: 't1', part: 'lamp_floor', x: 1, z: 1, rot: 0 };
const all = (op, list) => list.map((x) => [op, [x]]);
export default {
  open: () => ({ room: room.emptyRoom() }),
  call(s, op, a) {
    if (op === 'catalogue') return CATALOG.map((p) => text([p.id, p.name, p.size, p.colors, p.sits, p.tops, p.feet, p.blocks, p.switch ? p.on : null, !!p.text, !!p.picture, p.y ?? 1.2]));
    if (op === 'finishes') return text([WALLS.map((f) => [f.id, f.a, f.b]), FLOORS.map((f) => [f.id, f.a, f.b]), VIEWS.map((v) => v.id), MOODS.map((m) => m.id)]);
    if (op === 'idea') { const i = IDEAS[a[0]]; s.room = i.room(); return [i.id, i.name, i.about, text(s.room)]; }
    if (op === 'do') { s.room = room.change(s.room, a[0]); return text(s.room); }
    if (op === 'room') { s.room = room.validRoom(a[0]); return text(s.room); }
    if (op === 'levels') return [...room.levels(s.room)].map(([id, l]) => text([id, l.y, l.under]));
    if (op === 'footprints') return s.room.things.map((t) => text(room.footprint(t)));
    if (op === 'walk') { const out = []; for (let z = -0.5; z <= s.room.size.d + 0.5; z += 0.5) for (let x = -0.5; x <= s.room.size.w + 0.5; x += 0.5) out.push(room.blocked(s.room, x, z, a[0], a[1]) ?? '-'); return out.join(' '); }
    if (op === 'nearestWall') return a.map(([x, z]) => room.nearestWall(s.room.size, x, z));
    if (op === 'quiet') return a.map((x) => room.isQuiet(x));
    if (op === 'picture') return room.validPicture(a[0]);
    if (op === 'note') return room.validNote(a[0]);
    if (op === 'desk') return text(room.validDesk(a[0]));
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'the catalogue', steps: [['catalogue'], ['finishes']] },
    ...IDEAS.map((i, n) => ({ name: 'the room idea ' + i.id, steps: [['idea', [n]], ['levels'], ...(n % 2 ? [] : [['footprints']]), ...(n % 3 ? [] : [['walk', [0.25, null]], ['walk', [0.1, 't1']]])] })),
    { name: 'a room that is put together', steps: [add('desk_night', 3.004, 0.1), add('pc_tower', 3, 0.3), add('mug_cocoa', 3.2, 0.3, { rot: -1 }), add('lamp_desk', 3.2, 0.3), add('books_stack', 3.2, 0.3), ['levels'], move('t1', { x: 5, rot: 1 }), ['levels'], move('t1', { x: 99, z: -99, rot: 6 }), move('t2', { x: 1, z: 1 }), move('t2', {}), move('t3', { rot: 2 }), ['levels'],
      add('window_wide', 3, 3), add('window_wide', 3, 3, { rot: 1, y: 9 }), add('poster_square', 0.2, 2, { rot: 3, y: 1.234 }), add('clock_wall', 2, 2, { rot: 2, y: -4 }), move('t6', { rot: 2 }), move('t7', { z: 0, y: 0.5 }), ['do', [{ do: 'copy', id: 't6' }]], ['do', [{ do: 'copy', id: 't7' }]], ['do', [{ do: 'copy', id: 't8' }]], ['do', [{ do: 'copy', id: 't2' }]], ['do', [{ do: 'copy', id: 't1' }]],
      add('lamp_tube', 3, 3), add('rug_round', 3, 3), ['do', [{ do: 'remove', id: 't3' }]], ['do', [{ do: 'remove', id: 't3' }]], ['levels'], ['footprints'], ['walk', [0.25, null]], set({ size: { w: 4 } }), set({ size: { h: 2.6 } }), ['do', [{ do: 'clear' }]], add('stool_round', 1, 1)] },
    { name: 'colours, words, pictures and switches', steps: [add('lamp_floor', 1, 1, { on: false, c: { $a: '#FFFFFF' } }), alter('t1', { on: true }), alter('t1', { c: { $b: '#000000' } }), alter('t1', { c: { $a: CATALOG.find((p) => p.id === 'lamp_floor').colors.$a } }), alter('t1', { c: null }), alter('t1', { c: {} }), alter('t1', { c: 'ab' }), alter('t1', { c: ['#000000'] }), alter('t1', { c: { $z: '#000000' } }), alter('t1', { c: { $a: 'red' } }), alter('t1', { c: { $a: null } }), alter('t1', { on: null }), alter('t1', { on: 'yes' }), alter('t1', { text: 'x' }), alter('t1', { pic: 'p1' }), alter('t1', { pic: null }),
      add('neon_sign', 2, 0, { text: '  NIGHT \t  SHIFT \u00a0' }), add('neon_sign', 2, 0, { text: 'NIGHT  \u3000SHIFT ' }), alter('t2', { text: '' }), alter('t2', { text: 'x'.repeat(61) }), alter('t2', { text: 'x'.repeat(60) }), alter('t2', { text: '🌃'.repeat(31) }), alter('t2', { text: 'a\u202eb' }), alter('t2', { text: null }), alter('t2', { on: false, text: 'off' }),
      add('frame_square', 3, 0, { pic: 'p12' }), alter('t3', { pic: 'p0' }), alter('t3', { pic: 7 }), alter('t3', { pic: 'p1234567' }), alter('t3', { pic: null }), alter('t3', { on: true }), alter('t9', { on: true }), ['quiet', [{ do: 'change', id: 't1', on: true }, { do: 'change', id: 't1', on: true, text: 'x' }, { do: 'move', id: 't1' }, { do: 'change' }, null, 'change']]] },
    { name: 'the finish and the settings', steps: [['do', [{ do: 'finish', wall: { id: 'brick', a: '#ABCDEF', b: '#000000' } }]], ['do', [{ do: 'finish', trim: '#fff' }]], ['do', [{ do: 'finish', floor: { id: 'lava', a: '#000000', b: '#000000' } }]], ['do', [{ do: 'finish', floor: { id: 'planks' } }]], ['do', [{ do: 'finish', floor: null }]], ['do', [{ do: 'finish', floor: { id: 'mats', a: '#000000', b: '#000000', c: 1 } }]], ['do', [{ do: 'finish', ceiling: '#123456', trim: '#654321' }]], ['do', [{ do: 'finish' }]],
      ...[{ name: ' Mine  too ' }, { name: '' }, { name: 'x'.repeat(41) }, { name: null }, { mood: 'neon', view: 'sea' }, { mood: 'angry' }, { view: null }, { size: { w: 4.5, d: 12 } }, { size: { w: 4.25 } }, { size: { w: 3.5 } }, { size: { d: 12.5 } }, { size: { d: '6' } }, { size: { h: 3.1 } }, { size: { x: 1 } }, { size: null }, { size: 'x' }, { me: { hat: 'cap', skin: '#FFFFFF' } }, { me: { hat: 'crown' } }, { me: { top: 'red' } }, { me: { shoes: '#000000' } }, { me: 5 }, {}].map((x) => set(x))] },
    { name: 'changes that are refused', steps: [...all('do', [null, [], 'add', {}, { do: 'explode' }, { do: 'toString' }, { do: 5 }, { do: 'add' }, { do: 'clear', id: 't1' }, { do: 'remove' }, { do: 'copy', id: 't1' }, { do: 'move', id: 't1', y: 1 }, { do: 'add', part: 'throne', x: 1, z: 1 }, { do: 'add', part: 'lamp_floor', x: '1', z: 1 }, { do: 'add', part: 'lamp_floor', x: 1 }, { do: 'add', part: 'lamp_floor', x: 1001, z: 1 }, { do: 'add', part: 'lamp_floor', x: 1, z: 1, y: 1 }, { do: 'add', part: 'lamp_floor', x: 1, z: 1, y: null },
      { do: 'add', part: 'lamp_floor', x: 1, z: 1, rot: 0.5 }, { do: 'add', part: 'lamp_floor', x: 1, z: 1, rot: '1' }, { do: 'add', part: 'lamp_floor', x: 1, z: 1, id: 't5' }, { do: 'add', part: 'clock_wall', x: 1, z: 1, y: 'high' }, { do: 'add', part: 'clock_wall', x: 1, z: 1, y: null, rot: null, pic: null }, { do: 'add', part: 'lamp_floor', x: 1, z: 1, ['extra'.repeat(9)]: 1 }])] },
    { name: 'documents that are refused', steps: [...all('room', [null, [], {}, { ...bare, extra: 1 }, { ...bare, things: null }, { ...bare, things: [thing, thing] }, { ...bare, things: [{ ...thing, id: 'x' }] }, { ...bare, things: [{ ...thing, id: 't01' }] }, { ...bare, things: [{ ...thing, id: 't1234567' }] }, { ...bare, things: [{ ...thing, id: 't999999' }] }]), add('stool_round', 1, 1),
      ...all('room', [{ ...bare, things: [5] }, { ...bare, things: [{ ...thing, x: 1.23456, z: 0.005 }, { ...thing, id: 't2', x: 1.005, z: 2.675, rot: -7 }] }, { ...bare, me: {} }, { ...bare, me: null }, { ...bare, finish: {} }, { ...bare, name: 7 }, { ...bare, size: {} }, { ...bare, mood: undefined }])] },
    { name: 'two hundred and forty things', steps: [['room', [{ ...bare, things: Array.from({ length: 240 }, (_, i) => ({ id: 't' + (i + 1), part: 'stool_round', x: 1, z: 1 })) }]], ['do', [{ do: 'copy', id: 't1' }]]] },
    { name: 'the nearest wall', steps: [['nearestWall', [[1, 0.5], [6.5, 3], [3, 5.5], [0.2, 3], [0, 0], [7, 6], [3.5, 3], [7, 0], [0, 6]]]] },
    { name: 'pictures', steps: all('picture', [{ name: ' One ', side: 16, dots }, { id: 'any', name: 'v', side: 24, dots: 'v'.repeat(576) }, null, {}, { name: 'One', side: 17, dots }, { name: 'One', side: '16', dots }, { name: 'One', side: 16, dots: dots + '.' }, { name: 'One', side: 16, dots: 'w' + dots.slice(1) }, { name: 'One', side: 16, dots: null }, { name: '', side: 16, dots }, { name: 'x'.repeat(41), side: 16, dots }, { name: 'One', side: 16, dots, by: 'me' }]) },
    { name: 'notes', steps: all('note', [{ title: 'A', text: 'one\r\ntwo\rthree\n\tfour' }, { id: 7, title: 'A', text: '' }, null, { title: 'A' }, { title: 'A', text: 'x'.repeat(8001) }, { title: 'A', text: 'a\u0000' }, { title: 'A', text: 'a\u000b' }, { title: '', text: '' }, { title: 'x'.repeat(61), text: '' }, { title: 'A', text: '', tag: 1 }, { title: 'a\nb', text: '' }]) },
    { name: 'the PC', steps: all('desk', [desk, { ...desk, name: ' My  PC ', paper: 'grid', accent: 'ice', scan: false, picture: 'p3', icons: { crm: [0, 99], 'app:x9': [3, 4] }, look: 'first', light: 'fine' }, null, {}, { ...desk, more: 1 }, { ...desk, paper: 'x' }, { ...desk, accent: null }, { ...desk, scan: 1 }, { ...desk, look: '4d' }, { ...desk, light: 'x' }, { ...desk, picture: 'p' }, { ...desk, picture: undefined }, { ...desk, icons: null }, { ...desk, icons: [] }, { ...desk, icons: { Crm: [0, 0] } },
      { ...desk, icons: { crm: [0, 100] } }, { ...desk, icons: { crm: [0.5, 1] } }, { ...desk, icons: { crm: [1] } }, { ...desk, icons: { crm: 'ab' } }, { ...desk, icons: { ['a'.repeat(21)]: [1, 1] } }, { ...desk, icons: Object.fromEntries(Array.from({ length: 121 }, (_, i) => ['a' + i, [1, 1]])) }, { ...desk, name: '' }, { ...desk, name: 'x'.repeat(17) }]) },
  ],
};
