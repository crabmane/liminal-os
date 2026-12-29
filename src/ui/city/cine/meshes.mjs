// The Cinematic look's shapes. The city's four plain solids with normals to be lit by, a box with
// its edges taken off, and finer shapes for what is seen closest: trees, grass, vehicles, lamps and
// people. All are made here from numbers; none is read from a file. A shape fills the same unit box
// as the solids (x and z from -0.5 to 0.5, y from 0 to 1) and is sized by its instance.
// A corner is ten numbers: place, tint, normal. The tint's fourth number says how the first three
// are read (INSTANCE in glsl.mjs).
import { UNIT_MESHES } from '../../../core/city/meshes.mjs';

export const CORNER = 10;
// Fixed materials a shape can name for its own details. The numbers are MATERIALS' places (materials.mjs).
const RUBBER = 14, CHROME = 20, GLASS = 12, DARK = 6, LAMP = 19, BARK = 21, SKIN = 16, LEATHER = 28;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const OWN = [1, 1, 1, -1];
const tri = (out, a, b, c, na, nb, nc, t = OWN) => { for (const [p, n] of [[a, na], [b, nb], [c, nc]]) out.push(...p, ...t, ...n); };
const quad = (out, a, b, c, d, na, nb, nc, nd, t) => { tri(out, a, b, c, na, nb, nc, t); tri(out, a, c, d, na, nc, nd, t); };
const flat = (out, a, b, c, d, t) => { const n = unit(cross(sub(b, a), sub(c, a))); quad(out, a, b, c, d, n, n, n, n, t); };

// A plain solid of the kit with a flat normal on every face.
function plain(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 9) { const a = list.slice(i, i + 3), b = list.slice(i + 3, i + 6), c = list.slice(i + 6, i + 9), n = unit(cross(sub(b, a), sub(c, a))); tri(out, a, b, c, n, n, n); }
  return out;
}
// A surface turned about the upright axis: profile is [radius, height] from the bottom up.
function lathe(out, profile, sides, t = OWN, at = [0, 0, 0]) {
  const nr = profile.map((_, i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)]; return unit([b[1] - a[1], -(b[0] - a[0]), 0]); });
  for (let s = 0; s < sides; s++) {
    const a = s / sides * Math.PI * 2, b = (s + 1) / sides * Math.PI * 2, P = (i, x) => [at[0] + profile[i][0] * Math.cos(x), at[1] + profile[i][1], at[2] - profile[i][0] * Math.sin(x)], N = (i, x) => unit([nr[i][0] * Math.cos(x), nr[i][1], -nr[i][0] * Math.sin(x)]);
    for (let i = 0; i + 1 < profile.length; i++) quad(out, P(i, a), P(i, b), P(i + 1, b), P(i + 1, a), N(i, a), N(i, b), N(i + 1, b), N(i + 1, a), t);
  }
  return out;
}
// A round column with flat ends and a smooth side.
function column(sides) {
  const out = [], up = [0, 1, 0], down = [0, -1, 0], p = (a, y, r = 0.5) => [r * Math.cos(a), y, -r * Math.sin(a)];
  for (let s = 0; s < sides; s++) { const a = s / sides * Math.PI * 2, b = (s + 1) / sides * Math.PI * 2, na = [Math.cos(a), 0, -Math.sin(a)], nb = [Math.cos(b), 0, -Math.sin(b)];
    quad(out, p(a, 0), p(b, 0), p(b, 1), p(a, 1), na, nb, nb, na); tri(out, [0, 1, 0], p(a, 1), p(b, 1), up, up, up); tri(out, [0, 0, 0], p(b, 0), p(a, 0), down, down, down); }
  return out;
}
function spire(sides) { const out = []; for (let s = 0; s < sides; s++) { const a = s / sides * Math.PI * 2, b = (s + 1) / sides * Math.PI * 2, p = (x) => [0.5 * Math.cos(x), 0, -0.5 * Math.sin(x)], n = (x) => unit([Math.cos(x), 0.5, -Math.sin(x)]); tri(out, p(a), p(b), [0, 1, 0], n(a), n(b), n((a + b) / 2)); tri(out, [0, 0, 0], p(b), p(a), [0, -1, 0], [0, -1, 0], [0, -1, 0]); } return out; }
// A box whose edges are taken off by a few centimetres and shaded round. The corner's tint says along
// which axes the shader draws it in, so the edge is the same width on a box of any size.
function bevelled() {
  const out = [], at = (s) => [s[0] * 0.5, s[1] * 0.5 + 0.5, s[2] * 0.5], ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const corner = (s, k) => ({ p: at(s), t: [k === 0 ? 0 : 1, k === 1 ? 0 : 1, k === 2 ? 0 : 1, -2], n: ax[k].map((v) => v * s[k]) }), put = (...c) => { const e = c.map((v) => v.p.map((x, i) => x - Math.sign(x - (i === 1 ? 0.5 : 0)) * v.t[i] * 0.05)); const g = cross(sub(e[1], e[0]), sub(e[2], e[0])), m = c.reduce((a, v) => [a[0] + v.n[0], a[1] + v.n[1], a[2] + v.n[2]], [0, 0, 0]); const order = g[0] * m[0] + g[1] * m[1] + g[2] * m[2] >= 0 ? c : [c[0], c[2], c[1]]; for (const v of order) out.push(...v.p, ...v.t, ...v.n); };
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const [u, v] = [(k + 1) % 3, (k + 2) % 3], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const q = [0, 0, 0]; q[k] = s; q[u] = a; q[v] = b; return corner(q, k); }); put(c[0], c[1], c[2]); put(c[0], c[2], c[3]); }
  for (let k = 0; k < 3; k++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const [u, v] = [(k + 1) % 3, (k + 2) % 3], s = (e) => { const q = [0, 0, 0]; q[k] = e; q[u] = a; q[v] = b; return q; }; const c = [corner(s(-1), u), corner(s(1), u), corner(s(1), v), corner(s(-1), v)]; put(c[0], c[1], c[2]); put(c[0], c[2], c[3]); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) put(corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2));
  return out;
}
// A mesh made in metres, brought into the unit box of the size it was made at.
function fit(list, [w, h, d]) { const out = list.slice(); for (let i = 0; i < out.length; i += CORNER) { out[i] /= w; out[i + 1] /= h; out[i + 2] /= d; const n = unit([out[i + 7] * w, out[i + 8] * h, out[i + 9] * d]); out[i + 7] = n[0]; out[i + 8] = n[1]; out[i + 9] = n[2]; } return out; }
const dice = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; };

