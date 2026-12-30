//! Crew Quarters: a saved pairing is a real record, a suggestion for future reviews. Friendships, home
//! scenes and the bench are a simulation kept in the colony save, labelled so. Nothing here starts or
//! changes a task. Counterpart of `src/ui/crew-panel.mjs` and `src/ui/crew-routines.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, json, Res, Value};
use liminal_core::crew_life::{pair_key, CrewLife};

type Day = [&'static str; 4];
const NIGHT: &str = "Asleep at home";
const NAMED: [(&str, Day); 3] = [
    ("june", ["Hunting old shop directories along the Infinite Mall", "Filing the day’s directories in the Archive", "At home, comparing two directories of the same floor", NIGHT]),
    ("kit", ["Sketching platforms at the Hypernet Transit Hub", "Building a tiny train station at the workbench", "At home, painting a tiny signal box", NIGHT]),
    ("moss", ["Asleep at home after the night round", "At home, reading garden notes", "Watering the conservatory beds", "Tending the night-blooming flowers"]),
];
const BY_PROFESSION: [(&str, Day); 6] = [
    ("Architect", ["Walking the Nexus plaza with a sketchbook", "Looking over the Dreamscape gardens", "At home, redrawing a floor plan", NIGHT]),
    ("Engineer", ["Tidying the workbench", "Watching the trains come in", "At home, mending a lamp", NIGHT]),
    ("Oracle", ["Reading the morning sky log", "Browsing the Archive stacks", "At home with a pot of tea", "Stargazing from the Observatory steps"]),
    ("Sentinel", ["Asleep at home after the night round", "At home, oiling the lantern", "Walking the Midnight District rounds", "Keeping the night watch"]),
    ("Archivist", ["Shelving returns in the Archive", "Browsing the Infinite Mall bookstalls", "At home, labelling boxes", NIGHT]),
    ("Caretaker", ["Watering the glasshouse beds", "Sweeping the pool courtyard", "At home, sorting seeds", NIGHT]),
];
const OTHER: Day = ["At home, having breakfast", "Out for a walk around the Nexus", "At home for the evening", NIGHT];
/// What a crew member with nothing open is doing at an hour of the clock. A simulation, never read when work starts.
pub fn off_duty(name: &str, profession: &str, hour: i8) -> &'static str {
    let day = NAMED.iter().find(|x| x.0 == name.trim().to_lowercase()).or_else(|| BY_PROFESSION.iter().find(|x| x.0 == profession)).map_or(&OTHER, |x| &x.1);
    day[slot(hour)]
}
fn slot(hour: i8) -> usize { match hour { 6..=11 => 0, 12..=17 => 1, 18..=21 => 2, _ => 3 } }
/// The district they do it in, for the colony map: the same simulation.
pub fn off_duty_place(name: &str, profession: &str, hour: i8) -> &'static str {
    let day: [&str; 4] = match (name.trim().to_lowercase().as_str(), profession) {
        ("june", _) => ["mall", "archive", "residential", "residential"], ("kit", _) => ["hypernet", "engineering", "residential", "residential"], ("moss", _) => ["residential", "residential", "botanical", "botanical"],
        (_, "Architect") => ["nexus", "dreamscape", "residential", "residential"], (_, "Engineer") => ["engineering", "hypernet", "residential", "residential"], (_, "Oracle") => ["observatory", "archive", "residential", "observatory"],
        (_, "Sentinel") => ["residential", "residential", "midnight", "midnight"], (_, "Archivist") => ["archive", "mall", "residential", "residential"], (_, "Caretaker") => ["botanical", "residential", "residential", "residential"],
        _ => ["residential", "nexus", "residential", "residential"],
    };
    day[slot(hour)]
}
fn job(x: &str) -> &str { match x { "approval" => "waiting for your approval", "waiting" => "waiting on another task", x => x } }

