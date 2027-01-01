//! World backups (src/core/backup.js): a folder with a manifest (versions 1 and 2), or one file that
//! also holds the projects' files (version 3, `vault`). What is read back is untrusted. A restored
//! world is paused and nothing in it counts as approved, running or trusted. A backup is written only
//! where the caller says.
//!
//! The rules for the harness's own records belong to the harness, which this crate does not know, so
//! whoever has one gives them as `Records`. A room whose rules this edition lacks is no reason to
//! refuse a world that keeps nothing there; one that does is not restored at all.
//! Linux and macOS read available bytes of the checked destination volume before writing; the
//! caller may supply fixture counters (`Export::free`). On Windows only the size limit is checked.
use crate::mall::Mall;
use crate::telemetry::DiskSpace;
use crate::vault::{self, fold, read_vault, valid_name, write_vault, Entry, How, Vault, DAMAGED};
use liminal_base::pattern::Pattern;
use liminal_base::{fail, files, ids, js, json, plain, Clock, Db, Fail, Map, Res, Value};
use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::{self, ErrorKind, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::LazyLock;
use std::time::{Duration, Instant, SystemTime};

const MAX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ENTRIES: usize = 340;
const MAX_MANIFEST: u64 = 96 * 1024;
const SIDECARS: [&str; 3] = ["-wal", "-shm", "-journal"];
pub const DB_MAX: u64 = 2 << 30;
pub const LIMIT: u64 = 20 << 30;
pub const FILE_MAX: u64 = 2 << 30;
const SPARE: u64 = 200 * 1024 * 1024;
const BUFFERED: u64 = 8 * 1024 * 1024;
const NAMED: usize = 50;
const SUMMARY: &str = "backup.json";
pub const WORKSPACES: &str = "harness/workspaces/";
pub const HARNESS: &str = "harness/harness.db";
pub const FILES_NOTE: &str = "Project files are included. Git repositories are not: a restored project has its files and no history, and branches that were never merged are not in the backup.";
/// The tables a database must hold to be taken for that store: the ones its first version made. One
/// added later is not listed, because a copy from before it is still good and its store adds it.
const STORES: [(&str, &[&str]); 6] = [
    ("mall.db", &["runtime", "projects", "receipts", "audit"]),
    ("staff.db", &["staff_profiles", "staff_sessions", "staff_history"]),
    ("housing.db", &["layout", "history"]),
    ("colony.db", &["colony_state", "crew_needs", "factions", "faction_members", "faction_relations", "colony_events", "colony_seen"]),
    ("ecosystem.sqlite", &["pack_versions", "pack_actions", "studios", "studio_receipts", "evaluations", "promotion_actions"]),
    (HARNESS, &["events", "agents", "projects", "tasks", "tool_calls", "approvals"]),
];
const STAGING: &str = ".restoring-";
const MARKER: &str = ".liminal-restore";
const MARK: &str = "LIMINAL restore staging\n";
const STALE: Duration = Duration::from_secs(86_400);

/// What only the harness knows of its database.
pub trait Records {
    /// The statements that make its schema, oldest first; the number of them is the newest schema.
    fn steps(&self) -> &[&str];
    /// The ids of the professional classes.
    fn classes(&self) -> Vec<&str>;
    /// One room's own rules for records that came from elsewhere, run inside the restore, at `now`.
    fn restore(&self, room: &str, db: &Db, now: i64) -> Res<()>;
    /// The office's setting, checked and with a new revision: `{key, value}`.
    fn office(&self, db: &Db) -> Res<Option<Value>>;
    /// The text the log keeps of an event, or a refusal of one it does not know.
    fn event(&self, kind: &str, data: &Value) -> Res<String>;
}
/// The rooms with rules of their own, and the schema that brought each.
const ROOMS: [(&str, i64); 15] = [
    ("organization", 11), ("personnel", 12), ("academy", 14), ("treasury", 15), ("library", 16), ("memory bank", 17), ("planning", 18), ("models", 19),
    ("ledger", 21), ("campaigns", 22), ("sites", 23), ("media", 24), ("watches", 25), ("comms", 26), ("sovereign", 27),
];

fn store(name: &str) -> Option<&'static [&'static str]> { STORES.iter().find(|s| s.0 == name).map(|s| s.1) }
/// A project's workspace folder name, as the harness makes it.
fn is_folder(s: &str) -> bool { (1..=60).contains(&s.len()) && !s.starts_with('-') && s.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-') }
/// The project and the rest of a sample's file name.
fn sample(name: &str) -> Option<(&str, &str)> {
    let (id, rest) = name.split_once('/')?;
    let doc = |f: &str| f.strip_suffix(".md").is_some_and(|f| f.len() <= 61 && f.starts_with(|c: char| c.is_ascii_lowercase()) && f.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-'));
    (ids::is_uuid(id) && (rest == "README.md" || rest.strip_prefix("docs/").is_some_and(doc))).then_some((id, rest))
}
/// A path of this archive's own, with its "/" as the system writes it.
pub(crate) fn within(root: &Path, name: &str) -> PathBuf { name.split('/').fold(root.to_path_buf(), |p, x| p.join(x)) }
/// `path.resolve`: absolute, with every "." and ".." worked out by name.
fn resolve(p: &Path) -> Res<PathBuf> {
    let mut out = PathBuf::new();
    for c in std::path::absolute(p)?.components() { match c { Component::CurDir => {} Component::ParentDir => { out.pop(); } c => out.push(c) } }
    Ok(out)
}
fn lstat(p: &Path) -> Res<fs::Metadata> { fs::symlink_metadata(p).map_err(|e| plain::told(&e, "lstat", p)) }
fn exists(p: &Path) -> Res<Option<fs::Metadata>> { match fs::symlink_metadata(p) { Ok(m) => Ok(Some(m)), Err(e) if files::missing(&e) => Ok(None), Err(e) => Err(plain::told(&e, "lstat", p)) } }
fn check_file(file: &Path, limit: u64) -> Res<u64> {
    let m = lstat(file)?;
    if !m.is_file() || files::links(&m) != 1 || m.len() > limit || files::real(file)? != file { fail!("Invalid or redirected backup file."); }
    Ok(m.len())
}
fn check_optional(file: &Path, limit: u64) -> Res<bool> { if exists(file)?.is_none() { return Ok(false); } check_file(file, limit).map(|_| true) }
/// One bounded read of a checked file, not a buffer sized by it afterwards.
fn proper(file: &Path, limit: u64) -> Res<Vec<u8>> {
    check_file(file, limit)?;
    let f = plain::open(OpenOptions::new().read(true), file)?;
    let m = f.metadata()?;
    if !m.is_file() || files::links(&m) != 1 || m.len() > limit { fail!("Invalid backup file."); }
    let mut out = Vec::new();
    f.take(m.len() + 1).read_to_end(&mut out)?;
    if out.len() as u64 != m.len() { fail!("Backup input changed while reading."); }
    Ok(out)
}
fn root_checked(dir: &Path) -> Res<PathBuf> {
    let full = resolve(dir)?;
    if !lstat(&full)?.is_dir() || files::real(&full)? != full { fail!("Linked paths cannot be used as a backup root."); }
    Ok(full)
}
pub(crate) fn private_dirs(dir: &Path) -> Res<()> {
    let mut how = fs::DirBuilder::new();
    #[cfg(unix)] std::os::unix::fs::DirBuilderExt::mode(&mut how, 0o700);
    how.recursive(true).create(dir).map_err(|e| plain::told(&e, "mkdir", dir))
}
/// A new file that only its owner can read.
pub(crate) fn private_file(file: &Path) -> Res<fs::File> {
    let mut how = OpenOptions::new();
    #[cfg(unix)] std::os::unix::fs::OpenOptionsExt::mode(&mut how, 0o600);
    how.write(true).create_new(true).open(file).map_err(|e| plain::told(&e, "open", file))
}
fn write_private(file: &Path, data: &[u8]) -> Res<()> {
    if let Some(d) = file.parent() { private_dirs(d)?; }
    Ok(private_file(file)?.write_all(data)?)
}
pub(crate) fn write_out(vault: &mut Vault, name: &str, file: &Path, stop: &dyn Fn() -> bool) -> Res<()> {
    let mut f = private_file(file)?;
    vault.pieces(name, stop, &mut |p| Ok(f.write_all(p)?))
}
pub(crate) fn make_runnable(_file: &Path) -> Res<()> {
    #[cfg(unix)] fs::set_permissions(_file, std::os::unix::fs::PermissionsExt::from_mode(0o700))?;
    Ok(())
}
/// A new private folder of a name nobody has. Not one of the counted ids: the original's `mkdtemp`
/// takes none either.
fn fresh(dir: &Path, prefix: &str) -> Res<PathBuf> {
    static MADE: AtomicU64 = AtomicU64::new(0);
    for _ in 0..100 {
        let at = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_nanos() as u64);
        let p = dir.join(format!("{prefix}{:x}-{:x}-{:x}", std::process::id(), at, MADE.fetch_add(1, Ordering::Relaxed)));
        match files::make_private_dir(&p) { Err(e) if e.kind() == ErrorKind::AlreadyExists => {} made => return made.map(|()| p).map_err(Into::into) }
    }
    fail!("No working folder could be made.")
}
/// A private folder in the system's temporary one, removed when it is let go of.
pub(crate) struct Work(pub PathBuf);
impl Work { pub(crate) fn new(what: &str) -> Res<Self> { fresh(&files::real(&std::env::temp_dir())?, &format!("liminal-{what}-")).map(Self) } }
impl Drop for Work { fn drop(&mut self) { fs::remove_dir_all(&self.0).ok(); } }

/// How a version 3 backup is made. `after_read` hears of every file once it was read, and is for tests.
pub struct Export<'a> {
    pub passphrase: Option<&'a str>, pub label: &'a str, pub limit: u64, pub file_limit: u64, pub database_limit: u64,
    pub free: Option<u64>, pub after_read: Option<&'a dyn Fn(&Path)>, pub stop: &'a dyn Fn() -> bool, pub on_progress: Option<&'a mut dyn FnMut(u64, u64)>,
}
impl Default for Export<'_> { fn default() -> Self { Self { passphrase: None, label: "World", limit: LIMIT, file_limit: FILE_MAX, database_limit: DB_MAX, free: None, after_read: None, stop: &|| false, on_progress: None } } }
/// How one is opened again.
#[derive(Clone, Copy)]
pub struct Key<'a> { pub passphrase: Option<&'a str>, pub limit: u64, pub stop: &'a dyn Fn() -> bool }
impl Default for Key<'_> { fn default() -> Self { Self { passphrase: None, limit: LIMIT, stop: &|| false } } }

