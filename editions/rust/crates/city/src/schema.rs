//! What may be saved, exported and imported, format "liminal-city/1" (src/core/city/schema.mjs).
//! Everything from outside goes through these; unknown fields and unknown versions are refused.
use crate::{data, districts::{outer_grid, CHUNK}, interior::is_room, kit::{kit, part}, looks::theme, people::{hats, wear_count}, types::{is_plugin_type, plugin_part, type_of, Kind, Opens}};
use liminal_base::js;
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};

pub const FORMAT: &str = "liminal-city/1";
pub const BUILDING_FORMAT: &str = "liminal-city-building/1";
pub const COORD: i64 = 4096 * CHUNK;
pub fn limit(name: &str) -> i64 { data::whole(&data::table("limits")[name]) }
/// A refusal, in the words the owner reads.
pub type Res<T> = Result<T, String>;
fn no<T>(why: impl Into<String>) -> Res<T> { Err(why.into()) }
fn need(ok: bool, why: &str) -> Res<()> { if ok { Ok(()) } else { no(why) } }

/// Things by id, in the order they were saved.
#[derive(Clone, Debug)]
pub struct Table<T> { list: Vec<(String, T)>, at: HashMap<String, usize> }
impl<T> Default for Table<T> { fn default() -> Self { Self { list: Vec::new(), at: HashMap::new() } } }
impl<T: PartialEq> PartialEq for Table<T> { fn eq(&self, o: &Self) -> bool { self.list == o.list } }
impl<T> Table<T> {
    pub fn get(&self, id: &str) -> Option<&T> { self.at.get(id).map(|&i| &self.list[i].1) }
    pub fn iter(&self) -> impl Iterator<Item = (&str, &T)> { self.list.iter().map(|(k, v)| (k.as_str(), v)) }
    pub fn len(&self) -> usize { self.list.len() }
    pub fn is_empty(&self) -> bool { self.list.is_empty() }
    pub fn insert(&mut self, id: String, v: T) {
        match self.at.get(&id) { Some(&i) => self.list[i].1 = v, None => { self.at.insert(id.clone(), self.list.len()); self.list.push((id, v)); } }
    }
    fn json(&self, f: impl Fn(&T) -> Value) -> Value { Value::Object(self.list.iter().map(|(k, v)| (k.clone(), f(v))).collect()) }
}
/// Ids that are listed, looked up once for every building of a block.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Ids { list: Vec<String>, set: HashSet<String> }
impl Ids {
    pub fn new(list: impl IntoIterator<Item = String>) -> Self { let mut out = Self::default(); for id in list { if out.set.insert(id.clone()) { out.list.push(id); } } out }
    pub fn contains(&self, id: &str) -> bool { self.set.contains(id) }
    pub fn list(&self) -> &[String] { &self.list }
}
/// What an owner changed about a building. `app` of `Some(None)` says it opens nothing.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Change { pub name: Option<String>, pub kind: Option<String>, pub style: Option<String>, pub tint: Option<i64>, pub floors: Option<i64>, pub app: Option<Option<Opens>>, pub room: Option<String> }
/// A building the owner placed: x, z is its north-west corner, rot the door side.
#[derive(Clone, Debug, PartialEq)]
pub struct Own { pub id: String, pub name: String, pub kind: String, pub style: String, pub tint: i64, pub floors: i64, pub app: Option<Option<Opens>>, pub room: Option<String>, pub room_key: Option<String>, pub x: i64, pub z: i64, pub w: i64, pub d: i64, pub rot: i64 }
#[derive(Clone, Debug, PartialEq)]
pub struct OwnPart { pub id: String, pub part: &'static str, pub x: i64, pub z: i64, pub rot: i64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Model { pub id: String, pub asset: String, pub x: i64, pub z: i64, pub rot: i64, pub scale: i64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Outer { pub name: String, pub color: Option<String>, pub zone: Option<String> }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Laid { Park, Plaza }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BlockEdit { pub pattern: Option<Laid>, pub walk: bool }
#[derive(Clone, Debug, PartialEq)]
pub struct Furniture { pub id: String, pub part: &'static str, pub x: f64, pub z: f64, pub rot: i64 }
#[derive(Clone, Debug, Default, PartialEq)]
pub struct RoomEdit { pub added: Vec<Furniture>, pub removed: Vec<String> }
/// Clothing by the owner's choice; what is left out stays as the agent's avatar has it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Wear { pub top: Option<usize>, pub bottom: Option<usize>, pub hat: Option<String> }
#[derive(Clone, Debug, PartialEq)]
pub struct Edits {
    pub buildings: Vec<Own>, pub overrides: Table<Change>, pub removed: Ids, pub posts: Table<String>, pub homes: Table<String>, pub wear: Table<Wear>,
    pub districts: Table<Outer>, pub blocks: Table<BlockEdit>, pub props: Vec<OwnPart>, pub models: Vec<Model>, pub rooms: Table<RoomEdit>, pub theme: &'static str,
}
impl Default for Edits {
    fn default() -> Self { Self { buildings: vec![], overrides: Table::default(), removed: Ids::default(), posts: Table::default(), homes: Table::default(), wear: Table::default(), districts: Table::default(), blocks: Table::default(), props: vec![], models: vec![], rooms: Table::default(), theme: "standard" } }
}

// ---- writing ---------------------------------------------------------------------------------------
fn fields<const N: usize>(list: [(&str, Option<Value>); N]) -> Value { Value::Object(list.into_iter().filter_map(|(k, v)| Some((k.to_owned(), v?))).collect()) }
fn app_json(app: &Option<Option<Opens>>) -> Option<Value> { app.as_ref().map(|a| a.as_ref().map_or(Value::Null, Opens::json)) }
fn some<T: Clone + Into<Value>>(v: &Option<T>) -> Option<Value> { v.clone().map(Into::into) }
impl Change { pub fn json(&self) -> Value { fields([("name", some(&self.name)), ("type", some(&self.kind)), ("style", some(&self.style)), ("tint", some(&self.tint)), ("floors", some(&self.floors)), ("app", app_json(&self.app)), ("room", some(&self.room))]) } }
impl Own {
    pub fn json(&self) -> Value {
        fields([("id", Some(json!(self.id))), ("name", Some(json!(self.name))), ("type", Some(json!(self.kind))), ("style", Some(json!(self.style))), ("tint", Some(json!(self.tint))), ("floors", Some(json!(self.floors))), ("app", app_json(&self.app)), ("room", some(&self.room)),
            ("x", Some(json!(self.x))), ("z", Some(json!(self.z))), ("w", Some(json!(self.w))), ("d", Some(json!(self.d))), ("rot", Some(json!(self.rot))), ("roomKey", some(&self.room_key))])
    }
}
impl RoomEdit { pub fn json(&self) -> Value { json!({ "added": self.added.iter().map(|f| json!({ "id": f.id, "part": f.part, "x": js::num(f.x), "z": js::num(f.z), "rot": f.rot })).collect::<Vec<_>>(), "removed": self.removed }) } }
impl Edits {
    pub fn json(&self) -> Value {
        json!({ "buildings": self.buildings.iter().map(Own::json).collect::<Vec<_>>(), "overrides": self.overrides.json(Change::json), "removed": self.removed.list, "posts": self.posts.json(|v| json!(v)), "homes": self.homes.json(|v| json!(v)),
            "wear": self.wear.json(|w| fields([("top", some(&w.top)), ("bottom", some(&w.bottom)), ("hat", some(&w.hat))])), "districts": self.districts.json(|d| fields([("name", Some(json!(d.name))), ("zone", some(&d.zone)), ("color", some(&d.color))])),
            "blocks": self.blocks.json(|b| fields([("pattern", b.pattern.map(|p| json!(if p == Laid::Park { "park" } else { "plaza" }))), ("street", b.walk.then(|| json!("walk")))])),
            "props": self.props.iter().map(|p| json!({ "id": p.id, "part": p.part, "x": p.x, "z": p.z, "rot": p.rot })).collect::<Vec<_>>(),
            "models": self.models.iter().map(|m| json!({ "id": m.id, "asset": m.asset, "x": m.x, "z": m.z, "rot": m.rot, "scale": m.scale })).collect::<Vec<_>>(), "rooms": self.rooms.json(RoomEdit::json), "theme": self.theme })
    }
}

// ---- reading ---------------------------------------------------------------------------------------
type Obj = Map<String, Value>;
/// Object keys as JavaScript lists them: whole numbers first, in order, then the rest as written.
fn keys(m: &Obj) -> Vec<&String> {
    let index = |k: &String| k.parse::<u32>().ok().filter(|n| n.to_string() == *k && *n != u32::MAX);
    let mut out: Vec<&String> = m.keys().collect();
    out.sort_by_key(|k| index(k).map_or((1, 0), |n| (0, n)));
    out
}
/// A field name from outside as a refusal may quote it: short and printable.
fn quoted(k: &str) -> String { k.encode_utf16().take(30).map(|c| if (0x20..=0x7e).contains(&c) { c as u8 as char } else { '?' }).collect() }
fn only<'a>(v: Option<&'a Value>, allowed: &[&str], what: &str) -> Res<&'a Obj> {
    let Some(m) = v.and_then(Value::as_object) else { return no(format!("{what} must be an object.")) };
    match keys(m).into_iter().find(|k| !allowed.contains(&k.as_str())) { Some(k) => no(format!("{what} has an unknown field \"{}\".", quoted(k))), None => Ok(m) }
}
fn int(v: Option<&Value>, lo: i64, hi: i64) -> Option<i64> { v.and_then(js::safe_int).filter(|n| (lo..=hi).contains(n)) }
/// `v ?? 0`, then a quarter turn.
fn rot(v: Option<&Value>, why: &str) -> Res<i64> { match v { None | Some(Value::Null) => Ok(0), v => int(v, 0, 3).ok_or_else(|| why.into()) } }
fn hexes(s: &str, n: usize) -> bool { s.len() == n && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) }
fn tail(s: &str, head: &str, n: usize) -> bool { s.strip_prefix(head).is_some_and(|t| hexes(t, n)) }
fn whole(s: &str, most: usize) -> bool { let n = s.strip_prefix('-').unwrap_or(s); (1..=most).contains(&n.len()) && n.bytes().all(|c| c.is_ascii_digit()) }
fn natural(s: &str, most: usize) -> bool { !s.starts_with('-') && whole(s, most) }
fn made_of(s: &str, lo: usize, hi: usize, ok: impl Fn(u8) -> bool) -> bool { (lo..=hi).contains(&s.len()) && s.bytes().all(ok) }
fn lower(c: u8) -> bool { c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' }
fn word(c: u8) -> bool { c.is_ascii_alphanumeric() || c == b'_' || c == b'-' }
fn panel_id(s: &str) -> bool { s.starts_with(|c: char| c.is_ascii_lowercase()) && made_of(s, 2, 24, lower) }
fn is_id(s: &str) -> bool {
    if let Some(r) = s.strip_prefix("g_") { let p: Vec<&str> = r.split('_').collect(); return p.len() == 3 && whole(p[0], 5) && whole(p[1], 5) && natural(p[2], 2); }
    if let Some(r) = s.strip_prefix("u_") { let p: Vec<&str> = r.split('-').collect(); return p.len() == 5 && p.iter().zip([8, 4, 4, 4, 12]).all(|(p, n)| hexes(p, n)); }
    s.split_once('.').is_some_and(|(a, b)| made_of(a, 3, 16, |c| c.is_ascii_lowercase()) && made_of(b, 2, 40, lower))
}
fn text(v: Option<&Value>) -> Option<&str> { v.and_then(Value::as_str) }
/// A string that passes, or the refusal.
fn pick(v: Option<&Value>, ok: impl Fn(&str) -> bool, why: &str) -> Res<String> { text(v).filter(|s| ok(s)).map(str::to_owned).ok_or_else(|| why.into()) }

pub fn valid_seed(v: Option<&Value>) -> Res<String> {
    pick(v, |s| made_of(s, 1, 32, |c| c.is_ascii_alphanumeric() || b" _-".contains(&c)) && s.as_bytes()[0].is_ascii_alphanumeric() && js::trim(s) == s, "Use 1 to 32 letters, numbers, spaces, underscores or hyphens for the city seed.")
}
pub fn valid_id(v: Option<&Value>) -> Res<String> { pick(v, is_id, "That is not a city building id.") }
pub fn valid_name(v: Option<&Value>) -> Res<String> {
    let Some(s) = text(v).map(js::trim) else { return no("A name must be text.") };
    let bad = |c: char| matches!(c, '\0'..='\x1f' | '\x7f' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    if s.is_empty() || s.chars().count() as i64 > limit("name") || s.contains(bad) { return no(format!("A name is 1 to {} visible characters.", limit("name"))); }
    Ok(s.to_owned())
}
/// What a building opens: nothing, a panel or an action.
pub fn valid_app(v: &Value) -> Res<Option<Opens>> {
    if v.is_null() { return Ok(None); }
    let Some(m) = v.as_object() else { return no("An assigned app must be a panel or an action.") };
    let arg = m.get("arg").filter(|a| !a.is_null());
    if m.contains_key("panel") {
        only(Some(v), &["panel", "arg"], "An assigned app")?;
        let panel = pick(m.get("panel"), panel_id, "That is not a panel id.")?;
        let arg = arg.map(|a| pick(Some(a), |s| made_of(s, 1, 24, word), "That panel argument is not valid.")).transpose()?;
        return Ok(Some(Opens::Panel { panel, arg }));
    }
    only(Some(v), &["action", "arg"], "An assigned app")?;
    let action = pick(m.get("action"), |a| ["finder", "map", "travel", "room"].contains(&a), "That is not a city action.")?;
    let arg = arg.map(|a| pick(Some(a), panel_id, "That action argument is not valid.")).transpose()?;
    Ok(Some(Opens::Action { action, arg }))
}
fn look(m: &Obj) -> Res<Change> {
    let style = |s: &str| data::names("styles").any(|x| x == s);
    Ok(Change {
        name: m.get("name").map(|v| valid_name(Some(v))).transpose()?,
        // A plugin's type stays valid while its plugin is off: the building is kept and says why it opens nothing.
        kind: m.get("type").map(|v| pick(Some(v), |t| type_of(t).is_some() || is_plugin_type(t), "Unknown building type.")).transpose()?,
        style: m.get("style").map(|v| pick(Some(v), style, "Unknown building style.")).transpose()?,
        tint: m.get("tint").map(|v| int(Some(v), 0, 3).ok_or("A tint is 0 to 3.")).transpose()?,
        floors: m.get("floors").map(|v| int(Some(v), 1, limit("floors")).ok_or_else(|| format!("A building has 1 to {} floors.", limit("floors")))).transpose()?,
        app: m.get("app").map(valid_app).transpose()?,
        room: m.get("room").map(|v| pick(Some(v), is_room, "Unknown kind of room.")).transpose()?,
    })
}
/// A change to a generated or named building. Position and size of those never change.
pub fn valid_override(v: &Value) -> Res<Change> {
    let out = look(only(Some(v), &["name", "type", "style", "tint", "floors", "app", "room"], "A building change")?)?;
    if out == Change::default() { no("A building change must change something.") } else { Ok(out) }
}
fn place(m: &Obj) -> Res<(i64, i64)> {
    let at = |k: &str| int(m.get(k), -COORD, COORD).ok_or("That place is outside the city.");
    Ok((at("x")?, at("z")?))
}
pub fn valid_building(v: &Value) -> Res<Own> {
    let m = only(Some(v), &["id", "name", "type", "style", "tint", "floors", "app", "room", "roomKey", "x", "z", "w", "d", "rot"], "A building")?;
    let id = valid_id(m.get("id"))?;
    need(id.starts_with("u_"), "A placed building needs an id that starts with u_.")?;
    for k in ["name", "type", "style", "floors"] { if !m.contains_key(k) { return no(format!("A placed building needs \"{k}\".")); } }
    let c = look(m)?;
    let (x, z) = place(m)?;
    let side = |k: &str| int(m.get(k), 4, limit("side")).ok_or_else(|| format!("A building is 4 to {} metres on a side.", limit("side")));
    let (w, d) = (side("w")?, side("d")?);
    let rot = rot(m.get("rot"), "A door faces south (0), west (1), north (2) or east (3).")?;
    let room_key = m.get("roomKey").map(|v| pick(Some(v), |s| hexes(s, 8), "That is not a room key.")).transpose()?;
    Ok(Own { id, name: c.name.unwrap_or_default(), kind: c.kind.unwrap_or_default(), style: c.style.unwrap_or_default(), tint: c.tint.unwrap_or(0), floors: c.floors.unwrap_or(1), app: c.app, room: c.room, room_key, x, z, w, d, rot })
}
/// A street part the owner stood somewhere: one of the kit's street, nature or vehicle parts.
pub fn valid_prop(v: &Value) -> Res<OwnPart> {
    let m = only(Some(v), &["id", "part", "x", "z", "rot"], "A placed part")?;
    let id = pick(m.get("id"), |s| tail(s, "k_", 8), "A placed part needs an id.")?;
    let k = text(m.get("part")).and_then(part).filter(|k| ["street", "nature", "vehicle"].contains(&k.category)).ok_or("That is not a part that can be placed in the street.")?;
    let (x, z) = place(m)?;
    Ok(OwnPart { id, part: k.id, x, z, rot: rot(m.get("rot"), "A part faces south (0), west (1), north (2) or east (3).")? })
}
pub fn valid_district(v: &Value) -> Res<Outer> {
    let m = only(Some(v), &["name", "color", "zone"], "A district")?;
    let name = valid_name(m.get("name"))?;
    let zone = m.get("zone").map(|v| pick(Some(v), |z| crate::districts::zone(z).is_some(), "Unknown zoning for a district.")).transpose()?;
    let color = m.get("color").map(|v| pick(Some(v), |s| tail(s, "#", 6), "A district colour is written like #7fe9ff.")).transpose()?;
    Ok(Outer { name, color, zone })
}
pub fn valid_block(v: &Value) -> Res<BlockEdit> {
    let m = only(Some(v), &["pattern", "street"], "A block")?;
    let pattern = m.get("pattern").map(|v| match v.as_str() { Some("park") => Ok(Laid::Park), Some("plaza") => Ok(Laid::Plaza), _ => Err("A block can be laid out as a park or a plaza.") }).transpose()?;
    let walk = m.get("street");
    need(walk.is_none_or(|w| w == "walk"), "A block's streets are roads, or \"walk\" for people only.")?;
    need(pattern.is_some() || walk.is_some(), "A block change must change something.")?;
    Ok(BlockEdit { pattern, walk: walk.is_some() })
}
pub fn valid_asset_id(v: Option<&Value>) -> Res<String> { pick(v, |s| tail(s, "m_", 12), "That is not an imported model.") }
pub fn valid_model(v: &Value) -> Res<Model> {
    let m = only(Some(v), &["id", "asset", "x", "z", "rot", "scale"], "A placed model")?;
    let id = pick(m.get("id"), |s| tail(s, "q_", 8), "A placed model needs an id.")?;
    let (x, z) = place(m)?;
    let rot = rot(m.get("rot"), "A model faces south (0), west (1), north (2) or east (3).")?;
    let scale = match m.get("scale") { None | Some(Value::Null) => 100, v => int(v, 10, 400).ok_or("A model is shown at 10 to 400 percent of its size.")? };
    Ok(Model { id, asset: valid_asset_id(m.get("asset"))?, x, z, rot, scale })
}
/// What an owner may stand in a room: the kit's furniture and the two floor-standing machines.
pub fn room_parts() -> impl Iterator<Item = &'static str> { kit().iter().filter(|p| p.category == "furniture" || p.id == "server_rack" || p.id == "console_desk").map(|p| p.id) }
/// `desk@12.25,3.5`: a generated piece by its part and where it stood.
fn is_piece(s: &str) -> bool {
    let coord = |s: &str| { let (a, b) = s.split_once('.').map_or((s, None), |(a, b)| (a, Some(b))); natural(a, 2) && b.is_none_or(|b| natural(b, 2)) };
    s.split_once('@').is_some_and(|(p, at)| p.starts_with(|c: char| c.is_ascii_lowercase()) && made_of(p, 2, 24, |c| c == b'_' || (c != b'-' && lower(c))) && at.split_once(',').is_some_and(|(x, z)| coord(x) && coord(z)))
}
pub fn valid_furniture_id(v: Option<&Value>) -> Res<String> { pick(v, |s| tail(s, "f_", 8), "That is not a piece of furniture you placed.") }
/// The name a generated piece of a room goes by when it is taken out.
pub fn valid_generated_key(v: Option<&Value>) -> Res<String> { pick(v, is_piece, "That is not a piece of this room.") }
pub fn valid_furniture(v: &Value) -> Res<Furniture> {
    let m = only(Some(v), &["id", "part", "x", "z", "rot"], "A piece of furniture")?;
    let id = valid_furniture_id(m.get("id"))?;
    let part = text(m.get("part")).and_then(|p| room_parts().find(|k| *k == p)).ok_or("That is not a part that can be stood in a room.")?;
    let half = |k: &str| m.get(k).filter(|v| v.is_number()).and_then(Value::as_f64).filter(|v| (0.5..=23.5).contains(v) && (v * 2.0).fract() == 0.0).ok_or("A piece of furniture stands on a half-metre grid inside the room.");
    let (x, z) = (half("x")?, half("z")?);
    Ok(Furniture { id, part, x, z, rot: rot(m.get("rot"), "A piece of furniture faces south (0), west (1), north (2) or east (3).")? })
}
/// A list of at most `max`, or the refusal. A missing one is empty where it may be missing.
fn list<'a>(v: Option<&'a Value>, max: i64, may_miss: bool, why: &str) -> Res<&'a [Value]> {
    match v { None if may_miss => Ok(&[]), Some(Value::Array(a)) if a.len() as i64 <= max => Ok(a), _ => no(why) }
}
fn each<T>(l: &[Value], f: impl Fn(&Value) -> Res<T>) -> Res<Vec<T>> { l.iter().map(f).collect() }
fn distinct<'a>(ids: impl Iterator<Item = &'a String>, why: &str) -> Res<()> { let mut seen = HashSet::new(); need(ids.into_iter().all(|id| seen.insert(id)), why) }
/// One room as its owner furnished it.
pub fn valid_room_edit(v: &Value) -> Res<RoomEdit> {
    let m = only(Some(v), &["added", "removed"], "A furnished room")?;
    let added = list(m.get("added"), limit("furniture"), true, &format!("A room keeps at most {} pieces of your furniture.", limit("furniture")))?;
    let removed = list(m.get("removed"), limit("cleared"), true, "Too many pieces were taken out of one room.")?;
    let added = each(added, valid_furniture)?;
    let removed = Ids::new(each(removed, |k| valid_generated_key(Some(k)))?).list;
    distinct(added.iter().map(|f| &f.id), "Two pieces of furniture share an id.")?;
    need(!added.is_empty() || !removed.is_empty(), "A furnished room must change something.")?;
    Ok(RoomEdit { added, removed })
}
pub fn valid_theme(v: &Value) -> Res<&'static str> { v.as_str().and_then(theme).map(|t| t.id).ok_or_else(|| "Unknown city theme.".into()) }
pub fn valid_wear(v: &Value) -> Res<Wear> {
    let m = only(Some(v), &["top", "bottom", "hat"], "Clothing")?;
    let index = |k: &str, list: &str, why: &str| m.get(k).map(|v| int(Some(v), 0, wear_count(list) as i64 - 1).map(|n| n as usize).ok_or_else(|| why.to_owned())).transpose();
    let out = Wear { top: index("top", "tops", "That is not one of the tops.")?, bottom: index("bottom", "bottoms", "That is not one of the trousers.")?, hat: m.get("hat").map(|v| pick(Some(v), |h| hats().any(|x| x == h), "That is not one of the hats.")).transpose()? };
    need(out != Wear::default(), "Clothing names a top, trousers or a hat.")?;
    Ok(out)
}
fn object<'a>(v: Option<&'a Value>, max: &str, why: &str) -> Res<&'a Obj> { v.and_then(Value::as_object).filter(|m| m.len() as i64 <= limit(max)).ok_or_else(|| why.into()) }
fn table<T>(v: Option<&Value>, max: &str, what: &str, key: impl Fn(Option<&Value>) -> Res<String>, value: impl Fn(&Value) -> Res<T>) -> Res<Table<T>> {
    let mut out = Table::default();
    if v.is_none() { return Ok(out); }
    let m = object(v, max, &format!("Too many {what}."))?;
    for k in keys(m) { out.insert(key(Some(&json!(k)))?, value(&m[k])?); }
    Ok(out)
}
pub fn valid_agent_id(v: Option<&Value>) -> Res<String> { pick(v, |s| made_of(s, 1, 64, word), "That is not an agent.") }
pub fn valid_outer(v: Option<&Value>) -> Res<String> { pick(v, |s| s.strip_prefix("outer_").and_then(|r| r.split_once('_')).is_some_and(|(x, z)| whole(x, 4) && whole(z, 4)) && outer_grid(s).is_some(), "Only a district past the first twelve can be renamed.") }
pub fn valid_block_key(v: Option<&Value>) -> Res<String> { pick(v, |s| s.split_once(',').is_some_and(|(x, z)| whole(x, 5) && whole(z, 5)), "That is not a block.") }
pub fn valid_edits(v: Option<&Value>) -> Res<Edits> {
    let m = only(v, &["buildings", "overrides", "removed", "posts", "homes", "wear", "districts", "blocks", "props", "models", "rooms", "theme"], "City edits")?;
    let placed = list(m.get("buildings"), limit("buildings"), false, &format!("A city keeps at most {} placed buildings.", limit("buildings")))?;
    let changed = object(m.get("overrides"), "overrides", "Too many building changes.")?;
    let gone = list(m.get("removed"), limit("removed"), false, "Too many removed buildings.")?;
    let buildings = each(placed, valid_building)?;
    distinct(buildings.iter().map(|b| &b.id), "Two placed buildings share an id.")?;
    let mut overrides = Table::default();
    for k in keys(changed) {
        let id = valid_id(Some(&json!(k)))?;
        need(!id.starts_with("u_"), "Change a placed building directly.")?;
        overrides.insert(id, valid_override(&changed[k])?);
    }
    let removed = Ids::new(each(gone, |v| valid_id(Some(v)))?);
    need(!removed.list.iter().any(|id| id.starts_with("u_")), "A placed building is deleted, not listed as removed.")?;
    let props = each(list(m.get("props"), limit("props"), true, &format!("A city keeps at most {} placed parts.", limit("props")))?, valid_prop)?;
    distinct(props.iter().map(|p| &p.id), "Two placed parts share an id.")?;
    let models = each(list(m.get("models"), limit("models"), true, &format!("A city keeps at most {} placed models.", limit("models")))?, valid_model)?;
    distinct(models.iter().map(|p| &p.id), "Two placed models share an id.")?;
    let id = |v: &Value| valid_id(Some(v));
    Ok(Edits { buildings, overrides, removed, posts: table(m.get("posts"), "posts", "placed agents", valid_agent_id, id)?, homes: table(m.get("homes"), "homes", "chosen homes", valid_agent_id, id)?,
        wear: table(m.get("wear"), "wear", "dressed agents", valid_agent_id, valid_wear)?, districts: table(m.get("districts"), "districts", "renamed districts", valid_outer, valid_district)?,
        blocks: table(m.get("blocks"), "blocks", "changed blocks", valid_block_key, valid_block)?, props, models, rooms: table(m.get("rooms"), "rooms", "furnished rooms", valid_id, valid_room_edit)?,
        theme: m.get("theme").map_or(Ok("standard"), valid_theme)? })
}
/// A whole saved layout, as exported to a file and read by every edition.
#[derive(Clone, Debug, PartialEq)]
pub struct Layout { pub seed: String, pub name: String, pub edits: Edits }
impl Layout { pub fn json(&self) -> Value { json!({ "format": FORMAT, "seed": self.seed, "name": self.name, "edits": self.edits.json() }) } }
pub fn valid_layout(v: &Value) -> Res<Layout> {
    let m = only(Some(v), &["format", "seed", "name", "edits"], "A city layout")?;
    need(text(m.get("format")) == Some(FORMAT), &format!("This is not a {FORMAT} layout."))?;
    Ok(Layout { seed: valid_seed(m.get("seed"))?, name: m.get("name").map_or(Ok("City layout".into()), |n| valid_name(Some(n)))?, edits: valid_edits(m.get("edits"))? })
}
fn parse(text: &str, max: i64, why: &str) -> Res<Value> {
    if js::len(text) as i64 > max { return no(why); }
    serde_json::from_str(text).map_err(|_| "That file is not valid JSON. Nothing was changed.".into())
}
pub fn parse_layout(text: &str) -> Res<Layout> { valid_layout(&parse(text, limit("importBytes"), "A city layout file is at most 512 KB of text.")?) }

