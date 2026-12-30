//! The pictures of the railway: the seven worlds the train goes to, the twelve districts of the map and
//! the pieces of a community room. Ported shape for shape from world_art.gd, colony_art.gd,
//! community_art.gd, floor_art.gd (the pieces a room uses) and brush.gd. Every picture is a list of
//! coloured triangles that knows nothing about work, crew or sessions: no lit screen, light or number in
//! them stands for something that happens. What is real is said by the panel beside them.
//!
//! Simplified: a round glow of the map is a fan of 24 slices where the original has a soft texture.
use eframe::egui::{self, Color32};
use liminal_worlds::community_layout::{self as layout, At, DOWN, LEFT, RIGHT, UP};
use std::collections::HashSet;
use std::f32::consts::{PI, TAU};

pub type V = egui::Vec2;
pub fn v(x: f32, y: f32) -> V { V::new(x, y) }
/// A box by two corners.
#[derive(Clone, Copy)]
pub struct R { pub position: V, pub end: V, pub size: V }
impl R {
    pub fn new(x: f32, y: f32, w: f32, h: f32) -> Self { Self::at(v(x, y), v(w, h)) }
    pub fn at(position: V, size: V) -> Self { Self { position, end: position + size, size } }
}
/// A colour with its strength, each part from 0 to 1.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct C(pub [f32; 4]);
pub const fn c(hex: u32) -> C { C([(hex >> 16 & 255) as f32 / 255.0, (hex >> 8 & 255) as f32 / 255.0, (hex & 255) as f32 / 255.0, 1.0]) }
fn cf(hex: f32) -> C { c(hex as u32) }
fn rgb(r: f32, g: f32, b: f32, a: f32) -> C { C([r, g, b, a]) }
impl C {
    fn with(self, f: impl Fn(f32) -> f32) -> Self { let [r, g, b, a] = self.0; C([f(r), f(g), f(b), a]) }
    pub fn darkened(self, by: f32) -> Self { self.with(|x| x * (1.0 - by)) }
    pub fn lightened(self, by: f32) -> Self { self.with(|x| x + (1.0 - x) * by) }
    pub fn a(self, strength: f32) -> Self { let [r, g, b, _] = self.0; C([r, g, b, strength]) }
    pub fn lerp(self, to: C, by: f32) -> Self { C([0, 1, 2, 3].map(|i| self.0[i] + (to.0[i] - self.0[i]) * by)) }
    pub fn ink(self) -> Color32 { let [r, g, b, a] = self.0.map(|x| (x.clamp(0.0, 1.0) * 255.0).round() as u8); Color32::from_rgba_unmultiplied(r, g, b, a) }
}
/// `#rrggbb` as the registry and a manifest write a colour.
pub fn hex(t: &str) -> C { c(u32::from_str_radix(t.trim_start_matches('#'), 16).unwrap_or(0x9aa3d0)) }

const WHITE: C = c(0xffffff);
const BLACK: C = c(0);
const GLASS: C = c(0xbfeaf5);
const LAMP: C = c(0xffe3a6);
const NIGHT: C = c(0x12142b);
const WALL: C = c(0x4a5280);
const ROSE: C = c(0xf08cc8);
const CYAN: C = c(0x7fe6f2);
const LILAC: C = c(0xb79cff);
const AMBER: C = c(0xffc070);
const WOOD: C = c(0xc99a6a);
const TALL: f32 = 1.9;
const LOW: f32 = 0.35;

fn sin(x: f32) -> f32 { x.sin() }
fn cos(x: f32) -> f32 { x.cos() }
fn pow(x: f32, y: f32) -> f32 { x.powf(y) }
fn minf(a: f32, b: f32) -> f32 { a.min(b) }
fn maxf(a: f32, b: f32) -> f32 { a.max(b) }
fn absf(x: f32) -> f32 { x.abs() }
fn floori(x: f32) -> f32 { x.floor() }
fn ceili(x: f32) -> f32 { x.ceil() }
fn clampf(x: f32, a: f32, b: f32) -> f32 { x.clamp(a, b) }
fn lerpf(a: f32, b: f32, t: f32) -> f32 { a + (b - a) * t }
fn fposmod(a: f32, b: f32) -> f32 { a.rem_euclid(b) }
fn posmod(a: f32, b: f32) -> f32 { a.rem_euclid(b) }
fn go(q: At, by: At) -> At { (q.0 + by.0, q.1 + by.1) }

