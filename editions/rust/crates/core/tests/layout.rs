//! The housing layout and the passage nooks against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{Res, Value};
use liminal_core::layout::{Layout, LayoutStore};

struct Housing(LayoutStore);
impl Subject for Housing {
    fn open(x: &Stage) -> Res<Self> { LayoutStore::open(&x.dir).map(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let m = &self.0;
        Ok(match op {
            "generate" => Layout::generate(&a[0])?.json(),
            "parse" => Layout::parse(&a[0])?.json(),
            "current" => m.current()?.json(),
            "state" => m.state()?,
            "export" => m.export()?.into(),
            "set" => m.set(&a[0], &a[1])?,
            "seed" => m.seed(&a[0])?,
            "import" => m.import(&a[0])?,
            "undo" => m.undo()?,
            "wingOverview" => m.wing_overview(&a[0])?,
            "wingState" => m.wing_state(&a[0], &a[1])?.into(),
            "wingSet" => m.wing_set(&a[0], &a[1], &a[2])?.into(),
            "wingSetMany" => m.wing_set_many(&a[0], &a[1], &a[2])?,
            "wingClear" => m.wing_clear(&a[0])?,
            "wingUndo" => m.wing_undo(&a[0])?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn housing_answers_as_recorded() { assert_eq!(run::<Housing>(include_str!("../../../cases/layout.json")), 13); }
