//! Web Studio: websites as folders of files in a project. Nothing here publishes or uploads: a page is
//! checked by named static rules, and your approval is for exactly the files as they are.
//! Counterpart of `src/ui/sites-panel.mjs`.
//!
//! Left out: pictures of the pages. They are drawn by a hidden browser window, and this edition has no web
//! view, so the page says so and offers no button for one. Pictures that came with a profile are listed.
//! An approval never asked for a picture; it asks for a check of exactly these files, here as there.
use super::parts::*;
use super::shared::{self, robot};
use super::{Ctx, Tool};
use crate::session::{self, Desk};
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_harness::index::Agent;
use std::collections::{HashMap, HashSet};

const FIXED: [&str; 11] = ["new site", "Start a site", "New site project", "New site name", "New site folder", "New site brief", "Save new site", "Approval Office", "Engineering Lab", "Campaign Desk", "Read the files again"];
fn forms(n: &str) -> Vec<String> {
    let mut v: Vec<String> = ["Open", "Close", "Check the pages of", "Agent to write", "Request for the pages of", "Ask for the pages of", "Ask an agent to write", "Add starter pages to", "Reason to send back", "Name of", "Brief of", "Change", "Save", "Remove the record of", "Keep", "Folder for the copy of", "Files left out of"].iter().map(|w| format!("{w} {n}")).collect();
    v.extend([format!("Send {n} for review"), format!("Approve {n} as these files"), format!("Send {n} back to draft"), format!("Copy {n} to a folder"), format!("Leave {n} as it is"), format!("Remove the record of {n} for good")]);
    v
}
fn state(k: &str) -> &str { match k { "draft" => "Draft", "review" => "In review", "approved" => "Approved", k => k } }
fn group(k: &str) -> &str { match k { "accessibility" => "Accessibility", "seo" => "Search", "safety" => "Loads and scripts", k => k } }
fn of(n: i64, one: &str, many: &str) -> String { plural(n, one, many) }
fn size(b: i64) -> String { if b < 1024 { format!("{b} bytes") } else if b < 1_048_576 { format!("{:.1} KB", b as f64 / 1024.0) } else { format!("{:.1} MB", b as f64 / 1_048_576.0) } }
fn who(t: &Value) -> String { format!("{}{}", t["agentName"].as_str().unwrap_or("An agent"), robot(t["scripted"] == true)) }

// What the page does

