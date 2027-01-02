//! Health findings (src/core/health.js). Pure: what the probes read goes in, findings in plain words
//! come out. A probe that failed or was not run is "not checked", never healthy. No line may name a
//! path, a world or a task. Not here: the probes themselves, which belong to whoever holds the stores.
use crate::display::to_number;
use crate::hold::hold_of;
use liminal_base::{js, json, Value};

pub const STATES: [&str; 4] = ["good", "attention", "bad", "not-checked"];
pub const LABELS: [(&str, &str); 12] = [("databases", "Databases"), ("settings", "Settings files"), ("catalogue", "World list"), ("runner", "Agent runner"), ("worker-link", "Worker link"),
    ("schedules", "Schedules"), ("failures", "Failed tasks"), ("disk", "Free disk space"), ("backup", "Backup"), ("record", "Activity record"), ("memory-growth", "Memory growth"), ("tools", "Programs")];
const MB: f64 = 1_048_576.0;
const GB: f64 = 1024.0 * MB;
const DAY: f64 = 86_400_000.0;

fn many(n: &str, one: &str) -> String { format!("{n} {one}{}", if n == "1" { "" } else { "s" }) }
fn say(v: &Value, k: &str) -> String { js::string(v.get(k)) }
fn yes(v: &Value, k: &str) -> bool { js::truthy(&v[k]) }
/// `v[k]` in arithmetic.
fn number(v: &Value, k: &str) -> f64 { v.get(k).map_or(f64::NAN, to_number) }
fn out(state: &str, line: impl Into<String>, more: Value) -> Value {
    let mut found = json!({"state": state, "line": line.into()});
    if let (Some(f), Value::Object(m)) = (found.as_object_mut(), more) { f.extend(m); }
    found
}
/// A list of names, joined as JavaScript joins one: a missing name leaves its place empty.
fn names(l: &[&Value]) -> String { js::string(Some(&l.iter().map(|p| p["name"].clone()).collect())).replace(',', ", ") }
/// Nothing when the reading is not one that this check knows.
fn rule(id: &str, v: &Value, now: f64) -> Option<Value> {
    let none = || json!({});
    if v.is_null() { return None; }
    let list = || v.as_array().filter(|l| l.iter().all(|x| !x.is_null()));
    let tell = |state: &str, line: String| Some(out(state, line, none()));
    match id {
        "databases" => {
            let list = list()?;
            let bad = list.iter().filter(|d| yes(d, "result") && d["result"] != "ok").count();
            let skipped: Vec<&Value> = list.iter().filter(|d| yes(d, "skipped")).collect();
            let detail = list.iter().map(|d| format!("{}: {}", say(d, "name"), if yes(d, "skipped") { say(d, "skipped") } else { say(d, "result") })).collect::<Vec<_>>().join("; ");
            let more = json!({"detail": detail, "repair": "rebuild-search"});
            Some(if bad > 0 { out("bad", format!("{} did not pass SQLite’s quick check.", many(&bad.to_string(), "database")), more) }
                else if list.is_empty() { out("not-checked", "No database was found to check.", none()) }
                else if let Some(first) = skipped.first() { out("not-checked", format!("{} not checked: {}.", many(&skipped.len().to_string(), "database"), say(first, "skipped")), more) }
                else { out("good", format!("{} passed SQLite’s quick check.", many(&list.len().to_string(), "database")), more) })
        }
        "settings" => {
            let list = list()?;
            let bad: Vec<&Value> = list.iter().filter(|f| f["state"] == "damaged").collect();
            if bad.is_empty() { return tell("good", format!("{} read correctly. A file not yet written uses its defaults.", many(&list.iter().filter(|f| f["state"] == "ok").count().to_string(), "settings file"))); }
            Some(out("attention", format!("Damaged: {}.", names(&bad)), if bad.iter().any(|f| yes(f, "settable")) { json!({"repair": "set-aside-settings"}) } else { none() }))
        }
        "catalogue" => tell("good", format!("{} listed.", many(&say(v, "worlds"), "world"))),
        "runner" => {
            if yes(v, "safe") { return tell("attention", "Held by safe mode until the app is restarted.".into()); }
            if !yes(v, "active") { return tell("attention", if yes(v, "owner") { format!("This world is run by another process (pid {}).", say(v, "owner")) } else { "This process does not run this world.".into() }); }
            tell("good", if yes(v, "paused") { "This process runs this world. Dispatch is stopped by the owner." } else { "This process runs this world." }.into())
        }
        "worker-link" => {
            if yes(v, "safe") { return tell("good", "Off while safe mode is on.".into()); }
            if yes(v, "listening") { return tell("good", "Wanted, and open.".into()); }
            if !yes(v, "wanted") { return tell("good", "Off by choice.".into()); }
            Some(out("attention", if yes(v, "retrying") { "Wanted, not open yet. It is being tried again." } else { "Wanted, and not open." }, json!({"repair": "reopen-link"})))
        }
        "schedules" => {
            if !yes(v, "enabled") { return tell("good", "No scheduled workflow is switched on.".into()); }
            let on = many(&say(v, "enabled"), "scheduled workflow");
            if yes(v, "elsewhere") { return tell("not-checked", format!("{on} switched on. This process does not run this world, so whether they fire is not checked.")); }
            let hold = hold_of(yes(v, "safe"), if v["stopped"].is_null() { !yes(v, "safe") && !yes(v, "dispatch") } else { yes(v, "stopped") });
            if hold.kind.is_some() { return tell("good", format!("{on} switched on, waiting. {}", hold.words)); }
            if yes(v, "late") { return tell("attention", format!("{} more than one interval late.", many(&say(v, "late"), "scheduled workflow"))); }
            tell("good", format!("{on} on time."))
        }
        "failures" => if yes(v, "count") { tell("attention", format!("{} failed in the last 24 hours.", many(&say(v, "count"), "task"))) } else { tell("good", "No task failed in the last 24 hours.".into()) },
        "disk" => {
            let free = number(v, "freeBytes");
            Some(out(if free < 500.0 * MB { "bad" } else if free < 5.0 * GB { "attention" } else { "good" }, format!("{} GB free on the disk that holds your worlds.", js::fixed(free / GB, 1)), json!({"repair": "clear-cache"})))
        }
        "backup" => {
            if yes(v, "none") { return tell("attention", "This app has no record of a backup.".into()); }
            if !yes(v, "verified") { return tell("attention", "The newest recorded backup was not verified.".into()); }
            let days = ((now - number(v, "at")) / DAY).floor().max(0.0);
            tell("good", format!("The newest verified backup is {}.", if days == 0.0 { "less than a day old".into() } else { many(&js::num_text(days), "day") + " old" }))
        }
        "record" => {
            if yes(v, "damaged") { return tell("bad", "The seal file is damaged. The Station Board can start a new seal.".into()); }
            if yes(v, "broken") { return tell("bad", "The activity record does not match its seal. See the Station Board.".into()); }
            if yes(v, "trouble") { return tell("attention", "The seal of the activity record has trouble. See the Station Board.".into()); }
            if v["checkedAt"].is_null() { return tell("not-checked", "The activity record has not been compared with its seal yet.".into()); }
            tell("good", "The activity record matches its seal.".into())
        }
        "memory-growth" => {
            let mut found = json!({"state": if v["state"] == "rising" { "attention" } else if v["state"] == "collecting" { "not-checked" } else { "good" }});
            if let Some(line) = v.get("line") { found["line"] = line.clone(); }
            Some(found)
        }
        "tools" => {
            let list = list()?;
            let missing: Vec<&Value> = list.iter().filter(|p| !yes(p, "found")).collect();
            let needed: Vec<&Value> = missing.iter().filter(|p| yes(p, "needed")).copied().collect();
            let detail = list.iter().map(|p| format!("{}: {}", say(p, "name"), if yes(p, "found") { "found" } else if yes(p, "needed") { "missing, and this world needs it" } else { "not found, nothing here needs it" })).collect::<Vec<_>>().join("; ");
            Some(if !needed.is_empty() { out("attention", format!("Missing and needed: {}.", names(&needed)), json!({"detail": detail})) }
                else { out("good", if missing.is_empty() { "Every program looked for was found.".into() } else { format!("Not found, and not needed here: {}.", names(&missing)) }, json!({"detail": detail})) })
        }
        _ => None,
    }
}
/// `probes[id]` is what that probe read, or `{failed: reason}` when it could not.
pub fn examine(probes: &Value, now: i64) -> Value {
    let checks: Vec<Value> = LABELS.iter().map(|(id, label)| {
        let found = match probes.get(id) {
            None => out("not-checked", "This check was not run.", json!({})),
            Some(read) if yes(read, "failed") => out("not-checked", format!("Not checked: {}.", say(read, "failed")), json!({})),
            Some(read) => rule(id, read, now as f64).unwrap_or_else(|| out("not-checked", "Not checked: the reading could not be understood.", json!({}))),
        };
        let mut check = json!({"id": id, "label": label});
        if let (Some(c), Value::Object(f)) = (check.as_object_mut(), found) { c.extend(f); }
        check
    }).collect();
    let overall = ["bad", "attention", "not-checked"].into_iter().find(|s| checks.iter().any(|c| c["state"] == *s)).unwrap_or("good");
    json!({"at": now, "overall": overall, "checks": checks})
}
