//! HR Department: sub-agents, their professional classes and their staff files. A title, a rank and a
//! class are names on a file; only the autonomy controls change how far an agent may go. Counterpart of
//! `src/ui/hr-panel.mjs`, `hr-hiring.mjs`, `personnel-file.mjs` and `professional-class.mjs`.
use super::command::demo;
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{clock, json, Res, Value};
use liminal_harness::autonomy::LEVELS;
use liminal_harness::avatar::PROFESSIONS;
use liminal_harness::index::Agent;
use liminal_harness::personnel::RANKS;
use liminal_station::sprites::{self, Avatar};
use std::collections::HashMap;

/// Templates only fill the application. Nothing happens before Hire is pressed.
const PRESETS: [(&str, &str, &str, &str); 9] = [
    ("developer", "Developer", "Engineer", "software-engineer"), ("researcher", "Researcher", "Oracle", "researcher"), ("marketing", "Marketing", "Oracle", "creative-designer"),
    ("designer", "Designer", "Architect", "creative-designer"), ("sales", "Sales representative", "Oracle", "executive-coordinator"), ("accounting", "Accountant", "Archivist", "financial-analyst"),
    ("manager", "Project manager", "Architect", "project-manager"), ("security", "Security analyst", "Sentinel", "security-analyst"), ("assistant", "Executive assistant", "Archivist", "executive-coordinator"),
];
const RATE: [(&str, &str); 3] = [("commended", "Commend"), ("noted", "Note for"), ("corrected", "Correct")];

pub fn hire(d: &mut Desk, lead: &str, name: &str, profession: &str, class: &str) -> Res<String> {
    d.may()?;
    let a = d.harness().hire(&json!({ "leadId": lead, "name": name.trim(), "profession": profession, "classId": maybe(class) }), |p| Ok(if p["kind"] == "scripted" { demo() } else { p.clone() }))?;
    Ok(format!("{} hired. They are available in Command Mode.", a.name))
}
pub fn review_firing(d: &Desk, agent: &str) -> Res<Value> { d.may()?; d.harness().dismissal(&agent.into()) }
pub fn fire(d: &mut Desk, review: &Value) -> Res<String> { d.may()?; Ok(format!("{} left the staff. Completed work and usage are still on file.", s(&d.harness().dismiss(review)?, "name"))) }
pub fn rehire(d: &mut Desk, agent: &str, version: i64) -> Res<String> { d.may()?; Ok(format!("{} rehired. No previous work restarted.", d.harness().rehire(&agent.into(), &version.into())?.name)) }
pub fn set_class(d: &mut Desk, agent: &str, class: &str, revision: &Value) -> Res<String> {
    d.may()?;
    d.harness().assign_class(&json!({ "agentId": agent, "classId": maybe(class), "expectedRevision": revision }))?;
    Ok(format!("{}’s professional class saved. No work started.", d.harness().agent(agent)?.name))
}
pub fn title(d: &mut Desk, agent: &str, title: &str, revision: &Value) -> Res<String> { d.may()?; d.harness().set_job_title(agent, &title.into(), revision)?; Ok("Title saved.".into()) }
pub fn rank(d: &mut Desk, agent: &str, to: i64, revision: &Value) -> Res<String> { d.may()?; let f = d.harness().set_rank(agent, &to.into(), revision)?; Ok(format!("{} is now {}. Nothing else changed.", s(&f, "name"), s(&f["rank"], "name"))) }
pub fn level(d: &mut Desk, agent: &str, to: i64, revision: &Value) -> Res<String> { d.may()?; let l = d.harness().set_autonomy(agent, &to.into(), revision)?; Ok(format!("{} is at autonomy level {}: {}.", d.harness().agent(agent)?.name, l.level, l.name)) }
pub fn suspend(d: &mut Desk, agent: &str, revision: &Value, on: bool) -> Res<String> {
    d.may()?;
    let l = d.harness().suspend(agent, revision, on)?;
    Ok(format!("{}{}", d.harness().agent(agent)?.name, if l.suspended_at.is_some() { " is suspended. Finished work stays on file." } else { " is reinstated." }))
}
pub fn review(d: &mut Desk, agent: &str, rating: &str, note: &str, task: &str) -> Res<String> {
    d.may()?;
    Ok(format!("Review saved on {}'s file.", s(&d.harness().review_agent(agent, &json!({ "rating": rating, "note": note, "taskId": maybe(task) }))?, "name")))
}

