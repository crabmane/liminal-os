//! A spending limit with a hard stop and an itemized receipt (src/core/budget-envelope.js). Money is
//! whole cents. Asking first is refused past the limit; what was already spent is always recorded. A
//! limit of 0 refuses everything.
use liminal_base::{clock, fail, js, json, Fail, Res, Value};

const VERSION: i64 = 1;
#[derive(Clone, Debug)]
struct Line { label: String, kind: String, cents: i64, at: Option<String> }
#[derive(Clone, Debug)]
pub struct Envelope { id: String, limit: i64, warn_at: f64, now: Value, lines: Vec<Line> }

fn cents(v: Option<&Value>, name: &str) -> Res<i64> { v.and_then(js::safe_int).filter(|n| *n >= 0).ok_or_else(|| Fail(format!("{name} must be a non-negative integer number of cents"))) }
fn words(v: Option<&Value>) -> Option<&str> { v.and_then(Value::as_str).filter(|s| !js::trim(s).is_empty()) }
fn label(v: &Value, place: &str) -> Res<String> { words(v.get("label")).map(str::to_owned).ok_or_else(|| Fail(format!("{place}: label must be a non-empty string"))) }
const CLOCK: &str = "now must be a function, ms epoch, Date, or ISO string";
/// A moment is milliseconds, text, or nothing.
pub(crate) fn check_clock(v: &Value) -> Res<()> { if matches!(v, Value::Null | Value::Number(_) | Value::String(_)) { Ok(()) } else { fail!("{CLOCK}") } }
pub(crate) fn moment(v: &Value) -> Res<Option<String>> {
    match v {
        Value::Null => Ok(None),
        Value::Number(n) => match n.as_f64().filter(|f| f.abs() <= 8.64e15) { Some(ms) => Ok(Some(clock::iso(ms.trunc() as i64))), None => fail!("Invalid time value") },
        Value::String(s) if !js::trim(s).is_empty() => Ok(Some(s.clone())),
        _ => fail!("{CLOCK}"),
    }
}
fn holds(v: &Value) -> bool { v.is_object() || v.is_array() }
impl Line { fn json(&self, n: usize) -> Value { json!({"seq": n + 1, "label": self.label, "kind": self.kind, "actualCents": self.cents, "at": self.at}) } }

