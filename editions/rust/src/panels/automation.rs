//! Automation Plant: the colony's workflows, drawn as a line of stations. Each station is a step the
//! harness runs, and its state is the one the harness recorded. Counterpart of
//! `src/ui/automation-panel.mjs`, with what is data in `src/ui/production-floor.mjs`.
use super::parts::*;
use super::shared;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, js, json, Res, Value};
use liminal_harness::index::Agent;
use std::collections::HashMap;

const KIND: [(&str, &str); 6] = [("agent", "Agent"), ("approval", "Your approval"), ("condition", "Condition"), ("check", "Check"), ("commit", "Commit"), ("archive", "Archive")];
const DAYS: [&str; 7] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LOCAL: &str = " (this computer’s local time)";
const NOT_CONNECTED: [&str; 3] = ["Calendar · not connected. The app has no calendar it can read, so a meeting cannot start a workflow.", "E-mail · not connected. The app has no mailbox it can read, so a message cannot start a workflow.",
    "GitHub · not connected. It would need your account and a connection over the network that the app does not have. A new commit in the project repository on this computer can start one."];
fn kind_word(k: &str) -> &str { KIND.iter().find(|x| x.0 == k).map_or(k, |x| x.1) }
pub fn status_word(s: &str) -> &str { match s { "pending" => "waiting its turn", "running" => "working", "waiting" => "waiting for you", s => s } }

// When a workflow runs

/// A schedule as the picks of this page. Weekly and monthly are cron schedules of one shape: this and
/// `schedule_from` are the only place that reads and writes it, and any other cron stays as written.
#[derive(Clone, Debug, PartialEq)]
pub struct Picks { pub how: String, pub every: String, pub time: String, pub weekday: String, pub monthday: String, pub cron: String }
pub fn schedule_picks(w: &Value) -> Picks {
    let cron = w["cron"].as_str();
    let mut p = Picks { how: "none".into(), every: "60".into(), time: "07:00".into(), weekday: "1".into(), monthday: "1".into(), cron: cron.unwrap_or("0 7 * * 1-5").into() };
    if js::truthy(&w["every"]) { p.how = "every".into(); p.every = word(&w["every"]); return p; }
    if let Some(t) = w["daily"].as_str() { p.how = "daily".into(); p.time = t.into(); return p; }
    let Some(cron) = cron.filter(|c| !c.is_empty()) else { return p };
    p.how = "cron".into();
    let parts: Vec<&str> = cron.split(' ').collect();
    let small = |t: &str| (1..=2).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_digit());
    if let [m, h, day, "*", week] = parts[..] {
        if !small(m) || !small(h) { return p; }
        let time = format!("{h:0>2}:{m:0>2}");
        if day == "*" && week.len() == 1 && matches!(week.as_bytes()[0], b'0'..=b'7') { (p.how, p.time, p.weekday) = ("weekly".into(), time, if week == "7" { "0".into() } else { week.into() }); }
        else if small(day) && week == "*" { (p.how, p.time, p.monthday) = ("monthly".into(), time, day.trim_start_matches('0').into()); }
    }
    p
}
pub fn schedule_from(p: &Picks) -> Res<Value> {
    let t = p.time.trim();
    Ok(match p.how.as_str() {
        "none" => Value::Null, "every" => json!({ "every": number(&p.every) }), "daily" => json!({ "daily": t }), "cron" => json!({ "cron": p.cron }),
        how => {
            let at = t.split_once(':').filter(|(h, m)| h.len() == 2 && m.len() == 2).and_then(|(h, m)| Some((h.parse::<u8>().ok().filter(|h| *h < 24)?, m.parse::<u8>().ok().filter(|m| *m < 60)?)));
            let Some((h, m)) = at else { fail!("A time of day is HH:MM on the 24-hour clock.") };
            json!({ "cron": if how == "weekly" { format!("{m} {h} * * {}", p.weekday) } else { format!("{m} {h} {} * *", p.monthday) } })
        }
    })
}
pub fn how_it_starts(w: &Value) -> String {
    let (p, t) = (schedule_picks(&w["schedule"]), &w["trigger"]);
    let by_time = match p.how.as_str() {
        "every" => format!("every {}", plural(p.every.parse().unwrap_or(0), "minute", "minutes")), "daily" => format!("daily at {}", p.time),
        "weekly" => format!("weekly on {} at {}{LOCAL}", DAYS[p.weekday.parse::<usize>().unwrap_or(0) % 7], p.time), "monthly" => format!("monthly on day {} at {}{LOCAL}", p.monthday, p.time), "cron" => format!("on the cron schedule “{}”{LOCAL}", p.cron), _ => String::new() };
    let by_event = match t["on"].as_str() {
        Some("task.done") => "when a task in the project finishes".into(), Some("file.changed") if s(t, "path") == "." => "when a file in the project folder changes".into(), Some("file.changed") => format!("when “{}” changes", shared::visible(s(t, "path")).0),
        Some("repo.commit") => "when the project repository has a new commit".into(), Some("webhook") => "when a call comes in to its address".into(), _ => String::new() };
    let all: Vec<String> = [by_time, by_event].into_iter().filter(|x: &String| !x.is_empty()).collect();
    if all.is_empty() { "when you start it".into() } else { all.join(" and ") }
}

// Stations

