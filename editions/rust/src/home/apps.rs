//! The programs of the PC in your room, except the chat (src/ui/home/apps). What they draw or work out
//! is in `liminal_home::programs`; what they save goes through the room's own store.
use super::pc::{dots, Ask};
use super::tools::{button, line, pick, quiet, Pending};
use super::{chat, Home};
use crate::app::{ink, PAPER};
use crate::panels;
use crate::session::Desk;
use eframe::egui::{self, vec2, Color32, Key, Rect, RichText, Role, Sense, TextureHandle, Ui, WidgetInfo};
use liminal_base::{ids, json, Value};
use liminal_core::reading::{text, Reading};
use liminal_home::pieces::{ACCENTS, INKS, PANEL_GROUPS, PAPERS, STARTERS};
use liminal_home::plan::dot_ink;
use liminal_home::programs::{self as p, Steps, Tool};
use liminal_home::room::Album;

/// What a program has while it draws.
pub struct Ctx<'a> { pub h: &'a mut Home, pub d: &'a mut Desk, pub reading: Option<&'a Reading>, pub asks: &'a mut Vec<Ask>, /** Set to change the window's status line; true for a refusal. */ pub said: &'a mut Option<(String, bool)>, pub accent: Color32 }
impl Ctx<'_> {
    pub fn say(&mut self, words: impl Into<String>) { *self.said = Some((words.into(), false)); }
    pub fn refuse(&mut self, words: impl Into<String>) { *self.said = Some((words.into(), true)); }
    pub fn can(&self) -> bool { !self.d.look }
}
/// A button that removes on its second press, and says which thing it is about.
fn remove(ui: &mut Ui, can: bool, armed: bool, what: &str) -> bool { let shown = if armed { "Press again to remove" } else { "Remove" }; button(ui, can, shown, &format!("{shown} this {what}")) }
/// What the programs keep while the world is open, also when they are closed or the owner stands up.
#[derive(Default)]
pub struct Night { pub notes: Notes, pub pad: Pad, pub floor: Floor, pub control: Control, pub web: Web, pub chat: chat::Chat, pub paper: Option<((String, usize, usize), TextureHandle)> }
impl Night {
    /// What a program was asked to show: a note, a picture or an address.
    pub fn show(&mut self, id: &str, with: Option<String>) { match (id, with) { ("notes", Some(n)) => self.notes.want = Some(n), ("pad", Some(n)) => self.pad.want = Some(n), ("hypernet", Some(to)) => self.web.go(&p::address(&to)), _ => {} } }
    pub fn title(&self, id: &str) -> Option<String> { match id { "notes" => Some(self.notes.title.clone()), "pad" => Some(self.pad.steps.now.name.trim().to_owned()), "hypernet" => Some(self.web.title.clone()), _ => None }.filter(|t| !t.is_empty()) }
    /// Whether a program needs Escape for itself: a line that has only one end.
    pub fn escape(&mut self, front: Option<&str>) -> bool { front == Some("pad") && self.pad.anchor.take().is_some() }
    pub fn shut(&mut self, id: &str, h: &mut Home, d: &mut Desk) { if id == "notes" { if let Err(e) = self.notes.flush(h, d) { h.tell(e); } self.notes.begun = false; } }
    pub fn close(&mut self, h: &mut Home, d: &mut Desk) { self.shut("notes", h, d); }
}

