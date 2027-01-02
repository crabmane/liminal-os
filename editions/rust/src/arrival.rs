//! Arrival, employee orientation and departure (src/ui/cinematic.mjs, departure-scene.mjs and
//! src/desktop/departure.js). While one is shown nothing of the desk is drawn, so nothing under it can be
//! pressed. The scenes are fiction and say so; every line marked REAL STATUS is read from the records.
//!
//! Left out: the workspace does not shrink onto the directory board, the picture simply begins in the
//! lobby. There is no second process here to end a window that hangs, so the five seconds are kept by the
//! window's own frames; closing the window is immediate as ever.
use crate::app::{ink, App, QUIET};
use crate::panels::{self, calm};
use crate::session::Desk;
use eframe::egui::{self, vec2, Align2, Color32, FontId, Key, Painter, Pos2, Rect, RichText};
use liminal_base::{json, Res, Value};
use liminal_core::{cinematic, reading::{text, Reading}};

/// A chapter: its name, what is asked, and the station where it is done.
const CHAPTERS: [(&str, &str, &str); cinematic::CHAPTERS as usize] = [
    ("Welcome to Headquarters", "Activate the central administration terminal.", "command"),
    ("Human Resources", "Inspect your real roster or configure your first employee.", "hr"),
    ("Your First Office", "Open the project console and review your current project ledger.", "office"),
    ("The Memory Library", "Visit the Memory Archive. Stored memories remain local to this world.", "memory"),
    ("The Technology District", "Inspect the system monitor. Unavailable readings remain marked unavailable.", "server"),
    ("Enterprise District", "Open the Automation Plant to review workflows and approvals.", "automation"),
    ("The Dreamworld", "Visit the colony map’s Dreamworld district. Secrets never gate essential work.", "colony"),
    ("Orientation Complete", "Return to headquarters and receive your employee card.", "desktop"),
];
const FICTION: &str = "FICTIONAL ATMOSPHERE · No task, model, network, or shutdown action is running.";
/// The departure takes this long, and never longer than the second number.
const DEPARTS: (f64, f64) = (4.0, 5.0);
/// Whether the record itself shows a chapter's objective, or its station was opened for it.
fn met(chapter: usize, r: Option<&Reading>, opened: Option<&str>) -> bool {
    match chapter { 0 | 7 => r.is_some(), 1 => r.is_some_and(|r| !r.staff.is_empty()), 2 => r.is_some_and(|r| !r.projects.is_empty()), n => opened == Some(CHAPTERS[n].2) }
}
fn status(r: Option<&Reading>) -> String {
    let (p, c, j) = r.map_or((0, 0, 0), |r| (r.projects.len(), r.staff.len(), r.jobs.iter().filter(|j| text(j, "status") == "queued").count()));
    format!("REAL STATUS · {p} projects · {c} recorded crew · {j} queued shifts")
}
/// What is under way when the app is left. A count that cannot be read is left out, never shown as zero.
fn leaving(d: &mut Desk) -> Vec<String> {
    let count = |sql| d.harness().db().int(sql, &[]).ok();
    let running = count("SELECT COUNT(*) n FROM tasks WHERE status='running'");
    let approvals = count("SELECT COUNT(*) n FROM approvals WHERE status='pending'").zip(d.harness().proposals_waiting().ok()).map(|(a, b)| a + b);
    let more = |n: i64, words: &'static str| if n > 0 { words } else { "" };
    [running.map(|n| format!("Tasks running in this app: {n}.{}", more(n, " They stop when it closes."))), approvals.map(|n| format!("Approvals waiting in this world: {n}.")),
        d.queued_shifts().ok().map(|n| format!("Night shifts queued: {n}.{}", more(n, " They run only while LIMINAL OS is open.")))].into_iter().flatten().collect()
}
pub fn choose(d: &mut Desk, change: &Value) -> Res<Value> { d.may()?; cinematic::save(&d.root, &cinematic::merge(&cinematic::load(&d.root), change)) }