/// One building as a file: its look, size and room, without a place, an id or an app.
#[derive(Clone, Debug, PartialEq)]
pub struct Template { pub building: Own, pub room: Option<RoomEdit> }
const TEMPLATE_KEYS: [&str; 9] = ["name", "type", "style", "tint", "floors", "w", "d", "room", "roomKey"];
impl Template {
    pub fn json(&self) -> Value {
        let b = self.building.json();
        json!({ "format": BUILDING_FORMAT, "building": TEMPLATE_KEYS.iter().filter_map(|k| Some((k.to_string(), b.get(k)?.clone()))).collect::<Obj>(), "room": self.room.as_ref().map(RoomEdit::json) })
    }
}
pub fn valid_building_template(v: &Value) -> Res<Template> {
    let m = only(Some(v), &["format", "building", "room"], "A building template")?;
    need(text(m.get("format")) == Some(BUILDING_FORMAT), &format!("This is not a {BUILDING_FORMAT} file."))?;
    let mut b = only(m.get("building"), &TEMPLATE_KEYS, "A template's building")?.clone();
    // Checked as the placed building it will become, on a spot that is always inside the city.
    b.insert("id".into(), json!("u_00000000-0000-0000-0000-000000000000"));
    for k in ["x", "z", "rot"] { b.insert(k.into(), json!(0)); }
    Ok(Template { building: valid_building(&Value::Object(b))?, room: m.get("room").map(valid_room_edit).transpose()? })
}
pub fn parse_building_template(text: &str) -> Res<Template> { valid_building_template(&parse(text, limit("templateBytes"), "A building template file is at most 64 KB of text.")?) }

