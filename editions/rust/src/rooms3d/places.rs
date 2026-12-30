//! What stands in the 3D rooms: the archive and the concourse behind it (archive.gd and atrium.gd of
//! editions/godot-3d), the court by the road (motor_court.gd) and the roofs under the shuttle
//! (freight.gd). Metres, as there: x to the right, y up, z towards the visitor. Every box is where the
//! original has it. What the present renderer has no counterpart for is left out: lamps that light what
//! is near them, shadows, glow, and the wet and worn surfaces, so the light of a place is one sun and air.
use crate::gpu::Air;
use liminal_city::Rng;
use liminal_core::city_model::Mesh;
use liminal_station::solid::STRIDE;
use liminal_worlds::freight::{NAMES, PADS};
use std::f32::consts::PI;

type V3 = [f32; 3];
pub fn rgb(c: u32) -> V3 { [16, 8, 0].map(|s| ((c >> s) & 255) as f32 / 255.0) }
fn add(a: V3, b: V3) -> V3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }

/// Words that hang in a place. They are read from the side they face.
#[derive(Clone, Debug, PartialEq)]
pub struct Sign { pub at: V3, pub words: String, /** The height of a line, in metres. */ pub high: f32, pub ink: u32, /** The way it faces along z, or 0 for any. */ pub faces: f32 }
/// A place: solids for the renderer, triangles for what is tilted, what stops the visitor, and words.
pub struct Place { pub lists: [Vec<f32>; 4], pub mesh: Mesh, hits: Vec<(V3, V3)>, pub signs: Vec<Sign> }
impl Default for Place { fn default() -> Self { Self { lists: Default::default(), mesh: Mesh { positions: vec![], colors: vec![], triangles: 0, size: [0.0; 3] }, hits: vec![], signs: vec![] } } }
/// One box as the renderer takes it: the middle of its base, its size, its colour. A lit one shines by itself.
pub fn solid(list: &mut Vec<f32>, at: V3, size: V3, tint: u32, lit: bool, yaw: f32) {
    let c = rgb(tint);
    list.extend_from_slice(&[at[0], at[1] - size[1] / 2.0, at[2], size[0], size[1], size[2], c[0], c[1], c[2], yaw, if lit { 3.0 } else { 0.0 }, 0.0, 0.0, 0.0]);
}
const _: () = assert!(STRIDE == 14);
impl Place {
    fn look(&mut self, at: V3, size: V3, tint: u32) { solid(&mut self.lists[0], at, size, tint, false, 0.0); }
    fn lit(&mut self, at: V3, size: V3, tint: u32) { solid(&mut self.lists[0], at, size, tint, true, 0.0); }
    fn block(&mut self, at: V3, size: V3, tint: u32) { self.look(at, size, tint); self.hits.push((at, size)); }
    fn sign(&mut self, words: &str, at: V3, high: f32, ink: u32, faces: f32) { self.signs.push(Sign { at, words: words.into(), high, ink, faces }); }
    /// A box whose three sides are given as whole edges, for what leans.
    fn leaning(&mut self, at: V3, [a, b, c]: [V3; 3], tint: u32) {
        let paint = rgb(tint);
        let corner = |i: usize| { let s = |bit: usize| if i >> bit & 1 == 1 { 0.5 } else { -0.5 }; std::array::from_fn::<f32, 3, _>(|k| at[k] + a[k] * s(0) + b[k] * s(1) + c[k] * s(2)) };
        for quad in [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] {
            for i in [0, 1, 2, 0, 2, 3] { self.mesh.positions.extend(corner(quad[i])); self.mesh.colors.extend(paint); }
            self.mesh.triangles += 2;
        }
    }
    /// A box tipped about the way it crosses the road (x).
    fn tipped(&mut self, at: V3, size: V3, tint: u32, by: f32) { let (s, c) = by.sin_cos(); self.leaning(at, [[size[0], 0.0, 0.0], [0.0, size[1] * c, size[1] * s], [0.0, -size[2] * s, size[2] * c]], tint); }
    /// A wheel on an axle along x.
    fn wheel(&mut self, at: V3, thick: f32, r: f32, tint: u32) {
        const N: usize = 12;
        let paint = rgb(tint);
        let rim = |i: usize, side: f32| { let (s, c) = (i as f32 * 2.0 * PI / N as f32).sin_cos(); add(at, [side * thick / 2.0, r * s, r * c]) };
        for i in 0..N {
            let (j, mut tri) = (i + 1, |p: [V3; 3]| { for q in p { self.mesh.positions.extend(q); self.mesh.colors.extend(paint); } self.mesh.triangles += 1; });
            tri([rim(i, -1.0), rim(j, -1.0), rim(j, 1.0)]); tri([rim(i, -1.0), rim(j, 1.0), rim(i, 1.0)]);
            for side in [-1.0, 1.0] { tri([add(at, [side * thick / 2.0, 0.0, 0.0]), rim(i, side), rim(j, side)]); }
        }
    }
    /// Whether a visitor of radius `r` at (x, z) is in something. Only what stands between the ankles and
    /// the top of the head stops one.
    pub fn solid(&self, x: f32, z: f32, r: f32) -> bool {
        self.hits.iter().any(|(at, size)| at[1] - size[1] / 2.0 < 1.6 && at[1] + size[1] / 2.0 > 0.15 && (x - at[0]).abs() < size[0] / 2.0 + r && (z - at[2]).abs() < size[2] / 2.0 + r)
    }
}
impl Place {
    /// Whether nothing stands between two points, so that words behind a wall are not shown.
    pub fn sees(&self, from: V3, to: V3) -> bool {
        // The last bit is left out: a sign hangs on something.
        !self.hits.iter().any(|(at, size)| {
            let (mut near, mut far) = (0.0f32, 0.97f32);
            for i in 0..3 {
                let (d, lo, hi) = (to[i] - from[i], at[i] - size[i] / 2.0 - from[i], at[i] + size[i] / 2.0 - from[i]);
                if d.abs() < 1e-6 { if lo > 0.0 || hi < 0.0 { return false; } continue; }
                near = near.max((lo / d).min(hi / d)); far = far.min((lo / d).max(hi / d));
            }
            near < far
        })
    }
}
/// Where the notebook's desk, the directory and the report desk stand, and where one arrives.
pub const DESK: V3 = [0.0, 0.0, -2.6];
pub const DIRECTORY: V3 = [3.7, 0.0, 9.4];
pub const REPORTS: V3 = [-3.7, 0.0, 9.4];
pub const ARCHIVE_START: (f32, f32) = (0.0, 3.2);
pub const ATRIUM_START: (f32, f32) = (0.0, 24.0);
/// The doorway between the two rooms.
pub const THRESHOLD: f32 = 5.0;
const SIGNS: u32 = 0xdee5cf;

