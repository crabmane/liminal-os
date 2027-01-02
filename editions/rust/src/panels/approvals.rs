//! Approval Office: every call that waits for the owner, in one queue, and what was decided. It reads
//! the harness's own records and decides through the same function as Command Mode, bound to that one
//! exact call. Counterpart of `src/ui/approvals-panel.mjs` and `src/harness/approval-office.js`.
use super::command::{asked_for, decide};
use super::comms;
use super::parts::*;
use super::shared::robot;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{clock, Res, Value};
use std::collections::HashMap;

fn risk(r: &str) -> &str { match r { "read" => "reads", "write" => "changes a file or a record", "delegate" => "hands work to another agent", "command" => "runs a command", "plugin" => "calls a plugin", r => r } }
fn was(s: &str) -> &str { match s { "approved" => "Approved", "denied" => "Denied", "used" => "Approved and carried out", "void" => "Ended before a decision", s => s } }
fn ago(ms: i64) -> String { match ms { ..60_000 => "under a minute".into(), ..3_600_000 => format!("{} min", ms / 60_000), ..86_400_000 => format!("{} h", ms / 3_600_000), _ => format!("{} d", ms / 86_400_000) } }
fn stamp(at: i64) -> String { format!("{} UTC", clock::iso(at).get(..16).unwrap_or("").replace('T', " ")) }

/// Everything that waits, calls and workflow steps alike, the longest wait first, and what was decided.
pub struct Office { pub items: Vec<Value>, pub history: Vec<Value>, /** Proposals of outside clients that are over. */ pub proposals: Vec<Value>, clients: HashMap<String, String>, elsewhere: String, names: HashMap<String, String> }
pub fn office(d: &Desk) -> Res<Office> {
    let q = d.harness().approval_view()?;
    let (history, clients) = (list(&q, "history").to_vec(), comms::client_names(list(&q, "clients")));
    let items = list(&q, "items").to_vec();
    // A request keeps its name when another is decided, so a name never passes from one to another.
    let said: Vec<(String, String)> = items.iter().chain(&history).map(|x| (s(x, "id").to_owned(), if x["kind"] == "mcp" { comms::title(&clients, x) } else { label(x) })).collect();
    let names = names(said.iter().map(|(a, b)| (a.as_str(), b.as_str())));
    Ok(Office { items, history, proposals: list(&q, "proposals").to_vec(), clients, elsewhere: s(&q, "elsewhere").into(), names })
}
fn label(x: &Value) -> String { if x["kind"] == "step" { format!("{} · {} (step {})", s(x, "workflow"), s(x, "title"), s(x, "stepId")) } else { format!("{}’s {} in “{}”", s(x, "agentName"), asked_for(s(x, "tool")), s(x, "taskTitle")) } }
/// One decision for one step of one run, the same as in the Automation Plant.
pub fn decide_step(d: &mut Desk, run: &str, step: &str, yes: bool) -> Res<Value> { d.may()?; d.harness().decide_step(run, step, if yes { "approved" } else { "denied" }) }

