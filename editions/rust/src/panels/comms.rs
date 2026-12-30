//! Communications Center: which outside AI programs may read this world, what they did, and one list of
//! everything this app is connected to or could be. What a client sent is a stranger's text and is shown as
//! such; a press here decides exactly the proposal that was read. Counterpart of `src/ui/comms-panel.mjs`.
//!
//! The original asks in the system's own dialog before an access is given; here the page asks, with the same
//! words. The secret is shown once and is forgotten when it is put away or another page is opened.
use super::parts::*;
use super::shared;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, js, json, Res, Value};
use liminal_harness::integrations::STATES;
use liminal_harness::mcp_server;
use std::collections::{HashMap, HashSet};

const CHOOSE: &str = "Choose what it covers";
const ALL: &str = "All projects, also those made later";
const FIXED: [&str; 14] = ["Name of the new access", "What the new access covers", "When the new access ends", "Give access…", "Copy the secret", "Copy the text for the settings", "Put the secret away", "Accesses that are over", "Earlier calls", "Proposals that are over", CHOOSE, ALL, "Yes, give this access", "Give no access"];
const DAYS: [(&str, &str); 5] = [("7", "After 7 days"), ("30", "After 30 days"), ("90", "After 90 days"), ("365", "After a year"), ("", "Only when you revoke it")];
const CALLS: usize = 10;
fn forms(n: &str) -> Vec<String> { vec![format!("Revoke {n}"), format!("Revoke {n} for good"), format!("Keep {n}"), format!("What {n} may do")] }
fn place(t: &str) -> String { shared::visible(t).0 }
/// What an access is called on every screen that names it: two of one name are told apart by the start of their ids.
pub fn client_names(grants: &[Value]) -> HashMap<String, String> {
    let shown: Vec<(&str, String)> = grants.iter().map(|g| (s(g, "id"), place(s(g, "name")))).collect();
    name_all(shown.iter().map(|(a, b)| (*a, b.as_str())), &FIXED, forms)
}
/// Who proposed something, as this page and the Approval Office name them.
pub fn who(names: &HashMap<String, String>, x: &Value) -> String { names.get(s(x, "grantId")).map_or_else(|| s(x, "client").to_owned(), |n| format!("“{n}”")) }
/// A proposal always carries the start of its own id: one client may propose the same thing twice.
pub fn title(names: &HashMap<String, String>, x: &Value) -> String { format!("{}’s proposal of {} ({})", who(names, x), s(x, "what"), short(s(x, "id"))) }

