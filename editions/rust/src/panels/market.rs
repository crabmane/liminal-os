//! Plugin Store: plugins add agent tools, professions, workflow templates, colour themes and city
//! buildings. What each may do is shown before it is installed, and one from a folder is installed only
//! on a second press under that list. The files read for the list are the files that are installed.
//! Counterpart of `src/ui/market-panel.mjs` and of the folder dialog in `src/desktop/main.js`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::{plugin_buildings, Desk};
use eframe::egui::Ui;
use liminal_base::{fail, js, Res, Value};
use liminal_harness::plugins::{self, app_version, catalog_package, Files, ToolRun};
use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

const TEXT: usize = 20_000;
fn change(c: &str) -> &str { match c { "install" => "Install", "update" => "Update", "older" => "Older than the installed version", "installed" => "Installed", "conflict" => "Different from the installed copy", c => c } }
fn adds(c: &Value) -> String {
    let all: Vec<String> = [("tools", "agent tool"), ("professions", "profession"), ("workflowTemplates", "workflow template"), ("themes", "theme"), ("cityBuildings", "city building")].iter().flat_map(|(k, one)| list(c, k).iter().map(move |t| format!("{one} {}", s(t, "name")))).collect();
    if all.is_empty() { "nothing".into() } else { all.join(", ") }
}

/// Does one thing to the plugins, and has the city follow.
fn altered<T>(d: &mut Desk, work: impl FnOnce(&Desk) -> Res<T>) -> Res<T> {
    d.may()?;
    let done = work(d)?;
    plugin_buildings(d.harness())?;
    Ok(done)
}
/// Installs the plugin of the catalog whose list was read: its fingerprint must still be `digest`.
pub fn install(d: &mut Desk, id: &str, digest: &str) -> Res<String> {
    let r = altered(d, |d| d.harness().install_plugin(&catalog_package(id)?, digest, "catalog"))?;
    Ok(format!("{} {} installed{}", s(&r, "name"), s(&r, "version"), if r["enabled"] == true { " and on.".into() } else { format!("; it is off. {}", s(&r, "note")) }))
}
/// A folder that was read and not installed yet.
pub struct Folder { files: Files, about: Value }
pub fn look(d: &mut Desk, path: &str) -> Res<Folder> {
    d.may()?;
    let at = Path::new(path.trim());
    if !at.is_absolute() { fail!("Type the whole path of the folder, from the top folder down to its name."); }
    if !at.is_dir() { fail!("There is no such folder."); }
    let files = plugins::read_package(at)?;
    let about = d.harness().preview_plugin(&files)?;
    Ok(Folder { files, about })
}
pub fn install_folder(d: &mut Desk, f: &Folder) -> Res<String> {
    let r = altered(d, |d| d.harness().install_plugin(&f.files, s(&f.about, "digest"), "folder"))?;
    Ok(format!("{} {} installed{}", s(&r, "name"), s(&r, "version"), if r["enabled"] == true { " and on." } else { "; it is off." }))
}
pub fn enable(d: &mut Desk, id: &str, on: bool) -> Res<String> {
    let r = altered(d, |d| d.harness().enable_plugin(id, on))?;
    Ok(format!("{} is {}", s(&r, "name"), if r["enabled"] == true { "on." } else { "off." }))
}
pub fn rollback(d: &mut Desk, id: &str, to: &str) -> Res<String> {
    let r = altered(d, |d| d.harness().rollback_plugin(id, to))?;
    Ok(format!("{} is back at {}{}", s(&r, "name"), s(&r, "version"), r["note"].as_str().map_or(".".into(), |n| format!(". {n}"))))
}
pub fn remove(d: &mut Desk, id: &str, name: &str) -> Res<String> { altered(d, |d| d.harness().remove_plugin(id))?; Ok(format!("Removed {name}.")) }
pub fn theme(d: &mut Desk, key: &str) -> Res<String> {
    let t = altered(d, |d| d.harness().set_theme(Some(key).filter(|k| !k.is_empty())))?;
    Ok(t.map_or("Default colours.".into(), |t| format!("Theme: {}.", s(&t, "name"))))
}
/// Begins a tool on some text. An agent asks for each run in Command Mode instead.
pub fn begin(d: &mut Desk, id: &str, tool: &str, text: &str) -> Res<ToolRun> {
    d.may()?;
    d.not_when_safe()?;
    if d.paused()? { fail!("Stop All is on. Resume dispatch first."); }
    d.harness().start_plugin_tool(id, tool, text)
}

