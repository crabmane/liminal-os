//! Reading a saved profile without touching it. The files are copied into a private folder first and
//! only the copy is ever opened, so nothing here can change, lock or migrate the profile it came from.
use crate::multiverse::Multiverse;
use liminal_base::{fail, files, json, Clock, Db, Fail, Map, Res, Value};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

/// The allowed database stores of one world. Nothing else is read as a database.
const STORES: [&str; 6] = ["mall.db", "staff.db", "housing.db", "colony.db", "ecosystem.sqlite", "harness/harness.db"];
type Row = Map<String, Value>;

// Windows junctions and other reparse points must not be confused with ordinary folders.
fn redirected(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    { use std::os::windows::fs::MetadataExt; m.file_attributes() & 0x400 != 0 }
    #[cfg(not(windows))]
    { m.file_type().is_symlink() }
}
fn directory(path: &Path) -> Res<bool> {
    let m = match fs::symlink_metadata(path) { Ok(m) => m, Err(e) if files::missing(&e) => return Ok(false), Err(e) => return Err(e.into()) };
    if redirected(&m) || !m.is_dir() { fail!("{} is not an ordinary profile folder.", path.display()); }
    Ok(true)
}
// Keep the file identity from the same handle that is read. Windows metadata alone
// exposes neither its hardlink count nor stable identity on stable Rust.
struct Stamp {
    meta: fs::Metadata,
    #[cfg(windows)]
    identity: (u64, u64),
}
fn open_source(file: &Path) -> Res<fs::File> {
    let mut how = fs::OpenOptions::new();
    how.read(true);
    #[cfg(windows)]
    { use std::os::windows::fs::OpenOptionsExt; how.custom_flags(0x00200000); }
    Ok(liminal_base::plain::try_open(&mut how, file)?)
}
fn stamped(input: &fs::File) -> Res<Stamp> {
    let meta = input.metadata()?;
    if redirected(&meta) || !meta.is_file() || files::links(&meta) != 1 { return Err(changed()); }
    #[cfg(windows)]
    {
        // Already locked transitively; safe wrapper for GetFileInformationByHandle.
        let info = winapi_util::file::information(input)?;
        if info.number_of_links() != 1 || info.file_attributes() & 0x400 != 0 ||
            info.file_size() != meta.len() || !winapi_util::file::typ(input)?.is_disk() {
            return Err(changed());
        }
        Ok(Stamp { meta, identity: (info.volume_serial_number(), info.file_index()) })
    }
    #[cfg(not(windows))]
    { Ok(Stamp { meta }) }
}
fn plain(file: &Path) -> Res<Option<Stamp>> {
    let m = match fs::symlink_metadata(file) { Ok(m) => m, Err(e) if files::missing(&e) => return Ok(None), Err(e) => return Err(e.into()) };
    if redirected(&m) || !m.is_file() || files::links(&m) != 1 { fail!("{} is a link or not a plain file, so it was not read.", file.display()); }
    #[cfg(windows)]
    {
        let stamp = stamped(&open_source(file)?)?;
        if !same_meta(&m, &stamp.meta) { return Err(changed()); }
        Ok(Some(stamp))
    }
    #[cfg(not(windows))]
    { Ok(Some(Stamp { meta: m })) }
}
/// Checks an existing profile file without reading its contents. An absent file is allowed;
/// aliases, unsupported file types and failed metadata checks are refused.
pub fn private_file_present(file: &Path) -> Res<bool> { Ok(plain(file)?.is_some()) }
/// Checks the last component of a profile directory without following a redirect.
pub fn ordinary_folder_present(folder: &Path) -> Res<bool> { directory(folder) }

