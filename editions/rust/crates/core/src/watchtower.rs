//! Watchtower (src/core/watchtower.js): what outside checks found, and what follows from it. Nothing
//! here goes on the network. The caller runs the checks and records each result; state, uptime and
//! incidents come from those alone, and the time is always given. A check that could not tell is
//! unknown and never counts as up; no checks at all is unknown too, never 100%; and a monitor whose
//! newest check is older than twice its interval is stale, whatever that check said.
use liminal_base::{fail, js, json, Fail, Res, Value};

pub const MONITOR_KINDS: [&str; 4] = ["http", "tcp", "keyword", "ping"];
#[derive(Clone)]
struct Config { id: String, label: String, kind: &'static str, target: String, interval: f64 }
#[derive(Clone)]
struct Check { ok: Option<bool>, latency: Option<f64>, detail: Option<String>, at: f64 }
#[derive(Clone)]
struct Monitor { config: Config, checks: Vec<Check> }
#[derive(Default)]
pub struct Watchtower(Vec<Monitor>);

fn filled<'a>(v: Option<&'a Value>, name: &str) -> Res<&'a str> { v.and_then(Value::as_str).filter(|s| !js::trim(s).is_empty()).ok_or_else(|| Fail(format!("{name} must be a non-empty string"))) }
fn moment(v: Option<&Value>) -> Res<f64> { v.and_then(Value::as_f64).filter(|f| *f >= 0.0).ok_or_else(|| Fail::new("now must be a finite epoch-milliseconds number (injected clock)")) }
fn text(f: f64) -> String { js::num_text(f) }
impl Config {
    fn read(v: &Value) -> Res<Self> {
        if !v.is_object() { fail!("monitor config must be an object {{ id, label, kind, target, intervalMs }}"); }
        let (id, label) = (filled(v.get("id"), "id")?, filled(v.get("label"), "label")?);
        let Some(kind) = MONITOR_KINDS.into_iter().find(|k| v["kind"] == *k) else { fail!("kind must be one of {}; got {}", MONITOR_KINDS.join(", "), v.get("kind").map_or("undefined".into(), js::stringify)) };
        let target = filled(v.get("target"), "target")?;
        let Some(interval) = v["intervalMs"].as_f64().filter(|f| *f > 0.0) else { fail!("intervalMs must be a positive finite number") };
        Ok(Self { id: id.into(), label: label.into(), kind, target: target.into(), interval })
    }
    fn json(&self) -> Value { json!({"id": self.id, "label": self.label, "kind": self.kind, "target": self.target, "intervalMs": js::num(self.interval)}) }
}
impl Check {
    fn read(v: &Value, at: Option<&Value>) -> Res<Self> {
        if !v.is_object() { fail!("check result must be an object {{ ok, latencyMs?, detail?, now }}"); }
        let ok = match v.get("ok") { Some(Value::Null) => None, Some(Value::Bool(b)) => Some(*b), _ => fail!("ok must be true, false, or null (null = unknown/blocked)") };
        let latency = match &v["latencyMs"] { Value::Null => None, n => match n.as_f64().filter(|f| *f >= 0.0) { Some(f) => Some(f), None => fail!("latencyMs must be a non-negative finite number when supplied") } };
        let detail = match &v["detail"] { Value::Null => None, Value::String(s) => Some(s.clone()), _ => fail!("detail must be a string when supplied") };
        Ok(Self { ok, latency, detail, at: moment(at)? })
    }
    fn json(&self) -> Value { json!({"ok": self.ok, "latencyMs": self.latency.map(js::num), "detail": self.detail, "at": js::num(self.at)}) }
    fn of(&self, id: &str) -> Value { json!({"monitorId": id, "ok": self.ok, "latencyMs": self.latency.map(js::num), "detail": self.detail, "at": js::num(self.at)}) }
}
impl Monitor {
    fn state(&self, now: f64) -> &'static str {
        let Some(last) = self.checks.last() else { return "unknown" };
        if now - last.at > 2.0 * self.config.interval { return "stale"; }
        match last.ok { Some(true) => "up", Some(false) => "down", None => "unknown" }
    }
    /// Refuses a time before the newest check.
    fn not_before(&self, now: f64, full: bool) -> Res<()> {
        let Some(last) = self.checks.last().filter(|c| now < c.at) else { return Ok(()) };
        fail!("now ({}) is earlier than the last check for {}{}", text(now), self.config.id, if full { format!(" ({})", text(last.at)) } else { String::new() })
    }
}
impl Watchtower {
    fn at(&self, id: &Value) -> Res<usize> {
        let id = filled(Some(id), "id")?;
        self.0.iter().position(|m| m.config.id == id).ok_or_else(|| Fail(format!("unknown monitor: {id}")))
    }
    /// `config` is `{id, label, kind, target, intervalMs}`.
    pub fn add_monitor(&mut self, config: &Value) -> Res<Value> {
        let config = Config::read(config)?;
        if self.0.iter().any(|m| m.config.id == config.id) { fail!("duplicate monitor id: {}", config.id); }
        let said = config.json();
        self.0.push(Monitor { config, checks: Vec::new() });
        Ok(said)
    }
    pub fn monitors(&self) -> Vec<Value> { self.0.iter().map(|m| m.config.json()).collect() }
    /// `result` is `{ok, latencyMs, detail, now}`: up, down, or null when the check could not tell.
    pub fn record(&mut self, id: &Value, result: &Value) -> Res<Value> {
        let at = self.at(id)?;
        let check = Check::read(result, result.get("now"))?;
        let m = &mut self.0[at];
        if let Some(last) = m.checks.last().filter(|c| check.at < c.at) { fail!("check for {} at {} is earlier than the previous check at {}", m.config.id, text(check.at), text(last.at)); }
        let said = check.of(&m.config.id);
        m.checks.push(check);
        Ok(said)
    }
    pub fn last_check(&self, id: &Value) -> Res<Option<Value>> { let m = &self.0[self.at(id)?]; Ok(m.checks.last().map(|c| c.of(&m.config.id))) }
    /// `sinceMs` runs from the first check of the newest run of the same result, or from when the data
    /// went stale. `uptimePct` leaves unknown checks out, and is null when nothing is known. With
    /// `options.windowMs` only the checks in that stretch are counted.
    pub fn status(&self, id: &Value, now: Option<&Value>, options: &Value) -> Res<Value> {
        let m = &self.0[self.at(id)?];
        let now = moment(now)?;
        let Value::Object(o) = options else { fail!("status options must be an object") };
        let window = match o.get("windowMs") { None => None, Some(w) => match w.as_f64().filter(|f| *f > 0.0) { Some(f) => Some(f), None => fail!("windowMs must be a positive finite number when supplied") } };
        m.not_before(now, true)?;
        let state = m.state(now);
        let last = m.checks.last();
        let since = last.map(|last| {
            if state == "stale" { return now - (last.at + 2.0 * m.config.interval); }
            now - m.checks.iter().rev().take_while(|c| c.ok == last.ok).last().map_or(last.at, |c| c.at)
        });
        let seen: Vec<&Check> = m.checks.iter().filter(|c| window.is_none_or(|w| c.at >= now - w)).collect();
        let count = |ok| seen.iter().filter(|c| c.ok == Some(ok)).count();
        let (up, down) = (count(true), count(false));
        Ok(json!({"state": state, "sinceMs": since.map(js::num), "lastCheckedAt": last.map(|c| js::num(c.at)),
            "uptimePct": (up + down > 0).then(|| js::num(up as f64 / (up + down) as f64 * 100.0)), "checks": seen.len(), "failures": down}))
    }
    /// Stretches of failed checks, oldest first. One ends at the next check that did not fail: "recovered",
    /// or "unknown" when sight of it was lost. A stretch at the end goes on, and lasts until `now` if given.
    pub fn incidents(&self, id: &Value, now: Option<&Value>) -> Res<Vec<Value>> {
        let m = &self.0[self.at(id)?];
        let now = now.map(|n| moment(Some(n))).transpose()?;
        if let Some(now) = now { m.not_before(now, false)?; }
        let mut out = Vec::new();
        let mut rest = &m.checks[..];
        while let Some(from) = rest.iter().position(|c| c.ok == Some(false)) {
            rest = &rest[from..];
            let n = rest.iter().take_while(|c| c.ok == Some(false)).count();
            let start = rest[0].at;
            let (end, why) = rest.get(n).map_or((None, "ongoing"), |c| (Some(c.at), if c.ok == Some(true) { "recovered" } else { "unknown" }));
            out.push(json!({"monitorId": m.config.id, "startedAt": js::num(start), "endedAt": end.map(js::num), "ongoing": end.is_none(), "durationMs": end.or(now).map(|e| js::num(e - start)), "failures": n, "endReason": why}));
            rest = &rest[n..];
        }
        Ok(out)
    }
    pub fn summary(&self, now: Option<&Value>) -> Res<Value> {
        let now = moment(now)?;
        let mut counts = [("up", 0), ("down", 0), ("unknown", 0), ("stale", 0)];
        for m in &self.0 {
            m.not_before(now, true)?;
            let state = m.state(now);
            for c in &mut counts { if c.0 == state { c.1 += 1; } }
        }
        let [up, down, unknown, stale] = counts.map(|c| c.1);
        Ok(json!({"up": up, "down": down, "unknown": unknown, "stale": stale, "total": self.0.len()}))
    }
    pub fn json(&self) -> Value {
        let all: Vec<Value> = self.0.iter().map(|m| { let mut v = m.config.json(); v["checks"] = m.checks.iter().map(Check::json).collect(); v }).collect();
        json!({"version": 1, "monitors": all})
    }
    /// Takes the place of everything here. All of it is checked first, so a bad snapshot changes nothing.
    pub fn restore(&mut self, data: &Value) -> Res<()> {
        let data = match data { Value::String(s) => &js::read(s)?, v => v };
        let Some(monitors) = data["monitors"].as_array().filter(|_| data.is_object()) else { fail!("watchtower snapshot must be an object with a monitors array") };
        if let Some(v) = data.get("version").filter(|v| v.as_f64() != Some(1.0)) { fail!("unsupported watchtower snapshot version: {}", js::string(Some(v))); }
        let mut made: Vec<Monitor> = Vec::new();
        for entry in monitors {
            if !entry.is_object() { fail!("each monitor in the snapshot must be an object"); }
            let config = Config::read(entry)?;
            if made.iter().any(|m| m.config.id == config.id) { fail!("duplicate monitor id: {}", config.id); }
            let Some(raw) = entry["checks"].as_array() else { fail!("monitor {} in the snapshot must have a checks array", config.id) };
            let checks = raw.iter().map(|c| if c.is_object() { Check::read(c, c.get("at")) } else { fail!("each check for monitor {} must be an object", config.id) }).collect::<Res<Vec<_>>>()?;
            if checks.windows(2).any(|c| c[1].at < c[0].at) { fail!("checks for monitor {} are out of chronological order", config.id); }
            made.push(Monitor { config, checks });
        }
        self.0 = made;
        Ok(())
    }
}
