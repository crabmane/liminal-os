//! Research Lab: four opt-in experiments on synthetic fixtures, whose result is kept only when the owner
//! has read the evidence. Counterpart of `src/ui/research-panel.mjs`.
use super::parts::*;
use super::{shared, Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_core::colony_research::ColonyResearch;

fn scope(id: &str) -> &str { match id {
    "memory" => "SQLite FTS5 against ten fixed questions. Timings are local observations, not a production benchmark.",
    "automation" => "A scratch ledger exercises incomplete, unapproved and duplicate inputs, and interruption after an effect. Nothing is sent.",
    "transit" => "The same six simulated trips compare distance and intermediate footfall. The original transit system stays intact.",
    "crew" => "Fixed review tags check five synthetic issues. These are deterministic checklists, not live agent results.",
    _ => "",
} }
/// The words a kept result is used by.
fn recipe(id: &str) -> Option<&'static str> { match id {
    "crew" => Some("Reviewer A: check both original and renamed links. Reviewer B: check heading order, table of contents and review ownership. Compare findings before accepting."),
    "automation" => Some("Manual trigger only. Review the requested input before work; after an interruption, inspect the receipt before retrying. Never repeat an external action automatically."),
    _ => None,
} }
pub fn programs(d: &Desk) -> Res<Value> { ColonyResearch::of(d.stores().colony.db(), d.clock.clone())?.overview() }
/// `report` is the result that was on the screen: another one is never kept, discarded or rolled back.
pub fn change(d: &mut Desk, id: &str, action: &str, report: Option<&str>) -> Res<String> {
    d.may()?;
    ColonyResearch::of(d.stores().colony.db(), d.clock.clone())?.change(&json!({ "id": id, "action": action, "reportId": report }))?;
    Ok(match action { "run" => "Research evidence is ready.", "adopt" => "Saved this version of the artifact.", "discard" => "Unkept result discarded.", _ => "Saved artifact removed." }.into())
}
#[derive(Default)]
pub struct Lab { kept: Kept<Value> }
impl Tool for Lab {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "Opt-in experiments on synthetic fixtures. Review evidence before keeping a result. Nothing here grants permissions, starts a model, or changes a task.");
        let all = match self.kept.get(c.desk.stamp, || programs(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The research could not be read. {e}")); return; } };
        for p in all.as_array().into_iter().flatten() { card(ui, |ui| {
            let (id, name, artifact, r, kept) = (s(p, "id"), s(p, "title"), s(p, "artifact"), &p["report"], &p["kept"]);
            ui.strong(name);
            quiet(ui, scope(id));
            let label = format!("Run {name}");
            if main_button(ui, can, &label, &label) { c.act(|d| change(d, id, "run", None)); }
            if !r.is_null() {
                quiet(ui, format!("{}: {} · {}: {} checks passed.", s(r, "baseline"), word(&r["baselinePassed"]), s(r, "variant"), word(&r["variantPassed"])));
                fold(ui, ("evidence", id), format!("Inspect case-by-case evidence: {name}"), false, |ui| for x in list(r, "cases") {
                    let said = |k: &str| list(x, k).iter().map(word).collect::<Vec<_>>().join(", ");
                    let more = |label: &str, k: &str| if s(x, k).is_empty() { String::new() } else { format!(" · {label}: {}", s(x, k)) };
                    let times = x["baselineMs"].as_f64().map_or(String::new(), |b| format!(" · {b:.3} ms / {:.3} ms", x["variantMs"].as_f64().unwrap_or(0.0)));
                    ui.label(format!("{}: {} → {}{}{}{times}", s(x, "label"), said("baseline"), said("variant"), more("Expected", "expected"), more("Source", "source")));
                });
                ui.horizontal_wrapped(|ui| {
                    let label = format!("Keep {artifact}");
                    if button(ui, can && kept["id"] != r["id"], &label, &label) { c.act(|d| change(d, id, "adopt", r["id"].as_str())); }
                    if button(ui, can, "Discard result", &format!("Discard result: {name}")) { c.act(|d| change(d, id, "discard", r["id"].as_str())); }
                });
            }
            if !kept.is_null() {
                ui.label(format!("Kept: {artifact} · version {}", word(&kept["version"])));
                if let Some(t) = recipe(id) { shared::text(ui, t); }
                match id { "memory" => c.door(ui, "Open Memory Archive", "memory"), "automation" => c.door(ui, "Open Automation Plant", "automation"), _ => {} }
                let label = format!("Roll back {artifact}");
                if button(ui, can, &label, &label) { c.act(|d| change(d, id, "rollback", kept["id"].as_str())); }
            }
        }); }
    }
}
