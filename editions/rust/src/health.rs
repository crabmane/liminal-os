//! Health, repairs and the diagnostic report. Readings are taken here, judged by `liminal_core::health`,
//! and a short history is kept in the profile. No history line or report line carries a path, a key, a
//! name or anything a person wrote. Counterpart of `src/desktop/health-api.js`.
use crate::panels::seal_reading;
use crate::session::Desk;
use liminal_base::{clock, fail, files, js, json, secrets, Db, Fail, Res, Value};
use liminal_core::leak_watch::{LeakWatch, Sample};
use liminal_core::telemetry::DiskSpace;
use liminal_core::{display, health, profiles, time_machine};
use liminal_harness::{automation, providers};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

const HISTORY: &str = "health.json";
const KEEP: usize = 200;
const LIMIT: u64 = 256 * 1024;
const BIG: u64 = 500 * 1024 * 1024;
const DAY: i64 = 86_400_000;
const RUN: &str = "health:run";
pub const REPAIRS: [(&str, &str, &str); 2] = [
    ("set-aside-settings", "Set aside damaged settings", "Rename each damaged settings file named by the check to <name>.damaged-<time>. It is kept, and the default choices then apply."),
    ("rebuild-search", "Rebuild memory search", "Rebuild the search index of this world’s memory from the saved memories. No memory is changed."),
];
/// The settings files this edition reads: name, in the profile (else in the world), the version it
/// writes, whether it may be set aside, and the most it holds. The Station Board starts a new seal itself.
const SETTINGS: [(&str, bool, Option<i64>, bool, u64); 10] = [
    (crate::safe_start::FILE, true, None, true, LIMIT),
    (display::FILE, true, None, true, LIMIT), (profiles::TASKS_FILE, true, None, true, LIMIT), (HISTORY, true, Some(1), true, LIMIT), (time_machine::RECORD, true, None, true, LIMIT), (time_machine::SETTINGS, true, Some(1), true, LIMIT),
    ("station.json", false, Some(1), true, LIMIT), ("seal.json", false, Some(1), false, 16 * 1024 * 1024), ("security.json", false, None, true, LIMIT), (crate::railway::FILE, false, Some(1), true, 1024 * 1024),
];

/// What this run knows: the last result of each world, and the app's own memory once a minute.
#[derive(Default)]
pub struct Health { last: HashMap<String, Value>, watch: LeakWatch, sampled: i64, finished: Option<Res<()>>, review: Option<String> }

fn parsed(file: &Path, limit: u64) -> Result<Option<Value>, ()> {
    match std::fs::symlink_metadata(file) {
        Err(e) if files::missing(&e) => return Ok(None),
        Ok(m) if m.is_file() && m.len() <= limit => {}
        _ => return Err(()),
    }
    files::read_text(file, limit).ok().flatten().and_then(|t| js::parse(&t)).filter(Value::is_object).map(Some).ok_or(())
}
fn place(d: &Desk, name: &str, profile: bool) -> PathBuf { if profile { d.root.join(name) } else { d.stores().folder.join(name) } }
fn settings(d: &Desk) -> Vec<Value> {
    SETTINGS.iter().map(|(name, profile, version, settable, limit)| {
        let state = match parsed(&place(d, name, *profile), *limit) { Ok(None) => "missing", Ok(Some(v)) if version.is_none_or(|x| v["version"] == x) => "ok", _ => "damaged" };
        json!({ "name": name, "state": state, "settable": settable })
    }).collect()
}
/// The history, oldest first. A damaged file is left alone: nothing is added to it until it is set aside.
fn history(d: &Desk) -> Res<Vec<Value>> {
    let bad = || Fail::new("The saved history is damaged and is left as it is. Set it aside to start a new one.");
    let Some(v) = parsed(&d.root.join(HISTORY), LIMIT).map_err(|()| bad())? else { return Ok(vec![]) };
    let sound = |e: &Value| e["at"].is_i64() && ["check", "repair", "crash", "start"].iter().any(|k| e["kind"] == *k) && ["id", "state", "line"].iter().all(|k| e[k].as_str().is_some_and(|t| t.chars().count() <= 300));
    match v["history"].as_array() { Some(l) if v["version"] == 1 && l.iter().all(sound) => Ok(l[l.len().saturating_sub(KEEP)..].to_vec()), _ => Err(bad()) }
}
fn note(d: &Desk, kind: &str, id: &str, state: &str, line: &str) {
    let Ok(mut all) = history(d) else { return };
    if d.look { return; }
    all.push(json!({ "at": d.clock.now(), "kind": kind, "id": id, "state": state, "line": line.chars().take(300).collect::<String>() }));
    let from = all.len().saturating_sub(KEEP);
    let _ = files::replace(&d.root.join(HISTORY), &(js::stringify(&json!({ "version": 1, "history": all[from..] })) + "\n")); // a full disk must not stop a check
}

