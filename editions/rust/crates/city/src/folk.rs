//! Street folk (src/core/city/folk.mjs): the passers-by of people.rs with company, and with eyes. They
//! stroll, sit, chat, jog, play music and walk a dog among the pigeons, and they react: to the walker, to
//! rain and the hour, to one another, and to what the record says was finished. All of it is scenery.
//! Nobody here is real, an agent or an AI: every line was written in advance (data.json, `lines`), and
//! nothing here reads, saves or starts anything.
use crate::{data::{self, hypot}, districts::{CHUNK, ROAD}, generate::{Block, Origin}, hash_text, kit::hits, mix, mixed, people::passers_by, walks::outward, Rng};
use liminal_base::js;
use std::collections::HashSet;
use std::f64::consts::PI;

pub const NOTE: &str = "Passers-by are scenery: nobody real, and every line they say was written in advance.";
/// What somebody is called on the screen.
pub fn role_words(role: &str) -> &'static str { data::text(&data::table("folkRoles")[role]) }
const TAU: f64 = PI * 2.0;
type Spot = (f64, f64);
fn wrap(a: f64) -> f64 { let t = (a + PI) % TAU; (if t < 0.0 { t + TAU } else { t }) - PI }
/// The yaw that looks along a direction. Whoever turns right round may turn either way, and the last bit
/// of this number decides which: so it is worked out in one way on every computer, the original's too.
fn facing(dx: f64, dz: f64) -> f64 { libm::atan2(dx, -dz) }
fn ease(from: f64, to: f64, k: f64) -> f64 { from + (to - from) * k.min(1.0) }
fn within(a: Spot, b: Spot) -> f64 { hypot(&[a.0 - b.0, a.1 - b.1]) }
pub fn on_road(x: f64, z: f64) -> bool { let strip = |v: f64| v.rem_euclid(CHUNK as f64) < ROAD as f64 - 0.1; strip(x) || strip(z) }
/// The part of the day an hour is in, as far as the streets are concerned.
pub fn part_of_day(hours: f64) -> usize { [5.0, 7.0, 8.0, 10.0, 16.5, 21.0, 23.0].iter().filter(|h| hours >= **h).count() }
/// How many people are out at an hour, against the middle of the day.
pub fn out_at(hours: f64) -> f64 { match hours.rem_euclid(24.0) { h if h < 5.0 => 0.25, h if h < 7.0 => 0.5, h if h < 21.0 => 1.0, h if h < 23.0 => 0.65, _ => 0.4 } }

