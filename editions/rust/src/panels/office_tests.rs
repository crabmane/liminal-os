//! The business offices: something in each of them, and each main action once.
use super::parts::s;
use super::tests::{words, Glass};
use super::*;
use liminal_base::{json, Clock};

fn new() -> Desk { Desk::throwaway(Clock::system()).unwrap() }
fn no(r: Res<String>) -> String { r.expect_err("refused").0 }
fn agent(d: &Desk, name: &str) -> String { d.harness().agents().unwrap().iter().find(|a| a.name == name).unwrap().id.clone() }

/// Called while a busy world is made: the starter crew, a project and a department are there.
pub fn fill(d: &mut Desk) {
    hq::found(d, &json!({ "name": "Closing Shift Ltd", "mission": "Keep the lights on.", "identity": { "tagline": "Open late", "emblem": "lantern" } })).unwrap();
    hq::save(d, &json!({ "identity": { "tagline": "Open late", "emblem": "lantern", "color": "#8fd0c4" } }), &json!(1)).unwrap();
    for (kind, title, data) in [("objective", "Open the annex", json!({ "state": "open", "due": "2027-03-01" })), ("objective", "Open the annex", json!({})), ("kpi", "Lights on", json!({ "target": 40, "unit": "lights", "current": 31.5, "asOf": "2026-12-01" })), ("budget", "Winter", json!({ "period": "quarter", "tokens": 50000 }))] { hq::add(d, kind, &json!({ "title": title, "data": data, "body": "As agreed." })).unwrap(); }
    let (june, kit) = (agent(d, "June"), agent(d, "Kit"));
    hr::hire(d, &june, " Ren ", "Engineer", "software-engineer").unwrap();
    hr::hire(d, &kit, "Sol", "Oracle", "").unwrap();
    let sol = agent(d, "Sol");
    let r = hr::review_firing(d, &sol).unwrap();
    hr::fire(d, &r).unwrap();
    for i in 0..7 { hr::review(d, &june, "commended", &format!("Kept a clear log, week {i}."), "").unwrap(); }
    let project = d.harness().projects().unwrap()[0].id.clone();
    for title in ["Stock the café", "Stock the café"] {
        let (id, _) = planning::create(d, &json!({ "projectId": project, "title": title, "objective": "Keep shelves full.", "risks": "The van is late.", "budgetTokens": 9000, "deadline": parts::due("2026-01-31") })).unwrap();
        planning::add_step(d, &id, &json!({ "title": "Count", "goal": "Count what is left.", "agentId": june, "after": [], "estimateTokens": 4000, "deadline": null }), &json!(1)).unwrap();
        planning::add_step(d, &id, &json!({ "title": "Order", "goal": "Write the order.", "agentId": kit, "after": planning::after("1"), "estimateTokens": null, "deadline": null }), &json!(2)).unwrap();
    }
    treasury::limit(d, "organization", "", "month", "2000000", &Value::Null, true).unwrap();
    treasury::limit(d, "agent", &june, "day", "0", &Value::Null, true).unwrap();
    let t = |kind: &str, amount: &str, category: &str| ledger::Typed { kind: kind.into(), amount: amount.into(), currency: "usd".into(), category: category.into(), memo: "As billed".into(), ..Default::default() };
    for _ in 0..2 { ledger::add(d, &t("expense", "12.50", "Rent")).unwrap(); }
    ledger::add(d, &ledger::Typed { agent: june, project, ..t("revenue", "1840", "Sales") }).unwrap();
    ledger::come_round(d, &t("expense", "900", "Rent"), "month").unwrap();
    ledger::set_price(d, "ollama", "qwen3:8b", "0.50", "1.5", "eur", &Value::Null).unwrap();
    for (name, stage) in [("Ada Lamp", "lead"), ("Ada Lamp", "won"), ("Bo Shelf", "proposal")] {
        let (id, _) = crm::add(d, &json!({ "name": name, "company": "Shelf & Co", "email": "", "phone": "555 0100", "stage": stage, "consent": "granted", "value": 1200, "currency": "USD", "tags": ["night", "café"], "followUpAt": parts::date("2026-11-02"), "notes": "Likes the late hours." })).unwrap();
        crm::log(d, &id, "call", "Asked about the annex.").unwrap();
    }
    let project = d.harness().projects().unwrap()[0].id.clone();
    let (id, _) = campaigns::create(d, &json!({ "projectId": project, "name": "Winter lights", "goal": "Fill the late hours.", "audience": "Night owls", "startsOn": parts::date("2026-12-01"), "endsOn": null })).unwrap();
    for _ in 0..2 { campaigns::add_piece(d, &id, &json!({ "kind": "post", "channel": "blog", "title": "Open late", "body": "We are open late.", "dueDay": parts::date("2026-12-24") })).unwrap(); }
    library::add(d, "colony", "", "policy", "Closing hours", "We close at two.\n\nThe last tram leaves at half past two.").unwrap();
    library::add(d, "project", &project, "report", "Closing hours", "A report of its own.").unwrap();
    let id = d.harness().documents(liminal_harness::library::Shelf { scope: Some("colony"), owner: None, kind: None }).unwrap()["documents"][0]["id"].as_str().unwrap().to_owned();
    library::revise(d, &id, "Closing hours", "policy", "We close at three.").unwrap();
    for i in 0..23 { memory::create(d, "colony", "", "note", &format!("Lamp {i}"), &format!("Lamp {} is lit.", i / 2)).unwrap(); }
    let m = memory::create(d, "colony", "", "decision", "Keep the lamps", "All of them.").unwrap();
    memory::change(d, &m, "Keep the lamps", "All but one.", "decision", &json!(1)).unwrap();
    memory::retain(d, "user", "", "30", &Value::Null).unwrap();
    let june = agent(d, "June");
    academy::add(d, "colony", "", "procedure", "Say what you did", "End with one line on what changed.").unwrap();
    hr::review(d, &june, "corrected", "Name the file you changed.", "").unwrap();
    hr::review(d, &june, "corrected", "Keep it short.", "").unwrap();
    let old = academy_id(d);
    academy::add(d, "agent", &june, "instruction", "Say what you did", "In your own words.").unwrap();
    academy::retire(d, &old, &json!(1), true).unwrap();
    office::assign(d, Some(&june), &Value::Null, &Value::Null).unwrap();
    given_model(d, "Moss");
    models::add(d, &agent(d, "Moss"), "ollama", "qwen3:4b", "", false, &rev_of(d, "Moss")).unwrap();
    reviewed(d);
    let p = crew::quarters(d).unwrap()["pairs"][0].clone();
    crew::pair(d, &p).unwrap();
    for _ in 0..2 { station::put_up(d, "Tidy the night log", "task", "").unwrap(); }
    station::begin_focus(d, "Finish the stocktake").unwrap();
    station::end_focus(d, None).unwrap();
    case::step(d, &json!({ "do": "bureau-enable" })).unwrap();
    ride(d);
    packed(d);
    let receipt = parts::list(&d.mall().unwrap().summary().unwrap(), "receipts")[0]["id"].to_string();
    for (kind, label) in [("documentation-release", "Guide desk"), ("asset-handoff", "Guide desk")] { ecosystem::create(d, kind, label).unwrap(); }
    for x in parts::list(&ecosystem::records(d).unwrap(), "studios") { ecosystem::link(d, &x["id"], &receipt).unwrap(); ecosystem::evaluate(d, &x["id"], &json!(receipt.parse::<i64>().unwrap())).unwrap(); }
    let studio = ecosystem::records(d).unwrap()["studios"][0]["id"].clone();
    ecosystem::enroll(d, &studio, true).unwrap();
    expansion::visit(d, "N", 0).unwrap();
    for id in ["hq", "ledger"] { desktop::pin(d, id).unwrap(); }
}
/// Every step of the case to the end of the last train, on the first try of each choice that is right.
fn ride(d: &mut Desk) {
    for _ in 0..80 {
        let v = case::book(d).unwrap();
        if v["final"] == "seen" { return; }
        let m = v["now"][0].clone();
        let before = v["leads"].clone();
        if m["options"].is_null() { case::step(d, &json!({ "do": "act", "at": m["at"] })).unwrap(); continue; }
        for o in m["options"].as_array().unwrap() { case::step(d, &json!({ "do": "act", "at": m["at"], "pick": o["id"] })).unwrap(); if case::book(d).unwrap()["leads"] != before { break; } }
    }
    panic!("the case never ends");
}
/// Both versions of the bundled pack, the later one active.
fn packed(d: &mut Desk) {
    let samples = ecosystem::records(d).unwrap()["samples"].clone();
    for x in samples.as_array().unwrap() {
        let seen = ecosystem::preview(d, s(x, "id"), "").unwrap();
        let all: Vec<String> = parts::list(&seen["manifest"], "permissions").iter().map(parts::word).collect();
        assert_eq!(no(ecosystem::install(d, s(x, "id"), &seen["digest"], &all, false)), "Confirm the manifest review first.");
        assert_eq!(no(ecosystem::install(d, s(x, "id"), &seen["digest"], &[], true)), "Approve each exact permission first.");
        ecosystem::install(d, s(x, "id"), &seen["digest"], &all, true).unwrap();
    }
}
fn academy_id(d: &Desk) -> String { s(&d.harness().instructions(false).unwrap()[0], "id").to_owned() }
fn rev_of(d: &Desk, name: &str) -> Value { d.harness().route(&agent(d, name)).unwrap()["revision"].clone() }
/// An agent of a saved world that another edition gave a model. It is never run here.
fn given_model(d: &Desk, name: &str) { d.harness().db().run("UPDATE agents SET provider=? WHERE name=?", &[liminal_harness::providers::validate(&json!({ "kind": "ollama", "model": "qwen3:8b" })).unwrap().to_string().into(), name.into()]).unwrap(); }
/// Kit's finished work and June's finished review of it, as another edition would have recorded a hand-off.
fn reviewed(d: &Desk) {
    let h = d.harness();
    let (p, june, kit) = (h.projects().unwrap()[0].id.clone(), agent(d, "June"), agent(d, "Kit"));
    // These are historical fixture records, not work for the live background runner.
    // Publish both completed tasks and the hand-off together, never a queued intermediate row.
    h.events.transaction(|| {
        let make = |a: &str, title: &str| -> Res<String> {
            let t = h.create_task(&json!({ "projectId": p, "agentId": a, "title": title, "goal": "Do it.", "priority": "normal" }))?.id;
            h.db().run("UPDATE tasks SET status='done', finished_at=created_at, result='Done.' WHERE id=?", &[t.as_str().into()])?;
            Ok(t)
        };
        let work = make(&kit, "Fix the lamp")?;
        let review = make(&june, "Review the lamp")?;
        h.db().run("UPDATE tasks SET parent_id=?, depth=1 WHERE id=?", &[work.as_str().into(), review.as_str().into()])?;
        Ok(())
    }).unwrap();
    assert!(h.crew_reviews().unwrap().iter().any(|r| r["author"]["id"] == kit.as_str() && r["reviewer"]["id"] == june.as_str()), "the historical hand-off must exist before pairing");
}
/// A folder of its own that goes again.
struct Room(std::path::PathBuf);
impl Room { fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-office-{}", liminal_base::ids::uuid())); std::fs::create_dir_all(&at).unwrap(); Self(at) } fn at(&self, n: &str) -> String { self.0.join(n).to_string_lossy().into_owned() } }
impl Drop for Room { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

#[test]
fn a_contact_is_kept_moved_asked_about_exported_and_deleted_and_nothing_is_sent() {
    let mut d = new();
    let room = Room::new();
    let (id, said) = crm::add(&mut d, &json!({ "name": "Ada", "email": "ada@example.com", "consent": "unknown" })).unwrap();
    assert_eq!(said, "Added Ada.");
    let rev = |d: &Desk| d.harness().contact(&id.as_str().into()).unwrap()["revision"].clone();
    assert_eq!(crm::shift(&mut d, &id, "qualified", &json!(1)).unwrap(), "Ada is now qualified.");
    let r = rev(&d);
    assert_eq!(crm::agree(&mut d, &id, "granted", "by phone", &r).unwrap(), "Consent recorded as granted. Nothing was sent.");
    let r = rev(&d);
    assert_eq!(crm::change(&mut d, &id, &json!({ "company": "Shelf; Co", "tags": crm::tags("a; b, c") }), &r).unwrap(), "Saved Ada.");
    assert_eq!(crm::log(&mut d, &id, "message", "Said hello.").unwrap(), "Entry added. Nothing was sent.");
    // A file at a path of the owner's, never over another one.
    assert_eq!(crm::export(&mut d, &room.at("c.csv")).unwrap(), "1 contact exported.");
    assert_eq!(no(crm::export(&mut d, &room.at("c.csv"))), "Choose a new file name; nothing was overwritten.");
    assert_eq!(no(crm::export(&mut d, "c.csv")), "Type the whole path of the file, from the top folder down to its name.");
    assert_eq!(crm::import(&mut d, &room.at("c.csv")).unwrap(), "0 added, 1 left out.");
    std::fs::write(room.0.join("big.csv"), vec![b'a'; 256 * 1024 + 1]).unwrap();
    assert_eq!(no(crm::import(&mut d, &room.at("big.csv"))), "Choose a CSV file of at most 256 KB.");
    assert_eq!(no(crm::import(&mut d, &room.at("none.csv"))), "There is no such file at that path.");
    std::fs::write(room.0.join("new.csv"), "name,shoe\nBo,42\n").unwrap();
    assert_eq!(crm::import(&mut d, &room.at("new.csv")).unwrap(), "1 added, 0 left out. Columns not read: shoe.");
    command::starter_crew(&mut d).unwrap();
    let project = command::create_project(&mut d, "Night log").unwrap().id;
    d.pause(true).unwrap();
    let june = agent(&d, "June");
    assert_eq!(crm::draft(&mut d, &id, &june, &project, "A short thank-you.", false).unwrap(), "Asked. The draft is filed here when the task ends. Nothing is sent to the contact.");
    d.touched();
    let mut g = Glass::new();
    g.press("crm", &mut d, "Open Ada");
    let seen = words(&g.draw("crm", Some(&mut d), vec![]));
    assert!(seen.contains("Draft by June (scripted, not AI) · task queued") && seen.contains("Not written yet: the task is queued."), "{seen}");
    let r = rev(&d);
    assert_eq!(crm::away(&mut d, &id, &r, true).unwrap(), "Put away. Nothing was deleted.");
    let r = rev(&d);
    assert_eq!(crm::remove(&mut d, &id, &r).unwrap(), "Deleted. 1 task for it that had not ended was cancelled. 1 task written for it keeps its own record in Command Mode.");
}
#[test]
fn a_document_is_filed_revised_read_and_removed() {
    let mut d = new();
    assert_eq!(library::add(&mut d, "colony", "", "policy", "Hours", "We close at two.").unwrap(), "Filed “Hours” as 1 part.");
    let id = d.harness().documents(liminal_harness::library::Shelf { scope: None, owner: None, kind: None }).unwrap()["documents"][0]["id"].as_str().unwrap().to_owned();
    assert_eq!(library::revise(&mut d, &id, "Hours", "report", "We close at two.").unwrap(), "Saved. The wording is the same, so the revision is too.");
    assert_eq!(library::revise(&mut d, &id, "Hours", "report", "We close at three.").unwrap(), "Saved as revision 2, 1 part.");
    d.touched();
    let mut g = Glass::new();
    g.press("library", &mut d, "Read Hours");
    let t = g.draw("library", Some(&mut d), vec![]);
    assert!(words(&t).contains("Revision 2 (current)"));
    let old = words(&t).lines().find(|l| l.starts_with("Read revision 1 of Hours")).unwrap().to_owned();
    g.press("library", &mut d, &old);
    assert!(words(&g.draw("library", Some(&mut d), vec![])).contains("Revision 1 (earlier wording)"));
    assert_eq!(library::adopt(&mut d).unwrap(), "Filed 0 documents.");
    assert_eq!(library::remove(&mut d, &id).unwrap(), "Removed, with 1 part.");
}
#[test]
fn a_memory_is_kept_reworded_merged_moved_between_files_and_deleted() {
    let mut d = new();
    let room = Room::new();
    let id = memory::create(&mut d, "colony", "", "note", "Lamps", "All lit.").unwrap();
    assert_eq!(memory::change(&mut d, &id, "Lamps", "All lit.", "decision", &json!(1)).unwrap(), "Memory saved. The words are the same, so the version is too.");
    assert_eq!(memory::change(&mut d, &id, "Lamps", "One is out.", "decision", &json!(1)).unwrap(), "Memory saved as a new version.");
    assert!(no(memory::change(&mut d, &id, "Lamps", "Older words.", "note", &json!(1))).starts_with("This memory changed since you opened it."));
    memory::create(&mut d, "colony", "", "note", "Lamps again", "one is OUT.").unwrap();
    d.touched();
    let mut g = Glass::new();
    g.press("memory", &mut d, "Find exact duplicates");
    assert!(g.say.starts_with("1 group of duplicates found."), "{}", g.say);
    g.press("memory", &mut d, "Merge these duplicates");
    assert_eq!(g.say, "1 duplicate memory merged.");
    assert_eq!(memory::export(&mut d, &room.at("m.json")).unwrap(), "1 memories exported.");
    assert_eq!(memory::delete(&mut d, &id).unwrap(), "Memory deleted.");
    assert_eq!(memory::import(&mut d, &room.at("m.json")).unwrap(), "1 memories imported, 0 skipped.");
    std::fs::write(room.0.join("x.json"), "not json").unwrap();
    assert_eq!(no(memory::import(&mut d, &room.at("x.json"))), "That file is not a memory archive.");
    // Only files inside the project's own workspace can be taken in.
    command::starter_crew(&mut d).unwrap();
    let p = command::create_project(&mut d, "Night log").unwrap();
    d.pause(true).unwrap();
    std::fs::write(p.workspace.join("plan.md"), "Light the lamps.").unwrap();
    assert_eq!(memory::from_project(&mut d, &p.id, "plan.md").unwrap(), "Filed 1 part of “plan.md”.");
    for bad in ["../../mall.db", "/etc/hostname", "none.md"] { assert!(memory::from_project(&mut d, &p.id, bad).is_err(), "{bad}"); }
    assert_eq!(memory::paste(&mut d, "colony", "", " Notes ", "Some words.").unwrap(), "Filed 1 part of “Notes”.");
    let june = agent(&d, "June");
    assert!(memory::summarize(&mut d, &june, &p.id, "colony").unwrap().contains(" from 2 memories. The report is filed when the task is done."));
    assert_eq!(memory::retain(&mut d, "user", "", "30", &Value::Null).unwrap(), "Rule saved: kept 30 days. Nothing is past it now.");
    assert!(memory::retain(&mut d, "user", "", "0", &Value::Null).is_err());
    assert_eq!(memory::expire(&mut d).unwrap(), "Nothing is past a rule.");
    let r = d.harness().retention().unwrap()["rules"][0].clone();
    assert_eq!(memory::unretain(&mut d, s(&r, "id"), &r["revision"]).unwrap(), "Rule removed. Nothing was deleted.");
}
#[test]
fn an_instruction_is_written_reworded_retired_and_made_from_a_correction() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    assert_eq!(academy::add(&mut d, "colony", "", "instruction", "Be brief", "One page.").unwrap(), "Saved \"Be brief\". Tasks started from now on are given it.");
    assert_eq!(no(academy::add(&mut d, "agent", "", "instruction", "Be brief", "One page.")), "Choose the agent this instruction is for.");
    let id = academy_id(&d);
    assert_eq!(academy::reword(&mut d, &id, "Be brief", "Half a page.", &json!(1)).unwrap(), "Saved as version 2. Earlier tasks keep the wording they were given.");
    assert!(academy::reword(&mut d, &id, "Be brief", "Old.", &json!(1)).is_err());
    assert_eq!(academy::retire(&mut d, &id, &json!(2), true).unwrap(), "Retired. No further task is given it.");
    assert_eq!(academy::retire(&mut d, &id, &json!(2), false).unwrap(), "Switched on. Tasks started from now on are given it.");
    let june = agent(&d, "June");
    hr::review(&mut d, &june, "corrected", "Name the file.", "").unwrap();
    d.touched();
    let mut g = Glass::new();
    g.press("academy", &mut d, "Make this a standing instruction for June");
    assert_eq!(g.say, "Saved \"Correction: Name the file.\" for June.");
}
#[test]
fn a_desk_is_given_and_vacated_and_starts_nothing() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    d.touched();
    let june = agent(&d, "June");
    assert_eq!(office::assign(&mut d, Some(&june), &Value::Null, &Value::Null).unwrap(), "Office assignment saved. No work started.");
    assert_eq!(no(office::assign(&mut d, None, &Value::Null, &Value::Null)), "This office has changed. Open it again.");
    d.touched();
    let mut g = Glass::new();
    g.press("office", &mut d, "Open assigned employee in Command Mode");
    assert_eq!(g.open.as_deref(), Some("command"));
    g.press("office", &mut d, "Vacate office");
    assert_eq!(g.say, "Office vacated; the employee and records stay.");
}
#[test]
fn a_route_takes_only_models_of_this_computer_unless_the_owner_allows_more() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    let june = agent(&d, "June");
    let rev = |d: &Desk| rev_of(d, "June");
    let r = rev(&d);
    assert!(no(models::add(&mut d, &june, "ollama", "qwen3:4b", "", false, &r)).contains("runs a script, not a model"));
    given_model(&d, "June");
    assert_eq!(models::add(&mut d, &june, "ollama", "qwen3:4b", "", false, &r).unwrap(), "June now falls back to 1 model.");
    let r = rev(&d);
    assert!(no(models::add(&mut d, &june, "claude-code", "sonnet", "", false, &r)).contains("Say that you allow this"));
    assert!(models::add(&mut d, &june, "openai-compatible", "big", "https://models.example.com/v1", true, &r).is_err(), "never an endpoint on another machine");
    assert_eq!(models::add(&mut d, &june, "claude-code", "sonnet", "", true, &r).unwrap(), "June now falls back to 2 models.");
    assert_eq!(models::check(&mut d, &june).unwrap(), "Asking the providers of June’s route. The window can be used meanwhile.");
    assert_eq!(no(models::check(&mut d, &june)), "That is being asked already. Wait for its answer.");
    let said = loop { if let Some(x) = models::checked(&mut d) { break x.unwrap(); } std::thread::sleep(std::time::Duration::from_millis(20)); };
    assert_eq!(said, "Asked 2 of 3 providers on June’s route; the others cannot be asked without running them. No prompt was sent.");
    let r = rev(&d);
    assert_eq!(models::drop_last(&mut d, &june, &r).unwrap(), "Fallback removed.");
    d.touched();
    assert!(words(&Glass::new().draw("models", Some(&mut d), vec![])).contains("An agent’s own model is chosen in Command Mode."));
}
#[test]
fn a_pairing_is_a_record_and_a_friendship_is_a_story() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    command::create_project(&mut d, "Night log").unwrap();
    d.pause(true).unwrap();
    let p = json!({ "a": { "id": agent(&d, "June"), "name": "June" }, "b": { "id": agent(&d, "Kit"), "name": "Kit" } });
    assert!(no(crew::pair(&mut d, &p)).starts_with("Save a pairing after one of the two has completed a review"));
    assert!(no(crew::offer(&mut d, &p)).starts_with("A shared scene is offered to a saved pairing."));
    reviewed(&d);
    let p = crew::quarters(&d).unwrap()["pairs"][0].clone();
    assert!(crew::pair(&mut d, &p).unwrap().ends_with("saved as a suggestion for future reviews. A shared scene at home is on offer (simulation)."));
    d.touched();
    let mut g = Glass::new();
    let who = format!("{} and {}", s(&p["a"], "name"), s(&p["b"], "name"));
    g.press("crew", &mut d, &format!("Watch the scene of {who}"));
    assert_eq!(g.say, "Scene watched (simulation).");
    assert!(words(&g.draw("crew", Some(&mut d), vec![])).contains("June reviewed Kit’s finished work (“Fix the lamp”) through a hand-off."));
    assert_eq!(crew::unpair(&mut d, &p).unwrap(), format!("Pairing of {who} removed. Their friendship is unchanged."));
    assert_eq!(crew::forget(&mut d, &p).unwrap(), format!("Friendship of {who} forgotten (simulation). Their pairing is unchanged."));
    assert_eq!(no(crew::forget(&mut d, &p)), "Nothing has been offered to that pair.");
    assert_eq!((crew::off_duty("June", "Archivist", 7), crew::off_duty("Ren", "Engineer", 23)), ("Hunting old shop directories along the Infinite Mall", "Asleep at home"));
}
#[test]
fn an_approval_is_for_the_exact_wording_and_nothing_is_published() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    let project = command::create_project(&mut d, "Night log").unwrap().id;
    d.pause(true).unwrap();
    let (id, said) = campaigns::create(&mut d, &json!({ "projectId": project, "name": "Winter", "goal": "", "audience": "", "startsOn": null, "endsOn": null })).unwrap();
    assert_eq!(said, "Planned “Winter”.");
    let x = |title: &str| json!({ "kind": "post", "channel": "blog", "title": title, "body": "Open\u{200b} late.", "dueDay": null });
    assert_eq!(campaigns::add_piece(&mut d, &id, &x("Lights")).unwrap(), "Added “Lights”, a draft.");
    let get = |d: &Desk| d.harness().campaign(&id.as_str().into()).unwrap()["list"][0].clone();
    let p = s(&get(&d), "id").to_owned();
    let rev = |d: &Desk| get(d)["revision"].clone();
    let r = rev(&d);
    assert_eq!(campaigns::submit(&mut d, &p, &r).unwrap(), "In review.");
    d.touched();
    let mut g = Glass::new();
    g.press("campaigns", &mut d, "Open Winter");
    let seen = words(&g.draw("campaigns", Some(&mut d), vec![]));
    assert!(seen.contains("Open\\u{200b} late.") && seen.contains("Your approval is for the text with it in it."), "{seen}");
    let r = rev(&d);
    assert_eq!(campaigns::send_back(&mut d, &p, "Shorter.", &r).unwrap(), "A draft again.");
    let r = rev(&d);
    let kit = agent(&d, "Kit");
    assert_eq!(campaigns::ask(&mut d, &p, &kit, "Shorter.", &r).unwrap(), "Asked. The draft is shown here as a proposal when the task ends.");
    let r = rev(&d);
    assert!(campaigns::proposal(&mut d, &p, &r, true).is_err(), "no proposal is there yet");
    campaigns::submit(&mut d, &p, &r).unwrap();
    let r = rev(&d);
    assert_eq!(campaigns::approve(&mut d, &p, &r).unwrap(), "Approved as it is worded now. Nothing was published.");
    let r = rev(&d);
    assert_eq!(campaigns::reword(&mut d, &p, &x("Lamps"), &r).unwrap(), "Saved. It is a draft again: the approval was for the earlier wording.");
    let r = rev(&d);
    assert!(campaigns::published(&mut d, &p, "", &r).is_err(), "a draft was not published");
    campaigns::submit(&mut d, &p, &r).unwrap();
    let r = rev(&d);
    campaigns::approve(&mut d, &p, &r).unwrap();
    let r = rev(&d);
    assert_eq!(campaigns::published(&mut d, &p, "", &r).unwrap(), "Recorded as published by you. The app published nothing.");
    let c = d.harness().campaign(&id.as_str().into()).unwrap()["revision"].clone();
    assert_eq!(campaigns::set_run(&mut d, &id, "running", &c).unwrap(), "Winter is running.");
    let r = rev(&d);
    assert_eq!(campaigns::remove_piece(&mut d, &p, &r).unwrap(), "Piece removed. 1 task that was writing a draft for it was cancelled.");
    let c = d.harness().campaign(&id.as_str().into()).unwrap()["revision"].clone();
    assert_eq!(campaigns::remove(&mut d, &id, &c).unwrap(), "Campaign removed.");
}

