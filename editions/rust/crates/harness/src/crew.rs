//! Pairings: two agents of whom one has reviewed the other's finished work, saved by the owner. A
//! pairing changes nothing about how either works. Rust counterpart of `src/harness/crew.js`.
use crate::events::About;
use crate::index::{maybe, text, Harness, Row};
use liminal_base::{fail, js, json, Res, Value};
use std::collections::HashMap;

const KEY: &str = "crew.pairings";
const MAX_PAIRINGS: usize = 40;
const RUNS: i64 = 200;
fn pair_key(a: &str, b: &str) -> String { if js::cmp(a, b).is_lt() { format!("{a}|{b}") } else { format!("{b}|{a}") } }
fn key_of(p: &Value) -> String { pair_key(p["a"].as_str().unwrap_or(""), p["b"].as_str().unwrap_or("")) }
/// A word that begins with "review".
fn says_review(t: &str) -> bool {
    let low = t.to_ascii_lowercase();
    low.match_indices("review").any(|(i, _)| !low[..i].ends_with(|c: char| c.is_ascii_alphanumeric() || c == '_'))
}
fn names_of(rows: Vec<Row>) -> HashMap<String, String> { rows.iter().map(|r| (text(r, "id"), text(r, "name"))).collect() }

impl Harness {
    fn finished_task(&self, id: Option<&str>) -> Res<Option<Row>> { id.map_or(Ok(None), |id| self.row("SELECT id, agent_id, title, finished_at FROM tasks WHERE id=? AND status='done'", &[id.into()])) }
    /// Completed reviews of one agent's finished work by another, one for each pair, the latest first.
    pub fn crew_reviews(&self) -> Res<Vec<Value>> {
        let names = names_of(self.rows("SELECT id, name FROM agents", &[])?);
        let mut found: Vec<Value> = Vec::new();
        let mut add = |work: Option<Row>, review: Option<Row>, via: &str| {
            let (Some(work), Some(review)) = (work, review) else { return };
            let (author, reviewer) = (text(&work, "agent_id"), text(&review, "agent_id"));
            let (Some(an), Some(rn)) = (names.get(&author), names.get(&reviewer)) else { return };
            if author == reviewer { return; }
            let key = pair_key(&author, &reviewer);
            let (a, b) = key.split_once('|').unwrap_or((&key, ""));
            let at = found.iter().position(|e| e["key"] == key.as_str());
            let count = at.map_or(0, |i| found[i]["count"].as_i64().unwrap_or(0)) + 1;
            let entry = json!({ "key": key, "a": a, "b": b, "count": count, "via": via, "author": { "id": author, "name": an }, "reviewer": { "id": reviewer, "name": rn },
                "work": { "taskId": work["id"], "title": work["title"] }, "review": { "taskId": review["id"], "title": review["title"], "finishedAt": review["finished_at"] } });
            match at {
                None => found.push(entry),
                Some(i) if review["finished_at"].as_i64() >= found[i]["review"]["finishedAt"].as_i64() => found[i] = entry,
                Some(i) => found[i]["count"] = count.into(),
            }
        };
        let triggers: HashMap<String, String> = self.rows("SELECT task_id, json_extract(data,'$.runId') AS run FROM events WHERE type='workflow.run' AND task_id IS NOT NULL", &[])?.iter().map(|r| (text(r, "run"), text(r, "task_id"))).collect();
        for run in self.rows("SELECT id, definition, trigger FROM workflow_runs ORDER BY started_at DESC LIMIT ?", &[RUNS.into()])? {
            let def: Value = serde_json::from_str(&text(&run, "definition"))?;
            let steps: &[Value] = def["steps"].as_array().map_or(&[], Vec::as_slice);
            let rows = self.rows("SELECT step_id, status, task_id FROM workflow_steps WHERE run_id=?", &[run["id"].clone()])?;
            let done = |id: &str| -> Res<Option<Row>> { self.finished_task(rows.iter().find(|r| r["step_id"] == id && r["status"] == "done").and_then(|r| maybe(r, "task_id")).as_deref()) };
            for s in steps {
                let word = |k: &str| s[k].as_str().is_some_and(says_review);
                if s["kind"] != "agent" || !(word("id") || word("title")) { continue; }
                let Some(review) = done(s["id"].as_str().unwrap_or(""))? else { continue };
                // The nearest agent steps before it, looking through the steps between.
                let after = |s: &Value| -> Vec<String> { s["after"].as_array().into_iter().flatten().filter_map(Value::as_str).rev().map(Into::into).collect() };
                let (mut works, mut seen, mut open) = (Vec::new(), Vec::new(), after(s));
                while let Some(id) = open.pop() {
                    if seen.contains(&id) { continue; }
                    let step = steps.iter().find(|z| z["id"] == id.as_str());
                    if let Some(z) = step { if z["kind"] == "agent" { works.extend(done(&id)?.map(Some)); } else { open.extend(after(z)); } }
                    seen.push(id);
                }
                if works.is_empty() && run["trigger"] == "event" { works.push(self.finished_task(triggers.get(&text(&run, "id")).map(String::as_str))?); }
                for w in works { add(w, Some(review.clone()), &format!("workflow “{}”", def["name"].as_str().unwrap_or(""))); }
            }
        }
        for r in self.rows("SELECT c.id AS review, p.id AS work, c.title FROM tasks c JOIN tasks p ON p.id=c.parent_id WHERE c.status='done' AND p.status='done' AND c.agent_id<>p.agent_id ORDER BY c.finished_at DESC LIMIT ?", &[RUNS.into()])? {
            if says_review(&text(&r, "title")) { add(self.finished_task(r["work"].as_str())?, self.finished_task(r["review"].as_str())?, "a hand-off"); }
        }
        found.sort_by_key(|e| std::cmp::Reverse(e["review"]["finishedAt"].as_i64()));
        Ok(found)
    }
    fn stored_pairings(&self) -> Res<Vec<Value>> {
        let v = self.db().value("SELECT value FROM settings WHERE key=?", &[KEY.into()])?;
        Ok(match v.as_str().and_then(js::parse) { Some(Value::Array(l)) => l.into_iter().filter(|p| p["a"].is_string() && p["b"].is_string()).collect(), _ => Vec::new() })
    }
    fn keep_pairings(&self, list: Vec<Value>) -> Res<()> {
        if list.is_empty() { return self.run("DELETE FROM settings WHERE key=?", &[KEY.into()]); }
        self.run("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", &[KEY.into(), js::stringify(&list.into()).into()])
    }
    /// Saved pairings of agents still on staff.
    pub fn pairings(&self) -> Res<Vec<Value>> {
        let names = names_of(self.rows("SELECT id, name FROM agents WHERE fired_at IS NULL", &[])?);
        let of = |v: &Value| v.as_str().and_then(|i| names.get(i)).cloned();
        Ok(self.stored_pairings()?.into_iter().filter_map(|mut p| {
            let both = [of(&p["a"])?, of(&p["b"])?];
            for (k, v) in [("key", key_of(&p).into()), ("names", json!(both)), ("authorName", of(&p["author"]).into()), ("reviewerName", of(&p["reviewer"]).into())] { p[k] = v; }
            Some(p)
        }).collect())
    }
    pub fn partners(&self, agent: &str) -> Res<Vec<Value>> {
        Ok(self.pairings()?.iter().filter_map(|p| { let first = p["a"] == agent; (first || p["b"] == agent).then(|| if first { json!({ "id": p["b"], "name": p["names"][1] }) } else { json!({ "id": p["a"], "name": p["names"][0] }) }) }).collect())
    }
    fn the_pair(&self, input: &Value) -> Res<(String, [String; 2])> {
        let names = input.as_object().filter(|m| m.keys().all(|k| k == "a" || k == "b")).and_then(|m| Some((m.get("a")?.as_str()?, m.get("b")?.as_str()?)));
        let Some((a, b)) = names else { fail!("Name the two agents of the pairing.") };
        if a == b { fail!("A pairing needs two different agents."); }
        let (a, b) = (self.active_agent(a)?, self.active_agent(b)?);
        Ok((pair_key(&a.id, &b.id), if js::cmp(&a.id, &b.id).is_lt() { [a.name, b.name] } else { [b.name, a.name] }))
    }
    pub fn save_pairing(&self, input: &Value) -> Res<Value> {
        let ((key, names), mut list) = (self.the_pair(input)?, self.stored_pairings()?);
        let Some(f) = self.crew_reviews()?.into_iter().find(|r| r["key"] == key.as_str()) else { fail!("Save a pairing after one of the two has completed a review of the other’s finished work.") };
        if !list.iter().any(|p| key_of(p) == key) {
            if list.len() >= MAX_PAIRINGS { fail!("Up to {MAX_PAIRINGS} pairings are kept. Remove one first."); }
            list.push(json!({ "a": f["a"], "b": f["b"], "savedAt": self.now(), "author": f["author"]["id"], "reviewer": f["reviewer"]["id"], "taskId": f["review"]["taskId"], "title": f["review"]["title"] }));
            self.events.transaction(|| { self.keep_pairings(list)?; self.events.append("crew.pairing", json!({ "a": names[0], "b": names[1], "status": "saved" }), About::default()) })?;
            self.changed();
        }
        Ok(self.pairings()?.into_iter().find(|p| p["key"] == key.as_str()).unwrap_or_default())
    }
    pub fn remove_pairing(&self, input: &Value) -> Res<()> {
        let ((key, names), mut list) = (self.the_pair(input)?, self.stored_pairings()?);
        let had = list.len();
        list.retain(|p| key_of(p) != key);
        if list.len() == had { fail!("That pairing is not saved."); }
        self.events.transaction(|| { self.keep_pairings(list)?; self.events.append("crew.pairing", json!({ "a": names[0], "b": names[1], "status": "removed" }), About::default()) })?;
        self.changed();
        Ok(())
    }
}
