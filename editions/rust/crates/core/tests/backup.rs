//! World backups against what the original JavaScript answered, and against files it made. The harness
//! is here as whoever has one would give it to `backup`.
#![cfg(unix)]
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Clock, Db, Fail, Map, Res, Value};
use liminal_core::backup::{Backups, Export, Key, Records};
use liminal_core::mall::Mall;
use liminal_core::vault::{read_vault, write_vault, Entry, How, DEFAULT_LIMIT};
use liminal_harness as harness;
use std::cell::Cell;
use std::fs;
use std::os::unix::fs::{symlink, PermissionsExt};
use std::path::{Path, PathBuf};

struct Own;
impl Records for Own {
    fn steps(&self) -> &[&str] { harness::db::MIGRATIONS }
    fn classes(&self) -> Vec<&str> { harness::classes::CATALOG.iter().map(|c| c.0).collect() }
    fn restore(&self, room: &str, db: &Db) -> Option<Res<()>> {
        Some(match room {
            "organization" => harness::org::restore_organization(db).map(|_| ()), "personnel" => harness::personnel::restore_personnel(db).map(|_| ()), "academy" => harness::academy::restore_academy(db).map(|_| ()),
            "treasury" => harness::treasury::restore_treasury(db), "library" => harness::library::restore_library(db), "memory bank" => harness::memory::restore_memory_bank(db), "planning" => harness::planning::restore_planning(db),
            "models" => harness::models::restore_models(db), "ledger" => harness::ledger::restore_ledger(db), "campaigns" => harness::campaigns::restore_campaigns(db),
            // Not in this edition's harness yet. The original draws an id for the media records even where there are none.
            other => { if other == "media" { liminal_base::ids::uuid(); } return None; }
        })
    }
    fn office(&self, db: &Db) -> Res<Option<Value>> { harness::office::office_backup_record(db) }
    fn event(&self, kind: &str, data: &Value) -> Res<String> { harness::events::check(kind, data) }
}
fn desk(clock: &Clock) -> Backups<'static> { Backups { records: &Own, clock: clock.clone(), app: "1" } }
fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn at(dir: &Path, name: &str) -> PathBuf { name.split('/').fold(dir.to_path_buf(), |p, x| p.join(x)) }
fn listed(dir: &Path) -> Vec<String> { let mut l: Vec<String> = fs::read_dir(dir).expect("folder").map(|e| e.expect("entry").file_name().to_string_lossy().into_owned()).collect(); l.sort(); l }
fn tree(root: &Path, dir: &Path, out: &mut Vec<(String, Value)>) -> Res<()> {
    for e in fs::read_dir(dir)? {
        let p = e?.path();
        let name = p.strip_prefix(root).expect("inside").to_string_lossy().into_owned();
        if name.ends_with(".db") || name.ends_with(".sqlite") { continue; }
        if p.is_dir() { let n = name + "/"; out.push((n.clone(), json!([n, null]))); tree(root, &p, out)?; continue; }
        let b = fs::read(&p)?;
        let mut row = vec![json!(name), if b.len() > 2000 { js::sha256(&b).into() } else { String::from_utf8_lossy(&b).into() }];
        if fs::metadata(&p)?.permissions().mode() & 0o100 != 0 { row.push("x".into()); }
        out.push((name, row.into()));
    }
    Ok(())
}
fn rows(file: &Path) -> Res<Value> {
    let db = Db::read_only(file)?;
    let mut out = Map::new();
    for t in db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'memory_fts%' ORDER BY name", &[])? {
        let found = db.all(&format!("SELECT * FROM \"{}\"", text(&t["name"])), &[])?;
        if !found.is_empty() { out.insert(text(&t["name"]).into(), json!(found)); }
    }
    Ok(out.into())
}

