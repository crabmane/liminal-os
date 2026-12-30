//! colony.gd: the greenhouse colony simulation, a smaller form of the desktop's core/colony.rs. It is a
//! game. What differs from the desktop: a tick is 30 seconds and at most 120 are caught up after an
//! absence, nothing runs in the background and looking saves nothing, the crew is June, Kit and Moss with
//! up to sixteen travelers on staff as guests, factions are formed only when asked, a task that ended and a
//! saved crew chat reply are each heard of once, and all of it lives inside the profile. That a model is
//! told of moods is not in this edition. The task board and the chat are read and never changed.
use crate::{custom_crew as crew, exact_text::is_number, factions::{self, Factions}, gd, gd::text, profile::Profile};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const SECTION: &str = "colony_sim";
/// What the colony has heard of: the numbers of the ended tasks, and for each of the crew when the last
/// crew chat reply was saved.
pub const HEARD: &str = "colony_heard";
const TICK_SECONDS: f64 = 30.0;
const CATCH_UP: i64 = 120;
const EVENT_KEEP: usize = 12;
const EVENT_TEXT: usize = 240;
const TICK_LIMIT: f64 = 1.0e12;
/// ID, name and role of the first three.
pub const CREW: [(&str, &str, &str); 3] = [("june", "June", "Archivist"), ("kit", "Kit", "Engineer"), ("moss", "Moss", "Reviewer")];
pub const JOBS: [(&str, &str); 5] = [("auto", "Role default"), ("hydroponics", "Hydroponics"), ("generator", "Generator"), ("workshop", "Workshop"), ("archive", "Archive")];
pub const DUTIES: [(&str, &str); 5] = [("work", "on a real task"), ("job", "at their job"), ("rest", "resting"), ("socialize", "socializing"), ("wander", "wandering")];
const STOCK: [&str; 3] = ["rations", "power", "parts"];
pub const UNREADABLE: &str = "The saved colony uses a format this build cannot read. Nothing was changed.";
pub const NOT_STARTED: &str = "Start the colony clock first.";
pub const NOT_FORMED: &str = "Form the factions first.";
pub const NOBODY: &str = "Choose somebody in this colony.";
pub const NO_GUEST: &str = "Choose a traveler on staff who is not in this colony.";

#[derive(Clone, Debug, PartialEq)]
pub struct Member { pub energy: f64, pub mood: f64, pub social: f64, pub duty: String, pub job: String }
#[derive(Clone, Debug)]
pub struct Colony {
    pub tick: i64, pub at: f64,
    /// Rations, power and parts.
    pub stock: [f64; 3],
    pub crew: Vec<(String, Member)>, pub events: Vec<(i64, String)>, pub factions: Option<Factions>,
    pub names: Vec<(String, String)>, tasks: Vec<i64>, talks: Map<String, Value>,
}
fn first(id: &str) -> Option<&'static (&'static str, &'static str, &'static str)> { CREW.iter().find(|c| c.0 == id) }
pub fn role(id: &str) -> &'static str { first(id).map_or("Traveler", |c| c.2) }
pub fn job_of<'a>(id: &str, job: &'a str) -> &'a str { if job != "auto" { return job; } match role(id) { "Engineer" => "workshop", "Reviewer" => "generator", _ => "archive" } }
fn newcomer() -> Member { Member { energy: 80.0, mood: 60.0, social: 60.0, duty: "job".into(), job: "auto".into() } }
fn number(v: Option<&Value>, low: f64, high: f64) -> Option<f64> { v.and_then(Value::as_f64).filter(|f| (low..=high).contains(f)) }
fn whole(v: Option<&Value>) -> Option<i64> { gd::whole(v, 1, TICK_LIMIT as i64) }
fn moment(v: Option<&Value>) -> Option<&str> { v.and_then(Value::as_str).filter(|s| !s.is_empty() && gd::len(s) <= 40) }
/// A number from 0 up to 1 that depends only on the tick and which draw it is.
fn draw(tick: i64, which: usize) -> f64 { f64::from(u32::from_str_radix(&gd::sha256(&format!("colony-sim-v1:{tick}:{which}"))[..8], 16).unwrap_or(0)) / 4294967296.0 }
/// Crew with a task running on the task board.
pub fn working(tasks: &[Value]) -> Vec<String> {
    let mut busy = vec![];
    for id in tasks.iter().filter(|t| t["state"] == "running").map(|t| text(t, "crew").to_lowercase()) { if !busy.contains(&id) { busy.push(id); } }
    busy
}
fn ended(tasks: &[Value]) -> Vec<(i64, &Value)> { tasks.iter().filter(|t| ["done", "failed", "cancelled"].contains(&text(t, "state"))).filter_map(|t| Some((whole(t.get("id"))?, t))).collect() }

