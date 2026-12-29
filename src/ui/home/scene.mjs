// The 3D view of the owner's room, as lists of numbers for the city's renderer (../city/gl.mjs, which
// is used here and never edited). It runs without a page. The room is a box that is looked into: a wall
// that stands between the camera and the room is left out, with what hangs on it.
// Two ways of drawing, as in the city: the plain one, where the light of every lamp is mixed into the
// colours here, and the fine one (../city/cine), which is given real lamps and what things are made of.
import { KIND, MESH, STRIDE } from '../city/gl.mjs';
import { mat4, perspective, lookAt, multiply, clamp, hexRgb } from '../city/math.mjs';
import { FINE, SHAPES } from '../city/cine/meshes.mjs';
import { MAT } from '../city/cine/materials.mjs';
import { fineFigure, fineSeated } from '../city/cine/build.mjs';
import { part, MOODS } from '../../core/home/catalog.mjs';
import { levels, halves, spot } from '../../core/home/room.mjs';
import { wallRects, floorRects } from '../../core/home/finish.mjs';
import { solidsOf, ownerSolids, lampsOf, lightAt } from './plan.mjs';

export const FOV = 34 * Math.PI / 180, INSIDE_FOV = 68 * Math.PI / 180, EYE = 1.5;
export const TILT = Object.freeze([0.12, 1.45]), ZOOM = Object.freeze([0.55, 3.2]);
export const HOME_CAM = Object.freeze({ yaw: 0.5, tilt: 0.62, zoom: 1, x: 0, z: 0 });
const THICK = 0.16;

// ---- cameras --------------------------------------------------------------------------------------------
// Looking into the room from outside. cam: { yaw, tilt, zoom, x, z }; x and z move the point looked at.
// shift is the share of the picture's left side that a panel covers: the room is fitted into the rest.
export function cameraOf(cam, aspect, size, shift = 0) {
  const reach = Math.hypot(size.w, size.d) / 2 + size.h * 0.35, fit = reach / Math.sin(FOV / 2) * Math.max(1, 1.12 / (aspect * (1 - shift))) * 0.92, d = fit / cam.zoom, up = Math.sin(cam.tilt), out = Math.cos(cam.tilt);
  const target = [size.w / 2 + cam.x, size.h * 0.26, size.d / 2 + cam.z], eye = [target[0] + Math.sin(cam.yaw) * out * d, target[1] + up * d, target[2] + Math.cos(cam.yaw) * out * d];
  return finishCam(eye, target, FOV, aspect, Math.max(0.1, d * 0.05), d + 60, shift);
}
// Standing in it. me: { x, z, yaw, pitch }; yaw 0 looks north, as in the city.
export function insideOf(me, aspect, size, rise = 0, fov = INSIDE_FOV) {
  const p = clamp(me.pitch ?? 0, -1.2, 1.2), c = Math.cos(p), eye = [me.x, Math.min(size.h - 0.25, (me.y ?? 0) + EYE + rise), me.z], dir = [Math.sin(me.yaw) * c, Math.sin(p), -Math.cos(me.yaw) * c];
  return finishCam(eye, eye.map((v, i) => v + dir[i]), fov, aspect, 0.05, 80);
}
function finishCam(eye, target, fov, aspect, near, far, shift = 0) {
  const view = lookAt(mat4(), eye, target), proj = perspective(mat4(), fov, aspect, near, far); proj[8] = -shift; const f = target.map((v, i) => v - eye[i]), n = Math.hypot(...f) || 1;
  return { eye, target, view, fov, aspect, shift, viewProj: multiply(mat4(), proj, view), forward: f.map((v) => v / n) };
}
// Between two cameras, for the walk to the PC's screen. t from 0 to 1.
export function between(a, b, t) { const k = t * t * (3 - 2 * t), m = (p, q) => p.map((v, i) => v + (q[i] - v) * k); return finishCam(m(a.eye, b.eye), m(a.target, b.target), a.fov + (b.fov - a.fov) * k, a.aspect, 0.05, 120, a.shift * (1 - k)); }
// The camera that has a thing's screen before it.
export function facing(t, y, aspect) {
  const p = part(t.part), s = p.solids.find((o) => o[7] === '$screen') ?? p.solids[0], [x, z] = spot(t, s[1], s[3] + s[6] / 2), [ex, ez] = spot(t, s[1], s[3] + s[6] / 2 + Math.max(0.28, s[5] * 1.05)), h = y + s[2] + s[5] / 2;
  return finishCam([ex, h + 0.02, ez], [x, h, z], 50 * Math.PI / 180, aspect, 0.02, 40);
}
// Which walls stand between the camera and the room: 0 north, 1 east, 2 south, 3 west.
export function hiddenWalls(size, eye) { const out = new Set(); if (eye[2] < -THICK) out.add(0); if (eye[0] > size.w + THICK) out.add(1); if (eye[2] > size.d + THICK) out.add(2); if (eye[0] < -THICK) out.add(3); return out; }

