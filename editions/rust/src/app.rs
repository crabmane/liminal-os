//! The window: the station in 2D or 3D on the left, the desk on the right. Both views show the same
//! scene. The window works in the native edition's own profile, or looks at a private copy of a saved one.
use crate::gpu::{Gpu, Set};
use crate::panels::{self, Panels};
use crate::profile::{self, Copy};
use crate::safe_start;
use crate::session::{self, Desk, Place};
use crate::theme::{self, shade};
use crate::view3d::Walker;
use eframe::egui::{self, Color32, Key, RichText, TextureHandle};
use liminal_base::{Clock, Res};
use liminal_core::display;
use liminal_core::hold::hold_of;
use liminal_core::reading::{text, Reading};
use liminal_station::art::{self, describe, Label, Scene};
use liminal_station::geo::{self, Camera, Tile, ROOMS};
use liminal_station::solid;
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Instant;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum View {
    Flat, Solid, Walk,
    /** The colony map, flat and in 3D, and the Infinite City: each handles its own keys. */ Colony, ColonySolid, City,
    /** The worlds the train goes to, and the map of the districts. */ Railway,
    /** Your room as it was last seen, or as the command line asks: flat, in 3D, or at its PC. */ Room, RoomFlat, RoomSolid, RoomPc,
    /** The archive, the concourse, the court and the roofs, as they were left, or begun somewhere for a picture. */ Rooms, RoomsAt(&'static str),
}
/// What the command line may ask for when it opens the window.
#[derive(Default, Debug, Clone)]
pub struct Start { /** A saved profile to look at a copy of. */ pub profile: Option<PathBuf>, /** The tool that is open at first. */ pub panel: Option<String>, pub world: Option<String>, pub view: Option<View>, /** Saves a picture of the window here, then closes it. */ pub shot: Option<PathBuf>, /** No agent, plugin or schedule runs. */ pub safe: bool, pub at: Option<Tile>, /** Choices of the city for a picture of it. They are not kept. */ pub city: Option<serde_json::Value> }

pub(crate) fn ink(c: u32) -> Color32 { let [_, r, g, b] = c.to_be_bytes(); Color32::from_rgb(r, g, b) }
pub(crate) const PAPER: u32 = 0xe9e4f7;
pub(crate) const QUIET: u32 = 0xa9a3c4;

pub struct App {
    // The desk closes before the copy it looks at is removed.
    pub(crate) start: Start, pub(crate) desk: Option<Desk>, /** Why no tool can work now. */ pub(crate) why: String, pub(crate) shown: u64, pub(crate) panels: Panels, pub(crate) copy: Option<Copy>, pub(crate) reading: Option<Reading>, pub(crate) scene: Scene, pub(crate) view: View, pub(crate) camera: Camera, pub(crate) walker: Walker, pub(crate) turn: f32, pub(crate) half: f32,
    pub(crate) picked: Option<String>, pub(crate) say: String, pub(crate) find: crate::finder::Finder, pub(crate) path: String, pub(crate) panel: Option<String>,
    /// The 2D picture and what it was painted for.
    pub(crate) flat: Option<(TextureHandle, Vec<Label>, Camera, usize, (f64, f64), [usize; 2])>, pub(crate) revision: usize,
    pub(crate) gpu: Option<Gpu>, pub(crate) set: Set, pub(crate) built: Option<(usize, i32, i32)>, pub(crate) names: Vec<([f32; 3], String, u32)>,
    pub(crate) colony: Option<crate::maps::Colony>,
    pub(crate) city: Option<crate::city_view::CityView>, pub(crate) arrival: crate::arrival::Arrival,
    pub(crate) room_view: Option<crate::home::Home>, pub(crate) rooms3d: Option<crate::rooms3d::Rooms>,
    /** The last two starts did not finish, and how to start is asked. */ pub(crate) asking: bool, /** Set once this run was marked as a start. */ began: Option<Instant>,
    pub(crate) rail: crate::rail_view::RailView,
    pub(crate) frames: u32, pub(crate) shot: Option<mpsc::Receiver<std::sync::Arc<egui::ColorImage>>>,
}
impl App {
    pub fn new(cc: &eframe::CreationContext<'_>, start: Start) -> Self { Self::with(&cc.egui_ctx, start) }
    pub fn with(ctx: &egui::Context, start: Start) -> Self {
        ctx.set_visuals(theme::plain());
        let mut app = Self {
            desk: None, why: String::new(), shown: 0, panels: Panels::default(), copy: None, reading: None, scene: Scene::new("after-hours", "default"), view: start.view.unwrap_or(View::Flat), camera: Camera::default(), walker: Walker { x: 11.0, z: 17.0, yaw: 0.5, pitch: -0.05 }, turn: std::f32::consts::FRAC_PI_4, half: 13.0,
            picked: None, say: String::new(), find: Default::default(), path: String::new(), panel: None, flat: None, revision: 0, gpu: None, set: Set::default(), built: None, names: Vec::new(), frames: 0, shot: None, start, asking: false, began: None,
            colony: None, city: None, arrival: Default::default(),
            room_view: None, rooms3d: None,
            rail: Default::default(),
        };
        let world = app.start.world.clone();
        if let Some(p) = profile::usual_place() { app.path = p.display().to_string(); }
        if let Some(p) = app.start.profile.clone() { app.open(p, world.as_deref()); }
        else {
            app.start.safe = safe_start::wanted(app.start.safe, std::env::var_os("LIMINAL_SAFE_MODE"));
            app.asking = !app.start.safe && app.start.shot.is_none() && Place::usual().is_ok_and(|p| safe_start::ask(&p.root));
            if !app.asking { app.home(ctx); }
            if let (Some(w), Some(d)) = (world, &mut app.desk) { if let Err(e) = d.enter(&w) { app.say = e.0; } }
        }
        app.refresh();
        if let Some(at) = app.start.at { app.select(at); app.camera.focus = (f64::from(at.0) + 0.5, f64::from(at.1) + 0.5); let (x, z) = solid::middle(at); (app.walker.x, app.walker.z) = (x, z); }
        app.panel = app.start.panel.clone().or_else(|| (app.view == View::Railway).then(|| "railway".into()));
        app
    }
    /// Opens the native edition's own profile. A picture gets a fresh one, unless a folder was named.
    fn home(&mut self, ctx: &egui::Context) {
        self.desk = None; // the lock is given back before it is asked for again
        self.copy = None; self.reading = None; self.panel = None; self.panels.clear();
        let picture = self.start.shot.is_some();
        let own = if picture && std::env::var_os("LIMINAL_NATIVE_PROFILE").is_none() { Desk::throwaway(Clock::system()) } else {
            Place::usual().and_then(|p| {
                let log = session::log_connections(&p)?;
                // A picture, and a profile that is opened again, is no start of its own.
                let mut d = if picture || self.began.is_some() { Desk::open_again(&p, Clock::system(), self.start.safe)? } else { Desk::started(&p, Clock::system(), self.start.safe)? };
                if self.began.is_none() { self.began = Some(Instant::now()); if self.start.safe { crate::health::started_safe(&d); } }
                d.log = Some(log);
                Ok(d)
            })
        };
        match own {
            Ok(d) => { self.why.clear(); self.use_desk(ctx, d); }
            Err(e) => self.why = format!("Your native profile is not open, so no tool can work. {e}"),
        }
        self.shown = 0;
        theme::set(None);
    }
    fn use_desk(&mut self, ctx: &egui::Context, d: Desk) {
        panels::apply_display(ctx, &display::load(&d.root));
        let window = ctx.clone();
        d.on_change(move || window.request_repaint());
        self.desk = Some(d);
    }
    fn open(&mut self, from: PathBuf, world: Option<&str>) {
        match Copy::take(&from).and_then(|c| Ok((c.read(world, None)?, c))) {
            Ok((r, c)) => {
                self.desk = None; self.panels.clear();
                self.say = format!("Showing a copy of {}. The saved profile itself was only read.", r.label);
                self.copy = Some(c);
                self.look_at(r);
            }
            Err(e) => self.say = profile::refused(&e),
        }
    }
    /// Shows one world of the copy, and opens its tools to look in.
    fn look_at(&mut self, r: Reading) {
        let Some(c) = &self.copy else { return };
        let opened = match self.desk.take() { Some(d) => Ok(d), None => Desk::looking(&c.folder(), Clock::system()) }.and_then(|mut d| { d.enter(&r.world)?; d.project = r.project.clone(); d.touched(); Ok(d) });
        match opened { Ok(d) => { self.shown = d.stamp; self.why.clear(); self.desk = Some(d); } Err(e) => self.why = format!("The tools of this world could not be opened. {e}") }
        self.show(r);
    }
    /// Takes the copy that is shown into the native edition's own folder.
    fn bring_in(&mut self, ctx: &egui::Context, place: Res<Place>) {
        let Some(c) = &self.copy else { return };
        self.desk = None; // everything in the copy is written down before it is taken
        match place.and_then(|p| { let mut d = session::bring_in(&c.folder(), &p, &Clock::system())?; d.log = session::log_connections(&p).ok(); Ok(d) }) {
            Ok(d) => {
                self.copy = None; self.panels.clear(); self.shown = 0; self.why.clear();
                self.use_desk(ctx, d);
                self.say = "The copy is now your native profile. Its worlds are paused. What was waiting for approval or running was ended, not carried on, and the files of samples and agents did not come with it.".into();
            }
            Err(e) => { self.say = e.0; if let Ok(r) = c.read(self.reading.as_ref().map(|r| r.world.clone()).as_deref(), None) { self.look_at(r); } }
        }
    }
    /// Reads the map again when something recorded changed.
    fn refresh(&mut self) {
        let Some(d) = &mut self.desk else { return };
        if self.began.is_some_and(|t| t.elapsed() >= safe_start::FINISHED) { d.finish_start(); }
        if !d.look { d.pulse(); crate::keep::tend(d); crate::health::tend(d); crate::railway::tend(d); if !d.rail.news.is_empty() { self.say = std::mem::take(&mut d.rail.news).join(" "); } }
        crate::sky::tend(d);
        if d.stamp == self.shown { return; }
        self.shown = d.stamp;
        theme::set(d.harness().plugin_theme().ok().flatten().as_ref());
        match d.reading() { Ok(r) => { let picked = self.picked.take(); self.show(r); self.picked = picked.filter(|p| self.scene.crew.iter().any(|m| m.id == *p)); } Err(e) => self.say = format!("This world could not be read. {e}") }
    }
    fn show(&mut self, r: Reading) {
        let (selected, room) = (self.scene.selected, std::mem::take(&mut self.scene.room));
        self.scene = profile::scene(&r);
        self.scene.selected = if self.scene.world.walkable(selected.0, selected.1) { selected } else { (5, 8) };
        self.scene.room = room;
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
            ui.label(RichText::new("LIMINAL OS").strong().size(17.0).color(shade(0xffc999)));
            ui.label(RichText::new("native preview").size(12.0).color(shade(QUIET)));
            ui.separator();
            for (v, name) in [(View::Flat, "2D mall"), (View::Solid, "3D mall"), (View::Walk, "Walk in 3D"),
                (View::Colony, "Colony map"), (View::ColonySolid, "Colony in 3D"), (View::City, "City"), (View::Railway, "Railway"),
                (View::Room, "Your room"), (View::Rooms, "3D rooms")] { if ui.selectable_label(self.view == v, name).clicked() { self.view = v; if v == View::Railway { self.panel = Some("railway".into()); } } }
            ui.separator();
            let mut want = None;
            if let Some(r) = &self.reading {
                let list = egui::ComboBox::from_id_salt("world").selected_text(&r.label).show_ui(ui, |ui| for (id, label, archived) in &r.worlds { if ui.selectable_label(*id == r.world, if *archived { format!("{label} (archived)") } else { label.clone() }).clicked() { want = Some(id.clone()); } });
                list.response.widget_info(|| egui::WidgetInfo::labeled(egui::Role::ComboBox, true, format!("Current world: {}", r.label)));
                if self.desk.as_ref().is_some_and(|d| d.safe) { ui.colored_label(shade(0xffd69f), "Safe mode"); }
                if r.paused { ui.colored_label(shade(0xffd69f), "Paused"); }
            } else { ui.label(RichText::new("Default station, no profile open").color(shade(QUIET))); }
            if let Some(id) = want {
                self.panels.clear();
                if let Some(c) = &self.copy { match c.read(Some(&id), None) { Ok(r) => self.look_at(r), Err(e) => self.say = profile::refused(&e) } }
                else if let Some(d) = &mut self.desk { self.say = d.enter(&id).map_or_else(|e| e.0, |()| "Switched worlds.".into()); }
            }
            ui.separator();
            if let Some(t) = self.desk.as_ref().and_then(|d| d.sky.short.clone()) { ui.label(RichText::new(t).color(shade(QUIET))); ui.separator(); }
            let whose = if self.copy.is_some() { "A copy, look only" } else if self.desk.is_some() { "Your native profile" } else { "No profile open" };
            ui.label(RichText::new(whose).color(shade(QUIET)));
        });
    }
    /// Opens a tool of the app by its id. Places on the maps open tools here and nowhere else.
    pub(crate) fn open_tool(&mut self, id: &str) { if panels::known(id).is_some() { self.panel = Some(id.to_owned()); } }
    fn desk_side(&mut self, ui: &mut egui::Ui) {
        let heading = |ui: &mut egui::Ui, t: &str| { ui.add_space(8.0); ui.label(RichText::new(t).strong().color(shade(0xffc999))); };
        if !self.say.is_empty() { ui.label(RichText::new(&self.say).color(shade(0xbaf4d1))); }
        if self.asking { return self.how(ui); }
        if self.desk.as_ref().is_some_and(|d| d.safe) { ui.label(RichText::new(hold_of(true, self.reading.as_ref().is_some_and(|r| r.paused)).words).color(shade(0xffd69f))); }
        if let Some(id) = self.panel.clone() {
            let world = self.desk.as_ref().map(|d| d.world().to_owned());
            let mut open = None;
            // City Hall's tools place things where the walker stands.
            if id == "city" { if let Some(v) = &self.city { self.panels.tell("city.here", v.here().map_or(liminal_base::Value::Null, |h| h.json())); } }
            if !self.panels.show(ui, &id, self.desk.as_mut(), &self.why, &mut self.say, &mut open) { self.panel = None; }
            if open.as_deref().is_some_and(|w| self.to_room(w) || self.to_city(w) || self.to_arrival(ui.ctx(), w)) { open = None; }
            if open.is_some() { self.panel = open; }
            if self.desk.as_ref().map(|d| d.world().to_owned()) != world { self.panels.clear(); }
            return;
        }
        self.panels.leave();
        if self.desk.is_none() && !self.why.is_empty() { ui.label(RichText::new(&self.why).color(shade(0xffd69f))); }
        if matches!(self.view, View::Colony | View::ColonySolid) { self.colony_desk(ui); return self.finder(ui); }
        if self.view == View::Railway && ui.button("Open the railway desk").clicked() { self.panel = Some("railway".into()); }
        if matches!(self.view, View::Room | View::RoomFlat | View::RoomSolid | View::RoomPc) { return self.room_desk(ui); }
        if self.view == View::Rooms {
            heading(ui, "3D rooms");
            ui.label(RichText::new("An archive, a concourse, a court by the road and a ride over the roofs, from the Godot 3D edition. They run no agent and change no task. The note and the traveler card are kept with this profile.").color(ink(QUIET)));
            return self.finder(ui);
        }
        let at = self.scene.selected;
        let facts = describe(&self.scene, at.0, at.1);
        heading(ui, &facts.title);
        ui.label(RichText::new(format!("{} · tile {},{} · {}", facts.place, at.0, at.1, if facts.walkable { "open" } else { "not walkable" })).color(shade(QUIET)));
        for l in &facts.lines { ui.label(l); }
        if let Some(m) = self.picked.as_ref().and_then(|p| self.scene.crew.iter().find(|m| m.id == *p)) {
            heading(ui, &m.label);
            ui.label(format!("{} · {}{}", m.role, m.status, m.duty.as_deref().filter(|d| m.status == "idle" && *d != "work").map_or(String::new(), |d| format!(" · {d} (simulation)"))));
        }
        heading(ui, "Rooms");
        let mut go = None;
        ui.horizontal_wrapped(|ui| for r in &ROOMS { if ui.selectable_label(self.scene.room == r.id, RichText::new(r.label).color(shade(r.color))).clicked() { go = Some(r.id); } });
        if let Some(id) = go { self.go(id); }
        let here = self.scene.room.clone();
        if panels::has(&here) { if let Some(r) = geo::room(&here) { if ui.button(format!("Go into {}", r.label)).clicked() { self.panel = Some(here); } } }
        self.whose(ui);
        let mut pick = None;
        if let Some(r) = &self.reading {
            heading(ui, "In this world");
            for (n, one, many) in [(r.projects.len(), "saved copy", "saved copies"), (r.receipts.len(), "receipt", "receipts"), (r.jobs.len(), "night job", "night jobs"), (r.staff.len(), "crew member", "crew members"), (r.agents.len(), "agent", "agents"), (r.tasks.len(), "agent task", "agent tasks"), (r.approvals as usize, "approval waiting", "approvals waiting"), (r.buildings.len(), "building", "buildings")] { ui.label(format!("{n} {}", if n == 1 { one } else { many })); }
            if !r.projects.is_empty() { heading(ui, "Saved copies"); }
            for p in &r.projects { if ui.selectable_label(r.project.as_deref() == Some(text(p, "id")), format!("{} ({})", text(p, "label"), text(p, "mode"))).clicked() { pick = Some((r.world.clone(), text(p, "id").to_owned())); } }
            for n in &r.notes { ui.colored_label(shade(0xff8f8f), n); }
        }
        if let Some((w, p)) = pick {
            if let Some(c) = &self.copy { match c.read(Some(&w), Some(&p)) { Ok(r) => self.look_at(r), Err(e) => self.say = profile::refused(&e) } }
            else if let Some(d) = &mut self.desk { d.project = Some(p); d.touched(); }
        }
        heading(ui, "Open a saved profile");
        ui.label(RichText::new("It is copied first and only the copy is opened. Close the desktop edition before you do this.").size(12.0).color(shade(QUIET)));
        let name = ui.label("Profile folder, or drop it on the window");
        ui.add(egui::TextEdit::singleline(&mut self.path).desired_width(f32::INFINITY)).labelled_by(name.id);
        if ui.add_enabled(!self.path.trim().is_empty(), egui::Button::new("Open a copy")).clicked() { let p = PathBuf::from(self.path.trim()); self.open(p, None); }
        self.finder(ui);
    }
    /// Asked once, before anything of the profile is opened.
    fn how(&mut self, ui: &mut egui::Ui) {
        ui.label(RichText::new("The last two starts did not finish.").strong().size(18.0).color(shade(0xffc999)));
        ui.label("Safe mode keeps agents, schedules, plugins and links off for this run. Nothing saved is changed.");
        ui.add_space(6.0);
        let safe = ui.button("Start in safe mode").clicked();
        if safe || ui.button("Start as usual").clicked() { self.asking = false; self.start.safe = safe; let ctx = ui.ctx().clone(); self.home(&ctx); }
    }
    /// What can be done with the profile as a whole.
    fn whose(&mut self, ui: &mut egui::Ui) {
        if self.copy.is_some() {
            ui.add_space(8.0);
            ui.label(RichText::new("This copy").strong().color(shade(0xffc999)));
            ui.label(RichText::new("Bring it in to work in it here. Your native profile must still be empty. What was approved, waiting or running is not carried on.").size(12.0).color(shade(QUIET)));
            if ui.button("Bring this copy in").clicked() { let ctx = ui.ctx().clone(); self.bring_in(&ctx, Place::usual()); }
            if ui.button("Back to my native profile").clicked() { let ctx = ui.ctx().clone(); self.say.clear(); self.home(&ctx); }
        } else if self.desk.is_none() && ui.button("Try to open my native profile again").clicked() { let ctx = ui.ctx().clone(); self.say.clear(); self.home(&ctx); }
    }
    fn keys(&mut self, ui: &egui::Ui) {
        if ui.ctx().egui_wants_keyboard_input() { return; }
        if matches!(self.view, View::Colony | View::ColonySolid | View::City | View::Railway | View::Rooms | View::RoomsAt(_)) { return; }
        if matches!(self.view, View::Room | View::RoomFlat | View::RoomSolid | View::RoomPc) { return; }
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
            if let Some(r) = ROOMS.iter().find(|r| r.at == at) { if panels::has(r.id) { self.panel = Some(r.id.into()); return; } self.say = format!("{} is here on the map. Its inside has not been moved into the native edition yet.", r.label); }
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
    /// A copy that is being brought in stops with the window, and leaves no part of itself.
    fn on_exit(&mut self) { liminal_harness::media_files::stop_bring_ins(); }
    fn ui(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        if let Some(p) = ui.input(|i| i.raw.dropped_files.first().map(|f| f.path().to_owned())) { self.path = p.display().to_string(); self.open(p, None); }
        if ui.input(|i| i.events.iter().any(|e| matches!(e, egui::Event::WindowFocused(true)))) {
            if let Some(d) = &mut self.desk { d.refocused(); }
        }
        self.refresh();
        if let Some(d) = self.desk.as_ref().filter(|d| !d.look) { ui.ctx().request_repaint_after(d.repaint_after(Instant::now())); }
        panels::sun(ui.ctx(), self.desk.as_ref().and_then(|d| d.sky.light));
        if self.arrive(ui) { return; }
        self.keys(ui);
        let ground = theme::ground(ui.style());
        egui::Panel::top("top").frame(ground).show(ui, |ui| { theme::dress(ui); self.top(ui) });
        // An open tool gets a wider place of its own; the map stays beside it.
        let (place, size) = if self.panel.is_some() { ("tool", 580.0) } else { ("desk", 300.0) };
        egui::Panel::right(place).default_size(size).frame(ground).show(ui, |ui| { theme::dress(ui); egui::ScrollArea::vertical().id_salt(self.panel.clone()).auto_shrink(false).show(ui, |ui| self.desk_side(ui)) });
        if self.view != View::City { if let Some(c) = &mut self.city { c.rest(); } }
        egui::CentralPanel::default().frame(egui::Frame::NONE.fill(ink(0x0c1226))).show(ui, |ui| match self.view {
            View::Flat => self.flat(ui),
            View::Colony | View::ColonySolid => self.colony(ui, frame),
            View::City => self.city(ui, frame),
            View::RoomsAt(at) => { self.view = View::Rooms; self.rooms_3d(ui, frame); if let Some(r) = &mut self.rooms3d { r.start(at); } }
            View::Rooms => self.rooms_3d(ui, frame),
            View::Railway => self.railway(ui),
            View::Room | View::RoomFlat | View::RoomSolid | View::RoomPc => self.your_room(ui, frame),
            _ => self.solid(ui, frame),
        });
        self.picture(ui);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profile::tests::Saved;

    fn drawn(app: &mut App, ctx: &egui::Context) {
        let mut out = ctx.run_ui(egui::RawInput { screen_rect: Some(egui::Rect::from_min_size(egui::Pos2::ZERO, egui::vec2(1180.0, 760.0))), ..Default::default() }, |ui| { app.refresh(); app.top(ui); app.desk_side(ui); });
        out.textures_delta.clear();
        assert_eq!(crate::panels::tests::unnamed(&out.platform_output.accesskit_update.unwrap()), None);
    }
    #[test]
    fn a_copy_is_looked_at_then_brought_in_and_a_second_one_is_not() {
        let ctx = egui::Context::default();
        ctx.enable_accesskit();
        let (saved, other) = (Saved::new(), Saved::new());
        let before = saved.prints();
        let at = std::env::temp_dir().join(format!("liminal-app-{}", liminal_base::ids::uuid()));
        let place = || Ok(Place::at(at.join("closing-shift")));
        let mut app = App::with(&ctx, Start { profile: Some(saved.at.clone()), panel: Some("command".into()), ..Default::default() });
        assert!(app.desk.as_ref().is_some_and(|d| d.look) && app.copy.is_some());
        drawn(&mut app, &ctx);
        app.panel = None;
        drawn(&mut app, &ctx);
        app.bring_in(&ctx, place());
        assert!(app.say.starts_with("The copy is now your native profile."), "{}", app.say);
        assert!(app.desk.as_ref().is_some_and(|d| !d.look) && app.copy.is_none());
        drawn(&mut app, &ctx);
        assert_eq!(app.reading.as_ref().unwrap().label, "Night Annex", "the world that was open stays open");
        // Another copy is only looked at: the folder holds work now, and the refusal keeps the copy on the desk.
        app.open(other.at.clone(), None);
        app.bring_in(&ctx, place());
        assert!(app.say.starts_with("Your native profile already holds work of its own"), "{}", app.say);
        assert!(app.desk.as_ref().is_some_and(|d| d.look) && app.copy.is_some());
        drawn(&mut app, &ctx);
        drop(app);
        assert_eq!(saved.prints(), before);
        std::fs::remove_dir_all(at).unwrap();
    }
}
