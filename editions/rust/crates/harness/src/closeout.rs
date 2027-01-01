//! Owner-reviewed project closeout receipts. They are historical observations, not a dispatch lock,
//! audit of every artifact, grant, or assertion that model output is correct. Use the existing
//! durable native event log, without adding a second store or changing the legacy schema.
use crate::events::{self, About};
use crate::index::{Harness, Row};
use liminal_base::{fail, js, json, Res, Value};

const FORMAT: &str = "liminal-project-closeout/1";
const EVENT: &str = "project.closeout";
const LESSON_EVENT: &str = "project.retrospective";
const LESSON_FORMAT: &str = "liminal-project-retrospective/1";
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

/// Fixed evidence-to-lesson rules. No generated text, private project content, model calls or
/// permission changes. The rule version and exact closeout event id are persisted.
fn retrospective_data(receipt: &Value) -> Res<Value> {
    let old = &receipt["data"];
    let m = &old["metrics"];
    let count = |key: &str| -> Res<u64> {
        match m[key].as_u64().filter(|n| *n <= LIMIT as u64) {
            Some(n) => Ok(n), None => fail!("Closeout metrics are not readable."),
        }
    };
    let failures = count("failed")? + count("runsFailed")?;
    let cancellations = count("cancelled")? + count("runsCancelled")?;
    let checks = count("checksNotPassed")?;
    let unfinished = count("plansStopped")? + count("plansDraft")?;
    let usage = &m["usage"];
    let unknown_usage = if usage.is_null() { true } else {
        if usage["tokensIn"].as_i64().filter(|n| *n >= 0).is_none() || usage["tokensOut"].as_i64().filter(|n| *n >= 0).is_none() {
            fail!("Closeout token counts are not readable.");
        }
        usage["estimated"].as_bool().ok_or_else(|| liminal_base::Fail("Closeout usage provenance is not readable.".into()))?
    };
    Ok(json!({
        "format": LESSON_FORMAT, "projectId": old["projectId"], "closeoutId": receipt["id"],
        "evidence": old["evidence"], "outcome": old["outcome"],
        "reviewFailures": failures > 0, "reviewCancellations": cancellations > 0,
        "reviewChecks": checks > 0, "reviewPlans": unfinished > 0,
        "reviewUsage": unknown_usage
    }))
}

/// The fixed procedure candidates, selected only by recorded retrospective flags.
pub const LESSONS: &[(&str, &str, &str)] = &[
    ("acceptance", "Confirm deliverable acceptance", "Confirm acceptance criteria against actual deliverables; a closeout is not proof of quality."),
    ("reviewFailures", "Review failed work", "Review failed tasks or workflow runs and reproduce the observed failure before changing the approach."),
    ("reviewCancellations", "Review cancelled work", "Review cancelled work and scope before retrying it. No previous approval carries over."),
    ("reviewChecks", "Review non-passing checks", "Review non-passing checks and keep their assertions intact."),
    ("reviewPlans", "Review unfinished plans", "Review stopped or draft plans before assigning dependent work."),
    ("reviewUsage", "Review usage provenance", "Check missing or estimated usage before forecasting costs."),
];
pub fn lesson_options(data: &Value) -> impl Iterator<Item = (&'static str, &'static str, &'static str)> + '_ {
    LESSONS.iter().copied().filter(move |(code, _, _)| *code == "acceptance" || data[*code] == true)
}
/// Human-readable suggestions from only the fixed rule set, never arbitrary stored prose.
pub fn lesson_text(data: &Value) -> Vec<&'static str> {
    lesson_options(data).map(|(_, _, body)| body).collect()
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
            let receipt = match latest.filter(|r| r["data"] == data) {
                Some(prior) => prior,
                None => self.events.append(EVENT, data, About::default())?.to_json(),
            };
            // Same transaction as the explicit terminal review: a crash cannot leave a newly
            // recorded closeout without its lesson, and a replay cannot duplicate it. Older
            // receipts receive a lesson only when the owner re-records the exact review.
            let expected = retrospective_data(&receipt)?;
            if self.retrospective_for(&receipt, &expected)?.is_none() {
                self.events.append(LESSON_EVENT, expected, About::default())?;
            }
            Ok(receipt)
        })
    }

    fn retrospective_for(&self, receipt: &Value, expected: &Value) -> Res<Option<Value>> {
        // Source identity matters even if two projects happen to have identical counts.
        let Some(r) = self.row("SELECT id,at,data FROM events WHERE type=? AND CASE WHEN json_valid(data) THEN json_extract(data,'$.closeoutId') END=? ORDER BY id DESC LIMIT 1", &[LESSON_EVENT.into(), receipt["id"].clone()])? else { return Ok(None) };
        let Some(raw) = r["data"].as_str() else { fail!("The recorded retrospective could not be read."); };
        let data: Value = serde_json::from_str(raw)?;
        events::check(LESSON_EVENT, &data)?;
        if data != *expected { fail!("The recorded retrospective does not match its closeout evidence."); }
        Ok(Some(json!({ "id": r["id"], "at": r["at"], "data": data })))
    }

    /// A lesson is available only for this project's latest closeout, paired to its original
    /// immutable observation. Reading does not create anything or introduce instructions.
    pub fn latest_project_retrospective(&self, project: &str) -> Res<Option<Value>> {
        let Some(receipt) = self.latest_project_closeout(project)? else { return Ok(None) };
        let expected = retrospective_data(&receipt)?;
        self.retrospective_for(&receipt, &expected)
    }

    /// Resolve the exact historical source of a promoted procedure, not the newest closeout.
    pub(crate) fn verified_lesson_source(&self, project: &str, link: &Value) -> Res<(&'static str, &'static str)> {
        self.project(project)?;
        let Some(r) = self.row("SELECT id,at,data FROM events WHERE type=? AND id=?", &[EVENT.into(), link["closeoutId"].clone()])? else { fail!("The lesson's original closeout is no longer retained."); };
        let Some(raw) = r["data"].as_str() else { fail!("The original closeout is unreadable."); };
        let data: Value = serde_json::from_str(raw)?;
        events::check(EVENT, &data)?;
        if data["projectId"] != project || data["evidence"] != link["evidence"] || data["format"] != FORMAT { fail!("The original closeout does not match the promotion."); }
        let receipt = json!({ "id": r["id"], "at": r["at"], "data": data });
        let expected = retrospective_data(&receipt)?;
        let Some(retro) = self.retrospective_for(&receipt, &expected)? else { fail!("The original retrospective is no longer retained."); };
        if retro["id"] != link["retrospectiveId"] { fail!("The original retrospective does not match the promotion."); }
        let Some((_, title, body)) = lesson_options(&retro["data"]).find(|(code, _, _)| link["code"].as_str() == Some(*code)) else { fail!("That procedure is not evidenced by the original retrospective."); };
        Ok((title, body))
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
