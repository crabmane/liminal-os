//! The modular kit: low-poly parts, where their solids stand and what they stop (src/core/city/kit.mjs).
use crate::data;
use std::sync::OnceLock;

/// A unit solid of a part: the centre of its base, its size, a palette name or a "$slot", and what it is.
pub struct Solid { pub mesh: &'static str, pub at: [f64; 3], pub size: [f64; 3], pub colour: &'static str, pub kind: Option<&'static str> }
pub struct Part {
    pub id: &'static str, pub category: &'static str, pub name: &'static str, pub size: [f64; 3], pub solids: Vec<Solid>, pub collision: Vec<[f64; 6]>,
    pub seat: Option<[f64; 3]>, pub what: Option<&'static str>, pub round: Option<f64>, pub on_road: bool,
}
pub fn kit() -> &'static [Part] {
    static KIT: OnceLock<Vec<Part>> = OnceLock::new();
    KIT.get_or_init(|| data::rows("kit").iter().map(|p| Part {
        id: data::text(&p["id"]), category: data::text(&p["category"]), name: data::text(&p["name"]), size: data::reals(&p["size"]),
        solids: p["solids"].as_array().into_iter().flatten().map(|s| { let n: [f64; 7] = data::reals(s); Solid { mesh: data::text(&s[0]), at: [n[1], n[2], n[3]], size: [n[4], n[5], n[6]], colour: data::text(&s[7]), kind: s[8].as_str() } }).collect(),
        collision: p["collision"].as_array().into_iter().flatten().map(data::reals).collect(),
        seat: p["seat"].is_array().then(|| data::reals(&p["seat"])), what: p["use"].as_str(), round: p["round"].as_f64(), on_road: p["on"] == "road",
    }).collect())
}
pub fn part(id: &str) -> Option<&'static Part> { kit().iter().find(|p| p.id == id) }
/// The colour a "$slot" has when the placer names none.
pub fn slot_default(slot: &str) -> Option<&'static str> { data::table("slots")[slot].as_str() }

/// Quarter turns match a building's door side: 0 faces south (+z), 1 west, 2 north, 3 east.
fn turn(x: f64, z: f64, q: i64) -> (f64, f64) { match q { 0 => (x, z), 1 => (-z, x), 2 => (-x, -z), _ => (z, -x) } }

/// A solid in the world. A wedge keeps its ridge direction through `turn`, which the drawer applies.
#[derive(Clone, Debug, PartialEq)]
pub struct Placed<C> { pub mesh: &'static str, pub at: [f64; 3], pub size: [f64; 3], pub colour: C, pub kind: Option<&'static str>, pub turn: i64 }
/// A part turned by quarter turns and moved to a place, or nothing for a part nobody knows. `colour`
/// answers for a palette name or a "$slot".
pub fn place<C>(id: &str, at: [f64; 3], quarter: i64, colour: impl Fn(&'static str) -> C) -> Vec<Placed<C>> {
    let q = quarter.rem_euclid(4);
    part(id).into_iter().flat_map(|p| &p.solids).map(|s| {
        let (rx, rz) = turn(s.at[0], s.at[2], q);
        let wedge = s.mesh == "wedge";
        let size = if q % 2 == 1 && !wedge { [s.size[2], s.size[1], s.size[0]] } else { s.size };
        Placed { mesh: s.mesh, at: [at[0] + rx, at[1] + s.at[1], at[2] + rz], size, colour: colour(s.colour), kind: s.kind, turn: if wedge { q } else { 0 } }
    }).collect()
}
/// The colour of `place` as text: the placer's slots, then the defaults; the city's palette for the rest.
pub fn hex_colour(name: &'static str, slots: &[(&str, &'static str)]) -> &'static str {
    if name.starts_with('$') { slots.iter().find(|s| s.0 == name).map(|s| s.1).or_else(|| slot_default(name)).unwrap_or(name) } else { data::table("palette")[name].as_str().unwrap_or(name) }
}
/// The part's collision boxes in the world: x0, z0, x1, z1, height.
pub fn collide(id: &str, x: f64, z: f64, quarter: i64) -> Vec<[f64; 5]> {
    let q = quarter.rem_euclid(4);
    part(id).into_iter().flat_map(|p| &p.collision).map(|&[ox, _, oz, sx, sy, sz]| {
        let ((rx, rz), (w, d)) = (turn(ox, oz, q), if q % 2 == 1 { (sz, sx) } else { (sx, sz) });
        [x + rx - w / 2.0, z + rz - d / 2.0, x + rx + w / 2.0, z + rz + d / 2.0, sy]
    }).collect()
}
/// Whether a circle of radius r at (x, z) touches the part standing at (px, pz).
pub fn hits(id: &str, (px, pz): (f64, f64), quarter: i64, (x, z): (f64, f64), r: f64) -> bool {
    match part(id).and_then(|p| p.round) {
        Some(round) => (x - px) * (x - px) + (z - pz) * (z - pz) < (round + r) * (round + r),
        None => collide(id, px, pz, quarter).iter().any(|b| x + r > b[0] && x - r < b[2] && z + r > b[1] && z - r < b[3]),
    }
}