fn life(d: &Desk) -> &CrewLife { &d.stores().life }
pub fn quarters(d: &Desk) -> Res<Value> {
    let h = d.harness();
    let agents: Vec<Value> = h.agents()?.iter().map(|a| a.to_json()).collect();
    let tasks: Vec<Value> = h.tasks(200)?.iter().map(|t| json!({ "agentId": t.agent_id, "title": t.title, "status": t.status })).collect();
    life(d).view(&json!({ "agents": agents, "tasks": tasks, "reviews": h.crew_reviews()?, "pairings": h.pairings()? }))
}
fn both(x: &Value) -> String { format!("{} and {}", s(&x["a"], "name"), s(&x["b"], "name")) }
fn ids(x: &Value) -> Value { json!({ "a": x["a"]["id"], "b": x["b"]["id"] }) }
/// The record is saved first. If the harness refuses it, nothing is offered.
pub fn pair(d: &mut Desk, p: &Value) -> Res<String> { d.may()?; d.harness().save_pairing(&ids(p))?; life(d).offer(&ids(p))?; Ok(format!("Pairing of {} saved as a suggestion for future reviews. A shared scene at home is on offer (simulation).", both(p))) }
pub fn unpair(d: &mut Desk, p: &Value) -> Res<String> { d.may()?; d.harness().remove_pairing(&ids(p))?; Ok(format!("Pairing of {} removed. Their friendship is unchanged.", both(p))) }
pub fn offer(d: &mut Desk, p: &Value) -> Res<String> {
    d.may()?;
    let key = pair_key(s(&p["a"], "id"), s(&p["b"], "id"));
    if !d.harness().pairings()?.iter().any(|x| x["key"] == key.as_str()) { fail!("A shared scene is offered to a saved pairing. Save the pairing first."); }
    life(d).offer(&ids(p))?;
    Ok(format!("A shared scene at home is on offer for {} (simulation).", both(p)))
}
pub fn story(d: &mut Desk, p: &Value, part: &str, to: &str, done: &str) -> Res<String> { d.may()?; let mut x = ids(p); x["part"] = part.into(); x["to"] = to.into(); life(d).choose(&x)?; Ok(format!("{done} (simulation).")) }
pub fn forget(d: &mut Desk, p: &Value) -> Res<String> { d.may()?; if !life(d).forget(&ids(p))? { fail!("Nothing has been offered to that pair."); } Ok(format!("Friendship of {} forgotten (simulation). Their pairing is unchanged.", both(p))) }

