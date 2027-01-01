//! Command Mode: the colony's agents. Everything here is read from the harness (agents, tasks, tool
//! calls, approvals, events); nothing is shown as progress that the harness did not record.
//! Counterpart of `src/ui/command-panel.mjs`.
use super::parts::*;
use super::shared::{goes_word, off};
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, json, Res, Value};
use liminal_harness::avatar::PARTS;
use liminal_harness::events::Event;
use liminal_harness::index::{Agent, Approval, Project, Task, ToolCall};
use liminal_harness::providers;
use liminal_station::sprites;
use std::collections::HashMap;

const COLUMNS: [&str; 5] = ["Queued", "Working", "Waiting for you", "Done", "Stopped"];
const PRIORITY: [(&str, &str); 3] = [("low", "Low"), ("normal", "Normal"), ("high", "High")];
pub const SCRIPTED: &str = "Scripted demo (not AI)";
const STARTERS: [(&str, &str); 3] = [("June", "Archivist"), ("Kit", "Engineer"), ("Moss", "Sentinel")];

/// The provider that uses no model: a fixed walk through the tools, so the approval flow can be
/// seen without a model. The words are those of `DEMO_SCRIPT` in src/harness/desktop.js.
pub fn demo() -> Value {
    json!({ "kind": "scripted", "script": [
        { "say": "Looking at the workspace first.", "tool": { "name": "list_files", "arguments": { "path": "." } } },
        { "say": "I will leave a short log for the colony.", "tool": { "name": "write_file", "arguments": { "path": "colony-log.md", "content": "# Colony log\n\nThis file was written by the scripted demo (not AI) after you approved it.\n" } } },
        { "say": "Scripted demo finished. No model was used." },
    ] })
}

// The model an agent answers through

/// What the window offers. A worker machine, Magnitude and Claude Code have not been moved.
const KINDS: [(&str, &str); 3] = [("scripted", SCRIPTED), ("ollama", "Local Ollama (this PC)"), ("openai-compatible", "Local OpenAI-compatible server")];
#[derive(Clone)]
pub struct Choice { pub kind: String, pub model: String, pub endpoint: String }
impl Default for Choice { fn default() -> Self { Self { kind: "scripted".into(), model: String::new(), endpoint: "http://127.0.0.1:8080/v1".into() } } }
/// The setting to store. A remote endpoint, which needs a key in an environment variable, is never
/// taken from a window, as in the original.
pub fn provider(c: &Choice) -> Res<Value> {
    if c.kind == "scripted" { return Ok(demo()); }
    if !KINDS.iter().any(|k| k.0 == c.kind) { fail!("Choose a provider."); }
    let mut x = json!({ "kind": c.kind, "model": c.model.trim() });
    if c.kind == "openai-compatible" { x["endpoint"] = c.endpoint.trim().into(); }
    if c.kind == "openai-compatible" && providers::endpoint_url(c.endpoint.trim(), true).is_ok_and(|(_, here)| !here) { fail!("Only an endpoint on this computer can be used from the window."); }
    providers::validate(&x)
}
const FIND: &str = "models:installed";
/// Asks Ollama on this computer for its models, on a thread of its own. No prompt is sent.
pub fn find_models(d: &mut Desk) -> Res<String> { d.errand(FIND, || Ok(providers::installed(None)?.into()))?; Ok("Asking Ollama on this computer which models it has.".into()) }
fn found(d: &mut Desk) -> Option<Res<Vec<String>>> { Some(d.back(FIND)?.map(|v| v.as_array().into_iter().flatten().map(word).collect())) }
/// The choice of a model in one form. True when the list of installed models is asked for.
pub fn model_row(ui: &mut Ui, can: bool, label: &str, x: &mut Choice, installed: &[String], asking: bool) -> bool {
    let mut find = false;
    if let Some(k) = pick(ui, can, &format!("{label} provider"), &options(KINDS), &x.kind) { x.kind = k; }
    match x.kind.as_str() {
        "ollama" => {
            line(ui, can, &format!("{label} model"), &mut x.model, 120, "Ollama model, e.g. qwen3:8b");
            if !installed.is_empty() { if let Some(m) = pick(ui, can, &format!("{label}: installed models"), &options(installed.iter().map(|m| (m, m))), &x.model) { x.model = m; } }
            find = button(ui, can && !asking, "Find local models", &format!("Find local models for {label}"));
            quiet(ui, "The task and the files the agent reads go to Ollama on this computer and nowhere else.");
        }
        "openai-compatible" => {
            line(ui, can, &format!("{label} model"), &mut x.model, 120, "Model name the server expects");
            line(ui, can, &format!("{label} endpoint"), &mut x.endpoint, 200, "http://127.0.0.1:8080/v1");
            quiet(ui, "Only an endpoint on this computer. One on another machine, which needs a key and sends the task and file contents there, is set up with the command line of the desktop edition.");
        }
        _ => quiet(ui, "Fixed steps, whatever the goal says. No model is used."),
    }
    find
}
/// Gives an agent another model. Refused while it has open tasks.
pub fn set_model(d: &mut Desk, agent: &str, x: &Choice) -> Res<String> {
    d.may()?;
    let had = !list(&d.harness().route(agent)?, "fallbacks").is_empty();
    let a = d.harness().update_agent(agent, &json!({ "provider": provider(x)? }))?;
    let cleared = had && list(&d.harness().route(agent)?, "fallbacks").is_empty();
    Ok(format!("{} now answers through {}.{}", a.name, a.provider_label, if cleared { " Its fallbacks were removed: set them again in the Model Lab." } else { "" }))
}

// What a press does

