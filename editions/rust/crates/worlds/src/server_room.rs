//! server_room.gd: the words of the Server Room's page for numbers measured when it is opened. Nothing is
//! estimated and nothing is saved. What the machine and the engine report is measured by whoever draws
//! the page; `counted` adds what the profile holds.
use crate::{gd, gd::text, profile::Profile, usage_ledger as usage, workbench::Workbench};
use liminal_base::{json, Value};

pub const HEADING: &str = "Server Room · measured on this device, not a simulation";
/// The numbers that are saved: tasks (-1 when the board cannot be read) and the tokens of one UTC day.
pub fn counted(p: &Profile, w: &Workbench, day: &str) -> Value {
    let usage_now = usage::snapshot(p, day);
    let rows = gd::map(&usage_now["providers"]);
    let sum = |k: &str| rows.values().map(|r| gd::int(&r[k])).sum::<i64>();
    json!({"tasks": if w.unreadable { -1 } else { w.tasks().len() as i64 }, "tokens": !usage::unreadable(p), "day": day, "input": sum("input"), "output": sum("output"), "untold": sum("attempts") - sum("reported")})
}
fn mb(bytes: i64) -> i64 { (bytes as f64 / 1048576.0).round() as i64 }
/// The page's words. A number that was not given is told as such, never as a zero.
pub fn lines(v: &Value) -> Vec<String> {
    let n = |k: &str| v.get(k).map_or(-1, gd::int);
    let held = |k: &str, none: &str| if n(k) > 0 { format!("{} MB", mb(n(k))) } else { none.into() };
    let (total, free) = (n("total"), n("free"));
    vec![
        format!("Measured {} on this device.", text(v, "clock")),
        format!("This machine · {} · {} · {} processor threads", text(v, "system"), text(v, "machine"), n("threads")),
        if total > 0 && (0..=total).contains(&free) { let used = total - free; format!("Memory in use: {} of {} MB ({}%)", mb(used), mb(total), (100.0 * used as f64 / total as f64).round() as i64) } else { "Memory in use: not reported by this system.".into() },
        "Load average: not measured in this edition.".into(),
        format!("This app · open for {} min {} s · {} parts on screen or waiting", n("open") / 60, n("open") % 60, n("nodes")),
        format!("Memory the engine holds: {}", held("static", "not reported by this build.")),
        format!("Memory for pictures: {}", held("video", "not reported here.")),
        if n("tasks") >= 0 { format!("Crew tasks recorded: {}", n("tasks")) } else { "Crew tasks recorded: the saved task board cannot be read by this build.".into() },
        if v["tokens"] == true { format!("Tokens on {} (UTC): {} in · {} out{}", text(v, "day"), n("input"), n("output"), if n("untold") > 0 { format!(" · {} requests without token data", n("untold")) } else { String::new() }) } else { "Tokens: the saved usage record cannot be read by this build.".into() },
    ]
}
