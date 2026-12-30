//! poolnet.gd: focus sessions by the device's clock, the quiet room's desk and the ventilation volume.
//! `now` is Unix time in whole seconds, or nothing when the clock cannot be read.
use crate::{gd, gd::whole, profile::Profile};
use liminal_base::{fail, json, Fail, Res, Value};

pub const MINUTES: (i64, i64) = (1, 180);
pub const HISTORY_LIMIT: usize = 30;
/// The end of the year 9999.
pub const MAX_TIMESTAMP: i64 = 253402300799;
pub const UNREADABLE: &str = "The saved POOLNET sessions use a format this build cannot read. None of them is shown, and nothing will be saved over them.";
pub const VOLUME_UNREADABLE: &str = "The saved ventilation volume uses a format this build cannot read. It is shown as muted, and nothing will be saved over it.";
pub const DRAFT_LIMIT: usize = 8000;
pub const MAX_LEVEL: i64 = 100;
const NO_CLOCK: &str = "The device clock is unavailable.";
const BAD_DESK: &str = "The quiet room data is invalid. It was not changed.";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Session { pub started: i64, pub seconds: i64 }
/// A session that is over: its elapsed seconds, all of them once it was completed.
pub type Past = (Session, i64);

fn session(row: &Value) -> Option<Session> {
    let seconds = whole(row.get("duration_seconds"), MINUTES.0 * 60, MINUTES.1 * 60).filter(|s| s % 60 == 0)?;
    Some(Session { seconds, started: whole(row.get("started_at"), 0, MAX_TIMESTAMP - seconds)? })
}
fn past(row: &Value) -> Option<Past> {
    let s = session(row).filter(|_| gd::map(row).len() == 5)?;
    let ended = whole(row.get("ended_at"), s.started, s.started + s.seconds)?;
    let elapsed = whole(row.get("elapsed_seconds"), 0, s.seconds).filter(|e| *e == ended - s.started)?;
    (row.get("outcome")? == outcome(&s, elapsed)).then_some((s, elapsed))
}
fn outcome(s: &Session, elapsed: i64) -> &'static str { if elapsed == s.seconds { "completed" } else { "stopped" } }
/// A session as it is saved.
pub fn told(&(s, elapsed): &Past) -> Value { json!({"started_at": s.started, "duration_seconds": s.seconds, "ended_at": s.started + elapsed, "elapsed_seconds": elapsed, "outcome": outcome(&s, elapsed)}) }

fn read(p: &Profile) -> Res<(Option<Session>, Vec<Past>)> {
    let Some(raw) = p.state.get("poolnet") else { return Ok((None, vec![])) };
    let found = || {
        let raw = raw.as_object()?;
        if raw.is_empty() { return Some((None, vec![])); }
        // A field this build does not keep would be dropped by the next save.
        if whole(raw.get("version"), 1, 1).is_none() || raw.keys().any(|k| !matches!(k.as_str(), "version" | "active" | "history")) { return None; }
        let (active, rows) = (raw.get("active")?.as_object()?, raw.get("history")?.as_array().filter(|r| r.len() <= HISTORY_LIMIT)?);
        let now = if active.is_empty() { None } else { Some(session(&raw["active"]).filter(|_| active.len() == 2)?) };
        Some((now, rows.iter().map(past).collect::<Option<_>>()?))
    };
    found().ok_or(Fail::new("The saved POOLNET data is invalid. It was not modified."))
}
fn save(p: &mut Profile, active: Option<Session>, rows: &[Past]) -> Res<()> {
    let active = active.map_or(json!({}), |s| json!({"started_at": s.started, "duration_seconds": s.seconds}));
    p.set_value("poolnet", "", json!({"version": 1, "active": active, "history": rows.iter().map(told).collect::<Vec<_>>()})).map_err(|_| Fail::new("Could not save the POOLNET focus session."))
}
fn clock(now: Option<i64>) -> Option<i64> { now.filter(|n| (0..=MAX_TIMESTAMP).contains(n)) }

