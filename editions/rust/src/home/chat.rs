//! Switchboard: the chat with the owner's agents (src/ui/home/apps/chat.mjs). A message becomes an
//! ordinary task of the agent it is written to; the harness makes, runs and records it, and asks for
//! approval as it always does. Where a message to an agent goes is said above its chat. The talk with
//! the crew has not been moved here.
use super::apps::Ctx;
use super::pc::Ask;
use super::tools::quiet;
use crate::app::ink;
use crate::session::Desk;
use eframe::egui::{self, vec2, Key, RichText, Role, Ui, WidgetInfo};
use liminal_base::{fail, js, json, Res, Value};
use liminal_core::home::MAX_MESSAGE;
use liminal_harness::index::{Agent, Approval, Project, Task};
use liminal_home::talk::{goal_of, title_of, Turn};

const PLACE: &str = "Room chats";
const OPEN: [&str; 4] = ["queued", "running", "approval", "waiting"];
const STOPPED: &str = "Dispatch is stopped, so agents wait until you resume it.";
/// One message and what became of it.
struct Said { message: String, sent: String, id: String, task: Option<Task> }
#[derive(Default)]
struct Seen { agents: Vec<Agent>, projects: Vec<Project>, asks: Vec<Approval>, routes: Vec<Value>, turns: Vec<Said>, paused: bool }
#[derive(Default)]
pub struct Chat { who: Option<String>, project: Option<String>, drafts: Vec<(String, String)>, seen: Option<(u64, Option<String>, Seen)>, armed: bool, /** What each open task was last seen doing. */ told: Vec<(String, String)> }

/// Which project the chat's tasks belong to: the one chosen, else the one made for chats, else the first.
fn place<'a>(list: &'a [Project], chosen: Option<&String>) -> Option<&'a Project> { list.iter().find(|p| Some(&p.id) == chosen).or_else(|| list.iter().find(|p| p.name == PLACE)).or(list.first()) }
fn read(d: &mut Desk, who: Option<&str>) -> Res<Seen> {
    let paused = d.paused()?;
    let h = d.harness();
    let agents = h.agents()?;
    let turns = match who.filter(|w| agents.iter().any(|a| a.id == *w)) {
        Some(w) => d.stores().home.talks(&w.into())?.iter().map(|t| { let g = |k: &str| t[k].as_str().unwrap_or("").to_owned(); Said { message: g("message"), sent: g("sentAt"), task: h.task(&g("taskId")).ok(), id: g("taskId") } }).collect(),
        None => vec![],
    };
    Ok(Seen { agents, projects: h.projects()?, asks: h.approvals("pending")?, routes: h.routes()?, turns, paused })
}
/// Sends a message: a task with the last few turns quoted, then a note of it in the chat.
pub fn send(d: &mut Desk, agent: &str, project: &str, message: &str) -> Res<String> {
    d.may()?;
    let text = js::trim(message);
    if text.is_empty() || js::len(text) > MAX_MESSAGE { fail!("A message has 1 to {MAX_MESSAGE} characters."); }
    let earlier: Vec<Turn> = read(d, Some(agent))?.turns.into_iter().map(|t| Turn { message: t.message, reply: t.task.filter(|t| t.status == "done").and_then(|t| t.result) }).collect();
    let task = d.harness().create_task(&json!({ "projectId": project, "agentId": agent, "title": title_of(text), "goal": goal_of(text, &earlier) }))?;
    d.stores().home.keep_talk(&task.id.as_str().into(), &agent.into(), &text.into())?;
    d.touched();
    Ok(task.id)
}
fn decide(d: &mut Desk, a: &Approval, yes: bool) -> Res<()> {
    d.may()?;
    if let Some(why) = d.harness().elsewhere_refusal(&a.task_id)? { fail!("{why}"); }
    d.harness().decide(&a.id, if yes { "approved" } else { "denied" })?;
    d.touched();
    Ok(())
}
/// Where a message to this agent goes, in one or two honest lines. As `honesty` of chat.mjs.
pub fn honesty(a: &Agent, route: Option<&Value>) -> String {
    if a.scripted { return "Scripted (not AI): it plays a fixed demo and does not read your words.".into(); }
    let mut said = vec![format!("Answered by {}.", a.provider_label)];
    let host = a.provider["endpoint"].as_str().and_then(|e| e.split("://").nth(1)).and_then(|e| e.split('/').next()).unwrap_or("an address that cannot be read");
    match a.provider["kind"].as_str() {
        Some("ollama") => said.push("Your message goes to Ollama on this computer.".into()),
        Some("openai-compatible") if a.provider["remote"] == true => said.push(format!("Your message and what the agent reads go to {host}, which is not this computer.")),
        Some("openai-compatible") => said.push(format!("Your message goes to the program at {host} on this computer.")),
        _ => said.push("That model has not been moved into the native edition yet, so a message to this agent fails here and nothing is sent to it.".into()),
    }
    let off: Vec<String> = route.into_iter().flat_map(|r| r["fallbacks"].as_array().into_iter().flatten()).filter(|f| f["where"] != "here").map(|f| format!("{} {}", f["label"].as_str().unwrap_or(""), f["place"].as_str().unwrap_or(""))).collect();
    if route.is_none() { said.push("Model Lab lists who else may answer when it cannot be reached.".into()); }
    if !off.is_empty() { said.push(format!("If it cannot be reached, your message goes to {} instead, as you set in Model Lab.", off.join(", or to "))); }
    said.join(" ")
}
/// What an agent asks for, and what a yes to it is called.
fn leave(tool: &str) -> (String, String) { if tool == "write_file" { ("write a file".into(), "this write".into()) } else { let t = tool.replace('_', " "); (format!("use {t}"), t) } }
fn clock(d: &Desk, iso: &str) -> String { liminal_base::clock::from_iso(iso).map_or(String::new(), |ms| at(d, ms)) }
fn at(d: &Desk, ms: i64) -> String { d.clock.local(ms).strftime(" · %H:%M").to_string() }

