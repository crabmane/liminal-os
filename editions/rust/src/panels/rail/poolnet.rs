//! POOLNET (poolnet_panel.gd): a focus session by the device's clock, a quiet page to write on, and the
//! last thirty sessions. Not here: the sound of the pool's ventilation, since this app plays no sound.
//! The Focus Cave of the Station Board is another thing: it reads what the crew recorded meanwhile.
use super::*;
use crate::session::Desk;
use liminal_base::{clock, Res};
use liminal_worlds::poolnet::{self as store, Session};

pub fn start(d: &mut Desk, minutes: i64) -> Res<String> { railway::change(d, |p, _, now| store::start(p, minutes, now.whole()))?; Ok("Focus started locally.".into()) }
pub fn end(d: &mut Desk, complete: bool) -> Res<String> { railway::change(d, |p, _, now| if complete { store::complete(p, now.whole()) } else { store::stop(p, now.whole()) })?; Ok("Session recorded locally.".into()) }
pub fn save_desk(d: &mut Desk, draft: &str, minutes: i64, history: bool, revision: &str) -> Res<String> { railway::change(d, |p, _, _| store::save_desk(p, draft, minutes, history, revision))?; Ok("Draft and preferences saved locally.".into()) }

fn duration(s: i64) -> String { format!("{}:{:02}", s / 60, s % 60) }
/// The clock of a session, and whether it is due. Nothing can be told while the device clock is before its start.
pub fn clock_line(now: Option<i64>, (s, elapsed): (Session, i64)) -> (String, Option<bool>) {
    if now.is_none_or(|n| n < s.started) { return ("Check your device clock".into(), None); }
    if elapsed == s.seconds { ("Ready to record".into(), Some(true)) } else { (format!("{} remaining", duration(s.seconds - elapsed)), Some(false)) }
}
#[derive(Default)]
pub struct Poolnet { form: Form, writing: bool, /** The words, minutes and choice that were read when typing began. */ page: Option<(store::Desk, store::Desk)> }
impl Tool for Poolnet {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        let (odd, current, past, desk, now, sound) = railway::read(c.desk, |p, _, now| (store::unreadable(p), store::current(p, now.whole()), store::history(p), store::desk(p), now.whole(), !p.section("poolnet_audio").is_empty()));
        let line = current.map_or(("No focus session running".to_owned(), None), |x| clock_line(now, x));
        if current.is_some() { ui.ctx().request_repaint_after(std::time::Duration::from_millis(500)); }
        if self.writing { return self.write(ui, c, can, desk, &line.0); }
        quiet(ui, "Private focus. The timer follows your device clock, including time spent away. Save an outcome only when you choose.");
        if odd { ui.label(store::UNREADABLE); }
        if button(ui, true, "Open the quiet writing room", "Open the quiet writing room") { self.writing = true; }
        let usual = desk.as_ref().map_or(25, |d| d.minutes);
        if current.is_some() {
            heading(ui, &line.0);
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, can && line.1 == Some(true), "Record completed session", "Record completed session") { c.act(|d| end(d, true)); }
                if button(ui, can && line.1 == Some(false), "End early and record elapsed time", "End early and record elapsed time") { c.act(|d| end(d, false)); }
            });
        } else {
            let minutes = self.form.line(ui, can && !odd, "Focus duration in minutes", 3, &usual.to_string(), "1 to 180");
            if main_button(ui, can && !odd, "Start a quiet focus session", "Start a quiet focus session") { c.act(|d| start(d, minutes.trim().parse().unwrap_or(0))); }
        }
        if desk.as_ref().map_or(true, |d| d.show_history) && !past.is_empty() {
            heading(ui, "Recent sessions");
            for x in &past { let v = store::told(x); ui.label(format!("{} UTC · {} · {}", clock::iso(n(&v, "ended_at") * 1000).get(..19).unwrap_or("").replace('T', " "), s(&v, "outcome"), duration(x.1))); }
        }
        quiet(ui, if sound { "This app plays no sound. The ventilation volume you saved in the Godot edition is kept." } else { "This app plays no sound, so the pool's ventilation is left out." });
    }
}
impl Poolnet {
    fn write(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, desk: Res<store::Desk>, line: &str) {
        heading(ui, "Quiet Writing Room");
        quiet(ui, "A local draft and a silent timer. Edits that are not saved last only while this app stays open. Nothing is sent.");
        ui.label(line);
        let desk = match desk { Ok(d) => d, Err(e) => { ui.label(e.0); if button(ui, true, "Back to the sanctuary", "Back to the sanctuary") { self.writing = false; } return; } };
        let (was, mut page) = self.page.take().unwrap_or((desk.clone(), desk.clone()));
        paragraph(ui, can, "Local writing draft", &mut page.draft, store::DRAFT_LIMIT, "Write here. Up to 8,000 bytes are kept on this computer.", 10);
        let mut minutes = page.minutes.to_string();
        if self.form.get("default", "").is_empty() { self.form.set("default", &minutes); }
        minutes = self.form.get("default", &minutes);
        if line_of(ui, can, &mut minutes) { self.form.set("default", &minutes); }
        page.minutes = minutes.trim().parse().unwrap_or(0);
        ui.add_enabled_ui(can, |ui| ui.checkbox(&mut page.show_history, "Show recent sessions in the sanctuary"));
        let changed = (&page.draft, page.minutes, page.show_history) != (&was.draft, was.minutes, was.show_history);
        let mut keep = changed;
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, can && changed, "Save draft and preferences", "Save draft and preferences") { keep = !c.act(|d| save_desk(d, &page.draft, page.minutes, page.show_history, &was.revision)); }
            if button(ui, changed, "Discard unsaved edits", "Discard unsaved edits") { keep = false; *c.say = "Unsaved edits discarded. The last saved draft is unchanged.".into(); }
            if button(ui, true, "Back to the sanctuary", "Back to the sanctuary") { self.writing = false; if changed && keep { *c.say = "Your unsaved edits wait in the writing room while this app stays open.".into(); } }
        });
        if keep { self.page = Some((was, page)); } else { self.form.clear(); }
    }
}
fn line_of(ui: &mut Ui, can: bool, t: &mut String) -> bool { line(ui, can, "Default for the next focus session, in minutes", t, 3, "1 to 180").changed() }
