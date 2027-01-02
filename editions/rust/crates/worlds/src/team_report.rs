//! team_report.gd: what each lead's team has on the task board, counted. No task title, note, prompt,
//! answer or model is in it. That edition writes the reviewed text into a file; here it is only text.
use crate::{afterhours, custom_crew as crew, gd::text, profile::Profile, workbench::{self, Workbench}};
use liminal_base::{fail, json, Map, Res, Value};

pub const COVERAGE: &str = "A task counts for whoever has it now. A team inside another team is counted in both, so add up only the teams of June, Kit and Moss and the last row. Chats are not tasks and are not here, nor are tasks that were cleared off the board.";

fn owners(job: &Value) -> impl Iterator<Item = &str> { job.get("handed").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str) }
fn figures(b: &Workbench, who: &[&str]) -> Value {
    let (jobs, other): (Vec<Value>, Vec<Value>) = b.tasks().into_iter().partition(|t| who.contains(&text(t, "crew")));
    let states: Map<String, Value> = ["queued", "running", "done", "failed", "cancelled"].iter().map(|s| (s.to_string(), json!(jobs.iter().filter(|t| t["state"] == *s).count()))).collect();
    json!({"tasks": states, "handed_to_others": other.iter().filter(|t| owners(t).any(|o| who.contains(&o))).count(), "completed_model_tasks": afterhours::measured(&jobs)})
}
/// Names as they are saved, each with the last eight characters of its ID.
pub fn report(p: &Profile, b: &Workbench) -> Res<Value> {
    if !p.load_error.is_empty() { fail!("{}", p.load_error); }
    if b.unreadable { fail!("{}", workbench::UNREADABLE); }
    if crew::unreadable(p) { fail!("The stored crew roster could not be read, so no report can be made from it."); }
    if crew::teams_unreadable(p) { fail!("The saved teams could not be read, so no report can be made from them."); }
    let (leads, members) = (crew::bosses(p), crew::members(p));
    let name = |id: &str| members.iter().find(|m| m["id"] == id).map_or(id.to_owned(), |m| format!("{} · {}", text(m, "name"), &id[id.len() - 8..]));
    let lead = |id: &str| leads.get(id).and_then(Value::as_str);
    let top = |id: &str| { let mut at = id; while let Some(up) = lead(at) { at = up; } at.to_owned() };
    let heads = crew::LEADS.iter().copied().chain(leads.keys().map(String::as_str).filter(|id| leads.values().any(|l| l == id)));
    let mut counted: Vec<String> = vec![];
    let teams: Vec<Value> = heads.map(|head| {
        let below = if crew::LEADS.contains(&head) { leads.keys().filter(|id| top(id) == head).cloned().collect() } else { crew::below(p, head) };
        let everyone: Vec<&str> = std::iter::once(head).chain(below.iter().map(String::as_str)).collect();
        let direct: Vec<Value> = leads.iter().filter(|(_, l)| *l == head).map(|(id, _)| json!({"name": name(id), "work": figures(b, &[id])})).collect();
        counted.extend(everyone.iter().map(|s| s.to_string()));
        json!({"lead": name(head), "reports_to": lead(head).map_or(String::new(), name), "lead_work": figures(b, &[head]), "members": direct, "people": everyone.len(), "whole_team": figures(b, &everyone)})
    }).collect();
    let jobs = b.tasks();
    let others: Vec<&str> = jobs.iter().flat_map(|t| std::iter::once(text(t, "crew")).chain(owners(t))).filter(|o| !counted.iter().any(|c| c == o)).collect();
    Ok(json!({"version": 1, "scope": "whole local task board", "teams": teams, "in_no_team": figures(b, &others), "coverage": COVERAGE, "expenses": "unavailable: this app sees token counts, not prices or bills"}))
}
/// The text of the report, if it is still the one that was reviewed.
pub fn reviewed(p: &Profile, b: &Workbench, text: &str) -> Res<String> { afterhours::reviewed_text(p, &report(p, b)?, text) }
