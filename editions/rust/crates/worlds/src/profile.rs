//! profile.gd: the one JSON file a Godot profile is (`colony-v1.json`, version 1), its safety rules,
//! and what profile_lease.gd leaves beside it. A copy is read here and never written: `save` keeps the
//! exact text that edition would write, under the same limits, and what to do with it is the caller's.
//! Left out: taking, giving back and stopping a writer's lease, and recovery_check.gd, which needs
//! that edition's task board.
use crate::{exact_text, gd, gd::Wrong};
use liminal_base::{json, Map, Value};
use std::path::{Path, PathBuf};

pub const MAX_BYTES: usize = 1_048_576;
pub const READING_SIZES: [i64; 3] = [100, 125, 150];
pub type Kept = Result<(), Wrong>;

#[derive(Clone, Debug)]
pub struct Profile { pub state: Map<String, Value>, pub load_error: String, pub read_only: bool, saved: Option<String> }

fn fresh() -> Map<String, Value> {
    let Value::Object(state) = json!({"version": 1, "notes": {}, "bays": {}, "lighting": "Local", "reduce_motion": false, "low_effects": false, "strong_focus": false, "reading_size": 100, "receipt": {}, "workbench": {}, "crew_chat": {}, "multiverse": {}, "agent_defaults": {}, "worker_handoff": {}, "model_usage": {}, "agent_policy": {}, "crew_memory": {}, "afterhours": {}, "dead_signal": {}, "poolnet": {}, "poolnet_desk": {}, "poolnet_audio": {}, "world_packages": {}, "world_layouts": {}, "rail_desks": {}, "abyssal": {}, "crossroads": {}, "somnia": {}, "custom_crew": {}, "colony_sim": {}, "wing_nooks": {}, "somnia_life": {}}) else { unreachable!() };
    state
}
impl Default for Profile { fn default() -> Self { Self::new() } }
impl Profile {
    /// A profile that nothing was saved in yet.
    pub fn new() -> Self { Self { state: fresh(), load_error: String::new(), read_only: false, saved: None } }
    fn refused(why: &str) -> Self { Self { load_error: format!("Local profile {why}. The app will not write it."), ..Self::new() } }
    /// The copy of a profile somebody chose. A file that is not there is a new profile, as in the original.
    pub fn read(file: &Path) -> Self {
        use std::io::Read;
        if !file.is_file() { return Self::new(); }
        let mut bytes = Vec::new();
        match std::fs::File::open(file).and_then(|f| f.take(MAX_BYTES as u64 + 1).read_to_end(&mut bytes)) {
            Err(_) => Self::refused("could not be opened"),
            Ok(_) if bytes.len() > MAX_BYTES => Self::refused("is too large"),
            Ok(_) => Self::of(&String::from_utf8_lossy(&bytes)),
        }
    }
    /// The text of a saved profile.
    pub fn of(text: &str) -> Self {
        if text.len() > MAX_BYTES { return Self::refused("is too large"); }
        let Some(data) = gd::parse(&exact_text::repaired(text.strip_prefix('\u{feff}').unwrap_or(text))) else { return Self::refused("is not valid JSON") };
        let Value::Object(mut found) = data else { return Self::refused("is invalid or uses an unsupported version") };
        if !exact_text::is_number(found.get("version"), 1) { return Self::refused("is invalid or uses an unsupported version"); }
        let mut state = fresh();
        if state.iter().any(|(k, v)| v.is_object() && found.get(k).is_some_and(|v| !v.is_object())) { return Self::refused("contains an invalid section"); }
        if found.get("lighting").is_some_and(|v| !matches!(v.as_str(), Some("Local" | "Night" | "Dawn" | "Day" | "Dusk"))) { return Self::refused("contains an invalid lighting setting"); }
        for (key, what) in [("reduce_motion", "motion"), ("full_motion", "motion"), ("low_effects", "effects"), ("strong_focus", "keyboard focus")] {
            if found.get(key).is_some_and(|v| !v.is_boolean()) { return Self::refused(&format!("contains an invalid {what} setting")); }
        }
        if let Some(size) = found.get_mut("reading_size") {
            let Some(n) = READING_SIZES.iter().find(|n| exact_text::is_number(Some(size), **n)) else { return Self::refused("contains an invalid reading size") };
            *size = json!(n);
        }
        // Fields of the same version that this build does not know are kept.
        state.extend(found);
        Self { state, load_error: String::new(), read_only: false, saved: Some(text.into()) }
    }
    /// What the Godot edition would have in its file now, or nothing before the first save.
    pub fn saved(&self) -> Option<&str> { self.saved.as_deref() }
    pub fn section(&self, key: &str) -> &Map<String, Value> { self.state.get(key).map_or_else(|| gd::map(&Value::Null), gd::map) }

    fn save(&mut self) -> Kept {
        if self.read_only || !self.load_error.is_empty() { return Err(Wrong::Unauthorized); }
        self.saved = Some(payload(&self.state)?);
        Ok(())
    }
    fn change(&mut self, change: impl FnOnce(&mut Map<String, Value>)) -> Kept {
        let old = self.state.clone();
        change(&mut self.state);
        self.save().inspect_err(|_| self.state = old)
    }
    /// One section, or with a key one entry of it. A save that fails leaves the state as it was.
    pub fn set_value(&mut self, section: &str, key: &str, value: Value) -> Kept {
        if !key.is_empty() && !self.state.get(section).is_some_and(Value::is_object) { return Err(Wrong::InvalidParameter); }
        self.change(|state| if key.is_empty() { state.insert(section.into(), value); } else { state[section][key] = value; })
    }
    /// Several sections in one save.
    pub fn set_values(&mut self, sections: Vec<(&str, Value)>) -> Kept {
        if sections.iter().any(|(k, v)| !v.is_object() || self.state.get(*k).is_some_and(|v| !v.is_object())) { return Err(Wrong::InvalidParameter); }
        self.change(|state| for (k, v) in sections { state.insert(k.into(), v); })
    }
    /// What a recovery copy holds: everything but the one-use worker approval, with dispatch paused.
    /// The original writes it into a new folder; here it is only the text.
    pub fn recovery_copy(&self) -> liminal_base::Res<String> {
        if self.read_only || !self.load_error.is_empty() { liminal_base::fail!("Only the writer of a readable profile can make a recovery copy."); }
        let mut copy = self.state.clone();
        copy.insert("worker_handoff".into(), json!({}));
        if self.section("workbench").is_empty() { copy.insert("workbench".into(), json!({"next": 1, "paused": true, "tasks": [], "events": []})); }
        else { copy["workbench"]["paused"] = json!(true); }
        payload(&copy).map_err(|e| liminal_base::Fail::new(match e { Wrong::OutOfMemory => "The recovery copy would exceed the supported profile size.", _ => "The recovery copy could not be written in a form that can be read back." }))
    }
}
fn payload(state: &Map<String, Value>) -> Result<String, Wrong> {
    let text = exact_text::json(&Value::Object(state.clone()), "");
    if text.len() > MAX_BYTES { return Err(Wrong::OutOfMemory); }
    if gd::parse(&text).is_none() { return Err(Wrong::InvalidData); }
    Ok(text)
}

/// The folder that a Godot app holds beside its profile while it may write it.
pub fn lease_of(profile: &Path) -> PathBuf { let mut p = profile.as_os_str().to_owned(); p.push(".writer"); p.into() }
/// Whether a Godot app or worker is using this profile, or was cut off while it did. Such a file can
/// change while it is copied.
pub fn occupied(profile: &Path) -> bool { let p = lease_of(profile); p.is_dir() || p.is_file() }
