//! The 2D station (src/ui/map.mjs): floors, walls, fixtures, the seeded wings, the Crew Neighborhood,
//! buildings and crew, painted back to front. Text is handed back as labels, for the window to set.
use crate::canvas::{mix, Canvas, Point};
use crate::geo::{self, accessible, iso, tile_of, wings_in_view, Camera, Kind, OpenWorld, Tile, FIXTURES, HOUSING_SLOTS, ROOMS, SIZE};
use crate::hood;
use crate::sprites::{avatar, crew_sprite, sprite, Avatar};
use std::collections::HashMap;

pub const DUSK: u32 = 0x0c1226;
pub const GOLD: u32 = 0xffc999;
const N: i32 = geo::ATRIUM;
const WALL: u32 = 0x3a4770;
const CAP: u32 = 0x8a96c4;
const RIM: f64 = 8.0;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Crew { pub id: String, pub label: String, pub role: String, pub status: String, pub color: Option<String>, pub avatar: Option<Avatar>, /** A labelled simulation: what an idle member is shown doing. */ pub duty: Option<String>, pub job: Option<String> }
#[derive(Clone, Debug, PartialEq)]
pub struct Building { pub kind: String, pub label: String, pub status: Option<String>, pub alert: bool, pub ownership: Option<String> }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stock { pub rations: f64, pub power: f64, pub parts: f64 }
/// Everything both views draw. It holds recorded facts only; nobody is made up here.
pub struct Scene {
    pub world: OpenWorld, pub rooms: [String; 4], pub crew: Vec<Crew>, pub nooks: HashMap<Tile, String>, pub buildings: HashMap<Tile, Building>, pub stock: Option<Stock>,
    pub selected: Tile, pub room: String, /** Rooms with something waiting in them. */ pub markers: Vec<String>,
}
impl Scene {
    pub fn new(seed: &str, world_id: &str) -> Self {
        Self { world: OpenWorld::new(seed, world_id), rooms: std::array::from_fn(|_| "empty".into()), crew: Vec::new(), nooks: HashMap::new(), buildings: HashMap::new(), stock: None, selected: (5, 8), room: "atrium".into(), markers: Vec::new() }
    }
    pub fn build(&mut self, wing: Tile, b: Building) { self.world.built.insert(wing); self.buildings.insert(wing, b); }
}
#[derive(Clone, Debug, PartialEq)]
pub struct Label { pub at: Point, pub text: String, pub ink: u32, pub size: f64, /** A room sign: its box's width and border. */ pub plate: Option<(f64, u32)>, pub room: Option<&'static str> }


pub fn floor_color(x: i32, y: i32) -> u32 {
    let l = |a, b| if (x + y) % 2 == 0 { a } else { b };
    if (x, y) == (11, 8) { 0xc98a3a } else if (x == 5 || x == 6) && y < 3 { l(0x7c7257, 0x635b47) } else if x < 2 && (5..=7).contains(&y) { l(0x4f8a73, 0x3f705e) }
    else if x >= 10 && (2..=6).contains(&y) { l(0x3f7fa6, 0x336a8c) } else if y >= 10 && x >= 6 { l(0x80668c, 0x6a5476) } else if y < 5 && x < 5 { l(0x9a5f86, 0x7d4c6e) }
    else if y < 5 && x > 6 { l(0x6a5aa8, 0x55488a) } else if y > 6 && x > 7 { l(0x3f8f8f, 0x337676) } else { l(0x5f7193, 0x4b5b7b) }
}
fn tile_points(x: f64, y: f64) -> [Point; 4] { [iso(x, y, 0.0), iso(x + 1.0, y, 0.0), iso(x + 1.0, y + 1.0, 0.0), iso(x, y + 1.0, 0.0)] }
fn shimmer(c: &mut Canvas, x: f64, y: f64, blue: bool) {
    let ink = if blue { 0xc6f5ff } else { 0x84aee7 };
    c.square(x, y, 2.0, 2.0, ink); c.square(x + 4.0, y - 2.0, 4.0, 2.0, ink); c.square(x + 8.0, y - 4.0, 2.0, 2.0, ink);
}
fn put(c: &mut Canvas, name: &str, x: f64, y: f64) { if let Some(s) = sprite(name) { c.sprite(&s, x, y, false); } }
fn furnishing(name: &str) -> Option<&'static str> { Some(match name { "sofa" => "sofa", "plant" => "fern", "terminal" => "cabinet", "lamp" => "lamp", _ => return None }) }
fn furnish(c: &mut Canvas, item: &str, a: f64, b: f64) -> bool { let Some(s) = furnishing(item) else { return false }; put(c, s, a - if s == "sofa" { 19.0 } else { 15.0 }, b - 26.0); true }

/// A block of `w` by `d` tiles, `h` units tall.
fn slab(c: &mut Canvas, x: f64, y: f64, w: f64, d: f64, h: f64, color: u32) {
    let (a, b, e, f) = ((x + 0.06, y + 0.06), (x + w - 0.06, y + 0.06), (x + w - 0.06, y + d - 0.06), (x + 0.06, y + d - 0.06));
    let up = |p: (f64, f64)| iso(p.0, p.1, h);
    let dn = |p: (f64, f64)| iso(p.0, p.1, 0.0);
    c.poly(mix(color, DUSK, 0.5), &[up(f), up(e), dn(e), dn(f)]);
    c.poly(mix(color, DUSK, 0.68), &[up(b), up(e), dn(e), dn(b)]);
    c.poly(color, &[up(a), up(b), up(e), up(f)]);
}
fn block(c: &mut Canvas, xi: i32, yi: i32, h: f64, color: u32, kind: Kind) {
    let (x, y) = (f64::from(xi), f64::from(yi));
    let (a, b, e, f) = ((x + 0.06, y + 0.06), (x + 0.94, y + 0.06), (x + 0.94, y + 0.94), (x + 0.06, y + 0.94));
    let p = |q: (f64, f64), z: f64| iso(q.0, q.1, z);
    c.poly(mix(color, DUSK, 0.52), &[p(f, h), p(e, h), p(e, 0.0), p(f, 0.0)]);
    c.poly(mix(color, DUSK, 0.7), &[p(b, h), p(e, h), p(e, 0.0), p(b, 0.0)]);
    // The original leaves the front corner of the top on the ground (`iso(...d)`); it is kept.
    c.poly(color, &[p(a, h), p(b, h), p(e, h), p(f, 0.0)]);
    c.line(p(f, h), p(e, h), mix(color, 0xffe6d2, 0.45));
    c.line(p(f, h), p(f, 0.0), mix(color, 0xffe6d2, 0.25));
    let (cx, cy) = iso(x + 0.54, y + 0.54, h);
    match kind {
        Kind::Wall => {
            c.poly(0x40496c, &[p(f, h - 4.0), p(e, h - 4.0), p(e, 7.0), p(f, 7.0)]);
            c.line(p(f, h - 7.0), p(e, h - 7.0), 0x71cdff); c.line(p(f, 12.0), p(e, 12.0), 0xe2a989);
            c.poly(0x5a6c95, &[iso(x + 0.2, y + 0.95, h - 11.0), iso(x + 0.8, y + 0.95, h - 11.0), iso(x + 0.8, y + 0.95, 15.0), iso(x + 0.2, y + 0.95, 15.0)]);
            for t in [0.18, 0.52, 0.82] { c.line(iso(x + t, y + 0.96, h - 10.0), iso(x + t, y + 0.96, 12.0), 0x92a0d6); }
        }
        Kind::Lift => {
            c.square_a(cx - 15.0, cy - 5.0, 30.0, 64.0, 0x527eb0, 0.88);
            c.outline(0xd3eaff, &[(cx - 15.0, cy - 5.0), (cx + 13.0, cy - 5.0), (cx + 13.0, cy + 57.0), (cx - 15.0, cy + 57.0)]);
            for dz in [8.0, 22.0, 36.0, 50.0] { c.square(cx - 12.0, cy + dz, 24.0, 2.0, 0xb5d8ff); }
            c.square(cx - 3.0, cy + 14.0, 5.0, 39.0, 0xe2c393);
        }
        Kind::Blossom => put(c, "blossom", cx - 20.0, cy - 33.0),
        Kind::Escalator => {
            for t in [0.24, 0.41, 0.58, 0.75] { c.line(iso(x + 0.16, y + t, h + 1.0), iso(x + 0.88, y + t, h + 1.0), 0x95bed4); }
            c.line(iso(x + 0.1, y + 0.1, h + 3.0), iso(x + 0.1, y + 0.9, h + 3.0), 0x91b7ee);
        }
        Kind::Archive => put(c, "filecase", cx - 14.0, cy - 21.0),
        Kind::Gate => {
            c.square(cx - 17.0, cy - 5.0, 34.0, 42.0, 0x38436e);
            c.outline(0xa8d6ea, &[(cx - 17.0, cy - 5.0), (cx + 15.0, cy - 5.0), (cx + 15.0, cy + 35.0), (cx - 17.0, cy + 35.0)]);
            for q in [cx - 10.0, cx, cx + 10.0] { c.square(q - 1.0, cy + 8.0, 2.0, 21.0, 0x85bad1); }
            c.square(cx - 11.0, cy - 2.0, 22.0, 2.0, 0x7378e2);
        }
        Kind::Monitor => put(c, "cabinet", cx - 16.0, cy - 23.0),
        Kind::Plant => put(c, "fern", cx - 14.0, cy - 24.0),
        Kind::Shelf => c.square(cx - 10.0, cy - 2.0, 20.0, 3.0, 0xd0a475),
        Kind::Pool | Kind::Crate => {}
    }
}
fn ground(c: &mut Canvas) {
    for y in 0..c.h { for x in 0..c.w {
        let (u, v) = ((c.origin.0 as i64 + 2 * x as i64).rem_euclid(112), (c.origin.1 as i64 + 2 * y as i64).rem_euclid(56));
        let ink = [(8, 6, 4, 0x3b5c45), (40, 20, 6, 0x35533f), (70, 10, 4, 0x456b4f), (92, 38, 4, 0x3b5c45), (22, 40, 6, 0x263d2f), (58, 46, 4, 0x4a6f50), (100, 4, 2, 0x6b8a5a), (30, 28, 2, 0x7a6a4a), (84, 24, 2, 0x8a7a52)]
            .iter().find(|(px, py, w, _)| v == *py && u >= *px && u < px + w).map_or(0x2c4636u32, |t| t.3);
        let i = (y * c.w + x) * 4;
        c.data[i..i + 3].copy_from_slice(&ink.to_be_bytes()[1..]);
    } }
}
fn atrium_floor(c: &mut Canvas) {
    c.poly(0x232240, &[iso(12.0, 0.0, 0.0), iso(12.0, 12.0, 0.0), iso(12.0, 12.0, -14.0), iso(12.0, 0.0, -14.0)]);
    for y in 0..N { for x in 0..N {
        c.poly(floor_color(x, y), &tile_points(f64::from(x), f64::from(y)));
        let (a, b) = iso(f64::from(x) + 0.5, f64::from(y) + 0.5, 0.0);
        let shade = if y < 5 { 0x6d829a } else if y > 6 && x > 7 { 0x83a1be } else { 0xa4a1bd };
        c.square(a - 12.0, b - 2.0, 2.0, 2.0, shade); c.square(a + 10.0, b, 2.0, 2.0, shade);
        if (x * 9 + y * 7) % 3 == 0 { shimmer(c, a - 6.0, b + 3.0, y > 4); }
        let seam = (x * 5 + y * 3) % 7;
        if seam == 1 || seam == 4 {
            let tone = if (x + y) % 3 == 0 { 0xffcaac } else if x % 3 == 0 { 0xb7e4e3 } else { 0x789aeb };
            let o = if seam == 1 { 0.58 } else { 0.33 };
            c.square_a(a - 12.0, b - 2.0, 14.0, 2.0, tone, o); c.square_a(a - 6.0, b, 18.0, 2.0, tone, o); c.square_a(a + 2.0, b + 2.0, 6.0, 2.0, tone, o);
        }
        if (x + y) % 2 == 0 { c.square(a - 4.0, b - 6.0, 2.0, 2.0, shade); c.square(a + 4.0, b + 6.0, 2.0, 2.0, shade); }
    } }
    let h = 26.0;
    for i in 0..N {
        let (i, j) = (f64::from(i), f64::from(i) + 1.0);
        c.poly(mix(WALL, 0xffffff, 0.08), &[iso(i, 0.0, 0.0), iso(j, 0.0, 0.0), iso(j, 0.0, h), iso(i, 0.0, h)]);
        c.poly(CAP, &[iso(i, -0.14, h), iso(j, -0.14, h), iso(j, 0.0, h), iso(i, 0.0, h)]);
        c.poly(mix(WALL, DUSK, 0.25), &[iso(0.0, i, 0.0), iso(0.0, j, 0.0), iso(0.0, j, h), iso(0.0, i, h)]);
        c.poly(CAP, &[iso(-0.14, i, h), iso(0.0, i, h), iso(0.0, j, h), iso(-0.14, j, h)]);
    }
}
pub fn front_door(side: char, i: i32) -> bool { matches!((side, i), ('s', 1 | 8) | ('e', 8)) }
fn front_wall(c: &mut Canvas, side: char, i: i32) {
    let (h, n, i, j) = (7.0, f64::from(N), f64::from(i), f64::from(i) + 1.0);
    if side == 's' { c.poly(WALL, &[iso(i, n, 0.0), iso(j, n, 0.0), iso(j, n, h), iso(i, n, h)]); c.poly(CAP, &[iso(i, n - 0.14, h), iso(j, n - 0.14, h), iso(j, n, h), iso(i, n, h)]); }
    else { c.poly(mix(WALL, DUSK, 0.3), &[iso(n, i, 0.0), iso(n, j, 0.0), iso(n, j, h), iso(n, i, h)]); c.poly(CAP, &[iso(n - 0.14, i, h), iso(n, i, h), iso(n, j, h), iso(n - 0.14, j, h)]); }
}
fn foliage(c: &mut Canvas, x: f64, y: f64, seed: i32, max: i32) {
    for i in 0..max {
        let (dx, yy) = (f64::from((i * 7 + seed) % 9 - 4), y + 4.0 * f64::from(i));
        c.square(x + dx, yy, if i % 3 == 0 { 8.0 } else { 4.0 }, 4.0, [0x81926b, 0x56755b, 0x40594e][(i % 3) as usize]);
        if i % 3 == 0 { c.square(x + dx + 6.0, yy + 2.0, 2.0, 2.0, 0xd2ac93); }
    }
}
fn kiosk(c: &mut Canvas) {
    let (x, y) = iso(6.0, 7.0, 0.0);
    let layer = |c: &mut Canvas, ink, dy: f64, w: f64, h: f64| { let cy = y + dy; c.poly(ink, &[(x - w, cy - 4.0), (x - w + 16.0, cy - h), (x + w - 16.0, cy - h), (x + w, cy - 4.0), (x + w, cy + 6.0), (x + w - 16.0, cy + h), (x - w + 16.0, cy + h), (x - w, cy + 6.0)]); };
    for (ink, dy, w, h) in [(0x2b3743, 11.0, 64.0, 24.0), (0x6474af, 6.0, 62.0, 20.0), (0x556286, -7.0, 61.0, 20.0), (0x30393f, -10.0, 56.0, 17.0), (0x616f83, -12.0, 51.0, 14.0), (0x3a4651, -13.0, 46.0, 12.0)] { layer(c, ink, dy, w, h); }
    c.poly(0xf9c7a4, &[(x - 56.0, y + 6.0), (x - 40.0, y + 15.0), (x + 40.0, y + 15.0), (x + 56.0, y + 6.0), (x + 56.0, y + 8.0), (x + 40.0, y + 18.0), (x - 40.0, y + 18.0), (x - 56.0, y + 8.0)]);
    for v in [-37.0, -19.0, 18.0, 36.0] { c.square(x + v, y + 16.0, 2.0, 10.0, 0x3f4a5a); }
    for dx in [-40.0, 40.0] { c.square(x + dx - 2.0, y - 37.0, 4.0, 28.0, 0x7f88da); c.square(x + dx, y - 37.0, 2.0, 28.0, 0x576684); }
    for (dx, dy, w) in [(-35.0, -26.0, 20.0), (0.0, -35.0, 31.0), (35.0, -26.0, 20.0)] {
        let (l, r) = (x + dx - w / 2.0, x + dx + w / 2.0);
        c.poly(0x2e3f46, &[(l - 3.0, y + dy - 6.0), (r + 3.0, y + dy - 6.0), (r + 3.0, y + dy + 13.0), (l - 3.0, y + dy + 13.0)]);
        c.square(l, y + dy - 4.0, w, 15.0, 0xa1e8d9); c.square(l + 2.0, y + dy - 2.0, w - 4.0, 11.0, 0x385c65);
        c.square(x + dx - 4.0, y + dy, 8.0, 2.0, 0xb6ede5); c.square(x + dx - 6.0, y + dy + 5.0, 12.0, 2.0, 0x78b7b7);
        if dx == 0.0 { c.square(x - 1.0, y + dy - 2.0, 2.0, 10.0, 0x65a1d0); c.square(x - 8.0, y + dy + 7.0, 16.0, 2.0, 0x7ccef9); }
    }
    for (ink, dy, w, h) in [(0x394555, -51.0, 58.0, 16.0), (0x566890, -55.0, 52.0, 14.0), (0x7180b7, -58.0, 40.0, 10.0)] { layer(c, ink, dy, w, h); }
    c.poly(0xffcaa5, &[(x - 56.0, y - 53.0), (x - 41.0, y - 43.0), (x + 41.0, y - 43.0), (x + 56.0, y - 53.0), (x + 56.0, y - 50.0), (x + 42.0, y - 40.0), (x - 42.0, y - 40.0), (x - 56.0, y - 50.0)]);
    c.square(x - 14.0, y - 79.0, 28.0, 22.0, 0x687bc5); c.square(x - 12.0, y - 77.0, 24.0, 18.0, 0x313d4b);
    c.square(x - 2.0, y - 75.0, 4.0, 2.0, 0xffd1b4); c.square(x - 4.0, y - 71.0, 6.0, 2.0, 0xffd1b4); c.square(x - 2.0, y - 71.0, 4.0, 10.0, 0xffd1b4); c.square(x - 4.0, y - 63.0, 8.0, 2.0, 0xffd1b4);
    foliage(c, x - 49.0, y - 5.0, 2, 5); foliage(c, x + 46.0, y - 4.0, 6, 5);
}
fn threshold(c: &mut Canvas) {
    let (x, y) = iso(11.5, 8.5, 0.0);
    let arch = [(x - 19.0, y - 17.0), (x - 19.0, y - 44.0), (x - 12.0, y - 53.0), (x - 5.0, y - 57.0), (x + 5.0, y - 57.0), (x + 12.0, y - 53.0), (x + 19.0, y - 44.0), (x + 19.0, y - 17.0)];
    let mut fill = arch.to_vec(); fill.extend([(x + 13.0, y - 17.0), (x - 13.0, y - 17.0)]);
    c.poly(0x2a3640, &fill);
    for p in arch.windows(2) { c.line(p[0], p[1], 0x7990df); }
    c.square(x - 1.0, y - 36.0, 2.0, 10.0, 0xd1f1e7); c.square(x - 5.0, y - 32.0, 10.0, 2.0, 0xd1f1e7);
}
pub const LIGHTS: [(f64, f64, f64, u32); 9] = [(6.1, 7.2, 120.0, 0xffcf9e), (2.5, 3.5, 44.0, 0x7fe6f2), (9.6, 2.6, 70.0, 0x7fe6f2), (9.5, 7.5, 48.0, 0x7fe6f2), (11.5, 5.5, 54.0, 0x8fb8ff), (11.6, 8.6, 52.0, 0xffc070), (5.9, 1.2, 50.0, 0xffc070), (4.5, 6.5, 36.0, 0x6592ff), (7.5, 7.5, 36.0, 0x6592ff)];

/// The solid thing on a wing tile that cannot be walked: its height, colour and kind.
pub fn wing_prop(x: i32, y: i32, wall: u32) -> (f64, u32, Kind) {
    let pick = (x.wrapping_mul(73856093) ^ y.wrapping_mul(19349663)) as u32 % 3;
    if pick == 0 { (8.0, mix(wall, 0x2f4a44, 0.5), Kind::Blossom) } else { (if pick == 1 { 14.0 } else { 22.0 }, wall, Kind::Crate) }
}
pub fn look(kind: &str) -> Option<(f64, u32, u32)> {
    Some(match kind {
        "command_office" => (44.0, 0x6b7fb8, 0x9ff3ff), "hr_department" => (26.0, 0x477268, 0xffda90), "approval_desk" => (22.0, 0xc9a25a, 0xfff1b8), "project_lab" => (26.0, 0x5aa87a, 0xc1f6c2),
        "server_room" => (24.0, 0x3f5a73, 0x7cf3ff), "workflow_hall" => (30.0, 0x8a5ab8, 0xffd1ff), "automation_plant" => (28.0, 0x6b7d3a, 0xe8ff8a), "engineering_lab" => (30.0, 0x3a5f7d, 0x8ad8ff),
        "plugin_store" => (24.0, 0x6a4a7d, 0xf0b4ff), "relay_tower" => (30.0, 0x3d5a66, 0x9ef0ff), "commons" => (18.0, 0xc98a5a, 0xffd88a), _ => return None,
    })
}
/// Whether the mast's top light is lit: only when the recorded status says a worker is online.
pub fn relay_lit(status: Option<&str>) -> bool { status.is_some_and(|s| !s.is_empty() && !s.starts_with("0 of") && !s.contains("link off")) }
fn building(c: &mut Canvas, labels: &mut Vec<Label>, (cx, cy): Tile, b: &Building) {
    let Some((h, color, glass)) = look(&b.kind) else { return };
    let (xi, yi) = tile_of(cx, cy, geo::FOOTPRINT.0, geo::FOOTPRINT.1);
    let (x, y, n) = (f64::from(xi), f64::from(yi), f64::from(geo::FOOTPRINT_SIDE));
    slab(c, x, y, n, n, h, color);
    for i in 0..3 {
        let (t, u) = (x + 0.3 + f64::from(i) * 0.55, y + 0.3 + f64::from(i) * 0.55);
        let lit = if b.alert && i == 1 { 0xff6b6b } else { glass };
        let (s, e) = (y + n - 0.06, x + n - 0.06);
        c.poly(lit, &[iso(t, s, h - 8.0), iso(t + 0.3, s, h - 8.0), iso(t + 0.3, s, h - 16.0), iso(t, s, h - 16.0)]);
        c.poly(mix(lit, DUSK, 0.35), &[iso(e, u, h - 8.0), iso(e, u + 0.3, h - 8.0), iso(e, u + 0.3, h - 16.0), iso(e, u, h - 16.0)]);
    }
    c.poly(mix(color, 0xffffff, 0.25), &[iso(x + 0.3, y + 0.3, h + 4.0), iso(x + n - 0.3, y + 0.3, h + 4.0), iso(x + n - 0.3, y + n - 0.3, h + 4.0), iso(x + 0.3, y + n - 0.3, h + 4.0)]);
    let mut up = 14.0;
    let (m, k) = (x + n / 2.0, y + n / 2.0);
    if b.kind == "hr_department" {
        let (u, v) = iso(m, k, h + 6.0);
        for (dx, dy, w, t, ink) in [(-14, -16, 28, 18, 0x292d3d), (-12, -14, 24, 14, 0xf2d498), (-8, -12, 4, 4, 0x385359), (-10, -6, 8, 4, 0x385359), (0, -10, 10, 2, 0x785235), (0, -6, 6, 2, 0x785235), (-2, -18, 4, 6, 0xa98a5e)] { c.square(u + f64::from(dx), v + f64::from(dy), f64::from(w), f64::from(t), ink); }
        up = 30.0;
    }
    if b.kind == "relay_tower" {
        let top = h + 40.0;
        c.poly(mix(color, DUSK, 0.4), &[iso(m - 0.08, k, h + 4.0), iso(m + 0.08, k, h + 4.0), iso(m + 0.02, k, top), iso(m - 0.02, k, top)]);
        for (z, w) in [(h + 18.0, 0.5), (h + 30.0, 0.32)] { c.poly(glass, &[iso(m - w, k, z), iso(m + w, k, z), iso(m + w, k, z - 2.0), iso(m - w, k, z - 2.0)]); }
        let (lx, ly) = iso(m, k, top + 3.0);
        c.square(lx - 2.0, ly - 2.0, 4.0, 4.0, if relay_lit(b.status.as_deref()) { 0x9effa0 } else { 0x5a6470 });
        up = 46.0;
    }
    let (sx, sy) = iso(m, k, h + up);
    labels.push(text((sx, sy), b.label.to_uppercase(), glass, 7.0));
    if let Some(o) = &b.ownership { let short = if o.chars().count() > 22 { o.chars().take(21).collect::<String>() + "…" } else { o.clone() }; labels.push(text((sx, sy - 11.0), format!("CLAIM: {short}"), glass, 7.0)); }
}
fn text(at: Point, text: String, ink: u32, size: f64) -> Label { Label { at, text, ink, size, plate: None, room: None } }

#[derive(Clone, Debug, PartialEq)]
pub struct Home { pub label: String, pub color: u32, /** Its owner is resting there (simulation). */ pub lit: bool }
fn crew_color(m: &Crew) -> Option<u32> { m.color.as_deref().and_then(crate::sprites::hex) }
/// Homes follow crew order.
pub fn homes(crew: &[Crew]) -> [Option<Home>; 12] {
    std::array::from_fn(|i| crew.get(i).map(|m| Home {
        label: m.label.clone(), lit: m.status == "idle" && m.duty.as_deref().unwrap_or("rest") == "rest",
        color: crew_color(m).unwrap_or(match m.role.as_str() { "Coordinator" => 0xc98a5a, "Builder" => 0x5a86c9, "Reviewer" => 0xb85a7a, "Researcher" => 0x5aa87a, _ => 0x8a7fb0 }),
    }))
}
fn house(c: &mut Canvas, xi: i32, yi: i32, home: Option<&Home>, porch: Tile) {
    let (x, y, h) = (f64::from(xi), f64::from(yi), 18.0);
    let roof = home.map_or(0x59607e, |o| o.color);
    slab(c, x, y, 1.0, 1.0, h, 0xcdb89c);
    let (door, glass) = (0x5a3f33, if home.is_some_and(|o| o.lit) { 0xffd88a } else { 0x2f3a55 });
    let south = |a: f64, b: f64, hi: f64, lo: f64| [iso(x + a, y + 0.94, hi), iso(x + b, y + 0.94, hi), iso(x + b, y + 0.94, lo), iso(x + a, y + 0.94, lo)];
    let east = |a: f64, b: f64, hi: f64, lo: f64| [iso(x + 0.94, y + a, hi), iso(x + 0.94, y + b, hi), iso(x + 0.94, y + b, lo), iso(x + 0.94, y + a, lo)];
    if porch.1 > yi { c.poly(door, &south(0.42, 0.62, 12.0, 0.0)); c.poly(glass, &east(0.32, 0.6, 13.0, 7.0)); } else { c.poly(door, &east(0.42, 0.62, 12.0, 0.0)); c.poly(glass, &south(0.32, 0.6, 13.0, 7.0)); }
    let (top, a, b, e, f) = (iso(x + 0.5, y + 0.5, h + 16.0), iso(x, y, h), iso(x + 1.0, y, h), iso(x + 1.0, y + 1.0, h), iso(x, y + 1.0, h));
    c.poly(mix(roof, DUSK, 0.55), &[a, f, top]); c.poly(mix(roof, DUSK, 0.35), &[a, b, top]); c.poly(mix(roof, 0xffffff, 0.1), &[f, e, top]); c.poly(mix(roof, DUSK, 0.3), &[b, e, top]);
    let (cx, cy) = iso(x + 0.7, y + 0.3, h + 10.0);
    c.square(cx - 2.0, cy - 6.0, 4.0, 8.0, 0x6b5a5a);
}
pub fn hood_ground(k: u8) -> (u32, u32) {
    match k { b'=' => (0x4c5272, 0x464b69), b'e' | b'h' | b'f' | b'T' | b',' => (0x4d7c60, 0x457257), b'p' => (0xa07b5b, 0x936f52), b'g' => (0x6b5443, 0x5f4b3c), _ => (0x8a8299, 0x7e778f) }
}
fn hood_prop(c: &mut Canvas, homes: &[Option<Home>; 12], xi: i32, yi: i32, k: u8) {
    let (x, y) = (f64::from(xi), f64::from(yi));
    let (cx, cy) = iso(x + 0.5, y + 0.5, 0.0);
    let kind = |dx, dy| hood::kind(xi + dx, yi + dy);
    match k {
        b'h' => if let Some(i) = hood::HOMES.iter().position(|(at, _)| *at == (xi, yi)) { house(c, xi, yi, homes[i].as_ref(), hood::HOMES[i].1) },
        b'T' => {
            c.square(cx - 2.0, cy - 14.0, 4.0, 14.0, 0x5b4636);
            c.poly(0x2f5a45, &[(cx - 14.0, cy - 12.0), (cx - 8.0, cy - 24.0), (cx + 8.0, cy - 24.0), (cx + 14.0, cy - 12.0), (cx + 8.0, cy - 6.0), (cx - 8.0, cy - 6.0)]);
            c.poly(0x3f7556, &[(cx - 10.0, cy - 24.0), (cx - 4.0, cy - 34.0), (cx + 6.0, cy - 34.0), (cx + 10.0, cy - 24.0), (cx + 4.0, cy - 18.0), (cx - 6.0, cy - 18.0)]);
            c.square(cx - 4.0, cy - 30.0, 4.0, 2.0, 0x7fb38a); c.square(cx + 2.0, cy - 22.0, 2.0, 2.0, 0x7fb38a);
        }
        b'e' => { slab(c, x, y, 1.0, 1.0, 8.0, 0x3f6b50); c.square(cx - 6.0, cy - 12.0, 4.0, 2.0, 0x5f9070); c.square(cx + 4.0, cy - 10.0, 2.0, 2.0, 0x5f9070); }
        b'f' => { slab(c, x, y, 1.0, 1.0, 3.0, 0x4a7a57); for (dx, dy, ink) in [(-8.0, -4.0, 0xff9cc8), (2.0, -6.0, 0xffe27a), (8.0, -2.0, 0xff9cc8), (-2.0, 0.0, 0xc8b4ff)] { c.square(cx + dx, cy + dy, 2.0, 2.0, ink); } }
        b'l' => put(c, "lamp", cx - 15.0, cy - 26.0),
        b't' => { c.square(cx - 1.0, cy - 8.0, 2.0, 8.0, 0x6b4f3a); c.ellipse((cx, cy - 9.0), 9.0, 4.0, 0xc9a27a, 1.0); c.square(cx + 2.0, cy - 12.0, 2.0, 2.0, 0xf4f0e6); }
        b'b' => slab(c, x + 0.15, y + 0.3, 0.7, 0.4, 5.0, 0x8a6a4a),
        b'F' => {
            slab(c, x, y, 1.0, 1.0, 7.0, 0x7d8aa6);
            c.poly(0x5fb4d8, &[iso(x + 0.18, y + 0.18, 7.0), iso(x + 0.82, y + 0.18, 7.0), iso(x + 0.82, y + 0.82, 7.0), iso(x + 0.18, y + 0.82, 7.0)]);
            if kind(-1, 0) == Some(b'F') && kind(0, -1) == Some(b'F') { let (sx, sy) = iso(x, y, 7.0); c.square(sx - 2.0, sy - 18.0, 4.0, 18.0, 0xbfe9f7); shimmer(c, sx - 8.0, sy - 20.0, true); }
        }
        b'g' => {
            slab(c, x, y, 1.0, 1.0, 5.0, 0x5f4b3c);
            for dx in [-8.0, 0.0, 8.0] { c.square(cx + dx - 1.0, cy - 10.0, 2.0, 4.0, 0x7fd08a); }
            c.poly_a(0x9fe8d8, 0.22, &[iso(x + 0.12, y + 0.12, 18.0), iso(x + 0.88, y + 0.12, 18.0), iso(x + 0.88, y + 0.88, 18.0), iso(x + 0.12, y + 0.88, 18.0)]);
            c.poly_a(0x7fd08a, 0.2, &[iso(x, y, 5.0), iso(x + 1.0, y, 5.0), iso(x + 1.0, y + 1.0, 5.0), iso(x, y + 1.0, 5.0)]);
        }
        b'C' => {
            if kind(-1, 0) == Some(b'C') { return; }
            let mut w = 1; while kind(w, 0) == Some(b'C') { w += 1; }
            slab(c, x, y, f64::from(w), 1.0, 28.0, 0x9b5f6c);
            let (mut t, mut i) = (0.1, 0);
            while t < f64::from(w) - 0.05 { let (ax, ay) = iso(x + t, y + 0.94, 25.0); c.square(ax - 3.0, ay, 6.0, 4.0, if i % 2 == 1 { 0xffe9d6 } else { 0xd9576a }); t += 0.25; i += 1; }
            for t in 0..w { let (wx, wy) = iso(x + 0.5 + f64::from(t), y + 0.94, 15.0); c.square(wx - 5.0, wy, 10.0, 6.0, 0xffd88a); }
        }
        b'L' => { slab(c, x, y, 1.0, 1.0, 26.0, 0x7a5f8a); for (t, ink) in [(0.3, 0xe4a55f), (0.55, 0x8fc7e0), (0.75, 0xd17c7c)] { let (bx, by) = iso(x + t, y + 0.94, 16.0); c.square(bx - 2.0, by, 4.0, 8.0, ink); } }
        b'W' => {
            slab(c, x, y, 1.0, 1.0, 22.0, 0x5f6f86);
            c.poly(0x9aa6b8, &[iso(x + 0.22, y + 0.94, 14.0), iso(x + 0.78, y + 0.94, 14.0), iso(x + 0.78, y + 0.94, 0.0), iso(x + 0.22, y + 0.94, 0.0)]);
            for z in [4.0, 8.0, 12.0] { let (lx, ly) = iso(x + 0.22, y + 0.94, z); c.square(lx, ly - 1.0, 14.0, 2.0, 0x6b7790); }
        }
        b'P' => { slab(c, x, y, 1.0, 1.0, 18.0, 0x3f5f7a); let (px, py) = iso(x + 0.5, y + 0.94, 12.0); for (dx, dy) in [(2.0, -6.0), (0.0, -4.0), (-2.0, -2.0), (0.0, 0.0), (2.0, 2.0)] { c.square(px + dx, py + dy, 4.0, 2.0, 0xffe27a); } }
        _ => {}
    }
}
pub const STOCK: [(Tile, &str, u32, u32, f64); 3] = [((9, 17), "rations", 0xc9a26a, 0x8a6a40, 20.0), ((10, 17), "power", 0x6fb6d8, 0x3f6f8a, 20.0), ((11, 17), "parts", 0xa6a9b8, 0x5f6378, 3.0)];
pub fn stock_level(n: f64, per: f64) -> i32 { ((n / per).ceil() as i32).clamp(0, 4) }

/// Where each crew member stands. Those with an open session hold their role's post in the atrium;
/// idle ones go to the Crew Neighborhood, and their duty (a labelled simulation) picks the spot.
pub fn crew_spots(crew: &[Crew]) -> Vec<(usize, Tile)> {
    let posts = |role: &str| -> &'static [Tile] { match role {
        "Coordinator" => &[(6, 9), (7, 8), (4, 9), (5, 10), (7, 9)], "Builder" => &[(3, 3), (4, 3), (2, 4), (4, 4), (3, 5)],
        "Reviewer" => &[(8, 3), (9, 4), (8, 2), (10, 4), (9, 5)], "Researcher" => &[(4, 0), (7, 2), (4, 2), (7, 3), (6, 3)], _ => &[] } };
    let mut used = std::collections::HashSet::new();
    let mut out = Vec::new();
    for (i, m) in crew.iter().enumerate() {
        let porch = [hood::HOMES[i % 12].1];
        let spot = if m.status == "idle" {
            let job = m.job.as_deref().filter(|j| *j != "auto" && *j != "overflow" && hood::hangout(j).is_some()).unwrap_or(hood::role_job(&m.role));
            let first = match m.duty.as_deref() { Some(d @ ("socialize" | "wander")) => hood::hangout(d), Some("job") => hood::hangout(job), _ => None }.unwrap_or(&porch);
            first.iter().chain(&porch).chain(hood::hangout("overflow").unwrap_or(&[])).copied()
                .chain((0..hood::W * hood::H).map(|i| (hood::X + i % hood::W, hood::Y + i / hood::W)))
                .find(|p| hood::open(p.0, p.1) && !used.contains(p))
        } else {
            posts(&m.role).iter().copied().chain((0..N * N).map(|i| (i % N, i / N)).filter(|p| (f64::from(p.0) - 5.5).abs() + f64::from((p.1 - 8).abs()) < 4.0))
                .find(|p| accessible(p.0, p.1) && !ROOMS.iter().any(|r| r.at == *p) && !used.contains(p))
        };
        if let Some(p) = spot { used.insert(p); out.push((i, p)); }
    }
    out
}
fn badge(c: &mut Canvas, x: f64, y: f64, status: &str) {
    let (ink, marks): (u32, &[(i32, i32, i32, i32)]) = match status {
        "active" => (0x9ff0b8, &[(-3, -8, 6, 6)]), "blocked" => (0xff8f8f, &[(-1, -10, 2, 5), (-1, -4, 2, 2)]),
        "review" => (0xffd69f, &[(-3, -10, 6, 2), (1, -8, 2, 2), (-1, -6, 2, 2), (-1, -3, 2, 2)]), "queued" => (0xb9b2d6, &[(-3, -9, 6, 2), (-1, -7, 2, 2), (-3, -5, 6, 2)]), _ => return,
    };
    c.square(x - 6.0, y - 12.0, 12.0, 12.0, 0x211937);
    for (dx, dy, w, h) in marks { c.square(x + f64::from(*dx), y + f64::from(*dy), f64::from(*w), f64::from(*h), ink); }
    if status == "active" { c.square(x - 1.0, y - 6.0, 2.0, 2.0, 0xe9fff1); }
}
fn person(c: &mut Canvas, labels: &mut Vec<Label>, m: &Crew, i: usize, (x, y): (f64, f64), picked: bool) {
    let (a, b) = iso(x + 0.5, y + 0.5, 0.0);
    if picked { let d = |z: f64| [(a - z, b + 2.0), (a, b + 2.0 - z / 2.0), (a + z, b + 2.0), (a, b + 2.0 + z / 2.0)]; c.outline(0xffe7a8, &d(18.0)); }
    c.square(a - 7.0, b + 1.0, 14.0, 4.0, crew_color(m).unwrap_or(0x1b1730));
    let up = if m.avatar.is_some() { 34.0 } else { 32.0 };
    if let Some(s) = m.avatar.as_ref().map(avatar).or_else(|| sprite(crew_sprite(&m.role))) { c.sprite(&s, a - 14.0, b - up, i % 2 == 1); }
    badge(c, a, b - up - 2.0, &m.status);
    labels.push(text((a, b + 16.0), m.label.clone(), 0xe9f1ff, 8.0));
}

