//! Training Academy: standing instructions the owner writes, which later tasks are given to read.
//! Nothing here trains a model or changes what an agent may do. Counterpart of `src/ui/academy-panel.mjs`.
use super::library::Owners;
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_harness::academy::{KINDS, SCOPES};
use std::collections::HashMap;

fn scope(k: &str) -> &str { match k { "agent" => "One agent", "department" => "A department", "project" => "A project", _ => "Everyone" } }
fn kind(k: &str) -> &str { match k { "instruction" => "Instruction", "procedure" => "Procedure", "correction" => "Correction", k => k } }
fn whom(x: &Value) -> String { if x["scope"] == "colony" { "Everyone".into() } else { format!("{}: {}", s(x, "scope"), x["ownerName"].as_str().unwrap_or("removed")) } }

pub fn add(d: &mut Desk, scope: &str, owner: &str, kind: &str, title: &str, body: &str) -> Res<String> {
    d.may()?;
    let x = d.harness().add_instruction(&json!({ "scope": scope, "ownerId": if scope == "colony" { Value::Null } else { maybe(owner) }, "kind": kind, "title": title, "body": body }))?;
    Ok(format!("Saved \"{}\". Tasks started from now on are given it.", s(&x, "title")))
}
pub fn reword(d: &mut Desk, id: &str, title: &str, body: &str, version: &Value) -> Res<String> { d.may()?; Ok(format!("Saved as version {}. Earlier tasks keep the wording they were given.", n(&d.harness().update_instruction(&id.into(), &json!({ "title": title, "body": body }), version)?, "version"))) }
pub fn retire(d: &mut Desk, id: &str, version: &Value, on: bool) -> Res<String> { d.may()?; d.harness().retire_instruction(&id.into(), version, on)?; Ok(if on { "Retired. No further task is given it." } else { "Switched on. Tasks started from now on are given it." }.into()) }
pub fn from_review(d: &mut Desk, review: &str, agent: &str) -> Res<String> { d.may()?; Ok(format!("Saved \"{}\" for {agent}.", s(&d.harness().instruction_from_review(review)?, "title"))) }

fn outcomes(ui: &mut Ui, h: &liminal_harness::Harness, x: &Value, stamp: u64, kept: &mut Kept<Option<Value>>) {
    if x["scope"] != "project" || x["kind"] != "procedure" { return; }
    let id = s(x, "id");
    // Only expanded details read the bounded comparison. Other Academy controls remain usable.
    fold(ui, format!("lesson-outcomes-{id}"), format!("Review recorded outcomes: {}", s(x, "title")), false, |ui| {
        match kept.get(stamp, || h.project_lesson_outcomes(&x["id"])) {
            Ok(Some(report)) => {
                ui.strong("Original procedure version 1 — retained task comparison");
                quiet(ui, "Observational counts only. Different tasks, models and circumstances are not comparable experiments. Done is a recorded runtime state, not verified quality or proof of improvement.");
                if report["restoredHistory"] == true { quiet(ui, "A whole-world restore is recorded. Restore retires instructions and cancels unfinished tasks; retained statuses may include that recovery, not fresh execution."); }
                for (name, cohort) in [("Before promotion", &report["baseline"]), ("Given original version after promotion", &report["applied"])] {
                    ui.label(format!("{name}: {} done, {} failed, {} cancelled, {} open, {} unknown state.", n(cohort,"done"), n(cohort,"failed"), n(cohort,"cancelled"), n(cohort,"open"), n(cohort,"unknownStatus")));
                    quiet(ui, format!("Terminal non-estimated usage: {} task(s), {} input / {} output tokens. Estimated or mixed: {} task(s), {} input / {} output. Unknown/no recorded usage: {}. Scripted (not AI): {}.", n(cohort,"reportedTasks"), n(cohort,"reportedIn"), n(cohort,"reportedOut"), n(cohort,"estimatedTasks"), n(cohort,"estimatedIn"), n(cohort,"estimatedOut"), n(cohort,"unknownUsageTasks"), n(cohort,"scriptedTerminal")));
                }
                quiet(ui, format!("{} retained; {} excluded ({} missing or ambiguous creation, {} different versions, {} not given after promotion; other inconsistent records also excluded). No provider cost or all-time completeness claim.", n(&report,"retainedTasks"), n(&report,"excluded"), n(&report,"missingCreation"), n(&report,"otherVersion"), n(&report,"notGivenAfter")));
            }
            Ok(None) => quiet(ui, "No reviewed retrospective promotion is linked to this procedure."),
            Err(_) => quiet(ui, "The retained comparison is unavailable. No outcome was inferred."),
        }
    });
}

