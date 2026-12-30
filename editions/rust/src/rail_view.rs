//! The middle of the window for the railway: the picture of a world or of the train to it
//! (world_window.gd), the lines between the eight worlds, and the map of the twelve districts (map.gd).
//! Each is drawn for the window's own size. Riding between districts, and the districts in 3D, are the
//! Colony map's; this one only shows them as the 2D edition drew them, with its four layers.
use crate::app::{ink, App, PAPER};
use crate::rail_art::{c, hex, v, world, Art, Brush, Words, C, PICTURES, R, V};
use crate::railway;
use eframe::egui::{self, vec2, Align2, FontId, Rect, Sense};
use liminal_base::Value;
use liminal_worlds::atlas::{self, Atlas};
use liminal_worlds::world_registry::Registry;

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Show { #[default] Here, Lines, Districts }
pub struct RailView { show: Show, atlas: Atlas, chosen: String, layers: [bool; 4] }
impl Default for RailView { fn default() -> Self { Self { show: Show::Here, atlas: Atlas::new(), chosen: "nexus".into(), layers: [true, true, false, true] } } }
const LAYERS: [&str; 4] = ["Walkways", "Transit", "Service deck", "Hidden rooms"];

fn text<'a>(x: &'a Value, k: &str) -> &'a str { railway::text(x, k) }
fn rows<'a>(x: &'a Value, k: &str) -> &'a [Value] { x[k].as_array().map_or(&[], Vec::as_slice) }
fn spot(x: &Value) -> V { v(x[0].as_f64().unwrap_or(0.0) as f32, x[1].as_f64().unwrap_or(0.0) as f32) }

// ---- the lines between the worlds

/// Where each world stands on a sheet of 560 by 400: ETERNAL TRANSIT in the middle, the rest around it.
fn stop(id: &str) -> V {
    let ring = ["mall", "somnia", "afterhours", "dead-signal", "crossroads", "abyssal", "poolnet"];
    ring.iter().position(|w| *w == id).map_or(v(280.0, 200.0), |i| { let t = std::f32::consts::TAU * i as f32 / 7.0 - std::f32::consts::FRAC_PI_2; v(280.0 + 200.0 * t.cos(), 196.0 + 145.0 * t.sin()) })
}
/// `rides` are the trains under way: from, to and how far (0 to 1).
fn network(size: V, here: &str, rides: &[(String, String, f32)]) -> (Brush, Vec<Words>, Vec<(String, R)>) {
    let r = Registry::new();
    let k = (size.x / 560.0).min(size.y / 400.0);
    let corner = (size - v(560.0, 400.0) * k) / 2.0;
    let to = |id: &str| corner + stop(id) * k;
    let (mut b, mut words, mut plates) = (Brush::default(), vec![], vec![]);
    b.draw_polygon([V::ZERO, v(size.x, 0.0), size, v(0.0, size.y)], [c(0x0b0d22), c(0x0b0d22), c(0x24224a), c(0x24224a)]);
    for w in r.worlds() {
        let id = text(&w, "id");
        for other in r.connections(id) { if other.as_str() > id { let color = hex(text(r.world(if id == "eternal-transit" { other } else { id }).unwrap_or(&w), "accent")); b.draw_line(to(id), to(other), color.darkened(0.6), 7.0 * k); b.draw_dashed_line(to(id), to(other), color, 2.0, 8.0 * k); } }
    }
    for (from, on, p) in rides { let at = to(from) + (to(on) - to(from)) * *p; b.draw_rect(R::at(at - v(15.0, 6.0) * k, v(30.0, 12.0) * k), c(0x2b2740)); b.draw_rect(R::at(at - v(14.0, 5.0) * k, v(28.0, 10.0) * k), c(0xfff6ad)); for i in 0..4 { b.draw_rect(R::at(at + v(-11.0 + i as f32 * 6.0, -3.0) * k, v(4.0, 4.0) * k), c(0x40507c)); } }
    for w in r.worlds() {
        let (id, name) = (text(&w, "id"), text(&w, "name"));
        let wide = (name.chars().count() as f32 * 7.6 + 22.0) * k;
        let plate = R::at((to(id) - v(wide / 2.0, 14.0 * k)).round(), v(wide, 28.0 * k).round());
        b.draw_plate(plate, c(0x161a30), if id == here { c(0xfff2b9) } else { hex(text(&w, "accent")) });
        if id == here { b.draw_plate(R::at(plate.position - V::splat(3.0), plate.size + V::splat(6.0)), c(0xfff2b9), c(0xfff2b9)); b.draw_rect(plate, c(0x161a30)); }
        words.push(Words { at: to(id), words: name.into(), size: 12.0 * k, ink: hex(text(&w, "accent")).lightened(0.3) });
        plates.push((id.to_owned(), plate));
    }
    (b, words, plates)
}

