//! Sovereign District S1, partial: one durable structured petition boundary.
//!
//! A petition is derived from a recorded blocked/failed task and carries evidence,
//! risk, cost (unknown stays null, never zero) and rollback fields. It grants
//! nothing. Only an owner decision bound to the exact petition revision and digest
//! may queue exactly one linked task, and in this slice only a bounded low-risk
//! local/scripted review: no paid provider, no tool or permission grant, and the
//! supervised/budget-constrained/enterprise presets refuse dispatch until their
//! enforcement is verified. Approved cost is reserved atomically before the task
//! is created, in the same transaction, so a refusal leaves no task and no hold.
//!
//! The sovereign tables are a native-only extension of harness.db, created on
//! first sovereign use. They are deliberately not a numbered migration: the
//! recorded answers of the original JavaScript replay schema 26, its exact
//! object digest and its event-type list, and a native addition must not
//! rewrite them (the city likewise adds no harness.db migration). A world
//! that never uses a petition keeps the original database byte-shape; the
//! schema version a server reports stays the original's. Restore safety does
//! not need a backup room either: the first sovereign call after a restore
//! (a `harness.restored` event newer than the last one sovereign saw) voids
//! imported petitions and releases imported reservations before answering.
use crate::events::{About, TERMINAL};
use crate::index::{maybe, text, whole, Harness, Row};
use liminal_base::{fail, ids, js, json, Db, Res, Value};

pub const CATEGORIES: &[&str] = &["tokens", "models", "compute", "tools", "project-expansion", "hiring", "departments", "storage", "research", "installations", "infrastructure", "security", "automation", "repository-maintenance", "memory", "deadlines"];
pub const DECISIONS: &[&str] = &["approve", "reject", "defer", "request-information", "approve-conditions", "delegate-review", "schedule-later", "approve-trial"];
/// Versioned governance presets. Only manual/advisory/local-only may dispatch in
/// this slice; the rest are recorded policy names whose enforcement is not yet
/// verified, so they refuse rather than silently expand rights.
pub const PRESETS: &[(&str, &str, bool)] = &[
    ("manual", "Manual", true), ("advisory", "Advisory", true),
    ("supervised", "Supervised", false), ("budget-constrained", "Budget-Constrained", false),
    ("local-only", "Local-Only", true), ("enterprise", "Enterprise", false),
];

fn field<'a>(input: &'a Value, allowed: &[&str]) -> Res<&'a Row> {
    match input { Value::Object(m) if m.keys().all(|k| allowed.contains(&k.as_str())) => Ok(m), _ => fail!("Invalid sovereign petition.") }
}
fn req_text(m: &Row, k: &str, max: usize) -> Res<String> {
    let t = m.get(k).and_then(Value::as_str).map(js::trim).unwrap_or("");
    if t.is_empty() || js::len(t) > max || t.chars().any(|c| (c < ' ' && !matches!(c, '\t' | '\n' | '\r')) || c == '\u{7f}') {
        fail!("Enter {k} (1–{max} characters).");
    }
    Ok(t.into())
}
fn opt_text(m: &Row, k: &str, max: usize) -> Res<String> {
    match m.get(k) { None | Some(Value::Null) => Ok(String::new()), Some(_) => req_text(m, k, max) }
}
fn text_list(m: &Row, k: &str, required: bool) -> Res<Vec<String>> {
    let Some(items) = m.get(k).and_then(Value::as_array) else {
        if required { fail!("Enter {k} as a list."); } return Ok(Vec::new());
    };
    if items.len() > 8 || (required && items.is_empty()) { fail!("{k} holds 1–8 entries."); }
    items.iter().map(|v| {
        let t = v.as_str().map(js::trim).unwrap_or("");
        if t.is_empty() || js::len(t) > 200 { fail!("Each {k} entry is 1–200 characters."); }
        Ok(t.to_owned())
    }).collect()
}
fn one_of(m: &Row, k: &str, allowed: &[&str]) -> Res<String> {
    let t = req_text(m, k, 40)?;
    if !allowed.contains(&t.as_str()) { fail!("{k} is one of: {}.", allowed.join(", ")); }
    Ok(t)
}
fn digest_of(body: &Value) -> String { js::sha256(js::stringify(body)) }

