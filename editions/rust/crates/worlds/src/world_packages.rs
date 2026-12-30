//! world_packages.gd: the catalog of community packages. A package is data only: a title, a
//! description, a colour and what it needs. A change is previewed, and applied only while the preview
//! still fits what was typed and what is installed.
use crate::{exact_text, gd, gd::text, profile::Profile};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const KEY: &str = "world_packages";
pub const LIMIT: usize = 20;
const FIELDS: [&str; 7] = ["schema", "id", "title", "version", "description", "accent", "dependencies"];
const INVALID: &str = "Installed package registry is invalid.";
type Rows = Map<String, Value>;
pub struct Preview { pub fingerprint: String, pub manifest: Value, pub action: &'static str }
impl Preview { pub fn told(&self) -> Value { json!({"ok": true, "fingerprint": self.fingerprint, "manifest": self.manifest, "action": self.action}) } }

pub fn allows_id(v: Option<&Value>) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| s.len() <= 48 && s.strip_prefix("community-").is_some_and(|r| r.split('-').all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit() || b.is_ascii_lowercase()))))
}
fn version(v: Option<&Value>) -> Option<i64> { v.and_then(Value::as_f64).filter(|f| (1.0..=1e6).contains(f) && f.fract() == 0.0).map(|f| f as i64) }
/// A line that may be shown: something in it, no control character, no address and no markup.
pub fn display(v: Option<&Value>, limit: usize) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| !gd::strip(s).is_empty() && s.len() <= limit && !s.chars().any(|c| c < ' ' || c == '\u{7f}') && !s.contains("://") && !s.contains(['<', '>']))
}
fn manifest(input: &Value) -> Option<Value> {
    let m = input.as_object()?;
    if m.len() != FIELDS.len() || FIELDS.iter().any(|k| !m.contains_key(*k)) || version(m.get("schema")) != Some(1) { return None; }
    let own = version(m.get("version"))?;
    if !allows_id(m.get("id")) || !display(m.get("title"), 80) || !display(m.get("description"), 400) { return None; }
    let accent = text(input, "accent");
    if accent.len() != 7 || !accent.starts_with('#') || !accent[1..].bytes().all(|b| b.is_ascii_hexdigit()) { return None; }
    let wanted = m["dependencies"].as_object().filter(|d| d.len() <= 6)?;
    let mut needs = Map::new();
    for (k, v) in wanted {
        if !allows_id(Some(&json!(k))) || m["id"] == *k { return None; }
        needs.insert(k.clone(), json!(version(Some(v))?));
    }
    Some(json!({"schema": 1, "id": m["id"], "title": m["title"], "version": own, "description": m["description"], "accent": accent.to_ascii_lowercase(), "dependencies": needs}))
}
fn number(row: &Value) -> i64 { row["version"].as_i64().unwrap_or(0) }
fn depends<'a>(id: &'a str, rows: &'a Rows, path: &mut Vec<&'a str>, done: &mut Vec<&'a str>) -> bool {
    if done.contains(&id) { return true; }
    if path.contains(&id) { return false; }
    path.push(id);
    for (dep, least) in gd::map(&rows[id]["dependencies"]) {
        if rows.get(dep).is_none_or(|r| number(r) < least.as_i64().unwrap_or(0)) || !depends(dep, rows, path, done) { return false; }
    }
    path.pop();
    done.push(id);
    true
}
fn read(p: &Profile) -> Res<Rows> {
    let Some(stored) = p.state.get(KEY) else { return Ok(Rows::new()) };
    let Some(stored) = stored.as_object().filter(|m| m.len() <= LIMIT) else { fail!("{INVALID}") };
    let mut rows = Rows::new();
    for (k, v) in stored {
        let row = manifest(v).filter(|r| r["id"] == *k).ok_or(Fail::new(INVALID))?;
        rows.insert(k.clone(), row);
    }
    if rows.keys().any(|id| !depends(id, &rows, &mut vec![], &mut vec![])) { fail!("Installed package dependency graph is invalid."); }
    Ok(rows)
}
/// Why the saved catalog cannot be used, or an empty text when it can.
pub fn problem(p: &Profile) -> String { read(p).err().map_or(String::new(), |e| e.0) }
pub fn installed(p: &Profile) -> Vec<Value> {
    let mut rows: Vec<Value> = read(p).unwrap_or_default().into_iter().map(|(_, v)| v).collect();
    rows.sort_by(|a, b| text(a, "id").cmp(text(b, "id")));
    rows
}
pub fn installed_manifest(p: &Profile, id: &str) -> Option<Value> { read(p).ok()?.shift_remove(id) }

pub fn preview(p: &Profile, raw: &str) -> Res<Preview> {
    if raw.len() > 4096 { fail!("Manifest is over 4 KiB."); }
    let Some(data) = gd::parse(raw) else { fail!("Manifest must be a valid JSON object.") };
    let Some(change) = manifest(&data) else { fail!("Unsupported data-only manifest.") };
    // Asked of what comes in, not of what is installed, so that no saved catalog stops being readable.
    if exact_text::unseen(&format!("{}\n{}", text(&change, "title"), text(&change, "description"))) > 0 { fail!("The title or description has characters that cannot be seen or that turn the writing direction."); }
    let mut rows = read(p)?;
    let id = text(&change, "id");
    let old = rows.get(id).map(number);
    if old.is_some_and(|v| v >= number(&change)) { fail!("Update needs a higher version."); }
    if old.is_none() && rows.len() >= LIMIT { fail!("Package registry is full."); }
    let fingerprint = gd::sha256(&gd::stringify(&json!(["world-package-v1", raw, rows]), ""));
    rows.insert(id.into(), change.clone());
    if !depends(id, &rows, &mut vec![], &mut vec![]) { fail!("Requires installed compatible packages and no dependency cycle."); }
    Ok(Preview { fingerprint, action: if old.is_some() { "update" } else { "install" }, manifest: change })
}
pub fn apply(p: &mut Profile, raw: &str, fingerprint: &str) -> Res<()> {
    let ok = preview(p, raw)?;
    if ok.fingerprint != fingerprint { fail!("Manifest or local dependency registry changed. Preview again."); }
    let mut rows = read(p)?;
    let id = text(&ok.manifest, "id").to_owned();
    rows.insert(id.clone(), ok.manifest);
    store(p, rows, &id)
}
pub fn remove(p: &mut Profile, id: &str) -> Res<()> {
    let mut rows = read(p)?;
    if !rows.contains_key(id) { fail!("No installed package with that ID."); }
    if rows.values().any(|r| r["dependencies"].get(id).is_some()) { fail!("Remove packages that depend on this package first."); }
    rows.shift_remove(id);
    store(p, rows, id)
}
/// The catalog and the package's own room, which no longer fits it, change in one save.
fn store(p: &mut Profile, rows: Rows, id: &str) -> Res<()> {
    let mut layouts = p.section("world_layouts").clone();
    layouts.shift_remove(id);
    p.set_values(vec![(KEY, Value::Object(rows)), ("world_layouts", Value::Object(layouts))]).map_err(|_| Fail::new("Could not save the local package registry."))
}
