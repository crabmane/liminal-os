//! core_snapshot.gd (3D): a task summary or a task trace that a runtime wrote, `version` 1, read from a
//! file somebody chose. It holds numbers and states and no names. Anything else is refused whole. It is
//! a picture of a moment and says so; nothing is counted that the report did not say, and nothing is
//! kept. Asking a running desktop for one over 127.0.0.1 (in archive.gd) is left out.
use crate::{gd, gd::text, scoped_text as files};
use liminal_base::{fail, Fail, Res, Value};

pub const LIMIT: usize = 4096;
pub const STATES: [&str; 7] = ["queued", "running", "waiting", "done", "failed", "cancelled", "other"];
pub const REFUSED: &str = "Not a supported LIMINAL CORE report (version 1).";
const TOO_LARGE: &str = "Report exceeds 4 KiB.";

pub fn read_file(path: &str) -> Res<Value> {
    if !files::absolute(path) || files::file_name(path).starts_with('.') || files::extension(path) != "json" { fail!("Choose a non-hidden local JSON report."); }
    if !std::fs::symlink_metadata(path).is_ok_and(|m| m.is_file()) { fail!("Choose the report itself, not a link or folder."); }
    from_bytes(&files::bytes(path, LIMIT, TOO_LARGE).map_err(|e| if e.0 == TOO_LARGE { e } else { Fail::new("Could not open report.") })?)
}
pub fn from_bytes(bytes: &[u8]) -> Res<Value> {
    if bytes.len() > LIMIT { fail!("{TOO_LARGE}"); }
    let data = gd::utf8(bytes).filter(|t| !t.contains('\0')).and_then(gd::parse);
    match data { Some(v) if valid(&v) => Ok(v), _ => fail!("{REFUSED}") }
}
fn state(v: &Value) -> bool { v.as_str().is_some_and(|s| STATES.contains(&s)) }
fn valid(v: &Value) -> bool {
    let only = |v: &Value, keys: &[&str]| gd::map(v).len() == keys.len() && keys.iter().all(|k| gd::map(v).contains_key(*k));
    if v.get("version").and_then(Value::as_f64) != Some(1.0) || !["electron", "godot"].contains(&text(v, "edition")) { return false; }
    let Some(available) = v.get("available").and_then(Value::as_bool) else { return false };
    match text(v, "operation") {
        "core_summary" if only(v, &["version", "operation", "edition", "available", "dispatch_paused", "tasks"]) => {
            if !available { return v["dispatch_paused"].is_null() && v["tasks"].is_null(); }
            let whole = |n: &Value| n.as_f64().is_some_and(|n| (0.0..=1e9).contains(&n) && n.fract() == 0.0);
            v["dispatch_paused"].is_boolean() && only(&v["tasks"], &STATES) && gd::map(&v["tasks"]).values().all(whole)
        }
        "task_trace" if only(v, &["version", "operation", "edition", "available", "state", "recent"]) => {
            let Some(recent) = v["recent"].as_array().filter(|r| r.len() <= 16) else { return false };
            if available { state(&v["state"]) && recent.iter().all(state) } else { v["state"].is_null() && recent.is_empty() }
        }
        _ => false,
    }
}
/// What a report says, in words. `observed` is when it was asked for, empty for a file.
pub fn describe(report: &Value, observed: &str) -> String {
    let source = if report["edition"] == "electron" { "Electron" } else { "Godot 2D" };
    let head = if observed.is_empty() { format!("{source} • imported snapshot (not live)") } else { format!("{source} • retrieved at {observed} (manual refresh)") };
    if report["available"] != true { return head + "\nSource reported unavailable. No counts or states inferred."; }
    if report["operation"] == "core_summary" {
        let n = |k: &str| gd::int(&report["tasks"][k]);
        return format!("{head}\n{}\nQueued {} · Running {} · Waiting {}\nDone {} · Failed {} · Cancelled {} · Other {}", if report["dispatch_paused"] == true { "Dispatch was paused." } else { "Dispatch was not paused." },
            n("queued"), n("running"), n("waiting"), n("done"), n("failed"), n("cancelled"), n("other"));
    }
    let recent: Vec<&str> = report["recent"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    format!("{head}\nTask state at capture: {}\nRecent: {}", text(report, "state"), if recent.is_empty() { "No recorded transitions.".into() } else { recent.join(" → ") })
}
