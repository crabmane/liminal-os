//! Live weather on the Comfort page: a place is typed, the rounded place that would be sent is shown,
//! and nothing is kept or asked before the second press. Counterparts: the controls in
//! `src/ui/weather.mjs` and the question in `src/desktop/main.js`.
use super::parts::*;
use super::Ctx;
use crate::sky;
use eframe::egui::Ui;
use liminal_base::js;
use liminal_core::weather::Point;

#[derive(Default)]
pub struct Outside { lat: String, lon: String, asked: Option<Point> }
impl Outside {
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        heading(ui, "Live weather");
        if c.desk.look { ui.label("Weather belongs to your own profile, so a copy shows none."); return; }
        ui.label(if c.desk.sky.words.is_empty() { "Weather off · device clock" } else { &c.desk.sky.words });
        let can = c.can() && !c.desk.safe;
        if c.desk.safe { ui.label("Held by safe mode until you restart. A saved choice is kept."); }
        else if let Some((lat, lon)) = c.desk.sky.point() {
            ui.label(format!("Using {}°, {}°", js::num_text(lat), js::num_text(lon)));
            if button(ui, can, "Disconnect and forget", "Disconnect weather and forget the place") { c.act(sky::disable); }
        } else if let Some(p) = self.asked {
            card(ui, |ui| {
                ui.strong(format!("Use live weather for {}°, {}°?", js::num_text(p.lat), js::num_text(p.lon)));
                ui.label("Save this rounded location on this device for all worlds. While the app is open, Open-Meteo will receive it every 15 minutes and on retries, along with your IP address. Non-commercial use only. Disconnect here to forget it.");
                ui.horizontal(|ui| {
                    if button(ui, true, "Cancel", "Cancel live weather") { self.asked = None; }
                    if button(ui, can, "Enable weather", "Enable weather") { self.asked = None; if c.act(|d| sky::enable(d, p)) { self.lat.clear(); self.lon.clear(); } }
                });
            });
        } else {
            quiet(ui, "Enter a nearby city center in decimal degrees. West and south are negative.");
            line(ui, can, "Latitude", &mut self.lat, 20, "");
            line(ui, can, "Longitude", &mut self.lon, 20, "");
            if button(ui, can, "Enable live weather…", "Enable live weather…") { match sky::place(&self.lat, &self.lon) { Ok(p) => { self.asked = Some(p); c.say.clear(); } Err(e) => *c.say = e.0 } }
        }
        quiet(ui, "Optional · Open-Meteo · CC BY 4.0 · non-commercial. Sends a rounded location (0.1°) about every 15 minutes and on retries. Saved across worlds on this device. It is drawn over the 2D mall and the flat colony map and is the city’s weather when that is set to Automatic. Light that follows local time uses the selected location’s sunrise and sunset; fixed light stays fixed.");
    }
    /// A question that was left open is asked again.
    pub fn left(&mut self) { self.asked = None; }
}
