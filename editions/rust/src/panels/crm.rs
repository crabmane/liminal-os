//! Sales Floor: the organization's own record of the people and companies it deals with, kept on this
//! computer. Nothing here sends anything to a contact. Counterpart of `src/ui/crm-panel.mjs`.
use super::parts::*;
use super::shared::{self, robot};
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_harness::crm::{decode_csv, CONSENTS, LOGS, STAGES};
use liminal_harness::index::Agent;
use std::collections::HashMap;

const FILE: u64 = 256 * 1024;
fn stage(x: &str) -> &str { match x { "lead" => "Lead", "contacted" => "Contacted", "qualified" => "Qualified", "proposal" => "Proposal", "won" => "Won", "lost" => "Lost", x => x } }
fn consent(x: &str) -> &str { if x == "unknown" { "not recorded" } else { x } }
fn entry(x: &str) -> &str { match x { "note" => "Note", "call" => "Call", "meeting" => "Meeting", "message" => "Message (said outside the app)", "stage" => "Stage", "consent" => "Consent", "draft" => "Draft", x => x } }
pub fn tags(t: &str) -> Vec<String> { t.split([',', ';']).map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()).collect() }
/// A follow-up day; none when nothing is typed. What is not a day is passed on, and refused.
fn follow(t: &str) -> Value { if t.trim().is_empty() { Value::Null } else { date(t).map_or_else(|| t.into(), Value::from) } }

pub fn add(d: &mut Desk, x: &Value) -> Res<(String, String)> { d.may()?; let y = d.harness().add_contact(x)?; Ok((s(&y, "id").into(), format!("Added {}.", s(&y, "name")))) }
pub fn change(d: &mut Desk, id: &str, x: &Value, rev: &Value) -> Res<String> { d.may()?; let y = d.harness().update_contact(&id.into(), x, rev)?; Ok(if y["revision"] == *rev { "Nothing changed.".into() } else { format!("Saved {}.", s(&y, "name")) }) }
pub fn shift(d: &mut Desk, id: &str, to: &str, rev: &Value) -> Res<String> { d.may()?; let y = d.harness().move_contact(&id.into(), &to.into(), rev)?; Ok(format!("{} is now {}.", s(&y, "name"), stage(s(&y, "stage")).to_lowercase())) }
pub fn agree(d: &mut Desk, id: &str, to: &str, note: &str, rev: &Value) -> Res<String> { d.may()?; let y = d.harness().set_contact_consent(&id.into(), &json!({ "state": to, "note": note }), rev)?; Ok(format!("Consent recorded as {}. Nothing was sent.", consent(s(&y, "consent")))) }
pub fn log(d: &mut Desk, id: &str, kind: &str, body: &str) -> Res<String> { d.may()?; d.harness().log_contact(&id.into(), &json!({ "kind": kind, "body": body }))?; Ok("Entry added. Nothing was sent.".into()) }
pub fn away(d: &mut Desk, id: &str, rev: &Value, on: bool) -> Res<String> { d.may()?; d.harness().archive_contact(&id.into(), rev, on)?; Ok(if on { "Put away. Nothing was deleted." } else { "Back in use." }.into()) }
pub fn remove(d: &mut Desk, id: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let r = d.harness().remove_contact(&id.into(), rev)?;
    let (cut, kept) = (list(&r, "cancelled").len() as i64, list(&r, "tasks").len() as i64);
    Ok(format!("Deleted.{}{}", if cut > 0 { format!(" {} cancelled.", plural(cut, "task for it that had not ended was", "tasks for it that had not ended were")) } else { String::new() },
        if kept > 0 { format!(" {} its own record in Command Mode.", plural(kept, "task written for it keeps", "tasks written for it keep")) } else { String::new() }))
}
pub fn draft(d: &mut Desk, id: &str, agent: &str, project: &str, ask: &str, off_device: bool) -> Res<String> {
    d.may()?;
    let mut x = json!({ "agentId": agent, "projectId": project, "ask": ask });
    if off_device { x["allowOffDevice"] = true.into(); }
    d.harness().draft_for_contact(&id.into(), &x)?;
    Ok("Asked. The draft is filed here when the task ends. Nothing is sent to the contact.".into())
}
pub fn export(d: &mut Desk, path: &str) -> Res<String> { d.may()?; let (csv, n) = d.harness().export_contacts(false)?; shared::save(path, &csv, "export the contacts")?; Ok(format!("{} exported.", plural(n as i64, "contact", "contacts"))) }
pub fn import(d: &mut Desk, path: &str) -> Res<String> {
    d.may()?;
    let csv = decode_csv(&shared::read(path, FILE, "Choose a CSV file of at most 256 KB.")?)?;
    let r = d.harness().import_contacts(&csv.into())?;
    let left: Vec<String> = list(&r, "ignored").iter().map(word).collect();
    Ok(format!("{} added, {} left out.{}", n(&r, "added"), n(&r, "skipped"), if left.is_empty() { String::new() } else { format!(" Columns not read: {}.", left.join(", ")) }))
}