impl Colony {
    pub fn fresh() -> Self { Self { tick: 0, at: 0.0, stock: [40.0, 40.0, 6.0], crew: CREW.iter().map(|c| (c.0.into(), newcomer())).collect(), events: vec![], factions: None, names: vec![], tasks: vec![], talks: Map::new() } }
    fn named(&self, id: &str) -> String { self.names.iter().find(|n| n.0 == id).map(|n| n.1.clone()).unwrap_or_else(|| first(id).map_or(id, |c| c.1).into()) }
    fn member(&mut self, id: &str) -> Option<&mut Member> { self.crew.iter_mut().find(|m| m.0 == id).map(|m| &mut m.1) }
    fn has(&self, id: &str) -> bool { self.crew.iter().any(|m| m.0 == id) }
    fn tell(&mut self, text: String) { self.events.push((self.tick, text)); self.trim(); }
    fn trim(&mut self) { let n = self.events.len().saturating_sub(EVENT_KEEP); self.events.drain(..n); }

    /// One tick on plain data: duties and jobs, upkeep, moods, then at most one seeded event. A real task
    /// always wins over a simulated duty. Without factions the whole crew is one company. `drawn` holds the
    /// numbers behind the event; only a test passes its own.
    pub fn step(&mut self, busy: &[String], drawn: Option<[f64; 3]>) {
        let draws = drawn.unwrap_or_else(|| [0, 1, 2].map(|i| draw(self.tick, i)));
        let (mut together, mut said, mut at_work) = (vec![], vec![], 0);
        for i in 0..self.crew.len() {
            let id = self.crew[i].0.clone();
            let m = &mut self.crew[i].1;
            if busy.contains(&id) { at_work += 1; m.duty = "work".into(); m.energy -= 3.0; m.social -= 1.0; continue; }
            m.duty = if m.duty == "rest" && m.energy < 90.0 || m.energy < 25.0 { "rest" } else if m.social < 25.0 { "socialize" } else if m.mood < 15.0 { "wander" } else { "job" }.into();
            match m.duty.as_str() {
                "rest" => m.energy += 8.0,
                "socialize" => { m.social += 10.0; m.mood += 1.0; together.push(id); }
                "wander" => { m.mood += 4.0; m.energy -= 1.0; }
                _ => {
                    m.energy -= 2.0;
                    m.social -= 1.0;
                    match job_of(&id, &m.job.clone()) {
                        "hydroponics" => self.stock[0] += 3.0,
                        "generator" => self.stock[1] += 4.0,
                        "workshop" => self.stock[2] += 1.0,
                        _ => for (other, o) in &mut self.crew { if self.factions.as_ref().is_none_or(|f| f.of(other) == f.of(&id)) { o.mood += 1.0; } },
                    }
                }
            }
        }
        if let Some(f) = &mut self.factions { f.met(&together); }
        let count = self.crew.len() as f64;
        self.stock[0] -= 0.5 * count;
        self.stock[1] -= 0.5 * count + f64::from(at_work);
        for (id, m) in &mut self.crew {
            m.mood += self.factions.as_ref().map_or(1.0, |f| f.company(id));
            if self.stock[0] <= 0.0 { m.mood -= 3.0; }
            if self.stock[1] <= 0.0 { m.mood -= 2.0; m.energy -= 1.0; }
            if m.energy < 15.0 { m.mood -= 2.0; }
            if m.social < 15.0 { m.mood -= 1.0; }
            m.social -= 1.0;
        }
        if draws[0] < 0.06 {
            match draws[1] {
                r if r < 0.25 => { self.stock[0] += 15.0; self.stock[2] += 2.0; said.push("A supply drop docked: rations and spare parts.".into()); }
                r if r < 0.4 => { self.stock[1] -= 10.0; said.push("A power surge tripped the breakers.".into()); }
                r if r < 0.55 => if self.stock[2] >= 2.0 { self.stock[2] -= 2.0; said.push("A pump broke down; spare parts fixed it.".into()); } else {
                    self.stock[1] -= 15.0;
                    for (_, m) in &mut self.crew { m.mood -= 3.0; }
                    said.push("A pump broke down and there were no parts to fix it.".into());
                },
                r if r < 0.75 => {
                    let i = (self.crew.len() - 1).min((draws[2] * count) as usize);
                    self.crew[i].1.mood += 15.0;
                    said.push(format!("{} had a burst of inspiration.", self.named(&self.crew[i].0)));
                }
                r => if let Some((told, by, two)) = self.factions.as_mut().and_then(|f| f.event(r, draws[2])) {
                    for (id, m) in &mut self.crew { if self.factions.as_ref().is_some_and(|f| two.iter().any(|t| t == f.of(id))) { m.mood += by; } }
                    said.push(told);
                },
            }
        }
        for (_, m) in &mut self.crew { for need in [&mut m.energy, &mut m.mood, &mut m.social] { *need = need.clamp(0.0, 100.0); } }
        for kept in &mut self.stock { *kept = kept.clamp(0.0, 999.0); }
        self.tick += 1;
        for text in said { self.events.push((self.tick, text)); }
        self.trim();
    }
    /// Each task that ended since the last time is heard of once: a finished one lifts the mood of whoever
    /// did it, a failed one lowers it, and work handed on between two factions brings those closer.
    fn hear(&mut self, p: &Profile, tasks: &[Value]) -> bool {
        let over = ended(tasks);
        let mut news = false;
        for (n, job) in &over {
            if self.tasks.contains(n) { continue; }
            news = true;
            let id = text(job, "crew").to_lowercase();
            let done = job["state"] == "done";
            let Some(m) = self.member(&id).filter(|_| job["state"] != "cancelled") else { continue };
            m.mood = (m.mood + if done { 20.0 } else { -8.0 }).clamp(0.0, 100.0);
            let told = format!("{} {}: {}", self.named(&id), if done { "finished a real task" } else { "hit a block in a real task" }, text(job, "title"));
            self.tell(told.chars().take(EVENT_TEXT).collect());
            if let Some(f) = self.factions.as_mut().filter(|_| done) {
                for (_, earlier) in over.iter().filter(|(_, e)| gd::same(e.get("id"), job.get("after"))) {
                    let from = f.of(&text(earlier, "crew").to_lowercase()).to_owned();
                    let to = f.of(&id).to_owned();
                    if !from.is_empty() { f.bump(&from, &to, 6.0); }
                }
            }
        }
        if news { self.tasks = over.iter().map(|o| o.0).collect(); }
        // Being talked to is company: 15 social and 2 mood for each saved crew chat reply.
        for i in 0..self.crew.len() {
            let talks = talked(p, &mut self.talks, &self.crew[i].0) as f64;
            if talks == 0.0 { continue; }
            news = true;
            let m = &mut self.crew[i].1;
            m.social = (m.social + 15.0 * talks).clamp(0.0, 100.0);
            m.mood = (m.mood + 2.0 * talks).clamp(0.0, 100.0);
        }
        news
    }
    /// The news and the ticks that are owed: how many were run, how many dropped, and whether anything changed.
    fn settle(&mut self, p: &Profile, tasks: &[Value], now: f64) -> (i64, i64, bool) {
        let news = self.hear(p, tasks);
        let elapsed = now - self.at;
        if elapsed < 0.0 { self.at = now; return (0, 0, true); }
        let due = due(elapsed);
        let ticks = due.min(CATCH_UP);
        let busy = working(tasks);
        for _ in 0..ticks { self.step(&busy, None); }
        // After a long absence the rest is dropped and the count starts again. Otherwise the part of a tick
        // already waited is kept.
        self.at = if due > CATCH_UP { now } else { self.at + ticks as f64 * TICK_SECONDS };
        (ticks, due - ticks, ticks > 0 || news)
    }
    fn store(mut self, p: &mut Profile) -> Res<()> {
        let crew = std::mem::take(&mut self.crew);
        self.talks.retain(|id, _| crew.iter().any(|m| m.0 == *id));
        let rows: Map<String, Value> = crew.iter().map(|(id, m)| (id.clone(), json!({"energy": m.energy, "mood": m.mood, "social": m.social, "duty": m.duty, "job": m.job}))).collect();
        let mut parts = vec![(SECTION, json!({"version": if crew.len() == CREW.len() { 1 } else { 2 }, "tick": self.tick, "at": self.at, "stock": {"rations": self.stock[0], "power": self.stock[1], "parts": self.stock[2]}, "crew": rows,
            "events": self.events.iter().map(|(t, s)| json!({"tick": t, "text": s})).collect::<Vec<_>>()}))];
        if let Some(f) = &self.factions { parts.push((factions::SECTION, f.value())); }
        let mut heard = Map::new();
        if !self.tasks.is_empty() { heard.insert("tasks".into(), json!(self.tasks)); }
        if !self.talks.is_empty() { heard.insert("talks".into(), Value::Object(self.talks)); }
        if !heard.is_empty() { parts.push((HEARD, Value::Object(heard))); }
        p.set_values(parts).map_err(|_| Fail::new("Could not save the colony."))
    }
}
fn due(elapsed: f64) -> i64 { (elapsed / TICK_SECONDS).floor().min(1.0e9) as i64 }
/// How many saved crew chat replies of this one are new, and marks them as heard of. Only the times they
/// were saved are kept. The clock may be set back, so the last one heard of is looked up and not compared.
fn talked(p: &Profile, heard: &mut Map<String, Value>, id: &str) -> usize {
    let turns = p.section("crew_chat").get(first(id).map_or(id, |c| c.1)).and_then(Value::as_array);
    let times: Vec<&str> = turns.into_iter().flatten().filter_map(|t| moment(t.get("at"))).collect();
    let Some(last) = times.last() else { return 0 };
    let count = times.len() - times.iter().rposition(|t| heard.get(id).is_some_and(|h| h == t)).map_or(0, |i| i + 1);
    heard.insert(id.into(), json!(last));
    count
}
pub fn started(p: &Profile) -> bool { !p.section(SECTION).is_empty() }