// ---- Notes: a list and a page. A note saves itself shortly after the typing stops and when its window closes.
#[derive(Default)]
pub struct Notes { begun: bool, id: Option<String>, pub title: String, text: String, /** When something was typed that is not saved. */ since: Option<f64>, failed: bool, armed: bool, pub want: Option<String> }
impl Notes {
    fn list(h: &Home) -> Vec<(String, String, String)> { h.state["notes"].as_array().into_iter().flatten().map(|n| { let g = |k: &str| n[k].as_str().unwrap_or("").to_owned(); (g("id"), g("title"), g("text")) }).collect() }
    fn open(&mut self, h: &Home, id: Option<&str>) {
        let n = Self::list(h).into_iter().find(|n| Some(n.0.as_str()) == id);
        *self = Self { begun: true, ..Self::default() };
        if let Some((id, title, text)) = n { self.id = Some(id); self.title = title; self.text = text; }
    }
    /// Saves what was typed. What could not be saved stays in the window.
    pub fn flush(&mut self, h: &mut Home, d: &mut Desk) -> Result<(), String> {
        if self.since.take().is_none() || (self.id.is_none() && self.title.trim().is_empty() && self.text.trim().is_empty()) { return Ok(()); }
        let mut note = json!({ "title": if self.title.trim().is_empty() { "Untitled note" } else { self.title.trim() }, "text": self.text });
        if let Some(id) = &self.id { note["id"] = id.clone().into(); }
        match h.keep(d, |s| s.save_note(&note)) { Ok(v) => { self.id = v["id"].as_str().map(str::to_owned); self.failed = false; Ok(()) } Err(e) => { self.failed = true; Err(e.0) } }
    }
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx) {
        let list = Self::list(c.h);
        if !self.begun { let first = list.first().map(|n| n.0.clone()); if self.failed && !self.text.is_empty() { self.begun = true; } else { self.open(c.h, first.as_deref()); } }
        let mut to: Option<Option<String>> = self.want.take().filter(|w| Some(w) != self.id.as_ref()).map(Some);
        egui::Panel::left("notes list").resizable(false).default_size(150.0).frame(egui::Frame::NONE.inner_margin(4.0)).show(ui, |ui| {
            if ui.add_enabled(c.can(), egui::Button::new("New note")).clicked() { to = Some(None); }
            egui::ScrollArea::vertical().show(ui, |ui| for (id, title, _) in &list {
                let (on, twice) = (self.id.as_ref() == Some(id), list.iter().filter(|n| n.1 == *title).count() > 1);
                let r = ui.selectable_label(on, title);
                r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, if twice { format!("Open note: {title} ({id})") } else { format!("Open note: {title}") }));
                if r.clicked() && !on { to = Some(Some(id.clone())); }
            });
            if list.is_empty() { quiet(ui, "No notes yet."); }
        });
        egui::CentralPanel::default().frame(egui::Frame::NONE.inner_margin(4.0)).show(ui, |ui| {
            let now = ui.input(|i| i.time);
            let a = ui.add_enabled(c.can(), egui::TextEdit::singleline(&mut self.title).hint_text("Title").char_limit(60).desired_width(f32::INFINITY));
            a.widget_info(|| WidgetInfo::labeled(Role::TextInput, true, "Title"));
            let foot = 30.0;
            let b = egui::ScrollArea::vertical().max_height(ui.available_height() - foot).auto_shrink(false).show(ui, |ui| ui.add_enabled(c.can(), egui::TextEdit::multiline(&mut self.text).hint_text("Write here. It saves by itself.").char_limit(8000).desired_width(f32::INFINITY).desired_rows(9))).inner;
            b.widget_info(|| WidgetInfo::labeled(Role::MultilineTextInput, true, "Note"));
            if a.changed() || b.changed() { self.since = Some(now); self.armed = false; self.failed = false; }
            ui.horizontal(|ui| {
                quiet(ui, if self.failed { "Not saved" } else if self.since.is_some() { "Not saved yet" } else if self.id.is_some() { "Saved" } else { "" });
                if remove(ui, c.can() && (self.id.is_some() || !self.text.is_empty()), self.armed, "note") {
                    if !self.armed { self.armed = true; } else {
                        self.since = None;
                        match self.id.clone().map_or(Ok(Value::Null), |id| c.h.keep(c.d, |s| s.remove_note(&id.into()))) { Ok(_) => { let first = Self::list(c.h).first().map(|n| n.0.clone()); self.open(c.h, first.as_deref()); c.say("Removed."); } Err(e) => { self.armed = false; c.refuse(e.0); } }
                    }
                }
            });
            if self.since.is_some_and(|s| now - s > 0.8 || a.lost_focus() || b.lost_focus()) { match self.flush(c.h, c.d) { Ok(()) => c.say(""), Err(e) => c.refuse(e) } }
            if self.since.is_some() { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        });
        // A note that could not be saved is not left for another one.
        if let Some(to) = to { match self.flush(c.h, c.d) { Ok(()) => { self.open(c.h, to.as_deref()); } Err(e) => c.refuse(e) } }
    }
}

// ---- Control panel: how this PC looks. Every choice is saved at once.
#[derive(Default)]
pub struct Control { typed: Vec<(String, String)> }
impl Pending for Control { fn typed(&mut self) -> &mut Vec<(String, String)> { &mut self.typed } }
impl Control {
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx) {
        let (can, now) = (c.can(), c.h.desk().clone());
        let word = |k: &str| now[k].as_str().unwrap_or("");
        let (mut to, mut done): (Option<Value>, _) = (None, "Saved.");
        if let Some(name) = line(self, ui, can, "Name of this PC", word("name"), 16) { to = Some(json!({ "name": name })); }
        let papers: Vec<_> = PAPERS.iter().map(|p| (p.0.to_owned(), p.1.to_owned())).collect();
        // A wallpaper chosen here is shown, so a picture that was in its place goes.
        if let Some(v) = pick(ui, can, "Wallpaper", &papers, word("paper")) { to = Some(json!({ "paper": v, "picture": null })); }
        ui.label("Colour");
        ui.horizontal_wrapped(|ui| for (id, name, color) in ACCENTS { let r = ui.add_enabled(can, egui::Button::selectable(word("accent") == *id, RichText::new(format!("■ {name}")).color(ink(*color)))); r.widget_info(|| WidgetInfo::selected(Role::Button, can, word("accent") == *id, format!("Colour: {name}"))); if r.clicked() { to = Some(json!({ "accent": id })); } });
        let mut scan = now["scan"] == true;
        if ui.add_enabled(can, egui::Checkbox::new(&mut scan, "Screen lines")).changed() { to = Some(json!({ "scan": scan })); }
        ui.horizontal(|ui| {
            if ui.add_enabled(can, egui::Button::new("Tidy icons")).clicked() { to = Some(json!({ "icons": {} })); done = "Icons tidied."; }
            if ui.add_enabled(can && !now["picture"].is_null(), egui::Button::new("Forget the wallpaper picture")).clicked() { to = Some(json!({ "picture": null })); }
        });
        quiet(ui, "The wallpaper stands still in this edition.");
        if let Some(change) = to { match c.h.set_desk(c.d, change) { Ok(()) => c.say(done), Err(e) => c.refuse(e.0) } }
    }
}

