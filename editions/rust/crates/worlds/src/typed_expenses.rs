//! typed_expenses.gd: costs somebody typed in from a bill. Nothing here is measured, looked up,
//! estimated or checked. Amounts are exact decimals, added up in ten-thousandths and one currency at a
//! time. `today` is the local date as year-month-day.
use crate::{afterhours::is_department, exact_text, gd, gd::{int, text, whole}, profile::Profile, usage_ledger::{calendar_day, is_provider}};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const LIMIT: usize = 200;
pub const NOTE_LIMIT: usize = 80;
pub const UNREADABLE: &str = "The saved expenses use a format this build cannot read. Nothing was changed.";
pub const COVERAGE: &str = "Typed in by the person using this app. Not measured, not checked against a bill, and not matched with the token counts. Currencies are never added together. Notes are left out.";
const FIELDS: [&str; 6] = ["date", "amount", "currency", "source", "department", "note"];
const PLACES: i64 = 10000;
const MAX_ID: i64 = 9007199254740991;
const CLOSED: &str = "This instance is read-only.";

/// The number the next one gets, and the rows with whole numbers. Nothing if a part is not as `add`
/// makes it.
fn read(p: &Profile) -> Option<(i64, Vec<Value>)> {
    let saved = p.state.get("expenses")?.as_object().filter(|s| s.len() == 2)?;
    let next = whole(saved.get("next"), 1, MAX_ID)?;
    let mut rows: Vec<Value> = vec![];
    for row in saved.get("rows")?.as_array().filter(|r| r.len() <= LIMIT)? {
        let id = whole(row.get("id"), 1, next - 1).filter(|_| gd::map(row).len() == 7)?;
        if rows.iter().any(|r| r["id"] == id) || !FIELDS.iter().all(|k| row.get(*k).is_some_and(Value::is_string)) { return None; }
        let fits = day(text(row, "date")) && code(text(row, "currency")) && source(text(row, "source")) && department(text(row, "department")) && note(text(row, "note"));
        let amount = parts(text(row, "amount")).filter(|n| *n > 0)?;
        if !fits || written(amount) != text(row, "amount") { return None; }
        let mut row = row.clone();
        row["id"] = json!(id);
        rows.push(row);
    }
    Some((next, rows))
}
/// Something saved that this build would lose or change in its next save. Nothing saved is new.
pub fn unreadable(p: &Profile) -> bool { p.state.get("expenses").is_some_and(|s| s.as_object().is_none_or(|s| !s.is_empty() && read(p).is_none())) }
/// The latest date first, and of one date the one typed last.
pub fn rows(p: &Profile) -> Vec<Value> {
    let mut l = read(p).map_or(vec![], |r| r.1);
    l.sort_by(|a, b| text(b, "date").cmp(text(a, "date")).then(int(&b["id"]).cmp(&int(&a["id"]))));
    l
}
#[allow(clippy::too_many_arguments)]
pub fn add(p: &mut Profile, date: &str, amount: &str, currency: &str, from: &str, dept: &str, words: &str, today: &str) -> Res<()> {
    if !p.load_error.is_empty() { fail!("{}", p.load_error); }
    if p.read_only { fail!("{CLOSED}"); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let (date, words) = (gd::strip(date), gd::strip(words));
    // One letter for one letter, as the engine does it: ß does not become two.
    let currency: String = gd::strip(currency).chars().map(|c| { let mut up = c.to_uppercase(); match (up.next(), up.next()) { (Some(u), None) => u, _ => c } }).collect();
    if !day(date) { fail!("Write the date as year-month-day, such as 2026-12-31."); }
    if date > today { fail!("That date has not come yet. Type a cost once you have it."); }
    let Some(amount) = parts(gd::strip(amount)).filter(|n| *n > 0) else { fail!("Write the amount in digits with a point, such as 12.50. It must be more than zero, with at most seven digits before the point and four after it.") };
    if !code(&currency) { fail!("Write the currency as its three letters, such as USD."); }
    if !source(from) { fail!("Choose what the cost was for."); }
    if !department(dept) { fail!("Choose a listed department, or none."); }
    if !note(words) { fail!("A note is one line of at most {NOTE_LIMIT} characters, all of which can be seen."); }
    let (next, mut rows) = read(p).unwrap_or((1, vec![]));
    if rows.len() >= LIMIT { fail!("The list is full: {LIMIT} expenses. Remove some first. A saved report keeps only their sums."); }
    if next + 1 > MAX_ID { fail!("The list has no more numbers to give. Nothing was changed."); }
    rows.push(json!({"id": next, "date": date, "amount": written(amount), "currency": currency, "source": from, "department": dept, "note": words}));
    store(p, next + 1, rows)
}
/// Removes exactly the row that was shown.
pub fn remove(p: &mut Profile, shown: &Value) -> Res<()> {
    if p.read_only { fail!("{CLOSED}"); }
    if unreadable(p) { fail!("{UNREADABLE}"); }
    let (next, mut rows) = read(p).unwrap_or((1, vec![]));
    let at = rows.iter().position(|r| r == shown).ok_or(Fail::new("That expense is no longer in the list."))?;
    rows.remove(at);
    store(p, next, rows)
}
/// Sums for a report, or nothing when no expense was typed. No note is in it.
pub fn totals(p: &Profile) -> Option<Value> {
    type Sums = Map<String, Value>;
    fn sum(into: &mut Sums, currency: &str, n: i64) { let old = into.get(currency).map_or(0, int); into.insert(currency.into(), json!(old + n)); }
    fn write(s: Sums) -> Value { Value::Object(s.into_iter().map(|(k, v)| (k, match v { Value::Object(m) => write(m), n => json!(written(int(&n))) })).collect()) }
    let listed = rows(p);
    let (last, first) = (listed.first()?, listed.last()?);
    let (mut all, mut by) = (Sums::new(), [Sums::new(), Sums::new(), Sums::new()]);
    for row in &listed {
        let (currency, n) = (text(row, "currency"), parts(text(row, "amount")).unwrap_or(0));
        sum(&mut all, currency, n);
        let places = [&text(row, "date")[..7], text(row, "source"), Some(text(row, "department")).filter(|d| !d.is_empty()).unwrap_or("none")];
        for (sums, place) in by.iter_mut().zip(places) { if let Some(m) = sums.entry(place).or_insert_with(|| json!({})).as_object_mut() { sum(m, currency, n); } }
    }
    let [month, source, dept] = by.map(write);
    Some(json!({"entries": listed.len(), "first_date": first["date"], "last_date": last["date"], "totals": write(all), "by_month": month, "by_source": source, "by_department": dept, "coverage": COVERAGE}))
}
/// A typed amount in ten-thousandths. A comma is refused: it means a point in one country and a
/// thousand in another.
fn parts(amount: &str) -> Option<i64> {
    let digits = |s: &str, most: usize| (1..=most).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit());
    let (whole, rest) = amount.split_once('.').map_or((amount, "0"), |(a, b)| (a, b));
    if !digits(whole, 7) || !digits(rest, 4) { return None; }
    Some(whole.parse::<i64>().ok()? * PLACES + format!("{rest:0<4}").parse::<i64>().ok()?)
}
fn written(parts: i64) -> String {
    let (whole, rest) = (parts / PLACES, parts % PLACES);
    if rest == 0 { return whole.to_string(); }
    let mut places = format!("{rest:04}");
    while places.len() > 2 && places.ends_with('0') { places.pop(); }
    format!("{whole}.{places}")
}
fn day(date: &str) -> bool { calendar_day(date) && date >= "2000-01-01" }
fn code(currency: &str) -> bool { currency.len() == 3 && currency.bytes().all(|b| b.is_ascii_uppercase()) }
fn source(s: &str) -> bool { s == "other" || is_provider(s) }
fn department(d: &str) -> bool { d.is_empty() || is_department(d) }
fn note(n: &str) -> bool { gd::len(n) <= NOTE_LIMIT && !n.contains(['\n', '\t']) && exact_text::unseen(n) == 0 }
fn store(p: &mut Profile, next: i64, rows: Vec<Value>) -> Res<()> { p.set_value("expenses", "", json!({"next": next, "rows": rows})).map_err(|_| Fail::new("Could not save the expenses. Nothing was changed.")) }
