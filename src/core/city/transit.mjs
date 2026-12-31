// Getting around the city without walking all the way: the subway, the bus, and the traffic that
// is only there to be seen. All of it is worked out from the seed and the owner's edits; nothing
// is stored, no model is asked, and a ride is a change of place and nothing more.
//
//   station(seed, edits, dx, dz)       the subway station of a district: one under every district,
//                                      at its middle block, on two lines (its column and its row)
//   trip(from, to)                     the ride between two stations: which lines, how many stops
//   routeTo(seed, edits, from, b)      on foot, by subway, monorail or bus to a building
//   busStop / busLine                  the stops the generator put on a street, as one line
//   traffic(seed, x, z, reach, t, ..)  the vehicles on the streets near a point at a time: scenery
import { hashText, mix } from './rng.mjs';
import { CHUNK, ROAD, DISTRICT_CHUNKS, DISTRICTS, district, districtAt, districtChunks, outerName } from './districts.mjs';
import { blockOf } from './generate.mjs';

const chunkOf = (v) => Math.floor(v / CHUNK);
export const WALK_SPEED = 1.4;   // metres a second, for the planner's estimates
const RIDE_PER_STOP = 0.75, RIDE_WAIT = 1.5; // minutes

// ---- the subway --------------------------------------------------------------------------------------
// A station is called after its district. The twelve have their own names; past them, the owner's
// name for the district or the one the seed gave it.
export function stationName(seed, edits, dx, dz) {
  const core = DISTRICTS.find((d) => d.grid[0] === dx && d.grid[1] === dz);
  if (core) return core.name.replace(/^The /, '').replace(/ District$/, '');
  return edits?.districts?.[`outer_${dx}_${dz}`]?.name ?? outerName(seed, dx, dz);
}
// A line runs along one column or one row of districts, without end. Columns are lettered and rows
// numbered inside the first plan; past it they carry their grid number.
export const lineName = (kind, n) => (kind === 'column' ? (n >= 0 && n < 26 ? 'Line ' + String.fromCharCode(65 + n) : 'Line N' + n) : (n >= 0 ? 'Line ' + (n + 1) : 'Line R' + n));
export function station(seed, edits, dx, dz) {
  const c = districtChunks([dx, dz]), cx = c.cx0 + 1, cz = c.cz0 + 1, block = blockOf(seed, cx, cz, edits);
  return { id: `st_${dx}_${dz}`, grid: [dx, dz], name: stationName(seed, edits, dx, dz), districtId: block.districtId, block: [cx, cz],
    x: cx * CHUNK + CHUNK / 2, z: cz * CHUNK + CHUNK / 2, entrance: block.entrance ?? null, lines: [lineName('column', dx), lineName('row', dz)] };
}
// The station of the district a point is in.
export function stationNear(seed, edits, x, z) { const at = districtAt(chunkOf(x), chunkOf(z)); return station(seed, edits, at.grid[0], at.grid[1]); }
// The stations a rider is offered: the twelve, the ones around the rider, and every district the
// owner named or zoned. `from` is a grid position.
export function stationsFor(seed, edits, from, reach = 2) {
  const seen = new Map(), add = (dx, dz) => { const k = dx + ',' + dz; if (!seen.has(k)) seen.set(k, station(seed, edits, dx, dz)); };
  for (const d of DISTRICTS) add(d.grid[0], d.grid[1]);
  for (let dz = from[1] - reach; dz <= from[1] + reach; dz++) for (let dx = from[0] - reach; dx <= from[0] + reach; dx++) add(dx, dz);
  for (const id of Object.keys(edits?.districts ?? {})) { const m = /^outer_(-?\d+)_(-?\d+)$/.exec(id); if (m) add(Number(m[1]), Number(m[2])); }
  return [...seen.values()];
}
// The stations of the twelve districts and of every district the owner named, as fast-travel
// entries. Picking one leads to its stairs on the street or, where it has none, to a building over it.
export function stationEntries(seed, edits) {
  return stationsFor(seed, edits, [0, 0], 0).map((st) => ({ kind: 'station', label: `${st.name} station · subway, ${st.lines.join(' and ')}`, hay: st.name + ' station subway train ' + st.lines.join(' '), station: st, building: null }));
}
// The ride from one station to another: along the row first, then along the column, changing once
// at most. Returns { stops, legs: [{ line, toward, stops, to }], minutes }.
export function trip(from, to) {
  const legs = [], dx = to[0] - from[0], dz = to[1] - from[1];
  if (dx) legs.push({ line: lineName('row', from[1]), toward: dx > 0 ? 'east' : 'west', stops: Math.abs(dx), to: [to[0], from[1]] });
  if (dz) legs.push({ line: lineName('column', to[0]), toward: dz > 0 ? 'south' : 'north', stops: Math.abs(dz), to: [to[0], to[1]] });
  const stops = Math.abs(dx) + Math.abs(dz);
  return { stops, legs, minutes: stops ? Math.round((RIDE_WAIT * legs.length + RIDE_PER_STOP * stops) * 10) / 10 : 0 };
}
export const tripWords = (t) => (t.legs.length ? t.legs.map((l) => `${l.line} ${l.toward}, ${l.stops} ${l.stops === 1 ? 'stop' : 'stops'}`).join(', then ') : 'You are already there');

