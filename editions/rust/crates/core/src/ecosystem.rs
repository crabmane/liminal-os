//! The local exchange of data-only packs, and the studios with their evidence, evaluations and
//! promotions (src/core/ecosystem.js), in the world's `ecosystem.sqlite`. Every record is append-only.
//! Projects and receipts belong to the mall of the same world, given with each call that needs them.
use crate::academy::{fixture_digest, run_holdouts, POLICY as ACADEMY};
use crate::mall::Mall;
use crate::sample::is_leaf;
use liminal_base::{fail, files, ids, js, json, Clock, Db, Fail, Map, Res, Value};
use std::fs;
use std::path::Path;

const PERMISSIONS: [&str; 2] = ["notes:read", "template:read"];
const POLICY: &str = "documentation-handoff-v1";
type Row = Map<String, Value>;
/// A studio's kind, its name and its stages.
pub const TEMPLATES: [(&str, &str, [&str; 4]); 3] = [
    ("documentation-release", "Documentation Release", ["Inventory the current README links", "Run Closing Shift in the project", "Review the diff and independent checks", "Record a local promotion decision"]),
    ("content-production", "Content Production", ["Write the production brief", "Attach a real documentation handoff receipt", "Record the handoff evaluation", "Keep creative quality review manual"]),
    ("asset-handoff", "Asset Handoff", ["Write the asset list and usage notes", "Attach a real documentation handoff receipt", "Evaluate the verified link repair", "Keep any build or asset validation manual"]),
];
fn digest(v: &Value) -> String { js::sha256(js::stringify(v)) }
fn is_digest(v: &Value) -> bool { v.as_str().is_some_and(|s| s.len() == 64 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))) }
fn is_slug(s: &str) -> bool { s.len() <= 50 && s.starts_with(|c: char| c.is_ascii_lowercase()) && s.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-') }
fn is_version(s: &str) -> bool { let p: Vec<&str> = s.split('.').collect(); p.len() == 3 && p.iter().all(|n| (1..=6).contains(&n.len()) && n.bytes().all(|c| c.is_ascii_digit()) && (*n == "0" || !n.starts_with('0'))) }
fn check_id<'a>(v: &'a Value, kind: &str) -> Res<&'a str> { v.as_str().filter(|s| ids::is_uuid(s)).ok_or_else(|| Fail(format!("Invalid {kind} ID."))) }
fn check_number(v: &Value) -> Res<i64> { js::safe_int(v).filter(|n| *n > 0).ok_or_else(|| Fail::new("Invalid receipt or evaluation ID.")) }
/// Trimmed text of at most `max` bytes, with no control characters but tabs and line ends.
fn whole<'a>(v: &'a Value, what: &str, max: usize) -> Res<&'a str> {
    let ok = |s: &&str| !js::trim(s).is_empty() && s.len() <= max && !s.bytes().any(|c| c < b' ' && !matches!(c, b'\t' | b'\n' | b'\r') || c == 0x7f);
    v.as_str().filter(ok).map(js::trim).ok_or_else(|| Fail(format!("Invalid {what}.")))
}
fn exact<'a>(v: &'a Value, keys: &[&str]) -> Option<&'a Row> { v.as_object().filter(|m| m.len() == keys.len() && keys.iter().all(|k| m.contains_key(*k))) }
fn permission_set(v: &Value) -> Res<Vec<&'static str>> {
    let found = v.as_array().filter(|l| l.len() <= PERMISSIONS.len()).and_then(|l| l.iter().map(|x| PERMISSIONS.into_iter().find(|p| x == p)).collect::<Option<Vec<_>>>());
    let Some(mut found) = found.filter(|f| f.len() < 2 || f[0] != f[1]) else { fail!("Unknown, duplicate or executable permission.") };
    found.sort_unstable();
    Ok(found)
}
/// A checked manifest, its assets in order. `input` is an object or JSON text of at most 32 KB.
fn manifest_of(input: &Value) -> Res<Value> {
    let parsed;
    let input = if let Some(text) = input.as_str() {
        if text.len() > 32_768 { fail!("Manifest too large."); }
        parsed = js::parse(text).ok_or_else(|| Fail::new("Manifest JSON is invalid."))?;
        &parsed
    } else { input };
    let head = exact(input, &["schema", "id", "version", "name", "description", "permissions", "assets"]).and_then(|m| Some((m, m["id"].as_str().filter(|s| is_slug(s))?, m["version"].as_str().filter(|s| is_version(s))?, m["assets"].as_array().filter(|a| (1..=8).contains(&a.len()))?)));
    let Some((m, id, version, listed)) = head.filter(|h| h.0["schema"].as_f64() == Some(1.0)) else { fail!("Expected a schema-1 data-only manifest.") };
    let approved = permission_set(&m["permissions"])?;
    let mut assets = Vec::new();
    for x in listed {
        let leaf = |p: &&str| p.strip_suffix(".txt").or_else(|| p.strip_suffix(".md")).is_some_and(|n| n.len() <= 40 && is_slug(n));
        let Some((x, path)) = exact(x, &["path", "text"]).and_then(|x| Some((x, x["path"].as_str().filter(leaf)?))) else { fail!("Only flat .md and .txt data assets are accepted.") };
        if !approved.contains(if path.ends_with(".md") { &"template:read" } else { &"notes:read" }) { fail!("An asset uses an undeclared permission."); }
        assets.push((path, whole(&x["text"], "asset text", 4096)?));
    }
    assets.sort_by_key(|a| a.0);
    if assets.windows(2).any(|w| w[0].0 == w[1].0) { fail!("Duplicate asset path."); }
    let name = whole(&m["name"], "pack name", 80)?;
    let made = json!({"schema": 1, "id": id, "version": version, "name": name, "description": whole(&m["description"], "description", 280)?, "permissions": approved,
        "assets": assets.iter().map(|(path, text)| json!({"path": path, "text": text})).collect::<Vec<_>>()});
    if name.contains(['\r', '\n']) { fail!("Pack name must use one line."); }
    if js::stringify(&made).len() > 32_768 { fail!("Manifest too large."); }
    Ok(made)
}
fn demos() -> [Value; 2] {
    let handoff = json!({"path": "handoff.txt", "text": "Read the source receipt. Verify the proposed change. Preserve the original."});
    [json!({"schema": 1, "id": "closing-shift-kit", "version": "1.0.0", "name": "Closing Shift Kit", "description": "A local reference card for a documentation handoff.", "permissions": ["notes:read"], "assets": [handoff]}),
        json!({"schema": 1, "id": "closing-shift-kit", "version": "1.1.0", "name": "Closing Shift Kit", "description": "Two local reference notes for production reviews.", "permissions": ["notes:read", "template:read"],
            "assets": [handoff, {"path": "checklist.md", "text": "# Review\n\n- Inspect the linked receipt.\n- Keep publication manual."}]})]
}
fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn saved(v: &Value) -> Res<Value> { js::parse(text(v)).ok_or_else(|| Fail(js::json_error(text(v)).unwrap_or_default())) }