#[test]
fn a_plan_is_written_started_stopped_and_goes_on() {
    let mut d = new();
    let mut g = Glass::new();
    assert!(words(&g.draw("planning", Some(&mut d), vec![])).contains("Create a project before writing a plan."));
    command::starter_crew(&mut d).unwrap();
    let project = command::create_project(&mut d, "Night log").unwrap().id;
    d.pause(true).unwrap(); // so that no agent moves while the plan is looked at
    let june = agent(&d, "June");
    let x = |title: &str, due: Value| json!({ "projectId": project, "title": title, "objective": "Keep shelves full.", "risks": "", "budgetTokens": null, "deadline": due });
    assert!(planning::create(&mut d, &x("Stock", parts::due("2027-02-31"))).is_err(), "a day that does not exist is refused");
    let (id, said) = planning::create(&mut d, &x("Stock", parts::due("2027-02-28"))).unwrap();
    assert_eq!(said, "Saved “Stock” as a draft. Nothing starts until you start it.");
    let rev = |d: &Desk| d.harness().plan(&id).unwrap()["revision"].clone();
    let step = |title: &str, after: &str| json!({ "title": title, "goal": "Do it.", "agentId": june, "after": planning::after(after), "estimateTokens": 100, "deadline": null });
    assert_eq!(planning::add_step(&mut d, &id, &step("Count", ""), &json!(1)).unwrap(), "Step 1 added.");
    let r = rev(&d);
    assert!(planning::add_step(&mut d, &id, &step("Order", "one"), &r).is_err());
    assert_eq!(planning::add_step(&mut d, &id, &step("Order", " 1 "), &r).unwrap(), "Step 2 added.");
    d.touched();
    g.press("planning", &mut d, "Open Stock");
    assert!(words(&g.draw("planning", Some(&mut d), vec![])).contains("waits for earlier steps · after step 1"));
    g.press("planning", &mut d, "Start Stock");
    assert_eq!(g.say, "1 of 2 steps have a task now.");
    let r = rev(&d);
    assert_eq!(planning::stop(&mut d, &id, &r).unwrap(), "Stopped. No further step will be dispatched; tasks already made go on.");
    let r = rev(&d);
    planning::start(&mut d, &id, &r).unwrap();
    let t = d.harness().plan(&id).unwrap()["steps"][0]["taskId"].as_str().unwrap().to_owned();
    command::cancel(&mut d, &t).unwrap();
    let r = rev(&d);
    assert_eq!(planning::again(&mut d, &id, 1, &r).unwrap(), "Step 1 has a new task.");
    let r = rev(&d);
    assert_eq!(planning::go(&mut d, &id, &r).unwrap(), "0 steps dispatched.");
    let (other, _) = planning::create(&mut d, &x("Paint", Value::Null)).unwrap();
    assert!(planning::propose(&mut d, &other, &june, &json!(1)).unwrap().starts_with("Asked June (scripted, not AI) for a breakdown."));
    let r = d.harness().plan(&other).unwrap()["revision"].clone();
    assert!(planning::accept(&mut d, &other, &r).is_err(), "nothing was proposed yet");
}
#[test]
fn a_limit_is_set_changed_and_removed() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    d.touched();
    let june = agent(&d, "June");
    assert_eq!(treasury::limit(&mut d, "organization", "", "month", "2000000", &Value::Null, true).unwrap(), "Limit set: 2,000,000 tokens each month.");
    assert_eq!(no(treasury::limit(&mut d, "agent", &june, "day", "", &Value::Null, true)), "Give the limit as a whole number of tokens, 0 or more.");
    assert_eq!(treasury::limit(&mut d, "agent", &june, "day", "0", &Value::Null, true).unwrap(), "Limit set: 0 tokens each day.");
    let l = d.harness().spend_limits().unwrap().into_iter().find(|l| l["scope"] == "agent").unwrap();
    assert_eq!(treasury::limit(&mut d, "agent", &june, "day", "50", &l["revision"], false).unwrap(), "Limit is now 50 tokens each day.");
    d.touched();
    let mut g = Glass::new();
    g.press("treasury", &mut d, "Remove limit for agent: June, each day");
    assert_eq!((g.say.as_str(), d.harness().spend_limits().unwrap().len()), ("Limit removed.", 1));
}
#[test]
fn the_ledger_takes_figures_as_they_are_typed_and_moves_no_money() {
    let mut d = new();
    let t = |amount: &str| ledger::Typed { kind: "expense".into(), amount: amount.into(), currency: "usd".into(), category: "Rent".into(), day: "2026-12-05".into(), ..Default::default() };
    for bad in ["0", "-3", "1.234", "1,000", "ten", "", "999999999999"] { assert!(no(ledger::add(&mut d, &t(bad))).starts_with("Give the amount like 12.50"), "{bad}"); }
    assert_eq!(ledger::add(&mut d, &t("1250.5")).unwrap(), "Recorded 1,250.50 USD on 2026-12-05. Nothing was paid or charged.");
    assert_eq!(no(ledger::add(&mut d, &ledger::Typed { day: "2027-02-31".into(), ..t("1") })), "Give the day as a date.");
    let h = |d: &Desk| d.harness().ledger_entries(&json!({ "from": parts::date("2026-12-01"), "to": parts::date("2026-12-31") })).unwrap()["entries"][0].clone();
    let e = h(&d);
    let id = e["id"].as_str().unwrap().to_owned();
    assert_eq!(ledger::change(&mut d, &id, &t("1250.50"), &e["revision"]).unwrap(), "Nothing changed.");
    assert_eq!(ledger::change(&mut d, &id, &t("12"), &e["revision"]).unwrap(), "Entry saved.");
    assert_eq!(ledger::come_round(&mut d, &ledger::Typed { day: "2026-01-31".into(), ..t("900") }, "month").unwrap(), "Saved: every month, next on 2026-01-31. Nothing was recorded yet.");
    let r = d.harness().recurring_items().unwrap()[0].clone();
    assert_eq!(ledger::post(&mut d, s(&r, "id"), &r["revision"]).unwrap(), "Recorded for 2026-01-31. Next on 2026-02-28.");
    assert_eq!(ledger::end(&mut d, s(&r, "id"), &json!(2)).unwrap(), "Ended. Its recorded entries are kept.");
    assert_eq!(ledger::set_price(&mut d, "ollama", "qwen3:8b", "0.50", "1.5", "eur", &Value::Null).unwrap(), "Your price for ollama qwen3:8b is saved.");
    assert!(no(ledger::set_price(&mut d, "a", "b", "x", "1", "eur", &Value::Null)).contains("from 0 to 10000000.00."));
    assert_eq!(ledger::unprice(&mut d, "ollama", "qwen3:8b", &json!(1)).unwrap(), "Price removed.");
    let e = h(&d);
    assert_eq!(ledger::remove(&mut d, &id, &e["revision"]).unwrap(), "Entry removed.");
}

