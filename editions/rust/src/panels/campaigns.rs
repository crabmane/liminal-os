//! Campaign Desk: marketing campaigns and their pieces. Nothing here publishes: a piece goes draft,
//! review, approved, and "published" is the owner's own record. An approval is for the exact wording.
//! Counterpart of `src/ui/campaigns-panel.mjs`.
use super::parts::*;
use super::shared::{self, robot};
use super::studio;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, js, json, Res, Value};
use liminal_harness::campaigns::{KINDS, RUNS, STATES};
use liminal_harness::index::Agent;
use liminal_harness::media::FILE;
use std::collections::HashMap;

fn kind(k: &str) -> &str { match k { "post" => "Post", "email" => "E-mail", "article" => "Article", "ad" => "Advertisement", "page" => "Page", "other" => "Other", k => k } }
fn state(k: &str) -> &str { match k { "draft" => "Draft", "review" => "In review", "approved" => "Approved", "published" => "Published by you", k => k } }
fn run(k: &str) -> &str { match k { "planned" => "Planned", "running" => "Running", "finished" => "Finished", k => k } }
fn stopped(n: usize) -> String { if n == 0 { String::new() } else { format!(" {} cancelled.", plural(n as i64, "task that was writing a draft for it was", "tasks that were writing drafts for it were")) } }
fn on(t: &str) -> Value { if t.trim().is_empty() { Value::Null } else { date(t).map_or_else(|| t.into(), Value::from) } }

pub fn create(d: &mut Desk, x: &Value) -> Res<(String, String)> { d.may()?; let y = d.harness().create_campaign(x)?; Ok((s(&y, "id").into(), format!("Planned “{}”.", s(&y, "name")))) }
pub fn set_run(d: &mut Desk, id: &str, to: &str, rev: &Value) -> Res<String> { d.may()?; let y = d.harness().update_campaign(&id.into(), &json!({ "run": to }), rev)?; Ok(format!("{} is {}.", s(&y, "name"), run(s(&y, "run")).to_lowercase())) }
pub fn remove(d: &mut Desk, id: &str, rev: &Value) -> Res<String> { d.may()?; Ok(format!("Campaign removed.{}", stopped(d.harness().remove_campaign(&id.into(), rev)?))) }
pub fn add_piece(d: &mut Desk, campaign: &str, x: &Value) -> Res<String> { d.may()?; Ok(format!("Added “{}”, a draft.", s(&d.harness().add_piece(&campaign.into(), x)?, "title"))) }
pub fn reword(d: &mut Desk, piece: &str, x: &Value, rev: &Value) -> Res<String> {
    d.may()?;
    let was = d.harness().piece(&piece.into())?;
    let y = d.harness().update_piece(&piece.into(), x, rev)?;
    Ok(if y["revision"] == was["revision"] { "Nothing changed." } else if y["state"] != was["state"] { "Saved. It is a draft again: the approval was for the earlier wording." } else { "Saved." }.into())
}
pub fn remove_piece(d: &mut Desk, piece: &str, rev: &Value) -> Res<String> { d.may()?; Ok(format!("Piece removed.{}", stopped(d.harness().remove_piece(&piece.into(), rev)?))) }
pub fn submit(d: &mut Desk, piece: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().submit_piece(&piece.into(), rev)?; Ok("In review.".into()) }
pub fn approve(d: &mut Desk, piece: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().approve_piece(&piece.into(), rev)?; Ok("Approved as it is worded now. Nothing was published.".into()) }
pub fn send_back(d: &mut Desk, piece: &str, why: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().send_piece_back(&piece.into(), &json!({ "note": why }), rev)?; Ok("A draft again.".into()) }
/// A piece that carries files is recorded on a thread: each is read whole again, and must still be the approved one.
pub fn published(d: &mut Desk, piece: &str, url: &str, rev: &Value) -> Res<String> {
    d.may()?;
    const SAID: &str = "Recorded as published by you. The app published nothing.";
    if d.harness().attachments(&piece.into())?.is_empty() { d.harness().publish_piece(&piece.into(), &json!({ "url": url }), rev)?; return Ok(SAID.into()); }
    let (piece, url, rev) = (piece.to_owned(), url.to_owned(), rev.clone());
    shared::away(d, studio::BUSY, move |h| { h.publish_piece(&piece.into(), &json!({ "url": url }), &rev)?; Ok(format!("{SAID} Each attached file was read again and is the approved one.")) })?;
    Ok("Reading the attached files whole. The piece is recorded only if each is still the approved one.".into())
}
fn reopened(was: &str, y: &Value) -> &'static str { if y["state"] != was { " The piece is a draft again." } else { "" } }
/// Attaches the approved version of a production, after its file was read whole on a thread.
pub fn attach(d: &mut Desk, piece: &str, production: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let (piece, production, rev) = (piece.to_owned(), production.to_owned(), rev.clone());
    shared::away(d, studio::BUSY, move |h| {
        let was = h.piece(&piece.as_str().into())?;
        let p = h.production(&production.into())?;
        let Some(a) = list(&p, "assets").iter().find(|a| a["approved"] == true) else { fail!("This file is not approved any more. Look at it in the Media Studio.") };
        let y = h.attach_media(&piece.into(), &a["id"], &json!({ "revision": rev }))?;
        Ok(format!("Attached, version {}: it was read whole just now.{}", n(a, "version"), reopened(s(&was, "state"), &y)))
    })?;
    Ok("Reading the file whole before it is attached.".into())
}
pub fn detach(d: &mut Desk, piece: &str, asset: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let was = d.harness().piece(&piece.into())?;
    let y = d.harness().detach_media(&piece.into(), &asset.into(), &json!({ "revision": rev }))?;
    Ok(format!("Detached. The file and its production stay as they are.{}", reopened(s(&was, "state"), &y)))
}
pub fn ask(d: &mut Desk, piece: &str, agent: &str, ask: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().ask_piece_draft(&piece.into(), &json!({ "agentId": agent, "ask": ask }), rev)?; Ok("Asked. The draft is shown here as a proposal when the task ends.".into()) }
pub fn proposal(d: &mut Desk, piece: &str, rev: &Value, take: bool) -> Res<String> {
    d.may()?;
    if take { d.harness().use_piece_proposal(&piece.into(), rev)?; return Ok("The proposal is now the text. It is still a draft.".into()); }
    d.harness().drop_piece_proposal(&piece.into(), rev)?;
    Ok("Proposal dropped.".into())
}

