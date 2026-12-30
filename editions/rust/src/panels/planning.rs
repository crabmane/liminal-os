//! Planning Room: the owner's objectives, each broken into steps for agents. A started plan makes real
//! tasks, one step at a time as the steps before it finish. A plan grants nothing. Counterpart of
//! `src/ui/planning-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use std::collections::HashMap;

const SCRIPTED: &str = " (scripted, not AI)";
fn status(x: &str) -> &str { match x { "draft" => "Draft", "active" => "Running", "done" => "Done", "stopped" => "Stopped", x => x } }
fn state(x: &str) -> &str { match x { "pending" => "waits for earlier steps", "ready" => "ready, no task yet", "approval" => "waiting for your approval", "waiting" => "waiting for a sub-task", x => x } }
fn figure(v: &Value) -> String { v.as_i64().map_or("not given".into(), count) }
fn robot(v: &Value) -> &'static str { if v["scripted"] == true { SCRIPTED } else { "" } }
fn steps(n: i64) -> String { plural(n, "step", "steps") }
fn follows(v: &Value) -> String { let a: Vec<String> = list(v, "after").iter().map(word).collect(); if a.is_empty() { String::new() } else { format!(" · after step {}", a.join(", ")) } }
/// The numbers of earlier steps as they are typed. What is no number is passed on, and refused.
pub fn after(t: &str) -> Value { if t.trim().is_empty() { json!([]) } else { t.split(',').map(number).collect() } }

pub fn create(d: &mut Desk, input: &Value) -> Res<(String, String)> { d.may()?; let p = d.harness().create_plan(input)?; Ok((s(&p, "id").into(), format!("Saved “{}” as a draft. Nothing starts until you start it.", s(&p, "title")))) }
pub fn add_step(d: &mut Desk, plan: &str, input: &Value, rev: &Value) -> Res<String> { d.may()?; Ok(format!("Step {} added.", list(&d.harness().add_plan_step(plan, input, rev)?, "steps").len())) }
pub fn remove_step(d: &mut Desk, plan: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().remove_last_plan_step(plan, rev)?; Ok("Step removed.".into()) }
pub fn propose(d: &mut Desk, plan: &str, agent: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let p = &d.harness().propose_plan(plan, agent, rev)?["proposal"];
    Ok(format!("Asked {}{} for a breakdown. It is a real task; its report is shown here when it is done.", s(p, "agentName"), robot(p)))
}
pub fn accept(d: &mut Desk, plan: &str, rev: &Value) -> Res<String> { d.may()?; Ok(format!("The plan now has {}. Nothing has started.", steps(list(&d.harness().accept_plan_proposal(plan, rev)?, "steps").len() as i64))) }
pub fn start(d: &mut Desk, plan: &str, rev: &Value) -> Res<String> { d.may()?; let v = d.harness().start_plan(plan, rev)?; let all = list(&v, "steps"); Ok(format!("{} of {} steps have a task now.", all.iter().filter(|x| !x["taskId"].is_null()).count(), all.len())) }
pub fn stop(d: &mut Desk, plan: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().stop_plan(plan, rev)?; Ok("Stopped. No further step will be dispatched; tasks already made go on.".into()) }
pub fn go(d: &mut Desk, plan: &str, rev: &Value) -> Res<String> { d.may()?; Ok(format!("{} dispatched.", steps(n(&d.harness().go_plan(plan, rev)?, "dispatched")))) }
pub fn again(d: &mut Desk, plan: &str, seq: i64, rev: &Value) -> Res<String> { d.may()?; d.harness().retry_plan_step(plan, &seq.into(), rev)?; Ok(format!("Step {seq} has a new task.")) }

struct View { plans: Vec<Value>, names: HashMap<String, String>, open: Value, agents: Vec<(String, String)>, projects: Vec<(String, String)> }
fn view(d: &Desk, open: Option<&str>) -> Res<View> {
    let h = d.harness();
    let plans = h.plans()?;
    let names = name_all(plans.iter().map(|p| (s(p, "id"), s(p, "title"))), &["new plan"], |_| vec![]);
    let open = open.filter(|o| plans.iter().any(|p| p["id"] == *o)).map(|o| h.plan(o)).transpose()?.unwrap_or_default();
    Ok(View { names, open, agents: h.agents()?.into_iter().map(|a| (a.id, format!("{}{}", a.name, if a.scripted { SCRIPTED } else { "" }))).collect(), projects: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect(), plans })
}
#[derive(Default)]
pub struct Planning { kept: Kept<View>, pub open: Option<String>, forms: HashMap<String, Form>, new: Form }