struct View { installed: Vec<Value>, catalog: Vec<Value>, themes: Vec<Value>, theme: String }
fn read(d: &Desk) -> Res<View> {
    let h = d.harness();
    Ok(View { installed: h.plugins()?, catalog: h.plugin_catalog(), themes: h.plugin_themes()?, theme: h.plugin_theme()?.map_or(String::new(), |t| s(&t, "key").into()) })
}
#[derive(Default)]
pub struct Market { kept: Kept<View>, review: Option<String>, confirm: Option<String>, path: String, folder: Option<Folder>, typed: HashMap<String, String>, runs: Vec<(String, ToolRun)>, said: HashMap<String, String> }
fn permissions(ui: &mut Ui, all: &[Value]) {
    quiet(ui, "It may:");
    if all.is_empty() { ui.label("• Nothing: it runs no code."); }
    for p in all { ui.label(format!("• {}", s(p, "text"))); }
}
impl Market {
    /// Takes in the tools that ended.
    fn poll(&mut self, c: &mut Ctx<'_>) {
        let mut ended = false;
        self.runs.retain(|(key, run)| {
            let words = match c.desk.harness().poll_plugin_tool(run, Duration::ZERO) {
                Ok(None) => return true,
                Ok(Some(e)) => match e.text { Ok(t) => format!("{t}\n({} ms, sandboxed)", e.ms), Err(why) => format!("Not run: {why}") },
                Err(e) => format!("Not run: {e}"),
            };
            self.said.insert(key.clone(), words);
            ended = true;
            false
        });
        if ended { c.desk.touched(); }
    }
    fn try_it(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, p: &Value, t: &Value, about: &str) {
        let (id, tool) = (s(p, "id"), s(t, "name"));
        let key = format!("{id}/{tool}");
        ui.label(format!("Try the tool {tool}: {}", s(t, "description")));
        let text = self.typed.entry(key.clone()).or_default();
        paragraph(ui, c.can(), &format!("Text for {tool} of {about}"), text, TEXT, &format!("Text to give {tool}"), 3);
        let running = self.runs.iter().any(|r| r.0 == key);
        ui.horizontal(|ui| {
            if main_button(ui, c.can() && !running, &format!("Run {tool}"), &format!("Run {tool} of {about}")) {
                self.said.remove(&key);
                match begin(c.desk, id, tool, text) { Ok(r) => self.runs.push((key.clone(), r)), Err(e) => { self.said.insert(key.clone(), format!("Not run: {e}")); } }
            }
            if running { ui.label("Running."); if button(ui, true, "Stop it", &format!("Stop {tool} of {about}")) { for r in self.runs.iter().filter(|r| r.0 == key) { r.1.stop(); } } }
        });
        if let Some(t) = self.said.get(&key) { exact(ui, &super::shared::visible(t).0); }
    }
    fn installed(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, all: &[Value]) {
        heading(ui, &format!("Installed ({})", all.len()));
        if all.is_empty() { quiet(ui, "No plugins yet. Install one from the catalog below."); }
        let titles = name_all(all.iter().map(|p| (s(p, "id"), s(p, "name"))), &[], |_| vec![]);
        for p in all { card(ui, |ui| {
            let (id, name, on) = (s(p, "id"), s(p, "name"), p["enabled"] == true);
            let about = &titles[id];
            ui.strong(format!("{name} {}{}", s(p, "version"), if on { "" } else { " (off)" }));
            ui.label(s(p, "description"));
            quiet(ui, format!("By {} · {} · from {} · adds {}", s(p, "author"), s(p, "license"), if p["source"] == "catalog" { "the catalog" } else { "a folder" }, adds(&p["contributes"])));
            if let Some(n) = p["note"].as_str() { ui.label(n); }
            permissions(ui, list(p, "permissions"));
            ui.horizontal_wrapped(|ui| {
                if on { if button(ui, c.can(), "Turn off", &format!("Turn off {about}")) { c.act(|d| enable(d, id, false)); } }
                else if main_button(ui, c.can(), "Turn on", &format!("Turn on {about}")) { c.act(|d| enable(d, id, true)); }
                for o in list(p, "versions").iter().map(|o| s(o, "version")).filter(|v| *v != s(p, "version")) {
                    if button(ui, c.can(), &format!("Roll back to {o}"), &format!("Roll back to {o} of {about}")) { c.act(|d| rollback(d, id, o)); }
                }
                if self.confirm.as_deref() == Some(id) {
                    if main_button(ui, c.can(), &format!("Remove {name} and its kept versions"), &format!("Remove {about} and its kept versions")) { self.confirm = None; c.act(|d| remove(d, id, name)); }
                    if button(ui, true, "Keep it", &format!("Keep {about}")) { self.confirm = None; }
                } else if button(ui, c.can(), "Remove…", &format!("Remove… {about}")) { self.confirm = Some(id.into()); }
            });
            if on { for t in list(&p["contributes"], "tools") { self.try_it(ui, c, p, t, about); } }
        }); }
    }
    fn catalog(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, all: &[Value]) {
        heading(ui, "Catalog");
        quiet(ui, format!("Plugins shipped with LIMINAL OS {}. Review what one adds and may do before you install it.", app_version()));
        for p in all { card(ui, |ui| {
            let id = s(p, "catalogId");
            if let Some(e) = p["error"].as_str() { ui.strong(id); ui.label(format!("Not usable: {e}")); return; }
            let (name, what) = (s(p, "name"), s(p, "change"));
            ui.strong(format!("{name} {}", s(p, "version")));
            ui.label(s(p, "description"));
            quiet(ui, format!("By {} · {} · adds {} · {}", s(p, "author"), s(p, "license"), adds(&p["contributes"]), change(what)));
            if p["compatible"] != true { ui.label(format!("Needs LIMINAL OS {}.", s(&p["compat"], "app"))); }
            let (can, again) = (matches!(what, "install" | "update") && p["compatible"] == true, what == "update");
            if !can { return; }
            if self.review.as_deref() == Some(id) {
                permissions(ui, list(p, "permissions"));
                more(ui, p);
                ui.horizontal(|ui| {
                    let now = if again { "Update now" } else { "Install now" };
                    if main_button(ui, c.can(), now, &format!("{now}: {name}")) { self.review = None; let digest = s(p, "digest"); c.act(|d| install(d, id, digest)); }
                    if button(ui, true, "Cancel", &format!("Cancel: {name}")) { self.review = None; }
                });
            } else { let w = if again { "Review update…" } else { "Review and install…" }; if button(ui, c.can(), w, &format!("{w} {name}")) { self.review = Some(id.into()); } }
        }); }
    }
    fn folder(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        heading(ui, "Install from a folder");
        quiet(ui, "A folder plugin is third-party code: you see its author and permissions first. How to make one is in docs/PLUGIN_SDK.md.");
        line(ui, c.can(), "Folder of the plugin", &mut self.path, 1000, "the whole path");
        if button(ui, c.can() && !self.path.trim().is_empty(), "Review the folder…", "Review the folder of a plugin…") {
            self.folder = None;
            match look(c.desk, &self.path) { Ok(f) => { self.folder = Some(f); c.say.clear(); } Err(e) => *c.say = e.0 }
        }
        let Some(f) = &self.folder else { return };
        let (p, again) = (&f.about, f.about["change"] == "update");
        let mut close = false;
        card(ui, |ui| {
            ui.strong(format!("{} “{}” {} by {}?", if again { "Update" } else { "Install" }, s(p, "name"), s(p, "version"), s(p, "author")));
            ui.label(format!("Third-party plugin from a folder. It adds: {}.", adds(&p["contributes"])));
            permissions(ui, list(p, "permissions"));
            more(ui, p);
            ui.label("Its code runs as WebAssembly in an interpreter of its own with no file, network or program access, and every agent call waits for your approval.");
            ui.horizontal(|ui| {
                if button(ui, true, "Cancel", "Cancel the plugin from a folder") { close = true; *c.say = "Install cancelled.".into(); }
                let now = if again { "Update plugin" } else { "Install plugin" };
                if button(ui, c.can(), now, now) { close = true; c.act(|d| install_folder(d, f)); }
            });
        });
        if close { self.folder = None; }
    }
}
fn more(ui: &mut Ui, p: &Value) {
    let new: Vec<String> = list(p, "permissionsAdded").iter().map(word).collect();
    if !new.is_empty() && !p["installed"].is_null() { ui.label(format!("This version also asks to: {}. It installs turned off; turn it on to allow that.", new.join(", "))); }
    quiet(ui, format!("Fingerprint {}", js::head(s(p, "digest"), 16)));
}
impl Tool for Market {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        self.poll(c);
        if !self.runs.is_empty() { ui.ctx().request_repaint_after(Duration::from_millis(100)); }
        quiet(ui, "Plugins add agent tools, professions, workflow templates and colour themes. A plugin tool is WebAssembly that runs in an interpreter of its own with no file, network or program access, and every agent call to one waits for your approval. Plugins come from the catalog shipped with the app or from a folder you name; nothing is downloaded.");
        let mut kept = std::mem::take(&mut self.kept);
        match kept.get(c.desk.stamp, || read(c.desk)) {
            Err(e) => { ui.label(format!("The plugins could not be read. {e}")); }
            Ok(v) => {
                self.installed(ui, c, &v.installed);
                self.catalog(ui, c, &v.catalog);
                self.folder(ui, c);
                heading(ui, "Colour theme");
                if v.themes.is_empty() { quiet(ui, "No plugin that is on offers a theme."); } else {
                    let all: Vec<(String, String)> = std::iter::once((String::new(), "Default".into())).chain(v.themes.iter().map(|t| (s(t, "key").to_owned(), format!("{} ({})", s(t, "name"), s(t, "plugin"))))).collect();
                    if let Some(k) = pick(ui, c.can(), "Colour theme", &all, &v.theme) { c.act(|d| theme(d, &k)); }
                    quiet(ui, "A theme colours the desk and the tools. The maps, your room and the city keep their own colours.");
                }
            }
        }
        self.kept = kept;
    }
    /// What was about to be allowed is asked for again after another tool was open.
    fn left(&mut self) { (self.review, self.confirm, self.folder) = (None, None, None); }
}
