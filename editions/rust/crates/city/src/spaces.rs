//! Below, above and between (src/core/city/spaces.mjs): the service level under a block, the roof of a
//! building, unmarked passages, the subway platforms, and a room with the doors that lead to them.
//! All of it is worked out from the seed, the edits and a building; nothing is stored. A link runs
//! nothing and opens nothing: it only moves the walker.
use crate::{data::{hypot, q}, depths::{corridor_of, mall_level_of, DEPTHS_DOOR}, districts::{district, district_at, district_chunks, outer_grid, CHUNK}, furnish::furnish, hash_text, kit::hits, looks::{look_of, Look}, mixed, schema::Edits, Rng};
use crate::generate::{block_of, building_by_id, chunk, station_grid_of, zone_of, zoning_of, Block, Building, Origin};
use crate::interior::{interior, piece, room_kind, More, Piece, Point, Room, Stand, To};
use crate::transit::{station, station_name, Found};
use std::collections::HashMap;
use std::f64::consts::PI;

fn block_of_building(b: &Building) -> (i64, i64) { (b.x.div_euclid(CHUNK), b.z.div_euclid(CHUNK)) }
fn accent_of(id: &str) -> &'static str { district(id).map_or("#999ea8", |d| d.color) }
fn link(id: impl Into<String>, to: To, x: f64, z: f64, label: String) -> Point { Point { id: id.into(), kind: "link", to: Some(to), x, z, label, hidden: false } }
/// A number below 1 that is stable for one building id. The street view picks lit windows and roof
/// details with it, and the roof has to agree with what the street view drew.
pub fn id_number(id: &str) -> f64 { f64::from(id.encode_utf16().fold(0u32, |h, c| (h * 31 + u32::from(c)) % 9973)) / 9973.0 }

/// Whether a building has stairs down. Over a subway station every building with an inside does.
pub fn goes_down(b: &Building) -> bool {
    let (cx, cz) = block_of_building(b);
    room_kind(b).is_some() && (b.floors >= 3 || ["station", "garage", "datacenter", "warehouse"].contains(&b.style.as_str()) || station_grid_of(cx, cz).is_some())
}
fn crowned(b: &Building, look: &Look) -> bool { look.crown && b.floors >= 6 }
pub fn has_roof(b: &Building) -> bool {
    let look = look_of(&b.style);
    let least = if crowned(b, look) { 16 } else { 10 }; // a crown takes the middle half of the roof
    room_kind(b).is_some() && look.roof == "flat" && b.floors >= 2 && b.w >= least && b.d >= least
}
/// A flat roof, in world coordinates. `rect` is where a walker may stand, y the height of the slab.
/// Parts that are `drawn` are what the street view already puts there; the others are the roof's own.
#[derive(Clone, Debug, PartialEq)]
pub struct Roof { pub id: String, pub name: String, pub building: String, pub y: f64, pub rect: [f64; 4], pub solids: Vec<[f64; 4]>, pub parts: Vec<Piece>, pub points: Vec<Point>, pub spawn: Stand }
pub fn roof_of(b: &Building) -> Option<Roof> {
    if !has_roof(b) { return None; }
    let (look, edge, bx, bz, w, d) = (look_of(&b.style), 0.9, b.x as f64, b.z as f64, b.w as f64, b.d as f64);
    let (mx, mz, crown) = (bx + w / 2.0, bz + d / 2.0, crowned(b, look));
    let (rect, mut parts) = ([bx + edge, bz + edge, bx + w - edge, bz + d - edge], Vec::new());
    let mut add = |part, x, z, rot, drawn| parts.push(Piece { drawn, ..piece(part, x, z, rot, 0.0) });
    if look.vents { for i in 0..3 { add("roof_unit", bx + w * (i as f64 + 1.0) / 4.0, mz, 0, true); } }
    if has_tank(b, look) { add("water_tank", bx + w * 0.3, bz + d * 0.3, 0, true); }
    let (lx, lz) = (q(rect[2] - 1.3), q(rect[1] + 1.3));
    add("elevator_cab", lx, lz, 0, false);
    if ["apartment", "hotel", "venue"].contains(&b.style.as_str()) {
        let (mut r, south) = (Rng::new(hash_text(&format!("roof:{}", b.id))), q(rect[3] - 0.8));
        add("planter", q(rect[0] + 1.6), south, 0, false); add("bench", q(rect[0] + 4.6), south, 2, false);
        if r.below(2) != 0 && b.w >= 14 { add("planter", q(rect[0] + 7.6), south, 0, false); }
    }
    Some(Roof { id: format!("roof:{}", b.id), name: format!("Roof of {}", b.name), building: b.id.clone(), y: b.h as f64 + 0.7, rect, solids: if crown { vec![[mx - w / 4.0, mz - d / 4.0, mx + w / 4.0, mz + d / 4.0]] } else { vec![] }, parts,
        points: vec![link("lift", To::Room(b.id.clone()), lx, q(lz + 1.5), format!("Lift down into {}", b.name))], spawn: Stand { x: lx, z: q(lz + 2.3), yaw: PI } })
}
/// Whether the street view stands a water tank on this roof.
pub(crate) fn has_tank(b: &Building, look: &Look) -> bool { look.roof == "flat" && !crowned(b, look) && !look.vents && (3..=8).contains(&b.floors) && id_number(&b.id) > 0.55 && b.w >= 8 && b.d >= 8 }
/// Whether a circle of radius r at (x, z) leaves the roof or touches something standing on it.
pub fn roof_solid(roof: &Roof, x: f64, z: f64, r: f64) -> bool {
    let [x0, z0, x1, z1] = roof.rect;
    x - r < x0 || x + r > x1 || z - r < z0 || z + r > z1 || roof.solids.iter().any(|&[a, b, c, d]| x + r > a && x - r < c && z + r > b && z - r < d) || roof.parts.iter().any(|p| hits(p.part, (p.x, p.z), p.rot, (x, z), r))
}

