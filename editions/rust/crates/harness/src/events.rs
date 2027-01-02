//! Typed harness events. Every state change the harness makes is one of these, validated, appended
//! to the events table and then told to subscribers. Rust counterpart of `src/harness/events.js`.
use liminal_base::{fail, js, Clock, Db, Fail, Res, Value};
use std::cell::RefCell;
use std::sync::Arc;

/// The only states that may be shown as an agent's state.
pub const AGENT_STATES: &[&str] = &["idle", "planning", "working", "tool", "collaborating", "approval", "dependencies", "testing", "blocked", "failed", "completed", "offline"];
pub const TASK_STATES: &[&str] = &["queued", "running", "approval", "waiting", "done", "failed", "cancelled"];
pub const TERMINAL: &[&str] = &["done", "failed", "cancelled"];
const MAX_DATA: usize = 8192;

/// What a field of an event may hold. `Opt` kinds may be left out.
#[derive(Clone, Copy, Debug)]
pub enum Kind { S, SOpt, I, IOpt, NOpt, B, O, One(&'static [&'static str]), OneOpt(&'static [&'static str]) }
use Kind::*;

type Shape = &'static [(&'static str, Kind)];
pub const TYPES: &[(&str, Shape)] = &[
    ("academy.saved", &[("instructionId", S), ("scope", One(&["colony", "department", "project", "agent"])), ("kind", One(&["instruction", "procedure", "correction"])), ("title", S), ("version", I), ("created", B)]),
    ("academy.retired", &[("instructionId", S), ("title", S), ("retired", B)]),
    ("academy.applied", &[("count", I)]),
    ("treasury.limit", &[("limitId", S), ("scope", One(&["agent", "department", "organization"])), ("period", One(&["day", "month", "total"])), ("tokens", I), ("removed", B)]),
    ("treasury.paused", &[("limitId", S), ("scope", One(&["agent", "department", "organization"])), ("period", One(&["day", "month", "total"])), ("tokens", I), ("used", I)]),
    ("treasury.resumed", &[("limitId", S), ("scope", One(&["agent", "department", "organization"])), ("period", One(&["day", "month", "total"]))]),
    ("org.created", &[("orgId", S), ("name", S)]),
    ("org.updated", &[("orgId", S), ("name", S), ("fields", O)]),
    ("org.record.saved", &[("orgId", S), ("recordId", S), ("kind", One(&["objective", "product", "customer", "brand", "procedure", "policy", "kpi", "budget"])), ("title", S), ("created", B), ("revision", I)]),
    ("org.record.archived", &[("orgId", S), ("recordId", S), ("kind", One(&["objective", "product", "customer", "brand", "procedure", "policy", "kpi", "budget"])), ("title", S), ("archived", B)]),
    ("hr.hired", &[("name", S), ("leadId", S), ("rehire", B)]),
    ("hr.title", &[("name", S), ("title", SOpt)]),
    ("hr.reviewed", &[("name", S), ("reviewId", S), ("rating", One(&["commended", "noted", "corrected"]))]),
    ("hr.autonomy", &[("name", S), ("from", I), ("to", I)]),
    ("hr.suspended", &[("name", S), ("suspended", B)]),
    ("hr.rank", &[("name", S), ("from", I), ("to", I), ("xp", I)]),
    ("hr.fired", &[("name", S), ("leadId", S), ("cancelled", I), ("workflows", I)]),
    ("agent.created", &[("name", S), ("profession", S), ("provider", S), ("origin", OneOpt(&["godot"]))]),
    ("agent.updated", &[("fields", O)]),
    ("agent.class", &[("previousId", SOpt), ("classId", SOpt)]),
    ("office.assigned", &[("previousId", SOpt), ("occupantId", SOpt)]),
    ("agent.state", &[("state", One(&["idle", "planning", "working", "tool", "collaborating", "approval", "dependencies", "testing", "blocked", "failed", "completed", "offline"])), ("reason", SOpt)]),
    ("project.created", &[("name", S)]),
    ("task.created", &[("title", S), ("parentId", SOpt), ("scripted", B), ("priority", OneOpt(&["low", "normal", "high"]))]),
    ("task.priority", &[("priority", One(&["low", "normal", "high"]))]),
    ("department.created", &[("name", S)]),
    ("department.removed", &[("name", S)]),
    ("agent.department", &[("department", SOpt)]),
    ("crew.pairing", &[("a", S), ("b", S), ("status", One(&["saved", "removed"]))]),
    ("memory.created", &[("scope", One(&["agent", "department", "project", "colony"])), ("title", S), ("source", One(&["user", "agent", "document", "task", "import"])), ("redacted", B)]),
    ("memory.updated", &[("scope", One(&["agent", "department", "project", "colony"])), ("title", S), ("version", I)]),
    ("memory.deleted", &[("scope", One(&["agent", "department", "project", "colony"])), ("count", I)]),
    ("memory.ingested", &[("scope", One(&["agent", "department", "project", "colony"])), ("document", S), ("count", I), ("redacted", B)]),
    ("memory.consolidated", &[("removed", I)]),
    ("memory.imported", &[("added", I), ("skipped", I)]),
    ("library.filed", &[("scope", One(&["agent", "department", "project", "colony"])), ("document", S), ("count", I)]),
    ("library.revised", &[("scope", One(&["agent", "department", "project", "colony"])), ("document", S), ("kind", S), ("revision", I), ("count", I), ("redacted", B)]),
    ("library.removed", &[("scope", One(&["agent", "department", "project", "colony"])), ("document", S), ("count", I)]),
    ("library.retrieved", &[("via", One(&["context", "recall", "summary"])), ("count", I), ("documents", I)]),
    ("memory.retention", &[("scope", SOpt), ("source", One(&["user", "agent", "task", "import"])), ("days", I), ("removed", B)]),
    ("memory.expired", &[("scope", SOpt), ("source", One(&["user", "agent", "task", "import"])), ("days", I), ("count", I)]),
    ("memory.summary", &[("scope", One(&["agent", "department", "project", "colony"])), ("count", I)]),
    ("plan.saved", &[("planId", S), ("title", S), ("steps", I)]),
    ("plan.state", &[("planId", S), ("status", One(&["active", "stopped", "done"]))]),
    ("plan.step", &[("planId", S), ("seq", I), ("state", One(&["dispatched", "done", "failed", "held"])), ("reason", SOpt)]),
    ("plan.proposal", &[("planId", S), ("state", One(&["asked", "accepted"]))]),
    ("workflow.saved", &[("workflow", S), ("version", I), ("created", B)]),
    ("workflow.deleted", &[("workflow", S)]),
    ("workflow.run", &[("runId", S), ("workflow", S), ("status", One(&["running", "waiting", "done", "failed", "cancelled"])), ("trigger", One(&["manual", "schedule", "event"])), ("reason", SOpt)]),
    ("workflow.step", &[("runId", S), ("step", S), ("kind", One(&["agent", "approval", "condition", "archive", "check", "commit"])), ("status", One(&["running", "waiting", "done", "failed", "skipped", "cancelled", "retrying"])), ("attempt", I), ("reason", SOpt)]),
    ("workflow.skipped", &[("workflow", S), ("trigger", One(&["schedule", "event"])), ("reason", S)]),
    ("workflow.trigger", &[("workflow", S), ("kind", One(&["file", "commit", "webhook"])), ("state", One(&["armed", "noticed", "started", "problem"])), ("count", IOpt), ("reason", SOpt)]),
    ("git.repo", &[("project", S), ("action", One(&["init", "import"]))]),
    ("git.commit", &[("project", S), ("sha", S), ("files", I), ("by", One(&["user", "agent", "workflow"]))]),
    ("check.saved", &[("check", S), ("project", S), ("created", B)]),
    ("check.deleted", &[("check", S), ("project", S)]),
    ("check.run", &[("runId", S), ("check", S), ("project", S), ("status", One(&["running", "passed", "failed", "timeout", "cancelled", "error", "interrupted"])), ("by", One(&["user", "agent", "workflow"])), ("exitCode", NOpt), ("ms", IOpt)]),
    ("plugin.changed", &[("plugin", S), ("version", SOpt), ("action", One(&["installed", "updated", "enabled", "disabled", "rolled-back", "removed", "theme"])), ("theme", SOpt)]),
    ("plugin.run", &[("plugin", S), ("tool", S), ("by", One(&["agent", "user"])), ("outcome", One(&["ok", "error", "timeout", "refused", "stopped"])), ("ms", I)]),
    ("worker.enrolled", &[("worker", S), ("name", S)]),
    ("worker.link", &[("worker", S), ("name", S), ("state", One(&["online", "offline"])), ("reason", SOpt)]),
    ("worker.listening", &[("host", S), ("port", I)]),
    ("worker.revoked", &[("worker", S), ("name", S)]),
    ("worker.job", &[("jobId", S), ("need", S), ("worker", SOpt), ("outcome", One(&["done", "failed", "requeued", "cancelled", "timeout"])), ("attempt", I), ("ms", IOpt), ("reason", SOpt)]),
    ("task.state", &[("status", One(&["queued", "running", "approval", "waiting", "done", "failed", "cancelled"])), ("reason", SOpt)]),
    ("task.budget", &[("limit", S), ("used", I), ("max", I)]),
    ("step.model", &[("seq", I), ("provider", S), ("model", S), ("tokensIn", I), ("tokensOut", I), ("estimated", B), ("ms", I), ("toolCalls", I), ("worker", SOpt), ("departmentId", SOpt), ("departmentName", SOpt)]),
    ("step.tool", &[("seq", I), ("callId", S), ("tool", S), ("risk", S), ("outcome", One(&["ok", "error", "denied", "refused"])), ("summary", SOpt)]),
    ("approval.requested", &[("approvalId", S), ("callId", S), ("tool", S), ("summary", S), ("target", SOpt)]),
    ("approval.decided", &[("approvalId", S), ("decision", One(&["approved", "denied", "void"]))]),
    ("provider.error", &[("provider", S), ("message", S)]),
    ("route.saved", &[("fallbacks", I), ("offDevice", B)]),
    ("route.fallback", &[("from", S), ("to", S), ("reason", S)]),
    ("provider.health", &[("provider", S), ("model", S), ("target", S), ("ok", One(&["yes", "no", "unknown"])), ("ms", I), ("message", S)]),
    ("crm.contact", &[("contactId", S), ("state", One(&["added", "changed", "archived", "restored", "removed"]))]),
    ("crm.stage", &[("contactId", S), ("from", One(&["lead", "contacted", "qualified", "proposal", "won", "lost"])), ("to", One(&["lead", "contacted", "qualified", "proposal", "won", "lost"]))]),
    ("crm.consent", &[("contactId", S), ("state", One(&["unknown", "granted", "refused"]))]),
    ("crm.entry", &[("contactId", S), ("kind", One(&["note", "call", "meeting", "message"]))]),
    ("crm.draft", &[("contactId", S), ("state", One(&["asked", "filed", "ended"])), ("offDevice", B)]),
    ("crm.imported", &[("added", I), ("skipped", I)]),
    ("campaign.saved", &[("campaignId", S), ("state", One(&["created", "changed", "removed", "planned", "running", "finished"]))]),
    ("campaign.piece", &[("campaignId", S), ("pieceId", S), ("state", One(&["added", "changed", "submitted", "approved", "sent_back", "reopened", "published", "removed"]))]),
    ("campaign.proposal", &[("pieceId", S), ("state", One(&["asked", "ready", "ended", "used", "dropped"]))]),
    ("site.saved", &[("siteId", S), ("state", One(&["created", "changed", "removed", "submitted", "approved", "sent_back"]))]),
    ("site.task", &[("siteId", S), ("state", One(&["asked", "ended"]))]),
    ("site.checked", &[("siteId", S), ("pages", I), ("findings", I)]),
    ("site.previewed", &[("siteId", S), ("width", I), ("blank", B)]),
    ("site.exported", &[("siteId", S), ("files", I)]),
    ("media.production", &[("productionId", S), ("state", One(&["created", "changed", "submitted", "approved", "sent_back", "reopened", "removed"]))]),
    ("media.asset", &[("productionId", S), ("assetId", S), ("state", One(&["registered", "moved", "attached", "detached"]))]),
    ("media.proposal", &[("productionId", S), ("state", One(&["asked", "ready", "ended", "used", "dropped"]))]),
    ("ledger.entry", &[("entryId", S), ("kind", One(&["revenue", "expense"])), ("state", One(&["added", "changed", "removed"]))]),
    ("ledger.recurring", &[("recurringId", S), ("state", One(&["added", "posted", "ended"]))]),
    ("ledger.price", &[("provider", S), ("model", S), ("removed", B)]),
    ("mcp.grant", &[("grantId", S), ("state", One(&["created", "revoked"]))]),
    ("mcp.call", &[("grantId", S), ("tool", S), ("outcome", One(&["ok", "refused", "error"]))]),
    ("mcp.request", &[("requestId", S), ("grantId", S), ("tool", S), ("state", One(&["pending", "approved", "denied", "done", "failed", "void"]))]),
    ("harness.recovered", &[("tasks", I)]),
    ("harness.restored", &[("tasks", I), ("approvals", I), ("checks", I), ("workflows", I), ("plugins", I), ("workers", I), ("agents", I)]),
    ("harness.stop", &[("stopped", B)]),
];

