//! One world's mall (src/core/shift.js): sample projects, checks and their receipts, the audit
//! trail, Night Shift and the stop switch, all in `mall.db`. Not here: the parts that start git
//! (`verifyWorktree`) or talk to Ollama (`models`, `runModel`).
use crate::sample::{is_leaf, stage, Docs, Sample, Staged};
use liminal_base::clock::Stopwatch;
use liminal_base::{fail, files, ids, js, json, Clock, Db, Fail, Map, Res, Value};
use std::fs;
use std::path::{Path, PathBuf};

const DAY: i64 = 86_400_000;
type Row = Map<String, Value>;

pub struct Mall { pub root: PathBuf, db: Db, clock: Clock }

fn valid_id(id: &str) -> bool { id.len() == 36 && id.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c) || c == b'-') }

fn read_bounded(root: &Path, rel: &str) -> Res<String> {
    let file = rel.split('/').fold(root.to_path_buf(), |p, part| p.join(part));
    if files::real(&file)? != file { fail!("The sample file was redirected."); }
    let info = fs::symlink_metadata(&file)?;
    if !info.is_file() { fail!("Only regular sample files can be read."); }
    if files::links(&info) != 1 || info.len() > 16384 { fail!("Sample files must be small and local."); }
    files::read_text(&file, 16384)?.ok_or_else(|| Fail::new("Sample file exceeds 16 KB."))
}
/// How a receipt was made. The defaults are an ordinary scripted check.
pub struct Made<'a> { pub parent: Option<i64>, pub choice: Option<&'a str>, pub mode: &'a str, pub model: Value, pub job: Option<i64>, pub note: Option<&'a str> }
impl Default for Made<'_> {
    fn default() -> Self { Self { parent: None, choice: None, mode: "scripted-offline", model: Value::Null, job: None, note: None } }
}

