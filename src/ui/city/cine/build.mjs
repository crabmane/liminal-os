// Turns a city block, a room and what moves into the Cinematic look's instances. The city is the same
// one: every building, prop, door and sign stands where src/core/city puts it, at the same size, and
// the share of lit windows is the one it was given. What is added here is the surface of things:
// ledges, parapets, fins, frames, leaves, kerbs. None of it stops a walker or means anything.
import { KIND, STRIDE } from '../gl.mjs';
import { hexRgb } from '../math.mjs';
import { CHUNK, ROAD, district, typeOf, opensOf, LOOKS, PALETTE, THEMES, part, SLOT_DEFAULTS, idNumber, roofOf, SEASON_LOOK } from '../../../core/city/index.mjs';
import { FINE, SHAPES } from './meshes.mjs';
import { MAT, FRONTS, FRONT_IDS, windowsOf } from './materials.mjs';

const P = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, hexRgb(v)])), SLOTS = Object.fromEntries(Object.entries(SLOT_DEFAULTS).map(([k, v]) => [k, hexRgb(v)]));
const shade = (c, f) => [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)], blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const LIMB = 5; // a kind of solid that turns at its top and its middle (glsl.mjs)
const calm = (c, k) => { const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; return c.map((v) => v + (l - v) * k); };
export const lists = () => SHAPES.map(() => []);
const put = (out, mesh, x, y, z, sx, sy, sz, c, mat, rot = 0, kind = KIND.plain, a = 0, b = 0) => out[mesh].push(x, y, z, sx, sy, sz, c[0], c[1], c[2], rot, kind, a, b, mat);
const finish = (out, lights) => { const made = out.map((l) => new Float32Array(l)); made.lights = lights; return made; };
// A lamp as light: place, reach, colour times strength, how wide it is, the way it points and how
// narrowly (0 all round, 1 the half below it, more a narrower cone).
const lamp = (list, x, y, z, reach, c, power, width = 0.1, dir = [0, -1, 0], cone = 0, always = false) => list.push([x, y, z, reach, (c[0] ** 2.2) * power, (c[1] ** 2.2) * power, (c[2] ** 2.2) * power, width, ...dir, cone, always ? 1 : 0]);

