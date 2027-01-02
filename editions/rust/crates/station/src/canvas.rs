//! A small picture painted on the processor. One pixel is two units of the map, the size of a sprite's
//! pixel, so slanted edges come out as the same stair steps the SVG map draws (`stairOutline`).
use crate::sprites::{stamp, Sprite};

pub type Point = (f64, f64);
pub const PX: f64 = 2.0;
/// `Math.round`.
pub fn round(v: f64) -> f64 { (v + 0.5).floor() }
pub fn mix(a: u32, b: u32, t: f64) -> u32 {
    [16, 8, 0].iter().fold(0, |n, s| { let (p, q) = (f64::from(a >> s & 255), f64::from(b >> s & 255)); n << 8 | round(p + (q - p) * t) as u32 })
}

pub struct Canvas { pub w: usize, pub h: usize, /** The map unit at the left top pixel; even numbers. */ pub origin: Point, pub data: Vec<u8> }
impl Canvas {
    pub fn new(w: usize, h: usize, origin: Point, fill: u32) -> Self {
        let [_, r, g, b] = fill.to_be_bytes();
        Self { w, h, origin, data: [r, g, b, 255].repeat(w * h) }
    }
    pub fn at(&self, x: usize, y: usize) -> u32 { let i = (y * self.w + x) * 4; u32::from_be_bytes([0, self.data[i], self.data[i + 1], self.data[i + 2]]) }
    fn span(&mut self, y: i64, x0: i64, x1: i64, ink: u32, alpha: f64) {
        if y < 0 || y >= self.h as i64 { return; }
        let (x0, x1) = (x0.clamp(0, self.w as i64) as usize, x1.clamp(0, self.w as i64) as usize);
        if x0 >= x1 { return; }
        let [_, r, g, b] = ink.to_be_bytes();
        let row = y as usize * self.w;
        for p in self.data[(row + x0) * 4..(row + x1) * 4].chunks_exact_mut(4) {
            if alpha >= 1.0 { p[0] = r; p[1] = g; p[2] = b; } else { for (d, s) in p.iter_mut().zip([r, g, b]) { *d = (f64::from(*d) + (f64::from(s) - f64::from(*d)) * alpha) as u8; } }
        }
    }
    fn local(&self, (x, y): Point) -> Point { (round(x / PX) - self.origin.0 / PX, round(y / PX) - self.origin.1 / PX) }
    pub fn poly(&mut self, ink: u32, points: &[Point]) { self.poly_a(ink, 1.0, points); }
    pub fn poly_a(&mut self, ink: u32, alpha: f64, points: &[Point]) {
        let p: Vec<Point> = points.iter().map(|&q| self.local(q)).collect();
        let top = p.iter().map(|q| q.1).fold(f64::INFINITY, f64::min).max(0.0) as i64;
        let bottom = p.iter().map(|q| q.1).fold(f64::NEG_INFINITY, f64::max).min(self.h as f64) as i64;
        let mut xs: Vec<i64> = Vec::with_capacity(8);
        for y in top..bottom {
            let mid = y as f64 + 0.5;
            xs.clear();
            for i in 0..p.len() {
                let (a, b) = (p[i], p[(i + 1) % p.len()]);
                if (a.1 <= mid) == (b.1 <= mid) { continue; }
                xs.push(round(a.0 + (b.0 - a.0) * (mid - a.1) / (b.1 - a.1)) as i64);
            }
            xs.sort_unstable();
            for pair in xs.chunks_exact(2) { self.span(y, pair[0], pair[1], ink, alpha); }
        }
    }
    /// A rectangle snapped to pixels, as `square` draws it.
    pub fn square(&mut self, x: f64, y: f64, w: f64, h: f64, ink: u32) { self.square_a(x, y, w, h, ink, 1.0); }
    pub fn square_a(&mut self, x: f64, y: f64, w: f64, h: f64, ink: u32, alpha: f64) {
        let (a, b) = self.local((x, y));
        for r in 0..round(h / PX).max(0.0) as i64 { self.span(b as i64 + r, a as i64, a as i64 + round(w / PX) as i64, ink, alpha); }
    }
    pub fn line(&mut self, a: Point, b: Point, ink: u32) {
        let (a, b) = (self.local(a), self.local(b));
        let n = (b.0 - a.0).abs().max((b.1 - a.1).abs()).max(1.0);
        for i in 0..=n as i64 { let t = i as f64 / n; let x = round(a.0 + (b.0 - a.0) * t) as i64; self.span((a.1 + (b.1 - a.1) * t).round() as i64, x, x + 1, ink, 1.0); }
    }
    pub fn outline(&mut self, ink: u32, points: &[Point]) { for i in 0..points.len() { self.line(points[i], points[(i + 1) % points.len()], ink); } }
    pub fn ellipse(&mut self, (cx, cy): Point, rx: f64, ry: f64, ink: u32, alpha: f64) {
        let c = (cx / PX - self.origin.0 / PX, cy / PX - self.origin.1 / PX);
        let (rx, ry) = (rx / PX, ry / PX);
        for y in (c.1 - ry).floor() as i64..(c.1 + ry).ceil() as i64 {
            let t = (y as f64 + 0.5 - c.1) / ry;
            if t.abs() < 1.0 { let half = rx * (1.0 - t * t).sqrt(); self.span(y, round(c.0 - half) as i64, round(c.0 + half) as i64, ink, alpha); }
        }
    }
    /// A pool of light: brightest in the middle, added to what is there (`screen`).
    pub fn glow(&mut self, (cx, cy): Point, r: f64, ink: u32, strength: f64) {
        let c = ((cx - self.origin.0) / PX, (cy - self.origin.1) / PX);
        let (rx, ry) = (r / PX, r / 2.0 / PX);
        let [_, red, green, blue] = ink.to_be_bytes();
        for y in ((c.1 - ry).floor().max(0.0) as usize)..((c.1 + ry).ceil().clamp(0.0, self.h as f64) as usize) {
            for x in ((c.0 - rx).floor().max(0.0) as usize)..((c.0 + rx).ceil().clamp(0.0, self.w as f64) as usize) {
                let d = (((x as f64 + 0.5 - c.0) / rx).powi(2) + ((y as f64 + 0.5 - c.1) / ry).powi(2)).sqrt();
                if d >= 1.0 { continue; }
                let a = strength * if d < 0.5 { 0.9 - 1.16 * d } else { 0.64 * (1.0 - d) };
                let i = (y * self.w + x) * 4;
                for (k, s) in [red, green, blue].into_iter().enumerate() { let v = f64::from(self.data[i + k]); self.data[i + k] = (v + a * f64::from(s) * (1.0 - v / 255.0)) as u8; }
            }
        }
    }
    pub fn sprite(&mut self, s: &Sprite, x: f64, y: f64, flip: bool) { for (ink, runs) in stamp(s, x, y, flip) { for (x, y, w, h) in runs { self.square(x, y, w, h, ink); } } }
}