// ---- on foot or by train ---------------------------------------------------------------------------------
const minutesOnFoot = (metres) => Math.max(1, Math.round(metres / WALK_SPEED / 60));
// Streets run on a grid, so the way on foot is counted along the grid, not as the crow flies.
const along = (ax, az, bx, bz) => Math.abs(ax - bx) + Math.abs(az - bz);
// How to get from a place on the street to a building: compare estimated journeys on foot,
// subway, a direct monorail or bus ride, or up to four selectable monorail rides. Walking is a grid-distance
// estimate, not obstacle-aware navigation. Ties prefer walking, subway, direct monorail, bus, then fewer changes.
export function routeTo(seed, edits, from, building) {
  const tx = building.door[0], tz = building.door[1], metres = Math.round(along(from.x, from.z, tx, tz));
  const feet = { metres, minutes: minutesOnFoot(metres) };
  const a = stationNear(seed, edits, from.x, from.z), b = stationNear(seed, edits, tx, tz);
  let subway = null;
  if (a.id !== b.id) {
    const ride = trip(a.grid, b.grid), walkIn = minutesOnFoot(along(from.x, from.z, a.x, a.z)), walkOut = minutesOnFoot(along(b.x, b.z, tx, tz));
    subway = { from: a, to: b, trip: ride, walkIn, walkOut, minutes: Math.round(walkIn + ride.minutes + walkOut) };
  }
  const monorail = monorailRoute(seed, edits, from, tx, tz);
  let best = subway && subway.minutes < feet.minutes ? 'subway' : 'feet';
  if (monorail && monorail.minutes < (best === 'subway' ? subway.minutes : feet.minutes)) best = 'monorail';
  const bus = busRoute(seed, edits, from, tx, tz);
  if (bus && bus.minutes < ({ feet, subway, monorail }[best].minutes)) best = 'bus';
  const monorailTransfer = monorail ? null : monorailRoute(seed, edits, from, tx, tz, true);
  const monorailMulti = monorail || monorailTransfer ? null : multiMonorailRoute(seed, edits, from, tx, tz);
  if (monorailTransfer && monorailTransfer.minutes < ({ feet, subway, monorail, bus }[best].minutes)) best = 'monorail-transfer';
  if (monorailMulti && monorailMulti.minutes < ({ feet, subway, monorail, bus, 'monorail-transfer': monorailTransfer }[best].minutes)) best = 'monorail-multi';
  const words = best === 'monorail-multi'
    ? `By monorail with ${monorailMulti.legs.length - 1} changes: about ${monorailMulti.minutes} min. Walk to ${monorailMulti.from.name} stop's lift (${monorailMulti.walkIn} min), ${monorailMulti.legs.map((leg, i) => (i ? 'Board again at its lift, ' : '') + monorailWords(leg.from, leg.to) + ' to ' + leg.to.name + '.').join(' ')} Then ${monorailMulti.walkOut} min on foot. On foot it is ${feet.minutes} min.`
    : best === 'monorail-transfer'
    ? `By monorail with one change: about ${monorailTransfer.minutes} min. Walk to ${monorailTransfer.from.name} stop's lift (${monorailTransfer.walkIn} min), ${monorailWords(monorailTransfer.from, monorailTransfer.via)} to ${monorailTransfer.via.name}. Board again at its lift, ${monorailWords(monorailTransfer.via, monorailTransfer.to)} to ${monorailTransfer.to.name}, then ${monorailTransfer.walkOut} min on foot. On foot it is ${feet.minutes} min.`
    : best === 'bus'
    ? `By bus: about ${bus.minutes} min. Walk to ${bus.from.name} (${bus.walkIn} min), ${busLineName(bus.from.line)} ${bus.to.block[1] > bus.from.block[1] ? 'south' : 'north'} to ${bus.to.name}, then ${bus.walkOut} min on foot. On foot it is ${feet.minutes} min.`
    : best === 'monorail'
    ? `By monorail: about ${monorail.minutes} min. Walk to ${monorail.from.name} stop's lift (${monorail.walkIn} min), ${monorailWords(monorail.from, monorail.to)} to ${monorail.to.name}, then ${monorail.walkOut} min on foot. On foot it is ${feet.minutes} min.`
    : best === 'feet' ? `On foot: about ${feet.minutes} min (${feet.metres} m).`
    : `By subway: about ${subway.minutes} min. Walk to ${a.name} station (${subway.walkIn} min), ${tripWords(subway.trip)} to ${b.name}, then ${subway.walkOut} min on foot. On foot it is ${feet.minutes} min.`;
  return { feet, subway, monorail, bus, monorailTransfer, monorailMulti, best, words };
}

