//! Drives queued tasks through the harness, every step stored before it is acted on. Only one runner
//! per harness.db executes, whichever edition it belongs to; any other opens the world for watching.
//! Rust counterpart of `src/harness/runner.js`.
//!
//! A few tasks run at once, one for each agent. The original does this on one event loop; here
//! `run_ready` is that loop: it asks each model on a thread of its own, goes on with the other tasks
//! meanwhile, and returns when nothing can go on. It belongs on a thread of its own with its own
//! `Harness`; `stopper` stops it from any other. What is already done, a reply that was paid for or a
//! tool that ran, is kept in memory when the database refuses it, and is written first on the next call.
use crate::db::refused_write;
use crate::events::{About, TERMINAL};
use crate::index::{text, Agent, Harness, Row, Task, ToolCall, Usage};
use crate::models::place;
use crate::plugins::{self, Begun, ToolRun};
use crate::providers::{self, Reply, Request, Stop, Trouble};
use crate::tools;
use liminal_base::{fail, files, js, json, Db, Fail, Res, Value};
use std::cell::{Cell, RefCell};
use std::fs;
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, TryRecvError};
use std::time::{Duration, Instant};

const MEMORY_TOOLS: &[&str] = &["recall", "remember"];
const GIT_TOOLS: &[&str] = &["git_status", "git_diff", "git_log", "git_commit"];
const POLL: Duration = Duration::from_millis(5); // while a check runs
const LOOK: Duration = Duration::from_millis(100); // while only models are asked: for a task cancelled or queued elsewhere
const TICK: Duration = Duration::from_millis(crate::watch::TICK_MS as u64);
const LOCK: &str = "harness.lock"; // the owner's pid, for messages only
const MUTEX: &str = "harness.mutex"; // the lock itself
/// The most room for which a reply cap is sent to the model.
const REPLY_CAP_FROM: i64 = 4096;

/// Who asks the models: this edition's own connections, on threads, or a test in place of them.
enum Chat<'h> { Network, Here(Asker<'h>) }
type Asker<'h> = Box<dyn Fn(&Request<'_>) -> Result<Reply, Trouble> + 'h>;
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Status { pub active: bool, pub paused: bool, /** The tasks under way. */ pub running: Vec<String>, /** The pid that runs this world instead. */ pub owner: Option<i64>, pub problem: Option<String> }

/// A task under way. `last` is the call handled before, to see that it left its state.
struct Job { id: String, agent: String, stop: Stop, cancelled: bool, last: String, at: Step }
enum Step { /** The next turn may be taken. */ Turn, Asking(Box<Asking>), Testing(ToolCall, String), /** A plugin's tool. */ Computing(ToolCall, Box<ToolRun>), /** Done, and not saved yet. */ Keep(Keep) }
/// One model step: the models that may be asked in order, which one is, and what is asked.
struct Asking { route: Vec<Value>, at: usize, messages: Vec<Value>, offered: Vec<Value>, cap: Option<i64>, timeout_ms: i64, agent: Agent, department: Row, started: i64, reply: Receiver<Result<Reply, Trouble>> }
enum Keep {
    Unanswered(Box<Asking>, Trouble),
    /// `waited` is set once the database refused it.
    Reply { asking: Box<Asking>, reply: Reply, cut: bool, ms: i64, waited: bool },
    Done(String), Failed(String), Stopped,
    Ran { call: ToolCall, ms: i64, ok: bool, out: String, /** What a plugin's tool leaves in the log. */ event: Option<Value> },
    /// A tool that writes to the database itself, or a check, was refused before anything was done.
    Again(ToolCall),
}
enum Flow { Go, /** Something else has to happen first. */ Wait, /** The task ended, or waits for a person or a sub-task. */ Over }

pub struct Runner<'h> {
    h: &'h Harness, chat: Chat<'h>, stop: Stop, paused: Cell<bool>, lock: RefCell<Option<(Db, PathBuf)>>, owner: Cell<Option<i64>>, problem: RefCell<Option<String>>,
    concurrency: Cell<usize>, jobs: RefCell<Vec<Job>>, wake: Sender<()>, woken: Receiver<()>,
}