// ---- Your station: the app's own panels. Pressing one leaves the PC for it.
pub fn station(ui: &mut Ui, c: &mut Ctx) {
    egui::ScrollArea::vertical().auto_shrink(false).show(ui, |ui| {
        quiet(ui, "These are the real panels of your station. Opening one stands you up from the PC. The ones that this edition does not have yet are left out.");
        for (name, list) in PANEL_GROUPS {
            let here: Vec<_> = list.iter().filter(|e| panels::has(e.0)).collect();
            if here.is_empty() { continue; }
            super::tools::heading(ui, name);
            for (id, code, label, about) in here { if ui.add(egui::Button::new(format!("{code}  {label}\n{about}")).wrap().min_size(vec2(ui.available_width() - 12.0, 36.0))).clicked() { c.asks.push(Ask::Panel((*id).into())); } }
        }
    });
}

// ---- Night Floor: a light-switch puzzle. The shift is over when every window is dark.
pub struct Floor { shift: usize, first: p::Board, board: p::Board, moves: usize, fewest: usize, seed: u32 }
fn floor_seed_byte(n: u32, b: u8) -> u32 { n.wrapping_mul(31).wrapping_add(u32::from(b)) }
impl Default for Floor { fn default() -> Self { let mut f = Self { shift: 1, first: 0, board: 0, moves: 0, fewest: 0, seed: ids::uuid().bytes().fold(7, floor_seed_byte) }; f.fresh(); f } }
#[test]
fn floor_seed_wraps_the_addition_as_well_as_the_product() {
    assert_eq!(floor_seed_byte(u32::MAX, 255), 224);
    assert_eq!(floor_seed_byte(7, b'A'), 282);
}
impl Floor {
    fn fresh(&mut self) { self.seed = self.seed.wrapping_add(0x9e37_79b9); self.first = p::make(self.shift, p::stream(self.seed)); self.fewest = p::solve(self.first).map_or(0, |w| w.len()); self.again(); }
    fn again(&mut self) { self.board = self.first; self.moves = 0; }
    fn done(&self) -> Option<String> { (self.board == 0).then(|| format!("Every window is dark. Shift over in {} {}{}.", self.moves, if self.moves == 1 { "move" } else { "moves" }, if self.moves == self.fewest { ", the fewest there is" } else { "" })) }
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx) {
        ui.label("A window switches itself and its neighbours. Put every light out.");
        ui.horizontal(|ui| for (i, (_, name, ..)) in p::SHIFTS.iter().enumerate() { if ui.selectable_label(self.shift == i, *name).clicked() { self.shift = i; self.fresh(); } });
        ui.label(RichText::new(format!("Moves: {}  ·  Can be done in {}", self.moves, self.fewest)).color(c.accent));
        let side = ((ui.available_height() - 64.0).min(ui.available_width()) / 5.0 - 6.0).clamp(28.0, 72.0);
        let mut hit = None;
        egui::Grid::new("office").spacing(vec2(6.0, 6.0)).show(ui, |ui| for i in 0..25 {
            let lit = self.board >> i & 1 == 1;
            let r = ui.add(egui::Button::new("").fill(ink(if lit { 0xf2c14e } else { 0x17132c })).stroke(egui::Stroke::new(1.0, ink(0x565064))).min_size(vec2(side, side)));
            r.widget_info(|| WidgetInfo::labeled(Role::Button, true, format!("Window row {}, column {}, {}", i / 5 + 1, i % 5 + 1, if lit { "lit" } else { "dark" })));
            if r.has_focus() { ui.painter().rect_stroke(r.rect, 2.0, egui::Stroke::new(2.0, c.accent), egui::StrokeKind::Outside); }
            if r.clicked() { hit = Some(i); }
            if i % 5 == 4 { ui.end_row(); }
        });
        if let Some(i) = hit.filter(|_| self.board != 0) { self.board = p::press(self.board, i); self.moves += 1; if let Some(words) = self.done() { c.say(words); } }
        if let Some(words) = self.done() { ui.label(RichText::new(words).color(ink(0xbaf4d1))); }
        ui.horizontal(|ui| { if ui.button("New floor").clicked() { self.fresh(); c.say(""); } if ui.button("Start this floor again").clicked() { self.again(); c.say(""); } });
    }
}

