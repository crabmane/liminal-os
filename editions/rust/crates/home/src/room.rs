//! A saved room (`liminal_core::home`) read once into plain fields, so that drawing it and walking about
//! in it look nothing up by name. The rules stay in the core; a change is asked of it, never made here.
use crate::pieces::PIECES;
use liminal_base::{Fail, Res, Value};
use liminal_core::home::{self, catalog::{self, Part, Sits}};

/// The four unit solids of the city's renderer, in its order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mesh { Box = 0, Wedge = 1, Cyl = 2, Cone = 3 }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { Plain, /** Lit while the piece is on. */ Glow, Water }
/// A solid of a piece: its shape, `[x, y, z, sx, sy, sz]`, a colour or a slot such as `$a`, and its kind.
pub type Solid = (Mesh, [f64; 6], &'static str, Kind);
/// How a piece of the catalogue is drawn and used. `text`, `picture` and `pane` are faces that look
/// south: `[x, y, z, w, h]`, x and y their lower middle. `light` is `[x, y, z, reach, strength]`.
#[derive(Debug)]
pub struct Piece {
    pub id: &'static str, pub group: &'static str, pub find: &'static str, /** What the owner can do with it, or nothing. */ pub does: &'static str, pub seat: Option<[f64; 3]>, pub light: Option<[f64; 5]>,
    pub text: Option<[f64; 5]>, pub picture: Option<[f64; 5]>, pub pane: Option<[f64; 5]>, pub solids: &'static [Solid],
}
pub fn piece(id: &str) -> Option<&'static Piece> { PIECES.iter().find(|p| p.id == id) }
pub struct Mood { pub id: &'static str, pub name: &'static str, /** How bright it is before any lamp. */ pub base: f64, pub tint: u32 }
/// A program of the PC: its name, what it is for, the size of its window and a 16 by 16 picture.
pub struct Program { pub id: &'static str, pub name: &'static str, pub about: &'static str, pub size: (f32, f32), pub icon: &'static str }

pub fn hex(s: &str) -> u32 { u32::from_str_radix(s.trim_start_matches('#'), 16).unwrap_or(0x888888) }
pub fn bytes(c: u32) -> [f64; 3] { [c >> 16 & 255, c >> 8 & 255, c & 255].map(f64::from) }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Size { pub w: f64, pub d: f64, pub h: f64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Face { pub id: String, pub a: u32, pub b: u32 }
#[derive(Clone, Debug, PartialEq)]
pub struct Me { pub skin: u32, pub hair: u32, pub top: u32, pub bottom: u32, pub hat: String, pub hat_color: u32 }
#[derive(Clone)]
pub struct Thing { pub id: String, pub part: &'static Part, pub piece: &'static Piece, pub x: f64, pub z: f64, /** Its own height, for a thing on a wall. */ pub y: f64, pub rot: u8, pub on: bool, pub colors: Vec<(String, u32)>, pub text: String, pub pic: Option<String> }
#[derive(Clone)]
pub struct Room { pub name: String, pub size: Size, pub wall: Face, pub floor: Face, pub trim: u32, pub ceiling: u32, pub mood: String, pub view: String, pub me: Me, pub things: Vec<Thing> }
/// How high a thing stands, and what it rests on.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Level { pub y: f64, pub under: Option<usize> }

pub fn turned(x: f64, z: f64, q: u8) -> (f64, f64) { match q % 4 { 0 => (x, z), 1 => (-z, x), 2 => (-x, -z), _ => (z, -x) } }
/// Half a piece's width and depth on the floor, turned.
pub fn halves(p: &Part, rot: u8) -> (f64, f64) { let (a, b) = (p.size[0] / 2.0, p.size[2] / 2.0); if rot % 2 == 1 { (b, a) } else { (a, b) } }

fn word(v: &Value, k: &str) -> String { v[k].as_str().unwrap_or("").to_owned() }
fn ink(v: &Value, k: &str) -> u32 { hex(v[k].as_str().unwrap_or("")) }
fn num(v: &Value, k: &str) -> f64 { v[k].as_f64().unwrap_or(0.0) }
impl Thing {
    /// A thing of a room, or one in the hand, which has no number yet.
    pub fn read(v: &Value) -> Res<Self> {
        let id = v["part"].as_str().unwrap_or("");
        let (Some(part), Some(piece)) = (catalog::find(id), piece(id)) else { return Err(Fail::new("There is no such thing in the catalogue.")) };
        Ok(Self { id: word(v, "id"), part, piece, x: num(v, "x"), z: num(v, "z"), y: num(v, "y"), rot: v["rot"].as_i64().unwrap_or(0).rem_euclid(4) as u8, on: v["on"].as_bool().or(part.switch).unwrap_or(true),
            colors: v["c"].as_object().into_iter().flatten().map(|(k, v)| (k.clone(), hex(v.as_str().unwrap_or("")))).collect(), text: word(v, "text"), pic: v["pic"].as_str().map(str::to_owned) })
    }
    /// A point of the thing, in its own metres, as a point of the room.
    pub fn spot(&self, x: f64, z: f64) -> (f64, f64) { let (a, b) = turned(x, z, self.rot); (self.x + a, self.z + b) }
    pub fn footprint(&self) -> [f64; 4] { let (hx, hz) = halves(self.part, self.rot); [self.x - hx, self.z - hz, self.x + hx, self.z + hz] }
    pub fn color(&self, slot: &str) -> u32 {
        if !slot.starts_with('$') { return hex(slot); }
        self.colors.iter().find(|c| c.0 == slot).map(|c| c.1).or_else(|| self.part.colors.iter().find(|c| c.0 == slot).map(|c| hex(c.1))).unwrap_or(0x888888)
    }
    pub fn feet(&self) -> Vec<[f64; 4]> { if self.part.feet.is_empty() { vec![[0.0, 0.0, self.part.size[0], self.part.size[2]]] } else { self.part.feet.to_vec() } }
    fn edges(&self, x: f64, z: f64, w: f64, d: f64) -> [f64; 4] {
        let (cx, cz) = self.spot(x, z);
        let (a, b) = if self.rot % 2 == 1 { (d / 2.0, w / 2.0) } else { (w / 2.0, d / 2.0) };
        [cx - a, cz - b, cx + a, cz + b]
    }
    pub fn does(&self) -> &'static str { self.piece.does }
}
impl Room {
    /// Reads a room that the core has checked.
    pub fn read(v: &Value) -> Res<Self> {
        let face = |v: &Value| Face { id: word(v, "id"), a: ink(v, "a"), b: ink(v, "b") };
        let (s, f, m) = (&v["size"], &v["finish"], &v["me"]);
        Ok(Self { name: word(v, "name"), size: Size { w: num(s, "w"), d: num(s, "d"), h: num(s, "h") }, wall: face(&f["wall"]), floor: face(&f["floor"]), trim: ink(f, "trim"), ceiling: ink(f, "ceiling"), mood: word(v, "mood"), view: word(v, "view"),
            me: Me { skin: ink(m, "skin"), hair: ink(m, "hair"), top: ink(m, "top"), bottom: ink(m, "bottom"), hat: word(m, "hat"), hat_color: ink(m, "hatColor") }, things: v["things"].as_array().into_iter().flatten().map(Thing::read).collect::<Res<_>>()? })
    }
    pub fn at(&self, id: &str) -> Option<usize> { self.things.iter().position(|t| t.id == id) }
    pub fn thing(&self, id: &str) -> Option<&Thing> { self.things.iter().find(|t| t.id == id) }
    /// The same room with one more thing in it: the one in the hand.
    pub fn with(&self, ghost: Option<&Thing>) -> std::borrow::Cow<'_, Self> {
        match ghost { None => std::borrow::Cow::Borrowed(self), Some(g) => { let mut r = self.clone(); r.things.push(Thing { id: "ghost".into(), ..g.clone() }); std::borrow::Cow::Owned(r) } }
    }
    /// How high each thing stands, in the order of the things (`liminal_core::home::levels`).
    pub fn levels(&self) -> Vec<Level> {
        let mut out = vec![Level::default(); self.things.len()];
        let mut tops: Vec<([f64; 4], f64, usize)> = vec![];
        for small in [false, true] {
            for (i, t) in self.things.iter().enumerate().filter(|(_, t)| (t.part.sits == Sits::Top) == small) {
                let mut l = Level { y: match t.part.sits { Sits::Wall => t.y, Sits::Ceiling => self.size.h - t.part.size[1], _ => 0.0 }, under: None };
                if small { for ([x0, z0, x1, z1], h, on) in &tops { if t.x >= *x0 && t.x <= *x1 && t.z >= *z0 && t.z <= *z1 && *h > l.y && h + 0.05 < self.size.h { l = Level { y: *h, under: Some(*on) }; } } }
                for [ox, oz, w, d, h] in t.part.tops { tops.push((t.edges(*ox, *oz, *w, *d), l.y + h, i)); }
                out[i] = l;
            }
        }
        out
    }
    /// What someone `r` metres round would stand in: a wall, a thing, or nothing. Things in `past` do not count.
    pub fn blocked(&self, x: f64, z: f64, r: f64, past: &[usize]) -> Option<Block> {
        if x - r < 0.0 || z - r < 0.0 || x + r > self.size.w || z + r > self.size.d { return Some(Block::Wall); }
        for (i, t) in self.things.iter().enumerate() {
            if !t.part.blocks() || past.contains(&i) { continue; }
            let whole = [[0.0, 0.0, t.part.size[0], t.part.size[2]]];
            for [ox, oz, w, d] in if t.part.feet.is_empty() { &whole } else { t.part.feet } {
                let [x0, z0, x1, z1] = t.edges(*ox, *oz, *w, *d);
                if x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1 { return Some(Block::Thing(i)); }
            }
        }
        None
    }
    pub fn free(&self, x: f64, z: f64, past: &[usize]) -> bool { self.blocked(x, z, home::WALKER, past).is_none() }
    /// The things someone already stands in. They do not hold them: a sofa put down on top of you is walked out of.
    pub fn stuck_in(&self, x: f64, z: f64) -> Vec<usize> {
        let mut out = vec![];
        while out.len() < 12 { match self.blocked(x, z, home::WALKER, &out) { Some(Block::Thing(i)) => out.push(i), _ => break } }
        out
    }
    /// The nearest place to one where someone can stand.
    pub fn free_near(&self, x: f64, z: f64) -> (f64, f64) {
        for ring in 0..=24 {
            let r = f64::from(ring) * 0.25;
            for a in 0..if ring > 0 { 16 } else { 1 } { let a = f64::from(a) / 8.0 * std::f64::consts::PI; let (px, pz) = (x + a.cos() * r, z + a.sin() * r); if self.free(px, pz, &[]) { return (px, pz); } }
        }
        (x, z)
    }
    /// The way over the floor to a place, or to the nearest one that can be reached: steps of a quarter metre.
    pub fn route(&self, (mx, mz): (f64, f64), x: f64, z: f64) -> Vec<(f64, f64)> {
        const G: f64 = 0.25;
        let past = self.stuck_in(mx, mz);
        let wide = (self.size.w / G + 0.5).floor() as i32;
        let place = |(i, j): (i32, i32)| (f64::from(i) * G, f64::from(j) * G);
        let from = ((mx / G + 0.5).floor() as i32, (mz / G + 0.5).floor() as i32);
        let mut came = std::collections::HashMap::from([(from, None)]);
        let (mut line, mut n) = (vec![from], 0);
        let (mut best, mut near) = (from, f64::INFINITY);
        let free = |i: i32, j: i32| { let (x, z) = place((i, j)); self.free(x, z, &past) };
        while n < line.len() && n < 4000 {
            let (i, j) = line[n]; n += 1;
            let (px, pz) = place((i, j));
            let far = (px - x).hypot(pz - z);
            if far < near { near = far; best = (i, j); if far < G * 0.75 { break; } }
            for (a, b) in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)] {
                let to = (i + a, j + b);
                if to.0 < 0 || to.1 < 0 || to.0 > wide || came.contains_key(&to) || !free(to.0, to.1) || (a != 0 && b != 0 && (!free(to.0, j) || !free(i, to.1))) { continue; }
                came.insert(to, Some((i, j))); line.push(to);
            }
        }
        let mut out = vec![];
        let mut at = best;
        while let Some(Some(before)) = came.get(&at) { out.insert(0, place(at)); at = *before; }
        if near < G && self.free(x, z, &past) { if let Some(l) = out.last_mut() { *l = (x, z); } }
        out
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Block { Wall, Thing(usize) }
/// A picture of the owner's own: a square of dots.
#[derive(Clone, Debug, PartialEq)]
pub struct Album { pub id: String, pub name: String, pub side: usize, pub dots: String }
impl Album { pub fn read(v: &Value) -> Self { Self { id: word(v, "id"), name: word(v, "name"), side: v["side"].as_u64().unwrap_or(16) as usize, dots: word(v, "dots") } } }