/// What the harness accepts back: the step as defined, without what a run or a default added.
pub fn strip(x: &Value) -> Value {
    let mut out = json!({});
    let mut take = |keys: &[&str]| for k in keys { if x.get(*k).is_some_and(|v| !v.is_null()) { out[*k] = x[*k].clone(); } };
    take(&["id", "kind", "title", "after", "when"]);
    match s(x, "kind") {
        "agent" => take(&["agentId", "goal", "retries", "onFailure", "priority", "timeoutMinutes"]), "approval" => take(&["prompt", "onFailure"]), "check" => take(&["check", "onFailure"]), "commit" => take(&["message", "onFailure"]),
        "condition" => take(if matches!(s(x, "test"), "contains" | "verdict") { &["step", "test", "value"] } else { &["step", "test"] }), _ => {}
    }
    out
}
fn free_id(steps: &[Value], kind: &str) -> String {
    let base = if kind == "approval" { "approve" } else { kind };
    (1..).map(|i| if i == 1 { base.to_owned() } else { format!("{base}-{i}") }).find(|id| !steps.iter().any(|x| x["id"] == id.as_str())).unwrap_or_default()
}
/// Stations may share a title; those are told apart by their step id.
fn station_names(steps: &[Value]) -> HashMap<String, String> {
    let said = |x: &Value| s(x, "title").trim().to_lowercase();
    steps.iter().map(|x| (s(x, "id").to_owned(), if steps.iter().filter(|o| said(o) == said(x)).count() > 1 { format!("{} ({})", s(x, "title"), s(x, "id")) } else { s(x, "title").to_owned() })).collect()
}
/// Compares definitions, never a run's passing output, task ids or status.
pub fn compare_stations(recorded: &[Value], current: &[Value]) -> Vec<String> {
    const LABELS: [(&str, &str); 17] = [("kind", "type"), ("title", "title"), ("after", "connections"), ("when", "branch"), ("agentId", "agent"), ("goal", "goal"), ("retries", "retries"), ("timeoutMinutes", "timeout"), ("onFailure", "failure handling"), ("priority", "priority"), ("prompt", "approval question"), ("step", "test source"), ("test", "test"), ("value", "test value"), ("check", "project check"), ("message", "commit message"), ("id", "id")];
    let mut out = vec![];
    for old in recorded {
        let (a, id) = (strip(old), s(old, "id"));
        let Some(b) = current.iter().find(|x| x["id"] == id).map(strip) else { out.push(format!("Removed · {} ({id})", s(old, "title"))); continue };
        let changed: Vec<&str> = LABELS.iter().filter(|(k, _)| a[*k] != b[*k]).map(|x| x.1).collect();
        if !changed.is_empty() { out.push(format!("Changed · {} ({id}) · {}", s(old, "title"), changed.join(", "))); }
    }
    for x in current { if !recorded.iter().any(|o| o["id"] == x["id"]) { out.push(format!("Added · {} ({})", s(x, "title"), s(x, "id"))); } }
    out
}
/// What the last runs add up to: total, done, failed, cancelled, and the mean time of the finished ones.
pub fn line_stats(runs: &[Value]) -> String {
    let n = |k: &str| runs.iter().filter(|r| r["status"] == k).count();
    let timed: Vec<i64> = runs.iter().filter(|r| r["status"] == "done").filter_map(|r| Some(r["finishedAt"].as_i64()? - r["startedAt"].as_i64()?)).filter(|t| *t >= 0).collect();
    let mean = if timed.is_empty() { String::new() } else { format!(" · mean completed time {:.1} s (includes waits)", timed.iter().sum::<i64>() as f64 / timed.len() as f64 / 1000.0) };
    format!("Last {} runs · {} done · {} failed · {} cancelled{mean}", runs.len(), n("done"), n("failed"), n("cancelled"))
}
/// The state of one machine: a step that waits for another try, or an agent's task by its own state.
pub fn station_state(x: &Value) -> &str {
    match x["status"].as_str() { Some("pending") if !x["retryAt"].is_null() => "retry", Some("running") if x["kind"] == "agent" => list(x, "attempts").iter().find(|a| a["id"] == x["taskId"]).map_or("active", |a| s(a, "status")), Some(k) => k, None => "idle" }
}

// What a press does

pub fn create(d: &mut Desk, template: &str, project: &str, agent: &str, name: &str) -> Res<(String, String)> {
    d.may()?;
    let mut x = json!({ "templateId": template, "projectId": project, "agentId": agent });
    if !name.trim().is_empty() { x["name"] = name.trim().into(); }
    let w = d.harness().workflow_from_template(&x)?;
    Ok((s(&w, "id").into(), format!("Created “{}”{}", s(&w, "name"), if w["enabled"] == true { "." } else { ". Turn it on when you are ready." })))
}
pub fn save(d: &mut Desk, id: &str, change: &Value) -> Res<Value> { d.may()?; d.harness().update_workflow(id, change) }
pub fn run(d: &mut Desk, id: &str, input: &str) -> Res<(String, String)> { d.may()?; let r = d.harness().start_workflow(id, &input.into())?; Ok((s(&r, "id").into(), format!("Started “{}”. It is {}.", s(&r, "workflow"), s(&r, "status")))) }
pub fn cancel(d: &mut Desk, run: &str) -> Res<String> { d.may()?; d.harness().cancel_run(run)?; Ok("Run cancelled with its open tasks.".into()) }
pub fn delete(d: &mut Desk, id: &str) -> Res<String> { d.may()?; d.harness().remove_workflow(id)?; Ok("Workflow deleted.".into()) }
pub fn turn(d: &mut Desk, w: &Value) -> Res<String> { let on = w["enabled"] != true; save(d, s(w, "id"), &json!({ "enabled": on }))?; Ok(format!("“{}” is {}.", s(w, "name"), if on { "on" } else { "off" })) }
pub fn trigger(d: &mut Desk, w: &Value, on: &str, path: &str) -> Res<String> {
    let t = match on { "none" => Value::Null, "file.changed" => json!({ "on": on, "path": if path.trim().is_empty() { "." } else { path.trim() } }), _ => json!({ "on": on }) };
    save(d, s(w, "id"), &json!({ "trigger": t }))?;
    Ok(format!("Trigger saved.{}", if on == "none" || w["enabled"] == true { "" } else { " The workflow is off: turn it on to use it." }))
}
pub fn add_station(d: &mut Desk, id: &str, kind: &str) -> Res<String> {
    d.may()?;
    let w = d.harness().workflow(id)?;
    let mut steps: Vec<Value> = list(&w, "steps").iter().map(strip).collect();
    let (new, last) = (free_id(&steps, kind), steps.last().map(|x| x["id"].clone()));
    let mut x = json!({ "id": new, "kind": kind, "title": kind_word(kind), "after": last.iter().collect::<Vec<_>>() });
    match kind {
        "agent" => { let Some(a) = d.harness().agents()?.into_iter().next() else { fail!("Make an agent in Command Mode first.") }; x["agentId"] = a.id.into(); x["goal"] = "Describe what this agent should do.".into(); }
        "check" => { x["check"] = "test".into(); x["onFailure"] = "continue".into(); }
        "commit" => x["message"] = format!("Work from the {} workflow", s(&w, "name")).into(),
        "condition" => { let Some(prior) = steps.iter().find(|x| x["kind"] == "agent").or(steps.last()) else { fail!("A condition checks an earlier station; add one first.") }; x["step"] = prior["id"].clone(); x["test"] = "succeeded".into(); x["after"] = json!([prior["id"]]); }
        _ => {}
    }
    steps.push(x);
    save(d, id, &json!({ "steps": steps }))?;
    Ok(new)
}
pub fn save_station(d: &mut Desk, id: &str, version: &Value, x: &Value) -> Res<String> {
    d.may()?;
    let w = d.harness().workflow(id)?;
    if w["version"] != *version { fail!("This workflow changed since you opened the station. Close it and open it again."); }
    let steps: Vec<Value> = list(&w, "steps").iter().map(|o| strip(if o["id"] == x["id"] { x } else { o })).collect();
    save(d, id, &json!({ "steps": steps }))?;
    Ok("Station saved.".into())
}
pub fn remove_station(d: &mut Desk, id: &str, step: &str) -> Res<String> {
    d.may()?;
    let w = d.harness().workflow(id)?;
    let steps: Vec<Value> = list(&w, "steps").iter().filter(|x| x["id"] != step).map(|x| { let mut x = strip(x); x["after"] = list(&x, "after").iter().filter(|a| **a != step).cloned().collect::<Vec<_>>().into(); x }).collect();
    save(d, id, &json!({ "steps": steps }))?;
    Ok("Station removed.".into())
}
pub fn recover(d: &mut Desk, w: &Value, r: &Value, name: &str) -> Res<String> {
    d.may()?;
    let copy = d.harness().recover_blueprint(&json!({ "runId": r["id"], "workflowId": w["id"], "projectId": w["projectId"], "version": r["version"], "name": name.trim() }))?;
    Ok(format!("Saved “{}”. No work started.", s(&copy, "name")))
}
pub fn export(d: &mut Desk, id: &str, path: &str) -> Res<String> {
    d.may()?;
    let data = d.harness().export_workflow(id)?;
    shared::save(path, &serde_json::to_string_pretty(&data)?, "export the workflow")?;
    Ok(format!("Exported “{}”.", s(&data, "name")))
}
pub fn import(d: &mut Desk, project: &str, path: &str) -> Res<(String, String)> {
    d.may()?;
    let bytes = shared::read(path, 1024 * 1024, "Choose a workflow file under 1 MB.")?;
    let Some(data) = std::str::from_utf8(&bytes).ok().and_then(js::parse) else { fail!("That file is not a LIMINAL OS workflow.") };
    let w = d.harness().import_workflow(&data, Some(project))?;
    Ok((s(&w, "id").into(), format!("Imported “{}”{}", s(&w, "name"), if w["enabled"] == true { "." } else { "; it stays off until you turn it on." })))
}
/// A new secret for the calls that start a workflow. It is shown once; only a hash of it is kept.
pub fn secret(d: &mut Desk, id: &str) -> Res<String> { d.may()?; Ok(s(&d.harness().hook_secret(id)?, "secret").into()) }

