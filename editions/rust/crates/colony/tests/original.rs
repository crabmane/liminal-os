//! The colony map against what the original answered (scripts/rust-colony-map.mjs). Lists of solids are
//! compared as the 32-bit floats the renderer receives, with anything under a millionth taken as
//! nothing: a sine may differ in its last bit from the original's library, and that is far below both.
//! Single places are compared to a millionth of a metre. Everything else is compared exactly.
use liminal_colony::{data, paint::{self, Form, Shape, Shift}, scene, view};
use liminal_station::solid::Solids;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

fn cases() -> Value { serde_json::from_str(include_str!("../../../cases/colony-map.json")).unwrap() }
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
fn number(v: &Value) -> f64 { v.as_f64().unwrap() }
fn state(v: &Value) -> view::State { let n = |k: &str| number(&v[k]); view::State { yaw: n("yaw"), tilt: n("tilt"), zoom: n("zoom"), x: n("x"), z: n("z") } }
#[test]
fn the_3d_camera_matches() {
    let c = &cases()["view"];
    assert_eq!(view::HOME, state(&c["home"]));
    near(&json!([[view::TILT.0, view::TILT.1], [view::ZOOM.0, view::ZOOM.1], view::PAN]), &json!([c["limits"]["tilt"], c["limits"]["zoom"], c["limits"]["pan"]]), "limits");
    let pair = |v: &Value| [number(&v[0]), number(&v[1])];
    for w in list(&c["cams"]) {
        let s = view::camera_of(&state(&w["state"]), number(&w["aspect"]), &view::Fit { distance: number(&w["distance"]), centre: pair(&w["centre"]) });
        let points: Vec<_> = data::DISTRICTS.iter().map(|d| { let p = scene::spot(d.id).unwrap(); view::project(&s.view_proj, [p.x, p.y, p.z]) }).collect();
        near(&json!([s.eye, s.horizon, s.pitch, points]), &json!([w["eye"], w["horizon"], w["pitch"], w["points"]]), "camera");
        for (got, want) in s.view_proj.iter().zip(list(&w["viewProj"])) { let want = number(want) as f32; assert!((got - want).abs() <= 2.0 * f32::EPSILON * want.abs().max(1e-6), "{got} for {want}"); }
    }
    for w in list(&c["fits"]) {
        let n = |k: &str| number(&w["free"][k]);
        let f = view::fit_distance(number(&w["aspect"]), view::Free { x0: n("x0"), x1: n("x1"), y0: n("y0"), y1: n("y1") });
        near(&json!([f.distance, f.centre]), &json!([w["fit"]["distance"], w["fit"]["centre"]]), "fit");
    }
    for w in list(&c["hull"]) { assert_eq!(view::inside(&list(&w["points"]).iter().map(pair).collect::<Vec<_>>(), number(&w["x"]), number(&w["y"])), w["in"].as_bool().unwrap(), "{w}"); }
}
#[test]
fn a_hand_on_the_map_moves_it_as_on_the_original() {
    let c = cases();
    let crew: Vec<scene::Person> = list(&c["scenery"]["crew"]).iter().take(13).map(|p| scene::Person { id: words(&p["id"]).unwrap(), district: words(&p["district"]).unwrap(), ..Default::default() }).collect();
    let pawns = scene::build_live(&scene::Live { crew, ..Default::default() }).1;
    let named = |h: view::Hit| match h { view::Hit::Crew(id) => json!(["crew", id]), view::Hit::District(id) => json!(["district", id]) };
    for (k, play) in list(&c["view"]["plays"]).iter().enumerate() {
        let (mut map, mut now, mut area, mut say, mut chosen) = (view::MapView::new(), 0.0, None, view::Now { wanted: true, still: play["still"] == true, ..Default::default() }, None::<String>);
        for (i, w) in list(&play["steps"]).iter().enumerate() {
            let (a, what) = (&w["do"], format!("play {k}, step {i}: {}", w["do"]));
            let n = |i: usize| number(&a[i]);
            let mut hits = vec![];
            match text(&a[0]) {
                "show" => { map.show(); map.place(1180.0, 720.0, area); map.set(chosen.as_deref()); }
                "hide" => {}
                "set" => { if let Some(s) = a[1].get("selected") { chosen = words(s); } if let Some(r) = a[1].get("ride") { say.riding = r.is_object(); } map.set(chosen.as_deref()); }
                "area" => { let v = |k: &str| number(&a[1][k]); area = Some([v("x0"), v("x1"), v("y0"), v("y1")]); map.place(1180.0, 720.0, area); }
                "still" => say.still = a[1] == true,
                "wanted" => say.wanted = a[1] == true,
                "turn" => map.turn(n(1)), "tilt" => map.tilt(n(1)), "reset" => map.reset(), "slide" => map.slide(n(1), n(2)),
                "zoom" => map.zoom(n(1), a.get(2).map(|_| [n(2), n(3)])),
                "wheel" => map.wheel(n(1) < 0.0, n(2), n(3)),
                "down" => map.grab(n(1), n(2), a[3]["shiftKey"] == true || a[3]["button"] == 2, false),
                "move" => { map.drag(n(1), n(2)); }
                "up" => hits.extend(map.release(&pawns, n(1), n(2)).map(named)),
                "cancel" => map.let_go(),
                "under" => assert_eq!(json!(map.under(&pawns, n(1), n(2)).map(|h| match h { view::Hit::Crew(id) => json!({ "crew": id }), view::Hit::District(id) => json!({ "district": id }) })), w["under"], "{what}"),
                "way" => near(&json!(map.way(n(1), n(2))), &w["way"], &what),
                "tick" => {
                    now += n(1);
                    let got = map.tick(now, say);
                    assert_eq!(got.is_some(), w["drew"].is_object(), "{what}");
                    if let Some(p) = got { let d = &w["drew"]; near(&json!([p.sharp, p.seconds, p.shot.pitch, p.shot.eye]), &json!([d["sharp"], d["time"], d["pitch"], d["eye"]]), &what); }
                    if w["tags"].is_array() { names_match(&map, w, &what); }
                }
                other => panic!("{other}"),
            }
            assert_eq!(hits, w["hits"].as_array().cloned().unwrap_or_default(), "{what}");
            let g = map.camera();
            near(&json!([g.yaw, g.tilt, g.zoom, g.x, g.z]), &w["camera"], &what);
            if w["level"].is_number() { assert_eq!(json!([map.level(), map.rough()]), json!([w["level"], w["rough"]]), "{what}"); }
        }
    }
}
/// The page writes places to a tenth of a point.
fn names_match(map: &view::MapView, w: &Value, what: &str) {
    let close = |at: [f64; 2], want: &Value| for i in 0..2 { assert!((at[i] - number(&want[i])).abs() < 0.0501, "{what}: {at:?} for {want}"); };
    let tags = map.tags(|_| (120.0, 29.0));
    for t in list(&w["tags"]) {
        match tags.iter().find(|g| g.id == text(&t[0])) {
            None => assert!(t[1].is_null(), "{what}: {t}"),
            Some(g) => { close(g.at, &t[1]); assert_eq!(json!(g.behind), t[2], "{what}: {t}"); assert_eq!((2000.0 - liminal_colony::js::round(g.far)).max(1.0), number(&t[3]), "{what}: {t}"); }
        }
    }
    let signs = map.signs(true);
    for t in list(&w["signs"]) { match signs.iter().find(|g| g.id == text(&t[0])) { None => assert!(t[1].is_null(), "{what}: {t}"), Some(g) => close(g.at, &t[1]) } }
    assert_eq!(json!(map.near()), w["near"], "{what}");
}
/// A number as JavaScript writes it into an attribute.
fn js(n: f64) -> String { if n == 0.0 { "0".into() } else { n.to_string() } }
/// A shape as the recording script writes it down.
fn line(s: &Shape) -> String {
    let p = |q: &[f64; 2]| format!("{},{}", js(q[0]), js(q[1]));
    let n = |v: &[f64]| v.iter().map(|v| js(*v)).collect::<Vec<_>>().join(" ");
    let n1 = paint::n1;
    let (tag, at, words) = match &s.form {
        Form::Poly(l) => ("path", format!("M{}Z", l.iter().map(p).collect::<Vec<_>>().join("L")), ""),
        Form::Lines(l) => ("path", l.iter().map(|l| format!("M{}L{}", p(&l[0]), p(&l[1]))).collect(), ""),
        Form::Rect { at, w, h, round } => ("rect", format!("{} {}", n(&[at[0], at[1], *w, *h]), if *round == 0.0 { String::new() } else { js(*round) }), ""),
        Form::Oval { at, rx, .. } if s.ink.class == "chip-alert" => ("circle", n(&[at[0], at[1], *rx]), ""),
        Form::Oval { at, rx, ry } => ("ellipse", n(&[at[0], at[1], *rx, *ry]), ""),
        Form::Line(a, b) => ("line", n(&[a[0], a[1], b[0], b[1]]), ""),
        Form::Dome([x, y], r) => ("path", format!("M{0},{1}A{r},{2} 0 0 1 {3},{1}A{r},{4} 0 0 1 {0},{1}Z", js(n1(x - r)), js(n1(*y)), js(n1(r * 1.08)), js(n1(x + r)), js(n1(r / 2.0))), ""),
        Form::Rim([x, y], r) => ("path", format!("M{0},{1}A{r},{2} 0 0 1 {3},{1}", js(n1(x - r)), js(n1(*y)), js(n1(r * 1.08)), js(n1(x + r))), ""),
        Form::Gleam([x, y], r) => ("path", format!("M{},{}A{},{} 0 0 1 {},{}", js(n1(x - r * 0.62)), js(n1(y - r * 0.42)), js(n1(r * 0.8)), js(n1(r * 0.9)), js(n1(x - r * 0.1)), js(n1(y - r * 0.98))), ""),
        Form::Moon([x, y]) => ("path", format!("M{0},{1}A9,9 0 1 0 {2},{3}A7,7 0 1 1 {0},{1}Z", js(n1(*x)), js(n1(y - 9.0)), js(n1(x + 8.0)), js(n1(y + 5.0))), ""),
        Form::Words { at, text, anchor } => ("text", format!("{} {}", n(at), if *anchor == "start" && s.ink.class.starts_with("chip") || s.ink.class == "colony-more" { "" } else { anchor }), text.as_str()),
    };
    let shift = match s.shift { Shift::None => String::new(), Shift::To(c, k) => format!("translate({}) scale({})", p(&c), js(k)), Shift::About(c, k) => format!("translate({}) scale({}) translate({})", p(&c.map(n1)), js(k), p(&[n1(-c[0]), n1(-c[1])])) };
    let fill = if s.fill == paint::NONE { if tag == "line" { String::new() } else { "none".into() } } else { hex(s.fill) };
    let i = &s.ink;
    [s.owner.clone(), u8::from(s.float).to_string(), shift, tag.into(), at, fill, i.stroke.map_or(String::new(), hex), if i.stroke.is_some() { js(i.width) } else { String::new() }, js(i.opacity), js(i.fill_opacity), i.dash.into(), i.class.into(), words.into()].join("|")
}
fn member(w: &Value) -> data::Member {
    let s = |k: &str| words(&w[k]).unwrap_or_default();
    data::Member { id: s("id"), label: s("label"), role: s("role"), status: s("status"), agent: w["agent"].as_bool().unwrap_or(false), profession: s("profession"), color: words(&w["color"]), off_duty: words(&w["offDuty"]["district"]) }
}
fn flat(c: &Value, w: &Value) -> paint::Flat {
    let (s, r) = (&w["state"], &w["state"]["ride"]);
    paint::Flat { status: s["status"].as_object().into_iter().flatten().map(|(id, v)| (id.clone(), words(&v["short"]).unwrap(), v["alert"] == true)).collect(), crew: s["crew"].as_array().into_iter().flatten().map(member).collect(), picked: words(&s["picked"]), case_mark: s["caseMark"].as_str().and_then(scene::CaseMark::from_id),
        ride: r.is_object().then(|| scene::OnTrack { service: data::Service::from_id(text(&r["service"])).unwrap(), from: words(&r["from"]).unwrap(), to: words(&r["to"]).unwrap(), ahead: words(&r["ahead"]), p: number(&r["p"]) }), plain: s["plain"] == true, k: number(&c["k"]) }
}
#[test]
fn every_shape_of_the_flat_map_matches() {
    let c = &cases()["flat"];
    for (i, w) in list(&c["flats"]).iter().enumerate() {
        let drawn = paint::draw(&flat(w, w));
        let mut layers: Vec<(&str, Vec<String>)> = vec![];
        for s in &drawn { let l = line(s); match layers.last_mut() { Some(x) if x.0 == s.layer => x.1.push(l), _ => layers.push((s.layer, vec![l])) } }
        for (got, want) in layers.iter().zip(list(&w["layers"])) {
            let step = got.1.len().div_ceil(3);
            for (a, b) in got.1.iter().step_by(step).zip(list(&want["some"])) { assert_eq!(a, text(b), "picture {i}, {}", got.0); }
            assert_eq!(json!([got.0, got.1.len(), sha(got.1.join("\n").as_bytes())]), json!([want["layer"], want["n"], want["sha"]]), "picture {i}");
        }
        assert_eq!(layers.len(), list(&w["layers"]).len(), "picture {i}");
    }
}
#[test]
fn the_flat_camera_matches() {
    for w in list(&cases()["flat"]["views"]) {
        let a = &w["area"];
        let v = paint::view_colony(number(&w["x"]), number(&w["y"]), number(&w["zoom"]), a.is_object().then(|| ["x0", "x1", "y0", "y1"].map(|k| number(&a[k]))));
        near(&json!([v.x, v.y, v.zoom, v.k, v.mid]), &json!([w["view"]["x"], w["view"]["y"], w["view"]["zoom"], w["view"]["k"], [w["view"]["cx"], w["view"]["cy"]]]), "view");
        assert_eq!(format!("translate({},{}) scale({}) translate(25,0)", js(v.at[0]), js(v.at[1]), js(v.scale)), text(&w["stage"]).replace("-0)", "0)"));
    }
}
/// The original leaves presses and pixels to the browser, so there is no recorded answer: this checks
/// them against the shapes themselves.
#[test]
fn a_press_finds_what_is_drawn_there_and_the_picture_shows_it() {
    let c = cases();
    let w = &c["flat"]["flats"][1];
    let mut state = flat(w, w);
    state.plain = false;
    let view = paint::view_colony(0.0, 0.0, 1.0, None);
    let shapes = paint::draw(&state);
    let at = |id: &str| { let d = data::district(id).unwrap(); view.to_picture([d.at[0], d.at[1] - d.r * 5.0]) }; // behind the crew
    for d in &data::DISTRICTS { let [x, y] = at(d.id); assert_eq!(paint::hit(&shapes, &view, x, y), Some(paint::FlatHit::District(d.id))); }
    for d in &data::HIDDEN_DOORS { let [x, y] = view.to_picture(d.at); assert_eq!(paint::hit(&shapes, &view, x, y), Some(paint::FlatHit::District(d.within))); }
    assert_eq!(paint::hit(&shapes, &view, 2.0, 2.0), None);
    let ada = shapes.iter().find(|s| s.owner == "a" && s.layer == "pawns").unwrap();
    let Shift::About(p, _) = ada.shift else { panic!() };
    let [x, y] = view.to_picture([p[0], p[1] - 6.0]);
    assert_eq!(paint::hit(&shapes, &view, x, y), Some(paint::FlatHit::Crew("a".into())));
    let (plain, words) = paint::raster(&shapes, &view, 1440, 920, 2.0, None);
    let (chosen, _) = paint::raster(&shapes, &view, 1440, 920, 2.0, Some("mall"));
    for d in &data::DISTRICTS { assert!(words.iter().any(|w| w.text == d.short), "{}", d.short); }
    let colours: std::collections::HashSet<u32> = (0..1440 * 920).map(|i| plain.at(i % 1440, i / 1440)).collect();
    assert!(colours.len() > 500, "{} colours", colours.len());
    let moved = (0..1440 * 920).filter(|i| plain.at(i % 1440, i / 1440) != chosen.at(i % 1440, i / 1440)).count();
    assert!(moved > 100 && moved < 5000, "the chosen island gets its ring, and nothing else changes: {moved}");
}
