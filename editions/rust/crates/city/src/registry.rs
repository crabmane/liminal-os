//! The building registration record and the index fast travel searches (src/core/city/registry.mjs).
//! A record is read from the generated city, the owner's edits and the app's recorded state; it is
//! never stored.
use crate::{districts::{district, districts, CHUNK}, generate::{Building, Origin}, interior::interior, live::{live_of, Pulse}, looks::opens_label, people::{first, known, people_of, shown, Pose}, schema::FORMAT, types::{is_plugin_type, opens_of, type_of, Opens}};
use liminal_base::js;
use serde_json::{json, Value};
use std::collections::HashSet;

pub const BUILDING_FIELDS: [&str; 13] = ["id", "type", "districtId", "coordinates", "app", "points", "interior", "status", "employees", "telemetry", "permissions", "customization", "persistence"];

/// Whether a building opens something, and if not, why, in words.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Access { pub state: &'static str, pub reason: Option<String> }
/// `has_panel` says which panels the running app has: a building never pretends to a screen that is not there.
pub fn access_of(b: &Building, has_panel: impl Fn(&str) -> bool) -> Access {
    let because = |state, reason: &str| Access { state, reason: Some(reason.to_owned()) };
    let kind = type_of(&b.kind);
    if kind.is_none() && is_plugin_type(&b.kind) { return because("plugin_off", "The plugin this building came from is not switched on."); }
    match opens_of(b) {
        None if kind.is_some_and(|k| k.scenery) => because("scenery", "Scenery. Nothing runs here."),
        None => because("unassigned", "No app is assigned to this building."),
        Some(Opens::Panel { panel, .. }) if !has_panel(&panel) => because("not_built", &format!("Not built yet: this version has no “{panel}” screen.")),
        Some(_) => Access { state: "open", reason: None },
    }
}
/// The record of one building, as data. `employees` are the ids of the agents whose workplace it is.
pub fn registration(b: &Building, pulse: Option<&Pulse>, has_panel: impl Fn(&str) -> bool, employees: &[String]) -> Value {
    let (kind, opens, access, room, live) = (type_of(&b.kind), opens_of(b), access_of(b, has_panel), interior(b), live_of(&b.kind, pulse));
    let (placed, named, open) = (b.origin == Origin::User, b.origin == Origin::Landmark, access.state == "open");
    let does = if open { "open" } else { "explain" };
    let mut points = vec![json!({ "id": "door", "space": "street", "x": b.door.0, "z": b.door.1, "does": does })];
    for p in room.iter().flat_map(|r| &r.points) { points.push(json!({ "id": p.id, "space": "room", "x": js::num(p.x), "z": js::num(p.z), "does": if p.kind == "exit" { "leave" } else { does } })); }
    let app = opens.as_ref().map(|o| { let mut v = o.json(); v["label"] = json!(opens_label(o)); v });
    json!({
        "id": b.id, "type": b.kind, "districtId": b.district_id,
        "coordinates": { "x": b.x, "z": b.z, "w": b.w, "d": b.d, "h": b.h, "floors": b.floors, "rot": b.rot, "door": [b.door.0, b.door.1], "chunk": [b.x.div_euclid(CHUNK), b.z.div_euclid(CHUNK)] },
        "app": app, "points": points,
        "interior": room.as_ref().map(|r| json!({ "kind": r.kind, "name": r.name, "w": js::num(r.w), "d": js::num(r.d), "parts": r.parts.len(), "seats": r.seats.len() })),
        "status": { "state": access.state, "reason": access.reason, "fiction": kind.as_ref().is_some_and(|k| k.fiction), "activity": live.as_ref().map(|l| l.state), "line": live.as_ref().map(|l| &l.line) },
        "employees": employees,
        "telemetry": live.as_ref().map(|l| json!({ "source": l.source, "share": l.share.map(js::num), "readings": l.readings.iter().map(|r| json!({ "label": r.label, "value": js::num(r.value), "unit": r.unit })).collect::<Vec<_>>() })),
        "permissions": { "open": open, "enter": room.is_some(), "rename": true, "assign": true, "restyle": true, "move": placed, "remove": !named },
        "customization": { "name": b.name, "style": b.style, "tint": b.tint, "floors": b.floors, "app": b.app.as_ref().and_then(|a| a.as_ref().map(Opens::json)), "edited": placed || b.edited },
        "persistence": { "format": FORMAT, "origin": b.origin.name(), "saved": if placed { "placed" } else if b.edited { "changed" } else { "generated" }, "plugin": kind.as_ref().and_then(|k| k.plugin.as_ref()) },
    })
}
/// One thing fast travel can find. Each leads to a building; `entity` is the record it stands for.
#[derive(Clone, Debug, PartialEq)]
pub struct Entry<'a> { pub kind: &'static str, pub label: String, pub hay: String, pub building: &'a Building, pub entity: Option<Value> }
fn cap(s: &str) -> String { let s = s.strip_prefix("the ").unwrap_or(s); let mut c = s.chars(); c.next().map_or(String::new(), |f| f.to_uppercase().chain(c).collect()) }
/// What an agent is doing, for the index. A state nobody knows reads as idle.
fn doing(state: &str) -> &'static str {
    match state { "planning" => "planning", "working" => "working", "tool" => "using a tool", "collaborating" => "working with a colleague", "testing" => "testing", "approval" => "waiting for you", "dependencies" => "waiting on other work", "blocked" | "failed" => "held", _ => "idle" }
}
/// Everything fast travel can find: districts, buildings, the apps behind them and, from the app's
/// recorded state (null when it is not there), agents, projects and departments.
pub fn city_index<'a>(buildings: &'a [Building], state: &Value) -> Vec<Entry<'a>> {
    let mut out = Vec::new();
    let mut add = |kind, label, hay, building, entity| out.push(Entry { kind, label, hay, building, entity });
    for d in districts() { if let Some(b) = buildings.iter().find(|b| b.district_id == d.id) { add("district", format!("{} {}", d.n, d.name), format!("{} district", d.name), b, None); } }
    for b in buildings { let d = district(&b.district_id).map(|d| d.name); add("building", format!("{} · {}", b.name, d.unwrap_or("Outer city")), format!("{} {}", b.name, d.unwrap_or("")), b, None); }
    let mut panels = HashSet::new();
    for b in buildings {
        let Some(o) = opens_of(b) else { continue };
        let Some(panel) = o.panel().filter(|p| panels.insert((*p).to_owned())) else { continue };
        add("app", format!("{} · app, in {}", cap(opens_label(&o)), b.name), format!("{} app {panel}", opens_label(&o)), b, None);
    }
    if !known(state) { return out; }
    let list = |k: &str| state[k].as_array().map_or(&[][..], Vec::as_slice);
    // An agent leads to where it is right now: its seat's building when working, a door when not.
    for p in people_of(state, buildings, None) {
        let Some(b) = buildings.iter().find(|b| b.id == p.place.building_id) else { continue };
        let words = if matches!(p.pose, Pose::Working | Pose::Held) { doing(list("agents").iter().find(|a| a["id"] == p.id.as_str()).and_then(|a| a["state"].as_str()).unwrap_or("")) } else { p.pose.words() };
        add("agent", format!("{} · agent, {}, {words}", p.name, p.profession), format!("{} {} agent", p.name, p.profession), b, Some(json!(p.id)));
    }
    for (kind, key, types) in [("project", "projects", &["project_office", "admin_tower"][..]), ("department", "departments", &["department_office", "org_hq", "admin_tower"])] {
        let Some(b) = first(buildings, types) else { continue };
        for p in list(key) { let name = shown(&p["name"], 60); add(kind, format!("{name} · {kind}"), format!("{name} {kind}"), b, p.get("id").cloned()); }
    }
    if let (Some(b), Some(n)) = (library(buildings), state["memories"].as_f64().filter(|n| n.fract() == 0.0)) {
        add("documents", format!("Documents and memories ({}) · in {}", js::num_text(n), b.name), "documents memories notes knowledge files".into(), b, None);
    }
    out
}
fn library(buildings: &[Building]) -> Option<&Building> { first(buildings, &["infinite_library", "memory_bank"]) }
/// A found document as an entry: it leads to the library, where the Memory Archive holds it.
pub fn document_entry<'a>(buildings: &'a [Building], memory: &Value) -> Option<Entry<'a>> {
    let b = library(buildings)?;
    memory["title"].as_str()?;
    let title = shown(&memory["title"], 60);
    Some(Entry { kind: "document", label: format!("{title} · document, in {}", b.name), hay: format!("{title} document"), building: b, entity: memory.get("id").cloned() })
}