/// Event types the native edition adds beyond the original's recorded list
/// above. They are validated exactly like the recorded types, but they are
/// not part of that list: the recorded answers replay the original's types,
/// and a native addition must not rewrite them.
pub const NATIVE_TYPES: &[(&str, Shape)] = &[
    ("project.lesson_promoted", &[("format", One(&["liminal-project-lesson-promotion/1"])), ("projectId", S), ("code", One(&["acceptance", "reviewFailures", "reviewCancellations", "reviewChecks", "reviewPlans", "reviewUsage"])), ("retrospectiveId", I), ("closeoutId", I), ("evidence", S), ("instructionId", S), ("version", I)]),
    ("project.retrospective", &[("format", One(&["liminal-project-retrospective/1"])), ("projectId", S), ("closeoutId", I), ("evidence", S), ("outcome", One(&["completed", "failed", "abandoned"])), ("reviewFailures", B), ("reviewCancellations", B), ("reviewChecks", B), ("reviewPlans", B), ("reviewUsage", B)]),
    ("project.closeout", &[("format", One(&["liminal-project-closeout/1"])), ("projectId", S), ("evidence", S), ("outcome", One(&["completed", "failed", "abandoned"])), ("metrics", O)]),
    ("sovereign.petition", &[("petitionId", S), ("category", S), ("riskClass", One(&["low", "medium", "high", "critical"])), ("revision", I)]),
    ("sovereign.decision", &[("petitionId", S), ("decision", One(&["approve", "reject", "defer", "request-information", "approve-conditions", "delegate-review", "schedule-later", "approve-trial"])), ("revision", I)]),
];

