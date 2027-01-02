//! The city's people (src/core/city/people.mjs). An agent has one workplace, one seat, a home and one
//! pose, all from the app's recorded state: nothing here invents behaviour. Passers-by are separate,
//! made from the seed, and always labelled scenery.
use crate::{data::{self, truthy}, districts::{CHUNK, ROAD}, generate::Building, hash_text, interior::{interior, Seat}, mixed, schema::Edits, Rng};
use liminal_base::js;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::f64::consts::{FRAC_PI_2, PI};

const FALLBACK: [&str; 3] = ["agent_office", "staff_tower", "admin_tower"];
const HOMES: [&str; 3] = ["agent_apartment", "staff_tower", "agent_office"];
/// Where a profession works, most fitting type first. A plugin's profession works in the offices.
fn workplaces(profession: &str) -> &'static [&'static str] {
    match profession {
        "Architect" => &["org_hq", "planning_rooms", "agent_office"], "Engineer" => &["dev_studio", "agent_office"], "Oracle" => &["research_lab", "research_terminals", "agent_office"],
        "Sentinel" => &["cybersecurity_hq", "agent_office"], "Archivist" => &["infinite_library", "document_analysis", "agent_office"], "Caretaker" => &["operations_center", "data_center", "agent_office"], _ => &FALLBACK,
    }
}
pub fn wear_count(list: &str) -> usize { data::table("wear")[list].as_array().map_or(0, Vec::len) }
pub fn hats() -> impl Iterator<Item = &'static str> { data::table("wear")["hats"].as_array().into_iter().flatten().map(|h| data::text(&h[0])) }
fn dye(list: &str, i: Option<usize>) -> Option<String> { data::table("wear")[list][i?][1].as_str().map(str::to_owned) }
/// Text of the app's records as a sign may show it: no control characters, and no longer than n.
pub(crate) fn shown(v: &Value, n: usize) -> String { js::head(&v.as_str().unwrap_or("").replace(|c: char| c < ' ' || c == '\x7f', " "), n).to_owned() }
fn hex(v: &Value, fallback: &str) -> String {
    let ok = |s: &&str| s.len() == 7 && s.starts_with('#') && s.bytes().skip(1).all(|c| c.is_ascii_hexdigit());
    v.as_str().filter(ok).map_or_else(|| fallback.to_owned(), str::to_ascii_lowercase)
}
pub(crate) fn first<'a>(buildings: &'a [Building], types: &[&str]) -> Option<&'a Building> { types.iter().find_map(|t| buildings.iter().find(|b| b.kind == *t)) }
fn same(v: &Value, id: &str) -> bool { v.as_str() == Some(id) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pose { Working, Waiting, Held, Idle, OffDuty }
impl Pose {
    pub fn id(self) -> &'static str { match self { Self::Working => "working", Self::Waiting => "waiting", Self::Held => "held", Self::Idle => "idle", Self::OffDuty => "off_duty" } }
    pub fn words(self) -> &'static str { match self { Self::Waiting => "waiting for you", Self::OffDuty => "off duty", p => p.id() } }
}
/// The pose an agent's recorded state stands for. The HR switch wins over the rest.
pub fn pose_of(agent: &Value) -> Pose {
    if agent["suspended"] == true { return Pose::OffDuty; }
    match agent["state"].as_str().unwrap_or("") {
        "planning" | "working" | "tool" | "collaborating" | "testing" => Pose::Working, "approval" => Pose::Waiting, "blocked" | "failed" | "dependencies" => Pose::Held, _ => Pose::Idle,
    }
}
#[derive(Clone, Debug, PartialEq)]
pub struct Post<'a> { pub agent: &'a str, pub work: &'a Building, pub home: &'a Building, pub seat: Option<usize>, /** By the owner, not the profession. */ pub placed: bool, pub housed: bool }
/// Who works where. `agents` is the roster in hiring order, `buildings` the city's directory. Seats are
/// handed out in hiring order, so an agent keeps its seat when others are hired after it.
pub fn staffing<'a>(agents: &'a [Value], buildings: &'a [Building], edits: Option<&Edits>) -> Vec<(Post<'a>, Option<Seat>)> {
    let mut out: Vec<(Post, Option<Seat>)> = Vec::new();
    let mut taken: HashMap<&str, HashSet<usize>> = HashMap::new();
    for a in agents {
        let Some(id) = a["id"].as_str() else { continue };
        let chosen = edits.and_then(|e| e.posts.get(id)).and_then(|at| buildings.iter().find(|b| b.id == *at && interior(b).is_some()));
        let Some(work) = chosen.or_else(|| first(buildings, workplaces(a["profession"].as_str().unwrap_or("")))).or_else(|| first(buildings, &FALLBACK)) else { continue };
        let own = edits.and_then(|e| e.homes.get(id)).and_then(|at| buildings.iter().find(|b| b.id == *at));
        let home = own.or_else(|| first(buildings, &HOMES)).unwrap_or(work);
        let (seats, used) = (interior(work).map_or(Vec::new(), |r| r.seats), taken.entry(&work.id).or_default());
        let n = seats.len();
        // The seat its id points at, or the next free one.
        let seat = (0..n).map(|i| (hash_text(id) as usize % n + i) % n).find(|i| !used.contains(i));
        used.extend(seat);
        let post = (Post { agent: id, work, home, seat, placed: chosen.is_some(), housed: own.is_some() }, seat.map(|i| seats[i]));
        match out.iter_mut().find(|(p, _)| p.agent == id) { Some(old) => *old = post, None => out.push(post) }
    }
    out
}
#[derive(Clone, Debug, PartialEq)]
pub struct Place { /** In a room, or on the street. */ pub inside: bool, pub building_id: String, pub x: f64, pub z: f64, pub yaw: f64, pub seated: bool }
#[derive(Clone, Debug, PartialEq)]
pub struct Dress { pub skin: String, pub top: String, /** None: a shade darker than the top. */ pub bottom: Option<String>, pub hair: String, pub hat: String, pub robot: bool, pub chosen: bool }
#[derive(Clone, Debug, PartialEq)]
pub struct Person { pub id: String, pub name: String, pub profession: String, pub pose: Pose, pub scripted: bool, pub work_id: String, pub home_id: String, pub housed: bool, pub seat: Option<usize>, pub place: Place, pub look: Dress, pub job: Option<String>, pub line: String }
/// A spot on the walk by a building's door, one per person, so nobody stands in the door or in
/// anybody else. n counts the people waiting there.
fn by_door(b: &Building, n: usize) -> (f64, f64, f64) {
    let out: (f64, f64) = match b.rot { 0 => (0.0, 1.0), 2 => (0.0, -1.0), 1 => (-1.0, 0.0), _ => (1.0, 0.0) };
    let (ns, side) = (b.rot == 0 || b.rot == 2, (if n % 2 == 1 { 1.0 } else { -1.0 }) * (1.8 + (n / 2) as f64 * 1.1));
    (b.door.0 as f64 + if ns { side } else { 0.0 } + out.0 * 0.6, b.door.1 as f64 + if ns { 0.0 } else { side } + out.1 * 0.6, out.0.atan2(-out.1))
}
/// Every agent as a character: who it is, where it is and what it is doing, in words. The owner's
/// placings, homes and clothing are in `edits`.
pub fn people_of(state: &Value, buildings: &[Building], edits: Option<&Edits>) -> Vec<Person> {
    let list = |k: &str| state[k].as_array().map_or(&[][..], Vec::as_slice);
    let (agents, tasks) = (list("agents"), list("tasks"));
    let staff = staffing(agents, buildings, edits);
    let mut waiting: HashMap<&str, usize> = HashMap::new();
    let mut out = Vec::new();
    for a in agents {
        let Some((post, seat)) = a["id"].as_str().and_then(|id| staff.iter().find(|(p, _)| p.agent == id)) else { continue };
        let (id, pose) = (post.agent, pose_of(a));
        let job = tasks.iter().find(|t| same(&t["agentId"], id) && !["done", "failed", "cancelled"].iter().any(|s| same(&t["status"], s))).map(|t| shown(&t["title"], 80));
        // Working and held agents are at their seat. The others are on the street by a door, where they
        // can be seen: at work, or at home when off duty.
        let place = match seat {
            Some(s) if matches!(pose, Pose::Working | Pose::Held) => Place { inside: true, building_id: post.work.id.clone(), x: s.x, z: s.z, yaw: match s.rot { 2 => 0.0, 0 => PI, 1 => -PI / 2.0, _ => FRAC_PI_2 }, seated: pose == Pose::Working },
            _ => {
                let at = if pose == Pose::OffDuty { post.home } else { post.work };
                let n = waiting.entry(&at.id).or_default();
                let (x, z, yaw) = by_door(at, *n);
                *n += 1;
                Place { inside: false, building_id: at.id.clone(), x, z, yaw, seated: false }
            }
        };
        let (mut name, profession, scripted, face) = (shown(&a["name"], 40), shown(&a["profession"], 40), a["scripted"] == true, &a["avatar"]);
        if name.is_empty() { name = "Unnamed agent".into(); }
        let worn = edits.and_then(|e| e.wear.get(id));
        let on = job.as_ref().filter(|_| pose != Pose::Idle && pose != Pose::OffDuty).map_or(String::new(), |j| format!(" on “{j}”"));
        out.push(Person {
            line: format!("{name}, {}: {}{on}{}.", if profession.is_empty() { "agent" } else { &profession }, pose.words(), if scripted { " (scripted, not AI)" } else { "" }),
            look: Dress { skin: hex(&face["skin"], "#dbb899"), top: dye("tops", worn.and_then(|w| w.top)).unwrap_or_else(|| hex(&face["outfit"], "#6b7280")), bottom: dye("bottoms", worn.and_then(|w| w.bottom)), hair: hex(&face["hairColor"], "#292120"),
                hat: worn.and_then(|w| w.hat.clone()).unwrap_or_else(|| "none".into()), robot: face["body"] == "robot", chosen: worn.is_some() },
            id: id.into(), name, profession, pose, scripted, work_id: post.work.id.clone(), home_id: post.home.id.clone(), housed: post.housed, seat: post.seat, place, job,
        });
    }
    out
}
pub fn employees_of(people: &[Person], building_id: &str) -> Vec<String> { people.iter().filter(|p| p.work_id == building_id).map(|p| p.id.clone()).collect() }
/// Whether the app's state is there to be read at all.
pub(crate) fn known(state: &Value) -> bool { truthy(state) && (state.is_object() || state.is_array()) }