#[test]
fn the_organization_is_founded_edited_and_its_records_kept() {
    let mut d = new();
    let mut g = Glass::new();
    assert!(words(&g.draw("hq", Some(&mut d), vec![])).contains("This world has no organization yet"));
    assert_eq!(hq::found(&mut d, &json!({ "name": "Night Office", "identity": { "tagline": "", "emblem": "" } })).unwrap(), "Night Office founded.");
    assert_eq!(no(hq::found(&mut d, &json!({ "name": "Again" }))), "This world already has its organization. Edit it instead.");
    assert_eq!(hq::add(&mut d, "kpi", &json!({ "title": "Lamps", "body": "", "data": { "target": 4 }, "departmentId": null, "projectId": null })).unwrap(), "Saved \"Lamps\".");
    assert!(no(hq::add(&mut d, "kpi", &json!({ "title": "Lamps", "data": { "target": parts::number("many") } }))).ends_with("is a number."));
    let r = d.harness().org_records(None, false).unwrap()[0].clone();
    let id = r["id"].as_str().unwrap();
    assert_eq!(hq::change(&mut d, id, &json!({ "title": "Lamps lit" }), &r["revision"]).unwrap(), "Saved.");
    assert_eq!(no(hq::change(&mut d, id, &json!({ "title": "Old words" }), &r["revision"])), "This changed since you opened it. Reload and try again.");
    d.touched();
    g.press("hq", &mut d, "Archive Lamps lit");
    assert_eq!(g.say, "Archived. It is kept under Archived records.");
    assert_eq!(hq::archive(&mut d, id, &json!(3), false).unwrap(), "Restored.");
}
#[test]
fn a_sub_agent_is_hired_filed_reviewed_fired_and_rehired() {
    let mut d = new();
    let mut g = Glass::new();
    assert!(words(&g.draw("hr", Some(&mut d), vec![])).contains("Choose a lead first"));
    command::starter_crew(&mut d).unwrap();
    d.touched();
    let june = agent(&d, "June");
    assert_eq!(hr::hire(&mut d, &june, "Ren", "Engineer", "software-engineer").unwrap(), "Ren hired. They are available in Command Mode.");
    let ren = agent(&d, "Ren");
    assert_eq!(no(hr::hire(&mut d, &ren, "Sub", "Engineer", "")), "A sub-agent cannot be a hiring lead.");
    let rev = |d: &Desk| d.harness().personnel_file(&ren).unwrap()["revision"].clone();
    let r = rev(&d);
    assert_eq!(hr::title(&mut d, &ren, "Night engineer", &r).unwrap(), "Title saved.");
    assert_eq!(no(hr::title(&mut d, &ren, "Other", &r)), "This file changed since you opened it. Reload and try again.");
    let r = rev(&d);
    assert!(no(hr::rank(&mut d, &ren, 1, &r)).contains("experience from verified work"));
    for _ in 0..4 { hr::review(&mut d, &ren, "commended", "Good.", "").unwrap(); }
    let r = rev(&d);
    assert_eq!(hr::rank(&mut d, &ren, 1, &r).unwrap(), "Ren is now Junior Associate. Nothing else changed.");
    let r = rev(&d);
    assert_eq!(hr::level(&mut d, &ren, 0, &r).unwrap(), "Ren is at autonomy level 0: Read-only.");
    let r = rev(&d);
    assert_eq!(hr::suspend(&mut d, &ren, &r, true).unwrap(), "Ren is suspended. Finished work stays on file.");
    let class = d.harness().classes().unwrap()["members"].as_array().unwrap().iter().find(|m| m["agentId"] == ren.as_str()).unwrap()["revision"].clone();
    assert_eq!(hr::set_class(&mut d, &ren, "researcher", &class).unwrap(), "Ren’s professional class saved. No work started.");
    d.touched();
    // A class hands Command Mode a draft and queues nothing.
    g.press("hr", &mut d, "Prepare class task for Ren");
    assert_eq!(g.open.as_deref(), Some("command"));
    g.press("hr", &mut d, "Fire Ren");
    assert!(words(&g.draw("hr", Some(&mut d), vec![])).contains("Firing removes this sub-agent from the roster."));
    g.press("hr", &mut d, "Confirm firing Ren");
    assert_eq!(g.say, "Ren left the staff. Completed work and usage are still on file.");
    let former = d.harness().former_agents().unwrap()[0].clone();
    assert_eq!(hr::rehire(&mut d, &ren, former["employmentVersion"].as_i64().unwrap()).unwrap(), "Ren rehired. No previous work restarted.");
    assert_eq!(d.harness().db().int("SELECT COUNT(*) n FROM tasks", &[]).unwrap(), 0);
    assert_eq!(shared::visible("a\u{202e}b\u{2764}\u{fe0f}").0, "a\\u{202e}b\u{2764}\u{fe0f}");
}

