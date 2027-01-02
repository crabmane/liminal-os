//! What the city shows of the app's real activity (src/core/city/live.mjs). Recorded state goes in,
//! numbers and sentences come out. A value the state does not carry is `None` and shown as no reading.
use crate::{data::truthy, types::type_of};
use liminal_base::js::{self, num_text, round};
use serde_json::{json, Value};

type Num = Option<f64>;
const BUSY: [&str; 5] = ["planning", "working", "tool", "collaborating", "testing"];
fn num(v: &Value) -> Num { v.as_f64() }
fn integer(v: &Value) -> Num { v.as_f64().filter(|f| f.fract() == 0.0) }
fn count(v: &Value) -> Num { v.as_array().map(|a| a.len() as f64).or_else(|| integer(v).filter(|n| *n >= 0.0)) }
fn list(v: &Value) -> &[Value] { v.as_array().map_or(&[], Vec::as_slice) }
fn tally(l: &[Value], f: impl Fn(&Value) -> bool) -> f64 { l.iter().filter(|v| f(v)).count() as f64 }

#[derive(Clone, Debug, PartialEq)]
pub struct Inference { pub calls: f64, pub tokens_in: Num, pub tokens_out: Num, pub estimated: bool, pub seconds: Num, pub answering: f64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Card { pub name: String, pub total_mb: Num, pub used_mb: Num, pub busy: Num }
#[derive(Clone, Debug, PartialEq)]
pub struct Machine { pub cpus: Num, pub load: Num, pub load_share: Num, pub memory_share: Num, pub total_mb: Num, pub app_mb: Num, pub uptime_hours: Num, pub measured_at: Option<String> }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Agents { pub total: f64, pub working: f64, pub review: f64, pub held: f64, pub scripted: f64 }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tasks { pub open: f64, pub done: f64, pub listed: f64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Pulse {
    pub inference: Option<Inference>, pub graphics: Option<Vec<Card>>, pub agents: Agents, pub tasks: Tasks, pub approvals: f64, /** Kept, and the newest one's age in days. */ pub backups: Option<(f64, Num)>,
    pub projects: Num, pub departments: Num, pub memories: Num, /** Installed, enabled, running. */ pub plugins: Option<[Num; 3]>, /** Repositories, checks, running. */ pub lab: Option<[Num; 3]>,
    /** Enrolled, online. */ pub workers: Option<(f64, f64)>, pub listening: bool, pub machine: Option<Machine>,
}
/// The app's state as the city reads it: its harness state, its server room and its graphics cards.
/// Each may be null (not loaded, refused, another world).
pub fn pulse_of(state: &Value, machine: &Value, hardware: &Value) -> Option<Pulse> {
    if !state.is_object() && !state.is_array() { return None; }
    let (agents, tasks, sys, used) = (list(&state["agents"]), list(&state["tasks"]), &machine["system"], &machine["harness"]);
    let is = |v: &Value, states: &[&str]| v.as_str().is_some_and(|s| states.contains(&s));
    let by = |states: &[&str]| tally(agents, |a| is(&a["state"], states));
    let three = |v: &Value, k: [&str; 3]| truthy(v).then(|| k.map(|k| count(&v[k])));
    let (cpus, load) = (num(&sys["cpus"]), list(&sys["load"]).first().and_then(num));
    Some(Pulse {
        // An agent is `working` only while its model is asked, so a real one stands for a model answering.
        inference: integer(&used["calls"]).map(|calls| Inference { calls, tokens_in: num(&used["tokensIn"]), tokens_out: num(&used["tokensOut"]), estimated: truthy(&used["estimated"]), seconds: num(&used["modelSeconds"]), answering: tally(agents, |a| is(&a["state"], &["working"]) && !truthy(&a["scripted"])) }),
        graphics: hardware["cards"].as_array().map(|cards| cards.iter().take(16).map(|c| Card {
            name: c["name"].as_str().filter(|n| !n.is_empty()).map_or_else(|| c["vendor"].as_str().filter(|v| !v.is_empty()).map_or("graphics card".into(), |v| format!("{v} graphics card")), str::to_owned),
            total_mb: num(&c["totalMB"]), used_mb: num(&c["usedMB"]), busy: num(&c["busy"]) }).collect()),
        agents: Agents { total: agents.len() as f64, working: by(&BUSY), review: by(&["approval"]), held: by(&["blocked", "failed", "dependencies"]), scripted: tally(agents, |a| truthy(&a["scripted"])) },
        tasks: Tasks { open: tally(tasks, |t| !is(&t["status"], &["done", "failed", "cancelled"])), done: tally(tasks, |t| t["status"] == "done"), listed: tasks.len() as f64 },
        approvals: count(&state["approvals"]).unwrap_or(0.0) + count(&state["automation"]["approvals"]).unwrap_or(0.0) + count(&state["proposals"]).unwrap_or(0.0),
        backups: integer(&machine["backups"]["kept"]).map(|kept| (kept, num(&machine["backups"]["newestDays"]))),
        projects: count(&state["projects"]), departments: count(&state["departments"]), memories: count(&state["memories"]),
        plugins: three(&state["plugins"], ["installed", "enabled", "running"]), lab: three(&state["lab"], ["repos", "checks", "running"]),
        workers: state["workers"].as_array().map(|w| (w.len() as f64, tally(w, |w| truthy(&w["online"])))), listening: truthy(&state["relay"]["listening"]),
        machine: truthy(sys).then(|| {
            let (total, free) = (num(&sys["totalMB"]), num(&sys["freeMB"]));
            Machine { cpus, load, load_share: load.zip(cpus.filter(|c| *c != 0.0)).map(|(l, c)| (l / c).min(1.0)), memory_share: total.filter(|t| *t != 0.0).zip(free).map(|(t, f)| (1.0 - f / t).clamp(0.0, 1.0)),
                total_mb: total, app_mb: num(&machine["app"]["memoryMB"]), uptime_hours: num(&sys["uptimeHours"]), measured_at: machine["measuredAt"].as_str().map(str::to_owned) }
        }),
    })
}
#[derive(Clone, Debug, PartialEq)]
pub struct Reading { pub label: String, pub value: f64, pub unit: &'static str }
/// What one building shows right now. `share` is the part of its windows that are lit.
#[derive(Clone, Debug, PartialEq)]
pub struct Live { pub source: String, pub state: Option<&'static str>, pub share: Num, pub line: String, pub readings: Vec<Reading> }
struct Made { share: Num, state: Option<&'static str>, line: String, readings: Vec<(String, Num, &'static str)> }

fn many(n: f64, one: &str) -> String { count_of(n, one, &format!("{one}s")) }
fn count_of(n: f64, one: &str, more: &str) -> String { format!("{} {}", num_text(n), if n == 1.0 { one } else { more }) }
/// A number in a sentence; the original writes a missing one as "null".
fn say(n: Num) -> String { n.map_or("null".into(), num_text) }
/// `(mb / 1024).toFixed(1)`: JavaScript takes the larger of two equally near tenths, Rust the even one.
fn gb(mb: f64) -> String {
    let v = mb / 1024.0;
    if v > 0.0 && (v * 4.0).rem_euclid(2.0) == 1.0 { return format!("{:.1}", ((v * 10.0).floor() + 1.0) / 10.0); }
    format!("{v:.1}")
}
fn gb_number(mb: f64) -> Num { gb(mb).parse().ok() }
fn card_words(c: &Card) -> String {
    let memory = match (c.total_mb, c.used_mb) { (None, _) => "no memory figure reported".into(), (Some(t), None) => format!("{} GB of graphics memory, use not reported", gb(t)), (Some(t), Some(u)) => format!("{} of {} GB of graphics memory in use", gb(u), gb(t)) };
    format!("{}: {memory}{}.", c.name, c.busy.map_or(String::new(), |b| format!(", {}% busy", num_text(b))))
}
fn made(share: Num, state: &'static str, line: String, readings: Vec<(&str, Num, &'static str)>) -> Option<Made> {
    Some(Made { share, state: Some(state), line, readings: readings.into_iter().map(|(l, v, u)| (l.to_owned(), v, u)).collect() })
}
fn if_any(n: f64, then: &'static str, or: &'static str) -> &'static str { if n != 0.0 { then } else { or } }
fn read(source: &str, p: &Pulse) -> Option<Made> {
    let (a, t) = (p.agents, p.tasks);
    match source {
        "agents" => {
            if a.total == 0.0 { return made(Some(0.02), "quiet", "No agent is on staff.".into(), vec![("Agents", Some(0.0), "")]); }
            let part = |n: f64, words: &str| if n != 0.0 { format!(", {} {words}", num_text(n)) } else { String::new() };
            made(Some(0.06 + 0.7 * a.working / a.total), if a.held != 0.0 { "held" } else { if_any(a.working, "busy", "quiet") },
                format!("{} of {} working{}{}.", num_text(a.working), many(a.total, "agent"), part(a.review, "waiting for you"), part(a.held, "held")),
                vec![("Agents", Some(a.total), ""), ("Working", Some(a.working), ""), ("Waiting for you", Some(a.review), ""), ("Held", Some(a.held), "")])
        }
        "tasks" => made(Some((0.05 + 0.1 * t.open + if a.total != 0.0 { 0.3 * a.working / a.total } else { 0.0 }).min(0.8)), if p.approvals != 0.0 { "attention" } else { if_any(t.open, "busy", "quiet") },
            format!("{}, {} waiting for you.", many(t.open, "open task"), many(p.approvals, "approval")), vec![("Open tasks", Some(t.open), ""), ("Approvals waiting", Some(p.approvals), ""), ("Agents working", Some(a.working), "")]),
        "approvals" => made(Some(if p.approvals != 0.0 { (0.3 + 0.15 * p.approvals).min(0.9) } else { 0.04 }), if_any(p.approvals, "attention", "quiet"),
            if p.approvals != 0.0 { format!("{} waiting for you.", many(p.approvals, "approval")) } else { "Nothing is waiting for you.".into() }, vec![("Approvals waiting", Some(p.approvals), "")]),
        "memory" => { let m = p.memories?; made(Some((0.04 + m / 400.0).min(0.6)), "quiet", format!("{} kept.", count_of(m, "memory", "memories")), vec![("Memories", Some(m), "")]) }
        "backups" => {
            let (kept, days) = p.backups?;
            let line = if kept == 0.0 { "No backup of this world is kept.".into() } else { format!("{} kept, the newest {}.", many(kept, "backup"), days.filter(|d| *d != 0.0).map_or("less than a day old".into(), |d| many(d, "day") + " old")) };
            made(Some(if kept != 0.0 { (0.06 + 0.03 * kept).min(0.6) } else { 0.03 }), if_any(kept, "quiet", "attention"), line, vec![("Backups kept", Some(kept), ""), ("Age of the newest", days.filter(|_| kept != 0.0), "days")])
        }
        "projects" => { let n = p.projects?; made(Some((0.05 + 0.08 * n).min(0.6)), if_any(t.open, "busy", "quiet"), format!("{}, {}.", many(n, "project"), many(t.open, "open task")), vec![("Projects", Some(n), ""), ("Open tasks", Some(t.open), "")]) }
        "lab" => {
            let [repos, checks, running] = p.lab?;
            let (r, n) = (running.unwrap_or(0.0), repos.unwrap_or(0.0));
            made(Some((0.05 + 0.25 * r + 0.02 * n).min(0.8)), if_any(r, "busy", "quiet"), format!("{} running, {} linked.", many(r, "check"), count_of(n, "repository", "repositories")), vec![("Checks running", running, ""), ("Checks recorded", checks, ""), ("Repositories", repos, "")])
        }
        "plugins" => {
            let [installed, enabled, running] = p.plugins?;
            let on = enabled.unwrap_or(0.0);
            made(Some((0.06 + 0.08 * on).min(0.7)), if_any(running.unwrap_or(0.0), "busy", "quiet"), format!("{} installed, {} switched on.", many(installed.unwrap_or(0.0), "plugin"), num_text(on)), vec![("Plugins installed", installed, ""), ("Switched on", enabled, ""), ("Running now", running, "")])
        }
        "relay" => {
            let (enrolled, online) = p.workers?;
            let line = if enrolled != 0.0 { format!("{} of {} online.", num_text(online), many(enrolled, "worker machine")) } else { format!("No worker machine is enrolled.{}", if p.listening { " The relay is listening." } else { "" }) };
            made(Some(if enrolled != 0.0 { 0.08 + 0.6 * online / enrolled } else { 0.03 }), if_any(online, "busy", "quiet"), line, vec![("Worker machines", Some(enrolled), ""), ("Online", Some(online), "")])
        }
        "machine" => {
            let m = p.machine.as_ref()?;
            let pct = |v: Num| v.map(|v| round(v * 100.0));
            let mut words = vec![m.load_share.map_or("Processor load is not reported on this system".into(), |_| format!("Processor load {}%", say(pct(m.load_share))))];
            if m.memory_share.is_some() { words.push(format!("memory {}% in use", say(pct(m.memory_share)))); }
            if let Some(mb) = m.app_mb { words.push(format!("this app {} MB", num_text(mb))); }
            made(m.load_share.map(|l| 0.08 + 0.8 * l).or(m.memory_share.map(|s| 0.08 + 0.5 * s)), if m.load_share.is_some_and(|l| l > 0.85) { "attention" } else { "busy" }, words.join(", ") + ".",
                vec![("Processor load", pct(m.load_share), "%"), ("Memory in use", pct(m.memory_share), "%"), ("Memory of this app", m.app_mb, "MB"), ("Processor cores", m.cpus, ""), ("Up for", m.uptime_hours, "hours")])
        }
        // Lit from memory in use and nothing else: without that figure the windows stay scenery.
        "graphics" => {
            let cards = p.graphics.as_ref()?;
            let sized: Vec<&Card> = cards.iter().filter(|c| c.total_mb.is_some_and(|t| t != 0.0)).collect();
            let measured: Vec<&&Card> = sized.iter().filter(|c| c.used_mb.is_some()).collect();
            let used = (!measured.is_empty()).then(|| measured.iter().filter_map(|c| c.used_mb).sum::<f64>());
            let share = used.map(|u| u / measured.iter().filter_map(|c| c.total_mb).sum::<f64>());
            // Quiet is a reading too: a card whose driver tells nothing about its use has no state.
            let told = share.is_some() || cards.iter().any(|c| c.busy.is_some());
            let state = if !told { None } else if share.is_some_and(|s| s > 0.9) { Some("attention") } else if cards.iter().any(|c| c.busy.is_some_and(|b| b > 0.0)) { Some("busy") } else { Some("quiet") };
            let label = if measured.len() < sized.len() { format!("Graphics memory in use ({} of {} cards report it)", measured.len(), sized.len()) } else { "Graphics memory in use".into() };
            Some(Made { share: share.map(|s| 0.08 + 0.8 * s), state, line: if cards.is_empty() { "No graphics card was reported.".into() } else { cards.iter().map(card_words).collect::<Vec<_>>().join(" ") },
                readings: vec![("Graphics cards".into(), Some(cards.len() as f64), ""), ("Graphics memory".into(), (!sized.is_empty()).then(|| gb_number(sized.iter().filter_map(|c| c.total_mb).sum())).flatten(), "GB"), (label, used.and_then(gb_number), "GB")] })
        }
        "inference" => {
            let i = p.inference.as_ref()?;
            let now = if i.answering != 0.0 { format!(" {} answering now.", count_of(i.answering, "model is", "models are")) } else { String::new() };
            let past = if i.calls != 0.0 { format!("{} tokens in and {} out over {}, {} s of model time, recorded for this world’s tasks{}.", say(i.tokens_in), say(i.tokens_out), many(i.calls, "model call"), say(i.seconds), if i.estimated { " (some counts estimated)" } else { "" }) } else { "No model call is recorded for this world’s tasks.".into() };
            made(Some(if i.answering != 0.0 { 0.3 + 0.2 * i.answering } else if i.calls != 0.0 { 0.08 } else { 0.03 }), if_any(i.answering, "busy", "quiet"), past + &now,
                vec![("Model calls", Some(i.calls), ""), ("Tokens in", i.tokens_in, ""), ("Tokens out", i.tokens_out, ""), ("Model time", i.seconds, "s"), ("Answering now", Some(i.answering), "")])
        }
        _ => None,
    }
}
/// What a building of a type shows, or nothing when it has no live source or nothing is known:
/// the view words that as "No live reading" and draws scenery windows.
pub fn live_of(kind: &str, pulse: Option<&Pulse>) -> Option<Live> {
    let source = type_of(kind)?.live.clone()?;
    let m = read(&source, pulse?)?;
    Some(Live { source, state: m.state, share: m.share.map(|s| round(s.clamp(0.0, 1.0) * 100.0) / 100.0), line: m.line, readings: m.readings.into_iter().filter_map(|(label, v, unit)| Some(Reading { label, value: v?, unit })).collect() })
}
/// What the city shows of a pulse, as one text: two that are the same need nothing drawn again.
pub fn pulse_key(pulse: Option<&Pulse>) -> String {
    let Some(p) = pulse else { return String::new() };
    let (n, or) = (|v: Num| v.map_or(Value::Null, js::num), |v: Num| v.unwrap_or(0.0));
    let tenth = |v: Num| js::num(js::round(or(v) * 10.0));
    let (a, t) = (&p.agents, &p.tasks);
    let cards = p.graphics.as_ref().map(|c| c.iter().map(|c| json!([c.name, n(c.total_mb), c.used_mb.map(|u| js::num(js::round(u / c.total_mb.filter(|t| *t != 0.0).unwrap_or(1.0) * 10.0))), c.busy.map(|b| b > 0.0)])).collect::<Vec<_>>());
    js::stringify(&json!([
        { "total": js::num(a.total), "working": js::num(a.working), "review": js::num(a.review), "held": js::num(a.held), "scripted": js::num(a.scripted) }, { "open": js::num(t.open), "done": js::num(t.done), "listed": js::num(t.listed) }, js::num(p.approvals), n(p.projects), n(p.memories),
        p.plugins.map(|[i, e, r]| json!({ "installed": n(i), "enabled": n(e), "running": n(r) })), p.backups.map(|(k, d)| json!({ "kept": js::num(k), "newestDays": n(d) })), p.lab.map(|[r, c, u]| json!({ "repos": n(r), "checks": n(c), "running": n(u) })), p.workers.map(|(e, o)| json!({ "enrolled": js::num(e), "online": js::num(o) })),
        p.machine.as_ref().map(|m| json!([tenth(m.load_share), tenth(m.memory_share)])), p.inference.as_ref().map(|i| json!([js::num(i.calls), n(i.tokens_in), n(i.tokens_out), js::num(i.answering)])), cards]))
}