/// `days` is typed as in the list, `project` is an id, "*" for all of them, or empty while nothing is chosen.
#[derive(Clone, Default, PartialEq)]
pub struct Ask { pub name: String, pub project: String, pub days: String, pub may: Vec<String> }
impl Ask {
    fn json(&self) -> Value {
        let mut v = json!({ "name": self.name, "capabilities": self.may });
        if self.project == "*" { v["allProjects"] = true.into(); } else if !self.project.is_empty() { v["projectId"] = self.project.as_str().into(); }
        if !self.days.is_empty() { v["days"] = number(&self.days); }
        v
    }
}
/// The question before an access is given: everything it opens, in the store's own words.
pub fn question(d: &Desk, x: &Ask) -> Res<(String, String)> {
    d.may()?;
    let a = d.harness().normalize_grant(&x.json())?;
    let (reads, suggests): (Vec<&Value>, Vec<&Value>) = list(&a, "capabilities").iter().partition(|c| c["id"] != "propose");
    let mut parts = vec![if reads.is_empty() { "The program that has this access can read nothing with it.".into() } else { format!("The program that has this access can read:\n{}", reads.iter().map(|c| format!("- {}: {}", s(c, "label"), s(c, "words"))).collect::<Vec<_>>().join("\n")) }];
    parts.extend(suggests.iter().map(|c| s(c, "words").to_owned()));
    if !reads.is_empty() { parts.push("It may send what it reads to a cloud model. This app cannot see or stop that.".into()); }
    parts.push(format!("Whoever has the secret can use it. {}", a["days"].as_i64().map_or("It has no end until you revoke it.".into(), |k| format!("It ends after {}, or when you revoke it.", plural(k, "day", "days")))));
    Ok((format!("Give “{}” access to {}?", place(s(&a, "name")), if a["projectId"].is_null() { "all projects of this world, also those made later".into() } else { format!("the project “{}”", place(s(&a, "projectName"))) }), parts.join("\n\n")))
}
/// The secret of a new access and the text a client is set up with. It is in no event, no log and no file.
pub struct Once { pub name: String, pub secret: String, pub settings: String }
pub fn give(d: &mut Desk, x: &Ask, confirmed: bool) -> Res<Once> {
    d.may()?;
    if !confirmed { fail!("Read what this opens and confirm it first."); }
    let command = std::env::current_exe()?;
    let made = d.harness().create_grant(&x.json())?;
    let settings = json!({ "mcpServers": { "liminal-os": mcp_server::settings(&d.stores().folder.join("harness"), &made.secret, &command) } });
    Ok(Once { name: place(&made.grant.name), settings: serde_json::to_string_pretty(&settings).unwrap_or_default(), secret: made.secret })
}
pub fn revoke(d: &mut Desk, id: &str) -> Res<String> { d.may()?; d.harness().revoke_grant(id)?; Ok("Revoked. Its next call is refused.".into()) }
/// `mark` is of what was on the screen: a proposal that reads differently by now is not decided.
pub fn decide(d: &mut Desk, id: &str, yes: bool, mark: &str) -> Res<String> { d.may()?; Ok(s(&d.harness().decide_proposal(id, if yes { "approve" } else { "deny" }, Some(mark))?, "ending").into()) }
/// One proposal, whole, and the two buttons that decide it. `lead` says when it came.
pub fn proposal(ui: &mut Ui, c: &mut Ctx<'_>, x: &Value, who: &str, name: &str, lead: &str) { card(ui, |ui| {
    ui.strong(format!("{who} proposes {}", s(x, "what")));
    quiet(ui, format!("This is text written by an outside client, a program you let in. Nothing has been changed. · {lead}"));
    for f in list(x, "fields") { if f["long"] == true { quiet(ui, format!("{}:", s(f, "label"))); exact(ui, s(f, "text")); } else { ui.label(format!("{}: {}", s(f, "label"), s(f, "text"))); } }
    let k = n(x, "hidden");
    if k > 0 { ui.label(format!("{k}{} printed here as \\u{{…}} codes, and would be kept as sent.", if k == 1 { " character in it does not show, or shows as something else. It is" } else { " characters in it do not show, or show as something else. They are" })); }
    if let Some(w) = x["why"].as_str() { ui.label(w); }
    ui.horizontal_wrapped(|ui| {
        let label = format!("Approve {name}");
        if x["canApprove"] == true && main_button(ui, c.can(), &label, &label) { c.act(|d| decide(d, s(x, "id"), true, s(x, "mark"))); }
        let label = format!("Deny {name}");
        if button(ui, c.can(), &label, &label) { c.act(|d| decide(d, s(x, "id"), false, s(x, "mark"))); }
    });
}); }