fn databases(root: &Path, deep: bool) -> Res<Value> {
    let mut out = Vec::new();
    for dir in [root.to_owned(), root.join("harness")] {
        let mut names: Vec<PathBuf> = match std::fs::read_dir(&dir) { Ok(l) => l.filter_map(|e| Some(e.ok()?.path())).collect(), Err(e) if files::missing(&e) => continue, Err(e) => return Err(e.into()) };
        names.retain(|p| p.extension().is_some_and(|x| x == "db" || x == "sqlite"));
        names.sort();
        for file in names {
            let name = file.file_name().unwrap_or_default().to_string_lossy().into_owned();
            if !deep && std::fs::metadata(&file).is_ok_and(|m| m.len() > BIG) { out.push(json!({ "name": name, "skipped": "over 500 MB, so it is only checked with “Check everything”" })); continue; }
            // Only these two say the file is damaged. A lock or a permission means the check never ran.
            out.push(match Db::read_only(&file).and_then(|db| db.value("PRAGMA quick_check(1)", &[])) {
                Ok(v) => json!({ "name": name, "result": if v == "ok" { "ok" } else { "damaged" } }),
                Err(e) if e.0.contains("malformed") || e.0.contains("not a database") => json!({ "name": name, "result": "damaged" }),
                Err(_) => json!({ "name": name, "skipped": "could not be opened" }),
            });
        }
    }
    Ok(out.into())
}
fn on_path(name: &str) -> bool { let name = if cfg!(windows) { format!("{name}.exe") } else { name.into() }; std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.is_absolute() && d.join(&name).is_file())) }
fn schedules(d: &Desk, dispatch: bool) -> Res<Value> {
    let at = d.clock.now();
    let rows = d.harness().db().all("SELECT schedule, next_run_at FROM workflows WHERE enabled=1 AND schedule IS NOT NULL", &[])?;
    let mut late = 0;
    for r in &rows {
        let (Some(due), Some(x)) = (r["next_run_at"].as_i64(), r["schedule"].as_str().and_then(js::parse)) else { continue };
        if due <= at && automation::next_run(&x, due, &d.clock)?.is_some_and(|after| at - due > after - due) { late += 1; }
    }
    Ok(json!({ "enabled": rows.len(), "late": late, "dispatch": dispatch, "elsewhere": !d.working().is_some_and(|w| w.active), "safe": d.safe, "stopped": !dispatch }))
}
fn backup(d: &Desk) -> Value {
    match parsed(&d.root.join(time_machine::RECORD), LIMIT) {
        Ok(None) => json!({ "none": true }),
        Err(()) => json!({ "failed": "the backup record is damaged" }),
        Ok(Some(v)) => match v["last"]["at"].as_i64().or_else(|| clock::from_iso(v["last"]["at"].as_str()?)) { Some(at) => json!({ "at": at, "verified": v["last"]["verified"] == true }), None => json!({ "none": true }) },
    }
}
fn told(r: Res<Value>) -> Value { r.unwrap_or_else(|_| json!({ "failed": "it could not be read" })) }

