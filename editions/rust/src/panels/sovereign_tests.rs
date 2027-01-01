//! The Sovereign District panel: what it reads, what its decisions refuse, and
//! that a copy that is only looked at cannot create, revise, decide or set a budget.
use super::sovereign::{create, decide, revise, set_budget, view, Draft};
use super::tests::{words, Glass};
use crate::session::Desk;
use eframe::egui::{self, accesskit::{Action, ActionRequest, TreeId}};
use liminal_base::{json, Clock, Value};

/// Types into one labelled field of the panel, as a keyboard would.
fn write(g: &mut Glass, d: &mut Desk, label: &str, words: &str) {
    let tree = g.draw("sovereign", Some(d), vec![]);
    // The field's label sits directly above its text input; the labelled-by
    // ids egui records do not resolve to tree nodes, so go by place.
    let named = tree.nodes.iter()
        .find(|(_, n)| n.role() == egui::Role::Label && (n.label() == Some(label) || n.value() == Some(label)))
        .unwrap_or_else(|| panic!("no field is heard as {label:?}")).1.bounds()
        .unwrap_or_else(|| panic!("no field is heard as {label:?}"));
    let node = tree.nodes.iter()
        .filter(|(_, n)| matches!(n.role(), egui::Role::TextInput | egui::Role::MultilineTextInput)
            && n.supports_action(Action::Focus))
        .filter_map(|(id, n)| n.bounds().map(|b| (id, b)))
        .filter(|(_, b)| b.y0 >= named.y1 - 1.0)
        .min_by(|(_, a), (_, b)| (a.y0 - named.y1 + (a.x0 - named.x0).abs())
            .partial_cmp(&(b.y0 - named.y1 + (b.x0 - named.x0).abs())).unwrap())
        .unwrap_or_else(|| panic!("no field is heard as {label:?}")).0.to_owned();
    let ask = ActionRequest { action: Action::Focus, target_tree: TreeId::ROOT, target_node: node, data: None };
    g.draw("sovereign", Some(d), vec![egui::Event::AccessKitActionRequest(ask)]);
    g.draw("sovereign", Some(d), vec![]);
    g.draw("sovereign", Some(d), vec![egui::Event::Text(words.into())]);
}

/// A complete create draft on the fixture's failed task and requester.
fn draft(petition: &Value, key: &str) -> Draft {
    Draft {
        source_task: petition["sourceTaskId"].as_str().unwrap().into(),
        requester: petition["requesterAgentId"].as_str().unwrap().into(),
        category: "research".into(), risk: "low".into(), preset: "manual".into(),
        title: "Fund the review".into(), benefit: "Name the missing input.".into(),
        security: "Local review only.".into(), alternatives: "Leave it blocked.".into(),
        acceptance: "A named missing input.".into(), rollback: "Cancel the review task.".into(),
        evidence: "receipt:2".into(), cost: String::new(), key: key.into(),
    }
}

/// A desk whose dispatch is stopped, with one project, one scripted (not AI)
/// agent, one task recorded failed, and one petition of unknown cost on it.
fn fixture() -> (Desk, String, Value) {
    let mut d = Desk::throwaway(Clock::system()).unwrap();
    d.pause(true).unwrap();
    let h = d.harness();
    let project = h.create_project(&json!({ "name": "Sovereign Panel" })).unwrap();
    let agent = h.create_agent(&json!({ "name": "Reviewer", "profession": "Engineer",
        "provider": { "kind": "scripted", "script": [{ "say": "Reviewed." }] } })).unwrap();
    let task = h.create_task(&json!({ "projectId": project.id, "agentId": agent.id,
        "title": "Blocked work", "goal": "Do the blocked thing." })).unwrap();
    h.db().run("UPDATE tasks SET status='failed' WHERE id=?", &[task.id.as_str().into()]).unwrap();
    let petition = h.create_sovereign_petition(&json!({
        "projectId": project.id, "requesterAgentId": agent.id, "sourceTaskId": task.id,
        "category": "research", "title": "Review the blocker", "evidence": ["receipt:1"],
        "benefit": "Name the missing input.", "dependencies": [], "security": "Local review only.",
        "riskClass": "low", "alternatives": "Leave it blocked.", "acceptance": "A named missing input.",
        "rollback": "Cancel the review task.", "costCents": Value::Null, "idempotencyKey": "panel-1",
    })).unwrap();
    d.touched();
    (d, project.id, petition)
}

