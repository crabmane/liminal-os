// The part of the city that is loaded: blocks are generated around the camera as it moves and
// dropped behind it. Also answers the walker's questions: what is solid here, which door is near.
import { CHUNK, blockOf, opensOf, hits } from '../../core/city/index.mjs';
import { buildBlock, join } from './scene.mjs';
import { STRIDE } from './gl.mjs';
import { fineBlock } from './cine/build.mjs';

const KEEP = 160; // blocks kept in memory before the farthest are dropped
const key = (cx, cz) => cx + ',' + cz;
export const chunkOf = (v) => Math.floor(v / CHUNK);

// The box a block's solids stand in, as [x0, z0, x1, z1, top, low]: measured from the solids
// themselves, so nothing a block draws is ever outside its own box. An instance stands on the
// centre of its base (x, y, z), is sx by sy by sz, and is turned by rot about the upright axis.
// pad is room for what a finer shape lets stick out of its own box: leaves, a bus's mirrors.
export function boundsOf(meshes, fallback, pad = 0.25) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, top = -Infinity, low = Infinity;
  for (const m of meshes) for (let i = 0; i < m.length; i += STRIDE) {
    const c = Math.abs(Math.cos(m[i + 9])), s = Math.abs(Math.sin(m[i + 9]));
    const ex = (c * m[i + 3] + s * m[i + 5]) / 2, ez = (s * m[i + 3] + c * m[i + 5]) / 2;
    if (m[i] - ex < x0) x0 = m[i] - ex; if (m[i] + ex > x1) x1 = m[i] + ex;
    if (m[i + 2] - ez < z0) z0 = m[i + 2] - ez; if (m[i + 2] + ez > z1) z1 = m[i + 2] + ez;
    if (m[i + 1] < low) low = m[i + 1]; if (m[i + 1] + m[i + 4] > top) top = m[i + 1] + m[i + 4];
  }
  if (top === -Infinity) return fallback;
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad, top + pad, low - pad]; // at least a hair, for the rounding of 32-bit positions
}
export function createWorld() {
  let seed = null, edits = null, preset = null, theme = undefined, season = undefined, lit = () => null, stamp = 0;
  const blocks = new Map(); // key -> { block, meshes, stamp }
  let shownKey = '';
  // lod: null for the block alone, 0 for its full meshes, 1 for the far-away version.
  function get(cx, cz, lod = null) {
    const k = key(cx, cz);
    let e = blocks.get(k);
    if (!e) { e = { block: blockOf(seed, cx, cz, edits), meshes: [null, null], boxes: [null, null], stamp: 0 }; blocks.set(k, e); }
    if (lod !== null && !e.meshes[lod]) e.meshes[lod] = preset?.fine ? fineBlock(e.block, { lit, lod, theme, season, turf: preset.turf ?? 1 }) : buildBlock(e.block, { preset, lit, lod, theme, season });
    return e;
  }
  function trim(cx, cz) {
    if (blocks.size <= KEEP) return;
    const far = [...blocks.entries()].map(([k, e]) => [k, Math.abs(e.block.cx - cx) + Math.abs(e.block.cz - cz)]).sort((a, b) => b[1] - a[1]);
    for (let i = 0; i < far.length && blocks.size > KEEP * 0.75; i++) blocks.delete(far[i][0]);
  }
  return {
    get ready() { return seed !== null; },
    get loaded() { return blocks.size; },
    // New saved state, preset or activity: everything is rebuilt from the seed and the edits.
    set(next) {
      if (next.seed !== undefined) seed = next.seed;
      if (next.edits !== undefined) edits = next.edits;
      if (next.preset !== undefined) preset = next.preset;
      if (next.lit !== undefined) lit = next.lit;
      if (next.theme !== undefined) theme = next.theme;
      if (next.season !== undefined) season = next.season;
      blocks.clear(); shownKey = '';
    },
    // Only the look changed (lit windows): keep the blocks, rebuild their meshes.
    relight(next) { lit = next; for (const e of blocks.values()) { e.meshes = [null, null]; e.boxes = [null, null]; } shownKey = ''; },
    // Something else was drawn in the city's place (a room): upload the blocks again next time.
    touch() { shownKey = ''; },
    block: (cx, cz) => get(cx, cz).block,
    // The instances for every block within `radius` chunks of a point. `changed` is false when the
    // camera is still over the same set, so nothing is uploaded again.
    around(x, z, radius) {
      const cx = chunkOf(x), cz = chunkOf(z), k = cx + ',' + cz + ',' + radius;
      if (k === shownKey) return { changed: false };
      shownKey = k; stamp++;
      const parts = [], spans = [], lamps = [], filled = [];
      for (let j = cz - radius; j <= cz + radius; j++) for (let i = cx - radius; i <= cx + radius; i++) {
        // The block under the camera and its eight neighbours are drawn in full, the rest simplified.
        const lod = Math.max(Math.abs(i - cx), Math.abs(j - cz)) <= 1 ? 0 : 1, e = get(i, j, lod); e.stamp = stamp;
        // Where this block's instances lie in each joined buffer, and the box they stand in: what
        // the renderer needs to leave the block out of a frame when the camera cannot see it (cull.mjs).
        const span = { box: e.boxes[lod] ?? (e.boxes[lod] = boundsOf(e.meshes[lod], [i * CHUNK, j * CHUNK, (i + 1) * CHUNK, (j + 1) * CHUNK, 1, -1], preset?.fine ? 1.8 : 0.25)), at: e.meshes[lod].map((_, n) => filled[n] ?? 0), n: e.meshes[lod].map(() => 0) };
        e.meshes[lod].forEach((m, n) => { (parts[n] ??= []).push(m); span.n[n] = m.length / STRIDE; filled[n] = (filled[n] ?? 0) + span.n[n]; });
        if (e.meshes[lod].lights) lamps.push(...e.meshes[lod].lights);
        spans.push(span);
      }
      trim(cx, cz);
      return { changed: true, meshes: parts.map(join), spans, lamps };
    },
    // The building whose walls a circle of radius r at (x, z) would cross, or null.
    solid(x, z, r = 0.45) {
      for (const b of get(chunkOf(x), chunkOf(z)).block.buildings) {
        if (x + r > b.x && x - r < b.x + b.w && z + r > b.z && z - r < b.z + b.d) return b;
      }
      for (const p of get(chunkOf(x), chunkOf(z)).block.props) if (hits(p.part, p.x, p.z, p.rot, x, z, r)) return p;
      return null;
    },
    // The nearest door within `reach` metres, with what it opens.
    door(x, z, reach = 4.5) {
      let best = null;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        for (const b of get(chunkOf(x) + i, chunkOf(z) + j).block.buildings) {
          const d = Math.hypot(b.door[0] - x, b.door[1] - z);
          if (d <= reach && (!best || d < best.distance)) best = { building: b, distance: d, opens: opensOf(b) };
        }
      }
      return best;
    },
    // Buildings worth a label near a point: the named ones and the ones the owner changed.
    signs(x, z, range) {
      const out = [], n = Math.ceil(range / CHUNK);
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        for (const b of get(chunkOf(x) + i, chunkOf(z) + j).block.buildings) {
          if (b.origin === 'generated' && !b.edited) continue;
          const d = Math.hypot(b.x + b.w / 2 - x, b.z + b.d / 2 - z);
          if (d <= range) out.push({ building: b, distance: d });
        }
      }
      return out.sort((a, b) => a.distance - b.distance);
    },
  };
}
