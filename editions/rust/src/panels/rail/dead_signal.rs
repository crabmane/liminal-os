//! DEAD SIGNAL (dead_signal_panel.gd and the terminal of station.gd): counts fixed text patterns in one
//! note, a pasted text, or up to eight files of one chosen folder. The report holds counts, line numbers
//! and hashes, never a word of the text; a match is a place to read, not a finding. The Security Center
//! of this app is another thing: it scans an agent's project.
//! Not here: searching a folder for words, which only helped to choose the files.
use super::*;
use crate::session::Desk;
use liminal_base::{Res, Value};
use liminal_worlds::{dead_signal as store, exact_text, scoped_text};

/// What is counted once it is approved. A label is a word of the report and opens no file.
#[derive(Clone)]
pub enum Subject { Note(String), Text { label: String, body: String }, Set(Vec<(String, String)>) }
fn set(files: &[(String, String)]) -> Vec<(&str, &str)> { files.iter().map(|f| (f.0.as_str(), f.1.as_str())).collect() }
pub fn review(p: &Profile, x: &Subject) -> Res<String> { match x { Subject::Note(t) => store::preview(p, t), Subject::Text { label, body } => store::preview_source(label, body).map(|x| x.1), Subject::Set(f) => store::preview_set(&set(f)) } }
pub fn run(d: &mut Desk, x: &Subject, proof: &str) -> Res<String> {
    let utc = railway::utc(d);
    railway::change(d, |p, _, _| match x { Subject::Note(t) => store::run(p, t, proof, &utc), Subject::Text { label, body } => store::run_source(p, label, body, proof, &utc), Subject::Set(f) => store::run_set(p, &set(f), proof, &utc) })?;
    Ok("Local counts saved. No text of the source was kept.".into())
}
fn lines_of(e: &Value) -> String {
    let (count, at) = (n(e, "count"), list(e, "lines"));
    if count == 0 { return "none".into(); }
    let shown: Vec<String> = at.iter().take(12).map(word).collect();
    format!("{} {}{}", if count == 1 { "line" } else { "lines" }, shown.join(", "), if count > shown.len() as i64 { format!(" and {} more", count - shown.len() as i64) } else { String::new() })
}
/// A saved report in words.
pub fn told(r: &Value) -> Vec<String> {
    let counts = |r: &Value| format!("Lines: {} · headings: {} · long lines: {} · TODO: {} · FIXME: {} · assignment-like lines: {}", n(r, "line_count"), n(r, "headings"), n(r, "long_lines"), n(r, "todos"), n(r, "fixmes"), n(r, "assignment_lines"));
    let mut out = vec![format!("Reviewed {}", at_utc(s(r, "utc"))), counts(r)];
    if store::covered(r).is_empty() { out.push("It covers one Archive note. Which one is not kept.".into()); }
    for f in store::covered(r) {
        out.push(format!("{} · SHA-256 {}", s(&f, "source_label"), s(&f, "source_sha256")));
        if !list(r, "files").is_empty() { out.push(counts(&f)); }
        if f.get("checks").is_some() { out.extend(store::CHECKS.iter().map(|(id, name)| format!("{name}: {}", lines_of(&f["checks"][id])))); }
    }
    out
}
#[derive(Default)]
pub struct DeadSignal { form: Form, review: Option<(Subject, String)>, folder: String, listed: Vec<(String, String)>, notes: Vec<String>, gathered: Vec<(String, String)> }
impl Tool for DeadSignal {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        quiet(ui, "Counts in one note, a pasted text or files you choose. Nothing is edited or sent.");
        if let Some((x, proof)) = self.review.take() {
            heading(ui, "Review what is counted");
            quiet(ui, "Approving saves the label, a hash, the time, the counts and their line numbers. No text of the source is saved.");
            let texts: Vec<(String, String)> = match &x { Subject::Note(t) => vec![(t.clone(), railway::read(c.desk, |p, _, _| p.section("notes").get(t).and_then(Value::as_str).unwrap_or("").to_owned()))], Subject::Text { label, body } => vec![(label.clone(), body.clone())], Subject::Set(f) => f.clone() };
            if matches!(x, Subject::Note(_)) { quiet(ui, store::SCOPE); }
            for (label, body) in &texts { ui.label(label); let odd = exact_text::warning(body); if !odd.is_empty() { ui.label(odd); } exact(ui, &exact_text::shown(body)); }
            let mut keep = true;
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, can, "Approve and count", "Approve and count") { if c.act(|d| run(d, &x, &proof)) { self.form.clear(); if matches!(x, Subject::Set(_)) { self.gathered.clear(); } } keep = false; }
                if button(ui, true, "Leave it", "Leave this review") { keep = false; }
            });
            if keep { self.review = Some((x, proof)); }
            return;
        }
        let (latest, odd, titles) = railway::read(c.desk, |p, _, _| { let mut t: Vec<String> = p.section("notes").keys().cloned().collect(); t.sort(); (store::latest(p), store::unreadable(p), t) });
        if let Some(r) = &latest {
            heading(ui, "The last report");
            for l in told(r) { ui.label(l); }
            quiet(ui, "Fixed text patterns, one line at a time. A line number is a place for a person to read, not a confirmed problem, and no match is no proof that the source is safe.");
            if button(ui, true, "Copy this report", "Copy this report") { ui.ctx().copy_text(exact_text::json(r, "  ")); *c.say = "Report copied. It holds no text of the source.".into(); }
        } else if odd { ui.label("This build cannot read the last report, so it is not shown. The next review replaces it."); }
        let mut ask = None;
        if !titles.is_empty() {
            heading(ui, "One note");
            let t = self.form.pick(ui, true, "Archive note", &options(titles.iter().map(|n| (n, n))), &titles[0]);
            if button(ui, can, "Review this note", "Review this note") { ask = Some(Subject::Note(t)); }
        }
        heading(ui, "A pasted text");
        quiet(ui, "Only what you may review, without passwords or keys.");
        let label = self.form.line(ui, can, "Label, such as src/app.gd", store::PATH_LIMIT, "", "A relative path, no spaces");
        let body = self.form.area(ui, can, "Source text", store::NOTE_LIMIT, "", "Up to 32 KiB");
        if button(ui, can && !body.is_empty(), "Review this text", "Review this text") { ask = Some(Subject::Text { label: label.trim().into(), body }); }
        heading(ui, "Files of one folder");
        quiet(ui, format!("Lists the source files in a folder you name, and gathers up to {} of at most 8 KiB. Links and hidden files are left out. A file is read when you add it, once.", store::SET_LIMIT));
        let folder = self.form.line(ui, can, "Whole path of the folder", 1000, &self.folder, "/…/project/src");
        if button(ui, can && !folder.trim().is_empty(), "List its source files", "List its source files") {
            match scoped_text::list_selected_tree(folder.trim()) {
                Ok(t) => {
                    self.folder = folder.trim().into();
                    self.listed = t.rows.iter().flat_map(|r| r.files.iter().flatten().map(|f| (r.inside.clone(), f.clone()))).collect();
                    self.notes = t.rows.iter().filter_map(|r| r.files.as_ref().err().map(|e| format!("{}: {}", r.inside, e.0))).collect();
                    if t.more > 0 { self.notes.push(format!("{} more files are not listed.", t.more)); }
                    if t.links + t.other > 0 { self.notes.push(format!("Left out: {} and {}.", plural(t.links as i64, "link", "links"), plural(t.other as i64, "other file", "other files"))); }
                    if self.listed.is_empty() { self.notes.push("No source file is in this folder.".into()); }
                }
                Err(e) => *c.say = e.0,
            }
        }
        for l in &self.notes { quiet(ui, l); }
        fold(ui, "dead signal files", format!("{} listed", plural(self.listed.len() as i64, "file", "files")), !self.listed.is_empty(), |ui| for (inside, name) in &self.listed {
            let label = if inside.is_empty() { name.clone() } else { format!("{}/{name}", inside.trim_matches('/')) };
            if self.gathered.iter().any(|g| g.0 == label) { ui.label(format!("{label} · gathered")); continue; }
            if button(ui, can && self.gathered.len() < store::SET_LIMIT, &format!("Add {label}"), &format!("Add {label}")) { match scoped_text::read_listed_source(&self.folder, inside, name).and_then(|f| store::preview_source(&label, &f.text).map(|_| f)) { Ok(f) => self.gathered.push((label, f.text)), Err(e) => *c.say = e.0 } }
        });
        if !self.gathered.is_empty() {
            ui.label(format!("Gathered: {}", self.gathered.iter().map(|g| g.0.as_str()).collect::<Vec<_>>().join(", ")));
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, can, "Review these files", "Review these files") { ask = Some(Subject::Set(self.gathered.clone())); }
                if button(ui, true, "Start again", "Start gathering again") { self.gathered.clear(); }
            });
        }
        if let Some(x) = ask { match railway::read(c.desk, |p, _, _| review(p, &x)) { Ok(proof) => self.review = Some((x, proof)), Err(e) => *c.say = e.0 } }
    }
}
