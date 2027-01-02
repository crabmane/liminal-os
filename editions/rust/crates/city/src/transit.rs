//! Getting around: the subway, the bus, the monorail, and traffic that is only there to be seen
//! (src/core/city/transit.mjs). All of it is worked out from the seed and the owner's edits; a ride is
//! a change of place and nothing more.
use crate::{data::hypot, districts::{district, district_at, district_chunks, districts, outer_grid, outer_name, CHUNK, DISTRICT_CHUNKS, ROAD}, generate::{block_of, Building}, hash_text, mixed, schema::Edits};
use liminal_base::js::{num_text, round};
use std::collections::{HashMap, HashSet};

pub const WALK_SPEED: f64 = 1.4; // metres a second, for the planner's estimates
const RIDE_PER_STOP: f64 = 0.75; // minutes
const RIDE_WAIT: f64 = 1.5;
type Spot = (f64, f64);
fn chunk_of(v: f64) -> i64 { (v / CHUNK as f64).floor() as i64 }
fn tenth(v: f64) -> f64 { round(v * 10.0) / 10.0 }
/// One thing fast travel can find, and where it leads.
#[derive(Clone, Debug, PartialEq)]
pub struct Found<T> { pub kind: &'static str, pub label: String, pub hay: String, pub at: T }

// ---- the subway --------------------------------------------------------------------------------------
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Station { pub id: String, pub grid: (i64, i64), pub name: String, pub district_id: String, pub block: (i64, i64), pub x: i64, pub z: i64, /** The stairs on the street, where it has some. */ pub entrance: Option<(i64, i64)>, pub lines: [String; 2] }
/// A station is called after its district: its own name, its owner's, or the one the seed gave it.
pub fn station_name(seed: &str, edits: Option<&Edits>, dx: i64, dz: i64) -> String {
    if let Some(d) = districts().iter().find(|d| d.grid == (dx, dz)) { let n = d.name.strip_prefix("The ").unwrap_or(d.name); return n.strip_suffix(" District").unwrap_or(n).into(); }
    edits.and_then(|e| e.districts.get(&format!("outer_{dx}_{dz}"))).map_or_else(|| outer_name(seed, dx, dz), |d| d.name.clone())
}
/// Columns are lettered and rows numbered inside the first plan; past it they carry their grid number.
pub fn column_name(n: i64) -> String { if (0..26).contains(&n) { format!("Line {}", (b'A' + n as u8) as char) } else { format!("Line N{n}") } }
pub fn row_name(n: i64) -> String { if n >= 0 { format!("Line {}", n + 1) } else { format!("Line R{n}") } }
pub fn station(seed: &str, edits: Option<&Edits>, dx: i64, dz: i64) -> Station {
    let c = district_chunks((dx, dz));
    let (cx, cz) = (c.x0 + 1, c.z0 + 1);
    let block = block_of(seed, cx, cz, edits);
    Station { id: format!("st_{dx}_{dz}"), grid: (dx, dz), name: station_name(seed, edits, dx, dz), district_id: block.district_id, block: (cx, cz), x: cx * CHUNK + CHUNK / 2, z: cz * CHUNK + CHUNK / 2, entrance: block.entrance, lines: [column_name(dx), row_name(dz)] }
}
/// The station of the district a point is in.
pub fn station_near(seed: &str, edits: Option<&Edits>, x: f64, z: f64) -> Station { let at = district_at(chunk_of(x), chunk_of(z)); station(seed, edits, at.grid.0, at.grid.1) }
/// The stations a rider is offered: the twelve, the ones around `from` (a grid place), and every
/// district the owner named or zoned.
pub fn stations_for(seed: &str, edits: Option<&Edits>, from: (i64, i64), reach: i64) -> Vec<Station> {
    let mut seen = HashSet::new();
    let around = (from.1 - reach..=from.1 + reach).flat_map(|z| (from.0 - reach..=from.0 + reach).map(move |x| (x, z)));
    districts().iter().map(|d| d.grid).chain(around).chain(edits.into_iter().flat_map(|e| e.districts.iter()).filter_map(|(id, _)| outer_grid(id)))
        .filter(|g| seen.insert(*g)).map(|(x, z)| station(seed, edits, x, z)).collect()
}
/// The stations as fast-travel entries. Picking one leads to its stairs on the street or, where it has
/// none, to a building over it.
pub fn station_entries(seed: &str, edits: Option<&Edits>) -> Vec<Found<Station>> {
    stations_for(seed, edits, (0, 0), 0).into_iter().map(|s| Found { kind: "station", label: format!("{} station · subway, {}", s.name, s.lines.join(" and ")), hay: format!("{} station subway train {}", s.name, s.lines.join(" ")), at: s }).collect()
}
#[derive(Clone, Debug, PartialEq)]
pub struct Leg { pub line: String, pub toward: &'static str, pub stops: i64, pub to: (i64, i64) }
#[derive(Clone, Debug, PartialEq)]
pub struct Trip { pub stops: i64, pub legs: Vec<Leg>, pub minutes: f64 }
/// The ride from one station to another: along the row first, then the column, changing once at most.
pub fn trip(from: (i64, i64), to: (i64, i64)) -> Trip {
    let (dx, dz, mut legs) = (to.0 - from.0, to.1 - from.1, Vec::new());
    if dx != 0 { legs.push(Leg { line: row_name(from.1), toward: if dx > 0 { "east" } else { "west" }, stops: dx.abs(), to: (to.0, from.1) }); }
    if dz != 0 { legs.push(Leg { line: column_name(to.0), toward: if dz > 0 { "south" } else { "north" }, stops: dz.abs(), to }); }
    let stops = dx.abs() + dz.abs();
    Trip { stops, minutes: if stops != 0 { tenth(RIDE_WAIT * legs.len() as f64 + RIDE_PER_STOP * stops as f64) } else { 0.0 }, legs }
}
fn stops_words(n: i64) -> String { format!("{n} {}", if n == 1 { "stop" } else { "stops" }) }
impl Trip {
    pub fn words(&self) -> String {
        if self.legs.is_empty() { return "You are already there".into(); }
        self.legs.iter().map(|l| format!("{} {}, {}", l.line, l.toward, stops_words(l.stops))).collect::<Vec<_>>().join(", then ")
    }
}

// ---- on foot or by train ---------------------------------------------------------------------------------
fn on_foot(metres: f64) -> f64 { round(metres / WALK_SPEED / 60.0).max(1.0) }
/// Streets run on a grid, so the way on foot is counted along it, not as the crow flies.
fn along(a: Spot, b: Spot) -> f64 { (a.0 - b.0).abs() + (a.1 - b.1).abs() }
#[derive(Clone, Debug, PartialEq)]
pub struct Ride<S> { pub from: S, pub to: S, pub via: Option<S>, pub walk_in: f64, pub walk_out: f64, pub ride_minutes: f64, pub minutes: f64 }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum By { Feet, Subway, Monorail, Bus, MonorailTransfer, MonorailMulti }
impl By { pub fn id(self) -> &'static str { match self { Self::Feet => "feet", Self::Subway => "subway", Self::Monorail => "monorail", Self::Bus => "bus", Self::MonorailTransfer => "monorail-transfer", Self::MonorailMulti => "monorail-multi" } } }
#[derive(Clone, Debug, PartialEq)]
pub struct Route {
    pub metres: f64, pub minutes_on_foot: f64, /** The ride and the trip it is; its `ride_minutes` are the trip's. */ pub subway: Option<(Ride<Station>, Trip)>, pub monorail: Option<Ride<MonoStop>>, pub bus: Option<Ride<BusStop>>, pub transfer: Option<Ride<MonoStop>>, pub multi: Option<MultiRide>, pub best: By, pub words: String,
}
/// How to get from a place on the street to a building: estimated journeys on foot, by subway, by a
/// direct monorail or bus ride, or by monorail with at most four boardings. Not obstacle-aware navigation. Ties
/// prefer walking, subway, direct monorail, bus, then fewer changes.
pub fn route_to(seed: &str, edits: Option<&Edits>, from: Spot, building: &Building) -> Route {
    let t = (building.door.0 as f64, building.door.1 as f64);
    let metres = round(along(from, t));
    let feet = on_foot(metres);
    let (a, b) = (station_near(seed, edits, from.0, from.1), station_near(seed, edits, t.0, t.1));
    let subway = (a.id != b.id).then(|| {
        let (ride, walk_in, walk_out) = (trip(a.grid, b.grid), on_foot(along(from, (a.x as f64, a.z as f64))), on_foot(along((b.x as f64, b.z as f64), t)));
        (Ride { from: a, to: b, via: None, walk_in, walk_out, ride_minutes: ride.minutes, minutes: round(walk_in + ride.minutes + walk_out) }, ride)
    });
    let (monorail, bus) = (monorail_route(seed, edits, from, t, false), bus_route(seed, edits, from, t));
    let transfer = if monorail.is_some() { None } else { monorail_route(seed, edits, from, t, true) };
    let multi = if monorail.is_some() || transfer.is_some() { None } else { multi_monorail_route(seed, edits, from, t) };
    let ways = [(By::Subway, subway.as_ref().map(|s| s.0.minutes)), (By::Monorail, monorail.as_ref().map(|m| m.minutes)), (By::Bus, bus.as_ref().map(|b| b.minutes)), (By::MonorailTransfer, transfer.as_ref().map(|m| m.minutes)), (By::MonorailMulti, multi.as_ref().map(|m| m.minutes))];
    let best = ways.into_iter().fold((By::Feet, feet), |best, (by, m)| match m { Some(m) if m < best.1 => (by, m), _ => best }).0;
    let n = num_text;
    let end = |out: f64| format!("then {} min on foot. On foot it is {} min.", n(out), n(feet));
    let words = match (best, &subway, &monorail, &bus, &transfer, &multi) {
        (By::MonorailMulti, .., Some(r)) => {
            let legs = r.legs.iter().enumerate().map(|(i, leg)| format!("{}{} to {}.", if i == 0 { "" } else { "Board again at its lift, " }, monorail_words(&leg.from, &leg.to), leg.to.name)).collect::<Vec<_>>().join(" ");
            format!("By monorail with {} changes: about {} min. Walk to {} stop's lift ({} min), {} Then {} min on foot. On foot it is {} min.", r.legs.len() - 1, n(r.minutes), r.from.name, n(r.walk_in), legs, n(r.walk_out), n(feet))
        },
        (By::MonorailTransfer, .., Some(Ride { from, to, via: Some(via), walk_in, walk_out, minutes, .. }), _) => format!("By monorail with one change: about {} min. Walk to {} stop's lift ({} min), {} to {}. Board again at its lift, {} to {}, {}", n(*minutes), from.name, n(*walk_in), monorail_words(from, via), via.name, monorail_words(via, to), to.name, end(*walk_out)),
        (By::Bus, _, _, Some(r), _, _) => format!("By bus: about {} min. Walk to {} ({} min), {} {} to {}, {}", n(r.minutes), r.from.name, n(r.walk_in), bus_line_name(r.from.line), if r.to.block.1 > r.from.block.1 { "south" } else { "north" }, r.to.name, end(r.walk_out)),
        (By::Monorail, _, Some(r), ..) => format!("By monorail: about {} min. Walk to {} stop's lift ({} min), {} to {}, {}", n(r.minutes), r.from.name, n(r.walk_in), monorail_words(&r.from, &r.to), r.to.name, end(r.walk_out)),
        (By::Subway, Some((r, ride)), ..) => format!("By subway: about {} min. Walk to {} station ({} min), {} to {}, {}", n(r.minutes), r.from.name, n(r.walk_in), ride.words(), r.to.name, end(r.walk_out)),
        _ => format!("On foot: about {} min ({} m).", n(feet), n(metres)),
    };
    Route { metres, minutes_on_foot: feet, subway, monorail, bus, transfer, multi, best, words }
}

// ---- the bus -------------------------------------------------------------------------------------------
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BusStop { pub id: String, pub line: i64, pub name: String, pub x: i64, pub z: i64, pub block: (i64, i64), /** On a street its owner closed to traffic. */ pub closed: bool }
/// The stop the generator put on a block's west walk, if it did and the owner left it standing.
pub fn bus_stop(seed: &str, edits: Option<&Edits>, cx: i64, cz: i64) -> Option<BusStop> {
    let block = block_of(seed, cx, cz, edits);
    let p = block.props.iter().find(|p| p.part == "bus_stop" && !p.owner)?;
    let place = district(&block.district_id).map(|d| d.name.to_owned()).or_else(|| Some(edits?.districts.get(&block.district_id)?.name.clone())).unwrap_or_else(|| format!("block {cx}, {cz}"));
    Some(BusStop { id: format!("bus_{cx}_{cz}"), line: cx, name: format!("{place} · block {cx}, {cz}"), x: p.x, z: p.z, block: (cx, cz), closed: block.walk })
}
pub const BUS_REACH: i64 = 12; // blocks either way in the boarding menu
const BUS_SPEED: f64 = 8.0;
/// One bus line is one street running north to south. A stop on a closed street is left out.
pub fn bus_line(seed: &str, edits: Option<&Edits>, cx: i64, cz: i64, reach: i64) -> Vec<BusStop> { (cz - reach..=cz + reach).filter_map(|j| bus_stop(seed, edits, cx, j)).filter(|s| !s.closed).collect() }
pub fn bus_line_name(cx: i64) -> String { if cx >= 0 { format!("Bus {}", cx + 1) } else { format!("Bus W{}", -cx) } }
/// Only nearby stops: three columns beside the rider, five rows around either end, within the boarding
/// menu's reach. A pedestrian-only stretch makes a direct ride unsuitable.
fn bus_route(seed: &str, edits: Option<&Edits>, from: Spot, t: Spot) -> Option<Ride<BusStop>> {
    let (cx, a, b) = (chunk_of(from.0), chunk_of(from.1), chunk_of(t.1));
    if (a - b).abs() > BUS_REACH + 4 || (cx - chunk_of(t.0)).abs() > 2 { return None; }
    let mut stops: HashMap<(i64, i64), Option<BusStop>> = HashMap::new();
    let mut read = |x, z| stops.entry((x, z)).or_insert_with(|| bus_stop(seed, edits, x, z).filter(|s| !s.closed)).clone();
    let mut best: Option<Ride<BusStop>> = None;
    for x in cx - 1..=cx + 1 { for i in a - 2..=a + 2 {
        let Some(start) = read(x, i) else { continue };
        for j in b - 2..=b + 2 {
            if j == i || (j - i).abs() > BUS_REACH { continue; }
            let Some(end) = read(x, j) else { continue };
            let (s, e) = ((start.x as f64, start.z as f64), (end.x as f64, end.z as f64));
            let (walk_in, walk_out, ride_minutes) = (on_foot(along(from, s)), on_foot(along(e, t)), tenth(RIDE_WAIT + (e.1 - s.1).abs() / BUS_SPEED / 60.0));
            let minutes = round(walk_in + ride_minutes + walk_out);
            if best.as_ref().is_some_and(|b| minutes >= b.minutes) || (i.min(j)..=i.max(j)).any(|k| block_of(seed, x, k, edits).walk) { continue; }
            best = Some(Ride { from: start.clone(), to: end, via: None, walk_in, walk_out, ride_minutes, minutes });
        }
    } }
    best
}

// ---- the monorail ------------------------------------------------------------------------------------
/// One line on two beams over the street between the first and the second row of districts, east and
/// west without end, with a stop over the middle block of every district it passes.
pub struct Monorail { pub cz: i64, pub z: f64, pub beam: f64, pub top: f64, pub side: f64, pub door_z: f64 }
const MONO_CZ: i64 = crate::districts::ORIGIN.1 + DISTRICT_CHUNKS;
pub const MONORAIL: Monorail = Monorail { cz: MONO_CZ, z: (MONO_CZ * CHUNK + ROAD / 2) as f64, beam: 6.6, top: 7.1, side: 1.7, door_z: (MONO_CZ * CHUNK + ROAD + 1) as f64 };
const MONO_SPEED: f64 = 13.0;
const MONO_LIMIT: i64 = 4000;
/// A stop over the street, with its lift on the walk south of it at (x, MONORAIL.door_z).
#[derive(Clone, Debug, PartialEq)]
pub struct MonoStop { pub id: String, pub grid: i64, pub name: String, pub x: f64, pub block: (i64, i64) }
impl MonoStop { pub fn door(&self) -> (f64, f64) { (self.x, MONORAIL.door_z) } }
pub fn monorail_stop(seed: &str, edits: Option<&Edits>, dx: i64) -> Option<MonoStop> {
    if dx.abs() > MONO_LIMIT { return None; }
    let cx = district_chunks((dx, 1)).x0 + 1;
    Some(MonoStop { id: format!("mono_{dx}"), grid: dx, name: station_name(seed, edits, dx, 1), x: (cx * CHUNK + ROAD + (CHUNK - ROAD) / 2) as f64, block: (cx, MONO_CZ) })
}
/// The stop whose lift stands within `reach` metres of a point.
pub fn monorail_near(seed: &str, edits: Option<&Edits>, x: f64, z: f64, reach: f64) -> Option<MonoStop> {
    if (z - MONORAIL.door_z).abs() > reach { return None; }
    monorail_stop(seed, edits, district_at(chunk_of(x), MONO_CZ).grid.0).filter(|s| hypot(&[s.x - x, MONORAIL.door_z - z]) <= reach)
}
/// The stops offered at a stop: the first plan's four and those within three districts either way.
fn monorail_range(dx: i64) -> (i64, i64) { ((dx - 3).clamp(-MONO_LIMIT, 0), (dx + 3).clamp(3, MONO_LIMIT)) }
pub fn monorail_stops(seed: &str, edits: Option<&Edits>, dx: i64) -> Vec<MonoStop> { let (lo, hi) = monorail_range(dx); (lo..=hi).filter_map(|i| monorail_stop(seed, edits, i)).collect() }
fn monorail_route(seed: &str, edits: Option<&Edits>, from: Spot, t: Spot, transfer: bool) -> Option<Ride<MonoStop>> {
    let (origin, spacing) = (monorail_stop(seed, edits, 0)?.x, (DISTRICT_CHUNKS * CHUNK) as f64);
    let nearest = |x: f64| monorail_stop(seed, edits, round((x - origin) / spacing) as i64);
    let (start, end) = (nearest(from.0)?, nearest(t.0)?);
    if start.id == end.id { return None; }
    let (lo, hi) = monorail_range(start.grid);
    let direct = (lo..=hi).contains(&end.grid);
    // A second boarding never improves a direct ride, and without one only a direct ride can be chosen.
    if direct == transfer { return None; }
    let via = if transfer {
        // The change nearest the destination that both boarding menus offer.
        let (first, last) = (lo.max(start.grid.min(end.grid) + 1).max(end.grid - 3), hi.min(start.grid.max(end.grid) - 1).min(end.grid + 3));
        if first > last { return None; }
        let via = monorail_stop(seed, edits, if end.grid < start.grid { first } else { last })?;
        let (lo, hi) = monorail_range(via.grid);
        if !(lo..=hi).contains(&end.grid) { return None; }
        Some(via)
    } else { None };
    let (walk_in, walk_out) = (on_foot(along(from, start.door())), on_foot(along(end.door(), t)));
    // A fictional travel estimate, not the length of the ride on screen.
    let ride_minutes = tenth(RIDE_WAIT * if via.is_some() { 2.0 } else { 1.0 } + (end.x - start.x).abs() / MONO_SPEED / 60.0);
    Some(Ride { from: start, to: end, via, walk_in, walk_out, ride_minutes, minutes: round(walk_in + ride_minutes + walk_out) })
}
/// A bounded plan of three or four actual, selectable boardings.
#[derive(Clone, Debug, PartialEq)]
pub struct MonoLeg { pub from: MonoStop, pub to: MonoStop }
#[derive(Clone, Debug, PartialEq)]
pub struct MultiRide { pub from: MonoStop, pub to: MonoStop, pub legs: Vec<MonoLeg>, pub walk_in: f64, pub walk_out: f64, pub ride_minutes: f64, pub minutes: f64 }
fn multi_monorail_route(seed: &str, edits: Option<&Edits>, from: Spot, t: Spot) -> Option<MultiRide> {
    let origin = monorail_stop(seed, edits, 0)?.x;
    let spacing = (DISTRICT_CHUNKS * CHUNK) as f64;
    let nearest = |x: f64| monorail_stop(seed, edits, round((x - origin) / spacing) as i64);
    let (start, end) = (nearest(from.0)?, nearest(t.0)?);
    if start.id == end.id { return None; }
    let mut current = start.clone();
    let mut legs = Vec::new();
    for _ in 0..4 {
        if current.grid == end.grid { break; }
        let (lo, hi) = monorail_range(current.grid);
        let next = if end.grid > current.grid { hi.min(end.grid) } else { lo.max(end.grid) };
        if next == current.grid { return None; }
        let next = monorail_stop(seed, edits, next)?;
        legs.push(MonoLeg { from: current, to: next.clone() });
        current = next;
    }
    if current.grid != end.grid || legs.len() < 3 { return None; }
    let (walk_in, walk_out) = (on_foot(along(from, start.door())), on_foot(along(end.door(), t)));
    let ride_minutes = tenth(RIDE_WAIT * legs.len() as f64 + (end.x - start.x).abs() / MONO_SPEED / 60.0);
    Some(MultiRide { from: start, to: end, legs, walk_in, walk_out, ride_minutes, minutes: round(walk_in + ride_minutes + walk_out) })
}
pub fn monorail_words(from: &MonoStop, to: &MonoStop) -> String {
    match to.grid - from.grid { 0 => "You are already there".into(), n => format!("{} {}", stops_words(n.abs()), if n > 0 { "east" } else { "west" }) }
}
/// The four stops of the first plan as fast-travel entries. Picking one leads to its lift.
pub fn monorail_entries(seed: &str, edits: Option<&Edits>) -> Vec<Found<MonoStop>> {
    (0..4).filter_map(|dx| monorail_stop(seed, edits, dx)).map(|s| Found { kind: "monorail", label: format!("{} stop · monorail", s.name), hay: format!("{0} stop · monorail {0} monorail stop train", s.name), at: s }).collect()
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Car { pub x: f64, pub z: f64, pub y: f64, pub rot: i64 }
/// The numbers a stream puts within reach of a point, for vehicles `spacing` apart.
fn numbers(lo: f64, hi: f64, spacing: f64) -> std::ops::RangeInclusive<i64> { (lo / spacing).ceil() as i64..=(hi / spacing).floor() as i64 }
/// The cars near x at time t (seconds): scenery, from the seed and the clock.
pub fn monorail_cars(seed: &str, x: f64, reach: f64, t: f64) -> Vec<Car> {
    let h = hash_text(&format!("{seed}:monorail"));
    let gap = 380 + h % 90;
    [true, false].into_iter().flat_map(|east| {
        let offset = if east { t * MONO_SPEED + f64::from(h % gap) } else { -t * MONO_SPEED + f64::from((h >> 9) % gap) };
        let spacing = f64::from(gap);
        numbers(x - reach - offset, x + reach - offset, spacing).map(move |k| Car { x: k as f64 * spacing + offset, z: MONORAIL.z + if east { MONORAIL.side } else { -MONORAIL.side }, y: MONORAIL.top, rot: if east { 3 } else { 1 } })
    }).collect()
}

// ---- traffic: scenery ---------------------------------------------------------------------------------
const KINDS: [&str; 8] = ["car", "car", "car", "van", "car", "car", "van", "car"];
pub const PAINT: [&str; 6] = ["#7b7873", "#8a3b35", "#3d5a80", "#c9c4b5", "#2f3a34", "#b08a4a"];
/// What keeps vehicles back that had to brake: how far a lane, and one vehicle, is behind the clock.
pub trait Held { fn lane(&self, lane: &str) -> f64; fn of(&self, vehicle: &str) -> f64; }
#[derive(Clone, Debug, PartialEq)]
pub struct Vehicle { pub part: &'static str, pub x: f64, pub z: f64, pub rot: i64, pub paint: &'static str, pub id: String, pub lane: String, pub speed: f64 }
/// What the traffic asks about the city: whether a block's streets are for people only, and whether a
/// column has a bus line. `density` is the owner's choice of street life; at 1 nothing changes.
pub struct Streets<'a> { pub closed: &'a dyn Fn(i64, i64) -> bool, pub has_bus: &'a dyn Fn(i64) -> bool, pub density: f64, pub held: Option<&'a dyn Held> }
/// The vehicles within `reach` metres of (x, z) at time t (seconds). Each street carries two endless
/// streams at a steady speed; where a vehicle is follows from the seed, so two windows agree.
pub fn traffic(seed: &str, x: f64, z: f64, reach: f64, t: f64, s: &Streets) -> Vec<Vehicle> {
    let (base, side, mut out) = (hash_text(&format!("{seed}:traffic")), CHUNK as f64, Vec::new());
    // north: a street running north to south at column `index`; else west to east at row `index`.
    let mut lane = |north: bool, index: i64, back: bool| {
        let h = mixed(base, &[i64::from(!north), index, i64::from(back)]);
        let (usual, speed, on) = (150 + h % 120, f64::from(7 + (h >> 8) % 5), if back { -1.0 } else { 1.0 });
        let (spacing, phase, centre) = (f64::from(usual) / s.density, f64::from((h >> 16) % usual) / s.density, if north { z } else { x });
        let (offset, id) = (phase + on * t * speed, format!("{}_{index}_{}", u8::from(!north), u8::from(back)));
        let late = s.held.map_or(0.0, |b| b.lane(&id));
        for k in numbers(centre - reach - if back { late } else { 0.0 } - offset, centre + reach + if back { 0.0 } else { late } - offset, spacing) {
            let behind = s.held.filter(|_| late != 0.0).map_or(0.0, |b| b.of(&format!("{id}_{k}")));
            let (at, pick) = (k as f64 * spacing + offset - on * behind, mixed(h, &[k]) as usize);
            if late != 0.0 && (at - centre).abs() > reach { continue; }
            let across = index as f64 * side + if back == north { 5.8 } else { 2.2 };
            let ((vx, vz), (cx, cz)) = if north { ((across, at), (index, chunk_of(at))) } else { ((at, across), (chunk_of(at), index)) };
            if (s.closed)(cx, cz) { continue; }
            let part = if north && pick % 5 == 0 && (s.has_bus)(index) { "bus" } else { KINDS[pick % KINDS.len()] };
            out.push(Vehicle { part, x: vx, z: vz, rot: match (north, back) { (true, true) => 2, (true, false) => 0, (false, true) => 1, _ => 3 }, paint: PAINT[(pick >> 4) % PAINT.len()], id: format!("{id}_{k}"), lane: id.clone(), speed });
        }
    };
    let road = ROAD as f64;
    for (north, v) in [(true, x), (false, z)] { for i in chunk_of(v - reach)..=chunk_of(v + reach) { if (i as f64 * side + road / 2.0 - v).abs() <= reach + road { lane(north, i, false); lane(north, i, true); } } }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_monorail_plans_are_bounded_and_every_leg_is_selectable() {
        let seed = "liminal-city";
        let stop = |grid| monorail_stop(seed, None, grid).unwrap();
        for (a, b, count) in [(0, 9, 3), (0, 12, 4), (5, 12, 3), (-5, -12, 3), (3990, 4000, 4), (-3990, -4000, 4)] {
            let plan = multi_monorail_route(seed, None, stop(a).door(), stop(b).door()).unwrap();
            assert_eq!(plan.legs.len(), count);
            assert_eq!(plan.from.grid, a);
            assert_eq!(plan.to.grid, b);
            let mut previous = a;
            for leg in &plan.legs {
                assert_eq!(leg.from.grid, previous);
                assert_eq!((leg.to.grid - previous).signum(), (b - a).signum());
                assert!(monorail_stops(seed, None, previous).contains(&leg.to));
                previous = leg.to.grid;
            }
            assert_eq!(previous, b);
            assert_eq!(plan.ride_minutes, tenth(RIDE_WAIT * count as f64 + (stop(b).x - stop(a).x).abs() / MONO_SPEED / 60.0));
        }
        for (a, b) in [(0, 13), (5, 18), (-5, -18)] {
            assert!(multi_monorail_route(seed, None, stop(a).door(), stop(b).door()).is_none());
        }
    }
}