// The names a control of this page can carry, so that no campaign or piece is called like another's button.
const FIXED: [&str; 21] = ["new campaign", "new piece", "Plan a campaign", "New campaign project", "New campaign name", "New campaign goal", "New campaign audience", "New campaign first day", "New campaign last day", "Save new campaign", "Add a piece", "New piece kind", "New piece channel", "New piece title", "New piece text", "New piece day", "Save new piece", "Media Studio", "Sales Floor", "Approval Office", "Executive Headquarters"];
fn campaign_forms(n: &str) -> Vec<String> { ["Open", "State of", "Save state of", "Close", "Remove", "Keep"].iter().map(|w| format!("{w} {n}")).collect() }
fn piece_forms(p: &str) -> Vec<String> {
    let mut v: Vec<String> = ["Use the proposal for", "Drop the proposal for", "Kind of", "Channel of", "Title of", "Text of", "Day of", "Save", "Reason to send back", "Reword", "Keep", "Remove", "Agent to draft", "Request for the draft of", "Ask for a draft of", "Ask an agent for a draft of", "File to attach to", "Attach the picked file to"].iter().map(|w| format!("{w} {p}")).collect();
    v.extend([format!("Leave {p} as it is"), format!("Send {p} for review"), format!("Approve {p} as worded"), format!("Send {p} back"), format!("Where {p} was published"), format!("Record {p} as published by me"), format!("Remove {p} for good")]);
    v.extend((1..=TAKES).map(|k| detach_name(p, k)));
    v
}
/// How many files a piece takes, as the store has it.
const TAKES: usize = 10;
fn detach_name(p: &str, k: usize) -> String { format!("Detach file {k} from {p}") }
struct View { all: Vec<Value>, names: HashMap<String, String>, open: Value, pieces: HashMap<String, String>, /** What each piece carries. */ files: HashMap<String, Vec<Value>>, /** Approved files of the campaign’s own project, by production. */ ready: Vec<(String, String)>, /** What the Media Studio calls each production. */ called: HashMap<String, String>, agents: Vec<Agent>, projects: Vec<(String, String)>, routes: Vec<Value> }
fn view(d: &Desk, open: Option<&str>) -> Res<View> {
    let h = d.harness();
    let all = h.campaigns()?;
    let names = name_all(all.iter().map(|c| (s(c, "id"), s(c, "name"))), &FIXED, campaign_forms);
    let open = open.and_then(|o| h.campaign(&o.into()).ok()).unwrap_or_default();
    let mut taken: Vec<String> = FIXED.iter().map(|x| (*x).into()).collect();
    for n in names.values() { taken.extend(campaign_forms(n)); taken.extend((0..=list(&open, "list").len() + 1).map(|k| remove_all(n, k as i64))); }
    let pieces = name_all(list(&open, "list").iter().map(|p| (s(p, "id"), s(p, "title"))), &taken.iter().map(String::as_str).collect::<Vec<_>>(), piece_forms);
    let files = list(&open, "list").iter().map(|p| Ok((s(p, "id").to_owned(), h.attachments(&p["id"])?))).collect::<Res<_>>()?;
    let media = if open.is_null() { vec![] } else { h.productions()? };
    let called = studio::production_names(&media);
    let fit: Vec<&Value> = media.iter().filter(|m| m["state"] == "approved" && m["projectId"] == open["projectId"] && FILE.contains(&s(m, "kind"))).collect();
    // Two that were named alike also say which file it is.
    let alike = |m: &Value| (s(m, "name").trim().to_lowercase(), s(m, "kind").to_owned());
    let ready = fit.iter().map(|m| {
        let twin = fit.iter().filter(|o| alike(o) == alike(m)).count() > 1;
        let more = if twin { h.production(&m["id"])?["assets"].as_array().into_iter().flatten().find(|a| a["approved"] == true).map_or(String::new(), |a| format!(" · version {}, hash {}", n(a, "version"), js::head(s(a, "sha256"), 8))) } else { String::new() };
        Ok((s(m, "id").to_owned(), format!("{} · {}{more}", called[s(m, "id")], studio::kind(s(m, "kind")))))
    }).collect::<Res<_>>()?;
    Ok(View { all, names, open, pieces, files, ready, called, agents: h.agents()?, projects: h.projects()?.into_iter().map(|p| (p.id, p.name)).collect(), routes: h.routes()? })
}
fn remove_all(n: &str, k: i64) -> String { format!("Remove {n} and its {} for good", plural(k, "piece", "pieces")) }
fn writing(p: &Value) -> bool { let t = s(p, "proposalTaskStatus"); !t.is_empty() && !["done", "failed", "cancelled"].contains(&t) }
fn draft_line(p: &Value) -> String {
    let who = format!("{}{}", p["writingBy"].as_str().unwrap_or("An agent"), robot(p["writingScripted"] == true));
    let what = match s(p, "proposalTaskStatus") { "queued" => format!("{who} is asked for a draft, and the task waits for its turn"), "running" => format!("{who} is writing a draft"), "approval" => format!("{who}’s task for a draft waits for your approval of a step"), "waiting" => format!("{who}’s task for a draft waits for other work to end"), t => format!("{who} is asked for a draft (task {t})") };
    format!("{what}.{}", if p["state"] != "draft" { " It is taken only if this is a draft when the task ends." } else if !s(p, "proposal").is_empty() { " The proposal below stays until that draft arrives." } else { "" })
}

