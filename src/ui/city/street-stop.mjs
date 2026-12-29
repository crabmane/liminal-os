// Use the same street-stop rules for the interaction prompt and landing at a lift.
import { stationNear, busStop, busLineName, monorailNear } from '../../core/city/index.mjs';
import { chunkOf } from './world.mjs';
import { RADIUS, settle } from './walk.mjs';

export function streetSpotAt(world, seed, edits, x, z) {
  const cx = chunkOf(x), cz = chunkOf(z), block = world.block(cx, cz);
  if (block.entrance) {
    const d = Math.hypot(block.entrance.x - x, block.entrance.z + 5 - z);
    if (d <= 4) { const st = stationNear(seed, edits, x, z); return { kind: 'stairs', id: st.id, station: st, distance: d, label: `Stairs down to ${st.name} station` }; }
  }
  const stop = block.props.some(p => p.part === 'bus_stop' && !p.owner && Math.hypot(p.x - x, p.z - z) <= 3.5) ? busStop(seed, edits, cx, cz) : null;
  if (stop && !stop.closed) return { kind: 'bus', id: stop.id, stop, distance: Math.hypot(stop.x - x, stop.z - z), label: `Take ${busLineName(stop.line)} from this stop` };
  const mono = monorailNear(seed, edits, x, z);
  if (mono) return { kind: 'monorail', id: mono.id, stop: mono, distance: Math.hypot(mono.door.x - x, mono.door.z - z), label: `Take the monorail from ${mono.name}` };
  return null;
}

// The old 1.5 m landing may put the walker nearer a shop door than the lift.
// Prefer the familiar position if it works, then try a bounded set of other
// clear positions in front of or alongside the lift. Do not change the usual
// nearest-interaction rules or place the walker through an owner's furniture.
export function monorailLanding(world, ground, seed, edits, stop) {
  const offsets = [[0, 1.5], [0, .75], [0, .65], [-1.25, .75], [1.25, .75], [-1.25, 0], [1.25, 0], [-1.25, -.5], [1.25, -.5], [-1.5, 1.5], [1.5, 1.5]];
  for (const [dx, dz] of offsets) {
    const x = stop.door.x + dx, z = stop.door.z + dz;
    if (ground.solid(x, z, RADIUS)) continue;
    const spot = streetSpotAt(world, seed, edits, x, z), near = world.door(x, z);
    if (spot?.id === stop.id && (!near || spot.distance < near.distance)) return [x, z];
  }
  // A customized block can obstruct every approach; preserve collision-aware
  // fallback instead of forcing an interaction or claiming a clear landing.
  return settle(ground, stop.door.x, stop.door.z + 1.5);
}
