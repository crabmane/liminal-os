use super::*;
use super::{abyssal, afterhours, capture, concourse, crossroads, dead_signal, desk, network, poolnet, rooms, somnia};
use crate::panels::tests::{twins, unnamed, words, Glass, ALL_OPEN};
use crate::session::{Desk, LOOK_ONLY};
use liminal_base::{json, Clock, Res};
use liminal_worlds::{abyssal as evidence, afterhours as floor, crossroads as story, dead_signal as signal, multiverse, poolnet as pool, world_bundle as bundles};

const NOON: i64 = 1_800_000_000_000;
fn new() -> (Desk, Clock) { let c = Clock::fixed(NOON); (Desk::throwaway(c.clone()).unwrap(), c) }
fn no<T>(r: Res<T>) -> String { r.err().expect("refused").0 }
fn known(p: &str, i: i64) -> String { format!("{p}: entry {i}, The Bell") }
/// A world with something on every screen.
fn full() -> (Desk, Clock) {
    let (mut d, c) = new();
    network::board(&mut d, "june", "eternal-transit").unwrap();
    poolnet::start(&mut d, 25).unwrap();
    c.set(NOON + 65_000);
    railway::tend(&mut d);
    poolnet::end(&mut d, false).unwrap();
    poolnet::start(&mut d, 25).unwrap();
    somnia::note(&mut d, "east-garden", "Moss on the glass.").unwrap();
    let room = railway::read(&mut d, |p, _, _| liminal_worlds::somnia::layout(p).unwrap().rooms[0].id.clone());
    somnia::give(&mut d, "june", &room).unwrap();
    somnia::pass_day(&mut d, "tea").unwrap();
    let u = crossroads::create(&mut d, "Harbour").unwrap().0;
    crossroads::cast(&mut d, u, "Ada").unwrap();
    crossroads::draft(&mut d, u, "The Bell", "It rang once.", &[1], 0).unwrap();
    let proof = railway::read(&mut d, |p, _, _| story::preview_canon(p, u, 1)).unwrap();
    crossroads::approve(&mut d, u, 1, s(&proof, "fingerprint")).unwrap();
    crossroads::draft(&mut d, u, "The Bell", "It rang twice.", &[], 1).unwrap();
    for raw in [bundles::EXAMPLE, bundles::NEXT_DOOR] { let proof = railway::read(&mut d, |p, _, _| bundles::preview(p, raw)).map(|x| x.proof); if let Ok(x) = proof { rooms::install_bundle(&mut d, raw, &x).unwrap(); } }
    source(&mut d, "Ferry log", "The ferry left at nine.\n# Later\nTODO: ask who saw it.");
    let x = railway::read(&mut d, |p, _, _| abyssal::review(p, "Ferry log", "left at nine", "confirmed_in_source", 1)).unwrap();
    abyssal::cite(&mut d, &x).unwrap();
    count(&mut d, &dead_signal::Subject::Note("Ferry log".into())).unwrap();
    board(&mut d);
    for (a, to) in [("June", "operations"), ("Kit", "research")] { afterhours::assign(&mut d, a, to).unwrap(); }
    afterhours::link(&mut d, "operations", 1, true).unwrap();
    let proof = railway::read(&mut d, |p, _, _| floor::preview_handoff(p, &railway::board(p), "operations", "research", 1)).unwrap().proof;
    afterhours::hand_off(&mut d, "operations", "research", 1, &proof).unwrap();
    (d, c)
}
fn source(d: &mut Desk, title: &str, body: &str) { let proof = railway::read(d, |p, _, _| evidence::preview_import(p, title, body)).unwrap().1; abyssal::keep(d, title, body, &proof).unwrap(); }
fn count(d: &mut Desk, x: &dead_signal::Subject) -> Res<String> { let proof = railway::read(d, |p, _, _| dead_signal::review(p, x))?; dead_signal::run(d, x, &proof) }
/// A board as it comes with a Godot profile: one finished task of June's and one of Kit's that waits.
fn board(d: &mut Desk) {
    let task = |id: f64, crew: &str, state: &str, after: f64| json!({ "id": id, "after": after, "title": format!("Links {id}"), "note": "", "recipe": "fixture", "crew": crew, "state": state, "result": {} });
    railway::change(d, |p, _, _| p.set_value("workbench", "", json!({ "next": 3.0, "paused": true, "tasks": [task(1.0, "June", "done", 0.0), task(2.0, "Kit", "queued", 1.0)], "events": [] })).map_err(|_| liminal_base::Fail::new("no"))).unwrap();
}
#[test]
fn the_concourse_is_walked_and_read_and_saves_nothing() {
    let (mut d, _) = new();
    let mut c = concourse::Concourse::default();
    let (at, said) = concourse::walked(&mut c, "directory");
    assert!(at.starts_with("Access corridor. The sign here: Directory") && said[1].contains("12  ") && said[2] == "The list ends at 12.", "{at} {said:?}");
    assert_eq!(concourse::walked(&mut c, "return").0, "Access corridor. The doorway to the mall is here.");
    let mut g = Glass::new();
    g.press("rail-concourse", &mut d, "Move East");
    g.press("rail-concourse", &mut d, "Read the maintenance sign");
    assert!(words(&g.draw("rail-concourse", Some(&mut d), vec![])).contains("nothing here opens it."));
    assert!(!d.stores().folder.join(railway::FILE).exists());
}
#[test]
fn a_session_file_is_counted_and_none_of_its_words_are_told() {
    let at = std::env::temp_dir().join(format!("liminal-session-{}.jsonl", liminal_base::ids::uuid()));
    std::fs::write(&at, "{\"type\":\"user\",\"message\":\"quiet words\"}\n{\"type\":\"result\",\"subtype\":\"success\",\"session_id\":\"a\",\"is_error\":false}\n").unwrap();
    let said = capture::told(&liminal_worlds::session_capture::read(&at.display().to_string(), "claude").unwrap()).join("\n");
    assert!(said.starts_with("Claude Code · 2 records · 0 unrecognized") && said.contains("1 successful result record ·") && !said.contains("quiet"), "{said}");
    std::fs::remove_file(at).unwrap();
}
#[test]
fn a_citation_is_tied_to_the_note_as_it_was_reviewed() {
    let (mut d, _) = full();
    assert_eq!(no(railway::read(&mut d, |p, _, _| abyssal::review(p, "Ferry log", "left at ten", "confirmed_in_source", 1))), "Confirmed in source requires the claim to be an exact quote on that line.");
    let x = railway::read(&mut d, |p, _, _| abyssal::review(p, "Ferry log", "somebody saw it", "inferred", 3)).unwrap();
    railway::change(&mut d, |p, _, _| p.set_value("notes", "Ferry log", json!("Rewritten.")).map_err(|_| liminal_base::Fail::new("no"))).unwrap();
    assert_eq!(no(abyssal::cite(&mut d, &x)), "Choose an existing nonempty source line.");
    let seen = words(&Glass::new().draw("rail-abyssal", Some(&mut d), vec![]));
    assert!(seen.contains("#1 · changed · Unknown · left at nine"), "{seen}");
    assert_eq!(abyssal::remove(&mut d, 1).unwrap(), "Citation removed; Archive note unchanged.");
    assert_eq!(no(abyssal::keep(&mut d, "Ferry log", "x", "")), "Choose a new Archive title. Existing notes are not overwritten.");
}
#[test]
fn files_are_counted_as_they_were_read_and_no_word_of_them_is_kept() {
    let (mut d, _) = new();
    let at = std::env::temp_dir().join(format!("liminal-signal-{}", liminal_base::ids::uuid()));
    std::fs::create_dir_all(at.join("src")).unwrap();
    std::fs::write(at.join("src/app.gd"), "# TODO later\nvar secret_word = 1\n").unwrap();
    let mut g = Glass::new();
    let tree = liminal_worlds::scoped_text::list_selected_tree(&at.display().to_string()).unwrap();
    let (inside, name) = tree.rows.iter().find_map(|r| Some((r.inside.clone(), r.files.as_ref().ok()?.first()?.clone()))).unwrap();
    let f = liminal_worlds::scoped_text::read_listed_source(&at.display().to_string(), &inside, &name).unwrap();
    let set = dead_signal::Subject::Set(vec![("src/app.gd".into(), f.text.clone()), ("src/b.gd".into(), "x\n".into())]);
    let proof = railway::read(&mut d, |p, _, _| dead_signal::review(p, &set)).unwrap();
    let other = dead_signal::Subject::Set(vec![("src/app.gd".into(), "y".into())]);
    assert_eq!(no(dead_signal::run(&mut d, &other, &proof)), "The gathered files changed. Review the set again.");
    dead_signal::run(&mut d, &set, &proof).unwrap();
    let r = railway::read(&mut d, |p, _, _| signal::latest(p)).unwrap();
    assert!(!r.to_string().contains("secret_word") && dead_signal::told(&r)[1].contains("TODO: 1"), "{r}");
    assert!(words(&g.draw("rail-dead-signal", Some(&mut d), vec![])).contains("src/app.gd · SHA-256 "));
    assert!(no(count(&mut d, &dead_signal::Subject::Text { label: "/etc/x".into(), body: "x".into() })).starts_with("Enter a relative source label"));
    std::fs::remove_dir_all(at).unwrap();
}
#[test]
fn a_handoff_waits_for_the_other_department_and_starts_nothing() {
    let (mut d, _) = full();
    let mut g = Glass::new();
    assert_eq!(no(afterhours::withdraw(&mut d, "research", 1)), "Only the sending department can withdraw a pending handoff.");
    let h = railway::read(&mut d, |p, _, _| floor::handoffs(p, &railway::board(p), "research")[0].clone());
    assert_eq!(no(afterhours::receive(&mut d, "research", 1, "older")), "The source no longer matches this handoff.");
    assert_eq!(afterhours::receive(&mut d, "research", 1, s(&h, "revision")).unwrap(), "Handoff acknowledged.");
    assert_eq!(no(afterhours::link(&mut d, "operations", 2, true)), "The task's assigned crew member belongs to another department.");
    assert!(words(&g.draw("rail-afterhours", Some(&mut d), vec![])).contains("#1 · Links 1 · Operations to Research · received 2027-01-15 08:"));
    railway::read(&mut d, |p, _, _| assert_eq!(railway::board(p).tasks().len(), 2, "no follow-up was queued"));
}
#[test]
fn every_screen_is_heard_whole_open_empty_and_only_looked_at() {
    ALL_OPEN.with(|o| o.set(true));
    let (mut full, _) = full();
    let (mut empty, _) = new();
    let mut g = Glass::new();
    for p in PLACES {
        assert!(crate::panels::has(p.0) && crate::panels::known(p.0) == Some(p.1));
        for d in [&mut empty, &mut full] {
            let t = g.draw(p.0, Some(d), vec![]);
            assert_eq!((unnamed(&t), twins(&t)), (None, None), "{}", p.0);
            assert!(words(&t).contains(p.1));
        }
    }
    assert!(!railway::used(&empty), "drawing writes nothing");
    let folder = full.root.clone();
    let mut look = Desk::looking(&folder, Clock::fixed(NOON)).unwrap();
    for p in PLACES { assert!(words(&g.draw(p.0, Some(&mut look), vec![])).contains(LOOK_ONLY)); }
    let tries: [fn(&mut Desk) -> Res<String>; 15] = [|d| abyssal::keep(d, "a", "b", ""), |d| dead_signal::run(d, &dead_signal::Subject::Note("a".into()), ""), |d| afterhours::assign(d, "June", "research"), |d| afterhours::brief(d, "research", "x"), |d| network::board(d, "you", "eternal-transit"), |d| network::cancel(d, "you", 0.0), |d| network::save_plan(d, "you", "", ""), |d| desk::save(d, "you", "", "", 0, ""), |d| poolnet::start(d, 5), |d| poolnet::end(d, true), |d| somnia::note(d, "observatory", "x"), |d| somnia::pass_day(d, "tea"), |d| crossroads::cast(d, 1, "x"), |d| rooms::remove(d, "x"), |d| rooms::install(d, "x", "")];
    for t in tries { assert_eq!(no(t(&mut look)), LOOK_ONLY); }
    ALL_OPEN.with(|o| o.set(false));
}
#[test]
fn a_ticket_is_bought_shown_and_cancelled_and_a_ride_takes_twelve_seconds() {
    let (mut d, c) = new();
    let mut g = Glass::new();
    assert_eq!(no(network::board(&mut d, "you", "poolnet")), "Travel must use a registered connection.");
    g.press("railway", &mut d, "Board to ETERNAL TRANSIT");
    assert_eq!(g.say, "Journey saved.");
    c.set(NOON + 3_500);
    assert!(words(&g.draw("railway", Some(&mut d), vec![])).contains("· 9s"), "the ticket counts down");
    g.press("railway", &mut d, "Review cancelling the ticket of You");
    g.press("railway", &mut d, "Confirm journey cancellation");
    assert_eq!(g.say, "Journey cancelled; departure stop retained.");
    network::board(&mut d, "you", "eternal-transit").unwrap();
    assert_eq!(no(network::cancel(&mut d, "you", NOON as f64 / 1000.0)), "The selected trip changed; open its current ticket.");
    c.set(NOON + 3_500 + 12_000);
    assert_eq!(no(network::cancel(&mut d, "you", (NOON + 3_500) as f64 / 1000.0)), "This train is already due. Wait for arrival to finish saving.");
    railway::tend(&mut d);
    assert_eq!(d.rail.news, ["You arrived at ETERNAL TRANSIT."]);
    let seen = words(&g.draw("railway", Some(&mut d), vec![]));
    assert!(seen.contains("At ETERNAL TRANSIT") && seen.contains("Board to POOLNET"), "{seen}");
    // A destination is an itinerary, saved only as it was previewed.
    let plan = railway::read(&mut d, |p, m, _| liminal_worlds::rail_desk::preview_plan(p, m, "june", "poolnet").map(|x| (network::plan_text(m, &x), x.proof))).unwrap();
    assert!(plan.0.starts_with("Planned route: ") && plan.0.ends_with("Next boarding is manual."), "{}", plan.0);
    assert_eq!(no(network::save_plan(&mut d, "june", "somnia", &plan.1)), "The route or saved destination changed. Review it again.");
    assert_eq!(network::save_plan(&mut d, "june", "poolnet", &plan.1).unwrap(), "Destination saved; no train boarded.");
    railway::read(&mut d, |p, m, _| assert_eq!((multiverse::rider_ids(p).len(), m.visitors["june"]["world"].as_str()), (4, Some("mall"))));
}
#[test]
fn a_carriage_desk_is_saved_only_as_it_was_opened() {
    let (mut d, _) = new();
    let rev = railway::read(&mut d, |p, _, _| liminal_worlds::rail_desk::desk(p, "kit").unwrap().revision);
    assert_eq!(desk::save(&mut d, "kit", "Quiet cabin", "Look out of the window.", 0, &rev).unwrap(), "Carriage desk saved locally.");
    assert_eq!(no(desk::save(&mut d, "kit", "Quiet cabin", "Again.", 0, &rev)), "This desk changed. Reopen it before saving.");
    let rev = railway::read(&mut d, |p, _, _| liminal_worlds::rail_desk::desk(p, "you").unwrap().revision);
    assert!(no(desk::save(&mut d, "you", "Quiet cabin", "", 7, &rev)).starts_with("Choose one available Workbench task"));
}
#[test]
fn a_focus_session_ends_when_it_is_due_and_words_typed_meanwhile_stay() {
    let (mut d, c) = new();
    let mut g = Glass::new();
    g.press("rail-poolnet", &mut d, "Start a quiet focus session");
    assert_eq!(g.say, "Focus started locally.");
    assert!(words(&g.draw("rail-poolnet", Some(&mut d), vec![])).contains("25:00 remaining"));
    assert_eq!(no(poolnet::end(&mut d, true)), "This session is not due yet.");
    c.set(NOON - 5_000);
    assert!(words(&g.draw("rail-poolnet", Some(&mut d), vec![])).contains("Check your device clock"));
    c.set(NOON + 40 * 60_000);
    assert!(words(&g.draw("rail-poolnet", Some(&mut d), vec![])).contains("Ready to record"));
    g.press("rail-poolnet", &mut d, "Record completed session");
    let seen = words(&g.draw("rail-poolnet", Some(&mut d), vec![]));
    assert!(seen.contains("No focus session") || seen.contains("completed · 25:00"), "{seen}");
    let rev = railway::read(&mut d, |p, _, _| pool::desk(p).unwrap().revision);
    poolnet::save_desk(&mut d, "A quiet page.", 50, false, &rev).unwrap();
    assert_eq!(no(poolnet::save_desk(&mut d, "Older.", 50, true, &rev)), "The quiet room changed. Reopen it before saving.");
    g.press("rail-poolnet", &mut d, "Open the quiet writing room");
    let seen = words(&g.draw("rail-poolnet", Some(&mut d), vec![]));
    assert!(seen.contains("Local writing draft") && !seen.contains("Recent sessions"), "{seen}");
}
#[test]
fn an_outpost_is_shown_before_it_replaces_the_rooms_given_out() {
    let (mut d, _) = full();
    assert_eq!(no(somnia::plan(&mut d, "tideglass", false)), "Changing this seed clears saved room assignments. Confirm that change before proceeding.");
    assert_eq!(somnia::plan(&mut d, "tideglass", true).unwrap(), "Outpost saved locally.");
    let seen = words(&Glass::new().draw("rail-somnia", Some(&mut d), vec![]));
    assert!(seen.contains("Active seed: tideglass") && seen.contains("The saved routine belongs to the outpost “somnia”, day 1."), "{seen}");
    somnia::start_here(&mut d).unwrap();
    assert_eq!(somnia::give(&mut d, "june", "").unwrap(), "Room assignment saved; real work is unchanged.");
    assert_eq!(no(somnia::give(&mut d, "june", "cellar")), "Choose a room from the current outpost.");
    assert_eq!(no(somnia::note(&mut d, "cellar", "x")), "Only a listed SOMNIA research site can be edited.");
}
#[test]
fn a_draft_becomes_canon_only_as_it_was_reviewed_and_comes_home_from_a_branch() {
    let (mut d, _) = full();
    let mut g = Glass::new();
    g.press("rail-crossroads", &mut d, "Open Harbour");
    let seen = words(&g.draw("rail-crossroads", Some(&mut d), vec![]));
    assert!(seen.contains("Canon · r1 · The Bell") && seen.contains("Draft · r2 · The Bell"), "{seen}");
    let old = railway::read(&mut d, |p, _, _| story::preview_canon(p, 1, 1)).unwrap();
    g.press("rail-crossroads", &mut d, &known("Review for canon", 1));
    assert!(words(&g.draw("rail-crossroads", Some(&mut d), vec![])).contains("It rang twice."));
    // Somebody changes the draft while the review is open: what was read is not what would be approved.
    crossroads::draft(&mut d, 1, "The Bell", "It never rang.", &[], 1).unwrap();
    g.press("rail-crossroads", &mut d, "Approve this exact revision as canon");
    assert_eq!(g.say, "The draft or its audience changed. Review the current draft before approval.");
    assert_eq!(no(crossroads::approve(&mut d, 1, 1, s(&old, "fingerprint"))), g.say);
    let (world, proof) = railway::read(&mut d, |p, _, _| story::preview_branch(p, 1, "Harbour, dry")).unwrap();
    let b = crossroads::branch(&mut d, 1, s(&world, "title"), &proof).unwrap().0;
    crossroads::draft(&mut d, b, "The Bell", "There is no sea.", &[1], 1).unwrap();
    let v = railway::read(&mut d, |p, _, _| story::preview_canon(p, b, 1)).unwrap();
    crossroads::approve(&mut d, b, 1, s(&v, "fingerprint")).unwrap();
    let home = railway::read(&mut d, |p, _, _| story::preview_return(p, b, 1)).unwrap();
    assert_eq!(crossroads::bring_home(&mut d, b, 1, s(&home, "fingerprint")).unwrap(), "Entry brought home. The branch is unchanged.");
    railway::read(&mut d, |p, _, _| assert!(story::entries(p, 1, 1).iter().any(|r| s(r, "body") == "There is no sea.")));
}
#[test]
fn a_room_is_checked_shown_installed_and_walked_through() {
    let (mut d, _) = new();
    let mut g = Glass::new();
    g.press("rail-rooms", &mut d, "Install a bundle");
    g.press("rail-rooms", &mut d, "Fill in an example bundle");
    g.press("rail-rooms", &mut d, "Check and review");
    assert!(!railway::used(&d), "a review installs nothing");
    g.press("rail-rooms", &mut d, "Approve and save");
    assert_eq!(g.say, "Bundle saved to the local catalog.");
    let id = railway::read(&mut d, |p, _, _| s(&liminal_worlds::world_packages::installed(p)[0], "id").to_owned());
    let mut w = railway::read(&mut d, |p, _, _| rooms::Walk::enter(p, &id, "")).unwrap();
    assert_eq!(w.at, w.room.start);
    let exit = w.room.exit;
    w.go((-1, 0));
    assert_eq!(w.at, w.room.start, "a wall is no way");
    let (mark, at) = *w.room.marks.iter().find(|m| m.0.is_ascii_digit()).expect("the example has a door");
    w.go(at);
    assert_eq!((w.at, w.door()), (at, None), "nothing is behind door {mark} yet");
    assert!(w.lines().iter().any(|l| l.starts_with("A shut door to ")), "{:?}", w.lines());
    w.go(exit);
    assert!(w.at_exit() && w.lines()[0].ends_with("Exit reached"));
    let proof = railway::read(&mut d, |p, _, _| bundles::preview(p, bundles::NEXT_DOOR).map(|x| x.proof)).unwrap();
    rooms::install_bundle(&mut d, bundles::NEXT_DOOR, &proof).unwrap();
    let mut w = railway::read(&mut d, |p, _, _| rooms::Walk::enter(p, &id, "")).unwrap();
    w.go(at);
    let next = w.door().expect("the door leads on now");
    let there = railway::read(&mut d, |p, _, _| rooms::Walk::enter(p, &next, w.id())).unwrap();
    assert_eq!(there.id(), next);
    g.press("rail-rooms", &mut d, &format!("Enter the room of {id}"));
    assert_eq!(unnamed(&g.draw("rail-rooms", Some(&mut d), vec![])), None);
    // The pictures of both rooms are whole, and a point on a tile finds that tile.
    for x in [&w, &there] {
        let (b, origin, sx) = crate::rail_art::room(&x.room, crate::rail_art::v(560.0, 400.0), x.at, x.at, |_| true, false);
        assert!(b.mesh.is_valid() && b.mesh.vertices.iter().all(|p| p.pos.x.is_finite() && p.pos.y.is_finite()));
        let (a, c) = (x.at.0 as f32 * 2.0, x.at.1 as f32 * 2.0);
        assert_eq!(crate::rail_art::tile_at(origin + crate::rail_art::v((a - c) * sx * 0.5, (a + c) * sx * 0.25), origin, sx), x.at);
    }
    assert_eq!(rooms::remove(&mut d, &id).unwrap(), "Local catalog entry removed.");
    assert_eq!(no(rooms::remove(&mut d, &id)), "No installed package with that ID.");
    assert_eq!(no(rooms::install(&mut d, &json!({ "schema": 1 }).to_string(), "")), "Unsupported data-only manifest.");
    assert_eq!(no(rooms::read_file("room.json")), "Type the whole path of a .json file.");
}
/// Makes a world with something in it to take pictures of: LIMINAL_NATIVE_PROFILE=<new folder> cargo test -- --ignored a_railway
#[test]
#[ignore = "only for pictures"]
fn a_railway_is_kept_for_pictures() {
    let (from, _) = full();
    let mut d = Desk::open(&crate::session::Place::at(std::env::var_os("LIMINAL_NATIVE_PROFILE").expect("a folder").into()), Clock::system()).unwrap();
    std::fs::copy(from.stores().folder.join(railway::FILE), d.stores().folder.join(railway::FILE)).unwrap();
    network::board(&mut d, "you", "eternal-transit").unwrap();
}
