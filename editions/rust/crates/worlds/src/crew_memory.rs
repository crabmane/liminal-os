//! crew_memory.gd: for each crew member, references to notes of the Archive with the hash of what was
//! reviewed. Nothing here is sent anywhere. `utc` is the time in UTC as the engine writes it.
use crate::{custom_crew as crew, gd, gd::text, profile::Profile};
use liminal_base::{fail, json, Fail, Res, Value};

pub const KINDS: [&str; 3] = ["Decision", "Preference", "Reference"];
pub const MAX_ENTRIES: usize = 24;
pub const UNREADABLE: &str = "These saved memory references use a format this build cannot read. Nothing was changed.";

fn known(p: &Profile, agent: &str) -> bool { crew::LEADS.contains(&agent) || crew::has(p, agent) }
/// Saved references this build would leave out of its next save: another shape, or more than it lists.
pub fn unreadable(p: &Profile, agent: &str) -> bool {
    p.section("crew_memory").get(agent).is_some_and(|v| !v.is_null() && v.as_array().is_none_or(|a| a.len() > MAX_ENTRIES))
}
fn raw(p: &Profile, agent: &str) -> Vec<Value> { p.section("crew_memory").get(agent).and_then(Value::as_array).map_or(vec![], |a| a.iter().take(MAX_ENTRIES).cloned().collect()) }
/// The references with a `state`: the note is as it was reviewed, was changed or is missing.
pub fn entries(p: &Profile, agent: &str) -> Vec<Value> {
    if !known(p, agent) { return vec![]; }
    let whole = |r: &Value| KINDS.contains(&text(r, "kind")) && ["title", "proof", "at"].iter().all(|k| r.get(*k).is_some_and(Value::is_string));
    raw(p, agent).into_iter().filter(whole).map(|mut r| {
        r["state"] = json!(match preview(p, agent, text(&r, "title"), text(&r, "kind")) { Err(_) => "missing", Ok((_, proof)) => if r["proof"] == *proof { "current" } else { "changed" } });
        r
    }).collect()
}
/// The note's text and the proof that somebody reviewed exactly this.
pub fn preview(p: &Profile, agent: &str, title: &str, kind: &str) -> Res<(String, String)> {
    if !known(p, agent) || !KINDS.contains(&kind) || title.is_empty() || gd::len(title) > 80 { fail!("Choose a crew member, memory type, and Archive note."); }
    let Some(body) = p.section("notes").get(title).and_then(Value::as_str) else { fail!("That Archive note is no longer available.") };
    Ok((body.into(), gd::sha256(&gd::stringify(&json!([agent, title, kind, body]), ""))))
}
pub fn verify_reference(p: &Profile, agent: &str, title: &str, kind: &str, reviewed: &str) -> Res<()> {
    let (_, proof) = preview(p, agent, title, kind)?;
    if reviewed.is_empty() || proof != reviewed { fail!("This memory is stale. Review the current note and queue a new task."); }
    if entries(p, agent).iter().any(|r| r["title"] == title && r["kind"] == kind && r["proof"] == reviewed && r["state"] == "current") { return Ok(()); }
    fail!("This memory reference was removed or replaced. Queue a new reviewed task.")
}
pub fn remember(p: &mut Profile, agent: &str, title: &str, kind: &str, proof: &str, utc: &str) -> Res<()> {
    if preview(p, agent, title, kind)?.1 != proof { fail!("The note changed since this preview. Review it again before saving."); }
    if unreadable(p, agent) { fail!("{UNREADABLE}"); }
    let mut rows = raw(p, agent);
    if let Some(i) = rows.iter().position(|r| text(r, "title") == title && text(r, "kind") == kind) { rows.remove(i); }
    if rows.len() >= MAX_ENTRIES { fail!("Remove a memory reference before adding another one."); }
    rows.insert(0, json!({"title": title, "kind": kind, "proof": proof, "at": utc}));
    persist(p, agent, rows)
}
pub fn forget(p: &mut Profile, agent: &str, title: &str, kind: &str, expected: &str) -> Res<()> {
    if !known(p, agent) { fail!("Unknown crew member."); }
    if unreadable(p, agent) { fail!("{UNREADABLE}"); }
    let mut rows = raw(p, agent);
    let is = |r: &Value, k: &str, v: &str| r.get(k).and_then(Value::as_str) == Some(v);
    let Some(i) = rows.iter().position(|r| is(r, "title", title) && is(r, "kind", kind) && is(r, "proof", expected)) else { fail!("The memory reference changed. Open it again.") };
    rows.remove(i);
    persist(p, agent, rows)
}
fn persist(p: &mut Profile, agent: &str, rows: Vec<Value>) -> Res<()> { p.set_value("crew_memory", agent, json!(rows)).map_err(|e| Fail::new(format!("Could not save crew memory: {e}"))) }
