//! Sovereign District S1 (partial): the owner's own surface for structured petitions.
//!
//! A petition is a recorded request derived from a blocked or failed task; it grants
//! nothing by itself. The owner creates and revises petitions here from recorded
//! blocked or failed work; only a decision made here, bound to the exact revision and
//! digest on screen, may queue the one bounded low-risk local/scripted review the
//! harness allows in this slice, and every refusal the harness makes is shown as it
//! was given. There is no agent-accessible path to this panel or to the decision
//! function below: it is a native window tool, reached by a door in the Approval
//! Office, and a copy that is only looked at refuses every change (`Desk::may`).
//! This is not the Colony panel's Petition Court, which is simulation and
//! dispatches nothing.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_harness::sovereign::{CATEGORIES, DECISIONS};
use std::collections::HashMap;

fn decision_label(decision: &str) -> &str {
    match decision {
        "approve" => "Approve", "reject" => "Reject", "defer" => "Defer",
        "request-information" => "Request information", "approve-conditions" => "Approve with conditions",
        "delegate-review" => "Delegate review", "schedule-later" => "Schedule later",
        _ => "Approve trial",
    }
}
fn open_status(status: &str) -> bool {
    matches!(status, "pending" | "deferred" | "info-requested" | "delegated" | "scheduled")
}

/// What the panel reads for one harness project: its petitions, its sovereign
/// budget, the governance presets with whether each may dispatch yet, its
/// citizens, and the recorded blocked or failed tasks a new petition may
/// start from. `Desk::project` is the mall storefront, not a harness
/// project, so the panel keeps its own choice and defaults to the first
/// harness project.
pub struct View {
    pub projects: Vec<(String, String)>, pub project: String,
    pub petitions: Vec<Value>, pub budget: Value, pub presets: Value, pub citizens: Vec<Value>,
    pub sources: Vec<Value>,
    names: HashMap<String, String>,
}
pub fn view(d: &Desk, project: &str) -> Res<View> {
    let h = d.harness();
    let projects: Vec<(String, String)> = h.projects()?.iter().map(|p| (p.id.clone(), p.name.clone())).collect();
    let chosen = if projects.iter().any(|p| p.0 == project) { project.to_owned() }
        else { projects.first().map_or_else(String::new, |p| p.0.clone()) };
    let (petitions, budget, citizens, sources) = if chosen.is_empty() { (Vec::new(), Value::Null, Vec::new(), Vec::new()) }
        else { (h.sovereign_petitions(&chosen)?, h.sovereign_budget(&chosen)?, h.sovereign_citizens(&chosen)?,
            h.sovereign_petition_sources(&chosen)?) };
    let names = name_all(petitions.iter().map(|p| (s(p, "id"), s(p, "title"))), &[], |_| vec![]);
    Ok(View { projects, project: chosen, petitions, budget, presets: h.sovereign_presets(), citizens, sources, names })
}

/// One new petition as typed in the create form. `cost` is whole cents as
/// typed, blank for unknown; `evidence` is one entry per line; `key` is the
/// idempotency key generated for this form attempt and kept stable across
/// presses, so pressing Create twice records one petition, not two.
#[derive(Default)]
pub struct Draft {
    pub source_task: String, pub requester: String, pub category: String,
    pub risk: String, pub preset: String, pub title: String, pub benefit: String,
    pub security: String, pub alternatives: String, pub acceptance: String,
    pub rollback: String, pub evidence: String, pub cost: String, pub key: String,
}

/// Cost as typed: blank is unknown and stays null, never zero. Anything that
/// is not a whole number is passed on as typed, so the harness refuses it in
/// its own words.
fn cost_value(cost: &str) -> Value {
    let cost = cost.trim();
    if cost.is_empty() { Value::Null }
    else { cost.parse::<i64>().map(Value::from).unwrap_or_else(|_| cost.into()) }
}