/// The archive and the concourse, one floor with a doorway between. `visitor` is the line on the back wall.
pub fn mall(visitor: &str) -> Place {
    let mut p = Place::default();
    p.block([0.0, -0.15, 0.0], [10.0, 0.3, 10.0], 0x535751);
    p.block([0.0, 1.5, -5.0], [10.0, 3.0, 0.3], 0x667168);
    p.block([0.0, 2.85, 5.0], [2.8, 0.3, 0.3], 0x667168);
    for side in [-1.0f32, 1.0] {
        p.block([side * 3.2, 1.5, 5.0], [3.6, 3.0, 0.3], 0x667168);
        p.block([side * 5.0, 1.5, 0.0], [0.3, 3.0, 10.0], 0x596561);
        for i in 0..3 {
            let z = -3.3 + i as f32 * 2.0;
            p.block([side * 3.9, 0.85, z], [0.7, 1.7, 1.35], 0x323c40);
            for level in 0..3 { p.block([side * 3.51, 0.3 + level as f32 * 0.55, z], [0.10, 0.08, 1.35], 0x77867e); }
        }
    }
    for i in 0..4 { p.lit([0.0, 2.9, -3.3 + i as f32 * 2.2], [2.6, 0.10, 0.25], 0xd9debf); }
    p.block(add(DESK, [0.0, 0.45, 0.0]), [2.2, 0.9, 0.65], 0x556665);
    p.sign("ARCHIVE • 01", [0.0, 2.15, -4.8], 0.51, 0xffffff, 1.0);
    // The original lays this line lower; here it stands clear of the sign above it and of the desk.
    if !visitor.is_empty() { p.sign(visitor, [0.0, 1.62, -4.8], 0.24, 0xffffff, 1.0); }
    // The concourse.
    p.block([0.0, -0.15, 16.0], [18.0, 0.3, 22.0], 0x6b716c);
    p.block([0.0, 2.5, 27.0], [18.0, 5.0, 0.3], 0x5e675e);
    for side in [-1.0f32, 1.0] {
        p.block([side * 9.0, 2.5, 16.0], [0.3, 5.0, 22.0], 0x69736b);
        p.block([side * 7.0, 2.5, 5.0], [4.0, 5.0, 0.3], 0x748079);
        // Shopfronts with closed shutters and warm sign bands.
        for i in 0..3 {
            let z = 9.0 + i as f32 * 6.5;
            p.block([side * 8.73, 1.6, z], [0.20, 3.1, 4.3], 0x354448);
            p.lit([side * 8.60, 3.36, z], [0.22, 0.40, 4.3], 0xbea984);
            for slat in 0..7 { p.look([side * 8.57, 0.45 + slat as f32 * 0.38, z], [0.06, 0.035, 4.1], 0x637574); }
            p.block([side * 6.0, 2.45, z - 2.7], [0.52, 4.9, 0.52], 0xb1afa1);
            p.look([side * 6.0, 0.2, z - 2.7], [0.69, 0.4, 0.69], 0x4b625d);
            p.look([side * 6.0, 4.72, z - 2.7], [0.72, 0.35, 0.72], 0x4b625d);
        }
        p.look([side * 4.9, 0.006, 16.0], [0.22, 0.012, 21.5], 0xa7a794);
        p.look([side * 5.2, 0.008, 16.0], [0.12, 0.014, 21.5], 0x354c46);
        for i in 0..10 { p.look([side * 6.0, 0.008, 6.0 + i as f32 * 2.0], [1.8, 0.014, 0.025], 0x454c47); }
        p.block([side * 6.8, 0.24, 20.0], [2.2, 0.48, 0.64], 0x706856);
        p.look([side * 6.8, 0.52, 20.0], [2.2, 0.07, 0.64], 0xaf9b77);
        p.look([side * 1.36, 1.35, 5.2], [0.20, 2.7, 0.16], 0xaeab91);
    }
    p.block([0.0, 4.0, 5.0], [10.0, 2.0, 0.3], 0x748079);
    p.look([0.0, 5.03, 16.0], [18.0, 0.15, 22.0], 0x414947);
    for i in 0..5 { let z = 7.5 + i as f32 * 4.3; p.look([0.0, 4.90, z], [7.8, 0.08, 0.12], 0xb6b7a2); p.lit([0.0, 4.78, z], [3.2, 0.12, 0.28], 0xd8d5b4); }
    // A basin of still water with a dry way round it.
    p.block([0.0, 0.30, 15.0], [4.6, 0.60, 3.4], 0x8a9c91);
    p.look([0.0, 0.614, 15.0], [4.05, 0.024, 2.85], 0x3e6c6c);
    for i in 0..5 { p.look([-1.65 + i as f32 * 0.82, 0.63, 15.0], [0.018, 0.009, 2.78], 0x659b90); }
    p.look([0.0, 0.65, 15.0], [0.45, 0.12, 0.45], 0xbcc0a9);
    p.block(add(DIRECTORY, [0.0, 0.65, 0.0]), [0.78, 1.3, 0.45], 0x3a4a49);
    p.lit(add(DIRECTORY, [0.0, 1.25, 0.24]), [0.67, 0.42, 0.05], 0x93b7aa);
    p.sign("DIRECTORY", add(DIRECTORY, [0.0, 1.76, 0.26]), 0.28, SIGNS, 1.0);
    p.block(add(REPORTS, [0.0, 0.55, 0.0]), [1.25, 1.1, 0.55], 0x414f4c);
    p.lit(add(REPORTS, [0.0, 1.13, 0.28]), [1.05, 0.54, 0.05], 0x6f9480);
    p.sign("CORE", add(REPORTS, [0.0, 1.80, 0.30]), 0.30, SIGNS, 1.0);
    p.sign("OFFLINE REPORT", add(REPORTS, [0.0, 1.53, 0.31]), 0.20, SIGNS, 1.0);
    p.sign("LIMINAL OS  /  CENTRAL ATRIUM", [0.0, 3.7, 5.20], 0.50, SIGNS, 1.0);
    p.sign("ARCHIVE 01", [0.0, 2.95, 5.35], 0.30, SIGNS, 1.0);
    p.sign("CLOSED WINGS", [0.0, 2.8, 26.79], 0.39, SIGNS, -1.0);
    p.look([0.0, 2.68, 5.2], [2.9, 0.18, 0.16], 0xaeab91);
    p
}
/// Both rooms have one still light. The faint sun only tells one side of a box from the other.
pub fn mall_air() -> Air { Air { sun: [0.35, 0.8, 0.48], sun_color: [0.34, 0.34, 0.31], ambient: [0.62, 0.64, 0.61], fog: rgb(0x171c26), zenith: rgb(0x171c26), density: 0.006, night: 0.55, wet: 0.0 } }

