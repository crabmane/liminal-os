//! The Station Board: quests, focus, commands, activity and opening hours, all read from what this world
//! has recorded, and the seal over that record. "Unknown" and "not recorded" are written out, never
//! drawn as zero or as open. What a person writes here is one small file in the world's own folder, and
//! the seal is another. Counterpart of `src/ui/station-panel.mjs`, `src/desktop/station-api.js` and
//! `src/desktop/seal-api.js`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, files, js, json, Clock, Fail, Map, Res, Value};
use liminal_core::record_seal::{self as seals, Seal, Stretch};
use liminal_core::station_board as board;
use std::path::{Path, PathBuf};

type Row = Map<String, Value>;

const FILE: &str = "station.json";
const LIMIT: u64 = 256 * 1024;
const QUESTS: usize = 30;
const SESSIONS: usize = 40;
const SEAL: &str = "seal.json";
const SEAL_LIMIT: u64 = 16 * 1024 * 1024;
const PROBLEM: &str = "The saved Station Board could not be read, so nothing is changed until it is moved or repaired.";

// What the owner wrote

fn text(v: &str, what: &str, max: usize) -> Res<String> {
    let t = js::trim(v);
    if t.is_empty() || js::len(t) > max || v.chars().any(|c| c < ' ' || c == '\u{7f}') { fail!("{what} needs 1 to {max} characters on one line."); }
    Ok(t.into())
}
fn whole(v: &Value) -> bool { js::safe_int(v).is_some_and(|n| n >= 0) }
fn short_line(v: &Value, max: usize) -> bool { v.as_str().is_some_and(|t| !t.is_empty() && js::len(t) <= max) }
/// The board as it may be saved, or nothing when the file holds anything else.
fn sound(v: &Value) -> Option<Value> {
    let quest = |q: &Value| whole(&q["id"]) && short_line(&q["title"], 120) && board::KINDS.iter().any(|k| q["kind"] == k.0) && q.get("subject").is_some_and(|x| x.is_null() || short_line(x, 200)) && whole(&q["after"])
        && q.get("done").is_some_and(|d| d.is_null() || d.get("subject").is_some_and(|x| x.is_null() || short_line(x, 200)) && whole(&d["at"]) && short_line(&d["ref"], 60));
    let session = |x: &Value| short_line(&x["goal"], 120) && whole(&x["startedAt"]) && whole(&x["after"]) && x.get("upTo").is_some_and(|u| u.is_null() || whole(u))
        && x.get("endedAt").is_some_and(|e| e.is_null() || whole(e) && js::safe_int(e) >= js::safe_int(&x["startedAt"])) && x.get("goalMet").is_some_and(|g| g.is_null() || g.is_boolean());
    let (quests, focus, topics) = (v["quests"].as_array()?, v["focus"].as_array()?, v["topics"].as_array()?);
    let mut ids: Vec<i64> = quests.iter().filter_map(|q| js::safe_int(&q["id"])).collect();
    ids.sort_unstable();
    if v["version"].as_f64() != Some(1.0) || quests.len() > QUESTS || focus.len() > SESSIONS || !quests.iter().all(quest) || ids.windows(2).any(|w| w[0] == w[1]) || !focus.iter().all(session) || !topics.iter().all(|t| board::TOPICS.iter().any(|x| *t == x.0)) { return None; }
    let mut kept: Vec<Value> = Vec::new();
    for t in topics { if !kept.contains(t) { kept.push(t.clone()); } }
    let mut out = json!({ "version": 1, "quests": quests, "focus": focus, "topics": kept });
    if let Some(next) = js::safe_int(&v["next"]).filter(|x| *x > 0) { out["next"] = next.into(); }
    Some(out)
}
pub(super) fn at(d: &Desk, name: &str) -> PathBuf { d.stores().folder.join(name) }
fn saved(d: &Desk) -> Res<Value> {
    match own_file(&at(d, FILE), LIMIT) {
        Ok(None) => Ok(json!({ "version": 1, "quests": [], "focus": [], "topics": [] })),
        Ok(Some(t)) => js::parse(&t).and_then(|v| sound(&v)).ok_or_else(|| Fail::new(PROBLEM)),
        Err(_) => Err(Fail::new(PROBLEM)),
    }
}
/// A file of the world itself: nothing when there is none, refused when it is a link, a folder or too big.
pub(super) fn own_file(p: &Path, max: u64) -> Res<Option<String>> {
    match std::fs::symlink_metadata(p) { Err(e) if files::missing(&e) => return Ok(None), Err(e) => return Err(e.into()), Ok(m) if !m.is_file() => fail!("Not a file."), Ok(_) => {} }
    files::read_text(p, max)?.ok_or_else(|| Fail::new("Too large.")).map(Some)
}
fn rows(v: &Value, k: &str) -> Vec<Row> { list(v, k).iter().filter_map(|x| x.as_object().cloned()).collect() }
fn last_event(d: &Desk) -> Res<i64> { d.harness().db().int("SELECT COALESCE(MAX(id),0) n FROM events", &[]) }
/// Changes the board as it is on disk now, with every quest that finished meanwhile marked first.
fn change(d: &mut Desk, work: impl FnOnce(&mut Value, &Desk) -> Res<()>) -> Res<()> {
    d.may()?;
    let mut v = saved(d)?;
    v["quests"] = board::quests(d.harness().db(), &rows(&v, "quests"))?["quests"].take();
    work(&mut v, d)?;
    let v = sound(&v).ok_or_else(|| Fail::new("The Station Board file is damaged."))?;
    files::replace(&at(d, FILE), &(js::stringify(&v) + "\n"))
}
pub fn put_up(d: &mut Desk, title: &str, kind: &str, subject: &str) -> Res<String> {
    d.may()?;
    if !board::KINDS.iter().any(|k| k.0 == kind) { fail!("Choose what finishes the quest."); }
    let (title, subject) = (text(title, "A quest", 120)?, if subject.is_empty() { Value::Null } else { text(subject, "The name", 200)?.into() });
    change(d, |v, d| {
        if list(v, "quests").len() >= QUESTS { fail!("The board holds {QUESTS} quests. Take one down first."); }
        // Never a number a quest had before: the name it is heard by goes with it.
        let id = list(v, "quests").iter().map(|q| n(q, "id") + 1).chain([n(v, "next").max(1)]).max().unwrap_or(1);
        let after = last_event(d)?;
        v["next"] = (id + 1).into();
        if let Some(q) = v["quests"].as_array_mut() { q.push(json!({ "id": id, "title": title, "kind": kind, "subject": subject, "after": after, "done": null })); }
        Ok(())
    })?;
    Ok("Quest put up.".into())
}
/// The title must match too, so a screen drawn before a change cannot take down another quest.
pub fn take_down(d: &mut Desk, id: i64, title: &str) -> Res<String> {
    change(d, |v, _| {
        let Some(i) = list(v, "quests").iter().position(|q| n(q, "id") == id && s(q, "title") == title) else { fail!("That quest is no longer on the board.") };
        if let Some(q) = v["quests"].as_array_mut() { q.remove(i); }
        Ok(())
    })?;
    Ok("Quest taken down.".into())
}
pub fn begin_focus(d: &mut Desk, goal: &str) -> Res<String> {
    d.may()?;
    let goal = text(goal, "A goal", 120)?;
    change(d, |v, d| {
        if list(v, "focus").iter().any(|f| f["endedAt"].is_null()) { fail!("A focus session is already running."); }
        let (now, after) = (d.clock.now(), last_event(d)?);
        if let Some(f) = v["focus"].as_array_mut() {
            if f.len() >= SESSIONS { f.drain(..=f.len() - SESSIONS); }
            f.push(json!({ "goal": goal, "startedAt": now, "after": after, "endedAt": null, "upTo": null, "goalMet": null }));
        }
        Ok(())
    })?;
    Ok("Focus session started.".into())
}
/// `met` is nothing when the owner cannot tell.
pub fn end_focus(d: &mut Desk, met: Option<bool>) -> Res<String> {
    change(d, |v, d| {
        let (now, up_to) = (d.clock.now(), last_event(d)?);
        let Some(f) = v["focus"].as_array_mut().and_then(|f| f.iter_mut().find(|f| f["endedAt"].is_null())) else { fail!("No focus session is running.") };
        f["endedAt"] = now.max(n(f, "startedAt")).into();
        f["upTo"] = up_to.into();
        f["goalMet"] = met.into();
        Ok(())
    })?;
    Ok("Focus session ended.".into())
}

