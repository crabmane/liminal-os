//! SOMNIA (somnia_panel.gd and the field journal of station.gd): the journal of three sites, an outpost
//! planned from a seed, who was given which room, and a made-up day there. Follow-ups of the task board
//! are only read: queueing one is left out, since that board runs nothing here.
use super::*;
use crate::session::Desk;
use liminal_base::{Res, Value};
use liminal_worlds::{multiverse::SITES, somnia::{self as store, Outpost}, somnia_life as life};

const NAMES: [&str; 3] = ["East Gardens", "Quiet Stacks", "Skylight Lookout"];
pub fn note(d: &mut Desk, site: &str, notes: &str) -> Res<String> { railway::change(d, |p, m, _| m.record_site(p, site, notes))?; Ok("Site journal saved locally.".into()) }
pub fn plan(d: &mut Desk, seed: &str, clear: bool) -> Res<String> { railway::change(d, |p, _, _| store::regenerate(p, seed, clear))?; Ok("Outpost saved locally.".into()) }
/// An empty room takes the one given back.
pub fn give(d: &mut Desk, who: &str, room: &str) -> Res<String> { railway::change(d, |p, _, _| if room.is_empty() { store::unassign(p, who) } else { store::assign(p, who, room) })?; Ok("Room assignment saved; real work is unchanged.".into()) }
pub fn pass_day(d: &mut Desk, gather: &str) -> Res<String> { railway::change(d, |p, _, _| life::pass_day(p, gather))?; Ok("A made-up day passed. No real work changed.".into()) }
pub fn start_here(d: &mut Desk) -> Res<String> { railway::change(d, |p, _, _| life::start_here(p))?; Ok("A new made-up routine is saved for this outpost.".into()) }

fn bay(r: &store::Room) -> String { format!("Bay {}-{}", r.x + 1, r.y + 1) }
fn rooms(ui: &mut Ui, o: &Outpost) { for r in &o.rooms { ui.label(format!("{} · {}", bay(r), r.title)); } }
#[derive(Default)]
pub struct Somnia { form: Form, seen: Option<(Outpost, bool)> }
impl Tool for Somnia {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        quiet(ui, "Keep expedition observations in this local world. The crew and their work stay the same.");
        let (sites, now, given, crew, pairs, today) = railway::read(c.desk, |p, m, _| {
            let b = railway::board(p);
            (SITES.map(|s| m.sites.get(s).and_then(Value::as_str).unwrap_or("").to_owned()), store::layout(p), store::assignments(p), store::crew_ids(p).into_iter().map(|i| { let n = who(p, &i); (i, n) }).collect::<Vec<_>>(),
                store::collaborations(p, &b).iter().map(|x| format!("{}: #{} {} · {} · {}, then #{} {} · {} · {}", if x["complete"] == true { "Both tasks completed" } else { "Not completed" }, n(x, "first_id"), who(p, s(x, "first_crew")), s(x, "first_room"), s(x, "first_state"), n(x, "next_id"), who(p, s(x, "next_crew")), s(x, "next_room"), s(x, "next_state"))).collect::<Vec<_>>(), life::view(p))
        });
        heading(ui, "Field journal");
        for ((site, name), was) in SITES.iter().zip(NAMES).zip(&sites) { fold(ui, ("site", site), if was.is_empty() { format!("{name} · nothing written") } else { name.to_owned() }, false, |ui| {
            let words = self.form.area(ui, can, &format!("Notes on {name}"), 2000, was, "Up to 2,000 characters");
            if button(ui, can && words != *was, "Save these notes", &format!("Save the notes on {name}")) { c.act(|d| note(d, site, &words)); }
        }); }

        heading(ui, "Outpost planner");
        quiet(ui, "Plans a local outpost from a seed. A room is a plan, not where somebody really is, what they may use or what they do.");
        let Some(now) = now else { ui.label("The saved outpost uses a format this build cannot read. Nothing was changed."); return };
        ui.label(format!("Active seed: {}", now.seed));
        rooms(ui, &now);
        let seed = self.form.line(ui, can, "New outpost seed", 64, "", "Any words on one line");
        if button(ui, can && !seed.trim().is_empty(), "Preview this outpost", "Preview this outpost") { self.seen = match railway::read(c.desk, |p, _, _| store::preview(p, &seed)) { Ok(x) => Some(x), Err(e) => { *c.say = e.0; None } }; }
        if let Some((o, clears)) = self.seen.take() { card(ui, |ui| {
            ui.label(format!("Seed: {}", o.seed));
            rooms(ui, &o);
            if clears { ui.label("Applying this seed clears the room assignments. It does not change journeys or tasks."); }
            let mut keep = true;
            ui.horizontal_wrapped(|ui| {
                let label = if clears { "Replace the layout and clear assignments" } else { "Apply this layout" };
                if main_button(ui, can, label, label) { keep = !c.act(|d| plan(d, &o.seed, clears)); if !keep { self.form.clear(); } }
                if button(ui, true, "Leave it", "Leave this outpost") { keep = false; }
            });
            if keep { self.seen = Some((o, clears)); }
        }); }
        let mut list = vec![(String::new(), "No room".to_owned())];
        list.extend(now.rooms.iter().map(|r| (r.id.clone(), format!("{} · {}", r.title, bay(r)))));
        for (id, name) in &crew { if let Some(room) = pick(ui, can, &format!("Room plan for {name}"), &list, given.get(id).and_then(Value::as_str).unwrap_or("")) { c.act(|d| give(d, id, &room)); } }

        heading(ui, "Crew collaboration");
        quiet(ui, "Tasks that follow one of somebody else, on the board that came with a Godot profile, where both have a room. An order of tasks sends no output along. Preparing a follow-up is left out: give work out in Command Mode.");
        if pairs.is_empty() { quiet(ui, "No such pair is on that board."); }
        for p in &pairs { ui.label(p); }
        c.door(ui, "Command Mode", "command");

        heading(ui, "Outpost life (made up)");
        quiet(ui, "A story about this outpost, not a record of work. No crew member, task, clock or model is behind it. A day passes only when you ask.");
        let today = match today { Ok(t) => t, Err(e) => { ui.label(e.0); return; } };
        if !s(&today, "elsewhere").is_empty() {
            ui.label(format!("The saved routine belongs to the outpost “{}”, day {}. Starting one here replaces it.", s(&today, "elsewhere"), n(&today, "day")));
            if button(ui, can, "Replace it with this outpost's first day", "Replace it with this outpost's first day") { c.act(start_here); }
            return;
        }
        ui.label(if n(&today, "day") > 0 { format!("Day {}", n(&today, "day")) } else { "Before the first day".into() });
        ui.label(life::SUPPLIES.iter().map(|(id, name)| format!("{name}: {}", n(&today["stock"], id))).collect::<Vec<_>>().join(" · "));
        ui.horizontal_wrapped(|ui| for (id, name) in life::SUPPLIES { let label = format!("Gather {} and let a day pass", name.to_lowercase()); if button(ui, can, &label, &label) { c.act(|d| pass_day(d, id)); } });
        for r in super::super::parts::list(&today, "rooms") { ui.label(format!("{} · {}", s(r, "title"), s(r, "line"))); }
    }
}