/// Begins the checks. The databases and the programs are looked at on a thread of their own.
pub fn run(d: &mut Desk, deep: bool) -> Res<String> {
    d.may()?;
    let dispatch = !d.paused()?;
    let kinds: Vec<String> = d.harness().db().all("SELECT DISTINCT json_extract(provider,'$.kind') k FROM agents", &[])?.iter().filter_map(|r| r["k"].as_str().map(str::to_owned)).collect();
    let repos = d.harness().projects()?.iter().filter(|p| p.workspace.join(".git").is_dir()).count();
    let mut read = json!({
        "settings": settings(d), "catalogue": { "worlds": d.worlds().worlds().len() },
        "runner": if d.safe { json!({ "safe": true, "active": false }) } else { d.working().map_or_else(|| json!({ "failed": "the agents have not reported yet" }), |w| json!({ "active": w.active, "paused": !dispatch, "owner": w.owner })) },
        "worker-link": { "failed": "the link to worker machines has not been moved into the native edition yet" }, "schedules": told(schedules(d, dispatch)),
        "failures": told(d.harness().db().int("SELECT COUNT(*) AS n FROM tasks WHERE status='failed' AND COALESCE(finished_at, updated_at)>?", &[(d.clock.now() - DAY).into()]).map(|n| json!({ "count": n }))),
        "backup": backup(d), "record": seal_reading(d),
        "memory-growth": if d.health.sampled == 0 { json!({ "failed": "this program’s memory can only be read on Linux so far" }) } else { d.health.watch.verdict() },
    });
    let (root, profile, world) = (d.stores().folder.clone(), d.root.clone(), d.world().to_owned());
    d.errand(RUN, move || {
        read["disk"] = DiskSpace::measure(&profile).map_or_else(|| json!({ "failed": "the profile filesystem did not report free space" }), |v| json!({ "freeBytes": v.free }));
        read["databases"] = told(databases(&root, deep));
        read["tools"] = json!([{ "name": "git", "found": on_path("git"), "needed": repos > 0 }, { "name": "Ollama on this computer", "found": providers::installed(None).is_ok(), "needed": kinds.iter().any(|k| k == "ollama") }]);
        Ok(json!({ "world": world, "read": read }))
    })?;
    Ok("Checking…".into())
}
/// Notes that this run was started in safe mode.
pub fn started_safe(d: &Desk) { note(d, "start", "safe-mode", "attention", "Started in safe mode."); }
pub fn running(d: &Desk) -> bool { d.out(RUN) }
/// Takes in a result that has come, and one reading of the app's own memory a minute.
pub fn tend(d: &mut Desk) {
    let now = d.clock.now();
    if now - d.health.sampled >= 60_000 { if let Some(mb) = own_memory() { d.health.watch.add(Sample { at: now, app_mb: mb, processes: Some(1), open_handles: None }); d.health.sampled = now; } }
    let Some(r) = d.back(RUN) else { return };
    d.health.finished = Some(r.map(|v| {
        let x = health::examine(&v["read"], now);
        let count = |s: &str| x["checks"].as_array().map_or(0, |l| l.iter().filter(|c| c["state"] == s).count());
        note(d, "check", "all", x["overall"].as_str().unwrap_or(""), &format!("{} checks: {} good, {} need attention, {} bad, {} not checked.", health::LABELS.len(), count("good"), count("attention"), count("bad"), count("not-checked")));
        d.health.last.insert(v["world"].as_str().unwrap_or("").into(), x);
    }));
}
fn own_memory() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/self/status").ok()?;
    text.lines().find_map(|l| l.strip_prefix("VmRSS:"))?.trim().strip_suffix("kB")?.trim().parse::<f64>().ok().map(|kb| kb / 1024.0)
}
/// Whether the checks that were asked for have ended, once.
pub fn finished(d: &mut Desk) -> Option<Res<()>> { d.health.finished.take() }
/// `{last, history (newest first), historyDamaged}` for the open world.
pub fn state(d: &Desk) -> Value {
    let past = history(d);
    json!({ "last": d.health.last.get(d.world()), "historyDamaged": past.is_err(), "history": past.unwrap_or_default().into_iter().rev().take(20).collect::<Vec<_>>() })
}
fn mend(d: &mut Desk, id: &str) -> Res<String> {
    match id {
        "set-aside-settings" => {
            let bad: Vec<(&str, PathBuf)> = settings(d).iter().zip(SETTINGS).filter(|(s, x)| s["state"] == "damaged" && x.3).map(|(_, x)| (x.0, place(d, x.0, x.1))).collect();
            if bad.is_empty() { fail!("No damaged settings file was found."); }
            let stamp = clock::iso(d.clock.now()).replace([':', '.'], "-");
            for (name, file) in &bad {
                let aside = file.with_file_name(format!("{name}.damaged-{stamp}"));
                if std::fs::symlink_metadata(&aside).is_ok() { fail!("A file was set aside this very moment. Try again."); }
                std::fs::rename(file, aside)?;
            }
            Ok(format!("Set aside: {}.", bad.iter().map(|x| x.0).collect::<Vec<_>>().join(", ")))
        }
        "rebuild-search" => { d.harness().db().run("INSERT INTO memory_fts(memory_fts) VALUES('rebuild')", &[])?; Ok("The memory search index was rebuilt.".into()) }
        _ => fail!("Unknown repair."),
    }
}
/// Does one repair the owner confirmed, notes how it went and checks again.
pub fn repair(d: &mut Desk, id: &str) -> Res<String> {
    d.may()?;
    let done = mend(d, id);
    match &done { Ok(line) => note(d, "repair", id, "good", line), Err(_) if REPAIRS.iter().any(|r| r.0 == id) => note(d, "repair", id, "bad", "The repair did not finish."), Err(_) => {} }
    if done.is_ok() && !running(d) { run(d, false)?; }
    done
}

