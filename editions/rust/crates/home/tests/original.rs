//! The room as it is seen, held to what the original answers (scripts/rust-home.mjs). Long lists are
//! compared as digests over whole tenths of a millimetre, single numbers within one part in 1e9.
use liminal_core::home::{self, catalog, ideas::IDEAS};
use liminal_home::finish::{floor_rects, grain, tone, view_rects, wall_rects, Rect};
use liminal_home::letters::letter_rects;
use liminal_home::pieces::{FLOOR_NAMES, MOODS, PIECES, PROGRAMS, WALL_NAMES};
use liminal_home::plan::{self, draw_piece, draw_plan, lamps_of, light_at, mood, read_plan, Owner, Pose, With};
use liminal_home::room::{hex, Album, Block, Face, Room, Size, Thing};
use liminal_home::scene::{self, build_owner, build_scene, camera_of, hidden_walls, inside_of, pick_thing, place_at, Cam, Lists, Shot, HOME_CAM};
use liminal_home::talk::{goal_of, title_of, Turn};
use serde_json::Value;
use sha2::{Digest, Sha256};

fn cases() -> Value { serde_json::from_str(include_str!("../../../cases/home-scene.json")).expect("the recorded answers") }
fn list(v: &Value) -> &[Value] { v.as_array().expect("a list") }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or_else(|| panic!("a number, not {v}")) }
fn s(v: &Value) -> &str { v.as_str().expect("words") }
fn sha(bytes: &[u8]) -> String { Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect() }
fn digest(values: impl IntoIterator<Item = f64>) -> String { sha(&values.into_iter().flat_map(|v| ((v * 1e4 + 0.1379).floor() as i32).to_le_bytes()).collect::<Vec<_>>()) }
#[track_caller]
fn near(what: &str, got: &[f64], want: &Value) {
    let want: Vec<f64> = list(want).iter().map(n).collect();
    assert_eq!(got.len(), want.len(), "{what}: {got:?} against {want:?}");
    for (a, b) in got.iter().zip(&want) { assert!((a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0), "{what}: {got:?} against {want:?}"); }
}
/// A matrix is kept as 32-bit numbers, so its last digits may differ.
#[track_caller]
fn matrix(what: &str, got: &Shot, want: &Value) {
    near(what, &got.eye, &want["eye"]); near(what, &got.target, &want["target"]);
    for (a, b) in got.view_proj.iter().zip(list(&want["m"])) { assert!((f64::from(*a) - n(b)).abs() <= 2e-6 * n(b).abs().max(1.0), "{what}: {:?} against {}", got.view_proj, want["m"]); }
}
fn face(v: &Value) -> Face { Face { id: s(&v["id"]).into(), a: hex(s(&v["a"])), b: hex(s(&v["b"])) } }
#[track_caller]
fn rects(what: &str, got: &[Rect], want: &Value) {
    assert_eq!(got.len() as u64, want["n"].as_u64().unwrap(), "{what}: how many");
    assert_eq!(digest(got.iter().flat_map(|r| [r.u, r.v, r.su, r.sv, f64::from(r.color) / 1000.0, f64::from(u8::from(r.glow))])), s(&want["sha"]), "{what}");
}
#[track_caller]
fn solids(what: &str, got: &Lists, want: &Value) {
    for (i, (g, w)) in got.iter().zip(list(want)).enumerate() {
        assert_eq!((g.len() / 14) as u64, w["n"].as_u64().unwrap(), "{what}: how many of shape {i}");
        near(&format!("{what}: the first of shape {i}"), &g.iter().take(14).map(|v| f64::from(*v)).collect::<Vec<_>>(), &w["some"]);
        assert_eq!(digest(g.iter().map(|v| f64::from(*v))), s(&w["sha"]), "{what}: shape {i}");
    }
}

