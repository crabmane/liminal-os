//! afterhours.gd: the departments' ledger. Links name tasks of the board and start none; a handoff
//! waits until the other department takes it. Reports and copies are texts here: that edition writes
//! each into a new folder beside its profile, this crate gives the text to its caller and writes nothing.
use crate::{custom_crew as crew, exact_text, gd, gd::{int, text, whole}, profile::Profile, somnia::hash, typed_expenses, usage_ledger as usage, workbench::{self, eligible, Workbench}};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const DEPARTMENTS: [(&str, &str); 4] = [("operations", "Operations"), ("engineering", "Engineering"), ("research", "Research"), ("creative", "Creative")];
pub const BRIEF_LIMIT: usize = 1500;
pub const LINK_LIMIT: usize = 64;
pub const HANDOFF_LIMIT: usize = 48;
const MAX_ID: i64 = 9007199254740991;
pub const UNREADABLE: &str = "The saved department ledger uses a format this build cannot read. Nothing was changed.";
const DEPARTMENT: &str = "Choose a listed department.";
const TASK: &str = "Choose an existing Workbench task.";
const MOVED: &str = "The source no longer matches this handoff.";

pub fn is_department(id: &str) -> bool { DEPARTMENTS.iter().any(|d| d.0 == id) }
fn home(agent: &str) -> &'static str { match agent { "June" => "research", "Kit" => "engineering", "Moss" => "operations", _ => "" } }

/// The ledger as this build reads it. What it cannot read is left out, and `unreadable` then says so.
#[derive(Clone, Debug, Default)]
struct Ledger { assignments: Map<String, Value>, briefs: Map<String, Value>, links: Vec<i64>, handoffs: Map<String, Value> }
impl Ledger {
    fn of(p: &Profile) -> Self {
        let stored = p.section("afterhours");
        let part = |key: &str| stored.get(key).map_or_else(Map::new, |v| gd::map(v).clone());
        let mut l = Self::default();
        let given = part("assignments");
        for id in crew_ids(p, true) { if let Some(d) = given.get(&id).filter(|d| d.as_str().is_some_and(is_department)) { l.assignments.insert(id, d.clone()); } }
        let briefs = part("briefs");
        for (id, _) in DEPARTMENTS { if let Some(b) = briefs.get(id).filter(|b| b.as_str().is_some_and(|b| gd::len(b) <= BRIEF_LIMIT)) { l.briefs.insert(id.into(), b.clone()); } }
        for v in stored.get("links").and_then(Value::as_array).filter(|a| a.len() <= LINK_LIMIT).into_iter().flatten() {
            if let Some(id) = whole(Some(v), 1, MAX_ID).filter(|id| !l.links.contains(id)) { l.links.push(id); }
        }
        l.handoffs = Some(part("handoffs")).filter(|h| h.len() <= HANDOFF_LIMIT).unwrap_or_default().into_iter().filter(|(k, row)| handoff(k, row)).collect();
        l
    }
    fn told(&self) -> Value { json!({"assignments": self.assignments, "briefs": self.briefs, "links": self.links, "handoffs": self.handoffs}) }
    fn of_agent(&self, agent: &str) -> String { self.assignments.get(agent).and_then(Value::as_str).unwrap_or(home(agent)).into() }
    /// The hash of a finished task that this department may hand off, or nothing.
    fn revision(&self, b: &Workbench, source: &str, id: i64) -> Option<String> {
        let job = b.task(id).filter(|j| j["state"] == "done" && self.links.contains(&id) && self.of_agent(text(j, "crew")) == source)?;
        // Counts are whole numbers until they were read again. The form that is read again is hashed.
        let result = gd::parse(&gd::stringify(&job["result"], ""))?;
        Some(hash(json!([id, job["title"], job["recipe"], job["crew"], result])))
    }
    fn row(&self, id: i64) -> Value { self.handoffs.get(&id.to_string()).cloned().unwrap_or(json!({})) }
    fn current(&self, b: &Workbench, row: &Value, id: i64) -> bool { self.revision(b, text(row, "source"), id).as_deref() == Some(text(row, "revision")) }
    fn store(&self, p: &mut Profile) -> Res<()> {
        if unreadable(p) { fail!("{UNREADABLE}"); }
        p.set_value("afterhours", "", self.told()).map_err(|_| Fail::new("Could not save the department ledger."))
    }
}
fn handoff(key: &str, row: &Value) -> bool {
    let short = |k: &str, most: usize| row.get(k).and_then(Value::as_str).is_some_and(|s| gd::len(s) <= most);
    let (from, to) = (text(row, "source"), text(row, "destination"));
    key.parse::<i64>().is_ok_and(|id| (1..=MAX_ID).contains(&id) && id.to_string() == key) && is_department(from) && is_department(to) && from != to
        && matches!(text(row, "state"), "pending" | "received") && gd::len(text(row, "revision")) == 64 && short("title", 80) && short("received_utc", 32)
        && row.get("followup").is_none_or(|f| whole(Some(f), 1, MAX_ID).is_some())
}

