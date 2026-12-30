//! The Ledger: money in and out as the owner writes it down, what comes round every week, month or
//! year, and an estimate of what the recorded tokens cost. Rust counterpart of
//! `src/harness/ledger.js`.
//!
//! It is a record, not a bank: nothing here pays, charges or moves money, and no account is read.
//! Amounts are whole hundredths, never a fraction, and currencies are never converted or added
//! together. What comes round is due, and stays due until the owner posts it. A model's cost is
//! recorded tokens times the price the owner wrote: an estimate, never a bill and never an entry.
use crate::check::{from_one, given, id, stamp, untrusted};
use crate::events::About;
use crate::index::{maybe, text, whole, Harness, Row};
use liminal_base::{clock, fail, ids, js, json, Clock, Db, Map, Res, Value};
use std::collections::BTreeMap;

pub const KINDS: &[&str] = &["revenue", "expense"];
pub const EVERY: &[&str] = &["week", "month", "year"];
pub const MAX_ENTRIES: i64 = 20_000;
pub const MAX_RECURRING: i64 = 200;
pub const MAX_PRICES: i64 = 200;
/// The most one entry holds, in hundredths: a full ledger of these still sums exactly.
pub const MAX_AMOUNT: i64 = 400_000_000_000;
const MAX_PRICE: i64 = 1_000_000_000;
const LIST: i64 = 500;
const DAY: i64 = 86_400_000;
/// The year 3000.
const LAST: i64 = 32_503_680_000_000;
const STALE: &str = "This record changed since you opened it. Reload and try again.";
/// A recorded call counts only if the harness could have written it.
const GOOD: &str = "json_valid(data) AND json_type(data,'$.provider')='text' AND json_type(data,'$.model')='text' AND json_type(data,'$.tokensIn')='integer' AND json_type(data,'$.tokensOut')='integer'
  AND json_extract(data,'$.tokensIn') BETWEEN 0 AND 1000000000 AND json_extract(data,'$.tokensOut') BETWEEN 0 AND 1000000000";
const REFS: [(&str, &str, &str); 3] = [("projectId", "projects", "project"), ("departmentId", "departments", "department"), ("agentId", "agents", "agent")];

fn only<'a>(v: &'a Value, keys: &[&str], what: &str) -> Res<&'a Map<String, Value>> {
    let Some(m) = v.as_object() else { fail!("{what} is a set of named fields.") };
    if let Some(k) = m.keys().find(|k| !keys.contains(&k.as_str())) { fail!("{what} has no field “{}”.", js::head(k, 40)); }
    Ok(m)
}
fn control(t: &str) -> bool { t.chars().any(|c| c < ' ' || c == '\u{7f}') }
fn line(v: Option<&Value>, name: &str, max: usize) -> Res<String> {
    match given(v).map_or(Some(""), Value::as_str) {
        Some(t) if !control(t) && js::len(js::trim(t)) <= max => Ok(js::trim(t).into()),
        _ => fail!("The {name} is one line of at most {max} characters."),
    }
}
fn kind(v: Option<&Value>) -> Res<&'static str> {
    match KINDS.iter().find(|k| v.is_some_and(|v| v == **k)) { Some(k) => Ok(k), None => fail!("An entry is one of: {}.", KINDS.join(", ")) }
}
fn amount(v: Option<&Value>) -> Res<i64> {
    match v.and_then(js::safe_int).filter(|n| (1..=MAX_AMOUNT).contains(n)) {
        Some(n) => Ok(n),
        None => fail!("Give the amount as a whole number of hundredths, above 0 (12.50 is 1250). One entry holds at most 4,000,000,000.00, so that sums stay exact."),
    }
}
fn letters(v: Option<&Value>) -> Option<&str> { v.and_then(Value::as_str).filter(|t| t.len() == 3 && t.bytes().all(|b| b.is_ascii_uppercase())) }
fn currency(v: Option<&Value>) -> Res<&str> { match letters(v) { Some(c) => Ok(c), None => fail!("A currency is three capital letters, like EUR.") } }
fn on(v: &Value) -> Option<i64> { js::safe_int(v).filter(|n| (0..=LAST).contains(n) && n % DAY == 0) }
fn day(v: &Value) -> Res<i64> { match on(v) { Some(d) => Ok(d), None => fail!("Give the day as a date.") } }
fn date(y: i64, m: i64, d: i64) -> i64 { clock::from_iso(&format!("{y:04}-{m:02}-{d:02}T00:00:00.000Z")).unwrap_or(0) }
fn parts(ms: i64) -> (i64, i64, i64) { let t = clock::iso(ms); let n = |a: usize, b: usize| t.get(a..b).and_then(|x| x.parse().ok()).unwrap_or(1); (n(0, 4), n(5, 7), n(8, 10)) }
fn month_days(y: i64, m: i64) -> i64 { match m { 2 if y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) => 29, 2 => 28, 4 | 6 | 9 | 11 => 30, _ => 31 } }
/// The day it is on this computer's calendar, as midnight UTC of that date.
pub(crate) fn today(clock: &Clock, ms: i64) -> i64 { clock::from_iso(&format!("{}T00:00:00.000Z", clock.local(ms).strftime("%Y-%m-%d"))).unwrap_or(0) }
/// When an item comes round after `at`. A month or a year keeps the day of the month it began on:
/// a month too short for it uses its last day, and the month after goes back to it.
pub fn later(at: i64, every: &str, anchor: i64) -> i64 {
    let (y, m, _) = parts(at);
    let (y, m) = match every { "week" => return at + 7 * DAY, "year" => (y + 1, m), _ if m == 12 => (y + 1, 1), _ => (y, m + 1) };
    date(y, m, anchor.min(month_days(y, m)))
}

