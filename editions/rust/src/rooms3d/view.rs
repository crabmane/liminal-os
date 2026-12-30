//! The 3D rooms in the window. What is pressed here is done by `Visit`; the city and a tool are opened by the app.
use super::places::{self, Place};
use super::{Held, Panel, Visit, Where, NO_PROFILE};
use crate::app::{ink, App, View, PAPER, QUIET};
use crate::gpu::{picture_size, Air, Gpu, Look, Set};
use crate::maps::{edged, no_card};
use crate::panels;
use crate::view3d::{eyes, Eye};
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Key, Rect, RichText, Sense, Ui};
use liminal_base::{Clock, Res};
use liminal_worlds::freight::{CONTROLS, PADS};
use liminal_worlds::traveler::Kept;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::Duration;

/// The angle of view of each place's camera, in degrees.
const FOV: [f32; 3] = [75.0, 65.0, 59.0];
const STAND: [f32; 14] = [0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0];
#[derive(Default)]
pub struct Rooms { pub visit: Visit, /** The profile the visit belongs to, and whether it may be written. */ of: Option<(Option<PathBuf>, bool)>, sets: [Set; 3], /** Which edition of the mall is with the renderer, and whether the other two are. */ built: [u64; 3], court: Option<Place>, roofs: Option<Place>, still: bool, held: bool, pitch: f32 }
/// Something for the app to do.
enum Ask { City, Layout(String) }

fn button(ui: &mut Ui, can: bool, words: &str) -> bool { ui.add_enabled(can, egui::Button::new(words)).clicked() }
fn line(ui: &mut Ui, label: &str, text: &mut String) { let l = ui.label(RichText::new(label).size(12.0).color(ink(QUIET))); ui.add(egui::TextEdit::singleline(text).char_limit(1000).desired_width(f32::INFINITY)).labelled_by(l.id); }

