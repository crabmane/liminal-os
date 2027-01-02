//! The World Directory (station.gd, multiverse.gd, rail_desk.gd): who is where, the lines that leave from
//! there, a ride of twelve real seconds with its ticket, a saved destination, and the doors to the worlds.
//! Also the one place where a copy of a Godot profile is taken in.
use super::*;
use crate::railway::{world_name, Found, Now};
use crate::session::Desk;
use liminal_base::{Res, Value};
use liminal_worlds::multiverse::{self, Multiverse};
use liminal_worlds::rail_desk::{self, Plan};

pub fn board(d: &mut Desk, who: &str, to: &str) -> Res<String> { railway::change(d, |p, m, now| m.board(p, who, to, now.seconds, now.ticks))?; Ok("Journey saved.".into()) }
/// Only the ticket that was looked at: another trip taken since is left alone.
pub fn cancel(d: &mut Desk, who: &str, started: f64) -> Res<String> { railway::change(d, |p, m, now| m.cancel(p, who, started, now.seconds, now.ticks))?; Ok("Journey cancelled; departure stop retained.".into()) }
pub fn save_plan(d: &mut Desk, who: &str, goal: &str, proof: &str) -> Res<String> { railway::change(d, |p, m, _| rail_desk::save_plan(p, m, who, goal, proof))?; Ok("Destination saved; no train boarded.".into()) }

pub fn ticket_line(p: &Profile, m: &mut Multiverse, id: &str, now: Now) -> String {
    let Some(v) = m.visitor(p, id) else { return String::new() };
    let place = world_name(m, text(&v, "world"));
    if text(&v["ride"], "to").is_empty() { return format!("At {place}"); }
    format!("On train from {place} to {} · {}s", world_name(m, text(&v["ride"], "to")), m.remaining(p, id, now.seconds, now.ticks).ceil())
}
fn text<'a>(v: &'a Value, k: &str) -> &'a str { railway::text(v, k) }
pub fn plan_text(m: &Multiverse, plan: &Plan) -> String {
    let stops: Vec<String> = plan.route.iter().map(|id| world_name(m, id)).collect();
    match stops.len() {
        0 => "Remove the saved destination. This does not cancel any train.".into(),
        1 => format!("{}{}.", if plan.riding { "Your current train goes to " } else { "Already at " }, stops[0]),
        _ => format!("{}{}. Next boarding is manual.", if plan.riding { "After the current train: " } else { "Planned route: " }, stops.join(" → ")),
    }
}

