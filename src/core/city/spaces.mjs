// Below, above and between: what the city has besides its streets and its rooms. Everything here is
// worked out from the seed, the owner's edits and a building alone, so nothing is stored and the
// same city has the same places after every restart and in every edition.
//
//   under(seed, edits, cx, cz)   the service level under a block: one corridor that the block's
//                                taller buildings reach by stairs, joined by tunnels to the service
//                                levels of the four blocks next to it
//   roofOf(building)             the flat roof of a building, in world coordinates: a place to stand
//   passageOf(seed, edits, b)    an unmarked passage behind a room, in a few generated buildings
//   platformOf(seed, edits, dx, dz)  the subway platform under a district's middle block
//   roomOf(seed, edits, b)       a building's room with the doors that lead to the places above
//
// A space holds interaction points like a room does. A point of kind 'link' names where it leads
// as { room: id } | { under: [cx, cz] } | { roof: id } | { passage: id } | { platform: [dx, dz] };
// spaceAt() turns that into the place. { street: [x, z] } leads back out onto the street. A link runs nothing and opens nothing: it only moves the walker.
import { hashText, mix, rng } from './rng.mjs';
import { CHUNK, district, districtAt, districtChunks } from './districts.mjs';
import { chunk, blockOf, buildingById, zoneOf, zoningOf, stationGridOf } from './generate.mjs';
import { station, stationName } from './transit.mjs';
import { interior, roomKind, REACH } from './interior.mjs';
import { LOOKS } from './looks.mjs';
import { hits } from './kit.mjs';
import { furnish } from './furnish.mjs';
import { DEPTHS_DOOR, corridorOf, mallLevelOf } from './depths.mjs';

const q = (v) => Math.round(v * 100) / 100;
const chunkOf = (v) => Math.floor(v / CHUNK);
const blockOfBuilding = (b) => [chunkOf(b.x), chunkOf(b.z)];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const accentOf = (districtId) => district(districtId)?.color ?? '#999ea8';
// A number below 1 that is stable for one building id. The street view picks lit windows and roof
// details with it, and the roof below has to agree with what the street view drew.
export function idNumber(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973; return h / 9973; }

// ---- which buildings reach down, and which have a roof to stand on -------------------------------
const INFRASTRUCTURE = Object.freeze(['station', 'garage', 'datacenter', 'warehouse']);
// Over a subway station every building with an inside has stairs down, whatever its height.
export const goesDown = (b) => !!roomKind(b) && (b.floors >= 3 || INFRASTRUCTURE.includes(b.style) || !!stationGridOf(chunkOf(b.x), chunkOf(b.z)));
const crowned = (b, look) => look.crown && b.floors >= 6;
export function hasRoof(b) {
  const look = LOOKS[b.style] ?? LOOKS.brutalist;
  if (!roomKind(b) || look.roof !== 'flat' || b.floors < 2) return false;
  const least = crowned(b, look) ? 16 : 10; // a crown takes the middle half of the roof
  return b.w >= least && b.d >= least;
}

