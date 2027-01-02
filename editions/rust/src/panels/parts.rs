//! The controls every tool is made of. Each one has a name a screen reader can say.
use crate::app::{ink as raw, QUIET};
use crate::theme::shade as ink;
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
            if let Some((_, c)) = colors.iter().find(|(k, _)| *k == g) { p.rect_filled(egui::Rect::from_min_size(at.min + egui::vec2(x as f32, y as f32) * 2.0, egui::vec2(2.0, 2.0)), 0.0, raw(*c)); }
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

/// A part that opens and closes. It keeps its place by `id`, so its words may count things.
pub fn fold(ui: &mut Ui, id: impl std::hash::Hash + std::fmt::Debug, words: impl Into<egui::WidgetText>, open: bool, draw: impl FnOnce(&mut Ui)) {
    #[cfg(test)]
    let open = open || super::tests::ALL_OPEN.with(std::cell::Cell::get);
    egui::CollapsingHeader::new(words).id_salt(id).default_open(open).show(ui, draw);
}
fn heard(s: &str) -> String { s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase() }
/// A name for the controls of every record, by its id: its title, and where two share one (or a fixed
/// control of the page has it) the start of its id as well. Never a number by position, which would
/// pass a name on when a record goes. `forms` are the control names made of a name. As names.mjs.
pub fn name_all<'a>(items: impl IntoIterator<Item = (&'a str, &'a str)>, reserved: &[&str], forms: fn(&str) -> Vec<String>) -> std::collections::HashMap<String, String> {
    let mut items: Vec<(&str, String)> = items.into_iter().map(|(id, t)| (id, t.split_whitespace().collect::<Vec<_>>().join(" "))).collect();
    let said = |n: &str| { let mut v: Vec<String> = std::iter::once(n.to_owned()).chain(forms(n)).map(|x| heard(&x)).collect(); v.sort_unstable(); v.dedup(); v };
    let mut taken: std::collections::HashSet<String> = reserved.iter().map(|r| heard(r)).collect();
    let mut uses: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for (_, t) in &items { for x in said(t) { *uses.entry(x).or_default() += 1; } }
    let shared = |t: &str| said(t).iter().any(|x| taken.contains(x) || uses[x] > 1);
    let marked: std::collections::HashMap<&str, bool> = items.iter().map(|(id, t)| (*id, shared(t))).collect();
    items.sort_by(|a, b| marked[a.0].cmp(&marked[b.0]).then(a.0.cmp(b.0)));
    let mut out = std::collections::HashMap::new();
    for (id, t) in &items {
        let twin = items.iter().any(|(o, u)| o != id && heard(u) == heard(t) && o.get(..6) == id.get(..6));
        let base = if marked[id] { format!("{t} ({})", if twin { id } else { id.get(..6).unwrap_or(id) }) } else { t.clone() };
        let name = (1..).map(|i| if i == 1 { base.clone() } else { format!("{base} ({i})") }).find(|n| said(n).iter().all(|x| !taken.contains(x))).unwrap_or_default();
        taken.extend(said(&name));
        out.insert((*id).to_owned(), name);
    }
    out
}
/// A value as it is read: text bare, anything else as it is written.
pub fn word(v: &Value) -> String { match v { Value::Null => String::new(), Value::String(t) => t.clone(), Value::Number(n) => n.as_f64().filter(|f| f.fract() == 0.0 && f.abs() < 1e15).map_or(n.to_string(), |f| format!("{}", f as i64)), v => v.to_string() } }
/// What was typed for a number. Something that is not one is passed on as it is, so the store refuses it.
pub fn number(t: &str) -> Value { let t = t.trim(); if t.is_empty() { Value::Null } else { t.parse::<i64>().map(Value::from).ok().or_else(|| t.parse::<f64>().ok().filter(|f| f.is_finite()).map(Value::from)).unwrap_or_else(|| t.into()) } }
pub fn count(n: i64) -> String { let t = n.unsigned_abs().to_string(); let mut o = if n < 0 { "-".to_owned() } else { String::new() }; for (i, c) in t.chars().enumerate() { if i > 0 && (t.len() - i) % 3 == 0 { o.push(','); } o.push(c); } o }
/// Hundredths as a figure with two decimals.
pub fn money(n: i64, currency: &str) -> String { format!("{}{}.{:02}{}{currency}", if n < 0 { "-" } else { "" }, count(n.abs() / 100), n.abs() % 100, if currency.is_empty() { "" } else { " " }) }
/// A figure as it is typed, in hundredths: digits, and at most two after a point.
pub fn cents(t: &str) -> Option<i64> {
    let (whole, part) = t.trim().split_once('.').map_or((t.trim(), None), |(a, b)| (a, Some(b)));
    let digits = |x: &str, max: usize| (1..=max).contains(&x.len()) && x.bytes().all(|b| b.is_ascii_digit());
    if !digits(whole, 11) || part.is_some_and(|p| !digits(p, 2)) { return None; }
    Some(whole.parse::<i64>().ok()? * 100 + format!("{:0<2}", part.unwrap_or("")).parse::<i64>().ok()?)
}
/// The day of a moment, in UTC.
pub fn day(ms: i64) -> String { liminal_base::clock::iso(ms).get(..10).unwrap_or("").to_owned() }
/// A day of the calendar as its first moment in UTC; one that does not exist is no day.
pub fn date(t: &str) -> Option<i64> { liminal_base::clock::from_iso(&format!("{}T00:00:00.000Z", t.trim())) }
/// A last day as its last second. What is not a day is passed on as it is typed, so the store refuses it.
pub fn due(t: &str) -> Value { if t.trim().is_empty() { Value::Null } else { date(t).map_or_else(|| t.into(), |d| (d + 86_399_000).into()) } }
pub fn table(ui: &mut Ui, id: impl std::hash::Hash + std::fmt::Debug, head: &[&str], rows: &[Vec<String>]) {
    egui::ScrollArea::horizontal().id_salt(&id).show(ui, |ui| egui::Grid::new(&id).striped(true).show(ui, |ui| {
        for h in head { ui.strong(*h); }
        ui.end_row();
        for r in rows { for c in r { ui.label(c); } ui.end_row(); }
    }));
}
/// An empty choice is no choice.
pub fn maybe(t: &str) -> Value { if t.trim().is_empty() { Value::Null } else { t.into() } }

