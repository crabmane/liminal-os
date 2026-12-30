//! What the owner's rooms ask of a value they are handed. The original repeats these few lines in
//! each of its files; the words of a refusal are each caller's own.
use crate::index::Row;
use liminal_base::{clock, fail, ids, js, Db, Res, Value};

/// Line and paragraph separators, and the marks that reorder text on screen.
fn hidden(c: char) -> bool { ('\u{7f}'..='\u{9f}').contains(&c) || ('\u{2028}'..='\u{202e}').contains(&c) || ('\u{2066}'..='\u{2069}').contains(&c) }
pub(crate) fn bad_line(t: &str) -> bool { t.chars().any(|c| c < ' ' || hidden(c)) }
/// Text of several lines: a tab and a line feed are allowed.
pub(crate) fn bad_text(t: &str) -> bool { t.chars().any(|c| c < ' ' && c != '\t' && c != '\n' || hidden(c)) }
/// Left out, null, or empty text.
pub(crate) fn absent(v: Option<&Value>) -> bool { v.is_none_or(|v| v.is_null() || v == "") }
pub(crate) fn given(v: Option<&Value>) -> Option<&Value> { v.filter(|v| !v.is_null()) }
/// One line of 1 to `max` characters, trimmed; nothing when it is anything else.
pub(crate) fn line(v: Option<&Value>, max: usize) -> Option<String> { v.and_then(Value::as_str).map(js::trim).filter(|t| !t.is_empty() && js::len(t) <= max && !bad_line(t)).map(Into::into) }
/// Text of at most `max` characters, trimmed.
pub(crate) fn prose(v: Option<&Value>, max: usize) -> Option<String> { v.and_then(Value::as_str).filter(|t| js::len(t) <= max && !bad_text(t)).map(|t| js::trim(t).into()) }
/// A calendar day that exists, written YYYY-MM-DD.
pub(crate) fn day(v: &str) -> bool { v.len() == 10 && v.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() }) && clock::from_iso(&format!("{v}T00:00:00.000Z")).is_some() }
/// The revision last read must be the current one.
pub(crate) fn current(have: i64, expected: &Value, stale: &str) -> Res<()> { if js::safe_int(expected) == Some(have) { Ok(()) } else { fail!("{stale}") } }
/// The value of `key` when it is an id as this app makes them.
pub(crate) fn id(v: &Value) -> Option<&str> { v.as_str().filter(|t| ids::is_uuid(t)) }

/// Rows of a restored backup, each with whether it holds a number no edition could have written.
/// Such a number reads as nothing.
pub(crate) fn untrusted(db: &Db, sql: &str) -> Res<Vec<(Row, bool)>> { untrusted_with(db, sql, &[]) }
pub(crate) fn untrusted_with(db: &Db, sql: &str, args: &[Value]) -> Res<Vec<(Row, bool)>> {
    Ok(db.all(sql, args)?.into_iter().map(|mut r| {
        let mut bad = false;
        for (k, v) in &mut r { if k != "rid" && v.as_i64().is_some_and(|n| n.unsigned_abs() > 9_007_199_254_740_991) { *v = Value::Null; bad = true; } }
        (r, bad)
    }).collect())
}
/// A moment as the harness writes it.
pub(crate) fn stamp(v: &Value) -> bool { js::safe_int(v).is_some_and(|n| n >= 0) }
pub(crate) fn from_one(v: &Value) -> bool { js::safe_int(v).is_some_and(|n| n >= 1) }
