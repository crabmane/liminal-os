//! Comfort and display choices for this computer (src/core/display.js), in `display.json` beside the
//! worlds. Every field is checked; a bad value keeps what was there, and the default if that is bad too.
use liminal_base::{files, js, json, Map, Res, Value};
use std::fs;
use std::path::Path;

pub const FILE: &str = "display.json";
pub const CUES: [&str; 3] = ["approval", "done", "failed"];
/// The panels that can be pinned, in the order of the station desktop (src/ui/panels.mjs).
pub const DESKTOP_APP_IDS: [&str; 41] = [
    "command", "office", "automation", "workflows", "graphs", "lab", "approvals", "hq", "planning", "crm", "campaigns", "web", "studio", "ledger",
    "treasury", "memory", "library", "academy", "research", "models", "hr", "staff", "crew", "chat", "station", "server", "comms", "market", "relay",
    "scout", "settings", "maintenance", "timemachine", "security", "home", "city", "worlds", "layout", "ecosystem", "colony", "case",
];
/// What each field may hold, in the order they are saved.
pub fn choices() -> Map<String, Value> {
    let Value::Object(m) = json!({
        "motion": ["system", "reduce", "full"], "effects": ["full", "balanced", "low"], "lighting": ["local", "night", "dusk", "day"],
        "scale": [100, 125, 150], "oledMinutes": [0, 1, 3, 5], "idleMinutes": [0, 1, 3, 5, 10, 15, 30], "gpu": ["on", "off"], "map": ["flat", "3d"],
    }) else { unreachable!() };
    m
}
pub fn defaults() -> Value {
    json!({"motion": "system", "effects": "full", "lighting": "local", "scale": 100, "gpu": "on", "idleMinutes": 5, "map": "flat", "oledMinutes": 0,
        "desktopPins": [], "sound": {"on": false, "volume": 50, "approval": true, "done": true, "failed": true}})
}
/// `Number(value)`.
pub(crate) fn to_number(v: &Value) -> f64 {
    fn text(v: &Value) -> Option<String> {
        Some(match v {
            Value::Null => String::new(),
            Value::String(s) => s.clone(),
            Value::Number(n) => js::num_text(n.as_f64()?),
            Value::Array(a) => match a.as_slice() { [] => String::new(), [one] => text(one)?, _ => return None },
            _ => return None,
        })
    }
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        v => text(v).map_or(f64::NAN, |t| {
            let t = js::trim(&t);
            let radix = |r| u32::from_str_radix(&t[2..], r).map_or(f64::NAN, f64::from);
            match t.get(..2) {
                _ if t.is_empty() => 0.0,
                Some("0x" | "0X") if !t[2..].starts_with('+') => radix(16),
                Some("0o" | "0O") if !t[2..].starts_with('+') => radix(8),
                Some("0b" | "0B") if !t[2..].starts_with('+') => radix(2),
                _ if t.bytes().all(|c| c.is_ascii_digit() || matches!(c, b'+' | b'-' | b'.' | b'e' | b'E')) => t.parse().unwrap_or(f64::NAN),
                _ => f64::NAN,
            }
        }),
    }
}
fn volume(v: f64) -> Option<Value> { (v.fract() == 0.0 && (0.0..=100.0).contains(&v)).then(|| js::num(v)) }
fn pins(v: Option<&Value>) -> Option<Value> {
    let list = v?.as_array().filter(|l| l.len() <= DESKTOP_APP_IDS.len())?;
    list.iter().enumerate().all(|(i, id)| DESKTOP_APP_IDS.iter().any(|a| id == a) && !list[..i].contains(id)).then(|| v.cloned())?
}

/// A whole, valid set of choices from anything: a saved file, a request, nothing.
pub fn normalize(input: &Value, base: &Value) -> Value {
    let standard = defaults();
    let mut out = Map::new();
    for (field, allowed) in choices() {
        let one = |v: Option<&Value>| allowed.as_array()?.iter().find(|a| v.is_some_and(|v| *a == v || a.is_number() && a.as_f64() == v.as_f64())).cloned();
        let value = one(input.get(&field)).or_else(|| one(base.get(&field))).unwrap_or_else(|| standard[&field].clone());
        out.insert(field, value);
    }
    let was = base.get("sound").filter(|s| s.is_object()).unwrap_or(&standard["sound"]);
    let s = &input["sound"];
    let mut sound = Map::new();
    sound.insert("on".into(), s["on"].as_bool().unwrap_or(js::truthy(&was["on"])).into());
    let before = || was["volume"].as_f64().and_then(volume);
    let loud = s.get("volume").map_or_else(before, |v| volume(to_number(v)).or_else(before));
    sound.insert("volume".into(), loud.unwrap_or_else(|| standard["sound"]["volume"].clone()));
    for cue in CUES { sound.insert(cue.into(), s[cue].as_bool().unwrap_or(was[cue] != false).into()); }
    out.insert("sound".into(), sound.into());
    let kept = || pins(base.get("desktopPins"));
    out.insert("desktopPins".into(), input.get("desktopPins").map_or_else(kept, |p| pins(Some(p)).or_else(kept)).unwrap_or_else(|| json!([])));
    Value::Object(out)
}

/// A launch override, never a new saved preference.
fn low_power() -> [(&'static str, &'static str); 4] { [("motion", "reduce"), ("effects", "low"), ("lighting", "night"), ("map", "flat")] }
pub fn for_session(saved: &Value, low: bool) -> Value {
    let mut out = saved.clone();
    if low {
        for (k, v) in low_power() { out[k] = v.into(); }
        out["lowPower"] = true.into();
    }
    out
}
/// A change on top of what is there. In a low-power session the overridden fields are never taken
/// from the change, even when the whole effective view is sent back.
pub fn merge(current: &Value, change: &Value, low: bool) -> Value {
    let mut all = current.as_object().cloned().unwrap_or_default();
    all.extend(change.as_object().cloned().unwrap_or_default());
    let mut sound = current["sound"].as_object().cloned().unwrap_or_default();
    sound.extend(change["sound"].as_object().cloned().unwrap_or_default());
    all.insert("sound".into(), sound.into());
    let mut next = normalize(&all.into(), current);
    if low { for (k, _) in low_power() { next[k] = current[k].clone(); } }
    next
}
/// The saved choices. A missing or broken file gives the defaults.
pub fn load(dir: &Path) -> Value {
    let saved = fs::read(dir.join(FILE)).ok().and_then(|b| js::parse(&String::from_utf8_lossy(&b)));
    normalize(&saved.unwrap_or(Value::Null), &defaults())
}
/// Saves in one step, so a crash never leaves half a file.
pub fn save(dir: &Path, prefs: &Value) -> Res<Value> {
    let value = normalize(prefs, &defaults());
    fs::create_dir_all(dir)?;
    files::replace(&dir.join(FILE), &(js::pretty(&value, 2) + "\n"))?;
    Ok(value)
}
