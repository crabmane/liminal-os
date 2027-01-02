//! The same station as solids for the 3D view: every tile, wall, fixture, building and crew member of
//! the 2D picture, standing where the 2D picture has it. An instance is the 14 numbers of
//! src/ui/city/gl.mjs: base centre, size, colour, turn, and four for the shader (kind, lit, seed, spare).
//! One tile is two metres; east is +x, south is +z, up is +y.
use crate::art::{self, crew_spots, floor_color, homes, look, wing_prop, Scene, DUSK, GOLD};
use crate::canvas::mix;
use crate::geo::{self, tile_of, Kind, Tile, FIXTURES, HOUSING_SLOTS, NOOK, SIZE};
use crate::{hood, sprites};

pub const STRIDE: usize = 14;
pub type Instance = [f32; STRIDE];
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mesh { Box, Wedge, Cyl, Cone }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Paint { Plain = 0, Windows = 1, Road = 2, Glow = 3, Water = 4 }
/// Metres to a tile, and metres to one unit of height in the 2D picture (28√2 units to a tile's side,
/// seen from 30 degrees up).
pub const TILE: f32 = 2.0;
pub const UNIT: f32 = 2.0 / 34.29;

#[derive(Default)]
pub struct Solids { pub mesh: [Vec<Instance>; 4], pub names: Vec<([f32; 3], String, u32)> }
pub fn rgb(c: u32) -> [f32; 3] { [c >> 16 & 255, c >> 8 & 255, c & 255].map(|v| v as f32 / 255.0) }
impl Solids {
    #[allow(clippy::too_many_arguments)]
    pub fn put(&mut self, mesh: Mesh, x: f32, y: f32, z: f32, size: [f32; 3], color: u32, yaw: f32, paint: Paint, lit: f32, seed: f32) {
        let c = rgb(color);
        self.mesh[mesh as usize].push([x, y, z, size[0], size[1], size[2], c[0], c[1], c[2], yaw, paint as u8 as f32, lit, seed, 0.0]);
    }
    fn plain(&mut self, mesh: Mesh, x: f32, y: f32, z: f32, size: [f32; 3], color: u32) { self.put(mesh, x, y, z, size, color, 0.0, Paint::Plain, 0.0, 0.0); }
    fn cube(&mut self, x: f32, y: f32, z: f32, size: [f32; 3], color: u32) { self.plain(Mesh::Box, x, y, z, size, color); }
    fn glow(&mut self, x: f32, y: f32, z: f32, size: [f32; 3], color: u32) { self.put(Mesh::Box, x, y, z, size, color, 0.0, Paint::Glow, 0.0, 0.0); }
    pub fn len(&self) -> usize { self.mesh.iter().map(Vec::len).sum() }
    pub fn is_empty(&self) -> bool { self.len() == 0 }
}
/// The middle of a tile, in metres.
pub fn middle((x, y): Tile) -> (f32, f32) { ((x as f32 + 0.5) * TILE, (y as f32 + 0.5) * TILE) }

