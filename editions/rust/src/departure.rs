//! "End shift and quit": the one way of closing the app that may show a scene first. What is counted is
//! read from the record; the picture says nothing about the work. The scene takes about four seconds, can
//! be cut short and never runs past five. Closing the window never comes through here. Counterparts:
//! `src/desktop/departure.js`, `src/ui/departure-scene.mjs` and the departure in `src/ui/cinematic.mjs`.
//! Here the picture draws back from the directory board over the desk; the desk itself is not shrunk.
use crate::app::{ink, App};
use crate::session::Desk;
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Painter, Pos2, Rect, RichText};
use liminal_core::cinematic;

const DEADLINE: f64 = 5.0;
/// Asked by a page: to leave, or to see the scene again.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Ask { Leave, #[default] Replay }
pub fn ask(ctx: &egui::Context, what: Ask) { ctx.data_mut(|d| d.insert_temp(egui::Id::unique("departure"), what)); }

/// Each count is read on its own. One that cannot be read is left out, never shown as zero.
pub fn lines(d: &mut Desk) -> Vec<String> {
    let count = |d: &Desk, sql: &str| d.harness().db().int(sql, &[]).ok().filter(|n| *n >= 0);
    let running = count(d, "SELECT COUNT(*) n FROM tasks WHERE status='running'");
    let approvals = count(d, "SELECT COUNT(*) n FROM approvals WHERE status='pending'");
    let night = d.mall().ok().and_then(|m| m.jobs().ok()).map(|l| l.iter().filter(|j| j["status"] == "queued").count() as i64);
    told(running, approvals, night)
}
pub fn told(running: Option<i64>, approvals: Option<i64>, night: Option<i64>) -> Vec<String> {
    let more = |n: i64, t: &str| if n > 0 { format!(" {t}") } else { String::new() };
    [running.map(|n| format!("Tasks running in this world: {n}.{}", more(n, "They stop when the app closes."))), approvals.map(|n| format!("Approvals waiting in this world: {n}.")), night.map(|n| format!("Night shifts queued in this world: {n}.{}", more(n, "They run only while LIMINAL OS is open.")))].into_iter().flatten().collect()
}
/// The scene that is on the screen.
pub struct Parting { replay: bool, since: f64, calm: bool, lines: Vec<String> }
impl Parting { fn ends(&self) -> f64 { if self.calm { 3.0 } else { 4.0 } } }
/// Begins what was asked for, draws the scene, and closes the window when it is over.
pub fn tend(app: &mut App, ui: &mut egui::Ui) {
    let ctx = ui.ctx().clone();
    let (now, close) = (ctx.input(|i| i.time), || ctx.send_viewport_cmd(egui::ViewportCommand::Close));
    if let Some(what) = ctx.data_mut(|d| d.remove_temp::<Ask>(egui::Id::unique("departure"))) {
        if app.parting.is_none() {
            let prefs = app.desk.as_ref().map_or_else(cinematic::defaults, |d| cinematic::load(&d.root));
            if what == Ask::Leave && prefs["closing"] != true { return close(); }
            let calm = prefs["shortened"] == true || prefs["reducedMotion"] == true || crate::panels::calm(&ctx);
            app.parting = Some(Parting { replay: what == Ask::Replay, since: now, calm, lines: app.desk.as_mut().map(lines).unwrap_or_default() });
        }
    }
    let Some(p) = &app.parting else { return };
    let (t, screen) = (now - p.since, ctx.content_rect());
    let mut done = t >= p.ends().min(DEADLINE) || ctx.input(|i| i.key_pressed(egui::Key::Escape));
    egui::Area::new(egui::Id::unique("departure scene")).order(egui::Order::Foreground).fixed_pos(screen.min).show(&ctx, |ui| {
        ui.allocate_rect(screen, egui::Sense::click()); // nothing under the scene can be pressed
        picture(ui.painter(), screen, t, p.calm);
        let wide = (screen.width() - 48.0).min(760.0);
        let at = Rect::from_min_size(pos2(screen.center().x - wide / 2.0, screen.bottom() - 172.0), vec2(wide, 150.0));
        ui.scope_builder(egui::UiBuilder::new().max_rect(at), |ui| egui::Frame::group(ui.style()).fill(ink(0x0b0d0e)).stroke(egui::Stroke::new(1.0, ink(0x8f6733))).show(ui, |ui| {
            ui.set_width(wide - 16.0);
            ui.label(RichText::new(if p.replay { "END OF SHIFT · REPLAY" } else { "END OF SHIFT" }).strong().size(18.0));
            ui.label("The lobby lights go out in order. The directory stays lit. Fictional atmosphere.");
            ui.label(format!("REAL STATUS · {} Text you typed but did not save is not kept.{}", p.lines.join(" "), if p.replay { " This is a replay. Nothing will close." } else { "" }));
            let b = ui.button(if p.replay { "Close replay" } else { "Quit now" });
            if t < 0.2 { b.request_focus(); }
            done |= b.clicked();
        }));
    });
    if !done { return ctx.request_repaint(); }
    let replay = p.replay;
    app.parting = None;
    if replay { app.say = "Departure replay finished. Nothing was closed.".into(); } else { close(); }
}

