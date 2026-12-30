//! Performance profiles: a named set of choices that exist already, put to work only when its button is
//! pressed, with one undo while the page's world is open. Counterparts: `src/desktop/profile-api.js`
//! and `src/ui/profile-section.mjs`. This window does not follow effects and the first view of the
//! colony map yet, and it cannot tell when it is drawn without a graphics card; the page says the first.
use super::parts::*;
use super::Ctx;
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, json, Res, Value};
use liminal_core::telemetry::Readings;
use liminal_core::{city_prefs, display, profiles};
use liminal_core::profiles::{profile_of, recommend, LABELS, PROFILES, VALUE_LABELS};

const FACTS: &str = "profiles:facts";
fn said(k: &str, v: &Value) -> String {
    match v.as_bool() { Some(true) => "on".into(), Some(false) => "off".into(), None => VALUE_LABELS.iter().find(|x| x.0 == k).and_then(|x| x.1.iter().find(|y| *v == y.0)).map_or_else(|| word(v), |y| y.1.into()) }
}
/// `{display, city, tasks}` as they are saved.
fn now(d: &Desk) -> Value { json!({ "display": display::load(&d.root), "city": city_prefs::load(&d.root), "tasks": profiles::load_tasks(&d.root).tasks }) }
fn write_one(d: &mut Desk, part: &str, change: &Value) -> Res<()> {
    match part {
        "tasks" => d.set_tasks(change.as_i64().unwrap_or(0)),
        "display" => display::save(&d.root, &display::merge(&display::load(&d.root), change, false)).map(|_| ()),
        _ => city_prefs::save(&d.root, &city_prefs::merge(&city_prefs::load(&d.root), change)?).map(|_| ()),
    }
}
/// Writes what `change` has for the three files. If one fails, what was written is put back.
fn write(d: &mut Desk, change: &Value, back: &Value) -> Res<()> {
    let mut done: Vec<&str> = Vec::new();
    for part in ["tasks", "display", "city"].into_iter().filter(|p| !change[*p].is_null()) {
        if let Err(e) = write_one(d, part, &change[part]) { for p in done { let _ = write_one(d, p, &back[p]); } return Err(e); }
        done.push(part);
    }
    Ok(())
}
/// Only what differs: the new values, the old ones for undo, and each change in words.
fn difference(d: &Desk, want: &Value) -> (Value, Value, Vec<String>) {
    let (have, mut next, mut old, mut changed) = (now(d), json!({}), json!({}), Vec::new());
    let label = |k: &str| LABELS.iter().find(|l| l.0 == k).map_or(k.to_owned(), |l| l.1.to_owned());
    for part in ["display", "city"] {
        for (k, v) in want[part].as_object().into_iter().flatten() {
            let from = &have[part][k];
            if from == v { continue; }
            (next[part][k], old[part][k]) = (v.clone(), from.clone());
            changed.push(format!("{}: {} to {}", label(k), said(k, from), said(k, v)));
        }
    }
    if !want["tasks"].is_null() && want["tasks"] != have["tasks"] { changed.push(format!("{}: {} to {}", label("tasks"), word(&have["tasks"]), word(&want["tasks"]))); (next["tasks"], old["tasks"]) = (want["tasks"].clone(), have["tasks"].clone()); }
    (next, old, changed)
}
fn told(changed: &[String]) -> String { if changed.is_empty() { "Nothing had to change.".into() } else { format!("{}.", changed.join(". ")) } }
/// Puts a profile to work. Answers what was changed, and what to write to take it back.
pub fn put(d: &mut Desk, id: &str) -> Res<(String, Option<Value>)> {
    d.may()?;
    let Some(p) = PROFILES.iter().find(|p| p.id == id) else { fail!("Choose a profile from the list.") };
    let mut want = p.json();
    if want["display"].is_null() { fail!("Headless has no window settings. Run “npm run harness -- run --watch” in a terminal."); }
    // Safe mode refuses a graphics choice at City Hall, so a profile does not make one either.
    let preset = want["city"]["preset"].clone();
    if d.safe { if let Some(c) = want["city"].as_object_mut() { c.remove("preset"); } }
    let (next, old, mut changed) = difference(d, &want);
    write(d, &next, &old)?;
    let back = (!changed.is_empty()).then_some(old);
    let held = d.safe && now(d)["city"]["preset"] != preset;
    if held { changed.push("City graphics: not changed, because safe mode keeps the city a 2D map until you restart".into()); }
    Ok((format!("{} is set{}. {}", p.name, if held { ", except for the city’s graphics" } else { "" }, told(&changed)), back))
}
pub fn undo(d: &mut Desk, before: &Value) -> Res<String> {
    d.may()?;
    let (next, old, changed) = difference(d, before);
    write(d, &next, &old)?;
    Ok(format!("The last profile change is undone. {}", told(&changed)))
}

#[derive(Default)]
pub struct Profiles { before: Option<Value>, asked: bool, /** What this computer's own readings suggest. */ best: Option<Value> }
impl Profiles {
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        // The cards are asked on a thread of their own, so the page never waits for them.
        if !self.asked && c.can() { self.asked = true; let _ = c.desk.errand(FACTS, || Ok(facts())); }
        if let Some(Ok(f)) = c.desk.back(FACTS) { self.best = Some(recommend(&f)); }
        let have = now(c.desk);
        let mine = profile_of(&have["display"], &have["city"], &have["tasks"]);
        ui.label(PROFILES.iter().find(|p| p.id == mine).map_or("Your settings are custom: they match no profile.".into(), |p| format!("Your settings match: {}.", p.name)));
        quiet(ui, "A profile changes effects, the colony map, the city’s graphics and street scenery, and agent tasks at once. It never changes motion, light, size, sound or pins. Nothing is applied until you press its button. This window follows the city and the number of agent tasks; effects and the colony map’s first view are saved, and it does not follow them yet.");
        if self.best.is_none() { quiet(ui, if c.desk.out(FACTS) { "Reading this computer…" } else { "This computer’s readings were not available, so no profile is recommended." }); }
        if let Some(b) = self.before.clone() { if button(ui, c.can(), "Undo the last profile change", "Undo the last profile change") && c.act(|d| undo(d, &b)) { self.before = None; } }
        for p in &PROFILES { card(ui, |ui| {
            ui.strong(p.name);
            quiet(ui, p.line);
            if p.id == mine { ui.label("Your settings now."); }
            if let Some(b) = self.best.as_ref().filter(|b| b["id"] == p.id) { ui.label(format!("Recommended for this computer: {}", s(b, "reason"))); }
            if p.id != "headless" { let w = format!("Use {}", p.name); if button(ui, c.can(), &w, &w) { let mut back = None; if c.act(|d| { let (t, b) = put(d, p.id)?; back = b; Ok(t) }) && back.is_some() { self.before = back; } } }
        }); }
    }
}
fn facts() -> Value {
    let r = Readings::measure();
    let mb = |b: Option<f64>| b.map(|b| (b / 1_048_576.0).round());
    json!({ "cards": liminal_harness::graphics::graphics_cards(&[]), "cpus": r.cpus, "totalMB": mb(r.total), "platform": r.platform, "arch": r.arch })
}
