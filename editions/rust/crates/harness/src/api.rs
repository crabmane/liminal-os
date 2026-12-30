//! Routes of the headless API over one world's Harness and Runner. server.rs serves them on
//! loopback with the world's token; this file only maps requests onto harness calls. Rust counterpart
//! of `src/harness/api.js`.
//!
//! Workers have not been moved: their addresses say so and do nothing. Nor have plugins: they have no
//! address here yet, and the state counts those that are on record.
use crate::index::{text, Harness};
use crate::memory::Find;
use crate::runner::Runner;
use crate::{db, devtools};
use liminal_base::{fail, js, json, Map, Res, Value};

/// Which addresses a server has.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Routes {
    All,
    /// A separately authenticated observer sees only aggregate counts. No task IDs, names, content,
    /// provider config, memory, events, or write routes belong on this listener.
    Observer,
    /// No route: a server that only takes the calls that start workflows.
    None,
}
const OBSERVER: &[&str] = &["GET core-summary"];
const ALL: &[&str] = &[
    "GET core-summary", "GET task-trace/:id", "GET state", "GET events", "POST agents", "POST agents/:id", "POST projects", "POST tasks", "GET tasks/:id", "POST tasks/:id/cancel", "POST approvals/:id", "POST tasks/:id/priority",
    "GET departments", "POST departments", "POST departments/:id/remove", "POST agents/:id/department", "GET board", "GET usage", "GET memories", "POST memories", "POST memories/ingest", "POST memories/consolidate", "GET memories/export", "POST memories/import",
    "GET memories/:id", "POST memories/:id", "POST memories/:id/delete", "GET workflow-templates", "GET workflows", "POST workflows", "POST workflows/from-template", "POST workflows/import", "GET workflows/:id", "POST workflows/:id", "POST workflows/:id/delete",
    "POST workflows/:id/run", "GET workflows/:id/export", "GET workflow-runs", "GET workflow-runs/:id", "POST workflow-runs/:id/cancel", "POST workflow-runs/:id/decide",
    // Development tools. Reading, committing and running checks the user already defined; the API
    // cannot define a check or import a folder (those need the owner's confirmation).
    "GET projects/:id/repo", "GET projects/:id/repo/diff", "GET projects/:id/repo/log", "POST projects/:id/repo/commit", "GET projects/:id/repo/patch", "GET projects/:id/checks", "GET projects/:id/check-runs", "POST checks/:id/run", "GET check-runs/:id", "POST check-runs/:id/cancel",
    "GET workers", "POST workers/enroll", "POST workers/:id/revoke", "POST workers/:id/forget", "GET worker-jobs", "POST stop", "POST resume",
];
/// One request that has a route: which, and the id in its address.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Found { route: &'static str, id: String }
pub(crate) fn find(routes: Routes, method: &str, path: &str) -> Option<Found> {
    let given: Vec<&str> = path.strip_prefix("/v1/")?.split('/').collect();
    match routes { Routes::All => ALL, Routes::Observer => OBSERVER, Routes::None => &[] }.iter().find_map(|route| {
        let (m, want) = route.split_once(' ')?;
        let want: Vec<&str> = want.split('/').collect();
        if m != method || want.len() != given.len() { return None; }
        let mut id = String::new();
        for (w, g) in want.iter().zip(&given) { match *w { ":id" if liminal_base::ids::is_uuid(g) => id = (*g).into(), w if w == *g => {} _ => return None } }
        Some(Found { route, id })
    })
}
/// The query of an address, as `URLSearchParams` reads it.
#[derive(Clone, Debug, Default)]
pub(crate) struct Query(Vec<(String, String)>);
impl Query {
    pub fn read(raw: &str) -> Self {
        let part = |t: &str| {
            let (b, mut out, mut i) = (t.as_bytes(), Vec::new(), 0);
            while i < b.len() {
                let hex = b.get(i + 1..i + 3).filter(|h| b[i] == b'%' && h.iter().all(u8::is_ascii_hexdigit)).and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok());
                match hex { Some(x) => { out.push(x); i += 3; } None => { out.push(if b[i] == b'+' { b' ' } else { b[i] }); i += 1; } }
            }
            String::from_utf8_lossy(&out).into_owned()
        };
        Self(raw.split('&').filter(|p| !p.is_empty()).map(|p| { let (k, v) = p.split_once('=').unwrap_or((p, "")); (part(k), part(v)) }).collect())
    }
    fn get(&self, k: &str) -> Option<&str> { self.0.iter().find(|p| p.0 == k).map(|p| p.1.as_str()).filter(|v| !v.is_empty()) }
    fn int(&self, k: &str, or: i64) -> Res<i64> { match self.get(k) { None => Ok(or), Some(v) if v.len() <= 15 && v.bytes().all(|b| b.is_ascii_digit()) => Ok(v.parse().unwrap_or(or)), _ => fail!("Numbers in the query must be whole numbers.") } }
}
fn object(body: &Value) -> Res<&Map<String, Value>> { match body { Value::Object(m) => Ok(m), _ => fail!("Send a JSON object.") } }

