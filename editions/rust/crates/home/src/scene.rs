//! The 3D view of the owner's room as lists of numbers for the city's renderer (src/ui/home/scene.mjs):
//! fourteen for each solid, sorted by shape. The room is a box that is looked into: a wall that stands
//! between the camera and the room is left out, with what hangs on it. The light of every lamp is mixed
//! into the colours here. The original's second, richer look needs the city's cinematic renderer, which
//! this edition does not have.
use crate::finish::{floor_rects, wall_rects, Rect};
use crate::plan::{lamps_of, light_at, mood, owner_solids, solids_of, Lamp, Owner, With, THICK};
use crate::room::{bytes, halves, Level, Mesh, Mood, Room, Size, Thing};
use liminal_core::home::catalog::{Part, Sits};
use std::f64::consts::PI;

pub const FOV: f64 = 34.0 * PI / 180.0;
pub const INSIDE_FOV: f64 = 68.0 * PI / 180.0;
/// How high the owner's eyes are.
pub const EYE: f64 = 1.5;
pub const TILT: (f64, f64) = (0.12, 1.45);
pub const ZOOM: (f64, f64) = (0.55, 3.2);
type V3 = [f64; 3];
/// Sixteen numbers, column by column, with depth from -1 to 1.
pub type Mat = [f32; 16];

// ---- cameras
/// Looking into the room from outside; `x` and `z` move the point that is looked at.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cam { pub yaw: f64, pub tilt: f64, pub zoom: f64, pub x: f64, pub z: f64 }
pub const HOME_CAM: Cam = Cam { yaw: 0.5, tilt: 0.62, zoom: 1.0, x: 0.0, z: 0.0 };
#[derive(Clone, Debug, PartialEq)]
pub struct Shot { pub eye: V3, pub target: V3, view: Mat, pub fov: f64, pub aspect: f64, pub shift: f64, pub view_proj: Mat, pub forward: V3 }
fn hypot(v: &[f64]) -> f64 { v.iter().map(|x| x * x).sum::<f64>().sqrt() }
fn look_at(eye: V3, target: V3) -> Mat {
    let unit = |v: V3| { let l = hypot(&v); let l = if l == 0.0 { 1.0 } else { l }; v.map(|x| x / l) };
    let z = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
    let x = unit([z[2], 0.0, -z[0]]);
    let y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    let dot = |a: V3| -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    [x[0], y[0], z[0], 0.0, x[1], y[1], z[1], 0.0, x[2], y[2], z[2], 0.0, dot(x), dot(y), dot(z), 1.0].map(|v| v as f32)
}
fn shot(eye: V3, target: V3, fov: f64, aspect: f64, near: f64, far: f64, shift: f64) -> Shot {
    let view = look_at(eye, target);
    let (f, nf) = (1.0 / (fov / 2.0).tan(), 1.0 / (near - far));
    let mut p = [0f32; 16];
    p[0] = (f / aspect) as f32; p[5] = f as f32; p[10] = ((far + near) * nf) as f32; p[11] = -1.0; p[14] = (2.0 * far * near * nf) as f32; p[8] = -shift as f32;
    let view_proj = std::array::from_fn(|i| (0..4).map(|k| f64::from(p[k * 4 + i % 4]) * f64::from(view[i / 4 * 4 + k])).sum::<f64>() as f32);
    let d = [0, 1, 2].map(|i| target[i] - eye[i]);
    let n = hypot(&d);
    Shot { eye, target, view, fov, aspect, shift, view_proj, forward: d.map(|v| v / if n == 0.0 { 1.0 } else { n }) }
}
/// `shift` is the share of the picture's left side that a panel covers: the room is fitted into the rest.
pub fn camera_of(cam: Cam, aspect: f64, size: Size, shift: f64) -> Shot {
    let reach = hypot(&[size.w, size.d]) / 2.0 + size.h * 0.35;
    let d = reach / (FOV / 2.0).sin() * (1.12 / (aspect * (1.0 - shift))).max(1.0) * 0.92 / cam.zoom;
    let (up, out) = (cam.tilt.sin(), cam.tilt.cos());
    let target = [size.w / 2.0 + cam.x, size.h * 0.26, size.d / 2.0 + cam.z];
    let eye = [target[0] + cam.yaw.sin() * out * d, target[1] + up * d, target[2] + cam.yaw.cos() * out * d];
    shot(eye, target, FOV, aspect, (d * 0.05).max(0.1), d + 60.0, shift)
}
/// Standing in it. `yaw` 0 looks north.
pub fn inside_of(me: &Owner, pitch: f64, aspect: f64, size: Size, rise: f64, fov: f64) -> Shot {
    let p = pitch.clamp(-1.2, 1.2);
    let c = p.cos();
    let eye = [me.x, (size.h - 0.25).min(me.y + EYE + rise), me.z];
    let dir = [me.yaw.sin() * c, p.sin(), -me.yaw.cos() * c];
    shot(eye, [0, 1, 2].map(|i| eye[i] + dir[i]), fov, aspect, 0.05, 80.0, 0.0)
}
/// Between two cameras, for the walk to the PC's screen. `t` from 0 to 1.
pub fn between(a: &Shot, b: &Shot, t: f64) -> Shot {
    let k = t * t * (3.0 - 2.0 * t);
    let m = |p: V3, q: V3| [0, 1, 2].map(|i| p[i] + (q[i] - p[i]) * k);
    shot(m(a.eye, b.eye), m(a.target, b.target), a.fov + (b.fov - a.fov) * k, a.aspect, 0.05, 120.0, a.shift * (1.0 - k))
}
/// The camera that has a thing's screen before it.
pub fn facing(t: &Thing, y: f64, aspect: f64) -> Shot {
    let [sx, sy, sz, _, high, deep] = t.piece.solids.iter().find(|s| s.2 == "$screen").unwrap_or(&t.piece.solids[0]).1;
    let ((x, z), (ex, ez), h) = (t.spot(sx, sz + deep / 2.0), t.spot(sx, sz + deep / 2.0 + (high * 1.05).max(0.28)), y + sy + high / 2.0);
    shot([ex, h + 0.02, ez], [x, h, z], 50.0 * PI / 180.0, aspect, 0.02, 40.0, 0.0)
}
/// Which walls stand between the camera and the room: north, east, south, west.
pub fn hidden_walls(size: Size, eye: V3) -> [bool; 4] { [eye[2] < -THICK, eye[0] > size.w + THICK, eye[2] > size.d + THICK, eye[0] < -THICK] }