// ---- the bus -------------------------------------------------------------------------------------------
// The stop the generator put on a block's west walk, if it did and the owner left it standing.
export function busStop(seed, edits, cx, cz) {
  const block = blockOf(seed, cx, cz, edits), p = block.props.find((x) => x.part === 'bus_stop' && !x.owner);
  if (!p) return null;
  const d = district(block.districtId), where = d ? d.name : edits?.districts?.[block.districtId]?.name ?? 'block ' + cx + ', ' + cz;
  return { id: `bus_${cx}_${cz}`, line: cx, name: `${where} · block ${cx}, ${cz}`, x: p.x, z: p.z, block: [cx, cz], closed: block.street === 'walk' };
}
// One bus line is one street running north to south: every stop on it within `reach` blocks. A stop
// on a street its owner closed to traffic is left out; no bus comes there.
const BUS_REACH = 12, BUS_SPEED = 8; // blocks in boarding menu, modeled metres per second
export function busLine(seed, edits, cx, cz, reach = BUS_REACH) {
  const out = [];
  for (let j = cz - reach; j <= cz + reach; j++) { const s = busStop(seed, edits, cx, j); if (s && !s.closed) out.push(s); }
  return out;
}
export const busLineName = (cx) => 'Bus ' + (cx >= 0 ? cx + 1 : 'W' + -cx);
// Examine only nearby boarding/alighting stops: three columns beside the rider,
// five rows around either endpoint. The same reach as the actual boarding menu
// applies, and a pedestrian-only segment makes a direct ride unsuitable.
function busRoute(seed, edits, from, tx, tz) {
  const cx = chunkOf(from.x), a = chunkOf(from.z), b = chunkOf(tz);
  if (Math.abs(a - b) > BUS_REACH + 4 || Math.abs(cx - chunkOf(tx)) > 2) return null;
  const blocks = new Map(), read = (x, z) => {
    const key = x + ',' + z;
    if (!blocks.has(key)) blocks.set(key, busStop(seed, edits, x, z));
    return blocks.get(key);
  };
  let best = null;
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let i = a - 2; i <= a + 2; i++) {
      const start = read(x, i);
      if (!start || start.closed) continue;
      for (let j = b - 2; j <= b + 2; j++) {
        if (j === i || Math.abs(j - i) > BUS_REACH) continue;
        const end = read(x, j);
        if (!end || end.closed) continue;
        const walkIn = minutesOnFoot(along(from.x, from.z, start.x, start.z));
        const walkOut = minutesOnFoot(along(end.x, end.z, tx, tz));
        const rideMinutes = Math.round((RIDE_WAIT + Math.abs(end.z - start.z) / BUS_SPEED / 60) * 10) / 10;
        const minutes = Math.round(walkIn + rideMinutes + walkOut);
        if (best && minutes >= best.minutes) continue;
        let closed = false;
        for (let k = Math.min(i, j); k <= Math.max(i, j); k++) if (blockOf(seed, x, k, edits).street === 'walk') { closed = true; break; }
        if (closed) continue;
        best = { from: start, to: end, walkIn, walkOut, rideMinutes, minutes };
      }
    }
  }
  return best;
}


