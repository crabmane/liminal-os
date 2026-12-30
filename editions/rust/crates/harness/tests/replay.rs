//! The native harness against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, js, json, Clock, Db, Map, Res, Value};
use liminal_harness::db::{migrate, open_harness_db, MIGRATIONS};
use liminal_harness::events::{check, About, EventLog, Kind, TYPES};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

fn s(a: &[Value], i: usize) -> &str { a.get(i).and_then(Value::as_str).unwrap_or("") }
fn rows(r: Vec<Map<String, Value>>) -> Value { r.into_iter().map(Value::Object).collect() }

/// The rows of every table that holds some, as counts and digests, and the schema as one digest.
fn digest(db: &Db) -> Res<Value> {
    let own = |n: &str| !n.starts_with("sqlite_") && !n.starts_with("memory_fts_");
    let all: Vec<_> = db.all("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name", &[])?.into_iter().filter(|o| own(o["name"].as_str().unwrap_or(""))).collect();
    let mut held = Map::new();
    for o in all.iter().filter(|o| o["type"] == "table") {
        let name = o["name"].as_str().unwrap_or("");
        let r = db.all(&format!("SELECT * FROM \"{name}\" ORDER BY rowid"), &[])?;
        if !r.is_empty() { held.insert(name.into(), format!("{} {}", r.len(), js::sha256(js::stringify(&rows(r)))).into()); }
    }
    let n = all.len();
    Ok(json!({ "schema": js::sha256(js::stringify(&rows(all))), "objects": n, "rows": held }))
}

struct Store { dir: PathBuf, clock: Clock, log: Option<EventLog>, heard: Arc<Mutex<Vec<i64>>> }
impl Store {
    fn log(&self) -> &EventLog { self.log.as_ref().expect("open first") }
    fn rebuild(&self, n: usize) -> Res<()> {
        let path = format!("{}/../../../../test/fixtures/harness-upgrade/schema-{n}.json", env!("CARGO_MANIFEST_DIR"));
        let fx: Value = serde_json::from_str(&std::fs::read_to_string(path)?)?;
        let db = Db::open(&self.dir.join("harness.db"))?;
        db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=OFF;")?;
        migrate(&db, &MIGRATIONS[..n])?;
        for (table, list) in fx["rows"].as_object().expect("rows") {
            for row in list.as_array().expect("rows") {
                let row = row.as_object().expect("row");
                let names = row.keys().map(|k| format!("\"{k}\"")).collect::<Vec<_>>().join(",");
                let values: Vec<Value> = row.values().cloned().collect();
                db.run(&format!("INSERT INTO \"{table}\"({names}) VALUES({})", vec!["?"; values.len()].join(",")), &values)?;
            }
        }
        Ok(())
    }
    fn batch(&self, list: &[Value]) -> Res<Value> {
        let log = self.log();
        log.transaction(|| {
            for e in list {
                let add = || log.append(s(e.as_array().expect("event"), 0), e[1].clone(), About::default());
                match e.get(2).and_then(Value::as_str) {
                    Some("attempt") => { let _ = log.attempt(|| -> Res<()> { add()?; fail!("no") }); }
                    Some("nested") => { log.transaction(add)?; }
                    _ => { add()?; }
                }
            }
            Ok(self.heard.lock().expect("heard").len().into())
        })
    }
}
fn kind(k: &Kind) -> Value {
    match k {
        Kind::S => "s".into(), Kind::SOpt => "s?".into(), Kind::I => "i".into(), Kind::IOpt => "i?".into(), Kind::NOpt => "n?".into(), Kind::B => "b".into(), Kind::O => "o".into(),
        Kind::One(l) => json!(l), Kind::OneOpt(l) => l.iter().copied().chain(["?"]).collect(),
    }
}
impl Subject for Store {
    fn open(x: &Stage) -> Res<Self> { Ok(Self { dir: x.dir.clone(), clock: x.clock.clone(), log: None, heard: Arc::default() }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "open" => {
                self.log = None;
                let log = EventLog::new(open_harness_db(&self.dir.join("harness.db"))?, self.clock.clone());
                let heard = self.heard.clone();
                log.on(move |e| heard.lock().expect("heard").push(e.id));
                self.log.insert(log).db.value("PRAGMA user_version", &[])?
            }
            "rebuild" => { self.rebuild(a[0].as_u64().expect("schema") as usize)?; Value::Null }
            "digest" => digest(&self.log().db)?,
            "rows" => rows(self.log().db.all(s(a, 0), &[])?),
            "fts" => self.log().db.all("SELECT rowid FROM memory_fts WHERE memory_fts MATCH ? ORDER BY rowid", a)?.into_iter().map(|r| r["rowid"].clone()).collect(),
            "types" => TYPES.iter().map(|(t, f)| json!([t, f.iter().map(|(k, v)| json!([k, kind(v)])).collect::<Vec<_>>()])).collect(),
            "check" => check(s(a, 0), &a[1])?.into(),
            "append" => {
                let about = a.get(2).cloned().unwrap_or_default();
                self.log().append(s(a, 0), a[1].clone(), About { agent: about["agentId"].as_str(), task: about["taskId"].as_str() })?.to_json()
            }
            "list" => {
                let o = a.first().cloned().unwrap_or_default();
                self.log().list(o["after"].as_i64().unwrap_or(0), o["limit"].as_i64().unwrap_or(200), o["taskId"].as_str())?.iter().map(|e| e.to_json()).collect()
            }
            "heard" => json!(std::mem::take(&mut *self.heard.lock().expect("heard"))),
            "batch" => self.batch(a[0].as_array().expect("events"))?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn database_answers_as_recorded() { assert_eq!(run::<Store>(include_str!("../../../cases/harness-db.json")), 31); }
