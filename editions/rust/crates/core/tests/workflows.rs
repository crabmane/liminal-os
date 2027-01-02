//! Workflows, workflow graphs and their runs against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Map, Res, Value};
use liminal_core::{mall::Mall, workflow_graph::{normalize, WorkflowGraphs}, workflows::Workflows};

fn s(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn rows(r: Vec<Map<String, Value>>) -> Value { r.into_iter().map(Value::Object).collect() }
fn mall(m: &Mall, op: &str, a: &[Value]) -> Res<Value> {
    Ok(match op {
        "claim" => Value::Object(m.claim(s(&a[0]))?),
        "run" => Value::Object(m.run(s(&a[0]), a[1] == true, None, None)?),
        "pause" => m.pause(a[0] == true)?,
        "receipt" => Value::Object(m.receipt(a[0].as_i64().unwrap_or(0))?),
        "events" => rows(m.events()?),
        "summary" => m.summary()?,
        _ => panic!("no call {op}"),
    })
}
struct Flows(Mall);
impl Subject for Flows {
    fn open(x: &Stage) -> Res<Self> { let m = Mall::open(&x.dir, x.clock.clone())?; Workflows::of(&m)?; Ok(Self(m)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let w = Workflows::of(&self.0)?;
        Ok(match op {
            "list" => w.list(s(&a[0]))?,
            "recipe" => Value::Object(w.recipe(&a[0])?),
            "save" => Value::Object(w.save(&a[0])?),
            "note" => w.note(s(&a[0]), &a[1])?.into(),
            "search" => rows(w.search(s(&a[0]), &a[1])?),
            "dryRun" => w.dry_run(s(&a[0]), &a[1])?,
            "execute" => w.execute(s(&a[0]), &a[1]["id"], a[1]["approved"] == true)?,
            "releaseDraft" => Value::Object(w.release_draft(s(&a[0]), &a[1])?),
            "releaseRead" => Value::Object(w.release_read(s(&a[0]), &a[1])?),
            "replay" => w.replay(s(&a[0]), &a[1])?,
            _ => return mall(&self.0, op, a),
        })
    }
}
struct Graphs(Mall);
impl Subject for Graphs {
    fn open(x: &Stage) -> Res<Self> { let m = Mall::open(&x.dir, x.clock.clone())?; WorkflowGraphs::of(&m)?; Ok(Self(m)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let g = WorkflowGraphs::of(&self.0)?;
        Ok(match op {
            "normalize" => normalize(&a[0])?.json(),
            "version" => Value::Object(g.version(&a[0])?),
            "save" => Value::Object(g.save(&a[0]["definition"], &a[0]["previous"])?),
            "preview" => g.preview(s(&a[0]), &a[1])?,
            "list" => g.list(s(&a[0]))?,
            "get" => Value::Object(g.get(s(&a[0]), &a[1])?),
            "replay" => Value::Object(g.replay(s(&a[0]), &a[1])?),
            "artifact" => g.artifact(s(&a[0]), &a[1]["run"], &a[1]["step"])?,
            "start" => Value::Object(g.start(s(&a[0]), &a[1]["version"], &a[1]["sha"], a[1]["approved"] == true)?),
            "decide" => Value::Object(g.decide(s(&a[0]), &a[1])?),
            _ => return mall(&self.0, op, a),
        })
    }
}
#[test] fn workflows_answer_as_recorded() { assert_eq!(run::<Flows>(include_str!("../../../cases/workflows.json")), 7); }
#[test] fn graphs_answer_as_recorded() { assert_eq!(run::<Graphs>(include_str!("../../../cases/workflow-graph.json")), 8); }
/// The recipes Electron and Godot are both held to.
#[test] fn recipes_match_the_shared_fixture() {
    let f: Value = serde_json::from_str(include_str!("../../../../godot/tests/fixtures/flow-parity.json")).unwrap();
    let recipes = f["recipes"].as_array().unwrap();
    assert_eq!(recipes.len(), 240);
    for (i, r) in recipes.iter().enumerate() {
        match normalize(&r[0]) {
            Err(e) => assert_eq!(r[1], e.0, "recipe {i}"),
            Ok(d) => assert_eq!(json!([d.name, d.steps.iter().map(|s| &s.id).collect::<Vec<_>>(), liminal_base::js::sha256(liminal_base::js::stringify(&d.json()))]), json!([r[1][0], r[1][1], r[1][2]]), "recipe {i}"),
        }
    }
}
