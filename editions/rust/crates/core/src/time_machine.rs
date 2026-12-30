//! Time Machine (src/core/time-machine.js): the copies of a world that this app makes and keeps, their
//! settings, what rotation removes, and bringing a project's files back out of one. The backup file
//! itself is `backup` and `vault`.
//!
//! Projects belong to the harness, which this crate does not know, so whoever has one gives them as
//! `Projects`. The backup's own agent records are handed over as a private copy (`with_store`): taking
//! memories in from there is the harness's import. Not here: listing and bringing back workflows, whose
//! module this edition does not have yet.
use crate::backup::{make_runnable, private_dirs, private_file, write_out, Backups, Export, Key, Work, HARNESS, WORKSPACES};
use crate::mall::Mall;
use crate::vault::{fold, peek_vault, plain_letters, Held, Vault, CHANGED, DEFAULT_LIMIT};
use liminal_base::clock::{from_iso, iso};
use liminal_base::{fail, files, ids, js, json, plain, secrets, Clock, Fail, Map, Res, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

pub const NOTE: &str = "Time Machine keeps copies of this world, made by this app. It does not hold the operating system, other programs, other worlds or Git history, and it cannot bring those back.";
const EXT: &str = ".liminalbackup";
pub const SETTINGS: &str = "time-machine.json";
const INDEX: &str = "index.json";
pub const RECORD: &str = "backups.json";
const DAY: f64 = 86_400_000.0;
const NEWEST: usize = 7;
const WEEKS: f64 = 56.0 * DAY;
const MONTHS: f64 = 365.0 * DAY;
const LIMIT: u64 = 256 * 1024;
const HISTORY: usize = 200;
const NAMES: usize = 200;
const LIST: usize = 2000;
pub const TEXT_MAX: u64 = 200 * 1024;
const GB: f64 = 1_073_741_824.0;
const BUSY: &str = "An agent’s task of this project is running. Wait for it to end or stop it, then bring the files back.";
type Row = Map<String, Value>;

/// One kept copy. `made` is not a number where its name holds no real date.
#[derive(Clone, Debug)]
pub struct Kept { pub file: String, pub bytes: f64, pub made: f64, pub label: String, pub sealed: Option<bool>, pub pinned: bool, pub checked: Value }
impl Kept { pub fn json(&self) -> Value { json!({"file": self.file, "bytes": js::num(self.bytes), "made": js::num(self.made), "label": self.label, "sealed": self.sealed, "pinned": self.pinned, "checked": self.checked}) } }

/// Which copies go, and why. Automatic ones: all but the newest 7, then one a week for 8 weeks, then one
/// a month for 12 months. A labelled or pinned one is never taken by this. Over the size limit the oldest
/// unpinned goes first; the newest one never goes.
pub fn plan(list: &[Kept], now: f64, limit: f64) -> Vec<(String, &'static str)> {
    let mut sorted: Vec<&Kept> = list.iter().collect();
    js::sort(&mut sorted, |a, b| b.made.partial_cmp(&a.made).unwrap_or(std::cmp::Ordering::Equal));
    let (mut gone, mut seen): (Vec<(String, &'static str)>, _) = (Vec::new(), HashSet::new());
    for (i, b) in sorted.iter().filter(|b| b.label.is_empty() && !b.pinned).enumerate() {
        let age = now - b.made;
        let slot = if age < WEEKS { Some(format!("w{}", ((b.made / DAY + 3.0) / 7.0).floor())) } // weeks start on Monday
            else if age < WEEKS + MONTHS { Some(format!("m{}", js::head(&iso(b.made as i64), 7))) } else { None };
        match slot { Some(s) => if !seen.insert(s) && i >= NEWEST { gone.push((b.file.clone(), "rotation")); }, None => if i >= NEWEST { gone.push((b.file.clone(), "rotation")); } }
    }
    let left = |gone: &[(String, &str)], b: &Kept| !gone.iter().any(|g| g.0 == b.file);
    let mut total: f64 = sorted.iter().filter(|b| left(&gone, b)).map(|b| b.bytes).sum();
    for b in sorted.iter().skip(1).rev() {
        if total <= limit { break; }
        if b.pinned || !left(&gone, b) { continue; }
        gone.push((b.file.clone(), "limit"));
        total -= b.bytes;
    }
    gone
}
/// Whether the schedule asks for a copy now: once, however many days were missed.
pub fn due(every: &str, last: Option<f64>, now: f64) -> bool {
    let period = match every { "day" => DAY, "week" => 7.0 * DAY, _ => return false };
    !last.is_some_and(f64::is_finite) || last.is_some_and(|l| now - l >= period || l > now)
}

fn is_world(id: &str) -> bool { id == "default" || (id.len() == 36 && id.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c) || c == b'-')) }
/// The time in a copy's name and the label after it, or None for a file of another name.
fn named(file: &str) -> Option<(f64, &str)> {
    let stem = file.strip_suffix(EXT)?;
    let (at, label) = (stem.get(..24)?, stem.get(24..)?);
    let shape = at.bytes().zip(*b"dddd-dd-ddTdd-dd-dd-dddZ").all(|(c, s)| if s == b'd' { c.is_ascii_digit() } else { c == s });
    let tail = label.is_empty() || (label.starts_with('-') && (2..=41).contains(&label.len()) && label.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-'));
    if !shape || !tail { return None; }
    let n = |from: usize, to: usize| at[from..to].parse::<f64>().unwrap_or(f64::NAN);
    let (day, h, m, s, ms) = (n(8, 10), n(11, 13), n(14, 16), n(17, 19), n(20, 23));
    // `Date.parse` takes the 31st of any month for as many days after its first.
    let real = (1.0..=31.0).contains(&day) && ((h < 24.0 && m < 60.0 && s < 60.0) || (h == 24.0 && m + s + ms == 0.0));
    let first = from_iso(&format!("{}-01T00:00:00.000Z", &at[..7])).filter(|_| real).map_or(f64::NAN, |t| t as f64);
    Some((first + (day - 1.0) * DAY + ((h * 60.0 + m) * 60.0 + s) * 1000.0 + ms, label))
}
fn stamp(at: i64) -> String { iso(at).replace([':', '.'], "-") }
fn slug(label: &str) -> String {
    let mut out = String::new();
    for c in label.chars() { if c.is_ascii_alphanumeric() || c == '_' { out.push(c) } else if !out.ends_with('-') { out.push('-') } }
    js::head(out.trim_matches('-'), 40).to_owned()
}
fn clean_label(label: &str) -> String { js::cut(js::trim(&label.replace(|c: char| c < ' ' || c == '\u{7f}', " ")), 60) }

/// What a file this keeps holds: nothing, a value, or something that is not to be written over.
enum Read1 { None, Value(Value), Damaged }
fn read_json(file: &Path) -> Res<Read1> {
    let m = match fs::symlink_metadata(file) { Ok(m) => m, Err(e) if files::missing(&e) => return Ok(Read1::None), Err(e) => return Err(plain::told(&e, "lstat", file)) };
    if !m.is_file() || m.len() > LIMIT { return Ok(Read1::Damaged); }
    Ok(match files::read_lossy(file).ok().and_then(|t| js::parse(&t)) { Some(Value::Null) => Read1::None, Some(v) => Read1::Value(v), None => Read1::Damaged })
}
fn write_json(file: &Path, v: &Value) -> Res<()> {
    let mut tmp = file.as_os_str().to_owned();
    tmp.push(format!(".{}.tmp", ids::hex(6)));
    let tmp = Gone(tmp.into());
    private_file(&tmp.0)?.write_all(format!("{}\n", js::stringify(v)).as_bytes())?;
    fs::rename(&tmp.0, file).map_err(|e| plain::told(&e, "rename", &tmp.0))
}
/// A file of a passing name, removed whatever happens. Once it was renamed there is none.
struct Gone(PathBuf);
impl Drop for Gone { fn drop(&mut self) { fs::remove_file(&self.0).ok(); } }

fn settings_hold(s: &Value) -> bool {
    let one = |k: &str, of: &[&str]| s[k].as_str().is_some_and(|v| of.contains(&v));
    let second = match s.get("second") { Some(Value::Null) => true, Some(Value::String(p)) => Path::new(p).is_absolute() && js::len(p) <= 1000, _ => false };
    let runs = match s.get("lastRun") { Some(Value::Object(m)) => m.iter().all(|(k, v)| is_world(k) && js::safe_int(v).is_some()), Some(Value::Array(a)) => a.is_empty(), _ => false };
    s["version"].as_f64() == Some(1.0) && one("every", &["off", "day", "week"]) && one("unsealed", &["open", "skip"]) && js::safe_int(&s["limitGB"]).is_some_and(|n| (1..=10_000).contains(&n)) && second && runs
}
fn index_holds(x: &Value) -> bool {
    let files = match x.get("files") { Some(Value::Object(m)) => m.iter().all(|(k, v)| named(k).is_some() && v["label"].as_str().is_some_and(|l| js::len(l) <= 60)), _ => false };
    x["version"].as_f64() == Some(1.0) && files && x["history"].as_array().is_some_and(|h| h.iter().all(|h| js::safe_int(&h["at"]).is_some() && h["line"].is_string()))
}
fn hash_file(file: &Path) -> Res<String> {
    let mut f = plain::open(OpenOptions::new().read(true), file)?;
    let (mut hash, mut piece) = (Sha256::new(), vec![0; 1 << 20]);
    loop { match f.read(&mut piece) { Ok(0) => break, Ok(n) => hash.update(&piece[..n]), Err(e) if e.kind() == ErrorKind::Interrupted => {} Err(e) => return Err(plain::told(&e, "read", file)) } }
    Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
}
/// The code of a file system failure, or else its words.
fn code(e: &Fail) -> String { e.0.split_once(": ").map(|c| c.0).filter(|c| c.len() > 2 && c.starts_with('E') && c.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())).unwrap_or(&e.0).to_owned() }

/// What a copy is made of: whose world, what to call it, and whether to seal it.
pub struct Make<'a> {
    pub mall: &'a Mall, pub world: &'a str, pub world_name: &'a str, pub label: &'a str, pub passphrase: Option<&'a str>, pub free: Option<u64>, pub stop: &'a dyn Fn() -> bool, pub on_progress: Option<&'a mut dyn FnMut(u64, u64)>,
    /// Heard when only the second copy is left to make: there is nothing more to stop.
    pub on_second: Option<&'a mut dyn FnMut()>,
    /// Copies in use just now: rotation passes them over like pinned ones.
    pub keep: &'a [String],
}
pub struct TimeMachine<'a> { profile: PathBuf, clock: Clock, backups: &'a Backups<'a>, bytes_per_gb: f64 }
impl<'a> TimeMachine<'a> {
    pub fn new(profile: &Path, clock: Clock, backups: &'a Backups<'a>) -> Self { Self { profile: profile.into(), clock, backups, bytes_per_gb: GB } }
    /// A smaller "gigabyte", for tests of the limit.
    pub fn with_gb(mut self, bytes: f64) -> Self { self.bytes_per_gb = bytes; self }
    pub fn settings(&self) -> Res<Value> {
        let own = json!({"every": "off", "unsealed": "open", "limitGB": 10, "second": null, "lastRun": {}});
        let (mut s, damaged) = match read_json(&self.profile.join(SETTINGS))? {
            Read1::None => (own, false),
            Read1::Value(v) if settings_hold(&v) => (v, false),
            Read1::Value(v) if !js::truthy(&v) => (json!({}), false),
            _ => (own, true),
        };
        if let Some(m) = s.as_object_mut() { m.shift_remove("version"); m.insert("damaged".into(), damaged.into()); }
        Ok(s)
    }
    pub fn save_settings(&self, change: &Row) -> Res<Value> {
        let have = self.settings()?;
        if have["damaged"] == true { fail!("The Time Machine settings file is damaged and is left as it is. Move it aside to choose again."); }
        let mut next = Row::new();
        next.insert("version".into(), 1.into());
        next.extend(have.as_object().into_iter().flatten().filter(|(k, _)| *k != "damaged").chain(change).map(|(k, v)| (k.clone(), v.clone())));
        let next = Value::Object(next);
        if !settings_hold(&next) { fail!("Choose from the settings offered."); }
        fs::create_dir_all(&self.profile)?;
        write_json(&self.profile.join(SETTINGS), &next)?;
        Ok(next)
    }
    pub fn folder(&self, world: &str) -> Res<PathBuf> { if is_world(world) { Ok(self.profile.join("snapshots").join(world)) } else { fail!("Unknown world.") } }
    fn ensure(&self, world: &str) -> Res<PathBuf> { let dir = self.folder(world)?; private_dirs(&dir)?; Ok(files::real(&dir)?) }
    /// The notes about the copies: `{version, files, history}`, with `damaged` where they cannot be read.
    pub fn index(&self, world: &str) -> Res<Value> {
        Ok(match read_json(&self.folder(world)?.join(INDEX))? {
            Read1::None => json!({"version": 1, "files": {}, "history": []}),
            Read1::Value(v) if index_holds(&v) => v,
            _ => json!({"version": 1, "files": {}, "history": [], "damaged": true}),
        })
    }
    /// A damaged list of notes is never written over: then nothing changes, and the answer is false.
    fn change(&self, world: &str, line: Option<String>, change: impl FnOnce(&mut Row)) -> Res<bool> {
        let mut x = self.index(world)?;
        if x["damaged"] == true { return Ok(false); }
        if let Some(m) = x["files"].as_object_mut() { change(m); }
        if let Some(h) = x["history"].as_array_mut() {
            if let Some(line) = line { h.push(json!({"at": self.clock.now(), "line": line})); }
            h.drain(..h.len().saturating_sub(HISTORY));
        }
        write_json(&self.ensure(world)?.join(INDEX), &x)?;
        Ok(true)
    }
    pub fn note(&self, world: &str, line: &str) -> Res<bool> { self.change(world, Some(line.into()), |_| ()) }
    /// The copies of a world, the newest first.
    pub fn list(&self, world: &str) -> Res<Vec<Kept>> {
        let dir = self.folder(world)?;
        let found = match fs::read_dir(&dir) { Ok(l) => l, Err(e) if files::missing(&e) => return Ok(Vec::new()), Err(e) => return Err(plain::told(&e, "scandir", &dir)) };
        let (x, mut out) = (self.index(world)?, Vec::new());
        for e in found {
            let file = e?.file_name().to_string_lossy().into_owned();
            let Some((made, tail)) = named(&file) else { continue };
            let m = fs::symlink_metadata(dir.join(&file))?;
            if !m.is_file() { continue; }
            let kept = &x["files"][&file];
            let label = kept["label"].as_str().map_or_else(|| tail.get(1..).unwrap_or("").replace('-', " "), str::to_owned);
            out.push(Kept { bytes: m.len() as f64, made, label, sealed: kept["sealed"].as_bool(), pinned: kept["pinned"] == true, checked: kept["checked"].clone(), file });
        }
        js::sort(&mut out, |a, b| b.made.partial_cmp(&a.made).unwrap_or(std::cmp::Ordering::Equal));
        Ok(out)
    }
    /// The path of a listed copy. The name is looked up, so no path of anyone's making is ever opened.
    pub fn path_of(&self, world: &str, file: &str) -> Res<PathBuf> {
        if !self.list(world)?.iter().any(|b| b.file == file) { fail!("That backup is not there any more."); }
        Ok(self.folder(world)?.join(file))
    }
    pub fn rotate(&self, world: &str, keep: &[String]) -> Res<Vec<(String, &'static str)>> {
        if self.index(world)?["damaged"] == true { return Ok(Vec::new()); } // the pins cannot be read, so nothing is removed
        let gb = self.settings()?["limitGB"].as_f64().unwrap_or(f64::NAN);
        let mut have = self.list(world)?;
        for b in &mut have { b.pinned |= keep.contains(&b.file); }
        let gone = plan(&have, self.clock.now() as f64, gb * self.bytes_per_gb);
        for (file, why) in &gone {
            match fs::remove_file(self.folder(world)?.join(file)) { Err(e) if !files::missing(&e) => return Err(e.into()), _ => {} }
            let why = if *why == "limit" { format!("over the {gb} GB limit") } else { "rotation".into() };
            self.change(world, Some(format!("Removed {file} ({why}).")), |x| { x.shift_remove(file); })?;
        }
        Ok(gone)
    }
    /// The second copy is written under a passing name and read back. The first is never touched.
    fn copy_second(&self, world: &str, from: &Path, second: &Path) -> Value {
        let copy = || -> Res<()> {
            if !fs::metadata(second).map_err(|e| plain::told(&e, "stat", second))?.is_dir() { fail!("the second folder is not a folder"); }
            let dir = second.join(format!("liminal-{world}"));
            fs::create_dir_all(&dir).map_err(|e| plain::told(&e, "mkdir", &dir))?;
            let to = dir.join(from.file_name().unwrap_or_default());
            if to.exists() { fail!("a file of that name is already there"); }
            let mut tmp = to.as_os_str().to_owned();
            tmp.push(format!(".{}.partial", ids::hex(6)));
            let tmp = Gone(tmp.into());
            copy_new(from, &tmp.0)?;
            if hash_file(&tmp.0)? != hash_file(from)? { fail!("what was read back differs"); }
            fs::rename(&tmp.0, &to).map_err(|e| plain::told(&e, "rename", &tmp.0))
        };
        match copy() { Ok(()) => json!({"ok": true, "why": null}), Err(e) => { let c = code(&e); json!({"ok": false, "why": if c == "ENOENT" { "the second folder was not found".into() } else { c }}) } }
    }
    /// Makes a copy, reads it back, notes it, copies it to the second folder and rotates:
    /// `{file, bytes, files, left, second, removed}`.
    pub fn make(&self, how: Make<'_>) -> Res<Value> {
        let (dir, name) = (self.ensure(how.world)?, clean_label(how.label));
        let tail = slug(&name);
        let (mut at, end) = (self.clock.now(), if tail.is_empty() { EXT.to_owned() } else { format!("-{tail}{EXT}") });
        let mut file = stamp(at) + &end;
        while dir.join(&file).exists() { at += 1; file = stamp(at) + &end; }
        let pass = how.passphrase.filter(|p| !p.is_empty());
        let made = self.backups.export_world(how.mall, &dir.join(&file), Export { passphrase: pass, label: how.world_name, free: how.free, stop: how.stop, on_progress: how.on_progress, ..Export::default() })?;
        let now = self.clock.now();
        self.change(how.world, Some(format!("Made {file}.")), |x| { x.insert(file.clone(), json!({"label": name, "sealed": pass.is_some(), "pinned": false, "checked": {"at": now, "ok": true}})); })?;
        write_json(&self.profile.join(RECORD), &json!({"last": {"at": now, "file": file, "verified": true}}))?;
        let second = self.settings()?["second"].as_str().filter(|s| !s.is_empty()).map(PathBuf::from);
        let second = match second { None => Value::Null, Some(to) => { if let Some(hear) = how.on_second { hear(); } self.copy_second(how.world, &dir.join(&file), &to) } };
        if second["ok"] == false { self.note(how.world, &format!("The second copy of {file} failed: {}. The first copy is kept.", second["why"].as_str().unwrap_or("")))?; }
        let removed: Vec<String> = self.rotate(how.world, how.keep)?.into_iter().map(|r| r.0).collect();
        Ok(json!({"file": file, "bytes": made["bytes"], "files": made["files"], "left": made["left"], "second": second, "removed": removed}))
    }
    /// Reads a whole copy and notes how it was. A mistyped passphrase and a changed sealed file fail in
    /// the same way, so neither is held against the backup.
    pub fn check(&self, world: &str, file: &str, passphrase: Option<&str>) -> Res<Value> {
        let (target, pass) = (self.path_of(world, file)?, passphrase.filter(|p| !p.is_empty()));
        if let Some(p) = pass { plain_letters(p)?; }
        let result = match self.backups.inspect_world(&target, Key { passphrase: pass, ..Key::default() }) {
            Ok(_) => json!({"at": self.clock.now(), "ok": true}),
            Err(e) if pass.is_none() && e.0.starts_with("This backup is sealed.") => return Err(e),
            Err(e) if unsure(&e, pass) => return Ok(not_checked(self.clock.now())),
            Err(e) => json!({"at": self.clock.now(), "ok": false, "why": js::cut(&e.0, 200)}),
        };
        self.change(world, Some(format!("Checked {file}: {}.", if result["ok"] == true { "whole" } else { "failed" })), |x| note_on(x, file, &[("label", "".into()), ("pinned", false.into())], ("checked", result.clone())))?;
        Ok(result)
    }
    pub fn pin(&self, world: &str, file: &str, on: bool) -> Res<()> {
        self.path_of(world, file)?;
        if self.change(world, None, |x| note_on(x, file, &[("label", "".into())], ("pinned", on.into())))? { Ok(()) } else { fail!("The list of backups is damaged and is left as it is.") }
    }
    /// What the file says of itself: a claim, not yet checked.
    pub fn sealed(&self, world: &str, file: &str) -> Res<bool> { Ok(peek_vault(&self.path_of(world, file)?, DEFAULT_LIMIT)?["sealed"] == true) }
}
/// `{...first, ...what is there, key: value}`.
fn note_on(files: &mut Row, file: &str, first: &[(&str, Value)], (key, value): (&str, Value)) {
    let mut row: Row = first.iter().map(|(k, v)| ((*k).to_owned(), v.clone())).collect();
    if let Some(Value::Object(had)) = files.get(file) { row.extend(had.clone()); }
    row.insert(key.into(), value);
    files.insert(file.into(), row.into());
}
pub fn unsure(e: &Fail, passphrase: Option<&str>) -> bool { passphrase.is_some_and(|p| !p.is_empty()) && e.0 == CHANGED }
pub fn not_checked(at: i64) -> Value { json!({"at": at, "ok": null, "why": "The passphrase is wrong, or the file was changed. These two cannot be told apart, so nothing was recorded against the backup."}) }

