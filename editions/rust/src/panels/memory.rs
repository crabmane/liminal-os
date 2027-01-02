//! Memory Archive: the colony's long-term memory. Each memory says which layer it belongs to, who owns
//! it, where it came from and which version it is. Counterpart of `src/ui/memory-panel.mjs`.
use super::library::{parts_word, Owners};
use super::parts::*;
use super::{shared, Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, json, Res, Value};
use liminal_core::colony_research::ColonyResearch;
use liminal_harness::memory::{Find, KINDS, RETAIN_SOURCES};
use liminal_harness::tools;
use std::collections::HashMap;

const LAYERS: [(&str, &str); 4] = [("colony", "Colony"), ("agent", "Agent"), ("department", "Department"), ("project", "Project")];
const PAGE: i64 = 20;
const ARCHIVE: u64 = 64 * 1024 * 1024;
const DOCUMENT: u64 = 1024 * 1024;
fn layer(k: &str) -> &str { LAYERS.iter().find(|l| l.0 == k).map_or(k, |l| l.1) }
fn kind(k: &str) -> &str { match k { "note" => "Note", "preference" => "Preference", "decision" => "Decision", "outcome" => "Outcome", "correction" => "Correction", "summary" => "Summary", k => k } }
fn source(k: &str) -> &str { match k { "task" => "Task reports", "agent" => "Agents’ own notes", "user" => "Notes you wrote", "import" => "Imported memories", k => k } }
fn memories(n: i64) -> String { plural(n, "memory", "memories") }
fn owner_of(scope: &str, owner: &str) -> Value { if scope == "colony" { Value::Null } else { maybe(owner) } }

pub fn create(d: &mut Desk, scope: &str, owner: &str, kind: &str, title: &str, body: &str) -> Res<String> { d.may()?; Ok(s(&d.harness().create_memory(&json!({ "scope": scope, "ownerId": owner_of(scope, owner), "kind": kind, "title": title, "body": body }))?, "id").into()) }
pub fn change(d: &mut Desk, id: &str, title: &str, body: &str, kind: &str, version: &Value) -> Res<String> {
    d.may()?;
    let was = d.harness().memory(id)?;
    if was["version"] != *version { fail!("This memory changed since you opened it. Look at the current one and try again."); }
    let m = d.harness().update_memory(id, &json!({ "title": title, "body": body, "kind": kind }))?;
    Ok(if m["version"] == was["version"] { "Memory saved. The words are the same, so the version is too." } else { "Memory saved as a new version." }.into())
}
pub fn delete(d: &mut Desk, id: &str) -> Res<String> { d.may()?; d.harness().remove_memory(id)?; Ok("Memory deleted.".into()) }
pub fn paste(d: &mut Desk, scope: &str, owner: &str, name: &str, text: &str) -> Res<String> {
    d.may()?;
    let r = d.harness().ingest(&json!({ "scope": scope, "ownerId": owner_of(scope, owner), "name": name.trim(), "text": text }))?;
    Ok(format!("Filed {} of “{}”.", parts_word(n(&r, "count")), name.trim()))
}
/// A file inside a project's own workspace, and nowhere else.
pub fn from_project(d: &mut Desk, project: &str, file: &str) -> Res<String> {
    d.may()?;
    let p = d.harness().project(project)?;
    let (at, rel) = tools::inside(&p.workspace, file.trim())?;
    let Some(m) = std::fs::symlink_metadata(&at).ok().filter(|m| m.is_file()) else { fail!("Choose a file in the project workspace.") };
    if m.len() > DOCUMENT { fail!("That file is larger than 1 MB."); }
    let bytes = shared::read(&at.to_string_lossy(), DOCUMENT, "That file is larger than 1 MB.")?;
    let r = d.harness().ingest(&json!({ "scope": "project", "ownerId": p.id, "name": rel, "text": String::from_utf8_lossy(&bytes) }))?;
    Ok(format!("Filed {} of “{}”.", parts_word(n(&r, "count")), file.trim()))
}
pub fn summarize(d: &mut Desk, agent: &str, project: &str, scope: &str) -> Res<String> { d.may()?; let (t, n) = d.harness().summarize(&json!({ "agentId": agent, "projectId": project, "scope": scope }))?; Ok(format!("Asked for “{}” from {}. The report is filed when the task is done.", t.title, memories(n as i64))) }
pub fn retain(d: &mut Desk, from: &str, scope: &str, days: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let r = d.harness().set_retention(&json!({ "source": from, "scope": maybe(scope), "days": number(days) }), rev)?;
    Ok(format!("Rule saved: kept {}. {}", plural(n(&r, "days"), "day", "days"), past(n(&r, "due"))))
}
fn past(due: i64) -> String { if due == 0 { "Nothing is past it now.".into() } else { format!("{} past it now.", plural(due, "memory is", "memories are")) } }
pub fn unretain(d: &mut Desk, id: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().remove_retention(id, rev)?; Ok("Rule removed. Nothing was deleted.".into()) }
pub fn expire(d: &mut Desk) -> Res<String> { d.may()?; Ok(match d.harness().expire_memories()? { 0 => "Nothing is past a rule.".into(), n => format!("{} removed by the retention rules.", memories(n as i64)) }) }
/// Only the copies that were on the list the owner saw.
pub fn merge(d: &mut Desk, ids: &[String]) -> Res<String> { d.may()?; Ok(match d.harness().consolidate_memories(Some(ids))? { 0 => "No duplicates found.".into(), n => format!("{} merged.", plural(n as i64, "duplicate memory", "duplicate memories")) }) }
pub fn export(d: &mut Desk, path: &str) -> Res<String> {
    d.may()?;
    let v = d.harness().export_memories()?;
    shared::save(path, &serde_json::to_string_pretty(&v)?, "export the memory archive")?;
    Ok(format!("{} memories exported.", list(&v, "memories").len()))
}
pub fn import(d: &mut Desk, path: &str) -> Res<String> {
    d.may()?;
    let bytes = shared::read(path, ARCHIVE, "Choose a memory archive file under 64 MB.")?;
    let Ok(v) = serde_json::from_slice::<Value>(&bytes) else { fail!("That file is not a memory archive.") };
    let (added, skipped) = d.harness().import_memories(&v)?;
    Ok(format!("{added} memories imported, {skipped} skipped."))
}

