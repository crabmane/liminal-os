//! Proposals (the Communications Tower): work another program suggests. A proposal is a row and
//! nothing else until the owner approves it. Approving it runs the same code as the owner's own
//! action, with that code's own refusals, once. No tool in this file decides anything: a client can
//! suggest and ask what became of its own suggestions, and that is all. Rust counterpart of
//! `src/harness/proposals.js`.
//!
//! What a client sends is text written by a stranger. It is shown to the owner whole, with every
//! character that does not show printed as a code, and what is made of it carries the client's name.
use crate::comms::{Grant, Tool};
use crate::comms_text::{clean, code, grouped, one_line, say, whole, Told, HIDDEN, NO_PROJECT};
use crate::db::refused_write;
use crate::events::About;
use crate::index::{maybe, text, Harness, Row};
use crate::tools;
use liminal_base::unseen::unseen as hides;
use liminal_base::{fail, files, ids, js, json, Fail, Res, Value};

pub const MAX_WAITING: i64 = 20;
pub const ARGS_MAX: usize = 32 * 1024;
const DECIDED_MAX: i64 = 50;
const TASK_TITLE: usize = 40;
const TASK_GOAL: usize = 3700;
const NAME_SHORT: usize = 24; // with the client's name in front they fit a task's own limits
const NO_AGENT: &str = "There is no such agent here.";
const NO_WORKFLOW: &str = "There is no such workflow here.";
const ALTERED: &str = "This is not what the client sent. It was changed in the records after that, so it cannot be approved.";
const MOVED: &str = "This is not what you were shown any more, so nothing was decided. Read it again as it is now.";
const ENDED: &str = "This access has ended or was revoked, so what it proposed can no longer be approved.";
// Not over: nothing is decided for the owner because the clock is wrong (see grant_state in comms.rs).
const CLOCK: &str = "This access is refused for now, because this computer’s clock was set back to before it was given or last tried. What it proposed can be approved when the clock is right again.";
/// How the source of an imported memory names the outside client it came from.
const FROM_CLIENT: &str = "client: ";
/// What stands for half a character in what a client sent: text here cannot hold one (see mcp_wire.rs).
pub(crate) const HALF: char = '\u{fffe}';

/// Everything a screen or a terminal would hide, obey or show as something else, as a code.
pub fn shown(text: &str) -> String { text.chars().fold(String::with_capacity(text.len()), |mut out, c| { if hides(c) { out += &format!("\\u{{{:x}}}", u32::from(c)); } else { out.push(c); } out }) }
fn line(text: &str) -> String { shown(text).replace('\n', "\\u{a}").replace('\t', "\\u{9}") }
pub fn unseen(text: &str) -> usize { text.chars().filter(|c| hides(*c)).count() }
fn short(text: &str, max: usize) -> String { let s = shown(text); if js::len(&s) > max { format!("{}…", whole(&s, max - 1)) } else { s } }

/// A title and a path are what the owner tells one thing from another by, so they hold nothing unseen.
fn plain_line(name: &str, text: &str) -> Told<String> {
    if js::trim(text).is_empty() || text.chars().any(|c| hides(c) || c == '\n' || c == '\t') { say!("\"{name}\" is one line of characters that all show."); }
    Ok(js::trim(text).into())
}
/// A task and a memory hold no control characters: one is refused by the code that makes it, the
/// other would be kept without them, and then what is kept is not what the owner approved.
fn words<'a>(name: &str, text: &'a str) -> Told<&'a str> {
    if js::trim(text).is_empty() { say!("\"{name}\" is empty."); }
    if text.chars().any(|c| (c < ' ' && !matches!(c, '\t' | '\n' | '\r')) || c == '\u{7f}') { say!("\"{name}\" holds control characters. Take them out and propose it again."); }
    Ok(text)
}
fn covers(g: &Grant, project: &str) -> bool { g.project_id.as_deref().is_none_or(|p| p == project) }

