//! The profile a window works in: the native edition's own, or a private copy that is only looked at.
//! Every store of the open world is held here, and the agents of an own world run on a thread beside
//! it. The desktop edition's own folder is never opened from here, whatever path or link leads to it.
use crate::health::Health;
use crate::keep::Keep;
use crate::railway::Rail;
use crate::safe_start::{self, Marks, SAFE_WORDS};
use liminal_base::{fail, files, ids, js, json, Clock, Fail, Res, Value};
use liminal_core::colony::Colony;
use liminal_core::crew_life::CrewLife;
use liminal_core::ecosystem::Ecosystem;
use liminal_core::home_store::HomeStore;
use liminal_core::layout::LayoutStore;
use liminal_core::mall::Mall;
use liminal_core::petition_court::CourtStore;
use liminal_core::profiles;
use liminal_core::multiverse::{Multiverse, DEFAULT};
use liminal_core::reading::{self, Reading};
use liminal_core::staff::StaffDesk;
use liminal_harness::events::About;
use liminal_harness::net_log::{self, NetLog};
use liminal_harness::providers::Stop;
use liminal_harness::{Harness, How, Runner};
use std::ffi::OsString;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::rc::Rc;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const LOOK_ONLY: &str = "This is a copy to look at, so nothing in it can be changed. Bring this copy in, or go back to your own profile, to work.";
const DESKTOP: &str = "liminal-os-closing-shift-2d";
const MARK: &str = "native-edition.json";
const NOT_OURS: &str = "That folder belongs to the desktop edition, which keeps its own profile. The native edition never opens or writes it as its own. Open a copy of it to look at instead.";
const BROUGHT: &str = "This was open when the copy was brought in. It was not carried on: queue it again to start it here.";
/// What one world keeps in its folder.
const STORES: [&str; 6] = ["mall.db", "staff.db", "housing.db", "colony.db", "ecosystem.sqlite", "harness/harness.db"];

// Where the profile is

/// The folder this edition owns, and the folders of the desktop edition it must stay away from.
pub struct Place { pub root: PathBuf, desktop: Vec<PathBuf> }
impl Place {
    pub fn usual() -> Res<Self> { Self::from(|k| std::env::var_os(k)) }
    fn from(env: impl Fn(&str) -> Option<OsString>) -> Res<Self> {
        let set = |k: &str| env(k).filter(|v| !v.is_empty()).map(PathBuf::from);
        let base = if cfg!(windows) { set("APPDATA") } else if cfg!(target_os = "macos") { set("HOME").map(|h| h.join("Library/Application Support")) } else { set("XDG_CONFIG_HOME").or_else(|| set("HOME").map(|h| h.join(".config"))) };
        let desktop = base.iter().map(|b| b.join(DESKTOP)).chain(set("LIMINAL_2D_PROFILE")).collect();
        let Some(root) = set("LIMINAL_NATIVE_PROFILE").or_else(|| base.map(|b| b.join("liminal-os-native").join("closing-shift"))) else { fail!("This computer names no folder for app data, so set LIMINAL_NATIVE_PROFILE to a folder of your own.") };
        Ok(Self { root, desktop })
    }
    pub fn at(root: PathBuf) -> Self { Self { root, desktop: Self::usual().map(|p| p.desktop).unwrap_or_default() } }
    /// The real folder behind the path, or why it is not one this edition may own.
    fn checked(&self) -> Res<PathBuf> {
        let at = resolve(&self.root)?;
        let named = |p: &Path| p.components().any(|c| c.as_os_str().to_string_lossy().eq_ignore_ascii_case(DESKTOP));
        for d in &self.desktop {
            // Neither inside it nor around it: a folder around it would be moved when a copy is brought in.
            if resolve(d).is_ok_and(|d| at.starts_with(&d) || d.starts_with(&at)) { fail!("{NOT_OURS}"); }
        }
        if named(&at) || named(&self.root) { fail!("{NOT_OURS}"); }
        Ok(at)
    }
}
/// Follows every link of the part that exists. The rest may only name plain folders below it.
fn resolve(p: &Path) -> Res<PathBuf> {
    let p = std::path::absolute(p)?;
    let (mut at, mut rest) = (p.as_path(), Vec::new());
    loop {
        match fs::symlink_metadata(at) {
            Ok(_) => { let mut out = files::real(at).map_err(|_| Fail::new("That path is a link that leads nowhere, so it was not used."))?; out.extend(rest.iter().rev()); return Ok(out); }
            Err(e) if files::missing(&e) => {}
            Err(e) => return Err(e.into()),
        }
        match at.components().next_back() { Some(Component::Normal(n)) => rest.push(n.to_owned()), _ => fail!("Give the profile folder as a plain path.") }
        at = at.parent().ok_or_else(|| Fail::new("There is no such place on this computer."))?;
    }
}
fn beside(root: &Path, end: &str) -> PathBuf { let mut n = root.file_name().unwrap_or_default().to_owned(); n.push(end); root.with_file_name(n) }

/// Where a world that is brought back is made whole before it becomes one of the profile's.
pub fn bringing(root: &Path) -> PathBuf { beside(root, ".bringing") }
/// A folder the owner names for copies: a real one, outside this profile and never the desktop edition's.
pub fn outside(root: &Path, path: &str) -> Res<PathBuf> {
    let p = Path::new(path.trim());
    if !p.is_absolute() { fail!("Type the whole path of the folder, from the top folder down to its name."); }
    if !p.is_dir() { fail!("There is no such folder."); }
    let (real, own) = (files::real(p)?, files::real(root)?);
    if real.starts_with(&own) || own.starts_with(&real) { fail!("Choose a folder outside this app’s own folder."); }
    Place::at(real.clone()).checked().map_err(|e| if e.0 == NOT_OURS { Fail::new("That folder belongs to the desktop edition, which keeps its own profile. The native edition never writes there. Choose another folder.") } else { e })?;
    Ok(real)
}

/// A new folder the owner names, or an empty one, under the same rules. It may lie beside this profile.
pub fn new_outside(root: &Path, path: &str) -> Res<PathBuf> {
    let p = Path::new(path.trim());
    if !p.is_absolute() || p.file_name().is_none() { fail!("Type the whole path of the new folder, from the top folder down to its name."); }
    let (at, own) = (resolve(p)?, files::real(root)?);
    if at.starts_with(&own) || own.starts_with(&at) { fail!("Choose a folder outside this app’s own folder."); }
    Place::at(at.clone()).checked().map_err(|e| if e.0 == NOT_OURS { Fail::new("That folder belongs to the desktop edition, which keeps its own profile. The native edition never writes there. Choose another folder.") } else { e })?;
    Ok(at)
}

/// The records of a world that another program was given access to: a world of a profile this edition made,
/// and never the desktop edition's, for opening one brings its records up to date.
pub fn served(dir: &Path) -> Res<PathBuf> {
    let at = Place::at(dir.to_owned()).checked()?;
    let world = at.parent().filter(|_| at.file_name().is_some_and(|n| n == "harness") && at.join("harness.db").is_file());
    let Some(world) = world else { fail!("There is no world in that folder.") };
    if ![Some(world), world.ancestors().nth(2)].into_iter().flatten().any(|r| r.join(MARK).is_file()) { fail!("That world is not in a profile of the native edition, so it was not opened."); }
    own_files(world)?;
    Ok(at)
}

