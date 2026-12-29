// Deterministic city blocks. chunk(seed, cx, cz) always returns the same block for the same seed,
// so nothing generated is ever stored: only the owner's edits are (see city-store.js).
// Integer arithmetic only. editions/godot-3d/city_gen.gd mirrors this file line for line and both
// are checked against test/fixtures/city/contract.json.
import { hashText, mix, rng } from './rng.mjs';
import { typeOf } from './types.mjs';
import { CHUNK, ROAD, FLOOR, PATTERNS, ZONES, ZONE_IDS, DISTRICTS, districtAt, districtChunks, landmarkId } from './districts.mjs';

export const SPAWN = Object.freeze({ x: 36, z: 52, yaw: 0 }); // on the Central plaza, facing north
const BLOCK0 = ROAD + 2, BLOCK1 = CHUNK - 2;                  // where lots may stand inside a block
const LAMPS = Object.freeze([16, 32, 48]);
const TREES = Object.freeze(['tree_small', 'tree_medium', 'tree_large']);
const PLANTERS = Object.freeze([[29, 29], [43, 29], [29, 43], [43, 43]]);

// The side of a lot nearest the street: 0 south, 1 west, 2 north, 3 east. Ties go to the first.
function facing(lx, lz, lw, ld) {
  const gaps = [BLOCK1 - (lz + ld), lx - BLOCK0, lz - BLOCK0, BLOCK1 - (lx + lw)];
  let best = 0;
  for (let i = 1; i < 4; i++) if (gaps[i] < gaps[best]) best = i;
  return best;
}
function doorOf(x, z, w, d, rot) {
  if (rot === 0) return [x + (w >> 1), z + d + 1];
  if (rot === 1) return [x - 1, z + (d >> 1)];
  if (rot === 2) return [x + (w >> 1), z - 1];
  return [x + w + 1, z + (d >> 1)];
}
function building(id, type, districtId, name, style, floors, tint, lot, margin, origin, ox, oz) {
  const [lx, lz, lw, ld] = lot, x = ox + lx + margin, z = oz + lz + margin, w = lw - 2 * margin, d = ld - 2 * margin;
  const rot = facing(lx, lz, lw, ld);
  return { id, type, districtId, name, style, floors, tint, x, z, w, d, h: floors * FLOOR, rot, door: doorOf(x, z, w, d, rot), origin };
}

export function zoneOf(seed, cx, cz) {
  const where = districtAt(cx, cz);
  return where.core ? where.core.zone : ZONE_IDS[mix(hashText(seed), where.grid[0], where.grid[1], 77) % ZONE_IDS.length];
}

// zoning is the owner's zone for this block's district, where one was chosen (blockOf passes it): it
// replaces the zone the seed picked for a district past the first twelve, and nothing else.
export function chunk(seed, cx, cz, zoning = null) {
  const where = districtAt(cx, cz), core = where.core, ox = cx * CHUNK, oz = cz * CHUNK;
  const r = rng(mix(hashText(seed), cx, cz));
  const zoneId = !core && zoning && Object.hasOwn(ZONES, zoning) ? zoning : zoneOf(seed, cx, cz), zone = ZONES[zoneId];
  const pick = r();
  const pattern = core ? core.plan[where.j][where.i] : zone.patterns[pick % zone.patterns.length];
  const lots = PATTERNS[pattern], buildings = [], props = [];
  for (let k = 0; k < lots.length; k++) {
    // Five draws for every lot, used or not, so one lot's building never shifts another's.
    const roll = r(), a = r(), b = r(), c = r(), e = r();
    const mark = core ? core.landmarks.find((m) => m.at[0] === where.i && m.at[1] === where.j && m.at[2] === k) : null;
    if (mark) {
      const t = typeOf(mark.type);
      const made = building(landmarkId(core.id, mark.slug), mark.type, where.id, mark.name ?? t.label, mark.style ?? t.style,
        mark.floors ?? t.floors, 0, lots[k], 2, 'landmark', ox, oz);
      if (mark.opens) made.app = mark.opens;
      buildings.push(made);
      continue;
    }
    if (pattern === 'plaza') continue;
    if (roll % 8 === 0) { props.push({ part: 'tree_medium', x: ox + lots[k][0] + (lots[k][2] >> 1), z: oz + lots[k][1] + (lots[k][3] >> 1), rot: 0 }); continue; }
    const floors = zone.floors[0] + a % (zone.floors[1] - zone.floors[0] + 1);
    buildings.push(building(`g_${cx}_${cz}_${k}`, 'vacant', where.id, `Block ${cx},${cz} · ${k + 1}`, zone.styles[b % zone.styles.length],
      floors, c % 4, lots[k], 1 + e % 3, 'generated', ox, oz));
  }
  for (const p of LAMPS) { props.push({ part: 'streetlight', x: ox + ROAD + 1, z: oz + p, rot: 0 }); props.push({ part: 'streetlight', x: ox + p, z: oz + ROAD + 1, rot: 0 }); }
  if (pattern === 'park' || pattern === 'plaza') {
    const count = pattern === 'park' ? 8 + r() % 5 : 4;
    for (let n = 0; n < count; n++) {
      const tx = r() % 44, tz = r() % 44, ts = r() % 3;
      // A plaza keeps its two walks through the middle clear; the draws are made either way.
      if (pattern === 'plaza' && (Math.abs(14 + tx - 36) < 4 || Math.abs(14 + tz - 36) < 4)) continue;
      props.push({ part: TREES[ts], x: ox + 14 + tx, z: oz + 14 + tz, rot: 0 });
    }
    props.push({ part: pattern === 'plaza' ? 'fountain' : 'bench', x: ox + 36, z: oz + 36, rot: 0 });
    if (pattern === 'plaza') for (const [px, pz] of PLANTERS) props.push({ part: 'planter', x: ox + px, z: oz + pz, rot: 0 });
  }
  // Street furniture, the same for a block whatever stands on it: two crossings by the corner, and
  // on some blocks a bus stop on the west walk and a bench with a bin on the north walk.
  props.push({ part: 'crosswalk', x: ox + (ROAD >> 1), z: oz + ROAD + 3, rot: 0 }, { part: 'crosswalk', x: ox + ROAD + 3, z: oz + (ROAD >> 1), rot: 1 });
  const street = mix(hashText(seed + ':street'), cx, cz);
  if (street % 4 === 0) props.push({ part: 'bus_stop', x: ox + ROAD + 1, z: oz + 40, rot: 1 });
  if ((street >>> 2) % 3 === 0) props.push({ part: 'bench', x: ox + 24, z: oz + ROAD + 1, rot: 2 }, { part: 'trash_bin', x: ox + 27, z: oz + ROAD + 1, rot: 0 });
  return { cx, cz, districtId: where.id, core: !!core, zone: zoneId, pattern, buildings, props };
}