/// The crew of three on the scripted demo.
#[cfg(test)]
pub fn starter_crew(d: &mut Desk) -> Res<String> { starter_crew_on(d, &Choice::default()) }
pub fn starter_crew_on(d: &mut Desk, x: &Choice) -> Res<String> {
    d.may()?;
    let model = provider(x)?;
    let taken: Vec<String> = d.harness().db().all("SELECT name FROM agents", &[])?.iter().filter_map(|r| r["name"].as_str().map(str::to_lowercase)).collect();
    let mut made = 0;
    for (name, profession) in STARTERS { if !taken.contains(&name.to_lowercase()) { d.harness().create_agent(&json!({ "name": name, "profession": profession, "provider": model }))?; made += 1; } }
    Ok(format!("{} joined the colony.", plural(made, "agent", "agents")))
}
pub fn add_agent(d: &mut Desk, name: &str, profession: &str, x: &Choice) -> Res<Agent> { d.may()?; d.harness().create_agent(&json!({ "name": name, "profession": profession, "provider": provider(x)? })) }
pub fn save_look(d: &mut Desk, agent: &str, look: &Value) -> Res<String> { d.may()?; Ok(format!("{}’s look saved.", d.harness().update_agent(agent, &json!({ "avatar": look }))?.name)) }
pub fn join_department(d: &mut Desk, agent: &str, department: &str) -> Res<String> {
    d.may()?;
    let a = d.harness().assign_department(agent, Some(department).filter(|x| !x.is_empty()))?;
    Ok(match &a.department_id { Some(id) => format!("{} joined {}.", a.name, s(&d.harness().department(id)?, "name")), None => format!("{} left their department.", a.name) })
}
pub fn create_department(d: &mut Desk, name: &str) -> Res<String> { d.may()?; Ok(format!("Department {} created.", s(&d.harness().create_department(&json!({ "name": name }))?, "name"))) }
pub fn remove_department(d: &mut Desk, id: &str) -> Res<String> {
    d.may()?;
    let name = s(&d.harness().department(id)?, "name").to_owned();
    d.harness().remove_department(id)?;
    Ok(format!("Department {name} removed. Its agents stay in the colony."))
}
pub fn create_project(d: &mut Desk, name: &str) -> Res<Project> { d.may()?; d.harness().create_project(&json!({ "name": name })) }
#[derive(Clone, Default)]
pub struct Draft { pub project: String, pub agent: String, pub title: String, pub goal: String, pub priority: String }
pub fn queue_task(d: &mut Desk, t: &Draft) -> Res<Task> {
    d.may()?;
    let priority = if t.priority.is_empty() { "normal" } else { &t.priority };
    d.harness().create_task(&json!({ "projectId": t.project, "agentId": t.agent, "title": t.title, "goal": t.goal, "priority": priority }))
}
pub fn set_priority(d: &mut Desk, task: &str, to: &str) -> Res<String> { d.may()?; Ok(format!("{} set to {to} priority.", d.harness().set_priority(task, &to.into())?.title)) }
pub fn cancel(d: &mut Desk, task: &str) -> Res<String> { d.may()?; d.harness().cancel_task(task)?; Ok("Task cancelled.".into()) }
/// One decision for one exact call. A decided call is refused, so a second press changes nothing.
pub fn decide(d: &mut Desk, approval: &str, yes: bool) -> Res<()> {
    d.may()?;
    if let Some(why) = { let a = d.harness().approval(approval)?; d.harness().elsewhere_refusal(&a.task_id)? } { fail!("{why}"); }
    d.harness().decide(approval, if yes { "approved" } else { "denied" }).map(|_| ())
}
/// The words for an agent's work that no model did.
pub fn asked_for(tool: &str) -> String { tool.replace('_', " ") }

// What is shown

