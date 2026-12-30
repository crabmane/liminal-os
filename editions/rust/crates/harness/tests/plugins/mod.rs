//! Plugins against what the original answered, and what only this edition can be asked.
use super::*;
use liminal_harness::plugins::{self as P, Files};
use std::time::{Duration, Instant};

fn bytes(v: &Value) -> Vec<u8> { match v { Value::String(t) => t.as_bytes().to_vec(), v => unhex(s1(v, "hex").as_str()) } }
fn unhex(h: &str) -> Vec<u8> { h.as_bytes().chunks(2).map(|c| u8::from_str_radix(std::str::from_utf8(c).expect("hex"), 16).expect("hex")).collect() }
fn packed(v: &Value) -> Files { v.as_object().expect("a package").iter().map(|(n, b)| (n.clone(), bytes(b))).collect() }
fn install(h: &Harness, f: &Files) -> Res<Value> { h.install_plugin(f, &P::digest_of(f), "folder") }
fn tally() -> Files { P::catalog_package("text-tally").expect("in the catalog") }
/// The catalog's tool as another version, with a module and a limit of its own.
fn made(version: &str, module: &[u8], ms: u64) -> Files {
    let mut f = tally();
    let mut m: Value = serde_json::from_slice(&f[P::MANIFEST]).expect("a manifest");
    m["version"] = version.into();
    m["contributes"]["tools"][0]["timeoutMs"] = ms.into();
    f.insert(P::MANIFEST.into(), m.to_string().into_bytes());
    f.insert("tally.wasm".into(), module.to_vec());
    f
}

struct Shop(World);
impl Subject for Shop {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(World::open(x, How::default())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let named = |t: &str| t.replace(P::app_version(), "<app>");
        match self.answer(op, a) { Ok(v) => js::read(&named(&js::stringify(&v))), Err(e) => Err(liminal_base::Fail(named(&e.0))) }
    }
}
impl Shop {
    fn answer(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let (h, dir) = (&self.0.h, &self.0.dir);
        Ok(match op {
            "validate" => P::validate(&packed(&a[0]))?,
            "satisfies" => P::satisfies(s(a, 0), s(a, 1))?.into(),
            "contrast" => js::num(P::contrast(s(a, 0), s(a, 1))),
            "inspect" => P::inspect_wasm(&unhex(s(a, 0)))?.into(),
            "readPackage" => P::digest_of(&P::read_package(&dir.join(s(a, 0)))?).into(),
            "link" => { link(s(a, 0), &dir.join(s(a, 1)))?; Value::Null }
            "large" => { std::fs::write(dir.join(s(a, 0)), "x".repeat(a[1].as_u64().expect("size") as usize))?; Value::Null }
            "preview" => h.preview_plugin(&packed(&a[0]))?,
            "install" => { let f = packed(&a[0]); h.install_plugin(&f, a.get(1).and_then(Value::as_str).unwrap_or(&P::digest_of(&f)), a.get(2).and_then(Value::as_str).unwrap_or("folder"))? }
            "take" => { let f = P::catalog_package(s(a, 0))?; h.install_plugin(&f, &P::digest_of(&f), "catalog")? }
            "try" => h.try_plugin_tool(s(a, 0), s(a, 1), &s(a, 2).repeat(a.get(3).and_then(Value::as_u64).unwrap_or(1) as usize))?,
            "tries" => {
                let mut out = Vec::new();
                for t in a {
                    install(h, &made(&format!("1.0.{}", out.len()), &bytes(&t[1]), t[3].as_u64().unwrap_or(2000)))?;
                    let run = h.start_plugin_tool("text-tally", "tally", t[2].as_str().unwrap_or("hello"))?;
                    let end = loop { if let Some(e) = h.poll_plugin_tool(&run, Duration::from_millis(50))? { break e; } };
                    out.push(match end.text { Ok(text) => json!([t[0], text, end.bytes]), Err(why) => json!([t[0], end.outcome, why]) });
                }
                out.into()
            }
            "cut" => { use std::io::Write; std::fs::OpenOptions::new().append(true).open(dir.join("world/plugins").join(s(a, 0)))?.write_all(b"x")?; Value::Null }
            "held" => { h.hold_plugins(); Value::Null }
            "plugins" => match s(a, 0) {
                "catalog" => h.plugin_catalog().into(), "list" => h.plugins()?.into(), "info" => h.plugin(s(a, 1))?, "summary" => h.plugin_summary()?,
                "enable" => h.enable_plugin(s(a, 1), a[2] == true)?, "rollback" => h.rollback_plugin(s(a, 1), s(a, 2))?, "remove" => h.remove_plugin(s(a, 1))?,
                "professions" => h.professions()?.into(), "themes" => h.plugin_themes()?.into(), "setTheme" => json!(h.set_theme(a[1].as_str())?), "definitions" => h.plugin_definitions()?.into(),
                "cityBuildings" => h.plugin_buildings()?.into_iter().map(|(id, k)| { let mut v = Map::from_iter([("id".to_owned(), Value::from(id))]); v.extend(k.json().as_object().cloned().expect("a type")); Value::Object(v) }).collect(),
                f => panic!("no call plugins.{f}"),
            },
            _ => self.0.call(op, a)?,
        })
    }
}
#[test] fn plugins_answer_as_recorded() { assert_eq!(run::<Shop>(include_str!("../../../../cases/harness-plugins.json")), if cfg!(unix) { 10 } else { 9 }); }

