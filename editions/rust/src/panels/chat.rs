//! Crew chat: talk with one crew member. Every reply comes from a local model that the owner approves for
//! that one message; the character can only talk. Counterpart of `src/ui/chat-panel.mjs`.
//!
//! Left out: the road through Claude Code, which this edition does not start. The page says so.
use super::parts::*;
use super::staff::project;
use super::{colony, shared, Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{json, Res, Value};
use liminal_core::crew_chat::{self, Asked, MAX_TEXT, ROUTES};
use liminal_harness::ollama::Ollama;

const LIST: &str = "chat:models";
pub const REPLY: &str = "chat:reply";
fn route(id: &str) -> &str { ROUTES.iter().find(|r| r.0 == id).map_or(id, |r| r.1) }
/// The local Ollama, or a stand-in on another port of this computer.
fn ollama(port: Option<u16>) -> Ollama<'static> { port.map_or_else(Ollama::local, Ollama::on_port) }

/// Asks which models are installed, on a thread. Nothing is sent but the question.
pub fn find(d: &mut Desk, port: Option<u16>) -> Res<String> {
    d.may()?;
    d.errand_until_stopped(LIST, move |stop| Ok(ollama(port).models(stop)?.into()))?;
    Ok("Asking the Ollama on this computer for its models.".into())
}
/// A message that was sent, until its reply is kept.
pub struct Sent { asked: Asked, staff: String }
pub fn send(d: &mut Desk, staff: &str, text: &str, model: &str, port: Option<u16>) -> Res<(Sent, String)> {
    d.may()?;
    d.not_when_safe()?;
    let (paused, p, all) = (d.paused()?, project(d)?, super::staff::summary(d)?);
    let who = Value::from(staff);
    let asked = crew_chat::Desk { colony: &d.stores().colony, project: p.as_str(), summary: &all, staff: &who }.ask(&json!({ "text": text, "route": "ollama", "model": model, "approved": true }), paused, false)?;
    let a = asked.clone();
    d.errand_until_stopped(REPLY, move |stop| ollama(port).converse(&a.model, &a.system, &a.messages, stop))?;
    let said = format!("Waiting for {}’s reply through {}. Stop All cancels it.", asked.label, route(asked.route));
    Ok((Sent { asked, staff: staff.into() }, said))
}
/// Keeps the reply, once. A reply that came after Stop All is refused before it gets here.
pub fn keep(d: &mut Desk, sent: &Sent, reply: &Value) -> Res<String> {
    d.may()?;
    let (p, all) = (project(d)?, super::staff::summary(d)?);
    let who = Value::from(sent.staff.as_str());
    let r = crew_chat::Desk { colony: &d.stores().colony, project: p.as_str(), summary: &all, staff: &who }.keep(&sent.asked, reply, true)?;
    Ok(format!("{} replied through {} ({}).", sent.asked.label, route(s(&r, "route")), s(&r, "model")))
}
fn log(d: &mut Desk, staff: &str) -> Res<Vec<Value>> {
    let (p, all) = (project(d)?, super::staff::summary(d)?);
    if p.is_null() || staff.is_empty() { return Ok(vec![]); }
    Ok(d.stores().colony.chat_log(p.as_str(), &all, &staff.into())?.into_iter().map(Value::Object).collect())
}

#[derive(Default)]
pub struct Chat { crew: Kept<Value>, lines: Kept<Vec<Value>>, who: String, models: Vec<String>, model: String, draft: String, sent: Option<Sent>, #[cfg(test)] port: Option<u16> }
impl Chat {
    #[cfg(not(test))]
    fn at(&self) -> Option<u16> { None }
    #[cfg(test)]
    pub fn on(port: u16) -> Self { Self { port: Some(port), ..Self::default() } }
    #[cfg(test)]
    fn at(&self) -> Option<u16> { self.port }
    /// What was asked for on a thread and has come back.
    fn tend(&mut self, c: &mut Ctx<'_>) {
        if let Some(x) = c.desk.back(LIST) { match x {
            Ok(l) => {
                self.models = l.as_array().into_iter().flatten().map(|m| s(m, "name").to_owned()).collect();
                if !self.models.contains(&self.model) { self.model = self.models.first().cloned().unwrap_or_default(); }
                *c.say = if self.models.is_empty() { "No eligible local model is installed." } else { "Local model list loaded." }.into();
            }
            Err(e) => *c.say = e.0,
        } }
        if let Some(x) = c.desk.back(REPLY) { match (x, self.sent.take()) {
            (Ok(r), Some(sent)) => if c.act(|d| keep(d, &sent, &r)) { self.draft.clear(); },
            (Err(e), _) => *c.say = e.0,
            _ => {}
        } }
    }
}
impl Tool for Chat {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        self.tend(c);
        quiet(ui, "Talk with a crew member. Each reply comes from a real model that you approve for that one message. Local Ollama stays on this PC at 127.0.0.1. The crew member can only talk: no tools, files or sessions are reachable, nothing is replied for them if the model fails, and Stop All cancels a reply.");
        quiet(ui, "The desktop edition can also ask Claude Code. This edition does not start it, so a local model is the only way here.");
        if c.desk.project.is_none() { ui.label("Claim a storefront and hire crew in Staff Tower to meet them."); c.door(ui, "Go to Storefront", "shop"); return; }
        let all = match self.crew.get(c.desk.stamp, || colony::summary(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The crew could not be read. {e}")); return; } };
        let crew = list(all, "crew");
        if crew.is_empty() { ui.label("No crew yet. Hire staff in Staff Tower."); c.door(ui, "Open Staff Tower", "staff"); return; }
        if !crew.iter().any(|m| s(m, "id") == self.who) { self.who = s(&crew[0], "id").into(); self.lines.forget(); }
        let label = crew.iter().find(|m| s(m, "id") == self.who).map_or(String::new(), |m| s(m, "label").to_owned());
        let paused = c.desk.paused().unwrap_or(true);
        let (asking, waiting) = (c.desk.out(LIST), c.desk.out(REPLY));
        let can = c.can() && !paused;
        if asking || waiting { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        let people = names(crew.iter().map(|m| (s(m, "id"), s(m, "label"))));
        if let Some(w) = pick(ui, !waiting, "Crew member to talk with", &options(crew.iter().map(|m| (s(m, "id"), format!("{} · {}", people[s(m, "id")], s(m, "role"))))), &self.who) { self.who = w; self.draft.clear(); self.lines.forget(); return; }
        if button(ui, can && !asking, "Find installed models", "Find installed models") { let port = self.at(); c.act(|d| find(d, port)); }
        if !self.models.is_empty() { if let Some(m) = pick(ui, can && !waiting, "Chat model", &options(self.models.iter().map(|m| (m, m))), &self.model) { self.model = m; } }
        card(ui, |ui| match self.lines.get(c.desk.stamp, || log(c.desk, &self.who)) {
            Err(e) => { ui.label(format!("The conversation could not be read. {e}")); }
            Ok(l) if l.is_empty() => quiet(ui, format!("No messages yet. Say hello to {label}.")),
            Ok(l) => for x in l {
                ui.strong(if x["who"] == "you" { "You".into() } else { format!("{label} ({} · {})", s(x, "model"), route(s(x, "route"))) });
                ui.label(shared::visible(s(x, "text")).0);
            },
        });
        paragraph(ui, can && !waiting, &format!("Message to {label}"), &mut self.draft, MAX_TEXT, "", 3);
        let ready = can && !waiting && !self.model.is_empty() && !self.draft.trim().is_empty();
        if main_button(ui, ready, "Approve and send to Local Ollama", "Approve and send to Local Ollama") {
            let (who, text, model, port, mut sent) = (self.who.clone(), self.draft.clone(), self.model.clone(), self.at(), None);
            c.act(|d| { let (x, said) = send(d, &who, &text, &model, port)?; sent = Some(x); Ok(said) });
            self.sent = sent;
        }
        if waiting { ui.label(format!("Waiting for {label}’s reply. It is kept when this page is open.")); }
        else if paused { ui.label("Dispatch is stopped. Resume dispatch to talk with the crew."); }
        else if self.model.is_empty() { ui.label("Find an installed local model first."); }
    }
}