// The seal

/// What the seal of the open world says now, for a page that only reads: nothing is sealed by asking.
pub fn seal_facts(d: &Desk) -> Value {
    let mut k = Keeper::default();
    k.load(d);
    let Some(seal) = k.seal else { return Value::Null };
    let broken = match seals::verify(d.harness().db(), &seal, &mut || Ok(())) { Ok(Some(_)) => json!({ "foundAt": d.clock.now() }), _ => Value::Null };
    json!({ "broken": broken, "breaks": seal.breaks })
}
/// The same for the health checks: whether the record was compared, and what came of it.
pub fn seal_reading(d: &Desk) -> Value {
    let mut k = Keeper::default();
    k.load(d);
    let Some(seal) = &k.seal else { return json!({ "damaged": k.damaged, "checkedAt": null }) };
    match seals::verify(d.harness().db(), seal, &mut || Ok(())) { Ok(bad) => json!({ "damaged": false, "broken": bad.is_some(), "checkedAt": d.clock.now() }), Err(_) => json!({ "trouble": true }) }
}
/// What this run knows about the seal of the open world. The record is compared with its seal once
/// before anything new is sealed, and a record that does not match is never sealed over.
#[derive(Default)]
pub struct Keeper { read: bool, seal: Option<Seal>, damaged: bool, pub trouble: Option<String>, broken: Option<(Stretch, i64)>, checked: Option<i64> }
impl Keeper {
    fn load(&mut self, d: &Desk) {
        if self.read { return; }
        self.read = true;
        match own_file(&at(d, SEAL), SEAL_LIMIT) {
            Ok(None) => {}
            Ok(Some(t)) => match js::parse(&t).map(|v| Seal::read(&v)) { Some(Ok(x)) => self.seal = Some(x), _ => self.damaged = true },
            Err(_) => self.damaged = true,
        }
    }
    fn save(&mut self, d: &Desk, seal: Seal) {
        self.trouble = files::replace(&at(d, SEAL), &(js::stringify(&seal.json()) + "\n")).err().map(|_| "The seal could not be saved to disk.".into());
        self.seal = Some(seal);
    }
    fn extend(&mut self, d: &Desk, from: Seal) -> Res<()> {
        if d.look { return Ok(()); }
        let next = seals::extend(d.harness().db(), &from, d.clock.now(), &mut || Ok(()))?;
        if self.seal.as_ref().map(Seal::json) != Some(next.json()) { self.save(d, next); }
        Ok(())
    }
    fn compare(&mut self, d: &Desk) -> Res<()> {
        let seal = match &self.seal { Some(x) => x.clone(), None if d.look => return Ok(()), None => Seal::begin(d.clock.now(), last_event(d)?, &[]) };
        let bad = seals::verify(d.harness().db(), &seal, &mut || Ok(()))?;
        let now = d.clock.now();
        self.checked = Some(now);
        self.broken = bad.map(|b| (b, self.broken.as_ref().map_or(now, |x| x.1)));
        if self.broken.is_none() { self.extend(d, seal)?; }
        Ok(())
    }
    fn unread(&mut self, done: Res<()>) { if let Err(e) = done { self.trouble = Some(format!("The activity record could not be read to the end: {e}")); } }
    /// The first look makes the comparison; later looks only seal what is new.
    pub fn look(&mut self, d: &Desk) {
        self.load(d);
        if self.damaged || self.broken.is_some() { return; }
        let done = match (self.checked, self.seal.clone()) { (Some(_), Some(x)) => self.extend(d, x), _ => self.compare(d) };
        self.unread(done);
    }
    /// Whether the whole record matches. Nothing when it could not be told.
    pub fn check(&mut self, d: &Desk) -> Option<bool> {
        self.load(d);
        if self.damaged { return Some(false); }
        if self.seal.is_none() && d.look { return None; }
        let done = self.compare(d);
        let read = done.is_ok();
        self.unread(done);
        read.then_some(self.broken.is_none())
    }
    pub fn whole(&self) -> bool { !self.damaged && self.broken.is_none() }
    pub fn code(&self) -> Option<String> { if self.whole() { self.seal.as_ref()?.code() } else { None } }
    /// Only after a difference or a damaged file. The old seal file is set aside, not deleted.
    pub fn restart(&mut self, d: &mut Desk) -> Res<String> {
        d.may()?;
        self.load(d);
        if self.whole() { fail!("The seal is whole, so there is nothing to start again."); }
        let now = d.clock.now();
        let found = match &self.broken { Some((b, at)) => json!({ "foundAt": at, "after": b.after, "upTo": b.up_to }), None => json!({ "foundAt": now, "after": null, "upTo": null }) };
        let aside = at(d, &format!("seal-until-{now}.json"));
        if std::fs::symlink_metadata(&aside).is_ok() { fail!("A seal was set aside this very moment. Try again."); }
        match std::fs::rename(at(d, SEAL), aside) { Err(e) if !files::missing(&e) => return Err(e.into()), _ => {} }
        let mut breaks = if self.damaged { vec![] } else { self.seal.as_ref().map_or(vec![], |x| x.breaks.clone()) };
        breaks.push(found);
        let next = Seal::begin(now, last_event(d)?, &breaks);
        (self.damaged, self.broken) = (false, None);
        self.save(d, next);
        let done = self.compare(d);
        self.unread(done);
        Ok("New seal started. The old seal file was kept beside it.".into())
    }
}
/// Compares the record with a code that was copied out earlier.
pub fn compare(d: &Desk, code: &str) -> Res<String> {
    let mark = seals::parse(code)?;
    let same = seals::matches(d.harness().db(), &mark, &mut || Ok(()))?;
    Ok(format!("{}: the record up to event {} is {} it was when you copied that code.", if same { "Same" } else { "Different" }, mark.0, if same { "what" } else { "not what" }))
}