// The owner's edits laid over a generated block. edits is the validated document from schema.mjs.
// A block the owner turned into a park or a plaza: its generated buildings give way to trees or
// paving, named buildings and street furniture stay. The trees come from the block's own place,
// so the same block is landscaped the same way every time.
const KEEP = Object.freeze(['streetlight', 'crosswalk', 'bus_stop', 'trash_bin']);
function landscape(block, pattern, placed = []) {
  const ox = block.cx * CHUNK, oz = block.cz * CHUNK, r = rng(mix(0x9e3779b9, block.cx, block.cz, pattern === 'park' ? 1 : 2));
  const named = block.buildings.filter((b) => b.origin !== 'generated');
  const props = block.props.filter((p) => KEEP.includes(p.part) || (p.part === 'bench' && p.z === oz + ROAD + 1));
  // Trees, the fountain and planters keep clear of every building that stays: named ones and the owner's.
  const clear = (x, z) => ![...named, ...placed].some((b) => x > b.x - 5 && x < b.x + b.w + 5 && z > b.z - 5 && z < b.z + b.d + 5);
  const count = pattern === 'park' ? 8 + r() % 5 : 4;
  for (let n = 0; n < count; n++) {
    const tx = r() % 44, tz = r() % 44, ts = r() % 3, x = ox + 14 + tx, z = oz + 14 + tz;
    if (pattern === 'plaza' && (Math.abs(14 + tx - 36) < 4 || Math.abs(14 + tz - 36) < 4)) continue;
    if (clear(x, z)) props.push({ part: TREES[ts], x, z, rot: 0 });
  }
  if (clear(ox + 36, oz + 36)) props.push({ part: pattern === 'plaza' ? 'fountain' : 'bench', x: ox + 36, z: oz + 36, rot: 0 });
  if (pattern === 'plaza') for (const [px, pz] of PLANTERS) if (clear(ox + px, oz + pz)) props.push({ part: 'planter', x: ox + px, z: oz + pz, rot: 0 });
  return { ...block, pattern, buildings: named, props, landscaped: true };
}
export function applyEdits(block, edits) {
  if (!edits) return block;
  const change = edits.blocks?.[block.cx + ',' + block.cz];
  if (change?.pattern) { const bx = block.cx * CHUNK, bz = block.cz * CHUNK; block = landscape(block, change.pattern, edits.buildings.filter((b) => b.x >= bx && b.x < bx + CHUNK && b.z >= bz && b.z < bz + CHUNK)); }
  if (change?.street === 'walk') block = { ...block, street: 'walk', props: block.props.filter((p) => p.part !== 'crosswalk') };
  const removed = new Set(edits.removed), out = [];
  const x0 = block.cx * CHUNK, z0 = block.cz * CHUNK;
  const mine = edits.buildings.filter((b) => b.x >= x0 && b.x < x0 + CHUNK && b.z >= z0 && b.z < z0 + CHUNK);
  for (const b of block.buildings) {
    if (removed.has(b.id)) continue;
    // What the owner placed stays where it is when the city around it is grown again (another seed,
    // another zone): a generated building that would stand in the same place gives way.
    if (b.origin === 'generated' && mine.some((m) => b.x < m.x + m.w && m.x < b.x + b.w && b.z < m.z + m.d && m.z < b.z + b.d)) continue;
    const o = edits.overrides[b.id];
    // A building given other floors is as tall as its floors: its height follows the change.
    out.push(o ? { ...b, ...o, id: b.id, edited: true, h: (o.floors ?? b.floors) * FLOOR } : b);
  }
  for (const b of mine) out.push({ ...b, districtId: block.districtId, origin: 'user', h: b.floors * FLOOR, door: doorOf(b.x, b.z, b.w, b.d, b.rot) });
  // A building the owner placed clears the generated trees and furniture under it and a metre around.
  const kept = mine.length ? block.props.filter((p) => !mine.some((b) => p.x > b.x - 1 && p.x < b.x + b.w + 1 && p.z > b.z - 1 && p.z < b.z + b.d + 1)) : block.props;
  const placed = (edits.props ?? []).filter((p) => p.x >= x0 && p.x < x0 + CHUNK && p.z >= z0 && p.z < z0 + CHUNK).map((p) => ({ ...p, owner: true }));
  return { ...block, buildings: out, props: placed.length ? [...kept, ...placed] : kept };
}

