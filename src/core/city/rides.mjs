// Rides you can watch. Each is a short stretch of pure geometry: where the rider is at each moment
// between leaving and arriving. A ride changes the place and nothing else: no time of the city's
// passes and nothing is written. With motion reduced, or on the 2D map, a ride is a cut.
import { CHUNK } from './districts.mjs';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => { const s = clamp(t, 0, 1); return s * s * (3 - 2 * s); };
const lerp = (a, b, t) => a + (b - a) * t;

// A bus along its street. from and to are [x, z] of the two stops; the bus keeps to the middle of
// the roadway beside them (the road strip is the first eight metres of a block).
export function busRide(from, to) {
  const lane = Math.floor(from[0] / CHUNK) * CHUNK + 4, far = Math.abs(to[1] - from[1]), south = to[1] >= from[1];
  const seconds = clamp(far / 20, 3, 9);
  return { kind: 'bus', seconds, metres: far,
    at: (t) => ({ x: lane, z: lerp(from[1], to[1], ease(t / seconds)), y: 1.1, yaw: south ? Math.PI : 0, pitch: 0 }) };
}

// A monorail car on its beam, between two stops of the line. fromX and toX are the stops' places
// along the line; z is the beam the car rides and y the height of its floor.
export function monorailRide(fromX, toX, z, y) {
  const far = Math.abs(toX - fromX), east = toX >= fromX, seconds = clamp(far / 32, 4, 10);
  return { kind: 'monorail', seconds, metres: far,
    at: (t) => ({ x: lerp(fromX, toX, ease(t / seconds)), z, y, yaw: east ? Math.PI / 2 : -Math.PI / 2, pitch: -0.08 }) };
}

// A lift on the face of a building, between the street at its door and its roof. door is the
// point on the walk in front of the door and out is the unit direction away from the building.
export function liftRide(door, out, height, up = true) {
  const seconds = clamp(height / 10, 2, 6), yaw = Math.atan2(out[0], -out[1]);
  return { kind: 'lift', seconds, metres: height,
    at: (t) => { const s = ease(t / seconds); return { x: door[0] + out[0] * 1.5, z: door[1] + out[1] * 1.5, y: (up ? s : 1 - s) * height, yaw, pitch: up ? -0.15 : -0.35 }; } };
}

// A train between two platforms. Platforms share one plan (w by d, tracks along z), so the ride is
// told in platform coordinates: the carriage that stands on the west track is the train. It pulls
// out of the first platform, runs through the tunnel, and pulls into the second, where it stands
// again. leg says which platform is around the rider: 'leave' and 'tunnel' are the first one's
// space, 'arrive' the second's. The rider looks out of the front, down the track.
export const TUNNEL = 70; // metres of tunnel shown on each side of a platform
export const TRACK_X = 2;  // the west track of a platform (spaces.mjs stands a carriage on it)
export function trainRide(plan, stops = 1) {
  const seconds = clamp(3.5 + stops * 0.6, 4, 9), x = TRACK_X, mid = plan.d / 2;
  return { kind: 'train', seconds, metres: stops,
    at: (t) => {
      const p = clamp(t / seconds, 0, 1);
      if (p < 0.4) { const s = p / 0.4; return { leg: 'leave', x, z: mid + s * s * TUNNEL, y: 0.3, yaw: Math.PI, pitch: 0 }; }
      if (p < 0.6) return { leg: 'tunnel', x, z: mid + TUNNEL + (p - 0.4) / 0.2 * TUNNEL, y: 0.3, yaw: Math.PI, pitch: 0 };
      const s = (p - 0.6) / 0.4, back = (1 - s) * (1 - s);
      return { leg: 'arrive', x, z: mid - back * TUNNEL, y: 0.3, yaw: Math.PI, pitch: 0 };
    } };
}
// A platform as a rider sees it from the train: the same room without the carriage on the rider's
// track, because that carriage is the train the rider is in.
export const ridersPlatform = (plan) => ({ ...plan, parts: plan.parts.filter((p) => !(p.part === 'train_carriage' && p.x < plan.w / 2)) });
// The tunnel's lamps near a rider at z: [x, y, z] of each, fixed to the tunnel, so they pass by.
export function tunnelLamps(plan, z, reach = 48) {
  const out = [];
  for (let k = Math.ceil((z - reach) / 8); k * 8 <= z + reach; k++) {
    const at = k * 8;
    if (at > -2 && at < plan.d + 2) continue; // the platform has its own light
    out.push([0.3, 3.3, at], [plan.w - 0.3, 3.3, at]);
  }
  return out;
}
// The tunnel itself near a rider at z, as plain boxes [x, y, z, sx, sy, sz, tone] (a box stands on
// the centre of its base): floor, walls and ceiling in eight-metre lengths, a rib with a beam across
// at each joint, and the rails and sleepers of the rider's track. tone: 0 shell, 1 rib, 2 rail,
// 3 sleeper. Fixed to the tunnel like the lamps, and never over the platform, which is its own room.
export function tunnelParts(plan, z, reach = 48) {
  const out = [], { w, h = 4.4 } = plan, clear = (at) => at <= -4 || at >= plan.d + 4;
  for (let k = Math.ceil((z - reach) / 8); k * 8 <= z + reach; k++) {
    const at = k * 8;
    if (!clear(at)) continue;
    out.push([w / 2, -0.06, at, w, 0.06, 8, 0], [w / 2, h, at, w, 0.06, 8, 0], [-0.05, 0, at, 0.1, h, 8, 0], [w + 0.05, 0, at, 0.1, h, 8, 0]);
    out.push([0.15, 0, at, 0.3, h, 0.5, 1], [w - 0.15, 0, at, 0.3, h, 0.5, 1], [w / 2, h - 0.3, at, w, 0.3, 0.5, 1]);
    out.push([TRACK_X - 0.72, 0.08, at, 0.1, 0.1, 8, 2], [TRACK_X + 0.72, 0.08, at, 0.1, 0.1, 8, 2]);
    for (const dz of [-3, -1, 1, 3]) out.push([TRACK_X, 0, at + dz, 2.4, 0.08, 0.3, 3]);
  }
  return out;
}