// A limb of wood from a to b, thinner at the end.
function stick(out, a, b, ra, rb, sides, t) {
  const d = unit(sub(b, a)), u = unit(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)), v = cross(d, u), p = (c, r, x) => [0, 1, 2].map((i) => c[i] + r * (u[i] * Math.cos(x) + v[i] * Math.sin(x))), n = (x) => [0, 1, 2].map((i) => u[i] * Math.cos(x) + v[i] * Math.sin(x));
  for (let s = 0; s < sides; s++) { const x = s / sides * Math.PI * 2, y = (s + 1) / sides * Math.PI * 2; quad(out, p(a, ra, x), p(a, ra, y), p(b, rb, y), p(b, rb, x), n(x), n(y), n(y), n(x), t); }
}
// A card with a spray of leaves on it, facing roughly out of the crown. Its normals are the crown's,
// so the tree is lit as one round thing and not as a heap of cards.
function card(out, c, out0, size, r, shade) {
  const f = unit([out0[0] + (r() - 0.5) * 1.5, out0[1] + (r() - 0.5) * 1.5, out0[2] + (r() - 0.5) * 1.5]), u0 = unit(cross(f, Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v0 = cross(f, u0), a = r() * Math.PI * 2, u = [0, 1, 2].map((i) => u0[i] * Math.cos(a) + v0[i] * Math.sin(a)), v = [0, 1, 2].map((i) => v0[i] * Math.cos(a) - u0[i] * Math.sin(a));
  const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ p: [0, 1, 2].map((i) => c[i] + (u[i] * x + v[i] * y) * size), t: [x * 0.5 + 0.5, y * 0.5 + 0.5, shade, 100] }));
  for (const k of [0, 1, 2, 0, 2, 3]) out.push(...q[k].p, ...q[k].t, ...out0);
}
// A broad tree: a trunk that forks, and a crown of leafy clumps. Made 5.2 m wide and 9.4 m tall.
function broadTree(seed, cards, clumps = 11) {
  const out = [], r = dice(seed), W = 5.2, H = 9.4, bark = [0.30, 0.24, 0.19, BARK], fork = 2.7 + r() * 0.5;
  lathe(out, [[0.40, 0], [0.27, 0.35], [0.21, 1.2], [0.18, fork]], 9, bark);
  const heads = [];
  for (let i = 0; i < clumps; i++) { const a = i * 2.399 + r() * 0.7, k = i / (clumps - 1), y = 3.6 + k * 4.4 + (r() - 0.5) * 0.5, reach = (i === clumps - 1 ? 0.15 : 1.35 * Math.sin(Math.PI * (0.22 + 0.62 * k)) + 0.25) * (0.85 + r() * 0.35); heads.push([Math.cos(a) * reach, y, Math.sin(a) * reach, 0.95 + r() * 0.45]); }
  for (const h of heads) { const m = [h[0] * 0.35, fork + (h[1] - fork) * 0.45, h[2] * 0.35]; stick(out, [0, fork - 0.15, 0], m, 0.12, 0.07, 5, bark); stick(out, m, [h[0], h[1], h[2]], 0.07, 0.02, 4, bark); }
  for (let i = 0; i < cards; i++) {
    const h = heads[i % heads.length], u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), d = [s * Math.cos(a), u, s * Math.sin(a)], k = 0.55 + 0.45 * Math.cbrt(r()), c = [h[0] + d[0] * h[3] * k, h[1] + d[1] * h[3] * k * 0.82, h[2] + d[2] * h[3] * k];
    const n = unit([c[0] * 0.55 + d[0] * 0.8, (c[1] - 5.6) * 0.5 + d[1] * 0.9 + 0.25, c[2] * 0.55 + d[2] * 0.8]), deep = Math.min(1, Math.hypot(c[0], (c[1] - 5.8) * 0.7, c[2]) / 2.3);
    card(out, c, n, 0.42 + r() * 0.22, r, (0.42 + 0.62 * deep) * (0.85 + r() * 0.3));
  }
  return fit(out, [W, H, W]);
}
// A clipped hedge or a planter's green: leaf cards over a box of green.
function bush(cards) {
  const out = [], r = dice(77);
  for (let i = 0; i < cards; i++) { const f = i % 5, a = r() - 0.5, b = r() - 0.5, n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]][f], c = f < 2 ? [n[0] * 0.47, b + 0.5, a] : f === 2 ? [a, 0.96, b] : [a, b + 0.5, n[2] * 0.47]; card(out, c, unit([n[0] + a * 0.7, n[1] + 0.35, n[2] + b * 0.7]), 0.13, r, 0.55 + 0.5 * c[1]); }
  return out;
}
// Blades of grass: a square metre or so of them, each a bent strip.
function turf(blades) {
  const out = [], r = dice(5);
  for (let i = 0; i < blades; i++) { const x = r() - 0.5, z = r() - 0.5, a = r() * Math.PI * 2, w = 0.006 + r() * 0.006, h = 0.45 + r() * 0.55, lean = 0.05 + r() * 0.12, dx = Math.cos(a), dz = Math.sin(a), tone = 0.7 + r() * 0.6, n = unit([-dz * 0.35 + (r() - 0.5) * 0.4, 1, dx * 0.35 + (r() - 0.5) * 0.4]), P = (y, s) => { const b = lean * y * y; return [x - dz * b + dx * w * s * (1 - y * 0.75), y * h, z + dx * b + dz * w * s * (1 - y * 0.75)]; }, V = (y, s) => out.push(...P(y, s), s, y, tone, 101, ...n);
    for (const [y0, y1] of [[0, 0.5], [0.5, 0.85]]) { V(y0, -1); V(y0, 1); V(y1, 1); V(y0, -1); V(y1, 1); V(y1, -1); } V(0.85, -1); V(0.85, 1); V(1, 0); }
  return out;
}