// ---- pointing
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ray { pub from: V3, pub dir: V3 }
impl Ray { fn along(&self, t: f64) -> V3 { [0, 1, 2].map(|i| self.from[i] + self.dir[i] * t) } }
impl Shot {
    /// The line of sight through a place of the picture, from -1 to 1 right and up.
    pub fn ray(&self, nx: f64, ny: f64) -> Ray {
        let v = self.view.map(f64::from);
        let t = (self.fov / 2.0).tan();
        let (a, b) = ((nx - self.shift) * t * self.aspect, ny * t);
        let d = [0, 1, 2].map(|i| v[i * 4] * a + v[i * 4 + 1] * b - v[i * 4 + 2]);
        let n = hypot(&d);
        Ray { from: self.eye, dir: d.map(|c| c / n) }
    }
}
fn hit_box(r: &Ray, lo: V3, hi: V3) -> Option<f64> {
    let (mut a, mut b) = (0f64, f64::INFINITY);
    for i in 0..3 {
        if r.dir[i].abs() < 1e-9 { if r.from[i] < lo[i] || r.from[i] > hi[i] { return None; } continue; }
        let (s, e) = ((lo[i] - r.from[i]) / r.dir[i], (hi[i] - r.from[i]) / r.dir[i]);
        a = a.max(s.min(e)); b = b.min(s.max(e));
        if a > b { return None; }
    }
    Some(a)
}
/// The nearest thing on a line of sight and how far it is. It goes by a thing's own solids, so one can
/// point past a lamp's thin foot. `but` is left out.
pub fn pick_thing(room: &Room, lv: &[Level], ray: &Ray, hidden: [bool; 4], but: Option<&str>) -> Option<(usize, f64)> {
    let mut best: Option<(usize, f64)> = None;
    for (i, t) in room.things.iter().enumerate() {
        if Some(t.id.as_str()) == but || (t.part.sits == Sits::Wall && hidden[usize::from(t.rot)]) { continue; }
        let (y, (hx, hz), pad) = (lv[i].y, halves(t.part, t.rot), 0.06);
        if hit_box(ray, [t.x - hx - pad, y - pad, t.z - hz - pad], [t.x + hx + pad, y + t.part.size[1] + pad, t.z + hz + pad]).is_none() { continue; }
        for o in solids_of(t, y, None, With::default()) {
            let ([x, y, z], [sx, sy, sz]) = (o.at, o.size);
            if let Some(far) = hit_box(ray, [x - sx / 2.0 - 0.02, y - 0.02, z - sz / 2.0 - 0.02], [x + sx / 2.0 + 0.02, y + sy + 0.02, z + sz / 2.0 + 0.02]) { if best.is_none_or(|b| far < b.1) { best = Some((i, far)); } }
        }
    }
    best
}
/// A place for a thing. Only one on a wall has a height and a turn of its own.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Place { pub x: f64, pub z: f64, pub y: Option<f64>, pub rot: Option<u8> }
/// Where a thing in the hand would stand for a line of sight, or nothing when it points at nothing.
pub fn place_at(room: &Room, lv: &[Level], p: &Part, ray: &Ray, hidden: [bool; 4], but: Option<&str>) -> Option<Place> {
    let Size { w, d, h } = room.size;
    let level = match p.sits { Sits::Ceiling => h, _ => 0.0 };
    if p.sits == Sits::Wall {
        let mut best: Option<(f64, Place)> = None;
        for (i, axis, plane) in [(0u8, 2, 0.0), (1, 0, w), (2, 2, d), (3, 0, 0.0)] {
            if hidden[usize::from(i)] || ray.dir[axis].abs() < 1e-6 { continue; }
            let t = (plane - ray.from[axis]) / ray.dir[axis];
            if t <= 0.0 || best.is_some_and(|b| t > b.0) { continue; }
            let q = ray.along(t);
            if q[1] < -0.4 || q[1] > h + 0.4 || q[0] < -0.4 || q[0] > w + 0.4 || q[2] < -0.4 || q[2] > d + 0.4 { continue; }
            best = Some((t, Place { x: q[0], z: q[2], y: Some(if p.y == 0.0 { 0.0 } else { (q[1] - p.size[1] / 2.0).max(0.0) }), rot: Some(i) }));
        }
        return best.map(|b| b.1);
    }
    if ray.dir[1].abs() < 1e-6 { return None; }
    if p.sits == Sits::Top {
        let mut best: Option<(f64, Place)> = None;
        for (i, t) in room.things.iter().enumerate() {
            if but.is_some() && (Some(t.id.as_str()) == but || lv[i].under.is_some_and(|u| Some(room.things[u].id.as_str()) == but)) { continue; }
            for [ox, oz, tw, td, th] in t.part.tops {
                let k = (lv[i].y + th - ray.from[1]) / ray.dir[1];
                if k <= 0.0 || best.is_some_and(|b| k > b.0) { continue; }
                let (a, (cx, cz)) = (ray.along(k), t.spot(*ox, *oz));
                let (hx, hz) = if t.rot % 2 == 1 { (td / 2.0, tw / 2.0) } else { (tw / 2.0, td / 2.0) };
                if (a[0] - cx).abs() <= hx && (a[2] - cz).abs() <= hz { best = Some((k, Place { x: a[0], z: a[2], y: None, rot: None })); }
            }
        }
        let k = -ray.from[1] / ray.dir[1];
        if let Some((far, at)) = best { if k <= 0.0 || far < k { return Some(at); } }
    }
    let k = (level - ray.from[1]) / ray.dir[1];
    if k <= 0.0 { return None; }
    let q = ray.along(k);
    Some(Place { x: q[0].clamp(-1.0, w + 1.0), z: q[2].clamp(-1.0, d + 1.0), y: None, rot: None })
}