/// The court by the road.
pub fn court() -> Place {
    let mut p = Place::default();
    // Weeds and branches fall as this edition's own random numbers have them; the engine's are others.
    let mut rng = Rng::new(704);
    let mut between = |a: f32, b: f32| a + (b - a) * rng.next_u32() as f32 / u32::MAX as f32;
    p.look([0.0, -0.05, -40.0], [120.0, 0.1, 250.0], 0x37363a);
    for i in 0..24 { p.look([0.0, 0.004, 12.0 - i as f32 * 4.5], [0.13, 0.012, 2.2], 0x8e8568); }
    for side in [-1.0f32, 1.0] {
        p.look([side * 8.0, 0.055, -22.0], [5.0, 0.11, 110.0], 0x69635e);
        for i in 0..48 { p.look([side * 5.45, 0.07, 20.0 - i as f32 * 2.0], [0.24, 0.14, 1.98], 0x898380); }
        for i in 0..8 {
            let z = 17.0 - i as f32 * 14.0;
            p.look([side * 6.0, 4.0, z], [0.18, 8.0, 0.18], 0x473a33);
            p.look([side * 6.0, 7.4, z], [2.6, 0.15, 0.15], 0x403633);
            for wire in [-1.0, 0.0, 1.0] {
                let x = side * 6.0 + wire;
                p.look([x, 7.56, z], [0.1, 0.3, 0.1], 0x202328);
                for j in 0..14 {
                    let sag = |j: i32| 7.67 - (j as f32 * PI / 14.0).sin() * 0.64;
                    let (a, b) = (sag(j), sag(j + 1));
                    p.tipped([x, (a + b) / 2.0, z - j as f32 - 0.5], [0.022, 0.022, 1.03], 0x201e20, (b - a).atan());
                }
            }
            if side > 0.0 { continue; }
            for k in 0..6 {
                let z = z - k as f32 * 2.0;
                p.look([-8.6, 1.97, z + 1.0], [0.5, 4.0, 0.19], 0x484340);
                p.look([-8.9, 3.9, z], [0.6, 0.35, 2.04], 0x796a56);
                for slat in 0..15 { p.look([-8.87, 0.32 + slat as f32 * 0.22, z], [0.12, 0.024, 1.8], 0x1d2224); }
                p.look([-8.98, 2.0, z], [0.1, 3.0, 1.8], 0x323537);
            }
            if [1, 2, 4, 6].contains(&i) { branch(&mut p, [-6.62, 0.0, z - 3.1], [0.12, 3.6, 0.17], 0.16, 5, &mut between); }
            p.look([-8.47, 4.28, z - 6.0], [1.0, 0.35, 13.98], 0x343533);
            p.look([-14.0, 3.0, z - 6.0], [10.0, 5.0 + (i % 4) as f32, 13.95], 0x524f4d);
            p.look([-4.6, 5.0, z], [3.0, 0.07, 0.07], 0x312d2a);
            p.lit([-3.2, 4.88, z], [0.6, 0.12, 0.4], 0xffc683);
        }
    }
    for i in 0..110 {
        let (side, z) = (if i % 2 == 1 { 1.0 } else { -1.0 }, between(-45.0, 12.0));
        for _ in 0..6 { let at = [side * between(5.2, 5.5), 0.078, z + between(-0.13, 0.13)]; let size = [0.014, between(0.08, 0.31), 0.016]; let lean = between(-0.86, 0.86); p.tipped(at, size, 0x665740, lean); }
    }
    for i in 0..18 { bay(&mut p, 11.0 - i as f32 * 5.0); }
    // The blade sign faces the traffic.
    p.look([5.4, 3.65, 1.0], [1.45, 5.7, 0.36], 0x392827);
    for side in [-1.0, 1.0] { p.look([5.4 + side * 0.68, 3.65, 1.2], [0.045, 5.65, 0.04], 0x97573e); }
    for i in [0.0, 1.0] { p.look([5.4, 0.82 + i * 5.66, 1.2], [1.44, 0.075, 0.06], 0x6d5143); p.look([5.4 + i * 0.38 - 0.19, 0.43, 1.0], [0.11, 0.86, 0.11], 0x453b39); }
    p.look([5.4, 6.78, 1.0], [1.52, 0.41, 0.26], 0x212626);
    p.sign("M O T O R   C O U R T", [5.4, 6.78, 1.2], 0.13, 0xe6cba6, 1.0);
    for (i, letter) in "MOTEL".chars().enumerate() { p.sign(&letter.to_string(), [5.4, 5.7 - i as f32 * 1.03, 1.25], 1.05, if i == 3 { 0x582d28 } else { 0xff9971 }, 1.0); }
    for z in [-23.0, -57.0] {
        p.look([0.0, 5.0, z], [12.0, 0.044, 0.05], 0x29272a);
        p.look([0.0, 4.46, z], [0.44, 1.16, 0.36], 0x282628);
        p.lit([0.0, 4.8, z + 0.2], [0.24, 0.24, 0.06], 0xff3921);
    }
    truck(&mut p);
    p
}
fn branch(p: &mut Place, base: V3, way: V3, width: f32, depth: u32, between: &mut impl FnMut(f32, f32) -> f32) {
    let long = |v: V3| v.iter().map(|x| x * x).sum::<f32>().sqrt();
    let (len, unit) = (long(way), |v: V3| { let l = long(v).max(1e-6); v.map(|x| x / l) });
    let up = unit(way);
    let side = unit([up[1], -up[0], 0.0]);
    let deep = [up[1] * side[2] - up[2] * side[1], up[2] * side[0] - up[0] * side[2], up[0] * side[1] - up[1] * side[0]];
    p.leaning(add(base, way.map(|x| x / 2.0)), [side.map(|x| x * width), up.map(|x| x * (len + width)), deep.map(|x| x * width)], 0x302c29);
    if depth == 0 { return; }
    for _ in 0..3 {
        let arm = unit([up[0] + between(-0.81, 0.81), up[1] + 0.11, up[2] + between(-0.93, 0.93)]);
        let far = len * between(0.5, 0.75);
        branch(p, add(base, way), arm.map(|x| x * far), width * 0.61, depth - 1, between);
    }
}
fn bay(p: &mut Place, z: f32) {
    p.look([12.0, 3.1, z], [6.0, 6.2, 5.0], 0xa0907e);
    p.look([7.1, 3.2, z + 2.45], [0.15, 6.4, 0.15], 0x453a34);
    for level in 0..2 {
        let y = level as f32 * 3.0 + 0.14;
        p.look([8.0, y + 2.96, z], [2.5, 0.22, 5.0], 0x80756a);
        p.look([8.97, y + 1.1, z - 1.44], [0.12, 2.2, 1.18], 0x35484a);
        p.look([8.85, y + 1.0, z - 1.04], [0.1, 0.09, 0.08], 0xbe945e);
        p.look([8.91, y + 1.52, z + 0.76], [0.2, 1.5, 2.15], 0x282729);
        let on = (z as i32 + level) % 3 == 0;
        for i in 0..10 { solid(&mut p.lists[0], [8.79, y + 0.91 + i as f32 * 0.137, z + 0.76], [0.05, 0.12, 1.95], if on { 0xb57843 } else { 0x494b49 }, on, 0.0); }
        p.lit([8.77, y + 2.42, z - 1.46], [0.18, 0.18, 0.46], 0xffd794);
        if level > 0 || z <= -21.0 {
            p.look([7.1, y + 1.0, z], [0.05, 0.07, 5.0], 0x3e3c39);
            for i in 0..20 { p.look([7.1, y + 0.5, z - 2.5 + i as f32 * 0.25], [0.025, 1.0, 0.025], 0x393635); }
        }
    }
}
fn truck(p: &mut Place) {
    let mut at = |x: f32, y: f32, z: f32, size: V3, tint: u32| p.look([x - 4.08, y, z + 1.15], size, tint);
    at(0.0, 1.1, 2.37, [0.33, 0.06, 0.02], 0x171718); at(0.0, 0.68, 2.38, [0.43, 0.18, 0.04], 0xaea489); at(0.0, 0.72, 2.4, [0.32, 0.04, 0.02], 0x333330);
    for i in 0..6 { at(-0.74 + i as f32 * 0.29, 1.06, 1.36, [0.025, 0.06, 1.8], 0x36332d); }
    for s in [-1.0f32, 1.0] {
        at(0.94 * s, 0.74, 0.0, [0.11, 0.16, 4.7], 0x5f675b); at(0.97 * s, 1.0, -0.94, [0.09, 0.055, 0.25], 0x242527); at(1.05 * s, 1.29, -1.0, [0.28, 0.19, 0.14], 0x333435);
        at(0.78 * s, 0.68, 2.38, [0.19, 0.065, 0.03], 0xba9674); at(0.84 * s, 1.48, 0.38, [0.09, 0.43, 0.07], 0x56554d);
        at(0.9 * s, 1.17, 1.42, [0.12, 0.32, 1.83], 0x48524d); at(0.78 * s, 0.8, 2.37, [0.19, 0.33, 0.05], 0x982f23);
        for z in [-1.14, 0.31] { at(0.89 * s, 1.34, z, [0.09, 0.68, 0.09], 0x595c50); }
    }
    at(0.0, 1.48, 0.38, [0.05, 0.41, 0.075], 0x4f564a); at(0.0, 0.72, 0.0, [1.92, 0.65, 4.7], 0x48524d); at(0.0, 1.35, -0.41, [1.81, 0.63, 1.6], 0x212629);
    at(0.0, 1.7, -0.41, [1.91, 0.1, 1.69], 0x65685c); at(0.0, 1.16, 2.28, [1.86, 0.3, 0.14], 0x46504c); at(0.0, 0.51, 2.38, [2.0, 0.13, 0.2], 0x8b8980);
    for s in [-1.0f32, 1.0] { for z in [-1.6, 1.5] {
        p.wheel([s * 0.89 - 4.08, 0.42, z + 1.15], 0.36, 0.415, 0x1f2021);
        for r in [0.23, 0.13] { p.wheel([s * (1.1 - r * 0.16) - 4.08, 0.42, z + 1.15], 0.07, r, if r > 0.2 { 0x6f665d } else { 0x333230 }); }
    } }
}
/// The light over the court at an hour of this computer's clock, under the clouds and mist it always has:
/// the original's own picture while it asks nobody for the weather.
pub fn court_air(hour: f32) -> Air {
    let lerp = |a: V3, b: V3, k: f32| [0, 1, 2].map(|i| a[i] + (b[i] - a[i]) * k);
    let day = if (6.0..20.0).contains(&hour) { 1.0 } else { 0.0 };
    const CLOUDS: f32 = 0.92;
    let sky = lerp(rgb(0x202939), lerp(rgb(0x7190a8), rgb(0xaaa29c), CLOUDS), day);
    let over = lerp(rgb(0x8692b3), rgb(0xe2e6eb), day).map(|v| v * (0.42 + 0.26 * day));
    let sun = rgb(0xffdcb4).map(|v| v * (0.16 + day * (0.92 - CLOUDS * 0.79)));
    Air { sun: [0.45, 0.64, 0.62], sun_color: sun, ambient: over, fog: sky.map(|v| v * 0.88), zenith: sky, density: 0.018, night: 1.0 - day * 0.6, wet: 0.0 }
}
/// Rain around the camera. It is scenery and falls the same way every time.
pub fn rain(at: V3, seconds: f64) -> Vec<f32> {
    let mut out = Vec::with_capacity(800 * STRIDE);
    for i in 0..800u32 {
        let h = |k: u32| (i.wrapping_mul(2_654_435_761).wrapping_add(k.wrapping_mul(0x9E37_79B9)) ^ (i << 7)).wrapping_mul(0x85EB_CA6B) as f32 / u32::MAX as f32;
        let fall = (f64::from(h(3)) * 5.5 + seconds * 9.0).rem_euclid(5.5) as f32;
        let (x, z) = (h(1) * 14.0 - 7.0, h(2) * 26.0 - 17.0);
        // None falls so close to the eyes that it is a bar across the picture.
        if x.hypot(z) < 1.6 { continue; }
        solid(&mut out, [at[0] + x - fall * 0.04, at[1] + 4.0 - fall, at[2] + z], [0.012, 0.14, 0.012], 0xa9b3bd, false, 0.0);
    }
    out
}

