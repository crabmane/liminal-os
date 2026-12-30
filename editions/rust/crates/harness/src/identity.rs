//! Crew files: who is on staff, for another edition to take in by hand, and a traveler made in the Godot
//! edition taken in here under the ID they had there. Such a file says who someone is and nothing else:
//! no provider, permission, memory or history. Rust counterpart of the part of `src/harness/index.js`
//! that does this.
//!
//! The file made here says `"edition": "electron"`, as the desktop edition's does: the field names one of
//! the two shapes the format has, and the Godot editions read no other. A window for this has not been
//! made yet; holding an opened file until the owner chose from it is that window's part.
use crate::index::{maybe, text, Agent, Harness};
use liminal_base::{clock, fail, files, js, json, plain, Map, Res, Value};
use std::fs;
use std::io::Read;
use std::path::Path;

pub const FORMAT: &str = "liminal-identity/1";
/// The most bytes a crew file has.
pub const LIMIT: usize = 64 * 1024;
const ROWS: usize = 16;
const NAME: usize = 64;
const NOT_A_CARD: &str = "Not a supported Godot crew file.";

/// Who is in a crew file, and when it was made.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Card { pub exported_at: String, /** Each an id and a name. */ pub identities: Vec<Value> }

fn exactly<'a>(v: &'a Value, keys: &[&str]) -> Option<&'a Map<String, Value>> { v.as_object().filter(|m| m.len() == keys.len() && keys.iter().all(|k| m.contains_key(*k))) }
fn card_id(id: &str) -> bool { id.len() == 36 && id.bytes().enumerate().all(|(i, b)| if [8, 13, 18, 23].contains(&i) { b == b'-' } else { matches!(b, b'0'..=b'9' | b'a'..=b'f') }) }
/// What the Godot edition lets into a name: no control characters, no line and paragraph separators, and
/// none of the marks that reorder text on screen.
fn name_ok(n: &str) -> bool {
    let bad = |c: char| matches!(c, '\0'..='\x1f' | '\x7f'..='\u{9f}' | '\u{2028}' | '\u{2029}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    !n.is_empty() && n.len() <= NAME && js::trim(n) == n && !n.contains(bad)
}
/// `2026-12-22T14:00:00.000Z`, and a moment there is.
fn stamp(t: &str) -> bool {
    let shape = t.len() == 24 && t.bytes().zip("0000-00-00T00:00:00.000Z".bytes()).all(|(b, w)| if w == b'0' { b.is_ascii_digit() } else { b == w });
    let n = |a: usize, b: usize| t[a..b].parse::<u32>().unwrap_or(0);
    if !shape || n(11, 13) > 23 || n(14, 16) > 59 || n(17, 19) > 59 { return false; }
    let (y, m) = (n(0, 4), n(5, 7));
    let days = match m { 1 | 3 | 5 | 7 | 8 | 10 | 12 => 31, 4 | 6 | 9 | 11 => 30, 2 if y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) => 29, 2 => 28, _ => 0 };
    (1..=days).contains(&n(8, 10))
}
/// Reads a Godot crew file's text. Answers who is in it; reads and changes nothing else.
pub fn read_godot_card(given: &str) -> Res<Card> {
    let refuse = || liminal_base::Fail::new(NOT_A_CARD);
    if given.is_empty() || given.len() > LIMIT { return Err(refuse()); }
    let v = js::parse(given).ok_or_else(refuse)?;
    let card = exactly(&v, &["format", "edition", "exportedAt", "identities"]).filter(|c| c["format"] == FORMAT).ok_or_else(refuse)?;
    if card["edition"] == "electron" { fail!("This crew file was written by the Electron edition. Only a traveler made in the Godot edition can be taken in this way."); }
    let at = card["exportedAt"].as_str().filter(|t| card["edition"] == "godot" && stamp(t)).ok_or_else(refuse)?;
    let rows = card["identities"].as_array().filter(|r| (1..=ROWS).contains(&r.len())).ok_or_else(refuse)?;
    let mut seen: Vec<(&str, String)> = Vec::new();
    for r in rows {
        let r = exactly(r, &["id", "name"]).ok_or_else(refuse)?;
        let (Some(id), Some(name)) = (r["id"].as_str().filter(|i| card_id(i)), r["name"].as_str().filter(|n| name_ok(n))) else { return Err(refuse()) };
        // Half a character, written as an escape, is no name. Read here it is a mark that the file does not hold.
        if name.contains('\u{fffd}') && !given.contains('\u{fffd}') && !given.to_lowercase().contains("\\ufffd") { return Err(refuse()); }
        let low = name.to_lowercase();
        if seen.iter().any(|(i, n)| *i == id || *n == low) { return Err(refuse()); }
        seen.push((id, low));
    }
    Ok(Card { exported_at: at.into(), identities: rows.iter().map(|r| json!({ "id": r["id"], "name": r["name"] })).collect() })
}
/// Reads a crew file's text from disk: a regular file only, never through a link, never past 64 KiB.
/// `label` is what a refusal calls the file; a window passes its base name.
pub fn read_crew_file(file: &Path, label: &str) -> Res<String> {
    let odd = || liminal_base::Fail(format!("{label} is not a regular file, so it was not read."));
    match fs::symlink_metadata(file) {
        Err(e) if files::missing(&e) => fail!("{label} was not found."),
        Err(e) => return Err(plain::told(&e, "lstat", file)),
        Ok(m) if !m.is_file() => return Err(odd()),
        Ok(_) => {}
    }
    let f = plain::open(fs::OpenOptions::new().read(true), file)?;
    if !f.metadata()?.is_file() { return Err(odd()); }
    let mut bytes = Vec::new();
    f.take(LIMIT as u64 + 1).read_to_end(&mut bytes)?;
    if bytes.len() > LIMIT { fail!("{label} is larger than the 64 KiB a crew file can be."); }
    String::from_utf8(bytes).map_err(|_| liminal_base::Fail::new(NOT_A_CARD))
}

