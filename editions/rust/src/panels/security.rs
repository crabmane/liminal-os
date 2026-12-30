//! Security Center: what needs attention, who may do what, what was connected to, and a look for
//! secrets the owner asks for. Every button either reads or narrows; none widens what anything may
//! do. Counterpart of `src/ui/security-panel.mjs` and `src/desktop/security-api.js`.
use super::parts::*;
use super::{station, Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, files, js, json, Res, Value};
use liminal_core::security_center::{alerts_with, reach, Signs};
use liminal_core::secret_scan::{self, Limits};
use liminal_harness::sandbox;

const FILE: &str = "security.json";
const LIMIT: u64 = 64 * 1024;
const KEEP: usize = 500;
const SCAN: &str = "security:scan";
const UNREAD: &str = "The file of dismissed alerts could not be read, so it is left as it is.";
fn kind(k: &str) -> &str { match k { "window" => "This program", "agent" => "Agent", "plugin" => "Plugin", "worker" => "Worker", "service" => "Service", "endpoint" => "Endpoint", k => k } }
fn found(k: &str) -> &str { match k { "private-key" => "a private key", "key" => "a key", "assignment" => "a secret set in a line", "secret-file" => "a file that usually holds secrets", k => k } }
fn many(n: i64, one: &str) -> String { plural(n, one, &format!("{one}s")) }

/// Which alerts were dismissed in this world, and why they could not be read where they could not.
fn dismissed(d: &Desk) -> Res<Vec<Value>> {
    let Ok(text) = station::own_file(&station::at(d, FILE), LIMIT) else { fail!("{UNREAD}") };
    let Some(text) = text else { return Ok(vec![]) };
    let good = |v: &Value| v["version"] == 1 && v["dismissed"].as_array().is_some_and(|l| l.len() <= KEEP && l.iter().all(|x| x["id"].as_str().is_some_and(|i| js::len(i) <= 200) && js::safe_int(&x["at"]).is_some()));
    match js::parse(&text).filter(good) { Some(v) => Ok(list(&v, "dismissed").iter().map(|x| json!({ "id": x["id"], "at": x["at"] })).collect()), None => fail!("{UNREAD}") }
}
/// The alerts of this world as they are now. `seal` and `scan` are what was last read of each.
pub fn alerts(d: &Desk, seal: &Value, scan: &Value) -> Res<Vec<Value>> {
    let gone = dismissed(d).unwrap_or_default();
    let plugins = d.harness().plugins_checked()?;
    let signs = Signs { plugins: &plugins, seal: Some(seal).filter(|s| !s.is_null()), scan: Some(scan).filter(|s| !s.is_null()), dismissed: &gone, ..Signs::default() };
    alerts_with(d.harness().db(), &signs, d.log.as_ref().map(|l| l.problems()).unwrap_or_default(), d.clock.now())
}
/// Dismissing never removes what the alert was about.
pub fn dismiss(d: &mut Desk, alert: &Value) -> Res<String> {
    d.may()?;
    let mut all = dismissed(d)?;
    all.push(json!({ "id": alert["id"], "at": d.clock.now() }));
    all.drain(..all.len().saturating_sub(KEEP));
    files::replace(&station::at(d, FILE), &(js::stringify(&json!({ "version": 1, "dismissed": all })) + "\n"))?;
    Ok("Dismissed. What it was about is unchanged.".into())
}
/// Who may do what. The rows of the desktop edition's window, workers and services are not true of this
/// one, so its own take their place.
fn who(d: &Desk) -> Res<Vec<Value>> {
    let h = d.harness();
    let agents = h.agents()?.iter().map(|a| Ok(json!({ "id": a.id, "name": a.name, "provider": a.provider, "fallbacks": list(&h.route(&a.id)?, "fallbacks").iter().map(|f| f["config"].clone()).collect::<Vec<_>>(), "level": h.autonomy(&a.id)?.to_json(), "tools": h.offered_names(&a.id)? }))).collect::<Res<Vec<Value>>>()?;
    let mut rows = reach(&json!({ "agents": agents, "plugins": h.plugins_checked()?, "workers": h.workers()?, "services": { "weather": { "on": !d.safe && d.sky.point().is_some() } } }));
    rows.retain(|r| r["id"] != "service:discord" && r["kind"] != "window");
    rows.insert(0, json!({ "id": "window", "kind": "window", "name": "LIMINAL OS", "on": true, "narrow": null, "can": ["Reads and writes its own profile folder", "Reads or writes any other file only at a path you type", "Connects only to the models your agents are set to use, and to Ollama when you ask what it has or check this computer in Maintenance, and to Open-Meteo while live weather is on"] }));
    Ok(rows)
}
pub fn suspend(d: &mut Desk, row: &Value) -> Res<String> {
    d.may()?;
    let x = &row["narrow"];
    if x["action"] == "harnessPluginEnable" {
        d.harness().enable_plugin(x["args"][0].as_str().unwrap_or(""), false)?;
        crate::session::plugin_buildings(d.harness())?;
        return Ok(format!("{}: done.", s(x, "label")));
    }
    if x["action"] == "weatherDisable" { crate::sky::disable(d)?; return Ok(format!("{}: done.", s(x, "label"))); }
    if x["action"] == "harnessWorkerRevoke" { d.harness().revoke_worker(x["args"][0].as_str().unwrap_or(""))?; return Ok(format!("{}: done.", s(x, "label"))); }
    if x["action"] != "harnessAutonomySuspend" { fail!("Nothing to narrow."); }
    super::hr::suspend(d, x["args"][0].as_str().unwrap_or(""), &x["args"][1], true)?;
    Ok(format!("{}: done.", s(x, "label")))
}
/// Looks for secrets in the text files of one project, on a thread of its own. Nothing is changed.
pub fn scan(d: &mut Desk, project: &str) -> Res<String> {
    d.may()?;
    let (p, now) = (d.harness().project(project)?, d.clock.now());
    d.errand(SCAN, move || { let mut x = secret_scan::scan(&p.workspace, Limits::default())?.json(); x["project"] = p.name.into(); x["at"] = now.into(); Ok(x) })?;
    Ok("Looking for secrets. The window can be used meanwhile.".into())
}
pub fn scanned(d: &mut Desk) -> Option<Res<Value>> { d.back(SCAN) }
/// A yes is asked before checks run with the owner's files and network again.
pub fn set_sandbox(d: &mut Desk, on: bool, confirmed: bool) -> Res<String> {
    d.may()?;
    if on { if let Err(why) = sandbox::probe() { fail!("{why}"); } }
    if !on && !confirmed && d.harness().sandbox_on()? { fail!("Confirm it first: checks will run as you, with your files and your network."); }
    d.harness().set_sandbox(on)?;
    Ok("Saved.".into())
}
pub fn clear_log(d: &mut Desk) -> Res<String> { d.may()?; let Some(l) = &d.log else { fail!("No connection log is kept.") }; l.clear()?; Ok("Cleared.".into()) }
pub fn keep_log(d: &mut Desk, on: bool) -> Res<String> { d.may()?; let Some(l) = &d.log else { fail!("No connection log is kept.") }; l.set_file(on)?; Ok(if on { "Kept on disk." } else { "Kept in memory only." }.into()) }

