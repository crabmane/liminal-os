//! Quests that only recorded, verified events complete, and a boss whose strength is the real backlog
//! (src/core/quest-board.js). A backlog nobody counted is unknown, never zero.
use liminal_base::{fail, js, json, Res, Value};

/// A text with something in it, or the refusal the small station modules share.
pub(crate) fn need<'a>(v: &'a str, field: &str) -> Res<&'a str> { if js::trim(v).is_empty() { fail!("{field} must be a non-empty string") } Ok(v) }

#[derive(Clone, Debug)]
struct Quest { title: String, kind: String, subject: Option<String>, evidence: Option<Value> }
impl Quest {
    fn json(&self, n: usize) -> Value {
        json!({"id": format!("quest-{}", n + 1), "title": self.title, "eventKind": self.kind, "subject": self.subject, "status": if self.evidence.is_some() { "complete" } else { "open" }, "evidence": self.evidence})
    }
}
#[derive(Clone, Debug, Default)]
pub struct QuestBoard { quests: Vec<Quest>, backlog: Option<i64> }
impl QuestBoard {
    pub fn add_quest(&mut self, title: &str, kind: &str, subject: Option<&str>) -> Res<Value> {
        need(title, "addQuest: title")?;
        need(kind, "addQuest: eventKind")?;
        if let Some(s) = subject { need(s, "addQuest: subject")?; }
        self.quests.push(Quest { title: title.into(), kind: kind.into(), subject: subject.map(str::to_owned), evidence: None });
        Ok(self.quests[self.quests.len() - 1].json(self.quests.len() - 1))
    }
    /// `event` is `{kind, subject, verified, at, ref}`. Answers `{completed, ignored}`.
    pub fn record_event(&mut self, event: &Value) -> Res<Value> {
        let kind = need(event["kind"].as_str().unwrap_or(""), "recordEvent: kind")?;
        if event["verified"] != true { return Ok(json!({"completed": [], "ignored": "unverified events never complete quests"})); }
        let mut completed = Vec::new();
        for (n, q) in self.quests.iter_mut().enumerate() {
            if q.evidence.is_some() || q.kind != kind || q.subject.as_ref().is_some_and(|s| event["subject"] != *s) { continue; }
            q.evidence = Some(json!({"kind": kind, "subject": event["subject"], "at": event["at"], "ref": event["ref"]}));
            completed.push(q.json(n));
        }
        Ok(json!({"completed": completed, "ignored": null}))
    }
    pub fn set_backlog(&mut self, count: &Value) -> Res<Value> {
        self.backlog = match count { Value::Null => None, c => match js::safe_int(c) { Some(n) if n >= 0 => Some(n), _ => fail!("setBacklog: count must be a non-negative integer or null (unknown)") } };
        Ok(self.boss())
    }
    pub fn boss(&self) -> Value {
        let state = match self.backlog { None => "unknown", Some(0) => "defeated", Some(_) => "standing" };
        json!({"hp": self.backlog, "state": state, "openQuests": self.quests.iter().filter(|q| q.evidence.is_none()).count()})
    }
    pub fn list(&self) -> Vec<Value> { self.quests.iter().enumerate().map(|(n, q)| q.json(n)).collect() }
}