// ---- parts of the kit --------------------------------------------------------------------------------------
const NAMED = { trunk: 'wood', concrete: 'concrete', pole: 'iron', door: 'iron', glass: 'glass', marking: 'marking', paper: 'leather', kiosk: 'panel', asphalt: 'asphalt', paving: 'paving', leaf: 'lawn', $wall: 'paint', $trim: 'plain', $accent: 'plain', $screen: 'screen', $top: 'cloth', $bottom: 'cloth', $skin: 'skin', $hair: 'hair' };
const CLOTH = { $accent: 'cloth', paper: 'cloth' }, OWN_MATERIALS = { sofa: CLOTH, office_chair: CLOTH, bed: CLOTH, whiteboard: { paper: 'plain' }, server_rack: { door: 'iron' }, awning: { $trim: 'cloth' }, roof_unit: { $trim: 'panel' }, bollard: { concrete: 'iron' }, counter: { concrete: 'tile' }, reception_desk: { concrete: 'tile' }, lab_bench: { concrete: 'plain' }, platform: { concrete: 'tile' }, arcade_cabinet: { $wall: 'plain' }, balcony: { concrete: 'concrete' } };
const TREES = { tree_small: ['treeB', 1.12], tree_medium: ['treeA', 1], tree_large: ['treeA', 1] }, RIDES = { car: 'car', van: 'van', bus: 'bus', train_carriage: 'carriage', monorail_car: 'monorail' };
const BARE = new Set(['subway_entrance', 'road_piece', 'walk_piece']);
const turn = (ox, oz, q) => (q === 0 ? [ox, oz] : q === 1 ? [-oz, ox] : q === 2 ? [-ox, -oz] : [oz, -ox]);
// One part, turned by quarters and set at (x, y, z). lights takes the lamps it has.
export function finePart(out, lights, id, x, y, z, quarter = 0, slots = SLOTS, palette = P, detail = 1) {
  const p = part(id), q = ((quarter % 4) + 4) % 4, rot = -q * Math.PI / 2, [w, h, d] = p.size, n = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  const at = (ox, oz) => { const [a, b] = turn(ox, oz, q); return [x + a, z + b]; };
  const add = (mesh, ox, oy, oz, sx, sy, sz, c, mat, kind) => { const [a, b] = at(ox, oz); put(out, mesh, a, y + oy, b, sx, sy, sz, c, MAT[mat], rot, kind); };
  if (TREES[id]) {
    const [mesh, k] = TREES[id], s = 0.92 + n * 0.2, leaf = blend(palette.leaf, [0.33, 0.36, 0.16], 0.35 + 0.3 * ((n * 7.3) % 1)).map((v) => v * (0.92 + 0.2 * n));
    put(out, FINE[detail ? mesh : 'treeFar'], x, y, z, w * k * s, h * s, d * k * s, leaf, MAT.leaves, n * 6.28);
    if (detail && y < 1) { put(out, FINE.block, x, y, z, 1.7, 0.035, 1.7, [0.16, 0.16, 0.17], MAT.iron); put(out, FINE.cyl, x, y + 0.02, z, 1.0, 0.03, 1.0, [0.20, 0.16, 0.13], MAT.soil); }
    return;
  }
  if (RIDES[id]) { put(out, FINE[RIDES[id]], x, y, z, w, h, d, slots.$wall ?? SLOTS.$wall, MAT.paint, rot); return; }
  if (id === 'streetlight') { put(out, FINE.streetlamp, x, y, z, w, h, d, palette.lamp, MAT.lit, n * 6.28); if (lights) lamp(lights, x, y + 5.05, z, 17, blend(palette.lamp, [1, 0.94, 0.86], 0.4), 95, 0.22, [0, -1, 0], 1.12); return; }
  if (id === 'planter' || id === 'hedge') { const c = shade(palette.leaf, 1.05), base = id === 'planter' ? 0.6 : 0; if (base) { add(FINE.block, 0, 0, 0, w, base, d, palette.concrete, 'stone'); add(FINE.block, 0, base - 0.04, 0, w + 0.08, 0.08, d + 0.08, shade(palette.concrete, 1.2), 'stone'); }
    add(FINE.box, 0, base, 0, w * 0.86, (h - base) * 0.86, d * 0.82, shade(c, 0.5), 'lawn'); const k = Math.max(1, Math.round(w / 1.3)); for (let i = 0; i < k; i++) { add(FINE.bush, (i + 0.5) * w / k - w / 2, base, 0, w / k * 1.02, h - base, d * 0.98, c, 'leaves'); if (detail && base) add(FINE.bush, (i + 0.5) * w / k - w / 2, base + 0.1, 0.02, w / k * 0.8, (h - base) * 1.15, d * 0.8, shade(c, 1.25), 'leaves'); } return; }
  if (id === 'plant_pot') { add(FINE.cyl, 0, 0, 0, 0.44, 0.46, 0.44, palette.concrete, 'render'); add(FINE.cyl, 0, 0.42, 0, 0.5, 0.06, 0.5, shade(palette.concrete, 1.15), 'render'); add(FINE.treeB, 0, 0.36, 0, 1.0, 1.35, 1.0, shade(palette.leaf, 1.3), 'leaves'); return; }
  if (id === 'fountain') {
    const stone = shade(palette.concrete, 1.45); add(FINE.cyl, 0, 0, 0, 9, 0.62, 9, stone, 'stone'); add(FINE.cyl, 0, 0.56, 0, 9.24, 0.16, 9.24, shade(stone, 1.12), 'stone'); add(FINE.cyl, 0, 0.1, 0, 8.3, 0.66, 8.3, palette.water, 'water', KIND.water);
    add(FINE.cyl, 0, 0.1, 0, 1.5, 0.95, 1.5, stone, 'stone'); add(FINE.cyl, 0, 1.0, 0, 0.7, 0.75, 0.7, stone, 'stone'); add(FINE.round, 0, 1.45, 0, 3.0, 0.7, 3.0, shade(stone, 1.08), 'stone'); add(FINE.cyl, 0, 1.72, 0, 2.75, 0.13, 2.75, palette.water, 'water', KIND.water); add(FINE.round, 0, 1.75, 0, 0.55, 0.85, 0.55, stone, 'stone');
    if (lights) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; lamp(lights, x + Math.cos(a) * 3.2, y + 0.95, z + Math.sin(a) * 3.2, 6, [0.55, 0.85, 1], 9, 0.3); } return;
  }
  if (id === 'bench') { for (let i = 0; i < 5; i++) add(FINE.block, 0, 0.41, 0.28 - i * 0.13, 2.4, 0.045, 0.11, palette.trunk, 'wood'); for (let i = 0; i < 3; i++) add(FINE.block, 0, 0.54 + i * 0.13, -0.31, 2.4, 0.10, 0.04, palette.trunk, 'wood'); for (const s of [-0.95, 0.95]) { add(FINE.block, s, 0, 0, 0.07, 0.41, 0.6, P.pole, 'iron'); add(FINE.block, s, 0.4, -0.27, 0.07, 0.5, 0.06, P.pole, 'iron'); add(FINE.block, s, 0.62, 0.02, 0.07, 0.05, 0.56, P.pole, 'iron'); } return; }
  if (id === 'door_frame') {
    const metal = [0.20, 0.205, 0.215]; for (const s of [-1, 1]) { add(FINE.block, s * 1.09, 0, 0, 0.16, 2.8, 0.36, slots.$trim, 'plain'); add(FINE.block, s * 0.52, 0.06, 0.02, 0.98, 2.24, 0.05, [0.05, 0.06, 0.07], 'glass'); for (const e of [0.03, 0.97]) add(FINE.block, s * (0.03 + e * 0.98 - (e > 0.5 ? 0.0 : 0)), 0.04, 0.03, 0.07, 2.28, 0.08, metal, 'chrome'); add(FINE.block, s * 0.52, 0.04, 0.03, 0.98, 0.16, 0.08, metal, 'chrome'); add(FINE.cyl, s * 0.13, 0.85, 0.12, 0.035, 0.62, 0.035, [0.7, 0.7, 0.72], 'chrome'); }
    add(FINE.block, 0, 2.28, 0.02, 2.06, 0.07, 0.10, metal, 'chrome'); add(FINE.block, 0, 2.35, 0.0, 2.02, 0.36, 0.05, [1, 0.86, 0.62], 'lit', KIND.glow); add(FINE.block, 0, 2.7, 0, 2.5, 0.2, 0.44, slots.$trim, 'plain'); add(FINE.block, 0, 0, 0.3, 2.4, 0.03, 0.9, [0.12, 0.12, 0.125], 'carpet');
    if (lights) { const [a, b] = at(0, 1.0); lamp(lights, a, y + 2.7, b, 8, [1, 0.84, 0.62], 16, 0.4, [0, -1, 0], 1); } return;
  }
  if (id === 'awning') { for (let i = 0; i < 6; i++) add(FINE.block, -2.5 + i, 0, 0, 0.98, 0.10, 3, i % 2 ? [0.86, 0.84, 0.78] : slots.$trim, 'cloth'); add(FINE.block, 0, -0.18, 1.46, 6, 0.26, 0.05, slots.$trim, 'cloth'); for (const s of [-2.9, 2.9]) add(FINE.cyl, s, -0.6, 0.2, 0.05, 0.6, 0.05, P.pole, 'iron'); return; }
  if (id === 'balcony') { add(FINE.block, 0, 0, 0, 2.6, 0.16, 1.2, palette.concrete, 'concrete'); for (let i = 0; i <= 12; i++) add(FINE.box, -1.26 + i * 0.21, 0.16, 0.56, 0.022, 0.92, 0.022, P.pole, 'iron'); for (const s of [-1.27, 1.27]) for (let i = 0; i < 5; i++) add(FINE.box, s, 0.16, -0.5 + i * 0.24, 0.022, 0.92, 0.022, P.pole, 'iron'); add(FINE.block, 0, 1.06, 0.56, 2.62, 0.05, 0.06, P.pole, 'iron'); for (const s of [-1.27, 1.27]) add(FINE.block, s, 1.06, 0, 0.06, 0.05, 1.2, P.pole, 'iron'); if (n > 0.45) add(FINE.bush, n > 0.7 ? -0.8 : 0.7, 0.16, 0.3, 0.6, 0.6, 0.5, palette.leaf, 'leaves'); return; }
  if (id === 'roof_unit') { add(FINE.block, 0, 0.12, 0, 2.2, 1.28, 2.2, [0.55, 0.56, 0.57], 'panel'); for (const s of [-0.9, 0.9]) add(FINE.block, s, 0, 0, 0.14, 0.12, 2.0, P.pole, 'iron'); for (let i = 0; i < 6; i++) add(FINE.box, 0, 0.3 + i * 0.16, 1.11, 1.8, 0.05, 0.03, [0.3, 0.3, 0.31], 'iron'); add(FINE.cyl, 0, 1.4, 0, 1.5, 0.14, 1.5, [0.42, 0.43, 0.44], 'iron'); add(FINE.cyl, 0, 1.53, 0, 1.3, 0.02, 1.3, [0.06, 0.06, 0.065], 'iron'); return; }
  if (id === 'bus_stop') { for (const s of [-1.9, 1.9]) add(FINE.block, s, 0, -0.62, 0.09, 2.62, 0.09, P.pole, 'iron'); add(FINE.block, 0, 0.3, -0.65, 3.7, 2.15, 0.03, [0.10, 0.13, 0.15], 'glass'); add(FINE.block, 0, 2.6, 0, 4, 0.12, 1.6, P.pole, 'iron'); add(FINE.block, 0, 2.565, 0.1, 3.2, 0.03, 0.2, [0.9, 0.95, 1], 'lit', KIND.glow); for (let i = 0; i < 3; i++) add(FINE.block, 0, 0.43, -0.44 + i * 0.16, 3, 0.05, 0.13, palette.trunk, 'wood'); for (const s of [-1.2, 1.2]) add(FINE.block, s, 0, -0.28, 0.07, 0.43, 0.4, P.pole, 'iron'); add(FINE.block, 1.7, 0.5, 0.0, 0.12, 1.9, 1.2, P.pole, 'iron'); for (const s of [-0.065, 0.065]) add(FINE.block, 1.7 + s, 0.62, 0, 0.02, 1.66, 1.06, slots.$accent, 'screen', KIND.glow); if (lights) { const [a, b] = at(0, 0.1); lamp(lights, a, y + 2.5, b, 7, [0.9, 0.95, 1], 15, 0.5, [0, -1, 0], 1); } return; }
  if (id === 'trash_bin') { add(FINE.cyl, 0, 0.04, 0, 0.56, 0.84, 0.56, [0.16, 0.19, 0.18], 'iron'); add(FINE.cyl, 0, 0.88, 0, 0.62, 0.07, 0.62, [0.22, 0.25, 0.24], 'iron'); add(FINE.cyl, 0, 0.95, 0, 0.34, 0.02, 0.34, [0.02, 0.02, 0.02], 'iron'); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; add(FINE.box, Math.cos(a) * 0.29, 0.1, Math.sin(a) * 0.29, 0.03, 0.72, 0.03, [0.10, 0.12, 0.115], 'iron'); } return; }
  if (id === 'office_chair') { add(FINE.cyl, 0, 0.09, 0, 0.06, 0.36, 0.06, [0.6, 0.6, 0.62], 'chrome'); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; const [px, pz] = at(Math.cos(a) * 0.14, Math.sin(a) * 0.14); put(out, FINE.block, px, y + 0.05, pz, 0.28, 0.04, 0.05, [0.10, 0.10, 0.11], MAT.iron, rot - a); const [wx, wz] = at(Math.cos(a) * 0.27, Math.sin(a) * 0.27); put(out, FINE.round, wx, y, wz, 0.06, 0.06, 0.06, [0.05, 0.05, 0.05], MAT.rubber); } add(FINE.block, 0, 0.44, 0.02, 0.52, 0.10, 0.50, slots.$accent, 'cloth'); add(FINE.block, 0, 0.60, -0.24, 0.48, 0.56, 0.07, slots.$accent, 'cloth'); for (const s of [-0.29, 0.29]) { add(FINE.block, s, 0.66, 0.02, 0.05, 0.035, 0.32, [0.07, 0.07, 0.08], 'leather'); add(FINE.block, s, 0.46, -0.05, 0.035, 0.2, 0.05, [0.10, 0.10, 0.11], 'iron'); } return; }
  if (id === 'terminal') { add(FINE.block, 0, 0, -0.14, 0.26, 0.02, 0.2, [0.12, 0.12, 0.13], 'iron'); add(FINE.block, 0, 0.02, -0.17, 0.05, 0.16, 0.04, [0.12, 0.12, 0.13], 'iron'); add(FINE.block, 0, 0.12, -0.12, 0.58, 0.36, 0.035, [0.05, 0.05, 0.055], 'leather'); add(FINE.box, 0, 0.14, -0.101, 0.55, 0.32, 0.004, slots.$screen ?? SLOTS.$screen, 'screen', KIND.glow); add(FINE.block, 0, 0, 0.16, 0.44, 0.022, 0.14, [0.16, 0.16, 0.17], 'leather'); add(FINE.round, 0.31, 0, 0.17, 0.065, 0.035, 0.10, [0.14, 0.14, 0.15], 'leather'); if (lights) { const [a, b] = at(0, 0.35); lamp(lights, a, y + 0.35, b, 2.2, slots.$screen ?? SLOTS.$screen, 0.55, 0.3, [0, 0, 0], 0, true); } return; }
  if (id === 'agent') { fineFigure(out, x, y, z, rot + Math.PI, { skin: slots.$skin, top: slots.$top, bottom: slots.$bottom, hair: slots.$hair }); return; }
  const own = OWN_MATERIALS[id];
  for (const s of p.solids) {
    const [mesh, ox, oy, oz, sx, sy, sz, name, kind] = s, c = name[0] === '$' ? slots[name] ?? SLOTS[name] : palette[name] ?? P[name];
    const shape = mesh === 'box' ? (Math.max(sx, sy, sz) < 0.05 || name === 'marking' ? FINE.box : FINE.block) : FINE[mesh], mat = kind === 'glow' ? (name === '$screen' ? 'screen' : 'lit') : kind === 'water' ? 'water' : own?.[name] ?? NAMED[name] ?? 'plain';
    add(shape, ox, oy, oz, sx, sy, sz, c, mat, kind ? KIND[kind] : KIND.plain);
    if (kind === 'glow' && lights && name !== 'beacon' && sx * sy > 0.032) { const [a, b] = at(ox, oz + 0.35); lamp(lights, a, y + oy + sy / 2, b, 2.5 + Math.min(4, Math.sqrt(sx * sy) * 3), c, 1.6 + 4 * sx * sy, Math.sqrt(sx * sy) * 0.5, [0, 0, 0], 0, true); }
  }
}

