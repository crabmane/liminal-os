//! The city against what the original answered (scripts/rust-city.mjs). Every case is a function, its
//! arguments and its answer; a long answer is kept as the SHA-256 of its canonical text.
use liminal_base::js;
use liminal_city::generate::{block_of, building_by_id, chunk, directory, zone_of, Block, Building, Origin};
use liminal_city::interior::{self, interior, To};
use liminal_city::schema::{self, Edits};
use liminal_city::types::{opens_of, set_plugin_types, type_of, Kind, Opens};
use liminal_city::atmosphere::{self, LiveWeather, Sky, Strange, Weather, When};
use liminal_city::interior::More;
use liminal_city::spaces::{self, Roof, Space};
use liminal_city::transit::{self, BusStop, Found, Held, MonoStop, Ride, Station, Streets, MONORAIL};
use liminal_city::{cull, depths, districts, furnish, kit, live, looks, meshes, people, registry, scene, templates, walk};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

mod life;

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
fn parts_json(p: &[interior::Piece], indoors: bool) -> Value { p.iter().map(|p| object([("part", Some(json!(p.part))), ("x", Some(n(p.x))), ("z", Some(n(p.z))), ("rot", Some(json!(p.rot))), ("y", indoors.then(|| n(p.y))), ("own", p.own.clone().map(Value::from)), ("drawn", on(p.drawn))])).collect() }
fn stand_json(s: interior::Stand) -> Value { json!({ "x": n(s.x), "z": n(s.z), "yaw": n(s.yaw) }) }
fn station_json(s: &Station) -> Value { json!({ "id": s.id, "grid": [s.grid.0, s.grid.1], "name": s.name, "districtId": s.district_id, "block": [s.block.0, s.block.1], "x": s.x, "z": s.z, "entrance": s.entrance.map(|(x, z)| json!({ "x": x, "z": z })), "lines": s.lines }) }
fn roof_json(r: &Roof) -> Value { json!({ "id": r.id, "kind": "roof", "name": r.name, "building": r.building, "y": n(r.y), "rect": ns(&r.rect), "solids": r.solids.iter().map(|s| ns(s)).collect::<Value>(), "parts": parts_json(&r.parts, false), "points": points_json(&r.points), "spawn": stand_json(r.spawn) }) }
fn mono_json(s: &MonoStop) -> Value { json!({ "id": s.id, "grid": s.grid, "name": s.name, "x": n(s.x), "z": n(MONORAIL.z), "door": { "x": n(s.door().0), "z": n(s.door().1) }, "block": [s.block.0, s.block.1] }) }
fn bus_json(s: &BusStop) -> Value { json!({ "id": s.id, "line": s.line, "name": s.name, "x": s.x, "z": s.z, "block": [s.block.0, s.block.1], "closed": s.closed }) }
fn ride_json<S>(r: &Ride<S>, stop: impl Fn(&S) -> Value) -> Value { object([("from", Some(stop(&r.from))), ("to", Some(stop(&r.to))), ("via", r.via.as_ref().map(stop)), ("walkIn", Some(n(r.walk_in))), ("walkOut", Some(n(r.walk_out))), ("rideMinutes", Some(n(r.ride_minutes))), ("minutes", Some(n(r.minutes)))]) }
fn trip_json(t: &transit::Trip) -> Value { json!({ "stops": t.stops, "minutes": n(t.minutes), "legs": t.legs.iter().map(|l| json!({ "line": l.line, "toward": l.toward, "stops": l.stops, "to": [l.to.0, l.to.1] })).collect::<Value>() }) }
fn found_json<T>(list: &[Found<T>], key: &str, at: impl Fn(&T) -> Value) -> Value {
    list.iter().map(|f| { let mut v = json!({ "kind": f.kind, "label": f.label, "hay": f.hay, "building": null }); v[key] = at(&f.at); v }).collect()
}
fn sky_json(s: &Sky) -> Value { json!({ "kind": s.kind.id(), "fall": s.fall, "strength": n(s.strength), "mist": n(s.mist), "clouds": n(s.clouds), "wind": n(s.wind), "season": s.season, "source": s.source, "words": s.words }) }
fn sky_of(v: &Value) -> Sky {
    let f = |k: &str| v[k].as_f64().unwrap();
    Sky { kind: Weather::read(v["kind"].as_str().unwrap()).unwrap(), fall: match v["fall"].as_str().unwrap() { "rain" => "rain", "snow" => "snow", _ => "dry" }, strength: f("strength"), mist: f("mist"), clouds: f("clouds"), wind: f("wind"), season: "winter", source: "chosen", words: String::new() }
}
fn env_json(e: &atmosphere::Env) -> Value { json!({ "sun": ns(&e.sun), "sunColor": ns(&e.sun_color), "ambient": ns(&e.ambient), "fog": ns(&e.fog), "zenith": ns(&e.zenith), "fogDensity": n(e.fog_density), "night": n(e.night), "wet": n(e.wet) }) }
fn sha(bytes: impl AsRef<[u8]>) -> String { Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect() }
fn lists_json(l: &scene::Lists) -> Value { l.iter().map(|l| json!([l.len(), sha(l.iter().flat_map(|v| v.to_le_bytes()).collect::<Vec<u8>>())])).collect() }
fn to_of(v: &Value) -> Option<To> {
    let (k, v) = v.as_object()?.iter().next()?;
    let (id, pair) = (|| v.as_str().unwrap().to_owned(), || (v[0].as_i64().unwrap(), v[1].as_i64().unwrap()));
    Some(match k.as_str() { "room" => To::Room(id()), "roof" => To::Roof(id()), "passage" => To::Passage(id()), "under" => To::Under(pair()), "platform" => To::Platform(pair()), "corridor" => To::Corridor(v.as_i64().unwrap()), "mall" => To::Mall(v.as_i64().unwrap()), _ => return None })
}
fn space_json(s: &Space) -> Value { match s { Space::Inside(r) => room_json(r), Space::Roof(r) => roof_json(r) } }
fn floor(side: i64, solid: impl Fn(f64, f64) -> bool, point: impl Fn(f64, f64) -> Option<char>, at: impl Fn(i64, i64) -> (f64, f64)) -> Value {
    json!((0..side * side).map(|k| { let (x, z) = at(k % side, k / side); if solid(x, z) { '#' } else { point(x, z).unwrap_or('.') } }).collect::<String>())
}
fn first_letter(p: &interior::Point) -> char { p.id.chars().next().unwrap() }
struct Brakes;
impl Held for Brakes { fn lane(&self, id: &str) -> f64 { (id.len() % 3) as f64 * 4.5 } fn of(&self, id: &str) -> f64 { f64::from(id.bytes().last().unwrap() % 4) * 1.5 } }

