//! World Directory: worlds are separate, each with its own projects and receipts.
//! Counterpart of `src/ui/worlds-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::Res;

pub fn create(d: &mut Desk, name: &str) -> Res<String> { Ok(format!("Created {} (paused). Use Current world to enter it.", d.create_world(name)?)) }
pub fn archive(d: &mut Desk, id: &str, label: &str) -> Res<String> { d.archive_world(id)?; Ok(format!("Archived {label}. Its files and jobs are preserved.")) }
pub fn restore(d: &mut Desk, id: &str, label: &str) -> Res<String> { d.restore_world(id)?; Ok(format!("Restored {label}. It stays paused until you resume it.")) }
pub fn stop_all(d: &mut Desk) -> Res<String> { d.stop_all_worlds()?; Ok("All worlds paused. Queued jobs remain queued until resumed or their window closes.".into()) }

#[derive(Default)]
pub struct Worlds { name: String, inbox: super::sealed::Inbox }
impl Tool for Worlds {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let all = c.desk.worlds().worlds().to_vec();
        let open = options(all.iter().filter(|w| !w.archived).map(|w| (&w.id, format!("{}{}", w.label, if w.legacy { " (original)" } else { "" }))));
        let now = c.desk.world().to_owned();
        // Looking into another world of a copy changes nothing, so it is allowed there too.
        if let Some(id) = pick(ui, true, "Current world", &open, &now) { *c.say = match c.desk.enter(&id) { Ok(()) => "Switched worlds.".into(), Err(e) => e.0 }; }
        let paused = c.desk.paused().unwrap_or(false);
        ui.label(if paused { "This world is paused: nothing starts in it until you resume it." } else { "This world is running: agents and checks may start when you ask for them." });
        if button(ui, can, if paused { "Resume this world" } else { "Pause this world" }, if paused { "Resume this world" } else { "Pause this world" }) { c.act(|d| d.pause(!paused).map(|()| if paused { "Dispatch resumed." } else { "Dispatch stopped. Agents were asked to stop." }.into())); }
        line(ui, can, "New world name", &mut self.name, 48, "New world name");
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Create world", "Create world") { let x = self.name.clone(); if c.act(|d| create(d, &x)) { self.name.clear(); } }
            if button(ui, can, "Stop all worlds", "Stop all worlds") { c.act(stop_all); }
        });
        quiet(ui, "Worlds have separate projects and receipts. Switching worlds does not cancel scheduled work, but agents only work in the world that is open. New worlds start paused.");
        if all.len() > 1 { heading(ui, "World archive"); }
        for w in all.iter().filter(|w| !w.legacy) {
            ui.horizontal_wrapped(|ui| {
                ui.label(format!("{}{}", w.label, if w.archived { " (archived)" } else { "" }));
                let word = if w.archived { "Restore" } else { "Archive" };
                if button(ui, can, word, &format!("{word} {}", w.label)) { c.act(|d| if w.archived { restore(d, &w.id, &w.label) } else { archive(d, &w.id, &w.label) }); }
            });
        }
        self.inbox.draw(ui, c);
    }
}
