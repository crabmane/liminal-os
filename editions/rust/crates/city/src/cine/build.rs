//! Turns a city block, a room and what moves into the Cinematic look's instances (cine/build.mjs). The
//! city is the same one: every building, prop, door and sign stands where the city's rules put it, at
//! the same size, and the share of lit windows is the one it was given. What is added here is the
//! surface of things: ledges, parapets, fins, frames, leaves, kerbs. None of it stops a walker.
use super::{lamps::Lamp, materials::{front, windows_of, Mat}, shapes::{Fine, SHAPES}};
use crate::{atmosphere::{blend, season_look}, districts::{district, CHUNK, ROAD}, generate::{Block, Building}, interior::{Piece, Room}, kit::{part, slot_default}, looks::{looks, paint, Theme}, scene::{hex_rgb, Paint, STRIDE}, spaces::{id_number, roof_of}, types::{opens_of, type_of}};
use libm::{cos, pow, sin};
use std::f64::consts::PI;

type Rgb = [f64; 3];
/// A kind of solid that turns at its top and its middle (`solid` in cine.wgsl), beside those of `Paint`.
const LIMB: f64 = 5.0;
const PLAIN: f64 = Paint::Plain as u8 as f64;
const GLOW: f64 = Paint::Glow as u8 as f64;
const WATER: f64 = Paint::Water as u8 as f64;
fn shade(c: Rgb, f: f64) -> Rgb { c.map(|v| (v * f).min(1.0)) }
fn calm(c: Rgb, k: f64) -> Rgb { let l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; c.map(|v| v + (l - v) * k) }
fn ink(name: &str) -> Rgb { hex_rgb(paint(name).unwrap_or("#000000")) }
/// The decimals of a number, from 0 to 1: how one place is told from the next.
fn loose(v: f64) -> f64 { v.abs() % 1.0 }

/// Instances by shape, in the order of `Fine`, and the lamps among them as light.
#[derive(Clone, Debug, Default)]
pub struct Made { pub lists: [Vec<f32>; SHAPES], pub lamps: Vec<Lamp> }
/// How an instance stands: its turn, what it is, and two numbers of its own.
#[derive(Clone, Copy)]
struct Is { rot: f64, kind: f64, a: f64, b: f64 }
const STILL: Is = Is { rot: 0.0, kind: PLAIN, a: 0.0, b: 0.0 };
const LIT: Is = Is { kind: GLOW, ..STILL };
fn turned(rot: f64) -> Is { Is { rot, ..STILL } }
impl Made {
    fn raw(&mut self, mesh: Fine, at: Rgb, size: Rgb, c: Rgb, mat: f64, is: Is) {
        self.lists[mesh as usize].extend([at[0], at[1], at[2], size[0], size[1], size[2], c[0], c[1], c[2], is.rot, is.kind, is.a, is.b, mat].map(|v| v as f32));
    }
    fn put(&mut self, mesh: Fine, at: Rgb, size: Rgb, c: Rgb, mat: Mat, is: Is) { self.raw(mesh, at, size, c, f64::from(mat as u8), is); }
    /// A block with its edges taken off that stands straight: most of a building's trim.
    fn block(&mut self, at: Rgb, size: Rgb, c: Rgb, mat: Mat) { self.put(Fine::Block, at, size, c, mat, STILL); }
    fn cube(&mut self, at: Rgb, size: Rgb, c: Rgb, mat: Mat) { self.put(Fine::Box, at, size, c, mat, STILL); }
    fn lamp(&mut self, at: Rgb, reach: f64, c: Rgb, power: f64, beam: Beam) { self.lamps.push(lamp(at, reach, c, power, beam)); }
}
/// How wide a lamp is, the way it points, how narrowly, and whether it burns by day too.
#[derive(Clone, Copy)]
struct Beam { width: f64, dir: Rgb, cone: f64, always: bool }
const DOWN: Rgb = [0.0, -1.0, 0.0];
fn beam(width: f64, dir: Rgb, cone: f64) -> Beam { Beam { width, dir, cone, always: false } }
fn bulb(width: f64) -> Beam { beam(width, DOWN, 0.0) }
fn lamp(at: Rgb, reach: f64, c: Rgb, power: f64, b: Beam) -> Lamp { Lamp { at, reach, color: c.map(|v| pow(v, 2.2) * power), width: b.width, dir: b.dir, cone: b.cone, always: b.always } }

