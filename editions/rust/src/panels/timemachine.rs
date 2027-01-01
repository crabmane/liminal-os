//! Time Machine: this world's backups as an archive, the schedule, and bringing things back. A
//! passphrase typed here stays in these fields and this run of the app; the list never holds one.
//! Counterpart of `src/ui/time-machine-panel.mjs`.
use super::parts::*;
use super::shared;
use super::{Ctx, Tool};
use crate::keep::{self, Ask, OUTSIDE};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{json, Res, Value};
use liminal_core::{backup::FILES_NOTE, time_machine::NOTE};
use std::collections::BTreeSet;

fn size(n: f64) -> String { if n >= 1_073_741_824.0 { format!("{:.1} GB", n / 1_073_741_824.0) } else if n >= 1_048_576.0 { format!("{:.1} MB", n / 1_048_576.0) } else { format!("{} KB", (n / 1024.0).ceil().max(1.0)) } }
fn many(n: i64, one: &str) -> String { plural(n, one, &format!("{one}s")) }
fn bytes(v: &Value) -> String { size(v["bytes"].as_f64().unwrap_or(0.0)) }
/// What was left out of a backup: how many things, and those that have a name.
fn left(l: &Value) -> (i64, Vec<String>) {
    let line = |k: &str, why: &str| list(l, k).iter().map(|f| format!("{}: {} ({why})", s(f, "project"), shared::visible(s(f, "path")).0)).collect::<Vec<_>>();
    let len = |k: &str| list(l, k).len() as i64;
    (n(l, "links") + n(l, "repositories") + n(l, "names") + len("tooBig") + len("changed") + len("unreadable"), [line("tooBig", "too large"), line("changed", "changed while read"), line("unreadable", "could not be read"), line("named", "name cannot be restored")].concat())
}
/// What a finished piece of work is called, where a sentence says it all.
fn sentence(v: &Value) -> String {
    match s(v, "kind") {
        "made" => "Backup made and verified.".into(),
        "checked" => if v["ok"] == true { "Checked: every part is whole.".into() } else { format!("{}{}", if v["ok"].is_null() { "Not checked: " } else { "CHECK FAILED: " }, s(v, "why")) },
        "world" => format!("Brought back as the world “{}”, paused. This world is unchanged. Open it in the World Directory.", s(v, "label")),
        "memories" => format!("{} taken in, {} already here or without an owner here.", plural(n(v, "added"), "memory", "memories"), n(v, "skipped")),
        "flows" => { let all: Vec<String> = list(v, "added").iter().map(word).collect(); format!("Brought in switched off: {}.{}", if all.is_empty() { "none".into() } else { all.join(", ") }, list(v, "failed").iter().map(|f| format!(" {}: {}", s(f, "name"), s(f, "why"))).collect::<String>()) }
        "brought" => {
            let (safety, kept, refused) = (match s(v, "sealedWith") { "remembered" => " It is sealed with the passphrase remembered for this run.", "opened" => " It is sealed with the passphrase of the opened backup.", "none" => " It is not sealed.", _ => "" }, &v["kept"], list(v, "refused"));
            format!("Brought back: {} written into {}.{}{}{}", many(n(v, "written"), "file"), s(v, "project"), if v["safety"].is_null() { String::new() } else { format!(" A safety backup was made first.{safety}") },
                if n(kept, "count") > 0 { format!(" Kept, not in the backup: {}.", list(kept, "names").iter().map(word).collect::<Vec<_>>().join(", ")) } else { String::new() },
                if refused.is_empty() { String::new() } else { format!(" Not written: {}.", refused.iter().map(|x| format!("{} ({})", s(x, "path"), s(x, "why"))).collect::<Vec<_>>().join(", ")) })
        }
        _ => String::new(),
    }
}

