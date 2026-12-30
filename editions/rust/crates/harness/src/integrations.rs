//! The register of integrations: one list for the owner of what this app works with here, what is set
//! up, and exactly what is missing for the rest. Rust counterpart of `src/harness/integrations.js`.
//!
//! The list is fixed here. A state is worked out when it is shown and never stored; reading it asks
//! nothing over the network; "works" needs a check made here, now, that passed. A key is only "set" or
//! "not set": neither its value nor the name of its variable is in the list.
//!
//! What this edition does not have (workers, Discord) is
//! said the way the original says it of a build without that part. A model behind Claude Code or
//! Magnitude is counted as in the original, but this edition cannot ask it yet, so it is not called ready.
use crate::crm::one_line;
use crate::index::{text, Harness};
use liminal_base::{clock, js, json, Res, Value};
use std::collections::BTreeMap;
use std::path::Path;

/// The states an entry may have, and what the owner reads for each.
pub const STATES: &[(&str, &str)] = &[("works", "works here"), ("ready", "ready"), ("off", "off"), ("not_connected", "not connected")];
const HERE: &str = "On this computer";
const MODELS: &str = "Models and machines";
const PROGRAMS: &str = "Other programs";
const OUTSIDE: &str = "Outside services";
fn panel_name(id: &str) -> &'static str {
    match id { "command" => "Command Mode", "models" => "Model Lab", "settings" => "Comfort and display", "lab" => "Engineering Lab", "automation" => "Automation Plant", "web" => "Web Studio", "crm" => "Sales Floor", "campaigns" => "Campaign Desk", _ => "Knowledge Library" }
}

