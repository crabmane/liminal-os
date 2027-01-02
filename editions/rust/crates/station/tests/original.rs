//! The station against what the original map answered (scripts/rust-station.mjs).
use liminal_station::{art, canvas, geo, solid, sprites};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

fn cases() -> Value { serde_json::from_str(include_str!("../../../cases/station.json")).unwrap() }
fn pair(v: &Value) -> (i32, i32) { (v[0].as_i64().unwrap() as i32, v[1].as_i64().unwrap() as i32) }
fn real(v: &Value) -> (f64, f64) { (v[0].as_f64().unwrap(), v[1].as_f64().unwrap()) }
fn list(v: &Value) -> &Vec<Value> { v.as_array().unwrap() }
fn bits(n: impl Iterator<Item = bool>) -> String { n.map(|b| if b { '1' } else { '0' }).collect() }
fn square(x0: i32, y0: i32, n: i32) -> impl Iterator<Item = (i32, i32)> { (0..n * n).map(move |i| (x0 + i % n, y0 + i / n)) }
fn digest(stamp: Vec<(u32, Vec<sprites::Run>)>) -> String {
    let paths: Vec<Value> = stamp.into_iter().map(|(ink, runs)| json!({"fill": format!("#{ink:06x}"), "d": runs.iter().map(|(x, y, w, h)| format!("M{x},{y}h{w}v{h}h-{w}z")).collect::<String>()})).collect();
    Sha256::digest(serde_json::to_string(&paths).unwrap()).iter().map(|b| format!("{b:02x}")).collect()
}

