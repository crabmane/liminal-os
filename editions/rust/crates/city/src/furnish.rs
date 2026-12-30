//! A room as its owner furnished it (src/core/city/furnish.mjs): generated pieces taken out, pieces of
//! the kit stood in. Two things never change, whatever is asked: a door, and the chair or bench an
//! agent's seat is on. The way in, every door, the terminal and every seat stay in reach on foot.
use crate::{data::hypot, interior::{piece, Piece, Room, WALKER}, kit::{collide, hits, part}, schema::RoomEdit};
use liminal_base::js::{num_text, round};
use std::collections::{HashSet, VecDeque};

const POINT_REACH: f64 = 1.2; // how near the walker has to get to the terminal
const DOOR_REACH: f64 = 0.5; // and to a door: the walker stands in it
const SEAT_REACH: f64 = 1.1;

/// The name a generated piece goes by in the saved city: its part and where it stands.
pub fn part_key(p: &Piece) -> String { format!("{}@{},{}", p.part, num_text(p.x), num_text(p.z)) }
/// Why a generated piece stays whatever the owner asks.
pub fn fixed_piece(room: &Room, p: &Piece) -> Option<&'static str> {
    if p.own.is_some() { return None; }
    if p.part == "door_frame" { return Some("door"); }
    (p.y == 0.0 && room.seats.iter().any(|s| hypot(&[s.x - p.x, s.z - p.z]) < 0.3)).then_some("seat")
}
/// The room with an owner's changes laid over it.
pub fn furnish(mut room: Room, edit: Option<&RoomEdit>) -> Room {
    let Some(edit) = edit else { return room };
    let (taken, kept): (Vec<Piece>, Vec<Piece>) = room.parts.iter().cloned().partition(|p| edit.removed.contains(&part_key(p)) && fixed_piece(&room, p).is_none());
    // What stood on a piece that was taken out goes with it: the terminal on a desk.
    room.parts = kept.into_iter().filter(|p| !(p.y > 0.0 && taken.iter().any(|t| t.y == 0.0 && hits(t.part, (t.x, t.z), t.rot, (p.x, p.z), 0.0)))).collect();
    room.parts.extend(edit.added.iter().map(|f| Piece { own: Some(f.id.clone()), ..piece(f.part, f.x, f.z, f.rot, 0.0) }));
    room
}
/// A piece as an owner can act on it. `at` is what the store takes: the id of a piece the owner placed,
/// or the key of a generated one.
#[derive(Clone, Debug, PartialEq)]
pub struct Listed { pub at: String, pub part: &'static str, pub name: &'static str, pub x: f64, pub z: f64, pub rot: i64, pub own: bool, pub raised: bool, pub fixed: Option<&'static str> }
pub fn room_pieces(room: &Room) -> Vec<Listed> {
    room.parts.iter().map(|p| Listed { at: p.own.clone().unwrap_or_else(|| part_key(p)), part: p.part, name: part(p.part).map_or(p.part, |k| k.name), x: p.x, z: p.z, rot: p.rot, own: p.own.is_some(), raised: p.y > 0.0, fixed: fixed_piece(room, p) }).collect()
}
/// The footprint of a piece on the floor: boxes x0, z0, x1, z1, or a circle x, z, r for a round part.
enum Foot { Boxes(Vec<[f64; 4]>), Round([f64; 3]) }
fn footprint(p: &Piece) -> Foot {
    match part(p.part).and_then(|k| k.round) { Some(r) => Foot::Round([p.x, p.z, r]), None => Foot::Boxes(collide(p.part, p.x, p.z, p.rot).iter().map(|b| [b[0], b[1], b[2], b[3]]).collect()) }
}
fn bound(p: &Piece) -> Vec<[f64; 4]> { match footprint(p) { Foot::Boxes(b) => b, Foot::Round([x, z, r]) => vec![[x - r, z - r, x + r, z + r]] } }

/// What a walker who comes in by the street door can get to: the ids of points, and which seats.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reach { pub entry: bool, pub points: HashSet<String>, pub seats: HashSet<usize>, pub cells: usize }
/// A flood over a grid of 0.3 metres, with the walker's own width.
pub fn room_reach(room: &Room) -> Reach {
    const STEP: f64 = 0.3;
    let (mut boxes, mut rounds, r) = (Vec::new(), Vec::new(), WALKER);
    for p in room.parts.iter().filter(|p| p.y == 0.0) { match footprint(p) { Foot::Boxes(b) => boxes.extend(b), Foot::Round(c) => rounds.push(c) } }
    let solid = |x: f64, z: f64| x - r < 0.0 || x + r > room.w || z - r < 0.0 || z + r > room.d
        || boxes.iter().any(|b| x + r > b[0] && x - r < b[2] && z + r > b[1] && z - r < b[3]) || rounds.iter().any(|&[cx, cz, cr]| (x - cx) * (x - cx) + (z - cz) * (z - cz) < (cr + r) * (cr + r));
    let mut out = Reach::default();
    if solid(room.spawn.x, room.spawn.z) { return out; }
    out.entry = true;
    let start = (round(room.spawn.x / STEP) as i32, round(room.spawn.z / STEP) as i32);
    let (mut seen, mut queue) = (HashSet::from([start]), VecDeque::from([start]));
    while let Some((i, j)) = queue.pop_front() {
        out.cells += 1;
        let (x, z) = (f64::from(i) * STEP, f64::from(j) * STEP);
        for p in &room.points { if hypot(&[p.x - x, p.z - z]) <= if p.kind == "app" { POINT_REACH } else { DOOR_REACH } && !out.points.contains(&p.id) { out.points.insert(p.id.clone()); } }
        out.seats.extend(room.seats.iter().enumerate().filter(|(_, s)| hypot(&[s.x - x, s.z - z]) <= SEAT_REACH).map(|(at, _)| at));
        for (a, b) in [(i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)] { if a >= 0 && b >= 0 && !seen.contains(&(a, b)) && !solid(f64::from(a) * STEP, f64::from(b) * STEP) { seen.insert((a, b)); queue.push_back((a, b)); } }
    }
    out
}
/// A furnished room that can no longer be used is refused in words. `plain` is the same room as it was
/// generated; whatever could be reached in it has to be reached still.
pub fn check_furnished(plain: &Room, room: &Room) -> Result<(), String> {
    let (was, now) = (room_reach(plain), room_reach(room));
    if was.entry && !now.entry { return Err("That would stand in the doorway. The way in stays clear.".into()); }
    if let Some(cut) = room.points.iter().find(|p| was.points.contains(&p.id) && !now.points.contains(&p.id)) { return Err(format!("That would block the way to “{}”. Every door and the terminal stay in reach.", cut.label)); }
    if !was.seats.is_subset(&now.seats) { return Err("That would block the way to a seat. Every seat stays in reach.".into()); }
    Ok(())
}
/// Whether a piece fits where the owner wants it: inside the walls, and on free floor. `others` are the
/// room's parts without the piece itself.
pub fn check_piece<'a>(room: &Room, p: &Piece, others: impl IntoIterator<Item = &'a Piece>) -> Result<(), String> {
    const EPS: f64 = 0.02;
    let mine = bound(p);
    if !mine.iter().all(|b| b[0] >= -EPS && b[1] >= -EPS && b[2] <= room.w + EPS && b[3] <= room.d + EPS) { return Err("That would stand in a wall. A piece of furniture stays inside the room.".into()); }
    let touch = |a: &[f64; 4], b: &[f64; 4]| a[0] < b[2] - EPS && b[0] < a[2] - EPS && a[1] < b[3] - EPS && b[1] < a[3] - EPS;
    match others.into_iter().find(|o| o.y == 0.0 && bound(o).iter().any(|b| mine.iter().any(|a| touch(a, b)))) {
        Some(o) => Err(format!("{} already stands there.", part(o.part).map_or("Something", |k| k.name))),
        None => Ok(()),
    }
}
