//! Comfort and display: only the choices this window honours can be changed; the others are named.
//! Counterpart of `src/ui/settings-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{json, Res, Value};
use crate::maps::phase_at;
use liminal_colony::scene::Phase;
use liminal_core::{display, profiles};

/// What the maps need to know of the saved choices, kept where they can be read while drawing.
#[derive(Clone, Default)]
struct Follow { light: String, less: bool }
fn follow(ctx: &egui::Context) -> Follow { ctx.data(|d| d.get_temp(egui::Id::unique("comfort"))).unwrap_or_default() }
/// Puts the saved choices to work that the native window honours: size, motion and light.
pub fn apply(ctx: &egui::Context, prefs: &Value) {
    ctx.set_zoom_factor(prefs["scale"].as_f64().unwrap_or(100.0) as f32 / 100.0);
    let f = Follow { light: s(prefs, "lighting").into(), less: prefs["motion"] == "reduce" };
    ctx.data_mut(|d| d.insert_temp(egui::Id::unique("comfort"), f));
}
/// The light over the colony map: the one that was chosen, or that of the hour. An artist's phase, not a
/// forecast of the sun.
pub fn light(ctx: &egui::Context, hour: i64) -> Phase { match follow(ctx).light.as_str() { "night" => Phase::Night, "dusk" => Phase::Dusk, "day" => Phase::Day, _ => ctx.data(|d| d.get_temp::<Option<&'static str>>(egui::Id::unique("sun"))).flatten().map_or_else(|| phase_at(hour), Phase::from_id) } }
/// The light of the place whose weather is shown, which local time then follows.
pub fn sun(ctx: &egui::Context, light: Option<&'static str>) { ctx.data_mut(|d| d.insert_temp(egui::Id::unique("sun"), light)); }
/// Whether less motion is chosen.
pub fn calm(ctx: &egui::Context) -> bool { follow(ctx).less }
/// Holds a map still while less motion is chosen, and lets it go again after. What the owner held stays held.
pub fn hold(ctx: &egui::Context, still: &mut bool, held: &mut bool) -> bool {
    let less = follow(ctx).less;
    if less && !*still { (*still, *held) = (true, true); }
    if !less && *held { (*still, *held) = (false, false); }
    less
}
/// Whether less motion was chosen here.
pub fn change(d: &mut Desk, what: &Value) -> Res<Value> { d.may()?; display::save(&d.root, &display::merge(&display::load(&d.root), what, false)) }

const KEYS: [(&str, &str); 7] = [("Tab and Shift+Tab", "Move between controls"), ("Space or Enter", "Press the control that has focus"), ("Arrows or W A S D", "Move over the map, or walk in 3D"), ("+ and -", "Zoom"), ("V", "Change the view: 2D, 3D, walk"), ("Q and E", "Turn the 3D views"), ("Enter on a doorway", "Open that room")];
#[derive(Default)]
pub struct Comfort { kept: Kept<Value>, journey: Kept<Value>, profiles: super::performance::Profiles, outside: super::weather::Outside }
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
        let mut choose = |ui: &mut Ui, field: &str, name: &str, all: &[(&str, &str)]| for (id, words) in all {
            let on = v[field] == *id;
            let r = ui.add_enabled(can, egui::RadioButton::new(on, *words));
            r.widget_info(|| egui::WidgetInfo::selected(egui::Role::RadioButton, can, on, format!("{name}: {words}")));
            if r.clicked() && !on {
                let ctx = ui.ctx().clone();
                c.act(|d| { let p = change(d, &json!({ field: *id }))?; apply(&ctx, &p); Ok(format!("{name} saved: {words}.")) });
            }
        };
        heading(ui, "Motion");
        choose(ui, "motion", "Motion", &[("reduce", "Less motion"), ("full", "Full motion")]);
        quiet(ui, format!("On the colony map and in the city: with less motion nothing moves by itself, and a ride goes from stop to stop.{}", if v["motion"] == "system" { " Saved now: follow this computer’s setting. This window cannot read that setting, so its maps move until you choose." } else { "" }));
        heading(ui, "Light");
        choose(ui, "lighting", "Light", &[("local", "Follow local time"), ("night", "Night, as drawn"), ("dusk", "Dusk: a little brighter"), ("day", "Day: brightest, lamps off")]);
        quiet(ui, "On the colony map in 3D. The city has a clock of its own, and the mall is always drawn at night.");
        self.outside.draw(ui, c);
        heading(ui, "Agents");
        let t = profiles::load_tasks(&c.desk.root);
        if t.damaged { quiet(ui, "The saved number of agent tasks is damaged and was left alone; 2 is used."); }
        if let Some(x) = pick(ui, can, "Agent tasks at once", &options((1..=8).map(|i| (i.to_string(), i.to_string()))), &t.tasks.to_string()) { c.act(|d| set_tasks(d, x.parse().unwrap_or(0))); }
        fold(ui, "profiles", "Performance profiles", false, |ui| self.profiles.draw(ui, c));
        heading(ui, "Arrival, orientation and departure");
        if let Ok(j) = self.journey.get(c.desk.stamp, || Ok(liminal_core::cinematic::load(&c.desk.root))) {
            for (field, label) in [("opening", "Play the full arrival on first launch"), ("closing", "Play the departure when you choose End shift and quit"), ("tutorial", "Offer Employee Orientation"), ("shortened", "Use the shortened, low-motion arrival and departure")] {
                let mut on = j[field] == true;
                if ui.add_enabled(can, egui::Checkbox::new(&mut on, label)).changed() { c.act(|d| { crate::arrival::choose(d, &json!({ field: on }))?; Ok("Arrival preferences saved.".into()) }); }
            }
            ui.horizontal_wrapped(|ui| {
                if button(ui, can, "Replay arrival", "Replay arrival at the next start") { c.act(|d| { let p = crate::arrival::choose(d, &json!({ "openingSeen": false }))?; Ok(if p["opening"] == true { "Arrival reset. Restart LIMINAL OS to play it again." } else { "Arrival reset. Enable first-launch arrival and restart to play it again." }.into()) }); }
                for (words, to) in [("Resume Employee Orientation", "arrival:orientation"), ("End shift and quit", "arrival:leave"), ("Replay departure", "arrival:departure")] { if button(ui, true, words, words) { *c.open = Some(to.into()); } }
            });
        }
        quiet(ui, "End shift and quit closes the app. The departure takes about four seconds, can be cut short, and never runs past five. Closing the window or quitting from the system is always immediate. Text you typed but did not save is not kept, and running tasks stop.");
        quiet(ui, "Cinematic presentation is fictional atmosphere. Operational status lines are read from the local application and remain clearly labelled.");
        heading(ui, "Not honoured in this window yet");
        ui.label("Effects, the colony map in 3D as the first one, OLED mode, the Palm Court screensaver, sounds, drawing without the graphics card and Discord are saved by the desktop edition. The native window does not follow them yet, so they are not offered here. It makes no sound, also when something waits for you, and shares nothing.");
        heading(ui, "Keyboard");
        egui::Grid::new("keys").num_columns(2).show(ui, |ui| for (k, what) in KEYS { ui.strong(k); ui.label(what); ui.end_row(); });
    }
    fn left(&mut self) { self.outside.left(); }
}
