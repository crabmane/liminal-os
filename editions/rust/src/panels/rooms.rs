//! The rooms of the mall with something to do in them: claim a sample, run its check, choose a guide
//! and read the receipt. Counterpart of the room panels in `src/ui/app.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, js, Fail, Res, Value};

fn event(k: &str) -> &str {
    match k { "storefront.claimed" => "Storefront claimed", "check.review" => "Patch verified", "check.choice" => "Waiting for a guide choice", "check.blocked" => "Check blocked", "dispatch.paused" => "Dispatch stopped", "dispatch.resumed" => "Dispatch resumed",
        "night.finished" => "Night Shift receipt ready", "night.missed" => "Night Shift window closed", "night.blocked" => "Night Shift blocked", k => k }
}
fn status(s: &str) -> &str { match s { "choice" => "Needs your choice", "blocked" => "Blocked", "review" => "Patch ready for review", s => s } }
fn mode(m: &str) -> &'static str { match m { "workflow-graph" => "Workflow Graph · offline check", "workflow-offline" => "Workflow · offline check", "scripted-offline" => "Offline rehearsal", "scheduled-offline" => "Night Shift · offline check", "local-ollama" => "Local Ollama", "local-model-attempt" => "Local model unavailable", _ => "Offline check" } }

pub fn claim(d: &mut Desk, kind: &str) -> Res<String> {
    d.may()?;
    let p = d.mall()?.claim(kind)?;
    d.project = p["id"].as_str().map(str::to_owned);
    Ok(match kind { "two" => "Two-guide storefront claimed.", "varied" => "Directory Workshop claimed.", _ => "Storefront claimed." }.into())
}
/// A sample of a copy that was brought in has its records but not its files.
fn present(d: &mut Desk, project: &str) -> Res<()> {
    d.mall()?.project(project)?;
    let folder = d.stores().folder.join(project);
    if !folder.join("README.md").exists() { fail!("The files of this sample did not come in with the copy, so it cannot be checked here. Claim a new sample to run a check."); }
    Ok(())
}
pub fn run(d: &mut Desk) -> Res<i64> {
    d.may()?;
    d.not_when_safe()?;
    let Some(p) = d.project.clone() else { fail!("Claim a sample storefront first.") };
    present(d, &p)?;
    id_of(&d.mall()?.run(&p, true, None, None)?)
}
pub fn choose(d: &mut Desk, receipt: i64, guide: &str) -> Res<i64> {
    d.may()?;
    d.not_when_safe()?;
    let of = d.mall()?.receipt(receipt)?;
    let p = of["project"].as_str().unwrap_or("").to_owned();
    present(d, &p)?;
    id_of(&d.mall()?.run(&p, true, Some(receipt), Some(guide))?)
}
fn id_of(r: &liminal_base::Map<String, Value>) -> Res<i64> { r["id"].as_i64().ok_or_else(|| Fail::new("The receipt was not saved.")) }

