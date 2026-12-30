//! What the Godot edition's own tests say of the records kept in its profile, by hand. Each test names
//! its source under editions/godot/tests. The two saved profiles are fixtures that real builds wrote,
//! so every hash in them is the engine's own.
use liminal_base::{js, json, Value};
use liminal_worlds::workbench::Workbench;
use liminal_worlds::multiverse::Multiverse;
use liminal_worlds::{abyssal, crossroads as book, dead_signal as signal};
use liminal_worlds::{afterhours as floor, board_clearing as clearing, exact_text as exact, hand_down, rail_desk as desk, team_report, typed_expenses as costs, usage_ledger as usage};
use liminal_worlds::{agent_policy as policy, crew_memory as memory, custom_crew as crew, demo_check as demo, gd, poolnet, profile::Profile, recovery_check, somnia, somnia_life as life};
use std::path::PathBuf;

const NOW: &str = "2026-12-30T12:00:00";
const NONE: Value = Value::Null;
fn repo(file: &str) -> String { let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../..").join(file); std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{}: {e}", p.display())) }
fn fixture(name: &str, key: &str) -> Profile { let p = Profile::of(&js::stringify(&js::parse(&repo(&format!("editions/godot/tests/fixtures/{name}.json"))).unwrap()[key])); assert_eq!(p.load_error, ""); p }
fn again(p: &Profile) -> Profile { Profile::of(p.saved().expect("saved")) }
fn no<T>(r: liminal_base::Res<T>) -> String { r.err().expect("a refusal").0 }
fn seat(n: usize) -> String { format!("crew-{n:032x}") }

/// poolnet_smoke.gd
#[test]
fn a_focus_session_goes_by_the_clock() {
    let mut p = Profile::new();
    assert!(poolnet::current(&p, Some(1200)).is_none() && poolnet::history(&p).is_empty());
    assert!(poolnet::start(&mut p, 0, Some(1200)).is_err() && poolnet::start(&mut p, 181, Some(1200)).is_err());
    p.read_only = true;
    assert!(poolnet::start(&mut p, 1, Some(1200)).is_err() && poolnet::current(&p, Some(1200)).is_none());
    p.read_only = false;
    poolnet::start(&mut p, 1, Some(1200)).unwrap();
    assert!(poolnet::start(&mut p, 1, Some(1200)).is_err());
    assert_eq!(poolnet::current(&p, Some(1199)).unwrap().1, 0);
    assert!(poolnet::stop(&mut p, Some(1199)).is_err() && poolnet::complete(&mut p, Some(1230)).is_err() && poolnet::stop(&mut p, None).is_err());
    p = again(&p);
    let before = poolnet::current(&p, Some(1230)).unwrap();
    assert_eq!((before.0.seconds, before.1), (60, 30));
    let opened = poolnet::desk(&p).unwrap();
    poolnet::save_desk(&mut p, "A local draft.", 45, false, &opened.revision).unwrap();
    assert!(poolnet::save_desk(&mut p, "Stale change", 60, true, &opened.revision).is_err());
    p = again(&p);
    let saved = poolnet::desk(&p).unwrap();
    assert_eq!((saved.draft.as_str(), saved.minutes, saved.show_history), ("A local draft.", 45, false));
    assert!(poolnet::current(&p, Some(1230)) == Some(before) && poolnet::history(&p).is_empty());
    assert!(poolnet::save_desk(&mut p, &"é".repeat(4001), 45, true, &saved.revision).is_err());
    assert!(poolnet::stop(&mut p, Some(1300)).is_err() && poolnet::history(&p).is_empty());
    poolnet::complete(&mut p, Some(1300)).unwrap();
    assert!(poolnet::complete(&mut p, Some(1300)).is_err());
    p = again(&p);
    assert_eq!(poolnet::told(&poolnet::history(&p)[0]), json!({"started_at": 1200, "duration_seconds": 60, "ended_at": 1260, "elapsed_seconds": 60, "outcome": "completed"}));
    poolnet::start(&mut p, 1, Some(1300)).unwrap();
    p.read_only = true;
    assert!(poolnet::stop(&mut p, Some(1308)).is_err() && poolnet::current(&p, Some(1308)).is_some() && poolnet::history(&p).len() == 1);
    p.read_only = false;
    poolnet::stop(&mut p, Some(1308)).unwrap();
    assert_eq!((poolnet::told(&poolnet::history(&p)[0])["outcome"].as_str(), poolnet::history(&p)[0].1), (Some("stopped"), 8));
    for t in 1309..1340 { poolnet::start(&mut p, 1, Some(t)).unwrap(); poolnet::stop(&mut p, Some(t)).unwrap(); }
    p = again(&p);
    assert_eq!(poolnet::history(&p).len(), 30);
    p.state["poolnet"]["active"] = json!({"started_at": "malformed"});
    assert!(poolnet::start(&mut p, 1, Some(1400)).is_err() && poolnet::unreadable(&p) && p.state["poolnet"]["active"]["started_at"] == "malformed");
    // The volume: none saved is 30, one in another form is muted and kept.
    assert_eq!((poolnet::volume(&p), poolnet::save_volume(&mut p, 101).is_err(), poolnet::save_volume(&mut p, 0), poolnet::volume(&p)), (30, true, Ok(()), 0));
    p.state["poolnet_audio"] = json!({"level": 42.5});
    assert_eq!((poolnet::volume(&p), no(poolnet::save_volume(&mut p, 5)).as_str()), (0, poolnet::VOLUME_UNREADABLE));
}

/// somnia_smoke.gd, its tasks included
#[test]
fn an_outpost_is_planned_and_its_followups_wait_for_approval() {
    let mut p = Profile::new();
    let first = somnia::layout(&p).unwrap();
    assert_eq!((first.seed.as_str(), first.rooms.len()), ("somnia", 6));
    assert!(["housing", "commons"].iter().all(|k| first.rooms.iter().any(|r| r.kind == *k)));
    assert!([" ", "four\nseven", &"é".repeat(41)].iter().all(|s| somnia::preview(&p, s).is_err()));
    assert!(somnia::preview(&p, " somnia ").unwrap() == (first.clone(), false) && p.section("somnia").is_empty());
    let room = |o: &somnia::Outpost, i: usize| o.rooms[i].id.clone();
    assert!(somnia::assign(&mut p, "June", &room(&first, 0)).is_err() && somnia::assign(&mut p, "you", &room(&first, 0)).is_err() && somnia::assign(&mut p, "kit", "unknown").is_err());
    somnia::assign(&mut p, "kit", &room(&first, 0)).unwrap();
    assert!(somnia::preview(&p, "beta").unwrap().1 && somnia::regenerate(&mut p, "beta", false).is_err());
    assert!(somnia::regenerate(&mut p, "somnia", false).is_ok() && somnia::assignments(&p).contains_key("kit"));
    p = again(&p);
    p.read_only = true;
    assert!(somnia::unassign(&mut p, "kit").is_err() && somnia::regenerate(&mut p, "beta", true).is_err() && somnia::layout(&p) == Some(first.clone()) && somnia::assignments(&p)["kit"] == first.rooms[0].id);
    p.read_only = false;
    let second = somnia::regenerate(&mut p, "beta", true).unwrap();
    assert!(somnia::layout(&p) == Some(second.clone()) && somnia::assignments(&p).is_empty() && somnia::assign(&mut p, "kit", &room(&first, 0)).is_err());
    somnia::assign(&mut p, "moss", &room(&second, 0)).unwrap();
    somnia::unassign(&mut p, "moss").unwrap();
    assert!(somnia::assignments(&p).is_empty() && p.section("workbench").is_empty() && p.section("multiverse").is_empty());
    somnia::assign(&mut p, "kit", &room(&second, 0)).unwrap();
    somnia::assign(&mut p, "june", &room(&second, 1)).unwrap();
    p.set_value("notes", "Fixture", json!("local test words")).unwrap();
    let mut b = Workbench::open(&mut p, true, NOW);
    for (title, recipe, who, note, after) in [("Count note", "note", "June", "Fixture", 0), ("Check fixture afterward", "fixture", "Kit", "", 1), ("Same crew, not collaboration", "fixture", "June", "", 1), ("Unrelated", "fixture", "Kit", "", 0)] { b.add(&mut p, title, recipe, who, note, after, &NONE, NOW).unwrap(); }
    let pending = somnia::collaborations(&p, &b);
    assert!(pending.len() == 1 && pending[0]["complete"] == false && no(b.preview(&p, 2)) == "Waiting for task #1 to complete.");
    for id in [1, 2] { let f = b.preview(&p, id).unwrap().fingerprint; b.run(&mut p, id, &f, NOW).unwrap(); }
    assert_eq!(b.task(1).unwrap()["result"]["words"], 3);
    let mut kept = again(&p);
    let copy = Workbench::open(&mut kept, true, NOW);
    let done = somnia::collaborations(&kept, &copy);
    assert!(done.len() == 1 && done[0]["complete"] == true && done[0]["first_id"] == 1 && done[0]["next_id"] == 2);
    let proof = |p: &Profile, b: &Workbench, id: i64, who: &str| somnia::preview_followup(p, b, id, who, "fixture").map(|v| v["proof"].as_str().unwrap().to_owned());
    let old = proof(&p, &b, 1, "Kit").unwrap();
    assert!(proof(&p, &b, 1, "June").is_err() && proof(&p, &b, 3, "Kit").is_err());
    somnia::assign(&mut p, "kit", &room(&second, 2)).unwrap();
    assert!(somnia::queue_followup(&mut p, &mut b, 1, "Kit", &old, "fixture", NOW).is_err());
    let now = proof(&p, &b, 1, "Kit").unwrap();
    let (tasks, saved) = (b.tasks(), p.saved().map(String::from));
    p.read_only = true;
    assert!(no(somnia::queue_followup(&mut p, &mut b, 1, "Kit", &now, "fixture", NOW)).starts_with("Could not save the task board: ") && b.tasks() == tasks && p.saved() == saved.as_deref());
    p.read_only = false;
    let id = somnia::queue_followup(&mut p, &mut b, 1, "Kit", &now, "fixture", NOW).unwrap();
    assert!(somnia::queue_followup(&mut p, &mut b, 1, "Kit", &now, "fixture", NOW).is_err());
    let row = b.task(id).unwrap();
    assert_eq!((&row["crew"], &row["after"], &row["state"], &row["note"], &row["result"]), (&json!("Kit"), &json!(1), &json!("queued"), &json!(""), &json!({})));
    assert!(b.run(&mut p, id, &now, NOW).is_err(), "the approval of a queue is none for the run");
    let f = b.preview(&p, id).unwrap().fingerprint;
    b.run(&mut p, id, &f, NOW).unwrap();
    assert_eq!(b.task(id).unwrap()["result"]["draft_passed"], true);
    // A sub-agent: a room gives no permission, and one taken back stops what was queued before.
    let custom = crew::create(&mut p, "Kit").unwrap();
    assert!(somnia::assign(&mut p, &seat(0), &room(&second, 3)).is_err());
    somnia::assign(&mut p, &custom, &room(&second, 3)).unwrap();
    assert!(p.state["somnia"]["version"] == 2 && proof(&p, &b, 2, &custom).is_err());
    policy::set_permission(&mut p, &custom, "offline_fixture", true, NOW).unwrap();
    let approved = proof(&p, &b, 2, &custom).unwrap();
    policy::set_permission(&mut p, &custom, "offline_fixture", false, NOW).unwrap();
    assert!(somnia::queue_followup(&mut p, &mut b, 2, &custom, &approved, "fixture", NOW).is_err());
    policy::set_permission(&mut p, &custom, "offline_fixture", true, NOW).unwrap();
    let fresh = proof(&p, &b, 2, &custom).unwrap();
    let id = somnia::queue_followup(&mut p, &mut b, 2, &custom, &fresh, "fixture", NOW).unwrap();
    let f = b.preview(&p, id).unwrap().fingerprint;
    policy::set_permission(&mut p, &custom, "offline_fixture", false, NOW).unwrap();
    assert!(b.run(&mut p, id, &f, NOW).is_err() && b.task(id).unwrap()["state"] == "queued");
    p = again(&p);
    assert!(somnia::assignments(&p)[&custom] == second.rooms[3].id && somnia::assignments(&p).contains_key("kit"));
    somnia::unassign(&mut p, &custom).unwrap();
    p.state["somnia"] = json!({"version": 3});
    assert!(somnia::layout(&p).is_none() && somnia::regenerate(&mut p, "new", false).is_err() && p.state["somnia"]["version"] == 3);
}