#[test]
fn the_panel_reads_the_petition_and_its_refusals_are_honest() {
    let (mut d, project, petition) = fixture();
    let v = view(&d, &project).unwrap();
    assert_eq!(v.petitions.len(), 1);
    assert_eq!(v.petitions[0]["costKnown"], false);
    assert!(v.budget["limitCents"].is_null(), "no budget is unknown, not zero");
    assert_eq!(v.citizens.len(), 1);
    assert_eq!(v.citizens[0]["provider"]["scriptedLabel"], "scripted (not AI)");
    assert_eq!(v.citizens[0]["workload"]["byStatus"]["failed"], 1);
    assert_eq!(v.citizens[0]["skills"], Value::Null, "unrecorded skills stay unknown");

    let mut g = Glass::new();
    let seen = words(&g.draw("sovereign", Some(&mut d), vec![]));
    assert!(seen.contains("Sovereign District"), "{seen}");
    assert!(seen.contains("Review the blocker") && seen.contains("Cost: unknown"), "{seen}");
    assert!(seen.contains("Rollback: Cancel the review task."), "{seen}");
    assert!(seen.contains("Citizens (1)") && seen.contains("scripted (not AI)"), "{seen}");
    assert!(seen.contains("unknown:"), "unrecorded citizen fields are labelled unknown: {seen}");

    // Unknown cost: approval refuses, queues nothing, and says why.
    let before = d.harness().tasks(50).unwrap().len();
    let refused = decide(&mut d, &petition, "approve", "", "").unwrap_err();
    assert!(refused.0.contains("cost is unknown"), "{refused:?}");
    assert_eq!(d.harness().tasks(50).unwrap().len(), before);

    // The owner defers from the panel itself, bound to the revision read.
    g.press("sovereign", &mut d, "Defer petition Review the blocker");
    assert!(g.say.contains("deferred"), "{}", g.say);

    // Revising moves the revision, so the copy read before is stale and refused.
    let revised = d.harness().revise_sovereign_petition(petition["id"].as_str().unwrap(),
        &json!({ "expectedRevision": 1, "costCents": 0 })).unwrap();
    d.touched();
    let stale = decide(&mut d, &petition, "approve-trial", "", "").unwrap_err();
    assert!(stale.0.contains("changed since review"), "{stale:?}");
    assert_eq!(d.harness().tasks(50).unwrap().len(), before);

    // The current revision approves a zero-cost trial exactly once.
    let said = decide(&mut d, &revised, "approve-trial", "", "").unwrap();
    assert!(said.contains("One linked review task was queued"), "{said}");
    assert_eq!(d.harness().tasks(50).unwrap().len(), before + 1);
    let again = decide(&mut d, &revised, "approve-trial", "", "").unwrap();
    assert!(again.contains("already queued its one linked task"), "{again}");
    assert_eq!(d.harness().tasks(50).unwrap().len(), before + 1);
}

#[test]
fn the_budget_is_owner_set_and_a_looked_at_copy_refuses_every_change() {
    let (mut d, project, petition) = fixture();
    let said = set_budget(&mut d, &project, "500").unwrap();
    assert!(said.contains("500 cents"), "{said}");
    assert_eq!(view(&d, &project).unwrap().budget["availableCents"], 500);
    assert!(set_budget(&mut d, &project, "not a number").is_err());

    // Owner-only surface: a copy that is only looked at creates, revises and
    // decides nothing and sets no budget, the same refusal every other panel gives.
    d.look = true;
    let refused = decide(&mut d, &petition, "defer", "", "").unwrap_err();
    assert!(refused.0.contains("copy to look at"), "{refused:?}");
    assert!(set_budget(&mut d, &project, "900").is_err());
    let refused = create(&mut d, &project, &draft(&petition, "look-only")).unwrap_err();
    assert!(refused.0.contains("copy to look at"), "{refused:?}");
    let refused = revise(&mut d, &petition, "Nope", "b", "a", "r", "0").unwrap_err();
    assert!(refused.0.contains("copy to look at"), "{refused:?}");
    assert_eq!(view(&d, &project).unwrap().budget["limitCents"], 500);
    assert_eq!(view(&d, &project).unwrap().petitions.len(), 1);
    assert_eq!(view(&d, &project).unwrap().petitions[0]["status"], "pending");
    assert_eq!(view(&d, &project).unwrap().petitions[0]["revision"], 1);
}

