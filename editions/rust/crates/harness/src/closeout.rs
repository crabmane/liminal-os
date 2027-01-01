//! Owner-reviewed project closeout receipts. They are historical observations, not a dispatch lock,
//! audit of every artifact, grant, or assertion that model output is correct. Use the existing
//! durable native event log, without adding a second store or changing the legacy schema.
use crate::events::{self, About};
use crate::index::{Harness, Row};
use liminal_base::{fail, js, json, Res, Value};

const FORMAT: &str = "liminal-project-closeout/1";
const EVENT: &str = "project.closeout";
const LIMIT: usize = 500;
pub const OUTCOMES: &[&str] = &["completed", "failed", "abandoned"];

fn bounded(rows: Vec<Row>) -> Res<Vec<Row>> {
    if rows.len() > LIMIT { fail!("This project has more than 500 retained records in one category. Closeout is not available for this size yet."); }
    Ok(rows)
}
fn count(rows: &[Row], status: &str) -> usize {
    rows.iter().filter(|r| r.get("status").and_then(Value::as_str) == Some(status)).count()
}
fn usage(rows: &[Row]) -> Value {
    if rows.is_empty() { return Value::Null; }
    let (mut input, mut output, mut estimated) = (0i64, 0i64, false);
    for r in rows {
        let Some(u) = r.get("usage").and_then(Value::as_str).and_then(|v| serde_json::from_str::<Value>(v).ok()) else { return Value::Null };
        let (Some(a), Some(b), Some(e)) = (u["tokensIn"].as_i64(), u["tokensOut"].as_i64(), u["estimated"].as_bool()) else { return Value::Null };
        if a < 0 || b < 0 { return Value::Null; }
        let (Some(i), Some(o)) = (input.checked_add(a), output.checked_add(b)) else { return Value::Null };
        (input, output, estimated) = (i, o, estimated || e);
    }
    json!({ "tokensIn": input, "tokensOut": output, "estimated": estimated })
}
impl Harness {
    /// Only retained rows of this exact project, with no task goals, answers, prompts, check
    /// commands/output, names, file contents or credentials read. 501 detects a truncated set.
    /// On record, the same observation is recomputed inside BEGIN IMMEDIATE.
    pub fn project_closeout_preview(&self, project: &str) -> Res<Value> {
        let p = self.project(project)?;
        let args = &[Value::from(project)];
        let tasks = bounded(self.rows("SELECT id,status,usage,created_at,updated_at,finished_at FROM tasks WHERE project_id=? ORDER BY id LIMIT 501", args)?)?;
        let plans = bounded(self.rows("SELECT id,status,revision,updated_at,finished_at FROM plans WHERE project_id=? ORDER BY id LIMIT 501", args)?)?;
        // A past run belongs to the project in the definition it actually started with, not
        // the workflow's current assignment. Malformed definitions cannot establish ownership.
        let runs = bounded(self.rows("SELECT id,status,version,started_at,finished_at FROM workflow_runs WHERE CASE WHEN json_valid(definition) THEN json_extract(definition,'$.projectId') END=? ORDER BY id LIMIT 501", args)?)?;
        let checks = bounded(self.rows("SELECT id,status,started_at,finished_at FROM check_runs WHERE project_id=? ORDER BY id LIMIT 501", args)?)?;
        let workflows = bounded(self.rows("SELECT id,version,enabled,updated_at FROM workflows WHERE project_id=? ORDER BY id LIMIT 501", args)?)?;
        let live_tasks = tasks.len() - count(&tasks,"done") - count(&tasks,"failed") - count(&tasks,"cancelled");
        let live_runs = count(&runs,"running") + count(&runs,"waiting");
        let live_plans = count(&plans,"active");
        let live_checks = count(&checks,"running");
        let open = live_tasks + live_runs + live_plans + live_checks;
        let evidence = js::sha256(js::stringify(&json!([FORMAT, project, p.created_at, &tasks, &plans, &runs, &checks, &workflows])));
        Ok(json!({
            "format": FORMAT, "projectId": project, "evidence": evidence,
            "metrics": {
                "tasks": tasks.len(), "done": count(&tasks,"done"), "failed": count(&tasks,"failed"), "cancelled": count(&tasks,"cancelled"),
                "plans": plans.len(), "plansDone": count(&plans,"done"), "plansStopped": count(&plans,"stopped"), "plansDraft": count(&plans,"draft"),
                "workflowRuns": runs.len(), "runsDone": count(&runs,"done"), "runsFailed": count(&runs,"failed"), "runsCancelled": count(&runs,"cancelled"),
                "checks": checks.len(), "checksPassed": count(&checks,"passed"), "checksNotPassed": checks.len()-count(&checks,"passed")-live_checks,
                "enabledWorkflows": workflows.iter().filter(|r| r.get("enabled").and_then(Value::as_i64)==Some(1)).count(),
                "open": open, "usage": usage(&tasks)
            },
            "canRecord": open == 0 && (!tasks.is_empty() || !runs.is_empty() || !checks.is_empty() || !plans.is_empty())
        }))
    }

    /// The outcome is explicitly the owner's judgement. A report cannot turn finished tasks
    /// into verified deliverables, or cancel/restart work. An unchanged review is idempotent;
    /// a changed outcome or new evidence creates a separate historical entry.
    pub fn record_project_closeout(&self, project: &str, reviewed: &Value, outcome: &str) -> Res<Value> {
        if !OUTCOMES.contains(&outcome) { fail!("Choose a completed, failed or abandoned closeout."); }
        self.events.transaction(|| {
            let fresh = self.project_closeout_preview(project)?;
            if fresh != *reviewed { fail!("The project evidence changed. Review the closeout again."); }
            if fresh["canRecord"] != true { fail!("Closeout requires retained work and no active task, plan, workflow run or check."); }
            let data = json!({ "format": FORMAT, "projectId": project, "evidence": fresh["evidence"], "outcome": outcome, "metrics": fresh["metrics"] });
            let latest = self.latest_project_closeout(project)?;
            if let Some(prior) = latest.filter(|r| r["data"] == data) { return Ok(prior); }
            Ok(self.events.append(EVENT, data, About::default())?.to_json())
        })
    }

    /// Only the selected project's newest persisted closeout event. No model, memory,
    /// permission or new task is involved. Its historical counts never stand for live state.
    pub fn latest_project_closeout(&self, project: &str) -> Res<Option<Value>> {
        self.project(project)?;
        let Some(r) = self.row("SELECT id,at,data FROM events WHERE type=? AND CASE WHEN json_valid(data) THEN json_extract(data,'$.projectId') END=? ORDER BY id DESC LIMIT 1", &[EVENT.into(),project.into()])? else { return Ok(None) };
        let Some(raw) = r["data"].as_str() else { fail!("The recorded closeout could not be read."); };
        let data: Value = serde_json::from_str(raw)?;
        events::check(EVENT, &data)?;
        if data["format"] != FORMAT { fail!("This closeout version is not supported."); }
        Ok(Some(json!({ "id": r["id"], "at": r["at"], "type": EVENT, "agentId": null, "taskId": null, "data": data })))
    }
}