/// Held while a window owns the profile. The operating system drops it when its owner ends, however
/// it ends, so a lock file left by a crash never keeps anyone out.
struct Lock { file: fs::File }
/// Given up by name: a program that is just being started holds a copy of this file for a moment, and
/// closing ours alone would leave the profile locked until then.
impl Drop for Lock { fn drop(&mut self) { self.file.unlock().ok(); } }
impl Lock {
    fn take(root: &Path) -> Res<Self> {
        let at = beside(root, ".lock");
        if let Some(dir) = at.parent() { fs::create_dir_all(dir)?; }
        if fs::symlink_metadata(&at).is_ok_and(|m| !m.is_file() || files::links(&m) != 1) { fail!("The lock file of this profile is a link, so the profile was not opened."); }
        let file = fs::OpenOptions::new().create(true).truncate(false).write(true).open(&at)?;
        match file.try_lock() {
            Ok(()) => Ok(Self { file }),
            Err(fs::TryLockError::WouldBlock) => fail!("Another LIMINAL OS native window has this profile open. Close it first; only one window may work in it at a time."),
            Err(fs::TryLockError::Error(e)) => Err(e.into()),
        }
    }
}
/// Refuses a store that is a link or shared with another folder: writing it would write elsewhere.
fn own_files(folder: &Path) -> Res<()> {
    for dir in ["harness", ".multiverse"] {
        if reading::ordinary_folder_present(&folder.join(dir)).is_err() {
            fail!("{} is a link or not a folder, so this profile was not opened.", folder.join(dir).display());
        }
    }
    for (store, part) in STORES.iter().flat_map(|s| ["", "-wal", "-shm", "-journal"].map(|p| (s, p))) {
        let file = folder.join(format!("{store}{part}"));
        if reading::private_file_present(&file).is_err() { fail!("{} is a link to another file or cannot be checked, so this profile was not opened.", file.display()); }
    }
    Ok(())
}
/// Makes the folder on a first run. A folder that holds anything this edition did not make is left alone.
fn prepare(root: &Path) -> Res<()> {
    let old = beside(root, ".before");
    if !reading::ordinary_folder_present(root)? && reading::ordinary_folder_present(&old)? {
        // A move cut short: only an ordinary former native folder may be put back.
        // In particular, never rename a symlink or junction into the owned profile path.
        if !reading::private_file_present(&old.join(MARK))? { fail!("The earlier profile folder could not be verified. Recover it before opening a new profile."); }
        own_files(&old)?;
        fs::rename(&old, root)?;
    }
    if !reading::ordinary_folder_present(root)? { if let Some(p) = root.parent() { fs::create_dir_all(p)?; } files::make_private_dir(root)?; }
    let mark = root.join(MARK);
    if reading::private_file_present(&mark)? { return Ok(()); }
    if fs::read_dir(root)?.next().is_some() { fail!("{} already holds files that the native edition did not make, so it was left alone. Choose an empty folder, or open a copy of it to look at.", root.display()); }
    files::create_new(&mark, "{\"edition\":\"native\",\"version\":1}\n")
}

// The agents' thread

/// The two harnesses share a wake-up, never a connection. Bursts of committed events
/// need only one repaint. Other processes are covered by the desk's timed read.
#[derive(Default)]
struct Changes {
    dirty: AtomicBool,
    repaint: OnceLock<Box<dyn Fn() + Send + Sync>>,
}
impl Changes {
    fn listen(self: &Arc<Self>, h: &Harness) {
        let changes = self.clone();
        h.events.on(move |_| changes.wake());
    }
    fn wake(&self) {
        if !self.dirty.swap(true, Ordering::AcqRel) {
            if let Some(repaint) = self.repaint.get() { repaint(); }
        }
    }
}

enum Word { Wake, Stop, Resume, /** How many tasks may run at once. */ Tasks(i64), End }
/// What the thread that runs the agents last said about itself.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Working { pub active: bool, pub owner: Option<i64>, pub problem: Option<String> }
struct Engine { tell: Sender<Word>, stop: Stop, seen: Arc<Mutex<Working>>, thread: Option<std::thread::JoinHandle<()>> }
impl Engine {
    fn start(folder: PathBuf, clock: Clock, paused: bool, tasks: i64, changes: Arc<Changes>) -> Res<Self> {
        let (tell, hear) = mpsc::channel();
        let (up, ready) = mpsc::channel();
        let seen = Arc::new(Mutex::new(Working::default()));
        let told = seen.clone();
        let thread = std::thread::Builder::new().name("agents".into()).spawn(move || {
            let h = match Harness::open(&folder, clock, How { expire: true, attach: true }) { Ok(h) => h, Err(e) => { let _ = up.send(Err(e)); return; } };
            changes.listen(&h);
            let runner = Runner::new(&h);
            let _ = up.send(Ok(runner.stopper()));
            // The runner knows of the stop itself, so even while paused it is driven: what was already
            // done, such as an answer that was paid for, is saved, and nothing new starts.
            if paused { runner.hold(); }
            let at_once = |n: i64| runner.set_concurrency(usize::try_from(n).unwrap_or(1));
            at_once(tasks);
            let mut trouble = None;
            loop {
                match runner.start() {
                    Ok(true) => { trouble = None; let _ = runner.run_ready(); }
                    Ok(false) => {}
                    Err(e) => trouble = Some(e.0),
                }
                let s = runner.status();
                if let Ok(mut t) = told.lock() { *t = Working { active: s.active, owner: s.owner, problem: s.problem.or(trouble.clone()) }; }
                match hear.recv_timeout(Duration::from_millis(400)) {
                    Ok(Word::Wake) | Err(RecvTimeoutError::Timeout) => {}
                    Ok(Word::Stop) => trouble = runner.stop_all().err().map(|e| e.0),
                    Ok(Word::Resume) => trouble = runner.resume().err().map(|e| e.0),
                    Ok(Word::Tasks(n)) => at_once(n),
                    Ok(Word::End) | Err(RecvTimeoutError::Disconnected) => break,
                }
            }
            runner.close();
        })?;
        let stop = ready.recv().map_err(|_| Fail::new("The agents could not be started."))??;
        Ok(Self { tell, stop, seen, thread: Some(thread) })
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        self.stop.stop();
        let _ = self.tell.send(Word::End);
        if let Some(t) = self.thread.take() { let _ = t.join(); }
    }
}

// The desk

