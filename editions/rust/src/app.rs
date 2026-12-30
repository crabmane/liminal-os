//! The window: the station in 2D or 3D on the left, the desk on the right. Both views show the same
//! scene, read from a private copy of a saved profile or, without one, the untouched default station.
use crate::gpu::{Gpu, EVENING};
use crate::profile::{self, Copy};
use crate::view3d::{overseer, Eye, Walker};
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Key, Rect, RichText, Sense, TextureHandle};
use liminal_city::{find_panels, PANELS};
use liminal_core::reading::{text, Reading};
use liminal_station::art::{self, describe, Label, Scene};
use liminal_station::geo::{self, Camera, Tile, ROOMS, VIEW};
use liminal_station::solid;
use std::path::PathBuf;
use std::sync::mpsc;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum View { Flat, Solid, Walk }
/// What the command line may ask for when it opens the window.
#[derive(Default, Debug, Clone)]
pub struct Start { pub profile: Option<PathBuf>, pub world: Option<String>, pub view: Option<View>, /** Saves a picture of the window here, then closes it. */ pub shot: Option<PathBuf>, pub at: Option<Tile> }

fn ink(c: u32) -> Color32 { let [_, r, g, b] = c.to_be_bytes(); Color32::from_rgb(r, g, b) }
const PAPER: u32 = 0xe9e4f7;
const QUIET: u32 = 0xa9a3c4;

pub struct App {
    start: Start, copy: Option<Copy>, reading: Option<Reading>, scene: Scene, view: View, camera: Camera, walker: Walker, turn: f32, half: f32,
    picked: Option<String>, say: String, find: String, path: String, panel: Option<&'static str>,
    /// The 2D picture and what it was painted for.
    flat: Option<(TextureHandle, Vec<Label>, Camera, usize, (f64, f64), [usize; 2])>, revision: usize,
    gpu: Option<Gpu>, texture: Option<egui::TextureId>, built: Option<(usize, i32, i32)>, names: Vec<([f32; 3], String, u32)>,
    frames: u32, shot: Option<mpsc::Receiver<std::sync::Arc<egui::ColorImage>>>,
}
impl App {
    pub fn new(cc: &eframe::CreationContext<'_>, start: Start) -> Self {
        let mut style = egui::Visuals::dark();
        style.panel_fill = ink(0x17142a); style.window_fill = ink(0x1f1b38); style.override_text_color = Some(ink(PAPER)); style.extreme_bg_color = ink(0x0f0d1f);
        style.selection.bg_fill = ink(0x6b5aa8); style.hyperlink_color = ink(0xffc999);
        cc.egui_ctx.set_visuals(style);
        let mut app = Self {
            copy: None, reading: None, scene: Scene::new("after-hours", "default"), view: start.view.unwrap_or(View::Flat), camera: Camera::default(), walker: Walker { x: 11.0, z: 17.0, yaw: 0.5, pitch: -0.05 }, turn: std::f32::consts::FRAC_PI_4, half: 13.0,
            picked: None, say: String::new(), find: String::new(), path: String::new(), panel: None, flat: None, revision: 0, gpu: None, texture: None, built: None, names: Vec::new(), frames: 0, shot: None, start,
        };
        if let Some(p) = app.start.profile.clone() { let world = app.start.world.clone(); app.open(p, world.as_deref()); } else if let Some(p) = profile::usual_place() { app.path = p.display().to_string(); }
        if let Some(at) = app.start.at { app.select(at); app.camera.focus = (f64::from(at.0) + 0.5, f64::from(at.1) + 0.5); let (x, z) = solid::middle(at); (app.walker.x, app.walker.z) = (x, z); }
        app
    }
    fn open(&mut self, from: PathBuf, world: Option<&str>) {
        match Copy::take(&from).and_then(|c| Ok((c.read(world, None)?, c))) {
            Ok((r, c)) => { self.say = format!("Showing a copy of {}. The saved profile itself was only read.", r.label); self.copy = Some(c); self.show(r); }
            Err(e) => self.say = profile::refused(&e),
        }
    }
    fn show(&mut self, r: Reading) {
        let selected = self.scene.selected;
        self.scene = profile::scene(&r);
        self.scene.selected = if self.scene.world.walkable(selected.0, selected.1) { selected } else { (5, 8) };
        self.reading = Some(r); self.picked = None; self.revision += 1;
    }
    fn select(&mut self, at: Tile) {
        self.scene.selected = at;
        self.picked = art::crew_spots(&self.scene.crew).into_iter().find(|(_, p)| *p == at).map(|(i, _)| self.scene.crew[i].id.clone());
        if let Some(r) = describe(&self.scene, at.0, at.1).room { self.scene.room = r.into(); }
        self.panel = None; self.revision += 1;
    }
    fn go(&mut self, id: &str) { if let Some(r) = geo::room(id) { self.select(r.at); self.camera.focus = geo::HOME; self.walker = Walker { x: solid::middle(r.at).0, z: solid::middle(r.at).1, ..self.walker }; } }

