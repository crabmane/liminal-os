//! A saved world as a scene: what the 2D and the 3D view both draw.
use liminal_base::{ids, Fail, Res, Value};
use liminal_core::reading::{self, text, Reading};
use liminal_station::art::{Building, Crew, Scene, Stock};
use liminal_station::sprites::Avatar;
use std::path::{Path, PathBuf};

/// A private copy of a profile, removed again when it is closed.
pub struct Copy { pub from: PathBuf, at: PathBuf }
impl Copy {
    pub fn take(from: &Path) -> Res<Self> {
        let at = std::env::temp_dir().join(format!("liminal-os-{}", ids::uuid()));
        liminal_base::files::make_private_dir(&at)?;
        let copy = Self { from: from.to_owned(), at };
        reading::copy(&copy.from, &copy.at.join("profile"))?;
        Ok(copy)
    }
    /// The private folder that holds the copied profile.
    pub fn folder(&self) -> PathBuf { self.at.join("profile") }
    pub fn read(&self, world: Option<&str>, project: Option<&str>) -> Res<Reading> { reading::read(&self.at.join("profile"), world, project) }
}
impl Drop for Copy { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.at); } }

/// How a recorded agent state shows on the floor (AGENT_STATUS in src/ui/app.mjs).
pub fn status_of(state: &str) -> &'static str {
    match state { "planning" | "working" | "tool" | "collaborating" | "testing" => "active", "approval" => "review", "dependencies" => "queued", "blocked" | "failed" => "blocked", _ => "idle" }
}
fn role_of(profession: &str) -> &'static str { match profession { "Architect" | "Caretaker" => "Coordinator", "Oracle" | "Archivist" => "Researcher", "Sentinel" => "Reviewer", _ => "Builder" } }
fn label_of(kind: &str) -> &'static str {
    match kind { "command_office" => "Command Office", "hr_department" => "HR Department", "approval_desk" => "Approval Desk", "project_lab" => "Project Lab", "server_room" => "Server Room", "workflow_hall" => "Workflow Hall",
        "automation_plant" => "Automation Plant", "engineering_lab" => "Engineering Lab", "plugin_store" => "Plugin Store", "relay_tower" => "Relay Tower", "commons" => "Colony Commons", _ => "Unknown building" }
}
fn some(v: &str) -> Option<String> { (!v.is_empty()).then(|| v.to_owned()) }

