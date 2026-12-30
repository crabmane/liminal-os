// Writes what the original room answers, so the Rust room can be held to it: the patterns of its walls
// and floors, what lies outside the windows, the letters, every solid of the 3D room, the 2D picture,
// the cameras and what the pointer means. The tables of the catalogue come from here as well.
//   node scripts/rust-home.mjs          writes editions/rust/cases/home-scene.json and crates/home/src/pieces.rs
//   node scripts/rust-home.mjs --check  fails when either is out of date
// A sine may differ in its last bit between processors. So long lists are kept as a SHA-256 over whole
// tenths of a millimetre, and `whole` refuses a number that such a bit could carry over to the next one;
// single numbers are compared within one part in 1e9.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { CATALOG, GROUPS, WALLS, FLOORS, VIEWS, MOODS, part } from '../src/core/home/catalog.mjs';
import * as R from '../src/core/home/room.mjs';
import { IDEAS } from '../src/core/home/ideas.mjs';
import { tone, grain, wallRects, floorRects, viewRects } from '../src/core/home/finish.mjs';
import { letterRects } from '../src/core/home/letters.mjs';
import { titleOf, goalOf } from '../src/core/home/talk.mjs';
import * as P from '../src/ui/home/plan.mjs';
import * as S from '../src/ui/home/scene.mjs';
import { APPS } from '../src/ui/home/apps/index.mjs';
import { STARTERS, blank, paint, resize } from '../src/ui/home/apps/pad.mjs';
import { SIZES, make, press, solve } from '../src/ui/home/apps/floor.mjs';
import { DESKTOP_GROUPS } from '../src/ui/panels.mjs';

const CASES = new URL('../editions/rust/cases/home-scene.json', import.meta.url), TABLES = new URL('../editions/rust/crates/home/src/pieces.rs', import.meta.url);
const sha = (data) => createHash('sha256').update(data).digest('hex');
const whole = (v) => {
  const t = v * 1e4 + 0.1379, n = Math.floor(t);
  if (!Number.isFinite(v)) throw new Error('not a number');
  if (t - n < 1e-7 || n + 1 - t < 1e-7) throw new Error(v + ' lies on the edge between two steps: a different sine could move it');
  return n;
};
const digest = (list) => sha(Buffer.from(Int32Array.from(list, whole).buffer));
const rgb = (hex) => parseInt(hex.slice(1), 16);
const rects = (list) => ({ n: list.length, sha: digest(list.flatMap(([u, v, su, sv, hex, glow]) => [u, v, su, sv, rgb(hex) / 1000, glow ? 1 : 0])) });
const solids = (lists) => lists.map((l) => ({ n: l.length / 14, sha: digest([...l]), some: l.length ? [...l.slice(0, 14)] : [] }));
const picture = (p) => ({ w: p.w, h: p.h, sha: sha(Buffer.from(p.rgba.buffer)), ids: sha(Buffer.from(p.ids.buffer)) });

