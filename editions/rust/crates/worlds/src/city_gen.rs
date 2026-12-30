//! city_gen.gd (3D): which `liminal-city/1` layout the 3D edition takes, and what it says to one it does
//! not take. The blocks, rooms, stations and skies it makes are the desktop's to the last number, so they
//! are `liminal_city`'s and are not written again: `Layout::drawn` hands a layout over to them.
//! What differs from the desktop: a layout is only read and never made or saved; a file with anything
//! unknown is refused whole in this edition's own words; a value may be left out that the desktop asks
//! for (`overrides`, an empty change), and the same id twice is taken; imported models and agents are
//! kept, counted and not drawn; and a furnished room that cannot be used stays as it was generated.
use crate::gd;
use liminal_base::{fail, json, Map, Res, Value};
use liminal_city::{data, furnish, generate::Building, interior::{interior, room_solid, Room, WALKER}, kit, people, schema::{self, Edits}};

const BYTES: usize = 512 * 1024;
const KEYS: [&str; 12] = ["buildings", "overrides", "removed", "posts", "homes", "wear", "districts", "blocks", "props", "models", "rooms", "theme"];

#[derive(Clone, Debug, PartialEq)]
pub struct Layout { pub seed: String, pub name: String, /** Every kind of change, those the file leaves out as empty. */ pub edits: Value, /** Models, workplaces, homes and outfits: kept and not drawn. */ pub skipped: [usize; 4] }
impl Layout {
    /// The changes as the desktop's own functions take them. What only this edition lets pass is refused
    /// here in the desktop's words.
    pub fn drawn(&self) -> Result<Edits, String> { schema::valid_edits(Some(&self.edits)) }
}

