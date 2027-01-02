//! The copies Time Machine keeps, and files brought back out of them, against what the original
//! JavaScript answered with a real harness beside it.
#![cfg(unix)]
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Clock, Fail, Res, Value};
use liminal_core::backup::Key;
use liminal_core::mall::Mall;
use liminal_core::time_machine::{due, plan, Bring, Kept, Make, Place, Projects, Safety, TimeMachine};
use liminal_core::vault::{read_vault, write_vault, Entry, How, DEFAULT_LIMIT};
use liminal_harness::{index::Project, tools, Harness, How as Open};
use std::cell::RefCell;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
mod common;
use common::{at, desk, text, tree};

struct Here<'a>(&'a Harness);
fn place(p: Project) -> Place { Place { id: p.id, name: p.name, folder: p.folder, workspace: p.workspace } }
impl Projects for Here<'_> {
    fn list(&self) -> Res<Vec<Place>> { Ok(self.0.projects()?.into_iter().map(place).collect()) }
    fn create(&self, name: &str) -> Res<Place> { self.0.create_project(&json!({"name": name})).map(place) }
    fn busy(&self, id: &str) -> Res<bool> { Ok(self.0.db().get("SELECT 1 AS n FROM tasks WHERE project_id=? AND status='running' LIMIT 1", &[id.into()])?.is_some()) }
    fn inside(&self, root: &Path, rel: &str) -> Res<PathBuf> { tools::inside(root, rel).map(|p| p.0) }
}
const W: &str = "default";
struct World { dir: PathBuf, mall: Mall, harness: Harness, clock: Clock }
impl World {
    fn work(&self, op: &str, a: &[Value]) -> Res<Value> {
        let own = desk(&self.clock);
        let machine = TimeMachine::new(&self.dir.join("profile"), self.clock.clone(), &own).with_gb(1000.0);
        let on = |i: usize| at(&self.dir, text(&a[i]));
        let world = |i: usize| a.get(i).map_or("", text);
        let kept = |f: &str| self.dir.join("profile/snapshots").join(W).join(f);
        let names = |v: &Value| -> Vec<String> { v.as_array().into_iter().flatten().map(|v| text(v).to_owned()).collect() };
        let key = |p: &'static str| Key { passphrase: (!p.is_empty()).then_some(p), ..Key::default() };
        // The recorded cases know one passphrase, and one that is wrong.
        let pass = |v: &Value| -> &'static str { match text(v) { "correct horse battery" => "correct horse battery", "" => "", _ => "not the passphrase at all" } };
        let here = Here(&self.harness);
        let made = |how: &Value| -> Res<Value> {
            let (keep, mut heard) = (names(&how["keep"]), 0);
            let mut m = machine.make(Make { mall: &self.mall, world: W, world_name: "Closing Shift", label: how["label"].as_str().unwrap_or(""), passphrase: how["passphrase"].as_str(), free: None, stop: &|| false, on_progress: None, on_second: Some(&mut || heard += 1), keep: &keep })?;
            let row = m.as_object_mut().expect("made");
            let bytes = row.shift_remove("bytes").and_then(|b| b.as_u64()).is_some_and(|b| b > 0);
            row.insert("bytes".into(), bytes.into());
            row.insert("heard".into(), heard.into());
            Ok(m)
        };
        Ok(match op {
            "plan" => {
                let l: Vec<Kept> = a[0].as_array().expect("list").iter().map(|b| Kept { file: text(&b["file"]).into(), bytes: b["bytes"].as_f64().expect("bytes"), made: b["made"].as_f64().unwrap_or(f64::NAN), label: text(&b["label"]).into(), sealed: None, pinned: b["pinned"] == true, checked: Value::Null }).collect();
                plan(&l, self.clock.now() as f64, a[1].as_f64().expect("limit")).into_iter().map(|(file, why)| json!({"file": file, "why": why})).collect::<Vec<_>>().into()
            }
            "due" => due(text(&a[0]), a[1].as_f64(), self.clock.now() as f64).into(),
            "project" => self.harness.create_project(&json!({"name": a[0]}))?.folder.into(),
            "file" => { fs::create_dir_all(on(0).parent().expect("folder"))?; fs::write(on(0), text(&a[1]))?; if a.get(2) == Some(&true.into()) { fs::set_permissions(on(0), fs::Permissions::from_mode(0o755))?; } Value::Null }
            "large" => { fs::write(on(0), "x".repeat(a[1].as_u64().expect("size") as usize))?; Value::Null }
            "link" => { std::os::unix::fs::symlink(on(0), on(1))?; Value::Null }
            "twin" => { fs::hard_link(on(0), on(1))?; Value::Null }
            "tree" => tree(&on(0), &[".db", ".liminalbackup"])?,
            "names" => { let mut l: Vec<String> = fs::read_dir(on(0))?.map(|e| Ok(e?.file_name().to_string_lossy().into_owned())).collect::<Res<_>>()?; l.sort(); l.into() }
            "settings" => machine.settings()?,
            "saveSettings" => { let mut c = a[0].clone(); if c["second"] == "<second>" { c["second"] = self.dir.join("disk").to_string_lossy().into(); } machine.save_settings(c.as_object().expect("change"))? }
            "index" => machine.index(world(0))?,
            "note" => machine.note(world(0), world(1))?.into(),
            "sealed" => machine.sealed(world(0), world(1))?.into(),
            "pin" => { machine.pin(world(0), world(1), a[2] == true)?; Value::Null }
            "rotate" => machine.rotate(world(0), &a.get(1).map(names).unwrap_or_default())?.into_iter().map(|(file, why)| json!({"file": file, "why": why})).collect::<Vec<_>>().into(),
            "list" => machine.list(world(0))?.iter().map(|k| { let mut v = k.json(); let m = v.as_object_mut().expect("row"); let b = m.shift_remove("bytes").unwrap_or_default(); m.insert("bytes".into(), if k.bytes < 1000.0 { b } else { "more".into() }); v }).collect::<Vec<_>>().into(),
            "pathOf" | "folder" => { let p = if op == "folder" { machine.folder(world(0))? } else { machine.path_of(world(0), world(1))? }; p.strip_prefix(&self.dir).expect("inside").to_string_lossy().into() }
            "check" => machine.check(world(0), world(1), a.get(2).and_then(Value::as_str))?,
            "make" => made(&a[0])?,
            "same" => (fs::read(on(0))? == fs::read(on(1))?).into(),
            "flip" => { let f = kept(text(&a[0])); let mut b = fs::read(&f)?; let i = b.len() - 40; b[i] ^= 1; fs::write(f, b)?; Value::Null }
            "look" => { let mut v = own.look_inside(&kept(text(&a[0])), key(pass(a.get(1).unwrap_or(&Value::Null))), a.get(2).is_none().then_some(&here))?; v.as_object_mut().expect("preview").shift_remove("app"); v }
            "compare" => own.compare_file(&kept(text(&a[0])), Key::default(), &here, text(&a[1]), text(&a[2]))?,
            "restoreFiles" => {
                let (how, asked) = (&a[1], RefCell::new(Vec::new()));
                let mut safety = |n: &str| -> Res<Safety> {
                    asked.borrow_mut().push(n.to_owned());
                    if how["safe"] == "fail" { return Err(Fail::new("disk full")); }
                    let m = made(&json!({"label": format!("before bringing back {n}"), "passphrase": how["passphrase"]}))?;
                    if let Some(f) = how["safe"].as_str() { fs::write(at(&self.dir, f), "changed after the safety backup")?; }
                    let file = text(&m["file"]).to_owned();
                    Ok(Safety { path: kept(&file), file, passphrase: how["passphrase"].as_str().map(str::to_owned) })
                };
                let mut out = own.restore_files(&kept(text(&a[0])), key(pass(&how["passphrase"])), &here, Bring { folder: text(&how["folder"]), rel: how["rel"].as_str(), as_new: how["asNew"] == true }, &mut safety)?;
                out["asked"] = asked.take().into();
                out
            }
            "remember" => self.harness.create_memory(&json!({"scope": "colony", "title": a[0], "body": a[1]}))?["title"].clone(),
            "memories" => own.with_store(&kept(text(&a[0])), Key::default(), |folder| {
                let old = Harness::open(folder, self.clock.clone(), Open { expire: false, ..Open::default() })?;
                let (added, skipped) = self.harness.import_memories(&old.export_memories()?)?;
                Ok(json!({"added": added, "skipped": skipped}))
            })?,
            "storeless" => {
                let mut v = read_vault(&kept(text(&a[0])), None, DEFAULT_LIMIT, &|| false)?;
                let mut l = Vec::new();
                for e in v.entries.clone() { if !e.name.starts_with("harness/") { let b = v.extract(&e.name)?; l.push(Ok(Entry::bytes(e.name, b))); } }
                write_vault(&kept(text(&a[1])), &mut l.into_iter(), How { passphrase: None, meta: json!({}), limit: DEFAULT_LIMIT, stop: &|| false, on_piece: &mut |_| () })?;
                Value::Null
            }
            _ => panic!("no call {op}"),
        })
    }
}
impl Subject for World {
    fn open(x: &Stage) -> Res<Self> {
        let mall = Mall::open(&x.dir.join("source"), x.clock.clone())?;
        let harness = Harness::open(&x.dir.join("source/harness"), x.clock.clone(), Open::default())?;
        if mall.projects()?.is_empty() { mall.claim("single")?; }
        Ok(Self { dir: x.dir.clone(), mall, harness, clock: x.clock.clone() })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { self.work(op, a).map_err(|e| Fail(e.0.replace(&*self.dir.to_string_lossy(), "<profile>"))) }
}
#[test] fn the_time_machine_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/time-machine.json")), 11); }
/// The same letters in another Unicode form open a copy; other ones say nothing against it.
#[test]
fn a_passphrase_in_another_unicode_form_checks_a_copy() {
    let dir = std::env::temp_dir().join(format!("liminal-machine-{}", liminal_base::ids::uuid()));
    let clock = Clock::system();
    let (own, mall) = (desk(&clock), Mall::open(&dir.join("source"), clock.clone()).expect("mall"));
    let machine = TimeMachine::new(&fs::canonicalize(&dir).expect("folder").join("profile"), clock.clone(), &own);
    let made = machine.make(Make { mall: &mall, world: W, world_name: "W", label: "", passphrase: Some("café-passphrase"), free: None, stop: &|| false, on_progress: None, on_second: None, keep: &[] }).expect("made");
    let before = js::stringify(&machine.index(W).expect("index"));
    let check = |words: &str| machine.check(W, text(&made["file"]), Some(words)).expect("checked")["ok"].clone();
    assert_eq!(check("cafe-passphrase"), Value::Null);
    assert_eq!(js::stringify(&machine.index(W).expect("index")), before);
    assert_eq!(check("ｃａｆe\u{301}-passphrase"), true);
    fs::remove_dir_all(dir).expect("remove");
}


#[test]
fn a_low_space_refusal_does_not_publish_a_backup_or_rotate_existing_copies() {
    let dir = std::env::temp_dir().join(format!("liminal-machine-space-{}", liminal_base::ids::uuid()));
    let clock = Clock::system();
    let (own, mall) = (desk(&clock), Mall::open(&dir.join("source"), clock.clone()).expect("mall"));
    let profile = fs::canonicalize(&dir).expect("folder").join("profile");
    let machine = TimeMachine::new(&profile, clock.clone(), &own);
    let make = |free, label| machine.make(Make { mall: &mall, world: W, world_name: "W", label, passphrase: None, free, stop: &|| false, on_progress: None, on_second: None, keep: &[] });
    let prior = make(Some(1 << 30), "prior").expect("first backup");
    let file = machine.path_of(W, text(&prior["file"])).expect("first copy");
    let before = fs::read(&file).expect("first bytes");
    let index = machine.index(W).unwrap();
    let record = fs::read(profile.join(liminal_core::time_machine::RECORD)).unwrap();
    let err = make(Some(0), "refused").unwrap_err();
    assert!(err.0.contains("Free some room or choose another disk"), "{}", err.0);
    assert_eq!(machine.list(W).unwrap().len(), 1);
    assert_eq!(machine.index(W).unwrap(), index);
    assert_eq!(fs::read(&file).unwrap(), before);
    assert_eq!(fs::read(profile.join(liminal_core::time_machine::RECORD)).unwrap(), record);
    assert!(!fs::read_dir(machine.folder(W).unwrap()).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().contains("refused")));
    fs::remove_dir_all(dir).expect("remove");
}