// ---- the districts

struct Flat { offset: V, k: f32 }
impl Flat {
    /// The colony reaches further to the left than to the right.
    fn new(size: V) -> Self { let k = (size.x / 846.0).min(size.y / 622.0); Self { offset: size / 2.0 + v(27.0, 4.0) * k, k } }
    fn point(&self, at: &Value) -> V { (self.offset + spot(at) * self.k).round() }
    fn half(&self, d: &Value) -> f32 { (d["r"].as_f64().unwrap_or(6.0) as f32 * 10.6 * self.k).max(22.0) }
}
fn color(d: &Value, k: &str) -> C { hex(text(d, k)) }
fn districts(a: &Atlas, size: V, chosen: &str, layers: [bool; 4], phase: &str) -> (Brush, Vec<Words>) {
    let f = Flat::new(size);
    let mut b = Brush::default();
    let at = |id: &str| a.district(id).map_or(V::ZERO, |d| f.point(&d["at"]));
    let (high, low) = match phase { "Dawn" => (0x2b2145, 0x7a4a63), "Day" => (0x2d4569, 0x5d7d98), "Dusk" => (0x1d1638, 0x5a2f58), _ => (0x0b0d22, 0x24224a) };
    b.draw_polygon([V::ZERO, v(size.x, 0.0), size, v(0.0, size.y)], [c(high), c(high), c(low), c(low)]);
    for (x, y, r, tone, strength) in [(0.2, 0.3, 0.42, 0x6b4fc0, 0.2), (0.84, 0.62, 0.4, 0x2f8fa8, 0.17), (0.55, 0.02, 0.34, 0xd268b0, 0.13)] { b.glow(v(size.x * x, size.y * y), size.x * r, c(tone), strength); }
    for i in 0..150u32 {
        let star = v(((i * 131 + 45) % 891) as f32 / 891.0 * size.x, ((i * i * 47 + 13) % 607) as f32 / 607.0 * size.y).round();
        let bright = i % 11 == 0;
        b.draw_rect(R::at(star, V::splat(if bright { 2.0 } else { 1.0 })), c(0xdfe4ff).a(if bright { 0.8 } else { 0.38 }));
    }
    if layers[2] { for w in rows(&a.data, "bridges") { let by = v(0.0, 19.0); b.draw_dashed_line(at(w[0].as_str().unwrap_or("")) + by, at(w[1].as_str().unwrap_or("")) + by, c(0x59b39d), 2.0, 6.0); } }
    if layers[0] { for w in rows(&a.data, "bridges") {
        let (p, q) = (at(w[0].as_str().unwrap_or("")), at(w[1].as_str().unwrap_or("")));
        b.draw_line(p + v(0.0, 5.0), q + v(0.0, 5.0), c(0x15172f), 10.0);
        b.draw_line(p, q, c(0x6a659c), 12.0);
        b.draw_line(p, q, c(0x3a3d63), 10.0);
        b.draw_dashed_line(p, q, c(0x8d88bd), 1.0, 6.0);
    } }
    if layers[1] { for l in rows(&a.data, "services") {
        let stops: Vec<&str> = rows(l, "stops").iter().filter_map(Value::as_str).collect();
        for i in 0..if l["loop"] == true { stops.len() } else { stops.len().saturating_sub(1) } {
            let (p, q) = (at(stops[i]) + v(0.0, 8.0), at(stops[(i + 1) % stops.len()]) + v(0.0, 8.0));
            b.draw_line(p, q, color(l, "color").darkened(0.6).a(0.8), 4.0);
            b.draw_dashed_line(p, q, color(l, "color"), 2.0, 7.0);
        }
    } }
    for g in rows(&a.data, "gates") { b.draw_dashed_line(at(text(g, "from")), f.point(&g["at"]), c(0xc484bd), 2.0, 5.0); }
    // From the back to the front, so that a tall building stands before what is behind it.
    let mut all: Vec<&Value> = rows(&a.data, "districts").iter().collect();
    all.sort_by(|x, y| spot(&x["at"]).y.total_cmp(&spot(&y["at"]).y));
    if layers[3] { for d in rows(&a.data, "hidden") { b.glow(f.point(&d["at"]), 26.0, color(d, "color"), 0.5); } }
    for d in &all { let (s, on) = (f.half(d), text(d, "id") == chosen); b.glow(f.point(&d["at"]) + v(0.0, s * 0.2), s * if on { 2.1 } else { 1.6 }, if on { c(0xfff2b9) } else { color(d, "color") }, if on { 0.5 } else { 0.3 }); }
    if layers[3] { for d in rows(&a.data, "hidden") {
        let p = f.point(&d["at"]);
        b.draw_rect(R::at(p - v(6.0, 11.0), v(12.0, 19.0)), color(d, "color").darkened(0.55));
        b.draw_rect(R::at(p - v(4.0, 9.0), v(8.0, 17.0)), color(d, "color"));
        b.draw_rect(R::at(p + v(1.0, -1.0), v(2.0, 2.0)), c(0x2a2140));
    } }
    for g in rows(&a.data, "gates") {
        let p = f.point(&g["at"]);
        let shape = [p - v(11.0, 0.0), p - v(0.0, 6.0), p + v(11.0, 0.0), p + v(0.0, 6.0), p - v(11.0, 0.0)];
        b.draw_colored_polygon(shape, c(0x2c2148));
        b.draw_polyline(shape, c(0xffd4ed), 1.5);
        b.draw_line(p - v(4.0, 0.0), p + v(4.0, 0.0), c(0xffd4ed), 2.0);
        b.draw_line(p - v(0.0, 3.0), p + v(0.0, 3.0), c(0xffd4ed), 2.0);
    }
    for d in &all {
        let (p, s, on) = (f.point(&d["at"]), f.half(d), text(d, "id") == chosen);
        if on { let (w, foot) = (s * 1.2, s * 0.3); b.draw_polyline([p + v(-w, foot), p + v(-w, 0.0), p - v(0.0, w / 2.0), p + v(w, 0.0), p + v(w, foot), p + v(0.0, w / 2.0 + foot), p + v(-w, foot)], c(0xfff2b9), 2.0); }
        let mut art = Art::new(&mut b, p, s);
        art.plate(color(d, "ground"), if on { c(0xfff2b9) } else { color(d, "color") });
        art.building(text(d, "id"), color(d, "color"));
    }
    let mut words = vec![];
    for d in &all {
        let name = format!("{} {}", text(d, "n"), text(d, "short"));
        let letters = if f.k < 0.75 { 11.0 } else { 12.0 };
        let (wide, p) = (name.chars().count() as f32 * letters * 0.62 + 12.0, f.point(&d["at"]) + v(0.0, f.half(d) * 0.8 + 12.0));
        b.draw_plate(R::at((p - v(wide / 2.0, 9.0)).round(), v(wide, 18.0).round()), c(0x101328), if text(d, "id") == chosen { c(0xfff2b9) } else { color(d, "color").darkened(0.45) });
        words.push(Words { at: p, words: name, size: letters, ink: color(d, "color") });
    }
    (b, words)
}
/// The district whose plate, building or name is nearest to a point of the picture.
fn district_at(a: &Atlas, size: V, p: V) -> Option<String> {
    let f = Flat::new(size);
    rows(&a.data, "districts").iter().map(|d| (d, (f.point(&d["at"]) - v(0.0, f.half(d) * 0.1) - p).length() / f.half(d))).filter(|x| x.1 < 1.15).min_by(|x, y| x.1.total_cmp(&y.1)).map(|x| text(x.0, "id").to_owned())
}