enum Prop<'a> { Block(i32, i32, f64, u32, Kind), Front(char, i32), Kiosk, Arch, Slot(usize), Nook(Tile, &'a str), Building(Tile, &'a Building), Hood(i32, i32, u8), Pile(Tile, usize, i32), Crew(usize, (f64, f64)) }

/// Paints what the camera shows into a fresh picture. `places` says where each crew member is now,
/// for a walk between tiles; leave it empty to put everyone on their spot.
pub fn paint(s: &Scene, camera: &Camera, places: &[(usize, (f64, f64))], picked: Option<&str>) -> (Canvas, Vec<Label>) {
    let f = camera.frame();
    let even = |v: f64| (v / 2.0).floor() * 2.0;
    let origin = (even(f.left), even(f.top));
    let mut canvas = Canvas::new((f.width / 2.0).ceil() as usize + 2, (f.height / 2.0).ceil() as usize + 2, origin, 0x2c4636);
    let c = &mut canvas;
    let mut labels = Vec::new();
    let wings: Vec<_> = wings_in_view(f, 48.0).into_iter().map(|(x, y)| s.world.wing(x, y)).collect();
    let mut props: Vec<(f64, f64, Prop)> = Vec::new();
    ground(c);
    // The faces that drop from the edge of each deck.
    for w in &wings {
        let (x0, y0) = tile_of(w.cx, w.cy, 0, 0);
        let (l, r) = if w.hood { (0x2d3a3a, 0x1f2a2c) } else { (mix(w.theme.wall, DUSK, 0.3), mix(w.theme.wall, DUSK, 0.55)) };
        for ly in 0..SIZE { for lx in 0..SIZE {
            let there = |x, y| if w.hood { hood::tile(x0 + x, y0 + y) } else { w.floored(x, y) };
            if !there(lx, ly) { continue; }
            let (x, y) = (f64::from(x0 + lx), f64::from(y0 + ly));
            if !there(lx, ly + 1) { c.poly(l, &[iso(x, y + 1.0, 0.0), iso(x + 1.0, y + 1.0, 0.0), iso(x + 1.0, y + 1.0, -RIM), iso(x, y + 1.0, -RIM)]); }
            if !there(lx + 1, ly) { c.poly(r, &[iso(x + 1.0, y, 0.0), iso(x + 1.0, y + 1.0, 0.0), iso(x + 1.0, y + 1.0, -RIM), iso(x + 1.0, y, -RIM)]); }
        } }
    }
    atrium_floor(c);
    let homes = homes(&s.crew);
    for w in &wings {
        let (x0, y0) = tile_of(w.cx, w.cy, 0, 0);
        let built = s.buildings.get(&(w.cx, w.cy)).filter(|b| !w.hub && !w.hood && look(&b.kind).is_some());
        for ly in 0..SIZE { for lx in 0..SIZE {
            let (x, y) = (x0 + lx, y0 + ly);
            let (fx, fy) = (f64::from(x), f64::from(y));
            if w.hood {
                let k = hood::kind(x, y).unwrap_or(b',');
                let (p, q) = hood_ground(k);
                let gate = k == b'=' && [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)].iter().any(|t| !hood::tile(t.0, t.1));
                let base = if (x + y) % 2 == 0 { p } else { q };
                c.poly(mix(if gate { mix(base, GOLD, 0.45) } else { base }, DUSK, 0.22), &tile_points(fx, fy));
                let (a, b) = iso(fx + 0.5, fy + 0.5, 0.0);
                if k == b'=' && !gate && (x + y) % 2 == 0 { c.square(a - 3.0, b - 1.0, 6.0, 2.0, 0x8d90ac); }
                if k == b'l' { c.ellipse((a, b), 30.0, 15.0, 0xffe0a8, 0.16); }
                if !hood::open(x, y) { props.push((f64::from(x + y), fx, Prop::Hood(x, y, k))); }
            } else if w.floored(lx, ly) {
                let open = w.open(lx, ly);
                let gate = lx == 0 || ly == 0 || lx == SIZE - 1 || ly == SIZE - 1;
                let base = if (x + y) % 2 == 0 { w.theme.a } else { w.theme.b };
                c.poly(mix(if gate { mix(base, GOLD, 0.45) } else { base }, DUSK, if open { 0.3 } else { 0.5 }), &tile_points(fx, fy));
                if !open && !(built.is_some() && geo::in_footprint(lx, ly)) { let (h, ink, kind) = wing_prop(x, y, w.theme.wall); props.push((f64::from(x + y), fx, Prop::Block(x, y, h, ink, kind))); }
            }
        } }
        if w.hood { continue; }
        if !w.hub {
            let (nx, ny) = (f64::from(x0 + geo::NOOK.0), f64::from(y0 + geo::NOOK.1));
            c.outline(GOLD, &[iso(nx + 0.18, ny + 0.18, 0.0), iso(nx + 0.82, ny + 0.18, 0.0), iso(nx + 0.82, ny + 0.82, 0.0), iso(nx + 0.18, ny + 0.82, 0.0)]);
            if let Some(item) = s.nooks.get(&(w.cx, w.cy)) { props.push((nx + ny, nx, Prop::Nook((x0 + geo::NOOK.0, y0 + geo::NOOK.1), item))); }
            if let Some(b) = built { let (x, y) = tile_of(w.cx, w.cy, geo::FOOTPRINT.0, geo::FOOTPRINT.1); props.push((f64::from(x + y + 2), f64::from(x + 1), Prop::Building((w.cx, w.cy), b))); }
        }
        labels.push(text(iso(f64::from(x0 + 1), f64::from(y0 + 1), 10.0), if w.hub { "PASSAGE HUB".into() } else { format!("{} {},{}", w.theme.name, w.cx, w.cy).to_uppercase() }, w.theme.lamp, 8.0));
    }
    if wings.iter().any(|w| w.hood) {
        for (i, (at, kind, _, _, per)) in STOCK.iter().enumerate() {
            let (x, y) = (f64::from(at.0), f64::from(at.1));
            let zone = tile_points(x, y);
            c.poly_a(0xe0b46a, 0.22, &zone); c.outline(0xffd69f, &zone);
            let n = s.stock.map_or(0, |v| stock_level(match *kind { "rations" => v.rations, "power" => v.power, _ => v.parts }, *per));
            if n > 0 { props.push((x + y, x, Prop::Pile(*at, i, n))); }
        }
        for (t, at, ink) in hood::SIGNS { labels.push(text(iso(at.0 + 0.5, at.1 + 0.5, if t == "PARK" { 24.0 } else { 42.0 }), t.into(), ink, 9.0)); }
        for (t, at, up, ink) in [("STOCKPILE", (10.0, 17.0), 20.0, 0xffd69f), ("GROWING ZONE", (7.0, 13.0), 30.0, 0x9ff0b8)] { labels.push(text(iso(at.0 + 0.5, at.1 + 0.5, up), t.into(), ink, 8.0)); }
        let (t, at, ink) = hood::BANNER;
        labels.push(text(iso(at.0 + 0.5, at.1 + 0.5, 12.0), t.into(), ink, 8.0));
    }
    let here = tile_points(f64::from(s.selected.0), f64::from(s.selected.1));
    c.poly_a(0xffe7a8, 0.18, &here); c.outline(0xffe7a8, &here);
    for (x, y, r, ink) in LIGHTS { c.glow(iso(x, y, 0.0), r, ink, 0.75); }

    for f in FIXTURES.iter().filter(|f| f.4 != Kind::Pool) { props.push((f64::from(f.0 + f.1), f64::from(f.0), Prop::Block(f.0, f.1, f64::from(f.2), f.3, f.4))); }
    for i in 0..N { for side in ['s', 'e'] { if !front_door(side, i) { let i2 = f64::from(i); props.push(if side == 's' { (i2 + 11.9, i2, Prop::Front(side, i)) } else { (i2 + 11.9, 11.9, Prop::Front(side, i)) }); } } }
    props.push((12.9, 6.0, Prop::Kiosk)); props.push((18.9, 11.0, Prop::Arch));
    for (i, (_, (x, y))) in HOUSING_SLOTS.iter().enumerate() { props.push((f64::from(x + y), f64::from(*x), Prop::Slot(i))); }
    let fixed: Vec<(usize, (f64, f64))> = if places.is_empty() { crew_spots(&s.crew).into_iter().map(|(i, (x, y))| (i, (f64::from(x), f64::from(y)))).collect() } else { places.to_vec() };
    for (i, (x, y)) in fixed { props.push((x + y, x, Prop::Crew(i, (x, y)))); }
    props.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)));
    for (_, _, p) in props { match p {
        Prop::Block(x, y, h, ink, k) => block(c, x, y, h, ink, k),
        Prop::Front(side, i) => front_wall(c, side, i),
        Prop::Kiosk => kiosk(c),
        Prop::Arch => threshold(c),
        Prop::Slot(i) => {
            let (x, y) = (f64::from(HOUSING_SLOTS[i].1 .0), f64::from(HOUSING_SLOTS[i].1 .1));
            c.poly(0x4e455f, &[iso(x + 0.16, y + 0.16, 0.0), iso(x + 0.84, y + 0.16, 0.0), iso(x + 0.84, y + 0.84, 0.0), iso(x + 0.16, y + 0.84, 0.0)]);
            let (a, b) = iso(x + 0.5, y + 0.5, 0.0);
            if !furnish(c, &s.rooms[i], a, b) { c.square(a - 4.0, b - 2.0, 8.0, 2.0, 0x869be9); c.square(a - 1.0, b - 5.0, 2.0, 8.0, 0x869be9); }
        }
        Prop::Nook((x, y), item) => { let (a, b) = iso(f64::from(x) + 0.5, f64::from(y) + 0.5, 0.0); furnish(c, item, a, b); }
        Prop::Building(at, b) => building(c, &mut labels, at, b),
        Prop::Hood(x, y, k) => hood_prop(c, &homes, x, y, k),
        Prop::Pile(at, i, n) => for k in 0..n as usize { let (dx, dy) = [(0.18, 0.18), (0.55, 0.18), (0.18, 0.55), (0.4, 0.36)][k]; slab(c, f64::from(at.0) + dx, f64::from(at.1) + dy, 0.3, 0.3, if k == 3 { 14.0 } else { 7.0 }, if k % 2 == 1 { STOCK[i].3 } else { STOCK[i].2 }); },
        Prop::Crew(i, at) => person(c, &mut labels, &s.crew[i], i, at, picked == Some(s.crew[i].id.as_str())),
    } }
    for i in 0..14i32 { c.square_a(f64::from(250 + (i * 83) % 230), f64::from(150 + (i * 47) % 170), 2.0, 2.0, if i % 2 == 1 { 0xffe2ca } else { 0x82a5ef }, 0.5); }
    for r in &ROOMS {
        let (lx, ly) = iso(f64::from(r.tag.0) + 0.55, f64::from(r.tag.1) + 0.5, 40.0);
        let w = r.label.len() as f64 * 6.55 + 24.0;
        let x = (lx + r.offset.0).min(712.0 - w / 2.0).max(w / 2.0 + 8.0);
        let edge = if s.room == r.id { 0xffd69f } else if s.markers.iter().any(|m| m == r.id) { 0xffdeb0 } else { r.color };
        labels.push(Label { at: (x, ly + r.offset.1), text: r.label.to_uppercase(), ink: r.color, size: 10.0, plate: Some((w, edge)), room: Some(r.id) });
    }
    (canvas, labels)
}