pub struct View {
    /** Saved pairings, two names each. */ pub pairings: Vec<String>, /** The open work of each project, over all its tasks. */ pub land: HashMap<String, Land>,
    pub agents: Vec<Agent>, pub names: HashMap<String, String>, pub projects: Vec<Project>, pub departments: Vec<(String, String)>, pub tasks: usize, pub titles: HashMap<String, String>, pub heard: HashMap<String, String>,
    pub approvals: Vec<Approval>, pub board: Vec<(&'static str, Vec<Task>)>, pub usage: Value, pub events: Vec<Event>, pub open: Option<Detail>, pub scripted_tasks: HashMap<String, bool>, /** Requests of tasks that no model works on. */ pub scripted_asks: Vec<String>, /** Where each agent's words may go. */ pub routes: Vec<Value>,
}
/// What a project's recorded tasks add up to right now.
#[derive(Clone, Default)]
pub struct Land { pub queued: i64, pub running: i64, pub approval: i64, pub waiting: i64, pub assigned: Vec<String>, pub last: i64 }
impl Land {
    /// The one word of its tile: what needs an answer first, then what moves.
    pub fn signal(&self) -> String { [("Review", self.approval), ("Running", self.running), ("Queued", self.queued), ("Waiting", self.waiting)].iter().find(|x| x.1 > 0).map_or("Idle".into(), |x| format!("{} {}", x.0, x.1)) }
}
/// Counts every task of the world, not only those the board lists.
fn lands(d: &Desk) -> Res<HashMap<String, Land>> {
    let mut out: HashMap<String, Land> = HashMap::new();
    for r in d.harness().db().all("SELECT project_id, agent_id, status, COUNT(*) n, MAX(updated_at) last FROM tasks GROUP BY project_id, agent_id, status ORDER BY MIN(rowid)", &[])? {
        let (l, count) = (out.entry(word(&r["project_id"])).or_default(), r["n"].as_i64().unwrap_or(0));
        l.last = l.last.max(r["last"].as_i64().unwrap_or(0));
        let at = match r["status"].as_str() { Some("queued") => &mut l.queued, Some("running") => &mut l.running, Some("approval") => &mut l.approval, Some("waiting") => &mut l.waiting, _ => continue };
        *at += count;
        let who = word(&r["agent_id"]);
        if !l.assigned.contains(&who) { l.assigned.push(who); }
    }
    Ok(out)
}
pub struct Detail { pub task: Task, pub scripted: bool, pub messages: Vec<Value>, pub calls: Vec<ToolCall>, pub given: Vec<String>, pub events: Vec<Event> }

pub fn detail(d: &Desk, id: &str) -> Res<Detail> {
    let h = d.harness();
    let calls = h.db().all("SELECT id FROM tool_calls WHERE task_id=? ORDER BY seq", &[id.into()])?.iter().map(|r| h.tool_call(r["id"].as_str().unwrap_or(""))).collect::<Res<_>>()?;
    let given = h.db().all("SELECT u.version, m.title FROM memory_uses u LEFT JOIN memories m ON m.id=u.memory_id WHERE u.task_id=?", &[id.into()])?.iter()
        .map(|r| match r["title"].as_str() { Some(t) => format!("“{t}”, version {}", r["version"]), None => "a memory deleted since".into() }).collect();
    let mut events = h.events.list(0, 500, Some(id))?;
    events.drain(..events.len().saturating_sub(20));
    let mut messages: Vec<Value> = h.messages(id)?.into_iter().filter(|m| m["role"] != "system").collect();
    messages.drain(..messages.len().saturating_sub(40));
    Ok(Detail { task: h.task(id)?, scripted: h.scripted_task(id)?, messages, calls, given, events })
}
pub fn view(d: &Desk, project: &str, department: &str, open: Option<&str>) -> Res<View> {
    let h = d.harness();
    let names = h.db().all("SELECT id, name, fired_at FROM agents", &[])?.iter().map(|r| (r["id"].as_str().unwrap_or("").to_owned(), format!("{}{}", r["name"].as_str().unwrap_or(""), if r["fired_at"].is_null() { "" } else { " (former)" }))).collect();
    let all = h.db().all("SELECT id, title FROM tasks", &[])?;
    let pairs: Vec<(String, String)> = all.iter().map(|r| (r["id"].as_str().unwrap_or("").to_owned(), r["title"].as_str().unwrap_or("").to_owned())).collect();
    let mut seen: HashMap<&str, usize> = HashMap::new();
    for (_, t) in &pairs { *seen.entry(t).or_default() += 1; }
    let heard = pairs.iter().map(|(id, t)| (id.clone(), if seen[t.as_str()] > 1 { format!("{t} ({})", short(id)) } else { t.clone() })).collect();
    let board = h.board(Some(project).filter(|p| !p.is_empty()), Some(department).filter(|p| !p.is_empty()))?;
    let scripted_tasks = board.iter().flat_map(|c| c.1.iter().take(12)).map(|t| Ok((t.id.clone(), h.scripted_task(&t.id)?))).collect::<Res<_>>()?;
    let approvals = h.approvals("pending")?;
    let mut scripted_asks = Vec::new();
    for a in &approvals { if h.scripted_task(&a.task_id)? { scripted_asks.push(a.id.clone()); } }
    let last = h.db().int("SELECT COALESCE(MAX(id),0) n FROM events", &[])?;
    let mut events = h.events.list((last - 12).max(0), 12, None)?;
    events.reverse();
    let pairings = h.pairings()?.iter().map(|p| list(p, "names").iter().map(word).collect::<Vec<_>>().join(" and ")).collect();
    Ok(View { pairings, land: lands(d)?, agents: h.agents()?, names, projects: h.projects()?, departments: h.departments()?.iter().map(|x| (s(x, "id").into(), s(x, "name").into())).collect(), tasks: pairs.len(), heard, titles: pairs.into_iter().collect(),
        routes: h.routes()?, approvals, board, usage: h.usage()?, events, open: open.map(|id| detail(d, id)).transpose()?, scripted_tasks, scripted_asks })
}
/// One recorded event in words. Rooms that are not here yet have theirs named by their kind only.
pub fn event_text(e: &Event, v: &View) -> String {
    let who = e.agent_id.as_ref().and_then(|a| v.names.get(a)).map_or("An agent", String::as_str);
    let task = e.task_id.as_ref().and_then(|t| v.titles.get(t)).map_or("a task".to_owned(), |t| format!("“{t}”"));
    let d = &e.data;
    let why = |k: &str| d[k].as_str().filter(|r| !r.is_empty()).map_or(String::new(), |r| format!(" · {r}"));
    match e.kind.as_str() {
        "agent.created" => format!("{} joined the colony ({}, {})", s(d, "name"), s(d, "profession"), s(d, "provider")),
        "hr.fired" => format!("{} left the roster · {} open tasks cancelled", s(d, "name"), n(d, "cancelled")),
        "hr.hired" => format!("{}{}{} as a sub-agent", s(d, "name"), if d["rehire"] == true { " rejoined " } else { " joined " }, v.names.get(s(d, "leadId")).map_or("a lead", String::as_str)),
        "agent.updated" => format!("{who} was updated"),
        "agent.state" => format!("{who} · {}{}", s(d, "state"), why("reason")),
        "agent.department" => d["department"].as_str().map_or(format!("{who} left their department"), |x| format!("{who} joined {x}")),
        "project.created" => format!("Project {} created", s(d, "name")),
        "department.created" => format!("Department {} created", s(d, "name")),
        "department.removed" => format!("Department {} removed", s(d, "name")),
        "task.created" => format!("Task “{}” queued for {who}{}{}", s(d, "title"), d["priority"].as_str().filter(|p| *p != "normal").map_or(String::new(), |p| format!(" at {p} priority")), if d["scripted"] == true { " (scripted, not AI)" } else { "" }),
        "task.priority" => format!("{task} set to {} priority", s(d, "priority")),
        "task.state" => format!("{task} · {}{}", s(d, "status"), why("reason")),
        "task.budget" => format!("{task} hit its {} limit ({} of {})", s(d, "limit"), n(d, "used"), n(d, "max")),
        "step.model" if d["provider"] == "scripted" => format!("{who} · scripted step (not AI)"),
        "step.model" => format!("{who} · model step {} · {} · {} in / {} out{} · {} ms", n(d, "seq"), s(d, "model"), n(d, "tokensIn"), n(d, "tokensOut"), if d["estimated"] == true { " (estimated)" } else { "" }, n(d, "ms")),
        "step.tool" => format!("{who} · {} · {}", s(d, "tool"), s(d, "outcome")),
        "approval.requested" => format!("{who} asks to {}", asked_for(s(d, "tool"))),
        "approval.decided" => format!("Request {}", s(d, "decision")),
        "provider.error" => format!("{who} · provider error: {}", s(d, "message")),
        "harness.recovered" => format!("{} task(s) recovered after a restart", n(d, "tasks")),
        "harness.stop" => if d["stopped"] == true { "Agents stopped".into() } else { "Agents resumed".into() },
        "memory.created" => format!("Memory “{}” saved to {} memory{}{}", s(d, "title"), s(d, "scope"), if d["source"] == "agent" { format!(" by {who}") } else { String::new() }, if d["redacted"] == true { " (a secret was masked)" } else { "" }),
        k => super::events::office(k, d, who, &task).unwrap_or_else(|| format!("{} · {task}", k.replace('.', " · ")).trim_end_matches(" · a task").to_owned()),
    }
}

/// A territory chooses existing project records for the board. It never changes a draft or an assignment.
fn territories(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, selected: &str) -> Option<String> {
    let mut to = None;
    heading(ui, "Project territories");
    quiet(ui, "Choose a territory to filter the task board. Counts cover all departments. Your draft stays put.");
    let twins: HashMap<&str, usize> = v.projects.iter().fold(HashMap::new(), |mut m, p| { *m.entry(p.name.as_str()).or_default() += 1; m });
    ui.horizontal_wrapped(|ui| for p in &v.projects {
        let (u, on) = (&v.usage["projects"][&p.id], p.id == selected);
        let signal = v.land.get(&p.id).map_or("Idle".into(), Land::signal);
        let done = if u.is_null() { "No tasks".into() } else { format!("{} / {} done", n(u, "done"), n(u, "tasks")) };
        let r = ui.add(egui::Button::new(format!("{signal}\n{}\n{done}", p.name)).min_size(egui::vec2(120.0, 0.0)).selected(on));
        let called = if twins[p.name.as_str()] > 1 { format!("{} ({})", p.name, short(&p.id)) } else { p.name.clone() };
        r.widget_info(|| egui::WidgetInfo::selected(egui::Role::Button, true, on, format!("Territory {called}: {signal}, {done}")));
        if r.clicked() { to = Some(p.id.clone()); }
    });
    let Some(p) = v.projects.iter().find(|p| p.id == selected) else { return to };
    let (u, land) = (&v.usage["projects"][&p.id], v.land.get(&p.id));
    card(ui, |ui| {
        ui.strong(&p.name);
        if let (false, Some(l)) = (u.is_null(), land) {
            ui.label(format!("{} done · {} failed or cancelled · {} open", n(u, "done"), n(u, "failed"), n(u, "open")));
            ui.label(format!("Open work · {} queued · {} running · {} awaiting approval · {} waiting on dependencies", l.queued, l.running, l.approval, l.waiting));
            let who: Vec<&str> = l.assigned.iter().map(|a| v.names.get(a).map_or("Unavailable agent", String::as_str)).collect();
            ui.label(format!("Assigned to open tasks · {}", if who.is_empty() { "Nobody".into() } else { who.join(", ") }));
            quiet(ui, format!("Tokens · {} in / {} out{} · {} s model time · cost unknown", count(n(u, "tokensIn")), count(n(u, "tokensOut")), if u["estimated"] == true { " (includes estimates)" } else { " (recorded)" }, word(&u["modelSeconds"])));
            quiet(ui, format!("Last task update · {}", when(&c.desk.clock, l.last)));
        } else { ui.label("No task history for this project."); }
        ui.horizontal(|ui| {
            if button(ui, true, "All territories", "All territories") { to = Some(String::new()); }
            if button(ui, true, "View production lines", "View production lines") { c.send("automation", json!({ "project": p.id })); }
        });
    });
    to
}
/// Recorded use by the department an agent was in when each step ran.
fn historical(ui: &mut Ui, l: &Value) {
    if l.is_null() { return; }
    heading(ui, "Treasury · historical usage");
    if l["available"] != true { quiet(ui, s(l, "reason")); return; }
    // Six columns do not fit beside the desk, so each group is a line that wraps.
    let row = |ui: &mut Ui, label: &str, e: &Value| { ui.label(format!("{label} · reported {} in / {} out · estimated {} in / {} out · {} · {} (not AI) · {:.1} s model time", count(n(e, "reportedTokensIn")), count(n(e, "reportedTokensOut")), count(n(e, "estimatedTokensIn")), count(n(e, "estimatedTokensOut")),
        plural(n(e, "reportedSteps") + n(e, "estimatedSteps"), "model step", "model steps"), plural(n(e, "scriptedSteps"), "scripted step", "scripted steps"), n(e, "modelMs") as f64 / 1000.0)); };
    quiet(ui, "By the department each agent was in when a step ran.");
    for e in list(l, "rows") { row(ui, &match s(e, "attribution") { "legacy" => "Unknown historical department".into(), "unassigned" => "No department at dispatch".into(), _ => format!("{} ({})", s(e, "departmentName"), short(s(e, "departmentId"))) }, e); }
    row(ui, "Total (all entries)", &l["totals"]);
    quiet(ui, "Recorded steps only; failed or unreturned provider calls may not be counted. Old steps without a department snapshot stay unknown. Cost is not known; task token limits are not guaranteed spending limits.");
    if n(l, "omittedDepartments") > 0 { quiet(ui, format!("{} older groups not listed; included in totals.", n(l, "omittedDepartments"))); }
    if n(l, "unreadableSteps") > 0 { quiet(ui, format!("{} unreadable recorded steps excluded; report incomplete.", n(l, "unreadableSteps"))); }
}

#[derive(Default)]
pub struct Command { kept: Kept<View>, promotion_review: Option<Value>, lesson_key: Option<(std::path::PathBuf, String)>, lessons: Kept<Option<Value>>, closeout_project: String, closeout_review: Option<(std::path::PathBuf, Value, Option<Value>)>, pub agent: Option<String>, look: Option<Value>, pub task: Option<String>, name: String, profession: String, department: String, project: String, draft: Draft, board: (String, String), starter: Choice, add: Choice, change: Choice, intake: super::intake::Intake, jobs: Kept<Vec<(String, String)>>, installed: Vec<String> }
impl Tool for Command {
    fn left(&mut self) { self.closeout_review = None; self.promotion_review = None; self.lesson_key = None; self.lessons.forget(); }
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        // Another tool may name an agent or hand over a draft. It only fills the form; Queue task stays the owner's.
        if let Some(x) = c.hand.remove("command") {
            if let Some(a) = x["agent"].as_str() { self.agent = Some(a.into()); self.look = None; self.draft.agent = a.into(); }
            if let Some(p) = x["project"].as_str() { self.draft.project = p.into(); }
            if let (Some(t), Some(g)) = (x["title"].as_str(), x["goal"].as_str()) { (self.draft.title, self.draft.goal, self.draft.priority) = (t.into(), g.into(), "normal".into()); }
        }
        quiet(ui, "Command Mode drives the colony’s agents. Each agent answers through the model you set for it: local Ollama, or a local OpenAI-compatible server on this PC. Magnitude, Claude Code and worker machines have not been moved into the native edition yet. Agents can only list, read and search files in their project folder inside this world, hand work to each other, and propose writes. Every write waits for your approval here. Scripted agents use no model and are labelled.");
        if let Some(x) = found(c.desk) { *c.say = match x { Ok(m) => { let said = if m.is_empty() { "No local Ollama model is installed." } else { "Local Ollama models listed." }; self.installed = m; said.into() } Err(e) => e.0 }; }
        let (asking, mut find) = (c.desk.out(FIND), false);
        if asking { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        let stamp = c.desk.stamp;
        let (board, open) = (self.board.clone(), self.task.clone());
        // The professions of the app, then those of the plugins that are on.
        let jobs = self.jobs.get(stamp, || Ok(c.desk.harness().professions()?.iter().map(|p| (s(p, "name").to_owned(), format!("{} · {}{}", s(p, "name"), s(p, "focus"), p["plugin"]["name"].as_str().map_or(String::new(), |n| format!(" (from {n})"))))).collect())).map_or_else(|_| Vec::new(), Clone::clone);
        let v = match self.kept.get(stamp, || view(c.desk, &board.0, &board.1, open.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("This world’s agents could not be read. {e}")); return; } };
        let mut stale = false;
        ui.horizontal_wrapped(|ui| { c.door(ui, "Approval Office", "approvals"); c.door(ui, "Staff Tower", "staff"); c.door(ui, "Automation Plant", "automation"); c.door(ui, "Engineering Lab", "lab"); c.door(ui, "Model Lab", "models"); });
        if c.desk.paused().unwrap_or(false) {
            card(ui, |ui| { ui.label("Dispatch is stopped, so agents wait until you resume it."); if button(ui, can, "Resume dispatch", "Resume dispatch") { c.act(|d| d.pause(false).map(|()| "Dispatch resumed.".into())); } });
        } else if can && ui.button("Stop dispatch").clicked() { c.act(|d| d.pause(true).map(|()| "Dispatch stopped. Agents were asked to stop.".into())); }
        if let Some(w) = c.desk.working() {
            if !w.active && w.owner.is_some() { card(ui, |ui| ui.label("Another LIMINAL harness process is running this world’s agents. This window shows what it records.")); }
            if let Some(p) = &w.problem { card(ui, |ui| ui.label(p)); }
        }
        let name = |id: &str| v.names.get(id).map_or("An agent", String::as_str);