// ---- the monorail ------------------------------------------------------------------------------------
// One line on two beams over the street that divides the first row of districts from the second,
// running east and west without end, with a stop over the middle block of every district it
// passes. Like the rest of this file it is worked out and never stored. The view draws its beams,
// pillars, stops and cars from what is here; a car is scenery and carries only the rider who asked.
const MONO_CZ = districtChunks([0, 1]).cz0;
const MONO_SPEED = 13, MONO_LIMIT = 4000;
export const MONORAIL = Object.freeze({ cz: MONO_CZ, z: MONO_CZ * CHUNK + ROAD / 2, beam: 6.6, top: 7.1, side: 1.7, doorZ: MONO_CZ * CHUNK + ROAD + 1 });
// The stop of the district in column dx: over the street by its middle block, with its lift on the walk south of it.
export function monorailStop(seed, edits, dx) {
  if (!Number.isInteger(dx) || Math.abs(dx) > MONO_LIMIT) return null;
  const cx = districtChunks([dx, 1]).cx0 + 1, x = cx * CHUNK + ROAD + (CHUNK - ROAD) / 2;
  return { id: `mono_${dx}`, grid: dx, name: stationName(seed, edits, dx, 1), x, z: MONORAIL.z, door: { x, z: MONORAIL.doorZ }, block: [cx, MONO_CZ] };
}
// The stop whose lift stands within `reach` metres of a point, or null.
export function monorailNear(seed, edits, x, z, reach = 3.5) {
  if (Math.abs(z - MONORAIL.doorZ) > reach) return null;
  const stop = monorailStop(seed, edits, districtAt(chunkOf(x), MONO_CZ).grid[0]);
  return stop && Math.hypot(stop.door.x - x, stop.door.z - z) <= reach ? stop : null;
}
// The stops a rider is offered: the four of the first plan and those up to `reach` districts either way.
export function monorailStops(seed, edits, dx, reach = 3) {
  const out = [];
  const [lo, hi] = monorailRange(dx, reach);
  for (let i = lo; i <= hi; i++) out.push(monorailStop(seed, edits, i));
  return out;
}
// Keep the planner and the existing boarding menu on the same direct-stop range.
function monorailRange(dx, reach = 3) {
  return [Math.max(-MONO_LIMIT, Math.min(0, dx - reach)), Math.min(MONO_LIMIT, Math.max(3, dx + reach))];
}
function monorailRoute(seed, edits, from, tx, tz, transfer = false) {
  const origin = monorailStop(seed, edits, 0).x, spacing = DISTRICT_CHUNKS * CHUNK;
  const nearest = (x) => monorailStop(seed, edits, Math.round((x - origin) / spacing));
  const start = nearest(from.x), end = nearest(tx);
  if (!start || !end || start.id === end.id) return null;
  const [lo, hi] = monorailRange(start.grid);
  const direct = end.grid >= lo && end.grid <= hi;
  let via = null;
  if (transfer) {
    if (direct) return null; // a second boarding can never improve a direct ride
    // Only consider monotonic intermediate stops that appear in the first menu and
    // are at most three columns from the destination. Any outside-core destination
    // is offered on the second menu exactly when it is within that local reach.
    // Clamp the nearest-to-destination candidate without enumerating a long line.
    const west = end.grid < start.grid;
    const first = Math.max(lo, Math.min(start.grid, end.grid) + 1, end.grid - 3);
    const last = Math.min(hi, Math.max(start.grid, end.grid) - 1, end.grid + 3);
    if (first > last) return null;
    via = monorailStop(seed, edits, west ? first : last);
    const [nextLo, nextHi] = monorailRange(via.grid);
    if (end.grid < nextLo || end.grid > nextHi) return null;
  } else if (!direct) return null; // the rider cannot select this direct journey
  const walkIn = minutesOnFoot(along(from.x, from.z, start.door.x, start.door.z));
  const walkOut = minutesOnFoot(along(end.door.x, end.door.z, tx, tz));
  // A fictional travel estimate, not the compressed on-screen animation duration.
  const rideMinutes = Math.round((RIDE_WAIT * (via ? 2 : 1) + Math.abs(end.x - start.x) / MONO_SPEED / 60) * 10) / 10;
  return { from: start, to: end, ...(via ? { via } : {}), walkIn, walkOut, rideMinutes, minutes: Math.round(walkIn + rideMinutes + walkOut) };
}

