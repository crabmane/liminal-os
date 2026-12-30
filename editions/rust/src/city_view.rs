//! The city in the window (src/ui/city/view.mjs, hud.mjs and map2d.mjs): its picture, its flat map,
//! names, the button for what is within reach, the travel list and a building's card. What happens on
//! a key or a press is decided in `city.rs`; a building's tool is opened by `App::open_tool` alone.
use crate::app::{ink, App, PAPER, QUIET};
use crate::city::{chunk_of, closed_reason, flat_map, label_clear, missing, At, City, Goal, Mode};
use crate::gpu::{picture_size, Air, Gpu, Look, Set};
use crate::maps::{edged, no_card};
use crate::view3d::city_eye;
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Key, Pos2, Rect, RichText, Sense};
use liminal_city::atmosphere::{CLOCKS, WEATHERS};
use liminal_city::districts::{district_bounds, districts, CHUNK};
use liminal_city::people::people_of;
use liminal_city::scene::{build_room, presets};
use liminal_city::spaces::Space;
use liminal_city::transit::{monorail_stops, route_to, MONORAIL};
use liminal_city::types::{opens_of, type_of};
use liminal_city::walk::Input;
use liminal_core::reading::{text, Reading};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// How long one frame may spend on building blocks. At least one is built, so the city always arrives.
const BUILD: Duration = Duration::from_millis(6);
pub struct CityView { city: City, set: Set, room: Set, look: (&'static str, &'static str), read: Option<usize>, pub waiting: usize }
impl Default for CityView { fn default() -> Self { Self { city: City::new(), set: Set::default(), room: Set::default(), look: ("", ""), read: None, waiting: 1 } } }

