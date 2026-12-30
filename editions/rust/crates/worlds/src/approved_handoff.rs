//! approved_handoff.gd: one saved approval for a worker without a window, good for ten minutes and used
//! up before any request. It is local profile data and no proof of who somebody is. This edition reads
//! one and never carries it out.
use crate::{gd, gd::text, reply_wait};
use liminal_base::{json, Value};

pub const TTL_SECONDS: f64 = 600.0;
pub const MAX_PROMPT: usize = 2400;
pub const DELAYS: [i64; 4] = [0, 60, 120, 300];

/// `request` holds the provider, the model, the prompt and their fingerprint. A longer reply limit is its
/// own record version, so a build that knows only version 2 refuses it whole.
pub fn build(id: i64, request: &Value, task_proof: &str, now: f64, delay: i64, wait: i64) -> Value {
    let mut row = json!({"version": 2, "id": id, "provider": request["provider"], "model": request["model"], "prompt": request["prompt"],
        "task_proof": task_proof, "request_proof": request["fingerprint"], "at": now, "not_before": now + delay as f64, "expires": now + TTL_SECONDS});
    if wait != reply_wait::DEFAULT { row["version"] = json!(4); row["wait"] = json!(wait); }
    row
}
pub fn build_fixture(id: i64, task_proof: &str, now: f64) -> Value { json!({"version": 3, "id": id, "task_proof": task_proof, "at": now, "expires": now + TTL_SECONDS}) }
/// Seconds the worker's one request may wait for its reply.
pub fn reply_wait(row: &Value) -> i64 { row.get("wait").map_or(reply_wait::DEFAULT, gd::int) }
pub fn not_before(row: &Value) -> f64 { row.get("not_before").or_else(|| row.get("at")).and_then(Value::as_f64).unwrap_or(0.0) }
pub fn validate(row: &Value, now: f64) -> bool { checked(row, now).is_some() }
fn checked(row: &Value, now: f64) -> Option<()> {
    let yes = |ok: bool| ok.then_some(());
    let number = |k: &str| row.get(k).and_then(Value::as_f64).filter(|f| f.is_finite());
    let version = number("version")? as i64;
    yes(row["version"].as_f64() == Some(version as f64) && [(1, 9), (2, 10), (3, 5), (4, 11)].contains(&(version, gd::map(row).len())))?;
    let (at, expires) = (number("at")?, number("expires")?);
    if version == 2 || version == 4 { number("not_before")?; }
    gd::whole(row.get("id"), 1, 64)?;
    yes(now.is_finite() && at >= 0.0 && now >= at && now < expires && (expires - at - TTL_SECONDS).abs() <= 0.01)?;
    let delay = not_before(row) - at;
    yes(DELAYS.iter().any(|d| *d as f64 == delay) && not_before(row) < expires)?;
    if version == 4 { yes(reply_wait::allowed(row.get("wait")) && reply_wait(row) != reply_wait::DEFAULT)?; }
    // The engine's `$` also stands before a line break at the end.
    let proof = |k: &str| { let s = text(row, k); let s = s.strip_suffix('\n').unwrap_or(s); s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) };
    if version == 3 { return yes(proof("task_proof")); }
    yes(["provider", "model", "prompt"].iter().all(|k| !text(row, k).is_empty()) && ["ollama", "claude", "openai"].contains(&text(row, "provider"))
        && gd::len(text(row, "model")) <= 80 && gd::len(text(row, "prompt")) <= MAX_PROMPT && proof("task_proof") && proof("request_proof"))
}