#[derive(Default)]
pub struct Campaigns { kept: Kept<View>, open: Option<String>, edit: Option<String>, confirm: Option<String>, forms: HashMap<String, Form>, words: Form, new: Form }

fn wording(ui: &mut Ui, can: bool, f: &mut Form, p: &Value, name: &str) -> Value {
    let new = p.is_null();
    let of = |w: &str| if new { format!("New piece {}", w.to_lowercase()) } else { format!("{w} of {name}") };
    let kinds = options(KINDS.iter().map(|k| (k, kind(k))));
    let k = f.pick(ui, can, &of("Kind"), &kinds, if new { "post" } else { s(p, "kind") });
    let channel = f.line(ui, can, &of("Channel"), 60, s(p, "channel"), "newsletter, blog, a social account");
    let title = f.line(ui, can, &of("Title"), 160, s(p, "title"), "");
    let body = f.area(ui, can, &of("Text"), 20_000, s(p, "body"), if new { "may stay empty for now" } else { "" });
    let due = f.line(ui, can, &of("Day"), 10, &p["dueDay"].as_i64().map_or(String::new(), day), "YYYY-MM-DD");
    json!({ "kind": k, "channel": channel, "title": title, "body": body, "dueDay": on(&due) })
}
impl Campaigns {
    fn piece(ui: &mut Ui, c: &mut Ctx<'_>, v: &View, p: &Value, f: &mut Form, words: &mut Form, edit: &mut Option<String>, confirm: &mut Option<String>) {
        let (can, id, name, st, rev) = (c.can(), s(p, "id"), v.pieces[s(p, "id")].as_str(), s(p, "state"), &p["revision"]);
        ui.strong(shared::visible(s(p, "title")).0);
        let holds = if st != "approved" { "" } else if p["approvalHolds"] == true { "approved as worded" } else { "the approval is not for this wording" };
        quiet(ui, [kind(s(p, "kind")).into(), s(p, "channel").to_owned(), p["dueDay"].as_i64().map_or("no day".into(), |d| format!("for {}", day(d))), state(st).into(), holds.into()].into_iter().filter(|x| !x.is_empty()).collect::<Vec<_>>().join(" · "));
        let note = s(p, "note");
        if !note.is_empty() && st == "draft" { quiet(ui, format!("Sent back: {note}")); }
        if !note.is_empty() && st == "published" { quiet(ui, note); }
        if !s(p, "publishedUrl").is_empty() { quiet(ui, format!("Where: {}", s(p, "publishedUrl"))); }
        if s(p, "body").is_empty() { quiet(ui, "No text yet."); } else { shared::text(ui, s(p, "body")); }
        if writing(p) { quiet(ui, draft_line(p)); }
        if !s(p, "proposal").is_empty() {
            let by = p["proposalBy"].as_str().map_or("a writer the record does not name (counted as scripted, not AI)".into(), |b| format!("{b}{}", robot(p["proposalScripted"] == true)));
            ui.label(format!("Proposal by {by}. It is not the piece until you use it:"));
            shared::text(ui, s(p, "proposal"));
            ui.horizontal_wrapped(|ui| {
                let label = format!("Use the proposal for {name}");
                if st == "draft" && main_button(ui, can, &label, &label) { c.act(|d| proposal(d, id, rev, true)); }
                let label = format!("Drop the proposal for {name}");
                if button(ui, can, &label, &label) { c.act(|d| proposal(d, id, rev, false)); }
            });
        }
        // The files that go with it, each with what is known of it now.
        let (files, busy, editing) = (v.files.get(id).map_or(&[][..], Vec::as_slice), c.desk.out(studio::BUSY), edit.as_deref() == Some(id));
        let called = |a: &Value| v.called.get(s(a, "productionId")).map_or(s(a, "name"), String::as_str).to_owned();
        for (i, a) in files.iter().enumerate() {
            ui.label(format!("File {}: {} · {} · version {} · {} · {} · {} · {}", i + 1, called(a), studio::kind(s(a, "kind")), n(a, "version"), studio::typed(s(a, "type")), shared::visible(s(a, "path")).0, if a["approved"] == true { "approved" } else { "no longer approved" }, studio::now(s(a, "now"))));
            let label = detach_name(name, i + 1);
            if st != "published" && !editing && button(ui, can, &label, &label) { c.act(|d| detach(d, id, s(a, "assetId"), rev)); }
        }
        if st != "published" && !editing && !v.ready.is_empty() {
            let left: Vec<(String, String)> = v.ready.iter().filter(|m| !files.iter().any(|a| a["productionId"] == m.0 && a["approved"] == true)).cloned().collect();
            if files.len() >= TAKES { quiet(ui, format!("It carries {} files, which is as many as a piece takes.", files.len())); }
            else if !left.is_empty() {
                let which = f.pick(ui, can && !busy, &format!("File to attach to {name}"), &left, "");
                let label = format!("Attach the picked file to {name}");
                if button(ui, can && !busy, &label, &label) && c.act(|d| attach(d, id, &which, rev)) { f.clear(); }
            }
        }
        let gone = files.iter().find(|a| a["approved"] != true || a["now"] == "missing");
        if edit.as_deref() == Some(id) && st != "published" {
            card(ui, |ui| {
                let since = words.began(rev);
                if st == "approved" || st == "review" { quiet(ui, "New wording is a new thing to approve: the piece goes back to draft."); }
                let next = wording(ui, can, words, p, name);
                words.moved(ui, rev, name);
                ui.horizontal_wrapped(|ui| {
                    let label = format!("Save {name}");
                    if main_button(ui, can, &label, &label) && c.act(|d| reword(d, id, &next, &since)) { *edit = None; words.clear(); }
                    let label = format!("Leave {name} as it is");
                    if button(ui, true, &label, &label) { *edit = None; words.clear(); }
                });
            });
            return;
        }
        if st == "review" {
            if let Some(w) = shared::hidden_word(&format!("{}\n{}", s(p, "title"), s(p, "body")), true) { ui.label(w); }
            let why = f.line(ui, can, &format!("Reason to send back {name}"), 300, "", "what to change");
            ui.horizontal_wrapped(|ui| {
                let label = format!("Approve {name} as worded");
                if main_button(ui, can, &label, &label) { c.act(|d| approve(d, id, rev)); }
                let label = format!("Send {name} back");
                if button(ui, can, &label, &label) && c.act(|d| send_back(d, id, &why, rev)) { f.clear(); }
            });
        }
        // Offered when every file could still be the approved one: each is read whole again before the record is made.
        if let (true, Some(a)) = (st == "approved", gone) { ui.label(format!("It cannot be recorded as published with “{}”: that file is {}. Detach it, or see to it in the Media Studio.", called(a), if a["approved"] == true { studio::now("missing") } else { "no longer approved" })); }
        if st == "approved" && gone.is_none() {
            let url = f.line(ui, can, &format!("Where {name} was published"), 500, "", "https://… or leave empty");
            let label = format!("Record {name} as published by me");
            if button(ui, can && (files.is_empty() || !busy), &label, &label) && c.act(|d| published(d, id, &url, rev)) { f.clear(); }
        }
        ui.horizontal_wrapped(|ui| {
            let label = format!("Send {name} for review");
            if st == "draft" && button(ui, can, &label, &label) { c.act(|d| submit(d, id, rev)); }
            let label = format!("Reword {name}");
            if st != "published" && button(ui, can, &label, &label) { *edit = Some(id.into()); *confirm = None; words.clear(); }
            if confirm.as_deref() == Some(id) {
                let label = format!("Remove {name} for good");
                if button(ui, can, &label, &label) && c.act(|d| remove_piece(d, id, rev)) { *confirm = None; }
                let label = format!("Keep {name}");
                if button(ui, true, &label, &label) { *confirm = None; }
            } else { let label = format!("Remove {name}"); if button(ui, can, &label, &label) { *confirm = Some(id.into()); *edit = None; } }
        });
        if st == "draft" && !writing(p) && !v.agents.is_empty() { fold(ui, ("ask", id), format!("Ask an agent for a draft of {name}"), false, |ui| {
            quiet(ui, format!("A real task in the campaign’s project. The agent is handed the campaign, this piece and your three newest active brand notes from headquarters, each shortened if it is long, as quoted data. Its report is shown here as a proposal.{}", if s(p, "proposal").is_empty() { "" } else { " The proposal that waits now stays until the new one arrives." }));
            let who = f.pick(ui, can, &format!("Agent to draft {name}"), &options(v.agents.iter().map(|a| (&a.id, shared::agent_word(&a.name, a.scripted, shared::off(&v.routes, &a.id))))), "");
            let asked = f.line(ui, can, &format!("Request for the draft of {name}"), 1000, "", "tone, length, what to stress");
            let goes = shared::goes_word(shared::off(&v.routes, &who), "the campaign, this piece, your brand notes and what you ask for");
            if !goes.is_empty() { ui.label(goes); }
            let label = format!("Ask for a draft of {name}");
            if main_button(ui, can, &label, &label) && c.act(|d| ask(d, id, &who, &asked, rev)) { f.clear(); }
        }); }
    }
}
impl Tool for Campaigns {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let open = self.open.clone();
        studio::tend(ui, c);
        let v = match self.kept.get(c.desk.stamp, || view(c.desk, open.as_deref())) { Ok(v) => v, Err(e) => { ui.label(format!("The campaigns could not be read. {e}")); return; } };
        ui.label("What the organization means to say, where and when. Nothing here publishes, mails or buys an advertisement: “published” is your own record that you put a piece out.");
        quiet(ui, "Your approval is for the exact title and text. New wording after it goes back to draft. An agent’s draft is a proposal you use or drop; it approves nothing.");
        heading(ui, &format!("Campaigns ({})", v.all.len()));
        if v.all.is_empty() { quiet(ui, "None yet. Plan one below."); }
        for x in &v.all { card(ui, |ui| {
            let (id, name) = (s(x, "id"), v.names[s(x, "id")].as_str());
            ui.strong(s(x, "name"));
            let d = |k: &str| x[k].as_i64().map_or("no day".into(), day);
            let counts: Vec<String> = STATES.iter().filter(|k| n(&x["counts"], k) > 0).map(|k| format!("{} {}", state(k).to_lowercase(), n(&x["counts"], k))).collect();
            quiet(ui, [run(s(x, "run")).to_owned(), if s(x, "projectName").is_empty() { String::new() } else { format!("project {}", s(x, "projectName")) }, if x["startsOn"].is_null() && x["endsOn"].is_null() { String::new() } else { format!("from {} to {}", d("startsOn"), d("endsOn")) },
                format!("{}{}", plural(n(x, "pieces"), "piece", "pieces"), if counts.is_empty() { String::new() } else { format!(": {}", counts.join(", ")) })].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · "));
            if open.as_deref() != Some(id) || v.open.is_null() { let label = format!("Open {name}"); if button(ui, true, &label, &label) { self.open = Some(id.into()); self.edit = None; self.confirm = None; } return; }
            let (x, rev) = (&v.open, &v.open["revision"]);
            if !s(x, "goal").is_empty() { ui.label(format!("Goal: {}", s(x, "goal"))); }
            if !s(x, "audience").is_empty() { quiet(ui, format!("Audience: {}", s(x, "audience"))); }
            let f = self.forms.entry(id.into()).or_default();
            let to = f.pick(ui, can, &format!("State of {name}"), &options(RUNS.iter().map(|k| (k, run(k)))), s(x, "run"));
            let label = format!("Save state of {name}");
            if button(ui, can, &label, &label) && c.act(|d| set_run(d, id, &to, rev)) { f.clear(); }
            let pieces = list(x, "list");
            ui.strong(format!("Pieces ({})", pieces.len()));
            if pieces.is_empty() { quiet(ui, "None yet."); } else { quiet(ui, format!("A piece can carry files that you approved in the Media Studio for this project. {}", if v.ready.is_empty() { "None is approved now." } else { "Attaching or detaching one makes a piece that is in review or approved a draft again." })); }
            for p in pieces { card(ui, |ui| Self::piece(ui, c, v, p, self.forms.entry(s(p, "id").into()).or_default(), &mut self.words, &mut self.edit, &mut self.confirm)); }
            fold(ui, ("add", id), "Add a piece", pieces.is_empty(), |ui| {
                let f = self.forms.entry(format!("new {id}")).or_default();
                let next = wording(ui, can, f, &Value::Null, "");
                if main_button(ui, can, "Save new piece", "Save new piece") && c.act(|d| add_piece(d, id, &next)) { f.clear(); }
            });
            ui.horizontal_wrapped(|ui| {
                let label = format!("Close {name}");
                if button(ui, true, &label, &label) { self.open = None; self.edit = None; self.confirm = None; }
                if self.confirm.as_deref() == Some(id) {
                    let label = remove_all(name, n(x, "pieces"));
                    if button(ui, can, &label, &label) && c.act(|d| remove(d, id, rev)) { self.open = None; self.confirm = None; }
                    let label = format!("Keep {name}");
                    if button(ui, true, &label, &label) { self.confirm = None; }
                } else { let label = format!("Remove {name}"); if button(ui, can, &label, &label) { self.confirm = Some(id.into()); self.edit = None; } }
            });
        }); }
        fold(ui, "plan", "Plan a campaign", v.all.is_empty(), |ui| {
            if v.projects.is_empty() { quiet(ui, "A campaign belongs to a project, so an agent’s draft has somewhere to be a task. Create a project first."); return; }
            let f = &mut self.new;
            let project = f.pick(ui, can, "New campaign project", &v.projects, "");
            let name = f.line(ui, can, "New campaign name", 120, "", "");
            let (goal, audience) = (f.area(ui, can, "New campaign goal", 2000, "", ""), f.area(ui, can, "New campaign audience", 1000, "", ""));
            let (from, to) = (f.line(ui, can, "New campaign first day", 10, "", "YYYY-MM-DD"), f.line(ui, can, "New campaign last day", 10, "", "YYYY-MM-DD"));
            if main_button(ui, can, "Save new campaign", "Save new campaign") {
                let mut made = None;
                if c.act(|d| { let (id, said) = create(d, &json!({ "projectId": project, "name": name, "goal": goal, "audience": audience, "startsOn": on(&from), "endsOn": on(&to) }))?; made = Some(id); Ok(said) }) { f.clear(); self.open = made; self.edit = None; self.confirm = None; }
            }
        });
        ui.horizontal_wrapped(|ui| for (label, id) in [("Media Studio", "studio"), ("Sales Floor", "crm"), ("Approval Office", "approvals"), ("Executive Headquarters", "hq")] { c.door(ui, label, id); });
        if self.open != open { self.kept.forget(); }
    }
}