#[derive(Default)]
pub struct Machine { kept: Kept<Value>, ask: Ask, show: bool, gb: Form, second: String, path: String, picked: Option<String>, pass: String, made: Option<Value>, said: String, look: Option<Value>, compared: Option<Value>, flows: Option<Vec<Value>>, flow_review: Option<String>, chosen: BTreeSet<String>, file: std::collections::HashMap<String, String>, name: String }
fn secret(ui: &mut Ui, can: bool, label: &str, text: &mut String, show: bool) {
    let name = ui.label(label);
    ui.scope(|ui| { ui.visuals_mut().widgets.inactive.bg_stroke = egui::Stroke::new(1.0, crate::theme::shade(0x6f678f)); ui.add_enabled(can, egui::TextEdit::singleline(text).password(!show).char_limit(500).desired_width(f32::INFINITY)).labelled_by(name.id); });
}
impl Machine {
    fn pick(&mut self, file: Option<String>) { (self.picked, self.look, self.compared, self.flows) = (file, None, None, None); self.pass.clear(); self.said.clear(); self.chosen.clear(); self.flow_review = None; }
    /// Begins a piece of work; what it comes to is said when it is over.
    fn go(c: &mut Ctx<'_>, words: &str, work: impl FnOnce(&mut Desk) -> Res<()>) -> bool { c.act(|d| work(d).map(|()| words.into())) }
    fn hear(&mut self, c: &mut Ctx<'_>) {
        let Some(r) = keep::done(c.desk) else { return };
        self.kept.forget();
        let v = match r { Ok(v) => v, Err(e) => { self.said = e.0.clone(); *c.say = e.0; return; } };
        let said = sentence(&v);
        if !said.is_empty() { self.said = said.clone(); *c.say = said; }
        match s(&v, "kind") {
            "made" => { self.ask.pass.clear(); self.ask.again.clear(); self.ask.label.clear(); self.made = Some(v); }
            "look" => { *c.say = "The backup was read.".into(); self.look = Some(v); self.compared = None; }
            "brought" => { self.look = Some(v["look"].clone()).filter(Value::is_object); self.compared = None; }
            "compared" => { *c.say = "Compared.".into(); self.compared = Some(v); }
            "workflows" if self.picked.as_deref() == Some(s(&v, "file")) => { *c.say = "Its workflows are listed below.".into(); self.flows = Some(list(&v, "list").to_vec()); self.flow_review = v["review"].as_str().map(str::to_owned); self.chosen.clear(); }
            "world" => self.name.clear(),
            _ => {}
        }
    }
}
impl Tool for Machine {
    fn left(&mut self) { self.pick(None); }
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        self.hear(c);
        let run = keep::working(c.desk);
        if run.is_some() { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        let can = c.can() && run.is_none();
        let v = match self.kept.get(c.desk.stamp, || keep::state(c.desk)) { Ok(v) => v.clone(), Err(e) => { ui.label(format!("The backups of this world could not be read. {e}")); return; } };
        ui.label(NOTE);
        quiet(ui, FILES_NOTE);

        heading(ui, "Back up now");
        quiet(ui, if cfg!(any(target_os = "linux", target_os = "macos")) {
            "Before writing the primary backup, Time Machine checks available space on its destination filesystem and leaves 200 MB free in the estimate."
        } else {
            "Free-space measurement is not available on this platform. Backup size limits still apply."
        });
        line(ui, can, "Label for the new backup (optional)", &mut self.ask.label, 60, "");
        ui.add_enabled(can, egui::Checkbox::new(&mut self.ask.sealed, "Seal with a passphrase"));
        if self.ask.sealed || !self.ask.pass.is_empty() {
            secret(ui, can, "Passphrase for the new backup", &mut self.ask.pass, self.show);
            secret(ui, can, "Passphrase again", &mut self.ask.again, self.show);
            ui.checkbox(&mut self.show, "Show what is typed");
            ui.add_enabled(can, egui::Checkbox::new(&mut self.ask.remember, "Remember until the app closes"));
        }
        quiet(ui, "A passphrase has 12 characters or more. If you lose it, nobody can open the backup. This app cannot help. It is never saved; scheduled sealed backups need it remembered.");
        if v["remembered"] == true { ui.horizontal_wrapped(|ui| { ui.label("A passphrase is remembered for this run."); if ui.button("Forget the passphrase").clicked() { keep::forget(c.desk); self.kept.forget(); *c.say = "Forgotten.".into(); } }); }
        if main_button(ui, can, "Back up now", "Back up now") { let x = self.ask.clone(); Self::go(c, "Backing up…", |d| keep::make(d, &x)); }
        if let Some(p) = run { ui.horizontal_wrapped(|ui| {
            ui.label(if p.second { "Made. Copying it to the second folder and reading it back…".into() } else if p.total > 0 { format!("Backing up: {} of {}.", size(p.bytes as f64), size(p.total as f64)) } else { "At work.".into() });
            if !p.second && ui.button("Cancel").clicked() { keep::cancel(c.desk); }
        }); }
        if let Some(m) = &self.made { card(ui, |ui| {
            let (count, names) = left(&m["left"]);
            ui.label(format!("Made: {}, {}. Left out: {count}.", bytes(m), many(n(m, "files"), "file")));
            if !m["second"].is_null() { ui.label(if m["second"]["ok"] == true { "The copy in the second folder was read back and matches.".into() } else { format!("The second copy FAILED: {}. The first copy is kept.", s(&m["second"], "why")) }); }
            if !list(m, "removed").is_empty() { quiet(ui, format!("Removed by rotation: {}", list(m, "removed").iter().map(word).collect::<Vec<_>>().join(", "))); }
            if count > 0 { fold(ui, "left", "What was left out", false, |ui| { ui.label(format!("{} and {} are never copied.", many(n(&m["left"], "links"), "link"), many(n(&m["left"], "repositories"), "Git folder"))); for x in names { ui.label(format!("• {x}")); } }); }
        }); }

        heading(ui, "Schedule and room");
        let st = &v["settings"];
        if st["damaged"] == true { ui.label("The settings file is damaged and is left as it is, so nothing runs by itself."); }
        let can_set = can && st["damaged"] != true;
        if let Some(x) = pick(ui, can_set, "How often to back up", &options([("off", "Off"), ("day", "Every day"), ("week", "Every week")]), s(st, "every")) { c.act(|d| keep::settings(d, &json!({ "every": x }))); }
        if let Some(x) = pick(ui, can_set, "Scheduled backup with no passphrase", &options([("open", "Make it unsealed"), ("skip", "Skip it")]), s(st, "unsealed")) { c.act(|d| keep::settings(d, &json!({ "unsealed": x }))); }
        let gb = self.gb.line(ui, can_set, "Most space for backups in gigabytes", 6, &word(&st["limitGB"]), "");
        if button(ui, can_set, "Save the limit", "Save the limit") && c.act(|d| keep::settings(d, &json!({ "limitGB": number(&gb) }))) { self.gb.clear(); }
        quiet(ui, "Schedules run only while the app is open, for the world on screen; a missed one runs once, five minutes after start. The backup the desktop edition makes before an app update has not been moved here.");
        quiet(ui, "Kept: the newest 7, then one a week for 8 weeks, then one a month for 12 months. Labelled and pinned ones are never rotated away. Over the space limit the oldest unpinned goes first, never the newest.");
        match st["second"].as_str().filter(|x| !x.is_empty()) {
            Some(x) => { ui.label(format!("Second folder: {}. Each new backup is copied there and read back. A passphrase is recommended for it. Removing old backups does not touch that folder.", shared::visible(x).0)); if button(ui, can_set, "Stop using the second folder", "Stop using the second folder") { c.act(|d| keep::settings(d, &json!({ "second": null }))); } }
            None => {
                ui.label("No second folder. An external disk or a folder another program syncs can hold a second copy; a passphrase is recommended then.");
                line(ui, can_set, "Second folder", &mut self.second, 1000, "/media/you/disk");
                if button(ui, can_set && !self.second.trim().is_empty(), "Use this second folder", "Use this second folder") { let p = self.second.clone(); if c.act(|d| keep::second(d, &p)) { self.second.clear(); } }
            }
        }

        heading(ui, "Archive");
        if v["listDamaged"] == true { ui.label("The list of labels, pins and checks is damaged and is left as it is. Nothing is removed while it is."); }
        let all = list(&v, "list");
        if all.is_empty() { quiet(ui, "No backup of this world is kept yet."); }
        let clock = c.desk.clock.clone();
        let title = |b: &Value| format!("{}{}", when(&clock, n(b, "made")), if s(b, "label").is_empty() { String::new() } else { format!(" · {}", s(b, "label")) });
        let titles: Vec<(String, String)> = all.iter().map(|b| (s(b, "file").to_owned(), title(b))).collect();
        let called = name_all(titles.iter().map(|(a, b)| (a.as_str(), b.as_str())), &[], |_| vec![]);
        for b in all { card(ui, |ui| {
            let (file, name, pinned) = (s(b, "file"), &called[s(b, "file")], b["pinned"] == true);
            ui.strong(title(b));
            let checked = if b["checked"].is_null() { "not checked".into() } else { format!("{} {}", if b["checked"]["ok"] == true { "checked" } else { "CHECK FAILED" }, when(&c.desk.clock, n(&b["checked"], "at"))) };
            quiet(ui, format!("{} · {} · {checked}{}", bytes(b), match b["sealed"].as_bool() { None => "sealed or not: not recorded", Some(true) => "sealed", Some(false) => "not sealed" }, if pinned { " · pinned" } else { "" }));
            ui.horizontal(|ui| {
                if button(ui, true, "Open", &format!("Open {name}")) { self.pick(Some(file.into())); }
                let label = if pinned { "Unpin" } else { "Pin" };
                if button(ui, can, label, &format!("{label} {name}")) { c.act(|d| keep::pin(d, file, !pinned)); }
            });
        }); }
        heading(ui, "From elsewhere");
        line(ui, can, "Backup file, or older backup folder", &mut self.path, 1000, "/home/you/world.liminal-backup");
        if button(ui, can && !self.path.trim().is_empty(), "Open this backup", "Open this backup") { let p = self.path.clone(); if c.act(|d| keep::open(d, &p)) { self.pick(Some(OUTSIDE.into())); } }

        let entry = all.iter().find(|b| self.picked.as_deref() == b["file"].as_str());
        let outside = Some(&v["outside"]).filter(|x| self.picked.as_deref() == Some(OUTSIDE) && !x.is_null());
        if entry.is_some() || outside.is_some() { let head = entry.map_or_else(|| s(&v["outside"], "name").to_owned(), title); card(ui, |ui| self.opened(ui, c, can, &head, outside.is_some_and(|x| x["folder"] == true))); }
        if !list(&v, "history").is_empty() { fold(ui, "history", "History", false, |ui| for h in list(&v, "history") { ui.label(format!("• {} · {}", when(&c.desk.clock, n(h, "at")), s(h, "line"))); }); }
    }
}
impl Machine {
    fn opened(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, head: &str, folder: bool) {
        let Some(file) = self.picked.clone() else { return };
        ui.strong(format!("Opened: {head}"));
        if !folder { secret(ui, can, "Passphrase of the opened backup, if sealed", &mut self.pass, false); }
        let pass = self.pass.clone();
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Check this backup", "Check this backup") { Self::go(c, "Reading every part…", |d| keep::check(d, &file, &pass)); }
            if main_button(ui, can, "Look inside", "Look inside") { Self::go(c, "Reading the backup…", |d| keep::look(d, &file, &pass)); }
            if ui.button("Close the opened backup").clicked() { self.pick(None); }
        });
        if !self.said.is_empty() { ui.label(&self.said); }
        line(ui, can, "Name of the new world", &mut self.name, 48, "");
        if button(ui, can && !self.name.trim().is_empty(), "Bring back the whole world as a new world", "Bring back the whole world as a new world") { let x = self.name.clone(); Self::go(c, "Bringing the world back…", |d| keep::world(d, &file, &pass, &x)); }
        quiet(ui, "Nothing brought back grants a permission or starts anything.");
        let Some(x) = self.look.clone() else { return };
        if x["folder"] == true { ui.label(format!("An older backup folder: {}, {}. It can be brought back as a whole world.", many(n(&x, "files"), "file"), bytes(&x))); return; }
        let k = &x["counts"];
        let of = |key: &str, one: &str, more: &str| plural(n(k, key), one, more);
        ui.label(format!("Made {} of “{}”: {}, {}, {}, {}, {}, {}.", liminal_base::clock::from_iso(s(&x, "made")).or(x["made"].as_i64()).map_or("at a time not recorded".into(), |t| when(&c.desk.clock, t)), s(&x, "world"),
            of("projects", "project", "projects"), of("agents", "agent", "agents"), of("tasks", "task", "tasks"), of("memories", "memory", "memories"), of("documents", "document", "documents"), of("workflows", "workflow", "workflows")));
        let unread = x["unread"].as_str();
        if let Some(why) = unread { ui.label(format!("The records of the world on screen could not be opened, so nothing here is compared with it or brought into it. Bring the whole world back as a new one. {why}")); }
        let projects = name_all(list(&x, "projects").iter().map(|p| (s(p, "folder"), s(p, "name"))), &[], |_| vec![]);
        let still = c.desk.paused().unwrap_or(false);
        if unread.is_none() && !still { ui.label("Files can be brought back only while dispatch is stopped, so that no agent writes meanwhile."); if button(ui, can, "Stop dispatch", "Stop dispatch") { c.act(|d| d.pause(true).map(|()| "Dispatch stopped. Agents were asked to stop.".into())); } }
        for p in list(&x, "projects") { ui.push_id(s(p, "folder"), |ui| {
            let (at, name) = (s(p, "folder"), &projects[s(p, "folder")]);
            ui.strong(format!("{}: {}, {}", s(p, "name"), many(n(p, "files"), "file"), bytes(p)));
            let here = p["here"].as_str();
            quiet(ui, match here { Some(h) => format!("Compared with {h} now: {} not in the backup, {} changed, {} gone.", n(&p["added"], "count"), n(&p["changed"], "count"), n(&p["gone"], "count")), None if unread.is_some() => "Not compared.".into(), None => "No project like this is here now.".into() });
            if unread.is_some() { return; }
            for (word_, key) in [("Not in the backup", "added"), ("Changed since the backup", "changed"), ("Gone since the backup", "gone")] { if here.is_some() && n(&p[key], "count") > 0 { fold(ui, (at, key), format!("{word_}, {name} ({})", n(&p[key], "count")), false, |ui| for f in list(&p[key], "names") { ui.label(format!("• {}", shared::visible(&word(f)).0)); }); } }
            let bring = |c: &mut Ctx<'_>, rel: Option<&str>, new: bool| { Self::go(c, "Bringing files back…", |d| keep::project(d, &file, &pass, at, rel, new)); };
            ui.horizontal_wrapped(|ui| {
                if here.is_some() { let label = format!("Bring back the files of {name}"); if button(ui, can && still, &label, &label) { bring(c, None, false); } }
                let label = format!("Bring {name} into a new project");
                if button(ui, can && still, &label, &label) { bring(c, None, true); }
            });
            let files = list(p, "list");
            if !files.is_empty() {
                let now = self.file.entry(at.into()).or_insert_with(|| s(&files[0], "path").into());
                if let Some(f) = pick(ui, true, &format!("One file of {name}"), &options(files.iter().map(|f| (s(f, "path"), s(f, "path")))), now) { *now = f; }
                let rel = now.clone();
                ui.horizontal_wrapped(|ui| {
                    if here.is_some() { let label = format!("Bring back the picked file of {name}"); if button(ui, can && still, &label, &label) { bring(c, Some(&rel), false); } }
                    let label = format!("Compare the picked file of {name}");
                    if button(ui, can, &label, &label) { Self::go(c, "Comparing…", |d| keep::compare(d, &file, &pass, at, &rel)); }
                });
            }
            if let Some(m) = self.compared.as_ref().filter(|m| m["folder"] == at) {
                ui.label(format!("{}: {}.", s(m, "path"), match s(m, "state") { "same" => "the same", "gone" => "not here now", _ => "changed since" }));
                for (head, key, none) in [("In the backup", "then", "Not shown: not text, or 200 KB or more."), ("Now", "now", if m["state"] == "gone" { "The file is gone." } else { "Not shown: not text, or 200 KB or more." })] { ui.strong(head); match m[key].as_str() { Some(t) => shared::text(ui, t), None => quiet(ui, none) } }
            }
        }); }
        if unread.is_some() { return; }
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Bring back the memories not here now", "Bring back the memories not here now") { Self::go(c, "Bringing memories back…", |d| keep::memories(d, &file, &pass)); }
            if button(ui, can, "Show its workflows", "Show its workflows") { self.flows = None; self.flow_review = None; self.chosen.clear(); Self::go(c, "Reading the workflows…", |d| keep::workflows(d, &file, &pass)); }
        });
        let Some(flows) = self.flows.clone() else { return };
        if flows.is_empty() { quiet(ui, "This backup holds no workflow."); return; }
        for w in &flows {
            let id = s(w, "id"); let mut on = self.chosen.contains(id);
            if ui.checkbox(&mut on, format!("{} ({}) · version {}", s(w, "name"), s(w, "project"), n(w, "version"))).changed() { if on { self.chosen.insert(id.into()); } else { self.chosen.remove(id); } }
            quiet(ui, format!("Destination: {}", w["target"].as_str().unwrap_or("no matching project")));
        }
        if button(ui, can && self.flow_review.is_some() && !self.chosen.is_empty(), "Bring back the chosen workflows, switched off", "Bring back the chosen workflows, switched off") {
            let ids = self.chosen.iter().cloned().collect();
            let review = self.flow_review.take().unwrap_or_default();
            self.flows = None; self.chosen.clear();
            Self::go(c, "Bringing workflows back…", |d| keep::bring_workflows(d, &file, &pass, &review, ids));
        }
    }
}
