//! Treasury: what the recorded work used, and the owner's limits that pause it. No price is known to
//! the app, so no amount of money is shown as a cost. Counterpart of `src/ui/treasury-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_harness::treasury::{PERIODS, SCOPES};
use std::collections::HashMap;

fn who(x: &str) -> &str { match x { "agent" => "One agent", "department" => "A department", _ => "The organization" } }
fn every(x: &str) -> &str { match x { "day" => "each day", "month" => "each month", _ => "in total" } }
fn whose(l: &Value) -> String { let o = l["ownerName"].as_str().unwrap_or("removed"); match s(l, "scope") { "organization" => "The organization".into(), "agent" => format!("agent: {o}"), _ => format!("department: {o}") } }

/// Sets the number of a limit, or makes it. `rev` is the revision that was read, or null for a new one.
pub fn limit(d: &mut Desk, scope: &str, owner: &str, period: &str, tokens: &str, rev: &Value, new: bool) -> Res<String> {
    d.may()?;
    let l = d.harness().set_spend_limit(&json!({ "scope": scope, "ownerId": maybe(owner), "period": period, "tokens": number(tokens) }), rev)?;
    Ok(format!("{} {} tokens {}.", if new { "Limit set:" } else { "Limit is now" }, count(n(&l, "tokens")), every(s(&l, "period"))))
}
pub fn unlimit(d: &mut Desk, id: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().remove_spend_limit(&id.into(), rev)?; Ok("Limit removed.".into()) }

struct View { report: Value, limits: Vec<Value>, names: HashMap<String, String>, budgets: Vec<Value> }
fn view(d: &Desk) -> Res<View> {
    let h = d.harness();
    let limits = h.spend_limits()?;
    let labels: Vec<(String, String)> = limits.iter().map(|l| (s(l, "id").into(), format!("{}, {}", whose(l), every(s(l, "period"))))).collect();
    let names = name_all(labels.iter().map(|l| (l.0.as_str(), l.1.as_str())), &[], |_| vec![]);
    Ok(View { report: h.treasury_report()?, limits, names, budgets: h.org_records(Some("budget"), false)? })
}
#[derive(Default)]
pub struct Treasury { kept: Kept<View>, forms: HashMap<String, Form>, new: Form }
impl Tool for Treasury {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || view(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The treasury could not be read. {e}")); return; } };
        let r = &v.report;
        ui.label("Tokens recorded from model calls: what a provider reported, or what the harness estimated and marked.");
        quiet(ui, "Cost: unknown. No price is known to the app, so no amount of money is shown. Days and months are counted in UTC.");
        heading(ui, "Recorded use");
        let row = |name: String, x: &Value| std::iter::once(name).chain(PERIODS.iter().map(|p| format!("{}{}", count(n(&x[*p], "tokens")), if x[*p]["estimated"] == true { " (est.)" } else { "" }))).collect::<Vec<_>>();
        let mut rows = vec![row("The organization".into(), &r["organization"])];
        rows.extend(list(r, "departments").iter().map(|d| row(format!("Department: {}", s(d, "name")), d)));
        rows.extend(list(r, "agents").iter().map(|a| row(format!("{}{}", s(a, "name"), if a["onStaff"] == true { "" } else { " (former)" }), a)));
        table(ui, "use", &["Who", "Today", "This month", "In total"], &rows);
        heading(ui, &format!("Spending limits ({})", v.limits.len()));
        quiet(ui, "Checked before every model call. At a limit the task goes back to the queue and waits; nothing is cancelled. One call can pass a limit by the size of its own reply. Scripted (not AI) work uses no tokens and is never paused.");
        for l in &v.limits {
            let (id, name) = (s(l, "id"), &v.names[s(l, "id")]);
            card(ui, |ui| {
                ui.strong(name);
                quiet(ui, format!("{} of {} tokens recorded{} · {} left", count(n(l, "used")), count(n(l, "tokens")), if l["estimated"] == true { " (partly estimated)" } else { "" }, count(n(l, "left"))));
                if l["reached"] == true { ui.label("Holding work now. It goes on when the period turns over or you raise the limit."); }
                let f = self.forms.entry(id.into()).or_default();
                let since = f.began(&l["revision"]);
                let amount = f.line(ui, can, &format!("Tokens for {name}"), 16, &n(l, "tokens").to_string(), "");
                f.moved(ui, &l["revision"], name);
                ui.horizontal_wrapped(|ui| {
                    if button(ui, can, "Save limit", &format!("Save limit for {name}")) && c.act(|d| limit(d, s(l, "scope"), s(l, "ownerId"), s(l, "period"), &amount, &since, false)) { f.clear(); }
                    if button(ui, can, "Remove limit", &format!("Remove limit for {name}")) { c.act(|d| unlimit(d, id, &l["revision"])); }
                });
            });
        }
        fold(ui, "set", "Set a limit", v.limits.is_empty(), |ui| {
            let f = &mut self.new;
            let scope = f.pick(ui, can, "Limit is for", &options(SCOPES.iter().map(|x| (x, who(x)))), "organization");
            let owners = match scope.as_str() { "agent" => options(list(r, "agents").iter().filter(|a| a["onStaff"] == true).map(|a| (s(a, "id"), s(a, "name")))), "department" => options(list(r, "departments").iter().map(|d| (s(d, "id"), s(d, "name")))), _ => vec![] };
            let owner = if scope == "organization" { String::new() } else { if owners.is_empty() { quiet(ui, format!("There is no {scope} yet.")); } f.pick(ui, can, "Limit owner", &owners, "") };
            let period = f.pick(ui, can, "Limit period", &options(PERIODS.iter().map(|p| (p, every(p)))), "month");
            let tokens = f.line(ui, can, "New limit in tokens", 16, "", "for example 2000000");
            if main_button(ui, can, "Save new limit", "Save new limit") {
                let same = v.limits.iter().find(|l| l["scope"] == scope.as_str() && l["period"] == period.as_str() && s(l, "ownerId") == owner).map_or(Value::Null, |l| l["revision"].clone());
                if c.act(|d| limit(d, &scope, &owner, &period, &tokens, &same, true)) { f.clear(); }
            }
        });
        heading(ui, &format!("Budgets written at headquarters ({})", v.budgets.len()));
        quiet(ui, "These are plans from the Executive Headquarters. They pause nothing; a limit above is what holds work.");
        for b in &v.budgets { card(ui, |ui| {
            let x = &b["data"];
            let mut said = vec![s(x, "period").to_owned()];
            if let Some(t) = x["tokens"].as_i64() { said.push(format!("{} tokens", count(t))); }
            if let Some(a) = x["amount"].as_i64() { said.push(format!("{} {} in its smallest unit (your own figure)", count(a), s(x, "currency"))); }
            ui.strong(s(b, "title"));
            quiet(ui, said.into_iter().filter(|x| !x.is_empty()).collect::<Vec<_>>().join(" · "));
        }); }
        ui.horizontal_wrapped(|ui| for (label, id) in [("Executive Headquarters", "hq"), ("Server Room", "server"), ("HR Department", "hr")] { c.door(ui, label, id); });
    }
}
