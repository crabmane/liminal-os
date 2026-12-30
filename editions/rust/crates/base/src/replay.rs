//! Replays cases recorded from the original JavaScript (scripts/rust-cases.mjs) against the port.
//! A case is a list of steps; every step's result, or the exact words of its refusal, must match.
use crate::{ids, js, Clock, Map, Res, Value};
use std::path::{Path, PathBuf};

pub struct Stage { pub dir: PathBuf, pub clock: Clock }
/// The port of one store: opens it on a folder and answers the recorded calls.
pub trait Subject: Sized {
    fn open(stage: &Stage) -> Res<Self>;
    fn call(&mut self, op: &str, args: &[Value]) -> Res<Value>;
}

/// Answers `{"$": "name"}` and `{"$": "name.field"}` with a saved result.
fn fill(v: &Value, saved: &Map<String, Value>) -> Value {
    match v {
        Value::Object(m) if m.len() == 1 && m.contains_key("$") => {
            let mut at = Value::Object(saved.clone());
            for part in m["$"].as_str().unwrap_or("").split('.') {
                at = part.parse::<usize>().ok().and_then(|i| at.get(i)).or_else(|| at.get(part)).cloned().unwrap_or(Value::Null);
            }
            at
        }
        Value::Object(m) => Value::Object(m.iter().map(|(k, v)| (k.clone(), fill(v, saved))).collect()),
        Value::Array(a) => Value::Array(a.iter().map(|v| fill(v, saved)).collect()),
        v => v.clone(),
    }
}
/// The folder of the case, as text: every file with its content, folders with a trailing slash.
fn listing(root: &Path) -> Res<Value> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<(String, Value)>) -> Res<()> {
        for e in std::fs::read_dir(dir)? {
            let p = e?.path();
            let name = p.strip_prefix(root).expect("inside").to_string_lossy().replace('\\', "/");
            if name.contains(".db") { continue; }
            if p.is_dir() { out.push((name + "/", Value::Null)); walk(root, &p, out)?; }
            else { out.push((name, Value::from(String::from_utf8_lossy(&std::fs::read(&p)?).into_owned()))); }
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(root, root, &mut out)?;
    out.sort_by(|a, b| js::cmp(&a.0, &b.0));
    Ok(Value::Object(out.into_iter().collect()))
}

/// Returns the total number of recorded cases including platform-specific entries.
/// Panics with the first difference in a case applicable to this host.
pub fn run<S: Subject>(recorded: &str) -> usize {
    // Not serde_json: it may read the last digit of a decimal differently than it was written.
    let suite = js::parse(recorded).expect("recorded cases");
    let cases = suite["cases"].as_array().expect("cases");
    for case in cases {
        let name = case["name"].as_str().unwrap_or("?");
        // What the system itself answers differs there, for the original as well.
        if case["only"] == "unix" && !cfg!(unix) || case["only"] == "linux" && !cfg!(target_os = "linux") { continue; }
        // Some Linux recordings deliberately create both Z.txt and z.txt. On Mac CI only
        // those suites use the case-sensitive replay volume, leaving other tests on the host disk.
        let root = if cfg!(target_os = "macos") && matches!(suite["source"].as_str(),
            Some("scripts/rust-cases/secret-scan.mjs" | "scripts/rust-cases/harness-comms.mjs" | "scripts/rust-cases/harness-site-files.mjs")) {
            std::env::var_os("LIMINAL_REPLAY_DIR").map(PathBuf::from).unwrap_or_else(std::env::temp_dir)
        } else { std::env::temp_dir() };
        let dir = root.join(format!("liminal-replay-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("temp folder");
        let stage = Stage { dir: crate::files::real(&dir).expect("temp folder"), clock: Clock::fixed(case["now"].as_i64().unwrap_or(0)) };
        ids::counted();
        let mut saved = Map::new();
        let mut subject = Some(S::open(&stage).unwrap_or_else(|e| panic!("{name}: open failed: {e}")));
        for (i, step) in case["steps"].as_array().expect("steps").iter().enumerate() {
            let op = step["op"].as_str().expect("op");
            let args: Vec<Value> = step["args"].as_array().map(|a| a.iter().map(|v| fill(v, &saved)).collect()).unwrap_or_default();
            let text = |i: usize| args[i].as_str().expect("text argument");
            let got: Res<Value> = match op {
                "@clock" => { stage.clock.set(args[0].as_i64().expect("time")); Ok(Value::Null) }
                "@reopen" => { subject = None; S::open(&stage).map(|s| { subject = Some(s); Value::Null }) }
                "@files" => listing(&stage.dir),
                "@db" => crate::Db::read_only(&stage.dir.join(text(0))).and_then(|d| d.dump()),
                "@sql" => crate::Db::open(&stage.dir.join(text(0))).and_then(|d| d.exec(text(1))).map(|()| Value::Null),
                "@write" => { let f = stage.dir.join(text(0)); std::fs::create_dir_all(f.parent().expect("folder")).and_then(|()| std::fs::write(f, text(1))).map(|()| Value::Null).map_err(Into::into) }
                "@remove" => { let f = stage.dir.join(text(0)); if f.is_dir() { std::fs::remove_dir_all(f) } else { std::fs::remove_file(f) }.map(|()| Value::Null).map_err(Into::into) }
                "@move" => std::fs::rename(stage.dir.join(text(0)), stage.dir.join(text(1))).map(|()| Value::Null).map_err(Into::into),
                op => subject.as_mut().expect("open").call(op, &args),
            };
            let at = format!("{name}, step {} ({op})", i + 1);
            match (step.get("error"), got) {
                (Some(want), Err(e)) => assert_eq!(e.0, want.as_str().unwrap_or(""), "{at}: other words"),
                (Some(want), Ok(v)) => panic!("{at}: accepted what the original refuses ({want}): {v}"),
                (None, Err(e)) => panic!("{at}: refused what the original accepts: {e}"),
                (None, Ok(v)) => {
                    // Compared as text: field order is part of what is stored and shown.
                    let want = js::pretty(&step["want"], 1);
                    let got = js::pretty(&v, 1).replace(&js::quote(&stage.dir.to_string_lossy()).trim_matches('"').to_owned(), "<profile>");
                    if want != got {
                        let line = want.lines().zip(got.lines()).position(|(a, b)| a != b).unwrap_or(want.lines().count().min(got.lines().count()));
                        // A long line is cut to the place where the two part.
                        let (a, b): (Vec<char>, Vec<char>) = (want.lines().nth(line).unwrap_or("").chars().collect(), got.lines().nth(line).unwrap_or("").chars().collect());
                        let part = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
                        let near = |t: &str| t.lines().enumerate().skip(line.saturating_sub(3)).take(8).map(|(i, l)| if l.chars().count() <= 400 { l.to_owned() } else { l.chars().skip(if i == line { part.saturating_sub(120) } else { 0 }).take(300).collect() }).collect::<Vec<_>>().join("\n");
                        panic!("{at}: different at line {line}\n--- original\n{}\n--- port\n{}", near(&want), near(&got));
                    }
                    if let Some(k) = step["save"].as_str() { saved.insert(k.into(), v); }
                }
            }
        }
        drop(subject);
        ids::random();
        std::fs::remove_dir_all(&stage.dir).ok();
    }
    cases.len()
}