/// Refuses an event that is not one of the types above, or returns the text that is stored for it.
pub fn check(kind: &str, data: &Value) -> Res<String> {
    let Some((_, shape)) = TYPES.iter().chain(NATIVE_TYPES).find(|(name, _)| *name == kind) else { fail!("Unknown harness event type: {kind}") };
    let Value::Object(fields) = data else { fail!("Event {kind} needs an object.") };
    if let Some(k) = fields.keys().find(|k| !shape.iter().any(|(name, _)| name == k)) { fail!("Event {kind} has an unknown field: {k}"); }
    for (key, want) in *shape {
        let v = fields.get(*key);
        let text = v.and_then(Value::as_str);
        let whole = v.and_then(js::safe_int);
        let fits = match want {
            S => text.is_some_and(|t| !t.is_empty()),
            SOpt => v.is_none_or(Value::is_null) || text.is_some(),
            I => whole.is_some_and(|n| n >= 0),
            IOpt => v.is_none() || whole.is_some_and(|n| n >= 0),
            NOpt => v.is_none() || whole.is_some(),
            B => v.is_some_and(Value::is_boolean),
            O => v.is_some_and(Value::is_object),
            One(list) => text.is_some_and(|t| list.contains(&t)),
            OneOpt(list) => v.is_none() || text.is_some_and(|t| list.contains(&t)),
        };
        if !fits { fail!("Event {kind} field {key} is invalid."); }
    }
    let json = js::stringify(data);
    if js::len(&json) > MAX_DATA { fail!("Event {kind} is too large."); }
    Ok(json)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Event { pub id: i64, pub at: i64, pub kind: String, pub agent_id: Option<String>, pub task_id: Option<String>, pub data: Value }
impl Event {
    pub fn to_json(&self) -> Value {
        liminal_base::json!({ "id": self.id, "at": self.at, "type": self.kind, "agentId": self.agent_id, "taskId": self.task_id, "data": self.data })
    }
}
/// Whom an event is about.
#[derive(Clone, Copy, Default)]
pub struct About<'a> { pub agent: Option<&'a str>, pub task: Option<&'a str> }
impl<'a> About<'a> {
    pub fn agent(id: &'a str) -> Self { Self { agent: Some(id), task: None } }
    pub fn task(agent: &'a str, task: &'a str) -> Self { Self { agent: Some(agent), task: Some(task) } }
}

type Listener = Arc<dyn Fn(&Event) + Send + Sync>;
/// The log owns the database: a change and the event that tells of it share one transaction.
pub struct EventLog { pub db: Db, pub clock: Clock, subs: RefCell<(u64, Vec<(u64, Listener)>)>, pending: RefCell<Option<Vec<Event>>> }

impl EventLog {
    pub fn new(db: Db, clock: Clock) -> Self { Self { db, clock, subs: RefCell::default(), pending: RefCell::default() } }
    /// Persists first, then tells. Inside a transaction, subscribers hear of it only after the commit.
    pub fn append(&self, kind: &str, data: Value, about: About<'_>) -> Res<Event> {
        let json = check(kind, &data)?;
        let at = self.clock.now();
        let text = |s: Option<&str>| s.map_or(Value::Null, Value::from);
        let id = self.db.run("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,?,?,?,?)", &[at.into(), kind.into(), text(about.agent), text(about.task), json.clone().into()])?.last_id;
        let event = Event { id, at, kind: kind.into(), agent_id: about.agent.map(Into::into), task_id: about.task.map(Into::into), data: serde_json::from_str(&json)? };
        let mut pending = self.pending.borrow_mut();
        match pending.as_mut() {
            Some(list) => list.push(event.clone()),
            None => { drop(pending); self.notify(&event); }
        }
        Ok(event)
    }
    fn notify(&self, event: &Event) {
        let subs: Vec<Listener> = self.subs.borrow().1.iter().map(|(_, f)| f.clone()).collect();
        for f in subs { f(event); }
    }
    /// All or nothing. A call inside another transaction joins it.
    pub fn transaction<T>(&self, work: impl FnOnce() -> Res<T>) -> Res<T> {
        if self.pending.borrow().is_some() { return work(); }
        *self.pending.borrow_mut() = Some(Vec::new());
        let out = tx(&self.db, work);
        let told = self.pending.borrow_mut().take().unwrap_or_default();
        if out.is_ok() { told.iter().for_each(|e| self.notify(e)); }
        out
    }
    pub fn in_transaction(&self) -> bool { self.pending.borrow().is_some() }
    /// Inside a transaction: when the work fails, takes back what it wrote and what it would have
    /// told, and nothing else.
    pub fn attempt<T>(&self, work: impl FnOnce() -> Res<T>) -> Res<T> {
        let Some(told) = self.pending.borrow().as_ref().map(Vec::len) else { fail!("An attempt belongs inside a transaction.") };
        self.db.exec("SAVEPOINT attempt")?;
        match work().and_then(|v| self.db.exec("RELEASE attempt").map(|()| v)) {
            Ok(v) => Ok(v),
            Err(e) => {
                // A full disk may have ended the transaction by itself.
                if !self.db.raw().is_autocommit() { self.db.exec("ROLLBACK TO attempt; RELEASE attempt")?; }
                if let Some(p) = self.pending.borrow_mut().as_mut() { p.truncate(told); }
                Err(e)
            }
        }
    }
    /// Returns the number `off` takes.
    pub fn on(&self, f: impl Fn(&Event) + Send + Sync + 'static) -> u64 {
        let mut s = self.subs.borrow_mut();
        s.0 += 1;
        let n = s.0;
        s.1.push((n, Arc::new(f)));
        n
    }
    pub fn off(&self, n: u64) { self.subs.borrow_mut().1.retain(|(id, _)| *id != n); }
    /// Events after a cursor, oldest first, at most 1000 at a time.
    pub fn list(&self, after: i64, limit: i64, task: Option<&str>) -> Res<Vec<Event>> {
        if !(0..=9_007_199_254_740_991).contains(&after) { fail!("Invalid event cursor."); }
        let n = Value::from(limit.clamp(1, 1000));
        let rows = match task {
            Some(t) if !t.is_empty() => self.db.all("SELECT * FROM events WHERE id>? AND task_id=? ORDER BY id LIMIT ?", &[after.into(), t.into(), n])?,
            _ => self.db.all("SELECT * FROM events WHERE id>? ORDER BY id LIMIT ?", &[after.into(), n])?,
        };
        rows.into_iter().map(|r| {
            let text = |k: &str| r[k].as_str().map(str::to_owned);
            Ok(Event { id: r["id"].as_i64().unwrap_or(0), at: r["at"].as_i64().unwrap_or(0), kind: text("type").unwrap_or_default(), agent_id: text("agent_id"), task_id: text("task_id"),
                data: serde_json::from_str(r["data"].as_str().unwrap_or("null"))? })
        }).collect()
    }
}

/// `BEGIN IMMEDIATE` to `COMMIT`. The first error is the one that is told, whatever the rollback says.
pub fn tx<T>(db: &Db, work: impl FnOnce() -> Res<T>) -> Res<T> {
    db.exec("BEGIN IMMEDIATE")?;
    work().and_then(|v| db.exec("COMMIT").map(|()| v)).inspect_err(|_: &Fail| { let _ = db.exec("ROLLBACK"); })
}
