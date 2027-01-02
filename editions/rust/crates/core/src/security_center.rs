//! What the Security Center shows (src/core/security-center.js), from the world's record and the
//! connection log. It reads and decides nothing: every row names an action that already exists and can
//! only narrow what it has. The harness's own answers are given by the caller, who asks them there.
use crate::net_log::{Address, NetLog};
use liminal_base::pattern::Pattern;
use liminal_base::{js, json, Db, Map, Res, Value};
use std::sync::LazyLock;

const WEEK: i64 = 7 * 86_400_000;
const HOUR: i64 = 3_600_000;
const FAILS: usize = 5;
const REFUSED_AT: usize = 3;
fn s(n: usize) -> &'static str { if n == 1 { "" } else { "s" } }
fn list<'a>(v: &'a Value, k: &str) -> &'a [Value] { v[k].as_array().map_or(&[], Vec::as_slice) }
fn text(v: &Value, k: &str) -> String { js::string(v.get(k)) }

/// Where one provider sends a task's text: whether it leaves this computer, and the words for it.
/// Nothing when its address cannot be read.
fn goes(c: &Value) -> Option<(bool, String)> {
    static LOOPBACK: LazyLock<Pattern> = LazyLock::new(|| Pattern::any_case(r"^(localhost|127(\.\d+){3}|\[::1\])$"));
    match c["kind"].as_str() {
        Some("scripted") => return Some((false, "scripted (not AI): no text is sent".into())),
        Some("worker") => return Some((true, "sends text to a worker computer".into())),
        Some("claude-code") => return Some((true, "sends text off this computer through Claude Code".into())),
        _ => {}
    }
    let at = c["endpoint"].as_str().and_then(Address::read);
    if c["kind"] == "magnitude" || at.as_ref().is_some_and(|a| LOOPBACK.test(&a.host)) { return Some((false, "sends text to a model service on this computer".into())); }
    at.map(|a| (true, format!("sends text to {}", a.place())))
}
fn narrow(label: String, action: &str, args: Value) -> Value { json!({"label": label, "action": action, "args": args}) }
/// `given` is `{agents: [{id, name, provider, fallbacks, level, tools}], plugins: [{id, name, enabled,
/// permissions, unchanged}], workers: [{id, name, status, offers}], services: {weather, discord}}`:
/// `level` is the autonomy record, `tools` the names the runner offers that agent, and a service that was
/// not asked is left out.
pub fn reach(given: &Value) -> Vec<Value> {
    let mut rows = vec![json!({"id": "window", "kind": "window", "name": "The window", "on": true, "narrow": null, "can": ["No network", "No files", "Permission requests are refused"]})];
    let mut endpoints: Vec<String> = Vec::new();
    for a in list(given, "agents") {
        let level = &a["level"];
        let suspended = js::truthy(&level["suspended"]);
        let choices: Vec<(&Value, Option<(bool, String)>)> = std::iter::once(&a["provider"]).chain(list(a, "fallbacks")).map(|c| (c, goes(c))).collect();
        for (c, where_to) in &choices {
            if !where_to.as_ref().is_some_and(|w| w.0) { continue; }
            if let Some(host) = c["endpoint"].as_str().and_then(Address::read).map(|a| a.place()) { if !endpoints.contains(&host) { endpoints.push(host); } }
        }
        let tools = list(a, "tools").iter().map(|t| js::string(Some(t))).collect::<Vec<_>>().join(", ");
        let mut can = vec![format!("Autonomy {}, {}: {}", text(level, "level"), text(level, "name"), text(level, "allows")), format!("Tools offered: {}", if tools.is_empty() { "none" } else { &tools })];
        can.extend(choices.iter().enumerate().map(|(i, (_, w))| format!("{} {}", if i > 0 { "Fallback" } else { "Model" }, w.as_ref().map_or("a fallback that could not be read", |w| &w.1))));
        rows.push(json!({"id": format!("agent:{}", text(a, "id")), "kind": "agent", "name": a["name"], "on": !suspended, "leaves": choices.iter().any(|(_, w)| w.as_ref().is_none_or(|w| w.0)), "can": can,
            "narrow": (!suspended).then(|| narrow(format!("Suspend {}", text(a, "name")), "harnessAutonomySuspend", json!([a["id"], level["revision"], true])))}));
    }
    for p in list(given, "plugins") {
        let unchanged = p["unchanged"] == true;
        let mut can: Vec<Value> = list(p, "permissions").iter().map(|x| x["text"].clone()).collect();
        can.push(if unchanged { "Files match what was installed" } else { "Files do not match what was installed" }.into());
        rows.push(json!({"id": format!("plugin:{}", text(p, "id")), "kind": "plugin", "name": p["name"], "on": p["enabled"], "unchanged": unchanged, "can": can,
            "narrow": js::truthy(&p["enabled"]).then(|| narrow(format!("Turn off {}", text(p, "name")), "harnessPluginEnable", json!([p["id"], false])))}));
    }
    for w in list(given, "workers").iter().filter(|w| w["status"] == "active") {
        rows.push(json!({"id": format!("worker:{}", text(w, "id")), "kind": "worker", "name": w["name"], "on": true, "can": if list(w, "offers").is_empty() { json!(["Not reported"]) } else { w["offers"].clone() },
            "narrow": narrow(format!("Revoke {}", text(w, "name")), "harnessWorkerRevoke", json!([w["id"]]))}));
    }
    for (id, name, can, action) in [("weather", "Weather", "Sends a rounded location to api.open-meteo.com", narrow("Disconnect weather".into(), "weatherDisable", json!([]))), ("discord", "Discord status", "Tells Discord on this computer that the app is open", narrow("Turn Discord off".into(), "presenceSet", json!([{"on": false}])))] {
        // Null: not checked.
        let on = Some(&given["services"][id]).filter(|s| js::truthy(s)).map(|s| js::truthy(&s["on"]));
        rows.push(json!({"id": format!("service:{id}"), "kind": "service", "name": name, "on": on, "can": [can], "narrow": (on == Some(true)).then_some(action)}));
    }
    rows.extend(endpoints.into_iter().map(|host| json!({"id": format!("endpoint:{host}"), "kind": "endpoint", "name": host, "on": true, "narrow": null, "can": ["Receives the text of tasks for agents set to use it"]})));
    rows
}