#[derive(Default, Clone, PartialEq)]
struct Filter { stage: String, q: String, away: bool }
struct View { contacts: Value, sum: Value, names: HashMap<String, String>, open: Value, agents: Vec<Agent>, projects: Vec<(String, String)>, routes: Vec<Value> }
fn view(d: &Desk, f: &Filter, open: Option<&str>) -> Res<View> {
    let h = d.harness();
    let mut q = json!({ "archived": f.away });
    if !f.stage.is_empty() { q["stage"] = f.stage.as_str().into(); }
    if !f.q.is_empty() { q["q"] = f.q.as_str().into(); }
    let contacts = h.contacts(&q)?;
    let names = name_all(list(&contacts, "contacts").iter().map(|c| (s(c, "id"), s(c, "name"))), &["new contact"], |n| vec![format!("{n} and its history for good")]);
    let open = open.and_then(|o| h.contact(&o.into()).ok()).unwrap_or_default();
    Ok(View { contacts, names, open, sum: h.sales_summary()?, agents: h.agents()?, projects: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect(), routes: h.routes()? })
}
#[derive(Default)]
pub struct Crm { kept: Kept<View>, filter: Filter, typed: Form, open: Option<String>, confirm: bool, record: Form, asks: Form, new: Form, path: Form }

