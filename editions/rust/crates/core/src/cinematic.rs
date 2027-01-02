//! Persistent arrival, departure and orientation state (src/core/cinematic.js). Preferences only:
//! fictional presentation never becomes operational state, and that the orientation was completed is
//! checked by the screen against the live summary before it is recorded.
use crate::display::to_number;
use liminal_base::{files, js, json, Map, Res, Value};
use std::fs;
use std::path::Path;

pub const FILE: &str = "cinematic.json";
pub const CHAPTERS: i64 = 8;
const SUBTITLE_SIZES: [&str; 3] = ["small", "medium", "large"];
pub fn defaults() -> Value {
    json!({"opening": true, "closing": true, "shortened": false, "tutorial": true, "reducedMotion": false, "narration": false, "musicVolume": 50, "subtitleSize": "medium",
        "orientationVersion": 1, "openingSeen": false, "tutorialCompleted": false, "tutorialChapter": 0})
}
fn whole(v: &Value, min: i64, max: i64) -> Option<i64> { js::safe_int(v).filter(|n| (min..=max).contains(n)) }

/// Every field with a value it may hold: the new one, else the one in `base`, else the default.
pub fn normalize_over(input: &Value, base: &Value) -> Value {
    let base = if base.is_object() || base.is_array() { base.clone() } else { defaults() };
    let on = |k: &str| input[k].as_bool().unwrap_or(base.get(k) != Some(&false.into()));
    let off = |k: &str| input[k].as_bool().unwrap_or(js::truthy(&base[k]));
    let int = |k: &str, min, max, last| whole(&input[k], min, max).or_else(|| whole(&base[k], min, max)).unwrap_or(last);
    let size = |v: &Value| SUBTITLE_SIZES.into_iter().find(|s| v == s);
    let volume = input.get("musicVolume").map(to_number).filter(|f| f.is_finite()).and_then(|f| whole(&js::num(f), 0, 100)).or_else(|| whole(&base["musicVolume"], 0, 100)).unwrap_or(50);
    let completed = off("tutorialCompleted");
    json!({"opening": on("opening"), "closing": on("closing"), "shortened": off("shortened"), "tutorial": on("tutorial"), "reducedMotion": off("reducedMotion"), "narration": off("narration"),
        "musicVolume": volume, "subtitleSize": size(&input["subtitleSize"]).or_else(|| size(&base["subtitleSize"])).unwrap_or("medium"), "orientationVersion": int("orientationVersion", 1, 999, 1),
        "openingSeen": off("openingSeen"), "tutorialCompleted": completed, "tutorialChapter": if completed { CHAPTERS } else { int("tutorialChapter", 0, CHAPTERS, 0) }})
}
pub fn normalize(input: &Value) -> Value { normalize_over(input, &defaults()) }
pub fn merge(current: &Value, change: &Value) -> Value {
    let old = normalize(current);
    let mut next: Map<String, Value> = old.as_object().cloned().unwrap_or_default();
    if let Value::Object(m) = change { next.extend(m.clone()); }
    normalize_over(&next.into(), &old)
}
/// A file that is missing or damaged reads as the defaults.
pub fn load(dir: &Path) -> Value { normalize(&files::read_lossy(&dir.join(FILE)).ok().and_then(|t| js::parse(&t)).unwrap_or_default()) }
pub fn save(dir: &Path, prefs: &Value) -> Res<Value> {
    let value = normalize(prefs);
    fs::create_dir_all(dir)?;
    files::replace(&dir.join(FILE), &(js::pretty(&value, 2) + "\n"))?;
    Ok(value)
}