pub const PASSERBY_LABEL: &str = "A passer-by. Scenery: nobody real.";
/// Scenery: walks a fixed stretch of one block's walk, there and back.
#[derive(Clone, Debug, PartialEq)]
pub struct Passer { pub id: String, pub along_x: bool, pub fixed: i64, pub from: i64, pub to: i64, pub speed: f64, pub phase: i64, pub tone: i64 }
/// `density` is the owner's choice of street life: under 1 thins the usual walkers out, over 1 adds
/// more after them, so the usual ones stay who and where they are.
pub fn passers_by(seed: &str, cx: i64, cz: i64, density: f64) -> Vec<Passer> {
    let mut r = Rng::new(mixed(hash_text(&format!("{seed}:people")), &[cx, cz]));
    let usual = r.below(3) as f64;
    let count = if density < 1.0 { (usual * density).floor() } else if density > 1.0 { js::round(usual * density) + 1.0 } else { usual };
    (0..count as i64).map(|i| {
        let mut draw = |n| r.below(n) as i64;
        let along_x = draw(2) == 0;
        let (from, to, speed, phase, tone) = (ROAD + 3 + draw(20), CHUNK - 3 - draw(20), 10 + draw(6), draw(1000), draw(4));
        let (over, on) = if along_x { (cz, cx) } else { (cx, cz) };
        Passer { id: format!("p_{cx}_{cz}_{i}"), along_x, fixed: over * CHUNK + CHUNK - 1, from: on * CHUNK + from, to: on * CHUNK + to, speed: speed as f64 / 10.0, phase, tone }
    }).collect()
}
/// Where a passer-by is at a time in seconds: x, z, yaw and stride.
pub fn passer_at(p: &Passer, seconds: f64) -> (f64, f64, f64, f64) {
    let span = ((p.to - p.from) as f64).max(1.0);
    let t = (seconds * p.speed + p.phase as f64) % (2.0 * span);
    let forward = t < span;
    let d = if forward { t } else { 2.0 * span - t };
    let (along, fixed) = (p.from as f64 + d, p.fixed as f64);
    let (x, z) = if p.along_x { (along, fixed) } else { (fixed, along) };
    (x, z, match (p.along_x, forward) { (true, true) => FRAC_PI_2, (true, false) => -PI / 2.0, (false, true) => PI, _ => 0.0 }, d * 2.4)
}
