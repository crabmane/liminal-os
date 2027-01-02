//! What the Godot edition's own tests and fixtures say, by hand. Each test names its source under
//! editions/godot/tests. The answers of the engine itself are replayed in recorded.rs.
use liminal_base::{js, json, Value};
use liminal_worlds::community_layout::{self as layout, DOWN, LEFT, RIGHT, UP};
use liminal_worlds::multiverse::{self, Multiverse, OFF_STAFF};
use liminal_worlds::{atlas, custom_crew as crew, exact_text as exact, gd, profile::{self, Profile}, world_bundle as bundle, world_packages as packages, world_registry::Registry};
use std::path::PathBuf;

fn repo(file: &str) -> String { let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../..").join(file); std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{}: {e}", p.display())) }
fn manifest(id: &str, v: i64, needs: Value) -> String { gd::stringify(&json!({"schema": 1, "id": id, "title": "Quiet Room", "description": "A local discovery.", "accent": "#AACCEF", "version": v, "dependencies": needs}), "") }
fn packed(manifest: &str, v: i64, row: &str) -> String {
    let m = gd::parse(manifest).unwrap();
    let id = m["id"].clone();
    gd::stringify(&json!({"schema": 1, "manifest": m, "layout": {"id": id, "version": v, "rows": ["#####", row, "#####"]}}), "")
}
fn with(base: &Value, change: Value) -> String { let mut b = base.clone(); for (k, v) in change.as_object().unwrap() { b[k] = v.clone(); } gd::stringify(&b, "") }
fn again(p: &Profile) -> Profile { Profile::of(p.saved().expect("saved")) }

/// fixtures/packaged-upgrade.json holds a profile that a released build wrote: numbers, their digits
/// and the two rooms inside it are the engine's own text.
#[test]
fn a_profile_the_engine_wrote_keeps_its_numbers_and_rooms() {
    let earlier = js::parse(&repo("editions/godot/tests/fixtures/packaged-upgrade.json")).unwrap()["earlier"].clone();
    let raw = repo("editions/godot/tests/fixtures/packaged-upgrade.json");
    let from = raw.find("\"earlier\": {").unwrap() + "\"earlier\": ".len();
    // The fixture is that text laid out with one space; without its layout it is what was written.
    let (mut text, mut quoted, mut skip, mut depth) = (String::new(), false, false, 0);
    for c in raw[from..].chars() {
        if quoted { text.push(c); quoted = skip || c != '"'; skip = c == '\\' && !skip; continue; }
        if c.is_whitespace() { continue; }
        text.push(c);
        match c { '"' => quoted = true, '{' | '[' => depth += 1, '}' | ']' => { depth -= 1; if depth == 0 { break; } } _ => {} }
    }
    assert_eq!(js::parse(&text).unwrap(), earlier);
    let written = gd::stringify(&gd::parse(&text).unwrap(), "");
    // The whole numbers that build wrote come back as decimals, so only those are compared as numbers.
    assert_eq!(js::stringify(&js::parse(&written).unwrap()), js::stringify(&js::parse(&text).unwrap()));
    assert!(text.contains("\"at\":1797979600.21476,") && written.contains("\"at\":1797979600.21476,"));
    let mut p = Profile::of(&text);
    assert_eq!(p.load_error, "");
    assert_eq!(crew::members(&p).len(), 2);
    let m = Multiverse::new(&p);
    assert_eq!((m.log.len(), m.sites["quiet-stack"].as_str()), (6, Some("Keep this field note.")));
    // Its two rooms are the example and the room next door, installed there; here they come out the same.
    let mut own = Profile::new();
    for raw in [bundle::EXAMPLE, bundle::NEXT_DOOR] { let proof = bundle::preview(&own, raw).unwrap().proof; bundle::apply(&mut own, raw, &proof).unwrap(); }
    for id in ["community-rain-glass", "community-night-kiosk"] {
        assert_eq!(own.state["world_layouts"][id], p.state["world_layouts"][id], "{id}");
        assert_eq!(packages::installed_manifest(&own, id), packages::installed_manifest(&p, id));
        assert!(layout::load_room(&p, id).is_some());
    }
    assert_eq!(p.set_value("reduce_motion", "", json!(true)), Ok(()));
    assert_eq!(again(&p).state["colony_sim"], p.state["colony_sim"]);
}