struct File { name: String, size: u64, x: bool }
/// A backup file whose every part was checked, still open so that it cannot be swapped before it is used.
struct Opened { vault: Vault, preview: Value, names: Vec<String>, workspace: Vec<File> }
/// What `inspect_folder` read, in the order of its manifest.
pub struct Inspected { pub data: Vec<(String, Vec<u8>)>, pub size: u64 }

pub struct Backups<'a> { pub records: &'a dyn Records, pub clock: Clock, pub app: &'a str }
impl Backups<'_> {
    fn verify(&self, work: &Path, names: &[&str]) -> Res<Vec<String>> {
        let mut projects = Vec::new();
        for name in names {
            let Some(tables) = store(name) else { continue };
            let db = Db::read_only(&within(work, name))?;
            db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;")?;
            let whole = db.value("PRAGMA quick_check(1)", &[])? == "ok";
            for t in tables { if !whole || !has_table(&db, t)? { fail!("Backup database did not pass verification: {name}"); } }
            if *name == "mall.db" {
                let odd = db.get("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('runtime','night_jobs') LIMIT 1", &[])?.is_some();
                if odd || db.get("SELECT paused FROM runtime WHERE id=1", &[])?.is_none() { fail!("Backup dispatch state is not supported."); }
                let found = db.all("SELECT id FROM projects LIMIT 13", &[])?;
                projects = found.iter().filter_map(|r| r["id"].as_str().filter(|id| ids::is_uuid(id)).map(str::to_owned)).collect();
                if found.len() > 12 || projects.len() != found.len() { fail!("Invalid project references in backup."); }
            }
            if *name == HARNESS { self.verify_harness(&db)?; }
        }
        Ok(projects)
    }
    /// Exactly the schema this app makes at the same version: no extra trigger, view or table that could
    /// act once the app writes there. Project folders are plain names, never a path out of theirs.
    fn verify_harness(&self, db: &Db) -> Res<()> {
        let steps = self.records.steps();
        let version = db.int("PRAGMA user_version", &[])?;
        if version < 1 || version > steps.len() as i64 { fail!("Backup harness database has an unsupported schema."); }
        let shape = |d: &Db| d.all("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_stat%' ORDER BY type,name", &[]);
        let own = Db::memory()?;
        for s in &steps[..version as usize] { own.transaction(|| own.exec(s))?; }
        if shape(db)? != shape(&own)? { fail!("Backup harness database has a changed schema (an extra trigger, view or table)."); }
        for r in db.all("SELECT folder FROM projects", &[])? { if !r["folder"].as_str().is_some_and(is_folder) { fail!("Backup harness database names a project folder that is not a plain name."); } }
        Ok(())
    }
    /// A restored harness starts with nothing armed: work in flight is cancelled, every grant and
    /// approval is void, checks and plugins are gone, schedules are off, workers are revoked, and a
    /// model elsewhere has to be switched on again. Returns the project folders.
    fn disarm(&self, file: &Path) -> Res<Vec<String>> {
        let (now, r) = (Value::from(self.clock.now()), self.records);
        let db = Db::open(file)?;
        db.exec("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=OFF;")?;
        db.transaction(|| {
            let run = |sql: &str, args: &[Value]| db.run(sql, args).map(|r| r.changes);
            let why = Value::from("Restored from a backup; start it again if you still want it.");
            run("DELETE FROM events WHERE NOT json_valid(data)", &[])?; // every page reads the log, and one entry it cannot read would close them all
            let tasks = run("UPDATE tasks SET status='cancelled',error=?,finished_at=COALESCE(finished_at,?),updated_at=? WHERE status NOT IN ('done','failed','cancelled')", &[why.clone(), now.clone(), now.clone()])?;
            run("UPDATE tool_calls SET state='error',output=?,updated_at=? WHERE state IN ('planned','invalid','pending','approved','denied','waiting','running')", &[why, now.clone()])?;
            let approvals = run("UPDATE approvals SET status='void',decided_at=COALESCE(decided_at,?) WHERE status IN ('pending','approved')", std::slice::from_ref(&now))?;
            let schema = db.int("PRAGMA user_version", &[])?;
            if schema >= 9 { run("UPDATE agents SET state=CASE WHEN fired_at IS NULL THEN 'idle' ELSE 'offline' END,updated_at=? WHERE state<>CASE WHEN fired_at IS NULL THEN 'idle' ELSE 'offline' END", std::slice::from_ref(&now))?; }
            else { run("UPDATE agents SET state='idle',updated_at=? WHERE state<>'idle'", std::slice::from_ref(&now))?; }
            let mut agents = 0;
            for a in db.all("SELECT id,provider FROM agents", &[])? {
                let Some(mut p) = a["provider"].as_str().and_then(js::parse) else { continue };
                if p["kind"] != "openai-compatible" || p["remote"] == false { continue; }
                p["remote"] = false.into();
                run("UPDATE agents SET provider=?,updated_at=? WHERE id=?", &[js::stringify(&p).into(), now.clone(), a["id"].clone()])?;
                agents += 1;
            }
            if schema >= 10 { self.restore_classes(&db)?; }
            for (room, since) in ROOMS {
                // An autonomy level only narrows what an agent may do, so it is kept; one outside the ladder is the lowest.
                if room == "academy" && schema >= 13 { db.exec("UPDATE agents SET autonomy=0 WHERE typeof(autonomy)<>'integer' OR autonomy<0 OR autonomy>5;
                    UPDATE agents SET suspended_at=NULL WHERE suspended_at IS NOT NULL AND (typeof(suspended_at)<>'integer' OR suspended_at<0 OR suspended_at>9007199254740991);")?; }
                if schema >= since { r.restore(room, &db, self.clock.now())?; }
            }
            let has = |t: &str| has_table(&db, t);
            let (mut checks, mut workflows, mut plugins, mut workers) = (0, 0, 0, 0);
            if has("checks")? {
                checks = run("DELETE FROM checks", &[])?;
                run("UPDATE check_runs SET status='interrupted',finished_at=COALESCE(finished_at,?) WHERE status='running'", std::slice::from_ref(&now))?;
            }
            if has("workflows")? {
                workflows = run("UPDATE workflows SET enabled=0,next_run_at=NULL WHERE enabled<>0 OR next_run_at IS NOT NULL", &[])?;
                run("UPDATE workflow_runs SET status='cancelled' WHERE status IN ('running','waiting')", &[])?;
                run("UPDATE workflow_steps SET status='cancelled' WHERE status IN ('pending','running','waiting')", &[])?;
            }
            if has("plugins")? {
                let office = if schema >= 9 { r.office(&db)? } else { None };
                // Keeping the sandbox on only narrows what a check can do, so a restore never turns it off.
                let boxed = db.get("SELECT key,value FROM settings WHERE key='checks.sandbox' AND value='on'", &[])?.map(Value::Object);
                plugins = run("DELETE FROM plugins", &[])?;
                run("DELETE FROM plugin_versions", &[])?;
                run("DELETE FROM settings", &[])?;
                for k in [office, boxed].into_iter().flatten() { run("INSERT INTO settings(key,value) VALUES(?,?)", &[k["key"].clone(), k["value"].clone()])?; }
            }
            if has("workers")? {
                workers = run("UPDATE workers SET status='revoked',revoked_at=COALESCE(revoked_at,?) WHERE status='active'", std::slice::from_ref(&now))?;
                run("UPDATE worker_jobs SET status='cancelled',finished_at=COALESCE(finished_at,?) WHERE status IN ('queued','leased')", std::slice::from_ref(&now))?;
            }
            let counts = json!({"tasks": tasks, "approvals": approvals, "checks": checks, "workflows": workflows, "plugins": plugins, "workers": workers, "agents": agents});
            run("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,'harness.restored',NULL,NULL,?)", &[now, r.event("harness.restored", &counts)?.into()])?;
            db.all("SELECT folder FROM projects", &[])?.iter().map(|p| match p["folder"].as_str().filter(|f| is_folder(f)) { Some(f) => Ok(f.to_owned()), None => fail!("Invalid project folder in backup.") }).collect()
        })
    }
    /// A class is a description and no permission. One that is not in the catalogue goes; the others get a revision of this world's own.
    fn restore_classes(&self, db: &Db) -> Res<()> {
        let known = self.records.classes();
        for a in db.all("SELECT id,class_id,class_revision FROM agents WHERE class_id IS NOT NULL OR class_revision IS NOT NULL", &[])? {
            let id = |k: &str| a[k].as_str().is_some_and(ids::is_uuid);
            let class = &a["class_id"];
            let valid = (class.is_null() || class.as_str().is_some_and(|c| known.contains(&c))) && id("class_revision") && id("id");
            let next = if valid { [class.clone(), ids::uuid().into()] } else { [Value::Null, Value::Null] };
            let [class, revision] = next;
            db.run("UPDATE agents SET class_id=?,class_revision=? WHERE id=?", &[class, revision, a["id"].clone()])?;
        }
        Ok(())
    }

    /// Versions 1 and 2: a new folder inside `parent` with each store, the samples and a manifest. No
    /// workspace files. It is read back before it is said to be made: `{folder, files, bytes}`.
    pub fn export_folder(&self, mall: &Mall, parent: &Path) -> Res<Value> {
        let (dir, source) = (root_checked(parent)?, root_checked(&mall.root)?);
        let target = fresh(&dir, "liminal-world-backup-")?;
        let made = self.fill_folder(mall, &source, &target);
        if made.is_err() { fs::remove_dir_all(&target).ok(); }
        made
    }
    fn fill_folder(&self, mall: &Mall, source: &Path, target: &Path) -> Res<Value> {
        let (mut entries, mut size) = (Vec::new(), 0);
        let mut record = |file: &str, data: &[u8]| {
            size += data.len() as u64;
            if size > MAX_BYTES || entries.len() >= MAX_ENTRIES { fail!("Backup exceeds the verified size limit."); }
            entries.push(json!({"file": file, "bytes": data.len(), "sha256": js::sha256(data)}));
            Ok(())
        };
        for (name, _) in STORES {
            let live = within(source, name);
            if !check_optional(&live, MAX_BYTES)? { continue; }
            for s in SIDECARS { check_optional(&beside(&live, s), MAX_BYTES)?; }
            let copy = within(target, name);
            snapshot(mall, name, &live, &copy)?;
            record(name, &proper(&copy, MAX_BYTES)?)?;
        }
        for (name, text) in samples(mall)? { record(&name, text.as_bytes())?; write_private(&within(target, &name), text.as_bytes())?; }
        let count = entries.len();
        write_private(&target.join("manifest.json"), js::pretty(&json!({"version": 2, "scope": "selected-world", "entries": entries}), 2).as_bytes())?;
        self.inspect_folder(target)?;
        Ok(json!({"folder": target.to_string_lossy(), "files": count, "bytes": size}))
    }
    pub fn inspect_folder(&self, dir: &Path) -> Res<Inspected> {
        let root = root_checked(dir)?;
        let m = js::read(&String::from_utf8_lossy(&proper(&root.join("manifest.json"), MAX_MANIFEST)?))?;
        let version = m["version"].as_f64().filter(|v| [1.0, 2.0].contains(v));
        let scope = if version == Some(1.0) { "workflows-and-samples" } else { "selected-world" };
        let Some(rows) = m["entries"].as_array().filter(|l| version.is_some() && m["scope"] == scope && !l.is_empty() && l.len() <= MAX_ENTRIES) else { fail!("Unsupported backup manifest.") };
        let (mut data, mut size): (Vec<(String, Vec<u8>)>, u64) = (Vec::new(), 0);
        for r in rows {
            let bytes = js::safe_int(&r["bytes"]).filter(|n| (0..=MAX_BYTES as i64).contains(n)).map(|n| n as u64);
            let sum = r["sha256"].as_str().filter(|s| s.len() == 64 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)));
            let (Some(name), Some(bytes), Some(sum)) = (r["file"].as_str().filter(|f| !data.iter().any(|d| d.0 == *f)), bytes, sum) else { fail!("Invalid backup entry.") };
            if !(name == "mall.db" || (version == Some(2.0) && store(name).is_some()) || sample(name).is_some()) { fail!("Invalid backup entry path."); }
            size += bytes;
            if size > MAX_BYTES { fail!("Backup exceeds the verified size limit."); }
            let file = within(&root, name);
            if check_file(&file, MAX_BYTES)? != bytes { fail!("Backup checksum did not match."); }
            let read = proper(&file, bytes)?;
            if read.len() as u64 != bytes || js::sha256(&read) != sum { fail!("Backup checksum did not match."); }
            data.push((name.into(), read));
        }
        let names: Vec<&str> = data.iter().map(|d| d.0.as_str()).collect();
        if !names.contains(&"mall.db") { fail!("No database in backup."); }
        // The exact bytes that were read, in a folder of their own: a sidecar left in the archive is never opened.
        let work = Work::new("backup-verify")?;
        for (name, bytes) in &data { if store(name).is_some() { write_private(&within(&work.0, name), bytes)?; } }
        belongs(&self.verify(&work.0, &names)?, &names)?;
        Ok(Inspected { data, size })
    }
    /// Builds a new profile from a folder backup. `profile` must not exist.
    pub fn restore_folder(&self, from: &Path, profile: &Path) -> Res<PathBuf> {
        let kept = self.inspect_folder(from)?;
        let stage = Stage::new(profile, self.clock.now())?;
        for (name, bytes) in &kept.data { write_private(&within(&stage.dir, name), bytes)?; }
        self.settle(&stage.dir, &kept.data.iter().map(|d| d.0.as_str()).collect::<Vec<_>>())?;
        stage.publish()
    }
    /// After every restore's files are in place, so that nothing in them can start by itself.
    fn settle(&self, to: &Path, names: &[&str]) -> Res<()> {
        for n in names { if let Some((id, "README.md")) = sample(n) { private_dirs(&to.join(id).join("docs"))?; } }
        let db = Db::open(&to.join("mall.db"))?;
        db.exec("PRAGMA trusted_schema=OFF")?;
        db.transaction(|| {
            db.exec("UPDATE runtime SET paused=1 WHERE id=1")?;
            if has_table(&db, "night_jobs")? { db.exec("UPDATE night_jobs SET status='cancelled',reason='Restored backup; re-authorize before scheduling.' WHERE status='queued'")?; }
            Ok(())
        })?;
        if names.contains(&HARNESS) { for f in self.disarm(&within(to, HARNESS))? { private_dirs(&within(to, WORKSPACES.trim_end_matches('/')).join(f))?; } }
        Ok(())
    }

    /// Version 3: the world as one new file, read back before it is said to be made. Returns
    /// `{file, bytes, sha256, files, projects, left, note}`; `left` counts and names what was left out.
    pub fn export_world(&self, mall: &Mall, file: &Path, how: Export<'_>) -> Res<Value> {
        if let Some(p) = how.passphrase { vault::check_passphrase(p)?; }
        let (source, target) = (root_checked(&mall.root)?, resolve(file)?);
        let parent = root_checked(target.parent().unwrap_or(&target))?;
        if target.exists() { fail!("Choose a new name. Nothing was overwritten."); }
        go_on(how.stop)?;
        let work = Work::new("backup-export")?;
        let mut ready = Vec::new();
        for (name, _) in STORES {
            let live = within(&source, name);
            // Said apart from the redirect check, so that a big database is not reported as tampering.
            let sized = |file: &Path, what: &str| {
                let size = exists(file)?.map_or(0, |m| m.len());
                if size > how.database_limit { fail!("The database {what} is {}, and a database in a backup may be at most {}. No backup was made.", mb(size), mb(how.database_limit)); }
                Ok(size)
            };
            sized(&live, name)?;
            if !check_optional(&live, how.database_limit)? { continue; }
            for s in SIDECARS { sized(&beside(&live, s), &format!("{name}{s}"))?; check_optional(&beside(&live, s), how.database_limit)?; }
            go_on(how.stop)?;
            let copy = within(&work.0, name);
            snapshot(mall, name, &live, &copy)?;
            sized(&copy, name)?;
            ready.push(Ready { name: name.into(), size: check_file(&copy, how.database_limit)?, from: From::Copy(copy) });
        }
        let extracted: u64 = ready.iter().map(|d| d.size).sum();
        ready.extend(samples(mall)?.into_iter().map(|(name, text)| Ready { name, size: text.len() as u64, from: From::Text(text) }));
        let mut projects = Vec::new();
        if ready.iter().any(|r| r.name == HARNESS) {
            for p in Db::read_only(&within(&work.0, HARNESS))?.all("SELECT name,folder FROM projects ORDER BY created_at", &[])? {
                let Some(folder) = p["folder"].as_str().filter(|f| is_folder(f)) else { fail!("A project has a folder name that is not allowed, so no backup was made.") };
                projects.push(Project { name: p["name"].clone(), folder: folder.into(), files: 0, bytes: 0 });
            }
        }
        let (mut left, mut found) = (Left::default(), Vec::new());
        for (i, p) in projects.iter().enumerate() {
            Walk { prefix: format!("{WORKSPACES}{}/", p.folder), project: &p.name, into: i, per_file: how.file_limit, left: &mut left, found: &mut found }.top(&within(&source, WORKSPACES.trim_end_matches('/')).join(&p.folder))?;
        }
        // Refused before writing, with the room it would take: the content, plus what the container adds.
        let content = ready.iter().map(|r| r.size).chain(found.iter().map(|f| f.size)).sum::<u64>();
        let need = content + content.div_ceil(1_048_576) * 32 + (ready.len() + found.len() + 1) as u64 * 600 + 65_536;
        // A large file is staged in the temporary folder first, and the check afterwards extracts every
        // database there: on the backup's own disk the larger of those two needs room as well.
        let shared = one_disk(&work.0, &parent)?;
        let staging = if shared { found.iter().map(|f| f.size).filter(|s| *s > BUFFERED).fold(extracted, u64::max) } else { 0 };
        let room = Room { need, staging, limit: how.limit, free: backup_free(&parent, how.free)?.map(|f| f.saturating_sub(SPARE)) };
        room.fits()?;

        let (total, mut done, mut last) = (Cell::new(content), 0, None::<Instant>);
        let mut progress = how.on_progress;
        let mut on_piece = |n: usize| {
            let Some(tell) = progress.as_mut() else { return };
            done += n as u64;
            if last.is_some_and(|t| t.elapsed() < Duration::from_millis(100)) { return; }
            last = Some(Instant::now());
            tell(done.min(total.get()), total.get());
        };
        let mut feed = Feed { ready: ready.into_iter(), found: found.into_iter(), stage: work.0.join("stage"), room, shared, per_file: how.file_limit, after_read: how.after_read, stop: how.stop, total: &total, label: how.label, projects, left, count: 0, over: false };
        let meta = json!({"made": self.clock.iso(), "app": self.app});
        let w = write_vault(&target, &mut feed, How { passphrase: how.passphrase, meta, limit: how.limit, stop: how.stop, on_piece: &mut on_piece })?;
        let again = self.open_world(&target, Key { passphrase: how.passphrase, limit: how.limit, stop: how.stop }).and_then(|_| go_on(how.stop));
        if let Err(e) = again { fs::remove_file(&target).or_else(|e| if files::missing(&e) { Ok(()) } else { Err(e) })?; return Err(e); }
        Ok(json!({"file": target.to_string_lossy(), "bytes": w.bytes, "sha256": w.sha256, "files": feed.count, "projects": feed.projects.iter().map(Project::json).collect::<Vec<_>>(), "left": feed.left.json(), "note": FILES_NOTE}))
    }
    fn open_world(&self, file: &Path, key: Key<'_>) -> Res<Opened> {
        let mut vault = read_vault(file, key.passphrase, key.limit, key.stop)?;
        let work = Work::new("backup-verify")?;
        let (mut names, mut workspace, mut summary) = (Vec::new(), Vec::new(), false);
        for e in &vault.entries {
            let name = e.name.as_str();
            if store(name).is_some() { if e.size > DB_MAX { fail!("A database in this backup is too large."); } names.push(name.to_owned()); }
            else if sample(name).is_some() { names.push(name.to_owned()); }
            else if name == SUMMARY && e.size <= MAX_BYTES { summary = true; }
            else if name.starts_with(WORKSPACES) { workspace.push(File { name: name.into(), size: e.size, x: e.x }); }
            else { fail!("Invalid backup entry path."); }
        }
        let list: Vec<&str> = names.iter().map(String::as_str).collect();
        if !list.contains(&"mall.db") || !summary { fail!("No database in backup."); }
        for n in list.iter().filter(|n| store(n).is_some()) {
            let to = within(&work.0, n);
            if let Some(d) = to.parent() { private_dirs(d)?; }
            write_out(&mut vault, n, &to, key.stop)?;
        }
        belongs(&self.verify(&work.0, &list)?, &list)?;
        let mut counts = json!({"projects": 0, "agents": 0, "tasks": 0, "memories": 0, "documents": 0, "workflows": 0, "pluginsRemoved": 0, "checksRemoved": 0});
        let mut projects: Vec<Project> = Vec::new();
        if list.contains(&HARNESS) {
            let db = Db::read_only(&within(&work.0, HARNESS))?;
            db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;")?;
            for (k, t) in [("agents", "agents"), ("tasks", "tasks"), ("memories", "memories"), ("documents", "library_documents"), ("workflows", "workflows"), ("pluginsRemoved", "plugins"), ("checksRemoved", "checks")] {
                if has_table(&db, t)? { counts[k] = db.int(&format!("SELECT COUNT(*) AS n FROM {t}"), &[])?.into(); }
            }
            for p in db.all("SELECT name,folder FROM projects ORDER BY created_at", &[])? { projects.push(Project { name: short(&p["name"], 200).into(), folder: p["folder"].as_str().unwrap_or("").into(), files: 0, bytes: 0 }); }
        }
        counts["projects"] = projects.len().into();
        // A folder has one spelling and is never also a file, or two entries would land in one place.
        let mut places: HashMap<String, (String, bool)> = HashMap::new();
        for f in &workspace {
            let (folder, parts) = workspace_parts(&f.name)?;
            let Some(p) = projects.iter_mut().find(|p| p.folder == folder) else { fail!("A file in this backup belongs to no project in it.") };
            p.files += 1;
            p.bytes += f.size;
            let mut at = folder.to_owned();
            for (i, part) in parts.iter().enumerate() {
                at = format!("{at}/{part}");
                let (key, file) = (fold(&at), i + 1 == parts.len());
                if places.get(&key).is_some_and(|b| b.1 || file || b.0 != at) { fail!("Invalid backup entry path."); }
                places.insert(key, (at.clone(), file));
            }
        }
        let Some(told) = js::parse(&String::from_utf8_lossy(&vault.extract(SUMMARY)?)) else { fail!("{DAMAGED}") };
        let said = |k: &str| Some(short(&vault.meta[k], 40)).filter(|s| !s.is_empty());
        let preview = json!({"made": said("made"), "app": said("app"), "sealed": vault.sealed, "world": short(&told["world"], 80), "counts": counts, "projects": projects.iter().map(Project::json).collect::<Vec<_>>(), "left": left_out(&told["left"]), "note": FILES_NOTE});
        Ok(Opened { vault, preview, names, workspace })
    }
    /// Checks the whole file and says what is in it, without writing anything that stays.
    pub fn inspect_world(&self, file: &Path, key: Key<'_>) -> Res<Value> { self.open_world(file, key).map(|o| o.preview) }
    /// The same, with the file still open for reading what it holds.
    pub(crate) fn look(&self, file: &Path, key: Key<'_>) -> Res<(Value, Vault)> { self.open_world(file, key).map(|o| (o.preview, o.vault)) }
    /// Builds a new profile from a backup file. `folder` must not exist.
    pub fn restore_world(&self, file: &Path, folder: &Path, key: Key<'_>) -> Res<PathBuf> {
        let Opened { mut vault, names, workspace, .. } = self.open_world(file, key)?;
        let stage = Stage::new(folder, self.clock.now())?;
        for n in &names {
            let to = within(&stage.dir, n);
            if let Some(d) = to.parent() { private_dirs(d)?; }
            write_out(&mut vault, n, &to, key.stop)?;
        }
        self.settle(&stage.dir, &names.iter().map(String::as_str).collect::<Vec<_>>())?;
        for f in workspace {
            let (project, parts) = workspace_parts(&f.name)?;
            let (last, folders) = parts.split_last().ok_or_else(|| Fail::new("Invalid backup entry path."))?;
            let mut dir = within(&stage.dir, WORKSPACES.trim_end_matches('/')).join(project);
            for p in folders {
                dir.push(p);
                if let Err(e) = files::make_private_dir(&dir) { if e.kind() != ErrorKind::AlreadyExists { return Err(plain::told(&e, "mkdir", &dir)); } }
                if !lstat(&dir)?.is_dir() { fail!("Invalid restore destination."); }
            }
            let to = dir.join(last);
            write_out(&mut vault, &f.name, &to, key.stop)?;
            if f.x { make_runnable(&to)?; }
        }
        stage.publish()
    }
}

fn go_on(stop: &dyn Fn() -> bool) -> Res<()> { if stop() { fail!("{}", vault::STOPPED) } Ok(()) }
fn has_table(db: &Db, name: &str) -> Res<bool> { Ok(db.get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", &[name.into()])?.is_some()) }
fn beside(file: &Path, end: &str) -> PathBuf { let mut s = file.as_os_str().to_owned(); s.push(end); s.into() }
fn mb(n: u64) -> String { format!("{} MB", n.div_ceil(1_048_576)) }
#[cfg(unix)]
fn one_disk(a: &Path, b: &Path) -> Res<bool> { use std::os::unix::fs::MetadataExt; Ok(fs::metadata(a)?.dev() == fs::metadata(b)?.dev()) }
/// Not known here, so the room for both is asked for.
#[cfg(not(unix))]
fn one_disk(_: &Path, _: &Path) -> Res<bool> { Ok(true) }
/// Copies one store as it is now, whatever its log still holds.
fn snapshot(mall: &Mall, name: &str, live: &Path, copy: &Path) -> Res<()> {
    if let Some(d) = copy.parent() { private_dirs(d)?; }
    let to = [Value::from(copy.to_string_lossy())];
    if name == "mall.db" { mall.db().run("VACUUM INTO ?", &to)?; }
    else {
        let db = Db::read_only(live)?;
        db.exec("PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500;")?;
        db.run("VACUUM INTO ?", &to)?;
    }
    #[cfg(unix)] fs::set_permissions(copy, std::os::unix::fs::PermissionsExt::from_mode(0o600))?;
    Ok(())
}
fn samples(mall: &Mall) -> Res<Vec<(String, String)>> {
    let mut out = Vec::new();
    for p in mall.projects()? {
        let id = p["id"].as_str().unwrap_or("");
        let s = mall.snapshot(id)?;
        out.push((format!("{id}/README.md"), s.readme));
        out.extend(s.docs.into_iter().map(|(name, text)| (format!("{id}/{name}"), text)));
    }
    Ok(out)
}
/// Every project has its README and every sample its project.
fn belongs(projects: &[String], names: &[&str]) -> Res<()> {
    for id in projects { if !names.contains(&format!("{id}/README.md").as_str()) { fail!("Backup sample is missing its README."); } }
    for n in names { if sample(n).is_some_and(|(id, _)| !projects.iter().any(|p| p == id)) { fail!("Backup sample belongs to another project."); } }
    Ok(())
}

/// A restore is built in a private folder beside its destination and renamed into place once it is
/// whole and disarmed, so a crash leaves nothing that could be opened and start work. The marker says
/// this code made the folder; only such a one is swept, once it is a day old.
struct Stage { dir: PathBuf, to: PathBuf }
impl Stage {
    fn new(folder: &Path, now: i64) -> Res<Self> {
        let to = resolve(folder)?;
        let (Some(up), Some(name)) = (to.parent(), to.file_name()) else { fail!("Invalid restore destination.") };
        let parent = root_checked(up)?;
        if parent.join(name) != to { fail!("Invalid restore destination."); }
        free(&to)?;
        sweep(&parent, now);
        let dir = parent.join(format!("{STAGING}{}", ids::hex(8)));
        files::make_private_dir(&dir).map_err(|e| plain::told(&e, "mkdir", &dir))?;
        let stage = Self { dir, to };
        private_file(&stage.dir.join(MARKER))?.write_all(MARK.as_bytes())?;
        Ok(stage)
    }
    fn publish(self) -> Res<PathBuf> {
        fs::remove_file(self.dir.join(MARKER))?;
        free(&self.to)?;
        // Windows refuses for a moment while a scanner still holds a file that was just written.
        for attempt in 0.. {
            match fs::rename(&self.dir, &self.to) {
                Ok(()) => break,
                Err(e) if attempt < 20 && matches!(e.kind(), ErrorKind::PermissionDenied | ErrorKind::ResourceBusy) => std::thread::sleep(Duration::from_millis(100)),
                Err(e) => return Err(plain::told(&e, "rename", &self.dir)),
            }
        }
        Ok(self.to.clone())
    }
}
/// Once it is published nothing of that name is left to remove.
impl Drop for Stage { fn drop(&mut self) { fs::remove_dir_all(&self.dir).ok(); } }
fn free(to: &Path) -> Res<()> { if exists(to)?.is_some() { fail!("EEXIST: choose a new folder. Nothing was overwritten.") } Ok(()) }
fn sweep(parent: &Path, now: i64) {
    let now = SystemTime::UNIX_EPOCH + Duration::from_millis(now.max(0) as u64);
    for e in fs::read_dir(parent).into_iter().flatten().flatten() {
        let name = e.file_name();
        if !name.to_str().and_then(|n| n.strip_prefix(STAGING)).is_some_and(|n| n.len() == 16 && n.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))) { continue; }
        let marker = e.path().join(MARKER);
        let Ok(m) = fs::symlink_metadata(&marker) else { continue };
        let old = m.modified().is_ok_and(|t| now.duration_since(t).is_ok_and(|d| d > STALE));
        let ours = e.file_type().is_ok_and(|t| t.is_dir()) && m.is_file() && m.len() == MARK.len() as u64;
        if ours && old && fs::read(&marker).is_ok_and(|b| b == MARK.as_bytes()) { fs::remove_dir_all(e.path()).ok(); }
    }
}

/// Git's own idea of a repository folder: `.git` in any case, its NTFS short name, and either with the
/// characters HFS+ ignores.
fn repo_folder(name: &str) -> bool {
    static REPO: LazyLock<Pattern> = LazyLock::new(|| Pattern::any_case(r"^(\.git|git~\d+)[. ]*(:.*)?$"));
    REPO.test(&name.chars().filter(|c| !matches!(c, '\u{200c}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{206a}'..='\u{206f}' | '\u{feff}')).collect::<String>())
}
/// A name a restore could not write on every system the app runs on.
fn unwritable(name: &str) -> bool {
    static DEVICE: LazyLock<Pattern> = LazyLock::new(|| Pattern::any_case(r"^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)\s*(\..*)?$"));
    DEVICE.test(name) || name.chars().any(|c| c < ' ' || c == '\u{7f}' || "<>:\"|?*\\".contains(c)) || name.ends_with(['.', ' '])
}
fn workspace_parts(name: &str) -> Res<(&str, Vec<&str>)> {
    let mut parts = name.strip_prefix(WORKSPACES).unwrap_or("").split('/');
    let folder = parts.next().unwrap_or("");
    let parts: Vec<&str> = parts.collect();
    if !is_folder(folder) || parts.is_empty() || parts.iter().any(|p| repo_folder(p) || unwritable(p)) { fail!("Invalid backup entry path."); }
    Ok((folder, parts))
}
/// Text for one line of a list, or nothing where there is none.
fn short(v: &Value, max: usize) -> String { js::cut(&v.as_str().unwrap_or("").replace(|c: char| c < ' ' || c == '\u{7f}', " "), max) }
/// The backup's own note of what it left out, kept only in the shapes this file writes.
fn left_out(v: &Value) -> Value {
    let count = |v: &Value| js::safe_int(v).filter(|n| *n >= 0).unwrap_or(0);
    let list = |k: &str, size: bool| v[k].as_array().map_or(&[][..], |l| l).iter().take(1000).map(|r| {
        let mut m = Map::new();
        m.insert("project".into(), short(&r["project"], 200).into());
        m.insert("path".into(), short(&r["path"], 400).into());
        if size { m.insert("size".into(), count(&r["size"]).into()); }
        Value::Object(m)
    }).collect::<Vec<_>>();
    let mut named = list("named", false);
    named.truncate(NAMED);
    json!({"links": count(&v["links"]), "repositories": count(&v["repositories"]), "names": count(&v["names"]), "named": named, "tooBig": list("tooBig", true), "changed": list("changed", false), "unreadable": list("unreadable", false)})
}

struct Project { name: Value, folder: String, files: u64, bytes: u64 }
impl Project { fn json(&self) -> Value { json!({"name": self.name, "folder": self.folder, "files": self.files, "bytes": self.bytes}) } }
#[derive(Default)]
struct Left { links: u64, repositories: u64, names: u64, named: Vec<Value>, too_big: Vec<Value>, changed: Vec<Value>, unreadable: Vec<Value> }
impl Left {
    fn json(&self) -> Value { json!({"links": self.links, "repositories": self.repositories, "names": self.names, "named": self.named, "tooBig": self.too_big, "changed": self.changed, "unreadable": self.unreadable}) }
    /// Gone or replaced is "changed"; refused or locked is "unreadable". Anything else stops the backup.
    fn skipped(&mut self, e: &io::Error, call: &str, abs: &Path, project: &Value, at: &str) -> Res<()> {
        let place = json!({"project": project, "path": at});
        if gone(e) { self.changed.push(place) } else if refused(e) { self.unreadable.push(place) } else { return Err(plain::told(e, call, abs)); }
        Ok(())
    }
    fn name(&mut self, project: &Value, at: &str) {
        self.names += 1;
        if self.named.len() < NAMED { self.named.push(json!({"project": project, "path": short(&at.into(), 400)})); }
    }
}
/// The last is a link where a file or folder was; the standard library has no word for it yet.
fn gone(e: &io::Error) -> bool { matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) || (cfg!(unix) && matches!(e.raw_os_error(), Some(40 | 62))) }
fn refused(e: &io::Error) -> bool { matches!(e.kind(), ErrorKind::PermissionDenied | ErrorKind::ResourceBusy) }