        // Approvals first: an agent is waiting on you.
        if !v.approvals.is_empty() {
            heading(ui, "Waiting for you");
            let alike: Vec<(&str, &str)> = v.approvals.iter().map(|a| (a.id.as_str(), name(&a.agent_id))).collect();
            let asks = names(alike.iter().copied());
            for a in &v.approvals {
                card(ui, |ui| {
                    ui.strong(format!("{}{} wants to {}", name(&a.agent_id), if v.scripted_asks.contains(&a.id) { " (scripted, not AI)" } else { "" }, asked_for(&a.tool)));
                    exact(ui, &a.summary);
                    ui.horizontal_wrapped(|ui| {
                        if main_button(ui, can, "Approve this write", &format!("Approve this write: {}", asks[&a.id])) { c.act(|d| decide(d, &a.id, true).map(|()| "Write approved. The agent goes on.".into())); }
                        if button(ui, can, "Deny", &format!("Deny: {}", asks[&a.id])) { c.act(|d| decide(d, &a.id, false).map(|()| "Write denied. The agent is told.".into())); }
                    });
                });
            }
        }

        heading(ui, "Agents");
        if v.agents.is_empty() {
            ui.label("No agents yet. Start a crew of three (June the Archivist, Kit the Engineer, Moss the Sentinel who reviews) on one provider, or add agents one by one below.");
            if main_button(ui, can, "Create starter crew", "Create starter crew") { let x = self.starter.clone(); c.act(|d| starter_crew_on(d, &x)); }
            find |= model_row(ui, can, "Starter crew", &mut self.starter, &self.installed, asking);
        }
        for a in &v.agents {
            let on = self.agent.as_ref() == Some(&a.id);
            ui.horizontal_wrapped(|ui| {
                portrait(ui, &sprites::avatar(&look(&a.avatar)));
                ui.vertical(|ui| {
                    ui.label(format!("{} · {} · {} · {}{}", a.name, a.profession, a.state, a.provider_label, a.lead_id.as_ref().map_or(String::new(), |l| format!(" · reports to {}", name(l)))));
                    if button(ui, true, if on { "Selected" } else { "Select" }, &format!("{} {}", if on { "Selected" } else { "Select" }, a.name)) { self.agent = Some(a.id.clone()); self.look = None; self.change = Choice::default(); self.draft.agent = a.id.clone(); }
                });
            });
        }
        if let Some(a) = v.agents.iter().find(|a| Some(&a.id) == self.agent.as_ref()) {
            let now = self.look.get_or_insert_with(|| a.avatar.clone());
            let mut reset = false;
            card(ui, |ui| {
                ui.strong(format!("Customize {}", a.name));
                portrait(ui, &sprites::avatar(&look(now)));
                for (part, choices) in PARTS { if let Some(x) = pick(ui, can, &format!("{} {part}", a.name), &options(choices.iter().map(|o| (*o, *o))), s(now, part)) { now[*part] = x.into(); } }
                let mut depts = options([("", "No department")]);
                depts.extend(v.departments.iter().cloned());
                if let Some(x) = pick(ui, can, &format!("{} department", a.name), &depts, a.department_id.as_deref().unwrap_or("")) { c.act(|d| join_department(d, &a.id, &x)); }
                ui.horizontal(|ui| {
                    if main_button(ui, can, "Save look", &format!("Save look of {}", a.name)) { reset = c.act(|d| save_look(d, &a.id, now)); }
                    if button(ui, can, "Reset", &format!("Reset look of {}", a.name)) { reset = true; }
                });
                ui.label(format!("Answers through {}.", a.provider_label));
                fold(ui, ("model", &a.id), format!("Change {}’s model", a.name), false, |ui| {
                    find |= model_row(ui, can, &a.name, &mut self.change, &self.installed, asking);
                    let label = format!("Use this model for {}", a.name);
                    if button(ui, can, &label, &label) { let x = self.change.clone(); c.act(|d| set_model(d, &a.id, &x)); }
                });
            });
            if reset { self.look = None; }
        }
        egui::CollapsingHeader::new("Add an agent").default_open(v.agents.is_empty()).show(ui, |ui| {
            line(ui, can, "New agent name", &mut self.name, 40, "");
            if self.profession.is_empty() { self.profession = "Engineer".into(); }
            if let Some(x) = pick(ui, can, "New agent profession", &jobs, &self.profession) { self.profession = x; }
            find |= model_row(ui, can, "New agent", &mut self.add, &self.installed, asking);
            if button(ui, can, "Add agent", "Add agent") {
                let (name, profession, x) = (self.name.clone(), self.profession.clone(), self.add.clone());
                let mut made = None;
                if c.act(|d| { let a = add_agent(d, &name, &profession, &x)?; made = Some(a.id); Ok(format!("{} joined the colony.", a.name)) }) { self.name.clear(); self.look = None; self.draft.agent = made.clone().unwrap_or_default(); self.agent = made; }
            }
        });
        fold(ui, "intake", "Take in a traveler from the Godot edition", false, |ui| {
            let (came, look) = self.intake.draw(ui, c, &jobs, &self.installed, asking);
            find |= look;
            if let Some(a) = came { self.look = None; self.draft.agent = a.clone(); self.agent = Some(a); }
        });
        if !v.agents.is_empty() { fold(ui, "crew file", "Write a crew file", false, |ui| self.intake.export(ui, c)); }

