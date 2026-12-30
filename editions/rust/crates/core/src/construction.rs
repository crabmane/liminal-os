//! Dream Colony construction (src/core/construction.js): one building in a generated wing, each a
//! door to a real part of the app, and the fictional label that says whose property it is. A label
//! opens no tool, grants no permission and changes no project.
use crate::layout::{coordinates, in_hood, LayoutStore};
use liminal_base::{fail, ids, js, json, Clock, Db, Map, Res, Value};
use std::rc::Rc;

pub struct Building { pub kind: &'static str, pub label: &'static str, pub opens: &'static str, pub needs_project: bool, pub about: &'static str }
const fn building(kind: &'static str, label: &'static str, opens: &'static str, about: &'static str) -> Building { Building { kind, label, opens, needs_project: false, about } }
pub const BUILDINGS: [Building; 11] = [
    building("command_office", "Command Office", "command", "Your AI agents and their tasks (Command Mode)."),
    building("hr_department", "HR Department", "hr", "Hire sub-agents, review their assignments or bring a former hire back."),
    building("approval_desk", "Approval Desk", "command", "File writes waiting for your approval."),
    Building { needs_project: true, ..building("project_lab", "Project Lab", "command", "One agent project and its tasks.") },
    building("server_room", "Server Room", "server", "Measured memory, load, app processes and tokens used on this device."),
    building("workflow_hall", "Workflow Hall", "workflows", "Your saved workflows (Workflow Stockroom)."),
    building("automation_plant", "Automation Plant", "automation", "Agent workflows the harness runs: schedules, retries and approvals."),
    building("engineering_lab", "Engineering Lab", "lab", "Each project's own Git repository, its diff and commits, and the checks agents may ask to run."),
    building("plugin_store", "Plugin Store", "market", "Plugins: sandboxed agent tools, professions, workflow templates and colour themes."),
    building("relay_tower", "Relay Tower", "relay", "Worker machines (a Raspberry Pi, a second PC) that run model calls for your agents over an encrypted link."),
    building("commons", "Colony Commons", "colony", "The colony simulation, labelled as a game."),
];
pub const MAX_BUILDINGS: i64 = 64;
type Row = Map<String, Value>;

fn kind_of(v: &Value) -> Option<&'static Building> { BUILDINGS.iter().find(|b| v == b.kind) }
fn id_or_null(v: &Value) -> bool { v.is_null() || v.as_str().is_some_and(ids::is_uuid) }

/// Shares the world's `housing.db` with the layout, which also checks that the seed is current.
pub struct ConstructionStore { layout: Rc<LayoutStore>, clock: Clock }

