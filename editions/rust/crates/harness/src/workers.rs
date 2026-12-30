//! The record of a world's workers: other computers of the owner's that answer model calls for it. Rust
//! counterpart of the parts of `src/harness/workers.js` and `src/harness/worker.js` that need no link:
//! join codes, who is enrolled, the key of each, revoking and removing one, what each was asked, and what
//! is kept of anything the other end says, in both directions.
//!
//! The link itself is not here, so no worker can enroll, connect or be asked. The original's is TLS 1.2
//! with a key both ends hold beforehand (ECDHE-PSK-CHACHA20-POLY1305). The TLS library of this edition,
//! rustls, has no such keys, and another way to connect would not reach the workers there are. Until that
//! is settled `workers_status` says that nothing listens, which is so.
//!
//! No key is in the database: a worker's is made from `worker-secret`, a file only the owner can read,
//! and the worker's id. Revoking refuses it.
use crate::auth::ensure_token;
use crate::events::About;
use crate::index::{maybe, text, whole, Harness, Row};
use crate::providers::{self, Keys, Reply, Request, Stop, Trouble};
use hmac::{Hmac, KeyInit, Mac};
use liminal_base::{fail, files, ids, js, json, Fail, Map, Res, Value};
use std::path::Path;

pub const SECRET_FILE: &str = "worker-secret";
/// Where a worker keeps its own key, in a folder of its own.
pub const STATE_FILE: &str = "worker.json";
const MAX_WORKERS: i64 = 32;
const ROLES: &[&str] = &["system", "user", "assistant", "tool"];

fn alnum(c: char) -> bool { c.is_ascii_alphanumeric() }
fn hexed(t: &str, n: usize) -> bool { t.len() == n && t.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) }
fn needs() -> impl Iterator<Item = String> { providers::ON_WORKER.iter().map(|k| format!("model:{k}")) }
fn what(need: &str) -> &str { match need { "model:ollama" => "Ollama", "model:claude-code" => "Claude Code", "model:scripted" => "the scripted demo", n => n } }