/// Draws the program. True when something new was said that the owner may not be looking at.
pub fn draw(ui: &mut Ui, s: &mut Chat, c: &mut Ctx) -> bool {
    c.d.pulse();
    if s.seen.as_ref().is_none_or(|v| v.0 != c.d.stamp || v.1 != s.who) {
        match read(c.d, s.who.as_deref()) {
            Ok(v) => { if !v.agents.iter().any(|a| Some(&a.id) == s.who.as_ref()) { s.who = v.agents.first().map(|a| a.id.clone()); } s.seen = Some((c.d.stamp, s.who.clone(), v)); if s.seen.as_ref().is_some_and(|v| v.2.turns.is_empty()) { if let Ok(v) = read(c.d, s.who.as_deref()) { s.seen = Some((c.d.stamp, s.who.clone(), v)); } } }
            Err(e) => { c.refuse(e.0); return false; }
        }
    }
    let Some((_, _, v)) = &s.seen else { return false };
    let mut news = false;
    for t in v.turns.iter().filter_map(|t| t.task.as_ref()) {
        match s.told.iter_mut().find(|x| x.0 == t.id) { Some(x) => { if x.1 != t.status { news |= !OPEN.contains(&t.status.as_str()) || t.status == "approval"; x.1 = t.status.clone(); } } None => s.told.push((t.id.clone(), t.status.clone())) }
    }
    if v.turns.iter().any(|t| t.task.as_ref().is_some_and(|t| OPEN.contains(&t.status.as_str()))) { ui.ctx().request_repaint_after(std::time::Duration::from_millis(250)); }
    let can = c.can();
    let mut choose = None;
    egui::Panel::left("contacts").resizable(false).default_size(180.0).frame(egui::Frame::NONE.inner_margin(4.0)).show(ui, |ui| egui::ScrollArea::vertical().auto_shrink(false).show(ui, |ui| {
        super::tools::heading(ui, "Your AI agents");
        for a in &v.agents {
            let on = s.who.as_ref() == Some(&a.id);
            let sub = format!("{}{}", if a.scripted { "scripted (not AI)" } else { &a.profession }, if a.state == "working" { ", working" } else { "" });
            let r = ui.add(egui::Button::selectable(on, format!("{}\n{sub}", a.name)).min_size(vec2(ui.available_width(), 36.0)));
            r.widget_info(|| WidgetInfo::selected(Role::Button, true, on, format!("Talk to {}, {sub}", a.name)));
            if r.clicked() { choose = Some(a.id.clone()); }
        }
        if v.agents.is_empty() { quiet(ui, "No AI agents yet. Make one in Command Mode."); if ui.button("Open Command Mode").clicked() { c.asks.push(Ask::Panel("command".into())); } }
        super::tools::heading(ui, "Crew");
        for m in c.reading.into_iter().flat_map(|r| &r.staff) { ui.label(format!("{} · {}", m["label"].as_str().unwrap_or(""), m["role"].as_str().unwrap_or(""))); }
        quiet(ui, "The crew answer through a real model, on Ollama or Claude Code. Writing to them has not been moved into this edition yet. The desktop edition has it.");
    }));
    let mut act: Option<Box<dyn FnOnce(&mut Desk) -> Res<String>>> = None;
    let mut sent = None;
    egui::CentralPanel::default().frame(egui::Frame::NONE.inner_margin(4.0)).show(ui, |ui| {
        let Some(a) = v.agents.iter().find(|a| Some(&a.id) == s.who.as_ref()) else { ui.label(RichText::new("Nobody to talk to yet").strong()); return };
        ui.horizontal(|ui| {
            ui.label(RichText::new(&a.name).strong().size(16.0));
            if !v.turns.is_empty() && ui.add_enabled(can, egui::Button::new(if s.armed { "Press again to clear" } else { "Clear this chat" })).clicked() {
                if s.armed { let id = a.id.clone(); act = Some(Box::new(move |d| { d.may()?; d.stores().home.forget_talks(&id.into())?; d.touched(); Ok("This chat is empty. Its tasks stay in Command Mode.".into()) })); }
                s.armed = !s.armed;
            }
        });
        quiet(ui, honesty(a, v.routes.iter().find(|r| r["agentId"] == a.id.as_str())));
        let home = place(&v.projects, s.project.as_ref());
        if home.is_none() {
            quiet(ui, "Your agents work inside a project, and there is none yet.");
            if ui.add_enabled(can, egui::Button::new("Make a place for our chats")).clicked() { act = Some(Box::new(|d| { d.may()?; d.harness().create_project(&json!({ "name": PLACE }))?; d.touched(); Ok(format!("Made the project \"{PLACE}\".")) })); }
        } else if v.projects.len() > 1 {
            let list: Vec<_> = v.projects.iter().map(|p| (p.id.clone(), p.name.clone())).collect();
            if let Some(p) = super::tools::pick(ui, true, "Project for this chat", &list, home.map_or("", |p| &p.id)) { s.project = Some(p); }
        }
        if v.paused { quiet(ui, format!("{STOPPED} Your message waits in the queue.")); }
        let foot = 66.0;
        egui::ScrollArea::vertical().max_height((ui.available_height() - foot).max(60.0)).auto_shrink(false).stick_to_bottom(true).show(ui, |ui| {
            if v.turns.is_empty() { quiet(ui, format!("No messages yet. Say hello to {}.", a.name)); }
            for t in &v.turns {
                bubble(ui, &format!("You{}", clock(c.d, &t.sent)), &t.message, 0x3a3164);
                let Some(task) = &t.task else { bubble(ui, &a.name, "This answer is no longer in the record", 0x26222f); continue };
                let who = format!("{}{}", a.name, if task.ended() { at(c.d, task.updated_at) } else { String::new() });
                let ask = v.asks.iter().find(|x| x.task_id == task.id);
                let words = match task.status.as_str() {
                    "done" => task.result.clone().filter(|r| !r.is_empty()).unwrap_or("Finished without a written answer.".into()),
                    "failed" => format!("{} could not finish: {}", a.name, task.error.as_deref().filter(|e| !e.is_empty()).unwrap_or("no reason was recorded.")),
                    "cancelled" => "Cancelled.".into(),
                    "approval" => format!("{} asks to {}", a.name, leave(ask.map_or("write_file", |x| &x.tool)).0),
                    "running" => format!("{} is working", a.name),
                    "waiting" => format!("{} is waiting for help from another agent. Command Mode shows anything that needs you.", a.name),
                    _ if v.paused => format!("Queued. {STOPPED}"), _ => format!("Queued. {} will start soon.", a.name),
                };
                bubble(ui, &who, &words, if task.status == "failed" { 0x4a2430 } else { 0x26222f });
                if task.ended() { continue; }
                // Controls of one kind are told apart by the message they belong to, and by its task where two messages are alike.
                let twice = v.turns.iter().filter(|o| o.message == t.message).count() > 1;
                let about = format!("{}{}", js::head(&t.message, 40), if twice { format!(" ({})", js::head(&t.id, 8)) } else { String::new() });
                if let Some(x) = ask { ui.label(RichText::new(&x.summary).monospace().size(12.0)); }
                ui.horizontal(|ui| {
                    if let Some(x) = ask {
                        let it = leave(&x.tool).1;
                        for (yes, shown) in [(true, format!("Approve {it}")), (false, "Deny".to_owned())] {
                            if super::tools::button(ui, can, &shown, &format!("{shown}: {about}")) { let (x, what) = (x.clone(), if x.tool == "write_file" { "Write".to_owned() } else { format!("Use of {it}") }); act = Some(Box::new(move |d| { decide(d, &x, yes)?; Ok(if yes { format!("{what} approved. The agent goes on.") } else { format!("{what} denied. The agent is told.") }) })); }
                        }
                    }
                    if super::tools::button(ui, can, "Stop", &format!("Stop: {about}")) { let id = task.id.clone(); act = Some(Box::new(move |d| { d.may()?; d.harness().cancel_task(&id)?; d.touched(); Ok("Stopped.".into()) })); }
                });
            }
        });
        let i = match s.drafts.iter().position(|x| x.0 == a.id) { Some(i) => i, None => { s.drafts.push((a.id.clone(), String::new())); s.drafts.len() - 1 } };
        ui.horizontal(|ui| {
            let draft = &mut s.drafts[i].1;
            let r = ui.add_enabled(can, egui::TextEdit::multiline(draft).hint_text("Write a message. Enter sends, Shift+Enter makes a new line.").char_limit(MAX_MESSAGE).desired_rows(2).desired_width(ui.available_width() - 62.0).return_key(egui::KeyboardShortcut::new(egui::Modifiers::SHIFT, Key::Enter)));
            r.widget_info(|| WidgetInfo::labeled(Role::MultilineTextInput, can, format!("Message to {}", a.name)));
            let ready = can && home.is_some() && !draft.trim().is_empty();
            let enter = r.has_focus() && ui.input(|i| i.key_pressed(Key::Enter) && !i.modifiers.shift);
            if ui.add_enabled(ready, egui::Button::new("Send")).clicked() || (ready && enter) { if let Some(p) = home { sent = Some((a.id.clone(), p.id.clone(), draft.clone(), i)); } }
        });
    });
    if let Some((agent, project, message, i)) = sent { match send(c.d, &agent, &project, &message) { Ok(_) => { s.drafts[i].1.clear(); c.say(""); } Err(e) => c.refuse(e.0) } s.seen = None; }
    if let Some(work) = act { match work(c.d) { Ok(words) => c.say(words), Err(e) => c.refuse(e.0) } s.seen = None; }
    if let Some(id) = choose { s.who = Some(id); s.armed = false; s.seen = None; }
    news
}
fn bubble(ui: &mut Ui, who: &str, words: &str, fill: u32) {
    egui::Frame::NONE.fill(ink(fill)).corner_radius(4.0).inner_margin(6.0).show(ui, |ui| { ui.set_width(ui.available_width()); ui.label(RichText::new(who).size(11.0).color(ink(0xa9a3c4))); ui.label(words); });
}
