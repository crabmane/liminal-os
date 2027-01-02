//! The rehearsal without a window against what the original JavaScript printed.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Clock, Res, Value};
use liminal_core::{mall::Mall, rehearse::rehearse};

struct Desk(std::path::PathBuf, Clock);
impl Subject for Desk {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone(), x.clock.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        if op == "claim" { return Ok(Mall::open(&self.0, self.1.clone())?.claim(a[0].as_str().unwrap_or(""))?.into()); }
        let (mut said, ready) = rehearse(&self.0, self.1.clone())?;
        said["profile"] = (said["profile"] == *self.0.to_string_lossy()).into();
        Ok(json!([said, ready]))
    }
}
#[test] fn the_rehearsal_answers_as_recorded() { assert_eq!(run::<Desk>(include_str!("../../../cases/rehearse.json")), 3); }
