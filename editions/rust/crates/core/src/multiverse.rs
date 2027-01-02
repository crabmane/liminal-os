//! Every world of a profile (src/core/multiverse.js). The first world is the profile folder itself;
//! the others live under `.multiverse`, listed in `catalogue.json`.
use crate::mall::Mall;
use liminal_base::{fail, files, ids, js, json, Clock, Fail, Res, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT: &str = "default";
pub const DEFAULT_LABEL: &str = "Closing Shift";
const WORLD_CAP: usize = 12;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct World { pub id: String, pub label: String, pub legacy: bool, pub archived: bool }
impl World { fn json(&self) -> Value { json!({"id": self.id, "label": self.label, "legacy": self.legacy, "archived": self.archived}) } }

/// What could not be opened, for the message shown before any window exists.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Broken { List, World { label: String, missing: bool } }
#[derive(Clone, Debug)]
pub struct OpenFail { pub error: Fail, pub what: Broken }

pub struct Multiverse { root: PathBuf, dir: PathBuf, clock: Clock, worlds: Vec<World>, malls: HashMap<String, Mall>, active: String }

fn world_id(id: &str) -> bool {
    let b = id.as_bytes();
    b.len() == 36 && b.iter().enumerate().all(|(i, c)| match i {
        8 | 13 | 18 | 23 => *c == b'-', 14 => *c == b'4', 19 => b"89ab".contains(c), _ => c.is_ascii_digit() || (b'a'..=b'f').contains(c) })
}
pub(crate) fn valid_id(id: &str) -> bool { id == DEFAULT || world_id(id) }
/// Control and format characters (`\p{Cc}\p{Cf}`), which never show in a name.
pub fn hidden(c: char) -> bool {
    c.is_control() || matches!(c as u32, 0xad | 0x600..=0x605 | 0x61c | 0x6dd | 0x70f | 0x890..=0x891 | 0x8e2 | 0x180e | 0x200b..=0x200f | 0x202a..=0x202e
        | 0x2060..=0x2064 | 0x2066..=0x206f | 0xfeff | 0xfff9..=0xfffb | 0x110bd | 0x110cd | 0x13430..=0x1343f | 0x1bca0..=0x1bca3 | 0x1d173..=0x1d17a | 0xe0001 | 0xe0020..=0xe007f)
}
fn label_for(label: &str) -> Res<String> {
    let clean = js::trim(label);
    if clean.is_empty() || clean.chars().count() > 48 || clean.chars().any(hidden) { fail!("Use a world name of 1–48 visible characters."); }
    Ok(clean.to_owned())
}
fn check_directory(p: &Path) -> Res<()> {
    let st = fs::symlink_metadata(p)?;
    if !st.is_dir() || !crate::reading::ordinary_folder_present(p).unwrap_or(false) || files::real(p)? != p { fail!("World storage was redirected."); }
    Ok(())
}
fn check_existing_file(p: &Path, max: u64) -> Res<bool> {
    let st = match fs::symlink_metadata(p) { Ok(s) => s, Err(e) if files::missing(&e) => return Ok(false), Err(e) => return Err(e.into()) };
    if !st.is_file() || st.len() > max || !crate::reading::private_file_present(p).unwrap_or(false) { fail!("World storage is not a private regular file."); }
    Ok(true)
}

impl Multiverse {
    pub fn open(profile: &Path, clock: Clock) -> Result<Self, OpenFail> {
        let list = |error| OpenFail { error, what: Broken::List };
        let start = || -> Res<Self> {
            fs::create_dir_all(profile)?;
            let root = files::real(profile)?;
            let dir = root.join(".multiverse");
            if let Err(e) = files::make_private_dir(&dir) { if e.kind() != std::io::ErrorKind::AlreadyExists { return Err(e.into()); } }
            check_directory(&dir)?;
            Ok(Self { root, dir, clock, worlds: Vec::new(), malls: HashMap::new(), active: DEFAULT.into() })
        };
        let mut m = start().map_err(list)?;
        m.read()?;
        for id in [DEFAULT.to_owned(), m.active.clone()] {
            let label = m.worlds.iter().find(|w| w.id == id).map_or(String::new(), |w| w.label.clone());
            m.get(&id).map_err(|error| OpenFail { error, what: Broken::World { label, missing: false } })?;
        }
        Ok(m)
    }
    fn read(&mut self) -> Result<(), OpenFail> {
        let list = |error| OpenFail { error, what: Broken::List };
        let file = self.dir.join("catalogue.json");
        let mut state = json!({"version": 1, "activeId": DEFAULT, "worlds": []});
        if check_existing_file(&file, 16 * 1024).map_err(list)? {
            state = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(|| list(Fail::new("World catalogue is unreadable. Restore it from a known backup.")))?;
        }
        let active = state["activeId"].as_str().filter(|a| valid_id(a) && state["version"] == 1);
        let (Some(active), Some(items)) = (active, state["worlds"].as_array().filter(|w| w.len() < WORLD_CAP)) else { return Err(list(Fail::new("Unrecognized world catalogue."))) };
        self.worlds.push(World { id: DEFAULT.into(), label: DEFAULT_LABEL.into(), legacy: true, archived: false });
        for item in items {
            let Some(id) = item["id"].as_str().filter(|id| valid_id(id) && !self.worlds.iter().any(|w| w.id == *id)) else { return Err(list(Fail::new("World catalogue contains an invalid or repeated world."))) };
            let label = item["label"].as_str().ok_or_else(|| Fail::new("Enter a name for this world.")).and_then(label_for).map_err(list)?;
            if !matches!(item.get("archived"), None | Some(Value::Bool(_))) { return Err(list(Fail::new("Invalid world archive state."))); }
            self.worlds.push(World { id: id.into(), label: label.clone(), legacy: false, archived: item["archived"] == true });
            let folder = self.folder(id);
            check_directory(&folder).map_err(|error| OpenFail { error, what: Broken::World { label, missing: !folder.exists() } })?;
        }
        if !self.worlds.iter().any(|w| w.id == active && !w.archived) { return Err(list(Fail::new("The saved active world no longer exists."))); }
        self.active = active.into();
        Ok(())
    }
    pub fn folder(&self, id: &str) -> PathBuf { if id == DEFAULT { self.root.clone() } else { self.dir.join(id) } }
    fn at(&self, id: &str) -> Res<usize> { self.worlds.iter().position(|w| w.id == id).ok_or_else(|| Fail::new("Unknown world.")) }
    fn persist(&self) -> Res<()> {
        check_directory(&self.dir)?;
        let file = self.dir.join("catalogue.json");
        check_existing_file(&file, 16 * 1024)?;
        let worlds: Vec<Value> = self.worlds.iter().filter(|w| !w.legacy).map(|w| json!({"id": w.id, "label": w.label, "archived": w.archived})).collect();
        files::replace(&file, &(js::stringify(&json!({"version": 1, "activeId": self.active, "worlds": worlds})) + "\n"))
    }
    pub fn active_id(&self) -> &str { &self.active }
    pub fn worlds(&self) -> &[World] { &self.worlds }
    pub fn active(&mut self) -> Res<&Mall> { let id = self.active.clone(); self.get(&id) }
    /// The mall of a world, opened when first asked for. Each world folder has its own.
    pub fn get(&mut self, id: &str) -> Res<&Mall> {
        let at = self.at(id)?;
        if self.worlds[at].archived { fail!("Restore this archived world before opening it."); }
        if !self.malls.contains_key(id) {
            let folder = self.folder(id);
            check_directory(&folder)?;
            for name in ["mall.db", "mall.db-wal", "mall.db-shm", "mall.db-journal"] { check_existing_file(&folder.join(name), u64::MAX)?; }
            self.malls.insert(id.into(), Mall::open(&folder, self.clock.clone())?);
        }
        Ok(&self.malls[id])
    }
    pub fn list(&self) -> Value { json!({"activeId": self.active, "worlds": self.worlds.iter().map(World::json).collect::<Vec<_>>()}) }
    pub fn create(&mut self, label: &str) -> Res<Value> {
        if self.worlds.len() >= WORLD_CAP { fail!("This installation already has 12 worlds."); }
        let name = label_for(label)?;
        if self.worlds.iter().any(|w| w.label.to_lowercase() == name.to_lowercase()) { fail!("A world already has that name."); }
        let id = ids::uuid();
        check_directory(&self.dir)?;
        files::make_private_dir(&self.folder(&id))?;
        let world = World { id: id.clone(), label: name, legacy: false, archived: false };
        self.worlds.push(world.clone());
        // A new world starts paused and needs an explicit Resume. On an error its folder is kept:
        // it may hold records that explain what went wrong.
        if let Err(e) = self.get(&id).and_then(|m| m.pause(true)).and_then(|_| self.persist()) {
            self.malls.remove(&id);
            self.worlds.pop();
            return Err(e);
        }
        Ok(world.json())
    }
    /// Adds a world whose folder `make` fills, such as a restored backup. The folder does not exist
    /// yet when `make` is called, and is removed again if what it made cannot be opened.
    pub fn adopt(&mut self, make: impl FnOnce(&Path) -> Res<()>, label: &str) -> Res<Value> {
        if self.worlds.len() >= WORLD_CAP { fail!("This installation already has 12 worlds."); }
        let name = label_for(label)?;
        if self.worlds.iter().any(|w| w.label.to_lowercase() == name.to_lowercase()) { fail!("A world already has that name."); }
        check_directory(&self.dir)?;
        let id = ids::uuid();
        let folder = self.folder(&id);
        make(&folder)?;
        let world = World { id: id.clone(), label: name, legacy: false, archived: false };
        self.worlds.push(world.clone());
        if let Err(e) = self.get(&id).and_then(|m| m.pause(true)).and_then(|_| self.persist()) {
            self.malls.remove(&id);
            self.worlds.pop();
            match fs::symlink_metadata(&folder) { Ok(m) if m.is_dir() => fs::remove_dir_all(&folder)?, Ok(_) => fs::remove_file(&folder)?, Err(_) => {} }
            return Err(e);
        }
        Ok(world.json())
    }
    pub fn switch(&mut self, id: &str) -> Res<Value> {
        self.get(id)?;
        if self.active != id {
            let previous = std::mem::replace(&mut self.active, id.into());
            if let Err(e) = self.persist() { self.active = previous; return Err(e); }
        }
        Ok(self.list())
    }
    pub fn archive(&mut self, id: &str) -> Res<Value> {
        let at = self.at(id)?;
        if self.worlds[at].legacy { fail!("The original world cannot be archived."); }
        if self.worlds[at].archived { return Ok(self.list()); }
        self.get(id)?.pause(true)?;
        let previous = self.active.clone();
        if previous == id { self.get(DEFAULT)?; self.active = DEFAULT.into(); }
        self.worlds[at].archived = true;
        if let Err(e) = self.persist() { self.worlds[at].archived = false; self.active = previous; return Err(e); }
        self.malls.remove(id);
        Ok(self.list())
    }
    pub fn restore(&mut self, id: &str) -> Res<Value> {
        let at = self.at(id)?;
        if !self.worlds[at].archived { return Ok(self.list()); }
        let folder = self.folder(id);
        check_directory(&folder)?;
        if !check_existing_file(&folder.join("mall.db"), u64::MAX)? { fail!("The archived world database is missing."); }
        self.worlds[at].archived = false;
        if let Err(e) = self.persist() { self.worlds[at].archived = true; return Err(e); }
        Ok(self.list())
    }
    pub fn authorize_project(&mut self, world: &str, project: &str) -> bool {
        self.get(world).and_then(|m| Ok(!m.is_paused()? && m.project(project)?["id"] == project)).unwrap_or(false)
    }
    fn open_ids(&self) -> Vec<String> { self.worlds.iter().filter(|w| !w.archived).map(|w| w.id.clone()).collect() }
    pub fn stop_all(&mut self) -> Res<Value> {
        let mut failed = false;
        for id in self.open_ids() { failed |= self.get(&id).and_then(|m| m.pause(true)).is_err(); }
        if failed { fail!("Some worlds could not pause. Restart and verify their dispatch state."); }
        Ok(self.list())
    }
    /// Lets every open world run what is due. Answers the ids of those where something happened.
    pub fn tick(&mut self) -> Res<Vec<String>> {
        let mut changed = Vec::new();
        for id in self.open_ids() {
            let mall = self.get(&id)?;
            let newest = |m: &Mall| -> Res<Value> { Ok(m.events()?.first().map_or(Value::Null, |e| e["id"].clone())) };
            let old = newest(mall)?;
            mall.tick()?;
            if old != newest(mall)? { changed.push(id); }
        }
        Ok(changed)
    }
}
