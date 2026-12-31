//! The city view's choices for this computer: graphics, camera, comfort and the key for every action
//! (src/core/city-prefs.js, with its checks from src/core/city/controls.mjs). They belong to the app,
//! not to a world: one small file beside the worlds. A bad value in it falls back.
use liminal_base::{fail, files, js, json, Map, Res, Value};
use liminal_city::atmosphere::{CLOCKS, SEASON_CHOICES, WEATHERS};
use std::fs;
use std::path::Path;

pub const FILE: &str = "city-view.json";
/// A file without this number is from before the city could choose its look by the device. Enhanced PS2
/// was what every such file said, so it is read as "auto".
const MADE: i64 = 2;
/// Readable original settings, including the two retired render modes.
pub const LEGACY_PRESETS: [&str; 7] = ["auto", "cine", "modern", "ps2", "ps1", "lite", "flat"];
/// The native application's only selectable presets. Auto falls back to Modern.
pub const PRESETS: [&str; 5] = ["auto", "cine", "modern", "lite", "flat"];
pub fn native_preset(id: &str) -> &str { if matches!(id, "ps1" | "ps2") { "auto" } else { id } }
fn native(mut value: Value) -> Value {
    if matches!(value["preset"].as_str(), Some("ps1" | "ps2")) { value["preset"] = "auto".into(); }
    value
}
pub const MODES: [&str; 5] = ["first", "third", "iso", "top", "free"];
/// Every action, what it is called and the keys it has unless its owner chose others.
pub const ACTIONS: [(&str, &str, &[&str]); 17] = [
    ("forward", "Walk forward", &["w", "ArrowUp"]), ("back", "Walk back", &["s", "ArrowDown"]), ("left", "Step left", &["a"]), ("right", "Step right", &["d"]),
    ("turnLeft", "Turn left", &["ArrowLeft"]), ("turnRight", "Turn right", &["ArrowRight"]), ("sprint", "Sprint", &["Shift"]), ("use", "Use the nearest door", &["e", "Enter"]), ("enter", "Go inside the nearest building", &["r"]),
    ("camera", "Next camera", &["v"]), ("map", "Map from above", &["m"]), ("travel", "Fast travel", &["t"]), ("zoomIn", "Zoom in", &["+", "="]), ("zoomOut", "Zoom out", &["-", "_"]),
    ("home", "Back to the plaza", &["Home"]), ("rise", "Rise (free camera)", &[" "]), ("sink", "Sink (free camera)", &["x"]),
];
/// Keys that keep their meaning everywhere in the app and so cannot be given to a city action.
pub const RESERVED: [&str; 7] = ["Escape", "Tab", "F6", "?", "Control", "Alt", "Meta"];
const NAMED: [&str; 14] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Shift", "Enter", "Home", "End", "PageUp", "PageDown", "Backspace", "Delete", "Insert", " "];
const MAX_KEYS: usize = 3;
/// How much scenery is on the streets: a factor on the passers-by and the traffic the seed gives.
pub const STREET_LIFE: [(&str, f64); 3] = [("quiet", 0.5), ("usual", 1.0), ("busy", 2.0)];
/// The question the map answers in colour.
pub const OVERLAYS: [&str; 4] = ["none", "projects", "infrastructure", "usage"];
const RANGES: [(&str, i64, i64); 2] = [("fov", 50, 100), ("sensitivity", 1, 10)];
const FLAGS: [&str; 10] = ["invertY", "toggleSprint", "minimap", "labels", "gamepad", "passersBy", "reactions", "traffic", "ambience", "strange"];
type Row = Map<String, Value>;

