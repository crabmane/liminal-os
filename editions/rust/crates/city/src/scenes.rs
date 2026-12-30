//! The city at work (src/core/city/scenes.mjs). A scene is what a building shows for something the app
//! recorded: two agents with tasks running in one project, a task that failed, the memories kept, the
//! tokens the listed tasks used. It is on only while the record says so, says in words what it stands
//! for, and is never made to look busy. A value the state does not carry is left out.
use crate::{generate::Building, live::{live_of, Pulse}, people::Person, types::type_of};
use liminal_base::{clock, js};
use serde_json::Value;

const BUSY: [&str; 5] = ["planning", "working", "tool", "collaborating", "testing"];
const DONE: [&str; 3] = ["done", "failed", "cancelled"];
const DAY: f64 = 86_400_000.0;
fn list(v: &Value) -> Vec<&Value> { v.as_array().map_or(Vec::new(), |a| a.iter().filter(|x| x.is_object() || x.is_array()).collect()) }
fn whole(v: &Value) -> f64 { v.as_f64().filter(|n| *n >= 0.0).map_or(0.0, f64::floor) }
fn is(v: &Value, any: &[&str]) -> bool { v.as_str().is_some_and(|s| any.contains(&s)) }
/// Text of the app's records as a card shows it: nothing that breaks a line or turns the reading direction.
pub(crate) fn clean(v: &Value, n: usize) -> String {
    let turns = |c: char| c < ' ' || c == '\x7f' || ('\u{202a}'..='\u{202e}').contains(&c) || ('\u{2066}'..='\u{2069}').contains(&c);
    js::head(js::trim(&v.as_str().unwrap_or("").replace(turns, " ")), n).to_owned()
}
fn or(text: String, other: &str) -> String { if text.is_empty() { other.to_owned() } else { text } }
/// The moment a record names, in milliseconds.
fn when(v: &Value) -> Option<f64> { v.as_f64().or_else(|| { let s = v.as_str()?; clock::from_iso(s).or_else(|| clock::from_iso(&(s.strip_suffix('Z')?.to_owned() + ".000Z"))).map(|n| n as f64) }) }
fn finished(t: &Value) -> Option<f64> { when(if t["finishedAt"].is_null() { &t["updatedAt"] } else { &t["finishedAt"] }) }
fn many(n: usize, one: &str) -> String { format!("{n} {one}{}", if n == 1 { "" } else { "s" }) }
/// 12400 as "12,400", the same on every system.
pub fn grouped(n: f64) -> String {
    let digits = js::num_text(if n >= 0.0 && n.is_finite() { n.floor() } else { 0.0 });
    let mut out = String::with_capacity(digits.len() + digits.len() / 3);
    for (i, c) in digits.chars().enumerate() { if i > 0 && (digits.len() - i) % 3 == 0 { out.push(','); } out.push(c); }
    out
}
fn listed(names: Vec<String>, max: usize) -> String {
    let more = names.len().saturating_sub(max);
    let mut all: Vec<_> = names.into_iter().take(max).collect();
    if more > 0 { all.push(format!("{more} more")); }
    let last = all.pop().unwrap_or_default();
    if all.is_empty() { last } else { format!("{} and {last}", all.join(", ")) }
}

/// What each kind of scene is, and the building types it shows at. A board shows wherever agents work.
pub const SCENE_KINDS: [&str; 6] = ["meeting", "office", "alert", "archive", "budget", "board"];
pub const SCENE_HOMES: [(&str, &[&str]); 5] = [("meeting", &["planning_rooms"]), ("office", &["research_lab", "research_terminals"]), ("alert", &["network_operations", "operations_center"]), ("archive", &["archive_warehouse", "memory_bank"]), ("budget", &["treasury"])];
#[derive(Clone, Debug, PartialEq)]
pub struct Meeting { pub project_id: String, pub project: String, pub agents: Vec<String> }
#[derive(Clone, Debug, PartialEq)]
pub struct Office { pub project_id: String, pub project: String, pub open: usize, pub agent_ids: Vec<String> }
#[derive(Clone, Debug, PartialEq)]
pub struct Used { pub id: String, pub name: String, pub tokens: f64, pub tasks: usize }
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Usage { pub tokens: f64, pub tokens_in: f64, pub tokens_out: f64, pub estimated: bool, pub tasks: usize, pub by_agent: Vec<Used> }
/// What the record says, counted once.
#[derive(Clone, Debug, PartialEq)]
pub struct Scenes { pub meetings: Vec<Meeting>, pub offices: Vec<Office>, /** Tasks that failed within the last day, and the latest one's title. */ pub alerts: (usize, Option<String>), pub memories: Option<f64>, pub usage: Usage, pub listed: usize }

