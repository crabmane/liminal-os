//! The Approval Office: everything that waits for the owner in one list, and what was decided. It
//! decides nothing: `decide` does. Rust counterpart of `src/harness/approval-office.js`.
//!
//! Proposals from outside clients belong to a room that has not been moved. They are counted, and
//! `elsewhere` says so where there are any.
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
        let steps = self.waiting_steps()?.iter().map(|w| {
            let at = self.db().value("SELECT started_at FROM workflow_steps WHERE run_id=? AND step_id=?", &[w["runId"].clone(), w["step"].clone()])?;
            Ok(json!({ "kind": "step", "id": format!("{}:{}", w["runId"].as_str().unwrap_or(""), w["step"].as_str().unwrap_or("")), "runId": w["runId"], "stepId": w["step"], "at": at, "waitingMs": at.as_i64().map(|at| (now - at).max(0)), "workflow": w["workflow"], "title": w["title"], "stepKind": w["kind"], "summary": w["prompt"] }))
        }).collect::<Res<Vec<_>>>()?;
        let requests = self.db().int("SELECT COUNT(*) n FROM mcp_requests WHERE status='pending'", &[])?;
        let (calls, waits) = (items.len(), steps.len());
        let mut items = [items, steps].concat();
        items.sort_by(|a, b| a["at"].as_i64().unwrap_or(0).cmp(&b["at"].as_i64().unwrap_or(0)).then_with(|| js::cmp(a["id"].as_str().unwrap_or(""), b["id"].as_str().unwrap_or(""))));
        let mut out = json!({ "items": items, "calls": calls, "steps": waits, "requests": requests });
        if requests > 0 { out["elsewhere"] = "Proposals from outside clients are decided in the desktop edition: their room has not been moved to the native edition yet.".into(); }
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
