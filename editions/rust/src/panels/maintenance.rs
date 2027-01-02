//! Maintenance: how this world and this computer are doing, the repairs on offer, and the way to the
//! backups. "Not checked" is written out, never drawn as healthy. Counterpart of
//! `src/ui/maintenance-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::health;
use eframe::egui::Ui;
use liminal_base::Value;

fn state(k: &str) -> &'static str { match k { "good" => "✔ Good", "attention" => "! Needs attention", "bad" => "✖ Bad", _ => "? Not checked" } }

#[derive(Default)]
pub struct Maintenance { kept: Kept<Value>, confirming: Option<&'static str>, path: String, preview: Option<health::ReportPreview> }
impl Tool for Maintenance {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        if let Some(r) = health::finished(c.desk) { self.kept.forget(); if let Err(e) = r { *c.say = e.0; } else if c.say.is_empty() || *c.say == "Checking…" { *c.say = "Checks finished.".into(); } }
        let out = health::running(c.desk);
        if out { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        let can = c.can() && !out;
        let Ok(v) = self.kept.get(c.desk.stamp, || Ok(health::state(c.desk))) else { return };
        heading(ui, "Health");
        let last = &v["last"];
        ui.label(if last.is_null() { "Overall: ? Not checked yet.".into() } else { format!("Overall: {}. Checked {}.", state(s(last, "overall")), when(&c.desk.clock, n(last, "at"))) });
        for x in list(last, "checks") { card(ui, |ui| {
            ui.strong(format!("{}: {}", s(x, "label"), state(s(x, "state"))));
            ui.label(s(x, "line"));
            if let Some(t) = x["detail"].as_str() { quiet(ui, t); }
            let Some((id, name, what)) = health::REPAIRS.iter().find(|r| x["repair"] == r.0) else { return };
            if self.confirming != Some(id) { if button(ui, can, &format!("{name}…"), &format!("{name}…")) { self.confirming = Some(id); } return; }
            ui.label(*what);
            ui.horizontal_wrapped(|ui| {
                let label = format!("Confirm: {name}");
                if main_button(ui, can, &label, &label) { self.confirming = None; c.act(|d| health::repair(d, id)); }
                if ui.button("Cancel the repair").clicked() { self.confirming = None; }
            });
        }); }
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, can, "Check again", "Check again") { c.act(|d| health::run(d, false)); }
            if button(ui, can, "Check everything, also large databases", "Check everything, also large databases") { c.act(|d| health::run(d, true)); }
        });
        quiet(ui, "A check reads only, and asks Ollama on this computer whether it is there. Checks start when you ask for them; this edition does not run one by itself.");
        if self.preview.as_ref().is_some_and(|p| !p.current(c.desk)) { self.preview = None; self.path.clear(); *c.say = "The report changed. Preview it again before saving.".into(); }
        if button(ui, can, "Preview diagnostic report", "Preview diagnostic report") {
            self.preview = None;
            self.path.clear();
            match health::preview_report(c.desk) {
                Ok(p) => self.preview = Some(p),
                Err(e) => *c.say = e.0,
            }
        }
        if let Some(p) = &self.preview {
            quiet(ui, "Review the exact report before saving. A changed report needs a new preview.");
            exact(ui, p.text());
            line(ui, can, "New diagnostic report file", &mut self.path, 1000, "/home/you/liminal-report.md");
            let save = button(ui, can && !self.path.trim().is_empty(), "Save this report…", "Save this report…");
            let close = ui.button("Close report preview").clicked();
            if save {
                let reviewed = self.preview.take();
                let path = std::mem::take(&mut self.path);
                c.act(|d| health::save_report(d, &path, reviewed));
            } else if close { self.preview = None; self.path.clear(); }
        }
        quiet(ui, "The report is intended to contain counts, choices and check results, with sensitive values redacted. Review it before sharing. Saving sends it nowhere.");
        heading(ui, "History");
        if v["historyDamaged"] == true { ui.label("The saved history is damaged and is left as it is. Set it aside to start a new one."); }
        else if list(v, "history").is_empty() { quiet(ui, "Nothing recorded yet."); }
        for e in list(v, "history") { ui.label(format!("• {} · {} · {}", when(&c.desk.clock, n(e, "at")), s(e, "kind"), s(e, "line"))); }
        heading(ui, "Backup");
        ui.label("Backups of this world are made, checked and brought back in Time Machine.");
        c.door(ui, "Open Time Machine", "timemachine");
    }
    fn left(&mut self) { self.preview = None; self.path.clear(); self.confirming = None; }
}
