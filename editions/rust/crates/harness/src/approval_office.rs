//! The Approval Office: everything that waits for the owner in one list, and what was decided. It
//! decides nothing: `decide`, `decide_step` and `decide_proposal` do, each bound to that exact call,
//! step or proposal. Rust counterpart of `src/harness/approval-office.js`.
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
        // Proposals of outside clients, whole, as proposals.rs shows them: hidden characters are codes.
        let requests: Vec<Value> = self.proposals("pending")?.into_iter().map(|r| {
            let mut m = json!({ "kind": "mcp", "waitingMs": (now - r["at"].as_i64().unwrap_or(now)).max(0) });
            if let (Some(m), Value::Object(r)) = (m.as_object_mut(), r) { m.extend(r); }
            m
        }).collect();
        let (calls, waits, asked) = (items.len(), steps.len(), requests.len());
        let mut items = [items, steps, requests].concat();
        items.sort_by(|a, b| a["at"].as_i64().unwrap_or(0).cmp(&b["at"].as_i64().unwrap_or(0)).then_with(|| js::cmp(a["id"].as_str().unwrap_or(""), b["id"].as_str().unwrap_or(""))));
        Ok(json!({ "items": items, "calls": calls, "steps": waits, "requests": asked }))
    }
    /// What was decided or set aside, the latest first.
    pub fn approval_history(&self, limit: i64) -> Res<Vec<Value>> {
        self.rows("SELECT a.id, a.status, a.summary, a.created_at, a.decided_at, c.tool, c.risk, t.id AS task_id, t.title AS task, g.name AS agent
            FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id WHERE a.status<>'pending' ORDER BY COALESCE(a.decided_at, a.created_at) DESC, a.id LIMIT ?", &[limit.clamp(1, HISTORY_MAX).into()])?.iter()
            .map(|r| Ok(json!({ "id": r["id"], "status": r["status"], "tool": r["tool"], "risk": r["risk"], "summary": r["summary"], "agentName": r["agent"], "scripted": self.scripted_task(&text(r, "task_id"))?, "taskId": r["task_id"], "taskTitle": r["task"], "at": if r["decided_at"].is_null() { &r["created_at"] } else { &r["decided_at"] } }))).collect()
    }
    /// The office's whole screen: the queue, what was decided, the proposals that were, and who the clients are.
    pub fn approval_view(&self) -> Res<Value> {
        let mut v = self.approval_queue()?;
        v["history"] = self.approval_history(30)?.into();
        v["proposals"] = self.proposals("decided")?.into();
        v["clients"] = self.grants()?.iter().map(|g| json!({ "id": g.id, "name": g.name, "createdAt": g.created_at })).collect();
        Ok(v)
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
