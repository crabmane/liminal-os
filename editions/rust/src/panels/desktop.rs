//! The station desktop: a launcher for the tools that are really here. It is not a second runtime or a
//! file manager. Only the ids of the directory can be pinned; no shortcut may carry a command, an
//! address or a permission. Counterpart of `src/ui/desktop-panel.mjs`; its classic desktop, which is a
//! picture of one, has not been moved.
use super::parts::*;
use super::{has, known, settings, Ctx, Tool};
use crate::theme::shade as ink;
use crate::session::Desk;
use eframe::egui::{self, RichText, Ui};
use liminal_base::{fail, json, Res, Value};
use liminal_city::PANELS;
use liminal_core::display::{self, DESKTOP_APP_IDS};

/// Every application by its group, with one true sentence about it, as in `src/ui/panels.mjs`.
const GROUPS: [(&str, &[(&str, &str)]); 5] = [
    ("Work", &[
        ("command", "Review agents, queue tasks and approve exact writes."),
        ("office", "An assigned employee’s recorded work, budget and reports."),
        ("automation", "Manage real agent workflows and schedules."),
        ("workflows", "Open the existing sample workflow stockroom."),
        ("graphs", "Build and inspect the existing workflow graph."),
        ("lab", "Repositories, check evidence and local development tools."),
        ("approvals", "Approve or deny what waits for you, and see what was decided."),
    ]),
    ("Business", &[
        ("hq", "Record your organization’s objectives, products and policies. Nothing here starts work."),
        ("planning", "Break objectives into steps that become real agent tasks when you start them."),
        ("crm", "Your own record of contacts. Nothing here sends them anything."),
        ("campaigns", "Plan campaigns and approve wording. Nothing here publishes."),
        ("web", "Build a website from files, check it, and approve exactly what you looked at. Nothing here is put online."),
        ("studio", "Write scripts, storyboards and subtitles, and keep image, video and audio files with their approvals. Nothing here is published."),
        ("ledger", "Your own record of money in and out. Nothing here pays or charges."),
        ("treasury", "Recorded model token use and your limits that pause work. No money amounts."),
    ]),
    ("Knowledge & people", &[
        ("memory", "Search saved memory and inspect its source and versions."),
        ("library", "Keep the documents your agents may read, shelf by shelf."),
        ("academy", "Write standing instructions later tasks are given to read. No model is trained."),
        ("research", "Run the existing synthetic colony experiments (simulation)."),
        ("models", "Choose each agent’s model and fallbacks, and check they can be reached."),
        ("hr", "Recruit and manage employee records."),
        ("staff", "Manage the station’s staff and recorded sessions."),
        ("crew", "Manage pairings and view fictional off-duty life."),
        ("chat", "Talk with a crew member through a model you approve for each message."),
    ]),
    ("System", &[
        ("station", "Quests, focus, commands, activity, hours and notices from recorded events."),
        ("server", "Inspect this device’s real resource readings."),
        ("comms", "Let an outside AI program read what you choose, and see what it suggests. Nothing it suggests happens until you approve it."),
        ("market", "Review and manage the existing plugin catalog."),
        ("relay", "Review worker machines and their connection scope."),
        ("scout", "Inspect context, budgets, skills and monitors. Nothing here is saved."),
        ("settings", "Dream Radio, display, accessibility and presence settings."),
        ("maintenance", "See how this world and this computer are doing, and repair."),
        ("timemachine", "Make, check and bring back this app’s own copies of this world."),
        ("security", "See who may do what, what was connected to, and look for secrets in a project."),
    ]),
    ("Places & fiction", &[
        ("home", "Your own private room, in 2D or 3D, with a PC to reach your agents."),
        ("city", "Walk or manage the city view of this app. Scenery is labelled."),
        ("worlds", "Manage and switch local worlds."),
        ("layout", "Fit out rooms within the current local floor."),
        ("ecosystem", "Open the existing ecosystem and integration tools."),
        ("colony", "Inspect colony resources and routines (simulation)."),
        ("case", "Read and investigate the optional fictional mystery."),
    ]),
];

fn pins(d: &Desk) -> Vec<String> { list(&display::load(&d.root), "desktopPins").iter().map(word).collect() }
/// Pins an application, or takes its pin away. The saved list is the one that counts.
pub fn pin(d: &mut Desk, id: &str) -> Res<String> {
    d.may()?;
    if !DESKTOP_APP_IDS.contains(&id) { fail!("Only an application of this desktop can be pinned."); }
    let mut next = pins(d);
    if next.iter().any(|x| x == id) { next.retain(|x| x != id); } else { next.push(id.into()); }
    let saved: Value = settings::change(d, &json!({ "desktopPins": next })).map_err(|_| liminal_base::Fail::new("Pins could not be saved. Your previous pins are unchanged here; all apps are still available."))?;
    if saved["desktopPins"] != json!(next) { fail!("Pins could not be saved. Your previous pins are unchanged here; all apps are still available."); }
    Ok("Pinned applications saved on this device.".into())
}
#[derive(Default)]
pub struct Launcher { kept: Kept<Vec<String>>, only: bool }
impl Tool for Launcher {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let Ok(pinned) = self.kept.get(c.desk.stamp, || Ok(pins(c.desk))) else { return };
        ui.label(RichText::new("START / LOCAL APPLICATIONS").monospace());
        quiet(ui, "Open the same real software available in the colony rooms. Opening an app never starts a task, grants permission, connects a worker or changes a world.");
        quiet(ui, "Pins are local display preferences shared by this device’s worlds. Fictional and synthetic features are labelled.");
        let label = if self.only { "Show all applications" } else { "Show pinned only" };
        if button(ui, true, label, label) { self.only = !self.only; }
        if self.only && pinned.is_empty() { quiet(ui, "No pinned applications. Show all to pin an application."); }
        for (group, apps) in GROUPS {
            let shown: Vec<_> = apps.iter().filter(|a| !self.only || pinned.iter().any(|p| p == a.0)).collect();
            if shown.is_empty() { continue; }
            heading(ui, group);
            for (id, about) in shown { card(ui, |ui| {
                let (name, here, on) = (known(id).unwrap_or(id), has(id), pinned.iter().any(|p| p == id));
                ui.horizontal(|ui| {
                    ui.label(RichText::new(PANELS.iter().find(|p| p.0 == *id).map_or("", |p| p.1)).monospace().size(12.0).color(ink(0xffc999)));
                    if button(ui, here, name, name) { *c.open = Some((*id).into()); }
                    let r = ui.add_enabled(can, egui::Button::new(if on { "Pinned" } else { "Pin" }).selected(on));
                    r.widget_info(|| egui::WidgetInfo::selected(egui::Role::Button, can, on, format!("Pin {name}{}", if on { ", pinned" } else { "" })));
                    if r.clicked() { c.act(|d| pin(d, id)); }
                });
                quiet(ui, *about);
                if !here { quiet(ui, "Not in the native edition yet. It still works in the desktop edition."); }
            }); }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_application_of_the_desktop_is_here_once_in_its_group_and_in_its_own_words() {
        let listed: Vec<&str> = GROUPS.iter().flat_map(|g| g.1.iter().map(|a| a.0)).collect();
        assert_eq!(listed, DESKTOP_APP_IDS);
        let source = include_str!("../../../../src/ui/panels.mjs");
        for (group, apps) in GROUPS {
            assert!(source.contains(&format!("'{group}'")), "{group}");
            for (id, about) in apps { assert!(source.lines().any(|l| l.contains(&format!("['{id}', ")) && l.contains(&format!("'{about}'"))), "{id}"); }
        }
    }
}