// ---- the lists
const GLOW: f64 = 0.66; // the renderer adds the day's light to what glows, so its colour is taken down or every lamp is white
/// The light the room is drawn under: the sun's direction, its colour, what comes from all sides, the haze
/// and the dark above. The lamps are already in the colours; this only tells the sides of a thing apart.
pub const SUN: [f32; 3] = [0.33, 0.86, 0.39];
pub const SUN_COLOR: [f32; 3] = [0.44, 0.43, 0.42];
pub const AMBIENT: [f32; 3] = [0.62, 0.62, 0.64];
pub const FOG: [f32; 3] = [0.035, 0.028, 0.055];
pub const ZENITH: [f32; 3] = [0.012, 0.01, 0.024];
pub const NIGHT: f32 = 0.62;
/// Boxes, wedges, cylinders and cones, fourteen numbers each.
pub type Lists = [Vec<f32>; 4];
#[derive(Clone, Copy)]
struct How { glow: bool, turn: f64, /** How much of its light is taken as falling from above: all, none, or half. */ up: Option<bool>, k: f64 }
const HOW: How = How { glow: false, turn: 0.0, up: None, k: 1.0 };
struct Scene<'a> { out: Lists, mood: &'a Mood, lamps: Vec<Lamp> }
impl Scene<'_> {
    fn add(&mut self, mesh: Mesh, [x, y, z]: V3, [sx, sy, sz]: V3, color: u32, how: How) {
        let c = bytes(color).map(|v| v / 255.0);
        let c = if how.glow { c.map(|v| v * GLOW * how.k) } else {
            let (m, l) = (self.mood, &self.lamps);
            let l = match how.up { None => half(light_at(m, l, x, y + sy / 2.0, z, true), around(m, l, x, y + sy / 2.0, z)), Some(true) => light_at(m, l, x, y + sy, z, true), Some(false) => around(m, l, x, y + sy / 2.0, z) };
            [0, 1, 2].map(|i| (c[i] * l[i].min(2.1) * 1.06 * how.k).min(1.4))
        };
        self.out[mesh as usize].extend([x, y, z, sx, sy, sz, c[0], c[1], c[2], how.turn, if how.glow { 3.0 } else { 0.0 }, 0.0, 0.0, 0.0].map(|v| v as f32));
    }
    fn cube(&mut self, at: V3, size: V3, color: u32, how: How) { self.add(Mesh::Box, at, size, color, how); }
    /// Twelve thin bright bars round a thing: it is in the hand, or chosen.
    fn frame(&mut self, t: &Thing, y: f64) {
        let ((hx, hz), e, b, how) = (halves(t.part, t.rot), 0.03, 0.018, How { glow: true, ..HOW });
        let (x0, x1, z0, z1, y0, y1) = (t.x - hx - e, t.x + hx + e, t.z - hz - e, t.z + hz + e, (y - e).max(0.004), y + t.part.size[1] + e);
        for yy in [y0, y1] {
            for z in [z0, z1] { self.cube([(x0 + x1) / 2.0, yy, z], [x1 - x0, b, b], 0xffe7a8, how); }
            for x in [x0, x1] { self.cube([x, yy, (z0 + z1) / 2.0], [b, b, z1 - z0], 0xffe7a8, how); }
        }
        for x in [x0, x1] { for z in [z0, z1] { self.cube([x, y0, z], [b, y1 - y0, b], 0xffe7a8, how); } }
    }
}
fn half(a: V3, b: V3) -> V3 { [0, 1, 2].map(|i| (a[i] + b[i]) / 2.0) }
/// Light on something upright, from every side: half of what a face turned straight to each lamp would get.
fn around(m: &Mood, lamps: &[Lamp], x: f64, y: f64, z: f64) -> V3 {
    let mut out = bytes(m.tint).map(|v| v / 255.0 * m.base * 0.94);
    for l in lamps {
        let d = hypot(&[l.x - x, l.y - y, l.z - z]);
        if d >= l.reach { continue; }
        let v = l.power * (1.0 - d / l.reach).powi(2) * 1.05;
        for (o, c) in out.iter_mut().zip(l.rgb) { *o += c * v; }
    }
    out
}
/// A rectangle is lit as a whole, so large ones are cut: light then falls off softly.
fn cut(rects: Vec<Rect>) -> Vec<Rect> {
    rects.into_iter().flat_map(|r| {
        let (a, b) = ((r.su / 0.55 - 0.01).ceil(), (r.sv / 0.55 - 0.01).ceil());
        if a * b == 1.0 { return vec![r]; }
        (0..(a * b) as u32).map(|n| { let n = f64::from(n); Rect { u: r.u + (n % a) * r.su / a, v: r.v + (n / a).floor() * r.sv / b, su: r.su / a, sv: r.sv / b, ..r } }).collect()
    }).collect()
}
/// How a room is drawn as solids: walls left out, the ceiling (only when standing inside), the thing in the hand and the chosen one.
#[derive(Clone, Copy, Default)]
pub struct Ask<'a> { pub with: With<'a>, pub hidden: [bool; 4], pub roof: bool, pub ghost: Option<&'a Thing>, pub chosen: Option<&'a str> }
pub fn build_scene(room: &Room, ask: Ask) -> Lists {
    let (all, Size { w, d, h }) = (room.with(ask.ghost), room.size);
    let lv = all.levels();
    let mut s = Scene { out: Lists::default(), mood: mood(&room.mood), lamps: lamps_of(&all, &lv, ask.with.screen) };
    // The floor on its slab.
    for r in cut(floor_rects(&room.floor, w, d)) { s.cube([r.u + r.su / 2.0, -0.03, r.v + r.sv / 2.0], [r.su, 0.03, r.sv], r.color, How { glow: r.glow, up: Some(true), ..HOW }); }
    s.cube([w / 2.0, -0.24, d / 2.0], [w + 2.0 * THICK, 0.21, d + 2.0 * THICK], room.trim, How { k: 0.55, ..HOW });
    // The walls. A wall's own u runs left to right as seen from inside the room.
    for i in 0..4 {
        let (len, nx, nz) = [(w, 0.0, -1.0), (d, 1.0, 0.0), (w, 0.0, 1.0), (d, -1.0, 0.0)][i];
        let at = |u: f64| match i { 0 => (u, 0.0), 1 => (w, u), 2 => (w - u, d), _ => (0.0, d - u) };
        let ((mx, mz), t, across) = (at(len / 2.0), THICK / 2.0 + 0.02, i % 2 == 1);
        let flat = |long: f64, high: f64, deep: f64| if across { [deep, high, long] } else { [long, high, deep] };
        let whole = if across { len } else { len + 2.0 * THICK };
        if ask.hidden[i] { s.cube([mx + nx * THICK / 2.0, 0.0, mz + nz * THICK / 2.0], flat(whole, 0.08, THICK), room.trim, How { k: 0.8, ..HOW }); continue; }
        s.cube([mx + nx * t, 0.0, mz + nz * t], flat(whole, h, THICK - 0.04), room.ceiling, How { k: 0.8, ..HOW });
        let mut slab = |u: f64, y: f64, su: f64, sy: f64, deep: f64, off: f64, color: u32, how: How| { let (x, z) = at(u); s.cube([x + nx * off, y, z + nz * off], flat(su, sy, deep), color, how); };
        for r in cut(wall_rects(&room.wall, len, h)) { slab(r.u + r.su / 2.0, r.v, r.su, r.sv, 0.02, 0.01, r.color, How { glow: r.glow, up: Some(false), ..HOW }); }
        slab(len / 2.0, 0.0, len, 0.12, 0.024, -0.012, room.trim, HOW); slab(len / 2.0, h - 0.07, len, 0.07, 0.04, -0.02, room.trim, HOW);
    }
    if ask.roof {
        for x in (0..w.ceil() as u32).map(f64::from) { for z in (0..d.ceil() as u32).map(f64::from) { let (sx, sz) = ((w - x).min(1.0), (d - z).min(1.0)); s.cube([x + sx / 2.0, h, z + sz / 2.0], [sx, 0.05, sz], room.ceiling, How { up: Some(false), ..HOW }); } }
    }
    for (t, l) in all.things.iter().zip(&lv) {
        let (held, picked) = (t.id == "ghost", Some(t.id.as_str()) == ask.chosen);
        if t.part.sits == Sits::Wall && ask.hidden[usize::from(t.rot)] && !held && !picked { continue; }
        // What stands on the floor darkens it a little.
        if t.part.sits == Sits::Floor && l.y == 0.0 {
            for [ox, oz, fw, fd] in t.feet() { let ((x, z), (a, b)) = (t.spot(ox, oz), if t.rot % 2 == 1 { (fd, fw) } else { (fw, fd) }); s.cube([x + 0.02, 0.001, z + 0.02], [a + 0.07, 0.003, b + 0.07], room.floor.b, How { k: 0.5, up: Some(true), ..HOW }); }
        }
        for o in solids_of(t, l.y, Some(&room.view), ask.with) { s.add(o.mesh, o.at, o.size, o.color, How { glow: o.glow, turn: if o.mesh == Mesh::Wedge { -f64::from(o.ridge) * PI / 2.0 } else { 0.0 }, k: if held { 1.25 } else { 1.0 }, up: None }); }
        if held || picked { s.frame(t, l.y); }
    }
    s.out
}
/// The owner, drawn apart from the room because they move.
pub fn build_owner(room: &Room, lv: &[Level], who: &Owner, screen: Option<u32>) -> Lists {
    let mut out = Lists::default();
    let (m, lamps, a) = (mood(&room.mood), lamps_of(room, lv, screen), who.yaw + PI);
    let (l, c, s) = (half(light_at(m, &lamps, who.x, 1.0, who.z, true), around(m, &lamps, who.x, 1.0, who.z)), a.cos(), a.sin());
    // The solids face south; a turn of the look (clockwise from above) is a turn the other way for the renderer.
    for o in owner_solids(&room.me, who.pose, who.stride) {
        let ([x, y, z], [sx, sy, sz], rgb) = (o.at, o.size, bytes(o.color));
        let c3 = [0, 1, 2].map(|i| (rgb[i] / 255.0 * l[i].min(2.0)).min(1.4));
        out[0].extend([who.x + x * c - z * s, who.y + y, who.z + x * s + z * c, sx, sy, sz, c3[0], c3[1], c3[2], -a, 0.0, 0.0, 0.0, 0.0].map(|v| v as f32));
    }
    out
}