struct Money { kind: String, amount: i64, currency: String, category: String, memo: String, refs: [Value; 3] }
impl Money {
    fn of(r: &Row) -> Self { Self { kind: text(r, "kind"), amount: whole(r, "amount"), currency: text(r, "currency"), category: text(r, "category"), memo: text(r, "memo"), refs: [r["project_id"].clone(), r["department_id"].clone(), Value::Null] } }
}

impl Harness {
    fn ledger_today(&self) -> i64 { today(&self.events.clock, self.now()) }
    fn ledger_refs(&self, of: impl Fn(&str) -> Value) -> Res<[Value; 3]> {
        let mut out = [Value::Null, Value::Null, Value::Null];
        for (i, (key, table, name)) in REFS.iter().enumerate() {
            let v = of(key);
            if v.is_null() || v == "" { continue; }
            if !v.is_string() || !self.has(&format!("SELECT 1 FROM {table} WHERE id=?"), std::slice::from_ref(&v))? { fail!("Choose a {name} of this organization, or none."); }
            out[i] = v;
        }
        Ok(out)
    }
    fn ledger_name(&self, table: &str, id: Option<&Value>) -> Res<Value> {
        match given(id) { Some(i) if i != "" => self.db().value(&format!("SELECT name FROM {table} WHERE id=?"), std::slice::from_ref(i)), _ => Ok(Value::Null) }
    }
    fn ledger_shape(&self, r: &Row) -> Res<Value> {
        Ok(json!({ "id": r["id"], "kind": r["kind"], "amount": r["amount"], "currency": r["currency"], "category": r["category"], "memo": r["memo"], "day": r["on_day"],
            "projectId": r["project_id"], "projectName": self.ledger_name("projects", r.get("project_id"))?, "departmentId": r["department_id"], "departmentName": self.ledger_name("departments", r.get("department_id"))?,
            "agentId": r["agent_id"], "agentName": self.ledger_name("agents", r.get("agent_id"))?,
            "recurringId": r["recurring_id"], "revision": r["revision"], "createdAt": r["created_at"], "updatedAt": r["updated_at"] }))
    }
    fn ledger_row(&self, v: &Value, table: &str) -> Res<Row> {
        match id(v).map(|i| self.row(&format!("SELECT * FROM {table} WHERE id=?"), &[i.into()])).transpose()?.flatten() {
            Some(r) => Ok(r),
            None => fail!("{}", if table == "ledger_entries" { "Unknown entry." } else { "Unknown recurring item." }),
        }
    }
    fn ledger_fresh(&self, v: &Value, expected: &Value, table: &str) -> Res<Row> {
        let r = self.ledger_row(v, table)?;
        crate::check::current(whole(&r, "revision"), expected, STALE)?;
        Ok(r)
    }
    fn ledger_money(&self, input: &Value, extra: &[&str]) -> Res<Money> {
        let mut keys = vec!["kind", "amount", "currency", "category", "memo", "projectId", "departmentId", "agentId"];
        keys.extend(extra);
        let m = only(input, &keys, "A ledger record")?;
        Ok(Money { kind: kind(m.get("kind"))?.into(), amount: amount(m.get("amount"))?, currency: currency(m.get("currency"))?.into(), category: line(m.get("category"), "category", 40)?, memo: line(m.get("memo"), "memo", 300)?,
            refs: self.ledger_refs(|k| m.get(k).cloned().unwrap_or_default())? })
    }
    fn ledger_insert(&self, c: &Money, on: i64, recurring: Option<&str>) -> Res<String> {
        let (new, at) = (ids::uuid(), self.now());
        if self.db().int("SELECT COUNT(*) AS n FROM ledger_entries", &[])? >= MAX_ENTRIES { fail!("The ledger keeps up to {MAX_ENTRIES} entries."); }
        let [p, d, a] = c.refs.clone();
        self.run("INSERT INTO ledger_entries(id,kind,amount,currency,category,memo,on_day,project_id,department_id,agent_id,recurring_id,revision,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?,?)", &[new.as_str().into(), c.kind.as_str().into(), c.amount.into(), c.currency.as_str().into(), c.category.as_str().into(), c.memo.as_str().into(), on.into(), p, d, a, recurring.into(), at.into(), at.into()])?;
        Ok(new)
    }
    /// The log says that an entry was added, changed or removed, never an amount or a memo.
    fn ledger_event(&self, entry: &str, kind: &str, state: &str) -> Res<()> { self.events.append("ledger.entry", json!({ "entryId": entry, "kind": kind, "state": state }), About::default()).map(|_| ()) }