// --- The rooms: the ideas, one for each piece, and one that was lived in
const dots = (side, f) => Array.from({ length: side * side }, (_, i) => f(i % side, Math.floor(i / side))).join('');
const album = [{ id: 'p1', side: 16, dots: dots(16, (x, y) => (x === y ? '.' : R.DOTS[(x * 3 + y) % 32])) }, { id: 'p2', side: 24, dots: dots(24, (x, y) => (y < 4 ? '.' : R.DOTS[(x >> 2) + y])) }];
const pictures = new Map(album.map((p) => [p.id, p]));
const one = (p, i) => {
  let room = R.validRoom({ ...R.emptyRoom(), size: { w: 5, d: 4.5, h: 3 }, mood: MOODS[i % MOODS.length].id, view: VIEWS[i % VIEWS.length].id, finish: { ...R.emptyRoom().finish, wall: { id: WALLS[i % WALLS.length].id, a: WALLS[i % 12].a, b: WALLS[i % 12].b }, floor: { id: FLOORS[i % 12].id, a: FLOORS[i % 12].a, b: FLOORS[i % 12].b } } });
  const slots = Object.keys(p.colors), own = slots.length && i % 2 ? { c: { [slots[i % slots.length]]: '#3fb5c4' } } : {};
  const at = { x: 2.2, z: 1.9, rot: i % 4, ...own, ...(p.text ? { text: ['Open late', 'Café ♥ ß 7%', 'PLEASE KEEP OFF THE GRASS, THANK YOU'][i % 3] } : {}), ...(p.picture ? { pic: i % 2 ? 'p1' : 'p2' } : {}) };
  room = R.change(room, { do: 'add', part: 'desk_night', x: 3.6, z: 3.2, rot: (i + 1) % 4 });
  room = R.change(room, { do: 'add', part: p.id, ...at });
  room = R.change(room, { do: 'add', part: p.id, ...at, x: 3.6, z: 3.2, rot: (i + 2) % 4, ...(p.switch ? { on: !p.on } : {}) });
  return room;
};
let lived = IDEAS[0].room();
const ops = [{ do: 'setting', size: { w: 9.5, d: 7, h: 3.6 }, mood: 'neon', view: 'sea' }, { do: 'finish', wall: { id: 'stars', a: '#252a55', b: '#f2d98a' }, floor: { id: 'confetti', a: '#221c3a', b: '#ff5fb0' }, trim: '#123456', ceiling: '#abcdef' },
  { do: 'move', id: 't1', x: 8, z: 5, rot: 3 }, { do: 'copy', id: 't2' }, { do: 'remove', id: 't3' }, { do: 'setting', me: { hat: 'brim', hatColor: '#aa3355', skin: '#8a5a3c' }, name: 'Lived in' }];
for (const op of ops) lived = R.change(lived, op);
const rooms = [...IDEAS.map((i) => [i.id, i.room()]), ['empty', R.emptyRoom()], ['lived', lived], ...CATALOG.map((p, i) => [p.id, one(p, i)])];