// ---- Pixel Pad: a picture drawn here is what hangs on the wall
const TOOLS: [(Tool, &str, &str); 7] = [(Tool::Pen, "Pen", "Pen"), (Tool::Line, "Line", "Line"), (Tool::Box, "Box", "Box"), (Tool::Solid, "Full box", "Full box"), (Tool::Fill, "Fill", "Fill"), (Tool::Eraser, "Eraser", "Eraser"), (Tool::Pick, "Pick", "Pick a colour")];
/// One drawing: which saved picture it is, its name, its dots, and what was saved of it.
#[derive(Clone, Debug)]
pub struct Sheet { id: Option<String>, pub name: String, side: usize, dots: String, saved: Option<(usize, String, String)> }
impl Default for Sheet { fn default() -> Self { Self { id: None, name: String::new(), side: 16, dots: p::blank(16), saved: None } } }
impl Sheet {
    fn of(a: &Album) -> Self { Self { id: Some(a.id.clone()), name: a.name.clone(), side: a.side, dots: a.dots.clone(), saved: Some((a.side, a.dots.clone(), a.name.clone())) } }
    fn titled(&self) -> String { let t = self.name.split_whitespace().collect::<Vec<_>>().join(" "); if t.is_empty() { "My picture".into() } else { t } }
    fn unsaved(&self) -> bool { match &self.saved { Some((s, d, n)) => *s != self.side || *d != self.dots || *n != self.titled(), None => self.dots != p::blank(self.side) } }
}
pub struct Pad { pub steps: Steps<Sheet>, tool: Tool, before: Tool, ink: char, mirror: bool, grid: bool, cursor: Option<p::Dot>, pub anchor: Option<p::Dot>, stroke: Option<(p::Dot, p::Dot, String)>, armed: bool, pub want: Option<String> }
impl Default for Pad { fn default() -> Self { Self { steps: Steps::new(Sheet::default()), tool: Tool::Pen, before: Tool::Pen, ink: '5', mirror: false, grid: true, cursor: None, anchor: None, stroke: None, armed: false, want: None } } }
impl Pad {
    fn commit(&mut self, dots: String, side: usize) { self.anchor = None; let s = &self.steps.now; if s.dots != dots || s.side != side { let next = Sheet { dots, side, ..s.clone() }; self.steps.push(next); } }
    /// Opening another drawing is a step like any other, so Undo brings this one back.
    fn load(&mut self, next: Sheet, c: &mut Ctx) { let lost = self.steps.now.unsaved(); self.anchor = None; self.cursor = None; self.armed = false; self.steps.push(next); if lost { c.say("Undo brings your last drawing back."); } }
    fn paint(&self, from: p::Dot, to: p::Dot, on: &str) -> String { p::paint(on, self.steps.now.side, self.tool, from, to, self.ink, self.mirror) }
    fn finish(&mut self, from: p::Dot, to: p::Dot) {
        let s = &self.steps.now;
        if self.tool == Tool::Pick { self.ink = char::from(s.dots.as_bytes()[to.1 as usize * s.side + to.0 as usize]); self.tool = self.before; return; }
        let (dots, side) = (self.paint(from, to, &s.dots), s.side);
        self.commit(dots, side);
    }
    /// Saves the drawing and answers the picture's id. What was saved is written down in every step of the same sheet that is shown now.
    fn save(&mut self, c: &mut Ctx, copy: bool) -> Option<String> {
        let s = self.steps.now.clone();
        let title = if copy { format!("{} copy", s.titled().chars().take(35).collect::<String>()) } else { s.titled() };
        let mut pic = json!({ "name": title, "side": s.side, "dots": s.dots });
        if let Some(id) = s.id.filter(|_| !copy) { pic["id"] = id.into(); }
        match c.h.keep(c.d, |h| h.save_picture(&pic)) {
            Ok(v) => { let now = &mut self.steps.now; now.id = v["id"].as_str().map(str::to_owned); now.name = title.clone(); now.saved = Some((now.side, now.dots.clone(), title)); c.say(if copy { "Saved as a copy." } else { "Saved." }); now.id.clone() }
            Err(e) => { c.refuse(e.0); None }
        }
    }
    fn ensure(&mut self, c: &mut Ctx) -> Option<String> { if self.steps.now.unsaved() || self.steps.now.id.is_none() { self.save(c, false) } else { self.steps.now.id.clone() } }
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx) {
        if let Some(id) = self.want.take().filter(|w| self.steps.now.id.as_ref() != Some(w)) { match c.h.album.iter().find(|a| a.id == id).map(Sheet::of) { Some(s) => self.load(s, c), None => c.refuse("That picture is not here any more.") } }
        if self.steps.now.id.as_ref().is_some_and(|id| !c.h.album.iter().any(|a| a.id == *id)) { self.steps.now.id = None; self.steps.now.saved = None; }
        ui.horizontal_wrapped(|ui| {
            for (tool, name, heard) in TOOLS { let on = self.tool == tool; let r = ui.selectable_label(on, name); r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, heard)); if r.clicked() { if tool == Tool::Pick && !on { self.before = self.tool; } self.tool = tool; self.anchor = None; } }
            ui.separator();
            ui.toggle_value(&mut self.mirror, "Mirror"); ui.toggle_value(&mut self.grid, "Grid");
            if ui.add_enabled(self.steps.can_undo(), egui::Button::new("Undo")).clicked() { self.steps.undo(); self.anchor = None; }
            if ui.add_enabled(self.steps.can_redo(), egui::Button::new("Redo")).clicked() { self.steps.redo(); self.anchor = None; }
            if ui.button("Clear").clicked() { let side = self.steps.now.side; self.commit(p::blank(side), side); }
        });
        egui::Panel::left("inks").exact_size(86.0).resizable(false).frame(egui::Frame::NONE.inner_margin(2.0)).show(ui, |ui| egui::Grid::new("inks").min_col_width(24.0).spacing(vec2(3.0, 3.0)).show(ui, |ui| for n in 0..33usize {
            let (mark, color) = if n == 32 { ('.', None) } else { (char::from(b"0123456789abcdefghijklmnopqrstuv"[n]), Some(INKS[n])) };
            let on = self.ink == mark;
            let r = ui.add(egui::Button::new(if color.is_none() { "×" } else { "" }).fill(color.map_or(Color32::TRANSPARENT, ink)).stroke(egui::Stroke::new(if on { 3.0 } else { 1.0 }, if on { ink(PAPER) } else { ink(0x3a3448) })).min_size(vec2(24.0, 20.0)));
            r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, if n == 32 { "No colour".to_owned() } else { format!("Colour {}", n + 1) }));
            if r.clicked() { self.ink = mark; if matches!(self.tool, Tool::Pick | Tool::Eraser) { self.tool = Tool::Pen; } }
            if n % 3 == 2 { ui.end_row(); }
        }));
        egui::Panel::right("pad side").resizable(false).default_size(196.0).frame(egui::Frame::NONE.inner_margin(4.0)).show(ui, |ui| egui::ScrollArea::vertical().auto_shrink(false).show(ui, |ui| self.side(ui, c)));
        egui::CentralPanel::default().frame(egui::Frame::NONE.inner_margin(4.0)).show(ui, |ui| self.canvas(ui, c));
    }
    fn side(&mut self, ui: &mut Ui, c: &mut Ctx) {
        let can = c.can();
        let r = ui.add(egui::TextEdit::singleline(&mut self.steps.now.name).hint_text("My picture").char_limit(40).desired_width(f32::INFINITY));
        r.widget_info(|| WidgetInfo::labeled(Role::TextInput, true, "Picture name"));
        ui.horizontal(|ui| for n in [16usize, 24, 32] { let on = self.steps.now.side == n; let r = ui.selectable_label(on, n.to_string()); r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, format!("{n} dots"))); if r.clicked() && !on { let s = &self.steps.now; let dots = p::resize(&s.dots, s.side, n); self.cursor = None; self.commit(dots, n); } });
        let s = &self.steps.now;
        quiet(ui, if s.unsaved() { "Not saved yet" } else if s.id.is_some() { "Saved" } else { "Draw something." });
        ui.horizontal_wrapped(|ui| {
            if ui.add_enabled(can, egui::Button::new(RichText::new("Save").strong())).clicked() { self.save(c, false); }
            if ui.add_enabled(can, egui::Button::new("Save a copy")).clicked() { self.save(c, true); }
        });
        if ui.add_enabled(can, egui::Button::new("Hang it in my room")).clicked() { if let Some(id) = self.ensure(c) { c.asks.push(Ask::Hang(id)); } }
        if ui.add_enabled(can, egui::Button::new("Use as wallpaper")).clicked() { if let Some(id) = self.ensure(c) { match c.h.set_desk(c.d, json!({ "picture": id })) { Ok(()) => c.say("Your picture is the wallpaper now."), Err(e) => c.refuse(e.0) } } }
        if remove(ui, can && self.steps.now.id.is_some(), self.armed, "picture") {
            if !self.armed { self.armed = true; } else if let Some(id) = self.steps.now.id.clone() {
                self.armed = false;
                match c.h.keep(c.d, |s| s.remove_picture(&id.into())) { Ok(_) => { self.steps.now.id = None; self.steps.now.saved = None; c.say("Removed from your album. It is still on the pad."); } Err(e) => c.refuse(e.0) }
            }
        }
        super::tools::heading(ui, "Start from");
        let mut load = None;
        ui.horizontal_wrapped(|ui| for (name, art) in STARTERS { let t = dots(c.h, ui.ctx(), 16, art); if thumb(ui, &t, &format!("Start from {name}")) { load = Some(Sheet { name: (*name).into(), dots: (*art).into(), ..Sheet::default() }); } });
        super::tools::heading(ui, "Your pictures");
        let album = c.h.album.clone();
        ui.horizontal_wrapped(|ui| for a in &album { let t = dots(c.h, ui.ctx(), a.side, &a.dots); let twice = album.iter().filter(|b| b.name == a.name).count() > 1; if thumb(ui, &t, &if twice { format!("Open {} ({})", a.name, a.id) } else { format!("Open {}", a.name) }) && self.steps.now.id.as_ref() != Some(&a.id) { load = Some(Sheet::of(a)); } });
        if album.is_empty() { quiet(ui, "Nothing saved yet."); }
        if let Some(s) = load { self.load(s, c); }
    }
    fn canvas(&mut self, ui: &mut Ui, c: &mut Ctx) {
        let side = self.steps.now.side;
        let n = side as f32;
        let k = (ui.available_width().min(ui.available_height()) / n).floor().max(4.0);
        let (rect, r) = ui.allocate_exact_size(vec2(k * n, k * n), Sense::click_and_drag());
        r.widget_info(|| WidgetInfo::labeled(Role::Canvas, true, format!("Drawing, {side} by {side} dots. Arrow keys move, Space or Enter draws.")));
        let dot = |at: egui::Pos2| { let g = |v: f32| ((v / k).floor() as i32).clamp(0, side as i32 - 1); (g(at.x - rect.left()), g(at.y - rect.top())) };
        // A whole stroke is one step to undo, from the press to the letting go.
        let (pressed, down, at) = ui.input(|i| (i.pointer.primary_pressed(), i.pointer.primary_down(), i.pointer.latest_pos()));
        let free = matches!(self.tool, Tool::Pen | Tool::Eraser);
        if let Some(at) = at {
            if pressed && r.contains_pointer() { r.request_focus(); self.cursor = None; self.anchor = None; let d = dot(at); let dots = if self.tool == Tool::Pick || self.tool == Tool::Fill { self.steps.now.dots.clone() } else { self.paint(d, d, &self.steps.now.dots) }; self.stroke = Some((d, d, dots)); }
            else if let (true, Some((from, last, dots))) = (down, self.stroke.clone()) { let d = dot(at); if d != last { let dots = if free { self.paint(last, d, &dots) } else if self.tool.shaped() { self.paint(from, d, &self.steps.now.dots) } else { dots }; self.stroke = Some((from, d, dots)); } }
        }
        if !down { if let Some((from, last, dots)) = self.stroke.take() { if free { self.commit(dots, side); } else { self.finish(from, last); } } }
        if r.has_focus() {
            ui.memory_mut(|m| m.set_focus_lock_filter(r.id, egui::EventFilter { tab: false, horizontal_arrows: true, vertical_arrows: true, escape: true }));
            let hit = |k: Key| ui.input(|i| i.key_pressed(k));
            let mid = side as i32 / 2;
            for (key, x, y) in [(Key::ArrowLeft, -1, 0), (Key::ArrowRight, 1, 0), (Key::ArrowUp, 0, -1), (Key::ArrowDown, 0, 1)] { if hit(key) { let (a, b) = self.cursor.unwrap_or((mid, mid)); self.cursor = Some(((a + x).clamp(0, side as i32 - 1), (b + y).clamp(0, side as i32 - 1))); } }
            if hit(Key::Space) || hit(Key::Enter) {
                let at = *self.cursor.get_or_insert((mid, mid));
                // A line or a box takes two presses: one for each end.
                match self.anchor.take() { Some(from) => self.finish(from, at), None if self.tool.shaped() => { self.anchor = Some(at); c.say("Move to the other end and press again."); } None => self.finish(at, at) }
            }
            if ui.input(|i| i.modifiers.command && i.key_pressed(Key::Z)) { if ui.input(|i| i.modifiers.shift) { self.steps.redo(); } else { self.steps.undo(); } }
            if ui.input(|i| i.modifiers.command && i.key_pressed(Key::Y)) { self.steps.redo(); }
        }
        let shown = match (&self.stroke, self.anchor, self.cursor) { (Some(s), ..) => s.2.clone(), (_, Some(a), Some(b)) => self.paint(a, b, &self.steps.now.dots), _ => self.steps.now.dots.clone() };
        let mut mesh = egui::Mesh::default();
        let cell = |x: usize, y: usize| Rect::from_min_size(rect.min + vec2(x as f32 * k, y as f32 * k), vec2(k, k));
        for (i, d) in shown.bytes().enumerate() { let (x, y) = (i % side, i / side); mesh.add_colored_rect(cell(x, y), ink(dot_ink(d).unwrap_or(if (x + y) % 2 == 1 { 0x1a1724 } else { 0x221e2e }))); }
        let paint = ui.painter().with_clip_rect(rect);
        if self.grid { let line = Color32::from_rgba_unmultiplied(243, 234, 214, 41); for i in 1..side { let v = i as f32 * k; mesh.add_colored_rect(Rect::from_min_size(rect.min + vec2(v, 0.0), vec2(1.0, rect.height())), line); mesh.add_colored_rect(Rect::from_min_size(rect.min + vec2(0.0, v), vec2(rect.width(), 1.0)), line); } }
        if self.mirror { mesh.add_colored_rect(Rect::from_min_size(rect.min + vec2(rect.width() / 2.0 - 1.0, 0.0), vec2(2.0, rect.height())), ink(0xe08ae6)); }
        paint.add(mesh);
        if let (true, Some((x, y))) = (r.has_focus(), self.cursor) { let q = cell(x as usize, y as usize); paint.rect_stroke(q, 0.0, egui::Stroke::new(4.0, Color32::BLACK), egui::StrokeKind::Inside); paint.rect_stroke(q, 0.0, egui::Stroke::new(2.0, Color32::WHITE), egui::StrokeKind::Inside); }
        if r.has_focus() { ui.painter().rect_stroke(rect.expand(2.0), 0.0, egui::Stroke::new(1.0, c.accent), egui::StrokeKind::Outside); }
    }
}
fn thumb(ui: &mut Ui, t: &TextureHandle, heard: &str) -> bool { let r = ui.add(egui::Button::image(egui::Image::new((t.id(), vec2(32.0, 32.0))))); r.widget_info(|| WidgetInfo::labeled(Role::Button, true, heard)); r.on_hover_text(heard).clicked() }