/// The colours that change with the season and the city's look; the rest are the city's palette.
#[derive(Clone, Copy)]
struct Palette { lamp: Rgb, leaf: Rgb, grass: Rgb }
impl Palette {
    fn plain() -> Self { Self { lamp: ink("lamp"), leaf: ink("leaf"), grass: ink("grass") } }
    fn of(theme: &Theme, season: &str) -> Self {
        let (leaf, grass) = season_look(season);
        let mul = |c: Rgb, m: Rgb| -> Rgb { std::array::from_fn(|i| (c[i] * m[i]).min(1.0)) };
        Self { lamp: hex_rgb(theme.lamp), leaf: mul(ink("leaf"), leaf), grass: mul(ink("grass"), grass) }
    }
    fn get(&self, name: &str) -> Rgb { match name { "lamp" => self.lamp, "leaf" => self.leaf, "grass" => self.grass, _ => ink(name) } }
}
type Slots<'a> = &'a [(&'a str, Rgb)];
fn slot(slots: Slots, name: &str) -> Rgb { slots.iter().find(|s| s.0 == name).map_or_else(|| hex_rgb(slot_default(name).unwrap_or("#000000")), |s| s.1) }

// ---- parts of the kit -----------------------------------------------------------------------------------
fn named(name: &str) -> Mat {
    match name { "trunk" => Mat::Wood, "concrete" => Mat::Concrete, "pole" | "door" => Mat::Iron, "glass" => Mat::Glass, "marking" => Mat::Marking, "paper" => Mat::Leather, "kiosk" => Mat::Panel, "asphalt" => Mat::Asphalt, "paving" => Mat::Paving, "leaf" => Mat::Lawn,
        "$wall" => Mat::Paint, "$screen" => Mat::Screen, "$top" | "$bottom" => Mat::Cloth, "$skin" => Mat::Skin, "$hair" => Mat::Hair, _ => Mat::Plain }
}
/// Where a part is made of something else than its colour usually is.
fn own_material(id: &str, name: &str) -> Option<Mat> {
    Some(match (id, name) {
        ("sofa" | "office_chair" | "bed", "$accent" | "paper") | ("awning", "$trim") => Mat::Cloth, ("whiteboard", "paper") | ("lab_bench", "concrete") | ("arcade_cabinet", "$wall") => Mat::Plain, ("server_rack", "door") | ("bollard", "concrete") => Mat::Iron,
        ("roof_unit", "$trim") => Mat::Panel, ("counter" | "reception_desk" | "platform", "concrete") => Mat::Tile, _ => return None,
    })
}
fn tree(id: &str) -> Option<(Fine, f64)> { match id { "tree_small" => Some((Fine::TreeB, 1.12)), "tree_medium" | "tree_large" => Some((Fine::TreeA, 1.0)), _ => None } }
fn ride(id: &str) -> Option<Fine> { Some(match id { "car" => Fine::Car, "van" => Fine::Van, "bus" => Fine::Bus, "train_carriage" => Fine::Carriage, "monorail_car" => Fine::Monorail, _ => return None }) }
fn turn(x: f64, z: f64, q: i64) -> (f64, f64) { match q { 0 => (x, z), 1 => (-z, x), 2 => (-x, -z), _ => (z, -x) } }
/// One part being made: where it stands and which way it is turned.
struct Stand<'a> { out: &'a mut Made, at: Rgb, q: i64, rot: f64 }
impl Stand<'_> {
    fn spot(&self, x: f64, z: f64) -> (f64, f64) { let (a, b) = turn(x, z, self.q); (self.at[0] + a, self.at[2] + b) }
    fn kind(&mut self, mesh: Fine, o: Rgb, size: Rgb, c: Rgb, mat: Mat, kind: f64) { let (a, b) = self.spot(o[0], o[2]); self.out.put(mesh, [a, self.at[1] + o[1], b], size, c, mat, Is { rot: self.rot, kind, ..STILL }); }
    fn add(&mut self, mesh: Fine, o: Rgb, size: Rgb, c: Rgb, mat: Mat) { self.kind(mesh, o, size, c, mat, PLAIN); }
    fn block(&mut self, o: Rgb, size: Rgb, c: Rgb, mat: Mat) { self.add(Fine::Block, o, size, c, mat); }
    fn lamp(&mut self, x: f64, up: f64, z: f64, reach: f64, c: Rgb, power: f64, b: Beam) { let (a, z) = self.spot(x, z); self.out.lamp([a, self.at[1] + up, z], reach, c, power, b); }
}
/// One part, turned by quarters. `lit` also keeps the lamps it has; `near` is the version for near by.
fn fine_part(out: &mut Made, lit: bool, id: &str, at: Rgb, quarter: i64, slots: Slots, palette: &Palette, near: bool) {
    let Some(p) = part(id) else { return };
    let (q, [x, y, z], [w, h, d]) = (quarter.rem_euclid(4), at, p.size);
    let rot = -(q as f64) * PI / 2.0;
    let n = loose(sin(x * 12.9898 + z * 78.233) * 43758.5453);
    if let Some((mesh, k)) = tree(id) {
        let s = 0.92 + n * 0.2;
        let leaf = blend(palette.leaf, [0.33, 0.36, 0.16], 0.35 + 0.3 * ((n * 7.3) % 1.0)).map(|v| v * (0.92 + 0.2 * n));
        out.put(if near { mesh } else { Fine::TreeFar }, at, [w * k * s, h * s, d * k * s], leaf, Mat::Leaves, turned(n * 6.28));
        if near && y < 1.0 { out.block(at, [1.7, 0.035, 1.7], [0.16, 0.16, 0.17], Mat::Iron); out.put(Fine::Cyl, [x, y + 0.02, z], [1.0, 0.03, 1.0], [0.20, 0.16, 0.13], Mat::Soil, STILL); }
        return;
    }
    if let Some(mesh) = ride(id) { out.put(mesh, at, p.size, slot(slots, "$wall"), Mat::Paint, turned(rot)); return; }
    if id == "streetlight" {
        out.put(Fine::Streetlamp, at, p.size, palette.lamp, Mat::Lit, turned(n * 6.28));
        if lit { out.lamp([x, y + 5.05, z], 17.0, blend(palette.lamp, [1.0, 0.94, 0.86], 0.4), 95.0, beam(0.22, DOWN, 1.12)); }
        return;
    }
    let (pole, trunk, concrete) = (ink("pole"), palette.get("trunk"), palette.get("concrete"));
    let mut s = Stand { out, at, q, rot };
    const SIDES: [f64; 2] = [-1.0, 1.0];
    match id {
        "planter" | "hedge" => {
            let (c, base) = (shade(palette.leaf, 1.05), if id == "planter" { 0.6 } else { 0.0 });
            if base > 0.0 { s.block([0.0; 3], [w, base, d], concrete, Mat::Stone); s.block([0.0, base - 0.04, 0.0], [w + 0.08, 0.08, d + 0.08], shade(concrete, 1.2), Mat::Stone); }
            s.add(Fine::Box, [0.0, base, 0.0], [w * 0.86, (h - base) * 0.86, d * 0.82], shade(c, 0.5), Mat::Lawn);
            let k = liminal_base::js::round(w / 1.3).max(1.0);
            for i in 0..k as i32 {
                let along = (f64::from(i) + 0.5) * w / k - w / 2.0;
                s.add(Fine::Bush, [along, base, 0.0], [w / k * 1.02, h - base, d * 0.98], c, Mat::Leaves);
                if near && base > 0.0 { s.add(Fine::Bush, [along, base + 0.1, 0.02], [w / k * 0.8, (h - base) * 1.15, d * 0.8], shade(c, 1.25), Mat::Leaves); }
            }
        }
        "plant_pot" => { s.add(Fine::Cyl, [0.0; 3], [0.44, 0.46, 0.44], concrete, Mat::Render); s.add(Fine::Cyl, [0.0, 0.42, 0.0], [0.5, 0.06, 0.5], shade(concrete, 1.15), Mat::Render); s.add(Fine::TreeB, [0.0, 0.36, 0.0], [1.0, 1.35, 1.0], shade(palette.leaf, 1.3), Mat::Leaves); }
        "fountain" => {
            let (stone, water) = (shade(concrete, 1.45), palette.get("water"));
            s.add(Fine::Cyl, [0.0; 3], [9.0, 0.62, 9.0], stone, Mat::Stone); s.add(Fine::Cyl, [0.0, 0.56, 0.0], [9.24, 0.16, 9.24], shade(stone, 1.12), Mat::Stone); s.kind(Fine::Cyl, [0.0, 0.1, 0.0], [8.3, 0.66, 8.3], water, Mat::Water, WATER);
            s.add(Fine::Cyl, [0.0, 0.1, 0.0], [1.5, 0.95, 1.5], stone, Mat::Stone); s.add(Fine::Cyl, [0.0, 1.0, 0.0], [0.7, 0.75, 0.7], stone, Mat::Stone); s.add(Fine::Round, [0.0, 1.45, 0.0], [3.0, 0.7, 3.0], shade(stone, 1.08), Mat::Stone);
            s.kind(Fine::Cyl, [0.0, 1.72, 0.0], [2.75, 0.13, 2.75], water, Mat::Water, WATER); s.add(Fine::Round, [0.0, 1.75, 0.0], [0.55, 0.85, 0.55], stone, Mat::Stone);
            if lit { for i in 0..6 { let a = f64::from(i) / 6.0 * 6.283; s.out.lamp([x + cos(a) * 3.2, y + 0.95, z + sin(a) * 3.2], 6.0, [0.55, 0.85, 1.0], 9.0, bulb(0.3)); } }
        }
        "bench" => {
            for i in 0..5 { s.block([0.0, 0.41, 0.28 - f64::from(i) * 0.13], [2.4, 0.045, 0.11], trunk, Mat::Wood); }
            for i in 0..3 { s.block([0.0, 0.54 + f64::from(i) * 0.13, -0.31], [2.4, 0.10, 0.04], trunk, Mat::Wood); }
            for e in [-0.95, 0.95] { s.block([e, 0.0, 0.0], [0.07, 0.41, 0.6], pole, Mat::Iron); s.block([e, 0.4, -0.27], [0.07, 0.5, 0.06], pole, Mat::Iron); s.block([e, 0.62, 0.02], [0.07, 0.05, 0.56], pole, Mat::Iron); }
        }
        "door_frame" => {
            let (metal, trim) = ([0.20, 0.205, 0.215], slot(slots, "$trim"));
            for e in SIDES {
                s.block([e * 1.09, 0.0, 0.0], [0.16, 2.8, 0.36], trim, Mat::Plain); s.block([e * 0.52, 0.06, 0.02], [0.98, 2.24, 0.05], [0.05, 0.06, 0.07], Mat::Glass);
                for k in [0.03, 0.97] { s.block([e * (0.03 + k * 0.98), 0.04, 0.03], [0.07, 2.28, 0.08], metal, Mat::Chrome); }
                s.block([e * 0.52, 0.04, 0.03], [0.98, 0.16, 0.08], metal, Mat::Chrome); s.add(Fine::Cyl, [e * 0.13, 0.85, 0.12], [0.035, 0.62, 0.035], [0.7, 0.7, 0.72], Mat::Chrome);
            }
            s.block([0.0, 2.28, 0.02], [2.06, 0.07, 0.10], metal, Mat::Chrome); s.kind(Fine::Block, [0.0, 2.35, 0.0], [2.02, 0.36, 0.05], [1.0, 0.86, 0.62], Mat::Lit, GLOW); s.block([0.0, 2.7, 0.0], [2.5, 0.2, 0.44], trim, Mat::Plain); s.block([0.0, 0.0, 0.3], [2.4, 0.03, 0.9], [0.12, 0.12, 0.125], Mat::Carpet);
            if lit { s.lamp(0.0, 2.7, 1.0, 8.0, [1.0, 0.84, 0.62], 16.0, beam(0.4, DOWN, 1.0)); }
        }
        "awning" => {
            let trim = slot(slots, "$trim");
            for i in 0..6 { s.block([-2.5 + f64::from(i), 0.0, 0.0], [0.98, 0.10, 3.0], if i % 2 == 1 { [0.86, 0.84, 0.78] } else { trim }, Mat::Cloth); }
            s.block([0.0, -0.18, 1.46], [6.0, 0.26, 0.05], trim, Mat::Cloth);
            for e in [-2.9, 2.9] { s.add(Fine::Cyl, [e, -0.6, 0.2], [0.05, 0.6, 0.05], pole, Mat::Iron); }
        }
        "balcony" => {
            s.block([0.0; 3], [2.6, 0.16, 1.2], concrete, Mat::Concrete);
            for i in 0..=12 { s.add(Fine::Box, [-1.26 + f64::from(i) * 0.21, 0.16, 0.56], [0.022, 0.92, 0.022], pole, Mat::Iron); }
            for e in [-1.27, 1.27] { for i in 0..5 { s.add(Fine::Box, [e, 0.16, -0.5 + f64::from(i) * 0.24], [0.022, 0.92, 0.022], pole, Mat::Iron); } }
            s.block([0.0, 1.06, 0.56], [2.62, 0.05, 0.06], pole, Mat::Iron);
            for e in [-1.27, 1.27] { s.block([e, 1.06, 0.0], [0.06, 0.05, 1.2], pole, Mat::Iron); }
            if n > 0.45 { s.add(Fine::Bush, [if n > 0.7 { -0.8 } else { 0.7 }, 0.16, 0.3], [0.6, 0.6, 0.5], palette.leaf, Mat::Leaves); }
        }
        "roof_unit" => {
            s.block([0.0, 0.12, 0.0], [2.2, 1.28, 2.2], [0.55, 0.56, 0.57], Mat::Panel);
            for e in [-0.9, 0.9] { s.block([e, 0.0, 0.0], [0.14, 0.12, 2.0], pole, Mat::Iron); }
            for i in 0..6 { s.add(Fine::Box, [0.0, 0.3 + f64::from(i) * 0.16, 1.11], [1.8, 0.05, 0.03], [0.3, 0.3, 0.31], Mat::Iron); }
            s.add(Fine::Cyl, [0.0, 1.4, 0.0], [1.5, 0.14, 1.5], [0.42, 0.43, 0.44], Mat::Iron); s.add(Fine::Cyl, [0.0, 1.53, 0.0], [1.3, 0.02, 1.3], [0.06, 0.06, 0.065], Mat::Iron);
        }
        "bus_stop" => {
            for e in [-1.9, 1.9] { s.block([e, 0.0, -0.62], [0.09, 2.62, 0.09], pole, Mat::Iron); }
            s.block([0.0, 0.3, -0.65], [3.7, 2.15, 0.03], [0.10, 0.13, 0.15], Mat::Glass); s.block([0.0, 2.6, 0.0], [4.0, 0.12, 1.6], pole, Mat::Iron); s.kind(Fine::Block, [0.0, 2.565, 0.1], [3.2, 0.03, 0.2], [0.9, 0.95, 1.0], Mat::Lit, GLOW);
            for i in 0..3 { s.block([0.0, 0.43, -0.44 + f64::from(i) * 0.16], [3.0, 0.05, 0.13], trunk, Mat::Wood); }
            for e in [-1.2, 1.2] { s.block([e, 0.0, -0.28], [0.07, 0.43, 0.4], pole, Mat::Iron); }
            s.block([1.7, 0.5, 0.0], [0.12, 1.9, 1.2], pole, Mat::Iron);
            for e in [-0.065, 0.065] { s.kind(Fine::Block, [1.7 + e, 0.62, 0.0], [0.02, 1.66, 1.06], slot(slots, "$accent"), Mat::Screen, GLOW); }
            if lit { s.lamp(0.0, 2.5, 0.1, 7.0, [0.9, 0.95, 1.0], 15.0, beam(0.5, DOWN, 1.0)); }
        }
        "trash_bin" => {
            s.add(Fine::Cyl, [0.0, 0.04, 0.0], [0.56, 0.84, 0.56], [0.16, 0.19, 0.18], Mat::Iron); s.add(Fine::Cyl, [0.0, 0.88, 0.0], [0.62, 0.07, 0.62], [0.22, 0.25, 0.24], Mat::Iron); s.add(Fine::Cyl, [0.0, 0.95, 0.0], [0.34, 0.02, 0.34], [0.02; 3], Mat::Iron);
            for i in 0..12 { let a = f64::from(i) / 12.0 * 6.283; s.add(Fine::Box, [cos(a) * 0.29, 0.1, sin(a) * 0.29], [0.03, 0.72, 0.03], [0.10, 0.12, 0.115], Mat::Iron); }
        }
        "office_chair" => {
            let (accent, dark) = (slot(slots, "$accent"), [0.10, 0.10, 0.11]);
            s.add(Fine::Cyl, [0.0, 0.09, 0.0], [0.06, 0.36, 0.06], [0.6, 0.6, 0.62], Mat::Chrome);
            for i in 0..5 {
                let a = f64::from(i) / 5.0 * 6.283;
                let ((px, pz), (wx, wz)) = (s.spot(cos(a) * 0.14, sin(a) * 0.14), s.spot(cos(a) * 0.27, sin(a) * 0.27));
                s.out.put(Fine::Block, [px, y + 0.05, pz], [0.28, 0.04, 0.05], dark, Mat::Iron, turned(rot - a)); s.out.put(Fine::Round, [wx, y, wz], [0.06; 3], [0.05; 3], Mat::Rubber, STILL);
            }
            s.block([0.0, 0.44, 0.02], [0.52, 0.10, 0.50], accent, Mat::Cloth); s.block([0.0, 0.60, -0.24], [0.48, 0.56, 0.07], accent, Mat::Cloth);
            for e in [-0.29, 0.29] { s.block([e, 0.66, 0.02], [0.05, 0.035, 0.32], [0.07, 0.07, 0.08], Mat::Leather); s.block([e, 0.46, -0.05], [0.035, 0.2, 0.05], dark, Mat::Iron); }
        }
        "terminal" => {
            let (grey, screen) = ([0.12, 0.12, 0.13], slot(slots, "$screen"));
            s.block([0.0, 0.0, -0.14], [0.26, 0.02, 0.2], grey, Mat::Iron); s.block([0.0, 0.02, -0.17], [0.05, 0.16, 0.04], grey, Mat::Iron); s.block([0.0, 0.12, -0.12], [0.58, 0.36, 0.035], [0.05, 0.05, 0.055], Mat::Leather);
            s.kind(Fine::Box, [0.0, 0.14, -0.101], [0.55, 0.32, 0.004], screen, Mat::Screen, GLOW); s.block([0.0, 0.0, 0.16], [0.44, 0.022, 0.14], [0.16, 0.16, 0.17], Mat::Leather); s.add(Fine::Round, [0.31, 0.0, 0.17], [0.065, 0.035, 0.10], [0.14, 0.14, 0.15], Mat::Leather);
            if lit { s.lamp(0.0, 0.35, 0.35, 2.2, screen, 0.55, Beam { width: 0.3, dir: [0.0; 3], cone: 0.0, always: true }); }
        }
        "agent" => fine_figure(s.out, at, rot + PI, &Wear { skin: slot(slots, "$skin"), top: slot(slots, "$top"), bottom: slot(slots, "$bottom"), hair: slot(slots, "$hair"), hat: None, hat_color: None }, 0.0, 1.0, None),
        _ => for o in &p.solids {
            let ([_, oy, _], [sx, sy, sz]) = (o.at, o.size);
            let c = if o.colour.starts_with('$') { slot(slots, o.colour) } else { palette.get(o.colour) };
            let mesh = match o.mesh { "box" if sx.max(sy).max(sz) < 0.05 || o.colour == "marking" => Fine::Box, "box" => Fine::Block, "wedge" => Fine::Wedge, "cyl" => Fine::Cyl, _ => Fine::Cone };
            let (mat, kind) = match o.kind { Some("glow") => (if o.colour == "$screen" { Mat::Screen } else { Mat::Lit }, GLOW), Some("water") => (Mat::Water, WATER), other => (own_material(id, o.colour).unwrap_or_else(|| named(o.colour)), match other { Some("building") => 1.0, Some("road") => 2.0, _ => PLAIN }) };
            s.kind(mesh, o.at, o.size, c, mat, kind);
            if kind == GLOW && lit && o.colour != "beacon" && sx * sy > 0.032 {
                let wide = (sx * sy).sqrt();
                s.lamp(o.at[0], oy + sy / 2.0, o.at[2] + 0.35, 2.5 + (wide * 3.0).min(4.0), c, 1.6 + 4.0 * sx * sy, Beam { width: wide * 0.5, dir: [0.0; 3], cone: 0.0, always: true });
            }
        },
    }
}
/// One part of the kit that moves or stands by itself, with its slots' colours.
pub fn put_fine(out: &mut Made, id: &str, at: Rgb, quarter: i64, slots: &[(&str, Rgb)]) { fine_part(out, false, id, at, quarter, slots, &Palette::plain(), true); }
/// The headlights of a car, a van or a bus as light on the road before it, and its rear lamps.
pub fn car_lamps(list: &mut Vec<Lamp>, id: &str, x: f64, z: f64, quarter: i64) {
    let (fx, fz) = turn(0.0, 1.0, quarter.rem_euclid(4));
    let reach = part(id).map_or(2.0, |p| p.size[2] / 2.0);
    list.push(lamp([x + fx * (reach + 0.4), 0.85, z + fz * (reach + 0.4)], 20.0, [1.0, 0.93, 0.80], 75.0, beam(0.3, [fx * 0.985, -0.17, fz * 0.985], 1.45)));
    list.push(lamp([x - fx * (reach + 0.3), 0.7, z - fz * (reach + 0.3)], 4.5, [1.0, 0.10, 0.06], 3.2, bulb(0.3)));
}