/// The report as Markdown. Only counts and choices go in; the hidden words are replaced as a last guard.
pub fn report(d: &mut Desk) -> Res<String> {
    let v = state(d);
    let list = |rows: &[(&str, String)]| rows.iter().map(|(k, v)| format!("- {k}: {v}")).collect::<Vec<_>>();
    let db = d.harness().db();
    let tasks: serde_json::Map<String, Value> = db.all("SELECT status, COUNT(*) AS n FROM tasks GROUP BY status", &[])?.into_iter().filter_map(|r| Some((r["status"].as_str()?.to_owned(), r["n"].clone()))).collect();
    let n = |t: &str| db.int(&format!("SELECT COUNT(*) AS n FROM {t}"), &[]).map_or("not reported".into(), |n| n.to_string());
    let mut l = vec!["# LIMINAL OS diagnostic report".to_owned(), String::new()];
    l.extend(list(&[("App", env!("CARGO_PKG_VERSION").into()), ("Edition", "native".into()), ("Platform", std::env::consts::OS.into()), ("Architecture", std::env::consts::ARCH.into()), ("Cores", std::thread::available_parallelism().map_or("not reported".into(), |n| n.to_string()))]));
    l.extend([String::new(), "## Settings".into()]);
    l.extend(list(&[("display", js::stringify(&display::load(&d.root))), ("agent tasks at once", profiles::load_tasks(&d.root).tasks.to_string()), ("safe mode", d.safe.to_string())]));
    l.extend([String::new(), "## Counts in this world".into()]);
    l.extend(list(&[("agents", n("agents")), ("tasks by state", js::stringify(&tasks.into())), ("projects", n("projects")), ("workflows", n("workflows"))]));
    l.extend([String::new(), "## Last health result".into()]);
    let word = |v: &Value, k: &str| js::string(v.get(k));
    match &v["last"] {
        Value::Null => l.push("Not checked yet.".into()),
        x => { l.push(format!("Overall: {}", word(x, "overall"))); l.extend(x["checks"].as_array().into_iter().flatten().map(|c| format!("- {}: {}. {}", word(c, "label"), word(c, "state"), word(c, "line")))); }
    }
    l.extend([String::new(), "## History".into()]);
    let past = v["history"].as_array().cloned().unwrap_or_default();
    if past.is_empty() { l.push("Nothing recorded.".into()); }
    l.extend(past.iter().rev().map(|e| format!("- {} {} {} {}: {}", clock::iso(e["at"].as_i64().unwrap_or(0)), word(e, "kind"), word(e, "id"), word(e, "state"), word(e, "line"))));
    let mut text = secrets::redact(&(l.join("\n") + "\n"));
    let env = |k: &str| std::env::var(k).unwrap_or_default();
    for (secret, instead) in [(d.root.to_string_lossy().into_owned(), "<profile folder>"), (env("HOME"), "<home folder>"), (env("USERPROFILE"), "<home folder>"), (env("HOSTNAME"), "<computer>"), (env("COMPUTERNAME"), "<computer>")] { if secret.len() > 2 { text = text.replace(&secret, instead); } }
    Ok(text)
}
/// A reviewed report is an in-process capability bound to the current profile and world.
/// It is not serialized, and the panel discards it when left or after a save attempt.
pub struct ReportPreview { root: PathBuf, world: String, stamp: u64, nonce: String, text: String }
impl ReportPreview {
    pub fn text(&self) -> &str { &self.text }
    pub fn current(&self, d: &Desk) -> bool {
        self.root == d.root && self.world == d.world() && self.stamp == d.stamp && d.health.review.as_deref() == Some(self.nonce.as_str()) && !d.look
    }
}
pub fn preview_report(d: &mut Desk) -> Res<ReportPreview> {
    d.may()?;
    d.health.review = None;
    let text = report(d)?;
    let nonce = liminal_base::ids::uuid();
    d.health.review = Some(nonce.clone());
    Ok(ReportPreview { root: d.root.clone(), world: d.world().into(), stamp: d.stamp, nonce, text })
}
pub fn save_report(d: &mut Desk, path: &str, reviewed: Option<ReportPreview>) -> Res<String> {
    d.may()?;
    let current = reviewed.as_ref().is_some_and(|p| p.current(d));
    d.health.review = None;
    let Some(reviewed) = reviewed else { fail!("Preview the report first."); };
    if !current { fail!("The report changed. Preview it again before saving."); }
    let fresh = report(d)?;
    if fresh != reviewed.text { fail!("The report changed. Preview it again before saving."); }
    crate::panels::save_new(path, &reviewed.text, "write the report")?;
    Ok("Diagnostic report saved.".into())
}