/// What the alerts are drawn from beside the harness's record: the plugins of `reach` with their
/// `digest`, the record's `seal`, the last `scan` `{at, project, found}` and what was `dismissed`.
#[derive(Default)]
pub struct Signs<'a> { pub plugins: &'a [Value], pub seal: Option<&'a Value>, pub scan: Option<&'a Value>, pub log: Option<&'a NetLog>, pub dismissed: &'a [Value] }
/// The rows of each agent, in the order the agents first come.
fn by_agent(rows: Vec<Map<String, Value>>) -> Vec<(Value, Vec<Map<String, Value>>)> {
    let mut out: Vec<(Value, Vec<Map<String, Value>>)> = Vec::new();
    for r in rows { match out.iter_mut().find(|g| g.0 == r["agent_id"]) { Some(g) => g.1.push(r), None => out.push((r["agent_id"].clone(), vec![r])) } }
    out
}
/// Newest first. `harness` is the world's harness database, which is only read.
pub fn alerts(harness: &Db, signs: &Signs<'_>, now: i64) -> Res<Vec<Value>> { alerts_with(harness, signs, signs.log.map(NetLog::problems).unwrap_or_default(), now) }
/// The same, for whoever keeps the connection log itself and gives what was refused or blocked in it.
pub fn alerts_with(harness: &Db, signs: &Signs<'_>, problems: Vec<Value>, now: i64) -> Res<Vec<Value>> {
    let from = now - WEEK;
    let mut out: Vec<Value> = Vec::new();
    let mut add = |id: String, at: &Value, level: &str, line: String, panel: &str| out.push(json!({"id": id, "at": at, "level": level, "line": line, "open": {"panel": panel}}));
    let names = harness.all("SELECT id,name FROM agents", &[])?;
    let name = |id: &Value| names.iter().find(|r| r["id"] == *id).filter(|r| !r["name"].is_null()).map_or("A former crew member".into(), |r| js::string(r.get("name")));
    let at = |r: &Map<String, Value>| r["at"].as_i64().unwrap_or(0);
    for (agent, rows) in by_agent(harness.all("SELECT id,at,agent_id,data FROM events WHERE type='step.tool' AND at>=? AND json_extract(data,'$.outcome')='refused' ORDER BY id DESC LIMIT 2000", &[from.into()])?) {
        let busy = rows.windows(REFUSED_AT).any(|w| at(&w[0]) - at(&w[REFUSED_AT - 1]) <= HOUR);
        add(format!("refused:{}:{}", js::string(Some(&agent)), rows[0]["id"]), &rows[0]["at"], if busy { "attention" } else { "note" }, format!("{} had {} refused tool call{} in the last 7 days.", name(&agent), rows.len(), s(rows.len())), "crew");
    }
    for (agent, rows) in by_agent(harness.all("SELECT id,at,agent_id,json_extract(data,'$.status') AS status FROM events WHERE type='task.state' AND at>=? AND json_extract(data,'$.status') IN ('done','failed') ORDER BY id DESC LIMIT 5000", &[from.into()])?) {
        if rows.len() >= FAILS && rows[..FAILS].iter().all(|r| r["status"] == "failed") { add(format!("failing:{}:{}", js::string(Some(&agent)), rows[0]["id"]), &rows[0]["at"], "attention", format!("The last {FAILS} finished tasks of {} failed.", name(&agent)), "crew"); }
    }
    for p in signs.plugins.iter().filter(|p| p["unchanged"] != true) { add(format!("plugin:{}:{}", text(p, "id"), js::head(&text(p, "digest"), 12)), &now.into(), "attention", format!("The files of the plugin {} changed or cannot be read.", text(p, "name")), "market"); }
    if let Some(seal) = signs.seal {
        for b in list(seal, "breaks").iter().filter(|b| b["foundAt"].as_i64() >= Some(from)) { add(format!("seal:{}", text(b, "foundAt")), &b["foundAt"], "attention", "The seal over the activity record was found broken.".into(), "station"); }
        if js::truthy(&seal["broken"]) { let b = &seal["broken"]; add(format!("seal:{}", text(b, "foundAt")), &b["foundAt"], "attention", "The seal over the activity record is broken.".into(), "station"); }
    }
    // Kept apart in the log, so ordinary calls cannot push them out.
    let log: Vec<Value> = problems.into_iter().filter(|e| e["at"].as_i64() >= Some(from)).collect();
    let refused: Vec<&Value> = log.iter().filter(|e| e["why"] == "worker-link" && e["result"] == "refused").collect();
    let blocked: Vec<&Value> = log.iter().filter(|e| e["result"] == "blocked").collect();
    let were = |n: usize| if n == 1 { " was" } else { "s were" };
    if let Some(last) = refused.last() { add(format!("handshake:{}", last["at"]), &last["at"], "attention", format!("{} worker link connection{} refused.", refused.len(), were(refused.len())), "relay"); }
    if let Some(last) = blocked.last() { add(format!("blocked:{}", last["at"]), &last["at"], "note", format!("{} connection{} blocked.", blocked.len(), were(blocked.len())), "security"); }
    if let Some(scan) = signs.scan.filter(|s| !list(s, "found").is_empty() && s["at"].as_i64() >= Some(from)) {
        let n = list(scan, "found").len();
        add(format!("secrets:{}", scan["at"]), &scan["at"], "attention", format!("The last scan of {} found {n} possible secret{}.", text(scan, "project"), s(n)), "security");
    }
    out.retain(|a| !signs.dismissed.iter().any(|d| d["id"] == a["id"]));
    out.sort_by_key(|a| std::cmp::Reverse(a["at"].as_i64()));
    Ok(out)
}
/// Null when no log is kept, which the page must say rather than show an empty list.
pub fn connections(log: Option<&NetLog>) -> Value {
    let Some(log) = log else { return Value::Null };
    let mut out = json!({"recent": log.recent(50), "totals": log.totals()});
    if let (Some(o), Value::Object(status)) = (out.as_object_mut(), log.status()) { o.extend(status); }
    out
}
pub fn security_view(given: &Value, harness: &Db, signs: &Signs<'_>, now: i64) -> Res<Value> {
    Ok(json!({"reach": reach(given), "alerts": alerts(harness, signs, now)?, "connections": connections(signs.log)}))
}
