//! Staff files: a job title, the owner's reviews, experience counted from verified work, and a rank
//! the owner gives. None of it changes what an agent may do. Rust counterpart of
//! `src/harness/personnel.js`.
use crate::check::{absent, current, given, id, line, prose, stamp, untrusted};
use crate::events::About;
use crate::index::{text, whole, Harness};
use liminal_base::{fail, ids, js, json, Db, Res, Value};

/// Name and the experience it needs, lowest first.
pub const RANKS: [(&str, i64); 10] = [("Intern", 0), ("Junior Associate", 50), ("Associate", 150), ("Specialist", 300), ("Senior Specialist", 500), ("Team Lead", 800), ("Department Manager", 1200), ("Director", 1700), ("Executive", 2300), ("Chief Operator", 3000)];
pub const RATINGS: [(&str, i64); 3] = [("commended", 1), ("noted", 0), ("corrected", -1)];
const TITLE: usize = 60;
const NOTE: usize = 1000;
const REVIEWS: i64 = 200;
const REVIEW_TASKS: i64 = 50;
const STALE: &str = "This file changed since you opened it. Reload and try again.";
/// A task made for a model. What a script did counts for nothing.
const REAL: &str = "EXISTS(SELECT 1 FROM events c WHERE c.task_id=t.id AND c.type='task.created' AND json_extract(c.data,'$.scripted')=0)";

fn title_of(x: &Value) -> Res<Option<String>> {
    if absent(Some(x)) { return Ok(None); }
    match line(Some(x), TITLE) { Some(t) => Ok(Some(t)), None => fail!("A job title is up to {TITLE} characters on one line.") }
}
fn note_of(x: Option<&Value>) -> Res<String> {
    if absent(x) { return Ok(String::new()); }
    match prose(x, NOTE) { Some(t) => Ok(t), None => fail!("A review note can be up to {NOTE} characters of plain text.") }
}

