//! How the 3D map is drawn: the materials, the pen and the small things that stand everywhere, from the
//! first part of src/ui/map3d/scene.mjs. A pen draws in its own directions: u and v along the ground, h
//! up from where it stands. On an island u runs to the right and the front, v to the left and the front,
//! as on the flat map. Every solid is given by the middle of its foot, then its size; the names ending
//! in `_t` also turn it. The letters are the original's, so the two can be read side by side.
// 6.28 is the turn the original wrote down, not two pi.
#![allow(non_snake_case, clippy::too_many_arguments, clippy::approx_constant)]
use crate::js::{lerp, round, sign, steps, upto};
use liminal_station::solid::{Instance, Mesh, Paint};
use std::cell::{Cell, RefCell};
use std::f64::consts::{FRAC_PI_2, FRAC_PI_4, PI, SQRT_2};

/// A colour and what the renderer does with it. For windows `a` is the part that is lit and `b` picks
/// which; it is kept under a hundredth, for with a larger seed the renderer's rounding makes them flicker.
#[derive(Clone, Copy)]
pub struct Mat { pub rgb: [f64; 3], pub kind: Paint, pub a: f64, pub b: f64 }
const fn tint(hex: u32, k: f64, kind: Paint, a: f64, b: f64) -> Mat { let c = rgb(hex); Mat { rgb: [c[0] * k, c[1] * k, c[2] * k], kind, a, b } }
pub const fn rgb(hex: u32) -> [f64; 3] { [(hex >> 16 & 255) as f64 / 255.0, (hex >> 8 & 255) as f64 / 255.0, (hex & 255) as f64 / 255.0] }
pub const fn paint(hex: u32) -> Mat { tint(hex, 1.0, Paint::Plain, 0.0, 0.0) }
pub const fn glow(hex: u32, k: f64) -> Mat { tint(hex, k, Paint::Glow, 0.0, 0.0) }
pub const fn panes(hex: u32, lit: f64, n: f64) -> Mat { tint(hex, 1.0, Paint::Windows, lit, n / 1000.0) }
pub const fn water(hex: u32) -> Mat { tint(hex, 1.0, Paint::Water, 0.0, 0.0) }
pub fn tone(m: Mat, k: f64) -> Mat { Mat { rgb: m.rgb.map(|c| c * k), ..m } }
pub fn blend(a: Mat, b: Mat, t: f64) -> Mat { Mat { rgb: [0, 1, 2].map(|i| lerp(a.rgb[i], b.rgb[i], t)), ..a } }

pub const STONE: Mat = paint(0xa79bd2);
pub const STEEL: Mat = paint(0x8c86b8);
pub const DARK: Mat = paint(0x262044);
pub const IRON: Mat = paint(0x4a4374);
pub const WHITE: Mat = paint(0xeae6fb);
pub const LEAF: Mat = paint(0x4f9a68);
pub const LEAF_LIGHT: Mat = paint(0x74bd7c);
pub const LEAF_DARK: Mat = paint(0x2f6e58);
pub const BARK: Mat = paint(0x6d5148);
pub const SOIL: Mat = paint(0x5a4452);
pub const WOOD: Mat = paint(0xb98757);
pub const CYAN: Mat = glow(0x7fe9ff, 1.0);
pub const WARM: Mat = glow(0xffd79a, 1.0);
pub const CREAM: Mat = glow(0xfff0cc, 1.0);
pub const PINK: Mat = glow(0xff6fd8, 1.0);
pub const RED: Mat = glow(0xff5a5a, 1.0);
pub const GREEN: Mat = glow(0x58e08c, 1.0);
/// The paving lies this high in the kerb; everything on an island stands on it.
pub const GROUND: f64 = 0.14;
/// A quarter turn, and the turn that faces the south corner.
pub const Q: f64 = FRAC_PI_2;
pub const FRONT: f64 = FRAC_PI_4;

