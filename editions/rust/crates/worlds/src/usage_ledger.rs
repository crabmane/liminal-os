//! usage_ledger.gd: how many requests were made of each provider on a UTC date, the tokens the
//! providers reported, and a daily limit for each. Seven dates are kept. No request is made here, and
//! nothing says what it cost.
use crate::{gd, gd::whole as number, profile::Profile};
use liminal_base::{fail, json, Fail, Map, Res, Value};

/// The providers with the limit of a profile that has none saved.
pub const DEFAULTS: [(&str, i64); 5] = [("ollama", 50), ("claude", 10), ("openai", 10), ("lmstudio", 10), ("magnitude", 10)];
pub const MAX_LIMIT: i64 = 100;
pub const DAYS: usize = 7;
pub const UNREADABLE: &str = "The saved usage record uses a format this build cannot read. Nothing was changed and no new request will start.";
const KEYS: [&str; 4] = ["attempts", "reported", "input", "output"];

pub fn is_provider(id: &str) -> bool { DEFAULTS.iter().any(|d| d.0 == id) }
fn count(v: Option<&Value>, upper: i64) -> i64 { number(v, 0, upper).unwrap_or(0) }
fn tokens(v: Option<&Value>) -> i64 { count(v, 1_000_000_000) }
/// Attempts, reported attempts, input and output tokens.
fn record(v: Option<&Value>) -> [i64; 4] {
    let get = |k: &str| v.and_then(|v| v.get(k));
    let attempts = count(get("attempts"), MAX_LIMIT);
    [attempts, tokens(get("reported")).min(attempts), tokens(get("input")), tokens(get("output"))]
}
fn told(r: [i64; 4]) -> Map<String, Value> { KEYS.iter().zip(r).map(|(k, n)| (k.to_string(), json!(n))).collect() }
fn part(p: &Profile, key: &str) -> Map<String, Value> { p.section("model_usage").get(key).map_or_else(Map::new, |v| gd::map(v).clone()) }