        if find { c.act(find_models); }

        heading(ui, "Departments");
        if v.departments.is_empty() { quiet(ui, "No departments yet. Name one, then pick it for an agent under Select."); }
        for (id, dept) in &v.departments {
            let members: Vec<&str> = v.agents.iter().filter(|a| a.department_id.as_ref() == Some(id)).map(|a| a.name.as_str()).collect();
            ui.horizontal_wrapped(|ui| {
                ui.label(format!("{dept} · {}", if members.is_empty() { "no agents yet".into() } else { members.join(", ") }));
                if button(ui, can, "Remove", &format!("Remove {dept}")) { c.act(|d| remove_department(d, id)); }
            });
        }
        line(ui, can, "New department name", &mut self.department, 40, "");
        if button(ui, can, "Create department", "Create department") { let x = self.department.clone(); if c.act(|d| create_department(d, &x)) { self.department.clear(); } }

        if !v.pairings.is_empty() {
            quiet(ui, format!("Saved pairings, a suggestion for reviews: {}. Nothing is assigned for you. Change them in Crew Quarters.", v.pairings.join("; ")));
            c.door(ui, "Open Crew Quarters", "crew");
        }

        heading(ui, "Give a task");
        if v.projects.is_empty() { ui.label("A project is a folder inside this world where agents work. Name one to begin."); }
        line(ui, can, "New project name", &mut self.project, 60, "");
        if button(ui, can, "Create project", "Create project") {
            let x = self.project.clone();
            let mut made = String::new();
            if c.act(|d| { let p = create_project(d, &x)?; made = p.id; Ok(format!("Project {} created.", p.name)) }) { self.project.clear(); self.draft.project = made; }
        }
        if !v.projects.is_empty() && !v.agents.is_empty() {
            let t = &mut self.draft;
            if !v.projects.iter().any(|p| p.id == t.project) { t.project = v.projects[0].id.clone(); }
            if !v.agents.iter().any(|a| a.id == t.agent) { t.agent = v.agents[0].id.clone(); }
            if t.priority.is_empty() { t.priority = "normal".into(); }
            if let Some(x) = pick(ui, can, "Task project", &options(v.projects.iter().map(|p| (&p.id, &p.name))), &t.project) { t.project = x; }
            // Read the previous closeout's fixed, project-scoped suggestions before new work.
            // This is advisory display only, not prompt injection, approval or automatic execution.
            let key = (c.desk.harness().folder.clone(), t.project.clone());
            if self.lesson_key.as_ref() != Some(&key) { self.lesson_key = Some(key); self.lessons.forget(); self.promotion_review = None; }
            match self.lessons.get(stamp, || c.desk.harness().latest_project_retrospective(&t.project)) {
                Ok(Some(r)) => card(ui, |ui| {
                    ui.strong("Previous project lessons");
                    quiet(ui, format!("Historical {} closeout #{}. Review suggestions before assigning work.", s(&r["data"],"outcome"), n(&r["data"],"closeoutId")));
                    for (code, title, body) in liminal_harness::closeout::lesson_options(&r["data"]) {
                        ui.label(body);
                        let label = format!("Review lesson: {title}");
                        if button(ui, can, &label, &label) {
                            self.promotion_review = None;
                            match c.desk.harness().project_lesson_preview(&t.project, code) {
                                Ok(review) if review["retrospectiveId"] == r["id"] => self.promotion_review = Some(review),
                                Ok(_) => *c.say = "The closeout changed. Review its latest lessons.".into(),
                                Err(e) => *c.say = e.0,
                            }
                        }
                    }
                    if self.promotion_review.as_ref().is_some_and(|v| v["retrospectiveId"] != r["id"]) { self.promotion_review = None; }
                    if let Some(review) = self.promotion_review.clone() {
                        card(ui, |ui| {
                            ui.strong("Review Academy procedure");
                            quiet(ui, "Only future tasks in this project will read this standing procedure. It does not grant permissions or carry approvals forward.");
                            ui.label(s(&review,"title"));
                            exact(ui, s(&review,"body"));
                            if main_button(ui, can, "Save reviewed lesson to Academy", "Save reviewed lesson to Academy") {
                                c.act(|d| {
                                    d.may()?;
                                    let result = d.harness().promote_project_lesson(&t.project, s(&review,"code"), &review)?;
                                    Ok(if result["created"] == true { "Saved project procedure in Training Academy.".into() } else { "Already recorded in Training Academy; its current wording and status were not changed.".into() })
                                });
                                self.promotion_review = None;
                            }
                            if button(ui, true, "Discard Academy review", "Discard Academy review") { self.promotion_review = None; }
                        });
                    }

                }),
                Ok(None) => { self.promotion_review = None; },
                Err(_) => { self.promotion_review = None; quiet(ui, "Previous project lessons could not be read. No suggestions were applied."); },
            }
            if let Some(x) = pick(ui, can, "Task agent", &options(v.agents.iter().map(|a| (&a.id, format!("{} · {}{}", a.name, a.profession, if a.scripted { " · scripted (not AI)" } else { "" })))), &t.agent) { t.agent = x; }
            line(ui, can, "Task title", &mut t.title, 80, "Short title");
            if let Some(x) = pick(ui, can, "Task priority", &options(PRIORITY), &t.priority) { t.priority = x; }
            paragraph(ui, can, "Task goal", &mut t.goal, 4000, "What should the agent do? It reports back when done.", 3);
            if v.agents.iter().any(|a| a.id == t.agent && a.scripted) { quiet(ui, "This agent runs the scripted demo (not AI): it does the same fixed steps whatever the goal says."); }
            let goes = goes_word(off(&v.routes, &t.agent), "the task and the file contents the agent reads");
            if !goes.is_empty() { ui.label(goes); }
            if main_button(ui, can && !t.title.trim().is_empty() && !t.goal.trim().is_empty(), "Queue task", "Queue task") {
                let mut made = None;
                let who = name(&t.agent).to_owned();
                if c.act(|d| { let x = queue_task(d, t)?; made = Some(x.id); Ok(format!("Task queued for {who}{}.", if t.priority == "normal" { String::new() } else { format!(" at {} priority", t.priority) })) }) { self.task = made; (t.title, t.goal, t.priority) = (String::new(), String::new(), "normal".into()); }
            }
        }

