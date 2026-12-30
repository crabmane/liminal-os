//! Human Resources: hiring, dismissing and rehiring sub-agents. Rust counterpart of
//! `src/harness/hr.js`.
//!
//! A dismissal turns off the workflows that use the agent and cancels their runs. Those belong to the
//! Automation Bay, which has not been moved: `dismissal` names them as the original does, and
//! `dismiss` refuses until there are none.
use crate::classes::CATALOG;
use crate::events::About;
use crate::index::{maybe, text, Agent, Harness, Row};
use crate::avatar;
use liminal_base::{fail, js, json, Res, Value};

/// The steps of a stored workflow that this agent takes.
fn uses(definition: &Value, agent: &str) -> Vec<String> {
    definition["steps"].as_array().into_iter().flatten().filter(|s| s["kind"] == "agent" && s["agentId"] == agent).map(|s| s["id"].as_str().unwrap_or("").into()).collect()
}
fn definition(r: &Row) -> Res<Value> { Ok(serde_json::from_str(&text(r, "definition"))?) }

impl Harness {
    /// Sub-agents no longer on staff, the last to leave first.
    pub fn former_agents(&self) -> Res<Vec<Value>> {
        self.rows("SELECT id FROM agents WHERE fired_at IS NOT NULL ORDER BY fired_at DESC", &[])?.iter().map(|r| {
            let a = self.agent(&text(r, "id"))?;
            Ok(json!({ "id": a.id, "name": a.name, "profession": a.profession, "leadId": a.lead_id, "avatar": a.avatar, "providerLabel": a.provider_label, "employmentVersion": a.employment_version, "firedAt": a.fired_at }))
        }).collect()
    }
    /// Hires a sub-agent under a lead. `provider_for` gives the new agent's model from the lead's.
    pub fn hire(&self, input: &Value, provider_for: impl FnOnce(&Value) -> Res<Value>) -> Res<Agent> {
        let Some(m) = input.as_object().filter(|m| m.get("leadId").is_some_and(Value::is_string) && m.keys().all(|k| ["leadId", "name", "profession", "classId"].contains(&k.as_str()))) else { fail!("Choose a lead, name and profession.") };
        let class = m.get("classId").filter(|c| !c.is_null());
        if class.is_some_and(|c| !CATALOG.iter().any(|k| c == k.0)) { fail!("Choose a listed professional class."); }
        self.events.transaction(|| {
            let lead = self.active_agent(m["leadId"].as_str().unwrap_or(""))?;
            if lead.lead_id.is_some() { fail!("A sub-agent cannot be a hiring lead."); }
            let Some(profession) = m.get("profession").filter(|p| avatar::PROFESSIONS.iter().any(|x| *p == x.0)) else { fail!("Choose a listed profession.") };
            let a = self.create_agent(&json!({ "name": m.get("name"), "profession": profession, "provider": provider_for(&lead.provider)? }))?;
            self.run("UPDATE agents SET lead_id=?, employment_version=1 WHERE id=?", &[lead.id.as_str().into(), a.id.as_str().into()])?;
            if let Some(c) = class { self.assign_class(&json!({ "agentId": a.id, "classId": c, "expectedRevision": null }))?; }
            self.events.append("hr.hired", json!({ "name": a.name, "leadId": lead.id, "rehire": false }), About::agent(&a.id))?;
            self.agent(&a.id)
        })
    }
    /// What a dismissal would end: the open work of the agent and what hangs on it. The owner reads
    /// it, and `dismiss` takes it back unchanged.
    pub fn dismissal(&self, agent: &Value) -> Res<Value> {
        let Some(id) = agent.as_str() else { fail!("Select a sub-agent.") };
        let a = self.active_agent(id)?;
        if a.lead_id.is_none() { fail!("HR can only fire sub-agents hired here."); }
        let mut workflows = Vec::new();
        for w in self.rows("SELECT * FROM workflows WHERE enabled=1 ORDER BY name COLLATE NOCASE", &[])? { if !uses(&definition(&w)?, id).is_empty() { workflows.push(json!({ "id": w["id"], "name": w["name"], "version": w["version"] })); } }
        let (mut runs, mut affected) = (Vec::new(), Vec::<String>::new());
        for r in self.rows("SELECT * FROM workflow_runs WHERE status IN ('running','waiting') ORDER BY id", &[])? {
            let def = definition(&r)?;
            let steps = self.rows("SELECT step_id, status, task_id FROM workflow_steps WHERE run_id=?", &[r["id"].clone()])?;
            let own = uses(&def, id);
            if !steps.iter().any(|s| own.contains(&text(s, "step_id")) && ["pending", "running", "waiting"].contains(&text(s, "status").as_str())) { continue; }
            runs.push(json!({ "id": r["id"], "name": def["name"] }));
            affected.extend(steps.iter().filter(|s| s["status"] == "running").filter_map(|s| maybe(s, "task_id")));
        }
        let mut tasks = Vec::new();
        for t in self.rows("SELECT t.id,t.title,t.agent_id,t.parent_id,a.name AS owner, (SELECT id FROM approvals WHERE task_id=t.id AND status='pending' LIMIT 1) AS approval
            FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.status IN ('queued','running','approval','waiting') ORDER BY t.depth,t.id", &[])? {
            let hit = |k: &str| t[k].as_str().is_some_and(|x| affected.iter().any(|a| a == x));
            if t["agent_id"] != id && !hit("id") && !hit("parent_id") { continue; }
            affected.push(text(&t, "id"));
            tasks.push(json!({ "id": t["id"], "title": t["title"], "owner": t["owner"], "approval": t["approval"] }));
        }
        Ok(json!({ "id": id, "name": a.name, "version": a.employment_version, "tasks": tasks, "workflows": workflows, "runs": runs }))
    }
    pub fn dismiss(&self, review: &Value) -> Res<Value> {
        let gone = self.events.transaction(|| {
            let now = self.dismissal(&review["id"])?;
            if now != *review { fail!("Staffing or assignments changed. Review the dismissal again."); }
            let n = |k: &str| now[k].as_array().map_or(0, Vec::len);
            if n("workflows") + n("runs") > 0 { fail!("{} still has steps in {}. The Automation Bay has not been moved to the native edition yet. Open this world in the desktop edition to dismiss them.", now["name"].as_str().unwrap_or(""), if n("workflows") > 0 { "a workflow" } else { "a workflow run" }); }
            let a = self.agent(now["id"].as_str().unwrap_or(""))?;
            for t in now["tasks"].as_array().into_iter().flatten().filter_map(|t| t["id"].as_str()) { if !self.task(t)?.ended() { self.cancel_for(t, "HR ended this sub-agent’s appointment.")?; } }
            let at = self.now();
            self.run("UPDATE agents SET fired_at=?, updated_at=?, employment_version=employment_version+1 WHERE id=?", &[at.into(), at.into(), a.id.as_str().into()])?;
            self.agent_state(&a.id, "offline", None, None)?;
            self.events.append("hr.fired", json!({ "name": a.name, "leadId": a.lead_id, "cancelled": n("tasks"), "workflows": n("workflows") }), About::agent(&a.id))?;
            Ok(json!({ "id": a.id, "name": a.name }))
        })?;
        self.changed();
        Ok(gone)
    }
    pub fn rehire(&self, agent: &Value, version: &Value) -> Res<Agent> {
        let (Some(id), Some(version)) = (agent.as_str(), js::safe_int(version)) else { fail!("Select a former sub-agent.") };
        let back = self.events.transaction(|| {
            let a = self.agent(id)?;
            let Some(lead) = a.lead_id.filter(|_| a.fired_at.is_some() && a.employment_version == version) else { fail!("Review the current staff file first.") };
            self.active_agent(&lead)?;
            self.run("UPDATE agents SET fired_at=NULL, updated_at=?, employment_version=employment_version+1 WHERE id=?", &[self.now().into(), id.into()])?;
            self.agent_state(id, "idle", None, None)?;
            self.events.append("hr.hired", json!({ "name": a.name, "leadId": lead, "rehire": true }), About::agent(id))?;
            self.agent(id)
        })?;
        self.changed();
        Ok(back)
    }
}