#[test]
fn the_station_board_keeps_quests_and_a_seal_and_says_what_it_cannot_tell() {
    let mut d = new();
    let mut g = Glass::new();
    command::starter_crew(&mut d).unwrap();
    assert_eq!(station::put_up(&mut d, " Pass a check ", "check", "").unwrap(), "Quest put up.");
    assert_eq!(no(station::put_up(&mut d, "x", "wish", "")), "Choose what finishes the quest.");
    assert_eq!(no(station::put_up(&mut d, "a\nb", "check", "")), "A quest needs 1 to 120 characters on one line.");
    assert_eq!(no(station::take_down(&mut d, 1, "Another")), "That quest is no longer on the board.");
    assert_eq!(station::take_down(&mut d, 1, "Pass a check").unwrap(), "Quest taken down.");
    for i in 0..30 { station::put_up(&mut d, &format!("Quest {i}"), "commit", "Night log").unwrap(); }
    assert_eq!(no(station::put_up(&mut d, "One more", "check", "")), "The board holds 30 quests. Take one down first.");
    let file = d.stores().folder.join("station.json");
    let kept: Value = liminal_base::js::parse(&std::fs::read_to_string(&file).unwrap()).unwrap();
    assert_eq!((&kept["quests"][0]["id"], &kept["next"]), (&json!(2), &json!(32)), "a number is never used twice");
    assert_eq!(no(station::end_focus(&mut d, None)), "No focus session is running.");
    station::begin_focus(&mut d, "Count the lamps").unwrap();
    assert_eq!(no(station::begin_focus(&mut d, "Again")), "A focus session is already running.");
    g.press("station", &mut d, "End it, goal met");
    assert!(words(&g.draw("station", Some(&mut d), vec![])).contains("goal met · no crew step was recorded during it"));
    // The first look sealed the record. A code copied out still fits, and an edited event is found.
    let seal = d.stores().folder.join("seal.json");
    let (seen, before) = (words(&g.draw("station", Some(&mut d), vec![])), std::fs::read_to_string(&seal).unwrap());
    assert!(seen.contains("Whole when last compared") && seen.contains("Backlog"), "{seen}");
    let head = liminal_base::js::parse(&before).unwrap()["head"].clone();
    let code = format!("{}.{}", head[0], s(&json!({ "h": head[1] }), "h"));
    assert!(station::compare(&d, &code).unwrap().starts_with("Same: the record up to event "));
    assert!(no(station::compare(&d, "12")).starts_with("That is not a seal code."));
    let mut keeper = station::Keeper::default();
    assert_eq!(keeper.check(&d), Some(true));
    assert_eq!(no(keeper.restart(&mut d)), "The seal is whole, so there is nothing to start again.");
    d.harness().db().run("UPDATE events SET at=at+1 WHERE id=(SELECT MIN(id) FROM events)", &[]).unwrap();
    g.press("station", &mut d, "Check the whole record now");
    assert_eq!(g.say, "The record does not match its seal.");
    command::create_project(&mut d, "Later").unwrap();
    d.touched();
    assert!(words(&g.draw("station", Some(&mut d), vec![])).contains("Nothing after it is sealed until you start a new seal."));
    assert_eq!(std::fs::read_to_string(&seal).unwrap(), before, "a record that does not match is never sealed over");
    assert!(station::compare(&d, &code).unwrap().starts_with("Different: "));
    g.press("station", &mut d, "Start a new seal from here");
    assert_eq!(g.say, "New seal started. The old seal file was kept beside it.");
    assert!(std::fs::read_dir(&d.stores().folder).unwrap().any(|f| f.unwrap().file_name().to_string_lossy().starts_with("seal-until-")));
    // A file this board did not write is never written over.
    std::fs::write(&file, "{\"version\":1}").unwrap();
    assert!(no(station::put_up(&mut d, "x", "check", "")).starts_with("The saved Station Board could not be read"));
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "{\"version\":1}");
    d.touched();
    assert!(words(&g.draw("station", Some(&mut d), vec![])).contains("nothing is changed until it is moved or repaired"));
}