    fn top(&mut self, ui: &mut egui::Ui) {
        ui.horizontal_wrapped(|ui| {
            ui.label(RichText::new("LIMINAL OS").strong().size(17.0).color(ink(0xffc999)));
            ui.label(RichText::new("native preview").small().color(ink(QUIET)));
            ui.separator();
            for (v, name) in [(View::Flat, "2D mall"), (View::Solid, "3D mall"), (View::Walk, "Walk in 3D")] { if ui.selectable_label(self.view == v, name).clicked() { self.view = v; } }
            ui.separator();
            let mut want = None;
            if let Some(r) = &self.reading {
                egui::ComboBox::from_id_salt("world").selected_text(&r.label).show_ui(ui, |ui| for (id, label, archived) in &r.worlds { if ui.selectable_label(*id == r.world, if *archived { format!("{label} (archived)") } else { label.clone() }).clicked() { want = Some(id.clone()); } });
                if r.paused { ui.colored_label(ink(0xffd69f), "Paused"); }
            } else { ui.label(RichText::new("Default station, no profile open").color(ink(QUIET))); }
            if let (Some(id), Some(c)) = (want, &self.copy) { match c.read(Some(&id), None) { Ok(r) => self.show(r), Err(e) => self.say = profile::refused(&e) } }
        });
    }
    fn desk(&mut self, ui: &mut egui::Ui) {
        let heading = |ui: &mut egui::Ui, t: &str| { ui.add_space(8.0); ui.label(RichText::new(t).strong().color(ink(0xffc999))); };
        if !self.say.is_empty() { ui.label(RichText::new(&self.say).color(ink(0xbaf4d1))); }
        if let Some(id) = self.panel {
            let name = PANELS.iter().find(|p| p.0 == id).map_or(id, |p| p.2);
            heading(ui, name);
            ui.label("This tool has not been moved into the native edition yet. It still works in the desktop edition.");
            if ui.button("Back to the desk").clicked() { self.panel = None; }
            return;
        }
        let at = self.scene.selected;
        let facts = describe(&self.scene, at.0, at.1);
        heading(ui, &facts.title);
        ui.label(RichText::new(format!("{} · tile {},{} · {}", facts.place, at.0, at.1, if facts.walkable { "open" } else { "not walkable" })).color(ink(QUIET)));
        for l in &facts.lines { ui.label(l); }
        if let Some(m) = self.picked.as_ref().and_then(|p| self.scene.crew.iter().find(|m| m.id == *p)) {
            heading(ui, &m.label);
            ui.label(format!("{} · {}{}", m.role, m.status, m.duty.as_deref().filter(|d| m.status == "idle" && *d != "work").map_or(String::new(), |d| format!(" · {d} (simulation)"))));
        }
        heading(ui, "Rooms");
        let mut go = None;
        ui.horizontal_wrapped(|ui| for r in &ROOMS { if ui.selectable_label(self.scene.room == r.id, RichText::new(r.label).color(ink(r.color))).clicked() { go = Some(r.id); } });
        if let Some(id) = go { self.go(id); }
        let mut pick = None;
        if let Some(r) = &self.reading {
            heading(ui, "In this world");
            for (n, one, many) in [(r.projects.len(), "saved copy", "saved copies"), (r.receipts.len(), "receipt", "receipts"), (r.jobs.len(), "night job", "night jobs"), (r.staff.len(), "crew member", "crew members"), (r.agents.len(), "agent", "agents"), (r.tasks.len(), "agent task", "agent tasks"), (r.approvals as usize, "approval waiting", "approvals waiting"), (r.buildings.len(), "building", "buildings")] { ui.label(format!("{n} {}", if n == 1 { one } else { many })); }
            if !r.projects.is_empty() { heading(ui, "Saved copies"); }
            for p in &r.projects { if ui.selectable_label(r.project.as_deref() == Some(text(p, "id")), format!("{} ({})", text(p, "label"), text(p, "mode"))).clicked() { pick = Some((r.world.clone(), text(p, "id").to_owned())); } }
            for n in &r.notes { ui.colored_label(ink(0xff8f8f), n); }
        }
        if let (Some((w, p)), Some(c)) = (pick, &self.copy) { match c.read(Some(&w), Some(&p)) { Ok(r) => self.show(r), Err(e) => self.say = profile::refused(&e) } }
        heading(ui, "Open a saved profile");
        ui.label(RichText::new("It is copied first and only the copy is opened. Close the desktop edition before you do this.").small().color(ink(QUIET)));
        ui.add(egui::TextEdit::singleline(&mut self.path).hint_text("Profile folder, or drop it on the window").desired_width(f32::INFINITY));
        if ui.add_enabled(!self.path.trim().is_empty(), egui::Button::new("Open a copy")).clicked() { let p = PathBuf::from(self.path.trim()); self.open(p, None); }
        heading(ui, "Tools");
        ui.add(egui::TextEdit::singleline(&mut self.find).hint_text("Find a tool").desired_width(f32::INFINITY));
        for (id, code, name) in find_panels(&self.find) { if ui.button(format!("{code}  {name}")).clicked() { self.panel = Some(id); } }
    }
    fn keys(&mut self, ui: &egui::Ui) {
        if ui.ctx().egui_wants_keyboard_input() { return; }
        let dt = ui.input(|i| i.stable_dt.min(0.1));
        let down = |k: Key| ui.input(|i| i.key_down(k));
        let hit = |k: Key| ui.input(|i| i.key_pressed(k));
        let axis = |a: [Key; 2], b: [Key; 2]| f32::from(u8::from(a.iter().any(|k| down(*k)))) - f32::from(u8::from(b.iter().any(|k| down(*k))));
        let (x, y) = (axis([Key::ArrowRight, Key::D], [Key::ArrowLeft, Key::A]), axis([Key::ArrowUp, Key::W], [Key::ArrowDown, Key::S]));
        if hit(Key::V) { self.view = match self.view { View::Flat => View::Solid, View::Solid => View::Walk, View::Walk => View::Flat }; }
        if x != 0.0 || y != 0.0 {
            match self.view {
                View::Walk => { let v = if down(Key::Space) { 7.0 } else { 4.0 } * dt; self.walker.step(&self.scene.world, y * v, x * v); }
                _ => self.camera.pan(f64::from(-x * 420.0 * dt), f64::from(y * 420.0 * dt)),
            }
            ui.ctx().request_repaint();
        }
        if hit(Key::Enter) || (hit(Key::E) && self.view == View::Flat) {
            let at = self.scene.selected;
            if let Some(r) = ROOMS.iter().find(|r| r.at == at) { self.say = format!("{} is here on the map. Its inside has not been moved into the native edition yet.", r.label); }
        }
        if hit(Key::Plus) || hit(Key::Equals) { self.camera.zoom = geo::clamp_zoom(self.camera.zoom * 1.25); self.half = (self.half / 1.25).clamp(5.0, 48.0); }
        if hit(Key::Minus) { self.camera.zoom = geo::clamp_zoom(self.camera.zoom / 1.25); self.half = (self.half * 1.25).clamp(5.0, 48.0); }
        if self.view != View::Flat { let t = axis([Key::E, Key::E], [Key::Q, Key::Q]) * 1.8 * dt; if t != 0.0 { if self.view == View::Walk { self.walker.yaw -= t; } else { self.turn += t; } ui.ctx().request_repaint(); } }
    }
    fn flat(&mut self, ui: &mut egui::Ui) {
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        // The drawing is fitted as fitMap does: a larger window shows more of the station.
        let s = f64::from((rect.width() / VIEW.0 as f32).min(rect.height() / VIEW.1 as f32)).clamp(0.5, 1.5);
        self.camera.pad = (((f64::from(rect.width()) / s - VIEW.0) / 2.0).max(0.0), ((f64::from(rect.height()) / s - VIEW.1) / 2.0).max(0.0));
        if r.dragged() { let d = r.drag_delta(); self.camera.pan(f64::from(d.x) / s, f64::from(d.y) / s); }
        if r.hovered() { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { self.camera.zoom = geo::clamp_zoom(self.camera.zoom * f64::from(w / 400.0).exp()); } }
        let z = geo::clamp_zoom(self.camera.zoom);
        let frame = self.camera.frame();
        if r.clicked() { if let Some(p) = r.interact_pointer_pos() { let (x, y) = (f64::from(p.x - rect.left()) / s - self.camera.pad.0, f64::from(p.y - rect.top()) / s - self.camera.pad.1); let at = self.camera.tile_at(x, y); self.select(at); } }
        if self.flat.as_ref().is_none_or(|(_, _, c, n, ..)| *c != self.camera || *n != self.revision) {
            let (canvas, labels) = art::paint(&self.scene, &self.camera, &[], self.picked.as_deref());
            let image = egui::ColorImage::from_rgba_unmultiplied([canvas.w, canvas.h], &canvas.data);
            let handle = match self.flat.take() { Some((mut h, ..)) => { h.set(image, egui::TextureOptions::NEAREST); h } None => ui.ctx().load_texture("flat", image, egui::TextureOptions::NEAREST) };
            self.flat = Some((handle, labels, self.camera, self.revision, canvas.origin, [canvas.w, canvas.h]));
        }
        let Some((handle, labels, _, _, origin, size)) = &self.flat else { return };
        let k = (z * s) as f32;
        let to = |p: (f64, f64)| pos2(rect.left() + (p.0 - frame.left) as f32 * k, rect.top() + (p.1 - frame.top) as f32 * k);
        let paint = ui.painter().with_clip_rect(rect);
        paint.image(handle.id(), Rect::from_min_size(to(*origin), vec2(size[0] as f32 * 2.0 * k, size[1] as f32 * 2.0 * k)), Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
        let mut go = None;
        for l in labels {
            let (at, font) = (to(l.at), FontId::monospace((l.size as f32 * k).max(6.0)));
            if let Some((w, edge)) = l.plate {
                let plate = Rect::from_center_size(at - vec2(0.0, 2.5 * k), vec2(w as f32 * k, 23.0 * k));
                paint.rect(plate, 3.0, ink(0x211937), egui::Stroke::new(1.0, ink(edge)), egui::StrokeKind::Inside);
                paint.text(plate.center(), Align2::CENTER_CENTER, &l.text, font, ink(l.ink));
                if r.clicked() && r.interact_pointer_pos().is_some_and(|p| plate.contains(p)) { go = l.room; }
            } else { outlined(&paint, at, &l.text, font, ink(l.ink)); }
        }
        if let Some(id) = go { self.go(id); }
    }
    fn solid(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        let Some(state) = frame.wgpu_render_state().cloned() else { ui.painter().text(rect.center(), Align2::CENTER_CENTER, "This computer has no graphics driver the 3D view can use. The 2D mall still works.", FontId::proportional(15.0), ink(PAPER)); return };
        let aspect = rect.width() / rect.height().max(1.0);
        let walking = self.view == View::Walk;
        if r.dragged() {
            let d = r.drag_delta();
            if walking { self.walker.yaw -= d.x * 0.005; self.walker.pitch = (self.walker.pitch - d.y * 0.005).clamp(-1.3, 1.3); }
            else if ui.input(|i| i.pointer.secondary_down()) { self.turn -= d.x * 0.006; }
            else { // the ground follows the pointer
                let k = 2.0 * self.half / rect.height() / solid::TILE;
                let (s, c) = self.turn.sin_cos();
                let (across, deep) = (d.x * k, d.y * k / 0.52f32.sin());
                self.camera.focus = geo::clamp_focus((self.camera.focus.0 - f64::from(c * across + s * deep), self.camera.focus.1 - f64::from(c * deep - s * across)));
            }
        }
        if r.hovered() && !walking { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { self.half = (self.half * (-w / 400.0).exp()).clamp(5.0, 48.0); } }
        let (eye, focus, reach): (Eye, _, i32) = if walking { let t = self.walker.tile(); (self.walker.eye(aspect), (f64::from(t.0), f64::from(t.1)), 40) } else { (overseer(self.camera.focus, self.turn, 0.52, self.half, aspect), self.camera.focus, (self.half * aspect.max(1.0) * 1.5) as i32 + 8) };
        // Rebuilt when the scene changes and when the focus crosses into another block of tiles.
        let key = (self.revision, (focus.0 / 7.0).floor() as i32 * 1000 + reach / 6, (focus.1 / 7.0).floor() as i32);
        let gpu = self.gpu.get_or_insert_with(|| Gpu::new(&state.device));
        if self.built != Some(key) { let s = solid::build(&self.scene, focus, reach + 7); gpu.upload(&state.device, &s); self.names = s.names; self.built = Some(key); }
        let scale = ui.ctx().pixels_per_point().min(1.0);
        let size = (((rect.width() * scale) as u32).clamp(16, 4096), ((rect.height() * scale) as u32).clamp(16, 4096));
        let time = ui.input(|i| i.time) as f32;
        if gpu.draw(&state.device, &state.queue, size, &eye, &EVENING, time) {
            if let Some(v) = gpu.view() { let mut on = state.renderer.write(); match self.texture { Some(id) => on.update_egui_texture_from_wgpu_texture(&state.device, v, eframe::wgpu::FilterMode::Nearest, id), None => self.texture = Some(on.register_native_texture(&state.device, v, eframe::wgpu::FilterMode::Nearest)) } }
        }
        let paint = ui.painter().with_clip_rect(rect);
        if let Some(id) = self.texture { paint.image(id, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE); }
        let far = |p: &[f32; 3]| ((p[0] - eye.at[0]).powi(2) + (p[2] - eye.at[2]).powi(2)).sqrt();
        for (p, t, c) in &self.names {
            if walking && far(p) > 26.0 { continue; }
            if let Some((x, y)) = eye.project(*p).filter(|q| q.0.abs() < 1.0 && q.1.abs() < 1.0) { outlined(&paint, pos2(rect.center().x + x * rect.width() / 2.0, rect.center().y - y * rect.height() / 2.0), t, FontId::monospace(10.0), ink(*c)); }
        }
        if r.clicked() { if let Some(at) = r.interact_pointer_pos().and_then(|p| eye.tile_at((p.x - rect.center().x) / rect.width() * 2.0, (rect.center().y - p.y) / rect.height() * 2.0)) { self.select(at); } }
        if walking { paint.text(rect.left_bottom() + vec2(10.0, -10.0), Align2::LEFT_BOTTOM, "W A S D walk · drag looks around · Space hurries", FontId::proportional(12.0), ink(QUIET)); }
    }
    /// Takes the picture that --shot asked for, once the window has settled.
    fn picture(&mut self, ui: &egui::Ui) {
        let Some(file) = self.start.shot.clone() else { return };
        self.frames += 1;
        ui.ctx().request_repaint();
        if self.frames == 8 {
            let (tx, rx) = mpsc::channel();
            self.shot = Some(rx);
            ui.ctx().send_viewport_cmd(egui::ViewportCommand::Screenshot(egui::ScreenshotCallback::new(move |i| { let _ = tx.send(i); })));
        }
        if let Some(i) = self.shot.as_ref().and_then(|rx| rx.try_recv().ok()) {
            let bytes: Vec<u8> = i.pixels().iter().flat_map(|p| p.to_srgba_unmultiplied()).collect();
            match save_png(&file, i.resolution()[0] as u32, i.resolution()[1] as u32, &bytes) { Ok(()) => println!("saved {}", file.display()), Err(e) => eprintln!("the picture was not saved: {e}") }
            ui.ctx().send_viewport_cmd(egui::ViewportCommand::Close);
        } else if self.frames > 900 { eprintln!("the window gave no picture"); ui.ctx().send_viewport_cmd(egui::ViewportCommand::Close); }
    }
}
fn outlined(p: &egui::Painter, at: egui::Pos2, t: &str, font: FontId, c: Color32) {
    for d in [vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(0.0, -1.0), vec2(0.0, 1.0)] { p.text(at + d, Align2::CENTER_BOTTOM, t, font.clone(), ink(0x101a33)); }
    p.text(at, Align2::CENTER_BOTTOM, t, font, c);
}
pub fn save_png(file: &std::path::Path, w: u32, h: u32, rgba: &[u8]) -> Result<(), Box<dyn std::error::Error>> {
    let mut e = png::Encoder::new(std::io::BufWriter::new(std::fs::File::create(file)?), w, h);
    e.set_color(png::ColorType::Rgba); e.set_depth(png::BitDepth::Eight);
    e.write_header()?.write_image_data(rgba)?;
    Ok(())
}
impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        if let Some(p) = ui.input(|i| i.raw.dropped_files.first().map(|f| f.path().to_owned())) { self.path = p.display().to_string(); self.open(p, None); }
        self.keys(ui);
        egui::Panel::top("top").show(ui, |ui| self.top(ui));
        egui::Panel::right("desk").default_size(300.0).show(ui, |ui| egui::ScrollArea::vertical().show(ui, |ui| self.desk(ui)));
        egui::CentralPanel::default().frame(egui::Frame::NONE.fill(ink(0x0c1226))).show(ui, |ui| if self.view == View::Flat { self.flat(ui) } else { self.solid(ui, frame) });
        self.picture(ui);
    }
}
