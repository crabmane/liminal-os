//! workbench.gd: the task board of a Godot profile. At most 64 tasks with fixed recipes; each run needs
//! an approval of its exact input. A model recipe only changes its state here: the request belongs to
//! crew_chat.gd and is not in this crate. `now` is the local time as the engine writes it.
//! The board is what was read when it was opened, as in the original: a board that this process saved
//! itself is read again only through the text that was saved.
use crate::{agent_policy as policy, crew_memory as memory, custom_crew as crew, demo_check as demo, gd, gd::{int, same, text}, profile::Profile};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const RECIPES: [(&str, &str); 4] = [("note", "Count words in one Archive note"), ("fixture", "Run Arcade QA sample link check"), ("model", "Ask a crew member to review an Archive note"), ("local_model", "Ask a custom traveler (Ollama, text only)")];
pub const FINISHED: [&str; 3] = ["done", "failed", "cancelled"];
pub const TASK_LIMIT: usize = 64;
pub const HANDED_LIMIT: usize = 16;
pub const UNREADABLE: &str = "The saved task board uses a format this build cannot read. Nothing was changed.";
const EVENTS: usize = 160;

#[derive(Clone, Debug)]
pub struct Workbench {
    pub board: Value,
    /// The profile holds a board this build could not check. It is never saved over.
    pub unreadable: bool,
}
/// What an approval covers, and the fingerprint that stands for it.
#[derive(Clone, Debug)]
pub struct Ready { pub title: String, pub recipe: String, pub crew: String, pub note: String, pub input: String, pub fingerprint: String }
impl Ready { pub fn told(&self) -> Value { json!({"title": self.title, "recipe": self.recipe, "crew": self.crew, "note": self.note, "input": self.input, "fingerprint": self.fingerprint}) } }

fn count(v: Option<&Value>) -> Option<f64> { v.filter(|v| v.is_f64()).and_then(Value::as_f64).filter(|f| (0.0..=1000000.0).contains(f) && f.fract() == 0.0) }
fn recipe(v: Option<&Value>) -> bool { v.and_then(Value::as_str).is_some_and(|r| RECIPES.iter().any(|(k, _)| *k == r)) }
/// A row stays in sight when nobody on the roster has its ID any more. Only somebody allowed may run it.
fn owner(id: Option<&Value>, recipe: &str) -> bool {
    if id.and_then(Value::as_str).is_some_and(|c| crew::LEADS.contains(&c)) { return recipe != "local_model"; }
    matches!(recipe, "fixture" | "local_model") && crew::allows_id(id)
}
fn readable(saved: &Map<String, Value>) -> bool {
    let (Some(next), Some(tasks), Some(events)) = (count(saved.get("next")), saved.get("tasks").and_then(Value::as_array), saved.get("events").and_then(Value::as_array)) else { return false };
    let words = |r: &Value, keys: &[&str]| keys.iter().all(|k| r.get(*k).is_some_and(Value::is_string));
    let mut known = vec![];
    // One task, one number: with two of the same, an approval for one could run the other.
    let task = |r: &Value| {
        let (Some(id), Some(_)) = (count(r.get("id")), count(r.get("after"))) else { return false };
        let fits = !known.contains(&id) && id >= 1.0 && id < next && words(r, &["title", "note"]) && recipe(r.get("recipe")) && owner(r.get("crew"), text(r, "recipe"))
            && matches!(text(r, "state"), "queued" | "running" | "done" | "failed" | "cancelled") && r.get("result").is_some_and(Value::is_object)
            && r.get("handed").is_none_or(|h| h.as_array().is_some_and(|o| !o.is_empty() && o.len() <= HANDED_LIMIT && o.iter().all(|o| owner(Some(o), "fixture"))));
        known.push(id);
        fits
    };
    saved.get("paused").is_some_and(Value::is_boolean) && tasks.len() <= TASK_LIMIT && events.len() <= EVENTS && tasks.iter().all(task)
        && events.iter().all(|e| words(e, &["action", "time"]) && e.get("id").is_some_and(Value::is_f64))
}
pub fn eligible(p: &Profile, who: &str, recipe: &str) -> bool {
    if crew::LEADS.contains(&who) { return recipe != "local_model"; }
    recipe == "fixture" && policy::allows(p, who, "offline_fixture") || recipe == "local_model" && policy::allows(p, who, "local_model")
}