// The sentences

fn quest_line(c: &Clock, q: &Value) -> String {
    let goal = format!("{}{}", board::KINDS.iter().find(|k| q["eventKind"] == k.0).map_or("", |k| k.1), if q["subject"].is_null() { String::new() } else { format!(": {}", s(q, "subject")) });
    if s(q, "status") == "complete" { format!("Done · {} · {goal} · {}, {}", s(q, "title"), when(c, n(&q["evidence"], "at")), word(&q["evidence"]["ref"])) } else { format!("Open · {} · {goal}", s(q, "title")) }
}
fn boss_line(b: &Value) -> String {
    match s(b, "state") { "unknown" => "Backlog: unknown.".into(), "defeated" => "Backlog: every task in this world is finished.".into(), _ => format!("Backlog: {} in this world.", plural(n(b, "hp"), "unfinished task", "unfinished tasks")) }
}
fn focus_line(c: &Clock, x: &Value) -> String {
    let crew: Vec<String> = list(x, "checkIns").iter().filter(|i| i["who"] != x["host"]).map(|i| format!("{} ({})", s(i, "who"), s(i, "note"))).collect();
    let span = if x["endedAt"].is_null() { format!("started {}, still running", when(c, n(x, "startedAt"))) } else { format!("{} to {} · {}", when(c, n(x, "startedAt")), when(c, n(x, "endedAt")), match s(x, "outcome") { "goal-met" => "goal met", "goal-not-met" => "goal not met", _ => "result not known" }) };
    format!("{} · {span} · {}", s(x, "goal"), if crew.is_empty() { "no crew step was recorded during it".into() } else { format!("crew at work meanwhile: {}", crew.join(", ")) })
}
fn command_line(c: &Clock, e: &Value) -> String {
    let end = if e["exitCode"].is_null() { format!("recorded as {}, no exit code", word(&e["said"])) } else { format!("{}, exit code {}", word(&e["said"]), word(&e["exitCode"])) };
    format!("{} · {} · {} · {end}", when(c, n(e, "at")), word(&e["session"]), word(&e["command"]).split_whitespace().collect::<Vec<_>>().join(" "))
}
fn hours_line(c: &Clock, p: &Value) -> String {
    let state = match s(p, "state") { "open" => "Open", "closed" => "Closed", "stale" => "Unknown now", _ => "Unknown" };
    format!("{}: {state}{}{}{}", s(p, "label"), if s(p, "source").is_empty() { " · never heard from".into() } else { format!(" · {}", s(p, "source")) }, if n(p, "nextAt") > 0 { format!(" · next run {}", when(c, n(p, "nextAt"))) } else { String::new() }, if s(p, "state") == "stale" { format!(" · last heard {}", when(c, n(p, "at"))) } else { String::new() })
}
fn stretch(after: &Value, up_to: &Value) -> String { if after.is_null() { "the seal file itself was damaged".into() } else { format!("the first difference is after event {}, up to event {}", word(after), word(up_to)) } }
fn seal_line(d: &Desk, k: &Keeper, waiting: i64) -> String {
    let c = &d.clock;
    if k.damaged { return "The seal file is damaged or was edited, so it cannot vouch for the record.".into(); }
    if let Some((b, at)) = &k.broken { return format!("The record does not match its seal: {}. Found {}. Something was changed, removed or lost there. Nothing after it is sealed until you start a new seal.", stretch(&b.after.into(), &b.up_to.into()), when(c, *at)); }
    if k.seal.is_none() && d.look { return "This copy came without a seal, so its record cannot be compared, and a copy to look at is not sealed.".into(); }
    let Some(at) = k.checked else { return "The record has not been compared with its seal since the app was opened.".into() };
    let Some((head, sealed)) = k.seal.as_ref().and_then(|x| Some((x.head.as_ref()?.0, x.sealed_at.unwrap_or(0)))) else { return "Nothing has been recorded in this world yet, so there is nothing to seal.".into() };
    format!("Whole when last compared, {}. Sealed up to event {head}, {}.{}", when(c, at), when(c, sealed), if waiting > 0 { format!(" {} not sealed yet.", plural(waiting, "newer event", "newer events")) } else { String::new() })
}