/// One building type declared by a plugin: a name, a look and at most a panel the app already has.
pub fn valid_plugin_type(plugin: &str, def: &Value) -> Res<(String, Kind)> {
    need(plugin_part(plugin), "A plugin id is 1 to 30 lowercase letters, digits and hyphens.")?;
    let Some(m) = def.as_object() else { return no("A city building is an object.") };
    if let Some(k) = keys(m).into_iter().find(|k| !["id", "name", "style", "floors", "about", "opens"].contains(&k.as_str())) { return no(format!("A city building has no \"{}\".", quoted(k))); }
    let id = pick(m.get("id"), plugin_part, "A city building id is 1 to 30 lowercase letters, digits and hyphens.")?;
    let label = valid_name(m.get("name"))?;
    let style = pick(m.get("style"), |s| data::names("styles").any(|x| x == s), &format!("The city building {id} needs a style: {}.", data::names("styles").collect::<Vec<_>>().join(", ")))?;
    let floors = int(m.get("floors"), 1, limit("floors")).ok_or_else(|| format!("The city building {id} has 1 to {} floors.", limit("floors")))?;
    let about = pick(m.get("about"), |s| !js::trim(s).is_empty() && js::len(s) <= 200 && !s.contains(|c: char| c < ' ' || c == '\x7f'), &format!("The city building {id} needs a line about it, up to 200 characters."))?;
    let opens = match m.get("opens") {
        None | Some(Value::Null) => None,
        Some(o) => {
            let panels = data::map("panels");
            let panel = o.as_object().filter(|o| o.len() == 1).and_then(|o| text(o.get("panel"))).filter(|p| panels.contains_key(*p));
            let panel = panel.ok_or_else(|| format!("The city building {id} may open one of the app's own panels: {}.", panels.keys().cloned().collect::<Vec<_>>().join(", ")))?;
            Some(Opens::Panel { panel: panel.to_owned(), arg: None })
        }
    };
    Ok((format!("plugin.{plugin}.{id}"), Kind { label, style, floors, opens, about: js::trim(&about).to_owned(), plugin: Some(plugin.to_owned()), ..Kind::default() }))
}
