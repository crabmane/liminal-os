// The owner's own room: one document, checked here and nowhere else. The window draws it, the store
// (src/core/home-store.js) keeps it, and both read this file, so what is saved is what is seen.
// It is a private place: nothing in it starts work, grants anything or stands for a real record.
//
// Metres. x runs from 0 (west) to size.w (east), z from 0 (the far, north wall) to size.d (the near,
// south wall), y is up. A thing's place is the centre of its base. A quarter turn counts as in the
// city's kit: 0 faces south, 1 west, 2 north, 3 east.
import { part, WALLS, FLOORS, VIEWS, MOODS } from './catalog.mjs';

export const FORMAT = 'liminal-room/1';
export const LIMITS = Object.freeze({ things: 240, w: Object.freeze([4, 14]), d: Object.freeze([4, 12]), heights: Object.freeze([2.6, 3, 3.6, 4.4]), step: 0.01,
  text: 60, name: 40, notes: 60, noteTitle: 60, noteText: 8000, pictures: 40, pictureName: 40, sides: Object.freeze([16, 24, 32]), message: 2000 });
export const WALKER = 0.25; // the owner's radius when walking about the room

// ---- plain values ---------------------------------------------------------------------------------
const HEX = /^#[0-9a-f]{6}$/;
const keysOf = (v, allowed, what) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error(`That is not ${what}.`); const odd = Object.keys(v).find((k) => !allowed.includes(k)); if (odd !== undefined) throw Error(`${what[0].toUpperCase() + what.slice(1)} has no "${String(odd).slice(0, 30)}".`); };
export function validColor(v) { const s = typeof v === 'string' ? v.toLowerCase() : ''; if (!HEX.test(s)) throw Error('A colour is written as # and six digits.'); return s; }
// One line of the owner's own words: no control or direction marks, spaces tidied.
export function line(v, what, max, empty = false) {
  if (typeof v !== 'string' || /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(v)) throw Error(`${what} is one line of plain text.`);
  const s = v.replace(/\s+/g, ' ').trim();
  if ((!s && !empty) || s.length > max) throw Error(`${what} has ${empty ? 'at most' : '1 to'} ${max} characters.`);
  return s;
}
const num = (v, what) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1000) throw Error(`${what} is a number of metres.`); return v; };
const snap = (v, step = LIMITS.step) => Math.round(Math.round(v / step) * step * 1000) / 1000;
const clamp = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const quarter = (v) => { if (!Number.isInteger(v)) throw Error('A thing turns by quarter turns.'); return ((v % 4) + 4) % 4; };
const one = (list, v, what) => { const hit = list.find((x) => x.id === v); if (!hit) throw Error(`Choose a listed ${what}.`); return hit; };