// The panel

struct View { problem: Option<String>, quests: Value, subjects: [Vec<String>; 3], focus: Value, box_: Value, heat: Value, hours: Vec<Value>, topics: Vec<Value>, waiting: i64 }
fn view(d: &mut Desk, search: &str, k: &Keeper) -> Res<View> {
    let (problem, kept) = match saved(d) { Ok(v) => (None, v), Err(e) => (Some(e.0), json!({ "quests": [], "focus": [], "topics": [] })) };
    let running = d.working().map_or(Ok(Value::Null), |w| Ok::<_, Fail>(if w.active { (!d.paused()?).into() } else { Value::Null }))?;
    let (db, now) = (d.harness().db(), d.clock.now());
    let names = |sql: &str| -> Res<Vec<String>> { Ok(db.all(sql, &[])?.iter().map(|r| word(&r["name"])).collect()) };
    let sealed = k.seal.as_ref().and_then(|x| x.head.as_ref()).map_or(0, |h| h.0);
    Ok(View {
        problem, quests: board::quests(db, &rows(&kept, "quests"))?, focus: board::focus(db, &rows(&kept, "focus"))?,
        subjects: [names("SELECT DISTINCT name FROM checks ORDER BY name LIMIT 100")?, names("SELECT name FROM projects ORDER BY name LIMIT 100")?, names("SELECT name FROM agents ORDER BY name LIMIT 100")?],
        box_: board::black_box(db, search, 200)?, heat: board::heatmap(db, now)?, hours: board::hours(db, now, &running, &[])?, topics: list(&kept, "topics").to_vec(),
        waiting: db.int("SELECT COUNT(*) n FROM events WHERE id>?", &[sealed.into()])?,
    })
}
#[derive(Default)]
pub struct Station { kept: Kept<View>, seal: Keeper, form: Form, search: String }
fn lines(ui: &mut Ui, all: impl Iterator<Item = String>, none: &str) { let mut any = false; for l in all { any = true; ui.label(l); } if !any { quiet(ui, none); } }
impl Tool for Station {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let (seal, search) = (&mut self.seal, &self.search);
        let v = match self.kept.get(c.desk.stamp, || { seal.look(c.desk); view(c.desk, search, seal) }) { Ok(v) => v, Err(e) => { ui.label(format!("The Station Board could not be read. {e}")); return; } };
        let clock = c.desk.clock.clone();
        let mut again = false;
        if let Some(p) = &v.problem { ui.label(p); }
        let write = can && v.problem.is_none();