enum Show { Arrival { since: Option<f64>, calm: bool }, Welcome, Chapter, Complete, Departure { replay: bool, since: Option<f64>, calm: bool, lines: Vec<String> } }
#[derive(Default)]
pub struct Arrival { show: Option<Show>, /** The first launch was looked at. */ asked: bool, chapter: usize, /** The station opened for this chapter. */ opened: Option<String>, words: String, /** The first button of a new screen takes the focus. */ focus: bool }
impl Arrival {
    fn put(&mut self, s: Show) { self.show = Some(s); self.focus = true; self.words.clear(); }
}
/// What a press asks for.
enum Do { Skip(bool), Orient, Close, Open, Check, Pass, Again, Quit }
impl App {
    fn journey(&self) -> Value { self.desk.as_ref().map_or_else(cinematic::defaults, |d| cinematic::load(&d.root)) }
    fn keep_journey(&mut self, change: &Value) -> bool { self.desk.as_mut().is_some_and(|d| choose(d, change).is_ok()) }
    fn seen(&mut self) { if !self.keep_journey(&json!({ "openingSeen": true })) { self.say = "Arrival preferences could not be saved. You can still enter the workspace.".into(); } }
    /// What Comfort and display asks for: "arrival:orientation", "arrival:leave" or "arrival:departure".
    pub(crate) fn to_arrival(&mut self, ctx: &egui::Context, what: &str) -> bool {
        let Some(what) = what.strip_prefix("arrival:") else { return false };
        let prefs = self.journey();
        if what == "orientation" { self.orient(); return true; }
        let replay = what == "departure";
        if !replay && prefs["closing"] != true { ctx.send_viewport_cmd(egui::ViewportCommand::Close); return true; }
        let lines = self.desk.as_mut().map(leaving).unwrap_or_default();
        self.arrival.put(Show::Departure { replay, since: None, calm: prefs["shortened"] == true || prefs["reducedMotion"] == true || calm(ctx), lines });
        true
    }
    fn orient(&mut self) { self.arrival.chapter = self.journey()["tutorialChapter"].as_u64().map_or(0, |n| (n as usize).min(CHAPTERS.len() - 1)); self.arrival.put(Show::Chapter); }
    /// Draws the screen that is on, if one is. True when the desk is not to be drawn.
    pub(crate) fn arrive(&mut self, ui: &mut egui::Ui) -> bool {
        if self.asking { return false; } // how to start is settled first
        if !std::mem::replace(&mut self.arrival.asked, true) && self.start.shot.is_none() && self.desk.as_ref().is_some_and(|d| !d.look) {
            let p = self.journey();
            if p["opening"] == true && p["openingSeen"] != true { self.arrival.put(Show::Arrival { since: None, calm: p["reducedMotion"] == true || calm(ui.ctx()) }); }
        }
        let Some(mut show) = self.arrival.show.take() else { return false };
        let (now, prefs, live) = (ui.input(|i| i.time), self.journey(), status(self.reading.as_ref()));
        let (title, mut copy, mut small);
        small = FICTION.to_owned(); copy = String::new();
        let mut buttons: Vec<(&str, Do)> = vec![];
        let (mut lobby, mut then) = (None, None);
        let offered = prefs["tutorial"] == true;
        match &mut show {
            Show::Arrival { since, calm } => {
                let scenes = [("LIMINAL SYSTEMS CORPORATION", "Spatial Computing Division\nEstablishing connection..."), ("THE ELEVATOR", "Floor 01  ·  Floor 00  ·  Floor -01  ·  Floor ∞"),
                    ("THE INFINITE STATION", "A quiet platform beneath the interface. Fictional atmosphere."), ("LIMINAL CITY", live.as_str()), WELCOME];
                let at = ((now - *since.get_or_insert(now)) / if prefs["shortened"] == true { 0.7 } else { 1.8 }) as usize;
                let last = *calm || at >= scenes.len();
                let s = scenes[if last { scenes.len() - 1 } else { at }];
                (title, copy) = (s.0.into(), s.1.into());
                if s.0 == "LIMINAL CITY" { small.clone_from(&live); }
                buttons.push(("Skip arrival", Do::Skip(true)));
                if last { then = Some(Show::Welcome); }
                ui.ctx().request_repaint_after(std::time::Duration::from_millis(50));
            }
            Show::Welcome => {
                (title, copy) = (WELCOME.0.into(), WELCOME.1.into());
                if offered { buttons.push(("Begin employee orientation", Do::Orient)); }
                buttons.push(("Enter workspace", Do::Close));
            }
            Show::Chapter => {
                let (name, objective, station) = CHAPTERS[self.arrival.chapter];
                title = format!("EMPLOYEE ORIENTATION · {}/{}", self.arrival.chapter + 1, CHAPTERS.len());
                copy = format!("{name}\n\nObjective: {objective}");
                small.clone_from(&live);
                if panels::has(station) { buttons.extend([("Open relevant station", Do::Open), ("Validate objective", Do::Check)]); }
                else { copy += "\n\nThis station is not in this edition yet, so its objective cannot be met here."; buttons.push(("Go on without it", Do::Pass)); }
                buttons.push(("Skip orientation", Do::Close));
            }
            Show::Complete => {
                title = "EMPLOYEE ORIENTATION".into();
                small = "ORIENTATION COMPLETE · Essential workspace tools remain available.".into();
                if CHAPTERS.iter().any(|c| !panels::has(c.2)) { copy = "A chapter was passed over, because its station is not in this edition yet. So the orientation is not recorded as completed.".into(); }
                buttons.extend([("Return to headquarters", Do::Close), ("Replay from chapter 1", Do::Again)]);
            }
            Show::Departure { replay, since, calm, lines } => {
                let gone = now - *since.get_or_insert(now);
                title = if *replay { "END OF SHIFT · REPLAY" } else { "END OF SHIFT" }.into();
                copy = "The lobby lights go out in order. The directory stays lit. Fictional atmosphere.".into();
                small = std::iter::once("REAL STATUS ·").chain(lines.iter().map(String::as_str)).chain(["Text you typed but did not save is not kept."]).chain(replay.then_some("This is a replay. Nothing will close.")).collect::<Vec<_>>().join(" ");
                buttons.push(if *replay { ("Close replay", Do::Close) } else { ("Quit now", Do::Quit) });
                lobby = Some(if *calm { None } else { Some(gone - 2.0) });
                if gone >= if *calm { 3.0 } else { DEPARTS.0.min(DEPARTS.1) } {
                    if *replay { self.say = "Departure replay finished. Nothing was closed.".into(); return false; }
                    ui.ctx().send_viewport_cmd(egui::ViewportCommand::Close);
                }
                ui.ctx().request_repaint();
            }
        }
        let mut act = None;
        let (all, focus) = (ui.max_rect(), std::mem::take(&mut self.arrival.focus));
        if !self.arrival.words.is_empty() { small.clone_from(&self.arrival.words); }
        egui::CentralPanel::default().frame(egui::Frame::NONE.fill(ink(0x080d1c))).show(ui, |ui| {
            if let Some(dark) = lobby { draw_lobby(&ui.painter().with_clip_rect(all), all, dark); }
            let wide = (all.width() - 48.0).min(if lobby.is_some() { 760.0 } else { 720.0 });
            // The card stands in the middle, or at the foot of the lobby.
            let place = if lobby.is_some() { (Align2::CENTER_BOTTOM, vec2(0.0, -22.0)) } else { (Align2::CENTER_CENTER, vec2(0.0, 0.0)) };
            egui::Area::new(egui::Id::unique("arrival")).anchor(place.0, place.1).show(ui.ctx(), |ui| {
                let (fill, edge, room) = if lobby.is_some() { (0x0b0d0e, 0x8f6733, 16) } else { (0x0c1627, 0x45638a, 44) };
                egui::Frame::NONE.fill(ink(fill)).stroke(egui::Stroke::new(1.0, ink(edge))).inner_margin(room).show(ui, |ui| {
                    ui.set_width(wide - 2.0 * f32::from(room));
                    if lobby.is_none() { ui.label(RichText::new("LIMINAL SYSTEMS CORPORATION · ORIENTATION CHANNEL").size(12.0).color(ink(0x73d9dd))); ui.add_space(12.0); }
                    ui.label(RichText::new(&title).size(if lobby.is_some() { 20.0 } else { 32.0 }).color(ink(0xf5d79a)));
                    ui.add_space(8.0);
                    ui.label(RichText::new(&copy).size(16.0).color(ink(0xd8e7ff)));
                    ui.add_space(12.0);
                    ui.label(RichText::new(&small).size(12.0).color(ink(if lobby.is_some() { 0xd5dde8 } else { 0x73d9dd })));
                    ui.add_space(12.0);
                    ui.horizontal_wrapped(|ui| for (i, (words, what)) in buttons.into_iter().enumerate() {
                        let r = ui.button(words);
                        if i == 0 && (focus || ui.memory(|m| m.focused().is_none())) { r.request_focus(); } // the keys always have somewhere to be
                        if r.clicked() { act = Some(what); }
                    });
                    if lobby.is_none() { ui.add_space(8.0); ui.label(RichText::new("Esc skips or closes · fictional atmosphere is labelled · essential workspace access is never locked").size(12.0).color(ink(QUIET))); }
                });
            });
        });
        if act.is_none() && ui.input(|i| i.key_pressed(Key::Escape)) { act = Some(match &show { Show::Arrival { .. } => Do::Skip(false), Show::Departure { replay: false, .. } => Do::Quit, _ => Do::Close }); }
        let staying = act.is_none();
        self.arrival.show = Some(show);
        if staying { if let Some(next) = then { self.seen(); self.arrival.put(next); } }
        match act {
            None => {}
            Some(Do::Skip(offer)) => { self.arrival.show = None; self.seen(); if offer && offered { self.orient(); } }
            Some(Do::Orient) => self.orient(),
            Some(Do::Close) => self.arrival.show = None,
            Some(Do::Quit) => ui.ctx().send_viewport_cmd(egui::ViewportCommand::Close),
            Some(Do::Open) => {
                let (name, _, station) = CHAPTERS[self.arrival.chapter];
                self.arrival.opened = Some(station.into()); self.arrival.show = None;
                self.open_tool(station);
                self.say = format!("{name} opened. Complete the objective using the real station controls, then resume orientation in Comfort and display.");
            }
            Some(Do::Check) => self.next_chapter(true),
            Some(Do::Pass) => self.next_chapter(false),
            Some(Do::Again) => if self.keep_journey(&json!({ "tutorialChapter": 0, "tutorialCompleted": false })) { self.arrival.opened = None; self.orient(); } else { self.arrival.words = NOT_KEPT.into(); },
        }
        true
    }
    /// On to the next chapter, once the record shows this one's objective; or past one whose station is not here.
    fn next_chapter(&mut self, check: bool) {
        let n = self.arrival.chapter;
        if check && !met(n, self.reading.as_ref(), self.arrival.opened.as_deref()) { self.arrival.words = "Not complete yet. The objective checks recorded application state, not a button press.".into(); return; }
        let last = n + 1 == CHAPTERS.len();
        // Completed is recorded only where every chapter could be met.
        let change = if !last { json!({ "tutorialChapter": n + 1 }) } else if CHAPTERS.iter().all(|c| panels::has(c.2)) { json!({ "tutorialChapter": CHAPTERS.len(), "tutorialCompleted": true }) } else { json!({}) };
        if !self.keep_journey(&change) { self.arrival.words = NOT_KEPT.into(); return; }
        if last { self.arrival.put(Show::Complete); } else { self.arrival.opened = None; self.orient(); }
    }
}
const WELCOME: (&str, &str) = ("ARRIVAL AT HEADQUARTERS", "Welcome to LIMINAL OS. This world is yours to build.");
const NOT_KEPT: &str = "Orientation progress could not be saved. Try again or skip.";

