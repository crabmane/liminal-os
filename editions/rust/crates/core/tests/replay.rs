//! The native stores against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, Res, Value};
use liminal_core::{mall::Mall, multiverse::Multiverse};

fn s(a: &[Value], i: usize) -> &str { a.get(i).and_then(Value::as_str).unwrap_or("") }
fn yes(a: &[Value], i: usize) -> bool { a.get(i) == Some(&Value::Bool(true)) }
fn n(a: &[Value], i: usize) -> i64 { a.get(i).and_then(js::safe_int).unwrap_or(0) }
fn rows(r: Vec<liminal_base::Map<String, Value>>) -> Value { r.into_iter().map(Value::Object).collect() }

fn mall(m: &Mall, op: &str, a: &[Value]) -> Res<Value> {
    Ok(match op {
        "claim" => Value::Object(m.claim(s(a, 0))?),
        "run" => Value::Object(m.run(s(a, 0), yes(a, 1), a.get(2).and_then(js::safe_int), a.get(3).and_then(Value::as_str))?),
        "project" => Value::Object(m.project(s(a, 0))?),
        "receipt" => Value::Object(m.receipt(n(a, 0))?),
        "snapshot" => { let x = m.snapshot(s(a, 0))?; liminal_base::json!({"readme": x.readme, "docs": x.docs, "digest": x.digest}) }
        "pause" => m.pause(yes(a, 0))?,
        "summary" => m.summary()?,
        "events" => rows(m.events()?),
        "jobs" => rows(m.jobs()?),
        "isPaused" => m.is_paused()?.into(),
        "cancelJob" => m.cancel_job(n(a, 0))?.into(),
        "cancelSeries" => m.cancel_series(n(a, 0))?.into(),
        "tick" => m.tick()?.map_or(Value::Null, Value::Object),
        "schedule" => { let o = &a[1]; m.schedule(s(a, 0), o["approved"] == true, js::safe_int(&o["due"]), o.get("nights").map_or(Some(1), js::safe_int))?.into() }
        _ => panic!("no call {op}"),
    })
}
struct TheMall(Mall);
impl Subject for TheMall {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(Mall::open(&x.dir, x.clock.clone())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { mall(&self.0, op, a) }
}
struct Worlds(Multiverse);
impl Subject for Worlds {
    fn open(x: &Stage) -> Res<Self> { Multiverse::open(&x.dir, x.clock.clone()).map(Self).map_err(|e| e.error) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let m = &mut self.0;
        Ok(match op {
            "mall" => return mall(m.get(s(a, 0))?, s(a, 1), &a[2..]),
            "list" => m.list(),
            "create" => m.create(s(a, 0))?,
            "adopt" => m.adopt(|folder| {
                if let Some(why) = a[1]["fail"].as_str() { return Err(liminal_base::Fail::new(why)); }
                if let Some(text) = a[1]["file"].as_str() { return Ok(std::fs::write(folder, text)?); }
                std::fs::create_dir(folder)?;
                for (name, text) in a[1].as_object().expect("files") { std::fs::write(folder.join(name), text.as_str().unwrap_or(""))?; }
                Ok(())
            }, s(a, 0))?,
            "switch" => m.switch(s(a, 0))?,
            "archive" => m.archive(s(a, 0))?,
            "restore" => m.restore(s(a, 0))?,
            "stopAll" => m.stop_all()?,
            "tick" => m.tick()?.into(),
            "authorizeProject" => m.authorize_project(s(a, 0), s(a, 1)).into(),
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn mall_answers_as_recorded() { assert_eq!(run::<TheMall>(include_str!("../../../cases/mall.json")), 15); }
#[test] fn worlds_answer_as_recorded() { assert_eq!(run::<Worlds>(include_str!("../../../cases/multiverse.json")), 18); }
