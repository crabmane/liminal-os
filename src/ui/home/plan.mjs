// The 2D view of the owner's room: the same pieces as the 3D one, drawn from above and a little from
// the front into a small picture of coloured dots, one drawn dot for each dot of the page's pixel look.
// It is a drawing program of its own (no canvas, no graphics card): every dot remembers what it shows,
// how high that is and which thing it belongs to. So lamps light what is really near them, a press finds
// the thing under it, and the tests can look at the picture. It works on every computer.
import { part, MOODS } from '../../core/home/catalog.mjs';
import { levels, INKS, DOTS } from '../../core/home/room.mjs';
import { wallRects, floorRects, viewRects } from '../../core/home/finish.mjs';
import { letterRects } from '../../core/home/letters.mjs';

export const RISE = 0.55;  // how far a metre of height lifts a dot, against a metre of floor
export const THICK = 0.16; // the walls
const LOW = 0.1;           // the near wall is cut down to this, so the room can be seen
const NONE = -1, WALL = -2, FLOOR = -3, OWNER = -4;
export const MARK = Object.freeze({ NONE, WALL, FLOOR, OWNER });
const parse = new Map();
export const rgbOf = (hex) => { let c = parse.get(hex); if (!c) { c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; parse.set(hex, c); } return c; };
const turned = (x, z, q) => (q === 0 ? [x, z] : q === 1 ? [-z, x] : q === 2 ? [-x, -z] : [z, -x]);
// The room turned by quarters, so any wall can be the one that is looked at.
export function turnRoom(size, q) { return q % 2 ? { w: size.d, d: size.w, h: size.h } : size; }
export function turnPoint(size, q, x, z) { return q === 0 ? [x, z] : q === 1 ? [size.d - z, x] : q === 2 ? [size.w - x, size.d - z] : [z, size.w - x]; }
export function turnBack(size, q, x, z) { return q === 0 ? [x, z] : q === 1 ? [z, size.d - x] : q === 2 ? [size.w - x, size.d - z] : [size.w - z, x]; }

