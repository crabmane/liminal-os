//! Packs, studios and the Academy against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Res, Value};
use liminal_core::{ecosystem::Ecosystem, mall::Mall, studio_artifact::release_card};

struct Exchange(Mall, Ecosystem);
impl Subject for Exchange {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(Mall::open(&x.dir, x.clock.clone())?, Ecosystem::open(&x.dir, x.clock.clone())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let Self(m, e) = self;
        let v = |i: usize| a.get(i).unwrap_or(&Value::Null);
        let yes = |i: usize| *v(i) == true;
        Ok(match op {
            "claim" => m.claim(v(0).as_str().unwrap_or(""))?.into(),
            "run" => m.run(v(0).as_str().unwrap_or(""), yes(1), v(2).as_i64(), v(3).as_str())?.into(),
            "preview" => e.preview(v(0), v(1))?,
            "spaces" => e.preview(&" ".repeat(v(0).as_u64().unwrap_or(0) as usize).into(), &Value::Null)?,
            "quotes" => {
                let text = "\"".repeat(v(0).as_u64().unwrap_or(0) as usize);
                let assets: Vec<Value> = (0..8).map(|i| json!({"path": format!("a{i}.txt"), "text": text})).collect();
                e.preview(&json!({"schema": 1, "id": "my-kit", "version": "1.0.0", "name": "My Kit", "description": "Notes.", "permissions": ["notes:read"], "assets": assets}), &Value::Null)?["digest"].take()
            }
            "install" => e.install(v(0), v(1), v(2))?,
            "rollback" => e.rollback(v(0), v(1), v(2))?,
            "createStudio" => e.create_studio(m, v(0), v(1), v(2))?.into(),
            "studio" => e.studio(v(0))?.into(),
            "linkReceipt" => e.link_receipt(m, v(0), v(1))?,
            "evaluate" => e.evaluate(m, v(0), v(1))?.into(),
            "enroll" => e.enroll(v(0), yes(1))?.map_or(Value::Null, Value::Object),
            "assess" => e.assess(m, v(0), v(1), yes(2))?,
            "promote" => e.promote(m, v(0), v(1), yes(2))?,
            "revert" => e.revert(v(0), v(1), yes(2))?,
            "card" => { let c = release_card(e, m, v(0), v(1))?; json!({"html": c.html, "filename": c.filename, "sha256": c.sha256, "studioId": c.studio, "evaluationId": c.evaluation, "receiptId": c.receipt}) }
            "summary" => e.summary()?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_exchange_answers_as_recorded() { assert_eq!(run::<Exchange>(include_str!("../../../cases/ecosystem.json")), 10); }
