//! What the runtime does for the tools (models, workflows, checks) and the works and safety tools:
//! each main action once. A model is always a stand-in that the test starts on this computer.
use super::command::{self, Choice};
use super::parts::{list, s};
use super::tests::{queue, wait, words, Glass};
use super::*;
use liminal_base::{json, Clock};
use std::time::Duration;
#[allow(dead_code)]
#[path = "../../crates/harness/tests/stand_in/mod.rs"]
mod stand_in;
use stand_in::StandIn;

fn new() -> Desk { Desk::throwaway(Clock::system()).unwrap() }
fn no(r: Res<String>) -> String { r.expect_err("refused").0 }
fn local(at: &StandIn) -> Choice { Choice { kind: "openai-compatible".into(), model: "tide".into(), endpoint: format!("http://{}/v1", at.here) } }
fn answer(text: &str) -> Value { json!({ "raw": format!("HTTP/1.1 200 OK\r\n\r\n{}", json!({ "choices": [{ "message": { "content": text } }], "usage": { "prompt_tokens": 9, "completion_tokens": 3 } })) }) }
/// A world with one agent that the stand-in answers.
fn with_model(at: &StandIn) -> (Desk, String) {
    let mut d = new();
    let a = command::add_agent(&mut d, "Ada", "Engineer", &local(at)).unwrap();
    command::create_project(&mut d, "Night log").unwrap();
    d.touched();
    (d, a.id)
}