// A picture being drawn. scale is dots a metre; the origin is where x = 0, z = 0, y = 0 falls.
function sheet(w, h, scale, ox, oy) {
  const n = w * h;
  return { w, h, scale, ox, oy, rgb: new Uint8Array(n * 3), high: new Float32Array(n).fill(-1e9), face: new Uint8Array(n), glow: new Uint8Array(n), id: new Int16Array(n).fill(NONE) };
}
const TOP = 0, FRONT = 1;
function dot(s, i, y, c, face, glow, id, k = 1) {
  if (y < s.high[i]) return;
  s.high[i] = y; s.face[i] = face; s.glow[i] = glow; s.id[i] = id;
  const j = i * 3; s.rgb[j] = Math.min(255, c[0] * k); s.rgb[j + 1] = Math.min(255, c[1] * k); s.rgb[j + 2] = Math.min(255, c[2] * k);
}
// The first dot whose middle is at or past a place, and the first past the end.
const from = (v, o, s) => Math.ceil(v * s + o - 0.5);
function solid(s, [mesh, cx, y0, cz, sx, sy, sz, c, glow, turn], id) {
  const { w, h, scale: S, ox, oy } = s, y1 = y0 + sy, x0 = cx - sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
  const a = Math.max(0, from(x0, ox, S)), b = Math.min(w, from(x0 + sx, ox, S));
  const rows = (v0, v1, fn) => { for (let r = Math.max(0, from(v0, oy, S)), e = Math.min(h, from(v1, oy, S)); r < e; r++) fn(r, (r + 0.5 - oy) / S); };
  if (mesh === 'box') {
    rows(z0 - y1 * RISE, z1 - y1 * RISE, (r) => { for (let x = a, i = r * w + a; x < b; x++, i++) dot(s, i, y1, c, TOP, glow, id); });
    rows(z1 - y1 * RISE, z1 - y0 * RISE, (r, v) => { const y = (z1 - v) / RISE; for (let x = a, i = r * w + a; x < b; x++, i++) dot(s, i, y, c, FRONT, glow, id); });
  } else if (mesh === 'cyl') {
    for (let x = a; x < b; x++) {
      const dx = ((x + 0.5 - ox) / S - cx) / (sx / 2), q = Math.sqrt(Math.max(0, 1 - dx * dx)) * sz / 2, k = 0.82 + 0.26 * Math.max(0, 1 - Math.abs(dx + 0.35));
      rows(cz - q - y1 * RISE, cz + q - y1 * RISE, (r) => dot(s, r * w + x, y1, c, TOP, glow, id));
      rows(cz + q - y1 * RISE, cz + q - y0 * RISE, (r, v) => dot(s, r * w + x, (cz + q - v) / RISE, c, FRONT, glow, id, glow ? 1 : k));
    }
  } else if (mesh === 'cone') {
    for (let n = Math.ceil((sy * RISE + sz / 2) * S * 1.2) + 1, k = 0; k <= n; k++) {
      const t = k / n, y = y0 + t * sy, rx = sx / 2 * (1 - t), rz = sz / 2 * (1 - t);
      for (let x = Math.max(0, from(cx - rx, ox, S)), e = Math.min(w, from(cx + rx, ox, S)); x < e; x++) {
        const dx = rx ? ((x + 0.5 - ox) / S - cx) / rx : 0, q = Math.sqrt(Math.max(0, 1 - dx * dx)) * rz;
        rows(cz - q - y * RISE, cz + q - y * RISE, (r) => dot(s, r * w + x, y, c, TOP, glow, id, 0.86 + 0.2 * Math.max(0, 1 - Math.abs(dx + 0.35))));
      }
    }
  } else if (turn % 2) { // a wedge whose ridge runs away from the viewer
    for (let x = a; x < b; x++) {
      const y = y0 + sy * Math.max(0, 1 - Math.abs((x + 0.5 - ox) / S - cx) / (sx / 2)), k = (x + 0.5 - ox) / S < cx ? 1.05 : 0.85;
      rows(z0 - y * RISE, z1 - y * RISE, (r) => dot(s, r * w + x, y, c, TOP, glow, id, k));
      rows(z1 - y * RISE, z1 - y0 * RISE, (r, v) => dot(s, r * w + x, (z1 - v) / RISE, c, FRONT, glow, id));
    }
  } else { // one whose ridge runs across
    for (const [zf, k] of [[z0, 0.9], [z1, 1]]) {
      const v0 = Math.min(zf - y0 * RISE, cz - y1 * RISE), v1 = Math.max(zf - y0 * RISE, cz - y1 * RISE), dv = (cz - y1 * RISE) - (zf - y0 * RISE);
      rows(v0, v1, (r, v) => { const t = dv ? (v - (zf - y0 * RISE)) / dv : 0; for (let x = a, i = r * w + a; x < b; x++, i++) dot(s, i, y0 + t * sy, c, TOP, glow, id, k); });
    }
  }
}
// The solids of a thing as it stands, colours filled in: [mesh, x, y, z, sx, sy, sz, "#rrggbb", glows, turn].
// Glowing solids of a thing that is off are drawn dark. pictures: the owner's own, by id.
export function solidsOf(t, y, { pictures = null, view = null, screen = null } = {}) {
  const p = part(t.part), q = t.rot, on = p.switch ? t.on ?? p.on : true, out = [], colour = (c) => (c === '$screen' && screen ? screen : c[0] === '$' ? t.c?.[c] ?? p.colors[c] ?? '#888888' : c);
  const add = (mesh, ox, oy, oz, sx, sy, sz, hex, glow, ridge = false) => { const [rx, rz] = turned(ox, oz, q), swap = q % 2 === 1; out.push([mesh, t.x + rx, y + oy, t.z + rz, swap && !ridge ? sz : sx, sy, swap && !ridge ? sx : sz, hex, glow, ridge ? q : 0]); };
  for (const [mesh, ox, oy, oz, sx, sy, sz, c, kind] of p.solids) {
    const glow = kind === 'glow' && on, hex = colour(c);
    add(mesh, ox, oy, oz, sx, sy, sz, kind === 'glow' && !on ? dim(hex) : hex, glow, mesh === 'wedge');
  }
  if (p.pane && view) for (const [u, v, su, sv, hex, glow] of viewRects(view, p.pane.w, p.pane.h, Math.round(t.x * 10 + t.z * 7))) add('box', p.pane.x - p.pane.w / 2 + u + su / 2, p.pane.y + v, p.pane.z + 0.004, su, sv, 0.006, hex, glow);
  if (p.text && t.text) { const { x, y: ty, z, w, h } = p.text, ink = inkOn(p, colour, on); for (const [u, v, su, sv] of letterRects(t.text, w * 0.92, h * 0.86)) add('box', x + u + su / 2, ty + h * 0.07 + v, z + 0.004, su, sv, 0.006, ink.hex, ink.glow); }
  const pic = p.picture && t.pic && pictures?.get(t.pic);
  if (pic) for (const [u, v, su, sv, hex] of dotsOf(pic)) add('box', p.picture.x + (u - 0.5 + su / 2) * p.picture.w, p.picture.y + v * p.picture.h, p.picture.z + 0.004, su * p.picture.w, sv * p.picture.h, 0.006, hex, false);
  return out;
}
// What a board is written in: its own light when it is a sign that is on, else dark on light or light on dark.
function inkOn(p, colour, on) {
  const { x, y, z, h } = p.text, back = p.solids.filter((s) => Math.abs(s[1] - x) <= s[4] / 2 && s[2] <= y + h / 2 && s[2] + s[5] >= y + h / 2 && s[3] + s[6] / 2 <= z + 0.02).sort((a, b) => b[3] + b[6] / 2 - a[3] - a[6] / 2)[0], [r, g, b] = rgbOf(back ? colour(back[7]) : '#ffffff'), light = r * 0.3 + g * 0.59 + b * 0.11 > 120;
  if (p.switch && back?.[8] !== 'glow') { const lamp = p.solids.find((s) => s[8] === 'glow'), hex = lamp ? colour(lamp[7]) : colour('$a'); return on ? { hex, glow: true } : { hex: dim(hex), glow: false }; }
  return { hex: light ? '#1a1428' : '#f6f0e2', glow: false };
}
const dim = (hex) => { const [r, g, b] = rgbOf(hex); return '#' + [r, g, b].map((v) => Math.round(v * 0.34 + 18).toString(16).padStart(2, '0')).join(''); };
// A picture as rows of same-coloured dots: [u, v, width, height, colour], each from 0 to 1, v upwards.
const rowsCache = new WeakMap();
export function dotsOf(pic) {
  let out = rowsCache.get(pic);
  if (out) return out;
  out = [];
  const n = pic.side;
  for (let r = 0; r < n; r++) for (let x = 0; x < n;) {
    const ch = pic.dots[r * n + x]; let e = x + 1;
    while (e < n && pic.dots[r * n + e] === ch) e++;
    if (ch !== '.') out.push([x / n, 1 - (r + 1) / n, (e - x) / n, 1 / n, INK[ch]]);
    x = e;
  }
  rowsCache.set(pic, out);
  return out;
}
const INK = Object.fromEntries([...DOTS].map((c, i) => [c, INKS[i]]));

