//! Media Studio: scripts, subtitles and other texts written here, and images, videos and sounds made with
//! another program. Nothing here makes, shows, plays or publishes one: a file is told by facts about it, and
//! your approval is for exactly one text or one file. Counterpart of `src/ui/studio-panel.mjs`.
//!
//! What reads a file whole runs on a thread of its own, for a video can take minutes: bringing one in,
//! registering, verifying, and sending or approving a file. A file is named by its path here, where the
//! original asks the system's own dialog.
use super::parts::*;
use super::shared::{self, robot};
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, json, Fail, Res, Value};
use liminal_harness::index::Agent;
use liminal_harness::media::{FILE, TEXT};
use liminal_harness::media_files::{self, type_of};
use liminal_harness::Harness;
use std::collections::{HashMap, HashSet};

/// One file is read or copied at a time, by the studio and by the Campaign Desk.
pub const BUSY: &str = "media";
const VERSIONS: usize = 50;
const FIXED: [&str; 10] = ["new production", "Start a production", "New production project", "New production kind", "New production name", "New production brief", "Save new production", "Campaign Desk", "Executive Headquarters", "Stop bringing the file in"];
fn forms(n: &str) -> Vec<String> {
    let mut v: Vec<String> = ["Open", "Close", "Change", "Name of", "Brief of", "Text of", "Save", "Reason to send back", "Use the proposal for", "Drop the proposal for", "Agent to draft", "Request for the draft of", "Ask for a draft of", "Ask an agent for a draft of", "Look for files for", "File to register for", "Register the picked file for", "File to bring in for", "Bring in a file for", "Earlier versions of", "Remove", "Keep"].iter().map(|w| format!("{w} {n}")).collect();
    v.extend([format!("Leave {n} as it is"), format!("Send {n} for review"), format!("Approve {n} as this text"), format!("Approve {n} as this file"), format!("Send {n} back to draft"), format!("Remove {n} for good")]);
    v
}
/// The name each production's controls carry, over all of them, so a list of some calls each what the studio calls it.
pub fn production_names(all: &[Value]) -> HashMap<String, String> { name_all(all.iter().map(|p| (s(p, "id"), s(p, "name"))), &FIXED, forms) }
pub fn kind(k: &str) -> &str { match k { "script" => "Script", "storyboard" => "Storyboard", "subtitles" => "Subtitles", "carousel" => "Carousel copy", "voice_script" => "Voice script", "image" => "Image", "thumbnail" => "Thumbnail", "video" => "Video", "audio" => "Sound file", k => k } }
fn found(k: &str) -> &str { match k { "image" | "thumbnail" => "image", "audio" => "sound file", k => k } }
pub fn typed(t: &str) -> String { type_of(t).map_or(t.to_owned(), |x| format!("{} {}", x.label, if x.kind == "audio" { "sound" } else { x.kind })) }
pub fn now(k: &str) -> &str { match k { "as_registered" => "as registered, by its size and date", "moved_on" => "not known to be the registered file", "missing" => "not there now", k => k } }
pub fn size(b: i64) -> String { let f = b as f64; if b < 1024 { format!("{b} bytes") } else if b < 1_048_576 { format!("{:.1} KB", f / 1024.0) } else if b < 1_073_741_824 { format!("{:.1} MB", f / 1_048_576.0) } else { format!("{:.2} GB", f / 1_073_741_824.0) } }
fn state(k: &str) -> &str { match k { "draft" => "Draft", "review" => "In review", "approved" => "Approved", k => k } }
fn is_file(p: &Value) -> bool { FILE.contains(&s(p, "kind")) }
fn place(p: &str) -> String { shared::visible(p).0 }
fn drafting(p: &Value) -> bool { let t = s(p, "proposalTaskStatus"); !t.is_empty() && !["done", "failed", "cancelled"].contains(&t) }
fn draft_word(p: &Value) -> String {
    let who = format!("{}{}", p["writingBy"].as_str().unwrap_or("An agent"), robot(p["writingScripted"] == true));
    match s(p, "proposalTaskStatus") { "queued" => format!("{who} is asked for a draft, and the task waits for its turn"), "running" => format!("{who} is writing a draft"), "approval" => format!("{who}’s task for a draft waits for your approval of a step"), "waiting" => format!("{who}’s task for a draft waits for other work to end"), t => format!("{who} is asked for a draft (task {t})") }
}

// What the page does

