//! Saved recipes, project notes, workflow runs and release drafts of one mall
//! (src/core/workflows.js), in tables of its `mall.db`.
use crate::mall::Mall;
use liminal_base::{fail, js, json, Fail, Map, Res, Value};

const MAX_TEXT: usize = 4000;
type Row = Map<String, Value>;

fn clean(v: &Value, max: usize) -> Option<&str> { v.as_str().filter(|s| !js::trim(s).is_empty() && js::len(s) <= max && !s.contains('\0')) }
pub(crate) fn row_id(v: &Value) -> Option<i64> { js::safe_int(v).filter(|n| *n >= 1) }

/// The workflows of a mall. Making one adds its tables where they are missing.
pub struct Workflows<'a>(&'a Mall);
impl<'a> Workflows<'a> {
    pub fn of(mall: &'a Mall) -> Res<Self> {
        mall.db().exec("
      CREATE TABLE IF NOT EXISTS wf_recipes (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, criterion TEXT NOT NULL,
        version INTEGER NOT NULL, predecessor INTEGER REFERENCES wf_recipes(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS wf_runs (
        id INTEGER PRIMARY KEY, recipe INTEGER NOT NULL REFERENCES wf_recipes(id), project TEXT NOT NULL,
        receipt INTEGER NOT NULL UNIQUE REFERENCES receipts(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS release_drafts (
        id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), receipt INTEGER NOT NULL REFERENCES receipts(id),
        markdown TEXT NOT NULL, flags TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS project_notes (
        id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        text TEXT NOT NULL, at INTEGER NOT NULL
      );
    ")?;
        Ok(Self(mall))
    }
    pub fn list(&self, project: &str) -> Res<Value> {
        let (db, mine) = (self.0.db(), [project.into()]);
        self.0.project(project)?;
        Ok(json!({"recipes": db.all("SELECT * FROM wf_recipes ORDER BY id DESC LIMIT 30", &[])?,
            "notes": db.all("SELECT id,text,at FROM project_notes WHERE project=? ORDER BY id DESC LIMIT 30", &mine)?,
            "runs": db.all("SELECT * FROM wf_runs WHERE project=? ORDER BY id DESC LIMIT 25", &mine)?,
            "drafts": db.all("SELECT id,receipt,at FROM release_drafts WHERE project=? ORDER BY id DESC LIMIT 12", &mine)?}))
    }
    pub fn recipe(&self, id: &Value) -> Res<Row> {
        let Some(id) = row_id(id) else { fail!("Invalid workflow ID.") };
        self.0.db().get("SELECT * FROM wf_recipes WHERE id=?", &[id.into()])?.ok_or_else(|| Fail::new("Workflow not found."))
    }
    /// `value` is `{name, criterion}`, with the id of an earlier version as `previous`.
    pub fn save(&self, value: &Value) -> Res<Row> {
        let (Some(name), Some(criterion)) = (clean(&value["name"], 90), clean(&value["criterion"], 250)) else { fail!("Enter a short workflow name and review criterion.") };
        let db = self.0.db();
        db.transaction(|| {
            if db.int("SELECT COUNT(*) n FROM wf_recipes", &[])? >= 120 { fail!("Workflow version limit reached."); }
            let prior = if value["previous"].is_null() { None } else { Some(self.recipe(&value["previous"])?) };
            let version = prior.as_ref().and_then(|p| p["version"].as_i64()).unwrap_or(0) + 1;
            let id = db.run("INSERT INTO wf_recipes(name,criterion,version,predecessor,at) VALUES(?,?,?,?,?)",
                &[js::trim(name).into(), js::trim(criterion).into(), version.into(), prior.map_or(Value::Null, |p| p["id"].clone()), self.0.now().into()])?.last_id;
            self.recipe(&id.into())
        })
    }
    pub fn note(&self, project: &str, text: &Value) -> Res<i64> {
        self.0.project(project)?;
        let Some(text) = clean(text, MAX_TEXT) else { fail!("A note must be between 1 and 4000 characters.") };
        let db = self.0.db();
        db.transaction(|| {
            if db.int("SELECT COUNT(*) n FROM project_notes WHERE project=?", &[project.into()])? >= 120 { fail!("This project has reached its note limit."); }
            Ok(db.run("INSERT INTO project_notes(project,text,at) VALUES(?,?,?)", &[project.into(), js::trim(text).into(), self.0.now().into()])?.last_id)
        })
    }
    pub fn search(&self, project: &str, query: &Value) -> Res<Vec<Row>> {
        self.0.project(project)?;
        let Some(query) = clean(query, 120) else { fail!("Enter a search of 1 to 120 characters.") };
        self.0.db().all("SELECT id,text,at FROM project_notes WHERE project=? AND instr(lower(text),lower(?))>0 ORDER BY id DESC LIMIT 20", &[project.into(), js::trim(query).into()])
    }
    pub fn dry_run(&self, project: &str, id: &Value) -> Res<Value> {
        let (p, r) = (self.0.project(project)?, self.recipe(id)?);
        Ok(json!({"project": p["id"], "label": p["label"], "recipe": r["id"], "version": r["version"], "criterion": r["criterion"],
            "steps": ["Read the disposable sample", "Check a proposed in-memory patch", "Save a receipt for review"],
            "permissions": ["sample.read", "receipt.write"], "model": false, "shell": false, "network": false}))
    }
    pub fn execute(&self, project: &str, id: &Value, approved: bool) -> Res<Value> {
        self.0.assert_approved(approved)?;
        self.dry_run(project, id)?;
        self.0.run_workflow(project, row_id(id).unwrap_or(0))
    }
    /// `value` is `{notes, receiptId, approved}`. Notes that claim a lot are marked, never checked.
    pub fn release_draft(&self, project: &str, value: &Value) -> Res<Row> {
        self.0.assert_approved(value["approved"] == true)?;
        let (p, proof) = (self.0.project(project)?, self.0.receipt(row_id(&value["receiptId"]).unwrap_or(0))?);
        if proof["project"] != p["id"] || proof["status"] != "review" { fail!("Use a reviewed documentation receipt from this project."); }
        let Some(notes) = clean(&value["notes"], MAX_TEXT) else { fail!("Paste 1 to 4000 characters of local release notes.") };
        let lines: Vec<&str> = notes.split('\n').map(js::trim).filter(|l| !l.is_empty()).collect();
        if lines.len() > 30 || lines.iter().any(|l| js::len(l) > 240) { fail!("Use at most 30 notes with 240 characters per line."); }
        let flags: Vec<usize> = (1..).zip(&lines).filter(|(_, l)| claims(l)).map(|(i, _)| i).collect();
        let supplied = (1..).zip(&lines).map(|(i, l)| {
            let text = l.strip_prefix(['-', '*']).filter(|r| r.starts_with(js::is_space)).map_or(*l, |r| r.trim_start_matches(js::is_space));
            format!("- {}{}\n", if flags.contains(&i) { "[VERIFY CLAIM] " } else { "" }, text.replace('<', "&lt;").replace('>', "&gt;"))
        }).collect::<String>();
        let draft = format!("# Release draft: {}\n\nDraft for human review. Only the documentation check below is verified.\n\n## Verified evidence\n- Documentation receipt #{} is ready for review.\n\n## Supplied release notes (not independently verified)\n{supplied}",
            p["label"].as_str().unwrap_or(""), proof["id"]);
        let db = self.0.db();
        db.transaction(|| {
            if db.int("SELECT COUNT(*) n FROM release_drafts WHERE project=?", &[project.into()])? >= 60 { fail!("This project has reached its draft limit."); }
            let id = db.run("INSERT INTO release_drafts(project,receipt,markdown,flags,at) VALUES(?,?,?,?,?)",
                &[project.into(), proof["id"].clone(), draft.into(), js::stringify(&json!(flags)).into(), self.0.now().into()])?.last_id;
            self.0.audit("studio.release_draft", Some(project), proof["id"].as_i64())?;
            self.release_read(project, &id.into())
        })
    }
    pub fn release_read(&self, project: &str, id: &Value) -> Res<Row> {
        self.0.project(project)?;
        let Some(id) = row_id(id) else { fail!("Invalid release draft.") };
        let Some(mut r) = self.0.db().get("SELECT id,receipt,markdown,flags,at FROM release_drafts WHERE project=? AND id=?", &[project.into(), id.into()])? else { fail!("Release draft not found in this project.") };
        r["flags"] = js::parse(r["flags"].as_str().unwrap_or("")).ok_or_else(|| Fail::new("A saved release draft could not be read."))?;
        Ok(r)
    }
    pub fn replay(&self, project: &str, id: &Value) -> Res<Value> {
        self.0.project(project)?;
        let Some(id) = row_id(id) else { fail!("Invalid workflow run.") };
        let Some(r) = self.0.db().get("SELECT * FROM wf_runs WHERE project=? AND id=?", &[project.into(), id.into()])? else { fail!("Run not found in this project.") };
        let (recipe, receipt) = (self.recipe(&r["recipe"])?, self.0.receipt(r["receipt"].as_i64().unwrap_or(0))?);
        Ok(json!({"replay": true, "run": r, "recipe": recipe, "receipt": receipt}))
    }
}
/// A web address, or a word of praise that nothing here has verified. As in the original, a percentage
/// counts only where a letter or digit follows the sign.
fn claims(line: &str) -> bool {
    let low = line.to_ascii_lowercase();
    if low.contains("http://") || low.contains("https://") { return true; }
    let b = low.as_bytes();
    let word = |i: usize| b.get(i).is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_');
    (0..b.len()).filter(|i| word(*i) && (*i == 0 || !word(i - 1))).any(|i| {
        let rest = &low[i..];
        let phrase = ["guarantee", "fully", "every", "all users", "zero bugs", "certified", "fastest"].iter().find(|p| rest.starts_with(**p)).map(|p| p.len());
        // Between the two words stands any one UTF-16 unit that does not end a line.
        let ready = rest.strip_prefix("production").and_then(|r| { let c = r.chars().next()?; (c.len_utf16() == 1 && !matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}') && r[c.len_utf8()..].starts_with("ready")).then_some(15 + c.len_utf8()) });
        let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
        let faster = (digits > 0 && rest[digits..].starts_with("x faster")).then_some(digits + 8);
        [phrase, ready, faster].into_iter().flatten().any(|n| !word(i + n)) || digits > 0 && b.get(i + digits) == Some(&b'%') && word(i + digits + 1)
    })
}