impl Harness {
    /// Who is on staff, or one of them. Making it changes nothing.
    pub fn identity_card(&self, agent: Option<&str>) -> Res<Value> {
        let staff = match agent { None => self.agents()?, Some(id) => vec![self.active_agent(id)?] };
        if staff.is_empty() { fail!("There is no agent on staff to export."); }
        Ok(json!({ "format": FORMAT, "edition": "electron", "exportedAt": clock::iso(self.now()), "identities": staff.iter().map(|a| json!({ "id": a.id, "name": a.name, "profession": a.profession })).collect::<Vec<_>>() }))
    }
    /// Takes in one traveler from a Godot crew file under the ID they had there. They get what a newly
    /// added agent gets and nothing more: the profession and provider are chosen here. An ID this world
    /// has seen before is refused.
    pub fn adopt_identity(&self, row: &Value, input: &Value) -> Res<Agent> {
        let (Some(who), Some(chosen)) = (row.as_object(), input.as_object()) else { fail!("Invalid agent.") };
        if let Some(why) = self.identity_refusal(row)? { fail!("{why}"); }
        let mut given = Map::from_iter([("name".to_owned(), who["name"].clone())]);
        for k in ["profession", "provider"] { if let Some(v) = chosen.get(k) { given.insert(k.into(), v.clone()); } }
        self.insert_agent(&given, text(who, "id"), Some("godot"))
    }
    /// Why this world would not take a traveler in, as one sentence, or nothing when it would. It writes
    /// nothing, so a screen can say it before anyone presses a button.
    pub fn identity_refusal(&self, row: &Value) -> Res<Option<String>> {
        let Some(m) = row.as_object() else { return Ok(Some("Invalid agent.".into())) };
        let part = |k: &str| m.get(k).and_then(Value::as_str);
        let (Some(id), Some(name)) = (part("id").filter(|i| card_id(i)), part("name").filter(|n| name_ok(n))) else { return Ok(Some(NOT_A_CARD.into())) };
        if js::len(name) > 40 { return Ok(Some(format!("\"{name}\" is longer than the 40 characters an agent name can have here. Rename the traveler in the Godot edition and export again."))); }
        if let Some(r) = self.row("SELECT name, fired_at FROM agents WHERE id=?", &[id.into()])? {
            let known = maybe(&r, "name").unwrap_or_default();
            return Ok(Some(if r["fired_at"].is_null() { format!("This traveler is already on staff here as {known}.") } else { format!("{known} was let go from this world under this ID. Rehire them in HR instead.") }));
        }
        if self.knows_id(id)? { return Ok(Some("This world already holds records under that ID, so the traveler was not added.".into())); }
        Ok(self.has("SELECT 1 FROM agents WHERE lower(name)=lower(?)", &[name.into()])?.then(|| "An agent with that name already exists.".into()))
    }
    /// Whether any row of any table holds this ID, in whatever column.
    fn knows_id(&self, id: &str) -> Res<bool> {
        let quoted = |n: &str| format!("\"{}\"", n.replace('"', "\"\""));
        for t in self.rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'", &[])? {
            let table = quoted(&text(&t, "name"));
            let columns: Vec<String> = self.rows(&format!("PRAGMA table_info({table})"), &[])?.iter().map(|c| format!("instr(CAST({} AS TEXT), ?) > 0", quoted(&text(c, "name")))).collect();
            if !columns.is_empty() && self.has(&format!("SELECT 1 AS hit FROM {table} WHERE {} LIMIT 1", columns.join(" OR ")), &vec![Value::from(id); columns.len()])? { return Ok(true); }
        }
        Ok(false)
    }
}
