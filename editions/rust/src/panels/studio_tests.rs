//! The studios and what is said to the outside: websites, media, clients, research and the crew's chat.
use super::parts::*;
use super::tests::{twins, unnamed, words, Glass, ALL_OPEN};
use super::*;
use liminal_base::{ids, json, Clock};

fn new() -> Desk { Desk::throwaway(Clock::system()).unwrap() }
fn no(r: Res<String>) -> String { r.expect_err("refused").0 }
fn project(d: &mut Desk) -> String { if d.harness().projects().unwrap().is_empty() { command::create_project(d, "Night log").unwrap(); } d.harness().projects().unwrap()[0].id.clone() }
/// A new folder of this test's own, gone when it ends.
struct Room(std::path::PathBuf);
impl Room { fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-studio-{}", ids::uuid())); std::fs::create_dir(&at).unwrap(); Self(at) } fn at(&self, n: &str) -> String { self.0.join(n).display().to_string() } }
impl Drop for Room { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }

/// Something in every studio, for the tests that look at a busy world.
pub fn fill(d: &mut Desk) {
    let p = project(d);
    // Two sites of one name: the controls of each must still be told apart.
    for folder in ["site", "annex"] {
        let (id, _) = sites::create(d, &json!({ "projectId": p, "name": "Night mall", "folder": folder, "brief": "Say when the lamps go out." })).unwrap();
        sites::starter(d, &id, &site(d, &id)["revision"]).unwrap();
        sites::check(d, &id).unwrap();
    }
    for (kind, name) in [("script", "Night walk"), ("script", "Night walk"), ("image", "The atrium"), ("video", "Lamps")] { studio::create(d, &json!({ "projectId": p, "kind": kind, "name": name, "brief": "Slow and quiet." })).unwrap(); }
    for program in ["memory", "crew", "automation"] { research::change(d, program, "run", None).unwrap(); }
    for program in ["memory", "crew"] { let r = report(d, program, "report"); research::change(d, program, "adopt", Some(&r)).unwrap(); }
    let id = made(d, "The atrium");
    let work = d.harness().project(&p).unwrap().workspace;
    for (name, tint) in [("one.png", 1), ("two.png", 2)] {
        std::fs::write(work.join(name), png(tint)).unwrap();
        let r = item(d, &id)["revision"].clone();
        studio::register(d, &id, name, &r).unwrap();
        tended(d, "media").unwrap();
    }
}
/// An access that may suggest work, and what it proposed through the same road an outside program has.
fn suggested(d: &mut Desk, name: &str, title: &str) -> (String, String) {
    let ask = comms::Ask { name: name.into(), project: "*".into(), days: "30".into(), may: ["projects.read", "agents.read", "propose"].map(String::from).to_vec() };
    let secret = comms::give(d, &ask, true).unwrap().secret;
    let h = d.harness();
    let grant = h.authenticate_grant(Some(&secret)).unwrap().expect("open");
    let said = h.client_call(&grant, "propose_task", &json!({ "project_id": h.projects().unwrap()[0].id, "agent_id": h.agents().unwrap()[0].id, "title": title, "goal": "Count the lamps." })).unwrap_or_else(|_| panic!("refused"));
    assert!(!said.is_error, "{}", said.text);
    d.touched();
    (secret, grant)
}
fn report(d: &Desk, program: &str, of: &str) -> String { s(&research::programs(d).unwrap().as_array().unwrap().iter().find(|p| p["id"] == program).unwrap()[of], "id").to_owned() }
/// Two clients of one name that wait, and one that is over.
pub fn clients(d: &mut Desk) {
    for _ in 0..2 { suggested(d, "Desk helper", "Count the lamps"); }
    let gone = suggested(d, "Old helper", "Sweep").1;
    comms::revoke(d, &gone).unwrap();
    d.touched();
}
/// The answer of what runs on a thread of its own.
fn tended(d: &mut Desk, key: &str) -> Res<String> {
    let end = std::time::Instant::now() + std::time::Duration::from_secs(20);
    loop { if let Some(x) = studio::done(d, key) { return x; } assert!(std::time::Instant::now() < end, "{key} never answered"); std::thread::sleep(std::time::Duration::from_millis(10)); }
}
/// The first bytes of a picture, which is what one is known by, and something of its own.
fn png(tint: u8) -> Vec<u8> { let mut v = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x01\0\0\0\x01\x08\x02\0\0\0".to_vec(); v.push(tint); v }
fn item(d: &Desk, id: &str) -> Value { d.harness().production(&id.into()).unwrap() }
fn made(d: &Desk, name: &str) -> String { s(d.harness().productions().unwrap().iter().find(|p| p["name"] == name).unwrap(), "id").to_owned() }

fn site(d: &Desk, id: &str) -> Value { d.harness().site(&id.into()).unwrap() }
#[test]
fn a_site_is_approved_for_exactly_its_files_and_only_then_copied_out() {
    let (mut d, room) = (new(), Room::new());
    let p = project(&mut d);
    let (id, said) = sites::create(&mut d, &json!({ "projectId": p, "name": "Night mall", "folder": "site", "brief": "" })).unwrap();
    assert_eq!(said, "Started “Night mall”. Its files go in site/.");
    let rev = |d: &Desk| site(d, &id)["revision"].clone();
    let r = rev(&d);
    assert!(sites::starter(&mut d, &id, &r).unwrap().starts_with("Starter pages written: index.html"));
    let sha = |d: &Desk| s(&site(d, &id)["now"], "sha").to_owned();
    let (h, r) = (sha(&d), rev(&d));
    assert_eq!(no(sites::submit(&mut d, &id, &h, &r)), "Check these files first. The last check was for other files, or there is none.");
    assert!(sites::check(&mut d, &id).unwrap().starts_with("Checked: "));
    sites::submit(&mut d, &id, &h, &r).unwrap();
    // Changed after it was read on the screen: the approval is refused, and again until the new files are checked.
    let page = d.harness().project(&p).unwrap().workspace.join("site/index.html");
    let was = std::fs::read_to_string(&page).unwrap();
    std::fs::write(&page, format!("{was}<!-- later -->")).unwrap();
    let r = rev(&d);
    assert_eq!(no(sites::approve(&mut d, &id, &h, &r)), "The files are not the ones you looked at. Check them and look again.");
    let later = sha(&d);
    assert!(no(sites::approve(&mut d, &id, &later, &r)).starts_with("Check these files first."));
    // The page itself offers the approval only after the check, and the press approves what it showed.
    d.touched();
    let mut g = Glass::new();
    g.press("web", &mut d, "Open Night mall");
    let t = words(&g.draw("web", Some(&mut d), vec![]));
    assert!(t.contains("The files changed since they were checked.") && !t.contains("Approve Night mall as these files"));
    assert!(t.contains("This edition makes no pictures of pages") && !t.contains("Draw Night mall"));
    g.press("web", &mut d, "Check the pages of Night mall");
    g.press("web", &mut d, "Approve Night mall as these files");
    assert_eq!(g.say, "Approved, for exactly these files. Nothing was published or copied.");
    let r = rev(&d);
    let own = d.root.join("copy").display().to_string();
    assert_eq!(no(sites::copy(&mut d, &id, &own, &r)), "Choose a folder outside this app’s own folder.");
    assert!(sites::copy(&mut d, &id, &room.at("out"), &r).unwrap().ends_with("matches the approved files. Nothing was uploaded."));
    assert_eq!(std::fs::read(room.0.join("out/index.html")).unwrap(), std::fs::read(&page).unwrap());
    assert!(no(sites::copy(&mut d, &id, &room.at("out"), &r)).contains("is not empty"));
    std::fs::write(&page, was).unwrap();
    g.press("web", &mut d, "Read the files again");
    let t = words(&g.draw("web", Some(&mut d), vec![]));
    assert!(t.contains("so these files are not approved") && !t.contains("Copy Night mall to a folder"));
    assert!(no(sites::copy(&mut d, &id, &room.at("two"), &r)).starts_with("The files changed after the approval."));
    let r = rev(&d);
    sites::send_back(&mut d, &id, None, &r).unwrap();
    let r = rev(&d);
    assert_eq!(sites::remove(&mut d, &id, "site", &r).unwrap(), "Record removed. The files in site/ were left where they are.");
    assert!(page.is_file());
}

#[test]
fn a_text_is_approved_as_it_is_worded_and_a_new_one_ends_it() {
    let mut d = new();
    let p = project(&mut d);
    let (id, said) = studio::create(&mut d, &json!({ "projectId": p, "kind": "subtitles", "name": "Lamps", "brief": "" })).unwrap();
    assert_eq!(said, "Started “Lamps”, a draft.");
    let rev = |d: &Desk| item(d, &id)["revision"].clone();
    let r = rev(&d);
    assert_eq!(studio::change(&mut d, &id, &json!({ "body": "1\n00:00:01,000 --> 00:00:03,000\nGood night.\n" }), &r).unwrap(), "Saved.");
    d.touched();
    let mut g = Glass::new();
    g.press("studio", &mut d, "Open Lamps");
    g.press("studio", &mut d, "Send Lamps for review");
    assert_eq!(g.say, "In review, for the text as it is now.");
    // Reworded by someone else after the page was drawn: what was on the screen is not approved.
    let (sha, r) = (item(&d, &id)["sha"].clone(), rev(&d));
    studio::change(&mut d, &id, &json!({ "body": "1\n00:00:01,000 --> 00:00:03,000\nGood morning.\n" }), &r).unwrap();
    assert_eq!(no(studio::approve(&mut d, &id, &sha, false, &r)), "This changed since you opened it. Reload and try again.");
    let r = rev(&d);
    let sha = item(&d, &id)["sha"].clone();
    studio::submit(&mut d, &id, &sha, 0, &r).unwrap();
    d.touched();
    g.press("studio", &mut d, "Approve Lamps as this text");
    assert_eq!(g.say, "Approved, for exactly this text. Nothing was published.");
    let r = rev(&d);
    assert_eq!(studio::change(&mut d, &id, &json!({ "body": "Lights." }), &r).unwrap(), "Saved. It is a draft again: the approval was for the earlier text.");
    let (sha, r) = (item(&d, &id)["sha"].clone(), rev(&d));
    assert!(no(studio::submit(&mut d, &id, &sha, 0, &r)).contains("line"), "subtitles without times are refused");
}
#[test]
fn a_file_is_brought_in_on_a_thread_approved_and_carried_by_a_piece() {
    let (mut d, room) = (new(), Room::new());
    let p = project(&mut d);
    std::fs::write(room.at("atrium.png"), png(7)).unwrap();
    let (id, _) = studio::create(&mut d, &json!({ "projectId": p, "kind": "image", "name": "Atrium", "brief": "" })).unwrap();
    let rev = |d: &Desk| item(d, &id)["revision"].clone();
    let r = rev(&d);
    assert_eq!(no(studio::bring(&mut d, &id, "atrium.png", &r)), "Type the whole path of the file, from the top folder down to its name.");
    assert!(studio::bring(&mut d, &id, &room.at("atrium.png"), &r).unwrap().starts_with("Bringing the file in."));
    assert_eq!(no(studio::bring(&mut d, &id, &room.at("atrium.png"), &r)), "That is being asked already. Wait for its answer.");
    assert_eq!(tended(&mut d, "media").unwrap(), "Registered as version 1.");
    assert!(room.0.join("atrium.png").is_file(), "the file that was picked stays where it is");
    let kept = d.harness().project(&p).unwrap().workspace.join("media/atrium.png");
    let (sha, r) = (item(&d, &id)["sha"].clone(), rev(&d));
    studio::submit(&mut d, &id, &sha, 1, &r).unwrap();
    assert_eq!(tended(&mut d, "media").unwrap(), "In review, for version 1 as it is now.");
    // Other contents of the same size and date: only reading it whole tells, and the approval does.
    let time = std::fs::metadata(&kept).unwrap().modified().unwrap();
    std::fs::write(&kept, png(8)).unwrap();
    std::fs::File::options().append(true).open(&kept).unwrap().set_modified(time).unwrap();
    let r = rev(&d);
    studio::approve(&mut d, &id, &sha, true, &r).unwrap();
    assert!(no(tended(&mut d, "media")).contains("no longer what was registered as version 1"));
    std::fs::write(&kept, png(7)).unwrap();
    let asset = s(&item(&d, &id)["assets"][0], "id").to_owned();
    studio::verify(&mut d, &asset).unwrap();
    assert!(tended(&mut d, "media").unwrap().ends_with("holds exactly what was registered as version 1."));
    let r = rev(&d);
    studio::approve(&mut d, &id, &sha, true, &r).unwrap();
    assert_eq!(tended(&mut d, "media").unwrap(), "Approved, for exactly this file: it was read whole just now. Nothing was published.");
    // A piece of a campaign carries it, and is recorded only while the file is still the approved one.
    let (c, _) = campaigns::create(&mut d, &json!({ "projectId": p, "name": "Winter" })).unwrap();
    campaigns::add_piece(&mut d, &c, &json!({ "kind": "post", "title": "Lamps out", "body": "At nine." })).unwrap();
    d.touched();
    let mut g = Glass::new();
    g.press("campaigns", &mut d, "Open Winter");
    g.press("campaigns", &mut d, "Attach the picked file to Lamps out");
    assert_eq!(tended(&mut d, "media").unwrap(), "Attached, version 1: it was read whole just now.");
    let piece = s(&list(&d.harness().campaign(&c.as_str().into()).unwrap(), "list")[0], "id").to_owned();
    let rev = |d: &Desk| d.harness().piece(&piece.as_str().into()).unwrap()["revision"].clone();
    let r = rev(&d); campaigns::submit(&mut d, &piece, &r).unwrap();
    let r = rev(&d); campaigns::approve(&mut d, &piece, &r).unwrap();
    std::fs::write(&kept, png(9)).unwrap();
    let r = rev(&d);
    campaigns::published(&mut d, &piece, "", &r).unwrap();
    assert!(no(tended(&mut d, "media")).contains("no longer what was registered"));
    std::fs::write(&kept, png(7)).unwrap();
    d.touched();
    g.press("campaigns", &mut d, "Record Lamps out as published by me");
    assert_eq!(tended(&mut d, "media").unwrap(), "Recorded as published by you. The app published nothing. Each attached file was read again and is the approved one.");
    let t = words(&g.draw("campaigns", Some(&mut d), vec![]));
    assert!(t.contains("File 1: Atrium · Image · version 1 · PNG image · media/atrium.png · approved") && !t.contains("Detach file 1"), "{t}");
}

#[test]
fn an_access_is_asked_about_its_secret_is_shown_once_and_it_opens_only_what_was_given() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    let p = project(&mut d);
    let ask = comms::Ask { name: "Desk helper".into(), project: p.clone(), days: "7".into(), may: vec!["tasks.read".into()] };
    assert_eq!(comms::give(&mut d, &ask, false).err().unwrap().0, "Read what this opens and confirm it first.");
    let (title, words) = comms::question(&d, &ask).unwrap();
    assert_eq!(title, "Give “Desk helper” access to the project “Night log”?");
    assert!(words.contains("It may send what it reads to a cloud model.") && words.ends_with("It ends after 7 days, or when you revoke it."));
    assert!(comms::question(&d, &comms::Ask { project: String::new(), ..ask.clone() }).is_err(), "nothing is covered until it is chosen");
    // On the page: asked once more, then the secret, once.
    let mut g = Glass::new();
    g.panels.hand.clear();
    g.draw("comms", Some(&mut d), vec![]);
    g.panels.made.insert("comms".into(), Box::new(comms::Comms::with(ask)));
    g.press("comms", &mut d, "Give access…");
    assert!(d.harness().grants().unwrap().is_empty());
    g.press("comms", &mut d, "Yes, give this access");
    assert_eq!(g.say, "Access given. Its secret is on this page, once.");
    let t = words_of(&mut g, &mut d);
    let secret = t.lines().find(|l| l.starts_with("lmcp_")).expect("shown").to_owned();
    assert!(t.contains("\"serve\"") && t.contains("LIMINAL_MCP_SECRET"));
    g.draw("web", Some(&mut d), vec![]);
    assert!(!words_of(&mut g, &mut d).contains("lmcp_"), "another page was opened, so it is gone");
    for r in d.harness().db().all("SELECT data FROM events", &[]).unwrap() { assert!(!r["data"].to_string().contains(&secret)); }
    // The world is served from a profile of this edition alone.
    let dir = d.stores().folder.join("harness");
    assert_eq!(crate::session::served(&dir).unwrap(), liminal_base::files::real(&dir).unwrap());
    let room = Room::new();
    std::fs::create_dir(room.0.join("harness")).unwrap();
    std::fs::write(room.0.join("harness/harness.db"), "").unwrap();
    assert_eq!(crate::session::served(&room.0.join("harness")).unwrap_err().0, "That world is not in a profile of the native edition, so it was not opened.");
    assert_eq!(crate::session::served(&room.0).unwrap_err().0, "There is no world in that folder.");
}
fn words_of(g: &mut Glass, d: &mut Desk) -> String { words(&g.draw("comms", Some(d), vec![])) }
#[test]
fn a_proposal_is_decided_as_it_was_read_in_either_office_and_revoking_sets_the_rest_aside() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    project(&mut d);
    let (secret, grant) = suggested(&mut d, "Desk helper", "Count the lamps");
    let x = d.harness().proposals("pending").unwrap()[0].clone();
    assert_eq!(no(comms::decide(&mut d, s(&x, "id"), true, "another mark")), "This is not what you were shown any more, so nothing was decided. Read it again as it is now.");
    assert_eq!(d.harness().proposals_waiting().unwrap(), 1);
    let mut g = Glass::new();
    let t = words(&g.draw("approvals", Some(&mut d), vec![]));
    assert!(t.contains("“Desk helper” proposes") && t.contains("This is text written by an outside client") && t.contains("Count the lamps."), "{t}");
    let tasks = |d: &Desk| d.harness().db().int("SELECT COUNT(*) n FROM tasks", &[]).unwrap();
    assert_eq!(tasks(&d), 0);
    let name = format!("“Desk helper”’s proposal of {} ({})", s(&x, "what"), short(s(&x, "id")));
    g.press("approvals", &mut d, &format!("Approve {name}"));
    assert_eq!(tasks(&d), 1);
    assert!(words(&g.draw("approvals", Some(&mut d), vec![])).contains("Proposals of outside clients, decided (1)"));
    suggested(&mut d, "Other", "Sweep");
    let other = d.harness().grants().unwrap().into_iter().find(|g| g.name == "Other").unwrap().id;
    comms::revoke(&mut d, &other).unwrap();
    assert_eq!((d.harness().proposals_waiting().unwrap(), tasks(&d)), (0, 1));
    comms::revoke(&mut d, &grant).unwrap();
    assert_eq!(d.harness().authenticate_grant(Some(&secret)).unwrap(), None);
}
#[test]
fn two_clients_of_one_name_are_told_apart_in_both_offices() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    project(&mut d);
    clients(&mut d);
    ALL_OPEN.with(|o| o.set(true));
    for id in ["comms", "approvals"] {
        let mut g = Glass::new();
        g.draw(id, Some(&mut d), vec![]);
        let t = g.draw(id, Some(&mut d), vec![]);
        assert_eq!((unnamed(&t), twins(&t)), (None, None), "{id}");
        assert!(words(&t).contains("Desk helper ("), "{id}");
    }
    ALL_OPEN.with(|o| o.set(false));
}
#[test]
fn research_is_kept_only_for_the_result_that_was_read() {
    let mut d = new();
    let mut g = Glass::new();
    let run = format!("Run {}", s(research::programs(&d).unwrap().as_array().unwrap().iter().find(|p| p["id"] == "memory").unwrap(), "title"));
    g.press("research", &mut d, &run);
    assert_eq!(g.say, "Research evidence is ready.");
    let old = report(&d, "memory", "report");
    g.press("research", &mut d, &run);
    assert_eq!(no(research::change(&mut d, "memory", "adopt", Some(&old))), "The research result changed. Open the current result first.");
    let now = report(&d, "memory", "report");
    assert_eq!(research::change(&mut d, "memory", "adopt", Some(&now)).unwrap(), "Saved this version of the artifact.");
    assert_eq!(research::change(&mut d, "memory", "discard", Some(&now)).unwrap(), "Unkept result discarded.");
    d.touched();
    let t = words(&g.draw("research", Some(&mut d), vec![]));
    assert!(t.contains("Kept: ") && t.contains("Open Memory Archive") && !t.contains("Discard result"), "{t}");
    assert_eq!(research::change(&mut d, "memory", "rollback", Some(&now)).unwrap(), "Saved artifact removed.");
}
#[test]
fn the_crew_answers_through_a_local_model_for_one_message_and_stop_all_ends_it() {
    let at = works_tests::stand_in::StandIn::listen().unwrap();
    let port: u16 = at.here.rsplit_once(':').unwrap().1.parse().unwrap();
    let raw = |v: Value| { let b = v.to_string(); json!({ "raw": format!("HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{b}", b.len()) }) };
    let tags = || raw(json!({ "models": [{ "name": "tide:1b", "model": "tide:1b", "digest": "a".repeat(64), "details": { "format": "gguf" } }] }));
    let mut d = new();
    let mut g = Glass::new();
    assert!(words(&g.draw("chat", Some(&mut d), vec![])).contains("This edition does not start it"));
    rooms::claim(&mut d, "two").unwrap();
    staff::create(&mut d, "Ada", "Builder").unwrap();
    d.touched();
    g.panels.made.insert("chat".into(), Box::new(chat::Chat::on(port)));
    assert!(words(&g.draw("chat", Some(&mut d), vec![])).contains("No messages yet. Say hello to Ada."));
    let ada = s(&list(&colony::summary(&mut d).unwrap(), "crew")[0], "id").to_owned();
    assert_eq!(chat::send(&mut d, &ada, "Hello", "", Some(port)).err().unwrap().0, "Choose an installed local model first.");
    let until = |g: &mut Glass, d: &mut Desk, end: &str| { let by = std::time::Instant::now() + std::time::Duration::from_secs(20); while g.say != end { assert!(std::time::Instant::now() < by, "{}", g.say); g.draw("chat", Some(d), vec![]); std::thread::sleep(std::time::Duration::from_millis(10)); } };
    at.give(&[tags()]);
    g.press("chat", &mut d, "Find installed models");
    until(&mut g, &mut d, "Local model list loaded.");
    // The reply is kept with the name of the model that gave it.
    let said = |t: &str| raw(json!({ "model": "tide:1b", "done": true, "message": { "role": "assistant", "content": t } }));
    at.give(&[tags(), said("The lamps are fine.")]);
    let (sent, words_) = chat::send(&mut d, &ada, "How are the lamps?", "tide:1b", Some(port)).unwrap();
    assert_eq!(words_, "Waiting for Ada’s reply through Local Ollama. Stop All cancels it.");
    let reply = loop { if let Some(x) = d.back("chat:reply") { break x.unwrap(); } std::thread::sleep(std::time::Duration::from_millis(10)); };
    assert_eq!(chat::keep(&mut d, &sent, &reply).unwrap(), "Ada replied through Local Ollama (tide:1b).");
    d.touched();
    let t = words(&g.draw("chat", Some(&mut d), vec![]));
    assert!(t.contains("How are the lamps?") && t.contains("Ada (tide:1b · Local Ollama)") && t.contains("The lamps are fine."), "{t}");
    // Stopped while the model was answering: nothing is kept, also when dispatch is resumed at once.
    at.give(&[tags(), json!({ "raw": "HTTP/1.1 200 OK\r\n\r\n", "rest": "{}", "pause": 400 })]);
    chat::send(&mut d, &ada, "And the doors?", "tide:1b", Some(port)).unwrap();
    d.pause(true).unwrap();
    d.pause(false).unwrap();
    let end = loop { if let Some(x) = d.back("chat:reply") { break x; } std::thread::sleep(std::time::Duration::from_millis(10)); };
    assert_eq!(end.unwrap_err().0, "Dispatch was stopped, so the reply was not kept.");
    d.pause(true).unwrap();
    assert_eq!(chat::send(&mut d, &ada, "Hello?", "tide:1b", Some(port)).err().unwrap().0, "Dispatch is stopped. Resume dispatch to talk with the crew.");
    let t = words(&g.draw("chat", Some(&mut d), vec![]));
    assert!(!t.contains("And the doors?") && t.contains("Dispatch is stopped."));
}
#[test]
fn scout_tools_say_what_is_not_set_and_forget_it_all_when_everything_stops() {
    let mut d = new();
    let mut g = Glass::new();
    let t = words(&g.draw("scout", Some(&mut d), vec![]));
    for said in ["Context inspector: not started.", "Budget: no envelope set.", "Skill registry: no skills published yet.", "Anomaly patrol: no rounds played yet.", "Watchtower: no monitors configured."] { assert!(t.contains(said), "{said} in {t}"); }
    g.press("scout", &mut d, "Turn kill switch on ($0)");
    assert_eq!(g.say, "Kill switch on: budget limit is $0.");
    assert!(words(&g.draw("scout", Some(&mut d), vec![])).contains("Budget kill switch is ON ($0 limit): every authorization is refused."));
    g.press("scout", &mut d, "Reset patrol");
    assert_eq!(g.say, "Patrol reset.");
    d.pause(true).unwrap();
    assert!(words(&g.draw("scout", Some(&mut d), vec![])).contains("Budget: no envelope set."));
}
#[test]
fn the_maps_follow_the_motion_and_the_light_that_were_chosen() {
    use liminal_colony::scene::Phase;
    let mut d = new();
    let mut g = Glass::new();
    let (mut still, mut held) = (false, false);
    assert!(!hold(&g.ctx, &mut still, &mut held) && !still);
    assert_eq!(light(&g.ctx, 12), Phase::Day);
    g.press("settings", &mut d, "Motion: Less motion");
    assert_eq!(g.say, "Motion saved: Less motion.");
    assert!(hold(&g.ctx, &mut still, &mut held) && still);
    g.press("settings", &mut d, "Motion: Full motion");
    assert!(!hold(&g.ctx, &mut still, &mut held) && !still, "let go again");
    still = true; // held by a press on the map itself
    g.press("settings", &mut d, "Motion: Less motion");
    hold(&g.ctx, &mut still, &mut held);
    g.press("settings", &mut d, "Motion: Full motion");
    hold(&g.ctx, &mut still, &mut held);
    assert!(still, "what the owner held stays held");
    g.press("settings", &mut d, "Light: Night, as drawn");
    assert_eq!((light(&g.ctx, 12), liminal_core::display::load(&d.root)["lighting"].as_str()), (Phase::Night, Some("night")));
}
