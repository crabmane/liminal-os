//! A receipt's summary carried from one world to a project of another (src/core/world-share.js):
//! counts and times only, never what was checked. Both sides approve the exact summary, by its
//! fingerprint, and it is kept unchanged in a small database of its own in the receiving world.
use crate::{mall::Mall, multiverse::{valid_id, DEFAULT, Multiverse}};
use liminal_base::{fail, files, js, json, Db, Res, Value};
use std::fs;

const STATUSES: [&str; 3] = ["review", "choice", "blocked"];
const CHECKS_MAX: usize = 2048;
const MAX_IMPORTS: i64 = 500;

fn count(list: &Value) -> Res<Value> {
    if list.is_null() { return Ok(Value::Null); }
    let Some(list) = list.as_array().filter(|l| l.len() <= CHECKS_MAX && l.iter().all(|x| x["exists"].is_boolean())) else { fail!("Receipt has unsupported evidence counts.") };
    Ok(json!({"checked": list.len(), "broken": list.iter().filter(|x| x["exists"] == false).count()}))
}
/// `scope` is `{sourceWorldId, receiptId, destinationId, projectId}`. Answers `{fingerprint, summary}`.
pub fn preview(worlds: &mut Multiverse, scope: &Value) -> Res<Value> {
    let id = |k: &str| scope[k].as_str().filter(|s| valid_id(s));
    let (Some(source), Some(receipt), Some(destination), Some(project)) = (id("sourceWorldId"), js::safe_int(&scope["receiptId"]).filter(|n| *n > 0), id("destinationId").filter(|d| scope["sourceWorldId"] != *d), id("projectId").filter(|p| *p != DEFAULT)) else {
        fail!("Choose distinct worlds and a specific receipt and destination project.")
    };
    worlds.get(source)?;
    worlds.get(destination)?.project(project)?;
    let from = worlds.get(source)?;
    let r = from.receipt(receipt)?;
    from.project(r["project"].as_str().unwrap_or(""))?;
    let created = js::safe_int(&r["created"]).filter(|n| *n >= 0);
    let Some(created) = created.filter(|_| STATUSES.iter().any(|s| r["status"] == *s)) else { fail!("Unsupported receipt.") };
    let summary = json!({"version": 1, "sourceWorldId": source, "sourceReceiptId": receipt, "destinationWorldId": destination, "destinationProjectId": project,
        "status": r["status"], "checkedAt": created, "before": count(&r["before"])?, "after": count(&r["after"])?});
    // The whole summary and both scopes are bound, never what the receipt was about.
    Ok(json!({"fingerprint": js::sha256(js::stringify(&summary)), "summary": summary}))
}
fn allowed(file: &std::path::Path) -> Res<bool> {
    let info = match fs::symlink_metadata(file) { Ok(i) => i, Err(e) if files::missing(&e) => return Ok(false), Err(e) => return Err(e.into()) };
    if !info.is_file() || files::links(&info) != 1 || files::real(file)? != file { fail!("World-share storage was redirected."); }
    Ok(true)
}
fn store(mall: &Mall, reading: bool) -> Res<Option<Db>> {
    let file = mall.root.join("world-shares.db");
    let existed = allowed(&file)?;
    if reading && !existed { return Ok(None); }
    for side in ["-journal", "-wal", "-shm"] { allowed(&mall.root.join(format!("world-shares.db{side}")))?; }
    if !existed { files::create_private(&file)?; }
    let db = if reading { Db::read_only(&file)? } else { Db::open(&file)? };
    db.exec("PRAGMA busy_timeout=1500")?;
    if !reading {
        db.exec("CREATE TABLE IF NOT EXISTS summaries (
      fingerprint TEXT PRIMARY KEY, project TEXT NOT NULL, source_world TEXT NOT NULL, source_receipt INTEGER NOT NULL,
      summary TEXT NOT NULL, UNIQUE(project,source_world,source_receipt)
    );")?;
    }
    Ok(Some(db))
}
/// `input` is the scope with `{fingerprint, sourceApproved, destinationApproved}`.
pub fn commit(worlds: &mut Multiverse, input: &Value) -> Res<Value> {
    if input["sourceApproved"] != true || input["destinationApproved"] != true { fail!("Confirm both the source world and the destination project."); }
    let Some(fingerprint) = input["fingerprint"].as_str().filter(|f| f.len() == 64 && f.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))) else { fail!("Preview the exact receipt summary first.") };
    let record = preview(worlds, input)?;
    if record["fingerprint"] != fingerprint { fail!("Receipt summary or destination changed. Preview it again."); }
    let s = &record["summary"];
    let key = [s["destinationProjectId"].clone(), s["sourceWorldId"].clone(), s["sourceReceiptId"].clone()];
    let text = js::stringify(s);
    let Some(db) = store(worlds.get(s["destinationWorldId"].as_str().unwrap_or(""))?, false)? else { return Ok(record) };
    db.transaction(|| {
        if let Some(prev) = db.get("SELECT fingerprint,summary FROM summaries WHERE project=? AND source_world=? AND source_receipt=?", &key)? {
            if prev["fingerprint"] != fingerprint || prev["summary"] != text { fail!("An immutable summary already exists for this receipt and project."); }
            return Ok(());
        }
        if db.int("SELECT COUNT(*) n FROM summaries", &[])? >= MAX_IMPORTS { fail!("This world has 500 imported summaries."); }
        db.run("INSERT INTO summaries(fingerprint,project,source_world,source_receipt,summary) VALUES(?,?,?,?,?)", &[&[json!(fingerprint)][..], &key, &[json!(text)]].concat())?;
        Ok(())
    })?;
    Ok(record)
}
fn check_stored(s: &Value, destination: &str, project: &str) -> Res<()> {
    const KEYS: [&str; 9] = ["version", "sourceWorldId", "sourceReceiptId", "destinationWorldId", "destinationProjectId", "status", "checkedAt", "before", "after"];
    if !s.as_object().is_some_and(|m| m.len() == KEYS.len() && KEYS.iter().all(|k| m.contains_key(*k))) || s["version"].as_f64() != Some(1.0)
        || !s["sourceWorldId"].as_str().is_some_and(|w| valid_id(w) && w != destination) || !js::safe_int(&s["sourceReceiptId"]).is_some_and(|n| n > 0) || s["destinationWorldId"] != destination || s["destinationProjectId"] != project
        || !STATUSES.iter().any(|x| s["status"] == *x) || !js::safe_int(&s["checkedAt"]).is_some_and(|n| n >= 0) { fail!("A stored summary did not match its allowed scope or schema."); }
    for e in [&s["before"], &s["after"]] {
        if e.is_null() { continue; }
        let (checked, broken) = (js::safe_int(&e["checked"]).unwrap_or(-1), js::safe_int(&e["broken"]).unwrap_or(-1));
        if !e.as_object().is_some_and(|m| m.len() == 2) || !(0..=CHECKS_MAX as i64).contains(&checked) || !(0..=checked).contains(&broken) { fail!("Invalid stored summary counts."); }
    }
    Ok(())
}
/// The newest hundred summaries a project was given.
pub fn list(worlds: &mut Multiverse, destination: &str, project: &str) -> Res<Value> {
    let mall = worlds.get(destination)?;
    mall.project(project)?;
    let Some(db) = store(mall, true)? else { return Ok(json!([])) };
    db.all("SELECT fingerprint,summary FROM summaries WHERE project=? ORDER BY rowid DESC LIMIT 100", &[json!(project)])?.into_iter().map(|r| {
        let summary = js::read(r["summary"].as_str().unwrap_or(""))?;
        check_stored(&summary, destination, project)?;
        if r["fingerprint"] != js::sha256(js::stringify(&summary)) { fail!("A stored summary did not match its fingerprint."); }
        Ok(json!({"fingerprint": r["fingerprint"], "summary": summary}))
    }).collect()
}
