//! The employee office of the Engineering District. A desk assignment is only a saved place; Command
//! Mode owns all work and approvals. Counterpart of `src/ui/office-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};

/// Gives the desk to an agent, or to no one. The occupant and revision are the ones that were read.
pub fn assign(d: &mut Desk, agent: Option<&str>, was: &Value, rev: &Value) -> Res<String> {
    d.may()?;
    d.harness().assign_office(&json!({ "agentId": agent, "expectedAgentId": was, "expectedRevision": rev }))?;
    Ok(if agent.is_some() { "Office assignment saved. No work started." } else { "Office vacated; the employee and records stay." }.into())
}
#[derive(Default)]
pub struct Office { kept: Kept<Value>, form: Form }
impl Tool for Office {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || c.desk.harness().office()) { Ok(v) => v, Err(e) => { ui.label(format!("The office could not be read. {e}")); return; } };
        quiet(ui, "One desk in the Engineering District. Assign a current employee to see their recorded task budget and project memories. Assigning a desk does not start work, move permissions or change an appointment.");
        let (e, who) = (&v["employee"], &v["employee"]["id"]);
        let mut choices = options([("", "Choose an employee")]);
        choices.extend(options(list(v, "choices").iter().map(|a| (s(a, "id"), format!("{} · {}", s(a, "name"), s(a, "profession"))))));
        let to = self.form.pick(ui, can, "Office employee", &choices, if e["former"] == true { "" } else { s(e, "id") });
        ui.horizontal_wrapped(|ui| {
            if button(ui, can && !to.is_empty() && *who != to.as_str(), "Assign employee to office", "Assign employee to office") && c.act(|d| assign(d, Some(&to), who, &v["revision"])) { self.form.clear(); }
            if button(ui, can && !e.is_null(), "Vacate office", "Vacate office") && c.act(|d| assign(d, None, who, &v["revision"])) { self.form.clear(); }
        });
        ui.horizontal_wrapped(|ui| { c.door(ui, "Manage employees in Command Mode", "command"); c.door(ui, "Human Resources", "hr"); });
        if e.is_null() { quiet(ui, "The desk is vacant. Create an employee in Command Mode or hire one in HR, then assign them here."); return; }
        card(ui, |ui| {
            ui.strong(format!("{} · {}", s(e, "name"), s(e, "profession")));
            ui.label(format!("Department: {}", e["department"].as_str().unwrap_or("Unassigned")));
            ui.label(if e["former"] == true { "Former employee (historical desk; no new work)".into() } else { format!("Recorded state: {}", s(e, "state")) });
            quiet(ui, format!("{}{}", s(e, "providerLabel"), if e["scripted"] == true { " · scripted, not AI" } else { "" }));
            if main_button(ui, e["former"] != true, "Open assigned employee in Command Mode", "Open assigned employee in Command Mode") { c.send("command", json!({ "agent": who })); }
        });
        let l = &v["ledger"];
        heading(ui, "Recorded computational ledger");
        ui.label(format!("{} tasks · {} done · {} open · {} stopped", n(l, "tasks"), n(l, "done"), n(l, "open"), n(l, "stopped")));
        ui.label(format!("{} input / {} output tokens{} · {} recorded steps · {} ms", n(l, "tokensIn"), n(l, "tokensOut"), if l["estimated"] == true { " (includes estimates)" } else { " (recorded counts)" }, n(l, "steps"), n(l, "ms")));
        quiet(ui, format!("{} recorded scripted steps use no model tokens or model API fees. Total API cost is unknown; this ledger does not receive pricing, subscriptions, failed-call costs or electricity bills.", n(l, "scriptedSteps")));
        let tasks = list(v, "tasks");
        heading(ui, &format!("Recent task budgets ({} of {})", tasks.len(), n(l, "tasks")));
        if tasks.is_empty() { quiet(ui, "No tasks for this employee yet."); }
        for t in tasks { card(ui, |ui| {
            let (b, u) = (&t["budget"], &t["usage"]);
            ui.strong(format!("{} · {}", s(t, "title"), s(t, "status")));
            ui.label(format!("Token limit: {} · Used: {}{} · Recorded remaining, counting sub-tasks: {}", n(b, "maxTokens"), n(u, "tokensIn") + n(u, "tokensOut"), if u["estimated"] == true { " (includes estimates)" } else { "" }, n(t, "tokensLeft")));
            quiet(ui, format!("Step limit: {} · Used: {} · Time limit: {} ms · Recorded: {} ms", n(b, "maxSteps"), n(u, "steps"), n(b, "maxMs"), n(u, "ms")));
        }); }
        let memories = list(v, "memories");
        heading(ui, &format!("Task reports in the Memory Archive ({} of {})", memories.len(), n(v, "memoryCount")));
        if memories.is_empty() { quiet(ui, "No attributed task reports for this employee yet."); }
        let names = name_all(memories.iter().map(|m| (s(m, "id"), s(m, "title"))), &[], |_| vec![]);
        for m in memories { card(ui, |ui| {
            ui.strong(s(m, "title"));
            quiet(ui, s(m, "attribution"));
            ui.label(s(m, "excerpt"));
            let label = format!("Read full memory: {}", names[s(m, "id")]);
            if button(ui, true, &label, &label) { c.send("memory", json!({ "open": m["id"] })); }
        }); }
    }
}
