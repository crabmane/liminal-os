//! The patterns of the walls and the floor, and the scene outside a window, as flat rectangles both
//! views draw (src/core/home/finish.mjs). u and v are the lower left corner in metres, u along the
//! surface and v up it (or, for a floor, towards the near wall). The same finish gives the same list.
use crate::room::{bytes, Face};
use liminal_base::js;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect { pub u: f64, pub v: f64, pub su: f64, pub sv: f64, pub color: u32, pub glow: bool }
fn rect(u: f64, v: f64, su: f64, sv: f64, color: u32) -> Rect { Rect { u, v, su, sv, color, glow: false } }
fn join(c: [f64; 3]) -> u32 { c.iter().fold(0, |n, v| n << 8 | js::round(*v).clamp(0.0, 255.0) as u32) }
pub fn tone(c: u32, k: f64) -> u32 { join(bytes(c).map(|v| v * k)) }
fn mix(a: u32, b: u32, t: f64) -> u32 { let (a, b) = (bytes(a), bytes(b)); join([0, 1, 2].map(|i| a[i] * (1.0 - t) + b[i] * t)) }
/// A small number that is always the same for the same place, 0 to 1.
pub fn grain(i: f64, j: f64, k: f64) -> f64 { let s = (i * 12.9898 + j * 78.233 + k * 37.719).sin() * 43758.5453; s - s.floor() }
const EPS: f64 = 1e-6;