/// A stored task title is data: characters that cannot be seen are written out, so they cannot pose
/// as another title or turn the order of the words after it.
pub fn seen(t: &str) -> String {
    t.chars().map(|c| {
        let hidden = c.is_control() || matches!(c as u32, 0xAD | 0x34F | 0x61C | 0x115F..=0x1160 | 0x17B4..=0x17B5 | 0x180B..=0x180F | 0x200B..=0x200F | 0x2028..=0x202E | 0x2060..=0x206F | 0x3164 | 0xFE00..=0xFE0F | 0xFEFF | 0xFFA0 | 0xFFF0..=0xFFF8 | 0x1BCA0..=0x1BCA3 | 0x1D173..=0x1D17A | 0xE0000..=0xE0FFF);
        if hidden { format!("\\u{{{:x}}}", c as u32) } else { c.to_string() }
    }).collect()
}
struct View { agents: Vec<Agent>, former: Vec<Value>, usage: Value, classes: Value, files: Value }
fn view(d: &Desk) -> Res<View> { let h = d.harness(); Ok(View { agents: h.agents()?, former: h.former_agents()?, usage: h.usage()?["agents"].clone(), classes: h.classes()?, files: h.personnel_files()? }) }

#[derive(Default)]
pub struct Hr { kept: Kept<View>, form: Form, files: HashMap<String, Form>, firing: Option<Value> }