#[derive(Default)]
pub struct Crew { kept: Kept<Value> }
/// The part of a pair's page that is only a story.
fn home(ui: &mut Ui, c: &mut Ctx<'_>, p: &Value) {
    let (can, b, st, who) = (c.can(), &p["bond"], &p["bond"]["story"], both(p));
    let (thing, about) = (word(&st["decoration"][0]), word(&st["decoration"][1]));
    let chosen = std::cell::RefCell::new(None);
    let row = |ui: &mut Ui, all: &[(&str, String, &str, &str, String)]| { ui.horizontal_wrapped(|ui| for (shown, heard, part, to, done) in all { if button(ui, can, shown, heard) { *chosen.borrow_mut() = Some(((*part).to_owned(), (*to).to_owned(), done.clone())); } }); };
    card(ui, |ui| {
        ui.strong(format!("Simulation · at home · {}", s(st, "title")));
        match s(b, "scene") {
            "offered" => { ui.label("A shared scene is on offer. It is cosmetic and can be skipped."); row(ui, &[("Watch the scene", format!("Watch the scene of {who}"), "scene", "watched", "Scene watched".into()), ("Skip the scene", format!("Skip the scene of {who}"), "scene", "skipped", "Scene skipped".into())]); }
            "watched" => for l in list(st, "lines") { ui.label(word(l)); },
            _ => { ui.label("Scene skipped."); row(ui, &[("Watch it after all", format!("Watch the scene of {who}"), "scene", "watched", "Scene watched".into())]); }
        }
        let place = |shown| (shown, format!("Place the decoration of {who} at home"), "decoration", "placed", format!("{thing} placed at home"));
        let store = |shown, verb: &str| (shown, format!("{verb} the decoration of {who}{}", if verb == "Keep" { " in storage" } else { "" }), "decoration", "stored", format!("{thing} put in storage"));
        match s(b, "decoration") {
            "offered" => { ui.label(format!("New room decoration on offer: {thing}.")); row(ui, &[place("Place it at home"), store("Keep it in storage", "Keep")]); }
            "placed" => { ui.label(format!("At home: {thing}. {about}")); row(ui, &[store("Store it", "Store")]); }
            _ => { ui.label(format!("In storage: {thing}.")); row(ui, &[place("Place it at home")]); }
        }
        let hold = |shown| (shown, format!("Hold the debrief of {who}"), "bench", "held", "Debrief held".into());
        match s(b, "bench") {
            "offered" => { ui.label("Optional debrief in the Botanical District: a shared story and a bench to return to."); row(ui, &[hold("Hold the debrief"), ("Skip the debrief", format!("Skip the debrief of {who}"), "bench", "skipped", "Debrief skipped".into())]); }
            "held" => { ui.label(format!("Botanical District: {}. {}", word(&st["bench"][0]), word(&st["bench"][1]))); }
            _ => { ui.label("Debrief skipped."); row(ui, &[hold("Hold it after all")]); }
        }
        if button(ui, can, "Forget this friendship", &format!("Forget the friendship of {who}")) { c.act(|d| forget(d, p)); }
    });
    if let Some((part, to, done)) = chosen.into_inner() { c.act(|d| story(d, p, &part, &to, &done)); }
}
impl Tool for Crew {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "Two records, kept apart. A saved pairing is a real record: a suggestion for future reviews, shown in Command Mode. It assigns nothing. Friendships, home scenes and decorations are a simulation kept in the colony save. They never start, delay or change work, and you can change either at any time.");
        let v = match self.kept.get(c.desk.stamp, || quarters(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The crew could not be read. {e}")); return; } };
        let hour = c.desk.clock.local(c.desk.clock.now()).hour();
        heading(ui, "Crew");
        let crew = list(v, "crew");
        if crew.is_empty() { quiet(ui, "No agents yet. Start the crew of three (June, Kit and Moss) in Command Mode."); c.door(ui, "Open Command Mode", "command"); }
        for x in crew { card(ui, |ui| {
            ui.strong(format!("{} · {} · {}", s(x, "name"), s(x, "profession"), if x["scripted"] == true { "scripted, not AI" } else { "AI agent" }));
            let (j, last) = (&x["job"], &x["last"]);
            if !j.is_null() { ui.label(format!("Job: “{}” · {}", s(j, "title"), job(s(j, "status")))); return; }
            ui.label(format!("Idle: no open task.{}", if last.is_null() { String::new() } else { format!(" Last: “{}” · {}.", s(last, "title"), s(last, "status")) }));
            if ["idle", "completed", "offline"].contains(&s(x, "state")) { quiet(ui, format!("Off duty (simulation): {}.", off_duty(s(x, "name"), s(x, "profession"), hour))); }
        }); }
        heading(ui, "Pairings");
        quiet(ui, "A pairing can be saved after one of the two has completed a review of the other’s finished work. Skills are shown by reviewed work, not by friendship.");
        let pairs = list(v, "pairs");
        if pairs.is_empty() { quiet(ui, "No completed reviews yet. An agent’s review of another’s finished work is recorded when one hands it to the other. The Automation Plant runs review workflows."); }
        for p in pairs { card(ui, |ui| {
            let (who, saved, r) = (both(p), p["saved"] == true, &p["review"]);
            ui.strong(format!("{who}{}", if saved { " · saved pairing" } else { "" }));
            ui.label(if r.is_null() { "No completed review on record.".into() } else { format!("Completed review: {} reviewed {}’s finished work (“{}”) through {}.{}", s(r, "reviewer"), s(r, "author"), s(r, "title"), s(r, "via"), if n(r, "count") > 1 { format!(" {} reviews on record.", n(r, "count")) } else { String::new() }) });
            if saved { if button(ui, can, "Remove pairing", &format!("Remove the pairing of {who}")) { c.act(|d| unpair(d, p)); } }
            else if main_button(ui, can, "Save pairing for future reviews", &format!("Save the pairing of {who} for future reviews")) { c.act(|d| pair(d, p)); }
            if !p["bond"].is_null() { home(ui, c, p); } else if saved && button(ui, can, "Offer a shared scene", &format!("Offer a shared scene to {who}")) { c.act(|d| offer(d, p)); }
        }); }
    }
}