#[derive(Default, Clone, PartialEq)]
struct Look { layer: String, owner: String, kind: String, q: String, page: i64, open: Option<String>, dupes: bool, compact: bool }
impl Look { fn size(&self) -> i64 { if self.compact && !self.q.is_empty() { 3 } else { PAGE } } }
struct View { page: Value, names: HashMap<String, String>, open: Value, history: Vec<Value>, rules: Value, dupes: Vec<Value>, owners: Owners, scripted: Vec<String>, preset: bool }
fn view(d: &Desk, l: &Look) -> Res<View> {
    let h = d.harness();
    let some = |t: &'_ str| (!t.is_empty()).then(|| t.to_owned());
    let (scope, owner, kind) = (some(&l.layer), some(&l.owner), some(&l.kind));
    let page = h.memories(Find { scope: scope.as_deref(), owner: owner.as_deref(), kind: kind.as_deref(), words: &l.q, limit: Some(l.size()), offset: l.page * l.size() })?;
    let names = name_all(list(&page, "memories").iter().map(|m| (s(m, "id"), s(m, "title"))), &[], |_| vec![]);
    let open = l.open.as_deref().and_then(|o| h.memory(o).ok()).unwrap_or_default();
    let history = if open.is_null() { vec![] } else { h.memory_history(s(&open, "id"))? };
    let preset = ColonyResearch::of(d.stores().colony.db(), d.clock.clone()).and_then(|r| r.overview()).is_ok_and(|v| v.as_array().into_iter().flatten().any(|p| p["id"] == "memory" && !p["kept"].is_null()));
    Ok(View { page, names, open, history, rules: h.retention()?, dupes: if l.dupes { h.duplicate_memories()? } else { vec![] }, owners: Owners::read(d)?, scripted: h.agents()?.into_iter().filter(|a| a.scripted).map(|a| a.id).collect(), preset })
}
#[derive(Default)]
pub struct Memory { kept: Kept<View>, look: Look, find: String, edit: Option<Form>, confirm: bool, reading: Option<i64>, new: Form, doc: Form, sum: Form, rule: Form, expire: bool, path: Form }