// ---- the service level under a block --------------------------------------------------------------
pub fn has_under(seed: &str, edits: Option<&Edits>, cx: i64, cz: i64) -> bool { station_grid_of(cx, cz).is_some() || block_of(seed, cx, cz, edits).buildings.iter().any(goes_down) }
fn downs(block: &Block) -> Vec<&Building> { let mut l: Vec<_> = block.buildings.iter().filter(|b| goes_down(b)).collect(); l.sort_by(|a, b| a.id.cmp(&b.id)); l }
/// The corridor under a block, or nothing where no building of it reaches down. Stairs are doors along
/// the east wall; a tunnel leads on wherever the next block has a service level too.
pub fn under(seed: &str, edits: Option<&Edits>, cx: i64, cz: i64) -> Option<Room> {
    let block = block_of(seed, cx, cz, edits);
    let (list, stop) = (downs(&block), station_grid_of(cx, cz));
    if list.is_empty() && stop.is_none() { return None; }
    let (w, wall) = (6.0, "#55565a");
    let (mid, d, mut parts, mut points) = (w / 2.0, 16.0f64.max(10.0 + 4.0 * list.len() as f64), Vec::new(), Vec::new());
    let mut add = |part, x, z, rot| parts.push(piece(part, x, z, rot, 0.0));
    for (i, b) in list.iter().enumerate() {
        let z = 5.0 + 4.0 * i as f64;
        add("door_frame", q(w - 0.2), z, 1); add("filing_cabinet", 0.4, z, 1);
        points.push(link(format!("up:{}", b.id), To::Room(b.id.clone()), w - 1.0, z, format!("Stairs up to {}", b.name)));
    }
    let sides = [("n", 0, -1, "north", [mid, 1.0, mid, 0.2], 0), ("s", 0, 1, "south", [mid, d - 1.0, mid, q(d - 0.2)], 0), ("w", -1, 0, "west", [1.0, 2.4, 0.2, 2.4], 1), ("e", 1, 0, "east", [w - 1.0, 2.4, q(w - 0.2), 2.4], 1)];
    for (id, dx, dz, word, [px, pz, fx, fz], rot) in sides {
        let (nx, nz) = (cx + dx, cz + dz);
        if !has_under(seed, edits, nx, nz) { continue; }
        add("door_frame", fx, fz, rot);
        points.push(link(id, To::Under((nx, nz)), px, pz, format!("Tunnel {word} to block {nx}, {nz}")));
    }
    // Under a district's middle block, a door on the west wall leads to the subway platform.
    if let Some(s) = stop { add("door_frame", 0.2, q(d - 3.4), 1); points.push(link("platform", To::Platform(s), 1.0, q(d - 3.4), format!("Platforms of {} station", station_name(seed, edits, s.0, s.1)))); }
    add("trash_bin", 0.6, q(d - 0.8), 0); add("floor_lamp", q(w - 0.6), q(d - 2.6), 0);
    Some(Room { id: format!("under:{cx},{cz}"), kind: "under", name: format!("Service level · block {cx}, {cz}"), w, d, h: 3.0, floor: "#2f3034", wall, ceiling: "#3a3b3f", accent: accent_of(&block.district_id), slot_wall: wall, parts, points, seats: vec![],
        spawn: Stand { x: mid, z: q(d / 2.0), yaw: 0.0 }, lamp_step: 4.0, more: More::Under { block: (cx, cz) } })
}