/// `state` is the harness's state; `now`, in milliseconds, is what a failed task is recent against.
pub fn scenes_of(state: &Value, now: f64) -> Option<Scenes> {
    if !crate::people::known(state) { return None; }
    let (agents, tasks) = (list(&state["agents"]), list(&state["tasks"]));
    let named = |v: Vec<&Value>, other: &str| v.iter().filter_map(|p| Some((p["id"].as_str()?.to_owned(), or(clean(&p["name"], 40), other)))).collect::<Vec<_>>();
    // The last of two with one id counts, as in the original's table.
    fn of<'a>(all: &'a [(String, String)], id: &Value) -> Option<&'a str> { let id = id.as_str()?; all.iter().rev().find(|p| p.0 == id).map(|p| p.1.as_str()) }
    let (projects, staff) = (named(list(&state["projects"]), "A project"), named(agents.clone(), "Unnamed agent"));
    let busy = |id: &Value| agents.iter().any(|a| a["id"] == *id && is(&a["state"], &BUSY));
    // A meeting: two or more agents whose recorded state is a working one, each with a task running in the
    // same project. A task that is queued or waits is open, but nobody is working on it.
    let (mut meetings, mut offices) = (Vec::<Meeting>::new(), Vec::<Office>::new());
    let mut met: Vec<Vec<&str>> = Vec::new();
    for t in tasks.iter().filter(|t| !is(&t["status"], &DONE)) {
        let (Some(project), Some(id)) = (of(&projects, &t["projectId"]), t["projectId"].as_str()) else { continue };
        let who = t["agentId"].as_str().filter(|_| of(&staff, &t["agentId"]).is_some());
        let at = offices.iter().position(|o| o.project_id == id).unwrap_or_else(|| { offices.push(Office { project_id: id.into(), project: project.into(), open: 0, agent_ids: Vec::new() }); offices.len() - 1 });
        offices[at].open += 1;
        if let Some(w) = who { if !offices[at].agent_ids.iter().any(|a| a == w) { offices[at].agent_ids.push(w.into()); } }
        let Some(w) = who.filter(|_| t["status"] == "running" && busy(&t["agentId"])) else { continue };
        let at = meetings.iter().position(|m| m.project_id == id).unwrap_or_else(|| { meetings.push(Meeting { project_id: id.into(), project: project.into(), agents: Vec::new() }); met.push(Vec::new()); meetings.len() - 1 });
        if !met[at].contains(&w) { met[at].push(w); meetings[at].agents.push(of(&staff, &t["agentId"]).unwrap_or("").into()); }
    }
    meetings.retain(|m| m.agents.len() >= 2);
    let mut failed: Vec<_> = tasks.iter().filter(|t| t["status"] == "failed").filter_map(|t| Some((finished(t)?, *t))).filter(|(at, _)| now - at >= 0.0 && now - at < DAY).collect();
    failed.sort_by(|a, b| b.0.total_cmp(&a.0));
    // The tokens the listed tasks recorded, by agent. An estimate is said to be one.
    let mut usage = Usage::default();
    for t in &tasks {
        let (i, o) = (whole(&t["usage"]["tokensIn"]), whole(&t["usage"]["tokensOut"]));
        if i == 0.0 && o == 0.0 { continue; }
        usage.tokens_in += i; usage.tokens_out += o; usage.tasks += 1; usage.estimated |= t["usage"]["estimated"] == true;
        let (Some(id), Some(name)) = (t["agentId"].as_str(), of(&staff, &t["agentId"])) else { continue };
        let at = usage.by_agent.iter().position(|r| r.id == id).unwrap_or_else(|| { usage.by_agent.push(Used { id: id.into(), name: name.into(), tokens: 0.0, tasks: 0 }); usage.by_agent.len() - 1 });
        usage.by_agent[at].tokens += i + o; usage.by_agent[at].tasks += 1;
    }
    usage.tokens = usage.tokens_in + usage.tokens_out;
    usage.by_agent.sort_by(|a, b| b.tokens.total_cmp(&a.tokens).then_with(|| js::cmp(&a.name, &b.name)));
    let memories = state["memories"].as_f64().filter(|n| *n >= 0.0 && n.fract() == 0.0);
    Some(Scenes { meetings, offices, alerts: (failed.len(), failed.first().map(|f| or(clean(&f.1["title"], 60), "An untitled task"))), memories, usage, listed: tasks.len() })
}