// Longer trips use at most four actual boardings. A monotonic farthest offered
// stop minimizes the number of boardings on this interval menu; no enumeration
// of distant stops is needed. Direct and one-change journeys stay unchanged.
function multiMonorailRoute(seed, edits, from, tx, tz) {
  const origin = monorailStop(seed, edits, 0).x, spacing = DISTRICT_CHUNKS * CHUNK;
  const nearest = (x) => monorailStop(seed, edits, Math.round((x - origin) / spacing));
  const start = nearest(from.x), end = nearest(tx);
  if (!start || !end || start.id === end.id) return null;
  let current = start;
  const legs = [];
  for (let i = 0; i < 4 && current.grid !== end.grid; i++) {
    const [lo, hi] = monorailRange(current.grid);
    const nextGrid = end.grid > current.grid ? Math.min(hi, end.grid) : Math.max(lo, end.grid);
    if (nextGrid === current.grid) return null;
    const next = monorailStop(seed, edits, nextGrid);
    if (!next) return null;
    legs.push({ from: current, to: next });
    current = next;
  }
  if (current.grid !== end.grid || legs.length < 3) return null;
  const walkIn = minutesOnFoot(along(from.x, from.z, start.door.x, start.door.z));
  const walkOut = minutesOnFoot(along(end.door.x, end.door.z, tx, tz));
  const rideMinutes = Math.round((RIDE_WAIT * legs.length + Math.abs(end.x - start.x) / MONO_SPEED / 60) * 10) / 10;
  return { from: start, to: end, legs, walkIn, walkOut, rideMinutes, minutes: Math.round(walkIn + rideMinutes + walkOut) };
}
export const monorailWords = (from, to) => { const n = to.grid - from.grid; return n ? `${Math.abs(n)} ${Math.abs(n) === 1 ? 'stop' : 'stops'} ${n > 0 ? 'east' : 'west'}` : 'You are already there'; };
// The four stops of the first plan as fast-travel entries. Picking one leads to its lift on the street.
export function monorailEntries(seed, edits) {
  return [0, 1, 2, 3].map((dx) => monorailStop(seed, edits, dx)).map((stop) => ({ kind: 'monorail', label: `${stop.name} stop · monorail`, hay: `${stop.name} stop · monorail ${stop.name} monorail stop train`, stop, building: null }));
}
// The cars near x at time t (seconds): one stream on each beam, east on the south beam and west
// on the north one. Scenery, from the seed and the clock, like the traffic under them.
export function monorailCars(seed, x, reach, t) {
  const out = [], h = hashText(seed + ':monorail'), spacing = 380 + h % 90, speed = MONO_SPEED;
  for (const east of [true, false]) {
    const offset = (east ? 1 : -1) * t * speed + (east ? h % spacing : (h >>> 9) % spacing);
    for (let k = Math.ceil((x - reach - offset) / spacing); k <= Math.floor((x + reach - offset) / spacing); k++) out.push({ x: k * spacing + offset, z: MONORAIL.z + (east ? MONORAIL.side : -MONORAIL.side), y: MONORAIL.top, rot: east ? 3 : 1 });
  }
  return out;
}

