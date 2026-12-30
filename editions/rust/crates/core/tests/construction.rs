//! The buildings in the wings against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{Res, Value};
use liminal_core::{construction::ConstructionStore, layout::LayoutStore};
use std::rc::Rc;

struct Site(Rc<LayoutStore>, ConstructionStore);
impl Subject for Site {
    fn open(x: &Stage) -> Res<Self> {
        let layout = Rc::new(LayoutStore::open(&x.dir)?);
        Ok(Self(layout.clone(), ConstructionStore::open(layout, x.clock.clone())?))
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        // Which projects or departments exist is the last argument.
        let exists = |id: &str| a.get(3).and_then(Value::as_array).is_some_and(|l| l.iter().any(|x| x == id));
        match op {
            "catalog" => Ok(ConstructionStore::catalog()),
            "seed" => self.0.seed(&a[0]),
            "list" => self.1.list(&a[0]),
            "build" => self.1.build(&a[0], &a[1], &a[2], exists),
            "claimProperty" => self.1.claim_property(&a[0], &a[1], &a[2], exists),
            "demolish" => self.1.demolish(&a[0], &a[1]),
            _ => panic!("no call {op}"),
        }
    }
}
#[test] fn buildings_answer_as_recorded() { assert_eq!(run::<Site>(include_str!("../../../cases/construction.json")), 7); }