/// What was typed in a form, by the name of its control, and the revision that was read when typing
/// began: a save made on older words is refused by the store instead of writing over newer ones.
#[derive(Default)]
pub struct Form { typed: std::collections::HashMap<String, String>, since: Value }
impl Form {
    pub fn began(&mut self, now: &Value) -> Value { if self.typed.is_empty() { self.since = now.clone(); } self.since.clone() }
    /// Says when the record moved on under the words typed here, and offers the newer one.
    pub fn moved(&mut self, ui: &mut Ui, now: &Value, name: &str) {
        if !self.typed.is_empty() && self.since != *now { ui.label("This changed since you began typing, so saving is refused."); if button(ui, true, "Show the current one", &format!("Show the current one: {name}")) { self.clear(); } }
    }
    pub fn get(&self, label: &str, was: &str) -> String { self.typed.get(label).cloned().unwrap_or_else(|| was.to_owned()) }
    pub fn set(&mut self, label: &str, to: &str) { self.typed.insert(label.into(), to.into()); }
    pub fn clear(&mut self) { self.typed.clear(); }
    pub fn line(&mut self, ui: &mut Ui, can: bool, label: &str, max: usize, was: &str, hint: &str) -> String { let mut t = self.get(label, was); if line(ui, can, label, &mut t, max, hint).changed() { self.set(label, &t); } t }
    pub fn area(&mut self, ui: &mut Ui, can: bool, label: &str, max: usize, was: &str, hint: &str) -> String { let mut t = self.get(label, was); if paragraph(ui, can, label, &mut t, max, hint, 3).changed() { self.set(label, &t); } t }
    pub fn pick(&mut self, ui: &mut Ui, can: bool, label: &str, options: &[(String, String)], was: &str) -> String {
        let mut now = self.get(label, was);
        if !options.iter().any(|o| o.0 == now) { now = options.iter().find(|o| o.0 == was).or(options.first()).map_or(String::new(), |o| o.0.clone()); }
        if let Some(x) = pick(ui, can, label, options, &now) { self.set(label, &x); return x; }
        now
    }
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