/// A project's file as it was found: `into` is the place of its project in the list.
struct Found { abs: PathBuf, name: String, path: String, project: Value, into: usize, size: u64 }
/// The files of one project that can be backed up, in a fixed order, and a count of what cannot.
struct Walk<'a> { prefix: String, project: &'a Value, into: usize, per_file: u64, left: &'a mut Left, found: &'a mut Vec<Found> }
impl Walk<'_> {
    fn top(&mut self, top: &Path) -> Res<()> {
        match fs::symlink_metadata(top) {
            Err(e) if files::missing(&e) => Ok(()),
            Err(e) => self.left.skipped(&e, "lstat", top, self.project, "."),
            Ok(m) if m.is_dir() => self.visit(top, ""),
            Ok(_) => { self.left.links += 1; Ok(()) }
        }
    }
    fn visit(&mut self, dir: &Path, rel: &str) -> Res<()> {
        let listed = files::real(dir).and_then(|real| if real == dir { fs::read_dir(dir)?.map(|e| Ok(e?.file_name().to_string_lossy().into_owned())).collect::<io::Result<Vec<_>>>().map(Some) } else { Ok(None) });
        let mut names = match listed { Ok(Some(l)) => l, Ok(None) => { self.left.links += 1; return Ok(()); } Err(e) => return self.left.skipped(&e, "scandir", dir, self.project, if rel.is_empty() { "." } else { rel }) };
        names.sort_by(|a, b| js::cmp(a, b));
        let mut seen = HashSet::new();
        for name in names {
            if repo_folder(&name) { self.left.repositories += 1; continue; }
            let (at, abs) = (if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") }, dir.join(&name));
            if unwritable(&name) || seen.contains(&fold(&name)) || !valid_name(&format!("{}{at}", self.prefix)) { self.left.name(self.project, &at); continue; }
            let m = match fs::symlink_metadata(&abs) {
                Ok(m) => m,
                // A name that is not valid text cannot be opened again by the name it was listed under.
                Err(e) if files::missing(&e) && name.contains('\u{fffd}') => { self.left.name(self.project, &at); continue; }
                Err(e) => { self.left.skipped(&e, "lstat", &abs, self.project, &at)?; continue; }
            };
            seen.insert(fold(&name));
            if m.is_dir() { self.visit(&abs, &at)?; }
            else if !m.is_file() || files::links(&m) != 1 { self.left.links += 1; }
            else if m.len() > self.per_file { self.left.too_big.push(json!({"project": self.project, "path": at, "size": m.len()})); }
            else { self.found.push(Found { abs, name: format!("{}{at}", self.prefix), path: at, project: self.project.clone(), into: self.into, size: m.len() }); }
        }
        Ok(())
    }
}