/// The fields of a contact, new or changed. A new one also takes a stage and a consent.
fn fields(ui: &mut Ui, can: bool, f: &mut Form, x: &Value, name: &str, v: &View) -> Value {
    let new = x.is_null();
    let of = |what: &str, small: &str| if new { format!("New contact {small}") } else { format!("{what} of {name}") };
    let mut out = json!({
        "name": f.line(ui, can, &of("Name", "name"), 120, s(x, "name"), ""), "company": f.line(ui, can, &of("Company", "company"), 120, s(x, "company"), ""),
        "email": f.line(ui, can, &of("E-mail address", "e-mail address"), 254, s(x, "email"), ""), "phone": f.line(ui, can, &of("Phone number", "phone number"), 40, s(x, "phone"), ""),
    });
    if new {
        out["stage"] = f.pick(ui, can, "New contact stage", &options(STAGES.iter().map(|k| (k, stage(k)))), "lead").into();
        out["consent"] = f.pick(ui, can, "New contact consent", &options(CONSENTS.iter().map(|k| (k, consent(k)))), "unknown").into();
        out["consentNote"] = f.line(ui, can, "New contact consent note", 200, "", "").into();
    }
    let value = f.line(ui, can, &format!("{}, a whole number", of("Value", "value")), 13, &word(&x["value"]), "");
    out["value"] = number(&value);
    out["currency"] = f.line(ui, can, &of("Currency", "currency"), 3, s(x, "currency"), "EUR").trim().to_uppercase().into();
    out["tags"] = tags(&f.line(ui, can, &format!("{}, separated by ;", of("Tags", "tags")), 400, &list(x, "tags").iter().map(word).collect::<Vec<_>>().join("; "), "")).into();
    out["followUpAt"] = follow(&f.line(ui, can, &of("Follow-up date", "follow-up date"), 10, &x["followUpAt"].as_i64().map_or(String::new(), day), "YYYY-MM-DD"));
    if !new {
        let was = s(x, "ownerAgentId");
        let mut who = options([("", "No one")]);
        who.extend(v.agents.iter().map(|a| (a.id.clone(), a.name.clone())));
        if !was.is_empty() && !v.agents.iter().any(|a| a.id == was) { who.push((was.into(), format!("{} (no longer on staff)", x["ownerName"].as_str().unwrap_or("an agent")))); }
        out["ownerAgentId"] = maybe(&f.pick(ui, can, &format!("Looked after by, for {name}"), &who, was));
    }
    out["notes"] = f.area(ui, can, &if new { "New contact notes".into() } else { format!("Notes on {name}") }, 4000, s(x, "notes"), "").into();
    out
}
fn asking(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, f: &mut Form, x: &Value, name: &str) {
    let can = c.can();
    if x["consent"] == "refused" { quiet(ui, "This contact refused to be contacted. No draft is written."); return; }
    if v.agents.is_empty() || v.projects.is_empty() { quiet(ui, "A draft is a task: it needs an agent on staff and a project to belong to."); return; }
    quiet(ui, format!("The agent is handed the name, company, stage, consent, notes and the newest entries: not the e-mail address or the phone number. Its report is filed in this history. {}", if x["consent"] == "granted" { "" } else { "Consent is not recorded for this contact; the draft says so." }));
    let who = f.pick(ui, can, &format!("Agent for the draft for {name}"), &options(v.agents.iter().map(|a| (&a.id, shared::agent_word(&a.name, a.scripted, shared::off(&v.routes, &a.id))))), "");
    let project = f.pick(ui, can, &format!("Project for the draft for {name}"), &v.projects, "");
    let ask = f.area(ui, can, &format!("Request for the draft for {name}"), 1000, "", "What the draft is for");
    let off = shared::off(&v.routes, &who);
    ui.label(match off {
        None => "This agent’s models run on this computer.".into(),
        Some(p) if !p["problem"].is_null() => "This agent has a model setting this build refuses, so where it runs cannot be told. Fix it in the Model Lab, or tick the box to allow a model off this computer for this one request.".into(),
        Some(p) => format!("This agent has a model {} ({}). The record would be sent there. Tick the box to allow it for this one request.", s(p, "place"), s(p, "label")),
    });
    // The allowance is for the agent it was given for: choosing another takes it back.
    let key = format!("allow {who}");
    let mut allow = f.get(&key, "") == "1";
    if off.is_some() && ui.add_enabled(can, eframe::egui::Checkbox::new(&mut allow, "Allow this contact’s record to be sent off this computer for this draft")).changed() { f.set(&key, if allow { "1" } else { "" }); }
    let label = format!("Ask for a draft for {name}");
    if main_button(ui, can, &label, &label) && c.act(|d| draft(d, s(x, "id"), &who, &project, &ask, off.is_some() && allow)) { f.clear(); }
}
impl Tool for Crm {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let (open, filter) = (self.open.clone(), self.filter.clone());
        let v = match self.kept.get(c.desk.stamp, || view(c.desk, &filter, open.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("The Sales Floor could not be read. {e}")); return; } };
        ui.label("Contacts of this organization, kept on this computer. Nothing here sends anything to a contact: a draft is text an agent wrote for you to read, and a “message” entry is your own note of something said outside the app.");
        quiet(ui, "An agent is given a contact’s record only when you ask it for a draft, and never the e-mail address or the phone number. The draft is filed here and not in shared memory. Consent is your own record of what the person agreed to.");
        let t = &v.sum;
        heading(ui, "In the record");
        ui.label(format!("{} · {} open · {} to follow up now · {} put away", plural(n(t, "total"), "contact", "contacts"), count(n(t, "open")), count(n(t, "due")), count(n(t, "archived"))));
        let k = &t["byConsent"];
        quiet(ui, format!("{} · consent granted {}, refused {}, not recorded {}", STAGES.iter().map(|x| format!("{} {}", stage(x), count(n(&t["byStage"], x)))).collect::<Vec<_>>().join(" · "), count(n(k, "granted")), count(n(k, "refused")), count(n(k, "unknown"))));
        for x in list(t, "value") { quiet(ui, format!("Value in {}: open {}, won {} (your own figures, in whole units)", Some(s(x, "currency")).filter(|c| !c.is_empty()).unwrap_or("no currency"), count(n(x, "open")), count(n(x, "won")))); }
        let mut every = options([("", "Every stage")]);
        every.extend(options(STAGES.iter().map(|x| (x, stage(x)))));
        let st = self.typed.pick(ui, true, "Show stage", &every, &filter.stage);
        let q = self.typed.line(ui, true, "Search contacts", 100, &filter.q, "name, company, e-mail or tag");
        ui.horizontal_wrapped(|ui| {
            if ui.button("Apply filter").clicked() { self.filter.stage = st; self.filter.q = q.trim().into(); }
            if ui.button(if filter.away { "Show contacts in use" } else { "Show contacts put away" }).clicked() { self.filter.away = !filter.away; self.open = None; self.confirm = false; }
        });
        let all = list(&v.contacts, "contacts");
        heading(ui, &format!("{} ({}{})", if filter.away { "Put away" } else { "Contacts" }, all.len(), if n(&v.contacts, "total") > all.len() as i64 { format!(" of {}", n(&v.contacts, "total")) } else { String::new() }));
        if all.is_empty() { quiet(ui, if !filter.stage.is_empty() || !filter.q.is_empty() { "No contact matches the filter." } else if filter.away { "None put away." } else { "None yet. Add one below." }); }
        for x in all { card(ui, |ui| {
            let (id, name) = (s(x, "id"), v.names[s(x, "id")].as_str());
            let or = |t: &str, f: &dyn Fn(&str) -> String| if t.is_empty() { String::new() } else { f(t) };
            ui.strong(format!("{}{}", s(x, "name"), or(s(x, "company"), &|t| format!(" · {t}"))));
            let marks: Vec<String> = list(x, "tags").iter().map(word).collect();
            quiet(ui, [stage(s(x, "stage")).to_owned(), format!("consent {}", consent(s(x, "consent"))), x["value"].as_i64().map_or(String::new(), |n| format!("{} {}", count(n), s(x, "currency"))), x["followUpAt"].as_i64().map_or(String::new(), |t| format!("follow up {}{}", day(t), if x["due"] == true { " (due)" } else { "" })),
                or(s(x, "ownerName"), &|t| format!("looked after by {t}")), or(&marks.join(", "), &|t| format!("tags: {t}"))].into_iter().filter(|x| !x.trim().is_empty()).collect::<Vec<_>>().join(" · "));
            if open.as_deref() != Some(id) || v.open.is_null() { let label = format!("Open {name}"); if button(ui, true, &label, &label) { self.open = Some(id.into()); self.confirm = false; self.record.clear(); self.asks.clear(); } return; }
            let (x, rev, put) = (&v.open, &v.open["revision"], !v.open["archivedAt"].is_null());
            let reach: Vec<&str> = [s(x, "email"), s(x, "phone")].into_iter().filter(|t| !t.is_empty()).collect();
            if !reach.is_empty() { ui.label(reach.join(" · ")); }
            if !s(x, "consentNote").is_empty() { quiet(ui, format!("Consent note: {}", s(x, "consentNote"))); }
            if !s(x, "notes").is_empty() { shared::text(ui, s(x, "notes")); }
            if !put {
                let to = self.asks.pick(ui, can, &format!("Stage for {name}"), &options(STAGES.iter().map(|k| (k, stage(k)))), s(x, "stage"));
                let label = format!("Move {name}");
                if button(ui, can, &label, &label) && c.act(|d| shift(d, id, &to, rev)) { self.asks.clear(); }
            }
            let to = self.asks.pick(ui, can, &format!("Consent for {name} to be contacted"), &options(CONSENTS.iter().map(|k| (k, consent(k)))), s(x, "consent"));
            let note = self.asks.line(ui, can, &format!("Consent note for {name}"), 200, s(x, "consentNote"), "how and when they said so");
            let label = format!("Record consent for {name}");
            if button(ui, can, &label, &label) && c.act(|d| agree(d, id, &to, &note, rev)) { self.asks.clear(); }
            fold(ui, ("change", id), "Change the record", false, |ui| {
                let f = &mut self.record;
                let since = f.began(rev);
                let next = fields(ui, can, f, x, name, v);
                f.moved(ui, rev, name);
                let label = format!("Save {name}");
                if main_button(ui, can, &label, &label) && c.act(|d| change(d, id, &next, &since)) { f.clear(); }
            });
            if !put {
                fold(ui, ("log", id), "Add to the history", false, |ui| {
                    let kind = self.asks.pick(ui, can, &format!("Kind of entry for {name}"), &options(LOGS.iter().map(|k| (k, entry(k)))), "note");
                    let body = self.asks.area(ui, can, &format!("Entry for {name}"), 4000, "", "What happened");
                    let label = format!("Add entry for {name}");
                    if main_button(ui, can, &label, &label) && c.act(|d| log(d, id, &kind, &body)) { self.asks.clear(); }
                });
                fold(ui, ("draft", id), "Ask an agent for a draft", false, |ui| asking(ui, c, v, &mut self.asks, x, name));
            }
            ui.strong(format!("History ({})", n(x, "entryCount")));
            let past = list(x, "entries");
            if past.is_empty() { quiet(ui, "Nothing yet."); }
            for h in past {
                let (kind, now) = (s(h, "kind"), s(h, "taskStatus"));
                ui.strong(format!("{} · {}{}", day(n(h, "at")), entry(kind), if kind == "draft" { format!(" by {}{} · task {}", h["agentName"].as_str().unwrap_or("an agent"), robot(h["scripted"] == true), if now.is_empty() { "no longer on record" } else { now }) } else { String::new() }));
                if !s(h, "body").is_empty() { shared::text(ui, s(h, "body")); } else if kind == "draft" { quiet(ui, match now { "approval" => "Not written yet: the task waits for your approval.".into(), "queued" | "running" | "waiting" => format!("Not written yet: the task is {now}."), _ => "The task ended without a report.".to_owned() }); }
            }
            if n(x, "entryCount") > past.len() as i64 { quiet(ui, format!("The newest {} are shown.", past.len())); }
            ui.horizontal_wrapped(|ui| {
                let label = format!("Close {name}");
                if button(ui, true, &label, &label) { self.open = None; self.confirm = false; }
                let label = format!("{} {name}", if put { "Bring back" } else { "Put away" });
                if button(ui, can, &label, &label) && c.act(|d| away(d, id, rev, !put)) { self.open = None; }
                if self.confirm {
                    let label = format!("Delete {name} and its history for good");
                    if button(ui, can, &label, &label) && c.act(|d| remove(d, id, rev)) { self.open = None; self.confirm = false; }
                    let label = format!("Keep {name}");
                    if button(ui, true, &label, &label) { self.confirm = false; }
                } else { let label = format!("Delete {name}"); if button(ui, can, &label, &label) { self.confirm = true; } }
            });
        }); }
        fold(ui, "add", "Add a contact", all.is_empty() && filter == Filter::default(), |ui| {
            let next = fields(ui, can, &mut self.new, &Value::Null, "", v);
            if main_button(ui, can, "Save new contact", "Save new contact") {
                let mut made = None;
                if c.act(|d| { let (id, said) = add(d, &next)?; made = Some(id); Ok(said) }) { self.new.clear(); self.record.clear(); self.asks.clear(); self.open = made; self.confirm = false; }
            }
        });
        heading(ui, "Files");
        quiet(ui, "Contacts as a CSV file of your own. An import adds every row or none, and leaves out a row whose e-mail address is already on file. Up to 5,000 contacts.");
        let path = self.path.line(ui, can, "Whole path of the contacts file", 1000, "", "/home/me/contacts.csv");
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Export contacts", "Export contacts to that path") && c.act(|d| export(d, &path)) { self.path.clear(); }
            if button(ui, can, "Import contacts", "Import contacts from that path") && c.act(|d| import(d, &path)) { self.path.clear(); }
        });
        ui.horizontal_wrapped(|ui| for (label, id) in [("Command Mode", "command"), ("Approval Office", "approvals"), ("Executive Headquarters", "hq")] { c.door(ui, label, id); });
        if self.open != open || self.filter != filter { self.kept.forget(); }
    }
}