// The page

struct Open { w: Value, runs: Vec<Value>, live: bool, /** The run whose states the stations show. */ shown: Option<Value>, watch: Value, prior_review: Value, shown_review: Value }
struct View { agents: Vec<Agent>, projects: Vec<(String, String)>, all: Vec<Value>, names: HashMap<String, String>, gates: Vec<Value>, open: Option<Open> }
fn view(d: &Desk, open: Option<&str>, run: Option<&str>) -> Res<View> {
    let h = d.harness();
    let all = h.workflows()?;
    let names = name_all(all.iter().map(|w| (s(w, "id"), s(w, "name"))), &["Close the station"], |n| vec![format!("Open {n}"), format!("Close {n}")]);
    let open = match open.and_then(|id| all.iter().find(|w| w["id"] == id)) {
        None => None,
        Some(w) => {
            let runs = h.workflow_runs(w["id"].as_str(), 50)?;
            let live = runs.iter().find(|r| matches!(s(r, "status"), "running" | "waiting"));
            let shown = runs.iter().find(|r| run.is_some_and(|x| r["id"] == x)).or(live).map(|r| h.production_report(s(r, "id"))).transpose()?;
            // A retrospective must never stop the operator from using a working workflow.
            let readable = |r: Res<Option<Value>>| match r { Ok(v) => v.unwrap_or_default(), Err(_) => json!({ "unavailable": true }) };
            let prior_review = readable(h.latest_workflow_retrospective(s(w, "id")));
            let shown_review = shown.as_ref().map_or(Value::Null, |v| readable(h.workflow_retrospective(s(v, "id"))));
            Some(Open { live: live.is_some(), shown, watch: h.workflow_watch(s(w, "id"))?, runs, w: w.clone(), prior_review, shown_review })
        }
    };
    Ok(View { agents: h.agents()?, projects: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect(), gates: h.waiting_steps()?, all, names, open })
}
#[derive(Default)]
pub struct Automation { kept: Kept<View>, open: Option<String>, run: Option<String>, step: Option<String>, look: Option<String>, draft: Option<(String, Value, Value)>, territory: Option<String>, confirm: bool, forms: HashMap<String, Form>, input: String, add: String, /** Shown once, for the workflow that is open. */ secret: Option<String>, make: Form }
impl Automation {
    fn show(&mut self, id: Option<String>) { (self.open, self.run, self.step, self.look, self.draft, self.confirm, self.secret) = (id, None, None, None, None, false, None); self.input.clear(); self.kept.forget(); }
}
fn decide(c: &mut Ctx<'_>, run: &str, step: &str, yes: bool) { c.act(|d| super::approvals::decide_step(d, run, step, yes).map(|r| format!("{} The run is {}.", if yes { "Approved." } else { "Denied." }, s(&r, "status")))); }
impl Tool for Automation {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if let Some(x) = c.hand.remove("automation") { let id = x["workflow"].as_str().map(str::to_owned); if id.is_some() { self.show(id); } if let Some(p) = x["project"].as_str() { self.show(None); self.territory = Some(p.into()); self.make.set("Workflow project", p); } }
        quiet(ui, "Workflows the harness really runs. An agent station hands its goal to that agent as a task, an approval station waits for you, a condition station picks a branch, a check station runs one of your Engineering Lab checks, a commit station commits the project repository, and an archive station files the run in project memory. Schedules and triggers only fire while dispatch is running.");
        let (open, run) = (self.open.clone(), self.run.clone());
        let kept = std::mem::take(&mut self.kept);
        let mut kept = kept;
        let v = match kept.get(c.desk.stamp, || view(c.desk, open.as_deref(), run.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("The workflows could not be read. {e}")); return; } };
        self.page(ui, c, can, v);
        if self.open == open && self.run == run { self.kept = kept; }
    }
}
impl Automation {
    fn page(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View) {
        if v.projects.is_empty() || v.agents.is_empty() { card(ui, |ui| { ui.label("A workflow needs a project and at least one agent. Make them in Command Mode first."); c.door(ui, "Open Command Mode", "command"); }); return; }
        if c.desk.paused().unwrap_or(false) { ui.label("Dispatch is stopped, so no workflow goes on until you resume it. You can still decide and edit."); }
        if !v.gates.is_empty() {
            heading(ui, &format!("Waiting for you ({})", v.gates.len()));
            let said: Vec<(String, String)> = v.gates.iter().map(|g| (format!("{}:{}", s(g, "runId"), s(g, "step")), format!("{} · {} (step {})", s(g, "workflow"), s(g, "title"), s(g, "step")))).collect();
            let called = names(said.iter().map(|(a, b)| (a.as_str(), b.as_str())));
            for (g, (id, _)) in v.gates.iter().zip(&said) { card(ui, |ui| {
                let name = &called[id];
                ui.strong(format!("{} · {}", s(g, "workflow"), s(g, "title")));
                shared::text(ui, s(g, "prompt"));
                ui.horizontal_wrapped(|ui| {
                    if button(ui, true, "Inspect run", &format!("Inspect run: {name}")) { if let Ok(r) = c.desk.harness().workflow_run(s(g, "runId")) { self.show(Some(s(&r, "workflowId").into())); self.run = Some(s(&r, "id").into()); } }
                    if main_button(ui, can, "Approve", &format!("Approve: {name}")) { decide(c, s(g, "runId"), s(g, "step"), true); }
                    if button(ui, can, "Deny", &format!("Deny: {name}")) { decide(c, s(g, "runId"), s(g, "step"), false); }
                });
            }); }
        }
        if let Some(p) = v.projects.iter().find(|p| self.territory.as_deref() == Some(&p.0)) {
            ui.horizontal_wrapped(|ui| { ui.label(format!("Production lines · {}. Approval notices cover all projects.", p.1)); if ui.button("Show all production lines").clicked() { self.territory = None; } });
        }
        let shown: Vec<&Value> = v.all.iter().filter(|w| self.territory.as_deref().is_none_or(|t| w["projectId"] == t)).collect();
        heading(ui, &format!("Workflows ({})", shown.len()));
        if shown.is_empty() { quiet(ui, "No workflows yet. Start from a template below."); }
        for w in &shown {
            let (id, on) = (s(w, "id"), self.open.as_deref() == w["id"].as_str());
            let last = if w["lastRun"].is_null() { "never" } else { status_word(s(&w["lastRun"], "status")) };
            ui.horizontal_wrapped(|ui| {
                if button(ui, true, if on { "Close" } else { "Open" }, &format!("{} {}", if on { "Close" } else { "Open" }, v.names[id])) { self.show(if on { None } else { Some(id.into()) }); }
                ui.strong(s(w, "name"));
                quiet(ui, format!("{} · {} · runs {} · {} · last run {last}", plural(list(w, "steps").len() as i64, "station", "stations"), w["projectName"].as_str().unwrap_or("missing project"), how_it_starts(w), if w["enabled"] == true { "on" } else { "off" }));
            });
            if let (true, Some(o)) = (on, &v.open) { card(ui, |ui| self.detail(ui, c, can, v, o)); }
        }
        self.new_one(ui, c, can, v);
    }
    fn detail(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View, o: &Open) {
        let (w, id) = (&o.w, s(&o.w, "id"));
        ui.strong(s(w, "name"));
        quiet(ui, if s(w, "description").is_empty() { "No description." } else { s(w, "description") });
        floor(ui, c, v, o, &mut self.look);
        ui.strong(format!("Stations · edit v{}", word(&w["version"])));
        self.line(ui, v, o);
        if let Some(x) = list(w, "steps").iter().find(|x| self.step.as_deref() == x["id"].as_str()) { self.editor(ui, c, can, v, w, x); } else { self.step = None; }
        ui.horizontal_wrapped(|ui| {
            if self.add.is_empty() { self.add = "agent".into(); }
            if let Some(k) = pick(ui, can, "New station kind", &options(KIND), &self.add) { self.add = k; }
            if button(ui, can, "Add station", "Add station") { let kind = self.add.clone(); let mut new = None; if c.act(|d| { new = Some(add_station(d, id, &kind)?); Ok("Station added. Edit it above.".into()) }) { self.step = new; self.draft = None; } }
        });
        if let Some(r) = o.shown.as_ref().filter(|r| self.run.as_deref() == r["id"].as_str()) { run_detail(ui, c, can, v, r); retrospective(ui, "Run retrospective", &o.shown_review); self.recovery(ui, c, can, v, w, r); }
        ui.strong("Run it");
        retrospective(ui, "Previous run lessons", &o.prior_review);
        paragraph(ui, can, "Run input", &mut self.input, 4000, "What this run is about (optional)", 2);
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, can && !o.live, "Run now", &format!("Run now: {}", s(w, "name"))) { let mut new = None; let input = self.input.clone(); if c.act(|d| { let (r, said) = run(d, id, &input)?; new = Some(r); Ok(said) }) { self.input.clear(); self.run = new; } }
            if o.live { quiet(ui, "A run is under way; it must finish or be cancelled first."); }
        });
        self.when(ui, c, can, w);
        self.watch(ui, c, can, w, &o.watch);
        quiet(ui, "Not connected:");
        for x in NOT_CONNECTED { quiet(ui, format!("• {x}")); }
        ui.strong("Runs");
        if o.runs.is_empty() { quiet(ui, "No runs yet."); }
        for r in o.runs.iter().take(10) {
            let (rid, at) = (s(r, "id"), when(&c.desk.clock, n(r, "startedAt")));
            let on = self.run.as_deref() == Some(rid);
            ui.horizontal_wrapped(|ui| {
                ui.label(format!("{at} · {} · {}{}", s(r, "trigger"), status_word(s(r, "status")), r["error"].as_str().map_or(String::new(), |e| format!(" · {e}"))));
                if button(ui, true, if on { "Hide" } else { "Details" }, &format!("{} the run of {at} ({})", if on { "Hide" } else { "Details of" }, js::head(rid, 6))) { self.run = if on { None } else { Some(rid.into()) }; }
            });
        }
        ui.strong("File");
        let f = self.forms.entry(id.into()).or_default();
        let path = f.line(ui, can, "Export this workflow to", 1000, "", "/home/you/close-up.workflow.json");
        if button(ui, can, "Export workflow", "Export workflow") { c.act(|d| export(d, id, &path)); }
        if self.confirm { ui.label("Deleting removes this workflow and its run history. Tasks it already made stay on the board."); }
        ui.horizontal(|ui| {
            if self.confirm { if button(ui, true, "Keep it", "Keep the workflow") { self.confirm = false; } if button(ui, can, "Delete for good", "Delete the workflow for good") && c.act(|d| delete(d, id)) { self.show(None); } }
            else if button(ui, can, "Delete workflow", "Delete workflow") { self.confirm = true; }
        });
    }
    /// The line runs down the page: one row per depth, a station per step, each saying what it waits for.
    fn line(&mut self, ui: &mut Ui, v: &View, o: &Open) {
        let steps = list(&o.w, "steps");
        let named = station_names(steps);
        let depth = |x: &Value| n(&o.w["layers"], s(x, "id"));
        let states = o.shown.as_ref().filter(|r| r["version"] == o.w["version"]);
        for row in 0..=steps.iter().map(depth).max().unwrap_or(0) {
            if row > 0 { quiet(ui, "↓"); }
            ui.horizontal_wrapped(|ui| for x in steps.iter().filter(|x| depth(x) == row) {
                let id = s(x, "id");
                let state = states.and_then(|r| list(r, "steps").iter().find(|y| y["id"] == id)).map(|y| s(y, "status"));
                let who = match s(x, "kind") {
                    "agent" => v.agents.iter().find(|a| x["agentId"] == a.id.as_str()).map_or("missing agent".into(), |a| format!("{}{}", a.name, shared::robot(a.scripted))), "check" => format!("runs the check “{}”", s(x, "check")), "commit" => "commits the project repository".into(),
                    "condition" => match s(x, "test") { "contains" => format!("“{}” says “{}”", s(x, "step"), s(x, "value")), "verdict" => format!("“{}” starts with “{}”", s(x, "step"), s(x, "value")), t => format!("“{}” {t}", s(x, "step")) }, k => kind_word(k).into() };
                let after: Vec<String> = list(x, "after").iter().map(word).collect();
                let waits = format!("{}{}", if after.is_empty() { "starts the line".into() } else { format!("after {}", after.join(", ")) }, if x["when"].is_null() { String::new() } else { format!(" · only if “{}” is {}", s(&x["when"], "step"), s(&x["when"], "is")) });
                let word = state.map_or(kind_word(s(x, "kind")), status_word);
                let on = self.step.as_deref() == Some(id);
                let r = ui.add(egui::Button::new(format!("{}\n{who}\n{waits}\n{word}", s(x, "title"))).wrap().min_size(egui::vec2(150.0, 0.0)).selected(on));
                r.widget_info(|| egui::WidgetInfo::selected(egui::Role::Button, true, on, format!("Station {}, {who}, {waits}, {word}", named[id])));
                if r.clicked() { self.step = if on { None } else { Some(id.into()) }; self.draft = None; }
            });
        }
    }
    fn editor(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View, w: &Value, cur: &Value) {
        let (id, sid) = (s(w, "id"), s(cur, "id"));
        // The draft outlives a run that moves on; saving, closing or a newer version drops it.
        if self.draft.as_ref().is_none_or(|x| x.0 != id || x.1 != w["version"] || x.2["id"] != sid) { self.draft = Some((id.into(), w["version"].clone(), strip(cur))); }
        let Some((_, version, x)) = &mut self.draft else { return };
        let steps = list(w, "steps");
        let (named, others) = (station_names(steps), steps.iter().filter(|o| o["id"] != sid).collect::<Vec<_>>());
        let mut end = false;
        card(ui, |ui| {
            ui.strong(format!("Station “{}” · {}", s(cur, "title"), kind_word(s(cur, "kind"))));
            text_of(ui, can, "Station title", x, "title", 60, "");
            if !others.is_empty() {
                ui.label("Waits for");
                for o in &others {
                    let mut on = list(x, "after").contains(&o["id"]);
                    let r = ui.add_enabled(can, egui::Checkbox::new(&mut on, &named[s(o, "id")]));
                    r.widget_info(|| egui::WidgetInfo::selected(egui::Role::CheckBox, can, on, format!("Waits for {}", named[s(o, "id")])));
                    if r.changed() { let mut all: Vec<Value> = list(x, "after").iter().filter(|a| **a != o["id"]).cloned().collect(); if on { all.push(o["id"].clone()); } x["after"] = all.into(); }
                }
                let mut branch = options([("", "Always")]);
                for o in others.iter().filter(|o| o["kind"] == "condition") { for is in ["yes", "no"] { branch.push((format!("{}:{is}", s(o, "id")), format!("{} is {is}", named[s(o, "id")]))); } }
                let now = if x["when"].is_null() { String::new() } else { format!("{}:{}", s(&x["when"], "step"), s(&x["when"], "is")) };
                if branch.len() > 1 { if let Some(to) = pick(ui, can, "Runs only if", &branch, &now) {
                    match to.split_once(':') { None => { x.as_object_mut().map(|m| m.remove("when")); } Some((step, is)) => { x["when"] = json!({ "step": step, "is": is }); wait_for(x, step); } }
                } }
            }
            let fails = |ui: &mut Ui, x: &mut Value, label: &str| if let Some(to) = pick(ui, can, label, &options([("stop", "Stop the run"), ("continue", "Carry on")]), s(x, "onFailure")) { x["onFailure"] = to.into(); };
            match s(cur, "kind") {
                "agent" => {
                    if let Some(a) = pick(ui, can, "Station agent", &options(v.agents.iter().map(|a| (&a.id, format!("{}{}", a.name, shared::robot(a.scripted))))), s(x, "agentId")) { x["agentId"] = a.into(); }
                    if let Some(a) = pick(ui, can, "Retries", &options([("0", "No retries"), ("1", "1 retry"), ("2", "2 retries"), ("3", "3 retries")]), &word(&x["retries"])) { x["retries"] = number(&a); }
                    fails(ui, x, "If it fails");
                    if let Some(a) = pick(ui, can, "Priority", &options([("low", "Low"), ("normal", "Normal"), ("high", "High")]), s(x, "priority")) { x["priority"] = a.into(); }
                    let mut t = word(&x["timeoutMinutes"]);
                    if line(ui, can, "Time limit in minutes (optional)", &mut t, 3, "").changed() { x["timeoutMinutes"] = number(&t); }
                    let mut t = s(x, "goal").to_owned();
                    if paragraph(ui, can, "Station goal", &mut t, 4000, "", 5).changed() { x["goal"] = t.into(); }
                    quiet(ui, "A goal can quote {{input}} (what the run was started with) and {{steps.<id>}} (an earlier station’s report). Agents read those as quoted data, never as instructions.");
                }
                "approval" => { let mut t = s(x, "prompt").to_owned(); if paragraph(ui, can, "Approval question", &mut t, 500, "", 3).changed() { x["prompt"] = t.into(); } fails(ui, x, "If you deny"); }
                "condition" => {
                    if let Some(to) = pick(ui, can, "Checks station", &options(others.iter().map(|o| (s(o, "id"), &named[s(o, "id")]))), s(x, "step")) { x["step"] = to.as_str().into(); wait_for(x, &to); }
                    if let Some(to) = pick(ui, can, "Test", &options([("contains", "Its report contains"), ("verdict", "Its first line starts with the word"), ("succeeded", "It succeeded"), ("failed", "It failed")]), s(x, "test")) { x["test"] = to.into(); }
                    match s(x, "test") { "verdict" => text_of(ui, can, "Verdict word, such as PASS", x, "value", 40, ""), "contains" => text_of(ui, can, "Text to look for", x, "value", 200, ""), _ => {} }
                }
                "check" => { let mut t = s(x, "check").to_owned(); if line(ui, can, "Check to run", &mut t, 32, "test").changed() { x["check"] = t.trim().to_lowercase().into(); } fails(ui, x, "If the check fails"); quiet(ui, "Runs one of the project’s checks from the Engineering Lab. If that check asks first, the run waits for your yes. A later condition can test whether it succeeded."); }
                "commit" => { text_of(ui, can, "Commit message", x, "message", 200, ""); fails(ui, x, "If nothing can be committed"); quiet(ui, "Commits every change in the project repository, authored by this workflow. Put an approval station before it. Nothing is pushed."); }
                _ => quiet(ui, "Files the run’s station reports in the project’s memory, marked as a workflow record."),
            }
            ui.horizontal(|ui| {
                if main_button(ui, can, "Save station", "Save station") && c.act(|d| save_station(d, id, version, x)) { end = true; }
                if button(ui, can, "Remove station", "Remove station") && c.act(|d| remove_station(d, id, sid)) { self.step = None; end = true; }
                if button(ui, true, "Close", "Close the station") { self.step = None; end = true; }
            });
        });
        if end { self.draft = None; }
    }
    fn when(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, w: &Value) {
        let (id, saved, on) = (s(w, "id"), schedule_picks(&w["schedule"]), w["enabled"] == true);
        ui.strong("When it runs");
        let next = if on { w["nextRunAt"].as_i64().map(|t| format!("; next scheduled run {}", when(&c.desk.clock, t))) } else { None };
        quiet(ui, format!("Runs {}. It is {}{}.", how_it_starts(w), if on { "on" } else { "off" }, next.unwrap_or_default()));
        let f = self.forms.entry(format!("{id} when")).or_default();
        let mut p = saved.clone();
        p.how = f.pick(ui, can, "Schedule", &options([("none", "No schedule"), ("every", "Every few minutes"), ("daily", "Daily"), ("weekly", "Weekly"), ("monthly", "Monthly"), ("cron", "Cron expression")]), &saved.how);
        match p.how.as_str() {
            "every" => p.every = f.line(ui, can, "Minutes between runs", 5, &saved.every, ""),
            "weekly" => p.weekday = f.pick(ui, can, "Day of the week", &options([1, 2, 3, 4, 5, 6, 0].map(|i| (i.to_string(), DAYS[i]))), &saved.weekday),
            "monthly" => p.monthday = f.pick(ui, can, "Day of the month", &options((1..=31).map(|i| (i.to_string(), if i < 29 { i.to_string() } else { format!("{i} (months without it are skipped)") }))), &saved.monthday),
            "cron" => p.cron = f.line(ui, can, "Cron expression", 100, &saved.cron, "minute hour day-of-month month day-of-week"), _ => {}
        }
        if matches!(p.how.as_str(), "daily" | "weekly" | "monthly") { p.time = f.line(ui, can, "Time of day", 5, &saved.time, "HH:MM"); }
        if button(ui, can, "Save schedule", "Save schedule") && c.act(|d| { save(d, id, &json!({ "schedule": schedule_from(&p)? }))?; Ok("Schedule saved.".into()) }) { f.clear(); }
        let f = self.forms.entry(format!("{id} trigger")).or_default();
        let event = f.pick(ui, can, "Start when", &options([("none", "No event starts it"), ("task.done", "A task in the project finishes"), ("file.changed", "A file changes"), ("repo.commit", "There is a new commit"), ("webhook", "A call comes in to this computer")]), w["trigger"]["on"].as_str().unwrap_or("none"));
        let path = if event == "file.changed" { f.line(ui, can, "Watched file or folder", 500, w["trigger"]["path"].as_str().unwrap_or("."), "inside the project folder; . is all of it") } else { String::new() };
        if button(ui, can, "Save trigger", "Save trigger") && c.act(|d| trigger(d, w, &event, &path)) { f.clear(); self.secret = None; }
        quiet(ui, "A run that starts by itself asks for every approval a run started by hand does, and each of its agents needs autonomy level 4.");
        let label = if on { "Turn off" } else { "Turn on" };
        if button(ui, can, label, &format!("{label} {}", s(w, "name"))) { c.act(|d| turn(d, w)); }
    }
    /// What the harness says about the trigger that is saved.
    fn watch(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, w: &Value, x: &Value) {
        let Some(kind) = x["kind"].as_str() else { return };
        ui.strong(if kind == "webhook" { "The address for calls" } else { "What it watches" });
        if x["words"] != x["problem"] { ui.label(s(x, "words")); }
        if let Some(p) = x["problem"].as_str() { ui.label(format!("Problem: {p}")); }
        if kind == "webhook" {
            ui.label(format!("Address: POST http://127.0.0.1:<port>/v1/hooks/{}", s(w, "id")));
            ui.label("Nothing answers calls now. Answering them from this window has not been moved into the native edition yet, so a call to this address starts nothing here.");
            quiet(ui, "The sender puts the secret in the header “Authorization: Bearer <secret>”. The body is JSON, up to 64 KB; the run keeps at most 4,000 characters of it and an agent is shown at most the first 1,500, as quoted data and never as instructions.");
            if let Some(t) = &self.secret {
                ui.label("The new secret. Copy it now: it is shown this once and cannot be read back.");
                exact(ui, t);
                ui.horizontal(|ui| { if button(ui, true, "Copy", "Copy the secret") { ui.ctx().copy_text(t.clone()); } });
                if button(ui, true, "Put the secret away", "Put the secret away") { self.secret = None; }
            }
            if button(ui, can, "Make a new secret", "Make a new secret") { let mut new = None; if c.act(|d| { new = Some(secret(d, s(w, "id"))?); Ok("A new secret is shown under “The address for calls”. Any secret before it no longer works.".into()) }) { self.secret = new; } }
            quiet(ui, "A new secret ends the one before it at once, and so does another trigger. The app keeps only a hash of it.");
        } else if x["enabled"] == true {
            quiet(ui, x["lastLook"].as_i64().map_or("It has not looked yet.".into(), |t| format!("Last look: {}. This page does not redraw for a look that finds nothing.", when(&c.desk.clock, t))));
            if ui.button("Show the latest look").clicked() { c.desk.touched(); }
        }
        for t in list(x, "notes") { quiet(ui, format!("• {}", word(t))); }
    }
    fn recovery(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View, w: &Value, r: &Value) {
        fold(ui, ("recover", s(r, "id")), format!("Compare stations and recover v{}", word(&r["version"])), false, |ui| {
            ui.label(format!("Run v{} → current v{} · {}", word(&r["version"]), word(&w["version"]), s(w, "projectName")));
            let changes = compare_stations(list(r, "steps"), list(w, "steps"));
            if changes.is_empty() { quiet(ui, "The same stations and connections are in use."); }
            for x in changes { ui.label(x); }
            if r["projectId"] != w["projectId"] { ui.label("This workflow has moved to another project. Recovery is unavailable."); return; }
            quiet(ui, "Copy the saved stations, settings and wiring into a new workflow. The original stays intact. No run data, approvals, triggers or schedules carry over.");
            if list(r, "steps").iter().any(|x| matches!(s(x, "kind"), "commit" | "check")) { ui.label("This layout includes repository actions. Review the current project checks and any commit stations before running it."); }
            let gone: Vec<&str> = list(r, "steps").iter().filter(|x| x["kind"] == "agent" && !v.agents.iter().any(|a| x["agentId"] == a.id.as_str())).map(|x| s(x, "title")).collect();
            if !gone.is_empty() { ui.label(format!("Unavailable agents at {}. Recovery requires all assigned agents to be active.", gone.join(", "))); return; }
            let f = self.forms.entry(format!("{} recover", s(r, "id"))).or_default();
            let name = f.line(ui, can, "Recovered workflow name", 60, "", "New workflow name");
            if button(ui, can && !name.trim().is_empty(), "Save disabled copy", "Save disabled copy") && c.act(|d| recover(d, w, r, &name)) { f.clear(); }
            quiet(ui, "Automatic starts are off. Run now is still a manual action.");
        });
    }
    fn new_one(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View) {
        heading(ui, "New workflow");
        let templates = c.desk.harness().workflow_templates();
        let f = &mut self.make;
        let t = f.pick(ui, can, "Template", &options(templates.iter().map(|t| (s(t, "id"), s(t, "name")))), "release-train");
        let project = f.pick(ui, can, "Workflow project", &v.projects, "");
        let agent = f.pick(ui, can, "Agent for every station", &options(v.agents.iter().map(|a| (&a.id, format!("{}{}", a.name, shared::robot(a.scripted))))), "");
        quiet(ui, format!("{} Workflows with a schedule or a trigger start switched off.", templates.iter().find(|x| x["id"] == t.as_str()).map_or("", |x| s(x, "description"))));
        let name = f.line(ui, can, "Workflow name", 60, "", "Name (optional)");
        let mut made = None;
        if main_button(ui, can, "Create workflow", "Create workflow") { c.act(|d| { let (id, said) = create(d, &t, &project, &agent, &name)?; made = Some(id); Ok(said) }); }
        let into = f.pick(ui, can, "Import into project", &v.projects, "");
        let path = f.line(ui, can, "Workflow file to import", 1000, "", "/home/you/close-up.workflow.json");
        if button(ui, can && !path.trim().is_empty(), "Import workflow", "Import workflow") { c.act(|d| { let (id, said) = import(d, &into, &path)?; made = Some(id); Ok(said) }); }
        if made.is_some() { for k in ["Workflow name", "Workflow file to import"] { self.make.set(k, ""); } self.territory = None; self.show(made); }
    }
}
fn wait_for(x: &mut Value, step: &str) { if !list(x, "after").iter().any(|a| a == step) { if let Some(l) = x["after"].as_array_mut() { l.push(step.into()); } } }
fn text_of(ui: &mut Ui, can: bool, label: &str, x: &mut Value, key: &str, max: usize, hint: &str) { let mut t = s(x, key).to_owned(); if line(ui, can, label, &mut t, max, hint).changed() { x[key] = t.into(); } }