const BOARD: Rect = Rect { min: Pos2 { x: 129.0, y: 56.0 }, max: Pos2 { x: 191.0, y: 99.0 } };
/// Ceiling strips from the nearest to the one above the board: y, height, half width.
const STRIPS: [(f32, f32, f32); 5] = [(3.0, 5.0, 128.0), (12.5, 4.0, 106.0), (20.5, 3.0, 88.0), (26.5, 2.4, 74.0), (31.2, 1.8, 63.0)];
const ROWS: [(&str, f32); 5] = [("12", 26.0), ("09", 19.0), ("07", 30.0), ("04", 22.0), ("01", 27.0)];
fn eased(t: f64) -> f32 { let t = t.clamp(0.0, 1.0) as f32; t * t * (3.0 - 2.0 * t) }
/// The lobby at a moment of the scene; `calm` is the one still picture, with the doors half closed.
fn picture(p: &Painter, r: Rect, t: f64, calm: bool) {
    let back = if calm { 1.0 } else { eased(t / 1.9) };
    let dark = if calm { 0.95 } else { eased((t - 2.0) / 1.3) };
    let doors = if calm { 84.0 } else { 240.0 * (1.0 - eased((t - 2.2) / 1.5)) };
    let unit = (r.width() / 320.0).max(r.height() / 180.0);
    let near = (r.width() / (BOARD.width() * unit)).max(r.height() / (BOARD.height() * unit));
    let k = unit * near.powf(1.0 - back);
    let focus = BOARD.center().lerp(pos2(160.0, 90.0), back);
    let to = |x: f32, y: f32| r.center() + (pos2(x, y) - focus) * k;
    let faded = |c: u32, a: f32| ink(c).gamma_multiply(a.clamp(0.0, 1.0));
    let quad = |q: [(f32, f32); 4], c: Color32| { p.add(egui::Shape::convex_polygon(q.iter().map(|(x, y)| to(*x, *y)).collect(), c, egui::Stroke::NONE)); };
    let rect = |x: f32, y: f32, w: f32, h: f32, c: Color32| { p.rect_filled(Rect::from_min_max(to(x, y), to(x + w, y + h)), 0.0, c); };
    let p_ = p.with_clip_rect(r);
    p_.rect_filled(r, 0.0, ink(0x18201d));
    // The ceiling and its lights, which go out from the nearest on.
    quad([(-60.0, -34.0), (380.0, -34.0), (236.0, 37.0), (84.0, 37.0)], ink(0x2d3733));
    for (i, (y, h, half)) in STRIPS.iter().enumerate() {
        let lit = if calm { 0.05 } else if t < 2.0 + i as f64 * 0.22 { 1.0 } else { 0.05 };
        quad([(160.0 - half - 9.0, y - 2.0), (160.0 + half + 9.0, y - 2.0), (160.0 + half - 3.0, y + h + 2.4), (160.0 - half + 3.0, y + h + 2.4)], faded(0xdfe8d2, 0.18 * lit));
        quad([(160.0 - half, *y), (160.0 + half, *y), (160.0 + half - 6.0, y + h), (160.0 - half + 6.0, y + h)], faded(0xf4f3e2, lit));
    }
    quad([(-60.0, -34.0), (84.0, 37.0), (84.0, 116.0), (-60.0, 214.0)], ink(0x496258));
    quad([(236.0, 37.0), (380.0, -34.0), (380.0, 214.0), (236.0, 116.0)], ink(0x496258));
    // The wall with its tiles, the brass rail and the floor.
    rect(84.0, 37.0, 152.0, 79.0, ink(0x5f7c70));
    for i in 0..19 { rect(84.0 + i as f32 * 8.0, 37.0, 0.6, 79.0, ink(0x4d675c)); }
    for i in 0..10 { rect(84.0, 37.0 + i as f32 * 8.0, 152.0, 0.6, ink(0x4d675c)); }
    rect(84.0, 37.0, 152.0, 2.0, ink(0x27312d)); rect(84.0, 107.0, 152.0, 1.6, ink(0x96703a)); rect(84.0, 109.4, 152.0, 6.6, ink(0x33463e));
    quad([(84.0, 116.0), (236.0, 116.0), (380.0, 214.0), (-60.0, 214.0)], ink(0x18201d));
    for i in 0..6 { let i = i as f32; rect(84.0 - 13.0 * i * (1.0 + i * 0.16), 119.0 + i * i * 2.1, 152.0 + 26.0 * i * (1.0 + i * 0.16), 0.7, ink(0x24302b)); }
    p_.rect_filled(r, 0.0, faded(0x04070a, 0.66 * dark));
    // What stays lit: the desk lamp and the directory.
    for i in 1..=6 { p.circle_filled(to(222.0, 93.0), 27.0 * k * i as f32 / 6.0, faded(0xffcf7d, 0.06)); }
    rect(203.0, 98.0, 30.0, 3.0, ink(0x6a4728)); rect(205.0, 101.0, 26.0, 15.0, ink(0x472f1c)); rect(221.2, 90.0, 1.6, 7.0, ink(0xa8793c));
    quad([(220.0, 85.6), (224.0, 85.6), (226.0, 91.0), (218.0, 91.0)], ink(0xffd98c));
    for i in 1..=5 { p.circle_filled(to(160.0, 78.0), 60.0 * k * i as f32 / 5.0, faded(0xfff0c4, 0.035 * dark)); }
    rect(126.0, 46.0, 68.0, 56.0, ink(0x9a7038)); rect(129.0, 48.6, 62.0, 5.6, ink(0x1c1712));
    let words = |x: f32, y: f32, size: f32, side: Align2, t: &str, c: u32| { p.text(to(x, y), side, t, FontId::monospace(size * k), ink(c)); };
    words(160.0, 51.4, 4.2, Align2::CENTER_CENTER, "DIRECTORY", 0xf3cf87);
    rect(BOARD.min.x, BOARD.min.y, BOARD.width(), BOARD.height(), ink(0xf2e6c2));
    for (i, (floor, wide)) in ROWS.iter().enumerate() {
        let y = 61.4 + i as f32 * 7.6;
        words(133.0, y + 0.9, 4.4, Align2::LEFT_CENTER, floor, 0x3b2c18);
        rect(143.0, y, *wide, 1.8, ink(if i == 4 { 0x8a3d22 } else { 0x6d5a38 })); rect(182.0, y, 5.0, 1.8, ink(0xa48f5f));
    }
    // The lift doors, and the brass seam where they meet.
    for (x, edge, by) in [(-4.0, 157.6, -doors), (160.0, 160.0, doors)] {
        rect(x + by, -40.0, 164.0, 260.0, ink(0x29231f));
        for i in 0..10 { rect(x + by + 6.0 + i as f32 * 16.0, -40.0, 1.0, 260.0, ink(if i % 2 == 1 { 0x352d27 } else { 0x211c19 })); }
        rect(x + by, 118.0, 164.0, 1.4, ink(0x7d5a2e)); rect(edge + by, -40.0, 2.4, 260.0, ink(0x8f6733));
    }
    if !calm && t > 3.66 { rect(158.5, -40.0, 3.0, 260.0, faded(0xffe2a0, 0.8)); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn what_is_counted_is_read_and_what_cannot_be_is_left_out() {
        assert_eq!(told(Some(2), None, Some(0)), ["Tasks running in this world: 2. They stop when the app closes.", "Night shifts queued in this world: 0."]);
        let mut d = Desk::throwaway(liminal_base::Clock::system()).unwrap();
        assert_eq!(lines(&mut d), ["Tasks running in this world: 0.", "Approvals waiting in this world: 0.", "Night shifts queued in this world: 0."]);
    }
    /// One frame at a time of the clock; answers whether the window was told to close.
    fn frame(app: &mut App, ctx: &egui::Context, time: f64) -> bool {
        let input = egui::RawInput { time: Some(time), screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1180.0, 760.0))), ..Default::default() };
        let mut out = ctx.run_ui(input, |ui| tend(app, ui));
        out.textures_delta.clear();
        out.viewport_output.values().any(|v| v.commands.iter().any(|c| matches!(c, egui::ViewportCommand::Close)))
    }
    #[test]
    fn a_replay_closes_nothing_and_leaving_ends_within_five_seconds() {
        let ctx = egui::Context::default();
        let mut app = App::with(&ctx, crate::app::Start { profile: Some(std::env::temp_dir().join("no-such-liminal-profile")), ..Default::default() });
        app.desk = Some(Desk::throwaway(liminal_base::Clock::system()).unwrap());
        frame(&mut app, &ctx, 10.0);
        ask(&ctx, Ask::Replay);
        for t in [10.1, 11.0, 12.5, 14.0] { assert!(!frame(&mut app, &ctx, t)); assert!(app.parting.is_some()); }
        assert!(!frame(&mut app, &ctx, 14.2) && app.parting.is_none(), "a replay ends and closes nothing");
        assert_eq!(app.say, "Departure replay finished. Nothing was closed.");
        ask(&ctx, Ask::Leave);
        assert!(!frame(&mut app, &ctx, 20.0) && !frame(&mut app, &ctx, 23.9));
        assert!(frame(&mut app, &ctx, 24.1));
        // Without the scene it closes at once.
        let root = app.desk.as_ref().unwrap().root.clone();
        cinematic::save(&root, &cinematic::merge(&cinematic::load(&root), &liminal_base::json!({ "closing": false }))).unwrap();
        ask(&ctx, Ask::Leave);
        assert!(frame(&mut app, &ctx, 30.0) && app.parting.is_none());
    }
}
