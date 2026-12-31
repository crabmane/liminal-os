//! The local server against what the original answered to the same raw requests.
use super::World;
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Fail, Res, Value};
use liminal_harness::api::{Api, Routes};
use liminal_harness::server::{Serve, Server};
use liminal_harness::{Harness, How, Runner};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::{Duration, Instant};

/// `h` is a second connection to the world, which the runner of the server works with until the test ends.
struct Front { w: World, h: &'static Harness, runner: Runner<'static>, server: Option<Server>, secret: String, first: Vec<(String, String)> }
fn s(a: &[Value], i: usize) -> &str { a.get(i).and_then(Value::as_str).unwrap_or("") }
fn at(raw: &[u8], from: usize, what: &[u8]) -> Option<usize> { raw[from..].windows(what.len()).position(|w| w == what).map(|i| i + from) }
/// The answers in what came back. What only one of the editions' libraries adds is left out.
fn answers(raw: &[u8], bare: bool) -> Vec<Value> {
    let (mut out, mut from) = (Vec::new(), 0);
    while let Some(end) = at(raw, from, b"\r\n\r\n") {
        let head = String::from_utf8_lossy(&raw[from..end]).into_owned();
        let of = |k: &str| head.split("\r\n").skip(1).filter_map(|l| l.split_once(':')).find(|l| l.0.eq_ignore_ascii_case(k)).map(|l| l.1.trim().to_owned());
        from = end + 4;
        let mut body = Value::Null;
        if let Some(n) = of("content-length").filter(|_| !bare).and_then(|n| n.parse::<usize>().ok()) { if raw.len() < from + n { return out; } body = js::parse(&String::from_utf8_lossy(&raw[from..from + n])).unwrap_or_default(); from += n; }
        out.push(json!([head.split(' ').nth(1).and_then(|s| s.parse::<u16>().ok()), of("content-type"), of("cache-control"), of("x-content-type-options"), of("allow"), of("connection").as_deref() == Some("close"), body]));
    }
    out
}
fn client(port: u16, text: &str, wanted: usize) -> Vec<Value> {
    let (mut s, mut got, mut part, bare, end) = (TcpStream::connect(("127.0.0.1", port)).expect("listens"), Vec::new(), [0; 65536], text.starts_with("HEAD"), Instant::now() + Duration::from_secs(3));
    let mut writer = s.try_clone().expect("a socket");
    let text = text.to_owned();
    let sent = std::thread::spawn(move || { let _ = writer.write_all(text.as_bytes()); });
    s.set_read_timeout(Some(Duration::from_secs(3))).expect("a time limit");
    while answers(&got, bare).len() < wanted && Instant::now() < end { match s.read(&mut part) { Ok(n) if n > 0 => got.extend(&part[..n]), _ => break } }
    let _ = s.shutdown(std::net::Shutdown::Both);
    let _ = sent.join();
    answers(&got, bare)
}
impl Front {
    fn put(&self, t: &str) -> String { let port = self.server.as_ref().expect("serve first").port(); t.replace("@here", &format!("127.0.0.1:{port}")).replace("@port", &port.to_string()).replace("@token", &"ab".repeat(32)).replace("@wrong", &"ac".repeat(32)).replace("@secret", &self.secret) }
    /// A client on a thread of its own, answered on this one.
    fn send(&self, text: String, wanted: usize) -> Vec<Value> {
        let server = self.server.as_ref().expect("serve first");
        let port = server.port();
        let c = std::thread::spawn(move || client(port, &text, wanted));
        let api = Api { harness: self.h, runner: &self.runner };
        while !c.is_finished() { server.answer(&api, Duration::from_millis(5)); }
        c.join().expect("a client")
    }
    fn answer(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "serve" => {
                let o = &a[0];
                let routes = if o["only"] == true { Routes::Observer } else if o["all"] != false { Routes::All } else { Routes::None };
                self.server = Some(Server::open(&Serve { hooks: o["hooks"] == true, ..Serve::new(&"ab".repeat(32), routes) })?);
                Value::Null
            }
            "refuseServe" => { let token = "ab".repeat(32); match Server::open(&Serve { host: a[0]["host"].as_str().unwrap_or("127.0.0.1"), ..Serve::new(a[0]["token"].as_str().unwrap_or(&token), Routes::None) }) { Ok(_) => Value::Null, Err(e) => e.0.into() } }
            "send" => self.send(self.put(s(a, 0)), a.get(1).and_then(Value::as_u64).unwrap_or(1) as usize).into(),
            "sendLong" => self.send(self.put(s(a, 0)) + s(a, 1) + &"x".repeat(a[2].as_u64().expect("size") as usize) + s(a, 3), 1).into(),
            "ask" => {
                let body = a.get(2).map(|b| self.put(&b.as_str().map_or_else(|| js::stringify(b), Into::into)));
                let typed = body.as_ref().map_or(String::new(), |b| format!("Content-Type: application/json\r\nContent-Length: {}\r\n", b.len()));
                let head = self.put(&format!("{} /v1/{} HTTP/1.1\r\nHost: @here\r\nAuthorization: Bearer @token\r\n{typed}{}\r\n", s(a, 0), s(a, 1), s(a, 3)));
                let r = self.send(head + &body.unwrap_or_default(), 1);
                let mut said = r.first().map_or(Value::Null, |r| json!([r[0], r[6]]));
                if said[1].get("edition").is_some() { said[1]["edition"] = "this".into(); }
                // Where a world lies is this run's own affair.
                // The project workspace is a native path. Compare only these known fields
                // relative to this test's real root, not arbitrary strings or file content.
                let workspace = |row: &mut Value| {
                    if let Some(rel) = row["workspace"].as_str().and_then(|p| std::path::Path::new(p).strip_prefix(&self.w.dir).ok()) {
                        let shown = format!("<profile>/{}", rel.to_string_lossy().replace('\\', "/"));
                        row["workspace"] = shown.into();
                    }
                };
                if s(a, 1) == "projects" {
                    if said[1].is_object() { workspace(&mut said[1]); }
                    else if let Some(rows) = said[1].as_array_mut() { for row in rows { workspace(row); } }
                } else if s(a, 1) == "state" {
                    if let Some(rows) = said[1].get_mut("projects").and_then(Value::as_array_mut) { for row in rows { workspace(row); } }
                }
                let dir = js::quote(&self.w.dir.to_string_lossy());
                js::parse(&js::stringify(&said).replace(&dir[1..dir.len() - 1], "<profile>")).unwrap_or_default()
            }
            "askFor" => { let mut t = js::stringify(&a.into()); for (k, id) in &self.first { t = t.replace(&format!("@{k}"), id); } self.answer("ask", js::parse(&t).unwrap_or_default().as_array().expect("arguments"))? }
            "refusingWrites" => { self.h.db().exec("PRAGMA query_only=1")?; let r = self.answer("send", a); self.h.db().exec("PRAGMA query_only=0")?; r? }
            "first" => { let id = self.h.db().value(s(a, 1), &[])?; self.first.retain(|f| f.0 != s(a, 0)); self.first.push((s(a, 0).into(), id.as_str().unwrap_or("none").into())); Value::Null }
            "secret" => { self.secret = self.h.hook_secret(s(a, 0))?["secret"].as_str().unwrap_or("").into(); Value::Null }
            "tick" => { self.h.automation_tick()?; Value::Null }
            _ => return self.w.call(op, a),
        })
    }
}
impl Subject for Front {
    fn open(x: &Stage) -> Res<Self> {
        let w = World::open(x, How::default())?;
        let h: &'static Harness = Box::leak(Box::new(Harness::open(&x.dir.join("world"), x.clock.clone(), How { attach: true, ..How::default() })?));
        Ok(Self { w, h, runner: Runner::new(h), server: None, secret: "none".into(), first: vec![] })
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { self.answer(op, a) }
}
#[test] fn the_server_answers_as_recorded() { assert_eq!(run::<Front>(include_str!("../../../../cases/harness-server.json")), 8); }
#[test]
fn a_server_that_is_closed_lets_go_of_its_callers_and_its_place() {
    let token = "ab".repeat(32);
    let server = Server::open(&Serve::new(&token, Routes::Observer)).expect("opens");
    let port = server.port();
    let mut s = TcpStream::connect(("127.0.0.1", port)).expect("listens");
    s.write_all(format!("GET /v1/core-summary HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\n\r\n").as_bytes()).expect("sent");
    s.set_read_timeout(Some(Duration::from_secs(5))).expect("a time limit");
    let ended = std::thread::spawn(move || match s.read(&mut [0; 16]) {
        Ok(0) => true,
        Err(e) if matches!(e.kind(), std::io::ErrorKind::ConnectionReset | std::io::ErrorKind::ConnectionAborted | std::io::ErrorKind::NotConnected) => true,
        other => panic!("unanswered caller must disconnect, not time out or receive data: {other:?}"),
    });
    std::thread::sleep(Duration::from_millis(50));
    server.close();
    assert!(ended.join().expect("a caller"), "nobody answered it, so it got nothing");
    let _rebound = std::net::TcpListener::bind(("127.0.0.1", port)).expect("closed API must release its exact loopback port immediately");
    let e = Server::open(&Serve { host: "192.0.2.1", ..Serve::new(&token, Routes::None) }).map(|_| ()).expect_err("not this computer");
    assert_eq!(e, Fail::new("The harness API only listens on this computer (127.0.0.1, ::1 or localhost)."));
}