// ---- pointing ---------------------------------------------------------------------------------------------
// The line of sight through a place of the picture; nx and ny run from -1 to 1, right and up.
export function rayAt(cam, nx, ny) {
  const v = cam.view, t = Math.tan(cam.fov / 2), a = (nx - (cam.shift ?? 0)) * t * cam.aspect, b = ny * t, d = [0, 1, 2].map((i) => v[i * 4] * a + v[i * 4 + 1] * b - v[i * 4 + 2]), n = Math.hypot(...d);
  return { from: cam.eye, dir: d.map((c) => c / n) };
}
const along = (r, t) => r.from.map((v, i) => v + r.dir[i] * t);
function hitBox(r, lo, hi) {
  let a = 0, b = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(r.dir[i]) < 1e-9) { if (r.from[i] < lo[i] || r.from[i] > hi[i]) return null; continue; }
    let s = (lo[i] - r.from[i]) / r.dir[i], e = (hi[i] - r.from[i]) / r.dir[i]; if (s > e) [s, e] = [e, s];
    a = Math.max(a, s); b = Math.min(b, e); if (a > b) return null;
  }
  return a;
}
// The nearest thing on a line of sight: { id, far } or null. It goes by a thing's own solids, so one can point past a lamp's thin foot.
export function pickThing(room, ray, { hidden = new Set(), lv = levels(room), but = null } = {}) {
  let best = null;
  for (const t of room.things) {
    const p = part(t.part); if (t.id === but || (p.sits === 'wall' && hidden.has(wallOf(t.rot)))) continue;
    const y = lv.get(t.id).y, [hx, hz] = halves(p, t.rot), pad = 0.06;
    if (hitBox(ray, [t.x - hx - pad, y - pad, t.z - hz - pad], [t.x + hx + pad, y + p.size[1] + pad, t.z + hz + pad]) === null) continue;
    for (const [, x, sy0, z, sx, sy, sz] of solidsOf(t, y)) { const far = hitBox(ray, [x - sx / 2 - 0.02, sy0 - 0.02, z - sz / 2 - 0.02], [x + sx / 2 + 0.02, sy0 + sy + 0.02, z + sz / 2 + 0.02]); if (far !== null && (!best || far < best.far)) best = { id: t.id, far }; }
  }
  return best;
}
// The wall a wall thing hangs on, by its turn: 0 north, 1 east, 2 south, 3 west.
export const wallOf = (rot) => rot;
// Where a thing in the hand would stand for a line of sight: { x, z, y?, rot? } or null when it points at nothing.
export function placeAt(room, p, ray, { hidden = new Set(), lv = levels(room), but = null } = {}) {
  const { w, d, h } = room.size, at = (t) => along(ray, t);
  if (p.sits === 'wall') {
    let best = null;
    for (const [i, axis, plane] of [[0, 2, 0], [1, 0, w], [2, 2, d], [3, 0, 0]]) {
      if (hidden.has(i) || Math.abs(ray.dir[axis]) < 1e-6) continue;
      const t = (plane - ray.from[axis]) / ray.dir[axis]; if (t <= 0 || (best && t > best.t)) continue;
      const q = at(t); if (q[1] < -0.4 || q[1] > h + 0.4 || q[0] < -0.4 || q[0] > w + 0.4 || q[2] < -0.4 || q[2] > d + 0.4) continue;
      best = { t, x: q[0], z: q[2], y: p.y === 0 ? 0 : q[1] - p.size[1] / 2, rot: i };
    }
    return best && { x: best.x, z: best.z, y: Math.max(0, best.y), rot: best.rot };
  }
  const level = p.sits === 'ceiling' ? h : 0;
  if (Math.abs(ray.dir[1]) < 1e-6) return null;
  if (p.sits === 'top') {
    let best = null;
    for (const t of room.things) {
      if (t.id === but || lv.get(t.id)?.under === but && but) continue;
      const q = part(t.part), y = lv.get(t.id).y;
      for (const [ox, oz, tw, td, th] of q.tops) {
        const k = (y + th - ray.from[1]) / ray.dir[1]; if (k <= 0 || (best && k > best.k)) continue;
        const a = at(k), [cx, cz] = spot(t, ox, oz), [hx, hz] = t.rot % 2 ? [td / 2, tw / 2] : [tw / 2, td / 2];
        if (Math.abs(a[0] - cx) <= hx && Math.abs(a[2] - cz) <= hz) best = { k, x: a[0], z: a[2] };
      }
    }
    const k = -ray.from[1] / ray.dir[1];
    if (best && (k <= 0 || best.k < k)) return { x: best.x, z: best.z };
  }
  const k = (level - ray.from[1]) / ray.dir[1]; if (k <= 0) return null;
  const q = at(k); return { x: clamp(q[0], -1, w + 1), z: clamp(q[2], -1, d + 1) };
}

