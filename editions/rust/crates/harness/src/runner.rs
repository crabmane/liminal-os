//! Drives queued tasks through the harness, every step stored before it is acted on. Only one runner
//! per harness.db executes, whichever edition it belongs to; any other opens the world for watching.
//! Rust counterpart of `src/harness/runner.js`.
//!
//! The original runs a few tasks at once on one event loop. Here `run_ready` works on one task after
//! another and returns when nothing can go on, so it belongs on a thread of its own with its own
//! `Harness`; `stopper` stops it from any other. A write the database refuses ends the pass: what was
//! under way is taken up again on the next one, as after a restart.
use crate::db::refused_write;
use crate::events::{About, TERMINAL};
use crate::index::{text, Agent, Harness, Row, Task, ToolCall, Usage};
use crate::models::place;
use crate::providers::{self, Reply, Request, Stop, Trouble};
use crate::tools;
use liminal_base::{fail, files, js, json, Db, Fail, Res, Value};
use std::cell::{Cell, RefCell};
use std::fs;
use std::path::PathBuf;

const MEMORY_TOOLS: &[&str] = &["recall", "remember"];
const GIT_TOOLS: &[&str] = &["git_status", "git_diff", "git_log", "git_commit"];
const POLL: std::time::Duration = std::time::Duration::from_millis(5);
const LOCK: &str = "harness.lock"; // the owner's pid, for messages only
const MUTEX: &str = "harness.mutex"; // the lock itself
/// The most room for which a reply cap is sent to the model.
const REPLY_CAP_FROM: i64 = 4096;

type Chat<'h> = Box<dyn Fn(&Request<'_>) -> Result<Reply, Trouble> + 'h>;
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Status { pub active: bool, pub paused: bool, /** The pid that runs this world instead. */ pub owner: Option<i64>, pub problem: Option<String> }

pub struct Runner<'h> { h: &'h Harness, chat: Chat<'h>, stop: Stop, paused: Cell<bool>, lock: RefCell<Option<(Db, PathBuf)>>, owner: Cell<Option<i64>>, problem: RefCell<Option<String>> }

/// Why a turn did not go on: the runner was stopped, or something failed.
enum Halt { Stopped, Failed(Fail) }
impl From<Fail> for Halt { fn from(e: Fail) -> Self { Halt::Failed(e) } }

impl<'h> Runner<'h> {
    pub fn new(h: &'h Harness) -> Self { Self::with(h, providers::chat) }
    /// With another way to ask a model, for a test.
    pub fn with(h: &'h Harness, chat: impl Fn(&Request<'_>) -> Result<Reply, Trouble> + 'h) -> Self {
        Self { h, chat: Box::new(chat), stop: Stop::default(), paused: Cell::new(false), lock: RefCell::default(), owner: Cell::new(None), problem: RefCell::default() }
    }
    /// Takes the execution lock. False when another live process, of either edition, runs this world.
    /// The lock is a write lock SQLite takes on a file of its own, so the operating system drops it
    /// when its owner ends, however it ends.
    pub fn start(&self) -> Res<bool> {
        if self.lock.borrow().is_some() { return Ok(true); }
        let (file, mutex) = (self.h.folder.join(LOCK), self.h.folder.join(MUTEX));
        // Made only when missing: on POSIX, closing any handle to the file drops this process's lock.
        let private = |o: &mut fs::OpenOptions| {
            o.write(true);
            #[cfg(unix)]
            std::os::unix::fs::OpenOptionsExt::mode(o, 0o600);
        };
        let mut new = fs::OpenOptions::new();
        private(new.create_new(true));
        if let Err(e) = new.open(&mutex) { if e.kind() != std::io::ErrorKind::AlreadyExists { return Err(e.into()); } }
        let db = Db::open(&mutex)?;
        db.exec("PRAGMA busy_timeout=2000")?; // the OS may take a moment to drop a dead owner's lock
        if let Err(e) = db.exec("BEGIN IMMEDIATE") {
            if e.0 != "database is locked" { return Err(e); }
            self.owner.set(Self::pid_in(&file));
            return Ok(false);
        }
        let mut said = fs::OpenOptions::new();
        private(said.create(true).truncate(true));
        std::io::Write::write_all(&mut said.open(&file)?, json!({ "pid": std::process::id() }).to_string().as_bytes())?;
        *self.lock.borrow_mut() = Some((db, file));
        self.owner.set(None);
        Ok(true)
    }
    fn pid_in(file: &std::path::Path) -> Option<i64> {
        files::read_text(file, 1024).ok().flatten().and_then(|t| serde_json::from_str::<Value>(&t).ok()).and_then(|v| js::safe_int(&v["pid"]))
    }
    /// Gives the lock back. The mutex file stays: deleting it could let two processes lock two files.
    pub fn close(&self) {
        self.stop.stop();
        self.paused.set(true);
        if let Some((_, file)) = self.lock.borrow_mut().take() { if Self::pid_in(&file) == Some(std::process::id().into()) { let _ = fs::remove_file(file); } }
    }
    pub fn status(&self) -> Status { Status { active: self.lock.borrow().is_some(), paused: self.paused.get(), owner: self.owner.get(), problem: self.problem.borrow().clone() } }
    /// Stops the work under way from another thread; its task goes back to the queue. `stop_all` on
    /// the runner's own thread then keeps the queue still.
    pub fn stopper(&self) -> Stop { self.stop.clone() }
    pub fn stop_all(&self) -> Res<()> {
        self.paused.set(true);
        self.stop.stop();
        self.h.dev.stop_checks(); // an agent's check also stops with its task
        self.h.events.append("harness.stop", json!({ "stopped": true }), About::default()).map(|_| ())
    }
    pub fn resume(&self) -> Res<()> {
        self.paused.set(false);
        self.stop.reset();
        self.h.events.append("harness.stop", json!({ "stopped": false }), About::default()).map(|_| ())
    }