/// The agents of a reading as the city's own record of them. Nothing is added that is not in it.
fn record(r: &Reading) -> Value {
    let parsed = |s: &str| serde_json::from_str::<Value>(s).unwrap_or(Value::Null);
    let of = |r: &liminal_base::Map<String, Value>, k: &str| r.get(k).cloned().unwrap_or(Value::Null);
    json!({
        "agents": r.agents.iter().map(|a| json!({ "id": text(a, "id"), "name": text(a, "name"), "profession": text(a, "profession"), "state": text(a, "state"), "avatar": parsed(text(a, "avatar")), "scripted": liminal_harness::providers::is_scripted(&parsed(text(a, "provider"))), "suspended": a.get("suspended_at").is_some_and(|v| !v.is_null()) })).collect::<Vec<_>>(),
        "tasks": r.tasks.iter().map(|t| json!({ "agentId": of(t, "agent_id"), "status": of(t, "status"), "title": of(t, "title") })).collect::<Vec<_>>(),
    })
}
impl App {
    pub(crate) fn city(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        let mut v = self.city.take().unwrap_or_default();
        if v.read != Some(self.revision) {
            v.city.people = self.reading.as_ref().map_or(vec![], |r| people_of(&record(r), &liminal_city::generate::directory(&v.city.world.seed, None), None));
            v.read = Some(self.revision);
        }
        let seconds = ui.input(|i| i.time);
        bar(ui, &mut v.city);
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        keys(ui, &mut v.city);
        if v.city.air_due(seconds) { v.set.drop_blocks(|_| false); }
        v.city.look_around();
        if v.city.flat { self.city_flat(ui, &mut v, rect, &r); } else { self.city_solid(ui, frame, &mut v, rect, &r, seconds); }
        hud(ui, &mut v.city, rect);
        if let Some(words) = v.city.say.take() { self.say = words; }
        if let Some(id) = v.city.tool.take() { self.open_tool(&id); }
        if let Some(id) = v.city.floor.take() { self.go(&id); self.view = crate::app::View::Flat; }
        self.city = Some(v);
    }
    fn city_solid(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame, v: &mut CityView, rect: Rect, r: &egui::Response, seconds: f64) {
        let Some(state) = frame.wgpu_render_state().cloned() else { v.city.flat = true; v.waiting = 0; no_card(ui, rect, "The city's 2D map still works."); return };
        let aspect = rect.width() / rect.height().max(1.0);
        let at = |p: Pos2| ((p.x - rect.center().x) / rect.width() * 2.0, (rect.center().y - p.y) / rect.height() * 2.0);
        let c = &mut v.city;
        let eye_of = |c: &City| { let (camera, focus, reach) = c.camera(aspect); let far = (reach as f32 + 1.5) * CHUNK as f32; (city_eye(camera, (focus.0 as f32, focus.1 as f32), aspect, if c.room().is_some() { 120.0 } else { far }, 70.0), focus, reach) };
        if r.dragged() {
            let d = r.drag_delta();
            if c.mode().from_above() {
                // What was under the pointer stays under it.
                let eye = eye_of(c).0;
                if let Some(p) = r.interact_pointer_pos() { let (a, b) = (at(p - d), at(p)); if let (Some(a), Some(b)) = (eye.ground_at(a.0, a.1), eye.ground_at(b.0, b.1)) { c.pan.0 += f64::from(a.0 - b.0); c.pan.1 += f64::from(a.1 - b.1); } }
            } else { c.look(f64::from(d.x) * 0.005, f64::from(d.y) * -0.004); }
        }
        if r.hovered() { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { c.closer((-w / 300.0).exp()); } }
        let (mut eye, focus, reach) = eye_of(c);
        eye.fog_scale *= c.preset.fog as f32;
        if r.clicked() && c.mode().from_above() { if let Some((x, z)) = r.interact_pointer_pos().and_then(|p| { let (x, y) = at(p); eye.ground_at(x, y) }) { c.card = c.world.pick(f64::from(x), f64::from(z)); } }
        let gpu = self.gpu.get_or_insert_with(|| Gpu::new(&state.device));
        let indoors = c.room().is_some();
        if v.look != (c.preset.id, c.season) { v.set.drop_blocks(|_| false); v.look = (c.preset.id, c.season); }
        if let Some(i) = &c.inside { if let (Space::Inside(room), false) = (&i.place.space, i.shown.replace(true)) { v.room.fix(&state.device, &build_room(room)); } }
        if !indoors {
            // Blocks are built around the walker, the nearest first, a few a frame, and dropped behind.
            let middle: At = (chunk_of(focus.0), chunk_of(focus.1));
            let list = missing(|id| v.set.has(id), middle, reach);
            let (from, mut done) = (Instant::now(), 0);
            for (id, full) in &list {
                if done > 0 && from.elapsed() > BUILD { break; }
                let (bounds, lists) = c.build(*id, *full);
                v.set.block(&state.device, *id, *full, bounds, &lists);
                done += 1;
            }
            v.waiting = list.len() - done;
            v.set.drop_blocks(|(x, z)| (x - middle.0).abs().max((z - middle.1).abs()) <= reach + 1);
            c.world.trim(middle, ((2 * reach + 3) * (2 * reach + 3)) as usize);
        } else { v.waiting = 0; }
        let set = if indoors { &mut v.room } else { &mut v.set };
        let half = if c.mode().from_above() { f64::from(c.zoom) } else { 150.0 };
        set.live(&state, &c.moving(focus, eye.at.map(f64::from), half, seconds));
        let p = c.preset;
        let scale = ui.ctx().pixels_per_point().min(p.dpr.unwrap_or(1.0) as f32);
        let size = picture_size((rect.width(), rect.height()), p.height as u32, scale);
        let image = gpu.draw(&state, set, size, &eye, &Air::from(c.light()), Look { dither: p.dither, windows: p.windows, snap: p.snap, smooth: p.smooth }, if c.still { 0.0 } else { seconds as f32 });
        let paint = ui.painter().with_clip_rect(rect);
        paint.image(image, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
        if c.labels {
            let page = |q: (f32, f32)| pos2(rect.center().x + q.0 * rect.width() / 2.0, rect.center().y - q.1 * rect.height() / 2.0);
            let seen = |q: [f32; 3]| eye.project(q).filter(|q| q.0.abs() < 1.0 && q.1.abs() < 1.0).map(page);
            for (at, words) in c.people_names(focus) { if let Some(q) = seen(at) { edged(&paint, q, Align2::CENTER_BOTTOM, &words, FontId::proportional(12.0), ink(0xbaf4d1)); } }
            if !indoors {
                let mut taken: Vec<Rect> = vec![];
                for b in c.world.signs(focus.0, focus.1, if c.mode().from_above() { (half * 2.0).min(400.0) } else { 150.0 }).iter().take(p.labels as usize) {
                    let Some(q) = seen([(b.x as f64 + b.w as f64 / 2.0) as f32, b.h.min(30) as f32 + 3.0, (b.z as f64 + b.d as f64 / 2.0) as f32]) else { continue };
                    if !label_clear(q.x - rect.left(), q.y - rect.top(), rect.height(), true) { continue; }
                    let words = paint.layout_no_wrap(b.name.clone(), FontId::proportional(12.0), Color32::PLACEHOLDER);
                    let plate = Rect::from_center_size(q - vec2(0.0, words.size().y / 2.0), words.size() + vec2(10.0, 4.0));
                    // The nearer name is read; one that would lie over it is left out.
                    if taken.iter().any(|t| t.intersects(plate)) { continue; }
                    paint.rect_filled(plate, 4.0, Color32::from_rgba_unmultiplied(10, 12, 18, 200));
                    paint.galley(plate.min + vec2(5.0, 2.0), words, ink(if opens_of(b).is_some() { 0xffe7a8 } else { 0xc7cad3 }));
                    taken.push(plate);
                }
            }
        }
        if v.waiting > 0 || !c.still { ui.ctx().request_repaint(); }
    }
    fn city_flat(&mut self, ui: &mut egui::Ui, v: &mut CityView, rect: Rect, r: &egui::Response) {
        v.waiting = 0;
        let c = &mut v.city;
        let scale = f64::from((rect.height() / (2.0 * c.zoom)).clamp(0.3, 6.0));
        if r.dragged() { let d = r.drag_delta(); c.pan.0 -= f64::from(d.x) / scale; c.pan.1 -= f64::from(d.y) / scale; }
        if r.hovered() { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { c.closer((-w / 300.0).exp()); } }
        let middle = (c.me.x + c.pan.0, c.me.z + c.pan.1);
        if r.clicked() { if let Some(p) = r.interact_pointer_pos() { c.card = c.world.pick(middle.0 + f64::from(p.x - rect.center().x) / scale, middle.1 + f64::from(p.y - rect.center().y) / scale); } }
        draw_map(&ui.painter().with_clip_rect(rect), rect, c, middle, scale, true);
    }
}
/// The city from above: blocks, buildings, the monorail, the districts' names and the walker.
fn draw_map(p: &egui::Painter, rect: Rect, c: &City, (x, z): (f64, f64), scale: f64, names: bool) {
    p.rect_filled(rect, 0.0, ink(0x14161c));
    let half = (f64::from(rect.width()) / 2.0 / scale, f64::from(rect.height()) / 2.0 / scale);
    let to = |mx: f64, mz: f64| rect.center() + vec2(((mx - x) * scale) as f32, ((mz - z) * scale) as f32);
    let Some(tiles) = flat_map(&c.world, (x, z), half, c.card.as_ref().map(|b| b.id.as_str())) else { return };
    let mut mesh = egui::Mesh::default();
    for ([mx, mz, w, d], ink_) in tiles { let a = to(mx, mz); mesh.add_colored_rect(Rect::from_min_size(a, vec2(((w * scale) as f32).max(1.0), ((d * scale) as f32).max(1.0))), ink(ink_)); }
    let line = to(0.0, MONORAIL.z).y;
    if line > rect.top() - 4.0 && line < rect.bottom() + 4.0 {
        mesh.add_colored_rect(Rect::from_min_max(pos2(rect.left(), line - 1.0), pos2(rect.right(), line + 1.0)), ink(0xc9a7ff));
        let grid = liminal_city::districts::district_at(chunk_of(x), MONORAIL.cz).grid.0;
        for s in monorail_stops(&c.world.seed, None, grid) { mesh.add_colored_rect(Rect::from_center_size(to(s.x, MONORAIL.z), vec2(6.0, 6.0)), ink(0xc9a7ff)); }
    }
    p.add(mesh);
    if names { for d in districts() {
        let b = district_bounds(d.grid);
        let (a, z) = (to(b.x0 as f64, b.z0 as f64), to(b.x1 as f64, b.z1 as f64));
        let (area, tone) = (Rect::from_min_max(a, z), u32::from_str_radix(d.color.trim_start_matches('#'), 16).unwrap_or(0xffffff));
        if !area.intersects(rect) { continue; }
        p.rect_stroke(area, 0.0, egui::Stroke::new(1.0, ink(tone)), egui::StrokeKind::Inside);
        let words = p.layout_no_wrap(d.name.to_owned(), FontId::proportional(12.0), ink(0xf4f1e6));
        let plate = Rect::from_center_size(area.center(), words.size() + vec2(10.0, 4.0));
        p.rect_filled(plate, 0.0, Color32::from_rgba_unmultiplied(10, 12, 18, 200));
        p.galley(plate.min + vec2(5.0, 2.0), words, Color32::WHITE);
    } }
    let (me, yaw) = (to(c.me.x, c.me.z), c.me.yaw as f32);
    let tip = |turn: f32, long: f32| me + vec2((yaw + turn).sin() * long, -(yaw + turn).cos() * long);
    p.add(egui::Shape::convex_polygon(vec![tip(0.0, 7.0), tip(2.5, 5.0), tip(-2.5, 5.0)], ink(0xffe7a8), egui::Stroke::new(1.0, Color32::BLACK)));
}
fn keys(ui: &egui::Ui, c: &mut City) {
    if ui.ctx().egui_wants_keyboard_input() { return; }
    let down = |k: Key| ui.input(|i| i.key_down(k));
    let hit = |k: Key| ui.input(|i| i.key_pressed(k));
    let held = Input { forward: down(Key::W) || down(Key::ArrowUp), back: down(Key::S) || down(Key::ArrowDown), left: down(Key::A), right: down(Key::D), turn_left: down(Key::ArrowLeft), turn_right: down(Key::ArrowRight), sprint: ui.input(|i| i.modifiers.shift), rise: down(Key::Space), sink: down(Key::C) };
    if c.step(held, ui.input(|i| f64::from(i.stable_dt.min(0.25)))) { ui.ctx().request_repaint(); }
    if hit(Key::E) || hit(Key::Enter) { c.look_around(); c.use_near(); }
    if hit(Key::R) { c.look_around(); c.in_or_out(); }
    if hit(Key::V) { c.next_camera(); }
    if hit(Key::M) { c.map(); }
    if hit(Key::T) { c.travel = if c.travel.is_some() { None } else { Some(String::new()) }; }
    if hit(Key::Home) { c.home(); }
    if hit(Key::Escape) { c.travel = None; c.rides = None; c.card = None; }
    if hit(Key::Plus) || hit(Key::Equals) { c.closer(1.0 / 1.2); }
    if hit(Key::Minus) { c.closer(1.2); }
}
/// The row of controls over the picture.
fn bar(ui: &mut egui::Ui, c: &mut City) {
    ui.horizontal_wrapped(|ui| {
        let steady = c.flat || c.room().is_some();
        if ui.add_enabled(!steady, egui::Button::new(format!("Camera: {}", c.mode().name()))).on_hover_text("V").clicked() { c.next_camera(); }
        if ui.button("Map").on_hover_text("M").clicked() { c.map(); }
        if ui.button("Travel").on_hover_text("T").clicked() { c.travel = Some(String::new()); }
        let mut soon = false;
        egui::ComboBox::from_id_salt("look").selected_text(if c.flat { "2D map" } else { c.preset.label }).show_ui(ui, |ui| {
            // The Cinematic look has a renderer of its own, which has not been moved over.
            for p in presets().iter().filter(|p| !p.fine) { if ui.selectable_label(!c.flat && c.preset.id == p.id, p.label).clicked() { c.preset = p; c.flat = false; } }
            if ui.selectable_label(c.flat, "2D map (lightest)").clicked() { c.leave(); c.flat = true; }
        });
        for (id, list, now) in [("hour", &CLOCKS[..], &mut c.clock), ("weather", &WEATHERS[..], &mut c.weather)] {
            let words = |w: &str| match w { "local" => "Local hour".to_owned(), "auto" => "Weather of the day".into(), w => { let mut s = w.to_owned(); s[..1].make_ascii_uppercase(); s } };
            egui::ComboBox::from_id_salt(id).selected_text(words(now)).show_ui(ui, |ui| for w in list { soon |= ui.selectable_value(now, *w, words(w)).changed(); });
        }
        if soon { c.air_soon(); }
        ui.checkbox(&mut c.labels, "Names");
        ui.checkbox(&mut c.traffic, "Traffic").on_hover_text("Scenery: it carries nobody.");
        ui.checkbox(&mut c.passers, "Passers-by").on_hover_text(liminal_city::people::PASSERBY_LABEL);
        let less = crate::panels::hold(ui.ctx(), &mut c.still, &mut c.held);
        ui.add_enabled(!less, egui::Checkbox::new(&mut c.still, "Hold still")).on_hover_text("Nothing moves by itself.");
    });
}
/// The place and the sky, the small map, what is within reach, and the lists and cards that are open.
fn hud(ui: &mut egui::Ui, c: &mut City, rect: Rect) {
    let p = ui.painter().with_clip_rect(rect);
    edged(&p, rect.min + vec2(12.0, 10.0), Align2::LEFT_TOP, &c.place_name(), FontId::proportional(18.0), ink(PAPER));
    edged(&p, rect.min + vec2(12.0, 33.0), Align2::LEFT_TOP, &c.sky.words, FontId::proportional(12.0), ink(QUIET));
    if c.room().is_none() && !c.flat && c.mode() != Mode::Top {
        let small = Rect::from_min_size(rect.min + vec2(12.0, 54.0), vec2(168.0, 168.0));
        draw_map(&p.with_clip_rect(small), small, c, (c.me.x, c.me.z), 0.42, false);
        p.rect_stroke(small, 0.0, egui::Stroke::new(1.0, ink(0x6b6f80)), egui::StrokeKind::Outside);
        if ui.interact(small, egui::Id::unique("minimap"), Sense::click()).on_hover_text("The map from above (M)").clicked() { c.map(); }
    }
    edged(&p, rect.left_bottom() + vec2(12.0, -8.0), Align2::LEFT_BOTTOM, "W A S D walk · arrow keys turn · Shift sprints · E uses · R goes inside · V camera · M map · T travel · traffic and passers-by are scenery", FontId::proportional(12.0), ink(QUIET));
    if let Some((_, words, can)) = c.near.clone() {
        let words = if can { format!("E · {words}") } else { words };
        let wide = p.layout_no_wrap(words.clone(), FontId::proportional(15.0), Color32::WHITE).size().x + 28.0;
        let at = Rect::from_center_size(pos2(rect.center().x, rect.bottom() - 48.0), vec2(wide, 30.0));
        if ui.put(at, egui::Button::new(RichText::new(words).size(15.0).color(ink(if can { 0xffe7a8 } else { QUIET }))).fill(ink(0x1f1b38))).clicked() && can { c.use_near(); }
    }
    let mut go: Option<Goal> = None;
    let mut open = true;
    if let Some((title, list)) = &c.rides {
        egui::Window::new(title).id(egui::Id::unique("rides")).anchor(Align2::CENTER_CENTER, vec2(0.0, 0.0)).collapsible(false).open(&mut open).show(ui.ctx(), |ui| { ui.label(RichText::new("Where to?").color(ink(QUIET))); egui::ScrollArea::vertical().max_height(300.0).show(ui, |ui| for (words, goal) in list { if ui.button(words).clicked() { go = Some(goal.clone()); } }); });
        if !open { c.rides = None; }
    }
    if let Some(mut words) = c.travel.clone() {
        let (list, mut open) = (c.find(&words), true);
        egui::Window::new("Fast travel").anchor(Align2::CENTER_CENTER, vec2(0.0, 0.0)).collapsible(false).open(&mut open).show(ui.ctx(), |ui| {
            ui.add(egui::TextEdit::singleline(&mut words).hint_text("Building, station or stop"));
            egui::ScrollArea::vertical().max_height(300.0).min_scrolled_width(260.0).show(ui, |ui| for (name, goal) in &list { if ui.button(name).clicked() { go = Some(goal.clone()); } });
        });
        if open { c.travel = Some(words); } else { c.travel = None; }
    }
    if let Some(b) = c.card.clone() {
        let (mut open, mut act) = (true, None);
        egui::Window::new(&b.name).id(egui::Id::unique("building")).default_pos(rect.right_top() + vec2(-282.0, 10.0)).default_width(256.0).constrain_to(rect).resizable(false).open(&mut open).show(ui.ctx(), |ui| {
            if let Some(k) = type_of(&b.kind) { ui.label(RichText::new(format!("{} · {} floors{}", k.label, b.floors, if k.fiction { " · fiction" } else { "" })).color(ink(QUIET))); ui.label(&k.about); }
            let why = closed_reason(&b);
            if let Some(w) = &why { ui.label(w); }
            ui.horizontal_wrapped(|ui| {
                if why.is_none() && ui.button(opens_of(&b).map_or("Open".into(), |o| format!("Open {}", liminal_city::looks::opens_label(&o)))).clicked() { act = Some(0); }
                if ui.button("Go there").clicked() { act = Some(1); }
                if ui.add_enabled(!c.flat, egui::Button::new("Go inside")).clicked() { act = Some(2); }
            });
            ui.label(RichText::new(route_to(&c.world.seed, None, (c.me.x, c.me.z), &b).words).small().color(ink(QUIET)));
        });
        match act { Some(0) => c.open(&b), Some(1) => go = Some(Goal::Building(b)), Some(2) => { c.leave(); c.enter(&b); } _ => if !open { c.card = None; } }
    }
    if let Some(goal) = go { c.go(&goal); ui.ctx().request_repaint(); }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn agents_stand_where_their_record_puts_them() {
        let row = |v: Value| if let Value::Object(m) = v { m } else { unreachable!() };
        let r = Reading { agents: vec![
            row(json!({ "id": "a", "name": "Ada", "profession": "Engineer", "state": "working", "avatar": "{\"skin\":\"#aa8866\"}", "provider": "{\"kind\":\"scripted\"}" })),
            row(json!({ "id": "b", "name": "Bo", "profession": "Archivist", "state": "approval", "avatar": "", "provider": "" })),
        ], tasks: vec![row(json!({ "agent_id": "a", "status": "working", "title": "Fix the lift" }))], ..Reading::default() };
        let mut c = City::new();
        c.people = people_of(&record(&r), &liminal_city::generate::directory(&c.world.seed, None), None);
        let (ada, bo) = (&c.people[0], &c.people[1]);
        assert!(ada.place.inside && ada.line.contains("Fix the lift"), "{}", ada.line);
        assert_eq!((bo.place.inside, bo.pose.words()), (false, "waiting for you"));
        assert_eq!(c.people_names((bo.place.x, bo.place.z)).len(), 1, "who works indoors is not seen from the street");
        assert!(record(&Reading::default())["agents"].as_array().is_some_and(Vec::is_empty));
    }
}
