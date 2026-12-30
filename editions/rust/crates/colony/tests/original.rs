//! The colony map against what the original answered (scripts/rust-colony.mjs). Lists of solids are
//! compared as the 32-bit floats the renderer receives, with anything under a millionth taken as
//! nothing: a sine may differ in its last bit from the original's library, and that is far below both.
//! Single places are compared to a millionth of a metre. Everything else is compared exactly.
use liminal_colony::{data, scene};
use liminal_station::solid::Solids;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

fn cases() -> Value { serde_json::from_str(include_str!("../../../cases/colony.json")).unwrap() }
fn list(v: &Value) -> &Vec<Value> { v.as_array().unwrap() }
fn text(v: &Value) -> &str { v.as_str().unwrap() }
fn words(v: &Value) -> Option<String> { v.as_str().map(str::to_owned) }
fn sha(data: &[u8]) -> String { Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect() }
fn hex(c: u32) -> String { format!("#{c:06x}") }
/// Numbers are equal when they lie within a millionth; everything else when it is the same.
fn near(got: &Value, want: &Value, what: &str) {
    match (got, want) {
        (Value::Array(a), Value::Array(b)) => { assert_eq!(a.len(), b.len(), "{what}"); for (a, b) in a.iter().zip(b) { near(a, b, what); } }
        (Value::Number(a), Value::Number(b)) => assert!((a.as_f64().unwrap() - b.as_f64().unwrap()).abs() < 1e-6, "{what}: {a} for {b}"),
        _ => assert_eq!(got, want, "{what}"),
    }
}
fn same_solids(got: &Solids, want: &Value, what: &str) {
    for (k, (mesh, want)) in got.mesh.iter().zip(list(want)).enumerate() {
        let clean: Vec<[f32; 14]> = mesh.iter().map(|i| i.map(|n| if n.abs() < 1e-6 { 0.0 } else { n })).collect();
        for s in want["sample"].as_array().into_iter().flatten() {
            let i = s[0].as_u64().unwrap() as usize;
            for (got, want) in clean[i].iter().zip(list(&s[1])) { assert_eq!(*got, want.as_f64().unwrap() as f32, "{what}, mesh {k}, solid {i}: {:?}", clean[i]); }
        }
        assert_eq!(clean.len() as u64, want["n"].as_u64().unwrap(), "{what}, mesh {k}");
        assert_eq!(sha(&clean.iter().flatten().flat_map(|n| n.to_le_bytes()).collect::<Vec<u8>>()), text(&want["sha"]), "{what}, mesh {k}");
    }
}