/// What one frame shows, read at once.
struct Seen { riders: Vec<(String, String)>, lines: Vec<String>, unreadable: bool, off: bool, at: String, ride: Option<(String, f64)>, stops: Vec<(String, String)>, goal: String, plan: Option<String>, log: Vec<String>, worlds: Vec<(String, String)> }
fn seen(d: &mut Desk, id: &str) -> Seen {
    let clock = d.clock.clone();
    railway::read(d, |p, m, now| {
        let ids = multiverse::rider_ids(p);
        let v = m.visitor(p, id).unwrap_or_default();
        let at = text(&v, "world").to_owned();
        let goal = rail_desk::destination(p, m, id);
        Seen {
            riders: ids.iter().map(|i| (i.clone(), format!("{}{}", who(p, i), if multiverse::may_board(p, i) { "" } else { " · off staff" }))).collect(),
            lines: ids.iter().map(|i| ticket_line(p, m, i, now)).collect(),
            unreadable: m.unreadable, off: !multiverse::may_board(p, id),
            ride: v["ride"]["started"].as_f64().map(|s| (text(&v["ride"], "to").to_owned(), s)),
            stops: m.registry.connections(&at).iter().map(|w| (w.clone(), world_name(m, w))).collect(),
            plan: if goal.is_empty() { None } else { rail_desk::preview_plan(p, m, id, &goal).ok().map(|x| plan_text(m, &x)) },
            log: m.log.iter().rev().map(|r| format!("{} · {} {} {}", when(&clock, (r["at"].as_f64().unwrap_or(0.0) * 1000.0) as i64), who(p, text(r, "rider")), text(r, "name"), world_name(m, text(r, "world")))).collect(),
            worlds: m.registry.worlds().iter().map(|w| (text(w, "id").to_owned(), format!("{}: {}", text(w, "name"), text(w, "description")))).collect(),
            goal, at,
        }
    })
}
#[derive(Default)]
pub struct Network { form: Form, cancelling: Option<(String, f64)>, planned: Option<(String, String, Plan, String)>, found: Option<Found>, recovery_report: Option<(String, Value)> }
impl Tool for Network {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = can(ui, c);
        quiet(ui, "Travel and journals stay in this world, on this computer. A train never starts, stops or resets real work.");
        let first = seen(c.desk, "you");
        let id = self.form.pick(ui, true, "Traveler", &first.riders, "you");
        let v = if id == "you" { first } else { seen(c.desk, &id) };
        let name = v.riders.iter().find(|r| r.0 == id).map_or("", |r| r.1.as_str()).to_owned();
        if v.unreadable { ui.label("The saved travel record uses a format this build cannot read. Travelers are shown at the mall and nothing will be saved over that record."); }
        heading(ui, v.riders.iter().position(|r| r.0 == id).map_or("", |i| v.lines[i].as_str()));
        if let Some((_, started)) = &v.ride {
            if self.cancelling.as_ref() == Some(&(id.clone(), *started)) {
                ui.label("The traveler stays at the departure stop. Tasks and permissions are unchanged.");
                ui.horizontal_wrapped(|ui| {
                    if main_button(ui, can, "Cancel this journey", "Confirm journey cancellation") { c.act(|d| cancel(d, &id, *started)); self.cancelling = None; }
                    if button(ui, true, "Keep the journey", "Keep the journey") { self.cancelling = None; }
                });
            } else if button(ui, can, "Cancel this ticket…", &format!("Review cancelling the ticket of {name}")) { self.cancelling = Some((id.clone(), *started)); }
        } else if v.off { ui.label(multiverse::OFF_STAFF); }
        else {
            ui.horizontal_wrapped(|ui| for (stop, label) in &v.stops { if button(ui, can && !v.unreadable, &format!("Board to {label}"), &format!("Board to {label}")) { c.act(|d| board(d, &id, stop)); } });
            quiet(ui, "A ride takes twelve seconds, and goes on while you look at something else.");
        }
        if let Some(p) = &v.plan { ui.label(p); }
        fold(ui, "rail plan", "Plan a destination", self.planned.is_some(), |ui| {
            quiet(ui, format!("Saves an itinerary for {name}. It never books or cancels a train."));
            let mut list = vec![(String::new(), "No saved destination".to_owned())];
            list.extend(v.worlds.iter().map(|w| (w.0.clone(), w.1.split(':').next().unwrap_or("").to_owned())));
            let goal = self.form.pick(ui, can, "Destination", &list, &v.goal);
            if button(ui, can, "Preview route", "Preview route") {
                match railway::read(c.desk, |p, m, _| rail_desk::preview_plan(p, m, &id, &goal).map(|x| { let t = plan_text(m, &x); (x, t) })) { Ok((x, t)) => self.planned = Some((id.clone(), goal.clone(), x, t)), Err(e) => *c.say = e.0 }
            }
            if let Some((rider, goal, plan, said)) = self.planned.take_if(|x| x.0 == id && x.1 == goal) {
                ui.label(&said);
                if main_button(ui, can, "Save this destination", "Save this destination") { if !c.act(|d| save_plan(d, &rider, &goal, &plan.proof)) { self.planned = None; } }
                else { self.planned = Some((rider, goal, plan, said)); }
            }
        });
        heading(ui, "Where everybody is");
        for (r, l) in v.riders.iter().zip(&v.lines) { ui.label(format!("{} · {l}", r.1)); }

        heading(ui, "The worlds");
        quiet(ui, "Each world's own desk opens from here wherever the traveler is. Riding there is optional.");
        for (w, about) in &v.worlds {
            ui.label(format!("{about}{}", if *w == v.at { if id == "you" { " (You are here.)".into() } else { format!(" ({name} is here.)") } } else { String::new() }));
            for p in PLACES.iter().filter(|p| p.2 == w) { c.door(ui, p.1, p.0); }
        }
        for p in PLACES.iter().filter(|p| p.2.is_empty() && p.0 != "railway") { c.door(ui, p.1, p.0); }
        c.door(ui, "Command Mode", "command");
        quiet(ui, "Renaming, hiring and permitting travelers are still only in the Godot 2D edition.");
        if !v.log.is_empty() { fold(ui, "rail log", format!("Journey log ({})", v.log.len()), false, |ui| for l in &v.log { ui.label(l); }); }