#[test]
fn the_case_is_played_on_its_page_and_touches_no_work() {
    let mut d = new();
    let mut g = Glass::new();
    assert_eq!(no(case::step(&mut d, &json!({ "do": "end", "choice": "market" }))), "The stop is decided after the last train. Replay closing time first.");
    g.press("case", &mut d, "Take the ticket from the booth at 12 Hypernet Transit Hub");
    assert!(g.say.starts_with("You take the ticket from the booth."), "{}", g.say);
    ride(&mut d);
    d.touched();
    let seen = words(&g.draw("case", Some(&mut d), vec![]));
    assert!(seen.contains("End of the scene.") && seen.contains("Midnight Bureau · optional fiction"), "{seen}");
    g.press("case", &mut d, "Read the scene again from the start");
    assert!(words(&g.draw("case", Some(&mut d), vec![])).contains("Line 1 of 6 · paused"));
    g.press("case", &mut d, "Play the scene");
    assert!(words(&g.draw("case", Some(&mut d), vec![])).contains(" · playing"));
    g.press("case", &mut d, "Skip to the end of the scene");
    let end = case::book(&d).unwrap()["endings"][0].clone();
    g.press("case", &mut d, s(&end, "label"));
    assert_eq!(case::book(&d).unwrap()["ending"], end["id"]);
    // Starting over takes two presses, and can be taken back after the first.
    g.press("case", &mut d, "Start the case over");
    g.press("case", &mut d, "Keep my progress");
    assert_eq!(case::book(&d).unwrap()["ending"], end["id"]);
    g.press("case", &mut d, "Put the case away");
    assert!(words(&g.draw("case", Some(&mut d), vec![])).contains("The case is put away."));
    g.press("case", &mut d, "Reopen the case");
    g.press("case", &mut d, "Start the case over");
    g.press("case", &mut d, "Erase the case’s progress");
    assert_eq!(g.say, "The case starts over. The ticket is back at the booth.");
    g.press("case", &mut d, "Enable fictional folio");
    g.press("case", &mut d, "File latest recorded completion");
    assert_eq!(g.say, "No recorded completed task yet. The Bureau invents no work receipts.");
    assert_eq!(d.harness().db().int("SELECT COUNT(*) n FROM tasks", &[]).unwrap(), 0);
}
#[test]
fn the_ecosystem_installs_only_what_was_reviewed_and_promotes_only_what_passed() {
    let mut d = new();
    let mut g = Glass::new();
    assert_eq!(no(ecosystem::create(&mut d, "documentation-release", "Desk")), "Choose a sample storefront before creating a studio.");
    assert_eq!(no(ecosystem::preview(&d, "{", "").map(|_| String::new())), "Manifest JSON is invalid.");
    packed(&mut d);
    let old = ecosystem::records(&mut d).unwrap()["packs"].as_array().unwrap().iter().find(|p| p["active"] == false).unwrap().clone();
    let all: Vec<String> = parts::list(&old, "permissions").iter().map(parts::word).collect();
    assert_eq!(no(ecosystem::restore(&mut d, &old["id"], &old["version"], &all, false)), "Confirm the rollback first.");
    assert_eq!(ecosystem::restore(&mut d, &old["id"], &old["version"], &all, true).unwrap(), "Historical data pack restored.");
    rooms::claim(&mut d, "two").unwrap();
    let first = rooms::run(&mut d).unwrap();
    let done = rooms::choose(&mut d, first, "docs/quick-start.md").unwrap();
    d.project = d.mall().unwrap().projects().unwrap()[0]["id"].as_str().map(str::to_owned);
    ecosystem::create(&mut d, "documentation-release", "Guide desk").unwrap();
    d.touched();
    g.draw("ecosystem", Some(&mut d), vec![]);
    g.press("ecosystem", &mut d, "Link real receipt to Guide desk");
    assert_eq!(g.say, "Closing Shift receipt linked.", "the newest receipt is filled in");
    g.press("ecosystem", &mut d, &format!("Evaluate receipt #{done} for Guide desk"));
    assert_eq!(g.say, "Immutable evaluation recorded: pass.");
    g.press("ecosystem", &mut d, "Promote evaluation #1");
    assert_eq!(g.say, "Confirm this exact decision first.");
    g.press("ecosystem", &mut d, "Approve locally promoting evaluation #1");
    g.press("ecosystem", &mut d, "Promote evaluation #1");
    assert_eq!(g.say, "Evaluation promoted locally.");
    // The box was for that one decision.
    g.press("ecosystem", &mut d, "Roll back promotion #1");
    assert_eq!(g.say, "Confirm this exact decision first.");
    g.press("ecosystem", &mut d, "Confirm rollback of evaluation #1");
    g.press("ecosystem", &mut d, "Roll back promotion #1");
    assert_eq!(g.say, "Last promotion rolled back.");
    g.press("ecosystem", &mut d, "Require synthetic holdouts before new promotions in Guide desk");
    g.press("ecosystem", &mut d, "Enroll in documentation holdouts for Guide desk");
    let studio = ecosystem::records(&mut d).unwrap()["studios"][0]["id"].clone();
    assert_eq!(no(ecosystem::promote(&mut d, &studio, &json!(1), true)), "An enrolled studio requires passing holdouts for this evaluation.");
    g.press("ecosystem", &mut d, "Run holdouts for evaluation #1");
    assert_eq!(g.say, "Local synthetic holdouts: pass.");
    assert_eq!(ecosystem::promote(&mut d, &studio, &json!(1), true).unwrap(), "Evaluation promoted locally.");
}
#[test]
fn a_wing_is_entered_surveyed_and_fitted_out_and_pins_are_kept() {
    let mut d = new();
    let mut g = Glass::new();
    g.draw("expansion", Some(&mut d), vec![]);
    assert_eq!(expansion::look(&d, "N", 0).unwrap()["visited"], false, "being drawn enters nothing");
    assert_eq!(no(expansion::survey(&mut d, "N", 0, 1)), "Visit this block first and choose a room.");
    g.press("expansion", &mut d, "Enter the Skylight Galleries by the north gate");
    g.press("expansion", &mut d, "Survey door 2");
    assert_eq!(g.say, "Door 2 surveyed: Bay 1.");
    assert!(no(expansion::build(&mut d, "N", 0, 1, " ", "0")).starts_with("Survey a bay first."));
    assert_eq!(expansion::build(&mut d, "N", 0, 1, "Moon lab", "1").unwrap(), "Bay 1 saved.");
    d.touched();
    assert!(words(&g.draw("expansion", Some(&mut d), vec![])).contains("Fit-out: Public exhibition"));
    g.press("expansion", &mut d, "Explore outward");
    assert!(words(&g.draw("expansion", Some(&mut d), vec![])).contains("Skylight Galleries · block 2"));
    assert_eq!(no(desktop::pin(&mut d, "rm")), "Only an application of this desktop can be pinned.");
    g.press("desktop", &mut d, "Pin Ledger");
    assert_eq!(g.say, "Pinned applications saved on this device.");
    g.press("desktop", &mut d, "Show pinned only");
    let seen = words(&g.draw("desktop", Some(&mut d), vec![]));
    assert!(seen.contains("Pin Ledger, pinned") && !seen.contains("Pin Treasury"), "{seen}");
    g.press("desktop", &mut d, "Ledger");
    assert_eq!(g.open.as_deref(), Some("ledger"));
    g.press("desktop", &mut d, "Pin Ledger, pinned");
    assert!(words(&g.draw("desktop", Some(&mut d), vec![])).contains("No pinned applications."));
}