struct View { on: Vec<Value>, retired: Vec<Value>, asks: Vec<Value>, names: HashMap<String, String>, heard: HashMap<String, String>, owners: Owners }
fn view(d: &Desk) -> Res<View> {
    let h = d.harness();
    let (on, retired) = (h.instructions(false)?, h.instructions(true)?);
    let asks: Vec<Value> = h.corrections()?.into_iter().filter(|c| c["instructionId"].is_null()).collect();
    let names = name_all(on.iter().chain(&retired).map(|x| (s(x, "id"), s(x, "title"))), &["instruction"], |_| vec![]);
    let labels: Vec<String> = asks.iter().map(|c| format!("Make this a standing instruction for {}", s(c, "agentName"))).collect();
    let heard = name_all(asks.iter().zip(&labels).map(|(c, l)| (s(c, "reviewId"), l.as_str())), &[], |_| vec![]);
    Ok(View { on, retired, asks, names, heard, owners: Owners::read(d)? })
}
#[derive(Default)]
pub struct Academy { kept: Kept<View>, forms: HashMap<String, Form>, new: Form, outcome_world: Option<std::path::PathBuf>, outcome_reports: HashMap<String, Kept<Option<Value>>> }
impl Tool for Academy {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if self.outcome_world.as_ref() != Some(&c.desk.harness().folder) {
            self.outcome_world = Some(c.desk.harness().folder.clone());
            self.outcome_reports.clear();
        }
        let v = match self.kept.get(c.desk.stamp, || view(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The academy could not be read. {e}")); return; } };
        ui.label("Agents read these at the start of each task. That is how a correction sticks: by reading, every time.");
        quiet(ui, "No model is trained or tuned here, and an instruction cannot change a tool, an approval or an autonomy level.");
        heading(ui, &format!("Standing instructions ({})", v.on.len()));
        if v.on.is_empty() { quiet(ui, "None yet. Write one below, or turn a correction from a review into one."); }
        for x in &v.on { card(ui, |ui| {
            let (id, name) = (s(x, "id"), &v.names[s(x, "id")]);
            ui.strong(s(x, "title"));
            quiet(ui, format!("{} · for {} · version {} · given to {} task(s)", kind(s(x, "kind")), whom(x), n(x, "version"), n(x, "uses")));
            ui.label(s(x, "body"));
            outcomes(ui, c.desk.harness(), x, c.desk.stamp, self.outcome_reports.entry(s(x, "id").into()).or_default());
            fold(ui, id, format!("Reword {name}"), false, |ui| {
                let f = self.forms.entry(id.into()).or_default();
                let since = f.began(&x["version"]);
                let (title, body) = (f.line(ui, can, &format!("{name}: title"), 120, s(x, "title"), ""), f.area(ui, can, &format!("{name}: words"), 2000, s(x, "body"), ""));
                f.moved(ui, &x["version"], name);
                let label = format!("Save {name}");
                if main_button(ui, can, &label, &label) && c.act(|d| reword(d, id, &title, &body, &since)) { f.clear(); }
            });
            let label = format!("Retire {name}");
            if button(ui, can, &label, &label) { c.act(|d| retire(d, id, &x["version"], true)); }
        }); }
        fold(ui, "write", "Write an instruction", v.on.is_empty(), |ui| {
            let f = &mut self.new;
            let to = f.pick(ui, can, "Instruction is for", &options(SCOPES.iter().map(|k| (k, scope(k)))), "colony");
            let owner = if to == "colony" { String::new() } else { let o = v.owners.of(&to); if o.is_empty() { quiet(ui, format!("There is no {to} yet.")); } f.pick(ui, can, "Instruction owner", o, "") };
            let k = f.pick(ui, can, "Instruction kind", &options(KINDS.iter().filter(|k| **k != "correction").map(|k| (k, kind(k)))), "instruction");
            let (title, body) = (f.line(ui, can, "New instruction title", 120, "", ""), f.area(ui, can, "New instruction words", 2000, "", ""));
            if main_button(ui, can, "Save instruction", "Save instruction") && c.act(|d| add(d, &to, &owner, &k, &title, &body)) { f.clear(); }
        });
        heading(ui, &format!("Corrections from reviews ({})", v.asks.len()));
        quiet(ui, "Corrections you wrote in a personnel file. One press makes it a standing instruction for that agent.");
        for x in &v.asks { card(ui, |ui| {
            ui.strong(s(x, "agentName"));
            ui.label(s(x, "note"));
            let label = &v.heard[s(x, "reviewId")];
            if main_button(ui, can, label, label) { c.act(|d| from_review(d, s(x, "reviewId"), s(x, "agentName"))); }
        }); }
        if !v.retired.is_empty() { fold(ui, "retired", format!("Retired instructions ({})", v.retired.len()), false, |ui| for x in &v.retired { card(ui, |ui| {
            ui.strong(s(x, "title"));
            quiet(ui, format!("{} · for {} · given to {} task(s)", kind(s(x, "kind")), whom(x), n(x, "uses")));
            ui.label(s(x, "body"));
            outcomes(ui, c.desk.harness(), x, c.desk.stamp, self.outcome_reports.entry(s(x, "id").into()).or_default());
            let label = format!("Switch on {}", v.names[s(x, "id")]);
            if button(ui, can, &label, &label) { c.act(|d| retire(d, s(x, "id"), &x["version"], false)); }
        }); }); }
        ui.horizontal_wrapped(|ui| for (label, id) in [("HR Department", "hr"), ("Memory Archive", "memory")] { c.door(ui, label, id); });
    }
}