// The headlights of a car, a van or a bus as light on the road before it. rot is its quarter turn.
export function carLamps(list, v) { const [fx, fz] = turn(0, 1, ((v.rot % 4) + 4) % 4), reach = part(v.part)?.size[2] / 2 || 2; lamp(list, v.x + fx * (reach + 0.4), 0.85, v.z + fz * (reach + 0.4), 20, [1, 0.93, 0.80], 75, 0.3, [fx * 0.985, -0.17, fz * 0.985], 1.45); lamp(list, v.x - fx * (reach + 0.3), 0.7, v.z - fz * (reach + 0.3), 4.5, [1, 0.10, 0.06], 3.2, 0.3); }

// ---- a block -------------------------------------------------------------------------------------------------
const themed = new Map();
function paletteOf(theme, season) {
  const key = theme.name + '|' + season;
  if (!themed.has(key)) { const look = SEASON_LOOK[season] ?? SEASON_LOOK.summer, mul = (c, m) => c.map((v, i) => Math.min(1, v * m[i])); themed.set(key, { ...P, lamp: hexRgb(theme.lamp), leaf: mul(P.leaf, look.leaf), grass: mul(P.grass, look.grass) }); }
  return themed.get(key);
}
// The four sides of a building: the middle of each at the wall, its width, and the way it faces.
const sidesOf = (b) => [[b.x + b.w / 2, b.z + b.d, b.w, 0, 1], [b.x + b.w / 2, b.z, b.w, 0, -1], [b.x, b.z + b.d / 2, b.d, -1, 0], [b.x + b.w, b.z + b.d / 2, b.d, 1, 0]];
function parapet(out, b, top, wall, mat, h, over) { const c = shade(wall, 1.08), t = 0.28; for (const [x, z, w, nx, nz] of sidesOf(b)) { const px = x + nx * (over - t / 2), pz = z + nz * (over - t / 2), sx = nx ? t : w + 2 * over, sz = nx ? w + 2 * over - 2 * t : t; put(out, FINE.block, px, top, pz, sx, h, sz, c, mat); put(out, FINE.block, px, top + h, pz, nx ? t + 0.10 : sx + 0.10, 0.09, nx ? sz + 2 * t : t + 0.10, shade(c, 1.14), MAT.stone); } }
export function fineBlock(block, { lit = () => null, lod = 0, theme = THEMES.standard, season = 'summer', turf = 1 } = {}) {
  const out = lists(), lights = [], d = district(block.districtId), ground = d ? hexRgb(d.ground) : P.outerGround, accent = d ? hexRgb(d.color) : P.outerAccent, full = lod === 0, palette = paletteOf(theme, season), tw = theme.wall;
  const x0 = block.cx * CHUNK, z0 = block.cz * CHUNK, mid = CHUNK / 2, bm = ROAD + (CHUNK - ROAD) / 2, bs = CHUNK - ROAD, walk = block.street === 'walk', stone = [0.56, 0.55, 0.53];
  put(out, FINE.box, x0 + mid, -0.3, z0 + mid, CHUNK, 0.3, CHUNK, P.asphalt, MAT.asphalt);
  put(out, FINE.box, x0 + ROAD / 2, 0, z0 + mid, ROAD, 0.05, CHUNK, walk ? stone : [0.235, 0.24, 0.25], walk ? MAT.paving : MAT.asphalt, 0, walk ? KIND.plain : KIND.road);
  put(out, FINE.box, x0 + mid + ROAD / 2, 0, z0 + ROAD / 2, CHUNK - ROAD, 0.05, ROAD, walk ? stone : [0.235, 0.24, 0.25], walk ? MAT.paving : MAT.asphalt, 0, walk ? KIND.plain : KIND.road);
  put(out, FINE.block, x0 + bm, 0, z0 + bm, bs, 0.18, bs, [0.52, 0.515, 0.50], MAT.sidewalk);
  const park = block.pattern === 'park', plaza = block.pattern === 'plaza', green = !park && !plaza && ['suburb', 'campus'].includes(block.zone);
  put(out, FINE.box, x0 + bm, 0.18, z0 + bm, bs - 4, 0.04, bs - 4, park || green ? palette.grass : plaza ? [0.60, 0.585, 0.555] : blend(shade(ground, 1.5), [0.46, 0.455, 0.445], 0.72), park || green ? MAT.lawn : plaza ? MAT.paving : MAT.sidewalk);
  // No grass where the walker goes down to the trains, or on a piece of road or path laid in the park.
  const bare = park && full ? block.props.filter((p) => BARE.has(p.part)).map((p) => { const [w, , d] = part(p.part).size, across = p.rot % 2 !== 0; return [p.x, p.z, (across ? d : w) / 2, (across ? w : d) / 2]; }) : [];
  if (park && full && turf > 0 && season !== 'winter') { const step = 1.05 / Math.sqrt(turf), n = Math.floor((bs - 5) / step); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const h = Math.abs(Math.sin((i * 127.1 + j * 311.7 + block.cx * 17.3 + block.cz * 9.7)) * 43758.5453) % 1, g = (h * 13.7) % 1, tx = x0 + ROAD + 2.5 + (i + 0.5 + (h - 0.5) * 0.7) * step, tz = z0 + ROAD + 2.5 + (j + 0.5 + (g - 0.5) * 0.7) * step; if (bare.some(([px, pz, w, d]) => Math.abs(tx - px) < w + step * 0.95 && Math.abs(tz - pz) < d + step * 0.95)) continue; put(out, FINE.turf, tx, 0.21, tz, step * 1.35, 0.10 + 0.09 * g, step * 1.35, shade(palette.grass, 1.05 + 0.35 * h), MAT.leaves, h * 6.28); } }

  const street = { ...SLOTS, $accent: accent };
  for (const b of block.buildings) {
    const look = LOOKS[b.style] ?? LOOKS.brutalist, style = LOOKS[b.style] ? b.style : 'brutalist', front = FRONTS[style], base = hexRgb(look.wall[b.tint % 4]), pale = style === 'brutalist' || style === 'hall' || style === 'tower' ? 1.12 : 1;
    const wall = blend(calm(base, 0.28), [0.40, 0.42, 0.44], style === 'glass' ? 0.55 : 0).map((v, i) => Math.min(1, v * tw[i] * pale)), n = idNumber(b.id), cx = b.x + b.w / 2, cz = b.z + b.d / 2, wm = MAT[front.wall], trim = shade(wall, style === 'glass' || style === 'tower' ? 0.62 : 1.22), slots = { ...SLOTS, $wall: wall, $trim: shade(wall, 0.55), $accent: accent }, share = lit(b) ?? look.lit, top = 0.2 + b.h, windows = look.windows;
    put(out, FINE.box, cx, 0.2, cz, b.w, b.h, b.d, wall, windows ? FRONT_IDS.indexOf(style) : wm, 0, windows ? KIND.building : KIND.plain, share, n);
    const gable = look.roof === 'gable', floors = Math.max(1, Math.round(b.h / 4)), sides = sidesOf(b);
    // The foot of the wall, the line over the ground floor, and the head of the wall.
    if (style !== 'kiosk') put(out, FINE.block, cx, 0.2, cz, b.w + 0.24, 0.42, b.d + 0.24, shade(stone, style === 'glass' ? 0.5 : 0.82), MAT.stone);
    if (floors > 1 && !['glass', 'brutalist', 'datacenter', 'garage', 'warehouse'].includes(style)) { put(out, FINE.block, cx, 4.06, cz, b.w + 0.44, 0.26, b.d + 0.44, trim, MAT.stone); put(out, FINE.block, cx, 4.32, cz, b.w + 0.26, 0.10, b.d + 0.26, trim, MAT.stone); }
    if (style === 'brutalist' || style === 'abandoned') for (let f = 1; f < floors; f++) put(out, FINE.block, cx, 0.2 + f * 4 - 0.22, cz, b.w + 0.56, 0.44, b.d + 0.56, shade(wall, 1.04), MAT.concrete);
    if (style === 'garage') for (let f = 1; f <= floors; f++) { put(out, FINE.block, cx, 0.2 + f * 4 - 1.2, cz, b.w + 0.3, 1.15, b.d + 0.3, shade(wall, 1.05), MAT.concrete); }
    if (style === 'garage' && full) for (const [x, z, w, nx, nz] of sides) for (let f = 0; f < floors; f++) put(out, FINE.box, x + nx * 0.02, 0.9 + f * 4, z + nz * 0.02, nx ? 0.04 : w - 1.2, 2.1, nx ? w - 1.2 : 0.04, [0.055, 0.055, 0.06], MAT.concrete);
    if (style === 'glass') for (let f = 1; f <= floors; f++) if (full || f % 2 === 0) put(out, FINE.box, cx, 0.2 + f * 4 - 0.1, cz, b.w + 0.10, 0.12, b.d + 0.10, [0.42, 0.45, 0.47], MAT.chrome);
    if (style === 'tower') for (const [x, z, w, nx, nz] of sides) { const { n: count, w: cw } = windowsOf(front, w); for (let i = 0; i <= count; i += full ? 1 : count) { const o = -w / 2 + i * cw; put(out, FINE.block, x + nx * 0.14 + (nx ? 0 : o), 4.3, z + nz * 0.14 + (nx ? o : 0), nx ? 0.42 : 0.34, b.h - 4.0, nx ? 0.34 : 0.42, trim, MAT.stone); } }
    if (['hall', 'station'].includes(style) && full) { const s = sides[b.rot === 0 ? 0 : b.rot === 2 ? 1 : b.rot === 1 ? 2 : 3], [x, z, w, nx, nz] = s, k = Math.max(4, Math.round(w / 3.4)), tall = Math.min(b.h - 0.6, style === 'hall' ? 8 : 5.2); for (let i = 0; i < k; i++) { const o = -w / 2 + 0.9 + i * (w - 1.8) / (k - 1); if (Math.abs(o) < 1.7) continue; const px = x + nx * 0.62 + (nx ? 0 : o), pz = z + nz * 0.62 + (nx ? o : 0); put(out, FINE.block, px, 0.2, pz, 0.95, 0.42, 0.95, stone, MAT.stone); put(out, FINE.cyl, px, 0.6, pz, 0.68, tall - 0.95, 0.68, [0.74, 0.72, 0.67], MAT.render); put(out, FINE.block, px, tall - 0.4, pz, 0.98, 0.34, 0.98, stone, MAT.stone); } put(out, FINE.block, x + nx * 0.6, tall - 0.08, z + nz * 0.6, nx ? 1.3 : w + 0.5, 0.62, nx ? w + 0.5 : 1.3, [0.72, 0.70, 0.65], MAT.stone); }
    if (['apartment', 'shop', 'hotel', 'studio', 'venue', 'mall', 'archive'].includes(style)) for (const [px, pz] of [[b.x, b.z], [b.x + b.w, b.z], [b.x, b.z + b.d], [b.x + b.w, b.z + b.d]]) put(out, FINE.block, px, 0.2, pz, 0.62, b.h, 0.62, style === 'mall' ? trim : shade(wall, 0.9), style === 'mall' ? MAT.stone : wm);
    // A hotel's tall sign is lit when the building opens something, as every sign is; else it hangs dark.
    if (style === 'hotel') { const [dx, dz] = b.door, nx = b.rot === 1 ? -1 : b.rot === 3 ? 1 : 0, nz = b.rot === 0 ? 1 : b.rot === 2 ? -1 : 0, H = Math.min(b.h - 6, 14); if (H > 4) { const px = dx - nx * 0.2 + (nz ? b.w * 0.36 : 0), pz = dz - nz * 0.2 + (nx ? b.d * 0.36 : 0); put(out, FINE.block, px, 5.2, pz, nx ? 1.5 : 0.3, H, nx ? 0.3 : 1.5, [0.08, 0.08, 0.09], MAT.iron); put(out, FINE.box, px, 5.4, pz, nx ? 1.2 : 0.34, H - 0.4, nx ? 0.34 : 1.2, ...(opensOf(b) ? [accent, MAT.lit, 0, KIND.glow] : [shade(blend(accent, [0.5, 0.5, 0.5], 0.5), 0.45), MAT.paint])); if (opensOf(b) && full) lamp(lights, px + nx * 1.0, 5 + H * 0.4, pz + nz * 1.0, 14, accent, 26, 1.2); } }
    // The roof.
    if (gable) { const along = b.w >= b.d, rise = Math.min(4, Math.min(b.w, b.d) / 3), tile = style === 'warehouse' ? MAT.sheet : MAT.shingle, rc = style === 'warehouse' ? [0.44, 0.45, 0.46] : style === 'house' ? [[0.42, 0.24, 0.18], [0.30, 0.30, 0.33], [0.36, 0.27, 0.21]][Math.floor(n * 3)] : [0.33, 0.35, 0.37]; put(out, FINE.wedge, cx, top - 0.02, cz, (along ? b.w : b.d) + 0.9, rise, (along ? b.d : b.w) + 1.0, rc, tile, along ? 0 : Math.PI / 2); put(out, FINE.block, cx, top - 0.24, cz, b.w + 0.7, 0.22, b.d + 0.7, trim, MAT.plain); if (style === 'house' && full) { const ox = along ? b.w * 0.28 : b.w * 0.12, oz = along ? b.d * 0.12 : b.d * 0.28; put(out, FINE.block, cx + ox, top + rise * 0.3, cz + oz, 0.9, rise * 0.95 + 0.5, 0.7, [0.45, 0.27, 0.21], MAT.brick); put(out, FINE.block, cx + ox, top + rise * 1.25 + 0.5, cz + oz, 1.04, 0.12, 0.84, stone, MAT.stone); } }
    else if (look.roof === 'saw') { put(out, FINE.block, cx, top - 0.05, cz, b.w + 0.3, 0.2, b.d + 0.3, trim, MAT.stone); for (let i = 0; i < 3; i++) put(out, FINE.wedge, cx, top + 0.1, b.z + b.d * (i + 0.5) / 3, b.w, 2.2, b.d / 3, [0.36, 0.38, 0.40], MAT.sheet); }
    else { put(out, FINE.box, cx, top, cz, b.w + 0.5, 0.5, b.d + 0.5, shade([0.42, 0.41, 0.40], 0.9), MAT.gravel); parapet(out, b, top + 0.1, wall, style === 'glass' ? MAT.panel : ['brick'].includes(front.wall) ? MAT.brick : MAT.concrete, 0.85, 0.27); if (!['glass', 'tower', 'garage', 'datacenter', 'kiosk'].includes(style)) put(out, FINE.block, cx, top - 0.38, cz, b.w + 0.66, 0.42, b.d + 0.66, trim, MAT.stone); }
    if (look.crown && b.floors >= 6) { put(out, FINE.box, cx, top + 0.5, cz, b.w * 0.5, 5, b.d * 0.5, shade(wall, 0.92), windows ? FRONT_IDS.indexOf(style) : wm, 0, windows ? KIND.building : KIND.plain, share, n + 0.31); put(out, FINE.block, cx, top + 5.5, cz, b.w * 0.5 + 0.5, 0.5, b.d * 0.5 + 0.5, trim, MAT.stone); finePart(out, null, 'antenna', cx, top + 5.9, cz); }
    if (look.vents && full) for (let i = 0; i < 3; i++) finePart(out, null, 'roof_unit', b.x + b.w * (i + 1) / 4, top + 0.5, cz, 0, slots, palette);
    if (full && look.roof === 'flat' && !look.crown && !look.vents && b.floors >= 3 && b.floors <= 8 && n > 0.55 && b.w >= 8 && b.d >= 8) finePart(out, null, 'water_tank', b.x + b.w * 0.3, top + 0.5, b.z + b.d * 0.3, 0, slots, palette);
    // More machinery only where nobody can walk into it and no crown stands: the city's rules know nothing of it.
    if (full && look.roof === 'flat' && b.w >= 10 && style !== 'kiosk' && !roofOf(b) && !(look.crown && b.floors >= 6)) { finePart(out, null, 'roof_unit', b.x + b.w * (0.62 + 0.14 * n), top + 0.5, b.z + b.d * 0.72, Math.floor(n * 4), slots, palette); for (let i = 0; i < 3; i++) put(out, FINE.cyl, b.x + b.w * (0.2 + 0.09 * i), top + 0.5, b.z + b.d * 0.8, 0.3, 0.7 + 0.25 * i, 0.3, [0.5, 0.5, 0.51], MAT.panel); put(out, FINE.block, b.x + b.w * 0.45, top + 0.62, b.z + b.d * 0.5, b.w * 0.5, 0.42, 0.5, [0.56, 0.57, 0.58], MAT.panel); }
    if (full) for (const p of roofOf(b)?.parts ?? []) if (!p.drawn) finePart(out, null, p.part, p.x, top + 0.5, p.z, p.rot, slots, palette);
    // The door, its sign, its awning and the balconies: where they are in every look.
    const [dx, dz] = b.door, ns = b.rot === 0 || b.rot === 2, ox = b.rot === 1 ? 1 : b.rot === 3 ? -1 : 0, oz = b.rot === 0 ? -1 : b.rot === 2 ? 1 : 0, opens = opensOf(b), type = typeOf(b.type);
    if (full) finePart(out, lights, 'door_frame', dx + ox * 0.9, 0.2, dz + oz * 0.9, b.rot, slots, palette);
    else put(out, FINE.box, dx + ox * 0.9, 0.2, dz + oz * 0.9, ns ? 2.2 : 0.3, 2.7, ns ? 0.3 : 2.2, P.door, MAT.glass);
    if (opens) { const c = type?.fiction ? P.fiction : accent, w = Math.min((ns ? b.w : b.d) - 1, 6), px = dx + ox * 0.85, pz = dz + oz * 0.85; put(out, FINE.block, px + ox * 0.06, 3.1, pz + oz * 0.06, ns ? w + 0.24 : 0.26, 1.1, ns ? 0.26 : w + 0.24, [0.07, 0.07, 0.08], MAT.iron); put(out, FINE.block, px, 3.2, pz, ns ? w : 0.25, 0.9, ns ? 0.25 : w, c, MAT.lit, 0, KIND.glow); lamp(lights, px - ox * 1.1, 3.4, pz - oz * 1.1, 10, c, 17, 1.0); }
    if (look.canopy && full) finePart(out, null, 'awning', dx + ox * 0.2, 4.4, dz + oz * 0.2, b.rot, slots, palette);
    if (look.balcony && full && (ns ? b.w : b.d) >= 10) for (let f = 1; f < Math.min(b.floors, 6); f++) finePart(out, null, 'balcony', dx + ox * 0.4 + (ns ? 3 : 0), 0.2 + f * 4, dz + oz * 0.4 + (ns ? 0 : 3), b.rot, slots, palette);
    if (windows && full && !['glass', 'tower', 'hall'].includes(style)) for (const [k, [x, z, w, nx, nz]] of sides.entries()) { const { n: count, w: cw } = windowsOf(front, w); for (let f = 1; f < Math.min(floors, 9); f++) for (let i = 0; i < count; i++) if (Math.abs(Math.sin(n * 91.7 + f * 12.9 + i * 78.2 + k * 37.7) * 43758.5) % 1 > 0.90) { const o = -w / 2 + (i + 0.5) * cw; put(out, FINE.block, x + nx * 0.24 + (nx ? 0 : o), 0.2 + f * 4 + front.sill * 4 - 0.02, z + nz * 0.24 + (nx ? o : 0), nx ? 0.5 : 0.72, 0.46, nx ? 0.72 : 0.5, [0.66, 0.66, 0.64], MAT.panel); } }
  }
  for (const p of block.props) { const k = part(p.part); if (!k || (!full && p.part !== 'streetlight' && !TREES[p.part])) continue; finePart(out, lights, p.part, p.x, k.on === 'road' ? 0.055 : 0.2, p.z, p.rot, street, palette, full ? 1 : 0); }
  return finish(out, lights);
}

