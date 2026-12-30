//! The native harness against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, js, json, Clock, Db, Map, Res, Value};
use liminal_harness::db::{migrate, open_harness_db, MIGRATIONS};
use liminal_harness::{library::Shelf, memory::Find};
use liminal_harness::{avatar, crm, providers, tools, Harness, How, Runner};
use liminal_harness::events::{check, About, EventLog, Kind, TYPES};
use std::cell::RefCell;
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
mod front;
mod identity;
mod plugins;
mod rooms;
mod samples;
mod stand_in;
mod tower;
mod workers;
use stand_in::StandIn;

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

#[cfg(unix)]
fn link(to: &str, at: &std::path::Path) -> std::io::Result<()> { std::os::unix::fs::symlink(to, at) }
#[cfg(not(unix))]
fn link(_: &str, _: &std::path::Path) -> std::io::Result<()> { unreachable!("the case with links runs on Unix") }
/// Avatars, provider settings, the scripted provider and the file tools, which need no database.
struct Bench { dir: PathBuf, work: PathBuf }
impl Subject for Bench {
    fn open(x: &Stage) -> Res<Self> { let work = x.dir.join("work"); std::fs::create_dir_all(&work)?; Ok(Self { dir: x.dir.clone(), work }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { settled(&self.dir, self.answer(op, a)) }
}
/// A refusal names the case's folder as the recording does, and a long answer is kept as a digest.
// Normalize only the fixture's own generated path, preserving all other error text.
fn portable_error_path(mut msg: String) -> String {
    if let Some(at) = msg.find("<profile>") {
        let start = at + "<profile>".len();
        let rest = &msg[start..];
        // Filesystem errors quote the path. Site export's two refusals instead start
        // with the destination, followed by a fixed sentence.
        let end = if msg[..at].ends_with('\'') {
            rest.find('\'')
        } else if at == 0 {
            [" holds the site folder,", " is not empty."].into_iter().filter_map(|suffix| rest.find(suffix)).min()
        } else { None };
        if let Some(end) = end {
            let end = start + end;
            let path = msg[start..end].replace('\\', "/");
            msg.replace_range(start..end, &path);
        }
    }
    msg
}
fn settled(dir: &std::path::Path, got: Res<Value>) -> Res<Value> {
    match got {
        Ok(Value::String(t)) if js::len(&t) > 2000 => Ok(json!({ "length": js::len(&t), "sha256": js::sha256(&t), "start": js::head(&t, 80) })),
        Err(e) => Err(liminal_base::Fail(portable_error_path(e.0.replace(&*dir.to_string_lossy(), "<profile>")))),
        v => v,
    }
}
#[test]
fn fixture_error_paths_are_portable_without_rewriting_other_text() {
    assert_eq!(portable_error_path(r"ENOTDIR: not a directory, lstat '<profile>\world\taken\in'".into()),
        "ENOTDIR: not a directory, lstat '<profile>/world/taken/in'");
    assert_eq!(portable_error_path(r"<profile>\world holds the site folder, so the copy cannot go there. Choose a new or empty folder somewhere else.".into()),
        "<profile>/world holds the site folder, so the copy cannot go there. Choose a new or empty folder somewhere else.");
    assert_eq!(portable_error_path(r"<profile>\out is not empty. Choose a new or empty folder, so that nothing is overwritten.".into()),
        "<profile>/out is not empty. Choose a new or empty folder, so that nothing is overwritten.");
    assert_eq!(portable_error_path(r"Unrelated <profile>\literal is not empty.".into()),
        r"Unrelated <profile>\literal is not empty.");
}
impl Bench {
    fn answer(&self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "large" => tools::run("write_file", &json!({ "path": a[0], "content": "x".repeat(a[1].as_u64().expect("size") as usize) }), &self.work, None)?.into(),
            "validate" => { let c = providers::validate(&a[0])?; json!({ "label": providers::label(&c), "scripted": providers::is_scripted(&c), "config": c }).as_object().map(|m| json!({ "config": m["config"], "label": m["label"], "scripted": m["scripted"] })).expect("object") }
            "chat" => {
                let config = providers::validate(&a[0])?;
                let r = providers::chat(&providers::Request { config: &config, messages: a[1].as_array().expect("messages"), tools: &[], stop: &providers::Stop::default(), timeout_ms: 1000, max_output_tokens: None, keys: &providers::Keys::default() }).map_err(|e| liminal_base::Fail(e.text))?;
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
            "link" => { link(s(a, 0), &self.dir.join(s(a, 1)))?; Value::Null }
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

/// One world with its runner. A model is a script, or the replies a case has queued.
struct World { dir: PathBuf, clock: Clock, h: Harness, replies: RefCell<VecDeque<Value>>, seen: i64, drawer: RefCell<Option<Value>> }
impl World {
    fn open(x: &Stage, how: How) -> Res<Self> { Ok(Self { dir: x.dir.clone(), clock: x.clock.clone(), h: Harness::open(&x.dir.join("world"), x.clock.clone(), how)?, replies: RefCell::default(), seen: 0, drawer: RefCell::default() }) }
    /// Answers as the next queued reply says; a script answers by itself.
    fn ask(&self, asked: &RefCell<Vec<Value>>, q: &providers::Request<'_>) -> Result<providers::Reply, providers::Trouble> {
            if q.config["kind"] == "scripted" { return providers::chat(q); }
            asked.borrow_mut().push(json!({ "to": providers::label(q.config), "tools": q.tools.iter().map(|t| t["function"]["name"].clone()).collect::<Vec<_>>(), "messages": q.messages.len() }));
            let next = self.replies.borrow_mut().pop_front().unwrap_or_else(|| json!({ "error": "Nothing was queued." }));
            if next["stop"] == true { q.stop.stop(); self.h.events.append("harness.stop", json!({ "stopped": true }), About::default())?; }
            if let Some(t) = next["cancel"].as_str() { self.h.cancel_task(t)?; }
            if let Some(e) = next["error"].as_str() { return Err(providers::Trouble { text: e.into(), unreachable: next["unreachable"] == true, aborted: false }); }
            let u = |k: &str, or: i64| next["usage"][k].as_i64().unwrap_or(or);
            let calls = next["calls"].as_array().into_iter().flatten().map(|c| providers::Asked { id: s1(c, "id"), name: s1(c, "name"), arguments: Some(c["arguments"].clone()).filter(|a| !a.is_null()) }).collect();
            Ok(providers::Reply { text: s1(&next, "text"), calls, model: next["model"].as_str().unwrap_or("m").into(), usage: providers::Tokens { input: u("input", 10), output: u("output", 5), estimated: next["usage"]["estimated"] == true }, truncated: false, protocol_error: next["protocolError"].as_str().map(Into::into) })
    }
    fn work(&self) -> Res<Value> {
        let asked = RefCell::new(Vec::new());
        let r = Runner::with(&self.h, |q| self.ask(&asked, q));
        r.set_concurrency(1);
        if !r.start()? { return Ok("held elsewhere".into()); }
        r.run_ready()?;
        drop(r);
        Ok(asked.into_inner().into())
    }
    /// A project with its workspace named as the recording names it, on any system.
    fn placed(&self, p: liminal_harness::index::Project) -> Value {
        let mut v = p.to_json();
        v["workspace"] = format!("<profile>/{}", p.workspace.strip_prefix(&self.dir).expect("inside").to_string_lossy().replace('\\', "/")).into();
        v
    }
    fn answer(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let h = &self.h;
        let list = |l: Vec<Value>| -> Res<Value> { Ok(l.into()) };
        Ok(match op {
            "work" => self.work()?,
            "queue" => { self.replies.borrow_mut().extend(a.iter().cloned()); Value::Null }
            "attach" => { let how = How { attach: true, ..How::default() }; self.h = Harness::open(&self.dir.join("world"), self.clock.clone(), how)?; Value::Null }
            "news" => { let e = h.events.list(self.seen, 1000, None)?; self.seen = e.last().map_or(self.seen, |e| e.id); e.iter().map(|e| json!([e.at, e.kind, e.agent_id, e.task_id, e.data])).collect() }
            "tables" => digest(h.db())?["rows"].clone(),
            "rows" => rows(h.db().all(s(a, 0), &[])?),
            "usage" => { let mut u = h.usage()?; u.as_object_mut().expect("usage").shift_remove("historicalLedger"); u }
            "historicalLedger" => h.usage()?["historicalLedger"].clone(),
            "append" => { h.events.append(s(a, 0), a[1].clone(), About { agent: a.get(2).and_then(|w| w["agentId"].as_str()), task: a.get(2).and_then(|w| w["taskId"].as_str()) })?; Value::Null }
            "level" => h.autonomy(s(a, 0))?.to_json(),
            "setLevel" => h.set_autonomy(s(a, 0), &a[1], &a[2])?.to_json(),
            "suspend" => h.suspend(s(a, 0), &a[1], a[2] == true)?.to_json(),
            "classes" => h.classes()?,
            "assignClass" => h.assign_class(&a[0])?,
            "createAgent" => h.create_agent(&a[0])?.to_json(),
            "updateAgent" => h.update_agent(s(a, 0), &a[1])?.to_json(),
            "agent" => h.agent(s(a, 0))?.to_json(),
            "agents" => list(h.agents()?.iter().map(|x| x.to_json()).collect())?,
            "createProject" => self.placed(h.create_project(&a[0])?),
            "project" => self.placed(h.project(s(a, 0))?),
            "projects" => list(h.projects()?.into_iter().map(|x| self.placed(x)).collect())?,
            "createTask" => h.create_task(&a[0])?.to_json(),
            "task" => h.task(s(a, 0))?.to_json(),
            "tasks" => list(h.tasks(a.first().and_then(|o| o["limit"].as_i64()).unwrap_or(100))?.iter().map(|x| x.to_json()).collect())?,
            "messages" => h.messages(s(a, 0))?.into(),
            "scriptedTask" => h.scripted_task(s(a, 0))?.into(),
            "tokenBudget" => { let b = h.token_budget(s(a, 0))?; json!({ "used": b.used, "max": b.max, "left": b.left }) }
            "cancelTask" => json!(h.cancel_task(s(a, 0))?),
            "approvals" => list(h.approvals(a.first().and_then(|o| o["status"].as_str()).unwrap_or("pending"))?.iter().map(|x| x.to_json()).collect())?,
            "approval" => h.approval(s(a, 0))?.to_json(),
            "decide" => h.decide(s(a, 0), s(a, 1))?.to_json(),
            "createDepartment" => h.create_department(&a[0])?,
            "departments" => h.departments()?.into(),
            "assignDepartment" => h.assign_department(s(a, 0), a[1].as_str())?.to_json(),
            "removeDepartment" => { h.remove_department(s(a, 0))?; Value::Null }
            "setPriority" => h.set_priority(s(a, 0), &a[1])?.to_json(),
            "board" => { let o = a.first().cloned().unwrap_or_default(); Value::Object(h.board(o["projectId"].as_str(), o["departmentId"].as_str())?.into_iter().map(|(k, l)| (k.into(), l.iter().map(|t| t.to_json()).collect())).collect()) }
            "treasury.limits" => h.spend_limits()?.into(),
            "treasury.setLimit" => h.set_spend_limit(&a[0], v(a, 1))?,
            "treasury.removeLimit" => h.remove_spend_limit(&a[0], v(a, 1))?.into(),
            "treasury.usage" => h.spent(s(a, 0), a[1].as_str(), s(a, 2))?,
            "treasury.gate" => json!(h.spend_gate(s(a, 0))),
            "treasury.report" => h.treasury_report()?,
            "org.view" => h.organization()?,
            "org.found" => h.found_organization(&a[0])?,
            "org.update" => h.update_organization(&a[0], v(a, 1))?,
            "org.records" => { let o = v(a, 0); h.org_records(o["kind"].as_str(), o["archived"] == true)?.into() }
            "org.record" => h.org_record(&a[0])?,
            "org.addRecord" => h.add_org_record(&a[0])?,
            "org.updateRecord" => h.update_org_record(&a[0], &a[1], v(a, 2))?,
            "org.archiveRecord" => h.archive_org_record(&a[0], v(a, 1), a.get(2) != Some(&Value::Bool(false)))?,
            "hire" => h.hire(&a[0], |p| if let Some(no) = a.get(1).and_then(Value::as_str) { fail!("{no}") } else { Ok(p.clone()) })?.to_json(),
            "hr.former" => h.former_agents()?.into(),
            "hr.review" => h.dismissal(&a[0])?,
            "hr.fire" => h.dismiss(&a[0])?,
            "hr.rehire" => h.rehire(&a[0], v(a, 1))?.to_json(),
            "personnel.ladder" => h.rank_ladder(),
            "personnel.file" => h.personnel_file(s(a, 0))?,
            "personnel.files" => h.personnel_files()?,
            "personnel.setTitle" => h.set_job_title(s(a, 0), &a[1], v(a, 2))?,
            "personnel.review" => h.review_agent(s(a, 0), &a[1])?,
            "personnel.setRank" => h.set_rank(s(a, 0), &a[1], v(a, 2))?,
            "crew.reviews" => h.crew_reviews()?.into(),
            "crew.pairings" => h.pairings()?.into(),
            "crew.partners" => h.partners(s(a, 0))?.into(),
            "crew.savePairing" => h.save_pairing(&a[0])?,
            "crew.removePairing" => { h.remove_pairing(&a[0])?; true.into() }
            "office" => h.office()?,
            "assignOffice" => h.assign_office(&a[0])?,
            "officeRecord" => json!(liminal_harness::office::office_backup_record(h.db())?),
            "academy.list" => h.instructions(v(a, 0)["retired"] == true)?.into(),
            "academy.get" => h.instruction(&a[0])?,
            "academy.add" => h.add_instruction(&a[0])?,
            "academy.update" => h.update_instruction(&a[0], &a[1], v(a, 2))?,
            "academy.retire" => h.retire_instruction(&a[0], v(a, 1), a.get(2) != Some(&Value::Bool(false)))?,
            "academy.corrections" => h.corrections()?.into(),
            "academy.fromReview" => h.instruction_from_review(s(a, 0))?,
            "academy.applied" => h.instructions_applied(s(a, 0))?.into(),
            "memory.create" => h.create_memory(&a[0])?,
            "memory.get" => h.memory(s(a, 0))?,
            "memory.history" => h.memory_history(s(a, 0))?.into(),
            "memory.update" => h.update_memory(s(a, 0), &a[1])?,
            "memory.remove" => { h.remove_memory(s(a, 0))?; json!({ "deleted": 1 }) }
            "memory.clear" => json!({ "deleted": h.clear_memories(a[0]["scope"].as_str(), a[0]["ownerId"].as_str())? }),
            "memory.list" => { let o = v(a, 0); h.memories(Find { scope: o["scope"].as_str(), owner: o["ownerId"].as_str(), kind: o["kind"].as_str(), words: o["q"].as_str().unwrap_or(""), limit: o["limit"].as_i64(), offset: o["offset"].as_i64().unwrap_or(0) })? }
            "memory.summarize" => { let (t, n) = h.summarize(&a[0])?; json!({ "task": t.to_json(), "count": n }) }
            "memory.retention" => h.retention()?,
            "memory.setRetention" => h.set_retention(&a[0], v(a, 1))?,
            "memory.removeRetention" => { h.remove_retention(s(a, 0), v(a, 1))?; json!({ "removed": 1 }) }
            "memory.expire" => json!({ "removed": h.expire_memories()? }),
            "memory.ingest" => h.ingest(&a[0])?,
            "memory.duplicates" => h.duplicate_memories()?.into(),
            "memory.consolidate" => { let ids: Option<Vec<String>> = v(a, 0)["ids"].as_array().map(|l| l.iter().filter_map(Value::as_str).map(Into::into).collect()); json!({ "removed": h.consolidate_memories(ids.as_deref())? }) }
            "memory.export" => h.export_memories()?,
            "memory.import" => { let (added, skipped) = h.import_memories(&a[0])?; json!({ "added": added, "skipped": skipped }) }
            "library.add" => h.add_document(&a[0])?,
            "library.large" => { h.add_document(&json!({ "scope": "colony", "name": a[0], "text": s(a, 1).repeat(a[2].as_u64().expect("count") as usize) }))?; Value::Null }
            "library.get" => h.document(s(a, 0))?,
            "library.wording" => h.document_wording(s(a, 0), &a[1])?,
            "library.list" => { let o = v(a, 0); h.documents(Shelf { scope: o["scope"].as_str(), owner: o["ownerId"].as_str(), kind: o["kind"].as_str() })? }
            "library.revise" => h.revise_document(s(a, 0), &a[1])?,
            "library.file" => h.file_document(&a[0])?,
            "library.adopt" => { let (filed, left) = h.adopt_documents()?; json!({ "filed": filed, "left": left }) }
            "library.remove" => json!({ "removed": 1, "parts": h.remove_document(s(a, 0))? }),
            "library.cited" => h.memories_cited(s(a, 0))?.into(),
            "library.recent" => h.recent_retrievals(a.first().and_then(Value::as_i64).unwrap_or(20))?.into(),
            "office.queue" => h.approval_queue()?,
            "office.history" => h.approval_history(a.first().and_then(Value::as_i64).unwrap_or(30))?.into(),
            "office.whole" => h.approval_text(s(a, 0))?,
            "planning.get" => h.plan(s(a, 0))?,
            "planning.list" => h.plans()?.into(),
            "planning.create" => h.create_plan(&a[0])?,
            "planning.update" => h.update_plan(s(a, 0), &a[1], v(a, 2))?,
            "planning.addStep" => h.add_plan_step(s(a, 0), &a[1], v(a, 2))?,
            "planning.removeLastStep" => h.remove_last_plan_step(s(a, 0), v(a, 1))?,
            "planning.setSteps" => h.set_plan_steps(s(a, 0), &a[1], v(a, 2))?,
            "planning.start" => h.start_plan(s(a, 0), v(a, 1))?,
            "planning.stop" => h.stop_plan(s(a, 0), v(a, 1))?,
            "planning.go" => h.go_plan(s(a, 0), v(a, 1))?,
            "planning.retry" => h.retry_plan_step(s(a, 0), &a[1], v(a, 2))?,
            "planning.propose" => h.propose_plan(s(a, 0), s(a, 1), v(a, 2))?,
            "planning.accept" => h.accept_plan_proposal(s(a, 0), v(a, 1))?,
            "ledger.add" => h.add_ledger_entry(&a[0])?,
            "ledger.update" => h.update_ledger_entry(&a[0], &a[1], v(a, 2))?,
            "ledger.remove" => { h.remove_ledger_entry(&a[0], v(a, 1))?; json!({ "removed": true }) }
            "ledger.list" => h.ledger_entries(&a[0])?,
            "ledger.summary" => h.ledger_summary(&a[0])?,
            "ledger.recurring" => h.recurring_items()?.into(),
            "ledger.addRecurring" => h.add_recurring_item(&a[0])?,
            "ledger.post" => h.post_recurring_item(&a[0], v(a, 1))?,
            "ledger.endRecurring" => h.end_recurring_item(&a[0], v(a, 1))?,
            "ledger.prices" => h.model_prices()?.into(),
            "ledger.setPrice" => h.set_model_price(&a[0], v(a, 1))?,
            "ledger.removePrice" => h.remove_model_price(&a[0], &a[1], v(a, 2))?.into(),
            "ledger.modelCosts" => h.model_costs(&a[0])?,
            "models.route" => h.route(s(a, 0))?,
            "models.routes" => h.routes()?.into(),
            "models.moved" => h.moved_calls(a.first().and_then(Value::as_i64).unwrap_or(20))?.into(),
            "models.setFallbacks" => h.set_fallbacks(s(a, 0), &a[1], v(a, 2), v(a, 3)["allowOffDevice"] == true)?,
            "crm.list" => h.contacts(&a[0])?,
            "crm.get" => h.contact(&a[0])?,
            "crm.summary" => h.sales_summary()?,
            "crm.add" => h.add_contact(&a[0])?,
            "crm.update" => h.update_contact(&a[0], &a[1], v(a, 2))?,
            "crm.move" => h.move_contact(&a[0], &a[1], v(a, 2))?,
            "crm.setConsent" => h.set_contact_consent(&a[0], &a[1], v(a, 2))?,
            "crm.log" => h.log_contact(&a[0], &a[1])?,
            "crm.archive" => h.archive_contact(&a[0], v(a, 1), true)?,
            "crm.restore" => h.archive_contact(&a[0], v(a, 1), false)?,
            "crm.remove" => h.remove_contact(&a[0], v(a, 1))?,
            "crm.draft" => h.draft_for_contact(&a[0], &a[1])?,
            "crm.exportCsv" => { let (csv, count) = h.export_contacts(v(a, 0)["archived"] == true)?; json!({ "csv": csv, "count": count }) }
            "crm.importCsv" => h.import_contacts(&a[0])?,
            "csv" => { let hex = s(a, 0); json!(crm::parse_csv(&crm::decode_csv(&(0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).expect("hex")).collect::<Vec<_>>())?)?) }
            "integrations" => {
                const LOOKED_UP: &[&str] = &["files", "schedules", "watched", "hooks", "discord-status", "github", "google-drive", "gmail", "google-calendar", "discord-messages", "notion", "databases"];
                h.integrations_with(&|k| a[0][k].as_str().is_some_and(|v| !v.is_empty())).into_iter().filter_map(|r| {
                    let id = r["id"].as_str().expect("an id");
                    let models = id.starts_with("models-");
                    if LOOKED_UP.contains(&id) || models && !r["now"].as_str().is_some_and(|n| n.contains("Claude Code")) { Some(r) } else if models { Some(json!([r["id"], r["name"], r["group"], r["now"], r["where"]])) } else { None }
                }).collect()
            }
            "parseDay" => json!(crm::parse_day(s(a, 0))),
            "digest" => js::sha256(js::stringify(&self.answer(s(a, 0), &a[1..])?)).into(),
            "quiet" => { self.answer(s(a, 0), &a[1..])?; Value::Null }
            op if op.starts_with("sites.") || rooms::STUDIO.contains(&op) => rooms::studio(h, &self.dir, &self.drawer, op, a)?,
            op if op.starts_with("media.") || rooms::MEDIA.contains(&op) => rooms::media(h, &self.dir, op, a)?,
            "campaigns.list" => h.campaigns()?.into(),
            "campaigns.get" => h.campaign(&a[0])?,
            "campaigns.calendar" => h.campaign_calendar(&a[0])?,
            "campaigns.create" => h.create_campaign(&a[0])?,
            "campaigns.update" => h.update_campaign(&a[0], &a[1], v(a, 2))?,
            "campaigns.remove" => json!({ "removed": true, "cancelled": h.remove_campaign(&a[0], v(a, 1))? }),
            "campaigns.addPiece" => h.add_piece(&a[0], &a[1])?,
            "campaigns.updatePiece" => h.update_piece(&a[0], &a[1], v(a, 2))?,
            "campaigns.removePiece" => json!({ "removed": true, "cancelled": h.remove_piece(&a[0], v(a, 1))? }),
            "campaigns.reopen" => h.reopen_piece(&a[0], v(a, 1))?,
            "campaigns.submit" => h.submit_piece(&a[0], v(a, 1))?,
            "campaigns.approve" => h.approve_piece(&a[0], v(a, 1))?,
            "campaigns.sendBack" => h.send_piece_back(&a[0], &a[1], v(a, 2))?,
            "campaigns.recordPublished" => { let files: Vec<(String, String)> = v(a, 3)["files"].as_array().into_iter().flatten().map(|f| (s1(f, "assetId"), s1(f, "sha256"))).collect(); h.record_published(&a[0], &a[1], v(a, 2), &files)? }
            "campaigns.askDraft" => h.ask_piece_draft(&a[0], &a[1], v(a, 2))?,
            "campaigns.useProposal" => h.use_piece_proposal(&a[0], v(a, 1))?,
            "campaigns.dropProposal" => h.drop_piece_proposal(&a[0], v(a, 1))?,
            "restore" => match s(a, 1) {
                "restoreMedia" => { liminal_harness::media::restore_media(h.db())?; Value::Null }
                "restoreSites" => { liminal_harness::web_studio::restore_sites(h.db())?; Value::Null }
                "restoreCampaigns" => { liminal_harness::campaigns::restore_campaigns(h.db())?; Value::Null }
                "restoreWatches" => { liminal_harness::watch::restore_watches(h.db())?; Value::Null }
                "restoreModels" => { liminal_harness::models::restore_models(h.db())?; Value::Null }
                "restoreLedger" => { liminal_harness::ledger::restore_ledger(h.db())?; Value::Null }
                "restorePlanning" => { liminal_harness::planning::restore_planning(h.db())?; Value::Null }
                "restoreAcademy" => liminal_harness::academy::restore_academy(h.db())?,
                "restoreLibrary" => { liminal_harness::library::restore_library(h.db())?; Value::Null }
                "restoreMemoryBank" => { liminal_harness::memory::restore_memory_bank(h.db())?; Value::Null }
                "restoreTreasury" => { liminal_harness::treasury::restore_treasury(h.db())?; Value::Null }
                "restoreOrganization" => liminal_harness::org::restore_organization(h.db())?,
                "restorePersonnel" => liminal_harness::personnel::restore_personnel(h.db())?,
                f => panic!("no {f}"),
            },
            _ => rooms::answer(h, &self.clock, op, a)?,
        })
    }
}
fn v(a: &[Value], i: usize) -> &Value { a.get(i).unwrap_or(&Value::Null) }
fn s1(v: &Value, k: &str) -> String { v[k].as_str().unwrap_or("").into() }
impl Subject for World {
    fn open(x: &Stage) -> Res<Self> { World::open(x, How::default()) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { let dir = self.dir.clone(); settled(&dir, self.answer(op, a)) }
}
#[test] fn the_record_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-record.json")), 7); }
#[test] fn the_runner_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-runner.json")), 11); }
#[test] fn memory_and_recovery_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-memory.json")), 5); }
#[test] fn the_treasury_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-treasury.json")), 9); }
#[test] fn the_staff_rooms_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-people.json")), 8); }
#[test] fn the_organization_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-org.json")), 4); }
#[test] fn the_memory_archive_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-archive.json")), 8); }
#[test] fn the_library_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-library.json")), 7); }
#[test] fn the_academy_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-academy.json")), 4); }
#[test] fn the_planning_room_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-planning.json")), 8); }
#[test] fn the_approval_office_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-approvals.json")), 1); }
#[test] fn the_ledger_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-ledger.json")), 5); }
#[test] fn the_model_lab_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-models.json")), 3); }
#[test] fn the_sales_floor_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-crm.json")), 4); }
#[test] fn contact_drafts_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-drafts.json")), 5); }
#[test] fn the_campaign_desk_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-campaigns.json")), 3); }
#[cfg(unix)] // the times of files are kept to the millisecond the case sets
#[test] fn the_media_studio_answers_as_recorded() { assert_eq!((run::<World>(include_str!("../../../cases/harness-media.json")), run::<World>(include_str!("../../../cases/harness-media-drafts.json"))), (5, 3)); }
#[test] fn the_web_studio_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-sites.json")), 7); }
#[test] fn campaign_proposals_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-proposals.json")), 5); }
#[test] fn the_register_of_integrations_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-integrations.json")), 3); }
#[test] fn the_automation_bay_answers_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-automation.json")), 8); }
#[test] fn workflow_runs_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-automation-runs.json")), 6); }
#[cfg(unix)] // some of the names are not allowed elsewhere
#[test] fn watches_and_calls_answer_as_recorded() { assert_eq!(run::<World>(include_str!("../../../cases/harness-watch.json")), 7); }
/// A world whose answers name commits, dates and this computer's folders by stand-ins.
#[cfg(unix)]
struct Lab { w: World, commits: Vec<String> }
#[cfg(unix)]
impl Subject for Lab {
    fn open(x: &Stage) -> Res<Self> { Ok(Self { w: World::open(x, How::default())?, commits: Vec::new() }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let (dir, args) = (self.w.dir.clone(), a.iter().filter_map(Value::as_str).collect::<Vec<_>>());
        let got = match op {
            "git" => { rooms::git(&dir.join("world/workspaces/tide-tables"), &args); Ok(Value::Null) }
            "gitIn" => Ok(rooms::git(&dir.join(args[0]), &args[1..]).into()),
            "source" => { for a in [&["init", "-q", "-b", "trunk"][..], &["add", "-A"], &["commit", "-q", "-m", "first"], &["remote", "add", "origin", "https://example.invalid/x.git"]] { rooms::git(&dir.join("src"), a); } Ok(Value::Null) }
            "importFrom" => self.w.h.import_repo(args[0], &dir.join(args[1]).to_string_lossy()),
            "importOwn" => self.w.h.import_repo(args[0], &dir.join("world").to_string_lossy()),
            _ => self.w.answer(op, a),
        };
        let here = |t: &str| t.replace(&*dir.to_string_lossy(), "<profile>");
        match got {
            Ok(v) => Ok(js::parse(&here(&rooms::mask(&dir, &mut self.commits, &js::stringify(&v)))).expect("masked text reads")),
            Err(e) => Err(liminal_base::Fail(rooms::mask(&dir, &mut self.commits, &here(&e.0)))),
        }
    }
}
#[cfg(unix)] // its checks run the shell that Unix has
#[test] fn the_engineering_lab_answers_as_recorded() { assert_eq!(run::<Lab>(include_str!("../../../cases/harness-devtools.json")), 8); }
#[cfg(unix)]
#[test] fn checks_answer_as_recorded() { assert_eq!(run::<Lab>(include_str!("../../../cases/harness-checks.json")), 4); }

/// A world whose models are asked over HTTP, at a stand-in on this computer, two tasks at once.
struct Wired { at: StandIn, w: World }
impl Wired {
    fn states(&self) -> Res<Value> { Ok(self.w.h.db().all("SELECT title, status, result, error, usage FROM tasks ORDER BY rowid", &[])?.into_iter().map(|t| t.into_iter().map(|(_, v)| v).collect::<Value>()).collect()) }
    fn answer(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let h = &self.w.h;
        let run = || -> Res<Runner<'_>> { let r = Runner::new(h); r.start()?; Ok(r) };
        let keys = |v: &Value| providers::Keys::Given(Arc::new(v["env"].as_object().cloned().unwrap_or_default()));
        h.use_keys(keys(&json!({ "env": { "MADE_UP_KEY": "made-up-key" } })));
        Ok(match op {
            "serve" => { self.at.give(a); Value::Null }
            "queueAll" => { self.w.replies.borrow_mut().extend(a.iter().cloned()); Value::Null }
            "asked" => { let mut l: Vec<[Value; 3]> = self.at.asked().into_iter().map(|x| [x[0].clone(), x[2].clone(), x[3].clone()]).collect(); let text = |x: &[Value; 3]| x.iter().map(|v| v.as_str().unwrap_or("")).collect::<Vec<_>>().join(","); l.sort_by(|a, b| js::cmp(&text(a), &text(b))); json!(l) }
            "run" => { run()?.run_ready()?; self.states()? }
            "stopDuring" => {
                let r = run()?;
                let stop = r.stopper();
                let other = self.at.after(a[0].as_u64().expect("count") as usize, move || stop.stop());
                r.run_ready()?;
                other.join().expect("stopped");
                r.stop_all()?;
                let was = self.states()?;
                r.resume()?;
                r.run_ready()?;
                json!([was, self.states()?])
            }
            "cancelDuring" => {
                let r = run()?;
                let (folder, clock, id) = (h.folder.clone(), self.w.clock.clone(), s(a, 0).to_owned());
                let other = self.at.after(1, move || { Harness::open(&folder, clock, How { attach: true, ..How::default() }).expect("opens").cancel_task(&id).expect("cancelled"); });
                r.run_ready()?;
                other.join().expect("cancelled");
                self.states()?
            }
            "held" => {
                let asked = RefCell::new(Vec::new());
                let r = Runner::with(h, |q| {
                    let (refuse, fill) = self.w.replies.borrow().front().map_or((false, false), |n| (n["refuse"] == true, n["fill"] == true));
                    if refuse { h.db().exec("PRAGMA query_only=1")?; }
                    if fill { h.db().exec("PRAGMA max_page_count=1")?; }
                    self.w.ask(&asked, q)
                });
                r.start()?;
                let no = r.run_ready().expect_err("refused");
                assert_eq!(r.run_ready().expect_err("still refused"), no);
                let was = (r.status().problem, self.states()?, h.events.list(0, 1000, None)?.len());
                if a.first() == Some(&Value::Bool(true)) { r.stop_all().expect_err("refused too"); }
                h.db().exec("PRAGMA query_only=0; PRAGMA max_page_count=4294967294")?;
                r.run_ready()?;
                assert_eq!((r.status().problem, r.status().running), (None, vec![]));
                let count = asked.borrow().len();
                json!([was.0, was.1, was.2, count, self.states()?])
            }
            "models.check" => {
                let r = h.check_models_within(s(a, 0), &keys(v(a, 1)), v(a, 1)["timeoutMs"].as_i64());
                h.db().exec("UPDATE events SET data=json_set(data, '$.ms', 0) WHERE type='provider.health'")?; // how long an answer took is no two runs' alike
                r.and_then(|_| h.route(s(a, 0)))?
            }
            "dev.saveCheck" => { let mut c = self.w.answer(op, a)?; c["resolved"] = "found".into(); c }
            _ => self.w.answer(op, a)?,
        })
    }
}
impl Subject for Wired {
    fn open(x: &Stage) -> Res<Self> { Ok(Self { at: StandIn::listen()?, w: World::open(x, How::default())? }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let a = self.at.put(&a.into());
        match self.answer(op, a.as_array().expect("arguments")) { Ok(v) => Ok(self.at.take(&v)), Err(e) => Err(liminal_base::Fail(self.at.words(&e.0))) }
    }
}
#[cfg(unix)] // a case runs a check
#[test] fn models_asked_over_http_answer_as_recorded() { assert_eq!(run::<Wired>(include_str!("../../../cases/harness-network.json")), 11); }