/// At the existing, validated primary destination, after database staging and before writing.
/// A test/caller-supplied observed counter takes precedence, including a real zero.
fn backup_free(parent: &Path, supplied: Option<u64>) -> Res<Option<u64>> {
    if supplied.is_some() { return Ok(supplied); }
    let space = DiskSpace::measure(parent).map(|d| d.free);
    if cfg!(any(target_os = "linux", target_os = "macos")) && space.is_none() {
        fail!("The backup destination did not report available space. No backup was made.");
    }
    Ok(space)
}
struct Room { need: u64, staging: u64, limit: u64, free: Option<u64> }
impl Room {
    fn fits(&self) -> Res<()> {
        if self.need > self.limit { fail!("This backup needs about {}, and a backup may be at most {}.", mb(self.need), mb(self.limit)); }
        let Some(free) = self.free.filter(|f| self.need + self.staging > *f) else { return Ok(()) };
        fail!("This backup needs about {}{}, and that disk has {} free for it ({} is always left free). Free some room or choose another disk.", mb(self.need + self.staging), if self.staging > 0 { " with its temporary copy" } else { "" }, mb(free), mb(SPARE))
    }
}
enum From { Copy(PathBuf), Text(String) }
struct Ready { name: String, size: u64, from: From }
enum Copied { Whole { size: u64, x: bool, from: Box<dyn Read> }, TooBig(u64), Unreadable, Changed }
/// The entries of a backup, each made when its turn comes. The last says what happened to every file.
struct Feed<'a> {
    ready: std::vec::IntoIter<Ready>, found: std::vec::IntoIter<Found>, stage: PathBuf, room: Room, shared: bool, per_file: u64, after_read: Option<&'a dyn Fn(&Path)>, stop: &'a dyn Fn() -> bool,
    total: &'a Cell<u64>, label: &'a str, projects: Vec<Project>, left: Left, count: usize, over: bool,
}
impl Feed<'_> {
    /// One unchanging copy, in memory if small and in `stage` if not. A file that changes while it is
    /// read is read once more, and then given up.
    fn steady(&mut self, file: &Path) -> Res<Copied> {
        for _ in 0..2 {
            match self.attempt(file) {
                Ok(Some(done)) => return Ok(done),
                Ok(None) => {}
                Err(Tried::Io(e)) if refused(&e) => return Ok(Copied::Unreadable),
                Err(Tried::Io(e)) if gone(&e) => {}
                Err(Tried::Io(e)) => return Err(plain::told(&e, "read", file)),
                Err(Tried::Other(e)) => return Err(e),
            }
        }
        Ok(Copied::Changed)
    }
    fn attempt(&mut self, file: &Path) -> Result<Option<Copied>, Tried> {
        let dir = file.parent().unwrap_or(file);
        if files::real(dir)? != dir { return Ok(Some(Copied::Changed)); }
        let mut f = plain::try_open(OpenOptions::new().read(true), file)?;
        let before = f.metadata()?;
        if !before.is_file() || files::links(&before) != 1 { return Ok(Some(Copied::Changed)); }
        let size = before.len();
        if size > self.per_file { return Ok(Some(Copied::TooBig(size))); }
        let small = size <= BUFFERED;
        if !small && self.shared && size > self.room.staging { self.room.staging = size; self.room.fits()?; }
        let mut out = if small { None } else { fs::remove_file(&self.stage).ok(); Some(private_file(&self.stage)?) };
        let (mut buffer, mut got) = (vec![0; if small { size as usize } else { 1_048_576 }], 0);
        while got < size {
            go_on(self.stop)?;
            let from = if small { got as usize } else { 0 };
            let end = buffer.len().min(from + (size - got) as usize);
            let n = match f.read(&mut buffer[from..end]) { Err(e) if e.kind() == ErrorKind::Interrupted => continue, n => n? };
            if n == 0 { break; }
            if let Some(o) = &mut out { o.write_all(&buffer[..n]).map_err(Fail::from)?; }
            got += n as u64;
        }
        if let Some(hear) = self.after_read { hear(file); }
        let after = f.metadata()?;
        if got != size || after.len() != size || times(&after) != times(&before) { return Ok(None); }
        let from: Box<dyn Read> = if small { Box::new(io::Cursor::new(buffer)) } else { Box::new(fs::File::open(&self.stage).map_err(Fail::from)?) };
        Ok(Some(Copied::Whole { size, x: runnable(&before), from }))
    }
    fn one(&mut self) -> Res<Option<Entry>> {
        if let Some(r) = self.ready.next() {
            self.count += 1;
            let from: Box<dyn Read> = match r.from { From::Copy(p) => Box::new(fs::File::open(p)?), From::Text(t) => Box::new(io::Cursor::new(t.into_bytes())) };
            return Ok(Some(Entry { name: r.name, size: r.size, x: false, from }));
        }
        while let Some(f) = self.found.next() {
            go_on(self.stop)?;
            fs::remove_file(&self.stage).ok();
            let place = json!({"project": f.project, "path": f.path});
            match self.steady(&f.abs)? {
                // A file may have grown since it was measured: the room has to be checked again.
                Copied::Whole { size, x, from } => {
                    self.room.need = self.room.need + size - f.size;
                    self.total.set(self.total.get() + size - f.size);
                    self.room.fits()?;
                    let p = &mut self.projects[f.into];
                    p.files += 1;
                    p.bytes += size;
                    self.count += 1;
                    return Ok(Some(Entry { name: f.name, size, x, from }));
                }
                Copied::Changed => self.left.changed.push(place),
                Copied::Unreadable => self.left.unreadable.push(place),
                Copied::TooBig(size) => { let mut place = place; place["size"] = size.into(); self.left.too_big.push(place); }
            }
            self.total.set(self.total.get() - f.size);
        }
        if std::mem::replace(&mut self.over, true) { return Ok(None); }
        let told = json!({"world": js::cut(self.label, 80), "projects": self.projects.iter().map(Project::json).collect::<Vec<_>>(), "left": self.left.json()});
        Ok(Some(Entry::bytes(SUMMARY, js::stringify(&told).into_bytes())))
    }
}
impl Iterator for Feed<'_> { type Item = Res<Entry>; fn next(&mut self) -> Option<Self::Item> { self.one().transpose() } }
/// A failure of the file being read, which may only mean it is left out, or of anything else.
enum Tried { Io(io::Error), Other(Fail) }
impl std::convert::From<io::Error> for Tried { fn from(e: io::Error) -> Self { Self::Io(e) } }
impl std::convert::From<Fail> for Tried { fn from(e: Fail) -> Self { Self::Other(e) } }
#[cfg(unix)]
fn times(m: &fs::Metadata) -> (i64, i64, i64, i64) { use std::os::unix::fs::MetadataExt; (m.mtime(), m.mtime_nsec(), m.ctime(), m.ctime_nsec()) }
#[cfg(not(unix))]
fn times(m: &fs::Metadata) -> Option<SystemTime> { m.modified().ok() }
#[cfg(unix)]
fn runnable(m: &fs::Metadata) -> bool { std::os::unix::fs::PermissionsExt::mode(&m.permissions()) & 0o100 != 0 }
#[cfg(not(unix))]
fn runnable(_: &fs::Metadata) -> bool { false }


#[cfg(test)]
mod space_tests {
    use super::*;
    #[test]
    fn the_backup_preflight_asks_its_destination_and_keeps_a_zero() {
        let work = Work::new("backup-space-test").expect("temporary directory");
        assert_eq!(backup_free(&work.0, Some(0)).unwrap(), Some(0));
        let missing = work.0.join("not-present");
        if cfg!(any(target_os = "linux", target_os = "macos")) {
            assert!(backup_free(&work.0, None).unwrap().is_some());
            assert!(backup_free(&missing, None).unwrap_err().0.contains("did not report available space"));
        } else {
            assert_eq!(backup_free(&work.0, None).unwrap(), None);
        }
        assert!(!missing.exists());
        assert!(Room { need: 1, staging: 0, limit: LIMIT, free: Some(0) }.fits().is_err());
        assert!(Room { need: 12, staging: 3, limit: LIMIT, free: Some(14) }.fits().is_err());
        assert!(Room { need: 12, staging: 3, limit: LIMIT, free: Some(15) }.fits().is_ok());
    }
}
