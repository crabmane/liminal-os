//! The Approval Office: everything that waits for the owner in one list, and what was decided. It
//! decides nothing: `decide` does. Rust counterpart of `src/harness/approval-office.js`.
//!
//! Steps that wait in the Automation Bay and proposals from outside clients belong to rooms that have
//! not been moved. They are counted, and `elsewhere` says so where there are any.
use crate::index::{maybe, text, Harness, Row};
use crate::tools::SUMMARY_MAX;
use liminal_base::{fail, js, json, Res, Value};

const HISTORY_MAX: i64 = 200;
/// How many characters a file write holds. Any other call is shown whole.
fn length(r: &Row) -> usize {
    if r["tool"] != "write_file" { return 0; }
    js::parse(&text(r, "args")).map_or(0, |a| content(&a["content"]).chars().count())
}
fn content(v: &Value) -> String { match v { Value::Null => String::new(), Value::String(t) => t.clone(), v => js::stringify(v) } }

impl Harness {
    /// What waits, the oldest first.
    pub fn approval_queue(&self) -> Res<Value> {
        let now = self.now();
        let items = self.rows("SELECT a.id, a.summary, a.created_at, c.tool, c.risk, c.args, t.id AS task_id, t.title AS task, t.agent_id, g.name AS agent, g.autonomy, p.name AS project
            FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id JOIN projects p ON p.id=t.project_id WHERE a.status='pending' ORDER BY a.created_at, a.id", &[])?.iter().map(|r| {
            let step = self.row("SELECT s.seq, pl.id, pl.title FROM plan_steps s JOIN plans pl ON pl.id=s.plan_id WHERE s.task_id=?", &[r["task_id"].clone()])?;
            Ok(json!({ "kind": "call", "id": r["id"], "at": r["created_at"], "waitingMs": (now - r["created_at"].as_i64().unwrap_or(now)).max(0), "tool": r["tool"], "risk": r["risk"], "summary": r["summary"], "more": length(r) > SUMMARY_MAX,
                "agentId": r["agent_id"], "agentName": r["agent"], "scripted": self.scripted_task(&text(r, "task_id"))?, "level": r["autonomy"], "taskId": r["task_id"], "taskTitle": r["task"], "projectName": r["project"], "plan": step.map(|s| json!({ "id": s["id"], "title": s["title"], "seq": s["seq"] })) }))
        }).collect::<Res<Vec<_>>>()?;
        let steps = self.db().int("SELECT COUNT(*) n FROM workflow_steps s JOIN workflow_runs r ON r.id=s.run_id WHERE s.status='waiting' AND r.status IN ('running','waiting')", &[])?;
        let requests = self.db().int("SELECT COUNT(*) n FROM mcp_requests WHERE status='pending'", &[])?;
        let mut out = json!({ "items": items, "calls": items.len(), "steps": steps, "requests": requests });
        if steps + requests > 0 { out["elsewhere"] = "Workflow steps and proposals from outside clients are decided in the desktop edition: their rooms have not been moved to the native edition yet.".into(); }
        Ok(out)
    }
    /// What was decided or set aside, the latest first.
    pub fn approval_history(&self, limit: i64) -> Res<Vec<Value>> {
        self.rows("SELECT a.id, a.status, a.summary, a.created_at, a.decided_at, c.tool, c.risk, t.id AS task_id, t.title AS task, g.name AS agent
            FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id WHERE a.status<>'pending' ORDER BY COALESCE(a.decided_at, a.created_at) DESC, a.id LIMIT ?", &[limit.clamp(1, HISTORY_MAX).into()])?.iter()
            .map(|r| Ok(json!({ "id": r["id"], "status": r["status"], "tool": r["tool"], "risk": r["risk"], "summary": r["summary"], "agentName": r["agent"], "scripted": self.scripted_task(&text(r, "task_id"))?, "taskId": r["task_id"], "taskTitle": r["task"], "at": if r["decided_at"].is_null() { &r["created_at"] } else { &r["decided_at"] } }))).collect()
    }
    /// The whole of a file write whose summary shows only its beginning.
    pub fn approval_text(&self, approval: &str) -> Res<Value> {
        let Some(r) = self.row("SELECT a.id, a.status, c.tool, c.args FROM approvals a JOIN tool_calls c ON c.id=a.call_id WHERE a.id=?", &[approval.into()])? else { fail!("Unknown approval.") };
        if r["tool"] != "write_file" { fail!("Only a file write has more text to read."); }
        let Some(args) = maybe(&r, "args").and_then(|t| js::parse(&t)) else { fail!("This call cannot be read.") };
        let whole = content(&args["content"]);
        Ok(json!({ "id": r["id"], "status": r["status"], "path": content(&args["path"]), "content": whole, "characters": whole.chars().count(), "bytes": whole.len() }))
    }
}
