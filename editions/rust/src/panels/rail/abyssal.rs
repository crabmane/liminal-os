//! ABYSSAL (abyssal_panel.gd): sources kept as notes, and citations that tie a claim of the owner's to
//! one revision of a note. Nothing checks whether a claim is true, and no model is asked. A file is read
//! once, at a press, by its typed path; a longer one is held in memory in parts, each saved by itself.
//! A report is copied, never saved as a file.
use super::*;
use crate::session::Desk;
use liminal_base::{Res, Value};
use liminal_worlds::{abyssal as store, exact_text, scoped_text};

const JUDGED: [(&str, &str); 3] = [("unknown", "Unknown"), ("inferred", "Inferred by you"), ("confirmed_in_source", "Confirmed in source (exact quote)")];
fn judged(id: &str) -> &'static str { JUDGED.iter().find(|j| j.0 == id).map_or("Unknown", |j| j.1) }

pub fn keep(d: &mut Desk, title: &str, body: &str, proof: &str) -> Res<String> { railway::change(d, |p, _, _| store::save_import(p, title, body, proof))?; Ok("Source saved locally. Text matches do not verify claims.".into()) }
pub fn cite(d: &mut Desk, x: &Claim) -> Res<String> { let utc = railway::utc(d); railway::change(d, |p, _, _| store::save_citation(p, &x.note, &x.claim, &x.proof, &x.assessment, x.line, &utc))?; Ok("Local citation saved. No external verification performed.".into()) }
pub fn remove(d: &mut Desk, id: i64) -> Res<String> { railway::change(d, |p, _, _| store::remove_citation(p, id))?; Ok("Citation removed; Archive note unchanged.".into()) }

/// A citation as it was reviewed.
#[derive(Clone)]
pub struct Claim { pub note: String, pub claim: String, pub assessment: String, pub line: i64, pub excerpt: String, pub proof: String }
pub fn review(p: &Profile, note: &str, claim: &str, assessment: &str, line: i64) -> Res<Claim> { let c = store::preview(p, note, claim, assessment, line)?; Ok(Claim { note: note.into(), claim: c.claim, assessment: assessment.into(), line, excerpt: c.excerpt, proof: c.fingerprint }) }

