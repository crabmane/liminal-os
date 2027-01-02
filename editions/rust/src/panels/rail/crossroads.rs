//! CROSSROADS (crossroads_panel.gd): fictional universes with private drafts, approved canon, and the
//! characters who know it. A draft becomes canon only as the exact text that was reviewed; a branch is a
//! universe of its own that can bring an entry home. Nothing is published, and no agent is asked.
use super::*;
use crate::session::Desk;
use eframe::egui;
use liminal_base::{Res, Value};
use liminal_worlds::{crossroads as store, exact_text};

pub fn create(d: &mut Desk, title: &str) -> Res<(i64, String)> { Ok((railway::change(d, |p, _, _| store::create_universe(p, title))?, "Universe saved.".into())) }
pub fn cast(d: &mut Desk, u: i64, name: &str) -> Res<String> { railway::change(d, |p, _, _| store::create_character(p, u, name))?; Ok("Character saved.".into()) }
pub fn draft(d: &mut Desk, u: i64, title: &str, body: &str, known: &[i64], entry: i64) -> Res<String> { railway::change(d, |p, _, _| store::save_draft(p, u, title, body, known, entry))?; Ok("Draft saved; canon unchanged.".into()) }
/// Only the draft that was shown, by its fingerprint.
pub fn approve(d: &mut Desk, u: i64, entry: i64, proof: &str) -> Res<String> { railway::change(d, |p, _, _| store::approve_canon(p, u, entry, proof))?; Ok("Local canon saved.".into()) }
pub fn branch(d: &mut Desk, u: i64, title: &str, proof: &str) -> Res<(i64, String)> { Ok((railway::change(d, |p, _, _| store::create_branch(p, u, title, proof))?, "Private canon branch created.".into())) }
pub fn bring_home(d: &mut Desk, u: i64, entry: i64, proof: &str) -> Res<String> { railway::change(d, |p, _, _| store::return_entry(p, u, entry, proof))?; Ok("Entry brought home. The branch is unchanged.".into()) }