// ---- a room ----------------------------------------------------------------------------------------------------
const FLOORS = { lobby: 'tile', office: 'carpet', server_hall: 'tile', library: 'wood', shop: 'tile', lab: 'tile', station: 'tile', home: 'wood', vault: 'concrete', arcade: 'carpet', studio: 'wood', hall: 'wood', empty: 'concrete' };
export function fineRoom(room) {
  const out = lists(), lights = [], t = 0.3, rgb = hexRgb, floor = rgb(room.floor), wall = rgb(room.wall), ceil = rgb(room.ceiling), mat = MAT[FLOORS[room.kind] ?? 'tile'], under = ['under', 'passage', 'corridor', 'mall', 'platform'].includes(room.kind), wm = under ? MAT.concrete : MAT.render, trim = shade(wall, 0.62);
  put(out, FINE.box, room.w / 2, -0.3, room.d / 2, room.w + 2 * t, 0.3, room.d + 2 * t, shade(floor, mat === MAT.tile ? 1.35 : 1.1), mat);
  put(out, FINE.box, room.w / 2, room.h, room.d / 2, room.w + 2 * t, 0.3, room.d + 2 * t, ceil, under ? MAT.concrete : MAT.ceiling);
  for (const [x, z, sx, sz] of [[room.w / 2, -t / 2, room.w + 2 * t, t], [room.w / 2, room.d + t / 2, room.w + 2 * t, t], [-t / 2, room.d / 2, t, room.d], [room.w + t / 2, room.d / 2, t, room.d]]) put(out, FINE.box, x, 0, z, sx, room.h, sz, wall, wm);
  // Skirting, a rail, a line under the ceiling, and shallow piers that break the long walls up.
  for (const [y, h, o, c] of [[0, 0.14, 0.04, trim], [room.h - 0.14, 0.14, 0.07, shade(wall, 1.12)], ...(under ? [] : [[1.02, 0.07, 0.035, trim]])]) { put(out, FINE.block, room.w / 2, y, o / 2, room.w, h, o, c, MAT.plain); put(out, FINE.block, room.w / 2, y, room.d - o / 2, room.w, h, o, c, MAT.plain); put(out, FINE.block, o / 2, y, room.d / 2, o, h, room.d, c, MAT.plain); put(out, FINE.block, room.w - o / 2, y, room.d / 2, o, h, room.d, c, MAT.plain); }
  for (let z = 4; z < room.d - 2; z += 4) for (const x of [0.06, room.w - 0.06]) put(out, FINE.block, x, 0.12, z, 0.12, room.h - 0.24, 0.5, shade(wall, 1.05), wm);
  const step = room.lampStep ?? 4, white = [1, 0.95, 0.86];
  for (let x = 2.5; x < room.w - 1; x += step) for (let z = 2.5; z < room.d - 1; z += step) { put(out, FINE.box, x, room.h - 0.05, z, 1.68, 0.05, 0.58, [0.72, 0.73, 0.74], MAT.iron); put(out, FINE.box, x, room.h - 0.065, z, 1.56, 0.02, 0.46, white, MAT.lit, 0, KIND.glow); lamp(lights, x, room.h - 0.12, z, 8.5, white, 13, 0.7, [0, -1, 0], 1, true); }
  const slots = { ...SLOTS, $accent: shade(calm(rgb(room.slots.$accent), 0.45), 0.72), $wall: calm(rgb(room.slots.$wall), 0.2) };
  for (const p of room.parts) finePart(out, lights, p.part, p.x, p.y, p.z, p.rot, slots, P);
  // A door's lamp hangs on the side it faces, which for a room is the street: here it hangs inside.
  for (const l of lights) { if (l[0] > room.w) l[0] = 2 * room.w - l[0]; else if (l[0] < 0) l[0] = -l[0]; if (l[2] > room.d) l[2] = 2 * room.d - l[2]; else if (l[2] < 0) l[2] = -l[2]; }
  return finish(out, lights);
}