/// The native-only sovereign tables. Created lazily by `ensure_sovereign`;
/// see the module note for why this is not migration 27.
const TABLES: &str = "
    CREATE TABLE IF NOT EXISTS sovereign_petitions(
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id),
      requester_agent_id TEXT NOT NULL REFERENCES agents(id),
      source_task_id TEXT NOT NULL REFERENCES tasks(id),
      category TEXT NOT NULL CHECK(category IN ('tokens','models','compute','tools','project-expansion','hiring','departments','storage','research','installations','infrastructure','security','automation','repository-maintenance','memory','deadlines')),
      title TEXT NOT NULL, evidence TEXT NOT NULL, benefit TEXT NOT NULL,
      dependencies TEXT NOT NULL, security TEXT NOT NULL,
      risk_class TEXT NOT NULL CHECK(risk_class IN ('low','medium','high','critical')),
      alternatives TEXT NOT NULL, acceptance TEXT NOT NULL, rollback TEXT NOT NULL,
      cost_cents INTEGER CHECK(cost_cents IS NULL OR cost_cents>=0),
      policy_preset TEXT NOT NULL CHECK(policy_preset IN ('manual','advisory','supervised','budget-constrained','local-only','enterprise')),
      status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','deferred','info-requested','approved-conditions','delegated','scheduled','trial-approved','void')),
      revision INTEGER NOT NULL CHECK(revision>=1), digest TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      linked_task_id TEXT UNIQUE REFERENCES tasks(id),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sovereign_petitions_project ON sovereign_petitions(project_id, status, created_at);
    CREATE TABLE IF NOT EXISTS sovereign_decisions(
      id TEXT PRIMARY KEY,
      petition_id TEXT NOT NULL REFERENCES sovereign_petitions(id),
      decision TEXT NOT NULL CHECK(decision IN ('approve','reject','defer','request-information','approve-conditions','delegate-review','schedule-later','approve-trial')),
      revision INTEGER NOT NULL, digest TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      conditions TEXT NOT NULL DEFAULT '', linked_task_id TEXT REFERENCES tasks(id),
      created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sovereign_decisions_petition ON sovereign_decisions(petition_id, created_at);
    CREATE TABLE IF NOT EXISTS sovereign_budgets(
      project_id TEXT PRIMARY KEY REFERENCES projects(id),
      limit_cents INTEGER NOT NULL CHECK(limit_cents>=0),
      reserved_cents INTEGER NOT NULL DEFAULT 0 CHECK(reserved_cents>=0),
      spent_cents INTEGER NOT NULL DEFAULT 0 CHECK(spent_cents>=0),
      updated_at INTEGER NOT NULL,
      CHECK(reserved_cents + spent_cents <= limit_cents));
    CREATE TABLE IF NOT EXISTS sovereign_reservations(
      petition_id TEXT PRIMARY KEY REFERENCES sovereign_petitions(id),
      project_id TEXT NOT NULL REFERENCES projects(id),
      amount_cents INTEGER NOT NULL CHECK(amount_cents>=0),
      state TEXT NOT NULL CHECK(state IN ('reserved','settled','released')),
      actual_cents INTEGER CHECK(actual_cents IS NULL OR actual_cents>=0),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sovereign_meta(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),
      restored_event_id INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO sovereign_meta(singleton, restored_event_id) VALUES(1, 0);";

impl Harness {
    /// Create the native sovereign tables on first use, and disarm anything
    /// a backup restore imported since sovereign last looked. Every public
    /// sovereign entry point runs this first, so an imported petition can
    /// never be decided, revised or settled before it is voided.
    fn ensure_sovereign(&self) -> Res<()> {
        self.db().exec(TABLES)?;
        let restored = self.db().value(
            "SELECT COALESCE(MAX(id),0) FROM events WHERE type='harness.restored'", &[])?
            .as_i64().unwrap_or(0);
        let seen = self.db().value(
            "SELECT restored_event_id FROM sovereign_meta WHERE singleton=1", &[])?
            .as_i64().unwrap_or(0);
        if restored > seen {
            restore_sovereign(self.db(), self.now())?;
            self.run("UPDATE sovereign_meta SET restored_event_id=? WHERE singleton=1",
                &[restored.into()])?;
        }
        Ok(())
    }

    pub fn sovereign_presets(&self) -> Value {
        json!(PRESETS.iter().map(|(id, name, dispatch)| json!({
            "id": id, "name": name, "version": 1, "dispatchVerified": dispatch,
        })).collect::<Vec<_>>())
    }

    /// The evidence a petition rests on, re-read from current records: the
    /// source task is still failed, or still queued/waiting with `blocked`
    /// as its latest recorded agent state. A task that has since finished,
    /// been cancelled or resumed makes the petition's evidence stale, even
    /// though an old blocked event remains in its history.
    fn source_still_blocked(&self, task_id: &str, project_id: &str) -> Res<bool> {
        let Ok(source) = self.task(task_id) else { return Ok(false) };
        if source.project_id != project_id { return Ok(false); }
        if source.status == "failed" { return Ok(true); }
        if !matches!(source.status.as_str(), "queued" | "waiting" | "approval") { return Ok(false); }
        let latest = self.db().value(
            "SELECT json_extract(data,'$.state') FROM events WHERE task_id=? AND type='agent.state' ORDER BY id DESC LIMIT 1",
            &[task_id.into()])?;
        Ok(latest.as_str() == Some("blocked"))
    }

    fn petition_row(&self, id: &str) -> Res<Row> {
        let Some(r) = self.row("SELECT * FROM sovereign_petitions WHERE id=?", &[id.into()])? else { fail!("No such petition.") };
        Ok(r)
    }
    fn petition_json(&self, r: &Row) -> Value {
        let parse = |k: &str| serde_json::from_str::<Value>(&text(r, k)).unwrap_or(Value::Null);
        json!({
            "id": text(r, "id"), "projectId": text(r, "project_id"),
            "requesterAgentId": text(r, "requester_agent_id"), "sourceTaskId": text(r, "source_task_id"),
            "category": text(r, "category"), "title": text(r, "title"),
            "evidence": parse("evidence"), "benefit": text(r, "benefit"),
            "dependencies": parse("dependencies"), "security": text(r, "security"),
            "riskClass": text(r, "risk_class"), "alternatives": text(r, "alternatives"),
            "acceptance": text(r, "acceptance"), "rollback": text(r, "rollback"),
            "costCents": r.get("cost_cents").cloned().unwrap_or(Value::Null),
            "costKnown": !r.get("cost_cents").is_none_or(Value::is_null),
            "policyPreset": text(r, "policy_preset"), "status": text(r, "status"),
            "revision": whole(r, "revision"), "digest": text(r, "digest"),
            "linkedTaskId": maybe(r, "linked_task_id"),
            "createdAt": whole(r, "created_at"), "updatedAt": whole(r, "updated_at"),
            "dispatchesRealWork": maybe(r, "linked_task_id").is_some(),
        })
    }
    pub fn sovereign_petition(&self, id: &str) -> Res<Value> { self.ensure_sovereign()?; Ok(self.petition_json(&self.petition_row(id)?)) }
    pub fn sovereign_petitions(&self, project: &str) -> Res<Vec<Value>> {
        self.ensure_sovereign()?;
        self.project(project)?;
        Ok(self.rows("SELECT * FROM sovereign_petitions WHERE project_id=? ORDER BY created_at, id", &[project.into()])?
            .iter().map(|r| self.petition_json(r)).collect())
    }

    /// Citizen projection (S1, read-only): one entry per agent still on staff,
    /// derived only from recorded rows — the agent record, its tasks and
    /// petitions in this project, its latest recorded `agent.state` event, its
    /// agent-scoped memories, recorded tool use, parent/child collaboration
    /// links and any treasury spend limit recorded for the agent. A field with
    /// no recorded source (workplace, skills, tool permissions, objectives,
    /// availability, resource requirements, and per-citizen budget when no
    /// limit is recorded) is null and named in `unknownFields`; unknown is
    /// never zero and never invented. A scripted agent is labelled scripted
    /// (not AI). The projection writes nothing — it does not even create the
    /// sovereign tables, so a world that never petitioned keeps its shape and
    /// petition counts read as the recorded none — and it grants and
    /// dispatches nothing. Restore disarm still happens on the first petition
    /// entry point (`ensure_sovereign`), not here.
    pub fn sovereign_citizens(&self, project: &str) -> Res<Vec<Value>> {
        let project = self.project(project)?;
        let petitioned = self.has(
            "SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='sovereign_petitions'", &[])?;
        let mut citizens = Vec::new();
        for agent in self.agents()? {
            let mut unknown: Vec<&str> = vec!["workplace", "skills", "toolPermissions",
                "objectives", "availability", "resourceRequirements"];
            let department = match &agent.department_id {
                Some(id) => match self.row("SELECT name FROM departments WHERE id=?", &[id.as_str().into()])? {
                    Some(r) => json!({ "id": id, "name": text(&r, "name") }),
                    None => { unknown.push("department"); Value::Null }
                },
                None => { unknown.push("department"); Value::Null }
            };
            // Workload: this project's recorded tasks for the agent, by status.
            let task_rows = self.rows(
                "SELECT id, status FROM tasks WHERE project_id=? AND agent_id=? ORDER BY created_at, id",
                &[project.id.as_str().into(), agent.id.as_str().into()])?;
            let (mut by_status, mut open) = (json!({}), 0i64);
            for t in &task_rows {
                let status = text(t, "status");
                by_status[&status] = json!(by_status[&status].as_i64().unwrap_or(0) + 1);
                if !TERMINAL.contains(&status.as_str()) { open += 1; }
            }
            let count = |s: &str| by_status[s].as_i64().unwrap_or(0);
            let (done, failed) = (count("done"), count("failed"));
            let rate = if done + failed > 0 { json!(done as f64 / (done + failed) as f64) }
                else { unknown.push("reliabilityRate"); Value::Null };
            let latest_state = match self.row(
                "SELECT json_extract(data,'$.state') AS state, at, task_id FROM events \
                 WHERE agent_id=? AND type='agent.state' ORDER BY id DESC LIMIT 1",
                &[agent.id.as_str().into()])? {
                Some(r) => json!({ "state": maybe(&r, "state"), "at": whole(&r, "at"),
                    "taskId": maybe(&r, "task_id") }),
                None => { unknown.push("latestAgentState"); Value::Null }
            };
            // Petitions this agent requested in this project, by recorded status.
            let (mut petitions_by_status, mut petition_total, mut linked_refs) = (json!({}), 0i64, Vec::new());
            if petitioned {
                for p in self.rows(
                    "SELECT status, linked_task_id FROM sovereign_petitions \
                     WHERE project_id=? AND requester_agent_id=? ORDER BY created_at, id",
                    &[project.id.as_str().into(), agent.id.as_str().into()])? {
                    let status = text(&p, "status");
                    petitions_by_status[&status] = json!(petitions_by_status[&status].as_i64().unwrap_or(0) + 1);
                    petition_total += 1;
                    if let Some(linked) = maybe(&p, "linked_task_id") { linked_refs.push(linked); }
                }
            }
            let memory_total = self.db().value(
                "SELECT COUNT(*) FROM memories WHERE scope='agent' AND owner_id=?",
                &[agent.id.as_str().into()])?.as_i64().unwrap_or(0);
            let memory_refs: Vec<Value> = self.rows(
                "SELECT id, title FROM memories WHERE scope='agent' AND owner_id=? \
                 ORDER BY updated_at DESC, id LIMIT 50", &[agent.id.as_str().into()])?
                .iter().map(|r| json!({ "id": text(r, "id"), "title": text(r, "title") })).collect();
            // Recorded tool use in this project is history, not a permission.
            let tool_history: Vec<Value> = self.rows(
                "SELECT tc.tool AS tool, COUNT(*) AS n FROM tool_calls tc \
                 JOIN tasks t ON t.id=tc.task_id WHERE t.project_id=? AND t.agent_id=? \
                 GROUP BY tc.tool ORDER BY tc.tool",
                &[project.id.as_str().into(), agent.id.as_str().into()])?
                .iter().map(|r| json!({ "tool": text(r, "tool"), "calls": whole(r, "n") })).collect();
            let collaborators: Vec<Value> = self.rows(
                "SELECT DISTINCT p.agent_id AS id FROM tasks t JOIN tasks p ON p.id=t.parent_id \
                 WHERE t.project_id=? AND t.agent_id=? AND p.agent_id<>? \
                 UNION SELECT DISTINCT c.agent_id FROM tasks t JOIN tasks c ON c.parent_id=t.id \
                 WHERE t.project_id=? AND c.project_id=? AND t.agent_id=? AND c.agent_id<>? ORDER BY 1",
                &[project.id.as_str().into(), agent.id.as_str().into(), agent.id.as_str().into(),
                  project.id.as_str().into(), project.id.as_str().into(),
                  agent.id.as_str().into(), agent.id.as_str().into()])?
                .iter().map(|r| json!(text(r, "id"))).collect();
            let limits: Vec<Value> = self.rows(
                "SELECT period, tokens, paused_at FROM spend_limits \
                 WHERE scope='agent' AND owner_id=? ORDER BY period", &[agent.id.as_str().into()])?
                .iter().map(|r| json!({ "period": text(r, "period"), "tokens": whole(r, "tokens"),
                    "paused": r.get("paused_at").is_some_and(|v| !v.is_null()) })).collect();
            let budget = if limits.is_empty() { unknown.push("budget"); Value::Null }
                else { json!({ "spendLimits": limits }) };
            let model = agent.provider["model"].as_str().filter(|m| !m.is_empty());
            if model.is_none() { unknown.push("providerModel"); }
            citizens.push(json!({
                "id": agent.id, "name": agent.name, "profession": agent.profession,
                "specialization": agent.profession,
                "department": department, "workplace": Value::Null,
                "skills": Value::Null, "toolPermissions": Value::Null,
                "objectives": Value::Null, "availability": Value::Null,
                "resourceRequirements": Value::Null,
                "provider": { "kind": agent.provider["kind"].as_str().unwrap_or(""),
                    "model": model, "label": agent.provider_label,
                    "scripted": agent.scripted,
                    "scriptedLabel": if agent.scripted { json!("scripted (not AI)") } else { Value::Null } },
                "status": agent.state, "latestAgentState": latest_state,
                "workload": { "projectId": project.id, "total": task_rows.len(),
                    "open": open, "byStatus": by_status },
                "taskRefs": task_rows.iter().take(50)
                    .map(|t| json!({ "id": text(t, "id"), "status": text(t, "status") })).collect::<Vec<_>>(),
                "taskRefsTruncated": task_rows.len() > 50,
                "petitions": { "total": petition_total, "byStatus": petitions_by_status,
                    "linkedTaskRefs": linked_refs },
                "memoryRefs": memory_refs, "memoryTotal": memory_total,
                "toolHistory": tool_history,
                "reliability": { "done": done, "failed": failed,
                    "cancelled": count("cancelled"), "rate": rate },
                "collaborators": collaborators,
                "budget": budget,
                "unknownFields": unknown,
                "projectionOnly": true,
            }));
        }
        Ok(citizens)
    }

    /// The tasks a new petition may start from in this project, read-only:
    /// exactly the recorded tasks `source_still_blocked` accepts right now —
    /// failed, or queued/waiting/approval whose latest recorded agent state
    /// is `blocked` — each with its recorded status and that latest state
    /// (null when none is recorded, never invented). A task that finished,
    /// was cancelled, resumed, or was never blocked is not offered, and
    /// `create_sovereign_petition` still re-checks eligibility itself, so
    /// this list grants nothing. Like the citizen projection it writes
    /// nothing and does not create the sovereign tables.
    pub fn sovereign_petition_sources(&self, project: &str) -> Res<Vec<Value>> {
        let project = self.project(project)?;
        let mut sources = Vec::new();
        for t in self.rows(
            "SELECT id, title, status, agent_id FROM tasks \
             WHERE project_id=? AND status IN ('failed','queued','waiting','approval') \
             ORDER BY created_at, id",
            &[project.id.as_str().into()])? {
            let id = text(&t, "id");
            if !self.source_still_blocked(&id, &project.id)? { continue; }
            let latest = match self.row(
                "SELECT json_extract(data,'$.state') AS state, at FROM events \
                 WHERE task_id=? AND type='agent.state' ORDER BY id DESC LIMIT 1",
                &[id.as_str().into()])? {
                Some(r) => json!({ "state": maybe(&r, "state"), "at": whole(&r, "at") }),
                None => Value::Null,
            };
            sources.push(json!({
                "id": id, "title": text(&t, "title"), "status": text(&t, "status"),
                "agentId": text(&t, "agent_id"), "latestAgentState": latest,
                "eligible": true,
            }));
        }
        Ok(sources)
    }

    /// Record a structured petition from a genuine blocked/failed task. The
    /// requester is an existing agent; the petition itself authorizes nothing.
    /// Repeating the same idempotency key with the same body returns the same
    /// petition; the same key with a different body is refused.
    pub fn create_sovereign_petition(&self, input: &Value) -> Res<Value> {
        self.ensure_sovereign()?;
        let m = field(input, &["projectId", "requesterAgentId", "sourceTaskId", "category", "title", "evidence", "benefit", "dependencies", "security", "riskClass", "alternatives", "acceptance", "rollback", "costCents", "policyPreset", "idempotencyKey"])?;
        let project = self.project(&req_text(m, "projectId", 80)?)?;
        let requester = self.active_agent(&req_text(m, "requesterAgentId", 80)?)?;
        let source = self.task(&req_text(m, "sourceTaskId", 80)?)?;
        if source.project_id != project.id { fail!("The source task belongs to another project."); }
        if !self.source_still_blocked(&source.id, &project.id)? {
            fail!("A sovereign petition starts from a recorded blocked or failed task; this task is {}.", source.status);
        }
        let category = one_of(m, "category", CATEGORIES)?;
        let risk = one_of(m, "riskClass", &["low", "medium", "high", "critical"])?;
        let preset = match m.get("policyPreset") { None | Some(Value::Null) => "manual".into(), Some(_) => one_of(m, "policyPreset", &PRESETS.iter().map(|p| p.0).collect::<Vec<_>>())? };
        let mut evidence = text_list(m, "evidence", true)?;
        let cite = format!("task:{}", source.id);
        if !evidence.contains(&cite) { evidence.insert(0, cite); }
        let cost: Option<i64> = match m.get("costCents") {
            None | Some(Value::Null) => None,
            Some(v) => Some(js::safe_int(v).filter(|n| (0..=100_000_000).contains(n)).ok_or_else(|| liminal_base::Fail::new("costCents is a whole number of cents, or null when unknown."))?),
        };
        let body = json!({
            "projectId": project.id, "requesterAgentId": requester.id, "sourceTaskId": source.id,
            "category": category, "title": req_text(m, "title", 120)?, "evidence": evidence,
            "benefit": req_text(m, "benefit", 1000)?, "dependencies": text_list(m, "dependencies", false)?,
            "security": req_text(m, "security", 1000)?, "riskClass": risk,
            "alternatives": req_text(m, "alternatives", 1000)?, "acceptance": req_text(m, "acceptance", 1000)?,
            "rollback": req_text(m, "rollback", 1000)?, "costCents": cost, "policyPreset": preset,
        });
        let digest = digest_of(&body);
        let key = req_text(m, "idempotencyKey", 120)?;
        if let Some(r) = self.row("SELECT * FROM sovereign_petitions WHERE idempotency_key=?", &[key.as_str().into()])? {
            if text(&r, "digest") != digest { fail!("That idempotency key already names a different petition."); }
            return Ok(self.petition_json(&r));
        }
        let (id, at) = (ids::uuid(), self.now());
        self.events.transaction(|| {
            self.run("INSERT INTO sovereign_petitions(id,project_id,requester_agent_id,source_task_id,category,title,evidence,benefit,dependencies,security,risk_class,alternatives,acceptance,rollback,cost_cents,policy_preset,status,revision,digest,idempotency_key,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',1,?,?,?,?)",
                &[id.as_str().into(), body["projectId"].clone(), body["requesterAgentId"].clone(), body["sourceTaskId"].clone(),
                  body["category"].clone(), body["title"].clone(), js::stringify(&body["evidence"]).into(), body["benefit"].clone(),
                  js::stringify(&body["dependencies"]).into(), body["security"].clone(), body["riskClass"].clone(),
                  body["alternatives"].clone(), body["acceptance"].clone(), body["rollback"].clone(),
                  cost.map_or(Value::Null, Value::from), body["policyPreset"].clone(), digest.as_str().into(), key.as_str().into(), at.into(), at.into()])?;
            self.events.append("sovereign.petition", json!({ "petitionId": id, "category": body["category"], "riskClass": body["riskClass"], "revision": 1 }),
                About::task(&requester.id, &source.id)).map(|_| ())
        })?;
        self.sovereign_petition(&id)
    }

    /// Revise a petition that is still open (pending, deferred, info-requested,
    /// delegated or scheduled). Revision and digest move together, so any owner
    /// review of the old revision is stale and will be refused. A rejected or
    /// restore-voided petition is terminal: revising it back to pending would
    /// let a later approval queue work the owner refused, or that a restore
    /// must never re-grant, so it is refused outright.
    pub fn revise_sovereign_petition(&self, id: &str, input: &Value) -> Res<Value> {
        self.ensure_sovereign()?;
        let m = field(input, &["expectedRevision", "title", "benefit", "acceptance", "rollback", "costCents"])?;
        let r = self.petition_row(id)?;
        if maybe(&r, "linked_task_id").is_some() { fail!("A petition that already queued its task cannot be revised."); }
        if matches!(text(&r, "status").as_str(), "rejected" | "void") {
            fail!("A {} petition cannot be revised back to pending; create a new petition from current records.", text(&r, "status"));
        }
        let expected = m.get("expectedRevision").and_then(js::safe_int).ok_or_else(|| liminal_base::Fail::new("Name the revision you reviewed."))?;
        if expected != whole(&r, "revision") { fail!("This petition changed since review (now revision {}); review it again.", whole(&r, "revision")); }
        let mut body = self.petition_json(&r);
        for k in ["title", "benefit", "acceptance", "rollback"] {
            if m.contains_key(k) { body[k] = req_text(m, k, if k == "title" { 120 } else { 1000 })?.into(); }
        }
        if m.contains_key("costCents") {
            body["costCents"] = match m.get("costCents") {
                Some(Value::Null) => Value::Null,
                Some(v) => js::safe_int(v).filter(|n| (0..=100_000_000).contains(n)).map_or_else(|| Err(liminal_base::Fail::new("costCents is a whole number of cents, or null when unknown.")), |n| Ok(Value::from(n)))?,
                None => body["costCents"].clone(),
            };
        }
        // Digest over the same canonical body shape creation used.
        let canonical = json!({
            "projectId": body["projectId"], "requesterAgentId": body["requesterAgentId"], "sourceTaskId": body["sourceTaskId"],
            "category": body["category"], "title": body["title"], "evidence": body["evidence"], "benefit": body["benefit"],
            "dependencies": body["dependencies"], "security": body["security"], "riskClass": body["riskClass"],
            "alternatives": body["alternatives"], "acceptance": body["acceptance"], "rollback": body["rollback"],
            "costCents": body["costCents"], "policyPreset": body["policyPreset"],
        });
        let digest = digest_of(&canonical);
        let revision = expected + 1;
        self.events.transaction(|| {
            let changed = self.db().run("UPDATE sovereign_petitions SET title=?,benefit=?,acceptance=?,rollback=?,cost_cents=?,status='pending',revision=?,digest=?,updated_at=? WHERE id=? AND revision=? AND linked_task_id IS NULL AND status NOT IN ('rejected','void')",
                &[body["title"].clone(), body["benefit"].clone(), body["acceptance"].clone(), body["rollback"].clone(),
                  body["costCents"].clone(), revision.into(), digest.as_str().into(), self.now().into(), id.into(), expected.into()])?;
            if changed.changes != 1 { fail!("This petition changed since review; review it again."); }
            self.events.append("sovereign.petition", json!({ "petitionId": id, "category": body["category"], "riskClass": body["riskClass"], "revision": revision }),
                About::task(&text(&r, "requester_agent_id"), &text(&r, "source_task_id"))).map(|_| ())
        })?;
        self.sovereign_petition(id)
    }

    /// Owner-set project budget for sovereign reservations. Lowering the limit
    /// below what is already reserved/spent is refused by the table check.
    pub fn set_sovereign_budget(&self, project: &str, limit_cents: i64) -> Res<Value> {
        self.ensure_sovereign()?;
        self.project(project)?;
        if !(0..=100_000_000).contains(&limit_cents) { fail!("The budget limit is a whole number of cents."); }
        self.run("INSERT INTO sovereign_budgets(project_id,limit_cents,updated_at) VALUES(?,?,?) ON CONFLICT(project_id) DO UPDATE SET limit_cents=excluded.limit_cents,updated_at=excluded.updated_at",
            &[project.into(), limit_cents.into(), self.now().into()])?;
        self.sovereign_budget(project)
    }
    pub fn sovereign_budget(&self, project: &str) -> Res<Value> {
        self.ensure_sovereign()?;
        self.project(project)?;
        match self.row("SELECT * FROM sovereign_budgets WHERE project_id=?", &[project.into()])? {
            Some(r) => Ok(json!({ "projectId": project, "limitCents": whole(&r, "limit_cents"),
                "reservedCents": whole(&r, "reserved_cents"), "spentCents": whole(&r, "spent_cents"),
                "availableCents": whole(&r, "limit_cents") - whole(&r, "reserved_cents") - whole(&r, "spent_cents") })),
            None => Ok(json!({ "projectId": project, "limitCents": Value::Null, "reservedCents": 0, "spentCents": 0, "availableCents": Value::Null })),
        }
    }
    /// Settle a reservation with the actual recorded cost; the unused part of
    /// the hold returns to the budget. Actual above the hold is refused: no
    /// automatic purchase, no negative budget.
    pub fn settle_sovereign_reservation(&self, petition: &str, actual_cents: i64) -> Res<Value> {
        self.ensure_sovereign()?;
        let Some(r) = self.row("SELECT * FROM sovereign_reservations WHERE petition_id=?", &[petition.into()])? else { fail!("No reservation for this petition.") };
        if text(&r, "state") != "reserved" { fail!("This reservation is already {}.", text(&r, "state")); }
        let held = whole(&r, "amount_cents");
        if !(0..=held).contains(&actual_cents) { fail!("Actual cost must be between 0 and the reserved {held} cents."); }
        let project = text(&r, "project_id");
        self.events.transaction(|| {
            self.run("UPDATE sovereign_budgets SET reserved_cents=reserved_cents-?,spent_cents=spent_cents+?,updated_at=? WHERE project_id=? AND reserved_cents>=?",
                &[held.into(), actual_cents.into(), self.now().into(), project.as_str().into(), held.into()])?;
            self.run("UPDATE sovereign_reservations SET state='settled',actual_cents=?,updated_at=? WHERE petition_id=? AND state='reserved'",
                &[actual_cents.into(), self.now().into(), petition.into()]).map(|_| ())
        })?;
        self.sovereign_budget(&project)
    }

    /// The owner's decision, bound to the exact revision/digest reviewed.
    /// Approving queues exactly one linked task through the existing gates;
    /// repeating the same approval returns that task instead of a second one.
    pub fn decide_sovereign_petition(&self, id: &str, input: &Value) -> Res<Value> {
        self.ensure_sovereign()?;
        let m = field(input, &["decision", "expectedRevision", "expectedDigest", "projectId", "note", "conditions"])?;
        let decision = one_of(m, "decision", DECISIONS)?;
        let note = opt_text(m, "note", 1000)?;
        let conditions = opt_text(m, "conditions", 1000)?;
        let r = self.petition_row(id)?;
        if req_text(m, "projectId", 80)? != text(&r, "project_id") { fail!("This petition belongs to another project."); }
        let expected = m.get("expectedRevision").and_then(js::safe_int).ok_or_else(|| liminal_base::Fail::new("Name the revision you reviewed."))?;
        if expected != whole(&r, "revision") || req_text(m, "expectedDigest", 128)? != text(&r, "digest") {
            fail!("This petition changed since review; the decision was not recorded. Review revision {} again.", whole(&r, "revision"));
        }
        let dispatch = matches!(decision.as_str(), "approve" | "approve-conditions" | "approve-trial");
        if let Some(linked) = maybe(&r, "linked_task_id") {
            if dispatch { return Ok(json!({ "petition": self.petition_json(&r), "linkedTaskId": linked, "alreadyQueued": true })); }
            fail!("This petition already queued its one linked task.");
        }
        if matches!(text(&r, "status").as_str(), "rejected" | "void") { fail!("A {} petition cannot be decided; create a new petition from current records.", text(&r, "status")); }
        let status = match decision.as_str() {
            "approve" => "approved", "reject" => "rejected", "defer" => "deferred",
            "request-information" => "info-requested", "approve-conditions" => "approved-conditions",
            "delegate-review" => "delegated", "schedule-later" => "scheduled", _ => "trial-approved",
        };
        let mut linked: Option<String> = None;
        self.events.transaction(|| {
            if dispatch {
                // Stale-evidence guard, inside the dispatch transaction: the
                // blocker the owner reviewed must still be the recorded state.
                // If the source task has since finished, been cancelled or
                // resumed, approval queues nothing and holds no budget.
                if !self.source_still_blocked(&text(&r, "source_task_id"), &text(&r, "project_id"))? {
                    fail!("The source task is no longer blocked or failed, so this petition's evidence is stale; nothing was queued. Create a new petition from current records.");
                }
                if decision == "approve-conditions" && conditions.is_empty() { fail!("Name the conditions of this approval."); }
                if text(&r, "risk_class") != "low" { fail!("Only a low-risk petition may queue work in this slice."); }
                let preset = text(&r, "policy_preset");
                if !PRESETS.iter().any(|p| p.0 == preset && p.2) {
                    fail!("The {preset} preset cannot dispatch until its enforcement is verified; nothing was queued.");
                }
                let cost = r.get("cost_cents").and_then(Value::as_i64);
                let Some(cost) = cost else { fail!("The cost is unknown, so nothing was queued. Request information or revise with a known cost."); };
                if decision == "approve-trial" && cost != 0 { fail!("A trial approval is zero-cost only."); }
                let agent = self.active_agent(&text(&r, "requester_agent_id"))?;
                let kind = agent.provider["kind"].as_str().unwrap_or("");
                let local = agent.scripted || kind == "ollama" || kind == "magnitude";
                if !local { fail!("Only a scripted (not AI) or local-model agent may run a sovereign trial in this slice; no paid provider was called."); }
                if cost > 0 {
                    // Atomic admission: the hold lands only if the whole amount fits.
                    let held = self.db().run("UPDATE sovereign_budgets SET reserved_cents=reserved_cents+?,updated_at=? WHERE project_id=? AND reserved_cents+spent_cents+?<=limit_cents",
                        &[cost.into(), self.now().into(), text(&r, "project_id").into(), cost.into()])?;
                    if held.changes != 1 { fail!("The sovereign budget cannot cover {cost} cents; nothing was queued."); }
                    self.run("INSERT INTO sovereign_reservations(petition_id,project_id,amount_cents,state,created_at,updated_at) VALUES(?,?,?,'reserved',?,?)",
                        &[id.into(), text(&r, "project_id").into(), cost.into(), self.now().into(), self.now().into()])?;
                }
                let goal = format!("Sovereign petition {} (revision {}): {}\nEvidence: {}\nAcceptance: {}\nRollback: {}{}{}",
                    id, expected, text(&r, "benefit"), text(&r, "evidence"), text(&r, "acceptance"), text(&r, "rollback"),
                    if conditions.is_empty() { String::new() } else { format!("\nOwner conditions: {conditions}") },
                    if agent.scripted { "\nThis agent is scripted (not AI)." } else { "" });
                let task = self.create_task(&json!({
                    "projectId": text(&r, "project_id"), "agentId": agent.id,
                    "title": format!("Petition review: {}", text(&r, "title")), "goal": goal,
                }))?;
                linked = Some(task.id);
            }
            self.run("UPDATE sovereign_petitions SET status=?,linked_task_id=?,updated_at=? WHERE id=? AND revision=? AND digest=?",
                &[status.into(), linked.clone().map_or(Value::Null, Value::from), self.now().into(), id.into(), expected.into(), text(&r, "digest").into()])?;
            self.run("INSERT INTO sovereign_decisions(id,petition_id,decision,revision,digest,note,conditions,linked_task_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
                &[ids::uuid().into(), id.into(), decision.as_str().into(), expected.into(), text(&r, "digest").into(),
                  note.as_str().into(), conditions.as_str().into(), linked.clone().map_or(Value::Null, Value::from), self.now().into()])?;
            self.events.append("sovereign.decision", json!({ "petitionId": id, "decision": decision, "revision": expected }),
                About::task(&text(&r, "requester_agent_id"), linked.as_deref().unwrap_or(&text(&r, "source_task_id")))).map(|_| ())
        })?;
        Ok(json!({ "petition": self.sovereign_petition(id)?, "linkedTaskId": linked, "alreadyQueued": false }))
    }
}

/// Restore rule, run by `ensure_sovereign` on the first sovereign call
/// after a restore: imported petitions are inert. Nothing that arrived in a backup
/// may dispatch work or hold budget in this world; the owner creates a fresh
/// petition from current records instead. Historical linked petitions keep
/// their record, but their reservation is released and reserved totals zeroed.
pub fn restore_sovereign(db: &Db, now: i64) -> Res<()> {
    db.run("UPDATE sovereign_petitions SET status='void',updated_at=? WHERE linked_task_id IS NULL", &[now.into()])?;
    db.run("UPDATE sovereign_reservations SET state='released',updated_at=? WHERE state='reserved'", &[now.into()])?;
    db.run("UPDATE sovereign_budgets SET reserved_cents=0,updated_at=?", &[now.into()]).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::Clock;

    fn fixture() -> (std::path::PathBuf, Harness, String, String, String) {
        let dir = std::env::temp_dir().join(format!("liminal-sovereign-{}", ids::uuid()));
        let h = Harness::open(&dir, Clock::system(), crate::How::default()).unwrap();
        let project = h.create_project(&json!({ "name": "Sovereign Test" })).unwrap();
        let agent = h.create_agent(&json!({ "name": "Reviewer", "profession": "Engineer",
            "provider": { "kind": "scripted", "script": [{ "say": "Reviewed." }] } })).unwrap();
        let stuck = h.create_agent(&json!({ "name": "Stuck", "profession": "Engineer",
            "provider": { "kind": "magnitude", "model": "m" } })).unwrap();
        let task = h.create_task(&json!({ "projectId": project.id, "agentId": stuck.id,
            "title": "Blocked work", "goal": "Do the blocked thing." })).unwrap();
        let runner = crate::Runner::new(&h);
        assert!(runner.start().unwrap());
        runner.run_ready().unwrap();
        assert_eq!(h.task(&task.id).unwrap().status, "failed");
        drop(runner);
        (dir, h, project.id, agent.id, task.id)
    }
    fn petition(h: &Harness, project: &str, agent: &str, task: &str, cost: Value, key: &str) -> Value {
        h.create_sovereign_petition(&json!({
            "projectId": project, "requesterAgentId": agent, "sourceTaskId": task,
            "category": "research", "title": "Review the blocker", "evidence": ["receipt:1"],
            "benefit": "Name the missing input.", "dependencies": [], "security": "Local review only.",
            "riskClass": "low", "alternatives": "Leave it blocked.", "acceptance": "A named missing input.",
            "rollback": "Cancel the review task.", "costCents": cost, "idempotencyKey": key,
        })).unwrap()
    }
    fn decide(h: &Harness, p: &Value, decision: &str) -> Res<Value> {
        h.decide_sovereign_petition(p["id"].as_str().unwrap(), &json!({
            "decision": decision, "expectedRevision": p["revision"], "expectedDigest": p["digest"],
            "projectId": p["projectId"],
        }))
    }

    #[test]
    fn petition_persists_idempotently_and_trial_queues_exactly_one_task() {
        let (dir, h, project, agent, task) = fixture();
        let p = petition(&h, &project, &agent, &task, json!(0), "k1");
        assert_eq!(p["evidence"][0], format!("task:{task}"));
        assert_eq!(petition(&h, &project, &agent, &task, json!(0), "k1")["id"], p["id"]);
        let before = h.tasks(50).unwrap().len();
        let out = decide(&h, &p, "approve-trial").unwrap();
        let linked = out["linkedTaskId"].as_str().unwrap().to_owned();
        assert_eq!(h.tasks(50).unwrap().len(), before + 1);
        assert!(h.scripted_task(&linked).unwrap());
        let again = decide(&h, &p, "approve-trial").unwrap();
        assert_eq!(again["alreadyQueued"], true);
        assert_eq!(h.tasks(50).unwrap().len(), before + 1);
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn stale_revision_and_unknown_cost_refuse_without_dispatch() {
        let (dir, h, project, agent, task) = fixture();
        let p = petition(&h, &project, &agent, &task, Value::Null, "k2");
        assert_eq!(p["costKnown"], false);
        assert!(decide(&h, &p, "approve").is_err());
        let revised = h.revise_sovereign_petition(p["id"].as_str().unwrap(), &json!({
            "expectedRevision": 1, "costCents": 0 })).unwrap();
        assert_eq!(revised["revision"], 2);
        assert!(decide(&h, &p, "approve-trial").is_err(), "stale review refused");
        // A deferred petition is still open: revising it returns it to pending.
        assert!(decide(&h, &revised, "defer").is_ok());
        let revised = h.revise_sovereign_petition(p["id"].as_str().unwrap(), &json!({
            "expectedRevision": 2, "title": "Review the blocker again" })).unwrap();
        assert_eq!(revised["revision"], 3);
        assert_eq!(revised["status"], "pending");
        assert!(decide(&h, &revised, "reject").is_ok());
        assert!(decide(&h, &revised, "approve-trial").is_err(), "rejected cannot dispatch");
        // Nor can it be revised back to pending and then approved.
        let before = h.tasks(50).unwrap().len();
        assert!(h.revise_sovereign_petition(p["id"].as_str().unwrap(), &json!({
            "expectedRevision": 3, "costCents": 0 })).is_err(), "rejected cannot be revised");
        let after = h.sovereign_petition(p["id"].as_str().unwrap()).unwrap();
        assert_eq!(after["status"], "rejected");
        assert_eq!(after["revision"], 3);
        assert_eq!(h.tasks(50).unwrap().len(), before);
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn budget_reservation_is_atomic_and_settles() {
        let (dir, h, project, agent, task) = fixture();
        h.set_sovereign_budget(&project, 500).unwrap();
        let p = petition(&h, &project, &agent, &task, json!(600), "k3");
        assert!(decide(&h, &p, "approve").is_err(), "exhausted budget refuses");
        assert_eq!(h.sovereign_budget(&project).unwrap()["reservedCents"], 0);
        let p2 = petition(&h, &project, &agent, &task, json!(400), "k4");
        assert!(decide(&h, &p2, "approve").is_ok());
        assert_eq!(h.sovereign_budget(&project).unwrap()["availableCents"], 100);
        let settled = h.settle_sovereign_reservation(p2["id"].as_str().unwrap(), 250).unwrap();
        assert_eq!(settled["spentCents"], 250);
        assert_eq!(settled["availableCents"], 250);
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn restore_voids_petitions_and_releases_reservations() {
        let (dir, h, project, agent, task) = fixture();
        h.set_sovereign_budget(&project, 500).unwrap();
        let p = petition(&h, &project, &agent, &task, json!(400), "k6");
        assert!(decide(&h, &p, "approve").is_ok());
        let pending = petition(&h, &project, &agent, &task, json!(0), "k7");
        let before = h.tasks(50).unwrap().len();
        restore_sovereign(h.db(), h.now()).unwrap();
        assert_eq!(h.sovereign_petition(pending["id"].as_str().unwrap()).unwrap()["status"], "void");
        assert!(decide(&h, &pending, "approve-trial").is_err());
        // Restore must not re-grant via revision either: void stays void.
        assert!(h.revise_sovereign_petition(pending["id"].as_str().unwrap(), &json!({
            "expectedRevision": 1, "costCents": 0 })).is_err(), "void cannot be revised");
        let after = h.sovereign_petition(pending["id"].as_str().unwrap()).unwrap();
        assert_eq!(after["status"], "void");
        assert_eq!(after["revision"], 1);
        assert_eq!(h.tasks(50).unwrap().len(), before);
        assert_eq!(h.sovereign_budget(&project).unwrap()["reservedCents"], 0);
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_restore_event_disarms_imported_petitions_and_schema_stays_original() {
        let (dir, h, project, agent, task) = fixture();
        // Sovereign is native-only: no numbered migration, so the schema a
        // server reports is still the original's 26 even after sovereign use.
        assert_eq!(h.db().value("PRAGMA user_version", &[]).unwrap(), json!(26));
        h.set_sovereign_budget(&project, 500).unwrap();
        let p = petition(&h, &project, &agent, &task, json!(400), "k8");
        assert_eq!(h.db().value("PRAGMA user_version", &[]).unwrap(), json!(26));
        // What a backup restore leaves behind: the imported rows plus a
        // harness.restored event newer than anything sovereign has seen.
        h.events.append("harness.restored", json!({ "tasks": 0, "approvals": 0, "checks": 0,
            "workflows": 0, "plugins": 0, "workers": 0, "agents": 0 }), About::default()).unwrap();
        let before = h.tasks(50).unwrap().len();
        assert!(decide(&h, &p, "approve").is_err(), "imported petition cannot dispatch");
        assert_eq!(h.sovereign_petition(p["id"].as_str().unwrap()).unwrap()["status"], "void");
        assert_eq!(h.tasks(50).unwrap().len(), before);
        assert_eq!(h.sovereign_budget(&project).unwrap()["reservedCents"], 0);
        // A fresh petition created after the restore is unaffected.
        let fresh = petition(&h, &project, &agent, &task, json!(0), "k9");
        assert!(decide(&h, &fresh, "approve-trial").is_ok());
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn stale_evidence_refuses_dispatch_after_source_recovers() {
        let (dir, h, project, agent, task) = fixture();
        h.set_sovereign_budget(&project, 500).unwrap();
        let p = petition(&h, &project, &agent, &task, json!(400), "k10");
        // The blocker clears before the owner decides: the source task is
        // recorded done. Approval must queue nothing and hold no budget,
        // while a non-dispatch decision is still recordable.
        h.db().run("UPDATE tasks SET status='done' WHERE id=?", &[task.as_str().into()]).unwrap();
        let before = h.tasks(50).unwrap().len();
        assert!(decide(&h, &p, "approve").is_err(), "stale evidence cannot dispatch");
        assert_eq!(h.tasks(50).unwrap().len(), before);
        assert_eq!(h.sovereign_budget(&project).unwrap()["reservedCents"], 0);
        assert_eq!(h.sovereign_petition(p["id"].as_str().unwrap()).unwrap()["status"], "pending");
        assert!(decide(&h, &p, "defer").is_ok());
        // Nor can a fresh petition be opened on the recovered task.
        assert!(h.create_sovereign_petition(&json!({
            "projectId": project, "requesterAgentId": agent, "sourceTaskId": task,
            "category": "research", "title": "x", "evidence": ["e"], "benefit": "b",
            "security": "s", "riskClass": "low", "alternatives": "a", "acceptance": "a",
            "rollback": "r", "costCents": 0, "idempotencyKey": "k11",
        })).is_err());
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn citizen_projection_derives_from_records_and_writes_nothing() {
        let (dir, h, project, agent, task) = fixture();
        // Before any petition the sovereign tables do not exist; projecting
        // must not create them, nor any task or event.
        let counts = |h: &Harness| (h.db().int("SELECT COUNT(*) FROM tasks", &[]).unwrap(),
            h.db().int("SELECT COUNT(*) FROM events", &[]).unwrap());
        let before = counts(&h);
        let citizens = h.sovereign_citizens(&project).unwrap();
        assert_eq!(counts(&h), before, "projection creates no task or event");
        assert!(!h.has("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='sovereign_petitions'", &[]).unwrap(),
            "projection creates no sovereign tables");
        assert_eq!(citizens.len(), 2);
        let reviewer = citizens.iter().find(|c| c["id"] == agent).unwrap();
        assert_eq!(reviewer["provider"]["scripted"], true);
        assert_eq!(reviewer["provider"]["scriptedLabel"], "scripted (not AI)");
        assert_eq!(reviewer["provider"]["model"], Value::Null, "unknown model stays null");
        for field in ["workplace", "skills", "toolPermissions", "objectives", "availability", "resourceRequirements", "budget", "department"] {
            assert_eq!(reviewer[field], Value::Null, "{field} has no recorded source");
            assert!(reviewer["unknownFields"].as_array().unwrap().iter().any(|u| u == field),
                "{field} is labelled unknown");
        }
        assert_eq!(reviewer["workload"]["total"], 0);
        assert_eq!(reviewer["reliability"]["rate"], Value::Null, "no terminal task, no invented rate");
        assert_eq!(reviewer["petitions"]["total"], 0);
        assert_eq!(reviewer["projectionOnly"], true);
        let stuck = citizens.iter().find(|c| c["id"] != agent).unwrap();
        assert_eq!(stuck["provider"]["scripted"], false);
        assert_eq!(stuck["provider"]["model"], "m");
        assert_eq!(stuck["workload"]["byStatus"]["failed"], 1);
        assert_eq!(stuck["workload"]["open"], 0);
        assert_eq!(stuck["taskRefs"][0]["id"], task);
        assert_eq!(stuck["reliability"]["rate"], 0.0, "a recorded failure is a real zero, not unknown");
        assert_eq!(stuck["latestAgentState"]["state"], "failed");
        // A recorded petition and its linked task appear on the next projection.
        let p = petition(&h, &project, &agent, &task, json!(0), "kc1");
        assert!(decide(&h, &p, "approve-trial").is_ok());
        let before = counts(&h);
        let citizens = h.sovereign_citizens(&project).unwrap();
        assert_eq!(counts(&h), before);
        let reviewer = citizens.iter().find(|c| c["id"] == agent).unwrap();
        assert_eq!(reviewer["petitions"]["total"], 1);
        assert_eq!(reviewer["petitions"]["byStatus"]["trial-approved"], 1);
        assert_eq!(reviewer["petitions"]["linkedTaskRefs"].as_array().unwrap().len(), 1);
        assert_eq!(reviewer["workload"]["total"], 1, "the linked review task is the reviewer's recorded work");
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn citizen_projection_is_scoped_to_the_project() {
        let (dir, h, project, agent, _task) = fixture();
        let other = h.create_project(&json!({ "name": "Other Project" })).unwrap();
        let elsewhere = h.create_task(&json!({ "projectId": other.id, "agentId": agent,
            "title": "Elsewhere", "goal": "Work in another project." })).unwrap();
        let citizens = h.sovereign_citizens(&project).unwrap();
        let reviewer = citizens.iter().find(|c| c["id"] == agent).unwrap();
        assert_eq!(reviewer["workload"]["total"], 0, "another project's task is not this project's workload");
        assert!(reviewer["taskRefs"].as_array().unwrap().iter().all(|t| t["id"] != elsewhere.id));
        let citizens = h.sovereign_citizens(&other.id).unwrap();
        let reviewer = citizens.iter().find(|c| c["id"] == agent).unwrap();
        assert_eq!(reviewer["workload"]["byStatus"]["queued"], 1);
        assert_eq!(reviewer["taskRefs"][0]["id"], elsewhere.id);
        assert!(h.sovereign_citizens("no-such-project").is_err());
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn petition_sources_offer_only_still_blocked_or_failed_tasks_and_write_nothing() {
        let (dir, h, project, agent, task) = fixture();
        // Queued with no blocked state, done, and another project's failed
        // task are all ineligible and must not be offered.
        let queued = h.create_task(&json!({ "projectId": project, "agentId": agent,
            "title": "Waiting work", "goal": "Not blocked." })).unwrap();
        let done = h.create_task(&json!({ "projectId": project, "agentId": agent,
            "title": "Fine work", "goal": "Nothing blocked." })).unwrap();
        h.db().run("UPDATE tasks SET status='done' WHERE id=?", &[done.id.as_str().into()]).unwrap();
        let other = h.create_project(&json!({ "name": "Other Project" })).unwrap();
        let elsewhere = h.create_task(&json!({ "projectId": other.id, "agentId": agent,
            "title": "Elsewhere", "goal": "Failed elsewhere." })).unwrap();
        h.db().run("UPDATE tasks SET status='failed' WHERE id=?", &[elsewhere.id.as_str().into()]).unwrap();
        // Queued whose latest recorded agent state is blocked is eligible;
        // once a later state resumes it, it stops being offered.
        let blocked = h.create_task(&json!({ "projectId": project, "agentId": agent,
            "title": "Stuck work", "goal": "Blocked on an input." })).unwrap();
        h.events.append("agent.state", json!({ "state": "blocked" }),
            About::task(&agent, &blocked.id)).unwrap();

        let counts = |h: &Harness| (h.db().int("SELECT COUNT(*) FROM tasks", &[]).unwrap(),
            h.db().int("SELECT COUNT(*) FROM events", &[]).unwrap());
        let before = counts(&h);
        let sources = h.sovereign_petition_sources(&project).unwrap();
        assert_eq!(counts(&h), before, "listing sources creates no task or event");
        assert!(!h.has("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='sovereign_petitions'", &[]).unwrap(),
            "listing sources creates no sovereign tables");
        let ids: Vec<&str> = sources.iter().map(|s| s["id"].as_str().unwrap()).collect();
        assert_eq!(ids.len(), 2, "only the failed and the still-blocked task are offered");
        assert!(ids.contains(&task.as_str()) && ids.contains(&blocked.id.as_str()));
        let failed = sources.iter().find(|s| s["id"] == task).unwrap();
        let stuck = sources.iter().find(|s| s["id"] == blocked.id).unwrap();
        assert_eq!(failed["status"], "failed");
        assert_eq!(stuck["status"], "queued");
        assert_eq!(stuck["latestAgentState"]["state"], "blocked");
        assert!(sources.iter().all(|s| s["eligible"] == true));
        assert!(!ids.contains(&queued.id.as_str()) && !ids.contains(&done.id.as_str()));

        h.events.append("agent.state", json!({ "state": "working" }),
            About::task(&agent, &blocked.id)).unwrap();
        let sources = h.sovereign_petition_sources(&project).unwrap();
        assert_eq!(sources.len(), 1, "a resumed task is no longer offered");
        assert_eq!(sources[0]["id"], task);
        assert!(h.sovereign_petition_sources("no-such-project").is_err());
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn non_failed_source_and_unverified_preset_refuse() {
        let (dir, h, project, agent, _task) = fixture();
        let done = h.create_task(&json!({ "projectId": project, "agentId": agent,
            "title": "Fine work", "goal": "Nothing blocked." })).unwrap();
        let task = done.id;
        assert!(h.create_sovereign_petition(&json!({
            "projectId": project, "requesterAgentId": agent, "sourceTaskId": task,
            "category": "research", "title": "x", "evidence": ["e"], "benefit": "b",
            "security": "s", "riskClass": "low", "alternatives": "a", "acceptance": "a",
            "rollback": "r", "costCents": 0, "idempotencyKey": "k5",
        })).is_err());
        drop(h); std::fs::remove_dir_all(dir).unwrap();
    }
}