fn told(v: &Value) -> String {
    let known: Vec<String> = list(v, "known_to").iter().map(word).collect();
    format!("r{} · {}\nFictional audience: {}\n{}", n(v, "revision"), s(v, "title"), if known.is_empty() { "None".into() } else { known.join(", ") }, s(v, "body"))
}
/// What a branch would hold, in words.
fn copied(w: &Value) -> String {
    let name = |id: &Value| list(w, "characters").iter().find(|c| c["id"].as_f64() == id.as_f64()).map_or(String::new(), |c| s(c, "name").to_owned());
    let mut rows = vec![format!("New universe: {}", s(w, "title")), format!("Fictional cast: {}", list(w, "characters").iter().map(|c| s(c, "name")).collect::<Vec<_>>().join(", "))];
    for e in list(w, "entries") { let Some(r) = list(e, "canon").first() else { continue }; let known: Vec<String> = list(r, "characters").iter().map(name).collect(); rows.push(format!("r{} · {}\nFictional audience: {}\n{}", n(r, "revision"), s(r, "title"), if known.is_empty() { "None".into() } else { known.join(", ") }, s(r, "body"))); }
    rows.join("\n\n")
}
#[derive(Clone, Default)]
enum Page { #[default] Depot, /** A universe, as one character (or 0, the writer) knows it. */ Universe(i64), Edit(Value), Approve(Value), Branch(Option<(Value, String)>), Compare, Return(i64, Value), Export(String) }
#[derive(Default)]
pub struct Crossroads { form: Form, universe: i64, page: Page, known: Vec<i64> }
impl Crossroads {
    fn to(&mut self, page: Page) { self.form.clear(); self.page = page; }
}
impl Tool for Crossroads {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        quiet(ui, "Creative worlds are private and separate from the permissions and the memory of real agents.");
        let u = self.universe;
        let (odd, all, people) = railway::read(c.desk, |p, _, _| (store::unreadable(p), store::universes(p), store::characters(p, u)));
        let can = can && !odd;
        if odd { ui.label(store::UNREADABLE); }
        let title = all.iter().find(|x| x.0 == u).map(|x| x.1.clone());
        if title.is_none() { self.page = Page::Depot; }
        if !matches!(self.page, Page::Depot) { if button(ui, true, "All universes", "All universes") { self.to(Page::Depot); } heading(ui, title.as_deref().unwrap_or("")); }
        if !matches!(self.page, Page::Depot | Page::Universe(_)) && button(ui, true, "Back to this universe", "Back to this universe") { self.to(Page::Universe(0)); }
        match self.page.clone() {
            Page::Depot => {
                let ids: Vec<String> = all.iter().map(|x| x.0.to_string()).collect();
                let names = name_all(ids.iter().map(String::as_str).zip(all.iter().map(|x| x.1.as_str())), &[], |x| vec![format!("Open {x}")]);
                for (x, id) in all.iter().zip(&ids) { if button(ui, true, &x.1, &format!("Open {}", names[id])) { self.universe = x.0; self.to(Page::Universe(0)); } }
                if all.is_empty() && !odd { quiet(ui, "No universe yet."); }
                let new = self.form.line(ui, can, "New fictional universe", store::MAX_NAME, "", "Its title");
                if main_button(ui, can && !new.trim().is_empty(), "Create universe", "Create universe") { let mut id = 0; if c.act(|d| { let (i, t) = create(d, &new)?; id = i; Ok(t) }) { self.universe = id; self.to(Page::Universe(0)); } }
            }
            Page::Universe(who) => self.universe(ui, c, can, who, &people),
            Page::Edit(row) => {
                quiet(ui, "Saving a draft does not change canon or what a character knows.");
                let title = self.form.line(ui, can, "Entry title", store::MAX_NAME, s(&row, "title"), "");
                let body = self.form.area(ui, can, "Entry text", store::MAX_BODY, s(&row, "body"), "Up to 3,000 bytes");
                for (id, name) in &people { let mut on = self.known.contains(id); if ui.add_enabled(can, egui::Checkbox::new(&mut on, format!("Known to {name} once approved"))).changed() { if on { self.known.push(*id); } else { self.known.retain(|x| x != id); } } }
                let known = self.known.clone();
                if main_button(ui, can, "Save this draft", "Save this draft") && c.act(|d| draft(d, u, &title, &body, &known, n(&row, "id"))) { self.to(Page::Universe(0)); }
            }
            Page::Approve(row) => {
                quiet(ui, "Approves only this exact draft and these fictional shares. Nothing is published.");
                ui.label(format!("Revision {} · {}", n(&row, "revision"), s(&row, "title")));
                exact(ui, s(&row, "body"));
                let shared: Vec<&str> = people.iter().filter(|x| list(&row, "characters").iter().any(|i| i.as_f64() == Some(x.0 as f64))).map(|x| x.1.as_str()).collect();
                ui.label(if shared.is_empty() { "Shared with no character.".into() } else { format!("Shared with {}.", shared.join(", ")) });
                if main_button(ui, can, "Approve this exact revision as canon", "Approve this exact revision as canon") { c.act(|d| approve(d, u, n(&row, "id"), s(&row, "fingerprint"))); self.to(Page::Universe(0)); }
            }
            Page::Branch(seen) => {
                quiet(ui, "Starts a separate universe. Only the current approved canon and its fictional audiences are copied: no draft, no older revision.");
                let name = self.form.line(ui, can, "Name of the other timeline", store::MAX_NAME, "", "");
                if button(ui, can, "Preview the branch", "Preview the branch") { match railway::read(c.desk, |p, _, _| store::preview_branch(p, u, &name)) { Ok(x) => self.page = Page::Branch(Some(x)), Err(e) => *c.say = e.0 } }
                if let Some((w, proof)) = seen {
                    exact(ui, &copied(&w));
                    if main_button(ui, can, "Create this private branch", "Create this private branch") { let mut id = 0; if c.act(|d| { let (i, t) = branch(d, u, s(&w, "title"), &proof)?; id = i; Ok(t) }) { self.universe = id; self.to(Page::Universe(0)); } else { self.page = Page::Branch(None); } }
                }
            }
            Page::Compare => match railway::read(c.desk, |p, _, _| store::compare_branch(p, u)) {
                Err(e) => { ui.label(e.0); }
                Ok(v) => {
                    quiet(ui, "Approved canon only; drafts are not compared. Looking changes nothing.");
                    ui.label(format!("{}, branched from {}", s(&v, "title"), s(&v, "home")));
                    for r in list(&v, "rows") {
                        let heading = format!("r{} · {}", n(r, "revision"), s(r, "title"));
                        match s(r, "state") {
                            "same" => { ui.label(format!("The same in both · {}", s(r, "title"))); }
                            "home" => { ui.label(format!("Changed only in the original, now r{} there · {heading}", n(r, "there"))); }
                            "missing" => { ui.label(format!("Only in the original · {heading}")); }
                            state => { let what = match state { "changed" => "Changed here", "both" => "Changed in both", _ => "New here" }; let l = format!("{what} · {heading}"); if button(ui, true, &l, &format!("Review bringing home entry {}: {l}", n(r, "id"))) { match railway::read(c.desk, |p, _, _| store::preview_return(p, u, n(r, "id"))) { Ok(x) => self.page = Page::Return(n(r, "id"), x), Err(e) => *c.say = e.0 } } }
                        }
                    }
                }
            },
            Page::Return(entry, v) => {
                quiet(ui, format!("Changes only this entry in {}, and only if you approve. The branch keeps its own copy.", s(&v, "home")));
                ui.label(format!("Now in {}", s(&v, "home")));
                if v["before"].as_object().is_none_or(|b| b.is_empty()) { ui.label("This entry is not there yet."); } else { exact(ui, &told(&v["before"])); }
                ui.label("After you approve");
                exact(ui, &told(&v["after"]));
                if s(&v, "state") == "both" { ui.label("Both universes changed this entry since they last agreed. Nothing is merged: the branch's version takes the place of the original's, which stays as an older revision."); }
                let joins: Vec<String> = list(&v, "joins").iter().map(word).collect();
                if !joins.is_empty() { ui.label(format!("Joins the original's fictional cast: {}", joins.join(", "))); }
                if v["draft"].as_object().is_some_and(|d| !d.is_empty()) { ui.label(format!("The original's pending draft of this entry keeps its words and becomes r{} instead of r{}.", n(&v["draft"], "to"), n(&v["draft"], "from"))); }
                if main_button(ui, can, "Approve and bring this entry home", "Approve and bring this entry home") { c.act(|d| bring_home(d, u, entry, s(&v, "fingerprint"))); self.page = Page::Compare; }
            }
            Page::Export(text) => {
                quiet(ui, "This exact text holds the current approved canon only: no draft, no older revision, nothing of real agents.");
                exact(ui, &text);
                if main_button(ui, true, "Copy this canon", "Copy this canon") { ui.ctx().copy_text(text); *c.say = "Reviewed canon copied to your clipboard.".into(); }
            }
        }
    }
}
impl Crossroads {
    fn universe(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, who: i64, people: &[(i64, String)]) {
        let u = self.universe;
        quiet(ui, "Drafts are private. Approved canon reaches only the chosen fictional characters.");
        let mut views = vec![("0".to_owned(), "All entries, as the writer".to_owned())];
        views.extend(people.iter().map(|x| (x.0.to_string(), format!("What {} knows", x.1))));
        if let Some(x) = pick(ui, true, "Show", &views, &who.to_string()) { self.page = Page::Universe(x.parse().unwrap_or(0)); return; }
        let (rows, older, origin, canon) = railway::read(c.desk, |p, _, _| {
            let rows = store::entries(p, u, who);
            let older = if who == 0 { rows.iter().filter(|r| s(r, "status") == "canon").flat_map(|r| store::history(p, u, n(r, "id")).into_iter().filter(|h| n(h, "revision") != n(r, "revision"))).collect() } else { store::knowledge_history(p, u, who) };
            (rows, older, store::has_origin(p, u), store::export_canon(p, u, who).map(|v| exact_text::json(&v, "  ")))
        });
        if who != 0 { quiet(ui, "Only the current canon shared with this character is shown."); }
        if rows.is_empty() { quiet(ui, "No entry here yet."); }
        for r in &rows { card(ui, |ui| {
            let (id, status) = (n(r, "id"), s(r, "status"));
            ui.label(format!("{} · r{} · {}", if status == "draft" { "Draft" } else { "Canon" }, n(r, "revision"), s(r, "title")));
            ui.label(s(r, "body"));
            if who != 0 { return; }
            ui.horizontal_wrapped(|ui| {
                let label = if status == "draft" { "Revise this draft" } else { "Write a replacement draft" };
                if button(ui, can, label, &format!("{label}: entry {id}, {}", s(r, "title"))) { self.known = list(r, "characters").iter().filter_map(|x| x.as_f64().map(|f| f as i64)).collect(); self.to(Page::Edit(r.clone())); }
                if status == "draft" && button(ui, can, "Review for canon", &format!("Review for canon: entry {id}, {}", s(r, "title"))) { match railway::read(c.desk, |p, _, _| store::preview_canon(p, u, id)) { Ok(x) => self.page = Page::Approve(x), Err(e) => *c.say = e.0 } }
            });
        }); }
        if !older.is_empty() { fold(ui, "older canon", if who == 0 { "Earlier approved revisions" } else { "Older revisions this character was told" }, false, |ui| for h in &older { ui.label(format!("r{} · {}\n{}", n(h, "revision"), s(h, "title"), s(h, "body"))); }); }
        ui.horizontal_wrapped(|ui| {
            if who == 0 && main_button(ui, can, "Write a draft", "Write a draft") { self.known.clear(); self.to(Page::Edit(Value::Null)); }
            if rows.iter().any(|r| s(r, "status") == "canon") {
                if who == 0 && button(ui, can, "Branch the canon", "Branch the canon") { self.to(Page::Branch(None)); }
                if let Some(t) = &canon { if button(ui, true, "Review a canon export", "Review a canon export") { self.page = Page::Export(t.clone()); } }
            }
            if who == 0 && origin && button(ui, true, "Compare with the original", "Compare with the original") { self.page = Page::Compare; }
        });
        if who == 0 {
            let name = self.form.line(ui, can, "New fictional character", store::MAX_NAME, "", "Their name");
            if button(ui, can && !name.trim().is_empty(), "Add this character", "Add this character") && c.act(|d| cast(d, u, &name)) { self.form.clear(); }
        }
    }
}
