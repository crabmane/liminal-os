//! Approval Office: every call that waits for the owner, in one queue, and what was decided. It reads
//! the harness's own records and decides through the same function as Command Mode, bound to that one
//! exact call. Counterpart of `src/ui/approvals-panel.mjs` and `src/harness/approval-office.js`.
use super::command::{asked_for, decide};
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{clock, fail, js, Map, Res, Value};
use std::collections::HashMap;

/// A summary shows this many characters of a file; a longer one can be read whole before deciding.
const SUMMARY_MAX: usize = 600;
fn risk(r: &str) -> &str { match r { "read" => "reads", "write" => "changes a file or a record", "delegate" => "hands work to another agent", "command" => "runs a command", "plugin" => "calls a plugin", r => r } }
fn was(s: &str) -> &str { match s { "approved" => "Approved", "denied" => "Denied", "used" => "Approved and carried out", "void" => "Ended before a decision", s => s } }
fn ago(ms: i64) -> String { match ms { ..60_000 => "under a minute".into(), ..3_600_000 => format!("{} min", ms / 60_000), ..86_400_000 => format!("{} h", ms / 3_600_000), _ => format!("{} d", ms / 86_400_000) } }
fn stamp(at: i64) -> String { format!("{} UTC", clock::iso(at).get(..16).unwrap_or("").replace('T', " ")) }

pub struct Item { pub id: String, pub at: i64, pub tool: String, pub risk: String, pub summary: String, pub more: bool, pub agent: String, pub scripted: bool, pub level: i64, pub task: String, pub project: String }
pub struct Past { pub id: String, pub status: String, pub tool: String, pub agent: String, pub scripted: bool, pub task: String, pub at: i64 }
pub struct Office { pub items: Vec<Item>, pub history: Vec<Past>, names: HashMap<String, String> }

pub fn office(d: &Desk) -> Res<Office> {
    let h = d.harness();
    let t = |r: &Map<String, Value>, k: &str| r[k].as_str().unwrap_or("").to_owned();
    let items = h.db().all("SELECT a.id, a.summary, a.created_at, c.tool, c.risk, c.args, t.id AS task_id, t.title AS task, g.name AS agent, g.autonomy, p.name AS project
      FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id JOIN projects p ON p.id=t.project_id
      WHERE a.status='pending' ORDER BY a.created_at, a.id", &[])?.iter().map(|r| Ok(Item { id: t(r, "id"), at: r["created_at"].as_i64().unwrap_or(0), more: r["tool"] == "write_file" && content(r).chars().count() > SUMMARY_MAX, tool: t(r, "tool"), risk: t(r, "risk"), summary: t(r, "summary"),
            agent: t(r, "agent"), scripted: h.scripted_task(&t(r, "task_id"))?, level: r["autonomy"].as_i64().unwrap_or(0), task: t(r, "task"), project: t(r, "project") })).collect::<Res<Vec<_>>>()?;
    let history = h.db().all("SELECT a.id, a.status, a.created_at, a.decided_at, c.tool, t.id AS task_id, t.title AS task, g.name AS agent
      FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id
      WHERE a.status<>'pending' ORDER BY COALESCE(a.decided_at, a.created_at) DESC, a.id LIMIT 30", &[])?.iter().map(|r| Ok(Past { id: t(r, "id"), status: t(r, "status"), tool: t(r, "tool"), agent: t(r, "agent"), scripted: h.scripted_task(&t(r, "task_id"))?, task: t(r, "task"), at: r["decided_at"].as_i64().or(r["created_at"].as_i64()).unwrap_or(0) })).collect::<Res<Vec<_>>>()?;
    // A request keeps its name when another is decided, so a name never passes from one to another.
    let said: Vec<(String, String)> = items.iter().map(|x| (x.id.clone(), label(&x.agent, &x.tool, &x.task))).chain(history.iter().map(|x| (x.id.clone(), label(&x.agent, &x.tool, &x.task)))).collect();
    let names = names(said.iter().map(|(a, b)| (a.as_str(), b.as_str())));
    Ok(Office { items, history, names })
}
fn label(agent: &str, tool: &str, task: &str) -> String { format!("{agent}’s {} in “{task}”", asked_for(tool)) }
fn content(r: &Map<String, Value>) -> String { r["args"].as_str().and_then(js::parse).and_then(|a| a["content"].as_str().map(str::to_owned)).unwrap_or_default() }
/// The whole of what one file write would write, exactly as the call holds it. Reading decides nothing.
pub fn whole(d: &Desk, id: &str) -> Res<(String, String)> {
    let Some(r) = d.harness().db().get("SELECT c.tool, c.args FROM approvals a JOIN tool_calls c ON c.id=a.call_id WHERE a.id=?", &[id.into()])? else { fail!("Unknown approval.") };
    if r["tool"] != "write_file" { fail!("Only a file write has more text to read."); }
    let Some(a) = r["args"].as_str().and_then(js::parse) else { fail!("This call cannot be read.") };
    Ok((s(&a, "path").into(), s(&a, "content").into()))
}