// ---- vehicles ------------------------------------------------------------------------------------------
// Skins a row of cross-sections with a smooth surface. Each section is a list of points [x, y] for the
// right half from the bottom to the middle of the top; the left half mirrors it.
function hull(out, sections, t, crease = 0.72) {
  const full = sections.map(({ z, half }) => [...half.map(([x, y]) => [x, y, z]), ...half.slice().reverse().map(([x, y]) => [-x, y, z])]), m = full[0].length, faces = [], normals = new Map();
  for (let i = 0; i + 1 < full.length; i++) for (let j = 0; j + 1 < m; j++) { const a = full[i][j], b = full[i][j + 1], c = full[i + 1][j + 1], d = full[i + 1][j]; const g = cross(sub(b, d), sub(c, a)), n = unit(g); if (Math.hypot(...g) < 1e-9) continue; faces.push([[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j], n]); }
  for (const f of faces) for (const k of f.slice(0, 4)) { const key = k.join(); if (!normals.has(key)) normals.set(key, []); normals.get(key).push(f[4]); }
  const soft = (k, n) => { const s = [0, 0, 0]; for (const v of normals.get(k.join())) if (v[0] * n[0] + v[1] * n[1] + v[2] * n[2] > crease) { s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; } return unit(s); };
  for (const [a, b, c, d, n] of faces) { const P = ([i, j]) => full[i][j]; quad(out, P(a), P(b), P(c), P(d), soft(a, n), soft(b, n), soft(c, n), soft(d, n), typeof t === 'function' ? t(a[0], a[1]) : t); }
  for (const [e, s] of [[0, -1], [full.length - 1, 1]]) { const ring = full[e], n = [0, 0, s], mid = [0, ring.reduce((v, p) => v + p[1], 0) / m, ring[0][2]]; for (let j = 0; j < m; j++) { const a = ring[j], b = ring[(j + 1) % m]; if (s < 0) tri(out, mid, b, a, n, n, n, typeof t === 'function' ? t(e, -1) : t); else tri(out, mid, a, b, n, n, n, typeof t === 'function' ? t(e - 1, -1) : t); } }
}
function wheel(out, x, y, z, R, w) {
  const side = Math.sign(x), T = [0.02, 0.02, 0.022, RUBBER], M = [0.62, 0.63, 0.65, CHROME], n = 20, p = (r, a, o) => [x + o * side, y + r * Math.sin(a), z + r * Math.cos(a)];
  for (let s = 0; s < n; s++) { const a = s / n * Math.PI * 2, b = (s + 1) / n * Math.PI * 2, na = [0, Math.sin(a), Math.cos(a)], nb = [0, Math.sin(b), Math.cos(b)], sx = [side, 0, 0], F = (A, B, C, D, na1, nb1, nc1, nd1, t) => (side > 0 ? quad(out, A, B, C, D, na1, nb1, nc1, nd1, t) : quad(out, D, C, B, A, nd1, nc1, nb1, na1, t));
    F(p(R, a, w / 2 - 0.03), p(R, b, w / 2 - 0.03), p(R, b, -w / 2), p(R, a, -w / 2), na, nb, nb, na, T); const mix = (v) => unit([side, v[1] * 0.8, v[2] * 0.8]);
    F(p(R * 0.92, a, w / 2), p(R * 0.92, b, w / 2), p(R, b, w / 2 - 0.03), p(R, a, w / 2 - 0.03), sx, sx, mix(nb), mix(na), T); F(p(R * 0.66, a, w / 2 - 0.005), p(R * 0.66, b, w / 2 - 0.005), p(R * 0.92, b, w / 2), p(R * 0.92, a, w / 2), sx, sx, sx, sx, T);
    const spoke = s % 4 < 2; F(p(R * 0.16, a, w / 2 - (spoke ? 0.015 : 0.06)), p(R * 0.16, b, w / 2 - (spoke ? 0.015 : 0.06)), p(R * 0.66, b, w / 2 - (spoke ? 0.02 : 0.07)), p(R * 0.66, a, w / 2 - (spoke ? 0.02 : 0.07)), sx, sx, sx, sx, spoke ? M : [0.03, 0.03, 0.035, DARK]); F(p(0, a, w / 2), p(0, b, w / 2), p(R * 0.16, b, w / 2 - 0.01), p(R * 0.16, a, w / 2 - 0.01), sx, sx, sx, sx, M); }
}
// A small lit or dark plate on the outside of a vehicle.
const plate = (out, x0, x1, y0, y1, z, s, t) => (s > 0 ? flat(out, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], t) : flat(out, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], t));
function arch(out, x, z, R) { const n = 14, side = Math.sign(x), t = [0.012, 0.012, 0.014, DARK]; for (let s = 0; s < n; s++) { const a = s / n * Math.PI, b = (s + 1) / n * Math.PI, c = [x, 0.33, z], p = (v) => [x, 0.33 + R * Math.sin(v), z + R * Math.cos(v)]; if (side > 0) tri(out, c, p(b), p(a), [1, 0, 0], [1, 0, 0], [1, 0, 0], t); else tri(out, c, p(a), p(b), [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], t); } }
function car() {
  const out = [], L = 4.2, belt = (z) => 0.84 + 0.05 * Math.cos((z + 0.3) * 0.9) - (z > 1.2 ? (z - 1.2) * 0.16 : 0) - (z < -1.6 ? (-1.6 - z) * 0.12 : 0), wide = (z) => 0.90 - 0.10 * Math.pow(Math.abs(z) / 2.1, 5), low = (z) => 0.20 + (Math.abs(z) > 1.8 ? (Math.abs(z) - 1.8) * 0.22 : 0);
  const zs = [-2.1, -2.06, -1.9, -1.6, -1.2, -0.8, -0.3, 0.2, 0.7, 1.1, 1.5, 1.8, 2.0, 2.07, 2.1];
  hull(out, zs.map((z) => { const w = wide(z) * (Math.abs(z) > 2.08 ? 0.93 : 1), b = belt(z), l = low(z), e = Math.abs(z) > 2.08 ? 0.07 : 0; return { z, half: [[w * 0.80, l + e], [w * 0.97, l + 0.10 + e], [w, l + 0.26], [w * 0.985, b - 0.17], [w * 0.94, b - 0.05 - e], [w * 0.80, b - e], [w * 0.40, b + 0.035 - e], [0, b + 0.045 - e]] }; }), OWN);
  // The cabin: glass all round between slim pillars, and a painted roof.
  const roof = (z) => 1.43 - 0.10 * Math.pow((z + 0.35) / 0.9, 2), cabin = [[-1.72, 0], [-1.05, 1], [-0.35, 1], [0.12, 1], [0.95, 0]].map(([z, up]) => { const b = belt(z) - 0.01, y = up ? roof(z) : b + 0.012, w = wide(z) * 0.86, k = up ? 0.72 : 0.99; return { z, half: [[w, b], [w * (k + 0.10 * up), b + (y - b) * 0.55], [w * k, y - 0.07 * up], [w * (k - 0.10), y - 0.012 * up], [w * 0.35, y + 0.012 * up], [0, y + 0.018 * up]] }; });
  hull(out, cabin, (i, j) => { const top = j >= 3 && j <= 7; return top && i >= 1 && i <= 2 ? OWN : [0.02, 0.025, 0.03, GLASS]; }, 0.6);
  for (const s of [-1, 1]) for (const [z, z2] of [[-1.05, -1.0], [-0.33, -0.27], [0.12, 0.16]]) { const P = (zz, y, o) => { const b = belt(zz), w = wide(zz) * 0.86, r = roof(zz), f = (y - b) / (r - b); return [s * (w * (1 - 0.28 * f) + o), y, zz]; }; const a = P(z, belt(z), 0.008), b = P(z2, belt(z2), 0.008), c = P(z2, roof(z2) - 0.06, 0.02), d = P(z, roof(z) - 0.06, 0.02); if (s > 0) flat(out, b, a, d, c, OWN); else flat(out, a, b, c, d, OWN); }
  for (const s of [-1, 1]) {
    plate(out, s > 0 ? 0.50 : -0.82, s > 0 ? 0.82 : -0.50, 0.55, 0.67, 2.112, 1, [1, 0.96, 0.86, LAMP]); plate(out, s > 0 ? 0.50 : -0.82, s > 0 ? 0.82 : -0.50, 0.62, 0.74, -2.112, -1, [0.95, 0.06, 0.04, LAMP]);
    flat(out, ...(s > 0 ? [[0.86, 0.86, 0.72], [1.0, 0.86, 0.66], [1.0, 0.98, 0.66], [0.86, 0.98, 0.72]] : [[-1.0, 0.86, 0.66], [-0.86, 0.86, 0.72], [-0.86, 0.98, 0.72], [-1.0, 0.98, 0.66]]).map((p) => p), OWN); flat(out, ...(s > 0 ? [[1.0, 0.86, 0.60], [0.86, 0.86, 0.64], [0.86, 0.98, 0.64], [1.0, 0.98, 0.60]] : [[-0.86, 0.86, 0.64], [-1.0, 0.86, 0.60], [-1.0, 0.98, 0.60], [-0.86, 0.98, 0.64]]), [0.4, 0.42, 0.45, CHROME]);
    for (const z of [1.3, -1.3]) { arch(out, s * 0.906, z, 0.37); wheel(out, s * 0.81, 0.32, z, 0.32, 0.22); }
    for (const z of [0.35, -0.55]) flat(out, ...(s > 0 ? [[0.905, 0.70, z], [0.905, 0.70, z - 0.16], [0.905, 0.73, z - 0.16], [0.905, 0.73, z]] : [[-0.905, 0.70, z - 0.16], [-0.905, 0.70, z], [-0.905, 0.73, z], [-0.905, 0.73, z - 0.16]]), [0.5, 0.5, 0.52, CHROME]);
  }
  plate(out, -0.46, 0.46, 0.42, 0.60, 2.112, 1, [0.015, 0.015, 0.018, DARK]); plate(out, -0.62, 0.62, 0.27, 0.36, 2.112, 1, [0.02, 0.02, 0.022, DARK]); plate(out, -0.26, 0.26, 0.44, 0.55, -2.114, -1, [0.72, 0.72, 0.66, 0]); plate(out, -0.7, 0.7, 0.26, 0.36, -2.112, -1, [0.02, 0.02, 0.022, DARK]);
  return fit(out, [1.8, 1.5, L]);
}
// A long vehicle with rounded shoulders and a band of glass: a bus, a van, a carriage.
function coach([W, H, L], { base, sill, glass, nose = 0.5, wheels = [], R = 0.45, bars = 0, front = true, rails = false }) {
  const out = [], w = W / 2 - 0.01, zs = [-L / 2 + 0.02, -L / 2 + 0.10, -L / 2 + 0.35, 0, L / 2 - nose, L / 2 - nose * 0.35, L / 2 - 0.02];
  hull(out, zs.map((z, i) => { const e = i === 0 || i === 6 ? 0.12 : i === 1 || i === 5 ? 0.035 : 0, k = w - e; return { z, half: [[k * 0.9, base + e], [k, base + 0.12 + e], [k, sill], [k, glass], [k, H - 0.28], [k * 0.94, H - 0.10 - e * 0.5], [k * 0.78, H - 0.02 - e], [0, H - e]] }; }), OWN);
  const n = Math.max(2, Math.round((L - 1.2) / 1.5)), z0 = -L / 2 + 0.55, step = (L - 1.1) / n, G = [0.015, 0.02, 0.025, GLASS];
  for (const s of [-1, 1]) { for (let i = 0; i < n; i++) { const a = z0 + i * step + 0.05, b = z0 + (i + 1) * step - 0.05, x = s * (w + 0.006); if (s > 0) flat(out, [x, sill, b], [x, sill, a], [x, glass, a], [x, glass, b], G); else flat(out, [x, sill, a], [x, sill, b], [x, glass, b], [x, glass, a], G); }
    for (const z of wheels) { if (z > -L / 2) { arch(out, s * (w + 0.004), z, R * 1.16); wheel(out, s * (w - 0.10), R, z, R, 0.26); } } }
  if (front) { plate(out, -w * 0.88, w * 0.88, sill - 0.12, glass + 0.06, L / 2 - 0.005, 1, G); plate(out, -w * 0.8, w * 0.8, sill, glass, -L / 2 + 0.005, -1, G); for (const s of [-1, 1]) { plate(out, s > 0 ? w * 0.55 : -w * 0.9, s > 0 ? w * 0.9 : -w * 0.55, base + 0.22, base + 0.38, L / 2 - 0.004, 1, [1, 0.96, 0.88, LAMP]); plate(out, s > 0 ? w * 0.62 : -w * 0.9, s > 0 ? w * 0.9 : -w * 0.62, base + 0.24, base + 0.38, -L / 2 + 0.004, -1, [0.95, 0.06, 0.04, LAMP]); } plate(out, -w * 0.5, w * 0.5, H - 0.42, H - 0.20, L / 2 - 0.003, 1, [1, 0.62, 0.16, LAMP]); }
  if (rails) for (const z of [-L * 0.36, L * 0.36]) for (const s of [-1, 1]) for (const o of [-0.7, 0.7]) wheel(out, s * w * 0.72, 0.36, z + o, 0.36, 0.12);
  for (let i = 0; i < bars; i++) { const z = -L * 0.3 + i * L * 0.6 / Math.max(1, bars - 1), y = H, a = [[-0.6, z - 0.7], [0.6, z - 0.7], [0.6, z + 0.7], [-0.6, z + 0.7]]; flat(out, [a[3][0], y + 0.16, a[3][1]], [a[2][0], y + 0.16, a[2][1]], [a[1][0], y + 0.16, a[1][1]], [a[0][0], y + 0.16, a[0][1]], [0.55, 0.56, 0.57, 5]); for (let k = 0; k < 4; k++) { const p = a[k], q = a[(k + 1) % 4]; flat(out, [q[0], y - 0.03, q[1]], [p[0], y - 0.03, p[1]], [p[0], y + 0.16, p[1]], [q[0], y + 0.16, q[1]], [0.5, 0.51, 0.52, 5]); } }
  return fit(out, [W, H, L]);
}

