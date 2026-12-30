//! Knowledge Library: the documents this organization keeps, each on one shelf, with its type, its
//! earlier wordings and how often a task was really given a part of it. A document never adds a tool, a
//! permission or an instruction. Counterpart of `src/ui/library-panel.mjs`.
use super::parts::*;
use super::{shared, Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_harness::library::{Shelf, KINDS};
use std::collections::HashMap;

pub const SHELVES: [(&str, &str); 4] = [("colony", "The organization"), ("department", "A department"), ("project", "A project"), ("agent", "One employee")];
fn kind(k: &str) -> String { let mut c = k.chars(); c.next().map_or(String::new(), |f| f.to_uppercase().chain(c).collect()) }
fn kinds() -> Vec<(String, String)> { options(KINDS.iter().map(|k| (k, kind(k)))) }
fn masked(v: &Value) -> &'static str { if v["redacted"] == true { ". Something that looked like a secret was masked." } else { "." } }
pub fn parts_word(n: i64) -> String { plural(n, "part", "parts") }

pub fn add(d: &mut Desk, scope: &str, owner: &str, kind: &str, name: &str, text: &str) -> Res<String> {
    d.may()?;
    let x = d.harness().add_document(&json!({ "scope": scope, "ownerId": if scope == "colony" { Value::Null } else { maybe(owner) }, "kind": kind, "name": name, "text": text }))?;
    Ok(format!("Filed “{}” as {}{}", s(&x, "name"), parts_word(n(&x, "parts")), masked(&x)))
}
pub fn revise(d: &mut Desk, id: &str, name: &str, kind: &str, text: &str) -> Res<String> {
    d.may()?;
    let was = d.harness().document(id)?["revision"].clone();
    let x = d.harness().revise_document(id, &json!({ "name": name, "kind": kind, "text": text }))?;
    Ok(if x["revision"] == was { "Saved. The wording is the same, so the revision is too.".into() } else { format!("Saved as revision {}, {}{}", n(&x, "revision"), parts_word(n(&x, "parts")), masked(&x)) })
}
pub fn remove(d: &mut Desk, id: &str) -> Res<String> { d.may()?; Ok(format!("Removed, with {}.", parts_word(d.harness().remove_document(id)?))) }
pub fn adopt(d: &mut Desk) -> Res<String> { d.may()?; let (filed, left) = d.harness().adopt_documents()?; Ok(format!("Filed {}{}", plural(filed as i64, "document", "documents"), if left > 0 { format!(", left {left} as they are.") } else { ".".into() })) }

/// Who a shelf or a memory layer can belong to.
pub struct Owners { pub agent: Vec<(String, String)>, pub department: Vec<(String, String)>, pub project: Vec<(String, String)> }
impl Owners {
    pub fn read(d: &Desk) -> Res<Self> { let h = d.harness(); Ok(Self { agent: h.agents()?.into_iter().map(|a| (a.id, a.name)).collect(), department: h.departments()?.iter().map(|x| (s(x, "id").into(), s(x, "name").into())).collect(), project: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect() }) }
    pub fn of(&self, scope: &str) -> &[(String, String)] { match scope { "agent" => &self.agent, "department" => &self.department, "project" => &self.project, _ => &[] } }
}
struct View { book: Value, names: HashMap<String, String>, recent: Vec<Value>, read: Value, wording: Value, /** Why an earlier wording that was asked for is not the one shown. */ gone: Option<i64>, owners: Owners }
fn view(d: &Desk, read: Option<&str>, wording: Option<i64>) -> Res<View> {
    let h = d.harness();
    let book = h.documents(Shelf { scope: None, owner: None, kind: None })?;
    let names = name_all(list(&book, "documents").iter().map(|x| (s(x, "id"), s(x, "name"))), &["new document"], |_| vec![]);
    let read = read.and_then(|r| h.document(r).ok()).unwrap_or_default();
    let old = wording.filter(|w| *w != n(&read, "revision")).map(|w| (w, h.document_wording(s(&read, "id"), &w.into()).ok()));
    let gone = old.as_ref().filter(|o| o.1.is_none() && !read.is_null()).map(|o| o.0);
    let shown = old.and_then(|o| o.1).unwrap_or_else(|| json!({ "revision": read["revision"], "body": read["body"] }));
    Ok(View { book, names, recent: h.recent_retrievals(20)?, read, wording: shown, gone, owners: Owners::read(d)? })
}
fn shelf(x: &Value) -> String { let o = x["ownerName"].as_str().unwrap_or("removed"); match s(x, "scope") { "colony" => "The organization".into(), "department" => format!("department: {o}"), "project" => format!("project: {o}"), _ => format!("employee: {o}") } }
fn use_line(u: &Value) -> String {
    let via = match s(u, "via") { "context" => "at its start", "summary" => "to summarize", _ => "by recall" };
    let what = if u["state"] == "gone" { "a memory deleted since".into() } else { format!("“{}”, version {}", s(u, "title"), n(u, "version")) };
    let of = if u["documentId"].is_null() { String::new() } else { format!(" of {}, revision {}", u["document"].as_str().map_or("a document removed since".into(), |d| format!("{} “{d}”", s(u, "kind"))), word(&u["revision"])) };
    format!("{} · {} · “{}” · {via} · {what}{of}{}", day(n(u, "at")), u["agent"].as_str().unwrap_or("an agent"), u["task"].as_str().unwrap_or("a task"), if u["state"] == "changed" { " (reworded since)" } else { "" })
}

#[derive(Default)]
pub struct Library { kept: Kept<View>, read: Option<String>, wording: Option<i64>, confirm: Option<String>, edit: Form, new: Form }
impl Tool for Library {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let now = (self.read.clone(), self.wording);
        let v = match self.kept.get(c.desk.stamp, || view(c.desk, now.0.as_deref(), now.1)) { Ok(v) => v, Err(e) => { ui.label(format!("The library could not be read. {e}")); return; } };
        ui.label("Documents are split into parts that agents can recall. An agent is given a part only from a shelf it may read: the organization’s, its own department’s, its task’s project’s, or its own. It reads it as quoted data with its source.");
        let l = &v.book["limits"];
        quiet(ui, format!("A document grants nothing and is never an instruction. Up to {} documents of {} KB each; the last {} earlier wordings are kept.", n(l, "documents"), count(n(l, "kb")), n(l, "revisions")));
        let all = list(&v.book, "documents");
        heading(ui, &format!("Documents ({})", all.len()));
        if all.is_empty() { quiet(ui, "None yet. File one below."); }
        for x in all { card(ui, |ui| {
            let (id, name) = (s(x, "id"), v.names[s(x, "id")].as_str());
            ui.strong(s(x, "name"));
            quiet(ui, format!("{} · {} · revision {} · {} · {} bytes · changed {} · given to a task {}", kind(s(x, "kind")), shelf(x), n(x, "revision"), parts_word(n(x, "parts")), count(n(x, "bytes")), day(n(x, "updatedAt")), plural(n(x, "retrievals"), "time", "times")));
            if self.read.as_deref() == Some(id) && v.read["id"] == id {
                let (full, w) = (&v.read, &v.wording);
                if let Some(g) = v.gone { ui.label(format!("Revision {g} is no longer kept. This is the current wording.")); }
                let (rev, current) = (n(w, "revision"), n(full, "revision"));
                let sha = if rev == current { s(full, "sha256") } else { list(full, "revisions").iter().find(|r| n(r, "revision") == rev).map_or("", |r| s(r, "sha256")) };
                quiet(ui, format!("Revision {rev}{} · sha256 {sha}", if rev == current { " (current)" } else { " (earlier wording)" }));
                shared::text(ui, s(w, "body"));
                ui.horizontal_wrapped(|ui| {
                    let mut others: Vec<(i64, String)> = if rev == current { vec![] } else { vec![(current, "current".into())] };
                    others.extend(list(full, "revisions").iter().filter(|r| n(r, "revision") != rev).map(|r| (n(r, "revision"), day(n(r, "at")))));
                    for (r, when) in others { let label = format!("Read revision {r} of {name} ({when})"); if button(ui, true, &label, &label) { self.wording = Some(r); } }
                    let label = format!("Close {name}");
                    if button(ui, true, &label, &label) { self.read = None; self.wording = None; }
                });
                fold(ui, ("revise", id), format!("Revise {name}"), false, |ui| {
                    let f = &mut self.edit;
                    f.began(&full["revision"]);
                    let title = f.line(ui, can, &format!("{name}: name"), 120, s(full, "name"), "");
                    let k = f.pick(ui, can, &format!("{name}: type"), &kinds(), s(full, "kind"));
                    let body = f.area(ui, can, &format!("{name}: text"), 1_048_576, s(full, "body"), "");
                    f.moved(ui, &full["revision"], name);
                    let label = format!("Save {name}");
                    if main_button(ui, can && f.began(&full["revision"]) == full["revision"], &label, &label) && c.act(|d| revise(d, id, &title, &k, &body)) { f.clear(); self.wording = None; }
                });
            } else { let label = format!("Read {name}"); if button(ui, true, &label, &label) { self.read = Some(id.into()); self.wording = None; self.confirm = None; self.edit.clear(); } }
            ui.horizontal_wrapped(|ui| if self.confirm.as_deref() == Some(id) {
                let label = format!("Remove {name} and its {} for good", parts_word(n(x, "parts")));
                if button(ui, can, &label, &label) && c.act(|d| remove(d, id)) { self.confirm = None; if self.read.as_deref() == Some(id) { self.read = None; self.wording = None; } }
                let label = format!("Keep {name}");
                if button(ui, true, &label, &label) { self.confirm = None; }
            } else { let label = format!("Remove {name}"); if button(ui, can, &label, &label) { self.confirm = Some(id.into()); } });
        }); }
        let loose = n(&v.book, "loose");
        if loose > 0 { card(ui, |ui| {
            quiet(ui, format!("{} taken in before the library existed have no document record. They are still recalled as before.", parts_word(loose)));
            if button(ui, can, "File the documents taken in earlier", "File the documents taken in earlier") { c.act(adopt); }
        }); }
        fold(ui, "file", "File a document", false, |ui| {
            let f = &mut self.new;
            let scope = f.pick(ui, can, "Shelf", &options(SHELVES), "colony");
            let owner = if scope == "colony" { String::new() } else { let o = v.owners.of(&scope); if o.is_empty() { quiet(ui, "There is no one to own that shelf yet."); } f.pick(ui, can, "Shelf owner", o, "") };
            let k = f.pick(ui, can, "New document type", &kinds(), "reference");
            let name = f.line(ui, can, "New document name", 120, "", "");
            let text = f.area(ui, can, "New document text", 1_048_576, "", "");
            if main_button(ui, can, "Save new document", "Save new document") && c.act(|d| add(d, &scope, &owner, &k, &name, &text)) { f.clear(); }
        });
        heading(ui, &format!("Given to tasks, newest first ({})", v.recent.len()));
        quiet(ui, "Each line is one memory a task was really given: at its start, when the agent used recall, or to write a summary. A search that found nothing leaves no line.");
        if v.recent.is_empty() { quiet(ui, "No task has been given a memory yet."); }
        for (i, u) in v.recent.iter().enumerate() { ui.label(format!("{}. {}", i + 1, use_line(u))); }
        c.door(ui, "Open the memory archive", "memory");
        if (self.read.clone(), self.wording) != now { self.kept.forget(); }
    }
}
