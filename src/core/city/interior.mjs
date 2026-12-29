// The inside of a building: one room made of kit parts, generated from the building alone, so the
// same building has the same room in every edition and after every restart. Nothing is stored.
// Room space: x runs from 0 to w (west to east), z from 0 to d (north to south), and the way in is
// the middle of the south wall. A room holds interaction points: the way out, and for a building
// that opens something, the terminal that opens it. A room never opens anything by itself.
import { hashText, rng } from './rng.mjs';
import { opensOf } from './types.mjs';
import { LOOKS, opensLabel } from './looks.mjs';
import { district, FLOOR } from './districts.mjs';
import { hits } from './kit.mjs';

const R = (name, floor, wall, ceiling = '#c9c7c0') => Object.freeze({ name, floor, wall, ceiling });
export const ROOMS = Object.freeze({
  lobby: R('Lobby', '#5a5b60', '#8f8d86'), office: R('Office floor', '#4f5560', '#9a9890'), server_hall: R('Server hall', '#2e3238', '#4a5058', '#8a8f96'),
  library: R('Reading room', '#5b4a3a', '#a39378'), shop: R('Shop floor', '#6a6258', '#b5a58c'), lab: R('Laboratory', '#6c7478', '#b4c0c2'),
  station: R('Station hall', '#4c5360', '#7c8798'), home: R('Home', '#6b5a48', '#c0b29a'), vault: R('Vault', '#3c3c40', '#6b6b70', '#9a9a9e'),
  arcade: R('Arcade', '#2c2434', '#5a4868', '#6a5a78'), studio: R('Studio', '#5c4a52', '#a88a96'), hall: R('Hall', '#5e5546', '#b0a288'),
  empty: R('Empty unit', '#3f3d3b', '#5a5754', '#77746f'),
});
export const ROOM_KINDS = Object.freeze(Object.keys(ROOMS));
const BY_STYLE = Object.freeze({ tower: 'lobby', brutalist: 'office', glass: 'office', hall: 'hall', archive: 'library', datacenter: 'server_hall', lab: 'lab', studio: 'studio',
  mall: 'shop', shop: 'shop', apartment: 'home', house: 'home', station: 'station', garage: 'empty', venue: 'arcade', hotel: 'lobby', abandoned: 'empty', warehouse: 'vault' });
const BY_TYPE = Object.freeze({ treasury: 'vault', document_vault: 'vault', memory_bank: 'vault', archive_warehouse: 'vault', cinema: 'hall', colony_commons: 'hall', workflow_hall: 'hall',
  city_hall: 'hall', training_academy: 'hall', private_library: 'library', infinite_library: 'library', hr_department: 'office', midnight_bureau: 'office', passage_gate: 'station' });
export const ROOM_BY_STYLE = BY_STYLE, ROOM_BY_TYPE = BY_TYPE;
export const REACH = 2.2; // how near a point has to be to use it, in metres

// Which room a building has. A building that opens nothing is an empty unit; a street kiosk has no inside.
export function roomKind(building) {
  if (building.style === 'kiosk') return null;
  // The owner's choice of room wins, for any building with an inside.
  if (building.room && Object.hasOwn(ROOMS, building.room)) return building.room;
  if (!opensOf(building)) return 'empty';
  return BY_TYPE[building.type] ?? BY_STYLE[building.style] ?? 'lobby';
}
const q = (v) => Math.round(v * 100) / 100;
const even = (v, max) => Math.min(max, Math.max(10, (Math.floor(v) - 2) & ~1));
// Mirrored positions left and right of the middle aisle, stopping short of the side walls.
function sides(mid, w, first, step, half, edge = 1.4) { const out = []; for (let o = first; mid + o + half <= w - edge; o = q(o + step)) out.push(q(mid - o), q(mid + o)); return out; }
function rows(d, first, step, last = 3.5) { const out = []; for (let z = first; z <= d - last; z = q(z + step)) out.push(z); return out; }