/// A project of the harness, with its folder of files.
#[derive(Clone, Debug)]
pub struct Place { pub id: String, pub name: String, pub folder: String, pub workspace: PathBuf }
/// What this asks of a harness.
pub trait Projects {
    fn list(&self) -> Res<Vec<Place>>;
    fn create(&self, name: &str) -> Res<Place>;
    /// Whether one of its tasks runs now.
    fn busy(&self, id: &str) -> Res<bool>;
    /// The file tools' own check of a path in a workspace: where it is, with no link on the way.
    fn inside(&self, root: &Path, rel: &str) -> Res<PathBuf>;
}
fn same<'a>(here: &'a [Place], wanted: &Value) -> Option<&'a Place> { here.iter().find(|p| wanted["folder"] == p.folder).or_else(|| here.iter().find(|p| wanted["name"] == p.name)) }
/// A file of one project in a backup: its entry, and its path in the project.
struct Then { held: Held, rel: String }
fn files_of(v: &Vault, folder: &str) -> Vec<Then> { let prefix = format!("{WORKSPACES}{folder}/"); v.entries.iter().filter_map(|e| e.name.strip_prefix(&prefix).map(|r| Then { rel: r.into(), held: e.clone() })).collect() }
/// The files of a workspace as it is now, by the same rules as the file tools: links are not followed
/// and a Git folder is not part of it.
fn current(root: &Path) -> Res<HashMap<String, PathBuf>> {
    fn walk(dir: &Path, rel: &str, out: &mut HashMap<String, PathBuf>) -> Res<()> {
        let found = match fs::read_dir(dir) { Ok(l) => l, Err(e) if files::missing(&e) => return Ok(()), Err(e) => return Err(plain::told(&e, "scandir", dir)) };
        for e in found {
            let (e, name) = { let e = e?; let n = e.file_name().to_string_lossy().into_owned(); (e, n) };
            let low = name.to_ascii_lowercase();
            if low == ".git" || low.strip_prefix("git~").is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit())) { continue; }
            let (at, kind) = (if rel.is_empty() { name } else { format!("{rel}/{name}") }, e.file_type()?);
            if kind.is_dir() { walk(&e.path(), &at, out)?; } else if kind.is_file() { out.insert(at, e.path()); }
        }
        Ok(())
    }
    let mut out = HashMap::new();
    walk(root, "", &mut out)?;
    Ok(out)
}
fn counted(mut l: Vec<String>) -> Value { l.sort_by(|a, b| js::cmp(a, b)); let count = l.len(); l.truncate(NAMES); json!({"count": count, "names": l}) }
/// What stands at a destination now, asked of the disk itself: it knows which spellings are one name.
fn standing(p: &dyn Projects, root: &Path, rel: &str) -> Res<(PathBuf, Option<fs::Metadata>)> {
    let abs = p.inside(root, rel)?;
    match fs::symlink_metadata(&abs) { Ok(m) => Ok((abs, Some(m))), Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Ok((abs, None)), Err(e) => Err(plain::told(&e, "lstat", &abs)) }
}
/// Which file of the workspace each entry of the backup stands for, by its path there, and the names of
/// the workspace taken so. A disk that folds case or Unicode forms takes two spellings for one file.
struct Matched { at: HashMap<String, (PathBuf, fs::Metadata)>, taken: HashSet<String> }
fn matched(p: &dyn Projects, root: &Path, has: &HashMap<String, PathBuf>, entries: &[Then]) -> Matched {
    let mut spelled: HashMap<String, Vec<&String>> = HashMap::new();
    for n in has.keys() { spelled.entry(fold(n)).or_default().push(n); }
    let mut out = Matched { at: HashMap::new(), taken: HashSet::new() };
    for e in entries {
        let found = standing(p, root, &e.rel).ok().and_then(|(abs, m)| m.map(|m| (abs, m))); // a name the file tools refuse stands for none
        if has.contains_key(&e.rel) { out.taken.insert(e.rel.clone()); }
        else if found.is_some() { out.taken.extend(spelled.get(&fold(&e.rel)).into_iter().flatten().map(|n| (*n).clone())); }
        if let Some(f) = found { out.at.insert(e.rel.clone(), f); }
    }
    out
}
fn added(has: &HashMap<String, PathBuf>, now: &Matched) -> Value { counted(has.keys().filter(|n| !now.taken.contains(*n)).cloned().collect()) }
/// Text to show, with secrets masked, or nothing for what is no text or too long.
fn text_of(data: &[u8]) -> Option<String> { if data.len() as u64 > TEXT_MAX || data.contains(&0) { None } else { Some(secrets::redact(&String::from_utf8_lossy(data))) } }
fn copy_new(from: &Path, to: &Path) -> Res<()> {
    let mut out = private_file(to)?;
    std::io::copy(&mut plain::open(OpenOptions::new().read(true), from)?, &mut out).map_err(|e| plain::told(&e, "copyfile", to))?;
    Ok(())
}
fn project_in<'v>(preview: &'v Value, folder: &str) -> Option<&'v Value> { preview["projects"].as_array()?.iter().find(|p| p["folder"] == folder) }