impl Mall {
    pub fn open(profile: &Path, clock: Clock) -> Res<Self> {
        fs::create_dir_all(profile)?;
        let root = files::real(profile)?;
        let db = Db::open(&root.join("mall.db"))?;
        db.exec("
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS runtime (id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL DEFAULT 0);
      INSERT OR IGNORE INTO runtime(id) VALUES (1);
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, label TEXT NOT NULL, mode TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        parent INTEGER UNIQUE REFERENCES receipts(id), choice TEXT, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL,
        project TEXT, receipt INTEGER REFERENCES receipts(id));
      CREATE TABLE IF NOT EXISTS night_jobs (
        id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), fingerprint TEXT NOT NULL,
        due INTEGER NOT NULL, cutoff INTEGER NOT NULL, created INTEGER NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('queued','finished','cancelled','missed','blocked')),
        receipt INTEGER UNIQUE REFERENCES receipts(id), reason TEXT, series INTEGER
      );
      CREATE TABLE IF NOT EXISTS git_attestations (
        receipt INTEGER PRIMARY KEY REFERENCES receipts(id), evidence TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS night_jobs_due ON night_jobs(status,due,id);
      CREATE UNIQUE INDEX IF NOT EXISTS night_one_per_slot ON night_jobs(project,due) WHERE status IN ('queued','finished');
    ")?;
        // Profiles from before nightly series.
        if !db.has_column("night_jobs", "series")? { db.exec("ALTER TABLE night_jobs ADD COLUMN series INTEGER")?; }
        Ok(Self { root, db, clock })
    }
    pub fn db(&self) -> &Db { &self.db }
    pub fn now(&self) -> i64 { self.clock.now() }
    pub fn events(&self) -> Res<Vec<Row>> { self.db.all("SELECT * FROM audit ORDER BY id DESC LIMIT 12", &[]) }
    pub fn summary(&self) -> Res<Value> {
        let receipts: Vec<Value> = self.db.all("SELECT id, project, parent, choice, payload FROM receipts ORDER BY id DESC LIMIT 40", &[])?.into_iter()
            .map(|mut r| {
                let p: Value = serde_json::from_str(r.remove("payload").as_ref().and_then(Value::as_str).unwrap_or(""))?;
                for k in ["status", "created", "elapsedMs"] { r.insert(k.into(), p[k].clone()); }
                Ok(Value::Object(r))
            }).collect::<Res<_>>()?;
        Ok(json!({"paused": self.is_paused()?, "projects": self.projects()?, "events": self.events()?, "receipts": receipts, "jobs": self.jobs()?}))
    }
    pub fn projects(&self) -> Res<Vec<Row>> { self.db.all("SELECT * FROM projects ORDER BY created DESC, rowid DESC", &[]) }
    pub fn audit(&self, kind: &str, project: Option<&str>, receipt: Option<i64>) -> Res<()> {
        self.db.run("INSERT INTO audit(at,kind,project,receipt) VALUES(?,?,?,?)", &[self.clock.now().into(), kind.into(), project.into(), receipt.into()])?;
        Ok(())
    }
    pub fn is_paused(&self) -> Res<bool> { Ok(self.db.int("SELECT paused FROM runtime WHERE id=1", &[])? == 1) }
    pub fn pause(&self, paused: bool) -> Res<Value> {
        self.db.transaction(|| {
            let p = Value::from(i64::from(paused));
            if self.db.run("UPDATE runtime SET paused=? WHERE id=1 AND paused<>?", &[p.clone(), p])?.changes > 0 {
                self.audit(if paused { "dispatch.paused" } else { "dispatch.resumed" }, None, None)?;
            }
            Ok(())
        })?;
        self.summary()
    }
    pub fn claim(&self, mode: &str) -> Res<Row> {
        if !["single", "two", "varied"].contains(&mode) { fail!("Choose a supported sample."); }
        if self.db.int("SELECT COUNT(*) AS n FROM projects", &[])? >= 12 { fail!("This slice can hold 12 sample projects. Use a fresh profile for more."); }
        let id = ids::uuid();
        let folder = self.root.join(&id);
        fs::create_dir(&folder)?;
        fs::create_dir(folder.join("docs"))?;
        let write = |name: &str, text: &str| files::create_new(&name.split('/').fold(folder.clone(), |p, x| p.join(x)), text);
        let (missing, guide) = if mode == "varied" { ("docs/old-directory.md", "docs/orientation.md") } else { ("docs/start.md", "docs/getting-started.md") };
        write("README.md", &format!("# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist]({missing})\n"))?;
        write(guide, "# Getting Started\n\nWalk from the atrium to the shop.\n")?;
        if mode == "varied" { write("docs/repair-notes.md", "# Maintenance Notes\n\nFor the facilities team only.\n")?; }
        if mode == "two" { write("docs/quick-start.md", "# Quick Start\n\nOpen the directory to find Customer Service.\n")?; }
        self.db.transaction(|| {
            let label = match mode { "two" => "After Hours Annex", "varied" => "Directory Workshop", _ => "Relay Electronics" };
            self.db.run("INSERT INTO projects(id,label,mode,created) VALUES(?,?,?,?)", &[id.as_str().into(), label.into(), mode.into(), self.clock.now().into()])?;
            self.audit("storefront.claimed", Some(&id), None)?;
            self.project(&id)
        })
    }
    pub fn project(&self, id: &str) -> Res<Row> {
        if !valid_id(id) { fail!("Invalid project."); }
        self.db.get("SELECT * FROM projects WHERE id=?", &[id.into()])?.ok_or_else(|| Fail::new("Unknown sample project."))
    }
    pub fn snapshot(&self, id: &str) -> Res<Sample> {
        self.project(id)?;
        let directory = self.root.join(id);
        if files::real(&directory)? != directory { fail!("The sample folder was redirected."); }
        let shelf = directory.join("docs");
        if files::real(&shelf)? != shelf { fail!("The guides folder was redirected."); }
        let names = fs::read_dir(&shelf)?.map(|e| Ok(format!("docs/{}", e?.file_name().to_string_lossy()))).collect::<Res<Vec<_>>>()?;
        if names.len() > 24 { fail!("Too many sample files."); }
        let docs = names.into_iter().filter(|n| is_leaf(n)).map(|n| { let t = read_bounded(&directory, &n)?; Ok((n, t)) }).collect::<Res<Docs>>()?;
        let readme = read_bounded(&directory, "README.md")?;
        if readme.contains(['\r', '\0']) || !readme.ends_with('\n') { fail!("Expected a plain LF-terminated sample README."); }
        let digest = js::sha256(js::stringify(&json!([id, readme, docs])));
        Ok(Sample { readme, docs, digest })
    }
    pub fn receipt(&self, id: i64) -> Res<Row> {
        if id < 1 { fail!("Invalid receipt."); }
        let Some(mut row) = self.db.get("SELECT id,project,parent,choice,payload FROM receipts WHERE id=?", &[id.into()])? else { fail!("Receipt not found.") };
        let payload: Map<String, Value> = serde_json::from_str(row.remove("payload").as_ref().and_then(Value::as_str).unwrap_or(""))?;
        row.extend(payload);
        if let Value::String(e) = self.db.value("SELECT evidence FROM git_attestations WHERE receipt=?", &[id.into()])? { row.insert("worktree".into(), serde_json::from_str(&e)?); }
        Ok(row)
    }
    pub fn assert_approved(&self, approved: bool) -> Res<()> {
        if !approved { fail!("Review and approve the read-only scope first."); }
        if self.is_paused()? { fail!("Dispatch is stopped. Resume explicitly to start a rehearsal."); }
        Ok(())
    }
    pub fn run(&self, id: &str, approved: bool, parent: Option<i64>, choice: Option<&str>) -> Res<Row> {
        self.assert_approved(approved)?;
        let watch = self.clock.stopwatch();
        let sample = self.snapshot(id)?;
        if let Some(parent) = parent {
            let p = self.receipt(parent)?;
            let offered = p["candidates"].as_array().is_some_and(|c| c.iter().any(|x| x.as_str() == choice && choice.is_some()));
            if p["status"] != "choice" || p["project"] != id || !offered { fail!("That choice does not match this receipt."); }
            if p["digest"] != sample.digest { fail!("The sample changed. Start another check before choosing."); }
            if let Some(done) = self.db.get("SELECT id,choice FROM receipts WHERE parent=?", &[parent.into()])? {
                if done["choice"].as_str() != choice { fail!("A different choice was already saved."); }
                return self.receipt(done["id"].as_i64().unwrap_or(0));
            }
        } else if choice.is_some() { fail!("Use a waiting receipt to choose a guide."); }
        self.db.transaction(|| self.save_receipt(id, &stage(&sample, choice)?, &watch, Made { parent, choice, ..Made::default() }))
    }
    /// One run of a saved recipe (`Workflows::execute` checks the recipe and the approval first).
    pub(crate) fn run_workflow(&self, project: &str, recipe: i64) -> Res<Value> {
        self.assert_approved(true)?;
        let watch = self.clock.stopwatch();
        let sample = self.snapshot(project)?;
        self.db.transaction(|| {
            let r = self.save_receipt(project, &stage(&sample, None)?, &watch, Made { mode: "workflow-offline", ..Made::default() })?;
            let id = self.db.run("INSERT INTO wf_runs(recipe,project,receipt,at) VALUES(?,?,?,?)", &[recipe.into(), project.into(), r["id"].clone(), self.clock.now().into()])?.last_id;
            self.audit("workflow.finished", Some(project), r["id"].as_i64())?;
            Ok(json!({"runId": id, "receipt": r}))
        })
    }
    /// The check of a workflow graph, saved within the graph's own transaction.
    pub(crate) fn save_graph_check(&self, project: &str, sample: &Sample) -> Res<Row> {
        self.assert_approved(true)?;
        self.save_receipt(project, &stage(sample, None)?, &self.clock.stopwatch(), Made { mode: "workflow-graph", ..Made::default() })
    }
    /// The caller commits the receipt, its audit event and any schedule state together.
    pub fn save_receipt(&self, id: &str, staged: &Staged, watch: &Stopwatch, made: Made<'_>) -> Res<Row> {
        let mut r = staged.evidence();
        for (k, v) in [("created", self.clock.now().into()), ("elapsedMs", js::num(watch.ms())), ("cloudUsd", 0.into()), ("mode", made.mode.into()),
            ("model", made.model), ("jobId", made.job.into()), ("note", made.note.into())] { r.insert(k.into(), v); }
        let payload = js::stringify(&Value::Object(r));
        let receipt = self.db.run("INSERT INTO receipts(project,parent,choice,payload) VALUES(?,?,?,?)", &[id.into(), made.parent.into(), made.choice.into(), payload.into()])?.last_id;
        self.audit(&format!("check.{}", staged.status), Some(id), Some(receipt))?;
        self.receipt(receipt)
    }
    /// Every queued shift, however old, so nothing waits to run unseen; history is the newest 30 rows.
    pub fn jobs(&self) -> Res<Vec<Row>> {
        self.db.all("SELECT j.id,j.project,j.due,j.cutoff,j.created,j.status,j.receipt,j.reason,j.series,
      CASE WHEN j.series IS NULL THEN NULL ELSE (SELECT COUNT(*) FROM night_jobs s WHERE s.series=j.series AND s.due<=j.due) END AS night,
      CASE WHEN j.series IS NULL THEN NULL ELSE (SELECT COUNT(*) FROM night_jobs s WHERE s.series=j.series) END AS nights
    FROM night_jobs j
    WHERE j.status='queued' OR j.id IN (SELECT id FROM night_jobs WHERE status<>'queued' ORDER BY id DESC LIMIT 30)
    ORDER BY j.id DESC", &[])
    }
    /// One approval queues one shift, or a nightly series of 2 to 7 with the fingerprint taken now.
    /// `due` and `nights` are None where the caller gave something that is not a whole number.
    pub fn schedule(&self, id: &str, approved: bool, due: Option<i64>, nights: Option<i64>) -> Res<i64> {
        self.assert_approved(approved)?;
        let now = self.clock.now();
        let Some(due) = due.filter(|d| (now + 5000..=now + 7 * DAY).contains(d)) else { fail!("Choose a start 5 seconds to 7 days from now.") };
        let Some(nights) = nights.filter(|n| (1..=7).contains(n)) else { fail!("Choose 1 to 7 nights.") };
        let dues: Vec<i64> = (0..nights).map(|n| self.clock.days_later(due, n)).collect();
        if dues[dues.len() - 1] > now + 7 * DAY { fail!("A nightly series must end within 7 days. Choose fewer nights or an earlier start."); }
        let snapshot = self.snapshot(id)?;
        self.db.transaction(|| {
            let taken = dues.iter().map(|d| self.db.get("SELECT id,series FROM night_jobs WHERE project=? AND due=? AND status IN ('queued','finished')", &[id.into(), (*d).into()])).collect::<Res<Vec<_>>>()?;
            if nights == 1 {
                if let Some(t) = &taken[0] { return Ok(t["id"].as_i64().unwrap_or(0)); }
            } else if taken.iter().any(Option::is_some) {
                // Asking again for exactly the series that is there changes nothing; any other overlap is refused whole.
                let series = taken[0].as_ref().map_or(Value::Null, |t| t["series"].clone());
                if !series.is_null() && taken.iter().all(|t| t.as_ref().is_some_and(|t| t["series"] == series))
                    && self.db.int("SELECT COUNT(*) AS n FROM night_jobs WHERE series=?", std::slice::from_ref(&series))? == nights { return Ok(series.as_i64().unwrap_or(0)); }
                fail!("A Night Shift is already queued for one of those nights. Cancel it or choose another time.");
            }
            if self.db.int("SELECT COUNT(*) AS n FROM night_jobs WHERE status='queued'", &[])? + nights > 12 { fail!("Night Shift is limited to 12 queued jobs."); }
            let mut first: Option<i64> = None;
            for night in &dues {
                let job = self.db.run("INSERT INTO night_jobs(project,fingerprint,due,cutoff,created,status,series) VALUES(?,?,?,?,?,'queued',?)",
                    &[id.into(), snapshot.digest.as_str().into(), (*night).into(), (night + 15 * 60_000).into(), now.into(), first.into()])?.last_id;
                first.get_or_insert(job);
            }
            let first = first.unwrap_or(0);
            if nights > 1 { self.db.run("UPDATE night_jobs SET series=? WHERE id=?", &[first.into(), first.into()])?; }
            self.audit(if nights > 1 { "night.series.queued" } else { "night.queued" }, Some(id), None)?;
            Ok(first)
        })
    }
    /// Cancels every night of a series that has not run yet, and says how many.
    pub fn cancel_series(&self, id: i64) -> Res<usize> {
        if id < 1 { fail!("Invalid scheduled series."); }
        self.db.transaction(|| {
            let queued = self.db.all("SELECT id,project FROM night_jobs WHERE series=? AND status='queued'", &[id.into()])?;
            let Some(first) = queued.first() else { return Ok(0) };
            self.db.run("UPDATE night_jobs SET status='cancelled',reason='Cancelled before dispatch.' WHERE series=? AND status='queued'", &[id.into()])?;
            self.audit("night.series.cancelled", first["project"].as_str(), None)?;
            Ok(queued.len())
        })
    }
    pub fn cancel_job(&self, id: i64) -> Res<bool> {
        if id < 1 { fail!("Invalid scheduled shift."); }
        self.db.transaction(|| {
            let Some(active) = self.db.get("SELECT project FROM night_jobs WHERE id=? AND status='queued'", &[id.into()])? else { return Ok(false) };
            self.db.run("UPDATE night_jobs SET status='cancelled',reason='Cancelled before dispatch.' WHERE id=?", &[id.into()])?;
            self.audit("night.cancelled", active["project"].as_str(), None)?;
            Ok(true)
        })
    }
    /// Runs the one shift that is due, if any. A window that closed is marked missed, never run late.
    pub fn tick(&self) -> Res<Option<Row>> {
        let now = self.clock.now();
        self.db.transaction(|| {
            for job in self.db.all("SELECT id,project FROM night_jobs WHERE status='queued' AND cutoff<=?", &[now.into()])? {
                self.db.run("UPDATE night_jobs SET status='missed',reason='The dispatch window closed.' WHERE id=?", &[job["id"].clone()])?;
                self.audit("night.missed", job["project"].as_str(), None)?;
            }
            if self.is_paused()? { return Ok(None); }
            let Some(job) = self.db.get("SELECT * FROM night_jobs WHERE status='queued' AND due<=? ORDER BY due,id LIMIT 1", &[now.into()])? else { return Ok(None) };
            let watch = self.clock.stopwatch();
            let project = job["project"].as_str().unwrap_or("");
            let Some(sample) = self.snapshot(project).ok().filter(|s| job["fingerprint"] == s.digest) else {
                self.db.run("UPDATE night_jobs SET status='blocked',reason='The approved sample is unavailable or changed.' WHERE id=?", &[job["id"].clone()])?;
                self.audit("night.blocked", Some(project), None)?;
                return Ok(None);
            };
            let receipt = self.save_receipt(project, &stage(&sample, None)?, &watch, Made { mode: "scheduled-offline", job: job["id"].as_i64(), ..Made::default() })?;
            self.db.run("UPDATE night_jobs SET status='finished',receipt=? WHERE id=? AND status='queued'", &[receipt["id"].clone(), job["id"].clone()])?;
            self.audit("night.finished", Some(project), receipt["id"].as_i64())?;
            Ok(Some(receipt))
        })
    }
}
