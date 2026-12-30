//! The other half of scripts/rust-cases/lib/stand-in.mjs: a server on this computer that keeps every
//! request as it came and answers with the exact bytes a case gives it.
use liminal_base::{json, Value};
use std::collections::VecDeque;
use std::io::{Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const PAUSE: Duration = Duration::from_millis(60);
#[derive(Default)]
struct Held { answers: VecDeque<Value>, asked: Vec<Value>, open: Vec<TcpStream> }
pub struct StandIn { pub here: String, pub dead: String, held: Arc<Mutex<Held>> }
impl StandIn {
    pub fn listen() -> std::io::Result<Self> {
        let at = |l: &TcpListener| l.local_addr().map(|a| a.to_string());
        let gone = TcpListener::bind("127.0.0.1:0")?;
        let dead = at(&gone)?;
        drop(gone);
        let server = TcpListener::bind("127.0.0.1:0")?;
        let (here, held) = (at(&server)?, Arc::<Mutex<Held>>::default());
        let known = Arc::downgrade(&held);
        std::thread::spawn(move || for s in server.incoming().flatten() { let Some(h) = known.upgrade() else { return }; std::thread::spawn(move || { let _ = answer(s, &h); }); });
        Ok(Self { here, dead, held })
    }
    pub fn give(&self, answers: &[Value]) { let mut h = self.held.lock().expect("held"); h.answers = answers.iter().cloned().collect(); h.asked.clear(); }
    /// Does something on another thread once so many requests have come.
    pub fn after(&self, count: usize, act: impl FnOnce() + Send + 'static) -> std::thread::JoinHandle<()> {
        let h = self.held.clone();
        std::thread::spawn(move || { while h.lock().expect("held").asked.len() < count { std::thread::sleep(Duration::from_millis(5)); } act(); })
    }
    pub fn asked(&self) -> Vec<Value> { std::mem::take(&mut self.held.lock().expect("held").asked) }
    pub fn put(&self, v: &Value) -> Value { serde_json::from_str(&v.to_string().replace("@here", &self.here).replace("@dead", &self.dead)).expect("JSON") }
    pub fn words(&self, t: &str) -> String { t.replace(&self.here, "@here").replace(&self.dead, "@dead") }
    pub fn take(&self, v: &Value) -> Value { liminal_base::js::parse(&self.words(&liminal_base::js::stringify(v))).expect("JSON") }
}
impl Drop for StandIn { fn drop(&mut self) { for s in &self.held.lock().expect("held").open { let _ = s.shutdown(Shutdown::Both); } let _ = TcpStream::connect(&self.here); } }

fn answer(mut s: TcpStream, held: &Mutex<Held>) -> std::io::Result<()> {
    let (mut got, mut part) = (Vec::<u8>::new(), [0; 65536]);
    let (head, body) = loop {
        let n = s.read(&mut part)?;
        if n == 0 { return Ok(()); }
        got.extend(&part[..n]);
        if !got[0].is_ascii_uppercase() { return s.write_all(b"not this\r\n\r\n"); } // a greeting of TLS
        let Some(end) = got.windows(4).position(|w| w == b"\r\n\r\n") else { continue };
        let head: String = got[..end].iter().map(|b| *b as char).collect();
        let long = field(&head, "content-length").as_str().map_or(0, |n| n.parse().expect("a length"));
        if got.len() >= end + 4 + long { break (head, String::from_utf8_lossy(&got[end + 4..]).into_owned()); }
    };
    let next = { let mut h = held.lock().expect("held"); h.asked.push(json!([head.lines().next(), field(&head, "content-type"), field(&head, "authorization"), body.as_str()])); if let Ok(c) = s.try_clone() { h.open.push(c); } let at = h.answers.iter().position(|a| a["match"].as_str().is_none_or(|m| body.contains(m))); at.and_then(|i| h.answers.remove(i)) };
    let a = next.unwrap_or_default();
    s.write_all(a["raw"].as_str().unwrap_or("").as_bytes())?;
    if let Some(rest) = a["rest"].as_str() { std::thread::sleep(a["pause"].as_u64().map_or(PAUSE, Duration::from_millis)); s.write_all(rest.as_bytes())?; }
    if a["open"] != true { return s.shutdown(Shutdown::Both); }
    while s.read(&mut part)? > 0 {}
    Ok(())
}
fn field(head: &str, name: &str) -> Value { head.split("\r\n").filter_map(|l| l.split_once(": ")).find(|l| l.0.eq_ignore_ascii_case(name)).map_or(Value::Null, |l| l.1.into()) }