    pub fn add_ledger_entry(&self, input: &Value) -> Res<Value> {
        let new = self.events.transaction(|| {
            let c = self.ledger_money(input, &["day"])?;
            let new = self.ledger_insert(&c, given(input.get("day")).map_or_else(|| Ok(self.ledger_today()), day)?, None)?;
            self.ledger_event(&new, &c.kind, "added")?;
            Ok(new)
        })?;
        self.changed();
        self.ledger_shape(&self.ledger_row(&new.into(), "ledger_entries")?)
    }
    pub fn update_ledger_entry(&self, entry: &Value, patch: &Value, expected: &Value) -> Res<Value> {
        let p = only(patch, &["amount", "currency", "category", "memo", "day", "projectId", "departmentId", "agentId"], "A change to an entry")?;
        self.events.transaction(|| {
            let r = self.ledger_fresh(entry, expected, "ledger_entries")?;
            let [project, department, agent] = self.ledger_refs(|k| p.get(k).cloned().unwrap_or_else(|| r[REFS.iter().zip(["project_id", "department_id", "agent_id"]).find(|(f, _)| f.0 == k).map_or("agent_id", |(_, c)| c)].clone()))?;
            let or = |k: &str, col: &str, f: &dyn Fn(&Value) -> Res<Value>| p.get(k).map_or_else(|| Ok(r[col].clone()), f);
            let next = [("amount", or("amount", "amount", &|v| amount(Some(v)).map(Into::into))?), ("currency", or("currency", "currency", &|v| currency(Some(v)).map(Into::into))?),
                ("category", or("category", "category", &|v| line(Some(v), "category", 40).map(Into::into))?), ("memo", or("memo", "memo", &|v| line(Some(v), "memo", 300).map(Into::into))?),
                ("on_day", or("day", "on_day", &|v| day(v).map(Into::into))?), ("project_id", project), ("department_id", department), ("agent_id", agent)];
            if next.iter().all(|(k, v)| r[*k] == *v) { return Ok(()); }
            let mut args: Vec<Value> = next.into_iter().map(|(_, v)| v).collect();
            args.extend([self.now().into(), entry.clone()]);
            self.run("UPDATE ledger_entries SET amount=?, currency=?, category=?, memo=?, on_day=?, project_id=?, department_id=?, agent_id=?, revision=revision+1, updated_at=? WHERE id=?", &args)?;
            self.ledger_event(&text(&r, "id"), &text(&r, "kind"), "changed")
        })?;
        self.changed();
        self.ledger_shape(&self.ledger_row(entry, "ledger_entries")?)
    }
    pub fn remove_ledger_entry(&self, entry: &Value, expected: &Value) -> Res<()> {
        self.events.transaction(|| {
            let r = self.ledger_fresh(entry, expected, "ledger_entries")?;
            self.run("DELETE FROM ledger_entries WHERE id=?", std::slice::from_ref(entry))?;
            self.ledger_event(&text(&r, "id"), &text(&r, "kind"), "removed")
        })?;
        self.changed();
        Ok(())
    }

