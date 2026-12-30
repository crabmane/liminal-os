//! guide_night.gd: Night Shift for the sample guide checks, the desktop's night shift of shift.js. What
//! differs from the desktop: it runs only while the app is open, a night more than fifteen minutes late is
//! missed and not made up for, at most twelve wait and twelve ended ones are kept, and twelve kept checks
//! leave a night "full". Times are the seconds of the clock on the wall, as if it stood in UTC.
use crate::{gd, gd::text, guide_check as checks, profile::Profile, workbench::Workbench};
use liminal_base::{fail, json, Fail, Res, Value};

pub const SECTION: &str = "guide_nights";
const UNREADABLE: &str = "The saved Night Shifts could not be read. They are left as they are, and none will run.";
const DAY: i64 = 86400;
const WINDOW: i64 = 900;
const NIGHTS: i64 = 7;
const WAITING: usize = 12;
const KEPT: usize = 12;
/// How a night can stand, and why it did not run.
pub const REASONS: [(&str, &str); 6] = [("queued", ""), ("finished", ""), ("cancelled", "Cancelled before dispatch."), ("missed", "The dispatch window closed."), ("blocked", "The approved sample is unavailable or changed."), ("full", "Twelve checks were already kept.")];

/// What an approval stands for. Another build with other samples does not run it.
pub fn digest(sample: &str) -> String { gd::sha256(&(checks::readme(sample) + &gd::stringify(&Value::Object(checks::guides(sample)), ""))) }
fn queued(row: &Value) -> bool { row["state"] == "queued" }
fn when(row: &Value) -> (i64, i64) { (gd::int(&row["due"]), gd::int(&row["id"])) }