/// The colony as saved, with what is owed now. Saves nothing.
pub fn view(p: &Profile, tasks: &[Value], now: f64) -> Res<Value> {
    let c = snapshot(p).ok_or(Fail::new(UNREADABLE))?;
    let started = started(p);
    let elapsed = now - c.at;
    let due = if started && elapsed >= 0.0 { due(elapsed) } else { 0 };
    let busy = working(tasks);
    let rows: Vec<Value> = c.crew.iter().map(|(id, m)| json!({"id": id, "name": c.named(id), "role": role(id), "guest": first(id).is_none(), "working": busy.contains(id), "duty": m.duty, "job": m.job, "energy": m.energy, "mood": m.mood, "social": m.social})).collect();
    Ok(json!({"started": started, "tick": c.tick, "stock": {"rations": c.stock[0], "power": c.stock[1], "parts": c.stock[2]}, "crew": rows, "events": c.events.iter().map(|(t, s)| json!({"tick": t, "text": s})).collect::<Vec<_>>(),
        "factions": c.factions.as_ref().map_or(json!({}), Factions::value), "waiting": crew::staff(p).into_iter().filter(|r| !c.has(text(r, "id"))).collect::<Vec<_>>(),
        "owed": due.min(CATCH_UP), "dropped": (due - CATCH_UP).max(0), "behind": started && elapsed < 0.0}))
}
/// Saves the starting colony and begins counting ticks from now.
pub fn start(p: &mut Profile, tasks: &[Value], now: f64) -> Res<()> {
    let mut c = snapshot(p).ok_or(Fail::new(UNREADABLE))?;
    if started(p) { return Ok(()); }
    c.at = now;
    // What ended before the colony began is no news to it.
    c.tasks = ended(tasks).iter().map(|e| e.0).collect();
    for i in 0..c.crew.len() { talked(p, &mut c.talks, &c.crew[i].0); }
    c.store(p)
}
fn running(p: &Profile) -> Res<Colony> {
    let c = snapshot(p).ok_or(Fail::new(UNREADABLE))?;
    if started(p) { Ok(c) } else { fail!("{NOT_STARTED}") }
}
/// Runs the ticks owed since the last save, at most 120: how many were run and how many dropped.
pub fn catch_up(p: &mut Profile, tasks: &[Value], now: f64) -> Res<(i64, i64)> {
    let mut c = running(p)?;
    let (ticks, dropped, changed) = c.settle(p, tasks, now);
    if changed { c.store(p)?; }
    Ok((ticks, dropped))
}
/// Gives one crew member a job. The ticks already owed are run with the old job first.
pub fn assign_job(p: &mut Profile, tasks: &[Value], now: f64, id: &str, job: &str) -> Res<()> {
    if !JOBS.iter().any(|j| j.0 == job) { fail!("Choose a colony job."); }
    let mut c = running(p)?;
    if !c.has(id) { fail!("{NOBODY}"); }
    let changed = c.settle(p, tasks, now).2;
    let m = c.member(id).ok_or(Fail::new(NOBODY))?;
    if m.job == job && !changed { return Ok(()); }
    m.job = job.into();
    c.store(p)
}
/// Runs what is owed, then `act` on the colony, and saves both together. `act` says why not.
fn change(p: &mut Profile, tasks: &[Value], now: f64, formed: bool, act: impl FnOnce(&Profile, &mut Colony) -> Res<()>) -> Res<()> {
    let mut c = running(p)?;
    if formed && c.factions.is_none() { fail!("{NOT_FORMED}"); }
    c.settle(p, tasks, now);
    act(p, &mut c)?;
    c.store(p)
}
/// Takes a traveler on staff into the colony, or lets one go. Neither changes their work, their
/// permissions or where they are.
pub fn invite(p: &mut Profile, tasks: &[Value], now: f64, id: &str) -> Res<()> {
    change(p, tasks, now, false, |p, c| {
        if c.has(id) || !c.names.iter().any(|n| n.0 == id) { fail!("{NO_GUEST}"); }
        c.crew.push((id.into(), newcomer()));
        talked(p, &mut c.talks, id);
        if let Some(f) = &mut c.factions { f.welcome(id); }
        Ok(())
    })
}
pub fn see_off(p: &mut Profile, tasks: &[Value], now: f64, id: &str) -> Res<()> {
    change(p, tasks, now, false, |_, c| {
        if first(id).is_some() || !c.has(id) { fail!("{NOBODY}"); }
        c.crew.retain(|m| m.0 != id);
        if let Some(f) = &mut c.factions { f.leave(id); }
        Ok(())
    })
}
/// Gives the colony its first three factions, each with one of the crew.
pub fn form_factions(p: &mut Profile, tasks: &[Value], now: f64) -> Res<()> {
    change(p, tasks, now, false, |_, c| {
        if c.factions.is_some() { fail!("The factions are formed already."); }
        let mut f = Factions::fresh();
        for (id, _) in &c.crew { if first(id).is_none() { f.welcome(id); } }
        c.factions = Some(f);
        Ok(())
    })
}
/// The same with the factions at hand; `change` has made sure of them.
fn among(p: &mut Profile, tasks: &[Value], now: f64, act: impl FnOnce(&mut Colony, &mut Factions) -> Res<()>) -> Res<()> {
    change(p, tasks, now, true, |_, c| { let mut f = c.factions.take().ok_or(Fail::new(NOT_FORMED))?; act(c, &mut f)?; c.factions = Some(f); Ok(()) })
}
pub fn found_faction(p: &mut Profile, tasks: &[Value], now: f64, name: &str, motto: &str) -> Res<()> {
    let (name, motto) = (gd::strip(name), gd::strip(motto));
    among(p, tasks, now, |c, f| {
        if let Some(why) = f.refusal(name, motto) { fail!("{why}"); }
        f.add(name, motto);
        c.tell(format!("A new faction formed: {name}."));
        Ok(())
    })
}
pub fn join_faction(p: &mut Profile, tasks: &[Value], now: f64, id: &str, faction: &str) -> Res<()> {
    among(p, tasks, now, |c, f| {
        if !c.has(id) { fail!("{NOBODY}"); }
        if !f.list.iter().any(|r| r.id == faction) { fail!("Choose a faction in this colony."); }
        f.join(id, faction);
        Ok(())
    })
}
/// A truce is bought with rations, so it is a choice with a cost and not a free reset.
pub fn host_feast(p: &mut Profile, tasks: &[Value], now: f64, a: &str, b: &str) -> Res<()> {
    among(p, tasks, now, |c, f| {
        let key = factions::pair(a, b);
        if f.relation(&key).is_none() { fail!("Choose two different factions."); }
        if c.stock[0] < factions::FEAST { fail!("A truce feast needs {} rations.", factions::FEAST); }
        c.stock[0] -= factions::FEAST;
        f.bump(a, b, 15.0);
        let (x, y) = if a < b { (a, b) } else { (b, a) };
        c.tell(format!("You hosted a truce feast for {} and {}.", f.name_of(x), f.name_of(y)));
        Ok(())
    })
}