struct World(PathBuf, Mall, Clock);
impl World {
    fn work(&self, op: &str, a: &[Value]) -> Res<Value> {
        let Self(dir, mall, clock) = self;
        let on = |i: usize| at(dir, text(&a[i]));
        let how = |i: usize| a.get(i).unwrap_or(&Value::Null);
        let key = |v: &'_ Value| -> Option<String> { v["passphrase"].as_str().map(str::to_owned) };
        let inside = |p: &Path| Value::from(p.strip_prefix(dir).expect("inside").to_string_lossy());
        let b = desk(clock);
        Ok(match op {
            "claim" => mall.claim(text(&a[0]))?["id"].clone(),
            "pause" => { mall.pause(a[0] == true)?; Value::Null }
            "schedule" => { mall.schedule(text(&a[0]), true, Some(clock.now() + 60_000), Some(1))?; Value::Null }
            "side" => {
                for (name, tables) in [("staff.db", "staff_profiles staff_sessions staff_history"), ("housing.db", "layout history"), ("colony.db", "colony_state crew_needs factions faction_members faction_relations colony_events colony_seen"), ("ecosystem.sqlite", "pack_versions pack_actions studios studio_receipts evaluations promotion_actions")] {
                    let db = Db::open(&dir.join("source").join(name))?;
                    for t in tables.split(' ') { db.exec(&format!("CREATE TABLE {t}(a); INSERT INTO {t} VALUES(1)"))?; }
                }
                Value::Null
            }
            "harness" => {
                let f = at(dir, "source/harness/harness.db");
                fs::create_dir_all(f.parent().expect("folder"))?;
                let all = harness::db::MIGRATIONS;
                harness::db::migrate(&Db::open(&f)?, &all[..how(0).as_u64().map_or(all.len(), |n| n as usize)])?;
                Value::Null
            }
            "file" => {
                fs::create_dir_all(on(0).parent().expect("folder"))?;
                fs::write(on(0), text(&a[1]).repeat(how(2).as_u64().unwrap_or(1) as usize))?;
                if how(3) == true { fs::set_permissions(on(0), fs::Permissions::from_mode(0o755))?; }
                Value::Null
            }
            "link" => { symlink(on(0), on(1))?; Value::Null }
            "twin" => { fs::hard_link(on(0), on(1))?; Value::Null }
            "rows" => rows(&on(0))?,
            "tree" => { let mut l = Vec::new(); tree(&on(0), &on(0), &mut l)?; l.sort_by(|a, b| js::cmp(&a.0, &b.0)); l.into_iter().map(|r| r.1).collect::<Vec<_>>().into() }
            "names" => listed(&on(0)).into(),
            "exportFolder" => { let made = b.export_folder(mall, dir)?; fs::rename(text(&made["folder"]), on(0))?; json!({"files": made["files"]}) }
            "inspectFolder" => b.inspect_folder(&on(0))?.data.into_iter().map(|d| d.0).collect::<Vec<_>>().into(),
            "restoreFolder" => inside(&b.restore_folder(&on(0), &on(1))?),
            "manifest" => {
                let file = on(0).join("manifest.json");
                let mut m = js::read(&fs::read_to_string(&file)?)?;
                let row = if let Some(name) = how(2).as_str() {
                    let l = m["entries"].as_array_mut().expect("entries");
                    let i = l.iter().position(|e| e["file"] == name).unwrap_or_else(|| { l.push(json!({"file": name})); l.len() - 1 });
                    &mut l[i]
                } else { &mut m };
                for (k, v) in a[1].as_object().expect("changes") { row[k] = v.clone(); }
                if let Some(n) = row["many"].as_u64() { row["entries"] = vec![json!({}); n as usize].into(); }
                if how(3) == true { let b = fs::read(at(&on(0), text(&a[2])))?; row["bytes"] = b.len().into(); row["sha256"] = js::sha256(&b).into(); }
                fs::write(&file, js::stringify(&m))?;
                Value::Null
            }
            "exportWorld" => {
                let h = how(1);
                let (pass, left) = (key(h), Cell::new(h["grow"][1].as_i64().unwrap_or(0)));
                let grow = |f: &Path| if f.to_string_lossy().ends_with(text(&h["grow"][0])) && left.replace(left.get() - 1) > 0 { let was = fs::read(f).expect("read"); fs::write(f, [&was[..], b"more"].concat()).expect("write"); };
                let own = Export::default();
                let n = |k: &str, d: u64| h[k].as_u64().unwrap_or(d);
                let made = b.export_world(mall, &on(0), Export { passphrase: pass.as_deref(), label: h["label"].as_str().unwrap_or("World"), limit: n("limitBytes", own.limit), file_limit: n("fileLimit", own.file_limit), database_limit: n("databaseLimit", own.database_limit), free: h["free"].as_u64(), after_read: h["grow"].is_array().then_some(&grow), ..own })?;
                json!({"file": inside(Path::new(text(&made["file"]))), "files": made["files"], "projects": made["projects"], "left": made["left"], "note": made["note"]})
            }
            "inspectWorld" => {
                let mut seen = b.inspect_world(&on(0), Key { passphrase: key(how(1)).as_deref(), ..Key::default() })?;
                let m = seen.as_object_mut().expect("preview");
                let app = m.shift_remove("app").is_some_and(|a| js::truthy(&a));
                m.insert("app".into(), app.into());
                seen
            }
            "restoreWorld" => inside(&b.restore_world(&on(0), &on(1), Key { passphrase: key(how(2)).as_deref(), ..Key::default() })?),
            "craft" => {
                let (mut v, h) = (read_vault(&on(0), None, DEFAULT_LIMIT, &|| false)?, how(2));
                let mut list = Vec::new();
                for e in v.entries.clone() {
                    if h["drop"].as_array().is_some_and(|d| d.contains(&json!(e.name))) { continue; }
                    let data = match h["put"][&e.name].as_str() { Some(t) => t.as_bytes().to_vec(), None => v.extract(&e.name)? };
                    list.push(Ok(Entry { x: e.x, ..Entry::bytes(e.name, data) }));
                }
                for e in h["add"].as_array().into_iter().flatten() { list.push(Ok(Entry::bytes(text(&e[0]), text(&e[1]).into()))); }
                write_vault(&on(1), &mut list.into_iter(), How { passphrase: None, meta: if h["meta"].is_object() { h["meta"].clone() } else { json!({}) }, limit: DEFAULT_LIMIT, stop: &|| false, on_piece: &mut |_| () })?;
                Value::Null
            }
            "sample" => { fs::copy(samples().join(text(&a[0])), on(1))?; Value::Null }
            _ => panic!("no call {op}"),
        })
    }
}
fn samples() -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("../../cases/samples") }
impl Subject for World {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone(), Mall::open(&x.dir.join("source"), x.clock.clone())?, x.clock.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { self.work(op, a).map_err(|e| Fail(e.0.replace(&*self.0.to_string_lossy(), "<profile>"))) }
}
#[test] fn world_backups_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/world-backup.json")), 15); }

