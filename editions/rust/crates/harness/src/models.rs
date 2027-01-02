//! The Model Lab: which models an agent may use, in the owner's order, and where each one runs. Rust
//! counterpart of `src/harness/models.js`.
//!
//! An agent has the one model the owner chose, and up to three more to fall back to when the one
//! before cannot be reached. Nothing is routed to a model the owner did not put on that list, and one
//! that sends a task's text off this computer needs the owner to say so in the same call.
//!
//! A check asks a provider which models it has. It sends no prompt and no task text, and a key never
//! appears in a result, an event or an error.
use crate::events::{About, TERMINAL};
use crate::index::{text, whole, Harness, Row};
use crate::providers;
use liminal_base::{fail, js, json, Db, Map, Res, Value};

pub const MAX_FALLBACKS: usize = 3;
const STALE: &str = "This route changed since you opened it. Reload and try again.";

/// Where a provider runs: "here", on another machine of the owner's ("worker"), or at a service
/// ("cloud"). Only "here" keeps a task's text on this computer.
pub fn place(c: &Value) -> &'static str {
    match c["kind"].as_str() { Some("worker") => "worker", Some("claude-code") => "cloud", Some("openai-compatible") if c["remote"] == true => "cloud", _ => "here" }
}
fn place_name(place: &str) -> &'static str { match place { "worker" => "on another machine of yours", "cloud" => "at a service on the internet", _ => "on this computer" } }
/// One model at one place, as the record names it.
fn key(c: &Value) -> String {
    js::stringify(&if c["kind"] == "worker" { json!([c["kind"], c["worker"], c["provider"]["kind"], c["provider"]["model"]]) } else { json!([c["kind"], c["model"], c["endpoint"]]) })
}