/// What a safety backup is called and how it opens.
pub struct Safety { pub file: String, pub path: PathBuf, pub passphrase: Option<String> }
/// What to bring back: a project's folder in the backup, one file of it or all, into the same project or a new one.
#[derive(Clone, Copy)]
pub struct Bring<'a> { pub folder: &'a str, pub rel: Option<&'a str>, pub as_new: bool }

impl Backups<'_> {
    /// The preview of a backup, and for each project what was added, changed and lost here since.
    pub fn look_inside(&self, file: &Path, key: Key<'_>, harness: Option<&dyn Projects>) -> Res<Value> {
        let (mut preview, vault) = self.look(file, key)?;
        let here = harness.map(Projects::list).transpose()?.unwrap_or_default();
        for p in preview["projects"].as_array_mut().into_iter().flatten() {
            let (then, place) = (files_of(&vault, p["folder"].as_str().unwrap_or("")), same(&here, p));
            let (has, now) = match (harness, place) { (Some(h), Some(x)) => { let has = current(&x.workspace)?; let now = matched(h, &files::real(&x.workspace)?, &has, &then); (has, now) } _ => (HashMap::new(), Matched { at: HashMap::new(), taken: HashSet::new() }) };
            let (mut changed, mut gone) = (Vec::new(), Vec::new());
            for e in &then {
                match now.at.get(&e.rel).filter(|f| f.1.is_file()) { None => gone.push(e.rel.clone()), Some(f) => if hash_file(&f.0)? != e.held.sha256 { changed.push(e.rel.clone()); } }
            }
            p["here"] = json!(place.map(|x| &x.name));
            p["list"] = then.iter().take(LIST).map(|e| json!({"path": e.rel, "size": e.held.size})).collect::<Vec<_>>().into();
            p["added"] = added(&has, &now);
            p["changed"] = counted(changed);
            p["gone"] = counted(gone);
        }
        Ok(preview)
    }
    /// One file then and now: `{path, project, state, then, now}`.
    pub fn compare_file(&self, file: &Path, key: Key<'_>, harness: &dyn Projects, folder: &str, rel: &str) -> Res<Value> {
        let (preview, mut vault) = self.look(file, key)?;
        let project = project_in(&preview, folder);
        let Some((p, e)) = project.zip(files_of(&vault, folder).into_iter().find(|e| e.rel == rel)) else { fail!("That file is not in this backup.") };
        let then = if e.held.size > TEXT_MAX { None } else { text_of(&vault.extract(&e.held.name)?) };
        let (mut now, mut state) = (None, "gone");
        if let Some(here) = same(&harness.list()?, p) {
            let abs = harness.inside(&files::real(&here.workspace)?, rel)?;
            match fs::symlink_metadata(&abs) {
                Ok(m) if m.is_file() => {
                    state = if hash_file(&abs)? == e.held.sha256 { "same" } else { "changed" };
                    if m.len() <= TEXT_MAX { now = text_of(&fs::read(&abs)?); }
                }
                Err(e) if !files::missing(&e) => return Err(plain::told(&e, "lstat", &abs)),
                _ => {}
            }
        }
        Ok(json!({"path": rel, "project": p["name"], "state": state, "then": then, "now": now}))
    }
    /// Brings a project's files, or one of them, back. Only files that differ are written, and files that
    /// are not in the backup are kept. No file is replaced unless its content, as the disk has it just
    /// before the write, is in a backup made by `safety(name)` and read back. Whoever calls this keeps the
    /// project's tasks from starting until it returns.
    pub fn restore_files(&self, file: &Path, key: Key<'_>, harness: &dyn Projects, what: Bring<'_>, safety: &mut dyn FnMut(&str) -> Res<Safety>) -> Res<Value> {
        let (preview, mut vault) = self.look(file, key)?;
        let stage = Work::new("bring-back")?;
        let Some(p) = project_in(&preview, what.folder) else { fail!("That project is not in this backup.") };
        let all = files_of(&vault, what.folder);
        let wanted = |e: &&Then| what.rel.is_none_or(|r| e.rel == r);
        if what.rel.is_some() && !all.iter().any(|e| wanted(&e)) { fail!("That file is not in this backup."); }
        let name = p["name"].as_str().unwrap_or("");
        let target = if what.as_new { None } else { same(&harness.list()?, p).cloned() };
        if !what.as_new && target.is_none() { fail!("There is no project like “{name}” here any more. Bring its files into a new project instead."); }
        if let Some(t) = &target { if harness.busy(&t.id)? { fail!("{BUSY}"); } }
        let (has, now) = match &target { Some(t) => { let has = current(&t.workspace)?; let now = matched(harness, &files::real(&t.workspace)?, &has, &all); (has, now) } None => (HashMap::new(), Matched { at: HashMap::new(), taken: HashSet::new() }) };
        let (mut differing, mut replaces) = (Vec::new(), false);
        for e in all.iter().filter(wanted) {
            if let Some(f) = now.at.get(&e.rel).filter(|f| f.1.is_file()) { if hash_file(&f.0)? == e.held.sha256 { continue; } replaces = true; }
            differing.push(e);
        }
        let kept = added(&has, &now);
        if let Some(t) = target.as_ref().filter(|_| differing.is_empty()) { return Ok(json!({"project": t.name, "written": 0, "kept": kept, "refused": [], "safety": null})); }
        for (i, e) in differing.iter().enumerate() { write_out(&mut vault, &e.held.name, &stage.0.join(i.to_string()), key.stop)?; }
        let made = match &target { Some(t) if replaces => Some(safety(&t.name)?), _ => None };
        // The contents the safety backup holds, from the file read back.
        let safe: HashSet<String> = match (&made, &target) {
            (Some(m), Some(t)) => { let (_, v) = self.look(&m.path, Key { passphrase: m.passphrase.as_deref().filter(|p| !p.is_empty()), ..key })?; files_of(&v, &t.folder).into_iter().map(|e| e.held.sha256).collect() }
            _ => HashSet::new(),
        };
        let target = match target {
            Some(t) => t,
            None => {
                let taken: HashSet<String> = harness.list()?.iter().map(|p| p.name.to_lowercase()).collect();
                let mut new = js::cut(name, 40);
                let mut n = 1;
                while taken.contains(&new.to_lowercase()) { new = format!("{} (brought back{})", js::cut(name, 30), if n > 1 { format!(" {n}") } else { String::new() }); n += 1; }
                harness.create(&new)?
            }
        };
        if harness.busy(&target.id)? { fail!("{BUSY}"); }
        let (root, mut refused, mut written) = (files::real(&target.workspace)?, Vec::new(), 0);
        for (i, e) in differing.iter().enumerate() {
            let put = || -> Res<()> {
                let abs = harness.inside(&root, &e.rel)?;
                if let Some(d) = abs.parent() { fs::create_dir_all(d).map_err(|e| plain::told(&e, "mkdir", d))?; }
                let mut tmp = abs.as_os_str().to_owned();
                tmp.push(format!(".{}.restoring", ids::hex(4)));
                let tmp = Gone(tmp.into());
                copy_new(&stage.0.join(i.to_string()), &tmp.0)?;
                if e.held.x { make_runnable(&tmp.0)?; }
                let (_, m) = standing(harness, &root, &e.rel)?;
                if let Some(m) = m { if !m.is_file() || !safe.contains(&hash_file(&abs)?) { fail!("what is there now is not in the safety backup"); } }
                fs::rename(&tmp.0, &abs).map_err(|e| plain::told(&e, "rename", &tmp.0))
            };
            match put() { Ok(()) => written += 1, Err(why) => refused.push(json!({"path": e.rel, "why": code(&why)})) }
        }
        refused.truncate(NAMES);
        Ok(json!({"project": target.name, "written": written, "kept": kept, "refused": refused, "safety": made.map(|m| m.file)}))
    }
    /// Hands `with` a private folder holding the backup's own harness.db, for the harness's export rules.
    pub fn with_store<T>(&self, file: &Path, key: Key<'_>, with: impl FnOnce(&Path) -> Res<T>) -> Res<T> {
        let (_, mut vault) = self.look(file, key)?;
        let stage = Work::new("look")?;
        if !vault.entries.iter().any(|e| e.name == HARNESS) { fail!("This backup holds no agent records."); }
        write_out(&mut vault, HARNESS, &stage.0.join("harness.db"), key.stop)?;
        with(&stage.0)
    }
}