// One block as the city has it now: generated from the seed, zoned as the owner zoned its district,
// with the owner's edits laid over it. Everything that shows or asks about a block goes through here.
export function zoningOf(edits, cx, cz) {
  const where = districtAt(cx, cz);
  return where.core ? null : edits?.districts?.[where.id]?.zone ?? null;
}
// The middle block of every district is where its subway station is: its district's grid position,
// or null for any other block.
export const stationGridOf = (cx, cz) => { const at = districtAt(cx, cz); return at.i === 1 && at.j === 1 ? at.grid : null; };
// Where that block is a plaza or a park, the stairs down stand on the street, at the north end of
// the middle walk: one kit part, in the block's `entrance`. Trees give way to it; a building the
// owner put there keeps its place, and the station is then reached from below only.
const ENTRANCE = Object.freeze([36, 17]);
function withStation(block) {
  if (!stationGridOf(block.cx, block.cz) || (block.pattern !== 'plaza' && block.pattern !== 'park')) return block;
  const x = block.cx * CHUNK + ENTRANCE[0], z = block.cz * CHUNK + ENTRANCE[1];
  if (block.buildings.some((b) => x + 3.5 > b.x && x - 3.5 < b.x + b.w && z + 5 > b.z && z - 5 < b.z + b.d)) return block;
  const props = block.props.filter((p) => p.owner || Math.abs(p.x - x) >= 4.5 || Math.abs(p.z - z) >= 6);
  return { ...block, props: [...props, { part: 'subway_entrance', x, z, rot: 0, transit: true }], entrance: { x, z } };
}
export function blockOf(seed, cx, cz, edits = null) {
  return withStation(applyEdits(chunk(seed, cx, cz, zoningOf(edits, cx, cz)), edits));
}
// A building by its stable id, wherever it stands, or null. A generated id names its block; a named
// building is looked up in its district; one the owner placed is found by where it stands.
export function buildingById(seed, edits, id) {
  if (typeof id !== 'string') return null;
  const g = /^g_(-?\d+)_(-?\d+)_\d+$/.exec(id);
  if (g) return blockOf(seed, Number(g[1]), Number(g[2]), edits).buildings.find((b) => b.id === id) ?? null;
  const own = edits?.buildings.find((b) => b.id === id);
  if (own) return blockOf(seed, Math.floor(own.x / CHUNK), Math.floor(own.z / CHUNK), edits).buildings.find((b) => b.id === id) ?? null;
  const d = DISTRICTS.find((x) => id.startsWith(x.id + '.'));
  if (!d) return null;
  const c = districtChunks(d.grid);
  for (let cz = c.cz0; cz <= c.cz1; cz++) for (let cx = c.cx0; cx <= c.cx1; cx++) {
    const found = blockOf(seed, cx, cz, edits).buildings.find((b) => b.id === id);
    if (found) return found;
  }
  return null;
}

// Every named building of the twelve districts with any edits applied, and every building the
// owner placed or changed anywhere: the city's directory.
export function directory(seed, edits = null) {
  const out = [];
  for (const d of DISTRICTS) {
    const c = districtChunks(d.grid);
    for (let cz = c.cz0; cz <= c.cz1; cz++) for (let cx = c.cx0; cx <= c.cx1; cx++) {
      for (const b of blockOf(seed, cx, cz, edits).buildings) if (b.origin !== 'generated' || b.edited) out.push(b);
    }
  }
  // Past the twelve districts the city is endless, so only what the owner placed or changed there is listed.
  if (edits) {
    const more = new Set();
    for (const b of edits.buildings) more.add(Math.floor(b.x / CHUNK) + ',' + Math.floor(b.z / CHUNK));
    for (const id of Object.keys(edits.overrides)) { const g = /^g_(-?\d+)_(-?\d+)_\d+$/.exec(id); if (g) more.add(g[1] + ',' + g[2]); }
    for (const key of more) {
      const [cx, cz] = key.split(',').map(Number);
      if (districtAt(cx, cz).core) continue;
      for (const b of blockOf(seed, cx, cz, edits).buildings) if (b.origin !== 'generated' || b.edited) out.push(b);
    }
  }
  return out;
}