// --- What each of them looks like
const eyes = [{ ...S.HOME_CAM }, { yaw: 2.4, tilt: 0.3, zoom: 1.6, x: 0.5, z: -0.7 }, { yaw: -2.2, tilt: 1.3, zoom: 0.6, x: -1, z: 1 }];
const poses = [{ pose: 'stand', yaw: 0, stride: 0 }, { pose: 'walk', yaw: 1.1, stride: 0.7 }, { pose: 'sit', yaw: Math.PI, stride: 0, y: 0.46 }, { pose: 'lie', yaw: -Math.PI / 2, stride: 0, y: 0.5 }];
const small = (v) => Math.round(v * 1e6) / 1e6;
const shown = rooms.map(([name, room], i) => {
  const lv = R.levels(room), big = i < IDEAS.length + 2, cam = eyes[i % 3], c = S.cameraOf(cam, 1.6, room.size, i % 4 === 1 ? 0.28 : 0), hidden = S.hiddenWalls(room.size, c.eye), q = i % 4, chosen = room.things[i % Math.max(1, room.things.length)]?.id ?? null, screen = i % 2 ? '#6f94f0' : null;
  const p = CATALOG[(i * 7) % CATALOG.length], ghost = i % 3 === 0 ? R.settle(room.size, { id: 'ghost', part: p.id, x: 1.3, z: 2.2, rot: q, ...(p.sits === 'wall' ? { y: p.y ?? 1.2 } : {}) }) : null;
  const who = { x: 1.2 + (i % 5) * 0.4, z: 2.1, y: 0, ...poses[q] }, scene = { hidden, pictures, screen, roof: i % 5 === 0, ghost, chosen: i % 2 ? chosen : null };
  const plans = (big ? [0, 1, 2, 3] : [q]).map((turn) => ({ turn, scale: big ? 24 + turn * 5 : 26, ...picture(P.drawPlan(room, { scale: big ? 24 + turn * 5 : 26, turn, pictures, screen, owner: { x: who.x, z: who.z, y: who.y, rot: q, pose: who.pose, stride: who.stride }, ghost, chosen: scene.chosen })) }));
  // What the pointer means at places of both pictures.
  const plan = P.drawPlan(room, { scale: 24, turn: q }), rays = [[0, 0], [0.31, -0.22], [-0.4, 0.15], [0.05, 0.5], [0.62, -0.61]], held = ['chair_desk', 'canvas_big', 'lamp_desk', 'lamp_hang', p.id].map((id) => part(id)).filter(Boolean);
  const point = rays.map(([nx, ny]) => { const ray = S.rayAt(c, nx, ny), hit = S.pickThing(room, ray, { hidden, lv }); return { nx, ny, dir: ray.dir, hit: hit && [hit.id, hit.far], place: held.map((h) => S.placeAt(room, h, ray, { hidden, lv, but: chosen })) }; });
  const read = [[10, 10], [plan.w / 2 + 0.4, plan.h / 2 + 0.6], [plan.w - 9.3, plan.h * 0.7]].map(([x, y]) => { const r = P.readPlan(room, plan, x, y); return { x, y, id: r.id, mark: r.mark < 0 ? r.mark : 0, at: [r.x, r.z, r.up, r.across] }; });
  return { name, room, cam, hidden: [...hidden], camera: { eye: c.eye, target: c.target, m: [...c.viewProj].map(small), forward: c.forward }, screen, ghost, chosen: scene.chosen, roof: scene.roof, who, held: held.map((h) => h.id), but: chosen,
    lists: solids(S.buildScene(room, scene).lists), owner: solids(S.buildOwner(room, who, { screen }).lists), lamps: P.lampsOf(room, lv, screen).map((l) => [l.x, l.y, l.z, l.reach, l.power, ...l.rgb]), light: [[1, 0.5, 1, true], [2, 1.2, 3, false]].map(([x, y, z, up]) => P.lightAt(room.mood, P.lampsOf(room, lv, screen), x, y, z, up)), plans, point, read,
    levels: [...lv].map(([id, l]) => [id, l.y, l.under]), stand: Array.from({ length: 24 }, (_, k) => R.blocked(room, 0.2 + k * 0.31 % room.size.w, 0.3 + k * 0.53 % room.size.d)) };
});
const inside = [[{ x: 2, z: 3, yaw: 0, pitch: 0 }, 1.5, { w: 7, d: 6, h: 3 }, 0, S.INSIDE_FOV], [{ x: 1.5, z: 2, y: 0.4, yaw: 2.2, pitch: -1.4 }, 1.9, { w: 7, d: 6, h: 2.6 }, -0.75, 1.3]].map(([me, aspect, size, rise, fov]) => { const c = S.insideOf(me, aspect, size, rise, fov); return { me, aspect, size, rise, fov, eye: c.eye, target: c.target, m: [...c.viewProj].map(small) }; });
const pc = shown.map((s) => s.room).find((r) => r.things.some((t) => part(t.part).use === 'pc')), pcThing = pc.things.find((t) => part(t.part).use === 'pc'), near = S.facing(pcThing, R.levels(pc).get(pcThing.id).y, 1.6), far = S.cameraOf(S.HOME_CAM, 1.6, pc.size, 0);
const walk = { room: pc, id: pcThing.id, facing: { eye: near.eye, target: near.target, m: [...near.viewProj].map(small) }, between: [0, 0.3, 1].map((t) => { const c = S.between(far, near, t); return { t, eye: c.eye, target: c.target, fov: c.fov, m: [...c.viewProj].map(small) }; }) };
const TEXTS = ['Open late', 'a', '', '   ', 'Café ♥ ß 7%', 'PLEASE KEEP OFF THE GRASS, THANK YOU', 'antidisestablishmentarianism', 'ﬁne Ångström Đ ø 日本', 'x  y', '"No" (1+2)=3 <a> #5 & *', 'Ωμέγα й', '한글', '🙂 ok'];
const letters = TEXTS.flatMap((text) => [[1, 0.4], [0.6, 0.9]].map(([w, h]) => { const l = letterRects(text, w, h); return { text, w, h, n: l.length, sha: digest(l.flat()), first: l[0] ?? null }; }));
// --- The PC: drawing, the light puzzle, the pages' colours and the wallpapers
// Some of these are not exported, so they are read out of the file they stand in.
const cut = (file, from, to, give) => { const text = fs.readFileSync(new URL('../src/ui/home/' + file, import.meta.url), 'utf8'), a = text.indexOf(from), b = text.indexOf(to, a); if (a < 0 || b < 0) throw new Error(file + ' has changed: ' + from + ' is not there'); return new Function(text.slice(a, b) + '; return ' + give)(); };
const icons = cut('pc.mjs', 'const NOTE_ICON', '// A square of dots', '{ note: NOTE_ICON, leave: LEAVE_ICON }'), PAINT = cut('pc.mjs', 'const rng', 'const MOVES', 'PAINT');
const web = cut('apps/hypernet.mjs', '// Dark page', 'function start', '{ SCHEMES, hash, people, address }');
// The banner of a homepage, whose page is only a list of the colours its squares were given.
function banner(seed) {
  const text = fs.readFileSync(new URL('../src/ui/home/apps/hypernet.mjs', import.meta.url), 'utf8'), a = text.indexOf('function banner('), b = text.indexOf('const PAGES', a), out = [];
  if (a < 0 || b < 0) throw new Error('hypernet.mjs has changed: its banner is not there');
  const add = (_, tag) => (tag === 'i' ? { style: { set background(c) { out.push(c === 'transparent' ? null : c); } } } : { setAttribute() {} });
  new Function('hash', 'add', text.slice(a, b) + '; return banner')(web.hash, add)({}, seed, [0, 1, 2, 3]);
  return out;
}
// A canvas small enough for a wallpaper: it only knows how to fill a rectangle.
function paper(id, W, H, tick) {
  const px = new Uint8Array(W * H * 3), g = { fillStyle: '#000000', fillRect(x, y, w, h) {
    if (![x, y, w, h].every(Number.isInteger)) throw new Error('a wallpaper paints between dots');
    const c = parseInt(this.fillStyle.slice(1, 7), 16), a = this.fillStyle.length === 9 ? parseInt(this.fillStyle.slice(7), 16) : 255;
    for (let r = Math.max(0, y); r < Math.min(H, y + h); r++) for (let q = Math.max(0, x); q < Math.min(W, x + w); q++) for (let n = 0; n < 3; n++) { const i = (r * W + q) * 3 + n; px[i] = Math.round(px[i] + ((c >> (16 - n * 8) & 255) - px[i]) * a / 255); }
  } };
  PAINT[id](g, W, H, tick);
  return sha(px);
}
let drawn = blank(16);
const strokes = [['pen', [1, 1], [9, 4], '5', false], ['line', [15, 0], [3, 14], 'e', true], ['box', [2, 2], [12, 9], '8', false], ['solid', [6, 11], [4, 8], 'i', true], ['fill', [0, 0], [0, 15], 'o', false], ['fill', [0, 0], [7, 5], 'm', true], ['eraser', [0, 3], [15, 3], '1', false], ['pen', [5, 5], [5, 5], '0', true]].map(([tool, from, to, ink, mirror]) => { drawn = paint(drawn, 16, tool, from, to, ink, mirror); return { tool, from, to, ink, mirror, dots: drawn }; });
const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const boards = Object.keys(SIZES).flatMap((length) => [1, 2, 3, 4].map((seed) => { const b = make(length, random(seed)); return { length, seed, board: b.map(Number).join(''), way: solve(b), pressed: press(b, seed * 5).map(Number).join('') }; }));
const everyone = [{ id: 'a', label: 'Ada  Byte' }, { id: 'b', label: 'ada/byte' }, { id: 'c', label: '  ' }, { id: 'h:1', label: 'Bo' }, { id: 'd', label: 'Bo' }, { id: 'e', label: 'Ünal' }];
const desktop = {
  strokes, sizes: [24, 32, 16].map((n) => ({ from: 16, to: n, dots: resize(drawn, 16, n) })).concat([{ from: 24, to: 16, dots: resize(resize(drawn, 16, 24), 24, 16) }]), boards,
  hashes: ['', 'a', 'Ada Byte', 'h:12', '🙂'].map((t) => [t, web.hash(t), web.hash(t) % web.SCHEMES.length]), people: web.people(everyone).map((p) => p.slug), everyone,
  banners: ['', 'a', 'h:12', 'station'].map((t) => [t, banner(t)]),
  addresses: ['', 'crew', ' HYPER://Crew/Ada Byte/ ', 'hyper:/help', 'http://example.com'].map((t) => [t, web.address(t)]),
  papers: R.PAPERS.flatMap((p) => [[220, 160, 0], [97, 71, 5]].map(([w, h, tick]) => ({ id: p.id, w, h, tick, sha: paper(p.id, w, h, tick) }))),
};
const body = JSON.stringify({ desktop,
  album, tones: [['#6f5a7d', 1.3], ['#ffffff', 2], ['#010203', 0.5], ['#8a6344', 0.977]].map(([h, k]) => [h, k, tone(h, k)]), grains: [[0], [1], [3, 7], [12, 5, 2], [-4, 0, 3]].map((a) => [a, grain(...a)]),
  walls: WALLS.flatMap((f) => [[7, 3], [4.5, 2.6], [11.5, 4.4]].map(([l, h]) => ({ id: f.id, a: f.a, b: f.b, l, h, ...rects(wallRects(f, l, h)) }))), floors: FLOORS.flatMap((f) => [[7, 6], [4, 4], [13.5, 9.5]].map(([w, d]) => ({ id: f.id, a: f.a, b: f.b, w, d, ...rects(floorRects(f, w, d)) }))),
  views: VIEWS.flatMap((v) => [[1.2, 1, 0], [2.4, 1.3, 17], [0.5, 1.7, -8]].map(([w, h, seed]) => ({ id: v.id, w, h, seed, ...rects(viewRects(v.id, w, h, seed)) }))), letters,
  pieces: CATALOG.map((p, i) => ({ id: p.id, rot: i % 4, side: i % 3 ? 56 : 0, ...picture({ ids: new Int16Array(0), ...P.drawPiece(p.id, { rot: i % 4, side: i % 3 ? 56 : 0, scale: 44, c: i % 5 === 0 ? { $a: '#3fb5c4' } : null }) }) })),
  ops, inside, walk, shown,
  talk: [['Hello there', []], ['  a\u0007b\n\nc ' + 'long '.repeat(40), [{ message: 'one', reply: 'yes' }, { message: 'two', reply: null }, { message: 'three\nlines', reply: 'x'.repeat(700) }]], ['z'.repeat(2000), Array.from({ length: 6 }, (_, i) => ({ message: 'm' + i + 'y'.repeat(400), reply: 'r' + i + 'w'.repeat(600) }))]].map(([m, e]) => ({ message: m, earlier: e, title: titleOf(m), goal: goalOf(m, e) })),
}) + '\n';