fn temp() -> PathBuf { let d = std::env::temp_dir().join(format!("liminal-backup-test-{}", liminal_base::ids::uuid())); fs::create_dir(&d).expect("temp folder"); fs::canonicalize(d).expect("temp folder") }
/// A world with a guide and one project's files, as the recorded sample has it.
fn sampled(dir: &Path) -> World {
    let w = World(dir.into(), Mall::open(&dir.join("source"), Clock::fixed(1_767_000_000_000)).expect("mall"), Clock::fixed(1_767_000_000_000));
    let go = |op: &str, a: Value| { w.work(op, a.as_array().expect("args")).unwrap_or_else(|e| panic!("{op}: {e}")); };
    go("claim", json!(["varied"])); go("pause", json!([false])); go("harness", json!([1]));
    Db::open(&dir.join("source/harness/harness.db")).and_then(|d| d.exec("INSERT INTO projects(id,name,folder,created_at) VALUES('11111111-1111-4111-8111-000000000020','Garden','garden',20)")).expect("project");
    for (name, words, x) in [("a/b/c.txt", "nested", false), ("empty.txt", "", false), ("überblick 日本.md", "non-ASCII", false), ("run.sh", "echo", true)] { go("file", json!([format!("source/harness/workspaces/garden/{name}"), words, 1, x])); }
    w
}
/// Writes the sample that the original is held to read. Run by hand, after a change of the format only.
#[test]
#[ignore = "writes cases/samples/by-rust.liminalbackup"]
fn make_the_sample() {
    let dir = temp();
    liminal_base::ids::counted();
    let w = sampled(&dir);
    w.work("exportWorld", &[json!("w"), json!({"passphrase": "correct horse battery", "label": "Night Shift"})]).expect("sample");
    fs::copy(dir.join("w"), samples().join("by-rust.liminalbackup")).expect("copy");
    fs::remove_dir_all(dir).expect("remove");
}
/// The original's own rules for these are not in this edition's harness, and a grant or an approval
/// must not come through a restore unread.
#[test]
fn records_this_edition_has_no_rules_for_stop_the_restore() {
    let dir = temp();
    let w = World(dir.clone(), Mall::open(&dir.join("source"), Clock::system()).expect("mall"), Clock::system());
    w.work("claim", &["single".into()]).expect("claim");
    w.work("harness", &[]).expect("harness");
    let sql = |s: &str| Db::open(&dir.join("source/harness/harness.db")).and_then(|d| d.exec(s)).expect("sql");
    sql("INSERT INTO projects(id,name,folder,created_at) VALUES('p','Garden','garden',1)");
    for (i, (room, add, table)) in [
        ("sites", "INSERT INTO sites(id,project_id,name,folder,state,created_at,updated_at) VALUES('s','p','S','s','approved',1,1)", "sites"),
        ("media", "INSERT INTO productions(id,project_id,kind,name,state,created_at,updated_at) VALUES('m','p','script','M','approved',1,1)", "productions"),
        ("comms", "INSERT INTO mcp_grants(id,name,capabilities,status,created_at) VALUES('g','G','[]','active',1)", "mcp_grants"),
    ].into_iter().enumerate() {
        sql(add);
        let (file, out) = (dir.join(format!("w{i}")), dir.join("out"));
        desk(&w.2).export_world(&w.1, &file, Export::default()).expect("a backup can still be made");
        assert_eq!(desk(&w.2).restore_world(&file, &out, Key::default()).expect_err("no rules").0, format!("This edition cannot make the {room} records of that world safe yet, so nothing was restored. The desktop app can restore it."));
        assert!(!out.exists());
        sql(&format!("DELETE FROM {table}"));
    }
    assert_eq!(listed(&dir), ["source", "w0", "w1", "w2"]);
    fs::remove_dir_all(dir).expect("remove");
}
#[test]
fn a_stopped_backup_or_restore_leaves_nothing() {
    let dir = temp();
    let w = sampled(&dir);
    let b = desk(&w.2);
    let asked = Cell::new(0);
    let after = |n: u32| { asked.set(0); let asked = &asked; move || { asked.set(asked.get() + 1); asked.get() > n } };
    for n in [0, 1, 2, 9, 12, 20] {
        let e = b.export_world(&w.1, &dir.join("w"), Export { stop: &after(n), ..Export::default() }).expect_err("stopped");
        assert_eq!((e.0.as_str(), listed(&dir)), ("This operation was aborted", vec!["source".to_owned()]), "after {n}");
    }
    let mut heard = Vec::new();
    b.export_world(&w.1, &dir.join("w"), Export { on_progress: Some(&mut |done, total| heard.push((done, total))), ..Export::default() }).expect("made");
    assert!(heard.first().is_some_and(|h| h.0 > 0 && h.0 <= h.1), "{heard:?}");
    b.inspect_world(&dir.join("w"), Key { stop: &after(u32::MAX), ..Key::default() }).expect("whole");
    for n in [0, 5, asked.get() + 3] {
        assert_eq!(b.restore_world(&dir.join("w"), &dir.join("out"), Key { stop: &after(n), ..Key::default() }).expect_err("stopped").0, "This operation was aborted");
        assert_eq!(listed(&dir), ["source", "w"], "after {n}");
    }
    fs::remove_dir_all(dir).expect("remove");
}
#[test]
fn only_a_marked_staging_folder_a_day_old_is_swept() {
    let dir = temp();
    let w = sampled(&dir);
    desk(&w.2).export_world(&w.1, &dir.join("w"), Export::default()).expect("made");
    let [old, foreign, odd] = [".restoring-00000000000000aa", ".restoring-00000000000000bb", ".restoring-old"].map(|n| { fs::create_dir(dir.join(n)).expect("folder"); n.to_owned() });
    for n in [&old, &odd] { fs::write(dir.join(n).join(".liminal-restore"), "LIMINAL restore staging\n").expect("marker"); }
    fs::write(dir.join(&foreign).join(".liminal-restore"), "LIMINAL restore staginG\n").expect("marker");
    let staging = || listed(&dir).into_iter().filter(|n| n.starts_with(".restoring-")).collect::<Vec<_>>();
    let later = |days: i64| Clock::fixed(Clock::system().now() + days * 86_400_000);
    desk(&later(0)).restore_world(&dir.join("w"), &dir.join("a"), Key::default()).expect("restored");
    assert_eq!(staging(), [old.clone(), foreign.clone(), odd.clone()]);
    desk(&later(2)).restore_world(&dir.join("w"), &dir.join("b"), Key::default()).expect("restored");
    assert_eq!(staging(), [foreign, odd]);
    let restored = Mall::open(&dir.join("b"), Clock::system()).expect("opens");
    assert!(restored.is_paused().expect("paused") && !dir.join("b/.liminal-restore").exists());
    fs::remove_dir_all(dir).expect("remove");
}
/// The original's own case for a file that is refused, not gone. The owner of everything reads it anyway.
#[test]
fn a_file_or_folder_that_may_not_be_read_is_named() {
    let dir = temp();
    let w = sampled(&dir);
    let garden = dir.join("source/harness/workspaces/garden");
    for n in ["a", "run.sh"] { fs::set_permissions(garden.join(n), fs::Permissions::from_mode(0)).expect("mode"); }
    if fs::read(garden.join("run.sh")).is_err() {
        let made = desk(&w.2).export_world(&w.1, &dir.join("w"), Export::default()).expect("made");
        assert_eq!(made["left"]["unreadable"], json!([{"project": "Garden", "path": "a"}, {"project": "Garden", "path": "run.sh"}]));
    }
    fs::set_permissions(garden.join("a"), fs::Permissions::from_mode(0o700)).expect("mode");
    fs::remove_dir_all(dir).expect("remove");
}
