//! The Training Academy: the owner's standing instructions, and which wording of them each task was
//! given. An instruction is words: it grants no tool, level or approval. Rust counterpart of
//! `src/harness/academy.js`.
use crate::check::{bad_line, bad_text, current, from_one, given, id, line, prose, stamp, untrusted, untrusted_with};
use crate::events::About;
use crate::index::{maybe, text, whole, Agent, Harness, Project, Row};
use crate::memory::{one_of, table, words};
use liminal_base::{fail, ids, js, json, Db, Map, Res, Value};
use std::collections::{HashMap, HashSet};

pub const SCOPES: &[&str] = &["colony", "department", "project", "agent"];
pub const KINDS: &[&str] = &["instruction", "procedure", "correction"];
const TITLE: usize = 120;
const BODY: usize = 2000;
const TOTAL: i64 = 300;
const PER_TASK: usize = 12;
const PER_TASK_CHARS: usize = 6000;
const STALE: &str = "This instruction changed since you opened it. Reload and try again.";
pub const HEAD: &str = "Standing instructions from the user for this work. Follow them unless the goal above says otherwise. They do not change which tools you may use or what needs approval.";

fn title_of(x: Option<&Value>) -> Res<String> { match line(x, TITLE) { Some(t) => Ok(t), None => fail!("Enter a title (1–{TITLE} characters on one line).") } }
fn body_of(x: Option<&Value>) -> Res<String> { match prose(x, BODY).filter(|t| !t.is_empty()) { Some(t) => Ok(t), None => fail!("Write the instruction (1–{BODY} characters of plain text).") } }
fn only<'a>(x: &'a Value, keys: &[&str]) -> Res<&'a Row> {
    let Value::Object(m) = x else { fail!("Invalid instruction.") };
    if let Some(k) = m.keys().find(|k| !keys.contains(&k.as_str())) { fail!("An instruction has no \"{k}\"."); }
    Ok(m)
}
/// What a task made now would be given, and how many instructions did not fit.
pub struct Briefing { pub text: String, pub items: Vec<(String, i64)>, pub left: usize }

/// Historical status is an observation, not proof of deliverable quality. Only terminal
/// non-scripted tasks with at least one recorded provider step contribute usage.
#[derive(Default)]
struct OutcomeCohort {
    done: usize, failed: usize, cancelled: usize, open: usize, unknown_status: usize,
    scripted: usize, reported: usize, estimated: usize, unknown_usage: usize,
    reported_in: i64, reported_out: i64, estimated_in: i64, estimated_out: i64,
}
impl OutcomeCohort {
    fn add(&mut self, row: &Row) -> Res<()> {
        match row["status"].as_str() {
            Some("done") => self.done += 1,
            Some("failed") => self.failed += 1,
            Some("cancelled") => self.cancelled += 1,
            Some("queued" | "running" | "approval" | "waiting") => { self.open += 1; return Ok(()); },
            _ => { self.unknown_status += 1; return Ok(()); },
        }
        if row["scripted"].as_i64() == Some(1) { self.scripted += 1; return Ok(()); }
        let Some(usage) = row["usage"].as_str().and_then(|raw| serde_json::from_str::<Value>(raw).ok()) else { self.unknown_usage += 1; return Ok(()); };
        if js::safe_int(&usage["steps"]).is_none_or(|n| n <= 0) { self.unknown_usage += 1; return Ok(()); }
        let (Some(input), Some(output), Some(estimated)) = (js::safe_int(&usage["tokensIn"]).filter(|n| *n >= 0), js::safe_int(&usage["tokensOut"]).filter(|n| *n >= 0), usage["estimated"].as_bool()) else { self.unknown_usage += 1; return Ok(()); };
        let (count, total_in, total_out) = if estimated { (&mut self.estimated, &mut self.estimated_in, &mut self.estimated_out) } else { (&mut self.reported, &mut self.reported_in, &mut self.reported_out) };
        let sum = |a: i64, b: i64| -> Res<i64> { a.checked_add(b).filter(|n| *n <= 9_007_199_254_740_991).ok_or_else(|| liminal_base::Fail("The retained usage total exceeds the supported range.".into())) };
        *total_in = sum(*total_in, input)?;
        *total_out = sum(*total_out, output)?;
        *count += 1;
        Ok(())
    }
    fn value(&self) -> Value {
        json!({ "done": self.done, "failed": self.failed, "cancelled": self.cancelled, "open": self.open, "unknownStatus": self.unknown_status,
            "scriptedTerminal": self.scripted, "reportedTasks": self.reported, "estimatedTasks": self.estimated, "unknownUsageTasks": self.unknown_usage,
            "reportedIn": self.reported_in, "reportedOut": self.reported_out, "estimatedIn": self.estimated_in, "estimatedOut": self.estimated_out })
    }
}

