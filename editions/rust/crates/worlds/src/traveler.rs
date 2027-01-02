//! traveler.gd (3D): one traveler from a crew file (`liminal-identity/1`, from the desktop or the 2D
//! edition) signed in there, and the words of its card in archive.gd. Kept are the ID and the name,
//! nothing else, as `liminal-3d-traveler/1` in `user://traveler-v1.json`. That file is read and never
//! written: `card` returns the text it would have.
use crate::{custom_crew as crew, gd, gd::text, scoped_text as files};
use liminal_base::{fail, json, Res, Value};

pub const FILE: &str = "traveler-v1.json";
pub const FORMAT: &str = "liminal-3d-traveler/1";
pub const KEPT_LIMIT: usize = 1024;
pub const FILE_LIMIT: usize = 8192;
const MAX_ROWS: usize = 16;
const PROFESSION: usize = 40;
pub const REFUSED: &str = "Not a crew file from the Electron or the 2D edition.";
pub const UNSAVED: &str = "Could not save the traveler card. Nothing changed.";
pub const KEPT: &str = "Saved: the ID and the name, nothing else.\n";
pub const LEFT: &str = "Signed out. No other edition was changed.\n";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry { pub id: String, pub name: String, /** Shown when the desktop named one, never kept. */ pub profession: String }
/// Everyone a chosen file names, or why it is refused. Reading saves nothing.
pub fn read_file(path: &str) -> Res<Vec<Entry>> {
    if files::extension(path) != "json" { fail!("Choose a crew file (.json)."); }
    if !files::absolute(path) || files::file_name(path).starts_with('.') { fail!("Choose one non-hidden file."); }
    if files::is_link(path) { fail!("This is a link to another file. Choose the file itself."); }
    read(&files::bytes(path, FILE_LIMIT, "This file is larger than the 8 KiB limit.")?)
}
pub fn read(bytes: &[u8]) -> Res<Vec<Entry>> {
    let Some(contents) = gd::utf8(bytes).filter(|t| !t.contains('\0') && !gd::strip(t).is_empty()) else { fail!("Choose a nonempty UTF-8 text file.") };
    let card = gd::parse(contents).unwrap_or(Value::Null);
    if !only(&card, &["format", "edition", "exportedAt", "identities"]) || card["format"] != "liminal-identity/1" || !crate::crew_card::stamp(text(&card, "exportedAt")) { fail!("{REFUSED}"); }
    // The desktop also names a profession. The 2D edition has none to name.
    let fields: &[&str] = match text(&card, "edition") { "electron" => &["id", "name", "profession"], "godot" => &["id", "name"], _ => fail!("{REFUSED}") };
    let Some(rows) = card["identities"].as_array() else { fail!("{REFUSED}") };
    if rows.is_empty() { fail!("This crew file names nobody."); }
    if rows.len() > MAX_ROWS { fail!("This crew file names more than {MAX_ROWS} identities."); }
    let mut out: Vec<Entry> = vec![];
    for row in rows {
        if !only(row, fields) || !gd::map(row).values().all(Value::is_string) { fail!("This crew file contains an invalid entry."); }
        let (id, profession) = (text(row, "id"), text(row, "profession"));
        if !allows_id(id) || out.iter().any(|e| e.id == id) { fail!("This crew file contains an identity whose ID cannot be used here."); }
        if !crew::allows_name(row.get("name")) { fail!("This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."); }
        if fields.len() == 3 && (gd::len(profession) > PROFESSION || !crew::allows_name(row.get("profession"))) { fail!("This crew file contains a profession this edition cannot show."); }
        out.push(Entry { id: id.into(), name: text(row, "name").into(), profession: profession.into() });
    }
    Ok(out)
}
fn only(row: &Value, keys: &[&str]) -> bool { gd::map(row).len() == keys.len() && keys.iter().all(|k| gd::map(row).contains_key(*k)) }
/// A lower case UUID, the way both files write it.
pub fn allows_id(id: &str) -> bool { id.len() == 36 && id.bytes().enumerate().all(|(i, b)| if [8, 13, 18, 23].contains(&i) { b == b'-' } else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) }) }

/// Who is signed in.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Kept { Nobody, Here { id: String, name: String }, /** The kept card is left as it is, and signing in or out stays off. */ Unreadable }
/// The kept card as its file has it, nothing when there is none.
pub fn kept(file: Option<&[u8]>) -> Kept {
    let Some(bytes) = file else { return Kept::Nobody };
    let card = (bytes.len() <= KEPT_LIMIT).then(|| gd::shown(bytes)).and_then(|t| gd::parse(&t)).unwrap_or(Value::Null);
    if only(&card, &["format", "id", "name"]) && card["format"] == FORMAT && allows_id(text(&card, "id")) && crew::allows_name(card.get("name")) { Kept::Here { id: text(&card, "id").into(), name: text(&card, "name").into() } } else { Kept::Unreadable }
}
/// The whole text of the kept card for a traveler, or nothing for one that cannot be kept.
pub fn card(id: &str, name: &str) -> Option<String> {
    (allows_id(id) && crew::allows_name(Some(&json!(name)))).then(|| gd::written(&json!({"format": FORMAT, "id": id, "name": name}), "  ", false))
}
impl Kept {
    /// What the card says with nobody on offer.
    pub fn words(&self) -> String {
        match self {
            Kept::Unreadable => "Cannot read the traveler card kept here. Signing in and out is off.".into(),
            Kept::Nobody => "Nobody is signed in. Choose a crew file written by the Electron or the 2D edition.".into(),
            Kept::Here { id, name } => format!("{name} is signed in.\nID {id}"),
        }
    }
    /// What signing this one in would do, and whether there is anything to do.
    pub fn offer(&self, e: &Entry) -> (String, bool) {
        let (said, does) = match self {
            Kept::Here { id, name } if *id == e.id && *name == e.name => (format!("{name} is signed in already."), false),
            Kept::Here { id, name } if *id == e.id => (format!("Signed in here as {name}. Signing in changes the name to {}.", e.name), true),
            Kept::Here { name, .. } => (format!("Sign in {}? This takes the place of {name}.", e.name), true),
            _ => (format!("Sign in {}?", e.name), *self != Kept::Unreadable),
        };
        (format!("{said}\nID {}", e.id), does)
    }
    pub fn visitor(&self) -> String { if let Kept::Here { name, .. } = self { format!("Visitor: {name}") } else { String::new() } }
}
impl Entry { pub fn listed(&self) -> String { if self.profession.is_empty() { self.name.clone() } else { format!("{} ({})", self.name, self.profession) } } }
