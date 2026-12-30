//! Friendships and shared scenes against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{Res, Value};
use liminal_core::colony::Colony;
use liminal_core::crew_life::{scene, CrewLife};
use std::rc::Rc;

struct Life(CrewLife);
impl Subject for Life {
    fn open(x: &Stage) -> Res<Self> { CrewLife::open(Rc::new(Colony::open(&x.dir, x.clock.clone())?), x.clock.clone()).map(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let l = &self.0;
        Ok(match op {
            "scene" => scene(&a[0], &a[1]),
            "pair" => CrewLife::pair(&a[0])?.to_vec().into(),
            "bonds" => l.bonds()?.into_iter().map(Value::Object).collect(),
            "offer" => l.offer(&a[0])?.map_or(Value::Null, Value::Object),
            "choose" => l.choose(&a[0])?.map_or(Value::Null, Value::Object),
            "forget" => l.forget(&a[0])?.into(),
            "view" => l.view(&a[0])?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn crew_life_answers_as_recorded() { assert_eq!(run::<Life>(include_str!("../../../cases/crew-life.json")), 6); }