/// A key as the city stores it: a named key, or one printable character in lower case.
pub fn key_of(key: &str) -> Option<String> {
    if NAMED.contains(&key) { return Some(key.into()); }
    if key.chars().count() != 1 { return None; }
    let k = key.to_lowercase();
    (k.len() == 1 && ('!'..='~').contains(&char::from(k.as_bytes()[0])) && !RESERVED.contains(&k.as_str())).then_some(k)
}
pub fn key_label(k: &str) -> String { if k == " " { "Space".into() } else if k.chars().count() == 1 { k.to_uppercase() } else { k.strip_prefix("Arrow").map_or_else(|| k.into(), |r| format!("Arrow {r}")) } }
/// A whole key map, or what is wrong with it: every action keeps 1 to 3 keys, and no key does two things.
pub fn valid_keys(map: &Value) -> Res<Row> {
    let Some(map) = map.as_object() else { fail!("Controls must list the keys of every action.") };
    let (mut out, mut seen) = (Row::new(), Vec::<(String, &str)>::new());
    for (id, label, _) in ACTIONS {
        let Some(list) = map.get(id).and_then(Value::as_array).filter(|l| (1..=MAX_KEYS).contains(&l.len())) else { fail!("“{label}” needs 1 to {MAX_KEYS} keys.") };
        let Some(keys) = list.iter().map(|k| k.as_str().and_then(key_of).filter(|key| k == key)).collect::<Option<Vec<_>>>() else { fail!("“{label}” has a key that cannot be used.") };
        if keys.iter().enumerate().any(|(i, k)| keys[..i].contains(k)) { fail!("“{label}” lists a key twice."); }
        for k in &keys {
            if let Some((_, other)) = seen.iter().find(|(s, _)| s == k) { fail!("{} is already used for “{other}”.", key_label(k)); }
            seen.push((k.clone(), label));
        }
        out.insert(id.into(), keys.into());
    }
    if map.keys().any(|id| !ACTIONS.iter().any(|a| a.0 == id)) { fail!("Unknown city action."); }
    Ok(out)
}
pub fn defaults() -> Value {
    json!({"preset": "auto", "mode": "first", "fov": 70, "sensitivity": 5, "invertY": false, "toggleSprint": false, "minimap": true, "labels": true, "gamepad": true, "passersBy": true, "reactions": true, "traffic": true,
        "ambience": true, "strange": false, "clock": "local", "weather": "auto", "season": "auto", "streetLife": "usual", "overlay": "none", "keys": ACTIONS.iter().map(|a| (a.0.to_owned(), json!(a.2))).collect::<Row>()})
}
/// A key map saved before going inside had a key of its own gets that key, where it is still free.
fn with_new_actions(map: &Value) -> Value {
    let mut map = map.clone();
    if let Some(m) = map.as_object_mut().filter(|m| !m.contains_key("enter")) {
        let taken = m.values().any(|v| *v == "r" || v.as_array().is_some_and(|l| l.iter().any(|k| k == "r")));
        if !taken { m.insert("enter".into(), json!(["r"])); }
    }
    map
}
/// A whole, valid set of choices from anything. A bad value keeps what `base` has.
fn normalized(input: &Value, base: &Value) -> Value {
    let from = |list: &[&str], k: &str| if list.iter().any(|x| input[k] == *x) { input[k].clone() } else { base[k].clone() };
    let mut out = json!({"preset": from(&LEGACY_PRESETS, "preset"), "mode": from(&MODES, "mode")});
    for (k, lo, hi) in RANGES { out[k] = js::safe_int(&input[k]).filter(|n| (lo..=hi).contains(n)).map_or_else(|| base[k].clone(), Value::from); }
    for k in FLAGS { out[k] = if input[k].is_boolean() { input[k].clone() } else { base[k].clone() }; }
    for (k, list) in [("clock", &CLOCKS[..]), ("weather", &WEATHERS), ("season", &SEASON_CHOICES), ("streetLife", &STREET_LIFE.map(|s| s.0)), ("overlay", &OVERLAYS)] { out[k] = from(list, k); }
    out["keys"] = input.get("keys").and_then(|k| valid_keys(&with_new_actions(k)).ok()).map_or_else(|| base["keys"].clone(), Value::Object);
    out
}
pub fn normalize(input: &Value) -> Value { native(normalized(input, &defaults())) }
/// Original reader/replay compatibility: never used for the native UI.
pub fn normalize_legacy(input: &Value) -> Value { normalized(input, &defaults()) }
/// A change the window asked for. Unlike in a saved file, a bad key map is an error the person sees.
pub fn merge(current: &Value, change: &Value) -> Res<Value> {
    if matches!(change["preset"].as_str(), Some("ps1" | "ps2")) { fail!("That graphics preset is retired. Choose a native preset."); }
    merge_legacy(&native(current.clone()), change).map(native)
}
/// Original rule replay; native changes always use merge.
pub fn merge_legacy(current: &Value, change: &Value) -> Res<Value> {
    if let Some(keys) = change.get("keys") { valid_keys(keys)?; }
    let mut all = current.clone();
    if let (Some(a), Some(c)) = (all.as_object_mut(), change.as_object()) { a.extend(c.clone()); }
    Ok(normalized(&all, current))
}
/// The action a pressed key triggers under a key map.
pub fn action_for(keys: &Value, key: &str) -> Option<&'static str> {
    let k = key_of(key)?;
    ACTIONS.iter().find(|a| keys[a.0].as_array().is_some_and(|l| l.iter().any(|x| *x == k))).map(|a| a.0)
}
pub fn load(dir: &Path) -> Value { native(load_legacy(dir)) }
/// Read the original saved choices as recorded, without rewriting the file.
pub fn load_legacy(dir: &Path) -> Value {
    let Some(mut saved) = fs::read(dir.join(FILE)).ok().and_then(|b| js::parse(&String::from_utf8_lossy(&b))) else { return defaults() };
    if saved.is_object() && saved.get("made").is_none() && saved["preset"] == "ps2" { saved["preset"] = "auto".into(); }
    normalize_legacy(&saved)
}
/// Saves in one step, so a crash never leaves half a file. Answers what was saved.
pub fn save(dir: &Path, prefs: &Value) -> Res<Value> {
    write(dir, normalize(prefs))
}
/// Original saved-file replay only; never used by the native UI.
pub fn save_legacy(dir: &Path, prefs: &Value) -> Res<Value> { write(dir, normalize_legacy(prefs)) }
fn write(dir: &Path, value: Value) -> Res<Value> {
    fs::create_dir_all(dir)?;
    let mut file = json!({"made": MADE});
    if let (Some(f), Some(v)) = (file.as_object_mut(), value.as_object()) { f.extend(v.clone()); }
    files::replace(&dir.join(FILE), &(js::pretty(&file, 2) + "\n"))?;
    Ok(value)
}
