//! The optional case "The missing Platform 13" and the Midnight Bureau's folio
//! (src/core/casebook.js): fixed fiction and saved rows of progress in the colony save. No work waits
//! for it. The folio links to one recorded completed task by its event's identity and time alone; the
//! harness database is only read, and never a task's title, text or result.
use liminal_base::{fail, ids, js, json, Db, Map, Res, Value};

type Row = Map<String, Value>;
pub struct Step { pub at: &'static str, pub label: &'static str, pub prompt: &'static str, pub found: &'static str, pub options: &'static [(&'static str, &'static str)], pub answer: Option<&'static str> }
pub struct Lead { pub id: &'static str, pub name: &'static str, pub item: (&'static str, &'static str), pub steps: &'static [Step] }

/// A district's name, its number on the map and its title.
pub const PLACES: [(&str, &str, &str); 12] = [
    ("nexus", "01", "The Nexus"), ("mall", "02", "Infinite Mall"), ("engineering", "03", "Engineering District"), ("archive", "04", "The Archive"),
    ("observatory", "05", "The Observatory"), ("industrial", "06", "Industrial District"), ("residential", "07", "Residential District"), ("botanical", "08", "Botanical District"),
    ("midnight", "09", "Midnight District"), ("dreamscape", "10", "The Dreamscape"), ("backrooms", "11", "Backrooms Sandbox"), ("hypernet", "12", "Hypernet Transit Hub"),
];
/// The three leads, each finished in its own order, side by side.
pub const LEADS: [Lead; 3] = [
    Lead { id: "where", name: "Where", item: ("Map fragment", "A platform fits behind the retaining wall between 08 and 12."), steps: &[
        Step { at: "residential", label: "Ask the resident on the stoop", prompt: "A resident is watering a window box and has lived here longer than the directory.",
            found: "The resident remembers a cinema opposite a station. “You could hear the last train through the second reel.”",
            options: &[], answer: None },
        Step { at: "midnight", label: "Match a poster", prompt: "Three posters are pasted by the ticket booth. Which one belongs to a cinema opposite a station?",
            found: "LAST TRAIN HOME. Under the title is a yellow door with a round window.",
            options: &[("comet", "COMET SALE: everything must glow"), ("train", "LAST TRAIN HOME: tonight, opposite the station"), ("dolphin", "DOLPHIN SUMMER: matinee only")], answer: Some("train") },
        Step { at: "backrooms", label: "Find the door in the yellow maze", prompt: "Every door in the maze is yellow. Which one is on the poster?",
            found: "Behind the door with the round window a torn plan of a concourse is pinned to the wall. You take it down.",
            options: &[("letterbox", "A yellow door with a brass letterbox"), ("window", "A yellow door with a round window"), ("blank", "A yellow door with no handle")], answer: Some("window") },
        Step { at: "archive", label: "Lay the torn plan over the Archive map", prompt: "The Archive keeps the printed map of the mall under glass. The torn plan is the same scale.",
            found: "The plan covers the map edge to edge, with one thing left over: a platform fits behind the retaining wall between 08 and 12.",
            options: &[], answer: None },
    ] },
    Lead { id: "when", name: "When", item: ("Time stamp", "00:13, and a stop of 47 seconds."), steps: &[
        Step { at: "mall", label: "Watch the dolphin billboard", prompt: "The dolphin billboard loops above the fountain court.",
            found: "The dolphin skips one frame each time the fountain shuts off. In the dark glass, the frame it skips is a clock face.",
            options: &[], answer: None },
        Step { at: "industrial", label: "Match the reflection to a clock", prompt: "Three clocks ride the freight belt. Which one matches the billboard’s reflection?",
            found: "The stopped clock has its face printed backwards. Held up to a reflection it reads thirteen minutes past midnight.",
            options: &[("fast", "A wall clock running a minute fast"), ("mirror", "A stopped clock with a backwards face"), ("pallet", "A counter that numbers pallets")], answer: Some("mirror") },
        Step { at: "observatory", label: "Scrub the night recording", prompt: "The Observatory keeps one fictional night on tape: a prop, not this device’s clock or logs. Where does the tape stop?",
            found: "At 00:13 the tape holds one frame for 47 seconds, then carries on as if nothing happened.",
            options: &[("2347", "23:47"), ("0013", "00:13"), ("0130", "01:30")], answer: Some("0013") },
    ] },
    Lead { id: "how", name: "How", item: ("Punched ticket", "“Board where it rains indoors.”"), steps: &[
        Step { at: "engineering", label: "Reassemble the brass ticket punch", prompt: "Four brass pieces sit in a tray on the bench, with a screw to spare.",
            found: "The punch goes back together. Its marks mean nothing yet: they are cut for a mirror.",
            options: &[], answer: None },
        Step { at: "dreamscape", label: "Read the marks in the mirrored model", prompt: "In the Dreamscape’s mirrored model the punch marks line up as letters: .sroodni sniar ti erehw draoB",
            found: "Read the right way round: “Board where it rains indoors.” That is the rain garden in the Botanical District.",
            options: &[("gap", "“Mind the gap between the hours.”"), ("board", "“Board where it rains indoors.”"), ("shuttle", "“Change here for the Glass Shuttle.”")], answer: Some("board") },
    ] },
];
/// How the stop can end: the choice and what becomes of it.
pub const ENDINGS: [(&str, &str, &str); 2] = [
    ("market", "Restore the stop as a night market",
        "Platform 13 is restored as a night market where residents trade stories. The direct train still runs 08 to 12."),
    ("garden", "Keep it a quiet garden",
        "Platform 13 stays off the public map, a quiet garden reached with the ticket. The direct train still runs 08 to 12."),
];
const SAFETY: &str = "Fiction, kept in the colony save and apart from project history. The case reads no files, changes no clocks, shows no fake errors and runs no code. No task waits for it.";
/// What the folio's anomalies are: the title, the line, and the clue once it was examined. Which one is
/// told follows from the event's number. None is telemetry, an intrusion or a verdict on work.
const BUREAU: [(&str, &str, &str); 3] = [
    ("The unlisted ballroom", "A brass key opens a ballroom that appears on none of the old hotel plans.", "At the lectern, a seating chart is printed for a room that has never existed."),
    ("A call from the thirteenth floor", "The switchboard in the abandoned annex rings once for an extension that was removed.", "A paper desk directory lists the extension as a wardrobe, not an office."),
    ("The duplicate lobby", "The lobby mirror contains a second reception desk, facing away from the first.", "Both desks carry the same fictional guestbook, but the signatures face opposite ways."),
];
const BUREAU_ENDINGS: [(&str, &str); 2] = [("archive", "The Bureau files the imagined account in its fictional case ledger."), ("seal", "The Bureau closes the imagined room and keeps the account for another night.")];

fn place(at: &str) -> (&'static str, &'static str) { PLACES.iter().find(|p| p.0 == at).map_or(("", ""), |p| (p.1, p.2)) }
fn bureau_ending(v: &Value) -> Option<&'static str> { BUREAU_ENDINGS.iter().find(|e| *v == e.0).map(|e| e.1) }
fn valid_source(e: &Row) -> bool { js::safe_int(&e["event_id"]).is_some_and(|n| n > 0) && e["task_id"].as_str().is_some_and(ids::is_uuid) && js::safe_int(&e["event_at"]).is_some_and(|n| n >= 0) }
fn same_source(a: &Row, b: &Row) -> bool { valid_source(a) && valid_source(b) && ["event_id", "task_id", "event_at"].iter().all(|k| a[*k] == b[*k]) }
/// The newest completed task that both its row and its event record, or the one at `anchor` if it still is.
pub fn source(harness: &Db, anchor: Option<&Row>) -> Res<Option<Row>> {
    if anchor.is_some_and(|a| !valid_source(a)) { return Ok(None); }
    let args = anchor.map_or(vec![], |a| vec![a["event_id"].clone(), a["task_id"].clone(), a["event_at"].clone()]);
    harness.get(&format!("SELECT e.id event_id,e.task_id,e.at event_at FROM events e
      JOIN tasks t ON t.id=e.task_id AND t.agent_id=e.agent_id
      WHERE e.type='task.state' AND t.status='done' AND t.finished_at IS NOT NULL
      AND CASE WHEN json_valid(e.data) THEN json_extract(e.data,'$.status') END='done'
      {} ORDER BY e.id DESC LIMIT 1", if anchor.is_some() { " AND e.id=? AND e.task_id=? AND e.at=?" } else { "" }), &args)
}
/// Names the story borrows: a voice for the last scene, and a pair that built the miniature at home.
#[derive(Clone, Debug, Default)]
pub struct Cast { pub voice: Option<String>, pub miniature: Option<[String; 2]> }
impl Cast {
    /// From the crew's agents in order, and the pairs of `CrewLife::view`.
    pub fn of(agents: &[Value], pairs: &Value) -> Self {
        let name = |v: &Value| v["name"].as_str().unwrap_or("").to_owned();
        Self { voice: agents.first().map(name), miniature: pairs.as_array().and_then(|p| p.iter().find(|p| p["bond"]["story"]["id"] == "miniature")).map(|p| [name(&p["a"]), name(&p["b"])]) }
    }
    fn tidy(name: &str) -> Option<&str> { Some(js::trim(name)).filter(|n| !n.is_empty()).map(|n| js::head(n, 60)) }
}
struct Case { ticket: String, leads: [usize; 3], rode: bool, ending: Option<String>, shelved: bool }

/// `db` is the colony save. Making one adds its tables where they are missing.
pub struct Casebook<'a>(&'a Db);
impl<'a> Casebook<'a> {
    pub fn of(db: &'a Db) -> Res<Self> {
        db.exec("CREATE TABLE IF NOT EXISTS casebook(
      id INTEGER PRIMARY KEY CHECK(id = 1),
      ticket TEXT NOT NULL DEFAULT 'booth' CHECK(ticket IN ('booth','taken','placed')),
      lead_where INTEGER NOT NULL DEFAULT 0 CHECK(lead_where BETWEEN 0 AND 4),
      lead_when INTEGER NOT NULL DEFAULT 0 CHECK(lead_when BETWEEN 0 AND 3),
      lead_how INTEGER NOT NULL DEFAULT 0 CHECK(lead_how BETWEEN 0 AND 2),
      rode INTEGER NOT NULL DEFAULT 0 CHECK(rode IN (0,1)),
      ending TEXT CHECK(ending IN ('market','garden')),
      shelved INTEGER NOT NULL DEFAULT 0 CHECK(shelved IN (0,1)))")?;
        db.exec("CREATE TABLE IF NOT EXISTS midnight_folio_v1(
      id INTEGER PRIMARY KEY CHECK(id=1),
      enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      event_id INTEGER, task_id TEXT, event_at INTEGER,
      phase TEXT NOT NULL CHECK(phase IN ('empty','filed','examined','resolved')),
      ending TEXT CHECK(ending IN ('archive','seal')),
      CHECK((phase='empty' AND event_id IS NULL AND task_id IS NULL AND event_at IS NULL) OR
        (phase<>'empty' AND event_id IS NOT NULL AND event_id>0 AND task_id IS NOT NULL AND event_at IS NOT NULL AND event_at>=0)),
      CHECK((phase='resolved' AND ending IS NOT NULL) OR (phase<>'resolved' AND ending IS NULL)))")?;
        Ok(Self(db))
    }
    fn bureau_row(&self) -> Res<Row> {
        let blank = || match json!({"enabled": 0, "event_id": null, "task_id": null, "event_at": null, "phase": "empty", "ending": null}) { Value::Object(m) => m, _ => Row::new() };
        Ok(self.0.get("SELECT enabled,event_id,task_id,event_at,phase,ending FROM midnight_folio_v1 WHERE id=1", &[])?.unwrap_or_else(blank))
    }
    fn save_bureau(&self, patch: &[(&str, Value)]) -> Res<()> {
        let mut r = self.bureau_row()?;
        for (k, v) in patch { r.insert((*k).into(), v.clone()); }
        self.0.run("INSERT INTO midnight_folio_v1(id,enabled,event_id,task_id,event_at,phase,ending) VALUES(1,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,event_id=excluded.event_id,task_id=excluded.task_id,
        event_at=excluded.event_at,phase=excluded.phase,ending=excluded.ending", &["enabled", "event_id", "task_id", "event_at", "phase", "ending"].map(|k| r[k].clone()))?;
        Ok(())
    }
    /// The folio as it may be shown. Putting it away hides all of it and keeps its progress; a link whose
    /// record is gone or changed tells nothing.
    pub fn bureau_view(&self, harness: &Db) -> Res<Value> {
        let r = self.bureau_row()?;
        if r["enabled"] != 1 { return Ok(json!({"enabled": false})); }
        if r["phase"] == "empty" { return Ok(json!({"enabled": true, "phase": "empty", "source": null})); }
        let ending = bureau_ending(&r["ending"]);
        let phase = match r["phase"].as_str() { Some("resolved") => ending.is_some(), Some("filed" | "examined") => r["ending"].is_null(), _ => false };
        if !phase || !valid_source(&r) || !source(harness, Some(&r))?.is_some_and(|s| same_source(&r, &s)) { return Ok(json!({"enabled": true, "phase": "unavailable", "source": null})); }
        let story = BUREAU[(r["event_id"].as_i64().unwrap_or(0) % 3) as usize];
        Ok(json!({"enabled": true, "phase": r["phase"], "source": {"eventId": r["event_id"], "taskId": r["task_id"], "at": r["event_at"]},
            "fiction": {"title": story.0, "line": story.1, "clue": (r["phase"] != "filed").then_some(story.2), "ending": ending}}))
    }
    /// One move in the folio; answers what is said about it.
    pub fn bureau_step(&self, input: &Value, harness: &Db) -> Res<&'static str> {
        let act = input["do"].as_str().unwrap_or("");
        let fields = input.as_object().map_or(0, Map::len);
        if !(fields == 1 && input.get("do").is_some() || act == "bureau-decide" && fields == 2 && input.get("choice").is_some()) { fail!("Invalid fictional folio action."); }
        let old = self.bureau_row()?;
        match act {
            "bureau-enable" => { self.save_bureau(&[("enabled", 1.into())])?; return Ok("The fictional folio is enabled. No work has been started."); }
            "bureau-disable" => { self.save_bureau(&[("enabled", 0.into())])?; return Ok("The fictional folio is put away. Its progress is kept."); }
            _ => {}
        }
        if old["enabled"] != 1 { fail!("Enable the fictional folio first."); }
        let view = self.bureau_view(harness)?;
        let phase = view["phase"].as_str().unwrap_or("");
        match (act, phase) {
            ("bureau-file", "empty" | "resolved" | "unavailable") => {
                let Some(next) = source(harness, None)?.filter(valid_source) else { fail!("No recorded completed task yet. The Bureau invents no work receipts.") };
                if same_source(&old, &next) { fail!("This completion is already filed. Wait for another recorded completion."); }
                self.save_bureau(&[("event_id", next["event_id"].clone()), ("task_id", next["task_id"].clone()), ("event_at", next["event_at"].clone()), ("phase", "filed".into()), ("ending", Value::Null)])?;
                Ok("One recorded completion is linked to a fictional anomaly. It is not a security event.")
            }
            ("bureau-file", _) => fail!("Finish the current fictional investigation first."),
            ("bureau-examine", "filed") => { self.save_bureau(&[("phase", "examined".into())])?; Ok("The fictional clue is recorded.") }
            ("bureau-decide", "examined") if bureau_ending(&input["choice"]).is_some() => { self.save_bureau(&[("phase", "resolved".into()), ("ending", input["choice"].clone())])?; Ok("The fictional account is resolved. No real project was changed.") }
            _ => fail!("That fictional action is not available."),
        }
    }
    fn row(&self) -> Res<Case> {
        let r = self.0.get("SELECT ticket, lead_where, lead_when, lead_how, rode, ending, shelved FROM casebook WHERE id=1", &[])?.unwrap_or_default();
        let n = |k: &str| r.get(k).and_then(Value::as_i64).unwrap_or(0);
        Ok(Case { ticket: r.get("ticket").and_then(Value::as_str).unwrap_or("booth").into(), leads: ["lead_where", "lead_when", "lead_how"].map(|k| n(k) as usize), rode: n("rode") != 0, ending: r.get("ending").and_then(Value::as_str).map(str::to_owned), shelved: n("shelved") != 0 })
    }
    fn save(&self, r: &Case) -> Res<()> {
        self.0.run("INSERT INTO casebook(id,ticket,lead_where,lead_when,lead_how,rode,ending,shelved) VALUES(1,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET ticket=excluded.ticket, lead_where=excluded.lead_where, lead_when=excluded.lead_when,
        lead_how=excluded.lead_how, rode=excluded.rode, ending=excluded.ending, shelved=excluded.shelved",
            &[r.ticket.as_str().into(), r.leads[0].into(), r.leads[1].into(), r.leads[2].into(), i64::from(r.rode).into(), r.ending.clone().into(), i64::from(r.shelved).into()])?;
        Ok(())
    }
    pub fn view(&self, cast: &Cast) -> Res<Value> { Ok(view(&self.row()?, cast)) }
    /// One move in the case. A wrong pick changes nothing and costs nothing.
    pub fn step(&self, input: &Value, cast: &Cast) -> Res<Value> {
        let Some(act) = input["do"].as_str() else { fail!("Say what to do in the case.") };
        let mut r = self.row()?;
        let said: String = match act {
            "shelve" => { r.shelved = true; "The case is put away. Nothing is lost; reopen it from the casebook.".into() }
            "reopen" => { r.shelved = false; "The case is open again.".into() }
            "reset" => { r = Case { ticket: "booth".into(), leads: [0; 3], rode: false, ending: None, shelved: false }; "The case starts over. The ticket is back at the booth.".into() }
            _ if r.shelved => fail!("The case is put away. Reopen it from the casebook first."),
            "end" => {
                if !r.rode { fail!("The stop is decided after the last train. Replay closing time first."); }
                let Some(end) = ENDINGS.iter().find(|e| input["choice"] == e.0) else { fail!("Choose the night market or the quiet garden.") };
                r.ending = Some(end.0.into());
                end.2.into()
            }
            "act" => match play(&mut r, input)? { (said, true) => said, (said, false) => return Ok(told(&said, view(&r, cast))) },
            _ => fail!("That is not part of the case."),
        };
        self.save(&r)?;
        Ok(told(&said, view(&r, cast)))
    }

    // ---- what the window asks for: both stories together -------------------------------------------
    pub fn case_book(&self, harness: &Db, cast: &Cast) -> Res<Value> {
        let mut v = self.view(cast)?;
        v["bureau"] = self.bureau_view(harness)?;
        Ok(v)
    }
    pub fn case_step(&self, harness: &Db, input: &Value, cast: &Cast) -> Res<Value> {
        if input["do"].as_str().is_some_and(|d| d.starts_with("bureau-")) {
            let said = self.bureau_step(input, harness)?;
            let mut v = self.case_book(harness, cast)?;
            v["said"] = said.into();
            return Ok(v);
        }
        let mut v = self.step(input, cast)?;
        v["bureau"] = self.bureau_view(harness)?;
        Ok(v)
    }
}
fn told(said: &str, view: Value) -> Value {
    let mut m = Map::from_iter([("said".to_owned(), Value::from(said))]);
    if let Value::Object(v) = view { m.extend(v); }
    m.into()
}
/// Plays the move that waits in a district. Answers what is said, and whether anything changed.
fn play(r: &mut Case, input: &Value) -> Res<(String, bool)> {
    let Some(at) = input["at"].as_str().filter(|a| PLACES.iter().any(|p| p.0 == *a)) else { fail!("Name a district.") };
    let moves = open(r);
    let Some(next) = moves.iter().find(|m| m["at"] == at) else { fail!("Nothing in the case waits at {} right now.", place(at).1) };
    if r.ticket == "booth" { r.ticket = "taken".into(); return Ok(("You take the ticket from the booth. It is dated tomorrow. It is always dated tomorrow.".into(), true)); }
    if r.ticket == "taken" { r.ticket = "placed".into(); return Ok(("You lay the ticket over the directory. The blank strip between Botanical and Hypernet turns silver. Three leads open: Where, When and How, in any order.".into(), true)); }
    let Some((i, lead)) = LEADS.iter().enumerate().find(|(_, l)| next["lead"] == l.id) else { r.rode = true; return Ok(("Closing time replays at the rain garden lookout. The train toward 12 is boarding, and the scene is in the casebook.".into(), true)) };
    let step = &lead.steps[r.leads[i]];
    if !step.options.is_empty() {
        let Some(pick) = step.options.iter().find(|o| input["pick"] == o.0) else { fail!("Pick one of the choices shown.") };
        if Some(pick.0) != step.answer { return Ok(("Not that one. Nothing is lost; look again.".into(), false)); }
    }
    r.leads[i] += 1;
    Ok((if r.leads[i] == lead.steps.len() { format!("{} In the casebook: {}.", step.found, lead.item.0.to_lowercase()) } else { step.found.into() }, true))
}
/// What can be done right now, and where. Choices are listed without their answer.
fn open(r: &Case) -> Vec<Value> {
    let single = |at: &str, label: &str, prompt: &str| vec![json!({"at": at, "n": place(at).0, "place": place(at).1, "lead": null, "label": label, "prompt": prompt, "options": null})];
    if r.shelved { return vec![]; }
    if r.ticket == "booth" { return single("hypernet", "Take the ticket from the booth", "A ticket is waiting at the ticket booth."); }
    if r.ticket == "taken" { return single("nexus", "Place the ticket over the directory", "The directory lists twelve districts. The ticket is the size of the blank strip between Botanical and Hypernet."); }
    let next: Vec<Value> = LEADS.iter().zip(r.leads).filter_map(|(l, at)| {
        let s = l.steps.get(at)?;
        let options = (!s.options.is_empty()).then(|| s.options.iter().map(|o| json!({"id": o.0, "label": o.1})).collect::<Vec<_>>());
        Some(json!({"at": s.at, "n": place(s.at).0, "place": place(s.at).1, "lead": l.id, "label": s.label, "prompt": s.prompt, "options": options}))
    }).collect();
    if !next.is_empty() { return next; }
    single("botanical", if r.rode { "Replay closing time again" } else { "Replay closing time" }, "Three things are in the casebook: a map fragment, a time stamp and a punched ticket. The rain garden lookout is where it rains indoors.")
}
fn view(r: &Case, cast: &Cast) -> Value {
    let placed = r.ticket == "placed";
    let who = cast.voice.as_deref().and_then(Cast::tidy);
    let pair = cast.miniature.as_ref().and_then(|[a, b]| Some((Cast::tidy(a)?, Cast::tidy(b)?)));
    let leads: Vec<Value> = LEADS.iter().zip(r.leads).map(|(l, at)| {
        let next = l.steps.get(at).filter(|_| placed).map(|s| json!({"at": s.at, "n": place(s.at).0, "place": place(s.at).1, "label": s.label}));
        json!({"id": l.id, "name": l.name, "route": l.steps.iter().map(|s| place(s.at).0).collect::<Vec<_>>(), "step": at, "of": l.steps.len(), "open": placed, "solved": at == l.steps.len(),
            "found": l.steps[..at].iter().map(|s| s.found).collect::<Vec<_>>(), "item": (at == l.steps.len()).then(|| json!({"name": l.item.0, "note": l.item.1})), "next": next})
    }).collect();
    let solved = LEADS.iter().zip(r.leads).all(|(l, at)| at == l.steps.len());
    let items: Vec<Value> = LEADS.iter().zip(r.leads).filter(|(l, at)| *at == l.steps.len()).map(|(l, _)| json!({"lead": l.id, "name": l.item.0, "note": l.item.1})).collect();
    let booth = pair.map_or("By the booth stands a card miniature of the mall, an alternate copy. It has one more platform than the printed directory.".to_owned(), |(a, b)| format!("By the booth stands a copy of the miniature {a} and {b} built at home. It has one more platform than the printed directory."));
    let scene = if r.rode { vec![
        "Closing time, replayed. The last train toward 12 pulls in at the rain garden lookout, where it rains indoors.".to_owned(),
        "You hold the ticket blank side up. The reader takes it.".into(),
        "The cabin lights go out for 47 seconds of story time. None of yours: nothing is timed and nothing waits.".into(),
        "You put a hand to the wet window. The doors open onto a food court.".into(),
        format!("A woman in a paper crown lowers her sign. She has {} voice.", who.map_or("the station announcer’s".into(), |w| format!("{w}’s"))),
        "“You’re here. We’ve been waiting thirteen years.”".into(),
    ] } else { vec![] };
    let mark = if r.shelved { None } else { r.ending.as_deref().or(placed.then_some("silver")) };
    json!({"title": "The missing Platform 13", "fiction": true, "safety": SAFETY, "shelved": r.shelved, "ticket": r.ticket, "booth": booth, "now": open(r), "leads": leads, "items": items,
        "final": if r.rode { "seen" } else if solved { "ready" } else { "locked" }, "ending": r.ending,
        "endings": if r.rode { ENDINGS.iter().map(|e| json!({"id": e.0, "label": e.1, "note": e.2})).collect() } else { vec![] }, "scene": scene, "voice": who.unwrap_or("the station announcer"), "mark": mark})
}