/// A folder that goes when its desk does, after every store in it is closed.
struct Gone(PathBuf);
impl Drop for Gone { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

/// Something asked on a thread of its own, so the window never waits for the network. It holds the
/// profile until it is answered, for it may still write what it learned.
struct Errand { key: String, hear: mpsc::Receiver<Res<Value>>, /** Set for one that Stop All ends. */ stop: Option<Stop> }
/// Nobody waits for it any more, so what can be stopped is.
impl Drop for Errand { fn drop(&mut self) { if let Some(s) = &self.stop { s.stop(); } } }

/// The stores of the world that is open.
pub struct Stores { pub id: String, pub folder: PathBuf, pub layout: Rc<LayoutStore>, /** Your room, which is kept beside the housing. */ pub home: HomeStore, pub staff: StaffDesk, pub colony: Rc<Colony>, /** The story of the crew, in the colony's save. */ pub life: CrewLife, /** The Petition Court, kept per project in the colony's save. */ pub court: CourtStore, pub eco: Ecosystem, pub harness: Harness }
impl Stores {
    fn open(id: &str, folder: PathBuf, clock: &Clock, safe: bool) -> Res<Self> {
        own_files(&folder)?;
        let (layout, colony) = (Rc::new(LayoutStore::open(&folder)?), Rc::new(Colony::open(&folder, clock.clone())?));
        let harness = Harness::open(&folder.join("harness"), clock.clone(), How { expire: true, attach: true })?;
        if safe { harness.hold_plugins(); }
        plugin_buildings(&harness)?;
        Ok(Self { id: id.into(), home: HomeStore::open(layout.clone(), clock.clone())?, layout, life: CrewLife::open(colony.clone(), clock.clone())?, court: CourtStore::open(colony.clone(), clock.clone())?, colony, eco: Ecosystem::open(&folder, clock.clone())?, staff: StaffDesk::open(&folder, clock.clone())?,
            harness, folder })
    }
}
/// The city knows the building types of the plugins that are on. Said again whenever one is turned on or off.
pub fn plugin_buildings(h: &Harness) -> Res<()> { liminal_city::types::set_plugin_types(h.plugin_buildings()?); Ok(()) }
/// From here on every connection this program makes leaves one line in the profile's own log: where to,
/// why and how it ended, never what was said. Set before the agents of that profile start.
pub fn log_connections(place: &Place) -> Res<Arc<NetLog>> {
    let log = Arc::new(NetLog::open(place.checked()?, Clock::system()));
    let kept = log.clone();
    net_log::to(Some(Arc::new(move |e| { kept.record(e); })));
    Ok(log)
}

const ACTIVE: Duration = Duration::from_millis(200);
const IDLE: Duration = Duration::from_millis(1500);
const STATUS_SQL: &str = "SELECT COALESCE(MAX(id),0),
    EXISTS(SELECT 1 FROM tasks WHERE status IN ('queued','running')) FROM events";

/// Only for refreshing the display. A failed read keeps the event cursor and retries at the active rate.
#[derive(Default)]
struct DeskStatus { last: Option<Instant>, events: i64, queued: Option<bool> }

pub struct Desk {
    // The order matters: the agents stop first, then the stores close, and only then is the lock given back.
    engine: Option<Engine>, stores: Stores, worlds: Multiverse, pub root: PathBuf, pub clock: Clock, /** A copy that is only looked at. */ pub look: bool, /** Nothing runs until the app is started again. */ pub safe: bool, marks: Option<Marks>, /** The profile's connection log, where one is kept. */ pub log: Option<Arc<NetLog>>, /** The Time Machine's own state of this run. */ pub keep: Keep, /** What the health checks of this run found. */ pub health: Health, /** The weather outside, where a place was chosen. */ pub sky: crate::sky::Sky, /** The worlds of the railway, as they were last read or written. */ pub rail: Rail,
    /** The storefront the tools work on. */ pub project: Option<String>, /** Grows whenever something recorded may have changed. */ pub stamp: u64,
    changes: Arc<Changes>, status: DeskStatus,
    errands: Vec<Errand>, lock: Option<Arc<Lock>>, throwaway: Option<Gone>,
}
impl Desk {
    /// This edition's own profile, made on the first run.
    pub fn open(place: &Place, clock: Clock) -> Res<Self> { Self::open_again(place, clock, false) }
    pub fn open_again(place: &Place, clock: Clock, safe: bool) -> Res<Self> {
        let root = place.checked()?;
        let lock = Lock::take(&root)?;
        prepare(&root)?;
        own_files(&root)?;
        Self::with(root, clock, false, Some(Arc::new(lock)), safe)
    }
    /// The same for a window: it is marked as a start, and in safe mode no agent, plugin or schedule runs.
    pub fn started(place: &Place, clock: Clock, safe: bool) -> Res<Self> {
        let root = place.checked()?;
        let lock = Lock::take(&root)?;
        prepare(&root)?;
        own_files(&root)?;
        let marks = Marks::begin(&root, clock.now());
        let mut d = Self::with(root, clock, false, Some(Arc::new(lock)), safe)?;
        d.marks = Some(marks);
        Ok(d)
    }
    /// The window has been open long enough for this start to count as finished.
    pub fn finish_start(&mut self) { if let Some(m) = self.marks.take() { m.finish(); } }
    /// Refuses in safe mode.
    pub fn not_when_safe(&self) -> Res<()> { if self.safe { fail!("{SAFE_WORDS}") } Ok(()) }
    /// A fresh profile that is removed again, for a picture or a test.
    pub fn throwaway(clock: Clock) -> Res<Self> {
        let at = std::env::temp_dir().join(format!("liminal-native-{}", ids::uuid()));
        let mut d = Self::open(&Place::at(at.join("closing-shift")), clock)?;
        d.throwaway = Some(Gone(at));
        Ok(d)
    }
    /// The tools of a private copy: everything can be read and nothing changed.
    pub fn looking(copy: &Path, clock: Clock) -> Res<Self> { Self::with(files::real(copy)?, clock, true, None, false) }
    fn with(root: PathBuf, clock: Clock, look: bool, lock: Option<Arc<Lock>>, safe: bool) -> Res<Self> {
        let worlds = Multiverse::open(&root, clock.clone()).map_err(|e| if look { e.error } else { Fail(safe_start::failure(&e, &root)) })?;
        let id = worlds.active_id().to_owned();
        let stores = Stores::open(&id, worlds.folder(&id), &clock, safe)?;
        let mut d = Self { engine: None, stores, worlds, root, clock, look, safe, marks: None, log: None, keep: Keep::default(), health: Health::default(), sky: Default::default(), rail: Rail::default(), project: None, stamp: 1, changes: Arc::default(), status: DeskStatus::default(), errands: vec![], lock, throwaway: None };
        d.settle_in()?;
        Ok(d)
    }
    fn settle_in(&mut self) -> Res<()> {
        self.status = DeskStatus::default();
        self.changes.listen(self.harness());
        self.project = self.mall()?.projects()?.first().and_then(|p| p["id"].as_str()).map(str::to_owned);
        if !self.look && !self.safe { let paused = self.paused()?; self.engine = Some(Engine::start(self.stores.folder.join("harness"), self.clock.clone(), paused, profiles::load_tasks(&self.root).tasks, self.changes.clone())?); }
        self.touched();
        Ok(())
    }
    pub fn stores(&self) -> &Stores { &self.stores }
    pub fn harness(&self) -> &Harness { &self.stores.harness }
    pub fn mall(&mut self) -> Res<&Mall> { let id = self.stores.id.clone(); self.worlds.get(&id) }
    /// The mall and the other stores together, for a store that reads the mall.
    pub fn both(&mut self) -> Res<(&Mall, &Stores)> { Ok((self.worlds.get(&self.stores.id)?, &self.stores)) }
    /// Night shifts still to come, in every world that is not archived.
    pub fn queued_shifts(&mut self) -> Res<i64> {
        let mut n = 0;
        for (id, _, archived) in self.reading()?.worlds { if !archived { n += self.worlds.get(&id)?.jobs()?.iter().filter(|j| reading::text(j, "status") == "queued").count() as i64; } }
        Ok(n)
    }
    pub fn worlds(&self) -> &Multiverse { &self.worlds }
    pub fn world(&self) -> &str { &self.stores.id }
    pub fn paused(&mut self) -> Res<bool> { self.mall()?.is_paused() }
    pub fn working(&self) -> Option<Working> { self.engine.as_ref().and_then(|e| e.seen.lock().ok().map(|s| s.clone())) }
    /// Every change goes through here first: a copy that is looked at refuses all of them.
    pub fn may(&self) -> Res<()> { if self.look { fail!("{LOOK_ONLY}") } Ok(()) }
    pub fn touched(&mut self) {
        self.stamp += 1;
        self.changes.wake();
        if let Some(e) = &self.engine { let _ = e.tell.send(Word::Wake); }
    }
    /// Installed once when the window takes ownership of this desk.
    pub fn on_change(&self, repaint: impl Fn() + Send + Sync + 'static) { let _ = self.changes.repaint.set(Box::new(repaint)); }
    pub fn refocused(&mut self) { self.status.last = None; }
    fn busy(&self) -> bool { !self.errands.is_empty() || self.harness().checks_running() > 0 || self.status.queued != Some(false) }
    /// Intermediate animation frames must not push the next check further into the future.
    pub fn repaint_after(&self, now: Instant) -> Duration {
        let delay = if self.busy() { ACTIVE } else { IDLE };
        self.status.last.map_or(Duration::ZERO, |t| delay.saturating_sub(now.saturating_duration_since(t)))
    }
    pub fn pulse(&mut self) -> bool { self.pulse_at(Instant::now()) }
    fn pulse_at(&mut self, now: Instant) -> bool {
        // A check started from this window is this handle's own to follow, even between reads.
        if self.harness().checks_running() > 0 && self.harness().poll_checks().unwrap_or(false) { self.stamp += 1; }
        // Clear before reading so a commit during the query still wakes the next frame.
        let changed = self.changes.dirty.swap(false, Ordering::AcqRel);
        if !changed && self.status.last.is_some_and(|t| now.saturating_duration_since(t) < ACTIVE) { return false; }
        self.status.last = Some(now);
        let read = self.harness().db().raw().prepare_cached(STATUS_SQL)
            .and_then(|mut q| q.query_row([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, bool>(1)?))));
        let Ok((events, queued)) = read else { self.status.queued = None; return false };
        self.status.queued = Some(queued);
        let new = events != self.status.events;
        if new { self.status.events = events; self.stamp += 1; }
        new
    }
    /// Asks something that takes a while: `work` runs on a thread of its own and must open its own stores.
    /// Its answer comes back under `key`. One question of a kind is out at a time.
    pub fn errand(&mut self, key: &str, work: impl FnOnce() -> Res<Value> + Send + 'static) -> Res<()> { self.sent(key, None, work) }
    /// The same for a question to a model: Stop All ends it, and what it answers after that is not taken.
    pub fn errand_until_stopped(&mut self, key: &str, work: impl FnOnce(&Stop) -> Res<Value> + Send + 'static) -> Res<()> {
        let stop = Stop::default();
        self.sent(key, Some(stop.clone()), move || work(&stop))
    }
    fn sent(&mut self, key: &str, stop: Option<Stop>, work: impl FnOnce() -> Res<Value> + Send + 'static) -> Res<()> {
        self.may()?;
        if self.out(key) { fail!("That is being asked already. Wait for its answer."); }
        let (say, hear) = mpsc::channel();
        let held = self.lock.clone();
        std::thread::Builder::new().name("errand".into()).spawn(move || { let _ = say.send(work()); drop(held); })?;
        self.errands.push(Errand { key: key.into(), hear, stop });
        Ok(())
    }
    pub fn out(&self, key: &str) -> bool { self.errands.iter().any(|e| e.key == key) }
    /// The answer, once.
    pub fn back(&mut self, key: &str) -> Option<Res<Value>> {
        let i = self.errands.iter().position(|e| e.key == key)?;
        let said = match self.errands[i].hear.try_recv() { Ok(x) => x, Err(mpsc::TryRecvError::Empty) => return None, Err(_) => Err(Fail::new("The answer was lost.")) };
        let e = self.errands.remove(i);
        self.touched();
        Some(if e.stop.as_ref().is_some_and(Stop::stopped) { Err(Fail::new("Dispatch was stopped, so the reply was not kept.")) } else { said })
    }
    pub fn reading(&self) -> Res<Reading> { reading::read(&self.root, Some(&self.stores.id), self.project.as_deref()) }

    /// How many tasks of agents may run at once, in every world of this profile.
    pub fn set_tasks(&mut self, tasks: i64) -> Res<()> {
        self.may()?;
        profiles::save_tasks(&self.root, &tasks.into())?;
        if let Some(e) = &self.engine { let _ = e.tell.send(Word::Tasks(tasks)); }
        self.touched();
        Ok(())
    }
    /// Stops or resumes everything in this world: checks, night work and agents.
    pub fn pause(&mut self, paused: bool) -> Res<()> {
        self.may()?;
        if !paused { self.not_when_safe()?; }
        if !paused && self.keep.writing { fail!("Files are being brought back from a backup. Wait for that to finish."); }
        if let (true, Some(e)) = (paused, &self.engine) { e.stop.stop(); }
        if paused { for s in self.errands.iter().filter_map(|e| e.stop.as_ref()) { s.stop(); } }
        if paused { self.stores.harness.stop_checks(); } // the ones started from this window
        self.mall()?.pause(paused)?;
        if let Some(e) = &self.engine { let _ = e.tell.send(if paused { Word::Stop } else { Word::Resume }); }
        self.touched();
        Ok(())
    }
    /// Shows another world. In an own profile it is remembered as the open one.
    pub fn enter(&mut self, id: &str) -> Res<()> {
        self.worlds.get(id)?;
        if self.stores.id == id { return Ok(()); }
        if self.keep.writing { fail!("Files are being brought back from a backup. Wait for that to finish."); }
        // The new world is opened whole before the old one is left.
        let next = Stores::open(id, self.worlds.folder(id), &self.clock, self.safe)?;
        if !self.look { self.worlds.switch(id)?; }
        self.engine = None;
        self.keep.left();
        self.rail = Rail::default();
        self.errands.clear(); // an answer for the world that was left is not this one's
        self.stores = next;
        self.settle_in()
    }
    pub fn create_world(&mut self, label: &str) -> Res<String> {
        self.may()?;
        let w = self.worlds.create(label)?;
        self.touched();
        Ok(w["label"].as_str().unwrap_or(label).to_owned())
    }
    pub fn archive_world(&mut self, id: &str) -> Res<()> {
        self.may()?;
        if self.stores.id == id && id != DEFAULT { self.enter(DEFAULT)?; } // its stores are closed before it is put away
        self.worlds.archive(id)?;
        self.touched();
        Ok(())
    }
    /// Takes in a world that was made whole beside the profile. It is paused.
    pub fn adopt_world(&mut self, from: &Path, label: &str) -> Res<String> {
        self.may()?;
        let w = self.worlds.adopt(|to| { fs::rename(from, to)?; Ok(()) }, label)?;
        self.touched();
        Ok(w["label"].as_str().unwrap_or(label).to_owned())
    }
    pub fn restore_world(&mut self, id: &str) -> Res<()> { self.may()?; self.worlds.restore(id)?; self.touched(); Ok(()) }
    pub fn stop_all_worlds(&mut self) -> Res<()> {
        self.may()?;
        if !self.paused()? { self.pause(true)?; }
        self.worlds.stop_all()?;
        self.touched();
        Ok(())
    }
}
// Bringing a copy in

/// How many rows each table of a new world has. The records of what happened are left out: stopping
/// and resuming an empty world leaves it empty.
fn rows_of(folder: &Path) -> Res<Value> {
    let mut out = json!({});
    for store in STORES {
        if !folder.join(store).is_file() { continue; }
        let db = liminal_base::Db::open(&folder.join(store))?;
        for t in db.all("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'", &[])? {
            let name = t["name"].as_str().unwrap_or("").to_owned();
            let quiet = matches!(name.as_str(), "events" | "audit" | "runtime");
            let n = if quiet { 0 } else { db.int(&format!("SELECT COUNT(*) n FROM \"{}\"", name.replace('"', "\"\"")), &[])? };
            if n > 0 { out[format!("{store}/{name}")] = n.into(); }
        }
    }
    if folder.join("housing.db").is_file() { out["layout"] = LayoutStore::open(folder)?.current()?.json(); }
    Ok(out)
}
fn untouched(root: &Path, clock: &Clock) -> Res<bool> {
    let all = Multiverse::open(root, clock.clone()).map_err(|e| e.error)?;
    if all.worlds().len() > 1 { return Ok(false); }
    if ["station.json", crate::railway::FILE].iter().any(|f| root.join(f).is_file()) { return Ok(false); } // quests, focus sessions and the worlds of the railway are the owner's own words
    drop(all);
    let fresh = Desk::throwaway(clock.clone())?;
    let (ours, new) = (rows_of(root)?, rows_of(&fresh.root)?);
    // A profile that was made and closed again at once may lack a store; it can never hold more.
    Ok(ours.as_object().into_iter().flatten().all(|(k, v)| new.get(k) == Some(v)))
}
/// Validate the copied database files before anything is adopted. This only opens the
/// private staging folder; SQLite may recover its copy of the WAL, never the legacy source.
fn check_staged_databases(folder: &Path) -> Res<()> {
    for store in STORES {
        let file = folder.join(store);
        match fs::symlink_metadata(&file) {
            Err(e) if files::missing(&e) => {
                if fs::symlink_metadata(folder.join(format!("{store}-wal"))).is_ok() {
                    fail!("The copied profile has a WAL without its database ({store}). Nothing was adopted.");
                }
                continue;
            }
            Err(e) => return Err(e.into()),
            Ok(m) if !m.is_file() || m.len() == 0 => fail!("The copied database ({store}) is not usable. Nothing was adopted."),
            Ok(_) => {}
        }
        let ok = liminal_base::Db::read_only(&file)
            .and_then(|db| db.value("PRAGMA quick_check(1)", &[]))
            .is_ok_and(|v| v == "ok");
        if !ok { fail!("The copied database ({store}) failed its integrity check. Nothing was adopted."); }
    }
    Ok(())
}
/// Keep the earlier native folder until the replacement has actually opened. The caller
/// holds the profile's external lock through this entire operation.
fn promote_copy<T>(root: &Path, next: &Path, old: &Path, open: impl FnOnce() -> Res<T>) -> Res<T> {
    fs::rename(root, old)?;
    if let Err(error) = fs::rename(next, root) {
        fs::rename(old, root)?;
        let _ = fs::remove_dir_all(next);
        return Err(error.into());
    }
    match open() {
        Ok(value) => {
            let _ = fs::remove_dir_all(old);
            Ok(value)
        }
        Err(error) => {
            // Neither folder is erased if moving it back fails. The user can recover
            // from .before, and the normal startup can recover it if root is absent.
            if fs::rename(root, next).is_err() || fs::rename(old, root).is_err() {
                fail!("The imported profile could not open and rollback could not finish. The earlier profile is preserved in the .before folder.");
            }
            let _ = fs::remove_dir_all(next);
            Err(error)
        }
    }
}
/// Takes a private copy into this edition's own folder. Only an untouched folder is replaced.
pub fn bring_in(copy: &Path, place: &Place, clock: &Clock) -> Res<Desk> {
    let root = place.checked()?;
    let lock = Arc::new(Lock::take(&root)?);
    prepare(&root)?;
    own_files(&root)?;
    if !untouched(&root, clock)? { fail!("Your native profile already holds work of its own, so this copy was not brought in. Nothing was changed."); }
    let (next, old) = (beside(&root, ".incoming"), beside(&root, ".before"));
    if reading::ordinary_folder_present(&old)? { fail!("An earlier native profile remains in the .before folder. Check or recover it before bringing in another copy."); }
    if reading::ordinary_folder_present(&next)? {
        if !reading::private_file_present(&next.join(MARK))? { fail!("The incoming folder was not made by this edition. Move it, then try again."); }
        fs::remove_dir_all(&next)?;
    }
    files::make_private_dir(&next)?;
    files::create_new(&next.join(MARK), "{\"edition\":\"native\",\"version\":1}\n")?;
    let filled = || -> Res<()> {
        let taken = next.join("profile");
        reading::copy(copy, &taken)?;
        let mut worlds = vec![taken.clone()];
        if taken.join(".multiverse").is_dir() { for e in fs::read_dir(taken.join(".multiverse"))? { let e = e?; if e.file_type()?.is_dir() { worlds.push(e.path()); } } }
        for w in &worlds { check_staged_databases(w)?; }
        for w in &worlds { ungrant(w, clock)?; }
        for e in fs::read_dir(&taken)? { let e = e?; fs::rename(e.path(), next.join(e.file_name()))?; }
        fs::remove_dir(&taken)?;
        if root.join("display.json").is_file() { fs::copy(root.join("display.json"), next.join("display.json"))?; } // comfort choices are this window's own
        let _ = fs::remove_file(next.join("weather-location.json")); // a place is sent from here only after a yes given here
        Multiverse::open(&next, clock.clone()).map_err(|e| e.error)?;
        Ok(())
    };
    if let Err(e) = filled() { let _ = fs::remove_dir_all(&next); return Err(e); }
    promote_copy(&root, &next, &old, || Desk::with(root.clone(), clock.clone(), false, Some(lock.clone()), false))
}
/// Nothing that was allowed, running or waiting in the other edition is allowed, running or waiting here.
fn ungrant(folder: &Path, clock: &Clock) -> Res<()> {
    if folder.join("mall.db").is_file() {
        let m = Mall::open(folder, clock.clone())?;
        m.pause(true)?;
        for j in m.db().all("SELECT id FROM night_jobs WHERE status='queued'", &[])? { m.cancel_job(js::safe_int(&j["id"]).unwrap_or(0))?; }
    }
    if !folder.join("harness/harness.db").is_file() { return Ok(()); }
    let h = Harness::open(&folder.join("harness"), clock.clone(), How { expire: false, attach: true })?;
    let (db, now) = (h.db(), Value::from(h.now()));
    h.events.transaction(|| {
        for a in db.all("SELECT a.id, a.task_id, t.agent_id FROM approvals a JOIN tasks t ON t.id=a.task_id WHERE a.status IN ('pending','approved')", &[])? {
            db.run("UPDATE approvals SET status='void', decided_at=? WHERE id=?", &[now.clone(), a["id"].clone()])?;
            h.events.append("approval.decided", json!({ "approvalId": a["id"], "decision": "void" }), About { agent: a["agent_id"].as_str(), task: a["task_id"].as_str() })?;
        }
        db.run("UPDATE tool_calls SET state='error', output=?, updated_at=? WHERE state IN ('planned','pending','approved','denied','waiting','running')", &[BROUGHT.into(), now.clone()])?;
        for t in db.all("SELECT id, agent_id FROM tasks WHERE status IN ('queued','running','approval','waiting')", &[])? {
            db.run("UPDATE tasks SET status='cancelled', error=?, finished_at=?, updated_at=? WHERE id=?", &[BROUGHT.into(), now.clone(), now.clone(), t["id"].clone()])?;
            h.events.append("task.state", json!({ "status": "cancelled", "reason": BROUGHT }), About { agent: t["agent_id"].as_str(), task: t["id"].as_str() })?;
        }
        for a in db.all("SELECT id FROM agents WHERE fired_at IS NULL AND state NOT IN ('idle','completed','failed','offline')", &[])? {
            db.run("UPDATE agents SET state='idle', updated_at=? WHERE id=?", &[now.clone(), a["id"].clone()])?;
            h.events.append("agent.state", json!({ "state": "idle", "reason": "Brought in from a copy." }), About { agent: a["id"].as_str(), task: None })?;
        }
        // Access given to programs, machines, plugins and timers is given again here, or not at all.
        for sql in ["UPDATE workflow_steps SET status='cancelled' WHERE status IN ('pending','running','waiting')", "UPDATE workflow_runs SET status='cancelled' WHERE status IN ('running','waiting')", "UPDATE workflows SET enabled=0", "DELETE FROM workflow_watch",
            "UPDATE plans SET status='stopped' WHERE status='active'", "UPDATE mcp_grants SET status='revoked', secret_hash=NULL WHERE status='active'", "UPDATE mcp_requests SET status='void' WHERE status IN ('pending','approved')",
            "UPDATE workers SET status='revoked' WHERE status='active'", "UPDATE worker_jobs SET status='abandoned' WHERE status IN ('queued','leased')", "UPDATE plugins SET enabled=0"] { db.run(sql, &[])?; }
        Ok(())
    })?;
    // The copy holds records, not the files agents wrote; their folders start empty.
    for p in h.projects()? { fs::create_dir_all(&p.workspace)?; }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Room(PathBuf);
    impl Room { fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-place-{}", ids::uuid())); fs::create_dir_all(&at).unwrap(); Self(files::real(&at).unwrap()) } }
    impl Drop for Room { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
    fn refused(root: &Path, desktop: &[&Path]) -> String { Desk::open(&Place { root: root.into(), desktop: desktop.iter().map(|p| p.to_path_buf()).collect() }, Clock::system()).err().expect("refused").0 }


    fn status_runs(d: &Desk) -> i32 {
        d.harness().db().raw().prepare_cached(STATUS_SQL).unwrap().get_status(rusqlite::StatementStatus::Run)
    }

    #[test]
    fn animation_and_chat_share_one_status_read_per_interval() {
        let r = Room::new();
        for hz in [30, 60, 120] {
            let mut d = Desk::open_again(&Place::at(r.0.join(hz.to_string())), Clock::system(), true).unwrap();
            let start = Instant::now();
            for frame in 0..hz * 60u64 {
                let now = start + Duration::from_nanos(frame * 1_000_000_000 / hz);
                d.pulse_at(now);
                assert!(!d.busy());
                d.pulse_at(now); // Switchboard asks again during the same frame.
            }
            assert_eq!(status_runs(&d), 300, "{hz} redraws per second");
            // Once animation stops the window can sleep for the full idle interval.
            let mut now = start + Duration::from_secs(60);
            for _ in 0..40 {
                d.pulse_at(now);
                assert_eq!(d.repaint_after(now), IDLE);
                now += IDLE;
            }
            assert_eq!(status_runs(&d), 340);
        }
    }

    #[test]
    fn committed_work_wakes_once_and_the_queue_belongs_to_one_world() {
        let r = Room::new();
        let mut d = Desk::open_again(&Place::at(r.0.join("native")), Clock::system(), true).unwrap();
        let t = Instant::now();
        d.pulse_at(t);
        let (send, recv) = mpsc::channel();
        d.on_change(move || { let _ = send.send(()); });
        let h = d.harness();
        let rejected: Res<()> = h.events.transaction(|| {
            h.events.append("project.created", json!({"name":"Rolled back"}), About::default())?;
            fail!("Roll back.")
        });
        assert!(rejected.is_err() && recv.try_recv().is_err());
        let agent = h.create_agent(&json!({"name":"Test", "provider":{"kind":"scripted", "script":[{"say":"Done."}]}})).unwrap();
        let project = h.create_project(&json!({"name":"Desk"})).unwrap();
        let task = h.create_task(&json!({"projectId":project.id, "agentId":agent.id, "title":"Test", "goal":"Wait."})).unwrap();
        assert_eq!(recv.try_iter().count(), 1);
        assert!(d.pulse_at(t) && d.busy());
        assert_eq!(d.repaint_after(t + Duration::from_millis(125)), Duration::from_millis(75));
        d.create_world("Annex").unwrap();
        let annex = d.worlds().worlds()[1].id.clone();
        d.enter(&annex).unwrap();
        d.pulse_at(t);
        assert_eq!(d.repaint_after(t), IDLE);
        d.enter(DEFAULT).unwrap();
        assert!(d.pulse_at(t) && d.busy());
        d.harness().cancel_task(&task.id).unwrap();
        assert!(d.pulse_at(t) && !d.busy());
    }

    #[test]
    fn other_connections_are_seen_on_schedule_on_focus_and_after_a_read_error() {
        let r = Room::new();
        let mut d = Desk::open_again(&Place::at(r.0.join("native")), Clock::system(), true).unwrap();
        let other = Harness::open(&d.stores.folder.join("harness"), Clock::system(), How { expire: false, attach: false }).unwrap();
        let write = || other.events.append("project.created", json!({"name":"External"}), About::default()).unwrap().id;
        let t = Instant::now();
        d.pulse_at(t);
        write();
        assert!(!d.pulse_at(t + ACTIVE / 2));
        assert_eq!(d.repaint_after(t + ACTIVE / 2), IDLE - ACTIVE / 2);
        assert!(d.pulse_at(t + ACTIVE));
        let seen = write();
        d.refocused();
        assert!(d.pulse_at(t + ACTIVE));
        let latest = write();
        d.harness().db().exec("CREATE TEMP VIEW events AS SELECT * FROM missing_table").unwrap();
        let due = t + ACTIVE + IDLE;
        assert!(!d.pulse_at(due));
        assert_eq!((d.status.events, d.repaint_after(due)), (seen, ACTIVE));
        d.harness().db().exec("DROP VIEW temp.events").unwrap();
        assert!(!d.pulse_at(due));
        assert!(d.pulse_at(due + ACTIVE));
        assert_eq!(d.status.events, latest);
    }

    #[test]
    fn stop_and_resume_wake_the_window_without_waiting_for_the_timer() {
        let mut d = Desk::throwaway(Clock::system()).unwrap();
        let t = Instant::now();
        d.pulse_at(t);
        let (send, recv) = mpsc::channel();
        d.on_change(move || { let _ = send.send(()); });
        for pause in [true, false] {
            let before = d.status.events;
            d.pause(pause).unwrap();
            assert_eq!(d.paused().unwrap(), pause);
            // Only process redraws requested by the desk or runner. The poll clock never advances.
            let end = Instant::now() + Duration::from_secs(10);
            loop {
                recv.recv_timeout(end.saturating_duration_since(Instant::now())).expect("missing wake after Stop All or Resume");
                d.pulse_at(t);
                if d.harness().events.list(before, 100, None).unwrap().iter().any(|e|
                    e.id <= d.status.events && e.kind == "harness.stop" && e.data["stopped"] == pause) { break; }
            }
        }
    }

    #[test]
    fn staged_store_integrity_refuses_invalid_db_and_orphan_wal() {
        let r = Room::new();
        let file = r.0.join("mall.db");
        let db = liminal_base::Db::open(&file).unwrap();
        db.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY); INSERT INTO fixture VALUES(1);").unwrap();
        drop(db);
        assert!(check_staged_databases(&r.0).is_ok());
        fs::write(r.0.join("staff.db"), b"not a SQLite database").unwrap();
        assert!(check_staged_databases(&r.0).unwrap_err().0.contains("staff.db"));
        fs::remove_file(r.0.join("staff.db")).unwrap();
        fs::write(r.0.join("staff.db-wal"), b"orphan").unwrap();
        assert!(check_staged_databases(&r.0).unwrap_err().0.contains("WAL without its database"));
    }
    #[test]
    fn promote_copy_keeps_previous_profile_until_open_succeeds() {
        let r = Room::new();
        let root = r.0.join("native");
        let next = r.0.join("incoming");
        let old = r.0.join("before");
        fs::create_dir(&root).unwrap();
        fs::write(root.join("fixture"), "before").unwrap();
        fs::create_dir(&next).unwrap();
        fs::write(next.join("fixture"), "after").unwrap();
        let result: Res<()> = promote_copy(&root, &next, &old, || {
            assert_eq!(fs::read_to_string(root.join("fixture")).unwrap(), "after");
            assert_eq!(fs::read_to_string(old.join("fixture")).unwrap(), "before");
            Err(Fail::new("injected open failure"))
        });
        assert_eq!(result.unwrap_err().0, "injected open failure");
        assert_eq!(fs::read_to_string(root.join("fixture")).unwrap(), "before");
        assert!(!next.exists() && !old.exists());
        fs::create_dir(&next).unwrap();
        fs::write(next.join("fixture"), "after").unwrap();
        promote_copy(&root, &next, &old, || {
            assert_eq!(fs::read_to_string(old.join("fixture")).unwrap(), "before");
            Ok(())
        }).unwrap();
        assert_eq!(fs::read_to_string(root.join("fixture")).unwrap(), "after");
        assert!(!next.exists() && !old.exists());
    }

    #[test]
    fn the_folder_comes_from_the_computer_or_from_the_owner() {
        let of = |pairs: &'static [(&str, &str)]| Place::from(move |k| pairs.iter().find(|p| p.0 == k).map(|p| p.1.into())).map(|p| p.root);
        if cfg!(all(unix, not(target_os = "macos"))) {
            assert_eq!(of(&[("HOME", "/home/a")]).unwrap(), Path::new("/home/a/.config/liminal-os-native/closing-shift"));
            assert_eq!(of(&[("HOME", "/home/a"), ("XDG_CONFIG_HOME", "/x")]).unwrap(), Path::new("/x/liminal-os-native/closing-shift"));
        }
        assert_eq!(of(&[("HOME", "/home/a"), ("APPDATA", "/r"), ("LIMINAL_NATIVE_PROFILE", "/mine")]).unwrap(), Path::new("/mine"));
        assert!(of(&[]).is_err());
    }
    #[test]
    fn a_first_run_makes_a_profile_and_the_next_one_finds_it() {
        let r = Room::new();
        let p = Place::at(r.0.join("a/closing-shift"));
        let mut d = Desk::open(&p, Clock::system()).unwrap();
        d.create_world("Kept").unwrap();
        drop(d);
        let d = Desk::open(&p, Clock::system()).unwrap();
        assert_eq!(d.worlds().worlds().iter().map(|w| w.label.as_str()).collect::<Vec<_>>(), ["Closing Shift", "Kept"]);
    }
    #[test]
    fn a_closed_window_gives_the_profile_up_though_a_starting_program_still_holds_the_file() {
        let r = Room::new();
        let first = Lock::take(&r.0.join("shift")).unwrap();
        let copy = first.file.try_clone().unwrap();
        assert!(Lock::take(&r.0.join("shift")).is_err());
        drop(first);
        Lock::take(&r.0.join("shift")).unwrap();
        drop(copy);
    }
    #[test]
    fn the_desktop_editions_folder_is_refused_by_name_by_link_and_around_it() {
        let r = Room::new();
        let theirs = r.0.join(DESKTOP).join("closing-shift");
        fs::create_dir_all(&theirs).unwrap();
        let other = r.0.join("elsewhere");
        fs::create_dir_all(&other).unwrap();
        for root in [&theirs, &theirs.join("deeper/still"), &r.0.join(DESKTOP)] { assert_eq!(refused(root, &[]), NOT_OURS, "{}", root.display()); }
        // Windows works out the ".." from the text alone, so there the path is already the desktop folder by name.
        assert_eq!(refused(&r.0.join("no-such/..").join(DESKTOP), &[]), if cfg!(windows) { NOT_OURS } else { "Give the profile folder as a plain path." });
        for root in [&other, &other.join("inside"), &r.0] { assert_eq!(refused(root, &[&other]), NOT_OURS, "{}", root.display()); }
        #[cfg(unix)]
        {
            let link = r.0.join("mine");
            std::os::unix::fs::symlink(&theirs, &link).unwrap();
            assert_eq!(refused(&link, &[]), NOT_OURS);
            assert_eq!(refused(&link.join("new"), &[]), NOT_OURS);
            let lost = r.0.join("lost");
            std::os::unix::fs::symlink(r.0.join("nowhere"), &lost).unwrap();
            assert_eq!(refused(&lost, &[]), "That path is a link that leads nowhere, so it was not used.");
        }
        assert!(fs::read_dir(&theirs).unwrap().next().is_none() && fs::read_dir(&other).unwrap().next().is_none(), "a refusal writes nothing there");
    }
    #[test]
    fn a_folder_with_files_of_others_is_left_alone() {
        let r = Room::new();
        let at = r.0.join("p");
        fs::create_dir_all(&at).unwrap();
        fs::write(at.join("mall.db"), "theirs").unwrap();
        assert!(refused(&at, &[]).contains("already holds files that the native edition did not make"));
        assert_eq!((fs::read_dir(&at).unwrap().count(), fs::read_to_string(at.join("mall.db")).unwrap().as_str()), (1, "theirs"));
    }
    #[cfg(unix)]
    #[test]
    fn a_store_that_leads_into_another_folder_is_never_written() {
        let r = Room::new();
        let p = Place::at(r.0.join("p"));
        drop(Desk::open(&p, Clock::system()).unwrap());
        let theirs = r.0.join("staff.db");
        fs::write(&theirs, "theirs").unwrap();
        for hard in [true, false] {
            let _ = fs::remove_file(p.root.join("staff.db"));
            if hard { fs::hard_link(&theirs, p.root.join("staff.db")).unwrap(); } else { std::os::unix::fs::symlink(&theirs, p.root.join("staff.db")).unwrap(); }
            assert!(refused(&p.root, &[]).contains("is a link to another file"));
        }
        assert_eq!(fs::read_to_string(&theirs).unwrap(), "theirs");
    }
    #[test]
    fn one_window_at_a_time_and_a_lock_left_by_a_crash_keeps_no_one_out() {
        let r = Room::new();
        let p = Place::at(r.0.join("p"));
        fs::write(r.0.join("p.lock"), "left by a crash").unwrap();
        let first = Desk::open(&p, Clock::system()).unwrap();
        assert_eq!(refused(&p.root, &[]), "Another LIMINAL OS native window has this profile open. Close it first; only one window may work in it at a time.");
        drop(first);
        assert!(r.0.join("p.lock").is_file());
        drop(Desk::open(&p, Clock::system()).unwrap());
    }
    #[test]
    fn a_move_cut_short_leaves_the_earlier_profile() {
        let r = Room::new();
        let p = Place::at(r.0.join("p"));
        let mut d = Desk::open(&p, Clock::system()).unwrap();
        d.create_world("Kept").unwrap();
        drop(d);
        fs::rename(&p.root, r.0.join("p.before")).unwrap();
        assert_eq!(Desk::open(&p, Clock::system()).unwrap().worlds().worlds().len(), 2);
    }
    #[cfg(unix)]
    #[test]
    fn a_linked_before_folder_cannot_be_promoted_as_a_native_profile() {
        let r = Room::new();
        let outside = r.0.join("outside");
        let place = Place::at(r.0.join("native"));
        drop(Desk::open(&Place::at(outside.clone()), Clock::system()).unwrap());
        let sentinel = outside.join("sentinel");
        fs::write(&sentinel, "outside").unwrap();
        let old = beside(&place.root, ".before");
        std::os::unix::fs::symlink(&outside, &old).unwrap();
        assert!(Desk::open(&place, Clock::system()).is_err());
        assert!(!place.root.exists());
        assert!(fs::symlink_metadata(&old).unwrap().file_type().is_symlink());
        assert_eq!(fs::read_to_string(sentinel).unwrap(), "outside");
    }
    #[cfg(any(unix, windows))]
    #[test]
    fn a_linked_rollback_journal_is_refused_without_opening_the_native_stores() {
        let r = Room::new();
        let place = Place::at(r.0.join("native"));
        drop(Desk::open(&place, Clock::system()).unwrap());
        let outside = r.0.join("outside-journal");
        fs::write(&outside, "outside").unwrap();
        let linked = place.root.join("staff.db-journal");
        fs::hard_link(&outside, &linked).unwrap();
        assert!(refused(&place.root, &[]).contains("staff.db-journal"));
        assert_eq!(fs::read_to_string(&outside).unwrap(), "outside");
        assert_eq!(fs::read_to_string(&linked).unwrap(), "outside");
        fs::remove_file(linked).unwrap();
        assert!(Desk::open(&place, Clock::system()).is_ok());
    }
    #[cfg(any(unix, windows))]
    #[test]
    fn a_linked_recovery_marker_is_refused_before_renaming_the_folder() {
        let r = Room::new();
        let place = Place::at(r.0.join("native"));
        let outside = r.0.join("outside-marker");
        fs::write(&outside, "{\"edition\":\"native\",\"version\":1}").unwrap();
        let old = beside(&place.root, ".before");
        fs::create_dir(&old).unwrap();
        fs::hard_link(&outside, old.join(MARK)).unwrap();
        assert!(Desk::open(&place, Clock::system()).is_err());
        assert!(!place.root.exists());
        assert!(old.join(MARK).is_file());
        assert_eq!(fs::read_to_string(&outside).unwrap(), "{\"edition\":\"native\",\"version\":1}");
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn a_linked_world_catalogue_is_refused_before_loading_the_profile() {
        let r = Room::new();
        let place = Place::at(r.0.join("native"));
        let mut d = Desk::open(&place, Clock::system()).unwrap();
        d.create_world("Kept").unwrap();
        drop(d);
        let catalogue = place.root.join(".multiverse/catalogue.json");
        let outside = r.0.join("outside-catalogue");
        let original = fs::read(&catalogue).unwrap();
        fs::rename(&catalogue, &outside).unwrap();
        fs::hard_link(&outside, &catalogue).unwrap();
        assert!(Desk::open(&place, Clock::system()).is_err());
        assert_eq!(fs::read(&outside).unwrap(), original);
        fs::remove_file(&catalogue).unwrap();
        fs::rename(&outside, &catalogue).unwrap();
        assert_eq!(Desk::open(&place, Clock::system()).unwrap().worlds().worlds().len(), 2);
    }

}
