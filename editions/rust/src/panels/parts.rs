//! The controls every tool is made of. Each one has a name a screen reader can say.
use crate::app::{ink, QUIET};
use eframe::egui::{self, Color32, Response, RichText, Ui, WidgetInfo, Role};
use liminal_base::{Clock, Fail, Res, Value};
use liminal_station::sprites::{Avatar, Sprite};

pub fn title(ui: &mut Ui, t: &str) { ui.label(RichText::new(t).strong().size(18.0).color(ink(0xffc999))); }
pub fn heading(ui: &mut Ui, t: &str) { ui.add_space(8.0); ui.label(RichText::new(t).strong().size(15.0).color(ink(0xffc999))); }
pub fn quiet(ui: &mut Ui, t: impl Into<String>) { ui.label(RichText::new(t).size(12.0).color(ink(QUIET))); }
pub fn card<T>(ui: &mut Ui, draw: impl FnOnce(&mut Ui) -> T) -> T {
    egui::Frame::group(ui.style()).fill(ink(0x1f1b38)).show(ui, |ui| { ui.set_width(ui.available_width()); draw(ui) }).inner
}
/// Text exactly as it was recorded.
pub fn exact(ui: &mut Ui, t: &str) { egui::Frame::NONE.fill(ink(0x0f0d1f)).inner_margin(6.0).show(ui, |ui| { ui.set_width(ui.available_width()); ui.label(RichText::new(t).monospace()); }); }
/// A button that is heard with more than it shows, so two of a kind are never alike.
pub fn button(ui: &mut Ui, can: bool, shown: &str, heard: &str) -> bool {
    let r = ui.add_enabled(can, egui::Button::new(shown));
    r.widget_info(|| WidgetInfo::labeled(Role::Button, can, heard));
    r.clicked()
}
pub fn main_button(ui: &mut Ui, can: bool, shown: &str, heard: &str) -> bool {
    let r = ui.add_enabled(can, egui::Button::new(RichText::new(shown).strong()).fill(ink(0x6b5aa8)));
    r.widget_info(|| WidgetInfo::labeled(Role::Button, can, heard));
    r.clicked()
}
/// A labelled list to choose one from. Answers the choice when it changes.
pub fn pick(ui: &mut Ui, can: bool, label: &str, options: &[(String, String)], now: &str) -> Option<String> {
    let mut out = None;
    ui.add_enabled_ui(can && !options.is_empty(), |ui| ui.horizontal_wrapped(|ui| {
        ui.label(label);
        let shown = options.iter().find(|o| o.0 == now).map_or("Choose", |o| o.1.as_str());
        let r = egui::ComboBox::from_id_salt(label).selected_text(shown).show_ui(ui, |ui| for (id, name) in options { if ui.selectable_label(id == now, name).clicked() && id != now { out = Some(id.clone()); } });
        r.response.widget_info(|| { let mut i = WidgetInfo::labeled(Role::ComboBox, can, format!("{label}: {shown}")); i.current_text_value = Some(shown.into()); i });
    }));
    out
}
pub fn options<A: AsRef<str>, B: AsRef<str>>(list: impl IntoIterator<Item = (A, B)>) -> Vec<(String, String)> { list.into_iter().map(|(a, b)| (a.as_ref().into(), b.as_ref().into())).collect() }
/// A labelled line of text.
pub fn line(ui: &mut Ui, can: bool, label: &str, text: &mut String, max: usize, hint: &str) -> Response { typed(ui, can, label, egui::TextEdit::singleline(text).char_limit(max).hint_text(hint).desired_width(f32::INFINITY)) }
pub fn paragraph(ui: &mut Ui, can: bool, label: &str, text: &mut String, max: usize, hint: &str, rows: usize) -> Response { typed(ui, can, label, egui::TextEdit::multiline(text).char_limit(max).hint_text(hint).desired_rows(rows).desired_width(f32::INFINITY)) }
fn typed(ui: &mut Ui, can: bool, label: &str, edit: egui::TextEdit<'_>) -> Response { ui.scope(|ui| field(ui, can, label, edit)).inner }
fn field(ui: &mut Ui, can: bool, label: &str, edit: egui::TextEdit<'_>) -> Response {
    let name = ui.label(label);
    // An outline shows where a field is before anything is typed in it.
    ui.visuals_mut().widgets.inactive.bg_stroke = egui::Stroke::new(1.0, ink(0x6f678f));
    ui.add_enabled(can, edit).labelled_by(name.id)
}
/// A small portrait; it says nothing the words beside it do not.
pub fn portrait(ui: &mut Ui, s: &Sprite) {
    let (rows, colors) = (&s.rows, &s.colors);
    let (at, _) = ui.allocate_exact_size(egui::vec2(28.0, rows.len() as f32 * 2.0), egui::Sense::hover());
    let p = ui.painter();
    for (y, row) in rows.iter().enumerate() {
        for (x, g) in row.bytes().enumerate() {
            if let Some((_, c)) = colors.iter().find(|(k, _)| *k == g) { p.rect_filled(egui::Rect::from_min_size(at.min + egui::vec2(x as f32, y as f32) * 2.0, egui::vec2(2.0, 2.0)), 0.0, ink(*c)); }
        }
    }
}
pub fn look(v: &Value) -> Avatar {
    let g = |k: &str| v[k].as_str().unwrap_or("").to_owned();
    Avatar { body: g("body"), hair: g("hair"), accessory: g("accessory"), skin: g("skin"), hair_color: g("hairColor"), outfit: g("outfit") }
}
pub fn swatch(ui: &mut Ui, color: &str) {
    let c = Color32::from_hex(color).unwrap_or(Color32::from_gray(0x55));
    let (r, _) = ui.allocate_exact_size(egui::vec2(10.0, 10.0), egui::Sense::hover());
    ui.painter().rect_filled(r, 2.0, c);
}
pub fn s<'a>(v: &'a Value, k: &str) -> &'a str { v[k].as_str().unwrap_or("") }
pub fn n(v: &Value, k: &str) -> i64 { v[k].as_i64().or_else(|| v[k].as_f64().map(|f| f as i64)).unwrap_or(0) }
pub fn list<'a>(v: &'a Value, k: &str) -> &'a [Value] { v[k].as_array().map_or(&[], Vec::as_slice) }
pub fn plural(n: i64, one: &str, many: &str) -> String { format!("{n} {}", if n == 1 { one } else { many }) }
pub fn when(c: &Clock, ms: i64) -> String { c.local(ms).strftime("%b %-d, %Y, %-I:%M:%S %p").to_string() }
pub fn time(c: &Clock, ms: i64) -> String { c.local(ms).strftime("%-I:%M:%S %p").to_string() }
/// The first letters of an id, to tell apart what would read the same.
pub fn short(id: &str) -> &str { id.get(..8).unwrap_or(id) }
/// Names that are never the same twice: one that would be carries the start of its own id.
pub fn names<'a>(list: impl Iterator<Item = (&'a str, &'a str)> + Clone) -> std::collections::HashMap<String, String> {
    list.clone().map(|(id, name)| (id.to_owned(), if list.clone().filter(|o| o.1.trim().eq_ignore_ascii_case(name.trim())).count() > 1 { format!("{name} ({})", short(id)) } else { name.to_owned() })).collect()
}

/// What a tool read, kept until something recorded changes, so a frame costs no query.
pub struct Kept<T> { stamp: u64, value: Option<Res<T>> }
impl<T> Default for Kept<T> { fn default() -> Self { Self { stamp: 0, value: None } } }
impl<T> Kept<T> {
    pub fn forget(&mut self) { self.value = None; }
    pub fn get(&mut self, stamp: u64, read: impl FnOnce() -> Res<T>) -> Result<&T, &Fail> {
        if self.stamp != stamp || self.value.is_none() { self.stamp = stamp; self.value = Some(read()); }
        self.value.as_ref().expect("read above").as_ref()
    }
}
