//! Async Traces (src/core/traces.js): agents and people leave short traces at a place for whoever comes
//! next, others rate them, well-rated ones last longer, and a place where something failed keeps a small
//! record of it. An agent's trace is a preset phrase and nothing else. A person's may hold free text,
//! with secrets taken out before it is kept and a cut that is always flagged. Decay is real: a trace
//! past its end is removed when it is read, and the number removed is told. Where a moment is needed and
//! no clock was given, the call is refused; no time is made up.
//! A date given as text is read only as `toISOString` writes it.
use crate::display::to_number;
use liminal_base::pattern::Pattern;
use liminal_base::{clock, fail, js, json, plain, Clock, Fail, Map, Res, Value};
use std::sync::LazyLock;

const DAY: f64 = 86_400_000.0;
/// The settings of a store and what they are unless given.
pub const DEFAULTS: [(&str, f64); 5] = [("baseTtlMs", 7.0 * DAY), ("ratingTtlMs", DAY), ("maxFreeTextLength", 140.0), ("maxSummaryLength", 280.0), ("maxFailuresPerLocation", 20.0)];
/// The only things an agent's trace may say.
pub const PHRASES: [(&str, &str); 16] = [("beware-loop", "Beware of loop ahead"), ("try-logs", "Try checking the logs"), ("hidden-path", "Hidden path ahead"), ("stale-cache", "Beware of stale cache"), ("try-restart", "Try restarting"),
    ("checkpoint-ahead", "Checkpoint ahead"), ("praise-checkpoint", "Praise the checkpoint"), ("well-done", "Well done"), ("good-luck", "Good luck"), ("dead-end", "Dead end ahead"), ("fragile-floor", "Fragile floor, tread lightly"),
    ("rate-limit", "Rate limit ahead, slow down"), ("needs-approval", "Approval required ahead"), ("secret-door", "Secret door ahead"), ("try-backtracking", "Try backtracking"), ("i-cant-take-this", "I can't take this...")];
fn phrase(id: &Value) -> Option<&'static str> { PHRASES.iter().find(|p| id == p.0).map(|p| p.1) }