fn schema() -> Value { json!({ "type": "string", "maxLength": 64 }) }
fn id_of(description: &str) -> Value { let mut s = schema(); s["description"] = description.into(); s }
fn place() -> Value { id_of("The id of the project, from list_projects. Left out, the project of this access; an access to all projects has to name one.") }
/// What a client may suggest. `what` is how the owner reads it; nothing for a tool that suggests nothing.
pub(crate) const PROPOSALS: &[Tool] = &[
    Tool { name: "propose_task", can: "propose", what: Some("a new task"), description: "Suggest a task for an agent. The owner decides. Nothing is changed before that.", pages: false, need: &["title", "goal"],
        args: || json!({ "project_id": place(), "title": { "type": "string", "minLength": 1, "maxLength": TASK_TITLE }, "goal": { "type": "string", "minLength": 1, "maxLength": TASK_GOAL, "description": "What should be done." },
            "agent_id": id_of("The id of the agent who should do it, from list_agents. Left out, an agent is chosen and the owner sees which.") }) },
    Tool { name: "propose_memory", can: "propose", what: Some("a new memory"), description: "Suggest something to remember. The owner decides. Nothing is changed before that.", pages: false, need: &["title", "text"],
        args: || json!({ "project_id": id_of("The project it is about. Left out, the project of this access, or the shared memory when it covers all projects."), "title": { "type": "string", "minLength": 1, "maxLength": 120 }, "text": { "type": "string", "minLength": 1, "maxLength": 8000 } }) },
    Tool { name: "propose_file", can: "propose", what: Some("a file to write"), description: "Suggest a text file in a project folder. A file with that name is replaced. The owner decides. Nothing is changed before that.", pages: false, need: &["path", "content"],
        args: || json!({ "project_id": place(), "path": { "type": "string", "minLength": 1, "maxLength": 300, "description": "Where, inside the project folder." }, "content": { "type": "string", "maxLength": ARGS_MAX } }) },
    Tool { name: "propose_workflow_run", can: "propose", what: Some("a workflow to start"), description: "Suggest that a workflow is started. The owner decides. Nothing is changed before that.", pages: false, need: &["workflow_id"],
        args: || json!({ "workflow_id": id_of("The id of the workflow, from list_workflows.") }) },
    Tool { name: "proposal_status", can: "propose", what: None, description: "What became of a proposal of this access.", pages: false, need: &["id"], args: || json!({ "id": id_of("The id the proposal was answered with.") }) },
];
fn what(tool: &str) -> &'static str { PROPOSALS.iter().find(|t| t.name == tool).and_then(|t| t.what).unwrap_or("something else") }
fn seal(grant: &str, tool: &str, args: &Value) -> String { tools::digest(tool, &json!({ "grantId": grant, "args": args })) }

/// What is kept for each kind, name by name. A row from a restored backup can hold anything and
/// still have the digest that fits it, so a row that is not this shape counts as changed.
fn parsed(r: &Row) -> Option<Value> {
    let (args, tool) = (js::parse(&maybe(r, "args")?)?, text(r, "tool"));
    let is: fn(&Value) -> bool = Value::is_string;
    let kept: &[(&str, fn(&Value) -> bool)] = match tool.as_str() {
        "propose_task" => &[("project_id", is), ("agent_id", is), ("title", is), ("goal", is)],
        "propose_memory" => &[("project_id", |v| v.is_null() || v.is_string()), ("title", is), ("text", is)],
        "propose_file" => &[("project_id", is), ("path", is), ("content", is)],
        "propose_workflow_run" => &[("workflow_id", is), ("version", |v| js::safe_int(v).is_some()), ("project_id", is)],
        _ => return None,
    };
    let held = args.as_object()?;
    let fits = seal(&text(r, "grant_id"), &tool, &args) == text(r, "digest") && held.len() == kept.len() && kept.iter().all(|(k, fits)| held.get(*k).is_some_and(fits));
    fits.then_some(args)
}
/// How it ended, in words, for the window and the terminal alike. Nothing while it waits. It says what
/// was done then: a task may have run or been cancelled since.
fn ending(r: &Row) -> Option<String> {
    Some(match text(r, "status").as_str() {
        "denied" => "Denied. Nothing was changed.".into(),
        "void" => format!("Set aside. Nothing was changed.{}", maybe(r, "error").map_or(String::new(), |e| format!(" {}", line(&e)))),
        "approved" => "Approved, but it is not known whether it was carried out. It is not tried again.".into(),
        "done" => format!("Approved. {}", match text(r, "tool").as_str() { "propose_task" => "A task was made from it.", "propose_memory" => "The memory was saved, as imported from that client.", "propose_file" => "The file was written.", "propose_workflow_run" => "The workflow was started.", _ => "It was carried out." }),
        "failed" => format!("Not carried out. {}", line(&text(r, "error"))),
        _ => return None,
    })
}
fn reason(e: &Fail) -> String { code(e).map_or_else(|| whole(&clean(&e.0), 400).into(), |c| format!("The file could not be written ({c}).")) }