/// Rows or columns of about `step` metres that fill a length exactly: start, size and number.
fn bands(length: f64, step: f64) -> impl Iterator<Item = (f64, f64, f64)> + Clone {
    let n = (length / step - EPS).ceil().max(1.0);
    let s = length / n;
    (0..n as u32).map(move |i| (f64::from(i) * s, s, f64::from(i)))
}
fn odd(i: f64) -> bool { i % 2.0 != 0.0 }
struct Out(Vec<Rect>);
impl Out {
    fn put(&mut self, u: f64, v: f64, su: f64, sv: f64, color: u32) { self.0.push(rect(u, v, su, sv, color)); }
    /// A plain area as cells of at most a metre.
    fn cells(&mut self, u: f64, v: f64, su: f64, sv: f64, color: impl Fn(f64, f64) -> u32) {
        if su < EPS || sv < EPS { return; }
        for (x, w, i) in bands(su, 1.0) { for (y, h, j) in bands(sv, 1.0) { self.put(u + x, v + y, w, h, color(i, j)); } }
    }
    fn area(&mut self, u: f64, v: f64, su: f64, sv: f64, color: u32) { self.cells(u, v, su, sv, |_, _| color); }
    /// A tile with a middle of another colour: four strips around it and the middle, none overlapping.
    fn framed(&mut self, u: f64, v: f64, w: f64, h: f64, m: f64, outer: u32, inner: u32) {
        self.put(u, v, w, m, outer); self.put(u, v + h - m, w, m, outer); self.put(u, v + m, m, h - 2.0 * m, outer); self.put(u + w - m, v + m, m, h - 2.0 * m, outer); self.put(u + m, v + m, w - 2.0 * m, h - 2.0 * m, inner);
    }
    /// A tile with one small mark in it, and the four pieces around the mark.
    #[allow(clippy::too_many_arguments)]
    fn marked(&mut self, (x, y, w, h): (f64, f64, f64, f64), u: f64, v: f64, su: f64, sv: f64, back: u32, mark: u32, glow: bool) {
        self.put(x, y, w, v - y, back); self.put(x, v + sv, w, y + h - v - sv, back); self.put(x, v, u - x, sv, back); self.put(u + su, v, x + w - u - su, sv, back);
        self.0.push(Rect { glow, ..rect(u, v, su, sv, mark) });
    }
    /// Cut to the area, for patterns that run off the edge.
    fn clip(self, w: f64, h: f64) -> Vec<Rect> {
        self.0.into_iter().filter_map(|r| {
            let (x0, y0, x1, y1) = (r.u.max(0.0), r.v.max(0.0), w.min(r.u + r.su), h.min(r.v + r.sv));
            (x1 - x0 > EPS && y1 - y0 > EPS).then_some(Rect { u: x0, v: y0, su: x1 - x0, sv: y1 - y0, ..r })
        }).collect()
    }
}
/// The rectangles of a wall, u from left to right as seen from inside the room.
pub fn wall_rects(f: &Face, l: f64, h: f64) -> Vec<Rect> {
    let mut o = Out(vec![]);
    let (a, b) = (f.a, f.b);
    match f.id.as_str() {
        "stripes" => for (x, w, i) in bands(l, 0.35) { o.area(x, 0.0, w, h, if odd(i) { b } else { a }); },
        "wainscot" => {
            o.area(0.0, 1.12, l, h - 1.12, a); o.area(0.0, 1.02, l, 0.1, tone(b, 1.3)); o.area(0.0, 0.0, l, 0.14, tone(b, 0.75));
            for (x, w, _) in bands(l, 0.5) { o.put(x, 0.14, 0.07, 0.88, tone(b, 0.8)); o.put(x + 0.07, 0.14, w - 0.07, 0.88, b); }
        }
        "brick" => for (y, h, j) in bands(h, 0.4) {
            o.area(0.0, y, l, 0.045, b);
            let (mut x, mut i) = (if odd(j) { -0.37 } else { 0.0 }, 0.0);
            while x < l { o.put(x, y + 0.045, 0.75, h - 0.045, tone(a, [0.86, 1.08, 0.96][((i + j) % 3.0) as usize] + 0.06 * grain(i, j, 0.0))); x += 0.75; i += 1.0; }
        },
        "tiles" => {
            let top = h.min(2.0);
            for (x, w, i) in bands(l, 0.5) { for (y, h, j) in bands(top, 0.5) { o.put(x, y, w, 0.03, b); o.put(x, y + 0.03, 0.03, h - 0.03, b); o.put(x + 0.03, y + 0.03, w - 0.03, h - 0.03, tone(a, 0.95 + 0.1 * grain(i, j, 0.0))); } }
            if h > top { o.area(0.0, top, l, h - top, b); }
        }
        "boards" => for (x, w, i) in bands(l, 0.35) { o.area(x, 0.0, 0.025, h, tone(b, 0.7)); o.cells(x + 0.025, 0.0, w - 0.025, h, |_, j| tone(if grain(i, 3.0, 0.0) > 0.5 { a } else { b }, 0.92 + 0.16 * grain(i, j, 0.0))); },
        "metal" => for (x, w, i) in bands(l, 1.0) { for (y, h, j) in bands(h, 1.0) { o.framed(x, y, w, h, 0.06, b, tone(a, if odd(i + j) { 1.08 } else { 0.96 })); } },
        "dots" => for (y, h, j) in bands(h, 0.7) {
            o.area(0.0, y, l, h - 0.11, a);
            for (x, w, _) in bands(l, 1.0) { let u = x + if odd(j) { w - 0.3 } else { 0.2 }; o.put(x, y + h - 0.11, u - x, 0.11, a); o.put(u, y + h - 0.11, 0.11, 0.11, b); o.put(u + 0.11, y + h - 0.11, x + w - u - 0.11, 0.11, a); }
        },
        "stars" => for (x, w, i) in bands(l, 1.0) { for (y, h, j) in bands(h, 0.9) {
            if grain(i, j, 5.0) < 0.3 { o.area(x, y, w, h, a); continue; }
            let s = if grain(i, j, 2.0) > 0.8 { 0.09 } else { 0.045 };
            let (u, v) = (x + 0.05 + grain(i, j, 0.0) * (w - 0.2), y + 0.05 + grain(i, j, 1.0) * (h - 0.2));
            o.marked((x, y, w, h), u, v, s, s, a, b, true);
        } },
        "sunset" => {
            let mut y = 0.0;
            for (part, k) in [(0.3, 0.0), (0.07, 0.55), (0.07, 1.0), (0.07, 0.75), (0.09, 0.5), (0.12, 0.3), (0.28, 0.1)] { let high = part * h; o.area(0.0, y, l, high, if k == 0.0 { tone(b, 0.8) } else { mix(b, a, k) }); y += high; }
        }
        "diamonds" => {
            let cy = (h / 2.0).min(1.15);
            o.area(0.0, 0.0, l, cy - 0.25, a); o.area(0.0, cy + 0.25, l, h - cy - 0.25, a);
            for (x, w, _) in bands(l, 0.7) { for (dy, dw) in [(-0.2, 0.1), (-0.1, 0.22), (0.0, 0.34), (0.1, 0.22), (0.2, 0.1)] { let (u, v) = (x + (w - dw) / 2.0, cy + dy - 0.05); o.put(x, v, u - x, 0.1, a); o.put(u, v, dw, 0.1, b); o.put(u + dw, v, x + w - u - dw, 0.1, a); } }
        }
        "concrete" => for (x, w, i) in bands(l, 1.0) { for (y, h, j) in bands(h, 0.9) { o.framed(x, y, w, h, 0.02, b, tone(a, 0.93 + 0.14 * grain(i, j, 0.0))); } },
        _ => { o.area(0.0, 0.0, l, 0.3, b); o.cells(0.0, 0.3, l, h - 0.3, |i, j| tone(a, 0.98 + 0.04 * grain(i, j, 0.0))); }
    }
    o.clip(l, h)
}
pub fn floor_rects(f: &Face, w: f64, d: f64) -> Vec<Rect> {
    let mut o = Out(vec![]);
    let (a, b, g) = (f.a, f.b, grain);
    let tiles = |step: f64| bands(w, step).flat_map(move |(x, w, i)| bands(d, step).map(move |(z, d, j)| (x, z, w, d, i, j)));
    match f.id.as_str() {
        "parquet" => for (x, z, w, d, i, j) in tiles(0.72) { for (k, shade) in [1.08, 0.92, 1.0].into_iter().enumerate() {
            let (k, c) = (k as f64, tone(if odd(i + j) { a } else { b }, shade));
            if odd(i + j) { o.put(x + k * w / 3.0, z, w / 3.0, d, c); } else { o.put(x, z + k * d / 3.0, w, d / 3.0, c); }
        } },
        "checker" => for (x, z, w, d, i, j) in tiles(0.5) { o.put(x, z, w, d, tone(if odd(i + j) { a } else { b }, 0.97 + 0.06 * g(i, j, 0.0))); },
        "mall" => for (x, z, w, d, i, j) in tiles(0.8) { o.put(x, z, w, 0.025, b); o.put(x, z + 0.025, 0.025, d - 0.025, b); o.put(x + 0.025, z + 0.025, w - 0.025, d - 0.025, tone(a, 0.93 + 0.12 * g(i, j, 0.0))); },
        "carpet" => for (x, z, w, d, i, j) in tiles(0.45) { o.put(x, z, w, d, tone(if g(i, j, 0.0) > 0.62 { b } else { a }, 0.96 + 0.08 * g(i, j, 1.0))); },
        "confetti" => for (x, z, w, d, i, j) in tiles(0.8) {
            let (su, sv) = if g(i, j, 3.0) > 0.5 { (0.3, 0.08) } else { (0.1, 0.3) };
            let (u, v) = (x + 0.05 + g(i, j, 0.0) * (w - 0.4), z + 0.05 + g(i, j, 1.0) * (d - 0.4));
            o.marked((x, z, w, d), u, v, su, sv, a, [b, 0x3fb5c4, 0xf2c14e, 0x7a3fa0][(g(i, j, 2.0) * 4.0) as usize], false);
        },
        "deck" => for (x, z, w, d, i, j) in tiles(1.0) { o.framed(x, z, w, d, 0.04, b, tone(a, if odd(i + j) { 1.06 } else { 0.96 })); },
        "mats" => for (x, w, i) in bands(w, 0.9) {
            let (mut z, mut j) = (if odd(i) { -0.45 } else { 0.0 }, 0.0);
            while z < d { o.put(x, z, 0.06, 0.9, b); o.put(x + 0.06, z, w - 0.06, 0.02, tone(a, 0.7)); o.put(x + 0.06, z + 0.02, w - 0.06, 0.88, tone(a, 0.95 + 0.1 * g(i, j, 0.0))); z += 0.9; j += 1.0; }
        },
        "concrete" => for (x, z, w, d, i, j) in tiles(1.0) { o.framed(x, z, w, d, 0.012, b, tone(a, 0.93 + 0.14 * g(i, j, 0.0))); },
        "garden" => for (x, z, w, d, i, j) in tiles(0.85) { o.framed(x, z, w, d, 0.05 + 0.04 * g(i, j, 2.0), tone(b, 0.9 + 0.2 * g(i, j, 1.0)), tone(a, 0.9 + 0.18 * g(i, j, 0.0))); },
        "terrazzo" => for (x, z, w, d, i, j) in tiles(0.85) {
            let (u, v) = (x + 0.04 + g(i, j, 0.0) * (w - 0.18), z + 0.04 + g(i, j, 1.0) * (d - 0.18));
            o.marked((x, z, w, d), u, v, 0.09, 0.09, a, [b, tone(a, 0.7), 0x5f7f7a, tone(a, 1.15)][(g(i, j, 2.0) * 4.0) as usize], false);
        },
        "border" => {
            let (m, line) = (0.45, 0.12);
            for (at, t, c) in [(0.0, m - line, tone(a, 0.72)), (m - line, line, b)] {
                o.area(at, at, w - 2.0 * at, t, c); o.area(at, d - at - t, w - 2.0 * at, t, c); o.area(at, at + t, t, d - 2.0 * at - 2.0 * t, c); o.area(w - at - t, at + t, t, d - 2.0 * at - 2.0 * t, c);
            }
            o.cells(m, m, w - 2.0 * m, d - 2.0 * m, |i, j| tone(a, if odd(i + j) { 1.05 } else { 0.97 }));
        }
        _ => for (x, w, i) in bands(w, 0.25) {
            let (mut z, mut j) = (-g(i, 0.0, 0.0) * 0.95, 0.0);
            while z < d { o.put(x, z, w, 0.95, tone(if g(i, j, 0.0) > 0.5 { a } else { b }, 0.93 + 0.14 * g(i, j, 1.0))); z += 0.95; j += 1.0; }
        },
    }
    o.clip(w, d)
}