// ---- unmarked passages ------------------------------------------------------------------------------
/// Which generated buildings of a district hide a passage, and where each leads: a partner's id, or
/// nothing. The pairs come from what the seed generates, so removing one building never re-pairs the others.
pub fn passages_of(seed: &str, edits: Option<&Edits>, grid: (i64, i64)) -> Vec<(String, Option<String>)> {
    let salt = hash_text(&format!("{seed}:passage"));
    let mut ids: Vec<String> = district_chunks(grid).each().flat_map(|(cx, cz)| {
        let zoning = zoning_of(edits, cx, cz);
        let share = if zoning.unwrap_or_else(|| zone_of(seed, cx, cz)) == "forgotten" { 4 } else { 16 };
        chunk(seed, cx, cz, zoning).buildings.into_iter().filter(move |b| b.origin == Origin::Generated && mixed(salt, &[i64::from(hash_text(&b.id))]).is_multiple_of(share)).map(|b| b.id)
    }).collect();
    ids.sort();
    let alive: HashMap<&String, bool> = ids.iter().map(|id| (id, building_by_id(seed, edits, id).is_some_and(|b| b.origin == Origin::Generated && room_kind(&b).is_some()))).collect();
    ids.iter().enumerate().filter(|(_, id)| alive[id]).map(|(i, id)| (id.clone(), ids.get(i ^ 1).filter(|o| alive[o]).cloned())).collect()
}
/// The passage behind a building's room. Its far door leads to the partner's room; one without a
/// partner comes out on the service level or the building's own roof, and nothing there leads back in.
pub fn passage_of(seed: &str, edits: Option<&Edits>, b: &Building) -> Option<Room> {
    if b.origin != Origin::Generated { return None; }
    let at = block_of_building(b);
    let partner = passages_of(seed, edits, district_at(at.0, at.1).grid).into_iter().find(|(id, _)| *id == b.id)?.1;
    let (w, d, wall) = (4.0, 16.0, "#4a4743");
    let mid = w / 2.0;
    let far = partner.clone().map(To::Room).or_else(|| goes_down(b).then_some(To::Under(at))).or_else(|| has_roof(b).then(|| To::Roof(b.id.clone())));
    let one_way = far.is_some() && partner.is_none();
    let mut parts = vec![piece("door_frame", mid, q(d - 0.2), 0, 0.0), piece("floor_lamp", 0.6, 8.0, 0, 0.0), piece("filing_cabinet", q(w - 0.4), 5.0, 1, 0.0)];
    let mut points = vec![link("back", To::Room(b.id.clone()), mid, d - 1.0, format!("Back into {}", b.name))];
    if let Some(to) = far { parts.push(piece("door_frame", mid, 0.2, 0, 0.0)); points.push(link("on", to, mid, 1.0, "The door at the far end".into())); }
    Some(Room { id: format!("passage:{}", b.id), kind: "passage", name: "Unmarked passage".into(), w, d, h: 3.0, floor: "#27282b", wall, ceiling: "#2c2c2f", accent: accent_of(&b.district_id), slot_wall: wall, parts, points, seats: vec![],
        spawn: Stand { x: mid, z: d - 2.2, yaw: 0.0 }, lamp_step: 4.0, more: More::Passage { building: b.id.clone(), partner, one_way } })
}

