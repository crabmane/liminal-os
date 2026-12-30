//! The city against what the original answered (scripts/rust-city.mjs). Every case is a function, its
//! arguments and its answer; a long answer is kept as the SHA-256 of its canonical text.
use liminal_base::js;
use liminal_city::generate::{block_of, building_by_id, chunk, directory, zone_of, Block, Building, Origin};
use liminal_city::interior::{self, interior, To};
use liminal_city::schema::{self, Edits};
use liminal_city::types::{opens_of, set_plugin_types, type_of, Kind, Opens};
use liminal_city::{districts, kit, live, looks, meshes, people, registry};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

fn canonical(v: &Value) -> String {
    match v {
        Value::Array(a) => format!("[{}]", a.iter().map(canonical).collect::<Vec<_>>().join(",")),
        Value::Object(m) => { let mut k: Vec<_> = m.iter().collect(); k.sort_by(|a, b| js::cmp(a.0, b.0)); format!("{{{}}}", k.iter().map(|(k, v)| format!("{}:{}", js::quote(k), canonical(v))).collect::<Vec<_>>().join(",")) }
        v => js::stringify(v),
    }
}
/// An object without the fields the original leaves undefined.
fn object<const N: usize>(list: [(&str, Option<Value>); N]) -> Value { Value::Object(list.into_iter().filter_map(|(k, v)| Some((k.to_owned(), v?))).collect::<Map<_, _>>()) }
fn on(b: bool) -> Option<Value> { b.then(|| json!(true)) }
fn n(v: f64) -> Value { js::num(v) }
fn ns(v: &[f64]) -> Value { v.iter().copied().map(n).collect() }

// ---- the crate's values, as the original writes them ---------------------------------------------------
fn building_json(b: &Building) -> Value {
    object([("id", Some(json!(b.id))), ("type", Some(json!(b.kind))), ("districtId", Some(json!(b.district_id))), ("name", Some(json!(b.name))), ("style", Some(json!(b.style))), ("floors", Some(json!(b.floors))), ("tint", Some(json!(b.tint))),
        ("x", Some(json!(b.x))), ("z", Some(json!(b.z))), ("w", Some(json!(b.w))), ("d", Some(json!(b.d))), ("h", Some(json!(b.h))), ("rot", Some(json!(b.rot))), ("door", Some(json!([b.door.0, b.door.1]))), ("origin", Some(json!(b.origin.name()))),
        ("app", b.app.as_ref().map(|a| a.as_ref().map_or(Value::Null, Opens::json))), ("room", b.room.clone().map(Value::from)), ("roomKey", b.room_key.clone().map(Value::from)), ("edited", on(b.edited))])
}
fn building_of(v: &Value) -> Building {
    let s = |k: &str| v[k].as_str().unwrap_or("").to_owned();
    let i = |k: &str| v[k].as_i64().unwrap_or(0);
    Building { id: s("id"), kind: s("type"), district_id: s("districtId"), name: s("name"), style: s("style"), floors: i("floors"), tint: i("tint"), x: i("x"), z: i("z"), w: i("w"), d: i("d"), h: i("h"), rot: i("rot"),
        door: (v["door"][0].as_i64().unwrap_or(0), v["door"][1].as_i64().unwrap_or(0)), origin: Origin::Generated, app: v.get("app").map(Opens::read), room: v["room"].as_str().map(str::to_owned), room_key: v["roomKey"].as_str().map(str::to_owned), edited: false }
}
fn block_json(b: &Block) -> Value {
    let props: Value = b.props.iter().map(|p| object([("part", Some(json!(p.part))), ("x", Some(json!(p.x))), ("z", Some(json!(p.z))), ("rot", Some(json!(p.rot))), ("id", p.id.clone().map(Value::from)), ("owner", on(p.owner)), ("transit", on(p.transit))])).collect();
    object([("cx", Some(json!(b.cx))), ("cz", Some(json!(b.cz))), ("districtId", Some(json!(b.district_id))), ("core", Some(json!(b.core))), ("zone", Some(json!(b.zone))), ("pattern", Some(json!(b.pattern))), ("buildings", Some(b.buildings.iter().map(building_json).collect())), ("props", Some(props)),
        ("landscaped", on(b.landscaped)), ("street", b.walk.then(|| json!("walk"))), ("entrance", b.entrance.map(|(x, z)| json!({ "x": x, "z": z })))])
}
fn to_json(to: &To) -> Value {
    match to { To::Room(id) => json!({ "room": id }), To::Roof(id) => json!({ "roof": id }), To::Passage(id) => json!({ "passage": id }), To::Under(at) => json!({ "under": [at.0, at.1] }), To::Platform(at) => json!({ "platform": [at.0, at.1] }),
        To::Street(at) => json!({ "street": ns(&[at.0, at.1]) }), To::Corridor(i) => json!({ "corridor": i }), To::Mall(i) => json!({ "mall": i }) }
}
fn points_json(p: &[interior::Point]) -> Value { p.iter().map(|p| object([("id", Some(json!(p.id))), ("kind", Some(json!(p.kind))), ("to", p.to.as_ref().map(to_json)), ("x", Some(n(p.x))), ("z", Some(n(p.z))), ("label", Some(json!(p.label))), ("hidden", on(p.hidden))])).collect() }
fn room_json(r: &interior::Room) -> Value {
    json!({ "id": r.id, "kind": r.kind, "name": r.name, "w": n(r.w), "d": n(r.d), "h": n(r.h), "floor": r.floor, "wall": r.wall, "ceiling": r.ceiling, "slots": { "$accent": r.accent, "$wall": r.slot_wall },
        "parts": r.parts.iter().map(|p| object([("part", Some(json!(p.part))), ("x", Some(n(p.x))), ("z", Some(n(p.z))), ("rot", Some(json!(p.rot))), ("y", Some(n(p.y))), ("own", p.own.clone().map(Value::from))])).collect::<Value>(),
        "points": points_json(&r.points), "seats": r.seats.iter().map(|s| json!({ "x": n(s.x), "z": n(s.z), "rot": s.rot })).collect::<Value>(), "spawn": { "x": n(r.spawn.x), "z": n(r.spawn.z), "yaw": n(r.spawn.yaw) } })
}
fn person_json(p: &people::Person) -> Value {
    json!({ "id": p.id, "name": p.name, "profession": p.profession, "pose": p.pose.id(), "scripted": p.scripted, "workId": p.work_id, "homeId": p.home_id, "housed": p.housed, "seat": p.seat,
        "place": { "space": if p.place.inside { "room" } else { "street" }, "buildingId": p.place.building_id, "x": n(p.place.x), "z": n(p.place.z), "yaw": n(p.place.yaw), "seated": p.place.seated },
        "look": { "skin": p.look.skin, "top": p.look.top, "bottom": p.look.bottom, "hair": p.look.hair, "hat": p.look.hat, "robot": p.look.robot, "chosen": p.look.chosen }, "job": p.job, "line": p.line })
}
fn entry_json(e: &registry::Entry) -> Value { object([("kind", Some(json!(e.kind))), ("label", Some(json!(e.label))), ("hay", Some(json!(e.hay))), ("building", Some(building_json(e.building))), ("entity", e.entity.clone())]) }
fn tried(r: Result<Value, String>) -> Value { match r { Ok(v) => json!({ "ok": v }), Err(e) => json!({ "error": e }) } }