impl<'h> Runner<'h> {
    pub fn new(h: &'h Harness) -> Self { Self::made(h, Chat::Network) }
    /// With another way to ask a model, for a test. It is asked on the runner's own thread.
    pub fn with(h: &'h Harness, chat: impl Fn(&Request<'_>) -> Result<Reply, Trouble> + 'h) -> Self { Self::made(h, Chat::Here(Box::new(chat))) }
    fn made(h: &'h Harness, chat: Chat<'h>) -> Self {
        let (wake, woken) = mpsc::channel();
        Self { h, chat, stop: Stop::default(), paused: Cell::new(false), lock: RefCell::default(), owner: Cell::new(None), problem: RefCell::default(), concurrency: Cell::new(2), jobs: RefCell::default(), wake, woken }
    }
    /// How many tasks run at once, from 1 to 8. Lowering it cancels nothing: the next one waits for room.
    pub fn set_concurrency(&self, n: usize) { self.concurrency.set(n.clamp(1, 8)); }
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
    /// What is done and not saved is tried once more; what is refused now is lost, and its task is
    /// taken up from where the database has it when the world opens again.
    pub fn close(&self) {
        self.stop.stop();
        self.paused.set(true);
        self.h.dev.stop_checks();
        self.jobs.borrow_mut().retain(|j| !matches!(j.at, Step::Testing(..))); // its check is not waited for
        let _ = self.unwind();
        self.jobs.borrow_mut().clear();
        if let Some((_, file)) = self.lock.borrow_mut().take() { if Self::pid_in(&file) == Some(std::process::id().into()) { let _ = fs::remove_file(file); } }
    }
    pub fn status(&self) -> Status { Status { active: self.lock.borrow().is_some(), paused: self.paused.get(), running: self.jobs.borrow().iter().map(|j| j.id.clone()).collect(), owner: self.owner.get(), problem: self.problem.borrow().clone() } }
    /// Stops the work under way from another thread; its task goes back to the queue. `stop_all` on
    /// the runner's own thread then keeps the queue still.
    pub fn stopper(&self) -> Stop { self.stop.clone() }
    pub fn stop_all(&self) -> Res<()> {
        self.paused.set(true);
        self.stop.stop();
        self.h.dev.stop_checks(); // an agent's check also stops with its task
        self.h.stop_plugins(None); // and a tool someone is trying
        self.h.events.append("harness.stop", json!({ "stopped": true }), About::default())?;
        self.unwind().inspect_err(|e| self.trouble(e))
    }
    /// Begins in a world that is already stopped: nothing starts until `resume`. Nobody pressed
    /// anything now, so nothing is recorded, and `run_ready` still saves what was done.
    pub fn hold(&self) { self.paused.set(true); }
    pub fn resume(&self) -> Res<()> {
        self.paused.set(false);
        self.stop.reset();
        self.h.events.append("harness.stop", json!({ "stopped": false }), About::default()).map(|_| ())
    }

    /// Cancels a task and everything under it, and stops what of it is under way. Answers which.
    pub fn cancel(&self, task: &str) -> Res<Vec<String>> {
        let ids = self.h.cancel_task(task)?;
        for j in self.jobs.borrow_mut().iter_mut().filter(|j| ids.contains(&j.id)) { j.cancelled = true; j.stop.stop(); }
        Ok(ids)
    }

    /// Works until nothing can go on: everything left is done, waits on a person, or is stopped.
    /// Returns how many times a task was taken up. Does nothing without the lock. While paused it
    /// starts nothing, but still saves what a full disk refused before. After an error it is called
    /// again a moment later: what was under way is still held here and goes on then.
    pub fn run_ready(&self) -> Res<usize> {
        if self.lock.borrow().is_none() { return Ok(0); }
        self.pass().inspect(|_| { self.problem.replace(None); }).inspect_err(|e| {
            self.trouble(e);
            // Not the database's doing: everything is taken up from its record, as after a restart.
            if !refused_write(e) { for j in self.jobs.take() { j.stop.stop(); } self.h.unsettle(); }
        })
    }
    /// The words are kept here, for the storage cannot hold them.
    fn trouble(&self, e: &Fail) {
        let why = if refused_write(e) { format!("This world could not save to its database ({e}).") } else { "A task could not go on because of an unexpected error.".into() };
        let unsaved = refused_write(e) && (self.jobs.borrow().iter().any(|j| matches!(j.at, Step::Keep(_))) || self.h.dev.unsaved());
        self.problem.replace(Some(format!("{why} What was about to start waits, and is tried again every few seconds.{}", if unsaved { " What is already done is kept in memory until it can be saved, and is lost if this world closes first." } else { "" })));
    }
    fn halted(&self) -> bool { self.paused.get() || self.stop.stopped() }
    fn pass(&self) -> Res<usize> {
        let h = self.h;
        h.settle()?; // a world opened with `attach` is cleaned up first: no one else runs it now
        self.save()?;
        let (mut taken, mut looked, mut free) = (0, Instant::now(), true);
        while !self.halted() {
            let mut acted = false;
            if free || looked.elapsed() >= TICK {
                looked = Instant::now();
                acted = h.automation_tick()?; // due schedules and retries; nothing automatic fires while stopped
                h.start_check_steps()?; // workflow check steps run only in the process that executes
            }
            taken += self.pick()?;
            let (moved, over) = self.turn()?;
            let ended = h.poll_checks()?;
            free = over || ended || acted;
            if free || moved { continue; }
            let (asks, checks) = (!self.jobs.borrow().is_empty(), h.checks_running() > 0);
            if !asks && !checks { break; }
            let computes = self.jobs.borrow().iter().any(|j| matches!(j.at, Step::Computing(..)));
            if let Err(RecvTimeoutError::Timeout) = self.woken.recv_timeout(if checks || computes { POLL } else { LOOK }) { self.look()?; }
        }
        if self.halted() {
            self.unwind()?;
            h.dev.stop_checks();
            while h.checks_running() > 0 { h.poll_checks()?; std::thread::sleep(POLL); }
        }
        Ok(taken)
    }
    /// A task cancelled by another process or window: its model is no longer asked and its check stops.
    fn look(&self) -> Res<()> {
        for j in self.jobs.borrow_mut().iter_mut().filter(|j| !j.cancelled) { if self.h.task(&j.id)?.ended() { j.cancelled = true; j.stop.stop(); } }
        Ok(())
    }
    /// Every task under way stops and goes back to the queue, after what it had done is saved.
    fn unwind(&self) -> Res<()> {
        for j in self.jobs.borrow().iter() { j.stop.stop(); } // it stays stopped, also after a resume
        self.save()?;
        while !self.jobs.borrow().is_empty() { if !self.turn()?.0 { std::thread::sleep(POLL); } self.h.poll_checks()?; }
        Ok(())
    }
    /// Tries again to write what is already done, in order, before anything new is started.
    fn save(&self) -> Res<()> {
        let (mut refused, mut i) = (Ok(()), 0);
        while i < self.jobs.borrow().len() {
            let mut j = self.jobs.borrow_mut().remove(i);
            let mut end = Ok(Flow::Go);
            while matches!((&j.at, &end), (Step::Keep(_), Ok(Flow::Go))) { end = self.step(&mut j); }
            if !matches!(end, Ok(Flow::Over)) { self.jobs.borrow_mut().insert(i, j); i += 1; }
            match end { Err(e) if refused_write(&e) => refused = Err(e), Err(e) => return Err(e), Ok(_) => {} }
        }
        refused
    }
    /// Starts what may start now: the highest priority first, then the oldest, one task for each agent.
    fn pick(&self) -> Res<usize> {
        let (h, mut taken) = (self.h, 0);
        let mut busy: Vec<String> = self.jobs.borrow().iter().map(|j| j.agent.clone()).collect();
        if busy.len() >= self.concurrency.get() { return Ok(0); }
        // A suspended agent's queued tasks wait where they are until the owner reinstates the agent.
        for t in h.rows("SELECT t.id, t.agent_id FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.status='queued' AND a.suspended_at IS NULL ORDER BY t.priority DESC, t.created_at, t.rowid", &[])? {
            if self.jobs.borrow().len() >= self.concurrency.get() || self.halted() { break; }
            let (id, agent) = (text(&t, "id"), text(&t, "agent_id"));
            if busy.contains(&agent) { continue; }
            // Shown blocked, with the reason, and recorded once: the state does not change again while it holds.
            if let Some(why) = self.gate(&agent)? { h.agent_state(&agent, "blocked", Some(&id), Some(&why))?; continue; }
            if h.task(&id)?.status != "queued" { continue; }
            h.events.transaction(|| { h.set_status(&id, "running", None)?; h.agent_state(&agent, "planning", Some(&id), None) })?;
            busy.push(agent.clone());
            taken += 1;
            self.jobs.borrow_mut().push(Job { id, agent, stop: self.stop.part(), cancelled: false, last: String::new(), at: Step::Turn });
            let last = self.jobs.borrow().len() - 1;
            self.drive(last)?;
        }
        Ok(taken)
    }
    /// Takes every task as far as it goes now. Says whether any moved and whether any is over.
    fn turn(&self) -> Res<(bool, bool)> {
        let (mut moved, mut over, mut i) = (false, false, 0);
        while i < self.jobs.borrow().len() {
            let (m, o) = self.drive(i)?;
            (moved, over) = (moved || m, over || o);
            if !o { i += 1; }
        }
        Ok((moved, over))
    }
    /// Takes one task on until it waits, for a model's answer too, or is over and is let go.
    fn drive(&self, i: usize) -> Res<(bool, bool)> {
        let mut j = self.jobs.borrow_mut().remove(i);
        let mut moved = false;
        let end = loop {
            let asked = matches!(j.at, Step::Asking(_));
            match self.step(&mut j) {
                Ok(Flow::Go) => { moved = true; if !asked && matches!(j.at, Step::Asking(_)) { break Ok(false); } }
                Ok(Flow::Wait) => break Ok(false),
                Ok(Flow::Over) => break Ok(true),
                Err(e) => break Err(e),
            }
        };
        if !matches!(end, Ok(true)) { self.jobs.borrow_mut().insert(i, j); }
        end.map(|over| (moved || over, over))
    }

    /// One step of a task. When the database refuses a write the task keeps its place: nothing is asked
    /// or run twice for the sake of its record. Any other error fails the task with its reason.
    fn step(&self, j: &mut Job) -> Res<Flow> {
        match std::mem::replace(&mut j.at, Step::Turn) {
            Step::Turn => {
                if j.stop.stopped() { return Ok(self.halt(j)); }
                match self.take_turn(j) {
                    Ok(Some(at)) => { j.at = at; Ok(Flow::Go) }
                    Ok(None) => Ok(Flow::Over),
                    Err(e) if refused_write(&e) => { j.last.clear(); Err(e) }
                    Err(e) => { j.at = Step::Keep(Keep::Failed(e.0)); Ok(Flow::Go) }
                }
            }
            Step::Asking(a) => {
                if j.stop.stopped() { return Ok(self.halt(j)); } // a late reply is not kept
                j.at = match a.reply.try_recv() {
                    Err(TryRecvError::Empty) => { j.at = Step::Asking(a); return Ok(Flow::Wait); }
                    Err(TryRecvError::Disconnected) => Step::Keep(Keep::Unanswered(a, Fail::new("Asking the model ended with an unexpected error.").into())),
                    Ok(Err(e)) if e.aborted => return Ok(self.halt(j)),
                    Ok(Err(e)) => Step::Keep(Keep::Unanswered(a, e)),
                    Ok(Ok(reply)) => {
                        if self.h.task(&j.id)?.ended() { return Ok(Flow::Over); } // cancelled by another process meanwhile
                        // A reply cut off by our cap is incomplete: count it, but act on none of it.
                        let cut = reply.truncated && a.cap.is_some_and(|c| reply.usage.output >= c);
                        Step::Keep(Keep::Reply { cut, ms: self.h.now() - a.started, waited: false, asking: a, reply })
                    }
                };
                Ok(Flow::Go)
            }
            Step::Testing(call, run) => {
                if self.h.dev.holds(&run) { j.at = Step::Testing(call, run); return Ok(Flow::Wait); }
                let r = self.h.check_run(&run)?;
                let (out, ok) = self.h.check_told(&run)?;
                let ms = r["finishedAt"].as_i64().zip(r["startedAt"].as_i64()).map_or(0, |(e, s)| (e - s).max(0));
                j.at = Step::Keep(Keep::Ran { call, ms, ok, out, event: None });
                Ok(Flow::Go)
            }
            // Stopped, or out of time, it has its end too: the call is told so, and the task goes on from there.
            Step::Computing(call, run) => {
                let Some((end, event)) = self.h.tool_ended(&run, Duration::ZERO) else { j.at = Step::Computing(call, run); return Ok(Flow::Wait); };
                let (out, ok) = plugins::told(&end);
                j.at = Step::Keep(Keep::Ran { call, ms: end.ms, ok, out, event: Some(event) });
                Ok(Flow::Go)
            }
            Step::Keep(mut k) => match self.keep(j, &k) {
                Ok(()) => self.kept(j, k),
                Err(e) if refused_write(&e) => { if let Keep::Reply { waited, .. } = &mut k { *waited = true; } j.at = Step::Keep(k); Err(e) }
                Err(e) if matches!(k, Keep::Failed(_) | Keep::Stopped) => Err(e),
                Err(e) => { j.at = Step::Keep(Keep::Failed(e.0)); Ok(Flow::Go) }
            },
        }
    }
    fn halt(&self, j: &mut Job) -> Flow { if j.cancelled { return Flow::Over; } j.at = Step::Keep(Keep::Stopped); Flow::Go }
    /// Writes what was done.
    fn keep(&self, j: &Job, k: &Keep) -> Res<()> {
        let h = self.h;
        let id = j.id.as_str();
        match k {
            Keep::Unanswered(a, e) => h.events.transaction(|| {
                let (message, on) = (js::head(&e.text, 500), a.at + 1 < a.route.len() && e.unreachable);
                h.events.append("provider.error", json!({ "provider": a.named(a.at), "message": message }), About::task(&j.agent, id))?;
                if on { h.events.append("route.fallback", json!({ "from": a.named(a.at), "to": a.named(a.at + 1), "reason": js::head(message, 300) }), About::task(&j.agent, id))?; }
                Ok(())
            }),
            Keep::Reply { asking: a, reply, cut, ms, waited } => h.events.transaction(|| {
                // It may have waited for the database, and the task been cancelled meanwhile: the reply was
                // paid for, so it is kept and counted, and nothing it asks for is taken up.
                let over = *waited && h.task(id)?.ended();
                let kept = if *cut || over { Reply { calls: Vec::new(), protocol_error: None, ..reply.clone() } } else { reply.clone() };
                h.record_step(id, &Agent { provider: a.route[a.at].clone(), ..a.agent.clone() }, &kept, *ms, a.department.clone())?;
                if !*cut || over { return Ok(()); }
                let b = h.token_budget(id)?;
                self.spent(&j.agent, id, "tokens", b.used, b.max, format!("The reply was cut off at the token budget ({} of {}), so none of its actions were run.", b.used, b.max))
            }),
            Keep::Done(_) | Keep::Failed(_) if h.task(id)?.ended() => Ok(()),
            Keep::Done(said) => h.finish(id, "done", Some(js::head(said, 20_000)), None).map(|_| ()),
            Keep::Failed(why) => h.finish(id, "failed", None, Some(js::head(why, 1000))).map(|_| ()),
            Keep::Stopped => {
                if h.task(id)?.status != "running" { return Ok(()); }
                h.events.transaction(|| { h.set_status(id, "queued", Some("Stopped with Stop All."))?; h.agent_state(&j.agent, "idle", Some(id), None) })
            }
            Keep::Ran { call, ms, ok, out, event } => h.events.transaction(|| {
                if let Some(e) = event { h.events.append("plugin.run", e.clone(), About::task(&j.agent, id))?; }
                h.add_usage(id, Usage { ms: *ms, ..Usage::default() })?;
                h.complete_call(call, if *ok { "done" } else { "error" }, out, if *ok { "ok" } else { "error" })
            }),
            Keep::Again(_) => Ok(()),
        }
    }
    /// Where a task goes on after that.
    fn kept(&self, j: &mut Job, k: Keep) -> Res<Flow> {
        j.at = match k {
            Keep::Unanswered(mut a, e) => {
                if a.at + 1 < a.route.len() && e.unreachable { a.at += 1; self.ask(j, a) } else { Step::Keep(Keep::Failed(e.text)) }
            }
            Keep::Reply { cut: true, .. } | Keep::Done(_) | Keep::Failed(_) | Keep::Stopped => return Ok(Flow::Over),
            Keep::Reply { reply, .. } if reply.calls.is_empty() && reply.protocol_error.is_none() => Step::Keep(Keep::Done(reply.text)),
            Keep::Reply { .. } | Keep::Ran { .. } => Step::Turn,
            Keep::Again(call) => { let t = self.h.task(&j.id)?; self.run(j, &t, call)? }
        };
        Ok(Flow::Go)
    }
    fn spent(&self, agent: &str, id: &str, limit: &str, used: i64, max: i64, why: String) -> Res<()> {
        let h = self.h;
        h.events.transaction(|| { h.events.append("task.budget", json!({ "limit": limit, "used": used, "max": max }), About::task(agent, id))?; h.finish(id, "failed", None, Some(&why)).map(|_| ()) })
    }
    /// Why an agent's model may not be asked now, or nothing: a spending limit the owner set holds a
    /// model's task in the queue. A script uses no tokens.
    fn gate(&self, agent: &str) -> Res<Option<String>> {
        if self.h.agent(agent)?.scripted { return Ok(None); }
        Ok(self.h.spend_gate(agent).map(|stop| stop["reason"].as_str().unwrap_or("").to_owned()))
    }

    /// The next open call, or the next model step. Nothing when the task is over or waits.
    fn take_turn(&self, j: &mut Job) -> Res<Option<Step>> {
        let h = self.h;
        let t = h.task(&j.id)?;
        if t.ended() { return Ok(None); }
        let Some(call) = h.next_call(&j.id)? else { j.last.clear(); return self.prepare(j, &t); };
        // Every handled call must leave its state; if one does not, fail the task instead of spinning.
        let now = format!("{}{}", call.id, call.state);
        if j.last == now { fail!("Tool call {} did not advance from \"{}\".", call.seq, call.state); }
        j.last = now;
        self.handle(j, &t, call)
    }
    /// Checks what a model step may use and begins it.
    fn prepare(&self, j: &Job, t: &Task) -> Res<Option<Step>> {
        let h = self.h;
        let id = t.id.as_str();
        // Checked before every model call. At a limit the task goes back to the queue as it stands.
        if let Some(why) = self.gate(&t.agent_id)? {
            h.events.transaction(|| { h.set_status(id, "queued", Some(&why))?; h.agent_state(&t.agent_id, "blocked", Some(id), Some(&why)) })?;
            return Ok(None);
        }
        let spent = |limit: &str, used: i64, max: i64, why: String| self.spent(&t.agent_id, id, limit, used, max, why).map(|()| None);
        let (b, u, tokens) = (t.budget, t.usage, h.token_budget(id)?);
        if u.steps >= b.max_steps { return spent("steps", u.steps, b.max_steps, format!("Stopped at the step limit ({} model steps).", b.max_steps)); }
        if tokens.left <= 0 { return spent("tokens", tokens.used, tokens.max, format!("Stopped at the token budget ({} of {}{}).", tokens.used, tokens.max, if u.estimated { ", partly estimated" } else { "" })); }
        if u.ms >= b.max_ms { return spent("time", u.ms, b.max_ms, format!("Stopped at the time limit ({} s of work).", js::round(b.max_ms as f64 / 1000.0))); }
        let agent = h.agent(&t.agent_id)?;
        h.agent_state(&agent.id, "working", Some(id), None)?;
        let department = self.department_of(&agent.id)?;
        let started = h.now();
        let messages = h.messages(id)?;
        let mut offered = h.offered(&agent.id, [tools::definitions(), h.plugin_definitions()?].concat())?;
        // A task that writes a draft for the owner saves nothing to memory.
        if h.private(id)?.is_some() { offered.retain(|d| d["function"]["name"] != "remember"); }
        // What is left after this input is the most the reply may use. The input size is an estimate.
        let mut cap = None;
        if !agent.scripted {
            let input = providers::estimate(&js::stringify(&messages.clone().into())) + providers::estimate(&js::stringify(&offered.clone().into()));
            let room = tokens.left - input;
            if room < 1 { return spent("tokens", tokens.used, tokens.max, format!("Stopped at the token budget ({} of {} used): the next call needs about {input} for its input alone.", tokens.used, tokens.max)); }
            // Sent only near the end of the budget: some endpoints refuse a cap above their model's own.
            if room <= REPLY_CAP_FROM { cap = Some(room); }
        }
        // The agent's own model first, then the fallbacks the owner put on its route, in order. A script
        // has none. Only a model that could not be reached is stood in for: one that answered with a
        // refusal or a bad reply fails the task with its reason, and the task's text goes nowhere else.
        let mut route = vec![agent.provider.clone()];
        if !agent.scripted { route.extend(h.fallbacks(&agent.id)?); }
        // A contact's record handed over for models on this computer only goes to no other model,
        // whatever the route says now: one elsewhere, or one that cannot be placed, is left out.
        if h.contact_held(id)?.is_some_and(|d| !d.off_device) { route.retain(|c| providers::validate(c).is_ok_and(|v| place(&v) == "here")); }
        if route.is_empty() { fail!("This task was handed a contact's record for models on this computer only, and {} has no model here.", agent.name); }
        Ok(Some(self.ask(j, Box::new(Asking { route, at: 0, messages, offered, cap, timeout_ms: t.budget.call_timeout_ms, agent, department, started, reply: mpsc::channel().1 }))))
    }
    /// Asks the next model on the route. The setting is checked again on every turn, not only when the
    /// agent was saved: a stored one, say from a restored backup, never reaches a model this app would
    /// refuse to set up. A model on the network is asked on a thread, which ends by itself when stopped.
    fn ask(&self, j: &Job, mut a: Box<Asking>) -> Step {
        let (say, reply) = mpsc::channel();
        a.reply = reply;
        let keys = self.h.keys();
        match (providers::validate(&a.route[a.at]), &self.chat) {
            (Err(e), _) => { let _ = say.send(Err(e.into())); }
            (Ok(config), Chat::Here(f)) => { let _ = say.send(f(&Request { config: &config, messages: &a.messages, tools: &a.offered, stop: &self.stop, timeout_ms: a.timeout_ms, max_output_tokens: a.cap, keys: &keys })); }
            // A script, and what this edition refuses to ask, need no thread.
            (Ok(config), Chat::Network) if providers::is_scripted(&config) || !providers::askable(&config) => { let _ = say.send(providers::chat(&Request { config: &config, messages: &a.messages, tools: &a.offered, stop: &j.stop, timeout_ms: a.timeout_ms, max_output_tokens: a.cap, keys: &keys })); }
            (Ok(config), Chat::Network) => {
                let (messages, tools, stop, timeout_ms, max_output_tokens, wake) = (a.messages.clone(), a.offered.clone(), j.stop.clone(), a.timeout_ms, a.cap, self.wake.clone());
                let ask = move || { let _ = say.send(providers::chat(&Request { config: &config, messages: &messages, tools: &tools, stop: &stop, timeout_ms, max_output_tokens, keys: &keys })); let _ = wake.send(()); };
                let _ = std::thread::Builder::new().name("model".into()).spawn(ask); // one that cannot start is seen when its answer is looked for
            }
        }
        Step::Asking(a)
    }
    /// The agent's department as it is now, for the step's own record (`departmentSnapshot` of economy.js). A malformed relation stays
    /// unknown, not falsely unassigned.
    fn department_of(&self, agent: &str) -> Res<Row> {
        let Some(r) = self.h.row("SELECT a.department_id AS assigned, d.id AS id, d.name AS name FROM agents a LEFT JOIN departments d ON d.id=a.department_id WHERE a.id=?", &[agent.into()])? else { fail!("No such agent.") };
        let known = crate::economy::valid_department(&r["id"], &r["name"]);
        if !r["assigned"].is_null() && !known { return Ok(Row::new()); }
        Ok([("departmentId".to_owned(), r["id"].clone()), ("departmentName".to_owned(), r["name"].clone())].into_iter().collect())
    }

    /// Handles the next open tool call. Nothing when the task must wait (an approval, a sub-task).
    fn handle(&self, j: &mut Job, t: &Task, call: ToolCall) -> Res<Option<Step>> {
        let h = self.h;
        let end = |state: &str, output: &str, outcome: &str| h.complete_call(&call, state, output, outcome).map(|()| Some(Step::Turn));
        let ask = || h.request_approval(&call).map(|_| None);
        let fresh = call.state == "planned";
        match call.state.as_str() {
            "invalid" => return end("error", call.output.as_deref().filter(|o| !o.is_empty()).unwrap_or("Invalid tool call."), "refused"),
            "denied" => return end("rejected", "The user did not approve this action. Do not try it again unless the user asks.", "denied"),
            "pending" => return ask(),
            "waiting" => return self.collect(t, &call),
            _ => {}
        }
        // The owner's autonomy level decides first. A call above it is refused before any approval is
        // asked, and one approved earlier is refused too if the level was lowered since.
        if let Some(why) = h.level_refusal(&t.agent_id, &call)? {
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
            "write" | "plugin" if fresh => return ask(),
            "delegate" if fresh => return self.delegate(t, &call),
            // A check waits for the owner unless the owner turned asking off for that check.
            "command" if fresh => return if h.check_asks(&t.project_id, &call.args)? { ask() } else { self.begin(j, t, call) },
            "write" | "command" | "plugin" => {
                // The approval must be bound to exactly this call's tool and arguments, and for a plugin's tool to
                // the version that was on when the approval was asked.
                let a = h.row("SELECT digest, status FROM approvals WHERE call_id=?", &[call.id.as_str().into()])?;
                let now = if call.risk == "plugin" { h.plugin_digest(&call.tool, &call.args)? } else { Some(tools::digest(&call.tool, &call.args)) };
                let bound = a.is_some_and(|a| a["status"] == "approved" && a["digest"] == call.digest.as_str()) && now.is_some_and(|d| d == call.digest);
                if !bound { 
                    let (what, since) = match call.risk.as_str() { "write" => ("write", ""), "plugin" => ("plugin call", " (the plugin changed or was turned off since)"), _ => ("check", "") };
                    return end("error", &format!("This {what} did not match its approval{since}, so it was not run."), "refused");
                }
            }
            "read" => {}
            _ => return end("error", &format!("{} does not run here.", call.tool), "refused"),
        }
        self.begin(j, t, call)
    }
    /// Records that a call runs, and runs it. An approval is good for one run.
    fn begin(&self, j: &mut Job, t: &Task, call: ToolCall) -> Res<Option<Step>> {
        let h = self.h;
        h.events.transaction(|| {
            if call.state == "approved" { h.run("UPDATE approvals SET status='used', decided_at=COALESCE(decided_at,?) WHERE call_id=?", &[h.now().into(), call.id.as_str().into()])?; }
            h.call_state(&call.id, "running", None)?;
            h.agent_state(&t.agent_id, if call.risk == "command" { "testing" } else { "tool" }, Some(&t.id), None)
        })?;
        self.run(j, t, call).map(Some)
    }
    /// Runs a tool, or starts a check the owner defined. The task holds its place while a check runs;
    /// cancelling it or Stop All stops everything the check started. The memory and git tools write to
    /// the database themselves: one that was refused has saved nothing, so it is called again.
    fn run(&self, j: &mut Job, t: &Task, call: ToolCall) -> Res<Step> {
        let h = self.h;
        let started = h.now();
        let out = if call.risk == "plugin" {
            match h.plugin_for_agent(t, &call, j.stop.part(), self.wake.clone()) {
                Ok(Begun::Run(run)) => return Ok(Step::Computing(call, run)),
                Ok(Begun::Told(why)) => return Ok(Step::Keep(Keep::Ran { ms: h.now() - started, call, ok: false, out: why, event: None })),
                Err(e) => Err(e),
            }
        } else if call.risk == "command" {
            match h.check_for_agent(t, &call, &j.stop) { Ok(run) => return Ok(Step::Testing(call, run)), Err(e) => Err(e) }
        } else {
            let run = || -> Res<String> {
                if MEMORY_TOOLS.contains(&call.tool.as_str()) {
                    if j.stop.stopped() { fail!("Stopped before anything was saved."); }
                    return h.memory_tool(&call.tool, &call.args, t);
                }
                if GIT_TOOLS.contains(&call.tool.as_str()) { return h.git_tool(&call.tool, &call.args, t); }
                let was = if call.risk == "write" { h.asked_state(&call)? } else { None };
                tools::run(&call.tool, &call.args, &h.project(&t.project_id)?.workspace, was.as_deref())
            };
            run()
        };
        let (out, ok) = match out { Ok(out) => (out, true), Err(e) if refused_write(&e) => { j.at = Step::Keep(Keep::Again(call)); return Err(e); } Err(e) => (format!("Error: {e}"), false) };
        Ok(Step::Keep(Keep::Ran { ms: h.now() - started, call, ok, out, event: None }))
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
    fn delegate(&self, t: &Task, call: &ToolCall) -> Res<Option<Step>> {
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
            Ok(()) => Ok(None),
            Err(e) if refused_write(&e) => Err(e),
            Err(e) => h.complete_call(call, "error", &format!("Could not delegate: {e}"), "error").map(|()| Some(Step::Turn)),
        }
    }
    /// A delegated sub-task's result becomes the delegate call's output once the sub-task ends.
    fn collect(&self, t: &Task, call: &ToolCall) -> Res<Option<Step>> {
        let h = self.h;
        let child = h.task(call.child_id.as_deref().unwrap_or(""))?;
        if !TERMINAL.contains(&child.status.as_str()) {
            if t.status != "waiting" { h.events.transaction(|| { h.set_status(&t.id, "waiting", Some("Waiting for a sub-task."))?; h.agent_state(&t.agent_id, "dependencies", Some(&t.id), None) })?; }
            return Ok(None);
        }
        let who = h.agent(&child.agent_id)?.name;
        let done = child.status == "done";
        let out = if done { format!("{who} finished \"{}\":\n{}", child.title, child.result.unwrap_or_default()) } else { format!("{who}'s sub-task \"{}\" {}: {}", child.title, child.status, child.error.unwrap_or_default()) };
        h.complete_call(call, if done { "done" } else { "error" }, &out, if done { "ok" } else { "error" }).map(|()| Some(Step::Turn))
    }
}
impl Asking {
    /// A model on the route as the record names it.
    fn named(&self, i: usize) -> String {
        if self.route[i] == self.agent.provider { return self.agent.provider_label.clone(); }
        providers::validate(&self.route[i]).map_or_else(|_| "a setting this build refuses".into(), |c| providers::label(&c))
    }
}
impl Drop for Runner<'_> { fn drop(&mut self) { self.close(); } }