// ---- the subway platform ----------------------------------------------------------------------------
/// The platform of a district's station: an island between two trains that stand there as scenery. The
/// board in the middle is where a rider chooses a station.
pub fn platform_of(seed: &str, edits: Option<&Edits>, dx: i64, dz: i64) -> Room {
    let (st, w, d, mut parts) = (station(seed, edits, dx, dz), 14.0, 30.0, Vec::new());
    let mid = w / 2.0;
    let mut add = |part, x, z, rot, y| parts.push(piece(part, x, z, rot, y));
    add("train_carriage", 2.0, d / 2.0, 0, 0.0); add("train_carriage", w - 2.0, d / 2.0, 2, 0.0);
    // The middle of the island is kept clear from end to end.
    add("door_frame", mid, 0.2, 0, 0.0); add("sign_post", q(mid + 1.5), 12.0, 0, 0.0); add("wall_monitor", mid, 0.1, 0, 2.9);
    for z in [7.0, 23.0] { add("bench", q(mid - 2.5), z, 1, 0.0); add("bench", q(mid + 2.5), z, 3, 0.0); }
    add("vending_machine", q(mid + 2.5), 15.0, 3, 0.0); add("trash_bin", q(mid - 2.5), 15.0, 0, 0.0); add("trash_bin", q(mid + 2.5), 18.0, 0, 0.0);
    let lines = st.lines.join(" and ");
    let mut points = vec![link("up", To::Under(st.block), mid, 1.0, "Stairs up to the service level".into()), Point { id: "board".into(), kind: "board", to: None, x: mid, z: 12.0, label: format!("Board a train · {lines}"), hidden: false }];
    if let Some((x, z)) = st.entrance { add("door_frame", mid, q(d - 0.2), 0, 0.0); points.push(link("street", To::Street((x as f64, z as f64 + 5.4)), mid, d - 1.0, "Stairs up to the street".into())); }
    Room { id: format!("platform:{}", st.id), kind: "platform", name: format!("{} station · {lines}", st.name), w, d, h: 4.4, floor: "#3d4048", wall: "#6d7480", ceiling: "#4a4d55", accent: accent_of(&st.district_id), slot_wall: "#8f97a3", parts, points, seats: vec![],
        spawn: Stand { x: mid, z: 10.5, yaw: PI }, lamp_step: 4.0, more: More::Platform(Box::new(st)) }
}