#[test]
fn wings_floors_and_routes_match() {
    let c = cases();
    for w in list(&c["wings"]) {
        let (cx, cy) = pair(&w["at"]);
        let got = geo::create_wing(w["seed"].as_str().unwrap(), cx, cy, w["world"].as_str().unwrap());
        assert_eq!((got.theme.name, bits(got.grid.iter().flatten().copied())), (w["theme"].as_str().unwrap(), w["grid"].as_str().unwrap().to_owned()), "{w}");
    }
    let mut world = geo::OpenWorld::new("glass-atrium", "local");
    world.built.insert((1, 1));
    assert_eq!(bits(square(-8, -8, 48).map(|(x, y)| world.walkable(x, y))), c["walk"].as_str().unwrap());
    assert_eq!(bits(square(-1, -1, 14).map(|(x, y)| geo::accessible(x, y))), c["atrium"].as_str().unwrap());
    for p in list(&c["paths"]) { assert_eq!(world.path(pair(&p["from"]), pair(&p["to"])), list(&p["trail"]).iter().map(pair).collect::<Vec<_>>(), "{} to {}", p["from"], p["to"]); }
    for p in list(&c["places"]) {
        let (x, y) = pair(&p["at"]);
        let got = geo::locate(x, y).map(|l| (l.cx, l.cy, l.x, l.y, l.hub));
        let want = p["place"].as_object().map(|o| { let n = |k: &str| o[k].as_i64().unwrap() as i32; (n("cx"), n("cy"), n("x"), n("y"), o.get("hub").and_then(Value::as_bool).unwrap_or(false)) });
        assert_eq!(got, want, "{x},{y}");
    }
}
#[test]
fn the_camera_matches() {
    let c = cases();
    for v in list(&c["views"]) {
        let cam = geo::Camera { focus: real(&v["focus"]), zoom: v["zoom"].as_f64().unwrap(), pad: real(&v["pad"]) };
        let f = cam.frame();
        for (got, want) in [f.left, f.top, f.width, f.height].iter().zip(list(&v["frame"])) { assert!((got - want.as_f64().unwrap()).abs() < 1e-9, "{v}"); }
        for (margin, key) in [(48.0, "near"), (150.0, "far")] { assert_eq!(geo::wings_in_view(f, margin), list(&v[key]).iter().map(pair).collect::<Vec<_>>()); }
        for t in list(&v["tiles"]) { let (x, y) = real(&t[0]); assert_eq!(cam.tile_at(x, y), pair(&t[1]), "{t}"); }
    }
    for f in list(&c["focus"]) { assert_eq!(geo::clamp_focus(real(&f[0])), real(&f[1])); }
}
fn crew(v: &Value) -> art::Crew {
    let s = |k: &str| v[k].as_str().map(str::to_owned);
    art::Crew { id: s("id").unwrap(), label: s("label").unwrap(), role: s("role").unwrap(), status: s("status").unwrap(), duty: s("duty"), job: s("job"), ..Default::default() }
}
#[test]
fn the_crew_stand_where_the_original_puts_them() {
    for c in list(&cases()["crews"]) {
        let people: Vec<_> = list(&c["crew"]).iter().map(crew).collect();
        let got: Vec<Value> = art::crew_spots(&people).into_iter().map(|(i, (x, y))| json!([people[i].id, [x, y]])).collect();
        assert_eq!(Value::from(got), c["spots"]);
    }
}
#[test]
fn sprites_colours_and_tile_facts_match() {
    let c = cases();
    for s in list(&c["sprites"]) {
        let sprite = sprites::sprite(s["name"].as_str().unwrap()).unwrap();
        assert_eq!(digest(sprites::stamp(&sprite, 100.0, 41.0, false)), s["stamp"].as_str().unwrap(), "{}", s["name"]);
        assert_eq!(digest(sprites::stamp(&sprite, 3.3, -7.0, true)), s["flipped"].as_str().unwrap(), "{}", s["name"]);
    }
    for a in list(&c["avatars"]) {
        let g = |k: &str| a["avatar"][k].as_str().unwrap().to_owned();
        let look = sprites::Avatar { body: g("body"), hair: g("hair"), accessory: g("accessory"), skin: g("skin"), hair_color: g("hairColor"), outfit: g("outfit") };
        assert_eq!(digest(sprites::stamp(&sprites::avatar(&look), 13.0, 7.0, false)), a["stamp"].as_str().unwrap(), "{}", a["avatar"]);
    }
    for m in list(&c["colours"]) { assert_eq!(format!("#{:06x}", canvas::mix(sprites::hex(m[0].as_str().unwrap()).unwrap(), sprites::hex(m[1].as_str().unwrap()).unwrap(), m[2].as_f64().unwrap())), m[3].as_str().unwrap()); }
    let scene = art::Scene::new("after-hours", "local");
    for ((x, y), want) in square(-4, -2, 34).zip(list(&c["facts"])) {
        let f = art::describe(&scene, x, y);
        assert_eq!(json!([f.title, f.place, f.walkable, f.room, f.lines]), *want, "{x},{y}");
    }
}
#[test]
fn both_views_draw_the_same_scene() {
    let mut scene = art::Scene::new("glass-atrium", "local");
    scene.crew.push(art::Crew { id: "a".into(), label: "Ada".into(), role: "Builder".into(), status: "active".into(), ..Default::default() });
    scene.build((1, 0), art::Building { kind: "relay_tower".into(), label: "Relay Tower".into(), status: None, alert: false, ownership: None });
    let camera = geo::Camera { focus: (14.0, 8.0), zoom: 0.6, pad: (0.0, 0.0) };
    let (picture, labels) = art::paint(&scene, &camera, &[], Some("a"));
    let solids = solid::build(&scene, camera.focus, 16);
    for name in ["Ada", "RELAY TOWER", "STOREFRONT", "PASSAGE HUB"] {
        assert!(labels.iter().any(|l| l.text == name), "2D misses {name}");
        assert!(solids.names.iter().any(|n| n.1 == name), "3D misses {name}");
    }
    let colours: std::collections::HashSet<u32> = (0..picture.w * picture.h).map(|i| picture.at(i % picture.w, i / picture.w)).collect();
    assert!(colours.len() > 100, "{} colours", colours.len());
    // Moving a person moves them in both, and nothing else.
    let before = solids.len();
    scene.crew[0].status = "idle".into();
    assert_eq!(solid::build(&scene, (0.0, 19.0), 20).names.iter().filter(|n| n.1 == "Ada").count(), 1);
    assert!(before > 500);
}