        heading(ui, "Quest Board");
        ui.label(boss_line(&v.quests["boss"]));
        quiet(ui, "A quest finishes only when this world records the matching event after you put it up. There is no button to finish one. A scripted demo task does not count.");
        let quests = list(&v.quests, "view");
        if quests.is_empty() { quiet(ui, "No quests are up."); }
        let ids: Vec<String> = quests.iter().map(|q| word(&q["id"])).collect();
        let titles = name_all(ids.iter().map(String::as_str).zip(quests.iter().map(|q| s(q, "title"))), &[], |_| vec![]);
        for (q, id) in quests.iter().zip(&ids) { card(ui, |ui| {
            ui.label(quest_line(&clock, q));
            if button(ui, write, "Take down", &format!("Take down {}", titles.get(id).map_or("", String::as_str))) { c.act(|d| take_down(d, n(q, "id"), s(q, "title"))); }
        }); }
        fold(ui, "station quest", "Put up a quest", quests.is_empty(), |ui| {
            let title = self.form.line(ui, write, "Quest", 120, "", "What you want to see done");
            let kind = self.form.pick(ui, write, "Finishes when", &options(board::KINDS), "check");
            let mut which = vec![(String::new(), "Any".to_owned())];
            which.extend(v.subjects[board::KINDS.iter().position(|k| k.0 == kind).unwrap_or(0)].iter().map(|x| (x.clone(), x.clone())));
            let mut subject = self.form.pick(ui, write, "Which one", &which, "");
            if !which.iter().any(|w| w.0 == subject) { subject.clear(); self.form.set("Which one", ""); }
            if main_button(ui, write, "Put up the quest", "Put up the quest") && c.act(|d| put_up(d, &title, &kind, &subject)) { self.form.set("Quest", ""); }
        });

