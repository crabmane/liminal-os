// The depths of the Forgotten District. Fiction, and said to be wherever it is named: a corridor
// that goes on, stretch after stretch, and now and then a door onto a level of a mall that is on
// no plan. Everything here is made from the seed and a number. Nothing is saved, nothing of the
// app's records is read, no door here opens an app, and every way in leads back out the way it came.
import { hashText, mix, rng } from './rng.mjs';

const q = (v) => Math.round(v * 100) / 100;
export const DEPTHS_DOOR = 'forgotten.abandoned-tower'; // the building whose room has the first door
export const DEPTHS_LIMIT = 100000;                     // the corridor "goes on": further than anyone walks
const CORRIDOR = Object.freeze({ w: 5, d: 36, h: 3, floor: '#26272b', wall: '#55514a', ceiling: '#2a2a2d' });
const MALL = Object.freeze({ w: 22, d: 26, h: 4.4, floor: '#3a3632', wall: '#6b665c', ceiling: '#33312e' });
const ACCENT = '#8a8f9c';
export const validStretch = (n) => Number.isInteger(n) && n >= 0 && n <= DEPTHS_LIMIT;
// Which stretches have a door onto a mall level: about one in three, never the first.
export const hasMallDoor = (seed, n) => validStretch(n) && n > 0 && mix(hashText(seed + ':depths'), n) % 3 === 0;

// Stretch n of the corridor, in room space like interior(): x from 0 to w, z from 0 to d. The door
// at the near end (z = d) leads back, the door at the far end leads on. No two stretches are quite
// alike, and the same seed and number always give the same one.
export function corridorOf(seed, n) {
  if (!validStretch(n)) return null;
  const { w, d } = CORRIDOR, mid = w / 2, r = rng(mix(hashText(seed + ':corridor'), n)), parts = [], points = [];
  const add = (part, x, z, rot = 0) => parts.push({ part, x, z, rot, y: 0 });
  add('door_frame', mid, q(d - 0.2)); add('door_frame', mid, 0.2);
  points.push({ id: 'back', kind: 'link', to: n === 0 ? { room: DEPTHS_DOOR } : { corridor: n - 1 }, x: mid, z: d - 1, label: n === 0 ? 'Back up into the Abandoned Tower' : 'The door you came through' });
  if (n < DEPTHS_LIMIT) points.push({ id: 'on', kind: 'link', to: { corridor: n + 1 }, x: mid, z: 1, label: 'The door at the far end' });
  if (hasMallDoor(seed, n)) { add('door_frame', q(w - 0.2), q(d / 2), 1); points.push({ id: 'mall', kind: 'link', to: { mall: n }, x: w - 1, z: q(d / 2), label: 'A door with a floor number that is on no plan' }); }
  // What was left standing along the walls: never in the middle, never by a door.
  const LEFT = ['filing_cabinet', 'floor_lamp', 'plant_pot', 'vending_machine', 'trash_bin', 'bookshelf'];
  for (let z = 5; z <= d - 5; z += 3) {
    if (Math.abs(z - d / 2) < 2.5 || r() % 3) continue;
    const west = r() % 2 === 0;
    add(LEFT[r() % LEFT.length], west ? 0.5 : q(w - 0.5), z, west ? 3 : 1);
  }
  return { id: 'corridor:' + n, kind: 'corridor', name: `The long corridor · stretch ${n + 1} (fiction)`, n, fiction: true, w, d, h: CORRIDOR.h, floor: CORRIDOR.floor, wall: CORRIDOR.wall, ceiling: CORRIDOR.ceiling, lampStep: 8,
    slots: { $accent: ACCENT, $wall: CORRIDOR.wall }, parts, points, seats: [], spawn: { x: mid, z: q(d - 2.2), yaw: 0 } };
}

// The mall level behind the side door of stretch n: an atrium with shut shop fronts, benches round
// a dry fountain and stairs that end at the ceiling. One door, back to the corridor.
export function mallLevelOf(seed, n) {
  if (!hasMallDoor(seed, n)) return null;
  const { w, d } = MALL, mid = w / 2, r = rng(mix(hashText(seed + ':mall'), n)), parts = [], level = 3 + mix(hashText(seed + ':level'), n) % 38;
  const add = (part, x, z, rot = 0) => parts.push({ part, x, z, rot, y: 0 });
  add('door_frame', 0.2, q(d / 2), 1);
  add('fountain', mid, q(d / 2));
  for (const [x, z, rot] of [[mid, q(d / 2 - 5), 0], [mid, q(d / 2 + 5), 2], [q(mid - 5.5), q(d / 2 + 3), 1], [q(mid + 5.5), q(d / 2), 3]]) add('bench', x, z, rot);
  // Shop fronts along the north and the south wall: a counter each, shelves behind, most of them bare.
  for (let x = 3; x <= w - 3; x += 4) {
    for (const [z, shelf, rot] of [[2.6, 0.5, 0], [q(d - 2.6), q(d - 0.5), 2]]) {
      add('counter', x, z, rot);
      if (r() % 3) add('bookshelf', x, shelf, rot);
    }
  }
  add('stairs', q(w - 2), q(d / 2 + 5), 0); add('vending_machine', q(w - 0.7), 7, 1); if (r() % 2) add('vending_machine', q(w - 0.7), 9, 1);
  add('planter', 1.2, q(d - 5)); add('planter', 1.2, 5); add('trash_bin', q(mid + 3), q(d / 2 - 3));
  const points = [{ id: 'back', kind: 'link', to: { corridor: n }, x: 1, z: q(d / 2), label: 'Back to the corridor' }];
  return { id: 'mall:' + n, kind: 'mall', name: `Level ${level}½ · a mall on no plan (fiction)`, n, level, fiction: true, w, d, h: MALL.h, floor: MALL.floor, wall: MALL.wall, ceiling: MALL.ceiling, lampStep: 6,
    slots: { $accent: ACCENT, $wall: MALL.wall }, parts, points, seats: [], spawn: { x: 2.2, z: q(d / 2), yaw: Math.PI / 2 } };
}
