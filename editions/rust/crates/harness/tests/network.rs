//! What the runtime sends to a model and how it reads the answer, against what the original sent to
//! the same stand-in. No test here reaches anything but this computer.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Fail, Res, Value};
use liminal_harness::net_log::{self, NetLog};
use liminal_harness::providers::{self, Keys, Request, Stop};
use std::sync::{Arc, Mutex};
use std::time::Duration;
mod stand_in;
use stand_in::StandIn;

struct Asker { at: StandIn, log: Arc<Mutex<Vec<Value>>> }
/// The codes of the log that both editions name alike; any other is one of the program's own.
fn named(code: &Value) -> Value { match code.as_str() { Some(c) if c.starts_with("HTTP_") || c == "ERROR" || c == "ECONNREFUSED" => c.into(), None => Value::Null, _ => "OTHER".into() } }
fn keys(v: &Value) -> Keys { Keys::Given(Arc::new(v["env"].as_object().cloned().unwrap_or_default())) }
impl Asker {
    fn ask(&self, health: bool, config: &Value, request: &Value, answers: &Value) -> Value {
        let (config, q) = (self.at.put(config), self.at.put(request));
        self.at.give(self.at.put(answers).as_array().expect("answers"));
        self.log.lock().expect("log").clear();
        let stop = Stop::default();
        let said = if health {
            let (ok, _, message) = providers::health(&config, &keys(&q), q["timeoutMs"].as_i64()).expect("a setting");
            json!({ "ok": ok, "ms": 0, "message": message })
        } else {
            let config = providers::validate(&config).expect("a setting");
            if let Some(ms) = q["stopAfter"].as_u64() { let s = stop.clone(); std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(ms)); s.stop(); }); }
            let r = Request { config: &config, messages: q["messages"].as_array().expect("messages"), tools: q["tools"].as_array().expect("tools"), stop: &stop, timeout_ms: q["timeoutMs"].as_i64().unwrap_or(5000), max_output_tokens: q["maxOutputTokens"].as_i64(), keys: &keys(&q) };
            match providers::chat(&r) {
                Ok(r) => json!({ "text": r.text, "toolCalls": r.calls.iter().map(|c| json!({ "id": c.id, "name": c.name, "arguments": c.arguments })).collect::<Vec<_>>(), "model": r.model, "usage": { "input": r.usage.input, "output": r.usage.output, "estimated": r.usage.estimated }, "truncated": r.truncated }),
                Err(e) => json!({ "error": e.text, "unreachable": e.unreachable, "aborted": e.aborted }),
            }
        };
        let log: Vec<Value> = self.log.lock().expect("log").iter().map(|e| json!([net_log::target(e["to"].as_str().expect("an address")), e["why"], e["by"], e["result"], named(&e["code"]), e["bytesIn"]])).collect();
        self.at.take(&json!({ "said": said, "asked": self.at.asked(), "log": log }))
    }
}
impl Subject for Asker {
    fn open(_: &Stage) -> Res<Self> {
        let log = Arc::<Mutex<Vec<Value>>>::default();
        let kept = log.clone();
        net_log::to(Some(Arc::new(move |e| kept.lock().expect("log").push(e.clone()))));
        Ok(Self { at: StandIn::listen()?, log })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let local = json!({ "kind": "ollama", "model": "tide:1b", "endpoint": "http://@here" });
        Ok(match op {
            "ask" => self.ask(false, &a[0], &a[1], &a[2]),
            "health" => self.ask(true, &a[0], &a[2], &a[1]),
            "room" => {
                let mut q = json!({ "messages": [{ "role": "user", "content": "x".repeat(a[0].as_u64().expect("size") as usize) }], "tools": a.get(1).cloned().unwrap_or_else(|| json!([])) });
                if let Some(n) = a.get(2) { q["maxOutputTokens"] = n.clone(); }
                let r = self.ask(false, &local, &q, &json!([{ "raw": "HTTP/1.1 200 OK\r\n\r\n{\"message\":{}}" }]));
                js::parse(r["asked"][0][3].as_str().expect("a body")).expect("JSON")["options"].clone()
            }
            "huge" => {
                let n = a[1].as_u64().expect("size") as usize;
                let body = format!("{{\"message\":{{\"content\":\"{}\"}}}}", "x".repeat(n - 26));
                let raw = match a[0].as_str() { Some("length") => format!("content-length: {n}\r\n\r\n{body}"), Some("chunks") => format!("transfer-encoding: chunked\r\n\r\n{n:x}\r\n{body}\r\n0\r\n\r\n"), _ => format!("\r\n{body}") };
                let r = self.ask(false, &local, &json!({ "messages": [], "tools": [] }), &json!([{ "raw": format!("HTTP/1.1 200 OK\r\n{raw}") }]));
                match r["said"]["error"].as_str() { Some(e) => e.into(), None => r["said"]["text"].as_str().map(str::len).into() }
            }
            _ => return Err(Fail(format!("no call {op}"))),
        })
    }
}
#[test] fn models_are_asked_as_recorded() { assert_eq!(run::<Asker>(include_str!("../../../cases/harness-providers.json")), 7); }

struct Kept { dir: std::path::PathBuf, log: NetLog }
impl Subject for Kept {
    fn open(x: &Stage) -> Res<Self> { let dir = x.dir.join("profile"); Ok(Self { log: NetLog::open(&dir, x.clock.clone()), dir }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let name = || self.dir.join(a[0].as_str().expect("a name"));
        Ok(match op {
            "target" => a.iter().map(|x| net_log::target(x.as_str().expect("text"))).collect(),
            "record" => self.log.record(&a[0]),
            "many" => {
                for i in 0..a[1].as_i64().expect("count") { let mut e = a[0].clone(); e["ms"] = i.into(); self.log.record(&e); }
                let all = self.log.all();
                json!([all.len(), all[0]["ms"], all[all.len() - 1]["ms"]])
            }
            "grow" => { std::fs::create_dir_all(&self.dir)?; let line = a[1].as_str().expect("a line").to_owned() + "\n"; std::fs::write(name(), line.repeat((net_log::MAX_FILE as f64 * a.get(2).and_then(Value::as_f64).unwrap_or(1.0)) as usize / line.len()))?; Value::Null }
            "folder" => { std::fs::create_dir_all(name())?; Value::Null }
            "sizes" => { let mut l: Vec<(String, u64)> = std::fs::read_dir(&self.dir)?.flatten().map(|e| (e.file_name().to_string_lossy().into_owned(), e.metadata().map_or(0, |m| m.len()))).collect(); l.sort(); json!(l) }
            "recent" => self.log.recent(a.first().and_then(Value::as_u64).unwrap_or(50) as usize).into(),
            "all" => self.log.all().into(),
            "totals" => self.log.totals().into(),
            "problems" => self.log.problems().into(),
            "status" => self.log.status(),
            "clear" => { self.log.clear()?; Value::Null }
            "setFile" => { self.log.set_file(a[0] == true)?; Value::Null }
            _ => return Err(Fail(format!("no call {op}"))),
        })
    }
}
#[test] fn the_connection_log_keeps_what_is_recorded() { assert_eq!(run::<Kept>(include_str!("../../../cases/harness-net-log.json")), 7); }