/// A picture being painted. A new rectangle lies over what is there: older ones are cut back around it,
/// so none ever overlap.
struct Canvas { w: f64, h: f64, list: Vec<Rect> }
impl Canvas {
    fn put(&mut self, u: f64, v: f64, su: f64, sv: f64, color: u32) {
        let (x0, y0, x1, y1) = (u.max(0.0), v.max(0.0), self.w.min(u + su), self.h.min(v + sv));
        if x1 - x0 < EPS || y1 - y0 < EPS { return; }
        let mut next = vec![];
        for r in &self.list {
            let (a, b, c, d) = (r.u, r.v, r.su, r.sv);
            if a >= x1 - EPS || a + c <= x0 + EPS || b >= y1 - EPS || b + d <= y0 + EPS { next.push(*r); continue; }
            let (low, high) = (b.max(y0), (b + d).min(y1));
            if y0 - b > EPS { next.push(Rect { sv: y0 - b, ..*r }); }
            if b + d - y1 > EPS { next.push(Rect { v: y1, sv: b + d - y1, ..*r }); }
            if x0 - a > EPS { next.push(Rect { v: low, su: x0 - a, sv: high - low, ..*r }); }
            if a + c - x1 > EPS { next.push(Rect { u: x1, v: low, su: a + c - x1, sv: high - low, ..*r }); }
        }
        next.push(Rect { u: x0, v: y0, su: x1 - x0, sv: y1 - y0, color, glow: true });
        self.list = next;
    }
    fn sky(&mut self, colors: &[u32], from: f64) { let n = colors.len() as f64; for (i, c) in colors.iter().enumerate() { self.put(0.0, from + i as f64 * (self.h - from) / n, self.w, (self.h - from) / n, *c); } }
}
/// What lies outside a window `w` by `h`. The same window sees the same every time.
pub fn view_rects(view: &str, w: f64, h: f64, seed: f64) -> Vec<Rect> {
    let mut c = Canvas { w, h, list: vec![] };
    let n = |k: f64| grain(seed, k, 3.0);
    let small = w.min(h);
    let whole = |v: f64, lo: f64, hi: f64| js::round(v).min(hi).max(lo);
    let to = |count: f64| (0..count as u32).map(f64::from);
    match view {
        "rain" => {
            c.sky(&[0x2c3a52, 0x35475f, 0x2a374c], 0.0);
            for (i, color) in [0xd9953f, 0xc367c9, 0x6fe0d0].into_iter().enumerate() { let i = i as f64; c.put(w * (0.12 + 0.3 * i), h * (0.08 + 0.2 * n(i)), (w * 0.1).min(0.1), (h * 0.1).min(0.08), color); }
            let count = whole(w * 6.0, 4.0, 8.0);
            for i in to(count) { c.put(w * (i + 0.2 + 0.6 * n(i + 4.0)) / count, h * (0.28 + 0.6 * n(i + 30.0)), 0.018, h * (0.08 + 0.12 * n(i + 50.0)), if i % 3.0 != 0.0 { 0x8fb0d0 } else { 0xc8ddf0 }); }
        }
        "space" => {
            c.sky(&[0x0d0b1c, 0x100e26], 0.0);
            for i in to(8.0) { let s = if i % 4.0 != 0.0 { 0.018 } else { 0.032 }; c.put(w * n(i), h * n(i + 40.0), s, s, [0xf6f0e2, 0xa8c6f5, 0xfae89a][(i % 3.0) as usize]); }
            let (r, cx, cy) = (small * 0.3, w * 0.68, h * 0.4);
            for (y, k, color) in [(-1.0, 0.5, 0x8e4560), (-0.7, 0.8, 0xd9644a), (-0.35, 0.96, 0xf48b6a), (0.0, 1.0, 0xd9644a), (0.35, 0.9, 0xc2544a), (0.7, 0.68, 0x8e4560)] { c.put(cx - r * k, cy + r * y, 2.0 * r * k, r * 0.35, color); }
            c.put(cx - r * 1.5, cy - r * 0.1, r * 3.0, r * 0.12, 0xe8dcc6);
        }
        "forest" => {
            c.sky(&[0xf9c5a0, 0xc8c8e0, 0x8fb8d8], 0.0);
            let count = whole(w / 0.4, 3.0, 4.0);
            for i in to(count) { c.put(i * w / count, 0.0, w / count, h * (0.34 + 0.14 * n(i)), 0x5d8a78); }
            for i in to(count) {
                let wide = w / count;
                let (x, th) = (i * wide + wide * (0.1 + 0.3 * n(i + 8.0)), h * (0.36 + 0.28 * n(i + 16.0)));
                c.put(x, 0.0, wide * 0.7, th * 0.4, 0x1e3d2f); c.put(x + wide * 0.1, th * 0.4, wide * 0.5, th * 0.3, 0x2f6e4a); c.put(x + wide * 0.23, th * 0.7, wide * 0.24, th * 0.3, 0x2f6e4a);
            }
            c.put(0.0, 0.0, w, h * 0.09, 0x14281f);
        }
        "sea" => {
            c.sky(&[0xf48b6a, 0xf9c5a0, 0xd8b8d8, 0xa8c6f5], h * 0.42);
            c.put(0.0, 0.0, w, h * 0.42, 0x1f6f86); c.put(0.0, h * 0.28, w, h * 0.14, 0x3f8aa0); c.put(0.0, 0.0, w, h * 0.12, 0x17566a);
            let (s, x) = (small * 0.22, w * 0.3);
            c.put(x, h * 0.42, s, s * 0.6, 0xfae89a); c.put(x + s * 0.2, h * 0.42 + s * 0.6, s * 0.6, s * 0.3, 0xfae89a);
            for i in to(6.0) { c.put(x - s * 0.3 + s * 1.2 * n(i), h * (0.06 + 0.055 * i), s * (0.25 + 0.3 * n(i + 7.0)), 0.02, 0xf9c5a0); }
            c.put(w * 0.72, h * 0.42, w * 0.14, h * 0.035, 0x2b2838); c.put(w * 0.78, h * 0.455, 0.02, h * 0.12, 0x2b2838); c.put(w * 0.795, h * 0.48, w * 0.05, h * 0.07, 0xf6f0e2);
        }
        "atrium" => {
            c.sky(&[0x3a3048, 0x443852], 0.0);
            c.put(0.0, h * 0.86, w, h * 0.14, 0x1d2252);
            for i in 1..4 { c.put(w * f64::from(i) / 4.0 - 0.015, h * 0.86, 0.03, h * 0.14, 0x8b8499); }
            let count = whole(w / 0.4, 2.0, 5.0);
            for (floor, y) in [(0.0, 0.1), (1.0, 0.5)] {
                for i in to(count) { c.put(w * (i + 0.14) / count, h * y, w * 0.72 / count, h * 0.24, if n(i + floor * 7.0) > 0.68 { if floor > 0.0 { 0x6fe0d0 } else { 0xff8ac0 } } else { 0x17132c }); }
                c.put(0.0, h * (y + 0.27), w, h * 0.06, 0x8b8499);
            }
            c.put(0.0, 0.0, w, h * 0.07, 0x5a5468);
            c.put(w * 0.44, h * 0.07, w * 0.07, h * 0.1, 0x8a6a3a); c.put(w * 0.41, h * 0.17, w * 0.13, h * 0.13, 0x2f6e4a);
        }
        "suburb" => {
            c.sky(&[0xc8e4f8, 0xa8d0f4, 0x86bcec], 0.0);
            c.put(w * 0.12, h * 0.76, w * 0.24, h * 0.07, 0xf6f0e2); c.put(w * 0.16, h * 0.83, w * 0.14, h * 0.05, 0xf6f0e2);
            c.put(0.0, 0.0, w, h * 0.22, 0x7fb85a); c.put(0.0, 0.0, w, h * 0.06, 0x8b8499);
            let count = whole(w / 0.6, 1.0, 3.0);
            for i in to(count) {
                let wide = w / count;
                let (x, wall, hh) = (i * wide + wide * 0.1, [0xf2dcb8, 0xf4b8a8, 0xc8d8b8][((i + (n(1.0) * 3.0).floor()) % 3.0) as usize], h * 0.24);
                c.put(x, h * 0.16, wide * 0.66, hh, wall); c.put(x - wide * 0.03, h * 0.16 + hh, wide * 0.72, h * 0.07, 0xa8524a); c.put(x + wide * 0.1, h * 0.23 + hh, wide * 0.46, h * 0.07, 0xa8524a);
                c.put(x + wide * 0.1, h * 0.16, wide * 0.14, hh * 0.6, 0x6b4a30); c.put(x + wide * 0.36, h * 0.16 + hh * 0.4, wide * 0.2, hh * 0.35, 0x5c82e0);
                c.put(x + wide * 0.74, h * 0.18, wide * 0.12, h * 0.18, 0x3d8a4e);
            }
        }
        _ => {
            c.sky(&[0x4a3170, 0x232558, 0x10163a], 0.0);
            c.put(w * 0.74, h * 0.76, small * 0.13, small * 0.13, 0xf6f0e2);
            for i in to(3.0) { c.put(w * (0.08 + 0.22 * i + 0.06 * n(i)), h * (0.7 + 0.24 * n(i + 9.0)), 0.02, 0.02, 0xc4bccb); }
            let count = whole(w / 0.32, 3.0, 5.0);
            for i in to(count) {
                let (bw, bh) = (w / count, h * (0.22 + 0.4 * n(i + 20.0)));
                c.put(i * bw, 0.0, bw * 0.9, bh, if odd(i) { 0x0d0b1c } else { 0x17132c });
                for k in to(if odd(i) { 1.0 } else { 2.0 }) { c.put(i * bw + bw * (0.15 + 0.38 * ((k + i) % 2.0)), bh * (0.25 + 0.4 * k + 0.1 * n(i + k)), bw * 0.2, h * 0.04, if n(i * 3.0 + k) > 0.4 { 0xf2c14e } else { 0x6fe0d0 }); }
            }
        }
    }
    c.list
}
