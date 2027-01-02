//! rail_desk.gd: a desk on the train for each traveler: a cabin, a page of words, one pinned task and
//! one place to go to. A saved plan boards no train.
use crate::{gd, gd::{text, whole}, multiverse::{self, rider_ids, Multiverse}, profile::Profile, somnia::hash, workbench::Workbench};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const MODES: [&str; 3] = ["Writing desk", "Research desk", "Quiet cabin"];
pub const LIMIT: usize = 1200;
pub const UNREADABLE: &str = "This saved carriage desk uses a format this build cannot read. Nothing was changed.";
const TRANSIT: &str = "eternal-transit";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Desk { pub mode: String, pub notes: String, pub task: i64, pub revision: String }
fn rides(p: &Profile, rider: &str) -> bool { rider_ids(p).iter().any(|id| id == rider) }
fn row<'a>(p: &'a Profile, rider: &str) -> Option<&'a Value> { p.section("rail_desks").get(rider).filter(|v| !v.is_null()) }
fn number(v: Option<&Value>) -> Option<i64> { whole(v, 0, 9007199254740991) }

/// Whether the rider is at ETERNAL TRANSIT or on a train to it.
pub fn accessible(p: &Profile, t: &Multiverse, rider: &str) -> bool { t.visitor(p, rider).is_some_and(|v| v["world"] == TRANSIT || text(&v["ride"], "to") == TRANSIT) }
/// A saved desk holding something this build would leave out of its next save.
pub fn unreadable(p: &Profile, rider: &str) -> bool {
    row(p, rider).is_some_and(|raw| raw.as_object().is_none_or(|r| r.iter().any(|(k, v)| match k.as_str() {
        "mode" => !v.as_str().is_some_and(|m| MODES.contains(&m)),
        "notes" => !v.as_str().is_some_and(|n| n.len() <= LIMIT),
        "task" => number(Some(v)).is_none(),
        "destination" => !v.is_string(),
        _ => true,
    })))
}
pub fn desk(p: &Profile, rider: &str) -> Option<Desk> {
    if !rides(p, rider) { return None; }
    let raw = row(p, rider);
    let words = |k: &str| raw.and_then(|r| r.get(k)).and_then(Value::as_str);
    let mode = words("mode").filter(|m| MODES.contains(m)).unwrap_or(MODES[0]).to_owned();
    let notes = words("notes").filter(|n| n.len() <= LIMIT).unwrap_or("").to_owned();
    let task = number(raw.and_then(|r| r.get("task"))).unwrap_or(0);
    let revision = hash(json!([rider, mode, notes, task]));
    Some(Desk { mode, notes, task, revision })
}
/// The place a traveler wants to go to, or nothing.
pub fn destination(p: &Profile, t: &Multiverse, rider: &str) -> String {
    row(p, rider).filter(|_| rides(p, rider)).map(|r| text(r, "destination")).filter(|g| t.registry.world(g).is_some()).unwrap_or("").into()
}
/// The way from where the traveler is, or from where their train arrives.
#[derive(Clone, Debug)]
pub struct Plan { pub route: Vec<String>, pub riding: bool, pub proof: String }
pub fn preview_plan(p: &Profile, t: &Multiverse, rider: &str, goal: &str) -> Res<Plan> {
    let actor = t.visitor(p, rider).ok_or(Fail::new("Choose an existing traveler."))?;
    let end = actor["ride"].get("to").unwrap_or(&actor["world"]).as_str().unwrap_or("").to_owned();
    let route: Vec<String> = if goal.is_empty() { vec![] } else { t.registry.route(&end, goal).iter().map(|s| s.to_string()).collect() };
    if !goal.is_empty() && route.is_empty() { fail!("This destination is not reachable on a registered route."); }
    let started = actor["ride"].get("started").cloned().unwrap_or(json!(0));
    let proof = hash(json!(["rail-plan-v1", rider, actor["world"], end, started, destination(p, t, rider), goal, route]));
    Ok(Plan { route, riding: !gd::map(&actor["ride"]).is_empty(), proof })
}
pub fn save_plan(p: &mut Profile, t: &Multiverse, rider: &str, goal: &str, proof: &str) -> Res<()> {
    let current = preview_plan(p, t, rider, goal)?;
    if proof.is_empty() || current.proof != proof { fail!("The route or saved destination changed. Review it again."); }
    let mut next = match row(p, rider) { None => Map::new(), Some(Value::Object(r)) => r.clone(), Some(_) => fail!("{UNREADABLE}") };
    if goal.is_empty() { next.shift_remove("destination"); } else { next.insert("destination".into(), json!(goal)); }
    p.set_value("rail_desks", rider, Value::Object(next)).map_err(|_| Fail::new("Could not save the local destination."))
}
/// A task that this traveler can pin: any for the person, their own for the crew.
pub fn task_for(p: &Profile, b: &Workbench, rider: &str, id: i64) -> Option<Value> {
    let task = b.task(id).filter(|_| id > 0 && rides(p, rider))?;
    let name = if multiverse::RIDERS.contains(&rider) { multiverse::rider_label(p, rider) } else { rider.into() };
    (rider == "you" || task["crew"] == *name).then(|| json!({"id": id, "title": task["title"], "state": task["state"]}))
}
#[allow(clippy::too_many_arguments)]
pub fn save(p: &mut Profile, t: &Multiverse, b: &Workbench, rider: &str, mode: &str, notes: &str, id: i64, revision: &str) -> Res<()> {
    if desk(p, rider).is_none_or(|d| d.revision != revision) { fail!("This desk changed. Reopen it before saving."); }
    if unreadable(p, rider) { fail!("{UNREADABLE}"); }
    if !MODES.contains(&mode) || notes.len() > LIMIT { fail!("Choose a listed cabin and enter at most 1,200 bytes of notes."); }
    if id != 0 && task_for(p, b, rider, id).is_none() { fail!("Choose one available Workbench task for this traveler."); }
    let mut next = json!({"mode": mode, "notes": notes, "task": id});
    let goal = destination(p, t, rider);
    if !goal.is_empty() { next["destination"] = json!(goal); }
    p.set_value("rail_desks", rider, next).map_err(|_| Fail::new("Could not save the local carriage desk."))
}
