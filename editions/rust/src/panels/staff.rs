//! Staff Tower: a record of who does what, with a boundary and a receipt. It starts nothing.
//! Counterpart of `src/ui/staff-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{json, Fail, Res, Value};
use liminal_core::staff::Search;
use liminal_station::sprites;
use std::collections::HashMap;

const ROLES: [&str; 4] = ["Coordinator", "Builder", "Reviewer", "Researcher"];
fn stage(s: &str) -> &str { match s { "queued" => "Queued", "active" => "Active", "blocked" => "Blocked", "review" => "Review", "done" => "Done", "handoff" => "Hand off", s => s } }

pub fn project(d: &Desk) -> Res<Value> { d.project.clone().map(Value::from).ok_or_else(|| Fail::new("Claim a storefront first.")) }
pub fn create(d: &mut Desk, label: &str, role: &str) -> Res<String> {
    d.may()?;
    let (p, (mall, st)) = (project(d)?, d.both()?);
    st.staff.create(mall, &p, &json!({ "label": label, "role": role }))?;
    Ok(format!("{} is on the staff list.", label.trim()))
}
pub fn assign(d: &mut Desk, staff: &str, title: &str, scope: &str, receipt: Option<i64>) -> Res<String> {
    d.may()?;
    let (p, (mall, st)) = (project(d)?, d.both()?);
    st.staff.assign(mall, &p, &json!({ "staff": staff, "title": title, "scope": scope, "receipt": receipt }))?;
    Ok("Session assigned.".into())
}
pub fn update(d: &mut Desk, session: &str, expected: i64, next: &str, note: &str, staff: Option<&str>, receipt: Option<i64>) -> Res<String> {
    d.may()?;
    let (p, (mall, st)) = (project(d)?, d.both()?);
    st.staff.transition(mall, &p, &json!({ "session": session, "expected": expected, "next": next, "note": note, "staff": if next == "handoff" { json!(staff) } else { Value::Null }, "receipt": receipt }))?;
    Ok("Session update recorded.".into())
}
pub fn summary(d: &mut Desk) -> Res<Value> { let p = d.project.clone(); let (mall, st) = d.both()?; st.staff.summary(mall, &p.into()) }

