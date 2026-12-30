//! The desk beside your room: what stands in it, and while decorating the catalogue, the walls, the
//! light, your own look and the furnished rooms (the tools and the card of src/ui/home/view.mjs).
use super::{names, num, what, Home};
use crate::app::{App, QUIET};
use crate::theme::shade as ink;
use crate::session::{Desk, LOOK_ONLY};
use eframe::egui::{self, vec2, RichText, Role, Ui, WidgetInfo};
use liminal_base::{json, Value};
use liminal_core::home::{catalog, catalog::Sits, ideas::IDEAS};
use liminal_home::pieces::{FLOOR_NAMES, GROUPS, MOODS, PIECES, VIEW_NAMES, WALL_NAMES};
use liminal_home::plan::draw_piece;
use liminal_home::room::Face;

const TABS: [&str; 5] = ["Things", "Walls and floor", "Room and light", "You", "Ideas"];
const HEIGHTS: [f64; 4] = [2.6, 3.0, 3.6, 4.4];

/// A button that is heard with more than it shows.
pub fn button(ui: &mut Ui, can: bool, shown: &str, heard: &str) -> bool { let r = ui.add_enabled(can, egui::Button::new(shown)); r.widget_info(|| WidgetInfo::labeled(Role::Button, can, heard)); r.on_hover_text(heard).clicked() }
pub fn heading(ui: &mut Ui, t: &str) { ui.add_space(8.0); ui.label(RichText::new(t).strong().color(ink(0xffc999))); }
pub fn quiet(ui: &mut Ui, t: impl Into<String>) { ui.label(RichText::new(t).size(12.0).color(ink(QUIET))); }
fn hash(c: u32) -> String { format!("#{c:06x}") }
/// A choice from a list. Answers the new one.
pub fn pick(ui: &mut Ui, can: bool, label: &str, list: &[(String, String)], now: &str) -> Option<String> {
    let mut out = None;
    ui.horizontal(|ui| {
        ui.label(label);
        let shown = list.iter().find(|o| o.0 == now).map_or("Choose", |o| o.1.as_str());
        let r = ui.add_enabled_ui(can, |ui| egui::ComboBox::from_id_salt(label).selected_text(shown).show_ui(ui, |ui| for (id, name) in list { if ui.selectable_label(id == now, name).clicked() && id != now { out = Some(id.clone()); } })).inner;
        r.response.widget_info(|| { let mut i = WidgetInfo::labeled(Role::ComboBox, can, format!("{label}: {shown}")); i.current_text_value = Some(shown.into()); i });
    });
    out
}
/// A choice with two colours beside its name.
fn swatch(ui: &mut Ui, can: bool, on: bool, name: &str, heard: &str, colors: Option<(u32, u32)>) -> bool {
    let r = ui.add_enabled(can, egui::Button::selectable(on, if colors.is_some() { format!("      {name}") } else { name.to_owned() }));
    if let Some((a, b)) = colors { let at = r.rect.left_center() + vec2(5.0, -6.0); for (i, c) in [a, b].into_iter().enumerate() { ui.painter().rect_filled(egui::Rect::from_min_size(at + vec2(i as f32 * 7.0, 0.0), vec2(7.0, 12.0)), 0.0, ink(c)); } }
    r.widget_info(|| WidgetInfo::selected(Role::Button, can, on, heard));
    r.clicked()
}
/// What was picked for a colour or typed in a field and is not saved yet.
pub trait Pending { fn typed(&mut self) -> &mut Vec<(String, String)>; }
impl Pending for Home { fn typed(&mut self) -> &mut Vec<(String, String)> { &mut self.typed } }
/// A colour. It is saved once the hand lets go, so a way through ten shades is one change and one step to undo.
fn colour(h: &mut Home, ui: &mut Ui, can: bool, label: &str, heard: &str, now: u32) -> Option<String> {
    let kept = h.typed.iter().position(|t| t.0 == heard);
    let shown = kept.map_or(now, |i| liminal_home::room::hex(&h.typed[i].1));
    let [_, r, g, b] = shown.to_be_bytes();
    let mut c = [r, g, b];
    let changed = ui.horizontal(|ui| { let r = ui.add_enabled_ui(can, |ui| ui.color_edit_button_srgb(&mut c)).inner; r.widget_info(|| { let mut i = WidgetInfo::labeled(Role::Button, can, format!("{heard}: {}", hash(shown))); i.current_text_value = Some(hash(shown)); i }); ui.label(label); r.changed() }).inner;
    if changed { let to = hash(u32::from_be_bytes([0, c[0], c[1], c[2]])); match kept { Some(i) => h.typed[i].1 = to, None => h.typed.push((heard.into(), to)) } return None; }
    let i = kept.filter(|_| !ui.input(|i| i.pointer.any_down()))?;
    Some(h.typed.remove(i).1).filter(|c| *c != hash(now))
}
/// One line of text, saved when it is left. Answers what it says then.
pub fn line(h: &mut impl Pending, ui: &mut Ui, can: bool, label: &str, now: &str, max: usize) -> Option<String> {
    let kept = h.typed().iter().position(|t| t.0 == label);
    let mut text = kept.map_or(now.to_owned(), |i| h.typed()[i].1.clone());
    let r = ui.horizontal(|ui| { let name = ui.label(label); ui.add_enabled(can, egui::TextEdit::singleline(&mut text).char_limit(max).desired_width(ui.available_width() - 8.0)).labelled_by(name.id) }).inner;
    if r.changed() { match kept { Some(i) => h.typed()[i].1 = text.clone(), None => h.typed().push((label.into(), text.clone())) } }
    if !r.lost_focus() { return None; }
    h.typed().retain(|t| t.0 != label);
    Some(text).filter(|t| t != now)
}