/// Limits or attempts that are missing or in another shape. An empty record is a new profile.
pub fn unreadable(p: &Profile) -> bool {
    let saved = p.section("model_usage");
    !saved.is_empty() && ["caps", "days"].iter().any(|k| !saved.get(*k).is_some_and(Value::is_object))
}
/// Whether the totals leave nothing out: every saved date, provider and count can be read as it stands.
pub fn whole(p: &Profile) -> bool {
    let days = part(p, "days");
    !unreadable(p) && days.len() <= DAYS && days.iter().all(|(day, cells)| calendar_day(day) && cells.as_object().is_some_and(|c| c.iter().all(|(provider, row)| {
        is_provider(provider) && row.as_object().is_some_and(|r| r.len() == KEYS.len()) && KEYS.iter().zip(record(Some(row))).all(|(k, n)| row.get(*k).and_then(Value::as_f64) == Some(n as f64))
    })))
}
pub fn limit(p: &Profile, provider: &str) -> i64 {
    let Some((_, default)) = DEFAULTS.iter().find(|d| d.0 == provider).filter(|_| !unreadable(p)) else { return 0 };
    part(p, "caps").get(provider).map_or(*default, |v| count(Some(v), MAX_LIMIT))
}
pub fn set_limit(p: &mut Profile, provider: &str, capacity: i64) -> Res<()> {
    if !is_provider(provider) || !(0..=MAX_LIMIT).contains(&capacity) { fail!("Choose a supported provider and a limit from 0 to 100."); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let mut caps = part(p, "caps");
    caps.insert(provider.into(), json!(capacity));
    let days = part(p, "days");
    save(p, caps, days)
}
/// One date, with the limits as they are now.
pub fn snapshot(p: &Profile, day: &str) -> Value {
    let days = part(p, "days");
    let rows: Map<String, Value> = DEFAULTS.iter().map(|(id, _)| {
        let mut row = told(record(days.get(day).and_then(|c| c.get(*id))));
        row.insert("limit".into(), json!(limit(p, id)));
        (id.to_string(), Value::Object(row))
    }).collect();
    json!({"utc_day": day, "providers": rows})
}
/// The totals of the dates that are kept. They are no invoice and name no department.
pub fn retained_report(p: &Profile) -> Value {
    let ledger = part(p, "days");
    let mut dates: Vec<&String> = ledger.iter().filter(|(k, v)| calendar_day(k) && v.is_object()).map(|(k, _)| k).collect();
    dates.sort();
    let dates = &dates[dates.len().saturating_sub(DAYS)..];
    let mut totals = DEFAULTS.map(|d| (d.0, [0; 4]));
    let rows: Vec<Value> = dates.iter().map(|day| {
        let cells: Map<String, Value> = totals.iter_mut().map(|(id, sum)| {
            let r = record(ledger[*day].get(*id));
            for (s, n) in sum.iter_mut().zip(r) { *s += n; }
            (id.to_string(), Value::Object(told(r)))
        }).collect();
        json!({"utc_day": day, "providers": cells})
    }).collect();
    json!({"days": rows, "providers": totals.into_iter().map(|(id, r)| (id.to_string(), Value::Object(told(r)))).collect::<Map<_, _>>(), "cost_available": false, "scope": "whole local profile; no department attribution"})
}
/// A date of the calendar as year-month-day.
pub fn calendar_day(day: &str) -> bool {
    let b = day.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || [0, 1, 2, 3, 5, 6, 8, 9].iter().any(|i| !b[*i].is_ascii_digit()) { return false; }
    let n = |r: std::ops::Range<usize>| day[r].parse::<u32>().unwrap_or(0);
    let (year, month, date) = (n(0..4), n(5..7), n(8..10));
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month { 2 => if leap { 29 } else { 28 }, 4 | 6 | 9 | 11 => 30, 1..=12 => 31, _ => 0 };
    year >= 1 && (1..=days).contains(&date)
}
/// Counts one request before it is made, or says why none may start.
pub fn reserve(p: &mut Profile, provider: &str, day: &str) -> Res<()> {
    if !is_provider(provider) || gd::len(day) != 10 { fail!("Invalid usage reservation."); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let mut days = part(p, "days");
    let mut r = record(days.get(day).and_then(|c| c.get(provider)));
    if r[0] >= limit(p, provider) { fail!("This provider’s daily request limit has been reached (UTC)."); }
    r[0] += 1;
    put(&mut days, day, provider, r);
    let mut dates: Vec<String> = days.keys().cloned().collect();
    dates.sort();
    for old in &dates[..dates.len().saturating_sub(DAYS)] { days.shift_remove(old); }
    if !days.contains_key(day) { fail!("The system date is behind the retained usage ledger. Correct the device clock first."); }
    let caps = part(p, "caps");
    save(p, caps, days)
}
/// What a provider said of a counted request. An empty report leaves it without one.
pub fn report(p: &mut Profile, provider: &str, day: &str, counts: &Value) -> Res<()> {
    if gd::map(counts).is_empty() { return Ok(()); }
    if !is_provider(provider) || counts.get("input").is_none() || counts.get("output").is_none() { fail!("Invalid usage response."); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let mut days = part(p, "days");
    let mut r = record(days.get(day).and_then(|c| c.get(provider)));
    if r[1] >= r[0] { fail!("No outstanding usage reservation."); }
    r[1] += 1;
    r[2] += tokens(counts.get("input"));
    r[3] += tokens(counts.get("output"));
    put(&mut days, day, provider, r);
    let caps = part(p, "caps");
    save(p, caps, days)
}
fn put(days: &mut Map<String, Value>, day: &str, provider: &str, r: [i64; 4]) {
    let mut cells = days.get(day).map_or_else(Map::new, |c| gd::map(c).clone());
    cells.insert(provider.into(), Value::Object(told(r)));
    days.insert(day.into(), Value::Object(cells));
}
fn save(p: &mut Profile, caps: Map<String, Value>, days: Map<String, Value>) -> Res<()> { p.set_value("model_usage", "", json!({"caps": caps, "days": days})).map_err(|_| Fail::new("Could not save usage. No new request will start.")) }
