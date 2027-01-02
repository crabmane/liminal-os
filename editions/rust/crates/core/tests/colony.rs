//! The colony simulation against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{Res, Value};
use liminal_core::colony::Colony;

struct Sim(Colony);
impl Subject for Sim {
    fn open(x: &Stage) -> Res<Self> { Colony::open(&x.dir, x.clock.clone()).map(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let (c, project, staff) = (&self.0, a[0].as_str(), &a[1]);
        let p = project.unwrap_or("");
        let rows = |r: Vec<liminal_base::Map<String, Value>>| r.into_iter().map(Value::Object).collect();
        Ok(match op {
            "sync" => c.sync(project, staff)?,
            "assignJob" => c.assign_job(p, staff, &a[2])?,
            "createFaction" => c.create_faction(p, staff, &a[2])?,
            "assignFaction" => c.assign_faction(p, staff, &a[2])?,
            "truce" => c.truce(p, staff, &a[2])?,
            "chatLog" => rows(c.chat_log(project, staff, &a[2])?),
            "chatSave" => rows(c.chat_save(p, staff, &a[2], a[3].as_str().unwrap_or(""), &a[4])?),
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_colony_answers_as_recorded() { assert_eq!(run::<Sim>(include_str!("../../../cases/colony.json")), 8); }
#[test] fn its_days_pass_as_recorded() { assert_eq!(run::<Sim>(include_str!("../../../cases/colony-days.json")), 7); }