#[derive(Default)]
pub struct Lists(pub RefCell<[Vec<Instance>; 4]>);
/// The renderer tells the two directions of a wall with windows apart by the larger part of its normal.
/// On an island turned by an eighth both parts are equal, so such a wall leans a hair to one side.
const LEAN: f64 = 0.012;
/// `floor` is what a lamp shines on. Only the pen of a whole island has one.
#[derive(Clone, Copy)]
pub struct Pen<'a> { lists: &'a Lists, x: f64, y: f64, z: f64, turn: f64, lamp: f64, pub floor: Option<Mat> }
pub fn pen(lists: &Lists, x: f64, y: f64, z: f64, turn: f64, lamp: f64) -> Pen<'_> { Pen { lists, x, y, z, turn, lamp, floor: None } }
impl<'a> Pen<'a> {
    fn put(&self, mesh: Mesh, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat, yaw: f64) {
        let (c, s, k) = (self.turn.cos(), self.turn.sin(), if m.kind == Paint::Glow { self.lamp } else { 1.0 });
        let lean = if m.kind == Paint::Windows { LEAN * sign((2.0 * (self.turn + yaw)).sin()) } else { 0.0 };
        self.lists.0.borrow_mut()[mesh as usize].push([self.x + c * u + s * v, self.y + h, self.z - s * u + c * v, su, sh, sv, m.rgb[0] * k, m.rgb[1] * k, m.rgb[2] * k, self.turn + yaw - lean, f64::from(m.kind as u8), m.a, m.b, 0.0].map(|n| n as f32));
    }
    pub fn cube(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat) { self.put(Mesh::Box, u, h, v, su, sh, sv, m, 0.0); }
    pub fn cube_t(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat, yaw: f64) { self.put(Mesh::Box, u, h, v, su, sh, sv, m, yaw); }
    pub fn drum(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat) { self.put(Mesh::Cyl, u, h, v, su, sh, sv, m, 0.0); }
    pub fn drum_t(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat, yaw: f64) { self.put(Mesh::Cyl, u, h, v, su, sh, sv, m, yaw); }
    pub fn cone(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat) { self.put(Mesh::Cone, u, h, v, su, sh, sv, m, 0.0); }
    pub fn cone_t(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat, yaw: f64) { self.put(Mesh::Cone, u, h, v, su, sh, sv, m, yaw); }
    /// A roof whose ridge runs along u; turn it a quarter for a ridge along v.
    pub fn gable(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat) { self.put(Mesh::Wedge, u, h, v, su, sh, sv, m, 0.0); }
    pub fn gable_t(&self, u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64, m: Mat, yaw: f64) { self.put(Mesh::Wedge, u, h, v, su, sh, sv, m, yaw); }
    /// Two mirrored sides are half a turn, so these hang from h with their faces still outwards.
    pub fn spike(&self, u: f64, h: f64, v: f64, w: f64, len: f64, m: Mat) { self.spike_t(u, h, v, w, len, m, 0.0); }
    pub fn spike_t(&self, u: f64, h: f64, v: f64, w: f64, len: f64, m: Mat, yaw: f64) { self.put(Mesh::Cone, u, h, v, -w, -len, w, m, yaw); }
    pub fn keel(&self, u: f64, h: f64, v: f64, su: f64, len: f64, sv: f64, m: Mat) { self.keel_t(u, h, v, su, len, sv, m, 0.0); }
    pub fn keel_t(&self, u: f64, h: f64, v: f64, su: f64, len: f64, sv: f64, m: Mat, yaw: f64) { self.put(Mesh::Wedge, u, h, v, -su, -len, sv, m, yaw); }
    pub fn at(&self, u: f64, h: f64, v: f64) -> Pen<'a> { self.at_t(u, h, v, 0.0) }
    pub fn at_t(&self, u: f64, h: f64, v: f64, yaw: f64) -> Pen<'a> { let (c, s) = (self.turn.cos(), self.turn.sin()); pen(self.lists, self.x + c * u + s * v, self.y + h, self.z - s * u + c * v, self.turn + yaw, self.lamp) }
}
/// The same random numbers for the same name, every time.
pub struct Rand(Cell<u32>);
pub fn random(name: &str) -> Rand { Rand(Cell::new(name.encode_utf16().fold(2166136261, |a, ch| (a ^ u32::from(ch)).wrapping_mul(16777619)))) }
impl Rand {
    pub fn of(&self, lo: f64, hi: f64) -> f64 {
        let a = self.0.get().wrapping_add(0x6d2b79f5);
        self.0.set(a);
        let mut t = (a ^ a >> 15).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ t >> 7).wrapping_mul(61 | t)) ^ t;
        lo + f64::from(t ^ t >> 14) / 4294967296.0 * (hi - lo)
    }
}
/// A lamp post with a head that shines in its own colour, and the light it throws on the floor.
pub fn lamp(P: Pen, u: f64, v: f64, m: Mat, tall: f64) {
    if let Some(floor) = P.floor { P.drum_t(u, 0.0, v, tall, GROUND + 0.17, tall, Mat { rgb: [0, 1, 2].map(|i| floor.rgb[i] * (0.46 + 0.36 * m.rgb[i])), ..m }, 0.2); }
    P.drum(u, 0.0, v, 0.6, 0.4, 0.6, IRON); P.cube(u, 0.4, v, 0.2, tall - 0.4, 0.2, IRON);
    P.drum(u, tall, v, 0.62, 0.5, 0.62, m); P.cone(u, tall + 0.5, v, 0.95, 0.35, 0.95, IRON);
}
/// A smooth sloping bar made of roofs that lie alternately on their feet and on their ridges. It runs
/// along v from 0 to `run` and climbs `rise`; `deep` is its thickness measured straight up.
pub fn slope(P: Pen, run: f64, rise: f64, wide: f64, deep: f64, m: Mat) {
    let n = 1.0f64.max(round(2.0 * rise / deep)); let d = run / (n + 2.0); let h = rise / n;
    for i in upto(0.0, n) { P.gable(0.0, i * h, d * (i + 1.0), wide, h, d * 2.0, m); P.keel(0.0, (i + 1.0) * h, d * (i + 2.0), wide, h, d * 2.0, m); }
}