// The engine's patterns end at `$`, which also stands before one last line break.
fn end(s: &str) -> &str { s.strip_suffix('\n').unwrap_or(s) }
fn of(s: &str, low: usize, high: usize, ok: impl Fn(u8) -> bool) -> bool { (low..=high).contains(&s.len()) && s.bytes().all(ok) }
fn hex(s: &str, n: usize) -> bool { of(s, n, n, |b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) }
fn coded(s: &str, head: &str) -> bool { end(s).strip_prefix(head).is_some_and(|r| hex(r, 8)) }
fn digits(s: &str, most: usize) -> bool { of(s, 1, most, |b| b.is_ascii_digit()) }
fn signed(s: &str, most: usize) -> bool { digits(s.strip_prefix('-').unwrap_or(s), most) }
fn two(s: &str, by: char, most: usize) -> bool { s.split_once(by).is_some_and(|(a, b)| signed(a, most) && signed(b, most)) }
fn low(b: u8) -> bool { b.is_ascii_lowercase() || b.is_ascii_digit() }
fn is_id(s: &str) -> bool {
    let s = end(s);
    if let Some(r) = s.strip_prefix("g_") { let p: Vec<&str> = r.split('_').collect(); return p.len() == 3 && signed(p[0], 5) && signed(p[1], 5) && digits(p[2], 2); }
    if let Some(r) = s.strip_prefix("u_") { let p: Vec<&str> = r.split('-').collect(); return p.len() == 5 && p.iter().zip([8, 4, 4, 4, 12]).all(|(p, n)| hex(p, n)); }
    s.split_once('.').is_some_and(|(a, b)| of(a, 3, 16, |b| b.is_ascii_lowercase()) && of(b, 2, 40, |b| low(b) || b == b'-'))
}
fn is_agent(s: &str) -> bool { of(end(s), 1, 64, |b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') }
/// `desk@12.25,3.5`: a piece the generator made, by its part and place.
fn is_piece(s: &str) -> bool {
    let at = |s: &str| { let (a, b) = s.split_once('.').unwrap_or((s, "0")); digits(a, 2) && digits(b, 2) };
    end(s).split_once('@').is_some_and(|(p, r)| p.starts_with(|c: char| c.is_ascii_lowercase()) && of(p, 2, 24, |b| low(b) || b == b'_') && r.split_once(',').is_some_and(|(x, z)| at(x) && at(z)))
}
fn is_seed(s: &str) -> bool { let s = end(s); s.starts_with(|c: char| c.is_ascii_alphanumeric()) && of(s, 1, 32, |b| b.is_ascii_alphanumeric() || b" _-".contains(&b)) }

fn text(v: Option<&Value>, ok: impl Fn(&str) -> bool) -> bool { v.and_then(Value::as_str).is_some_and(ok) }
fn name(v: Option<&Value>) -> bool {
    text(v, |s| gd::strip(s) == s && (1..=60).contains(&gd::len(s)) && !s.chars().any(|c| c < ' ' || matches!(c, '\u{7f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')))
}
fn whole(v: Option<&Value>, low: i64, high: i64) -> bool { gd::whole(v, low, high).is_some() }
fn turn(m: &Map<String, Value>) -> bool { !m.contains_key("rot") || whole(m.get("rot"), 0, 3) }
fn half(v: Option<&Value>) -> bool { v.and_then(Value::as_f64).is_some_and(|n| (0.5..=23.5).contains(&n) && (n * 2.0).fract() == 0.0) }
fn only<'a>(v: Option<&'a Value>, keys: &[&str]) -> Option<&'a Map<String, Value>> { v.and_then(Value::as_object).filter(|m| m.keys().all(|k| keys.contains(&k.as_str()))) }
/// Whether a field is missing or passes.
fn may(m: &Map<String, Value>, key: &str, ok: impl Fn(Option<&Value>) -> bool) -> bool { !m.contains_key(key) || ok(m.get(key)) }
fn known(table: &'static str) -> impl Fn(Option<&Value>) -> bool { move |v| text(v, |s| data::map(table).contains_key(s)) }
/// What is wrong with how a building looks, or nothing.
fn look(m: &Map<String, Value>, need: bool) -> &'static str {
    if !may(m, "name", name) || (need && !m.contains_key("name")) { return "a name"; }
    if !may(m, "style", known("looks")) { return "a style"; }
    if !may(m, "floors", |v| whole(v, 1, 60)) { return "a number of floors"; }
    if !may(m, "tint", |v| whole(v, 0, 3)) { return "a tint"; }
    if !may(m, "room", known("rooms")) { return "a room"; }
    if !may(m, "app", |v| v.is_some_and(|v| v.is_null() || v.is_object())) { return "an app"; }
    ""
}
fn table<'a>(e: &'a Value, key: &str, most: usize) -> Option<&'a Map<String, Value>> { e[key].as_object().filter(|m| m.len() <= most) }
fn list<'a>(v: Option<&'a Value>, most: usize) -> Option<&'a Vec<Value>> { v.and_then(Value::as_array).filter(|l| l.len() <= most) }