impl Harness {
    fn route_row(&self, agent: &str) -> Res<Row> {
        match self.row("SELECT id, name, provider, fallbacks, file_revision, fired_at FROM agents WHERE id=?", &[agent.into()])? { Some(r) => Ok(r), None => fail!("No such agent.") }
    }
    /// The latest answer recorded for each model of this agent.
    fn checked(&self, agent: &str) -> Res<Map<String, Value>> {
        let mut last = Map::new();
        for e in self.rows("SELECT data, at FROM events WHERE type='provider.health' AND agent_id=? ORDER BY id DESC LIMIT 40", &[agent.into()])? {
            let d: Value = serde_json::from_str(&text(&e, "data"))?;
            let Some(k) = d["target"].as_str().filter(|k| !last.contains_key(*k)) else { continue };
            let ok = match d["ok"].as_str() { Some("yes") => Value::Bool(true), Some("no") => Value::Bool(false), _ => Value::Null };
            last.insert(k.into(), json!({ "ok": ok, "ms": d["ms"], "message": d["message"], "at": e["at"] }));
        }
        Ok(last)
    }
    /// The models an agent may use, in order, each with where it runs and what the record says of it.
    /// A setting holds the name of a key's variable, never a key.
    pub fn route(&self, agent: &str) -> Res<Value> {
        let r = self.route_row(agent)?;
        let last = self.checked(agent)?;
        let primary: Value = serde_json::from_str(&text(&r, "provider"))?;
        let one = |c: &Value| match providers::validate(c) {
            Ok(v) => { let p = place(&v); json!({ "kind": v["kind"], "label": providers::label(&v), "model": providers::base(&v)["model"], "where": p, "place": place_name(p), "scripted": providers::is_scripted(&v), "config": v, "health": last.get(&key(&v)) }) }
            Err(e) => json!({ "kind": c.get("kind").filter(|k| !k.is_null()).map_or("?".into(), |k| k.as_str().map_or_else(|| js::stringify(k), Into::into)), "label": "a setting this build refuses", "model": null, "where": "here", "place": place_name("here"), "scripted": false, "problem": e.0, "health": null }),
        };
        let fallbacks: Vec<Value> = self.fallbacks(agent)?.iter().map(one).collect();
        Ok(json!({ "agentId": r["id"], "name": r["name"], "onStaff": r["fired_at"].is_null(), "revision": r["file_revision"], "primary": one(&primary), "fallbacks": fallbacks, "max": MAX_FALLBACKS }))
    }
    pub fn routes(&self) -> Res<Vec<Value>> { self.rows("SELECT id FROM agents WHERE fired_at IS NULL ORDER BY created_at", &[])?.iter().map(|a| self.route(&text(a, "id"))).collect() }
    /// Calls that had to move to the next model on a route, newest first.
    pub fn moved_calls(&self, limit: i64) -> Res<Vec<Value>> {
        self.rows("SELECT e.data, e.at, e.task_id, a.name, t.title FROM events e LEFT JOIN agents a ON a.id=e.agent_id LEFT JOIN tasks t ON t.id=e.task_id
            WHERE e.type='route.fallback' ORDER BY e.id DESC LIMIT ?", &[limit.clamp(1, 100).into()])?.iter().map(|e| {
            let mut d: Map<String, Value> = serde_json::from_str(&text(e, "data"))?;
            for (k, v) in [("at", "at"), ("agentName", "name"), ("taskId", "task_id"), ("taskTitle", "title")] { d.insert(k.into(), e[v].clone()); }
            Ok(d.into())
        }).collect()
    }
    /// Replaces an agent's fallbacks. `off_device` is the owner saying that one may send a task's
    /// text off this computer, for an agent whose own model runs here.
    pub fn set_fallbacks(&self, agent: &str, list: &Value, expected: &Value, off_device: bool) -> Res<Value> {
        let Some(list) = list.as_array().filter(|l| l.len() <= MAX_FALLBACKS) else { fail!("An agent has at most {MAX_FALLBACKS} fallbacks.") };
        self.events.transaction(|| {
            let a = self.active_agent(agent)?;
            crate::check::current(whole(&self.route_row(agent)?, "file_revision"), expected, STALE)?;
            if a.scripted { fail!("{} runs a script, not a model, so it has nothing to fall back from.", a.name); }
            let primary = providers::validate(&a.provider)?;
            let (mut seen, mut clean) = (vec![key(&primary)], Vec::new());
            for (i, c) in list.iter().enumerate() {
                let v = providers::validate(c)?;
                if providers::is_scripted(&v) { fail!("A script is not a model. It cannot stand in for one."); }
                if seen.contains(&key(&v)) { fail!("Fallback {} is the same model as one before it on this route.", i + 1); }
                seen.push(key(&v));
                clean.push(v);
            }
            let off = clean.iter().find(|c| place(c) != "here");
            if let Some(off) = off {
                if place(&primary) == "here" && !off_device { fail!("{}'s own model runs on this computer. {} would send the task's text off it. Say that you allow this, or choose a model on this computer.", a.name, providers::label(off)); }
                // A contact's record handed over for models here only stays here: while such a task is
                // open, no model elsewhere joins the route, allowed or not.
                for t in self.rows(&format!("SELECT id FROM tasks WHERE agent_id=? AND status NOT IN ('{}')", TERMINAL.join("','")), &[agent.into()])? {
                    if self.contact_held(&text(&t, "id"))?.is_some_and(|h| !h.off_device) { fail!("{} has an open task that was handed a contact's record for models on this computer only. Finish or cancel it before adding a model that runs elsewhere.", a.name); }
                }
            }
            self.run("UPDATE agents SET fallbacks=?, file_revision=file_revision+1 WHERE id=?", &[js::stringify(&clean.clone().into()).into(), agent.into()])?;
            self.events.append("route.saved", json!({ "fallbacks": clean.len(), "offDevice": off.is_some() }), About::agent(agent))?;
            self.route(agent)
        })
    }
    /// Whether any model this agent may use runs off this computer, or cannot be placed.
    pub(crate) fn off_device(&self, agent: &str) -> Res<bool> {
        let own = self.agent(agent)?.provider;
        Ok(std::iter::once(own).chain(self.fallbacks(agent)?).any(|c| providers::validate(&c).map_or(true, |v| place(&v) != "here")))
    }
    /// Asks every provider on an agent's route whether it can be reached, and records each answer. It
    /// waits for each, up to four seconds, so it belongs on a thread of its own.
    pub fn check_models(&self, agent: &str) -> Res<Value> { self.check_models_within(agent, &self.keys(), None) }
    pub fn check_models_within(&self, agent: &str, keys: &providers::Keys, timeout_ms: Option<i64>) -> Res<Value> {
        let own: Value = serde_json::from_str(&text(&self.route_row(agent)?, "provider"))?;
        for c in std::iter::once(own).chain(self.fallbacks(agent)?) {
            let Ok(c) = providers::validate(&c) else { continue };
            let (ok, ms, message) = providers::health(&c, keys, timeout_ms)?;
            let model = providers::base(&c)["model"].as_str().unwrap_or("-");
            let ok = match ok { Some(true) => "yes", Some(false) => "no", None => "unknown" };
            self.events.transaction(|| self.events.append("provider.health", json!({ "provider": c["kind"], "model": model, "target": key(&c), "ok": ok, "ms": ms, "message": js::head(&message, 300) }), About::agent(agent)))?;
        }
        self.route(agent)
    }
}

/// A restored backup's fallbacks could send a task's text to another machine on the word of a file.
/// They are dropped, and the owner sets the routes again.
pub fn restore_models(db: &Db) -> Res<()> { db.exec("UPDATE agents SET fallbacks='[]'") }
