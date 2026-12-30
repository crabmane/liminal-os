//! The check a second party does against what the original answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Res, Value};
use liminal_core::private_worker::{envelope, listen, loopback, run_check, Grant, Listening, Lost, PrivateWorker, TIMEOUT};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

const W: &str = "0123abcd-4567-49ab-8def-0123456789ab";
const P: &str = "fedcba98-7654-4210-bedc-ba9876543210";
struct Bench { w: Arc<PrivateWorker>, may: Arc<AtomicBool>, g: Option<Grant>, wires: Vec<String>, at: Option<Listening> }
fn s(a: &[Value], i: usize) -> &str { a.get(i).and_then(Value::as_str).unwrap_or("") }
fn twist(text: &str, list: &Value) -> String { list.as_array().into_iter().flatten().fold(text.to_owned(), |t, p| t.replacen(p[0].as_str().expect("from"), p[1].as_str().expect("to"), 1)) }
fn sample(v: Option<&Value>) -> Value {
    v.filter(|v| !v.is_null()).cloned().unwrap_or_else(|| json!({ "readme": "# Readme\n[Existing](docs/setup.md) ![no](docs/x.md)\n[Missing](docs/missing.md) [M](docs/also.md)\n", "files": ["docs/setup.md"] }))
}
impl Subject for Bench {
    fn open(x: &Stage) -> Res<Self> {
        let may = Arc::new(AtomicBool::new(true));
        let asked = may.clone();
        let w = PrivateWorker::new(x.clock.clone(), move |world, project| asked.load(Ordering::SeqCst) && ["default", W].contains(&world) && project == P);
        Ok(Self { w: Arc::new(w), may, g: None, wires: vec![], at: None })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let grant = || self.g.clone().expect("a grant");
        let request = liminal_base::ids::uuid;
        Ok(match op {
            "pair" => {
                let g = self.w.pair(s(a, 0), s(a, 1), a[2] == true, a.get(3).and_then(Value::as_i64))?;
                assert!(!format!("{g:?}").contains("secret: "));
                let v = json!({ "grantId": g.id, "worldId": g.world, "projectId": g.project, "expiresAt": g.expires_at });
                self.g = Some(g);
                v
            }
            "may" => { self.may.store(a[0] == true, Ordering::SeqCst); Value::Null }
            "revoke" => { let id = a.first().and_then(Value::as_str).map_or_else(|| grant().id, str::to_owned); self.w.revoke(&id).into() }
            "revokeAll" => { self.w.revoke_all(); Value::Null }
            "envelope" => { let e = envelope(&grant(), a[0].as_i64().expect("sequence"), &sample(a.get(1)), &a.get(2).and_then(Value::as_str).map_or_else(request, str::to_owned))?; self.wires.push(e.clone()); e.into() }
            "receive" => self.w.receive(&twist(self.wires.last().expect("made"), a.first().unwrap_or(&Value::Null)))?.into(),
            "raw" => self.w.receive(&s(a, 0).repeat(a.get(1).and_then(Value::as_u64).unwrap_or(1) as usize))?.into(),
            "check" => {
                let (w, how) = (self.w.clone(), a.get(2).cloned().unwrap_or_default());
                let time = a.get(3).and_then(Value::as_u64).map_or(TIMEOUT, Duration::from_millis);
                run_check(&grant(), a[0].as_i64().expect("sequence"), &sample(a.get(1)), None, time, move |wire| {
                    if how == "silent" { std::thread::sleep(Duration::from_secs(1)); return Err(Lost::Unknown); }
                    if how == "fails" { return Err(Lost::Unknown); }
                    w.receive(wire).map(|t| twist(&t, &how)).map_err(|_| Lost::Refused)
                })?
            }
            "listen" => { self.at = Some(listen(self.w.clone(), a[0] == true)?); Value::Null }
            "over" => run_check(&grant(), a[0].as_i64().expect("sequence"), &sample(None), None, Duration::from_secs(5), loopback(self.at.as_ref().expect("listening").port))?,
            "shut" => { let port = self.at.take().expect("listening").port; run_check(&grant(), 90, &sample(None), None, TIMEOUT, loopback(port))?["status"].clone() }
            "send" => {
                let port = self.at.as_ref().expect("listening").port;
                let body = match a.get(1) { Some(Value::Bool(true)) => self.wires.last().expect("made").clone(), Some(Value::String(b)) => b.clone(), _ => String::new() };
                let mut line = TcpStream::connect(("127.0.0.1", port))?;
                line.write_all((s(a, 0).replace("@here", &format!("127.0.0.1:{port}")).replacen("@n", &body.len().to_string(), 1) + &body).as_bytes())?;
                let mut got = Vec::new();
                let _ = line.read_to_end(&mut got);
                String::from_utf8_lossy(&got).get(9..12).map_or(Value::Null, Into::into)
            }
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_private_check_answers_as_recorded() { assert_eq!(run::<Bench>(include_str!("../../../cases/private-worker.json")), 5); }