        // Project closeout is a reviewed historical receipt, never a stop/dispatch control.
        if !v.projects.is_empty() {
            heading(ui, "Project closeout");
            quiet(ui, "Record a completed, failed or abandoned review of retained work. It does not verify deliverables, stop future schedules or grant permissions.");
            if !v.projects.iter().any(|p| p.id == self.closeout_project) { self.closeout_project = v.projects[0].id.clone(); self.closeout_review = None; }
            if let Some(x) = pick(ui, true, "Closeout project", &options(v.projects.iter().map(|p| (&p.id, &p.name))), &self.closeout_project) { self.closeout_project = x; self.closeout_review = None; }
            if self.closeout_review.as_ref().is_some_and(|(folder, r, _)| *folder != c.desk.harness().folder || r["projectId"] != self.closeout_project.as_str()) { self.closeout_review = None; }
            if button(ui, true, "Review project closeout", "Review project closeout") {
                self.closeout_review = None;
                let h = c.desk.harness();
                match h.project_closeout_preview(&self.closeout_project).and_then(|r| Ok((h.folder.clone(), r, h.latest_project_closeout(&self.closeout_project)?))) {
                    Ok(review) => self.closeout_review = Some(review),
                    Err(e) => *c.say = e.0,
                }
            }
            if let Some((_, review, prior)) = self.closeout_review.clone() {
                card(ui, |ui| {
                    let m = &review["metrics"];
                    ui.label(format!("Retained tasks: {} done, {} failed, {} cancelled. Open work: {}.", n(m,"done"), n(m,"failed"), n(m,"cancelled"), n(m,"open")));
                    ui.label(format!("Plans: {} done, {} stopped, {} draft. Workflow runs: {} done, {} failed, {} cancelled.", n(m,"plansDone"), n(m,"plansStopped"), n(m,"plansDraft"), n(m,"runsDone"), n(m,"runsFailed"), n(m,"runsCancelled")));
                    ui.label(format!("Checks: {} passed, {} not passed. Enabled workflows: {} (future starts remain enabled).", n(m,"checksPassed"), n(m,"checksNotPassed"), n(m,"enabledWorkflows")));
                    if m["usage"].is_null() { quiet(ui, "Retained task usage is unknown or not applicable."); } else { quiet(ui, format!("Recorded task tokens: {} in / {} out{}; not a provider bill.", n(&m["usage"],"tokensIn"), n(&m["usage"],"tokensOut"), if m["usage"]["estimated"] == true { " (includes estimates)" } else { "" })); }
                    if let Some(prior) = prior {
                        let old = &prior["data"];
                        ui.label(format!("Last recorded closeout: {} ({} done, {} failed, {} cancelled; historical).", s(old,"outcome"), n(&old["metrics"],"done"), n(&old["metrics"],"failed"), n(&old["metrics"],"cancelled")));
                        quiet(ui, if old["evidence"] == review["evidence"] { "Same retained evidence." } else { "Retained evidence has changed since that closeout." });
                    }
                    if review["canRecord"] != true { quiet(ui, "Closeout requires retained work and no active task, plan, workflow run or check."); }
                    for outcome in liminal_harness::closeout::OUTCOMES {
                        let label = format!("Record {outcome} closeout");
                        if button(ui, can && review["canRecord"] == true, &label, &label) {
                            let project = self.closeout_project.clone();
                            c.act(|d| { d.may()?; d.harness().record_project_closeout(&project, &review, outcome)?; Ok("Project closeout recorded.".into()) });
                            self.closeout_review = None;
                            self.promotion_review = None;
                            self.lessons.forget();
                        }
                    }
                    if button(ui, true, "Discard closeout review", "Discard closeout review") { self.closeout_review = None; }
                });
            }
        }

