// Turns one city block (src/core/city) into renderer instances: ground, roads, buildings and props.
// Every solid is one of four unit meshes, so a whole district is a handful of draw calls.
import { MESH, KIND, STRIDE } from './gl.mjs';
import { hexRgb } from './math.mjs';
import { CHUNK, ROAD, district, typeOf, opensOf, LOOKS, PALETTE } from '../../core/city/index.mjs';

export const PRESETS = Object.freeze({
  ps1: Object.freeze({ id: 'ps1', label: 'Retro PS1', height: 240, snap: true, dither: true, smooth: false, radius: 2, fog: 1.7, labels: 6 }),
  ps2: Object.freeze({ id: 'ps2', label: 'Enhanced PS2', height: 448, snap: false, dither: false, smooth: false, radius: 3, fog: 1.0, labels: 10 }),
  modern: Object.freeze({ id: 'modern', label: 'Modern atmospheric', height: 0, dpr: 1.5, snap: false, dither: false, smooth: true, radius: 4, fog: 0.8, labels: 14 }),
  lite: Object.freeze({ id: 'lite', label: 'Ultra-lightweight', height: 180, snap: false, dither: false, smooth: false, windows: false, props: false, radius: 1, fog: 2.4, labels: 4 }),
});
export const DEFAULT_PRESET = 'ps2';

// The shared look table (src/core/city/looks.mjs) as renderer colours.
export const LOOK = Object.freeze(Object.fromEntries(Object.entries(LOOKS).map(([id, l]) => [id, Object.freeze({ ...l, wall: l.wall.map(hexRgb) })])));
const P = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, hexRgb(v)]));
const ASPHALT = P.asphalt, CONCRETE = P.concrete, PAVING = P.paving, GRASS = P.grass, TRUNK = P.trunk, LEAF = P.leaf, POLE = P.pole, LAMP = P.lamp, WATER = P.water, DOOR = P.door;
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
const OUTER_GROUND = P.outerGround, OUTER_ACCENT = P.outerAccent;

function put(list, x, y, z, sx, sy, sz, c, rot = 0, kind = KIND.plain, a = 0, b = 0) {
  list.push(x, y, z, sx, sy, sz, c[0], c[1], c[2], rot, kind, a, b, 0);
}
// A number below 1 that is stable for one building id: it picks which windows are lit.
function idNumber(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973; return h / 9973; }