/// Reads a layout file's text. The first thing that is wrong is what is told.
pub fn read_layout(contents: &str) -> Res<Layout> {
    if contents.len() > BYTES { fail!("A city layout file is at most 512 KB."); }
    let Some(v) = gd::parse(contents).filter(Value::is_object) else { fail!("That file is not a city layout.") };
    if only(Some(&v), &["format", "seed", "name", "edits"]).is_none() { fail!("The layout has a field this edition does not know."); }
    if v.get("format").is_none_or(|f| f != "liminal-city/1") { fail!("This is not a liminal-city/1 layout."); }
    if !text(v.get("seed"), is_seed) { fail!("The layout's seed is not a seed."); }
    if !may(gd::map(&v), "name", name) { fail!("The layout's name cannot be shown."); }
    let Some(changes) = only(v.get("edits"), &KEYS) else { fail!("The layout's changes have a field this edition does not know.") };
    let mut e = json!({"buildings": [], "overrides": {}, "removed": [], "posts": {}, "homes": {}, "wear": {}, "districts": {}, "blocks": {}, "props": [], "models": [], "rooms": {}, "theme": "standard"});
    for (k, v) in changes { e[k] = v.clone(); }
    let coord = |m: &Map<String, Value>, k: &str| whole(m.get(k), -schema::COORD, schema::COORD);

    let Some(rows) = list(e.get("buildings"), 512) else { fail!("Too many placed buildings.") };
    for b in rows {
        let Some(b) = only(Some(b), &["id", "name", "type", "style", "floors", "x", "z", "w", "d", "rot", "tint", "app", "room", "roomKey"]) else { fail!("A placed building has a field this edition does not know.") };
        if !may(b, "roomKey", |v| text(v, |s| hex(end(s), 8))) { fail!("A placed building has a room key that is not one."); }
        if !text(b.get("id"), |s| s.starts_with("u_") && is_id(s)) { fail!("A placed building has no proper id."); }
        let why = look(b, true);
        if !why.is_empty() || !b.contains_key("style") || !b.contains_key("floors") { fail!("A placed building has a bad value: {}.", if why.is_empty() { "a style or floors" } else { why }); }
        if !text(b.get("type"), |s| data::map("types").contains_key(s) || s.starts_with("plugin:")) { fail!("A placed building has an unknown type."); }
        if !(coord(b, "x") && coord(b, "z") && whole(b.get("w"), 4, 52) && whole(b.get("d"), 4, 52) && turn(b)) { fail!("A placed building stands where no building can."); }
    }
    let Some(rows) = table(&e, "overrides", 2048) else { fail!("Too many changed buildings.") };
    for (id, o) in rows { if !is_id(id) || only(Some(o), &["name", "style", "floors", "tint", "app", "room"]).is_none_or(|o| !look(o, false).is_empty()) { fail!("A changed building is not valid."); } }
    let Some(rows) = list(e.get("removed"), 2048) else { fail!("Too many removed buildings.") };
    if !rows.iter().all(|id| text(Some(id), is_id)) { fail!("A removed building has no proper id."); }
    let Some(rows) = table(&e, "districts", 256) else { fail!("Too many named districts.") };
    for (id, d) in rows {
        let Some(d) = only(Some(d), &["name", "color", "zone"]).filter(|d| end(id).strip_prefix("outer_").is_some_and(|r| two(r, '_', 4)) && name(d.get("name"))) else { fail!("A named district is not valid.") };
        if !may(d, "color", |v| text(v, |s| end(s).strip_prefix('#').is_some_and(|r| of(r, 6, 6, |b| b.is_ascii_hexdigit())))) { fail!("A district colour is not a colour."); }
        if !may(d, "zone", known("zones")) { fail!("A district has zoning this edition does not know."); }
    }
    let Some(rows) = table(&e, "blocks", 1024) else { fail!("Too many changed blocks.") };
    for (key, c) in rows {
        let Some(c) = only(Some(c), &["pattern", "street"]).filter(|_| two(end(key), ',', 5)) else { fail!("A changed block is not valid.") };
        if !may(c, "pattern", |v| text(v, |s| s == "park" || s == "plaza")) { fail!("A block has a plan this edition does not know."); }
        if !may(c, "street", |v| text(v, |s| s == "walk")) { fail!("A block's street has a kind this edition does not know."); }
    }
    let Some(rows) = list(e.get("props"), 512) else { fail!("Too many street parts.") };
    for p in rows {
        let Some(p) = only(Some(p), &["id", "part", "x", "z", "rot"]).filter(|p| text(p.get("id"), |s| coded(s, "k_"))) else { fail!("A street part is not valid.") };
        if !text(p.get("part"), |s| kit::part(s).is_some_and(|k| ["street", "nature", "vehicle"].contains(&k.category))) { fail!("A street part is not one that stands in a street."); }
        if !(coord(p, "x") && coord(p, "z") && turn(p)) { fail!("A street part stands where none can."); }
    }
    if !known("themes")(e.get("theme")) { fail!("The layout has a theme this edition does not know."); }
    let (Some(models), Some(posts)) = (list(e.get("models"), 128), table(&e, "posts", 512)) else { fail!("The layout lists too many models or workplaces.") };
    // Where each agent works and lives, and what it wears: checked like the rest, kept and counted.
    let (Some(homes), Some(wear)) = (table(&e, "homes", 512), table(&e, "wear", 512)) else { fail!("The layout lists too many homes or outfits.") };
    if !posts.iter().chain(homes).all(|(agent, id)| is_agent(agent) && text(Some(id), is_id)) { fail!("An agent's workplace or home is not valid."); }
    for (agent, worn) in wear {
        let Some(worn) = only(Some(worn), &["top", "bottom", "hat"]).filter(|w| is_agent(agent) && !w.is_empty()) else { fail!("An agent's clothing is not valid.") };
        let one = |k: &str, l: &str| may(worn, k, |v| whole(v, 0, people::wear_count(l) as i64 - 1));
        if !one("top", "tops") { fail!("An agent's clothing has a top that is not one."); }
        if !one("bottom", "bottoms") { fail!("An agent's clothing has trousers that are not one."); }
        if !may(worn, "hat", |v| text(v, |s| people::hats().any(|h| h == s))) { fail!("An agent's clothing has a hat that is not one."); }
    }
    // The data is checked here; whether a piece fits its room is found out at the door.
    let Some(rows) = table(&e, "rooms", 256) else { fail!("Too many furnished rooms.") };
    for (id, room) in rows {
        let none = json!([]);
        let edit = only(Some(room), &["added", "removed"]).filter(|_| is_id(id)).and_then(|r| Some((list(r.get("added").or(Some(&none)), 40)?, list(r.get("removed").or(Some(&none)), 60)?)));
        let Some((added, taken)) = edit.filter(|(a, t)| a.len() + t.len() > 0) else { fail!("A furnished room is not valid.") };
        let mut seen: Vec<&str> = vec![];
        for f in added {
            let Some(f) = only(Some(f), &["id", "part", "x", "z", "rot"]).filter(|f| text(f.get("id"), |s| coded(s, "f_") && !seen.contains(&s))) else { fail!("A piece of furniture is not valid.") };
            seen.extend(f["id"].as_str());
            if !text(f.get("part"), |s| schema::room_parts().any(|p| p == s)) { fail!("A piece of furniture is not one that stands in a room."); }
            if !(half(f.get("x")) && half(f.get("z")) && turn(f)) { fail!("A piece of furniture stands where none can."); }
        }
        if !taken.iter().all(|k| text(Some(k), is_piece)) { fail!("A piece taken out of a room is not named properly."); }
    }
    let skipped = [models.len(), posts.len(), homes.len(), wear.len()];
    Ok(Layout { seed: gd::text(&v, "seed").into(), name: v.get("name").and_then(Value::as_str).unwrap_or("City layout").into(), edits: e, skipped })
}

/// The inside of a building with its owner's furniture, or as it was generated and why. Nothing for a
/// building that has no inside.
pub fn room_for(b: &Building, edits: &Edits) -> Option<(Room, Option<&'static str>)> {
    let plain = interior(b)?;
    let Some(edit) = edits.rooms.get(&b.id) else { return Some((plain, None)) };
    let with = |room: &Room, added, removed| furnish::furnish(room.clone(), Some(&schema::RoomEdit { added, removed }));
    let mut room = with(&plain, vec![], edit.removed.clone());
    for f in &edit.added {
        let next = with(&room, vec![f.clone()], vec![]);
        if next.parts.last().is_none_or(|p| furnish::check_piece(&room, p, &room.parts).is_err()) { return Some((plain, Some("Furniture overlaps a wall or another piece."))); }
        room = next;
    }
    if room_solid(&room, room.spawn.x, room.spawn.z, WALKER) { return Some((plain, Some("Furniture blocks the entrance."))); }
    // Taking a piece out alone cannot close a way.
    if !edit.added.is_empty() && furnish::check_furnished(&plain, &room).is_err() { return Some((plain, Some("Furniture blocks a route to a door, terminal or seat."))); }
    Some((room, None))
}
