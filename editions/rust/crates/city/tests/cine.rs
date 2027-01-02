//! The Cinematic look's rules, shapes and instance lists against what the original made of them.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, js, json, Res, Value};
use liminal_city::atmosphere::{Sky, Weather};
use liminal_city::cine::build::{self, car_lamps, fine_badge, fine_bit, fine_block, fine_figure, fine_room, fine_seated, hand_lamp, Act, Fineness, Made, Wear};
use liminal_city::cine::detail::{beat_of, draws_in_software, worth_trying, Detail};
use liminal_city::cine::lamps::{Lamp, LampTable, Seen};
use liminal_city::cine::materials::{front, front_table, material_table, windows_of, Mat, FRONTS, LAYERS, MATERIALS};
use liminal_city::cine::shapes::{make_shapes, Fine, SHAPES};
use liminal_city::cine::light::{light_at, moon, sun_at, through_air, Light};
use liminal_city::generate::block_of;
use liminal_city::interior::To;
use liminal_city::{looks::theme, spaces::{space_at, Space}};
use sha2::{Digest, Sha256};

fn short(v: f64) -> Value { js::num(js::round(v * 1e7) / 1e7 + 0.0) }
fn shorts(v: impl IntoIterator<Item = f64>) -> Value { v.into_iter().map(short).collect() }
fn sha(bytes: impl AsRef<[u8]>) -> String { Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect() }
/// A long list as its length and the start of its SHA-256; what is under a millionth counts as nothing.
fn digest(l: &[f32]) -> String { if l.is_empty() { return "-".into(); } format!("{}:{}", l.len(), &sha(l.iter().flat_map(|v| if v.abs() < 1e-6 { 0.0f32 } else { *v }.to_le_bytes()).collect::<Vec<u8>>())[..20]) }
fn made(m: &Made) -> Value {
    let lamps: Vec<f32> = m.lamps.iter().flat_map(|l| { let ([x, y, z], [r, g, b], [a, c, d]) = (l.at, l.color, l.dir); [x, y, z, l.reach, r, g, b, l.width, a, c, d, l.cone, f64::from(u8::from(l.always))] }).map(|v| v as f32).collect();
    format!("{} lamps {}", m.lists.iter().map(|l| digest(l)).collect::<Vec<_>>().join(" "), digest(&lamps)).into()
}
fn f(v: &Value) -> f64 { v.as_f64().unwrap_or(0.0) }
fn fs<const N: usize>(v: &Value) -> [f64; N] { std::array::from_fn(|i| f(&v[i])) }
fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn sky(v: &Value) -> Option<Sky> { v.is_object().then(|| Sky { kind: Weather::Clear, fall: match text(&v["fall"]) { "rain" => "rain", "snow" => "snow", _ => "dry" }, strength: f(&v["strength"]), mist: f(&v["mist"]), clouds: f(&v["clouds"]), wind: 0.0, season: "summer", source: "chosen", words: String::new() }) }
fn light_json(l: &Light) -> Value {
    json!({ "sun": shorts(l.sun), "moon": shorts(l.moon), "day": short(l.day), "night": short(l.night), "clouds": short(l.clouds), "mist": short(l.mist), "from": shorts(l.from), "light": shorts(l.light), "sunPower": shorts(l.sun_power), "sunLight": shorts(l.sun_light),
        "soft": short(l.soft), "haze": short(l.haze), "hazeFall": short(l.haze_fall), "seeFar": short(l.see_far), "lift": short(l.lift), "wet": short(l.wet), "snow": short(l.snow) })
}
fn ring(n: i32) -> Vec<Lamp> { (0..n).map(|i| { let v = f64::from; Lamp { at: [v(i * 37 % 200) - 100.0, 3.0 + v(i % 5), v(i * 53 % 260) - 130.0], reach: 5.0 + v(i % 13), color: [if i % 3 != 0 { 9.0 } else { 0.4 }, 0.5, v(i % 7)], width: 0.2, dir: [0.0, -1.0, 0.0], cone: v(i % 2), always: i % 4 == 0 } }).collect() }
fn place(v: &Value) -> To { let (k, v) = v.as_object().and_then(|m| m.iter().next()).expect("a place"); let at = || (v[0].as_i64().unwrap(), v[1].as_i64().unwrap()); match k.as_str() { "room" => To::Room(text(v).into()), "under" => To::Under(at()), "platform" => To::Platform(at()), "corridor" => To::Corridor(v.as_i64().unwrap()), _ => To::Mall(v.as_i64().unwrap()) } }