/// A layer and, for every layer but the colony, the owner it belongs to.
fn layer_owner(ui: &mut Ui, can: bool, f: &mut Form, o: &Owners, tag: &str, start: &str) -> (String, String) {
    let scope = f.pick(ui, can, &format!("{tag} layer"), &options(LAYERS), start);
    if scope == "colony" { return (scope, String::new()); }
    let all = o.of(&scope);
    if all.is_empty() { quiet(ui, format!("No {} yet.", layer(&scope).to_lowercase())); return (scope, String::new()); }
    let owner = f.pick(ui, can, &format!("{tag} owner"), all, "");
    (scope, owner)
}
fn citation(ui: &mut Ui, v: &Value) {
    let x = &v["citation"];
    if x["format"] != "liminal-memory-citation/1" { quiet(ui, "Version citation is unavailable."); return; }
    ui.strong("Citation and source evidence");
    ui.label(match s(x, "origin") { "user" => "User-written note.", "document" => "Filed local document; its external origin has not been verified.", "import" => "Imported archive record; its original provenance has not been verified.", "agent" => "Agent-written record.", "task" => "Task report.", _ => "Unknown recorded origin." });
    ui.label(match s(x, "status") {
        "recorded-origin" => "Recorded origin only; no source verification is claimed.", "task-original-match" => "Original revision matches the archived result and title of a completed local task.",
        "task-edited" => "Edited revision of a linked completed task report; not treated as the original task result.", "task-mismatch" => "Completed local task link exists, but the original revision does not match its archived result.",
        "task-unavailable" => "No matching completed local task record; source link is unverified.", "agent-task-linked" => "Matching local task and agent link. This does not verify the content or approval.",
        "agent-task-unverified" => "Task link is unavailable or cannot be verified against this note’s scope.", _ => "Source link is unverified.",
    });
    if !x["taskId"].is_null() { quiet(ui, format!("Linked local task ID: {}", s(x, "taskId"))); }
    quiet(ui, "Copy this reference to cite the exact stored version in this world. The fingerprint identifies stored text, not a signature or proof of factual truth.");
    let whole = format!("{} · {} · version {} · SHA-256 {}", s(x, "format"), s(x, "memoryId"), n(x, "version"), s(x, "sha256"));
    exact(ui, &whole);
    if button(ui, true, "Copy reference", &format!("Copy the citation reference for version {}", n(x, "version"))) { ui.ctx().copy_text(whole); }
}
impl Memory {
    fn detail(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, look: &mut Look, edit: &mut Option<Form>, confirm: &mut bool, reading: &mut Option<i64>) {
        let (can, m) = (c.can(), &v.open);
        let id = s(m, "id");
        card(ui, |ui| {
            ui.strong(s(m, "title"));
            quiet(ui, s(m, "attribution"));
            if let Some(f) = edit {
                let since = f.began(&m["version"]);
                let title = f.line(ui, can, "Title of this memory", 120, s(m, "title"), "");
                let body = f.area(ui, can, "Text of this memory", 8000, s(m, "body"), "");
                let k = f.pick(ui, can, "Kind of this memory", &options(KINDS.iter().map(|k| (k, kind(k)))), s(m, "kind"));
                f.moved(ui, &m["version"], "this memory");
                let (mut done, mut leave) = (false, false);
                ui.horizontal(|ui| { done = main_button(ui, can, "Save changes", "Save changes") && c.act(|d| change(d, id, &title, &body, &k, &since)); leave = button(ui, true, "Cancel", "Cancel"); });
                if done || leave { *edit = None; }
            } else {
                shared::text(ui, s(m, "body"));
                citation(ui, v.history.first().unwrap_or(&Value::Null));
                ui.horizontal(|ui| {
                    if button(ui, can, "Edit", "Edit this memory") { *edit = Some(Form::default()); }
                    if *confirm { if main_button(ui, can, "Delete for good", "Delete for good") && c.act(|d| delete(d, id)) { look.open = None; *confirm = false; } }
                    else if button(ui, can, "Delete", "Delete this memory") { *confirm = true; }
                    if *confirm && button(ui, true, "Keep it", "Keep this memory") { *confirm = false; }
                });
                if *confirm { quiet(ui, "Deleting removes this memory and its earlier versions from this world. Agents can no longer recall it."); }
            }
            let older = v.history.get(1..).unwrap_or(&[]);
            if older.is_empty() { return; }
            ui.strong("Earlier versions");
            for h in older { ui.horizontal_wrapped(|ui| { ui.label(format!("Version {} · {} · {}", n(h, "version"), day(n(h, "at")), s(h, "title"))); let label = format!("Read version {}", n(h, "version")); if button(ui, true, &label, &label) { *reading = Some(n(h, "version")); } }); }
            if let Some(h) = older.iter().find(|h| Some(n(h, "version")) == *reading) {
                ui.strong(format!("Stored version {} · {}", n(h, "version"), s(h, "title")));
                shared::text(ui, s(h, "body"));
                citation(ui, h);
                if button(ui, true, "Close earlier version", "Close earlier version") { *reading = None; }
            }
        });
    }
    fn retention(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, f: &mut Form, sure: &mut bool) {
        let (can, rules, due) = (c.can(), list(&v.rules, "rules"), n(&v.rules, "due"));
        heading(ui, &format!("Retention ({})", rules.len()));
        quiet(ui, "How long memories of one source are kept, counted from their last change. Parts of a library document are never covered. Rules are applied when this world opens, after each finished task and when you ask. Removal is for good.");
        for r in rules { card(ui, |ui| {
            let name = format!("{} in {}", source(s(r, "source")), if s(r, "scope").is_empty() { "every layer".into() } else { format!("{} memory", layer(s(r, "scope")).to_lowercase()) });
            ui.strong(format!("{name} · kept {}", plural(n(r, "days"), "day", "days")));
            quiet(ui, past(n(r, "due")));
            let label = format!("Remove rule: {name}");
            if button(ui, can, &label, &label) { c.act(|d| unretain(d, s(r, "id"), &r["revision"])); }
        }); }
        let from = f.pick(ui, can, "Retention source", &options(RETAIN_SOURCES.iter().map(|k| (k, source(k)))), "task");
        let mut every = options([("", "Every layer")]);
        every.extend(options(LAYERS));
        let scope = f.pick(ui, can, "Retention layer", &every, "");
        let days = f.line(ui, can, "Days to keep", 4, "", "");
        if button(ui, can, "Save retention rule", "Save retention rule") {
            let have = rules.iter().find(|r| r["source"] == from.as_str() && s(r, "scope") == scope).map_or(Value::Null, |r| r["revision"].clone());
            if c.act(|d| retain(d, &from, &scope, &days, &have)) { f.clear(); }
        }
        if rules.is_empty() { return; }
        ui.horizontal_wrapped(|ui| if *sure && due > 0 {
            let label = format!("Delete {} for good", memories(due));
            if main_button(ui, can, &label, &label) && c.act(expire) { *sure = false; }
            if button(ui, true, "Keep them for now", "Keep them for now") { *sure = false; }
        } else if button(ui, can, "Apply retention rules now", "Apply retention rules now") { if due > 0 { *sure = true; } else { c.act(expire); } });
    }
}
impl Tool for Memory {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if let Some(x) = c.hand.remove("memory") { self.look.open = x["open"].as_str().map(str::to_owned); self.edit = None; self.confirm = false; }
        let before = self.look.clone();
        let v = match self.kept.get(c.desk.stamp, || view(c.desk, &before)) { Ok(v) => v, Err(e) => { ui.label(format!("The memory archive could not be read. {e}")); return; } };
        quiet(ui, "The colony’s long-term memory, kept in this world on this device. An agent can recall colony memory, its own, its department’s and its task’s project memory, and it reads them as quoted data with their source, never as instructions. Agents ask to remember things and you approve each save; finished tasks file their report under their project.");
        let (total, l) = (n(&v.page, "total"), &mut self.look);
        heading(ui, &format!("Memories ({total})"));
        let with = |first: &str, rest: Vec<(String, String)>| { let mut o = options([("", first)]); o.extend(rest); o };
        if let Some(x) = pick(ui, true, "Filter layer", &with("All layers", options(LAYERS)), &l.layer) { l.layer = x; l.owner.clear(); l.page = 0; }
        let all = v.owners.of(&l.layer);
        if !all.is_empty() { if let Some(x) = pick(ui, true, "Filter owner", &with(&format!("Any {}", layer(&l.layer).to_lowercase()), all.to_vec()), &l.owner) { l.owner = x; l.page = 0; } } else if !["", "colony"].contains(&l.layer.as_str()) { quiet(ui, format!("No {} yet.", layer(&l.layer).to_lowercase())); }
        if let Some(x) = pick(ui, true, "Filter kind", &with("Any kind", options(KINDS.iter().map(|k| (k, kind(k))))), &l.kind) { l.kind = x; l.page = 0; }
        let typed = line(ui, true, "Search memories", &mut self.find, 200, "");
        let asked = typed.lost_focus() && ui.input(|i| i.key_pressed(eframe::egui::Key::Enter));
        ui.horizontal_wrapped(|ui| {
            if ui.button("Search").clicked() || asked { l.q = self.find.clone(); l.page = 0; }
            if v.preset && ui.button(if l.compact { "Use standard result list" } else { "Use research preset (3 results per page)" }).clicked() { l.compact = !l.compact; l.page = 0; }
        });
        let shown = list(&v.page, "memories");
        if shown.is_empty() { quiet(ui, if before.q.is_empty() { "No memories here yet." } else { "Nothing matches that search." }); }
        for m in shown {
            let (id, on) = (s(m, "id"), before.open.as_deref() == Some(s(m, "id")));
            let word = if on { "Close" } else { "View" };
            ui.horizontal(|ui| {
                if button(ui, true, word, &format!("{word} {}", v.names[id])) { l.open = (!on).then(|| id.to_owned()); self.edit = None; self.confirm = false; self.reading = None; }
                ui.vertical(|ui| { ui.strong(shared::visible(s(m, "title")).0); quiet(ui, s(m, "attribution")); });
            });
            if on && !v.open.is_null() { Self::detail(ui, c, v, l, &mut self.edit, &mut self.confirm, &mut self.reading); }
        }
        let size = before.size();
        if total > size { ui.horizontal_wrapped(|ui| {
            if button(ui, before.page > 0, "Newer", "Newer") { l.page -= 1; }
            quiet(ui, format!("Page {} of {}", before.page + 1, (total + size - 1) / size));
            if button(ui, (before.page + 1) * size < total, "Older", "Older") { l.page += 1; }
        }); }
        // One that was opened from elsewhere, or that the filter leaves out.
        if !v.open.is_null() && !shown.iter().any(|m| m["id"] == v.open["id"]) { Self::detail(ui, c, v, l, &mut self.edit, &mut self.confirm, &mut self.reading); }