// The owner as a few solids that face south, standing at the origin. pose: 'stand', 'walk' (stride is
// the swing), 'sit' (y is the seat) or 'lie' (the head to the north).
export function ownerSolids(me, pose = 'stand', stride = 0) {
  const b = (x, y, z, sx, sy, sz, c) => ['box', x, y, z, sx, sy, sz, c, false, 0], hat = (y, z = 0) => (me.hat === 'none' ? [] : me.hat === 'cap' ? [b(0, y, z, 0.32, 0.1, 0.32, me.hatColor), b(0, y, z + 0.2, 0.28, 0.03, 0.14, me.hatColor)]
    : me.hat === 'beanie' ? [b(0, y - 0.02, z, 0.33, 0.16, 0.33, me.hatColor)] : [b(0, y, z, 0.5, 0.03, 0.5, me.hatColor), b(0, y + 0.03, z, 0.28, 0.12, 0.28, me.hatColor)]);
  if (pose === 'lie') return [b(-0.11, 0.02, 0.5, 0.18, 0.18, 0.78, me.bottom), b(0.11, 0.02, 0.5, 0.18, 0.18, 0.78, me.bottom), b(0, 0.02, -0.18, 0.48, 0.22, 0.58, me.top), b(0, 0.05, -0.62, 0.27, 0.24, 0.27, me.skin), b(0, 0.05, -0.79, 0.29, 0.26, 0.08, me.hair)];
  if (pose === 'sit') return [b(-0.12, 0, 0.2, 0.18, 0.16, 0.5, me.bottom), b(0.12, 0, 0.2, 0.18, 0.16, 0.5, me.bottom), b(-0.12, -0.42, 0.38, 0.17, 0.42, 0.18, me.bottom), b(0.12, -0.42, 0.38, 0.17, 0.42, 0.18, me.bottom),
    b(0, 0.08, 0, 0.46, 0.55, 0.26, me.top), b(-0.28, 0.2, 0.12, 0.12, 0.34, 0.34, me.top), b(0.28, 0.2, 0.12, 0.12, 0.34, 0.34, me.top), b(0, 0.65, 0, 0.27, 0.28, 0.27, me.skin), b(0, 0.87, -0.02, 0.3, 0.09, 0.3, me.hair), ...hat(0.94)];
  const s = pose === 'walk' ? Math.sin(stride) * 0.17 : 0;
  return [b(-0.12, 0, s, 0.18, 0.72, 0.2, me.bottom), b(0.12, 0, -s, 0.18, 0.72, 0.2, me.bottom), b(0, 0.72, 0, 0.46, 0.55, 0.26, me.top), b(-0.29, 0.75, -s, 0.12, 0.5, 0.15, me.top), b(0.29, 0.75, s, 0.12, 0.5, 0.15, me.top),
    b(0, 1.29, 0, 0.27, 0.28, 0.27, me.skin), b(0, 1.51, -0.02, 0.3, 0.09, 0.3, me.hair), ...hat(1.58)];
}
// The lamps of a room that are on: { x, y, z, reach, power, rgb } with rgb from 0 to 1.
export function lampsOf(room, lv = levels(room), screen = null) {
  const out = [];
  for (const t of room.things) {
    const p = part(t.part);
    if (!p.light || !(p.switch ? t.on ?? p.on : true)) continue;
    const lit = p.solids.find((s) => s[8] === 'glow')?.[7] ?? '#ffd79a', hex = lit === '$screen' && screen ? screen : lit[0] === '$' ? t.c?.[lit] ?? p.colors[lit] : lit, [ox, oy, oz, reach, power] = p.light, [rx, rz] = turned(ox, oz, t.rot);
    out.push({ id: t.id, x: t.x + rx, y: lv.get(t.id).y + oy, z: t.z + rz, reach, power, rgb: rgbOf(hex).map((v) => v / 255) });
  }
  return out;
}
const MOOD = new Map(MOODS.map((m) => [m.id, m]));
// How much light falls on a place: the room's own, and every lamp near enough. ny is how much it faces up.
export function lightAt(mood, lamps, x, y, z, up) {
  const m = MOOD.get(mood) ?? MOODS[0], t = rgbOf(m.tint), k = m.base * (up ? 1.04 : 0.86) / 255;
  let r = t[0] * k, g = t[1] * k, b = t[2] * k;
  for (const l of lamps) {
    const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz, R = l.reach;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 0.01, near = 1 - d / R, face = up ? Math.max(0, dy / d) : Math.max(0, dz / d), v = l.power * near * near * (0.35 + 0.65 * face) * 1.5;
    r += l.rgb[0] * v; g += l.rgb[1] * v; b += l.rgb[2] * v;
  }
  return [r, g, b];
}
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