/// The arguments of one case; "@name" stands for a document.
struct Args<'a>(&'a [Value], &'a Value);
impl Args<'_> {
    fn v(&self, i: usize) -> &Value { match self.0[i].as_str().and_then(|s| s.strip_prefix('@')) { Some(name) => &self.1[name], None => &self.0[i] } }
    fn s(&self, i: usize) -> &str { self.0[i].as_str().unwrap() }
    fn i(&self, i: usize) -> i64 { self.0[i].as_i64().unwrap() }
    fn f(&self, i: usize) -> f64 { self.0[i].as_f64().unwrap() }
    fn edits(&self, i: usize) -> Option<Edits> { Some(self.v(i)).filter(|v| !v.is_null()).map(|v| schema::valid_edits(Some(v)).unwrap()) }
    /// Block by block from (x, z), n a side.
    fn square(&self, i: usize, f: impl FnMut((i64, i64)) -> Value) -> Value { let (x, z, n) = (self.i(i), self.i(i + 1), self.i(i + 2)); (0..n * n).map(|k| (x + k % n, z + k / n)).map(f).collect() }
}
fn call(name: &str, a: &Args) -> Value {
    match name {
        "districtAt" => a.square(0, |(x, z)| { let w = districts::district_at(x, z); json!([w.id, w.core.is_some(), [w.grid.0, w.grid.1], w.i, w.j]) }),
        "outerName" => a.square(1, |(x, z)| json!(districts::outer_name(a.s(0), x, z))),
        "bounds" => { let g = (a.i(0), a.i(1)); let (c, b) = (districts::district_chunks(g), districts::district_bounds(g)); json!({ "cx0": c.x0, "cz0": c.z0, "cx1": c.x1, "cz1": c.z1, "x0": b.x0, "z0": b.z0, "x1": b.x1, "z1": b.z1 }) }
        // The original's record of a plugin's type repeats the id it is kept under.
        "typeOf" => type_of(a.s(0)).map_or(Value::Null, |k| { let mut v = k.json(); if k.plugin.is_some() { v["id"] = json!(a.s(0)); } v }),
        "opensOf" => opens_of(&building_of(a.v(0))).map_or(Value::Null, |o| o.json()),
        "opensLabel" => Opens::read(a.v(0)).map_or(Value::Null, |o| json!(looks::opens_label(&o))),
        "place" => {
            let slots = a.v(5).as_object().unwrap();
            let colour = |c: &'static str| slots.get(c).and_then(Value::as_str).unwrap_or_else(|| kit::hex_colour(c, &[])).to_owned();
            kit::place(a.s(0), [a.f(1), a.f(2), a.f(3)], a.i(4), colour).iter().map(|p| json!([p.mesh, n(p.at[0]), n(p.at[1]), n(p.at[2]), n(p.size[0]), n(p.size[1]), n(p.size[2]), p.colour, p.kind, p.turn])).collect()
        }
        "collide" => kit::collide(a.s(0), a.f(1), a.f(2), a.i(3)).iter().map(|b| ns(b)).collect(),
        "hits" => { let (x, z) = (a.f(1), a.f(2)); json!((0..625).map(|k| ((k % 25 - 12) as f64, (k / 25 - 12) as f64)).map(|(i, j)| if kit::hits(a.s(0), (x, z), a.i(3), (x + i / 2.7, z + j / 2.7), a.f(4)) { '1' } else { '0' }).collect::<String>()) }
        "mesh" => ns(&meshes::unit_mesh(meshes::mesh_id(a.s(0)))),
        "zones" => a.square(1, |(x, z)| json!(zone_of(a.s(0), x, z))),
        "chunks" => a.square(1, |(x, z)| block_json(&chunk(a.s(0), x, z, a.v(4).as_str()))),
        "blocks" => { let e = a.edits(1); a.square(2, |(x, z)| block_json(&block_of(a.s(0), x, z, e.as_ref()))) }
        "building" => building_by_id(a.s(0), a.edits(1).as_ref(), a.s(2)).as_ref().map_or(Value::Null, building_json),
        "directory" => directory(a.s(0), a.edits(1).as_ref()).iter().map(building_json).collect(),
        "validEdits" => tried(schema::valid_edits(Some(a.v(0))).map(|e| e.json())),
        "validLayout" => tried(schema::valid_layout(a.v(0)).map(|e| e.json())),
        // Something that is not text cannot reach the Rust reader; the original answers it like a file that is too long.
        "parseLayout" => tried(a.v(0).as_str().map_or(Err("A city layout file is at most 512 KB of text.".into()), |t| schema::parse_layout(t).map(|e| e.json()))),
        "validTemplate" => tried(schema::valid_building_template(a.v(0)).map(|e| e.json())),
        "validPluginType" => tried(schema::valid_plugin_type(a.s(0), a.v(1)).map(|(id, k)| { let mut v = k.json(); v["id"] = json!(id); v })),
        "interiors" => { let e = a.edits(1); let mut out = vec![]; a.square(2, |(x, z)| { out.extend(block_of(a.s(0), x, z, e.as_ref()).buildings.iter().map(|b| interior(b).map_or(Value::Null, |r| json!([room_json(&r), interior::room_digest(&r)])))); Value::Null }); Value::from(out) }
        "interior" => interior(&building_of(a.v(0))).as_ref().map_or(Value::Null, room_json),
        "roomFloor" => {
            let r = interior(&building_of(a.v(0))).unwrap();
            let look = |x: f64, z: f64| if interior::room_solid(&r, x, z, interior::WALKER) { '#' } else { interior::nearest(&r.points, x, z, interior::REACH).map_or('.', |p| p.id.chars().next().unwrap()) };
            json!((0..676).map(|k| look((k % 26 - 1) as f64 * 0.97, (k / 26 - 1) as f64 * 0.97)).collect::<String>())
        }
        "live" => live::live_of(a.s(0), live::pulse_of(a.v(1), a.v(2), a.v(3)).as_ref()).map_or(Value::Null, |l| json!({ "source": l.source, "state": l.state, "share": l.share.map(n), "line": l.line, "readings": l.readings.iter().map(|r| json!({ "label": r.label, "value": n(r.value), "unit": r.unit })).collect::<Value>() })),
        "people" => { let e = a.edits(1); people::people_of(a.v(2), &directory(a.s(0), e.as_ref()), e.as_ref()).iter().map(person_json).collect() }
        "passers" => a.square(1, |(x, z)| people::passers_by(a.s(0), x, z, a.f(4)).iter().map(|p| {
            let at = people::passer_at(p, a.f(5));
            json!([{ "id": p.id, "scenery": true, "along": if p.along_x { "x" } else { "z" }, "fixed": p.fixed, "from": p.from, "to": p.to, "speed": n(p.speed), "phase": p.phase, "tone": p.tone }, { "x": n(at.0), "z": n(at.1), "yaw": n(at.2), "stride": n(at.3) }])
        }).collect()),
        "registrations" => {
            let all = directory(a.s(0), a.edits(1).as_ref());
            let (pulse, who) = (live::pulse_of(a.v(2), a.v(3), &Value::Null), people::people_of(a.v(2), &all, None));
            all.iter().map(|b| registry::registration(b, pulse.as_ref(), |p| p != "studio", &people::employees_of(&who, &b.id))).collect()
        }
        "access" => { let got = registry::access_of(&building_of(a.v(0)), |p| p != a.s(1)); json!({ "state": got.state, "reason": got.reason }) }
        "index" => registry::city_index(&directory(a.s(0), a.edits(1).as_ref()), a.v(2)).iter().map(entry_json).collect(),
        "document" => registry::document_entry(&directory(a.s(0), None), a.v(1)).as_ref().map_or(Value::Null, entry_json),
        _ => panic!("no replay for {name}"),
    }
}
fn fixture() -> Value { serde_json::from_str(include_str!("../../../../../test/fixtures/city/contract.json")).unwrap() }
fn list(v: &Value) -> &Vec<Value> { v.as_array().unwrap() }
fn place_of(v: &Value) -> (i64, i64) { (v["cx"].as_i64().unwrap(), v["cz"].as_i64().unwrap()) }
fn agree(got: &Value, want: &Value) { let (got, want) = (canonical(got), canonical(want)); assert!(got == want, "\n   got  {got}\n   want {want}"); }
/// What every edition is held to (test/fixtures/city/contract.json).
#[test]
fn blocks_rooms_and_layouts_match_the_shared_contract() {
    let f = fixture();
    let seed = |v: &Value| v["seed"].as_str().unwrap().to_owned();
    for (i, id) in meshes::MESH_IDS.iter().enumerate() { agree(&ns(&meshes::unit_mesh(i)), &f["data"]["meshes"][id]); }
    for b in list(&f["blocks"]) { let (cx, cz) = place_of(&b["block"]); agree(&block_json(&chunk(&seed(b), cx, cz, None)), &b["block"]); } // as generated, before a station's stairs
    let laid = schema::parse_layout(f["layouts"]["text"].as_str().unwrap()).unwrap();
    agree(&laid.json(), &f["layouts"]["layout"]);
    for b in list(&f["layouts"]["blocks"]) { let (cx, cz) = place_of(b); agree(&block_json(&block_of(&laid.seed, cx, cz, Some(&laid.edits))), &b["block"]); }
    for r in list(&f["layouts"]["refused"]) { assert!(schema::parse_layout(r["text"].as_str().unwrap()).is_err(), "{}", r["why"]); }
    for r in list(&f["rooms"]) { agree(&interior(&building_of(&r["building"])).as_ref().map_or(Value::Null, room_json), &r["room"]); }
    let digests = |b: &Block| b.buildings.iter().map(|b| interior(b).map_or(json!([b.id, null]), |r| json!([b.id, r.kind, n(r.w), n(r.d), r.parts.len(), r.points.len(), r.seats.len(), interior::room_digest(&r)]))).collect::<Value>();
    for g in list(&f["roomDigests"]["generated"]) { let (cx, cz) = place_of(g); agree(&digests(&block_of(&seed(g), cx, cz, None)), &g["rooms"]); }
    for g in list(&f["roomDigests"]["laid"]) { let (cx, cz) = place_of(g); agree(&digests(&block_of(&laid.seed, cx, cz, Some(&laid.edits))), &g["rooms"]); }
}
#[test]
fn every_recorded_answer_is_reproduced() {
    set_plugin_types(vec![("plugin.demo.kiln".into(), Kind { label: "Kiln".into(), style: "hotel".into(), floors: 3, opens: Some(Opens::Panel { panel: "studio".into(), arg: None }), about: "Fires clay.".into(), plugin: Some("demo".into()), ..Kind::default() })]);
    let file: Value = serde_json::from_str(include_str!("../../../cases/city.json")).unwrap();
    let (mut bad, cases) = (Vec::new(), file["cases"].as_array().unwrap());
    for c in cases {
        let (name, got) = (c[0].as_str().unwrap(), canonical(&call(c[0].as_str().unwrap(), &Args(c[1].as_array().unwrap(), &file["docs"]))));
        let ok = match c[2]["sha"].as_str() { Some(sha) => Sha256::digest(&got).iter().map(|b| format!("{b:02x}")).collect::<String>() == sha, None => got == canonical(&c[2]) };
        if !ok { bad.push(format!("{name} {}\n   got  {}\n   want {}", js::head(&c[1].to_string(), 400), js::head(&got, 700), js::head(&canonical(&c[2]), 700))); }
    }
    assert!(cases.len() > 1000);
    assert!(bad.is_empty(), "{} of {} differ:\n{}", bad.len(), cases.len(), bad.iter().take(12).cloned().collect::<Vec<_>>().join("\n"));
}