pub fn scene(r: &Reading) -> Scene {
    let mut s = Scene::new(&r.seed, &r.world);
    s.rooms = r.rooms.clone();
    let at = |row: &liminal_base::Map<String, Value>| (row["x"].as_i64().unwrap_or(0) as i32, row["y"].as_i64().unwrap_or(0) as i32);
    for n in &r.nooks { s.nooks.insert(at(n), text(n, "furnishing").to_owned()); }
    for b in &r.buildings {
        let kind = text(b, "kind");
        let agents = r.agents.len();
        let busy = r.agents.iter().filter(|a| status_of(text(a, "state")) == "active").count();
        // Only what this reading holds is said; the other buildings' panels are not moved over yet.
        let (status, alert) = match kind {
            "command_office" => (Some(format!("{agents} agents · {busy} working")), false),
            "approval_desk" => (Some(format!("{} waiting", r.approvals)), r.approvals > 0),
            "project_lab" => {
                let of: Vec<_> = r.tasks.iter().filter(|t| t["project_id"] == b["project_id"]).collect();
                let name = r.agent_projects.iter().find(|p| p["id"] == b["project_id"]).map_or("project", |p| text(p, "name"));
                (Some(format!("{name} · {} tasks · {} done", of.len(), of.iter().filter(|t| text(t, "status") == "done").count())), false)
            }
            _ => (None, false),
        };
        let owner = some(text(b, "department_id")).map(|id| r.departments.iter().find(|d| text(d, "id") == id).map_or("Former or unavailable department".to_owned(), |d| text(d, "name").to_owned()));
        s.build(at(b), Building { kind: kind.into(), label: label_of(kind).into(), status, alert, ownership: owner });
    }
    for p in &r.staff {
        let need = r.needs.iter().find(|n| n["staff"] == p["id"]);
        s.crew.push(Crew { id: text(p, "id").into(), label: text(p, "label").into(), role: text(p, "role").into(), status: some(text(p, "status")).unwrap_or("idle".into()),
            color: need.and_then(|n| some(text(n, "color"))), duty: need.and_then(|n| some(text(n, "duty"))), job: need.and_then(|n| some(text(n, "job"))), avatar: None });
    }
    for a in &r.agents {
        let v: Value = serde_json::from_str(text(a, "avatar")).unwrap_or(Value::Null);
        let g = |k: &str| v[k].as_str().unwrap_or("").to_owned();
        let look = Avatar { body: g("body"), hair: g("hair"), accessory: g("accessory"), skin: g("skin"), hair_color: g("hairColor"), outfit: g("outfit") };
        s.crew.push(Crew { id: format!("h:{}", text(a, "id")), label: text(a, "name").into(), role: role_of(text(a, "profession")).into(), status: status_of(text(a, "state")).into(), color: some(&look.outfit), avatar: Some(look), duty: None, job: None });
    }
    if let Some(k) = &r.stock { let n = |f: &str| k[f].as_f64().unwrap_or(0.0); s.stock = Some(Stock { rations: n("rations"), power: n("power"), parts: n("parts") }); }
    if !r.projects.is_empty() { s.markers.push("shop".into()); }
    if !r.receipts.is_empty() { s.markers.extend(["arcade".into(), "outbox".into()]); }
    s
}
/// The folder the desktop edition keeps its profile in on this computer.
pub fn usual_place() -> Option<PathBuf> {
    let home = std::env::var_os(if cfg!(windows) { "APPDATA" } else { "HOME" }).map(PathBuf::from)?;
    let base = if cfg!(windows) { home } else if cfg!(target_os = "macos") { home.join("Library/Application Support") } else { std::env::var_os("XDG_CONFIG_HOME").map_or(home.join(".config"), PathBuf::from) };
    Some(base.join("liminal-os-closing-shift-2d").join("closing-shift")).filter(|p| p.join("mall.db").is_file())
}
pub fn refused(e: &Fail) -> String { format!("That profile was not opened. {e}") }

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::collections::BTreeMap;
    use std::fs;

    /// Rebuilds a profile saved by 0.48.1 from the desktop edition's own upgrade fixture, write-ahead logs included.
    pub(crate) struct Saved { pub(crate) at: PathBuf, _open: Vec<rusqlite::Connection> }
    impl Saved {
        pub(crate) fn new() -> Self {
            let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/fixtures/profile-upgrade/profile-0.48.1.json");
            let d: Value = serde_json::from_slice(&fs::read(file).unwrap()).unwrap();
            let at = std::env::temp_dir().join(format!("liminal-saved-{}", ids::uuid()));
            fs::create_dir_all(&at).unwrap();
            for f in d["folders"].as_array().unwrap() { fs::create_dir_all(at.join(f.as_str().unwrap())).unwrap(); }
            for (f, body) in d["files"].as_object().unwrap() { fs::write(at.join(f), body.as_str().unwrap()).unwrap(); }
            let mut open = Vec::new();
            for (f, o) in d["databases"].as_object().unwrap() {
                let db = rusqlite::Connection::open(at.join(f)).unwrap();
                db.pragma_update(None, "journal_mode", "WAL").unwrap();
                let objects = o["objects"].as_array().unwrap();
                let run = |tables: bool| for x in objects { if (x[0] == "table") == tables { if let Some(sql) = x[3].as_str() { db.execute_batch(sql).unwrap(); } } };
                run(true);
                for (t, rows) in o["rows"].as_object().unwrap() {
                    for r in rows.as_array().unwrap() {
                        let r = r.as_object().unwrap();
                        let names: Vec<_> = r.keys().map(String::as_str).collect();
                        let values = r.values().map(|v| match v { Value::Null => rusqlite::types::Value::Null, Value::Number(n) => n.as_i64().map_or_else(|| n.as_f64().unwrap().into(), Into::into), Value::String(s) => s.clone().into(), v => panic!("{v}") });
                        db.execute(&format!("INSERT INTO {t}({}) VALUES({})", names.join(","), vec!["?"; names.len()].join(",")), rusqlite::params_from_iter(values)).unwrap();
                    }
                }
                run(false);
                open.push(db); // left open, as the desktop edition would have it: the log is not folded in
            }
            Self { at, _open: open }
        }
        pub(crate) fn prints(&self) -> BTreeMap<PathBuf, String> {
            fn walk(d: &Path, out: &mut BTreeMap<PathBuf, String>) { for e in fs::read_dir(d).unwrap() { let p = e.unwrap().path(); if p.is_dir() { walk(&p, out) } else if !p.to_string_lossy().ends_with("-shm") { out.insert(p.clone(), format!("{:x?}", Sha256::digest(fs::read(&p).unwrap()))); } } }
            let mut out = BTreeMap::new();
            walk(&self.at, &mut out);
            out
        }
    }
    impl Drop for Saved { fn drop(&mut self) { self._open.clear(); let _ = fs::remove_dir_all(&self.at); } }

    #[test]
    fn a_saved_profile_is_shown_from_a_copy_and_never_written() {
        let saved = Saved::new();
        let before = saved.prints();
        assert!(before.keys().any(|p| p.to_string_lossy().ends_with("mall.db-wal")), "the fixture must hold unsaved log pages");
        let copy = Copy::take(&saved.at).unwrap();
        let place = copy.at.clone();
        // The world that was open: one crew member, nothing built, paused.
        let night = copy.read(None, None).unwrap();
        assert_eq!((night.label.as_str(), night.staff.len(), night.buildings.len(), night.notes.len()), ("Night Annex", 1, 0, 0), "{:?}", night.notes);
        // The first world: two rooms built on its outdoor ground.
        let home = night.worlds.iter().find(|w| w.0 != night.world && !w.2).unwrap().0.clone();
        let first = copy.read(Some(&home), None).unwrap();
        assert_eq!(first.seed, "glass-atrium");
        let s = scene(&first);
        let kinds: Vec<_> = [(7, 3), (8, 3)].iter().map(|at| s.buildings.get(at).map(|b| b.label.as_str())).collect();
        assert_eq!(kinds, [Some("Server Room"), Some("Colony Commons")]);
        let (fx, fy) = liminal_station::geo::FOOTPRINT;
        let bare = Scene::new(&first.seed, &first.world);
        let ground: Vec<_> = [(7, 3), (8, 3)].iter().flat_map(|(cx, cy)| (0..4).map(move |i| liminal_station::geo::tile_of(*cx, *cy, fx + i % 2, fy + i / 2))).collect();
        assert!(ground.iter().all(|(x, y)| !s.world.walkable(*x, *y)), "a building closes its ground");
        assert!(ground.iter().any(|(x, y)| bare.world.walkable(*x, *y)), "that ground is open before anything is built");
        assert!(s.crew.is_empty(), "the newest saved copy has no crew");
        let staffed = first.projects.iter().map(|p| scene(&copy.read(Some(&home), Some(text(p, "id"))).unwrap())).find(|s| !s.crew.is_empty()).unwrap();
        assert_eq!(staffed.crew.iter().map(|c| (c.label.as_str(), c.role.as_str())).collect::<Vec<_>>(), [("Ada", "Builder"), ("Bo", "Reviewer")]);
        assert_eq!(s.nooks.len(), first.nooks.len());
        // Both views are made from this one scene.
        let (flat, _) = liminal_station::art::paint(&s, &liminal_station::geo::Camera::default(), &[], None);
        let solid = liminal_station::solid::build(&s, liminal_station::geo::HOME, 12);
        assert!(flat.data.iter().any(|b| *b != 0) && solid.mesh.iter().all(|m| !m.is_empty()));
        assert!(copy.read(Some("no-such-world"), None).is_err());
        drop(copy);
        assert!(!place.exists(), "the copy is removed when it is closed");
        assert_eq!(saved.prints(), before);
    }
    #[test]
    fn a_folder_that_is_no_profile_is_refused_in_plain_words() {
        let empty = std::env::temp_dir().join(format!("liminal-empty-{}", ids::uuid()));
        fs::create_dir_all(&empty).unwrap();
        let said = Copy::take(&empty).err().map(|e| refused(&e)).unwrap();
        fs::remove_dir_all(&empty).unwrap();
        assert_eq!(said, "That profile was not opened. That folder is not a LIMINAL OS profile: it has no mall.db.");
    }
}
