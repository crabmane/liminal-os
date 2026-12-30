//! The window: the station in 2D or 3D on the left, the desk on the right. Both views show the same
//! scene, read from a private copy of a saved profile or, without one, the untouched default station.
use crate::gpu::{Gpu, Set};
use crate::profile::{self, Copy};
use crate::view3d::Walker;
use eframe::egui::{self, Color32, Key, RichText, TextureHandle};
use liminal_city::{find_panels, PANELS};
use liminal_core::reading::{text, Reading};
use liminal_station::art::{self, describe, Label, Scene};
use liminal_station::geo::{self, Camera, Tile, ROOMS};
use liminal_station::solid;
use std::path::PathBuf;
use std::sync::mpsc;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum View {
    Flat, Solid, Walk,
    /** The colony map, flat and in 3D, and the Infinite City: each handles its own keys. */ Colony, ColonySolid, City,
}
/// What the command line may ask for when it opens the window.
#[derive(Default, Debug, Clone)]
pub struct Start { pub profile: Option<PathBuf>, pub world: Option<String>, pub view: Option<View>, /** Saves a picture of the window here, then closes it. */ pub shot: Option<PathBuf>, pub at: Option<Tile> }

pub(crate) fn ink(c: u32) -> Color32 { let [_, r, g, b] = c.to_be_bytes(); Color32::from_rgb(r, g, b) }
pub(crate) const PAPER: u32 = 0xe9e4f7;
pub(crate) const QUIET: u32 = 0xa9a3c4;

