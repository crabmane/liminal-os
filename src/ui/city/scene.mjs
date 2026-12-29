// Turns one city block (src/core/city) into renderer instances: ground, roads, buildings and props.
// Every solid is one of four unit meshes, so a whole district is a handful of draw calls.
import { MESH, KIND, STRIDE } from './gl.mjs';
import { hexRgb } from './math.mjs';
import { CHUNK, ROAD, district, typeOf, opensOf, LOOKS, PALETTE, THEMES, part, place, SLOT_DEFAULTS, idNumber, roofOf, SEASON_LOOK } from '../../core/city/index.mjs';

export const PRESETS = Object.freeze({
  // fine: drawn by the renderer's second pipeline (cine/pipeline.mjs). lines is the most rows of pixels it draws.
  cine: Object.freeze({ id: 'cine', label: 'Cinematic', fine: true, height: 0, lines: 1440, dpr: 2, snap: false, dither: false, smooth: true, radius: 5, fog: 0.5, labels: 14, drops: 900 }),
  ps1: Object.freeze({ id: 'ps1', label: 'Retro PS1', height: 240, snap: true, dither: true, smooth: false, radius: 2, fog: 1.7, labels: 6 }),
  ps2: Object.freeze({ id: 'ps2', label: 'Enhanced PS2', height: 448, snap: false, dither: false, smooth: false, radius: 3, fog: 1.0, labels: 10 }),
  modern: Object.freeze({ id: 'modern', label: 'Modern atmospheric', height: 0, dpr: 1.5, snap: false, dither: false, smooth: true, radius: 4, fog: 0.8, labels: 14 }),
  lite: Object.freeze({ id: 'lite', label: 'Ultra-lightweight', height: 180, snap: false, dither: false, smooth: false, windows: false, props: false, radius: 1, fog: 2.4, labels: 4 }),
});
// Left to choose for itself, the city is Cinematic where a graphics card draws it and Enhanced PS2 elsewhere.
export const AUTO = 'auto', AUTO_LABEL = 'Automatic'; // short: the list in the city's bar is as wide as its longest entry
export const DEFAULT_PRESET = 'ps2';

// The shared look table (src/core/city/looks.mjs) as renderer colours.
export const LOOK = Object.freeze(Object.fromEntries(Object.entries(LOOKS).map(([id, l]) => [id, Object.freeze({ ...l, wall: l.wall.map(hexRgb) })])));
const P = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, hexRgb(v)]));
export const SLOT_RGB = Object.freeze(Object.fromEntries(Object.entries(SLOT_DEFAULTS).map(([k, v]) => [k, hexRgb(v)])));
const cache = new Map();
const rgb = (hex) => { let c = cache.get(hex); if (!c) { c = hexRgb(hex); cache.set(hex, c); } return c; };
const ASPHALT = P.asphalt, CONCRETE = P.concrete, PAVING = P.paving, GRASS = P.grass, LAMP = P.lamp, DOOR = P.door;
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
const OUTER_GROUND = P.outerGround, OUTER_ACCENT = P.outerAccent;

function put(list, x, y, z, sx, sy, sz, c, rot = 0, kind = KIND.plain, a = 0, b = 0) {
  list.push(x, y, z, sx, sy, sz, c[0], c[1], c[2], rot, kind, a, b, 0);
}
// One part of the kit (src/core/city/kit.mjs) as instances: out is the four lists, one per mesh.
// slots gives the part's "$" colours as [r, g, b]; it has to name every slot (start from SLOT_RGB).
export function putPart(out, id, x, y, z, quarter = 0, slots = SLOT_RGB, palette = P) {
  for (const [mesh, px, py, pz, sx, sy, sz, c, kind, turn] of place(id, x, y, z, quarter, slots, palette)) {
    out[MESH[mesh]].push(px, py, pz, sx, sy, sz, c[0], c[1], c[2], -turn * Math.PI / 2, KIND[kind] ?? KIND.plain, 0, 0, 0);
  }
}