/// What a one-time join code says: where the colony listens, and the key that proves the code.
#[derive(Clone, PartialEq, Eq)]
pub struct Join { pub host: String, pub port: u16, pub id: String, pub key: String }
pub fn join_code(j: &Join) -> String { format!("LW1.{}", js::to_base64url(js::stringify(&json!({ "h": j.host, "p": j.port, "i": j.id, "k": j.key })).as_bytes())) }
pub fn parse_join(code: &str) -> Res<Join> {
    let read = || {
        let own = js::trim(code).strip_prefix("LW1.").filter(|c| (20..=600).contains(&c.len()) && c.chars().all(|c| alnum(c) || c == '_' || c == '-'))?;
        let v = js::parse(&String::from_utf8_lossy(&js::from_base64(own)))?;
        let m = v.as_object().filter(|m| m.len() == 4)?;
        let part = |k: &str| m.get(k).and_then(Value::as_str).map(str::to_owned);
        Some(Join { host: part("h").filter(|h| h.parse::<std::net::IpAddr>().is_ok())?, port: m.get("p").and_then(js::safe_int).and_then(|p| u16::try_from(p).ok()).filter(|p| *p > 0)?, id: part("i").filter(|i| hexed(i, 32))?, key: part("k").filter(|k| hexed(k, 64))? })
    };
    match read() { Some(j) => Ok(j), None => fail!("That is not a LIMINAL worker join code. Copy the whole code (it starts with LW1.) from the colony's Relay Tower.") }
}
pub fn clean_name(raw: &str) -> Res<String> {
    let n = js::trim(raw);
    if !(1..=40).contains(&n.len()) || !n.starts_with(alnum) || !n.chars().all(|c| alnum(c) || " ._-".contains(c)) { fail!("A worker name is 1–40 letters, digits, spaces, dots, dashes or underscores."); }
    Ok(n.into())
}
fn clean_platform(p: &Value) -> Res<Value> {
    if !p.is_object() { fail!("The worker did not say what machine it is."); }
    let word = |k: &str, n: usize| p[k].as_str().filter(|w| (1..=n).contains(&w.len()) && w.chars().all(|c| alnum(c) || "_.+ -".contains(c))).unwrap_or("?").to_owned();
    let int = |k: &str, most: i64| js::safe_int(&p[k]).filter(|n| (0..=most).contains(n)).unwrap_or(0);
    Ok(json!({ "os": word("os", 20), "arch": word("arch", 20), "release": word("release", 60), "cpus": int("cpus", 4096), "memMB": int("memMB", 1 << 24), "node": word("node", 30) }))
}
/// What a worker says it can run, less anything a worker does not run.
pub fn clean_caps(c: &Value) -> Value {
    let list = |k: &str, ok: &dyn Fn(&str) -> bool| { let mut out: Vec<&str> = Vec::new(); for n in c[k].as_array().into_iter().flatten().filter_map(Value::as_str).filter(|n| ok(n)) { if !out.contains(&n) { out.push(n); } } out };
    let mut models = list("models", &|m| (1..=128).contains(&m.len()) && m.starts_with(alnum) && m.chars().all(|c| alnum(c) || "._:/-".contains(c)));
    models.truncate(64);
    json!({ "needs": list("needs", &|n| needs().any(|x| x == n)), "models": models })
}
/// A worker's reply is a model's output that nobody vouches for; it gets the shape a provider here returns.
pub fn clean_reply(r: &Value, worker: &str) -> Res<Value> {
    if !r.is_object() { fail!("The worker sent no reply."); }
    let count = |v: &Value| js::safe_int(v).filter(|n| *n >= 0).unwrap_or(0).min(1_000_000_000);
    let word = |v: &Value, or: &str, n: usize| js::head(&if js::truthy(v) { js::string(Some(v)) } else { or.to_owned() }, n).to_owned();
    let calls: Vec<Value> = r["toolCalls"].as_array().into_iter().flatten().take(16).enumerate().map(|(i, t)| json!({ "id": word(&t["id"], &format!("call_{i}"), 80), "name": word(&t["name"], "", 80), "arguments": Some(&t["arguments"]).filter(|a| a.is_object()) })).collect();
    let mut out = json!({ "text": js::head(r["text"].as_str().unwrap_or(""), 200_000), "toolCalls": calls, "model": word(&r["model"], "", 120), "usage": { "input": count(&r["usage"]["input"]), "output": count(&r["usage"]["output"]), "estimated": r["usage"]["estimated"] != false }, "worker": worker });
    if r["truncated"] == true { out["truncated"] = true.into(); }
    if let Some(e) = r["protocolError"].as_str().filter(|e| !e.is_empty()) { out["protocolError"] = js::head(e, 500).into(); }
    Ok(out)
}

