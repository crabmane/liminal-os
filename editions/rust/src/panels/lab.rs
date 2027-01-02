//! Engineering Lab: each agent project's own Git repository and the checks agents may ask to run.
//! Nothing here pushes or deploys: work leaves the colony only as a patch file you export and apply
//! yourself. Counterpart of `src/ui/lab-panel.mjs`.
use super::parts::*;
use super::shared;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, js, json, Res, Value};
use liminal_harness::devtools::By;
use liminal_harness::{Harness, How};

const NAMED: usize = 5;
const COPY: &str = "lab:copy";
fn run_word(s: &str) -> &str { match s { "timeout" => "ran out of time", "cancelled" => "stopped", "error" => "could not run", s => s } }
fn at(ms: i64) -> String { format!("{} UTC", liminal_base::clock::iso(ms).get(..16).unwrap_or("").replace('T', " ")) }
fn exit(x: &Value) -> String { x["exitCode"].as_i64().map_or(String::new(), |e| format!(" (exit {e})")) }
/// What a commit leaves out for its size, each file by its name. Rounded up, as the harness does.
fn left_out(l: &[Value]) -> String {
    let size = |b: f64| if b >= 1_073_741_824.0 { format!("{} GB", (b / 1_073_741_824.0 * 100.0).ceil() / 100.0) } else { format!("{} MB", (b / 1_048_576.0 * 10.0).ceil() / 10.0) };
    let all: Vec<String> = l.iter().take(NAMED).map(|f| format!("{} ({})", shared::visible(s(f, "path")).0, size(f["bytes"].as_f64().unwrap_or(0.0)))).collect();
    format!("{} too large for a commit and left out: {}{}.", if l.len() == 1 { "1 file is".into() } else { format!("{} files are", l.len()) }, all.join(", "), if l.len() > NAMED { format!(" and {} more", l.len() - NAMED) } else { String::new() })
}
/// The command as it will run, each argument that is not plain in quotes.
pub fn shown(program: &str, args: &[String]) -> String {
    let plain = |a: &str| !a.is_empty() && a.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.:/\\=@+,".contains(&b));
    std::iter::once(program.to_owned()).chain(args.iter().map(|a| if plain(a) { a.clone() } else { js::stringify(&a.as_str().into()) })).collect::<Vec<_>>().join(" ")
}

pub fn start_repo(d: &mut Desk, project: &str) -> Res<String> { d.may()?; d.harness().start_repo(project)?; Ok("Repository started.".into()) }
/// Copies a repository in on a thread of its own: it can take minutes.
pub fn copy_repo(d: &mut Desk, project: &str, from: &str) -> Res<String> {
    d.may()?;
    let (folder, clock, project, from) = (d.stores().folder.join("harness"), d.clock.clone(), project.to_owned(), from.trim().to_owned());
    if !std::path::Path::new(&from).is_absolute() { fail!("Give the full path of a local repository folder."); }
    d.errand(COPY, move || Harness::open(&folder, clock, How { expire: false, attach: true })?.import_repo(&project, &from))?;
    Ok("Copying the repository. The window can be used meanwhile.".into())
}
pub fn copied(d: &mut Desk) -> Option<Res<String>> {
    Some(d.back(COPY)?.map(|x| { let n = n(&x, "pointers"); format!("Copied in on branch {}.{}", s(&x, "branch"), if n > 0 { format!(" {n} Git LFS file{}: the app runs no Git filters.", if n == 1 { " was left as a pointer file" } else { "s were left as pointer files" }) } else { String::new() }) }))
}
pub fn commit(d: &mut Desk, project: &str, message: &str) -> Res<String> {
    d.may()?;
    let x = d.harness().commit(project, &message.into(), &By { by: "user", author: None, agent: None, task: None })?.to_json();
    let big = list(&x, "tooBig");
    Ok(format!("Committed {} ({}).{}", s(&x, "short"), plural(n(&x, "files"), "file", "files"), if big.is_empty() { String::new() } else { format!(" {}", left_out(big)) }))
}
pub fn patch(d: &mut Desk, project: &str, path: &str) -> Res<String> {
    d.may()?;
    let x = d.harness().repo_patch(project)?;
    shared::save(path, s(&x, "text"), "write the patch")?;
    Ok(format!("{} exported{}", plural(n(&x, "commits"), "commit", "commits"), if x["uncommitted"] == true { "; uncommitted changes are not in the patch." } else { "." }))
}
#[derive(Clone)]
pub struct Check { pub id: Option<String>, pub name: String, pub program: String, pub args: String, pub timeout: String, pub ask: bool }
impl Default for Check { fn default() -> Self { Self { id: None, name: "test".into(), program: "npm".into(), args: "test".into(), timeout: "600".into(), ask: true } } }
impl Check { fn list(&self) -> Vec<String> { self.args.lines().map(|a| a.trim().to_owned()).filter(|a| !a.is_empty()).collect() } }
/// A check is a command that runs as the owner, so it is saved only after the exact command was shown
/// and confirmed.
pub fn save_check(d: &mut Desk, project: &str, x: &Check, confirmed: bool) -> Res<String> {
    d.may()?;
    if !confirmed { fail!("Read the exact command and confirm it first."); }
    let mut v = json!({ "name": x.name.trim(), "program": x.program.trim(), "args": x.list(), "timeoutSeconds": number(&x.timeout), "ask": x.ask });
    if x.id.is_none() { v["projectId"] = project.into(); }
    let c = d.harness().save_check(x.id.as_deref(), &v)?;
    Ok(format!("{} “{}”.", if x.id.is_some() { "Saved" } else { "Added" }, s(&c, "name")))
}
pub fn remove_check(d: &mut Desk, id: &str) -> Res<String> { d.may()?; d.harness().remove_check(id)?; Ok("Check removed.".into()) }
pub fn run_check(d: &mut Desk, id: &str) -> Res<(String, String)> {
    d.may()?;
    d.not_when_safe()?;
    if d.paused()? { fail!("Stop All is on. Resume dispatch first."); }
    let name = s(&d.harness().check(id)?, "name").to_owned();
    Ok((d.harness().run_check(id)?, format!("Running “{name}”.")))
}
pub fn stop_check(d: &mut Desk, run: &str, name: &str) -> Res<String> { d.may()?; d.harness().cancel_check(run)?; Ok(format!("Stopping “{name}”.")) }