#[derive(Default)]
struct Plan { files: Vec<(PathBuf, Stamp)>, dirs: Vec<PathBuf> }
fn add(plan: &mut Plan, file: PathBuf, most: Option<u64>) -> Res<()> {
    if let Some(m) = plain(&file)? {
        if most.is_none_or(|limit| m.meta.len() <= limit) { plan.files.push((file, m)); }
    }
    Ok(())
}
fn world(from: &Path, plan: &mut Plan) -> Res<()> {
    if !directory(from)? { fail!("A saved world changed while it was being read."); }
    // A regular database reached through a redirected harness folder is not part of this
    // authorized profile. Check the parent before opening either the database or its WAL.
    plan.dirs.push(from.to_path_buf());
    let _ = directory(&from.join("harness"))?;
    for store in STORES {
        for part in ["", "-wal"] { add(plan, from.join(format!("{store}{part}")), None)?; }
    }
    for (name, most) in [("station.json", 256 * 1024), ("seal.json", 16 * 1024 * 1024), ("railway.json", 1024 * 1024)] {
        add(plan, from.join(name), Some(most))?;
    }
    Ok(())
}
fn planned(from: &Path) -> Res<Plan> {
    let mut plan = Plan::default();
    world(from, &mut plan)?;
    add(&mut plan, from.join("display.json"), None)?;
    let worlds = from.join(".multiverse");
    if directory(&worlds)? {
        plan.dirs.push(worlds.clone());
        add(&mut plan, worlds.join("catalogue.json"), None)?;
        for entry in fs::read_dir(&worlds)? {
            let entry = entry?;
            let kind = fs::symlink_metadata(entry.path())?;
            if redirected(&kind) { fail!("A world folder in the profile is a link, so it was not read."); }
            if kind.is_dir() { world(&entry.path(), &mut plan)?; }
        }
    }
    plan.files.sort_by(|a, b| a.0.cmp(&b.0));
    plan.dirs.sort();
    Ok(plan)
}
fn same_meta(a: &fs::Metadata, b: &fs::Metadata) -> bool {
    if redirected(a) || redirected(b) || !a.is_file() || !b.is_file() || files::links(a) != 1 || files::links(b) != 1 ||
        a.len() != b.len() || !matches!((a.modified(), b.modified()), (Ok(x), Ok(y)) if x == y) { return false; }
    #[cfg(unix)]
    { use std::os::unix::fs::MetadataExt; (a.dev(), a.ino()) == (b.dev(), b.ino()) }
    #[cfg(windows)]
    { use std::os::windows::fs::MetadataExt; a.creation_time() == b.creation_time() }
    #[cfg(not(any(unix, windows)))]
    { true }
}
fn same(a: &Stamp, b: &Stamp) -> bool {
    if !same_meta(&a.meta, &b.meta) { return false; }
    #[cfg(windows)]
    { a.identity == b.identity }
    #[cfg(not(windows))]
    { true }
}
fn changed() -> Fail { Fail::new("The saved profile changed while it was being copied. Close the other edition and try again.") }
fn confined(from: &Path, source: &Path) -> Res<()> {
    // Recheck the existing parent chain relative to the authorized, canonical root.
    let rel = source.strip_prefix(from).map_err(|_| changed())?;
    let mut at = from.to_path_buf();
    let parent = rel.parent().ok_or_else(changed)?;
    if !directory(&at)? { return Err(changed()); }
    for part in parent.components() {
        let std::path::Component::Normal(name) = part else { return Err(changed()); };
        at.push(name);
        if !directory(&at)? { return Err(changed()); }
    }
    if !files::real(source)?.starts_with(from) { return Err(changed()); }
    Ok(())
}
/// Read one explicitly selected profile file. Apply the same identity and link checks
/// as a full migration, including the open handle. Only absence returns None.
pub fn snapshot(file: &Path, limit: u64) -> Res<Option<Vec<u8>>> {
    let parent = file.parent().ok_or_else(changed)?;
    if !directory(parent)? { return Ok(None); }
    let Some(before) = plain(file)? else { return Ok(None) };
    let size = before.meta.len();
    if size > limit { fail!("The selected file exceeds the {limit} byte limit."); }
    let input = open_source(file)?;
    if !same(&before, &stamped(&input)?) { return Err(changed()); }
    let mut bytes = Vec::new();
    (&input).take(size.saturating_add(1)).read_to_end(&mut bytes)?;
    if bytes.len() as u64 != size || !same(&before, &stamped(&input)?) ||
        !directory(parent)? || !plain(file)?.is_some_and(|after| same(&before, &after)) {
        return Err(changed());
    }
    Ok(Some(bytes))
}

