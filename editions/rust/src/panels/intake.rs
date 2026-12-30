//! A traveler of the Godot edition, taken in from its exported crew file. The file is read once and
//! held here; what is chosen is an ID from it, never a name or an ID of one's own. Only the ID and the
//! name come along. Counterparts: the intake of `src/ui/command-panel.mjs` and `harnessIdentityOpen`,
//! `Held`, `Import` and `Close` in `src/harness/desktop.js`; the crew file that is written here is
//! `agent export` of the harness command line there.
use super::command::{provider, Choice};
use super::parts::*;
use super::{shared, Ctx};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, js, json, Res, Value};
use liminal_harness::identity::{read_crew_file, read_godot_card};
use liminal_harness::index::Agent;
use std::path::Path;

/// The crew file that is held. It is put away with the page's world.
pub struct Held { pub file: String, exported: String, rows: Vec<Value> }
pub fn open(d: &mut Desk, path: &str) -> Res<Held> {
    d.may()?;
    let at = Path::new(path.trim());
    let Some(name) = at.file_name().filter(|_| at.is_absolute()) else { fail!("Choose a crew file: type its whole path, from the top folder down to its name.") };
    let label = name.to_string_lossy().into_owned();
    let card = read_godot_card(&read_crew_file(at, &label)?)?;
    Ok(Held { file: label, exported: card.exported_at, rows: card.identities })
}
/// Each traveler of the file and why this world would not take them in, or nothing.
pub fn review(d: &Desk, h: &Held) -> Res<Vec<(Value, Option<String>)>> { h.rows.iter().map(|r| Ok((r.clone(), d.harness().identity_refusal(r)?))).collect() }
pub fn found(h: &Held, all: &[(Value, Option<String>)]) -> String {
    let (n, free) = (all.len(), all.iter().filter(|x| x.1.is_none()).count());
    format!("{} holds {}. {}", h.file, plural(n as i64, "traveler", "travelers"), if free == n { if n == 1 { "They can be taken in.".into() } else { "All of them can be taken in.".into() } } else { format!("{free} of them can be taken in.") })
}
pub fn take(d: &mut Desk, h: &Held, id: &str, profession: &str, x: &Choice) -> Res<Agent> {
    d.may()?;
    let Some(row) = h.rows.iter().find(|r| r["id"] == id) else { fail!("That traveler is not in the chosen crew file.") };
    d.harness().adopt_identity(row, &json!({ "profession": profession, "provider": provider(x)? }))
}
/// Writes who is on staff to a new file: IDs, names and professions, nothing else.
pub fn export(d: &mut Desk, path: &str) -> Res<String> {
    d.may()?;
    let card = d.harness().identity_card(None)?;
    shared::save(path, js::pretty(&card, 2), "write the crew file")?;
    Ok(format!("Exported {}. Identity only: no provider, permissions, memory or task history.", plural(list(&card, "identities").len() as i64, "identity", "identities")))
}

#[derive(Default)]
pub struct Intake { path: String, out: String, held: Option<Held>, chosen: String, profession: String, on: Choice, kept: Kept<Vec<(Value, Option<String>)>> }
impl Intake {
    /// `jobs` are the professions there are. Answers who was taken in, and whether models are to be looked for.
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, jobs: &[(String, String)], installed: &[String], asking: bool) -> (Option<String>, bool) {
        let (can, mut came, mut find, mut away) = (c.can(), None, false, false);
        quiet(ui, "Name a crew file exported by the Godot edition. Only each traveler’s ID and name are read. No permissions, memory or history come with them, and the file is not changed.");
        let Some(h) = &self.held else {
            line(ui, can, "Godot crew file", &mut self.path, 1000, "the whole path");
            if button(ui, can && !self.path.trim().is_empty(), "Read the crew file", "Read the Godot crew file") {
                self.kept.forget();
                match open(c.desk, &self.path).and_then(|h| { let all = review(c.desk, &h)?; Ok((found(&h, &all), h)) }) { Ok((t, h)) => { *c.say = t; self.held = Some(h); } Err(e) => *c.say = e.0 }
            }
            return (None, false);
        };
        let all = match self.kept.get(c.desk.stamp, || review(c.desk, h)) { Ok(a) => a, Err(e) => { ui.label(&e.0); return (None, false); } };
        let free: Vec<&Value> = all.iter().filter(|x| x.1.is_none()).map(|x| &x.0).collect();
        if !free.iter().any(|r| r["id"] == *self.chosen) { self.chosen = free.first().map_or(String::new(), |r| s(r, "id").into()); }
        ui.label(format!("Holding {}, exported {}.", h.file, h.exported));
        for (r, why) in all { ui.label(format!("• {} · ID {} · {}", s(r, "name"), s(r, "id"), why.as_deref().unwrap_or("Can be taken in."))); }
        if let Some(r) = free.iter().find(|r| r["id"] == *self.chosen) {
            let name = s(r, "name");
            if let Some(x) = pick(ui, can, "Traveler to take in", &free.iter().map(|r| (s(r, "id").to_owned(), s(r, "name").to_owned())).collect::<Vec<_>>(), &self.chosen.clone()) { self.chosen = x; }
            if !jobs.iter().any(|j| j.0 == self.profession) { self.profession = jobs.first().map_or(String::new(), |j| j.0.clone()); }
            if let Some(x) = pick(ui, can, "Traveler profession", jobs, &self.profession) { self.profession = x; }
            find = super::command::model_row(ui, can, "Traveler", &mut self.on, installed, asking);
            let label = format!("Take in {name}");
            if main_button(ui, can, &label, &label) {
                let (id, profession, on) = (s(r, "id"), &self.profession, &self.on);
                c.act(|d| {
                    let a = take(d, h, id, profession, on)?;
                    let said = format!("Took in {} from the Godot edition as {}, using {}. Same ID: {}. Identity only: no permissions, memory or history came with them.", a.name, a.profession, a.provider_label, a.id);
                    came = Some(a.id);
                    Ok(said)
                });
            }
        } else { ui.label("No traveler in this file can be taken in here."); }
        if button(ui, true, "Put the crew file away", "Put the crew file away") { away = true; *c.say = "The crew file was put away. Nothing in it was changed.".into(); }
        if away { self.held = None; self.chosen.clear(); }
        (came, find)
    }
    pub fn export(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        quiet(ui, "Writes the ID, name and profession of everyone on staff to a new file that the Godot edition can read. Nothing else goes in it.");
        line(ui, c.can(), "New crew file", &mut self.out, 1000, "the whole path, with a new name");
        if button(ui, c.can() && !self.out.trim().is_empty(), "Write the crew file", "Write the crew file") { let p = self.out.clone(); if c.act(|d| export(d, &p)) { self.out.clear(); } }
    }
}