/// Records a petition from a recorded blocked or failed task. It grants and
/// queues nothing; a later decision here is what may queue work. Every
/// harness refusal — an ineligible source task, a missing field, a reused
/// idempotency key naming a different petition — is shown as given.
pub fn create(d: &mut Desk, project: &str, draft: &Draft) -> Res<String> {
    d.may()?;
    let evidence: Vec<&str> = draft.evidence.lines().map(str::trim).filter(|e| !e.is_empty()).collect();
    let p = d.harness().create_sovereign_petition(&json!({
        "projectId": project, "requesterAgentId": draft.requester,
        "sourceTaskId": draft.source_task, "category": draft.category,
        "title": draft.title, "evidence": evidence, "benefit": draft.benefit,
        "security": draft.security, "riskClass": draft.risk,
        "alternatives": draft.alternatives, "acceptance": draft.acceptance,
        "rollback": draft.rollback, "costCents": cost_value(&draft.cost),
        "policyPreset": draft.preset, "idempotencyKey": draft.key,
    }))?;
    Ok(format!("Petition recorded: {} ({} · revision {} · {}). It grants nothing; decide it below. \
        Pressing Create again on this unchanged form returns the same petition, not a second one.",
        s(&p, "title"), s(&p, "status"), n(&p, "revision"),
        match p["costCents"].as_i64() {
            Some(c) => format!("cost {} cents", count(c)),
            None => "cost unknown (recorded as null, never as zero)".into(),
        }))
}

/// Revises the open petition that was read, bound to its exact revision, so
/// a review of older words is refused rather than overwritten. A terminal
/// (rejected or void) or already-linked petition is refused by the harness
/// and the refusal is the sentence shown. Blank cost records unknown (null).
pub fn revise(d: &mut Desk, petition: &Value, title: &str, benefit: &str,
    acceptance: &str, rollback: &str, cost: &str) -> Res<String> {
    d.may()?;
    let p = d.harness().revise_sovereign_petition(s(petition, "id"), &json!({
        "expectedRevision": petition["revision"], "title": title,
        "benefit": benefit, "acceptance": acceptance, "rollback": rollback,
        "costCents": cost_value(cost),
    }))?;
    Ok(format!("Petition revised: {} ({} · revision {}). Earlier reviews of it are now stale.",
        s(&p, "title"), s(&p, "status"), n(&p, "revision")))
}

/// The owner's decision on the exact petition revision and digest that were read.
/// A stale review, an unknown cost, an unverified preset or stale evidence is
/// refused by the harness and the refusal is the sentence shown; nothing is
/// queued and no budget is held on a refusal.
pub fn decide(d: &mut Desk, petition: &Value, decision: &str, note: &str, conditions: &str) -> Res<String> {
    d.may()?;
    let mut input = json!({
        "decision": decision, "expectedRevision": petition["revision"],
        "expectedDigest": petition["digest"], "projectId": petition["projectId"],
    });
    if !note.trim().is_empty() { input["note"] = note.trim().into(); }
    if !conditions.trim().is_empty() { input["conditions"] = conditions.trim().into(); }
    let out = d.harness().decide_sovereign_petition(s(petition, "id"), &input)?;
    let status = s(&out["petition"], "status");
    Ok(if out["alreadyQueued"] == true {
        "That petition already queued its one linked task; no second task was made.".into()
    } else if let Some(linked) = out["linkedTaskId"].as_str() {
        format!("Decision recorded ({status}). One linked review task was queued: {linked}.")
    } else {
        format!("Decision recorded ({status}). Nothing was queued.")
    })
}

/// Sets the project budget that sovereign approvals reserve against, in cents.
/// Lowering it below what is already reserved or spent is refused by the harness.
pub fn set_budget(d: &mut Desk, project: &str, cents: &str) -> Res<String> {
    d.may()?;
    let limit: i64 = cents.trim().parse().map_err(|_| liminal_base::Fail::new("Enter the budget limit as a whole number of cents."))?;
    let budget = d.harness().set_sovereign_budget(project, limit)?;
    Ok(format!("Sovereign budget limit is now {} cents; {} cents available.",
        count(n(&budget, "limitCents")), count(n(&budget, "availableCents"))))
}