        heading(ui, "Focus Cave");
        let sessions = list(&v.focus, "sessions");
        lines(ui, sessions.iter().rev().take(8).map(|x| focus_line(&clock, x)), "No focus session yet.");
        if sessions.iter().any(|x| x["endedAt"].is_null()) {
            ui.horizontal_wrapped(|ui| for (label, met) in [("End it, goal met", Some(true)), ("End it, goal not met", Some(false)), ("End it, I cannot tell", None)] { if button(ui, write, label, label) { c.act(|d| end_focus(d, met)); } });
        } else {
            let goal = self.form.line(ui, write, "Goal", 120, "", "What this session is for");
            if main_button(ui, write, "Start a focus session", "Start a focus session") && c.act(|d| begin_focus(d, &goal)) { self.form.set("Goal", ""); }
        }

        heading(ui, "Black Box");
        let sum = &v.box_["summary"];
        quiet(ui, format!("Latest {}: {} ended with exit code 0, {} with another code, {} without one. Text that looks like a key is hidden.", plural(n(sum, "total"), "recorded command", "recorded commands"), n(sum, "success"), n(sum, "failure"), n(sum, "unknown")));
        let find = self.form.line(ui, true, "Look for", 100, &self.search, "Part of a command");
        ui.horizontal_wrapped(|ui| {
            if button(ui, true, "Search commands", "Search commands") { self.search = js::trim(&find).into(); again = true; }
            if !self.search.is_empty() && button(ui, true, "Show all commands", "Show all commands") { self.search.clear(); self.form.set("Look for", ""); again = true; }
        });
        if !self.search.is_empty() && !again { quiet(ui, format!("{} with “{}”.", plural(n(&v.box_, "found"), "command", "commands"), self.search)); }
        let entries = list(&v.box_, "entries");
        let long = entries.len() > 12;
        lines(ui, entries.iter().take(12).map(|e| command_line(&clock, e)), if self.search.is_empty() { "No command has been recorded in this world." } else { "Nothing matches." });
        if long { fold(ui, "station commands", format!("{} more", entries.len() - 12), false, |ui| for e in &entries[12..] { ui.label(command_line(&clock, e)); }); }

