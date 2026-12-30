//! The case and the folio against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Db, Res, Value};
use liminal_core::casebook::{Casebook, Cast};
use liminal_core::{colony::Colony, crew_life::CrewLife};
use std::rc::Rc;

struct Case { colony: Rc<Colony>, life: CrewLife, harness: Db }
impl Subject for Case {
    fn open(x: &Stage) -> Res<Self> {
        let colony = Rc::new(Colony::open(&x.dir, x.clock.clone())?);
        let life = CrewLife::open(colony.clone(), x.clock.clone())?;
        Casebook::of(colony.db())?;
        let harness = Db::open(&x.dir.join("harness.db"))?;
        harness.exec("CREATE TABLE IF NOT EXISTS agents(id TEXT, name TEXT); CREATE TABLE IF NOT EXISTS tasks(id TEXT, agent_id TEXT, status TEXT, finished_at INTEGER); CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER, type TEXT, agent_id TEXT, task_id TEXT, data TEXT)")?;
        Ok(Self { colony, life, harness })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let book = Casebook::of(self.colony.db())?;
        let cast = || -> Res<Cast> {
            let agents: Vec<Value> = self.harness.all("SELECT id,name FROM agents ORDER BY rowid", &[])?.into_iter().map(Value::Object).collect();
            Ok(Cast::of(&agents, &self.life.view(&json!({"agents": agents}))?["pairs"]))
        };
        Ok(match op {
            "view" => {
                let given = a.first().cloned().unwrap_or_default();
                let text = |v: &Value| v.as_str().map(str::to_owned);
                book.view(&Cast { voice: text(&given["voice"]), miniature: given["miniature"].as_array().filter(|m| m.len() == 2).and_then(|m| Some([text(&m[0])?, text(&m[1])?])) })?
            }
            "step" => book.step(&a[0], &Cast::default())?,
            "offer" => self.life.offer(&a[0])?.map_or(Value::Null, Value::Object),
            "caseBook" => book.case_book(&self.harness, &cast()?)?,
            "caseStep" => book.case_step(&self.harness, &a[0], &cast()?)?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_case_answers_as_recorded() { assert_eq!(run::<Case>(include_str!("../../../cases/casebook.json")), 4); }