/// somnia_life_smoke.py: its driver works out each day from the seed, and between its two outposts all
/// eight kinds of room are met.
#[test]
fn a_made_up_day_passes_only_when_asked() {
    let mut p = Profile::new();
    let first = life::view(&p).unwrap();
    assert!(first["day"] == 0 && first["stock"] == json!({"tea": 3, "oil": 3, "thread": 3}) && first["rooms"] == json!([]) && p.saved().is_none());
    let mut kinds = std::collections::BTreeSet::new();
    let mut quiet = 0;
    for seed in ["glass tide", "night shift"] {
        let plan = somnia::regenerate(&mut p, seed, true).unwrap();
        kinds.extend(plan.rooms.iter().map(|r| r.kind));
        if life::view(&p).unwrap()["elsewhere"] != "" { assert!(life::pass_day(&mut p, "tea").is_err()); life::start_here(&mut p).unwrap(); }
        assert!(life::pass_day(&mut p, "salt").is_err());
        for day in 1..=8 {
            let before = life::view(&p).unwrap();
            life::pass_day(&mut p, "thread").unwrap();
            let after = life::view(&p).unwrap();
            assert!(after["day"] == day && after["gathered"] == "thread" && after["rooms"].as_array().unwrap().len() == 6);
            quiet += after["rooms"].as_array().unwrap().iter().filter(|r| r["quiet"] == true).count();
            for s in ["tea", "oil", "thread"] { let n = after["stock"][s].as_i64().unwrap(); assert!((0..=12).contains(&n) && (n - before["stock"][s].as_i64().unwrap()).abs() <= 7); }
            p = again(&p);
            assert_eq!(life::view(&p).unwrap(), after, "looking again after a restart");
        }
    }
    assert!(kinds.len() == 8 && quiet > 0);
    let kept = p.state["somnia_life"].clone();
    for (key, wrong) in [("version", json!(2)), ("day", json!(1.5)), ("day", json!(0)), ("gathered", json!("salt")), ("quiet", json!(["attic"])), ("stock", json!({"tea": 13, "oil": 1, "thread": 1})), ("more", json!(1))] {
        p.state["somnia_life"] = kept.clone();
        p.state["somnia_life"][key] = wrong;
        assert_eq!((no(life::view(&p)).as_str(), no(life::pass_day(&mut p, "tea")).as_str(), no(life::start_here(&mut p)).as_str()), (life::UNREADABLE, life::UNREADABLE, life::UNREADABLE));
    }
    p.state["somnia_life"] = kept;
    p.state["somnia_life"]["day"] = json!(9999);
    assert_eq!(no(life::pass_day(&mut p, "tea")), "This outpost's story is full.");
}