        heading(ui, "Record Seal");
        ui.label(seal_line(c.desk, &self.seal, v.waiting));
        quiet(ui, "Every recorded event is hashed together with the one before it, so a later change, a removal or an insertion shows. It is not a lock: someone who can rewrite both the record and its seal file can hide a change, unless you kept a code somewhere else. A power cut can also lose the newest events.");
        if can { quiet(ui, "The native edition compares and seals the record while this tool is open."); }
        if let Some(x) = &self.seal.seal {
            if x.begun_with > 0 { quiet(ui, format!("Sealing began {}, when event {} was the newest. The seal cannot vouch for what happened to events up to there before that.", when(&clock, x.begun_at), x.begun_with)); }
            for b in &x.breaks { quiet(ui, format!("An earlier seal ended {}: {}.", when(&clock, n(b, "foundAt")), stretch(&b["after"], &b["upTo"]))); }
        }
        if let Some(t) = &self.seal.trouble { ui.label(format!("Trouble: {t}")); }
        if let Some(code) = self.seal.code() {
            ui.label("Code to keep outside this computer");
            exact(ui, &code);
            if button(ui, true, "Copy the code", "Copy the seal code") { ui.ctx().copy_text(code); *c.say = "Seal code copied.".into(); }
        }
        let old = self.form.line(ui, true, "A code you kept earlier", 120, "", "Event number, a dot, 64 letters and digits");
        // Both only read, so a copy that is looked at can be compared too.
        ui.horizontal_wrapped(|ui| {
            if button(ui, true, "Compare with that code", "Compare with that code") { *c.say = compare(c.desk, &old).unwrap_or_else(|e| e.0); }
            if button(ui, true, "Check the whole record now", "Check the whole record now") {
                *c.say = match self.seal.check(c.desk) { Some(true) => "The whole record matches its seal.", Some(false) => "The record does not match its seal.", None => "The record could not be compared with a seal." }.into();
                again = true;
            }
        });
        if !self.seal.whole() && button(ui, can, "Start a new seal from here", "Start a new seal from here") { let k = &mut self.seal; c.act(|d| k.restart(d)); }

        heading(ui, "Activity Map");
        quiet(ui, format!("Events recorded in the last {} hours{}.", word(&v.heat["hours"]), if v.heat["capped"] == true { ", newest 20,000 only" } else { "" }));
        for z in list(&v.heat, "zones") {
            if s(z, "state") != "measured" { quiet(ui, format!("{}: unknown, this place records no events", s(z, "label"))); continue; }
            ui.label(format!("{}: {}", s(z, "label"), plural(n(z, "count"), "recorded event", "recorded events")));
            if n(z, "count") == 0 { continue; } // a bar would draw a dot for nothing
            let bar = ui.add(egui::ProgressBar::new(z["intensity"].as_f64().unwrap_or(0.0) as f32).desired_height(6.0));
            let heard = format!("{}, compared with the busiest place", s(z, "label"));
            bar.widget_info(|| egui::WidgetInfo::labeled(egui::Role::ProgressIndicator, true, &heard));
        }

        heading(ui, "Mall Hours");
        quiet(ui, "Schedules run only while this app is open and dispatch is on. A relay worker is open while its link is up.");
        lines(ui, v.hours.iter().map(|p| hours_line(&clock, p)), "Nothing here has a schedule and no relay worker is enrolled.");

        heading(ui, "Post Office");
        quiet(ui, "Notices on this computer have not been moved into the native edition yet, so none is shown from here.");
        let on: Vec<&str> = board::TOPICS.iter().filter(|t| v.topics.iter().any(|x| *x == t.0)).map(|t| t.1).collect();
        if !on.is_empty() { quiet(ui, format!("Chosen in the desktop edition, and kept: {}.", on.join(", "))); }
        if again { self.kept.forget(); }
    }
}
