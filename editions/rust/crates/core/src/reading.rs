//! Reading a saved profile without touching it. The files are copied into a private folder first and
//! only the copy is ever opened, so nothing here can change, lock or migrate the profile it came from.
use crate::multiverse::Multiverse;
use liminal_base::{fail, files, json, Clock, Db, Fail, Map, Res, Value};
use std::fs;
use std::path::{Path, PathBuf};

/// The files of one world, in the order a copy is taken. Nothing else is read.
const STORES: [&str; 6] = ["mall.db", "staff.db", "housing.db", "colony.db", "ecosystem.sqlite", "harness/harness.db"];
type Row = Map<String, Value>;

fn plain(file: &Path) -> Res<bool> {
    let m = match fs::symlink_metadata(file) { Ok(m) => m, Err(e) if files::missing(&e) => return Ok(false), Err(e) => return Err(e.into()) };
    if !m.is_file() || files::links(&m) != 1 { fail!("{} is a link or not a plain file, so it was not read.", file.display()); }
    Ok(true)
}
fn world(from: &Path, to: &Path) -> Res<()> {
    fs::create_dir_all(to)?;
    for store in STORES {
        // The write-ahead log holds what the other edition saved last; without it the copy is older than the profile.
        for part in ["", "-wal"] {
            let name = format!("{store}{part}");
            let source = from.join(&name);
            if !plain(&source)? { continue; }
            let target = to.join(&name);
            if let Some(dir) = target.parent() { fs::create_dir_all(dir)?; }
            fs::copy(&source, &target)?;
        }
    }
    // What the owner wrote on the Station Board, the seal over the record, and the worlds of the railway. One too large to be read is left out.
    for (name, most) in [("station.json", 256 * 1024), ("seal.json", 16 * 1024 * 1024), ("railway.json", 1024 * 1024)] {
        if plain(&from.join(name))? && fs::metadata(from.join(name))?.len() <= most { fs::copy(from.join(name), to.join(name))?; }
    }
    Ok(())
}
/// Copies what this edition reads of a saved profile into an empty folder.
pub fn copy(profile: &Path, to: &Path) -> Res<()> {
    let at = fs::symlink_metadata(profile).map_err(|_| Fail::new("There is no folder there."))?;
    if !at.is_dir() { fail!("Choose the profile folder itself, not a file or a link to it."); }
    if !plain(&profile.join("mall.db"))? { fail!("That folder is not a LIMINAL OS profile: it has no mall.db."); }
    if to.exists() && fs::read_dir(to)?.next().is_some() { fail!("The folder for the copy is not empty."); }
    let (from, inside) = (files::real(profile)?, to.parent().map(files::real).transpose()?);
    if inside.is_some_and(|d| d.starts_with(&from)) { fail!("A copy is never kept inside the profile it was taken from."); }
    world(&from, to)?;
    if plain(&from.join("display.json"))? { fs::copy(from.join("display.json"), to.join("display.json"))?; }
    let worlds = from.join(".multiverse");
    match fs::symlink_metadata(&worlds) {
        Err(e) if files::missing(&e) => return Ok(()),
        Err(e) => return Err(e.into()),
        Ok(m) if !m.is_dir() => fail!("The profile's list of worlds is a link, so it was not read."),
        Ok(_) => {}
    }
    fs::create_dir_all(to.join(".multiverse"))?;
    if plain(&worlds.join("catalogue.json"))? { fs::copy(worlds.join("catalogue.json"), to.join(".multiverse/catalogue.json"))?; }
    for entry in fs::read_dir(&worlds)? { let entry = entry?; if entry.file_type()?.is_dir() { world(&entry.path(), &to.join(".multiverse").join(entry.file_name()))?; } }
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