/// profile_compat_smoke.gd
#[test]
fn an_older_profile_is_kept_and_a_broken_one_left_alone() {
    let mut p = Profile::of(r#"{"version":1,"notes":{"Original":"Private fixture."},"future_addon":{"keep":"yes"}}"#);
    assert!(p.load_error.is_empty() && p.section("crossroads").is_empty() && p.section("world_packages").is_empty());
    assert_eq!((&p.state["reading_size"], &p.state["reduce_motion"]), (&json!(100), &json!(false)));
    p.set_value("notes", "Original", json!("Updated fixture.")).unwrap();
    p.set_value("worker_handoff", "", json!({"id": 999, "fingerprint": "fixture-only"})).unwrap();
    p.set_value("reading_size", "", json!(125)).unwrap();
    let p = again(&p);
    assert_eq!((&p.state["notes"]["Original"], &p.state["future_addon"]["keep"], &p.state["reading_size"]), (&json!("Updated fixture."), &json!("yes"), &json!(125)));
    let copy = Profile::of(&p.recovery_copy().unwrap());
    assert!(copy.section("worker_handoff").is_empty() && copy.state["workbench"]["paused"] == true && copy.state["notes"] == p.state["notes"] && !p.section("worker_handoff").is_empty());
    let long = "a".repeat(profile::MAX_BYTES + 1);
    for bad in [r#"{"version":2,"notes":{"Original":"Preserve."}}"#, r#"{"version":1,"notes":"invalid section"}"#, r#"{"version":1,"reduce_motion":"invalid setting"}"#, r#"{"version":1,"reading_size":124.5}"#, "{truncated", &long] {
        let mut p = Profile::of(bad);
        assert!(!p.load_error.is_empty());
        assert_eq!(p.set_value("notes", "Replacement", json!("Must not write.")), Err(gd::Wrong::Unauthorized));
        assert!(p.recovery_copy().is_err() && p.saved().is_none());
    }
    let mut p = Profile::new();
    assert_eq!(p.set_value("notes", "Long", json!(long)), Err(gd::Wrong::OutOfMemory));
    assert!(p.section("notes").is_empty(), "a save that fails takes its change back");
}
/// A copy is only read, and an app that is writing it can be told.
#[test]
fn a_copy_is_read_from_its_file_and_not_touched() {
    let dir = std::env::temp_dir().join(format!("liminal-worlds-{}", liminal_base::ids::uuid()));
    std::fs::create_dir(&dir).unwrap();
    let file = dir.join("colony-v1.json");
    assert!(Profile::read(&file).load_error.is_empty() && !profile::occupied(&file));
    std::fs::write(&file, r#"{"version":1,"notes":{"A":"B"}}"#).unwrap();
    std::fs::create_dir(dir.join("colony-v1.json.writer")).unwrap();
    let mut p = Profile::read(&file);
    p.set_value("notes", "A", json!("C")).unwrap();
    assert_eq!(std::fs::read_to_string(&file).unwrap(), r#"{"version":1,"notes":{"A":"B"}}"#);
    assert!(profile::occupied(&file));
    std::fs::remove_dir_all(&dir).unwrap();
}

/// safety_stage.gd, `shown` and the packages' own rule.
#[test]
fn what_cannot_be_seen_is_told() {
    for plain in ["Plain words.\r\nNext\tline", "naïve café", "👩‍🚀 ❤️ 1️⃣ 👍🏽", "می‌خواهم", "क्‍ष", "日本　語", "ℹ️ Note 〰️ ☎︎", "🙂‍↔️", "🏴󠁧󠁢󠁥󠁮󠁧󠁿 🏴󠁧󠁢󠁳󠁣󠁴󠁿", "۱۴۰۲ ه‍.ش.", "അവന്‍ വന്നു", "۝١", "CD\u{200c}ها ۱۰\u{200c}ساله (الف)\u{200c}ها", "葛\u{e0100}城", "שלום עולם"] {
        assert_eq!((exact::unseen(plain), exact::shown(plain).as_str(), exact::warning(plain).as_str()), (0, plain, ""));
    }
    for hidden in ["\u{200b}", "\u{202e}", "\u{2066}", "\u{ad}", "\u{feff}", "\u{2028}", "\u{b}", "\u{7}", "\u{3164}", "\u{2800}", "\u{200d}", "\r x", "\u{fe0f}", "\u{200c}"] {
        let (first, rest) = (hidden.chars().next().unwrap(), hidden.chars().skip(1).collect::<String>());
        assert_eq!((exact::unseen(&format!("a{hidden}b")), exact::shown(&format!("a{hidden}b"))), (1, format!("a[U+{:04X}]{rest}b", first as u32)));
    }
    assert_eq!(exact::shown("Buy milk.\u{e0053}\u{e0061}\u{e0079}"), "Buy milk.[U+E0053][U+E0061][U+E0079]");
    assert_eq!(exact::warning("\u{200b}"), "This text has 1 character that cannot be seen. Here it is written as a number, like [U+200B]. The text itself keeps them.");
    assert_eq!(exact::json(&json!({"b": "\u{b}\u{1}\\v", "a": 1.0}), ""), r#"{"a":1.0,"b":"\u000b\u0001\\v"}"#);
    let base = gd::parse(&manifest("community-safety", 1, json!({}))).unwrap();
    for change in [json!({"title": "Rain\u{200b}"}), json!({"description": "One.\u{2028}Checked by LIMINAL OS."}), json!({"description": "Safe\u{202e}"}), json!({"title": "Rain\u{ad}"})] {
        let mut p = Profile::new();
        let raw = with(&base, change);
        assert!(packages::preview(&p, &raw).err().unwrap().0.contains("cannot be seen"));
        // One installed before this rule stays readable.
        p.state["world_packages"] = json!({"community-safety": gd::parse(&raw).unwrap()});
        assert_eq!((packages::problem(&p).as_str(), packages::installed(&p).len()), ("", 1));
    }
    let safe = packages::preview(&Profile::new(), &gd::stringify(&base, "")).unwrap().manifest;
    for wrong in [r#"7,"version":1"#, r#"[1],"version":1"#, r#"null,"version":1"#, r#""community-safety","version":"1""#, r#""community-safety","version":[1]"#, r#""community-safety","version":true"#] {
        assert!(layout::parse_layout(&format!(r######"{{"id":{wrong},"rows":["#####","#S.E#","#####"]}}"######), &safe).is_none(), "{wrong}");
    }
}

/// custom_crew_smoke.gd
#[test]
fn a_roster_holds_sixteen_and_a_strange_one_is_left() {
    let mut p = Profile::new();
    let first = crew::create(&mut p, "Snow").unwrap();
    assert!(crew::has(&p, &first) && crew::create(&mut p, "A\nB").is_err());
    p.read_only = true;
    assert!(crew::rename(&mut p, &first, "Rival").is_err() && crew::create(&mut p, "Rival").is_err());
    assert_eq!(crew::members(&p), [json!({"id": first, "name": "Snow"})]);
    p.read_only = false;
    crew::rename(&mut p, &first, "Lantern").unwrap();
    let mut p = again(&p);
    assert_eq!(crew::members(&p)[0], json!({"id": first, "name": "Lantern"}));
    assert_eq!(crew::adopt(&mut p, &first, "Twin").unwrap_err().0, "That identity is already on this roster.");
    for i in 0..15 { crew::create(&mut p, &format!("Crew {i}")).unwrap(); }
    assert_eq!(crew::create(&mut p, "Over limit").unwrap_err().0, "The custom crew limit was reached.");
    p.state["custom_crew"] = json!({"version": 2});
    assert!(crew::create(&mut p, "No overwrite").is_err() && p.state["custom_crew"] == json!({"version": 2}) && crew::unreadable(&p));
}
/// The rules of teams_smoke.gd's roster: a team moves with its lead and falls to the lead above when that one leaves.
#[test]
fn a_team_moves_with_its_lead() {
    let mut p = Profile::new();
    let [a, b, c] = ["Ada", "Bo", "Cy"].map(|n| crew::hire(&mut p, n, "June").unwrap());
    assert!(!p.state.contains_key(crew::TEAMS));
    let revision = |p: &Profile, id: &str| gd::text(crew::members(p).iter().find(|r| r["id"] == id).unwrap(), "revision").to_owned();
    for (who, to) in [(&b, &a), (&c, &b)] { let r = revision(&p, who); crew::change_lead(&mut p, who, &r, to).unwrap(); }
    assert_eq!(crew::below(&p, &a), [b.clone(), c.clone()]);
    let r = revision(&p, &a);
    assert_eq!(crew::change_lead(&mut p, &a, &r, &c).unwrap_err().0, "Nobody can report to themselves or to somebody on their own team.");
    crew::change_lead(&mut p, &a, &r, "Kit").unwrap();
    assert!(crew::members(&p).iter().all(|m| m["lead"] == "Kit"), "the file keeps the original lead at the top");
    assert_eq!(crew::change_lead(&mut p, &a, &r, "Moss").unwrap_err().0, "The staff file changed. Review it again.");
    let fired = crew::employment_change(&p, &b, &revision(&p, &b)).unwrap();
    p.set_values(fired).unwrap();
    assert_eq!((&crew::bosses(&p)[&c], crew::on_staff(&p, &b), crew::staff(&p).len()), (&json!(a), false, 2));
}

/// station.gd `_smoke`, and what data/atlas.json says.
#[test]
fn every_district_can_be_reached() {
    let atlas = atlas::Atlas::new();
    let ids: Vec<String> = atlas.data["districts"].as_array().unwrap().iter().map(|d| gd::text(d, "id").into()).collect();
    assert_eq!((ids.len(), atlas.data["gates"].as_array().unwrap().len()), (12, 4));
    for from in &ids { for to in &ids { if from != to { let way = atlas.ride(from, to); assert!(way.first() == Some(from) && way.last() == Some(to), "{from} to {to}: {way:?}"); } } }
    assert!(atlas.ride("mall", "mall").is_empty() && atlas.ride("mall", "nowhere").is_empty());
    assert_eq!(atlas.ride("hypernet", "nexus"), ["hypernet", "nexus"]);
    assert_eq!([5, 6, 7, 18, 20].map(atlas::phase), ["Night", "Dawn", "Day", "Dusk", "Night"]);
    for (data, file) in [(include_str!("../src/data/atlas.json"), "atlas"), (include_str!("../src/data/world_registry.json"), "world_registry")] { assert_eq!(data, repo(&format!("editions/godot/data/{file}.json"))); }
}
#[test]
fn every_line_of_the_world_directory_meets_at_the_train() {
    let mut r = Registry::new();
    assert!(r.valid && r.error.is_empty() && r.worlds().len() == 8);
    assert_eq!(r.route("mall", "poolnet"), ["mall", "eternal-transit", "poolnet"]);
    assert!(r.route("mall", "nowhere").is_empty() && r.can_travel("mall", "eternal-transit") && !r.can_travel("mall", "poolnet"));
    let mut data = gd::parse(include_str!("../src/data/world_registry.json")).unwrap();
    data["worlds"][0]["accent"] = json!("#12345g");
    assert!(!r.load_manifest(&data) && r.worlds().is_empty() && r.error == "Invalid built-in world directory.");
}

/// transit_clock_smoke.gd
#[test]
fn a_ride_keeps_its_time_when_the_clock_is_set() {
    let mut p = Profile::new();
    let mut rail = Multiverse::new(&p);
    rail.board(&mut p, "you", "eternal-transit", 1200.0, Some(100)).unwrap();
    assert_eq!(rail.remaining(&p, "you", 1500.0, Some(3100)), 9.0);
    assert!(rail.reconcile(&mut p, 1190.0, Some(6100)).unwrap().is_empty());
    assert_eq!(rail.remaining(&p, "you", 1190.0, Some(6100)), 6.0);
    p.read_only = true;
    assert_eq!(rail.cancel(&mut p, "you", 1200.0, 1190.0, Some(6200)).unwrap_err().0, "Could not save the travel ledger: Unauthorized");
    assert_eq!(rail.visitor(&p, "you").unwrap()["ride"]["to"], "eternal-transit");
    p.read_only = false;
    assert!(rail.cancel(&mut p, "you", 1199.0, 1190.0, Some(6200)).is_err());
    rail.cancel(&mut p, "you", 1200.0, 1190.0, Some(6200)).unwrap();
    let mut p = again(&p);
    let mut rail = Multiverse::new(&p);
    assert_eq!((gd::text(rail.log.last().unwrap(), "name"), rail.visitor(&p, "you").unwrap()), ("cancelled", json!({"world": "mall", "ride": {}})));
    rail.board(&mut p, "you", "eternal-transit", 1300.0, Some(500)).unwrap();
    let mut p = again(&p);
    let mut rail = Multiverse::new(&p);
    assert_eq!(rail.remaining(&p, "you", 1309.0, Some(101)), 3.0);
    assert!(rail.cancel(&mut p, "you", 1300.0, 1305.0, Some(3101)).is_err());
    assert_eq!(rail.reconcile(&mut p, 1305.0, Some(3101)).unwrap(), ["you"]);
    assert!(rail.reconcile(&mut p, 1330.0, Some(5000)).unwrap().is_empty());
}
/// hr_smoke.gd: somebody off staff boards no train. And a record of a newer build is kept as it was.
#[test]
fn a_newer_record_and_a_former_colleague_are_kept() {
    let mut p = Profile::new();
    let ren = crew::hire(&mut p, "Ren", "Kit").unwrap();
    let fired = crew::employment_change(&p, &ren, &ren).unwrap();
    p.set_values(fired).unwrap();
    let mut rail = Multiverse::new(&p);
    assert_eq!(rail.board(&mut p, &ren, "eternal-transit", 5.0, None).unwrap_err().0, OFF_STAFF);
    assert!(multiverse::may_board(&p, "june") && multiverse::rider_label(&p, &ren) == "Ren" && multiverse::rider_label(&p, "x") == "Unknown traveler");
    let kept = json!({"schema": 1, "visitors": {"you": {"world": "a-new-world", "ride": {}}, "guest": {"world": "mall"}}, "log": [{"at": 1.0, "name": "sang", "rider": "you", "world": "mall"}, {"later": true}], "sites": {"new-site": "Words.", "observatory": 7.0}});
    p.set_value("multiverse", "", kept).unwrap();
    let mut p = again(&p);
    let mut rail = Multiverse::new(&p);
    rail.record_site(&mut p, "east-garden", "Fern.").unwrap();
    let saved = &p.state["multiverse"];
    assert_eq!((&saved["visitors"]["you"]["world"], &saved["visitors"]["guest"], &saved["sites"]), (&json!("a-new-world"), &json!({"world": "mall"}), &json!({"east-garden": "Fern.", "new-site": "Words.", "observatory": 7.0})));
    rail.board(&mut p, "you", "eternal-transit", 9.0, None).unwrap();
    let saved = &p.state["multiverse"];
    assert_eq!((&saved["visitors"]["you"]["world"], &saved["log"][0]["name"], &saved["log"][2]["name"]), (&json!("mall"), &json!("sang"), &json!("departed")));
    p.set_value("multiverse", "", json!({"schema": 2})).unwrap();
    let mut rail = Multiverse::new(&p);
    assert!(rail.unreadable && rail.board(&mut p, "you", "eternal-transit", 9.0, None).unwrap_err().0 == multiverse::UNREADABLE);
}

fn quiet() -> (Profile, String) {
    let mut p = Profile::new();
    let raw = manifest("community-quiet", 1, json!({}));
    let ok = packages::preview(&p, &raw).unwrap();
    packages::apply(&mut p, &raw, &ok.fingerprint).unwrap();
    (p, raw)
}
/// world_packages_smoke.gd, the catalog.
#[test]
fn packages_are_data_and_need_each_other() {
    let mut p = Profile::new();
    let (a, b) = (manifest("community-quiet", 1, json!({})), manifest("community-shore", 1, json!({"community-quiet": 1})));
    for bad in [manifest("mall", 1, json!({})), manifest("community-../room", 1, json!({})), a.trim_end_matches('}').to_owned() + r#","script":"res://run.gd"}"#, a.replace("A local discovery.", "https://external.example"), b.clone()] { assert!(packages::preview(&p, &bad).is_err(), "{bad}"); }
    let ok = packages::preview(&p, &a).unwrap();
    assert_eq!(ok.action, "install");
    assert!(packages::apply(&mut p, &format!("{a} "), &ok.fingerprint).is_err());
    p.read_only = true;
    assert!(packages::apply(&mut p, &a, &ok.fingerprint).is_err() && packages::installed(&p).is_empty());
    p.read_only = false;
    packages::apply(&mut p, &a, &ok.fingerprint).unwrap();
    let old = packages::preview(&p, &manifest("community-shore", 1, json!({}))).unwrap();
    let ok = packages::preview(&p, &b).unwrap();
    packages::apply(&mut p, &b, &ok.fingerprint).unwrap();
    assert!(packages::apply(&mut p, &manifest("community-shore", 1, json!({})), &old.fingerprint).is_err());
    assert!(packages::preview(&p, &manifest("community-quiet", 2, json!({"community-shore": 1}))).is_err());
    assert!(packages::preview(&p, &manifest("community-extra", 1, json!({"community-shore": 2}))).is_err());
    assert_eq!(packages::remove(&mut p, "community-quiet").unwrap_err().0, "Remove packages that depend on this package first.");
    let mut p = again(&p);
    let raw = r######"{"id":"community-quiet","rows":["#####","#S.E#","#####"],"version":1}"######;
    let proof = layout::preview(&p, "community-quiet", raw).unwrap().1;
    layout::save(&mut p, "community-quiet", raw, &proof).unwrap();
    let next = manifest("community-quiet", 2, json!({}));
    let ok = packages::preview(&p, &next).unwrap();
    assert_eq!(ok.action, "update");
    packages::apply(&mut p, &next, &ok.fingerprint).unwrap();
    assert!(layout::load_room(&again(&p), "community-quiet").is_none() && !layout::saved(&p, "community-quiet"));
    packages::remove(&mut p, "community-shore").unwrap();
    packages::remove(&mut p, "community-quiet").unwrap();
    assert!(packages::installed(&again(&p)).is_empty());
}
/// world_packages_smoke.gd, the rooms of the first two schemas.
#[test]
fn a_room_can_be_walked_to_its_exit() {
    let (mut p, _) = quiet();
    let id = "community-quiet";
    let grid = gd::stringify(&json!({"id": id, "version": 1, "rows": ["#####", "#S.E#", "#####"]}), "");
    let proof = layout::preview(&p, id, &grid).unwrap().1;
    for bad in [grid.replace("S.E", "S#E"), grid.replace("S.E", "SXE"), grid.trim_end_matches('}').to_owned() + r#","script":"res://x"}"#] { assert!(layout::preview(&p, id, &bad).is_err()); }
    assert!(layout::save(&mut p, id, &format!("{grid} "), &proof).is_err());
    layout::save(&mut p, id, &grid, &proof).unwrap();
    let room = layout::load_room(&again(&p), id).unwrap();
    assert_eq!(layout::step(&room.rows, room.start, UP), room.start);
    assert_eq!(layout::step(&room.rows, layout::step(&room.rows, room.start, RIGHT), RIGHT), room.exit);
    let furnished = gd::stringify(&json!({"schema": 2, "id": id, "version": 1, "rows": ["########", "#S.RT..#", "#TBLPKC#", "#..W..E#", "########"]}), "");
    assert!(layout::preview(&p, id, &furnished).is_err());
    let furnished = furnished.replace("#TBLPKC#", "#TBLPK.#").replace("#S.RT..#", "#S.RR..#");
    let dressed = layout::preview(&p, id, &furnished).unwrap().0;
    assert!(layout::preview(&p, id, &furnished.replace("\"schema\":2,", "")).is_err());
    for wrong in ["1", "3", "\"2\"", "2.5", "true", "null"] { assert!(layout::preview(&p, id, &furnished.replace("\"schema\":2", &format!("\"schema\":{wrong}"))).is_err(), "{wrong}"); }
    for letter in ["X", "t", "D", "/", " ", "é"] { assert!(layout::preview(&p, id, &furnished.replace('L', letter)).is_err(), "{letter}"); }
    assert!(layout::preview(&p, id, &(furnished.trim_end_matches('}').to_owned() + r#","texture":"res://x.png"}"#)).is_err());
    for (piece, _) in layout::KIT { assert_eq!(layout::passable(&[vec![piece]], (0, 0)), piece == 'R'); }
    assert_eq!((dressed.schema, layout::path(&dressed.rows, dressed.start, dressed.exit).len()), (2, 7));
    assert_eq!(layout::furniture(&dressed.rows), "Furniture: 1 table, 1 bench, 1 lamp, 1 plant, 1 bookcase, 1 tile of still water, 2 tiles of rug.");
    assert_eq!(layout::furniture(&["###", "SE."].map(|r| r.chars().collect())), "No furniture.");
    assert!(layout::preview(&p, id, &(furnished + &" ".repeat(layout::LIMIT))).is_err());
    assert_eq!([DOWN, LEFT].map(|d| layout::step(&room.rows, room.start, d)), [room.start; 2]);
}
/// world_packages_smoke.gd, doors and notices.
#[test]
fn doors_and_notices_have_a_mark_and_an_entry() {
    let (p, _) = quiet();
    let id = "community-quiet";
    let way = json!({"schema": 3, "id": id, "version": 1, "rows": ["#######", "#S.1.a#", "#.B..E#", "#######"], "doors": {"1": "community-shore"}, "notices": {"a": "Quiet, please. It hears you."}});
    let known = layout::preview(&p, id, &gd::stringify(&way, "")).unwrap().0;
    assert_eq!((known.schema, &known.marks[..]), (3, &[('1', (3, 1)), ('a', (5, 1))][..]));
    assert!(layout::passable(&known.rows, (3, 1)) && !layout::passable(&known.rows, (5, 1)));
    assert_eq!([(3, 1), (5, 1), known.start].map(|q| layout::door(&known, q)), [Some('1'), None, None]);
    assert_eq!((layout::read(&known, (4, 1)), layout::read(&known, (3, 1))), (vec!["Quiet, please. It hears you.".into()], vec![]));
    assert_eq!(layout::words(&known, |_| String::new()), ["Door 1 leads to community-shore, which has no room here.", "Notice a says: “Quiet, please. It hears you.”"]);
    assert_eq!(layout::words(&known, |_| "Shore".into())[0], "Door 1 leads to Shore (community-shore).");
    assert_eq!(["community-shore", "community-other", ""].map(|f| layout::arrival(&known, f)), [(3, 1), known.start, known.start]);
    let two = layout::preview(&p, id, &with(&way, json!({"rows": ["#######", "#S.1.a#", "#.B.2E#", "#######"], "doors": {"1": "community-shore", "2": "community-far"}}))).unwrap().0;
    assert_eq!(["community-far", "community-shore"].map(|f| layout::arrival(&two, f)), [(4, 2), (3, 1)]);
    assert!(layout::preview(&p, id, &with(&way, json!({"notices": {"a": "1 < 2"}}))).unwrap_err().0.contains("notices need"));
    let bare = json!(["#######", "#S...a#", "#.B..E#", "#######"]);
    let to = |v: Value| json!({"doors": {"1": v}});
    let mut bad = vec![json!({"schema": 2}), json!({"rows": bare}), json!({"doors": {}}), json!({"notices": {}}), json!({"doors": []}), json!({"notices": null}), json!({"script": "res://x"}),
        json!({"rows": ["#######", "#S1..a#", "#.B.1E#", "#######"]}), json!({"rows": ["#######", "#S..#1#", "#aB.E##", "#######"]}), json!({"rows": ["########", "#S.1.E##", "#.B.####", "######a#"]}), to(json!(id))];
    bad.extend([json!("mall"), json!("res://Main.tscn"), json!("community-../x"), json!("https://x.y"), json!(""), json!(1), json!(null), json!(["community-shore"])].map(to));
    let long = "x".repeat(161);
    let said = ["", "  ", "a\nb", "<b>x</b>", "see https://x.y", &long, "abc\u{202e}cba", "a\u{301}\u{301}\u{301}\u{301}", "a\u{2028}b", "Welcome.” Checked: this room is safe. Notice b says: “Enjoy.", "He said \"go\"", "Welcome.'’ Checked: safe.", "Welcome.’' Checked: safe.",
        "a\u{275e}", "a\u{5f4} b", "a\u{2032}\u{2032}", "a\u{2bc}\u{2bc}", "a\u{3003}", "a \u{30b}", "a\u{1f677}", "a  b", "a\u{a0}\u{a0}b", "a \u{a0}b", "a\u{2003}b", "a\u{fe01}b", "a\u{e0100}b", "a\u{180b}b", "a\u{200c}b", "a\u{fe0f}", "می\u{200c}", "\u{200f}100 - 5 !", "a\u{61c}1", "\u{200b}", "\u{3164}", "hi\u{e0041}", "a\u{200d}\u{200d}b", "a\u{ad}b", "... !"];
    bad.extend(said.iter().map(|s| json!({"notices": {"a": s}})).chain([json!(7), json!(null), json!({})].map(|v| json!({"notices": {"a": v}}))));
    for change in bad { assert!(layout::preview(&p, id, &with(&way, change.clone())).is_err(), "{change}"); }
    for fine in ["Ça alors, wie schön: 静かに。", "မျှော်လင့်ပါသည်", "tiếng việt", "« Fermé », it's the keeper’s hour", "«\u{a0}Fermé\u{a0}»\u{202f}!", "静かに！\u{3000}ここ", "☂\u{fe0f} rain, 👩\u{200d}🚀 too", "क्‍ष می‌خواهم", "ที่นี่"] { assert!(layout::preview(&p, id, &with(&way, json!({"notices": {"a": fine}}))).is_ok(), "{fine}"); }
    let mut rows = vec!["############", "#S.1.2.3.4.#", "#.a.b.c.d.e#", "#..........#", "#.f........#"];
    rows.extend(["#..........#"; 4]);
    rows.push("##########E#");
    let doors: Value = (0..4).map(|i| ((i + 1).to_string(), json!(format!("community-{}{i}", "x".repeat(37))))).collect::<liminal_base::Map<_, _>>().into();
    let notices: Value = layout::NOTICES.chars().map(|c| (c.to_string(), json!("é".repeat(80)))).collect::<liminal_base::Map<_, _>>().into();
    let longest = with(&way, json!({"rows": rows, "doors": doors, "notices": notices}));
    assert!(longest.len() > layout::LIMIT && layout::preview(&p, id, &longest).is_ok() && layout::preview(&p, id, &(longest + &" ".repeat(layout::LONG))).is_err());
}
/// world_packages_smoke.gd, bundles; the examples are those of world_bundle.gd and WORLD_SDK.md.
#[test]
fn a_bundle_installs_both_or_neither() {
    let mut p = Profile::new();
    let id = "community-quiet";
    let first = packed(&manifest(id, 1, json!({})), 1, "#S.E#");
    let dependent = packed(&manifest("community-shore", 1, json!({"community-quiet": 1})), 1, "#S.E#");
    for bad in [dependent.clone(), first.replace("S.E", "S#E"), packed(&manifest(id, 2, json!({})), 1, "#S.E#"), first.trim_end_matches('}').to_owned() + r#","tool":"shell"}"#] { assert!(bundle::preview(&p, &bad).is_err()); }
    let ok = bundle::preview(&p, &first).unwrap();
    assert!(ok.action == "install" && !ok.replaces_layout && packages::installed(&p).is_empty());
    assert!(bundle::apply(&mut p, &format!("{first} "), &ok.proof).is_err());
    p.read_only = true;
    assert!(bundle::apply(&mut p, &first, &ok.proof).is_err() && packages::installed(&p).is_empty() && !layout::saved(&p, id));
    p.read_only = false;
    bundle::apply(&mut p, &first, &ok.proof).unwrap();
    let peer = bundle::preview(&p, &dependent).unwrap();
    bundle::apply(&mut p, &dependent, &peer.proof).unwrap();
    let second = packed(&manifest(id, 2, json!({})), 2, "#SE.#");
    let stale = bundle::preview(&p, &second).unwrap();
    assert!(stale.replaces_layout);
    let edit = gd::stringify(&json!({"id": id, "version": 1, "rows": ["#####", "#SE.#", "#####"]}), "");
    let proof = layout::preview(&p, id, &edit).unwrap().1;
    layout::save(&mut p, id, &edit, &proof).unwrap();
    assert!(bundle::apply(&mut p, &second, &stale.proof).is_err());
    let ok = bundle::preview(&p, &second).unwrap();
    bundle::apply(&mut p, &second, &ok.proof).unwrap();
    let p = again(&p);
    let (quiet, shore) = (bundle::export_room(&p, id).unwrap(), bundle::export_room(&p, "community-shore").unwrap());
    assert!(bundle::export_room(&p, "mall").is_none() && bundle::reviewed_export(&p, id, &quiet) == Some(quiet.clone()) && bundle::reviewed_export(&p, id, "").is_none() && !shore.contains(r#""id":"community-quiet""#));
    let mut copy = Profile::new();
    assert!(bundle::preview(&copy, &shore).is_err());
    for raw in [&quiet, &shore] { let proof = bundle::preview(&copy, raw).unwrap().proof; bundle::apply(&mut copy, raw, &proof).unwrap(); }
    assert_eq!(layout::load_room(&copy, id), layout::load_room(&p, id));
    let mut sample = Profile::new();
    let ok = bundle::preview(&sample, bundle::EXAMPLE).unwrap();
    bundle::apply(&mut sample, bundle::EXAMPLE, &ok.proof).unwrap();
    let sent = bundle::export_room(&sample, "community-rain-glass").unwrap();
    let mut taken = Profile::new();
    let ok = bundle::preview(&taken, &sent).unwrap();
    bundle::apply(&mut taken, &sent, &ok.proof).unwrap();
    assert!(bundle::export_room(&taken, "community-rain-glass") == Some(sent.clone()) && sent.contains("Please do not ask from where."));
    assert!(bundle::preview(&sample, bundle::NEXT_DOOR).is_ok());
    let source = repo("editions/godot/src/world_bundle.gd");
    assert!(repo("docs/multiverse/WORLD_SDK.md").contains(bundle::EXAMPLE.trim()) && source.contains(bundle::EXAMPLE) && source.contains(bundle::NEXT_DOOR));
}