fn classes(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, f: &mut Form, id: &str, name: &str, active: bool) {
    let can = c.can();
    let catalog = list(&v.classes, "catalog");
    let saved = list(&v.classes, "members").iter().find(|m| m["agentId"] == id).unwrap_or(&Value::Null);
    let find = |x: &str| catalog.iter().find(|k| k["id"] == x);
    let chosen = find(s(saved, "classId"));
    ui.strong(format!("Professional class: {}", chosen.map_or("Not selected", |k| s(k, "name"))));
    quiet(ui, "Descriptive class only. Existing profession, provider, permissions and work are unchanged.");
    if saved.is_null() || saved["invalid"] == true { quiet(ui, "Saved class record is unavailable or invalid; no recommendation can be prepared."); return; }
    let mut now = s(saved, "classId").to_owned();
    if active {
        let mut all = options([("", "No class selected")]);
        all.extend(options(catalog.iter().map(|k| (s(k, "id"), s(k, "name")))));
        now = f.pick(ui, can, &format!("Professional class for {name}"), &all, s(saved, "classId"));
    }
    let same = now == s(saved, "classId");
    match find(&now) {
        Some(k) => { ui.label(format!("{}: {}", s(k, "title"), s(k, "goal"))); quiet(ui, "Suggested task only. Review and queue explicitly in Command Mode. No skill or experience is awarded by this selection."); }
        None => quiet(ui, "No class selected. Existing custom or plugin profession stays as it is."),
    }
    if !active { return; }
    ui.horizontal_wrapped(|ui| {
        if button(ui, can && !same, "Save class", &format!("Save class for {name}")) && c.act(|d| set_class(d, id, &now, &saved["revision"])) { f.clear(); }
        if button(ui, can && same && chosen.is_some(), "Prepare class task", &format!("Prepare class task for {name}")) { if let Some(k) = chosen { c.send("command", json!({ "agent": id, "title": k["title"], "goal": k["goal"] })); } }
    });
    quiet(ui, "Prepare class task replaces the current task draft, not any queued task.");
}
fn file(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, form: &mut Form, id: &str, name: &str, active: bool) {
    let can = c.can();
    let f = &v.files[id];
    if f.is_null() { return; }
    let (auto, xp, k) = (&f["autonomy"], &f["xp"], &f["xp"]["count"]);
    let held = auto["suspended"] == true;
    fold(ui, ("file", id), format!("Personnel file · {} · {} experience · level {}{} · {name}", s(&f["rank"], "name"), n(xp, "total"), n(auto, "level"), if held { " · suspended" } else { "" }), false, |ui| {
        ui.label(format!("Autonomy level {}: {}. {}{}", n(auto, "level"), s(auto, "name"), s(auto, "allows"), if held { " Suspended: no new task is given and none queued is started." } else { "" }));
        ui.label(format!("{} · {}", Some(s(f, "title")).filter(|t| !t.is_empty()).unwrap_or("No job title"), s(&f["rank"], "name")));
        quiet(ui, format!("Experience {} from verified work: {} task(s), {} delegated task(s), {} approved write(s), {} passed check(s), {} commendation(s).", n(xp, "total"), n(k, "tasks"), n(k, "subtasks"), n(k, "approvedWrites"), n(k, "passedChecks"), n(k, "commendations")));
        if n(xp, "scriptedTasks") > 0 { quiet(ui, format!("{} scripted (not AI) task(s) earn no experience.", n(xp, "scriptedTasks"))); }
        let next = &f["next"];
        quiet(ui, if next.is_null() { format!("This supports {}, the top of the ladder.", s(&f["eligible"], "name")) } else { format!("This supports {}. {} needs {} more.", s(&f["eligible"], "name"), s(next, "name"), n(next, "short")) });
        quiet(ui, "A title and a rank are names on this file. They change no tool, approval, budget or permission.");
        let line = |ui: &mut Ui, r: &Value| quiet(ui, format!("{} · {}{}{}", clock::iso(n(r, "at")).get(..10).unwrap_or(""), s(r, "rating"), if s(r, "note").is_empty() { String::new() } else { format!(" · {}", s(r, "note")) },
            if !r["task"].is_null() { format!(" · Task: {} ({} now) · {}", seen(s(&r["task"], "title")), s(&r["task"], "status"), s(r, "taskId")) } else if !r["taskId"].is_null() { " · Linked task unavailable".into() } else { " · General review".into() }));
        let reviews = list(f, "reviews");
        for r in reviews.iter().take(5) { line(ui, r); }
        if reviews.len() > 5 { fold(ui, ("reviews", id), format!("Earlier reviews for {name} ({})", reviews.len() - 5), false, |ui| for r in &reviews[5..] { line(ui, r); }); }
        if !active { return; }
        let rev = &f["revision"];
        let to = form.line(ui, can, &format!("Job title for {name}"), 60, s(f, "title"), "");
        let label = format!("Save title for {name}");
        if button(ui, can, &label, &label) && c.act(|d| title(d, id, &to, rev)) { form.clear(); }
        let at = n(&f["rank"], "index");
        ui.horizontal_wrapped(|ui| {
            if let Some(up) = RANKS.get(at as usize + 1) { let label = format!("Promote {name} to {}", up.0); if button(ui, can && n(&f["eligible"], "index") > at, &label, &label) { c.act(|d| rank(d, id, at + 1, rev)); } }
            if at > 0 { let label = format!("Move {name} down to {}", RANKS[at as usize - 1].0); if button(ui, can, &label, &label) { c.act(|d| rank(d, id, at - 1, rev)); } }
        });
        let to = form.pick(ui, can, &format!("Autonomy level for {name}"), &options(LEVELS.iter().enumerate().map(|(i, l)| (i.to_string(), format!("{i} · {}", l.0)))), &n(auto, "level").to_string());
        ui.horizontal_wrapped(|ui| {
            let label = format!("Set level for {name}");
            if button(ui, can, &label, &label) && c.act(|d| level(d, id, to.parse().unwrap_or(-1), rev)) { form.clear(); }
            let label = format!("{} {name}", if held { "Reinstate" } else { "Suspend" });
            if button(ui, can, &label, &label) { c.act(|d| suspend(d, id, rev, !held)); }
        });
        let mut tasks = options([("", "General review (no task)")]);
        tasks.extend(options(list(f, "reviewTasks").iter().map(|t| (s(t, "id"), format!("{} · {} · {}", seen(s(t, "title")), s(t, "status"), s(t, "id"))))));
        let task = form.pick(ui, can, &format!("Review task for {name}"), &tasks, "");
        quiet(ui, "Choose a task from this employee’s latest 50 finished tasks, or leave it as a general review.");
        let note = form.line(ui, can, &format!("Review note for {name}"), 1000, "", "What you saw in their work");
        ui.horizontal_wrapped(|ui| for (rating, word) in RATE { let label = format!("{word} {name}"); if button(ui, can, &label, &label) && c.act(|d| review(d, id, rating, &note, &task)) { form.clear(); } });
    });
}
fn application(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, leads: &[&Agent], f: &mut Form) {
    let can = c.can();
    let open = |id: &str| n(&v.usage[id], "open");
    let team = |lead: &str| v.agents.iter().filter(|a| a.lead_id.as_deref() == Some(lead)).fold((0, 0), |t, a| (t.0 + 1, t.1 + open(&a.id)));
    let mut presets = options([("", "Custom application")]);
    presets.extend(options(PRESETS.map(|p| (p.0, p.1))));
    let before = f.get("Role template", "");
    let preset = f.pick(ui, can, "Role template", &presets, "");
    if let Some(p) = PRESETS.iter().find(|p| p.0 == preset && preset != before) { f.set("Specialty", p.2); f.set("Professional class", p.3); }
    quiet(ui, "Templates fill existing profession and descriptive class fields; review or edit either. The class is not a permission or a task.");
    let lead = f.pick(ui, can, "Reports to", &options(leads.iter().map(|a| (&a.id, format!("{} · {} · {} team open", a.name, a.provider_label, open(&a.id) + team(&a.id).1)))), &leads[0].id);
    let (staff, theirs) = team(&lead);
    ui.label(format!("Recorded open tasks: {} for lead; {theirs} for {staff} active direct report(s).", open(&lead)));
    quiet(ui, "Open task counts are a roster snapshot, not agent capacity or a recommendation. The owner chooses the lead.");
    let name = f.line(ui, can, "Sub-agent name", 40, "", "e.g. Ren");
    let (job0, class0) = (f.get("Specialty", ""), f.get("Professional class", ""));
    let job = f.pick(ui, can, "Specialty", &options(PROFESSIONS.iter().map(|p| (p.0, format!("{} · {}", p.0, p.1)))), "Engineer");
    let catalog = list(&v.classes, "catalog");
    let mut all = options([("", "No class selected")]);
    all.extend(options(catalog.iter().map(|k| (s(k, "id"), s(k, "name")))));
    let class = f.pick(ui, can, "Professional class", &all, "");
    if (!job0.is_empty() && job != job0) || (!preset.is_empty() && class != class0) { f.set("Role template", ""); }
    ui.label(catalog.iter().find(|k| k["id"] == class.as_str()).map_or("No professional class selected.".into(), |k| format!("{}: {} — {}", s(k, "name"), s(k, "title"), s(k, "goal"))));
    quiet(ui, "Uses the lead’s model. No private memories, approvals or department access transfer. Hiring starts no work.");
    if leads.iter().any(|a| a.id == lead && a.scripted) { quiet(ui, "This lead runs the scripted demo (not AI), so the new sub-agent does too."); }
    if main_button(ui, can && !name.trim().is_empty(), "Hire sub-agent", "Hire sub-agent") && c.act(|d| hire(d, &lead, &name, &job, &class)) { f.clear(); }
}
/// What a firing would end, read before it is confirmed.
fn warning(ui: &mut Ui, c: &mut Ctx<'_>, r: &Value) -> bool {
    let (can, name, mut close) = (c.can(), s(r, "name"), false);
    card(ui, |ui| {
        ui.strong(format!("Fire {name}?"));
        ui.label("Firing removes this sub-agent from the roster. Completed actions cannot be undone.");
        let (tasks, runs, flows) = (list(r, "tasks"), list(r, "runs"), list(r, "workflows"));
        if !tasks.is_empty() { ui.label("Cancel these tasks and notify any waiting caller"); for t in tasks { ui.label(format!("• {} · {}{}", s(t, "owner"), s(t, "title"), if t["approval"].is_null() { "" } else { " · void pending approval" })); } }
        let all = |l: &[Value]| l.iter().map(|x| s(x, "name")).collect::<Vec<_>>().join(", ");
        if !runs.is_empty() { ui.label(format!("Stop these workflow runs, including parallel work — {}", all(runs))); }
        if !flows.is_empty() { ui.label(format!("Switch off these workflows until you enable them again — {}", all(flows))); }
        if !runs.is_empty() || !flows.is_empty() { ui.label("The native edition cannot stop workflows yet, so it will refuse this firing."); }
        quiet(ui, "Keep the staff file, completed work and token history.");
        ui.horizontal_wrapped(|ui| {
            let keep = format!("Keep {name}");
            if button(ui, true, &keep, &keep) { close = true; }
            if button(ui, can, "Confirm firing", &format!("Confirm firing {name}")) && c.act(|d| fire(d, r)) { close = true; }
        });
    });
    close
}
impl Tool for Hr {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || view(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The staff files could not be read. {e}")); return; } };
        let leads: Vec<&Agent> = v.agents.iter().filter(|a| a.lead_id.is_none()).collect();
        let staff: Vec<&Agent> = v.agents.iter().filter(|a| a.lead_id.is_some()).collect();
        ui.horizontal(|ui| {
            portrait(ui, &sprites::avatar(&Avatar { hair: "bun".into(), hair_color: "#7d3d36".into(), accessory: "glasses".into(), outfit: "#e2b05e".into(), body: String::new(), skin: String::new() }));
            ui.vertical(|ui| { ui.strong("PERSONNEL  /  07"); ui.label(format!("{} on staff · {} former", staff.len(), v.former.len())); });
        });
        quiet(ui, "Hire a sub-agent here. Any agent in this world can delegate work to them by name.");
        if leads.is_empty() {
            card(ui, |ui| { heading(ui, "Choose a lead first"); ui.label("Create an agent or starter crew in Command Mode, then return here to hire sub-agents."); c.door(ui, "Set up a lead", "command"); });
            return;
        }
        fold(ui, "hire", "Hire a sub-agent", staff.is_empty(), |ui| application(ui, c, v, &leads, &mut self.form));
        heading(ui, "Lead professional classes");
        for a in &leads { card(ui, |ui| {
            ui.strong(format!("{} · {}", a.name, a.profession));
            classes(ui, c, v, self.files.entry(format!("class {}", a.id)).or_default(), &a.id, &a.name, true);
            file(ui, c, v, self.files.entry(a.id.clone()).or_default(), &a.id, &a.name, true);
        }); }
        let lead = |id: &str| leads.iter().find(|l| l.id == id).map_or("unknown lead", |l| l.name.as_str());
        let figures = |id: &str| { let u = &v.usage[id]; format!("{} open · {} done · {} recorded tokens{}", n(u, "open"), n(u, "done"), count(n(u, "tokensIn") + n(u, "tokensOut")), if u["estimated"] == true { " (estimated)" } else { "" }) };
        heading(ui, &format!("On staff · {}", staff.len()));
        if staff.is_empty() { quiet(ui, "No sub-agents hired yet. Lead agents are managed in Command Mode."); }
        let mut close = false;
        for a in &staff { card(ui, |ui| {
            ui.horizontal(|ui| { portrait(ui, &sprites::avatar(&look(&a.avatar))); ui.vertical(|ui| {
                ui.strong(format!("{} · {}", a.name, a.profession));
                ui.label(format!("Reports to {} · {}", lead(a.lead_id.as_deref().unwrap_or("")), a.provider_label));
                quiet(ui, format!("{} · {}", a.state, figures(&a.id)));
            }); });
            classes(ui, c, v, self.files.entry(format!("class {}", a.id)).or_default(), &a.id, &a.name, true);
            file(ui, c, v, self.files.entry(a.id.clone()).or_default(), &a.id, &a.name, true);
            if let Some(r) = self.firing.as_ref().filter(|r| r["id"] == a.id.as_str()) { close |= warning(ui, c, r); return; }
            ui.horizontal_wrapped(|ui| {
                if button(ui, true, "Assign task", &format!("Assign task to {}", a.name)) { c.send("command", json!({ "agent": a.id })); }
                let label = format!("Fire {}", a.name);
                if button(ui, can, &label, &label) { match review_firing(c.desk, &a.id) { Ok(r) => self.firing = Some(r), Err(e) => *c.say = e.0 } }
            });
        }); }
        if close { self.firing = None; }
        if !v.former.is_empty() {
            heading(ui, &format!("Former staff · {}", v.former.len()));
            for a in &v.former { card(ui, |ui| {
                let (id, name) = (s(a, "id"), s(a, "name"));
                ui.horizontal(|ui| { portrait(ui, &sprites::avatar(&look(&a["avatar"]))); ui.vertical(|ui| {
                    ui.strong(format!("{name} · {}", s(a, "profession")));
                    ui.label(format!("Worked with {} · {}", lead(s(a, "leadId")), s(a, "providerLabel")));
                    quiet(ui, figures(id));
                }); });
                let f = self.files.entry(id.into()).or_default();
                classes(ui, c, v, f, id, name, false);
                file(ui, c, v, f, id, name, false);
                let label = format!("Rehire {name}");
                if button(ui, can, &label, &label) { c.act(|d| rehire(d, id, n(a, "employmentVersion"))); }
            }); }
        }
        ui.horizontal_wrapped(|ui| for (label, id) in [("Command Mode", "command"), ("Training Academy", "academy"), ("Automation Plant", "automation")] { c.door(ui, label, id); });
    }
}
