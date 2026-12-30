//! Workflows and project notes of one storefront: an offline documentation recipe with a receipt for
//! every run, notes, and a local release draft. No shell, model or network. Counterpart of
//! `src/ui/workflow-panel.mjs`.
use super::parts::*;
use super::shared;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, json, Res, Value};
use liminal_core::workflows::Workflows;

fn on<T>(d: &mut Desk, work: impl FnOnce(&Workflows<'_>, &str) -> Res<T>) -> Res<T> {
    let Some(p) = d.project.clone() else { fail!("Claim a storefront to use these tools.") };
    work(&Workflows::of(d.mall()?)?, &p)
}
pub fn save(d: &mut Desk, name: &str, criterion: &str, previous: Option<i64>) -> Res<i64> { d.may()?; on(d, |w, _| Ok(n(&w.save(&json!({ "name": name, "criterion": criterion, "previous": previous }))?.into(), "id"))) }
pub fn preview(d: &mut Desk, id: i64) -> Res<Value> { on(d, |w, p| w.dry_run(p, &id.into())) }
/// Runs the version that was previewed, once the owner approved it.
pub fn run(d: &mut Desk, seen: &Value) -> Res<Value> { d.may()?; on(d, |w, p| { if seen["project"] != p { fail!("Preview this version before approving it."); } w.execute(p, &seen["recipe"], true) }) }
pub fn replay(d: &mut Desk, run: i64) -> Res<Value> { on(d, |w, p| w.replay(p, &run.into())) }
pub fn note(d: &mut Desk, text: &str) -> Res<String> { d.may()?; on(d, |w, p| w.note(p, &text.into()))?; Ok("Project note saved.".into()) }
pub fn find(d: &mut Desk, query: &str) -> Res<Vec<Value>> { on(d, |w, p| Ok(w.search(p, &query.into())?.into_iter().map(Value::from).collect())) }
pub fn draft(d: &mut Desk, notes: &str, receipt: &str) -> Res<Value> { d.may()?; on(d, |w, p| Ok(w.release_draft(p, &json!({ "notes": notes, "receiptId": number(receipt), "approved": true }))?.into())) }
pub fn open_draft(d: &mut Desk, id: i64) -> Res<Value> { on(d, |w, p| Ok(w.release_read(p, &id.into())?.into())) }
pub fn export(d: &mut Desk, id: i64, path: &str) -> Res<String> { d.may()?; let x = open_draft(d, id)?; shared::save(path, s(&x, "markdown"), "export the draft")?; Ok("Draft exported.".into()) }

#[derive(Default)]
pub struct Workflow { kept: Kept<Value>, of: Option<String>, form: Form, chosen: Option<i64>, preview: Option<Value>, result: Option<Value>, replay: Option<Value>, matches: Option<Vec<Value>>, release: Option<Value> }
impl Tool for Workflow {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if self.of != c.desk.project { *self = Self { of: c.desk.project.clone(), ..Self::default() }; }
        heading(ui, "Workflows and project notes");
        if self.of.is_none() { ui.label("Claim a storefront to use these tools."); c.door(ui, "Open Your storefront", "shop"); return; }
        let stamp = c.desk.stamp;
        // A copy that is only looked at may lack the tables, and none are made in it by looking.
        let v = match self.kept.get(stamp, || on(c.desk, |w, p| w.list(p))) { Ok(v) => v.clone(), Err(e) => { ui.label(format!("These tools could not be read. {e}")); return; } };
        quiet(ui, "Build a versioned, offline documentation recipe. It has no shell, model or network access.");
        let recipes = list(&v, "recipes");
        if self.chosen.is_none() { self.chosen = recipes.first().map(|r| n(r, "id")); }
        if !recipes.is_empty() { if let Some(x) = pick(ui, true, "Workflow version", &options(recipes.iter().map(|r| (word(&r["id"]), format!("{} · v{} (#{})", s(r, "name"), word(&r["version"]), word(&r["id"]))))), &self.chosen.map_or(String::new(), |i| i.to_string())) { self.chosen = x.parse().ok(); self.preview = None; } }
        let name = self.form.line(ui, can, "Workflow name", 90, "", "");
        let criterion = self.form.line(ui, can, "Review criterion", 250, "", "");
        let mut keep = None;
        ui.horizontal(|ui| { if button(ui, can, "Save new workflow", "Save new workflow") { keep = Some(None); } if button(ui, can && self.chosen.is_some(), "Save revision", "Save revision") { keep = Some(self.chosen); } });
        if let Some(prev) = keep { let mut id = None; if c.act(|d| { id = Some(save(d, &name, &criterion, prev)?); Ok("Workflow version saved.".into()) }) { self.chosen = id; self.preview = None; self.form.clear(); } }
        if let Some(id) = self.chosen {
            if ui.button("Preview approved scope").clicked() { match preview(c.desk, id) { Ok(x) => { self.preview = Some(x); *c.say = "Preview only; no work was started.".into(); } Err(e) => *c.say = e.0 } }
            if let Some(x) = self.preview.clone().filter(|x| x["recipe"] == id) { card(ui, |ui| {
                ui.label(list(&x, "steps").iter().map(word).collect::<Vec<_>>().join(" → "));
                quiet(ui, format!("Human review criterion: {}", s(&x, "criterion")));
                if main_button(ui, can, "Approve offline workflow", "Approve offline workflow") { let mut r = None; if c.act(|d| { let x = run(d, &x)?; let said = format!("Receipt #{} saved in Outbox.", word(&x["receipt"]["id"])); r = Some(x); Ok(said) }) { self.result = r; } }
            }); }
            if let Some(r) = &self.result { quiet(ui, format!("Most recent run: #{} · receipt #{}", word(&r["runId"]), word(&r["receipt"]["id"]))); }
        }
        ui.horizontal_wrapped(|ui| for r in list(&v, "runs").iter().take(5) { let id = n(r, "id"); if ui.button(format!("Replay run #{id}")).clicked() { match replay(c.desk, id) { Ok(x) => { self.replay = Some(x); *c.say = "Read-only replay: no commands or checks were run.".into(); } Err(e) => *c.say = e.0 } } });
        if let Some(x) = &self.replay { card(ui, |ui| { let (r, p) = (&x["receipt"], s(&x["receipt"], "patch")); ui.label(format!("Replay #{} · {}", word(&x["run"]["id"]), s(r, "status"))); shared::text(ui, if p.is_empty() { "No patch in this receipt." } else { p }); }); }

        heading(ui, "Project notes");
        quiet(ui, "Search is limited to notes for this project.");
        let text = self.form.area(ui, can, "Project note", 4000, "", "");
        if button(ui, can, "Save project note", "Save project note") && c.act(|d| note(d, &text)) { self.form.set("Project note", ""); self.matches = None; }
        let query = self.form.line(ui, true, "Search project notes", 120, "", "");
        ui.horizontal(|ui| {
            if ui.button("Find in this project").clicked() { match find(c.desk, &query) { Ok(m) => { *c.say = format!("{} matching notes.", m.len()); self.matches = Some(m); } Err(e) => *c.say = e.0 } }
            if self.matches.is_some() && ui.button("Show the latest notes").clicked() { self.matches = None; }
        });
        for x in self.matches.as_deref().unwrap_or(list(&v, "notes")).iter().take(10) { card(ui, |ui| { let (t, _) = shared::visible(s(x, "text")); ui.label(t); }); }

        heading(ui, "Studio · local release draft");
        quiet(ui, "Paste notes and link a verified documentation receipt. Claims flagged by simple rules still need human review. Nothing is published.");
        let notes = self.form.area(ui, can, "Release notes", 4000, "", "");
        let receipt = self.form.line(ui, can, "Release evidence receipt ID", 12, "", "");
        if main_button(ui, can, "Approve local release draft", "Approve local release draft") { let mut x = None; if c.act(|d| { x = Some(draft(d, &notes, &receipt)?); Ok("Local release draft saved.".into()) }) { self.release = x; } }
        ui.horizontal_wrapped(|ui| for x in list(&v, "drafts").iter().take(4) { let id = n(x, "id"); if ui.button(format!("Open draft #{id}")).clicked() { match open_draft(c.desk, id) { Ok(x) => self.release = Some(x), Err(e) => *c.say = e.0 } } });
        if let Some(x) = self.release.clone() { card(ui, |ui| {
            shared::text(ui, s(&x, "markdown"));
            let path = self.form.line(ui, can, "Export this draft to", 1000, "", "/home/you/release-draft.md");
            if button(ui, can && !path.trim().is_empty(), "Export release draft", "Export release draft") { c.act(|d| export(d, n(&x, "id"), &path)); }
        }); }
    }
}