fn copy_file(from: &Path, source: &Path, target: &Path, expected: &Stamp) -> Res<()> {
    confined(from, source)?;
    if !plain(source)?.is_some_and(|m| same(expected, &m)) { return Err(changed()); }
    let input = open_source(source)?;
    if !same(expected, &stamped(&input)?) { return Err(changed()); }
    if let Some(dir) = target.parent() { fs::create_dir_all(dir)?; }
    let mut out = fs::OpenOptions::new();
    out.write(true).create_new(true);
    #[cfg(unix)]
    { use std::os::unix::fs::OpenOptionsExt; out.mode(0o600); }
    let mut out = out.open(target)?;
    let count = std::io::copy(&mut (&input).take(expected.meta.len().saturating_add(1)), &mut out)?;
    out.sync_all()?;
    confined(from, source)?;
    if count != expected.meta.len() || !same(expected, &stamped(&input)?) || !plain(source)?.is_some_and(|m| same(expected, &m)) {
        return Err(changed());
    }
    Ok(())
}
/// Copies what this edition reads into a fresh private folder, or an existing ordinary empty folder.
/// This is a best-effort stable snapshot, not an atomic snapshot of a running SQLite application.
/// It refuses observed membership, size, time and available native file identity changes. Callers discard a
/// failed staging copy; the original is never opened for writing, and no link is accepted knowingly.
pub fn copy(profile: &Path, to: &Path) -> Res<()> {
    let at = fs::symlink_metadata(profile).map_err(|_| Fail::new("There is no folder there."))?;
    if redirected(&at) || !at.is_dir() { fail!("Choose the profile folder itself, not a file or a link to it."); }
    if plain(&profile.join("mall.db"))?.is_none() { fail!("That folder is not a LIMINAL OS profile: it has no mall.db."); }
    let exists = directory(to)?;
    if exists && fs::read_dir(to)?.next().is_some() { fail!("The folder for the copy is not empty."); }
    let (from, inside) = (files::real(profile)?, to.parent().map(files::real).transpose()?);
    if inside.is_some_and(|d| d.starts_with(&from)) { fail!("A copy is never kept inside the profile it was taken from."); }
    let plan = planned(&from)?;
    if !plan.files.iter().any(|(file, _)| file == &from.join("mall.db")) { return Err(changed()); }
    if !exists { files::make_private_dir(to)?; }
    let target = files::real(to)?;
    if !directory(&target)? { return Err(changed()); }
    if target.starts_with(&from) { fail!("A copy is never kept inside the profile it was taken from."); }
    for dir in &plan.dirs {
        let relative = dir.strip_prefix(&from).map_err(|_| changed())?;
        fs::create_dir_all(target.join(relative))?;
    }
    for (source, expected) in &plan.files {
        let relative = source.strip_prefix(&from).map_err(|_| changed())?;
        copy_file(&from, source, &target.join(relative), expected)?;
    }
    let after = planned(&from)?;
    if plan.dirs != after.dirs || plan.files.len() != after.files.len() || plan.files.iter().zip(&after.files).any(|((a, m), (b, n))| a != b || !same(m, n)) { return Err(changed()); }
    Ok(())
}

/// What a saved world holds, as plain rows. A store the world never had is simply empty; one that
/// cannot be read is named in `notes`, and the rest is still shown.
#[derive(Clone, Debug, Default)]
pub struct Reading {
    pub worlds: Vec<(String, String, bool)>, pub world: String, pub label: String, pub paused: bool,
    /** The saved copy whose crew is shown. */ pub project: Option<String>, pub projects: Vec<Row>, pub receipts: Vec<Row>, pub jobs: Vec<Row>,
    pub seed: String, pub rooms: [String; 4], pub nooks: Vec<Row>, pub buildings: Vec<Row>,
    pub staff: Vec<Row>, pub agents: Vec<Row>, pub tasks: Vec<Row>, pub approvals: i64, pub agent_projects: Vec<Row>, pub departments: Vec<Row>,
    pub needs: Vec<Row>, pub stock: Option<Row>, pub notes: Vec<String>,
}
pub fn text<'a>(row: &'a Row, key: &str) -> &'a str { row.get(key).and_then(Value::as_str).unwrap_or("") }

