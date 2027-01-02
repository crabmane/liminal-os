//! The expansion wing: a deterministic block beyond a station gate, surveyed door by door and fitted out
//! (colony simulation). The desktop edition enters it from a gate on its map; here the gate is chosen on
//! this page, and nothing is recorded until one is entered. Counterpart of `src/ui/expansion-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::app::ink;
use crate::session::Desk;
use eframe::egui::{self, Color32, Ui};
use liminal_base::{json, Res, Value};
use liminal_core::colony_expansion::{ColonyExpansion, MAX_BLOCK};

const GATES: [(&str, &str); 4] = [("N", "North gate"), ("E", "East gate"), ("S", "South gate"), ("W", "West gate")];

fn seed(d: &Desk) -> Res<Value> { Ok(d.stores().layout.state()?["seed"].clone()) }
/// A block as it stands. Records nothing.
pub fn look(d: &Desk, side: &str, block: i64) -> Res<Value> { ColonyExpansion::of(d.stores().colony.db())?.open(&seed(d)?, &side.into(), &block.into(), false) }
fn change(d: &mut Desk, input: &Value) -> Res<Value> { d.may()?; ColonyExpansion::of(d.stores().colony.db())?.change(&seed(d)?, input) }
pub fn visit(d: &mut Desk, side: &str, block: i64) -> Res<String> { let w = change(d, &json!({ "action": "visit", "side": side, "block": block }))?; Ok(format!("{}, block {} (colony simulation).", s(&w, "name"), block + 1)) }
pub fn survey(d: &mut Desk, side: &str, block: i64, room: i64) -> Res<String> { let w = change(d, &json!({ "action": "discover", "side": side, "block": block, "room": room }))?; Ok(format!("Door {} surveyed: {}.", room + 1, s(&w["rooms"][room as usize], "name"))) }
pub fn build(d: &mut Desk, side: &str, block: i64, room: i64, name: &str, usage: &str) -> Res<String> { change(d, &json!({ "action": "build", "side": side, "block": block, "room": room, "name": name, "use": number(usage) }))?; Ok(format!("Bay {room} saved.")) }

fn plan(ui: &mut Ui, w: &Value) {
    let size = 320.0_f32.min(ui.available_width());
    let (rect, r) = ui.allocate_exact_size(egui::vec2(size, size), egui::Sense::hover());
    let tint = Color32::from_hex(s(w, "color")).unwrap_or(ink(0xa2a5c9));
    let step = size / 32.0;
    for (y, row) in list(w, "tiles").iter().enumerate() {
        let row = row.as_str().unwrap_or("").as_bytes();
        let mut x = 0;
        while x < row.len() {
            let end = x + row[x..].iter().take_while(|c| **c == row[x]).count();
            let color = match row[x] { b'#' => ink(0x101429), b'.' => ink(0xa2a5c9), b'R' => ink(0xffe9a6), b'X' => ink(0xb1f6d7), b'D' => ink(0xe9b7fa), b',' => ink(0x424b73), _ => tint };
            ui.painter().rect_filled(egui::Rect::from_min_size(rect.min + egui::vec2(x as f32, y as f32) * step, egui::vec2((end - x) as f32, 1.0) * step), 0.0, color);
            x = end;
        }
    }
    let heard = format!("{} with six rooms and a continuous path between thresholds", s(w, "name"));
    r.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Image, true, &heard));
}
#[derive(Default)]
pub struct Expansion { at: Option<(String, i64)>, kept: Kept<Value>, form: Form }
impl Tool for Expansion {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let mut to = self.at.clone();
        if let Some((side, block)) = &self.at {
            let block = *block;
            let w = match self.kept.get(c.desk.stamp, || look(c.desk, side, block)) { Ok(w) => w, Err(e) => { ui.label(format!("This wing could not be read. {e}")); return; } };
            heading(ui, &format!("{} · block {}", s(w, "name"), block + 1));
            plan(ui, w);
            quiet(ui, "32 × 32 floor plan · Gold: return threshold · Mint: outward threshold · Lilac: doors. Surveying and fit-outs are colony records, not project actions.");
            // A copy that is looked at can be walked through as well; nothing is recorded there.
            let mut walk = |b: i64| if !can || c.act(|d| visit(d, side, b)) { to = Some((side.clone(), b)); };
            let mut leave = false;
            ui.horizontal_wrapped(|ui| {
                leave = button(ui, true, "Return to station", "Return to station");
                if button(ui, block > 0, "Previous block", "Previous block") { walk(block - 1); }
                if main_button(ui, block < MAX_BLOCK, "Explore outward", "Explore outward") { walk(block + 1); }
            });
            if leave { to = None; }
            if w["visited"] != true { quiet(ui, "Nobody has been here yet, so no door can be surveyed."); }
            let uses = options(list(w, "uses").iter().enumerate().map(|(i, u)| (i.to_string(), word(u))));
            for r in list(w, "rooms") { card(ui, |ui| {
                let (id, fitted) = (n(r, "id"), !r["use"].is_null());
                if r["discovered"] != true {
                    let label = format!("Survey door {}", id + 1);
                    ui.strong(format!("Unsurveyed door {}", id + 1));
                    if button(ui, can && w["visited"] == true, &label, &label) { c.act(|d| survey(d, side, block, id)); }
                    return;
                }
                ui.strong(s(r, "name"));
                if id == 0 { ui.label(format!("Landmark · {}", s(w, "landmark"))); return; }
                quiet(ui, if fitted { format!("Fit-out: {}", word(&w["uses"][n(r, "use") as usize])) } else { "Empty bay".into() });
                let name = self.form.line(ui, can, &format!("Bay {id} name"), 40, if fitted { s(r, "name") } else { "" }, s(r, "name"));
                let usage = self.form.pick(ui, can, &format!("Bay {id} use"), &uses, &n(r, "use").to_string());
                if button(ui, can, &format!("Save bay {id}"), &format!("Save bay {id}")) { c.act(|d| build(d, side, block, id, &name, &usage)); }
            }); }
        } else {
            ui.label("Expansion wings open from a station’s gate. The native map has no gates to enter yet, so choose one here.");
            quiet(ui, "A wing is a colony simulation. Entering one records that it was visited, and nothing else.");
            for (side, label) in GATES {
                let Ok(w) = look(c.desk, side, 0) else { continue };
                card(ui, |ui| {
                    ui.strong(format!("{label} · {}", s(&w, "name")));
                    quiet(ui, if w["visited"] == true { "Visited before." } else { "Not visited yet." });
                    if button(ui, true, "Enter", &format!("Enter the {} by the {}", s(&w, "name"), label.to_lowercase())) && (!can || c.act(|d| visit(d, side, 0))) { to = Some((side.into(), 0)); }
                });
            }
        }
        // What was typed for one block's bays belongs to that block.
        if to != self.at { self.at = to; self.form.clear(); self.kept.forget(); }
    }
}