fn room_json(r: &interior::Room) -> Value {
    let mut v = room_base(r);
    let mut set = |k: &str, x: Value| v[k] = x;
    match &r.more {
        More::Plain => {}
        More::Under { block } => set("block", json!([block.0, block.1])),
        More::Passage { building, partner, one_way } => { set("building", json!(building)); set("partner", json!(partner)); set("oneWay", json!(one_way)); }
        More::Platform(s) => set("station", station_json(s)),
        More::Corridor { n: i } => { set("n", json!(i)); set("fiction", json!(true)); set("lampStep", n(r.lamp_step)); }
        More::Mall { n: i, level } => { set("n", json!(i)); set("level", json!(level)); set("fiction", json!(true)); set("lampStep", n(r.lamp_step)); }
    }
    v
}
fn room_base(r: &interior::Room) -> Value {
    json!({ "id": r.id, "kind": r.kind, "name": r.name, "w": n(r.w), "d": n(r.d), "h": n(r.h), "floor": r.floor, "wall": r.wall, "ceiling": r.ceiling, "slots": { "$accent": r.accent, "$wall": r.slot_wall },
        "parts": parts_json(&r.parts, true),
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
        "roomFloor" => { let r = interior(&building_of(a.v(0))).unwrap(); floor(26, |x, z| interior::room_solid(&r, x, z, interior::WALKER), |x, z| interior::nearest(&r.points, x, z, interior::REACH).map(first_letter), |x, z| ((x - 1) as f64 * 0.97, (z - 1) as f64 * 0.97)) }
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
        "spaces" => {
            let e = a.edits(1);
            let (seed, e) = (a.s(0), e.as_ref());
            a.square(2, |(x, z)| {
                let mut out = vec![spaces::under(seed, e, x, z).as_ref().map_or(Value::Null, room_json)];
                out.extend(block_of(seed, x, z, e).buildings.iter().map(|b| json!([spaces::room_of(seed, e, b).as_ref().map(room_json), spaces::passage_of(seed, e, b).as_ref().map(room_json), spaces::roof_of(b).as_ref().map(roof_json), n(spaces::id_number(&b.id))])));
                Value::from(out)
            })
        }
        "passages" => spaces::passages_of(a.s(0), a.edits(1).as_ref(), (a.i(2), a.i(3))).iter().map(|(id, to)| json!([id, to])).collect(),
        "platform" => room_json(&spaces::platform_of(a.s(0), a.edits(1).as_ref(), a.i(2), a.i(3))),
        "depths" => (a.i(1)..a.i(1) + a.i(2)).map(|i| json!([depths::corridor_of(a.s(0), i).as_ref().map(room_json), depths::mall_level_of(a.s(0), i).as_ref().map(room_json)])).collect(),
        "spaceAt" => spaces::space_at(a.s(0), a.edits(1).as_ref(), &to_of(a.v(2)).unwrap()).map_or(Value::Null, |p| {
            json!([{ "kind": p.kind(), "space": space_json(&p.space), "building": p.building.as_ref().map(building_json) }, p.link().as_ref().map(to_json)])
        }),
        "arrival" => spaces::space_at(a.s(0), a.edits(1).as_ref(), &to_of(a.v(2)).unwrap()).map_or(Value::Null, |p| stand_json(spaces::arrival(&p.space, to_of(a.v(3)).as_ref()))),
        "roofFloor" => {
            let b = building_by_id(a.s(0), a.edits(1).as_ref(), a.s(2)).unwrap();
            spaces::roof_of(&b).map_or(Value::Null, |r| floor(30, |x, z| spaces::roof_solid(&r, x, z, interior::WALKER), |x, z| interior::nearest(&r.points, x, z, interior::REACH).map(first_letter), |x, z| (b.x as f64 + x as f64 * 0.83, b.z as f64 + z as f64 * 0.83)))
        }
        "nearest" => {
            let points: Vec<_> = a.v(0).as_array().unwrap().iter().enumerate().map(|(i, p)| interior::Point { id: i.to_string(), kind: "link", to: None, x: p[0].as_f64().unwrap(), z: p[1].as_f64().unwrap(), label: String::new(), hidden: false }).collect();
            interior::nearest(&points, a.f(1), a.f(2), a.f(3)).map_or(Value::Null, |p| json!(p.id.parse::<i64>().unwrap()))
        }
        "entries" => {
            let (e, found) = (a.edits(1), a.v(2).as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_owned()).collect::<Vec<_>>());
            let e = e.as_ref();
            json!([found_json(&spaces::found_entries(a.s(0), e, &found), "building", building_json), found_json(&spaces::outer_entries(a.s(0), e), "building", building_json), found_json(&transit::station_entries(a.s(0), e), "station", station_json), found_json(&transit::monorail_entries(a.s(0), e), "stop", mono_json)])
        }
        "furnish" => {
            let plain = interior(&building_by_id(a.s(0), a.edits(1).as_ref(), a.s(2)).unwrap()).unwrap();
            let room = furnish::furnish(plain.clone(), Some(&schema::valid_room_edit(a.v(3)).unwrap()));
            let reach = furnish::room_reach(&room);
            let (mut points, mut seats): (Vec<_>, Vec<_>) = (reach.points.iter().collect(), reach.seats.iter().collect());
            points.sort(); seats.sort();
            let pieces: Value = furnish::room_pieces(&room).iter().map(|p| json!({ "ref": p.at, "part": p.part, "name": p.name, "x": n(p.x), "z": n(p.z), "rot": p.rot, "own": p.own, "raised": p.raised, "fixed": p.fixed })).collect();
            json!([pieces, interior::room_digest(&room), { "entry": reach.entry, "points": points, "seats": seats, "cells": reach.cells }, tried(furnish::check_furnished(&plain, &room).map(|()| Value::Null)),
                room.parts.iter().enumerate().filter(|(_, p)| p.own.is_some()).map(|(i, p)| tried(furnish::check_piece(&room, p, room.parts.iter().enumerate().filter(|(k, _)| *k != i).map(|(_, o)| o)).map(|()| Value::Null))).collect::<Value>()])
        }
        "stations" => transit::stations_for(a.s(0), a.edits(1).as_ref(), (a.i(2), a.i(3)), a.i(4)).iter().map(station_json).collect(),
        "stationNear" => station_json(&transit::station_near(a.s(0), a.edits(1).as_ref(), a.f(2), a.f(3))),
        "trip" => { let p = |i: usize| (a.v(i)[0].as_i64().unwrap(), a.v(i)[1].as_i64().unwrap()); let t = transit::trip(p(0), p(1)); json!([trip_json(&t), t.words()]) }
        "routes" => {
            let (e, from) = (a.edits(1), (a.v(2)[0].as_f64().unwrap(), a.v(2)[1].as_f64().unwrap()));
            a.v(3).as_array().unwrap().iter().map(|id| {
                let r = transit::route_to(a.s(0), e.as_ref(), from, &building_by_id(a.s(0), e.as_ref(), id.as_str().unwrap()).unwrap());
                let subway = r.subway.as_ref().map(|(s, t)| json!({ "from": station_json(&s.from), "to": station_json(&s.to), "trip": trip_json(t), "walkIn": n(s.walk_in), "walkOut": n(s.walk_out), "minutes": n(s.minutes) }));
                json!({ "feet": { "metres": n(r.metres), "minutes": n(r.minutes_on_foot) }, "subway": subway, "monorail": r.monorail.as_ref().map(|m| ride_json(m, mono_json)), "bus": r.bus.as_ref().map(|b| ride_json(b, bus_json)), "monorailTransfer": r.transfer.as_ref().map(|m| ride_json(m, mono_json)), "monorailMulti": r.multi.as_ref().map(|m| json!({ "from": mono_json(&m.from), "to": mono_json(&m.to), "legs": m.legs.iter().map(|leg| json!({ "from": mono_json(&leg.from), "to": mono_json(&leg.to) })).collect::<Vec<_>>(), "walkIn": n(m.walk_in), "walkOut": n(m.walk_out), "rideMinutes": n(m.ride_minutes), "minutes": n(m.minutes) })), "best": r.best.id(), "words": r.words })
            }).collect()
        }
        "busLine" => { let e = a.edits(1); let (x, z) = (a.i(2), a.i(3)); json!([transit::bus_line(a.s(0), e.as_ref(), x, z, transit::BUS_REACH).iter().map(bus_json).collect::<Value>(), transit::bus_line_name(x), transit::bus_stop(a.s(0), e.as_ref(), x, z).as_ref().map(bus_json)]) }
        "monorail" => {
            let (e, x) = (a.edits(1), a.i(2));
            json!([transit::monorail_stop(a.s(0), e.as_ref(), x).as_ref().map(mono_json), (x.abs() <= 4000).then(|| transit::monorail_stops(a.s(0), e.as_ref(), x).iter().map(mono_json).collect::<Value>()), transit::monorail_near(a.s(0), e.as_ref(), x as f64 * 192.0 + 98.5, MONORAIL.door_z + 2.0, 3.5).as_ref().map(mono_json),
                { "cz": MONORAIL.cz, "z": n(MONORAIL.z), "beam": n(MONORAIL.beam), "top": n(MONORAIL.top), "side": n(MONORAIL.side), "doorZ": n(MONORAIL.door_z) }])
        }
        "cars" => transit::monorail_cars(a.s(0), a.f(1), a.f(2), a.f(3)).iter().map(|c| json!({ "x": n(c.x), "z": n(c.z), "y": n(c.y), "rot": c.rot })).collect(),
        "traffic" => {
            let streets = Streets { closed: &|x, z| (x + 2 * z) % 5 == 0, has_bus: &|i| i % 2 == 0, density: a.f(5), held: a.v(6).as_bool().unwrap().then_some(&Brakes as &dyn Held) };
            transit::traffic(a.s(0), a.f(1), a.f(2), a.f(3), a.f(4), &streets).iter().map(|v| json!({ "part": v.part, "x": n(v.x), "z": n(v.z), "rot": v.rot, "paint": v.paint, "id": v.id, "lane": v.lane, "speed": n(v.speed) })).collect()
        }
        "sky" => {
            let (at, live) = (when(a.v(1)), a.v(4));
            let season = atmosphere::season_of(a.v(1)[5].as_str().unwrap(), at);
            let f = |k: &str| live[k].as_f64().unwrap_or(0.0);
            let live = live.is_object().then(|| LiveWeather { fall: live["fall"].as_str().unwrap_or(""), mist: f("mist"), strength: f("strength"), clouds: f("clouds"), drift: f("drift") });
            json!([n(atmosphere::hours_of(a.s(3), at)), sky_json(&atmosphere::sky_of(a.s(0), at, a.s(2), season, live))])
        }
        "air" => env_json(&atmosphere::weathered(scene::themed_env(scene::env_at(a.f(0)), looks::theme(a.s(1)).unwrap()), &sky_of(a.v(2)))),
        "drops" => { let sky = sky_of(a.v(0)); let d = atmosphere::precipitation(&sky, [a.f(1), a.f(2), a.f(3)], a.f(4), a.f(5)); let mut l = vec![]; scene::put_drops(&mut l, &d, sky.fall == "snow", 1.5); json!([d.iter().map(|d| ns(d)).collect::<Value>(), l.len()]) }
        "strange" => a.square(1, |(x, z)| atmosphere::strange_at(a.s(0), &block_of(a.s(0), x, z, None), a.f(4), a.i(5)).map_or(Value::Null, |s| match s { Strange::Figure { x, z, gone } => json!({ "kind": "figure", "x": x, "z": z, "gone": gone }), Strange::Flicker { building, rate } => json!({ "kind": "flicker", "building": building, "rate": rate }) })),
        "draw" => {
            let (e, lit) = (a.edits(1), |b: &Building| (b.floors % 2 == 0).then(|| b.floors as f64 / 50.0));
            let draw = scene::Draw { theme: looks::theme(a.s(7)).unwrap(), season: a.s(8), ..scene::Draw::new(scene::preset(a.s(5)).unwrap(), a.i(6) == 0, &lit) };
            a.square(2, |(x, z)| lists_json(&scene::build_block(&block_of(a.s(0), x, z, e.as_ref()), &draw)))
        }
        "drawRoom" => match spaces::space_at(a.s(0), a.edits(1).as_ref(), &to_of(a.v(2)).unwrap()).unwrap().space { Space::Inside(r) => lists_json(&scene::build_room(&r)), _ => panic!("a roof is no room") },
        // The matrix is the recorded one: the renderer's own is not part of this crate.
        "view" => {
            let view: [f32; 16] = std::array::from_fn(|i| a.v(3)[i].as_f64().unwrap() as f32);
            let mut at = [0; 4];
            let blocks: Vec<cull::Loaded> = (0..169).map(|k| (k % 13 - 6, k / 13 - 6)).map(|(x, z): (i32, i32)| {
                let n = std::array::from_fn(|i| liminal_city::mix(liminal_city::hash_text(a.s(2)), &[x, z, i as i32]) as usize % 4 * i);
                let b = cull::Loaded { bounds: cull::Bounds { x0: f64::from(x * 64), z0: f64::from(z * 64), x1: f64::from(x * 64 + 64), z1: f64::from(z * 64 + 64), top: f64::from(12 + ((x * 7 + z * 13) & 63)), low: -1.0 }, at, n };
                at = std::array::from_fn(|i| at[i] + n[i]);
                b
            }).collect();
            let seen = cull::runs_in_view(&view, &blocks);
            json!([a.v(3), blocks.iter().map(|b| if cull::out_of_view(&view, &b.bounds) { '0' } else { '1' }).collect::<String>(), { "runs": seen.runs.iter().map(|r| r.iter().map(|(at, n)| json!([at, n])).collect::<Value>()).collect::<Value>(), "seen": seen.seen, "total": seen.total }])
        }
        "walk" => {
            let solid = |x: f64, z: f64, r: f64| (x + r > 3.0 && x - r < 6.0 && z + r > -4.0 && z - r < 40.0) || x - r < -30.0;
            let (mut p, mut c) = (walk::Walker { yaw: 0.3, ..Default::default() }, walk::Flyer { y: 5.0, yaw: -1.0, ..Default::default() });
            let steps: Value = a.v(1).as_array().unwrap().iter().map(|s| {
                let on = |k: &str| s[0].as_array().unwrap().iter().any(|v| v == k);
                let input = walk::Input { forward: on("forward"), back: on("back"), left: on("left"), right: on("right"), turn_left: on("turnLeft"), turn_right: on("turnRight"), sprint: on("sprint"), rise: on("rise"), sink: on("sink") };
                let moved = walk::step_walker(&mut p, input, s[1].as_f64().unwrap(), a.s(0), solid);
                walk::step_free(&mut c, input, s[1].as_f64().unwrap());
                json!([n(moved), { "x": n(p.x), "z": n(p.z), "yaw": n(p.yaw) }, { "x": n(c.x), "y": n(c.y), "z": n(c.z), "yaw": n(c.yaw) }])
            }).collect();
            let at = |(x, z): (f64, f64)| ns(&[x, z]);
            json!([steps, at(walk::settle(4.5, 10.0, solid)), at(walk::settle(100.0, 0.0, solid)), at(walk::settle(1.0, 2.0, |_, _, _| true))])
        }
        _ => life::call(name, a),
    }
}
fn fixture() -> Value { serde_json::from_str(include_str!("../../../../../test/fixtures/city/contract.json")).unwrap() }
fn list(v: &Value) -> &Vec<Value> { v.as_array().unwrap() }
fn place_of(v: &Value) -> (i64, i64) { (v["cx"].as_i64().unwrap(), v["cz"].as_i64().unwrap()) }
fn agree(got: &Value, want: &Value) { let (got, want) = (canonical(got), canonical(want)); assert!(got == want, "\n   got  {got}\n   want {want}"); }
fn when(v: &Value) -> When { let i = |k: usize| v[k].as_i64().unwrap_or(30); When { year: i(0), month: i(1), day: i(2), hour: i(3), minute: i(4) } }
/// Whether two answers are the same but for the last digits of a number.
fn close(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => { let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap()); (x - y).abs() <= 1e-12 * x.abs().max(y.abs()).max(1.0) }
        (Value::Array(x), Value::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(x, y)| close(x, y)),
        (Value::Object(x), Value::Object(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| close(v, w))),
        _ => a == b,
    }
}
#[test]
fn the_sky_stations_and_furniture_match_the_shared_contract() {
    let f = fixture();
    for c in list(&f["air"]) {
        let (at, seed) = (when(&c["at"]), c["seed"].as_str().unwrap());
        let season = atmosphere::season_of(if c["south"] == true { "auto-south" } else { "auto" }, at);
        let mut got = sky_json(&atmosphere::sky_of(seed, at, "auto", season, None));
        for k in ["season", "source"] { got.as_object_mut().unwrap().shift_remove(k); }
        assert_eq!(season, c["season"]); agree(&got, &c["sky"]);
    }
    let laid = schema::parse_layout(f["layouts"]["text"].as_str().unwrap()).unwrap();
    let of = |seed: &str, e: Option<&Edits>| transit::stations_for(seed, e, (0, 0), 0).iter().map(|s| { let mut v = station_json(s); v.as_object_mut().unwrap().shift_remove("districtId"); v }).collect::<Value>();
    for g in list(&f["stations"]["generated"]) { agree(&of(g["seed"].as_str().unwrap(), None), &g["stations"]); }
    agree(&of(&laid.seed, Some(&laid.edits)), &f["stations"]["laid"]);
    let furniture: Value = serde_json::from_str(include_str!("../../../../../test/fixtures/city/furniture.json")).unwrap();
    let plain = interior(&building_by_id(&laid.seed, Some(&laid.edits), furniture["id"].as_str().unwrap()).unwrap()).unwrap();
    for c in list(&furniture["cases"]) {
        let room = furnish::furnish(plain.clone(), Some(&schema::valid_room_edit(&c["edit"]).unwrap()));
        let checked = room.parts.iter().filter(|p| p.own.is_some()).try_for_each(|p| furnish::check_piece(&room, p, room.parts.iter().filter(|o| !std::ptr::eq(*o, p)))).and_then(|()| furnish::check_furnished(&plain, &room));
        match c["refusal"].as_str() { Some(why) => assert_eq!(checked, Err(why.to_owned()), "{}", c["name"]), None => { assert_eq!(checked, Ok(()), "{}", c["name"]); assert_eq!(interior::room_digest(&room), c["digest"], "{}", c["name"]); } }
    }
}
#[test]
fn templates_and_examples_are_the_originals() {
    let data = |k| liminal_city::data::rows(k);
    for (got, want) in templates::templates().zip(data("templates")) { agree(&json!({ "id": got.id, "label": got.label, "type": got.kind, "style": got.style, "floors": got.floors, "w": got.w, "d": got.d }), want); }
    assert_eq!((templates::templates().count(), templates::examples().len()), (data("templates").len(), data("examples").len()));
    // The original keeps an example as written; read as a layout it gains only the tables it leaves out.
    for (got, want) in templates::examples().iter().zip(data("examples")) { agree(&got.layout.json(), &schema::valid_layout(&want["layout"]).unwrap().json()); assert_eq!((got.id, got.about), (want["id"].as_str().unwrap(), want["about"].as_str().unwrap())); assert!(!directory(&got.layout.seed, Some(&got.layout.edits)).is_empty()); }
}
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
        let name = c[0].as_str().unwrap();
        let answer = call(name, &Args(c[1].as_array().unwrap(), &file["docs"]));
        let got = canonical(&answer);
        let ok = match c[2]["sha"].as_str() { _ if c[2].get("roughly").is_some() => life::roughly(&answer, &c[2]["roughly"]), _ if c[2].get("near").is_some() => close(&answer, &c[2]["near"]), Some(want) => sha(&got) == want, None => got == canonical(&c[2]) };
        if !ok { bad.push(format!("{name} {}\n   got  {}\n   want {}", js::head(&c[1].to_string(), 400), js::head(&got, 700), js::head(&canonical(&c[2]), 700))); }
    }
    assert!(cases.len() > 1500, "{}", cases.len());
    assert!(bad.is_empty(), "{} of {} differ:\n{}", bad.len(), cases.len(), bad.iter().take(8).cloned().collect::<Vec<_>>().join("\n"));
}
