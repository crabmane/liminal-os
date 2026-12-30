//! City Hall: the whole city as a list (src/ui/city/panel.mjs and settings.mjs). Every building that opens
//! a tool has a button here, so nothing in the city needs walking to reach. The choices for this computer
//! are kept beside the worlds; what is changed in the city goes through liminal-core's city store. Of the
//! building tools (build.mjs) only the theme, a building's name, and an agent's workplace and home are
//! here: placing, landscaping, furniture, models and layout files still belong to the desktop edition.
use super::parts::{button, heading, line, main_button, options, pick, quiet, Kept};
use super::{Ctx, Tool};
use crate::city::closed_reason;
use crate::city_life::now_ms;
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{Res, Value};
use liminal_city::atmosphere::{CLOCKS, SEASON_CHOICES, STRANGE_NOTE, WEATHERS};
use liminal_city::districts::districts;
use liminal_city::generate::{directory, Building};
use liminal_city::people::{people_of, Person};
use liminal_city::scenes::{scenes_at, scenes_of, OVERLAYS};
use liminal_city::types::{opens_of, type_of, Opens};
use liminal_core::city_prefs::{self, ACTIONS, MODES, PRESETS, RESERVED, STREET_LIFE};
use liminal_core::city_store::{is_damaged, CityStore, Saved};
use serde_json::json;

fn store(d: &Desk) -> Res<CityStore<'_>> { CityStore::of(d.stores().layout.db(), d.clock.clone()) }
struct View { saved: Saved, all: Vec<Building>, staff: Vec<Person>, work: Vec<(String, String, String)>, undo: bool }
fn view(d: &Desk) -> Res<View> {
    let (s, state) = (store(d)?, crate::city_view::whole_record(d)?);
    let (saved, undo) = (s.read()?, s.state()?["canUndo"] == true);
    let all = directory(&saved.seed, Some(&saved.edits));
    let staff = people_of(&state, &all, Some(&saved.edits));
    let scenes = scenes_of(&state, now_ms());
    let work = all.iter().filter_map(|b| { let on: Vec<_> = scenes_at(b, scenes.as_ref()?, &staff).into_iter().filter(|s| s.on).map(|s| s.line).collect(); (!on.is_empty()).then(|| (b.id.clone(), b.name.clone(), on.join(" "))) }).collect();
    Ok(View { saved, all, staff, work, undo })
}
/// Changes one choice for this computer. A key map that cannot be used is refused with the reason.
pub fn choose(d: &mut Desk, change: &Value) -> Res<String> {
    if d.safe && !change["preset"].is_null() { liminal_base::fail!("{}", crate::safe_start::SAFE_CITY); }
    let next = city_prefs::merge(&city_prefs::load(&d.root), change)?;
    city_prefs::save(&d.root, &next)?;
    Ok("Kept for this computer.".into())
}
pub fn undo(d: &mut Desk) -> Res<String> { store(d)?.undo()?; Ok("Last city change undone.".into()) }
pub fn reset(d: &mut Desk) -> Res<String> { store(d)?.reset()?; Ok("The city starts again from its seed. An unreadable copy is kept in this world's file.".into()) }
pub fn set_theme(d: &mut Desk, id: &str) -> Res<String> { store(d)?.set_theme(&id.into())?; Ok(format!("The city's theme is now {}.", liminal_city::looks::theme(id).map_or(id, |t| t.name))) }
pub fn rename(d: &mut Desk, id: &str, name: &str) -> Res<String> { store(d)?.alter(&id.into(), &json!({ "name": name }))?; Ok(format!("It is called {} now.", name.trim())) }
/// An agent's workplace or home, or "" for the one its profession gives it.
pub fn settle(d: &mut Desk, agent: &str, building: &str, home: bool) -> Res<String> {
    let to = if building.is_empty() { Value::Null } else { building.into() };
    if home { store(d)?.house(&agent.into(), &to)?; } else { store(d)?.assign(&agent.into(), &to)?; }
    Ok(if home { "Home changed. It changes where the character stands, nothing it may do." } else { "Workplace changed. It changes where the character stands, nothing it may do." }.into())
}
/// Gives an action one key in place of those it had.
pub fn rekey(d: &mut Desk, action: &str, key: &str) -> Res<String> {
    let mut keys = city_prefs::load(&d.root)["keys"].clone();
    keys[action] = json!([key]);
    choose(d, &json!({ "keys": keys }))?;
    let label = ACTIONS.iter().find(|a| a.0 == action).map_or(action, |a| a.1);
    Ok(format!("“{label}” is now {}.", city_prefs::key_label(key)))
}
fn preset_words(id: &str) -> String {
    match id {
        "auto" => "Best for this device".into(), "flat" => "2D map (lightest)".into(),
        id => liminal_city::scene::preset(id).map_or(id.into(), |p| p.label.to_owned()),
    }
}
fn words(id: &str) -> String { match id { "local" => "Follow this computer's clock".into(), "auto" => "Automatic".into(), "auto-south" => "By the calendar (southern)".into(), id => { let mut s = id.to_owned(); s[..1].make_ascii_uppercase(); s } } }

