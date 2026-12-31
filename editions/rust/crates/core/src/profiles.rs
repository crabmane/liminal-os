//! One performance profile for the whole app (src/core/profiles.js): a named set of settings that
//! already exist (effects and the colony map, the city's graphics and street scenery, and how many
//! agent tasks run at once). Comfort is never part of one: motion, size, light, sound and pins stay as
//! the person set them, and so do the graphics card choice and the screensaver.
use liminal_base::{fail, files, js, json, Res, Value};
use std::fs;
use std::path::Path;

/// `set` is effects, map, city preset, scenery (passers-by and traffic), street life and tasks. The
/// headless one has none: it is a way to run without a window.
#[derive(Clone, Copy)]
pub struct Profile { pub id: &'static str, pub name: &'static str, pub line: &'static str, pub set: Option<(&'static str, &'static str, &'static str, bool, &'static str, i64)> }
/// The original edition's recorded profile definitions, for compatibility replays only.
pub const LEGACY_PROFILES: [Profile; 8] = [
    Profile { id: "ultra-low-power", name: "Ultra low power", line: "Low effects, flat colony map, the city as a 2D map with empty streets, 1 agent task at once.", set: Some(("low", "flat", "flat", false, "quiet", 1)) },
    Profile { id: "raspberry-pi", name: "Raspberry Pi", line: "Low effects, flat colony map, the ultra-lightweight city with empty streets, 1 agent task at once.", set: Some(("low", "flat", "lite", false, "quiet", 1)) },
    Profile { id: "integrated", name: "Integrated graphics", line: "Balanced effects, flat colony map, the Enhanced PS2 city with quiet streets, 2 agent tasks at once.", set: Some(("balanced", "flat", "ps2", true, "quiet", 2)) },
    Profile { id: "balanced", name: "Balanced", line: "Full effects, flat colony map, the city’s look chosen by the device, usual streets, 2 agent tasks at once (a new install).", set: Some(("full", "flat", "auto", true, "usual", 2)) },
    Profile { id: "gaming", name: "Gaming computer", line: "Full effects, 3D colony map, the Modern atmospheric city, usual streets, 2 agent tasks at once.", set: Some(("full", "3d", "modern", true, "usual", 2)) },
    Profile { id: "workstation", name: "Workstation", line: "Full effects, 3D colony map, the city’s look chosen by the device, usual streets, 6 agent tasks at once.", set: Some(("full", "3d", "auto", true, "usual", 6)) },
    Profile { id: "cinematic", name: "Cinematic", line: "Full effects, 3D colony map, the Cinematic city with busy streets, 2 agent tasks at once.", set: Some(("full", "3d", "cine", true, "busy", 2)) },
    Profile { id: "headless", name: "Headless", line: "No window: run agents with “npm run harness -- run --watch”. Nothing here is changed or copied.", set: None },
];
/// Native profiles never select a retired renderer; integrated graphics stays explicitly lightweight.
pub const PROFILES: [Profile; 8] = {
    let mut profiles = LEGACY_PROFILES;
    profiles[2] = Profile { line: "Balanced effects, flat colony map, the Ultra-lightweight city with quiet streets, 2 agent tasks at once.", set: Some(("balanced", "flat", "lite", true, "quiet", 2)), ..profiles[2] };
    profiles
};
impl Profile {
    /// `{display, city}`: what applying it changes in each settings file.
    fn parts(&self) -> Option<(Value, Value, i64)> {
        self.set.map(|(effects, map, preset, scenery, life, tasks)| (json!({"effects": effects, "map": map}), json!({"preset": preset, "passersBy": scenery, "traffic": scenery, "streetLife": life}), tasks))
    }
    pub fn json(&self) -> Value {
        match self.parts() {
            Some((display, city, tasks)) => json!({"id": self.id, "name": self.name, "line": self.line, "tasks": tasks, "display": display, "city": city}),
            None => json!({"id": self.id, "name": self.name, "line": self.line}),
        }
    }
}
/// What a change is called on the page.
pub const LABELS: [(&str, &str); 7] = [("effects", "Effects"), ("map", "Colony map"), ("preset", "City graphics"), ("passersBy", "Passers-by"), ("traffic", "Traffic"), ("streetLife", "Street life"), ("tasks", "Agent tasks at once")];
/// The values by the names their controls show.
pub const LEGACY_VALUE_LABELS: [(&str, &[(&str, &str)]); 4] = [
    ("effects", &[("full", "Full"), ("balanced", "Balanced"), ("low", "Low")]),
    ("map", &[("flat", "Flat"), ("3d", "3D")]),
    ("preset", &[("auto", "Automatic"), ("cine", "Cinematic"), ("ps1", "Retro PS1"), ("ps2", "Enhanced PS2"), ("modern", "Modern atmospheric"), ("lite", "Ultra-lightweight"), ("flat", "2D map (lightest)")]),
    ("streetLife", &[("quiet", "Quiet"), ("usual", "Usual"), ("busy", "Busy")]),
];

/// Only names of native choices are displayed (including profile change/undo summaries).
pub const VALUE_LABELS: [(&str, &[(&str, &str)]); 4] = {
    let mut labels = LEGACY_VALUE_LABELS;
    labels[2] = ("preset", &[("auto", "Automatic"), ("cine", "Cinematic"), ("modern", "Modern atmospheric"), ("lite", "Ultra-lightweight"), ("flat", "2D map (lightest)")]);
    labels
};

/// The id of the profile these settings equal, or `custom`.
pub fn profile_of(display: &Value, city: &Value, tasks: &Value) -> &'static str {
    profile_of_in(&PROFILES, display, city, tasks)
}
/// Match original Electron settings in the original answer replay.
pub fn profile_of_legacy(display: &Value, city: &Value, tasks: &Value) -> &'static str {
    profile_of_in(&LEGACY_PROFILES, display, city, tasks)
}
fn profile_of_in(profiles: &[Profile], display: &Value, city: &Value, tasks: &Value) -> &'static str {
    let same = |want: &Value, have: &Value| want.as_object().is_some_and(|m| m.iter().all(|(k, v)| have[k] == *v));
    profiles.iter().find(|p| p.parts().is_some_and(|(d, c, n)| tasks.as_f64() == Some(n as f64) && same(&d, display) && same(&c, city))).map_or("custom", |p| p.id)
}

