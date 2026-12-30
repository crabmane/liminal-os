//! The native harness against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, js, json, Clock, Db, Map, Res, Value};
use liminal_harness::db::{migrate, open_harness_db, MIGRATIONS};
use liminal_harness::{avatar, providers, tools};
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

/// Avatars, provider settings, the scripted provider and the file tools, which need no database.
struct Bench { dir: PathBuf, work: PathBuf }
impl Subject for Bench {
    fn open(x: &Stage) -> Res<Self> { let work = x.dir.join("work"); std::fs::create_dir_all(&work)?; Ok(Self { dir: x.dir.clone(), work }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { settled(&self.dir, self.answer(op, a)) }
}
/// A refusal names the case's folder as the recording does, and a long answer is kept as a digest.
fn settled(dir: &std::path::Path, got: Res<Value>) -> Res<Value> {
    match got {
        Ok(Value::String(t)) if js::len(&t) > 2000 => Ok(json!({ "length": js::len(&t), "sha256": js::sha256(&t), "start": js::head(&t, 80) })),
        Err(e) => Err(liminal_base::Fail(e.0.replace(&*dir.to_string_lossy(), "<profile>"))),
        v => v,
    }
}
impl Bench {
    fn answer(&self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "large" => tools::run("write_file", &json!({ "path": a[0], "content": "x".repeat(a[1].as_u64().expect("size") as usize) }), &self.work, None)?.into(),
            "validate" => { let c = providers::validate(&a[0])?; json!({ "label": providers::label(&c), "scripted": providers::is_scripted(&c), "config": c }).as_object().map(|m| json!({ "config": m["config"], "label": m["label"], "scripted": m["scripted"] })).expect("object") }
            "chat" => {
                let config = providers::validate(&a[0])?;
                let r = providers::chat(&providers::Request { config: &config, messages: a[1].as_array().expect("messages"), tools: &[], stop: &providers::Stop::default(), timeout_ms: 1000, max_output_tokens: None }).map_err(|e| liminal_base::Fail(e.text))?;
                json!({ "text": r.text, "calls": r.calls.iter().map(|c| json!({ "id": c.id, "name": c.name, "arguments": c.arguments })).collect::<Vec<_>>(), "model": r.model, "usage": { "input": r.usage.input, "output": r.usage.output, "estimated": r.usage.estimated } })
            }
            "parts" => {
                let parts: Map<String, Value> = avatar::PARTS.iter().map(|(k, v)| ((*k).into(), json!(v))).collect();
                let looks: Map<String, Value> = avatar::PROFESSIONS.iter().map(|(n, f, _)| ((*n).into(), json!({ "focus": f, "avatar": avatar::normalize(None, n).expect("a look") }))).collect();
                json!([parts, looks])
            }
            "avatar" => avatar::normalize(a.first(), s(a, 1))?,
            "run" => tools::run(s(a, 0), &a[1], &self.work, a.get(2).and_then(Value::as_str))?.into(),
            "state" => json!(tools::file_state(s(a, 0), &self.work)),
            "definitions" => tools::definitions().into(),
            "digest" => json!([tools::digest(s(a, 0), &a[1]), tools::canonical(&a[1])]),
            "checkArgs" => json!(tools::check_args(s(a, 0), &a[1])),
            "summary" => tools::summary(s(a, 0), &a[1]).into(),
            "redact" => tools::redact(s(a, 0)).into(),
            "unmark" => tools::unmark(s(a, 0)).into(),
            "link" => { std::os::unix::fs::symlink(s(a, 0), self.dir.join(s(a, 1)))?; Value::Null }
            "hard" => { std::fs::hard_link(self.dir.join(s(a, 0)), self.dir.join(s(a, 1)))?; Value::Null }
            "many" => { for i in 0..a[1].as_u64().expect("count") { std::fs::write(self.work.join(format!("{}{i}.txt", s(a, 0))), s(a, 2))?; } Value::Null }
            "big" => { std::fs::write(self.work.join(s(a, 0)), s(a, 1).repeat(a[2].as_u64().expect("count") as usize))?; Value::Null }
            "bytes" => { let hex = s(a, 1); std::fs::write(self.work.join(s(a, 0)), (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).expect("hex")).collect::<Vec<_>>())?; Value::Null }
            _ => panic!("no call {op}"),
        })
    }
}
#[cfg(unix)] // links are made with the names Unix has for them
#[test] fn tools_answer_as_recorded() { assert_eq!(run::<Bench>(include_str!("../../../cases/harness-tools.json")), 9); }