/// What an inspect card says about a tile: plain facts from the drawing and the world.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Facts { pub title: String, pub place: String, pub walkable: bool, pub room: Option<&'static str>, pub building: Option<Tile>, pub lines: Vec<String> }
pub fn describe(s: &Scene, x: i32, y: i32) -> Facts {
    let f = |title: &str, place: &str, walkable: bool, lines: Vec<String>| Facts { title: title.into(), place: place.into(), walkable, room: None, building: None, lines };
    if geo::in_atrium(x, y) {
        if let Some(r) = ROOMS.iter().find(|r| r.at == (x, y)) { return Facts { room: Some(r.id), ..f(r.label, "Atrium", true, vec!["Doorway: press E or Enter to go in.".into()]) }; }
        let ok = accessible(x, y);
        let fixture = FIXTURES.iter().any(|f| (f.0, f.1) == (x, y));
        return f(if ok { "Atrium floor" } else { "Atrium fixture" }, "Atrium", ok, if fixture { vec!["Built in; nothing to do here.".into()] } else { vec![] });
    }
    if let Some(k) = hood::kind(x, y) {
        let place = "Crew Neighborhood";
        if let Some(i) = hood::HOMES.iter().position(|(at, _)| *at == (x, y)) {
            let line = match &homes(&s.crew)[i] { Some(o) => format!("Home of {}{}", o.label, if o.lit { "; resting now (simulation)." } else { "." }), None => "Empty home.".into() };
            return f(&format!("Home {}", i + 1), place, false, vec![line]);
        }
        if let Some((_, kind, ..)) = STOCK.iter().find(|t| t.0 == (x, y)) {
            let n = s.stock.map_or(0.0, |v| match *kind { "rations" => v.rations, "power" => v.power, _ => v.parts });
            return f("Stockpile zone", place, true, vec![format!("{}{} stored: {} (simulation).", kind[..1].to_uppercase(), &kind[1..], crate::canvas::round(n))]);
        }
        if k == b'g' { return f("Growing zone", place, false, vec!["Garden plot. Crew on the hydroponics job tend it (simulation).".into()]); }
        let open = hood::open(x, y);
        return f(hood::name(k).unwrap_or(if k == b'=' { "Street" } else if open { "Open ground" } else { "Scenery" }), place, open, vec![]);
    }
    let Some(at) = geo::locate(x, y) else { return f("Open space", "Beyond the station", false, vec!["Nothing is built here.".into()]) };
    let (wing, walkable) = (s.world.wing(at.cx, at.cy), s.world.walkable(x, y));
    let place = if at.hub { "Passage Hub".into() } else { format!("{} {},{}", wing.theme.name, at.cx, at.cy) };
    let plot = geo::in_footprint(at.x, at.y);
    if let Some(b) = s.buildings.get(&(at.cx, at.cy)).filter(|_| plot) {
        let mut lines = vec![format!("Status: {}.", b.status.as_deref().unwrap_or("unknown"))];
        lines.extend(b.ownership.iter().map(|o| format!("Virtual claim: {o}.")));
        return Facts { building: Some((at.cx, at.cy)), ..f(&b.label, &place, false, lines) };
    }
    if (at.x, at.y) == geo::NOOK && !at.hub {
        return f("Nook", &place, walkable, vec![match s.nooks.get(&(at.cx, at.cy)).filter(|i| *i != "empty") { Some(i) => format!("Furnished: {i}."), None => "Empty nook.".into() }]);
    }
    f(if walkable { "Deck" } else { "Empty space" }, &place, walkable, if plot { vec!["Building plot.".into()] } else { vec![] })
}