impl App {
    pub(crate) fn room_desk(&mut self, ui: &mut Ui) {
        let mut h = self.room_view.take().unwrap_or_default();
        if let Some(d) = self.desk.as_mut() { h.read(d); if h.damaged.is_none() && h.pc.is_none() { h.side(ui, d); } else if h.pc.is_some() { quiet(ui, "You are at the PC in your room. It is a simulated desktop: no shell, no file of this computer and no network."); if button(ui, true, "Stand up", "Stand up from the PC") { h.leave_pc(d); } } }
        if let Some(words) = h.say.take() { self.say = words; }
        self.room_view = Some(h);
    }
}
impl Home {
    fn side(&mut self, ui: &mut Ui, d: &mut Desk) {
        let Some(room) = self.room.clone() else { return };
        ui.add_space(6.0);
        ui.label(RichText::new(&room.name).strong().size(17.0).color(ink(0xffc999)));
        quiet(ui, format!("{} by {} m, {} thing{}. A private place: nothing in it starts work by itself.", room.size.w, room.size.d, room.things.len(), if room.things.len() == 1 { "" } else { "s" }));
        if d.look { ui.colored_label(ink(0xffd69f), LOOK_ONLY); }
        if !self.decorating {
            heading(ui, "In your room");
            let names = names(&room);
            for (t, name) in room.things.iter().zip(&names) {
                match what(t) { Some(does) => ui.horizontal(|ui| { if button(ui, true, does, &format!("{does}: {name}")) { let id = t.id.clone(); self.use_thing(d, &id); } ui.label(name); }).inner, None => { ui.label(if t.text.is_empty() { name.clone() } else { format!("{name}: “{}”", t.text) }); } };
            }
            if room.things.is_empty() { quiet(ui, "Nothing yet. Press Decorate to furnish it."); }
            return;
        }
        if self.hand.is_none() { if let Some(id) = self.chosen.clone() { self.card(ui, d, &id); } }
        if let Some(h) = &self.hand { ui.colored_label(ink(0xffe7a8), format!("In your hand: {}. Arrow keys move it, Enter puts it down.", super::part_of(h.part).name)); if ui.button("Put it back").clicked() { self.hand = None; self.touch(); } }
        ui.separator();
        ui.horizontal_wrapped(|ui| for (i, name) in TABS.into_iter().enumerate() { let r = ui.selectable_label(self.tab == i, name); r.widget_info(|| WidgetInfo::selected(Role::Tab, true, self.tab == i, name)); if r.clicked() { self.tab = i; self.typed.clear(); } });
        match self.tab { 0 => self.things(ui, &room), 1 => self.walls(ui, d, &room), 2 => self.light(ui, d, &room), 3 => self.you(ui, d, &room), _ => self.ideas(ui, d) }
    }
    fn thumb(&mut self, ui: &Ui, id: &'static str) -> egui::TextureHandle {
        if let Some(t) = self.thumbs.iter().find(|t| t.0 == id) { return t.1.clone(); }
        let (w, h, rgba) = draw_piece(id, &[], 0, 56, 44.0).unwrap_or((1, 1, vec![0; 4]));
        let t = ui.ctx().load_texture(id, egui::ColorImage::from_rgba_unmultiplied([w, h], &rgba), egui::TextureOptions::NEAREST);
        self.thumbs.push((id.into(), t.clone()));
        t
    }
    fn things(&mut self, ui: &mut Ui, room: &liminal_home::room::Room) {
        let r = ui.add(egui::TextEdit::singleline(&mut self.search).hint_text("Find a thing").desired_width(f32::INFINITY));
        r.widget_info(|| WidgetInfo::labeled(Role::TextInput, true, "Find a thing"));
        let words: Vec<String> = self.search.to_lowercase().split_whitespace().map(str::to_owned).collect();
        ui.horizontal_wrapped(|ui| for (i, (_, name)) in GROUPS.iter().enumerate() { if ui.selectable_label(words.is_empty() && self.group == i, *name).clicked() { self.group = i; self.search.clear(); } });
        let list: Vec<&'static str> = PIECES.iter().zip(catalog::CATALOG).filter(|(p, c)| if words.is_empty() { p.group == GROUPS[self.group].0 } else { let all = format!("{} {} {}", c.name, p.find, GROUPS.iter().find(|g| g.0 == p.group).map_or("", |g| g.1)).to_lowercase(); words.iter().all(|w| all.contains(w)) }).map(|(p, _)| p.id).collect();
        if list.is_empty() { quiet(ui, "Nothing by that name. Try another word."); }
        let across = ((ui.available_width() / 92.0) as usize).max(2);
        egui::Grid::new("catalogue").num_columns(across).spacing(vec2(4.0, 4.0)).show(ui, |ui| for (n, id) in list.iter().enumerate() {
            let (picture, name, held) = (self.thumb(ui, id), super::part_of(id).name, self.hand.as_ref().is_some_and(|h| h.part == *id));
            ui.vertical(|ui| {
                ui.set_width(84.0);
                let r = ui.add(egui::Button::image(egui::Image::new((picture.id(), vec2(56.0, 56.0)))).selected(held).min_size(vec2(84.0, 62.0)));
                r.widget_info(|| WidgetInfo::selected(Role::Button, true, held, name));
                if r.clicked() { self.hold(id, None); }
                ui.label(RichText::new(name).size(11.0));
            });
            if n % across == across - 1 { ui.end_row(); }
        });
        heading(ui, "In your room");
        for (t, name) in room.things.iter().zip(names(room)) { let on = self.chosen.as_ref() == Some(&t.id); let r = ui.selectable_label(on, &name); r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, format!("Choose {name}"))); if r.clicked() { self.choose(Some(t.id.clone())); } }
        if room.things.is_empty() { quiet(ui, "Nothing yet."); }
    }
    fn walls(&mut self, ui: &mut Ui, d: &mut Desk, room: &liminal_home::room::Room) {
        for (title, which, list, names, now) in [("Walls", "wall", catalog::WALLS, WALL_NAMES, &room.wall), ("Floor", "floor", catalog::FLOORS, FLOOR_NAMES, &room.floor)] {
            heading(ui, title);
            let mut to = None;
            ui.horizontal_wrapped(|ui| for ((id, a, b), name) in list.iter().zip(names) { if swatch(ui, true, now.id == *id, name, &format!("{title}: {name}"), Some((liminal_home::room::hex(a), liminal_home::room::hex(b)))) { to = Some(json!({ "id": id, "a": a, "b": b })); } });
            let face = |f: &Face, a: String, b: String| json!({ "id": f.id, "a": a, "b": b });
            if let Some(a) = colour(self, ui, true, "First colour", &format!("{title}, first colour"), now.a) { to = Some(face(now, a, hash(now.b))); }
            if let Some(b) = colour(self, ui, true, "Second colour", &format!("{title}, second colour"), now.b) { to = Some(face(now, hash(now.a), b)); }
            if let Some(to) = to { let mut op = json!({ "do": "finish" }); op[which] = to; self.ask(d, op, ""); }
        }
        heading(ui, "Edges");
        if let Some(c) = colour(self, ui, true, "Skirting", "Skirting colour", room.trim) { self.ask(d, json!({ "do": "finish", "trim": c }), ""); }
        if let Some(c) = colour(self, ui, true, "Ceiling", "Ceiling colour", room.ceiling) { self.ask(d, json!({ "do": "finish", "ceiling": c }), ""); }
    }
    fn light(&mut self, ui: &mut Ui, d: &mut Desk, room: &liminal_home::room::Room) {
        ui.add_space(6.0);
        if let Some(name) = line(self, ui, true, "Name", &room.name, 40) { self.ask(d, json!({ "do": "setting", "name": name }), ""); }
        heading(ui, "Size");
        let halves = |a: u32, b: u32| (a * 2..=b * 2).map(|i| f64::from(i) / 2.0).map(|v| (v.to_string(), format!("{v} m"))).collect::<Vec<_>>();
        for (label, key, list, now) in [("Wide", "w", halves(4, 14), room.size.w), ("Deep", "d", halves(4, 12), room.size.d), ("High", "h", HEIGHTS.map(|v| (v.to_string(), format!("{v} m"))).to_vec(), room.size.h)] {
            if let Some(v) = pick(ui, true, label, &list, &now.to_string()).and_then(|v| v.parse::<f64>().ok()) { let mut size = json!({}); size[key] = num(v); self.ask(d, json!({ "do": "setting", "size": size }), ""); }
        }
        quiet(ui, "A smaller room moves things in from the walls. Undo brings them back.");
        heading(ui, "Light");
        let mut to: Option<Value> = None;
        ui.horizontal_wrapped(|ui| for m in MOODS { if swatch(ui, true, room.mood == m.id, m.name, &format!("Light: {}", m.name), None) { to = Some(json!({ "do": "setting", "mood": m.id })); } });
        let views: Vec<_> = catalog::VIEWS.iter().zip(VIEW_NAMES).map(|(a, b)| ((*a).to_owned(), (*b).to_owned())).collect();
        if let Some(v) = pick(ui, true, "Out of the windows", &views, &room.view) { to = Some(json!({ "do": "setting", "view": v })); }
        if let Some(op) = to { self.ask(d, op, ""); }
        quiet(ui, "The 3D room is drawn with the simple light. The rich light of the desktop edition has not been moved into this one; your choice of it there is kept.");
    }
    fn you(&mut self, ui: &mut Ui, d: &mut Desk, room: &liminal_home::room::Room) {
        quiet(ui, "How you look in your room.");
        let me = &room.me;
        let mut to = None;
        for (key, name, now) in [("skin", "Skin", me.skin), ("hair", "Hair", me.hair), ("top", "Top", me.top), ("bottom", "Trousers", me.bottom), ("hatColor", "Hat colour", me.hat_color)] { if let Some(c) = colour(self, ui, true, name, name, now) { to = Some((key, c)); } }
        let hats = [("none", "No hat"), ("cap", "Cap"), ("beanie", "Beanie"), ("brim", "Brimmed hat")].map(|(a, b)| (a.to_owned(), b.to_owned()));
        if let Some(v) = pick(ui, true, "Hat", &hats, &me.hat) { to = Some(("hat", v)); }
        if let Some((key, v)) = to { let mut me = json!({}); me[key] = v.into(); self.ask(d, json!({ "do": "setting", "me": me }), ""); }
    }
    fn ideas(&mut self, ui: &mut Ui, d: &mut Desk) {
        quiet(ui, "A furnished room to start from. It takes the place of yours; Undo brings yours back.");
        for i in IDEAS {
            ui.add_space(4.0);
            if ui.button(RichText::new(i.name).strong()).clicked() { self.act(d, |s| s.idea(&i.id.into()), &format!("{}. Undo brings your room back.", i.name)); }
            ui.label(i.about);
        }
    }
    /// The chosen thing: turning, moving, recolouring it, what it says and what it shows.
    fn card(&mut self, ui: &mut Ui, d: &mut Desk, id: &str) {
        let Some(t) = self.thing(id).cloned() else { return };
        let (p, wall) = (t.part, t.part.sits == Sits::Wall);
        egui::Frame::group(ui.style()).fill(ink(0x1f1b38)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.label(RichText::new(p.name).strong().color(ink(0xffc999)));
            ui.horizontal_wrapped(|ui| {
                if button(ui, true, "Turn", &format!("Turn: {}", p.name)) { self.turn_it(d, 1); }
                if button(ui, true, "Copy", &format!("Copy: {}", p.name)) && self.ask(d, json!({ "do": "copy", "id": id }), "") { let last = self.room.as_ref().and_then(|r| r.things.last()).map(|t| t.id.clone()); self.choose(last); }
                if button(ui, true, "Put away", &format!("Put away: {}", p.name)) { self.away(d); }
                if p.switch.is_some() && ui.button(if t.on { "Switch off" } else { "Switch on" }).clicked() { self.ask(d, json!({ "do": "change", "id": id, "on": !t.on }), ""); }
                if button(ui, true, "Close", "Close this card") { self.choose(None); }
            });
            ui.horizontal(|ui| for (glyph, heard, x, y) in [("⬅", "Move left", -1.0, 0.0), ("➡", "Move right", 1.0, 0.0), ("⬆", if wall { "Move up" } else { "Move away" }, 0.0, -1.0), ("⬇", if wall { "Move down" } else { "Move nearer" }, 0.0, 1.0)] { if button(ui, true, glyph, heard) { self.nudge(d, x, y, super::STEP); } });
            for (slot, first) in p.colors.iter().filter(|c| c.0 != "$screen" || t.does() != "pc") {
                let name = match *slot { "$a" => "Main", "$b" => "Second", "$c" => "Third", "$screen" => "Screen", _ => "Colour" };
                let _ = first;
                if let Some(c) = colour(self, ui, true, name, &format!("{name} colour of {}", p.name), t.color(slot)) { let mut own = json!({}); own[*slot] = c.into(); self.ask(d, json!({ "do": "change", "id": id, "c": own }), ""); }
            }
            if !t.colors.is_empty() && ui.button("First colours").clicked() { let own: liminal_base::Map<String, Value> = p.colors.iter().map(|(k, v)| ((*k).to_owned(), Value::from(*v))).collect(); self.ask(d, json!({ "do": "change", "id": id, "c": own }), ""); }
            if p.text { if let Some(words) = line(self, ui, true, "What it says", &t.text, 60) { self.ask(d, json!({ "do": "change", "id": id, "text": words }), ""); } }
            if p.picture {
                let list: Vec<_> = [(String::new(), "No picture".to_owned())].into_iter().chain(self.album.iter().map(|a| (a.id.clone(), a.name.clone()))).collect();
                if let Some(v) = pick(ui, true, "Picture", &list, t.pic.as_deref().unwrap_or("")) { self.ask(d, json!({ "do": "change", "id": id, "pic": if v.is_empty() { Value::Null } else { v.into() } }), ""); }
                if ui.button("Draw a picture on the PC").clicked() { self.sit_at_pc(d, None, Some("pad")); }
            }
        });
    }
}