/// task_board_guard_stage.gd and permission_record_guard_stage.gd: records in another format are shown
/// as nothing and never saved over.
#[test]
fn records_in_another_format_are_left_alone() {
    let mut p = Profile::of(r#"{"version":1,"workbench":{"version":2,"cards":[]},"agent_policy":{"version":2,"switches":{"Moss":[]}}}"#);
    let mut b = Workbench::open(&mut p, true, NOW);
    assert!(b.unreadable && b.tasks().is_empty() && !b.paused());
    let refused = "The saved task board uses a format this build cannot read. Nothing was changed.";
    assert_eq!((no(b.add(&mut p, "Queued by this build", "fixture", "June", "", 0, &NONE, NOW)).as_str(), no(b.pause(&mut p, true, NOW)).as_str()), (refused, refused));
    assert!(policy::unreadable(&p) && policy::rules(&p, "Moss").values().all(|v| v == false) && policy::check(&p, "June", "openai", false).is_err());
    assert_eq!(no(policy::set_permission(&mut p, "Kit", "ollama", true, NOW)), "The saved crew permissions use a format this build cannot read. Nothing was changed.");
    // Two tasks of one number would let an approval run the other.
    let row = |id: i64| json!({"id": id, "title": "A", "recipe": "fixture", "crew": "Kit", "note": "", "after": 0, "state": "queued", "result": {}});
    for (tasks, next, bad) in [(json!([row(1), row(2)]), 3, false), (json!([row(1), row(1)]), 3, true), (json!([row(3)]), 3, true)] {
        let mut p = Profile::of(&gd::stringify(&json!({"version": 1, "workbench": {"next": next, "paused": false, "tasks": tasks, "events": []}}), ""));
        assert_eq!(Workbench::open(&mut p, true, NOW).unreadable, bad);
    }
    let mut p = Profile::new();
    for (who, key) in [("Moss", "claude"), ("June", "openai")] { policy::set_permission(&mut p, who, key, false, NOW).unwrap(); }
    p = again(&p);
    assert!(policy::check(&p, "Moss", "claude", false).is_err() && policy::check(&p, "June", "openai", false).is_err() && policy::check(&p, "Kit", "claude", false).is_ok() && policy::check(&p, "Moss", "ollama", false).is_ok());
    assert_eq!(policy::audit(&p).len(), 2);
    // Where nothing was chosen, LM Studio and Magnitude stay closed.
    assert!(policy::check(&p, "Kit", "lmstudio", false).is_err() && policy::check(&p, "Kit", "magnitude", false).is_err());
}

/// What the engine hashed in fixtures/packaged-upgrade.json and fixtures/saved-work.json.
#[test]
fn hashes_the_engine_wrote_come_out_the_same() {
    let mut p = fixture("packaged-upgrade", "earlier");
    assert_eq!((demo::approval(), gd::text(&p.state["receipt"], "approval")), (gd::text(&p.state["receipt"], "approval").to_owned(), "7d47838e6e0304698f3e37c62e6bb73374cfa338b540c5bfba7b583d4c10bf4d"));
    assert_eq!(demo::run(&demo::approval(), "2026-12-22T22:42:16"), p.state["receipt"]);
    let plan = somnia::layout(&p).unwrap();
    assert_eq!((plan.seed.as_str(), somnia::assignments(&p).len()), ("mint skylight", 2));
    // One day from the start with tea gathered is what that build saved.
    assert_eq!(life::view(&p).unwrap()["day"], 1);
    let saved = p.state["somnia_life"].clone();
    p.state["somnia_life"] = json!({});
    life::pass_day(&mut p, "tea").unwrap();
    assert_eq!(js::stringify(&p.state["somnia_life"]["stock"].as_object().unwrap().iter().map(|(k, v)| json!([k, v])).collect::<Vec<_>>().into()), js::stringify(&json!([["tea", saved["stock"]["tea"]], ["oil", saved["stock"]["oil"]], ["thread", saved["stock"]["thread"]]])));
    let b = Workbench::open(&mut p, true, NOW);
    assert!(!b.unreadable && b.tasks().len() == 9 && b.task(1).unwrap()["result"]["words"] == 3.0);
    assert_eq!((poolnet::history(&p).len(), poolnet::volume(&p), poolnet::desk(&p).unwrap().draft.as_str()), (1, 42, "Quiet room smoke draft"));
    assert_eq!((policy::audit(&p).len(), policy::check(&p, "June", "ollama", false).is_err()), (5, true));
    let them = "crew-ff9ff0bceb20892b1fe12be95cc68672";
    assert_eq!(memory::entries(&p, them)[0]["state"], "changed");

    let mut p = fixture("saved-work", "profile");
    let them = "crew-0123456789abcdef0123456789abcdef";
    assert_eq!(memory::entries(&p, them)[0]["state"], "current");
    assert_eq!(policy::worker_epoch(&p, them), format!("{:032x}", 3));
    assert_eq!(somnia::assignments(&p).len(), 2);
    let b = Workbench::open(&mut p, true, NOW);
    assert_eq!(somnia::collaborations(&p, &b).len(), 1);
}

/// transit_restart_stage.gd and worker_stage_smoke.gd: a reference belongs to one identity and one text.
#[test]
fn a_memory_is_a_reference_to_a_reviewed_note() {
    let mut p = Profile::new();
    p.set_value("notes", "Decision", json!("Use the small lamp.")).unwrap();
    let (body, proof) = memory::preview(&p, "Moss", "Decision", "Decision").unwrap();
    assert_eq!(body, "Use the small lamp.");
    memory::remember(&mut p, "Moss", "Decision", "Decision", &proof, NOW).unwrap();
    let mut b = Workbench::open(&mut p, true, NOW);
    let reference = json!({"kind": "Decision", "proof": proof});
    assert!(b.add(&mut p, "Review", "model", "June", "Decision", 0, &reference, NOW).is_err(), "another's memory");
    let id = b.add(&mut p, "Review", "model", "Moss", "Decision", 0, &reference, NOW).unwrap();
    let ready = b.preview(&p, id).unwrap();
    assert_eq!(no(b.run(&mut p, id, &ready.fingerprint, NOW)), "Use the provider approval screen for a model task.");
    p.set_value("notes", "Decision", json!("Use the large lamp.")).unwrap();
    assert!(b.preview(&p, id).is_err() && b.start_model(&mut p, id, &ready.fingerprint, NOW).is_err() && memory::entries(&p, "Moss")[0]["state"] == "changed");
    p.set_value("notes", "Decision", json!("Use the small lamp.")).unwrap();
    b.start_model(&mut p, id, &ready.fingerprint, NOW).unwrap();
    // A request that was cut off is a failed task, not one to send again.
    p = again(&p);
    let b = Workbench::open(&mut p, true, NOW);
    assert_eq!((&b.task(id).unwrap()["state"], &b.task(id).unwrap()["result"]["error"]), (&json!("failed"), &json!("Interrupted by app close. No automatic retry.")));
    assert!(memory::forget(&mut p, "Moss", "Decision", "Decision", "other").is_err());
    memory::forget(&mut p, "Moss", "Decision", "Decision", &proof).unwrap();
    p.state["crew_memory"]["Kit"] = json!({"rows": []});
    let (_, proof) = memory::preview(&p, "Kit", "Decision", "Reference").unwrap();
    assert_eq!(no(memory::remember(&mut p, "Kit", "Decision", "Reference", &proof, NOW)), memory::UNREADABLE);
}

/// recovery_restore_stage.gd, the inspection only
#[test]
fn a_recovery_copy_is_told_from_another_file() {
    let dir = std::env::temp_dir().join(format!("liminal-worlds-{}", liminal_base::ids::uuid()));
    std::fs::create_dir(&dir).unwrap();
    let file = dir.join("profile.json");
    let mut p = Profile::new();
    let mut b = Workbench::open(&mut p, true, NOW);
    b.add(&mut p, "Wait", "fixture", "Kit", "", 0, &NONE, NOW).unwrap();
    std::fs::write(&file, p.saved().unwrap()).unwrap();
    assert_eq!(no(recovery_check::inspect(&file)), "This is not a paused recovery copy without a saved worker approval.");
    let copy = again(&p).recovery_copy().unwrap();
    std::fs::write(&file, &copy).unwrap();
    assert_eq!(recovery_check::inspect(&file).unwrap(), json!({"version": 1, "ok": true, "notes": 0, "tasks": 1, "queued": 1, "interrupted_on_reopen": 0}));
    assert_eq!(std::fs::read_to_string(&file).unwrap(), copy);
    std::fs::write(&file, copy.replace("\"recipe\":\"fixture\"", "\"recipe\":\"shell\"")).unwrap();
    assert_eq!(no(recovery_check::inspect(&file)), "The recovery copy's Workbench records could not be read.");
    assert!(recovery_check::inspect(&dir).is_err() && recovery_check::inspect(std::path::Path::new("profile.json")).is_err());
    std::fs::remove_dir_all(&dir).unwrap();
}

struct Office { p: Profile, b: Workbench }
impl Office {
    fn new() -> Self { let mut p = Profile::new(); let b = Workbench::open(&mut p, true, NOW); Self { p, b } }
    fn add(&mut self, title: &str, recipe: &str, who: &str, after: i64) -> i64 { self.b.add(&mut self.p, title, recipe, who, "", after, &NONE, NOW).unwrap() }
    fn done(&mut self, title: &str, who: &str, after: i64) -> i64 { let id = self.add(title, "fixture", who, after); let f = self.b.preview(&self.p, id).unwrap().fingerprint; self.b.run(&mut self.p, id, &f, NOW).unwrap() }
    fn answer(&mut self, who: &str, reply: Value) -> i64 { let id = self.add("TITLE_MARKER model", "local_model", who, 0); let f = self.b.preview(&self.p, id).unwrap().fingerprint; self.b.start_model(&mut self.p, id, &f, NOW).unwrap(); self.b.finish_model(&mut self.p, id, reply, NOW).unwrap() }
    fn allow(&mut self, who: &str, keys: &[&str]) { for k in keys { policy::set_permission(&mut self.p, who, k, true, NOW).unwrap(); } }
    fn send(&mut self, id: i64) -> liminal_base::Res<()> { let proof = floor::preview_handoff(&self.p, &self.b, "engineering", "research", id)?.proof; floor::create_handoff(&mut self.p, &self.b, "engineering", "research", id, &proof) }
    fn receive(&mut self, id: i64) { let r = floor::handoffs(&self.p, &self.b, "research").into_iter().find(|r| r["id"] == id).unwrap(); floor::receive_handoff(&mut self.p, &self.b, "research", id, r["revision"].as_str().unwrap(), NOW).unwrap(); }
    fn lead(&mut self, who: &str, to: &str) { let rev = crew::members(&self.p).iter().find(|m| m["id"] == who).unwrap()["revision"].as_str().unwrap().to_owned(); crew::change_lead(&mut self.p, who, &rev, to).unwrap(); }
}
fn str<'a>(v: &'a Value, k: &str) -> &'a str { v[k].as_str().unwrap() }
fn ids(rows: &Value) -> Vec<i64> { rows.as_array().unwrap().iter().map(|r| r["id"].as_i64().unwrap()).collect() }

/// typed_expenses_smoke.gd
#[test]
fn a_typed_cost_is_exact_and_never_measured() {
    let day = "2026-12-30";
    let mut o = Office::new();
    let p = &mut o.p;
    for (date, amount, currency, note, part) in [("2026-02-29", "1", "USD", "", "date"), ("2025-2-1", "1", "USD", "", "date"), ("1999-12-31", "1", "USD", "", "date"), ("2026-12-31", "1", "USD", "", "not come yet"), ("2026-01-01", "", "USD", "", "amount"), ("2026-01-01", "0", "USD", "", "amount"), ("2026-01-01", "0.0000", "USD", "", "amount"), ("2026-01-01", "-1", "USD", "", "amount"),
        ("2026-01-01", "12,50", "USD", "", "amount"), ("2026-01-01", "1e3", "USD", "", "amount"), ("2026-01-01", "1.23456", "USD", "", "amount"), ("2026-01-01", "12345678", "USD", "", "amount"), ("2026-01-01", ".5", "USD", "", "amount"), ("2026-01-01", "5.", "USD", "", "amount"), ("2026-01-01", "١٢", "USD", "", "amount"), ("2026-01-01", "$5", "USD", "", "amount"),
        ("2026-01-01", "1", "US", "", "currency"), ("2026-01-01", "1", "U5D", "", "currency"), ("2026-01-01", "1", "€", "", "currency"), ("2026-01-01", "1", "uß", "", "currency"), ("2026-01-01", "1", "USD", "hid\u{200b}den", "note"), ("2026-01-01", "1", "USD", &"n".repeat(81), "note"), ("2026-01-01", "1", "USD", "two\nlines", "note")] {
        let why = no(costs::add(p, date, amount, currency, "ollama", "", note, day)).to_lowercase();
        assert!(why.contains(part), "{date} {amount} {currency}: {why}");
    }
    for (from, dept) in [("gemini", "research"), ("claude", "sales"), ("", "")] { assert!(costs::add(p, "2026-01-01", "1", "USD", from, dept, "", day).is_err()); }
    assert!(p.saved().is_none() && costs::totals(p).is_none());
    for (date, amount, currency, from, dept, note) in [("2026-02-28", "12.50", "usd", "claude", "research", "February invoice"), ("2026-03-01", "0.1", "USD", "openai", "", ""), ("2024-02-29", " 0.2 ", "USD", "openai", "engineering", ""), ("2026-03-01", "0007.0305", "EUR", "other", "operations", "Desk lamp · Lampe für nachts"), ("2026-03-01", "9999999", "JPY", "ollama", "creative", "")] { costs::add(p, date, amount, currency, from, dept, note, day).unwrap(); }
    assert_eq!(costs::rows(p).iter().map(|r| str(r, "amount").to_owned()).collect::<Vec<_>>(), ["9999999", "7.0305", "0.10", "12.50", "0.20"]);
    let want = json!({"entries": 5, "first_date": "2024-02-29", "last_date": "2026-03-01", "totals": {"JPY": "9999999", "EUR": "7.0305", "USD": "12.80"},
        "by_month": {"2026-03": {"JPY": "9999999", "EUR": "7.0305", "USD": "0.10"}, "2026-02": {"USD": "12.50"}, "2024-02": {"USD": "0.20"}},
        "by_source": {"ollama": {"JPY": "9999999"}, "other": {"EUR": "7.0305"}, "openai": {"USD": "0.30"}, "claude": {"USD": "12.50"}},
        "by_department": {"creative": {"JPY": "9999999"}, "operations": {"EUR": "7.0305"}, "none": {"USD": "0.10"}, "research": {"USD": "12.50"}, "engineering": {"USD": "0.20"}}, "coverage": costs::COVERAGE});
    assert_eq!(costs::totals(p).unwrap(), want);
    let report = floor::operations_report(p, &o.b).unwrap();
    assert!(report["typed_expenses"] == want && str(&report, "expenses").starts_with("unavailable") && !report.to_string().contains("Lampe"));
    let text = exact::json(&report, "  ");
    assert_eq!(floor::reviewed_report(p, &o.b, &text).unwrap(), text);
    let mut kept = again(p);
    assert!(costs::rows(&kept) == costs::rows(p) && !costs::unreadable(&kept));
    costs::add(p, "2026-03-02", "1", "USD", "other", "", "Late", day).unwrap();
    assert_eq!(no(floor::reviewed_report(p, &o.b, &text)), "The records changed. Review a fresh report.");
    let late = costs::rows(p)[0].clone();
    costs::remove(p, &late).unwrap();
    assert!(costs::remove(p, &late).is_err());
    costs::add(p, "2026-03-02", "1", "USD", "other", "", "", day).unwrap();
    assert_eq!(costs::rows(p)[0]["id"], 7, "a number is never given out again");
    // Saved in another form: nothing is saved over it and no report is made from it.
    let good = kept.state["expenses"].clone();
    let broken = |f: &dyn Fn(&mut Value)| { let mut d = good.clone(); f(&mut d); d };
    for bad in [broken(&|d| d["more"] = json!(1)), broken(&|d| d["next"] = json!(5)), broken(&|d| d["next"] = json!("9")), broken(&|d| d["next"] = json!(99.5)), broken(&|d| d["rows"] = json!({})), broken(&|d| d["rows"][0]["id"] = d["rows"][1]["id"].clone()), broken(&|d| d["rows"][0]["amount"] = json!(12.5)), broken(&|d| d["rows"][0]["amount"] = json!("12.5")),
        broken(&|d| d["rows"][0]["currency"] = json!("usd")), broken(&|d| d["rows"][0]["source"] = json!("gemini")), broken(&|d| d["rows"][0]["date"] = json!("2026-02-30")), broken(&|d| d["rows"][0]["tax"] = json!("1")), broken(&|d| d["rows"][0]["note"] = json!("a\u{202e}b")), broken(&|d| d["rows"][0] = json!("x")), json!(["a list"]), json!(5)] {
        kept.state["expenses"] = bad.clone();
        assert!(costs::unreadable(&kept) && costs::add(&mut kept, "2026-01-01", "1", "USD", "other", "", "", day).is_err() && costs::remove(&mut kept, &json!({})).is_err() && kept.state["expenses"] == bad, "{bad}");
        assert!(no(floor::operations_report(&kept, &o.b)).contains("saved expenses"));
    }
    kept.state["expenses"] = good.clone();
    kept.state["expenses"]["next"] = json!(9007199254740991_i64);
    assert!(no(costs::add(&mut kept, "2026-01-01", "1", "USD", "other", "", "", day)).contains("no more numbers"));
    kept.state["expenses"] = good;
    while costs::rows(&kept).len() < costs::LIMIT { costs::add(&mut kept, "2025-01-01", "1", "USD", "other", "", "", day).unwrap(); }
    assert!(no(costs::add(&mut kept, "2025-01-01", "1", "USD", "other", "", "", day)).contains("full"));
    kept.read_only = true;
    assert_eq!(no(costs::remove(&mut kept, &NONE)), "This instance is read-only.");
}