// ---- who is out in a block ----
/// Muted street clothes. An agent is told apart by its name sign and its light, which no passer-by has.
#[derive(Clone, Debug, PartialEq)]
pub struct Look { pub top: &'static str, pub bottom: &'static str, pub skin: &'static str, pub hair: &'static str, pub hat: &'static str }
#[derive(Clone, Debug, PartialEq)]
pub struct Somebody {
    pub id: String, pub role: &'static str, pub look: Look, pub warm: i64, pub umbrella: bool, pub torch: bool, pub turn: i64, pub height: f64, pub pace: f64, pub phase: f64,
    /// The way they walk there and back, and its length; empty for whoever stays where `at` and `yaw` say.
    pub route: Vec<Spot>, pub metres: f64, pub at: Spot, pub yaw: f64, pub sits: bool,
    pub beside: Option<String>, pub mate: Option<String>, pub hears: Option<String>, pub lane: Spot, /** The colour of a dog. */ pub coat: Option<&'static str>,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Flock { pub id: String, pub x: f64, pub z: f64, pub count: i64, pub turn: i64 }
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Out { pub people: Vec<Somebody>, pub flocks: Vec<Flock> }
fn length_of(route: &[Spot]) -> f64 { route.windows(2).map(|w| within(w[1], w[0])).sum() }
/// Where someone is after `s` metres of a way walked there and back: x, z and yaw.
pub fn on_route(route: &[Spot], metres: f64, s: f64) -> (f64, f64, f64) {
    let span = 2.0 * metres;
    let t = ((s % span) + span) % span;
    let there = t < metres;
    let mut left = if there { t } else { span - t };
    for (i, w) in route.windows(2).enumerate() {
        let ((ax, az), (bx, bz)) = (w[0], w[1]);
        let d = within(w[1], w[0]);
        if left <= d || i + 2 == route.len() {
            let k = if d > 0.0 { (left / d).min(1.0) } else { 0.0 };
            return (ax + (bx - ax) * k, az + (bz - az) * k, if there { facing(bx - ax, bz - az) } else { facing(ax - bx, az - bz) });
        }
        left -= d;
    }
    (route[0].0, route[0].1, 0.0)
}
/// Nobody stands where others walk: whether a point is farther than `room` from every one of these ways.
fn off_way(p: Spot, ways: &[Vec<Spot>], room: f64) -> bool {
    ways.iter().all(|way| way.windows(2).all(|w| {
        let ((ax, az), dx, dz) = (w[0], w[1].0 - w[0].0, w[1].1 - w[0].1);
        let long = dx * dx + dz * dz;
        let k = (((p.0 - ax) * dx + (p.1 - az) * dz) / if long == 0.0 { 1.0 } else { long }).clamp(0.0, 1.0);
        within((ax + dx * k, az + dz * k), p) > room
    }))
}
/// Who is out in a block and which birds are down in it, from the seed, the block as it stands now, how
/// lively the owner wants the streets and the hour. Each place in the list draws its own numbers, so an
/// hour that sends one person home changes nobody else.
pub fn folk_of(seed: &str, block: &Block, density: f64, hours: f64) -> Out {
    let (cx, cz) = (block.cx, block.cz);
    let (x0, z0, side, road) = ((cx * CHUNK) as f64, (cz * CHUNK) as f64, CHUNK as f64, ROAD as f64);
    let (base, busy) = (mixed(hash_text(&format!("{seed}:folk")), &[cx, cz]), out_at(hours));
    let slot = |n: usize| Rng::new(mix(base, &[n as i32]));
    let draw = |r: &mut Rng, n: usize| r.below(n) as f64;
    let chance = |r: &mut Rng, percent: f64| draw(r, 100) < (percent * density * busy).min(97.0);
    let clear = |(x, z): Spot, r: f64| !block.buildings.iter().any(|b| x + r > b.x as f64 && x - r < (b.x + b.w) as f64 && z + r > b.z as f64 && z - r < (b.z + b.d) as f64) && !block.props.iter().any(|p| hits(p.part, (p.x as f64, p.z as f64), p.rot, (x, z), r));
    let in_block = |(x, z): Spot| x > x0 + road + 0.4 && x < x0 + side && z > z0 + road + 0.4 && z < z0 + side;
    let clear_way = |route: &[Spot]| {
        let (n, mut s) = (length_of(route), 0.0);
        while s <= n { let p = on_route(route, if n == 0.0 { 1.0 } else { n }, s); if !clear((p.0, p.1), 0.3) { return false; } s += 0.8; }
        true
    };
    let mut out = Out::default();
    // A person on a way, or standing in a place; what is told of them otherwise is changed after.
    let person = |id: String, role: &'static str, n: usize| {
        let mut r = slot(1000 + n);
        let mut pick = |list: &str| { let l = data::table("wardrobe")[list].as_array().expect("a wardrobe"); data::text(&l[r.below(l.len())]) };
        let look = Look { top: pick("tops"), bottom: pick("bottoms"), skin: pick("skin"), hair: pick("hair"), hat: pick("hats") };
        let mut n = |n: usize| r.below(n) as i64;
        let (warm, umbrella, torch, turn, height, phase) = (n(100), n(3) != 0, n(3) == 0, n(997), 0.93 + n(13) as f64 / 100.0, n(1000) as f64);
        Somebody { id, role, look, warm, umbrella, torch, turn, height, pace: 1.1, phase, route: Vec::new(), metres: 0.0, at: (0.0, 0.0), yaw: 0.0, sits: false, beside: None, mate: None, hears: None, lane: (0.0, 0.0), coat: None }
    };
    let walking = |p: Somebody, route: &[Spot], pace: f64| Somebody { metres: length_of(route), route: route.to_vec(), pace, ..p };
    let id = |tail: String| format!("f_{cx}_{cz}_{tail}");
    let way_of = |w: &crate::people::Passer| { let (f, a, b) = (w.fixed as f64, w.from as f64, w.to as f64); if w.along_x { vec![(a, f), (b, f)] } else { vec![(f, a), (f, b)] } };
    // The usual walkers stay who and where they always were; some have a friend beside them.
    for (i, w) in passers_by(seed, cx, cz, density).iter().enumerate() {
        let route = way_of(w);
        if !clear_way(&route) { continue; }
        out.people.push(Somebody { phase: w.phase as f64, ..walking(person(w.id.clone(), "walker", i), &route, w.speed) });
        if chance(&mut slot(10 + i), 35.0) {
            out.people.push(Somebody { phase: w.phase as f64, beside: Some(w.id.clone()), lane: if w.along_x { (0.0, -0.85) } else { (-0.85, 0.0) }, ..walking(person(id(format!("w{i}")), "friend", 20 + i), &route, w.speed) });
        }
    }
    let far = side - 1.2;
    let bend = vec![(x0 + road + 3.0, z0 + far), (x0 + far, z0 + far), (x0 + far, z0 + road + 3.0)];
    let (plaza, corner) = (block.pattern == "plaza", clear_way(&bend));
    let open = plaza || block.pattern == "park";
    if corner {
        let mut r = slot(40);
        if chance(&mut r, if (5.5..10.0).contains(&hours) || (16.5..21.0).contains(&hours) { 24.0 } else { 6.0 }) { let pace = 2.7 + draw(&mut r, 5) / 10.0; out.people.push(Somebody { umbrella: false, ..walking(person(id("j".into()), "jogger", 40), &bend, pace) }); }
        let mut r = slot(41);
        if chance(&mut r, if open || block.zone == "suburb" || block.zone == "housing" { 34.0 } else { 14.0 }) { let pace = 1.0 + draw(&mut r, 3) / 10.0; out.people.push(Somebody { coat: Some(["#6b4a2b", "#2b2723", "#c9b18a", "#8a8078"][r.below(4)]), ..walking(person(id("d".into()), "dog", 41), &bend, pace) }); }
    }
    // The ways of this block at its liveliest, whatever the hour and the setting.
    let ways: Vec<_> = passers_by(seed, cx, cz, 2.0).iter().map(way_of).chain([bend.clone()]).collect();
    // Two neighbours by a door that is not an agent's workplace, on the side of it where they are in nobody's way.
    let doors: Vec<_> = block.buildings.iter().filter(|b| b.origin == Origin::Generated).collect();
    let mut r = slot(42);
    if !doors.is_empty() && chance(&mut r, 45.0) {
        let b = doors[r.below(doors.len())];
        let ((ox, oz), first) = (outward(b), if r.below(2) == 1 { 1.0 } else { -1.0 });
        for s in [first, -first] {
            let (mx, mz) = (b.door.0 as f64 + ox * 1.9 + oz * s * 3.4, b.door.1 as f64 + oz * 1.9 + ox * s * 3.4);
            let spots = [(mx + oz * 0.6, mz + ox * 0.6), (mx - oz * 0.6, mz - ox * 0.6)];
            if !spots.iter().all(|p| in_block(*p) && clear(*p, 0.3) && off_way(*p, &ways, 1.0)) { continue; }
            for (i, p) in spots.iter().enumerate() {
                let to = spots[1 - i];
                out.people.push(Somebody { at: *p, yaw: facing(to.0 - p.0, to.1 - p.1), beside: (i == 1).then(|| id("c0".into())), mate: Some(id(format!("c{}", 1 - i))), ..person(id(format!("c{i}")), "chatter", 42 + i) });
            }
            break;
        }
    }
    // Benches are sat on.
    for (i, p) in block.props.iter().filter(|p| p.part == "bench").take(6).enumerate() {
        let mut r = slot(60 + i);
        let (fx, fz) = [(0.0, 1.0), (-1.0, 0.0), (0.0, -1.0), (1.0, 0.0)][p.rot.rem_euclid(4) as usize];
        let (half, two) = (if r.below(2) == 1 { 0.58 } else { -0.58 }, r.below(100) < 40);
        if !chance(&mut r, 52.0) { continue; }
        for (k, o) in [half, -half].into_iter().take(if two { 2 } else { 1 }).enumerate() {
            out.people.push(Somebody { at: (p.x as f64 + fz * o + fx * 0.04, p.z as f64 - fx * o + fz * 0.04), yaw: facing(fx, fz), sits: true, mate: two.then(|| id(format!("b{i}{}", 1 - k))), beside: (two && k == 1).then(|| id(format!("b{i}0"))), ..person(id(format!("b{i}{k}")), "sitter", 60 + i * 2 + k) });
        }
    }
    if !open { return out; }
    let (mx, mz) = (x0 + 36.0, z0 + 36.0);
    let round = |first: f64, radius: f64, room: f64| (0..16).map(|k| { let a = first + if k % 2 == 1 { -1.0 } else { 1.0 } * (f64::from(k) / 2.0).ceil() * 0.4; (mx + a.cos() * radius, mz + a.sin() * radius) }).find(|p| in_block(*p) && clear(*p, room));
    // A busker with a few people listening. The stage is where they stand at the liveliest: no stroller's
    // way leads through it, at any hour.
    let mut stage = Vec::new();
    if let Some(spot) = round(1.05, 9.0, 0.9) {
        let yaw = facing(spot.0 - mx, spot.1 - mz);
        stage.push(spot);
        for i in 0..4 { let a = yaw + if i % 2 == 1 { 0.55 } else { -0.5 } * (1.0 + f64::from(i >> 1) * 0.7); let d = 2.7 + f64::from(i % 3) * 0.5; stage.push((spot.0 + a.sin() * d, spot.1 - a.cos() * d)); }
        let mut r = slot(80);
        if (8.0..23.0).contains(&hours) && if plaza { density >= 1.0 || r.below(2) == 1 } else { chance(&mut r, 40.0) } {
            out.people.push(Somebody { at: spot, yaw, ..person(id("m".into()), "busker", 80) });
            for (i, p) in stage.iter().skip(1).take(js::round(2.0 * density) as usize).enumerate().filter(|(_, p)| in_block(**p) && clear(**p, 0.3)) {
                out.people.push(Somebody { at: *p, yaw: facing(spot.0 - p.0, spot.1 - p.1), hears: Some(id("m".into())), ..person(id(format!("l{i}")), "listener", 81 + i) });
            }
        }
    }
    // Strollers who cross the open ground from one free spot to another.
    for i in 0..js::round(if plaza { 4.0 } else { 3.0 } * density) as usize {
        let mut r = slot(90 + i);
        if !chance(&mut r, 80.0) { continue; }
        for _ in 0..10 {
            let mut p = || { let x = x0 + 11.0 + draw(&mut r, 50); (x, z0 + 11.0 + draw(&mut r, 50)) };
            let way = [p(), p()];
            if within(way[0], way[1]) < 16.0 || !clear_way(&way) || !stage.iter().all(|p| off_way(*p, &[way.to_vec()], 0.9)) { continue; }
            let pace = 0.9 + draw(&mut r, 5) / 10.0;
            out.people.push(walking(person(id(format!("s{i}")), "stroller", 90 + i), &way, pace));
            break;
        }
    }
    let mut r = slot(120);
    if let Some((x, z)) = round(2.02, 9.4, 1.1).filter(|_| plaza || r.below(100) < 65).filter(|_| (5.0..21.0).contains(&hours)) { out.flocks.push(Flock { id: format!("b_{cx}_{cz}"), x, z, count: 7 + r.below(5) as i64, turn: r.below(997) as i64 }); }
    out
}

// ---- what they say ----
fn lines(name: &str) -> Vec<&'static str> { data::table("lines")[name].as_array().map_or(Vec::new(), |l| l.iter().map(data::text).collect()) }
/// The sky and the hour somebody speaks of.
#[derive(Clone, Copy, Debug, Default)]
pub struct Air<'a> { pub fall: &'a str, pub kind: &'a str, pub hours: f64 }
/// What the view knows and a line may use: the nearest station and where it lies, a place that is
/// waiting for the owner, the name of the district. Empty when it is not known.
#[derive(Clone, Copy, Debug, Default)]
pub struct Facts<'a> { pub air: Air<'a>, pub station: &'a str, pub way: &'a str, pub waiting: &'a str, pub place: &'a str }
fn greeting(a: Air) -> &'static str {
    match a.hours {
        h if (5.0..7.0).contains(&h) && a.fall != "rain" && a.fall != "snow" && a.kind != "fog" => "early",
        _ if a.fall == "rain" => "rain", _ if a.fall == "snow" => "snow", _ if a.kind == "fog" => "fog",
        h if !(5.0..22.0).contains(&h) => "night", h if h < 12.0 => "morning", h if h < 18.0 => "day", _ => "evening",
    }
}
/// What somebody may say in greeting: an umbrella is spoken of only by who carries one.
fn hellos(p: &Somebody, a: Air) -> Vec<&'static str> { let k = greeting(a); let mut l = lines(k); if k == "rain" && p.umbrella { l.extend(lines("umbrella")); } l }
fn fill(line: &str, facts: &[(&str, &str)]) -> String { facts.iter().fold(line.to_owned(), |l, (k, v)| l.replace(&format!("{{{k}}}"), v)) }
/// The way from one point to another in words a passer-by would use.
pub fn way_words(dx: f64, dz: f64) -> String {
    let (ew, ns) = (if dx > 0.0 { "east" } else { "west" }, if dz > 0.0 { "south" } else { "north" });
    let side = if dx.abs() > 2.4 * dz.abs() { ew.to_owned() } else if dz.abs() > 2.4 * dx.abs() { ns.to_owned() } else { format!("{ns}-{ew}") };
    match js::round(hypot(&[dx, dz]) / CHUNK as f64) { b if b < 1.0 => format!("right here, just {side}"), 1.0 => format!("a block {side}"), b => format!("{b} blocks {side}") }
}