// ---- the pieces of a room -------------------------------------------------------------------------
export const HATS = Object.freeze(['none', 'cap', 'beanie', 'brim']);
export const DEFAULT_ME = Object.freeze({ skin: '#dbb899', hair: '#2b211d', top: '#e0a34a', bottom: '#33384d', hat: 'none', hatColor: '#7a4fd0' });
export function validMe(v) {
  keysOf(v, Object.keys(DEFAULT_ME), 'your look');
  if (!HATS.includes(v.hat)) throw Error('Choose a listed hat.');
  return { skin: validColor(v.skin), hair: validColor(v.hair), top: validColor(v.top), bottom: validColor(v.bottom), hat: v.hat, hatColor: validColor(v.hatColor) };
}
export function validSize(v) {
  keysOf(v, ['w', 'd', 'h'], 'a room size');
  const [w0, w1] = LIMITS.w, [d0, d1] = LIMITS.d;
  if (!(typeof v.w === 'number' && v.w >= w0 && v.w <= w1 && Number.isInteger(v.w * 2))) throw Error(`A room is ${w0} to ${w1} metres wide, in half metres.`);
  if (!(typeof v.d === 'number' && v.d >= d0 && v.d <= d1 && Number.isInteger(v.d * 2))) throw Error(`A room is ${d0} to ${d1} metres deep, in half metres.`);
  if (!LIMITS.heights.includes(v.h)) throw Error('Choose a listed ceiling height.');
  return { w: v.w, d: v.d, h: v.h };
}
const surface = (list, v, what) => { keysOf(v, ['id', 'a', 'b'], 'a ' + what); one(list, v.id, what); return { id: v.id, a: validColor(v.a), b: validColor(v.b) }; };
export function validFinish(v) {
  keysOf(v, ['wall', 'floor', 'trim', 'ceiling'], 'a finish');
  return { wall: surface(WALLS, v.wall, 'wall'), floor: surface(FLOORS, v.floor, 'floor'), trim: validColor(v.trim), ceiling: validColor(v.ceiling) };
}
const THING = ['id', 'part', 'x', 'z', 'y', 'rot', 'on', 'c', 'text', 'pic'];
const THING_ID = /^t[1-9]\d{0,5}$/, PIC_ID = /^p[1-9]\d{0,5}$/;
export function validThing(v) {
  keysOf(v, THING, 'a thing');
  const p = part(v.part);
  if (!p) throw Error('There is no such thing in the catalogue.');
  if (typeof v.id !== 'string' || !THING_ID.test(v.id)) throw Error('That thing has no proper number.');
  const out = { id: v.id, part: p.id, x: snap(num(v.x, 'Its place')), z: snap(num(v.z, 'Its place')), rot: quarter(v.rot ?? 0) };
  if (p.sits === 'wall') out.y = snap(num(v.y ?? p.y ?? 1.2, 'Its height')); else if (v.y !== undefined) throw Error('Only a thing on a wall has a height of its own.');
  if (v.on !== undefined) { if (typeof v.on !== 'boolean' || !p.switch) throw Error(`${p.name} has no switch.`); if (v.on !== p.on) out.on = v.on; }
  if (v.c !== undefined) {
    keysOf(v.c, Object.keys(p.colors), 'the colours of this thing');
    const c = {}; for (const [slot, hex] of Object.entries(v.c)) { const h = validColor(hex); if (h !== p.colors[slot]) c[slot] = h; }
    if (Object.keys(c).length) out.c = c;
  }
  if (v.text !== undefined) { if (!p.text) throw Error(`${p.name} has nowhere to write.`); const t = line(v.text, 'What it says', LIMITS.text, true); if (t) out.text = t; }
  if (v.pic !== undefined && v.pic !== null) { if (!p.picture) throw Error(`${p.name} holds no picture.`); if (typeof v.pic !== 'string' || !PIC_ID.test(v.pic)) throw Error('Choose one of your pictures.'); out.pic = v.pic; }
  return out;
}

// ---- where a thing may be -------------------------------------------------------------------------
// Half its width and depth on the floor, turned.
export const halves = (p, rot) => (rot % 2 ? [p.size[2] / 2, p.size[0] / 2] : [p.size[0] / 2, p.size[2] / 2]);
export function footprint(t) { const [hx, hz] = halves(part(t.part), t.rot); return [t.x - hx, t.z - hz, t.x + hx, t.z + hz]; }
// The thing moved the least that keeps it in the room: inside the walls, or flat against one.
export function settle(size, t) {
  const p = part(t.part), [hx, hz] = halves(p, t.rot), out = { ...t };
  if (p.sits === 'wall') {
    if (t.rot % 2) { out.x = t.rot === 3 ? hx : size.w - hx; out.z = clamp(t.z, hz, size.d - hz); }
    else { out.z = t.rot === 0 ? hz : size.d - hz; out.x = clamp(t.x, hx, size.w - hx); }
    out.y = clamp(t.y, 0, size.h - p.size[1]);
    out.y = snap(out.y); out.x = Math.round(out.x * 1000) / 1000; out.z = Math.round(out.z * 1000) / 1000;
    return out;
  }
  out.x = Math.round(clamp(t.x, hx, size.w - hx) * 1000) / 1000; out.z = Math.round(clamp(t.z, hz, size.d - hz) * 1000) / 1000;
  return out;
}
// Which way a wall thing has to face to hang on the wall nearest a point of the floor.
export function nearestWall(size, x, z) {
  const to = [[z, 0], [size.w - x, 1], [size.d - z, 2], [x, 3]];
  return to.reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}