/// A saved ledger holding something this build would leave out of its next save. An empty one is new.
pub fn unreadable(p: &Profile) -> bool {
    let stored = p.section("afterhours");
    if stored.is_empty() { return false; }
    let read = Ledger::of(p).told();
    stored.iter().any(|(k, v)| match (read.get(k), v) { (Some(Value::Object(a)), Value::Object(b)) => a.len() != b.len(), (Some(Value::Array(a)), Value::Array(b)) => a.len() != b.len(), _ => true })
}
pub fn crew_ids(p: &Profile, former: bool) -> Vec<String> {
    crew::LEADS.iter().map(|s| s.to_string()).chain(crew::members(p).iter().filter(|r| former || r.get("active").is_none_or(|a| a == true)).map(|r| text(r, "id").into())).collect()
}
/// The department somebody works in, or nothing.
pub fn assignment(p: &Profile, agent: &str) -> String { Ledger::of(p).of_agent(agent) }
pub fn assign(p: &mut Profile, agent: &str, department: &str) -> Res<()> {
    if !crew_ids(p, false).iter().any(|id| id == agent) { fail!("Choose an existing crew member."); }
    if !is_department(department) { fail!("{DEPARTMENT}"); }
    let mut l = Ledger::of(p);
    l.assignments.insert(agent.into(), json!(department));
    l.store(p)
}
pub fn brief(p: &Profile, department: &str) -> String { Ledger::of(p).briefs.get(department).and_then(Value::as_str).unwrap_or("").into() }
pub fn save_brief(p: &mut Profile, department: &str, body: &str) -> Res<()> {
    if !is_department(department) { fail!("{DEPARTMENT}"); }
    if gd::len(body) > BRIEF_LIMIT { fail!("Department briefs are limited to {BRIEF_LIMIT} characters."); }
    let mut l = Ledger::of(p);
    if gd::strip(body).is_empty() { l.briefs.shift_remove(department); } else { l.briefs.insert(department.into(), json!(body)); }
    l.store(p)
}
/// The linked tasks of whoever works in this department now.
pub fn tasks(p: &Profile, b: &Workbench, department: &str) -> Vec<Value> {
    if !is_department(department) { return vec![]; }
    let l = Ledger::of(p);
    l.links.iter().filter_map(|id| b.task(*id).filter(|j| l.of_agent(text(j, "crew")) == department).map(|j| json!({"id": id, "title": j["title"], "crew": j["crew"], "state": j["state"]}))).collect()
}
pub fn link_task(p: &mut Profile, b: &Workbench, department: &str, id: i64) -> Res<()> {
    if !is_department(department) { fail!("{DEPARTMENT}"); }
    let job = b.task(id).filter(|_| (1..=MAX_ID).contains(&id)).ok_or(Fail::new(TASK))?;
    let mut l = Ledger::of(p);
    if l.of_agent(text(&job, "crew")) != department { fail!("The task's assigned crew member belongs to another department."); }
    if l.links.contains(&id) { return Ok(()); }
    if l.links.len() >= LINK_LIMIT { fail!("The department ledger is at its limit of {LINK_LIMIT} task links."); }
    l.links.push(id);
    l.store(p)
}
pub fn unlink_task(p: &mut Profile, b: &Workbench, department: &str, id: i64) -> Res<()> {
    if !is_department(department) { fail!("{DEPARTMENT}"); }
    let mut l = Ledger::of(p);
    if !l.links.contains(&id) { fail!("That task is not linked."); }
    if b.task(id).is_some_and(|j| l.of_agent(text(&j, "crew")) != department) { fail!("The task is linked in another department."); }
    l.links.retain(|n| *n != id);
    l.store(p)
}
/// What the ledger holds of one task.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ties { pub linked: bool, pub handoff: String, /** A follow-up to its handoff can still be prepared. */ pub open: bool }
pub fn ties(p: &Profile, b: &Workbench, id: i64) -> Ties {
    let l = Ledger::of(p);
    let row = l.row(id);
    Ties { linked: l.links.contains(&id), handoff: text(&row, "state").into(), open: row["state"] == "received" && row.get("followup").is_none() && l.current(b, &row, id) }
}
/// The ledger without the links of these tasks, or nothing when none of them is linked. Handoffs stay:
/// they are the record of what passed between departments.
pub(crate) fn without_links(p: &Profile, ids: &[i64]) -> Option<Value> {
    let mut l = Ledger::of(p);
    let had = l.links.len();
    l.links.retain(|id| !ids.contains(id));
    (l.links.len() != had).then(|| l.told())
}
pub fn metrics(p: &Profile, b: &Workbench, department: &str) -> Map<String, Value> {
    let count = |state: &str| json!(tasks(p, b, department).iter().filter(|t| t["state"] == state).count());
    let mut out: Map<String, Value> = ["queued", "running", "done", "failed", "cancelled"].iter().map(|s| (s.to_string(), count(s))).collect();
    out.insert("inbox".into(), json!(handoffs(p, b, department).iter().filter(|r| r["destination"] == department && r["state"] == "pending").count()));
    out
}
/// Finished model tasks that are linked here now. Somebody who moves takes theirs along, so this is no
/// history of the department.
pub fn linked_usage(p: &Profile, b: &Workbench, department: &str) -> Option<Value> {
    let jobs: Vec<Value> = tasks(p, b, department).iter().filter_map(|t| b.task(int(&t["id"]))).collect();
    let mut out = json!({"version": 1, "scope": "current_linked_completed_model_tasks", "department": department});
    if let (Some(o), Value::Object(m)) = (out.as_object_mut(), measured(&jobs)) { o.extend(m); }
    is_department(department).then_some(out)
}
/// Finished model tasks among these, with the token counts their replies came with.
pub fn measured(jobs: &[Value]) -> Value {
    let (mut with, mut without) = (0, 0);
    let mut providers: Map<String, Value> = Map::new();
    for job in jobs.iter().filter(|j| j["state"] == "done" && matches!(text(j, "recipe"), "model" | "local_model")) {
        let (result, provider) = (&job["result"], text(&job["result"], "provider"));
        let count = |key: &str, most: i64| result.get("usage").and_then(|u| whole(u.get(key), 0, most));
        let (Some(input), Some(output), true) = (count("input", 3_000_000), count("output", 1_000_000), usage::is_provider(provider)) else { without += 1; continue };
        with += 1;
        let old = providers.get(provider).cloned().unwrap_or(json!({"tasks": 0, "input": 0, "output": 0}));
        providers.insert(provider.into(), json!({"tasks": int(&old["tasks"]) + 1, "input": int(&old["input"]) + input, "output": int(&old["output"]) + output}));
    }
    json!({"completed": with + without, "with_usage": with, "without_usage": without, "providers": providers})
}
/// Everything this profile measured, side by side. Counts only: no title, name, prompt or answer. The
/// figures of the tasks and of the providers cover different things and are never subtracted.
pub fn operations_report(p: &Profile, b: &Workbench) -> Res<Value> {
    if !p.load_error.is_empty() { fail!("{}", p.load_error); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    if b.unreadable { fail!("{}", workbench::UNREADABLE); }
    if !usage::whole(p) { fail!("The saved usage record uses a format this build cannot read, so no report can be made from it."); }
    if typed_expenses::unreadable(p) { fail!("The saved expenses use a format this build cannot read, so no report can be made from them."); }
    let mut linked = vec![];
    let mut departments = Map::new();
    for (id, _) in DEPARTMENTS {
        let mut work = metrics(p, b, id);
        let inbox = work.shift_remove("inbox").unwrap_or_default();
        let (mut sent, mut received, mut changed) = (0, 0, 0);
        for row in handoffs(p, b, id) { if row["source"] == id { sent += 1; } else if row["state"] == "received" { received += 1; } else if row["current"] == false { changed += 1; } }
        let here: Vec<i64> = tasks(p, b, id).iter().map(|t| int(&t["id"])).collect();
        let jobs: Vec<Value> = here.iter().filter_map(|id| b.task(*id)).collect();
        departments.insert(id.into(), json!({"linked_work": work, "handoffs": {"sent": sent, "received": received, "waiting_for_receipt": inbox, "waiting_source_changed": changed}, "completed_model_tasks": measured(&jobs)}));
        linked.extend(here);
    }
    let loose: Vec<Value> = b.tasks().into_iter().filter(|t| !linked.contains(&int(&t["id"]))).collect();
    let ledger = usage::retained_report(p);
    let providers: Map<String, Value> = gd::map(&ledger["providers"]).iter().filter(|(_, r)| int(&r["attempts"]) > 0)
        .map(|(id, r)| (id.clone(), json!({"attempts": r["attempts"], "without_token_report": int(&r["attempts"]) - int(&r["reported"]), "input": r["input"], "output": r["output"]}))).collect();
    let dates: Vec<&Value> = ledger["days"].as_array().into_iter().flatten().map(|d| &d["utc_day"]).collect();
    let mut report = json!({"version": 1, "scope": "whole local profile", "departments": departments, "completed_model_tasks_not_linked": measured(&loose),
        "provider_requests": {"utc_dates": dates, "providers": providers, "coverage": "At most the last seven recorded UTC dates, chats and failed requests included. Task figures have no date limit, so do not subtract one from the other."},
        "expenses": "unavailable: this app sees token counts, not prices or bills"});
    // What was typed stands beside that line and does not replace it.
    if let Some(typed) = typed_expenses::totals(p) { report["typed_expenses"] = typed; }
    Ok(report)
}
/// The text of the report, if it is still the one that was reviewed.
pub fn reviewed_report(p: &Profile, b: &Workbench, reviewed: &str) -> Res<String> { reviewed_text(p, &operations_report(p, b)?, reviewed) }
pub(crate) fn reviewed_text(p: &Profile, current: &Value, reviewed: &str) -> Res<String> {
    if exact_text::json(current, "  ") != reviewed { fail!("The records changed. Review a fresh report."); }
    if p.read_only || !p.load_error.is_empty() { fail!("Only the writer of a readable profile can save a report."); }
    Ok(reviewed.into())
}

/// What would be handed off: the title, the task's revision and the proof of this review.
#[derive(Clone, Debug)]
pub struct Reviewed { pub title: String, pub revision: String, pub proof: String }
pub fn preview_handoff(p: &Profile, b: &Workbench, source: &str, destination: &str, id: i64) -> Res<Reviewed> {
    if !is_department(source) || !is_department(destination) || source == destination { fail!("Choose two different departments."); }
    let l = Ledger::of(p);
    if l.handoffs.contains_key(&id.to_string()) { fail!("This completed task already has a handoff."); }
    let revision = l.revision(b, source, id).ok_or(Fail::new("Only a linked, completed task can be handed off."))?;
    Ok(Reviewed { title: b.task(id).map_or(String::new(), |t| text(&t, "title").into()), proof: hash(json!([source, destination, id, revision])), revision })
}
pub fn create_handoff(p: &mut Profile, b: &Workbench, source: &str, destination: &str, id: i64, proof: &str) -> Res<()> {
    let r = preview_handoff(p, b, source, destination, id)?;
    if r.proof != proof { fail!("The reviewed handoff changed. Preview it again."); }
    let mut l = Ledger::of(p);
    if l.handoffs.len() >= HANDOFF_LIMIT { fail!("The handoff ledger is full: {HANDOFF_LIMIT} handoffs. Withdraw one that is waiting, or clear acknowledged ones off it first."); }
    l.handoffs.insert(id.to_string(), json!({"title": r.title, "source": source, "destination": destination, "revision": r.revision, "state": "pending", "received_utc": ""}));
    l.store(p)
}
/// The handoffs to and from a department. One is `current` while its task is as it was handed off.
pub fn handoffs(p: &Profile, b: &Workbench, department: &str) -> Vec<Value> {
    let l = Ledger::of(p);
    if !is_department(department) { return vec![]; }
    l.handoffs.iter().filter(|(_, r)| r["source"] == department || r["destination"] == department).map(|(key, r)| {
        let (id, mut row) = (key.parse().unwrap_or(0), r.clone());
        row["id"] = json!(id);
        row["current"] = json!(l.current(b, r, id));
        row
    }).collect()
}
pub fn receive_handoff(p: &mut Profile, b: &Workbench, department: &str, id: i64, revision: &str, utc: &str) -> Res<()> {
    let mut l = Ledger::of(p);
    let row = l.row(id);
    if text(&row, "destination") != department || row["state"] != "pending" { fail!("No pending handoff for this department."); }
    if row["revision"] != revision || !l.current(b, &row, id) { fail!("{MOVED}"); }
    let row = &mut l.handoffs[&id.to_string()];
    row["state"] = json!("received");
    row["received_utc"] = json!(utc);
    l.store(p)
}
/// The fixed task that can follow a handoff: its title and the proof of this review.
pub fn preview_followup(p: &Profile, b: &Workbench, department: &str, id: i64, who: &str) -> Res<(String, String)> {
    let l = Ledger::of(p);
    let row = l.row(id);
    if text(&row, "destination") != department || row["state"] != "received" { fail!("Acknowledge a handoff in this department first."); }
    if row.get("followup").is_some() { fail!("This handoff already has a follow-up."); }
    if !l.current(b, &row, id) { fail!("{MOVED}"); }
    if l.of_agent(who) != department { fail!("Choose a crew member in the receiving department."); }
    if !eligible(p, who, "fixture") { fail!("This crew member needs the offline Arcade permission."); }
    if l.links.len() >= LINK_LIMIT { fail!("The department link limit was reached."); }
    let title = format!("Arcade follow-up for #{id}");
    let proof = hash(json!([1, department, id, who, row["revision"], title, "fixture"]));
    Ok((title, proof))
}
pub fn queue_followup(p: &mut Profile, b: &mut Workbench, department: &str, id: i64, who: &str, proof: &str, now: &str) -> Res<i64> {
    let (title, current) = preview_followup(p, b, department, id, who)?;
    if current != proof { fail!("The reviewed follow-up changed. Preview it again."); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let l = Ledger::of(p).told();
    b.queue_department_followup(p, &title, who, id, l, now)
}
pub fn withdraw_handoff(p: &mut Profile, department: &str, id: i64) -> Res<()> {
    let mut l = Ledger::of(p);
    let row = l.row(id);
    if text(&row, "source") != department || row["state"] != "pending" { fail!("Only the sending department can withdraw a pending handoff."); }
    l.handoffs.shift_remove(&id.to_string());
    l.store(p)
}
/// Every received handoff with what clearing it changes. A waiting one is not here: its sender can
/// withdraw it, its receiver can take it.
pub fn review_clearing(p: &Profile, b: &Workbench) -> Res<Value> {
    if !p.load_error.is_empty() { fail!("{}", p.load_error); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    if b.unreadable { fail!("{}", workbench::UNREADABLE); }
    let l = Ledger::of(p);
    let rows: Vec<Value> = l.handoffs.iter().filter(|(_, r)| r["state"] == "received").map(|(key, r)| {
        let id: i64 = key.parse().unwrap_or(0);
        let mut notes = vec![];
        if b.task(id).is_some_and(|t| t["state"] == "done") {
            if r.get("followup").is_none() { notes.push("No follow-up was queued for it, and none can be afterwards unless its task is handed off again."); }
            notes.push("Its task is still on the board and can be handed off again afterwards.");
        }
        json!({"id": id, "title": r["title"], "source": r["source"], "destination": r["destination"], "received_utc": r["received_utc"], "notes": notes})
    }).collect();
    Ok(json!({"ok": true, "handoffs": rows, "held": l.handoffs.len(), "proof": hash(json!(["clear-handoffs-v1", b.tasks(), l.told()]))}))
}
/// Takes received handoffs off the ledger and gives the text of their copy, which that edition writes
/// into a file before it clears them. Tasks, links and follow-ups stay.
pub fn clear_handoffs(p: &mut Profile, b: &Workbench, ids: &[i64], proof: &str) -> Res<String> {
    if p.read_only { fail!("This instance is read-only."); }
    let current = review_clearing(p, b)?;
    if proof.is_empty() || current["proof"] != proof { fail!("The records changed. Review the acknowledged handoffs again."); }
    let listed: Vec<i64> = current["handoffs"].as_array().into_iter().flatten().map(|r| int(&r["id"])).collect();
    if ids.is_empty() || !ids.iter().all(|id| listed.contains(id)) { fail!("Choose at least one of the listed handoffs."); }
    let mut l = Ledger::of(p);
    let rows: Vec<Value> = listed.iter().filter(|id| ids.contains(id)).filter_map(|id| l.handoffs.shift_remove(&id.to_string()).map(|r| json!({"task": id, "handoff": r}))).collect();
    let copy = exact_text::json(&json!({"version": 1, "scope": "acknowledged handoffs cleared off the local department ledger", "handoffs": rows}), "  ");
    l.store(p).map_err(|e| Fail::new(format!("{e} Nothing was cleared.")))?;
    Ok(copy)
}