pub fn create(d: &mut Desk, x: &Value) -> Res<(String, String)> { d.may()?; let y = d.harness().create_production(x)?; Ok((s(&y, "id").into(), format!("Started “{}”, a draft.", s(&y, "name")))) }
pub fn change(d: &mut Desk, id: &str, x: &Value, rev: &Value) -> Res<String> {
    d.may()?;
    let was = item(d.harness(), id)?;
    let y = d.harness().update_production(&id.into(), x, rev)?;
    Ok(if y["revision"] == was["revision"] { "Nothing changed." } else if y["state"] == was["state"] { "Saved." } else if was["state"] == "approved" { "Saved. It is a draft again: the approval was for the earlier text." } else { "Saved. It is a draft again: the review was of the earlier text." }.into())
}
fn item(h: &Harness, id: &str) -> Res<Value> { h.production(&id.into()) }
pub fn remove(d: &mut Desk, id: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let file = is_file(&item(d.harness(), id)?);
    let n = d.harness().remove_production(&id.into(), rev)? as i64;
    Ok(format!("Production removed{}{}", if file { ". Its files were left where they are." } else { ", with its text." }, if n > 0 { format!(" {} cancelled.", plural(n, "task that was writing a draft for it was", "tasks that were writing drafts for it were")) } else { String::new() }))
}
/// `sha` is the hash that was on the screen. A file is read whole again, on a thread; `version` is 0 for a text.
pub fn submit(d: &mut Desk, id: &str, sha: &Value, version: i64, rev: &Value) -> Res<String> {
    d.may()?;
    if version == 0 { d.harness().submit_production(&id.into(), &json!({ "sha": sha }), rev)?; return Ok("In review, for the text as it is now.".into()); }
    let (id, sha, rev) = (id.to_owned(), sha.clone(), rev.clone());
    shared::away(d, BUSY, move |h| { h.submit_production(&id.into(), &json!({ "sha": sha }), &rev)?; Ok(format!("In review, for version {version} as it is now.")) })?;
    Ok("Reading the file whole before it goes to review.".into())
}
pub fn approve(d: &mut Desk, id: &str, sha: &Value, file: bool, rev: &Value) -> Res<String> {
    d.may()?;
    if !file { d.harness().approve_production(&id.into(), &json!({ "sha": sha }), rev)?; return Ok("Approved, for exactly this text. Nothing was published.".into()); }
    let (id, sha, rev) = (id.to_owned(), sha.clone(), rev.clone());
    shared::away(d, BUSY, move |h| { h.approve_production(&id.into(), &json!({ "sha": sha }), &rev)?; Ok("Approved, for exactly this file: it was read whole just now. Nothing was published.".into()) })?;
    Ok("Reading the file whole. It is approved only if it is still the one you looked at.".into())
}
pub fn send_back(d: &mut Desk, id: &str, why: Option<&str>, rev: &Value) -> Res<String> {
    d.may()?;
    d.harness().send_production_back(&id.into(), &why.map_or(json!({}), |w| json!({ "note": w })), rev)?;
    Ok(if why.is_some() { "A draft again." } else { "A draft again. The approval has ended." }.into())
}
pub fn proposal(d: &mut Desk, id: &str, rev: &Value, take: bool) -> Res<String> {
    d.may()?;
    if take { d.harness().use_production_proposal(&id.into(), rev)?; return Ok("The proposal is now the text. It is still a draft.".into()); }
    d.harness().drop_production_proposal(&id.into(), rev)?;
    Ok("Proposal dropped.".into())
}
pub fn ask(d: &mut Desk, id: &str, agent: &str, what: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let h = d.harness().ask_production_draft(&id.into(), &json!({ "agentId": agent, "ask": what }), rev)?["handed"].clone();
    let g = |k: &str| n(&h, k);
    // What a task's goal has no room for is left out, and the owner is told how much.
    let left: Vec<String> = [
        (g("brief") < g("briefOf")).then(|| format!("the first {} of {} characters of the brief", g("brief"), g("briefOf"))),
        (g("draft") < g("draftOf")).then(|| if g("draft") > 0 { format!("the first {} of {} characters of the text so far", g("draft"), g("draftOf")) } else { "none of the text so far".into() }),
        (g("notes") < g("notesOf")).then(|| if g("notes") > 0 { format!("{} of {}", g("notes"), plural(g("notesOf"), "brand note", "brand notes")) } else { "no brand notes".into() }),
    ].into_iter().flatten().collect();
    Ok(format!("Asked. The draft is shown here as a proposal when the task ends.{}", if left.is_empty() { String::new() } else { format!(" There was not room for everything: the agent was handed {}.", left.join(", and ")) }))
}
/// What registering did, by what the store answers: the same contents are never listed twice.
fn registered(was: &str, y: &Value) -> String {
    let (r, v) = (&y["registered"], n(&y["registered"], "version"));
    let again = match was { "draft" => "", "approved" => " It is a draft again: the approval was for another file.", _ => " It is a draft again." };
    match s(r, "result") {
        "registered" => format!("Registered as version {v}.{again}"),
        "again" => format!("These contents were registered here before. They are the newest again, as version {v}.{again}"),
        how => format!("These contents are registered here already, as version {v}.{}", if how == "moved" { format!(" Its place is now {}.", list(y, "assets").iter().find(|a| a["id"] == r["assetId"]).map_or(String::new(), |a| place(s(a, "path")))) } else { String::new() }),
    }
}
pub fn register(d: &mut Desk, id: &str, path: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let (id, path, rev) = (id.to_owned(), path.to_owned(), rev.clone());
    shared::away(d, BUSY, move |h| { let was = item(h, &id)?; Ok(registered(s(&was, "state"), &h.register_media(&id.as_str().into(), &json!({ "path": path }), &rev)?)) })?;
    Ok("Reading the file whole to register it.".into())
}
/// Copies a file into the project and registers it. The file that is named stays where it is.
pub fn bring(d: &mut Desk, id: &str, from: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let from = shared::whole(from)?;
    let was = item(d.harness(), id)?;
    if was["revision"] != *rev { fail!("This changed since you opened it. Reload and try again."); }
    let all = std::fs::metadata(&from).map_or(0, |m| m.len()) as i64;
    let (id, rev, st) = (id.to_owned(), rev.clone(), s(&was, "state").to_owned());
    shared::away(d, BUSY, move |h| {
        let got = h.bring_in_media(&id.as_str().into(), &from.to_string_lossy(), media_files::LIMITS)?;
        match h.register_media(&id.as_str().into(), &json!({ "path": got.rel }), &rev) {
            Ok(y) => Ok(registered(&st, &y)),
            Err(e) if !got.already => Err(Fail::new(format!("{} The copy is in the project as {} and can be registered from the list of its files.", e.0, place(&got.rel)))),
            Err(e) => Err(e),
        }
    })?;
    Ok(format!("Bringing the file in.{}", if all > 0 { format!(" It holds {}.", size(all)) } else { String::new() }))
}
pub fn verify(d: &mut Desk, asset: &str) -> Res<String> {
    d.may()?;
    let asset = asset.to_owned();
    shared::away(d, BUSY, move |h| {
        let y = h.verify_media(&asset.into())?;
        let (at, v) = (place(s(&y, "path")), n(&y, "version"));
        Ok(match s(&y, "state") { "same" => format!("Read whole: {at} holds exactly what was registered as version {v}."), "missing" => format!("There is no file at {at} now."), _ => other(&y, &item(h, s(&y, "productionId"))?) })
    })?;
    Ok("Reading the file whole.".into())
}
/// Another thing than the registered file is at its place. What is said to do is what the store would take.
fn other(y: &Value, p: &Value) -> String {
    let (at, v, full, all) = (place(s(y, "path")), n(y, "version"), y["full"] == true, list(p, "assets"));
    let mine = if all.iter().any(|a| a["id"] == y["assetId"] && a["approved"] == true) { " Your approval is not for it." } else { "" };
    if y["found"].is_null() { return format!("What is at {at} now was not read: it is a folder, a link, an empty file or one that is too large. It is not version {v}.{mine} Put the registered file back{}", if full { "." } else { ", or register another one." }); }
    let newest = all.first().map_or(0, |a| n(a, "version"));
    if let Some(h) = y["holds"].as_i64() {
        return format!("Read whole: {at} holds what was registered as version {h}, not version {v}.{mine}{}", if h == newest { format!(" Version {h} is the newest.") } else if full { format!(" Put the file of version {v} back.") } else { format!(" The newest is version {newest}. Put its file back, or register this one to make it the newest again.") });
    }
    format!("Read whole: {at} does not hold what was registered as version {v}.{mine}{}", if full { " Put the registered file back: this production keeps no more versions." } else if y["canRegister"] == true { " Register it to make it a new version." } else { " What is there now is not a file this production takes. Put the registered file back, or register another one." })
}
pub fn done(d: &mut Desk, key: &str) -> Option<Res<String>> { shared::done(d, key) }
/// What was read or copied meanwhile, said by whichever of the two pages is open.
pub fn tend(ui: &mut Ui, c: &mut Ctx<'_>) -> bool {
    if let Some(x) = done(c.desk, BUSY) { *c.say = x.unwrap_or_else(|e| e.0); }
    let busy = c.desk.out(BUSY);
    if busy {
        ui.ctx().request_repaint_after(std::time::Duration::from_millis(200));
        let so_far = media_files::brought_so_far() as i64;
        ui.label(if so_far > 0 { format!("Bringing a file in: {} copied so far.", size(so_far)) } else { "Reading a file. The window can be used meanwhile.".into() });
        if so_far > 0 && button(ui, true, "Stop bringing the file in", "Stop bringing the file in") { media_files::stop_bring_ins(); }
    }
    busy
}

