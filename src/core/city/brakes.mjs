// Traffic that gives way. The vehicles of transit.mjs run on the clock alone; this keeps, for each
// vehicle that had to slow down, how far it is held back from where the clock would have it. It
// brakes for whoever is in its lane and for the vehicle ahead, and makes the way up again once the
// lane is free, so after a while the street is the clock's again. Scenery: nothing is saved.
import { part } from './kit.mjs';
import { CHUNK, ROAD } from './districts.mjs';

const SEES = 18, WIDTH = 1.75, GAP = 1.1, BRAKE = 16, PULL = 3.5, HURRY = 1.35; // metres, metres a second, metres a second squared
const HEADING = Object.freeze([[0, 1], [-1, 0], [0, -1], [1, 0]]); // a vehicle's quarter turn as a direction
// Whoever has to stop does not stop on a crossing, where the other street's traffic would run into the
// side: with the nose still before it, the vehicle waits there. nose is where the nose is along the
// way, dir which way that runs (1 up the numbers, -1 down), gap how far it could go. Returns the gap it takes.
function beforeCrossing(nose, dir, long, gap) {
  for (let k = Math.floor((dir > 0 ? nose : -nose - ROAD) / CHUNK) - 1, end = k + 4; k < end; k++) {
    const from = dir > 0 ? k * CHUNK : -(k * CHUNK + ROAD), to = from + ROAD;
    if (nose < from && nose + gap > from && nose + gap - long < to) return Math.max(0, Math.min(gap, from - nose - 0.4));
  }
  return gap;
}
export const HORN_AFTER = 2.5; // seconds a driver waits before the first honk
export function createBrakes() {
  const held = new Map(); // vehicle id -> { lane, back, v, waited, horn }
  return {
    get size() { return held.size; },
    // How far the most held-back vehicle of a lane is behind the clock, and how far one vehicle is.
    lane(id) { let most = 0; for (const h of held.values()) if (h.lane === id && h.back > most) most = h.back; return most; },
    of: (id) => held.get(id)?.back ?? 0,
    clear() { held.clear(); },
    // One moment of the street: `vehicles` as traffic() placed them with these brakes, `walkers` as [[x, z], ...].
    // Returns the vehicles that sound the horn now.
    step(dt, vehicles, walkers) {
      const horns = [], seen = new Set(), lanes = new Map();
      for (const v of vehicles) { const [fx, fz] = HEADING[v.rot], at = v.x * fx + v.z * fz, half = (part(v.part)?.size[2] ?? 4) / 2; (lanes.get(v.lane) ?? lanes.set(v.lane, []).get(v.lane)).push({ v, fx, fz, at, half }); }
      for (const list of lanes.values()) {
        list.sort((a, b) => b.at - a.at); // the first in the lane first
        let ahead = null;
        for (const c of list) {
          const { v, fx, fz, at, half } = c, h = held.get(v.id);
          seen.add(v.id);
          let gap = Infinity, forWalker = false;
          for (const [x, z] of walkers) {
            const on = x * fx + z * fz - at, off = Math.abs((x - v.x) * fz - (z - v.z) * fx);
            if (off < WIDTH && on > -half && on - half < SEES && on - half - GAP < gap) { gap = on - half - GAP; forWalker = true; }
          }
          if (ahead && ahead.at - ahead.half - at - half - 2 < gap) { gap = ahead.at - ahead.half - at - half - 2; forWalker = false; }
          ahead = c;
          if (gap < SEES) gap = beforeCrossing(at + half, fx + fz, half * 2, Math.max(0, gap));
          if (gap >= SEES && !h) continue;
          const now = h ?? { lane: v.lane, back: 0, v: v.speed, waited: 0, horn: 0 }, most = now.back > 0 ? v.speed * HURRY : v.speed, want = gap <= 0 ? 0 : Math.min(most, Math.sqrt(BRAKE * gap), dt > 0 ? gap / dt : most); // never further than the gap in one step, however long the step
          now.v = want < now.v ? (gap <= 0.2 ? 0 : Math.max(want, now.v - BRAKE * 1.6 * dt)) : Math.min(want, now.v + PULL * dt);
          now.back = Math.max(0, now.back + (v.speed - now.v) * dt);
          if (forWalker && now.v < 0.3) { now.waited += dt; if (now.waited > HORN_AFTER + now.horn * 5) { now.horn++; horns.push(v); } } else if (now.v > 1) { now.waited = 0; now.horn = 0; }
          if (now.back <= 0 && now.v >= v.speed - 0.01) held.delete(v.id); else held.set(v.id, now);
        }
      }
      // Out of view it makes up its time too, so it is never suddenly somewhere else when the view comes back to it.
      for (const [id, h] of held) if (!seen.has(id)) { h.v = 0; h.waited = 0; h.back -= PULL * dt; if (h.back <= 0) held.delete(id); }
      return horns;
    },
  };
}
