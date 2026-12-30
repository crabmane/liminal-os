//! The depths of the Forgotten District (src/core/city/depths.mjs). Fiction, and said to be wherever it
//! is named: a corridor that goes on, and now and then a door onto a level of a mall that is on no plan.
//! Nothing here is saved, reads the app's records or opens an app.
use crate::{data::q, hash_text, interior::{piece, More, Piece, Point, Room, Stand, To}, mixed, Rng};

pub const DEPTHS_DOOR: &str = "forgotten.abandoned-tower"; // the building whose room has the first door
pub const DEPTHS_LIMIT: i64 = 100_000; // further than anyone walks
const ACCENT: &str = "#8a8f9c";
fn salted(seed: &str, salt: &str, n: i64) -> u32 { mixed(hash_text(&format!("{seed}:{salt}")), &[n]) }
fn link(id: &str, to: To, x: f64, z: f64, label: &str) -> Point { Point { id: id.into(), kind: "link", to: Some(to), x, z, label: label.into(), hidden: false } }
pub fn valid_stretch(n: i64) -> bool { (0..=DEPTHS_LIMIT).contains(&n) }
/// About one stretch in three has a door onto a mall level, never the first.
pub fn has_mall_door(seed: &str, n: i64) -> bool { valid_stretch(n) && n > 0 && salted(seed, "depths", n).is_multiple_of(3) }

/// Stretch n of the corridor. The near door (z = d) leads back, the far one on.
pub fn corridor_of(seed: &str, n: i64) -> Option<Room> {
    if !valid_stretch(n) { return None; }
    let (w, d, wall) = (5.0, 36.0, "#55514a");
    let (mid, mut r) = (w / 2.0, Rng::new(salted(seed, "corridor", n)));
    let mut parts: Vec<Piece> = vec![piece("door_frame", mid, q(d - 0.2), 0, 0.0), piece("door_frame", mid, 0.2, 0, 0.0)];
    let mut points = vec![if n == 0 { link("back", To::Room(DEPTHS_DOOR.into()), mid, d - 1.0, "Back up into the Abandoned Tower") } else { link("back", To::Corridor(n - 1), mid, d - 1.0, "The door you came through") }];
    if n < DEPTHS_LIMIT { points.push(link("on", To::Corridor(n + 1), mid, 1.0, "The door at the far end")); }
    if has_mall_door(seed, n) { parts.push(piece("door_frame", q(w - 0.2), q(d / 2.0), 1, 0.0)); points.push(link("mall", To::Mall(n), w - 1.0, q(d / 2.0), "A door with a floor number that is on no plan")); }
    // What was left standing along the walls: never in the middle, never by a door.
    const LEFT: [&str; 6] = ["filing_cabinet", "floor_lamp", "plant_pot", "vending_machine", "trash_bin", "bookshelf"];
    for z in (5..=31).step_by(3).map(f64::from) {
        if (z - d / 2.0).abs() < 2.5 || r.below(3) != 0 { continue; }
        let west = r.below(2) == 0;
        parts.push(piece(LEFT[r.below(LEFT.len())], if west { 0.5 } else { q(w - 0.5) }, z, if west { 3 } else { 1 }, 0.0));
    }
    Some(Room { id: format!("corridor:{n}"), kind: "corridor", name: format!("The long corridor · stretch {} (fiction)", n + 1), w, d, h: 3.0, floor: "#26272b", wall, ceiling: "#2a2a2d", accent: ACCENT, slot_wall: wall, parts, points, seats: vec![],
        spawn: Stand { x: mid, z: q(d - 2.2), yaw: 0.0 }, lamp_step: 8.0, more: More::Corridor { n } })
}
/// The mall level behind the side door of stretch n: shut shop fronts, a dry fountain, one door back.
pub fn mall_level_of(seed: &str, n: i64) -> Option<Room> {
    if !has_mall_door(seed, n) { return None; }
    let (w, d, wall) = (22.0, 26.0, "#6b665c");
    let (mid, mut r, level) = (w / 2.0, Rng::new(salted(seed, "mall", n)), 3 + i64::from(salted(seed, "level", n) % 38));
    let mut parts = Vec::new();
    let mut add = |part, x, z, rot| parts.push(piece(part, x, z, rot, 0.0));
    add("door_frame", 0.2, q(d / 2.0), 1); add("fountain", mid, q(d / 2.0), 0);
    for (x, z, rot) in [(mid, q(d / 2.0 - 5.0), 0), (mid, q(d / 2.0 + 5.0), 2), (q(mid - 5.5), q(d / 2.0 + 3.0), 1), (q(mid + 5.5), q(d / 2.0), 3)] { add("bench", x, z, rot); }
    // Shop fronts along the north and the south wall: a counter each, shelves behind some.
    for x in (3..=19).step_by(4).map(f64::from) {
        for (z, shelf, rot) in [(2.6, 0.5, 0), (q(d - 2.6), q(d - 0.5), 2)] { add("counter", x, z, rot); if r.below(3) != 0 { add("bookshelf", x, shelf, rot); } }
    }
    add("stairs", q(w - 2.0), q(d / 2.0 + 5.0), 0); add("vending_machine", q(w - 0.7), 7.0, 1); if r.below(2) != 0 { add("vending_machine", q(w - 0.7), 9.0, 1); }
    add("planter", 1.2, q(d - 5.0), 0); add("planter", 1.2, 5.0, 0); add("trash_bin", q(mid + 3.0), q(d / 2.0 - 3.0), 0);
    Some(Room { id: format!("mall:{n}"), kind: "mall", name: format!("Level {level}½ · a mall on no plan (fiction)"), w, d, h: 4.4, floor: "#3a3632", wall, ceiling: "#33312e", accent: ACCENT, slot_wall: wall, parts,
        points: vec![link("back", To::Corridor(n), 1.0, q(d / 2.0), "Back to the corridor")], seats: vec![], spawn: Stand { x: 2.2, z: q(d / 2.0), yaw: std::f64::consts::FRAC_PI_2 }, lamp_step: 6.0, more: More::Mall { n, level } })
}