impl Harness {
    /// Checks and settles what is asked, so that the owner reads names and not blanks, and the
    /// approval is for exactly that. `half` says that the client sent half a character somewhere.
    pub(crate) fn propose(&self, g: &Grant, tool: &str, a: &Value, half: bool) -> Told<String> {
        let (given, arg) = (|k: &str| a[k].as_str(), |k: &str| a[k].as_str().unwrap_or(""));
        // A task and a file belong to one project. An access to one project need not say which.
        let one = || match self.grant_project(g, given("project_id"))? { Some(p) => Ok(p), None => say!("This tool needs \"project_id\".") };
        let (args, about) = match tool {
            "propose_task" => {
                let (project, title) = (one()?, plain_line("title", arg("title"))?);
                let agent = self.agent_for(g, given("agent_id"), &project)?;
                (json!({ "project_id": project, "agent_id": agent, "title": title, "goal": words("goal", arg("goal"))? }), title)
            }
            "propose_memory" => {
                let (project, title) = (self.grant_project(g, given("project_id"))?, plain_line("title", arg("title"))?);
                (json!({ "project_id": project, "title": title, "text": words("text", arg("text"))? }), title)
            }
            "propose_file" => {
                let (project, file) = (one()?, plain_line("path", arg("path"))?);
                // Only the shape of the path is judged here. What is on the disk is looked at when it is approved, and never told to the client.
                let b = file.as_bytes();
                if file.starts_with(['/', '\\']) || (b.len() > 1 && b[0].is_ascii_alphabetic() && b[1] == b':') || file.split(['/', '\\']).any(|p| p == ".." || tools::repo_folder(p)) { say!("\"path\" is a place inside the project folder."); }
                (json!({ "project_id": project, "path": file, "content": arg("content") }), file)
            }
            "propose_workflow_run" => match self.proposed_workflow(arg("workflow_id"))? {
                Some(w) if covers(g, &text(&w, "project_id")) => (json!({ "workflow_id": w["id"], "version": w["version"], "project_id": w["project_id"] }), text(&w, "name")),
                _ => say!("{NO_WORKFLOW}"),
            },
            _ => return self.proposal_status(g, arg("id")),
        };
        self.keep(g, tool, &args, &about, half)
    }
    fn proposal_status(&self, g: &Grant, id: &str) -> Told<String> {
        let Some(r) = self.row("SELECT * FROM mcp_requests WHERE id=? AND grant_id=?", &[id.into(), g.id.as_str().into()])? else { say!("There is no such proposal here.") };
        // The reason of a refusal is the owner's: it can name an agent, a path or a rule the client was never told.
        // What was made is told as made. Whether a task or a workflow has run since is not looked up, so it is not said.
        Ok(match text(&r, "status").as_str() {
            "pending" => "Waiting for the owner. Nothing has been changed.".into(),
            "denied" => "The owner did not approve it. Nothing was changed.".into(),
            "void" => "It was set aside without being carried out. Nothing was changed.".into(),
            "approved" => "The owner approved it. It is not known here whether it was carried out.".into(),
            "failed" => "The owner approved it, but it could not be carried out.".into(),
            _ => format!("The owner approved it, and {}", match text(&r, "tool").as_str() {
                "propose_task" => format!("a task was made from it. Whether that task has run is not said here. Task: {}", maybe(&r, "result_ref").unwrap_or_else(|| "null".into())),
                "propose_workflow_run" => "the workflow was started. Whether it has finished is not said here.".into(),
                _ => "it was carried out.".into(),
            }),
        })
    }
    fn proposed_workflow(&self, id: &str) -> Res<Option<Row>> { self.row("SELECT id, name, project_id, version, definition FROM workflows WHERE id=?", &[id.into()]) }
    /// Who gets a suggested task. An agent is named only by an access that may read who there is, and
    /// the refusal is the same whether that agent is unknown, gone, or not for this access to name.
    /// Left out, it is the agent who last worked in the project, else the one hired first. A task that no
    /// road may show counts for nothing here, or the answer would tell who was given a contact's record.
    fn agent_for(&self, g: &Grant, id: Option<&str>, project: &str) -> Told<String> {
        const FREE: &str = "a.fired_at IS NULL AND a.suspended_at IS NULL";
        if let Some(id) = id {
            if !g.can("agents.read") || !self.has(&format!("SELECT 1 FROM agents a WHERE a.id=? AND {FREE}"), &[id.into()])? { say!("{NO_AGENT}"); }
            return Ok(id.into());
        }
        let r = self.row(&format!("{HIDDEN} SELECT a.id FROM agents a LEFT JOIN tasks t ON t.agent_id=a.id AND t.project_id=? AND t.id NOT IN (SELECT id FROM hidden) WHERE {FREE} GROUP BY a.id ORDER BY MAX(t.created_at) IS NULL, MAX(t.created_at) DESC, a.created_at, a.rowid LIMIT 1"), &[project.into()])?;
        match r { Some(r) => Ok(text(&r, "id")), None => say!("There is no agent to give it to.") }
    }
    fn tell_proposal(&self, id: &str, grant: &str, tool: &str, state: &str) -> Res<()> { self.events.append("mcp.request", json!({ "requestId": id, "grantId": grant, "tool": tool, "state": state }), About::default()).map(|_| ()) }
    fn keep(&self, g: &Grant, tool: &str, args: &Value, about: &str, half: bool) -> Told<String> {
        let raw = js::stringify(args);
        let texts: Vec<&str> = args.as_object().into_iter().flat_map(|m| m.values()).filter_map(Value::as_str).collect();
        if raw.len() > ARGS_MAX { say!("A proposal holds at most 32 KB."); }
        if half && texts.iter().any(|t| t.contains(HALF)) { say!("This holds half a character, so it could not be kept as you sent it."); }
        // Nothing secret goes into a record, and the owner must be able to approve exactly what was sent.
        if texts.iter().any(|t| clean(t) != **t) { say!("This holds what looks like a key or a password. Take it out and propose it again."); }
        let id = ids::uuid();
        self.told_together(|| {
            self.grant_check(&g.id, Some("propose"), args["project_id"].as_str())?; // again under the lock: an access that was revoked meanwhile leaves nothing waiting
            if self.db().int("SELECT COUNT(*) n FROM mcp_requests WHERE grant_id=? AND status='pending'", &[g.id.as_str().into()])? >= MAX_WAITING { say!("{MAX_WAITING} proposals are waiting. The owner decides on those first."); }
            let summary = format!("{}: {}", what(tool), one_line(about, 200));
            self.run("INSERT INTO mcp_requests(id,grant_id,tool,args,digest,summary,status,created_at) VALUES(?,?,?,?,?,?,'pending',?)", &[id.as_str().into(), g.id.as_str().into(), tool.into(), raw.as_str().into(), seal(&g.id, tool, args).into(), whole(&summary, 300).into(), self.now().into()])?;
            Ok(self.tell_proposal(&id, &g.id, tool, "pending")?)
        })?;
        Ok(format!("Waiting for the owner. Nothing has been changed.\nProposal: {id}"))
    }