pub enum Room { Atrium, Shop, Arcade, Outbox { open: Option<i64>, kept: Kept<Value>, seal: super::sealed::Source } }
impl Room { pub fn outbox() -> Self { Self::Outbox { open: None, kept: Kept::default(), seal: Default::default() } } }
fn check_line(ui: &mut Ui, state: &str, what: &str) { ui.label(format!("{state}: {what}")); }
fn evidence(ui: &mut Ui, label: &str, links: &Value) {
    ui.strong(label);
    let all = links.as_array().map_or(&[][..], Vec::as_slice);
    if all.is_empty() { quiet(ui, "No link evidence."); }
    for l in all { ui.label(format!("README.md:{} → {}: {}", n(l, "line"), s(l, "target"), if l["exists"] == true { "found" } else { "missing" })); }
}
impl Tool for Room {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let sum = match c.desk.mall().and_then(|m| m.summary()) { Ok(v) => v, Err(e) => { ui.label(format!("This world’s records could not be read. {e}")); return; } };
        let (projects, receipts, paused) = (list(&sum, "projects"), list(&sum, "receipts"), sum["paused"] == true);
        let shop = |id: &str| projects.iter().find(|p| s(p, "id") == id).map_or("Sample project", |p| s(p, "label"));
        let stopped = "Dispatch is stopped, so agents wait until you resume it.";
        match self {
            Room::Atrium => {
                ui.label("The night cycle is on and the directory kiosk is lit. Claim a disposable storefront, put the test bench to work on a real documentation check, and collect the receipt at Customer Service.");
                c.door(ui, "Visit storefront", "shop");
                heading(ui, "Local workspace");
                card(ui, |ui| { ui.label(format!("{} sample storefront(s) · {} check receipt(s)", projects.len(), receipts.len())); quiet(ui, if paused { format!("{stopped} Existing receipts are still readable.") } else { "Checks run only with your approval.".into() }); });
                let events = list(&sum, "events");
                if !events.is_empty() { heading(ui, "Latest recorded activity"); }
                for e in events.iter().take(5) { ui.label(event(s(e, "kind"))); }
                heading(ui, "Station tools");
                ui.horizontal_wrapped(|ui| for (id, _, name, _) in liminal_city::PANELS { if super::has(id) { c.door(ui, name, id); } });
            }
            Room::Shop => {
                ui.label("Open a disposable shop. The sample is stored locally, separate from your repositories.");
                for (kind, label) in [("single", "Claim sample"), ("two", "Claim two-guide sample"), ("varied", "Claim varied sample")] { if button(ui, can, label, label) { c.act(|d| claim(d, kind)); } }
                if !projects.is_empty() {
                    let alike = names(projects.iter().map(|p| (s(p, "id"), s(p, "label"))));
                    heading(ui, "Current project");
                    let all = options(projects.iter().map(|p| (s(p, "id"), format!("{} ({})", alike[s(p, "id")], s(p, "mode")))));
                    if let Some(x) = pick(ui, true, "Current project", &all, c.desk.project.clone().as_deref().unwrap_or("")) { c.desk.project = Some(x); c.desk.touched(); }
                    ui.horizontal_wrapped(|ui| { c.door(ui, "Go to Arcade QA", "arcade"); c.door(ui, "Open Staff Tower", "staff"); });
                }
            }
            Room::Arcade => {
                ui.label("Before dispatch, review the scope. This is a deterministic offline check, not an AI run.");
                for x in ["Check the original documentation link", "Draft the fix without touching the original", "Verify the proposed link", "Leave the diff at Customer Service"] { check_line(ui, "To do", x); }
                let Some(p) = c.desk.project.clone() else { ui.label("Claim a sample storefront first."); c.door(ui, "Go to Storefront", "shop"); return };
                card(ui, |ui| { ui.strong(shop(&p)); ui.label("Read only README.md and docs/*.md in the sample. Check the original, test an in-memory draft and record the evidence. No shell, network, model, writes to the sample or merges."); quiet(ui, "Cloud limit: $0. No schedule."); });
                if main_button(ui, can && !paused, "Approve and run local check", "Approve and run local check") && c.act(|d| run(d).map(|r| format!("Receipt #{r} saved. It is at Customer Service."))) { *c.open = Some("outbox".into()); }
                if paused { quiet(ui, format!("{stopped} No check can run until then.")); if button(ui, can, "Resume dispatch", "Resume dispatch") { c.act(|d| d.pause(false).map(|()| "Dispatch resumed.".into())); } }
                quiet(ui, "Local models and Night Shift have not been moved into the native edition yet.");
            }
            Room::Outbox { open, kept, seal } => {
                quiet(ui, "Outbox receipts are local and persist after closing the app.");
                if receipts.is_empty() { ui.label("The Outbox is empty."); c.door(ui, "Go to Arcade QA", "arcade"); return; }
                let all = options(receipts.iter().map(|r| (n(r, "id").to_string(), format!("#{} · {}", n(r, "id"), status(s(r, "status"))))));
                if !receipts.iter().any(|r| Some(n(r, "id")) == *open) { *open = None; }
                let id = open.unwrap_or(n(&receipts[0], "id")); // the latest, until another is chosen
                if let Some(x) = pick(ui, true, "Saved receipts", &all, &id.to_string()) { *open = x.parse().ok(); kept.forget(); return; }
                let r = match kept.get(c.desk.stamp ^ (id as u64) << 32, || c.desk.mall()?.receipt(id).map(Value::Object)) { Ok(r) => r.clone(), Err(e) => { ui.label(&e.0); return; } };
                let r = &r;
                heading(ui, status(s(r, "status")));
                quiet(ui, format!("#{id} · {} · {} · {} ms · $0 cloud", shop(s(r, "project")), when(&c.desk.clock, n(r, "created")), js::stringify(&r["elapsedMs"])));
                let (before, after) = (list(r, "before"), list(r, "after"));
                check_line(ui, if before.iter().any(|x| x["exists"] != true) { "Done" } else { "Not done" }, "Broken link found");
                check_line(ui, if r["patch"].is_string() { "Done" } else if r["status"] == "choice" { "Waiting for you" } else { "Not done" }, "Patch prepared");
                check_line(ui, if !after.is_empty() && after.iter().all(|x| x["exists"] == true) { "Done" } else { "Not done" }, "Draft link verified");
                check_line(ui, "Done", "Receipt saved");
                evidence(ui, "Original check", &r["before"]);
                quiet(ui, mode(s(r, "mode")));
                if let Some(t) = r["note"].as_str() { ui.label(t); }
                if r["model"].is_object() { quiet(ui, format!("{} · recorded by the desktop edition", s(&r["model"], "model"))); }
                if r["after"].is_array() { evidence(ui, "Draft check", &r["after"]); }
                if r["status"] == "choice" {
                    let follow = receipts.iter().find(|x| x["parent"].as_i64() == Some(id)).map(|x| n(x, "id"));
                    ui.label(if follow.is_some() { "A guide choice is already on file." } else { "More than one guide fits. No patch was prepared. Choose the intended target." });
                    if let Some(f) = follow { if ui.button(format!("Open follow-up receipt #{f}")).clicked() { *open = Some(f); } }
                    else { for g in list(r, "candidates").iter().filter_map(Value::as_str) { if button(ui, can && !paused, &format!("Use {g}"), &format!("Use {g} for receipt #{id}")) { let mut next = None; if c.act(|d| { let x = choose(d, id, g)?; next = Some(x); Ok(format!("Receipt #{x} saved.")) }) { *open = next; } } } }
                    if paused { quiet(ui, stopped); }
                }
                if r["status"] == "blocked" { ui.label("Expected one missing link and a matching start guide. No patch was prepared."); }
                if let Some(p) = r["patch"].as_str() {
                    ui.label("The proposed copy passed. The original files were not changed.");
                    exact(ui, p);
                    if ui.button("Copy patch").clicked() { ui.ctx().copy_text(p.to_owned()); *c.say = "Patch copied.".into(); }
                    if r["worktree"].is_object() { quiet(ui, "Checked in a disposable Git worktree by the desktop edition."); }
                    seal.draw(ui, c, r);
                    quiet(ui, "Exporting the patch to a file, cross-world summaries, the MCP check and the Git worktree check have not been moved into the native edition yet.");
                }
            }
        }
    }
}
