//! Workflow graphs of one mall (src/core/workflow-graph.js): immutable versions, runs that wait for
//! the owner's review, and the drafts they leave, in tables of its `mall.db`.
use crate::mall::Mall;
use crate::multiverse::hidden;
use crate::sample::Sample;
use crate::workflows::row_id;
use liminal_base::{fail, js, json, Fail, Map, Res, Value};
use std::collections::{HashMap, HashSet};

const KINDS: [&str; 6] = ["check", "verify", "inspect", "review", "draft", "collect"];
type Row = Map<String, Value>;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Step { pub id: String, pub kind: &'static str, pub after: Vec<String> }
/// A checked recipe, its steps in an order that can be run.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Definition { pub name: String, pub steps: Vec<Step> }
impl Definition {
    pub fn json(&self) -> Value { json!({"name": self.name, "steps": self.steps.iter().map(|s| json!({"id": s.id, "kind": s.kind, "after": s.after})).collect::<Vec<_>>()}) }
}
pub fn demo() -> Value {
    let step = |id: &str, kind: &str, after: &[&str]| json!({"id": id, "kind": kind, "after": after});
    json!({"name": "Documentation handoff", "steps": [step("check-links", "check", &[]), step("verify-patch", "verify", &["check-links"]), step("review-scope", "inspect", &["check-links"]),
        step("owner-review", "review", &["verify-patch", "review-scope"]), step("handoff-draft", "draft", &["owner-review"]), step("outbox", "collect", &["handoff-draft"])]})
}
fn step_id(s: &str) -> bool { (1..=36).contains(&s.len()) && s.starts_with(|c: char| c.is_ascii_lowercase()) && s.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-') }
fn exact<'a>(x: &'a Value, fields: &[&str]) -> Option<&'a Row> { x.as_object().filter(|m| m.len() == fields.len() && fields.iter().all(|k| m.contains_key(*k))) }

/// Checks a recipe given as an object or as JSON text of at most 8 KiB.
pub fn normalize(raw: &Value) -> Res<Definition> {
    let parsed;
    let raw = if let Some(text) = raw.as_str() {
        if text.len() > 8192 { fail!("Recipe JSON exceeds 8 KiB."); }
        parsed = js::parse(text).ok_or_else(|| Fail::new("Recipe is not valid JSON."))?;
        &parsed
    } else { raw };
    let found = exact(raw, &["name", "steps"]).and_then(|m| Some((m["name"].as_str().filter(|n| !js::trim(n).is_empty() && js::len(n) <= 90 && !n.chars().any(hidden))?, m["steps"].as_array().filter(|s| (5..=12).contains(&s.len()))?)));
    let Some((name, items)) = found else { fail!("Use a name and 5–12 supported workflow steps.") };
    let mut steps: Vec<Step> = Vec::new();
    for item in items {
        let read = || -> Option<Step> {
            let m = exact(item, &["id", "kind", "after"])?;
            let id = m["id"].as_str().filter(|i| step_id(i) && !steps.iter().any(|s| s.id == *i))?;
            let kind = KINDS.into_iter().find(|k| m["kind"] == *k)?;
            let after = m["after"].as_array().filter(|a| a.len() <= 8)?.iter().map(|a| a.as_str().filter(|a| step_id(a) && *a != id).map(str::to_owned)).collect::<Option<Vec<_>>>()?;
            (after.iter().collect::<HashSet<_>>().len() == after.len()).then(|| Step { id: id.into(), kind, after })
        };
        let Some(step) = read() else { fail!("Invalid step, dependency, or unsupported capability.") };
        steps.push(step);
    }
    let at = |id: &str| steps.iter().position(|s| s.id == id);
    let Some(after) = steps.iter().map(|s| s.after.iter().map(|id| at(id)).collect::<Option<Vec<_>>>()).collect::<Option<Vec<_>>>() else { fail!("Every dependency must name an existing step.") };
    /// Everything before step `i`, as bits; `order` grows by the steps reached.
    fn visit(i: usize, after: &[Vec<usize>], open: &mut Vec<usize>, before: &mut HashMap<usize, u16>, order: &mut Vec<usize>) -> Res<u16> {
        if open.contains(&i) { fail!("Dependency cycle; steps must form an acyclic graph."); }
        if let Some(b) = before.get(&i) { return Ok(*b); }
        open.push(i);
        let mut all = 0;
        for p in &after[i] { all |= 1 << p | visit(*p, after, open, before, order)?; }
        open.pop();
        before.insert(i, all);
        order.push(i);
        Ok(all)
    }
    let (mut before, mut order) = (HashMap::new(), Vec::new());
    for i in 0..steps.len() { visit(i, &after, &mut Vec::new(), &mut before, &mut order)?; }
    let count = |kind| steps.iter().filter(|s| s.kind == kind).count();
    let roots: Vec<&Step> = steps.iter().filter(|s| s.after.is_empty()).collect();
    let ends: Vec<&Step> = steps.iter().filter(|s| !steps.iter().any(|t| t.after.contains(&s.id))).collect();
    if roots.len() != 1 || roots[0].kind != "check" || ends.len() != 1 || ends[0].kind != "collect" || ["check", "review", "collect"].into_iter().any(|k| count(k) != 1) || count("verify") == 0 || count("draft") == 0 {
        fail!("Use one starting check, one owner review, and one terminal collect, with verification and drafting.");
    }
    for (i, s) in steps.iter().enumerate() {
        let has = |kind| steps.iter().enumerate().any(|(j, t)| before[&i] >> j & 1 == 1 && t.kind == kind);
        if s.kind == "review" && !has("verify") { fail!("Owner review must depend on verification."); }
        if s.kind == "draft" && !has("review") { fail!("Every draft must wait for owner review."); }
        if s.kind == "collect" && before[&i].count_ones() as usize != steps.len() - 1 { fail!("Collection must follow every branch."); }
    }
    Ok(Definition { name: js::trim(name).into(), steps: order.into_iter().map(|i| steps[i].clone()).collect() })
}
fn number(v: &Value) -> Res<i64> { row_id(v).ok_or_else(|| Fail::new("Invalid workflow identifier.")) }
fn saved(v: &Value) -> Res<Value> { js::parse(v.as_str().unwrap_or("")).ok_or_else(|| Fail::new("A saved workflow record could not be read.")) }

/// The workflow graphs of a mall. Making one adds its tables where they are missing.
pub struct WorkflowGraphs<'a>(&'a Mall);
impl<'a> WorkflowGraphs<'a> {
    pub fn of(mall: &'a Mall) -> Res<Self> {
        mall.db().exec("
      CREATE TABLE IF NOT EXISTS graph_versions(id INTEGER PRIMARY KEY, parent INTEGER REFERENCES graph_versions(id), revision INTEGER NOT NULL,
        definition TEXT NOT NULL, sha TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS graph_runs(id INTEGER PRIMARY KEY, graph INTEGER NOT NULL REFERENCES graph_versions(id), project TEXT NOT NULL REFERENCES projects(id),
        fingerprint TEXT NOT NULL, receipt INTEGER UNIQUE REFERENCES receipts(id), status TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS graph_steps(run_id INTEGER NOT NULL REFERENCES graph_runs(id), step TEXT NOT NULL,
        status TEXT NOT NULL, evidence TEXT, at INTEGER NOT NULL, PRIMARY KEY(run_id,step));
      CREATE TRIGGER IF NOT EXISTS graph_versions_no_update BEFORE UPDATE ON graph_versions
        BEGIN SELECT RAISE(ABORT,'Workflow versions are immutable.'); END;
    ")?;
        Ok(Self(mall))
    }
    fn load(&self, id: &Value) -> Res<(Row, Definition)> {
        let Some(v) = self.0.db().get("SELECT * FROM graph_versions WHERE id=?", &[number(id)?.into()])? else { fail!("Graph version not found.") };
        if v["sha"] != js::sha256(v["definition"].as_str().unwrap_or("")) { fail!("Graph definition failed its fingerprint check."); }
        let d = normalize(&saved(&v["definition"])?)?;
        Ok((v, d))
    }
    pub fn version(&self, id: &Value) -> Res<Row> {
        let (mut v, d) = self.load(id)?;
        v["definition"] = d.json();
        Ok(v)
    }
    /// `previous` is the id of the version this one follows, or null.
    pub fn save(&self, definition: &Value, previous: &Value) -> Res<Row> {
        let text = js::stringify(&normalize(definition)?.json());
        let prev = if previous.is_null() { None } else { Some(self.load(previous)?.0) };
        let db = self.0.db();
        db.transaction(|| {
            if db.int("SELECT COUNT(*) AS n FROM graph_versions", &[])? >= 100 { fail!("This world reached its graph version limit."); }
            let revision = prev.as_ref().and_then(|p| p["revision"].as_i64()).unwrap_or(0) + 1;
            let sha = js::sha256(&text);
            let id = db.run("INSERT INTO graph_versions(parent,revision,definition,sha,created) VALUES(?,?,?,?,?)",
                &[prev.map_or(Value::Null, |p| p["id"].clone()), revision.into(), text.into(), sha.into(), self.0.now().into()])?.last_id;
            self.version(&id.into())
        })
    }
    pub fn preview(&self, project: &str, id: &Value) -> Res<Value> {
        self.0.project(project)?;
        let v = self.version(id)?;
        Ok(json!({"project": project, "version": v["id"], "sha": v["sha"], "steps": v["definition"]["steps"], "capabilities": ["sample.read", "receipt.write", "review.record", "draft.write"]}))
    }
    pub fn list(&self, project: &str) -> Res<Value> {
        self.0.project(project)?;
        let db = self.0.db();
        let versions = db.all("SELECT id FROM graph_versions ORDER BY id DESC LIMIT 20", &[])?.iter().map(|v| self.version(&v["id"])).collect::<Res<Vec<_>>>()?;
        Ok(json!({"template": demo(), "versions": versions, "runs": db.all("SELECT id,graph,project,receipt,status,created FROM graph_runs WHERE project=? ORDER BY id DESC LIMIT 20", &[project.into()])?}))
    }
    pub fn get(&self, project: &str, run: &Value) -> Res<Row> {
        self.0.project(project)?;
        self.0.db().get("SELECT * FROM graph_runs WHERE project=? AND id=?", &[project.into(), number(run)?.into()])?.ok_or_else(|| Fail::new("Run not found in this project."))
    }
    pub fn states(&self, run: &Value) -> Res<Vec<Row>> {
        self.0.db().all("SELECT step,status,evidence,at FROM graph_steps WHERE run_id=? ORDER BY rowid", std::slice::from_ref(run))?.into_iter()
            .map(|mut x| { if !x["evidence"].is_null() { x["evidence"] = saved(&x["evidence"])?; } Ok(x) }).collect()
    }
    pub fn replay(&self, project: &str, run: &Value) -> Res<Row> {
        let mut r = self.get(project, run)?;
        let (definition, steps) = (self.load(&r["graph"])?.1.json(), json!(self.states(&r["id"])?));
        for (k, v) in [("definition", definition), ("steps", steps), ("replay", true.into())] { r.insert(k.into(), v); }
        Ok(r)
    }
    pub fn artifact(&self, project: &str, run: &Value, step: &Value) -> Res<Value> {
        let Some(step) = step.as_str().filter(|s| step_id(s)) else { fail!("Invalid draft step.") };
        let stored = self.replay(project, run)?;
        if stored["status"] != "complete" { fail!("Collect this run before exporting a draft."); }
        let found = stored["steps"].as_array().into_iter().flatten().find(|x| x["step"] == step && x["status"] == "done" && x["evidence"]["markdown"].is_string()).map(|x| &x["evidence"]);
        let Some(e) = found.filter(|e| e["sha256"] == js::sha256(e["markdown"].as_str().unwrap_or(""))) else { fail!("Draft is missing or its fingerprint did not match.") };
        Ok(json!({"markdown": e["markdown"], "filename": format!("workflow-{}-{step}.md", stored["id"]), "sha256": e["sha256"]}))
    }
    fn write(&self, run: &Value, step: &str, status: &str, evidence: &Value) -> Res<()> {
        self.0.db().run("INSERT INTO graph_steps(run_id,step,status,evidence,at) VALUES(?,?,?,?,?)
      ON CONFLICT(run_id,step) DO UPDATE SET status=excluded.status,evidence=excluded.evidence,at=excluded.at",
            &[run.clone(), step.into(), status.into(), js::stringify(evidence).into(), self.0.now().into()])?;
        Ok(())
    }
    /// `sha` is the fingerprint that was on screen when this version was approved.
    pub fn start(&self, project: &str, version: &Value, sha: &Value, approved: bool) -> Res<Row> {
        self.0.assert_approved(approved)?;
        let (v, d) = self.load(version)?;
        if *sha != v["sha"] { fail!("Preview and approve the exact workflow revision first."); }
        let snapshot = self.0.snapshot(project)?;
        let db = self.0.db();
        db.transaction(|| {
            if db.int("SELECT COUNT(*) AS n FROM graph_runs WHERE project=?", &[project.into()])? >= 80 { fail!("This project reached its graph run limit."); }
            let id = Value::from(db.run("INSERT INTO graph_runs(graph,project,fingerprint,status,created) VALUES(?,?,?,?,?)",
                &[v["id"].clone(), project.into(), snapshot.digest.as_str().into(), "running".into(), self.0.now().into()])?.last_id);
            self.advance(&self.get(project, &id)?, &d, Some(&snapshot))?;
            self.replay(project, &id)
        })
    }
    /// `value` is `{run, step, approved}`: the owner's yes or no to the step that waits.
    pub fn decide(&self, project: &str, value: &Value) -> Res<Row> {
        let (Some(step), Some(approved)) = (value["step"].as_str().filter(|s| step_id(s)), value["approved"].as_bool()) else { fail!("Specify the waiting step and a yes or no decision.") };
        if approved { self.0.assert_approved(true)?; }
        self.0.db().transaction(|| {
            let r = self.get(project, &value["run"])?;
            let d = self.load(&r["graph"])?.1;
            let waits = self.states(&r["id"])?.iter().any(|s| s["step"] == step && s["status"] == "waiting");
            if r["status"] != "waiting" || !waits || !d.steps.iter().any(|x| x.id == step && x.kind == "review") { fail!("This review is no longer pending."); }
            let current = self.0.snapshot(project).ok(); // a sample that cannot be read counts as changed
            let stale = current.as_ref().is_none_or(|c| r["fingerprint"] != c.digest);
            let (status, reason) = if stale { ("failed", "The approved sample changed before review. Start a fresh run.") } else if approved { ("done", "Owner approved the verified evidence.") } else { ("denied", "Owner declined the draft.") };
            self.write(&r["id"], step, status, &json!({"receipt": r["receipt"], "reason": reason}))?;
            self.advance(&r, &d, current.as_ref())?;
            self.replay(project, &value["run"])
        })
    }
    fn advance(&self, run: &Row, d: &Definition, snapshot: Option<&Sample>) -> Res<()> {
        let (id, project) = (&run["id"], run["project"].as_str().unwrap_or(""));
        let mut record: HashMap<String, (String, Value)> = self.states(id)?.into_iter().map(|s| (s["step"].as_str().unwrap_or("").to_owned(), (s["status"].as_str().unwrap_or("").to_owned(), s["evidence"].clone()))).collect();
        let mut receipt = run["receipt"].clone();
        for step in &d.steps {
            if record.contains_key(&step.id) { continue; }
            let deps: Vec<&str> = step.after.iter().map(|a| record.get(a).map_or("", |r| r.0.as_str())).collect();
            let (status, evidence) = if deps.iter().any(|s| ["failed", "denied", "skipped"].contains(s)) {
                ("skipped", json!({"reason": "A dependency did not pass."}))
            } else if deps.iter().any(|s| *s != "done") { continue }
            else if step.kind == "check" {
                let Some(snapshot) = snapshot else { fail!("The sample could not be read.") };
                let r = self.0.save_graph_check(project, snapshot)?;
                receipt = r["id"].clone();
                self.0.db().run("UPDATE graph_runs SET receipt=? WHERE id=?", &[receipt.clone(), id.clone()])?;
                (if r["status"] == "review" { "done" } else { "failed" }, json!({"receipt": receipt, "outcome": r["status"]}))
            } else if step.kind == "review" {
                ("waiting", json!({"receipt": receipt, "reason": "Review the verified patch and approve the local draft."}))
            } else {
                let r = self.0.receipt(receipt.as_i64().unwrap_or(0))?;
                let links = |k: &str| r[k].as_array().map(Vec::as_slice);
                let (before, after) = (links("before").unwrap_or(&[]), links("after"));
                let missing = before.iter().filter(|x| x["exists"] != true).count();
                match step.kind {
                    "inspect" => ("done", json!({"receipt": r["id"], "sampleOnly": true, "network": false, "originalWrites": false})),
                    "verify" => {
                        let same = after.filter(|a| a.len() == before.len());
                        let checks = [("exactMissing", missing == 1), ("allFound", same.is_some_and(|a| a.iter().all(|x| x["exists"] == true))),
                            ("sameUnchangedLinks", same.is_some_and(|a| before.iter().zip(a).all(|(x, y)| x["line"] == y["line"] && (x["exists"] != true || x["target"] == y["target"])))),
                            ("hasPatch", r["patch"].as_str().is_some_and(|p| js::len(p) > 20))];
                        let passed = checks.iter().all(|c| c.1);
                        (if passed { "done" } else { "failed" }, json!({"receipt": r["id"], "checks": checks.into_iter().map(|(k, v)| (k.to_owned(), v.into())).collect::<Map<_, _>>()}))
                    }
                    "draft" => {
                        let brief = format!("# Documentation handoff\n\nDraft for human review. No changes were applied.\n\n- Verified receipt #{}\n- Broken documentation links before: {missing}\n- Links verified in the proposed copy: {}\n- Review approval recorded in workflow #{id}\n", r["id"], after.map_or(0, <[Value]>::len));
                        ("done", json!({"receipt": r["id"], "markdown": brief, "sha256": js::sha256(&brief)}))
                    }
                    _ => {
                        let artifacts: Vec<Value> = d.steps.iter().filter(|s| s.kind == "draft").map(|s| json!({"step": s.id, "sha256": record.get(&s.id).map(|r| r.1["sha256"].clone())})).collect();
                        ("done", json!({"receipt": r["id"], "artifacts": artifacts}))
                    }
                }
            };
            self.write(id, &step.id, status, &evidence)?;
            record.insert(step.id.clone(), (status.into(), evidence));
        }
        let end = d.steps.iter().find(|s| s.kind == "collect").and_then(|s| record.get(&s.id)).map_or("", |r| r.0.as_str());
        let status = match end { "done" => "complete", "skipped" => "blocked", _ => "waiting" };
        self.0.db().run("UPDATE graph_runs SET status=? WHERE id=?", &[status.into(), id.clone()])?;
        self.0.audit(&format!("workflow.graph.{status}"), Some(project), receipt.as_i64())
    }
}