enum Page { Home, /** A new source: its text if it was read from a file, and which part of the held file it is. */ Source(Option<String>, Option<usize>), Keep(String, String, String, Option<usize>), Cite(Claim), Parts, Report(String) }
#[derive(Default)]
pub struct Abyssal { form: Form, page: Option<Page>, held: Value, kept: Vec<usize>, found: Vec<String>, removing: Option<i64> }
impl Tool for Abyssal {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        let page = self.page.take().unwrap_or(Page::Home);
        if !matches!(page, Page::Home) && button(ui, true, "Back to the evidence archive", "Back to the evidence archive") { self.form.clear(); return; }
        self.page = match page {
            Page::Home => self.home(ui, c, can),
            Page::Source(read, part) => {
                quiet(ui, if read.is_some() { "Look through this text. Saving makes a new note of this world; the file will not be read again." } else { "Paste plain text you may keep. It is saved on this computer only if you approve it." });
                let title = self.form.line(ui, can, "New title in the Archive", store::TITLE_LIMIT, "", "One line");
                let body = match &read { Some(t) => { exact(ui, &exact_text::shown(t)); t.clone() } None => self.form.area(ui, can, "Source text, up to 32 KiB", store::NOTE_LIMIT, "", "Paste it here") };
                if main_button(ui, can, "Review this source", "Review this source") { match railway::read(c.desk, |p, _, _| store::preview_import(p, &title, &body)) { Ok((name, proof)) => { self.page = Some(Page::Keep(name, body, proof, part)); return; } Err(e) => *c.say = e.0 } }
                Some(Page::Source(read, part))
            }
            Page::Keep(title, body, proof, part) => {
                quiet(ui, "This exact text would be saved as a note of this world.");
                ui.label(exact_text::shown(&title));
                let odd = exact_text::warning(&format!("{title}\n{body}"));
                if !odd.is_empty() { ui.label(odd); }
                exact(ui, &exact_text::shown(&body));
                if main_button(ui, can, "Save this source", "Save this source") {
                    if c.act(|d| keep(d, &title, &body, &proof)) { self.form.clear(); if let Some(i) = part { self.kept.push(i); } }
                    if part.is_some() { Some(Page::Parts) } else { None }
                } else { Some(Page::Keep(title, body, proof, part)) }
            }
            Page::Cite(x) => {
                quiet(ui, "Only this revision of the source and your exact claim are tied together. The text of the source is not copied.");
                for l in [format!("Claim: {}", x.claim), format!("Archive note: {}", x.note), format!("Assessment: {}", judged(&x.assessment))] { ui.label(l); }
                if x.line > 0 { ui.label(format!("Line {} as reviewed", x.line)); exact(ui, &x.excerpt); }
                if main_button(ui, can, "Save this citation", "Save this citation") { if c.act(|d| cite(d, &x)) { self.form.clear(); } None } else { Some(Page::Cite(x)) }
            }
            Page::Parts => self.parts(ui, c, can),
            Page::Report(text) => {
                quiet(ui, "Your claims and the titles of your sources are in it. A quote you typed is part of your claim; nothing of the text around it is added. Keep it private if they are.");
                exact(ui, &text);
                if main_button(ui, true, "Copy this report", "Copy this report") { if railway::read(c.desk, |p, _, _| exact_text::json(&store::report(p), "  ")) == text { ui.ctx().copy_text(text.clone()); *c.say = "Citation report copied.".into(); } else { *c.say = "Citations changed. Review a fresh report.".into(); return; } }
                Some(Page::Report(text))
            }
        };
    }
}
impl Abyssal {
    fn home(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool) -> Option<Page> {
        quiet(ui, "Pin a revision of a note to a claim you write. That the revision is current is no proof that the claim is true.");
        let (odd, notes, rows) = railway::read(c.desk, |p, _, _| { let mut n: Vec<String> = p.section("notes").keys().cloned().collect(); n.sort(); (store::unreadable(p), n, store::citations(p)) });
        if odd { ui.label(store::UNREADABLE); }
        let mut next = None;
        heading(ui, "Sources");
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Paste a source", "Paste a source") { self.form.clear(); next = Some(Page::Source(None, None)); }
            if !self.held.is_null() && button(ui, true, "Return to the held file", "Return to the held file") { next = Some(Page::Parts); }
        });
        let path = self.form.line(ui, can, "Or the whole path of a text file (.md, .txt, .json, .csv)", 1000, "", "/…/notes.md");
        let ready = can && !path.trim().is_empty();
        ui.horizontal_wrapped(|ui| {
            if button(ui, ready, "Read it, up to 32 KiB", "Read this file, up to 32 KiB") { match scoped_text::read_selected_document(path.trim()) { Ok(f) => { self.form.clear(); self.form.set("New title in the Archive", &format!("Imported {}", f.name.chars().take(36).collect::<String>())); next = Some(Page::Source(Some(f.text), None)); } Err(e) => *c.say = e.0 } }
            if button(ui, ready, "Read a longer one in parts, up to 2 MiB", "Read a longer file in parts, up to 2 MiB") { match scoped_text::read_selected_document_parts(path.trim()) { Ok(v) => { (self.held, self.found) = (v, vec![]); self.kept.clear(); next = Some(Page::Parts); } Err(e) => *c.say = e.0 } }
        });
        if notes.is_empty() { quiet(ui, "No note yet. Save a source first."); }
        else {
            heading(ui, "New citation");
            let note = self.form.pick(ui, true, "Archive note", &options(notes.iter().map(|n| (n, n))), &notes[0]);
            let find = self.form.line(ui, true, "Find text in this note", 240, "", "Part of a line");
            if button(ui, !find.trim().is_empty(), "Find", "Find in this note") { self.found = match railway::read(c.desk, |p, _, _| store::find_evidence(p, &note, &find)) { Ok((rows, more)) => { let mut l: Vec<String> = rows.iter().map(|r| format!("Line {}: {}", r.0, exact_text::shown(&r.1))).collect(); if l.is_empty() { l.push("No matches.".into()); } if more { l.push(format!("More lines match. Only the first {} are listed.", store::MATCH_LIMIT)); } l } Err(e) => vec![e.0] }; }
            for l in &self.found { ui.label(l); }
            let claim = self.form.area(ui, can, "Your claim, with any uncertainty", store::CLAIM_LIMIT, "", "");
            let how = self.form.pick(ui, can, "Assessment", &options(JUDGED), "unknown");
            let line = self.form.line(ui, can, "Line of the source, 0 for none", 5, "0", "");
            if main_button(ui, can && !odd, "Review this citation", "Review this citation") { match railway::read(c.desk, |p, _, _| review(p, &note, &claim, &how, line.trim().parse().unwrap_or(-1))) { Ok(x) => next = Some(Page::Cite(x)), Err(e) => *c.say = e.0 } }
            fold(ui, "abyssal note", "Read this note", false, |ui| { let t = railway::read(c.desk, |p, _, _| p.section("notes").get(&note).and_then(Value::as_str).unwrap_or("").to_owned()); exact(ui, &exact_text::shown(&t)); });
        }
        if !rows.is_empty() {
            heading(ui, "Citations");
            if button(ui, true, "Review a citation report", "Review a citation report") { next = Some(Page::Report(railway::read(c.desk, |p, _, _| exact_text::json(&store::report(p), "  ")))); }
            for r in &rows { card(ui, |ui| {
                let id = n(r, "id");
                ui.label(format!("#{id} · {} · {} · {}", s(r, "status"), judged(s(r, "assessment")), s(r, "claim")));
                quiet(ui, format!("Source: {} · {}", s(r, "note"), at_utc(s(r, "utc"))));
                if self.removing == Some(id) { ui.horizontal_wrapped(|ui| {
                    if main_button(ui, can, "Remove it", &format!("Remove citation {id}")) { c.act(|d| remove(d, id)); self.removing = None; }
                    if button(ui, true, "Keep it", &format!("Keep citation {id}")) { self.removing = None; }
                }); } else if button(ui, can, "Remove…", &format!("Review removing citation {id}")) { self.removing = Some(id); }
            }); }
        }
        next
    }
    fn parts(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool) -> Option<Page> {
        let parts = list(&self.held, "parts").to_vec();
        quiet(ui, "This file was read once and is held in memory only. Each part becomes a note of its own when you save it. All notes share one file of at most 1 MiB, so save only what you need.");
        ui.label(format!("{}: {} bytes and {}, in {}{}", s(&self.held, "name"), n(&self.held, "bytes"), plural(n(&self.held, "lines"), "line", "lines"), plural(parts.len() as i64, "part", "parts"), if n(&self.held, "cuts") > 0 { ", some cut inside a line longer than 32 KiB. A search finds nothing that runs across a cut." } else { ", cut at line ends." }));
        let find = self.form.line(ui, true, "Text to find in the held file", 240, "", "");
        if button(ui, !find.trim().is_empty(), "Find in it", "Find in the held file") {
            let all: Vec<(&str, i64)> = parts.iter().map(|x| (s(x, "text"), n(x, "first_line"))).collect();
            self.found = match store::find_in_parts(&all, &find) { Ok(v) => { let mut l: Vec<String> = list(&v, "matches").iter().map(|m| format!("Part {}, line {} of the file: {}", n(m, "part") + 1, n(m, "file_line"), exact_text::shown(s(m, "excerpt")))).collect(); l.push(format!("Found in {} of {} parts.", v["counts"].as_object().map_or(0, |m| m.len()), parts.len())); l } Err(e) => vec![e.0] };
        }
        for l in &self.found { ui.label(l); }
        let mut next = None;
        for (i, x) in parts.iter().enumerate() {
            let label = format!("Part {} of {}, lines {} to {}", i + 1, parts.len(), n(x, "first_line"), n(x, "last_line"));
            if self.kept.contains(&i) { ui.label(format!("{label}: saved as a note.")); }
            else if button(ui, can, &label, &format!("Review {label}")) { self.form.clear(); self.form.set("New title in the Archive", &format!("Imported {}, part {} of {}", s(&self.held, "name").chars().take(36).collect::<String>(), i + 1, parts.len())); next = Some(Page::Source(Some(s(x, "text").into()), Some(i))); }
        }
        if button(ui, true, "Let go of the held file", "Let go of the held file") { (self.held, self.found) = (Value::Null, vec![]); self.kept.clear(); *c.say = "The held file was let go. Saved notes are unchanged.".into(); return None; }
        next.or(Some(Page::Parts))
    }
}