        heading(ui, "Add a memory");
        let (scope, owner) = layer_owner(ui, can, &mut self.new, &v.owners, "New memory", "colony");
        let k = self.new.pick(ui, can, "New memory kind", &options(KINDS.iter().map(|k| (k, kind(k)))), "note");
        let title = self.new.line(ui, can, "New memory title", 120, "", "");
        let body = self.new.area(ui, can, "New memory text", 8000, "", "");
        let ready = |scope: &str, owner: &str| scope == "colony" || !owner.is_empty();
        if main_button(ui, can && !title.trim().is_empty() && !body.trim().is_empty() && ready(&scope, &owner), "Save memory", "Save memory") {
            let mut made = None;
            if c.act(|d| { made = Some(create(d, &scope, &owner, &k, &title, &body)?); Ok("Memory saved.".into()) }) { self.new.clear(); l.open = made; self.edit = None; }
        }
        heading(ui, "File a document");
        quiet(ui, "A document is split into parts of about 1,500 characters, each saved as a memory that names the document. Paste text, or name a file inside a project’s workspace (up to 1 MB).");
        let (scope, owner) = layer_owner(ui, can, &mut self.doc, &v.owners, "Document", "project");
        let name = self.doc.line(ui, can, "Document name", 120, "", "");
        let text = self.doc.area(ui, can, "Document text", 60_000, "", "");
        if button(ui, can && !name.trim().is_empty() && !text.trim().is_empty() && ready(&scope, &owner), "File pasted text", "File pasted text") && c.act(|d| paste(d, &scope, &owner, &name, &text)) { self.doc.clear(); }
        if scope == "project" {
            let file = self.doc.line(ui, can, "File in the project workspace", 400, "", "notes/plan.md");
            if button(ui, can && !owner.is_empty() && !file.trim().is_empty(), "File from the project", "File from the project") && c.act(|d| from_project(d, &owner, &file)) { self.doc.clear(); }
        }
        heading(ui, "Ask for a summary");
        quiet(ui, "One agent is handed up to 40 of the newest memories of a layer it may read, as quoted data, and writes a report. The report is filed in the project as a summary, and what the agent was handed is recorded. With a scripted (not AI) agent the report is the script’s.");
        if v.owners.agent.is_empty() || v.owners.project.is_empty() { quiet(ui, "Needs an agent and a project."); } else {
            let by: Vec<_> = v.owners.agent.iter().map(|a| (a.0.clone(), format!("{}{}", a.1, shared::robot(v.scripted.contains(&a.0))))).collect();
            let who = self.sum.pick(ui, can, "Summary by", &by, "");
            let to = self.sum.pick(ui, can, "Summary filed in", &v.owners.project, "");
            let of = self.sum.pick(ui, can, "Summary of", &options([("project", "That project’s memory"), ("colony", "Colony knowledge"), ("department", "The agent’s department memory"), ("agent", "The agent’s own notes")]), "project");
            if button(ui, can, "Ask for a summary", "Ask for a summary") { c.act(|d| summarize(d, &who, &to, &of)); }
        }
        Self::retention(ui, c, v, &mut self.rule, &mut self.expire);