pub struct Ecosystem { db: Db, clock: Clock }
impl Ecosystem {
    pub fn open(profile: &Path, clock: Clock) -> Res<Self> {
        fs::create_dir_all(profile)?;
        let root = files::real(profile)?;
        for suffix in ["", "-wal", "-shm", "-journal"] {
            match fs::symlink_metadata(root.join(format!("ecosystem.sqlite{suffix}"))) {
                Ok(m) if !m.is_file() || files::links(&m) != 1 => fail!("The ecosystem database file was redirected."),
                Err(e) if !files::missing(&e) => return Err(e.into()),
                _ => {}
            }
        }
        let db = Db::open(&root.join("ecosystem.sqlite"))?;
        db.exec("
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS pack_versions (
        pack TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL, manifest TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY(pack,version)
      );
      CREATE TABLE IF NOT EXISTS pack_actions (
        id INTEGER PRIMARY KEY, pack TEXT NOT NULL, version TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('install','rollback')),
        at INTEGER NOT NULL, FOREIGN KEY(pack,version) REFERENCES pack_versions(pack,version)
      );
      CREATE TABLE IF NOT EXISTS studios (
        id TEXT PRIMARY KEY, template TEXT NOT NULL, label TEXT NOT NULL, project TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS studio_receipts (
        studio TEXT NOT NULL REFERENCES studios(id), receipt INTEGER NOT NULL, digest TEXT NOT NULL,
        evidence TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(studio,receipt)
      );
      CREATE TABLE IF NOT EXISTS evaluations (
        id INTEGER PRIMARY KEY, studio TEXT NOT NULL, receipt INTEGER NOT NULL, policy TEXT NOT NULL,
        verdict TEXT NOT NULL CHECK(verdict IN ('pass','fail')), details TEXT NOT NULL, at INTEGER NOT NULL,
        FOREIGN KEY(studio,receipt) REFERENCES studio_receipts(studio,receipt), UNIQUE(studio,receipt,policy)
      );
      CREATE TABLE IF NOT EXISTS promotion_actions (
        id INTEGER PRIMARY KEY, studio TEXT NOT NULL REFERENCES studios(id),
        evaluation INTEGER REFERENCES evaluations(id), kind TEXT NOT NULL CHECK(kind IN ('promotion','rollback')),
        previous INTEGER REFERENCES evaluations(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS academy_enrollments (
        studio TEXT PRIMARY KEY REFERENCES studios(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS academy_attempts (
        studio TEXT NOT NULL REFERENCES academy_enrollments(studio),
        evaluation INTEGER NOT NULL REFERENCES evaluations(id), policy TEXT NOT NULL,
        payload TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY(studio,evaluation,policy)
      );
    ")?;
        for table in ["pack_versions", "pack_actions", "studios", "studio_receipts", "evaluations", "promotion_actions", "academy_enrollments", "academy_attempts"] {
            for verb in ["UPDATE", "DELETE"] {
                db.exec(&format!("CREATE TRIGGER IF NOT EXISTS prevent_{verb}_{table} BEFORE {verb} ON {table}
          BEGIN SELECT RAISE(ABORT,'Append-only ecosystem record.'); END;"))?;
            }
        }
        Ok(Self { db, clock })
    }
    /// Reads a manifest, or a sample named `sample:<version>`. With `expected`, its SHA-256 must be that one.
    pub fn preview(&self, input: &Value, expected: &Value) -> Res<Value> {
        let demo = match input.as_str().and_then(|s| s.strip_prefix("sample:")) { Some(v) => Some(demos().into_iter().find(|d| d["version"] == v).ok_or_else(|| Fail::new("Unknown sample pack."))?), None => None };
        let manifest = manifest_of(demo.as_ref().unwrap_or(input))?;
        let fingerprint = digest(&manifest);
        if !expected.is_null() && *expected != fingerprint { fail!("Manifest SHA-256 did not match."); }
        Ok(json!({"manifest": manifest, "digest": fingerprint, "matched": !expected.is_null()}))
    }
    fn current(&self, pack: &Value) -> Res<Value> { self.db.value("SELECT version FROM pack_actions WHERE pack=? ORDER BY id DESC LIMIT 1", std::slice::from_ref(pack)) }
    fn act(&self, pack: &Value, version: &Value, kind: &str) -> Res<()> { self.db.run("INSERT INTO pack_actions(pack,version,kind,at) VALUES(?,?,?,?)", &[pack.clone(), version.clone(), kind.into(), self.clock.now().into()]).map(|_| ()) }
    /// `expected` is the SHA-256 that was on screen, `approved` the exact permissions that were agreed to.
    pub fn install(&self, input: &Value, expected: &Value, approved: &Value) -> Res<Value> {
        if !is_digest(expected) { fail!("Review the manifest SHA-256 before installing."); }
        let seen = self.preview(input, expected)?;
        let (m, d) = (&seen["manifest"], &seen["digest"]);
        if m["permissions"] != json!(permission_set(approved)?) { fail!("Approve each exact permission first."); }
        self.db.transaction(|| {
            let (current, at) = (self.current(&m["id"])?, [m["id"].clone(), m["version"].clone()]);
            let old = self.db.get("SELECT digest FROM pack_versions WHERE pack=? AND version=?", &at)?;
            if old.as_ref().is_some_and(|o| o["digest"] != *d) { fail!("That version already has different recorded content."); }
            let changed = current != m["version"];
            if changed {
                if old.is_none() {
                    if self.db.int("SELECT count(*) c FROM pack_versions", &[])? >= 128 { fail!("Local pack history is full."); }
                    self.db.run("INSERT INTO pack_versions VALUES(?,?,?,?,?)", &[at[0].clone(), at[1].clone(), d.clone(), js::stringify(m).into(), self.clock.now().into()])?;
                }
                self.act(&at[0], &at[1], "install")?;
            }
            Ok(json!({"id": at[0], "version": at[1], "digest": d, "changed": changed}))
        })
    }
    /// Goes back to a version that was installed before.
    pub fn rollback(&self, id: &Value, version: &Value, approved: &Value) -> Res<Value> {
        if !id.as_str().is_some_and(is_slug) || !version.as_str().is_some_and(is_version) { fail!("Invalid pack version."); }
        self.db.transaction(|| {
            let Some(target) = self.db.get("SELECT * FROM pack_versions WHERE pack=? AND version=?", &[id.clone(), version.clone()])? else { fail!("Only an installed historical version can be restored.") };
            let seen = self.preview(&target["manifest"], &target["digest"])?;
            if seen["manifest"]["permissions"] != json!(permission_set(approved)?) { fail!("Approve the restored version’s exact permissions."); }
            let changed = self.current(id)? != *version;
            if changed { self.act(id, version, "rollback")?; }
            Ok(json!({"id": id, "version": version, "digest": seen["digest"], "changed": changed}))
        })
    }
    pub fn studio(&self, id: &Value) -> Res<Row> { self.db.get("SELECT * FROM studios WHERE id=?", &[check_id(id, "studio")?.into()])?.ok_or_else(|| Fail::new("Unknown studio.")) }
    pub fn create_studio(&self, mall: &Mall, template: &Value, label: &Value, project: &Value) -> Res<Row> {
        let Some(template) = TEMPLATES.iter().find(|t| *template == t.0) else { fail!("Unknown studio template.") };
        let project = check_id(project, "project")?;
        mall.project(project)?;
        let name = whole(label, "studio name", 64)?;
        if name.contains(['\r', '\n']) { fail!("Studio name must use one line."); }
        self.db.transaction(|| {
            let what: [Value; 3] = [template.0.into(), name.into(), project.into()];
            if let Some(s) = self.db.get("SELECT * FROM studios WHERE template=? AND label=? AND project=?", &what)? { return Ok(s); }
            if self.db.int("SELECT count(*) c FROM studios", &[])? >= 40 { fail!("Local studio limit reached."); }
            let id = Value::from(ids::uuid());
            self.db.run("INSERT INTO studios VALUES(?,?,?,?,?)", &[&[id.clone()], &what[..], &[self.clock.now().into()]].concat())?;
            self.studio(&id)
        })
    }
    /// What a studio keeps of a receipt: which links it saw, and fingerprints of the rest.
    fn evidence(&self, mall: &Mall, studio: &Row, receipt: &Value) -> Res<Value> {
        let r = mall.receipt(check_number(receipt)?)?;
        let at = |k: &str| r.get(k).unwrap_or(&Value::Null);
        if at("project") != &studio["project"] || !is_digest(at("digest")) { fail!("Receipt does not belong to this project or is invalid."); }
        let links = |v: Option<&Value>| -> Res<Value> {
            if v == Some(&Value::Null) { return Ok(Value::Null); }
            let Some(l) = v.and_then(Value::as_array).filter(|l| l.len() <= 250) else { fail!("Unexpected receipt link evidence.") };
            l.iter().map(|x| {
                if !js::safe_int(&x["line"]).is_some_and(|n| n > 0) || !x["target"].as_str().is_some_and(is_leaf) || !x["exists"].is_boolean() { fail!("Unexpected receipt link evidence."); }
                Ok(json!({"line": x["line"], "target": x["target"], "exists": x["exists"]}))
            }).collect()
        };
        Ok(json!({"id": r["id"], "project": r["project"], "sourceDigest": at("digest"), "status": whole(at("status"), "receipt status", 32)?, "mode": whole(at("mode"), "receipt mode", 32)?,
            "before": links(r.get("before"))?, "after": links(r.get("after"))?, "patchDigest": at("patch").as_str().filter(|p| !p.is_empty()).map(|p| digest(&p.into()))}))
    }
    pub fn link_receipt(&self, mall: &Mall, studio: &Value, receipt: &Value) -> Res<Value> {
        let s = self.studio(studio)?;
        let e = self.evidence(mall, &s, receipt)?;
        let fingerprint = digest(&e);
        self.db.transaction(|| {
            let prior = self.db.get("SELECT digest FROM studio_receipts WHERE studio=? AND receipt=?", &[s["id"].clone(), e["id"].clone()])?;
            if prior.as_ref().is_some_and(|p| p["digest"] != fingerprint) { fail!("The source receipt changed."); }
            if prior.is_none() {
                if self.db.int("SELECT count(*) c FROM studio_receipts WHERE studio=?", &[s["id"].clone()])? >= 40 { fail!("Local studio receipt limit reached."); }
                self.db.run("INSERT INTO studio_receipts VALUES(?,?,?,?,?)", &[s["id"].clone(), e["id"].clone(), fingerprint.as_str().into(), js::stringify(&e).into(), self.clock.now().into()])?;
            }
            Ok(json!({"studio": s["id"], "receipt": e["id"], "digest": fingerprint, "status": e["status"], "mode": e["mode"]}))
        })
    }
    /// Judges a linked receipt once; asking again answers the saved verdict.
    pub fn evaluate(&self, mall: &Mall, studio: &Value, receipt: &Value) -> Res<Row> {
        let s = self.studio(studio)?;
        let fresh = self.evidence(mall, &s, receipt)?;
        self.db.transaction(|| {
            let at = [s["id"].clone(), receipt.clone()];
            let linked = self.db.get("SELECT digest,evidence FROM studio_receipts WHERE studio=? AND receipt=?", &at)?;
            let Some(linked) = linked.filter(|l| l["digest"] == digest(&fresh)) else { fail!("Link a current, real Closing Shift receipt first.") };
            let e = saved(&linked["evidence"])?;
            let find = "SELECT * FROM evaluations WHERE studio=? AND receipt=? AND policy=?";
            let args = [at[0].clone(), at[1].clone(), POLICY.into()];
            if self.db.get(find, &args)?.is_none() {
                let links = |k: &str| e[k].as_array().cloned().unwrap_or_default();
                let (before, after) = (links("before"), links("after"));
                let checks = json!({
                    "patchReview": e["status"] == "review", "validPatchFingerprint": js::truthy(&e["patchDigest"]),
                    "exactlyOneMissingBefore": before.iter().filter(|x| x["exists"] != true).count() == 1,
                    "allLinksFoundAfter": !after.is_empty() && after.len() == before.len() && after.iter().all(|x| x["exists"] == true),
                    "unchangedKnownLinks": before.len() == after.len() && before.iter().zip(&after).all(|(x, y)| x["line"] == y["line"] && (x["exists"] != true || x["target"] == y["target"])),
                });
                let pass = checks.as_object().is_some_and(|m| m.values().all(|v| *v == true));
                let details = json!({"scope": "Documentation evidence only", "checks": checks, "sourceMode": e["mode"], "linkedDigest": linked["digest"]});
                self.db.run("INSERT INTO evaluations(studio,receipt,policy,verdict,details,at) VALUES(?,?,?,?,?,?)",
                    &[&args[..], &[if pass { "pass" } else { "fail" }.into(), js::stringify(&details).into(), self.clock.now().into()]].concat())?;
            }
            let Some(mut row) = self.db.get(find, &args)? else { fail!("The evaluation was not saved.") };
            row["details"] = saved(&row["details"])?;
            Ok(row)
        })
    }
    fn enrolled(&self, studio: &Value) -> Res<Option<Row>> { self.db.get("SELECT * FROM academy_enrollments WHERE studio=?", std::slice::from_ref(studio)) }
    /// From here on this studio promotes nothing without the Academy's checks.
    pub fn enroll(&self, studio: &Value, approved: bool) -> Res<Option<Row>> {
        if !approved { fail!("Confirm this studio’s holdout requirement first."); }
        self.studio(studio)?;
        self.db.transaction(|| {
            self.db.run("INSERT OR IGNORE INTO academy_enrollments(studio,at) VALUES(?,?)", &[studio.clone(), self.clock.now().into()])?;
            self.enrolled(studio)
        })
    }
    pub fn academy_attempt(&self, studio: &Value, evaluation: &Value) -> Res<Option<Value>> {
        let row = self.db.get("SELECT payload,at FROM academy_attempts WHERE studio=? AND evaluation=? AND policy=?", &[studio.clone(), evaluation.clone(), ACADEMY.into()])?;
        row.map(|r| { let mut p = saved(&r["payload"])?; p["at"] = r["at"].clone(); Ok(p) }).transpose()
    }
    /// A passing evaluation whose receipt is still the one that was judged, and that receipt's fingerprint.
    fn passing(&self, mall: &Mall, studio: &Row, evaluation: &Value) -> Res<(Row, Value)> {
        let e = self.db.get("SELECT * FROM evaluations WHERE studio=? AND id=?", &[studio["id"].clone(), check_number(evaluation)?.into()])?;
        let Some(e) = e.filter(|e| e["verdict"] == "pass") else { fail!("Only a passing evaluation from this studio is eligible.") };
        let linked = saved(&e["details"])?["linkedDigest"].take();
        if linked != digest(&self.evidence(mall, studio, &e["receipt"])?) { fail!("The underlying receipt changed; use new evidence."); }
        Ok((e, linked))
    }
    /// Runs the Academy's fixed samples for one evaluation, once.
    pub fn assess(&self, mall: &Mall, studio: &Value, evaluation: &Value, approved: bool) -> Res<Value> {
        if !approved { fail!("Approve the local Academy check first."); }
        let s = self.studio(studio)?;
        self.db.transaction(|| {
            if self.enrolled(&s["id"])?.is_none() { fail!("Enroll this studio first."); }
            let (e, linked) = self.passing(mall, &s, evaluation)?;
            if let Some(mut prior) = self.academy_attempt(&s["id"], &e["id"])? { prior["changed"] = false.into(); return Ok(prior); }
            let mut result = run_holdouts()?;
            result["evaluation"] = e["id"].clone();
            result["linkedDigest"] = linked;
            let at = self.clock.now();
            self.db.run("INSERT INTO academy_attempts(studio,evaluation,policy,payload,at) VALUES(?,?,?,?,?)", &[s["id"].clone(), e["id"].clone(), ACADEMY.into(), js::stringify(&result).into(), at.into()])?;
            result["at"] = at.into();
            result["changed"] = true.into();
            Ok(result)
        })
    }
    fn active(&self, studio: &Value) -> Res<Value> { self.db.value("SELECT evaluation FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 1", std::slice::from_ref(studio)) }
    pub fn promote(&self, mall: &Mall, studio: &Value, evaluation: &Value, approved: bool) -> Res<Value> {
        if !approved { fail!("Explicit approval is required to promote."); }
        let s = self.studio(studio)?;
        let id = Value::from(check_number(evaluation)?);
        self.db.transaction(|| {
            let e = self.db.get("SELECT * FROM evaluations WHERE studio=? AND id=?", &[studio.clone(), id.clone()])?;
            if e.is_none_or(|e| e["verdict"] != "pass") { fail!("Only a passing evaluation from this studio can be promoted."); }
            let current = self.active(studio)?;
            if current == id { return Ok(json!({"studio": studio, "evaluation": id, "changed": false})); }
            if self.enrolled(studio)?.is_some() {
                let linked = self.passing(mall, &s, &id)?.1;
                let attempt = self.academy_attempt(studio, &id)?;
                if !attempt.is_some_and(|a| a["verdict"] == "pass" && a["fixtureDigest"] == fixture_digest() && a["linkedDigest"] == linked) { fail!("An enrolled studio requires passing holdouts for this evaluation."); }
            }
            self.db.run("INSERT INTO promotion_actions(studio,evaluation,kind,previous,at) VALUES(?,?,?,?,?)", &[studio.clone(), id.clone(), "promotion".into(), current, self.clock.now().into()])?;
            Ok(json!({"studio": studio, "evaluation": id, "changed": true}))
        })
    }
    /// Takes the current promotion back to what was promoted before it.
    pub fn revert(&self, studio: &Value, evaluation: &Value, approved: bool) -> Res<Value> {
        if !approved { fail!("Explicit approval is required to roll back."); }
        self.studio(studio)?;
        let id = check_number(evaluation)?;
        self.db.transaction(|| {
            let action = self.db.get("SELECT evaluation,previous FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 1", std::slice::from_ref(studio))?;
            let Some(a) = action.filter(|a| a["evaluation"] == id) else { fail!("Roll back the studio’s current promotion.") };
            self.db.run("INSERT INTO promotion_actions(studio,evaluation,kind,previous,at) VALUES(?,?,?,?,?)", &[studio.clone(), a["previous"].clone(), "rollback".into(), a["evaluation"].clone(), self.clock.now().into()])?;
            Ok(json!({"studio": studio, "evaluation": a["previous"], "changed": true}))
        })
    }
    pub fn summary(&self) -> Res<Value> {
        let packs = self.db.all("SELECT v.pack id,v.version,v.digest,v.manifest,a.kind action,a.at
      FROM pack_versions v LEFT JOIN pack_actions a ON a.id=(SELECT max(id) FROM pack_actions WHERE pack=v.pack)
      ORDER BY v.pack,v.at DESC,v.rowid DESC", &[])?.into_iter().map(|mut v| {
            let m = manifest_of(&v.shift_remove("manifest").unwrap_or_default())?;
            let active = self.current(&v["id"])? == v["version"];
            for k in ["name", "description", "permissions"] { v.insert(k.into(), m[k].clone()); }
            v.insert("active".into(), active.into());
            Ok(v)
        }).collect::<Res<Vec<Row>>>()?;
        let studios = self.db.all("SELECT * FROM studios ORDER BY at DESC,rowid DESC", &[])?.into_iter().map(|mut s| {
            let id = [s["id"].clone()];
            let links = self.db.all("SELECT receipt,digest,evidence,at FROM studio_receipts WHERE studio=? ORDER BY at DESC,receipt DESC", &id)?.into_iter().map(|mut l| {
                let e = saved(&l.shift_remove("evidence").unwrap_or_default())?;
                for k in ["status", "mode"] { l.insert(k.into(), e[k].clone()); }
                Ok(l)
            }).collect::<Res<Vec<Row>>>()?;
            let evaluations = self.db.all("SELECT * FROM evaluations WHERE studio=? ORDER BY id DESC", &id)?.into_iter().map(|mut e| {
                let details = saved(&e.shift_remove("details").unwrap_or_default())?;
                let academy = self.academy_attempt(&id[0], &e["id"])?;
                e.insert("details".into(), details);
                e.insert("academy".into(), academy.unwrap_or_default());
                Ok(e)
            }).collect::<Res<Vec<Row>>>()?;
            let more = json!({"enrollment": self.db.get("SELECT at FROM academy_enrollments WHERE studio=?", &id)?, "links": links, "evaluations": evaluations, "activeEvaluation": self.active(&id[0])?,
                "decisions": self.db.all("SELECT id,evaluation,kind,previous,at FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 20", &id)?});
            if let Value::Object(m) = more { s.extend(m); }
            Ok(s)
        }).collect::<Res<Vec<Row>>>()?;
        Ok(json!({"mode": "local-data-only", "templates": TEMPLATES.iter().map(|t| json!({"id": t.0, "name": t.1, "stages": t.2})).collect::<Vec<_>>(),
            "samples": demos().iter().map(|d| json!({"id": format!("sample:{}", text(&d["version"])), "name": d["name"], "version": d["version"]})).collect::<Vec<_>>(),
            "packs": packs, "studios": studios, "exchangeHistory": self.db.all("SELECT id,pack,version,kind,at FROM pack_actions ORDER BY id DESC LIMIT 20", &[])?}))
    }
}