impl Harness {
    pub fn rank_ladder(&self) -> Value {
        json!({ "ranks": RANKS.iter().enumerate().map(|(i, r)| json!({ "index": i, "name": r.0, "needs": r.1 })).collect::<Vec<_>>(), "points": { "task": 10, "subtask": 5, "approvedWrite": 5, "passedCheck": 5, "commendation": 15 },
            "ratings": RATINGS.map(|r| r.0), "limits": { "title": TITLE, "note": NOTE, "reviews": REVIEWS, "reviewTasks": REVIEW_TASKS } })
    }
    /// Counted from the record each time: finished tasks, writes the owner approved, checks that
    /// passed and commendations.
    pub fn experience(&self, agent: &str) -> Res<Value> {
        let n = |sql: &str| self.db().int(sql, &[agent.into()]);
        let tasks = n(&format!("SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id=? AND t.status='done' AND t.depth=0 AND {REAL}"))?;
        let subtasks = n(&format!("SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id=? AND t.status='done' AND t.depth>0 AND {REAL}"))?;
        let writes = n(&format!("SELECT COUNT(*) AS n FROM events s JOIN tasks t ON t.id=s.task_id WHERE s.type='step.tool' AND s.agent_id=? AND json_extract(s.data,'$.outcome')='ok' AND json_extract(s.data,'$.risk')='write' AND {REAL}
            AND EXISTS(SELECT 1 FROM approvals a WHERE a.call_id=json_extract(s.data,'$.callId') AND a.status='used')"))?;
        let checks = n(&format!("SELECT COUNT(DISTINCT s.task_id || ':' || json_extract(s.data,'$.check')) AS n FROM events s JOIN tasks t ON t.id=s.task_id
            WHERE s.type='check.run' AND s.agent_id=? AND json_extract(s.data,'$.status')='passed' AND json_extract(s.data,'$.by')='agent' AND {REAL}"))?;
        let praise = n("SELECT COUNT(*) AS n FROM agent_reviews WHERE agent_id=? AND rating=1")?;
        let parts = [tasks * 10, subtasks * 5, writes * 5, checks * 5, praise * 15];
        let scripted = n(&format!("SELECT COUNT(*) AS n FROM tasks t WHERE t.agent_id=? AND t.status='done' AND NOT {REAL}"))?;
        Ok(json!({ "total": parts.iter().sum::<i64>(), "parts": { "tasks": parts[0], "subtasks": parts[1], "approvedWrites": parts[2], "passedChecks": parts[3], "commendations": parts[4] },
            "count": { "tasks": tasks, "subtasks": subtasks, "approvedWrites": writes, "passedChecks": checks, "commendations": praise }, "scriptedTasks": scripted }))
    }
    fn agent_reviews(&self, agent: &str) -> Res<Vec<Value>> {
        Ok(self.rows("SELECT r.*, t.title AS task_title, t.status AS task_status FROM agent_reviews r LEFT JOIN tasks t ON t.id=r.task_id AND t.agent_id=r.agent_id WHERE r.agent_id=? ORDER BY r.created_at DESC, r.id", &[agent.into()])?.iter()
            .map(|r| json!({ "id": r["id"], "rating": RATINGS.iter().find(|x| r["rating"] == x.1).map(|x| x.0), "note": r["note"], "taskId": r["task_id"], "at": r["created_at"], "task": if r["task_title"].is_null() { Value::Null } else { json!({ "title": r["task_title"], "status": r["task_status"] }) } })).collect())
    }
    /// The staff file the owner reads, also of an agent no longer on staff.
    pub fn personnel_file(&self, agent: &str) -> Res<Value> {
        let a = self.agent(agent)?;
        let r = self.row("SELECT title, rank, file_revision FROM agents WHERE id=?", &[agent.into()])?.unwrap_or_default();
        let xp = self.experience(agent)?;
        let total = xp["total"].as_i64().unwrap_or(0);
        let eligible = RANKS.iter().rposition(|r| total >= r.1).unwrap_or(0);
        let rank = whole(&r, "rank");
        let Some(held) = usize::try_from(rank).ok().and_then(|i| RANKS.get(i)) else { fail!("This staff file has a rank that is not on the ladder.") };
        let next = RANKS.get(eligible + 1).map(|n| json!({ "name": n.0, "needs": n.1, "short": n.1 - total }));
        let tasks: Vec<Value> = self.rows("SELECT id, title, status, finished_at FROM tasks WHERE agent_id=? AND status IN ('done','failed','cancelled') ORDER BY finished_at DESC, id DESC LIMIT ?", &[agent.into(), REVIEW_TASKS.into()])?.iter()
            .map(|t| json!({ "id": t["id"], "title": t["title"], "status": t["status"], "finishedAt": t["finished_at"] })).collect();
        let l = self.autonomy(agent)?;
        Ok(json!({ "agentId": a.id, "name": a.name, "profession": a.profession, "onStaff": a.fired_at.is_none(), "scripted": a.scripted, "title": text(&r, "title"), "rank": { "index": rank, "name": held.0 }, "eligible": { "index": eligible, "name": RANKS[eligible].0 },
            "next": next, "xp": xp, "reviews": self.agent_reviews(agent)?, "reviewTasks": tasks, "autonomy": { "level": l.level, "name": l.name, "allows": l.allows, "suspended": l.suspended_at.is_some() }, "revision": r["file_revision"] }))
    }
    pub fn personnel_files(&self) -> Res<Value> { self.rows("SELECT id FROM agents ORDER BY created_at", &[])?.iter().map(|r| Ok((text(r, "id"), self.personnel_file(&text(r, "id"))?))).collect::<Res<serde_json::Map<_, _>>>().map(Value::Object) }
    pub fn set_job_title(&self, agent: &str, title: &Value, expected: &Value) -> Res<Value> {
        let clean = title_of(title)?;
        self.events.transaction(|| {
            let a = self.active_agent(agent)?;
            let r = self.row("SELECT title, file_revision FROM agents WHERE id=?", &[agent.into()])?.unwrap_or_default();
            current(whole(&r, "file_revision"), expected, STALE)?;
            if r["title"].as_str() == clean.as_deref() { return Ok(()); }
            self.run("UPDATE agents SET title=?, file_revision=file_revision+1, updated_at=? WHERE id=?", &[clean.clone().into(), self.now().into(), agent.into()])?;
            self.events.append("hr.title", json!({ "name": a.name, "title": clean }), About::agent(agent)).map(|_| ())
        })?;
        self.changed();
        self.personnel_file(agent)
    }
    pub fn review_agent(&self, agent: &str, input: &Value) -> Res<Value> {
        let Some(m) = input.as_object().filter(|m| m.keys().all(|k| ["rating", "note", "taskId"].contains(&k.as_str()))) else { fail!("A review has a rating, a note and, if you like, a task.") };
        let Some((rating, worth)) = RATINGS.iter().find(|r| m.get("rating").is_some_and(|v| v == r.0)) else { fail!("A review is one of: {}.", RATINGS.map(|r| r.0).join(", ")) };
        let (note, new) = (note_of(m.get("note"))?, ids::uuid());
        self.events.transaction(|| {
            let a = self.active_agent(agent)?;
            let task = given(m.get("taskId"));
            if let Some(t) = task { if !t.is_string() || !self.has("SELECT 1 FROM tasks WHERE id=? AND agent_id=?", &[t.clone(), agent.into()])? { fail!("That task is not one of this agent's."); } }
            if self.db().int("SELECT COUNT(*) AS n FROM agent_reviews WHERE agent_id=?", &[agent.into()])? >= REVIEWS { fail!("A file keeps up to {REVIEWS} reviews."); }
            self.run("INSERT INTO agent_reviews(id,agent_id,task_id,rating,note,created_at) VALUES(?,?,?,?,?,?)", &[new.as_str().into(), agent.into(), task.cloned().unwrap_or_default(), (*worth).into(), note.into(), self.now().into()])?;
            self.run("UPDATE agents SET file_revision=file_revision+1 WHERE id=?", &[agent.into()])?;
            self.events.append("hr.reviewed", json!({ "name": a.name, "reviewId": new, "rating": rating }), About { agent: Some(agent), task: task.and_then(Value::as_str) })
        })?;
        self.changed();
        self.personnel_file(agent)
    }
    /// Up only as far as verified work has earned; down is the owner's to decide.
    pub fn set_rank(&self, agent: &str, to: &Value, expected: &Value) -> Res<Value> {
        let Some(to) = js::safe_int(to).filter(|n| (0..RANKS.len() as i64).contains(n)) else { fail!("Choose a rank from the ladder.") };
        self.events.transaction(|| {
            let a = self.active_agent(agent)?;
            let r = self.row("SELECT rank, file_revision FROM agents WHERE id=?", &[agent.into()])?.unwrap_or_default();
            current(whole(&r, "file_revision"), expected, STALE)?;
            let from = whole(&r, "rank");
            if to == from { return Ok(()); }
            let xp = self.experience(agent)?["total"].as_i64().unwrap_or(0);
            let (name, needs) = RANKS[to as usize];
            if to > from && xp < needs { fail!("{} has {xp} experience from verified work; {name} needs {needs}.", a.name); }
            self.run("UPDATE agents SET rank=?, file_revision=file_revision+1, updated_at=? WHERE id=?", &[to.into(), self.now().into(), agent.into()])?;
            self.events.append("hr.rank", json!({ "name": a.name, "from": from, "to": to, "xp": xp }), About::agent(agent)).map(|_| ())
        })?;
        self.changed();
        self.personnel_file(agent)
    }
}

/// For a restored backup: keeps only what this file would have written.
pub fn restore_personnel(db: &Db) -> Res<Value> {
    for (a, _) in untrusted(db, "SELECT rowid AS rid, title, rank, file_revision FROM agents")? {
        let whole = |k: &str, below: i64| js::safe_int(&a[k]).filter(|n| (0..below).contains(n));
        let title = a["title"].as_str().filter(|t| title_of(&a["title"]).is_ok_and(|clean| clean.as_deref() == Some(*t)));
        let (rank, revision) = (whole("rank", RANKS.len() as i64), whole("file_revision", i64::MAX));
        if title.is_none() != a["title"].is_null() || rank.is_none() || revision.is_none() { db.run("UPDATE agents SET title=?, rank=?, file_revision=? WHERE rowid=?", &[title.into(), rank.unwrap_or(0).into(), revision.unwrap_or(0).into(), a["rid"].clone()])?; }
    }
    let (mut kept, mut reviews) = (std::collections::HashMap::<String, i64>::new(), 0);
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM agent_reviews ORDER BY created_at, id")? {
        let agent = text(&r, "agent_id");
        let ok = !bad && id(&r["id"]).is_some() && r["agent_id"].is_string() && db.get("SELECT 1 FROM agents WHERE id=?", &[r["agent_id"].clone()])?.is_some() && js::safe_int(&r["rating"]).is_some_and(|n| (-1..=1).contains(&n))
            && r["note"].is_string() && note_of(r.get("note")).is_ok_and(|n| r["note"] == n.as_str()) && stamp(&r["created_at"]) && kept.get(&agent).is_none_or(|n| *n < REVIEWS);
        if !ok { db.run("DELETE FROM agent_reviews WHERE rowid=?", &[r["rid"].clone()])?; continue; }
        if !r["task_id"].is_null() && !(r["task_id"].is_string() && db.get("SELECT 1 FROM tasks WHERE id=? AND agent_id=?", &[r["task_id"].clone(), r["agent_id"].clone()])?.is_some()) { db.run("UPDATE agent_reviews SET task_id=NULL WHERE rowid=?", &[r["rid"].clone()])?; }
        *kept.entry(agent).or_default() += 1;
        reviews += 1;
    }
    Ok(json!({ "reviews": reviews }))
}
