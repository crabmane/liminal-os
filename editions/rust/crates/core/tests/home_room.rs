//! The rules of the owner's room, and what can stand in it, against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Res, Value};
use liminal_core::home::{self, catalog, ideas::IDEAS};

fn text(v: &Value) -> Value { js::stringify(v).into() }
fn finishes(list: &[(&str, &str, &str)]) -> Vec<Value> { list.iter().map(|f| json!([f.0, f.1, f.2])).collect() }

struct Room(Value);
impl Subject for Room {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(home::empty_room())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let things = |r: &Value| r["things"].as_array().cloned().unwrap_or_default();
        Ok(match op {
            "catalogue" => catalog::CATALOG.iter().map(|p| {
                let colors: liminal_base::Map<String, Value> = p.colors.iter().map(|(k, v)| (k.to_string(), (*v).into())).collect();
                let sits = format!("{:?}", p.sits).to_lowercase();
                let whole = [[0.0, 0.0, p.size[0], p.size[2]]];
                text(&json!([p.id, p.name, p.size, colors, sits, p.tops, if p.feet.is_empty() { &whole } else { p.feet }, p.blocks(), p.switch, p.text, p.picture, p.y]))
            }).collect(),
            "finishes" => text(&json!([finishes(catalog::WALLS), finishes(catalog::FLOORS), catalog::VIEWS, catalog::MOODS])),
            "idea" => { let i = &IDEAS[a[0].as_u64().unwrap_or(0) as usize]; self.0 = i.room()?; json!([i.id, i.name, i.about, text(&self.0)]) }
            "do" => { self.0 = home::change(&self.0, &a[0])?; text(&self.0) }
            "room" => { self.0 = home::valid_room(&a[0])?; text(&self.0) }
            "levels" => home::levels(&self.0)?.iter().map(|l| text(&json!([l.id, l.y, l.under]))).collect(),
            "footprints" => things(&self.0).iter().map(|t| Ok(text(&json!(home::footprint(t)?)))).collect::<Res<Value>>()?,
            "walk" => {
                let (w, d) = (self.0["size"]["w"].as_f64().unwrap_or(0.0), self.0["size"]["d"].as_f64().unwrap_or(0.0));
                let mut out = Vec::new();
                for z in 0..=((d + 1.0) * 2.0) as i32 { for x in 0..=((w + 1.0) * 2.0) as i32 {
                    let at = |n: i32| f64::from(n) / 2.0 - 0.5;
                    out.push(home::blocked(&self.0, at(x), at(z), a[0].as_f64().unwrap_or(0.0), a[1].as_str())?.unwrap_or_else(|| "-".into()));
                } }
                out.join(" ").into()
            }
            "nearestWall" => a.iter().map(|p| home::nearest_wall(&self.0, p[0].as_f64().unwrap_or(0.0), p[1].as_f64().unwrap_or(0.0))).collect(),
            "quiet" => a.iter().map(home::is_quiet).collect(),
            "picture" => { let p = home::valid_picture(&a[0])?; json!({"name": p.name, "side": p.side, "dots": p.dots}) }
            "note" => { let (title, text) = home::valid_note(&a[0])?; json!({"title": title, "text": text}) }
            "desk" => text(&home::valid_desk(&a[0])?),
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_room_answers_as_recorded() { assert_eq!(run::<Room>(include_str!("../../../cases/home-room.json")), 19); }