impl Harness {
    fn worker_row(&self, id: &str) -> Res<Row> { match self.row("SELECT * FROM workers WHERE id=?", &[id.into()])? { Some(r) => Ok(r), None => fail!("No such worker.") } }
    /// The key of a worker's link, as the original makes it, so one enrolled there has the same key here.
    pub fn worker_key(&self, id: &str, generation: i64) -> Res<[u8; 32]> {
        let (_, secret) = ensure_token(&self.folder, SECRET_FILE)?;
        let secret: Vec<u8> = (0..secret.len()).step_by(2).filter_map(|i| u8::from_str_radix(&secret[i..i + 2], 16).ok()).collect();
        let mut m = Hmac::<sha2::Sha256>::new_from_slice(&secret).map_err(|_| Fail::new("The worker secret cannot be used."))?;
        m.update(format!("liminal-worker-key:v1:{id}:{generation}").as_bytes());
        Ok(m.finalize().into_bytes().into())
    }
    /// Takes in a computer that has proven a join code; the link would call this. Answers its id, name and key.
    pub fn admit_worker(&self, said: &Value, address: &str) -> Res<(String, String, [u8; 32])> {
        let name = clean_name(&if said["name"].is_null() { String::new() } else { js::string(Some(&said["name"])) })?;
        let platform = clean_platform(&said["platform"])?;
        if self.workers_active()? >= MAX_WORKERS { fail!("This colony already has {MAX_WORKERS} workers. Revoke one first."); }
        let id = ids::uuid();
        self.events.transaction(|| {
            self.run("INSERT INTO workers(id,name,key_gen,status,platform,capabilities,concurrency,enrolled_at,last_address) VALUES(?,?,1,'active',?,?,1,?,?)",
                &[id.as_str().into(), name.as_str().into(), js::stringify(&platform).into(), js::stringify(&json!({ "needs": [], "models": [] })).into(), self.now().into(), js::head(address, 64).into()])?;
            self.events.append("worker.enrolled", json!({ "worker": id, "name": name }), About::default()).map(|_| ())
        })?;
        self.changed();
        let key = self.worker_key(&id, 1)?;
        Ok((id, name, key))
    }
    fn workers_active(&self) -> Res<i64> { self.db().int("SELECT count(*) n FROM workers WHERE status='active'", &[]) }
    /// Refuses the worker's key from now on.
    pub fn revoke_worker(&self, id: &str) -> Res<Value> {
        let r = self.worker_row(id)?;
        if r["status"] == "revoked" { return worker_view(&r); }
        self.events.transaction(|| {
            self.run("UPDATE workers SET status='revoked', revoked_at=? WHERE id=?", &[self.now().into(), id.into()])?;
            self.events.append("worker.revoked", json!({ "worker": id, "name": r["name"] }), About::default()).map(|_| ())
        })?;
        self.changed();
        worker_view(&self.worker_row(id)?)
    }
    pub fn forget_worker(&self, id: &str) -> Res<Value> {
        if self.worker_row(id)?["status"] != "revoked" { fail!("Revoke the worker before removing it from the list."); }
        self.run("DELETE FROM workers WHERE id=?", &[id.into()])?;
        self.changed();
        Ok(json!({ "removed": id }))
    }
    pub fn workers(&self) -> Res<Vec<Value>> { self.rows("SELECT * FROM workers ORDER BY status, enrolled_at", &[])?.iter().map(worker_view).collect() }
    /// What workers were asked lately, newest first.
    pub fn worker_jobs(&self, limit: i64) -> Res<Vec<Value>> {
        if !(1..=200).contains(&limit) { fail!("Ask for 1 to 200 jobs."); }
        let names: Map<String, Value> = self.rows("SELECT id, name FROM workers", &[])?.iter().map(|r| (text(r, "id"), r["name"].clone())).collect();
        Ok(self.rows("SELECT * FROM worker_jobs ORDER BY created_at DESC, rowid DESC LIMIT ?", &[limit.into()])?.iter().map(|r| {
            let who = maybe(r, "worker_id").map(|w| names.get(&w).filter(|n| js::truthy(n)).cloned().unwrap_or_else(|| js::head(&w, 8).into()));
            json!({ "id": r["id"], "kind": r["kind"], "need": r["need"], "offers": what(&text(r, "need")), "status": r["status"], "worker": who, "workerId": r["worker_id"], "taskId": r["task_id"], "agentId": r["agent_id"], "attempts": r["attempts"], "error": r["error"], "createdAt": r["created_at"], "ms": r["ms"] })
        }).collect())
    }
    /// The state of the link. This edition has none, so nothing listens and nothing is under way; `saved` is where the
    /// desktop edition was left listening.
    pub fn workers_status(&self) -> Res<Value> {
        let saved = self.db().value("SELECT value FROM settings WHERE key='workers.listen'", &[])?;
        let saved = saved.as_str().and_then(js::parse).filter(|v| v["host"].is_string() && js::safe_int(&v["port"]).is_some());
        Ok(json!({ "listening": false, "host": null, "port": null, "saved": saved, "online": 0, "enrolled": self.workers_active()?, "codes": 0, "refused": 0, "queued": 0, "running": 0 }))
    }
}
fn worker_view(r: &Row) -> Res<Value> {
    let (caps, platform) = (js::read(&text(r, "capabilities"))?, js::read(&text(r, "platform"))?);
    let offers: Vec<&str> = caps["needs"].as_array().into_iter().flatten().filter_map(Value::as_str).map(what).collect();
    Ok(json!({ "id": r["id"], "name": r["name"], "status": r["status"], "online": false, "platform": platform, "needs": caps["needs"], "models": caps["models"], "offers": offers, "concurrency": whole(r, "concurrency"), "running": 0, "load": null, "freeMB": null, "onlineSince": null,
        "lastSeenAt": r["last_seen_at"], "address": maybe(r, "last_address").filter(|a| !a.is_empty()), "enrolledAt": r["enrolled_at"], "revokedAt": r["revoked_at"] }))
}