#[test]
fn command_mode_shows_territories_pairings_and_what_was_used_at_the_time() {
    let mut d = new();
    let mut g = Glass::new();
    command::starter_crew(&mut d).unwrap();
    d.pause(true).unwrap(); // the task stays queued
    let home = command::create_project(&mut d, "Night log").unwrap().id;
    command::create_project(&mut d, "Annex").unwrap();
    let kit = agent(&d, "Kit");
    command::queue_task(&mut d, &command::Draft { project: home.clone(), agent: kit, title: "Count".into(), goal: "Count.".into(), priority: String::new() }).unwrap();
    reviewed(&d);
    let p = crew::quarters(&d).unwrap()["pairs"][0].clone();
    crew::pair(&mut d, &p).unwrap();
    d.touched();
    let seen = words(&g.draw("command", Some(&mut d), vec![]));
    assert!(["June and Kit", "Kit and June"].iter().any(|p| seen.contains(&format!("Saved pairings, a suggestion for reviews: {p}. Nothing is assigned for you.")) && seen.contains(&format!("Pairing of {p} saved (a suggestion for future reviews)"))), "{seen}");
    assert!(seen.contains("Treasury · historical usage") && seen.contains("Total (all entries)"), "{seen}");
    g.press("command", &mut d, "Territory Annex: Idle, No tasks");
    assert!(words(&g.draw("command", Some(&mut d), vec![])).contains("No task history for this project."));
    let u = command::view(&d, &home, "", None).unwrap();
    let (signal, usage) = (u.land[&home].signal(), &u.usage["projects"][&home]);
    g.press("command", &mut d, &format!("Territory Night log: {signal}, {} / {} done", usage["done"], usage["tasks"]));
    let seen = words(&g.draw("command", Some(&mut d), vec![]));
    assert!(signal.starts_with("Queued ") && seen.contains("Assigned to open tasks · Kit") && seen.contains("Board project: Night log"), "{signal} {seen}");
    g.press("command", &mut d, "All territories");
    assert!(words(&g.draw("command", Some(&mut d), vec![])).contains("Board project: All projects"));
}

