//! The secret scan, the connection log and the Security Center against what the original answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Clock, Db, Res, Value};
use liminal_core::net_log::{self, NetLog};
use liminal_core::secret_scan::{scan, scan_text, Limits, Scan};
use liminal_core::security_center::{security_view, Signs};
use std::path::PathBuf;

fn text(a: &[Value], i: usize) -> &str { a[i].as_str().expect("text argument") }
#[cfg(unix)]
mod workspace {
    use super::*;
    struct Work(PathBuf);
    impl Subject for Work {
        fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
        fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
            let at = |i: usize| self.0.join(text(a, i));
            Ok(match op {
                "text" => Scan { found: scan_text(text(a, 0)).into_iter().map(|f| (String::new(), f)).collect(), ..Scan::default() }.json()["found"].as_array().expect("found").iter().map(|f| json!({"line": f["line"], "kind": f["kind"], "hint": f["hint"]})).collect(),
                "scan" => {
                    let (usual, given) = (Limits::default(), a.get(1).unwrap_or(&Value::Null));
                    scan(&at(0), Limits { files: given["limitFiles"].as_u64().map_or(usual.files, |n| n as usize), bytes: given["limitBytes"].as_u64().unwrap_or(usual.bytes) })?.json()
                }
                "count" => { let s = scan(&at(0), Limits::default())?.json(); let f = s["found"].as_array().expect("found"); json!({"scanned": s["scanned"], "unread": s["unread"], "cut": s["cut"], "found": f.len(), "last": f.last()}) }
                "link" => { std::os::unix::fs::symlink(at(0), at(1))?; Value::Null }
                "large" => { std::fs::write(at(0), text(a, 1).repeat(a[2].as_u64().expect("times") as usize) + text(a, 3))?; Value::Null }
                _ => panic!("no call {op}"),
            })
        }
    }
    #[test] fn secrets_are_found_as_recorded() { assert_eq!(run::<Work>(include_str!("../../../cases/secret-scan.json")), 3); }
    #[test]
    fn a_folder_that_is_not_there_is_told() {
        let gone = std::env::temp_dir().join("liminal-no-such-folder");
        assert_eq!(scan(&gone.join("x/y"), Limits::default()), scan(&gone, Limits::default()), "the first part that is missing is named");
        assert_eq!(scan(&gone, Limits::default()).expect_err("gone").0, format!("ENOENT: no such file or directory, lstat '{}'", gone.display()));
    }
}
struct Log(PathBuf, NetLog);
impl Subject for Log {
    fn open(x: &Stage) -> Res<Self> { let dir = x.dir.join("logs"); Ok(Self(dir.clone(), NetLog::open(&dir, x.clock.clone()))) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let log = &mut self.1;
        let ends = |l: Vec<Value>| json!([l.len(), l.first(), l.last()]);
        Ok(match op {
            "target" => net_log::target(&a[0]).into(),
            "words" => json!([net_log::WHY, net_log::BY]),
            "outcome" => json!(net_log::outcome(a[0].as_u64().map(|s| s as u16))),
            "many" => { for i in 0..a[0].as_i64().expect("times") { let mut e = a[1].clone(); e["ms"] = i.into(); log.record(&e); } log.status() }
            "fill" => { std::fs::write(self.0.join(text(a, 0)), format!("{}\n", text(a, 1)).repeat(a[2].as_u64().expect("times") as usize))?; Value::Null }
            "sizes" => { let mut l: Vec<(String, u64)> = std::fs::read_dir(&self.0)?.map(|e| { let e = e?; Ok((e.file_name().to_string_lossy().into_owned(), e.metadata()?.len())) }).collect::<Res<_>>()?; l.sort(); json!(l) }
            "ends" => ends(log.all()),
            "problemsCount" => ends(log.problems()),
            "record" => log.record(&a[0]),
            "recent" => log.recent(a.first().map_or(50, |n| n.as_u64().expect("count") as usize)).into(),
            "problems" => log.problems().into(),
            "totals" => a.first().map_or_else(|| log.totals(), |s| log.totals_over(s.as_i64().expect("span"))).into(),
            "clear" => { log.clear()?; Value::Null }
            "setFile" => { log.set_file(a[0] == true)?; Value::Null }
            "status" => log.status(),
            _ => panic!("no call {op}"),
        })
    }
}
struct Center(Db, NetLog, Clock);
impl Subject for Center {
    fn open(x: &Stage) -> Res<Self> {
        let db = Db::open(&x.dir.join("harness.db"))?;
        db.exec("CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY, name TEXT); CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, type TEXT NOT NULL, agent_id TEXT, data TEXT NOT NULL)")?;
        Ok(Self(db, NetLog::open(&x.dir, x.clock.clone()), x.clock.clone()))
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        if op == "sent" { return Ok(self.1.record(&a[0])); }
        let some = |k: &str| Some(&a[1][k]).filter(|v| !v.is_null());
        let list = |v: &'_ Value| v.as_array().cloned().unwrap_or_default();
        let (plugins, dismissed) = (list(&a[0]["plugins"]), list(&a[1]["dismissed"]));
        let signs = Signs { plugins: &plugins, seal: some("seal"), scan: some("scan"), log: some("log").map(|_| &self.1), dismissed: &dismissed };
        security_view(&a[0], &self.0, &signs, self.2.now())
    }
}
#[test] fn connections_are_written_as_recorded() { assert_eq!(run::<Log>(include_str!("../../../cases/net-log.json")), if cfg!(unix) { 9 } else { 8 }); }
#[test] fn the_security_center_answers_as_recorded() { assert_eq!(run::<Center>(include_str!("../../../cases/security-center.json")), 5); }