struct View { problem: Option<String>, alerts: Vec<Value>, who: Vec<Value>, projects: Vec<(String, String)>, boxed: bool }
#[derive(Default)]
pub struct Security { kept: Kept<View>, seal: Option<Value>, scan: Value, project: String, confirm: bool }
impl Tool for Security {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        match scanned(c.desk) { Some(Ok(x)) => { self.scan = x; self.kept.forget(); *c.say = "Scan finished.".into(); } Some(Err(e)) => *c.say = e.0, None => {} }
        let asking = c.desk.out(SCAN);
        if asking { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        // The whole record is compared with its seal once, when the page is first opened.
        let seal = self.seal.get_or_insert_with(|| station::seal_facts(c.desk)).clone();
        let last = self.scan.clone();
        let v = match self.kept.get(c.desk.stamp, || Ok(View { problem: dismissed(c.desk).err().map(|e| e.0), alerts: alerts(c.desk, &seal, &last)?, who: who(c.desk)?, projects: c.desk.harness().projects()?.into_iter().map(|p| (p.id, p.name)).collect(), boxed: c.desk.harness().sandbox_on()? })) {
            Ok(v) => v, Err(e) => { ui.label(format!("This page could not be read. {e}")); return; } };
        if let Some(p) = &v.problem { ui.label(p); }
        heading(ui, "Alerts");
        if v.alerts.is_empty() { quiet(ui, "No alert from what is recorded. That is not a promise that nothing is wrong."); }
        // Named by what the alert says, never by its place: dismissing one must not rename another.
        let about = name_all(v.alerts.iter().map(|a| (s(a, "id"), s(a, "line"))), &[], |_| vec![]);
        for a in &v.alerts { card(ui, |ui| {
            let (name, panel) = (&about[s(a, "id")], s(&a["open"], "panel"));
            ui.strong(format!("{}{}", if a["level"] == "attention" { "! Needs attention: " } else { "Note: " }, s(a, "line")));
            quiet(ui, when(&c.desk.clock, n(a, "at")));
            ui.horizontal_wrapped(|ui| {
                if button(ui, can && v.problem.is_none(), "Dismiss alert", &format!("Dismiss alert: {name}")) { c.act(|d| dismiss(d, a)); }
                if panel != "security" && super::has(panel) && button(ui, true, "Open the page", &format!("Open the page for alert: {name}")) { *c.open = Some(panel.into()); }
            });
        }); }

        heading(ui, "Who may do what");
        for r in &v.who { card(ui, |ui| {
            ui.strong(format!("{}: {} · {}", kind(s(r, "kind")), s(r, "name"), match r["on"].as_bool() { Some(true) => "On", Some(false) => "Off", None => "Not checked" }));
            for l in list(r, "can") { ui.label(format!("• {}", word(l))); }
            if r["narrow"].is_null() { quiet(ui, "Nothing to narrow"); } else if button(ui, can, s(&r["narrow"], "label"), s(&r["narrow"], "label")) { c.act(|d| suspend(d, r)); }
        }); }
        quiet(ui, "The link to worker computers and Discord have not been moved into the native edition yet, so nothing here uses them; a worker is listed because its key was let in before. A plugin can be turned off here; the Plugin Store installs one or turns it on.");

        heading(ui, "Connections");
        match c.desk.log.clone() {
            None => { ui.label("No connection log is kept, so none is shown."); }
            Some(log) => {
                let (status, recent) = (log.status(), log.recent(50));
                if let Some(p) = status["problem"].as_str() { ui.label(p); }
                if recent.is_empty() { quiet(ui, "Nothing recorded."); } else {
                    ui.strong("Totals, last 24 hours");
                    for t in log.totals() { ui.label(format!("• {}{}: {}, {}", s(&t, "to"), if t["local"] == true { " (this computer)" } else { "" }, many(n(&t, "count"), "connection"), many(n(&t, "problems"), "problem"))); }
                    fold(ui, "recent", format!("The last {}", many(recent.len() as i64, "connection")), false, |ui| for e in &recent { ui.label(format!("• {} · {} · {} by {} · {}{}", when(&c.desk.clock, n(e, "at")), s(e, "to"), s(e, "why"), s(e, "by"), s(e, "result"), e["code"].as_str().map_or(String::new(), |x| format!(" {x}")))); });
                }
                let mut on = status["file"] == true;
                if ui.add_enabled(can, egui::Checkbox::new(&mut on, "Keep the connection log on disk")).changed() { c.act(|d| keep_log(d, on)); }
                if button(ui, can, "Clear the connection log", "Clear the connection log") { c.act(clear_log); }
            }
        }

        heading(ui, "Secrets in a project");
        if v.projects.is_empty() { quiet(ui, "There is no project to scan."); } else {
            if !v.projects.iter().any(|p| p.0 == self.project) { self.project = v.projects[0].0.clone(); }
            if let Some(p) = pick(ui, true, "Project to scan", &v.projects, &self.project) { self.project = p; }
            if main_button(ui, can && !asking, "Scan for secrets", "Scan for secrets") { let p = self.project.clone(); c.act(|d| scan(d, &p)); }
            if asking { ui.label("Looking."); }
        }
        if !self.scan.is_null() {
            let (x, all) = (&self.scan, list(&self.scan, "found"));
            ui.label(format!("{}, {}: {} in {}.{}{}", s(x, "project"), when(&c.desk.clock, n(x, "at")), many(all.len() as i64, "possible secret"), many(n(x, "scanned"), "file"), if n(x, "unread") > 0 { format!(" {} not read as text.", many(n(x, "unread"), "file")) } else { String::new() }, if x["cut"] == true { " A limit stopped the scan before the end." } else { "" }));
            for f in all { ui.label(format!("• {}{}: {}{}", super::shared::visible(s(f, "file")).0, f["line"].as_i64().map_or(String::new(), |l| format!(" line {l}")), found(s(f, "kind")), if s(f, "hint").is_empty() { String::new() } else { format!(", starting {}", s(f, "hint")) })); }
        }

        heading(ui, "Checks in a sandbox");
        match (sandbox::probe(), v.boxed) {
            (Ok(_), true) => ui.label("On: the project’s checks run in a sandbox."), (Ok(_), false) => ui.label("Off: checks run as you, with your files and your network."),
            (Err(why), on) => ui.label(format!("Not available: {why}{}", if on { " The switch is on." } else { "" })),
        };
        if self.confirm { card(ui, |ui| {
            ui.strong("Turn the sandbox for checks off?");
            ui.label("Checks will run as you, with your files and your network.");
            ui.horizontal(|ui| { if button(ui, true, "Keep it on", "Keep the sandbox on") { self.confirm = false; *c.say = "Nothing was changed.".into(); } if button(ui, can, "Turn it off", "Turn the sandbox off") { self.confirm = false; c.act(|d| set_sandbox(d, false, true)); } });
        }); }
        else if v.boxed { if button(ui, can, "Turn the sandbox for checks off", "Turn the sandbox for checks off") { self.confirm = true; } }
        else if sandbox::probe().is_ok() && button(ui, can, "Turn the sandbox for checks on", "Turn the sandbox for checks on") { c.act(|d| set_sandbox(d, true, false)); }

        heading(ui, "Known faults of the app’s parts");
        ui.label("The desktop edition can ask osv.dev about its version of Electron. This edition has no Electron, and asking about its own parts has not been moved, so there is nothing to press and nothing is sent.");
    }
}