#[test]
fn the_tables_fit_the_catalogue_of_the_core() {
    assert_eq!(PIECES.iter().map(|p| p.id).collect::<Vec<_>>(), catalog::CATALOG.iter().map(|p| p.id).collect::<Vec<_>>());
    assert_eq!(MOODS.iter().map(|m| m.id).collect::<Vec<_>>(), catalog::MOODS);
    assert_eq!((WALL_NAMES.len(), FLOOR_NAMES.len()), (catalog::WALLS.len(), catalog::FLOORS.len()));
    for (p, c) in PIECES.iter().zip(catalog::CATALOG) { assert_eq!((p.text.is_some(), p.picture.is_some()), (c.text, c.picture), "{}", p.id); assert!(p.solids.iter().all(|s| !s.2.starts_with('$') || c.colors.iter().any(|k| k.0 == s.2)), "{}", p.id); }
    for p in PROGRAMS { assert_eq!(p.icon.len(), 256, "{}", p.id); }
}
#[test]
fn walls_floors_windows_and_letters() {
    let c = cases();
    for t in list(&c["tones"]) { assert_eq!(tone(hex(s(&t[0])), n(&t[1])), hex(s(&t[2]))); }
    for g in list(&c["grains"]) { let a: Vec<f64> = list(&g[0]).iter().map(n).collect(); let at = |i: usize| a.get(i).copied().unwrap_or(0.0); assert!((grain(at(0), at(1), at(2)) - n(&g[1])).abs() < 1e-9); }
    for w in list(&c["walls"]) { rects(&format!("wall {} {}", w["id"], w["l"]), &wall_rects(&face(w), n(&w["l"]), n(&w["h"])), w); }
    for f in list(&c["floors"]) { rects(&format!("floor {} {}", f["id"], f["w"]), &floor_rects(&face(f), n(&f["w"]), n(&f["d"])), f); }
    for v in list(&c["views"]) { rects(&format!("view {} {}", v["id"], v["w"]), &view_rects(s(&v["id"]), n(&v["w"]), n(&v["h"]), n(&v["seed"])), v); }
    for l in list(&c["letters"]) {
        let got = letter_rects(s(&l["text"]), n(&l["w"]), n(&l["h"]));
        assert_eq!(got.len() as u64, l["n"].as_u64().unwrap(), "{}", l["text"]);
        if let Some(first) = got.first() { near(s(&l["text"]), first, &l["first"]); }
        assert_eq!(digest(got.into_iter().flatten()), s(&l["sha"]), "{}", l["text"]);
    }
}
#[test]
fn every_piece_alone() {
    let c = cases();
    for p in list(&c["pieces"]).iter().enumerate().map(|(i, p)| (i, p)) {
        let (i, p) = p;
        let own = [("$a".to_owned(), 0x3fb5c4)];
        let (w, h, rgba) = draw_piece(s(&p["id"]), if i % 5 == 0 { &own } else { &[] }, p["rot"].as_u64().unwrap() as u8, p["side"].as_u64().unwrap() as usize, 44.0).expect("a piece");
        assert_eq!((w as u64, h as u64), (p["w"].as_u64().unwrap(), p["h"].as_u64().unwrap()), "{}", p["id"]);
        assert_eq!(sha(&rgba), s(&p["sha"]), "{}", p["id"]);
    }
    assert_eq!(list(&c["pieces"]).len(), PIECES.len());
}
fn pose(v: &Value) -> Pose { match s(v) { "walk" => Pose::Walk, "sit" => Pose::Sit, "lie" => Pose::Lie, _ => Pose::Stand } }
#[test]
fn every_room_flat_in_3d_and_under_the_pointer() {
    let c = cases();
    let album: Vec<Album> = list(&c["album"]).iter().map(Album::read).collect();
    for (i, want) in list(&c["shown"]).iter().enumerate() {
        let name = s(&want["name"]);
        assert_eq!(home::valid_room(&want["room"]).expect("a room the core takes"), want["room"], "{name}");
        let room = Room::read(&want["room"]).expect("a room");
        let lv = room.levels();
        let id = |i: usize| room.things[i].id.clone();
        let core = home::levels(&want["room"]).expect("levels");
        for (id_, y, under) in list(&want["levels"]).iter().map(|l| (s(&l[0]), n(&l[1]), l[2].as_str())) {
            let at = room.at(id_).expect("a thing");
            assert!((lv[at].y - y).abs() < 1e-9 && lv[at].under.map(id).as_deref() == under, "{name}: {id_}");
            assert!(core.iter().any(|l| l.id == id_ && l.y == lv[at].y), "{name}: the core has it lower or higher");
        }
        for (k, b) in list(&want["stand"]).iter().enumerate() {
            let k = k as f64;
            let got = room.blocked(0.2 + k * 0.31 % room.size.w, 0.3 + k * 0.53 % room.size.d, home::WALKER, &[]);
            assert_eq!(got.map(|b| match b { Block::Wall => "wall".to_owned(), Block::Thing(i) => id(i) }).as_deref(), b.as_str(), "{name}: standing at {k}");
        }
        let (cam, shift) = (&want["cam"], if i % 4 == 1 { 0.28 } else { 0.0 });
        let shot = camera_of(Cam { yaw: n(&cam["yaw"]), tilt: n(&cam["tilt"]), zoom: n(&cam["zoom"]), x: n(&cam["x"]), z: n(&cam["z"]) }, 1.6, room.size, shift);
        matrix(name, &shot, &want["camera"]);
        near(name, &shot.forward, &want["camera"]["forward"]);
        let hidden = hidden_walls(room.size, shot.eye);
        assert_eq!((0..4).filter(|i| hidden[*i]).collect::<Vec<_>>(), list(&want["hidden"]).iter().map(|v| v.as_u64().unwrap() as usize).collect::<Vec<_>>(), "{name}");
        let screen = want["screen"].as_str().map(hex);
        let ghost = (!want["ghost"].is_null()).then(|| Thing::read(&want["ghost"]).expect("a thing in the hand"));
        let with = With { pictures: &album, screen };
        let made = build_scene(&room, scene::Ask { with, hidden, roof: want["roof"] == true, ghost: ghost.as_ref(), chosen: want["chosen"].as_str() });
        solids(name, &made, &want["lists"]);
        let w = &want["who"];
        let who = Owner { x: n(&w["x"]), z: n(&w["z"]), y: n(&w["y"]), yaw: n(&w["yaw"]), pose: pose(&w["pose"]), stride: n(&w["stride"]) };
        solids(&format!("{name}: the owner"), &build_owner(&room, &lv, &who, screen), &want["owner"]);
        let lamps = lamps_of(&room, &lv, screen);
        assert_eq!(lamps.len(), list(&want["lamps"]).len(), "{name}");
        for (l, w) in lamps.iter().zip(list(&want["lamps"])) { near(name, &[l.x, l.y, l.z, l.reach, l.power, l.rgb[0], l.rgb[1], l.rgb[2]], w); }
        near(name, &light_at(mood(&room.mood), &lamps, 1.0, 0.5, 1.0, true), &want["light"][0]);
        near(name, &light_at(mood(&room.mood), &lamps, 2.0, 1.2, 3.0, false), &want["light"][1]);
        let q = (i % 4) as u8;
        for p in list(&want["plans"]) {
            let got = draw_plan(&room, plan::Ask { scale: n(&p["scale"]), turn: p["turn"].as_u64().unwrap() as u8, with, owner: Some(who), facing: q, ghost: ghost.as_ref(), chosen: want["chosen"].as_str() });
            assert_eq!((got.w as u64, got.h as u64), (p["w"].as_u64().unwrap(), p["h"].as_u64().unwrap()), "{name}");
            assert_eq!(sha(&got.ids.iter().flat_map(|i| i.to_le_bytes()).collect::<Vec<_>>()), s(&p["ids"]), "{name}: what each dot shows, turned {}", p["turn"]);
            assert_eq!(sha(&got.rgba), s(&p["sha"]), "{name}: the colours, turned {}", p["turn"]);
        }
        let plan = draw_plan(&room, plan::Ask { scale: 24.0, turn: q, ..Default::default() });
        for r in list(&want["read"]) {
            let got = read_plan(&room, &plan, n(&r["x"]), n(&r["y"]));
            assert_eq!((got.thing.map(id).as_deref(), i64::from(got.mark.min(0))), (r["id"].as_str(), r["mark"].as_i64().unwrap()), "{name}");
            near(name, &[got.x, got.z, got.up, got.across], &r["at"]);
        }
        let held: Vec<_> = list(&want["held"]).iter().map(|h| catalog::find(s(h)).expect("a piece")).collect();
        for p in list(&want["point"]) {
            let ray = shot.ray(n(&p["nx"]), n(&p["ny"]));
            for (a, b) in ray.dir.iter().zip(list(&p["dir"])) { assert!((a - n(b)).abs() < 1e-6, "{name}"); }
            // From here on the original's own line of sight is used: ours comes from 32-bit numbers and may differ behind the seventh digit.
            let ray = scene::Ray { from: std::array::from_fn(|i| n(&want["camera"]["eye"][i])), dir: std::array::from_fn(|i| n(&p["dir"][i])) };
            let hit = pick_thing(&room, &lv, &ray, hidden, None);
            assert_eq!(hit.map(|h| id(h.0)).as_deref(), p["hit"][0].as_str(), "{name}");
            if let Some(h) = hit { near(name, &[h.1], &serde_json::json!([p["hit"][1]])); }
            for (h, w) in held.iter().zip(list(&p["place"])) {
                let got = place_at(&room, &lv, h, &ray, hidden, want["but"].as_str());
                assert_eq!(got.is_none(), w.is_null(), "{name}: {}", h.id);
                if let Some(g) = got { near(name, &[g.x, g.z, g.y.unwrap_or(-1.0), g.rot.map_or(-1.0, f64::from)], &serde_json::json!([w["x"], w["z"], w["y"].as_f64().unwrap_or(-1.0), w["rot"].as_f64().unwrap_or(-1.0)])); }
            }
        }
    }
    assert_eq!(list(&c["shown"]).len(), IDEAS.len() + 2 + PIECES.len());
}
#[test]
fn the_cameras_inside_and_on_the_way_to_the_pc() {
    let c = cases();
    for w in list(&c["inside"]) {
        let me = &w["me"];
        let who = Owner { x: n(&me["x"]), z: n(&me["z"]), y: me["y"].as_f64().unwrap_or(0.0), yaw: n(&me["yaw"]), ..Owner::default() };
        matrix("inside", &inside_of(&who, n(&me["pitch"]), n(&w["aspect"]), Size { w: n(&w["size"]["w"]), d: n(&w["size"]["d"]), h: n(&w["size"]["h"]) }, n(&w["rise"]), n(&w["fov"])), w);
    }
    let w = &c["walk"];
    let room = Room::read(&w["room"]).expect("a room");
    let at = room.at(s(&w["id"])).expect("a PC");
    let near_ = scene::facing(&room.things[at], room.levels()[at].y, 1.6);
    matrix("the screen", &near_, &w["facing"]);
    let far = camera_of(HOME_CAM, 1.6, room.size, 0.0);
    for b in list(&w["between"]) { let got = scene::between(&far, &near_, n(&b["t"])); matrix("on the way", &got, b); near("on the way", &[got.fov], &serde_json::json!([b["fov"]])); }
}
#[test]
fn what_an_agent_is_asked() {
    for t in list(&cases()["talk"]) {
        let earlier: Vec<Turn> = list(&t["earlier"]).iter().map(|e| Turn { message: s(&e["message"]).into(), reply: e["reply"].as_str().map(str::to_owned) }).collect();
        assert_eq!(title_of(s(&t["message"])), s(&t["title"]));
        assert_eq!(goal_of(s(&t["message"]), &earlier), s(&t["goal"]));
    }
}
#[test]
fn what_the_programs_of_the_pc_work_out() {
    use liminal_home::programs::{self as p, Tool};
    let c = &cases()["desktop"];
    let dot = |v: &Value| (v[0].as_i64().unwrap() as i32, v[1].as_i64().unwrap() as i32);
    let mut dots = p::blank(16);
    for t in list(&c["strokes"]) {
        let tool = match s(&t["tool"]) { "pen" => Tool::Pen, "line" => Tool::Line, "box" => Tool::Box, "solid" => Tool::Solid, "fill" => Tool::Fill, _ => Tool::Eraser };
        dots = p::paint(&dots, 16, tool, dot(&t["from"]), dot(&t["to"]), s(&t["ink"]).chars().next().unwrap(), t["mirror"] == true);
        assert_eq!(dots, s(&t["dots"]), "{}", t["tool"]);
    }
    let wide = p::resize(&dots, 16, 24);
    for t in list(&c["sizes"]) { let from = t["from"].as_u64().unwrap() as usize; assert_eq!(p::resize(if from == 16 { &dots } else { &wide }, from, t["to"].as_u64().unwrap() as usize), s(&t["dots"])); }
    let bits = |v: &Value| s(v).bytes().enumerate().fold(0u32, |b, (i, c)| b | u32::from(c - b'0') << i);
    for t in list(&c["boards"]) {
        let (seed, shift) = (t["seed"].as_u64().unwrap(), p::SHIFTS.iter().position(|x| x.0 == s(&t["length"])).unwrap());
        let board = p::make(shift, p::stream(seed as u32));
        assert_eq!(board, bits(&t["board"]), "{t}");
        assert_eq!(p::solve(board).unwrap(), list(&t["way"]).iter().map(|v| v.as_u64().unwrap() as usize).collect::<Vec<_>>());
        assert_eq!(p::press(board, seed as usize * 5), bits(&t["pressed"]));
    }
    for h in list(&c["hashes"]) { assert_eq!(u64::from(p::hash(s(&h[0]))), h[1].as_u64().unwrap()); }
    assert_eq!(p::slugs(list(&c["everyone"]).iter().map(|e| s(&e["label"]))), list(&c["people"]).iter().map(s).collect::<Vec<_>>());
    for b in list(&c["banners"]) { assert_eq!(p::banner(s(&b[0])), list(&b[1]).iter().map(|v| v.as_u64().map(|v| v as usize)).collect::<Vec<_>>(), "{}", b[0]); }
    for a in list(&c["addresses"]) { assert_eq!(p::address(s(&a[0])), s(&a[1])); }
    for w in list(&c["papers"]) { assert_eq!(sha(&p::wallpaper(s(&w["id"]), w["w"].as_u64().unwrap() as usize, w["h"].as_u64().unwrap() as usize, w["tick"].as_i64().unwrap()).concat()), s(&w["sha"]), "{} {}", w["id"], w["w"]); }
}
