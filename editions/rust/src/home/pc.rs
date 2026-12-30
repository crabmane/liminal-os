//! NIGHTDESK: the simulated desktop of the PC in the owner's room (src/ui/home/pc.mjs). It has no
//! shell, reads no file of this computer and reaches no network; what it changes goes through the
//! room's own store or the harness. This file is the shell only: start screen, wallpaper, icons,
//! windows and taskbar. The programs are in `apps.rs` and `chat.rs`.
use super::apps::{self, Night};
use super::{chat, Home};
use crate::app::{ink, PAPER};
use crate::session::{Desk, LOOK_ONLY};
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Id, Key, LayerId, Order, Rect, RichText, Role, Sense, TextureHandle, Ui, WidgetInfo};
use liminal_base::{json, Map, Value};
use liminal_core::reading::Reading;
use liminal_home::pieces::{ACCENTS, LEAVE_ICON, NOTE_ICON, PROGRAMS};
use liminal_home::plan::dot_ink;
use liminal_home::programs::wallpaper;
use std::sync::Arc;

const CELL: (f32, f32) = (92.0, 88.0);
const PAD: f32 = 8.0;
const BOOT: f64 = 1.4;
const BAR: f32 = 36.0;
/// What a program asks of the PC or of the app around it.
pub enum Ask { Say(String), Program(&'static str, Option<String>), Panel(String), Hang(String) }
#[derive(Default)]
struct Open { id: &'static str, small: bool, large: bool, alert: bool, /** What the window's status line says, and whether it is a refusal. */ status: (String, bool), shift: egui::Vec2 }
/// A sitting at the PC: what is open and what is chosen.
#[derive(Default)]
pub struct Pc { boot: Option<f64>, begun: bool, first: Option<&'static str>, open: Vec<Open>, menu: bool, chosen: String, drag: Option<(String, egui::Vec2)>, lamp: (f64, bool) }
impl Pc {
    /// Sits down, with a program to start. The start screen comes first.
    pub fn new(first: Option<&'static str>) -> Self { Self { first, ..Self::default() } }
    /// Already on: for a picture of the window.
    pub fn on() -> Self { Self { begun: true, ..Self::default() } }
    fn start(&mut self, ctx: &egui::Context, id: &'static str) {
        self.menu = false;
        match self.open.iter_mut().find(|o| o.id == id) { Some(o) => { o.small = false; o.alert = false; } None => self.open.push(Open { id, ..Open::default() }) }
        ctx.move_to_top(layer(id));
    }
    /// The window on top, if any is open and not put down.
    fn front(&self, ctx: &egui::Context) -> Option<&'static str> { ctx.memory(|m| m.layer_ids().filter_map(|l| self.open.iter().find(|o| !o.small && layer(o.id) == l).map(|o| o.id)).last()).or_else(|| self.open.iter().rev().find(|o| !o.small).map(|o| o.id)) }
}
fn layer(id: &'static str) -> LayerId { LayerId::new(Order::Middle, window(id)) }
fn window(id: &'static str) -> Id { Id::unique(("nightdesk", id)) }
/// A square of dots as an image, kept so it is made once.
pub fn dots(h: &mut Home, ctx: &egui::Context, side: usize, dots: &str) -> TextureHandle {
    if let Some(t) = h.thumbs.iter().find(|t| t.0 == dots) { return t.1.clone(); }
    let px: Vec<Color32> = dots.bytes().map(|c| dot_ink(c).map_or(Color32::TRANSPARENT, ink)).collect();
    let t = ctx.load_texture("dots", egui::ColorImage::new([side, px.len() / side.max(1)], px), egui::TextureOptions::NEAREST);
    if h.thumbs.len() > 400 { h.thumbs.clear(); }
    h.thumbs.push((dots.to_owned(), t.clone()));
    t
}
/// What stands on the desktop: the programs, then the owner's notes and pictures.
struct Icon { key: String, name: String, program: &'static str, with: Option<String>, side: usize, art: String }
fn icons(state: &Value) -> Vec<Icon> {
    let mut out: Vec<Icon> = PROGRAMS.iter().map(|p| Icon { key: p.id.into(), name: p.name.into(), program: p.id, with: None, side: 16, art: p.icon.into() }).collect();
    let word = |v: &Value, k: &str| v[k].as_str().unwrap_or("").to_owned();
    for n in state["notes"].as_array().into_iter().flatten() { out.push(Icon { key: format!("note:{}", word(n, "id")), name: word(n, "title"), program: "notes", with: Some(word(n, "id")), side: 16, art: NOTE_ICON.into() }); }
    for p in state["pictures"].as_array().into_iter().flatten() { out.push(Icon { key: format!("picture:{}", word(p, "id")), name: word(p, "name"), program: "pad", with: Some(word(p, "id")), side: p["side"].as_u64().unwrap_or(16) as usize, art: word(p, "dots") }); }
    out
}
/// Where each icon stands: where it was put, else down the first free column.
fn places(list: &[Icon], saved: &Value, cols: i64, rows: i64) -> Vec<(i64, i64)> {
    let mut taken: Vec<(i64, i64)> = vec![];
    let mut at: Vec<Option<(i64, i64)>> = list.iter().map(|i| {
        let p = &saved[&i.key];
        let p = (p[0].as_i64()?, p[1].as_i64()?);
        (p.0 < cols && p.1 < rows && !taken.contains(&p)).then(|| { taken.push(p); p })
    }).collect();
    let mut n = 0;
    for a in at.iter_mut().filter(|a| a.is_none()) { while taken.contains(&(n / rows, n % rows)) { n += 1; } let p = (n / rows, n % rows); taken.push(p); *a = Some(p); }
    at.into_iter().flatten().collect()
}

pub(super) fn draw(ui: &mut Ui, h: &mut Home, d: &mut Desk, r: Option<&Reading>) {
    let Some(mut pc) = h.pc.take() else { return };
    let mut night = std::mem::take(&mut h.night);
    let (stay, asks) = desktop(ui, &mut pc, &mut night, h, d, r);
    h.pc = Some(pc);
    for a in asks {
        match a {
            Ask::Say(words) => h.tell(words), Ask::Program(id, with) => { night.show(id, with); if let Some(p) = &mut h.pc { p.start(ui.ctx(), id); } }
            Ask::Panel(id) => { night.close(h, d); h.stand_up(); h.leave = Some(Some(id)); }
            Ask::Hang(id) => { night.close(h, d); h.stand_up(); h.decorate(true); h.tab = 0; h.group = liminal_home::pieces::GROUPS.iter().position(|g| g.0 == "walls").unwrap_or(0); h.hold("frame_square", Some(id)); h.tell("Your picture is in your hand. Press a wall to hang it."); }
        }
    }
    if !stay { night.close(h, d); h.stand_up(); }
    h.night = night;
}
fn desktop(ui: &mut Ui, pc: &mut Pc, night: &mut Night, h: &mut Home, d: &mut Desk, r: Option<&Reading>) -> (bool, Vec<Ask>) {
    let (mut asks, mut stay, now, ctx) = (vec![], true, ui.input(|i| i.time), ui.ctx().clone());
    let rect = ui.available_rect_before_wrap();
    let desk = h.desk().clone();
    let word = |k: &str| desk[k].as_str().unwrap_or("").to_owned();
    let accent = ink(ACCENTS.iter().find(|a| a.0 == word("accent")).map_or(ACCENTS[0].2, |a| a.2));
    // The start screen, which any key or press skips.
    if !pc.begun {
        let from = *pc.boot.get_or_insert(now);
        let part = ((now - from) / (BOOT * 0.75)).min(1.0);
        let p = ui.painter();
        p.rect_filled(rect, 0.0, ink(0x07060c));
        let lines = [word("name"), "simulated desktop: no shell, no network".into(), format!("memory: {:03} K", (640.0 * part) as i32)];
        let mut left = (lines.iter().map(|l| l.chars().count()).sum::<usize>() as f64 * part) as usize;
        for (i, l) in lines.iter().enumerate() { let n = l.chars().count(); p.text(rect.min + vec2(36.0, 40.0 + i as f32 * 24.0), Align2::LEFT_TOP, l.chars().take(left).collect::<String>(), FontId::monospace(16.0), accent); left = left.saturating_sub(n); }
        p.text(rect.left_bottom() + vec2(36.0, -36.0), Align2::LEFT_BOTTOM, "Press any key to skip.", FontId::monospace(12.0), ink(0x8b8499));
        let any = ui.input(|i| i.pointer.any_pressed() || i.events.iter().any(|e| matches!(e, egui::Event::Key { pressed: true, key, .. } if *key != Key::Tab)));
        if now - from > BOOT || (any && now > from) { pc.begun = true; if let Some(id) = pc.first.take() { pc.start(&ctx, id); } }
        ctx.request_repaint();
        return (true, asks);
    }
    if let Some(id) = pc.first.take() { pc.start(&ctx, id); }
    let area = Rect::from_min_max(rect.min, pos2(rect.right(), rect.bottom() - BAR));
    let front = pc.front(&ctx);
    // Escape closes the menu, then the window on top, then stands up. A program may keep it for itself.
    if ui.input(|i| i.key_pressed(Key::Escape)) && !egui::Popup::is_any_open(&ctx) && !night.escape(front) {
        if pc.menu { pc.menu = false; } else if let Some(id) = front { night.shut(id, h, d); pc.open.retain(|o| o.id != id); } else { stay = false; }
    }
    paper(ui, h, night, &desk, area);
    let list = icons(&h.state);
    stand(ui, pc, h, d, &list, area, accent, &mut asks);
    // The windows, each a program.
    let mut shut = vec![];
    for i in 0..pc.open.len() {
        let id = pc.open[i].id;
        if pc.open[i].small { continue; }
        let Some(about) = PROGRAMS.iter().find(|p| p.id == id) else { continue };
        let top = front == Some(id);
        let mut w = egui::Window::new(about.name).id(window(id)).title_bar(false).collapsible(false).constrain_to(area).frame(egui::Frame::NONE.fill(ink(0x1d1927)).stroke(egui::Stroke::new(if top { 2.0 } else { 1.0 }, if top { accent } else { ink(0x565064) })).inner_margin(6.0));
        let n = i as f32;
        w = if pc.open[i].large { w.fixed_rect(area.shrink(8.0)) } else { w.default_rect(Rect::from_min_size(area.min + vec2((108.0 + n * 28.0).min((area.width() - about.size.0).max(0.0)), (20.0 + n * 26.0).min((area.height() - about.size.1).max(0.0))), vec2(about.size.0, about.size.1).min(area.size() - vec2(14.0, 14.0)))).min_size(vec2(260.0, 180.0)).resizable(true) };
        let shift = std::mem::take(&mut pc.open[i].shift);
        if shift != egui::Vec2::ZERO { if let Some(at) = ctx.memory(|m| m.area_rect(window(id))) { w = w.current_pos(at.min + shift); } }
        let status = pc.open[i].status.clone();
        let mut said: Option<(String, bool)> = None;
        w.show(&ctx, |ui| {
            // The title is a handle for the pointer, and the arrow keys move the window while it has the focus.
            ui.horizontal(|ui| {
                let title = night.title(id).map_or(about.name.to_owned(), |t| format!("{} - {t}", about.name));
                let r = ui.add(egui::Label::new(RichText::new(&title).strong().color(accent)).truncate().selectable(false).sense(Sense::focusable_noninteractive()));
                r.widget_info(|| WidgetInfo::labeled(Role::Button, true, format!("{title}, title bar. Arrow keys move the window.")));
                if r.has_focus() {
                    ui.painter().rect_stroke(r.rect.expand(2.0), 2.0, egui::Stroke::new(1.0, accent), egui::StrokeKind::Outside);
                    ui.memory_mut(|m| m.set_focus_lock_filter(r.id, egui::EventFilter { tab: false, horizontal_arrows: true, vertical_arrows: true, escape: false }));
                    for (k, x, y) in [(Key::ArrowLeft, -16.0, 0.0), (Key::ArrowRight, 16.0, 0.0), (Key::ArrowUp, 0.0, -16.0), (Key::ArrowDown, 0.0, 16.0)] { if ui.input(|i| i.key_pressed(k)) { pc.open[i].shift += vec2(x, y); } }
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if super::tools::button(ui, true, "×", &format!("Close {}", about.name)) { shut.push(id); }
                    if super::tools::button(ui, true, if pc.open[i].large { "❐" } else { "□" }, &format!("{} {}", if pc.open[i].large { "Restore" } else { "Maximise" }, about.name)) { pc.open[i].large = !pc.open[i].large; }
                    if super::tools::button(ui, true, "_", &format!("Minimise {}", about.name)) { pc.open[i].small = true; }
                });
            });
            ui.separator();
            if d.look && !matches!(id, "floor" | "hypernet" | "station") { ui.colored_label(ink(0xffd69f), LOOK_ONLY); }
            egui::Panel::bottom(Id::unique(("status", id))).resizable(false).frame(egui::Frame::NONE).show(ui, |ui| { let (t, bad) = &status; ui.label(RichText::new(if t.is_empty() { " " } else { t }).size(12.0).color(if *bad { ink(0xff9c8f) } else { ink(0xbaf4d1) })); });
            egui::CentralPanel::default().frame(egui::Frame::NONE).show(ui, |ui| {
                let mut c = apps::Ctx { h, d, reading: r, asks: &mut asks, said: &mut said, accent };
                match id { "notes" => night.notes.draw(ui, &mut c), "pad" => night.pad.draw(ui, &mut c), "floor" => night.floor.draw(ui, &mut c), "control" => night.control.draw(ui, &mut c), "station" => apps::station(ui, &mut c), "hypernet" => night.web.draw(ui, &mut c), _ => { if chat::draw(ui, &mut night.chat, &mut c) { pc.open[i].alert = !top; } } }
            });
        });
        if top { pc.open[i].alert = false; }
        if let Some(s) = said { if s.1 { asks.push(Ask::Say(s.0.clone())); } pc.open[i].status = s; }
    }
    for id in shut { night.shut(id, h, d); pc.open.retain(|o| o.id != id); }
    // The screen's own lines, over everything and in nobody's way.
    if desk["scan"] == true { let p = ctx.layer_painter(LayerId::new(Order::Foreground, Id::unique("scan"))).with_clip_rect(area); let mut mesh = egui::Mesh::default(); let mut y = area.top(); while y < area.bottom() { mesh.add_colored_rect(Rect::from_min_size(pos2(area.left(), y), vec2(area.width(), 1.0)), Color32::from_black_alpha(46)); y += 3.0; } p.add(mesh); }
    if !taskbar(ui, pc, h, d, Rect::from_min_max(pos2(rect.left(), area.bottom()), rect.max), front, accent, now) { stay = false; }
    ui.advance_cursor_after_rect(rect);
    (stay, asks)
}
fn paper(ui: &mut Ui, h: &mut Home, night: &mut Night, desk: &Value, area: Rect) {
    let hung = desk["picture"].as_str().and_then(|id| h.album.iter().find(|a| a.id == id)).cloned();
    let (w, tall) = ((area.width() / 4.0).ceil().max(80.0) as usize, (area.height() / 4.0).ceil().max(60.0) as usize);
    let id = if hung.is_some() { "plain" } else { desk["paper"].as_str().unwrap_or("plain") };
    let key = (id.to_owned(), w, tall);
    if night.paper.as_ref().is_none_or(|p| p.0 != key) {
        let px = wallpaper(id, w, tall, 0).into_iter().map(|[r, g, b]| Color32::from_rgb(r, g, b)).collect();
        night.paper = Some((key, ui.ctx().load_texture("paper", egui::ColorImage::new([w, tall], px), egui::TextureOptions::NEAREST)));
    }
    let whole = Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0));
    let p = ui.painter().with_clip_rect(area);
    if let Some((_, t)) = &night.paper { p.image(t.id(), Rect::from_min_size(area.min, vec2(w as f32 * 4.0, tall as f32 * 4.0)), whole, Color32::WHITE); }
    if let Some(pic) = hung { let k = (area.width().min(area.height()) * 0.75 / pic.side as f32).floor().max(1.0) * pic.side as f32; let t = dots(h, ui.ctx(), pic.side, &pic.dots); p.image(t.id(), Rect::from_center_size(area.center(), vec2(k, k)), whole, Color32::WHITE); }
}
#[allow(clippy::too_many_arguments)]
fn stand(ui: &mut Ui, pc: &mut Pc, h: &mut Home, d: &mut Desk, list: &[Icon], area: Rect, accent: Color32, asks: &mut Vec<Ask>) {
    let cols = (((area.width() - PAD) / CELL.0).floor() as i64).max(1);
    let rows = (((area.height() - PAD) / CELL.1).floor() as i64).max(1).max((list.len() as i64 + cols - 1) / cols);
    let at = places(list, &h.desk()["icons"], cols, rows);
    let corner = |(c, r): (i64, i64)| area.min + vec2(PAD + c as f32 * CELL.0, PAD + r as f32 * CELL.1);
    let mut moved = None;
    for (i, icon) in list.iter().enumerate() {
        let mut from = corner(at[i]);
        if let Some((k, by)) = &pc.drag { if *k == icon.key { from += *by; } }
        let cell = Rect::from_min_size(from, vec2(CELL.0 - 6.0, CELL.1 - 4.0));
        let r = ui.interact(cell, Id::unique(("icon", &icon.key)), Sense::click_and_drag());
        // Two notes may share a title: such an icon is heard with its own number too.
        let twice = list.iter().filter(|o| o.name == icon.name).count() > 1;
        let heard = match &icon.with { Some(id) if twice => format!("{} ({id})", icon.name), _ => icon.name.clone() };
        let on = pc.chosen == icon.key || r.has_focus();
        r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, &heard));
        let art = dots(h, ui.ctx(), icon.side, &icon.art);
        let p = ui.painter().with_clip_rect(area);
        if on || r.hovered() { p.rect(cell, 3.0, Color32::from_rgba_unmultiplied(20, 16, 40, if on { 170 } else { 90 }), egui::Stroke::new(1.0, if on { accent } else { Color32::TRANSPARENT }), egui::StrokeKind::Inside); }
        p.image(art.id(), Rect::from_center_size(cell.center_top() + vec2(0.0, 28.0), vec2(48.0, 48.0)), Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
        let mut job = egui::text::LayoutJob::simple(icon.name.clone(), FontId::proportional(12.0), ink(PAPER), cell.width() - 4.0);
        job.halign = egui::Align::Center; job.wrap.max_rows = 2;
        let words: Arc<egui::Galley> = p.layout_job(job);
        let foot = pos2(cell.center().x, cell.top() + 54.0);
        p.rect_filled(Rect::from_center_size(foot + vec2(0.0, words.size().y / 2.0), words.size() + vec2(6.0, 2.0)), 2.0, Color32::from_rgba_unmultiplied(10, 8, 20, 150));
        p.galley(foot, words, ink(PAPER));
        if r.clicked() { pc.chosen = icon.key.clone(); }
        let enter = r.has_focus() && ui.input(|i| i.key_pressed(Key::Enter));
        if r.double_clicked() || enter { asks.push(Ask::Program(icon.program, icon.with.clone())); }
        if r.drag_started() { pc.chosen = icon.key.clone(); pc.drag = Some((icon.key.clone(), egui::Vec2::ZERO)); }
        if r.dragged() { if let Some((_, by)) = &mut pc.drag { *by += r.drag_delta(); } }
        if r.drag_stopped() { if let Some((_, by)) = pc.drag.take() { let to = corner(at[i]) + by - area.min; moved = Some((i, ((((to.x - PAD) / CELL.0).round() as i64).clamp(0, cols - 1), (((to.y - PAD) / CELL.1).round() as i64).clamp(0, rows - 1)))); } }
    }
    // Every icon's place is saved with the moved one, so the others do not shuffle up behind it.
    if let Some((i, to)) = moved.filter(|(i, to)| at[*i] != *to) {
        let mut all = at.clone();
        if let Some(there) = at.iter().position(|p| *p == to) { all[there] = at[i]; }
        all[i] = to;
        let saved: Map<String, Value> = list.iter().zip(&all).take(120).map(|(i, p)| (i.key.clone(), json!([p.0, p.1]))).collect();
        if let Err(e) = h.set_desk(d, json!({ "icons": saved })) { asks.push(Ask::Say(e.0)); }
    }
}
#[allow(clippy::too_many_arguments)]
fn taskbar(ui: &mut Ui, pc: &mut Pc, h: &mut Home, d: &Desk, bar: Rect, front: Option<&'static str>, accent: Color32, now: f64) -> bool {
    let (mut stay, ctx) = (true, ui.ctx().clone());
    ui.painter().rect_filled(bar, 0.0, ink(0x14111c));
    let mut row = ui.new_child(egui::UiBuilder::new().max_rect(bar.shrink2(vec2(6.0, 4.0))).layout(egui::Layout::left_to_right(egui::Align::Center)));
    let start = row.add(egui::Button::new(RichText::new("Start").strong().color(ink(0x14111c))).fill(accent));
    start.widget_info(|| WidgetInfo::selected(Role::Button, true, pc.menu, "Start"));
    if start.clicked() { pc.menu = !pc.menu; }
    row.separator();
    let mut raise = None;
    for o in &pc.open {
        let name = PROGRAMS.iter().find(|p| p.id == o.id).map_or(o.id, |p| p.name);
        let words = if o.alert { format!("{name} •") } else { name.to_owned() };
        let on = front == Some(o.id);
        let r = row.add(egui::Button::selectable(on, words));
        r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, if o.alert { format!("Window: {name}, something new") } else if o.small { format!("Window: {name}, put down") } else { format!("Window: {name}") }));
        if r.clicked() { raise = Some((o.id, on)); }
    }
    if let Some((id, on)) = raise { if on { if let Some(o) = pc.open.iter_mut().find(|o| o.id == id) { o.small = true; } } else { pc.start(&ctx, id); } }
    if now - pc.lamp.0 > 0.8 || pc.lamp.0 == 0.0 { pc.lamp = (now.max(0.001), d.harness().agents().is_ok_and(|a| a.iter().any(|a| a.state == "working"))); }
    row.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
        if ui.button("Stand up").clicked() { stay = false; }
        let t = crate::city::now();
        ui.label(RichText::new(format!("{:02}:{:02}", t.hour, t.minute)).monospace());
        let words = if pc.lamp.1 { "An agent is working" } else { "No agent is working" };
        ui.label(RichText::new(format!("{} {words}", if pc.lamp.1 { "●" } else { "○" })).size(12.0).color(if pc.lamp.1 { accent } else { ink(0x8b8499) }));
    });
    if pc.menu {
        let menu = egui::Area::new(Id::unique("start menu")).order(Order::Foreground).anchor(Align2::LEFT_BOTTOM, vec2(bar.left() + 4.0 - ctx.content_rect().left(), bar.top() - 2.0 - ctx.content_rect().bottom())).show(&ctx, |ui| {
            egui::Frame::NONE.fill(ink(0x1d1927)).stroke(egui::Stroke::new(1.0, accent)).inner_margin(6.0).show(ui, |ui| {
                for (id, name, about, icon) in PROGRAMS.iter().map(|p| (p.id, p.name, p.about, p.icon)).chain([("", "Stand up", "Leave the PC and go back to your room.", LEAVE_ICON)]) {
                    let art = dots(h, ui.ctx(), 16, icon);
                    let r = ui.add(egui::Button::image_and_text(egui::Image::new((art.id(), vec2(32.0, 32.0))), format!("{name}\n{about}")).min_size(vec2(396.0, 40.0)));
                    r.widget_info(|| WidgetInfo::labeled(Role::Button, true, format!("{name}: {about}")));
                    if r.clicked() { if id.is_empty() { stay = false; } else { pc.start(ui.ctx(), id); } }
                }
            });
        });
        if menu.response.clicked_elsewhere() && !start.clicked() { pc.menu = false; }
    }
    stay
}
#[cfg(test)]
pub(super) fn opened(pc: &Pc) -> Vec<&'static str> { pc.open.iter().map(|o| o.id).collect() }