    /// The days asked for, or this month.
    fn ledger_range(&self, q: &Map<String, Value>) -> Res<(i64, i64)> {
        let (y, m, _) = parts(self.ledger_today());
        let from = given(q.get("from")).map_or_else(|| Ok(date(y, m, 1)), day)?;
        let to = given(q.get("to")).map_or_else(|| Ok(date(y, m, month_days(y, m))), day)?;
        if to < from { fail!("The last day is before the first."); }
        Ok((from, to))
    }
    /// The entries of `{ from, to, kind, limit }`, newest day first.
    pub fn ledger_entries(&self, q: &Value) -> Res<Value> {
        let m = only(q, &["from", "to", "kind", "limit"], "A ledger query")?;
        let (from, to) = self.ledger_range(m)?;
        let (mut cond, mut args) = ("on_day BETWEEN ? AND ?".to_owned(), vec![Value::from(from), to.into()]);
        if !crate::check::absent(m.get("kind")) { cond += " AND kind=?"; args.push(kind(m.get("kind"))?.into()); }
        let Some(limit) = m.get("limit").map_or(Some(LIST), js::safe_int).filter(|n| (1..=LIST).contains(n)) else { fail!("A list holds 1 to {LIST} entries.") };
        let total = self.db().int(&format!("SELECT COUNT(*) AS n FROM ledger_entries WHERE {cond}"), &args)?;
        args.push(limit.into());
        let entries = self.rows(&format!("SELECT * FROM ledger_entries WHERE {cond} ORDER BY on_day DESC, created_at DESC, rowid DESC LIMIT ?"), &args)?.iter().map(|r| self.ledger_shape(r)).collect::<Res<Vec<_>>>()?;
        Ok(json!({ "from": from, "to": to, "entries": entries, "total": total }))
    }
    /// Sums for the days asked for, one line per currency: nothing is converted or added across them.
    pub fn ledger_summary(&self, q: &Value) -> Res<Value> {
        let (from, to) = self.ledger_range(only(q, &["from", "to"], "A ledger query")?)?;
        let days = [Value::from(from), to.into()];
        let by = |group: &str, table: Option<&str>| -> Res<Vec<Value>> {
            let sums = self.rows(&format!("SELECT currency, {group} AS k, COALESCE(SUM(CASE WHEN kind='revenue' THEN amount ELSE 0 END),0) AS revenue,
                COALESCE(SUM(CASE WHEN kind='expense' THEN amount ELSE 0 END),0) AS expense FROM ledger_entries WHERE on_day BETWEEN ? AND ? GROUP BY currency, {group} ORDER BY currency, k"), &days)?;
            sums.iter().filter(|r| !r["k"].is_null() && r["k"] != "").map(|r| {
                let Some(t) = table else { return Ok(json!({ "currency": r["currency"], "name": r["k"], "revenue": r["revenue"], "expense": r["expense"] })) };
                let name = match self.ledger_name(t, r.get("k"))? { Value::Null => "removed".into(), n => n };
                Ok(json!({ "currency": r["currency"], "id": r["k"], "name": name, "revenue": r["revenue"], "expense": r["expense"] }))
            }).collect()
        };
        let totals: Vec<Value> = self.rows("SELECT currency, COALESCE(SUM(CASE WHEN kind='revenue' THEN amount ELSE 0 END),0) AS revenue, COALESCE(SUM(CASE WHEN kind='expense' THEN amount ELSE 0 END),0) AS expense, COUNT(*) AS entries
            FROM ledger_entries WHERE on_day BETWEEN ? AND ? GROUP BY currency ORDER BY currency", &days)?.iter()
            .map(|r| json!({ "currency": r["currency"], "revenue": r["revenue"], "expense": r["expense"], "net": whole(r, "revenue") - whole(r, "expense"), "entries": r["entries"] })).collect();
        Ok(json!({ "from": from, "to": to, "totals": totals, "byCategory": by("category", None)?, "byProject": by("project_id", Some("projects"))?, "byDepartment": by("department_id", Some("departments"))?, "byAgent": by("agent_id", Some("agents"))? }))
    }

    fn recurring_shape(&self, r: &Row) -> Res<Value> {
        Ok(json!({ "id": r["id"], "kind": r["kind"], "amount": r["amount"], "currency": r["currency"], "category": r["category"], "memo": r["memo"], "every": r["every"], "nextDay": r["next_day"],
            "projectId": r["project_id"], "projectName": self.ledger_name("projects", r.get("project_id"))?, "departmentId": r["department_id"], "departmentName": self.ledger_name("departments", r.get("department_id"))?, "agentId": null, "agentName": null,
            "endedAt": r["ended_at"], "due": r["ended_at"].is_null() && whole(r, "next_day") <= self.ledger_today(), "revision": r["revision"] }))
    }
    pub fn recurring_items(&self) -> Res<Vec<Value>> { self.rows("SELECT * FROM ledger_recurring ORDER BY (ended_at IS NOT NULL), next_day, created_at", &[])?.iter().map(|r| self.recurring_shape(r)).collect() }
    fn recurring_event(&self, item: &str, state: &str) -> Res<()> { self.events.append("ledger.recurring", json!({ "recurringId": item, "state": state }), About::default()).map(|_| ()) }
    /// Something that comes round. Nothing is recorded by saving it.
    pub fn add_recurring_item(&self, input: &Value) -> Res<Value> {
        let new = self.events.transaction(|| {
            if !crate::check::absent(input.get("agentId")) { fail!("A recurring item takes no agent: it keeps a project and a department. Leave the agent out, and set it on each entry after you record it."); }
            let c = self.ledger_money(input, &["every", "nextDay"])?;
            let Some(every) = EVERY.iter().find(|e| input["every"] == **e) else { fail!("A recurring item comes round every one of: {}.", EVERY.join(", ")) };
            if self.db().int("SELECT COUNT(*) AS n FROM ledger_recurring", &[])? >= MAX_RECURRING { fail!("The ledger keeps up to {MAX_RECURRING} recurring items."); }
            let (new, at) = (ids::uuid(), self.now());
            let first = given(input.get("nextDay")).map_or_else(|| Ok(self.ledger_today()), day)?;
            let [p, d, _] = c.refs;
            self.run("INSERT INTO ledger_recurring(id,kind,amount,currency,category,memo,every,next_day,anchor,project_id,department_id,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?,?)",
                &[new.as_str().into(), c.kind.into(), c.amount.into(), c.currency.into(), c.category.into(), c.memo.into(), (*every).into(), first.into(), parts(first).2.into(), p, d, at.into(), at.into()])?;
            self.recurring_event(&new, "added")?;
            Ok(new)
        })?;
        self.changed();
        self.recurring_shape(&self.ledger_row(&new.into(), "ledger_recurring")?)
    }
    /// The owner records the occurrence that is due, on the day it was due, and the item moves on.
    pub fn post_recurring_item(&self, item: &Value, expected: &Value) -> Res<Value> {
        let entry = self.events.transaction(|| {
            let r = self.ledger_fresh(item, expected, "ledger_recurring")?;
            if !r["ended_at"].is_null() { fail!("This recurring item has ended."); }
            let next = whole(&r, "next_day");
            if next > self.ledger_today() { fail!("Its next occurrence is not due yet."); }
            let entry = self.ledger_insert(&Money::of(&r), next, r["id"].as_str())?;
            self.run("UPDATE ledger_recurring SET next_day=?, revision=revision+1, updated_at=? WHERE id=?", &[later(next, &text(&r, "every"), whole(&r, "anchor")).into(), self.now().into(), r["id"].clone()])?;
            self.ledger_event(&entry, &text(&r, "kind"), "added")?;
            self.recurring_event(&text(&r, "id"), "posted")?;
            Ok(entry)
        })?;
        self.changed();
        Ok(json!({ "entry": self.ledger_shape(&self.ledger_row(&entry.into(), "ledger_entries")?)?, "recurring": self.recurring_shape(&self.ledger_row(item, "ledger_recurring")?)? }))
    }
    pub fn end_recurring_item(&self, item: &Value, expected: &Value) -> Res<Value> {
        self.events.transaction(|| {
            let r = self.ledger_fresh(item, expected, "ledger_recurring")?;
            if !r["ended_at"].is_null() { return Ok(()); }
            self.run("UPDATE ledger_recurring SET ended_at=?, revision=revision+1, updated_at=? WHERE id=?", &[self.now().into(), self.now().into(), r["id"].clone()])?;
            self.recurring_event(&text(&r, "id"), "ended")
        })?;
        self.changed();
        self.recurring_shape(&self.ledger_row(item, "ledger_recurring")?)
    }

    /// What the owner wrote that a model costs, in hundredths for a million tokens.
    pub fn model_prices(&self) -> Res<Vec<Value>> {
        Ok(self.rows("SELECT * FROM model_prices ORDER BY provider, model", &[])?.iter()
            .map(|r| json!({ "provider": r["provider"], "model": r["model"], "inputPerMillion": r["input_per_million"], "outputPerMillion": r["output_per_million"], "currency": r["currency"], "revision": r["revision"], "updatedAt": r["updated_at"] })).collect())
    }
    fn price_row(&self, provider: &str, model: &str) -> Res<Option<Row>> { self.row("SELECT * FROM model_prices WHERE provider=? AND model=?", &[provider.into(), model.into()]) }
    pub fn set_model_price(&self, input: &Value, expected: &Value) -> Res<Value> {
        let m = only(input, &["provider", "model", "inputPerMillion", "outputPerMillion", "currency"], "A model price")?;
        let (provider, model) = (line(m.get("provider"), "provider", 40)?, line(m.get("model"), "model", 120)?);
        if provider.is_empty() || model.is_empty() { fail!("A price names a provider and a model, as the record shows them."); }
        if provider.to_lowercase() == "scripted" { fail!("A script is not a model: the scripted provider is not AI, uses no tokens and has no price. Write a price for a model the record shows."); }
        let price = |k: &str| match m.get(k).and_then(js::safe_int).filter(|n| (0..=MAX_PRICE).contains(n)) { Some(n) => Ok(n), None => fail!("Give each price as a whole number of hundredths per million tokens, 0 or more.") };
        let (inn, out, cur) = (price("inputPerMillion")?, price("outputPerMillion")?, currency(m.get("currency"))?);
        self.events.transaction(|| {
            if let Some(have) = self.price_row(&provider, &model)? {
                crate::check::current(whole(&have, "revision"), expected, STALE)?;
                self.run("UPDATE model_prices SET input_per_million=?, output_per_million=?, currency=?, revision=revision+1, updated_at=? WHERE provider=? AND model=?", &[inn.into(), out.into(), cur.into(), self.now().into(), provider.as_str().into(), model.as_str().into()])?;
            } else {
                if !expected.is_null() { fail!("{STALE}"); }
                if self.db().int("SELECT COUNT(*) AS n FROM model_prices", &[])? >= MAX_PRICES { fail!("The ledger keeps up to {MAX_PRICES} model prices."); }
                self.run("INSERT INTO model_prices(provider,model,input_per_million,output_per_million,currency,revision,updated_at) VALUES(?,?,?,?,?,1,?)", &[provider.as_str().into(), model.as_str().into(), inn.into(), out.into(), cur.into(), self.now().into()])?;
            }
            self.events.append("ledger.price", json!({ "provider": provider, "model": model, "removed": false }), About::default())
        })?;
        self.changed();
        Ok(self.model_prices()?.into_iter().find(|p| p["provider"] == provider && p["model"] == model).unwrap_or_default())
    }
    pub fn remove_model_price(&self, provider: &Value, model: &Value, expected: &Value) -> Res<Vec<Value>> {
        self.events.transaction(|| {
            let have = match (provider.as_str(), model.as_str()) { (Some(p), Some(m)) => self.price_row(p, m)?, _ => None };
            let Some(have) = have else { fail!("No price for that model.") };
            crate::check::current(whole(&have, "revision"), expected, STALE)?;
            self.run("DELETE FROM model_prices WHERE provider=? AND model=?", &[provider.clone(), model.clone()])?;
            self.events.append("ledger.price", json!({ "provider": provider, "model": model, "removed": true }), About::default())
        })?;
        self.changed();
        self.model_prices()
    }
    /// Recorded tokens times the owner's price. A model without one is listed and is in no total,
    /// rather than counted as free. A script is no model and is not here.
    pub fn model_costs(&self, q: &Value) -> Res<Value> {
        let (from, to) = self.ledger_range(only(q, &["from", "to"], "A ledger query")?)?;
        let rows = self.rows(&format!("SELECT json_extract(data,'$.provider') AS provider, json_extract(data,'$.model') AS model, SUM(json_extract(data,'$.tokensIn')) AS tin, SUM(json_extract(data,'$.tokensOut')) AS tout,
            COUNT(*) AS calls, MAX(CASE WHEN json_extract(data,'$.estimated') IN (1, json('true')) THEN 1 ELSE 0 END) AS est
            FROM events WHERE type='step.model' AND at>=? AND at<? AND {GOOD} AND json_extract(data,'$.provider') IS NOT ? GROUP BY 1, 2 ORDER BY 1, 2"), &[from.into(), (to + DAY).into(), "scripted".into()])?;
        let (mut models, mut totals, mut unpriced) = (Vec::new(), BTreeMap::<String, f64>::new(), 0);
        for r in rows {
            let price = self.price_row(&text(&r, "provider"), &text(&r, "model"))?;
            let cost = price.as_ref().map(|p| js::round((whole(&r, "tin") as f64 * whole(p, "input_per_million") as f64 + whole(&r, "tout") as f64 * whole(p, "output_per_million") as f64) / 1e6));
            match (&price, cost) { (Some(p), Some(c)) => *totals.entry(text(p, "currency")).or_default() += c, _ => unpriced += 1 }
            models.push(json!({ "provider": r["provider"], "model": r["model"], "calls": r["calls"], "tokensIn": r["tin"], "tokensOut": r["tout"], "tokensEstimated": r["est"] == 1, "priced": price.is_some(),
                "currency": price.as_ref().and_then(|p| maybe(p, "currency")), "cost": cost.map(js::num) }));
        }
        let totals: Vec<Value> = totals.into_iter().map(|(c, n)| json!({ "currency": c, "cost": js::num(n) })).collect();
        Ok(json!({ "from": from, "to": to, "models": models, "totals": totals, "unpriced": unpriced,
            "note": "An estimate: recorded tokens times the price you wrote for each model. It is not what a provider charged; enter that as an expense from the bill." }))
    }
}

/// Keeps of a restored backup only what this file could have written. A name it can no longer point
/// at is let go; the entry itself is kept.
pub fn restore_ledger(db: &Db) -> Res<()> {
    let words = |v: &Value, max: usize, required: bool| v.as_str().is_some_and(|t| !control(t) && js::len(t) <= max && t == js::trim(t) && (!required || !t.is_empty()));
    let money = |r: &Row| KINDS.iter().any(|k| r["kind"] == *k) && js::safe_int(&r["amount"]).is_some_and(|n| (1..=MAX_AMOUNT).contains(&n)) && letters(r.get("currency")).is_some()
        && words(&r["category"], 40, false) && words(&r["memo"], 300, false) && from_one(&r["revision"]) && stamp(&r["created_at"]) && stamp(&r["updated_at"]);
    let drop = |table: &str, r: &Row| db.run(&format!("DELETE FROM {table} WHERE rowid=?"), &[r["rid"].clone()]).map(|_| ());
    let known = |table: &str, r: &Row, refs: &[(&str, &str)]| -> Res<()> {
        for (col, parent) in refs {
            if !r[*col].is_null() && !(r[*col].is_string() && db.get(&format!("SELECT 1 FROM {parent} WHERE id=?"), &[r[*col].clone()])?.is_some()) { db.run(&format!("UPDATE {table} SET {col}=NULL WHERE rowid=?"), &[r["rid"].clone()])?; }
        }
        Ok(())
    };
    let mut recurring: Vec<String> = Vec::new();
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM ledger_recurring ORDER BY created_at, id")? {
        let ok = !bad && (recurring.len() as i64) < MAX_RECURRING && id(&r["id"]).is_some() && money(&r) && EVERY.iter().any(|e| r["every"] == *e) && on(&r["next_day"]).is_some()
            && js::safe_int(&r["anchor"]).is_some_and(|n| (1..=31).contains(&n)) && (r["ended_at"].is_null() || stamp(&r["ended_at"]));
        if !ok { drop("ledger_recurring", &r)?; continue; }
        recurring.push(text(&r, "id"));
        known("ledger_recurring", &r, &[("project_id", "projects"), ("department_id", "departments")])?;
    }
    let mut entries = 0;
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM ledger_entries ORDER BY created_at, id")? {
        if bad || entries >= MAX_ENTRIES || id(&r["id"]).is_none() || !money(&r) || on(&r["on_day"]).is_none() { drop("ledger_entries", &r)?; continue; }
        entries += 1;
        known("ledger_entries", &r, &[("project_id", "projects"), ("department_id", "departments"), ("agent_id", "agents")])?;
        if !r["recurring_id"].is_null() && !r["recurring_id"].as_str().is_some_and(|i| recurring.iter().any(|x| x == i)) { db.run("UPDATE ledger_entries SET recurring_id=NULL WHERE rowid=?", &[r["rid"].clone()])?; }
    }
    let mut prices = 0;
    let price = |v: &Value| js::safe_int(v).is_some_and(|n| (0..=MAX_PRICE).contains(&n));
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM model_prices ORDER BY provider, model")? {
        let ok = !bad && prices < MAX_PRICES && words(&r["provider"], 40, true) && r["provider"].as_str().is_some_and(|p| p.to_lowercase() != "scripted") && words(&r["model"], 120, true)
            && price(&r["input_per_million"]) && price(&r["output_per_million"]) && letters(r.get("currency")).is_some() && from_one(&r["revision"]) && stamp(&r["updated_at"]);
        if ok { prices += 1; } else { drop("model_prices", &r)?; }
    }
    Ok(())
}