#[derive(Default)]
pub struct Approvals { kept: Kept<Office>, whole: Option<(String, String, String)> }
impl Tool for Approvals {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        ui.label("Everything that waits for you, longest wait first. An approval is for one exact call: it cannot be reused, and it grants nothing beyond it.");
        quiet(ui, "An agent’s autonomy level decides what it may ask for at all. Nothing here is decided for you. Workflow steps and proposals of outside clients have not been moved into the native edition yet, so they are not listed here.");
        let o = match self.kept.get(c.desk.stamp, || office(c.desk)) { Ok(o) => o, Err(e) => { ui.label(format!("The queue could not be read. {e}")); return; } };
        if c.desk.paused().unwrap_or(false) { ui.label("Dispatch is stopped, so agents wait until you resume it. You can still decide."); }
        heading(ui, &format!("Waiting for you ({})", o.items.len()));
        if o.items.is_empty() { quiet(ui, "Nothing is waiting."); }
        let now = c.desk.clock.now();
        for x in &o.items {
            let name = o.names.get(&x.id).map_or("this call", String::as_str);
            card(ui, |ui| {
                ui.strong(format!("{}{} wants to {}", x.agent, if x.scripted { " (scripted, not AI)" } else { "" }, asked_for(&x.tool)));
                quiet(ui, format!("This {} · task “{}” in {} · autonomy level {} · waiting {}", risk(&x.risk), x.task, x.project, x.level, ago((now - x.at).max(0))));
                exact(ui, &x.summary);
                if x.more {
                    match &self.whole {
                        Some((id, path, text)) if *id == x.id => {
                            quiet(ui, format!("The whole file, {} characters, to be written to {path}:", text.chars().count()));
                            exact(ui, text);
                            if ui.button(format!("Fold away all of {name}")).clicked() { self.whole = None; }
                        }
                        _ => if ui.button(format!("Read all of {name}")).clicked() { match whole(c.desk, &x.id) { Ok((p, t)) => self.whole = Some((x.id.clone(), p, t)), Err(e) => *c.say = e.0 } },
                    }
                }
                ui.horizontal_wrapped(|ui| {
                    if main_button(ui, can, &format!("Approve {name}"), &format!("Approve {name}")) { c.act(|d| decide(d, &x.id, true).map(|()| "Approved. The agent goes on with that one call.".into())); }
                    if button(ui, can, &format!("Deny {name}"), &format!("Deny {name}")) { c.act(|d| decide(d, &x.id, false).map(|()| "Denied. The agent is told.".into())); }
                });
            });
        }
        heading(ui, &format!("Decided ({})", o.history.len()));
        quiet(ui, "Tool calls you decided, newest first, and calls that ended before a decision.");
        if o.history.is_empty() { quiet(ui, "Nothing has been decided yet."); }
        for p in &o.history { ui.label(format!("{} · {} · {}{} · {} · task “{}”", stamp(p.at), was(&p.status), p.agent, if p.scripted { " (scripted, not AI)" } else { "" }, asked_for(&p.tool), p.task)); }
        c.door(ui, "Open Command Mode", "command");
    }
}
