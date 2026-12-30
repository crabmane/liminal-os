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
