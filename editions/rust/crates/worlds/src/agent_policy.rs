//! agent_policy.gd: switches that deny a crew member a provider or a tool, with a log of the changes.
//! An open switch is no consent. `utc` is the time in UTC as the engine writes it.
use crate::{custom_crew as crew, gd, gd::{among, same}, profile::Profile};
use liminal_base::{fail, ids, json, Fail, Map, Res, Value};

pub const AGENTS: [&str; 3] = crew::LEADS;
pub const CONTROLS: [&str; 9] = ["ollama", "claude", "openai", "lmstudio", "archive_context", "offline_fixture", "local_model", "local_worker", "magnitude"];
/// What can be opened for a sub-agent. Every other switch stays off for them.
pub const FOR_CUSTOM: [&str; 4] = ["ollama", "offline_fixture", "local_model", "local_worker"];
pub const LOG_LIMIT: usize = 48;
pub const UNREADABLE: &str = "The saved crew permissions use a format this build cannot read. Nothing was changed.";

pub fn is_custom(p: &Profile, agent: &str) -> bool { !AGENTS.contains(&agent) && crew::has(p, agent) }
/// Permissions in another layout. They are never saved over, and every switch reads as off.
pub fn unreadable(p: &Profile) -> bool {
    let saved = p.section("agent_policy");
    !saved.is_empty() && (!saved.get("rules").is_some_and(Value::is_object) || saved.get("audit").is_some_and(|a| !a.is_array()))
}
fn row<'a>(p: &'a Profile, agent: &str) -> Option<&'a Value> { p.section("agent_policy").get("rules").and_then(|r| r.get(agent)) }
/// Every switch of a crew member, or nothing for somebody unknown.
pub fn rules(p: &Profile, agent: &str) -> Map<String, Value> {
    let custom = is_custom(p, agent);
    if !AGENTS.contains(&agent) && !custom { return Map::new(); }
    let closed = unreadable(p) || custom && !crew::on_staff(p, agent) || row(p, agent).is_some_and(|r| !r.is_object());
    CONTROLS.iter().map(|key| {
        let set = row(p, agent).and_then(|r| r.get(*key));
        let on = set.is_some_and(|v| v == true);
        let open = if custom { FOR_CUSTOM.contains(key) && on } else if matches!(*key, "lmstudio" | "magnitude") { on } else { set.is_none() || on };
        (key.to_string(), json!(open && !closed))
    }).collect()
}
pub fn allows(p: &Profile, agent: &str, key: &str) -> bool { rules(p, agent).get(key).is_some_and(|v| v == true) }
/// The generation of a sub-agent's approvals for the worker: it changes with each change of a switch
/// for local work, so that no earlier approval fits again.
pub fn worker_epoch(p: &Profile, agent: &str) -> String {
    if !is_custom(p, agent) || !crew::on_staff(p, agent) { return String::new(); }
    row(p, agent).and_then(|r| r.get("worker_epoch")).and_then(Value::as_str).filter(|e| gd::len(e) == 32).unwrap_or("").into()
}
/// Whether a request may be prepared at all. It sends nothing and consents to nothing.
pub fn check(p: &Profile, agent: &str, provider: &str, uses_archive: bool) -> Res<()> {
    let row = rules(p, agent);
    if row.is_empty() || !["ollama", "claude", "openai", "lmstudio", "magnitude"].contains(&provider) { fail!("Unknown agent or model provider."); }
    if row[provider] != true { fail!("Provider disabled for this agent in Crew Permissions."); }
    if provider == "lmstudio" && uses_archive { fail!("LM Studio accepts desktop chat text only; Archive attachments are not sent."); }
    if provider == "magnitude" && uses_archive { fail!("Magnitude accepts desktop chat text only; Archive attachments are not sent."); }
    if uses_archive && row["archive_context"] != true { fail!("Archive attachments disabled for this agent in Crew Permissions."); }
    Ok(())
}
pub fn set_permission(p: &mut Profile, agent: &str, key: &str, allow: bool, utc: &str) -> Res<()> {
    if !CONTROLS.contains(&key) || !AGENTS.contains(&agent) && (!crew::on_staff(p, agent) || !FOR_CUSTOM.contains(&key)) { fail!("Unknown agent or permission."); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let mut user = rules(p, agent);
    if user[key] == allow { return Ok(()); }
    user[key] = json!(allow);
    if is_custom(p, agent) {
        let epoch = if matches!(key, "local_model" | "local_worker") { ids::hex(16) } else { worker_epoch(p, agent) };
        if !epoch.is_empty() { user.insert("worker_epoch".into(), json!(epoch)); }
    }
    let old = p.section("agent_policy");
    let mut all = old.get("rules").map_or_else(Map::new, |r| gd::map(r).clone());
    let mut audit = old.get("audit").and_then(Value::as_array).cloned().unwrap_or_default();
    all.insert(agent.into(), Value::Object(user));
    log(&mut audit, agent, key, allow, utc);
    let next = json!({"rules": all, "audit": audit});
    // The approval of a waiting worker goes in the same save as the permission it was given under.
    let mut sections = vec![("agent_policy", next)];
    if ticket_falls(p, agent, key) { sections.push(("worker_handoff", json!({}))); }
    p.set_values(sections).map_err(|e| Fail::new(format!("Could not save agent permissions: {e}")))
}
/// The record without one sub-agent's switches, to be saved together with their staff file. Every
/// switch that was on gets its line in the log.
pub fn without(p: &Profile, agent: &str, utc: &str) -> Value {
    let mut next = p.section("agent_policy").clone();
    if !next.get("rules").is_some_and(Value::is_object) { return Value::Object(next); }
    let open = rules(p, agent);
    if let Some(r) = next["rules"].as_object_mut() { r.shift_remove(agent); }
    let mut lines = next.get("audit").and_then(Value::as_array).cloned().unwrap_or_default();
    for key in CONTROLS { if open.get(key).is_some_and(|v| v == true) { log(&mut lines, agent, key, false, utc); } }
    if !lines.is_empty() { next.insert("audit".into(), json!(lines)); }
    Value::Object(next)
}
fn log(lines: &mut Vec<Value>, agent: &str, key: &str, allow: bool, utc: &str) {
    lines.push(json!({"agent": agent, "permission": key, "enabled": allow, "utc": utc}));
    lines.drain(..lines.len().saturating_sub(LOG_LIMIT));
}
/// As in the original, the version is looked up among whole numbers, so an approval that was read from
/// the file again is not taken back here. The worker checks the permission once more before it runs.
fn ticket_falls(p: &Profile, agent: &str, key: &str) -> bool {
    let ticket = p.section("worker_handoff");
    if !AGENTS.contains(&agent) || !among(ticket.get("version"), &[1, 2, 4]) || key != "archive_context" && ticket.get("provider") != Some(&json!(key)) { return false; }
    let tasks = p.section("workbench").get("tasks").and_then(Value::as_array);
    tasks.and_then(|t| t.iter().find(|r| r.is_object() && same(r.get("id"), ticket.get("id")))).is_some_and(|r| gd::text(r, "crew") == agent && gd::text(r, "recipe") == "model")
}
/// The changes that can be shown.
pub fn audit(p: &Profile) -> Vec<Value> {
    let rows = p.section("agent_policy").get("audit").and_then(Value::as_array).map_or(&[][..], |a| &a[a.len().saturating_sub(LOG_LIMIT)..]);
    rows.iter().filter(|e| {
        e.get("agent").and_then(Value::as_str).is_some_and(|a| AGENTS.contains(&a) || is_custom(p, a)) && CONTROLS.contains(&gd::text(e, "permission"))
            && e.get("enabled").is_some_and(Value::is_boolean) && e.get("utc").and_then(Value::as_str).is_some_and(|u| gd::len(u) <= 32)
    }).cloned().collect()
}