#[test]
fn districts_gates_doors_and_layers_match() {
    let c = cases();
    let real = |p: [f64; 2]| json!([p[0], p[1]]);
    let pairs = |l: &[(&str, &str)]| -> Value { l.iter().map(|p| json!([p.0, p.1])).collect::<Vec<_>>().into() };
    for (d, w) in data::DISTRICTS.iter().zip(list(&c["districts"])) {
        assert_eq!(json!([d.id, d.n, d.name, d.short, d.role, d.landmark, d.plan, d.bay, hex(d.color), hex(d.ground), d.tool.map(|t| json!([t.0, t.1])), pairs(d.more), pairs(d.enter)]),
            json!([w["id"], w["n"], w["name"], w["short"], w["role"], w["landmark"], w["plan"], w["bay"], w["color"], w["ground"], w["tool"], w["more"], w["enter"]]));
        near(&json!([d.at[0], d.at[1], d.r]), &json!([w["at"][0], w["at"][1], w["r"]]), d.id);
    }
    assert_eq!(list(&c["districts"]).len(), 12);
    for (g, w) in data::GATES.iter().zip(list(&c["gates"])) { assert_eq!(json!([g.side, g.panel, g.from, g.name]), json!([w["side"], w["panel"], w["from"], w["name"]])); near(&real(g.at), &w["at"], g.side); }
    for (g, w) in data::LAYERS.iter().zip(list(&c["layers"])) { assert_eq!(json!([g.id, g.n, g.name, g.note]), json!([w["id"], w["n"], w["name"], w["note"]])); }
    for (g, w) in data::HIDDEN_DOORS.iter().zip(list(&c["doors"])) { assert_eq!(json!([g.id, g.within, g.name, g.note, hex(g.color)]), json!([w["id"], w["in"], w["name"], w["note"], w["color"]])); near(&real(g.at), &w["at"], g.id); }
    near(&real(liminal_colony::paint::case_at()), &c["caseAt"], "case");
}
fn ride(from: &str, to: &str) -> Value {
    let p = data::plan_ride(from, to).unwrap();
    let card = data::ride_card(&p);
    let interchange = p.interchange.map(|(id, m)| { let (at, to, after) = match m { data::Meets::Change(s) => ("change", Some(s.id()), 0), data::Meets::Pass => ("pass", None, 0), data::Meets::Arrive => ("arrive", None, 0), data::Meets::Beyond(n) => ("beyond", None, n) }; json!([id, at, to, after]) });
    json!({ "from": from, "to": to, "path": p.path, "legs": p.legs.iter().map(|l| json!([l.service.id(), l.stops])).collect::<Vec<_>>(), "interchange": interchange,
        "card": { "destination": card.destination, "first": card.first, "legs": card.legs, "interchange": card.interchange, "total": card.total } })
}
#[test]
fn routes_and_every_ride_match() {
    let c = &cases()["routes"];
    let ids: Vec<&str> = data::DISTRICTS.iter().map(|d| d.id).collect();
    let bridges = data::bridges();
    assert_eq!(bridges.iter().map(|b| json!([b.0, b.1])).collect::<Vec<_>>(), *list(&c["bridges"]));
    let [x0, x1, y0, y1] = data::BOUNDS;
    near(&json!([x0, x1, y0, y1, data::COLONY_ZOOM.0, data::COLONY_ZOOM.1, data::PAWN_MAX]), &json!([c["bounds"]["x0"], c["bounds"]["x1"], c["bounds"]["y0"], c["bounds"]["y1"], c["zoom"]["min"], c["zoom"]["max"], c["pawns"]]), "bounds");
    assert_eq!(data::SERVICES.iter().map(|s| json!([s.id(), s.name(), hex(s.color()), s.is_loop(), s.stops()])).collect::<Vec<_>>(), *list(&c["services"]));
    assert_eq!(json!(ids.iter().filter(|id| data::is_interchange(id)).collect::<Vec<_>>()), c["interchanges"]);
    for w in list(&c["from"]) {
        let r = data::routes_from(text(&w["id"]));
        assert_eq!(json!({ "id": w["id"], "walk": r.walk, "rail": r.rail.iter().map(|(s, stops)| json!([s.id(), stops])).collect::<Vec<_>>(), "lift": r.lift, "gate": r.gate.map(|g| g.side) }), *w);
    }
    for w in list(&c["reach"]) {
        let closed = w["closed"].as_array().map(|p| (text(&p[0]), text(&p[1])));
        assert_eq!(data::reach(data::district(text(&w["from"])).unwrap().id, &bridges, closed).iter().map(|s| json!([s.0, s.1])).collect::<Vec<_>>(), *list(&w["seen"]));
    }
    for w in list(&c["neighbours"]) { assert_eq!(json!([(1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0), (0.6, 0.8)].map(|(x, y)| data::neighbour(text(&w[0]), x, y))), w[1], "{}", w[0]); }
    for w in list(&c["rides"]["some"]) { assert_eq!(ride(text(&w["from"]), text(&w["to"])), *w); }
    let all: Vec<Value> = ids.iter().flat_map(|a| ids.iter().filter(move |b| *b != a).map(move |b| ride(a, b))).collect();
    assert_eq!((all.len() as u64, sha(serde_json::to_string(&all).unwrap().as_bytes()).as_str()), (c["rides"]["n"].as_u64().unwrap(), text(&c["rides"]["sha"])));
    assert!(data::plan_ride("mall", "mall").is_none() && data::plan_ride("mall", "nowhere").is_none());
}
#[test]
fn the_crew_are_placed_and_named_as_the_original_does() {
    for w in list(&cases()["routes"]["people"]) {
        let s = |k: &str| words(&w[k]).unwrap_or_default();
        let m = data::Member { id: s("id"), label: s("label"), role: s("role"), status: s("status"), agent: w["agent"].as_bool().unwrap_or(false), profession: s("profession"), color: words(&w["color"]), off_duty: words(&w["offDuty"]["district"]) };
        assert_eq!(json!([data::district_of(&m), data::crew_title(&m), hex(data::crew_tone(&m))]), json!([w["at"], w["title"], w["tone"]]));
    }
}
#[test]
fn the_places_and_tracks_of_the_3d_map_match() {
    let c = &cases()["scenery"];
    for w in list(&c["spots"]) { let s = scene::spot(text(&w[0])).unwrap(); near(&json!([s.x, s.y, s.z, s.r]), &json!([w[1]["x"], w[1]["y"], w[1]["z"], w[1]["r"]]), text(&w[0])); }
    let place = |v: &Value| json!([v["x"], v["y"], v["z"]]);
    for (g, w) in data::GATES.iter().zip(list(&c["gates"])) { near(&json!(scene::gate_spot(g)), &place(w), g.side); }
    for (d, w) in data::HIDDEN_DOORS.iter().zip(list(&c["doors"])) { near(&json!(scene::door_spot(d)), &place(w), d.id); }
    for ((a, b), w) in data::bridges().iter().zip(list(&c["bridges"])) { near(&json!(scene::bridge_ends(a, b)), w, a); }
    for (s, w) in data::SERVICES.iter().zip(list(&c["tracks"])) { let stops = s.stops(); near(&json!(scene::track_of(*s, stops[0], stops[1]).unwrap()), w, s.id()); }
    let none = [(data::Service::Violet, "nexus", "mall"), (data::Service::Glass, "backrooms", "nexus"), (data::Service::Lift, "nexus", "mall")];
    assert_eq!(none.into_iter().filter(|(s, a, b)| scene::track_of(*s, a, b).is_none()).count() as u64, c["none"].as_u64().unwrap());
    let e = &c["extent"];
    near(&json!(scene::extent()), &json!([e["x0"], e["x1"], e["y0"], e["y1"], e["z0"], e["z1"]]), "extent");
    for w in list(&c["skies"]) {
        let (s, w) = (scene::sky_for(scene::Phase::from_id(text(&w[0]))), &w[1]);
        near(&json!([s.sun, s.sun_color, s.ambient, s.fog, s.zenith, s.fog_density, s.night]), &json!([w["sun"], w["sunColor"], w["ambient"], w["fog"], w["zenith"], w["fogDensity"], w["night"]]), "sky");
    }
}
#[test]
fn the_scenery_matches_at_every_hour_effect_and_layer() {
    for w in list(&cases()["scenery"]["maps"]) {
        let on = |id: &str| list(&w["layers"]).iter().any(|l| l == id);
        let effects = match text(&w["effects"]) { "full" => scene::Effects::Full, "balanced" => scene::Effects::Balanced, _ => scene::Effects::Low };
        let got = scene::build_map(scene::Phase::from_id(text(&w["phase"])), effects, scene::Layers { concourse: on("concourse"), transit: on("transit"), service: on("service"), hidden: on("hidden") });
        same_solids(&got, &w["lists"], &format!("{} {} {}", w["phase"], w["effects"], w["layers"]));
    }
}
#[test]
fn what_moves_matches_the_state_it_is_handed() {
    let c = &cases()["scenery"];
    let crew: Vec<scene::Person> = list(&c["crew"]).iter().map(|p| scene::Person { id: words(&p["id"]).unwrap(), district: words(&p["district"]).unwrap(), color: words(&p["color"]), status: words(&p["status"]).unwrap_or_default() }).collect();
    for w in list(&c["live"]) {
        let s = &w["state"];
        let r = &s["ride"];
        let ride = r.is_object().then(|| scene::OnTrack { service: data::Service::from_id(text(&r["service"])).unwrap(), from: words(&r["from"]).unwrap(), to: words(&r["to"]).unwrap(), ahead: words(&r["ahead"]), p: r["p"].as_f64().unwrap_or(f64::NAN) });
        let (got, pawns) = scene::build_live(&scene::Live { crew: crew[..s["crew"].as_u64().unwrap() as usize].to_vec(), picked: words(&s["picked"]), selected: words(&s["selected"]), alerts: s["alerts"].as_array().into_iter().flatten().map(|a| words(a).unwrap()).collect(), ride,
            case_mark: s["caseMark"].as_str().and_then(scene::CaseMark::from_id), time: if w["forever"] == true { f64::INFINITY } else { s["time"].as_f64().unwrap_or(0.0) }, still: s["still"] == true });
        same_solids(&got, &w["lists"], &s.to_string());
        let named: Vec<Value> = pawns.iter().map(|p| { let v = |i: usize| liminal_colony::js::round(p.at[i] * 1e6) as i64; json!([p.id, v(0), v(1), v(2)]) }).collect();
        assert_eq!(json!([named.len(), sha(serde_json::to_string(&named).unwrap().as_bytes())]), w["pawns"], "{s}");
    }
}