/// clear_handoffs_smoke.gd
#[test]
fn received_handoffs_leave_the_ledger_with_a_copy() {
    let mut o = Office::new();
    policy::set_permission(&mut o.p, "Moss", "offline_fixture", false, NOW).unwrap();
    let mut sent = vec![];
    for title in ["Open one", "Followed one", "Unlinked one", "Gone one", "abc\u{202e}def", "Waiting one"] {
        let id = o.done(title, "Kit", 0);
        assert_eq!(no(o.send(id)), "Only a linked, completed task can be handed off.");
        floor::link_task(&mut o.p, &o.b, "engineering", id).unwrap();
        o.send(id).unwrap();
        sent.push(id);
    }
    assert_eq!(floor::review_clearing(&o.p, &o.b).unwrap()["handoffs"], json!([]));
    for id in &sent[..5] { o.receive(*id); }
    let (title, proof) = floor::preview_followup(&o.p, &o.b, "research", sent[1], "June").unwrap();
    assert_eq!(title, format!("Arcade follow-up for #{}", sent[1]));
    let follow = floor::queue_followup(&mut o.p, &mut o.b, "research", sent[1], "June", &proof, NOW).unwrap();
    assert!(o.p.state["afterhours"]["handoffs"][&sent[1].to_string()]["followup"] == follow && floor::queue_followup(&mut o.p, &mut o.b, "research", sent[1], "June", &proof, NOW).is_err());
    floor::unlink_task(&mut o.p, &o.b, "engineering", sent[2]).unwrap();
    let proof = str(&clearing::review(&o.p, &o.b).unwrap(), "proof").to_owned();
    clearing::confirm(&mut o.p, &mut o.b, &[sent[3]], &proof, NOW).unwrap();
    while floor::review_clearing(&o.p, &o.b).unwrap()["held"] != 48 { let id = o.done("Filler", "Kit", 0); floor::link_task(&mut o.p, &o.b, "engineering", id).unwrap(); o.send(id).unwrap(); }
    let extra = o.done("One more", "Kit", 0);
    floor::link_task(&mut o.p, &o.b, "engineering", extra).unwrap();
    assert_eq!(no(o.send(extra)), "The handoff ledger is full: 48 handoffs. Withdraw one that is waiting, or clear acknowledged ones off it first.");
    let review = floor::review_clearing(&o.p, &o.b).unwrap();
    assert_eq!(ids(&review["handoffs"]), sent[..5]);
    let none = "No follow-up was queued for it, and none can be afterwards unless its task is handed off again.";
    let still = "Its task is still on the board and can be handed off again afterwards.";
    assert_eq!(review["handoffs"].as_array().unwrap().iter().map(|r| r["notes"].clone()).collect::<Vec<_>>(), [json!([none, still]), json!([still]), json!([none, still]), json!([]), json!([none, still])]);
    let proof = str(&review, "proof").to_owned();
    let before = o.p.state.clone();
    for wrong in [vec![], vec![sent[5]], vec![sent[0], sent[5]], vec![extra], vec![9999]] { assert_eq!(no(floor::clear_handoffs(&mut o.p, &o.b, &wrong, &proof)), "Choose at least one of the listed handoffs."); }
    assert!(no(floor::clear_handoffs(&mut o.p, &o.b, &[sent[0]], "")).starts_with("The records changed."));
    assert_eq!(o.p.state, before);
    let copy = js::parse(&floor::clear_handoffs(&mut o.p, &o.b, &[sent[0], sent[1], sent[3]], &proof).unwrap()).unwrap();
    assert_eq!(copy["handoffs"].as_array().unwrap().iter().map(|r| r["task"].as_f64().unwrap() as i64).collect::<Vec<_>>(), [sent[0], sent[1], sent[3]]);
    let mut want = before["afterhours"].clone();
    for id in [sent[0], sent[1], sent[3]] { want["handoffs"].as_object_mut().unwrap().shift_remove(&id.to_string()); }
    assert!(o.p.state["afterhours"] == want && !floor::unreadable(&o.p));
    floor::withdraw_handoff(&mut o.p, "engineering", sent[5]).unwrap();
    assert!(floor::withdraw_handoff(&mut o.p, "engineering", sent[4]).is_err(), "a received one stays");
    // After a restart the same handoffs are still current: counts come back as decimals.
    let p = &mut again(&o.p);
    let b = Workbench::open(p, true, NOW);
    assert!(floor::handoffs(p, &b, "engineering").iter().filter(|r| r["id"] != sent[2] && b.task(r["id"].as_i64().unwrap()).is_some()).all(|r| r["current"] == true));
}

/// clear_finished_smoke.gd
#[test]
fn finished_tasks_leave_the_board_with_a_copy() {
    let mut o = Office::new();
    let wren = crew::hire(&mut o.p, "wren", "June").unwrap();
    o.allow(&wren, &["offline_fixture", "local_model"]);
    let plain = o.done("Plain one", "June", 0);
    let needed = o.done("Needed one", "Kit", 0);
    let waiting = o.add("Waiting one", "fixture", "Moss", needed);
    let answered = o.answer(&wren, json!({"answer": "The whole answer.", "provider": "ollama", "model": "made-up", "usage": {"input": 100, "output": 10}}));
    let failed = o.answer(&wren, json!({"error": "No answer."}));
    let off = o.add("Called off", "fixture", "Moss", 0);
    o.b.cancel(&mut o.p, off, NOW).unwrap();
    let later = o.done("Later one", "June", plain);
    let mut sent = vec![];
    for title in ["Sent one", "Received one", "Followed one"] { let id = o.done(title, "Kit", 0); floor::link_task(&mut o.p, &o.b, "engineering", id).unwrap(); o.send(id).unwrap(); sent.push(id); }
    for id in &sent[1..] { o.receive(*id); }
    let (_, proof) = floor::preview_followup(&o.p, &o.b, "research", sent[2], "June").unwrap();
    let follow = floor::queue_followup(&mut o.p, &mut o.b, "research", sent[2], "June", &proof, NOW).unwrap();
    let asked = o.add("Asked now", "local_model", &wren, 0);
    let f = o.b.preview(&o.p, asked).unwrap().fingerprint;
    o.b.start_model(&mut o.p, asked, &f, NOW).unwrap();
    let named = o.done(somnia::FOLLOWUP_TITLE, "June", plain);
    while o.b.tasks().len() < 64 { let id = o.add("Filler", "fixture", "Moss", 0); o.b.cancel(&mut o.p, id, NOW).unwrap(); }
    assert_eq!(no(o.b.add(&mut o.p, "One more", "fixture", "June", "", 0, &NONE, NOW)), "The board is full: 64 tasks. Clear finished tasks off it first.");
    let review = clearing::review(&o.p, &o.b).unwrap();
    let row = |id: i64| review["tasks"].as_array().unwrap().iter().find(|r| r["id"] == id).unwrap_or(&NONE);
    assert_eq!((str(row(needed), "stays"), str(row(sent[0]), "stays"), str(row(sent[2]), "stays"), str(row(plain), "stays")), (format!("Task #{waiting} waits for it.").as_str(), "Its department handoff is not acknowledged yet.", format!("Task #{follow} waits for it.").as_str(), ""));
    assert_eq!((&row(sent[1])["notes"], &row(named)["notes"], row(waiting), row(asked)), (&json!(["Its department link goes too.", "No follow-up can be prepared for its department handoff afterwards."]), &json!([format!("SOMNIA can offer another follow-up to task #{plain} afterwards, if that one stays.")]), &NONE, &NONE));
    let proof = str(&review, "proof").to_owned();
    for wrong in [vec![], vec![needed], vec![waiting], vec![sent[0]], vec![plain, follow], vec![asked], vec![9999]] { assert_eq!(no(clearing::confirm(&mut o.p, &mut o.b, &wrong, &proof, NOW)), "Choose at least one of the listed tasks."); }
    let before = o.b.tasks();
    let logged = o.b.board["events"].as_array().unwrap().len();
    let picks = [plain, answered, failed, off, sent[1]];
    let copy = js::parse(&clearing::confirm(&mut o.p, &mut o.b, &picks, &proof, NOW).unwrap()).unwrap();
    let number = |t: &Value| t["id"].as_f64().unwrap() as i64;
    assert_eq!(o.b.tasks(), before.iter().filter(|t| !picks.contains(&number(t))).cloned().collect::<Vec<_>>());
    let events = o.b.board["events"].as_array().unwrap();
    assert_eq!((events.len(), str(&events[logged], "action")), (logged + 1, "5 finished tasks cleared"));
    assert_eq!((copy["tasks"].as_array().unwrap().len(), str(&copy["tasks"][1], "owner"), copy["tasks"][1]["activity"].as_array().unwrap().iter().map(|a| str(a, "action")).collect::<Vec<_>>()), (5, "wren", vec!["queued", "model dispatch started", "done"]));
    assert_eq!((&o.p.state["afterhours"]["links"], o.p.state["afterhours"]["handoffs"].as_object().unwrap().len()), (&json!([sent[0], sent[2], follow]), 3));
    assert_eq!(o.add("One more", "fixture", "June", 0), 65);
    assert_eq!(no(clearing::confirm(&mut o.p, &mut o.b, &[later], &proof, NOW)), "The board changed. Review the finished tasks again.");
    o.p.state["afterhours"] = json!({"links": "none"});
    assert_eq!(no(clearing::review(&o.p, &o.b)), "The department ledger could not be read, so nothing can be cleared.");
}