// ---- how they behave ----
/// How near the walker stands to say hello, in metres.
pub const GREET_REACH: f64 = 2.2;
/// A walker faster than this is running.
const SPRINT: f64 = 6.5;
/// How far aside is far enough.
const ROOM: f64 = 0.95;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode { Go, Heed, Glare, Cheer, Chat, Listen }
#[derive(Clone, Debug, PartialEq)]
pub struct Dog { pub x: f64, pub z: f64, pub yaw: f64, pub stride: f64, pub sits: bool, pub glad: bool, pub bark: Option<f64> }
/// Somebody out on the street, as they are now. `act` is a gesture (startle, wave, clap, talk) begun at `act_at`.
#[derive(Clone, Debug)]
pub struct Actor {
    pub p: Somebody, s: f64, pub x: f64, pub z: f64, pub yaw: f64, pub head: f64, o: Spot, t: Spot, hold: f64, pub v: f64, m: Spot, pub stride: f64, pub act: &'static str, pub act_at: f64, act_until: f64, pub mode: Mode, until: f64, look: Option<Spot>, mate: Option<String>,
    met: u32, said: i32, greeted: bool, calm: f64, fright: f64, tail: f64, chat_at: f64, pub umbrella: f64, wet_at: f64, news: String, knows: HashSet<String>, clap_at: f64, cheers: String, cheered: String, dread: f64, chatted: f64, heard_at: f64, reply: Option<(f64, &'static str)>, heard: f64, pub say: String, say_until: f64, told: u32, pub away: f64, pub dog: Option<Dog>,
}
impl Actor { fn free(&self) -> bool { self.mode == Mode::Go } fn at(&self) -> Spot { (self.x, self.z) } pub fn route(&self) -> bool { !self.p.route.is_empty() } }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Wings { Down, Up, Landing }
#[derive(Clone, Debug)]
struct Birds { f: Flock, state: Wings, at: f64, until: f64, land: f64, dir: f64 }
/// A pigeon: `wings` is None on the ground, else how far they are up (-1 to 1).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bird { pub x: f64, pub y: f64, pub z: f64, pub yaw: f64, pub wings: Option<f64>, pub peck: bool }
/// Something the record says was just finished, and where.
#[derive(Clone, Debug, PartialEq)]
pub struct News { pub id: String, pub x: f64, pub z: f64, pub name: String }
/// The world the crowd is told about each step: the walker (place, heading, metres a second, whether it is
/// out on the street and for how long it has stood still), the air, what stands in the way, where a road
/// is closed to traffic, what was just finished, and whether motion is reduced: then nobody moves.
pub struct Street<'a> { pub at: Spot, pub yaw: f64, pub v: Spot, pub there: bool, pub still: f64, pub air: Air<'a>, pub solid: &'a dyn Fn(f64, f64, f64) -> bool, pub paved: &'a dyn Fn(f64, f64) -> bool, pub news: &'a [News], pub calm: bool }
struct Made { cx: i64, cz: i64, out: Out, stamp: String, edition: i64 }
/// The crowd near the walker. `visit` brings in the blocks around it, `step` moves everybody.
#[derive(Default)]
pub struct Crowd {
    pub people: Vec<Actor>, flocks: Vec<Birds>, blocks: Vec<Made>, clock: f64, /** The time of whatever moves by itself; it stands still when nobody moves. */ pub wing: f64, next_hello: Option<f64>, count: u32, raining: Option<bool>, quiet: bool,
}
impl Crowd {
    pub fn new() -> Self { Self::default() }
    pub fn clock(&self) -> f64 { self.clock }
    pub fn clear(&mut self) { self.people.clear(); self.flocks.clear(); self.blocks.clear(); self.raining = None; }
    fn find(&self, id: Option<&String>) -> Option<usize> { let id = id?; self.people.iter().position(|a| a.p.id == *id) }
    fn pick(&mut self, i: usize, list: &[&'static str]) -> &'static str { let a = &mut self.people[i]; let n = mix(hash_text(&a.p.id), &[a.p.turn as i32, a.said]) as usize % list.len(); a.said += 1; list[n] }
    fn say(&mut self, i: usize, text: impl Into<String>, seconds: f64) { self.count += 1; let a = &mut self.people[i]; a.say = text.into(); a.say_until = self.clock + seconds; a.told = self.count; }
    fn act(&mut self, i: usize, what: &'static str, seconds: f64) { if !self.quiet { let a = &mut self.people[i]; a.act = what; a.act_at = self.clock; a.act_until = self.clock + seconds; } }
    fn stop(&mut self, i: usize, mode: Mode, seconds: f64, look: Option<Spot>) { let a = &mut self.people[i]; a.mode = mode; a.until = self.clock + seconds; a.look = look; }
    fn go(&mut self, i: usize) {
        let a = &mut self.people[i];
        a.mode = Mode::Go; a.look = None;
        let (id, mate) = (a.p.id.clone(), a.mate.take());
        if let Some(m) = self.find(mate.as_ref()).filter(|m| self.people[*m].mate.as_ref() == Some(&id)) { self.go(m); }
    }
    fn born(&self, p: Somebody, seconds: f64, wet: bool) -> Actor {
        let s = if p.route.is_empty() { 0.0 } else { (seconds * p.pace + p.phase) % (2.0 * p.metres) };
        let at = if p.route.is_empty() { (p.at.0, p.at.1, p.yaw) } else { on_route(&p.route, p.metres, s) };
        let (x, z) = (at.0 + p.lane.0, at.1 + p.lane.1);
        Actor { s, x, z, yaw: at.2, head: 0.0, o: (0.0, 0.0), t: (0.0, 0.0), hold: 0.0, v: if p.route.is_empty() { 0.0 } else { p.pace }, m: (0.0, 0.0), stride: 0.0, act: "", act_at: 0.0, act_until: 0.0, mode: Mode::Go, until: 0.0, look: None, mate: None,
            met: 0, said: 0, greeted: false, calm: 0.0, fright: -99.0, tail: 0.0, chat_at: 6.0 + (p.turn % 14) as f64, umbrella: f64::from(u8::from(wet && p.umbrella)), wet_at: 0.0, news: String::new(), knows: HashSet::new(), clap_at: 0.0, cheers: String::new(), cheered: String::new(), dread: 0.0, chatted: 0.0, heard_at: 0.0, reply: None, heard: -99.0, say: String::new(), say_until: 0.0, told: 0, away: f64::INFINITY,
            dog: (p.role == "dog").then(|| Dog { x: x + 0.7, z: z + 0.4, yaw: at.2, stride: 0.0, sits: false, glad: false, bark: None }), p }
    }
    fn leave(&mut self, out: &Out, unless: impl Fn(&str) -> bool) {
        self.people.retain(|a| unless(&a.p.id) || !out.people.iter().any(|p| p.id == a.p.id));
        self.flocks.retain(|f| unless(&f.f.id) || !out.flocks.iter().any(|p| p.id == f.f.id));
    }
    /// The walker's company changes with its place: blocks that came near bring their people, blocks left
    /// behind take theirs along. `stamp` is the part of the day they were made for: once it has passed, a
    /// block's people change over, but never while one of them is near enough to be seen going. `edition`
    /// is the saved city they were made for: whoever is the same person in the same place stays.
    pub fn visit(&mut self, near: &[(i64, i64)], make: impl Fn(i64, i64) -> Out, seconds: f64, wet: bool, stamp: &str, edition: i64) {
        for &(cx, cz) in near {
            let old = self.blocks.iter().position(|b| (b.cx, b.cz) == (cx, cz));
            if old.is_some_and(|i| { let b = &self.blocks[i]; b.edition == edition && (b.stamp == stamp || b.out.people.iter().any(|p| self.people.iter().any(|a| a.p.id == p.id && a.away < 50.0))) }) { continue; }
            let made = Made { cx, cz, out: make(cx, cz), stamp: stamp.into(), edition };
            if let Some(i) = old {
                let b = std::mem::replace(&mut self.blocks[i], made);
                let made = std::mem::take(&mut self.blocks[i].out);
                if b.edition != edition {
                    self.people.retain(|a| { let (was, now) = (b.out.people.iter().find(|p| p.id == a.p.id), made.people.iter().find(|p| p.id == a.p.id)); was.is_none() || now.is_none() || was == now });
                    self.flocks.retain(|f| { let (was, now) = (b.out.flocks.iter().find(|p| p.id == f.f.id), made.flocks.iter().find(|p| p.id == f.f.id)); was.is_none() || now.is_none() || was == now });
                }
                self.leave(&b.out, |id| made.people.iter().any(|p| p.id == id) || made.flocks.iter().any(|f| f.id == id));
                self.blocks[i].out = made;
            } else { self.blocks.push(made); }
            let i = old.unwrap_or(self.blocks.len() - 1);
            let new: Vec<_> = self.blocks[i].out.people.iter().filter(|p| !self.people.iter().any(|a| a.p.id == p.id)).cloned().collect();
            for p in new { let a = self.born(p, seconds, wet); self.people.push(a); }
            for f in &self.blocks[i].out.flocks { if !self.flocks.iter().any(|b| b.f.id == f.id) { self.flocks.push(Birds { f: f.clone(), state: Wings::Down, at: 0.0, until: 0.0, land: 0.0, dir: if f.turn % 2 == 1 { 1.0 } else { -1.0 } }); } }
        }
        let (keep, gone): (Vec<_>, Vec<_>) = std::mem::take(&mut self.blocks).into_iter().partition(|b| near.contains(&(b.cx, b.cz)));
        self.blocks = keep;
        for b in gone { self.leave(&b.out, |_| false); }
    }
    pub fn step(&mut self, dt: f64, w: &Street) {
        self.clock += dt; self.quiet = w.calm;
        let (clock, wet) = (self.clock, w.air.fall == "rain");
        if w.calm {
            for a in &mut self.people { a.v = 0.0; a.act = ""; a.umbrella = f64::from(u8::from(wet && a.p.umbrella)); a.away = within(w.at, a.at()); if clock >= a.say_until { a.say.clear(); } }
            for f in &mut self.flocks { f.state = Wings::Down; }
            self.raining = Some(wet);
            return;
        }
        self.wing += dt;
        let speed = if w.there { hypot(&[w.v.0, w.v.1]) } else { 0.0 };
        let (running, starts) = (speed > SPRINT, wet && self.raining == Some(false));
        if self.raining != Some(wet) { for a in &mut self.people { a.wet_at = if self.raining.is_none() { clock } else { clock + (a.p.turn % 50) as f64 / 10.0 }; } self.raining = Some(wet); }
        let open = |x: f64, z: f64| !(w.solid)(x, z, 0.28) && !(on_road(x, z) && !(w.paved)(x, z));
        self.meet(w);
        for i in 0..self.people.len() { self.one(i, dt, w, running, wet, starts, &open); }
        self.apart(dt, &open);
        self.fly(w, speed);
    }
    #[allow(clippy::too_many_arguments)] // one person's moment: everything it depends on, worked out once for all of them
    fn one(&mut self, i: usize, dt: f64, w: &Street, running: bool, wet: bool, starts: bool, open: &dyn Fn(f64, f64) -> bool) {
        let clock = self.clock;
        let p = self.people[i].p.clone();
        let (turn, route) = (p.turn as f64, !p.route.is_empty());
        let (dx, dz) = (w.at.0 - self.people[i].x, w.at.1 - self.people[i].z);
        let d = hypot(&[dx, dz]);
        let (seen, to_walker) = (w.there && d < 14.0, facing(dx, dz));
        let side = wrap(to_walker - self.people[i].yaw);
        let lead = if p.role == "friend" { self.find(p.beside.as_ref()) } else { None };
        { let a = &mut self.people[i]; a.away = if w.there { d } else { f64::INFINITY }; if clock >= a.say_until { a.say.clear(); } if !a.act.is_empty() && clock >= a.act_until { a.act = ""; } }
        if !self.people[i].free() && clock >= self.people[i].until { self.go(i); }
        if self.people[i].mode == Mode::Heed && (!w.there || d > 4.6) { self.go(i); }
        // ---- the walker
        let mut gaze = None;
        if seen {
            // How close the two will pass, if both go on as they do now.
            let a = &mut self.people[i];
            let (qx, qz, ux, uz) = (-dx, -dz, a.m.0 - w.v.0, a.m.1 - w.v.1);
            let uu = ux * ux + uz * uz;
            let when = if uu > 0.04 { -(qx * ux + qz * uz) / uu } else { -1.0 };
            let (mut cx, mut cz) = (qx + ux * when, qz + uz * when);
            let mut miss = hypot(&[cx, cz]);
            if !p.sits && when > 0.0 && when < 1.5 && miss < ROOM && d < 9.0 {
                if miss < 0.08 { let (k, n) = (if p.turn % 2 == 1 { 1.0 } else { -1.0 }, uu.sqrt()); cx = -uz / n * k; cz = ux / n * k; miss = 1.0; a.t = (a.o.0 + cx * ROOM, a.o.1 + cz * ROOM); }
                else { a.t = (a.o.0 + cx / miss * (ROOM - miss), a.o.1 + cz / miss * (ROOM - miss)); }
                a.hold = clock + 0.9;
            } else if !p.sits && d < 0.62 && d > 0.01 { a.t = (a.o.0 - dx / d * (0.7 - d), a.o.1 - dz / d * (0.7 - d)); a.hold = clock + 0.7; }
            if running && when > 0.0 && when < 0.9 && miss < 1.25 && clock - a.fright > 4.0 {
                a.fright = clock; a.greeted = true;
                self.act(i, "startle", 0.9);
                let text = self.pick(i, &lines("startled")); self.say(i, text, 1.8);
                let who = lead.unwrap_or(i); // friends stop together
                if !self.people[who].free() { self.go(who); }
                if let Some(g) = &mut self.people[i].dog { g.bark = Some(clock); }
                self.stop(who, Mode::Glare, if p.role == "jogger" { 0.5 } else { 1.9 }, None);
            }
            if d < 4.0 + p.warm as f64 / 20.0 && side.abs() < 2.1 { gaze = Some(side); }
            // The walker's look is on them, and theirs on the walker: some wave, some say hello.
            let a = &self.people[i];
            if a.free() && !a.greeted && p.warm < 62 && d > 1.3 && d < 6.5 && side.abs() < 1.3 && wrap(facing(-dx, -dz) - w.yaw).abs() < 0.7 && clock >= self.next_hello.unwrap_or(1.5) {
                self.people[i].greeted = true; self.next_hello = Some(clock + 5.0);
                self.act(i, "wave", 1.7);
                if p.warm < 38 || p.role == "busker" { let text = self.pick(i, &hellos(&p, w.air)); self.say(i, text, 3.4); }
            }
            // Somebody who stands in their way gets their attention, for a while.
            if route && lead.is_none() && p.role != "jogger" && self.people[i].free() && w.still > 0.5 && d < 2.4 && side.abs() < 1.7 && clock >= self.people[i].calm {
                self.people[i].calm = clock + 30.0;
                self.stop(i, Mode::Heed, 7.0, None);
                if !self.people[i].greeted { self.people[i].greeted = true; let text = self.pick(i, &hellos(&p, w.air)); self.say(i, text, 3.4); }
            }
            // Walked behind for a while, they turn round.
            let a = &mut self.people[i];
            a.tail = if route && !running && d < 4.5 && side.abs() > 2.0 && a.v > 0.3 { a.tail + dt } else { (a.tail - dt * 2.0).max(0.0) };
            if a.tail > 6.0 && a.free() && lead.is_none() && clock - a.heard > 40.0 {
                a.tail = 0.0; a.heard = clock; a.greeted = true;
                let text = self.pick(i, &lines("followed")); self.say(i, text, 3.4);
                self.stop(i, Mode::Heed, 3.5, None);
            }
        } else { self.people[i].tail = 0.0; }
        // ---- the city
        let a = &mut self.people[i];
        if starts && p.warm % 4 == 0 && a.away < 18.0 && a.free() { a.dread = a.wet_at; }
        if a.dread != 0.0 && clock >= a.dread { a.dread = 0.0; let text = self.pick(i, &lines("begins")); self.say(i, text, 2.6); }
        let a = &mut self.people[i];
        if let Some(n) = w.news.iter().find(|n| !a.knows.contains(&n.id) && within((n.x, n.z), a.at()) < 45.0).filter(|_| (a.free() || a.mode == Mode::Cheer) && p.role != "jogger") {
            let late = (p.turn % 15) as f64 / 10.0;
            a.knows.insert(n.id.clone()); a.news = n.id.clone(); a.clap_at = clock + late; a.cheers = n.name.clone();
            if lead.is_none() { self.stop(i, Mode::Cheer, 4.0 + late, Some((n.x, n.z))); }
        }
        if self.people[i].clap_at != 0.0 && clock >= self.people[i].clap_at {
            self.people[i].clap_at = 0.0;
            self.act(i, "clap", 2.4 + (p.turn % 12) as f64 / 10.0);
            let a = &self.people[i];
            if a.away < 20.0 && !self.people.iter().any(|b| b.cheered == a.news) { let (news, name) = (a.news.clone(), a.cheers.clone()); self.people[i].cheered = news; let text = fill(self.pick(i, &lines("finished")), &[("name", &name)]); self.say(i, text, 4.5); }
        }
        let a = &mut self.people[i];
        if p.role == "busker" && a.away < 16.0 && a.say.is_empty() && clock >= a.chat_at { a.chat_at = clock + 4.0 + (p.turn % 5) as f64; let text = self.pick(i, &lines("tune")); self.say(i, text, 1.6); }
        // Two who are together talk now and then, when somebody is near enough to overhear it.
        if let Some(m) = self.find(p.mate.as_ref()).filter(|_| p.beside.is_none()) {
            let a = &self.people[i];
            if a.away < 14.0 && a.say.is_empty() && self.people[m].say.is_empty() && clock >= a.chat_at && a.away > 2.0 { self.people[i].chat_at = clock + 11.0 + (p.turn % 10) as f64; self.talk_over(i, m); }
        }
        if let Some((_, text)) = self.people[i].reply.filter(|r| clock >= r.0) { if self.people[i].say.is_empty() { self.say(i, text, 2.8); self.act(i, "talk", 1.6); } self.people[i].reply = None; }
        // ---- moving
        let a = &self.people[i];
        let mut want = 0.0;
        let mut face = (!route).then_some(p.yaw);
        if route && (a.free() || (a.mode == Mode::Glare && p.role == "jogger")) { want = p.pace * if wet && !p.umbrella && clock >= a.wet_at { 1.5 } else if w.air.fall == "snow" { 0.85 } else { 1.0 }; }
        let toward = |to: Spot| facing(to.0 - a.x, to.1 - a.z);
        if matches!(a.mode, Mode::Heed | Mode::Glare) { face = Some(if p.sits { p.yaw } else { to_walker }); } else if let Some(l) = a.look { face = Some(if p.sits { p.yaw } else { toward(l) }); }
        if a.mode == Mode::Chat { if let Some(m) = self.find(a.mate.as_ref()) { face = Some(toward(self.people[m].at())); } }
        let ahead = lead.map(|l| { let b = &self.people[l]; (b.s, b.v, b.free(), b.mode, b.look, b.yaw, b.at()) });
        let mut v = a.v;
        if let Some((_, its, free, mode, look, yaw, _)) = ahead {
            if a.free() { v = its; if !free { face = Some(if matches!(mode, Mode::Heed | Mode::Glare) { to_walker } else if let Some(l) = look { toward(l) } else { yaw }); } } else { v = ease(v, 0.0, dt * 6.0); }
        } else { v = if (want - v).abs() < 0.02 { want } else { ease(v, want, dt * 5.0) }; }
        let a = &mut self.people[i];
        a.v = v;
        let (was, mut base, mut along) = (a.at(), p.at, None);
        if route { a.s = ahead.map_or_else(|| (a.s + a.v * dt) % (2.0 * p.metres), |l| l.0); let at = on_route(&p.route, p.metres, a.s); base = (at.0 + p.lane.0, at.1 + p.lane.1); along = Some(at.2); }
        if clock > a.hold { a.t = (0.0, 0.0); }
        let reach = hypot(&[a.t.0, a.t.1]);
        if reach > 1.9 { a.t.0 *= 1.9 / reach; a.t.1 *= 1.9 / reach; }
        let (ex, ez) = (a.t.0 - a.o.0, a.t.1 - a.o.1);
        let e = hypot(&[ex, ez]);
        let most = if clock - a.fright < 0.8 { 4.5 } else if clock > a.hold { 0.7 } else { 2.0 } * dt;
        if e > 1e-4 {
            let k = (most / e).min(1.0);
            let (nx, nz) = (a.o.0 + ex * k, a.o.1 + ez * k);
            // A step aside never ends in a wall or in the road; coming back to the way is always allowed.
            if clock > a.hold || open(base.0 + nx, base.1 + nz) { a.o = (nx, nz); } else if open(base.0 + nx, base.1 + a.o.1) { a.o.0 = nx; } else if open(base.0 + a.o.0, base.1 + nz) { a.o.1 = nz; } else { a.t = (-a.t.0, -a.t.1); }
        }
        a.x = base.0 + a.o.0; a.z = base.1 + a.o.1;
        let (mx, mz) = (a.x - was.0, a.z - was.1);
        let moved = hypot(&[mx, mz]);
        a.m = if dt > 0.0 { (mx / dt, mz / dt) } else { (0.0, 0.0) };
        a.stride = if moved > if dt > 0.0 { 0.0005 } else { 0.0 } && a.v + e > 0.05 { a.stride + moved * 2.4 } else { 0.0 };
        let heading = face.or(along).unwrap_or(a.yaw);
        a.yaw = wrap(a.yaw + wrap(heading - a.yaw) * (dt * if a.act == "startle" { 14.0 } else { 7.0 }).min(1.0));
        // Eyes: on the walker, on a friend, or idly about.
        if let Some(l) = ahead.filter(|_| gaze.is_none() && a.free()) { gaze = Some(if (clock * 0.4 + turn).sin() > 0.2 { wrap(facing(l.6.0 - a.x, l.6.1 - a.z) - a.yaw) } else { 0.0 }); }
        if gaze.is_none() && p.role == "listener" { gaze = Some((self.wing * 2.1 + turn).sin() * 0.32); } // to the music; clapping is for finished work alone
        let gaze = gaze.unwrap_or_else(|| if (clock * 0.5 + turn).sin() > 0.75 { if p.turn % 2 == 1 { 0.7 } else { -0.7 } } else { 0.0 });
        a.head = ease(a.head, wrap(gaze).clamp(-1.25, 1.25), dt * 6.0);
        a.umbrella = (a.umbrella + if wet && p.umbrella && clock >= a.wet_at { 1.0 } else { -1.0 } * dt * 2.5).clamp(0.0, 1.0);
        if a.dog.is_some() { heel(a, dt, w, d, seen, clock); }
    }
    /// Two lines of a written exchange: the first now, the second a moment later.
    fn talk_over(&mut self, a: usize, b: usize) {
        let (one, two) = self.pick(a, &lines("chats")).split_once('|').expect("a line and its answer");
        self.say(a, one, 2.6); self.act(a, "talk", 1.6);
        self.people[b].reply = Some((self.clock + 2.3, two));
    }
    /// Two walkers who meet stop for a word, if they are the kind who do. Whoever passes the music may stay for a song.
    fn meet(&mut self, w: &Street) {
        let clock = self.clock;
        let out: Vec<usize> = (0..self.people.len()).filter(|i| { let a = &self.people[*i]; a.free() && a.v > 0.4 && matches!(a.p.role, "walker" | "stroller" | "dog") && !self.people.iter().any(|b| b.p.beside.as_ref() == Some(&a.p.id)) }).collect();
        for (n, &i) in out.iter().enumerate() {
            if !self.people[i].free() { continue; }
            for &j in &out[n + 1..] {
                let (a, b) = (&self.people[i], &self.people[j]);
                let both = a.p.turn + b.p.turn;
                if !b.free() || within(a.at(), b.at()) > 1.7 || both % 3 == 0 || clock < a.chatted || clock < b.chatted { continue; }
                let (long, near, ids) = (6.0 + (both % 5) as f64, within(w.at, a.at()) < 18.0, [b.p.id.clone(), a.p.id.clone()]);
                for (k, id) in [i, j].into_iter().zip(ids) { self.stop(k, Mode::Chat, long, None); self.people[k].chatted = clock + 70.0; self.people[k].mate = Some(id); }
                if near { self.talk_over(i, j); } else { self.act(i, "wave", 1.2); }
                break;
            }
            let a = &self.people[i];
            if !a.free() || a.p.turn % 5 > 2 || clock < a.heard_at { continue; }
            if let Some(m) = self.people.iter().find(|b| b.p.role == "busker" && within(a.at(), b.at()) < 6.5).map(Actor::at) { let long = 7.0 + (a.p.turn % 8) as f64; self.people[i].heard_at = clock + 90.0; self.stop(i, Mode::Listen, long, Some(m)); }
        }
    }
    /// Nobody stands in anybody: two who come too close each give way a little.
    fn apart(&mut self, dt: f64, open: &dyn Fn(f64, f64) -> bool) {
        let clock = self.clock;
        for i in 0..self.people.len() { for j in i + 1..self.people.len() {
            let (a, b) = (&self.people[i], &self.people[j]);
            let (dx, dz) = (b.x - a.x, b.z - a.z);
            if dx.abs() > 2.8 || dz.abs() > 2.8 || a.p.sits || b.p.sits { continue; }
            let d = hypot(&[dx, dz]);
            // Two who walk towards each other keep to their right; whoever stands in the way is walked round.
            if d > 0.7 {
                let counter = wrap(a.yaw - b.yaw).abs() > 2.2;
                for (k, o, ex, ez) in [(i, j, dx, dz), (j, i, -dx, -dz)] {
                    let other = &self.people[o];
                    let (still, theirs) = (other.v < 0.3, other.p.beside.as_ref() == Some(&self.people[k].p.id));
                    let mine = self.people[k].p.beside.as_ref() == Some(&other.p.id);
                    let who = &mut self.people[k];
                    if who.v < 0.3 || clock <= who.hold || mine || theirs { continue; }
                    let (c, n) = (who.yaw.cos(), who.yaw.sin());
                    let (right, ahead) = (ex * c + ez * n, ex * n - ez * c);
                    if ahead <= 0.0 || right.abs() > 0.75 { continue; }
                    let aside = if still { (if right > 0.0 { -1.0 } else { 1.0 }) * (0.85 - right.abs()) } else if counter { 0.45 } else { 0.0 };
                    if aside != 0.0 { let from = if still { who.o } else { (0.0, 0.0) }; who.t = (from.0 + c * aside, from.1 + n * aside); who.hold = clock + if still { 2.6 / who.v.max(1.0) } else { 1.6 }; }
                }
                continue;
            }
            let (nx, nz) = if d > 0.02 { (dx / d, dz / d) } else { ((a.p.turn as f64).cos(), (a.p.turn as f64).sin()) };
            let (k, walks) = (((0.72 - d) / 2.0).min(2.2 * dt), [a.route(), b.route()]);
            // Whoever stands keeps the place, and whoever walks goes round.
            for (n, (at, s)) in [(i, -1.0), (j, 1.0)].into_iter().enumerate() {
                if !walks[n] && walks[1 - n] { continue; }
                let who = &mut self.people[at];
                let (ox, oz) = (who.o.0 + nx * k * s, who.o.1 + nz * k * s);
                if hypot(&[ox, oz]) < 1.9 && open(who.x - who.o.0 + ox, who.z - who.o.1 + oz) { who.x += ox - who.o.0; who.z += oz - who.o.1; who.o = (ox, oz); who.t = (ox, oz); who.hold = who.hold.max(clock + 0.6); }
            }
        } }
    }
    /// Pigeons go up together when somebody walks into them, circle, and come down when it is quiet.
    fn fly(&mut self, w: &Street, speed: f64) {
        for b in &mut self.flocks {
            let at = (b.f.x, b.f.z);
            let near = if w.there { within(w.at, at) } else { f64::INFINITY };
            let scare = (w.there && speed > 0.4 && near < 2.4 + speed * 0.6) || self.people.iter().any(|a| (a.p.role == "jogger" && within(a.at(), at) < 2.0) || a.dog.as_ref().is_some_and(|g| within((g.x, g.z), at) < 1.6));
            match b.state {
                Wings::Down if scare => { b.state = Wings::Up; b.at = self.wing; b.until = self.wing + 7.0 + (b.f.turn % 5) as f64; }
                Wings::Up if self.wing >= b.until => if near < 5.0 || scare { b.until = self.wing + 2.5; } else { b.state = Wings::Landing; b.land = self.wing; },
                Wings::Landing if self.wing - b.land > 2.4 => { b.state = Wings::Down; b.at = self.wing; }
                _ => {}
            }
        }
    }
    pub fn birds(&self) -> Vec<Bird> {
        let (mut out, wing) = (Vec::new(), self.wing);
        for b in &self.flocks { for i in 0..b.f.count {
            let (h, n) = (mix(b.f.turn as u32, &[i as i32]), i as f64);
            let beat = wing / 2.6 + n * 0.37;
            let hop = beat.floor();
            let k = ((beat - hop) * 9.0).clamp(0.0, 1.0);
            let (turn, far) = (f64::from(h % 628) / 100.0, 0.4 + f64::from(h % 17) / 9.0);
            let spot = |n: f64| { let m = mix(h, &[n as i32]); let off = |v: u32| (f64::from(v % 60) - 30.0) / 90.0; (b.f.x + turn.cos() * far + off(m), b.f.z + turn.sin() * far + off(m >> 8), f64::from((m >> 16) % 628) / 100.0) };
            let (from, to) = (spot(hop - 1.0), spot(hop));
            let (gx, gz) = (from.0 + (to.0 - from.0) * k, from.1 + (to.1 - from.1) * k);
            if b.state == Wings::Down { out.push(Bird { x: gx, y: 0.2 + (k * PI).sin() * 0.06, z: gz, yaw: to.2, wings: None, peck: k == 1.0 && (wing * 5.0 + f64::from(h % 9)).sin() > 0.3 }); continue; }
            let t = wing - b.at - n * 0.05;
            let (round, r) = (f64::from(h % 100) / 100.0 * 0.9 + n / b.f.count as f64 * 2.2 + b.dir * t * 0.75, 6.5 + (i % 4) as f64 * 0.8);
            let (ox, oz, oy) = (b.f.x + round.cos() * r, b.f.z + round.sin() * r, 8.2 + (i % 5) as f64 * 0.45 + (t + n).sin() * 0.4);
            let soft = |u: f64| { let c = u.clamp(0.0, 1.0); c * c * (3.0 - 2.0 * c) };
            let up = if b.state == Wings::Landing { 1.0 - soft((wing - b.land - n * 0.04) / 1.9) } else { soft(t / 1.6) };
            out.push(Bird { x: gx + (ox - gx) * up, y: 0.2 + (oy - 0.2) * up.powf(0.8), z: gz + (oz - gz) * up, yaw: facing(-round.sin() * b.dir, round.cos() * b.dir), wings: (up > 0.02).then(|| (wing * 24.0 + n * 1.7).sin()), peck: false });
        } }
        out
    }
    /// Say hello to somebody: they turn, and answer. What they answer depends on the hour and the weather,
    /// on what they are up to, on how often they were asked, and on whether they were run at.
    pub fn talk(&mut self, id: &str, f: &Facts) -> Option<String> {
        let i = self.people.iter().position(|a| a.p.id == id)?;
        let (p, clock) = (self.people[i].p.clone(), self.clock);
        let route = !p.route.is_empty();
        let own = || lines(if matches!(p.role, "friend" | "stroller") { "walker" } else { p.role });
        let a = &mut self.people[i];
        let n = a.met;
        a.met += 1; a.greeted = true;
        let known = |fact: &str, words: &str| if fact.is_empty() { own() } else { lines(words) };
        let list = if clock - a.fright < 25.0 { a.fright = -99.0; lines("cross") } else {
            match n { 0 => hellos(&p, f.air), 1 => known(f.waiting, "waiting"), 2 => known(f.station, "way"), 3 => known(f.place, "place"), 4 if route => lines("bye"), n if n % 3 == 0 && !route => own(), _ => lines("brief") }
        };
        let text = fill(self.pick(i, &list), &[("station", f.station), ("way", f.way), ("waiting", f.waiting), ("place", f.place)]);
        self.say(i, text, 4.2);
        self.act(i, if n == 4 && route { "wave" } else { "talk" }, 1.8);
        // After the goodbye they are off, the other way; until then whoever is spoken to stands and faces the walker.
        let who = if p.role == "friend" { self.find(p.beside.as_ref()).unwrap_or(i) } else { i };
        if route && n >= 4 { self.go(who); let a = &mut self.people[who]; a.calm = clock + 40.0; if n == 4 { a.s = 2.0 * p.metres - a.s; } }
        else { if !self.people[who].free() { self.go(who); } self.stop(who, Mode::Heed, 9.0, None); }
        Some(self.people[i].say.clone())
    }
    /// The nearest who is near enough to say hello to and stands still, or jogs past; and how far.
    pub fn near(&self, x: f64, z: f64, reach: f64) -> Option<(&Actor, f64)> {
        self.people.iter().map(|a| (a, within(a.at(), (x, z)))).filter(|(a, d)| *d <= reach && (a.v < 0.2 || a.p.role == "jogger")).fold(None, |best: Option<(&Actor, f64)>, it| match best { Some(b) if b.1 <= it.1 => Some(b), _ => Some(it) })
    }
    /// Who has something to say, nearest first.
    pub fn talkers(&self, limit: usize, reach: f64) -> Vec<&Actor> {
        let mut l: Vec<_> = self.people.iter().filter(|a| !a.say.is_empty() && a.away < reach).collect();
        l.sort_by(|a, b| a.away.total_cmp(&b.away).then(b.told.cmp(&a.told)));
        l.truncate(limit);
        l
    }
}
/// A dog keeps by its person, until somebody worth a sniff comes close.
fn heel(a: &mut Actor, dt: f64, w: &Street, d: f64, seen: bool, clock: f64) {
    let met = seen && d < 4.0 && hypot(&[w.v.0, w.v.1]) < 2.5 && clock - a.fright > 3.0;
    let (c, s) = (a.yaw.cos(), a.yaw.sin());
    let back = (a.x + c * 0.7 - s * 0.35, a.z + s * 0.7 + c * 0.35);
    let mut to = back;
    if met { let (dx, dz, reach, far) = (w.at.0 - a.x, w.at.1 - a.z, (d - 0.85).clamp(0.0, 2.2), if d == 0.0 { 1.0 } else { d }); to = (a.x + dx / far * reach, a.z + dz / far * reach); }
    if (w.solid)(to.0, to.1, 0.2) { to = back; }
    let (v, yaw) = (a.v, a.yaw);
    let Some(g) = &mut a.dog else { return };
    let (dx, dz) = (to.0 - g.x, to.1 - g.z);
    let e = hypot(&[dx, dz]);
    let go = if e > 6.0 { e } else { e.min(4.0 * dt) };
    g.sits = e < 0.12 && (met || v < 0.2);
    if e > 0.02 { g.x += dx / e * go; g.z += dz / e * go; g.stride += go * 5.0; }
    let turn = if g.sits || (met && e < 0.3) { facing(w.at.0 - g.x, w.at.1 - g.z) } else if e > 0.05 { facing(dx, dz) } else { yaw };
    if seen || !g.sits { g.yaw = wrap(g.yaw + wrap(turn - g.yaw) * (dt * 8.0).min(1.0)); }
    g.glad = met;
}