fn store<T>(folder: &Path, name: &str, notes: &mut Vec<String>, work: impl FnOnce(&Db) -> Res<T>) -> Option<T> {
    let file = folder.join(name);
    if !file.exists() { return None; }
    match Db::read_only(&file).and_then(|db| work(&db)) { Ok(v) => Some(v), Err(e) => { notes.push(format!("{name} could not be read: {e}")); None } }
}
fn has(db: &Db, table: &str) -> Res<bool> { Ok(db.int("SELECT COUNT(*) AS n FROM sqlite_schema WHERE type='table' AND name=?", &[json!(table)])? > 0) }
/// Rows of a table, or none when this version of the profile does not have it yet.
fn rows(db: &Db, table: &str, sql: &str, args: &[Value]) -> Res<Vec<Row>> { if has(db, table)? { db.all(sql, args) } else { Ok(Vec::new()) } }

/// Opens a copy made by `copy`. `want` picks a world; without it the one that was open is shown.
pub fn read(folder: &Path, want: Option<&str>, chosen: Option<&str>) -> Res<Reading> {
    let all = Multiverse::open(folder, Clock::system()).map_err(|e| e.error)?;
    let world = want.unwrap_or(all.active_id()).to_owned();
    let Some(saved) = all.worlds().iter().find(|w| w.id == world) else { fail!("That world is not in this profile.") };
    let label = saved.label.clone();
    let worlds = all.worlds().iter().map(|w| (w.id.clone(), w.label.clone(), w.archived)).collect();
    let at: PathBuf = all.folder(&world);
    drop(all);
    let mut r = Reading { worlds, world, label, seed: "after-hours".into(), rooms: ["lamp", "sofa", "plant", "terminal"].map(str::to_owned), ..Default::default() };
    let mut notes = Vec::new();
    if let Some((paused, projects, receipts, jobs)) = store(&at, "mall.db", &mut notes, |db| Ok((
        db.int("SELECT paused FROM runtime WHERE id=1", &[])? == 1,
        db.all("SELECT * FROM projects ORDER BY created DESC, rowid DESC", &[])?,
        db.all("SELECT id, project, parent, choice FROM receipts ORDER BY id DESC", &[])?,
        rows(db, "jobs", "SELECT * FROM jobs ORDER BY id DESC", &[])?,
    ))) { (r.paused, r.projects, r.receipts, r.jobs) = (paused, projects, receipts, jobs); }
    if let Some((body, nooks, buildings)) = store(&at, "housing.db", &mut notes, |db| {
        let body: Value = serde_json::from_str(db.value("SELECT body FROM layout WHERE singleton=1", &[])?.as_str().unwrap_or("null")).map_err(|_| Fail::new("the housing layout is not readable"))?;
        let seed = body["seed"].clone();
        Ok((body, rows(db, "wing_furnishing", "SELECT x, y, furnishing FROM wing_furnishing WHERE seed=?", &[seed.clone()])?,
            if has(db, "building_claim")? { rows(db, "building", "SELECT b.x, b.y, b.kind, b.project_id, c.department_id FROM building b LEFT JOIN building_claim c USING (seed,x,y) WHERE b.seed=?", &[seed])? }
            else { rows(db, "building", "SELECT x, y, kind, project_id, NULL AS department_id FROM building WHERE seed=?", &[seed])? }))
    }) {
        if let Some(seed) = body["seed"].as_str() { r.seed = seed.to_owned(); }
        for (i, slot) in ["a", "b", "c", "d"].iter().enumerate() { if let Some(v) = body["rooms"][slot].as_str() { r.rooms[i] = v.to_owned(); } }
        (r.nooks, r.buildings) = (nooks, buildings);
    }
    // The original shows the crew of the chosen project, and a fresh start chooses the newest one.
    let project = r.projects.iter().find(|p| Some(text(p, "id")) == chosen).or(r.projects.first()).map(|p| p["id"].clone()).unwrap_or(Value::Null);
    r.project = project.as_str().map(str::to_owned);
    if let Some(staff) = store(&at, "staff.db", &mut notes, |db| rows(db, "staff_profiles", "SELECT p.id, p.label, p.role, (SELECT s.status FROM staff_sessions s WHERE s.staff=p.id AND s.status<>'done' ORDER BY s.created DESC, s.rowid DESC LIMIT 1) AS status FROM staff_profiles p WHERE p.project=? ORDER BY p.created, p.rowid", &[project.clone()])) { r.staff = staff; }
    if let Some((needs, stock)) = store(&at, "colony.db", &mut notes, |db| Ok((
        rows(db, "crew_needs", "SELECT n.staff, n.duty, n.job, f.color FROM crew_needs n LEFT JOIN faction_members m ON m.project=n.project AND m.staff=n.staff LEFT JOIN factions f ON f.project=m.project AND f.id=m.faction WHERE n.project=?", &[project.clone()])?,
        rows(db, "colony_state", "SELECT rations, power, parts FROM colony_state WHERE project=?", &[project.clone()])?.into_iter().next(),
    ))) { (r.needs, r.stock) = (needs, stock); }
    if let Some((agents, tasks, approvals, projects, departments)) = store(&at, "harness/harness.db", &mut notes, |db| {
        let fired = if has(db, "agents")? && db.has_column("agents", "fired_at")? { "WHERE fired_at IS NULL" } else { "" };
        Ok((rows(db, "agents", &format!("SELECT id, name, profession, avatar, state, provider FROM agents {fired} ORDER BY created_at"), &[])?,
            rows(db, "tasks", "SELECT id, project_id, agent_id, title, status FROM tasks ORDER BY created_at DESC", &[])?,
            if has(db, "approvals")? { db.int("SELECT COUNT(*) AS n FROM approvals WHERE status='pending'", &[])? } else { 0 },
            rows(db, "projects", "SELECT id, name FROM projects ORDER BY created_at", &[])?,
            rows(db, "departments", "SELECT id, name FROM departments", &[])?))
    }) { (r.agents, r.tasks, r.approvals, r.agent_projects, r.departments) = (agents, tasks, approvals, projects, departments); }
    r.notes = notes;
    Ok(r)
}

