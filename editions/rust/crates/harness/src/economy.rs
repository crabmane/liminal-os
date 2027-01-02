//! What the recorded model steps used, by the department each was sent under: accounting, not billing.
//! The runner's `department_of` is what stamps a step. Rust counterpart of `src/harness/economy.js`.
use crate::index::{Harness, Row};
use liminal_base::{ids, js, json, Res, Value};

pub const MAX_ROWS: usize = 128;
const SAFE_MAX: i128 = 9_007_199_254_740_991;
/// Counted for each row and in total, in this order.
const COUNTS: [&str; 10] = ["steps", "scriptedSteps", "reportedSteps", "estimatedSteps", "reportedTokensIn", "reportedTokensOut", "estimatedTokensIn", "estimatedTokensOut", "modelMs", "scriptedMs"];
/// A department as this app names one: an id, and a trimmed name of 1 to 40 characters.
pub(crate) fn valid_department(id: &Value, name: &Value) -> bool {
    id.as_str().is_some_and(ids::is_uuid) && name.as_str().is_some_and(|n| js::trim(n) == n && (1..=40).contains(&js::len(n)) && !n.chars().any(|c| c < ' ' || c == '\u{7f}'))
}

impl Harness {
    /// Reads only the evidence of each step: no prompt, model setting or present membership. A sum too
    /// large to be exact is never rounded: then the whole report is unavailable.
    pub fn historical_ledger(&self) -> Res<Value> {
        let whole = |k: &str| format!("json_type(data,'$.{k}')='integer' AND json_extract(data,'$.{k}') BETWEEN 0 AND {SAFE_MAX}");
        let sum = |when: &str, what: &str, name: &str| format!("SUM(CASE WHEN valid=1 AND {when} THEN {what} ELSE 0 END) {name}");
        let (script, told, guessed) = ("provider='scripted'", "provider<>'scripted' AND estimated=0", "provider<>'scripted' AND estimated=1");
        let sums = [(script, "1", COUNTS[1]), (told, "1", COUNTS[2]), (guessed, "1", COUNTS[3]), (told, "tokensIn", COUNTS[4]), (told, "tokensOut", COUNTS[5]), (guessed, "tokensIn", COUNTS[6]), (guessed, "tokensOut", COUNTS[7]), ("provider<>'scripted'", "ms", COUNTS[8]), (script, "ms", COUNTS[9])].map(|(w, x, n)| sum(w, x, n)).join(",");
        // Whether a name is one this app would give is asked below: SQLite cannot count UTF-16 units.
        let sql = format!("WITH input AS (SELECT id, CASE WHEN json_valid(data) THEN data END data FROM events WHERE type='step.model'),
            extracted AS (SELECT id, json_extract(data,'$.provider') provider, json_extract(data,'$.estimated') estimated, json_extract(data,'$.tokensIn') tokensIn, json_extract(data,'$.tokensOut') tokensOut, json_extract(data,'$.ms') ms,
              CASE WHEN json_type(data,'$.provider')='text' AND length(json_extract(data,'$.provider'))>0 AND json_type(data,'$.estimated') IN ('true','false') AND {} AND {} AND {} THEN 1 ELSE 0 END valid,
              CASE WHEN json_type(data,'$.departmentId')='text' AND json_type(data,'$.departmentName')='text' THEN 'assigned' WHEN json_type(data,'$.departmentId')='null' AND json_type(data,'$.departmentName')='null' THEN 'unassigned' ELSE 'legacy' END attribution,
              json_extract(data,'$.departmentId') did, json_extract(data,'$.departmentName') dname FROM input),
            steps AS (SELECT *, CASE WHEN valid=0 THEN 'invalid' ELSE attribution END classification, CASE WHEN valid=1 AND attribution='assigned' THEN did END departmentId, CASE WHEN valid=1 AND attribution='assigned' THEN dname END departmentName FROM extracted)
            SELECT classification AS attribution, departmentId, departmentName, COUNT(*) steps, {sums} FROM steps GROUP BY classification, departmentId, departmentName ORDER BY MAX(id) DESC", whole("tokensIn"), whole("tokensOut"), whole("ms"));
        let too_large = || Ok(json!({ "version": 1, "basis": "recorded-step-events", "available": false, "totals": null, "rows": [], "omittedDepartments": null, "unreadableSteps": null, "apiCost": null, "reason": "Historical usage exceeds the exact integer range; report unavailable." }));
        let found = match self.rows(&sql, &[]) { Ok(r) => r, Err(e) if e.0.to_lowercase().contains("integer overflow") => return too_large(), Err(e) => return Err(e) };
        let (mut groups, mut totals, mut unreadable) = (Vec::<(Row, [i128; 10])>::new(), [0; 10], 0);
        for mut r in found {
            if r["attribution"] == "invalid" { unreadable += r["steps"].as_i64().unwrap_or(0); continue; }
            if r["attribution"] == "assigned" && !valid_department(&r["departmentId"], &r["departmentName"]) { for (k, v) in [("attribution", Value::from("legacy")), ("departmentId", Value::Null), ("departmentName", Value::Null)] { r.insert(k.into(), v); } }
            let n = COUNTS.map(|k| i128::from(r[k].as_i64().unwrap_or(0)));
            for (t, n) in totals.iter_mut().zip(n) { *t += n; }
            // The groups arrive newest first, so one of them stands where its newest part does.
            match groups.iter_mut().find(|g| ["attribution", "departmentId", "departmentName"].iter().all(|k| g.0[*k] == r[*k])) { Some(g) => for (a, n) in g.1.iter_mut().zip(n) { *a += n; }, None => groups.push((r, n)) }
        }
        if totals.iter().any(|n| *n > SAFE_MAX) { return too_large(); }
        let put = |mut into: Row, n: [i128; 10]| -> Value { for (k, n) in COUNTS.iter().zip(n) { into.insert((*k).into(), (n as i64).into()); } into.into() };
        let omitted = groups.len().saturating_sub(MAX_ROWS);
        let rows: Vec<Value> = groups.into_iter().take(MAX_ROWS).map(|(r, n)| put(r, n)).collect();
        Ok(json!({ "version": 1, "basis": "recorded-step-events", "available": true, "totals": put(Row::new(), totals), "rows": rows, "omittedDepartments": omitted, "unreadableSteps": unreadable, "apiCost": null }))
    }
}