// ---- a block ----------------------------------------------------------------------------------------------
/// The four sides of a building: the middle of each at the wall, its width, and the way it faces.
fn sides_of([x, z, w, d]: [f64; 4]) -> [[f64; 5]; 4] { [[x + w / 2.0, z + d, w, 0.0, 1.0], [x + w / 2.0, z, w, 0.0, -1.0], [x, z + d / 2.0, d, -1.0, 0.0], [x + w, z + d / 2.0, d, 1.0, 0.0]] }
fn parapet(out: &mut Made, sides: &[[f64; 5]; 4], top: f64, wall: Rgb, mat: Mat, h: f64, over: f64) {
    let (c, t) = (shade(wall, 1.08), 0.28);
    for &[x, z, w, nx, nz] in sides {
        let (px, pz, side) = (x + nx * (over - t / 2.0), z + nz * (over - t / 2.0), nx != 0.0);
        let (sx, sz) = if side { (t, w + 2.0 * over - 2.0 * t) } else { (w + 2.0 * over, t) };
        out.block([px, top, pz], [sx, h, sz], c, mat);
        out.block([px, top + h, pz], if side { [t + 0.10, 0.09, sz + 2.0 * t] } else { [sx + 0.10, 0.09, t + 0.10] }, shade(c, 1.14), Mat::Stone);
    }
}
/// How a block is built: which buildings are lit and how much, near or far, the city's look, the season,
/// and how thickly the grass stands (0 none).
pub struct Fineness<'a> { pub lit: &'a dyn Fn(&Building) -> Option<f64>, pub full: bool, pub theme: &'a Theme, pub season: &'a str, pub turf: f64 }
const STONE: Rgb = [0.56, 0.55, 0.53];
pub fn fine_block(block: &Block, how: &Fineness) -> Made {
    let mut made = Made::default();
    let out = &mut made;
    let (home, full, palette) = (district(&block.district_id), how.full, Palette::of(how.theme, how.season));
    let (ground, accent) = home.map_or((ink("outerGround"), ink("outerAccent")), |d| (hex_rgb(d.ground), hex_rgb(d.color)));
    let (size, road) = (CHUNK as f64, ROAD as f64);
    let (x0, z0, mid, bm, bs) = ((block.cx * CHUNK) as f64, (block.cz * CHUNK) as f64, size / 2.0, road + (size - road) / 2.0, size - road);
    out.cube([x0 + mid, -0.3, z0 + mid], [size, 0.3, size], ink("asphalt"), Mat::Asphalt);
    let (rc, rm, rk) = if block.walk { (STONE, Mat::Paving, STILL) } else { ([0.235, 0.24, 0.25], Mat::Asphalt, Is { kind: f64::from(Paint::Road as u8), ..STILL }) };
    out.put(Fine::Box, [x0 + road / 2.0, 0.0, z0 + mid], [road, 0.05, size], rc, rm, rk);
    out.put(Fine::Box, [x0 + mid + road / 2.0, 0.0, z0 + road / 2.0], [size - road, 0.05, road], rc, rm, rk);
    out.block([x0 + bm, 0.0, z0 + bm], [bs, 0.18, bs], [0.52, 0.515, 0.50], Mat::Sidewalk);
    let (park, plaza) = (block.pattern == "park", block.pattern == "plaza");
    let green = park || !plaza && matches!(block.zone, "suburb" | "campus");
    let (gc, gm) = if green { (palette.grass, Mat::Lawn) } else if plaza { ([0.60, 0.585, 0.555], Mat::Paving) } else { (blend(shade(ground, 1.5), [0.46, 0.455, 0.445], 0.72), Mat::Sidewalk) };
    out.cube([x0 + bm, 0.18, z0 + bm], [bs - 4.0, 0.04, bs - 4.0], gc, gm);
    if park && full && how.turf > 0.0 && how.season != "winter" { grass(out, block, how.turf, palette.grass, (x0 + road, z0 + road), bs); }
    for b in &block.buildings { building(out, b, how, &palette, accent); }
    let street = [("$accent", accent)];
    for p in &block.props {
        let Some(k) = part(p.part) else { continue };
        if !full && p.part != "streetlight" && tree(p.part).is_none() { continue; }
        fine_part(out, true, p.part, [p.x as f64, if k.on_road { 0.055 } else { 0.2 }, p.z as f64], p.rot, &street, &palette, full);
    }
    made
}
/// Blades of grass over a park, but not where the walker goes down to the trains, or on a piece of road
/// or path laid in it.
fn grass(out: &mut Made, block: &Block, turf: f64, c: Rgb, (x0, z0): (f64, f64), bs: f64) {
    let bare: Vec<[f64; 4]> = block.props.iter().filter(|p| matches!(p.part, "subway_entrance" | "road_piece" | "walk_piece")).filter_map(|p| { let [w, _, d] = part(p.part)?.size; let (w, d) = if p.rot % 2 != 0 { (d, w) } else { (w, d) }; Some([p.x as f64, p.z as f64, w / 2.0, d / 2.0]) }).collect();
    let step = 1.05 / turf.sqrt();
    let n = ((bs - 5.0) / step).floor() as i32;
    for j in 0..n { for i in 0..n {
        let (i, j) = (f64::from(i), f64::from(j));
        let h = loose(sin(i * 127.1 + j * 311.7 + block.cx as f64 * 17.3 + block.cz as f64 * 9.7) * 43758.5453);
        let g = (h * 13.7) % 1.0;
        let (tx, tz) = (x0 + 2.5 + (i + 0.5 + (h - 0.5) * 0.7) * step, z0 + 2.5 + (j + 0.5 + (g - 0.5) * 0.7) * step);
        if bare.iter().any(|&[px, pz, w, d]| (tx - px).abs() < w + step * 0.95 && (tz - pz).abs() < d + step * 0.95) { continue; }
        out.put(Fine::Turf, [tx, 0.21, tz], [step * 1.35, 0.10 + 0.09 * g, step * 1.35], shade(c, 1.05 + 0.35 * h), Mat::Leaves, turned(h * 6.28));
    } }
}
fn building(out: &mut Made, b: &Building, how: &Fineness, palette: &Palette, accent: Rgb) {
    let full = how.full;
    let known = looks().iter().find(|l| l.0 == b.style);
    let (style, look) = known.map_or(("brutalist", crate::looks::look_of("brutalist")), |l| (l.0, &l.1));
    let (front_at, front) = front(style);
    let is = |list: &[&str]| list.contains(&style);
    let pale = if is(&["brutalist", "hall", "tower"]) { 1.12 } else { 1.0 };
    let base = blend(calm(hex_rgb(look.wall[b.tint.rem_euclid(4) as usize]), 0.28), [0.40, 0.42, 0.44], if style == "glass" { 0.55 } else { 0.0 });
    let wall: Rgb = std::array::from_fn(|i| (base[i] * how.theme.wall[i] * pale).min(1.0));
    let (bx, bz, w, d, h, n, wm) = (b.x as f64, b.z as f64, b.w as f64, b.d as f64, b.h as f64, id_number(&b.id), front.wall);
    let (cx, cz, top, trim) = (bx + w / 2.0, bz + d / 2.0, 0.2 + h, shade(wall, if is(&["glass", "tower"]) { 0.62 } else { 1.22 }));
    let slots = [("$wall", wall), ("$trim", shade(wall, 0.55)), ("$accent", accent)];
    let share = (how.lit)(b).unwrap_or(look.lit);
    let (windows, gable, floors, sides) = (look.windows, look.roof == "gable", liminal_base::js::round(h / 4.0).max(1.0) as i64, sides_of([bx, bz, w, d]));
    let shell = |out: &mut Made, at: Rgb, size: Rgb, c: Rgb, own: f64| if windows { out.raw(Fine::Box, at, size, c, front_at as f64, Is { rot: 0.0, kind: f64::from(Paint::Building as u8), a: share, b: own }); } else { out.put(Fine::Box, at, size, c, wm, Is { a: share, b: own, ..STILL }); };
    shell(out, [cx, 0.2, cz], [w, h, d], wall, n);
    // The foot of the wall, the line over the ground floor, and the head of the wall.
    if style != "kiosk" { out.block([cx, 0.2, cz], [w + 0.24, 0.42, d + 0.24], shade(STONE, if style == "glass" { 0.5 } else { 0.82 }), Mat::Stone); }
    if floors > 1 && !is(&["glass", "brutalist", "datacenter", "garage", "warehouse"]) { out.block([cx, 4.06, cz], [w + 0.44, 0.26, d + 0.44], trim, Mat::Stone); out.block([cx, 4.32, cz], [w + 0.26, 0.10, d + 0.26], trim, Mat::Stone); }
    if is(&["brutalist", "abandoned"]) { for f in 1..floors { out.block([cx, 0.2 + f as f64 * 4.0 - 0.22, cz], [w + 0.56, 0.44, d + 0.56], shade(wall, 1.04), Mat::Concrete); } }
    if style == "garage" {
        for f in 1..=floors { out.block([cx, 0.2 + f as f64 * 4.0 - 1.2, cz], [w + 0.3, 1.15, d + 0.3], shade(wall, 1.05), Mat::Concrete); }
        if full { for [x, z, wide, nx, nz] in sides { for f in 0..floors { out.cube([x + nx * 0.02, 0.9 + f as f64 * 4.0, z + nz * 0.02], if nx != 0.0 { [0.04, 2.1, wide - 1.2] } else { [wide - 1.2, 2.1, 0.04] }, [0.055, 0.055, 0.06], Mat::Concrete); } } }
    }
    if style == "glass" { for f in 1..=floors { if full || f % 2 == 0 { out.cube([cx, 0.2 + f as f64 * 4.0 - 0.1, cz], [w + 0.10, 0.12, d + 0.10], [0.42, 0.45, 0.47], Mat::Chrome); } } }
    if style == "tower" { for [x, z, wide, nx, nz] in sides {
        let (count, cw) = windows_of(front, wide);
        for i in (0..=count).step_by(if full { 1 } else { count as usize }) {
            let (o, side) = (-wide / 2.0 + i as f64 * cw, nx != 0.0);
            out.block([x + nx * 0.14 + if side { 0.0 } else { o }, 4.3, z + nz * 0.14 + if side { o } else { 0.0 }], if side { [0.42, h - 4.0, 0.34] } else { [0.34, h - 4.0, 0.42] }, trim, Mat::Stone);
        }
    } }
    if is(&["hall", "station"]) && full {
        let [x, z, wide, nx, nz] = sides[match b.rot { 0 => 0, 2 => 1, 1 => 2, _ => 3 }];
        let (k, tall, side) = (liminal_base::js::round(wide / 3.4).max(4.0), (h - 0.6).min(if style == "hall" { 8.0 } else { 5.2 }), nx != 0.0);
        for i in 0..k as i32 {
            let o = -wide / 2.0 + 0.9 + f64::from(i) * (wide - 1.8) / (k - 1.0);
            if o.abs() < 1.7 { continue; }
            let (px, pz) = (x + nx * 0.62 + if side { 0.0 } else { o }, z + nz * 0.62 + if side { o } else { 0.0 });
            out.block([px, 0.2, pz], [0.95, 0.42, 0.95], STONE, Mat::Stone); out.put(Fine::Cyl, [px, 0.6, pz], [0.68, tall - 0.95, 0.68], [0.74, 0.72, 0.67], Mat::Render, STILL); out.block([px, tall - 0.4, pz], [0.98, 0.34, 0.98], STONE, Mat::Stone);
        }
        out.block([x + nx * 0.6, tall - 0.08, z + nz * 0.6], if side { [1.3, 0.62, wide + 0.5] } else { [wide + 0.5, 0.62, 1.3] }, [0.72, 0.70, 0.65], Mat::Stone);
    }
    if is(&["apartment", "shop", "hotel", "studio", "venue", "mall", "archive"]) {
        let (c, m) = if style == "mall" { (trim, Mat::Stone) } else { (shade(wall, 0.9), wm) };
        for (px, pz) in [(bx, bz), (bx + w, bz), (bx, bz + d), (bx + w, bz + d)] { out.block([px, 0.2, pz], [0.62, h, 0.62], c, m); }
    }
    let (dx, dz, ns, opens) = (b.door.0 as f64, b.door.1 as f64, b.rot == 0 || b.rot == 2, opens_of(b).is_some());
    let (ox, oz) = match b.rot { 0 => (0.0, -1.0), 1 => (1.0, 0.0), 2 => (0.0, 1.0), _ => (-1.0, 0.0) };
    // A hotel's tall sign is lit when the building opens something, as every sign is; else it hangs dark.
    let tall = (h - 6.0).min(14.0);
    if style == "hotel" && tall > 4.0 {
        let (nx, nz) = (-ox, -oz);
        let (px, pz) = (dx - nx * 0.2 + if ns { w * 0.36 } else { 0.0 }, dz - nz * 0.2 + if ns { 0.0 } else { d * 0.36 });
        out.block([px, 5.2, pz], if ns { [0.3, tall, 1.5] } else { [1.5, tall, 0.3] }, [0.08, 0.08, 0.09], Mat::Iron);
        let (c, m, how) = if opens { (accent, Mat::Lit, LIT) } else { (shade(blend(accent, [0.5; 3], 0.5), 0.45), Mat::Paint, STILL) };
        out.put(Fine::Box, [px, 5.4, pz], if ns { [0.34, tall - 0.4, 1.2] } else { [1.2, tall - 0.4, 0.34] }, c, m, how);
        if opens && full { out.lamp([px + nx, 5.0 + tall * 0.4, pz + nz], 14.0, accent, 26.0, bulb(1.2)); }
    }
    // The roof.
    if gable {
        let (along, rise, barn) = (w >= d, (w.min(d) / 3.0).min(4.0), style == "warehouse");
        let c = match style { "warehouse" => [0.44, 0.45, 0.46], "house" => [[0.42, 0.24, 0.18], [0.30, 0.30, 0.33], [0.36, 0.27, 0.21]][(n * 3.0).floor() as usize], _ => [0.33, 0.35, 0.37] };
        let (long, wide) = if along { (w, d) } else { (d, w) };
        out.put(Fine::Wedge, [cx, top - 0.02, cz], [long + 0.9, rise, wide + 1.0], c, if barn { Mat::Sheet } else { Mat::Shingle }, turned(if along { 0.0 } else { PI / 2.0 })); out.block([cx, top - 0.24, cz], [w + 0.7, 0.22, d + 0.7], trim, Mat::Plain);
        if style == "house" && full {
            let (ox, oz) = if along { (w * 0.28, d * 0.12) } else { (w * 0.12, d * 0.28) };
            out.block([cx + ox, top + rise * 0.3, cz + oz], [0.9, rise * 0.95 + 0.5, 0.7], [0.45, 0.27, 0.21], Mat::Brick); out.block([cx + ox, top + rise * 1.25 + 0.5, cz + oz], [1.04, 0.12, 0.84], STONE, Mat::Stone);
        }
    } else if look.roof == "saw" {
        out.block([cx, top - 0.05, cz], [w + 0.3, 0.2, d + 0.3], trim, Mat::Stone);
        for i in 0..3 { out.put(Fine::Wedge, [cx, top + 0.1, bz + d * (f64::from(i) + 0.5) / 3.0], [w, 2.2, d / 3.0], [0.36, 0.38, 0.40], Mat::Sheet, STILL); }
    } else {
        out.cube([cx, top, cz], [w + 0.5, 0.5, d + 0.5], shade([0.42, 0.41, 0.40], 0.9), Mat::Gravel);
        parapet(out, &sides, top + 0.1, wall, if style == "glass" { Mat::Panel } else if front.wall == Mat::Brick { Mat::Brick } else { Mat::Concrete }, 0.85, 0.27);
        if !is(&["glass", "tower", "garage", "datacenter", "kiosk"]) { out.block([cx, top - 0.38, cz], [w + 0.66, 0.42, d + 0.66], trim, Mat::Stone); }
    }
    let crowned = look.crown && b.floors >= 6;
    let on_roof = |out: &mut Made, id: &str, at: Rgb, q: i64| fine_part(out, false, id, at, q, &slots, palette, true);
    if crowned { shell(out, [cx, top + 0.5, cz], [w * 0.5, 5.0, d * 0.5], shade(wall, 0.92), n + 0.31); out.block([cx, top + 5.5, cz], [w * 0.5 + 0.5, 0.5, d * 0.5 + 0.5], trim, Mat::Stone); fine_part(out, false, "antenna", [cx, top + 5.9, cz], 0, &[], &Palette::plain(), true); }
    if look.vents && full { for i in 0..3 { on_roof(out, "roof_unit", [bx + w * (f64::from(i) + 1.0) / 4.0, top + 0.5, cz], 0); } }
    let flat = full && look.roof == "flat";
    if flat && !look.crown && !look.vents && (3..=8).contains(&b.floors) && n > 0.55 && b.w >= 8 && b.d >= 8 { on_roof(out, "water_tank", [bx + w * 0.3, top + 0.5, bz + d * 0.3], 0); }
    // More machinery only where nobody can walk into it and no crown stands: the city's rules know nothing of it.
    let roof = roof_of(b);
    if flat && b.w >= 10 && style != "kiosk" && roof.is_none() && !crowned {
        on_roof(out, "roof_unit", [bx + w * (0.62 + 0.14 * n), top + 0.5, bz + d * 0.72], (n * 4.0).floor() as i64);
        for i in 0..3 { let i = f64::from(i); out.put(Fine::Cyl, [bx + w * (0.2 + 0.09 * i), top + 0.5, bz + d * 0.8], [0.3, 0.7 + 0.25 * i, 0.3], [0.5, 0.5, 0.51], Mat::Panel, STILL); }
        out.block([bx + w * 0.45, top + 0.62, bz + d * 0.5], [w * 0.5, 0.42, 0.5], [0.56, 0.57, 0.58], Mat::Panel);
    }
    if full { for p in roof.iter().flat_map(|r| &r.parts).filter(|p: &&Piece| !p.drawn) { on_roof(out, p.part, [p.x, top + 0.5, p.z], p.rot); } }
    // The door, its sign, its awning and the balconies: where they are in every look.
    if full { fine_part(out, true, "door_frame", [dx + ox * 0.9, 0.2, dz + oz * 0.9], b.rot, &slots, palette, true); }
    else { out.cube([dx + ox * 0.9, 0.2, dz + oz * 0.9], if ns { [2.2, 2.7, 0.3] } else { [0.3, 2.7, 2.2] }, ink("door"), Mat::Glass); }
    if opens {
        let c = if type_of(&b.kind).is_some_and(|k| k.fiction) { ink("fiction") } else { accent };
        let (wide, px, pz) = ((if ns { w } else { d } - 1.0).min(6.0), dx + ox * 0.85, dz + oz * 0.85);
        out.block([px + ox * 0.06, 3.1, pz + oz * 0.06], if ns { [wide + 0.24, 1.1, 0.26] } else { [0.26, 1.1, wide + 0.24] }, [0.07, 0.07, 0.08], Mat::Iron); out.put(Fine::Block, [px, 3.2, pz], if ns { [wide, 0.9, 0.25] } else { [0.25, 0.9, wide] }, c, Mat::Lit, LIT);
        out.lamp([px - ox * 1.1, 3.4, pz - oz * 1.1], 10.0, c, 17.0, bulb(1.0));
    }
    if look.canopy && full { on_roof(out, "awning", [dx + ox * 0.2, 4.4, dz + oz * 0.2], b.rot); }
    if look.balcony && full && (if ns { b.w } else { b.d }) >= 10 { for f in 1..b.floors.min(6) { on_roof(out, "balcony", [dx + ox * 0.4 + if ns { 3.0 } else { 0.0 }, 0.2 + f as f64 * 4.0, dz + oz * 0.4 + if ns { 0.0 } else { 3.0 }], b.rot); } }
    if windows && full && !is(&["glass", "tower", "hall"]) { for (k, [x, z, wide, nx, nz]) in sides.into_iter().enumerate() {
        let ((count, cw), side) = (windows_of(front, wide), nx != 0.0);
        for f in 1..floors.min(9) { for i in 0..count { if loose(sin(n * 91.7 + f as f64 * 12.9 + i as f64 * 78.2 + k as f64 * 37.7) * 43758.5) > 0.90 {
            let o = -wide / 2.0 + (i as f64 + 0.5) * cw;
            out.block([x + nx * 0.24 + if side { 0.0 } else { o }, 0.2 + f as f64 * 4.0 + front.sill * 4.0 - 0.02, z + nz * 0.24 + if side { o } else { 0.0 }], if side { [0.5, 0.46, 0.72] } else { [0.72, 0.46, 0.5] }, [0.66, 0.66, 0.64], Mat::Panel);
        } } }
    } }
}