impl Envelope {
    /// `options` is `{id, limitCents, warnAt, now}`; without a `now`, lines carry no time.
    pub fn new(options: &Value) -> Res<Self> { Self::build(options, Vec::new()) }
    fn build(o: &Value, lines: Vec<Line>) -> Res<Self> {
        if !holds(o) { fail!("createEnvelope: options object is required"); }
        let Some(id) = words(o.get("id")) else { fail!("createEnvelope: id must be a non-empty string") };
        let limit = cents(o.get("limitCents"), "createEnvelope: limitCents")?;
        let warn_at = match o.get("warnAt") { None => Some(0.8), Some(v) => v.as_f64().filter(|w| (0.0..=1.0).contains(w)) };
        let Some(warn_at) = warn_at else { fail!("createEnvelope: warnAt must be a number between 0 and 1") };
        check_clock(&o["now"])?;
        Ok(Self { id: id.into(), limit, warn_at, now: o["now"].clone(), lines })
    }
    fn spent(&self) -> f64 { self.lines.iter().map(|l| l.cents as f64).sum() }
    fn warns(&self, spent: f64) -> bool { self.limit == 0 || spent / self.limit as f64 >= self.warn_at }
    /// Whether `{estimatedCents, label}` may be spent. A check, not a reservation: nothing changes.
    pub fn authorize(&self, request: &Value) -> Res<Value> {
        if !holds(request) { fail!("authorize: request object is required"); }
        let label = label(request, "authorize")?;
        let asked = cents(request.get("estimatedCents"), "authorize: estimatedCents")?;
        let (spent, id) = (self.spent(), &self.id);
        let left = self.limit as f64 - spent;
        let (allowed, code, reason, warning) = if self.limit == 0 { (false, "kill-switch", format!("envelope \"{id}\" has limit 0 (kill switch); all spend refused"), true) }
            else if asked as f64 > left { (false, "insufficient-remaining", format!("estimate {asked}c exceeds remaining {}c in envelope \"{id}\"", js::num_text(left)), true) }
            else { (true, "within-limit", format!("estimate {asked}c fits within remaining {}c in envelope \"{id}\"", js::num_text(left)), self.warns(spent + asked as f64)) };
        Ok(json!({"estimatedCents": asked, "label": label, "limitCents": self.limit, "spentCents": js::num(spent), "remainingCents": js::num(left), "projectedRemainingCents": js::num(left - asked as f64),
            "allowed": allowed, "reasonCode": code, "reason": reason, "warning": warning}))
    }
    fn totals(&self) -> Value {
        let (spent, limit) = (self.spent(), self.limit as f64);
        json!({"id": self.id, "limitCents": self.limit, "warnAt": js::num(self.warn_at), "totalCents": js::num(spent), "spentCents": js::num(spent), "remainingCents": js::num(limit - spent), "overByCents": js::num((spent - limit).max(0.0)),
            "overLimit": spent > limit, "utilization": (self.limit > 0).then(|| js::num(spent / limit)), "warning": self.warns(spent), "lineCount": self.lines.len()})
    }
    /// Adds what was spent, past the limit too: `{label, actualCents, kind, now}`.
    pub fn record(&mut self, entry: &Value) -> Res<Value> {
        if !holds(entry) { fail!("record: entry object is required"); }
        let label = label(entry, "record")?;
        let spent = cents(entry.get("actualCents"), "record: actualCents")?;
        let kind = match entry.get("kind") { None => "unspecified", k => match words(k) { Some(k) => k, None => fail!("record: kind must be a non-empty string when given") } };
        check_clock(&entry["now"])?;
        let line = Line { label, kind: kind.into(), cents: spent, at: moment(entry.get("now").unwrap_or(&self.now))? };
        self.lines.push(line);
        let mut out = json!({"line": self.lines[self.lines.len() - 1].json(self.lines.len() - 1)});
        if let (Some(o), Value::Object(t)) = (out.as_object_mut(), self.totals()) { o.extend(t); }
        Ok(out)
    }
    /// The average, or null for no outcomes: undefined, not free.
    pub fn cost_per_outcome(&self, outcomes: &Value) -> Res<Value> {
        match js::safe_int(outcomes).filter(|n| *n >= 0) { None => fail!("costPerOutcome: completedOutcomes must be a non-negative integer"), Some(0) => Ok(Value::Null), Some(n) => Ok(js::num(self.spent() / n as f64)) }
    }
    /// `request` is missing, a count, or `{completedOutcomes}`.
    pub fn receipt(&self, request: Option<&Value>) -> Res<Value> {
        let outcomes = match request { None => &Value::Null, Some(n @ Value::Number(_)) => n, Some(o) if holds(o) => &o["completedOutcomes"], _ => fail!("receipt: expected no argument, a count, or {{ completedOutcomes }}") };
        let mut out = self.totals();
        out["lines"] = self.lines();
        out["completedOutcomes"] = outcomes.clone();
        out["costPerOutcomeCents"] = if outcomes.is_null() { Value::Null } else { self.cost_per_outcome(outcomes)? };
        Ok(out)
    }
    fn lines(&self) -> Value { self.lines.iter().enumerate().map(|(n, l)| l.json(n)).collect() }
    pub fn json(&self) -> Value { json!({"version": VERSION, "id": self.id, "limitCents": self.limit, "warnAt": js::num(self.warn_at), "spentCents": js::num(self.spent()), "lines": self.lines()}) }
    /// An envelope from what `json` wrote, as an object or as text. A total that its lines do not add up
    /// to is refused. The clock is not saved, so it is given again.
    pub fn from_json(saved: &Value, now: &Value) -> Res<Self> {
        let parsed;
        let s = if let Some(text) = saved.as_str() { parsed = js::parse(text).ok_or_else(|| Fail::new("fromJSON: string is not valid JSON"))?; &parsed } else { saved };
        if !s.is_object() { fail!("fromJSON: state object is required"); }
        if let Some(v) = s.get("version").filter(|v| v.as_f64() != Some(VERSION as f64)) { fail!("fromJSON: unsupported state version {}", js::stringify(v)); }
        let Some(listed) = s["lines"].as_array() else { fail!("fromJSON: lines must be an array") };
        let mut lines = Vec::new();
        for (l, n) in listed.iter().zip(1i64..) {
            if !holds(l) { fail!("fromJSON: line {n} must be an object"); }
            let label = label(l, &format!("fromJSON: line {n}"))?;
            let spent = cents(l.get("actualCents"), &format!("fromJSON: line {n} actualCents"))?;
            let kind = match l.get("kind") { None => "unspecified", k => match words(k) { Some(k) => k, None => fail!("fromJSON: line {n} kind must be a non-empty string") } };
            if let Some(seq) = l.get("seq").filter(|q| q.as_f64() != Some(n as f64)) { fail!("fromJSON: line {n} has seq {}, expected {n}", js::stringify(seq)); }
            let at = match &l["at"] { Value::Null => None, Value::String(t) => Some(t.clone()), _ => fail!("fromJSON: line {n} at must be a string or null") };
            lines.push(Line { label, kind: kind.into(), cents: spent, at });
        }
        if let Some(total) = s.get("spentCents") {
            let (total, sum) = (cents(Some(total), "fromJSON: spentCents")?, lines.iter().map(|l| l.cents as f64).sum::<f64>());
            if total as f64 != sum { fail!("fromJSON: spentCents {total} does not match lines total {}; refusing corrupt state", js::num_text(sum)); }
        }
        let mut options = json!({"now": now});
        for k in ["id", "limitCents", "warnAt"] { if let Some(v) = s.get(k) { options[k] = v.clone(); } }
        Self::build(&options, lines)
    }
}