        heading(ui, "What these worlds keep");
        quiet(ui, "One file of this world, railway.json, in the form of a Godot 2D profile. It comes along when a copy of this profile is brought in. The Time Machine does not back it up yet. A Godot profile keeps a colony, a casebook, a Research Lab, wings and night checks of its own; this app has the first three of its own world, and those of a Godot profile stay in its file unseen.");
        fold(ui, "rail recovery check", "Check a local recovery copy", self.recovery_report.is_some(), |ui| {
            quiet(ui, "Only counts are shown. Checking a file does not restore it, run any task or show its private notes.");
            let path = self.form.line(ui, true, "Whole path of recovery JSON to check", 1000, "", "/home/you/recovery/profile.json");
            if self.recovery_report.as_ref().is_some_and(|(old, _)| old != &path) { self.recovery_report = None; }
            if button(ui, !path.trim().is_empty(), "Check this recovery file", "Check this recovery file") {
                self.recovery_report = match railway::check_recovery(&path) {
                    Ok(report) => Some((path, report)),
                    Err(e) => { *c.say = e.0; None }
                };
            }
            if let Some((_, report)) = &self.recovery_report {
                ui.label(format!("Last check of this file: readable paused copy: {} notes, {} tasks ({} queued, {} interrupted on reopen).", n(report, "notes"), n(report, "tasks"), n(report, "queued"), n(report, "interrupted_on_reopen")));
                quiet(ui, "Nothing was restored. Close the writer first and check again if the file changes. An older build may not be able to open it.");
            }
        });
        fold(ui, "rail import", "Import a Godot 2D profile or paused recovery copy, or restore a railway backup", self.found.is_some(), |ui| self.import(ui, c));
        fold(ui, "rail recovery export", "Save a railway recovery copy", false, |ui| {
            quiet(ui, "Exports only this world's railway record, including any notes and journals. The file is not encrypted; choose a private new folder. The task board is paused and the worker approval is removed. The desktop databases and project files are not included.");
            let folder = self.form.line(ui, can, "New folder for railway recovery copy", 1000, "", "/home/you/railway-recovery");
            if button(ui, can && railway::used(c.desk) && !folder.trim().is_empty(), "Save paused railway recovery", "Save paused railway recovery") {
                c.act(|d| railway::export_recovery(d, &folder));
            }
        });
    }
    fn left(&mut self) { self.found = None; self.recovery_report = None; }
}
impl Network {
    fn import(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "The file is read once and never written. Close the Godot edition first. Nothing is taken before you have seen what is in it.");
        let path = self.form.line(ui, can, "Whole path of Godot profile or recovery JSON", 1000, "", "/home/you/…/colony-v1.json or profile.json");
        if self.found.as_ref().is_some_and(|f| !f.restoring() && f.from != path.trim()) { self.found = None; }
        if button(ui, can && !path.trim().is_empty(), "Read this file", "Read this Godot profile") { self.found = match railway::look_in(&path) { Ok(f) => { *c.say = "Read. Nothing was taken yet.".into(); Some(f) } Err(e) => { *c.say = e.0; None } }; }
        if button(ui, can, "Review latest backup", "Review this world's latest railway backup") {
            self.found = match railway::previous(c.desk) {
                Ok(f) => { *c.say = "Review the backup before restoring it.".into(); Some(f) }
                Err(e) => { *c.say = e.0; None }
            };
        }
        let Some(found) = self.found.take() else { return };
        ui.label(format!("In {}:", found.from));
        for l in &found.lines { ui.label(l); }
        let used = railway::used(c.desk);
        if used { ui.label("A verified backup of the current railway profile will be saved before replacement."); }
        quiet(ui, "The imported task board stays paused. A worker approval cannot carry over.");
        let mut keep = true;
        ui.horizontal_wrapped(|ui| {
            let label = match (found.restoring(), used) {
                (true, true) => "Back up current profile and restore",
                (true, false) => "Restore this railway backup",
                (false, true) => "Back up current profile and import",
                (false, false) => "Take this copy",
            };
            if main_button(ui, can && !found.busy, label, label) { keep = !c.act(|d| railway::take(d, &found, used)); }
            if button(ui, true, "Leave it", "Leave this Godot profile") { keep = false; }
        });
        if keep { self.found = Some(found); }
    }
}