const turned = (x, z, rot) => (rot === 0 ? [x, z] : rot === 1 ? [-z, x] : rot === 2 ? [-x, -z] : [z, -x]);
// A point of a thing (its own metres) as a point of the room.
export function spot(t, ox, oz) { const [x, z] = turned(ox, oz, t.rot); return [t.x + x, t.z + z]; }
// How high each thing stands. A small thing rests on the highest surface under its middle: a desk, a
// shelf, another small thing with a flat top placed before it. Everything else has one answer.
export function levels(room) {
  const out = new Map(), tops = [];
  const surfaces = (t, y) => { for (const [ox, oz, w, d, h] of part(t.part).tops) { const [cx, cz] = spot(t, ox, oz), [a, b] = t.rot % 2 ? [d / 2, w / 2] : [w / 2, d / 2]; tops.push([cx - a, cz - b, cx + a, cz + b, y + h, t.id]); } };
  for (const t of room.things) {
    const p = part(t.part);
    if (p.sits === 'top') continue;
    const y = p.sits === 'wall' ? t.y : p.sits === 'ceiling' ? room.size.h - p.size[1] : 0;
    out.set(t.id, { y, under: null }); surfaces(t, y);
  }
  for (const t of room.things) {
    if (part(t.part).sits !== 'top') continue;
    let y = 0, under = null;
    for (const [x0, z0, x1, z1, h, id] of tops) if (t.x >= x0 && t.x <= x1 && t.z >= z0 && t.z <= z1 && h > y && h + 0.05 < room.size.h) { y = h; under = id; }
    out.set(t.id, { y, under }); surfaces(t, y);
  }
  return out;
}
// Whether the owner, r metres round, would stand in a wall or in something solid.
export function blocked(room, x, z, r = WALKER, but = null) {
  if (x - r < 0 || z - r < 0 || x + r > room.size.w || z + r > room.size.d) return 'wall';
  for (const t of room.things) {
    const p = part(t.part);
    if (!p.blocks || t.id === but) continue;
    for (const [ox, oz, w, d] of p.feet) {
      const [cx, cz] = spot(t, ox, oz), [a, b] = t.rot % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
      if (x + r > cx - a && x - r < cx + a && z + r > cz - b && z - r < cz + b) return t.id;
    }
  }
  return null;
}

// ---- the whole document ---------------------------------------------------------------------------
const plain = (id, list) => { const s = one(list, id, 'finish'); return { id, a: s.a, b: s.b }; };
export function emptyRoom() {
  return { name: 'My room', size: { w: 7, d: 6, h: 3 }, finish: { wall: plain('paint', WALLS), floor: plain('planks', FLOORS), trim: '#e8dcc6', ceiling: '#d9d2c4' }, mood: 'warm', view: 'city', me: { ...DEFAULT_ME }, things: [] };
}
export function validRoom(v) {
  keysOf(v, ['name', 'size', 'finish', 'mood', 'view', 'me', 'things'], 'a room');
  const size = validSize(v.size);
  one(MOODS, v.mood, 'light'); one(VIEWS, v.view, 'view');
  if (!Array.isArray(v.things) || v.things.length > LIMITS.things) throw Error(`A room holds at most ${LIMITS.things} things.`);
  const things = v.things.map((t) => settle(size, validThing(t)));
  if (new Set(things.map((t) => t.id)).size !== things.length) throw Error('Two things in this room have the same number.');
  return { name: line(v.name, 'A room name', LIMITS.name), size, finish: validFinish(v.finish), mood: v.mood, view: v.view, me: validMe(v.me), things };
}