pub struct App {
    pub(crate) start: Start, pub(crate) copy: Option<Copy>, pub(crate) reading: Option<Reading>, pub(crate) scene: Scene, pub(crate) view: View, pub(crate) camera: Camera, pub(crate) walker: Walker, pub(crate) turn: f32, pub(crate) half: f32,
    pub(crate) picked: Option<String>, pub(crate) say: String, pub(crate) find: String, pub(crate) path: String, pub(crate) panel: Option<&'static str>,
    /// The 2D picture and what it was painted for.
    pub(crate) flat: Option<(TextureHandle, Vec<Label>, Camera, usize, (f64, f64), [usize; 2])>, pub(crate) revision: usize,
    pub(crate) gpu: Option<Gpu>, pub(crate) set: Set, pub(crate) built: Option<(usize, i32, i32)>, pub(crate) names: Vec<([f32; 3], String, u32)>,
    pub(crate) colony: Option<crate::maps::Colony>,
    pub(crate) city: Option<crate::city_view::CityView>,
    pub(crate) frames: u32, pub(crate) shot: Option<mpsc::Receiver<std::sync::Arc<egui::ColorImage>>>,
}
impl App {
    pub fn new(cc: &eframe::CreationContext<'_>, start: Start) -> Self {
        let mut style = egui::Visuals::dark();
        style.panel_fill = ink(0x17142a); style.window_fill = ink(0x1f1b38); style.override_text_color = Some(ink(PAPER)); style.extreme_bg_color = ink(0x0f0d1f);
        style.selection.bg_fill = ink(0x6b5aa8); style.hyperlink_color = ink(0xffc999);
        cc.egui_ctx.set_visuals(style);
        let mut app = Self {
            copy: None, reading: None, scene: Scene::new("after-hours", "default"), view: start.view.unwrap_or(View::Flat), camera: Camera::default(), walker: Walker { x: 11.0, z: 17.0, yaw: 0.5, pitch: -0.05 }, turn: std::f32::consts::FRAC_PI_4, half: 13.0,
            picked: None, say: String::new(), find: String::new(), path: String::new(), panel: None, flat: None, revision: 0, gpu: None, set: Set::default(), built: None, names: Vec::new(), frames: 0, shot: None, start,
            colony: None,
            city: None,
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
    pub(crate) fn select(&mut self, at: Tile) {
        self.scene.selected = at;
        self.picked = art::crew_spots(&self.scene.crew).into_iter().find(|(_, p)| *p == at).map(|(i, _)| self.scene.crew[i].id.clone());
        if let Some(r) = describe(&self.scene, at.0, at.1).room { self.scene.room = r.into(); }
        self.panel = None; self.revision += 1;
    }
    pub(crate) fn go(&mut self, id: &str) { if let Some(r) = geo::room(id) { self.select(r.at); self.camera.focus = geo::HOME; self.walker = Walker { x: solid::middle(r.at).0, z: solid::middle(r.at).1, ..self.walker }; } }

    fn top(&mut self, ui: &mut egui::Ui) {
        ui.horizontal_wrapped(|ui| {
            ui.label(RichText::new("LIMINAL OS").strong().size(17.0).color(ink(0xffc999)));
            ui.label(RichText::new("native preview").small().color(ink(QUIET)));
            ui.separator();
            for (v, name) in [(View::Flat, "2D mall"), (View::Solid, "3D mall"), (View::Walk, "Walk in 3D"),
                (View::Colony, "Colony map"), (View::ColonySolid, "Colony in 3D"), (View::City, "City")] { if ui.selectable_label(self.view == v, name).clicked() { self.view = v; } }
            ui.separator();
            let mut want = None;
            if let Some(r) = &self.reading {
                egui::ComboBox::from_id_salt("world").selected_text(&r.label).show_ui(ui, |ui| for (id, label, archived) in &r.worlds { if ui.selectable_label(*id == r.world, if *archived { format!("{label} (archived)") } else { label.clone() }).clicked() { want = Some(id.clone()); } });
                if r.paused { ui.colored_label(ink(0xffd69f), "Paused"); }
            } else { ui.label(RichText::new("Default station, no profile open").color(ink(QUIET))); }
            if let (Some(id), Some(c)) = (want, &self.copy) { match c.read(Some(&id), None) { Ok(r) => self.show(r), Err(e) => self.say = profile::refused(&e) } }
        });
    }
    /// Opens a tool of the app by its id. Places on the maps open tools here and nowhere else.
    pub(crate) fn open_tool(&mut self, id: &str) { if let Some(p) = PANELS.iter().find(|p| p.0 == id) { self.panel = Some(p.0); } }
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
        if matches!(self.view, View::Colony | View::ColonySolid) { return self.colony_desk(ui); }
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
        if matches!(self.view, View::Colony | View::ColonySolid | View::City) { return; }
        let dt = ui.input(|i| i.stable_dt.min(0.1));
        let down = |k: Key| ui.input(|i| i.key_down(k));
        let hit = |k: Key| ui.input(|i| i.key_pressed(k));
        let axis = |a: [Key; 2], b: [Key; 2]| f32::from(u8::from(a.iter().any(|k| down(*k)))) - f32::from(u8::from(b.iter().any(|k| down(*k))));
        let (x, y) = (axis([Key::ArrowRight, Key::D], [Key::ArrowLeft, Key::A]), axis([Key::ArrowUp, Key::W], [Key::ArrowDown, Key::S]));
        if hit(Key::V) { self.view = match self.view { View::Flat => View::Solid, View::Solid => View::Walk, _ => View::Flat }; }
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
    /// Takes the picture that --shot asked for, once the window has settled.
    fn picture(&mut self, ui: &egui::Ui) {
        let Some(file) = self.start.shot.clone() else { return };
        self.frames += 1;
        if self.view == View::City && self.city.as_ref().is_none_or(|c| c.waiting > 0) { self.frames = self.frames.min(1); } // the city's blocks arrive a few a frame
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
        egui::CentralPanel::default().frame(egui::Frame::NONE.fill(ink(0x0c1226))).show(ui, |ui| match self.view {
            View::Flat => self.flat(ui),
            View::Colony | View::ColonySolid => self.colony(ui, frame),
            View::City => self.city(ui, frame),
            _ => self.solid(ui, frame),
        });
        self.picture(ui);
    }
}
