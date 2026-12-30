//! What a window holds, the seal over a record, the gates and research of the colony, and receipts
//! carried between worlds, against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Db, Fail, Res, Value};
use liminal_core::{colony_expansion as gates, colony_research::ColonyResearch, context_bom as bom, multiverse::Multiverse, record_seal as seals, world_share as shares};

fn arg(a: &[Value], i: usize) -> &Value { a.get(i).unwrap_or(&Value::Null) }
fn text(a: &[Value], i: usize) -> &str { arg(a, i).as_str().unwrap_or("") }

struct Bom(Option<bom::ContextBom>);
impl Subject for Bom {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(None)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        match op { "create" => { self.0 = Some(bom::ContextBom::new(arg(a, 0))?); return Ok(Value::Null); } "estimate" => return Ok(bom::estimate_tokens(arg(a, 0))?.into()), _ => {} }
        let b = self.0.as_mut().ok_or_else(|| Fail::new("no window"))?;
        match op { "addBlock" => b.add_block(arg(a, 0)), "report" => b.report(), "diff" => b.diff(arg(a, 0)), _ => panic!("no call {op}") }
    }
}
struct Record { db: Db, seal: seals::Seal }
impl Subject for Record {
    fn open(x: &Stage) -> Res<Self> {
        let db = Db::open(&x.dir.join("record.db"))?;
        db.exec("CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, type TEXT NOT NULL, agent_id TEXT, task_id TEXT, data TEXT NOT NULL)")?;
        Ok(Self { db, seal: seals::Seal::begin(x.clock.now(), 0, &[]) })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let n = |i: usize| js::safe_int(arg(a, i)).unwrap_or(0);
        let mut pauses = 0;
        let mut between = || { pauses += 1; Ok(()) };
        let value = match op {
            "record" => {
                for i in n(0)..=n(1) {
                    let agent = if i % 3 == 0 { Value::Null } else { json!(format!("agent-{}", i % 3)) };
                    let task = if i % 2 == 0 { Value::Null } else { json!(format!("task \"{i}\"")) };
                    self.db.run("INSERT INTO events VALUES(?,?,?,?,?,?)", &[json!(i), json!(1_767_000_000_000 + i), json!("check.run"), agent, task, json!(js::stringify(&json!({"n": i, "text": "é\u{2028}\n"})))])?;
                }
                return Ok(Value::Null);
            }
            "begin" => { self.seal = seals::Seal::begin(n(0), n(1), arg(a, 2).as_array().map_or(&[], Vec::as_slice)); return Ok(self.seal.json()); }
            "read" => { self.seal = seals::Seal::read(arg(a, 0))?; return Ok(self.seal.json()); }
            "code" => return Ok(self.seal.code().into()),
            "parse" => return Ok(json!(seals::parse(text(a, 0))?)),
            "verify" => seals::verify(&self.db, &self.seal, &mut between)?.map_or(Value::Null, |s| json!({"after": s.after, "upTo": s.up_to})),
            "extend" => { self.seal = seals::extend(&self.db, &self.seal, n(0), &mut between)?; self.seal.json() }
            "matches" => seals::matches(&self.db, &seals::parse(text(a, 0))?, &mut between)?.into(),
            _ => panic!("no call {op}"),
        };
        Ok(json!({"pauses": pauses, "value": value}))
    }
}
struct Gates(Db);
impl Subject for Gates {
    fn open(x: &Stage) -> Res<Self> { let db = Db::open(&x.dir.join("colony.db"))?; gates::ColonyExpansion::of(&db)?; Ok(Self(db)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let g = gates::ColonyExpansion::of(&self.0)?;
        match op { "wing" => gates::generate_wing(arg(a, 0), arg(a, 1), arg(a, 2)), "open" => g.open(arg(a, 0), arg(a, 1), arg(a, 2), arg(a, 3)["discover"] == true), "change" => g.change(arg(a, 0), arg(a, 1)), _ => panic!("no call {op}") }
    }
}
struct Lab(Db, liminal_base::Clock);
impl Subject for Lab {
    fn open(x: &Stage) -> Res<Self> { let db = Db::open(&x.dir.join("colony.db"))?; ColonyResearch::of(&db, x.clock.clone())?; Ok(Self(db, x.clock.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let lab = ColonyResearch::of(&self.0, self.1.clone())?;
        match op {
            "overview" => lab.overview(),
            "change" => lab.change(arg(a, 0)),
            "of" => {
                let mut input = json!({"id": a[0], "action": a[1]});
                if !arg(a, 2).is_null() { input["reportId"] = a[2].clone(); }
                Ok(lab.change(&input)?.as_array().into_iter().flatten().map(|p| json!([p["id"], p["report"]["id"], p["kept"]["id"]])).collect())
            }
            _ => panic!("no call {op}"),
        }
    }
}
struct Shares(Multiverse);
impl Subject for Shares {
    fn open(x: &Stage) -> Res<Self> { Multiverse::open(&x.dir, x.clock.clone()).map(Self).map_err(|e| e.error) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let m = &mut self.0;
        match op {
            "create" => m.create(text(a, 0)),
            "archive" => m.archive(text(a, 0)),
            "preview" => shares::preview(m, arg(a, 0)),
            "commit" => shares::commit(m, arg(a, 0)),
            "list" => shares::list(m, text(a, 0), text(a, 1)),
            "mall" => {
                let mall = m.get(text(a, 0))?;
                match text(a, 1) { "claim" => mall.claim(text(a, 2)).map(Value::Object), "run" => mall.run(text(a, 2), arg(a, 3) == true, None, None).map(Value::Object), "summary" => mall.summary(), call => panic!("no call {call}") }
            }
            _ => panic!("no call {op}"),
        }
    }
}
#[test] fn windows_answer_as_recorded() { assert_eq!(run::<Bom>(include_str!("../../../cases/context-bom.json")), 8); }
#[test] fn seals_answer_as_recorded() { assert_eq!(run::<Record>(include_str!("../../../cases/record-seal.json")), 19); }
#[test] fn gates_answer_as_recorded() { assert_eq!(run::<Gates>(include_str!("../../../cases/colony-gates.json")), 4); }
#[test] fn research_answers_as_recorded() { assert_eq!(run::<Lab>(include_str!("../../../cases/colony-research.json")), 8); }
#[test] fn shares_answer_as_recorded() { assert_eq!(run::<Shares>(include_str!("../../../cases/world-share.json")), 7); }