// ---- street and people -----------------------------------------------------------------------------------
function streetlamp() {
  const out = [], D = [0.045, 0.048, 0.052, DARK];
  lathe(out, [[0.20, 0], [0.20, 0.06], [0.14, 0.10], [0.12, 0.42], [0.085, 0.50], [0.07, 2.6], [0.055, 4.95], [0.075, 5.0], [0.075, 5.06], [0.05, 5.10]], 12, D); lathe(out, [[0.05, 5.08], [0.24, 5.13], [0.27, 5.17]], 14, D); lathe(out, [[0.255, 5.17], [0.235, 5.42], [0.0, 5.42]], 14, [1, 0.90, 0.72, LAMP]); lathe(out, [[0.31, 5.42], [0.29, 5.47], [0.14, 5.56], [0.03, 5.58], [0, 5.6]], 14, D); lathe(out, [[0.0, 5.41], [0.31, 5.42]].reverse(), 14, D);
  return fit(out, [0.7, 5.6, 0.7]);
}
// A rounded length of arm or leg, hung from its top: y = 1 is the shoulder or the hip.
function limb(profile, sides, more = null) { const out = []; lathe(out, profile, sides); more?.(out); return out; }
function body(rows, sides, t = OWN) { // rows: [y, half width, half depth, forward]
  const out = [], P = (i, a) => { const [y, w, d, f = 0] = rows[i], c = Math.cos(a), s = Math.sin(a), e = 0.72; return [w * Math.sign(c) * Math.pow(Math.abs(c), e), y, -d * Math.sign(s) * Math.pow(Math.abs(s), e) + f]; };
  const N = (i, a) => { const u = sub(P(i, a + 0.05), P(i, a - 0.05)), j = Math.min(rows.length - 1, i + 1), k = Math.max(0, i - 1), v = sub(P(j, a), P(k, a)); return unit(cross(u, v)); };
  for (let s = 0; s < sides; s++) { const a = s / sides * Math.PI * 2, b = (s + 1) / sides * Math.PI * 2; for (let i = 0; i + 1 < rows.length; i++) quad(out, P(i, a), P(i, b), P(i + 1, b), P(i + 1, a), N(i, a), N(i, b), N(i + 1, b), N(i + 1, a), t); }
  return out;
}
function head() {
  const out = body([[0, 0.17, 0.17, -0.02], [0.10, 0.20, 0.20, -0.02], [0.16, 0.24, 0.27, -0.04], [0.24, 0.33, 0.38, -0.05], [0.38, 0.40, 0.44, -0.02], [0.55, 0.43, 0.46, 0], [0.72, 0.43, 0.47, 0.02], [0.86, 0.38, 0.42, 0.03], [0.95, 0.27, 0.30, 0.03], [1.0, 0.001, 0.001, 0.03]], 16);
  const ball = (x, y, z, r, t) => lathe(out, [[0.001, -r], [r * 0.7, -r * 0.7], [r, 0], [r * 0.7, r * 0.7], [0.001, r]], 8, t, [x, y, z]);
  for (const s of [-1, 1]) { ball(s * 0.16, 0.52, -0.40, 0.060, [0.92, 0.91, 0.88, 0]); ball(s * 0.16, 0.52, -0.435, 0.032, [0.05, 0.04, 0.035, 0]); ball(s * 0.43, 0.48, 0.02, 0.075, OWN); flat(out, ...[[s * 0.16 + 0.085, 0.605, -0.468], [s * 0.16 - 0.085, 0.605, -0.468], [s * 0.16 - 0.08, 0.632, -0.462], [s * 0.16 + 0.08, 0.632, -0.462]], [0.10, 0.075, 0.06, 0]); }
  stick(out, [0, 0.54, -0.44], [0, 0.42, -0.53], 0.035, 0.055, 6, OWN); flat(out, [0.10, 0.285, -0.430], [-0.10, 0.285, -0.430], [-0.10, 0.315, -0.436], [0.10, 0.315, -0.436], [0.42, 0.20, 0.17, SKIN]);
  return out;
}
const hair = () => body([[0.36, 0.44, 0.30, 0.20], [0.52, 0.465, 0.36, 0.15], [0.66, 0.475, 0.44, 0.08], [0.78, 0.465, 0.485, 0.03], [0.90, 0.41, 0.45, 0.03], [1.0, 0.29, 0.33, 0.03], [1.055, 0.001, 0.001, 0.03]], 16);