/// brush.gd: collects shapes as triangles, in the order they were painted. Polygons must be convex.
#[derive(Default)]
pub struct Brush { pub mesh: egui::Mesh }
impl Brush {
    pub fn draw_polygon(&mut self, points: impl AsRef<[V]>, colors: impl AsRef<[C]>) {
        let first = self.mesh.vertices.len() as u32;
        for (p, c) in points.as_ref().iter().zip(colors.as_ref()) { self.mesh.colored_vertex(p.to_pos2(), c.ink()); }
        for i in 2..points.as_ref().len() as u32 { self.mesh.add_triangle(first, first + i - 1, first + i); }
    }
    pub fn draw_colored_polygon(&mut self, points: impl AsRef<[V]>, color: C) { let n = points.as_ref().len(); self.draw_polygon(points, vec![color; n]); }
    pub fn draw_rect(&mut self, r: R, color: C) { self.draw_colored_polygon([r.position, v(r.end.x, r.position.y), r.end, v(r.position.x, r.end.y)], color); }
    /// A filled plate with a rim just inside its edge.
    pub fn draw_plate(&mut self, r: R, fill: C, rim: C) { self.draw_rect(r, rim); self.draw_rect(R::at(r.position + V::splat(1.0), r.size - V::splat(2.0)), fill); }
    pub fn draw_circle(&mut self, centre: V, radius: f32, color: C) { self.draw_colored_polygon((0..20).map(|i| centre + V::angled(TAU * i as f32 / 20.0) * radius).collect::<Vec<_>>(), color); }
    pub fn draw_line(&mut self, from: V, to: V, color: C, width: f32) {
        let side = (to - from).normalized().rot90() * width.max(1.0) * 0.5;
        self.draw_colored_polygon([from + side, to + side, to - side, from - side], color);
    }
    pub fn draw_polyline(&mut self, points: impl AsRef<[V]>, color: C, width: f32) {
        // A little longer at each end, so that the corners close.
        for w in points.as_ref().windows(2) { let along = (w[1] - w[0]).normalized() * width * 0.35; self.draw_line(w[0] - along, w[1] + along, color, width); }
    }
    pub fn draw_dashed_line(&mut self, from: V, to: V, color: C, width: f32, dash: f32) {
        let (length, way) = ((to - from).length(), (to - from).normalized());
        let mut at = 0.0;
        while at < length { self.draw_line(from + way * at, from + way * (at + dash).min(length), color, width); at += dash * 2.0; }
    }
    /// Light that is brightest in the middle and gone at the rim, flattened like all that lies on a floor.
    pub fn glow(&mut self, at: V, radius: f32, color: C, strength: f32) {
        let mut points = vec![at];
        points.extend((0..25).map(|i| { let t = TAU * i as f32 / 24.0; at + v(t.cos() * radius, t.sin() * radius * 0.6) }));
        let mut colors = vec![color.a(0.0); 26];
        colors[0] = color.a(strength);
        self.draw_polygon(points, colors);
    }
}
/// The part of a convex shape that lies inside another one.
pub fn cut(shape: &[V], room: &[V]) -> Vec<V> {
    let turn = |a: V, b: V, p: V| (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    let round = (0..room.len()).map(|i| { let (a, b) = (room[i], room[(i + 1) % room.len()]); a.x * b.y - b.x * a.y }).sum::<f32>().signum();
    let mut left = shape.to_vec();
    for i in 0..room.len() {
        let (a, b) = (room[i], room[(i + 1) % room.len()]);
        let was = std::mem::take(&mut left);
        for j in 0..was.len() {
            let (p, q) = (was[j], was[(j + 1) % was.len()]);
            let (d, e) = (turn(a, b, p) * round, turn(a, b, q) * round);
            if d >= 0.0 { left.push(p); }
            if (d >= 0.0) != (e >= 0.0) { left.push(p + (q - p) * (d / (d - e))); }
        }
    }
    left
}

/// The name of each world on a plate below its picture: plate, words, size, colours.
pub struct Sign { pub plate: [f32; 4], pub words: &'static str, pub size: f32, pub ink: u32, pub fill: u32 }
const fn sign(plate: [f32; 4], words: &'static str, size: f32, ink: u32, fill: u32) -> Sign { Sign { plate, words, size, ink, fill } }
/// The worlds with a picture, their sign, the colour behind them at the top and at the bottom, and the picture in a sentence. It is scenery: none of it stands for work.
pub const PICTURES: [(&str, Sign, u32, u32, &str); 7] = [
    ("eternal-transit", sign([178.0, 354.0, 204.0, 30.0], "ETERNAL TRANSIT  //  13", 14.0, 0xffdca3, 0x161a30), 0x171a30, 0x2a2843, "A drawing of a long saloon at night, with a row of seats, a desk with a lamp and a city outside the windows."),
    ("somnia", sign([138.0, 276.0, 284.0, 36.0], "SOMNIA  //  FIELD STATION", 19.0, 0xf5e9fa, 0x49436a), 0x9a7aa8, 0xc9afcb, "A drawing of three islands floating in a violet sky, with a glasshouse, a two-story house and a lookout."),
    ("afterhours", sign([88.0, 352.0, 384.0, 36.0], "AFTERHOURS  //  OPERATIONS FLOOR", 19.0, 0xf4c09c, 0x1f2233), 0x12162a, 0x232439, "A drawing of an empty office at midnight, with four desks, their screens lit green, and a city outside the windows."),
    ("dead-signal", sign([122.0, 352.0, 316.0, 36.0], "DEAD SIGNAL  //  LOCAL REVIEW", 18.0, 0xa4e3bc, 0x15252e), 0x0a151c, 0x13252d, "A drawing of a dark hall of equipment racks with small green lights and one large old terminal on a desk."),
    ("crossroads", sign([118.0, 352.0, 324.0, 36.0], "CROSSROADS  //  STORY DEPOT", 19.0, 0xf5c68e, 0x301f34), 0x241a38, 0x7a4660, "A drawing of a small depot with lit windows at dusk, under a low sun, and a doorway that stands alone."),
    ("abyssal", sign([116.0, 352.0, 328.0, 36.0], "ABYSSAL  //  EVIDENCE ARCHIVE", 19.0, 0x9deded, 0x142638), 0x071a2b, 0x12344d, "A drawing of a reading room under the sea, with rows of drawers and a table with a lamp."),
    ("poolnet", sign([119.0, 352.0, 322.0, 36.0], "POOLNET  //  FOCUS SANCTUARY", 18.0, 0xd7f9ef, 0x24535a), 0x86aca5, 0xb4cfc4, "A drawing of a quiet tiled hall with four columns, a still pool and a bench."),
];
/// Each picture is laid out on a sheet of this size, which is enlarged evenly to fit the window.
pub const SHEET: V = V::new(560.0, 400.0);
/// Words on a picture: their middle, what they say, how large and in which colour.
pub struct Words { pub at: V, pub words: String, pub size: f32, pub ink: C }

/// One world as a picture for a window of this size. `second` moves what is outside a train that rides.
pub fn world(id: &str, size: V, riding: bool, second: u64, plain: bool, rooms: &[(String, usize, usize)]) -> (Brush, Vec<Words>) {
    // A world without a picture of its own shows SOMNIA.
    let (id, sign, high, low, _) = PICTURES.iter().find(|p| p.0 == id).unwrap_or(&PICTURES[1]);
    let k = (size.x / SHEET.x).min(size.y / SHEET.y);
    let corner = (size - SHEET * k) / 2.0;
    let whole = R::at(V::ZERO, size);
    let (at, s) = if matches!(*id, "somnia" | "crossroads") { (v(280.0, 225.0), 230.0) } else { (v(280.0, 233.0), 214.0) };
    let mut brush = Brush::default();
    let mut art = Art::new(&mut brush, corner + at * k, s * k);
    art.shade(V::ZERO, v(size.x, 0.0), size, v(0.0, size.y), c(*high), c(*low));
    match *id {
        "eternal-transit" => art.eternal_transit(riding, (second % 86_400) as f32),
        "afterhours" => art.afterhours(), "dead-signal" => art.dead_signal(), "crossroads" => art.crossroads(whole), "abyssal" => art.abyssal(), "poolnet" => art.poolnet(),
        _ => art.somnia(plain, whole),
    }
    let place = |b: [f32; 4]| R::at((corner + v(b[0], b[1]) * k).round(), (v(b[2], b[3]) * k).round());
    brush.draw_plate(place(sign.plate), c(sign.fill), c(sign.ink).darkened(0.35));
    let mut words = vec![Words { at: corner + v(sign.plate[0] + sign.plate[2] / 2.0, sign.plate[1] + sign.plate[3] / 2.0) * k, words: sign.words.into(), size: sign.size * k, ink: c(sign.ink) }];
    if *id == "somnia" && !rooms.is_empty() {
        brush.draw_plate(place([94.0, 318.0, 372.0, 72.0]), c(0x49436a), c(0x7b739f));
        for (title, x, y) in rooms {
            let (x, y) = (100.0 + 121.0 * *x as f32, 324.0 + 32.0 * *y as f32);
            brush.draw_plate(place([x, y, 118.0, 28.0]), c(0x555b74), c(0x555b74));
            words.push(Words { at: corner + v(x + 59.0, y + 14.0) * k, words: title.clone(), size: 11.0 * k, ink: c(0xf1f8e9) });
        }
    }
    (brush, words)
}

/// What a community room is painted from: its letters, which walls are tall, its quiet colours, and the doors that lead nowhere yet.
#[derive(Default)]
pub struct Dressed { rows: Vec<Vec<char>>, tall: HashSet<At>, shut: Vec<char>, ground_color: C, wall_color: C, tint: C }
impl Default for C { fn default() -> Self { WHITE } }
impl Dressed {
    /// The room's own colour is mixed into quiet ones, so that no map is glaring or black.
    pub fn new(rows: &[Vec<char>], accent: C, shut: Vec<char>) -> Self {
        let mut d = Self { rows: rows.to_vec(), tall: HashSet::new(), shut, tint: accent.lerp(c(0x9aa3d0), 0.35), ground_color: accent.lerp(c(0x454a72), 0.74), wall_color: accent.lerp(c(0x5a6396), 0.72) };
        for y in 0..rows.len() { for x in 0..rows[y].len() { let q = (x as i64, y as i64); if d.may_be_tall(q) { d.tall.insert(q); } } }
        d
    }
    fn may_be_tall(&self, q: At) -> bool {
        if [(0, 0), (-1, -1), (-1, 0), (0, -1), (-2, -2), (-2, -1), (-1, -2)].iter().any(|b| layout::letter(&self.rows, go(q, *b)) != '#') { return false; }
        // Along the outer edge only the outside lies behind, and the wall may rise again after a gap.
        q.0 == 0 || q.1 == 0 || [(-1, -1), LEFT, UP].iter().all(|b| self.tall.contains(&go(q, *b)))
    }
}
/// A community room for a window of this size, with the walker in it. Answers where its middle is and half a tile's width, to find a tile again.
pub fn room(room: &layout::Room, size: V, walker: At, goal: At, leads: impl Fn(char) -> bool, plain: bool) -> (Brush, V, f32) {
    let (wide, deep) = (room.wide as f32, room.rows.len() as f32);
    let across = wide + deep;
    // The whole room in view, with its name below it, and small rooms not blown up.
    let sx = ((size.x - 24.0) / across).min((size.y - 60.0) / (across * 0.5 + 1.5)).clamp(1.0, 34.0);
    let origin = v(size.x / 2.0 - (wide - deep) * sx / 2.0, (size.y - 34.0 - (across * 0.5 + 1.2) * sx) / 2.0 + 1.45 * sx).round();
    let mut brush = Brush::default();
    let mut art = Art::new(&mut brush, origin, sx);
    art.room = Dressed::new(&room.rows, hex(room.manifest["accent"].as_str().unwrap_or("")), room.doors.keys().filter_map(|m| m.chars().next()).filter(|m| !leads(*m)).collect());
    art.night(size, plain);
    let mut cells: Vec<At> = (0..room.rows.len() as i64).flat_map(|y| (0..room.wide as i64).map(move |x| (x, y))).collect();
    for q in &cells { art.skirt(*q); }
    for q in &cells { art.cell(*q); }
    for q in &cells { art.lamplight(*q); }
    art.marker(goal);
    // From the back to the front, the walker among the pieces.
    cells.sort_by_key(|q| (q.0 + q.1, q.0));
    for q in cells { art.piece(q); if q == walker { art.walker(q); } }
    (brush, origin, sx)
}
/// The tile under a point of that picture.
pub fn tile_at(p: V, origin: V, sx: f32) -> At {
    let p = p - origin;
    (((p.x / sx + p.y / (sx * 0.5)) / 2.0).round() as i64, ((p.y / (sx * 0.5) - p.x / sx) / 2.0).round() as i64)
}

/// The painter. A place is x (to the lower right), y (to the lower left) and z (up); s is half the width on the canvas of a plate that reaches from -1 to 1.
pub struct Art<'a> { b: &'a mut Brush, at: V, s: f32, /** How far the two back walls of a room stand from its middle. */ far: V, room: Dressed }
impl<'a> Art<'a> {
    pub fn new(b: &'a mut Brush, at: V, s: f32) -> Self { Self { b, at, s, far: V::splat(1.0), room: Dressed::default() } }
    fn sub(&mut self, at: V, s: f32) -> Art<'_> { Art::new(self.b, at, s) }
    /// A place on the ground.
    pub fn g(&self, x: f32, y: f32) -> V { self.p(x, y, 0.0) }
    /// The same light as `soft` on the floor of the room. It ends where the floor does.
    pub fn pool(&mut self, x: f32, y: f32, wide: f32, tall: f32, color: C, strength: f32) {
        let floor = [self.g(-self.far.x, -self.far.y), self.g(self.far.x, -self.far.y), self.g(self.far.x, self.far.y), self.g(-self.far.x, self.far.y)];
        let (middle, reach) = (self.g(x, y), v(wide, tall) * self.s);
        for i in 0..24 {
            let rim = |i: i32| { let t = TAU * i as f32 / 24.0; middle + v(t.cos() * reach.x, t.sin() * reach.y) };
            let part = cut(&[middle, rim(i), rim(i + 1)], &floor);
            let colors: Vec<C> = part.iter().map(|p| { let d = *p - middle; color.a(strength * (1.0 - v(d.x / reach.x, d.y / reach.y).length()).clamp(0.0, 1.0)) }).collect();
            self.b.draw_polygon(part, colors);
        }
    }
    /// Part of a shape: what of it lies inside an opening.
    pub fn within(&mut self, shape: &[V], opening: &[V], color: C) { let part = cut(shape, opening); self.b.draw_colored_polygon(part, color); }
    fn island(&mut self, x: f32, y: f32, size: f32) -> Art<'_> {
        let k = self.s / 230.0;
        let at = self.at + (v(x, y) - v(280.0, 225.0)) * k;
        let mut art = self.sub(at, size * k);
        let deep = art.s;
        // Below the lawn the rock narrows in three steps. Each hides the top of the one below it.
        for (r, top, low, tone) in [(0.42, 0.52, 0.86, 0x4c4577), (0.74, 0.26, 0.52, 0x574f86), (1.0, 0.0, 0.26, 0x645b94)] {
            let (top, low, n) = (v(0.0, deep * top), v(0.0, deep * low), r * 0.8);
            art.quad(art.g(-r, r) + top, art.g(r, r) + top, art.g(n, n) + low, art.g(-n, n) + low, c(tone));
            art.quad(art.g(r, r) + top, art.g(r, -r) + top, art.g(n, -n) + low, art.g(n, n) + low, c(tone).darkened(0.22));
        }
        art.quad(art.g(-1.0, -1.0), art.g(1.0, -1.0), art.g(1.0, 1.0), art.g(-1.0, 1.0), c(0x8cc6aa));
        art.quad(art.g(-0.8, -0.8), art.g(0.8, -0.8), art.g(0.8, 0.8), art.g(-0.8, 0.8), c(0x95cfb3));
        let rim = [art.g(-1.0, 1.0), art.g(-1.0, -1.0), art.g(1.0, -1.0), art.g(1.0, 1.0), art.g(-1.0, 1.0)];
        art.b.draw_polyline(rim, c(0xb5ecd8), 1.5);
        art
    }

    // colony_art.gd
    pub fn p(&self, x: f32, y: f32, z: f32) -> V {
        self.at + v((x - y) * self.s * 0.5, (x + y) * self.s * 0.25 - z * self.s * 0.5)
    }
    pub fn quad(&mut self, a: V, b: V, c: V, d: V, color: C) {
        self.b.draw_colored_polygon(&[a, b, c, d], color);
    }
    /// A solid block: lit on top, half lit towards the lower left, dark towards the lower right.
    pub fn block(&mut self, x0: f32, y0: f32, x1: f32, y1: f32, z0: f32, z1: f32, color: C) {
        self.quad(self.p(x0, y1, z1), self.p(x1, y1, z1), self.p(x1, y1, z0), self.p(x0, y1, z0), color.darkened(0.28));
        self.quad(self.p(x1, y1, z1), self.p(x1, y0, z1), self.p(x1, y0, z0), self.p(x1, y1, z0), color.darkened(0.5));
        self.quad(self.p(x0, y0, z1), self.p(x1, y0, z1), self.p(x1, y1, z1), self.p(x0, y1, z1), color);
        self.b.draw_polyline(&[self.p(x0, y1, z1), self.p(x1, y1, z1), self.p(x1, y0, z1)], color.lightened(0.3), 1.0);
    }
    /// Rows of windows on both faces that can be seen of a block.
    pub fn windows(&mut self, x0: f32, y0: f32, x1: f32, y1: f32, z0: f32, z1: f32, across: f32, rows: f32, color: C) {
        for row in (0..(rows) as i32).map(|i| i as f32) {
            let low = lerpf(z0, z1, (row + 0.25) / rows);
            let high = lerpf(z0, z1, (row + 0.75) / rows);
            for i in (0..(across) as i32).map(|i| i as f32) {
                let a = (i + 0.25) / across;
                let b = (i + 0.75) / across;
                // Some are dark, always the same ones.
                let lit = if (i * 5.0 + row * 3.0) % 4.0 != 1.0 { color } else { color.darkened(0.65) };
                self.quad(self.p(lerpf(x0, x1, a), y1, high), self.p(lerpf(x0, x1, b), y1, high), self.p(lerpf(x0, x1, b), y1, low), self.p(lerpf(x0, x1, a), y1, low), lit);
                self.quad(self.p(x1, lerpf(y1, y0, a), high), self.p(x1, lerpf(y1, y0, b), high), self.p(x1, lerpf(y1, y0, b), low), self.p(x1, lerpf(y1, y0, a), low), lit.darkened(0.25));
            }
        }
    }
    /// A pitched roof whose ridge runs along x.
    pub fn gable(&mut self, x0: f32, y0: f32, x1: f32, y1: f32, z: f32, rise: f32, color: C) {
        let ridge = (y0 + y1) * 0.5;
        self.quad(self.p(x0, y0, z), self.p(x1, y0, z), self.p(x1, ridge, z + rise), self.p(x0, ridge, z + rise), color.darkened(0.35));
        self.quad(self.p(x0, ridge, z + rise), self.p(x1, ridge, z + rise), self.p(x1, y1, z), self.p(x0, y1, z), color);
        self.b.draw_colored_polygon(&[self.p(x1, y0, z), self.p(x1, ridge, z + rise), self.p(x1, y1, z)], color.darkened(0.55));
    }
    /// A round body seen from the side, such as a chimney or a drum.
    pub fn drum(&mut self, x: f32, y: f32, z0: f32, z1: f32, radius: f32, color: C) {
        let low = self.p(x, y, z0);
        let high = self.p(x, y, z1);
        let r = radius * self.s * 0.5;
        for part in [[-1.0, -0.35, 0.12], [-0.35, 0.35, 0.3], [0.35, 1.0, 0.52]] {
            self.b.draw_rect(R::new(high.x + r * part[0], high.y, r * (part[1] - part[0]), low.y - high.y + r * 0.35), color.darkened(part[2]));
        }
        self.oval(high, r, color.lightened(0.08));
    }
    pub fn oval(&mut self, centre: V, r: f32, color: C) {
        let mut ring = vec![];
        for i in (0..16).map(|i| i as f32) {
            ring.push(centre + v(cos(TAU * i / 16.0), sin(TAU * i / 16.0) * 0.5) * r);
        }
        self.b.draw_colored_polygon(ring, color);
    }
    pub fn tree(&mut self, x: f32, y: f32, z: f32, size: f32, color: C) {
        let top = self.p(x, y, z);
        self.b.draw_line(self.p(x, y, z - 0.3), top, c(0x59402f), maxf(1.0, self.s * 0.05));
        for leaf in [[0.0, 0.0, 1.0, 0.25], [-0.25, -0.2, 0.72, 0.0], [0.1, -0.45, 0.5, -0.25]] {
            let shade = if leaf[3] >= 0.0 { color.darkened(leaf[3]) } else { color.lightened(-leaf[3]) };
            self.b.draw_circle(top + v(leaf[0], leaf[1]) * size * self.s * 0.5, leaf[2] * size * self.s * 0.28, shade);
        }
    }
    pub fn beam(&mut self, a: V, b: V, color: C, width: f32) {
        self.b.draw_line(a, b, color, maxf(1.0, self.s * width));
    }
    /// The plate a district stands on, thick enough to float.
    pub fn plate(&mut self, ground: C, rim: C) {
        let deep = self.s * 0.3;
        let drop = v(0.0, deep);
        let left = self.g(-1.0, 1.0);
        let front = self.g(1.0, 1.0);
        let right = self.g(1.0, -1.0);
        self.quad(left, front, front + drop, left + drop * 0.8, ground.darkened(0.42));
        self.quad(front, right, right + drop * 0.8, front + drop, ground.darkened(0.62));
        self.quad(self.g(-1.0, -1.0), right, front, left, ground);
        for i in ((1.0) as i32..(4.0) as i32).map(|i| i as f32) {
            let t = -1.0 + i * 0.5;
            self.b.draw_line(self.g(t, -1.0), self.g(t, 1.0), ground.lightened(0.09), 1.0);
            self.b.draw_line(self.g(-1.0, t), self.g(1.0, t), ground.lightened(0.09), 1.0);
        }
        self.b.draw_line(left + drop * 0.5, front + drop * 0.55, rim.darkened(0.25), 1.0);
        self.b.draw_line(front + drop * 0.55, right + drop * 0.5, rim.darkened(0.45), 1.0);
        self.b.draw_polyline(&[left, self.g(-1.0, -1.0), right, front, left], rim, 1.5);
    }
    pub fn building(&mut self, id: &str, color: C) {
        let wall = color.lerp(c(0x3a3d63), 0.55);
        match id {
            "nexus" => {
                for corner in [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72]] {
                    self.pylon(corner[0], corner[1], color);
                }
                self.block(-0.55, -0.55, 0.55, 0.55, 0.0, 0.35, wall);
                self.windows(-0.55, -0.55, 0.55, 0.55, 0.03, 0.32, 4.0, 1.0, LAMP);
                self.block(-0.36, -0.36, 0.36, 0.36, 0.35, 1.15, wall.lightened(0.08));
                self.windows(-0.36, -0.36, 0.36, 0.36, 0.38, 1.12, 3.0, 4.0, color);
                self.block(-0.2, -0.2, 0.2, 0.2, 1.15, 1.6, color.darkened(0.1));
                self.beam(self.p(0.0, 0.0, 1.6), self.p(0.0, 0.0, 2.15), color.lightened(0.4), 0.05);
                self.b.draw_circle(self.p(0.0, 0.0, 2.15), maxf(1.5, self.s * 0.07), WHITE);
                self.pylon(0.72, 0.72, color);
            }
            "mall" => {
                self.block(-0.7, -0.6, 0.7, 0.6, 0.0, 0.4, wall);
                self.windows(-0.7, -0.6, 0.7, 0.6, 0.02, 0.3, 6.0, 1.0, LAMP);
                // A long glass vault over the main hall.
                let mut vault = vec![];
                for i in (0..9).map(|i| i as f32) {
                    vault.push(self.p(0.6, -0.44 + i * 0.11, 0.4 + 0.38 * sin(PI * i / 8.0)));
                }
                for i in (0..8).map(|i| i as f32) {
                    let a = -0.44 + i * 0.11;
                    let rise = 0.4 + 0.38 * sin(PI * i / 8.0);
                    let next = 0.4 + 0.38 * sin(PI * (i + 1.0) / 8.0);
                    self.quad(self.p(-0.6, a, rise), self.p(0.6, a, rise), self.p(0.6, a + 0.11, next), self.p(-0.6, a + 0.11, next), GLASS.darkened(0.5 - i * 0.06));
                }
                self.b.draw_colored_polygon(&vault, GLASS.darkened(0.62));
                self.b.draw_polyline(vault, color, maxf(1.0, self.s * 0.03));
                for x in [-0.6, -0.2, 0.2] {
                    self.beam(self.p(x, 0.0, 0.78), self.p(x, 0.33, 0.55), color, 0.03);
                    self.beam(self.p(x, 0.33, 0.55), self.p(x, 0.44, 0.4), color, 0.03);
                }
                self.block(0.3, 0.62, 0.62, 0.7, 0.1, 0.62, color);
            }
            "engineering" => {
                self.block(-0.7, -0.65, 0.05, 0.1, 0.0, 1.0, wall);
                self.windows(-0.7, -0.65, 0.05, 0.1, 0.05, 0.95, 3.0, 4.0, color);
                self.block(0.15, -0.6, 0.7, 0.0, 0.0, 0.55, wall.lightened(0.06));
                self.windows(0.15, -0.6, 0.7, 0.0, 0.05, 0.5, 3.0, 2.0, LAMP);
                self.block(-0.5, 0.3, 0.55, 0.7, 0.0, 0.28, wall.darkened(0.1));
                self.windows(-0.5, 0.3, 0.55, 0.7, 0.04, 0.24, 5.0, 1.0, color);
                let mast = self.p(0.42, -0.3, 1.75);
                self.beam(self.p(0.42, -0.3, 0.55), mast, c(0xffc46b), 0.06);
                self.beam(self.p(-0.35, -0.3, 1.6), self.p(0.85, -0.3, 1.6), c(0xffc46b), 0.05);
                self.beam(mast, self.p(-0.35, -0.3, 1.6), c(0xb98a4c), 0.03);
                self.beam(mast, self.p(0.85, -0.3, 1.6), c(0xb98a4c), 0.03);
                self.beam(self.p(-0.25, -0.3, 1.6), self.p(-0.25, -0.3, 1.2), c(0xb98a4c), 0.03);
            }
            "archive" => {
                for step in (0..4).map(|i| i as f32) {
                    let w = 0.72 - step * 0.14;
                    let z = step * 0.32;
                    self.block(-w, -w, w, w, z, z + 0.32, wall.lightened(step * 0.06));
                    self.windows(-w, -w, w, w, z + 0.04, z + 0.3, 7.0 - step, 1.0, if step % 2.0 == 0.0 { color.lightened(0.2) } else { LAMP });
                }
                self.block(-0.1, -0.1, 0.1, 0.1, 1.28, 1.62, color);
            }
            "observatory" => {
                self.block(-0.68, -0.68, 0.68, 0.68, 0.0, 0.2, wall);
                self.drum(0.0, 0.0, 0.2, 0.72, 0.85, wall.lightened(0.12));
                self.dome(self.p(0.0, 0.0, 0.72), 0.85 * self.s * 0.5, color);
                self.block(0.42, 0.42, 0.68, 0.68, 0.2, 0.42, wall.lightened(0.1));
                self.windows(0.42, 0.42, 0.68, 0.68, 0.22, 0.4, 2.0, 1.0, LAMP);
            }
            "industrial" => {
                for x in [-0.15, 0.4] {
                    self.drum(x, -0.52, 0.0, 1.45, 0.17, color.darkened(0.3));
                    self.drum(x, -0.52, 1.2, 1.32, 0.18, c(0xe9e2d6));
                    for puff in (0..3).map(|i| i as f32) {
                        self.b.draw_circle(self.p(x, -0.52, 1.68 + puff * 0.3) + v(puff * self.s * 0.08, 0.0), self.s * (0.09 + puff * 0.035), rgb(0.8, 0.78, 0.86, 0.34 - puff * 0.09));
                    }
                }
                for i in (0..3).map(|i| i as f32) {
                    let x = -0.7 + i * 0.42;
                    self.block(x, -0.15, x + 0.4, 0.65, 0.0, 0.42, wall);
                    self.quad(self.p(x, -0.15, 0.42), self.p(x, 0.65, 0.42), self.p(x + 0.4, 0.65, 0.75), self.p(x + 0.4, -0.15, 0.75), wall.lightened(0.16));
                    self.quad(self.p(x + 0.4, -0.15, 0.75), self.p(x + 0.4, 0.65, 0.75), self.p(x + 0.4, 0.65, 0.42), self.p(x + 0.4, -0.15, 0.42), LAMP.darkened(0.15));
                    self.b.draw_colored_polygon(&[self.p(x, 0.65, 0.42), self.p(x + 0.4, 0.65, 0.75), self.p(x + 0.4, 0.65, 0.42)], wall.darkened(0.3));
                }
                self.windows(-0.7, -0.15, 0.54, 0.65, 0.06, 0.3, 6.0, 1.0, color);
            }
            "residential" => {
                for house in [[-0.68, -0.7, 0xc9785f as f32], [0.12, -0.7, 0x6f8fae as f32], [-0.68, 0.1, 0x8a7bb5 as f32], [0.12, 0.1, 0xd09a58 as f32]] {
                    let x = house[0];
                    let y = house[1];
                    self.block(x, y, x + 0.55, y + 0.5, 0.0, 0.38, c(0xd8cbb2).lerp(wall, 0.35));
                    self.windows(x, y, x + 0.55, y + 0.5, 0.08, 0.34, 2.0, 1.0, LAMP);
                    self.gable(x - 0.03, y - 0.04, x + 0.58, y + 0.54, 0.38, 0.34, cf(house[2]));
                }
                self.tree(-0.02, 0.78, 0.35, 0.36, c(0x79b886));
                self.tree(0.82, -0.05, 0.35, 0.36, c(0x79b886));
            }
            "botanical" => {
                self.tree(-0.6, -0.6, 0.55, 0.7, color.darkened(0.25));
                self.tree(0.6, -0.62, 0.5, 0.6, color.darkened(0.35));
                self.block(-0.5, -0.45, 0.5, 0.45, 0.0, 0.16, wall);
                for i in (0..8).map(|i| i as f32) {
                    let a = -0.45 + i * 0.1125;
                    let rise = 0.16 + 0.72 * sin(PI * i / 8.0);
                    let next = 0.16 + 0.72 * sin(PI * (i + 1.0) / 8.0);
                    self.quad(self.p(-0.5, a, rise), self.p(0.5, a, rise), self.p(0.5, a + 0.1125, next), self.p(-0.5, a + 0.1125, next), color.lerp(GLASS, 0.3 + i * 0.06).darkened(0.42 - i * 0.045));
                }
                let mut arch = vec![];
                for i in (0..9).map(|i| i as f32) {
                    arch.push(self.p(0.5, -0.45 + i * 0.1125, 0.16 + 0.72 * sin(PI * i / 8.0)));
                }
                self.b.draw_colored_polygon(&arch, color.darkened(0.55));
                self.b.draw_polyline(arch, GLASS, 1.0);
                for x in [-0.5, -0.17, 0.17] {
                    self.beam(self.p(x, 0.0, 0.88), self.p(x, 0.32, 0.66), GLASS, 0.025);
                    self.beam(self.p(x, 0.32, 0.66), self.p(x, 0.45, 0.16), GLASS, 0.025);
                }
                self.tree(-0.62, 0.66, 0.42, 0.55, color);
                self.tree(0.7, 0.6, 0.34, 0.44, color.lightened(0.1));
            }
            "midnight" => {
                self.block(-0.7, -0.7, -0.2, -0.2, 0.0, 1.35, wall.darkened(0.25));
                self.windows(-0.7, -0.7, -0.2, -0.2, 0.05, 1.3, 3.0, 6.0, c(0x8f7bd6));
                self.block(0.1, -0.65, 0.6, -0.15, 0.0, 0.95, wall.darkened(0.35));
                self.windows(0.1, -0.65, 0.6, -0.15, 0.05, 0.9, 3.0, 4.0, LAMP);
                self.block(-0.6, 0.1, -0.05, 0.65, 0.0, 0.7, wall.darkened(0.3));
                self.windows(-0.6, 0.1, -0.05, 0.65, 0.05, 0.65, 3.0, 3.0, color);
                self.block(0.2, 0.15, 0.7, 0.65, 0.0, 0.4, wall.darkened(0.2));
                self.quad(self.p(0.24, 0.66, 0.36), self.p(0.66, 0.66, 0.36), self.p(0.66, 0.66, 0.12), self.p(0.24, 0.66, 0.12), color);
                // A neon sign that stands clear of the tall block.
                self.beam(self.p(-0.1, -0.2, 0.75), self.p(-0.1, -0.2, 1.5), color, 0.09);
                self.beam(self.p(-0.1, -0.2, 0.8), self.p(-0.1, -0.2, 1.45), color.lightened(0.65), 0.03);
            }
            "dreamscape" => {
                self.quad(self.g(-0.75, 0.05), self.g(0.75, 0.05), self.g(0.75, 0.75), self.g(-0.75, 0.75), c(0x4f3f7d));
                self.quad(self.g(-0.65, 0.12), self.g(0.65, 0.12), self.g(0.65, 0.68), self.g(-0.65, 0.68), c(0x8fd7e6));
                for x in [-0.35, 0.05, 0.4] {
                    self.b.draw_line(self.g(x, 0.2), self.g(x + 0.15, 0.55), rgb(1.0, 1.0, 1.0, 0.55), 1.0);
                }
                for x in [-0.62, 0.42] {
                    self.block(x, -0.5, x + 0.2, -0.3, 0.0, 1.05, color.lerp(WHITE, 0.25).darkened(0.08));
                }
                self.block(-0.7, -0.55, 0.7, -0.25, 1.05, 1.24, color.lerp(WHITE, 0.35));
                self.b.draw_circle(self.p(-0.1, -0.4, 0.62), self.s * 0.15, c(0xfff3d6));
                for stair in (0..4).map(|i| i as f32) {
                    self.block(-0.32 + stair * 0.16, -0.86, -0.16 + stair * 0.16, -0.64, 1.45 + stair * 0.12, 1.53 + stair * 0.12, color.lightened(0.2));
                }
            }
            "backrooms" => {
                self.quad(self.g(-0.8, -0.8), self.g(0.8, -0.8), self.g(0.8, 0.8), self.g(-0.8, 0.8), c(0xa88f3f));
                let paper = color.darkened(0.08);
                for part in [[-0.8, -0.8, 0.8, -0.72], [-0.8, -0.72, -0.72, 0.8], [-0.3, -0.72, -0.22, -0.1], [0.2, -0.4, 0.8, -0.32], [-0.72, 0.1, 0.1, 0.18], [0.4, -0.05, 0.48, 0.5], [-0.2, 0.45, 0.4, 0.53], [-0.72, 0.72, 0.2, 0.8], [0.72, -0.32, 0.8, 0.8]] {
                    self.block(part[0], part[1], part[2], part[3], 0.0, 0.42, paper);
                }
                // Light panels where the ceiling would be.
                for lamp in [[-0.55, -0.4], [0.05, -0.15], [0.5, -0.6], [-0.4, 0.45], [0.58, 0.2]] {
                    let x = lamp[0];
                    let y = lamp[1];
                    self.quad(self.p(x - 0.1, y - 0.04, 0.66), self.p(x + 0.1, y - 0.04, 0.66), self.p(x + 0.1, y + 0.04, 0.66), self.p(x - 0.1, y + 0.04, 0.66), c(0xfffbe0));
                }
            }
            "hypernet" => {
                self.block(-0.75, -0.75, 0.35, -0.35, 0.0, 0.62, wall);
                self.windows(-0.75, -0.75, 0.35, -0.35, 0.05, 0.55, 5.0, 2.0, LAMP);
                self.block(0.5, -0.75, 0.75, -0.5, 0.0, 1.5, wall.lightened(0.08));
                self.b.draw_circle(self.p(0.62, -0.5, 1.28), self.s * 0.058, c(0xfff6dd));
                self.beam(self.p(0.62, -0.5, 1.28), self.p(0.62, -0.5, 1.36), NIGHT, 0.02);
                self.quad(self.g(-0.95, 0.12), self.g(0.95, 0.12), self.g(0.95, 0.55), self.g(-0.95, 0.55), NIGHT.lightened(0.06));
                for y in [0.2, 0.47] {
                    self.b.draw_line(self.g(-0.95, y), self.g(0.95, y), c(0x8f94b8), 1.0);
                }
                for x in [-0.7, 0.0, 0.7] {
                    self.beam(self.g(x, -0.05), self.p(x, -0.05, 0.7), color, 0.05);
                }
                self.block(-0.62, 0.2, 0.5, 0.46, 0.06, 0.36, GLASS.darkened(0.12));
                self.windows(-0.62, 0.2, 0.5, 0.46, 0.16, 0.34, 7.0, 1.0, NIGHT.lightened(0.15));
                self.block(-0.8, -0.2, 0.8, 0.12, 0.7, 0.76, color.darkened(0.05));
            }
            _ => {}
        }
    }
    pub fn pylon(&mut self, x: f32, y: f32, color: C) {
        self.block(x - 0.08, y - 0.08, x + 0.08, y + 0.08, 0.0, 0.42, color.darkened(0.35));
        self.b.draw_circle(self.p(x, y, 0.5), maxf(1.0, self.s * 0.045), LAMP);
    }
    pub fn dome(&mut self, centre: V, r: f32, color: C) {
        for layer in [[1.0, 0.0, 0.42], [0.82, -0.1, 0.24], [0.55, -0.22, 0.05]] {
            let mut half = vec![];
            for i in (0..13).map(|i| i as f32) {
                half.push(centre + v(-cos(PI * i / 12.0) * layer[0] + layer[1], -sin(PI * i / 12.0) * (0.35 + layer[0] * 0.6)) * r);
            }
            self.b.draw_colored_polygon(half, color.darkened(layer[2]));
        }
        self.quad(centre + v(0.1, -0.95) * r, centre + v(0.32, -0.88) * r, centre + v(0.52, -0.12) * r, centre + v(0.24, -0.08) * r, NIGHT);
        self.b.draw_line(centre + v(0.3, -0.55) * r, centre + v(0.72, -1.2) * r, c(0xe8ecff), maxf(1.5, self.s * 0.07));
        self.oval(centre, r * 0.02, color);
    }

    // world_art.gd
    pub fn shade(&mut self, a: V, b: V, c: V, d: V, high: C, low: C) {
        self.b.draw_polygon(&[a, b, c, d], &[high, high, low, low]);
    }
    /// A place on a back wall: side 0 is the one that runs to the right, side 1 the one to the left.
    pub fn w(&self, side: f32, along: f32, z: f32) -> V {
        if side == 0.0 { self.p(along, -self.far.y, z) } else { self.p(-self.far.x, along, z) }
    }
    pub fn on_wall(&mut self, side: f32, from: f32, to: f32, z0: f32, z1: f32, color: C) {
        if to > from {
            self.quad(self.w(side, from, z1), self.w(side, to, z1), self.w(side, to, z0), self.w(side, from, z0), color);
        }
    }
    /// Light that is brightest in the middle and gone at the rim.
    pub fn soft(&mut self, centre: V, wide: f32, tall: f32, color: C, strength: f32) {
        let mut points = vec![centre];
        let mut colors = vec![color.a(strength)];
        for i in (0..25).map(|i| i as f32) {
            points.push(centre + v(cos(TAU * i / 24.0) * wide, sin(TAU * i / 24.0) * tall) * self.s);
            colors.push(color.a(0.0));
        }
        self.b.draw_polygon(points, colors);
    }
    /// The floor of a room in tiles of two colours, and its thickness below the two near edges.
    pub fn ground_floor(&mut self, one: C, other: C, line: C, across: f32, deep: f32) {
        for i in (0..(across) as i32).map(|i| i as f32) {
            for j in (0..(deep) as i32).map(|i| i as f32) {
                let x0 = lerpf(-self.far.x, self.far.x, (i) / across);
                let x1 = lerpf(-self.far.x, self.far.x, (i + 1.0) / across);
                let y0 = lerpf(-self.far.y, self.far.y, (j) / deep);
                let y1 = lerpf(-self.far.y, self.far.y, (j + 1.0) / deep);
                self.quad(self.g(x0, y0), self.g(x1, y0), self.g(x1, y1), self.g(x0, y1), if (i + j) % 2.0 == 0.0 { one } else { other });
            }
        }
        for i in (0..(across + 1.0) as i32).map(|i| i as f32) {
            self.beam(self.g(lerpf(-self.far.x, self.far.x, (i) / across), -self.far.y), self.g(lerpf(-self.far.x, self.far.x, (i) / across), self.far.y), line, 0.003);
        }
        for j in (0..(deep + 1.0) as i32).map(|i| i as f32) {
            self.beam(self.g(-self.far.x, lerpf(-self.far.y, self.far.y, (j) / deep)), self.g(self.far.x, lerpf(-self.far.y, self.far.y, (j) / deep)), line, 0.003);
        }
        self.quad(self.g(-self.far.x, self.far.y), self.g(self.far.x, self.far.y), self.p(self.far.x, self.far.y, -0.09), self.p(-self.far.x, self.far.y, -0.09), one.darkened(0.4));
        self.quad(self.g(self.far.x, self.far.y), self.g(self.far.x, -self.far.y), self.p(self.far.x, -self.far.y, -0.09), self.p(self.far.x, self.far.y, -0.09), one.darkened(0.58));
    }
    /// The top of the two back walls, seen from above.
    pub fn coping(&mut self, z: f32, color: C) {
        self.quad(self.p(-self.far.x - 0.05, -self.far.y - 0.05, z), self.p(self.far.x, -self.far.y - 0.05, z), self.p(self.far.x, -self.far.y, z), self.p(-self.far.x, -self.far.y, z), color);
        self.quad(self.p(-self.far.x - 0.05, self.far.y, z), self.p(-self.far.x - 0.05, -self.far.y - 0.05, z), self.p(-self.far.x, -self.far.y, z), self.p(-self.far.x, self.far.y, z), color.darkened(0.12));
    }
    /// A tower outside a window. It never reaches past the pane.
    pub fn tower(&mut self, side: f32, at_x: f32, wide: f32, pane: R, tall: f32, color: C, lamp: C, lit: f32) {
        let from = clampf(at_x, pane.position.x, pane.end.x);
        let to = clampf(at_x + wide, pane.position.x, pane.end.x);
        self.on_wall(side, from, to, pane.position.y, pane.position.y + tall, color);
        if lit == 0.0 {
            return;
        }
        for row in (0..((tall / 0.06).floor()) as i32).map(|i| i as f32) {
            for column in (0..2).map(|i| i as f32) {
                let x = at_x + wide * (0.2 + 0.4 * column);
                if (row * 3.0 + column + lit) % 4.0 == 0.0 || x < pane.position.x || x + wide * 0.2 > pane.end.x {
                    continue;
                }
                self.on_wall(side, x, x + wide * 0.2, pane.position.y + 0.025 + row * 0.06, pane.position.y + 0.05 + row * 0.06, lamp);
            }
        }
    }
    pub fn seat(&mut self, x: f32, y: f32, color: C) {
        self.block(x - 0.1, y - 0.06, x + 0.1, y - 0.02, 0.05, 0.34, color.lightened(0.06));
        self.block(x - 0.1, y - 0.02, x + 0.1, y + 0.16, 0.05, 0.14, color);
    }
    /// A chair that stands with its back to the viewer.
    pub fn chair(&mut self, x: f32, y: f32, color: C) {
        self.soft(self.g(x, y), 0.12, 0.06, BLACK, 0.35);
        for leg in [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]] {
            self.beam(self.g(x + leg[0], y + leg[1]), self.p(x + leg[0], y + leg[1], 0.15), color.darkened(0.4), 0.008);
        }
        self.block(x - 0.09, y - 0.09, x + 0.09, y + 0.09, 0.15, 0.18, color);
        self.block(x - 0.09, y + 0.07, x + 0.09, y + 0.1, 0.18, 0.38, color.lightened(0.08));
    }
    pub fn table(&mut self, x0: f32, y0: f32, x1: f32, y1: f32, z: f32, color: C) {
        self.quad(self.g(x0, y0), self.g(x1, y0), self.g(x1, y1), self.g(x0, y1), rgb(0.0, 0.0, 0.0, 0.28));
        for leg in [[x0 + 0.03, y0 + 0.03], [x1 - 0.03, y0 + 0.03], [x0 + 0.03, y1 - 0.03], [x1 - 0.03, y1 - 0.03]] {
            self.block(leg[0] - 0.02, leg[1] - 0.02, leg[0] + 0.02, leg[1] + 0.02, 0.0, z, color.darkened(0.35));
        }
        self.block(x0, y0, x1, y1, z, z + 0.04, color);
    }
    pub fn lamp_on(&mut self, x: f32, y: f32, z: f32, color: C, metal: C) {
        self.oval(self.p(x, y, z), self.s * 0.035, metal);
        self.beam(self.p(x, y, z), self.p(x, y, z + 0.17), metal, 0.01);
        self.soft(self.p(x, y, z + 0.1), 0.26, 0.17, color, 0.4);
        self.b.draw_colored_polygon(&[self.p(x, y, z + 0.27) + v(-self.s * 0.022, 0.0), self.p(x, y, z + 0.27) + v(self.s * 0.022, 0.0), self.p(x, y, z + 0.15) + v(self.s * 0.06, 0.0), self.p(x, y, z + 0.15) + v(-self.s * 0.06, 0.0)], color);
    }
    /// One long glazed saloon. It is the waiting room and the carriage alike, so it shows no train and
    /// no platform. Only what is outside moves, one step a second while a ride is on. The step comes
    /// from how long the program has been running, so nothing out there marks how far the ride has come.
    pub fn eternal_transit(&mut self, moving: bool, second: f32) {
        self.far = v(1.3, 0.7);
        let step = if moving { second } else { 0.0 };
        let pane = R::new(-1.22, 0.2, 2.44, 0.56);
        self.quad(self.w(0.0, -1.3, 0.86), self.w(0.0, 1.3, 0.86), self.w(0.0, 1.3, 0.0), self.w(0.0, -1.3, 0.0), c(0x30284a));
        self.quad(self.w(1.0, 0.7, 0.86), self.w(1.0, -0.7, 0.86), self.w(1.0, -0.7, 0.0), self.w(1.0, 0.7, 0.0), c(0x251f3b));
        self.shade(self.w(0.0, -1.22, 0.76), self.w(0.0, 1.22, 0.76), self.w(0.0, 1.22, 0.2), self.w(0.0, -1.22, 0.2), c(0x0e1530), c(0x2c2f52));
        for i in (0..26).map(|i| i as f32) {
            self.on_wall(0.0, -1.2 + (i * 89.0 % 240.0) / 100.0, -1.19 + (i * 89.0 % 240.0) / 100.0, 0.58 + (i * 37.0 % 17.0) / 100.0, 0.588 + (i * 37.0 % 17.0) / 100.0, c(0xcfd6ff).a(0.55));
        }
        for i in (0..17).map(|i| i as f32) {
            self.tower(0.0, -1.42 + fposmod(i * 0.165 - step * 0.026, 2.8), 0.13, pane, 0.14 + (i * 43.0 % 17.0) / 100.0, c(0x2b2a48), WHITE, 0.0);
        }
        for i in (0..13).map(|i| i as f32) {
            self.tower(0.0, -1.42 + fposmod(i * 0.215 - step * 0.061, 2.8), 0.1, pane, 0.08 + (i * 43.0 % 23.0) / 100.0, c(0x3b3556), c(0xf5bb7f), i + 1.0);
        }
        if moving {
            for i in (0..4).map(|i| i as f32) {
                let x = -1.3 + fposmod(i * 0.65 - step * 0.165, 2.6);
                if absf(x) > 1.19 {
                    continue;
                }
                self.on_wall(0.0, x - 0.006, x + 0.006, 0.2, 0.5, c(0x191a31));
                self.on_wall(0.0, x - 0.025, x + 0.025, 0.5, 0.53, c(0xffd89a));
            }
        }
        for x in [-1.22, -0.42, 0.4, 1.18] {
            self.on_wall(0.0, x, x + 0.045, 0.16, 0.86, c(0x5c496e));
        }
        self.on_wall(0.0, -1.3, 1.3, 0.76, 0.82, c(0x5c496e));
        self.on_wall(0.0, -1.3, 1.3, 0.15, 0.2, c(0x74608a));
        // The sliding door in the short wall is shut.
        self.on_wall(1.0, -0.42, 0.36, 0.0, 0.68, c(0x43375c));
        self.on_wall(1.0, -0.38, -0.05, 0.04, 0.64, c(0x352c4b));
        self.on_wall(1.0, -0.01, 0.32, 0.04, 0.64, c(0x352c4b));
        self.on_wall(1.0, -0.33, -0.1, 0.3, 0.58, c(0x141a33));
        self.on_wall(1.0, 0.04, 0.27, 0.3, 0.58, c(0x141a33));
        self.coping(0.86, c(0x7a6791));
        self.ground_floor(c(0x3a3049), c(0x352b44), c(0x504362), 13.0, 7.0);
        self.quad(self.g(-1.3, 0.02), self.g(1.3, 0.02), self.g(1.3, 0.3), self.g(-1.3, 0.3), rgb(0.0, 0.0, 0.0, 0.14));
        // A shelf for luggage under the ceiling, with nothing on it, and the row of seats.
        self.block(-1.2, -0.7, 0.3, -0.63, 0.78, 0.79, c(0x806c98));
        self.quad(self.g(-1.2, -0.68), self.g(0.3, -0.68), self.g(0.3, -0.4), self.g(-1.2, -0.4), rgb(0.0, 0.0, 0.0, 0.2));
        for i in (0..7).map(|i| i as f32) {
            self.seat(-1.08 + i * 0.215, -0.6, c(0x5a4871));
        }
        self.pool(0.86, -0.12, 0.62, 0.3, c(0xe5bd8c), 0.34);
        self.table(0.52, -0.6, 1.16, -0.3, 0.24, c(0x7d5f63));
        self.block(0.62, -0.5, 0.84, -0.36, 0.28, 0.29, c(0xe9dcc6));
        self.lamp_on(1.0, -0.47, 0.28, c(0xf3cd98), c(0x8a7562));
        self.chair(0.8, -0.1, c(0x5a4871));
        for x in [-0.6, 0.1, 0.8] {
            self.beam(self.p(x, 0.05, 1.0), self.p(x, 0.05, 0.86), c(0x5c496e), 0.006);
            self.soft(self.p(x, 0.05, 0.84), 0.16, 0.1, c(0xf3cd98), 0.28);
            self.oval(self.p(x, 0.05, 0.86), self.s * 0.045, c(0xcaa57c));
            self.oval(self.p(x, 0.05, 0.85), self.s * 0.036, c(0xfbe0b4));
        }
        // The end of one more bench, near the viewer.
        self.block(-1.2, 0.46, -0.5, 0.62, 0.0, 0.12, c(0x4a3a5e));
        self.block(-1.2, 0.62, -0.5, 0.66, 0.0, 0.28, c(0x594770));
    }
    pub fn somnia(&mut self, plain: bool, view: R) {
        // Far islands, hardly to be seen.
        for i in (0..5).map(|i| i as f32) {
            let middle = self.at + v(-215.0 + i * 112.0, -52.0 - (i * 37.0 % 5.0) * 20.0) * self.s / 230.0;
            let r = (16.0 + (i * 29.0) % 13.0) * self.s / 230.0;
            self.b.draw_colored_polygon(&[middle - v(r, 0.0), middle - v(0.0, r * 0.5), middle + v(r, 0.0), middle + v(0.0, r)], c(0x9f83b0));
        }
        if !plain {
            let k = self.s / 230.0;
            for i in (0..46).map(|i| i as f32) {
                // Spread by the golden ratio: even, and never in rows.
                let spot = self.at + v((fposmod(i * 0.618034, 1.0) - 0.5) * (view.size.x / k + 40.0) - 20.0, -205.0 + i * 7.6) * k;
                self.b.draw_rect(R::at(spot, v(43.0, 5.0) * k), c(0xbda5cc));
                self.b.draw_rect(R::at(spot + v(10.0, -3.0) * k, v(26.0, 4.0) * k), c(0xcbb3d7));
            }
        }
        let trunk = c(0x6fa58c);
        let mut garden = self.island(134.0, 172.0, 76.0);
        garden.quad(garden.g(-0.1, 0.1), garden.g(0.12, 0.1), garden.g(0.12, 1.0), garden.g(-0.1, 1.0), c(0xe3d3bd));
        garden.tree(-0.62, -0.55, 0.62, 0.62, trunk);
        garden.block(-0.5, -0.4, 0.5, 0.2, 0.0, 0.12, c(0xe8d4ba));
        garden.block(-0.46, -0.36, 0.46, 0.16, 0.12, 0.42, c(0x9fd9cf));
        garden.gable(-0.5, -0.4, 0.5, 0.2, 0.42, 0.34, c(0xc5f0e6));
        for i in (0..4).map(|i| i as f32) {
            garden.beam(garden.p(-0.46 + i * 0.3, 0.16, 0.12), garden.p(-0.46 + i * 0.3, 0.16, 0.42), c(0xeafff8), 0.03);
        }
        garden.tree(0.7, -0.2, 0.34, 0.4, trunk.lightened(0.1));
        garden.tree(-0.6, 0.6, 0.34, 0.4, trunk);
        garden.post(0.55, 0.62);
        let mut stacks = self.island(283.0, 122.0, 76.0);
        stacks.quad(stacks.g(-0.12, 0.3), stacks.g(0.12, 0.3), stacks.g(0.12, 1.0), stacks.g(-0.12, 1.0), c(0xe3d3bd));
        stacks.block(-0.5, -0.5, 0.5, 0.3, 0.0, 0.6, c(0xe8d4ba));
        stacks.block(-0.4, -0.42, 0.4, 0.22, 0.6, 1.15, c(0xefddc6));
        stacks.gable(-0.48, -0.5, 0.48, 0.3, 1.15, 0.5, c(0x795d9c));
        stacks.quad(stacks.p(-0.1, 0.3, 0.36), stacks.p(0.12, 0.3, 0.36), stacks.g(0.12, 0.3), stacks.g(-0.1, 0.3), c(0x656689));
        for x in [-0.38, 0.22] {
            stacks.quad(stacks.p(x, 0.3, 0.46), stacks.p(x + 0.16, 0.3, 0.46), stacks.p(x + 0.16, 0.3, 0.24), stacks.p(x, 0.3, 0.24), c(0x656689));
        }
        for x in [-0.28, -0.06, 0.16] {
            stacks.quad(stacks.p(x, 0.22, 1.0), stacks.p(x + 0.12, 0.22, 1.0), stacks.p(x + 0.12, 0.22, 0.76), stacks.p(x, 0.22, 0.76), c(0x656689));
        }
        stacks.post(0.66, 0.6);
        let mut lookout = self.island(430.0, 190.0, 76.0);
        lookout.quad(lookout.g(-0.3, 0.1), lookout.g(-0.08, 0.1), lookout.g(-0.08, 1.0), lookout.g(-0.3, 1.0), c(0xe3d3bd));
        lookout.block(-0.7, -0.6, 0.15, 0.1, 0.0, 0.5, c(0xe8d4ba));
        lookout.gable(-0.78, -0.68, 0.23, 0.18, 0.5, 0.36, c(0x795d9c));
        lookout.quad(lookout.p(-0.45, -0.12, 0.73), lookout.p(-0.1, -0.12, 0.73), lookout.p(-0.1, 0.06, 0.6), lookout.p(-0.45, 0.06, 0.6), c(0xb9e7de));
        lookout.quad(lookout.p(-0.28, 0.1, 0.34), lookout.p(-0.1, 0.1, 0.34), lookout.g(-0.1, 0.1), lookout.g(-0.28, 0.1), c(0x656689));
        // The railed deck beside it.
        lookout.block(0.3, -0.75, 0.9, 0.25, 0.0, 0.1, c(0xd9c3a6));
        for y in [-0.7, -0.4, -0.1, 0.2] {
            lookout.beam(lookout.p(0.86, y, 0.1), lookout.p(0.86, y, 0.38), c(0x795d9c), 0.03);
        }
        lookout.beam(lookout.p(0.86, -0.7, 0.38), lookout.p(0.86, 0.2, 0.38), c(0x8f74b3), 0.035);
        for x in [0.35, 0.6] {
            lookout.beam(lookout.p(x, 0.2, 0.1), lookout.p(x, 0.2, 0.38), c(0x795d9c), 0.03);
        }
        lookout.beam(lookout.p(0.35, 0.2, 0.38), lookout.p(0.86, 0.2, 0.38), c(0x8f74b3), 0.035);
        lookout.post(0.3, 0.72);
        if !plain {
            for i in (0..7).map(|i| i as f32) {
                let k = self.s / 230.0;
                let spot = self.at + v(-262.0 + i * 81.0, 14.0 + (i * 23.0) % 26.0) * k;
                self.b.draw_rect(R::at(spot, v(58.0, 4.0) * k), c(0xcbb3d7).a(0.7));
                self.b.draw_rect(R::at(spot + v(14.0, -3.0) * k, v(30.0, 3.0) * k), c(0xd8c5e1).a(0.7));
            }
        }
    }
    /// A lamp post whose lamp is off.
    pub fn post(&mut self, x: f32, y: f32) {
        self.beam(self.g(x, y), self.p(x, y, 0.72), c(0x5d5683), 0.03);
        self.oval(self.p(x, y, 0.74), self.s * 0.07, c(0x7d76a3));
    }
    pub fn afterhours(&mut self) {
        self.far = V::splat(1.0);
        for side in (0..2).map(|i| i as f32) {
            self.shade(self.w(side, -1.0, 0.94), self.w(side, 1.0, 0.94), self.w(side, 1.0, 0.0), self.w(side, -1.0, 0.0), c(0x101629), c(0x222a49));
            let pane = R::new(-0.97, 0.1, 1.94, 0.8);
            for i in (0..9).map(|i| i as f32) {
                self.tower(side, -1.0 + i * 0.23, 0.2, pane, 0.22 + ((i + side * 3.0) * 47.0 % 31.0) / 100.0, c(0x222843), WHITE, 0.0);
            }
            for i in (0..7).map(|i| i as f32) {
                self.tower(side, -0.92 + i * 0.29, 0.13, pane, 0.14 + ((i + side * 2.0) * 43.0 % 41.0) / 100.0, c(0x303650), c(0xe0ad8a), i + side + 1.0);
            }
            // Rain, as it hangs in one moment.
            for i in (0..46).map(|i| i as f32) {
                let x = -0.95 + (i * 53.0 % 187.0) / 100.0;
                let z = 0.16 + (i * i * 37.0 % 70.0) / 100.0;
                self.beam(self.w(side, x, z), self.w(side, x - 0.012, z - 0.035), c(0x7f8cb5).a(0.5), 0.004);
            }
            for i in (0..6).map(|i| i as f32) {
                self.on_wall(side, -1.0 + i * 0.394, -0.97 + i * 0.394, 0.06, 0.94, if side == 0.0 { c(0x685a73) } else { c(0x544961) });
            }
            self.on_wall(side, -1.0, 1.0, 0.0, 0.1, if side == 0.0 { c(0x33324c) } else { c(0x282840) });
            self.on_wall(side, -1.0, 1.0, 0.52, 0.54, if side == 0.0 { c(0x685a73) } else { c(0x544961) });
            self.on_wall(side, -1.0, 1.0, 0.88, 0.94, if side == 0.0 { c(0x685a73) } else { c(0x544961) });
        }
        self.coping(0.94, c(0x7d6d89));
        self.ground_floor(c(0x3a3349), c(0x332d43), c(0x2b263a), 10.0, 10.0);
        // The windows shine a little on the carpet.
        for i in (0..5).map(|i| i as f32) {
            self.quad(self.g(-0.95 + i * 0.394, -1.0), self.g(-0.63 + i * 0.394, -1.0), self.g(-0.63 + i * 0.394, -0.62), self.g(-0.95 + i * 0.394, -0.62), c(0x7d8bc0).a(0.07));
        }
        self.pool(0.0, 0.0, 0.95, 0.46, c(0xf5c399), 0.15);
        self.block(0.72, -0.96, 0.96, -0.72, 0.0, 0.36, c(0x565170));
        for z in [0.12, 0.24] {
            self.quad(self.p(0.74, -0.719, z), self.p(0.94, -0.719, z), self.p(0.94, -0.719, z - 0.012), self.p(0.74, -0.719, z - 0.012), c(0x23223a));
        }
        // Four groups, alike in everything.
        for y in [-0.42, 0.42] {
            for x in [-0.44, 0.42] {
                self.desk(x, y);
            }
        }
        self.plant(-0.84, 0.84);
        for y in [-0.42, 0.42] {
            for x in [-0.44, 0.42] {
                self.beam(self.p(x - 0.2, y, 1.06), self.p(x - 0.2, y, 0.93), c(0x4a415d), 0.004);
                self.beam(self.p(x + 0.2, y, 1.06), self.p(x + 0.2, y, 0.93), c(0x4a415d), 0.004);
                self.soft(self.p(x, y, 0.9), 0.26, 0.14, c(0xf5c399), 0.16);
                self.block(x - 0.26, y - 0.018, x + 0.26, y + 0.018, 0.9, 0.925, c(0xffe6c6));
            }
        }
    }
    pub fn desk(&mut self, x: f32, y: f32) {
        self.quad(self.g(x - 0.3, y - 0.2), self.g(x + 0.32, y - 0.2), self.g(x + 0.32, y + 0.22), self.g(x - 0.3, y + 0.22), rgb(0.0, 0.0, 0.0, 0.22));
        self.block(x - 0.3, y - 0.2, x + 0.3, y - 0.17, 0.0, 0.4, c(0x5f5675));
        self.block(x - 0.28, y - 0.16, x - 0.2, y + 0.08, 0.0, 0.22, c(0x4a415d));
        self.block(x + 0.2, y - 0.16, x + 0.28, y + 0.08, 0.0, 0.22, c(0x4a415d));
        self.block(x - 0.3, y - 0.17, x + 0.3, y + 0.1, 0.22, 0.25, c(0x826f84));
        self.block(x - 0.03, y - 0.08, x + 0.03, y - 0.04, 0.25, 0.29, c(0x171b2b));
        self.block(x - 0.12, y - 0.08, x + 0.12, y - 0.05, 0.28, 0.45, c(0x23283c));
        self.quad(self.p(x - 0.105, y - 0.049, 0.435), self.p(x + 0.105, y - 0.049, 0.435), self.p(x + 0.105, y - 0.049, 0.3), self.p(x - 0.105, y - 0.049, 0.3), c(0xa0c0a3));
        self.block(x - 0.1, y + 0.01, x + 0.08, y + 0.06, 0.25, 0.258, c(0x3a3f56));
        self.chair(x, y + 0.2, c(0x4e4867));
    }
    pub fn plant(&mut self, x: f32, y: f32) {
        self.block(x - 0.07, y - 0.07, x + 0.07, y + 0.07, 0.0, 0.12, c(0x7b6a80));
        for i in (0..8).map(|i| i as f32) {
            let turn = TAU * i / 8.0 + 0.3;
            self.beam(self.p(x, y, 0.12), self.p(x, y, 0.34 + 0.05 * (i % 3.0)) + v(cos(turn) * self.s * 0.1, sin(turn) * self.s * 0.03), c(0x54776b).darkened(0.1 * (i % 3.0)), 0.018);
        }
    }
    pub fn dead_signal(&mut self) {
        self.far = V::splat(1.0);
        for side in (0..2).map(|i| i as f32) {
            self.shade(self.w(side, -1.0, 1.06), self.w(side, 1.0, 1.06), self.w(side, 1.0, 0.0), self.w(side, -1.0, 0.0), c(0x0c1a21), if side == 0.0 { c(0x172d32) } else { c(0x12252b) });
            // Rows further back, each darker than the one before it.
            for row in (0..2).map(|i| i as f32) {
                for i in (0..8).map(|i| i as f32) {
                    let tone = if row == 1.0 { c(0x1b2d37) } else { c(0x14252d) };
                    self.on_wall(side, -0.98 + i * 0.25 + row * 0.05, minf(1.0, -0.78 + i * 0.25 + row * 0.05), 0.0, 1.0 - row * 0.08, if side == 0.0 { tone } else { tone.darkened(0.2) });
                }
            }
        }
        self.coping(1.06, c(0x24414a));
        self.ground_floor(c(0x1f363c), c(0x1b3036), c(0x142529), 8.0, 8.0);
        self.pool(0.05, 0.62, 0.8, 0.42, c(0x8bdbad), 0.34);
        for i in (0..6).map(|i| i as f32) {
            self.rack(-0.74 + i * 0.3, -0.86, 0.0);
        }
        for i in (0..5).map(|i| i as f32) {
            self.rack(-0.86, -0.44 + i * 0.3, 1.0);
        }
        // An empty frame, waiting for nothing.
        for corner in [[0.62, -0.42], [0.86, -0.42], [0.62, -0.2], [0.86, -0.2]] {
            self.beam(self.g(corner[0], corner[1]), self.p(corner[0], corner[1], 0.72), c(0x3c5562), 0.014);
        }
        for z in [0.02, 0.72] {
            self.b.draw_polyline(&[self.p(0.62, -0.42, z), self.p(0.86, -0.42, z), self.p(0.86, -0.2, z), self.p(0.62, -0.2, z), self.p(0.62, -0.42, z)], c(0x4a6674), maxf(1.0, self.s * 0.012));
        }
        // A loose cable that ends on the floor.
        let mut cable = vec![];
        for i in (0..22).map(|i| i as f32) {
            let t = i / 21.0;
            cable.push(self.g(0.74 + 0.1 * sin(t * 5.0), 0.36 + t * 0.48));
        }
        self.b.draw_polyline(cable, c(0x0a1519), maxf(1.5, self.s * 0.014));
        self.table(-0.42, -0.16, 0.68, 0.5, 0.24, c(0x4c626c));
        self.block(-0.2, -0.12, 0.52, 0.24, 0.28, 0.33, c(0x38525a));
        self.block(-0.24, -0.14, 0.56, 0.26, 0.33, 0.92, c(0x52757d));
        self.quad(self.p(-0.18, 0.262, 0.87), self.p(0.42, 0.262, 0.87), self.p(0.42, 0.262, 0.4), self.p(-0.18, 0.262, 0.4), c(0x0c1c22));
        // An even glow, six green lines and a resting cursor. The lines are drawn, not written: they say
        // nothing, never change and stand for no work.
        let mut screen = vec![self.p(0.12, 0.264, 0.635)];
        let mut glow_colors = vec![c(0x2c7a63)];
        for corner in [[-0.13, 0.85], [0.37, 0.85], [0.4, 0.81], [0.4, 0.46], [0.37, 0.42], [-0.13, 0.42], [-0.16, 0.46], [-0.16, 0.81], [-0.13, 0.85]] {
            screen.push(self.p(corner[0], 0.264, corner[1]));
            glow_colors.push(c(0x0f3530));
        }
        self.b.draw_polygon(screen, glow_colors);
        for row in (0..6).map(|i| i as f32) {
            self.quad(self.p(-0.11, 0.265, 0.8 - row * 0.053), self.p(0.03 + (row * 17.0 % 92.0) * 0.0034, 0.265, 0.8 - row * 0.053), self.p(0.03 + (row * 17.0 % 92.0) * 0.0034, 0.265, 0.783 - row * 0.053), self.p(-0.11, 0.265, 0.783 - row * 0.053), c(0x78caa3));
        }
        self.quad(self.p(-0.11, 0.265, 0.48), self.p(-0.08, 0.265, 0.48), self.p(-0.08, 0.265, 0.445), self.p(-0.11, 0.265, 0.445), c(0x8bdbad));
        for z in [0.78, 0.7, 0.62, 0.54] {
            self.quad(self.p(0.561, 0.12, z), self.p(0.561, -0.06, z), self.p(0.561, -0.06, z - 0.025), self.p(0.561, 0.12, z - 0.025), c(0x20353c));
        }
        for i in (0..2).map(|i| i as f32) {
            self.b.draw_circle(self.p(0.48, 0.263, 0.5 + i * 0.09), maxf(1.0, self.s * 0.013), c(0x2a434a));
        }
        self.block(-0.14, 0.32, 0.4, 0.44, 0.28, 0.31, c(0x6a878d));
        for row in (0..3).map(|i| i as f32) {
            self.beam(self.p(-0.11, 0.345 + row * 0.035, 0.311), self.p(0.37, 0.345 + row * 0.035, 0.311), c(0x3d565d), 0.008);
        }
        self.chair(-0.2, 0.78, c(0x3b545c));
    }
    pub fn rack(&mut self, x: f32, y: f32, side: f32) {
        let body = if side == 0.0 { c(0x33475a) } else { c(0x2c3e4f) };
        self.block(x - 0.13, y - 0.12, x + 0.13, y + 0.12, 0.0, 0.86, body);
        for i in (0..7).map(|i| i as f32) {
            let z = 0.07 + i * 0.112;
            if side == 0.0 {
                self.quad(self.p(x - 0.11, y + 0.121, z + 0.085), self.p(x + 0.11, y + 0.121, z + 0.085), self.p(x + 0.11, y + 0.121, z), self.p(x - 0.11, y + 0.121, z), c(0x13222b));
                self.quad(self.p(x + 0.03, y + 0.122, z + 0.05), self.p(x + 0.09, y + 0.122, z + 0.05), self.p(x + 0.09, y + 0.122, z + 0.035), self.p(x + 0.03, y + 0.122, z + 0.035), c(0x3a5562));
                self.quad(self.p(x - 0.09 + i % 3.0 * 0.03, y + 0.122, z + 0.06), self.p(x - 0.065 + i % 3.0 * 0.03, y + 0.122, z + 0.06), self.p(x - 0.065 + i % 3.0 * 0.03, y + 0.122, z + 0.03), self.p(x - 0.09 + i % 3.0 * 0.03, y + 0.122, z + 0.03), c(0x9ee3b5));
            }
            else {
                self.quad(self.p(x + 0.131, y + 0.1, z + 0.085), self.p(x + 0.131, y - 0.1, z + 0.085), self.p(x + 0.131, y - 0.1, z), self.p(x + 0.131, y + 0.1, z), c(0x0f1b22));
                self.quad(self.p(x + 0.132, y - 0.02, z + 0.05), self.p(x + 0.132, y - 0.08, z + 0.05), self.p(x + 0.132, y - 0.08, z + 0.035), self.p(x + 0.132, y - 0.02, z + 0.035), c(0x2c424d));
                self.quad(self.p(x + 0.132, y + 0.085 - i % 3.0 * 0.03, z + 0.06), self.p(x + 0.132, y + 0.06 - i % 3.0 * 0.03, z + 0.06), self.p(x + 0.132, y + 0.06 - i % 3.0 * 0.03, z + 0.03), self.p(x + 0.132, y + 0.085 - i % 3.0 * 0.03, z + 0.03), c(0x8fd0a5));
            }
        }
    }
    pub fn crossroads(&mut self, view: R) {
        let k = self.s / 230.0;
        let horizon = self.at.y - 14.0 * k;
        self.shade(view.position, v(view.end.x, view.position.y), v(view.end.x, horizon), v(view.position.x, horizon), c(0x241a38), c(0x8a4f66));
        let sun = self.at + v(92.0, -114.0) * k;
        self.soft(sun, 0.42, 0.42, c(0xf1ab88), 0.3);
        let mut disc = vec![];
        for i in (0..48).map(|i| i as f32) {
            disc.push(sun + V::angled(TAU * i / 48.0) * 39.0 * k);
        }
        self.b.draw_colored_polygon(disc, c(0xf1ab88));
        for depth in (0..2).map(|i| i as f32) {
            let wide = (if depth == 0.0 { 34.0 } else { 26.0 }) * k;
            // Counted from the middle, so that the skyline is the same in every window.
            let each = ceili(view.size.x / wide / 2.0) + 1.0;
            for i in ((-each) as i32..(each) as i32).map(|i| i as f32) {
                let tall = (if depth == 0.0 { 20.0 + posmod(floori(i / 2.0) * 43.0 + 18.0, 37.0) } else { 8.0 + posmod(floori(i / 3.0) * 31.0 + 12.0, 27.0) }) * k;
                self.b.draw_rect(R::new(self.at.x + i * wide, horizon - tall, wide + 1.0, tall), if depth == 0.0 { c(0x6d4059) } else { c(0x513454) });
            }
        }
        self.shade(v(view.position.x, horizon), v(view.end.x, horizon), view.end, v(view.position.x, view.end.y), c(0x5d3c50), c(0x33213a));
        // Two worn tracks cross in front of the depot and fade out whichever way they go.
        let clear = c(0x7a5264).a(0.0);
        let worn = c(0x7a5264).a(0.75);
        for track in [[v(-0.85, 0.9), v(-0.1, 0.9), v(1.9, 0.9), v(0.0, 0.09)], [v(-0.02, 0.1), v(-0.02, 0.9), v(-0.02, 2.1), v(0.09, 0.0)]] {
            for (from, to, high, low) in [(track[0], track[1], clear, worn), (track[1], track[2], worn, clear)] {
                let side = track[3];
                self.b.draw_polygon(&[self.g(from.x - side.x, from.y - side.y), self.g(to.x - side.x, to.y - side.y), self.g(to.x + side.x, to.y + side.y), self.g(from.x + side.x, from.y + side.y)], &[high, low, low, high]);
            }
        }
        // Closed lockers in one long wall, which runs into the dusk.
        let mut depot = self.sub(self.at + v(-92.0, 18.0) * k, 150.0 * k);
        for i in (0..12).map(|i| i as f32) {
            let x = 0.8 + i * 0.17;
            let fade = pow(1.0 - i / 12.0, 1.6);
            depot.quad(depot.p(x, -0.42, 0.5), depot.p(x + 0.17, -0.42, 0.5), depot.p(x + 0.17, -0.14, 0.5), depot.p(x, -0.14, 0.5), c(0x80607a).a(fade));
            depot.quad(depot.p(x, -0.14, 0.5), depot.p(x + 0.17, -0.14, 0.5), depot.g(x + 0.17, -0.14), depot.g(x, -0.14), c(0x5b3f57).a(fade));
            for z in [0.03, 0.27] {
                depot.quad(depot.p(x + 0.015, -0.139, z + 0.2), depot.p(x + 0.155, -0.139, z + 0.2), depot.p(x + 0.155, -0.139, z), depot.p(x + 0.015, -0.139, z), c(0x6f4f68).a(fade));
            }
        }
        depot.soft(depot.g(0.0, 0.6), 1.1, 0.5, c(0xf5bd88), 0.2);
        depot.block(-0.8, -0.45, 0.8, 0.35, 0.0, 0.64, c(0xa8757f));
        for x in [-0.64, 0.3] {
            depot.quad(depot.p(x, 0.351, 0.5), depot.p(x + 0.34, 0.351, 0.5), depot.p(x + 0.34, 0.351, 0.2), depot.p(x, 0.351, 0.2), c(0xf5bd88));
            depot.beam(depot.p(x + 0.17, 0.352, 0.5), depot.p(x + 0.17, 0.352, 0.2), c(0x8b5f6e), 0.02);
            depot.beam(depot.p(x, 0.352, 0.2), depot.p(x + 0.34, 0.352, 0.2), c(0xb98a8c), 0.03);
        }
        depot.quad(depot.p(-0.16, 0.351, 0.48), depot.p(0.13, 0.351, 0.48), depot.g(0.13, 0.351), depot.g(-0.16, 0.351), c(0x332442));
        depot.quad(depot.p(0.801, 0.1, 0.46), depot.p(0.801, -0.2, 0.46), depot.p(0.801, -0.2, 0.2), depot.p(0.801, 0.1, 0.2), c(0x3b2946));
        depot.gable(-0.88, -0.54, 0.88, 0.4, 0.64, 0.36, c(0x8a6079));
        depot.quad(depot.p(-0.88, 0.4, 0.64), depot.p(0.88, 0.4, 0.64), depot.p(0.88, 0.4, 0.6), depot.p(-0.88, 0.4, 0.6), c(0x5b3f57));
        depot.block(-0.26, 0.35, 0.23, 0.52, 0.0, 0.05, c(0x7d5767));
        // The framed doorway stands by itself. What its specks are is not said anywhere.
        let mut door = self.sub(self.at + v(168.0, 22.0) * k, 84.0 * k);
        door.soft(door.g(0.0, 0.3), 1.0, 0.5, c(0x8e5172), 0.3);
        door.block(-0.85, -0.4, 0.85, 0.4, 0.0, 0.12, c(0x5e3f58));
        door.block(-0.62, -0.14, 0.62, 0.14, 0.12, 2.1, c(0x8e5172));
        door.quad(door.p(-0.46, 0.141, 1.94), door.p(0.46, 0.141, 1.94), door.p(0.46, 0.141, 0.12), door.p(-0.46, 0.141, 0.12), c(0x4b325b));
        for i in (0..18).map(|i| i as f32) {
            let x = -0.42 + (i * 37.0 % 80.0) / 100.0;
            let z = 0.2 + (i * 47.0 % 164.0) / 100.0;
            door.quad(door.p(x, 0.142, z + 0.045), door.p(x + 0.045, 0.142, z + 0.045), door.p(x + 0.045, 0.142, z), door.p(x, 0.142, z), c(0xbc84b7));
        }
        for stone in [[-0.5, 1.32, 0.05], [0.75, 1.12, 0.06], [-0.75, 1.22, 0.04], [1.2, 0.1, 0.04]] {
            self.block(stone[0] - stone[2], stone[1] - stone[2], stone[0] + stone[2], stone[1] + stone[2], 0.0, stone[2], c(0x6a4a5c));
        }
        self.soft(self.g(-0.9, 0.95), 0.05, 0.025, BLACK, 0.4);
        self.beam(self.g(-0.9, 0.95), self.p(-0.9, 0.95, 0.6), c(0x2c1d33), 0.013);
        self.block(-0.95, 0.91, -0.85, 0.99, 0.58, 0.63, c(0x4a3247));
    }
    pub fn abyssal(&mut self) {
        self.far = V::splat(1.0);
        for side in (0..2).map(|i| i as f32) {
            self.shade(self.w(side, -1.0, 1.0), self.w(side, 1.0, 1.0), self.w(side, 1.0, 0.2), self.w(side, -1.0, 0.2), c(0x071a2b), if side == 0.0 { c(0x1b4a64) } else { c(0x153d55) });
            for i in (0..9).map(|i| i as f32) {
                self.on_wall(side, -1.0 + i * 0.22, -0.78 + i * 0.22, 0.2, 0.27 + ((i * 5.0 + side * 3.0) % 7.0) / 60.0, if side == 0.0 { c(0x123248) } else { c(0x0f2a3d) });
            }
            for i in (0..34).map(|i| i as f32) {
                let x = -0.94 + (i * 71.0 % 186.0) / 100.0;
                let z = 0.34 + (i * i * 29.0 % 56.0) / 100.0;
                self.on_wall(side, x, x + 0.009, z, z + 0.018, c(0x3f8794).a(0.8));
            }
            let frame = if side == 0.0 { c(0x3d6d7b) } else { c(0x315c6a) };
            self.on_wall(side, -1.0, 1.0, 0.0, 0.22, frame.darkened(0.35));
            self.on_wall(side, -1.0, 1.0, 0.2, 0.27, frame);
            self.on_wall(side, -1.0, 1.0, 0.92, 1.02, frame);
            for i in (0..4).map(|i| i as f32) {
                self.on_wall(side, -1.0 + i * 0.64, -0.92 + i * 0.64, 0.2, 1.0, if side == 0.0 { c(0x518996) } else { c(0x3f7280) });
            }
        }
        self.coping(1.02, c(0x5f97a4));
        self.ground_floor(c(0x20465a), c(0x1b3b4c), c(0x132c3b), 8.0, 8.0);
        self.pool(0.1, 0.3, 0.8, 0.42, c(0x80d9e2), 0.26);
        // Card drawers under the glass, with blank holders, and closed boxes on a shelf.
        self.quad(self.g(-0.7, -0.7), self.g(1.0, -0.7), self.g(1.0, -0.62), self.g(-0.7, -0.62), rgb(0.0, 0.0, 0.0, 0.25));
        self.block(-0.72, -0.98, 0.98, -0.72, 0.0, 0.3, c(0x2f8b98));
        for i in (0..10).map(|i| i as f32) {
            for row in (0..2).map(|i| i as f32) {
                let x = -0.7 + i * 0.168;
                let z = 0.03 + row * 0.135;
                self.quad(self.p(x, -0.719, z + 0.115), self.p(x + 0.15, -0.719, z + 0.115), self.p(x + 0.15, -0.719, z), self.p(x, -0.719, z), c(0x1d5665));
                self.quad(self.p(x + 0.045, -0.718, z + 0.085), self.p(x + 0.105, -0.718, z + 0.085), self.p(x + 0.105, -0.718, z + 0.055), self.p(x + 0.045, -0.718, z + 0.055), c(0x4b98a3));
            }
        }
        self.block(-0.98, -0.6, -0.74, 0.94, 0.0, 0.3, c(0x2b7f8c));
        for i in (0..9).map(|i| i as f32) {
            for row in (0..2).map(|i| i as f32) {
                let y = 0.92 - i * 0.168;
                let z = 0.03 + row * 0.135;
                self.quad(self.p(-0.739, y, z + 0.115), self.p(-0.739, y - 0.15, z + 0.115), self.p(-0.739, y - 0.15, z), self.p(-0.739, y, z), c(0x143f4c));
                self.quad(self.p(-0.738, y - 0.045, z + 0.085), self.p(-0.738, y - 0.105, z + 0.085), self.p(-0.738, y - 0.105, z + 0.055), self.p(-0.738, y - 0.045, z + 0.055), c(0x36737e));
            }
        }
        self.block(-0.98, 0.4, -0.72, 0.96, 0.3, 0.84, c(0x235f70));
        for row in (0..2).map(|i| i as f32) {
            self.quad(self.p(-0.719, 0.93, 0.55 + row * 0.25), self.p(-0.719, 0.43, 0.55 + row * 0.25), self.p(-0.719, 0.43, 0.34 + row * 0.25), self.p(-0.719, 0.93, 0.34 + row * 0.25), c(0x0b2f3e));
            for i in (0..5).map(|i| i as f32) {
                self.quad(self.p(-0.718, 0.92 - i * 0.098, 0.52 + row * 0.25), self.p(-0.718, 0.84 - i * 0.098, 0.52 + row * 0.25), self.p(-0.718, 0.84 - i * 0.098, 0.34 + row * 0.25), self.p(-0.718, 0.92 - i * 0.098, 0.34 + row * 0.25), c(0x2b6472));
            }
        }
        self.table(-0.3, 0.0, 0.62, 0.5, 0.26, c(0x3f7886));
        self.soft(self.p(0.34, 0.2, 0.3), 0.3, 0.15, c(0xb8f1f5), 0.4);
        self.block(-0.2, 0.14, 0.08, 0.36, 0.3, 0.36, c(0x28596a));
        for x in [-0.13, -0.0] {
            self.quad(self.p(x, 0.361, 0.35), self.p(x + 0.03, 0.361, 0.35), self.p(x + 0.03, 0.361, 0.325), self.p(x, 0.361, 0.325), c(0x80b9c2));
        }
        self.block(0.22, 0.26, 0.44, 0.42, 0.3, 0.31, c(0xc3e2e2));
        self.lamp_on(0.48, 0.1, 0.3, c(0x80d9e2), c(0x4d8490));
        self.chair(0.18, 0.68, c(0x2c6373));
    }
    pub fn poolnet(&mut self) {
        self.far = V::splat(1.0);
        for side in (0..2).map(|i| i as f32) {
            let wall = if side == 0.0 { c(0xa9cbc1) } else { c(0x97bbb1) };
            self.on_wall(side, -1.0, 1.0, 0.0, 0.98, wall);
            self.on_wall(side, -1.0, 1.0, 0.84, 0.98, wall.lightened(0.12));
            self.on_wall(side, -1.0, 1.0, 0.0, 0.14, if side == 0.0 { c(0x86aca5) } else { c(0x779d96) });
            for i in (0..21).map(|i| i as f32) {
                self.beam(self.w(side, -1.0 + i * 0.1, 0.0), self.w(side, -1.0 + i * 0.1, 0.98), wall.darkened(0.1), 0.003);
            }
            for i in (0..10).map(|i| i as f32) {
                self.beam(self.w(side, -1.0, i * 0.1), self.w(side, 1.0, i * 0.1), wall.darkened(0.1), 0.003);
            }
        }
        self.coping(0.98, c(0xcfe3da));
        // A plain ventilation grille. Whether air comes out of it cannot be seen here.
        self.on_wall(0.0, -0.42, 0.1, 0.6, 0.76, c(0xc3dad1));
        self.on_wall(0.0, -0.4, 0.08, 0.62, 0.74, c(0x5d7f7b));
        for i in (0..4).map(|i| i as f32) {
            self.on_wall(0.0, -0.4, 0.08, 0.635 + i * 0.028, 0.645 + i * 0.028, c(0x8fb0a9));
        }
        self.ground_floor(c(0xd3dfd1), c(0xcbd8ca), c(0xaec4bc), 14.0, 14.0);
        for x in [-0.6, 0.5] {
            self.quad(self.g(x - 0.02, -0.82), self.g(x + 0.2, -0.82), self.g(x + 0.2, -0.6), self.g(x - 0.02, -0.6), c(0x7e9f97).a(0.45));
            self.column(x, -0.84);
        }
        for y in [-0.36, 0.5] {
            self.quad(self.g(-0.86, y - 0.02), self.g(-0.6, y - 0.02), self.g(-0.6, y + 0.18), self.g(-0.86, y + 0.18), c(0x7e9f97).a(0.45));
            self.column(-0.84, y);
        }
        // The pool: a rim, the two inner walls that can be seen, and still water below them.
        self.block(-0.5, -0.5, 0.86, 0.76, 0.0, 0.03, c(0x7fb5af));
        let a = self.p(-0.42, -0.42, 0.03);
        let b = self.p(0.78, -0.42, 0.03);
        let near = self.p(0.78, 0.68, 0.03);
        let d = self.p(-0.42, 0.68, 0.03);
        self.b.draw_polygon(&[a, b, near, d], &[c(0x1f606d), c(0x28737f), c(0x3f9aa3), c(0x2f838f)]);
        let opening = vec![a, b, near, d];
        self.within(&[a, b, self.p(0.78, -0.42, -0.1), self.p(-0.42, -0.42, -0.1)], &opening, c(0x8fc7bf));
        self.within(&[d, a, self.p(-0.42, -0.42, -0.1), self.p(-0.42, 0.68, -0.1)], &opening, c(0x78b1aa));
        for i in (0..9).map(|i| i as f32) {
            self.beam(self.p(-0.42 + i * 0.12, -0.42, 0.03), self.p(-0.42 + i * 0.12, -0.42, -0.1), c(0x6fa59f), 0.003);
        }
        for i in (0..8).map(|i| i as f32) {
            self.beam(self.p(-0.42, -0.42 + i * 0.12, 0.03), self.p(-0.42, -0.42 + i * 0.12, -0.1), c(0x5f958f), 0.003);
        }
        // Reflections, as they lie in one moment.
        for x in [-0.2, 0.16] {
            self.shade(self.p(x, -0.42, -0.1), self.p(x + 0.14, -0.42, -0.1), self.p(x + 0.14, -0.42, -0.42), self.p(x, -0.42, -0.42), c(0x6cc0b1).a(0.4), c(0x6cc0b1).a(0.0));
        }
        for i in (0..15).map(|i| i as f32) {
            let x = -0.24 + (i * 37.0 % 84.0) / 100.0;
            let y = -0.1 + (i * 53.0 % 68.0) / 100.0;
            self.beam(self.g(x, y), self.g(x + 0.07 + (i % 3.0) * 0.03, y), c(0x7fd0c0).a(0.75), 0.007);
        }
        self.b.draw_polyline(&[a, b, near, d, a], c(0x9aeccf), 1.0);
        // Two shallow steps at the near corner.
        self.quad(self.p(0.5, 0.68, 0.03), self.p(0.78, 0.68, 0.03), self.p(0.78, 0.4, 0.03), self.p(0.5, 0.4, 0.03), c(0x5fb0b0).a(0.75));
        self.quad(self.p(0.62, 0.68, 0.03), self.p(0.78, 0.68, 0.03), self.p(0.78, 0.52, 0.03), self.p(0.62, 0.52, 0.03), c(0x86c8c2));
        self.quad(self.g(-0.92, 0.8), self.g(-0.3, 0.8), self.g(-0.3, 0.98), self.g(-0.92, 0.98), c(0x7e9f97).a(0.35));
        for x in [-0.86, -0.4] {
            self.block(x, 0.82, x + 0.06, 0.94, 0.0, 0.12, c(0x8aa9a2));
        }
        self.block(-0.92, 0.8, -0.3, 0.96, 0.12, 0.15, c(0xb9ccc2));
        self.block(-0.72, 0.84, -0.5, 0.94, 0.15, 0.165, c(0xf1f4e8));
    }
    pub fn column(&mut self, x: f32, y: f32) {
        self.block(x - 0.09, y - 0.09, x + 0.09, y + 0.09, 0.0, 0.06, c(0xb9d0c6));
        self.quad(self.p(x - 0.07, y + 0.07, 0.98), self.p(x + 0.07, y + 0.07, 0.98), self.p(x + 0.07, y + 0.07, 0.06), self.p(x - 0.07, y + 0.07, 0.06), c(0xd9e6de));
        self.quad(self.p(x + 0.07, y + 0.07, 0.98), self.p(x + 0.07, y - 0.07, 0.98), self.p(x + 0.07, y - 0.07, 0.06), self.p(x + 0.07, y + 0.07, 0.06), c(0x93b5ad));
        self.quad(self.p(x - 0.07, y - 0.07, 0.98), self.p(x + 0.07, y - 0.07, 0.98), self.p(x + 0.07, y + 0.07, 0.98), self.p(x - 0.07, y + 0.07, 0.98), c(0xedf5ef));
    }

    // floor_art.gd: what a community room uses of it
    pub fn night(&mut self, size: V, plain: bool) {
        let high = c(0x0b0d22);
        let low = c(0x1d1c3d);
        self.b.draw_polygon(&[V::ZERO, v(size.x, 0.0), size, v(0.0, size.y)], &[high, high, low, low]);
        if !plain {
            for i in (0..90).map(|i| i as f32) {
                let star = (v(posmod(i * 131.0 + 45.0, 891.0) / 891.0, posmod(i * i * 47.0 + 13.0, 607.0) / 607.0) * size).round();
                self.b.draw_rect(R::at(star, V::splat(1.0) * (if i % 11.0 == 0.0 { 2.0 } else { 1.0 })), c(0xdfe4ff).a(if i % 11.0 == 0.0 { 0.7 } else { 0.35 }));
            }
        }
    }
    pub fn marker(&mut self, q: At) {
        let a = (q.0 as f32) * 2.0;
        let b = (q.1 as f32) * 2.0;
        self.quad(self.g(a - 1.0, b - 1.0), self.g(a + 1.0, b - 1.0), self.g(a + 1.0, b + 1.0), self.g(a - 1.0, b + 1.0), c(0xffe7a8).a(0.24));
        self.b.draw_polyline(&[self.g(a - 1.0, b - 1.0), self.g(a + 1.0, b - 1.0), self.g(a + 1.0, b + 1.0), self.g(a - 1.0, b + 1.0), self.g(a - 1.0, b - 1.0)], c(0xffe7a8), 2.0);
    }
    pub fn walker(&mut self, q: At) {
        let foot = self.g((q.0 as f32) * 2.0, (q.1 as f32) * 2.0);
        let u = self.s / 25.0;
        let stride = if ((q.0 as f32) + (q.1 as f32)) % 2.0 == 0.0 { 1.0 } else { -1.0 };
        self.oval(foot + v(0.0, 1.0) * u, 9.0 * u, rgb(0.0, 0.0, 0.0, 0.35));
        for leg in [-1.0, 1.0] {
            self.b.draw_rect(R::at(foot + v(leg * 2.4 - 1.5, -7.0 + leg * stride) * u, v(3.0, 7.0) * u), c(0x3a3f6b));
        }
        self.b.draw_rect(R::at(foot + v(-5.0, -17.0) * u, v(10.0, 11.0) * u), c(0xffd98f));
        self.b.draw_rect(R::at(foot + v(1.0, -17.0) * u, v(4.0, 11.0) * u), c(0xe0a95f));
        self.b.draw_rect(R::at(foot + v(-6.5, -16.0) * u, v(2.0, 8.0) * u), c(0xf0bd73));
        self.b.draw_rect(R::at(foot + v(-4.0, -25.0) * u, v(8.0, 8.0) * u), c(0xf6c3a0));
        self.b.draw_rect(R::at(foot + v(-4.5, -27.0) * u, v(9.0, 4.0) * u), c(0x5a3b52));
        self.b.draw_rect(R::at(foot + v(-4.5, -25.0) * u, v(2.0, 4.0) * u), c(0x5a3b52));
        for eye in [-1.4, 2.0] {
            self.b.draw_rect(R::at(foot + v(eye, -21.5) * u, v(1.4, 2.0) * u), c(0x2a2140));
        }
    }
    pub fn prop(&mut self, x: f32, y: f32, kind: &str) {
        let a = x * 2.0;
        let b = y * 2.0;
        match kind {
            "fern" => {
                self.block(a - 0.5, b - 0.5, a + 0.5, b + 0.5, 0.0, 0.42, c(0xb98d6a));
                let leaf = if (x + y) % 2.0 == 0.0 { c(0x6fc48a) } else { c(0x5aa88a) };
                for blade in (0..9).map(|i| i as f32) {
                    let turn = TAU * blade / 9.0 + x;
                    let tip = self.p(a, b, 0.95 + 0.3 * (blade % 3.0)) + v(cos(turn) * self.s * 0.52, sin(turn) * self.s * 0.14);
                    self.beam(self.p(a, b, 0.42), tip, leaf.darkened(0.12 * (blade % 3.0)), 0.09);
                    self.b.draw_circle(tip, self.s * 0.1, leaf.lightened(0.08 * (blade % 3.0)));
                }
            }
            "bench" => {
                for side in [-0.6, 0.6] {
                    self.block(a + side - 0.1, b - 0.3, a + side + 0.1, b + 0.3, 0.0, 0.3, WALL.darkened(0.1));
                }
                for slat in (0..3).map(|i| i as f32) {
                    self.block(a - 0.85, b - 0.34 + slat * 0.24, a + 0.85, b - 0.16 + slat * 0.24, 0.3, 0.38, c(0xc99a6a));
                }
            }
            "parcels" => {
                for parcel in [[-0.7, -0.6, 0.0, 0.62, 0xc99a6a as f32], [0.05, -0.55, 0.0, 0.5, 0xb5865a as f32], [-0.6, 0.1, 0.0, 0.42, 0xd6ab7c as f32], [0.1, 0.1, 0.0, 0.36, 0xc08f62 as f32], [-0.45, -0.4, 0.62, 1.0, 0xdfb98c as f32]] {
                    let left = a + parcel[0];
                    let back = b + parcel[1];
                    self.block(left, back, left + 0.56, back + 0.52, parcel[2], parcel[3], cf(parcel[4]));
                    self.quad(self.p(left + 0.23, back, parcel[3]), self.p(left + 0.33, back, parcel[3]), self.p(left + 0.33, back + 0.52, parcel[3]), self.p(left + 0.23, back + 0.52, parcel[3]), c(0xf3e3c4));
                }
            }
            _ => {}
        }
    }

    // community_art.gd
    fn letter(&self, q: At) -> char { layout::letter(&self.room.rows, q) }
    fn is_shut(&self, mark: char) -> bool { self.room.shut.contains(&mark) }
    /// Tall walls stand at the back of the room, where they hide no place to stand.
    fn height(&self, q: At) -> f32 { if self.room.tall.contains(&q) { TALL } else { LOW } }
    /// Whether a gap in a back wall, which may hold several doors, begins at a tall wall.
    fn opening(&self, mut q: At, along: At) -> bool { while layout::DOORS.contains(self.letter(q)) { q = go(q, along); } self.room.tall.contains(&q) }
    fn square(&mut self, q: At, inset: f32, color: C) {
        let (a, b, r) = (q.0 as f32 * 2.0, q.1 as f32 * 2.0, 1.0 - inset);
        self.quad(self.g(a - r, b - r), self.g(a + r, b - r), self.g(a + r, b + r), self.g(a - r, b + r), color);
    }
    /// A line along the sides of a tile where the same kind of tile does not go on.
    fn rim(&mut self, q: At, kind: char, color: C) {
        let (a, b) = (q.0 as f32 * 2.0, q.1 as f32 * 2.0);
        for (way, x, y, x1, y1) in [(LEFT, -1.0, -1.0, -1.0, 1.0), (UP, -1.0, -1.0, 1.0, -1.0), (RIGHT, 1.0, -1.0, 1.0, 1.0), (DOWN, -1.0, 1.0, 1.0, 1.0)] { if self.letter(go(q, way)) != kind { self.beam(self.g(a + x, b + y), self.g(a + x1, b + y1), color, 0.1); } }
    }
    /// Light on a tile from the lamps on and around it. However many there are, the floor is not washed out, and the exit, which has to be found, keeps its own colours.
    fn lamplight(&mut self, q: At) {
        if "#E".contains(self.letter(q)) || layout::DOORS.contains(self.letter(q)) { return; }
        let light: f32 = (-1..2).flat_map(|y| (-1..2).map(move |x| (x, y))).filter(|by| self.letter(go(q, *by)) == 'L').map(|(x, y)| if x == 0 || y == 0 { 0.3 } else { 0.16 }).sum();
        if light > 0.0 { self.square(q, 0.0, c(0xffd58a).a(light.min(0.36))); }
    }
    /// The floor under everything, with its rugs, still water, start and exit.
    pub fn cell(&mut self, q: At) {
        let kind = self.letter(q);
        if kind == '#' {
            return;
        }
        let color = if ((q.0 as f32) + (q.1 as f32)) % 2.0 == 0.0 { self.room.ground_color.lightened(0.09) } else { self.room.ground_color };
        let a = (q.0 as f32) * 2.0;
        let b = (q.1 as f32) * 2.0;
        self.square(q, 0.0, color);
        self.b.draw_polyline(&[self.g(a - 1.0, b + 1.0), self.g(a - 1.0, b - 1.0), self.g(a + 1.0, b - 1.0)], color.lightened(0.14), 1.0);
        self.b.draw_polyline(&[self.g(a - 1.0, b + 1.0), self.g(a + 1.0, b + 1.0), self.g(a + 1.0, b - 1.0)], color.darkened(0.3), 1.0);
        match kind {
            'R' => {
                // One rug, however many tiles it has: its border runs only round the outside.
                self.square(q, 0.0, self.room.tint.darkened(0.3));
                self.square(q, 0.55, self.room.tint.darkened(0.05));
                self.square(q, 0.75, self.room.tint.darkened(0.3));
                self.rim(q, 'R', self.room.tint.lightened(0.35));
            }
            'W' => {
                self.square(q, 0.0, c(0x3b93a8));
                for ripple in [[-0.4, -0.1, 0.4], [0.1, 0.35, 0.35]] {
                    self.beam(self.g(a + ripple[0], b + ripple[1]), self.g(a + ripple[0] + ripple[2], b + ripple[1] - ripple[2]), rgb(1.0, 1.0, 1.0, 0.45), 0.05);
                }
                self.rim(q, 'W', self.room.wall_color.lightened(0.4));
            }
            'S' => {
                self.square(q, 0.35, self.room.ground_color.lightened(0.28));
            }
            'E' => {
                self.square(q, 0.08, c(0xffe3a6));
                self.square(q, 0.28, c(0xc98f4a));
                for i in (0..2).map(|i| i as f32) {
                    self.b.draw_polyline(&[self.g(a - 0.35 + i * 0.4, b - 0.4), self.g(a + i * 0.4, b), self.g(a - 0.35 + i * 0.4, b + 0.4)], c(0xfff6dc), maxf(1.5, self.s * 0.07));
                }
            }
            '1' | '2' | '3' | '4' => {
                let closed = self.is_shut(kind);
                self.square(q, 0.08, if closed { c(0x8b90ad) } else { c(0xc9f1ff) });
                self.square(q, 0.28, if closed { c(0x4b4f6c) } else { c(0x2f7f9e) });
                // Two short bars where it is shut, else a step to go up.
                for i in (0..2).map(|i| i as f32) {
                    if closed {
                        self.beam(self.g(a - 0.4, b - 0.3 + i * 0.6), self.g(a + 0.4, b - 0.3 + i * 0.6), c(0xa9aecb), 0.1);
                    }
                    else {
                        self.b.draw_polyline(&[self.g(a - 0.45 + i * 0.3, b + 0.45), self.g(a - 0.45 + i * 0.3, b - 0.45 + i * 0.3), self.g(a + 0.45, b - 0.45 + i * 0.3)], c(0xeafaff), maxf(1.5, self.s * 0.07));
                    }
                }
            }
            _ => {}
        }
    }
    pub fn piece(&mut self, q: At) {
        let a = (q.0 as f32) * 2.0;
        let b = (q.1 as f32) * 2.0;
        match self.letter(q) {
            '#' => {
                let high = self.height(q);
                self.block(a - 1.0, b - 1.0, a + 1.0, b + 1.0, 0.0, high, self.room.wall_color);
                if high == TALL {
                    // A lit strip along the top of a tall wall, where it faces the room.
                    if self.letter(go(q, DOWN)) != '#' {
                        self.beam(self.p(a - 1.0, b + 1.0, high - 0.3), self.p(a + 1.0, b + 1.0, high - 0.3), self.room.tint.lightened(0.35), 0.06);
                    }
                    if self.letter(go(q, RIGHT)) != '#' {
                        self.beam(self.p(a + 1.0, b + 1.0, high - 0.3), self.p(a + 1.0, b - 1.0, high - 0.3), self.room.tint.lightened(0.1), 0.06);
                    }
                }
            }
            'T' => {
                for leg in [[-0.6, -0.6], [0.45, -0.6], [-0.6, 0.45], [0.45, 0.45]] {
                    self.block(a + leg[0], b + leg[1], a + leg[0] + 0.15, b + leg[1] + 0.15, 0.0, 0.55, WOOD.darkened(0.45));
                }
                self.block(a - 0.75, b - 0.75, a + 0.75, b + 0.75, 0.55, 0.68, WOOD);
                self.block(a - 0.3, b - 0.2, a + 0.15, b + 0.15, 0.68, 0.76, c(0xfff0d8));
                self.b.draw_circle(self.p(a + 0.4, b - 0.35, 0.78), maxf(1.5, self.s * 0.08), self.room.tint.lightened(0.3));
            }
            'B' => {
                self.prop(q.0 as f32, q.1 as f32, "bench");
            }
            'L' => {
                self.block(a - 0.3, b - 0.3, a + 0.3, b + 0.3, 0.0, 0.12, c(0x4a4f7c));
                self.beam(self.p(a, b, 0.12), self.p(a, b, 1.35), c(0x8f9ad0), 0.08);
                self.b.draw_circle(self.p(a, b, 1.6), self.s * 0.5, c(0xffd58a).a(0.28));
                self.b.draw_colored_polygon(&[self.p(a, b, 1.95) + v(-self.s * 0.1, 0.0), self.p(a, b, 1.95) + v(self.s * 0.1, 0.0), self.p(a, b, 1.35) + v(self.s * 0.26, 0.0), self.p(a, b, 1.35) + v(-self.s * 0.26, 0.0)], c(0xffe3a6));
            }
            'P' => {
                self.prop(q.0 as f32, q.1 as f32, "fern");
            }
            'K' => {
                self.block(a - 0.85, b - 0.5, a + 0.85, b + 0.4, 0.0, 1.4, WOOD.darkened(0.3));
                for row in (0..3).map(|i| i as f32) {
                    let z = 0.1 + row * 0.43;
                    self.quad(self.p(a - 0.75, b + 0.41, z + 0.36), self.p(a + 0.75, b + 0.41, z + 0.36), self.p(a + 0.75, b + 0.41, z), self.p(a - 0.75, b + 0.41, z), WOOD.darkened(0.72));
                    for i in (0..6).map(|i| i as f32) {
                        let left = a - 0.7 + i * 0.24;
                        let tall = 0.24 + 0.04 * ((i * 2.0 + row) % 3.0);
                        self.quad(self.p(left, b + 0.42, z + tall), self.p(left + 0.18, b + 0.42, z + tall), self.p(left + 0.18, b + 0.42, z), self.p(left, b + 0.42, z), [AMBER, ROSE, CYAN, LILAC, c(0xe8dcc0)][((i + row * 2.0) % 5.0) as usize].darkened(0.15));
                    }
                }
            }
            'C' => {
                self.prop(q.0 as f32, q.1 as f32, "parcels");
            }
            '1' | '2' | '3' | '4' => {
                self.doorway(q, self.is_shut(self.letter(q)));
            }
            'a' | 'b' | 'c' | 'd' | 'e' | 'f' => {
                for x in [-0.55, 0.45] {
                    self.block(a + x, b - 0.05, a + x + 0.1, b + 0.05, 0.0, 0.55, c(0x4a4f7c));
                }
                self.block(a - 0.7, b - 0.08, a + 0.7, b + 0.08, 0.5, 1.25, WOOD.darkened(0.35));
                self.quad(self.p(a - 0.58, b + 0.09, 1.16), self.p(a + 0.58, b + 0.09, 1.16), self.p(a + 0.58, b + 0.09, 0.6), self.p(a - 0.58, b + 0.09, 0.6), c(0xf3ead2));
                for i in (0..3).map(|i| i as f32) {
                    self.beam(self.p(a - 0.42, b + 0.1, 1.04 - i * 0.15), self.p(a + [0.42, 0.3, 0.1][i as usize], b + 0.1, 1.04 - i * 0.15), c(0x5d5873), 0.05);
                }
            }
            _ => {}
        }
    }
    /// The thickness of the floor along its near edges, where the map ends.
    pub fn skirt(&mut self, q: At) {
        let a = (q.0 as f32) * 2.0;
        let b = (q.1 as f32) * 2.0;
        let color = if self.letter(q) == '#' { self.room.wall_color } else { self.room.ground_color };
        if (q.1 as f32) == self.room.rows.len() as f32 - 1.0 {
            self.quad(self.g(a - 1.0, b + 1.0), self.g(a + 1.0, b + 1.0), self.p(a + 1.0, b + 1.0, -0.5), self.p(a - 1.0, b + 1.0, -0.5), color.darkened(0.45));
        }
        if (q.0 as f32) == self.room.rows[q.1 as usize].len() as f32 - 1.0 {
            self.quad(self.g(a + 1.0, b + 1.0), self.g(a + 1.0, b - 1.0), self.p(a + 1.0, b - 1.0, -0.5), self.p(a + 1.0, b + 1.0, -0.5), color.darkened(0.62));
        }
    }
    /// A door stands in the tall wall behind its tile, or in the opening when its tile is a gap in that
    /// wall. Where there is no tall wall, the mat on the floor is the way.
    pub fn doorway(&mut self, q: At, closed: bool) {
        let a = (q.0 as f32) * 2.0;
        let b = (q.1 as f32) * 2.0;
        let frame = if closed { c(0x8b90ad) } else { c(0xc9f1ff) };
        let leaf = if closed { c(0x3c4060) } else { c(0x2f7f9e) };
        let back = if q.1 == 0 { self.opening(q, LEFT) } else { self.room.tall.contains(&go(q, UP)) };
        let side = if q.0 == 0 { self.opening(q, UP) } else { self.room.tall.contains(&go(q, LEFT)) };
        if q.0 > 0 && back {
            self.quad(self.p(a - 0.7, b - 1.0, 1.5), self.p(a + 0.7, b - 1.0, 1.5), self.g(a + 0.7, b - 1.0), self.g(a - 0.7, b - 1.0), frame);
            self.quad(self.p(a - 0.55, b - 1.0, 1.36), self.p(a + 0.55, b - 1.0, 1.36), self.g(a + 0.55, b - 1.0), self.g(a - 0.55, b - 1.0), leaf);
            self.b.draw_circle(self.p(a + 0.35, b - 1.0, 0.65), maxf(1.5, self.s * 0.06), AMBER);
        }
        else if side {
            self.quad(self.p(a - 1.0, b + 0.7, 1.5), self.p(a - 1.0, b - 0.7, 1.5), self.g(a - 1.0, b - 0.7), self.g(a - 1.0, b + 0.7), frame.darkened(0.12));
            self.quad(self.p(a - 1.0, b + 0.55, 1.36), self.p(a - 1.0, b - 0.55, 1.36), self.g(a - 1.0, b - 0.55), self.g(a - 1.0, b + 0.55), leaf.darkened(0.12));
            self.b.draw_circle(self.p(a - 1.0, b + 0.35, 0.65), maxf(1.5, self.s * 0.06), AMBER);
        }
    }
}
