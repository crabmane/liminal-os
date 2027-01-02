//! Model Lab: each agent's own model, the models the owner lets it fall back to, in order, and what the
//! record says of reaching each. Counterpart of `src/ui/models-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{clock, fail, json, Res, Value};
use liminal_harness::{providers, Harness, How};
use std::collections::HashMap;

const KINDS: [(&str, &str); 3] = [("ollama", "Ollama on this computer"), ("openai-compatible", "An OpenAI-compatible endpoint"), ("claude-code", "Claude Code")];
fn stamp(at: i64) -> String { format!("{} UTC", clock::iso(at).get(..16).unwrap_or("").replace('T', " ")) }
fn known(p: &Value) -> String {
    if let Some(x) = p["problem"].as_str() { return format!("This build refuses the setting: {x}"); }
    let h = &p["health"];
    if h.is_null() { return "Not checked yet.".into(); }
    let ok = h["ok"].as_bool();
    format!("{} · {} · checked {}{}", match ok { Some(true) => "Reachable", Some(false) => "Not reachable", None => "Not asked" }, s(h, "message"), stamp(n(h, "at")), if ok.is_some() { format!(" · {} ms", n(h, "ms")) } else { String::new() })
}
fn configs(r: &Value) -> Vec<Value> { list(r, "fallbacks").iter().map(|p| p["config"].clone()).collect() }

const CHECK: &str = "models:check";
/// Asks the providers of one agent's route, on a thread and a harness of their own: each may take up to four seconds.
pub fn check(d: &mut Desk, agent: &str) -> Res<String> {
    d.may()?;
    let (folder, clock, agent, name) = (d.stores().folder.join("harness"), d.clock.clone(), agent.to_owned(), d.harness().agent(agent)?.name);
    d.errand(CHECK, move || Harness::open(&folder, clock, How { expire: false, attach: true })?.check_models(&agent))?;
    Ok(format!("Asking the providers of {name}’s route. The window can be used meanwhile."))
}
pub fn checking(d: &Desk) -> bool { d.out(CHECK) }
/// What the providers answered, once they have.
pub fn checked(d: &mut Desk) -> Option<Res<String>> { Some(d.back(CHECK)?.and_then(|r| said(&r))) }
fn said(r: &Value) -> Res<String> {
    let all: Vec<&Value> = std::iter::once(&r["primary"]).chain(list(r, "fallbacks")).collect();
    let asked = all.iter().filter(|p| p["health"]["ok"].is_boolean()).count();
    Ok(format!("Asked {asked} of {} on {}’s route{}. No prompt was sent.", plural(all.len() as i64, "provider", "providers"), s(r, "name"), if asked < all.len() { "; the others cannot be asked without running them" } else { "" }))
}
/// Adds one model of this computer's own, or a service the owner allows. A remote endpoint or the name
/// of a key's variable is never taken from a window.
pub fn add(d: &mut Desk, agent: &str, kind: &str, model: &str, endpoint: &str, allow: bool, rev: &Value) -> Res<String> {
    d.may()?;
    let mut x = json!({ "kind": kind, "model": model.trim() });
    if kind == "openai-compatible" { x["endpoint"] = endpoint.trim().into(); }
    let x = providers::validate(&x)?;
    if x["kind"] == "openai-compatible" && x["remote"] == true { fail!("Only an endpoint on this computer can be used from the window."); }
    let mut all = configs(&d.harness().route(agent)?);
    all.push(x);
    let r = d.harness().set_fallbacks(agent, &all.into(), rev, allow)?;
    Ok(format!("{} now falls back to {}.", s(&r, "name"), plural(list(&r, "fallbacks").len() as i64, "model", "models")))
}
pub fn drop_last(d: &mut Desk, agent: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let mut all = configs(&d.harness().route(agent)?);
    all.pop();
    d.harness().set_fallbacks(agent, &all.into(), rev, true)?;
    Ok("Fallback removed.".into())
}