/// The roofs under the shuttle, with its four pads.
pub fn roofs() -> Place {
    let mut p = Place::default();
    p.look([0.0, -22.0, 0.0], [190.0, 1.0, 190.0], 0x27303b);
    for x in -5i32..6 { for z in -5i32..6 {
        let edge = x.abs() >= 4 || z.abs() >= 4;
        let top = if edge { (x * 17 - z * 11).rem_euclid(23) as f32 + 2.0 } else { (x * 13 + z * 7 + x * z).rem_euclid(10) as f32 - 14.0 };
        let roof = [x as f32 * 13.0, top, z as f32 * 13.0];
        p.look(add(roof, [0.0, -(22.0 + top) / 2.0, 0.0]), [10.0, 22.0 + top, 9.0], if x % 2 != 0 { 0x4c565b } else { 0x5e5d5a });
        p.look(roof, [10.4, 0.32, 9.4], 0x827b72);
        for floor in 1..4 {
            let on = (x + z + floor) % 4 == 0;
            solid(&mut p.lists[0], add(roof, [0.0, -floor as f32 * 2.0, 4.51]), [8.0, 0.48, 0.08], if on { 0xe8cb93 } else { 0x28343b }, on, 0.0);
        }
    } }
    for (pad, name) in PADS.iter().zip(NAMES) {
        p.look(add(*pad, [0.0, -11.1, 0.0]), [11.8, 22.0, 11.8], 0x494b4b);
        p.look(add(*pad, [0.0, -0.1, 0.0]), [12.0, 0.2, 12.0], 0x697977);
        for side in [-1.0, 1.0] {
            p.lit(add(*pad, [5.0 * side, 0.02, 0.0]), [0.18, 0.04, 10.0], 0xece3c7);
            p.lit(add(*pad, [0.0, 0.02, 5.0 * side]), [10.0, 0.04, 0.18], 0xece3c7);
            p.lit(add(*pad, [1.3 * side, 0.02, 0.0]), [0.44, 0.04, 4.2], 0xdec67f);
        }
        p.lit(add(*pad, [0.0, 0.02, 0.0]), [2.6, 0.04, 0.44], 0xdec67f);
        p.sign(&name.to_uppercase(), add(*pad, [0.0, 1.3, -5.0]), 0.94, 0xffffff, 0.0);
    }
    p
}
pub fn roofs_air() -> Air { Air { sun: [0.5, 0.62, 0.6], sun_color: rgb(0xffd3a6).map(|v| v * 0.55), ambient: rgb(0xd5e1df).map(|v| v * 0.6), fog: rgb(0x948887), zenith: rgb(0x776b67), density: 0.011, night: 0.4, wet: 0.0 } }
/// The shuttle, leaning into its way, its crate while it carries one, and the posts of the pad it flies to.
pub fn shuttle(at: V3, velocity: V3, loaded: bool, goal: Option<V3>) -> (Vec<f32>, Mesh) {
    let mut p = Place::default();
    if let Some(g) = goal { for a in [-1.0, 1.0] { for b in [-1.0, 1.0] { p.lit(add(g, [a * 5.0, 1.35, b * 5.0]), [0.14, 2.7, 0.14], 0xffca69); } } }
    let ((sx, cx), (sz, cz)) = ((velocity[2] * 0.012).sin_cos(), (-velocity[0] * 0.019).sin_cos());
    // About z, then about x: the order of the original's turn with nothing turned about y.
    let turn = |v: V3| { let v = [v[0] * cz - v[1] * sz, v[0] * sz + v[1] * cz, v[2]]; [v[0], v[1] * cx - v[2] * sx, v[1] * sx + v[2] * cx] };
    let mut part = |c: V3, size: V3, tint: u32| p.leaning(add(at, turn(c)), [turn([size[0], 0.0, 0.0]), turn([0.0, size[1], 0.0]), turn([0.0, 0.0, size[2]])], tint);
    part([0.0; 3], [1.7, 0.65, 3.1], 0xd2cab2); part([0.0, 0.4, -0.6], [1.35, 0.55, 1.45], 0x253948);
    if loaded { part([0.0, 0.56, 0.85], [1.35, 0.6, 1.05], 0xc37f3e); }
    for s in [-1.0, 1.0] {
        part([s * 1.22, 0.0, 0.0], [0.86, 0.3, 1.6], 0x847c68); part([s * 1.65, 0.0, 0.0], [0.55, 0.7, 2.15], 0x34424a);
        part([s * 1.65, 0.0, 1.1], [0.36, 0.3, 0.08], 0xb1f2df); part([s * 0.65, -0.46, 0.0], [0.2, 0.32, 2.0], 0x202a31);
    }
    (std::mem::take(&mut p.lists[0]), p.mesh)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_two_rooms_are_one_way_through_and_closed_all_round() {
        let p = mall("Visitor: Ada");
        const R: f32 = 0.28;
        assert!(!p.solid(ARCHIVE_START.0, ARCHIVE_START.1, R) && !p.solid(ATRIUM_START.0, ATRIUM_START.1, R));
        // From the archive through the doorway to the basin, and round it.
        for i in 0..90 { let z = 3.2 + i as f32 * 0.1; assert!(!p.solid(0.0, z, R), "the way is free at {z}"); }
        assert!(p.solid(0.0, 15.0, R) && !p.solid(3.2, 15.0, R), "the basin, and the way round it");
        for (x, z) in [(0.0, -5.0), (5.0, 0.0), (-5.0, 0.0), (9.0, 16.0), (-9.0, 16.0), (0.0, 27.0), (3.0, 5.0), (7.0, 5.0)] { assert!(p.solid(x, z, R), "a wall at {x}, {z}"); }
        for d in [DESK, DIRECTORY, REPORTS] { assert!(p.solid(d[0], d[2], R)); }
        assert!(p.signs.iter().any(|s| s.words == "Visitor: Ada") && !mall("").signs.iter().any(|s| s.words.starts_with("Visitor")));
    }
    #[test]
    fn words_are_read_through_the_doorway_and_not_through_a_wall() {
        let p = mall("");
        let back = [0.0, 2.15, -4.8];
        assert!(p.sees([0.0, 1.5, 3.2], back) && p.sees([0.0, 1.5, 9.0], back) && !p.sees([6.0, 1.5, 9.0], back));
    }
    #[test]
    fn every_place_is_whole_numbers_the_renderer_takes() {
        for p in [mall(""), court(), roofs()] {
            assert!(p.lists.iter().all(|l| l.len() % STRIDE == 0 && l.iter().all(|v| v.is_finite())) && !p.lists[0].is_empty());
            assert!(p.mesh.positions.len() == p.mesh.colors.len() && p.mesh.positions.len() == p.mesh.triangles * 9 && p.mesh.positions.iter().all(|v| v.is_finite()));
        }
        let (list, mesh) = shuttle([1.0, 2.0, 3.0], [4.0, 0.0, -5.0], true, Some(PADS[1]));
        assert_eq!((list.len(), mesh.triangles), (4 * STRIDE, 11 * 12));
        assert_eq!(shuttle([0.0; 3], [0.0; 3], false, None).1.triangles, 10 * 12);
    }
    #[test]
    fn rain_stays_round_the_camera_and_moves() {
        let (a, b) = (rain([2.0, 1.5, -10.0], 1.0), rain([2.0, 1.5, -10.0], 1.1));
        assert!(a != b && a.chunks(STRIDE).all(|d| (d[0] - 2.0).abs() < 7.5 && (d[2] + 14.0).abs() < 13.5 && d[1] > -0.2 && d[1] < 5.6));
    }
    #[test]
    fn the_court_is_darker_at_night() { assert!(court_air(12.0).ambient[0] > court_air(23.0).ambient[0] && court_air(23.0).night > court_air(12.0).night); }
}
