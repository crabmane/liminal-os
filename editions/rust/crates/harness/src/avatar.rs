//! Modular avatars: a few parts, each from a fixed list, so any combination draws correctly.
//! Rust counterpart of `src/harness/avatar.js`.
use liminal_base::{fail, Map, Res, Value};

pub const PARTS: &[(&str, &[&str])] = &[
    ("body", &["person", "robot"]),
    ("skin", &["#f6d7b8", "#e8b98f", "#c98e62", "#9a6440", "#6b4428", "#c8d0d8"]),
    ("hair", &["none", "short", "long", "bun", "spiky", "swept"]),
    ("hairColor", &["#f4f1ea", "#2b2118", "#6b3e1f", "#d9a441", "#b8442f", "#6a5acd"]),
    ("outfit", &["#3b6fd8", "#1fa39a", "#7d4cc9", "#6b7280", "#b08d57", "#d9534f", "#3f8f4a"]),
    ("accessory", &["none", "glasses", "visor", "hat", "headband", "antenna", "sparkle"]),
];
/// Name, focus, and the look it starts from, in the order of `PARTS`.
pub const PROFESSIONS: &[(&str, &str, [&str; 6])] = &[
    ("Architect", "system design", ["person", "#f6d7b8", "swept", "#f4f1ea", "#3b6fd8", "glasses"]),
    ("Engineer", "software development", ["person", "#c98e62", "short", "#2b2118", "#1fa39a", "headband"]),
    ("Oracle", "research", ["person", "#e8b98f", "long", "#6a5acd", "#7d4cc9", "hat"]),
    ("Sentinel", "security review", ["person", "#9a6440", "short", "#2b2118", "#6b7280", "visor"]),
    ("Archivist", "memory and documentation", ["person", "#f6d7b8", "bun", "#6b3e1f", "#b08d57", "glasses"]),
    ("Caretaker", "infrastructure and upkeep", ["robot", "#c8d0d8", "none", "#2b2118", "#1fa39a", "antenna"]),
];
pub fn focus(profession: &str) -> Option<&'static str> { PROFESSIONS.iter().find(|p| p.0 == profession).map(|p| p.1) }

/// Fills missing parts from the profession's look and refuses anything not in the part lists.
pub fn normalize(avatar: Option<&Value>, profession: &str) -> Res<Value> { normalize_from(avatar, profession, None) }
/// The same, where a plugin that adds the profession gives the look it starts from.
pub fn normalize_from(avatar: Option<&Value>, profession: &str, base: Option<&Value>) -> Res<Value> {
    let known = PROFESSIONS.iter().find(|p| p.0 == profession);
    let mut out: Map<String, Value> = match (known, base.and_then(Value::as_object)) {
        (None, Some(b)) => b.clone(),
        (p, _) => PARTS.iter().zip(p.unwrap_or(&PROFESSIONS[1]).2).map(|((k, _), v)| ((*k).into(), v.into())).collect(),
    };
    match avatar {
        None | Some(Value::Null) => {}
        Some(Value::Object(given)) => for (k, v) in given {
            let Some((_, list)) = PARTS.iter().find(|(name, _)| name == k) else { fail!("Avatars have no \"{k}\" part.") };
            if !v.as_str().is_some_and(|v| list.contains(&v)) { fail!("Choose a {k} from the list."); }
            out.insert(k.clone(), v.clone());
        },
        Some(_) => fail!("Invalid avatar."),
    }
    Ok(Value::Object(out))
}