/// hand_down_smoke.gd
#[test]
fn a_task_is_handed_down_one_step_and_needs_a_new_approval() {
    let mut o = Office::new();
    let [wren, sorrel, finch, linnet] = ["wren", "sorrel", "finch", "linnet"].map(|n| crew::hire(&mut o.p, n, "June").unwrap());
    o.lead(&sorrel, &wren);
    for id in [&wren, &sorrel] { o.allow(id, &["offline_fixture"]); }
    let id = o.add("Sample", "fixture", "June", 0);
    assert!(hand_down::has_team(&o.p, "June") && !hand_down::has_team(&o.p, "Kit"));
    let r = hand_down::review(&o.p, &o.b, id).unwrap();
    assert_eq!(r["team"], json!([{"id": wren, "reason": ""}, {"id": finch, "reason": "is not allowed this kind of task in Crew Permissions"}, {"id": linnet, "reason": "is not allowed this kind of task in Crew Permissions"}]));
    let old = o.b.preview(&o.p, id).unwrap().fingerprint;
    let proof = str(&r, "proof").to_owned();
    for wrong in ["", "June", &sorrel, &finch, "Kit"] { assert!(hand_down::confirm(&mut o.p, &mut o.b, id, wrong, &proof, NOW).is_err()); }
    assert!(hand_down::confirm(&mut o.p, &mut o.b, id, &wren, "", NOW).is_err());
    hand_down::confirm(&mut o.p, &mut o.b, id, &wren, &proof, NOW).unwrap();
    assert!(o.b.run(&mut o.p, id, &old, NOW).is_err() && o.b.task(id).unwrap()["handed"] == json!(["June"]));
    let proof = str(&hand_down::review(&o.p, &o.b, id).unwrap(), "proof").to_owned();
    hand_down::confirm(&mut o.p, &mut o.b, id, &sorrel, &proof, NOW).unwrap();
    let mut kept = again(&o.p);
    let copy = Workbench::open(&mut kept, true, NOW);
    assert!(!copy.unreadable && copy.task(id).unwrap()["handed"] == json!(["June", wren]) && copy.task(id).unwrap()["crew"] == sorrel);
    // What a review rests on: the permission, the team and the task.
    let kept = o.add("Kept", "fixture", "June", 0);
    let review = |o: &Office| str(&hand_down::review(&o.p, &o.b, kept).unwrap(), "proof").to_owned();
    let proof = review(&o);
    o.allow(&linnet, &["offline_fixture"]);
    assert_eq!(no(hand_down::confirm(&mut o.p, &mut o.b, kept, &wren, &proof, NOW)), "The task or the team changed. Review it again.");
    let proof = review(&o);
    o.lead(&linnet, "Kit");
    assert!(hand_down::confirm(&mut o.p, &mut o.b, kept, &wren, &proof, NOW).is_err());
    o.p.set_value("worker_handoff", "", json!({"id": kept})).unwrap();
    assert!(no(hand_down::review(&o.p, &o.b, kept)).contains("Revoke"));
    o.p.set_value("worker_handoff", "", json!({})).unwrap();
    // A task linked to a department stays in it.
    let proof = review(&o);
    floor::link_task(&mut o.p, &o.b, "research", kept).unwrap();
    assert!(hand_down::confirm(&mut o.p, &mut o.b, kept, &wren, &proof, NOW).is_err());
    assert_eq!(hand_down::review(&o.p, &o.b, kept).unwrap()["team"][0]["reason"], "does not work in the department this task is linked to");
    floor::assign(&mut o.p, &wren, "research").unwrap();
    let proof = review(&o);
    hand_down::confirm(&mut o.p, &mut o.b, kept, &wren, &proof, NOW).unwrap();
    assert_eq!(floor::tasks(&o.p, &o.b, "research").len(), 1);
    for section in ["crew_teams", "afterhours", "agent_policy"] {
        let good = o.p.state[section].clone();
        o.p.state[section] = json!({"version": 2});
        assert!(no(hand_down::review(&o.p, &o.b, kept)).contains("could not be read"), "{section}");
        o.p.state[section] = good;
    }
}

/// team_report_smoke.gd
#[test]
fn a_team_report_counts_every_task_once() {
    let mut o = Office::new();
    let [wren, sorrel, finch] = ["wren", "sorrel", "finch"].map(|n| crew::hire(&mut o.p, n, "June").unwrap());
    let [linnet, robin] = ["linnet", "robin"].map(|n| crew::hire(&mut o.p, n, "Kit").unwrap());
    let rowan = crew::create(&mut o.p, "rowan").unwrap();
    o.lead(&sorrel, &wren);
    o.lead(&finch, &sorrel);
    for id in [&wren, &sorrel, &finch, &linnet, &robin, &rowan] { o.allow(id, &["offline_fixture", "local_model"]); }
    let pass = |o: &mut Office, id: i64, to: &str| { let proof = str(&hand_down::review(&o.p, &o.b, id).unwrap(), "proof").to_owned(); hand_down::confirm(&mut o.p, &mut o.b, id, to, &proof, NOW).unwrap(); };
    o.done("TITLE_MARKER done", "June", 0);
    let passed = o.add("TITLE_MARKER passed", "fixture", "June", 0);
    pass(&mut o, passed, &wren);
    let reply = |i: i64, t: i64| json!({"answer": "ANSWER_MARKER", "provider": "ollama", "model": "MODEL_MARKER", "usage": {"input": i, "output": t}});
    o.answer(&wren, reply(100, 10));
    o.answer(&sorrel, json!({"answer": "ANSWER_MARKER", "provider": "ollama", "model": "MODEL_MARKER"}));
    o.answer(&sorrel, json!({"error": "No answer.", "usage": {"input": 7000, "output": 700}}));
    o.answer(&finch, reply(30, 3));
    let off = o.add("TITLE_MARKER off", "fixture", "Moss", 0);
    o.b.cancel(&mut o.p, off, NOW).unwrap();
    o.done("TITLE_MARKER done", &rowan, 0);
    o.done("TITLE_MARKER done", &linnet, 0);
    let twice = o.add("TITLE_MARKER twice", "fixture", "June", 0);
    pass(&mut o, twice, &wren);
    pass(&mut o, twice, &sorrel);
    let work = |tasks: Value, handed: i64, model: [i64; 4]| {
        let mut t = json!({"queued": 0, "running": 0, "done": 0, "failed": 0, "cancelled": 0});
        for (k, v) in tasks.as_object().unwrap() { t[k] = v.clone(); }
        json!({"tasks": t, "handed_to_others": handed, "completed_model_tasks": {"completed": model[0], "with_usage": model[1], "without_usage": model[0] - model[1], "providers": if model[1] > 0 { json!({"ollama": {"tasks": model[1], "input": model[2], "output": model[3]}}) } else { json!({}) }}})
    };
    let name = |n: &str, id: &str| format!("{n} · {}", &id[29..]);
    let june = work(json!({"done": 1}), 2, [0; 4]);
    let w = work(json!({"queued": 1, "done": 1}), 1, [1, 1, 100, 10]);
    let s = work(json!({"queued": 1, "done": 1, "failed": 1}), 0, [1, 0, 0, 0]);
    let f = work(json!({"done": 1}), 0, [1, 1, 30, 3]);
    let r = team_report::report(&o.p, &o.b).unwrap();
    assert_eq!(r["teams"][0], json!({"lead": "June", "reports_to": "", "lead_work": june, "members": [{"name": name("wren", &wren), "work": w}], "people": 4, "whole_team": work(json!({"queued": 2, "done": 4, "failed": 1}), 0, [3, 2, 130, 13])}));
    assert_eq!(r["teams"][3], json!({"lead": name("wren", &wren), "reports_to": "June", "lead_work": w, "members": [{"name": name("sorrel", &sorrel), "work": s}], "people": 3, "whole_team": work(json!({"queued": 2, "done": 3, "failed": 1}), 0, [3, 2, 130, 13])}));
    assert_eq!(r["teams"][4], json!({"lead": name("sorrel", &sorrel), "reports_to": name("wren", &wren), "lead_work": s, "members": [{"name": name("finch", &finch), "work": f}], "people": 2, "whole_team": work(json!({"queued": 1, "done": 2, "failed": 1}), 0, [2, 1, 30, 3])}));
    assert_eq!((r["teams"].as_array().unwrap().len(), &r["in_no_team"]), (5, &work(json!({"done": 1}), 0, [0; 4])));
    let sum: i64 = [&r["teams"][0]["whole_team"], &r["teams"][1]["whole_team"], &r["teams"][2]["whole_team"], &r["in_no_team"]].iter().flat_map(|t| t["tasks"].as_object().unwrap().values()).map(|n| n.as_i64().unwrap()).sum();
    assert_eq!(sum as usize, o.b.tasks().len());
    let text = exact::json(&r, "  ");
    assert!(!text.contains("MARKER") && !text.contains(&wren) && team_report::reviewed(&o.p, &o.b, &text).unwrap() == text);
    o.add("TITLE_MARKER late", "fixture", "Kit", 0);
    assert_eq!(no(team_report::reviewed(&o.p, &o.b, &text)), "The records changed. Review a fresh report.");
    o.p.state["crew_teams"] = json!({"version": 2});
    assert_eq!(no(team_report::report(&o.p, &o.b)), "The saved teams could not be read, so no report can be made from them.");
}

