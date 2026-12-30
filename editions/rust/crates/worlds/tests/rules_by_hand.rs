//! What the Godot edition's own tests say of the records kept in its profile, by hand. Each test names
//! its source under editions/godot/tests. The two saved profiles are fixtures that real builds wrote,
//! so every hash in them is the engine's own.
use liminal_base::{js, json, Value};
use liminal_worlds::workbench::Workbench;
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