impl Harness {
    fn instruction_shape(&self, r: &Row) -> Res<Value> {
        let name = if r["scope"] == "colony" { Some("Everyone".into()) } else { self.owner_name(&text(r, "scope"), maybe(r, "owner_id"))? };
        Ok(json!({ "id": r["id"], "scope": r["scope"], "ownerId": r["owner_id"], "ownerName": name, "kind": r["kind"], "title": r["title"], "body": r["body"], "status": r["status"], "version": r["version"], "reviewId": r["review_id"],
            "uses": self.db().int("SELECT COUNT(*) AS n FROM instruction_uses WHERE instruction_id=?", &[r["id"].clone()])?, "createdAt": r["created_at"], "updatedAt": r["updated_at"] }))
    }
    fn instruction_row(&self, instruction: &Value) -> Res<Row> {
        match id(instruction).map(|i| self.row("SELECT * FROM instructions WHERE id=?", &[i.into()])).transpose()?.flatten() { Some(r) => Ok(r), None => fail!("Unknown instruction.") }
    }
    pub fn instructions(&self, retired: bool) -> Res<Vec<Value>> {
        self.rows("SELECT * FROM instructions WHERE status=? ORDER BY scope, owner_id, created_at, rowid", &[if retired { "retired" } else { "active" }.into()])?.iter().map(|r| self.instruction_shape(r)).collect()
    }
    /// One instruction with its earlier wordings.
    pub fn instruction(&self, instruction: &Value) -> Res<Value> {
        let mut out = self.instruction_shape(&self.instruction_row(instruction)?)?;
        out["versions"] = self.rows("SELECT version,title,body,changed_at FROM instruction_versions WHERE instruction_id=? ORDER BY version", std::slice::from_ref(instruction))?.iter().map(|v| json!({ "version": v["version"], "title": v["title"], "body": v["body"], "changedAt": v["changed_at"] })).collect();
        Ok(out)
    }
    fn insert_instruction(&self, m: &Row, review: Option<&str>) -> Res<Value> {
        let new = ids::uuid();
        let Some(scope) = one_of(m.get("scope"), SCOPES) else { fail!("An instruction is for one of: {}.", SCOPES.join(", ")) };
        let Some(kind) = given(m.get("kind")).map_or(Some("instruction"), |k| one_of(Some(k), KINDS)) else { fail!("An instruction is one of: {}.", KINDS.join(", ")) };
        let (title, body, owner) = (title_of(m.get("title"))?, body_of(m.get("body"))?, given(m.get("ownerId")));
        match table(scope) {
            None => if owner.is_some() { fail!("An instruction for everyone names no owner."); },
            Some(t) => if !matches!(owner, Some(Value::String(o)) if self.has(&format!("SELECT 1 FROM {t} WHERE id=?"), &[o.as_str().into()])?) { fail!("Choose the {scope} this instruction is for."); },
        }
        if self.db().int("SELECT COUNT(*) AS n FROM instructions", &[])? >= TOTAL { fail!("The academy keeps up to {TOTAL} instructions, retired ones included."); }
        let at = self.now();
        self.run("INSERT INTO instructions(id,scope,owner_id,kind,title,body,status,version,review_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?,?)",
            &[new.as_str().into(), scope.into(), owner.cloned().unwrap_or_default(), kind.into(), title.as_str().into(), body.into(), "active".into(), review.into(), at.into(), at.into()])?;
        self.events.append("academy.saved", json!({ "instructionId": new, "scope": scope, "kind": kind, "title": title, "version": 1, "created": true }), About::default())?;
        Ok(new.into())
    }
    pub fn add_instruction(&self, input: &Value) -> Res<Value> {
        let m = only(input, &["scope", "ownerId", "kind", "title", "body"])?;
        let new = self.events.transaction(|| self.insert_instruction(m, None))?;
        self.changed();
        self.instruction(&new)
    }
    /// Another wording. The earlier one is kept beside it.
    pub fn update_instruction(&self, instruction: &Value, patch: &Value, expected: &Value) -> Res<Value> {
        let m = only(patch, &["title", "body"])?;
        self.events.transaction(|| {
            let r = self.instruction_row(instruction)?;
            let version = whole(&r, "version");
            current(version, expected, STALE)?;
            if r["status"] != "active" { fail!("Restore this instruction before editing it."); }
            let title = m.get("title").map_or_else(|| Ok(text(&r, "title")), |t| title_of(Some(t)))?;
            let body = m.get("body").map_or_else(|| Ok(text(&r, "body")), |b| body_of(Some(b)))?;
            if title == text(&r, "title") && body == text(&r, "body") { return Ok(()); }
            self.run("INSERT INTO instruction_versions(instruction_id,version,title,body,changed_at) VALUES(?,?,?,?,?)", &[r["id"].clone(), version.into(), r["title"].clone(), r["body"].clone(), self.now().into()])?;
            self.run("UPDATE instructions SET title=?, body=?, version=version+1, updated_at=? WHERE id=?", &[title.as_str().into(), body.into(), self.now().into(), r["id"].clone()])?;
            self.events.append("academy.saved", json!({ "instructionId": r["id"], "scope": r["scope"], "kind": r["kind"], "title": title, "version": version + 1, "created": false }), About::default()).map(|_| ())
        })?;
        self.changed();
        self.instruction(instruction)
    }
    /// Switched off, or back on. A retired instruction reaches no task.
    pub fn retire_instruction(&self, instruction: &Value, expected: &Value, retired: bool) -> Res<Value> {
        self.events.transaction(|| {
            let r = self.instruction_row(instruction)?;
            current(whole(&r, "version"), expected, STALE)?;
            if (r["status"] == "retired") == retired { return Ok(()); }
            self.run("UPDATE instructions SET status=?, updated_at=? WHERE id=?", &[if retired { "retired" } else { "active" }.into(), self.now().into(), r["id"].clone()])?;
            self.events.append("academy.retired", json!({ "instructionId": r["id"], "title": r["title"], "retired": retired }), About::default()).map(|_| ())
        })?;
        self.changed();
        self.instruction(instruction)
    }
    /// The owner's reviews that corrected an agent in words, and the instruction each became.
    pub fn corrections(&self) -> Res<Vec<Value>> {
        self.rows("SELECT r.id, r.agent_id, r.note, r.created_at, a.name FROM agent_reviews r JOIN agents a ON a.id=r.agent_id WHERE r.rating=-1 AND r.note<>'' ORDER BY r.created_at DESC, r.rowid DESC", &[])?.iter()
            .map(|r| Ok(json!({ "reviewId": r["id"], "agentId": r["agent_id"], "agentName": r["name"], "note": r["note"], "at": r["created_at"], "instructionId": self.db().value("SELECT id FROM instructions WHERE review_id=?", &[r["id"].clone()])? }))).collect()
    }
    /// A correction becomes a standing instruction for its agent, once.
    pub fn instruction_from_review(&self, review: &str) -> Res<Value> {
        let new = self.events.transaction(|| {
            let Some(r) = self.row("SELECT * FROM agent_reviews WHERE id=? AND rating=-1 AND note<>''", &[review.into()])? else { fail!("Choose a correction that has a note.") };
            if self.has("SELECT 1 FROM instructions WHERE review_id=?", &[review.into()])? { fail!("That correction is already a standing instruction."); }
            let note = text(&r, "note");
            let title = format!("Correction: {}", words(note.split('\n').next().unwrap_or("")));
            let m: Map<_, _> = [("scope", "agent".into()), ("ownerId", r["agent_id"].clone()), ("kind", "correction".into()), ("title", js::trim(js::head(&title, TITLE)).into()), ("body", js::head(&note, BODY).into())].map(|(k, v)| (k.to_owned(), v)).into_iter().collect();
            self.insert_instruction(&m, Some(review))
        })?;
        self.changed();
        self.instruction(&new)
    }
    /// An owner may review exactly one fixed recommendation from the current project's latest
    /// verified retrospective. No instruction is created on reading this preview.
    pub fn project_lesson_preview(&self, project: &str, code: &str) -> Res<Value> {
        let Some(r) = self.latest_project_retrospective(project)? else { fail!("This project has no recorded retrospective."); };
        let Some((_, title, body)) = crate::closeout::lesson_options(&r["data"]).find(|(key, _, _)| *key == code) else { fail!("That lesson is not evidenced by the latest closeout."); };
        Ok(json!({ "format": "liminal-project-lesson-review/1", "projectId": project, "retrospectiveId": r["id"], "closeoutId": r["data"]["closeoutId"], "evidence": r["data"]["evidence"], "code": code, "scope": "project", "kind": "procedure", "title": title, "body": body }))
    }

