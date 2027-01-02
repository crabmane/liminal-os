//! crew_card.gd: a crew file, `liminal-identity/1`. One that the desktop wrote is read for who is on
//! staff there, and the text of one for a traveler on this roster is made. Identity only: a card says
//! nothing about what a traveler may use, has done or remembers. `save_export` checks a reviewed text
//! as the original does before it writes; the writing itself is left out.
use crate::{custom_crew as crew, gd, gd::text, profile::Profile, scoped_text as files};
use liminal_base::{fail, json, Fail, Res, Value};

pub const FORMAT: &str = "liminal-identity/1";
const REFUSED: &str = "Not a supported Electron crew file.";
pub const STALE: &str = "The traveler changed. Review a fresh export.";
const PROFESSION: usize = 40;

/// Who a chosen crew file names: `[{id, electron_id, name, profession}]`. Reading one saves nothing.
pub fn read_selected(path: &str) -> Res<Vec<Value>> {
    if files::extension(path) != "json" { fail!("Choose an Electron crew file (.json)."); }
    read(&files::read_selected(path)?.text)
}
pub fn read(contents: &str) -> Res<Vec<Value>> {
    let card = gd::parse(contents).unwrap_or(Value::Null);
    let rows = card.get("identities").and_then(Value::as_array)
        .filter(|_| only(&card, &["format", "edition", "exportedAt", "identities"]) && card["format"] == FORMAT && card["edition"] == "electron" && stamp(text(&card, "exportedAt")))
        .ok_or(Fail::new(REFUSED))?;
    if rows.is_empty() { fail!("This crew file names nobody."); }
    if rows.len() > crew::LIMIT { fail!("This crew file names more than {} identities. Export fewer from Electron with --agent.", crew::LIMIT); }
    let mut out: Vec<Value> = vec![];
    for row in rows {
        if !only(row, &["id", "name", "profession"]) || !gd::map(row).values().all(Value::is_string) { fail!("This crew file contains an invalid entry."); }
        let id = local_id(text(row, "id"));
        if id.is_empty() || out.iter().any(|r| r["id"] == *id) { fail!("This crew file contains an identity whose ID cannot be used here."); }
        if !crew::allows_name(row.get("name")) { fail!("This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."); }
        // Shown on the review screen and never saved, so it is held to the name's rule and to the
        // length the desktop allows.
        if gd::len(text(row, "profession")) > PROFESSION || !crew::allows_name(row.get("profession")) { fail!("This crew file contains a profession this edition cannot show."); }
        out.push(json!({"id": id, "electron_id": row["id"], "name": row["name"], "profession": row["profession"]}));
    }
    Ok(out)
}
/// The same 32 digits, written as this edition writes a crew ID. Empty for anything but a lower case UUID.
pub fn local_id(electron_id: &str) -> String {
    let parts: Vec<&str> = electron_id.split('-').collect();
    if !parts.iter().map(|p| gd::len(p)).eq([8, 4, 4, 4, 12]) { return String::new(); }
    let id = format!("crew-{}", parts.concat());
    if crew::allows_id(Some(&json!(id))) { id } else { String::new() }
}
/// The other way round. Empty for anything but one of this edition's crew IDs.
pub fn electron_id(local: &str) -> String {
    if !crew::allows_id(Some(&json!(local))) { return String::new(); }
    let hex = &local[5..];
    [&hex[..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..]].join("-")
}
/// The exact text of a crew file for one traveler on this roster: `{json, name, electron_id}`. `at` is
/// the moment in UTC, like 2026-12-30T12:00:00.000Z.
pub fn preview_export(p: &Profile, id: &str, at: &str) -> Res<Value> {
    let name = staff_name(p, id).ok_or(Fail::new("Only a traveler on this roster can be exported."))?;
    if !stamp(at) { fail!("The system clock could not be read."); }
    Ok(json!({"json": card(id, &name, at), "name": name, "electron_id": electron_id(id)}))
}
/// Whether a reviewed text is still exactly what a review of this traveler, as they are now, would show.
pub fn may_save(p: &Profile, id: &str, reviewed: &str) -> Res<()> {
    if p.read_only || !p.load_error.is_empty() { fail!("Only the writer of a readable profile can export a traveler."); }
    let at = gd::parse(reviewed).map(|v| text(&v, "exportedAt").to_owned()).filter(|at| stamp(at));
    match (staff_name(p, id), at) { (Some(name), Some(at)) if card(id, &name, &at) == reviewed => Ok(()), _ => fail!("{STALE}") }
}
fn staff_name(p: &Profile, id: &str) -> Option<String> {
    crew::staff(p).into_iter().find(|r| r["id"] == id && !electron_id(id).is_empty() && crew::allows_name(r.get("name"))).map(|r| text(&r, "name").into())
}
fn card(id: &str, name: &str, at: &str) -> String {
    gd::written(&json!({"format": FORMAT, "edition": "godot", "exportedAt": at, "identities": [{"id": electron_id(id), "name": name}]}), "  ", false)
}
fn only(row: &Value, keys: &[&str]) -> bool { gd::map(row).len() == keys.len() && keys.iter().all(|k| gd::map(row).contains_key(*k)) }
pub(crate) fn stamp(s: &str) -> bool { s.len() == 24 && s.bytes().zip(*b"0000-00-00T00:00:00.000Z").all(|(c, m)| if m == b'0' { c.is_ascii_digit() } else { c == m }) }