    // ---- the owner's side ----
    /// Names for the owner, and the client's text whole. Only what is marked `long` may be more than one
    /// line: a line end anywhere else is a code too, so no text can pass for a line of the screen's own.
    fn proposal_fields(&self, r: &Row, a: &Value, client: &str) -> Res<Vec<Value>> {
        let name = |table: &str, id: &Value| -> Res<String> { Ok(shown(self.row(&format!("SELECT name FROM {table} WHERE id=?"), std::slice::from_ref(id))?.and_then(|r| maybe(&r, "name")).as_deref().unwrap_or("(gone)"))) };
        let field = |label: &str, text: &str| json!({ "label": label, "text": line(text), "long": false });
        let long = |label: &str, text: &str| json!({ "label": label, "text": shown(text), "long": true });
        let arg = |k: &str| a[k].as_str().unwrap_or("");
        let project = || -> Res<Value> { Ok(field("Project", &name("projects", &a["project_id"])?)) };
        Ok(match text(r, "tool").as_str() {
            "propose_task" => {
                let scripted = self.has("SELECT 1 FROM agents WHERE id=?", &[a["agent_id"].clone()])? && self.agent(arg("agent_id"))?.scripted;
                vec![project()?, field("For", &(name("agents", &a["agent_id"])? + if scripted { ", scripted (not AI)" } else { "" })), field("Title", arg("title")), long("Goal", arg("goal"))]
            }
            "propose_memory" => {
                let kept = if a["project_id"].is_null() { "the shared memory, for every project".into() } else { format!("the memory of the project {}", name("projects", &a["project_id"])?) };
                vec![field("Kept in", &kept), field("Recorded as", &format!("imported from {client}, not as your words")), field("Title", arg("title")), long("Text", arg("text"))]
            }
            "propose_file" => vec![project()?, field("File", arg("path")), field("There now", &self.there_now(a)), long("Would hold", arg("content"))],
            _ => {
                let w = self.proposed_workflow(arg("workflow_id"))?;
                let steps: Vec<String> = w.as_ref().and_then(|w| js::parse(&text(w, "definition"))).and_then(|d| Some(d["steps"].as_array()?.iter().map(|s| s["title"].as_str().unwrap_or("").to_owned()).collect())).unwrap_or_default();
                vec![field("Workflow", w.and_then(|w| maybe(&w, "name")).as_deref().unwrap_or("(gone)")), project()?, long("Steps", &Some(steps.join("\n")).filter(|s| !s.is_empty()).unwrap_or_else(|| "(none)".into()))]
            }
        })
    }
    fn there_now(&self, a: &Value) -> String {
        let look = || -> Res<String> {
            let (abs, _) = tools::inside(&self.project(a["project_id"].as_str().unwrap_or(""))?.workspace, a["path"].as_str().unwrap_or(""))?;
            let m = match std::fs::symlink_metadata(abs) { Ok(m) => m, Err(e) if files::missing(&e) => return Ok("Nothing. This would be a new file.".into()), Err(_) => return Ok("It cannot be written: the place could not be looked at.".into()) };
            Ok(if !m.is_file() { "A folder. No file can be written over it.".into() } else if files::links(&m) > 1 { "A file that has another name (a hard link). It cannot be written over.".into() } else { format!("A file of {} bytes. It would be replaced.", grouped(m.len() as i64)) })
        };
        look().unwrap_or_else(|e| format!("It cannot be written: {}", if code(&e).is_some() { "the place could not be looked at." } else { &e.0 }))
    }
    fn proposal_view(&self, r: &Row) -> Res<Value> {
        let (grant, a, status) = (self.row("SELECT * FROM mcp_grants WHERE id=?", &[r["grant_id"].clone()])?, parsed(r), text(r, "status"));
        let state = grant.as_ref().map_or(Ok("revoked"), |g| self.grant_state(g))?;
        let client = format!("“{}”", line(grant.and_then(|g| maybe(&g, "name")).as_deref().unwrap_or("(gone)")));
        let why = if status != "pending" { None } else if state == "clock" { Some(CLOCK) } else if state != "open" { Some(ENDED) } else if a.is_none() { Some(ALTERED) } else { None };
        let fields = a.as_ref().map_or(Ok(vec![]), |a| self.proposal_fields(r, a, &client))?;
        let hidden: usize = a.iter().flat_map(|a| a.as_object().into_iter().flat_map(|m| m.values())).filter_map(Value::as_str).map(unseen).sum();
        let mut x = json!({ "id": r["id"], "grantId": r["grant_id"], "client": client, "tool": r["tool"], "what": what(&text(r, "tool")), "status": status, "summary": line(&text(r, "summary")), "at": r["created_at"], "decidedAt": r["decided_at"],
            "resultRef": r["result_ref"], "error": maybe(r, "error").map(|e| line(&e)), "ending": ending(r), "fields": fields, "hidden": hidden, "canApprove": status == "pending" && why.is_none(), "why": why });
        // One mark for all of what is shown here. A screen gives it back with the decision (see decide_proposal).
        x["mark"] = js::sha256(js::stringify(&json!([x["id"], x["grantId"], x["client"], x["what"], x["fields"], x["hidden"], x["why"]]))).into();
        Ok(x)
    }
    /// What outside clients propose. `pending`, longest wait first; or `decided`, the newest that were.
    pub fn proposals(&self, status: &str) -> Res<Vec<Value>> {
        let rows = match status {
            "pending" => self.rows("SELECT * FROM mcp_requests WHERE status='pending' ORDER BY created_at, rowid", &[])?,
            "decided" => self.rows("SELECT * FROM mcp_requests WHERE status<>'pending' ORDER BY COALESCE(decided_at, created_at) DESC, rowid DESC LIMIT ?", &[DECIDED_MAX.into()])?,
            _ => fail!("Ask for what is pending or for what was decided."),
        };
        rows.iter().map(|r| self.proposal_view(r)).collect()
    }
    /// How many wait: the one count that every screen adds to what waits for the owner.
    pub fn proposals_waiting(&self) -> Res<i64> { self.db().int("SELECT COUNT(*) AS n FROM mcp_requests WHERE status='pending'", &[]) }
    fn proposal_row(&self, id: &str) -> Res<Row> { match self.row("SELECT * FROM mcp_requests WHERE id=?", &[id.into()])? { Some(r) => Ok(r), None => fail!("No such proposal.") } }
    fn end_proposal(&self, r: &Row, from: &str, status: &str, result: Option<&str>, error: Option<&str>) -> Res<()> {
        if self.db().run("UPDATE mcp_requests SET status=?, result_ref=?, error=?, decided_at=? WHERE id=? AND status=?", &[status.into(), result.into(), error.into(), self.now().into(), r["id"].clone(), from.into()])?.changes != 1 { fail!("That proposal was already decided."); }
        self.tell_proposal(&text(r, "id"), &text(r, "grant_id"), &text(r, "tool"), status)
    }
    /// An approved proposal, through the code the owner's own action goes through. The client's name is
    /// put in front of a task's title and goal, so that it is there wherever that text is shown or sent.
    fn carry_out(&self, tool: &str, a: &Value, client: &str) -> Res<String> {
        let arg = |k: &str| a[k].as_str().unwrap_or("");
        match tool {
            "propose_task" => Ok(self.create_task(&json!({ "projectId": a["project_id"], "agentId": a["agent_id"], "title": format!("From client {}: {}", short(client, NAME_SHORT), arg("title")),
                "goal": format!("Suggested by an outside client, “{}”, and approved by the owner. The client wrote what follows.\n\n{}", short(client, 60), arg("goal")) }))?.id),
            "propose_memory" => {
                let mut m = if a["project_id"].is_null() { json!({ "scope": "colony" }) } else { json!({ "scope": "project", "ownerId": a["project_id"] }) };
                for (k, v) in [("title", arg("title")), ("body", arg("text")), ("source", "import"), ("sourceRef", &format!("{FROM_CLIENT}{client}"))] { m[k] = v.into(); }
                Ok(js::string(self.create_memory(&m)?.get("id")))
            }
            "propose_file" => { tools::run("write_file", &json!({ "path": a["path"], "content": a["content"] }), &self.project(arg("project_id"))?.workspace, None)?; Ok(arg("path").into()) }
            _ => match self.proposed_workflow(arg("workflow_id"))? {
                Some(w) if js::safe_int(&w["version"]) == js::safe_int(&a["version"]) && w["project_id"] == a["project_id"] => Ok(js::string(self.start_workflow(&text(&w, "id"), &"".into())?.get("id"))),
                _ => fail!("This workflow was changed after the client proposed to start it. Start it yourself if you still want it."),
            },
        }
    }
    /// The owner's decision, `approve` or `deny`, once. The claim is made under the write lock, so of two
    /// processes that decide at the same moment one is told it was already decided. A record is made in the
    /// same piece as the claim: a database that is busy or full, or a process that dies, leaves the proposal
    /// waiting and nothing made. A file is written after it. If the process dies in between, the row stays
    /// "approved": it is never carried out twice, and it never says "done" when it is not known.
    ///
    /// `mark` is what the owner was shown. When it is given and the proposal, or what it is about, reads
    /// differently now (the file is there after all, the workflow has other steps), nothing is decided.
    pub fn decide_proposal(&self, id: &str, decision: &str, mark: Option<&str>) -> Res<Value> {
        if !["approve", "deny"].contains(&decision) { fail!("Approve or deny."); }
        let job = self.events.transaction(|| {
            let r = self.proposal_row(id)?;
            if r["status"] != "pending" { fail!("That proposal was already decided: {}.", text(&r, "status")); }
            if let Some(mark) = mark { if self.proposal_view(&r)?["mark"] != mark { fail!("{MOVED}"); } }
            if decision == "deny" { self.end_proposal(&r, "pending", "denied", None, None)?; return Ok(None); }
            let (grant, a) = (self.live_grant(&text(&r, "grant_id"))?, parsed(&r));
            if grant.is_none() { if let Some(row) = self.row("SELECT * FROM mcp_grants WHERE id=?", &[r["grant_id"].clone()])? { if self.grant_state(&row)? == "clock" { fail!("{CLOCK}"); } } }
            let Some(g) = grant.filter(|g| g.can("propose")) else { self.end_proposal(&r, "pending", "void", None, Some(ENDED))?; return Ok(None) };
            let Some(a) = a else { self.end_proposal(&r, "pending", "failed", None, Some(ALTERED))?; return Ok(None) };
            if a["project_id"].as_str().map_or(g.project_id.is_some(), |p| !covers(&g, p)) { self.end_proposal(&r, "pending", "failed", None, Some(NO_PROJECT))?; return Ok(None); }
            self.end_proposal(&r, "pending", "approved", None, None)?;
            let tool = text(&r, "tool");
            if tool == "propose_file" { return Ok(Some((r, a, g.name))); }
            match self.events.attempt(|| { let made = self.carry_out(&tool, &a, &g.name)?; self.end_proposal(&r, "approved", "done", Some(&made), None) }) {
                Err(e) if refused_write(&e) => return Err(e),
                Err(e) => self.end_proposal(&r, "approved", "failed", None, Some(&reason(&e)))?,
                Ok(()) => {}
            }
            Ok(None)
        }).map_err(|e| if refused_write(&e) { Fail::new("The database was busy or could not be written, so nothing was decided. Try again.") } else { e })?;
        if let Some((r, a, client)) = job {
            let made = self.carry_out("propose_file", &a, &client);
            self.events.transaction(|| match &made { Ok(path) => self.end_proposal(&r, "approved", "done", Some(path), None), Err(e) => self.end_proposal(&r, "approved", "failed", None, Some(&reason(e))) })?;
        }
        self.changed();
        self.proposal_view(&self.proposal_row(id)?)
    }
    /// What waited under an access that is over. Called where the access is revoked, in that transaction.
    pub(crate) fn set_proposals_aside(&self, grant: &str) -> Res<()> {
        for r in self.rows("SELECT * FROM mcp_requests WHERE grant_id=? AND status='pending'", &[grant.into()])? {
            self.run("UPDATE mcp_requests SET status='void', decided_at=? WHERE id=?", &[self.now().into(), r["id"].clone()])?;
            self.tell_proposal(&text(&r, "id"), grant, &text(&r, "tool"), "void")?;
        }
        Ok(())
    }
}
