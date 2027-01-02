use super::*;
use crate::city::City;
use crate::panels::tests::{words, Glass};
use liminal_base::clock::Clock;
use liminal_city::generate::directory;
use liminal_city::spaces::space_at;
use liminal_city::walk::RADIUS;

const NOON: liminal_city::atmosphere::When = liminal_city::atmosphere::When { year: 2026, month: 12, day: 30, hour: 12, minute: 0 };
fn desk() -> Desk { Desk::throwaway(Clock::fixed(1_797_000_000_000)).unwrap() }
fn edits(d: &Desk) -> liminal_city::schema::Edits { store(d).unwrap().read().unwrap().edits }
/// Free ground of a block with no named building in it.
fn ground(d: &mut Desk) -> (f64, f64) {
    let seed = store(d).unwrap().read().unwrap().seed;
    for n in 5..40 {
        let b = block_of(&seed, n, 6, None);
        if b.buildings.iter().any(|b| b.origin == Origin::Landmark) { continue; }
        block(d, (n, 6), json!({ "pattern": "park" }), "x").unwrap();
        return ((n * CHUNK + 36) as f64, (6 * CHUNK + 36) as f64);
    }
    unreachable!()
}
fn first<'a>(all: &'a [Building], f: impl Fn(&Building) -> bool) -> &'a Building { all.iter().find(|b| f(b)).unwrap() }
fn all(d: &Desk) -> Vec<Building> { let s = store(d).unwrap().read().unwrap(); directory(&s.seed, Some(&s.edits)) }

