//! hand_down.gd: a lead passes a queued task to somebody who reports to them. The person reviews and
//! confirms each one; nothing runs because of it, and an approval given before no longer fits.
use crate::{afterhours, agent_policy as policy, custom_crew as crew, gd::{int, same, text}, profile::Profile, somnia::hash, workbench::{eligible, Workbench}};
use liminal_base::{fail, json, Fail, Res, Value};

/// Whether somebody on staff reports to this crew member directly, or might while the saved teams
/// cannot be read; the review then says so.
pub fn has_team(p: &Profile, who: &str) -> bool { let leads = crew::bosses(p); leads.values().any(|l| l == who) || crew::teams_unreadable(p) && leads.contains_key(who) }
/// Who can take a task, why the others cannot, and the proof that a confirmation must bring back.
pub fn review(p: &Profile, b: &Workbench, id: i64) -> Res<Value> {
    let job = b.task(id).filter(|j| j["state"] == "queued").ok_or(Fail::new("Only a queued task can be handed down."))?;
    let (owner, recipe) = (text(&job, "crew"), text(&job, "recipe"));
    if !matches!(recipe, "fixture" | "local_model") { fail!("A sub-agent reads no Archive note, so this task stays with its owner."); }
    if same(p.section("worker_handoff").get("id"), Some(&json!(id))) { fail!("Revoke the saved worker approval before handing this task down."); }
    if crew::unreadable(p) || policy::unreadable(p) { fail!("The saved staff files or permissions could not be read, so nothing was handed down."); }
    if crew::teams_unreadable(p) { fail!("The saved teams could not be read, so nothing was handed down."); }
    if afterhours::unreadable(p) { fail!("The department ledger could not be read, so nothing was handed down."); }
    let home = afterhours::assignment(p, owner);
    let linked = afterhours::tasks(p, b, &home).iter().any(|t| int(&t["id"]) == id);
    let leads = crew::bosses(p);
    let (mut team, mut seen) = (vec![], vec![]);
    for m in crew::staff(p).iter().filter(|m| leads.get(text(m, "id")).is_some_and(|l| l == owner)) {
        let who = text(m, "id");
        let reason = if !eligible(p, who, recipe) { "is not allowed this kind of task in Crew Permissions" } else if linked && afterhours::assignment(p, who) != home { "does not work in the department this task is linked to" } else { "" };
        team.push(json!({"id": who, "reason": reason}));
        seen.push(json!([who, m["revision"], reason]));
    }
    if team.is_empty() { fail!("Nobody on staff reports to this task's owner."); }
    Ok(json!({"id": id, "title": job["title"], "recipe": recipe, "from": owner, "team": team, "proof": hash(json!(["hand-down-v1", id, job["title"], recipe, owner, int(&job["after"]), linked, home, seen]))}))
}
pub fn confirm(p: &mut Profile, b: &mut Workbench, id: i64, to: &str, proof: &str, now: &str) -> Res<i64> {
    let current = review(p, b, id)?;
    if proof.is_empty() || current["proof"] != proof { fail!("The task or the team changed. Review it again."); }
    if !current["team"].as_array().is_some_and(|t| t.iter().any(|m| m["id"] == to && m["reason"] == "")) { fail!("Choose somebody on the team who can take this task."); }
    b.hand_over(p, id, text(&current, "from"), to, now)
}