        if !v.projects.is_empty() { if let Some(to) = territories(ui, c, v, &self.board.0) { self.board = (to, String::new()); stale = true; } }
        if v.tasks > 0 {
            heading(ui, "Task board");
            let mut projects = options([("", "All projects")]);
            projects.extend(v.projects.iter().map(|p| (p.id.clone(), p.name.clone())));
            if let Some(x) = pick(ui, true, "Board project", &projects, &self.board.0) { self.board.0 = x; stale = true; }
            let mut depts = options([("", "All departments")]);
            depts.extend(v.departments.iter().cloned());
            if let Some(x) = pick(ui, true, "Board department", &depts, &self.board.1) { self.board.1 = x; stale = true; }
            for ((_, tasks), label) in v.board.iter().zip(COLUMNS) {
                ui.strong(format!("{label} ({})", tasks.len()));
                for t in tasks.iter().take(12) {
                    let (u, called) = (&t.usage, v.heard.get(&t.id).map_or("task", String::as_str));
                    ui.horizontal_wrapped(|ui| {
                        ui.label(format!("{} · {} · {}{} · {} · {} in / {} out{}", t.title, name(&t.agent_id), t.status, if v.scripted_tasks.get(&t.id) == Some(&true) { " · scripted (not AI)" } else { "" }, plural(u.steps, "step", "steps"), u.tokens_in, u.tokens_out, if u.estimated { " (estimated)" } else { "" }));
                        let now = PRIORITY.get(t.priority).map_or(("normal", "Normal"), |p| *p);
                        if t.status == "queued" { if let Some(x) = pick(ui, can, &format!("Priority for {called}"), &options(PRIORITY), now.0) { c.act(|d| set_priority(d, &t.id, &x)); } } else { quiet(ui, format!("{} priority", now.1)); }
                        let on = self.task.as_ref() == Some(&t.id);
                        if button(ui, true, if on { "Open" } else { "View" }, &format!("{} {called}", if on { "Open" } else { "View" })) { self.task = Some(t.id.clone()); stale = true; }
                        if !t.ended() && button(ui, can, "Cancel", &format!("Cancel {called}")) { c.act(|d| cancel(d, &t.id)); }
                    });
                }
                if tasks.len() > 12 { quiet(ui, format!("and {} more", tasks.len() - 12)); }
            }
            let row = |who: String, e: &Value| { let star = if e["estimated"] == true { "*" } else { "" }; vec![who, n(e, "tasks").to_string(), n(e, "done").to_string(), n(e, "failed").to_string(), n(e, "open").to_string(), format!("{}{star}", n(e, "tokensIn")), format!("{}{star}", n(e, "tokensOut")), format!("{} s", e["modelSeconds"])] };
            let mut rows: Vec<Vec<String>> = v.usage["agents"].as_object().into_iter().flatten().map(|(id, e)| row(name(id).to_owned(), e)).collect();
            rows.extend(v.usage["departments"].as_object().into_iter().flatten().map(|(id, e)| row(if id == "none" { "No department".into() } else { format!("Department {}", v.departments.iter().find(|x| x.0 == *id).map_or("removed", |x| x.1.as_str())) }, e)));
            heading(ui, "Usage (current department membership)");
            table(ui, "usage", &["Who", "Tasks", "Done", "Stopped", "Open", "Tokens in", "Tokens out", "Model time"], &rows);
            quiet(ui, "Numbers are what model providers reported for each task. * means the harness estimated tokens where a provider gave none. Scripted steps use no model.");
        }
        if v.tasks > 0 { historical(ui, &v.usage["historicalLedger"]); }
        if let Some(x) = &v.open {
            let t = &x.task;
            heading(ui, &format!("{} · {}{}", t.title, t.status, if x.scripted { " · scripted (not AI)" } else { "" }));
            card(ui, |ui| {
                if let Some(r) = &t.result { ui.label(format!("Report: {r}")); } else if let Some(e) = &t.error { ui.label(format!("Stopped: {e}")); } else { quiet(ui, format!("Budget: {} steps, {} tokens.", t.budget.max_steps, t.budget.max_tokens)); }
                for m in &x.messages {
                    ui.strong(match s(m, "role") { "user" => "Goal", "assistant" => name(&t.agent_id), _ => "Tool result" });
                    let text = s(m, "content");
                    let cut = liminal_base::js::head(text, 4000);
                    let asks: Vec<&str> = list(m, "toolCalls").iter().map(|c| s(c, "name")).collect();
                    ui.label(format!("{cut}{}{}", if cut.len() < text.len() { "\n[…]" } else { "" }, if asks.is_empty() { String::new() } else { format!(" [asks: {}]", asks.join(", ")) }));
                }
                if x.calls.is_empty() { quiet(ui, "No tool calls yet."); } else { ui.strong("Tool calls"); exact(ui, &x.calls.iter().map(|k| format!("{}. {} ({}) · {}", k.seq, k.tool, k.risk, k.state)).collect::<Vec<_>>().join("\n")); }
                if x.given.is_empty() { quiet(ui, "Given nothing from memory."); } else { exact(ui, &format!("Given from memory ({})\n{}", x.given.len(), x.given.join("\n"))); }
                ui.strong("What was recorded");
                for e in &x.events { quiet(ui, format!("{} · {}", time(&c.desk.clock, e.at), event_text(e, v))); }
            });
        }
        if !v.events.is_empty() {
            heading(ui, "Recent activity");
            for e in &v.events { quiet(ui, format!("{} · {}", time(&c.desk.clock, e.at), event_text(e, v))); }
        }
        if stale || self.task != open { self.kept.forget(); }
    }
}
