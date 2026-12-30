//! board_clearing.gd: takes chosen finished tasks off the board. That edition writes a copy of each
//! into a new file first; here the copy is the text that `confirm` gives, and nothing is written.
use crate::{afterhours, custom_crew as crew, exact_text, gd::{int, text}, profile::Profile, somnia::{self, hash}, workbench::{self, Workbench, FINISHED}};
use liminal_base::{fail, json, Fail, Res, Value};

/// Every finished task, why it has to stay if it does, what goes with it if it does not, and the proof
/// that a confirmation must bring back.
pub fn review(p: &Profile, b: &Workbench) -> Res<Value> {
    if !p.load_error.is_empty() { fail!("{}", p.load_error); }
    if b.unreadable { fail!("{}", workbench::UNREADABLE); }
    if afterhours::unreadable(p) { fail!("The department ledger could not be read, so nothing can be cleared."); }
    let jobs = b.tasks();
    let over = |t: &&Value| FINISHED.contains(&text(t, "state"));
    let rows: Vec<Value> = jobs.iter().filter(over).map(|job| {
        let (id, after) = (int(&job["id"]), int(&job["after"]));
        let ties = afterhours::ties(p, b, id);
        let stays = if let Some(w) = jobs.iter().rfind(|t| !over(t) && int(&t["after"]) == id) { format!("Task #{} waits for it.", int(&w["id"])) }
            else if ties.handoff == "pending" { "Its department handoff is not acknowledged yet.".into() } else { String::new() };
        let mut notes = vec![];
        if ties.linked { notes.push("Its department link goes too.".into()); }
        if ties.open { notes.push("No follow-up can be prepared for its department handoff afterwards.".into()); }
        if [somnia::FOLLOWUP_TITLE, somnia::MODEL_FOLLOWUP_TITLE].contains(&text(job, "title")) && b.task(after).is_some() { notes.push(format!("SOMNIA can offer another follow-up to task #{after} afterwards, if that one stays.")); }
        json!({"id": id, "title": job["title"], "crew": job["crew"], "state": job["state"], "stays": stays, "notes": notes})
    }).collect();
    Ok(json!({"ok": true, "tasks": rows, "proof": hash(json!(["clear-v1", jobs, p.section("afterhours")]))}))
}
/// Clears the chosen tasks and gives the text of their copy: each as it was saved, its owner's name and
/// what the log says of it.
pub fn confirm(p: &mut Profile, b: &mut Workbench, ids: &[i64], proof: &str, now: &str) -> Res<String> {
    if p.read_only { fail!("This instance is read-only."); }
    let current = review(p, b)?;
    if proof.is_empty() || current["proof"] != proof { fail!("The board changed. Review the finished tasks again."); }
    let free: Vec<i64> = current["tasks"].as_array().into_iter().flatten().filter(|t| t["stays"] == "").map(|t| int(&t["id"])).collect();
    if ids.is_empty() || !ids.iter().all(|id| free.contains(id)) { fail!("Choose at least one of the listed tasks."); }
    let members = crew::members(p);
    let rows: Vec<Value> = b.tasks().into_iter().filter(|t| ids.contains(&int(&t["id"]))).map(|t| {
        let owner = members.iter().find(|m| m["id"] == t["crew"]).map_or(&t["crew"], |m| &m["name"]).clone();
        let log: Vec<Value> = b.board["events"].as_array().into_iter().flatten().filter(|e| int(&e["id"]) == int(&t["id"])).map(|e| json!({"action": e["action"], "time": e["time"]})).collect();
        json!({"task": t, "owner": owner, "activity": log})
    }).collect();
    let copy = exact_text::json(&json!({"version": 1, "scope": "finished tasks cleared off the local task board", "tasks": rows}), "  ");
    let ledger = afterhours::without_links(p, ids);
    b.clear(p, ids, ledger, now).map_err(|e| Fail::new(format!("{e} Nothing was cleared.")))?;
    Ok(copy)
}
