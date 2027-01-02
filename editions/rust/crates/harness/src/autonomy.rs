//! Autonomy levels: how far one agent may go, set by the owner and by nothing else. A level only
//! takes away from what the harness already allowed; what remains keeps its own rule. Rust
//! counterpart of `src/harness/autonomy.js`.
use crate::events::About;
use crate::index::{text, whole, Harness, Row, ToolCall};
use crate::tools;
use liminal_base::{fail, js, json, Res, Value};

/// Name and what it allows, from level 0 to level 5.
pub const LEVELS: [(&str, &str); 6] = [
    ("Read-only", "Reads the workspace, the repository and the memory it may see. Changes nothing."),
    ("Research and recommendations", "Also saves notes to memory, each with your approval."),
    ("Drafting and local preparation", "Also writes files in the project workspace, each with your approval."),
    ("Approved, bounded execution", "Also commits, runs the checks you defined and uses plugin tools, each under its own approval rule."),
    ("Scheduled execution", "Also takes steps in workflows that start on a schedule or a trigger you set."),
    ("Delegation", "Also hands work to other agents, two levels deep and three at a time at most."),
];
const STALE: &str = "This file changed since you opened it. Reload and try again.";

const SCHEDULED: i64 = 4;
/// The lowest level at which a planned tool call may go ahead.
fn needs(tool: &str, risk: &str) -> i64 {
    match (risk, tool) { ("read", _) => 0, ("delegate", _) => 5, ("write", "remember") => 1, ("write", "write_file") => 2, _ => 3 }
}
#[derive(Clone, Debug)]
pub struct Level { pub level: i64, pub name: &'static str, pub allows: &'static str, pub suspended_at: Option<i64>, pub revision: i64 }
impl Level {
    pub fn to_json(&self) -> Value { json!({ "level": self.level, "name": self.name, "allows": self.allows, "suspended": self.suspended_at.is_some(), "suspendedAt": self.suspended_at, "revision": self.revision }) }
}

impl Harness {
    fn level_row(&self, id: &str) -> Res<Row> {
        match self.row("SELECT name, autonomy, suspended_at, file_revision FROM agents WHERE id=?", &[id.into()])? { Some(r) => Ok(r), None => fail!("No such agent.") }
    }
    pub fn autonomy(&self, id: &str) -> Res<Level> {
        let r = self.level_row(id)?;
        let level = whole(&r, "autonomy");
        let (name, allows) = LEVELS[level.clamp(0, 5) as usize]; // the column's own check keeps it in range
        Ok(Level { level, name, allows, suspended_at: r["suspended_at"].as_i64(), revision: whole(&r, "file_revision") })
    }
    /// Asked before a planned call goes on. A refusal is what the agent is told: nothing is run and no
    /// approval is asked.
    pub(crate) fn level_refusal(&self, agent: &str, call: &ToolCall) -> Res<Option<String>> {
        let (l, need) = (self.autonomy(agent)?, needs(&call.tool, &call.risk));
        Ok((l.level < need).then(|| format!("Not allowed at your autonomy level ({}, {}): {} needs level {need}. Do not try it again. Say in your answer what you would have done, so the user can decide.", l.level, l.name.to_lowercase(), call.tool)))
    }
    /// The tools a model is offered: none above the agent's level, so it is not invited to try one.
    pub(crate) fn offered(&self, agent: &str, definitions: Vec<Value>) -> Res<Vec<Value>> {
        let level = self.autonomy(agent)?.level;
        Ok(definitions.into_iter().filter(|d| { let name = d["function"]["name"].as_str().unwrap_or(""); needs(name, tools::tool(name).map_or("plugin", |t| t.risk)) <= level }).collect())
    }
    /// The names of the tools that an agent is offered, for a page that says who may do what.
    pub fn offered_names(&self, agent: &str) -> Res<Vec<String>> { Ok(self.offered(agent, [tools::definitions(), self.plugin_definitions()?].concat())?.iter().filter_map(|d| d["function"]["name"].as_str().map(str::to_owned)).collect()) }
    /// Why an agent may not take a step in a run that a schedule or a trigger started, or nothing.
    pub(crate) fn scheduled_refusal(&self, agent: &str) -> Res<Option<String>> {
        let (l, r) = (self.autonomy(agent)?, self.level_row(agent)?);
        Ok((l.level < SCHEDULED).then(|| format!("{} is at autonomy level {} ({}); scheduled and triggered work needs level {SCHEDULED}. Start this workflow by hand, or raise the level in HR.", text(&r, "name"), l.level, l.name.to_lowercase())))
    }
    /// Why an agent takes no new task, or nothing.
    pub(crate) fn task_refusal(&self, agent: &str) -> Res<Option<String>> {
        let r = self.level_row(agent)?;
        Ok((!r["suspended_at"].is_null()).then(|| format!("{} is suspended. Reinstate them in HR first.", text(&r, "name"))))
    }
    /// The owner's decision, in either direction. `expected` is the file revision last read.
    pub fn set_autonomy(&self, id: &str, level: &Value, expected: &Value) -> Res<Level> {
        let Some(level) = js::safe_int(level).filter(|l| (0..=5).contains(l)) else { fail!("Choose an autonomy level from 0 to 5.") };
        self.staff_file(id, expected, |name, r| {
            let from = whole(r, "autonomy");
            if from == level { return Ok(()); }
            self.run("UPDATE agents SET autonomy=?, file_revision=file_revision+1, updated_at=? WHERE id=?", &[level.into(), self.now().into(), id.into()])?;
            self.events.append("hr.autonomy", json!({ "name": name, "from": from, "to": level }), About::agent(id)).map(|_| ())
        })
    }
    pub fn suspend(&self, id: &str, expected: &Value, suspended: bool) -> Res<Level> {
        self.staff_file(id, expected, |name, r| {
            if !r["suspended_at"].is_null() == suspended { return Ok(()); }
            self.run("UPDATE agents SET suspended_at=?, file_revision=file_revision+1, updated_at=? WHERE id=?", &[if suspended { self.now().into() } else { Value::Null }, self.now().into(), id.into()])?;
            self.events.append("hr.suspended", json!({ "name": name, "suspended": suspended }), About::agent(id)).map(|_| ())
        })
    }
    fn staff_file(&self, id: &str, expected: &Value, change: impl FnOnce(&str, &Row) -> Res<()>) -> Res<Level> {
        self.events.transaction(|| {
            let (a, r) = (self.active_agent(id)?, self.level_row(id)?);
            if js::safe_int(expected) != Some(whole(&r, "file_revision")) { fail!("{STALE}"); }
            change(&a.name, &r)
        })?;
        self.changed();
        self.autonomy(id)
    }
}