/// What the routes work on. The runner need not hold the world.
pub struct Api<'a, 'h> { pub harness: &'h Harness, pub runner: &'a Runner<'h> }
fn local_state(s: &str) -> &str { match s { "approval" => "waiting", s if ["queued", "running", "waiting", "done", "failed", "cancelled"].contains(&s) => s, _ => "other" } }
impl Api<'_, '_> {
    /// Edition-neutral summary of stored task states, not telemetry or a control API.
    fn core_summary(&self) -> Res<Value> {
        let mut tasks = json!({ "queued": 0, "running": 0, "waiting": 0, "done": 0, "failed": 0, "cancelled": 0, "other": 0 });
        for r in self.harness.rows("SELECT status, COUNT(*) AS count FROM tasks GROUP BY status", &[])? { let s = &mut tasks[local_state(&text(&r, "status"))]; *s = (s.as_i64().unwrap_or(0) + r["count"].as_i64().unwrap_or(0)).into(); }
        Ok(json!({ "version": 1, "operation": "core_summary", "edition": "rust", "available": true, "dispatch_paused": self.runner.status().paused, "tasks": tasks }))
    }
    fn task_trace(&self, id: &str) -> Res<Value> {
        let task = self.harness.row("SELECT status FROM tasks WHERE id=?", &[id.into()])?;
        // Only bounded enum data, never the event body, reason or task identifiers.
        let mut recent = if task.is_none() { vec![] } else { self.harness.rows("SELECT type, CASE WHEN json_valid(data) THEN json_extract(data, '$.status') END AS status FROM events WHERE task_id=? AND type IN ('task.created','task.state') ORDER BY id DESC LIMIT 16", &[id.into()])? };
        recent.reverse();
        let recent: Vec<String> = recent.iter().map(|e| if e["type"] == "task.created" { "queued".into() } else { local_state(&text(e, "status")).into() }).collect();
        Ok(json!({ "version": 1, "operation": "task_trace", "edition": "rust", "available": task.is_some(), "state": task.map(|t| local_state(&text(&t, "status")).to_owned()), "recent": recent }))
    }
    fn runner_state(&self) -> Value { let s = self.runner.status(); json!({ "active": s.active, "paused": s.paused, "running": s.running, "owner": s.owner, "problem": s.problem }) }