/// Paints a list of triangles and the words over it.
fn show(ui: &egui::Ui, rect: Rect, brush: Brush, words: &[Words]) {
    let mut mesh = brush.mesh;
    mesh.translate(rect.min.to_vec2());
    let paint = ui.painter().with_clip_rect(rect);
    paint.add(mesh);
    for w in words { paint.text(rect.min + w.at, Align2::CENTER_CENTER, &w.words, FontId::proportional(w.size), w.ink.ink()); }
}
impl App {
    pub(crate) fn railway(&mut self, ui: &mut egui::Ui) {
        ui.horizontal_wrapped(|ui| {
            for (s, name) in [(Show::Here, "Picture"), (Show::Lines, "Train network"), (Show::Districts, "District map")] { if ui.selectable_label(self.rail.show == s, name).clicked() { self.rail.show = s; } }
            if self.rail.show == Show::Districts { ui.separator(); for (on, name) in self.rail.layers.iter_mut().zip(LAYERS) { ui.checkbox(on, name); } }
        });
        let Some(d) = &mut self.desk else { ui.label(&self.why); return };
        // Where you are, how every train stands, and the rooms of the outpost.
        let (here, riding, trains, rooms) = railway::read(d, |p, m, now| {
            let v = m.visitor(p, "you").unwrap_or_default();
            let ids: Vec<String> = m.visitors.keys().cloned().collect();
            let trains: Vec<(String, String, f32)> = ids.iter().filter_map(|id| { let v = m.visitor(p, id)?; let to = v["ride"]["to"].as_str()?.to_owned(); Some((text(&v, "world").to_owned(), to, 1.0 - (m.remaining(p, id, now.seconds, now.ticks) / 12.0) as f32)) }).collect();
            let rooms: Vec<(String, usize, usize)> = liminal_worlds::somnia::layout(p).map_or(vec![], |o| o.rooms.iter().map(|r| (r.title.to_owned(), r.x, r.y)).collect());
            (text(&v, "world").to_owned(), v["ride"]["to"].is_string(), trains, rooms)
        });
        if !trains.is_empty() { ui.ctx().request_repaint_after(std::time::Duration::from_millis(if self.rail.show == Show::Lines { 50 } else { 250 })); }
        let (rect, r) = ui.allocate_exact_size(ui.available_size().max(vec2(50.0, 50.0)), Sense::click());
        let size = rect.size();
        // A world's own desk brings its picture along; else it is where you are.
        let desk = self.panel.as_deref().and_then(|id| crate::panels::rail::PLACES.iter().find(|p| p.0 == id)).map_or("", |p| p.2);
        let place = if !desk.is_empty() { desk } else if riding { "eternal-transit" } else { here.as_str() };
        let show_now = if self.rail.show == Show::Here && place == "mall" { Show::Districts } else { self.rail.show };
        let said = match show_now {
            Show::Here => {
                let second = ui.input(|i| i.time) as u64;
                let (b, words) = world(place, size, riding && desk.is_empty(), second, false, &rooms);
                show(ui, rect, b, &words);
                format!("Picture: {} It is scenery: nothing in it stands for work.", PICTURES.iter().find(|p| p.0 == place).map_or("", |p| p.4))
            }
            Show::Lines => {
                let (b, words, plates) = network(size, &here, &trains);
                show(ui, rect, b, &words);
                if let Some(p) = r.interact_pointer_pos().filter(|_| r.clicked()) { let p = p - rect.min; if let Some((id, _)) = plates.iter().find(|(_, q)| p.x >= q.position.x && p.y >= q.position.y && p.x <= q.end.x && p.y <= q.end.y) { if let Some(x) = crate::panels::rail::PLACES.iter().find(|x| x.2 == id) { self.panel = Some(x.0.into()); } } }
                "The train network: seven worlds, each with one line to ETERNAL TRANSIT.".to_owned()
            }
            Show::Districts => {
                let hour = d.clock.local(d.clock.now()).hour();
                let (b, words) = districts(&self.rail.atlas, size, &self.rail.chosen, self.rail.layers, atlas::phase(i64::from(hour)));
                show(ui, rect, b, &words);
                if let Some(p) = r.interact_pointer_pos().filter(|_| r.clicked()) { if let Some(id) = district_at(&self.rail.atlas, size, p - rect.min) { self.rail.chosen = id; } }
                let x = self.rail.atlas.district(&self.rail.chosen).cloned().unwrap_or_default();
                let line = format!("{} {}. {} Rides between districts are on the Colony map.", text(&x, "n"), text(&x, "name"), text(&x, "role"));
                let paint = ui.painter().with_clip_rect(rect);
                let words = paint.layout(line.clone(), FontId::proportional(12.0), ink(PAPER), (rect.width() - 32.0).max(60.0));
                let plate = Rect::from_min_size(rect.left_bottom() + vec2(8.0, -words.size().y - 20.0), words.size() + vec2(16.0, 12.0));
                paint.rect_filled(plate, 3.0, ink(0x101328));
                paint.galley(plate.min + vec2(8.0, 6.0), words, ink(PAPER));
                format!("District map. Chosen: {line}")
            }
        };
        r.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Image, true, &said));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sound(b: &Brush, size: V) {
        assert!(b.mesh.is_valid() && b.mesh.vertices.len() > 60);
        assert!(b.mesh.vertices.iter().all(|x| x.pos.x.is_finite() && x.pos.y.is_finite() && x.pos.x.abs() < size.x * 3.0 && x.pos.y.abs() < size.y * 3.0));
    }
    #[test]
    fn every_picture_is_drawn_for_every_window() {
        for size in [v(560.0, 400.0), v(900.0, 700.0), v(200.0, 800.0)] {
            let mut seen = vec![];
            for p in &PICTURES {
                let (b, words) = world(p.0, size, p.0 == "eternal-transit", 7, false, &[("Cloud Commons".into(), 0, 1)]);
                sound(&b, size);
                assert_eq!(words.len(), if p.0 == "somnia" { 2 } else { 1 });
                seen.push(b.mesh.vertices.len());
            }
            seen.sort_unstable(); seen.dedup();
            assert_eq!(seen.len(), 7, "seven different pictures");
            let (b, words, plates) = network(size, "mall", &[("mall".into(), "eternal-transit".into(), 0.5)]);
            sound(&b, size);
            assert_eq!((words.len(), plates.len()), (8, 8));
            let a = Atlas::new();
            for phase in ["Night", "Dawn", "Day", "Dusk"] { let (b, words) = districts(&a, size, "mall", [true; 4], phase); sound(&b, size); assert_eq!(words.len(), 12); }
        }
        // Only what is outside a train moves, and only while it rides.
        let at = |riding, second| world("eternal-transit", v(560.0, 400.0), riding, second, false, &[]).0.mesh.vertices.iter().map(|v| (v.pos.x, v.pos.y)).map(|(x, y)| format!("{x} {y}")).collect::<Vec<_>>();
        assert_eq!(at(false, 1), at(false, 2));
        assert_ne!(at(true, 1), at(true, 2));
    }
    #[test]
    fn a_press_on_a_district_finds_it() {
        let (a, size) = (Atlas::new(), v(900.0, 660.0));
        let f = Flat::new(size);
        for d in rows(&a.data, "districts") { assert_eq!(district_at(&a, size, f.point(&d["at"])).as_deref(), Some(text(d, "id"))); }
        assert_eq!(district_at(&a, size, v(1.0, 1.0)), None);
    }
}
