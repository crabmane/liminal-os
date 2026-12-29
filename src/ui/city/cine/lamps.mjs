// Which lamps light a frame of the Cinematic look, and which part of the picture each one reaches.
// The picture is cut into tiles; for each tile the shader is told of the lamps whose light can fall
// in it. Numbers only: matrices and lamps in, two tables out (pipeline.mjs hands them to the card).
// A lamp is [x, y, z, reach, r, g, b, width, dx, dy, dz, cone, always].
import { outOfView } from '../cull.mjs';
export const TILES = Object.freeze([24, 14]), PER_TILE = 32, MAX_LAMPS = 1024;
const STRONG = 6; // a lamp of the street or a ceiling, as against a screen or a strip: these get their places first
export function lampTable() {
  const data = new Float32Array(MAX_LAMPS * 12), tiles = new Uint16Array(TILES[0] * PER_TILE * TILES[1]), planes = [TILES[0], TILES[1]].map((n) => new Float32Array((n + 1) * 4));
  let near = [];
  // How far the lamp is from each edge between columns (axis 0) or rows (axis 1), and so the first
  // and the last it can reach. An edge is a plane through the eye, or across the view when it is flat.
  const span = (axis, l) => {
    const p = planes[axis], n = TILES[axis]; let first = n, last = -1;
    const off = (k) => p[k * 4] * l[0] + p[k * 4 + 1] * l[1] + p[k * 4 + 2] * l[2] + p[k * 4 + 3];
    for (let k = 0; k < n; k++) if (off(k) > -l[3] && off(k + 1) < l[3]) { if (k < first) first = k; last = k; }
    return [first, last];
  };
  return {
    data, tiles, get count() { return near.length; },
    // eye: the camera. from: where nearness is counted from: the eye, or for a camera that looks from
    // far off and flat (half set) the spot it looks at, or only the lamps low in the picture would count.
    sort(city, moving, { viewProj: V, eye, focus, half = 0, night = 1 }) {
      near = []; const flat = half > 0;
      const add = (l) => {
        const gain = l[12] === 1 ? 1 : night; if (gain < 0.02) return;
        const d = flat ? Math.hypot(l[0] - focus[0], l[2] - focus[1]) : Math.hypot(l[0] - eye[0], l[1] - eye[1], l[2] - eye[2]); if (!flat && d > 210 + l[3]) return;
        if (outOfView(V, [l[0] - l[3], l[2] - l[3], l[0] + l[3], l[2] + l[3], l[1] + l[3], l[1] - l[3]])) return; near.push([d - l[3], l, gain]);
      };
      for (const l of city) add(l); for (const l of moving ?? []) add(l);
      near.sort((a, b) => a[0] - b[0]);
      // More than can be kept: those by the cut fade out, so that no line shows where light ends.
      if (near.length > MAX_LAMPS) { const cut = near[MAX_LAMPS][0], soft = Math.max(1, cut * 0.2); near.length = MAX_LAMPS; for (const e of near) e[2] *= Math.min(1, Math.max(0, (cut - e[0]) / soft)); }
      for (const [axis, n] of [[0, TILES[0]], [1, TILES[1]]]) for (let k = 0; k <= n; k++) {
        const at = 2 * k / n - 1, p = [0, 1, 2, 3].map((i) => V[i * 4 + axis] - at * V[i * 4 + 3]), long = Math.hypot(p[0], p[1], p[2]) || 1; for (let i = 0; i < 4; i++) planes[axis][k * 4 + i] = p[i] / long;
      }
      tiles.fill(0);
      near.forEach(([, l, gain], i) => { data.set([l[0], l[1], l[2], l[3], l[4] * gain, l[5] * gain, l[6] * gain, l[7], l[8], l[9], l[10], l[11]], i * 12); });
      for (const strong of [true, false]) near.forEach(([, l], i) => {
        if ((l[4] + l[5] + l[6] > STRONG) !== strong) return;
        const [x0, x1] = span(0, l), [y0, y1] = span(1, l);
        for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) { const o = (ty * TILES[0] + tx) * PER_TILE, n = tiles[o]; if (n < PER_TILE - 1) { tiles[o + 1 + n] = i; tiles[o] = n + 1; } }
      });
      return near.length;
    },
  };
}