// ---- a room -------------------------------------------------------------------------------------------------
fn floor_of(kind: &str) -> Mat { match kind { "office" | "arcade" => Mat::Carpet, "library" | "home" | "studio" | "hall" => Mat::Wood, "vault" | "empty" => Mat::Concrete, _ => Mat::Tile } }
pub fn fine_room(room: &Room) -> Made {
    let mut made = Made::default();
    let out = &mut made;
    let (t, floor, wall, mat, w, d, h) = (0.3, hex_rgb(room.floor), hex_rgb(room.wall), floor_of(room.kind), room.w, room.d, room.h);
    let under = matches!(room.kind, "under" | "passage" | "corridor" | "mall" | "platform");
    let (wm, trim) = (if under { Mat::Concrete } else { Mat::Render }, shade(wall, 0.62));
    out.cube([w / 2.0, -0.3, d / 2.0], [w + 2.0 * t, 0.3, d + 2.0 * t], shade(floor, if mat == Mat::Tile { 1.35 } else { 1.1 }), mat);
    out.cube([w / 2.0, h, d / 2.0], [w + 2.0 * t, 0.3, d + 2.0 * t], hex_rgb(room.ceiling), if under { Mat::Concrete } else { Mat::Ceiling });
    for [x, z, sx, sz] in [[w / 2.0, -t / 2.0, w + 2.0 * t, t], [w / 2.0, d + t / 2.0, w + 2.0 * t, t], [-t / 2.0, d / 2.0, t, d], [w + t / 2.0, d / 2.0, t, d]] { out.cube([x, 0.0, z], [sx, h, sz], wall, wm); }
    // Skirting, a rail, a line under the ceiling, and shallow piers that break the long walls up.
    for (y, tall, o, c) in [(0.0, 0.14, 0.04, trim), (h - 0.14, 0.14, 0.07, shade(wall, 1.12)), (1.02, 0.07, 0.035, trim)].into_iter().take(if under { 2 } else { 3 }) {
        out.block([w / 2.0, y, o / 2.0], [w, tall, o], c, Mat::Plain); out.block([w / 2.0, y, d - o / 2.0], [w, tall, o], c, Mat::Plain); out.block([o / 2.0, y, d / 2.0], [o, tall, d], c, Mat::Plain); out.block([w - o / 2.0, y, d / 2.0], [o, tall, d], c, Mat::Plain);
    }
    let mut z = 4.0;
    while z < d - 2.0 { for x in [0.06, w - 0.06] { out.block([x, 0.12, z], [0.12, h - 0.24, 0.5], shade(wall, 1.05), wm); } z += 4.0; }
    let (step, white) = (room.lamp_step, [1.0, 0.95, 0.86]);
    let mut x = 2.5;
    while x < w - 1.0 {
        let mut z = 2.5;
        while z < d - 1.0 {
            out.cube([x, h - 0.05, z], [1.68, 0.05, 0.58], [0.72, 0.73, 0.74], Mat::Iron); out.put(Fine::Box, [x, h - 0.065, z], [1.56, 0.02, 0.46], white, Mat::Lit, LIT);
            out.lamp([x, h - 0.12, z], 8.5, white, 13.0, Beam { always: true, ..beam(0.7, DOWN, 1.0) });
            z += step;
        }
        x += step;
    }
    let slots = [("$accent", shade(calm(hex_rgb(room.accent), 0.45), 0.72)), ("$wall", calm(hex_rgb(room.slot_wall), 0.2))];
    for p in &room.parts { fine_part(out, true, p.part, [p.x, p.y, p.z], p.rot, &slots, &Palette::plain(), true); }
    // A door's lamp hangs on the side it faces, which for a room is the street: here it hangs inside.
    for l in &mut out.lamps { for (i, end) in [(0, w), (2, d)] { if l.at[i] > end { l.at[i] = 2.0 * end - l.at[i]; } else if l.at[i] < 0.0 { l.at[i] = -l.at[i]; } } }
    made
}

