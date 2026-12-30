//! somnia.gd: outposts planned from a seed, and who was put into which room by hand. A room is no
//! journey, no finished work and no permission. A follow-up only queues a task: it runs after its own
//! approval on the board.
use crate::{custom_crew as crew, demo_check as demo, exact_text::is_number, gd, gd::{int, text}, profile::Profile, workbench::{eligible, Workbench}};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const DEFAULT_SEED: &str = "somnia";
pub const SEED_LIMIT: usize = 80;
pub const ROOM_TYPES: [(&str, &str); 8] = [("housing", "Crew Housing"), ("commons", "Cloud Commons"), ("archive", "Dream Archive"), ("greenhouse", "Glass Greenhouse"), ("lab", "Lucid Lab"), ("studio", "Art Studio"), ("workshop", "Signal Workshop"), ("lookout", "Fog Lookout")];
const SITE_TITLES: [&str; 6] = ["Hushfield", "Moon Orchard", "Pale Horizon", "Stillwater", "Tern's Rest", "Lantern Drift"];
const CREW: [&str; 3] = ["june", "kit", "moss"];
pub const FOLLOWUP_TITLE: &str = "SOMNIA · Arcade QA follow-up";
pub const MODEL_FOLLOWUP_TITLE: &str = "SOMNIA · Local model follow-up";
const UNREAD: &str = "Could not read the saved SOMNIA outpost.";
const WHO: &str = "Choose an existing crew identity.";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Room { pub id: String, pub kind: &'static str, pub title: &'static str, pub x: usize, pub y: usize }
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Outpost { pub seed: String, pub site: &'static str, pub rooms: Vec<Room> }
impl Outpost {
    pub fn told(&self) -> Value {
        json!({"seed": self.seed, "site": self.site, "rooms": self.rooms.iter().map(|r| json!({"id": r.id, "type": r.kind, "title": r.title, "x": r.x, "y": r.y})).collect::<Vec<_>>()})
    }
}
struct Saved { version: i64, seed: String, rooms: Map<String, Value> }

fn valid(seed: &str) -> bool { !seed.is_empty() && seed.len() <= SEED_LIMIT && !seed.chars().any(|c| c < ' ' || matches!(c, '\u{7f}'..='\u{9f}' | '\u{2028}' | '\u{2029}')) }
pub(crate) fn hash(parts: Value) -> String { gd::sha256(&gd::stringify(&parts, "")) }
fn plan(seed: &str) -> Outpost {
    // Four of the six other rooms are chosen, then all six are put in an order of their own.
    let ranked = |what: &str, kinds: &[(&'static str, &'static str)]| {
        let mut l: Vec<_> = kinds.iter().map(|k| (hash(json!(["somnia-v1", what, seed, k.0])), *k)).collect();
        l.sort();
        l.into_iter().map(|(_, k)| k).collect::<Vec<_>>()
    };
    let mut selected = ROOM_TYPES[..2].to_vec();
    selected.extend(ranked("choose", &ROOM_TYPES[2..]).into_iter().take(4));
    let digest = hash(json!(["somnia-v1", "site", seed]));
    let site = usize::from_str_radix(&digest[24..26], 16).unwrap_or(0) % SITE_TITLES.len();
    let rooms = ranked("place", &selected).into_iter().enumerate().map(|(i, (kind, title))| Room { id: format!("{}-{kind}", &digest[..24]), kind, title, x: i % 3, y: i / 3 }).collect();
    Outpost { seed: seed.into(), site: SITE_TITLES[site], rooms }
}
fn snapshot(p: &Profile) -> Option<Saved> {
    let none = json!({});
    let raw = p.state.get("somnia").unwrap_or(&none).as_object()?;
    if raw.is_empty() { return Some(Saved { version: 1, seed: DEFAULT_SEED.into(), rooms: Map::new() }); }
    let version = [1, 2].into_iter().find(|v| is_number(raw.get("version"), *v))?;
    let seed = raw.get("seed")?.as_str().filter(|s| valid(s))?;
    let rooms = raw.get("assignments")?.as_object()?;
    let known = if version == 2 { crew_ids(p) } else { CREW.map(String::from).to_vec() };
    let plan = plan(seed);
    let fits = rooms.len() <= known.len() && rooms.iter().all(|(id, room)| known.contains(id) && plan.rooms.iter().any(|r| *room == r.id));
    fits.then(|| Saved { version, seed: seed.into(), rooms: rooms.clone() })
}
fn store(p: &mut Profile, s: Saved) -> Res<()> { p.set_value("somnia", "", json!({"version": s.version, "seed": s.seed, "assignments": s.rooms})).map_err(|_| Fail::new("Could not save the SOMNIA outpost.")) }

pub fn layout(p: &Profile) -> Option<Outpost> { snapshot(p).map(|s| plan(&s.seed)) }
/// The outpost of a saved seed, taken exactly as written.
pub fn layout_of(seed: &str) -> Option<Outpost> { valid(seed).then(|| plan(seed)) }
/// The outpost of another seed, and whether moving there clears the rooms given out.
pub fn preview(p: &Profile, seed: &str) -> Res<(Outpost, bool)> {
    let seed = gd::strip(seed);
    if !valid(seed) { fail!("Enter a single-line seed up to 80 UTF-8 bytes."); }
    let s = snapshot(p).ok_or(Fail::new(UNREAD))?;
    Ok((plan(seed), s.seed != seed && !s.rooms.is_empty()))
}
pub fn regenerate(p: &mut Profile, seed: &str, clear: bool) -> Res<Outpost> {
    let (outpost, clears) = preview(p, seed)?;
    if snapshot(p).is_some_and(|s| s.seed == outpost.seed) { return Ok(outpost); }
    if clears && !clear { fail!("Changing this seed clears saved room assignments. Confirm that change before proceeding."); }
    store(p, Saved { version: 1, seed: outpost.seed.clone(), rooms: Map::new() })?;
    Ok(outpost)
}
/// The room of everybody who was given one.
pub fn assignments(p: &Profile) -> Map<String, Value> { snapshot(p).map_or_else(Map::new, |s| s.rooms) }
pub fn crew_ids(p: &Profile) -> Vec<String> { CREW.iter().map(|s| s.to_string()).chain(crew::members(p).iter().map(|m| text(m, "id").to_owned())).collect() }
fn exists(p: &Profile, agent: &str) -> bool { CREW.contains(&agent) || crew::has(p, agent) }
pub fn assign(p: &mut Profile, agent: &str, room: &str) -> Res<()> {
    if !exists(p, agent) { fail!("{WHO}"); }
    let mut s = snapshot(p).ok_or(Fail::new(UNREAD))?;
    if !plan(&s.seed).rooms.iter().any(|r| r.id == room) { fail!("Choose a room from the current outpost."); }
    if text(&Value::Object(s.rooms.clone()), agent) == room { return Ok(()); }
    if !CREW.contains(&agent) { s.version = 2; }
    s.rooms.insert(agent.into(), json!(room));
    store(p, s)
}
pub fn unassign(p: &mut Profile, agent: &str) -> Res<()> {
    if !exists(p, agent) { fail!("{WHO}"); }
    let mut s = snapshot(p).ok_or(Fail::new(UNREAD))?;
    if s.rooms.shift_remove(agent).is_none() { return Ok(()); }
    store(p, s)
}

fn holder(job: &Value) -> String { text(job, "crew").to_lowercase() }
/// Tasks of the board that follow one of somebody else, where both have a room. Only read: a room is
/// not where a task was done.
pub fn collaborations(p: &Profile, board: &Workbench) -> Vec<Value> {
    let given = assignments(p);
    let Some(outpost) = layout(p).filter(|_| given.len() >= 2) else { return vec![] };
    let room = |who: &str| given.get(who).and_then(|id| outpost.rooms.iter().find(|r| *id == r.id)).map(|r| r.title);
    board.tasks().iter().filter_map(|next| {
        let (id, before, to) = (int(&next["id"]), int(&next["after"]), holder(next));
        if before <= 0 || before >= id { return None; }
        let first = board.task(before)?;
        let from = holder(&first);
        let (a, b) = (room(&from)?, room(&to)?);
        (from != to).then(|| json!({"first_id": before, "next_id": id, "first_crew": from, "next_crew": to, "first_room": a, "next_room": b, "first_state": first["state"], "next_state": next["state"], "complete": first["state"] == "done" && next["state"] == "done"}))
    }).collect()
}
fn title_of(recipe: &str) -> &'static str { match recipe { "fixture" => FOLLOWUP_TITLE, "local_model" => MODEL_FOLLOWUP_TITLE, _ => "" } }
/// Finished tasks of somebody with a room that have no follow-up of this kind yet: number and owner.
pub fn followup_sources(p: &Profile, board: &Workbench, recipe: &str) -> Vec<(i64, String)> {
    let (title, given, jobs) = (title_of(recipe), assignments(p), board.tasks());
    if title.is_empty() || given.len() < 2 { return vec![]; }
    let linked = |id: i64| jobs.iter().any(|j| j["recipe"] == recipe && j["title"] == title && int(&j["after"]) == id);
    jobs.iter().filter(|j| j["state"] == "done" && given.contains_key(&holder(j)) && !linked(int(&j["id"]))).map(|j| (int(&j["id"]), text(j, "crew").to_owned())).collect()
}
/// What would be queued. Neither kind takes anything of the finished task with it.
pub fn preview_followup(p: &Profile, board: &Workbench, id: i64, who: &str, recipe: &str) -> Res<Value> {
    let s = snapshot(p).filter(|_| !board.paused()).ok_or(Fail::new("The outpost or dispatch is unavailable."))?;
    if title_of(recipe).is_empty() { fail!("Choose a listed follow-up recipe."); }
    let (job, receiver) = (board.task(id).unwrap_or(json!({})), who.to_lowercase());
    let owner = holder(&job);
    let (Some(from), Some(to), true) = (s.rooms.get(&owner), s.rooms.get(&receiver), text(&job, "state") == "done" && eligible(p, who, recipe) && owner != receiver)
        else { fail!("Choose a completed task and a different crew member with a saved room and permission for this recipe.") };
    if !followup_sources(p, board, recipe).iter().any(|(n, _)| *n == id) { fail!("This predecessor already has a SOMNIA follow-up of that kind."); }
    let fixture = recipe == "fixture";
    let proof = hash(json!(["somnia-followup-v2", recipe, s.seed, id, job["crew"], from, who, to, if fixture { demo::approval() } else { String::new() }]));
    let review = if fixture { format!("Bundled original: {}\nBundled draft: {}", demo::ORIGINAL, demo::DRAFT) } else { "No prompt, Archive note, or task output is attached. Open the queued task to enter an instruction, select a local Ollama model, and approve its exact request.".into() };
    Ok(json!({"ok": true, "id": id, "crew": who, "source_crew": job["crew"], "recipe": recipe, "proof": proof, "input": review}))
}
pub fn queue_followup(p: &mut Profile, board: &mut Workbench, id: i64, who: &str, proof: &str, recipe: &str, now: &str) -> Res<i64> {
    let current = preview_followup(p, board, id, who, recipe)?;
    if proof.is_empty() || current["proof"] != proof { fail!("The reviewed outpost assignments or recipe changed. Preview again."); }
    board.add(p, title_of(recipe), recipe, who, "", id, &Value::Null, now)
}