    /// Works until nothing can go on: everything left is done, waits on a person, or is stopped.
    /// Returns how many times a task was taken up. Does nothing without the lock.
    pub fn run_ready(&self) -> Res<usize> {
        if self.lock.borrow().is_none() { return Ok(0); }
        let pass = || -> Res<usize> {
            self.h.settle()?; // a world opened with `attach` is cleaned up first: no one else runs it now
            let mut taken = 0;
            while !self.paused.get() && !self.stop.stopped() {
                let acted = self.h.automation_tick()?; // due schedules and retries; nothing automatic fires while stopped
                self.h.start_check_steps()?; // workflow check steps run only in the process that executes
                match self.next()? { Some(id) => { self.work(&id)?; taken += 1; } None if self.h.checks_running() > 0 => std::thread::sleep(POLL), None if acted => {} None => break }
                self.h.poll_checks()?;
            }
            if self.stop.stopped() { self.h.dev.stop_checks(); }
            while self.h.checks_running() > 0 { self.h.poll_checks()?; std::thread::sleep(POLL); }
            Ok(taken)
        };
        pass().inspect(|_| { self.problem.replace(None); }).inspect_err(|e| {
            self.h.unsettle();
            self.problem.replace(Some(format!("This world could not go on ({e}). What was under way is taken up again on the next try.")));
        })
    }
    /// The next task that may start: the highest priority first, then the oldest.
    fn next(&self) -> Res<Option<String>> {
        // A suspended agent's queued tasks wait where they are until the owner reinstates the agent.
        for t in self.h.rows("SELECT t.id, t.agent_id FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.status='queued' AND a.suspended_at IS NULL ORDER BY t.priority DESC, t.created_at, t.rowid", &[])? {
            let (id, agent) = (text(&t, "id"), text(&t, "agent_id"));
            if self.h.elsewhere(&id)?.is_some() { continue; }
            // Shown blocked, with the reason, and recorded once: the state does not change again while it holds.
            if let Some(why) = self.gate(&agent)? { self.h.agent_state(&agent, "blocked", Some(&id), Some(&why))?; continue; }
            return Ok(Some(id));
        }
        Ok(None)
    }
    /// Why an agent's model may not be asked now, or nothing: a spending limit the owner set holds a
    /// model's task in the queue. A script uses no tokens.
    fn gate(&self, agent: &str) -> Res<Option<String>> {
        if self.h.agent(agent)?.scripted { return Ok(None); }
        Ok(self.h.spend_gate(agent).map(|stop| stop["reason"].as_str().unwrap_or("").to_owned()))
    }

