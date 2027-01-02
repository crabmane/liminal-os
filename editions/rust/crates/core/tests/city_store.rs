//! The saved city of one world against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Clock, Fail, Map, Res, Value};
use liminal_city::{generate::{Block, Building}, schema::valid_plugin_type, types::{set_plugin_types, Opens}};
use liminal_core::{city_store::CityStore, layout::LayoutStore};

/// An object without the fields the original leaves undefined.
fn object<const N: usize>(list: [(&str, Option<Value>); N]) -> Value { Value::Object(list.into_iter().filter_map(|(k, v)| Some((k.to_owned(), v?))).collect::<Map<_, _>>()) }
/// Fields by name: the port's buildings are structs, whose fields have no order.
fn by_name(v: Value) -> Value {
    match v {
        Value::Object(m) => { let mut m: Vec<_> = m.into_iter().map(|(k, v)| (k, by_name(v))).collect(); m.sort_by(|a, b| a.0.cmp(&b.0)); Value::Object(m.into_iter().collect()) }
        Value::Array(a) => a.into_iter().map(by_name).collect(),
        v => v,
    }
}
fn on(b: bool) -> Option<Value> { b.then(|| json!(true)) }
fn building(b: &Building) -> Value {
    object([("id", Some(json!(b.id))), ("type", Some(json!(b.kind))), ("districtId", Some(json!(b.district_id))), ("name", Some(json!(b.name))), ("style", Some(json!(b.style))), ("floors", Some(json!(b.floors))), ("tint", Some(json!(b.tint))),
        ("x", Some(json!(b.x))), ("z", Some(json!(b.z))), ("w", Some(json!(b.w))), ("d", Some(json!(b.d))), ("h", Some(json!(b.h))), ("rot", Some(json!(b.rot))), ("door", Some(json!([b.door.0, b.door.1]))), ("origin", Some(json!(b.origin.name()))),
        ("app", b.app.as_ref().map(|a| a.as_ref().map_or(Value::Null, Opens::json))), ("room", b.room.clone().map(Value::from)), ("roomKey", b.room_key.clone().map(Value::from)), ("edited", on(b.edited))])
}
fn block(b: &Block) -> Value {
    let props: Value = b.props.iter().map(|p| object([("part", Some(json!(p.part))), ("x", Some(json!(p.x))), ("z", Some(json!(p.z))), ("rot", Some(json!(p.rot))), ("id", p.id.clone().map(Value::from)), ("owner", on(p.owner)), ("transit", on(p.transit))])).collect();
    object([("cx", Some(json!(b.cx))), ("cz", Some(json!(b.cz))), ("districtId", Some(json!(b.district_id))), ("core", Some(json!(b.core))), ("zone", Some(json!(b.zone))), ("pattern", Some(json!(b.pattern))), ("buildings", Some(b.buildings.iter().map(building).collect())), ("props", Some(props)),
        ("landscaped", on(b.landscaped)), ("street", b.walk.then(|| json!("walk"))), ("entrance", b.entrance.map(|(x, z)| json!({ "x": x, "z": z })))])
}
struct City(LayoutStore, Clock);
impl Subject for City {
    fn open(x: &Stage) -> Res<Self> { let layout = LayoutStore::open(&x.dir)?; CityStore::of(layout.db(), x.clock.clone())?; Ok(Self(layout, x.clock.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        // The original adds its row when the world opens, and not again before each call.
        let gone = self.0.db().int("SELECT count(*) FROM city_state", &[])? == 0;
        let c = CityStore::of(self.0.db(), self.1.clone())?;
        if gone { self.0.db().exec("DELETE FROM city_state")?; }
        let v = |i: usize| a.get(i).unwrap_or(&Value::Null);
        let floats = |f: &[f32]| f.iter().map(|x| js::num(f64::from(*x))).collect::<Value>();
        Ok(match op {
            "state" => c.state()?,
            "log" => c.log(a.first().map_or(50, |n| n.as_i64().unwrap_or(0)))?.into_iter().map(Value::Object).collect(),
            "directory" => c.directory()?.iter().map(|b| Value::from(b.id.as_str())).collect(),
            "find" => c.find(v(0))?.as_ref().map_or(Value::Null, |b| by_name(building(b))),
            "block" => by_name(block(&c.block(v(0).as_i64().unwrap_or(0), v(1).as_i64().unwrap_or(0))?)),
            "setSeed" => c.set_seed(v(0))?,
            "house" => c.house(v(0), v(1))?,
            "dress" => c.dress(v(0), v(1))?,
            "alter" => c.alter(v(0), v(1))?,
            "move" => c.move_to(v(0), v(1))?,
            "assign" => c.assign(v(0), v(1))?,
            "nameDistrict" => c.name_district(v(0), v(1))?,
            "landscape" => c.landscape(v(0), v(1), v(2))?,
            "setTheme" => c.set_theme(v(0))?,
            "addProp" => c.add_prop(v(0))?,
            "removeProp" => c.remove_prop(v(0))?,
            "models" => c.models()?.into_iter().map(Value::Object).collect(),
            "addModel" => { let bytes = v(1).as_str().map(|h| (0..h.len()).step_by(2).map(|i| u8::from_str_radix(&h[i..i + 2], 16).expect("hex")).collect::<Vec<u8>>()); c.add_model(v(0), bytes.as_deref())? }
            "modelMesh" => { let m = c.model_mesh(v(0))?; json!({"positions": floats(&m.positions), "colors": floats(&m.colors), "triangles": m.triangles, "size": m.size.iter().map(|s| js::num(*s)).collect::<Value>()}) }
            "removeModel" => c.remove_model(v(0))?,
            "placeModel" => c.place_model(v(0))?,
            "unplaceModel" => c.unplace_model(v(0))?,
            "found" => c.found(v(0))?,
            "place" => c.place(v(0))?,
            "remove" => c.remove(v(0))?,
            "restore" => c.restore(v(0))?,
            "furnish" => c.furnish(v(0), v(1))?,
            "refurnish" => c.refurnish(v(0), v(1), v(2))?,
            "unfurnish" => c.unfurnish(v(0), v(1))?,
            "clearRoom" => c.clear_room(v(0))?,
            "exportBuilding" => c.export_building(v(0))?.into(),
            "placeTemplate" => c.place_template(v(0), v(1))?,
            "undo" => c.undo()?,
            "export" => c.export(a.first().unwrap_or(&"City layout".into()))?.into(),
            "import" => c.import(v(0))?,
            "reset" => c.reset()?,
            "spaces" => { let text = " ".repeat(v(1).as_u64().unwrap_or(0) as usize).into(); if v(0) == "import" { c.import(&text)? } else { c.place_template(&text, &json!({"x": 1, "z": 1}))? } }
            "plugins" => { set_plugin_types(v(0).as_array().expect("list").iter().map(|p| valid_plugin_type(p[0].as_str().unwrap_or(""), &p[1]).map_err(Fail)).collect::<Res<_>>()?); Value::Null }
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_city_answers_as_recorded() { assert_eq!(run::<City>(include_str!("../../../cases/city-store.json")), 11); }
#[test] fn rooms_are_furnished_as_recorded() { assert_eq!(run::<City>(include_str!("../../../cases/city-rooms.json")), 3); }
#[test] fn models_are_read_as_recorded() { assert_eq!(run::<City>(include_str!("../../../cases/city-models.json")), 2); }
