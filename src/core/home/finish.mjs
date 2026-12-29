// The patterns of the walls and the floor and the scene outside a window, as flat rectangles both
// views draw: [u, v, su, sv, colour, glow]. u and v are the lower left corner in metres, u along the
// surface and v up it (or, for a floor, towards the near wall). Pure: the same finish gives the same list.
export const tone = (hex, k) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.max(0, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
// A small number that is always the same for the same place, 0 to 1.
export const grain = (i, j = 0, k = 0) => { const s = Math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

// A list being painted. put() paints a rectangle over what is there: older rectangles are cut back
// around it, so none ever overlap. Whatever lies outside the area is cut off.
const EPS = 1e-6;
function canvas(W, H, glow = false) {
  let list = [];
  const put = (u, v, su, sv, colour, lit = glow) => {
    const x0 = Math.max(0, u), y0 = Math.max(0, v), x1 = Math.min(W, u + su), y1 = Math.min(H, v + sv);
    if (x1 - x0 < EPS || y1 - y0 < EPS) return;
    const next = [];
    for (const r of list) {
      const [a, b, c, d, hex, g] = r;
      if (a >= x1 - EPS || a + c <= x0 + EPS || b >= y1 - EPS || b + d <= y0 + EPS) { next.push(r); continue; }
      const low = Math.max(b, y0), high = Math.min(b + d, y1);
      if (y0 - b > EPS) next.push([a, b, c, y0 - b, hex, g]);
      if (b + d - y1 > EPS) next.push([a, y1, c, b + d - y1, hex, g]);
      if (x0 - a > EPS) next.push([a, low, x0 - a, high - low, hex, g]);
      if (a + c - x1 > EPS) next.push([x1, low, a + c - x1, high - low, hex, g]);
    }
    next.push([x0, y0, x1 - x0, y1 - y0, colour, lit]);
    list = next;
  };
  return { put, list: () => list };
}
// Rows or columns of about `step` metres that fill a length exactly: [start, size, number].
const bands = (length, step) => { const n = Math.max(1, Math.ceil(length / step - EPS)), s = length / n; return Array.from({ length: n }, (_, i) => [i * s, s, i]); };
// A plain area as cells of at most `step` metres, added to a list.
function cells(out, u, v, su, sv, colour, step = 1, glow = false) {
  if (su < EPS || sv < EPS) return;
  for (const [x, w, i] of bands(su, step)) for (const [y, h, j] of bands(sv, step)) out.push([u + x, v + y, w, h, typeof colour === 'function' ? colour(i, j) : colour, glow]);
}
// A tile with a middle of another colour: four strips around it and the middle, none overlapping.
function framed(out, u, v, w, h, m, outer, inner) {
  out.push([u, v, w, m, outer, false], [u, v + h - m, w, m, outer, false], [u, v + m, m, h - 2 * m, outer, false], [u + w - m, v + m, m, h - 2 * m, outer, false], [u + m, v + m, w - 2 * m, h - 2 * m, inner, false]);
}
// Cut to the area, for patterns that run off the edge.
const clip = (list, W, H) => list.flatMap(([u, v, su, sv, c, g]) => { const x0 = Math.max(0, u), y0 = Math.max(0, v), x1 = Math.min(W, u + su), y1 = Math.min(H, v + sv); return x1 - x0 > EPS && y1 - y0 > EPS ? [[x0, y0, x1 - x0, y1 - y0, c, g]] : []; });
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

// ---- walls ----------------------------------------------------------------------------------------
const WALL = {
  paint: (o, L, H, a, b) => { cells(o, 0, 0, L, 0.3, b); cells(o, 0, 0.3, L, H - 0.3, (i, j) => tone(a, 0.98 + 0.04 * grain(i, j))); },
  stripes: (o, L, H, a, b) => { for (const [x, w, i] of bands(L, 0.35)) cells(o, x, 0, w, H, i % 2 ? b : a); },
  wainscot: (o, L, H, a, b) => {
    cells(o, 0, 1.12, L, H - 1.12, a); cells(o, 0, 1.02, L, 0.1, tone(b, 1.3)); cells(o, 0, 0, L, 0.14, tone(b, 0.75));
    for (const [x, w] of bands(L, 0.5)) o.push([x, 0.14, 0.07, 0.88, tone(b, 0.8), false], [x + 0.07, 0.14, w - 0.07, 0.88, b, false]);
  },
  brick: (o, L, H, a, b) => {
    for (const [y, h, j] of bands(H, 0.4)) {
      cells(o, 0, y, L, 0.045, b);
      for (let x = j % 2 ? -0.37 : 0, i = 0; x < L; x += 0.75, i++) o.push([x, y + 0.045, 0.75, h - 0.045, tone(a, [0.86, 1.08, 0.96][(i + j) % 3] + 0.06 * grain(i, j)), false]);
    }
  },
  tiles: (o, L, H, a, b) => {
    const top = Math.min(H, 2.0);
    for (const [x, w, i] of bands(L, 0.5)) for (const [y, h, j] of bands(top, 0.5)) o.push([x, y, w, 0.03, b, false], [x, y + 0.03, 0.03, h - 0.03, b, false], [x + 0.03, y + 0.03, w - 0.03, h - 0.03, tone(a, 0.95 + 0.1 * grain(i, j)), false]);
    if (H > top) cells(o, 0, top, L, H - top, b);
  },
  boards: (o, L, H, a, b) => { for (const [x, w, i] of bands(L, 0.35)) { cells(o, x, 0, 0.025, H, tone(b, 0.7)); cells(o, x + 0.025, 0, w - 0.025, H, (_, j) => tone(grain(i, 3) > 0.5 ? a : b, 0.92 + 0.16 * grain(i, j))); } },
  metal: (o, L, H, a, b) => { for (const [x, w, i] of bands(L, 1)) for (const [y, h, j] of bands(H, 1)) framed(o, x, y, w, h, 0.06, b, tone(a, (i + j) % 2 ? 1.08 : 0.96)); },
  dots: (o, L, H, a, b) => {
    for (const [y, h, j] of bands(H, 0.7)) {
      cells(o, 0, y, L, h - 0.11, a);
      for (const [x, w] of bands(L, 1)) { const u = x + (j % 2 ? w - 0.3 : 0.2); o.push([x, y + h - 0.11, u - x, 0.11, a, false], [u, y + h - 0.11, 0.11, 0.11, b, false], [u + 0.11, y + h - 0.11, x + w - u - 0.11, 0.11, a, false]); }
    }
  },
  stars: (o, L, H, a, b) => {
    for (const [x, w, i] of bands(L, 1)) for (const [y, h, j] of bands(H, 0.9)) {
      if (grain(i, j, 5) < 0.3) { cells(o, x, y, w, h, a); continue; }
      const s = grain(i, j, 2) > 0.8 ? 0.09 : 0.045, u = x + 0.05 + grain(i, j) * (w - 0.2), v = y + 0.05 + grain(i, j, 1) * (h - 0.2);
      o.push([x, y, w, v - y, a, false], [x, v + s, w, y + h - v - s, a, false], [x, v, u - x, s, a, false], [u + s, v, x + w - u - s, s, a, false], [u, v, s, s, b, true]);
    }
  },
  sunset: (o, L, H, a, b) => {
    let y = 0;
    for (const [part, k] of [[0.3, 0], [0.07, 0.55], [0.07, 1], [0.07, 0.75], [0.09, 0.5], [0.12, 0.3], [0.28, 0.1]]) {
      const h = part * H, c = k === 0 ? tone(b, 0.8) : mix(b, a, k === 1 ? 1 : k);
      cells(o, 0, y, L, h, c); y += h;
    }
  },
  diamonds: (o, L, H, a, b) => {
    const cy = Math.min(H / 2, 1.15), rows = [[-0.2, 0.1], [-0.1, 0.22], [0, 0.34], [0.1, 0.22], [0.2, 0.1]];
    cells(o, 0, 0, L, cy - 0.25, a); cells(o, 0, cy + 0.25, L, H - cy - 0.25, a);
    for (const [x, w] of bands(L, 0.7)) for (const [dy, dw] of rows) { const u = x + (w - dw) / 2, v = cy + dy - 0.05; o.push([x, v, u - x, 0.1, a, false], [u, v, dw, 0.1, b, false], [u + dw, v, x + w - u - dw, 0.1, a, false]); }
  },
  concrete: (o, L, H, a, b) => { for (const [x, w, i] of bands(L, 1)) for (const [y, h, j] of bands(H, 0.9)) framed(o, x, y, w, h, 0.02, b, tone(a, 0.93 + 0.14 * grain(i, j))); },
};

// ---- floors ---------------------------------------------------------------------------------------
const FLOOR = {
  planks: (o, W, D, a, b) => {
    for (const [x, w, i] of bands(W, 0.25)) for (let z = -grain(i) * 0.95, j = 0; z < D; z += 0.95, j++) o.push([x, z, w, 0.95, tone(grain(i, j) > 0.5 ? a : b, 0.93 + 0.14 * grain(i, j, 1)), false]);
  },
  parquet: (o, W, D, a, b) => {
    for (const [x, w, i] of bands(W, 0.72)) for (const [z, d, j] of bands(D, 0.72)) for (let k = 0; k < 3; k++) {
      const c = tone((i + j) % 2 ? a : b, [1.08, 0.92, 1][k]);
      o.push((i + j) % 2 ? [x + k * w / 3, z, w / 3, d, c, false] : [x, z + k * d / 3, w, d / 3, c, false]);
    }
  },
  checker: (o, W, D, a, b) => { for (const [x, w, i] of bands(W, 0.5)) for (const [z, d, j] of bands(D, 0.5)) o.push([x, z, w, d, tone((i + j) % 2 ? a : b, 0.97 + 0.06 * grain(i, j)), false]); },
  mall: (o, W, D, a, b) => { for (const [x, w, i] of bands(W, 0.8)) for (const [z, d, j] of bands(D, 0.8)) o.push([x, z, w, 0.025, b, false], [x, z + 0.025, 0.025, d - 0.025, b, false], [x + 0.025, z + 0.025, w - 0.025, d - 0.025, tone(a, 0.93 + 0.12 * grain(i, j)), false]); },
  carpet: (o, W, D, a, b) => { for (const [x, w, i] of bands(W, 0.45)) for (const [z, d, j] of bands(D, 0.45)) o.push([x, z, w, d, tone(grain(i, j) > 0.62 ? b : a, 0.96 + 0.08 * grain(i, j, 1)), false]); },
  confetti: (o, W, D, a, b) => {
    const inks = [b, '#3fb5c4', '#f2c14e', '#7a3fa0'];
    for (const [x, w, i] of bands(W, 0.8)) for (const [z, d, j] of bands(D, 0.8)) {
      const su = grain(i, j, 3) > 0.5 ? 0.3 : 0.1, sv = su > 0.2 ? 0.08 : 0.3, u = x + 0.05 + grain(i, j) * (w - 0.4), v = z + 0.05 + grain(i, j, 1) * (d - 0.4);
      o.push([x, z, w, v - z, a, false], [x, v + sv, w, z + d - v - sv, a, false], [x, v, u - x, sv, a, false], [u + su, v, x + w - u - su, sv, a, false], [u, v, su, sv, inks[Math.floor(grain(i, j, 2) * 4)], false]);
    }
  },
  deck: (o, W, D, a, b) => {
    for (const [x, w, i] of bands(W, 1)) for (const [z, d, j] of bands(D, 1)) {
      framed(o, x, z, w, d, 0.04, b, tone(a, (i + j) % 2 ? 1.06 : 0.96));
    }
  },
  mats: (o, W, D, a, b) => {
    for (const [x, w, i] of bands(W, 0.9)) for (let z = i % 2 ? -0.45 : 0, j = 0; z < D; z += 0.9, j++) o.push([x, z, 0.06, 0.9, b, false], [x + 0.06, z, w - 0.06, 0.02, tone(a, 0.7), false], [x + 0.06, z + 0.02, w - 0.06, 0.88, tone(a, 0.95 + 0.1 * grain(i, j)), false]);
  },
  concrete: (o, W, D, a, b) => { for (const [x, w, i] of bands(W, 1)) for (const [z, d, j] of bands(D, 1)) framed(o, x, z, w, d, 0.012, b, tone(a, 0.93 + 0.14 * grain(i, j))); },
  garden: (o, W, D, a, b) => {
    for (const [x, w, i] of bands(W, 0.85)) for (const [z, d, j] of bands(D, 0.85)) framed(o, x, z, w, d, 0.05 + 0.04 * grain(i, j, 2), tone(b, 0.9 + 0.2 * grain(i, j, 1)), tone(a, 0.9 + 0.18 * grain(i, j)));
  },
  terrazzo: (o, W, D, a, b) => {
    const inks = [b, tone(a, 0.7), '#5f7f7a', tone(a, 1.15)];
    for (const [x, w, i] of bands(W, 0.85)) for (const [z, d, j] of bands(D, 0.85)) {
      const s = 0.09, u = x + 0.04 + grain(i, j) * (w - 0.18), v = z + 0.04 + grain(i, j, 1) * (d - 0.18);
      o.push([x, z, w, v - z, a, false], [x, v + s, w, z + d - v - s, a, false], [x, v, u - x, s, a, false], [u + s, v, x + w - u - s, s, a, false], [u, v, s, s, inks[Math.floor(grain(i, j, 2) * 4)], false]);
    }
  },
  border: (o, W, D, a, b) => {
    const m = 0.45, line = 0.12, ring = (at, t, c) => { cells(o, at, at, W - 2 * at, t, c); cells(o, at, D - at - t, W - 2 * at, t, c); cells(o, at, at + t, t, D - 2 * at - 2 * t, c); cells(o, W - at - t, at + t, t, D - 2 * at - 2 * t, c); };
    ring(0, m - line, tone(a, 0.72)); ring(m - line, line, b); cells(o, m, m, W - 2 * m, D - 2 * m, (i, j) => tone(a, (i + j) % 2 ? 1.05 : 0.97));
  },
};
export function wallRects(finish, length, height) {
  const out = [];
  (WALL[finish.id] ?? WALL.paint)(out, length, height, finish.a, finish.b);
  return clip(out, length, height);
}
export function floorRects(finish, w, d) {
  const out = [];
  (FLOOR[finish.id] ?? FLOOR.planks)(out, w, d, finish.a, finish.b);
  return clip(out, w, d);
}

// ---- what lies outside ----------------------------------------------------------------------------
// Each view paints a canvas w by h metres; n(k) gives the same number for the same window every time.
const sky = (put, w, h, colours, from = 0) => colours.forEach((c, i) => put(0, from + i * (h - from) / colours.length, w, (h - from) / colours.length, c));
const VIEW = {
  city: (put, w, h, n) => {
    sky(put, w, h, ['#4a3170', '#232558', '#10163a']);
    put(w * 0.74, h * 0.76, Math.min(w, h) * 0.13, Math.min(w, h) * 0.13, '#f6f0e2');
    for (let i = 0; i < 3; i++) put(w * (0.08 + 0.22 * i + 0.06 * n(i)), h * (0.7 + 0.24 * n(i + 9)), 0.02, 0.02, '#c4bccb');
    const count = Math.max(3, Math.min(5, Math.round(w / 0.32)));
    for (let i = 0; i < count; i++) {
      const bw = w / count, bh = h * (0.22 + 0.4 * n(i + 20));
      put(i * bw, 0, bw * 0.9, bh, i % 2 ? '#0d0b1c' : '#17132c');
      for (let k = 0; k < (i % 2 ? 1 : 2); k++) put(i * bw + bw * (0.15 + 0.38 * ((k + i) % 2)), bh * (0.25 + 0.4 * k + 0.1 * n(i + k)), bw * 0.2, h * 0.04, n(i * 3 + k) > 0.4 ? '#f2c14e' : '#6fe0d0');
    }
  },
  rain: (put, w, h, n) => {
    sky(put, w, h, ['#2c3a52', '#35475f', '#2a374c']);
    for (let i = 0; i < 3; i++) put(w * (0.12 + 0.3 * i), h * (0.08 + 0.2 * n(i)), Math.min(0.1, w * 0.1), Math.min(0.08, h * 0.1), ['#d9953f', '#c367c9', '#6fe0d0', '#f2c14e'][i]);
    const count = Math.max(4, Math.min(8, Math.round(w * 6)));
    for (let i = 0; i < count; i++) put(w * (i + 0.2 + 0.6 * n(i + 4)) / count, h * (0.28 + 0.6 * n(i + 30)), 0.018, h * (0.08 + 0.12 * n(i + 50)), i % 3 ? '#8fb0d0' : '#c8ddf0');
  },
  space: (put, w, h, n) => {
    sky(put, w, h, ['#0d0b1c', '#100e26']);
    for (let i = 0; i < 8; i++) { const s = i % 4 ? 0.018 : 0.032; put(w * n(i), h * n(i + 40), s, s, ['#f6f0e2', '#a8c6f5', '#fae89a'][i % 3]); }
    const r = Math.min(w, h) * 0.3, cx = w * 0.68, cy = h * 0.4;
    [[-1, 0.5, '#8e4560'], [-0.7, 0.8, '#d9644a'], [-0.35, 0.96, '#f48b6a'], [0, 1, '#d9644a'], [0.35, 0.9, '#c2544a'], [0.7, 0.68, '#8e4560']].forEach(([y, k, c]) => put(cx - r * k, cy + r * y, 2 * r * k, r * 0.35, c));
    put(cx - r * 1.5, cy - r * 0.1, r * 3, r * 0.12, '#e8dcc6');
  },
  forest: (put, w, h, n) => {
    sky(put, w, h, ['#f9c5a0', '#c8c8e0', '#8fb8d8']);
    const count = Math.max(3, Math.min(4, Math.round(w / 0.4)));
    for (let i = 0; i < count; i++) put(i * w / count, 0, w / count, h * (0.34 + 0.14 * n(i)), '#5d8a78');
    for (let i = 0; i < count; i++) {
      const c = w / count, x = i * c + c * (0.1 + 0.3 * n(i + 8)), th = h * (0.36 + 0.28 * n(i + 16));
      put(x, 0, c * 0.7, th * 0.4, '#1e3d2f'); put(x + c * 0.1, th * 0.4, c * 0.5, th * 0.3, '#2f6e4a'); put(x + c * 0.23, th * 0.7, c * 0.24, th * 0.3, '#2f6e4a');
    }
    put(0, 0, w, h * 0.09, '#14281f');
  },
  sea: (put, w, h, n) => {
    sky(put, w, h, ['#f48b6a', '#f9c5a0', '#d8b8d8', '#a8c6f5'], h * 0.42);
    put(0, 0, w, h * 0.42, '#1f6f86'); put(0, h * 0.28, w, h * 0.14, '#3f8aa0'); put(0, 0, w, h * 0.12, '#17566a');
    const s = Math.min(w, h) * 0.22, x = w * 0.3;
    put(x, h * 0.42, s, s * 0.6, '#fae89a'); put(x + s * 0.2, h * 0.42 + s * 0.6, s * 0.6, s * 0.3, '#fae89a');
    for (let i = 0; i < 6; i++) put(x - s * 0.3 + s * 1.2 * n(i), h * (0.06 + 0.055 * i), s * (0.25 + 0.3 * n(i + 7)), 0.02, '#f9c5a0');
    put(w * 0.72, h * 0.42, w * 0.14, h * 0.035, '#2b2838'); put(w * 0.78, h * 0.455, 0.02, h * 0.12, '#2b2838'); put(w * 0.795, h * 0.48, w * 0.05, h * 0.07, '#f6f0e2');
  },
  atrium: (put, w, h, n) => {
    sky(put, w, h, ['#3a3048', '#443852']);
    put(0, h * 0.86, w, h * 0.14, '#1d2252'); for (let i = 1; i < 4; i++) put(w * i / 4 - 0.015, h * 0.86, 0.03, h * 0.14, '#8b8499');
    const count = Math.max(2, Math.min(5, Math.round(w / 0.4)));
    for (const [floor, y] of [[0, 0.1], [1, 0.5]]) {
      for (let i = 0; i < count; i++) put(w * (i + 0.14) / count, h * y, w * 0.72 / count, h * 0.24, n(i + floor * 7) > 0.68 ? (floor ? '#6fe0d0' : '#ff8ac0') : '#17132c');
      put(0, h * (y + 0.27), w, h * 0.06, '#8b8499');
    }
    put(0, 0, w, h * 0.07, '#5a5468');
    put(w * 0.44, h * 0.07, w * 0.07, h * 0.1, '#8a6a3a'); put(w * 0.41, h * 0.17, w * 0.13, h * 0.13, '#2f6e4a');
  },
  suburb: (put, w, h, n) => {
    sky(put, w, h, ['#c8e4f8', '#a8d0f4', '#86bcec']);
    put(w * 0.12, h * 0.76, w * 0.24, h * 0.07, '#f6f0e2'); put(w * 0.16, h * 0.83, w * 0.14, h * 0.05, '#f6f0e2');
    put(0, 0, w, h * 0.22, '#7fb85a'); put(0, 0, w, h * 0.06, '#8b8499');
    const count = Math.max(1, Math.min(3, Math.round(w / 0.6)));
    for (let i = 0; i < count; i++) {
      const c = w / count, x = i * c + c * 0.1, wall = ['#f2dcb8', '#f4b8a8', '#c8d8b8'][(i + Math.floor(n(1) * 3)) % 3], hh = h * 0.24;
      put(x, h * 0.16, c * 0.66, hh, wall); put(x - c * 0.03, h * 0.16 + hh, c * 0.72, h * 0.07, '#a8524a'); put(x + c * 0.1, h * 0.23 + hh, c * 0.46, h * 0.07, '#a8524a');
      put(x + c * 0.1, h * 0.16, c * 0.14, hh * 0.6, '#6b4a30'); put(x + c * 0.36, h * 0.16 + hh * 0.4, c * 0.2, hh * 0.35, '#5c82e0');
      put(x + c * 0.74, h * 0.18, c * 0.12, h * 0.18, '#3d8a4e');
    }
  },
};
export function viewRects(view, w, h, seed = 0) {
  const c = canvas(w, h, true);
  (VIEW[view] ?? VIEW.city)(c.put, w, h, (k) => grain(seed, k, 3));
  return c.list();
}