    fn work(&self, id: &str) -> Res<()> {
        let h = self.h;
        let t = h.task(id)?;
        if t.status != "queued" { return Ok(()); }
        h.events.transaction(|| { h.set_status(id, "running", None)?; h.agent_state(&t.agent_id, "planning", Some(id), None) })?;
        match self.turns(id) {
            Ok(()) => Ok(()),
            Err(Halt::Stopped) => {
                if h.task(id)?.status != "running" { return Ok(()); }
                h.events.transaction(|| { h.set_status(id, "queued", Some("Stopped with Stop All."))?; h.agent_state(&t.agent_id, "idle", Some(id), None) })
            }
            Err(Halt::Failed(e)) if refused_write(&e) => Err(e),
            Err(Halt::Failed(e)) => h.finish(id, "failed", None, Some(js::head(&e.0, 1000))).map(|_| ()),
        }
    }
    fn turns(&self, id: &str) -> Result<(), Halt> {
        let h = self.h;
        let mut last = String::new();
        loop {
            if self.stop.stopped() { return Err(Halt::Stopped); }
            let t = h.task(id)?;
            if t.ended() { return Ok(()); }
            if let Some(call) = h.next_call(id)? {
                // Every handled call must leave its state; if one does not, fail the task instead of spinning.
                let now = format!("{}{}", call.id, call.state);
                if last == now { return Err(Fail(format!("Tool call {} did not advance from \"{}\".", call.seq, call.state)).into()); }
                last = now;
                if self.handle(&t, &call)? { return Ok(()); }
                continue;
            }
            last.clear();
            if self.ask(&t)? { return Ok(()); }
        }
    }
    /// One model step. True when the task is over or waits.
    fn ask(&self, t: &Task) -> Result<bool, Halt> {
        let h = self.h;
        let id = t.id.as_str();
        let about = About::task(&t.agent_id, id);
        // Checked before every model call. At a limit the task goes back to the queue as it stands.
        if let Some(why) = self.gate(&t.agent_id)? {
            h.events.transaction(|| { h.set_status(id, "queued", Some(&why))?; h.agent_state(&t.agent_id, "blocked", Some(id), Some(&why)) })?;
            return Ok(true);
        }
        let spent = |limit: &str, used: i64, max: i64, why: String| -> Res<bool> {
            h.events.transaction(|| { h.events.append("task.budget", json!({ "limit": limit, "used": used, "max": max }), about)?; h.finish(id, "failed", None, Some(&why)) }).map(|_| true)
        };
        let (b, u, tokens) = (t.budget, t.usage, h.token_budget(id)?);
        if u.steps >= b.max_steps { return Ok(spent("steps", u.steps, b.max_steps, format!("Stopped at the step limit ({} model steps).", b.max_steps))?); }
        if tokens.left <= 0 { return Ok(spent("tokens", tokens.used, tokens.max, format!("Stopped at the token budget ({} of {}{}).", tokens.used, tokens.max, if u.estimated { ", partly estimated" } else { "" }))?); }
        if u.ms >= b.max_ms { return Ok(spent("time", u.ms, b.max_ms, format!("Stopped at the time limit ({} s of work).", js::round(b.max_ms as f64 / 1000.0)))?); }
        let agent = h.agent(&t.agent_id)?;
        h.agent_state(&agent.id, "working", Some(id), None)?;
        let department = self.department_of(&agent.id)?;
        let started = h.now();
        let messages = h.messages(id)?;
        let mut offered = h.offered(&agent.id, tools::definitions())?;
        // A task that writes a draft for the owner saves nothing to memory.
        if h.private(id)?.is_some() { offered.retain(|d| d["function"]["name"] != "remember"); }
        // What is left after this input is the most the reply may use. The input size is an estimate.
        let mut cap = None;
        if !agent.scripted {
            let input = providers::estimate(&js::stringify(&messages.clone().into())) + providers::estimate(&js::stringify(&offered.clone().into()));
            let room = tokens.left - input;
            if room < 1 { return Ok(spent("tokens", tokens.used, tokens.max, format!("Stopped at the token budget ({} of {} used): the next call needs about {input} for its input alone.", tokens.used, tokens.max))?); }
            // Sent only near the end of the budget: some endpoints refuse a cap above their model's own.
            if room <= REPLY_CAP_FROM { cap = Some(room); }
        }
        let (reply, answered) = self.answer(t, &agent, &messages, &offered, cap)?;
        if self.stop.stopped() { return Err(Halt::Stopped); } // a late reply is not kept
        if h.task(id)?.ended() { return Ok(true); } // cancelled by another process meanwhile
        // A reply cut off by our cap is incomplete: count it, but act on none of it.
        let cut = reply.truncated && cap.is_some_and(|c| reply.usage.output >= c);
        let kept = if cut { Reply { calls: Vec::new(), protocol_error: None, ..reply.clone() } } else { reply };
        let ms = h.now() - started;
        h.events.transaction(|| {
            h.record_step(id, &Agent { provider: answered, ..agent }, &kept, ms, department)?;
            if !cut { return Ok(()); }
            let b = h.token_budget(id)?;
            spent("tokens", b.used, b.max, format!("The reply was cut off at the token budget ({} of {}), so none of its actions were run.", b.used, b.max)).map(|_| ())
        })?;
        if cut { return Ok(true); }
        if !kept.calls.is_empty() || kept.protocol_error.is_some() { return Ok(false); }
        h.finish(id, "done", Some(js::head(&kept.text, 20_000)), None)?;
        Ok(true)
    }
    /// The agent's own model first, then the fallbacks the owner put on its route, in order. A script
    /// has none. Only a model that could not be reached is stood in for: one that answered with a
    /// refusal or a bad reply fails the task with its reason, and the task's text goes nowhere else.
    fn answer(&self, t: &Task, agent: &Agent, messages: &[Value], offered: &[Value], cap: Option<i64>) -> Result<(Reply, Value), Halt> {
        let h = self.h;
        let mut route = vec![agent.provider.clone()];
        if !agent.scripted { route.extend(h.fallbacks(&agent.id)?); }
        // A contact's record handed over for models on this computer only goes to no other model,
        // whatever the route says now: one elsewhere, or one that cannot be placed, is left out.
        if h.contact_held(&t.id)?.is_some_and(|d| !d.off_device) { route.retain(|c| providers::validate(c).is_ok_and(|v| place(&v) == "here")); }
        if route.is_empty() { return Err(Fail(format!("This task was handed a contact's record for models on this computer only, and {} has no model here.", agent.name)).into()); }
        let named = |i: usize| if route[i] == agent.provider { agent.provider_label.clone() } else { providers::validate(&route[i]).map_or_else(|_| "a setting this build refuses".into(), |c| providers::label(&c)) };
        for (i, setting) in route.iter().enumerate() {
            // Checked again on every turn, not only when the agent was saved: a stored setting (say,
            // from a restored backup) never reaches a model this app would refuse to set up.
            let asked = providers::validate(setting).map_err(Trouble::from).and_then(|config| (self.chat)(&Request { config: &config, messages, tools: offered, stop: &self.stop, timeout_ms: t.budget.call_timeout_ms, max_output_tokens: cap, keys: &h.keys() }));
            let e = match asked { Ok(reply) => return Ok((reply, setting.clone())), Err(e) => e };
            if self.stop.stopped() || e.aborted { return Err(Halt::Stopped); }
            let message = js::head(&e.text, 500);
            let on = i + 1 < route.len() && e.unreachable;
            h.events.transaction(|| {
                h.events.append("provider.error", json!({ "provider": named(i), "message": message }), About::task(&agent.id, &t.id))?;
                if on { h.events.append("route.fallback", json!({ "from": named(i), "to": named(i + 1), "reason": js::head(message, 300) }), About::task(&agent.id, &t.id))?; }
                Ok(())
            })?;
            if !on { return Err(Fail(e.text).into()); }
        }
        Err(Fail::new("No model answered.").into())
    }
    /// The agent's department as it is now, for the step's own record (`departmentSnapshot` of economy.js). A malformed relation stays
    /// unknown, not falsely unassigned.
    fn department_of(&self, agent: &str) -> Res<Row> {
        let Some(r) = self.h.row("SELECT a.department_id AS assigned, d.id AS id, d.name AS name FROM agents a LEFT JOIN departments d ON d.id=a.department_id WHERE a.id=?", &[agent.into()])? else { fail!("No such agent.") };
        let known = crate::economy::valid_department(&r["id"], &r["name"]);
        if !r["assigned"].is_null() && !known { return Ok(Row::new()); }
        Ok([("departmentId".to_owned(), r["id"].clone()), ("departmentName".to_owned(), r["name"].clone())].into_iter().collect())
    }

