//! Professional classes: descriptive choices the owner makes for an agent. A class changes no tool,
//! model, budget or permission. Rust counterpart of `src/harness/classes.js`.
use crate::events::About;
use crate::index::{maybe, text, Harness, Row};
use liminal_base::{fail, ids, json, Res, Value};

/// Id, name, and a recommended task the owner may edit: its title and goal.
pub const CATALOG: &[(&str, &str, &str, &str)] = &[
    ("software-engineer", "Software Engineer", "Review a software change", "Review the selected project workspace files, identify the smallest safe improvement, and explain how to verify it. Propose any edit for explicit approval."),
    ("systems-architect", "Systems Architect", "Draft an architecture decision", "Read the project notes available in this workspace. Document requirements, dependencies, alternatives, trade-offs, and a proposed architecture decision with sources."),
    ("researcher", "Researcher", "Compare local research sources", "Compare the approved source documents already in the project workspace. Cite the exact source and distinguish observations, inferences, and unresolved questions. Do not gather external data without permission."),
    ("security-analyst", "Security Analyst", "Review defensive security risks", "Review only authorized project files for defensive security concerns. Cite specific evidence, explain impact, and recommend bounded remediation. Do not scan external systems or run exploits."),
    ("data-scientist", "Data Scientist", "Plan reproducible data analysis", "Inspect the authorized project data and document its schema, quality limitations, and a reproducible analysis plan. Distinguish verified calculations from unavailable data."),
    ("creative-designer", "Creative Designer", "Prepare a design brief", "Read the approved design references in the project workspace. Propose an original visual direction, asset list and accessibility checks. Identify where source asset rights need confirmation."),
    ("video-producer", "Video Producer", "Prepare a media production plan", "Create a shot and editing plan from authorized source descriptions, with deliverables and licensing checks. Do not claim rendered media or publish it, and do not add assets or audio without authorization."),
    ("world-builder", "World Builder", "Design a seeded district", "Prepare a district layout, modular asset plan, seed and reproducible validation steps using existing project constraints. Keep fictional events separate from real system actions."),
    ("archivist", "Archivist", "Organize project evidence", "Review the available workspace notes and authorized existing memories. Propose a source-attributed index with duplicates and unresolved sources clearly marked. Request approval for any saved note."),
    ("project-manager", "Project Manager", "Prepare a milestone review", "Summarize the project’s actual known work, blockers, dependencies and acceptance criteria from the provided workspace evidence. Do not invent tasks, owners or completion percentages."),
    ("infrastructure-engineer", "Infrastructure Engineer", "Plan an infrastructure review", "Review authorized configuration and provided resource measurements. Explain capacity, reliability, recovery and deployment trade-offs. Propose checks and changes; do not connect to hosts or deploy anything."),
    ("automation-specialist", "Automation Specialist", "Draft a gated workflow", "Map inputs, actions, approval points, dependencies, cancellation and error recovery for the chosen project workflow. Do not enable schedules or run consequential actions."),
    ("quality-assurance-engineer", "Quality Assurance Engineer", "Prepare acceptance checks", "Read the project requirements and actual existing test evidence. Propose focused reproducible acceptance checks, expected outputs and regressions; distinguish tests actually run from plans."),
    ("financial-analyst", "Financial Analyst", "Review recorded resource costs", "Summarize authorized recorded token and cost data supplied in this project. Clearly distinguish reported, estimated and unknown values. Propose budget improvements without financial transactions."),
    ("executive-coordinator", "Executive Coordinator", "Draft a coordination agenda", "Use available project records to propose a concise agenda, current dependencies, named decision points and candidate actions for owner review. Do not start work or send messages."),
    ("paranormal-investigator", "Paranormal Investigator", "Draft a fictional case file", "Create a clearly labeled fictional Midnight Bureau investigation with clues, branching options and continuity notes. Never portray fictional anomalies as actual security incidents or trigger real operations."),
];
pub(crate) fn uuid(s: &str) -> bool { s.len() == 36 && s.bytes().enumerate().all(|(i, b)| if [8, 13, 18, 23].contains(&i) { b == b'-' } else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) }) }
fn known(id: Option<&str>) -> bool { id.is_none_or(|id| CATALOG.iter().any(|c| c.0 == id)) }

struct Stored { agent: String, class: Option<String>, revision: Option<String>, invalid: bool }
impl Stored {
    fn read(r: &Row) -> Self {
        let (agent, class, revision) = (text(r, "id"), maybe(r, "class_id"), maybe(r, "class_revision"));
        let shaped = |k: &str| r[k].is_null() || r[k].is_string();
        let valid = shaped("class_id") && shaped("class_revision") && known(class.as_deref()) && revision.as_deref().is_none_or(uuid) && (class.is_none() || revision.is_some()) && (revision.is_none() || uuid(&agent));
        if valid { Self { agent, class, revision, invalid: false } } else { Self { agent, class: None, revision: None, invalid: true } }
    }
    fn to_json(&self) -> Value { json!({ "agentId": self.agent, "classId": self.class, "revision": self.revision, "invalid": self.invalid }) }
}

impl Harness {
    pub fn classes(&self) -> Res<Value> {
        let catalog: Vec<Value> = CATALOG.iter().map(|(id, name, title, goal)| json!({ "id": id, "name": name, "title": title, "goal": goal })).collect();
        let members: Vec<Value> = self.rows("SELECT id,class_id,class_revision FROM agents ORDER BY created_at,id", &[])?.iter().map(|r| Stored::read(r).to_json()).collect();
        Ok(json!({ "version": 1, "catalog": catalog, "members": members }))
    }
    /// The owner's choice for an agent on staff. The revision last read must still be the current one,
    /// so a stale choice is refused even when the class was changed and changed back.
    pub fn assign_class(&self, input: &Value) -> Res<Value> {
        let keys = ["agentId", "classId", "expectedRevision"];
        let text_or_null = |k: &str| input[k].is_null() || input[k].is_string();
        let fits = input.as_object().is_some_and(|m| m.len() == 3 && keys.iter().all(|k| m.contains_key(*k))) && input["agentId"].as_str().is_some_and(uuid)
            && text_or_null("classId") && known(input["classId"].as_str()) && text_or_null("expectedRevision") && input["expectedRevision"].as_str().is_none_or(uuid);
        if !fits { fail!("Choose a professional class from the current staff file."); }
        let (agent, class) = (input["agentId"].as_str().unwrap_or(""), input["classId"].as_str());
        self.events.transaction(|| {
            self.active_agent(agent)?;
            let Some(row) = self.row("SELECT id,class_id,class_revision FROM agents WHERE id=?", &[agent.into()])? else { fail!("No such agent.") };
            let now = Stored::read(&row);
            if now.invalid { fail!("The saved professional class is invalid."); }
            if now.revision.as_deref() != input["expectedRevision"].as_str() { fail!("The professional class has changed. Open this staff file again."); }
            if now.class.as_deref() == class { return Ok(now.to_json()); }
            let next = Stored { agent: agent.into(), class: class.map(Into::into), revision: Some(ids::uuid()), invalid: false };
            self.run("UPDATE agents SET class_id=?,class_revision=? WHERE id=?", &[next.class.clone().into(), next.revision.clone().into(), agent.into()])?;
            self.events.append("agent.class", json!({ "previousId": now.class, "classId": next.class }), About::agent(agent))?;
            Ok(next.to_json())
        })
    }
}