#[derive(Default)]
pub struct Hall { kept: Kept<View>, filter: String, /** The action that waits for its new key. */ waits: Option<String>, sure: bool, chosen: String, name: String, agent: String }
impl Tool for Hall {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || view(c.desk)) {
            Ok(v) => v,
            // The one way back that cannot fail: the city from its seed. The unreadable copy is kept.
            Err(e) => { ui.label(&e.0); if is_damaged(e) && main_button(ui, can, "Start the city again from its seed", "Start the city again from its seed") { c.act(reset); } return; }
        };
        quiet(ui, "The Infinite City is the same app laid out as streets. Every building that opens something is listed here, so you never have to walk to reach a tool.");
        let mut go = None;
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, true, "Enter the city", "Enter the city") { go = Some("city:".to_owned()); }
            if v.undo && button(ui, can, "Undo last city change", "Undo last city change") { c.act(undo); }
        });
        let e = &v.saved.edits;
        quiet(ui, format!("Seed “{}” · {} named buildings · {} placed, {} changed, {} removed by you. Blocks come back from the seed; only your changes are saved.", v.saved.seed, v.all.len(), e.buildings.len(), e.overrides.len(), e.removed.list().len()));

        heading(ui, "People");
        quiet(ui, if v.staff.is_empty() { "No agent is on staff in this world, so the city has no people of its own. Passers-by in the street are scenery and are not listed." } else { "Every agent on staff, from recorded state. An idle agent is shown idle; nobody here is made up. Passers-by in the street are scenery and are not listed." });
        for p in &v.staff {
            let at = v.all.iter().find(|b| b.id == p.place.building_id).map_or("its workplace", |b| &b.name);
            ui.label(format!("{} {} {at}.", p.line, if p.place.inside { "Inside" } else { "By the door of" }));
            ui.horizontal(|ui| {
                if button(ui, true, "Go there", &format!("Go to {} in the city", p.name)) { go = Some(format!("city:agent:{}", p.id)); }
                if button(ui, true, "About", &format!("About {}: its record", p.name)) { go = Some(format!("city:about:{}", p.id)); }
            });
        }
        heading(ui, "At work now");
        quiet(ui, if v.work.is_empty() { "No scene is on: no two agents on one project, no open task, no failed task in the last day, and nothing else the city shows." } else { "What the app recorded, as the city shows it: a lit sign over a door stands for one of these lines. A sign goes dark when the record no longer says so." });
        for (id, name, lines) in &v.work { ui.label(format!("{name} · {lines}")); if button(ui, true, "Go there", &format!("Go to {name} in the city")) { go = Some(format!("city:go:{id}")); } }
        heading(ui, "A game");
        quiet(ui, "Lamp Round stands in the Arcade of the Entertainment District. It reads and changes nothing in this app, and keeps no score.");
        if button(ui, true, "Play Lamp Round", "Play Lamp Round") { go = Some("city:play".into()); }

        heading(ui, "Arrange the city");
        quiet(ui, "Placing buildings, landscaping, furniture, 3D models and layout files are still in the desktop edition; what was made there is shown here.");
        let themes = options(liminal_city::looks::themes().iter().map(|t| (t.id, t.name)));
        if let Some(t) = pick(ui, can, "Theme", &themes, e.theme) { c.act(|d| set_theme(d, &t)); }
        let places = options(v.all.iter().map(|b| (b.id.as_str(), b.name.as_str())));
        if let Some(b) = pick(ui, can, "Building to rename", &places, &self.chosen) { self.name = v.all.iter().find(|x| x.id == b).map_or(String::new(), |b| b.name.clone()); self.chosen = b; }
        if !self.chosen.is_empty() {
            line(ui, can, "Its name", &mut self.name, 60, "");
            if button(ui, can, "Rename", "Rename this building") { let (id, name) = (self.chosen.clone(), self.name.clone()); c.act(|d| rename(d, &id, &name)); }
        }
        if !v.staff.is_empty() {
            let staff = options(v.staff.iter().map(|p| (p.id.as_str(), p.name.as_str())));
            if let Some(a) = pick(ui, can, "Agent to settle", &staff, &self.agent) { self.agent = a; }
            if let Some(p) = v.staff.iter().find(|p| p.id == self.agent) {
                let any: Vec<_> = std::iter::once((String::new(), "By profession".to_owned())).chain(places.iter().cloned()).collect();
                let now = |t: Option<&String>| t.cloned().unwrap_or_default();
                if let Some(b) = pick(ui, can, "Workplace", &any, &now(e.posts.get(&p.id))) { c.act(|d| settle(d, &p.id, &b, false)); }
                if let Some(b) = pick(ui, can, "Home", &any, &now(e.homes.get(&p.id))) { c.act(|d| settle(d, &p.id, &b, true)); }
            }
        }
        ui.horizontal(|ui| {
            if self.sure { if button(ui, can, "Yes, start again from the seed", "Yes, start the city again from its seed") { self.sure = false; c.act(reset); } if button(ui, true, "Keep the city", "Keep the city") { self.sure = false; } }
            else if button(ui, can, "Start the city again from its seed…", "Start the city again from its seed") { self.sure = true; }
        });

        heading(ui, "Directory");
        line(ui, true, "Filter the city directory", &mut self.filter, 60, "Filter buildings…");
        let find = self.filter.trim().to_lowercase();
        for d in districts() {
            let mine: Vec<_> = v.all.iter().filter(|b| b.district_id == d.id).filter(|b| find.is_empty() || format!("{} {} {}", b.name, type_of(&b.kind).map_or(String::new(), |k| k.about.clone()), d.name).to_lowercase().contains(&find)).collect();
            if mine.is_empty() { continue; }
            super::parts::fold(ui, ("district", d.id), format!("{} {} · {}", d.n, d.name, mine.len()), !find.is_empty(), |ui| for b in mine {
                let why = closed_reason(b);
                ui.label(format!("{} · {}", b.name, why.clone().or_else(|| type_of(&b.kind).map(|k| k.about.clone())).unwrap_or_default()));
                ui.horizontal(|ui| {
                    if let (None, Some(Opens::Panel { panel, .. })) = (&why, opens_of(b)) { if super::has(&panel) && button(ui, true, "Open", &format!("Open {}", b.name)) { go = Some(panel); } }
                    if let (None, Some(Opens::Action { .. })) = (&why, opens_of(b)) { if button(ui, true, "Open", &format!("Open {}", b.name)) { go = Some(format!("city:open:{}", b.id)); } }
                    if button(ui, true, "Go there", &format!("Go to {} in the city", b.name)) { go = Some(format!("city:go:{}", b.id)); }
                });
            });
        }
        self.choices(ui, c);
        if go.is_some() { *c.open = go; }
    }
}
impl Hall {
    fn choices(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let (can, prefs) = (c.can(), city_prefs::load(&c.desk.root));
        heading(ui, "City view on this computer");
        quiet(ui, "These choices are kept for this computer, not for a world. The 2D map needs no graphics card.");
        let mut change = None;
        let lists: [(&str, &str, Vec<(String, String)>); 7] = [
            ("preset", "Graphics", options(PRESETS.map(|p| (p, preset_words(p))))), ("mode", "Camera", options(MODES.map(|m| (m, liminal_city::walk::MODES.iter().find(|w| w.0 == m).map_or(m, |w| w.1))))),
            ("streetLife", "Street life (all scenery)", options(STREET_LIFE.map(|s| (s.0, words(s.0))))), ("overlay", "Map overlay (from recorded state)", options(OVERLAYS)),
            ("clock", "Time of day", options(CLOCKS.map(|w| (w, words(w))))), ("weather", "Weather", options(WEATHERS.map(|w| (w, words(w))))), ("season", "Season", options(SEASON_CHOICES.map(|w| (w, words(w))))),
        ];
        for (field, label, list) in lists { if let Some(to) = pick(ui, can, label, &list, prefs[field].as_str().unwrap_or("")) { change = Some(json!({ field: to })); } }
        quiet(ui, "Automatic weather is made up from the city's seed and the calendar on this computer. It is not a forecast, and the city asks nobody for the weather or for where you are.");
        for (field, label, lo, hi) in [("fov", "Field of view", 50, 100), ("sensitivity", "Look speed", 1, 10)] {
            let mut n = prefs[field].as_i64().unwrap_or(lo);
            let r = ui.add_enabled(can, egui::Slider::new(&mut n, lo..=hi).text(label));
            if r.changed() { change = Some(json!({ field: n })); }
        }
        for (field, label) in [("invertY", "Invert vertical look"), ("toggleSprint", "Sprint is a switch, not a hold"), ("minimap", "Show the minimap"), ("labels", "Show building names"), ("passersBy", "Show passers-by (scenery, nobody real)"),
            ("reactions", "Passers-by and traffic react to you (they step aside, answer and brake; the lines are written, not AI)"), ("traffic", "Show traffic (scenery: moving cars and buses that carry nobody)"),
            ("strange", "Strange hours in the Forgotten District at night (fiction: scenery that changes nothing real)")] {
            let mut on = prefs[field] == true;
            if ui.add_enabled(can, egui::Checkbox::new(&mut on, label)).changed() { change = Some(json!({ field: on })); }
        }
        quiet(ui, liminal_city::folk::NOTE);
        quiet(ui, STRANGE_NOTE);
        quiet(ui, "Best for this device tries the Cinematic look on a graphics card that is up to it, and Enhanced PS2 everywhere else. Where Cinematic is chosen and cannot be drawn, the city says so and stays in Enhanced PS2.");
        quiet(ui, "The city's sound and a game controller are not in this edition yet, so their switches are left out here.");
        if let Some(w) = change { c.act(|d| choose(d, &w)); }
        heading(ui, "City controls");
        quiet(ui, format!("Choose Change, then press the new key. Escape cancels. {} keep their meaning in the whole app.", RESERVED.join(", ")));
        if let Some(action) = self.waits.clone() {
            if ui.input(|i| i.key_pressed(egui::Key::Escape)) { self.waits = None; *c.say = "Unchanged.".into(); }
            else if let Some(k) = crate::city_view::pressed_key(ui) { self.waits = None; c.act(|d| rekey(d, &action, &k)); }
        }
        for (id, label, _) in ACTIONS {
            let keys = prefs["keys"][id].as_array().into_iter().flatten().filter_map(Value::as_str).map(city_prefs::key_label).collect::<Vec<_>>().join(" or ");
            ui.horizontal(|ui| { ui.label(format!("{label}: {keys}")); let waits = self.waits.as_deref() == Some(id); if button(ui, can, if waits { "Press a key…" } else { "Change" }, &format!("Change the key for {label}")) { self.waits = Some(id.into()); ui.memory_mut(|m| if let Some(f) = m.focused() { m.surrender_focus(f); }); } });
        }
        if button(ui, can, "Reset city controls", "Reset city controls") { c.act(|d| { choose(d, &json!({ "keys": city_prefs::defaults()["keys"] }))?; Ok("City controls are back to their defaults.".into()) }); }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::clock::Clock;
    fn desk() -> Desk { Desk::throwaway(Clock::fixed(1_797_000_000_000)).unwrap() }
    #[test]
    fn a_choice_is_kept_and_a_key_does_one_thing() {
        let mut d = desk();
        choose(&mut d, &json!({ "fov": 80, "overlay": "usage" })).unwrap();
        assert_eq!(rekey(&mut d, "map", "g").unwrap(), "“Map from above” is now G.");
        assert_eq!(rekey(&mut d, "sink", "g").unwrap_err().0, "G is already used for “Map from above”.");
        let p = city_prefs::load(&d.root);
        assert_eq!((p["fov"].as_i64(), p["overlay"].as_str(), p["keys"]["map"][0].as_str(), p["keys"]["sink"][0].as_str()), (Some(80), Some("usage"), Some("g"), Some("x")));
    }
    #[test]
    fn a_change_of_the_city_is_saved_and_undone() {
        let mut d = desk();
        rename(&mut d, "central.city-hall", " The Old Hall ").unwrap();
        assert!(rename(&mut d, "central.nothing", "x").is_err());
        let v = view(&d).unwrap();
        assert!(v.undo && v.all.iter().any(|b| b.name == "The Old Hall"));
        set_theme(&mut d, "noir").unwrap();
        assert_eq!(view(&d).unwrap().saved.edits.theme, "noir");
        assert!(set_theme(&mut d, "x").is_err());
        undo(&mut d).unwrap(); undo(&mut d).unwrap();
        let v = view(&d).unwrap();
        assert!(v.saved.edits.theme == "standard" && !v.all.iter().any(|b| b.name == "The Old Hall"));
    }
    #[test]
    fn a_damaged_city_says_so_and_starts_again() {
        let mut d = desk();
        view(&d).unwrap();
        d.stores().layout.db().run("UPDATE city_state SET edits='{'", &[]).unwrap();
        assert!(view(&d).is_err_and(|e| is_damaged(&e)));
        reset(&mut d).unwrap();
        assert!(view(&d).is_ok());
    }
}