// --- The tables, as Rust
const f = (v) => (Object.is(v, -0) ? '-0.0' : Number.isInteger(v) ? v + '.0' : String(v)), arr = (l) => '[' + l.map(f).join(', ') + ']', opt = (v, g) => (v ? `Some(${g(v)})` : 'None'), str = (s) => JSON.stringify(s), box = (o) => arr([o.x, o.y, o.z, o.w, o.h]);
const shape = { box: 'B', wedge: 'W', cyl: 'C', cone: 'N' }, kind = { undefined: 'Plain', glow: 'Glow', water: 'Water' };
// A letter with a mark falls apart into the letter and the mark, and the mark is dropped (letters.mjs).
const bare = [];
for (let c = 0xa0; c < 0x10000; c++) { if ((c >= 0xd800 && c < 0xe000) || (c >= 0xac00 && c < 0xd7a4)) continue; const s = String.fromCharCode(c), to = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); if (to !== s && (/[A-Za-z0-9]/.test(to) || !to)) bare.push([s, to]); }
const esc = (s) => [...s].map((c) => (c.charCodeAt(0) < 0x7f ? c : `\\u{${c.codePointAt(0).toString(16)}}`)).join('');
const groups = new Map(); for (const [s, to] of bare) groups.set(to, (groups.get(to) ?? '') + s);
const tables = `//! Written by scripts/rust-home.mjs from src/core/home/catalog.mjs and src/ui/home/apps. Do not edit.
//! The solids every piece of the catalogue is drawn from, and what the PC's programs are called.
#![cfg_attr(rustfmt, rustfmt_skip)]
use crate::room::{Kind::{Glow, Plain, Water}, Mesh::{Box as B, Cone as N, Cyl as C, Wedge as W}, Mood, Piece, Program};

pub const GROUPS: &[(&str, &str)] = &[${GROUPS.map((g) => `(${str(g.id)}, ${str(g.name)})`).join(', ')}];
pub const WALL_NAMES: &[&str] = &[${WALLS.map((w) => str(w.name)).join(', ')}];
pub const FLOOR_NAMES: &[&str] = &[${FLOORS.map((w) => str(w.name)).join(', ')}];
pub const VIEW_NAMES: &[&str] = &[${VIEWS.map((w) => str(w.name)).join(', ')}];
pub const MOODS: &[Mood] = &[${MOODS.map((m) => `Mood { id: ${str(m.id)}, name: ${str(m.name)}, base: ${f(m.base)}, tint: 0x${m.tint.slice(1)} }`).join(', ')}];
pub const PAPERS: &[(&str, &str)] = &[${R.PAPERS.map((p) => `(${str(p.id)}, ${str(p.name)})`).join(', ')}];
pub const ACCENTS: &[(&str, &str, u32)] = &[${R.ACCENTS.map((p) => `(${str(p.id)}, ${str(p.name)}, 0x${p.hex.slice(1)})`).join(', ')}];
pub const INKS: [u32; 32] = [${R.INKS.map((h) => '0x' + h.slice(1)).join(', ')}];
/// Letters with marks, by what is left of them without: the letter, and all that become it.
pub const BARE: &[(&str, &str)] = &[${[...groups].map(([to, s]) => `("${esc(to)}", "${esc(s)}")`).join(', ')}];
pub const PROGRAMS: &[Program] = &[
${APPS.map((a) => `    Program { id: ${str(a.id)}, name: ${str(a.name)}, about: ${str(a.about)}, size: (${f(a.size[0])}, ${f(a.size[1])}), icon: ${str(a.icon)} },`).join('\n')}
];
/// The icons of a note and of leaving the PC.
pub const NOTE_ICON: &str = ${str(icons.note)};
pub const LEAVE_ICON: &str = ${str(icons.leave)};
/// Pictures to begin a drawing from, 16 dots wide: the name and the dots.
pub const STARTERS: &[(&str, &str)] = &[${STARTERS.map((p) => { if (p.side !== 16) throw new Error('a starter of another size'); return `(${str(p.name)}, ${str(p.dots)})`; }).join(', ')}];
/// The colours of a page of the Hypernet: its ground, its words, its links and one more.
pub const SCHEMES: [[u32; 4]; ${web.SCHEMES.length}] = [${web.SCHEMES.map((c) => '[' + c.map((h) => '0x' + h.slice(1)).join(', ') + ']').join(', ')}];
/// The panels of the station by group, as the PC lists them: id, code, name and what it is for.
pub const PANEL_GROUPS: &[(&str, &[(&str, &str, &str, &str)])] = &[
${DESKTOP_GROUPS.map((g) => `    (${str(g.name)}, &[${g.entries.map((e) => `(${str(e.id)}, ${str(e.code)}, ${str(e.label)}, ${str(e.description)})`).join(', ')}]),`).join('\n')}
];
pub const PIECES: &[Piece] = &[
${CATALOG.map((p) => `    Piece { id: ${str(p.id)}, group: ${str(p.group)}, find: ${str(p.find)}, does: ${str(p.use ?? '')}, seat: ${opt(p.seat, arr)}, light: ${opt(p.light, arr)}, text: ${opt(p.text, box)}, picture: ${opt(p.picture, box)}, pane: ${opt(p.pane, box)}, solids: &[
        ${p.solids.map(([m, x, y, z, sx, sy, sz, c, k]) => `(${shape[m]}, ${arr([x, y, z, sx, sy, sz])}, ${str(c)}, ${kind[k]})`).join(', ')}] },`).join('\n')}
];
`;
if (process.argv.includes('--check')) {
  const close = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
    : a && b && typeof a === 'object' && typeof b === 'object' ? Array.isArray(a) === Array.isArray(b) && Object.keys(a).join() === Object.keys(b).join() && Object.keys(a).every((k) => close(a[k], b[k])) : a === b;
  const old = fs.existsSync(CASES) ? JSON.parse(fs.readFileSync(CASES, 'utf8')) : null, wrong = [close(old, JSON.parse(body)) ? '' : 'cases/home-scene.json', fs.existsSync(TABLES) && fs.readFileSync(TABLES, 'utf8') === tables ? '' : 'crates/home/src/pieces.rs'].filter(Boolean);
  if (wrong.length) { console.error(`editions/rust/${wrong.join(' and editions/rust/')} is out of date: run node scripts/rust-home.mjs`); process.exit(1); }
  console.log('home-scene.json and pieces.rs are current');
} else { fs.writeFileSync(CASES, body); fs.writeFileSync(TABLES, tables); console.log(body.length + ' and ' + tables.length + ' bytes, ' + bare.length + ' letters with marks'); }
