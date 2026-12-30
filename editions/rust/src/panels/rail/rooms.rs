//! The community rooms (world_packages_panel.gd, community_room.gd): packages that are data only, their
//! tile rooms, and walking in one. Every change is shown first and saved only as the text that was shown.
//! Walking saves nothing and changes no journey, permission or task. Nothing is downloaded or run.
//! Simplified: the walker steps at once instead of walking the way tile by tile.
use super::*;
use crate::rail_art;
use crate::session::Desk;
use eframe::egui::{self, vec2, Key, Sense};
use liminal_base::{fail, Fail, Res};
use liminal_worlds::community_layout::{self as layout, At, Room, DOWN, LEFT, RIGHT, UP};
use liminal_worlds::{gd, world_bundle as bundles, world_packages as store};
use std::path::Path;

pub fn install(d: &mut Desk, raw: &str, proof: &str) -> Res<String> { railway::change(d, |p, _, _| store::apply(p, raw, proof))?; Ok("Manifest saved to the local catalog.".into()) }
pub fn install_bundle(d: &mut Desk, raw: &str, proof: &str) -> Res<String> { railway::change(d, |p, _, _| bundles::apply(p, raw, proof))?; Ok("Bundle saved to the local catalog.".into()) }
pub fn save_room(d: &mut Desk, id: &str, raw: &str, proof: &str) -> Res<String> { railway::change(d, |p, _, _| layout::save(p, id, raw, proof))?; Ok("Local layout saved.".into()) }
pub fn remove(d: &mut Desk, id: &str) -> Res<String> { railway::change(d, |p, _, _| store::remove(p, id))?; Ok("Local catalog entry removed.".into()) }
/// One chosen .json file, read once: no link, no folder, no more than a bundle may hold.
pub fn read_file(typed: &str) -> Res<String> {
    let path = Path::new(typed.trim());
    if !path.is_absolute() || path.extension().is_none_or(|e| !e.eq_ignore_ascii_case("json")) { fail!("Type the whole path of a .json file."); }
    let meta = std::fs::symlink_metadata(path).map_err(|_| Fail::new("There is no such file."))?;
    if !meta.is_file() { fail!("That is a link or a folder, so it was not read."); }
    liminal_base::files::read_text(path, bundles::LIMIT as u64)?.ok_or_else(|| Fail::new("Bundle is over 6 KiB."))
}
fn title(p: &Profile, id: &str) -> String { layout::load_room(p, id).map_or(String::new(), |_| layout::title(p, id)) }

/// Somebody in a room. `titles` names the rooms behind its doors that can be entered.
#[derive(Clone)]
pub struct Walk { pub room: Room, pub at: At, titles: Vec<(String, String)> }
impl Walk {
    pub fn enter(p: &Profile, id: &str, from: &str) -> Res<Self> {
        let room = layout::load_room(p, id).ok_or(Fail::new("There is no room behind this door."))?;
        let titles = room.doors.values().filter_map(|v| v.as_str()).map(|i| (i.to_owned(), title(p, i))).filter(|t| !t.1.is_empty()).collect();
        Ok(Self { at: layout::arrival(&room, from), room, titles })
    }
    pub fn id(&self) -> &str { s(&self.room.manifest, "id") }
    pub fn open(&self, by: At) -> bool { layout::passable(&self.room.rows, (self.at.0 + by.0, self.at.1 + by.1)) }
    pub fn step(&mut self, by: At) { if self.open(by) { self.at = (self.at.0 + by.0, self.at.1 + by.1); } }
    /// To a tile that was pressed, if there is a way.
    pub fn go(&mut self, to: At) { if layout::passable(&self.room.rows, to) && !layout::path(&self.room.rows, self.at, to).is_empty() { self.at = to; } }
    fn behind(&self, mark: char) -> (String, &str) { let id = self.room.doors.get(&mark.to_string()).and_then(|v| v.as_str()).unwrap_or(""); (id.to_owned(), self.titles.iter().find(|t| t.0 == id).map_or("", |t| t.1.as_str())) }
    /// The package behind the door the walker stands on, if it can be entered.
    pub fn door(&self) -> Option<String> { let (id, name) = self.behind(layout::door(&self.room, self.at)?); (!name.is_empty()).then_some(id) }
    pub fn at_exit(&self) -> bool { self.at == self.room.exit }
    pub fn lines(&self) -> Vec<String> {
        let mut out = vec![format!("Tile {}, {} · Exit {}, {}{}", self.at.0 + 1, self.at.1 + 1, self.room.exit.0 + 1, self.room.exit.1 + 1, if self.at_exit() { " · Exit reached" } else { "" })];
        if let Some(m) = layout::door(&self.room, self.at) { let (id, name) = self.behind(m); out.push(format!("{} to {}.", if name.is_empty() { "A shut door" } else { "A door" }, layout::place(&id, name))); }
        out.extend(layout::read(&self.room, self.at).iter().map(|w| format!("A notice says: “{w}”")));
        out
    }
}
enum Page { Catalog, Paste, Bundle, Grid(String), Export(String, String), Remove(String), Walk(Box<Walk>),
    /** A change to look at: what it is, its lines, the lines somebody else wrote, the text and its proof. */ Review(What, Vec<String>, Vec<String>, String, String) }