/// The ones that wait, the soonest first, and the ended ones, the newest first.
pub fn view(p: &Profile) -> Res<(Vec<Value>, Vec<Value>)> {
    let (mut waiting, mut ended): (Vec<Value>, Vec<Value>) = rows(p).ok_or(Fail::new(UNREADABLE))?.1.into_iter().partition(queued);
    waiting.sort_by_key(when);
    ended.reverse();
    Ok((waiting, ended))
}
/// One approval for one check at a local time, or for the same check on two to seven nights in a row.
/// Asking again for exactly what is already there changes nothing.
pub fn schedule(p: &mut Profile, w: &Workbench, sample: &str, due: i64, nights: i64, time: i64) -> Res<i64> {
    let (last, mut shifts) = rows(p).ok_or(Fail::new(UNREADABLE))?;
    if !checks::is_sample(sample) { fail!("Choose one of the samples."); }
    if w.paused() { fail!("Dispatch is paused. Resume it on the task board first."); }
    if due < time + 5 || due > time + NIGHTS * DAY { fail!("Choose a start 5 seconds to 7 days from now."); }
    if !(1..=NIGHTS).contains(&nights) { fail!("Choose 1 to 7 nights."); }
    if due + (nights - 1) * DAY > time + NIGHTS * DAY { fail!("A nightly series must end within 7 days. Choose fewer nights or an earlier start."); }
    let taken: Vec<&Value> = (0..nights).filter_map(|n| shifts.iter().find(|r| r["sample"] == sample && r["due"] == due + n * DAY && (r["state"] == "queued" || r["state"] == "finished"))).collect();
    if let Some(first) = taken.first() {
        if nights == 1 { return Ok(gd::int(&first["id"])); }
        let series = &first["series"];
        if taken.len() as i64 == nights && series["of"] == nights && taken.iter().all(|r| r["series"]["id"] == series["id"]) { return Ok(gd::int(&series["id"])); }
        fail!("A Night Shift is already queued for one of those nights. Cancel it or choose another time.");
    }
    if shifts.iter().filter(|r| queued(r)).count() as i64 + nights > WAITING as i64 { fail!("Night Shift is limited to {WAITING} queued jobs."); }
    let id = last + 1;
    for n in 0..nights {
        let series = if nights > 1 { json!({"id": id, "night": n + 1, "of": nights}) } else { Value::Null };
        shifts.push(json!({"id": id + n, "sample": sample, "digest": digest(sample), "due": due + n * DAY, "state": "queued", "check": null, "series": series}));
    }
    if save(p, last + nights, shifts, None) { Ok(id) } else { fail!("Could not save the Night Shift.") }
}
/// Cancels one that still waits. The answer is how many there were to cancel.
pub fn cancel(p: &mut Profile, id: i64) -> Res<usize> { cancelled(p, |r| r["id"] == id) }
/// Cancels every night of a series that has not run yet.
pub fn cancel_series(p: &mut Profile, id: i64) -> Res<usize> { cancelled(p, |r| r["series"]["id"] == id) }
fn cancelled(p: &mut Profile, meant: impl Fn(&Value) -> bool) -> Res<usize> {
    let (last, mut shifts) = rows(p).ok_or(Fail::new(UNREADABLE))?;
    let mut n = 0;
    for row in shifts.iter_mut().filter(|r| queued(r) && meant(r)) { row["state"] = json!("cancelled"); n += 1; }
    if n == 0 || save(p, last, shifts, None) { Ok(n) } else { fail!("Could not save the Night Shifts.") }
}
/// Once a second: marks what was missed and runs at most one check that is due. The answer is what there
/// is to say of it, or nothing when nothing happened.
pub fn tick(p: &mut Profile, w: &Workbench, time: i64) -> Res<Option<String>> {
    if p.read_only || !p.state.contains_key(SECTION) { return Ok(None); }
    let Some((last, mut shifts)) = rows(p) else { return Ok(None) };
    let mut said = vec![];
    for row in shifts.iter_mut().filter(|r| queued(r) && when(r).0 + WINDOW <= time) { row["state"] = json!("missed"); said.push(format!("Night Shift {} was missed.", row["id"])); }
    let mut made = None;
    if !w.paused() { if let Some(row) = shifts.iter_mut().filter(|r| queued(r) && when(r).0 <= time).min_by_key(|r| when(r)) {
        let sample = text(row, "sample").to_owned();
        if row["digest"] != digest(&sample) { row["state"] = json!("blocked"); said.push(format!("Night Shift {} was blocked.", row["id"])); }
        else { match checks::another(p, &sample, None) {
            Ok((check, whole)) => { row["state"] = json!("finished"); row["check"] = json!(check); said.push(format!("Night Shift {} ran as check {check}. Nothing was changed.", row["id"])); made = Some(whole); }
            Err(e) if e.0 == checks::FULL => { row["state"] = json!("full"); said.push(format!("Night Shift {} did not run: {}", row["id"], REASONS[5].1)); }
            Err(_) => {}
        } }
    } }
    if said.is_empty() { return Ok(None); }
    if save(p, last, shifts, made) { Ok(Some(said.join(" "))) } else { fail!("Could not save what Night Shift did.") }
}
/// This part of the profile without its ended nights, which name saved checks; nothing where there is none.
pub fn cleared(p: &Profile) -> Vec<(&'static str, Value)> {
    match rows(p).filter(|_| p.state.contains_key(SECTION)) { Some((last, shifts)) => vec![(SECTION, json!({"last": last, "shifts": shifts.into_iter().filter(queued).collect::<Vec<_>>()}))], None => vec![] }
}
fn save(p: &mut Profile, last: i64, shifts: Vec<Value>, made: Option<Value>) -> bool {
    let mut drop = shifts.iter().filter(|r| !queued(r)).count().saturating_sub(KEPT);
    let kept: Vec<Value> = shifts.into_iter().filter(|r| { let out = !queued(r) && drop > 0; if out { drop -= 1; } !out }).collect();
    let mut sections = vec![(SECTION, json!({"last": last, "shifts": kept}))];
    if let Some(made) = made { sections.push((checks::SECTION, made)); }
    p.set_values(sections).is_ok()
}
/// 64 hexadecimal digits; the engine takes a sign for the first of them.
pub fn is_digest(v: Option<&Value>) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| s.len() == 64 && s.strip_prefix(['+', '-']).unwrap_or(s).bytes().all(|b| b.is_ascii_hexdigit()))
}
/// The last number given and a checked copy of the nights, oldest first, or nothing when they cannot be read.
fn rows(p: &Profile) -> Option<(i64, Vec<Value>)> {
    let Some(raw) = p.state.get(SECTION) else { return Some((0, vec![])) };
    let saved = raw.get("shifts")?.as_array()?;
    if gd::map(raw).len() != 2 || saved.len() > WAITING + KEPT { return None; }
    let last = gd::whole(raw.get("last"), 0, 1_000_000_000)?;
    let mut rows: Vec<Value> = vec![];
    for s in saved {
        let (check, series) = (s.get("check")?, s.get("series")?);
        let id = gd::whole(s.get("id"), rows.last().map_or(0, |r| gd::int(&r["id"])) + 1, last)?;
        let due = gd::whole(s.get("due"), 0, 253_402_300_799)?;
        let (sample, state) = (text(s, "sample"), text(s, "state"));
        if gd::map(s).len() != 7 || !checks::is_sample(sample) || !REASONS.iter().any(|r| r.0 == state) || !is_digest(s.get("digest")) { return None; }
        let mut row = json!({"id": id, "sample": sample, "digest": s["digest"], "due": due, "state": state, "check": null, "series": null});
        if !check.is_null() || state == "finished" {
            if state != "finished" { return None; }
            row["check"] = json!(gd::whole(Some(check), 1, checks::LIMIT as i64)?);
        }
        if !series.is_null() {
            let of = gd::whole(series.get("of"), 2, NIGHTS)?;
            let night = gd::whole(series.get("night"), 1, of)?;
            if gd::map(series).len() != 3 || gd::whole(series.get("id"), 1, last)? != id - night + 1 { return None; }
            row["series"] = json!({"id": id - night + 1, "night": night, "of": of});
        }
        rows.push(row);
    }
    (rows.iter().filter(|r| queued(r)).count() <= WAITING).then_some((last, rows))
}
