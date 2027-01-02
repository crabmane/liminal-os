//! Time Machine's work for the open world, each piece on a thread of its own, and its schedule. A
//! passphrase lives in this process's memory only, and only if the owner asks for that. Backups are
//! kept in this edition's own profile; the desktop edition's folder is never written.
//! Counterpart of `src/desktop/time-machine-api.js`.
use crate::session::{self, Desk};
use liminal_base::{fail, js, json, Clock, Db, Fail, Map, Res, Value};
use liminal_core::backup::{Backups, Key, Records};
use liminal_core::mall::Mall;
use liminal_core::time_machine::{self as core, Bring, Make, Place, Projects, Safety, TimeMachine};
use liminal_core::vault::{peek_vault, DEFAULT_LIMIT};
use liminal_harness::{self as harness, providers::Stop, Harness, How};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const OUTSIDE: &str = ":outside";
/// The errand every piece of this work goes under: one at a time.
const WORK: &str = "time-machine";
const START_AFTER: Duration = Duration::from_secs(5 * 60);
const EVERY: Duration = Duration::from_secs(10 * 60);
fn words(e: &Fail) -> String { js::head(&e.0, 300).to_owned() }

/// This edition's harness, as a backup asks for it.
struct Own;
impl Records for Own {
    fn steps(&self) -> &[&str] { harness::db::MIGRATIONS }
    fn classes(&self) -> Vec<&str> { harness::classes::CATALOG.iter().map(|c| c.0).collect() }
    fn restore(&self, room: &str, db: &Db, now: i64) -> Res<()> {
        match room {
            "organization" => harness::org::restore_organization(db).map(|_| ()), "personnel" => harness::personnel::restore_personnel(db).map(|_| ()), "academy" => harness::academy::restore_academy(db).map(|_| ()),
            "treasury" => harness::treasury::restore_treasury(db), "library" => harness::library::restore_library(db), "memory bank" => harness::memory::restore_memory_bank(db), "planning" => harness::planning::restore_planning(db),
            "models" => harness::models::restore_models(db), "ledger" => harness::ledger::restore_ledger(db), "campaigns" => harness::campaigns::restore_campaigns(db), "sites" => harness::web_studio::restore_sites(db),
            "media" => harness::media::restore_media(db), "watches" => harness::watch::restore_watches(db), "comms" => harness::comms::restore_comms(db, now),
            _ => fail!("This edition has no rules for the {room} records of another world."),
        }
    }
    fn office(&self, db: &Db) -> Res<Option<Value>> { harness::office::office_backup_record(db) }
    fn event(&self, kind: &str, data: &Value) -> Res<String> { harness::events::check(kind, data) }
}
struct Here<'a>(&'a Harness);
fn place(p: harness::index::Project) -> Place { Place { id: p.id, name: p.name, folder: p.folder, workspace: p.workspace } }
impl Projects for Here<'_> {
    fn list(&self) -> Res<Vec<Place>> { Ok(self.0.projects()?.into_iter().map(place).collect()) }
    fn create(&self, name: &str) -> Res<Place> { self.0.create_project(&json!({ "name": name })).map(place) }
    fn busy(&self, id: &str) -> Res<bool> { Ok(self.0.db().get("SELECT 1 AS n FROM tasks WHERE project_id=? AND status='running' LIMIT 1", &[id.into()])?.is_some()) }
    fn inside(&self, root: &Path, rel: &str) -> Res<PathBuf> { harness::tools::inside(root, rel).map(|p| p.0) }
}