struct View { desk: Value, names: HashMap<String, String>, waiting: Vec<Value>, decided: Vec<Value>, projects: HashMap<String, String>, scopes: Vec<(String, String)>, links: Vec<Value> }
fn view(d: &Desk) -> Res<View> {
    let h = d.harness();
    let desk = h.comms_view()?;
    let all: Vec<(String, String)> = h.projects()?.into_iter().map(|p| (p.id, place(&p.name))).collect();
    let projects = name_all(all.iter().map(|p| (p.0.as_str(), p.1.as_str())), &[CHOOSE, ALL], |_| vec![]);
    let scopes = std::iter::once((String::new(), CHOOSE.to_owned())).chain(all.iter().map(|p| (p.0.clone(), projects[&p.0].clone()))).chain([("*".into(), ALL.into())]).collect();
    Ok(View { names: client_names(list(&desk, "grants")), desk, waiting: h.proposals("pending")?, decided: h.proposals("decided")?, projects, scopes, links: h.integrations() })
}
#[derive(Default)]
pub struct Comms { kept: Kept<View>, form: Option<Ask>, /** The access that is asked about, with the question. */ asked: Option<(Ask, String, String)>, confirm: Option<String>, once: Option<Once> }
impl Comms {
    #[cfg(test)]
    pub fn with(form: Ask) -> Self { Self { form: Some(form), ..Self::default() } }
    fn secret(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let Some(o) = &self.once else { return };
        let mut away = false;
        card(ui, |ui| {
            heading(ui, &format!("The secret of “{}”", o.name));
            ui.label("Copy it now. Putting it away or opening another page takes it off the screen, and then nobody can see it again, not even this app.");
            exact(ui, &o.secret);
            let mut copy = |ui: &Ui, what: &str, name: &str| { ui.ctx().copy_text(what.to_owned()); *c.say = format!("{name} is on the clipboard, where other programs can read it. Copy something else when you are done."); };
            if main_button(ui, true, "Copy the secret", "Copy the secret") { copy(ui, &o.secret, "The secret"); }
            quiet(ui, "The text for the client’s settings, with the secret in it:");
            exact(ui, &o.settings);
            quiet(ui, "A client that starts programs over standard input and output takes this text in its settings. It names the places where this app and this world are now, so it has to be changed when either is moved.");
            ui.horizontal_wrapped(|ui| {
                if button(ui, true, "Copy the text for the settings", "Copy the text for the settings") { copy(ui, &o.settings, "The text"); }
                away = button(ui, true, "Put the secret away", "Put the secret away");
            });
        });
        if away { self.once = None; *c.say = "The secret is put away.".into(); }
    }
    fn clients(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View) {
        let can = c.can();
        let (over, live): (Vec<&Value>, Vec<&Value>) = list(&v.desk, "grants").iter().partition(|g| ["revoked", "ended"].contains(&s(g, "state")));
        heading(ui, &format!("Outside clients ({})", live.len()));
        if live.is_empty() { quiet(ui, "No outside client has access to this world."); }
        for g in live { card(ui, |ui| {
            let (id, name) = (s(g, "id"), v.names[s(g, "id")].as_str());
            ui.strong(name);
            ui.label(format!("It covers {}.", if g["allProjects"] == true { "all projects, also those made later".into() } else { v.projects.get(s(g, "projectId")).map_or("a project that is not there any more".into(), |p| format!("the project “{p}”")) }));
            // An access that is refused and not over stays in the list, where it can be revoked.
            match s(g, "state") { "clock" => { ui.label("Refused for now: this computer’s clock was set back to before this access was given or last tried. It opens again when the clock is right."); } "shut" => { ui.label("It opens nothing: its project is not there any more, or its record is damaged."); } _ => {} }
            let at = |k: &str| when(&c.desk.clock, n(g, k));
            quiet(ui, format!("{} · {} · given {}", if g["lastUsedAt"].is_null() { "Not tried yet".into() } else { format!("Last tried {}", at("lastUsedAt")) }, if g["expiresAt"].is_null() { "no end until you revoke it".into() } else { format!("ends {}", at("expiresAt")) }, at("createdAt")));
            fold(ui, ("may", id), format!("What {name} may do"), false, |ui| for k in list(g, "capabilities") { let of = list(&v.desk, "capabilities").iter().find(|c| c["id"] == *k); ui.label(format!("{}: {}", of.map_or(k.as_str().unwrap_or(""), |c| s(c, "label")), of.map_or("", |c| s(c, "words")))); });
            if self.confirm.as_deref() == Some(id) {
                ui.label("The program that has this access is refused from its next call on, and what it suggested that you did not decide is set aside. This cannot be undone; you can only give a new access.");
                ui.horizontal_wrapped(|ui| {
                    let label = format!("Revoke {name} for good");
                    if main_button(ui, can, &label, &label) && c.act(|d| revoke(d, id)) { self.confirm = None; }
                    let label = format!("Keep {name}");
                    if button(ui, true, &label, &label) { self.confirm = None; }
                });
            } else { let label = format!("Revoke {name}"); if button(ui, can, &label, &label) { self.confirm = Some(id.into()); } }
        }); }
        if !over.is_empty() { fold(ui, "over", format!("Accesses that are over ({})", over.len()), false, |ui| for g in over {
            let at = |k: &str| when(&c.desk.clock, n(g, k));
            ui.label(format!("{} · {} · {}", v.names[s(g, "id")], if g["status"] == "revoked" { format!("you revoked it {}", at("revokedAt")) } else { format!("it ended by itself {}", at("expiresAt")) }, if g["lastUsedAt"].is_null() { "never tried".into() } else { format!("last tried {}", at("lastUsedAt")) }));
        }); }
    }
    /// The form for a new access. Nothing is ticked and nothing is covered until the owner chooses it.
    fn giving(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View) { card(ui, |ui| {
        let can = c.can();
        if let Some((x, title, words)) = &self.asked {
            ui.strong(title);
            ui.label(words);
            let mut end = false;
            ui.horizontal_wrapped(|ui| {
                end = button(ui, true, "Give no access", "Give no access");
                if end { *c.say = "No access was given.".into(); }
                if main_button(ui, can, "Yes, give this access", "Yes, give this access") {
                    let mut made = None;
                    if c.act(|d| { made = Some(give(d, x, true)?); Ok("Access given. Its secret is on this page, once.".into()) }) { self.form = None; }
                    self.once = made;
                    end = true;
                }
            });
            if end { self.asked = None; }
            return;
        }
        let f = self.form.get_or_insert_with(|| Ask { days: "30".into(), ..Ask::default() });
        ui.strong("Give a program access");
        line(ui, can, "Name of the new access", &mut f.name, 60, "to know it by");
        if let Some(p) = pick(ui, can, "What the new access covers", &v.scopes, &f.project) { f.project = p; }
        ui.label("What the new access may do:");
        for k in list(&v.desk, "capabilities") {
            let id = s(k, "id");
            let mut on = f.may.iter().any(|m| m == id);
            if ui.add_enabled(can, egui::Checkbox::new(&mut on, s(k, "label"))).changed() { if on { f.may.push(id.into()); } else { f.may.retain(|m| m != id); } }
            quiet(ui, s(k, "words"));
        }
        if let Some(d) = pick(ui, can, "When the new access ends", &options(DAYS), &f.days) { f.days = d; }
        quiet(ui, "You are asked once more, with everything this opens. Then the secret is shown, once.");
        if main_button(ui, can, "Give access…", "Give access…") { match question(c.desk, f) { Ok((t, w)) => self.asked = Some((f.clone(), t, w)), Err(e) => *c.say = e.0 } }
    }); }
}
impl Tool for Comms {
    fn left(&mut self) { self.once = None; self.asked = None; }
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let mut kept = std::mem::take(&mut self.kept);
        let v = match kept.get(c.desk.stamp, || view(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The Communications Center could not be read. {e}")); return; } };
        self.secret(ui, c);
        ui.label("Another AI program can read this world, and suggest work for it, when you give it access. You choose what it may read, and for which project. It can change nothing here: what it suggests waits for you below.");
        quiet(ui, "An access limits a program that keeps to it. A program that runs as you can open this world’s files by itself, with or without an access.");
        self.clients(ui, c, v);
        self.giving(ui, c, v);
        heading(ui, "What they did");
        ui.strong(format!("Suggestions that wait for you ({})", v.waiting.len()));
        if v.waiting.is_empty() { quiet(ui, "Nothing is waiting."); }
        for x in &v.waiting { let sent = format!("sent {}", when(&c.desk.clock, n(x, "at"))); proposal(ui, c, x, &who(&v.names, x), &title(&v.names, x), &sent); }
        if !v.decided.is_empty() { fold(ui, "decided", format!("Proposals that are over ({})", v.decided.len()), false, |ui| for r in &v.decided { ui.label(ended(c.desk, &v.names, r)); }); }
        ui.strong("Calls");
        let (calls, all) = (list(&v.desk, "calls"), n(&v.desk, "kept"));
        if calls.is_empty() { quiet(ui, "No client has called yet."); }
        else {
            let said = |x: &Value| [when(&c.desk.clock, n(x, "at")), v.names.get(s(x, "grantId")).cloned().unwrap_or_else(|| place(x["grantName"].as_str().unwrap_or("an access"))), s(x, "tool").replace('_', " "), match s(x, "outcome") { "ok" => "answered", "refused" => "refused", _ => "it failed" }.into(),
                if x["projectId"].is_null() { String::new() } else { v.projects.get(s(x, "projectId")).map_or("a project that is not there any more".into(), |p| format!("project “{p}”")) }, if n(x, "bytes") > 0 { super::studio::size(n(x, "bytes")) } else { String::new() }].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · ");
            quiet(ui, "Newest first. What was asked and what was answered is not kept, only that it was.");
            for x in calls.iter().take(CALLS) { ui.label(said(x)); }
            let more = calls.len().saturating_sub(CALLS);
            if more > 0 { fold(ui, "older", format!("Earlier calls ({})", if all > calls.len() as i64 { format!("the newest {more} of {}", all - CALLS as i64) } else { more.to_string() }), false, |ui| for x in &calls[CALLS..] { ui.label(said(x)); }); }
        }
        heading(ui, "Connections");
        quiet(ui, "What this app works with, what is set up, and what is missing for the rest. It is worked out from this world and this computer each time you look; nothing is asked over the network.");
        let mut seen = HashSet::new();
        for group in v.links.iter().map(|i| s(i, "group")).filter(|g| seen.insert(*g)) {
            ui.strong(group);
            for i in v.links.iter().filter(|x| x["group"] == group) { card(ui, |ui| {
                ui.strong(format!("{} · {}", s(i, "name"), STATES.iter().find(|x| i["state"] == x.0).map_or(s(i, "state"), |x| x.1)));
                ui.label(s(i, "now"));
                if let Some(b) = i["blocker"].as_str().filter(|b| !b.is_empty()) { quiet(ui, format!("Missing: {b}")); }
                // The entry about outside clients points to this page, which is open.
                let to = s(&i["where"], "panel");
                if to != "comms" && super::has(to) { c.door(ui, &format!("Open {} for {}", s(&i["where"], "label"), s(i, "name")), to); }
            }); }
        }
        self.kept = kept;
    }
}
/// A proposal that is over, in a line.
pub fn ended(d: &Desk, names: &HashMap<String, String>, r: &Value) -> String { format!("{} · {} proposed {} · {}", when(&d.clock, js::safe_int(&r["decidedAt"]).unwrap_or(n(r, "at"))), who(names, r), s(r, "summary"), s(r, "ending")) }