fn step(ui: &mut Ui, c: &mut Ctx<'_>, v: &Value, x: &Value, name: &str) {
    let seq = n(x, "seq");
    card(ui, |ui| {
        ui.strong(format!("{seq}. {}", s(x, "title")));
        let used = x["actualTokens"].as_i64().map_or("nothing yet".into(), |u| format!("{}{}{}", count(u), if x["estimated"] == true { " (estimated)" } else { "" }, if n(x, "attempts") > 1 { format!(" over {} tries", n(x, "attempts")) } else { String::new() }));
        let end = x["deadline"].as_i64().map_or(String::new(), |t| format!(" · due {}{}", day(t), if x["overdue"] == true { " (overdue)" } else { "" }));
        let asks = if n(x, "approvals") > 0 { format!(" · {} waiting for your approval", n(x, "approvals")) } else { String::new() };
        quiet(ui, format!("{}{} · {}{} · estimate {} · recorded {used}{end}{asks}", x["agentName"].as_str().unwrap_or("an agent"), robot(x), state(s(x, "state")), follows(x), figure(&x["estimateTokens"])));
        quiet(ui, s(x, "goal"));
        if let Some(w) = x["heldBy"].as_str() { ui.label(format!("Not started: {w}")); }
        if let Some(w) = x["error"].as_str() { ui.label(format!("Stopped: {w}")); }
        let label = format!("Try step {seq} of {name} again");
        if v["status"] == "active" && (x["state"] == "failed" || x["state"] == "cancelled") && button(ui, c.can(), &label, &label) { c.act(|d| again(d, s(v, "id"), seq, &v["revision"])); }
    });
}
impl Tool for Planning {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let open = self.open.clone();
        let w = match self.kept.get(c.desk.stamp, || view(c.desk, open.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("The plans could not be read. {e}")); return; } };
        ui.label("An objective is broken into steps, each for one agent. Starting a plan makes a real task for every step that waits for nothing; a later step’s task is made when the steps it follows are done, and it is handed their reports as quoted data.");
        quiet(ui, "A plan grants nothing: each task goes through the same approvals, autonomy levels and spending limits as any other. A deadline is shown and marked when it has passed; it starts and stops nothing.");
        heading(ui, &format!("Plans ({})", w.plans.len()));
        if w.plans.is_empty() { quiet(ui, "None yet. Write one below."); }
        for p in &w.plans { card(ui, |ui| {
            let (id, name) = (s(p, "id"), w.names[s(p, "id")].as_str());
            ui.strong(s(p, "title"));
            quiet(ui, format!("{} · {} · {} of {} done{}{}", status(s(p, "status")), s(p, "projectName"), n(p, "done"), steps(n(p, "steps")), if n(p, "failed") > 0 { format!(" · {} failed", n(p, "failed")) } else { String::new() },
                p["deadline"].as_i64().map_or(String::new(), |t| format!(" · due {}{}", day(t), if p["overdue"] == true { " (overdue)" } else { "" }))));
            if open.as_deref() != Some(id) { let label = format!("Open {name}"); if button(ui, true, &label, &label) { self.open = Some(id.into()); } return; }
            let (v, t, rev) = (&w.open, &w.open["totals"], &w.open["revision"]);
            ui.label(format!("Objective: {}", s(v, "objective")));
            if !s(v, "risks").is_empty() { ui.label(format!("Risks: {}", s(v, "risks"))); }
            quiet(ui, format!("Tokens: estimate {} · recorded {}{} · budget {}{}{}", figure(&t["estimateTokens"]), figure(&t["actualTokens"]), if t["estimated"] == true { " (partly estimated)" } else { "" }, figure(&v["budgetTokens"]),
                if v["budgetTokens"].as_i64().is_some_and(|b| n(t, "actualTokens") > b) { " (over the budget you wrote)" } else { "" }, if n(t, "approvals") > 0 { format!(" · {} waiting for your approval", n(t, "approvals")) } else { String::new() }));
            let all = list(v, "steps");
            ui.strong(format!("Steps ({})", all.len()));
            if all.is_empty() { quiet(ui, "No steps yet. Add them below, or ask an agent for a breakdown."); }
            for x in all { step(ui, c, v, x, name); }
            let f = self.forms.entry(id.into()).or_default();
            if v["status"] == "draft" {
                if w.agents.is_empty() { quiet(ui, "Add an agent before adding steps."); } else {
                    fold(ui, ("add", id), format!("Add a step to {name}"), false, |ui| {
                        let since = f.began(rev);
                        let title = f.line(ui, can, &format!("{name}: new step title"), 120, "", "");
                        let goal = f.area(ui, can, &format!("{name}: new step goal"), 4000, "", "");
                        let who = f.pick(ui, can, &format!("{name}: new step agent"), &w.agents, "");
                        let follow = f.line(ui, can, &format!("{name}: new step follows (numbers, or empty)"), 60, "", "1, 2");
                        let estimate = f.line(ui, can, &format!("{name}: new step estimate in tokens (or empty)"), 13, "", "");
                        let end = f.line(ui, can, &format!("{name}: new step deadline (or empty)"), 10, "", "YYYY-MM-DD");
                        f.moved(ui, rev, name);
                        let label = format!("Add step to {name}");
                        if main_button(ui, can, &label, &label) && c.act(|d| add_step(d, id, &json!({ "title": title, "goal": goal, "agentId": who, "after": after(&follow), "estimateTokens": number(&estimate), "deadline": due(&end) }), &since)) { f.clear(); }
                    });
                    let lead = self.new.pick(ui, can, &format!("{name}: breakdown by"), &w.agents, "");
                    let label = format!("Ask for a breakdown of {name}");
                    if button(ui, can, &label, &label) { c.act(|d| propose(d, id, &lead, rev)); }
                }
                let label = format!("Remove the last step of {name}");
                if !all.is_empty() && button(ui, can, &label, &label) { c.act(|d| remove_step(d, id, rev)); }
            }
            let pr = &v["proposal"];
            if !pr.is_null() { card(ui, |ui| {
                ui.strong(format!("Breakdown proposed by {}{}", s(pr, "agentName"), robot(pr)));
                if pr["steps"].is_array() {
                    quiet(ui, "A proposal is the agent’s report, read as data. Nothing of it is used until you accept it, and nothing starts until you start the plan.");
                    for (i, x) in list(pr, "steps").iter().enumerate() { ui.label(format!("{}. {} · {}{}{}{} · {}", i + 1, s(x, "title"), s(x, "agentName"), robot(x), follows(x), x["estimateTokens"].as_i64().map_or(String::new(), |e| format!(" · estimate {}", count(e))), s(x, "goal"))); }
                    let label = format!("Use this breakdown for {name}");
                    if v["status"] == "draft" && main_button(ui, can, &label, &label) { c.act(|d| accept(d, id, rev)); }
                } else if let Some(p) = pr["problem"].as_str() { quiet(ui, format!("The proposal cannot be used: {p}")); } else { quiet(ui, format!("The task is {}.", state(s(pr, "status")))); }
            }); }
            ui.horizontal_wrapped(|ui| {
                if (v["status"] == "draft" || v["status"] == "stopped") && !all.is_empty() { let label = format!("{} {name}", if v["status"] == "draft" { "Start" } else { "Go on with" }); if main_button(ui, can, &label, &label) { c.act(|d| start(d, id, rev)); } }
                if v["status"] == "active" {
                    let label = format!("Stop {name}");
                    if button(ui, can, &label, &label) { c.act(|d| stop(d, id, rev)); }
                    let label = format!("Dispatch ready steps of {name}");
                    if all.iter().any(|x| x["state"] == "ready") && button(ui, can, &label, &label) { c.act(|d| go(d, id, rev)); }
                }
                let label = format!("Close {name}");
                if button(ui, true, &label, &label) { self.open = None; }
            });
        }); }
        if w.projects.is_empty() { quiet(ui, "Create a project before writing a plan."); } else {
            fold(ui, "write", "Write a plan", false, |ui| {
                let f = &mut self.new;
                let project = f.pick(ui, can, "New plan project", &w.projects, "");
                let title = f.line(ui, can, "New plan title", 120, "", "");
                let objective = f.area(ui, can, "New plan objective", 4000, "", "");
                let risks = f.area(ui, can, "New plan risks (or empty)", 2000, "", "");
                let budget = f.line(ui, can, "New plan budget in tokens (or empty)", 13, "", "");
                let end = f.line(ui, can, "New plan deadline (or empty)", 10, "", "YYYY-MM-DD");
                if main_button(ui, can, "Save new plan", "Save new plan") {
                    let mut made = None;
                    if c.act(|d| { let (id, said) = create(d, &json!({ "projectId": project, "title": title, "objective": objective, "risks": risks, "budgetTokens": number(&budget), "deadline": due(&end) }))?; made = Some(id); Ok(said) }) { f.clear(); self.open = made; }
                }
            });
        }
        c.door(ui, "Open Command Mode", "command");
        if self.open != open { self.kept.forget(); }
    }
}
