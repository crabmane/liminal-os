//! The colony's four research programs (src/core/colony-research.js): small experiments on fixed,
//! public, made-up evidence that compare two ways of doing something. None reads the owner's data.
//! A result is kept only when the owner adopts it, and an adopted one can be taken back.
use liminal_base::{fail, ids, js, json, Clock, Db, Res, Value};
use std::collections::BTreeMap;

const VERSION: i64 = 1;
const PROGRAMS: [(&str, &str, &str); 4] = [
    ("memory", "Memory retrieval", "Archive search preset"), ("automation", "Automation recovery", "Review-gated workflow recipe"),
    ("transit", "Transit layout", "Botanical ⇄ Hypernet walking shortcut (simulation)"), ("crew", "Crew review", "Reviewer pairing checklist"),
];
/// Ten fixed questions and the public evidence that answers them: id, text, question.
const SOURCES: [(&str, &str, &str); 10] = [
    ("directory", "brass directory maps mall fountain", "brass directory"), ("plant", "violet orchid garden lamp", "violet orchid"),
    ("elevator", "freight elevator safety schedule", "freight elevator"), ("marker", "garden fountain afterhours switch", "garden fountain"),
    ("poster", "midnight cinema poster train", "midnight cinema"), ("manual", "elevator brass lock inspection", "brass lock"),
    ("dome", "planetarium skylight shutter wiring", "planetarium skylight"), ("tickets", "transit punched ticket silver", "punched ticket"),
    ("transfer", "glass shuttle transfer hours", "glass shuttle"), ("bridge", "service bridge west platform", "service bridge"),
];
#[derive(Default)]
struct Row { case: String, source: Option<&'static str>, expected: Option<&'static str>, hits: Vec<String>, ok: bool, ms: Option<f64> }
fn passed(rows: &[Row]) -> usize { rows.iter().filter(|r| r.ok).count() }
fn compare(baseline: &str, variant: &str, a: &[Row], b: &[Row]) -> Value {
    let ms = |r: &Row| r.ms.map_or(Value::Null, js::num);
    let cases: Vec<Value> = a.iter().zip(b).map(|(a, b)| json!({"label": a.case, "source": a.source, "expected": a.expected, "baseline": a.hits, "variant": b.hits, "baselineOk": a.ok, "variantOk": b.ok, "baselineMs": ms(a), "variantMs": ms(b)})).collect();
    json!({"baseline": baseline, "variant": variant, "baselinePassed": passed(a), "variantPassed": passed(b), "cases": cases})
}
fn memory(clock: &Clock) -> Res<Value> {
    let db = Db::memory()?;
    db.exec("CREATE VIRTUAL TABLE sources USING fts5(id UNINDEXED, body)")?;
    for (id, body, _) in SOURCES { db.run("INSERT INTO sources VALUES(?,?)", &[json!(id), json!(body)])?; }
    let look = |limit: i64| -> Res<Vec<Row>> {
        SOURCES.into_iter().map(|(expected, source, q)| {
            let watch = clock.stopwatch();
            let words: Vec<String> = q.split(' ').map(|w| format!("\"{w}\"")).collect();
            let rows = db.all("SELECT id FROM sources WHERE sources MATCH ? ORDER BY bm25(sources),id LIMIT ?", &[json!(words.join(" OR ")), json!(limit)])?;
            let hits: Vec<String> = rows.iter().filter_map(|r| r["id"].as_str()).map(str::to_owned).collect();
            Ok(Row { case: q.into(), source: Some(source), expected: Some(expected), ok: hits.iter().any(|h| h == expected), hits, ms: Some(watch.ms()) })
        }).collect()
    };
    let (mut first, mut wide) = (Vec::new(), Vec::new());
    first.extend(look(1)?);
    wide.extend(look(3)?);
    Ok(compare("Top result", "Top three results", &first, &wide))
}
/// A drill of doing something once and only once, on a table in memory: no workflow, no outside write.
fn automation() -> Res<Value> {
    let exercise = |gated: bool| -> Res<Vec<Row>> {
        let db = Db::memory()?;
        db.exec("CREATE TABLE effects(id TEXT NOT NULL UNIQUE)")?;
        let count = || db.int("SELECT COUNT(*) AS n FROM effects", &[]);
        let run = |id: &str, approved: bool, interrupted: bool| -> Res<&str> {
            if id.is_empty() { return Ok("Invalid input: no effect"); }
            if gated && !approved { return Ok("Held for review"); }
            let (sql, id) = if gated { ("INSERT OR IGNORE INTO effects VALUES(?)", id.to_owned()) } else { ("INSERT INTO effects VALUES(?)", format!("{id}:{}", count()?)) };
            Ok(if db.run(sql, &[json!(id)]).is_err() { "Write rejected" } else if interrupted { "Interrupted after effect" } else { "Complete" })
        };
        let mut rows = Vec::new();
        for (case, id, approved, interrupted, ok) in [("Valid input", "a", true, false, true), ("Missing input", "", true, false, true), ("Unapproved input", "b", false, false, gated),
            ("Interrupted after simulated effect", "c", true, true, true), ("Retry same fixture", "c", true, false, true), ("Duplicate approval", "a", true, false, true)] {
            rows.push(Row { case: case.into(), hits: vec![run(id, approved, interrupted)?.into()], ok, ..Row::default() });
        }
        let n = count()?;
        rows.push(Row { case: "Unique effects".into(), hits: vec![format!("{n} writes total; expected 2")], ok: n == 2, ..Row::default() });
        Ok(rows)
    };
    Ok(compare("Naive retry", "Reviewed + idempotent retry", &exercise(false)?, &exercise(true)?))
}
/// Made-up distances in tiles, for the same shift over both layouts.
fn transit() -> Res<Value> {
    const PAIRS: [(&str, &str, i64); 5] = [("residential", "nexus", 5), ("botanical", "nexus", 6), ("hypernet", "nexus", 5), ("residential", "botanical", 4), ("botanical", "hypernet", 3)];
    const TRIPS: [(&str, &str); 6] = [("residential", "hypernet"), ("botanical", "hypernet"), ("botanical", "hypernet"), ("hypernet", "residential"), ("botanical", "nexus"), ("hypernet", "botanical")];
    let measure = |edges: &[(&'static str, &'static str, i64)]| -> Res<Vec<Row>> {
        let mut used: BTreeMap<&str, i64> = BTreeMap::new();
        let (mut rows, mut total) = (Vec::new(), 0);
        for (from, to) in TRIPS {
            let (mut queue, mut seen) = (vec![(0, vec![from])], Vec::new());
            let (cost, path) = loop {
                if queue.is_empty() { fail!("Unreachable research fixture."); }
                queue.sort_by_key(|q| q.0);
                let (cost, path) = queue.remove(0);
                let at = path[path.len() - 1];
                if seen.contains(&at) { continue; }
                seen.push(at);
                if at == to { break (cost, path); }
                for &(a, b, d) in edges { if a == at || b == at { queue.push((cost + d, [&path[..], &[if a == at { b } else { a }]].concat())); } }
            };
            for p in &path[1..path.len() - 1] { *used.entry(p).or_default() += 1; }
            total += cost;
            rows.push(Row { case: format!("{from} to {to}"), hits: vec![path.join(" → "), format!("{cost} tiles")], ok: true, ..Row::default() });
        }
        rows.push(Row { case: "Shift totals".into(), hits: vec![format!("{total} walking tiles"), format!("Peak intermediate footfall: {}", used.values().max().unwrap_or(&0))], ok: true, ..Row::default() });
        Ok(rows)
    };
    Ok(compare("Original concourse", "Garden shortcut", &measure(&PAIRS[..4])?, &measure(&PAIRS)?))
}
fn crew() -> Value {
    const FIXTURES: [(&str, &str, &str); 5] = [("link", "README contains a link to a removed guide", "links"), ("heading", "The guide skips an outline level", "structure"), ("owner", "A change has no designated reviewer", "ownership"),
        ("stale", "A cross-reference points to a renamed file", "links"), ("toc", "The index and outline disagree", "structure")];
    let review = |kinds: &[&str]| -> Vec<Row> {
        FIXTURES.iter().map(|(id, source, kind)| Row { case: (*id).into(), source: Some(source), expected: Some(kind), hits: kinds.iter().filter(|k| *k == kind).map(|k| (*k).into()).collect(), ok: kinds.contains(kind), ms: None }).collect()
    };
    let (a, b) = (review(&["links"]), review(&["links", "structure", "ownership"]));
    let mut result = compare("One reviewer: links", "Pair: links + structure + ownership", &a, &b);
    let missed = |r: &[Row]| format!("{} issues missed", r.len() - passed(r));
    if let Some(cases) = result["cases"].as_array_mut() { cases.push(json!({"label": "Review effort (scripted)", "baseline": ["5 criterion checks", missed(&a)], "variant": ["15 criterion checks across two roles", missed(&b)]})); }
    result
}