// The shapes in the order the renderer keeps them: the first four are the city's own solids.
export const SHAPES = Object.freeze(['box', 'wedge', 'cyl', 'cone', 'block', 'treeA', 'treeB', 'treeFar', 'bush', 'turf', 'car', 'van', 'bus', 'carriage', 'monorail', 'streetlamp', 'torso', 'leg', 'arm', 'hand', 'head', 'hair', 'round']);
export const FINE = Object.freeze(Object.fromEntries(SHAPES.map((id, i) => [id, i])));
export function makeShapes() {
  const shoe = (out) => { const t = [0.045, 0.04, 0.038, LEATHER], P = (x, y, z) => [x, y, z], h = body([[0, 0.46, 0.60, -0.18], [0.045, 0.48, 0.64, -0.20], [0.09, 0.42, 0.46, -0.06], [0.12, 0.34, 0.34, 0.02]], 10, t); for (const v of h) out.push(v); void P; };
  const made = {
    box: plain(UNIT_MESHES.box), wedge: plain(UNIT_MESHES.wedge), cyl: column(24), cone: spire(18), block: bevelled(),
    treeA: broadTree(11, 520), treeB: broadTree(4242, 480, 9), treeFar: broadTree(11, 90, 8), bush: bush(150), turf: turf(34), car: car(),
    van: coach([2, 2.4, 5.4], { base: 0.3, sill: 1.35, glass: 1.95, nose: 1.0, wheels: [1.75, -1.7], R: 0.36 }), bus: coach([2.64, 3.2, 11.04], { base: 0.32, sill: 1.25, glass: 2.45, nose: 0.4, wheels: [3.6, -3.4], R: 0.48, bars: 2 }),
    carriage: coach([3.06, 3.8, 18.04], { base: 0.62, sill: 1.7, glass: 2.8, nose: 0.5, bars: 3, rails: true }), monorail: coach([2.84, 3.2, 12.04], { base: 0.75, sill: 1.6, glass: 2.65, nose: 1.6 }),
    streetlamp: streetlamp(),
    torso: body([[-0.03, 0.001, 0.001], [-0.02, 0.33, 0.38], [0.03, 0.355, 0.42], [0.10, 0.345, 0.41], [0.24, 0.305, 0.36], [0.40, 0.30, 0.35], [0.58, 0.345, 0.40, -0.02], [0.74, 0.40, 0.42, -0.03], [0.84, 0.435, 0.38, -0.01], [0.895, 0.40, 0.33], [0.945, 0.27, 0.26], [0.985, 0.155, 0.21], [1.02, 0.13, 0.18], [1.03, 0.001, 0.001]], 20),
    leg: limb([[0.001, 0.10], [0.30, 0.10], [0.36, 0.30], [0.33, 0.44], [0.37, 0.52], [0.44, 0.72], [0.48, 0.90], [0.44, 0.98], [0.001, 1.02]], 12, shoe), arm: limb([[0.001, 0.10], [0.28, 0.10], [0.33, 0.28], [0.37, 0.46], [0.36, 0.52], [0.43, 0.72], [0.47, 0.84], [0.44, 0.92], [0.33, 0.985], [0.15, 1.02], [0.001, 1.025]], 14),
    hand: limb([[0.001, -0.045], [0.17, -0.035], [0.27, 0.0], [0.31, 0.045], [0.25, 0.09], [0.23, 0.13]], 10), head: head(), hair: hair(),
    round: lathe([], [[0.001, 0], [0.19, 0.04], [0.35, 0.15], [0.46, 0.31], [0.5, 0.5], [0.46, 0.69], [0.35, 0.85], [0.19, 0.96], [0.001, 1]], 18),
  };
  return SHAPES.map((id) => new Float32Array(made[id]));
}