fn deck(s: &mut Solids, at: Tile, color: u32) { let (x, z) = middle(at); s.cube(x, -0.5, z, [TILE, 0.5, TILE], color); }
fn plant(s: &mut Solids, x: f32, z: f32, base: f32, leaf: u32) {
    s.plain(Mesh::Cyl, x, base, z, [0.9, 0.45, 0.9], 0x5b4636);
    s.plain(Mesh::Cone, x, base + 0.4, z, [1.3, 1.1, 1.3], leaf);
    s.plain(Mesh::Cone, x, base + 0.95, z, [0.9, 0.8, 0.9], mix(leaf, 0xffffff, 0.15));
}
fn furnish(s: &mut Solids, item: &str, at: Tile) {
    let (x, z) = middle(at);
    match item {
        "sofa" => { s.cube(x, 0.0, z, [1.5, 0.42, 0.75], 0xb66a83); s.cube(x, 0.42, z - 0.28, [1.5, 0.45, 0.2], 0xc98098); for d in [-0.7, 0.7] { s.cube(x + d, 0.42, z, [0.16, 0.24, 0.75], 0x8f4f68); } }
        "plant" => plant(s, x, z, 0.0, 0x4f8a5f),
        "terminal" => { s.cube(x, 0.0, z, [0.9, 1.3, 0.7], 0x43405f); s.glow(x, 0.8, z + 0.36, [0.65, 0.4, 0.04], 0x7fe6f2); }
        "lamp" => { s.plain(Mesh::Cyl, x, 0.0, z, [0.5, 0.08, 0.5], 0x4a4374); s.cube(x, 0.08, z, [0.08, 1.5, 0.08], 0x8a86a8); s.put(Mesh::Cone, x, 1.5, z, [0.6, 0.4, 0.6], 0xffd9a0, 0.0, Paint::Glow, 0.0, 0.0); }
        _ => { s.glow(x, 0.0, z, [0.5, 0.05, 0.12], 0x869be9); s.glow(x, 0.0, z, [0.12, 0.05, 0.5], 0x869be9); }
    }
}
fn fixture(s: &mut Solids, at: Tile, h: i32, color: u32, kind: Kind) {
    let (x, z) = middle(at);
    let h = h as f32 * UNIT;
    let body = [TILE * 0.88, h, TILE * 0.88];
    match kind {
        Kind::Wall => {
            s.cube(x, 0.0, z, body, color);
            s.cube(x, 0.45, z + 0.9, [1.7, h - 0.7, 0.06], 0x40496c); s.cube(x, 0.7, z + 0.94, [1.15, h - 1.35, 0.05], 0x5a6c95);
            s.glow(x, h - 0.42, z + 0.95, [1.7, 0.08, 0.05], 0x71cdff); s.cube(x, 0.66, z + 0.95, [1.7, 0.05, 0.05], 0xe2a989);
        }
        Kind::Shelf => { s.cube(x, 0.0, z, body, color); s.cube(x, h, z, [1.1, 0.12, 0.5], 0xd0a475); }
        Kind::Monitor => { s.cube(x, 0.0, z, body, color); s.cube(x, h, z, [1.0, 1.1, 0.7], 0x43405f); s.glow(x, h + 0.4, z + 0.36, [0.8, 0.5, 0.04], 0x7fe6f2); }
        Kind::Plant => { s.cube(x, 0.0, z, body, color); plant(s, x, z, h, 0x4f8a5f); }
        Kind::Blossom => { s.cube(x, 0.0, z, body, color); s.cube(x, h, z, [0.16, 0.8, 0.16], 0x5b4636); s.plain(Mesh::Cyl, x, h + 0.6, z, [1.4, 0.6, 1.4], 0xe79ac0); s.plain(Mesh::Cone, x, h + 1.2, z, [1.1, 0.5, 1.1], 0xffc3dc); }
        // The four pool tiles hold the directory kiosk; it is drawn once, in the middle of them.
        Kind::Pool => {}
        Kind::Lift => { s.plain(Mesh::Cyl, x, 0.0, z, [1.7, h, 1.7], 0x527eb0); for k in 0..4 { s.put(Mesh::Cyl, x, 0.4 + k as f32 * 0.75, z, [1.74, 0.08, 1.74], 0xb5d8ff, 0.0, Paint::Glow, 0.0, 0.0); } s.cube(x, 0.1, z + 0.82, [0.5, 1.9, 0.08], 0xe2c393); }
        Kind::Escalator => for k in 0..5 { s.cube(x, 0.0, z - 0.8 + k as f32 * 0.4, [1.7, 0.2 + k as f32 * h / 5.0, 0.38], if k % 2 == 0 { color } else { mix(color, 0xffffff, 0.15) }); },
        Kind::Archive => { s.cube(x, 0.0, z, body, color); for k in 0..3 { s.cube(x, h + k as f32 * 0.32, z, [1.1, 0.3, 0.75], [0x8a7a9c, 0x7a6a8c, 0x94849f][k as usize]); s.cube(x, h + 0.13 + k as f32 * 0.32, z + 0.39, [0.3, 0.05, 0.05], 0xffd69f); } }
        Kind::Gate => { for d in [-0.75, 0.75] { s.cube(x, 0.0, z + d, [0.35, h, 0.35], color); } s.cube(x, h - 0.4, z, [0.4, 0.4, 1.85], 0x38436e); s.glow(x - 0.21, h - 0.3, z, [0.04, 0.16, 1.5], 0xa8d6ea); }
        Kind::Crate => s.cube(x, 0.0, z, body, color),
    }
}
fn kiosk(s: &mut Solids) {
    // Where the four pool tiles meet.
    let (x, z) = (6.0 * TILE, 7.0 * TILE);
    let ring = |s: &mut Solids, y, w, h, c| s.plain(Mesh::Cyl, x, y, z, [w, h, w], c);
    ring(s, 0.0, 4.4, 0.5, 0x6474af); ring(s, 0.5, 4.2, 0.12, 0xf9c7a4); ring(s, 0.62, 3.6, 0.35, 0x3a4651); ring(s, 0.97, 1.1, 2.1, 0x576684);
    for k in 0..4 { let a = k as f32 * std::f32::consts::FRAC_PI_2; let (c, n) = (a.cos(), a.sin()); let wide = if k % 2 == 0 { [0.06, 0.8, 1.0] } else { [1.0, 0.8, 0.06] };
        s.glow(x + c * 0.62, 1.7, z + n * 0.62, wide, 0x78b7b7); s.cube(x + c * 1.55 - n * 0.6, 0.97, z + n * 1.55 + c * 0.6, [0.12, 2.1, 0.12], 0x7f88da); }
    ring(s, 3.05, 4.0, 0.22, 0xffcaa5); ring(s, 3.27, 3.6, 0.3, 0x566890); ring(s, 3.57, 2.7, 0.25, 0x7180b7);
    s.glow(x, 3.9, z, [0.8, 0.8, 0.8], 0xffd1b4);
}
fn figure(s: &mut Solids, x: f32, z: f32, m: &art::Crew) {
    let role = match m.role.as_str() { "Builder" => 0x5a86c9, "Reviewer" => 0xb85a7a, "Researcher" => 0x5aa87a, _ => 0xc98a5a };
    let hex = |v: Option<&String>, or| v.and_then(|h| sprites::hex(h)).unwrap_or(or);
    let a = m.avatar.as_ref();
    let (top, skin, hair) = (hex(a.map(|a| &a.outfit), hex(m.color.as_ref(), role)), hex(a.map(|a| &a.skin), 0xf0c3b0), hex(a.map(|a| &a.hair_color), 0x2b2118));
    for d in [-0.14, 0.14] { s.cube(x + d, 0.0, z, [0.2, 0.8, 0.22], 0x3d3559); }
    s.cube(x, 0.8, z, [0.52, 0.62, 0.28], top);
    for d in [-0.34, 0.34] { s.cube(x + d, 0.82, z, [0.14, 0.58, 0.16], top); }
    s.cube(x, 1.44, z, [0.3, 0.3, 0.3], skin);
    if a.is_none_or(|a| a.hair != "none") { s.cube(x, 1.74, z, [0.32, 0.08, 0.32], hair); }
    for d in [-0.075, 0.075] { s.cube(x + d, 1.58, z + 0.155, [0.05, 0.06, 0.02], 0x121217); }
    // A light over the head only for a state the app recorded.
    if let Some(ink) = match m.status.as_str() { "active" => Some(0x9ff0b8), "blocked" => Some(0xff8f8f), "review" => Some(0xffd69f), "queued" => Some(0xb9b2d6), _ => None } { s.glow(x, 2.05, z, [0.16, 0.16, 0.16], ink); }
    s.names.push(([x, 2.35, z], m.label.clone(), 0xe9f1ff));
}
fn building(s: &mut Solids, (cx, cy): Tile, b: &art::Building) {
    let Some((h, color, glass)) = look(&b.kind) else { return };
    let (tx, ty) = tile_of(cx, cy, geo::FOOTPRINT.0, geo::FOOTPRINT.1);
    let w = geo::FOOTPRINT_SIDE as f32 * TILE;
    let (x, z) = (tx as f32 * TILE + w / 2.0, ty as f32 * TILE + w / 2.0);
    let h = (h as f32 * UNIT * 1.6).max(2.6);
    s.cube(x, 0.0, z, [w - 0.24, h, w - 0.24], color);
    for i in 0..3 {
        let t = -w / 2.0 + 0.9 + i as f32 * 1.1;
        let lit = if b.alert && i == 1 { 0xff6b6b } else { glass };
        s.glow(x + t, h - 1.2, z + w / 2.0 - 0.1, [0.6, 0.7, 0.05], lit); s.glow(x + w / 2.0 - 0.1, h - 1.2, z + t, [0.05, 0.7, 0.6], lit);
    }
    s.cube(x, h, z, [w - 1.2, 0.25, w - 1.2], mix(color, 0xffffff, 0.25));
    if b.kind == "relay_tower" {
        s.cube(x, h + 0.25, z, [0.18, 2.6, 0.18], mix(color, DUSK, 0.4));
        for (y, wide) in [(1.2, 1.8), (1.9, 1.2)] { s.glow(x, h + y, z, [wide, 0.08, 0.08], glass); }
        s.glow(x, h + 2.85, z, [0.24, 0.24, 0.24], if art::relay_lit(b.status.as_deref()) { 0x9effa0 } else { 0x5a6470 });
    }
    s.names.push(([x, h + if b.kind == "relay_tower" { 3.6 } else { 0.9 }, z], b.label.to_uppercase(), glass));
}
fn hood_prop(s: &mut Solids, (tx, ty): Tile, k: u8, home: Option<&art::Home>, porch: Tile) {
    let (x, z) = middle((tx, ty));
    let kind = |dx, dy| hood::kind(tx + dx, ty + dy);
    match k {
        b'h' => {
            s.cube(x, 0.0, z, [1.76, 1.5, 1.76], 0xcdb89c);
            s.plain(Mesh::Wedge, x, 1.5, z, [2.1, 0.95, 2.1], home.map_or(0x59607e, |h| h.color)); s.cube(x + 0.45, 1.8, z - 0.35, [0.25, 0.7, 0.25], 0x6b5a5a);
            let (dx, dz) = ((porch.0 - tx) as f32, (porch.1 - ty) as f32);
            s.cube(x + dx * 0.88, 0.0, z + dz * 0.88, if dz != 0.0 { [0.4, 1.0, 0.06] } else { [0.06, 1.0, 0.4] }, 0x5a3f33);
            let (wx, wz) = if dz != 0.0 { (0.88, 0.0) } else { (0.0, 0.88) };
            let pane = if wx != 0.0 { [0.05, 0.5, 0.6] } else { [0.6, 0.5, 0.05] };
            if home.is_some_and(|h| h.lit) { s.glow(x + wx, 0.6, z + wz, pane, 0xffd88a); } else { s.cube(x + wx, 0.6, z + wz, pane, 0x2f3a55); }
        }
        b'T' => { s.cube(x, 0.0, z, [0.22, 1.0, 0.22], 0x5b4636); s.plain(Mesh::Cyl, x, 0.8, z, [1.7, 0.8, 1.7], 0x2f5a45); s.plain(Mesh::Cone, x, 1.6, z, [1.4, 0.95, 1.4], 0x3f7556); }
        b'e' => s.cube(x, 0.0, z, [1.76, 0.5, 1.76], 0x3f6b50),
        b'f' => { s.cube(x, 0.0, z, [1.76, 0.18, 1.76], 0x4a7a57); for (dx, dz, c) in [(-0.5, 0.2, 0xff9cc8), (0.2, -0.4, 0xffe27a), (0.55, 0.4, 0xff9cc8), (-0.1, 0.5, 0xc8b4ff)] { s.cube(x + dx, 0.18, z + dz, [0.14, 0.22, 0.14], c); } }
        b'l' => furnish(s, "lamp", (tx, ty)),
        b't' => { s.cube(x, 0.0, z, [0.1, 0.6, 0.1], 0x6b4f3a); s.plain(Mesh::Cyl, x, 0.6, z, [1.0, 0.08, 1.0], 0xc9a27a); }
        b'b' => s.cube(x, 0.0, z, [1.4, 0.4, 0.7], 0x8a6a4a),
        b'F' => {
            s.cube(x, 0.0, z, [TILE, 0.4, TILE], 0x7d8aa6); s.put(Mesh::Box, x, 0.4, z, [1.5, 0.04, 1.5], 0x5fb4d8, 0.0, Paint::Water, 0.0, 0.0);
            if kind(-1, 0) == Some(b'F') && kind(0, -1) == Some(b'F') { s.glow(x - 1.0, 0.4, z - 1.0, [0.22, 1.5, 0.22], 0xbfe9f7); }
        }
        b'g' => { s.cube(x, 0.0, z, [1.76, 0.28, 1.76], 0x5f4b3c); for d in [-0.5, 0.0, 0.5] { s.plain(Mesh::Cone, x + d, 0.28, z, [0.35, 0.5, 0.35], 0x7fd08a); } }
        b'C' => { s.cube(x, 0.0, z, [TILE, 1.9, 1.76], 0x9b5f6c); s.glow(x, 0.7, z + 0.89, [0.9, 0.6, 0.05], 0xffd88a); for d in [-0.75, -0.25, 0.25, 0.75] { s.cube(x + d, 1.4, z + 1.1, [0.5, 0.12, 0.5], if ((d * 4.0) as i32 + 3) % 4 == 0 { 0xffe9d6 } else { 0xd9576a }); } }
        b'L' => { s.cube(x, 0.0, z, [1.76, 1.8, 1.76], 0x7a5f8a); for (d, c) in [(-0.4, 0xe4a55f), (0.1, 0x8fc7e0), (0.5, 0xd17c7c)] { s.glow(x + d, 0.7, z + 0.89, [0.25, 0.6, 0.05], c); } }
        b'W' => { s.cube(x, 0.0, z, [1.76, 1.6, 1.76], 0x5f6f86); for k in 0..4 { s.cube(x, 0.05 + k as f32 * 0.26, z + 0.89, [1.1, 0.22, 0.05], if k % 2 == 0 { 0x9aa6b8 } else { 0x6b7790 }); } }
        b'P' => { s.cube(x, 0.0, z, [1.76, 1.3, 1.76], 0x3f5f7a); s.glow(x, 0.4, z + 0.89, [0.3, 0.6, 0.05], 0xffe27a); }
        _ => {}
    }
}
/// Everything within `reach` tiles of `focus`.
pub fn build(scene: &Scene, focus: (f64, f64), reach: i32) -> Solids {
    let mut s = Solids::default();
    let (fx, fy) = (focus.0.floor() as i32, focus.1.floor() as i32);
    let near = |x: i32, y: i32, pad: i32| (x - fx).abs() <= reach + pad && (y - fy).abs() <= reach + pad;
    // Grass under everything, moved in whole wings.
    let ground = (((fx.div_euclid(SIZE)) * SIZE) as f32 * TILE, ((fy.div_euclid(SIZE)) * SIZE) as f32 * TILE);
    s.cube(ground.0, -1.6, ground.1, [900.0, 0.9, 900.0], 0x2c4636);
    if near(6, 6, 8) {
        for y in 0..geo::ATRIUM { for x in 0..geo::ATRIUM { deck(&mut s, (x, y), floor_color(x, y)); } }
        let (n, h) = (geo::ATRIUM as f32 * TILE, 26.0 * UNIT);
        for (x, z, size) in [(n / 2.0, -0.14, [n + 0.56, h, 0.28]), (-0.14, n / 2.0, [0.28, h, n + 0.56])] { s.cube(x, 0.0, z, size, 0x3a4770); s.cube(x, h, z, [size[0] + 0.06, 0.1, size[2] + 0.06], 0x8a96c4); }
        for i in 0..geo::ATRIUM { let at = (i as f32 + 0.5) * TILE;
            if !art::front_door('s', i) { s.cube(at, 0.0, n - 0.12, [TILE, 0.42, 0.24], 0x3a4770); s.cube(at, 0.42, n - 0.12, [TILE, 0.06, 0.28], 0x8a96c4); }
            if !art::front_door('e', i) { s.cube(n - 0.12, 0.0, at, [0.24, 0.42, TILE], 0x3a4770); s.cube(n - 0.12, 0.42, at, [0.28, 0.06, TILE], 0x8a96c4); } }
        for f in FIXTURES { fixture(&mut s, (f.0, f.1), f.2, f.3, f.4); }
        kiosk(&mut s);
        let (ax, az) = middle((11, 8));
        for d in [-0.85, 0.85] { s.cube(ax + 0.4, 0.0, az + d, [0.3, 2.4, 0.3], 0x2a3640); s.glow(ax + 0.24, 0.0, az + d, [0.05, 2.4, 0.08], 0x7990df); }
        s.cube(ax + 0.4, 2.4, az, [0.3, 0.35, 2.0], 0x2a3640); s.glow(ax + 0.24, 2.5, az, [0.05, 0.12, 1.9], 0x7990df);
        for (i, (_, at)) in HOUSING_SLOTS.iter().enumerate() { furnish(&mut s, &scene.rooms[i], *at); }
        for r in &geo::ROOMS { let (x, z) = middle(r.at); s.names.push(([x, 2.7, z], r.label.to_uppercase(), r.color)); }
    }
    let homes = homes(&scene.crew);
    let ((c0, c1), (r0, r1)) = (((fx - reach - 12).div_euclid(SIZE), (fx + reach - 12).div_euclid(SIZE)), ((fy - reach - 5).div_euclid(SIZE), (fy + reach - 5).div_euclid(SIZE)));
    for cy in r0..=r1 { for cx in c0..=c1 {
        if !geo::wing_exists(cx, cy) { continue; }
        let w = scene.world.wing(cx, cy);
        let (x0, y0) = tile_of(cx, cy, 0, 0);
        let built = scene.buildings.get(&(cx, cy)).filter(|b| !w.hub && !w.hood && look(&b.kind).is_some());
        for ly in 0..SIZE { for lx in 0..SIZE {
            let at = (x0 + lx, y0 + ly);
            let even = (at.0 + at.1) % 2 == 0;
            if w.hood {
                let k = hood::kind(at.0, at.1).unwrap_or(b',');
                let (p, q) = art::hood_ground(k);
                deck(&mut s, at, mix(if even { p } else { q }, DUSK, 0.1));
                if !hood::open(at.0, at.1) { let i = hood::HOMES.iter().position(|(h, _)| *h == at); hood_prop(&mut s, at, k, i.and_then(|i| homes[i].as_ref()), i.map_or(at, |i| hood::HOMES[i].1)); }
            } else if w.floored(lx, ly) {
                let gate = lx == 0 || ly == 0 || lx == SIZE - 1 || ly == SIZE - 1;
                let base = if even { w.theme.a } else { w.theme.b };
                deck(&mut s, at, mix(if gate { mix(base, GOLD, 0.45) } else { base }, DUSK, 0.15));
                if !w.open(lx, ly) && !(built.is_some() && geo::in_footprint(lx, ly)) { let (h, ink, kind) = wing_prop(at.0, at.1, w.theme.wall); fixture(&mut s, at, h as i32, mix(ink, 0xffffff, 0.12), kind); }
            }
        } }
        if w.hood { continue; }
        if !w.hub {
            let at = (x0 + NOOK.0, y0 + NOOK.1);
            let (x, z) = middle(at);
            for (dx, dz, size) in [(0.0, -0.64, [1.3, 0.04, 0.05]), (0.0, 0.64, [1.3, 0.04, 0.05]), (-0.64, 0.0, [0.05, 0.04, 1.3]), (0.64, 0.0, [0.05, 0.04, 1.3])] { s.glow(x + dx, 0.0, z + dz, size, GOLD); }
            if let Some(item) = scene.nooks.get(&(cx, cy)).filter(|i| *i != "empty") { furnish(&mut s, item, at); }
            if let Some(b) = built { building(&mut s, (cx, cy), b); }
        }
        let (x, z) = middle((x0 + 1, y0 + 1));
        s.names.push(([x, 1.6, z], if w.hub { "PASSAGE HUB".into() } else { format!("{} {cx},{cy}", w.theme.name).to_uppercase() }, w.theme.lamp));
    } }
    if near(4, 18, 8) {
        for (at, kind, top, side, per) in art::STOCK {
            let (x, z) = middle(at);
            let n = scene.stock.map_or(0, |v| art::stock_level(match kind { "rations" => v.rations, "power" => v.power, _ => v.parts }, per));
            for k in 0..n { let (dx, dz, y) = [(-0.4, -0.4, 0.0), (0.4, -0.4, 0.0), (-0.4, 0.4, 0.0), (0.0, 0.0, 0.5)][k as usize]; s.cube(x + dx, y, z + dz, [0.6, 0.5, 0.6], if k % 2 == 1 { side } else { top }); }
        }
        for (t, at, ink) in hood::SIGNS { s.names.push(([(at.0 as f32 + 0.5) * TILE, 2.6, (at.1 as f32 + 0.5) * TILE], t.into(), ink)); }
    }
    for (i, at) in crew_spots(&scene.crew) { if near(at.0, at.1, 0) { let (x, z) = middle(at); figure(&mut s, x, z, &scene.crew[i]); } }
    let (x, z) = middle(scene.selected);
    for (dx, dz, size) in [(0.0, -0.96, [TILE, 0.05, 0.08]), (0.0, 0.96, [TILE, 0.05, 0.08]), (-0.96, 0.0, [0.08, 0.05, TILE]), (0.96, 0.0, [0.08, 0.05, TILE])] { s.glow(x + dx, 0.01, z + dz, size, 0xffe7a8); }
    s
}
/// The unit solids of src/core/city/meshes.mjs: flat lists of triangles, counter-clockwise seen from outside.
pub fn unit(mesh: Mesh) -> Vec<[f32; 3]> {
    let h = 0.5f32;
    let mut v: Vec<[f32; 3]> = Vec::new();
    let quad = |v: &mut Vec<[f32; 3]>, a, b, c, d| v.extend([a, b, c, a, c, d]);
    let ring = |n: usize| -> Vec<(f32, f32)> { (0..n).map(|i| { let a = -(i as f64) / n as f64 * std::f64::consts::TAU; (((a.cos() * 5e5 + 0.5).floor() / 1e6) as f32, ((a.sin() * 5e5 + 0.5).floor() / 1e6) as f32) }).collect() };
    match mesh {
        Mesh::Box => {
            quad(&mut v, [-h, 0.0, h], [h, 0.0, h], [h, 1.0, h], [-h, 1.0, h]); quad(&mut v, [h, 0.0, -h], [-h, 0.0, -h], [-h, 1.0, -h], [h, 1.0, -h]);
            quad(&mut v, [h, 0.0, h], [h, 0.0, -h], [h, 1.0, -h], [h, 1.0, h]); quad(&mut v, [-h, 0.0, -h], [-h, 0.0, h], [-h, 1.0, h], [-h, 1.0, -h]);
            quad(&mut v, [-h, 1.0, h], [h, 1.0, h], [h, 1.0, -h], [-h, 1.0, -h]); quad(&mut v, [-h, 0.0, -h], [h, 0.0, -h], [h, 0.0, h], [-h, 0.0, h]);
        }
        Mesh::Wedge => {
            quad(&mut v, [-h, 0.0, h], [h, 0.0, h], [h, 1.0, 0.0], [-h, 1.0, 0.0]); quad(&mut v, [h, 0.0, -h], [-h, 0.0, -h], [-h, 1.0, 0.0], [h, 1.0, 0.0]);
            v.extend([[h, 0.0, h], [h, 0.0, -h], [h, 1.0, 0.0], [-h, 0.0, -h], [-h, 0.0, h], [-h, 1.0, 0.0]]);
            quad(&mut v, [-h, 0.0, -h], [h, 0.0, -h], [h, 0.0, h], [-h, 0.0, h]);
        }
        Mesh::Cyl => { let r = ring(8); for i in 0..8 { let ((ax, az), (bx, bz)) = (r[i], r[(i + 1) % 8]);
            quad(&mut v, [ax, 0.0, az], [bx, 0.0, bz], [bx, 1.0, bz], [ax, 1.0, az]);
            v.extend([[0.0, 1.0, 0.0], [ax, 1.0, az], [bx, 1.0, bz], [0.0, 0.0, 0.0], [bx, 0.0, bz], [ax, 0.0, az]]); } }
        Mesh::Cone => { let r = ring(6); for i in 0..6 { let ((ax, az), (bx, bz)) = (r[i], r[(i + 1) % 6]); v.extend([[ax, 0.0, az], [bx, 0.0, bz], [0.0, 1.0, 0.0], [0.0, 0.0, 0.0], [bx, 0.0, bz], [ax, 0.0, az]]); } }
    }
    v
}