/// Saved sessions this build cannot read whole. No sessions yet is readable.
pub fn unreadable(p: &Profile) -> bool { read(p).is_err() }
/// The session that runs and its elapsed seconds.
pub fn current(p: &Profile, now: Option<i64>) -> Option<Past> {
    let s = read(p).ok()?.0?;
    Some((s, (clock(now).unwrap_or(-1) - s.started).clamp(0, s.seconds)))
}
pub fn history(p: &Profile) -> Vec<Past> { read(p).map_or(vec![], |r| r.1) }
pub fn start(p: &mut Profile, minutes: i64, now: Option<i64>) -> Res<()> {
    let (active, rows) = read(p)?;
    if active.is_some() { fail!("Finish or stop the current focus session first."); }
    if minutes < MINUTES.0 || minutes > MINUTES.1 { fail!("Choose between 1 and 180 minutes."); }
    let Some(now) = clock(now).filter(|n| n + minutes * 60 <= MAX_TIMESTAMP) else { fail!("{NO_CLOCK}") };
    save(p, Some(Session { started: now, seconds: minutes * 60 }), &rows)
}
pub fn stop(p: &mut Profile, now: Option<i64>) -> Res<()> { finish(p, now, false) }
/// A session ends at its deadline, however late somebody says so.
pub fn complete(p: &mut Profile, now: Option<i64>) -> Res<()> { finish(p, now, true) }
fn finish(p: &mut Profile, now: Option<i64>, completing: bool) -> Res<()> {
    let (active, mut rows) = read(p)?;
    let s = active.ok_or(Fail::new("There is no active focus session."))?;
    let Some(now) = clock(now) else { fail!("{NO_CLOCK}") };
    if now < s.started { fail!("The device clock is earlier than the session start. Correct it before closing the session."); }
    let due = now >= s.started + s.seconds;
    if completing && !due { fail!("This session is not due yet."); }
    if !completing && due { fail!("This session is due. Mark it complete instead."); }
    rows.insert(0, (s, if completing { s.seconds } else { now - s.started }));
    rows.truncate(HISTORY_LIMIT);
    save(p, None, &rows)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Desk { pub draft: String, pub minutes: i64, pub show_history: bool, pub revision: String }
pub fn desk(p: &Profile) -> Res<Desk> {
    let none = json!({});
    let Some(raw) = p.state.get("poolnet_desk").unwrap_or(&none).as_object() else { fail!("The quiet room data could not be read.") };
    if raw.keys().any(|k| !matches!(k.as_str(), "draft" | "minutes" | "show_history")) { fail!("{BAD_DESK}"); }
    let draft = raw.get("draft").map_or(Some(""), Value::as_str).filter(|d| d.len() <= DRAFT_LIMIT);
    let minutes = raw.get("minutes").map_or(Some(25), |v| whole(Some(v), MINUTES.0, MINUTES.1));
    let (Some(draft), Some(minutes), Some(show_history)) = (draft, minutes, raw.get("show_history").map_or(Some(true), Value::as_bool)) else { fail!("{BAD_DESK}") };
    Ok(Desk { draft: draft.into(), minutes, show_history, revision: gd::sha256(&gd::stringify(&json!([draft, minutes, show_history]), "")) })
}
pub fn save_desk(p: &mut Profile, draft: &str, minutes: i64, show_history: bool, revision: &str) -> Res<()> {
    if desk(p)?.revision != revision { fail!("The quiet room changed. Reopen it before saving."); }
    if draft.len() > DRAFT_LIMIT || minutes < MINUTES.0 || minutes > MINUTES.1 { fail!("Use 1–180 minutes and a draft of up to 8,000 UTF-8 bytes."); }
    p.set_value("poolnet_desk", "", json!({"draft": draft, "minutes": minutes, "show_history": show_history})).map_err(|_| Fail::new("Could not save the quiet room."))
}

/// A saved volume this build cannot read whole. No saved volume is readable.
pub fn volume_unreadable(p: &Profile) -> bool {
    let raw = p.section("poolnet_audio");
    !raw.is_empty() && (raw.len() != 1 || whole(raw.get("level"), 0, MAX_LEVEL).is_none())
}
pub fn volume(p: &Profile) -> i64 {
    if !p.state.get("poolnet_audio").is_some_and(Value::is_object) { return 0; }
    p.section("poolnet_audio").get("level").map_or(if volume_unreadable(p) { 0 } else { 30 }, |v| if volume_unreadable(p) { 0 } else { gd::int(v) })
}
pub fn save_volume(p: &mut Profile, level: i64) -> Res<()> {
    if volume_unreadable(p) { fail!("{VOLUME_UNREADABLE}"); }
    if !(0..=MAX_LEVEL).contains(&level) { fail!("Choose a sound level between 0 and 100."); }
    p.set_value("poolnet_audio", "", json!({"level": level})).map_err(|_| Fail::new("Could not save the sound level."))
}
