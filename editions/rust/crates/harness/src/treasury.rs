//! The Treasury: what the recorded work used, and the owner's spending limits that pause it. Rust
//! counterpart of `src/harness/treasury.js`.
//!
//! Everything is counted from step.model events, in tokens: no price is known to the app. A limit is
//! checked before each model call, so one call can still carry the total past it by its own size.
//! Work held back waits in the queue. A script uses no tokens and is never paused.
use crate::check::{current, from_one, given, id, stamp, untrusted};
use crate::events::About;
use crate::index::{maybe, text, whole, Harness, Row};
use liminal_base::{clock, fail, ids, js, json, Db, Map, Res, Value};

pub const SCOPES: &[&str] = &["agent", "department", "organization"];
pub const PERIODS: &[&str] = &["day", "month", "total"];
const MAX_LIMITS: i64 = 100;
const MAX_TOKENS: i64 = 1_000_000_000_000;
const STALE: &str = "This limit changed since you opened it. Reload and try again.";
/// A recorded call counts only if the harness could have written it. Anything else is left out of the
/// total and reported as `incomplete`. The nested CASE keeps the JSON functions off invalid text.
const GOOD: &str = "CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'$.tokensIn')='integer' AND json_type(data,'$.tokensOut')='integer'
  AND json_extract(data,'$.tokensIn') BETWEEN 0 AND 1000000000 AND json_extract(data,'$.tokensOut') BETWEEN 0 AND 1000000000 THEN 1 ELSE 0 END ELSE 0 END";
fn table(scope: &str) -> &'static str { if scope == "agent" { "agents" } else { "departments" } }
fn one<'a>(v: Option<&'a Value>, list: &[&str]) -> Option<&'a str> { v.and_then(Value::as_str).filter(|t| list.contains(t)) }

/// The start of a period. Days and months are counted in UTC, so the same record gives the same
/// answer on any machine.
pub fn since(period: &str, now: i64) -> i64 {
    let first = |keep: usize, rest: &str| clock::from_iso(&format!("{}{rest}", &clock::iso(now)[..keep])).unwrap_or(0);
    match period { "total" => 0, "day" => first(10, "T00:00:00.000Z"), _ => first(7, "-01T00:00:00.000Z") }
}