struct View { projects: Vec<(String, String)>, project: String, repo: Value, log: Vec<Value>, checks: Vec<Value>, runs: Vec<Value> }
fn view(d: &Desk, project: &str) -> Res<View> {
    let h = d.harness();
    let projects: Vec<(String, String)> = h.projects()?.into_iter().map(|p| (p.id, p.name)).collect();
    let Some(project) = projects.iter().find(|p| p.0 == project).or(projects.first()).map(|p| p.0.clone()) else { return Ok(View { projects, project: String::new(), repo: Value::Null, log: vec![], checks: vec![], runs: vec![] }) };
    let repo = h.repo_status(&project)?;
    Ok(View { log: if repo["repo"] == true { h.repo_log(&project, 15)?.iter().map(|l| l.to_json()).collect() } else { vec![] }, checks: h.checks(Some(&project))?, runs: h.check_runs(None, Some(&project), 15)?, repo, projects, project })
}
#[derive(Default)]
pub struct Lab { kept: Kept<View>, project: String, from: String, file: String, diff: Option<Value>, message: String, path: String, form: Check, asked: bool, removing: Option<String>, open: Option<String> }
impl Tool for Lab {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if let Some(x) = c.hand.remove("lab") { if let Some(p) = x["project"].as_str() { *self = Self { project: p.into(), ..Self::default() }; } }
        if let Some(x) = copied(c.desk) { *c.say = x.unwrap_or_else(|e| e.0); }
        let copying = c.desk.out(COPY);
        if copying || c.desk.harness().checks_running() > 0 { ui.ctx().request_repaint_after(std::time::Duration::from_millis(200)); }
        quiet(ui, "Each agent project can keep its own Git repository inside its workspace. Agents read it with git_status, git_diff and git_log, and every commit they ask for waits for your approval. Checks are commands you define, such as a test run; agents can only ask to run one by name. Nothing is pushed or deployed: work leaves the colony as a patch file you export and apply in your own checkout.");
        let project = self.project.clone();
        let mut kept = std::mem::take(&mut self.kept);
        match kept.get(c.desk.stamp, || view(c.desk, &project)) {
            Err(e) => { ui.label(format!("This project could not be read. {e}")); }
            Ok(v) if v.projects.is_empty() => { quiet(ui, "There are no agent projects yet. Add one in Command Mode first."); c.door(ui, "Open Command Mode", "command"); }
            Ok(v) => {
                if let Some(p) = pick(ui, true, "Lab project", &v.projects, &v.project) { *self = Self { project: p, ..Self::default() }; return; }
                self.repo(ui, c, can, v, copying);
                self.checks(ui, c, can, v);
                self.runs(ui, c, can, v);
            }
        }
        if self.project == project { self.kept = kept; }
    }
}
impl Lab {
    fn repo(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View, copying: bool) {
        let (r, p) = (&v.repo, v.project.as_str());
        heading(ui, "Repository");
        if r["available"] != true { quiet(ui, "Git is not installed on this computer (or not on PATH). Install Git to use the repository tools; checks still work."); return; }
        if r["repo"] != true {
            quiet(ui, "This project has no repository yet. Start one from what is in its workspace now, or copy in a local repository: the copy keeps no remote and runs no hooks, and the original is never changed.");
            if main_button(ui, can && !copying, "Start a repository", "Start a repository") { c.act(|d| start_repo(d, p)); }
            line(ui, can, "Local repository to copy in", &mut self.from, 1000, "/home/you/code/project");
            if button(ui, can && !copying && !self.from.trim().is_empty(), "Copy in a local repository", "Copy in a local repository") { let from = self.from.clone(); c.act(|d| copy_repo(d, p, &from)); }
            if copying { ui.label("Copying."); }
            return;
        }
        quiet(ui, format!("Branch {} · {} since it started{}", r["branch"].as_str().unwrap_or("?"), plural(n(r, "commits"), "commit", "commits"), r["source"].as_str().map_or(String::new(), |x| format!(" · copied from {x}"))));
        let (changes, big, more) = (list(r, "changes"), list(r, "tooBig"), n(r, "more"));
        if changes.is_empty() { quiet(ui, if !list(r, "nested").is_empty() { "No other uncommitted changes." } else if !big.is_empty() { "No uncommitted changes that a commit would take." } else { "No uncommitted changes." }); }
        else {
            ui.strong(format!("Uncommitted changes ({})", changes.len() as i64 + more));
            exact(ui, &format!("{}{}", changes.iter().map(|x| format!("{}  {}", s(x, "code"), shared::visible(s(x, "path")).0)).collect::<Vec<_>>().join("\n"), if more > 0 { format!("\n{more} more") } else { String::new() }));
        }
        for f in list(r, "nested") { quiet(ui, format!("{}: nested repository, contents not checked", word(f))); }
        if !big.is_empty() { ui.label(left_out(big)); }
        line(ui, true, "Diff of one file (optional)", &mut self.file, 400, "All files, or one path");
        let label = if self.diff.is_some() { "Hide diff" } else { "Show diff" };
        if button(ui, true, label, label) { self.diff = if self.diff.is_some() { None } else { match c.desk.harness().repo_diff(p, Some(self.file.trim()).filter(|f| !f.is_empty())) { Ok(x) => Some(x), Err(e) => { *c.say = e.0; None } } }; }
        if let Some(x) = &self.diff {
            let big = list(x, "tooBig");
            if !big.is_empty() { ui.label(format!("Not in this diff: {}", left_out(big))); }
            if x["empty"] == true { quiet(ui, if big.is_empty() { "No changes against the last commit." } else { "Nothing else changed against the last commit." }); } else { shared::text(ui, &format!("{}\n\n{}", s(x, "stat"), s(x, "text"))); }
        }
        line(ui, can, "Commit message", &mut self.message, 500, "");
        if main_button(ui, can && !changes.is_empty() && !self.message.trim().is_empty(), "Commit changes", "Commit changes") { let m = self.message.clone(); if c.act(|d| commit(d, p, &m)) { self.message.clear(); self.diff = None; } }
        let some = n(r, "commits") > 0;
        line(ui, can && some, "Export the commits as a patch to", &mut self.path, 1000, "/home/you/project.patch");
        if button(ui, can && some && !self.path.trim().is_empty(), "Export patch", "Export patch") { let to = self.path.clone(); c.act(|d| patch(d, p, &to)); }
        quiet(ui, if some { "Apply it in your own checkout with git am." } else { "Commit something first; the patch holds the commits since the repository started." });
        if !v.log.is_empty() { ui.strong("Recent commits"); }
        for l in &v.log { ui.label(format!("{} · {} · {} · {}", s(l, "short"), at(n(l, "at")), s(l, "author"), s(l, "subject"))); }
    }
    fn checks(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View) {
        heading(ui, &format!("Checks ({})", v.checks.len()));
        quiet(ui, "A check runs as you, in the project folder, with a cleaned environment (no API keys or tokens) and a time limit. It is not a sandbox: only add commands you would run yourself. Adding or changing one asks you to confirm the exact command.");
        if v.checks.is_empty() { quiet(ui, "No checks yet. A common first one is “test”, which the Build, test, commit workflow runs."); }
        for x in &v.checks { card(ui, |ui| {
            let (id, name, last) = (s(x, "id"), s(x, "name"), &x["lastRun"]);
            ui.strong(name);
            quiet(ui, format!("{} · {} · {} s{}", s(x, "command"), if x["ask"] == true { "agents ask you first" } else { "agents run it without asking" }, n(x, "timeoutSeconds"), if x["resolved"].is_null() { " · program not found on PATH" } else { "" }));
            quiet(ui, if last.is_null() { "Not run yet.".into() } else { format!("Last run: {}{} · {}", run_word(s(last, "status")), exit(last), at(n(last, "startedAt"))) });
            ui.horizontal(|ui| {
                if main_button(ui, can, "Run now", &format!("Run now: {name}")) { let mut run = None; if c.act(|d| { let (r, said) = run_check(d, id)?; run = Some(r); Ok(said) }) { self.open = run; } }
                if button(ui, can, "Edit", &format!("Edit {name}")) { self.asked = false; self.form = Check { id: Some(id.into()), name: name.into(), program: s(x, "program").into(), args: list(x, "args").iter().map(word).collect::<Vec<_>>().join("\n"), timeout: n(x, "timeoutSeconds").to_string(), ask: x["ask"] == true }; }
                if self.removing.as_deref() == Some(id) { if button(ui, can, "Remove for good", &format!("Remove {name} for good")) { c.act(|d| remove_check(d, id)); self.removing = None; } }
                else if button(ui, can, "Remove", &format!("Remove {name}")) { self.removing = Some(id.into()); }
            });
        }); }
        card(ui, |ui| {
            let f = &mut self.form;
            let new = f.id.is_none();
            ui.strong(if new { "Add a check".into() } else { format!("Change “{}”", f.name) });
            let mut changed = line(ui, can, "Check name", &mut f.name, 32, "test").changed();
            changed |= line(ui, can, "Program", &mut f.program, 64, "npm, node, python, cargo…").changed();
            changed |= paragraph(ui, can, "Arguments, one per line", &mut f.args, 4200, "", 3).changed();
            changed |= line(ui, can, "Time limit in seconds", &mut f.timeout, 4, "").changed();
            changed |= ui.add_enabled(can, egui::Checkbox::new(&mut f.ask, "Agents must ask me before each run")).changed();
            if changed { self.asked = false; }
            quiet(ui, "Name the program only; it is found on your PATH, never in the project folder.");
            if !self.asked {
                let label = if new { "Add check" } else { "Save changes" };
                ui.horizontal(|ui| { if main_button(ui, can, label, label) { self.asked = true; } if !new && button(ui, true, "Cancel", "Cancel the change") { self.form = Check::default(); } });
                return;
            }
            let project = v.projects.iter().find(|p| p.0 == v.project).map_or("this project", |p| p.1.as_str());
            ui.strong(format!("{} the check “{}” for {project}?", if new { "Add" } else { "Change" }, f.name.trim()));
            shared::text(ui, &format!("Command: {}", shown(f.program.trim(), &f.list())));
            ui.label(format!("It runs as you, in the project folder, not in a sandbox. {} Time limit {} s.", if f.ask { "Agents must ask you before every run." } else { "Agents may run it without asking you." }, f.timeout.trim()));
            let (form, label) = (f.clone(), if new { "Yes, add this check" } else { "Yes, save this change" });
            ui.horizontal(|ui| {
                if button(ui, true, "Keep as it was", "Keep the checks as they were") { self.asked = false; *c.say = "Nothing saved.".into(); }
                if main_button(ui, can, label, label) { self.asked = false; if c.act(|d| save_check(d, &v.project, &form, true)) { self.form = Check::default(); } }
            });
        });
    }
    fn runs(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, v: &View) {
        heading(ui, "Recent check runs");
        if v.runs.is_empty() { quiet(ui, "No runs yet."); }
        for r in &v.runs {
            let (id, name) = (s(r, "id"), s(r, "name"));
            // One check runs many times and only the newest are listed, so a run is named by its start and id.
            let called = format!("{name} of {} ({})", when(&c.desk.clock, n(r, "startedAt")), js::head(id, 6));
            let on = self.open.as_deref() == Some(id);
            ui.label(format!("{name} · {}{} · {} · started by {}", run_word(s(r, "status")), exit(r), at(n(r, "startedAt")), match s(r, "by") { "user" => "you", "agent" => "an agent", _ => "a workflow" }));
            ui.horizontal(|ui| {
                if button(ui, true, if on { "Hide output" } else { "Output" }, &format!("{} of {called}", if on { "Hide output" } else { "Output" })) { self.open = if on { None } else { Some(id.into()) }; }
                if r["status"] == "running" && button(ui, can, "Stop", &format!("Stop {called}")) { c.act(|d| stop_check(d, id, name)); }
            });
            if on { shared::text(ui, if s(r, "output").is_empty() { "(no output yet)" } else { s(r, "output") }); }
        }
    }
}