// ---- a room with its ways on ------------------------------------------------------------------------
/// Where a new door may go: the walker's spot, the frame, and the frame's turn.
#[derive(Clone, Copy)]
struct Spot { x: f64, z: f64, fx: f64, fz: f64, rot: i64 }
fn door_spots(room: &Room, order: &[&str]) -> Vec<Spot> {
    let (mid, mut south, mut west, mut east) = (room.w / 2.0, vec![], vec![], vec![]);
    let mut off = 2.4;
    while mid + off <= room.w - 1.3 { south.push(off); off = q(off + 1.2); }
    let mut z = q(room.d - 2.6);
    while z >= 3.0 { west.push(Spot { x: 0.9, z, fx: 0.2, fz: z, rot: 1 }); east.push(Spot { x: q(room.w - 0.9), z, fx: q(room.w - 0.2), fz: z, rot: 1 }); z = q(z - 1.2); }
    let on_south = |sign: f64| south.iter().map(|off| Spot { x: q(mid + sign * off), z: q(room.d - 0.9), fx: q(mid + sign * off), fz: q(room.d - 0.2), rot: 0 }).collect::<Vec<_>>();
    order.iter().flat_map(|name| match *name { "se" => on_south(1.0), "sw" => on_south(-1.0), "west" => west.clone(), "east" => east.clone(), "westFar" => west.iter().rev().copied().collect(), _ => east.iter().rev().copied().collect() }).collect()
}
/// The first place no furniture stands in and no other door is near. A room too full for that still
/// gets its door, at the first place, because the other side of the link exists.
fn place_door(room: &Room, order: &[&str]) -> Spot {
    let spots = door_spots(room, order);
    let free = |s: &&Spot| !room.parts.iter().any(|p| p.y == 0.0 && hits(p.part, (p.x, p.z), p.rot, (s.x, s.z), 0.5)) && room.points.iter().all(|p| hypot(&[p.x - s.x, p.z - s.z]) >= 1.7);
    let x = q(room.w / 2.0 - 2.4);
    spots.iter().find(free).or(spots.first()).copied().unwrap_or(Spot { x, z: q(room.d - 0.9), fx: x, fz: q(room.d - 0.2), rot: 0 })
}
/// A building's room as the city has it: with a lift to the roof, stairs to the service level and, in a
/// few buildings, an unmarked door; then furnished as its owner left it.
pub fn room_of(seed: &str, edits: Option<&Edits>, b: &Building) -> Option<Room> {
    let mut room = interior(b)?;
    let mut open = |id: &str, to: To, label: &str, order: &[&str], hidden: bool| {
        let s = place_door(&room, order);
        room.parts.push(piece("door_frame", s.fx, s.fz, s.rot, 0.0));
        room.points.push(Point { hidden, ..link(id, to, s.x, s.z, label.into()) });
    };
    if has_roof(b) { open("lift", To::Roof(b.id.clone()), "Lift to the roof", &["se", "east", "sw", "west"], false); }
    if goes_down(b) { open("down", To::Under(block_of_building(b)), "Stairs down to the service level", &["sw", "west", "se", "east"], false); }
    if passage_of(seed, edits, b).is_some() { open("hidden", To::Passage(b.id.clone()), "Unmarked door", &["westFar", "eastFar", "sw", "se"], true); }
    // One building of the Forgotten District has a door onto the depths. Fiction, and the door says so.
    if b.id == DEPTHS_DOOR { open("depths", To::Corridor(0), "A corridor that is on no plan (fiction)", &["westFar", "eastFar", "west", "east"], false); }
    // The doors are placed in the room as it was generated, so no piece of furniture ever moves one.
    Some(furnish(room, edits.and_then(|e| e.rooms.get(&b.id))))
}