#[test]
fn a_building_is_placed_changed_moved_saved_and_taken_away() {
    let mut d = desk();
    let at = ground(&mut d);
    let kind = templates().next().unwrap();
    assert_eq!(place(&mut d, kind.id, " ", at).unwrap(), "Building placed.");
    let b = first(&all(&d), |b| b.origin == Origin::User).clone();
    assert_eq!((b.name.as_str(), b.w, b.d), (kind.label, kind.w, kind.d));
    assert!(place(&mut d, kind.id, "Another", at).is_err(), "two buildings do not stand in one place");
    assert!(place(&mut d, "type:plugin.a.b", "x", at).is_err() && place(&mut d, "nothing", "x", at).is_err());
    let floors = b.floors.to_string();
    assert_eq!(alter(&mut d, &b, [&b.name, &b.style, &floors, "", ""]).unwrap(), "Nothing was changed.");
    alter(&mut d, &b, ["Lantern House", "glass", "4", "library", "memory"]).unwrap();
    assert!(alter(&mut d, &b, [&b.name, &b.style, "many", "", ""]).is_err());
    let b = first(&all(&d), |x| x.id == b.id).clone();
    assert_eq!((b.name.as_str(), b.style.as_str(), b.floors, opens_words(&b)), ("Lantern House", "glass", 4, PANELS.iter().find(|p| p.0 == "memory").unwrap().2.to_owned()));
    assert_eq!(shift(&mut d, &b, (0, STEP), "South").unwrap(), "Lantern House moved 2 m south.");
    turn(&mut d, &b).unwrap();
    let now = first(&all(&d), |x| x.id == b.id).clone();
    assert_eq!((now.z, now.rot), (b.z + 2, (b.rot + 1) % 4));
    // As a file, and placed from it.
    let dir = d.root.with_file_name(format!("{}-files", d.root.file_name().unwrap().to_string_lossy()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("house.json").to_string_lossy().into_owned();
    save_building(&mut d, &b.id, &file).unwrap();
    assert_eq!(save_building(&mut d, &b.id, &file).unwrap_err().0, "Choose a new file name; nothing was overwritten.");
    assert!(save_building(&mut d, &b.id, "house.json").is_err(), "a path is whole");
    remove(&mut d, &now).unwrap();
    assert!(edits(&d).buildings.is_empty());
    place_file(&mut d, &file, at).unwrap();
    let again = first(&all(&d), |b| b.origin == Origin::User).clone();
    assert!(again.id != b.id && again.name == "Lantern House" && again.app.is_none(), "a template carries no app");
    // The layout as a file.
    let file = dir.join("city.json").to_string_lossy().into_owned();
    save_layout(&mut d, &file).unwrap();
    clear(&mut d).unwrap();
    assert!(edits(&d).buildings.is_empty());
    assert_eq!(load_layout(&mut d, &file).unwrap(), "Layout loaded.");
    assert_eq!(edits(&d).buildings.len(), 1);
    std::fs::write(dir.join("odd.json"), [0xff, 0xfe, 0x00]).unwrap();
    assert_eq!(load_layout(&mut d, &dir.join("odd.json").to_string_lossy()).unwrap_err().0, "That file is not text. Nothing was changed.");
    std::fs::write(dir.join("big.json"), vec![b' '; limit("templateBytes") as usize + 1]).unwrap();
    assert_eq!(place_file(&mut d, &dir.join("big.json").to_string_lossy(), at).unwrap_err().0, "Choose a building template file under 64 KB.");
    std::fs::remove_dir_all(dir).unwrap();
    for e in examples() { example(&mut d, e.id).unwrap(); }
    seed(&mut d, "another").unwrap();
    assert_eq!(store(&d).unwrap().read().unwrap().seed, "another");
}
#[test]
fn streets_blocks_and_districts_are_arranged() {
    let mut d = desk();
    let (x, z) = ground(&mut d);
    let on = (x as i64 / CHUNK, z as i64 / CHUNK);
    assert_eq!(add_part(&mut d, "bench", (x + 0.4, z), "1").unwrap(), "Part placed.");
    assert_eq!(add_part(&mut d, "road_piece", (x + 1.0, z + 7.0), "0").unwrap(), "Piece laid.");
    let e = edits(&d);
    assert_eq!((e.props[0].x, e.props[0].rot, e.props[1].x % 4, e.props[1].z % 4), (x as i64, 1, 0, 0));
    assert!(add_part(&mut d, "sofa", (x, z), "0").is_err(), "furniture does not stand in the street");
    remove_part(&mut d, &e.props[0].id).unwrap();
    assert!(remove_part(&mut d, &e.props[0].id).is_err());
    block(&mut d, on, json!({ "street": "walk" }), "x").unwrap();
    assert!(edits(&d).blocks.get(&format!("{},{}", on.0, on.1)).is_some_and(|b| b.walk));
    block(&mut d, on, Value::Null, "x").unwrap();
    assert!(edits(&d).blocks.is_empty());
    let id = district_at(60, 60).id;
    assert_eq!(name_district(&mut d, &id, "Saltmarsh", "stacks").unwrap(), "District saved. Its blocks are built as archives now; what you placed stayed.");
    assert_eq!(edits(&d).districts.get(&id).map(|o| (o.name.clone(), o.zone.clone())), Some(("Saltmarsh".into(), Some("stacks".into()))));
    free_district(&mut d, &id).unwrap();
    assert!(name_district(&mut d, "central", "x", "").is_err());
}
#[test]
fn a_room_is_furnished_where_you_stand_and_you_stay_in_it() {
    let mut d = desk();
    let b = first(&all(&d), |b| interior(b).is_some_and(|r| r.w > 10.0)).clone();
    let s0 = store(&d).unwrap().read().unwrap();
    let mut c = City::at(&s0.seed, NOON);
    c.open_saved(&s0.seed, s0.edits.clone());
    c.enter(&b);
    let room = c.room().unwrap().clone();
    // The first spot of the room that takes a lamp.
    let spot = (2..(room.w * 2.0) as i64).flat_map(|x| (2..(room.d * 2.0) as i64).map(move |z| (x as f64 / 2.0, z as f64 / 2.0))).find(|s| furnish(&mut d, &b.id, "floor_lamp", *s, "0").is_ok()).unwrap();
    let mine = || room_pieces(&room_of(&s0.seed, Some(&edits(&d)), &b).unwrap()).into_iter().find(|p| p.own).unwrap();
    let p = mine();
    assert_eq!((p.x, p.z), spot);
    let e = edits(&d);
    c.open_saved(&s0.seed, e);
    assert_eq!(c.room_building(), Some(b.id.as_str()), "a change does not put the walker out of the room");
    assert!(c.room().unwrap().parts.iter().any(|p| p.own.is_some()) && !c.solid(c.me.x, c.me.z, RADIUS));
    let here = Here::read(&c.here().json());
    assert_eq!(here, c.here());
    assert!(here.room.as_ref().is_some_and(|r| r.0 == b.id && (r.1.0 * 2.0).fract() == 0.0) && space_at(&s0.seed, None, &liminal_city::interior::To::Room(b.id.clone())).is_some());
    turn_piece(&mut d, &b.id, &p).unwrap();
    take_piece(&mut d, &b.id, &p).unwrap();
    assert!(edits(&d).rooms.is_empty());
    let bare = room_of(&s0.seed, None, &b).unwrap();
    let door = room_pieces(&bare).into_iter().find(|p| p.fixed.is_some()).unwrap();
    assert!(take_piece(&mut d, &b.id, &door).is_err(), "a door stays");
    let loose = room_pieces(&bare).into_iter().find(|p| p.fixed.is_none()).unwrap();
    take_piece(&mut d, &b.id, &loose).unwrap();
    clear_room(&mut d, &b.id).unwrap();
    assert!(edits(&d).rooms.is_empty());
}
#[test]
fn a_model_is_checked_stood_and_stops_the_walker() {
    let mut d = desk();
    let (x, z) = ground(&mut d);
    let dir = d.root.with_file_name(format!("{}-models", d.root.file_name().unwrap().to_string_lossy()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = |n: &str| dir.join(n).to_string_lossy().into_owned();
    std::fs::write(path("My (odd) bench.GLB"), liminal_city::glb::part_to_glb("bench", &[]).unwrap()).unwrap();
    std::fs::write(path("no.glb"), b"not a model").unwrap();
    assert!(import_model(&mut d, &path("no.glb")).is_err() && import_model(&mut d, &path("none.glb")).is_err() && import_model(&mut d, &path("")).is_err());
    import_model(&mut d, &path("My (odd) bench.GLB")).unwrap();
    let m = Value::Object(store(&d).unwrap().models().unwrap().remove(0));
    let (id, name) = (s(&m, "id").to_owned(), s(&m, "name").to_owned());
    assert_eq!(name, "My  odd  bench");
    stand_model(&mut d, &id, &name, (x, z), "200").unwrap();
    assert!(delete_model(&mut d, &id, &name).is_err(), "it stands in the city");
    let saved = store(&d).unwrap().read().unwrap();
    let mut c = City::at(&saved.seed, NOON);
    c.open_saved(&saved.seed, saved.edits.clone());
    assert!(!c.world.model_at(x, z, RADIUS) && c.world.models_stand().is_empty(), "a model that was not read is not there");
    c.world.models.insert(id.clone(), store(&d).unwrap().model_mesh(&id.as_str().into()).unwrap().size);
    assert!(c.solid(x, z, RADIUS) && !c.world.model_at(x, z + 6.0, RADIUS));
    assert_eq!(c.world.models_stand()[&id][0][3], 2.0, "at double size");
    take_model(&mut d, &saved.edits.models[0].id).unwrap();
    delete_model(&mut d, &id, &name).unwrap();
    std::fs::remove_dir_all(dir).unwrap();
}
#[test]
fn an_agent_is_dressed_and_undressed() {
    let mut d = desk();
    let agent = "ada-1".to_owned();
    let hat = wear_names("hats")[1].0.clone();
    assert_eq!(dress(&mut d, &agent, "Ada", ["2", "", &hat]).unwrap(), "Ada is dressed as you chose.");
    let w = edits(&d).wear.get(&agent).cloned().unwrap();
    assert_eq!((w.top, w.bottom, w.hat), (Some(2), None, Some(hat)));
    dress(&mut d, &agent, "Ada", ["", "", ""]).unwrap();
    assert!(edits(&d).wear.is_empty() && dress(&mut d, &agent, "Ada", ["99", "", ""]).is_err());
}
#[test]
fn the_tools_know_where_the_walker_stands() {
    let mut d = desk();
    let (x, z) = ground(&mut d);
    let mut g = Glass::new();
    crate::panels::tests::ALL_OPEN.with(|o| o.set(true));
    g.draw("city", Some(&mut d), vec![]);
    g.panels.tell("city.here", Here { at: (x, z), ahead: (x, z - 3.0), room: None }.json());
    g.press("city", &mut d, "Place the part in front of me");
    assert_eq!((g.say.as_str(), edits(&d).props[0].z), ("Part placed.", z as i64 - 3));
    let seen = words(&g.draw("city", Some(&mut d), vec![]));
    assert!(seen.contains(&format!("You stand on block {}, 6 in", x as i64 / CHUNK)) && seen.contains("Placed on this block:"));
    crate::panels::tests::ALL_OPEN.with(|o| o.set(false));
}