    /// Handles the next open tool call. True when the task must wait (an approval, a sub-task).
    fn handle(&self, t: &Task, call: &ToolCall) -> Res<bool> {
        let h = self.h;
        let end = |state: &str, output: &str, outcome: &str| h.complete_call(call, state, output, outcome).map(|()| false);
        let ask = || h.request_approval(call).map(|_| true);
        let fresh = call.state == "planned";
        match call.state.as_str() {
            "invalid" => return end("error", call.output.as_deref().filter(|o| !o.is_empty()).unwrap_or("Invalid tool call."), "refused"),
            "denied" => return end("rejected", "The user did not approve this action. Do not try it again unless the user asks.", "denied"),
            "pending" => return ask(),
            "waiting" => return self.collect(t, call),
            _ => {}
        }
        // The owner's autonomy level decides first. A call above it is refused before any approval is
        // asked, and one approved earlier is refused too if the level was lowered since.
        if let Some(why) = h.level_refusal(&t.agent_id, call)? {
            h.events.transaction(|| {
                for a in h.rows("SELECT id FROM approvals WHERE call_id=? AND status='approved'", &[call.id.as_str().into()])? {
                    h.run("UPDATE approvals SET status='void', decided_at=COALESCE(decided_at,?) WHERE id=?", &[h.now().into(), a["id"].clone()])?;
                    h.events.append("approval.decided", json!({ "approvalId": a["id"], "decision": "void" }), About::task(&t.agent_id, &t.id))?;
                }
                Ok(())
            })?;
            return end("error", &why, "refused");
        }
        // A draft for the owner saves nothing to memory, where later tasks would be handed what the
        // owner may drop. Refused before any approval is asked.
        if call.tool == "remember" {
            if let Some(d) = h.private(&t.id)? {
                return end("error", if d.contact { "This task was handed a contact's record, so it saves nothing to memory. Put what matters in your reply: it is filed on the contact." }
                    else { "This task writes a draft for the owner, so it saves nothing to memory. Put what matters in your reply: the owner reads it as a proposal." }, "refused");
            }
        }
        match call.risk.as_str() {
            "write" if fresh => return ask(),
            "delegate" if fresh => return self.delegate(t, call),
            // A check waits for the owner unless the owner turned asking off for that check.
            "command" if fresh => return if h.check_asks(&t.project_id, &call.args)? { ask() } else { self.command(t, call) },
            "write" | "command" => {
                // The approval must be bound to exactly this call's tool and arguments.
                let a = h.row("SELECT digest, status FROM approvals WHERE call_id=?", &[call.id.as_str().into()])?;
                let bound = a.is_some_and(|a| a["status"] == "approved" && a["digest"] == call.digest.as_str()) && tools::digest(&call.tool, &call.args) == call.digest;
                if !bound { return end("error", &format!("This {} did not match its approval, so it was not run.", if call.risk == "write" { "write" } else { "check" }), "refused"); }
            }
            "read" => {}
            _ => return end("error", &format!("{} does not run here.", call.tool), "refused"),
        }
        if call.risk == "command" { self.command(t, call) } else { self.execute(t, call) }
    }
    fn ran(&self, t: &Task, call: &ToolCall, ms: i64, ok: bool, out: &str) -> Res<bool> {
        let h = self.h;
        h.events.transaction(|| {
            h.add_usage(&t.id, Usage { ms, ..Usage::default() })?;
            h.complete_call(call, if ok { "done" } else { "error" }, out, if ok { "ok" } else { "error" })
        })?;
        Ok(false)
    }
    fn used(&self, call: &ToolCall) -> Res<()> { self.h.run("UPDATE approvals SET status='used', decided_at=COALESCE(decided_at,?) WHERE call_id=?", &[self.h.now().into(), call.id.as_str().into()]) } // single use
    /// Runs a check the owner defined. The task holds its slot while the check runs; Stop All stops
    /// everything the check started.
    fn command(&self, t: &Task, call: &ToolCall) -> Res<bool> {
        let h = self.h;
        h.events.transaction(|| {
            if call.state == "approved" { self.used(call)?; }
            h.call_state(&call.id, "running", None)?;
            h.agent_state(&t.agent_id, "testing", Some(&t.id), None)
        })?;
        let started = h.now();
        match h.check_for_agent(t, call, &self.stop) {
            Ok(run) => { let r = h.await_check(&run)?; let (out, ok) = h.check_told(&run)?; self.ran(t, call, (r["finishedAt"].as_i64().unwrap_or(started) - r["startedAt"].as_i64().unwrap_or(started)).max(0), ok, &out) }
            Err(e) if refused_write(&e) => Err(e),
            Err(e) => self.ran(t, call, h.now() - started, false, &format!("Error: {e}")),
        }
    }
    fn execute(&self, t: &Task, call: &ToolCall) -> Res<bool> {
        let h = self.h;
        h.events.transaction(|| {
            if call.risk == "write" { self.used(call)?; }
            h.call_state(&call.id, "running", None)?;
            h.agent_state(&t.agent_id, "tool", Some(&t.id), None)
        })?;
        let started = h.now();
        let run = || -> Res<String> {
            if MEMORY_TOOLS.contains(&call.tool.as_str()) {
                if self.stop.stopped() { fail!("Stopped before anything was saved."); }
                return h.memory_tool(&call.tool, &call.args, t);
            }
            if GIT_TOOLS.contains(&call.tool.as_str()) { return h.git_tool(&call.tool, &call.args, t); }
            let was = if call.risk == "write" { h.asked_state(call)? } else { None };
            tools::run(&call.tool, &call.args, &h.project(&t.project_id)?.workspace, was.as_deref())
        };
        let (out, ok) = match run() { Ok(out) => (out, true), Err(e) if refused_write(&e) => return Err(e), Err(e) => (format!("Error: {e}"), false) };
        self.ran(t, call, h.now() - started, ok, &out)
    }
    /// True when this task, or a task it was delegated from, belongs to a workflow run that a schedule
    /// or a trigger started rather than the owner by hand.
    fn unattended(&self, t: &Task) -> Res<bool> {
        let mut at = Some(t.id.clone());
        for _ in 0..8 {
            let Some(id) = at else { break };
            if let Some(r) = self.h.row("SELECT r.trigger FROM workflow_tasks w JOIN workflow_runs r ON r.id=w.run_id WHERE w.task_id=?", &[id.as_str().into()])? { return Ok(r["trigger"] != "manual"); }
            at = self.h.task(&id)?.parent_id;
        }
        Ok(false)
    }
    /// Starts a sub-task and waits for it.
    fn delegate(&self, t: &Task, call: &ToolCall) -> Res<bool> {
        let h = self.h;
        let arg = |k: &str| call.args[k].as_str().unwrap_or("");
        let hand = || -> Res<()> {
            let Some(target) = h.row("SELECT id FROM agents WHERE lower(name)=lower(?) AND fired_at IS NULL", &[js::trim(arg("agent")).into()])? else { fail!("There is no agent named \"{}\".", js::head(arg("agent"), 40)) };
            if target["id"] == t.agent_id.as_str() { fail!("Do this part yourself instead of delegating it to yourself."); }
            // Work a schedule or a trigger started may only reach agents cleared for it, however it gets to them.
            if self.unattended(t)? { if let Some(held) = h.scheduled_refusal(target["id"].as_str().unwrap_or(""))? { fail!("{held}"); } }
            h.events.transaction(|| {
                h.agent_state(&t.agent_id, "collaborating", Some(&t.id), None)?;
                let child = h.create_task(&json!({ "projectId": t.project_id, "agentId": target["id"], "parentId": t.id, "title": arg("title"), "goal": arg("goal"), "budget": t.budget.to_json() }))?;
                h.call_state(&call.id, "waiting", Some(&child.id))?;
                h.set_status(&t.id, "waiting", Some("Waiting for a sub-task."))?;
                h.agent_state(&t.agent_id, "dependencies", Some(&t.id), None)
            })
        };
        match hand() {
            Ok(()) => Ok(true),
            Err(e) if refused_write(&e) => Err(e),
            Err(e) => h.complete_call(call, "error", &format!("Could not delegate: {e}"), "error").map(|()| false),
        }
    }
    /// A delegated sub-task's result becomes the delegate call's output once the sub-task ends.
    fn collect(&self, t: &Task, call: &ToolCall) -> Res<bool> {
        let h = self.h;
        let child = h.task(call.child_id.as_deref().unwrap_or(""))?;
        if !TERMINAL.contains(&child.status.as_str()) {
            if t.status != "waiting" { h.events.transaction(|| { h.set_status(&t.id, "waiting", Some("Waiting for a sub-task."))?; h.agent_state(&t.agent_id, "dependencies", Some(&t.id), None) })?; }
            return Ok(true);
        }
        let who = h.agent(&child.agent_id)?.name;
        let done = child.status == "done";
        let out = if done { format!("{who} finished \"{}\":\n{}", child.title, child.result.unwrap_or_default()) } else { format!("{who}'s sub-task \"{}\" {}: {}", child.title, child.status, child.error.unwrap_or_default()) };
        h.complete_call(call, if done { "done" } else { "error" }, &out, if done { "ok" } else { "error" }).map(|()| false)
    }
}
impl Drop for Runner<'_> { fn drop(&mut self) { self.close(); } }