/// An upright plate with eight sides, w across, its middle at height h; it faces along v.
pub fn octagon(P: Pen, u: f64, h: f64, v: f64, w: f64, deep: f64, m: Mat) {
    let a = w * (SQRT_2 - 1.0); let c = (w - a) / 2.0;
    P.cube(u, h - a / 2.0, v, w, a, deep, m); P.cube(u, h + a / 2.0, v, a, c, deep, m); P.cube(u, h - w / 2.0, v, a, c, deep, m);
    for t in [-a / 2.0, a / 2.0] { P.gable_t(u + t, h + a / 2.0, v, deep - 0.02, c, c * 2.0, m, Q); P.keel_t(u + t, h - a / 2.0, v, deep - 0.02, c, c * 2.0, m, Q); }
}

/// A moon that opens to the right: a straight back, two slanting pieces and two pointed horns.
pub fn crescent(P: Pen, m: Mat) {
   
    P.cube(-1.6, -0.75, 0.0, 1.0, 1.5, 0.7, m);
    slope(P.at_t(-2.1, 0.75, 0.0, Q), 2.5, 1.05, 0.68, 0.7, m); P.gable_t(0.4, 1.3, 0.0, 0.66, 0.5, 1.8, m, Q);
    slope(P.at_t(0.4, -1.8, 0.0, -Q), 2.5, 1.05, 0.68, 0.7, m); P.keel_t(0.4, -1.3, 0.0, 0.66, 0.5, 1.8, m, Q);
}

pub fn fir(P: Pen, u: f64, v: f64, tall: f64, m: Mat, yaw: f64) {
    P.drum(u, 0.0, v, 0.4, tall * 0.3, 0.4, BARK);
    for (i, (at, w, h)) in [(0.16, 0.5, 0.4), (0.4, 0.4, 0.36), (0.64, 0.28, 0.38)].into_iter().enumerate() { let i = i as f64; P.cone_t(u, tall * at, v, tall * w, tall * h, tall * w, tone(m, 0.88 + i * 0.14), yaw + i * 0.6); }
}

pub fn tree(P: Pen, u: f64, v: f64, tall: f64, m: Mat, yaw: f64) {
    P.drum(u, 0.0, v, tall * 0.1, tall * 0.5, tall * 0.1, BARK);
    P.drum_t(u, tall * 0.34, v, tall * 0.5, tall * 0.2, tall * 0.5, tone(m, 0.8), yaw); P.drum_t(u, tall * 0.5, v, tall * 0.66, tall * 0.24, tall * 0.66, m, yaw + 0.5);
    P.cone_t(u, tall * 0.74, v, tall * 0.52, tall * 0.26, tall * 0.52, tone(m, 1.16), yaw);
}

pub fn palm(P: Pen, u: f64, v: f64, tall: f64, yaw: f64) {
    for i in upto(0.0, 3.0) { P.drum_t(u + i * 0.14, tall * i / 3.0, v, 0.5 - i * 0.08, tall / 3.0, 0.5 - i * 0.08, BARK, i); }
    let top = P.at_t(u + 0.4, tall, v, yaw);
    for i in upto(0.0, 3.0) { top.gable_t(0.0, 0.05 + i * 0.09, 0.0, 3.4, 0.3, 0.75, if i % 2.0 != 0.0 { LEAF_LIGHT } else { LEAF }, i * PI / 3.0); top.gable_t(0.0, -0.5 + i * 0.05, 0.0, 4.4, 0.22, 0.5, LEAF_DARK, i * PI / 3.0 + 0.5); }
    top.drum(0.0, -0.3, 0.0, 0.7, 0.4, 0.7, WOOD);
}

pub fn bush(P: Pen, u: f64, v: f64, w: f64, m: Mat, yaw: f64) { P.drum_t(u, 0.0, v, w, w * 0.42, w, tone(m, 0.85), yaw); P.cone_t(u, w * 0.42, v, w * 0.84, w * 0.34, w * 0.84, m, yaw + 0.4); }