pub struct ColonyResearch<'a> { db: &'a Db, clock: Clock }
impl<'a> ColonyResearch<'a> {
    pub fn of(db: &'a Db, clock: Clock) -> Res<Self> {
        db.exec("CREATE TABLE IF NOT EXISTS colony_research (
      program TEXT PRIMARY KEY, report TEXT, kept TEXT, version INTEGER NOT NULL CHECK (version=1))")?;
        Ok(Self { db, clock })
    }
    pub fn overview(&self) -> Res<Value> {
        let rows = self.db.all("SELECT program,report,kept FROM colony_research WHERE version=?", &[json!(VERSION)])?;
        PROGRAMS.iter().map(|(id, title, artifact)| {
            let row = rows.iter().find(|r| r["program"] == *id);
            let saved = |k: &str| match row.and_then(|r| r[k].as_str()).filter(|s| !s.is_empty()) { Some(text) => js::read(text), None => Ok(Value::Null) };
            Ok(json!({"title": title, "artifact": artifact, "id": id, "report": saved("report")?, "kept": saved("kept")?}))
        }).collect()
    }
    /// `input` is `{id, action: run | adopt | discard | rollback, reportId}`. All but `run` name the
    /// result they are about, so a result that has changed since is never acted on.
    pub fn change(&self, input: &Value) -> Res<Value> {
        let Some(id) = PROGRAMS.iter().map(|p| p.0).find(|p| input["id"] == *p) else { fail!("Choose a research program.") };
        let now = self.overview()?;
        let program = [json!(id)];
        match input["action"].as_str() {
            Some("run") => {
                let result = match id { "memory" => memory(&self.clock)?, "automation" => automation()?, "transit" => transit()?, _ => crew() };
                let mut report = json!({"id": ids::uuid(), "version": VERSION});
                if let (Some(to), Value::Object(from)) = (report.as_object_mut(), result) { to.extend(from); }
                self.db.run("INSERT INTO colony_research(program,report,version) VALUES(?,?,?)
      ON CONFLICT(program) DO UPDATE SET report=excluded.report", &[json!(id), json!(js::stringify(&report)), json!(VERSION)])?;
            }
            Some(action @ ("adopt" | "discard" | "rollback")) => {
                let existing = now.as_array().into_iter().flatten().find(|r| r["id"] == id).map_or(&Value::Null, |r| &r[if action == "rollback" { "kept" } else { "report" }]);
                if !js::truthy(existing) || existing.get("id") != input.get("reportId") { fail!("The research result changed. Open the current result first."); }
                self.db.run(match action {
                    "rollback" => "UPDATE colony_research SET kept=NULL WHERE program=?",
                    "discard" => "UPDATE colony_research SET report=NULL WHERE program=?",
                    _ => "UPDATE colony_research SET kept=report WHERE program=?",
                }, &program)?;
            }
            _ => fail!("Choose a research action."),
        }
        self.overview()
    }
}