struct View { all: Vec<Value>, names: HashMap<String, String>, open: Value, agents: Vec<Agent>, projects: Vec<(String, String)>, routes: Vec<Value>, tools: Value }
fn view(d: &Desk, open: Option<&str>) -> Res<View> {
    let h = d.harness();
    let all = h.productions()?;
    Ok(View { names: production_names(&all), all, open: open.and_then(|o| item(h, o).ok()).unwrap_or_default(), agents: h.agents()?, projects: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect(), routes: h.routes()?, tools: h.media_tools() })
}
#[derive(Default)]
pub struct Studio { kept: Kept<View>, open: Option<String>, edit: bool, confirm: bool, /** The files found for the open production, looked for when asked. */ found: Option<Value>, forms: HashMap<String, Form>, words: Form, new: Form }
impl Studio {
    fn show(&mut self, id: Option<String>) { self.open = id; self.edit = false; self.confirm = false; self.found = None; self.words.clear(); self.kept.forget(); }
    fn about(ui: &mut Ui, c: &mut Ctx<'_>, a: &Value, name: &str, busy: bool) { card(ui, |ui| {
        let v = n(a, "version");
        ui.strong(format!("Version {v}"));
        quiet(ui, [typed(s(a, "type")), size(n(a, "bytes")), place(s(a, "path")), format!("registered {}", when(&c.desk.clock, n(a, "registeredAt"))), if a["approved"] == true { "the approved version".into() } else { String::new() }, if n(a, "attached") > 0 { format!("attached to {}", plural(n(a, "attached"), "campaign piece", "campaign pieces")) } else { String::new() }].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · "));
        ui.label(match s(a, "now") { "as_registered" => format!("The file is {}. That is a comparison, not a proof: Verify reads the whole file.", now("as_registered")), "missing" => format!("The file is {}.", now("missing")), k => format!("The file is {}: its size or date is another one, nobody has read it since a backup was restored, or reading it found other contents. Verify reads the whole file and tells which.", now(k)) });
        quiet(ui, format!("Hash of version {v}:"));
        exact(ui, s(a, "sha256"));
        let label = format!("Verify {name}, version {v}");
        if button(ui, c.can() && !busy, &label, &label) { c.act(|d| verify(d, s(a, "id"))); }
    }); }
    fn file(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str, busy: bool) {
        let (can, x, all) = (c.can() && !busy, &v.open, list(&v.open, "assets"));
        let (id, st, full) = (s(x, "id"), s(x, "state"), all.len() >= VERSIONS);
        let approved = all.iter().find(|a| a["approved"] == true);
        ui.strong("The file");
        quiet(ui, "There is no preview: the app does not show or play a file. It tells you the type by its first bytes, the size, the date and a hash of the whole contents. It does not know a length, a picture size or a sound level.");
        match all.first() { None => { ui.label("No file yet."); } Some(a) => Self::about(ui, c, a, name, busy) }
        if all.len() > 1 { fold(ui, ("older", id), format!("Earlier versions of {name}"), false, |ui| for a in &all[1..] { Self::about(ui, c, a, name, busy); }); }
        if st == "approved" {
            let v = approved.map_or("?".into(), |a| n(a, "version").to_string());
            ui.label(if x["approvalHolds"] == true { format!("Approved {}, for exactly version {v}. The file is read again whenever the approval is used.", when(&c.desk.clock, n(x, "approvedAt"))) }
                else if approved.is_some_and(|a| a["now"] == "missing") { format!("The approval was for version {v}, and that file is not there now. Put it back{}", if full { "." } else { ", or register another file and have it approved." }) }
                else { format!("The approval was for version {v}, and the file is {}. Verify it: if it holds other contents, the approval is not for them.", now("moved_on")) });
        }
        ui.strong("Another file");
        if full { ui.label(format!("This production has {VERSIONS} versions, which is as many as it keeps. Start another production for the next file.")); return; }
        quiet(ui, format!("Look for files the project’s folder already holds, or bring one in from anywhere on this computer: it is copied into the folder media/ of the project, and the file you name stays where it is.{}{}", match st { "draft" => "", "approved" => " Other contents make this a draft again, and end the approval.", _ => " Other contents make this a draft again." }, if all.first().is_some_and(|a| n(a, "attached") > 0) { " A campaign piece keeps the version it has." } else { "" }));
        let what = found(s(x, "kind"));
        let none = |f: &Value| format!("No {what}{} was found", if n(f, "leftOut") + n(f, "tooLarge") > 0 { " that can be registered" } else { "" });
        let label = format!("Look for files for {name}");
        if button(ui, true, &label, &label) { match c.desk.harness().media_candidates(&id.into()) {
            Ok(f) => { let k = list(&f, "files").len() as i64; *c.say = if k > 0 { format!("{} found.", plural(k, "file", "files")) } else { format!("{}.", none(&f)) }; self.found = Some(f); }
            Err(e) => *c.say = e.0,
        } }
        let f = self.forms.entry(id.into()).or_default();
        let mut forget = false;
        if let Some(got) = &self.found {
            let files = list(got, "files");
            if files.is_empty() { ui.label(format!("{} in the project’s folder. A file is known by its first bytes, not by its name.", none(got))); }
            else {
                let which = f.pick(ui, can, &format!("File to register for {name}"), &options(files.iter().map(|x| (s(x, "rel"), format!("{} · {} · {} · {}", place(s(x, "rel")), typed(s(x, "type")), size(n(x, "bytes")), when(&c.desk.clock, n(x, "mtimeMs")))))), "");
                let label = format!("Register the picked file for {name}");
                forget = main_button(ui, can, &label, &label) && c.act(|d| register(d, id, &which, &x["revision"]));
            }
            // Counted and never listed: they are there, and they could not be registered from where they are.
            let some = |k: i64| plural(k, &format!("{what} is"), "files of this kind are");
            if n(got, "leftOut") > 0 { ui.label(format!("{} in the folder under a name, or in a folder with a name, that this app cannot use. Rename what has it, or bring the file in: the copy gets a name that works.", some(n(got, "leftOut")))); }
            if n(got, "tooLarge") > 0 { ui.label(format!("{} in the folder and too large to register. Make a smaller one.", some(n(got, "tooLarge")))); }
            if got["more"] == true { quiet(ui, "The folder holds more than was looked through or is listed. A file that is not here can be brought in."); }
        }
        let from = f.line(ui, can, &format!("File to bring in for {name}"), 1000, "", "/home/you/pictures/atrium.png");
        let label = format!("Bring in a file for {name}");
        if button(ui, can && !from.trim().is_empty(), &label, &label) && c.act(|d| bring(d, id, &from, &x["revision"])) { forget = true; }
        if forget { f.clear(); self.found = None; }
        quiet(ui, format!("No agent can make this file: nothing that makes {} is connected to this app.", match what { "sound file" => "a sound", "video" => "a video", _ => "an image" }));
    }
    fn asking(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str, f: &mut Form) {
        let (can, x, id, rev) = (c.can(), &v.open, s(&v.open, "id"), &v.open["revision"]);
        let (draft, waits) = (x["state"] == "draft", !s(x, "proposal").is_empty());
        if drafting(x) { quiet(ui, format!("{}.{}", draft_word(x), if !draft { " It is taken only if this is a draft when the task ends." } else if waits { " The proposal below stays until that draft arrives." } else { "" })); }
        else if ["failed", "cancelled"].contains(&s(x, "proposalTaskStatus")) { quiet(ui, format!("The last task for a draft {} and left nothing to use.", if x["proposalTaskStatus"] == "failed" { "failed" } else { "was cancelled" })); }
        if waits {
            let by = x["proposalBy"].as_str().map_or("a writer the record does not name (counted as scripted, not AI)".into(), |b| format!("{b}{}", robot(x["proposalScripted"] == true)));
            ui.label(format!("Proposal by {by}. It is not the text until you use it{}:", if draft && !s(x, "body").is_empty() { ", and then it takes the place of the text above" } else { "" }));
            shared::text(ui, s(x, "proposal"));
            ui.horizontal_wrapped(|ui| {
                let label = format!("Use the proposal for {name}");
                if draft && main_button(ui, can, &label, &label) { c.act(|d| proposal(d, id, rev, true)); }
                let label = format!("Drop the proposal for {name}");
                if button(ui, can, &label, &label) { c.act(|d| proposal(d, id, rev, false)); }
            });
        }
        if !draft || drafting(x) { return; }
        if v.agents.is_empty() { quiet(ui, "There is no agent to ask for a draft yet."); return; }
        fold(ui, ("ask", id), format!("Ask an agent for a draft of {name}"), false, |ui| {
            quiet(ui, format!("A real task in the production’s project. The agent is handed the brief, the text so far and your three newest active brand notes from headquarters, each shortened if it is long, as quoted data. Its report is shown here as a proposal. No picture, video or sound is made.{}", if waits { " The proposal that waits now stays until the new one arrives." } else { "" }));
            let agent = f.pick(ui, can, &format!("Agent to draft {name}"), &options(v.agents.iter().map(|a| (&a.id, shared::agent_word(&a.name, a.scripted, shared::off(&v.routes, &a.id))))), "");
            let what = f.line(ui, can, &format!("Request for the draft of {name}"), 1000, "", "tone, length, what to stress");
            let goes = shared::goes_word(shared::off(&v.routes, &agent), "the brief, the text so far, your brand notes and what you ask for");
            if !goes.is_empty() { ui.label(goes); }
            let label = format!("Ask for a draft of {name}");
            if main_button(ui, can, &label, &label) && c.act(|d| ask(d, id, &agent, &what, rev)) { f.clear(); }
        });
    }
    /// Sending for review, approving and changing. What stands in the way of a step is said instead of it.
    fn steps(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str, busy: bool) {
        let (can, x, id, rev, file) = (c.can(), &v.open, s(&v.open, "id"), &v.open["revision"], is_file(&v.open));
        let (st, newest) = (s(x, "state"), list(x, "assets").first());
        let ready = if file { newest.is_some_and(|a| a["now"] == "as_registered") } else { !s(x, "body").is_empty() };
        let version = newest.map_or(0, |a| n(a, "version"));
        let full = list(x, "assets").len() >= VERSIONS;
        let missing = match newest {
            _ if !file => "Write the text first: there is nothing to look at yet.".into(),
            None => "Register a file first: there is nothing to look at yet.".into(),
            Some(a) if a["now"] == "missing" => format!("The newest file is not there now. Put it back{} before going on.", if full { "" } else { ", or register another one" }),
            _ => format!("The newest file is {}. Verify it first. If it holds other contents, {}put the file of version {version} back.", now("moved_on"), if full { "" } else { "register them, or " }),
        };
        let f = self.forms.entry(id.into()).or_default();
        if st != "approved" && !ready { quiet(ui, missing); }
        if st == "draft" && ready {
            if drafting(x) { quiet(ui, "An agent’s task for a draft is still open. Its draft is taken only if this is a draft when the task ends."); }
            let label = format!("Send {name} for review");
            if button(ui, can && !(file && busy), &label, &label) { c.act(|d| submit(d, id, &x["sha"], if file { version } else { 0 }, rev)); }
        }
        if st == "review" {
            if let Some(w) = (!file).then(|| shared::hidden_word(s(x, "body"), true)).flatten() { ui.label(w); }
            let why = f.line(ui, can, &format!("Reason to send back {name}"), 300, "", "what to change");
            ui.horizontal_wrapped(|ui| {
                let label = format!("Approve {name} as this {}", if file { "file" } else { "text" });
                if ready && main_button(ui, can && !(file && busy), &label, &label) { c.act(|d| approve(d, id, &x["sha"], file, rev)); }
                let label = format!("Send {name} back to draft");
                if button(ui, can, &label, &label) && c.act(|d| send_back(d, id, Some(&why), rev)) { f.clear(); }
            });
        }
        ui.horizontal_wrapped(|ui| {
            let label = format!("Send {name} back to draft");
            if st == "approved" && button(ui, can, &label, &label) { c.act(|d| send_back(d, id, None, rev)); }
            let label = format!("Change {name}");
            if button(ui, can, &label, &label) { self.edit = true; self.confirm = false; }
        });
    }
    fn editing(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, x: &Value, name: &str) { card(ui, |ui| {
        let (can, file) = (c.can(), is_file(x));
        let since = self.words.began(&x["revision"]);
        if !file && x["state"] != "draft" { quiet(ui, "A new text is a new thing to approve: this becomes a draft again. A new name or brief does not change that."); }
        let w = &mut self.words;
        let mut next = json!({ "name": w.line(ui, can, &format!("Name of {name}"), 120, s(x, "name"), ""), "brief": w.area(ui, can, &format!("Brief of {name}"), 4000, s(x, "brief"), "what it is for and what it must say or show") });
        if !file { next["body"] = w.area(ui, can, &format!("Text of {name}"), 100_000, s(x, "body"), "").into(); }
        w.moved(ui, &x["revision"], name);
        ui.horizontal_wrapped(|ui| {
            let label = format!("Save {name}");
            if main_button(ui, can, &label, &label) && c.act(|d| change(d, s(x, "id"), &next, &since)) { self.edit = false; self.words.clear(); }
            let label = format!("Leave {name} as it is");
            if button(ui, true, &label, &label) { self.edit = false; self.words.clear(); }
        });
    }); }
    /// Answers true when the production was closed or removed.
    fn one(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, name: &str, busy: bool) -> bool {
        let x = &v.open;
        if !s(x, "brief").is_empty() { quiet(ui, "Brief:"); shared::text(ui, s(x, "brief")); }
        if !s(x, "note").is_empty() && x["state"] == "draft" { ui.label(format!("Sent back: {}", s(x, "note"))); }
        if is_file(x) { self.file(ui, c, v, name, busy); }
        else {
            ui.strong("The text");
            if s(x, "body").is_empty() { quiet(ui, "No text yet."); } else { shared::text(ui, s(x, "body")); }
            if x["state"] == "approved" { ui.label(format!("Approved {}, for exactly this text. A new text ends the approval.", when(&c.desk.clock, n(x, "approvedAt")))); }
            if x["state"] == "review" { quiet(ui, "Approving is for exactly the text above, character for character."); }
            if x["kind"] == "subtitles" { quiet(ui, "Subtitles are read when you send them for review and again when you approve them: every cue needs times that can be read. SRT and WebVTT are taken."); }
            Self::asking(ui, c, v, name, self.forms.entry(s(x, "id").into()).or_default());
        }
        if self.edit { self.editing(ui, c, x, name); } else { self.steps(ui, c, v, name, busy); }
        let (out, held) = (n(x, "published"), n(x, "attached") - n(x, "published"));
        let piece = |k: i64| if k == 1 { "a campaign piece".to_owned() } else { format!("{k} campaign pieces") };
        if held > 0 { quiet(ui, format!("A file of this production is attached to {}, so it cannot be removed. Detach it at the Campaign Desk first.", piece(held))); }
        // A piece recorded as published keeps its files as they went out: there is no Detach for it.
        if out > 0 { quiet(ui, format!("A file of this production is {}part of {} recorded as published, and stays there as it went out. The production can be removed only after {} removed at the Campaign Desk.", if held > 0 { "also " } else { "" }, piece(out), if out == 1 { "that piece is" } else { "those pieces are" })); }
        let mut gone = false;
        ui.horizontal_wrapped(|ui| {
            let label = format!("Close {name}");
            gone |= button(ui, true, &label, &label);
            if n(x, "attached") > 0 { return; }
            if self.confirm {
                let label = format!("Remove {name} for good");
                gone |= button(ui, c.can(), &label, &label) && c.act(|d| remove(d, s(x, "id"), &x["revision"]));
                let label = format!("Keep {name}");
                if button(ui, true, &label, &label) { self.confirm = false; }
            } else { let label = format!("Remove {name}"); if button(ui, c.can(), &label, &label) { self.confirm = true; self.edit = false; } }
        });
        gone
    }
}
impl Tool for Studio {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let (can, open) = (c.can(), self.open.clone());
        let busy = tend(ui, c);
        let mut kept = std::mem::take(&mut self.kept);
        let v = match kept.get(c.desk.stamp, || view(c.desk, open.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("The productions could not be read. {e}")); return; } };
        // What was typed for a production goes when it goes.
        let live: HashSet<&str> = v.all.iter().map(|x| s(x, "id")).collect();
        self.forms.retain(|k, _| live.contains(k.as_str()));
        ui.label("Scripts, storyboards, subtitles, carousel copy and voice scripts are written here. The app makes no image, no video and no voice itself: you make the file with another program and register it here. Nothing here is published.");
        quiet(ui, "Your approval is for exactly one text or one file, known by its hash. Another text, or other contents in the file, is another thing to approve. An agent’s draft is a proposal you use or drop; it approves nothing.");
        heading(ui, &format!("Productions ({})", v.all.len()));
        if v.all.is_empty() { quiet(ui, "None yet. Start one below."); }
        let (mut to, mut stay) = (None, true);
        for p in &v.all { card(ui, |ui| {
            let (id, name, file) = (s(p, "id"), v.names[s(p, "id")].as_str(), is_file(p));
            let shown = open.as_deref() == Some(id) && !v.open.is_null();
            ui.strong(s(p, "name"));
            // A row knows what the record says. Whether an approved file is still that file takes a look at it, which opening the production does.
            let word = if p["state"] != "approved" { state(s(p, "state")) } else if shown { if v.open["approvalHolds"] == true { "Approved" } else if list(&v.open, "assets").iter().any(|a| a["approved"] == true && a["now"] == "missing") { "Approved, but the file is not there now" } else { "Approved, but what is at the file’s place is not known to be the approved file" } } else if file { "Approved (open it to see whether the file is still the approved one)" } else { "Approved" };
            quiet(ui, [kind(s(p, "kind")).to_owned(), word.to_owned(), p["projectName"].as_str().map_or(String::new(), |x| format!("project {x}")), if file { if n(p, "versions") > 0 { plural(n(p, "versions"), "version", "versions") } else { "no file yet".into() } } else if p["written"] == true { String::new() } else { "no text yet".into() },
                if n(p, "attached") > 0 { "attached to a campaign piece".into() } else { String::new() }, if drafting(p) { draft_word(p) } else { String::new() }, if p["proposalWaits"] == true { "a proposal waits for you".into() } else { String::new() }].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · "));
            if shown { if self.one(ui, c, v, name, busy) { stay = false; } return; }
            let label = format!("Open {name}");
            if button(ui, true, &label, &label) { to = Some(id.to_owned()); }
        }); }
        fold(ui, "add production", "Start a production", v.all.is_empty(), |ui| {
            if v.projects.is_empty() { quiet(ui, "A production belongs to a project, whose folder holds its files. Create a project first."); return; }
            let f = &mut self.new;
            let project = f.pick(ui, can, "New production project", &v.projects, "");
            let kinds = options(TEXT.iter().map(|k| (k, format!("{}: a text, written here", kind(k)))).chain(FILE.iter().map(|k| (k, format!("{}: a file you make elsewhere", kind(k))))));
            let what = f.pick(ui, can, "New production kind", &kinds, "script");
            let name = f.line(ui, can, "New production name", 120, "", "");
            let brief = f.area(ui, can, "New production brief", 4000, "", "what it is for and what it must say or show");
            if main_button(ui, can, "Save new production", "Save new production") && c.act(|d| { let (id, said) = create(d, &json!({ "projectId": project, "kind": what, "name": name, "brief": brief }))?; to = Some(id); Ok(said) }) { f.clear(); }
        });
        // What it would take to make a file here, as the store says it. A program that was found is only found: nothing here runs it.
        heading(ui, "Making images, video and voices");
        for (k, name) in [("image", "Images"), ("video", "Video"), ("voice", "A voice from text")] { let g = &v.tools["generation"][k]; ui.label(format!("{name}: {}. What it needs: {}", if g["state"] == "not_configured" { "not configured" } else { s(g, "state") }, s(g, "needs"))); }
        quiet(ui, format!("Looked for by name on this computer: {}. This screen runs none of them.", list(&v.tools, "programs").iter().map(|p| format!("{} was {}found", s(p, "name"), if p["found"] == true { "" } else { "not " })).collect::<Vec<_>>().join(", ")));
        ui.horizontal_wrapped(|ui| for (label, id) in [("Campaign Desk", "campaigns"), ("Executive Headquarters", "hq")] { c.door(ui, label, id); });
        if to.is_some() || !stay { self.show(to); } else { self.kept = kept; }
    }
}