// ---- people --------------------------------------------------------------------------------------------------
/// What somebody wears.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wear<'a> { pub skin: Rgb, pub top: Rgb, pub bottom: Rgb, pub hair: Rgb, pub hat: Option<&'a str>, pub hat_color: Option<Rgb> }
/// What somebody does with their arms, `t` seconds after it began, and how far the head is turned.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Act<'a> { pub kind: Option<&'a str>, pub t: f64, pub head: f64 }
fn face(out: &mut Made, [x, y, z]: Rgb, yaw: f64, look: &Wear, s: f64) {
    let (size, rot) = ([0.205 * s, 0.30 * s, 0.235 * s], turned(-yaw));
    out.put(Fine::Head, [x, y, z], size, look.skin, Mat::Skin, rot);
    let hat = look.hat.filter(|h| *h != "none");
    let (c, m) = if hat == Some("hard_hat") { ([0.95, 0.76, 0.1], Mat::Paint) } else { (look.hat_color.unwrap_or(look.top), Mat::Cloth) };
    if !matches!(hat, Some("beanie" | "hard_hat")) { out.put(Fine::Hair, [x, y, z], size, look.hair, Mat::Hair, rot); }
    let mut on = |mesh, up: f64, size: Rgb| out.put(mesh, [x, y + up * s, z], size.map(|v| v * s), c, m, rot);
    match hat {
        Some("cap") => { on(Fine::Round, 0.20, [0.245, 0.17, 0.27]); let o = 0.15 * s; out.put(Fine::Block, [x + o * sin(yaw), y + 0.235 * s, z - o * cos(yaw)], [0.17 * s, 0.016 * s, 0.13 * s], c, m, rot); }
        Some("beanie") => on(Fine::Round, 0.16, [0.25, 0.215, 0.275]),
        Some("hard_hat") => { on(Fine::Round, 0.17, [0.265, 0.22, 0.30]); on(Fine::Cyl, 0.235, [0.30, 0.018, 0.35]); }
        Some("brim") => { on(Fine::Cyl, 0.235, [0.40, 0.014, 0.42]); on(Fine::Cyl, 0.24, [0.23, 0.12, 0.25]); }
        _ => {}
    }
}
/// Angles of hip and knee, left and right, then of shoulder and elbow, and how far both arms turn inward.
struct Limbs { legs: [f64; 4], arms: [f64; 4], inward: f64 }
fn limbs(out: &mut Made, [x, y, z]: Rgb, yaw: f64, look: &Wear, s: f64, l: &Limbs, drop: f64, head: f64) {
    let (c, n, long, arm) = (cos(yaw), sin(yaw), 0.86 * s, 0.60 * s);
    let at = |o: f64| (x + o * c, z + o * n);
    let bent = |rot: f64, a: f64, b: f64| Is { rot, kind: LIMB, a, b };
    for (side, a, k) in [(-1.0, l.legs[0], l.legs[1]), (1.0, l.legs[2], l.legs[3])] { let (px, pz) = at(side * 0.095 * s); out.put(Fine::Leg, [px, y - drop, pz], [0.20 * s, long, 0.225 * s], look.bottom, Mat::Cloth, bent(-yaw, a, k)); }
    for (side, a, k) in [(-1.0, l.arms[0], l.arms[1]), (1.0, l.arms[2], l.arms[3])] {
        let ((px, pz), how) = (at(side * 0.218 * s), bent(side * l.inward - yaw, a, k));
        let (place, size) = ([px, y - drop + 1.405 * s - arm, pz], [0.128 * s, arm, 0.138 * s]);
        out.put(Fine::Arm, place, size, look.top, Mat::Cloth, how); out.put(Fine::Hand, place, size, look.skin, Mat::Skin, how);
    }
    out.put(Fine::Torso, [x, y - drop + 0.80 * s, z], [0.485 * s, 0.655 * s, 0.275 * s], look.top, Mat::Cloth, turned(-yaw));
    face(out, [x, y - drop + 1.445 * s, z], yaw + head, look, s);
}
/// The arms of somebody who does something with them: the same acts as the plain figure's. The hands end
/// where `folk` puts what they hold: the stick of an umbrella, a guitar's neck and strings.
fn busy(kind: &str, t: f64) -> ([f64; 4], f64) {
    let b = sin(t * 11.0);
    match kind { "wave" => ([0.05, 0.15, 2.62 + 0.08 * b, 0.38 + 0.34 * b], 0.0), "clap" => ([0.95, 0.75, 0.95, 0.75], 0.33 + 0.12 * b), "talk" => ([0.05, 0.2, 0.52 + 0.16 * sin(t * 5.0), 1.05], 0.0), "startle" => ([2.1, 0.7, 2.1, 0.7], 0.0), "play" => ([0.15, 1.2, 0.1, 1.15 + 0.14 * b], 0.0), _ => ([0.05, 0.15, 0.35, 1.75], 0.0) }
}
/// A person of rounded parts whose arms and legs turn at the hip and the knee. `y` is the ground under
/// the feet, `stride` how far they have walked in steps (0 stands still), `s` how tall they are.
pub fn fine_figure(out: &mut Made, at: Rgb, yaw: f64, look: &Wear, stride: f64, s: f64, act: Option<Act>) {
    let (w, v, go) = (sin(stride), sin(stride + PI), if stride != 0.0 { 1.0 } else { 0.0 });
    let bend = |p: f64| -(0.10 + 0.75 * sin(p + 1.2).max(0.0)) * go;
    let (arms, inward) = act.and_then(|a| Some(busy(a.kind?, a.t))).unwrap_or(([v * 0.42 * go + 0.03, 0.12 + 0.3 * go, w * 0.42 * go + 0.03, 0.12 + 0.3 * go], 0.0));
    limbs(out, at, yaw, look, s, &Limbs { legs: [w * 0.52 * go, bend(stride), v * 0.52 * go, bend(stride + PI)], arms, inward }, if go > 0.0 { 0.02 * w.abs() * s } else { 0.0 }, act.map_or(0.0, |a| a.head));
}
pub fn fine_seated(out: &mut Made, at: Rgb, yaw: f64, look: &Wear, s: f64, act: Option<Act>) {
    let (arms, inward) = act.and_then(|a| Some(busy(a.kind?, a.t))).unwrap_or(([0.62, 0.85, 0.58, 0.90], 0.0));
    limbs(out, at, yaw, look, s, &Limbs { legs: [1.52, -1.5, 1.50, -1.46], arms, inward }, 0.36 * s, act.map_or(0.0, |a| a.head));
}
/// One piece of something carried or something small and alive, placed as the plain figure's parts are:
/// across, up and forward of a point. `mesh` is one of the city's four solids or a shape of its own.
pub fn fine_bit(out: &mut Made, mesh: Fine, at: Rgb, yaw: f64, o: Rgb, size: Rgb, c: Rgb, mat: Mat, glows: bool) {
    let (cs, sn) = (cos(yaw), sin(yaw));
    out.put(if mesh == Fine::Box { Fine::Block } else { mesh }, [at[0] + o[0] * cs + o[2] * sn, at[1] + o[1], at[2] + o[0] * sn - o[2] * cs], size, c, mat, Is { kind: if glows { GLOW } else { PLAIN }, ..turned(-yaw) });
}
pub fn hand_lamp([x, y, z]: Rgb, yaw: f64) -> Lamp { let (s, c) = (sin(yaw), cos(yaw)); lamp([x + s * 0.5, y, z - c * 0.5], 9.0, [1.0, 0.9, 0.72], 11.0, beam(0.12, [s * 0.8, -0.6, -c * 0.8], 1.6)) }
pub fn fine_badge(out: &mut Made, at: Rgb, c: Rgb) { out.put(Fine::Round, at, [0.13; 3], c, Mat::Lit, LIT); }
/// A plain list of the city's own four solids (what moves in the street: beams, signs, lights) given
/// materials: what is large is concrete, the rest is iron.
pub fn dress(list: &mut [f32]) { for i in list.chunks_exact_mut(STRIDE) { if i[13] == 0.0 && f64::from(i[10]) != GLOW { i[13] = f32::from(if i[3].max(i[4]).max(i[5]) > 5.0 { Mat::Concrete } else { Mat::Iron } as u8); } } }
/// One part by itself with its own colours and the lamps it has, as a block or a room makes it.
pub fn lit_part(out: &mut Made, id: &str, at: Rgb, quarter: i64) { fine_part(out, true, id, at, quarter, &[], &Palette::plain(), true); }