/// A checked copy of the saved colony, the starting colony when none is saved, or nothing when what is
/// saved cannot be read.
fn snapshot(p: &Profile) -> Option<Colony> {
    let empty = json!({});
    let raw = p.state.get(SECTION).unwrap_or(&empty);
    let formed = p.state.get(factions::SECTION).unwrap_or(&empty);
    let (tasks, talks) = heard(p.state.get(HEARD).unwrap_or(&empty))?;
    let mut names: Vec<(String, String)> = CREW.iter().map(|c| (c.0.into(), c.1.into())).collect();
    names.extend(crew::staff(p).iter().map(|r| (text(r, "id").to_owned(), text(r, "name").to_owned())));
    if raw.as_object()?.is_empty() {
        let none = formed.as_object().is_some_and(Map::is_empty) && tasks.is_empty() && talks.is_empty();
        return none.then(|| Colony { names, ..Colony::fresh() });
    }
    let version = [1, 2].into_iter().find(|n| is_number(raw.get("version"), *n))?;
    let (kept, saved, told) = (raw.get("stock")?.as_object()?, raw.get("crew")?.as_object()?, raw.get("events")?.as_array()?);
    if gd::map(raw).len() != 6 || kept.len() != STOCK.len() || !company(p, saved, version) || told.len() > EVENT_KEEP { return None; }
    let ids: Vec<&str> = saved.keys().map(String::as_str).collect();
    let mut c = Colony { tick: gd::whole(raw.get("tick"), 0, TICK_LIMIT as i64)?, at: number(raw.get("at"), 0.0, 1.0e12)?, stock: [0.0; 3], crew: vec![], events: vec![], factions: Factions::read(formed, &ids)?, names, tasks, talks };
    for (i, kind) in STOCK.iter().enumerate() { c.stock[i] = number(kept.get(*kind), 0.0, 999.0)?; }
    // In the order of the staff, since a saved file keeps no order of its own.
    let known: Vec<String> = c.names.iter().map(|n| n.0.clone()).filter(|id| saved.contains_key(id)).collect();
    let gone: Vec<String> = saved.keys().filter(|id| !known.contains(id)).cloned().collect();
    for id in known.iter().chain(&gone) {
        let m = &saved[id];
        let (duty, job) = (text(m, "duty"), text(m, "job"));
        if gd::map(m).len() != 5 || !DUTIES.iter().any(|d| d.0 == duty) || !JOBS.iter().any(|j| j.0 == job) { return None; }
        let need = |k: &str| number(m.get(k), 0.0, 100.0);
        let row = Member { energy: need("energy")?, mood: need("mood")?, social: need("social")?, duty: duty.into(), job: job.into() };
        if known.contains(id) { c.crew.push((id.clone(), row)); } else if let Some(f) = &mut c.factions { f.leave(id); }
    }
    for e in told {
        let line = e.get("text")?.as_str().filter(|t| gd::len(t) <= EVENT_TEXT)?;
        if gd::map(e).len() != 2 { return None; }
        c.events.push((number(e.get("tick"), 0.0, TICK_LIMIT)? as i64, line.into()));
    }
    Some(c)
}
/// Whether these can be the crew of a colony of this version: the first three alone, or with guests.
fn company(p: &Profile, saved: &Map<String, Value>, version: i64) -> bool {
    let guests: Vec<&String> = saved.keys().filter(|id| first(id).is_none()).collect();
    CREW.iter().all(|c| saved.contains_key(c.0)) && if version == 1 { guests.is_empty() } else { !guests.is_empty() && guests.len() <= crew::LIMIT && guests.iter().all(|id| crew::allows_id(Some(&json!(id)))) && !crew::unreadable(p) }
}
/// What was heard of, or nothing when that part cannot be read. An empty part is never saved.
fn heard(raw: &Value) -> Option<(Vec<i64>, Map<String, Value>)> {
    let (mut tasks, mut talks) = (vec![], Map::new());
    for (part, v) in raw.as_object()? {
        match part.as_str() {
            "tasks" => tasks = v.as_array().filter(|l| !l.is_empty())?.iter().map(|n| whole(Some(n))).collect::<Option<_>>()?,
            "talks" => { talks = v.as_object().filter(|m| !m.is_empty())?.clone(); if !talks.iter().all(|(id, at)| (first(id).is_some() || crew::allows_id(Some(&json!(id)))) && moment(Some(at)).is_some()) { return None; } }
            _ => return None,
        }
    }
    Some((tasks, talks))
}