pub fn planter(P: Pen, u: f64, v: f64, su: f64, sv: f64, m: Mat, flower: Option<Mat>) {
    P.cube(u, 0.0, v, su, 0.62, sv, STONE); P.cube(u, 0.62, v, su - 0.3, 0.4, sv - 0.3, m);
    if let Some(flower) = flower { for i in upto(-1.0, 2.0) { P.cube_t(u + (if su > sv { i * su * 0.28 } else { 0.0 }), 0.98, v + (if su > sv { 0.0 } else { i * sv * 0.28 }), 0.42, 0.26, 0.42, flower, 0.6); } }
}

pub fn bench(P: Pen, u: f64, v: f64, yaw: f64) { let B = P.at_t(u, 0.0, v, yaw); B.cube(0.0, 0.5, 0.0, 1.9, 0.16, 0.62, WOOD); B.cube(-0.7, 0.0, 0.0, 0.2, 0.5, 0.5, IRON); B.cube(0.7, 0.0, 0.0, 0.2, 0.5, 0.5, IRON); B.cube(0.0, 0.8, -0.3, 1.9, 0.42, 0.14, WOOD); }

/// A darker patch of ground on the side away from the sun: it stands a building on its island.
pub fn shade(P: Pen, u: f64, v: f64, su: f64, sv: f64, m: Mat) { P.cube(u + 0.5, GROUND + 0.05, v - 0.7, su + 1.1, 0.06, sv + 1.1, tone(m, 0.6)); }

/// The rock an island floats on: slabs that lean, turn and narrow on the way down, crags on their
/// sides, and long teeth hanging under them.
pub fn rock(P: Pen, S: f64, m: Mat, rand: &Rand, full: bool) {
    let LAYERS = [(1.94, 1.5), (1.78, 1.9), (1.56, 2.1), (1.3, 2.3), (1.0, 2.5), (0.7, 2.6), (0.4, 2.8)];
    let mut h = -0.9;
    for (i, (w, tall)) in LAYERS.into_iter().enumerate() {
        let i = i as f64;
        let size = w * S; let off = S * 0.035 * i; let u = rand.of(-off, off); let v = rand.of(-off, off); let shade1 = tone(m, [1.02, 0.8, 0.94, 0.7, 0.84, 0.62, 0.72][i as usize]);
        if i < 3.0 { P.cube_t(u, h - tall, v, size, tall + 0.2, size, shade1, rand.of(-0.05, 0.05) * (i + 1.0)); } else { P.drum_t(u, h - tall, v, size * 1.1, tall + 0.2, size * 1.1, shade1, rand.of(0.0, 0.8)); }
        let crags = if i < 4.0 { 4.0 } else { if i < 6.0 { 2.0 } else { 0.0 } };
        for k in upto(0.0, crags) {
            let C = P.at_t(u, h, v, k * PI / 2.0 + (if i > 3.0 { 0.7 } else { 0.0 })); let w1 = rand.of(0.2, 0.42) * size; let at = rand.of(-0.3, 0.3) * size;
            C.cube_t(at, -tall * rand.of(0.8, 1.25), size / 2.0 - 0.3, w1, tall * rand.of(0.7, 1.0), rand.of(0.9, 1.9), tone(shade1, rand.of(0.86, 1.22)), rand.of(-0.16, 0.16));
        }
        if i > 0.0 && i < 6.0 { for _ in 0..2 { let t = rand.of(0.0, 6.28); let r = size * 0.36; P.spike_t(u + t.cos() * r, h - tall + 0.2, v + t.sin() * r, rand.of(1.6, 3.4), rand.of(2.4, 5.0), tone(shade1, rand.of(0.8, 1.05)), rand.of(0.0, 1.0)); } }
        h -= tall;
    }
    P.spike_t(rand.of(-0.6, 0.6), h + 0.4, rand.of(-0.6, 0.6), S * 0.34, 3.6, tone(m, 0.66), 0.4);
    if full { for _ in 0..3 { // pieces that broke off and never fell
        let t = rand.of(0.0, 6.28); let r = S * rand.of(1.15, 1.45); let y = rand.of(-13.0, -6.0); let w = rand.of(1.0, 2.2);
        P.drum_t(t.cos() * r, y, t.sin() * r, w, w * 0.5, w, tone(m, 1.1), t); P.spike_t(t.cos() * r, y + 0.06, t.sin() * r, w * 0.95, w * 1.2, tone(m, 0.8), t);
    } }
}

/// Paving stones: every other field of a grid, a little lighter than the ground.
pub fn paving(P: Pen, u0: f64, v0: f64, nu: f64, nv: f64, size: f64, m: Mat) { for i in upto(0.0, nu) { for k in steps(i % 2.0, nv, 2.0) { P.cube(u0 + (i + 0.5) * size, 0.0, v0 + (k + 0.5) * size, size - 0.14, GROUND + 0.04, size - 0.14, m); } } }