struct Look(Vec<Vec<f32>>);
impl Subject for Look {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(vec![])) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let n = |i: usize| f(&a[i]);
        Ok(match op {
            "tables" => json!({ "layers": LAYERS.iter().map(|l| json!([l.0, js::num(l.1)])).collect::<Value>(), "materials": MATERIALS.iter().map(|m| m.id).collect::<Vec<_>>(), "table": shorts(material_table().as_flattened().iter().map(|v| f64::from(*v))), "fronts": FRONTS.iter().map(|f| f.id).collect::<Vec<_>>(), "front": shorts(front_table().as_flattened().iter().map(|v| f64::from(*v))) }),
            "windows" => a[1].as_array().unwrap().iter().map(|w| { let (n, each) = windows_of(front(text(&a[0])).1, f(w)); json!([n, short(each)]) }).collect(),
            "air" => shorts(through_air(fs(&a[0]), n(1))), "sun" => shorts(sun_at(n(0))), "moon" => shorts(moon()), "light" => light_json(&light_at(n(0), sky(&a[1]).as_ref())),
            "lamps" => {
                let (city, eye) = (ring(n(0) as i32), fs::<3>(&a[2]));
                let mine = Lamp { at: [eye[0], eye[1] - 1.0, eye[2] - 3.0], reach: 9.0, color: [9.0; 3], width: 0.1, dir: [0.0, -1.0, 0.0], cone: 1.0, always: true };
                let mut t = LampTable::default();
                let count = t.sort(city.iter().chain([&mine]), &Seen { view_proj: fs::<16>(&a[1]).map(|v| v as f32), eye, focus: fs(&a[3]), half: n(4), night: n(5) });
                json!([count, digest(&t.data[..count * 12]), sha(t.tiles.iter().flat_map(|v| v.to_le_bytes()).collect::<Vec<u8>>()), t.tiles.iter().step_by(32).map(u16::to_string).collect::<Vec<_>>().join(" ")])
            }
            "detail" => {
                let or = |k: &str, v: f64| a[0].get(k).map_or(v, f);
                let mut d = Detail::new(or("steps", 4.0) as usize, or("start", 2.0) as usize, or("screen", 1.0 / 60.0));
                a[1].as_array().unwrap().iter().map(|r| { let mut at = 0; for _ in 0..f(&r[1]) as i32 { at = d.frame(f(&r[0])); } json!([at, d.top(), d.too_much()]) }).collect()
            }
            "card" => json!([draws_in_software(text(&a[0])), worth_trying(text(&a[0]))]),
            "beat" => beat_of(&a[0].as_array().unwrap().iter().map(f).collect::<Vec<_>>()).map_or(Value::Null, js::num),
            "shape" => { if self.0.is_empty() { self.0 = make_shapes().into(); } json!([NAMES[n(0) as usize], digest(&self.0[n(0) as usize])]) }
            "block" => { let how = &a[3]; made(&fine_block(&block_of(text(&a[0]), n(1) as i64, n(2) as i64, None), &Fineness { lit: &|b| (b.floors % 2 == 0).then_some(b.floors as f64 / 50.0), full: f(&how["lod"]) == 0.0, theme: theme(text(&how["theme"])).unwrap(), season: text(&how["season"]), turf: f(&how["turf"]) })) }
            "room" => { let p = space_at(text(&a[0]), None, &place(&a[1])).unwrap_or_else(|| panic!("{a:?}")); let Space::Inside(room) = p.space else { fail!("not a room") }; made(&fine_room(&room)) }
            "part" => { let mut m = Made::default(); build::lit_part(&mut m, text(&a[0]), [7.3, 0.2, -4.1], n(1) as i64); made(&m) }
            "figure" => {
                let hat = a[0].as_str();
                let look = Wear { skin: [0.8, 0.6, 0.5], top: [0.2, 0.3, 0.5], bottom: [0.1, 0.1, 0.2], hair: [0.3, 0.2, 0.1], hat, hat_color: (hat == Some("cap")).then_some([0.7, 0.1, 0.1]) };
                let act = a[4].is_object().then(|| Act { kind: a[4]["kind"].as_str(), t: f(&a[4]["t"]), head: f(&a[4]["head"]) });
                let mut m = Made::default();
                fine_figure(&mut m, [3.0, 0.2, -5.0], n(1), &look, n(2), n(3), act); fine_seated(&mut m, [1.0, 0.1, 2.0], n(1), &look, n(3), act);
                made(&m)
            }
            "bits" => {
                let (mut m, yaw, c) = (Made::default(), n(0), [0.1, 0.2, 0.3]);
                for (mesh, mat, glows) in [(Fine::Box, Mat::Cloth, false), (Fine::Round, Mat::Lit, true)] { fine_bit(&mut m, mesh, [1.0, 2.0, 3.0], yaw, c, [0.4, 0.5, 0.6], c, mat, glows); }
                m.lamps.push(hand_lamp([1.0, 2.0, 3.0], yaw)); car_lamps(&mut m.lamps, "bus", 5.0, 6.0, js::round(yaw) as i64); fine_badge(&mut m, [4.0, 5.0, 6.0], [1.0, 0.0, 0.0]);
                made(&m)
            }
            "dress" => { let mut l: Vec<f32> = a[0].as_array().unwrap().iter().map(|v| f(v) as f32).collect(); build::dress(&mut l); shorts(l.into_iter().map(f64::from)) }
            _ => fail!("No such call {op}"),
        })
    }
}
const NAMES: [&str; SHAPES] = ["box", "wedge", "cyl", "cone", "block", "treeA", "treeB", "treeFar", "bush", "turf", "car", "van", "bus", "carriage", "monorail", "streetlamp", "torso", "leg", "arm", "hand", "head", "hair", "round"];
#[test]
fn the_cinematic_look_is_the_originals() { assert_eq!(run::<Look>(include_str!("../../../cases/city-cine.json")), 11); }