pub fn create(d: &mut Desk, x: &Value) -> Res<(String, String)> { d.may()?; let y = d.harness().create_site(x)?; Ok((s(&y, "id").into(), format!("Started “{}”. Its files go in {}/.", s(&y, "name"), s(&y, "folder")))) }
pub fn change(d: &mut Desk, id: &str, name: &str, brief: &str, rev: &Value) -> Res<String> { d.may()?; let y = d.harness().update_site(&id.into(), &json!({ "name": name, "brief": brief }), rev)?; Ok(if y["revision"] == *rev { "Nothing changed." } else { "Saved." }.into()) }
pub fn remove(d: &mut Desk, id: &str, folder: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let n = d.harness().remove_site(&id.into(), rev)? as i64;
    Ok(format!("Record removed. The files in {folder}/ were left where they are.{}", if n > 0 { format!(" {} cancelled.", of(n, "task that was working on it was", "tasks that were working on it were")) } else { String::new() }))
}
pub fn starter(d: &mut Desk, id: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let y = d.harness().add_site_starter(&id.into(), rev)?;
    let names = |k: &str| list(&y, k).iter().map(word).collect::<Vec<_>>().join(", ");
    Ok(format!("{}{}", if list(&y, "written").is_empty() { "Nothing was written.".into() } else { format!("Starter pages written: {}. Every word in them is a placeholder.", names("written")) }, if list(&y, "kept").is_empty() { String::new() } else { format!(" Already there and left alone: {}.", names("kept")) }))
}
pub fn check(d: &mut Desk, id: &str) -> Res<String> { d.may()?; let y = d.harness().check_site(&id.into())?; Ok(format!("Checked: {}.", of(n(&y["check"], "findings"), "finding", "findings"))) }
pub fn ask(d: &mut Desk, id: &str, agent: &str, what: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let h = d.harness().ask_site_page(&id.into(), &json!({ "agentId": agent, "ask": what }), rev)?["handed"].clone();
    // A brief longer than a task's goal holds is handed in part, and the owner is told how much.
    let less = if n(&h, "brief") < n(&h, "briefOf") { format!(" The brief is longer than a task’s goal holds: the agent was handed its first {} of {} characters, and no brand notes.", n(&h, "brief"), n(&h, "briefOf")) }
        else if n(&h, "notes") < n(&h, "notesOf") { format!(" To hand the brief over whole, {} of {} handed with it.", n(&h, "notes"), of(n(&h, "notesOf"), "brand note was", "brand notes were")) } else { String::new() };
    Ok(format!("Asked. Each file the agent writes waits in the Approval Office.{less}"))
}
/// `sha` is the hash that was on the screen: other files than those are refused by the store.
pub fn submit(d: &mut Desk, id: &str, sha: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().submit_site(&id.into(), &json!({ "sha": sha }), rev)?; Ok("In review, for the files as they are now.".into()) }
pub fn approve(d: &mut Desk, id: &str, sha: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().approve_site(&id.into(), &json!({ "sha": sha }), rev)?; Ok("Approved, for exactly these files. Nothing was published or copied.".into()) }
pub fn send_back(d: &mut Desk, id: &str, why: Option<&str>, rev: &Value) -> Res<String> {
    d.may()?;
    d.harness().send_site_back(&id.into(), &why.map_or(json!({}), |w| json!({ "note": w })), rev)?;
    Ok(if why.is_some() { "A draft again." } else { "A draft again. The approval has ended." }.into())
}
pub fn copy(d: &mut Desk, id: &str, to: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let to = session::new_outside(&d.root, to)?;
    let r = d.harness().export_site(&id.into(), &to.to_string_lossy().into_owned().into(), rev)?;
    Ok(format!("Copied {} to the folder you named. The copy was read back and matches the approved files. Nothing was uploaded.", of(n(&r, "files"), "file", "files")))
}

struct View { all: Vec<Value>, names: HashMap<String, String>, open: Value, /** Where its files are on this computer. */ place: String, agents: Vec<Agent>, projects: Vec<(String, String)>, routes: Vec<Value>, says: String }
fn view(d: &Desk, open: Option<&str>) -> Res<View> {
    let h = d.harness();
    let all = h.sites()?;
    let names = name_all(all.iter().map(|x| (s(x, "id"), s(x, "name"))), &FIXED, forms);
    let open = open.and_then(|o| h.site(&o.into()).ok()).unwrap_or_default();
    let place = h.project(s(&open, "projectId")).map_or(String::new(), |p| s(&open, "folder").split('/').fold(p.workspace, |p, x| p.join(x)).display().to_string());
    Ok(View { all, names, open, place, agents: h.agents()?, projects: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect(), routes: h.routes()?, says: s(&h.site_rules(), "says").into() })
}

