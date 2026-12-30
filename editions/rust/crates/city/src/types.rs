//! Building types and what each opens (src/core/city/types.mjs).
use crate::{data, generate::Building};
use serde_json::{json, Map, Value};
use std::sync::{Arc, OnceLock, RwLock};

/// What a building opens: a panel of the app, or an action (finder, map, travel, room).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Opens { Panel { panel: String, arg: Option<String> }, Action { action: String, arg: Option<String> } }
impl Opens {
    pub fn read(v: &Value) -> Option<Self> {
        let arg = v["arg"].as_str().map(str::to_owned);
        match (v["panel"].as_str(), v["action"].as_str()) {
            (Some(p), _) => Some(Self::Panel { panel: p.to_owned(), arg }),
            (_, Some(a)) => Some(Self::Action { action: a.to_owned(), arg }),
            _ => None,
        }
    }
    pub fn json(&self) -> Value {
        match self {
            Self::Panel { panel, arg: None } => json!({ "panel": panel }),
            Self::Panel { panel, arg } => json!({ "panel": panel, "arg": arg }),
            Self::Action { action, arg } => json!({ "action": action, "arg": arg }),
        }
    }
    pub fn panel(&self) -> Option<&str> { if let Self::Panel { panel, .. } = self { Some(panel) } else { None } }
}
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Kind {
    pub label: String, pub style: String, pub floors: i64, pub opens: Option<Opens>, pub about: String,
    /// The recorded state that lights its windows, and the record one building of this type stands for.
    pub live: Option<String>, pub binds: Option<String>,
    pub fiction: bool, pub scenery: bool, pub vacant: bool, pub plugin: Option<String>,
}
impl Kind {
    pub fn read(v: &Value) -> Self {
        let s = |k: &str| v[k].as_str().map(str::to_owned);
        Self { label: s("label").unwrap_or_default(), style: s("style").unwrap_or_default(), floors: data::whole(&v["floors"]), opens: Opens::read(&v["opens"]), about: s("about").unwrap_or_default(),
            live: s("live"), binds: s("binds"), fiction: data::yes(&v["fiction"]), scenery: data::yes(&v["scenery"]), vacant: data::yes(&v["vacant"]), plugin: s("plugin") }
    }
    pub fn json(&self) -> Value {
        let mut m = Map::new();
        m.insert("label".into(), json!(self.label)); m.insert("style".into(), json!(self.style)); m.insert("floors".into(), json!(self.floors));
        m.insert("opens".into(), self.opens.as_ref().map_or(Value::Null, Opens::json)); m.insert("about".into(), json!(self.about));
        for (k, v) in [("live", &self.live), ("binds", &self.binds), ("plugin", &self.plugin)] { if let Some(v) = v { m.insert(k.into(), json!(v)); } }
        for (k, v) in [("fiction", self.fiction), ("scenery", self.scenery), ("vacant", self.vacant)] { if v { m.insert(k.into(), json!(true)); } }
        Value::Object(m)
    }
}
type List = Vec<(String, Arc<Kind>)>;
/// Every type the app ships with, in the original's order.
pub fn types() -> &'static List {
    static TYPES: OnceLock<List> = OnceLock::new();
    TYPES.get_or_init(|| data::map("types").iter().map(|(id, v)| (id.clone(), Arc::new(Kind::read(v)))).collect())
}
fn slug(s: &str) -> bool { s.len() <= 30 && s.starts_with(|c: char| c.is_ascii_lowercase()) && s.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-') }
/// One part of a plugin's type id: 1 to 30 lowercase letters, digits and hyphens.
pub(crate) fn plugin_part(s: &str) -> bool { slug(s) }
/// `plugin.<plugin>.<building>`.
pub fn is_plugin_type(id: &str) -> bool { id.strip_prefix("plugin.").and_then(|r| r.split_once('.')).is_some_and(|(a, b)| slug(a) && slug(b)) }

static ADDED: RwLock<List> = RwLock::new(Vec::new());
/// The types of the plugins that are switched on. Replaces the list this process had.
pub fn set_plugin_types(list: Vec<(String, Kind)>) {
    let mut added: List = Vec::new();
    for (id, kind) in list.into_iter().filter(|(id, _)| is_plugin_type(id)) {
        let kind = Arc::new(kind);
        match added.iter_mut().find(|(k, _)| *k == id) { Some(old) => old.1 = kind, None => added.push((id, kind)) }
    }
    *ADDED.write().unwrap_or_else(|e| e.into_inner()) = added;
}
pub fn plugin_types() -> List { ADDED.read().unwrap_or_else(|e| e.into_inner()).clone() }
pub fn type_of(id: &str) -> Option<Arc<Kind>> {
    if let Some((_, k)) = types().iter().find(|(k, _)| k == id) { return Some(k.clone()); }
    ADDED.read().unwrap_or_else(|e| e.into_inner()).iter().find(|(k, _)| k == id).map(|(_, k)| k.clone())
}
/// What a building opens. An assignment its owner made, nothing included, wins over its type's.
pub fn opens_of(b: &Building) -> Option<Opens> {
    match &b.app { Some(app) => app.clone(), None => type_of(&b.kind).and_then(|k| k.opens.clone()) }
}
