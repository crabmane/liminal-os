//! Read-only checks for the three file types that carry Godot identities. Use the
//! existing edition readers, with no Desk, worker, writer lease or profile creation.
use liminal_base::{fail, json, Fail, Res, Value};
use liminal_core::reading;
use liminal_worlds::{crew_card, custom_crew as crew, gd, multiverse::Multiverse, profile, traveler, world_packages};
use std::path::Path;

pub fn busy(file: &Path) -> bool {
    !matches!(std::fs::symlink_metadata(profile::lease_of(file)), Err(e) if e.kind() == std::io::ErrorKind::NotFound)
}

/// Check before the recursive Godot parser and subsequent cloning of unknown fields.
/// A raw NUL would otherwise end parsing before the end of the file.
pub fn checked_text(bytes: &[u8]) -> Res<&str> {
    let text = std::str::from_utf8(bytes).map_err(|_| Fail::new("Choose a UTF-8 file."))?;
    if text.contains('\0') { fail!("A profile cannot contain a raw NUL byte."); }
    let (mut depth, mut quoted, mut escape) = (0usize, false, false);
    for b in text.bytes() {
        match b {
            _ if escape => escape = false,
            b'\\' if quoted => escape = true,
            b'"' => quoted = !quoted,
            b'[' | b'{' if !quoted => {
                depth += 1;
                if depth > 96 { fail!("This snapshot is nested too deeply."); }
            }
            b']' | b'}' if !quoted => depth = depth.saturating_sub(1),
            _ => {}
        }
    }
    Ok(text)
}

fn chosen(file: &Path, limit: usize) -> Res<Vec<u8>> {
    if !file.is_absolute() || file.file_name().is_none_or(|n| n.to_string_lossy().starts_with('.'))
        || !file.extension().is_some_and(|e| e.eq_ignore_ascii_case("json")) {
        fail!("Choose the full path of a non-hidden JSON file.");
    }
    reading::snapshot(file, limit as u64)?.ok_or_else(|| Fail::new("There is no such file."))
}

/// Previewing still works with a writer warning in the directory. Adoption must wait
/// for a fresh read after the writer has closed.
pub fn colony(path: &Path) -> Res<(profile::Profile, bool)> {
    let occupied = busy(path);
    let bytes = chosen(path, profile::MAX_BYTES)?;
    let p = profile::Profile::of(checked_text(&bytes)?);
    if !p.load_error.is_empty() { fail!("{}", p.load_error.replace(" The app will not write it.", " It was not taken.")); }
    Ok((p, occupied || busy(path)))
}

pub fn card(path: &Path) -> Res<traveler::Entry> {
    let bytes = chosen(path, traveler::KEPT_LIMIT)?;
    checked_text(&bytes)?;
    match traveler::kept(Some(&bytes)) {
        traveler::Kept::Here { id, name } => Ok(traveler::Entry { id, name, profession: String::new() }),
        _ => fail!("That is not a traveler card of the Godot 3D edition."),
    }
}

pub fn roster(path: &Path) -> Res<Vec<traveler::Entry>> {
    let bytes = chosen(path, traveler::FILE_LIMIT)?;
    checked_text(&bytes)?;
    traveler::read(&bytes)
}

/// Only validated identifiers, known stations and counts leave the process.
/// A caller can match the same UUID across editions without printing any names,
/// note text, profile fields, prompts, task details or credentials.
pub fn inspect(kind: &str, file: &Path) -> Res<Value> {
    let identity = |id: &str| json!({"id": id, "localId": crew_card::local_id(id)});
    match kind {
        "2d" => {
            let (mut p, occupied) = colony(file)?;
            if occupied { fail!("Close the Godot writer and check a fresh copy."); }
            p.read_only = true;
            if crew::unreadable(&p) || crew::teams_unreadable(&p) { fail!("The saved crew roster or its teams could not be read."); }
            let problem = world_packages::problem(&p);
            if !problem.is_empty() { return Err(Fail(problem)); }
            let rail = Multiverse::new(&p);
            if rail.unreadable { fail!("{}", liminal_worlds::multiverse::UNREADABLE); }
            let members: Vec<_> = crew::members(&p).iter().map(|row| {
                let id = gd::text(row, "id");
                json!({"id": crew_card::electron_id(id), "localId": id, "onStaff": crew::on_staff(&p, id)})
            }).collect();
            // A default home station is not evidence of a saved location.
            let saved = p.section("multiverse").get("visitors").and_then(Value::as_object);
            let travelers: Vec<_> = rail.visitors.iter().filter_map(|(id, visitor)| {
                if saved?.get(id)?.get("world")? != &visitor["world"] { return None; }
                Some(json!({"localId":id, "world":visitor["world"], "travelingTo":visitor["ride"]["to"]}))
            }).collect();
            Ok(json!({"source":"colony-v1", "readOnly":true, "crew":members, "travelers":travelers,
                "notes":p.section("notes").len(), "packages":world_packages::installed(&p).len()}))
        }
        "3d" => Ok(json!({"source":traveler::FORMAT, "readOnly":true, "traveler":identity(&card(file)?.id)})),
        "crew" => {
            let members: Vec<_> = roster(file)?.iter().map(|row| identity(&row.id)).collect();
            Ok(json!({"source":"liminal-identity/1", "readOnly":true, "crew":members}))
        }
        _ => fail!("Choose 2d, 3d or crew."),
    }
}