impl App {
    pub(crate) fn rooms_3d(&mut self, ui: &mut Ui, frame: &mut eframe::Frame) {
        let mut r = self.rooms3d.take().unwrap_or_default();
        let of = (self.desk.as_ref().map(|d| d.root.clone()), self.desk.as_ref().is_some_and(|d| !d.look));
        if r.of.as_ref() != Some(&of) { r.visit = Visit::new(of.0.as_deref(), of.1); r.of = Some(of); r.built[0] = 0; }
        let (seconds, dt) = ui.input(|i| (i.time, i.stable_dt.min(0.1)));
        let less = panels::hold(ui.ctx(), &mut r.still, &mut r.held);
        keys(ui, &mut r, dt);
        bar(ui, &mut r, less);
        let (rect, drag) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        if drag.dragged() && r.visit.tour.is_none() {
            let d = drag.drag_delta();
            match r.visit.at { Where::Mall => r.visit.me.yaw += d.x * 0.005, Where::Court => r.visit.court.yaw += d.x * 0.005, Where::Flight => {} }
            r.pitch = (r.pitch - d.y * 0.004).clamp(-1.0, 1.0);
        }
        if frame.wgpu_render_state().is_some() { self.draw_rooms(ui, frame, &mut r, rect, seconds); } else { no_card(ui, rect, "The notebook, the card, the directory and the reports still work."); }
        let ask = hud(ui, &mut r.visit, rect, &mut self.say);
        self.rooms3d = Some(r);
        match ask {
            Some(Ask::City) => self.view = View::City,
            Some(Ask::Layout(path)) => match self.visit_layout(&path) { Ok(words) => { self.say = words; self.view = View::City; } Err(e) => self.say = e.0 },
            None => {}
        }
    }
    fn draw_rooms(&mut self, ui: &Ui, frame: &eframe::Frame, r: &mut Rooms, rect: Rect, seconds: f64) {
        let Some(state) = frame.wgpu_render_state().cloned() else { return };
        let gpu = self.gpu.get_or_insert_with(|| Gpu::new(&state.device));
        let (n, aspect) = (r.visit.at as usize, rect.width() / rect.height().max(1.0));
        let stand = |id: &str| BTreeMap::from([(id.to_owned(), vec![STAND])]);
        let clock = Clock::system();
        let hour = clock.local(clock.now());
        let (eye, air, place): (Eye, Air, &Place) = match r.visit.at {
            Where::Mall => {
                let (place, edition) = r.visit.mall();
                if r.built[0] != edition { r.sets[0].fix(&state.device, &place.lists); r.built[0] = edition; }
                let me = r.visit.me;
                (eyes([me.x, 1.5, me.z], me.yaw, r.pitch - 0.14, aspect, 80.0, FOV[0]), places::mall_air(), place)
            }
            Where::Court => {
                let place = r.court.get_or_insert_with(places::court);
                if r.built[1] == 0 { r.sets[1].fix(&state.device, &place.lists); r.sets[1].models.add(&state.device, "court", &place.mesh); r.sets[1].models.stand(&state.device, &stand("court")); r.built[1] = 1; }
                let (at, yaw, pitch) = r.visit.court_eye();
                let rain = if r.still { vec![] } else { places::rain(at, seconds) };
                r.sets[1].live(&state, &[rain, vec![], vec![], vec![]]);
                (eyes(at, yaw, pitch + if r.visit.tour.is_some() { 0.0 } else { r.pitch }, aspect, 140.0, FOV[1]), places::court_air(hour.hour() as f32 + hour.minute() as f32 / 60.0), place)
            }
            Where::Flight => {
                let place = r.roofs.get_or_insert_with(places::roofs);
                if r.built[2] == 0 { r.sets[2].fix(&state.device, &place.lists); r.built[2] = 1; }
                let f = &r.visit.flight;
                let (posts, ship) = places::shuttle(f.at, f.velocity, f.loaded(), (!f.finished).then(|| PADS[f.stop % PADS.len()]));
                r.sets[2].live(&state, &[posts, vec![], vec![], vec![]]);
                r.sets[2].models.add(&state.device, "shuttle", &ship);
                r.sets[2].models.stand(&state.device, &stand("shuttle"));
                // From behind and above, looking at a point three metres ahead of the shuttle.
                (eyes([f.at[0], f.at[1] + 7.5, f.at[2] + 10.8], 0.0, -(7.5f32 / 13.8).atan(), aspect, 160.0, FOV[2]), places::roofs_air(), place)
            }
        };
        let size = picture_size((rect.width(), rect.height()), 0, ui.ctx().pixels_per_point().min(2.0));
        let image = gpu.draw(&state, &mut r.sets[n], size, &eye, &air, Look { dither: false, windows: false, snap: false, smooth: true }, if r.still { 0.0 } else { seconds as f32 });
        let paint = ui.painter().with_clip_rect(rect);
        paint.image(image, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
        for s in &place.signs {
            if s.faces * (eye.at[2] - s.at[2]) < 0.0 || !place.sees(eye.at, s.at) { continue; }
            let far = [0, 1, 2].map(|i| (eye.at[i] - s.at[i]).powi(2)).iter().sum::<f32>().sqrt().max(0.5);
            let high = (s.high / far * rect.height() / (2.0 * (FOV[n].to_radians() / 2.0).tan()) * 0.8).round();
            let Some((x, y)) = eye.project(s.at).filter(|q| q.0.abs() < 1.3 && q.1.abs() < 1.3 && high >= 7.0) else { continue };
            edged(&paint, pos2(rect.center().x + x * rect.width() / 2.0, rect.center().y - y * rect.height() / 2.0), Align2::CENTER_CENTER, &s.words, FontId::proportional(high.min(150.0)), ink(s.ink));
        }
        let moves = match r.visit.at { Where::Mall => false, Where::Court => !r.still || r.visit.tour.is_some(), Where::Flight => !r.visit.flight.paused && !r.visit.flight.finished };
        if moves { ui.ctx().request_repaint(); } else { ui.ctx().request_repaint_after(Duration::from_secs(1)); }
    }
}
fn keys(ui: &Ui, r: &mut Rooms, dt: f32) {
    let v = &mut r.visit;
    let hit = |k: Key| ui.input(|i| i.key_pressed(k));
    // Escape is heard in a field too: it leaves the panel, and the draft stays.
    if hit(Key::Escape) && !egui::Popup::is_any_open(ui.ctx()) {
        if v.panel.is_some() { v.close(); ui.memory_mut(|m| if let Some(f) = m.focused() { m.surrender_focus(f); }); } else if v.at != Where::Mall { v.back(); }
        return;
    }
    if v.tour.is_some() && ui.input(|i| i.events.iter().any(|e| matches!(e, egui::Event::Key { pressed: true, repeat: false, .. }))) { v.tour = None; return; }
    if let Some(t) = &mut v.tour { *t += dt * 0.09; return; }
    if v.panel.is_some() || ui.ctx().egui_wants_keyboard_input() { return; }
    let down = |a: &[Key]| f32::from(u8::from(ui.input(|i| a.iter().any(|k| i.key_down(*k)))));
    let held = Held { ahead: down(&[Key::W, Key::ArrowUp]) - down(&[Key::S, Key::ArrowDown]), side: down(&[Key::D, Key::ArrowRight]) - down(&[Key::A, Key::ArrowLeft]), turn: down(&[Key::E]) - down(&[Key::Q]) };
    if v.at == Where::Flight {
        // Tab pauses and Space lifts here, so no button may hold the keyboard. Every button has a key of its own.
        ui.memory_mut(|m| if let Some(f) = m.focused() { m.surrender_focus(f); });
        if hit(Key::R) { v.flight = Default::default(); }
        if hit(Key::P) { v.flight.assist(); }
        if hit(Key::Tab) { v.flight.pause(); }
        let lift = down(&[Key::Space]) - f32::from(u8::from(ui.input(|i| i.modifiers.shift)));
        v.flight.steer([held.side, lift, -held.ahead], f64::from(dt));
        return;
    }
    if v.step(held, dt) { ui.ctx().request_repaint(); }
    if hit(Key::F) { if let Some((p, _)) = v.near() { v.open(p); } }
}
fn bar(ui: &mut Ui, r: &mut Rooms, less: bool) {
    let v = &mut r.visit;
    ui.horizontal_wrapped(|ui| match v.at {
        Where::Mall => {
            if ui.button("Open notebook").clicked() { v.open(Panel::Note); }
            if ui.button("Traveler card").clicked() { v.open(Panel::Card); }
            if ui.button("Mall directory").clicked() { v.open(Panel::Directory); }
            if ui.button("CORE report").clicked() { v.open(Panel::Report); }
        }
        Where::Court => {
            if ui.button(if v.tour.is_some() { "End the tour" } else { "Tour" }).on_hover_text("The camera goes past the road by itself. Any key ends it.").clicked() { v.tour = if v.tour.is_some() { None } else { Some(0.0) }; }
            ui.add_enabled(!less, egui::Checkbox::new(&mut r.still, "Still")).on_hover_text("No rain falls.");
            if ui.button("Return to the mall").clicked() { v.back(); }
        }
        Where::Flight => {
            let f = &mut v.flight;
            if button(ui, !f.paused && !f.finished, if f.assisted { "Pilot assist: on" } else { "Pilot assist: off" }) { f.assist(); }
            if button(ui, !f.finished, if f.paused { "Resume" } else { "Pause" }) { f.pause(); }
            if ui.button("Restart").clicked() { *f = Default::default(); }
            if ui.button("Return to the mall").clicked() { v.back(); }
        }
    });
}
/// Where one is, what is within reach, and the panel that is open.
fn hud(ui: &mut Ui, v: &mut Visit, rect: Rect, say: &mut String) -> Option<Ask> {
    let p = ui.painter().with_clip_rect(rect);
    edged(&p, rect.min + vec2(12.0, 10.0), Align2::LEFT_TOP, v.place_name(), FontId::proportional(18.0), ink(PAPER));
    let clock = Clock::system();
    let under = match v.at {
        Where::Mall => format!("Local time  {}", clock.local(clock.now()).strftime("%Y-%m-%d %H:%M:%S")),
        Where::Court => liminal_worlds::road_weather::OFFLINE.into(),
        Where::Flight => format!("{}\n{}", v.flight.readout(), v.flight.guidance().replace("-0.0 m", "0.0 m")), // a height a hair under the pad is on it
    };
    edged(&p, rect.min + vec2(12.0, 33.0), Align2::LEFT_TOP, &under, FontId::proportional(13.0), ink(QUIET));
    let help = match v.at { Where::Mall => "W A S D walk · Q E turn · drag looks around · F uses what is in reach · Esc closes a panel", Where::Court => "W A S D walk · Q E turn · drag looks around · Esc returns to the mall · the rain is scenery", Where::Flight => CONTROLS };
    edged(&p, rect.left_bottom() + vec2(12.0, -8.0), Align2::LEFT_BOTTOM, help, FontId::proportional(12.0), ink(QUIET));
    if v.at == Where::Flight {
        let map = Rect::from_min_size(pos2(rect.right() - 164.0, rect.top() + 12.0), vec2(152.0, 152.0));
        p.rect_filled(map, 0.0, Color32::from_rgba_unmultiplied(10, 27, 36, 223));
        let to = |x: f32, z: f32| map.center() + vec2(x, z) * 2.0;
        for (i, pad) in PADS.iter().enumerate() { p.rect_filled(Rect::from_center_size(to(pad[0], pad[2]), vec2(18.0, 18.0)), 0.0, ink(if !v.flight.finished && i == v.flight.stop % PADS.len() { 0xffbf56 } else { 0x637576 })); }
        p.rect_filled(Rect::from_center_size(to(v.flight.at[0], v.flight.at[2]), vec2(8.0, 8.0)), 0.0, ink(0xdbfff5));
    }
    if let (None, Some((panel, words))) = (v.panel, v.near()) {
        let words = format!("F · {words}");
        let wide = p.layout_no_wrap(words.clone(), FontId::proportional(15.0), Color32::WHITE).size().x + 28.0;
        if ui.put(Rect::from_center_size(pos2(rect.center().x, rect.bottom() - 48.0), vec2(wide, 30.0)), egui::Button::new(RichText::new(words).size(15.0).color(ink(0xffe7a8))).fill(ink(0x1f1b38))).clicked() { v.open(panel); }
    }
    let panel = v.panel?;
    let title = match panel { Panel::Note => "Local notebook", Panel::Card => "Traveler card", Panel::Directory => "Mall directory", Panel::Report => "CORE report" };
    let (mut open, mut ask) = (true, None);
    egui::Window::new(title).id(egui::Id::unique(("rooms-3d", title))).default_pos(rect.min + vec2(12.0, 58.0)).default_width(420.0).constrain_to(rect).collapsible(false).open(&mut open).show(ui.ctx(), |ui| egui::ScrollArea::vertical().max_height((rect.height() - 120.0).max(140.0)).show(ui, |ui| match panel {
        Panel::Note => note(ui, v, say), Panel::Card => card(ui, v, say), Panel::Report => report(ui, v), Panel::Directory => ask = directory(ui, v),
    }));
    if !open { v.close(); }
    ask
}
/// Shows what was done, or why not.
fn tell(say: &mut String, done: Res<String>) { *say = done.unwrap_or_else(|e| e.0); }
pub(super) fn note(ui: &mut Ui, v: &mut Visit, say: &mut String) {
    let name = ui.label(v.note.status());
    let edit = v.note.editable();
    ui.add_enabled(edit, egui::TextEdit::multiline(&mut v.note.text).desired_rows(7).desired_width(f32::INFINITY)).labelled_by(name.id);
    if !v.writes() { ui.label(RichText::new(NO_PROFILE).size(12.0).color(ink(QUIET))); }
    let can = edit && v.writes();
    let pressed = ui.input_mut(|i| i.consume_shortcut(&egui::KeyboardShortcut::new(egui::Modifiers::COMMAND, Key::S)));
    if (button(ui, can, "Save note locally") || pressed) && can { let done = v.save_note(); tell(say, done); }
    ui.collapsing("Bring in a note of the Godot 3D edition", |ui| {
        ui.label(RichText::new("Its one note is the file archive-preview-v1.txt in that edition's own folder. It is only read, and its words become a draft here.").size(12.0).color(ink(QUIET)));
        line(ui, "Note file, whole path", &mut v.path[0]);
        if button(ui, can && !v.path[0].trim().is_empty(), "Bring this note in") { let done = v.bring_note(&v.path[0].clone()); tell(say, done); }
    });
}
pub(super) fn card(ui: &mut Ui, v: &mut Visit, say: &mut String) {
    ui.label(&v.card_said);
    let can = v.card != Kept::Unreadable;
    let mut chosen = None;
    for (i, e) in v.offered.iter().enumerate() { if ui.selectable_label(i == v.chosen, e.listed()).clicked() { chosen = Some(i); } }
    if let Some(i) = chosen { v.choose(i); }
    if v.can_sign_in() && ui.button("Sign in").clicked() { if let Err(e) = v.sign_in() { *say = e.0; } }
    if matches!(v.card, Kept::Here { .. }) && button(ui, v.writes(), "Sign out") { if let Err(e) = v.sign_out() { *say = e.0; } }
    if !v.writes() { ui.label(RichText::new(NO_PROFILE).size(12.0).color(ink(QUIET))); }
    if !can { return; }
    line(ui, "Crew file (.json), whole path", &mut v.path[1]);
    if button(ui, !v.path[1].trim().is_empty(), "Read this crew file") { if let Err(e) = v.read_crew(&v.path[1].clone()) { *say = e.0; } }
    ui.collapsing("Bring in a card of the Godot 3D edition", |ui| {
        ui.label(RichText::new("The card is the file traveler-v1.json in that edition's own folder. It is only read, and offered here to sign in.").size(12.0).color(ink(QUIET)));
        line(ui, "Card file, whole path", &mut v.path[2]);
        if button(ui, !v.path[2].trim().is_empty(), "Read this card") { if let Err(e) = v.bring_card(&v.path[2].clone()) { *say = e.0; } }
    });
}
pub(super) fn report(ui: &mut Ui, v: &mut Visit) {
    ui.label(&v.report);
    line(ui, "CORE report (.json), whole path", &mut v.path[3]);
    if button(ui, !v.path[3].trim().is_empty(), "Read this report") { v.read_report(&v.path[3].clone()); }
    ui.label(RichText::new("The tasks of this app are in its own records: the Command Center and the city show them as they are now. Asking a running desktop edition over this computer's own network is not in this edition.").size(12.0).color(ink(QUIET)));
}
fn directory(ui: &mut Ui, v: &mut Visit) -> Option<Ask> {
    let mut ask = None;
    ui.label(format!("You are in: {}", if v.in_atrium() { "Central Atrium" } else { "Archive 01" }));
    ui.label(RichText::new("Two open rooms. Walk through the doorway or use these shortcuts. Other wings are closed. CORE reports are read-only snapshots; no agents run here.").size(12.0).color(ink(QUIET)));
    if ui.button("Visit Central Atrium").clicked() { v.go_atrium(); }
    if ui.button("Return to Archive 01").clicked() { v.go_archive(); }
    if ui.button("Open notebook here").clicked() { v.open(Panel::Note); }
    if ui.button("Open traveler card here").clicked() { v.open(Panel::Card); }
    if ui.button("Inspect CORE report").clicked() { v.open(Panel::Report); }
    if ui.button("Roofline Express · flight simulation").clicked() { v.go_flight(); }
    if ui.button("Motor Court · a walk in the rain").clicked() { v.go_court(); }
    if ui.button("Infinite City · walk the districts").clicked() { ask = Some(Ask::City); }
    ui.collapsing("Walk a city layout without keeping it", |ui| {
        ui.label(RichText::new("A layout saved in City Hall is shown for this visit. Your own city stays as it is.").size(12.0).color(ink(QUIET)));
        line(ui, "Layout file (.json), whole path", &mut v.path[4]);
        if button(ui, !v.path[4].trim().is_empty(), "Walk this layout") { ask = Some(Ask::Layout(v.path[4].clone())); }
    });
    ask
}
/// Begins somewhere else than at the archive's desk, for a picture.
impl Rooms { pub fn start(&mut self, at: &str) { match at { "court" => self.visit.go_court(), "flight" => self.visit.go_flight(), "atrium" => self.visit.go_atrium(), _ => {} } } }