fn cost_words(p: &Value) -> String {
    match p["costCents"].as_i64() {
        Some(c) => format!("Cost: {} cents.", count(c)),
        None => "Cost: unknown (recorded as null, never as zero), so an approval cannot queue work until a known cost is recorded.".into(),
    }
}
fn budget_words(b: &Value) -> String {
    if b.is_null() || b["limitCents"].is_null() {
        "No sovereign budget limit is set for this project, so a paid approval cannot reserve anything.".into()
    } else {
        format!("Limit {} cents · reserved {} · spent {} · available {}.",
            count(n(b, "limitCents")), count(n(b, "reservedCents")),
            count(n(b, "spentCents")), count(n(b, "availableCents")))
    }
}

/// One citizen as recorded: identity and provider, this project's workload and
/// petitions, and what is not recorded, said as unknown rather than filled in.
/// Read-only: looking at a citizen grants and dispatches nothing.
fn citizen_words(c: &Value) -> String {
    let provider = &c["provider"];
    let kind = if provider["scripted"] == true { "scripted (not AI)".to_owned() }
        else { s(provider, "label").to_owned() };
    let department = if c["department"].is_null() { "no department recorded".to_owned() }
        else { format!("department {}", s(&c["department"], "name")) };
    let by_status = c["workload"]["byStatus"].as_object().map_or_else(String::new, |m| m.iter()
        .map(|(status, count)| format!("{status} {}", count.as_i64().unwrap_or(0))).collect::<Vec<_>>().join(", "));
    let unknown = list(c, "unknownFields").iter().map(word).collect::<Vec<_>>().join(", ");
    format!("{} · {} · {} · state {} · {} task(s) in this project{} · {} petition(s) · unknown: {}",
        s(c, "profession"), kind, department, s(c, "status"),
        n(&c["workload"], "total"),
        if by_status.is_empty() { String::new() } else { format!(" ({by_status})") },
        n(&c["petitions"], "total"), unknown)
}