// ---- the lists ---------------------------------------------------------------------------------------------
// What a colour of a piece is made of in the fine look, by the kind of piece it belongs to.
const CLOTHY = new Set(['beds', 'seats']), WOODY = new Set(['tables', 'storage', 'build', 'windows']);
function madeOf(p, c) { return p.group === 'rugs' ? MAT.carpet : CLOTHY.has(p.group) ? (c === '$b' ? MAT.wood : c[0] === '$' ? MAT.cloth : MAT.plain) : WOODY.has(p.group) ? (c[0] === '$' ? MAT.wood : MAT.plain) : MAT.plain; }
// The bricks, tiles and boards themselves are drawn by finish.mjs; this is only their skin.
const FLOOR_MAT = { planks: 'wood', parquet: 'wood', border: 'carpet', carpet: 'carpet', confetti: 'carpet', mats: 'carpet', concrete: 'concrete', garden: 'stone', deck: 'iron', checker: 'paint', mall: 'paint', terrazzo: 'paint' };
const WALL_MAT = { brick: 'concrete', concrete: 'concrete', boards: 'wood', wainscot: 'wood', metal: 'iron', tiles: 'paint' };
const GLOW = 1.05, PLAIN_GLOW = 0.66; // the plain look adds the day's light to what glows, so its colour is taken down or every lamp is white
// The light the plain look is drawn under. The lamps are already in the colours; this only tells the sides of a thing apart.
export const PLAIN_ENV = Object.freeze({ sun: [0.33, 0.86, 0.39], sunColor: [0.44, 0.43, 0.42], ambient: [0.62, 0.62, 0.64], fog: [0.035, 0.028, 0.055], zenith: [0.012, 0.01, 0.024], fogDensity: 0, night: 0.62, wet: 0 });
export const lists = (fine) => (fine ? SHAPES : Object.keys(MESH)).map(() => []);
const flat = (made) => made.map((l) => new Float32Array(l));