#[cfg(test)]
mod preview_tests {
    use super::*;
    #[test]
    fn report_requires_review_and_saves_only_exact_reviewed_bytes() {
        let mut d = Desk::throwaway(liminal_base::Clock::system()).unwrap();
        let path = d.root.join("diagnostic-review.md");
        let name = path.to_str().unwrap().to_owned();
        assert!(save_report(&mut d, &name, None).is_err());
        assert!(!path.exists());
        let p = preview_report(&mut d).unwrap();
        let expected = p.text().to_owned();
        assert!(!path.exists());
        assert!(expected.starts_with("# LIMINAL OS diagnostic report"));
        save_report(&mut d, &name, Some(p)).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), expected);
        let p = preview_report(&mut d).unwrap();
        assert!(save_report(&mut d, &name, Some(p)).is_err(), "never overwrite");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), expected);
    }
    #[test]
    fn changed_scope_and_changed_report_are_refused_before_writing() {
        let mut d = Desk::throwaway(liminal_base::Clock::system()).unwrap();
        let path = d.root.join("diagnostic-stale.md");
        let name = path.to_str().unwrap().to_owned();
        let p = preview_report(&mut d).unwrap();
        d.touched();
        assert!(save_report(&mut d, &name, Some(p)).is_err());
        let p = preview_report(&mut d).unwrap();
        d.safe = !d.safe;
        assert!(save_report(&mut d, &name, Some(p)).is_err(), "check fresh bytes even without a stamp change");
        let old = preview_report(&mut d).unwrap();
        let _new = preview_report(&mut d).unwrap();
        assert!(save_report(&mut d, &name, Some(old)).is_err(), "a newer preview supersedes the earlier one");
        let p = preview_report(&mut d).unwrap();
        let mut other = Desk::throwaway(liminal_base::Clock::system()).unwrap();
        assert!(save_report(&mut other, &name, Some(p)).is_err(), "another profile cannot reuse a preview");
        assert!(!path.exists());
    }
}