// ---- changes --------------------------------------------------------------------------------------
// One change, as the window asks for it. Each returns a new room; a refusal is a plain sentence and
// changes nothing. `quiet` changes (a lamp's switch) are kept but are no step to undo.
const of = (room, id) => { const at = room.things.findIndex((t) => t.id === id); if (at < 0) throw Error('That thing is not in your room any more.'); return at; };
const nextId = (room) => 't' + (room.things.reduce((n, t) => Math.max(n, Number(t.id.slice(1))), 0) + 1);
const pick = (v, keys) => Object.fromEntries(keys.filter((k) => v[k] !== undefined).map((k) => [k, v[k]]));
export const CHANGES = Object.freeze({
  add(room, op) {
    if (room.things.length >= LIMITS.things) throw Error(`Your room holds ${LIMITS.things} things. Put something away first.`);
    return { ...room, things: [...room.things, validThing({ ...pick(op, ['part', 'x', 'z', 'y', 'rot', 'on', 'c', 'text', 'pic']), id: nextId(room) })] };
  },
  move(room, op) {
    const at = of(room, op.id), t = room.things[at], next = validThing({ ...t, ...pick(op, ['x', 'z', 'y', 'rot']) }), things = [...room.things], carried = new Set();
    things[at] = next;
    // What rests on it goes along, turned with it.
    if (part(t.part).tops.length) {
      const lv = levels(room), riders = carried, grow = (id) => { for (const [k, l] of lv) if (l.under === id && !riders.has(k)) { riders.add(k); grow(k); } };
      grow(t.id);
      const settled = settle(room.size, next), dr = (next.rot - t.rot + 4) % 4;
      things.forEach((o, i) => { if (!riders.has(o.id)) return; const [dx, dz] = turned(o.x - t.x, o.z - t.z, dr); things[i] = { ...o, x: settled.x + dx, z: settled.z + dz, rot: (o.rot + dr) % 4 }; });
    }
    // A small thing that is moved, and what it carries, comes last: it rests on what was there before it.
    const there = settle(room.size, next);
    if (part(t.part).sits === 'top' && (there.x !== t.x || there.z !== t.z || there.rot !== t.rot)) {
      const goes = new Set([t.id, ...carried]);
      return { ...room, things: [...things.filter((o) => !goes.has(o.id)), ...things.filter((o) => goes.has(o.id))] };
    }
    return { ...room, things };
  },
  change(room, op) {
    const at = of(room, op.id), t = room.things[at], next = { ...t, ...pick(op, ['on', 'text', 'pic']) }, things = [...room.things];
    if (op.c !== undefined) next.c = { ...t.c, ...op.c };
    if (op.pic === null) delete next.pic;
    things[at] = validThing(next);
    return { ...room, things };
  },
  remove(room, op) { const at = of(room, op.id); return { ...room, things: room.things.filter((_, i) => i !== at) }; },
  copy(room, op) {
    const t = room.things[of(room, op.id)], [hx] = halves(part(t.part), t.rot), wall = part(t.part).sits === 'wall' && t.rot % 2, step = wall ? halves(part(t.part), t.rot)[1] * 2 : hx * 2;
    const to = wall ? { z: t.z + step + step / 2 <= room.size.d ? t.z + step : t.z - step } : { x: t.x + step + hx <= room.size.w ? t.x + step : t.x - step };
    return CHANGES.add(room, { ...t, ...to });
  },
  finish(room, op) { return { ...room, finish: validFinish({ ...room.finish, ...pick(op, ['wall', 'floor', 'trim', 'ceiling']) }) }; },
  setting(room, op) {
    const next = { ...room, ...pick(op, ['name', 'mood', 'view']) };
    if (op.size !== undefined) next.size = validSize({ ...room.size, ...op.size });
    if (op.me !== undefined) next.me = validMe({ ...room.me, ...op.me });
    return next;
  },
  clear(room) { return { ...room, things: [] }; },
});
const FIELDS = Object.freeze({ add: ['part', 'x', 'z', 'y', 'rot', 'on', 'c', 'text', 'pic'], move: ['id', 'x', 'z', 'y', 'rot'], change: ['id', 'on', 'c', 'text', 'pic'], remove: ['id'], copy: ['id'],
  finish: ['wall', 'floor', 'trim', 'ceiling'], setting: ['name', 'mood', 'view', 'size', 'me'], clear: [] });
export function change(room, op) {
  if (!op || typeof op !== 'object' || Array.isArray(op) || !Object.hasOwn(CHANGES, op.do)) throw Error('Your room has no such change.');
  keysOf(op, ['do', ...FIELDS[op.do]], 'this change');
  return validRoom(CHANGES[op.do](room, op));
}
export const isQuiet = (op) => op?.do === 'change' && Object.keys(op).every((k) => ['do', 'id', 'on'].includes(k));