/// Where the work happens, for the thread that does it.
#[derive(Clone)]
struct At { root: PathBuf, folder: PathBuf, world: String, label: String, clock: Clock, stop: Stop, run: Arc<Mutex<Progress>> }
#[derive(Clone, Copy, Default, Debug)]
pub struct Progress { pub bytes: u64, pub total: u64, /** Only the copy in the second folder is left, which cannot be stopped. */ pub second: bool }
impl At {
    fn with<T>(&self, work: impl FnOnce(&Backups<'_>, &TimeMachine<'_>) -> Res<T>) -> Res<T> {
        let own = Backups { records: &Own, clock: self.clock.clone(), app: concat!(env!("CARGO_PKG_VERSION"), "-native") };
        work(&own, &TimeMachine::new(&self.root, self.clock.clone(), &own))
    }
    fn harness(&self) -> Res<Harness> { Harness::open(&self.folder.join("harness"), self.clock.clone(), How { expire: false, attach: true }) }
    fn make(&self, m: &TimeMachine<'_>, label: &str, pass: Option<&str>, keep: &[String]) -> Res<Value> {
        let mall = Mall::open(&self.folder, self.clock.clone())?;
        let set = |f: &dyn Fn(&mut Progress)| { if let Ok(mut p) = self.run.lock() { f(&mut p); } };
        m.make(Make { mall: &mall, world: &self.world, world_name: &self.label, label, passphrase: pass, free: None, stop: &|| self.stop.stopped(), on_progress: Some(&mut |b, t| set(&|p| (p.bytes, p.total) = (b, t))), on_second: Some(&mut || set(&|p| p.second = true)), keep })
            .map_err(|e| if self.stop.stopped() { Fail::new("The backup was cancelled. Nothing was kept from it.") } else { e })
    }
}
/// A backup to read: one of the list by its file name, or the one opened from elsewhere.
#[derive(Clone)]
pub struct Source { file: String, outside: Option<(PathBuf, bool)>, typed: Option<String>, remembered: Option<String> }
impl Source {
    /// The file, whether it is an older folder, and the passphrase to read it with. An unsealed file is read without one.
    fn of(&self, at: &At, m: &TimeMachine<'_>) -> Res<(PathBuf, bool, Option<String>)> {
        let path = match (&self.outside, self.file == OUTSIDE) { (Some((p, true)), true) => return Ok((p.clone(), true, None)), (Some((p, _)), true) => p.clone(), (None, true) => fail!("Open a backup file first."), _ => m.path_of(&at.world, &self.file)? };
        let sealed = peek_vault(&path, DEFAULT_LIMIT)?["sealed"] == true;
        Ok((path, false, if sealed { self.typed.clone().or(self.remembered.clone()) } else { None }))
    }
    fn file(&self, at: &At, m: &TimeMachine<'_>) -> Res<(PathBuf, Option<String>)> { let (p, folder, pass) = self.of(at, m)?; if folder { fail!("An older backup folder can only be brought back as a whole world."); } Ok((p, pass)) }
}
fn key<'a>(pass: &'a Option<String>, stop: &'a dyn Fn() -> bool) -> Key<'a> { Key { passphrase: pass.as_deref(), stop, ..Key::default() } }

// Only the chosen backup's verified, temporary store is read. Keep this review in memory,
/// never in a reply or a saved record. The exported definition's time is not part of its identity.
#[derive(PartialEq)]
struct FlowProject { id: String, name: String, folder: String, created: i64 }
impl From<&harness::index::Project> for FlowProject {
    fn from(p: &harness::index::Project) -> Self { Self { id: p.id.clone(), name: p.name.clone(), folder: p.folder.clone(), created: p.created_at } }
}
#[derive(PartialEq)]
struct ReviewedFlow { id: String, from: FlowProject, to: Option<FlowProject>, version: Value, definition: Value }
struct WorkflowReview { nonce: String, root: PathBuf, world: String, file: String, outside: Option<(PathBuf, bool)>, flows: Vec<ReviewedFlow> }
const REVIEW_AGAIN: &str = "The workflow review is no longer current. Show its workflows again.";
fn flow_snapshot(o: &Harness, h: &Harness, id: &str) -> Res<ReviewedFlow> {
    let w = o.workflow(id)?;
    let from = o.project(w["projectId"].as_str().unwrap_or(""))?;
    let here = h.projects()?;
    let to = here.iter().find(|p| p.folder == from.folder).or_else(|| here.iter().find(|p| p.name == from.name)).map(FlowProject::from);
    let mut definition = o.export_workflow(id)?;
    if let Some(m) = definition.as_object_mut() { m.shift_remove("exportedAt"); }
    Ok(ReviewedFlow { id: id.into(), from: FlowProject::from(&from), to, version: w["version"].clone(), definition })
}
/// What this run of the app holds of the Time Machine.
pub struct Keep { remembered: Option<String>, /** To be remembered once the backup it seals is made. */ next: Option<String>, stop: Stop, run: Arc<Mutex<Progress>>, outside: Option<(String, PathBuf, bool)>, review: Arc<Mutex<Option<WorkflowReview>>>, skipped: HashSet<String>, scheduled: bool, /** Files of a project are being written. */ pub writing: bool, begun: Instant, looked: Option<Instant> }
impl Default for Keep { fn default() -> Self { Self { remembered: None, next: None, stop: Stop::default(), run: Arc::default(), outside: None, review: Arc::default(), skipped: HashSet::new(), scheduled: false, writing: false, begun: Instant::now(), looked: None } } }
impl Keep { /** Another world is shown: what is under way ends by itself and is told to no one. */ pub fn left(&mut self) { (self.scheduled, self.next, self.outside) = (false, None, None); self.review = Arc::default(); } }
impl Drop for Keep { fn drop(&mut self) { self.stop.stop(); } }

fn at(d: &Desk) -> At {
    let world = d.world().to_owned();
    let label = d.worlds().worlds().iter().find(|w| w.id == world).map_or_else(|| world.clone(), |w| w.label.clone());
    At { root: d.root.clone(), folder: d.stores().folder.clone(), world, label, clock: d.clock.clone(), stop: d.keep.stop.clone(), run: d.keep.run.clone() }
}
fn begin(d: &mut Desk, kind: &'static str, work: impl FnOnce(&At) -> Res<Value> + Send + 'static) -> Res<()> {
    d.may()?;
    if d.out(WORK) { fail!("Time Machine is at work already. Wait for it to finish."); }
    (d.keep.stop, d.keep.run) = (Stop::default(), Arc::default());
    let a = at(d);
    d.errand(WORK, move || work(&a).map(|mut v| { if v.is_object() { v["kind"] = kind.into(); } v }))
}
pub fn working(d: &Desk) -> Option<Progress> { d.out(WORK).then(|| d.keep.run.lock().map(|p| *p).unwrap_or_default()) }
/// What the last piece of work came to, once.
pub fn done(d: &mut Desk) -> Option<Res<Value>> {
    if d.keep.scheduled { return None; }
    let said = d.back(WORK)?;
    d.keep.writing = false;
    let next = d.keep.next.take();
    let Ok(v) = &said else { return Some(said) };
    if v["kind"] == "made" && next.is_some() { d.keep.remembered = next; }
    if v["kind"] == "staged" { return Some(adopt(d, v.clone())); }
    Some(said)
}
fn adopt(d: &mut Desk, v: Value) -> Res<Value> {
    let from = PathBuf::from(v["at"].as_str().unwrap_or(""));
    let label = d.adopt_world(&from, v["name"].as_str().unwrap_or(""));
    let _ = std::fs::remove_dir_all(session::bringing(&d.root));
    Ok(json!({ "kind": "world", "label": label? }))
}

/// How many backups of this world are kept, and the age of the newest in whole days.
pub fn kept(d: &Desk) -> Res<Value> {
    let list = at(d).with(|_, m| m.list(d.world()))?;
    let age = list.first().map(|k| ((d.clock.now() as f64 - k.made) / 86_400_000.0).floor().max(0.0) as i64);
    Ok(json!({ "kept": list.len(), "newestDays": age }))
}
/// Everything the page shows that is not asked for by a press.
pub fn state(d: &Desk) -> Res<Value> {
    at(d).with(|_, m| {
        let (index, world) = (m.index(d.world())?, d.world());
        let mut history = index["history"].as_array().cloned().unwrap_or_default();
        history.reverse();
        history.truncate(50);
        Ok(json!({ "settings": m.settings()?, "list": m.list(world)?.iter().map(|k| k.json()).collect::<Vec<_>>(), "history": history, "listDamaged": index["damaged"] == true, "remembered": d.keep.remembered.is_some(),
            "outside": d.keep.outside.as_ref().filter(|o| o.0 == world).map(|o| json!({ "name": o.1.file_name().map(|n| n.to_string_lossy().into_owned()), "folder": o.2 })) }))
    })
}
#[derive(Clone, Default)]
pub struct Ask { pub label: String, pub sealed: bool, pub pass: String, pub again: String, pub remember: bool }
pub fn make(d: &mut Desk, x: &Ask) -> Res<()> {
    d.may()?;
    let sealed = x.sealed || !x.pass.is_empty();
    if sealed && x.pass != x.again { fail!("The two passphrases are not the same."); }
    let pass = if x.pass.is_empty() { d.keep.remembered.clone().filter(|_| sealed) } else { Some(x.pass.clone()) };
    if sealed && pass.is_none() { fail!("Type a passphrase first."); }
    let (label, next) = (x.label.clone(), pass.clone().filter(|_| x.remember));
    begin(d, "made", move |a| a.with(|_, m| a.make(m, &label, pass.as_deref(), &[])))?;
    d.keep.next = next;
    Ok(())
}
pub fn cancel(d: &Desk) { d.keep.stop.stop(); }
pub fn forget(d: &mut Desk) { d.keep.remembered = None; }
pub fn settings(d: &mut Desk, change: &Value) -> Res<String> { d.may()?; let c: Map<String, Value> = change.as_object().cloned().unwrap_or_default(); at(d).with(|_, m| m.save_settings(&c))?; Ok("Saved.".into()) }
pub fn second(d: &mut Desk, path: &str) -> Res<String> {
    d.may()?;
    let real = session::outside(&d.root, path)?;
    settings(d, &json!({ "second": real.to_string_lossy() }))?;
    Ok("Second folder set.".into())
}
pub fn pin(d: &mut Desk, file: &str, on: bool) -> Res<String> { d.may()?; at(d).with(|_, m| m.pin(d.world(), file, on))?; Ok(if on { "Pinned. It is never rotated away." } else { "Unpinned." }.into()) }
/// A backup file, or an older backup folder, from a path the owner types. It belongs to the world it was opened in.
pub fn open(d: &mut Desk, path: &str) -> Res<String> {
    d.may()?;
    let p = Path::new(path.trim());
    if !p.is_absolute() { fail!("Type the whole path of the backup, from the top folder down to its name."); }
    let Ok(m) = std::fs::metadata(p) else { fail!("There is no such file or folder at that path.") };
    d.keep.outside = Some((d.world().into(), p.into(), m.is_dir()));
    d.keep.review = Arc::default();
    Ok(format!("Opened {}.", p.file_name().map_or_else(|| path.into(), |n| n.to_string_lossy())))
}
fn source(d: &Desk, file: &str, typed: &str) -> Source { Source { file: file.into(), outside: d.keep.outside.as_ref().filter(|o| o.0 == d.world()).map(|o| (o.1.clone(), o.2)), typed: Some(typed.to_owned()).filter(|t| !t.is_empty()), remembered: d.keep.remembered.clone() } }
pub fn check(d: &mut Desk, file: &str, pass: &str) -> Res<()> {
    let x = source(d, file, pass);
    begin(d, "checked", move |a| a.with(|b, m| {
        let (path, folder, pass) = x.of(a, m)?;
        if x.file != OUTSIDE { return m.check(&a.world, &x.file, pass.as_deref()); }
        let stop = || a.stop.stopped();
        match if folder { b.inspect_folder(&path).map(|_| ()) } else { b.inspect_world(&path, key(&pass, &stop)).map(|_| ()) } {
            Ok(()) => Ok(json!({ "ok": true, "at": a.clock.now() })), Err(e) if pass.is_none() && e.0.starts_with("This backup is sealed.") => Err(e), Err(e) if core::unsure(&e, pass.as_deref()) => Ok(core::not_checked(a.clock.now())), Err(e) => Ok(json!({ "ok": false, "why": words(&e), "at": a.clock.now() })),
        }
    }))
}
pub fn look(d: &mut Desk, file: &str, pass: &str) -> Res<()> { let x = source(d, file, pass); begin(d, "look", move |a| a.with(|b, m| looked(a, b, m, &x))) }
fn looked(a: &At, b: &Backups<'_>, m: &TimeMachine<'_>, x: &Source) -> Res<Value> {
    let (path, folder, pass) = x.of(a, m)?;
    if folder { let f = b.inspect_folder(&path)?; return Ok(json!({ "folder": true, "files": f.data.len(), "bytes": f.size })); }
    let (h, stop) = (a.harness(), || a.stop.stopped());
    let here = h.as_ref().ok().map(Here);
    let mut v = b.look_inside(&path, key(&pass, &stop), here.as_ref().map(|h| h as &dyn Projects))?;
    v["unread"] = h.err().map(|e| words(&e)).into();
    Ok(v)
}
pub fn compare(d: &mut Desk, file: &str, pass: &str, folder: &str, rel: &str) -> Res<()> {
    let (x, folder, rel) = (source(d, file, pass), folder.to_owned(), rel.to_owned());
    begin(d, "compared", move |a| a.with(|b, m| { let ((p, pass), h, stop) = (x.file(a, m)?, a.harness()?, || a.stop.stopped()); let mut v = b.compare_file(&p, key(&pass, &stop), &Here(&h), &folder, &rel)?; v["folder"] = folder.into(); Ok(v) }))
}
/// Brings a whole world back as a new one, paused. This world is unchanged.
pub fn world(d: &mut Desk, file: &str, pass: &str, name: &str) -> Res<()> {
    d.may()?;
    let name = js::trim(name).to_owned();
    if name.is_empty() { fail!("Name the new world first."); }
    if d.worlds().worlds().len() >= 12 { fail!("This installation already has 12 worlds."); }
    if d.worlds().worlds().iter().any(|w| w.label.to_lowercase() == name.to_lowercase()) { fail!("A world already has that name."); }
    let (x, stage) = (source(d, file, pass), session::bringing(&d.root));
    begin(d, "staged", move |a| a.with(|b, m| {
        let (path, folder, pass) = x.of(a, m)?;
        let stop = || a.stop.stopped();
        if stage.exists() { std::fs::remove_dir_all(&stage)?; } // left by a run that ended in the middle
        liminal_base::files::make_private_dir(&stage)?;
        let to = stage.join("world");
        let made = if folder { b.restore_folder(&path, &to) } else { b.restore_world(&path, &to, key(&pass, &stop)) };
        if made.is_err() { let _ = std::fs::remove_dir_all(&stage); }
        Ok(json!({ "at": made?.to_string_lossy(), "name": name }))
    }))
}
/// Brings a project's files, or one of them, back. No agent may write meanwhile, so dispatch has to be
/// stopped and stays so until this is over.
pub fn project(d: &mut Desk, file: &str, pass: &str, folder: &str, rel: Option<&str>, as_new: bool) -> Res<()> {
    d.may()?;
    if !d.paused()? { fail!("Stop dispatch first, so that no agent writes while files are brought back."); }
    let (x, folder, rel) = (source(d, file, pass), folder.to_owned(), rel.map(str::to_owned));
    begin(d, "brought", move |a| a.with(|b, m| {
        let ((path, pass), h, stop) = (x.file(a, m)?, a.harness()?, || a.stop.stopped());
        // The safety backup is the owner's own world, so their remembered passphrase comes before the file's.
        let own = x.remembered.clone().or(pass.clone());
        let mut sealed = Value::Null;
        let mut out = b.restore_files(&path, key(&pass, &stop), &Here(&h), Bring { folder: &folder, rel: rel.as_deref(), as_new }, &mut |name| {
            let made = a.make(m, &format!("before bringing back {name}"), own.as_deref(), std::slice::from_ref(&x.file))?;
            let file = made["file"].as_str().unwrap_or("").to_owned();
            sealed = if own.is_none() { "none" } else if own == x.remembered { "remembered" } else { "opened" }.into();
            Ok(Safety { path: m.folder(&a.world)?.join(&file), file, passphrase: own.clone() })
        })?;
        out["sealedWith"] = sealed;
        let n = out["written"].as_i64().unwrap_or(0);
        m.note(&a.world, &format!("Brought {n} file{} back into {}.", if n == 1 { "" } else { "s" }, out["project"].as_str().unwrap_or("")))?;
        // The files are written whatever looking again says.
        out["look"] = looked(a, b, m, &x).unwrap_or_default();
        Ok(out)
    }))?;
    d.keep.writing = true;
    Ok(())
}
/// The harness of a backup, in a private folder, for this harness's own rules of taking in.
fn old<T>(a: &At, b: &Backups<'_>, m: &TimeMachine<'_>, x: &Source, with: impl FnOnce(&Harness) -> Res<T>) -> Res<T> {
    let ((path, pass), stop) = (x.file(a, m)?, || a.stop.stopped());
    b.with_store(&path, key(&pass, &stop), |dir| with(&Harness::open(dir, a.clock.clone(), How { expire: false, attach: true })?))
}
pub fn memories(d: &mut Desk, file: &str, pass: &str) -> Res<()> {
    let x = source(d, file, pass);
    begin(d, "memories", move |a| a.with(|b, m| old(a, b, m, &x, |o| { let (added, skipped) = a.harness()?.import_memories(&o.export_memories()?)?; Ok(json!({ "added": added, "skipped": skipped })) })))
}
pub fn workflows(d: &mut Desk, file: &str, pass: &str) -> Res<()> {
    let x = source(d, file, pass);
    let review = Arc::new(Mutex::new(None));
    let slot = review.clone();
    begin(d, "workflows", move |a| a.with(|b, m| old(a, b, m, &x, |o| {
        let h = a.harness()?;
        let found = o.workflows()?;
        if found.len() > 100 { fail!("This backup holds too many workflows for one review."); }
        let flows = found.iter().map(|w| flow_snapshot(o, &h, w["id"].as_str().unwrap_or(""))).collect::<Res<Vec<_>>>()?;
        let list = flows.iter().map(|f| json!({ "id": f.id, "name": f.definition["name"], "project": f.from.name, "version": f.version, "target": f.to.as_ref().map(|p| &p.name) })).collect::<Vec<_>>();
        if a.stop.stopped() { fail!("The workflow review was cancelled."); }
        let nonce = liminal_base::ids::uuid();
        *slot.lock().map_err(|_| Fail::new(REVIEW_AGAIN))? = Some(WorkflowReview { nonce: nonce.clone(), root: a.root.clone(), world: a.world.clone(), file: x.file.clone(), outside: x.outside.clone(), flows });
        Ok(json!({ "list": list, "review": nonce, "file": x.file }))
    })))?;
    d.keep.review = review;
    Ok(())
}
/// Chosen workflows come in by the usual import, and switched off. A list is good for one attempt.
/// Reopen once, compare every selected definition and destination before any write, and import
/// from the same verified temporary backup store, never by reading the path again.
pub fn bring_workflows(d: &mut Desk, file: &str, pass: &str, review: &str, ids: Vec<String>) -> Res<()> {
    d.may()?;
    if ids.is_empty() || ids.len() > 100 { fail!("Choose the workflows to bring back."); }
    if ids.iter().collect::<HashSet<_>>().len() != ids.len() { fail!("Choose each workflow only once."); }
    if d.out(WORK) { fail!("Time Machine is at work already. Wait for it to finish."); }
    let x = source(d, file, pass);
    let checked = d.keep.review.lock().map_err(|_| Fail::new(REVIEW_AGAIN))?.take().ok_or_else(|| Fail::new(REVIEW_AGAIN))?;
    if checked.nonce != review || checked.root != d.root || checked.world != d.world() || checked.file != x.file || checked.outside != x.outside { fail!("{REVIEW_AGAIN}"); }
    begin(d, "flows", move |a| a.with(|b, m| old(a, b, m, &x, |o| {
        let (h, mut added, mut failed) = (a.harness()?, Vec::new(), Vec::new());
        let mut fresh = Vec::new();
        for id in &ids {
            let expected = checked.flows.iter().find(|f| &f.id == id).ok_or_else(|| Fail::new(REVIEW_AGAIN))?;
            let now = flow_snapshot(o, &h, id).map_err(|_| Fail::new(REVIEW_AGAIN))?;
            if &now != expected { fail!("{REVIEW_AGAIN}"); }
            fresh.push(now);
        }
        if a.stop.stopped() { fail!("The workflow recovery was cancelled before importing anything."); }
        for f in fresh {
            let name = f.definition["name"].as_str().unwrap_or("A workflow").to_owned();
            let mut one = || -> Res<Value> {
                if a.stop.stopped() { fail!("Recovery was cancelled."); }
                let now = flow_snapshot(o, &h, &f.id).map_err(|_| Fail::new(REVIEW_AGAIN))?;
                if now != f { fail!("{REVIEW_AGAIN}"); }
                let Some(to) = &f.to else { fail!("there is no project like “{}” here", f.from.name) };
                let made = h.import_workflow_disabled(&f.definition, Some(&to.id))?;
                Ok(made["name"].clone())
            };
            match one() { Ok(n) => added.push(n), Err(e) => failed.push(json!({ "name": name, "why": js::head(&e.0, 200) })) }
        }
        Ok(json!({ "added": added, "failed": failed }))
    })))
}

/// Looks at the schedule now and then while the window is open, for the world on screen. A missed day
/// or week is made up once.
pub fn tend(d: &mut Desk) {
    if d.look || d.safe { return; }
    if d.keep.scheduled { if d.back(WORK).is_some() || !d.out(WORK) { d.keep.scheduled = false; } return; }
    if d.keep.begun.elapsed() < START_AFTER || d.keep.looked.is_some_and(|t| t.elapsed() < EVERY) || d.out(WORK) { return; }
    d.keep.looked = Some(Instant::now());
    let _ = tick(d);
}
/// One look at the schedule: what was begun, if anything.
pub fn tick(d: &mut Desk) -> Res<&'static str> {
    d.may()?;
    let (a, now) = (at(d), d.clock.now() as f64);
    let s = a.with(|_, m| m.settings())?;
    if s["damaged"] == true || !core::due(s["every"].as_str().unwrap_or("off"), s["lastRun"][&a.world].as_f64(), now) { return Ok("nothing"); }
    if d.keep.remembered.is_none() && s["unsealed"] == "skip" {
        if d.keep.skipped.insert(a.world.clone()) { a.with(|_, m| m.note(&a.world, "Skipped the scheduled backup: no passphrase is remembered, and you chose not to make it unsealed."))?; }
        return Ok("skipped");
    }
    let pass = d.keep.remembered.clone();
    begin(d, "scheduled", move |a| a.with(|_, m| {
        let made = a.make(m, "", pass.as_deref(), &[]);
        if let Err(e) = &made { m.note(&a.world, &format!("The scheduled backup failed: {}", words(e)))?; }
        let mut last = m.settings()?["lastRun"].as_object().cloned().unwrap_or_default();
        last.insert(a.world.clone(), a.clock.now().into());
        m.save_settings(&[("lastRun".to_owned(), last.into())].into_iter().collect())?;
        made
    }))?;
    d.keep.scheduled = true;
    Ok("begun")
}