#[derive(Default)]
pub struct Sovereign {
    kept: Kept<View>, project: String, forms: HashMap<String, Form>, budget: Form,
    /// The create form and its idempotency key, stable for one form attempt:
    /// a second press on the unchanged form returns the same petition.
    create_form: Form, create_key: String,
}
impl Tool for Sovereign {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        ui.label("Petitions from blocked or failed work, for your decision only. A petition grants nothing; approving queues at most one bounded low-risk local or scripted (not AI) review, bound to the revision you read.");
        quiet(ui, "No agent can open this panel or decide a petition. This is separate from the Colony Petition Court, which is simulation and dispatches nothing.");
        let Self { kept, project, forms, budget, create_form, create_key } = self;
        let v = match kept.get(c.desk.stamp, || view(c.desk, project)) {
            Ok(v) => v, Err(e) => { ui.label(format!("The petitions could not be read. {e}")); return; }
        };
        if v.projects.is_empty() {
            quiet(ui, "There is no project yet, so there can be no petition. Create a project in Command Mode first.");
            ui.horizontal_wrapped(|ui| { c.door(ui, "Open Command Mode", "command"); c.door(ui, "Open the Approval Office", "approvals"); });
            return;
        }
        if let Some(x) = pick(ui, true, "Petitions of project", &v.projects, &v.project) {
            // A form attempt belongs to one project; another project starts fresh.
            *project = x; kept.forget(); create_form.clear(); create_key.clear(); return;
        }
        heading(ui, "Sovereign budget for this project");
        ui.label(budget_words(&v.budget));
        let amount = budget.line(ui, can, "Budget limit in cents", 12, "", "for example 500");
        if button(ui, can, "Set budget limit", "Set sovereign budget limit for this project") {
            let chosen = v.project.clone();
            if c.act(|d| set_budget(d, &chosen, &amount)) { budget.clear(); }
        }
        quiet(ui, "Governance presets: ".to_owned() + &v.presets.as_array().map_or(&[][..], Vec::as_slice).iter()
            .map(|p| format!("{} ({})", s(p, "name"), if p["dispatchVerified"] == true { "may dispatch" } else { "refuses dispatch until its enforcement is verified" }))
            .collect::<Vec<_>>().join(" · "));
        heading(ui, "Create a petition");
        quiet(ui, "A petition starts from a recorded blocked or failed task in this project and names the agent requesting it. Creating one grants and queues nothing; only your decision below may queue the one bounded review. This is the real Sovereign District, separate from the Colony Petition Court simulation, which dispatches nothing.");
        if v.sources.is_empty() {
            quiet(ui, "No recorded blocked or failed task in this project is eligible, so no petition can be created here yet. A task that finished, was cancelled or resumed is not offered.");
        } else if v.citizens.is_empty() {
            quiet(ui, "No agent is on staff, so no agent can be named as requesting a petition.");
        } else {
            if create_key.is_empty() { *create_key = format!("panel-{}", liminal_base::ids::uuid()); }
            let source_options: Vec<(String, String)> = v.sources.iter().map(|t| (s(t, "id").into(), format!(
                "{} ({}) — {}{}", s(t, "title"), short(s(t, "id")), s(t, "status"),
                match t["latestAgentState"]["state"].as_str() {
                    Some(state) => format!(" · latest recorded agent state {state}"),
                    None => String::new(),
                }))).collect();
            let requester_options: Vec<(String, String)> = v.citizens.iter().map(|a| (s(a, "id").into(), format!(
                "{} ({}){}", s(a, "name"), s(a, "profession"),
                if a["provider"]["scripted"] == true { " · scripted (not AI)" } else { "" }))).collect();
            let category_options = options(CATEGORIES.iter().map(|c| (*c, *c)));
            let risk_options = options([("low", "low"), ("medium", "medium"), ("high", "high"), ("critical", "critical")]);
            let preset_options: Vec<(String, String)> = v.presets.as_array().map_or(&[][..], Vec::as_slice).iter()
                .map(|p| (s(p, "id").into(), format!("{} ({})", s(p, "name"),
                    if p["dispatchVerified"] == true { "may dispatch" } else { "refuses dispatch until its enforcement is verified" }))).collect();
            let draft = Draft {
                source_task: create_form.pick(ui, can, "Blocked or failed task for new petition", &source_options, ""),
                requester: create_form.pick(ui, can, "Requester agent for new petition", &requester_options, ""),
                category: create_form.pick(ui, can, "Category for new petition", &category_options, "research"),
                risk: create_form.pick(ui, can, "Risk for new petition", &risk_options, "low"),
                preset: create_form.pick(ui, can, "Preset for new petition", &preset_options, "manual"),
                title: create_form.line(ui, can, "Title of new petition", 120, "", "what is being asked for"),
                benefit: create_form.area(ui, can, "Benefit of new petition", 1000, "", "what it would make possible"),
                security: create_form.area(ui, can, "Security of new petition", 1000, "", "how it stays bounded and safe"),
                alternatives: create_form.area(ui, can, "Alternatives to new petition", 1000, "", "what else was considered"),
                acceptance: create_form.area(ui, can, "Acceptance of new petition", 1000, "", "how you will tell it worked"),
                rollback: create_form.area(ui, can, "Rollback of new petition", 1000, "", "how it is undone"),
                evidence: create_form.area(ui, can, "Evidence for new petition (one entry per line)", 1700, "", "for example receipt:1"),
                cost: create_form.line(ui, can, "Cost of new petition in cents (blank = unknown)", 12, "", "blank records unknown, never zero"),
                key: create_key.clone(),
            };
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, can, "Create petition", "Create sovereign petition in this project") {
                    let chosen = v.project.clone();
                    // The form and its key stay as they are on success, so a
                    // second press returns the same petition instead of a twin.
                    c.act(|d| create(d, &chosen, &draft));
                }
                if button(ui, can, "Start a new petition form", "Start a new sovereign petition form") {
                    create_form.clear(); create_key.clear();
                }
            });
            quiet(ui, "After creating, use Start a new petition form before asking for something different; changing this form and pressing Create again is refused, because its key already names the petition it made.");
        }
        heading(ui, &format!("Citizens ({})", v.citizens.len()));
        quiet(ui, "Each citizen is projected from recorded work in this project only. Unknown fields are shown as unknown, never as zero, and looking grants and dispatches nothing.");
        if v.citizens.is_empty() { quiet(ui, "No agent is on staff, so this project has no citizens."); }
        for c in &v.citizens {
            card(ui, |ui| {
                ui.strong(s(c, "name"));
                ui.label(citizen_words(c));
            });
        }
        heading(ui, &format!("Petitions ({})", v.petitions.len()));
        if v.petitions.is_empty() { quiet(ui, "No petition has been recorded for this project."); }
        for p in &v.petitions {
            let (id, name) = (s(p, "id"), v.names[s(p, "id")].clone());
            card(ui, |ui| {
                ui.strong(&name);
                quiet(ui, format!("{} · category {} · risk {} · preset {} · revision {}",
                    s(p, "status"), s(p, "category"), s(p, "riskClass"), s(p, "policyPreset"), n(p, "revision")));
                ui.label(cost_words(p));
                ui.label(format!("Benefit: {}", s(p, "benefit")));
                ui.strong("Evidence");
                for e in list(p, "evidence") { ui.label(format!("· {}", word(e))); }
                if !list(p, "dependencies").is_empty() {
                    ui.label(format!("Dependencies: {}", list(p, "dependencies").iter().map(word).collect::<Vec<_>>().join("; ")));
                }
                ui.label(format!("Security: {}", s(p, "security")));
                ui.label(format!("Alternatives: {}", s(p, "alternatives")));
                ui.label(format!("Acceptance: {}", s(p, "acceptance")));
                ui.label(format!("Rollback: {}", s(p, "rollback")));
                quiet(ui, format!("From task {} · requested by agent {}", s(p, "sourceTaskId"), s(p, "requesterAgentId")));
                if let Some(linked) = p["linkedTaskId"].as_str() {
                    ui.label(format!("Its one linked task is already queued: {linked}."));
                }
                if open_status(s(p, "status")) && p["linkedTaskId"].is_null() {
                    let f = forms.entry(id.to_owned()).or_default();
                    quiet(ui, format!("Revise this petition (revision {}). Revising returns it to pending and makes earlier reviews stale.", n(p, "revision")));
                    let rtitle = f.line(ui, can, &format!("Revise title of {name}"), 120, s(p, "title"), "");
                    let rbenefit = f.area(ui, can, &format!("Revise benefit of {name}"), 1000, s(p, "benefit"), "");
                    let racceptance = f.area(ui, can, &format!("Revise acceptance of {name}"), 1000, s(p, "acceptance"), "");
                    let rrollback = f.area(ui, can, &format!("Revise rollback of {name}"), 1000, s(p, "rollback"), "");
                    let rcost_was = p["costCents"].as_i64().map_or_else(String::new, |c| c.to_string());
                    let rcost = f.line(ui, can, &format!("Revise cost in cents of {name} (blank = unknown)"), 12, &rcost_was, "blank records unknown, never zero");
                    if button(ui, can, "Revise petition", &format!("Revise petition {name}")) {
                        let petition = p.clone();
                        if c.act(|d| revise(d, &petition, &rtitle, &rbenefit, &racceptance, &rrollback, &rcost)) { f.clear(); }
                    }
                    let note = f.line(ui, can, &format!("Note for {name}"), 1000, "", "optional");
                    let conditions = f.line(ui, can, &format!("Conditions for {name}"), 1000, "", "required to approve with conditions");
                    ui.horizontal_wrapped(|ui| {
                        for decision in DECISIONS {
                            let label = decision_label(decision);
                            let heard = format!("{label} petition {name}");
                            let pressed = if matches!(*decision, "approve" | "approve-trial") {
                                main_button(ui, can, label, &heard)
                            } else { button(ui, can, label, &heard) };
                            if pressed {
                                let (petition, note, conditions) = (p.clone(), note.clone(), conditions.clone());
                                if c.act(|d| decide(d, &petition, decision, &note, &conditions)) { f.clear(); }
                            }
                        }
                    });
                } else {
                    quiet(ui, match s(p, "status") {
                        "rejected" => "Rejected. It cannot be decided or revised back; a new petition must come from current records.",
                        "void" => "Void (for example after a restore). It cannot be decided, revised or dispatched; a new petition must come from current records.",
                        _ if !p["linkedTaskId"].is_null() => "It already queued its one linked task, so it cannot be revised or decided again.",
                        _ => "No further decision or revision is open on this petition.",
                    });
                }
            });
        }
        ui.horizontal_wrapped(|ui| { c.door(ui, "Open the Approval Office", "approvals"); c.door(ui, "Open Command Mode", "command"); });
    }
}