#[cfg(test)]
mod copy_tests {
    use super::*;

    #[test]
    fn a_stale_planned_file_is_refused_before_target_creation() {
        let root = std::env::temp_dir().join(format!("liminal-copy-stale-{}", liminal_base::ids::uuid()));
        fs::create_dir(&root).unwrap();
        let from = root.join("source");
        fs::create_dir(&from).unwrap();
        let from = files::real(&from).unwrap();
        let file = from.join("mall.db");
        fs::write(&file, "one").unwrap();
        let plan = planned(&from).unwrap();
        assert_eq!(plan.files.len(), 1);
        fs::write(&file, "different length").unwrap();
        let target = root.join("copy");
        assert!(copy_file(&from, &file, &target, &plan.files[0].1).is_err());
        assert!(!target.exists());
        assert_eq!(fs::read_to_string(&file).unwrap(), "different length");
        fs::remove_dir_all(root).unwrap();
    }
    #[cfg(any(unix, windows))]
    #[test]
    fn replacing_a_planned_file_with_the_same_size_and_time_is_refused() {
        let root = std::env::temp_dir().join(format!("liminal-copy-replaced-{}", liminal_base::ids::uuid()));
        fs::create_dir(&root).unwrap();
        let from = root.join("source");
        fs::create_dir(&from).unwrap();
        let from = files::real(&from).unwrap();
        let file = from.join("mall.db");
        fs::write(&file, "one").unwrap();
        let plan = planned(&from).unwrap();
        let time = plan.files[0].1.meta.modified().unwrap();
        fs::rename(&file, from.join("kept-original")).unwrap();
        fs::write(&file, "two").unwrap();
        fs::OpenOptions::new().write(true).open(&file).unwrap().set_modified(time).unwrap();
        let replacement = plain(&file).unwrap().unwrap();
        assert_eq!(replacement.meta.len(), plan.files[0].1.meta.len());
        assert_eq!(replacement.meta.modified().unwrap(), time);
        #[cfg(windows)]
        assert_ne!(replacement.identity, plan.files[0].1.identity);
        let target = root.join("copy");
        assert!(copy_file(&from, &file, &target, &plan.files[0].1).is_err());
        assert!(!target.exists());
        assert_eq!(fs::read_to_string(from.join("kept-original")).unwrap(), "one");
        assert_eq!(fs::read_to_string(&file).unwrap(), "two");
        fs::remove_dir_all(root).unwrap();
    }

}