// ---- the roof ------------------------------------------------------------------------------------
const GARDEN = Object.freeze(['apartment', 'hotel', 'venue']);
// The roof of a building, or null. rect is where a walker may stand ([x0, z0, x1, z1], kept back from
// the edge), y the height of the slab. parts with `drawn` are what the street view already puts on
// this roof (vents, a water tank); the others (the lift head, a roof garden) are the roof's own.
export function roofOf(b) {
  if (!b || !hasRoof(b)) return null;
  const look = LOOKS[b.style] ?? LOOKS.brutalist, edge = 0.9, mx = b.x + b.w / 2, mz = b.z + b.d / 2;
  const rect = [b.x + edge, b.z + edge, b.x + b.w - edge, b.z + b.d - edge], solids = [], parts = [];
  const crown = crowned(b, look);
  if (crown) solids.push([mx - b.w / 4, mz - b.d / 4, mx + b.w / 4, mz + b.d / 4]);
  if (look.vents) for (let i = 0; i < 3; i++) parts.push({ part: 'roof_unit', x: b.x + b.w * (i + 1) / 4, z: mz, rot: 0, drawn: true });
  if (!crown && !look.vents && b.floors >= 3 && b.floors <= 8 && idNumber(b.id) > 0.55 && b.w >= 8 && b.d >= 8) parts.push({ part: 'water_tank', x: b.x + b.w * 0.3, z: b.z + b.d * 0.3, rot: 0, drawn: true });
  const lx = q(rect[2] - 1.3), lz = q(rect[1] + 1.3);
  parts.push({ part: 'elevator_cab', x: lx, z: lz, rot: 0 });
  if (GARDEN.includes(b.style)) {
    const r = rng(hashText('roof:' + b.id)), south = q(rect[3] - 0.8);
    parts.push({ part: 'planter', x: q(rect[0] + 1.6), z: south, rot: 0 }, { part: 'bench', x: q(rect[0] + 4.6), z: south, rot: 2 });
    if (r() % 2 && b.w >= 14) parts.push({ part: 'planter', x: q(rect[0] + 7.6), z: south, rot: 0 });
  }
  return { id: 'roof:' + b.id, kind: 'roof', name: 'Roof of ' + b.name, building: b.id, y: b.h + 0.7, rect, solids, parts,
    points: [{ id: 'lift', kind: 'link', to: { room: b.id }, x: lx, z: q(lz + 1.5), label: 'Lift down into ' + b.name }],
    spawn: { x: lx, z: q(lz + 2.3), yaw: Math.PI } };
}
// Whether a circle of radius r at (x, z) leaves the roof or touches something standing on it.
export function roofSolid(roof, x, z, r = 0.45) {
  const [x0, z0, x1, z1] = roof.rect;
  if (x - r < x0 || x + r > x1 || z - r < z0 || z + r > z1) return true;
  for (const [a, b, c, d] of roof.solids) if (x + r > a && x - r < c && z + r > b && z - r < d) return true;
  for (const p of roof.parts) if (hits(p.part, p.x, p.z, p.rot, x, z, r)) return true;
  return false;
}
// The nearest interaction point of a roof (or any space) within reach, or null.
export function spacePoint(space, x, z, reach = REACH) {
  let best = null, bestD = reach;
  for (const p of space.points) { const d = Math.hypot(p.x - x, p.z - z); if (d <= bestD) { best = p; bestD = d; } }
  return best;
}

// ---- the service level under a block --------------------------------------------------------------
const UNDER = Object.freeze({ w: 6, floor: '#2f3034', wall: '#55565a', ceiling: '#3a3b3f' });
const downs = (block) => block.buildings.filter(goesDown).sort((a, b) => (a.id < b.id ? -1 : 1));
export const hasUnder = (seed, edits, cx, cz) => !!stationGridOf(cx, cz) || blockOf(seed, cx, cz, edits).buildings.some(goesDown);
const SIDES = Object.freeze([['n', 0, -1, 'north'], ['s', 0, 1, 'south'], ['w', -1, 0, 'west'], ['e', 1, 0, 'east']]);
// The corridor under block (cx, cz), or null where no building of the block reaches down. Room
// space, like interior(): x from 0 to w, z from 0 to d. Stairs to the buildings are doors along the
// east wall; a tunnel leads on wherever the next block has a service level too.
export function under(seed, edits, cx, cz) {
  const block = blockOf(seed, cx, cz, edits), list = downs(block), stop = stationGridOf(cx, cz);
  if (!list.length && !stop) return null;
  const w = UNDER.w, mid = w / 2, d = Math.max(16, 10 + 4 * list.length), parts = [], points = [];
  const add = (part, x, z, rot = 0) => parts.push({ part, x, z, rot, y: 0 });
  list.forEach((b, i) => {
    const z = 5 + 4 * i;
    add('door_frame', q(w - 0.2), z, 1); add('filing_cabinet', 0.4, z, 1);
    points.push({ id: 'up:' + b.id, kind: 'link', to: { room: b.id }, x: w - 1, z, label: 'Stairs up to ' + b.name });
  });
  const at = { n: [mid, 1, mid, 0.2, 0], s: [mid, d - 1, mid, q(d - 0.2), 0], w: [1, 2.4, 0.2, 2.4, 1], e: [w - 1, 2.4, q(w - 0.2), 2.4, 1] };
  for (const [id, dx, dz, word] of SIDES) {
    if (!hasUnder(seed, edits, cx + dx, cz + dz)) continue;
    const [px, pz, fx, fz, rot] = at[id];
    add('door_frame', fx, fz, rot);
    points.push({ id, kind: 'link', to: { under: [cx + dx, cz + dz] }, x: px, z: pz, label: `Tunnel ${word} to block ${cx + dx}, ${cz + dz}` });
  }
  // Under a district's middle block, a door on the west wall leads to the subway platform.
  if (stop) { add('door_frame', 0.2, q(d - 3.4), 1); points.push({ id: 'platform', kind: 'link', to: { platform: stop }, x: 1, z: q(d - 3.4), label: `Platforms of ${stationName(seed, edits, stop[0], stop[1])} station` }); }
  add('trash_bin', 0.6, q(d - 0.8)); add('floor_lamp', q(w - 0.6), q(d - 2.6));
  return { id: `under:${cx},${cz}`, kind: 'under', name: `Service level · block ${cx}, ${cz}`, block: [cx, cz], w, d, h: 3, floor: UNDER.floor, wall: UNDER.wall, ceiling: UNDER.ceiling,
    slots: { $accent: accentOf(block.districtId), $wall: UNDER.wall }, parts, points, seats: [], spawn: { x: mid, z: q(d / 2), yaw: 0 } };
}