#[test]
fn an_agent_answers_through_the_model_that_was_chosen_and_never_through_one_elsewhere() {
    let at = StandIn::listen().unwrap();
    at.give(&[answer("The lamps are lit.")]);
    let (mut d, ada) = with_model(&at);
    let t = queue(&mut d, "Look at the lamps");
    wait(&mut d, "the model's answer", |d| d.harness().task(&t).unwrap().ended());
    assert_eq!(d.harness().task(&t).unwrap().result.as_deref(), Some("The lamps are lit."));
    assert_eq!(at.asked().len(), 1);
    let far = Choice { endpoint: "https://models.example.com/v1".into(), ..local(&at) };
    assert_eq!(no(command::set_model(&mut d, &ada, &far)), "Only an endpoint on this computer can be used from the window.");
    assert_eq!(no(command::set_model(&mut d, &ada, &Choice { kind: "ollama".into(), model: "big:cloud".into(), ..Default::default() })), "Choose a local Ollama model such as qwen3:8b. Cloud models are not used.");
    assert!(no(command::set_model(&mut d, &ada, &Choice { kind: "claude-code".into(), ..Default::default() })).starts_with("Choose a provider"));
    let rev = d.harness().route(&ada).unwrap()["revision"].clone();
    models::add(&mut d, &ada, "ollama", "qwen3:4b", "", false, &rev).unwrap();
    assert_eq!(command::set_model(&mut d, &ada, &Choice::default()).unwrap(), "Ada now answers through scripted (not AI). Its fallbacks were removed: set them again in the Model Lab.");
    d.look = true;
    assert_eq!(no(command::set_model(&mut d, &ada, &local(&at))), LOOK_ONLY);
    assert_eq!(no(command::find_models(&mut d)), LOOK_ONLY);
}
#[test]
fn an_answer_that_could_not_be_saved_is_saved_while_the_world_is_stopped_and_nothing_new_starts() {
    let at = StandIn::listen().unwrap();
    let late = answer("Paid for.")["raw"].as_str().unwrap().replace("HTTP/1.1 200 OK\r\n\r\n", "");
    at.give(&[json!({ "raw": "HTTP/1.1 200 OK\r\n\r\n", "rest": late, "pause": 900 }), answer("Too early.")]);
    let (mut d, _) = with_model(&at);
    let file = d.stores().folder.join("harness/harness.db");
    // Another program holds the database when the answer comes, and still when the world is stopped.
    let holding = at.after(1, move || { let c = rusqlite::Connection::open(file).unwrap(); c.busy_timeout(Duration::from_secs(5)).unwrap(); c.execute_batch("BEGIN IMMEDIATE").unwrap(); std::thread::sleep(Duration::from_secs(14)); c.execute_batch("COMMIT").unwrap(); });
    let t = queue(&mut d, "One");
    wait(&mut d, "the trouble to be told", |d| d.working().is_some_and(|w| w.problem.is_some_and(|p| p.contains("kept in memory until it can be saved"))));
    d.pause(true).unwrap();
    holding.join().unwrap();
    wait(&mut d, "the answer to be saved", |d| d.harness().task(&t).unwrap().ended());
    assert_eq!(d.harness().task(&t).unwrap().result.as_deref(), Some("Paid for."));
    let next = queue(&mut d, "Two");
    std::thread::sleep(Duration::from_millis(1200));
    assert_eq!((d.harness().task(&next).unwrap().status.as_str(), at.asked().len()), ("queued", 1));
    d.pause(false).unwrap();
    wait(&mut d, "the next task", |d| d.harness().task(&next).unwrap().ended());
}
#[test]
fn a_check_of_the_models_leaves_the_window_free() {
    let at = StandIn::listen().unwrap();
    at.give(&[json!({ "raw": "HTTP/1.1 200 OK\r\n\r\n", "rest": "{\"data\":[{\"id\":\"tide\"}]}", "pause": 700 })]);
    let (mut d, _) = with_model(&at);
    let mut g = Glass::new();
    let began = std::time::Instant::now();
    g.press("models", &mut d, "Check Ada’s models now");
    assert!(began.elapsed() < Duration::from_millis(650), "the window waited");
    assert_eq!(g.say, "Asking the providers of Ada’s route. The window can be used meanwhile.");
    while models::checking(&d) { g.draw("models", Some(&mut d), vec![]); std::thread::sleep(Duration::from_millis(20)); }
    assert_eq!(g.say, "Asked 1 of 1 provider on Ada’s route. No prompt was sent.");
    assert!(words(&g.draw("models", Some(&mut d), vec![])).contains("Reachable"));
}
/// Called while a busy world is made, after the offices: the works have something in them.
pub fn fill(d: &mut Desk) {
    let (p, a) = (d.harness().projects().unwrap()[0].id.clone(), d.harness().agents().unwrap()[0].id.clone());
    let (_, run) = gated(d);
    approvals::decide_step(d, &run, "go", false).unwrap();
    let (id, _) = automation::create(d, "release-train", &p, &a, "").unwrap();
    for kind in ["check", "approval", "approval", "condition"] { automation::add_station(d, &id, kind).unwrap(); }
    automation::save(d, &id, &json!({ "schedule": { "cron": "30 6 * * 1" }, "trigger": { "on": "webhook" } })).unwrap();
    let w = d.harness().workflows().unwrap().into_iter().find(|w| w["name"] == "Close up").unwrap();
    automation::run(d, s(&w, "id"), "Friday night").unwrap();
    for name in ["Guide check", "Guide check"] { workflow::save(d, name, "Links work and the tone is kind.", None).unwrap(); }
    let r = workflow::save(d, "Guide check", "Links work.", Some(1)).unwrap();
    let seen = workflow::preview(d, r).unwrap();
    workflow::run(d, &seen).unwrap();
    let checked = list(&d.mall().unwrap().summary().unwrap(), "receipts").iter().find(|r| r["status"] == "review").unwrap()["id"].clone();
    workflow::draft(d, "- Fixed the guide.\n- The best guide ever.", &parts::word(&checked)).unwrap();
    for i in 0..3 { workflow::note(d, &format!("Note {i}: the lamps.")).unwrap(); }
    let template = serde_json::to_string(&liminal_core::workflow_graph::demo()).unwrap();
    let v = graph::save(d, &template, None).unwrap();
    graph::save(d, &template, Some(v)).unwrap();
    let plan = graph::preview(d, v).unwrap();
    graph::start(d, &plan).unwrap();
    for (name, args) in [("test", "test"), ("lint", "run\nlint all\n--quiet")] { lab::save_check(d, &p, &lab::Check { name: name.into(), args: args.into(), ..Default::default() }, true).unwrap(); }
    let _ = lab::start_repo(d, &p); // where Git is missing the page says so
}
/// A workflow that waits for the owner at its first station.
fn gated(d: &mut Desk) -> (String, String) {
    let (p, a) = (d.harness().projects().unwrap()[0].id.clone(), d.harness().agents().unwrap()[0].id.clone());
    let w = d.harness().create_workflow(&json!({ "name": "Close up", "projectId": p, "steps": [{ "id": "go", "kind": "approval", "title": "May we close?", "prompt": "Is the shop empty?", "after": [] }, { "id": "log", "kind": "agent", "title": "Log it", "agentId": a, "goal": "Write the log.", "after": ["go"] }] })).unwrap();
    let r = d.harness().start_workflow(s(&w, "id"), &"".into()).unwrap();
    d.touched();
    (s(&w, "id").into(), s(&r, "id").into())
}
#[test]
fn a_workflow_waits_in_the_approval_office_and_a_firing_ends_it() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    command::create_project(&mut d, "Night log").unwrap();
    let (_, run) = gated(&mut d);
    let mut g = Glass::new();
    assert!(words(&g.draw("approvals", Some(&mut d), vec![])).contains("Workflow “Close up” waits at “May we close?”"));
    g.press("approvals", &mut d, "Approve Close up · May we close? (step go)");
    assert_eq!(g.say, "Approved. The workflow goes on.");
    assert_eq!(approvals::decide_step(&mut d, &run, "go", true).unwrap_err().0, "That step is not waiting for a decision.");
    wait(&mut d, "the agent's station", |d| super::tests::waiting(d) == 1);
    let june = d.harness().agents().unwrap()[0].id.clone();
    d.harness().cancel_run(&run).unwrap();
    // A sub-agent that a live run needs: the run is named before the firing and ended by it.
    hr::hire(&mut d, &june, "Ren", "Engineer", "").unwrap();
    let ren = d.harness().agents().unwrap().iter().find(|a| a.name == "Ren").unwrap().id.clone();
    let p = d.harness().projects().unwrap()[0].id.clone();
    let w = d.harness().create_workflow(&json!({ "name": "Ren's round", "projectId": p, "enabled": true, "steps": [{ "id": "go", "kind": "approval", "title": "Go?", "prompt": "Go?", "after": [] }, { "id": "walk", "kind": "agent", "title": "Walk", "agentId": ren, "goal": "Walk.", "after": ["go"] }] })).unwrap();
    let r = d.harness().start_workflow(s(&w, "id"), &"".into()).unwrap();
    let review = hr::review_firing(&d, &ren).unwrap();
    assert_eq!(list(&review, "runs").len(), 1);
    hr::fire(&mut d, &review).unwrap();
    assert_eq!(d.harness().workflow_run(s(&r, "id")).unwrap()["status"], "cancelled");
    d.look = true;
    assert_eq!(approvals::decide_step(&mut d, &run, "go", true).unwrap_err().0, LOOK_ONLY);
}