/// A suggestion from this computer's own readings `{cards, cpus, totalMB, platform, arch, lowPower,
/// softwareRenderer}`. It is only ever shown, never applied.
pub fn recommend(facts: &Value) -> Value {
    let gb = |mb: f64| format!("{} GB", js::num_text(js::round(mb / 1024.0)));
    let to = |id: &str, reason: String| json!({"id": id, "reason": reason});
    let num = |k: &str| facts[k].as_f64().unwrap_or(f64::NAN);
    let (cpus, total) = (num("cpus"), num("totalMB"));
    if js::truthy(&facts["lowPower"]) { return to("ultra-low-power", "The app was started as a low-power session.".into()); }
    if facts["platform"] == "linux" && facts["arch"].as_str().is_some_and(|a| a.starts_with("arm")) && total <= 9000.0 { return to("raspberry-pi", format!("This is an ARM Linux computer with {} of memory, such as a Raspberry Pi.", gb(total))); }
    if js::truthy(&facts["softwareRenderer"]) { return to("ultra-low-power", "The window is being drawn without a graphics card.".into()); }
    if total < 4096.0 { return to("ultra-low-power", format!("This computer has {} of memory.", gb(total))); }
    if cpus < 4.0 { return to("ultra-low-power", format!("This computer has {} processor cores.", js::num_text(cpus))); }
    let cards = facts["cards"].as_array().map_or(&[][..], Vec::as_slice);
    let most = cards.iter().filter_map(|c| c["totalMB"].as_f64()).filter(|n| *n > 0.0).reduce(f64::max);
    if let Some(most) = most {
        let reason = format!("A graphics card reports {} of graphics memory.", if most < 1024.0 { format!("{} MB", js::num_text(most)) } else { gb(most) });
        if most >= 8192.0 && cpus >= 12.0 && total >= 30000.0 { return to("workstation", format!("{reason} There are also {} processor cores and {} of memory.", js::num_text(cpus), gb(total))); }
        return to(if most >= 6144.0 { "gaming" } else if most >= 4096.0 { "balanced" } else { "integrated" }, reason);
    }
    if cards.is_empty() { return to("balanced", "No graphics card was reported, so nothing heavier is suggested.".into()); }
    let mut vendors: Vec<String> = Vec::new();
    for c in cards { let v = js::string(c.get("vendor")); if !vendors.contains(&v) { vendors.push(v); } }
    to(if vendors.iter().all(|v| v == "Intel") { "integrated" } else { "balanced" }, format!("The graphics card is {}; its memory is not reported, so none is assumed.", vendors.join(" and ")))
}

/// How many agent tasks run at once on this computer, in a small file of its own.
pub const TASKS_FILE: &str = "agent-tasks.json";
pub const TASKS_DEFAULT: i64 = 2;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Tasks { pub tasks: i64, pub damaged: bool }
fn ok_tasks(v: &Value) -> Option<i64> { js::safe_int(v).filter(|n| (1..=8).contains(n)) }
pub fn load_tasks(dir: &Path) -> Tasks {
    let file = dir.join(TASKS_FILE);
    let read = match fs::symlink_metadata(&file) {
        Err(e) if files::missing(&e) => return Tasks { tasks: TASKS_DEFAULT, damaged: false },
        Ok(at) if at.is_file() && at.len() <= 1024 => files::read_lossy(&file).ok().and_then(|t| js::parse(&t)),
        _ => None,
    };
    read.and_then(|v| ok_tasks(&v["tasks"])).map_or(Tasks { tasks: TASKS_DEFAULT, damaged: true }, |tasks| Tasks { tasks, damaged: false })
}
/// Written in one step. A damaged file is left as it is.
pub fn save_tasks(dir: &Path, tasks: &Value) -> Res<()> {
    let Some(tasks) = ok_tasks(tasks) else { fail!("Agent tasks at once must be a whole number from 1 to 8.") };
    if load_tasks(dir).damaged { fail!("{TASKS_FILE} in the app’s data folder is damaged and was left alone. Move it away, then try again."); }
    fs::create_dir_all(dir)?;
    files::replace(&dir.join(TASKS_FILE), &(js::stringify(&json!({"tasks": tasks})) + "\n"))
}
