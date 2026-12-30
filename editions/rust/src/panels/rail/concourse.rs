//! The Service Concourse of Platform 13 (concourse.gd and its page in station.gd): a proposed place to
//! walk, not canon. Walking and reading save nothing, start no case and need no train.
//! Simplified: the walker steps at once instead of walking the way tile by tile.
use super::*;
use crate::{rail_art, rail_concourse};
use eframe::egui::{self, vec2, Key, Sense};
use liminal_worlds::concourse::{Cell, Concourse as Place, NOTE};
use liminal_worlds::atlas::Atlas;

const STEPS: [(&str, Key, Cell); 4] = [("North", Key::ArrowUp, (0, -1)), ("East", Key::ArrowRight, (1, 0)), ("South", Key::ArrowDown, (0, 1)), ("West", Key::ArrowLeft, (-1, 0))];
#[derive(Default)]
pub struct Concourse { place: Place, atlas: Atlas, heard: Vec<String> }
impl Concourse {
    fn go(&mut self, to: Cell) { if !self.place.path(to).is_empty() { self.place.tile = to; self.heard.clear(); } }
    fn step(&mut self, by: Cell) { let (x, y) = self.place.tile; self.go((x + by.0, y + by.1)); }
    /// Walks to where a sign is read from and reads it. The way back only leads to the door.
    fn read(&mut self, id: &str) { if let Some(at) = self.place.stand(id) { self.go(at); self.heard = self.place.read(id, &self.atlas); } }
    fn label(&self, id: &str) -> String { if id == "return" { return "The doorway to the mall".into(); } s(&self.place.data["interactions"][id], "label").to_owned() }
    /// Where the walker is, in words: the zone, and the sign there or the nearest one.
    fn where_am_i(&self) -> String {
        let at = self.place.tile;
        let near = match self.place.in_reach(at) {
            "" => { let id = self.place.nearest(at); let (x, y) = self.place.stand(id).unwrap_or(at); let way = |by: i64, more: &str, less: &str| match by { 0 => None, b => Some(format!("{} {}", plural(b.abs(), "step", "steps"), if b > 0 { more } else { less })) }; format!("{} is {} from here.", self.label(id), [way(x - at.0, "east", "west"), way(y - at.1, "south", "north")].into_iter().flatten().collect::<Vec<_>>().join(" and ")) }
            "return" => format!("{} is here.", self.label("return")),
            id => format!("The sign here: {}.", self.label(id)),
        };
        format!("{}. {near}", self.place.zone_at(at).map_or("", |z| s(z, "name")))
    }
}
impl Tool for Concourse {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        c.door(ui, "Back to the railway", "railway");
        quiet(ui, NOTE.replace("the Electron edition's Casebook", "the Casebook"));
        let wide = ui.available_width().max(200.0);
        let (rect, r) = ui.allocate_exact_size(vec2(wide, (wide * 0.72).min(480.0)), Sense::click());
        let here = self.where_am_i();
        r.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Image, true, format!("A drawing of an empty service corridor above dark tracks. {here}")));
        let drawn = rail_concourse::draw(&self.place, rect.size());
        let paint = ui.painter().with_clip_rect(rect);
        let mut mesh = drawn.brush.mesh;
        mesh.translate(rect.min.to_vec2());
        paint.add(mesh);
        for w in &drawn.words { paint.text(rect.min + w.at, egui::Align2::CENTER_CENTER, &w.words, egui::FontId::proportional(w.size), w.ink.ink()); }
        if r.clicked() { if let Some(p) = r.interact_pointer_pos() {
            let p = p - rect.min;
            match drawn.tags.iter().find(|t| p.x >= t.1.position.x && p.x <= t.1.end.x && p.y >= t.1.position.y && p.y <= t.1.end.y) { Some((id, _)) => { let id = id.clone(); self.read(&id); } None => self.go(rail_art::tile_at(p, drawn.origin, drawn.sx)) }
        } }
        if !ui.ctx().egui_wants_keyboard_input() { for (_, key, by) in STEPS { if ui.input(|i| i.key_pressed(key)) { self.step(by); } } }
        ui.label(self.where_am_i());
        ui.horizontal_wrapped(|ui| for (name, _, by) in STEPS { let (x, y) = self.place.tile; if button(ui, self.place.open((x + by.0, y + by.1)), name, &format!("Move {name}")) { self.step(by); } });
        ui.horizontal_wrapped(|ui| for (id, label) in [("directory", "Read the directory"), ("sign", "Read the maintenance sign"), ("return", "Walk to the doorway")] { if button(ui, true, label, label) { self.read(id); } });
        if !self.heard.is_empty() { card(ui, |ui| for l in &self.heard { ui.label(l); }); }
        quiet(ui, "Walk with the arrow keys, the buttons or the pointer.");
        c.door(ui, "Casebook", "case");
    }
}
#[cfg(test)]
pub fn walked(c: &mut Concourse, id: &str) -> (String, Vec<String>) { c.read(id); (c.where_am_i(), c.heard.clone()) }
