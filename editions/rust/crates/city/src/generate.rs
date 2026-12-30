//! Deterministic city blocks (src/core/city/generate.mjs). The same seed always gives the same block,
//! so nothing generated is stored: only the owner's edits are.
use crate::{hash_text, mixed, types::{type_of, Opens}, Rng};
use crate::districts::{self, digits, district_at, district_chunks, districts, lots, Lot, CHUNK, FLOOR, ROAD};
use crate::schema::{Edits, Laid};
use std::collections::HashSet;

/// Where a new walker stands: on the Central plaza, facing north. x, z, yaw.
pub const SPAWN: (f64, f64, f64) = (36.0, 52.0, 0.0);
const BLOCK0: i64 = ROAD + 2; // where lots may stand inside a block
const BLOCK1: i64 = CHUNK - 2;
const LAMPS: [i64; 3] = [16, 32, 48];
const TREES: [&str; 3] = ["tree_small", "tree_medium", "tree_large"];
const PLANTERS: [(i64, i64); 4] = [(29, 29), (43, 29), (29, 43), (43, 43)];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Origin { #[default] Generated, Landmark, User }
impl Origin { pub fn name(self) -> &'static str { match self { Self::Generated => "generated", Self::Landmark => "landmark", Self::User => "user" } } }
/// A building as it stands. x, z is its north-west corner in metres; rot is its door side: 0 south, 1 west, 2 north, 3 east.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Building {
    pub id: String, pub kind: String, pub district_id: String, pub name: String, pub style: String, pub floors: i64, pub tint: i64,
    pub x: i64, pub z: i64, pub w: i64, pub d: i64, pub h: i64, pub rot: i64, pub door: (i64, i64), pub origin: Origin,
    /// What its owner made it open; `Some(None)` is nothing. `None` leaves it to the type.
    pub app: Option<Option<Opens>>, pub room: Option<String>, pub room_key: Option<String>, pub edited: bool,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Prop { pub part: &'static str, pub x: i64, pub z: i64, pub rot: i64, pub id: Option<String>, pub owner: bool, pub transit: bool }
fn prop(part: &'static str, x: i64, z: i64, rot: i64) -> Prop { Prop { part, x, z, rot, ..Prop::default() } }
#[derive(Clone, Debug, PartialEq)]
pub struct Block {
    pub cx: i64, pub cz: i64, pub district_id: String, pub core: bool, pub zone: &'static str, pub pattern: &'static str, pub buildings: Vec<Building>, pub props: Vec<Prop>,
    pub landscaped: bool, /** Its two streets are for people only. */ pub walk: bool, /** The stairs down to a subway station. */ pub entrance: Option<(i64, i64)>,
}

/// The side of a lot nearest the street. Ties go to the first.
fn facing([x, z, w, d]: Lot) -> i64 {
    let gaps = [BLOCK1 - (z + d), x - BLOCK0, z - BLOCK0, BLOCK1 - (x + w)];
    (1..4).fold(0, |best, i| if gaps[i] < gaps[best] { i } else { best }) as i64
}
fn door_of(x: i64, z: i64, w: i64, d: i64, rot: i64) -> (i64, i64) {
    match rot { 0 => (x + (w >> 1), z + d + 1), 1 => (x - 1, z + (d >> 1)), 2 => (x + (w >> 1), z - 1), _ => (x + w + 1, z + (d >> 1)) }
}
/// Stands a building on its lot, back from the lot's edge by a margin.
fn stand(b: Building, lot: Lot, margin: i64, ox: i64, oz: i64) -> Building {
    let (x, z, w, d, rot) = (ox + lot[0] + margin, oz + lot[1] + margin, lot[2] - 2 * margin, lot[3] - 2 * margin, facing(lot));
    Building { x, z, w, d, h: b.floors * FLOOR, rot, door: door_of(x, z, w, d, rot), ..b }
}
pub fn zone_of(seed: &str, cx: i64, cz: i64) -> &'static str {
    let at = district_at(cx, cz);
    at.core.map_or_else(|| { let z = districts::zones(); z[mixed(hash_text(seed), &[at.grid.0, at.grid.1, 77]) as usize % z.len()].0 }, |d| d.zone)
}
/// Whether a spot is on one of the two walks through the middle of a plaza.
fn on_walks(x: i64, z: i64) -> bool { (14 + x - 36).abs() < 4 || (14 + z - 36).abs() < 4 }

/// `zoning` is the owner's zone for this block's district: it replaces the zone the seed picked for
/// a district past the first twelve, and nothing else.
pub fn chunk(seed: &str, cx: i64, cz: i64, zoning: Option<&str>) -> Block {
    let (at, ox, oz) = (district_at(cx, cz), cx * CHUNK, cz * CHUNK);
    let mut r = Rng::new(mixed(hash_text(seed), &[cx, cz]));
    let own = zoning.filter(|_| at.core.is_none()).and_then(|z| districts::zones().iter().find(|k| k.0 == z));
    let picked = own.map_or_else(|| zone_of(seed, cx, cz), |z| z.0);
    let zone = districts::zone(picked).expect("a zone of the table");
    let first = r.below(zone.patterns.len());
    let pattern = at.core.map_or(zone.patterns[first], |d| d.plan[at.j as usize][at.i as usize]);
    let (mut buildings, mut props) = (Vec::new(), Vec::new());
    for (k, &lot) in lots(pattern).iter().enumerate() {
        // Five draws for every lot, used or not, so one lot's building never shifts another's.
        let [roll, a, b, c, e]: [usize; 5] = std::array::from_fn(|_| r.next_u32() as usize);
        if let Some((d, m)) = at.core.and_then(|d| d.landmarks.iter().find(|m| m.at == (at.i, at.j, k)).map(|m| (d, m))) {
            let t = type_of(m.kind).expect("a landmark's type is in the table");
            buildings.push(stand(Building { id: format!("{}.{}", d.id, m.slug), kind: m.kind.into(), district_id: at.id.clone(), name: m.name.unwrap_or(&t.label).into(), style: m.style.unwrap_or(&t.style).into(),
                floors: m.floors.unwrap_or(t.floors), origin: Origin::Landmark, app: m.opens.clone().map(Some), ..Building::default() }, lot, 2, ox, oz));
            continue;
        }
        if pattern == "plaza" { continue; }
        if roll % 8 == 0 { props.push(prop("tree_medium", ox + lot[0] + (lot[2] >> 1), oz + lot[1] + (lot[3] >> 1), 0)); continue; }
        let floors = zone.floors.0 + (a % (zone.floors.1 - zone.floors.0 + 1) as usize) as i64;
        buildings.push(stand(Building { id: format!("g_{cx}_{cz}_{k}"), kind: "vacant".into(), district_id: at.id.clone(), name: format!("Block {cx},{cz} · {}", k + 1), style: zone.styles[b % zone.styles.len()].into(), floors, tint: (c % 4) as i64, ..Building::default() }, lot, 1 + (e % 3) as i64, ox, oz));
    }
    for p in LAMPS { props.push(prop("streetlight", ox + ROAD + 1, oz + p, 0)); props.push(prop("streetlight", ox + p, oz + ROAD + 1, 0)); }
    if pattern == "park" || pattern == "plaza" { plant(&mut r, pattern == "plaza", ox, oz, &mut props, |_, _| true); }
    // Street furniture, the same for a block whatever stands on it.
    props.push(prop("crosswalk", ox + (ROAD >> 1), oz + ROAD + 3, 0)); props.push(prop("crosswalk", ox + ROAD + 3, oz + (ROAD >> 1), 1));
    let street = mixed(hash_text(&format!("{seed}:street")), &[cx, cz]);
    if street.is_multiple_of(4) { props.push(prop("bus_stop", ox + ROAD + 1, oz + 40, 1)); }
    if (street >> 2).is_multiple_of(3) { props.push(prop("bench", ox + 24, oz + ROAD + 1, 2)); props.push(prop("trash_bin", ox + 27, oz + ROAD + 1, 0)); }
    Block { cx, cz, district_id: at.id, core: at.core.is_some(), zone: picked, pattern, buildings, props, landscaped: false, walk: false, entrance: None }
}
/// The trees, the middle piece and the planters of a park or a plaza, where `clear` lets them stand.
fn plant(r: &mut Rng, plaza: bool, ox: i64, oz: i64, props: &mut Vec<Prop>, clear: impl Fn(i64, i64) -> bool) {
    let count = if plaza { 4 } else { 8 + r.below(5) };
    for _ in 0..count {
        let (tx, tz, ts) = (r.below(44) as i64, r.below(44) as i64, r.below(3));
        if plaza && on_walks(tx, tz) { continue; } // the draws are made either way
        if clear(ox + 14 + tx, oz + 14 + tz) { props.push(prop(TREES[ts], ox + 14 + tx, oz + 14 + tz, 0)); }
    }
    if clear(ox + 36, oz + 36) { props.push(prop(if plaza { "fountain" } else { "bench" }, ox + 36, oz + 36, 0)); }
    if plaza { for (px, pz) in PLANTERS { if clear(ox + px, oz + pz) { props.push(prop("planter", ox + px, oz + pz, 0)); } } }
}
/// A block the owner turned into a park or a plaza: its generated buildings give way, named ones and
/// street furniture stay. The trees come from the block's own place, so it looks the same every time.
fn landscape(block: &mut Block, laid: Laid, placed: &[(i64, i64, i64, i64)]) {
    let (ox, oz, plaza) = (block.cx * CHUNK, block.cz * CHUNK, laid == Laid::Plaza);
    let mut r = Rng::new(mixed(0x9e3779b9, &[block.cx, block.cz, if plaza { 2 } else { 1 }]));
    block.buildings.retain(|b| b.origin != Origin::Generated);
    block.props.retain(|p| ["streetlight", "crosswalk", "bus_stop", "trash_bin"].contains(&p.part) || (p.part == "bench" && p.z == oz + ROAD + 1));
    let stays: Vec<_> = block.buildings.iter().map(|b| (b.x, b.z, b.w, b.d)).chain(placed.iter().copied()).collect();
    plant(&mut r, plaza, ox, oz, &mut block.props, |x, z| !stays.iter().any(|&(bx, bz, w, d)| x > bx - 5 && x < bx + w + 5 && z > bz - 5 && z < bz + d + 5));
    block.pattern = if plaza { "plaza" } else { "park" };
    block.landscaped = true;
}
/// The owner's edits laid over a generated block.
pub fn apply_edits(mut block: Block, edits: &Edits) -> Block {
    let (x0, z0) = (block.cx * CHUNK, block.cz * CHUNK);
    let here = |x: i64, z: i64| x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK;
    let mine: Vec<_> = edits.buildings.iter().filter(|b| here(b.x, b.z)).collect();
    let change = edits.blocks.get(&format!("{},{}", block.cx, block.cz)).copied();
    if let Some(laid) = change.and_then(|c| c.pattern) { landscape(&mut block, laid, &mine.iter().map(|b| (b.x, b.z, b.w, b.d)).collect::<Vec<_>>()); }
    if change.is_some_and(|c| c.walk) { block.walk = true; block.props.retain(|p| p.part != "crosswalk"); }
    block.buildings.retain(|b| {
        // What the owner placed stays where it is when the city around it is grown again: a generated
        // building that would stand in the same place gives way.
        !edits.removed.contains(&b.id) && !(b.origin == Origin::Generated && mine.iter().any(|m| b.x < m.x + m.w && m.x < b.x + b.w && b.z < m.z + m.d && m.z < b.z + b.d))
    });
    for b in &mut block.buildings {
        let Some(o) = edits.overrides.get(&b.id) else { continue };
        if let Some(v) = &o.name { b.name.clone_from(v); }
        if let Some(v) = &o.kind { b.kind.clone_from(v); }
        if let Some(v) = &o.style { b.style.clone_from(v); }
        if let Some(v) = o.tint { b.tint = v; }
        if let Some(v) = o.floors { b.floors = v; }
        if let Some(v) = &o.app { b.app = Some(v.clone()); }
        if let Some(v) = &o.room { b.room = Some(v.clone()); }
        b.edited = true;
        b.h = b.floors * FLOOR;
    }
    for b in &mine {
        block.buildings.push(Building { id: b.id.clone(), kind: b.kind.clone(), district_id: block.district_id.clone(), name: b.name.clone(), style: b.style.clone(), floors: b.floors, tint: b.tint, x: b.x, z: b.z, w: b.w, d: b.d, h: b.floors * FLOOR, rot: b.rot,
            door: door_of(b.x, b.z, b.w, b.d, b.rot), origin: Origin::User, app: b.app.clone(), room: b.room.clone(), room_key: b.room_key.clone(), edited: false });
    }
    // A building the owner placed clears the generated trees and furniture under it and a metre around.
    block.props.retain(|p| !mine.iter().any(|b| p.x > b.x - 1 && p.x < b.x + b.w + 1 && p.z > b.z - 1 && p.z < b.z + b.d + 1));
    block.props.extend(edits.props.iter().filter(|p| here(p.x, p.z)).map(|p| Prop { id: Some(p.id.clone()), owner: true, ..prop(p.part, p.x, p.z, p.rot) }));
    block
}
/// The owner's zone for a block's district, where one was chosen.
pub fn zoning_of(edits: Option<&Edits>, cx: i64, cz: i64) -> Option<&str> {
    let at = district_at(cx, cz);
    if at.core.is_some() { None } else { edits?.districts.get(&at.id)?.zone.as_deref() }
}
/// The district whose subway station is under this block: the middle block of every district has one.
pub fn station_grid_of(cx: i64, cz: i64) -> Option<(i64, i64)> { let at = district_at(cx, cz); (at.i == 1 && at.j == 1).then_some(at.grid) }
/// Where that block is a plaza or a park, the stairs down stand at the north end of its middle walk.
/// Trees give way to them; a building the owner put there keeps its place.
fn with_station(mut block: Block) -> Block {
    if station_grid_of(block.cx, block.cz).is_none() || !["plaza", "park"].contains(&block.pattern) { return block; }
    let (x, z) = (block.cx * CHUNK + 36, block.cz * CHUNK + 17);
    // Doubled, so that the three and a half metres to each side stay whole.
    if block.buildings.iter().any(|b| 2 * (x - b.x) + 7 > 0 && 2 * (x - b.x - b.w) - 7 < 0 && z + 5 > b.z && z - 5 < b.z + b.d) { return block; }
    block.props.retain(|p| p.owner || 2 * (p.x - x).abs() >= 9 || (p.z - z).abs() >= 6);
    block.props.push(Prop { transit: true, ..prop("subway_entrance", x, z, 0) });
    block.entrance = Some((x, z));
    block
}
/// One block as the city has it now. Everything that shows or asks about a block goes through here.
pub fn block_of(seed: &str, cx: i64, cz: i64, edits: Option<&Edits>) -> Block {
    let block = chunk(seed, cx, cz, zoning_of(edits, cx, cz));
    with_station(match edits { Some(e) => apply_edits(block, e), None => block })
}
/// The block named by a generated building's id, `g_<x>_<z>_<lot>`, as text and as a place.
fn block_in(id: &str) -> Option<(&str, &str)> {
    let mut p = id.strip_prefix("g_")?.split('_');
    let (x, z, lot) = (p.next()?, p.next()?, p.next()?);
    (p.next().is_none() && digits(x).is_some() && digits(z).is_some() && !lot.is_empty() && lot.bytes().all(|c| c.is_ascii_digit())).then_some((x, z))
}
/// A building by its stable id, wherever it stands.
pub fn building_by_id(seed: &str, edits: Option<&Edits>, id: &str) -> Option<Building> {
    let find = |cx, cz| block_of(seed, cx, cz, edits).buildings.into_iter().find(|b| b.id == id);
    if let Some((x, z)) = block_in(id) { return find(digits(x)?, digits(z)?); }
    if let Some(own) = edits.and_then(|e| e.buildings.iter().find(|b| b.id == id)) { return find(own.x.div_euclid(CHUNK), own.z.div_euclid(CHUNK)); }
    let d = districts().iter().find(|d| id.strip_prefix(d.id).is_some_and(|r| r.starts_with('.')))?;
    district_chunks(d.grid).each().find_map(|(cx, cz)| find(cx, cz))
}
/// The city's directory: every named building of the twelve districts with any edits applied, and
/// every building the owner placed or changed anywhere.
pub fn directory(seed: &str, edits: Option<&Edits>) -> Vec<Building> {
    let listed = |(cx, cz): (i64, i64)| block_of(seed, cx, cz, edits).buildings.into_iter().filter(|b| b.origin != Origin::Generated || b.edited);
    let mut out: Vec<Building> = districts().iter().flat_map(|d| district_chunks(d.grid).each()).flat_map(listed).collect();
    let Some(e) = edits else { return out };
    // By the text of the place, as the original keys it: "007" and "7" are listed apart.
    let mut seen = HashSet::new();
    let more = e.buildings.iter().map(|b| (b.x.div_euclid(CHUNK).to_string(), b.z.div_euclid(CHUNK).to_string()))
        .chain(e.overrides.iter().filter_map(|(id, _)| block_in(id).map(|(x, z)| (x.to_owned(), z.to_owned()))));
    for at in more.filter(|at| seen.insert(at.clone())) {
        let (Some(cx), Some(cz)) = (digits(&at.0), digits(&at.1)) else { continue };
        if district_at(cx, cz).core.is_none() { out.extend(listed((cx, cz))); }
    }
    out
}