struct View { routes: Vec<Value>, moved: Vec<Value>, names: HashMap<String, String> }
fn view(d: &Desk) -> Res<View> { let routes = d.harness().routes()?; Ok(View { moved: d.harness().moved_calls(20)?, names: name_all(routes.iter().map(|r| (s(r, "agentId"), s(r, "name"))), &[], |_| vec![]), routes }) }
#[derive(Default)]
pub struct Models { kept: Kept<View>, forms: HashMap<String, Form> }
impl Tool for Models {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if let Some(x) = checked(c.desk) { *c.say = x.unwrap_or_else(|e| e.0); }
        let asking = checking(c.desk);
        if asking { ui.label("Asking the providers. Nothing else waits for them."); ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        let v = match self.kept.get(c.desk.stamp, || view(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The Model Lab could not be read. {e}")); return; } };
        ui.label("An agent uses the one model you chose for it. You may add up to three more for it to fall back to, in order, when the one before cannot be reached. Nothing is routed to a model you did not put on its list.");
        quiet(ui, "A check asks a provider which models it has: no prompt and no task text is sent. Keys are read only from environment variables. A subscription to a chat app is not assumed to give this app access to its models.");
        ui.label("An agent’s own model is chosen in Command Mode. Ollama and OpenAI-compatible models answer here. Claude Code, Magnitude and models on a worker machine have not been moved into the native edition yet, so a task that needs one fails and says so.");
        heading(ui, &format!("Routes ({})", v.routes.len()));
        if v.routes.is_empty() { quiet(ui, "No agents yet."); }
        for r in &v.routes { card(ui, |ui| {
            let (id, name, falls) = (s(r, "agentId"), &v.names[s(r, "agentId")], list(r, "fallbacks"));
            ui.strong(s(r, "name"));
            for (i, p) in std::iter::once(&r["primary"]).chain(falls).enumerate() {
                let robot = p["scripted"] == true;
                ui.label(format!("{}. {} {} · {}{}", i + 1, if i == 0 { "Uses" } else { "Then" }, s(p, "label"), s(p, "place"), if robot && !s(p, "label").to_lowercase().contains("scripted") { " · scripted (not AI)" } else { "" }));
                quiet(ui, if robot { "A script. No model is used.".into() } else { known(p) });
            }
            if r["primary"]["scripted"] == true { quiet(ui, "A script is not a model, so there is nothing to fall back from."); return; }
            ui.horizontal_wrapped(|ui| {
                let label = format!("Check {name}’s models now");
                if button(ui, can && !asking, &label, &label) { c.act(|d| check(d, id)); }
                let label = format!("Remove {name}’s last fallback");
                if !falls.is_empty() && button(ui, can, &label, &label) { c.act(|d| drop_last(d, id, &r["revision"])); }
            });
            if falls.len() as i64 >= n(r, "max") { return; }
            fold(ui, id, format!("Add a fallback for {name}"), false, |ui| {
                let f = self.forms.entry(id.into()).or_default();
                let since = f.began(&r["revision"]);
                let kind = f.pick(ui, can, &format!("{name}: fallback kind"), &options(KINDS), "ollama");
                let model = f.line(ui, can, &format!("{name}: fallback model"), 200, "", "qwen3:8b");
                let end = f.line(ui, can, &format!("{name}: fallback endpoint on this computer (OpenAI-compatible only)"), 200, "", "leave empty for Ollama on this computer");
                quiet(ui, "An endpoint on another machine, or one that needs a key, is added with the command line of the desktop edition. The window never takes the name of a key variable.");
                let key = format!("{name}: allow this fallback to send task text off this computer");
                let mut allow = f.get(&key, "") == "1";
                if ui.add_enabled(can, egui::Checkbox::new(&mut allow, &key)).changed() { f.set(&key, if allow { "1" } else { "" }); }
                f.moved(ui, &r["revision"], name);
                let label = format!("Add fallback for {name}");
                if main_button(ui, can, &label, &label) && c.act(|d| add(d, id, &kind, &model, &end, allow, &since)) { f.clear(); }
            });
        }); }
        heading(ui, &format!("Calls that moved to another model ({})", v.moved.len()));
        quiet(ui, "Each line is one model call whose first model could not be reached, so the next on the route answered. Newest first.");
        if v.moved.is_empty() { quiet(ui, "None so far."); }
        for (i, m) in v.moved.iter().enumerate() { ui.label(format!("{}. {} · {} · “{}” · from {} to {} · {}", i + 1, stamp(n(m, "at")), m["agentName"].as_str().unwrap_or("an agent"), m["taskTitle"].as_str().unwrap_or("a task"), word(&m["from"]), word(&m["to"]), word(&m["reason"]))); }
        ui.horizontal_wrapped(|ui| { c.door(ui, "Open the Server Room", "server"); c.door(ui, "Open Command Mode", "command"); c.door(ui, "Open the Treasury", "treasury"); });
    }
}