impl ConstructionStore {
    pub fn open(layout: Rc<LayoutStore>, clock: Clock) -> Res<Self> {
        layout.db().exec("CREATE TABLE IF NOT EXISTS building (
      seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, kind TEXT NOT NULL, project_id TEXT, built_at TEXT NOT NULL,
      PRIMARY KEY (seed,x,y)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS building_claim (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL,
        department_id TEXT, revision TEXT NOT NULL,
        PRIMARY KEY (seed,x,y)) WITHOUT ROWID")?;
        Ok(Self { layout, clock })
    }
    fn db(&self) -> &Db { self.layout.db() }
    pub fn catalog() -> Value {
        BUILDINGS.iter().map(|b| if b.needs_project { json!({"kind": b.kind, "label": b.label, "opens": b.opens, "needsProject": true, "about": b.about}) }
            else { json!({"kind": b.kind, "label": b.label, "opens": b.opens, "about": b.about, "needsProject": false}) }).collect()
    }
    /// The seed and the place, as the columns of a row's key.
    fn plot(&self, seed: &Value, coords: &Value) -> Res<[Value; 3]> {
        self.layout.wing_seed(seed)?;
        let Some((x, y)) = coordinates(coords) else { fail!("Choose a generated wing inside the supported passage.") };
        if (x, y) == (0, 0) { fail!("The passage hub has no building plot."); }
        if in_hood(x, y) { fail!("The Crew Neighborhood has no building plots."); }
        if x < 0 && y < 1 { fail!("Choose a generated wing inside the supported passage."); }
        Ok([seed.clone(), x.into(), y.into()])
    }
    fn there(&self, at: &[Value]) -> Res<Option<Row>> { self.db().get("SELECT * FROM building WHERE seed=? AND x=? AND y=?", at) }
    /// A malformed restored label is ignored rather than used as the name of a department.
    fn claim(&self, at: &[Value]) -> Res<Option<Value>> {
        let r = self.db().get("SELECT department_id,revision FROM building_claim WHERE seed=? AND x=? AND y=?
      AND typeof(revision)='text' AND length(CAST(revision AS BLOB))=36
      AND (department_id IS NULL OR (typeof(department_id)='text' AND length(CAST(department_id AS BLOB))=36))", at)?;
        Ok(r.filter(|r| id_or_null(&r["department_id"]) && r["revision"].as_str().is_some_and(ids::is_uuid))
            .map(|r| json!({"departmentId": r["department_id"], "revision": r["revision"]})))
    }
    fn describe(&self, b: &Building, r: &Row) -> Res<Value> {
        let mut out = json!({"cx": r["x"], "cy": r["y"], "kind": b.kind, "label": b.label, "opens": b.opens, "projectId": r["project_id"], "builtAt": r["built_at"]});
        if let Some(claim) = self.claim(&[r["seed"].clone(), r["x"].clone(), r["y"].clone()])? { out["claim"] = claim; }
        Ok(out)
    }
    pub fn list(&self, seed: &Value) -> Res<Value> {
        self.layout.wing_seed(seed)?;
        self.db().all("SELECT * FROM building WHERE seed=? ORDER BY x,y", std::slice::from_ref(seed))?.iter()
            .filter_map(|r| kind_of(&r["kind"]).map(|b| self.describe(b, r))).collect()
    }
    /// `order` is `{kind, projectId}`; only a lab keeps a project, and only one that exists.
    pub fn build(&self, seed: &Value, coords: &Value, order: &Value, project_exists: impl Fn(&str) -> bool) -> Res<Value> {
        let Some(b) = kind_of(&order["kind"]) else { fail!("Choose a building from the list.") };
        let mut project = Value::Null;
        if b.needs_project {
            let Some(id) = order["projectId"].as_str().filter(|id| project_exists(id)) else { fail!("Choose an agent project for the Project Lab.") };
            project = id.into();
        }
        self.db().transaction(|| {
            let at = self.plot(seed, coords)?;
            if let Some(there) = self.there(&at)? {
                fail!("This wing already has a {}. Demolish it first.", kind_of(&there["kind"]).map_or("building", |b| b.label));
            }
            if self.db().int("SELECT COUNT(*) AS n FROM building", &[])? >= MAX_BUILDINGS {
                fail!("This world has {MAX_BUILDINGS} buildings. Demolish one before building another.");
            }
            self.db().run("INSERT INTO building(seed,x,y,kind,project_id,built_at) VALUES (?,?,?,?,?,?)", &[&at[..], &[b.kind.into(), project, self.clock.iso().into()]].concat())?;
            // A fresh vacant revision, also over a label left behind in an old or damaged profile:
            // clicks made before a demolition are then refused.
            self.db().run("INSERT INTO building_claim(seed,x,y,department_id,revision) VALUES(?,?,?,NULL,?)
        ON CONFLICT(seed,x,y) DO UPDATE SET department_id=NULL,revision=excluded.revision", &[&at[..], &[ids::uuid().into()]].concat())?;
            self.describe(b, &self.there(&at)?.unwrap_or_default())
        })
    }
    /// `input` is exactly `{departmentId, expectedRevision, expectedBuiltAt}`.
    pub fn claim_property(&self, seed: &Value, coords: &Value, input: &Value, department_exists: impl Fn(&str) -> bool) -> Res<Value> {
        let given = input.as_object().filter(|m| m.len() == 3).and_then(|m| Some((m.get("departmentId")?, m.get("expectedRevision")?, m.get("expectedBuiltAt")?)))
            .filter(|(department, revision, built)| id_or_null(department) && id_or_null(revision) && built.as_str().is_some_and(|b| js::len(b) <= 64));
        let Some((department, revision, built)) = given else { fail!("Choose a current building and department.") };
        self.db().transaction(|| {
            let at = self.plot(seed, coords)?;
            let there = self.there(&at)?.filter(|r| r["built_at"] == *built).and_then(|r| Some((kind_of(&r["kind"])?, r)));
            let Some((b, row)) = there else { fail!("This building changed. Reopen the wing.") };
            let prior = self.claim(&at)?.unwrap_or(Value::Null);
            if prior["revision"] != *revision { fail!("This virtual property label changed. Reopen the wing."); }
            // A retired department's old claim stays visible as history, but is never given out again.
            if department.as_str().is_some_and(|d| !department_exists(d)) { fail!("Choose a current department in this world."); }
            if prior["departmentId"] == *department { return self.describe(b, &row); }
            self.db().run("INSERT INTO building_claim(seed,x,y,department_id,revision) VALUES(?,?,?,?,?)
        ON CONFLICT(seed,x,y) DO UPDATE SET department_id=excluded.department_id,revision=excluded.revision", &[&at[..], &[department.clone(), ids::uuid().into()]].concat())?;
            self.describe(b, &row)
        })
    }
    pub fn demolish(&self, seed: &Value, coords: &Value) -> Res<Value> {
        self.db().transaction(|| {
            let at = self.plot(seed, coords)?;
            let Some(row) = self.there(&at)? else { fail!("There is no building in this wing.") };
            self.db().run("DELETE FROM building_claim WHERE seed=? AND x=? AND y=?", &at)?;
            self.db().run("DELETE FROM building WHERE seed=? AND x=? AND y=?", &at)?;
            Ok(json!({"cx": at[1], "cy": at[2], "kind": row["kind"]}))
        })
    }
}
