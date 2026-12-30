//! Layout Studio: the furniture of the four housing alcoves. Counterpart of `src/ui/layout-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{Res, Value};

const FURNITURE: [(&str, &str); 5] = [("empty", "Empty"), ("sofa", "Settee"), ("plant", "Fern"), ("terminal", "CRT terminal"), ("lamp", "Reading lamp")];
const SLOTS: [(&str, &str); 4] = [("a", "Entry alcove A"), ("b", "Lounge alcove B"), ("c", "Window alcove C"), ("d", "Back room alcove D")];

pub fn set(d: &mut Desk, slot: &str, what: &str) -> Res<String> { d.may()?; d.stores().layout.set(&slot.into(), &what.into())?; Ok(format!("Alcove {} saved.", slot.to_uppercase())) }
pub fn seed(d: &mut Desk, seed: &str) -> Res<String> { d.may()?; d.stores().layout.seed(&seed.into())?; Ok("Seed applied. The furniture of all four alcoves was replaced.".into()) }
pub fn undo(d: &mut Desk) -> Res<String> { d.may()?; d.stores().layout.undo()?; Ok("The last layout change was undone.".into()) }
pub fn import(d: &mut Desk, text: &str) -> Res<String> { d.may()?; d.stores().layout.import(&text.into())?; Ok("The layout was imported.".into()) }

#[derive(Default)]
pub struct Studio { kept: Kept<Value>, chosen: [Option<String>; 4], seed: Option<String>, text: String }
impl Tool for Studio {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "Four local housing alcoves. Furniture appears on the mall map; it never blocks the hallway.");
        let v = match self.kept.get(c.desk.stamp, || c.desk.stores().layout.state()) { Ok(v) => v, Err(e) => { ui.label(format!("The local housing layout could not load. {e}")); return; } };
        ui.label(format!("Current seed: {}", s(v, "seed")));
        heading(ui, "Furniture");
        for (i, (slot, name)) in SLOTS.iter().enumerate() {
            let saved = s(&v["rooms"], slot);
            let now = self.chosen[i].clone().unwrap_or_else(|| saved.into());
            if let Some(x) = pick(ui, can, name, &options(FURNITURE), &now) { self.chosen[i] = Some(x); }
            ui.horizontal(|ui| {
                if button(ui, can, &format!("Save {}", slot.to_uppercase()), &format!("Save {name}")) && c.act(|d| set(d, slot, &now)) { self.chosen[i] = None; }
                if self.chosen[i].as_ref().is_some_and(|x| x != saved) { quiet(ui, "Not saved yet."); }
            });
        }
        card(ui, |ui| {
            ui.strong("Seeded furnishing");
            let text = self.seed.get_or_insert_with(|| s(v, "seed").into());
            line(ui, can, "Layout seed", text, 32, "");
            quiet(ui, "The same seed recreates the same furniture. Applying a seed replaces all four slots.");
            let text = text.clone();
            ui.horizontal_wrapped(|ui| {
                if button(ui, can, "Apply seed and replace furniture", "Apply seed and replace furniture") && c.act(|d| seed(d, &text)) { self.chosen = Default::default(); }
                if button(ui, can && v["canUndo"] == true, "Undo layout change", "Undo layout change") && c.act(undo) { self.chosen = Default::default(); self.seed = None; }
            });
        });
        egui::CollapsingHeader::new("Export or import layout").show(ui, |ui| {
            quiet(ui, "Layouts are text only. This does not read or write a checkout or upload anything.");
            paragraph(ui, true, "Housing layout JSON", &mut self.text, 2048, "Paste an exported housing layout here…", 6);
            ui.horizontal_wrapped(|ui| {
                if ui.button("Show export JSON").clicked() { match c.desk.stores().layout.export() { Ok(t) => self.text = t, Err(e) => *c.say = e.0 } }
                if button(ui, can, "Import and replace layout", "Import and replace layout") { let t = self.text.clone(); if c.act(|d| import(d, &t)) { self.chosen = Default::default(); self.seed = None; } }
            });
        });
    }
}
