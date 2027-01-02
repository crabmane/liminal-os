//! The inside of a building: one room made of kit parts (src/core/city/interior.mjs), worked out from
//! the building alone. Room space: x from 0 to w (west to east), z from 0 to d (north to south); the way
//! in is the middle of the south wall. A room never opens anything by itself.
use crate::{data::{self, hypot, q}, districts::{district, FLOOR}, generate::Building, hash_text, kit::hits, looks::{look_of, opens_label}, types::opens_of, transit::Station, Rng};

pub const REACH: f64 = 2.2; // how near a point has to be to use it, in metres

/// Where a link leads. It runs nothing and opens nothing: it only moves the walker.
#[derive(Clone, Debug, PartialEq)]
pub enum To { Room(String), Roof(String), Passage(String), Under((i64, i64)), Platform((i64, i64)), Street((f64, f64)), Corridor(i64), Mall(i64) }
#[derive(Clone, Debug, PartialEq)]
pub struct Piece { pub part: &'static str, pub x: f64, pub z: f64, pub rot: i64, pub y: f64, /** The id of a piece the owner stood here. */ pub own: Option<String>, /** Already drawn by the street view. */ pub drawn: bool }
pub(crate) fn piece(part: &'static str, x: f64, z: f64, rot: i64, y: f64) -> Piece { Piece { part, x, z, rot, y, own: None, drawn: false } }
#[derive(Clone, Debug, PartialEq)]
pub struct Point { pub id: String, pub kind: &'static str, pub to: Option<To>, pub x: f64, pub z: f64, pub label: String, pub hidden: bool }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seat { pub x: f64, pub z: f64, pub rot: i64 }
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stand { pub x: f64, pub z: f64, pub yaw: f64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Room {
    pub id: String, pub kind: &'static str, pub name: String, pub w: f64, pub d: f64, pub h: f64, pub floor: &'static str, pub wall: &'static str, pub ceiling: &'static str,
    /** The part colours `$accent` and `$wall`. */ pub accent: &'static str, pub slot_wall: &'static str, pub parts: Vec<Piece>, pub points: Vec<Point>, pub seats: Vec<Seat>, pub spawn: Stand,
    /** Metres between the lit panels of its ceiling. */ pub lamp_step: f64, pub more: More,
}
/// What a room that belongs to no building's inside is, besides a room.
#[derive(Clone, Debug, Default, PartialEq)]
pub enum More {
    #[default] Plain,
    Under { block: (i64, i64) },
    Passage { building: String, partner: Option<String>, one_way: bool },
    Platform(Box<Station>),
    /** Fiction, and said to be wherever it is named. */ Corridor { n: i64 },
    Mall { n: i64, level: i64 },
}
pub fn room_kinds() -> impl Iterator<Item = &'static str> { data::map("rooms").keys().map(String::as_str) }
pub fn is_room(kind: &str) -> bool { data::map("rooms").contains_key(kind) }
/// Which room a building has. One that opens nothing is an empty unit; a street kiosk has no inside.
pub fn room_kind(b: &Building) -> Option<&'static str> {
    if b.style == "kiosk" { return None; }
    if let Some(own) = b.room.as_deref().and_then(|r| room_kinds().find(|k| *k == r)) { return Some(own); }
    if opens_of(b).is_none() { return Some("empty"); }
    Some(data::table("roomByType")[b.kind.as_str()].as_str().or_else(|| data::table("roomByStyle")[b.style.as_str()].as_str()).unwrap_or("lobby"))
}
fn even(v: i64, max: i64) -> i64 { ((v - 2) & !1).max(10).min(max) }

/// A room being laid out.
struct Lay { w: f64, d: f64, mid: f64, parts: Vec<Piece>, seats: Vec<Seat>, r: Rng }
impl Lay {
    fn add(&mut self, part: &'static str, x: f64, z: f64, rot: i64) { self.up(part, x, z, rot, 0.0); }
    fn up(&mut self, part: &'static str, x: f64, z: f64, rot: i64, y: f64) { self.parts.push(piece(part, x, z, rot, y)); }
    fn seat(&mut self, x: f64, z: f64, rot: i64) { self.seats.push(Seat { x, z, rot }); }
    fn odd(&mut self) -> bool { self.r.below(2) == 1 }
    /// Mirrored positions left and right of the middle aisle, stopping short of the side walls.
    fn sides(&self, first: f64, step: f64, half: f64, edge: f64) -> Vec<f64> {
        let (mut out, mut o) = (Vec::new(), first);
        while self.mid + o + half <= self.w - edge { out.extend([q(self.mid - o), q(self.mid + o)]); o = q(o + step); }
        out
    }
    fn rows(&self, first: f64, step: f64, last: f64) -> Vec<f64> { let (mut out, mut z) = (Vec::new(), first); while z <= self.d - last { out.push(z); z = q(z + step); } out }
    fn pair(&self, off: f64) -> [f64; 2] { [q(self.mid - off), q(self.mid + off)] }
    fn desks(&mut self, rows: &[f64]) {
        for &z in rows { for x in self.sides(3.0, 2.6, 0.8, 1.4) { self.add("desk", x, z, 0); self.up("terminal", x, q(z - 0.05), 0, 0.76); self.add("office_chair", x, q(z + 0.75), 2); self.seat(x, q(z + 0.75), 2); } }
    }
    fn furnish(&mut self, kind: &str) {
        let (w, d, mid) = (self.w, self.d, self.mid);
        match kind {
            "lobby" => {
                let wide = w >= 14.0;
                self.add(if wide { "reception_desk" } else { "counter" }, mid, 2.2, 0); self.up("terminal", mid, 2.2, 0, if wide { 1.15 } else { 1.05 }); self.up("wall_monitor", mid, 0.1, 0, 1.6);
                self.add("sofa", 1.6, d - 5.0, 3); self.add("sofa", w - 1.6, d - 5.0, 1); self.add("plant_pot", 1.0, 1.0, 0); self.add("floor_lamp", 1.0, d - 7.0, 0);
                if w >= 16.0 { self.add("elevator_cab", w - 2.0, 1.7, 0); } else { self.add("plant_pot", w - 1.0, 1.0, 0); }
                if self.odd() { self.add("vending_machine", w - 1.2, d - 0.7, 2); }
            }
            "office" => {
                self.add("console_desk", mid, 2.2, 0);
                self.desks(&self.rows(6.0, 3.0, 4.0));
                self.add("whiteboard", 0.5, 3.5, 3);
                for i in 0..3 { self.add("filing_cabinet", w - 0.5, 2.0 + i as f64, 1); }
                self.add("plant_pot", 1.0, d - 1.0, 0); if self.odd() { self.add("plant_pot", w - 1.0, d - 1.0, 0); }
            }
            "server_hall" => {
                self.add("console_desk", mid, 2.2, 0);
                for z in self.rows(6.0, 3.0, 3.5) { for x in self.sides(2.4, 0.9, 0.4, 0.6) { self.add("server_rack", x, z, 0); } }
            }
            "library" => {
                self.add("console_desk", mid, 2.2, 0);
                for (k, z) in self.rows(6.0, 2.5, 3.5).into_iter().enumerate() {
                    if k == 0 && w >= 14.0 { for x in self.pair(4.0) { self.add("reading_table", x, z, 0); self.seat(x, q(z + 1.1), 2); } continue; }
                    for x in self.sides(2.7, 2.05, 1.0, 0.5) { self.add("bookshelf", x, z, 0); }
                }
                self.add("plant_pot", 1.0, 1.0, 0); if self.odd() { self.add("floor_lamp", w - 1.0, 1.0, 0); }
            }
            "shop" => {
                self.add("counter", mid, 2.2, 0); self.up("terminal", mid, 2.2, 0, 1.05);
                for z in self.rows(4.5, 2.2, 3.0) { self.add("bookshelf", 0.4, z, 3); self.add("bookshelf", w - 0.4, z, 1); }
                if w >= 14.0 { for z in self.rows(7.0, 3.0, 4.0) { for x in self.pair(4.0) { self.add("counter", x, z, 0); } } }
                self.add("vending_machine", 1.6, d - 0.7, 2); if self.odd() { self.add("vending_machine", w - 1.6, d - 0.7, 2); }
            }
            "lab" => {
                self.add("console_desk", mid, 2.2, 0);
                let off = q(mid - 1.8).min(4.0);
                for z in self.rows(6.0, 3.0, 4.0) { for x in self.pair(off) { self.add("lab_bench", x, z, 0); self.seat(x, q(z + 0.95), 2); } }
                self.add("whiteboard", 0.5, 3.0, 3); self.add("plant_pot", w - 1.0, 1.0, 0);
            }
            "station" => {
                self.add("console_desk", mid, 2.2, 0); self.up("wall_monitor", mid, 0.1, 0, 1.7);
                for z in self.rows(6.0, 2.5, 4.0) { for x in self.pair(3.2) { self.add("bench", x, z, 2); self.seat(x, z, 2); } }
                self.add("vending_machine", w - 1.6, d - 0.7, 2); self.add("trash_bin", 1.0, d - 1.0, 0);
            }
            "home" => {
                self.add("desk", mid, 2.0, 0); self.up("terminal", mid, 1.95, 0, 0.76); self.add("office_chair", mid, 2.75, 2); self.seat(mid, 2.75, 2);
                self.add("bed", 1.2, 2.3, 0); self.add("sofa", w - 1.6, d - 5.0, 1); self.add("bookshelf", w - 0.4, 3.0, 1); self.add("plant_pot", 1.0, d - 1.0, 0);
                if self.odd() { self.add("floor_lamp", w - 1.0, d - 2.6, 0); }
            }
            "vault" => {
                self.add("console_desk", mid, 2.2, 0);
                for z in self.rows(6.0, 2.0, 3.5) { for x in self.sides(2.4, 1.0, 0.45, 0.6) { self.add("filing_cabinet", x, z, 0); } }
            }
            "arcade" => {
                self.add("counter", mid, 2.2, 0); self.up("terminal", mid, 2.2, 0, 1.05);
                for z in self.rows(4.0, 1.2, 3.0) { self.add("arcade_cabinet", 0.7, z, 3); self.add("arcade_cabinet", w - 0.7, z, 1); }
                if w >= 14.0 { self.add("sofa", q(mid - 4.0), d - 4.5, 0); }
                if self.odd() { self.add("vending_machine", w - 2.2, d - 0.7, 2); }
            }
            "studio" => {
                self.add("console_desk", mid, 2.2, 0); self.up("wall_monitor", mid, 0.1, 0, 1.7);
                let rows = self.rows(6.0, 3.0, 4.0);
                self.desks(&rows[..rows.len().min(2)]);
                self.add("whiteboard", 0.5, 3.5, 3); self.add("sofa", w - 1.6, d - 5.0, 1);
            }
            "hall" => {
                self.add("console_desk", mid, 2.2, 0); self.up("wall_monitor", mid, 0.1, 0, 1.7);
                for z in self.rows(6.0, 2.0, 3.5) { for x in self.sides(3.0, 2.6, 1.2, 0.6) { self.add("bench", x, z, 2); self.seat(x, z, 2); } }
            }
            _ => {}
        }
    }
}
/// What a room's small differences are drawn from: its building's id, or the key a building placed
/// from a template carries so that its room is the template's room.
pub fn room_key_of(b: &Building) -> String { b.room_key.clone().unwrap_or_else(|| format!("{:08x}", hash_text(&format!("room:{}", b.id)))) }
/// The room of a building, or nothing for one with no inside.
pub fn interior(b: &Building) -> Option<Room> {
    let kind = room_kind(b)?;
    let (look, opens) = (&data::table("rooms")[kind], opens_of(b));
    let (w, d) = (even(b.w, 24) as f64, even(b.d, 20) as f64);
    let mid = w / 2.0;
    let mut lay = Lay { w, d, mid, parts: vec![], seats: vec![], r: Rng::new(u32::from_str_radix(&room_key_of(b), 16).unwrap_or(0)) };
    lay.furnish(kind);
    lay.add("door_frame", mid, q(d - 0.2), 0);
    let point = |id: &str, kind, x, z, label: String| Point { id: id.into(), kind, to: None, x, z, label, hidden: false };
    let mut points = vec![point("exit", "exit", mid, q(d - 0.8), "Back to the street".into())];
    if let Some(o) = &opens { points.push(point("app", "app", mid, 4.2, format!("Open {}", opens_label(o)))); }
    // One cabinet of an arcade is played: the city's own game. It opens no app and changes nothing.
    if kind == "arcade" { points.push(point("game", "game", 2.2, 6.4, "Play Lamp Round (a game: it changes nothing)".into())); }
    Some(Room { id: b.id.clone(), kind, name: data::text(&look["name"]).into(), w, d, h: FLOOR as f64, floor: data::text(&look["floor"]), wall: data::text(&look["wall"]), ceiling: data::text(&look["ceiling"]),
        accent: district(&b.district_id).map_or("#999ea8", |d| d.color), slot_wall: look_of(&b.style).wall[(b.tint % 4) as usize], parts: lay.parts, points, seats: lay.seats, spawn: Stand { x: mid, z: q(d - 2.2), yaw: 0.0 }, lamp_step: 4.0, more: More::Plain })
}
/// A room as one number: every part, point and seat in order, by its place in whole centimetres.
pub fn room_digest(room: &Room) -> i64 {
    let cm = |v: f64| liminal_base::js::round(v * 100.0) as i64;
    let name = |s: &str| i64::from(hash_text(s) % 100_003);
    let parts = room.parts.iter().map(|p| cm(p.x) + 3 * cm(p.z) + 7 * p.rot + 11 * cm(p.y) + 13 * name(p.part));
    let points = room.points.iter().map(|p| cm(p.x) + 3 * cm(p.z) + 17 * name(&p.id));
    let seats = room.seats.iter().map(|s| cm(s.x) + 3 * cm(s.z) + 7 * s.rot);
    parts.chain(points).chain(seats).fold(7, |h, v| (h * 31 + v) % 2_147_483_647)
}
/// The walker's radius indoors.
pub const WALKER: f64 = 0.45;
/// Whether a circle of radius r at (x, z) touches a wall or a standing part of the room.
pub fn room_solid(room: &Room, x: f64, z: f64, r: f64) -> bool {
    x - r < 0.0 || x + r > room.w || z - r < 0.0 || z + r > room.d || room.parts.iter().any(|p| p.y == 0.0 && hits(p.part, (p.x, p.z), p.rot, (x, z), r))
}
/// The nearest of some points within reach of (x, z). Of two as near, the later.
pub fn nearest(points: &[Point], x: f64, z: f64, reach: f64) -> Option<&Point> {
    points.iter().fold((None, reach), |best, p| { let far = hypot(&[p.x - x, p.z - z]); if far <= best.1 { (Some(p), far) } else { best } }).0
}
