//! The employee office: one room, one occupant the owner chooses, and what the record says of that
//! agent's work. Rust counterpart of `src/harness/office.js`.
use crate::check::id;
use crate::events::About;
use crate::index::{text, Agent, Harness, Row};
use liminal_base::{fail, ids, js, json, Db, Res, Value};

const KEY: &str = "living-hypernet.office.v1";
const RECENT: i64 = 12;
const MAX_RECORD_BYTES: usize = 512;

fn id_or_null(v: &Value) -> bool { v.is_null() || id(v).is_some() }
fn exact<'a>(v: &'a Value, keys: &[&str]) -> Option<&'a Row> { v.as_object().filter(|m| m.len() == keys.len() && keys.iter().all(|k| m.contains_key(*k))) }
fn record(agent: &Value, at: &Value, revision: &Value) -> Value { json!({ "version": 1, "agentId": agent, "assignedAt": at, "revision": revision }) }
fn decode(value: &Value) -> Option<Value> {
    let a = js::parse(value.as_str().filter(|t| t.len() <= MAX_RECORD_BYTES)?)?;
    let m = exact(&a, &["version", "agentId", "assignedAt", "revision"])?;
    (m["version"] == 1 && id_or_null(&m["agentId"]) && js::safe_int(&m["assignedAt"]).is_some_and(|n| n >= 0) && id(&m["revision"]).is_some()).then(|| record(&m["agentId"], &m["assignedAt"], &m["revision"]))
}
fn brief(a: &Agent) -> Value { json!({ "id": a.id, "name": a.name, "profession": a.profession, "providerLabel": a.provider_label, "scripted": a.scripted, "state": a.state, "former": a.fired_at.is_some(), "departmentId": a.department_id }) }

/// The office's own setting, checked, for a backup; its revision is a new one.
pub fn office_backup_record(db: &Db) -> Res<Option<Value>> {
    let v = db.value("SELECT value FROM settings WHERE key=? AND typeof(value)='text' AND length(CAST(value AS BLOB))<=?", &[KEY.into(), MAX_RECORD_BYTES.into()])?;
    let Some(a) = decode(&v).filter(|a| a["agentId"].is_string()) else { return Ok(None) };
    if db.get("SELECT 1 FROM agents WHERE id=?", &[a["agentId"].clone()])?.is_none() { return Ok(None); }
    Ok(Some(json!({ "key": KEY, "value": js::stringify(&record(&a["agentId"], &a["assignedAt"], &ids::uuid().into())) })))
}