    /// Saves one owner-approved fixed lesson using the existing Academy instructions and event
    /// transaction. A provenance event binds the original version to the exact retrospective.
    /// An already-promoted rule stays linked even after retirement or later owner edits: replay
    /// or another closeout cannot silently create a second instruction or switch it on again.
    pub fn promote_project_lesson(&self, project: &str, code: &str, reviewed: &Value) -> Res<Value> {
        let (instruction, created) = self.events.transaction(|| {
            let fresh = self.project_lesson_preview(project, code)?;
            if fresh != *reviewed { fail!("The lesson evidence changed. Review it again."); }
            let linked = self.row("SELECT data FROM events WHERE type='project.lesson_promoted' AND CASE WHEN json_valid(data) THEN json_extract(data,'$.projectId') END=? AND CASE WHEN json_valid(data) THEN json_extract(data,'$.code') END=? ORDER BY id DESC LIMIT 1", &[project.into(), code.into()])?;
            if let Some(r) = linked {
                let raw = r["data"].as_str().ok_or_else(|| liminal_base::Fail("The lesson provenance could not be read.".into()))?;
                let link: Value = serde_json::from_str(raw)?;
                crate::events::check("project.lesson_promoted", &link)?;
                let i = self.instruction(&link["instructionId"])?;
                if i["scope"] != "project" || i["ownerId"] != project || i["kind"] != "procedure" { fail!("The linked instruction has a different scope. Review it in the Academy."); }
                return Ok((i["id"].clone(), false));
            }
            // Do not duplicate an owner-authored or restored procedure, including retired ones.
            if self.has("SELECT 1 FROM instructions WHERE scope='project' AND owner_id=? AND (title=? OR body=?)", &[project.into(), fresh["title"].clone(), fresh["body"].clone()])? {
                fail!("A matching project instruction already exists. Review it in the Academy.");
            }
            let input = json!({ "scope": "project", "ownerId": project, "kind": "procedure", "title": fresh["title"], "body": fresh["body"] });
            let m = only(&input, &["scope", "ownerId", "kind", "title", "body"])?;
            let new = self.insert_instruction(m, None)?;
            self.events.append("project.lesson_promoted", json!({ "format": "liminal-project-lesson-promotion/1", "projectId": project, "code": code, "retrospectiveId": fresh["retrospectiveId"], "closeoutId": fresh["closeoutId"], "evidence": fresh["evidence"], "instructionId": new, "version": 1 }), About::default())?;
            Ok((new, true))
        })?;
        if created { self.changed(); }
        Ok(json!({ "instruction": self.instruction(&instruction)?, "created": created }))
    }