// ---- pictures -------------------------------------------------------------------------------------
// A picture is a square of small dots, each one of 32 colours, written as one character a dot. '.' is
// no colour at all: the wall or the frame shows through.
export const INKS = Object.freeze(['#0d0b12', '#2b2838', '#565064', '#8b8499', '#c4bccb', '#f6f0e2', '#5c1f2e', '#a8323e', '#e2574c', '#f48b6a', '#f9c5a0', '#6b3a1f', '#a4622e', '#d9953f', '#f2c14e', '#fae89a',
  '#1e3d2f', '#2f6e4a', '#58a55c', '#a5d46a', '#123a4a', '#1f6f86', '#3fb5c4', '#a4eae0', '#1d2252', '#34479c', '#5c82e0', '#a8c6f5', '#3d1f56', '#7a3fa0', '#c367c9', '#f4a8d8']);
export const DOTS = '0123456789abcdefghijklmnopqrstuv';
export function validPicture(v) {
  keysOf(v, ['id', 'name', 'side', 'dots'], 'a picture');
  if (!LIMITS.sides.includes(v.side)) throw Error('A picture is 16, 24 or 32 dots wide.');
  if (typeof v.dots !== 'string' || v.dots.length !== v.side * v.side || !/^[0-9a-v.]*$/.test(v.dots)) throw Error('That is not a picture this room can read.');
  return { name: line(v.name, 'A picture name', LIMITS.pictureName), side: v.side, dots: v.dots };
}
// ---- the PC's own look ----------------------------------------------------------------------------
export const PAPERS = Object.freeze([['skyline', 'Night skyline'], ['dunes', 'Ember dunes'], ['grid', 'Horizon grid'], ['rain', 'Window rain'], ['static', 'Soft static'], ['plain', 'Plain']].map(([id, name]) => Object.freeze({ id, name })));
export const ACCENTS = Object.freeze([['amber', 'Amber', '#f2c14e'], ['mint', 'Mint', '#7fe0b0'], ['orchid', 'Orchid', '#e08ae6'], ['ice', 'Ice', '#8fc7f7'], ['ember', 'Ember', '#f4805a'], ['bone', 'Bone', '#e8dcc6']].map(([id, name, hex]) => Object.freeze({ id, name, hex })));
// look and light are the room's own: seen in 3D from outside, in 2D or in first person, and how richly the 3D views are lit.
export const LOOKS = Object.freeze(['3d', '2d', 'first']), LIGHTS = Object.freeze(['auto', 'fine', 'simple']);
export const DEFAULT_DESK = Object.freeze({ name: 'NIGHTDESK', paper: 'skyline', accent: 'amber', scan: true, picture: null, icons: Object.freeze({}), look: '3d', light: 'auto' });
export function validDesk(v) {
  keysOf(v, Object.keys(DEFAULT_DESK), 'the PC\'s settings');
  one(PAPERS, v.paper, 'wallpaper'); one(ACCENTS, v.accent, 'colour');
  if (typeof v.scan !== 'boolean') throw Error('The screen lines are on or off.');
  if (!LOOKS.includes(v.look)) throw Error('The room is seen in 3D, in 2D or in first person.');
  if (!LIGHTS.includes(v.light)) throw Error('Choose a listed kind of light.');
  if (v.picture !== null && (typeof v.picture !== 'string' || !PIC_ID.test(v.picture))) throw Error('Choose one of your pictures.');
  keysOf(v.icons, Object.keys(v.icons ?? {}), 'the icon places');
  const icons = {};
  for (const [id, at] of Object.entries(v.icons)) {
    if (!/^[a-z][a-z0-9:]{0,19}$/.test(id) || Object.keys(icons).length >= 120 || !Array.isArray(at) || at.length !== 2 || !at.every((n) => Number.isInteger(n) && n >= 0 && n < 100)) throw Error('An icon has a place on the desktop.');
    icons[id] = [at[0], at[1]];
  }
  return { name: line(v.name, 'The PC\'s name', 16), paper: v.paper, accent: v.accent, scan: v.scan, picture: v.picture, icons, look: v.look, light: v.light };
}
// ---- notes ----------------------------------------------------------------------------------------
export function validNote(v) {
  keysOf(v, ['id', 'title', 'text'], 'a note');
  if (typeof v.text !== 'string' || v.text.length > LIMITS.noteText || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v.text)) throw Error(`A note has at most ${LIMITS.noteText} characters of plain text.`);
  return { title: line(v.title, 'A note\'s title', LIMITS.noteTitle), text: v.text.replace(/\r\n?/g, '\n') };
}