/// A folder of its own that goes again.
struct Room(std::path::PathBuf);
impl Room { fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-works-{}", liminal_base::ids::uuid())); std::fs::create_dir_all(&at).unwrap(); Self(at) } fn at(&self, n: &str) -> String { self.0.join(n).to_string_lossy().into_owned() } }
impl Drop for Room { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
#[test]
fn a_workflow_is_made_edited_scheduled_run_recovered_and_carried_by_file() {
    let (mut d, room) = (new(), Room::new());
    command::starter_crew(&mut d).unwrap();
    let p = command::create_project(&mut d, "Night log").unwrap().id;
    let a = d.harness().agents().unwrap()[0].id.clone();
    let (id, _) = automation::create(&mut d, "release-train", &p, &a, "Round").unwrap();
    let get = |d: &Desk| d.harness().workflow(&id).unwrap();
    let first = get(&d);
    // Stations: added, edited against the version that was read, and taken out again.
    let new = automation::add_station(&mut d, &id, "approval").unwrap();
    let w = get(&d);
    let mut x = automation::strip(list(&w, "steps").last().unwrap());
    x["title"] = "Ask me".into();
    x["prompt"] = "Go on?".into();
    assert_eq!(automation::save_station(&mut d, &id, &w["version"], &x).unwrap(), "Station saved.");
    assert_eq!(no(automation::save_station(&mut d, &id, &w["version"], &x)), "This workflow changed since you opened the station. Close it and open it again.");
    assert!(automation::compare_stations(list(&first, "steps"), list(&get(&d), "steps")).contains(&format!("Added · Ask me ({new})")));
    automation::remove_station(&mut d, &id, &new).unwrap();
    assert!(automation::compare_stations(list(&first, "steps"), list(&get(&d), "steps")).is_empty());
    // Schedules as picks and back.
    for s in [json!(null), json!({ "every": 30 }), json!({ "daily": "06:05" }), json!({ "cron": "5 6 * * 0" }), json!({ "cron": "5 6 31 * *" }), json!({ "cron": "*/5 1-3 * * *" })] { assert_eq!(automation::schedule_from(&automation::schedule_picks(&s)).unwrap(), s); }
    assert_eq!(automation::schedule_from(&automation::Picks { how: "weekly".into(), time: "7:00".into(), ..automation::schedule_picks(&Value::Null) }).unwrap_err().0, "A time of day is HH:MM on the 24-hour clock.");
    automation::save(&mut d, &id, &json!({ "schedule": { "cron": "5 6 * * 7" } })).unwrap();
    assert_eq!(automation::how_it_starts(&get(&d)), "weekly on Sunday at 06:05 (this computer’s local time)");
    let w = get(&d);
    assert!(automation::trigger(&mut d, &w, "webhook", "").is_ok());
    let secret = automation::secret(&mut d, &id).unwrap();
    assert!(secret.len() == 64 && !serde_json::to_string(&d.harness().workflow_watch(&id).unwrap()).unwrap().contains(&secret));
    // A file goes out once and comes in switched off.
    let to = room.at("round.workflow.json");
    assert_eq!(automation::export(&mut d, &id, &to).unwrap(), "Exported “Round”.");
    assert_eq!(no(automation::export(&mut d, &id, &to)), "Choose a new file name; nothing was overwritten.");
    let (copy, said) = automation::import(&mut d, &p, &to).unwrap();
    assert_eq!((said.as_str(), &d.harness().workflow(&copy).unwrap()["enabled"]), ("Imported “Round (2)”; it stays off until you turn it on.", &json!(false)));
    std::fs::write(room.at("no.json"), "{").unwrap();
    assert_eq!(automation::import(&mut d, &p, &room.at("no.json")).unwrap_err().0, "That file is not a LIMINAL OS workflow.");
    // A run by hand, from the page, then its layout as a disabled copy, and the workflow goes.
    let (run, _) = automation::run(&mut d, &copy, "").unwrap();
    assert_eq!(automation::cancel(&mut d, &run).unwrap(), "Run cancelled with its open tasks.");
    let (w, run) = (d.harness().workflow(&copy).unwrap(), d.harness().workflow_run(&run).unwrap());
    assert_eq!(automation::recover(&mut d, &w, &run, "Kept").unwrap(), "Saved “Kept”. No work started.");
    let mut g = Glass::new();
    g.press("automation", &mut d, "Open Round (2)");
    g.press("automation", &mut d, "Delete workflow");
    g.press("automation", &mut d, "Delete the workflow for good");
    assert_eq!((g.say.as_str(), d.harness().workflows().unwrap().len()), ("Workflow deleted.", 2));
}
#[test]
fn a_recipe_and_a_graph_run_offline_and_wait_for_their_owner() {
    let (mut d, room) = (new(), Room::new());
    assert_eq!(workflow::note(&mut d, "a").unwrap_err().0, "Claim a storefront to use these tools.");
    rooms::claim(&mut d, "single").unwrap();
    let id = workflow::save(&mut d, "Guide", "Links work.", None).unwrap();
    let seen = workflow::preview(&mut d, id).unwrap();
    let done = workflow::run(&mut d, &seen).unwrap();
    assert_eq!(workflow::replay(&mut d, parts::n(&done, "runId")).unwrap()["replay"], true);
    workflow::note(&mut d, "The lamps are lit.").unwrap();
    assert_eq!((workflow::find(&mut d, "LAMPS").unwrap().len(), workflow::find(&mut d, "tide").unwrap().len()), (1, 0));
    let draft = workflow::draft(&mut d, "- Fixed the guide.", &parts::word(&done["receipt"]["id"])).unwrap();
    assert_eq!(workflow::export(&mut d, parts::n(&draft, "id"), &room.at("draft.md")).unwrap(), "Draft exported.");
    assert!(workflow::export(&mut d, parts::n(&draft, "id"), &room.at("draft.md")).is_err(), "never over a file");
    // The steps are edited without the JSON, and only the store accepts the recipe.
    let mut v = liminal_core::workflow_graph::demo();
    let before = list(&v, "steps").len();
    assert_eq!(graph::add(&mut v, "verify").unwrap().split(' ').next(), Some("Added"));
    let id = s(list(&v, "steps").last().unwrap(), "id").to_owned();
    assert_eq!(graph::remove(&mut v, &id).unwrap(), format!("Removed {id} and reconnected its dependents."));
    assert_eq!(list(&v, "steps").len(), before);
    assert!(graph::drawable("{").is_none() && graph::drawable(&v.to_string()).is_some());
    let g = graph::save(&mut d, &v.to_string(), None).unwrap();
    let plan = graph::preview(&mut d, g).unwrap();
    let mut old = plan.clone();
    old["sha"] = "0".into();
    assert_eq!(graph::start(&mut d, &old).unwrap_err().0, "Preview and approve the exact workflow revision first.");
    let run = graph::start(&mut d, &plan).unwrap();
    assert_eq!(run["status"], "waiting");
    let gate = list(&run, "steps").iter().find(|x| x["status"] == "waiting").unwrap()["step"].clone();
    let run = graph::decide(&mut d, &run["id"], gate.as_str().unwrap(), true).unwrap();
    assert_eq!(run["status"], "complete");
    let step = list(&run, "steps").iter().find(|x| x["evidence"]["markdown"].is_string()).unwrap()["step"].clone();
    assert_eq!(graph::export(&mut d, &run["id"], step.as_str().unwrap(), &room.at("g.md")).unwrap(), "Workflow draft exported.");
    let mut g = Glass::new();
    assert!(words(&g.draw("graphs", Some(&mut d), vec![])).contains("Open run #1 (complete)"));
}
#[test]
fn the_lab_keeps_a_repository_and_runs_only_a_confirmed_check() {
    let (mut d, room) = (new(), Room::new());
    let p = command::create_project(&mut d, "Night log").unwrap();
    let check = lab::Check { program: "git".into(), args: "--version".into(), ..Default::default() };
    assert_eq!(no(lab::save_check(&mut d, &p.id, &check, false)), "Read the exact command and confirm it first.");
    assert_eq!(lab::shown("npm", &["run".into(), "lint all".into()]), "npm run \"lint all\"");
    assert_eq!(lab::save_check(&mut d, &p.id, &check, true).unwrap(), "Added “test”.");
    let id = d.harness().checks(Some(&p.id)).unwrap()[0]["id"].as_str().unwrap().to_owned();
    if d.harness().repo_status(&p.id).unwrap()["available"] != true { return; } // no Git here: the page says so
    let (run, _) = lab::run_check(&mut d, &id).unwrap();
    let end = std::time::Instant::now() + Duration::from_secs(20);
    while d.harness().check_run(&run).unwrap()["status"] == "running" { assert!(std::time::Instant::now() < end, "the check never ends"); d.pulse(); std::thread::sleep(Duration::from_millis(20)); }
    let r = d.harness().check_run(&run).unwrap();
    assert!(r["status"] == "passed" && s(&r, "output").contains("git version"), "{r}");
    std::fs::write(p.workspace.join("a.txt"), "one\n").unwrap();
    lab::start_repo(&mut d, &p.id).unwrap();
    std::fs::write(p.workspace.join("a.txt"), "two\n").unwrap();
    assert!(lab::commit(&mut d, &p.id, "Two").unwrap().ends_with("(1 file)."));
    assert_eq!(lab::patch(&mut d, &p.id, &room.at("x.patch")).unwrap(), "1 commit exported.");
    assert!(std::fs::read_to_string(room.at("x.patch")).unwrap().contains("+two"));
    let other = command::create_project(&mut d, "Copy").unwrap();
    let mut git = std::process::Command::new("git");
    for (k, _) in std::env::vars().filter(|v| v.0.starts_with("GIT_")) { git.env_remove(k); }
    assert!(git.args(["clone", "-q", &p.workspace.to_string_lossy(), &room.at("outside")]).status().unwrap().success());
    lab::copy_repo(&mut d, &other.id, &room.at("outside")).unwrap();
    let said = loop { if let Some(x) = lab::copied(&mut d) { break x.unwrap(); } std::thread::sleep(Duration::from_millis(20)); };
    assert!(said.starts_with("Copied in on branch "), "{said}");
    assert_eq!(std::fs::read_to_string(other.workspace.join("a.txt")).unwrap(), "two\n");
    d.pause(true).unwrap();
    assert_eq!(lab::run_check(&mut d, &id).unwrap_err().0, "Stop All is on. Resume dispatch first.");
    assert_eq!(lab::remove_check(&mut d, &id).unwrap(), "Check removed.");
}