/// The lobby: the ceiling strips go out from the nearest on, the lift doors close on a brass seam, and the
/// directory stays lit. `dark` is the seconds since the lights began to go (less than none before that), or
/// nothing for the one picture shown where movement is unwanted: lights down, doors half closed.
fn draw_lobby(p: &Painter, all: Rect, dark: Option<f64>) {
    let unit = (all.width() / 320.0).max(all.height() / 180.0);
    let at = |x: f32, y: f32| -> Pos2 { all.center() + vec2(x - 160.0, y - 90.0) * unit };
    let part = |from: f64, long: f64| dark.map_or(1.0, |t| ((t - from) / long).clamp(0.0, 1.0)) as f32;
    let shade = |c: u32, a: f32| ink(c).gamma_multiply(a);
    let quad = |c: [(f32, f32); 4], ink_: Color32| { p.add(egui::Shape::convex_polygon(c.map(|(x, y)| at(x, y)).to_vec(), ink_, egui::Stroke::NONE)); };
    let fill = |x: f32, y: f32, w: f32, h: f32, c: Color32| { p.rect_filled(Rect::from_min_max(at(x, y), at(x + w, y + h)), 0.0, c); };
    let glow = |x: f32, y: f32, r: f32, flat: f32, c: Color32| {
        let (mut m, o) = (egui::Mesh::default(), at(x, y));
        m.colored_vertex(o, c);
        for i in 0..=32u32 { let a = i as f32 / 32.0 * std::f32::consts::TAU; m.colored_vertex(o + vec2(a.cos(), a.sin() * flat) * r * unit, Color32::TRANSPARENT); if i > 0 { m.add_triangle(0, i, i + 1); } }
        p.add(m);
    };
    // The room.
    quad([(-60.0, -34.0), (380.0, -34.0), (236.0, 37.0), (84.0, 37.0)], ink(0x2d3733));
    quad([(-60.0, -34.0), (84.0, 37.0), (84.0, 116.0), (-60.0, 214.0)], ink(0x455d53)); quad([(380.0, -34.0), (236.0, 37.0), (236.0, 116.0), (380.0, 214.0)], ink(0x455d53));
    fill(84.0, 37.0, 152.0, 79.0, ink(0x4d675c));
    for i in 0..19 { for j in 0..9 { fill(84.6 + i as f32 * 8.0, 37.6 + j as f32 * 8.0, 6.8, 6.8, ink(0x5f7c70)); } }
    for (y, h, c) in [(37.0, 2.0, 0x27312d), (107.0, 1.6, 0x96703a), (109.4, 6.6, 0x33463e)] { fill(84.0, y, 152.0, h, ink(c)); }
    quad([(84.0, 116.0), (236.0, 116.0), (380.0, 214.0), (-60.0, 214.0)], ink(0x18201d));
    for i in 0..6 { let i = i as f32; let out = 13.0 * i * (1.0 + i * 0.16); fill(84.0 - out, 119.0 + i * i * 2.1, 152.0 + 2.0 * out, 0.7, ink(0x24302b)); }
    for (i, (y, h, half)) in [(3.0, 5.0, 128.0), (12.5, 4.0, 106.0), (20.5, 3.0, 88.0), (26.5, 2.4, 74.0), (31.2, 1.8, 63.0f32)].into_iter().enumerate() {
        let lit = 1.0 - 0.95 * part(i as f64 * 0.3, 0.16);
        quad([(160.0 - half - 9.0, y - 2.0), (160.0 + half + 9.0, y - 2.0), (160.0 + half - 3.0, y + h + 2.4), (160.0 - half + 3.0, y + h + 2.4)], shade(0xdfe8d2, 0.18 * lit));
        quad([(160.0 - half, y), (160.0 + half, y), (160.0 + half - 6.0, y + h), (160.0 - half + 6.0, y + h)], shade(0xf4f3e2, lit));
        fill(160.0 - half * 0.7, 164.0 - i as f32 * 9.5, half * 1.4, 1.6, shade(0xe6ecd8, 0.13 * lit));
    }
    fill(-60.0, -40.0, 440.0, 260.0, shade(0x04070a, 0.66 * part(0.0, 1.3)));
    // The desk and its lamp, which stays on.
    for (x, y, w, h, c) in [(203.0, 98.0, 30.0, 3.0, 0x6a4728), (205.0, 101.0, 26.0, 15.0, 0x472f1c), (207.0, 103.0, 22.0, 5.0, 0x563a23), (221.2, 90.0, 1.6, 7.0, 0xa8793c), (219.0, 97.0, 6.0, 1.2, 0xa8793c), (90.0, 105.0, 27.0, 2.4, 0x5b3e25), (92.0, 107.4, 2.0, 8.6, 0x3d2918), (113.0, 107.4, 2.0, 8.6, 0x3d2918)] { fill(x, y, w, h, ink(c)); }
    glow(222.0, 93.0, 27.0, 1.0, shade(0xffcf7d, 0.5));
    quad([(220.0, 85.6), (224.0, 85.6), (226.0, 91.0), (218.0, 91.0)], ink(0xffd98c));
    // The directory.
    glow(160.0, 78.0, 68.0, 0.68, shade(0xfff0c4, 0.5 * part(0.0, 1.2)));
    for (x, y, w, h, c) in [(126.0, 46.0, 68.0, 56.0, 0x9a7038), (126.0, 46.0, 68.0, 1.0, 0xd3a35a), (126.0, 101.0, 68.0, 1.0, 0x5f431f), (129.0, 48.6, 62.0, 5.6, 0x1c1712), (129.0, 56.0, 62.0, 43.0, 0xf2e6c2), (129.0, 56.0, 62.0, 1.0, 0xc9b27c)] { fill(x, y, w, h, ink(c)); }
    p.text(at(160.0, 51.4), Align2::CENTER_CENTER, "DIRECTORY", FontId::monospace(4.4 * unit), ink(0xf3cf87));
    for (i, (floor, w)) in [("12", 26.0), ("09", 19.0), ("07", 30.0), ("04", 22.0), ("01", 27.0)].into_iter().enumerate() {
        let y = 61.4 + i as f32 * 7.6;
        p.text(at(133.0, y + 0.9), Align2::LEFT_CENTER, floor, FontId::monospace(4.8 * unit), ink(0x3b2c18));
        fill(143.0, y, w, 1.8, ink(if i == 4 { 0x8a3d22 } else { 0x6d5a38 })); fill(182.0, y, 5.0, 1.8, ink(0xa48f5f));
    }
    // The lift's doors, and the seam where they meet.
    let shut = if dark.is_none() { 84.0 } else { let t = part(0.2, 1.5); 240.0 * (1.0 - t * t * (3.0 - 2.0 * t)) };
    for (x, edge) in [(-4.0 - shut, 157.6 - shut), (160.0 + shut, 160.0 + shut)] {
        fill(x, 0.0, 164.0, 180.0, ink(0x29231f));
        for i in 0..10 { fill(x + 6.0 + i as f32 * 16.0, 0.0, 1.0, 180.0, ink(if i % 2 == 1 { 0x352d27 } else { 0x211c19 })); }
        fill(x, 118.0, 164.0, 1.4, ink(0x7d5a2e)); fill(x, 122.0, 164.0, 0.8, ink(0x5d4423)); fill(edge, 0.0, 2.4, 180.0, ink(0x8f6733));
    }
    if dark.is_some() { let a = part(1.66, 0.14); for i in 0..10 { let far = i as f32; for x in [160.0 + far, 159.0 - far] { fill(x, 0.0, 1.0, 180.0, shade(0xffe2a0, a * (1.0 - far / 10.0))); } } }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app::Start;
    use crate::session::Place;
    use liminal_base::Clock;

    fn input(at: f64, events: Vec<egui::Event>) -> egui::RawInput { egui::RawInput { time: Some(at), events, focused: true, screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1180.0, 760.0))), ..Default::default() } }
    /// One frame of the screen that is on, `at` seconds in. Answers what is read on it.
    fn frame(app: &mut App, ctx: &egui::Context, at: f64, keys: &[Key]) -> String {
        // A card is measured in its first frame and seen in the next.
        ctx.run_ui(input(at, vec![]), |ui| { app.arrive(ui); }).textures_delta.clear();
        let events = keys.iter().map(|k| egui::Event::Key { key: *k, physical_key: None, pressed: true, repeat: false, modifiers: Default::default() }).collect();
        let mut out = ctx.run_ui(input(at, events), |ui| { app.arrive(ui); });
        out.textures_delta.clear();
        let tree = out.platform_output.accesskit_update.take().unwrap();
        tree.nodes.iter().filter_map(|n| n.1.label().or(n.1.value()).map(str::to_owned)).collect::<Vec<_>>().join(" | ")
    }
    fn app(ctx: &egui::Context) -> (App, std::path::PathBuf) {
        ctx.enable_accesskit();
        let at = std::env::temp_dir().join(format!("liminal-arrival-{}", liminal_base::ids::uuid()));
        let mut a = App::with(ctx, Start { shot: Some("none.png".into()), ..Default::default() });
        a.desk = Some(Desk::open(&Place::at(at.clone()), Clock::system()).unwrap());
        a.start.shot = None;
        a.reading = Some(a.desk.as_ref().unwrap().reading().unwrap());
        (a, at)
    }
    #[test]
    fn the_first_launch_arrives_once_and_says_what_is_fiction() {
        let ctx = egui::Context::default();
        let (mut a, at) = app(&ctx);
        let first = frame(&mut a, &ctx, 1.0, &[]);
        assert!(first.contains("LIMINAL SYSTEMS CORPORATION") && first.contains(FICTION) && first.contains("Skip arrival"), "{first}");
        assert!(frame(&mut a, &ctx, 1.0 + 1.8 * 3.5, &[]).contains("REAL STATUS · 0 projects · 0 recorded crew · 0 queued shifts"));
        assert_eq!(a.journey()["openingSeen"], false);
        frame(&mut a, &ctx, 20.0, &[]);
        assert!(frame(&mut a, &ctx, 20.1, &[]).contains("Begin employee orientation"));
        assert_eq!(a.journey()["openingSeen"], true);
        frame(&mut a, &ctx, 20.2, &[Key::Escape]);
        assert!(a.arrival.show.is_none());
        a.arrival = Arrival::default();
        assert_eq!(frame(&mut a, &ctx, 21.0, &[]), "", "it was seen");
        drop(a); let _ = std::fs::remove_dir_all(at);
    }
    #[test]
    fn a_chapter_is_met_by_the_record_and_never_by_a_press() {
        let ctx = egui::Context::default();
        let (mut a, at) = app(&ctx);
        a.to_arrival(&ctx, "arrival:orientation");
        a.next_chapter(true); // a world is open
        assert_eq!((a.arrival.chapter, a.journey()["tutorialChapter"].clone()), (1, json!(1)));
        a.next_chapter(true);
        assert!(a.arrival.chapter == 1 && a.arrival.words.starts_with("Not complete yet."), "nobody is on the roster");
        a.arrival.chapter = 3;
        a.next_chapter(true); assert_eq!(a.arrival.chapter, 3);
        a.arrival.opened = Some("memory".into());
        a.next_chapter(true); assert_eq!(a.arrival.chapter, 4);
        // A station that is not here can be passed over, but then nothing is recorded as completed.
        a.arrival.chapter = 7; a.next_chapter(true);
        assert!(matches!(a.arrival.show, Some(Show::Complete)));
        assert_eq!(a.journey()["tutorialCompleted"], panels::has("server"));
        drop(a); let _ = std::fs::remove_dir_all(at);
    }
    #[test]
    fn the_departure_counts_what_is_there_and_a_replay_closes_nothing() {
        let ctx = egui::Context::default();
        let (mut a, at) = app(&ctx);
        a.arrival.asked = true;
        a.to_arrival(&ctx, "arrival:departure");
        let words = frame(&mut a, &ctx, 1.0, &[]);
        assert!(words.contains("Tasks running in this app: 0. Approvals waiting in this world: 0. Night shifts queued: 0.") && words.contains("This is a replay. Nothing will close.") && words.contains("Close replay"), "{words}");
        frame(&mut a, &ctx, 4.9, &[]); assert!(a.arrival.show.is_some());
        frame(&mut a, &ctx, 5.1, &[]);
        assert!(a.arrival.show.is_none() && a.say == "Departure replay finished. Nothing was closed.");
        drop(a); let _ = std::fs::remove_dir_all(at);
    }
}
