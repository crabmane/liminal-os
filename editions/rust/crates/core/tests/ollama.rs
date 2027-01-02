//! The models of Ollama, the weather's one request, and a message to the crew through both halves, against what
//! the original JavaScript answered. Nothing but a stand-in on this computer is reached.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Clock, Fail, Res, Value};
use liminal_core::{colony::Colony, crew_chat::Desk, model_fit::layout_of, weather::Station};
use liminal_harness::{net_log, ollama::Ollama, providers::Stop, weather};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
#[path = "../../harness/tests/stand_in/mod.rs"]
#[allow(dead_code)] // the harness's own tests use the rest
mod stand_in;
use stand_in::StandIn;

fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn list(v: Vec<Value>) -> Value { v.into() }
fn grow(v: &Value) -> Value {
    match v {
        Value::Array(l) => l.iter().map(grow).collect(),
        Value::Object(m) if m.contains_key("times") => std::iter::repeat_n(m["of"].clone(), m["times"].as_u64().expect("times") as usize).collect(),
        Value::Object(m) => Value::Object(m.iter().map(|(k, x)| (k.clone(), grow(x))).collect()),
        v => v.clone(),
    }
}
/// What is installed unless a case says otherwise.
fn tags() -> Value { json!({ "models": [{ "name": "tide:1b", "model": "tide:1b", "size": 1_073_741_824, "digest": "a".repeat(64), "details": { "format": "gguf", "parameter_size": "1.2B", "quantization_level": "Q4_K_M" } }] }) }
fn told(r: Res<Value>) -> Value { r.unwrap_or_else(|e| json!({ "error": e.0 })) }
fn ask(o: &Ollama<'_>, f: &str, x: &Value, stop: &Stop) -> Res<Value> {
    let model = text(&x["model"]);
    match f {
        "models" => o.models(stop).map(list), "catalog" => o.catalog(layout_of, stop).map(list), "loaded" => o.loaded(stop).map(list), "speed" => o.speed(model, stop),
        "propose" => o.propose(model, &x["missing"], &x["guides"], stop),
        "converse" => o.converse(model, text(&x["system"]), x["messages"].as_array().expect("messages"), stop),
        _ => panic!("no {f}"),
    }
}
struct Wire { dir: PathBuf, clock: Clock, colony: Colony, at: StandIn, log: Arc<Mutex<Vec<Value>>> }
impl Wire {
    fn heard(&self, answers: &[Value], how: &Value, act: impl FnOnce(u16, &Stop) -> Res<Value>) -> Value {
        self.at.give(answers);
        self.log.lock().expect("log").clear();
        let (to, stop) = (if how["dead"] == true { &self.at.dead } else { &self.at.here }, Stop::default());
        if how["stopped"] == true { stop.stop(); }
        if let Some(ms) = how["stopAfter"].as_u64() { let s = stop.clone(); std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(ms)); s.stop(); }); }
        let got = told(act(to.rsplit_once(':').expect("a port").1.parse().expect("a port"), &stop));
        let log = std::mem::take(&mut *self.log.lock().expect("log"));
        json!({ "got": got, "asked": self.at.asked(), "log": if how["begun"] == true { Value::Null } else { log.into() } })
    }
}
impl Subject for Wire {
    fn open(x: &Stage) -> Res<Self> {
        let log = Arc::<Mutex<Vec<Value>>>::default();
        let kept = log.clone();
        net_log::to(Some(Arc::new(move |e| kept.lock().expect("log").push(json!([e["why"], e["by"], e["result"]])))));
        Ok(Self { dir: x.dir.clone(), clock: x.clock.clone(), colony: Colony::open(&x.dir, x.clock.clone())?, at: StandIn::listen()?, log })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let a: Vec<Value> = a.iter().map(grow).collect();
        let how = a.last().filter(|_| a.len() > 2).unwrap_or(&Value::Null);
        let raw = |body: &str| json!({ "raw": format!("HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{body}", body.len()) });
        Ok(match op {
            "said" => {
                let sent = Mutex::new(Vec::new());
                let o = Ollama::through(|route, payload, _| {
                    sent.lock().expect("sent").push(json!([route.name(), payload]));
                    let r = a[2].get(route.name()).cloned().unwrap_or_else(|| if route.name() == "tags" { tags() } else { Value::Null });
                    if let Some(e) = r["error"].as_str() { return Err(Fail::new(e)); }
                    Ok(r)
                });
                let got = told(ask(&o, text(&a[0]), &a[1], &Stop::default()));
                drop(o);
                json!({ "got": got, "sent": sent.into_inner().expect("sent") })
            }
            "http" => self.heard(a[2].as_array().expect("answers"), how, |port, stop| ask(&Ollama::on_port(port), text(&a[0]), &a[1], stop)),
            "huge" => {
                let body = format!("{{\"a\":\"{}\"}}", "x".repeat(a[1].as_u64().expect("size") as usize - 8));
                let (f, input) = if a[0] == "show" { ("catalog", Value::Null) } else { ("converse", json!({ "model": "tide:1b", "system": "be Ada", "messages": [{ "role": "user", "content": "hi" }] })) };
                self.heard(&[raw(&js::stringify(&tags())), raw(&body)], how, |port, stop| ask(&Ollama::on_port(port), f, &input, stop))["got"].take()
            }
            "crew" => self.heard(a[1].as_array().expect("answers"), how, |port, stop| {
                let (summary, staff) = (json!({ "profiles": [{ "id": "s1", "label": "Ada", "role": "Builder" }], "sessions": [], "receipts": [] }), json!("s1"));
                let desk = Desk { colony: &self.colony, project: Some("p1"), summary: &summary, staff: &staff };
                let asked = desk.ask(&a[0], false, false)?;
                let reply = Ollama::on_port(port).converse(&asked.model, &asked.system, &asked.messages, stop)?;
                desk.keep(&asked, &reply, !stop.stopped())
            }),
            "forecast" => self.heard(&a[..1], &json!({ "dead": a.get(1) }), |port, stop| {
                let mut s = Station::open(&self.dir, self.clock.clone());
                s.enable(&json!(1.26), &json!(2), |_| true)?;
                let due = s.request().expect("one is due");
                s.answered(due.number, weather::forecast_from(&format!("http://127.0.0.1:{port}"), &due.address, stop).as_deref());
                assert!(weather::forecast("https://example.com/v1/forecast?x=1", stop).is_none(), "no other address is asked");
                let view = s.view();
                s.disable()?;
                Ok(view)
            }),
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_local_models_and_the_weather_answer_as_recorded() { assert_eq!(run::<Wire>(include_str!("../../../cases/ollama.json")), 9); }