impl Harness {
    /// Tokens recorded for one agent, one department (as it was when each call was sent) or everyone.
    pub fn spent(&self, scope: &str, owner: Option<&str>, period: &str) -> Res<Value> {
        let whose = match scope { "agent" => " AND agent_id=?2", "department" => " AND CASE WHEN json_valid(data) THEN json_extract(data,'$.departmentId') END=?2", _ => " AND ?2 IS ?2" };
        let sql = format!("SELECT COALESCE(SUM(CASE WHEN {GOOD}=1 THEN json_extract(data,'$.tokensIn')+json_extract(data,'$.tokensOut') ELSE 0 END),0) AS tokens,
            COALESCE(SUM({GOOD}),0) AS steps, COALESCE(SUM(1-{GOOD}),0) AS excluded,
            COALESCE(MAX(CASE WHEN {GOOD}=1 AND json_extract(data,'$.estimated') IN (1, json('true')) THEN 1 ELSE 0 END),0) AS estimated
            FROM events WHERE type='step.model' AND at>=?1{whose}");
        let r = self.row(&sql, &[since(period, self.now()).into(), owner.into()])?.unwrap_or_default();
        Ok(json!({ "tokens": r["tokens"], "steps": r["steps"], "estimated": r["estimated"] == 1, "incomplete": whole(&r, "excluded") > 0 }))
    }
    fn limit_shape(&self, r: &Row) -> Res<Value> {
        let (scope, owner, tokens) = (text(r, "scope"), maybe(r, "owner_id"), whole(r, "tokens"));
        let used = self.spent(&scope, owner.as_deref(), &text(r, "period"))?;
        let n = used["tokens"].as_i64().unwrap_or(0);
        let name = if scope == "organization" { "The organization".into() } else { self.db().value(&format!("SELECT name FROM {} WHERE id=?", table(&scope)), &[owner.into()])? };
        Ok(json!({ "id": r["id"], "scope": scope, "ownerId": r["owner_id"], "ownerName": name, "period": r["period"], "tokens": tokens,
            "used": n, "estimated": used["estimated"], "left": (tokens - n).max(0), "reached": n >= tokens, "pausedAt": r["paused_at"], "revision": r["revision"] }))
    }
    pub fn spend_limits(&self) -> Res<Vec<Value>> { self.rows("SELECT * FROM spend_limits ORDER BY scope, owner_id, period", &[])?.iter().map(|r| self.limit_shape(r)).collect() }
    fn limit_row(&self, limit: &Value) -> Res<Row> {
        match id(limit).map(|i| self.row("SELECT * FROM spend_limits WHERE id=?", &[i.into()])).transpose()?.flatten() { Some(r) => Ok(r), None => fail!("Unknown limit.") }
    }
    /// One limit for each (who, period). Setting it again changes the number; `expected` is the
    /// revision last read, or null for a new one.
    pub fn set_spend_limit(&self, input: &Value, expected: &Value) -> Res<Value> {
        let Some(m) = input.as_object().filter(|m| m.keys().all(|k| ["scope", "ownerId", "period", "tokens"].contains(&k.as_str()))) else { fail!("A limit names who it is for, a period and a number of tokens.") };
        let Some(scope) = one(m.get("scope"), SCOPES) else { fail!("A limit is for one of: {}.", SCOPES.join(", ")) };
        let Some(period) = one(m.get("period"), PERIODS) else { fail!("A limit covers one of: {}.", PERIODS.join(", ")) };
        let Some(tokens) = m.get("tokens").and_then(js::safe_int).filter(|n| (0..=MAX_TOKENS).contains(n)) else { fail!("Give the limit as a whole number of tokens, 0 or more.") };
        let everyone = scope == "organization";
        let owner = m.get("ownerId").and_then(Value::as_str).filter(|_| !everyone);
        let limit = self.events.transaction(|| {
            if everyone && given(m.get("ownerId")).is_some() { fail!("A limit for the organization names no owner."); }
            let there = match owner { Some(o) => self.has(&format!("SELECT 1 FROM {} WHERE id=?", table(scope)), &[o.into()])?, None => everyone };
            if !there { fail!("Choose the {scope} this limit is for."); }
            let at = self.now();
            let limit = match self.row("SELECT * FROM spend_limits WHERE scope=? AND owner_id IS ? AND period=?", &[scope.into(), owner.into(), period.into()])? {
                Some(cur) => {
                    current(whole(&cur, "revision"), expected, STALE)?;
                    if whole(&cur, "tokens") == tokens { return Ok(text(&cur, "id")); }
                    self.run("UPDATE spend_limits SET tokens=?, revision=revision+1, updated_at=? WHERE id=?", &[tokens.into(), at.into(), cur["id"].clone()])?;
                    text(&cur, "id")
                }
                None => {
                    if self.db().int("SELECT COUNT(*) AS n FROM spend_limits", &[])? >= MAX_LIMITS { fail!("The treasury keeps up to {MAX_LIMITS} limits."); }
                    let new = ids::uuid();
                    self.run("INSERT INTO spend_limits(id,scope,owner_id,period,tokens,revision,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)", &[new.as_str().into(), scope.into(), owner.into(), period.into(), tokens.into(), at.into(), at.into()])?;
                    new
                }
            };
            self.events.append("treasury.limit", json!({ "limitId": limit, "scope": scope, "period": period, "tokens": tokens, "removed": false }), About::default())?;
            Ok(limit)
        })?;
        self.changed();
        self.limit_shape(&self.limit_row(&limit.into())?)
    }
    pub fn remove_spend_limit(&self, limit: &Value, expected: &Value) -> Res<Vec<Value>> {
        self.events.transaction(|| {
            let r = self.limit_row(limit)?;
            current(whole(&r, "revision"), expected, STALE)?;
            self.run("DELETE FROM spend_limits WHERE id=?", &[r["id"].clone()])?;
            self.events.append("treasury.limit", json!({ "limitId": r["id"], "scope": r["scope"], "period": r["period"], "tokens": r["tokens"], "removed": true }), About::default())
        })?;
        self.changed();
        self.spend_limits()
    }
    /// Asked by the runner before it starts a task and before each model call: nothing to go on, or
    /// what stopped it. Says so once when a limit starts to hold work back, and once when it lets go.
    pub fn spend_gate(&self, agent: &str) -> Option<Value> {
        // If the record cannot be read at all, a model's work waits rather than run uncounted.
        self.spend_check(agent).unwrap_or_else(|e| Some(json!({ "limitId": null, "reason": format!("Paused: the recorded use could not be read ({}). Nothing was sent to a model.", js::head(&e.0, 120)) })))
    }
    fn spend_check(&self, agent: &str) -> Res<Option<Value>> {
        let Some(a) = self.row("SELECT name, department_id FROM agents WHERE id=?", &[agent.into()])? else { return Ok(None) };
        let limits = self.rows("SELECT * FROM spend_limits WHERE (scope='agent' AND owner_id=?) OR (scope='department' AND owner_id=?) OR scope='organization'
            ORDER BY CASE scope WHEN 'agent' THEN 0 WHEN 'department' THEN 1 ELSE 2 END, period", &[agent.into(), text(&a, "department_id").into()])?;
        let mut stop = None;
        for r in limits {
            let (scope, period, tokens) = (text(&r, "scope"), text(&r, "period"), whole(&r, "tokens"));
            let used = self.spent(&scope, maybe(&r, "owner_id").as_deref(), &period)?["tokens"].as_i64().unwrap_or(0);
            let reached = used >= tokens;
            if reached && r["paused_at"].is_null() {
                self.events.transaction(|| {
                    self.run("UPDATE spend_limits SET paused_at=? WHERE id=?", &[self.now().into(), r["id"].clone()])?;
                    self.events.append("treasury.paused", json!({ "limitId": r["id"], "scope": scope, "period": period, "tokens": tokens, "used": used }), About::agent(agent))
                })?;
            } else if !reached && !r["paused_at"].is_null() {
                self.events.transaction(|| {
                    self.run("UPDATE spend_limits SET paused_at=NULL WHERE id=?", &[r["id"].clone()])?;
                    self.events.append("treasury.resumed", json!({ "limitId": r["id"], "scope": scope, "period": period }), About::default())
                })?;
            }
            if reached && stop.is_none() {
                let whose = match scope.as_str() { "agent" => format!("{}'s", text(&a, "name")), "department" => "the department's".into(), _ => "the organization's".into() };
                let when = match period.as_str() { "day" => "for today", "month" => "for this month", _ => "in total" };
                stop = Some(json!({ "limitId": r["id"], "scope": scope, "period": period, "tokens": tokens, "used": used,
                    "reason": format!("Paused at {whose} spending limit {when} ({used} of {tokens} tokens recorded). It goes on when the period turns over or you raise the limit.") }));
            }
        }
        Ok(stop)
    }
    /// What the record holds, by period, for the organization, each department and each agent.
    pub fn treasury_report(&self) -> Res<Value> {
        let each = |mut first: Map<String, Value>, scope: &str, id: Option<&str>| -> Res<Value> {
            for p in PERIODS { first.insert((*p).into(), self.spent(scope, id, p)?); }
            Ok(first.into())
        };
        let named = |v: Value| v.as_object().cloned().unwrap_or_default();
        let departments = self.departments()?.iter().map(|d| each(named(json!({ "id": d["id"], "name": d["name"] })), "department", d["id"].as_str())).collect::<Res<Vec<_>>>()?;
        let agents = self.rows("SELECT id, name, fired_at FROM agents ORDER BY created_at", &[])?.iter().map(|a| each(named(json!({ "id": a["id"], "name": a["name"], "onStaff": a["fired_at"].is_null() })), "agent", a["id"].as_str())).collect::<Res<Vec<_>>>()?;
        Ok(json!({ "organization": each(Map::new(), "organization", None)?, "departments": departments, "agents": agents, "cost": "unknown",
            "note": "Tokens are what providers reported or the harness estimated. No price is known to the app, so no amount of money is shown. Days and months are counted in UTC." }))
    }
}

/// For a restored backup: a limit only holds work back, so valid ones are kept, the lower of two that
/// claim the same (who, period). None comes back already holding.
pub fn restore_treasury(db: &Db) -> Res<()> {
    let mut seen: Vec<String> = Vec::new();
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM spend_limits ORDER BY tokens, created_at, id")? {
        let key = js::stringify(&json!([r["scope"], r["owner_id"], r["period"]]));
        let shaped = !bad && (seen.len() as i64) < MAX_LIMITS && !seen.contains(&key) && id(&r["id"]).is_some() && one(r.get("scope"), SCOPES).is_some() && one(r.get("period"), PERIODS).is_some()
            && js::safe_int(&r["tokens"]).is_some_and(|n| (0..=MAX_TOKENS).contains(&n)) && from_one(&r["revision"]) && stamp(&r["created_at"]) && stamp(&r["updated_at"]);
        let ok = shaped && if r["scope"] == "organization" { r["owner_id"].is_null() } else { r["owner_id"].is_string() && db.get(&format!("SELECT 1 FROM {} WHERE id=?", table(&text(&r, "scope"))), &[r["owner_id"].clone()])?.is_some() };
        if ok { seen.push(key); } else { db.run("DELETE FROM spend_limits WHERE rowid=?", &[r["rid"].clone()])?; }
    }
    db.exec("UPDATE spend_limits SET paused_at=NULL")
}