const LAYOUT = {
  lobby({ w, d, mid, add, r }) {
    add(w >= 14 ? 'reception_desk' : 'counter', mid, 2.2); add('terminal', mid, 2.2, 0, w >= 14 ? 1.15 : 1.05); add('wall_monitor', mid, 0.1, 0, 1.6);
    add('sofa', 1.6, d - 5, 3); add('sofa', w - 1.6, d - 5, 1); add('plant_pot', 1, 1); add('floor_lamp', 1, d - 7);
    if (w >= 16) add('elevator_cab', w - 2, 1.7); else add('plant_pot', w - 1, 1);
    if (r() % 2) add('vending_machine', w - 1.2, d - 0.7, 2);
  },
  office({ w, d, mid, add, seat, r }) {
    add('console_desk', mid, 2.2);
    for (const z of rows(d, 6, 3, 4)) for (const x of sides(mid, w, 3, 2.6, 0.8)) { add('desk', x, z); add('terminal', x, q(z - 0.05), 0, 0.76); add('office_chair', x, q(z + 0.75), 2); seat(x, q(z + 0.75), 2); }
    add('whiteboard', 0.5, 3.5, 3); for (let i = 0; i < 3; i++) add('filing_cabinet', w - 0.5, 2 + i, 1);
    add('plant_pot', 1, d - 1); if (r() % 2) add('plant_pot', w - 1, d - 1);
  },
  server_hall({ w, d, mid, add }) {
    add('console_desk', mid, 2.2);
    for (const z of rows(d, 6, 3)) for (const x of sides(mid, w, 2.4, 0.9, 0.4, 0.6)) add('server_rack', x, z);
  },
  library({ w, d, mid, add, seat, r }) {
    add('console_desk', mid, 2.2);
    rows(d, 6, 2.5).forEach((z, k) => {
      if (k === 0 && w >= 14) { for (const x of [q(mid - 4), q(mid + 4)]) { add('reading_table', x, z); seat(x, q(z + 1.1), 2); } return; }
      for (const x of sides(mid, w, 2.7, 2.05, 1, 0.5)) add('bookshelf', x, z);
    });
    add('plant_pot', 1, 1); if (r() % 2) add('floor_lamp', w - 1, 1);
  },
  shop({ w, d, mid, add, r }) {
    add('counter', mid, 2.2); add('terminal', mid, 2.2, 0, 1.05);
    for (const z of rows(d, 4.5, 2.2, 3)) { add('bookshelf', 0.4, z, 3); add('bookshelf', w - 0.4, z, 1); }
    if (w >= 14) for (const z of rows(d, 7, 3, 4)) for (const x of [q(mid - 4), q(mid + 4)]) add('counter', x, z);
    add('vending_machine', 1.6, d - 0.7, 2); if (r() % 2) add('vending_machine', w - 1.6, d - 0.7, 2);
  },
  lab({ w, d, mid, add, seat }) {
    add('console_desk', mid, 2.2);
    const off = Math.min(4, q(mid - 1.8));
    for (const z of rows(d, 6, 3, 4)) for (const x of [q(mid - off), q(mid + off)]) { add('lab_bench', x, z); seat(x, q(z + 0.95), 2); }
    add('whiteboard', 0.5, 3, 3); add('plant_pot', w - 1, 1);
  },
  station({ w, d, mid, add, seat }) {
    add('console_desk', mid, 2.2); add('wall_monitor', mid, 0.1, 0, 1.7);
    for (const z of rows(d, 6, 2.5, 4)) for (const x of [q(mid - 3.2), q(mid + 3.2)]) { add('bench', x, z, 2); seat(x, z, 2); }
    add('vending_machine', w - 1.6, d - 0.7, 2); add('trash_bin', 1, d - 1);
  },
  home({ w, d, mid, add, seat, r }) {
    add('desk', mid, 2); add('terminal', mid, 1.95, 0, 0.76); add('office_chair', mid, 2.75, 2); seat(mid, 2.75, 2);
    add('bed', 1.2, 2.3); add('sofa', w - 1.6, d - 5, 1); add('bookshelf', w - 0.4, 3, 1); add('plant_pot', 1, d - 1);
    if (r() % 2) add('floor_lamp', w - 1, d - 2.6);
  },
  vault({ w, d, mid, add }) {
    add('console_desk', mid, 2.2);
    for (const z of rows(d, 6, 2)) for (const x of sides(mid, w, 2.4, 1, 0.45, 0.6)) add('filing_cabinet', x, z);
  },
  arcade({ w, d, mid, add, r }) {
    add('counter', mid, 2.2); add('terminal', mid, 2.2, 0, 1.05);
    for (const z of rows(d, 4, 1.2, 3)) { add('arcade_cabinet', 0.7, z, 3); add('arcade_cabinet', w - 0.7, z, 1); }
    if (w >= 14) add('sofa', q(mid - 4), d - 4.5); if (r() % 2) add('vending_machine', w - 2.2, d - 0.7, 2);
  },
  studio({ w, d, mid, add, seat }) {
    add('console_desk', mid, 2.2); add('wall_monitor', mid, 0.1, 0, 1.7);
    for (const z of rows(d, 6, 3, 4).slice(0, 2)) for (const x of sides(mid, w, 3, 2.6, 0.8)) { add('desk', x, z); add('terminal', x, q(z - 0.05), 0, 0.76); add('office_chair', x, q(z + 0.75), 2); seat(x, q(z + 0.75), 2); }
    add('whiteboard', 0.5, 3.5, 3); add('sofa', w - 1.6, d - 5, 1);
  },
  hall({ w, d, mid, add, seat }) {
    add('console_desk', mid, 2.2); add('wall_monitor', mid, 0.1, 0, 1.7);
    for (const z of rows(d, 6, 2)) for (const x of sides(mid, w, 3, 2.6, 1.2, 0.6)) { add('bench', x, z, 2); seat(x, z, 2); }
  },
  empty() {},
};