// ---- Hypernet: a browser that only knows pages made on this computer. Notes are never read here.
pub struct Web { past: Vec<String>, ahead: Vec<String>, here: String, field: String, pub title: String }
impl Default for Web { fn default() -> Self { Self { past: vec![], ahead: vec![], here: "hyper://home".into(), field: "hyper://home".into(), title: "Home".into() } } }
impl Web {
    pub fn go(&mut self, to: &str) { if to != self.here { self.past.push(std::mem::replace(&mut self.here, to.into())); self.ahead.clear(); } self.field = self.here.clone(); }
    fn step(&mut self, back: bool) { let (from, into) = if back { (&mut self.past, &mut self.ahead) } else { (&mut self.ahead, &mut self.past) }; if let Some(to) = from.pop() { into.push(std::mem::replace(&mut self.here, to)); self.field = self.here.clone(); } }
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx) {
        ui.horizontal(|ui| {
            if ui.add_enabled(!self.past.is_empty(), egui::Button::new("Back")).clicked() { self.step(true); }
            if ui.add_enabled(!self.ahead.is_empty(), egui::Button::new("Forward")).clicked() { self.step(false); }
            if ui.button("Home").clicked() { self.go("hyper://home"); }
            let r = ui.add(egui::TextEdit::singleline(&mut self.field).desired_width(ui.available_width() - 48.0));
            r.widget_info(|| WidgetInfo::labeled(Role::TextInput, true, "Address"));
            if ui.button("Go").clicked() || (r.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter))) { let to = p::address(&self.field); self.go(&to); }
        });
        quiet(ui, "No network: these pages are made on this computer");
        let mut to = None;
        egui::ScrollArea::vertical().auto_shrink(false).id_salt(&self.here).show(ui, |ui| self.title = page(ui, c, &self.here, &mut to));
        if let Some(to) = to { self.go(&to); }
    }
}
struct Person { label: String, role: String, status: String, agent: bool, id: String }
fn people(r: Option<&Reading>) -> Vec<Person> {
    let Some(r) = r else { return vec![] };
    let word = |s: &str, or: &str| if s.is_empty() { or.to_owned() } else { s.to_owned() };
    r.staff.iter().map(|m| Person { label: text(m, "label").into(), role: text(m, "role").into(), status: word(text(m, "status"), "idle"), agent: false, id: text(m, "id").into() })
        .chain(r.agents.iter().map(|a| Person { label: text(a, "name").into(), role: text(a, "profession").into(), status: crate::profile::status_of(text(a, "state")).into(), agent: true, id: format!("h:{}", text(a, "id")) })).collect()
}
/// Draws the page of an address and answers its title. A link that is pressed is put in `to`.
fn page(ui: &mut Ui, c: &mut Ctx, here: &str, to: &mut Option<String>) -> String {
    let path = here.trim_start_matches("hyper://");
    let crew = people(c.reading);
    let slugs = p::slugs(crew.iter().map(|m| m.label.as_str()));
    let who = path.strip_prefix("crew/").and_then(|s| slugs.iter().position(|x| x == s)).map(|i| &crew[i]);
    let [ground, words, link, extra] = p::scheme(who.map_or("station", |w| &w.id));
    let mut title = String::new();
    egui::Frame::NONE.fill(ink(ground)).inner_margin(14.0).show(ui, |ui| {
        ui.set_width(ui.available_width()); ui.visuals_mut().override_text_color = Some(ink(words));
        let h1 = |ui: &mut Ui, t: &str| { ui.label(RichText::new(t).size(24.0).strong()); };
        let mut go = |ui: &mut Ui, t: &str, at: &str| if ui.link(RichText::new(t).color(ink(link)).underline()).clicked() { *to = Some(at.into()); };
        let fact = |ui: &mut Ui, k: &str, v: &str| { ui.horizontal(|ui| { ui.label(RichText::new(k).color(ink(extra))); ui.label(v); }); };
        if let Some(w) = who {
            title = w.label.clone();
            let (strip, _) = ui.allocate_exact_size(vec2(24.0 * 12.0, 36.0), Sense::hover());
            for (i, v) in p::banner(&w.id).into_iter().enumerate() { if let Some(n) = v { ui.painter().rect_filled(Rect::from_min_size(strip.min + vec2((i % 24) as f32 * 12.0, (i / 24) as f32 * 12.0), vec2(12.0, 12.0)), 0.0, ink([ground, words, link, extra][n])); } }
            h1(ui, &w.label);
            ui.label(if w.agent { "The homepage of an agent" } else { "The homepage of a crew member" });
            ui.separator();
            fact(ui, "Role", &w.role); fact(ui, "Status", &w.status);
            if !w.agent { ui.label(RichText::new("Mood, energy and faction are simulation, and are shown in Living Colony.").size(12.0)); }
            ui.separator();
            ui.horizontal(|ui| { go(ui, "All the crew", "hyper://crew"); go(ui, "Home", "hyper://home"); });
            return;
        }
        match path {
            "home" => {
                title = "Home".into();
                h1(ui, "Welcome to your station"); ui.label("This is the start page of your own little web.");
                ui.horizontal(|ui| { go(ui, "The crew", "hyper://crew"); go(ui, "My page", "hyper://my-page"); go(ui, "Help", "hyper://help"); });
                ui.separator(); ui.label(RichText::new("Station numbers").size(17.0).strong());
                let n = c.reading.map_or([0; 3], |r| [r.projects.len(), r.receipts.len(), r.jobs.len()]);
                for (k, v) in [("Crew", crew.len()), ("Projects", n[0]), ("Receipts", n[1]), ("Jobs", n[2])] { fact(ui, k, &v.to_string()); }
                ui.label(RichText::new("Under construction").color(ink(extra)));
            }
            "crew" => {
                title = "Crew".into();
                h1(ui, "Everyone here");
                if crew.is_empty() { ui.label("Nobody is on the list yet."); }
                for (w, slug) in crew.iter().zip(&slugs) { ui.horizontal(|ui| { go(ui, &w.label, &format!("hyper://crew/{slug}")); ui.label(&w.role); }); }
            }
            "my-page" => {
                title = "My page".into();
                let (name, things) = c.h.room.as_ref().map_or(("My room".into(), 0), |r| (r.name.clone(), r.things.len()));
                h1(ui, &name); ui.label(format!("{things} {} in this room.", if things == 1 { "thing stands" } else { "things stand" }));
                ui.separator(); ui.label(RichText::new("My pictures").size(17.0).strong());
                let album = c.h.album.clone();
                ui.horizontal_wrapped(|ui| for a in &album { ui.vertical(|ui| { let t = dots(c.h, ui.ctx(), a.side, &a.dots); ui.image((t.id(), vec2(96.0, 96.0))); ui.label(&a.name); }); });
                if album.is_empty() { ui.label("No pictures yet. Pixel Pad makes them."); }
                ui.separator(); ui.label(RichText::new("Notes are private and are not shown here.").size(12.0));
            }
            "help" => {
                title = "Help".into();
                h1(ui, "Help"); ui.label(RichText::new("Keys of the PC and the room").size(17.0).strong());
                for (k, v) in [("Escape", "steps back"), ("Enter", "sends what you typed, or goes to an address"), ("W A S D (WASD)", "walks about the room")] { fact(ui, k, v); }
                ui.separator(); go(ui, "Home", "hyper://home");
            }
            _ => { title = "Not found".into(); h1(ui, "Lost in the wires"); ui.label("There is no page at that address. The pages here are all made on this computer."); ui.horizontal(|ui| { go(ui, "Take me home", "hyper://home"); go(ui, "Help", "hyper://help"); }); }
        }
    });
    title
}