// ---- traffic: scenery ---------------------------------------------------------------------------------
// The vehicles within `reach` metres of (x, z) at time t (seconds). Each street carries two endless
// streams, one each way, at a steady speed; where a vehicle is at a time follows from the seed, so
// two windows show the same street the same way. closed(cx, cz) says a block's streets are for
// people only. Nothing here turns, parks or carries anyone: a vehicle is a moving picture. It stops
// for nothing either, unless it is given brakes (`held`).
const KINDS = Object.freeze(['car', 'car', 'car', 'van', 'car', 'car', 'van', 'car']);
export const PAINT = Object.freeze(['#7b7873', '#8a3b35', '#3d5a80', '#c9c4b5', '#2f3a34', '#b08a4a']);
// held (brakes.mjs) is what keeps vehicles back that had to brake: how far each one is behind the clock.
export function traffic(seed, x, z, reach, t, closed = () => false, hasBus = () => false, density = 1, held = null) {
  const out = [], base = hashText(seed + ':traffic');
  const lane = (kind, index, dir) => {
    // density (the owner's choice of street life) closes or opens the gaps of a stream; at 1 nothing changes.
    const h = mix(base, kind, index, dir), usual = 150 + h % 120, spacing = usual / density, speed = 7 + (h >>> 8) % 5, phase = ((h >>> 16) % usual) / density;
    const centre = kind === 0 ? z : x, offset = phase + (dir ? -1 : 1) * t * speed;
    const id = `${kind}_${index}_${dir}`, late = held?.lane(id) ?? 0, on = dir ? -1 : 1;
    for (let k = Math.ceil((centre - reach - (dir ? late : 0) - offset) / spacing); k <= Math.floor((centre + reach + (dir ? 0 : late) - offset) / spacing); k++) {
      const back = late ? held.of(id + '_' + k) : 0, s = k * spacing + offset - on * back, pick = mix(h, k);
      if (late && Math.abs(s - centre) > reach) continue;
      // kind 0: a street running north to south at column `index`; kind 1: west to east at row `index`.
      const vx = kind === 0 ? index * CHUNK + (dir ? 5.8 : 2.2) : s, vz = kind === 0 ? s : index * CHUNK + (dir ? 2.2 : 5.8);
      const cx = kind === 0 ? index : chunkOf(vx), cz = kind === 0 ? chunkOf(vz) : index;
      if (closed(cx, cz)) continue;
      const part = kind === 0 && pick % 5 === 0 && hasBus(index) ? 'bus' : KINDS[pick % KINDS.length];
      out.push({ part, x: vx, z: vz, rot: kind === 0 ? (dir ? 2 : 0) : (dir ? 1 : 3), paint: PAINT[(pick >>> 4) % PAINT.length], id: id + '_' + k, lane: id, speed });
    }
  };
  for (let c = chunkOf(x - reach); c <= chunkOf(x + reach); c++) if (Math.abs(c * CHUNK + ROAD / 2 - x) <= reach + ROAD) { lane(0, c, 0); lane(0, c, 1); }
  for (let r = chunkOf(z - reach); r <= chunkOf(z + reach); r++) if (Math.abs(r * CHUNK + ROAD / 2 - z) <= reach + ROAD) { lane(1, r, 0); lane(1, r, 1); }
  return out;
}
