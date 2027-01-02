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
        for (k, v) in &mut r {
            // The original binds the selected rowid as BigInt. Db binds ordinary JSON numbers
            // as SQLite REAL, which can round a large rowid to its neighbor. Use its exact
            // decimal spelling instead: SQLite's rowid integer affinity matches the same i64.
            // This is a private selector, not a number returned to the renderer or a schema change.
            if k == "rid" {
                if let Some(n) = v.as_i64() { *v = n.to_string().into(); }
            } else if v.as_i64().is_some_and(|n| n.unsigned_abs() > 9_007_199_254_740_991) {
                *v = Value::Null;
                bad = true;
            }
        }
        (r, bad)
    }).collect())
}
/// A moment as the harness writes it.
pub(crate) fn stamp(v: &Value) -> bool { js::safe_int(v).is_some_and(|n| n >= 0) }
pub(crate) fn from_one(v: &Value) -> bool { js::safe_int(v).is_some_and(|n| n >= 1) }


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restored_rowids_remain_exact_and_authority_is_revoked() {
        let db = Db::memory().unwrap();
        crate::db::migrate(&db, crate::db::MIGRATIONS).unwrap();
        // Disposable untrusted backup rows. The original valid lower limit and adjacent
        // malformed limit must not be confused. Valid grants must be revoked at all rowids.
        db.exec(r#"
            INSERT INTO mcp_grants(rowid,id,name,capabilities,secret_hash,status,created_at) VALUES
            (9007199254740992,'00000000-0000-4000-8000-000000000001','Valid','["org.read"]','fixture','active',1),
            (9007199254740993,'00000000-0000-4000-8000-000000000002','Invalid','["org.read"]','fixture','active',9007199254740993),
            (-9223372036854775807,'00000000-0000-4000-8000-000000000003','Valid','["org.read"]','fixture','active',1),
            (9223372036854775807,'00000000-0000-4000-8000-000000000004','Valid','["org.read"]','fixture','active',1);
            INSERT INTO spend_limits(rowid,id,scope,period,tokens,created_at,updated_at) VALUES
            (9007199254740992,'00000000-0000-4000-8000-000000000005','organization','total',100,1,1),
            (9007199254740993,'00000000-0000-4000-8000-000000000006','organization','total',9007199254740993,1,1);
            INSERT INTO mcp_requests(rowid,id,grant_id,tool,args,digest,summary,status,created_at) VALUES
            (9007199254740993,'00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000001','task_read','{}',
             'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','Fixture','approved',1);
        "#).unwrap();
        let rows = untrusted(&db, "SELECT rowid AS rid, created_at FROM mcp_grants ORDER BY rowid").unwrap();
        let (last, bad) = &rows[2];
        assert_eq!(last["rid"], "9007199254740993");
        assert!(last["created_at"].is_null() && *bad);
        assert_eq!(rows[0].0["rid"], "-9223372036854775807");
        assert_eq!(rows[3].0["rid"], "9223372036854775807");

        crate::comms::restore_comms(&db, 2).unwrap();
        crate::treasury::restore_treasury(&db).unwrap();
        let grants = db.all("SELECT CAST(rowid AS TEXT) AS rid,status,secret_hash,revoked_at,revision FROM mcp_grants ORDER BY rowid", &[]).unwrap();
        assert_eq!(grants.len(), 3);
        assert_eq!(grants.iter().map(|r| r["rid"].as_str().unwrap()).collect::<Vec<_>>(),
            vec!["-9223372036854775807", "9007199254740992", "9223372036854775807"]);
        assert!(grants.iter().all(|r| r["status"] == "revoked" && r["secret_hash"].is_null()
            && r["revoked_at"] == 2 && r["revision"] == 2));
        let limit = db.all("SELECT CAST(rowid AS TEXT) AS rid,tokens FROM spend_limits", &[]).unwrap();
        assert_eq!(limit.len(), 1);
        assert_eq!(limit[0]["rid"], "9007199254740992");
        assert_eq!(limit[0]["tokens"], 100);
        let request = db.get("SELECT status,decided_at FROM mcp_requests", &[]).unwrap().unwrap();
        assert_eq!(request["status"], "void");
        assert_eq!(request["decided_at"], 2);
    }
}