#[derive(Default, Clone)]
struct Next { to: String, staff: String, receipt: String, note: String }
#[derive(Default)]
pub struct Staff { kept: Kept<Value>, found: Option<String>, name: String, role: String, who: String, receipt: String, task: String, scope: String, next: HashMap<String, Next> }
impl Tool for Staff {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "The desk records scoped human assignments. It does not launch AI, terminal commands, or background workers.");
        card(ui, |ui| {
            ui.strong("Local tool discovery");
            quiet(ui, self.found.as_deref().unwrap_or("CLI discovery has not been checked."));
            // Looks at names on PATH and nothing else; running a tool's version check has not been moved.
            if ui.button("Check for Claude Code and Codex").clicked() {
                let all = Search::system().discover();
                self.found = Some(all.as_array().into_iter().flatten().map(|e| format!("{}: {}", s(e, "name"), if e["found"] == true || e["diagnostic"] == true { "found on PATH (not run or authenticated)" } else { "not found on PATH" })).collect::<Vec<_>>().join(" · "));
            }
            quiet(ui, "Running a version check, and importing a CLI transcript, have not been moved into the native edition yet.");
        });
        if c.desk.project.is_none() { ui.label("Claim a storefront to set up its staff desk."); c.door(ui, "Go to Storefront", "shop"); return; }
        let v = match self.kept.get(c.desk.stamp, || summary(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The staff desk could not be read. {e}")); return; } };
        let (profiles, sessions, receipts) = (list(v, "profiles"), list(v, "sessions"), list(v, "receipts"));
        let people = options(profiles.iter().map(|p| (s(p, "id"), s(p, "label"))));
        let named = |id: &str| people.iter().find(|p| p.0 == id).map_or("Unknown profile", |p| p.1.as_str());
        let evidence = options(receipts.iter().map(|r| (n(r, "id").to_string(), format!("Receipt #{}{}", n(r, "id"), r["status"].as_str().map_or(String::new(), |x| format!(" · {x}"))))));
        card(ui, |ui| {
            ui.strong("Staff profiles");
            if profiles.is_empty() { quiet(ui, "No profiles recorded yet."); }
            for p in profiles { ui.horizontal(|ui| { if let Some(x) = sprites::sprite(sprites::crew_sprite(s(p, "role"))) { portrait(ui, &x); } ui.label(format!("{} · {}", s(p, "label"), s(p, "role"))); }); }
            line(ui, can, "Profile name", &mut self.name, 44, "e.g. Stockroom reviewer");
            if self.role.is_empty() { self.role = ROLES[0].into(); }
            if let Some(x) = pick(ui, can, "Role", &options(ROLES.map(|r| (r, r))), &self.role) { self.role = x; }
            if main_button(ui, can, "Create staff profile", "Create staff profile") { let (a, b) = (self.name.clone(), self.role.clone()); if c.act(|d| create(d, &a, &b)) { self.name.clear(); } }
        });
        card(ui, |ui| {
            ui.strong("Assign a scoped session");
            quiet(ui, if profiles.is_empty() { "Create a profile before assigning a session." } else if receipts.is_empty() { "This storefront has no receipt yet. Run Arcade QA to create evidence, then assign work." } else { "Use a real receipt from this storefront. The session records the work boundary." });
            let ok = can && !profiles.is_empty() && !receipts.is_empty();
            if !people.iter().any(|p| p.0 == self.who) { self.who = people.first().map_or(String::new(), |p| p.0.clone()); }
            if !evidence.iter().any(|r| r.0 == self.receipt) { self.receipt = evidence.first().map_or(String::new(), |r| r.0.clone()); }
            if let Some(x) = pick(ui, ok, "Assigned to", &people, &self.who) { self.who = x; }
            if let Some(x) = pick(ui, ok, "Evidence receipt", &evidence, &self.receipt) { self.receipt = x; }
            line(ui, ok, "Task title", &mut self.task, 72, "e.g. Review selected docs change");
            line(ui, ok, "Scope", &mut self.scope, 240, "e.g. Review patch only; no file edits");
            if main_button(ui, ok, "Assign session", "Assign session") {
                let (a, b, e, r) = (self.who.clone(), self.task.clone(), self.scope.clone(), self.receipt.parse().ok());
                if c.act(|d| assign(d, &a, &b, &e, r)) { self.task.clear(); self.scope.clear(); }
            }
        });
        if sessions.is_empty() { quiet(ui, "No sessions assigned. Run Arcade QA to create evidence, then assign work."); }
        let titles = names(sessions.iter().map(|x| (s(x, "id"), s(x, "title"))));
        for x in sessions {
            let (id, about) = (s(x, "id"), &titles[s(x, "id")]);
            card(ui, |ui| {
                ui.strong(s(x, "title"));
                ui.label(format!("{} · {} · Evidence #{}", stage(s(x, "status")), named(s(x, "staff")), n(x, "receipt")));
                quiet(ui, format!("Scope: {}", s(x, "scope")));
                let history = list(x, "history");
                egui::CollapsingHeader::new(format!("Session history ({}{}) for {about}", history.len(), if history.len() == 60 { " most recent" } else { "" })).id_salt(id).show(ui, |ui| for h in history {
                    let what = if h["kind"] == "handoff" { format!("Handoff from {} to {}", named(s(h, "prior")), named(s(h, "staff"))) } else { format!("{} · {}", stage(s(h, "status")), named(s(h, "staff"))) };
                    ui.label(format!("{} · {what} · Receipt #{} · {}", when(&c.desk.clock, n(h, "at")), n(h, "receipt"), s(h, "note")));
                });
                let traces = list(x, "traces");
                if !traces.is_empty() {
                    egui::CollapsingHeader::new(format!("CLI trace summaries ({}) for {about}", traces.len())).id_salt((id, "traces")).show(ui, |ui| {
                        quiet(ui, "These are user-selected file summaries, not verified run evidence.");
                        for t in traces { let r = &t["summary"]; ui.label(format!("Attached {} · {} records · {} unrecognized", when(&c.desk.clock, n(t, "at")), n(r, "totalEvents"), n(r, "unknownEvents"))); }
                    });
                }
                if x["status"] == "done" { return; }
                let f = self.next.entry(id.to_owned()).or_default();
                let mut steps = options(list(x, "next").iter().filter_map(Value::as_str).map(|a| (a, stage(a))));
                let others: Vec<_> = people.iter().filter(|p| p.0 != s(x, "staff")).cloned().collect();
                if !others.is_empty() { steps.push(("handoff".into(), "Hand off".into())); }
                if !steps.iter().any(|p| p.0 == f.to) { f.to = steps.first().map_or(String::new(), |p| p.0.clone()); }
                if let Some(y) = pick(ui, can, &format!("Next action for {about}"), &steps, &f.to) { f.to = y; }
                if f.to == "handoff" {
                    if !others.iter().any(|p| p.0 == f.staff) { f.staff = others.first().map_or(String::new(), |p| p.0.clone()); }
                    if let Some(y) = pick(ui, can, &format!("New assignee (handoff only) for {about}"), &others, &f.staff) { f.staff = y; }
                }
                let mut more = options([("", "Keep current evidence")]);
                more.extend(evidence.iter().cloned());
                if let Some(y) = pick(ui, can, &format!("Evidence receipt for {about}"), &more, &f.receipt) { f.receipt = y; }
                line(ui, can, &format!("Handoff or status note for {about}"), &mut f.note, 240, "What changed, or what should the next person do?");
                if button(ui, can, "Record session update", &format!("Record session update for {about}")) && c.act(|d| update(d, id, n(x, "version"), &f.to, &f.note, Some(&f.staff), f.receipt.parse().ok())) { *f = Next::default(); }
            });
        }
    }
}