// room: the document. opts: fine, hidden (walls left out), pictures (Map), screen (the PC's colour),
// roof (draw the ceiling: only when standing inside), ghost (the thing in the hand), chosen (id).
// Returns { lists: Float32Array[], lamps } for layer 0.
export function buildScene(room, { fine = false, hidden = new Set(), pictures = null, screen = null, roof = false, ghost = null, chosen = null } = {}) {
  const out = lists(fine), things = [...room.things, ...(ghost ? [{ ...ghost, id: 'ghost' }] : [])], lv = levels({ ...room, things }), lamps = lampsOf({ ...room, things }, lv, screen), { w, d, h } = room.size, f = room.finish;
  // One solid. up: how much of its light is taken as falling from above; made: its material in the fine look.
  const add = (mesh, x, y, z, sx, sy, sz, hex, { glow = false, turn = 0, made = MAT.plain, up = null, k = 1 } = {}) => {
    let c = hexRgb(hex);
    if (glow) c = c.map((v) => v * (fine ? GLOW : PLAIN_GLOW) * k); else if (!fine) {
      const l = up === null ? mix(lightAt(room.mood, lamps, x, y + sy / 2, z, true), around(room.mood, lamps, x, y + sy / 2, z)) : up ? lightAt(room.mood, lamps, x, y + sy, z, true) : around(room.mood, lamps, x, y + sy / 2, z);
      c = c.map((v, i) => Math.min(1.4, v * Math.min(2.1, l[i]) * 1.06 * k));
    }
    const shape = fine ? (mesh === 'box' ? (Math.min(sx, sy, sz) < 0.03 ? FINE.box : FINE.block) : FINE[mesh]) : MESH[mesh];
    out[shape].push(x, y, z, sx, sy, sz, c[0], c[1], c[2], turn, glow ? KIND.glow : KIND.plain, 0, 0, fine ? (glow ? MAT.lit : made) : 0);
  };
  // The floor on its slab.
  // The plain look lights a rectangle as a whole, so large ones are cut: light then falls off softly.
  const cut = (rects) => (fine ? rects : rects.flatMap(([u, v, su, sv, hex, glow]) => { const a = Math.ceil(su / 0.55 - 0.01), b = Math.ceil(sv / 0.55 - 0.01); return a * b === 1 ? [[u, v, su, sv, hex, glow]] : Array.from({ length: a * b }, (_, n) => [u + (n % a) * su / a, v + Math.floor(n / a) * sv / b, su / a, sv / b, hex, glow]); }));
  const fm = MAT[FLOOR_MAT[f.floor.id] ?? 'plain'];
  for (const [u, v, su, sv, hex, glow] of cut(floorRects(f.floor, w, d))) add('box', u + su / 2, -0.03, v + sv / 2, su, 0.03, sv, hex, { glow, made: fm, up: true });
  add('box', w / 2, -0.24, d / 2, w + 2 * THICK, 0.21, d + 2 * THICK, f.trim, { k: 0.55 });
  // The walls. A wall's own u runs left to right as seen from inside the room.
  const wm = MAT[WALL_MAT[f.wall.id] ?? 'render'], sides = [[0, w, (u) => [u, 0], [0, -1]], [1, d, (u) => [w, u], [1, 0]], [2, w, (u) => [w - u, d], [0, 1]], [3, d, (u) => [0, d - u], [-1, 0]]];
  for (const [i, len, at, [nx, nz]] of sides) {
    const low = hidden.has(i), [mx, mz] = at(len / 2), t = THICK / 2 + 0.02, across = nx !== 0;
    const slab = (u, y, su, sy, depth, off, hex, o) => { const [x, z] = at(u); add('box', x + nx * off, y, z + nz * off, across ? depth : su, sy, across ? su : depth, hex, o); };
    if (low) { add('box', mx + nx * THICK / 2, 0, mz + nz * THICK / 2, across ? THICK : len + 2 * THICK, 0.08, across ? len : THICK, f.trim, { k: 0.8 }); continue; }
    add('box', mx + nx * t, 0, mz + nz * t, across ? THICK - 0.04 : len + 2 * THICK, h, across ? len : THICK - 0.04, f.ceiling, { k: 0.8 });
    for (const [u, v, su, sv, hex, glow] of cut(wallRects(f.wall, len, h, i))) slab(u + su / 2, v, su, sv, 0.02, 0.01, hex, { glow, made: wm, up: false });
    slab(len / 2, 0, len, 0.12, 0.024, -0.012, f.trim, { made: MAT.wood }); slab(len / 2, h - 0.07, len, 0.07, 0.04, -0.02, f.trim, { made: MAT.wood });
  }
  if (roof) for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) { const sx = Math.min(1, w - x), sz = Math.min(1, d - z); add('box', x + sx / 2, h, z + sz / 2, sx, 0.05, sz, f.ceiling, { up: false, made: MAT.ceiling }); }
  for (const t of things) {
    const p = part(t.part), y = lv.get(t.id).y, held = t.id === 'ghost', picked = t.id === chosen;
    if (p.sits === 'wall' && hidden.has(wallOf(t.rot)) && !held && !picked) continue;
    // What stands on the floor darkens it a little; the fine look finds that out by itself.
    if (p.sits === 'floor' && !fine && y === 0) for (const [ox, oz, fw, fd] of p.feet) { const [x, z] = spot(t, ox, oz), [a, b] = t.rot % 2 ? [fd, fw] : [fw, fd]; add('box', x + 0.02, 0.001, z + 0.02, a + 0.07, 0.003, b + 0.07, f.floor.b, { k: 0.5, up: true }); }
    // solidsOf gives the colours in the order of the piece's own solids first, so what each is made of is known.
    solidsOf(t, y, { pictures, view: room.view, screen }).forEach(([mesh, x, sy0, z, sx, sy, sz, hex, glow, ridge], n) => {
      const own = p.solids[n]; add(mesh, x, sy0, z, sx, sy, sz, hex, { glow, turn: mesh === 'wedge' ? -ridge * Math.PI / 2 : 0, made: own ? (own[7] === '$screen' ? MAT.screen : madeOf(p, own[7])) : MAT.plain, k: held ? 1.25 : 1 });
    });
    if (held || picked) frame(add, t, p, y);
  }
  // In the fine look a lamp is light itself; the room's own light is a wide soft one under the ceiling.
  const m = MOODS.find((o) => o.id === room.mood) ?? MOODS[0], lin = (c, k) => c.map((v) => v ** 2.2 * k), lights = [];
  if (fine) {
    lights.push([w / 2, h - 0.2, d / 2, Math.hypot(w, d) + 2, ...lin(hexRgb(m.tint), 26 * m.base), 1.4, 0, -1, 0, 0, 1]);
    for (const l of lamps) lights.push([l.x, l.y, l.z, l.reach * 1.35, ...lin(l.rgb, 9 * l.power), 0.12, 0, 0, 0, 0, 1]);
  }
  return { lists: flat(out), lamps: lights };
}
const mix = (a, b) => a.map((v, i) => (v + b[i]) / 2);
// Light on something upright, from every side: half of what a face turned straight to each lamp would get.
function around(mood, lamps, x, y, z) {
  const m = MOODS.find((o) => o.id === mood) ?? MOODS[0], t = hexRgb(m.tint); let r = t[0] * m.base * 0.94, g = t[1] * m.base * 0.94, b = t[2] * m.base * 0.94;
  for (const l of lamps) { const d = Math.hypot(l.x - x, l.y - y, l.z - z); if (d >= l.reach) continue; const v = l.power * (1 - d / l.reach) ** 2 * 1.05; r += l.rgb[0] * v; g += l.rgb[1] * v; b += l.rgb[2] * v; }
  return [r, g, b];
}
// Twelve thin bright bars round a thing: it is in the hand, or chosen.
function frame(add, t, p, y) {
  const [hx, hz] = halves(p, t.rot), e = 0.03, b = 0.018, x0 = t.x - hx - e, x1 = t.x + hx + e, z0 = t.z - hz - e, z1 = t.z + hz + e, y0 = Math.max(0.004, y - e), y1 = y + p.size[1] + e, o = { glow: true };
  for (const yy of [y0, y1]) { for (const z of [z0, z1]) add('box', (x0 + x1) / 2, yy, z, x1 - x0, b, b, '#ffe7a8', o); for (const x of [x0, x1]) add('box', x, yy, (z0 + z1) / 2, b, b, z1 - z0, '#ffe7a8', o); }
  for (const x of [x0, x1]) for (const z of [z0, z1]) add('box', x, y0, z, b, y1 - y0, b, '#ffe7a8', o);
}
// The owner, for layer 1. who: { x, z, y, yaw, pose, stride }; yaw 0 looks north.
export function buildOwner(room, who, { fine = false, screen = null } = {}) {
  const out = lists(fine), me = room.me;
  if (!who) return { lists: flat(out) };
  if (fine && who.pose !== 'lie') {
    const look = { skin: hexRgb(me.skin), hair: hexRgb(me.hair), top: hexRgb(me.top), bottom: hexRgb(me.bottom), hat: me.hat, hatColor: hexRgb(me.hatColor) };
    if (who.pose === 'sit') fineSeated(out, who.x, Math.max(0, (who.y ?? 0.45) - 0.45), who.z, who.yaw, look); else fineFigure(out, who.x, who.y ?? 0, who.z, who.yaw, look, who.pose === 'walk' ? who.stride : 0, 0.93);
    return { lists: flat(out) };
  }
  const lamps = lampsOf(room, levels(room), screen), l = mix(lightAt(room.mood, lamps, who.x, 1, who.z, true), around(room.mood, lamps, who.x, 1, who.z)), a = who.yaw + Math.PI, c = Math.cos(a), s = Math.sin(a);
  // The solids face south; a turn of the look (clockwise from above) is a turn the other way for the renderer.
  for (const [mesh, x, y, z, sx, sy, sz, hex] of ownerSolids(me, who.pose, who.stride)) { const rgb = hexRgb(hex).map((v, i) => (fine ? v : Math.min(1.4, v * Math.min(2, l[i])))); out[fine ? FINE.block : MESH[mesh]].push(who.x + x * c - z * s, (who.y ?? 0) + y, who.z + x * s + z * c, sx, sy, sz, rgb[0], rgb[1], rgb[2], -a, KIND.plain, 0, 0, fine ? MAT.cloth : 0); }
  return { lists: flat(out) };
}
export const upload = (renderer, made, layer) => made.lists.forEach((l, i) => renderer.upload(i, l, l.length / STRIDE, layer));