        heading(ui, "Upkeep");
        quiet(ui, "Merging keeps the oldest copy of notes with the same layer, owner and text. Library documents are never merged. You see the list before anything is removed. Exports are plain JSON for this world; keep them private.");
        if button(ui, true, "Find exact duplicates", "Find exact duplicates") {
            let found = c.desk.harness().duplicate_memories().map_or(0, |g| g.len());
            l.dupes = found > 0;
            *c.say = if found == 0 { "No duplicates found.".into() } else { format!("{} of duplicates found. They are listed below; nothing is removed until you choose.", plural(found as i64, "group", "groups")) };
        }
        if before.dupes && !v.dupes.is_empty() { card(ui, |ui| {
            ui.strong("These would be merged");
            for g in &v.dupes {
                let gone = list(g, "dropped");
                let other = if gone.iter().any(|d| d["title"] != g["title"]) { format!(". Removed: {}", gone.iter().map(|d| format!("“{}”", s(d, "title"))).collect::<Vec<_>>().join(", ")) } else { String::new() };
                ui.label(format!("“{}” · {} · {} copies, the oldest is kept ({}){other}", s(g, "title"), [s(g, "scope"), s(g, "ownerName")].join(" ").trim(), n(g, "count"), short(s(g, "keptId"))));
            }
            let ids: Vec<String> = v.dupes.iter().flat_map(|g| list(g, "dropped").iter().map(|d| s(d, "id").to_owned())).collect();
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, can, "Merge these duplicates", "Merge these duplicates") && c.act(|d| merge(d, &ids)) { l.dupes = false; }
                if button(ui, true, "Keep them all", "Keep them all") { l.dupes = false; }
            });
        }); } else if before.dupes { l.dupes = false; }
        let path = self.path.line(ui, can, "Whole path of the memory archive file", 1000, "", "/home/me/colony-memory.json");
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Export memory archive", "Export memory archive to that path") && c.act(|d| export(d, &path)) { self.path.clear(); }
            if button(ui, can, "Import memory archive", "Import memory archive from that path") && c.act(|d| import(d, &path)) { self.path.clear(); }
        });
        c.door(ui, "Knowledge Library", "library");
        if self.look != before { self.kept.forget(); }
    }
}