// The worker's own side.
/// The colony this computer works for, from its own file, or nothing when it is no worker.
pub fn read_state(file: &Path) -> Res<Option<Value>> {
    let at = file.display();
    let info = match std::fs::symlink_metadata(file) { Err(e) if files::missing(&e) => return Ok(None), i => i? };
    if !info.is_file() { fail!("{at} is not a regular file."); }
    #[cfg(unix)]
    if std::os::unix::fs::PermissionsExt::mode(&info.permissions()) & 0o077 != 0 { fail!("{at} can be read by other users. Run: chmod 600 \"{at}\""); }
    let s = js::parse(&files::read_lossy(file)?).filter(|s| js::safe_int(&s["v"]) == Some(1) && s["host"].is_string() && js::safe_int(&s["port"]).is_some() && s["workerId"].as_str().is_some_and(ids::is_uuid) && s["key"].as_str().is_some_and(|k| hexed(k, 64)) && s["name"].is_string());
    match s { Some(s) => Ok(Some(s)), None => fail!("{at} is not valid. Run \"forget\", then join again.") }
}
/// Deletes this computer's worker key. Says whether there was one.
pub fn forget_state(dir: &Path) -> Res<bool> { match std::fs::remove_file(dir.join(STATE_FILE)) { Ok(()) => Ok(true), Err(e) if files::missing(&e) => Ok(false), Err(e) => Err(e.into()) } }

/// Why a worker does not do a job. `retry`: another worker may.
#[derive(Debug)]
pub struct Declined { pub text: String, pub retry: bool }
fn no(t: impl Into<String>) -> Declined { Declined { text: t.into(), retry: false } }
/// Does one job of a colony, after checking it again here: only a model this computer offers, at this
/// computer's own address, with a plain list of messages and tools.
pub fn run_job(payload: &Value, timeout_ms: &Value, caps: &Value, stop: &Stop, keys: &Keys, chat: impl Fn(&Request<'_>) -> Result<Reply, Trouble>) -> Result<Value, Declined> {
    if !payload.is_object() { return Err(no("The job had no request.")); }
    let raw = &payload["provider"];
    let config = providers::validate(&if raw["kind"] == "ollama" { json!({ "kind": "ollama", "model": raw["model"] }) } else { raw.clone() }).map_err(|e| no(e.0))?;
    let (kind, model) = (config["kind"].as_str().unwrap_or(""), config["model"].as_str());
    if !providers::ON_WORKER.contains(&kind) { return Err(no(format!("A worker does not run {kind}."))); }
    let has = |k: &str, v: &str| caps[k].as_array().is_some_and(|l| l.iter().any(|x| x == v));
    if !has("needs", &format!("model:{kind}")) || (kind == "ollama" && !has("models", model.unwrap_or(""))) { return Err(Declined { text: format!("This worker does not offer {kind}{}.", model.map_or(String::new(), |m| format!(" {m}"))), retry: true }); }
    let plain = |m: &Value| m.is_object() && m["role"].as_str().is_some_and(|r| ROLES.contains(&r)) && (m["content"].is_null() || m["content"].is_string());
    let Some(messages) = payload["messages"].as_array().filter(|l| (1..=1000).contains(&l.len()) && l.iter().all(plain)) else { return Err(no("The job's messages were not valid.")) };
    let Some(tools) = payload["tools"].as_array().filter(|l| l.len() <= 64 && l.iter().all(Value::is_object)) else { return Err(no("The job's tool list was not valid.")) };
    let timeout_ms = js::safe_int(timeout_ms).map_or(180_000, |n| n.clamp(5000, 900_000));
    let max_output_tokens = js::safe_int(&payload["maxOutputTokens"]).filter(|n| *n > 0).map(|n| n.min(2_000_000));
    let r = chat(&Request { config: &config, messages, tools, stop, timeout_ms, max_output_tokens, keys }).map_err(|e| no(e.text))?;
    let mut out = json!({ "text": r.text, "toolCalls": r.calls.iter().map(|c| json!({ "id": c.id, "name": c.name, "arguments": c.arguments })).collect::<Vec<_>>(), "model": r.model, "usage": { "input": r.usage.input, "output": r.usage.output, "estimated": r.usage.estimated } });
    if r.truncated { out["truncated"] = true.into(); }
    if let Some(e) = r.protocol_error { out["protocolError"] = e.into(); }
    Ok(out)
}
