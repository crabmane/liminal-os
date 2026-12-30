//! Comfort and display: only the choices this window honours can be changed; the others are named.
//! Counterpart of `src/ui/settings-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{json, Res, Value};
use liminal_core::{display, profiles};

/// Puts the size to work. It is the one saved choice the native window honours so far.
pub fn apply(ctx: &egui::Context, prefs: &Value) { ctx.set_zoom_factor(prefs["scale"].as_f64().unwrap_or(100.0) as f32 / 100.0); }
pub fn change(d: &mut Desk, what: &Value) -> Res<Value> { d.may()?; display::save(&d.root, &display::merge(&display::load(&d.root), what, false)) }

const KEYS: [(&str, &str); 7] = [("Tab and Shift+Tab", "Move between controls"), ("Space or Enter", "Press the control that has focus"), ("Arrows or W A S D", "Move over the map, or walk in 3D"), ("+ and -", "Zoom"), ("V", "Change the view: 2D, 3D, walk"), ("Q and E", "Turn the 3D views"), ("Enter on a doorway", "Open that room")];
#[derive(Default)]
pub struct Comfort { kept: Kept<Value> }
pub fn set_tasks(d: &mut Desk, tasks: i64) -> Res<String> { d.set_tasks(tasks)?; Ok(format!("Agent tasks at once: {tasks}.")) }
impl Tool for Comfort {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "These choices are for this window and every world in it. Preferences save automatically.");
        let Ok(v) = self.kept.get(c.desk.stamp, || Ok(display::load(&c.desk.root))) else { return };
        heading(ui, "Size");
        ui.horizontal(|ui| for scale in [100, 125, 150] {
            let on = n(v, "scale") == scale;
            let r = ui.add_enabled(can, egui::RadioButton::new(on, format!("{scale}%")));
            r.widget_info(|| egui::WidgetInfo::selected(egui::Role::RadioButton, can, on, format!("Size: {scale}%")));
            if r.clicked() && !on {
                let ctx = ui.ctx().clone();
                c.act(|d| { let p = change(d, &json!({ "scale": scale }))?; apply(&ctx, &p); Ok(format!("Size saved: {scale}%.")) });
            }
        });
        heading(ui, "Agents");
        let t = profiles::load_tasks(&c.desk.root);
        if t.damaged { quiet(ui, "The saved number of agent tasks is damaged and was left alone; 2 is used."); }
        if let Some(x) = pick(ui, can, "Agent tasks at once", &options((1..=8).map(|i| (i.to_string(), i.to_string()))), &t.tasks.to_string()) { c.act(|d| set_tasks(d, x.parse().unwrap_or(0))); }
        fold(ui, "profiles", "Performance profiles", false, |ui| {
            ui.label("A profile sets effects, the colony map, the city’s graphics and street scenery, and agent tasks at once. This window follows only the number of agent tasks so far, so no profile can be put to work here. Set that number above.");
            for p in &profiles::PROFILES { ui.strong(p.name); quiet(ui, p.line); }
        });
        heading(ui, "Not honoured in this window yet");
        ui.label("Motion, effects, light, the colony map in 3D, OLED mode, the Palm Court screensaver, sounds, drawing without the graphics card, arrival scenes and Discord are saved by the desktop edition. The native window does not follow them yet, so they are not offered here. Nothing in this window moves by itself, no sound is made and nothing is shared.");
        heading(ui, "Keyboard");
        egui::Grid::new("keys").num_columns(2).show(ui, |ui| for (k, what) in KEYS { ui.strong(k); ui.label(what); ui.end_row(); });
    }
}