    pub(crate) fn run(&self, at: &Found, b: &Value, q: &Query) -> Res<Value> {
        let (h, id) = (self.harness, at.id.as_str());
        let said = |m: &Map<String, Value>, k: &str| m.get(k).and_then(Value::as_str).unwrap_or("").to_owned();
        Ok(match at.route {
            "GET core-summary" => self.core_summary()?,
            "GET task-trace/:id" => self.task_trace(id)?,
            "GET state" => { let mut s = h.state()?; s["runner"] = self.runner_state(); s }
            "GET events" => h.events.list(q.int("after", 0)?, q.int("limit", 200)?, q.get("task"))?.iter().map(|e| e.to_json()).collect(),
            "POST agents" => { object(b)?; h.create_agent(b)?.to_json() }
            "POST agents/:id" => { object(b)?; h.update_agent(id, b)?.to_json() }
            "POST projects" => { object(b)?; h.create_project(b)?.to_json() }
            "POST tasks" => { if object(b)?.contains_key("parentId") { fail!("Sub-tasks are made by agents with the delegate tool."); } h.create_task(b)?.to_json() }
            "GET tasks/:id" => { let mut t = h.task(id)?.to_json(); t["messages"] = h.messages(id)?.into(); t }
            "POST tasks/:id/cancel" => json!({ "cancelled": self.runner.cancel(id)? }),
            "POST approvals/:id" => h.decide(id, &said(object(b)?, "decision"))?.to_json(),
            "POST tasks/:id/priority" => h.set_priority(id, object(b)?.get("priority").unwrap_or(&Value::Null))?.to_json(),
            "GET departments" => h.departments()?.into(),
            "POST departments" => { object(b)?; h.create_department(b)? }
            "POST departments/:id/remove" => { h.remove_department(id)?; json!({ "removed": id }) }
            "POST agents/:id/department" => { let to = object(b)?.get("departmentId").filter(|d| !d.is_null()).map(|d| d.as_str().unwrap_or("")); h.assign_department(id, to)?.to_json() }
            "GET board" => Value::Object(h.board(q.get("project"), q.get("department"))?.into_iter().map(|(k, l)| (k.to_owned(), l.iter().map(|t| t.to_json()).collect())).collect()),
            "GET usage" => h.usage()?,
            "GET memories" => h.memories(Find { scope: q.get("layer"), owner: q.get("owner"), kind: None, words: q.get("q").unwrap_or(""), limit: Some(q.int("limit", 50)?), offset: q.int("offset", 0)? })?,
            "POST memories" | "POST memories/ingest" => {
                let i = object(b)?;
                let make = at.route == "POST memories";
                let mut m = json!({ "ownerId": i.get("ownerId") });
                for k in if make { ["scope", "title", "body"] } else { ["scope", "name", "text"] } { if let Some(v) = i.get(k) { m[k] = v.clone(); } }
                if make { h.create_memory(&m)? } else { h.ingest(&m)? }
            }
            "POST memories/consolidate" => json!({ "removed": h.consolidate_memories(None)? }),
            "GET memories/export" => h.export_memories()?,
            "POST memories/import" => { object(b)?; let (added, skipped) = h.import_memories(b)?; json!({ "added": added, "skipped": skipped }) }
            "GET memories/:id" => { let mut m = h.memory(id)?; m["history"] = h.memory_history(id)?.into(); m }
            "POST memories/:id" => { object(b)?; h.update_memory(id, b)? }
            "POST memories/:id/delete" => { h.remove_memory(id)?; json!({ "deleted": 1 }) }
            "GET workflow-templates" => h.workflow_templates().into(),
            "GET workflows" => h.workflows()?.into(),
            "POST workflows" => { object(b)?; h.create_workflow(b)? }
            "POST workflows/from-template" => { object(b)?; h.workflow_from_template(b)? }
            "POST workflows/import" => { let i = object(b)?; let w = i.get("workflow").unwrap_or(&Value::Null); object(w)?; h.import_workflow(w, i.get("projectId").and_then(Value::as_str))? }
            "GET workflows/:id" => h.workflow(id)?,
            "POST workflows/:id" => { object(b)?; h.update_workflow(id, b)? }
            "POST workflows/:id/delete" => h.remove_workflow(id)?,
            "POST workflows/:id/run" => { let input = if b.is_null() { None } else { object(b)?.get("input").filter(|i| !i.is_null()) }; h.start_workflow(id, input.unwrap_or(&"".into()))? }
            "GET workflows/:id/export" => h.export_workflow(id)?,
            "GET workflow-runs" => h.workflow_runs(q.get("workflow"), q.int("limit", 30)?)?.into(),
            "GET workflow-runs/:id" => h.workflow_run(id)?,
            "POST workflow-runs/:id/cancel" => h.cancel_run(id)?,
            "POST workflow-runs/:id/decide" => { let i = object(b)?; h.decide_step(id, &said(i, "step"), &said(i, "decision"))? }
            "GET projects/:id/repo" => h.repo_status(id)?,
            "GET projects/:id/repo/diff" => h.repo_diff(id, q.get("file"))?,
            "GET projects/:id/repo/log" => h.repo_log(id, q.int("limit", 20)?)?.iter().map(|c| c.to_json()).collect(),
            "POST projects/:id/repo/commit" => h.commit(id, object(b)?.get("message").unwrap_or(&Value::Null), &devtools::By { by: "user", author: None, agent: None, task: None })?.to_json(),
            "GET projects/:id/repo/patch" => h.repo_patch(id)?,
            "GET projects/:id/checks" => h.checks(Some(id))?.into(),
            "GET projects/:id/check-runs" => h.check_runs(None, Some(id), q.int("limit", 20)?)?.into(),
            "POST checks/:id/run" => { if self.runner.status().paused { fail!("Stop All is on. Resume first."); } json!({ "id": h.run_check(id)? }) }
            "GET check-runs/:id" => h.check_run(id)?,
            "POST check-runs/:id/cancel" => { h.cancel_check(id)?; json!({ "id": id }) }
            "POST stop" => { self.runner.stop_all()?; self.runner_state() }
            "POST resume" => { self.runner.resume()?; self.runner_state() }
            _ => fail!("{NO_WORKERS}"),
        })
    }
}
/// What the addresses of the workers say. server.rs answers it with a status of its own.
pub(crate) const NO_WORKERS: &str = "Workers on other devices have not been moved to the native edition yet. Open this world in the desktop edition.";

impl Harness {
    /// The whole of what the first screen needs, in one read.
    pub fn state(&self) -> Res<Value> {
        let mut automation = self.workflow_summary()?;
        automation["approvals"] = self.waiting_steps()?.into();
        Ok(json!({ "schema": db::SCHEMA, "agents": self.agents()?.iter().map(|a| a.to_json()).collect::<Vec<_>>(), "formerAgents": self.former_agents()?, "projects": self.projects()?.iter().map(|p| p.to_json()).collect::<Vec<_>>(), "departments": self.departments()?,
            "tasks": self.tasks(50)?.iter().map(|t| t.to_json()).collect::<Vec<_>>(), "approvals": self.approvals("pending")?.iter().map(|a| a.to_json()).collect::<Vec<_>>(), "proposals": self.proposals_waiting()?, "memories": self.memory_count()?, "automation": automation,
            "plugins": self.plugin_summary()?, "pairings": self.pairings()?.iter().map(|p| json!({ "a": p["a"], "b": p["b"], "names": p["names"] })).collect::<Vec<_>>(),
            "lab": { "repos": self.db().int("SELECT COUNT(*) n FROM projects WHERE git_base IS NOT NULL", &[])?, "checks": self.db().int("SELECT COUNT(*) n FROM checks", &[])?, "running": self.checks_running() } }))
    }
    /// The plugins on record, and the theme that one of them which is on offers and the owner chose.
    /// None runs here: installing them and running their tools has not been moved.
    fn plugin_summary(&self) -> Res<Value> {
        let r = self.row("SELECT COUNT(*) n, COALESCE(SUM(enabled),0) on_ FROM plugins", &[])?.unwrap_or_default();
        let chosen = self.db().value("SELECT value FROM settings WHERE key='theme'", &[])?;
        let mut theme = Value::Null;
        if let Some((plugin, id)) = chosen.as_str().and_then(|k| k.split_once('/')) {
            let kept = self.row("SELECT v.manifest FROM plugins p JOIN plugin_versions v ON v.plugin=p.id AND v.version=p.version WHERE p.id=? AND p.enabled=1", &[plugin.into()])?;
            if let Some(m) = kept.and_then(|r| js::parse(&text(&r, "manifest"))) {
                if let Some(t) = m["contributes"]["themes"].as_array().into_iter().flatten().find(|t| t["id"] == id) { theme = json!({ "key": chosen, "name": t["name"], "plugin": m["name"], "colors": t["colors"] }); }
            }
        }
        Ok(json!({ "installed": r["n"], "enabled": r["on_"], "running": 0, "theme": theme }))
    }
}
