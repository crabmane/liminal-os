use super::command::{self, Draft};
use super::*;
use crate::keep;
use crate::profile::{tests::Saved, Copy};
use crate::session::{bring_in, Place};
use egui::accesskit::{Action, NodeId, TreeUpdate};
use liminal_base::{ids, json, Clock};
use std::path::PathBuf;
use std::time::{Duration, Instant};

thread_local! { pub(crate) static ALL_OPEN: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
/// The tools of the business offices.
pub(super) const NEW: &[&str] = &["hq", "hr", "planning", "treasury", "ledger", "crm", "campaigns", "library", "memory", "academy", "office", "models", "crew", "station", "case", "ecosystem", "expansion", "desktop", "automation", "workflows", "graphs", "lab", "security", "timemachine", "maintenance", "web", "studio", "comms", "research", "chat", "scout", "market", "server", "relay", "sovereign"];
const TOOLS: [&str; 11 + NEW.len()] = {
    let mut all = [""; 11 + NEW.len()];
    let mut i = 0;
    while i < all.len() { all[i] = if i < 11 { OLD[i] } else { NEW[i - 11] }; i += 1; }
    all
};
const OLD: [&str; 11] = ["command", "approvals", "staff", "colony", "worlds", "layout", "settings", "atrium", "shop", "arcade", "outbox"];

/// A window without a window: draws one tool and tells what a screen reader would be given.
pub(super) struct Glass { pub ctx: egui::Context, pub panels: Panels, pub say: String, pub open: Option<String> }
impl Glass {
    pub fn new() -> Self { let ctx = egui::Context::default(); ctx.enable_accesskit(); Self { ctx, panels: Panels::default(), say: String::new(), open: None } }
    pub fn draw(&mut self, id: &str, desk: Option<&mut Desk>, events: Vec<egui::Event>) -> TreeUpdate {
        let input = egui::RawInput { screen_rect: Some(egui::Rect::from_min_size(egui::Pos2::ZERO, egui::vec2(620.0, 9000.0))), events, focused: true, ..Default::default() };
        let (ctx, mut desk) = (self.ctx.clone(), desk);
        let mut out = ctx.run_ui(input, |ui| { egui::CentralPanel::default().show(ui, |ui| { self.panels.show(ui, id, desk.as_deref_mut(), "No profile is open.", &mut self.say, &mut self.open); }); });
        out.textures_delta.clear(); // no window takes them
        out.platform_output.accesskit_update.expect("a tree for screen readers")
    }
    pub fn press(&mut self, id: &str, desk: &mut Desk, heard: &str) {
        let tree = self.draw(id, Some(desk), vec![]);
        let node = named(&tree, heard).unwrap_or_else(|| panic!("no control is heard as {heard:?} in {id}"));
        let ask = egui::accesskit::ActionRequest { action: Action::Click, target_tree: egui::accesskit::TreeId::ROOT, target_node: node, data: None };
        self.draw(id, Some(desk), vec![egui::Event::AccessKitActionRequest(ask)]);
    }
}
/// A control a screen reader would have no name for. Text can be selected, so it takes a press too; what it says is its name.
pub(crate) fn unnamed(t: &TreeUpdate) -> Option<String> {
    t.nodes.iter().map(|n| &n.1).find(|n| n.role() != egui::Role::Label && (n.supports_action(Action::Click) || n.supports_action(Action::Focus)) && n.label().is_none_or(|l| l.trim().is_empty()) && n.labelled_by().is_empty()).map(|n| format!("{n:?}"))
}
fn named(t: &TreeUpdate, heard: &str) -> Option<NodeId> { t.nodes.iter().find(|(_, n)| n.label() == Some(heard) && n.supports_action(Action::Click)).map(|n| n.0) }
pub(super) fn twins(t: &TreeUpdate) -> Option<String> {
    let mut heard: Vec<&str> = t.nodes.iter().filter(|(_, n)| n.role() != egui::Role::Label && n.supports_action(Action::Click)).filter_map(|(_, n)| n.label()).collect();
    heard.sort_unstable();
    heard.windows(2).find(|w| w[0] == w[1]).map(|w| w[0].to_owned())
}
pub(crate) fn words(t: &TreeUpdate) -> String { t.nodes.iter().filter_map(|(_, n)| n.label().or(n.value())).collect::<Vec<_>>().join("\n") }
pub(super) fn wait(d: &mut Desk, what: &str, done: impl Fn(&Desk) -> bool) {
    let end = Instant::now() + Duration::from_secs(20);
    while !done(d) {
        if Instant::now() >= end {
            // Synthetic fixture diagnostics only: no task text, secrets or workspace contents.
            let mut states = std::collections::BTreeMap::new();
            for t in d.harness().tasks(500).unwrap_or_default() { *states.entry(t.status).or_insert(0usize) += 1; }
            let pending = d.harness().approvals("pending").map(|a| a.len());
            let approved = d.harness().approvals("approved").map(|a| a.len());
            let runner = d.working().map(|w| (w.active, w.owner.is_some(), w.problem.is_some()));
            panic!("waited too long for {what}; task states {states:?}, pending {pending:?}, approved {approved:?}, runner (active, owner, problem) {runner:?}");
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    d.pulse();
}
pub(super) fn waiting(d: &Desk) -> usize { d.harness().approvals("pending").unwrap().len() }
pub(super) fn queue(d: &mut Desk, title: &str) -> String {
    let h = d.harness();
    let t = Draft { project: h.projects().unwrap()[0].id.clone(), agent: h.agents().unwrap()[0].id.clone(), title: title.into(), goal: "Keep a log.".into(), priority: "high".into() };
    let id = command::queue_task(d, &t).unwrap().id;
    d.touched();
    id
}
/// A world with something in every tool.
fn busy() -> Desk { fill(Desk::throwaway(Clock::system()).unwrap()) }
/// Makes a busy world to take pictures of: LIMINAL_NATIVE_PROFILE=<new folder> cargo test -- --ignored a_busy_world
#[test]
#[ignore = "only for pictures"]
fn a_busy_world_is_kept_for_pictures() { super::studio_tests::clients(&mut fill(Desk::open(&Place::at(std::env::var_os("LIMINAL_NATIVE_PROFILE").expect("a folder").into()), Clock::system()).unwrap())); }
fn fill(mut d: Desk) -> Desk {
    assert_eq!(command::starter_crew(&mut d).unwrap(), "3 agents joined the colony.");
    assert_eq!(command::starter_crew(&mut d).unwrap(), "0 agents joined the colony.");
    command::create_project(&mut d, "Night log").unwrap();
    command::create_department(&mut d, "Records").unwrap();
    let (a, dept) = (d.harness().agents().unwrap()[0].id.clone(), d.harness().departments().unwrap()[0]["id"].as_str().unwrap().to_owned());
    assert_eq!(command::join_department(&mut d, &a, &dept).unwrap(), "June joined Records.");
    rooms::claim(&mut d, "two").unwrap();
    let r = rooms::run(&mut d).unwrap();
    let next = rooms::choose(&mut d, r, "docs/quick-start.md").unwrap();
    staff::create(&mut d, "Ada", "Builder").unwrap();
    staff::create(&mut d, "Bo", "Reviewer").unwrap();
    let who = staff::summary(&mut d).unwrap()["profiles"][0]["id"].as_str().unwrap().to_owned();
    staff::assign(&mut d, &who, "Review the guide", "Patch only", Some(next)).unwrap();
    staff::assign(&mut d, &who, "Review the guide", "Patch only", Some(next)).unwrap();
    layout::set(&mut d, "a", "plant").unwrap();
    worlds::create(&mut d, "Night Annex").unwrap();
    super::office_tests::fill(&mut d);
    super::works_tests::fill(&mut d);
    super::studio_tests::fill(&mut d);
    super::store_tests::fill(&mut d);
    d.touched();
    let t = queue(&mut d, "Write the log");
    wait(&mut d, "the first write to be asked for", |d| waiting(d) == 1 && d.harness().approvals("pending").unwrap().iter().any(|a| a.task_id == t));
    let approval = d.harness().approvals("pending").unwrap().into_iter().find(|a| a.task_id == t).expect("approval belongs to the queued fixture task");
    assert_eq!(approval.tool, "write_file");
    command::decide(&mut d, &approval.id, true).unwrap();
    d.touched();
    wait(&mut d, "the task to end", |d| d.harness().task(&t).unwrap().ended());
    let second = queue(&mut d, "Write the log");
    wait(&mut d, "the second write to be asked for", |d| waiting(d) == 1 && d.harness().approvals("pending").unwrap().iter().any(|a| a.task_id == second));
    d
}

#[test]
fn every_tool_draws_on_an_empty_and_on_a_busy_world_and_every_control_has_a_name() {
    for (kind, mut d) in [("empty", Desk::throwaway(Clock::system()).unwrap()), ("busy", busy())] {
        let before = kind == "busy";
        for id in TOOLS {
            let mut g = Glass::new();
            g.draw(id, Some(&mut d), vec![]);
            let t = g.draw(id, Some(&mut d), vec![]);
            assert!(t.nodes.len() > 5, "{id} drew nothing on the {kind} world");
            assert_eq!(unnamed(&t), None, "{id} on the {kind} world has a control without a name");
            // And with every part that folds away open.
            ALL_OPEN.with(|o| o.set(true));
            let mut wide = Glass::new();
            wide.draw(id, Some(&mut d), vec![]);
            let t = wide.draw(id, Some(&mut d), vec![]);
            ALL_OPEN.with(|o| o.set(false));
            assert_eq!(unnamed(&t), None, "{id} on the {kind} world has a control without a name when opened");
            if NEW.contains(&id) { assert_eq!(twins(&t), None, "{id} on the {kind} world has two controls with one name"); }
            // And with a record of it opened, if it opens records.
            let first = t.nodes.iter().filter_map(|(_, n)| n.label().filter(|l| ["Open ", "Read ", "View "].iter().any(|w| l.starts_with(w)) && n.role() == egui::Role::Button)).find(|l| !["Open Command Mode", "Open the memory archive"].contains(l)).map(str::to_owned);
            if let (true, Some(first)) = (["planning", "crm", "campaigns", "library", "memory", "automation", "web", "studio"].contains(&id), first) {
                let mut one = Glass::new();
                one.press(id, &mut d, &first);
                ALL_OPEN.with(|o| o.set(true));
                let t = one.draw(id, Some(&mut d), vec![]);
                ALL_OPEN.with(|o| o.set(false));
                assert_eq!((unnamed(&t), twins(&t)), (None, None), "{id} with a record open");
                assert!(t.nodes.iter().any(|(_, n)| n.label().is_some_and(|l| l.starts_with("Close "))), "{id} did not open a record");
            }
            assert_eq!(g.say, "", "{id} did something by being drawn");
        }
        assert_eq!(waiting(&d) > 0, before);
    }
}
#[test]
fn two_controls_of_a_kind_are_never_heard_alike() {
    let mut d = busy();
    queue(&mut d, "Write the log");
    wait(&mut d, "a third write", |d| waiting(d) == 2);
    for id in ["command", "approvals", "staff"] {
        let mut g = Glass::new();
        let t = g.draw(id, Some(&mut d), vec![]);
        let mut heard: Vec<&str> = t.nodes.iter().filter(|(_, n)| n.supports_action(Action::Click)).filter_map(|(_, n)| n.label()).collect();
        let all = heard.len();
        heard.sort_unstable();
        heard.dedup();
        assert_eq!(heard.len(), all, "{id} has two controls with one name");
    }
}
#[test]
fn a_tool_that_is_not_here_says_so_and_a_window_without_a_profile_says_why() {
    let mut d = Desk::throwaway(Clock::system()).unwrap();
    let mut g = Glass::new();
    for (id, _, name, _) in PANELS { if !has(id) { let t = words(&g.draw(id, Some(&mut d), vec![])); assert!(t.contains(name) && t.contains("This tool has not been moved into the native edition yet."), "{id}"); } }
    assert!(words(&g.draw("command", None, vec![])).contains("No profile is open."));
}
#[test]
fn a_task_goes_from_the_keyboard_to_an_approved_file() {
    let mut d = Desk::throwaway(Clock::system()).unwrap();
    let mut g = Glass::new();
    // The first press is made with Tab and Enter alone.
    let key = |key| egui::Event::Key { key, physical_key: None, pressed: true, repeat: false, modifiers: egui::Modifiers::NONE };
    let mut reached = false;
    for _ in 0..60 {
        let t = g.draw("command", Some(&mut d), vec![key(egui::Key::Tab)]);
        if named(&t, "Create starter crew") == Some(t.focus) { reached = true; break; }
    }
    assert!(reached, "Tab never reaches the button");
    g.draw("command", Some(&mut d), vec![key(egui::Key::Enter)]);
    assert_eq!(g.say, "3 agents joined the colony.");
    command::create_project(&mut d, "Night log").unwrap();
    d.touched();
    let t = queue(&mut d, "Write the log");
    wait(&mut d, "the write to be asked for", |d| waiting(d) == 1);
    let file = d.harness().projects().unwrap()[0].workspace.join("colony-log.md");
    assert!(!file.exists(), "nothing is written before it is approved");
    let seen = words(&g.draw("approvals", Some(&mut d), vec![]));
    assert!(seen.contains("June (scripted, not AI) wants to write file") && seen.contains("bytes to colony-log.md"), "{seen}");
    g.press("approvals", &mut d, "Approve June’s write file in “Write the log”");
    assert_eq!(g.say, "Approved. The agent goes on with that one call.");
    wait(&mut d, "the task to end", |d| d.harness().task(&t).unwrap().ended());
    assert!(std::fs::read_to_string(&file).unwrap().contains("scripted demo (not AI)"));
    let seen = words(&g.draw("command", Some(&mut d), vec![]));
    assert!(seen.contains("Write the log · June · done · scripted (not AI)"), "{seen}");
    g.press("command", &mut d, "View Write the log");
    let seen = words(&g.draw("command", Some(&mut d), vec![]));
    assert!(seen.contains("Report: Scripted demo finished. No model was used.") && seen.contains("write_file (write) · done"), "{seen}");
    // Decided once. The approval is spent.
    let id = d.harness().db().value("SELECT id FROM approvals", &[]).unwrap();
    assert_eq!(command::decide(&mut d, id.as_str().unwrap(), true).unwrap_err().0, "That approval was already used.");
}
#[test]
fn a_denied_write_leaves_no_file_and_a_cancelled_task_asks_nothing_more() {
    let mut d = busy();
    let file = d.harness().projects().unwrap()[0].workspace.join("colony-log.md");
    std::fs::remove_file(&file).unwrap();
    let id = d.harness().approvals("pending").unwrap()[0].clone();
    command::decide(&mut d, &id.id, false).unwrap();
    d.touched();
    wait(&mut d, "the denied task to end", |d| d.harness().task(&id.task_id).unwrap().ended());
    assert!(!file.exists());
    let t = queue(&mut d, "Another");
    wait(&mut d, "its write to be asked for", |d| waiting(d) == 1);
    assert_eq!(command::cancel(&mut d, &t).unwrap(), "Task cancelled.");
    assert_eq!((waiting(&d), command::cancel(&mut d, &t).unwrap_err().0.as_str()), (0, "That task has already finished."));
}
#[test]
fn a_stopped_world_starts_nothing() {
    let mut d = Desk::throwaway(Clock::system()).unwrap();
    d.pause(true).unwrap();
    command::starter_crew(&mut d).unwrap();
    command::create_project(&mut d, "Night log").unwrap();
    let t = queue(&mut d, "Wait");
    std::thread::sleep(Duration::from_millis(1200));
    assert_eq!(d.harness().task(&t).unwrap().status, "queued");
    rooms::claim(&mut d, "single").unwrap();
    assert_eq!(rooms::run(&mut d).unwrap_err().0, "Dispatch is stopped. Resume explicitly to start a rehearsal.");
    d.pause(false).unwrap();
    wait(&mut d, "the queued task", |d| waiting(d) == 1);
}
#[test]
fn worlds_are_apart_and_archiving_the_open_one_goes_home() {
    let mut d = busy();
    let annex = d.worlds().worlds()[1].id.clone();
    d.enter(&annex).unwrap();
    assert!(d.paused().unwrap() && d.harness().agents().unwrap().is_empty() && d.project.is_none());
    assert_eq!(worlds::archive(&mut d, &annex, "Night Annex").unwrap(), "Archived Night Annex. Its files and jobs are preserved.");
    assert_eq!((d.world(), d.harness().agents().unwrap().len()), ("default", 4)); // the starter crew and Ren
    assert_eq!(d.enter(&annex).unwrap_err().0, "Restore this archived world before opening it.");
    worlds::restore(&mut d, &annex, "Night Annex").unwrap();
    worlds::stop_all(&mut d).unwrap();
    assert!(d.paused().unwrap());
    assert_eq!(worlds::archive(&mut d, "default", "Closing Shift").unwrap_err().0, "The original world cannot be archived.");
}
#[test]
fn comfort_is_saved_and_an_unknown_choice_is_not() {
    let mut d = Desk::throwaway(Clock::system()).unwrap();
    assert_eq!(settings::change(&mut d, &json!({ "scale": 125 })).unwrap()["scale"], 125);
    assert_eq!(settings::change(&mut d, &json!({ "scale": 900 })).unwrap()["scale"], 125);
    let mut g = Glass::new();
    g.press("settings", &mut d, "Size: 150%");
    g.draw("settings", Some(&mut d), vec![]); // the size holds from the next frame
    assert_eq!((g.say.as_str(), g.ctx.zoom_factor()), ("Size saved: 150%.", 1.5));
}
#[test]
fn a_saved_desktop_profile_is_the_same_byte_for_byte_after_looking_bringing_in_and_working() {
    let saved = Saved::new();
    let before = saved.prints();
    let at = std::env::temp_dir().join(format!("liminal-bring-{}", ids::uuid()));
    let place = Place::at(at.join("closing-shift"));
    let copy = Copy::take(&saved.at).unwrap();
    let mut d = Desk::looking(&copy.folder(), Clock::system()).unwrap();
    let homes: Vec<String> = d.worlds().worlds().iter().filter(|w| !w.archived).map(|w| w.id.clone()).collect();
    assert!(homes.len() > 1);
    let mut g = Glass::new();
    for w in &homes {
        d.enter(w).unwrap();
        for id in TOOLS { assert!(words(&g.draw(id, Some(&mut d), vec![])).contains(LOOK_ONLY), "{id}"); }
    }
    // Every change is refused with the same sentence, from a press or straight from its function.
    let tries: [fn(&mut Desk) -> Res<String>; 7] = [command::starter_crew, |d| rooms::claim(d, "single"), |d| layout::undo(d), |d| worlds::create(d, "New"), worlds::stop_all, |d| staff::create(d, "Eve", "Builder"), |d| settings::change(d, &json!({ "scale": 150 })).map(|_| String::new())];
    for t in tries { assert_eq!(t(&mut d).unwrap_err().0, LOOK_ONLY); }
    let offices: [fn(&mut Desk) -> Res<String>; 52] = [
        |d| hq::found(d, &json!({})), |d| hr::hire(d, "x", "y", "Engineer", ""), |d| planning::create(d, &json!({})).map(|x| x.1), |d| treasury::limit(d, "organization", "", "day", "1", &Value::Null, true), |d| ledger::add(d, &ledger::Typed::default()),
        |d| crm::add(d, &json!({})).map(|x| x.1), |d| campaigns::create(d, &json!({})).map(|x| x.1), |d| library::add(d, "colony", "", "policy", "a", "b"), |d| memory::create(d, "colony", "", "note", "a", "b"), |d| academy::add(d, "colony", "", "procedure", "a", "b"),
        |d| office::assign(d, None, &Value::Null, &Value::Null), |d| models::add(d, "x", "ollama", "m", "", false, &Value::Null), |d| crew::pair(d, &json!({})), |d| station::put_up(d, "a", "check", ""), |d| station::begin_focus(d, "a"), |d| station::Keeper::default().restart(d),
        |d| case::step(d, &json!({ "do": "shelve" })), |d| ecosystem::create(d, "documentation-release", "a"), |d| ecosystem::install(d, "sample:1.0.0", &Value::Null, &[], true), |d| expansion::visit(d, "N", 0), |d| expansion::survey(d, "N", 0, 1), |d| desktop::pin(d, "hq"),
        |d| automation::create(d, "x", "x", "x", "").map(|x| x.1), |d| automation::run(d, "x", "").map(|x| x.1), |d| automation::delete(d, "x"), |d| automation::add_station(d, "x", "agent"), |d| automation::secret(d, "x"),
        |d| workflow::note(d, "a"), |d| workflow::save(d, "a", "b", None).map(|_| String::new()), |d| graph::save(d, "{}", None).map(|_| String::new()), |d| graph::start(d, &Value::Null).map(|_| String::new()),
        |d| lab::start_repo(d, "x"), |d| lab::commit(d, "x", "a"), |d| lab::save_check(d, "x", &lab::Check::default(), true), |d| lab::run_check(d, "x").map(|x| x.1), |d| lab::copy_repo(d, "x", "/a"),
        |d| security::dismiss(d, &Value::Null), |d| security::suspend(d, &Value::Null), |d| security::scan(d, "x"), |d| security::set_sandbox(d, false, true),
        |d| crate::health::run(d, false), |d| crate::health::repair(d, "rebuild-search"), |d| crate::health::save_report(d, "/x/y", None), |d| settings::set_tasks(d, 3), |d| sealed::export(d, 1, "/x/y"),
        |d| keep::make(d, &Default::default()).map(|()| String::new()), |d| keep::pin(d, "x", true), |d| keep::settings(d, &json!({ "every": "day" })), |d| keep::second(d, "/"), |d| keep::world(d, "x", "", "y").map(|()| String::new()), |d| keep::project(d, "x", "", "y", None, true).map(|()| String::new()), |d| keep::memories(d, "x", "").map(|()| String::new()),
    ];
    for (i, t) in offices.iter().enumerate() { assert_eq!(t(&mut d).unwrap_err().0, LOOK_ONLY, "office action {i}"); }
    for w in &homes { d.enter(w).unwrap(); for f in ["seal.json", "station.json"] { assert!(!d.stores().folder.join(f).exists(), "a copy that is looked at is not sealed or written"); } }
    assert_eq!(d.pause(true).unwrap_err().0, LOOK_ONLY);
    let crew = |d: &mut Desk| homes.iter().map(|w| { d.enter(w).unwrap(); d.mall().unwrap().projects().unwrap().iter().map(|p| { d.project = p["id"].as_str().map(str::to_owned); staff::summary(d).unwrap()["profiles"].as_array().unwrap().len() }).sum::<usize>() }).collect::<Vec<_>>();
    let had = crew(&mut d);
    assert!(had.iter().sum::<usize>() > 0, "the fixture has crew");
    drop(d);
    let mut own = bring_in(&copy.folder(), &place, &Clock::system()).unwrap();
    drop(copy);
    assert_eq!(crew(&mut own), had);
    for w in &homes { own.enter(w).unwrap(); assert!(own.paused().unwrap(), "a world that was brought in waits for its owner"); }
    own.enter("default").unwrap();
    own.pause(false).unwrap();
    if own.project.is_some() { assert!(rooms::run(&mut own).unwrap_err().0.starts_with("The files of this sample did not come in with the copy")); }
    rooms::claim(&mut own, "single").unwrap();
    rooms::run(&mut own).unwrap();
    worlds::create(&mut own, "Made here").unwrap();
    for id in TOOLS { g.draw(id, Some(&mut own), vec![]); }
    // The folder is in use now, so nothing replaces it.
    let again = Copy::take(&saved.at).unwrap();
    let said = |r: Res<Desk>| r.err().expect("refused").0;
    assert!(said(bring_in(&again.folder(), &place, &Clock::system())).starts_with("Another LIMINAL OS native window has this profile open."));
    drop(own);
    assert_eq!(said(bring_in(&again.folder(), &place, &Clock::system())), "Your native profile already holds work of its own, so this copy was not brought in. Nothing was changed.");
    let kept = Desk::open(&place, Clock::system()).unwrap();
    assert!(kept.worlds().worlds().iter().any(|w| w.label == "Made here"));
    drop(kept);
    assert_eq!(saved.prints(), before);
    std::fs::remove_dir_all::<PathBuf>(at).unwrap();
}
#[test]
fn what_was_approved_waiting_or_running_is_not_carried_on() {
    let mut old = busy();
    // One write is approved but not carried out, one is asked for, one task has not begun, and a program has access.
    let more = queue(&mut old, "Another");
    wait(&mut old, "both writes to be asked for", |d| waiting(d) == 2);
    old.pause(true).unwrap();
    std::thread::sleep(Duration::from_millis(600));
    let first = old.harness().approvals("pending").unwrap()[0].id.clone();
    command::decide(&mut old, &first, true).unwrap();
    queue(&mut old, "Not begun");
    for sql in ["INSERT INTO mcp_grants(id,name,capabilities,secret_hash,status,created_at) VALUES('g','A program','[]','x','active',1)"] { old.harness().db().run(sql, &[]).unwrap(); }
    old.mall().unwrap().pause(false).unwrap(); // the copy is of a world that was running
    let copy = Copy::take(&old.root).unwrap();
    let at = std::env::temp_dir().join(format!("liminal-bring-{}", ids::uuid()));
    let mut own = bring_in(&copy.folder(), &Place::at(at.join("p")), &Clock::system()).unwrap();
    assert!(own.paused().unwrap());
    own.pause(false).unwrap();
    std::thread::sleep(Duration::from_millis(900));
    let n = |sql: &str| own.harness().db().int(sql, &[]).unwrap();
    assert_eq!(n("SELECT COUNT(*) n FROM approvals WHERE status IN ('pending','approved')"), 0);
    assert_eq!(n("SELECT COUNT(*) n FROM tasks WHERE status IN ('queued','running','approval','waiting')"), 0);
    assert_eq!((n("SELECT COUNT(*) n FROM mcp_grants"), n("SELECT COUNT(*) n FROM mcp_grants WHERE status='active' OR secret_hash IS NOT NULL")), (1, 0));
    assert!(own.harness().task(&more).unwrap().error.unwrap().contains("It was not carried on"));
    assert_eq!(own.harness().agents().unwrap().len(), 4);
    assert!(own.harness().agents().unwrap().iter().all(|a| ["idle", "completed"].contains(&a.state.as_str())));
    let folder = own.harness().projects().unwrap()[0].workspace.clone();
    assert!(folder.is_dir() && std::fs::read_dir(&folder).unwrap().next().is_none(), "agents' files do not come with the records");
    // Work asked for here goes on as usual.
    let t = queue(&mut own, "Fresh");
    wait(&mut own, "a new write", |d| waiting(d) == 1);
    assert_eq!(own.harness().approvals("pending").unwrap()[0].task_id, t);
    drop(own);
    std::fs::remove_dir_all(at).unwrap();
}

#[test]
fn maintenance_report_preview_is_visible_and_discarded_on_close_or_leave() {
    let mut d = Desk::throwaway(Clock::system()).unwrap();
    let mut g = Glass::new();
    assert!(!words(&g.draw("maintenance", Some(&mut d), vec![])).contains("Save this report…"));
    g.press("maintenance", &mut d, "Preview diagnostic report");
    let shown = words(&g.draw("maintenance", Some(&mut d), vec![]));
    assert!(shown.contains("LIMINAL OS diagnostic report") && shown.contains("Close report preview"), "{shown}");
    g.press("maintenance", &mut d, "Close report preview");
    assert!(!words(&g.draw("maintenance", Some(&mut d), vec![])).contains("Save this report…"));
    g.press("maintenance", &mut d, "Preview diagnostic report");
    g.draw("desktop", Some(&mut d), vec![]);
    assert!(!words(&g.draw("maintenance", Some(&mut d), vec![])).contains("Save this report…"));
}