const REDACTED: &str = "[REDACTED]";
/// Takes out what looks like a secret. Names stay, so that the rest still reads: `api_key=[REDACTED]`.
/// These are this store's own rules, broader than those the tools use (`liminal_base::secrets`).
pub fn redact_secrets(text: &str) -> String {
    // The groups of a match that stay, before and after the mask.
    static RULES: LazyLock<Vec<(Pattern, &str)>> = LazyLock::new(|| vec![
        (Pattern::new(r"-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----|$)"), ""),
        (Pattern::any_case(r#"\b(api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|secret(?:[_-]?key)?|password|passwd|private[_-]?key|token)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)"#), "12"),
        (Pattern::any_case(r"\b(password|passwd)(\s+is\s+)\S+"), "12"),
        (Pattern::any_case(r"\bBearer\s+(?!\$\{|<)[A-Za-z0-9._-]{8,}"), "B"),
        (Pattern::any_case(r"([?&](?:api[_-]?key|access[_-]?token|token|password|secret)=)[^&\s]+"), "1"),
        (Pattern::new(r"\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}\b"), ""), (Pattern::new(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b"), ""), (Pattern::new(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"), ""), (Pattern::new(r"\bAKIA[0-9A-Z]{16}\b"), ""),
        (Pattern::new(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b"), ""), (Pattern::new(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), ""),
    ]);
    RULES.iter().fold(text.to_owned(), |t, (p, kept)| p.replace(&t, |f, s| match *kept { "B" => format!("Bearer {REDACTED}"), "12" => f.text(1, s) + &f.text(2, s) + REDACTED, "1" => f.text(1, s) + REDACTED, _ => REDACTED.into() }))
}
/// Redacted first and then cut, so a cut can never leave half a secret.
fn capped(raw: &str, max: f64) -> (String, bool) {
    let text = redact_secrets(raw);
    if js::len(&text) as f64 <= max { (text, false) } else { (js::cut(&text, max as usize), true) }
}
/// The moment in `now`: a number, a date as text or `{now}`. Null is no moment.
fn moment(now: &Value) -> Res<Option<f64>> {
    match now {
        Value::Null => Ok(None),
        Value::Number(n) => Ok(n.as_f64()),
        Value::String(s) => match clock::from_iso(s) { Some(ms) => Ok(Some(ms as f64)), None => fail!("now: unparseable date string") },
        Value::Object(m) if m.contains_key("now") => moment(&m["now"]),
        _ => fail!("now: expected function, Date, number, ISO string, or {{ now }}"),
    }
}
fn iso(ms: Option<&Value>) -> Res<Value> {
    if ms == Some(&Value::Null) { return Ok(Value::Null); }
    clock::iso_of(ms.map_or(f64::NAN, to_number)).map(Value::from).ok_or_else(|| Fail::new("Invalid time value"))
}
fn filled<'a>(v: Option<&'a Value>, field: &str) -> Res<&'a str> { v.and_then(Value::as_str).filter(|s| !js::trim(s).is_empty()).ok_or_else(|| Fail(format!("{field} must be a non-empty string"))) }
fn positive(v: Option<&Value>, fallback: f64, field: &str) -> Res<f64> {
    match v { None | Some(Value::Null) => Ok(fallback), Some(v) => v.as_f64().filter(|f| *f > 0.0).ok_or_else(|| Fail(format!("{field} must be a positive number"))) }
}
fn named(v: Option<&Value>, field: &str) -> Res<String> {
    match v { None | Some(Value::Null) => Ok("unknown".into()), Some(v) if v == "" => Ok("unknown".into()), Some(v) => { let s = js::string(Some(v)); filled(Some(&s.as_str().into()), field)?; Ok(s) } }
}

type Row = Map<String, Value>;
fn number(r: &Row, k: &str) -> f64 { r.get(k).map_or(f64::NAN, to_number) }
/// These fields of a record, where it has them.
fn some(r: &Row, keys: &[&str]) -> Row { keys.iter().filter_map(|k| Some(((*k).to_owned(), r.get(*k)?.clone()))).collect() }
pub struct Traces { config: [f64; 5], clock: Option<Clock>, traces: Vec<Row>, failures: Vec<(String, Vec<Row>)>, next_trace: Value, next_failure: Value }
/// What is live at a place, and how many were removed because their time was over.
pub struct Listed { pub traces: Vec<Value>, pub pruned: usize }

impl Traces {
    /// `options` holds any of the `DEFAULTS`.
    pub fn new(options: &Value, clock: Option<Clock>) -> Res<Self> { Self::build(options, clock, &Value::Null) }
    fn build(options: &Value, clock: Option<Clock>, saved: &Value) -> Res<Self> {
        if !options.is_object() && !options.is_array() { fail!("createTraceStore: options must be an object"); }
        let mut config = [0.0; 5];
        for (into, (key, usual)) in config.iter_mut().zip(DEFAULTS) { *into = positive(options.get(key).or_else(|| saved["config"].get(key)), usual, key)?; }
        let seq = |k: &str| Some(&saved[k]).filter(|n| n.is_number()).cloned().unwrap_or_else(|| 1.into());
        let mut store = Self { config, clock, traces: Vec::new(), failures: Vec::new(), next_trace: seq("nextTraceSeq"), next_failure: seq("nextFailureSeq") };
        let rows = |k: &str| saved[k].as_array().into_iter().flatten().filter_map(Value::as_object).cloned();
        for r in rows("traces") { match store.traces.iter_mut().find(|t| t["id"] == r["id"]) { Some(t) => *t = r, None => store.traces.push(r) } }
        for r in rows("failures") { store.ring(r["locationId"].as_str().unwrap_or("")).push(r); }
        // The cap may have shrunk since this was saved.
        for (_, ring) in &mut store.failures { cap(ring, config[4]); }
        Ok(store)
    }
    /// Opens what `json` gave, as text or as a value. Settings in `options` go before the saved ones.
    pub fn from_json(data: &Value, options: &Value, clock: Option<Clock>) -> Res<Self> {
        let data = match data { Value::String(s) => &js::read(s)?, v => v };
        let (Some(traces), Some(failures)) = (data["traces"].as_array(), data["failures"].as_array()) else { fail!("fromJSON: expected an async-traces object with traces[] and failures[]") };
        let placed = |r: &Value| r["id"].is_string() && r["locationId"].is_string();
        if !traces.iter().all(|r| placed(r) && phrase(&r["phraseId"]).is_some() && r["createdAtMs"].is_number() && r["expiresAtMs"].is_number()) { fail!("fromJSON: malformed trace record"); }
        if !failures.iter().all(|r| placed(r) && r["summary"].is_string()) { fail!("fromJSON: malformed failure record"); }
        Self::build(options, clock, data)
    }
    fn ring(&mut self, place: &str) -> &mut Vec<Row> {
        let at = self.failures.iter().position(|f| f.0 == place).unwrap_or_else(|| { self.failures.push((place.into(), Vec::new())); self.failures.len() - 1 });
        &mut self.failures[at].1
    }
    fn now(&self, given: Option<&Value>) -> Res<Option<f64>> { match given { Some(v) => moment(v), None => Ok(self.clock.as_ref().map(|c| c.now() as f64)) } }
    fn need_now(&self, given: Option<&Value>, who: &str) -> Res<f64> { self.now(given)?.ok_or_else(|| Fail(format!("{who}: a clock is required (pass now, or inject one via createTraceStore({{ now }}))"))) }
    fn view(r: &Row, status: Option<&str>) -> Res<Value> {
        let mut out = some(r, &["id", "locationId", "phraseId"]);
        out.insert("phrase".into(), phrase(&r["phraseId"]).into());
        out.extend(some(r, &["author", "authorKind", "freeText", "truncated", "score", "upvotes", "downvotes"]));
        for (k, from) in [("createdAt", "createdAtMs"), ("expiresAt", "expiresAtMs")] { out.insert(k.into(), iso(r.get(from))?); }
        if let Some(s) = status { out.insert("status".into(), s.into()); }
        Ok(out.into())
    }
    /// `input` is `{locationId, phraseId, freeText, author, authorKind, ttlMs, id, now}`; the first two are needed.
    pub fn leave(&mut self, input: &Value) -> Res<Value> {
        let place = filled(input.get("locationId"), "leave: locationId")?;
        let id = filled(input.get("phraseId"), "leave: phraseId")?;
        if phrase(&input["phraseId"]).is_none() { fail!("leave: unknown phraseId \"{id}\"; agent traces use the preset PHRASES vocabulary"); }
        let raw = ["freeText", "text", "message"].iter().find_map(|k| input.get(k)).unwrap_or(&Value::Null);
        if !raw.is_null() && !raw.is_string() { fail!("leave: freeText must be a string"); }
        let free = raw.as_str().filter(|s| !js::trim(s).is_empty());
        let kind = match &input["authorKind"] { Value::Null => if free.is_some() { "user" } else { "agent" }, k if k == "user" => "user", k if k == "agent" => "agent", _ => fail!("leave: authorKind must be 'user' or 'agent'") };
        if kind == "agent" && free.is_some() { fail!("leave: agent traces are preset-phrase only; free text is for user traces"); }
        let author = named(input.get("author"), "leave: author")?;
        let created = self.need_now(input.get("now"), "leave")?;
        let ttl = positive(input.get("ttlMs"), self.config[0], "leave: ttlMs")?;
        let own = input["id"].is_null();
        let key = if own { format!("trace-{}", js::string(Some(&self.next_trace))) } else { js::string(input.get("id")) };
        if self.traces.iter().any(|t| t["id"] == key) { fail!("leave: trace id \"{key}\" already exists"); }
        if own { self.next_trace = js::num(to_number(&self.next_trace) + 1.0); }
        let (text, cut) = free.map(|f| capped(f, self.config[2])).map_or((None, false), |(t, c)| (Some(t), c));
        let Value::Object(r) = json!({"id": key, "locationId": place, "phraseId": id, "author": author, "authorKind": kind, "freeText": text, "truncated": cut, "score": 0, "upvotes": 0, "downvotes": 0,
            "createdAtMs": js::num(created), "expiresAtMs": js::num(created + ttl)}) else { unreachable!("an object") };
        self.traces.push(r);
        Self::view(&self.traces[self.traces.len() - 1], Some("live"))
    }
    /// `delta` is 1 or -1, also as "+1", "-1", "up" and "down". It lengthens or shortens what is left.
    pub fn rate(&mut self, id: &Value, delta: &Value, now: Option<&Value>) -> Res<Value> {
        let key = js::string(Some(id));
        let Some(at) = self.traces.iter().position(|t| t["id"] == key) else { fail!("rate: no such trace \"{key}\"") };
        let step = if delta.as_f64() == Some(1.0) || delta == "+1" || delta == "up" { 1.0 } else if delta.as_f64() == Some(-1.0) || delta == "-1" || delta == "down" { -1.0 } else { fail!("rate: delta must be +1 or -1") };
        if self.now(now)?.is_some_and(|now| number(&self.traces[at], "expiresAtMs") <= now) { self.traces.remove(at); fail!("rate: trace \"{key}\" has expired and was pruned"); }
        let by = step * self.config[1];
        let r = &mut self.traces[at];
        for (k, by) in [("score", step), (if step > 0.0 { "upvotes" } else { "downvotes" }, 1.0), ("expiresAtMs", by)] { let n = js::num(number(r, k) + by); r.insert(k.into(), n); }
        Self::view(r, None)
    }
    fn prune_at(&mut self, now: f64, place: Option<&str>) -> usize {
        let had = self.traces.len();
        self.traces.retain(|t| place.is_some_and(|p| t["locationId"] != p) || number(t, "expiresAtMs") > now);
        had - self.traces.len()
    }
    /// What is live at a place, best rated first.
    pub fn list(&mut self, place: &Value, now: Option<&Value>) -> Res<Listed> {
        let place = filled(Some(place), "list: locationId")?;
        let now = self.need_now(now, "list")?;
        let pruned = self.prune_at(now, Some(place));
        let mut live: Vec<&Row> = self.traces.iter().filter(|t| t["locationId"] == place).collect();
        let by = |a: &Row, b: &Row, k: &str| number(b, k).partial_cmp(&number(a, k)).unwrap_or(std::cmp::Ordering::Equal);
        live.sort_by(|a, b| by(a, b, "score").then_with(|| by(a, b, "createdAtMs")).then_with(|| plain::by_name(a["id"].as_str().unwrap_or(""), b["id"].as_str().unwrap_or(""))));
        Ok(Listed { traces: live.into_iter().map(|t| Self::view(t, Some("live"))).collect::<Res<_>>()?, pruned })
    }
    /// Removes every trace whose time is over, wherever it is.
    pub fn prune(&mut self, now: Option<&Value>) -> Res<usize> { let now = self.need_now(now, "prune")?; Ok(self.prune_at(now, None)) }
    /// Without a clock it cannot be told whether the trace is live, and its status says so.
    pub fn get(&mut self, id: &Value, now: Option<&Value>) -> Res<Option<Value>> {
        let key = js::string(Some(id));
        let Some(at) = self.traces.iter().position(|t| t["id"] == key) else { return Ok(None) };
        let now = self.now(now)?;
        if now.is_some_and(|now| number(&self.traces[at], "expiresAtMs") <= now) { self.traces.remove(at); return Ok(None); }
        Self::view(&self.traces[at], Some(if now.is_some() { "live" } else { "unknown" })).map(Some)
    }
    fn failure(r: &Row) -> Res<Value> {
        let mut out = some(r, &["id", "kind", "locationId", "agentId", "summary", "truncated"]);
        out.insert("createdAt".into(), iso(r.get("createdAtMs"))?);
        Ok(out.into())
    }
    /// `input` is `{locationId, summary, agentId, now}`. The oldest failure of a full place falls away.
    pub fn record_failure(&mut self, input: &Value) -> Res<Value> {
        let place = filled(input.get("locationId"), "recordFailure: locationId")?;
        let summary = filled(input.get("summary"), "recordFailure: summary")?;
        let agent = named(input.get("agentId"), "recordFailure: agentId")?;
        let created = self.now(input.get("now"))?;
        let ((text, cut), most) = (capped(summary, self.config[3]), self.config[4]);
        let id = format!("failure-{}", js::string(Some(&self.next_failure)));
        self.next_failure = js::num(to_number(&self.next_failure) + 1.0);
        let Value::Object(r) = json!({"id": id, "kind": "bloodstain", "locationId": place, "agentId": agent, "summary": text, "truncated": cut, "createdAtMs": created.map(js::num)}) else { unreachable!("an object") };
        let ring = self.ring(place);
        ring.push(r.clone());
        cap(ring, most);
        Self::failure(&r)
    }
    /// The failures kept at a place, oldest first; with a limit, the newest so many. A limit below one is none.
    pub fn failures_at(&self, place: &Value, limit: Option<f64>) -> Res<Vec<Value>> {
        let place = filled(Some(place), "failuresAt: locationId")?;
        let ring = self.failures.iter().find(|f| f.0 == place).map_or(&[][..], |f| &f.1);
        let last = limit.map(|l| l.floor().max(0.0) as usize).filter(|n| *n > 0).unwrap_or(ring.len());
        ring[ring.len().saturating_sub(last)..].iter().map(Self::failure).collect()
    }
    pub fn json(&self) -> Value {
        let config: Row = DEFAULTS.iter().zip(self.config).map(|((k, _), v)| ((*k).to_owned(), js::num(v))).collect();
        json!({"format": "liminal-async-traces", "version": 1, "config": config, "nextTraceSeq": self.next_trace, "nextFailureSeq": self.next_failure,
            "traces": self.traces, "failures": self.failures.iter().flat_map(|f| f.1.clone()).collect::<Vec<_>>()})
    }
}
fn cap(ring: &mut Vec<Row>, most: f64) { while ring.len() as f64 > most { ring.remove(0); } }