// lit(building) returns the share of lit windows from real activity, or null for "scenery".
// lod 0 is a block drawn in full; lod 1 is a block far from the camera: its buildings, roofs,
// signs and streetlights, without street furniture, door frames or roof clutter.
// theme is one of THEMES: it tints the walls and colours the lamps, nothing else.
const themed = new Map();
// The palette under a theme and in a season: the theme colours the lamps, the season the leaves and the lawns.
function paletteOf(theme, season = 'summer') {
  const key = theme.name + '|' + season;
  if (!themed.has(key)) { const look = SEASON_LOOK[season] ?? SEASON_LOOK.summer, mul = (c, m) => c.map((v, i) => Math.min(1, v * m[i])); themed.set(key, { ...P, lamp: hexRgb(theme.lamp), leaf: mul(P.leaf, look.leaf), grass: mul(P.grass, look.grass) }); }
  return themed.get(key);
}
export function buildBlock(block, { preset = PRESETS[DEFAULT_PRESET], lit = () => null, lod = 0, theme = THEMES.standard, season = 'summer' } = {}) {
  const out = [[], [], [], []], box = out[MESH.box], wedge = out[MESH.wedge];
  const d = district(block.districtId), ground = d ? hexRgb(d.ground) : OUTER_GROUND, accent = d ? hexRgb(d.color) : OUTER_ACCENT;
  const x0 = block.cx * CHUNK, z0 = block.cz * CHUNK, mid = CHUNK / 2, bm = ROAD + (CHUNK - ROAD) / 2, bs = CHUNK - ROAD;
  put(box, x0 + mid, -0.3, z0 + mid, CHUNK, 0.3, CHUNK, ASPHALT);
  // A block's two streets: asphalt with a centre line, or paving when the owner closed them to traffic.
  const walk = block.street === 'walk', palette = paletteOf(theme, season), tw = theme.wall;
  put(box, x0 + ROAD / 2, 0, z0 + mid, ROAD, 0.05, CHUNK, walk ? PAVING : ASPHALT, 0, walk ? KIND.plain : KIND.road);
  put(box, x0 + mid, 0, z0 + ROAD / 2, CHUNK, 0.05, ROAD, walk ? PAVING : ASPHALT, 0, walk ? KIND.plain : KIND.road);
  put(box, x0 + bm, 0, z0 + bm, bs, 0.18, bs, CONCRETE);
  const inner = block.pattern === 'park' ? palette.grass : block.pattern === 'plaza' ? PAVING : shade(ground, 1.15);
  put(box, x0 + bm, 0.18, z0 + bm, bs - 4, 0.04, bs - 4, inner);

  const full = lod === 0 && preset.props !== false, street = { ...SLOT_RGB, $accent: accent };
  for (const b of block.buildings) {
    const look = LOOK[b.style] ?? LOOK.brutalist, base = look.wall[b.tint % 4], wall = [Math.min(1, base[0] * tw[0]), Math.min(1, base[1] * tw[1]), Math.min(1, base[2] * tw[2])], cx = b.x + b.w / 2, cz = b.z + b.d / 2, n = idNumber(b.id);
    const slots = { ...SLOT_RGB, $wall: wall, $trim: shade(wall, 0.55), $accent: accent };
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
      putPart(out, 'antenna', cx, top + 5.5, cz);
    }
    if (look.vents && full) for (let i = 0; i < 3; i++) putPart(out, 'roof_unit', b.x + b.w * (i + 1) / 4, top + 0.5, cz, 0, { ...slots, $trim: shade(wall, 1.2) });
    if (full && look.roof === 'flat' && !look.crown && !look.vents && b.floors >= 3 && b.floors <= 8 && n > 0.55 && b.w >= 8 && b.d >= 8) putPart(out, 'water_tank', b.x + b.w * 0.3, top + 0.5, b.z + b.d * 0.3);
    // A roof the walker can stand on has a lift head and, on a home or a hotel, a small garden. They
    // are the roof's own parts (spaces.mjs), drawn here so they are there from the street as well.
    if (full) for (const p of roofOf(b)?.parts ?? []) if (!p.drawn) putPart(out, p.part, p.x, top + 0.5, p.z, p.rot, slots);
    // The door, and over it a lit sign in the district's colour when the building opens something.
    const [dx, dz] = b.door, ns = b.rot === 0 || b.rot === 2, ox = b.rot === 1 ? 1 : b.rot === 3 ? -1 : 0, oz = b.rot === 0 ? -1 : b.rot === 2 ? 1 : 0;
    if (full) putPart(out, 'door_frame', dx + ox * 0.9, 0.2, dz + oz * 0.9, b.rot, slots);
    else put(box, dx + ox * 0.9, 0.2, dz + oz * 0.9, ns ? 2.2 : 0.3, 2.7, ns ? 0.3 : 2.2, DOOR);
    const opens = opensOf(b), type = typeOf(b.type);
    if (opens) put(box, dx + ox * 0.85, 3.2, dz + oz * 0.85, ns ? Math.min(b.w - 1, 6) : 0.25, 0.9, ns ? 0.25 : Math.min(b.d - 1, 6), type?.fiction ? P.fiction : accent, 0, KIND.glow);
    if (look.canopy && full) putPart(out, 'awning', dx + ox * 0.2, 4.4, dz + oz * 0.2, b.rot, slots);
    // Balconies up the street side of a home, beside the door.
    if (look.balcony && full && (ns ? b.w : b.d) >= 10) {
      for (let f = 1; f < Math.min(b.floors, 6); f++) putPart(out, 'balcony', dx + ox * 0.4 + (ns ? 3 : 0), 0.2 + f * 4, dz + oz * 0.4 + (ns ? 0 : 3), b.rot, slots);
    }
  }
  for (const p of block.props) {
    const k = part(p.part);
    if (!k || (!full && p.part !== 'streetlight')) continue;
    putPart(out, p.part, p.x, k.on === 'road' ? 0.06 : 0.2, p.z, p.rot, street, palette);
  }
  return out.map((list) => new Float32Array(list));
}
// The hour's light under a city theme: its air tints the fog and the sky, its glow the ambient light.
export function themedEnv(env, theme) {
  if (!theme || theme === THEMES.standard) return env;
  const mul = (c, m) => c.map((v, i) => Math.min(1, v * m[i]));
  return { ...env, fog: mul(env.fog, theme.air), zenith: mul(env.zenith, theme.air), ambient: env.ambient.map((v) => Math.min(1, v * theme.glow)) };
}
// The light inside a building: even, cool, fluorescent, the same at every hour.
export const INDOOR = Object.freeze({ sun: [0.19, 0.95, 0.24], sunColor: [0.42, 0.42, 0.4], ambient: [0.56, 0.57, 0.56], fog: [0.03, 0.03, 0.04], zenith: [0.03, 0.03, 0.04], fogDensity: 0.006, night: 0.55, wet: 0 });
// A generated room (src/core/city/interior.mjs) as instances: floor, walls, ceiling, a grid of
// lit ceiling panels and the room's parts. The camera is always inside it.
export function buildRoom(room) {
  const out = [[], [], [], []], box = out[MESH.box], t = 0.3, floor = rgb(room.floor), wall = rgb(room.wall);
  put(box, room.w / 2, -0.3, room.d / 2, room.w + 2 * t, 0.3, room.d + 2 * t, floor);
  put(box, room.w / 2, room.h, room.d / 2, room.w + 2 * t, 0.3, room.d + 2 * t, rgb(room.ceiling));
  put(box, room.w / 2, 0, -t / 2, room.w + 2 * t, room.h, t, wall);
  put(box, room.w / 2, 0, room.d + t / 2, room.w + 2 * t, room.h, t, wall);
  put(box, -t / 2, 0, room.d / 2, t, room.h, room.d, shade(wall, 0.9));
  put(box, room.w + t / 2, 0, room.d / 2, t, room.h, room.d, shade(wall, 0.9));
  put(box, room.w / 2, 0, 0.02, room.w, 0.12, 0.04, shade(wall, 0.5)); // a skirting line along the far wall
  // Lit panels in the ceiling, every four metres unless the room asks for fewer (the depths are dim).
  const step = room.lampStep ?? 4;
  for (let x = 2.5; x < room.w - 1; x += step) for (let z = 2.5; z < room.d - 1; z += step) put(box, x, room.h - 0.06, z, 1.6, 0.06, 0.5, LAMP, 0, KIND.glow);
  const slots = { ...SLOT_RGB, $accent: rgb(room.slots.$accent), $wall: rgb(room.slots.$wall) };
  for (const p of room.parts) putPart(out, p.part, p.x, p.y, p.z, p.rot, slots);
  return out.map((list) => new Float32Array(list));
}
// Rain or snow as instances: thin streaks or small flakes, one box each. drops is precipitation()'s list.
const RAIN = [0.62, 0.68, 0.78], SNOW = [0.93, 0.95, 0.98];
export function putDrops(list, drops, snow, thin = 1) {
  for (const [x, y, z, len] of drops) put(list, x, y, z, (snow ? 0.07 : 0.025) * thin, snow ? len * thin : len, (snow ? 0.07 : 0.025) * thin, snow ? SNOW : RAIN);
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