// ---- following a link ---------------------------------------------------------------------------------
/// A place a link leads to.
#[derive(Clone, Debug, PartialEq)]
pub enum Space { Inside(Room), Roof(Roof) }
#[derive(Clone, Debug, PartialEq)]
pub struct Place { pub space: Space, pub building: Option<Building> }
impl Place {
    /// "room", "under", "passage", "platform", "roof", "corridor" or "mall".
    pub fn kind(&self) -> &'static str { match &self.space { Space::Roof(_) => "roof", Space::Inside(r) if r.more == More::Plain => "room", Space::Inside(r) => r.kind } }
    /// What a link to this place is, for the saved list of passages the owner has found.
    /// The depths have none: they are never saved.
    pub fn link(&self) -> Option<To> {
        let id = || self.building.as_ref().map(|b| b.id.clone());
        match &self.space {
            Space::Roof(_) => id().map(To::Roof),
            Space::Inside(r) => match &r.more { More::Plain => id().map(To::Room), More::Under { block } => Some(To::Under(*block)), More::Passage { .. } => id().map(To::Passage), More::Platform(s) => Some(To::Platform(s.grid)), More::Corridor { .. } | More::Mall { .. } => None },
        }
    }
}
/// The place a link leads to, or nothing when it no longer exists or is the street.
pub fn space_at(seed: &str, edits: Option<&Edits>, to: &To) -> Option<Place> {
    let alone = |r: Room| Place { space: Space::Inside(r), building: None };
    type Make = fn(&str, Option<&Edits>, &Building) -> Option<Space>;
    let (id, make): (_, Make) = match to {
        To::Under(at) => return under(seed, edits, at.0, at.1).map(alone),
        To::Platform(at) => return Some(alone(platform_of(seed, edits, at.0, at.1))),
        To::Corridor(n) => return corridor_of(seed, *n).map(alone),
        To::Mall(n) => return mall_level_of(seed, *n).map(alone),
        To::Street(_) => return None,
        To::Room(id) => (id, |s, e, b| room_of(s, e, b).map(Space::Inside)),
        To::Passage(id) => (id, |s, e, b| passage_of(s, e, b).map(Space::Inside)),
        To::Roof(id) => (id, |_, _, b| roof_of(b).map(Space::Roof)),
    };
    let b = building_by_id(seed, edits, id)?;
    Some(Place { space: make(seed, edits, &b)?, building: Some(b) })
}
/// Where the walker stands after coming in from `from`: a step in from the door that leads back, or
/// from the unmarked door when the way in was a passage; else the usual place.
pub fn arrival(space: &Space, from: Option<&To>) -> Stand {
    let room = match space { Space::Inside(r) => r, Space::Roof(r) => return r.spawn };
    let back = room.points.iter().find(|p| p.to.is_some() && p.to.as_ref() == from).or_else(|| matches!(from, Some(To::Passage(_))).then(|| room.points.iter().find(|p| p.hidden)).flatten());
    let Some(door) = back else { return room.spawn };
    let (dx, dz) = (room.w / 2.0 - door.x, room.d / 2.0 - door.z);
    let len = match hypot(&[dx, dz]) { 0.0 => 1.0, l => l };
    Stand { x: q(door.x + dx / len * 0.3), z: q(door.z + dz / len * 0.3), yaw: dx.atan2(-dz) }
}

// ---- for fast travel ------------------------------------------------------------------------------------
/// The passages the owner has found. Each leads to the street door of the building whose unmarked door
/// it is; one whose building is gone is left out.
pub fn found_entries(seed: &str, edits: Option<&Edits>, found: &[String]) -> Vec<Found<Building>> {
    found.iter().filter_map(|id| {
        let b = building_by_id(seed, edits, id)?;
        let More::Passage { partner, one_way, .. } = passage_of(seed, edits, &b)?.more else { return None };
        let on = partner.and_then(|p| building_by_id(seed, edits, &p)).map_or(if one_way { ", one way".into() } else { String::new() }, |o| format!(", leads to {}", o.name));
        Some(Found { kind: "passage", label: format!("Unmarked passage · behind {}{on}", b.name), hay: format!("unmarked passage hidden door secret {}", b.name), at: b })
    }).collect()
}
/// The districts past the first twelve that the owner named or zoned. Each leads to the first building
/// that stands there; a district with no building yet is left out.
pub fn outer_entries(seed: &str, edits: Option<&Edits>) -> Vec<Found<Building>> {
    edits.into_iter().flat_map(|e| e.districts.iter()).filter_map(|(id, d)| {
        let at = district_chunks(outer_grid(id)?).each().find_map(|(cx, cz)| block_of(seed, cx, cz, edits).buildings.into_iter().next())?;
        Some(Found { kind: "district", label: format!("{} · district past the first twelve", d.name), hay: format!("{} district outer", d.name), at })
    }).collect()
}