// lit(building) returns the share of lit windows from real activity, or null for "scenery".
export function buildBlock(block, { preset = PRESETS[DEFAULT_PRESET], lit = () => null } = {}) {
  const out = [[], [], [], []], box = out[MESH.box], wedge = out[MESH.wedge], cyl = out[MESH.cyl], cone = out[MESH.cone];
  const d = district(block.districtId), ground = d ? hexRgb(d.ground) : OUTER_GROUND, accent = d ? hexRgb(d.color) : OUTER_ACCENT;
  const x0 = block.cx * CHUNK, z0 = block.cz * CHUNK, mid = CHUNK / 2, bm = ROAD + (CHUNK - ROAD) / 2, bs = CHUNK - ROAD;
  put(box, x0 + mid, -0.3, z0 + mid, CHUNK, 0.3, CHUNK, ASPHALT);
  put(box, x0 + ROAD / 2, 0, z0 + mid, ROAD, 0.05, CHUNK, ASPHALT, 0, KIND.road);
  put(box, x0 + mid, 0, z0 + ROAD / 2, CHUNK, 0.05, ROAD, ASPHALT, 0, KIND.road);
  put(box, x0 + bm, 0, z0 + bm, bs, 0.18, bs, CONCRETE);
  const inner = block.pattern === 'park' ? GRASS : block.pattern === 'plaza' ? PAVING : shade(ground, 1.15);
  put(box, x0 + bm, 0.18, z0 + bm, bs - 4, 0.04, bs - 4, inner);

  for (const b of block.buildings) {
    const look = LOOK[b.style] ?? LOOK.brutalist, wall = look.wall[b.tint % 4], cx = b.x + b.w / 2, cz = b.z + b.d / 2, n = idNumber(b.id);
    const real = lit(b), share = real ?? look.lit;
    put(box, cx, 0.2, cz, b.w, b.h, b.d, wall, 0, look.windows && preset.windows !== false ? KIND.building : KIND.plain, share, n);
    const top = 0.2 + b.h;
    if (look.roof === 'gable') {
      const along = b.w >= b.d;
      put(wedge, cx, top, cz, along ? b.w : b.d, Math.min(4, Math.min(b.w, b.d) / 3), along ? b.d : b.w, shade(wall, 0.62), along ? 0 : Math.PI / 2);
    } else if (look.roof === 'saw') {
      for (let i = 0; i < 3; i++) put(wedge, cx, top, b.z + b.d * (i + 0.5) / 3, b.w, 2.2, b.d / 3, shade(wall, 0.66));
    } else put(box, cx, top, cz, b.w + 0.5, 0.5, b.d + 0.5, shade(wall, 0.7));
    if (look.crown && b.floors >= 6) {
      put(box, cx, top + 0.5, cz, b.w * 0.5, 5, b.d * 0.5, shade(wall, 0.85), 0, look.windows ? KIND.building : KIND.plain, share, n + 0.31);
      put(cyl, cx, top + 5.5, cz, 0.4, 9, 0.4, POLE);
      put(box, cx, top + 14.2, cz, 0.6, 0.6, 0.6, [1, 0.25, 0.2], 0, KIND.glow);
    }
    if (look.vents && preset.props !== false) for (let i = 0; i < 3; i++) put(box, b.x + b.w * (i + 1) / 4, top + 0.5, cz, 2.2, 1.4, 2.2, shade(wall, 1.2));
    // The door, and over it a lit sign in the district's colour when the building opens something.
    const [dx, dz] = b.door, ns = b.rot === 0 || b.rot === 2, ox = b.rot === 1 ? 1 : b.rot === 3 ? -1 : 0, oz = b.rot === 0 ? -1 : b.rot === 2 ? 1 : 0;
    put(box, dx + ox * 0.9, 0.2, dz + oz * 0.9, ns ? 2.2 : 0.3, 2.7, ns ? 0.3 : 2.2, DOOR);
    const opens = opensOf(b), type = typeOf(b.type);
    if (opens) put(box, dx + ox * 0.85, 3.2, dz + oz * 0.85, ns ? Math.min(b.w - 1, 6) : 0.25, 0.9, ns ? 0.25 : Math.min(b.d - 1, 6), type?.fiction ? P.fiction : accent, 0, KIND.glow);
    if (look.canopy && preset.props !== false) put(box, dx + ox * 0.2, 4.4, dz + oz * 0.2, ns ? Math.min(b.w, 10) : 3, 0.25, ns ? 3 : Math.min(b.d, 10), shade(wall, 0.55));
  }
  for (const p of block.props) {
    if (p.kind === 'lamp') {
      put(cyl, p.x, 0.18, p.z, 0.22, 5.2, 0.22, POLE);
      put(box, p.x, 5.3, p.z, 0.7, 0.28, 0.7, LAMP, 0, KIND.glow);
    } else if (preset.props === false) continue;
    else if (p.kind === 'tree') {
      put(cyl, p.x, 0.2, p.z, 0.4, 1.6 * p.s, 0.4, TRUNK);
      put(cone, p.x, 0.2 + 1.3 * p.s, p.z, 2.6 * p.s, 3.4 * p.s, 2.6 * p.s, LEAF);
    } else if (p.kind === 'bench') put(box, p.x, 0.22, p.z, 2.4, 0.5, 0.7, TRUNK);
    else if (p.kind === 'fountain') {
      put(cyl, p.x, 0.22, p.z, 9, 0.7, 9, CONCRETE);
      put(cyl, p.x, 0.3, p.z, 8, 0.7, 8, WATER, 0, KIND.water);
      put(cyl, p.x, 0.3, p.z, 1.2, 2.6, 1.2, CONCRETE);
    }
  }
  return out.map((list) => new Float32Array(list));
}
export function join(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Float32Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return { data: out, count: total / STRIDE };
}

// Light and sky for an hour of the day (0 to 24). Subdued on purpose: overcast days, deep nights.
export function envAt(hours) {
  const sunUp = Math.sin((hours - 6) / 12 * Math.PI), day = Math.min(1, Math.max(0, sunUp * 2.2 + 0.25)), night = 1 - day;
  const dusk = Math.max(0, 1 - Math.abs(sunUp) * 3.5) * (hours > 4 && hours < 21 ? 1 : 0);
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  let fog = mixc([0.045, 0.055, 0.09], [0.6, 0.66, 0.72], day), zenith = mixc([0.012, 0.018, 0.045], [0.34, 0.45, 0.6], day);
  fog = mixc(fog, [0.78, 0.5, 0.42], dusk * 0.55); zenith = mixc(zenith, [0.3, 0.26, 0.45], dusk * 0.5);
  const az = (hours / 24) * Math.PI * 2, el = Math.max(0.12, Math.abs(sunUp));
  const sun = [Math.cos(az) * 0.6, el, Math.sin(az) * 0.6], l = Math.hypot(...sun);
  return {
    sun: sun.map((v) => v / l), sunColor: mixc([0.1, 0.12, 0.2], mixc([0.85, 0.82, 0.76], [1, 0.62, 0.42], dusk * 0.7), day),
    ambient: mixc([0.16, 0.17, 0.24], [0.5, 0.52, 0.56], day), fog, zenith, fogDensity: 0.0045 + night * 0.002, night, wet: 0,
  };
}