/// What a look at one entry found: its state, a sentence on it, and what is missing.
struct Look { state: &'static str, now: String, blocker: Option<String>, here: bool }
fn look(state: &'static str, now: impl Into<String>, blocker: Option<String>) -> Res<Look> { Ok(Look { state, now: now.into(), blocker, here: true }) }
fn absent(now: &str) -> Res<Look> { Ok(Look { state: "off", now: now.into(), blocker: Some("A build of this app that has this part.".into()), here: false }) }
fn count(n: usize, one: &str, many: &str) -> String { format!("{n} {}", if n == 1 { one } else { many }) }
fn when(at: i64) -> String { format!("{} UTC", clock::iso(at)[..16].replace('T', " ")) }
/// Text from a record is data: one line, cut short, so it cannot start a line of its own in a list.
fn line(t: &str, max: usize) -> String { js::trim(&one_line(t)).chars().take(max).collect() }
fn named(names: &[String]) -> String {
    let shown = names.iter().take(3).map(|n| format!("“{}”", line(n, 60))).collect::<Vec<_>>().join(", ");
    if names.len() > 3 { format!("{shown} and {} more", names.len() - 3) } else { shown }
}
/// A folder that is a link counts, as it does for every tool that works in it.
fn opens(p: &Path) -> bool { p.is_dir() && std::fs::read_dir(p).is_ok() }

const RUNNING: &str = "the app, “harness run --watch” or “harness serve”";
const LIVE_MS: i64 = 60_000;

impl Harness {
    fn git_look(&self) -> Res<Look> {
        let Some(found) = self.git_version() else { return look("off", "Git was not found on this computer.", Some("Git. Install it, then start this app again.".into())) };
        let Some(version) = found else { return look("off", "Git was found on this computer, but did not answer when asked for its version.", Some("A Git that runs. Install it again, then start this app again.".into())) };
        let repos = self.rows("SELECT id FROM projects", &[])?.iter().filter(|r| self.project(&text(r, "id")).is_ok_and(|p| crate::devtools::is_repo(&p.workspace))).count();
        if repos == 0 { return look("ready", format!("Git {version} answered, and no project has a repository yet."), Some("A repository. Start one for a project in the Engineering Lab.".into())); }
        look("works", format!("Git {version} answered, and {} a .git folder; this app never pushes to or fetches from another computer.", count(repos, "project has", "projects have")), None)
    }
    /// Access to this world only.
    fn clients_look(&self) -> Res<Look> {
        let all = self.grants()?;
        let live: Vec<_> = all.iter().filter(|g| g.state == "open").collect();
        let held = all.iter().filter(|g| g.state == "clock").count();
        let over = all.len() - live.len() - held;
        // Refused for now, for the clock was set back: it opens again when the clock is right, so it is not called over.
        if live.is_empty() && held > 0 { return look("off", format!("{} refused for now.", count(held, "access that you gave to an outside AI client is", "accesses that you gave to outside AI clients are")), Some("The right time on this computer. Its clock was set back to before the access was given or last tried.".into())); }
        if live.is_empty() { return look("off", format!("No outside AI client has access to this world{}.", if over > 0 { format!("; {} over", count(over, "earlier access is", "earlier accesses are")) } else { String::new() }), Some("Access that you give to one client. Give it in the Communications Center.".into())); }
        let used = live.iter().filter_map(|g| g.last_used_at.as_i64()).max().map_or("none has tried it yet".into(), |t| format!("the last try was at {}", when(t)));
        look("ready", format!("{} access to this world that you gave, and {used}{}.", count(live.len(), "outside AI client has", "outside AI clients have"), if held > 0 { format!("; {held} more {} refused for now", if held == 1 { "is" } else { "are" }) } else { String::new() }), None)
    }
    fn schedules_look(&self) -> Res<Look> {
        let all: Vec<Value> = self.workflows()?.into_iter().filter(|w| !w["schedule"].is_null()).collect();
        let on: Vec<&Value> = all.iter().filter(|w| w["enabled"] == true).collect();
        if on.is_empty() { return look("off", if all.is_empty() { "No workflow has a schedule.".into() } else { format!("{} switched off.", count(all.len(), "workflow has a schedule, but is", "workflows have a schedule, but all are")) }, Some("A workflow with a schedule, switched on in the Automation Plant.".into())); }
        let due = match on.iter().filter_map(|w| w["nextRunAt"].as_i64()).min() { None => "no next time is recorded".into(), Some(t) if t <= self.now() => format!("one has been due since {}", when(t)), Some(t) => format!("the next is due at {}", when(t)) };
        look("ready", format!("{} on a schedule and {due}; a schedule starts something only while {RUNNING} runs this world.", count(on.len(), "workflow is", "workflows are")), None)
    }
    fn watched_look(&self) -> Res<Look> {
        let all: Vec<Value> = self.workflows()?.into_iter().filter(|w| w["trigger"]["on"] == "file.changed" || w["trigger"]["on"] == "repo.commit").collect();
        let on: Vec<&Value> = all.iter().filter(|w| w["enabled"] == true).collect();
        if on.is_empty() { return look("off", if all.is_empty() { "No workflow watches a folder or a repository.".into() } else { format!("{} switched off.", count(all.len(), "workflow watches a folder or a repository, but is", "workflows watch a folder or a repository, but all are")) }, Some("A workflow that starts when a file changes or a commit is made, switched on in the Automation Plant.".into())); }
        let looks = on.iter().map(|w| self.workflow_watch(w["id"].as_str().unwrap_or(""))).collect::<Res<Vec<_>>>()?;
        let last = looks.iter().filter_map(|x| x["lastLook"].as_i64()).max();
        let now = format!("{} a folder or a repository, and {}.", count(on.len(), "workflow watches", "workflows watch"), last.map_or("none has looked yet".into(), |t| format!("the last look was at {}", when(t))));
        let bad: Vec<(String, &str)> = on.iter().zip(&looks).filter_map(|(w, x)| Some((w["name"].as_str()?.to_owned(), x["problem"].as_str()?))).collect();
        if let Some((_, why)) = bad.first() { return look("ready", now, Some(format!("{}: {}", named(&bad.iter().map(|b| b.0.clone()).collect::<Vec<_>>()), line(why, 200)))); }
        if looks.iter().all(|x| x["lastLook"].as_i64().is_some_and(|t| t <= self.now() && self.now() - t <= LIVE_MS)) { return look("works", now, None); }
        look("ready", now, Some(format!("A look in the last minute. Looks are made while {RUNNING} runs this world, Stop All is off and no workflow of that project is running.")))
    }
    fn hooks_look(&self) -> Res<Look> {
        let n = self.hooks_listening()?;
        if n == 0 { return look("off", "No workflow takes a call.", Some("A workflow that starts from a call, has a secret and is switched on. Set it up in the Automation Plant.".into())); }
        look("ready", format!("{} a call with a secret of its own; whether anything listens now is not known from here.", count(n as usize, "workflow takes", "workflows take")), Some("Something that listens: “Listen for calls” in the Automation Plant, or “harness serve”.".into()))
    }
    /// The list, with keys looked up in the environment this was started with.
    pub fn integrations(&self) -> Vec<Value> { self.integrations_with(&|name| std::env::var_os(name).is_some_and(|v| !v.is_empty())) }
    /// The list, with another way to tell whether a key is set.
    pub fn integrations_with(&self, key_set: &dyn Fn(&str) -> bool) -> Vec<Value> {
        let google = |consent: &str| format!("Your own Google account, an OAuth client registered in a Google Cloud project, and your consent {consent}.");
        let outside = |name: &str, meanwhile: &str, blocker: &str| look("not_connected", format!("This app sends nothing to {name} and reads nothing from it; meanwhile {meanwhile}."), Some(format!("{blocker} No part of this app can use them yet.")));
        let list = [
            ("files", "Project folders", HERE, "command", self.folders_look()),
            ("git", "Git in a project’s folder", HERE, "lab", self.git_look()),
            ("schedules", "Schedules", HERE, "automation", self.schedules_look()),
            ("watched", "Watched folders and repositories", HERE, "automation", self.watched_look()),
            ("hooks", "Web hooks from this computer", HERE, "automation", self.hooks_look()),
            ("models-local", "Models on this computer", MODELS, "models", self.models_look(key_set, "here", "on this computer", "An agent whose model runs here, such as one in Ollama. Choose it in Command Mode.")),
            ("models-cloud", "Models at a service", MODELS, "models", self.models_look(key_set, "cloud", "at a service on the internet", "An agent whose model runs at a service, with your own account there. Choose it in Command Mode.")),
            ("workers", "Workers on other devices", MODELS, "relay", absent("This build has no link to your other machines.")),
            ("clients", "Outside AI clients", PROGRAMS, "comms", self.clients_look()),
            ("discord-status", "Discord status", PROGRAMS, "settings", look("off", "This build has no Discord application ID, so its status cannot be turned on and nothing is shared.", Some("An application ID that Discord gives to the maker of this app.".into()))),
            ("github", "GitHub", OUTSIDE, "lab", outside("GitHub", "the Engineering Lab writes a repository’s changes as a patch file that you can take there", "Your own GitHub account, and a fine-grained personal access token or a GitHub App limited to the repositories you choose.")),
            ("google-drive", "Google Drive", OUTSIDE, "web", outside("Google Drive", "the Web Studio copies an approved site to a folder on this computer, for you to upload", &google("for the files you pick"))),
            ("gmail", "Gmail", OUTSIDE, "crm", outside("Gmail", "the Sales Floor files an agent’s draft to a contact as text, for you to send", &google("for writing or reading mail"))),
            ("google-calendar", "Google Calendar", OUTSIDE, "crm", outside("Google Calendar", "the Sales Floor keeps a day to follow up for each contact", &google("for the calendar you pick"))),
            ("discord-messages", "Discord messages", OUTSIDE, "campaigns", outside("a Discord channel", "the Campaign Desk keeps an approved post as text, for you to paste", "A Discord server that you manage, and the webhook address of one channel or the bot token of an application you register there.")),
            ("notion", "Notion", OUTSIDE, "library", outside("Notion", "the Knowledge Library keeps documents on this computer", "Your own Notion workspace, an internal integration token, and the pages you share with that integration.")),
            ("databases", "Outside databases", OUTSIDE, "crm", outside("an outside database", "the Sales Floor writes its contacts to a CSV file", "The address of the server, an account there limited to what this app may read or change, and a driver for it.")),
        ];
        // A look that fails is a sentence about its own entry: it never stops the list and never reads as "works".
        list.into_iter().map(|(id, name, group, panel, found)| {
            let r = found.unwrap_or_else(|_| Look { state: "off", now: "This could not be looked up, so nothing is claimed about it.".into(), blocker: Some("A check that works. This one failed (an unexpected error).".into()), here: true });
            json!({ "id": id, "name": name, "group": group, "state": r.state, "now": r.now, "blocker": r.blocker, "where": r.here.then(|| json!({ "panel": panel, "label": panel_name(panel) })) })
        }).collect()
    }
    fn folders_look(&self) -> Res<Look> {
        let all = self.rows("SELECT id, name FROM projects ORDER BY created_at", &[])?;
        // One bad row does not hide the others.
        let bad: Vec<String> = all.iter().filter(|p| !self.project(&text(p, "id")).is_ok_and(|p| opens(&p.workspace))).map(|p| text(p, "name")).collect();
        let good = all.len() - bad.len();
        if all.is_empty() { return look("ready", "There is no project yet; each one gets a folder of its own on this computer.", Some("A project. Make one in Command Mode.".into())); }
        if !bad.is_empty() {
            let now = if good > 0 { format!("{good} of {} can be opened.", count(all.len(), "project folder", "project folders")) } else { "No project folder can be opened.".into() };
            return look(if good > 0 { "ready" } else { "off" }, now, Some(format!("The folder of {}. It is missing or cannot be opened.", named(&bad))));
        }
        look("works", format!("{} own on this computer, and every one can be opened.", count(good, "project has a folder of its", "projects have folders of their")), None)
    }
    /// The models at one place: who uses them, what the record says of them, and whether a key they
    /// need is set. No model is asked anything.
    fn models_look(&self, key_set: &dyn Fn(&str) -> bool, place: &str, at: &str, missing: &str) -> Res<Look> {
        let agents: Vec<Vec<Value>> = self.routes()?.into_iter().map(|r| std::iter::once(r["primary"].clone()).chain(r["fallbacks"].as_array().cloned().unwrap_or_default()).collect()).collect();
        let there = |c: &&Value| c["where"] == place && c["scripted"] != true && c["problem"].is_null();
        let users = agents.iter().filter(|r| r.iter().any(|c| there(&c))).count();
        let refused = agents.iter().flatten().filter(|c| !c["problem"].is_null()).count();
        let scripts = if place == "here" { agents.iter().filter(|r| r[0]["scripted"] == true).count() } else { 0 };
        let script = if scripts > 0 { format!("; {} a script: scripted (not AI)", count(scripts, "agent follows", "agents follow")) } else { String::new() };
        if users == 0 {
            let refusal = (refused > 0 && place == "here").then(|| format!("{} this build does not accept. The Model Lab says why.", count(refused, "model setting", "model settings")));
            return look("off", format!("No agent uses a model {at}{script}."), Some(refusal.unwrap_or_else(|| missing.into())));
        }
        // One for each setting, with its newest recorded answer.
        let mut last: BTreeMap<String, (Value, Value)> = BTreeMap::new();
        for c in agents.iter().flatten().filter(there) {
            let slot = last.entry(js::stringify(&c["config"])).or_insert_with(|| (c["config"].clone(), Value::Null));
            if slot.1.is_null() || c["health"]["at"].as_i64() > slot.1["at"].as_i64() { slot.1 = c["health"].clone(); }
        }
        let asked: Vec<&Value> = last.values().map(|(_, h)| h).filter(|h| !h.is_null()).collect();
        let of = |ok: Value| asked.iter().filter(|h| h["ok"] == ok).count();
        let keys: Vec<bool> = last.values().filter_map(|(c, _)| c["keyEnv"].as_str()).filter(|k| !k.is_empty()).map(key_set).collect();
        let unset = keys.iter().filter(|set| !**set).count();
        let said = match asked.iter().filter_map(|h| h["at"].as_i64()).max() {
            None => "none has been asked yet whether it can be reached".to_owned(),
            Some(at) => format!("by the record up to {}, {}", when(at), [(of(true.into()), "could be reached"), (of(false.into()), "could not be reached"), (of(Value::Null), "gave no clear answer"), (last.len() - asked.len(), "not asked yet")].iter().filter(|(n, _)| *n > 0).map(|(n, t)| format!("{n} {t}")).collect::<Vec<_>>().join(", ")),
        };
        let key = match keys.len() { 0 => String::new(), 1 => format!("; its key is {} in the environment", if unset > 0 { "not set" } else { "set" }), n => format!("; {} of {n} keys are set in the environment", n - unset) };
        let own = if last.values().any(|(c, _)| c["kind"] == "claude-code") { "; the sign-in of Claude Code was not checked" } else { "" };
        let now = format!("{} {} {at}; {said}{key}{own}{script}.", count(users, "agent uses", "agents use"), count(last.len(), "model", "models"));
        // What this edition has no connection to yet is never called ready by itself.
        let elsewhere = last.values().filter(|(c, _)| !crate::providers::askable(c)).count();
        if elsewhere > 0 { return look(if unset + elsewhere == last.len() { "off" } else { "ready" }, now, Some(format!("A build of this app that can ask {}. This one cannot yet: open this world in the desktop edition.", count(elsewhere, "of these models", "of these models")))); }
        let no = of(false.into());
        look(if unset == last.len() { "off" } else { "ready" }, now,
            if unset > 0 { Some(format!("The key of {}. Its environment variable was not set when this was started, so nothing is sent there.", count(unset, "model", "models"))) }
            else if no > 0 { Some(format!("An answer from {}. Start its server, then check it again in the Model Lab.", count(no, "model", "models"))) }
            else { (refused > 0 && place == "here").then(|| format!("{} this build does not accept. The Model Lab says why.", count(refused, "model setting", "model settings"))) })
    }
}