fn world(name: &str) -> (PathBuf, Harness) {
    let dir = std::env::temp_dir().join(format!("liminal-plugins-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let h = Harness::open(&dir, Clock::system(), How::default()).expect("a world");
    (dir, h)
}
fn fixture(n: &str) -> Vec<u8> { std::fs::read(format!("{}/../../../../test/fixtures/plugins/{n}.wasm", env!("CARGO_MANIFEST_DIR"))).expect("a fixture") }

/// The catalog that is built in is the whole of `src/plugins`.
#[test]
fn the_catalog_is_what_the_original_ships() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../../src/plugins");
    let mut names: Vec<String> = std::fs::read_dir(&root).expect("the catalog").flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    names.sort();
    assert_eq!(names, P::CATALOG.iter().map(|c| c.0).collect::<Vec<_>>());
    for n in names { assert_eq!(P::read_package(&root.join(&n)).expect("a package"), P::catalog_package(&n).expect("built in"), "{n}"); }
}
#[test]
fn two_tools_run_at_once_and_turning_a_plugin_off_stops_them() {
    let (dir, h) = world("two");
    install(&h, &made("1.0.1", &fixture("spin"), 10_000)).expect("installed");
    let begin = || h.start_plugin_tool("text-tally", "tally", "x");
    let (a, b) = (begin().expect("one"), begin().expect("two"));
    assert_eq!(begin().err().expect("a third is refused").0, "2 plugin tools are already running. Try again when one finishes.");
    assert_eq!(h.plugin_summary().expect("summary")["running"], 2);
    // Another connection of this program to the same world counts the same, and stops them too.
    let other = Harness::open(&dir, Clock::system(), How { attach: true, ..How::default() }).expect("again");
    assert_eq!(other.plugin_summary().expect("summary")["running"], 2);
    let from = Instant::now();
    other.enable_plugin("text-tally", false).expect("off");
    for r in [&a, &b] { let e = loop { if let Some(e) = h.poll_plugin_tool(r, Duration::from_millis(20)).expect("poll") { break e; } }; assert_eq!((e.outcome, e.text), ("stopped", Err("Stopped.".into()))); }
    assert!(from.elapsed() < Duration::from_secs(3), "stopped long before its limit");
    drop((other, h));
    let _ = std::fs::remove_dir_all(dir);
}
/// The limit is one of the clock, for a `start` function too, which the interpreter cannot pause.
#[test]
fn the_time_limit_is_kept() {
    let (dir, h) = world("time");
    for (i, f) in ["spin", "startspin"].iter().enumerate() {
        install(&h, &made(&format!("1.1.{i}"), &fixture(f), 400)).expect("installed");
        let from = Instant::now();
        assert_eq!(h.try_plugin_tool("text-tally", "tally", "x").expect_err("too long").0, "The plugin did not finish within 400 ms and was stopped.");
        let took = from.elapsed();
        assert!(took >= Duration::from_millis(400) && took < Duration::from_secs(4), "{f}: {took:?}");
    }
    drop(h);
    let _ = std::fs::remove_dir_all(dir);
}
/// What a tool answered is kept while the database takes no writes, and stands in the log later.
#[test]
fn a_run_that_could_not_be_recorded_is_recorded_later() {
    let (dir, h) = world("kept");
    h.install_plugin(&tally(), &P::digest_of(&tally()), "catalog").expect("installed");
    h.events.db.exec("PRAGMA query_only=1").expect("closed for writing");
    assert_eq!(h.try_plugin_tool("text-tally", "tally", "a b").expect("it ran")["text"], "lines 1, words 2, bytes 3");
    h.events.db.exec("PRAGMA query_only=0").expect("open again");
    let runs = || h.events.list(0, 100, None).expect("events").iter().filter(|e| e.kind == "plugin.run").count();
    assert_eq!(runs(), 0);
    h.try_plugin_tool("text-tally", "tally", "c").expect("again");
    assert_eq!(runs(), 2);
    drop(h);
    let _ = std::fs::remove_dir_all(dir);
}
/// Stop All ends an agent's tool: its call says so, and the task waits in the queue.
#[test]
fn stop_all_ends_an_agents_tool() {
    let (dir, h) = world("stop");
    install(&h, &made("1.0.1", &fixture("spin"), 10_000)).expect("installed");
    let script = json!({ "kind": "scripted", "script": [{ "say": "Go.", "tool": { "name": "plugin__text-tally__tally", "arguments": { "input": "x" } } }, { "say": "Done." }] });
    let a = h.create_agent(&json!({ "name": "Ada", "provider": script })).expect("agent");
    let p = h.create_project(&json!({ "name": "Tides" })).expect("project");
    let t = h.create_task(&json!({ "projectId": p.id, "agentId": a.id, "title": "T", "goal": "G" })).expect("task");
    let r = Runner::new(&h);
    assert!(r.start().expect("the lock"));
    r.run_ready().expect("to the approval");
    h.decide(&h.approvals("pending").expect("list")[0].id, "approved").expect("approved");
    let stop = r.stopper();
    let from = Instant::now();
    std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(300)); stop.stop(); });
    r.run_ready().expect("stopped");
    assert!(from.elapsed() < Duration::from_secs(4), "{:?}", from.elapsed());
    let call = h.db().all("SELECT state, output FROM tool_calls", &[]).expect("calls");
    assert_eq!((call[0]["state"].as_str(), call[0]["output"].as_str()), (Some("error"), Some("Error: Stopped.")));
    assert_eq!(h.task(&t.id).expect("task").status, "queued");
    drop(r);
    drop(h);
    let _ = std::fs::remove_dir_all(dir);
}