impl Workbench {
    /// Opens the board. With `recover`, a request that was running when the app closed is marked as
    /// failed, never sent again.
    pub fn open(p: &mut Profile, recover: bool, now: &str) -> Self {
        let saved = p.section("workbench").clone();
        let mut b = Self { board: json!({"next": 1, "paused": false, "tasks": [], "events": []}), unreadable: !saved.is_empty() };
        if readable(&saved) {
            b.board = Value::Object(saved);
            b.unreadable = false;
            let cut: Vec<i64> = b.rows().iter().filter(|r| r["state"] == "running").map(|r| int(&r["id"])).collect();
            if recover { for id in cut { let _ = b.finish_model(p, id, json!({"error": "Interrupted by app close. No automatic retry."}), now); } }
        }
        b
    }
    fn rows(&self) -> &[Value] { self.board["tasks"].as_array().map_or(&[], |t| t) }
    pub fn tasks(&self) -> Vec<Value> { self.rows().to_vec() }
    pub fn task(&self, id: i64) -> Option<Value> { self.rows().iter().find(|r| int(&r["id"]) == id).cloned() }
    pub fn paused(&self) -> bool { self.board["paused"] == true }
    /// Queues a task and gives its number. `reference` is a crew memory's kind and proof.
    #[allow(clippy::too_many_arguments)]
    pub fn add(&mut self, p: &mut Profile, title: &str, recipe: &str, who: &str, note: &str, after: i64, reference: &Value, now: &str) -> Res<i64> {
        let (next, id) = self.prepare(p, title, recipe, who, note, after, reference)?;
        self.store(p, next, id, "queued", None, now)
    }
    #[allow(clippy::too_many_arguments)]
    fn prepare(&self, p: &Profile, title: &str, recipe: &str, who: &str, note: &str, after: i64, reference: &Value) -> Res<(Value, i64)> {
        let title = gd::strip(title);
        if self.rows().len() >= TASK_LIMIT { fail!("The board is full: {TASK_LIMIT} tasks. Clear finished tasks off it first."); }
        if title.is_empty() || gd::len(title) > 80 || !RECIPES.iter().any(|(k, _)| *k == recipe) || !eligible(p, who, recipe) { fail!("Use a title, a listed recipe and a crew member."); }
        if recipe == "local_model" && !note.is_empty() { fail!("Local model tasks accept no Archive attachment."); }
        let attached = matches!(recipe, "note" | "model");
        if attached && (note.is_empty() || !p.section("notes").get(note).is_some_and(Value::is_string)) { fail!("Select an existing Archive note."); }
        if after < 0 || after != 0 && self.task(after).is_none() { fail!("Select an existing predecessor or no dependency."); }
        let mut kept = json!({});
        if !gd::map(reference).is_empty() {
            let (Some(kind), Some(proof), "model") = (reference.get("kind").and_then(Value::as_str), reference.get("proof").and_then(Value::as_str), recipe) else { fail!("Invalid crew memory reference.") };
            memory::verify_reference(p, who, note, kind, proof)?;
            kept = json!({"kind": kind, "proof": proof});
        }
        let mut next = self.board.clone();
        let id = int(&next["next"]);
        next["next"] = json!(id + 1);
        push(&mut next["tasks"], json!({"id": id, "title": title, "recipe": recipe, "crew": who, "note": if attached { note } else { "" }, "after": after, "state": "queued", "result": {}, "memory_ref": kept}));
        Ok((next, id))
    }
    /// The exact input of a queued task, to be reviewed before it is approved.
    pub fn preview(&self, p: &Profile, id: i64) -> Res<Ready> {
        let job = self.task(id).filter(|j| j["state"] == "queued").ok_or(Fail::new("Only a queued task can run."))?;
        if self.paused() { fail!("Dispatch is paused."); }
        let [title, recipe, who, note] = ["title", "recipe", "crew", "note"].map(|k| text(&job, k).to_owned());
        if !eligible(p, &who, &recipe) { fail!("This crew member cannot run this recipe. Check Crew Permissions."); }
        let after = int(&job["after"]);
        if after != 0 && self.task(after).is_none_or(|t| t["state"] != "done") { fail!("Waiting for task #{after} to complete."); }
        const PROVENANCE: &str = "Invalid memory provenance.";
        let none = json!({});
        let source = job.get("memory_ref").unwrap_or(&none).as_object().ok_or(Fail::new(PROVENANCE))?;
        let mut proof = None;
        if !source.is_empty() {
            let (Some(kind), Some(reviewed), "model") = (source.get("kind").and_then(Value::as_str), source.get("proof").and_then(Value::as_str), recipe.as_str()) else { fail!("{PROVENANCE}") };
            memory::verify_reference(p, &who, &note, kind, reviewed)?;
            proof = Some(reviewed);
        }
        let input = match recipe.as_str() {
            "note" | "model" => p.section("notes").get(&note).and_then(Value::as_str).ok_or(Fail::new("The selected Archive note is no longer available."))?.to_owned(),
            "local_model" => String::new(),
            _ => demo::approval(),
        };
        let mut parts = vec![json!(id), json!(title), json!(recipe), json!(who), json!(note), json!(after), json!(input)];
        parts.extend(proof.map(|p| json!(p)));
        let fingerprint = gd::sha256(&gd::stringify(&json!(parts), ""));
        Ok(Ready { title, recipe, crew: who, note, input, fingerprint })
    }
    /// Runs one of the two recipes that need no model, after an approval of exactly this input.
    pub fn run(&mut self, p: &mut Profile, id: i64, approved: &str, now: &str) -> Res<i64> {
        if same(p.section("worker_handoff").get("id").or(Some(&json!(0))), Some(&json!(id))) { fail!("Revoke the saved worker approval before running in the desktop."); }
        let ready = self.preview(p, id)?;
        if approved.is_empty() || approved != ready.fingerprint { fail!("Approval does not match the current inputs. Preview this task again."); }
        if matches!(ready.recipe.as_str(), "model" | "local_model") { fail!("Use the provider approval screen for a model task."); }
        let result = if ready.recipe == "fixture" { demo::run(&ready.input, now) } else {
            // The engine's \S+ knows only the spaces of ASCII.
            let words = ready.input.split([' ', '\t', '\n', '\u{b}', '\u{c}', '\r']).filter(|w| !w.is_empty()).count();
            json!({"note": ready.note, "characters": gd::len(&ready.input), "words": words, "input_sha256": gd::sha256(&ready.input)})
        };
        let next = self.with(id, |t| { t["state"] = json!("done"); t["result"] = result; });
        self.store(p, next, id, "completed", None, now)
    }
    /// Marks an approved model task as running. Nothing is sent from here.
    pub fn start_model(&mut self, p: &mut Profile, id: i64, approval: &str, now: &str) -> Res<i64> {
        let ready = self.preview(p, id)?;
        if !matches!(ready.recipe.as_str(), "model" | "local_model") || approval.is_empty() || approval != ready.fingerprint { fail!("Task or exact input has changed. Preview again."); }
        let next = self.with(id, |t| t["state"] = json!("running"));
        self.store(p, next, id, "model dispatch started", None, now)
    }
    pub fn finish_model(&mut self, p: &mut Profile, id: i64, result: Value, now: &str) -> Res<i64> {
        if !self.is(id, "running") { fail!("No matching running task."); }
        let outcome = if result.get("error").is_none() { "done" } else if result.get("cancelled").is_some_and(|c| c == true) { "cancelled" } else { "failed" };
        let next = self.with(id, |t| { t["state"] = json!(outcome); t["result"] = result; });
        self.store(p, next, id, outcome, None, now)
    }
    pub fn cancel(&mut self, p: &mut Profile, id: i64, now: &str) -> Res<i64> {
        if !self.is(id, "queued") { fail!("Only queued tasks can be cancelled."); }
        let next = self.with(id, |t| t["state"] = json!("cancelled"));
        self.store(p, next, id, "cancelled", None, now)
    }
    /// A step of hand_down.rs, which decides who may pass what to whom. The new owner is part of what
    /// an approval covers, so none given before still fits.
    pub(crate) fn hand_over(&mut self, p: &mut Profile, id: i64, from: &str, to: &str, now: &str) -> Res<i64> {
        if !self.is(id, "queued") || self.task(id).is_none_or(|t| t["crew"] != from) || to == from { fail!("Only a queued task can be handed down."); }
        let next = self.with(id, |t| {
            t["crew"] = json!(to);
            let mut past = t.get("handed").and_then(Value::as_array).cloned().unwrap_or_default();
            past.push(json!(from));
            past.drain(..past.len().saturating_sub(HANDED_LIMIT));
            t["handed"] = json!(past);
        });
        self.store(p, next, id, "handed down", None, now)
    }
    /// A step of board_clearing.rs, after a copy of these tasks was kept. The department's record, if
    /// given, is saved together with the board. A number is never used again.
    pub(crate) fn clear(&mut self, p: &mut Profile, ids: &[i64], department: Option<Value>, now: &str) -> Res<i64> {
        if self.rows().iter().any(|t| (ids.contains(&int(&t["id"])) || ids.contains(&int(&t["after"]))) && !FINISHED.contains(&text(t, "state"))) { fail!("Only finished tasks that no other waits for can be cleared."); }
        let mut next = self.board.clone();
        if let Some(t) = next["tasks"].as_array_mut() { t.retain(|t| !ids.contains(&int(&t["id"]))); }
        self.store(p, next, 0, &if ids.len() == 1 { "1 finished task cleared".into() } else { format!("{} finished tasks cleared", ids.len()) }, department, now)
    }
    pub fn pause(&mut self, p: &mut Profile, paused: bool, now: &str) -> Res<()> {
        if self.paused() == paused { return Ok(()); }
        let mut next = self.board.clone();
        next["paused"] = json!(paused);
        self.store(p, next, 0, if paused { "dispatch paused" } else { "dispatch resumed" }, None, now).map(drop)
    }
    /// The follow-up of a department's handoff: the task and the department's record in one save.
    pub(crate) fn queue_department_followup(&mut self, p: &mut Profile, title: &str, who: &str, after: i64, mut department: Value, now: &str) -> Res<i64> {
        if self.paused() { fail!("Dispatch is paused."); }
        let source = after.to_string();
        if !department["handoffs"].get(&source).is_some_and(Value::is_object) || !department["links"].is_array() { fail!("The follow-up must reference an existing department handoff."); }
        let (next, id) = self.prepare(p, title, "fixture", who, "", after, &Value::Null)?;
        department["handoffs"][&source]["followup"] = json!(id);
        push(&mut department["links"], json!(id));
        self.store(p, next, id, "queued", Some(department), now)
    }
    /// The board without somebody's queued tasks, for HR to save together with their staff file.
    pub fn without_queued_work(&self, who: &str, now: &str) -> Value {
        let mut next = self.board.clone();
        for job in self.rows().iter().filter(|t| t["crew"] == who && t["state"] == "queued") {
            let id = int(&job["id"]);
            each(&mut next, id, |t| t["state"] = json!("cancelled"));
            record(&mut next, id, "cancelled", now);
        }
        next
    }
    fn is(&self, id: i64, state: &str) -> bool { self.task(id).is_some_and(|t| t["state"] == state) }
    fn with(&self, id: i64, change: impl FnOnce(&mut Value)) -> Value { let mut next = self.board.clone(); each(&mut next, id, change); next }
    fn store(&mut self, p: &mut Profile, mut next: Value, id: i64, action: &str, department: Option<Value>, now: &str) -> Res<i64> {
        if self.unreadable { fail!("{UNREADABLE}"); }
        record(&mut next, id, action, now);
        let mut sections = vec![("workbench", next.clone())];
        sections.extend(department.map(|d| ("afterhours", d)));
        p.set_values(sections).map_err(|e| Fail::new(format!("Could not save the task board: {e}")))?;
        self.board = next;
        Ok(id)
    }
}
fn push(list: &mut Value, row: Value) { if let Some(l) = list.as_array_mut() { l.push(row); } }
fn each(board: &mut Value, id: i64, change: impl FnOnce(&mut Value)) { if let Some(t) = board["tasks"].as_array_mut().and_then(|t| t.iter_mut().find(|t| int(&t["id"]) == id)) { change(t); } }
fn record(board: &mut Value, id: i64, action: &str, now: &str) {
    push(&mut board["events"], json!({"id": id, "action": action, "time": now}));
    if let Some(e) = board["events"].as_array_mut().filter(|e| e.len() > EVENTS) { e.remove(0); }
}
