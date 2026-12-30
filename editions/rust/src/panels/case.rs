//! The casebook: the optional case of the missing Platform 13. It is fiction, kept in the colony save and
//! apart from project history. Nothing here reads a file, changes a clock, shows a fake error or runs
//! code, and no task waits for any of it. Counterpart of `src/ui/case-panel.mjs`; the desktop edition
//! takes the steps on its map, and here they are taken on this page.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_core::casebook::{Cast, Casebook};
use std::time::Duration;

const BEAT: f64 = 2.6;

fn cast(d: &Desk) -> Res<Cast> {
    let agents: Vec<Value> = d.harness().agents()?.iter().map(|a| a.to_json()).collect();
    Ok(Cast::of(&agents, &super::crew::quarters(d)?["pairs"]))
}
pub fn book(d: &Desk) -> Res<Value> { Casebook::of(d.stores().colony.db())?.case_book(d.harness().db(), &cast(d)?) }
/// One move, in the case or in the folio. Answers what is said about it.
pub fn step(d: &mut Desk, input: &Value) -> Res<String> {
    d.may()?;
    let v = Casebook::of(d.stores().colony.db())?.case_step(d.harness().db(), input, &cast(d)?)?;
    Ok(s(&v, "said").to_owned())
}

/// Where the reader of the last scene stands. The scene needs no wait: every line can be had at any moment.
#[derive(Default)]
pub struct Case { kept: Kept<Value>, /** How many lines are shown; nothing for all of them. */ shown: Option<usize>, /** When the next line comes, while it plays. */ next: Option<f64>, sure: bool }
impl Case {
    fn scene(&mut self, ui: &mut Ui, lines: &[Value]) {
        let now = ui.input(|i| i.time);
        if let Some(t) = self.next {
            if now >= t { self.shown = Some(self.shown.unwrap_or(1) + 1); self.next = Some(now + BEAT); }
            ui.ctx().request_repaint_after(Duration::from_millis(200));
        }
        let at = self.shown.unwrap_or(lines.len()).clamp(1, lines.len().max(1));
        let done = at >= lines.len();
        if done { self.next = None; }
        card(ui, |ui| {
            ui.strong("Fiction · closing time, replayed");
            for l in lines.iter().take(at) { ui.label(word(l)); }
            quiet(ui, if done { "End of the scene.".into() } else { format!("Line {at} of {}{}", lines.len(), if self.next.is_some() { " · playing" } else { " · paused" }) });
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, !done, "Next line", "Next line of the scene") { self.shown = Some(at + 1); }
                let play = if self.next.is_some() { "Pause" } else { "Play" };
                if button(ui, !done, play, &format!("{play} the scene")) { self.next = if self.next.is_some() { None } else { Some(now + BEAT) }; }
                if button(ui, !done, "Skip to the end", "Skip to the end of the scene") { self.shown = None; self.next = None; }
                if button(ui, true, "Read again from the start", "Read the scene again from the start") { self.shown = Some(1); self.next = None; }
            });
        });
    }
}
/// The real source and the imagined account stay in two boxes. A clue never becomes an incident, a task or an alert.
fn bureau(ui: &mut Ui, c: &mut Ctx<'_>, v: &Value) {
    let can = c.can();
    heading(ui, "Midnight Bureau · optional fiction");
    quiet(ui, "A fictional investigation may be inspired by a recorded task completion. This is not an actual incident, check result, task report or security event.");
    let mut act = |ui: &mut Ui, label: &str, input: Value| if button(ui, can, label, label) { c.act(|d| step(d, &input)); };
    if v["enabled"] != true { quiet(ui, "The folio is off. No account is displayed or filed."); act(ui, "Enable fictional folio", json!({ "do": "bureau-enable" })); return; }
    act(ui, "Put fictional folio away", json!({ "do": "bureau-disable" }));
    let phase = s(v, "phase");
    let file = json!({ "do": "bureau-file" });
    if ["empty", "unavailable"].contains(&phase) {
        quiet(ui, if phase == "empty" { "No fictional account has been filed." } else { "The saved source is unavailable. No anomaly is presented as linked to work." });
        act(ui, "File latest recorded completion", file);
        return;
    }
    card(ui, |ui| {
        ui.strong("Recorded local source · actual task status");
        ui.label(format!("Completion event #{} · task {} · done", word(&v["source"]["eventId"]), word(&v["source"]["taskId"])));
        quiet(ui, format!("Recorded timestamp (ms): {} · Evidence matches this profile; it is not proof of correctness or AI use.", word(&v["source"]["at"])));
    });
    card(ui, |ui| {
        ui.strong(format!("Fiction · {}", s(&v["fiction"], "title")));
        for k in ["line", "clue", "ending"] { if !s(&v["fiction"], k).is_empty() { ui.label(s(&v["fiction"], k)); } }
    });
    match phase {
        "filed" => act(ui, "Examine fictional clue", json!({ "do": "bureau-examine" })),
        "examined" => { ui.horizontal_wrapped(|ui| for (label, choice) in [("Archive fictional account", "archive"), ("Seal fictional account", "seal")] { act(ui, label, json!({ "do": "bureau-decide", "choice": choice })); }); }
        _ => { act(ui, "File latest recorded completion", file); quiet(ui, "Filing another completion replaces only this fictional folio; no actual evidence or task history is removed."); }
    }
}
/// A step that can be taken now, and where it is. Says whether it was taken.
fn take(ui: &mut Ui, c: &mut Ctx<'_>, m: &Value) -> bool {
    let (can, mut done) = (c.can(), false);
    let place = format!("{} {}", s(m, "n"), s(m, "place"));
    ui.label(format!("Next: {} at {place}.", s(m, "label")));
    if !s(m, "prompt").is_empty() { quiet(ui, s(m, "prompt")); }
    let options = list(m, "options");
    ui.horizontal_wrapped(|ui| {
        if options.is_empty() && button(ui, can, s(m, "label"), &format!("{} at {place}", s(m, "label"))) { done = c.act(|d| step(d, &json!({ "do": "act", "at": m["at"] }))); }
        for o in options { if button(ui, can, s(o, "label"), &format!("{} at {place}: {}", s(m, "label"), s(o, "label"))) { done = c.act(|d| step(d, &json!({ "do": "act", "at": m["at"], "pick": o["id"] }))); } }
    });
    done
}
impl Tool for Case {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || book(c.desk)) { Ok(v) => v.clone(), Err(e) => { ui.label(format!("The casebook could not be read. {e}")); return; } };
        quiet(ui, format!("Optional story · fiction. {}", s(&v, "safety")));
        bureau(ui, c, &v["bureau"]);
        if v["shelved"] == true {
            heading(ui, "The case");
            card(ui, |ui| { ui.strong("The case is put away."); ui.label("Nothing is lost: the ticket, the leads and the casebook are as you left them. No case step is offered while it is put away."); });
            if main_button(ui, can, "Reopen the case", "Reopen the case") { c.act(|d| step(d, &json!({ "do": "reopen" }))); }
            return;
        }
        let (now, ticket) = (list(&v, "now"), s(&v, "ticket"));

        heading(ui, "The ticket");
        quiet(ui, "The native map does not show case steps, so each step is taken on this page.");
        card(ui, |ui| {
            ui.label(match ticket {
                "booth" => "The ticket is still at the booth at 12 Hypernet Transit Hub.",
                "taken" => "You carry the ticket. It has tomorrow’s date.",
                "placed" => "The ticket lies over the directory at 01. The blank strip between Botanical and Hypernet has turned silver.",
                other => other,
            });
            if ticket == "booth" { quiet(ui, s(&v, "booth")); }
            if let (true, Some(m)) = (ticket != "placed", now.first()) { take(ui, c, m); }
        });

        heading(ui, "Leads");
        quiet(ui, if ticket == "placed" { "Three leads, in any order. Each ends with something for the casebook." } else { "The three leads open once the ticket is placed over the directory at 01." });
        for lead in list(&v, "leads") { card(ui, |ui| {
            let route: Vec<String> = list(lead, "route").iter().map(word).collect();
            ui.strong(format!("{} · {} · {}", s(lead, "name"), route.join(" → "), if lead["solved"] == true { "solved".into() } else { format!("{} of {}", word(&lead["step"]), word(&lead["of"])) }));
            for l in list(lead, "found") { ui.label(word(l)); }
            if !lead["item"].is_null() { quiet(ui, format!("In the casebook: {}.", s(&lead["item"], "name"))); }
            if lead["open"] == true { if let Some(m) = now.iter().find(|m| m["lead"] == lead["id"]) { take(ui, c, m); } }
        }); }

        heading(ui, "In the casebook");
        let items = list(&v, "items");
        if items.is_empty() { quiet(ui, "Empty. A map fragment, a time stamp and a punched ticket go here as the leads are solved."); }
        for i in items { ui.label(format!("{}: {}", s(i, "name"), s(i, "note"))); }

        heading(ui, "The last train");
        let ride = now.iter().find(|m| m["at"] == "botanical" && m["lead"].is_null());
        let mut start = false;
        match s(&v, "final") {
            "locked" => quiet(ui, "Closing time can be replayed at 08 once all three leads are solved."),
            "ready" => card(ui, |ui| { ui.label("All three leads are solved."); if let Some(m) = ride { start = take(ui, c, m); } }),
            _ => {
                self.scene(ui, list(&v, "scene"));
                heading(ui, "The choice");
                quiet(ui, "Both endings keep the direct train from 08 to 12 and every tool. You can change your mind at any time.");
                for e in list(&v, "endings") { card(ui, |ui| {
                    let on = v["ending"] == e["id"];
                    ui.label(s(e, "note"));
                    if on { ui.strong("Chosen."); }
                    let heard = format!("{}{}", s(e, "label"), if on { ", chosen" } else { "" });
                    let input = json!({ "do": "end", "choice": e["id"] });
                    if if v["ending"].is_null() { main_button(ui, can, s(e, "label"), &heard) } else { button(ui, can, s(e, "label"), &heard) } { c.act(|d| step(d, &input)); }
                }); }
                if let Some(m) = ride { start = take(ui, c, m); quiet(ui, "The scene can be replayed whenever you like."); }
            }
        }
        if start { self.shown = Some(1); self.next = None; }

        heading(ui, "Put away or start over");
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Put the case away", "Put the case away") && c.act(|d| step(d, &json!({ "do": "shelve" }))) { (self.shown, self.next, self.sure) = (None, None, false); }
            if !self.sure {
                if button(ui, can, "Start the case over", "Start the case over") { self.sure = true; *c.say = "Starting over erases only the case: the ticket goes back to the booth. Press again to confirm.".into(); }
            } else {
                if button(ui, can, "Erase the case’s progress", "Erase the case’s progress") && c.act(|d| step(d, &json!({ "do": "reset" }))) { (self.shown, self.next, self.sure) = (None, None, false); }
                if button(ui, true, "Keep my progress", "Keep my progress") { self.sure = false; c.say.clear(); }
            }
        });
        quiet(ui, "Putting the case away hides its steps and keeps your progress. Neither button touches a task, a project or a file.");
    }
}