#[derive(Default)]
pub struct Approvals { kept: Kept<Office>, whole: Option<Value> }
impl Tool for Approvals {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        ui.label("Everything that waits for you, longest wait first. An approval is for one exact call, step or proposal: it cannot be reused, and it grants nothing beyond it.");
        quiet(ui, "An agent’s autonomy level decides what it may ask for at all; you set it in its personnel file. Nothing here is decided for you.");
        let o = match self.kept.get(c.desk.stamp, || office(c.desk)) { Ok(o) => o, Err(e) => { ui.label(format!("The queue could not be read. {e}")); return; } };
        if c.desk.paused().unwrap_or(false) { ui.label("Dispatch is stopped, so agents wait until you resume it. You can still decide."); }
        heading(ui, &format!("Waiting for you ({})", o.items.len()));
        if o.items.is_empty() { quiet(ui, "Nothing is waiting."); }
        if !o.elsewhere.is_empty() { ui.label(&o.elsewhere); }
        let now = c.desk.clock.now();
        for x in &o.items {
            let (id, name) = (s(x, "id"), o.names.get(s(x, "id")).map_or("this call", String::as_str));
            let waits = format!("waiting {}", ago((now - n(x, "at")).max(0)));
            if x["kind"] == "mcp" { comms::proposal(ui, c, x, &comms::who(&o.clients, x), name, &waits); continue; }
            if x["kind"] == "step" { card(ui, |ui| {
                ui.strong(format!("Workflow “{}” waits at “{}”", s(x, "workflow"), s(x, "title")));
                quiet(ui, format!("{}{}", if x["stepKind"] == "check" { "A check that runs as you, not in a sandbox" } else { "A step that asks for your go-ahead" }, if x["at"].is_null() { String::new() } else { format!(" · {waits}") }));
                exact(ui, s(x, "summary"));
                ui.horizontal_wrapped(|ui| {
                    if main_button(ui, can, &format!("Approve {name}"), &format!("Approve {name}")) { c.act(|d| decide_step(d, s(x, "runId"), s(x, "stepId"), true).map(|_| "Approved. The workflow goes on.".into())); }
                    if button(ui, can, &format!("Deny {name}"), &format!("Deny {name}")) { c.act(|d| decide_step(d, s(x, "runId"), s(x, "stepId"), false).map(|_| "Denied. The workflow is told.".into())); }
                });
            }); continue; }
            card(ui, |ui| {
                ui.strong(format!("{}{} wants to {}", s(x, "agentName"), robot(x["scripted"] == true), asked_for(s(x, "tool"))));
                let plan = if x["plan"].is_null() { String::new() } else { format!(" · step {} of the plan “{}”", n(&x["plan"], "seq"), s(&x["plan"], "title")) };
                quiet(ui, format!("This {} · task “{}” in {}{plan} · autonomy level {} · {waits}", risk(s(x, "risk")), s(x, "taskTitle"), s(x, "projectName"), n(x, "level")));
                exact(ui, s(x, "summary"));
                if x["more"] == true {
                    match &self.whole {
                        Some(w) if s(w, "id") == id => {
                            quiet(ui, format!("The whole file, {} characters, to be written to {}:", n(w, "characters"), s(w, "path")));
                            exact(ui, s(w, "content"));
                            if ui.button(format!("Fold away all of {name}")).clicked() { self.whole = None; }
                        }
                        _ => if ui.button(format!("Read all of {name}")).clicked() { match c.desk.harness().approval_text(id) { Ok(w) => self.whole = Some(w), Err(e) => *c.say = e.0 } },
                    }
                }
                ui.horizontal_wrapped(|ui| {
                    if main_button(ui, can, &format!("Approve {name}"), &format!("Approve {name}")) { c.act(|d| decide(d, id, true).map(|()| "Approved. The agent goes on with that one call.".into())); }
                    if button(ui, can, &format!("Deny {name}"), &format!("Deny {name}")) { c.act(|d| decide(d, id, false).map(|()| "Denied. The agent is told.".into())); }
                });
            });
        }
        heading(ui, &format!("Decided ({})", o.history.len()));
        quiet(ui, "Tool calls you decided, newest first, and calls that ended before a decision. Workflow decisions are in each run’s own record.");
        if o.history.is_empty() { quiet(ui, if o.proposals.is_empty() { "Nothing has been decided yet." } else { "No tool call has been decided yet." }); }
        for p in &o.history { ui.label(format!("{} · {} · {}{} · {} · task “{}”", stamp(n(p, "at")), was(s(p, "status")), s(p, "agentName"), robot(p["scripted"] == true), asked_for(s(p, "tool")), s(p, "taskTitle"))); }
        if !o.proposals.is_empty() {
            heading(ui, &format!("Proposals of outside clients, decided ({})", o.proposals.len()));
            for r in &o.proposals { ui.label(comms::ended(c.desk, &o.clients, r)); }
        }
        ui.horizontal_wrapped(|ui| { c.door(ui, "Open Command Mode", "command"); c.door(ui, "Open the Automation Plant", "automation"); c.door(ui, "Open the Sovereign District", "sovereign"); });
    }
}