// Draws the room. opts: scale (dots a metre), turn (quarter turns of the view), pictures (Map), screen
// (the colour of the PC's screen), owner ({ x, z, y, rot, pose, stride } or null), ghost (a thing in the
// hand, not yet in the room), chosen (the id of a thing to outline), bare (no lamps, no walls: a piece alone).
// Returns { w, h, rgba, ids, scale, ox, oy, order }: ids[i] is an index into `order`, or a MARK.
export function drawPlan(room, { scale = 32, turn = 0, pictures = null, screen = null, owner = null, ghost = null, chosen = null } = {}) {
  const q = ((turn % 4) + 4) % 4, size = turnRoom(room.size, q), S = scale, w = Math.ceil((size.w + 2 * THICK) * S), up = size.h * RISE + THICK, h = Math.ceil((size.d + THICK + up) * S), s = sheet(w, h, S, THICK * S, up * S);
  const things = [...room.things, ...(ghost ? [{ ...ghost, id: 'ghost' }] : [])], lv = levels({ ...room, things }), order = things.map((t) => t.id);
  const at = (t) => { const [x, z] = turnPoint(room.size, q, t.x, t.z); return { ...t, x, z, rot: (t.rot + q) % 4 }; };
  const box = (x, y, z, sx, sy, sz, hex, id, glow = 0) => solid(s, ['box', x, y, z, sx, sy, sz, rgbOf(hex), glow, 0], id);
  // The floor and the four walls: the far one whole, the sides seen from above, the near one cut low.
  const f = room.finish, W = size.w, D = size.d, H = size.h;
  for (const [u, v, su, sv, hex, glow] of floorRects(f.floor, room.size.w, room.size.d)) { const [x, z] = turnPoint(room.size, q, u + su / 2, v + sv / 2); box(x, -0.02, z, q % 2 ? sv : su, 0.02, q % 2 ? su : sv, hex, FLOOR, glow ? 1 : 0); }
  box(W / 2, 0, -THICK / 2, W + 2 * THICK, H, THICK, f.ceiling, WALL);
  for (const [u, v, su, sv, hex, glow] of wallRects(f.wall, W, H, q)) box(u + su / 2, v, 0.0005, su, sv, 0.001, hex, WALL, glow ? 1 : 0);
  box(W / 2, 0, 0.012, W, 0.12, 0.024, f.trim, WALL); box(W / 2, H - 0.07, 0.02, W, 0.07, 0.04, f.trim, WALL);
  for (const x of [-THICK / 2, W + THICK / 2]) box(x, 0, D / 2 + THICK / 2, THICK, H, D + THICK, f.ceiling, WALL);
  box(W / 2, 0, D + THICK / 2, W + 2 * THICK, LOW, THICK, f.ceiling, WALL);
  // Where things stand the floor is darker.
  const shade = new Uint8Array(w * h);
  for (const t of things) {
    const p = part(t.part); if (p.sits !== 'floor' && !(p.sits === 'top' && lv.get(t.id).y === 0)) continue;
    const a = at(t), hx = (a.rot % 2 ? p.size[2] : p.size[0]) / 2, hz = (a.rot % 2 ? p.size[0] : p.size[2]) / 2;
    for (let r = Math.max(0, from(a.z - hz, s.oy, S)), e = Math.min(h, from(a.z + hz + 0.1, s.oy, S)); r < e; r++) for (let x = Math.max(0, from(a.x - hx - 0.03, s.ox, S)), g = Math.min(w, from(a.x + hx + 0.09, s.ox, S)); x < g; x++) shade[r * w + x] = 1;
  }
  things.forEach((t, i) => {
    const a = at(t), cut = part(t.part).sits === 'wall' && a.rot === 2 && t.id !== chosen && t.id !== 'ghost'; // it hangs on the near wall, which is cut low
    for (const [mesh, x, y, z, sx, sy, sz, hex, glow, ridge] of solidsOf(a, lv.get(t.id).y, { pictures, view: room.view, screen })) if (!cut || y < LOW) solid(s, [cut ? 'box' : mesh, x, y, z, sx, cut ? Math.min(sy, LOW + 0.03 - y) : sy, sz, rgbOf(hex), glow ? 1 : 0, ridge], i);
  });
  if (owner) {
    const [x, z] = turnPoint(room.size, q, owner.x, owner.z), r = (owner.rot + q) % 4;
    for (const [, ox, oy, oz, sx, sy, sz, hex] of ownerSolids(room.me, owner.pose, owner.stride)) { const [rx, rz] = turned(ox, oz, r); solid(s, ['box', x + rx, (owner.y ?? 0) + oy, z + rz, r % 2 ? sz : sx, sy, r % 2 ? sx : sz, rgbOf(hex), 0, 0], OWNER); }
  }
  const lamps = lampsOf({ ...room, things }, lv, screen).map((l) => { const [x, z] = turnPoint(room.size, q, l.x, l.z); return { ...l, x, z }; });
  return { ...finish(s, { mood: room.mood, lamps, shade, chosen: chosen === null ? NONE : order.indexOf(chosen), ghost: ghost ? order.length - 1 : NONE }), order, size, turn: q };
}
// Light, dither and outlines: from what each dot shows to the colour it has.
function finish(s, { mood, lamps, shade = null, chosen = NONE, ghost = NONE, mark = [255, 231, 168] }) {
  const { w, h, scale: S } = s, rgba = new Uint8ClampedArray(w * h * 4);
  for (let r = 0, i = 0; r < h; r++) for (let x = 0; x < w; x++, i++) {
    const id = s.id[i], j = i * 4;
    if (id === NONE) continue;
    const y = s.high[i], v = (r + 0.5 - s.oy) / S, px = (x + 0.5 - s.ox) / S, up = s.face[i] === TOP;
    let l;
    if (s.glow[i]) l = [1.12, 1.12, 1.12];
    else {
      l = lightAt(mood, lamps, px, y, v + y * RISE, up);
      const d = DITHER[(r & 3) * 4 + (x & 3)] * 0.07; for (let n = 0; n < 3; n++) l[n] = Math.max(0.05, Math.round((l[n] + d) * 14) / 14);
      if (shade?.[i] && id === FLOOR) for (let n = 0; n < 3; n++) l[n] *= 0.66;
    }
    // An outline runs along the edge of a thing, on the thing's own dots.
    let edge = false;
    if (id >= 0 || id === OWNER) { const k = (o, ok) => ok && s.id[o] !== id && s.high[o] < y + 0.02; edge = k(i - 1, x > 0) || k(i + 1, x < w - 1) || k(i - w, r > 0) || k(i + w, r < h - 1); }
    const e = edge && !s.glow[i] ? 0.5 : 1, c = s.rgb, q = i * 3;
    if (edge && id === chosen && id >= 0) { rgba[j] = mark[0]; rgba[j + 1] = mark[1]; rgba[j + 2] = mark[2]; }
    else for (let n = 0; n < 3; n++) rgba[j + n] = c[q + n] * l[n] * e;
    if (id === ghost && ghost >= 0) for (let n = 0; n < 3; n++) rgba[j + n] = rgba[j + n] * 0.62 + mark[n] * 0.38;
    rgba[j + 3] = 255;
  }
  return { w, h, rgba, ids: s.id, high: s.high, scale: S, ox: s.ox, oy: s.oy };
}
// One piece alone on nothing, for the catalogue: its picture, cut to its size. Returns { w, h, rgba }.
export function drawPiece(id, { scale = 40, c = null, rot = 0, side = 0 } = {}) {
  const p = part(id), t = { id: 't1', part: id, x: 0, z: 0, rot, ...(c ? { c } : {}) }, hx = (rot % 2 ? p.size[2] : p.size[0]) / 2, hz = (rot % 2 ? p.size[0] : p.size[2]) / 2, S = side ? Math.min(scale, (side - 4) / Math.max(2 * hx, 2 * hz + p.size[1] * RISE)) : scale;
  const w = side || Math.ceil(2 * hx * S) + 4, h = side || Math.ceil((2 * hz + p.size[1] * RISE) * S) + 4, s = sheet(w, h, S, w / 2, h / 2 + (p.size[1] * RISE) / 2 * S);
  for (const [mesh, x, y, z, sx, sy, sz, hex, glow, ridge] of solidsOf(t, 0, { view: 'city' })) solid(s, [mesh, x, y, z, sx, sy, sz, rgbOf(hex), glow ? 1 : 0, ridge], 0);
  return finish(s, { mood: 'day', lamps: [] });
}
// What lies under a dot of a drawn plan: { id } for a thing, a MARK's name, and the place on the floor
// there in the room's own directions.
export function readPlan(room, plan, px, py) {
  const x = Math.floor(px), r = Math.floor(py), inside = x >= 0 && r >= 0 && x < plan.w && r < plan.h, mark = inside ? plan.ids[r * plan.w + x] : NONE;
  const fx = (px - plan.ox) / plan.scale, fz = (py - plan.oy) / plan.scale, [rx, rz] = turnBack(room.size, plan.turn, fx, fz);
  return { id: mark >= 0 ? plan.order[mark] : null, mark, x: rx, z: rz, up: -fz / RISE, across: fx };
}