// What a room's small differences are drawn from (a second plant, a vending machine): its building's
// id, or the key a building placed from a template carries so that its room is the template's room.
export const roomKeyOf = (building) => building.roomKey ?? hashText('room:' + building.id).toString(16).padStart(8, '0');
// The room of a building, or null for one with no inside. Pure: the same building gives the same room.
export function interior(building) {
  const kind = building ? roomKind(building) : null;
  if (!kind) return null;
  const look = ROOMS[kind], opens = opensOf(building), w = even(building.w, 24), d = even(building.d, 20), mid = w / 2;
  const dist = district(building.districtId), tint = (LOOKS[building.style] ?? LOOKS.brutalist).wall[building.tint % 4];
  const parts = [], seats = [];
  const add = (id, x, z, rot = 0, y = 0) => parts.push({ part: id, x, z, rot, y });
  LAYOUT[kind]({ w, d, mid, add, seat: (x, z, rot) => seats.push({ x, z, rot }), r: rng(parseInt(roomKeyOf(building), 16)) });
  add('door_frame', mid, q(d - 0.2));
  const points = [{ id: 'exit', kind: 'exit', x: mid, z: q(d - 0.8), label: 'Back to the street' }];
  if (opens) points.push({ id: 'app', kind: 'app', x: mid, z: 4.2, label: 'Open ' + opensLabel(opens) });
  // An arcade has one cabinet that is played: the city's own game (game.mjs). It opens no app and changes nothing.
  if (kind === 'arcade') points.push({ id: 'game', kind: 'game', x: 2.2, z: 6.4, label: 'Play Lamp Round (a game: it changes nothing)' });
  return { id: building.id, kind, name: look.name, w, d, h: FLOOR, floor: look.floor, wall: look.wall, ceiling: look.ceiling,
    slots: { $accent: dist ? dist.color : '#999ea8', $wall: tint }, parts, points, seats, spawn: { x: mid, z: q(d - 2.2), yaw: 0 } };
}
// A room as one number, for an edition that generates rooms in another language to compare with:
// every part, point and seat in order, by its place in whole centimetres. Two rooms with the same
// digest, size and counts are the same room for every purpose the city has.
export function roomDigest(room) {
  let h = 7;
  const cm = (v) => Math.round(v * 100), fold = (v) => { h = (h * 31 + v) % 2147483647; };
  for (const p of room.parts) fold(cm(p.x) + 3 * cm(p.z) + 7 * p.rot + 11 * cm(p.y) + 13 * (hashText(p.part) % 100003));
  for (const p of room.points) fold(cm(p.x) + 3 * cm(p.z) + 17 * (hashText(p.id) % 100003));
  for (const s of room.seats) fold(cm(s.x) + 3 * cm(s.z) + 7 * s.rot);
  return h;
}
// Whether a circle of radius r at (x, z) touches a wall or a standing part of the room.
export function roomSolid(room, x, z, r = 0.45) {
  if (x - r < 0 || x + r > room.w || z - r < 0 || z + r > room.d) return true;
  for (const p of room.parts) if (!p.y && hits(p.part, p.x, p.z, p.rot, x, z, r)) return true;
  return false;
}
// The nearest interaction point within reach of (x, z), or null.
export function roomPoint(room, x, z, reach = REACH) {
  let best = null, bestD = reach;
  for (const p of room.points) { const dist = Math.hypot(p.x - x, p.z - z); if (dist <= bestD) { best = p; bestD = dist; } }
  return best;
}