// ---- people -----------------------------------------------------------------------------------------------------
// A person of rounded parts whose arms and legs turn at the hip and the knee. look and stride are the
// same as figure()'s (figure.mjs); y is the ground under the feet.
const HARD = [0.95, 0.76, 0.1];
function face(out, x, y, z, yaw, look, s) {
  put(out, FINE.head, x, y, z, 0.205 * s, 0.30 * s, 0.235 * s, look.skin, MAT.skin, -yaw); const h = look.hat && look.hat !== 'none' ? look.hat : null, c = h === 'hard_hat' ? HARD : look.hatColor ?? look.top, m = h === 'hard_hat' ? MAT.paint : MAT.cloth;
  if (h !== 'beanie' && h !== 'hard_hat') put(out, FINE.hair, x, y, z, 0.205 * s, 0.30 * s, 0.235 * s, look.hair, MAT.hair, -yaw);
  const at = (oz) => [x + oz * Math.sin(yaw), z - oz * Math.cos(yaw)];
  if (h === 'cap') { put(out, FINE.round, x, y + 0.20 * s, z, 0.245 * s, 0.17 * s, 0.27 * s, c, m, -yaw); const [a, b] = at(0.15 * s); put(out, FINE.block, a, y + 0.235 * s, b, 0.17 * s, 0.016 * s, 0.13 * s, c, m, -yaw); }
  if (h === 'beanie') put(out, FINE.round, x, y + 0.16 * s, z, 0.25 * s, 0.215 * s, 0.275 * s, c, m, -yaw);
  if (h === 'hard_hat') { put(out, FINE.round, x, y + 0.17 * s, z, 0.265 * s, 0.22 * s, 0.30 * s, c, m, -yaw); put(out, FINE.cyl, x, y + 0.235 * s, z, 0.30 * s, 0.018 * s, 0.35 * s, c, m, -yaw); }
  if (h === 'brim') { put(out, FINE.cyl, x, y + 0.235 * s, z, 0.40 * s, 0.014 * s, 0.42 * s, c, m, -yaw); put(out, FINE.cyl, x, y + 0.24 * s, z, 0.23 * s, 0.12 * s, 0.25 * s, c, m, -yaw); }
}
function limbs(out, x, y, z, yaw, look, s, [hip, knee, hip2, knee2, arm, elbow, arm2, elbow2, inward = 0], drop = 0, head = 0) {
  const c = Math.cos(yaw), n = Math.sin(yaw), at = (ox) => [x + ox * c, z + ox * n], L = 0.86 * s, A = 0.60 * s;
  for (const [side, a, k] of [[-1, hip, knee], [1, hip2, knee2]]) { const [px, pz] = at(side * 0.095 * s); put(out, FINE.leg, px, y - drop, pz, 0.20 * s, L, 0.225 * s, look.bottom, MAT.cloth, -yaw, LIMB, a, k); }
  for (const [side, a, k] of [[-1, arm, elbow], [1, arm2, elbow2]]) { const [px, pz] = at(side * 0.218 * s), top = y - drop + 1.405 * s - A, turn = side * inward - yaw; put(out, FINE.arm, px, top, pz, 0.128 * s, A, 0.138 * s, look.top, MAT.cloth, turn, LIMB, a, k); put(out, FINE.hand, px, top, pz, 0.128 * s, A, 0.138 * s, look.skin, MAT.skin, turn, LIMB, a, k); }
  put(out, FINE.torso, x, y - drop + 0.80 * s, z, 0.485 * s, 0.655 * s, 0.275 * s, look.top, MAT.cloth, -yaw); face(out, x, y - drop + 1.445 * s, z, yaw + head, look, s);
}
// The arms of somebody who does something with them, as the angles of shoulder and elbow, left and
// right, and how far both turn inward: the same acts as figure()'s (figure.mjs), t seconds after they
// began. The hands end where folk.mjs puts what they hold: the stick of an umbrella, a guitar's neck and strings.
function busy(kind, t) {
  const b = Math.sin(t * 11);
  return kind === 'wave' ? [0.05, 0.15, 2.62 + 0.08 * b, 0.38 + 0.34 * b] : kind === 'clap' ? [0.95, 0.75, 0.95, 0.75, 0.33 + 0.12 * b] : kind === 'talk' ? [0.05, 0.2, 0.52 + 0.16 * Math.sin(t * 5), 1.05]
    : kind === 'startle' ? [2.1, 0.7, 2.1, 0.7] : kind === 'play' ? [0.15, 1.2, 0.1, 1.15 + 0.14 * b] : [0.05, 0.15, 0.35, 1.75];
}
export function fineFigure(out, x, y, z, yaw, look, stride = 0, s = 1, act = null) {
  const w = Math.sin(stride), v = Math.sin(stride + Math.PI), bend = (a, p) => -(0.10 + 0.75 * Math.max(0, Math.sin(p + 1.2))) * a, go = stride ? 1 : 0;
  limbs(out, x, y, z, yaw, look, s, [w * 0.52 * go, bend(go, stride), v * 0.52 * go, bend(go, stride + Math.PI), ...(act?.kind ? busy(act.kind, act.t) : [v * 0.42 * go + 0.03, 0.12 + 0.3 * go, w * 0.42 * go + 0.03, 0.12 + 0.3 * go])], go ? 0.02 * Math.abs(w) * s : 0, act?.head ?? 0);
}
export function fineSeated(out, x, y, z, yaw, look, s = 1, act = null) { limbs(out, x, y, z, yaw, look, s, [1.52, -1.5, 1.50, -1.46, ...(act?.kind ? busy(act.kind, act.t) : [0.62, 0.85, 0.58, 0.90])], 0.36 * s, act?.head ?? 0); }
// One piece of something carried or something small and alive (folk.mjs), placed as figure()'s parts are: across, up and forward of (x, y, z).
export function fineBit(out, mesh, x, y, z, yaw, ox, oy, oz, sx, sy, sz, c, mat, kind = KIND.plain) { const cs = Math.cos(yaw), sn = Math.sin(yaw); put(out, FINE[mesh === 'box' ? 'block' : mesh], x + ox * cs + oz * sn, y + oy, z + ox * sn - oz * cs, sx, sy, sz, c, MAT[mat], -yaw, kind); }
export function handLamp(list, x, y, z, yaw) { lamp(list, x + Math.sin(yaw) * 0.5, y, z - Math.cos(yaw) * 0.5, 9, [1, 0.9, 0.72], 11, 0.12, [Math.sin(yaw) * 0.8, -0.6, -Math.cos(yaw) * 0.8], 1.6); }
export function fineBadge(out, x, y, z, c) { put(out, FINE.round, x, y, z, 0.13, 0.13, 0.13, c, MAT.lit, 0, KIND.glow); }
// A plain solid list of the city's own four shapes (what moves in the street: beams, signs, lights)
// given materials: grey is concrete, the rest is painted metal.
export function dress(list) { for (let i = 0; i < list.length; i += STRIDE) if (!list[i + 13] && list[i + 10] !== KIND.glow) list[i + 13] = Math.max(list[i + 3], list[i + 4], list[i + 5]) > 5 ? MAT.concrete : MAT.iron; return list; }