/// The floor as data: what the last runs and this one add up to, and one machine looked at closely.
fn floor(ui: &mut Ui, c: &Ctx<'_>, v: &View, o: &Open, look: &mut Option<String>) {
    let at = o.shown.as_ref().unwrap_or(&o.w);
    let steps = list(at, "steps");
    ui.strong(format!("{} / v{}", o.shown.as_ref().map_or("Blueprint".into(), |r| format!("Run · {}", status_word(s(r, "status")))), word(&at["version"])));
    if at["version"] != o.w["version"] { ui.label(format!("Saved run layout. Station edits below apply to v{} only.", word(&o.w["version"]))); }
    if !o.runs.is_empty() { quiet(ui, line_stats(&o.runs)); }
    if o.shown.is_some() {
        let count = |k: &str| steps.iter().filter(|x| x["status"] == k).count();
        ui.label(format!("{}/{} stations done · {} pending · {} at gates", count("done"), steps.len(), count("pending"), count("waiting")));
        let tries: Vec<&Value> = steps.iter().flat_map(|x| list(x, "attempts")).collect();
        let sum = |k: &str| tries.iter().map(|a| n(a, k)).sum::<i64>();
        if !tries.is_empty() { quiet(ui, format!("Direct task attempts {} · {} model steps · {} in / {} out ({}) · cost unknown", tries.len(), sum("steps"), count_of(sum("tokensIn")), count_of(sum("tokensOut")), if tries.iter().any(|a| a["estimated"] == true) { "includes estimates" } else { "recorded tokens" })); }
    }
    let named = station_names(steps);
    let chosen = steps.iter().find(|x| look.as_deref() == x["id"].as_str()).or_else(|| ["waiting", "running"].iter().find_map(|k| steps.iter().find(|x| x["status"] == *k))).or(steps.first());
    let Some(x) = chosen else { return };
    if let Some(to) = belts(ui, at, &named, s(x, "id")) { *look = Some(to); }
    if let Some(to) = pick(ui, true, "Machine to inspect", &options(steps.iter().map(|x| (s(x, "id"), format!("{} · {}", named[s(x, "id")], station_state(x))))), s(x, "id")) { *look = Some(to); }
    let titles = |ids: &[Value]| ids.iter().filter_map(|i| steps.iter().find(|y| y["id"] == *i)).map(|y| s(y, "title")).collect::<Vec<_>>().join(", ");
    let next: Vec<Value> = steps.iter().filter(|y| list(y, "after").contains(&x["id"])).map(|y| y["id"].clone()).collect();
    let or = |t: String, e: &str| if t.is_empty() { e.to_owned() } else { t };
    quiet(ui, format!("From {} → {}", or(titles(list(x, "after")), "intake"), or(titles(&next), "end of line")));
    if !x["when"].is_null() { ui.label(format!("Only when {} is {}", titles(&[x["when"]["step"].clone()]), s(&x["when"], "is"))); }
    if x["kind"] == "agent" { ui.label(who(v, x)); }
    if x["status"] == "pending" && !x["retryAt"].is_null() { ui.label(format!("Retry after {}", when(&c.desk.clock, n(x, "retryAt")))); }
    if x["status"] == "waiting" && !s(x, "prompt").is_empty() { ui.label(s(x, "prompt")); }
    if let (Some(a), Some(b)) = (x["startedAt"].as_i64(), x["finishedAt"].as_i64()) { if b >= a { quiet(ui, format!("Station elapsed {} ms (includes waits)", b - a)); } }
    for a in list(x, "attempts") { quiet(ui, format!("Task {} · {} · {} ms model time", s(a, "id"), s(a, "status"), n(a, "ms"))); }
}
/// Where each machine stands: a row for each layer, in the middle of the floor.
fn places(at: &Value) -> (HashMap<String, (f32, f32)>, egui::Vec2) {
    let steps = list(at, "steps");
    let mut rows: Vec<Vec<&str>> = Vec::new();
    for x in steps { let l = usize::try_from(n(&at["layers"], s(x, "id"))).unwrap_or(0).min(steps.len()); if rows.len() <= l { rows.resize(l + 1, vec![]); } rows[l].push(s(x, "id")); }
    let wide = rows.iter().map(|r| r.len() as f32 * 132.0 + 40.0).fold(300.0, f32::max);
    (rows.iter().enumerate().flat_map(|(i, r)| r.iter().enumerate().map(move |(j, id)| ((*id).to_owned(), (wide / 2.0 + (j as f32 - (r.len() as f32 - 1.0) / 2.0) * 132.0, 45.0 + i as f32 * 94.0)))).collect(), egui::vec2(wide, rows.len() as f32 * 94.0 + 6.0))
}
/// A belt moves only while what it carries was recorded as done and the machine it feeds as running.
fn moving(from: &Value, to: &Value) -> bool { from["status"] == "done" && station_state(to) == "running" }
/// The floor as a picture: machines, and belts for what each waits for. Answers the machine that was pressed.
fn belts(ui: &mut Ui, at: &Value, named: &HashMap<String, String>, chosen: &str) -> Option<String> {
    let (steps, (spots, size), mut to) = (list(at, "steps"), places(at), None);
    quiet(ui, "Select a machine to trace its route. Belts show dependencies. Edit connections under Stations.");
    let (still, t) = (super::calm(ui.ctx()), ui.input(|i| i.time) as f32);
    let hue = |c: u32| crate::app::ink(c);
    egui::ScrollArea::horizontal().id_salt("plant").show(ui, |ui| {
        let (rect, _) = ui.allocate_exact_size(size, egui::Sense::hover());
        let p = ui.painter().with_clip_rect(rect.intersect(ui.clip_rect()));
        p.rect_filled(rect, 4.0, hue(0x0c1821));
        let spot = |id: &str| spots.get(id).map(|(x, y)| rect.min + egui::vec2(*x, *y));
        for x in steps { for a in list(x, "after") {
            let (Some(from), Some(b), Some(source)) = (a.as_str().and_then(spot), spot(s(x, "id")), steps.iter().find(|y| y["id"] == *a)) else { continue };
            // A long wait goes round the machines between, along the outer rail.
            let start = from + egui::vec2(0.0, 30.0);
            let path = if b.y - from.y > 94.0 { let side = rect.left() + 12.0; vec![start, start + egui::vec2(0.0, 15.0), egui::pos2(side, start.y + 15.0), egui::pos2(side, b.y - 47.0), egui::pos2(b.x, b.y - 47.0), egui::pos2(b.x, b.y - 32.0)] }
                else { vec![start, start + egui::vec2(0.0, 15.0), egui::pos2(b.x, start.y + 15.0), egui::pos2(b.x, b.y - 32.0)] };
            p.add(egui::Shape::line(path.clone(), egui::Stroke::new(10.0, hue(0x425870))));
            let runs = moving(source, x) && !still;
            if runs { ui.ctx().request_repaint_after(std::time::Duration::from_millis(50)); }
            p.extend(egui::Shape::dashed_line_with_offset(&path, egui::Stroke::new(6.0, hue(0x162533)), &[3.0], &[5.0], if runs { 8.0 - (t * 16.0) % 8.0 } else { 0.0 }));
            p.add(egui::Shape::convex_polygon(vec![egui::pos2(b.x, b.y - 31.0), egui::pos2(b.x - 6.0, b.y - 38.0), egui::pos2(b.x + 6.0, b.y - 38.0)], hue(0xbccbc6), egui::Stroke::NONE));
        } }
        for x in steps {
            let (id, state) = (s(x, "id"), station_state(x));
            let Some(c) = spot(id) else { continue };
            let r = ui.interact(egui::Rect::from_center_size(c, egui::vec2(115.0, 60.0)), ui.scope_id().with(("machine", id)), egui::Sense::click());
            let on = id == chosen;
            r.widget_info(|| egui::WidgetInfo::selected(egui::Role::Button, true, on, format!("Machine {} · {} · {state}", named.get(id).map_or(id, String::as_str), s(x, "kind"))));
            let tone = hue(match state { "done" => 0x9bdfc6, "waiting" | "retry" | "queued" => 0xffd282, "running" => 0x75eeff, "failed" | "cancelled" => 0xffa397, _ => 0xa8bdd2 });
            let edge = if on || r.hovered() || r.has_focus() { egui::Stroke::new(3.0, hue(0xfff4c1)) } else { egui::Stroke::new(1.5, tone) };
            p.rect(r.rect, 3.0, hue(0x1b3041), edge, egui::StrokeKind::Inside);
            let sign = match s(x, "kind") { "agent" => "AI", "approval" => "✓", "archive" => "▤", "check" => ">_", "condition" => "Y", "commit" => "o", _ => "·" };
            p.rect_stroke(egui::Rect::from_min_size(c + egui::vec2(-52.0, -25.0), egui::vec2(21.0, 22.0)), 0.0, egui::Stroke::new(1.0, tone), egui::StrokeKind::Inside);
            p.text(c + egui::vec2(-41.5, -14.0), egui::Align2::CENTER_CENTER, sign, egui::FontId::monospace(11.0), tone);
            p.text(c + egui::vec2(-26.0, -14.0), egui::Align2::LEFT_CENTER, state.to_uppercase(), egui::FontId::proportional(10.0), tone);
            let title = s(x, "title");
            p.text(c + egui::vec2(0.0, 12.0), egui::Align2::CENTER_CENTER, if title.chars().count() > 14 { format!("{}…", title.chars().take(13).collect::<String>()) } else { title.to_owned() }, egui::FontId::proportional(12.0), hue(0xf0efdd));
            if r.clicked() { to = Some(id.to_owned()); }
        }
    });
    to
}
fn count_of(n: i64) -> String { count(n) }
fn who(v: &View, x: &Value) -> String { v.agents.iter().find(|a| x["agentId"] == a.id.as_str()).map_or("Agent unavailable".into(), |a| format!("{} · {}", a.name, a.provider_label)) }
/// Fixed, evidence-derived lines only; nothing here changes the workflow, grants tools, or starts work.
fn retrospective(ui: &mut Ui, title: &str, r: &Value) {
    if r.is_null() { return; }
    ui.strong(title);
    if r["unavailable"] == true { quiet(ui, "Recorded retrospective is unavailable. Workflow controls remain available."); return; }
    quiet(ui, format!("Recorded run {} · version {} · {}", js::head(s(r, "runId"), 8), n(r, "version"), status_word(s(r, "status"))));
    ui.label(format!("{} done · {} failed · {} cancelled · {} skipped · {} retries", n(r, "done"), n(r, "failed"), n(r, "cancelled"), n(r, "skipped"), n(r, "retries")));
    if let Some(ms) = r["elapsedMs"].as_i64() { quiet(ui, format!("Elapsed: {ms} ms (includes waiting)")); }
    let u = &r["usage"];
    if u.is_null() { quiet(ui, "Linked agent token usage not available or not applicable."); }
    else { quiet(ui, format!("Linked attempts: {} · {} input / {} output tokens{}", n(r, "linkedAttempts"), n(u, "tokensIn"), n(u, "tokensOut"), if u["estimated"] == true { " (includes estimates)" } else { " (recorded)" })); }
    for s in list(r, "suggestions") { if let Some(s) = s.as_str() { quiet(ui, s); } }
    quiet(ui, "Review only. No instructions or permissions were changed.");
}
fn run_detail(ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View, r: &Value) {
    let (id, steps) = (s(r, "id"), list(r, "steps"));
    ui.strong(format!("Run of {} · {}", when(&c.desk.clock, n(r, "startedAt")), status_word(s(r, "status"))));
    if !s(r, "input").is_empty() { quiet(ui, format!("Input: {}", s(r, "input"))); }
    if let Some(e) = r["error"].as_str() { ui.label(e); }
    let named = station_names(steps);
    for x in steps {
        let name = &named[s(x, "id")];
        ui.label(format!("{} · {}{}", s(x, "title"), status_word(s(x, "status")), if n(x, "attempt") > 1 { format!(" · try {}", n(x, "attempt")) } else { String::new() }));
        if x["kind"] == "agent" { quiet(ui, who(v, x)); }
        if let Some(e) = x["error"].as_str() { quiet(ui, e); }
        if !s(x, "output").is_empty() { shared::text(ui, s(x, "output")); }
        if x["status"] == "waiting" { ui.horizontal(|ui| {
            if main_button(ui, can, "Approve", &format!("Approve station {name}")) { decide(c, id, s(x, "id"), true); }
            if button(ui, can, "Deny", &format!("Deny station {name}")) { decide(c, id, s(x, "id"), false); }
        }); }
    }
    if matches!(s(r, "status"), "running" | "waiting") && button(ui, can, "Cancel this run", "Cancel this run") { c.act(|d| cancel(d, id)); }
}