// ---- unmarked passages ------------------------------------------------------------------------------
const PASSAGE = Object.freeze({ w: 4, d: 16, floor: '#27282b', wall: '#4a4743', ceiling: '#2c2c2f' });
const marked = (seed, id, zone) => mix(hashText(seed + ':passage'), hashText(id)) % (zone === 'forgotten' ? 4 : 16) === 0;
// Which generated buildings of the district at grid (dx, dz) hide a passage, and where each leads:
// a Map from a building's id to its partner's id, or to null for a passage with no partner. The
// pairs are made from what the seed generates, so removing one building never re-pairs the others.
export function passagesOf(seed, edits, dx, dz) {
  const c = districtChunks([dx, dz]), ids = [];
  for (let cz = c.cz0; cz <= c.cz1; cz++) for (let cx = c.cx0; cx <= c.cx1; cx++) {
    const zoning = zoningOf(edits, cx, cz), zone = zoning ?? zoneOf(seed, cx, cz);
    for (const b of chunk(seed, cx, cz, zoning).buildings) if (b.origin === 'generated' && marked(seed, b.id, zone)) ids.push(b.id);
  }
  ids.sort();
  const alive = new Map(ids.map((id) => { const b = buildingById(seed, edits, id); return [id, b && b.origin === 'generated' && roomKind(b) ? b : null]; }));
  const out = new Map();
  ids.forEach((id, i) => { if (!alive.get(id)) return; const other = ids[i % 2 ? i - 1 : i + 1]; out.set(id, other && alive.get(other) ? other : null); });
  return out;
}
// The passage behind a building's room, or null. Its far door leads to the partner's room; a
// passage without a partner comes out on the block's service level or on the building's own roof,
// and those two are one-way: nothing on the other side leads back in.
export function passageOf(seed, edits, b) {
  if (!b || b.origin !== 'generated') return null;
  const [cx, cz] = blockOfBuilding(b), where = districtAt(cx, cz), pairs = passagesOf(seed, edits, where.grid[0], where.grid[1]);
  if (!pairs.has(b.id)) return null;
  const partner = pairs.get(b.id), { w, d } = PASSAGE, mid = w / 2;
  const far = partner ? { room: partner } : goesDown(b) ? { under: [cx, cz] } : hasRoof(b) ? { roof: b.id } : null;
  const parts = [{ part: 'door_frame', x: mid, z: q(d - 0.2), rot: 0, y: 0 }, { part: 'floor_lamp', x: 0.6, z: 8, rot: 0, y: 0 }, { part: 'filing_cabinet', x: q(w - 0.4), z: 5, rot: 1, y: 0 }];
  const points = [{ id: 'back', kind: 'link', to: { room: b.id }, x: mid, z: d - 1, label: 'Back into ' + b.name }];
  if (far) { parts.push({ part: 'door_frame', x: mid, z: 0.2, rot: 0, y: 0 }); points.push({ id: 'on', kind: 'link', to: far, x: mid, z: 1, label: 'The door at the far end' }); }
  return { id: 'passage:' + b.id, kind: 'passage', name: 'Unmarked passage', building: b.id, partner, oneWay: !!far && !partner, w, d, h: 3, floor: PASSAGE.floor, wall: PASSAGE.wall, ceiling: PASSAGE.ceiling,
    slots: { $accent: accentOf(b.districtId), $wall: PASSAGE.wall }, parts, points, seats: [], spawn: { x: mid, z: d - 2.2, yaw: 0 } };
}