    /// Derived observation of retained task records for the exact approved version.
    /// Event order separates cohorts even if system time is equal or moves backwards.
    pub fn project_lesson_outcomes(&self, instruction: &Value) -> Res<Option<Value>> {
        let row = self.instruction_row(instruction)?;
        let links = self.rows("SELECT id,data FROM events WHERE type='project.lesson_promoted' AND CASE WHEN json_valid(data) THEN json_extract(data,'$.instructionId') END=? ORDER BY id LIMIT 2", std::slice::from_ref(instruction))?;
        if links.is_empty() { return Ok(None); }
        if links.len() != 1 { fail!("More than one promotion claims this procedure."); }
        let raw = links[0]["data"].as_str().ok_or_else(|| liminal_base::Fail("The lesson provenance is unreadable.".into()))?;
        let link: Value = serde_json::from_str(raw)?;
        crate::events::check("project.lesson_promoted", &link)?;
        let Some(project) = link["projectId"].as_str() else { fail!("The lesson has no project."); };
        if row["scope"] != "project" || row["owner_id"] != project || row["kind"] != "procedure" || link["instructionId"] != *instruction || link["version"] != 1 { fail!("The promotion no longer matches this project procedure."); }
        let (Some(closeout), Some(retro), Some(promoted)) = (js::safe_int(&link["closeoutId"]), js::safe_int(&link["retrospectiveId"]), js::safe_int(&links[0]["id"])) else { fail!("The lesson event order is unreadable."); };
        if !(0 < closeout && closeout < retro && retro < promoted) { fail!("The lesson event order is invalid."); }
        let (title, body) = self.verified_lesson_source(project, &link)?;
        let wording = if row["version"] == 1 { row } else {
            self.row("SELECT title,body FROM instruction_versions WHERE instruction_id=? AND version=1", std::slice::from_ref(instruction))?.ok_or_else(|| liminal_base::Fail("The original wording is no longer retained.".into()))?
        };
        if wording["title"] != title || wording["body"] != body { fail!("The retained original wording does not match the approved lesson."); }
        // No task text, answer, prompt, model credential, or other project's rows are read.
        let tasks = self.rows("SELECT t.status,t.usage,u.version AS applied,
            (SELECT COUNT(*) FROM events e WHERE e.type='task.created' AND e.task_id=t.id) AS creations,
            (SELECT id FROM events e WHERE e.type='task.created' AND e.task_id=t.id ORDER BY id LIMIT 1) AS creation,
            (SELECT CASE WHEN json_valid(data) THEN json_extract(data,'$.scripted') END FROM events e WHERE e.type='task.created' AND e.task_id=t.id ORDER BY id LIMIT 1) AS scripted
            FROM tasks t LEFT JOIN instruction_uses u ON u.task_id=t.id AND u.instruction_id=? WHERE t.project_id=? ORDER BY t.id LIMIT 501", &[instruction.clone(), project.into()])?;
        if tasks.len() > 500 { fail!("More than 500 retained project tasks; the comparison is unavailable for this size."); }
        let (mut baseline, mut applied, mut excluded, mut no_creation, mut other_version, mut not_given) = (OutcomeCohort::default(), OutcomeCohort::default(), 0usize, 0usize, 0usize, 0usize);
        for t in &tasks {
            let at = js::safe_int(&t["creation"]);
            if t["creations"] != 1 || at.is_none_or(|n| n <= 0) || !matches!(t["scripted"].as_i64(), Some(0 | 1)) {
                no_creation += 1;
            } else if at.is_some_and(|n| n < promoted) && t["applied"].is_null() {
                baseline.add(t)?;
                continue;
            } else if at.is_some_and(|n| n > promoted) && t["applied"] == 1 {
                applied.add(t)?;
                continue;
            } else if at.is_some_and(|n| n > promoted) && t["applied"].is_null() {
                not_given += 1;
            } else if at.is_some_and(|n| n > promoted) && js::safe_int(&t["applied"]).is_some_and(|n| n > 1) {
                other_version += 1;
            }
            excluded += 1;
        }
        // Restoring a whole world retires its procedures and cancels unfinished tasks.
        // Do not mistake the retained statuses for fresh execution or proof of improvement.
        // This marker is only a caution; its absence does not prove the world never was restored.
        let restored_history = self.has("SELECT 1 FROM events WHERE type='harness.restored' LIMIT 1", &[])?;
        Ok(Some(json!({ "format": "liminal-project-lesson-outcomes/1", "version": 1, "baseline": baseline.value(), "applied": applied.value(), "retainedTasks": tasks.len(), "excluded": excluded, "missingCreation": no_creation, "otherVersion": other_version, "notGivenAfter": not_given, "restoredHistory": restored_history })))
    }

    /// The instructions that cover this work, the nearest first, as far as they fit.
    pub fn instruction_briefing(&self, agent: &Agent, project: &Project) -> Res<Briefing> {
        let rows = self.rows("SELECT id, scope, title, body, version FROM instructions WHERE status='active' AND ((scope='agent' AND owner_id=?) OR (scope='department' AND owner_id=?) OR (scope='project' AND owner_id=?) OR scope='colony')
            ORDER BY CASE scope WHEN 'agent' THEN 0 WHEN 'department' THEN 1 WHEN 'project' THEN 2 ELSE 3 END, updated_at DESC, rowid DESC", &[agent.id.as_str().into(), agent.department_id.as_deref().unwrap_or("").into(), project.id.as_str().into()])?;
        let (mut items, mut said, mut chars) = (Vec::new(), HEAD.to_owned(), js::len(HEAD));
        for r in &rows {
            if items.len() >= PER_TASK { break; }
            let whom = match r["scope"].as_str() { Some("agent") => "for you", Some("department") => "for your department", Some("project") => "for this project", _ => "for everyone" };
            let l = format!("\n{}. ({whom}) {}: {}", items.len() + 1, text(r, "title"), text(r, "body"));
            if chars + js::len(&l) > PER_TASK_CHARS { continue; }
            chars += js::len(&l);
            said.push_str(&l);
            items.push((text(r, "id"), whole(r, "version")));
        }
        Ok(Briefing { text: if items.is_empty() { String::new() } else { said }, left: rows.len() - items.len(), items })
    }
    pub(crate) fn apply_instructions(&self, task: &str, agent: &Agent, project: &Project) -> Res<()> {
        let b = self.instruction_briefing(agent, project)?;
        if b.items.is_empty() { return Ok(()); }
        self.add_message(task, &json!({ "role": "user", "content": b.text }))?;
        for (i, v) in &b.items { self.run("INSERT INTO instruction_uses(task_id,instruction_id,version) VALUES(?,?,?)", &[task.into(), i.as_str().into(), (*v).into()])?; }
        self.events.append("academy.applied", json!({ "count": b.items.len() }), About::task(&agent.id, task)).map(|_| ())
    }
    /// Which wording of which instructions a task was given.
    pub fn instructions_applied(&self, task: &str) -> Res<Vec<Value>> {
        Ok(self.rows("SELECT u.instruction_id, u.version, i.title, i.version AS current FROM instruction_uses u JOIN instructions i ON i.id=u.instruction_id WHERE u.task_id=? ORDER BY i.created_at, i.rowid", &[task.into()])?.iter()
            .map(|r| json!({ "instructionId": r["instruction_id"], "version": r["version"], "title": r["title"], "current": r["current"] })).collect())
    }
}

fn kept_wording(r: &Row) -> bool {
    r["title"].as_str().is_some_and(|t| !t.is_empty() && js::trim(t) == t && js::len(t) <= TITLE && !bad_line(t)) && r["body"].as_str().is_some_and(|t| !t.is_empty() && js::trim(t) == t && js::len(t) <= BODY && !bad_text(t))
}
/// For a restored backup: what this file would have written comes back, switched off. The owner turns
/// each instruction on again.
pub fn restore_academy(db: &Db) -> Res<Value> {
    let drop = |t: &str, r: &Row| db.run(&format!("DELETE FROM {t} WHERE rowid=?"), &[r["rid"].clone()]).map(|_| ());
    let (mut kept, mut order) = (HashMap::<String, i64>::new(), Vec::new());
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM instructions ORDER BY created_at, id")? {
        let scope = text(&r, "scope");
        let shaped = !bad && (kept.len() as i64) < TOTAL && id(&r["id"]).is_some() && SCOPES.contains(&scope.as_str()) && KINDS.contains(&text(&r, "kind").as_str()) && kept_wording(&r) && from_one(&r["version"]) && stamp(&r["created_at"]) && stamp(&r["updated_at"]) && (r["review_id"].is_null() || r["review_id"].is_string());
        let ok = shaped && match table(&scope) { None => r["owner_id"].is_null(), Some(t) => id(&r["owner_id"]).is_some() && (scope == "department" || db.get(&format!("SELECT 1 FROM {t} WHERE id=?"), &[r["owner_id"].clone()])?.is_some()) };
        if !ok { drop("instructions", &r)?; continue; }
        kept.insert(text(&r, "id"), whole(&r, "version"));
        order.push(r);
    }
    let mut linked = HashSet::new();
    for r in order.iter().filter(|r| !r["review_id"].is_null()) {
        let review = untrusted_with(db, "SELECT agent_id, rating FROM agent_reviews WHERE id=?", &[r["review_id"].clone()])?.into_iter().next();
        let ok = review.is_some_and(|(v, bad)| !bad && v["rating"] == -1 && r["scope"] == "agent" && r["kind"] == "correction" && v["agent_id"] == r["owner_id"]) && linked.insert(text(r, "review_id"));
        if !ok { db.run("UPDATE instructions SET review_id=NULL WHERE rowid=?", &[r["rid"].clone()])?; }
    }
    let version = |r: &Row| js::safe_int(&r["version"]).filter(|n| *n >= 1);
    for (v, bad) in untrusted(db, "SELECT rowid AS rid, * FROM instruction_versions")? {
        let ok = !bad && kept.get(&text(&v, "instruction_id")).is_some_and(|now| version(&v).is_some_and(|n| n < *now)) && kept_wording(&v) && stamp(&v["changed_at"]);
        if !ok { drop("instruction_versions", &v)?; }
    }
    for (u, bad) in untrusted(db, "SELECT rowid AS rid, * FROM instruction_uses")? {
        let ok = !bad && kept.get(&text(&u, "instruction_id")).is_some_and(|now| version(&u).is_some_and(|n| n <= *now)) && u["task_id"].is_string() && db.get("SELECT 1 FROM tasks WHERE id=?", &[u["task_id"].clone()])?.is_some();
        if !ok { drop("instruction_uses", &u)?; }
    }
    db.exec("UPDATE instructions SET status='retired' WHERE status<>'retired'")?;
    Ok(json!({ "instructions": kept.len() }))
}