#[test]
fn the_owner_creates_a_petition_from_the_panel_and_a_second_press_makes_no_twin() {
    let (mut d, project, petition) = fixture();
    // Ineligible work in the same project: finished, and queued but never
    // recorded blocked. Neither may be offered as a petition source.
    let h = d.harness();
    let agent = petition["requesterAgentId"].as_str().unwrap();
    let done = h.create_task(&json!({ "projectId": project, "agentId": agent,
        "title": "Finished work", "goal": "Already done." })).unwrap();
    h.db().run("UPDATE tasks SET status='done' WHERE id=?", &[done.id.as_str().into()]).unwrap();
    h.create_task(&json!({ "projectId": project, "agentId": agent,
        "title": "Queued work", "goal": "Never blocked." })).unwrap();
    d.touched();

    let v = view(&d, &project).unwrap();
    assert_eq!(v.sources.len(), 1, "only the failed task is eligible");
    assert_eq!(v.sources[0]["title"], "Blocked work");
    assert_eq!(v.sources[0]["status"], "failed");

    let mut g = Glass::new();
    let seen = words(&g.draw("sovereign", Some(&mut d), vec![]));
    assert!(seen.contains("Create a petition") && seen.contains("Blocked work"), "{seen}");
    assert!(!seen.contains("Finished work") && !seen.contains("Queued work"),
        "ineligible tasks are not offered: {seen}");
    assert!(seen.contains("separate from the Colony Petition Court simulation"), "{seen}");

    write(&mut g, &mut d, "Title of new petition", "Fund the review");
    write(&mut g, &mut d, "Benefit of new petition", "Name the missing input.");
    write(&mut g, &mut d, "Security of new petition", "Local review only.");
    write(&mut g, &mut d, "Alternatives to new petition", "Leave it blocked.");
    write(&mut g, &mut d, "Acceptance of new petition", "A named missing input.");
    write(&mut g, &mut d, "Rollback of new petition", "Cancel the review task.");
    write(&mut g, &mut d, "Evidence for new petition (one entry per line)", "receipt:panel");
    // Cost left blank: unknown, recorded as null, never as zero.
    g.press("sovereign", &mut d, "Create sovereign petition in this project");
    assert!(g.say.contains("Petition recorded: Fund the review"), "{}", g.say);
    assert!(g.say.contains("cost unknown"), "{}", g.say);
    let v = view(&d, &project).unwrap();
    assert_eq!(v.petitions.len(), 2);
    let made = v.petitions.iter().find(|p| p["title"] == "Fund the review").unwrap();
    assert_eq!(made["costCents"], Value::Null);
    assert_eq!(made["costKnown"], false);
    assert_eq!(made["status"], "pending");
    assert_eq!(made["sourceTaskId"], petition["sourceTaskId"]);
    assert!(made["evidence"].as_array().unwrap().iter().any(|e| e == "receipt:panel"));

    // A second press on the unchanged form returns the same petition.
    g.press("sovereign", &mut d, "Create sovereign petition in this project");
    assert!(g.say.contains("Petition recorded: Fund the review"), "{}", g.say);
    assert_eq!(view(&d, &project).unwrap().petitions.len(), 2, "no twin petition");

    // An ineligible source is refused in the harness's own words, and a
    // known cost is recorded as typed.
    let mut bad = draft(&petition, "panel-ineligible");
    bad.source_task = done.id.clone();
    let refused = create(&mut d, &project, &bad).unwrap_err();
    assert!(refused.0.contains("recorded blocked or failed task"), "{refused:?}");
    assert_eq!(view(&d, &project).unwrap().petitions.len(), 2);
    let mut priced = draft(&petition, "panel-priced");
    priced.title = "Priced review".into();
    priced.cost = "250".into();
    let said = create(&mut d, &project, &priced).unwrap();
    assert!(said.contains("cost 250 cents"), "{said}");
    let v = view(&d, &project).unwrap();
    assert_eq!(v.petitions.len(), 3);
    assert_eq!(v.petitions.iter().find(|p| p["title"] == "Priced review").unwrap()["costCents"], 250);
}

#[test]
fn the_owner_revises_an_open_petition_and_terminal_or_linked_ones_refuse() {
    let (mut d, project, petition) = fixture();
    // Revise the unknown-cost petition to a known zero cost, bound to the
    // revision read; the stale copy is then refused.
    let said = revise(&mut d, &petition, "Review the blocker closely",
        "Name the missing input.", "A named missing input.", "Cancel the review task.", "0").unwrap();
    assert!(said.contains("revision 2"), "{said}");
    let v = view(&d, &project).unwrap();
    assert_eq!(v.petitions[0]["title"], "Review the blocker closely");
    assert_eq!(v.petitions[0]["costCents"], 0);
    let stale = revise(&mut d, &petition, "Again", "b", "a", "r", "0").unwrap_err();
    assert!(stale.0.contains("changed since review"), "{stale:?}");

    // A linked petition cannot be revised, and the panel says so.
    let current = view(&d, &project).unwrap().petitions[0].clone();
    let said = decide(&mut d, &current, "approve-trial", "", "").unwrap();
    assert!(said.contains("One linked review task was queued"), "{said}");
    let linked = view(&d, &project).unwrap().petitions[0].clone();
    let refused = revise(&mut d, &linked, "Too late", "b", "a", "r", "0").unwrap_err();
    assert!(refused.0.contains("already queued its task cannot be revised"), "{refused:?}");
    let mut g = Glass::new();
    let seen = words(&g.draw("sovereign", Some(&mut d), vec![]));
    assert!(seen.contains("already queued its one linked task, so it cannot be revised"), "{seen}");

    // A rejected petition cannot be revised back, and the panel says so.
    let mut priced = draft(&petition, "panel-rejected");
    priced.cost = "0".into();
    create(&mut d, &project, &priced).unwrap();
    let open = view(&d, &project).unwrap().petitions.into_iter()
        .find(|p| p["title"] == "Fund the review").unwrap();
    decide(&mut d, &open, "reject", "", "").unwrap();
    let rejected = view(&d, &project).unwrap().petitions.into_iter()
        .find(|p| p["title"] == "Fund the review").unwrap();
    let refused = revise(&mut d, &rejected, "Back again", "b", "a", "r", "0").unwrap_err();
    assert!(refused.0.contains("cannot be revised back to pending"), "{refused:?}");
    d.touched();
    let seen = words(&g.draw("sovereign", Some(&mut d), vec![]));
    assert!(seen.contains("Rejected. It cannot be decided or revised back"), "{seen}");
}
