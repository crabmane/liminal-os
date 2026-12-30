//! wing_buildings.gd: one building in a generated wing, a smaller form of the desktop's core/construction.rs.
//! What differs from the desktop: only the six kinds whose page this edition has, no price and no material,
//! one for each wing and at most 64 in all, only for the seed `after-hours`, and kept inside the profile. A
//! building is a way in to a real page and never a capability of its own.
use crate::{gd, gd::text, profile::Profile, wings};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const SECTION: &str = "wing_buildings";
const LIMIT: usize = 64;
/// ID, name and what its page is.
pub const KINDS: [(&str, &str, &str); 6] = [
    ("command_office", "Command Office", "The crew's tasks (Command Mode)."), ("hr_department", "HR Department", "Hire sub-agents, review them or let one go."),
    ("approval_desk", "Approval Desk", "Queued tasks, each waiting for your approval."), ("server_room", "Server Room", "Measured memory, this app's own numbers and tokens used on this device."),
    ("workflow_hall", "Workflow Hall", "Your saved workflows for the sample checks."), ("commons", "Colony Commons", "The colony simulation, labelled as a game."),
];
/// The kinds that would open a page only the desktop has.
pub const ELSEWHERE: [&str; 5] = ["Project Lab", "Automation Plant", "Engineering Lab", "Plugin Store", "Relay Tower"];
pub const UNREADABLE: &str = "The saved buildings use a format this build cannot read. Nothing was changed.";

/// The building in a wing, "" for none, and how many stand in this world.
pub fn view(p: &Profile, cx: i64, cy: i64) -> Res<(String, usize)> {
    let saved = saved(p).ok_or(Fail::new(UNREADABLE))?;
    Ok((saved.get(&wings::key(cx, cy)).and_then(Value::as_str).unwrap_or("").into(), saved.len()))
}
pub fn build(p: &mut Profile, cx: i64, cy: i64, kind: &str) -> Res<()> {
    if !KINDS.iter().any(|k| k.0 == kind) { fail!("Choose a building from the list."); }
    plot(cx, cy)?;
    let mut saved = saved(p).ok_or(Fail::new(UNREADABLE))?;
    if let Some(there) = saved.get(&wings::key(cx, cy)) { fail!("This wing already has a {}. Demolish it first.", KINDS.iter().find(|k| there == k.0).map_or("", |k| k.1)); }
    if saved.len() >= LIMIT { fail!("This world has 64 buildings. Demolish one before building another."); }
    saved.insert(wings::key(cx, cy), json!(kind));
    save(p, saved)
}
pub fn demolish(p: &mut Profile, cx: i64, cy: i64) -> Res<()> {
    plot(cx, cy)?;
    let mut saved = saved(p).ok_or(Fail::new(UNREADABLE))?;
    if saved.shift_remove(&wings::key(cx, cy)).is_none() { fail!("There is no building in this wing."); }
    save(p, saved)
}
fn plot(cx: i64, cy: i64) -> Res<()> {
    if (cx, cy) == (0, 0) { fail!("The passage hub has no building plot."); }
    if wings::in_hood(cx, cy) { fail!("The Crew Neighborhood has no building plots."); }
    if wings::exists(cx, cy) { Ok(()) } else { fail!("{}", wings::NO_WING) }
}
/// Every building by its wing, or nothing when the saved part is not exactly what this build writes.
fn saved(p: &Profile) -> Option<Map<String, Value>> {
    let Some(raw) = p.state.get(SECTION) else { return Some(Map::new()) };
    let all = raw.get("wings")?.as_object()?;
    (gd::map(raw).len() == 2 && text(raw, "seed") == wings::SEED && all.len() <= LIMIT && all.iter().all(|(place, kind)| wings::is_place(place) && KINDS.iter().any(|k| kind == k.0))).then(|| all.clone())
}
fn save(p: &mut Profile, all: Map<String, Value>) -> Res<()> { p.set_value(SECTION, "", json!({"seed": wings::SEED, "wings": all})).map_err(|_| Fail::new("Could not save the building.")) }