// ---- the subway platform ----------------------------------------------------------------------------
const PLATFORM = Object.freeze({ w: 14, d: 30, floor: '#3d4048', wall: '#6d7480', ceiling: '#4a4d55' });
// The platform of a district's station: an island between two trains that stand there as scenery.
// Its doors lead up to the service level and, where the block above is a plaza or a park, up the
// stairs to the street. The board in the middle is where a rider chooses a station (kind 'board');
// what happens then is a change of place.
export function platformOf(seed, edits, dx, dz) {
  const st = station(seed, edits, dx, dz), { w, d } = PLATFORM, mid = w / 2, parts = [];
  const add = (part, x, z, rot = 0, y = 0) => parts.push({ part, x, z, rot, y });
  add('train_carriage', 2, d / 2); add('train_carriage', w - 2, d / 2, 2);
  // The middle of the island is kept clear from end to end; benches and machines stand along the two trains.
  add('door_frame', mid, 0.2); add('sign_post', q(mid + 1.5), 12); add('wall_monitor', mid, 0.1, 0, 2.9);
  for (const z of [7, 23]) { add('bench', q(mid - 2.5), z, 1); add('bench', q(mid + 2.5), z, 3); }
  add('vending_machine', q(mid + 2.5), 15, 3); add('trash_bin', q(mid - 2.5), 15); add('trash_bin', q(mid + 2.5), 18);
  const points = [{ id: 'up', kind: 'link', to: { under: st.block }, x: mid, z: 1, label: 'Stairs up to the service level' },
    { id: 'board', kind: 'board', x: mid, z: 12, label: `Board a train · ${st.lines.join(' and ')}` }];
  if (st.entrance) { add('door_frame', mid, q(d - 0.2)); points.push({ id: 'street', kind: 'link', to: { street: [st.entrance.x, st.entrance.z + 5.4] }, x: mid, z: d - 1, label: 'Stairs up to the street' }); }
  return { id: 'platform:' + st.id, kind: 'platform', name: `${st.name} station · ${st.lines.join(' and ')}`, station: st, w, d, h: 4.4, floor: PLATFORM.floor, wall: PLATFORM.wall, ceiling: PLATFORM.ceiling,
    slots: { $accent: accentOf(st.districtId), $wall: '#8f97a3' }, parts, points, seats: [], spawn: { x: mid, z: 10.5, yaw: Math.PI } };
}

// ---- a room with its ways on ------------------------------------------------------------------------
// Where a new door may go in a room: along the south wall beside the way out first, then up a side
// wall. The first place no furniture stands in and no other door is near is taken; a room too full
// for that still gets its door, at the first place, because the other side of the link exists.
function doorSpots(room, order) {
  const mid = room.w / 2, south = [], west = [], east = [];
  for (let off = 2.4; mid + off <= room.w - 1.3; off = q(off + 1.2)) south.push(off);
  for (let z = q(room.d - 2.6); z >= 3; z = q(z - 1.2)) { west.push({ x: 0.9, z, fx: 0.2, fz: z, rot: 1 }); east.push({ x: q(room.w - 0.9), z, fx: q(room.w - 0.2), fz: z, rot: 1 }); }
  const onSouth = (sign) => south.map((off) => ({ x: q(mid + sign * off), z: q(room.d - 0.9), fx: q(mid + sign * off), fz: q(room.d - 0.2), rot: 0 }));
  const groups = { se: onSouth(1), sw: onSouth(-1), west, east, westFar: [...west].reverse(), eastFar: [...east].reverse() };
  return order.flatMap((name) => groups[name]);
}
function placeDoor(room, order) {
  const spots = doorSpots(room, order);
  const free = (s) => !room.parts.some((p) => !p.y && hits(p.part, p.x, p.z, p.rot, s.x, s.z, 0.5)) && room.points.every((p) => Math.hypot(p.x - s.x, p.z - s.z) >= 1.7);
  return spots.find(free) ?? spots[0] ?? { x: q(room.w / 2 - 2.4), z: q(room.d - 0.9), fx: q(room.w / 2 - 2.4), fz: q(room.d - 0.2), rot: 0 };
}
// A building's room as the city has it: interior(building) with a lift to the roof, stairs to the
// service level and, in a few buildings, an unmarked door, and then furnished as its owner left it
// (furnish.mjs). Pure, like interior().
export function roomOf(seed, edits, b) {
  const base = interior(b);
  if (!base) return null;
  const room = { ...base, parts: [...base.parts], points: [...base.points] };
  const link = (id, to, label, order, extra = {}) => {
    const s = placeDoor(room, order);
    room.parts.push({ part: 'door_frame', x: s.fx, z: s.fz, rot: s.rot, y: 0 });
    room.points.push({ id, kind: 'link', to, x: s.x, z: s.z, label, ...extra });
  };
  if (hasRoof(b)) link('lift', { roof: b.id }, 'Lift to the roof', ['se', 'east', 'sw', 'west']);
  if (goesDown(b)) link('down', { under: blockOfBuilding(b) }, 'Stairs down to the service level', ['sw', 'west', 'se', 'east']);
  if (passageOf(seed, edits, b)) link('hidden', { passage: b.id }, 'Unmarked door', ['westFar', 'eastFar', 'sw', 'se'], { hidden: true });
  // One building of the Forgotten District has a door onto the depths (depths.mjs). Fiction, and the door says so.
  if (b.id === DEPTHS_DOOR) link('depths', { corridor: 0 }, 'A corridor that is on no plan (fiction)', ['westFar', 'eastFar', 'west', 'east']);
  // The doors are placed in the room as it was generated, so no piece of furniture ever moves one.
  return furnish(room, edits?.rooms?.[b.id]);
}