#[test]
fn quests_and_the_seal_come_in_with_a_copy_and_a_board_in_use_is_never_replaced() {
    let mut theirs = new();
    station::put_up(&mut theirs, "Pass a check", "check", "").unwrap();
    let from = theirs.stores().folder.clone();
    Glass::new().draw("station", Some(&mut theirs), vec![]);
    let kept = |dir: &std::path::Path, name: &str| std::fs::read(dir.join(name)).unwrap();
    let at = std::env::temp_dir().join(format!("liminal-board-{}", liminal_base::ids::uuid()));
    let (copy, place) = (at.join("copy"), crate::session::Place::at(at.join("own")));
    std::fs::create_dir_all(&copy).unwrap();
    liminal_core::reading::copy(&from, &copy).unwrap();
    assert_eq!(kept(&from, "station.json"), kept(&copy, "station.json"));
    assert_eq!(kept(&from, "seal.json"), kept(&copy, "seal.json"));
    let mut own = crate::session::bring_in(&copy, &place, &Clock::system()).unwrap();
    assert_eq!(kept(&own.stores().folder, "station.json"), kept(&copy, "station.json"));
    assert_eq!(station::Keeper::default().check(&own), Some(true), "the record still matches its seal, with what came after added");
    assert_eq!(station::take_down(&mut own, 1, "Pass a check").unwrap(), "Quest taken down.");
    drop(own);
    // A profile that holds nothing but a quest is in use.
    let place = crate::session::Place::at(at.join("quest"));
    let mut own = Desk::open(&place, Clock::system()).unwrap();
    station::put_up(&mut own, "Mine", "check", "").unwrap();
    let mine = own.stores().folder.clone();
    drop(own);
    let before = kept(&mine, "station.json");
    assert!(crate::session::bring_in(&copy, &place, &Clock::system()).err().expect("refused").0.starts_with("Your native profile already holds work of its own"));
    assert_eq!(kept(&mine, "station.json"), before);
    // A board too large to be one is left where it is.
    std::fs::write(copy.join("station.json"), " ".repeat(256 * 1024 + 1)).unwrap();
    liminal_core::reading::copy(&copy, &at.join("small")).unwrap();
    assert!(!at.join("small/station.json").exists());
    std::fs::remove_dir_all(at).unwrap();
}