/// `short` goes on the building's sign while the scene is on; `line` is the whole sentence, for the card
/// and for a screen reader.
#[derive(Clone, Debug, PartialEq)]
pub struct Scene { pub kind: &'static str, pub on: bool, pub short: Option<String>, pub line: String, /** On a board, a row for each agent who works here. */ pub rows: Vec<Used> }
/// The scenes one building shows. `people` says who works where.
pub fn scenes_at(b: &Building, s: &Scenes, people: &[Person]) -> Vec<Scene> {
    let mut out = Vec::new();
    let mut add = |kind, short: Option<String>, line| out.push(Scene { kind, on: short.is_some(), short, line, rows: Vec::new() });
    for kind in SCENE_HOMES.iter().filter(|h| h.1.contains(&b.kind.as_str())).map(|h| h.0) {
        match kind {
            "meeting" => { let m = &s.meetings; add(kind, m.first().map(|f| format!("meeting: {}{}", f.project, if m.len() > 1 { format!(" and {} more", m.len() - 1) } else { String::new() })),
                if m.is_empty() { "No two agents are working on the same project right now.".into() } else { m.iter().map(|x| format!("{} are working on {}.", listed(x.agents.clone(), 3), x.project)).collect::<Vec<_>>().join(" ") }); }
            "office" => { let o = &s.offices; add(kind, (!o.is_empty()).then(|| format!("open: {}", many(o.len(), "project"))),
                if o.is_empty() { "No project has an open task.".into() } else { format!("Open tasks: {}.", listed(o.iter().map(|x| format!("{} ({})", x.project, x.open)).collect(), 4)) }); }
            "alert" => { let (n, latest) = &s.alerts; add(kind, (*n > 0).then(|| many(*n, "failed task")),
                latest.as_ref().map_or("No task failed in the last day.".into(), |t| format!("{} failed in the last day. The latest: “{t}”.", many(*n, "task")))); }
            "archive" => if let Some(n) = s.memories { let words = format!("{} {}", grouped(n), if n == 1.0 { "memory" } else { "memories" }); add(kind, (n > 0.0).then(|| words.clone()), words + " kept."); },
            _ => { let (u, last) = (&s.usage, many(s.listed, "task")); add("budget", (u.tokens > 0.0).then(|| grouped(u.tokens) + " tokens"),
                if u.tokens > 0.0 { format!("The last {last} used {} tokens ({} in, {} out){}.", grouped(u.tokens), grouped(u.tokens_in), grouped(u.tokens_out), if u.estimated { ". Some of these counts are estimates" } else { "" }) } else { format!("No token use is recorded in the last {last}.") }); }
        }
    }
    // The board of a workplace: what each agent who works here used, in the listed tasks.
    let rows: Vec<_> = people.iter().filter(|p| p.work_id == b.id).map(|p| s.usage.by_agent.iter().find(|r| r.id == p.id).cloned().unwrap_or_else(|| Used { id: p.id.clone(), name: p.name.clone(), tokens: 0.0, tasks: 0 })).collect();
    if !rows.is_empty() {
        let on = rows.iter().any(|r| r.tokens > 0.0);
        let row = |r: &Used| if r.tokens > 0.0 { format!("{} {} tokens in {}", r.name, grouped(r.tokens), many(r.tasks, "task")) } else { format!("{} nothing recorded", r.name) };
        out.push(Scene { kind: "board", on, short: None, line: if on { format!("On the board: {}.", listed(rows.iter().map(row).collect(), 6)) } else { "On the board: no token use is recorded for anyone who works here.".into() }, rows });
    }
    out
}

// ---- the map's overlays ----
/// One question asked of the whole city at once, answered in colour on the map with a legend in words.
/// A building the question does not concern keeps its own colour.
pub const OVERLAYS: [(&str, &str); 4] = [("none", "No overlay"), ("projects", "Projects"), ("infrastructure", "Infrastructure"), ("usage", "Usage")];
const PROJECT_COLORS: [&str; 8] = ["#7fe9ff", "#ffd166", "#ff8fa3", "#9bf6a5", "#c9a7ff", "#ffb37a", "#8fb8ff", "#f4f1e6"];
const INFRA: [(&str, &str, &str); 4] = [("quiet", "#6f8fb3", "Quiet"), ("busy", "#5ad17a", "Busy"), ("attention", "#ffb454", "Needs a look"), ("none", "#59606b", "No reading right now")];
const INFRA_SOURCES: [&str; 6] = ["machine", "graphics", "inference", "relay", "plugins", "lab"];
const USAGE_STEPS: [&str; 4] = ["#6b5a2a", "#a3842f", "#d9ae3a", "#ffd95a"];
#[derive(Clone, Debug, PartialEq)]
pub struct Entry { pub building: String, pub color: &'static str, pub line: String }
#[derive(Clone, Debug, PartialEq)]
pub struct Overlay { pub kind: &'static str, pub title: &'static str, pub entries: Vec<Entry>, /** A colour, or none for a line that only says why there are no colours. */ pub legend: Vec<(Option<&'static str>, String)> }
/// None for no overlay.
pub fn overlay_of(kind: &str, scenes: Option<&Scenes>, pulse: Option<&Pulse>, people: &[Person], buildings: &[Building]) -> Option<Overlay> {
    let work = |id: &str| people.iter().rev().find(|p| p.id == id).map(|p| p.work_id.clone());
    let (mut entries, mut legend) = (Vec::<Entry>::new(), Vec::new());
    let title = match kind {
        "projects" => {
            let offices = scenes.map_or(&[][..], |s| &s.offices);
            for (o, color) in offices.iter().zip(PROJECT_COLORS.into_iter().cycle()) {
                let mut homes: Vec<String> = Vec::new();
                for id in o.agent_ids.iter().filter_map(|a| work(a)) { if !homes.contains(&id) { homes.push(id); } }
                legend.push((Some(color), format!("{} · {}{}", o.project, many(o.open, "open task"), if homes.is_empty() { " · nobody on staff is on it" } else { "" })));
                for building in homes { match entries.iter_mut().find(|e| e.building == building) { Some(e) => e.line += &format!(" Also {}.", o.project), None => entries.push(Entry { building, color, line: format!("Agents who work here have open tasks in {}.", o.project) }) } }
            }
            if offices.is_empty() { legend.push((None, if scenes.is_some() { "No project has an open task." } else { "Nothing is recorded yet." }.into())); }
            "Projects with open tasks, by where their agents work"
        }
        "infrastructure" => {
            for b in buildings.iter().filter(|b| type_of(&b.kind).is_some_and(|t| t.live.as_ref().is_some_and(|l| INFRA_SOURCES.contains(&l.as_str())))) {
                let reading = live_of(&b.kind, pulse);
                let state = reading.as_ref().and_then(|r| r.state).map_or("none", |s| if INFRA.iter().any(|i| i.0 == s) { s } else { "busy" });
                entries.push(Entry { building: b.id.clone(), color: INFRA.iter().find(|i| i.0 == state).map_or("", |i| i.1), line: reading.map_or("No live reading right now.".into(), |r| r.line) });
            }
            legend.extend(INFRA.map(|i| (Some(i.1), i.2.to_owned())));
            "This computer, model use, the relay, plugins and checks"
        }
        "usage" => {
            let mut sums: Vec<(String, f64, Vec<&Used>)> = Vec::new();
            for r in scenes.map_or(&[][..], |s| &s.usage.by_agent) {
                let Some(id) = work(&r.id) else { continue };
                match sums.iter_mut().find(|s| s.0 == id) { Some(s) => { s.1 += r.tokens; s.2.push(r); } None => sums.push((id, r.tokens, vec![r])) }
            }
            let top = sums.iter().fold(0.0f64, |m, s| m.max(s.1));
            for (building, n, list) in sums {
                let step = (n / top * 4.0 - 1e-9).floor().clamp(0.0, 3.0) as usize;
                entries.push(Entry { building, color: USAGE_STEPS[step], line: format!("{} tokens: {}.", grouped(n), listed(list.iter().map(|r| format!("{} {}", r.name, grouped(r.tokens))).collect(), 5)) });
            }
            if top > 0.0 { for (i, c) in USAGE_STEPS.into_iter().enumerate() { legend.push((Some(c), if i == 3 { format!("Up to {} tokens", grouped(top)) } else { format!("Up to {}", grouped(js::round(top * (i + 1) as f64 / 4.0))) })); } }
            else { legend.push((None, scenes.map_or("Nothing is recorded yet.".into(), |s| format!("No token use is recorded in the last {}.", many(s.listed, "task"))))); }
            "Tokens the listed tasks used, by where the agents work"
        }
        _ => return None,
    };
    Some(Overlay { kind: OVERLAYS.iter().find(|o| o.0 == kind)?.0, title, entries, legend })
}