impl Harness {
    fn office_record(&self) -> Res<Option<Value>> {
        let Some(r) = self.row("SELECT value FROM settings WHERE key=?", &[KEY.into()])? else { return Ok(None) };
        let a = decode(&r["value"]);
        let there = match &a { Some(a) => a["agentId"].is_null() || self.has("SELECT 1 FROM agents WHERE id=?", &[a["agentId"].clone()])?, None => false };
        if there { Ok(a) } else { fail!("This office record is invalid.") }
    }
    /// The occupant and revision last read must still be the current ones. Returns the record, or
    /// null where the empty office stays empty.
    pub fn assign_office(&self, input: &Value) -> Res<Value> {
        let Some(m) = exact(input, &["agentId", "expectedAgentId", "expectedRevision"]).filter(|m| m.values().all(id_or_null)) else { fail!("Choose an employee from the current office roster.") };
        self.events.transaction(|| {
            let old = self.office_record()?;
            let had = |k: &str| old.as_ref().map_or(Value::Null, |o| o[k].clone());
            if had("agentId") != m["expectedAgentId"] || had("revision") != m["expectedRevision"] { fail!("This office has changed. Open it again."); }
            if let Some(a) = m["agentId"].as_str() { self.active_agent(a)?; }
            if m["agentId"] == had("agentId") { return Ok(old.unwrap_or_default()); }
            let next = record(&m["agentId"], &self.now().into(), &ids::uuid().into());
            self.run("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", &[KEY.into(), js::stringify(&next).into()])?;
            self.events.append("office.assigned", json!({ "previousId": had("agentId"), "occupantId": m["agentId"] }), About { agent: m["agentId"].as_str(), task: None })?;
            Ok(next)
        })
    }
    /// One read of the whole room, so its parts agree with each other.
    pub fn office(&self) -> Res<Value> {
        self.db().exec("BEGIN")?;
        let view = self.office_now();
        self.db().exec(if view.is_ok() { "COMMIT" } else { "ROLLBACK" })?;
        view
    }
    fn office_now(&self) -> Res<Value> {
        let record = self.office_record()?;
        let assigned = record.as_ref().filter(|r| r["agentId"].is_string());
        let choices: Vec<Value> = self.agents()?.iter().map(brief).collect();
        let mut out = json!({ "version": 1, "location": "engineering:employee-office", "assignment": assigned, "revision": record.as_ref().map(|r| r["revision"].clone()), "choices": choices, "employee": null, "ledger": null, "tasks": [], "memories": [] });
        let Some(id) = assigned.and_then(|r| r["agentId"].as_str()) else { return Ok(out) };
        let a = self.agent(id)?;
        let mut ledger = self.row("SELECT COUNT(*) tasks, COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) done, COALESCE(SUM(CASE WHEN status IN ('queued','running','approval','waiting') THEN 1 ELSE 0 END),0) open,
            COALESCE(SUM(CASE WHEN status IN ('failed','cancelled') THEN 1 ELSE 0 END),0) stopped, COALESCE(SUM(json_extract(usage,'$.tokensIn')),0) tokensIn, COALESCE(SUM(json_extract(usage,'$.tokensOut')),0) tokensOut,
            COALESCE(SUM(json_extract(usage,'$.steps')),0) steps, COALESCE(SUM(json_extract(usage,'$.ms')),0) ms, COALESCE(MAX(json_extract(usage,'$.estimated')),0) estimated FROM tasks WHERE agent_id=?", &[id.into()])?.unwrap_or_default();
        let scripted = self.db().int("SELECT COUNT(*) n FROM events WHERE agent_id=? AND type='step.model' AND json_extract(data,'$.provider')='scripted'", &[id.into()])?;
        for (k, v) in [("estimated", js::truthy(&ledger["estimated"]).into()), ("apiCost", Value::Null), ("scriptedSteps", scripted.into())] { ledger.insert(k.into(), v); }
        let tasks = self.rows("SELECT id FROM tasks WHERE agent_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?", &[id.into(), RECENT.into()])?.iter().map(|r| {
            let t = self.task(&text(r, "id"))?;
            Ok(json!({ "id": t.id, "projectId": t.project_id, "title": t.title, "status": t.status, "budget": t.budget.to_json(), "usage": t.usage.to_json(), "tokensLeft": self.token_budget(&t.id)?.left.max(0) }))
        }).collect::<Res<Vec<_>>>()?;
        // Only the agent's own reports, filed in the project they were made for.
        let own = "FROM memories m JOIN tasks t ON t.id=m.task_id WHERE m.source='task' AND m.agent_id=? AND t.agent_id=m.agent_id AND m.owner_id=t.project_id AND m.scope='project'";
        let count = self.db().int(&format!("SELECT COUNT(*) n {own}"), &[id.into()])?;
        let memories = self.rows(&format!("SELECT m.* {own} ORDER BY m.updated_at DESC, m.n DESC LIMIT ?"), &[id.into(), RECENT.into()])?.iter()
            .map(|m| Ok(json!({ "id": m["id"], "title": m["title"], "attribution": self.attribution(m)?, "taskId": m["task_id"], "version": m["version"], "excerpt": js::head(m["body"].as_str().unwrap_or(""), 600) }))).collect::<Res<Vec<_>>>()?;
        let mut employee = brief(&a);
        employee["department"] = match &a.department_id { Some(d) => self.department(d)?["name"].clone(), None => Value::Null };
        for (k, v) in [("employee", employee), ("ledger", ledger.into()), ("tasks", tasks.into()), ("memories", memories.into()), ("memoryCount", count.into())] { out[k] = v; }
        Ok(out)
    }
}