#[derive(Default)]
pub struct Sites { kept: Kept<View>, open: Option<String>, edit: bool, confirm: bool, forms: HashMap<String, Form>, words: Form, new: Form }
impl Sites {
    fn show(&mut self, id: Option<String>) { self.open = id; self.edit = false; self.confirm = false; self.words.clear(); self.kept.forget(); }
    fn files(ui: &mut Ui, c: &Ctx<'_>, v: &View, name: &str) {
        let (x, now) = (&v.open, &v.open["now"]);
        ui.strong("The files now");
        if let Some(p) = now["problem"].as_str() { ui.label(p); }
        else {
            let pages: Vec<String> = list(now, "pages").iter().map(|p| shared::visible(&word(p)).0).collect();
            ui.label(format!("{}, {}. Pages: {}.", of(list(now, "files").len() as i64, "file", "files"), size(n(now, "bytes")), if pages.is_empty() { "none yet (a page is a file that ends in .html)".into() } else { pages.join(", ") }));
            quiet(ui, "Hash of these files:");
            exact(ui, s(now, "sha"));
            let out = list(now, "skipped");
            if !out.is_empty() { fold(ui, ("skipped", s(x, "id")), format!("Files left out of {name} ({})", out.len()), true, |ui| for k in out { quiet(ui, format!("Not part of the site: {} ({}).", shared::visible(s(k, "rel")).0, s(k, "why"))); }); }
        }
        quiet(ui, format!("They are in {}", v.place));
        if x["state"] == "approved" { ui.label(if x["approvalHolds"] == true { format!("Approved {}, for these files.", when(&c.desk.clock, n(x, "approvedAt"))) } else { "The files changed after the approval, so these files are not approved. Send the site back to draft and approve them as they are.".into() }); }
    }
    fn checks(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str) {
        let (x, now, k) = (&v.open, &v.open["now"], &v.open["check"]);
        ui.strong("Checks");
        if k.is_null() { quiet(ui, "Not checked yet."); }
        else {
            let current = k["current"] == true;
            ui.label(format!("Checked {} with rules version {}: {} in {}.{}", when(&c.desk.clock, n(k, "at")), n(k, "rulesVersion"), of(n(k, "findings"), "finding", "findings"), of(list(k, "pages").len() as i64, "file", "files"), if current { "" } else { " That was for other files: check again." }));
            // Two files that differ only in letter case are heard the same, so each has a name of its own.
            let heard = name_all(list(k, "pages").iter().map(|p| (s(p, "page"), s(p, "page"))), &[], |_| vec![]);
            for p in list(k, "pages") {
                let (found, more, file) = (list(p, "findings"), n(p, "more"), shared::visible(s(p, "page")).0);
                let (total, page, passed) = (of(found.len() as i64 + more, "finding", "findings"), matches!(s(p, "kind"), "" | "page"), list(p, "passed").len() as i64);
                // What a page too long to read whole could not be judged by is said in its line, not behind a fold:
                // a rule that could fail in the part not read has not passed.
                ui.label(format!("{file}{}: {total}{}.", match s(p, "kind") { _ if page => String::new(), "stylesheet" => " (stylesheet, read for what it loads or runs)".into(), "image" => " (SVG image, read for what it loads or runs)".into(), o => format!(" ({o}, read for what it loads or runs)") },
                    if !page { String::new() } else if p["cut"] == true { format!(". Not read whole: {} could not be judged, {passed} with none", of(list(p, "notRead").len() as i64, "rule", "rules")) } else { format!(", {} with none", of(passed, "rule", "rules")) }));
                if found.is_empty() && more == 0 && list(p, "limits").is_empty() { continue; }
                fold(ui, ("findings", s(x, "id"), s(p, "page")), format!("Findings of {name}, {}", heard[s(p, "page")]), current, |ui| {
                    for f in found { ui.label(shared::visible(&format!("Line {} · {} · {}: {}", n(f, "line"), group(s(f, "group")), s(f, "rule"), s(f, "text"))).0); }
                    if more > 0 { ui.label(format!("And {more} more that are not listed.")); }
                    for l in list(p, "limits") { ui.label(word(l)); }
                });
            }
        }
        let label = format!("Check the pages of {name}");
        if now["problem"].is_null() && !list(now, "pages").is_empty() && button(ui, c.can(), &label, &label) { c.act(|d| check(d, s(x, "id"))); }
        ui.strong("Pictures");
        quiet(ui, "This edition makes no pictures of pages: they need a browser window, and this one has none. An approval never asked for a picture; it asks for a check of exactly these files. Look at the pages yourself before you approve them: open their files in your own browser, which does run their scripts and load what they link to, unless you turn that off.");
        for p in list(x, "previews") { quiet(ui, format!("{} at {} wide was drawn in the desktop edition {}{}{}. It is kept, and shown there.", shared::visible(s(p, "page")).0, n(p, "width"), when(&c.desk.clock, n(p, "at")), if p["current"] == true { ", of these files" } else { ", of other files" }, if p["blank"] == true { ", one colour only" } else { "" })); }
    }
    fn asking(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str, f: &mut Form) {
        let (can, x) = (c.can(), &v.open);
        let t = &x["task"];
        if !t.is_null() { quiet(ui, format!("Page task: {}, {}.{}", who(t), s(t, "status"), if t["open"] == true { " Each file it writes waits in the Approval Office." } else { "" })); }
        if x["state"] != "draft" || t["open"] == true || v.agents.is_empty() { return; }
        fold(ui, ("ask", s(x, "id")), format!("Ask an agent to write {name}"), false, |ui| {
            quiet(ui, format!("A real task in the site’s project. The agent is handed the brief and your three newest active brand notes from headquarters, each shortened if it is long, as quoted data, and writes files into {}/. Each write waits for your approval, and the agent needs autonomy level 2 to write at all.", s(x, "folder")));
            let agent = f.pick(ui, can, &format!("Agent to write {name}"), &options(v.agents.iter().map(|a| (&a.id, shared::agent_word(&a.name, a.scripted, shared::off(&v.routes, &a.id))))), "");
            let what = f.line(ui, can, &format!("Request for the pages of {name}"), 1000, "", "what the pages should say and hold");
            let goes = shared::goes_word(shared::off(&v.routes, &agent), "the brief, your brand notes, what you ask for and the files it reads");
            if !goes.is_empty() { ui.label(goes); }
            let label = format!("Ask for the pages of {name}");
            if main_button(ui, can, &label, &label) && c.act(|d| ask(d, s(x, "id"), &agent, &what, &x["revision"])) { f.clear(); }
        });
    }
    /// Answers true when the site was closed or removed.
    fn site(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str) -> bool {
        let (can, x, now, rev) = (c.can(), &v.open, &v.open["now"], &v.open["revision"]);
        let (id, sha, st) = (s(x, "id"), s(now, "sha"), s(x, "state"));
        if !s(x, "brief").is_empty() { quiet(ui, "Brief:"); shared::text(ui, s(x, "brief")); }
        if !s(x, "note").is_empty() { ui.label(format!("Sent back: {}", s(x, "note"))); }
        Self::files(ui, c, v, name);
        if button(ui, true, "Read the files again", "Read the files again") { c.desk.touched(); }
        Self::checks(ui, c, v, name);
        let f = self.forms.entry(id.into()).or_default();
        Self::asking(ui, c, v, name, f);
        if self.edit { card(ui, |ui| {
            let since = self.words.began(rev);
            let called = self.words.line(ui, can, &format!("Name of {name}"), 120, s(x, "name"), "");
            let brief = self.words.area(ui, can, &format!("Brief of {name}"), 4000, s(x, "brief"), "");
            self.words.moved(ui, rev, name);
            ui.horizontal_wrapped(|ui| {
                let label = format!("Save {name}");
                if main_button(ui, can, &label, &label) && c.act(|d| change(d, id, &called, &brief, &since)) { self.edit = false; self.words.clear(); }
                let label = format!("Leave {name} as it is");
                if button(ui, true, &label, &label) { self.edit = false; self.words.clear(); }
            });
        }); }
        else {
            let (ready, checked, busy) = (!sha.is_empty() && !list(now, "pages").is_empty(), now["checked"] == true, x["task"]["open"] == true);
            if st == "draft" {
                // Offered when the store would take it: these files were checked, and no agent is still writing.
                if ready && (busy || !checked) { quiet(ui, if busy { "An agent is still working on this site. It can be sent for review when that task has ended." } else { "Check the pages before sending them for review: the files as they are now have not been checked." }); }
                ui.horizontal_wrapped(|ui| {
                    let label = format!("Add starter pages to {name}");
                    if button(ui, can, &label, &label) { c.act(|d| starter(d, id, rev)); }
                    let label = format!("Send {name} for review");
                    if ready && checked && !busy && button(ui, can, &label, &label) { c.act(|d| submit(d, id, sha, rev)); }
                });
            }
            if st == "review" {
                if ready && !checked { quiet(ui, "The files changed since they were checked. Check them again; then they can be approved."); }
                let why = f.line(ui, can, &format!("Reason to send back {name}"), 300, "", "what to change");
                ui.horizontal_wrapped(|ui| {
                    let label = format!("Approve {name} as these files");
                    if ready && checked && main_button(ui, can, &label, &label) { c.act(|d| approve(d, id, sha, rev)); }
                    let label = format!("Send {name} back to draft");
                    if button(ui, can, &label, &label) && c.act(|d| send_back(d, id, Some(&why), rev)) { f.clear(); }
                });
            }
            if st == "approved" {
                if x["approvalHolds"] == true {
                    let to = f.line(ui, can, &format!("Folder for the copy of {name}"), 1000, "", "/home/you/my-site, new or empty");
                    let label = format!("Copy {name} to a folder");
                    if main_button(ui, can && !to.trim().is_empty(), &label, &label) && c.act(|d| copy(d, id, &to, rev)) { f.clear(); }
                }
                let label = format!("Send {name} back to draft");
                if button(ui, can, &label, &label) { c.act(|d| send_back(d, id, None, rev)); }
            }
            let label = format!("Change {name}");
            if button(ui, can, &label, &label) { self.edit = true; self.confirm = false; }
        }
        quiet(ui, "Hosting: not built. A copy of an approved site to a folder on this computer is the only thing that leaves the workspace.");
        let mut gone = false;
        ui.horizontal_wrapped(|ui| {
            let label = format!("Close {name}");
            gone |= button(ui, true, &label, &label);
            if self.confirm {
                let label = format!("Remove the record of {name} for good");
                gone |= button(ui, can, &label, &label) && c.act(|d| remove(d, id, s(x, "folder"), rev));
                let label = format!("Keep {name}");
                if button(ui, true, &label, &label) { self.confirm = false; }
            } else { let label = format!("Remove the record of {name}"); if button(ui, can, &label, &label) { self.confirm = true; self.edit = false; } }
        });
        gone
    }
}
impl Tool for Sites {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let (can, open) = (c.can(), self.open.clone());
        let mut kept = std::mem::take(&mut self.kept);
        let v = match kept.get(c.desk.stamp, || view(c.desk, open.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("The sites could not be read. {e}")); return; } };
        // What was typed for a site goes when its record goes.
        let live: HashSet<&str> = v.all.iter().map(|x| s(x, "id")).collect();
        self.forms.retain(|k, _| live.contains(k.as_str()));
        ui.label("A website here is a folder of files in a project. An agent writes the pages as a real task, and every file it writes waits for your approval. Nothing here publishes or uploads: the app has no hosting.");
        quiet(ui, format!("Your approval is for exactly the files as they are now, known by one hash over every file. A file that changes afterwards ends it. {}", v.says));
        heading(ui, &format!("Sites ({})", v.all.len()));
        if v.all.is_empty() { quiet(ui, "None yet. Start one below."); }
        let (mut to, mut stay) = (None, true);
        for x in &v.all { card(ui, |ui| {
            let (id, name) = (s(x, "id"), v.names[s(x, "id")].as_str());
            let shown = open.as_deref() == Some(id) && !v.open.is_null();
            ui.strong(s(x, "name"));
            // A row knows what the record says. Whether an approval still holds takes a read of the files, which opening the site does.
            let word = if x["state"] != "approved" { state(s(x, "state")) } else if !shown { "Approved (open it to see whether the files are still the approved ones)" } else if v.open["approvalHolds"] == true { "Approved" } else { "Approved for other files: these files changed since" };
            quiet(ui, [word.to_owned(), x["projectName"].as_str().map_or(String::new(), |p| format!("project {p}")), format!("folder {}/", s(x, "folder")), if x["task"]["open"] == true { format!("{} is working on it", who(&x["task"])) } else { String::new() }].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · "));
            if shown { if self.site(ui, c, v, name) { stay = false; } return; }
            let label = format!("Open {name}");
            if button(ui, true, &label, &label) { to = Some(id.to_owned()); }
        }); }
        fold(ui, "add site", "Start a site", v.all.is_empty(), |ui| {
            if v.projects.is_empty() { quiet(ui, "A site is a folder in a project’s workspace. Create a project first."); return; }
            let f = &mut self.new;
            let project = f.pick(ui, can, "New site project", &v.projects, "");
            let name = f.line(ui, can, "New site name", 120, "", "");
            let folder = f.line(ui, can, "New site folder", 180, "site", "a folder in the project’s workspace");
            let brief = f.area(ui, can, "New site brief", 4000, "", "what the site is for and what it must say");
            if main_button(ui, can, "Save new site", "Save new site") && c.act(|d| { let (id, said) = create(d, &json!({ "projectId": project, "name": name, "folder": folder, "brief": brief }))?; to = Some(id); Ok(said) }) { f.clear(); }
        });
        ui.horizontal_wrapped(|ui| for (label, id) in [("Approval Office", "approvals"), ("Engineering Lab", "lab"), ("Campaign Desk", "campaigns")] { c.door(ui, label, id); });
        if to.is_some() || !stay { self.show(to); } else { self.kept = kept; }
    }
}