// ---- following a link ---------------------------------------------------------------------------------
// The place a link leads to: { kind, space, building } or null when it no longer exists (a building
// the owner removed since). kind is 'room', 'under', 'passage' or 'roof'.
export function spaceAt(seed, edits, to) {
  if (!to || typeof to !== 'object') return null;
  if (to.under) { const space = under(seed, edits, to.under[0], to.under[1]); return space ? { kind: 'under', space, building: null } : null; }
  if (to.platform) return { kind: 'platform', space: platformOf(seed, edits, to.platform[0], to.platform[1]), building: null };
  if (to.corridor !== undefined) { const space = corridorOf(seed, to.corridor); return space ? { kind: 'corridor', space, building: null } : null; }
  if (to.mall !== undefined) { const space = mallLevelOf(seed, to.mall); return space ? { kind: 'mall', space, building: null } : null; }
  const id = to.room ?? to.passage ?? to.roof, b = id ? buildingById(seed, edits, id) : null;
  if (!b) return null;
  const space = to.room ? roomOf(seed, edits, b) : to.passage ? passageOf(seed, edits, b) : roofOf(b);
  return space ? { kind: to.room ? 'room' : to.passage ? 'passage' : 'roof', space, building: b } : null;
}
// Where the walker stands after coming into a space from `from`: by the door that leads back, a
// step into the room; by the unmarked door when the way in was a passage; else the usual place.
export function arrival(space, from) {
  const door = space.points.find((p) => p.to && same(p.to, from)) ?? (from?.passage ? space.points.find((p) => p.hidden) : null);
  if (!door || space.kind === 'roof') return { ...space.spawn };
  const mx = space.w / 2, mz = space.d / 2, len = Math.hypot(mx - door.x, mz - door.z) || 1;
  return { x: q(door.x + (mx - door.x) / len * 0.3), z: q(door.z + (mz - door.z) / len * 0.3), yaw: Math.atan2(mx - door.x, -(mz - door.z)) };
}
// What a link is called from the other side, for the saved list of passages the owner has found.
export const linkOf = (place) => (place.kind === 'under' ? { under: place.space.block } : place.kind === 'platform' ? { platform: place.space.station.grid } : { [place.kind]: place.building.id });

// ---- for fast travel ------------------------------------------------------------------------------------
// The passages the owner has found, as fast-travel entries. Each leads to the street door of the
// building whose unmarked door it is; one whose building is gone is left out.
export function foundEntries(seed, edits, found) {
  const out = [];
  for (const id of Array.isArray(found) ? found : []) {
    const b = buildingById(seed, edits, id), passage = b ? passageOf(seed, edits, b) : null;
    if (!passage) continue;
    const other = passage.partner ? buildingById(seed, edits, passage.partner) : null;
    out.push({ kind: 'passage', label: `Unmarked passage · behind ${b.name}` + (other ? `, leads to ${other.name}` : passage.oneWay ? ', one way' : ''), hay: 'unmarked passage hidden door secret ' + b.name, building: b });
  }
  return out;
}
// The districts past the first twelve that the owner named or zoned, as fast-travel entries. Each
// leads to the first building that stands there; a district with no building yet is left out.
export function outerEntries(seed, edits) {
  const out = [];
  for (const [id, d] of Object.entries(edits?.districts ?? {})) {
    const m = /^outer_(-?\d+)_(-?\d+)$/.exec(id);
    if (!m) continue;
    const c = districtChunks([Number(m[1]), Number(m[2])]);
    let first = null;
    for (let cz = c.cz0; cz <= c.cz1 && !first; cz++) for (let cx = c.cx0; cx <= c.cx1 && !first; cx++) first = blockOf(seed, cx, cz, edits).buildings[0] ?? null;
    if (first) out.push({ kind: 'district', label: `${d.name} · district past the first twelve`, hay: d.name + ' district outer', building: first });
  }
  return out;
}