#[derive(Clone)]
enum What { Manifest, Bundle, Grid(String) }
#[derive(Default)]
pub struct Rooms { form: Form, page: Option<Page> }

/// The words of a room for whoever has to approve it; what its author wrote is told apart.
fn contents(p: &Profile, room: &Room) -> (Vec<String>, Vec<String>) {
    let (theirs, ours): (Vec<String>, Vec<String>) = layout::words(room, |i| title(p, i)).into_iter().partition(|w| w.starts_with("Notice "));
    let mut lines = room.lines();
    lines.push(layout::furniture(&room.rows));
    lines.extend(ours);
    (lines, theirs)
}
fn named(m: &liminal_base::Value) -> Vec<String> { vec![format!("Package {}, version {}. Colour: {}", s(m, "id"), n(m, "version"), s(m, "accent")), format!("Needs at least: {}", if m["dependencies"].as_object().is_none_or(|d| d.is_empty()) { "nothing".into() } else { gd::stringify(&m["dependencies"], "") })] }
fn review(p: &Profile, what: What, raw: &str) -> Res<Page> {
    Ok(match &what {
        What::Manifest => {
            let x = store::preview(p, raw)?;
            let mut lines = named(&x.manifest);
            if layout::load_room(p, s(&x.manifest, "id")).is_some() { lines.push("This removes the tile layout saved for the installed version. The new version needs its own.".into()); }
            Page::Review(what, lines, vec![s(&x.manifest, "title").into(), s(&x.manifest, "description").into()], raw.into(), x.fingerprint)
        }
        What::Bundle => {
            let x = bundles::preview(p, raw)?;
            let mut lines = named(&x.manifest);
            if x.replaces_layout { lines.push("This replaces the existing tile layout.".into()); }
            let (more, notices) = contents(p, &x.room);
            lines.extend(more);
            Page::Review(what, lines, [vec![s(&x.manifest, "title").to_owned(), s(&x.manifest, "description").to_owned()], notices].concat(), raw.into(), x.proof)
        }
        What::Grid(id) => {
            let (room, proof) = layout::preview(p, id, raw)?;
            let (mut lines, notices) = contents(p, &room);
            if layout::saved(p, id) { lines.push("This replaces the existing tile layout.".into()); }
            Page::Review(what, lines, notices, raw.into(), proof)
        }
    })
}
impl Tool for Rooms {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        let page = self.page.take().unwrap_or(Page::Catalog);
        if !matches!(page, Page::Catalog) && button(ui, true, "Back to the catalog", "Back to the catalog") { self.form.clear(); return; }
        self.page = match page {
            Page::Catalog => self.catalog(ui, c, can),
            Page::Paste => self.typed(ui, c, can, What::Manifest),
            Page::Bundle => self.typed(ui, c, can, What::Bundle),
            Page::Grid(id) => self.typed(ui, c, can, What::Grid(id)),
            Page::Review(what, lines, theirs, raw, proof) => {
                quiet(ui, "Approving saves exactly this. No script, file, download or permission comes with it.");
                exact(ui, &lines.join("\n"));
                if !theirs.is_empty() { ui.label("As its author wrote it:"); for t in &theirs { ui.horizontal_wrapped(|ui| { ui.separator(); ui.label(format!("“{t}”")); }); } }
                if main_button(ui, can, "Approve and save", "Approve and save") {
                    c.act(|d| match &what { What::Manifest => install(d, &raw, &proof), What::Bundle => install_bundle(d, &raw, &proof), What::Grid(id) => save_room(d, id, &raw, &proof) });
                    self.form.clear();
                    None
                } else { Some(Page::Review(what, lines, theirs, raw, proof)) }
            }
            Page::Export(id, text) => {
                quiet(ui, "One package and its room as text. The packages it needs, other rooms and everything else of this world are not in it.");
                exact(ui, &text);
                if main_button(ui, true, "Copy this bundle", "Copy this bundle") {
                    match railway::read(c.desk, |p, _, _| bundles::reviewed_export(p, &id, &text)) { Some(t) => { ui.ctx().copy_text(t); *c.say = "Reviewed bundle copied. Nothing was published.".into(); } None => { *c.say = "The room or manifest changed. Look at it again.".into(); return; } }
                }
                Some(Page::Export(id, text))
            }
            Page::Remove(id) => {
                ui.label(format!("Removes the entry {id} and its tile room from this world. A package that another one needs cannot be removed."));
                if main_button(ui, can, "Remove this entry", "Remove this entry") { c.act(|d| remove(d, &id)); None } else { Some(Page::Remove(id)) }
            }
            Page::Walk(w) => walk(ui, c, *w).map(|w| Page::Walk(Box::new(w))),
        };
    }
}
impl Rooms {
    fn catalog(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool) -> Option<Page> {
        quiet(ui, "Packages and tile rooms that are only data. This catalog cannot run a script or download anything.");
        let (problem, rows) = railway::read(c.desk, |p, _, _| (store::problem(p), store::installed(p).into_iter().map(|m| { let id = s(&m, "id").to_owned(); (layout::load_room(p, &id).is_some(), layout::saved(p, &id), m) }).collect::<Vec<_>>()));
        if !problem.is_empty() { ui.label("The saved community catalog uses a format this build cannot read. Nothing from it is listed or loaded, and nothing will be saved over it."); }
        let can = can && problem.is_empty();
        let mut next = None;
        if rows.is_empty() && problem.is_empty() { quiet(ui, "No package is installed. The bundle page has two examples to start from."); }
        for (room, saved, m) in &rows { card(ui, |ui| {
            let id = s(m, "id");
            ui.label(format!("{} · version {} · {id}", s(m, "title"), n(m, "version")));
            ui.label(s(m, "description"));
            if *saved && !room { ui.label("This build cannot read the tile room saved for it. Approving a new layout replaces it."); }
            ui.horizontal_wrapped(|ui| {
                if *room {
                    if main_button(ui, true, "Enter the room", &format!("Enter the room of {id}")) { match railway::read(c.desk, |p, _, _| Walk::enter(p, id, "")) { Ok(w) => next = Some(Page::Walk(Box::new(w))), Err(e) => *c.say = e.0 } }
                    if button(ui, true, "Review an export", &format!("Review an export of {id}")) { match railway::read(c.desk, |p, _, _| bundles::export_room(p, id)) { Some(t) => next = Some(Page::Export(id.into(), t)), None => *c.say = "No current valid tile layout to export.".into() } }
                }
                if button(ui, can, "Give it a tile layout", &format!("Give {id} a tile layout")) { next = Some(Page::Grid(id.into())); }
                if button(ui, can, "Remove…", &format!("Review removing {id}")) { next = Some(Page::Remove(id.into())); }
            });
        }); }
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, can, "Install a bundle", "Install a bundle") { next = Some(Page::Bundle); }
            if button(ui, can, "Install only a manifest", "Install only a manifest") { next = Some(Page::Paste); }
        });
        next
    }
    /// A text is typed or read from one file, then checked whole and shown.
    fn typed(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, what: What) -> Option<Page> {
        let (label, hint, limit) = match &what { What::Manifest => ("Community manifest", "Schema 1, up to 4 KiB".to_owned(), 4096), What::Bundle => ("Community bundle", "One manifest and one tile map, up to 6 KiB".into(), bundles::LIMIT), What::Grid(id) => ("Tile layout", format!("{{\"id\":\"{id}\",\"version\":1,\"rows\":[\"#####\",\"#S.E#\",\"#####\"]}}"), 4096) };
        if let What::Grid(_) = &what { quiet(ui, "A rectangular tile map: # wall, . floor, S start, E exit. With \"schema\":2 also T table, B bench, L lamp, P plant, K bookcase, C crates, W still water, R rug. \"schema\":3 adds doors 1 to 4 and notices a to f."); }
        let raw = self.form.area(ui, can, label, limit, "", &hint);
        let mut next = None;
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, can && !raw.trim().is_empty(), "Check and review", "Check and review") { match railway::read(c.desk, |p, _, _| review(p, what.clone(), &raw)) { Ok(x) => next = Some(x), Err(e) => *c.say = e.0 } }
            if matches!(what, What::Bundle) {
                if button(ui, can, "Fill in an example", "Fill in an example bundle") { self.form.set(label, bundles::EXAMPLE); *c.say = "Example filled in. Nothing is installed; check it to review it.".into(); }
                if button(ui, can, "Fill in the room next door", "Fill in the room next door") { self.form.set(label, bundles::NEXT_DOOR); *c.say = "The room behind the example's door filled in. Nothing is installed; check it to review it.".into(); }
            }
        });
        if matches!(what, What::Bundle) {
            let path = self.form.line(ui, can, "Or the whole path of a bundle file", 1000, "", "/…/room.json");
            if button(ui, can && !path.trim().is_empty(), "Read this file", "Read this bundle file") { match read_file(&path) { Ok(t) => { self.form.set(label, &t); *c.say = "The file was read once. Nothing is installed; check it to review it.".into(); } Err(e) => *c.say = e.0 } }
        }
        Some(next.unwrap_or(match what { What::Manifest => Page::Paste, What::Bundle => Page::Bundle, What::Grid(id) => Page::Grid(id) }))
    }
}
/// The room and whoever walks in it. Nothing once they left.
fn walk(ui: &mut Ui, c: &mut Ctx<'_>, mut w: Walk) -> Option<Walk> {
    heading(ui, s(&w.room.manifest, "title"));
    let wide = ui.available_width().max(200.0);
    let (rect, r) = ui.allocate_exact_size(vec2(wide, (wide * 0.72).min(460.0)), Sense::click());
    let said = format!("A drawing of the room. {} {}", w.lines().join(" "), layout::furniture(&w.room.rows));
    r.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Image, true, &said));
    let (brush, origin, sx) = rail_art::room(&w.room, rect.size(), w.at, w.at, |m| !w.behind(m).1.is_empty(), false);
    let mut mesh = brush.mesh;
    mesh.translate(rect.min.to_vec2());
    let paint = ui.painter().with_clip_rect(rect);
    paint.add(mesh);
    paint.text(rect.center_bottom() - vec2(0.0, 12.0), egui::Align2::CENTER_CENTER, s(&w.room.manifest, "title"), egui::FontId::proportional(15.0), crate::app::ink(0xf1ecff));
    if r.clicked() { if let Some(p) = r.interact_pointer_pos() { w.go(rail_art::tile_at(p - rect.min, origin, sx)); } }
    let mut leave = false;
    let mut through = None;
    if !ui.ctx().egui_wants_keyboard_input() { ui.input(|i| {
        for (k, by) in [(Key::ArrowUp, UP), (Key::ArrowDown, DOWN), (Key::ArrowLeft, LEFT), (Key::ArrowRight, RIGHT)] { if i.key_pressed(k) { w.step(by); } }
        if i.key_pressed(Key::Escape) { leave = true; }
    }); }
    ui.horizontal_wrapped(|ui| for (name, by) in [("North", UP), ("East", RIGHT), ("South", DOWN), ("West", LEFT)] { if button(ui, w.open(by), name, &format!("Move {name}")) { w.step(by); } });
    ui.horizontal_wrapped(|ui| {
        if !w.room.doors.is_empty() && button(ui, w.door().is_some(), "Go through the door", "Go through the door") { through = w.door(); }
        if button(ui, w.at_exit(), "Leave by the exit", "Leave by the exit") { leave = true; }
    });
    for l in w.lines() { ui.label(l); }
    quiet(ui, layout::furniture(&w.room.rows));
    quiet(ui, "Walk with the arrow keys, the buttons or the pointer. Escape goes back to the catalog. Walking saves nothing.");
    if leave { return None; }
    if let Some(id) = through { match railway::read(c.desk, |p, _, _| Walk::enter(p, &id, w.id())) { Ok(next) => return Some(next), Err(e) => *c.say = e.0 } }
    Some(w)
}
