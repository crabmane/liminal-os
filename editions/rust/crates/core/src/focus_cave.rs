//! Focus sessions with a declared goal (src/core/focus-cave.js). One is witnessed only when somebody
//! else checked in, and ends as unknown unless its host says whether the goal was met. As in the
//! original, an end refused for being before the start still ends the session, with no outcome.
use crate::quest_board::need;
use liminal_base::{fail, js, json, Fail, Res, Value};

#[derive(Clone, Debug)]
struct Session { goal: String, host: String, started: i64, ended: Option<i64>, outcome: Option<&'static str>, check_ins: Vec<(String, i64, Option<String>)> }
#[derive(Clone, Debug, Default)]
pub struct FocusCave { sessions: Vec<Session> }
impl Session {
    fn witnesses(&self) -> Vec<&str> { let mut out: Vec<&str> = Vec::new(); for (who, ..) in &self.check_ins { if *who != self.host && !out.contains(&who.as_str()) { out.push(who); } } out }
    fn json(&self, n: usize) -> Value {
        let witnesses = self.witnesses();
        json!({"id": format!("cave-{}", n + 1), "goal": self.goal, "host": self.host, "startedAt": self.started, "endedAt": self.ended, "outcome": self.outcome,
            "checkIns": self.check_ins.iter().map(|(who, at, note)| json!({"who": who, "at": at, "note": note})).collect::<Vec<_>>(), "witnesses": witnesses, "witnessed": !witnesses.is_empty(), "durationMs": self.ended.map(|e| e - self.started)})
    }
}
fn clock(now: Option<i64>, field: &str) -> Res<i64> { now.ok_or_else(|| Fail(format!("{field}: an injected clock (ms) is required; time is never fabricated"))) }
impl FocusCave {
    pub fn start(&mut self, goal: &str, host: &str, now: Option<i64>) -> Res<Value> {
        let s = Session { goal: need(goal, "start: goal")?.into(), host: need(host, "start: host")?.into(), started: clock(now, "start")?, ended: None, outcome: None, check_ins: vec![] };
        self.sessions.push(s);
        let n = self.sessions.len() - 1;
        Ok(self.sessions[n].json(n))
    }
    /// The session that is still going on under this id.
    fn going(&mut self, id: &str) -> Res<(usize, &mut Session)> {
        let Some((n, s)) = self.sessions.iter_mut().enumerate().find(|(n, _)| format!("cave-{}", n + 1) == id) else { fail!("no such focus session {id}") };
        if s.ended.is_some() { fail!("session already ended"); }
        Ok((n, s))
    }
    pub fn check_in(&mut self, id: &str, who: &str, now: Option<i64>, note: Option<&str>) -> Res<Value> {
        let (n, s) = self.going(id)?;
        need(who, "checkIn: who")?;
        let at = clock(now, "checkIn")?;
        if at < s.started { fail!("checkIn: time is before session start"); }
        s.check_ins.push((who.into(), at, note.map(|t| js::head(t, 280).into())));
        Ok(s.json(n))
    }
    /// `goal_met` is true, false or null.
    pub fn end(&mut self, id: &str, goal_met: &Value, now: Option<i64>) -> Res<Value> {
        let (n, s) = self.going(id)?;
        let outcome = match goal_met { Value::Bool(true) => "goal-met", Value::Bool(false) => "goal-not-met", Value::Null => "unknown", _ => fail!("end: goalMet must be true, false, or null (unknown)") };
        let at = clock(now, "end")?;
        s.ended = Some(at);
        if at < s.started { fail!("end: time is before session start"); }
        s.outcome = Some(outcome);
        Ok(s.json(n))
    }
    pub fn list(&self) -> Vec<Value> { self.sessions.iter().enumerate().map(|(n, s)| s.json(n)).collect() }
    pub fn summary(&self) -> Value {
        let count = |outcome: &str| self.sessions.iter().filter(|s| s.outcome == Some(outcome)).count();
        json!({"total": self.sessions.len(), "active": self.sessions.iter().filter(|s| s.ended.is_none()).count(), "goalMet": count("goal-met"), "goalNotMet": count("goal-not-met"), "unknownOutcome": count("unknown"),
            "witnessed": self.sessions.iter().filter(|s| !s.witnesses().is_empty()).count()})
    }
}