/// usage_record_guard_stage.gd, and the seven dates that are kept
#[test]
fn requests_are_counted_before_they_start() {
    let mut p = Profile::new();
    usage::set_limit(&mut p, "claude", 0).unwrap();
    usage::set_limit(&mut p, "openai", 3).unwrap();
    assert_eq!((usage::limit(&p, "ollama"), usage::limit(&p, "claude"), usage::limit(&p, "openai"), usage::limit(&p, "gemini")), (50, 0, 3, 0));
    let day = "2026-12-30";
    let reached = "This provider’s daily request limit has been reached (UTC).";
    for _ in 0..3 { usage::reserve(&mut p, "openai", day).unwrap(); }
    assert_eq!((no(usage::reserve(&mut p, "openai", day)).as_str(), no(usage::reserve(&mut p, "claude", day)).as_str()), (reached, reached));
    usage::report(&mut p, "openai", day, &json!({"input": 12, "output": 3})).unwrap();
    usage::report(&mut p, "openai", day, &json!({})).unwrap();
    p = again(&p);
    assert_eq!(usage::snapshot(&p, day)["providers"]["openai"], json!({"attempts": 3, "reported": 1, "input": 12, "output": 3, "limit": 3}));
    for d in 23..30 { usage::reserve(&mut p, "ollama", &format!("2026-12-{d}")).unwrap(); }
    let days = usage::retained_report(&p)["days"].as_array().unwrap().iter().map(|d| str(d, "utc_day").to_owned()).collect::<Vec<_>>();
    assert_eq!((days.len(), days[0].as_str(), days[6].as_str(), usage::whole(&p)), (7, "2026-12-24", day, true));
    assert_eq!(no(usage::reserve(&mut p, "ollama", "2026-01-01")), "The system date is behind the retained usage ledger. Correct the device clock first.");
    for day in ["2024-02-29", "2000-02-29"] { assert!(usage::calendar_day(day)); }
    for day in ["2026-02-29", "1900-02-29", "2026-13-01", "2026-04-31", "2026-4-01", "0000-01-01", "２026-01-01"] { assert!(!usage::calendar_day(day), "{day}"); }
    let mut p = Profile::of(r#"{"version":1,"model_usage":{"version":2,"limits":{"claude":0}}}"#);
    assert_eq!((usage::unreadable(&p), usage::whole(&p), usage::limit(&p, "ollama")), (true, false, 0));
    assert_eq!((no(usage::reserve(&mut p, "openai", day)).as_str(), no(usage::set_limit(&mut p, "ollama", 5)).as_str()), (usage::UNREADABLE, usage::UNREADABLE));
}

/// transit_restart_stage.gd, the desk and the plan
#[test]
fn a_carriage_desk_keeps_a_page_and_a_way() {
    let mut o = Office::new();
    let [who, namesake] = ["Snow", "Snow"].map(|n| crew::create(&mut o.p, n).unwrap());
    o.allow(&who, &["offline_fixture"]);
    o.add("First", "fixture", "June", 0);
    o.add("Theirs", "fixture", &who, 0);
    let mut t = Multiverse::new(&o.p);
    let plan = desk::preview_plan(&o.p, &t, &who, "somnia").unwrap();
    assert_eq!(plan.route, ["mall", "eternal-transit", "somnia"]);
    desk::save_plan(&mut o.p, &t, &who, "somnia", &plan.proof).unwrap();
    assert!(desk::save_plan(&mut o.p, &t, &who, "abyssal", &plan.proof).is_err() && desk::preview_plan(&o.p, &t, &who, "nowhere").is_err());
    let rev = desk::desk(&o.p, &who).unwrap().revision;
    desk::save(&mut o.p, &t, &o.b, &who, "Research desk", "Last train manifest", 2, &rev).unwrap();
    assert!(desk::save(&mut o.p, &t, &o.b, &who, "Research desk", "", 0, &rev).is_err(), "somebody else saved in between");
    let rev = desk::desk(&o.p, "kit").unwrap().revision;
    assert!(desk::save(&mut o.p, &t, &o.b, "kit", "Quiet cabin", "", 2, &rev).is_err() && desk::save(&mut o.p, &t, &o.b, "kit", "Quiet cabin", &"é".repeat(601), 0, &rev).is_err());
    o.p = again(&o.p);
    assert!(desk::destination(&o.p, &t, &who) == "somnia" && desk::destination(&o.p, &t, &namesake).is_empty() && !desk::accessible(&o.p, &t, &who));
    let d = desk::desk(&o.p, &who).unwrap();
    assert_eq!((d.notes.as_str(), d.mode.as_str(), d.task), ("Last train manifest", "Research desk", 2));
    assert!(desk::task_for(&o.p, &o.b, &who, 2).unwrap()["state"] == "queued" && desk::task_for(&o.p, &o.b, "kit", 2).is_none() && desk::task_for(&o.p, &o.b, "you", 2).is_some());
    t.board(&mut o.p, &who, "eternal-transit", 1000.0, None).unwrap();
    assert!(desk::accessible(&o.p, &t, &who) && desk::preview_plan(&o.p, &t, &who, "somnia").unwrap().riding);
    for bad in [json!(7), json!({"mode": "Attic"}), json!({"notes": "é".repeat(601)}), json!({"task": 1.5}), json!({"destination": 1}), json!({"more": 1})] { o.p.state["rail_desks"]["june"] = bad; assert!(desk::unreadable(&o.p, "june")); }
}

/// The handoffs of both saved profiles name the hash of a task that the engine wrote.
#[test]
fn handoffs_the_engine_wrote_are_still_current() {
    let mut p = fixture("packaged-upgrade", "earlier");
    let b = Workbench::open(&mut p, true, NOW);
    assert!(!floor::unreadable(&p) && usage::whole(&p));
    let rows = floor::handoffs(&p, &b, "engineering");
    assert_eq!((rows.len(), rows.iter().find(|r| r["id"] == 8).unwrap()["current"].as_bool()), (2, Some(true)));
    let r = floor::operations_report(&p, &b).unwrap();
    assert_eq!(r["provider_requests"]["providers"]["openai"], json!({"attempts": 2, "without_token_report": 1, "input": 12, "output": 3}));
    let t = Multiverse::new(&p);
    assert_eq!((desk::destination(&p, &t, "you").as_str(), desk::desk(&p, "june").unwrap().notes.as_str()), ("abyssal", "Keep this note across trips."));
    let mut p = fixture("saved-work", "profile");
    let b = Workbench::open(&mut p, true, NOW);
    assert_eq!((floor::handoffs(&p, &b, "engineering")[0]["current"].as_bool(), floor::brief(&p, "engineering").as_str()), (Some(true), "keep the lamps lit"));
}

fn publish(p: &mut Profile, universe: i64, title: &str, body: &str, known: &[i64], entry: i64) -> i64 {
    let (id, _) = book::save_draft(p, universe, title, body, known, entry).unwrap();
    approve(p, universe, id);
    id
}
fn approve(p: &mut Profile, universe: i64, entry: i64) { let f = str(&book::preview_canon(p, universe, entry).unwrap(), "fingerprint").to_owned(); book::approve_canon(p, universe, entry, &f).unwrap(); }
fn branch(p: &mut Profile, from: i64, title: &str) -> i64 { let f = book::preview_branch(p, from, title).unwrap().1; book::create_branch(p, from, title, &f).unwrap() }
fn home(p: &mut Profile, universe: i64, entry: i64) -> liminal_base::Res<i64> { let f = str(&book::preview_return(p, universe, entry)?, "fingerprint").to_owned(); book::return_entry(p, universe, entry, &f) }
fn state(p: &Profile, universe: i64, row: usize) -> String { str(&book::compare_branch(p, universe).unwrap()["rows"][row], "state").to_owned() }

/// crossroads_smoke.gd, the notebook
#[test]
fn a_draft_changes_no_canon_and_canon_names_who_knows_it() {
    let mut p = Profile::new();
    assert!(book::create_universe(&mut p, " Rail Yard ").unwrap() == 1 && book::create_universe(&mut p, "Mirror City").unwrap() == 2 && book::create_universe(&mut p, "rail yard").is_err());
    for (u, n) in [(1, "Lio"), (1, "Etta"), (2, "Etta")] { book::create_character(&mut p, u, n).unwrap(); }
    assert!(book::create_character(&mut p, 1, "lio").is_err() && book::create_character(&mut p, 9, "Ann").is_err());
    assert!(book::save_draft(&mut p, 1, "Shift", "The train did not arrive.", &[3], 0).is_err() && book::save_draft(&mut p, 1, "Shift", &"é".repeat(1501), &[], 0).is_err());
    assert_eq!(book::save_draft(&mut p, 1, "Shift", "First ending", &[2, 1, 2], 0), Ok((1, 1)));
    let rows = book::entries(&p, 1, 0);
    assert!(rows.len() == 1 && rows[0]["status"] == "draft" && rows[0]["characters"] == json!([1, 2]) && book::entries(&p, 1, 1).is_empty() && book::entries(&p, 2, 0).is_empty());
    let stale = str(&book::preview_canon(&p, 1, 1).unwrap(), "fingerprint").to_owned();
    assert_eq!(book::save_draft(&mut p, 1, "Shift", "Second ending", &[2], 1), Ok((1, 2)));
    assert!(book::approve_canon(&mut p, 1, 1, &stale).is_err() && book::approve_canon(&mut p, 1, 1, "").is_err());
    let good = str(&book::preview_canon(&p, 1, 1).unwrap(), "fingerprint").to_owned();
    p = again(&p);
    book::approve_canon(&mut p, 1, 1, &good).unwrap();
    book::save_draft(&mut p, 1, "Shift", "Third ending", &[1], 1).unwrap();
    assert!(book::entries(&p, 1, 0).len() == 2 && book::entries(&p, 1, 1).is_empty() && book::entries(&p, 1, 2)[0]["body"] == "Second ending");
    let good = str(&book::preview_canon(&p, 1, 1).unwrap(), "fingerprint").to_owned();
    p.read_only = true;
    assert!(book::approve_canon(&mut p, 1, 1, &good).is_err() && book::entries(&p, 1, 2)[0]["body"] == "Second ending");
    p.read_only = false;
    book::approve_canon(&mut p, 1, 1, &good).unwrap();
    p = again(&p);
    assert!(book::entries(&p, 1, 2).is_empty() && book::entries(&p, 1, 1)[0]["revision"] == 3 && book::history(&p, 1, 1)[0]["status"] == "superseded" && book::characters(&p, 2).len() == 1);
    let past = book::knowledge_history(&p, 1, 2);
    assert!(past.len() == 1 && past[0]["body"] == "Second ending" && past[0].get("characters").is_none() && book::knowledge_history(&p, 1, 1).is_empty() && book::knowledge_history(&p, 2, 1).is_empty());
    book::save_draft(&mut p, 1, "Secret draft", "Do not export", &[2], 1).unwrap();
    let (lio, etta, all) = (book::export_canon(&p, 1, 1).unwrap(), book::export_canon(&p, 1, 2).unwrap(), book::export_canon(&p, 1, 0).unwrap());
    assert!(lio["character"]["name"] == "Lio" && lio["canon"][0]["body"] == "Third ending" && lio["canon"][0].get("characters").is_none() && etta["canon"] == json!([]) && etta.get("characters").is_none());
    assert!(all["characters"].as_array().unwrap().len() == 2 && !all.to_string().contains("Do not export") && book::export_canon(&p, 1, 99).is_none());
    p.state["crossroads"] = json!({"version": 2});
    assert!(book::unreadable(&p) && book::create_universe(&mut p, "New").is_err() && p.state["crossroads"]["version"] == 2);
}

/// crossroads_smoke.gd, branches and what they bring home
#[test]
fn a_branch_brings_home_exactly_what_was_reviewed() {
    let mut p = Profile::new();
    for t in ["Rail Yard", "Mirror City"] { book::create_universe(&mut p, t).unwrap(); }
    for n in ["Lio", "Etta"] { book::create_character(&mut p, 1, n).unwrap(); }
    for (body, who) in [("Second ending", 2), ("Third ending", 1)] { let e = book::entries(&p, 1, 0).len().min(1) as i64; publish(&mut p, 1, "Shift", body, &[who], e); }
    book::save_draft(&mut p, 1, "Secret draft", "Do not export", &[2], 1).unwrap();
    assert!(book::preview_branch(&p, 2, "No canon").is_err() && book::preview_branch(&p, 1, "mirror city").is_err());
    let (w, old) = book::preview_branch(&p, 1, "Diverging Rail Yard").unwrap();
    assert!(!w.to_string().contains("Do not export") && !w.to_string().contains("Second ending") && book::universes(&p).len() == 2);
    approve(&mut p, 1, 1);
    assert!(book::create_branch(&mut p, 1, "Diverging Rail Yard", &old).is_err());
    let f = book::preview_branch(&p, 1, "Diverging Rail Yard").unwrap().1;
    assert!(book::create_branch(&mut p, 1, "Wrong name", &f).is_err());
    assert_eq!(book::create_branch(&mut p, 1, "Diverging Rail Yard", &f), Ok(3));
    assert!(book::create_branch(&mut p, 1, "Diverging Rail Yard", &f).is_err());
    p = again(&p);
    assert!(book::entries(&p, 3, 1).is_empty() && book::entries(&p, 3, 2)[0]["body"] == "Do not export" && (book::history(&p, 3, 1).len(), book::history(&p, 1, 1).len()) == (1, 3));
    publish(&mut p, 3, "Alternate title", "New branch ending", &[1], 1);
    // Bringing it home.
    assert!(book::has_origin(&p, 3) && !book::has_origin(&p, 1) && book::compare_branch(&p, 1).is_err() && book::preview_return(&p, 1, 1).is_err());
    publish(&mut p, 1, "Kept at home", "x", &[], 0);
    assert_eq!((state(&p, 3, 0).as_str(), state(&p, 3, 1).as_str()), ("changed", "missing"));
    assert!(book::preview_return(&p, 3, 99).is_err() && book::preview_return(&p, 99, 1).is_err() && book::return_entry(&mut p, 3, 1, "").is_err());
    let review = |p: &Profile, u: i64, e: i64| str(&book::preview_return(p, u, e).unwrap(), "fingerprint").to_owned();
    let plan = book::preview_return(&p, 3, 1).unwrap();
    assert_eq!(plan["after"], json!({"revision": 4, "title": "Alternate title", "body": "New branch ending", "known_to": ["Lio"]}));
    let kept = p.state["crossroads"].clone();
    publish(&mut p, 3, "Tide", "Twin", &[], 0);
    publish(&mut p, 3, "Tide", "Twin", &[], 0);
    let other = review(&p, 3, 2);
    assert!(book::return_entry(&mut p, 3, 2, str(&plan, "fingerprint")).is_err() && book::return_entry(&mut p, 3, 3, &other).is_err());
    p.state["crossroads"] = kept;
    publish(&mut p, 1, "Shift", "Original moved", &[1], 1);
    assert!(book::return_entry(&mut p, 3, 1, str(&plan, "fingerprint")).is_err());
    let plan = book::preview_return(&p, 3, 1).unwrap();
    assert_eq!(plan["state"], "both");
    publish(&mut p, 3, "Alternate title", "Newer ending", &[1], 1);
    assert!(book::return_entry(&mut p, 3, 1, str(&plan, "fingerprint")).is_err());
    for body in ["one", "two", "three"] { book::save_draft(&mut p, 1, "Shift", body, &[1], 1).unwrap(); }
    assert_eq!(book::preview_return(&p, 3, 1).unwrap()["draft"], json!({}), "a draft with a higher number keeps it");
    let f = review(&p, 3, 1);
    book::return_entry(&mut p, 3, 1, &f).unwrap();
    let rows = book::entries(&p, 1, 0);
    assert!(rows[0]["body"] == "Newer ending" && rows[1]["body"] == "three" && book::history(&p, 1, 1).len() == 3 && state(&p, 3, 0) == "same" && book::return_entry(&mut p, 3, 1, &f).is_err());
    // A branch of a branch goes home one step.
    assert_eq!(branch(&mut p, 3, "Inner line"), 4);
    publish(&mut p, 4, "Inner", "Deepest ending", &[2], 1);
    home(&mut p, 4, 1).unwrap();
    assert!(book::entries(&p, 3, 0)[0]["body"] == "Deepest ending" && book::entries(&p, 1, 0)[0]["body"] == "Newer ending" && state(&p, 3, 0) == "changed");
    // The same name in another case is the same character; a full cast or notebook refuses.
    book::create_character(&mut p, 1, "NOVA").unwrap();
    book::create_character(&mut p, 3, "Nova").unwrap();
    publish(&mut p, 3, "Shared", "For Nova", &[3], 1);
    let plan = book::preview_return(&p, 3, 1).unwrap();
    assert!(plan["joins"] == json!([]) && plan["after"]["known_to"] == json!(["NOVA"]));
    book::create_character(&mut p, 3, "Late arrival").unwrap();
    publish(&mut p, 3, "Shared", "For the late one", &[4], 1);
    assert_eq!(book::preview_return(&p, 3, 1).unwrap()["joins"], json!(["Late arrival"]));
    let whole = p.state["crossroads"].clone();
    while book::characters(&p, 1).len() < 24 { let n = format!("Extra {}", book::characters(&p, 1).len()); book::create_character(&mut p, 1, &n).unwrap(); }
    assert_eq!(no(book::preview_return(&p, 3, 1)), "The original's character limit was reached.");
    p.state["crossroads"] = whole.clone();
    while book::save_draft(&mut p, 1, "Filler", "x", &[], 0).is_ok() {}
    publish(&mut p, 3, "Only here", "x", &[], 0);
    assert!(state(&p, 3, 1) == "new" && no(book::preview_return(&p, 3, 2)) == "The original's entry limit was reached.");
    p.state["crossroads"] = whole.clone();
    let first = &mut p.state["crossroads"]["universes"][0]["entries"][0];
    first["draft"] = json!({});
    let n = first["canon"].as_array().unwrap().len();
    first["canon"][n - 1]["revision"] = json!(1000000);
    assert_eq!(no(book::preview_return(&p, 3, 1)), "The revision limit was reached.");
    p.state["crossroads"] = whole;
    p.state["crossroads"]["universes"][2].as_object_mut().unwrap().shift_remove("origin");
    p.state["crossroads"]["universes"][3].as_object_mut().unwrap().shift_remove("origin");
    assert!(book::universes(&p).len() == 4 && !book::has_origin(&p, 3) && book::preview_return(&p, 3, 1).is_err());
}

/// crossroads_smoke.gd, agreement and names in two cases
#[test]
fn two_sides_agree_however_they_came_to() {
    let mut p = Profile::new();
    book::create_universe(&mut p, "Harbor").unwrap();
    book::create_character(&mut p, 1, "Νίκος").unwrap();
    publish(&mut p, 1, "Tide", "one", &[1], 0);
    branch(&mut p, 1, "Harbor two");
    publish(&mut p, 2, "Tide", "two", &[1], 1);
    publish(&mut p, 1, "Tide", "two", &[1], 1);
    assert_eq!(state(&p, 2, 0), "same");
    publish(&mut p, 1, "Tide", "three", &[1], 1);
    assert!(state(&p, 2, 0) == "home" && book::preview_return(&p, 2, 1).is_err());
    publish(&mut p, 2, "Tide", "three", &[], 1);
    assert_eq!(state(&p, 2, 0), "both");
    publish(&mut p, 2, "Tide", "three", &[1], 1);
    publish(&mut p, 2, "Tide", "four", &[1], 1);
    assert_eq!(state(&p, 2, 0), "changed");
    book::create_universe(&mut p, "Second harbor").unwrap();
    book::create_character(&mut p, 3, "Mara").unwrap();
    publish(&mut p, 3, "Tide", "one", &[1], 0);
    branch(&mut p, 3, "Far harbor");
    book::create_character(&mut p, 3, "Νίκος").unwrap();
    book::create_character(&mut p, 4, "ΝΊΚΟΣ").unwrap();
    publish(&mut p, 4, "Tide", "two", &[2], 1);
    assert_eq!(book::preview_return(&p, 4, 1).unwrap()["joins"], json!([]));
    home(&mut p, 4, 1).unwrap();
    assert!(state(&p, 4, 0) == "same" && book::characters(&p, 3).len() == 2);
    publish(&mut p, 4, "Tide table", "two", &[2], 1);
    assert_eq!(state(&p, 4, 0), "changed");
    home(&mut p, 4, 1).unwrap();
    publish(&mut p, 4, "Tide table", "two", &[1], 1);
    assert_eq!(state(&p, 4, 0), "changed", "one reader for another is a difference");
    let first = &mut p.state["crossroads"]["universes"][2]["entries"][0];
    let n = first["canon"].as_array().unwrap().len();
    first["canon"][n - 1]["revision"] = json!(999999);
    first["draft"] = json!({"revision": 1000000, "title": "Tide", "body": "waiting", "characters": []});
    assert!(!book::unreadable(&p) && no(book::preview_return(&p, 4, 1)) == "The revision limit was reached.");
}

/// abyssal_smoke.gd
#[test]
fn a_citation_stands_while_its_note_does() {
    let mut p = Profile::new();
    p.set_value("notes", "Source", json!("Test-only source body")).unwrap();
    let f = abyssal::preview(&p, "Source", "A user claim", "unknown", 0).unwrap().fingerprint;
    assert!(abyssal::save_citation(&mut p, "Source", "Modified claim", &f, "unknown", 0, NOW).is_err());
    p.read_only = true;
    assert!(abyssal::save_citation(&mut p, "Source", "A user claim", &f, "unknown", 0, NOW).is_err() && abyssal::citations(&p).is_empty());
    p.read_only = false;
    assert_eq!(abyssal::save_citation(&mut p, "Source", "A user claim", &f, "unknown", 0, NOW), Ok(1));
    p = again(&p);
    let body = "First line\nA Signal is here.\nLast line";
    let (_, f) = abyssal::preview_import(&p, "New note", body).unwrap();
    assert!(abyssal::save_import(&mut p, "New note", "changed", &f).is_err() && abyssal::preview_import(&p, "Source", "new content").is_err());
    abyssal::save_import(&mut p, "New note", body, &f).unwrap();
    assert_eq!(abyssal::find_evidence(&p, "New note", "signal").unwrap(), (vec![(2, "A Signal is here.".to_owned())], false));
    assert!(abyssal::find_evidence(&p, "New note", "no-such-word").unwrap().0.is_empty() && abyssal::find_evidence(&p, "New note", "two\nlines").is_err());
    let found = abyssal::find_in_parts(&[("a\nTide\r\n", 1), ("none", 3), ("tide tide\nTIDE", 4)], "tide").unwrap();
    assert_eq!((&found["counts"], &found["matches"][0], &found["matches"][2]["file_line"]), (&json!({"0": 1, "2": 2}), &json!({"part": 0, "line": 2, "file_line": 2, "excerpt": "Tide"}), &json!(5)));
    assert!(abyssal::citations(&p)[0]["status"] == "current" && !p.state["abyssal"].to_string().contains("Test-only source body"));
    p.set_value("notes", "Source", json!("Changed")).unwrap();
    assert_eq!(abyssal::citations(&p)[0]["status"], "changed");
    p.state["notes"].as_object_mut().unwrap().shift_remove("Source");
    assert_eq!(abyssal::citations(&p)[0]["status"], "missing");
    abyssal::remove_citation(&mut p, 1).unwrap();
    assert!(abyssal::citations(&p).is_empty() && abyssal::remove_citation(&mut p, 1).is_err());
    assert!(abyssal::preview(&p, "New note", "Fabricated", "confirmed_in_source", 2).is_err() && abyssal::preview(&p, "New note", "A Signal", "confirmed_in_source", 3).is_err() && abyssal::preview(&p, "New note", "An interpretation", "inferred", 0).is_err());
    let quote = abyssal::preview(&p, "New note", "A Signal", "confirmed_in_source", 2).unwrap();
    assert_eq!(quote.excerpt, "A Signal is here.");
    assert!(abyssal::save_citation(&mut p, "New note", "A Signal", &quote.fingerprint, "inferred", 2, NOW).is_err());
    for (claim, kind, line) in [("A Signal", "confirmed_in_source", 2), ("An interpretation", "inferred", 2), ("Not yet known", "unknown", 0)] { let f = abyssal::preview(&p, "New note", claim, kind, line).unwrap().fingerprint; abyssal::save_citation(&mut p, "New note", claim, &f, kind, line, NOW).unwrap(); }
    for key in ["assessment", "line"] { p.state["abyssal"]["rows"][2].as_object_mut().unwrap().shift_remove(key); }
    p.set_value("reduce_motion", "", json!(true)).unwrap();
    p = again(&p);
    let r = abyssal::report(&p);
    assert!(["confirmed_in_source", "inferred", "unknown"].iter().all(|k| r["claims"][k].as_array().unwrap().len() == 1) && !r.to_string().contains("is here.") && r["claims"]["confirmed_in_source"][0]["source_line"] == 2);
    let text = exact::json(&r, "  ");
    assert_eq!(abyssal::reviewed_report(&p, &text).unwrap(), text);
    p.set_value("notes", "New note", json!(format!("{body} edited"))).unwrap();
    assert!(abyssal::reviewed_report(&p, &text).is_err());
    let r = abyssal::report(&p);
    assert!(r["claims"]["unknown"].as_array().unwrap().len() == 3 && r["claims"]["unknown"][0]["reviewed_assessment"] == "confirmed_in_source");
    p.state["abyssal"]["more"] = json!(1);
    assert!(abyssal::unreadable(&p) && abyssal::citations(&p).is_empty() && abyssal::remove_citation(&mut p, 2).is_err());
}

/// dead_signal_desktop_smoke.py: its sample, where lines 3, 6, 7, 10 and 12 only look alike
#[test]
fn a_text_is_counted_and_not_kept() {
    let review = ["# review target CHECK_MARKER_63", "api_key = \"CHECK_MARKER_63-live\"", "password = read_secret(\"vault\")", "token: str = 'CHECK_MARKER_63'", "BASE = \"http://example.com/api\"", "LOCAL = \"http://localhost:8080/health\"", "SVG = \"http://www.w3.org/2000/svg\"", "requests.get(BASE, verify=False)", "subprocess.run([\"ls\"], shell=True)", "result = pattern.exec(text)", "value = eval(user_input)", "DOCS = \"https://example.com/docs\"", "os.system(\"date\")", "print(\"done\")"].join("\n");
    let mut p = Profile::new();
    let f = signal::preview_source("review.py", &review).unwrap().1;
    assert!(signal::run_source(&mut p, "other.py", &review, &f, NOW).is_err() && signal::run_source(&mut p, "review.py", &review, "", NOW).is_err());
    let r = signal::run_source(&mut p, "review.py", &review, &f, NOW).unwrap();
    let at = |id: &str| r["checks"][id]["lines"].clone();
    assert_eq!((at("credential_like"), at("runs_commands"), at("plain_http"), at("tls_off")), (json!([2, 4]), json!([9, 11, 13]), json!([5]), json!([8])));
    assert_eq!((&r["line_count"], &r["headings"], &r["assignment_lines"], &r["lines"]["assignment_lines"]), (&json!(14), &json!(1), &json!(8), &json!([2, 3, 5, 6, 7, 10, 11, 12])));
    assert!(!r.to_string().contains("MARKER") && signal::latest(&again(&p)) == signal::latest(&p) && !signal::unreadable(&p) && signal::covered(&r).len() == 1);
    // Many matches: all are counted, sixty-four lines are named.
    let many = ["eval(x)"; 70].join("\n");
    let set = [("many.js", many.as_str()), ("src/app.gd", "# PASTE config\r\ntoken = \"PASTE_MARKER_91\"\r\n# TODO rotate todo fixme")];
    let f = signal::preview_set(&set).unwrap();
    let r = signal::run_set(&mut p, &set, &f, NOW).unwrap();
    assert_eq!((&r["files"][0]["checks"]["runs_commands"]["count"], r["files"][0]["checks"]["runs_commands"]["lines"].as_array().unwrap().len(), &r["line_count"], &r["todos"], &r["files"][1]["lines"]["todos"], &r["fixmes"]), (&json!(70), 64, &json!(73), &json!(2), &json!([3]), &json!(1)));
    assert!(signal::latest(&again(&p)).unwrap()["files"][0].get("utc").is_none() && signal::covered(&r).len() == 2);
    assert_eq!(no(signal::preview_set(&[("a", "x"), ("a", "y")])), "Two files have the label a. Give each its own.");
    assert!(signal::preview_set(&[]).is_err() && signal::preview_set(&[("a", "x"); 9]).is_err());
    for label in ["", "/etc/passwd", "a//b", ".hidden/a", "a/..", "a b", "é.gd", "a.", &"a".repeat(161)] { assert!(signal::preview_source(label, "x").is_err(), "{label}"); }
    let good = p.state["dead_signal"].clone();
    for (path, wrong) in [("line_count", json!(74)), ("files", json!([])), ("utc", json!("2026-12-30")), ("more", json!(1))] { p.state["dead_signal"] = good.clone(); p.state["dead_signal"][path] = wrong; assert!(signal::unreadable(&p), "{path}"); }
    for change in [|v: &mut Value| v["checks"]["credential_like"]["lines"] = json!([2, 2]), |v: &mut Value| v["check_set"] = json!("x"), |v: &mut Value| { v.as_object_mut().unwrap().shift_remove("checks"); }, |v: &mut Value| v["source_sha256"] = json!("G".repeat(64)), |v: &mut Value| v["lines"]["todos"] = json!([])] {
        p.state["dead_signal"] = good.clone();
        change(&mut p.state["dead_signal"]["files"][1]);
        assert!(signal::unreadable(&p));
    }
    p.set_value("notes", "Lamp", json!("# A\nTODO\n")).unwrap();
    let f = signal::preview(&p, "Lamp").unwrap();
    signal::run(&mut p, "Lamp", &f, NOW).unwrap();
    assert!(signal::latest(&p).unwrap().get("source_label").is_none() && signal::covered(&signal::latest(&p).unwrap()).is_empty());
    let saved = fixture("packaged-upgrade", "earlier");
    assert!(signal::latest(&saved).is_some() && signal::latest(&fixture("saved-work", "profile")).is_some() && !abyssal::unreadable(&saved));
    assert_eq!(abyssal::citations(&saved).iter().map(|c| str(c, "status").to_owned()).collect::<Vec<_>>(), ["current", "current", "current"]);
    assert_eq!((book::universes(&saved).len(), state(&saved, 2, 0).as_str()), (2, "same"));
}
