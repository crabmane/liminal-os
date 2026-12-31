//! The headless API: plain HTTP on loopback only, a bearer token on every request, JSON in and out.
//! Requests that carry an Origin or a Sec-Fetch-Site header (only a browser sends them, the second one
//! also for a picture or a link) or a Host that is not this loopback address (DNS rebinding) are refused
//! before the token is even looked at. Rust counterpart of `src/harness/server.js`.
//!
//! One address answers to something other than that token: the calls that start a workflow. Each
//! carries its own workflow's secret, which opens nothing else here, and the token of this API does
//! not open them. They are refused before their body is read.
//!
//! The original has one thread for everything. Here each connection has its own, which reads, checks
//! and writes; whatever touches a world is handed to the thread that owns it, in `Server::answer`.
//! What the original's HTTP library refuses by itself (a line that is no request, a head that is too
//! long, a request that takes too long) gets the same bare answer. At most 64 connections are open.
use crate::api::{self, Api, Found, Query, Routes, NO_WORKERS};
use crate::auth::{authorized, hex64};
use crate::watch::hook_status;
use liminal_base::net_log::Address;
use liminal_base::{fail, ids, js, json, Res, Value};
use std::collections::HashMap;
use std::io::{ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, Shutdown, TcpListener, TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

const MAX_BODY: usize = 64 * 1024;
const MAX_HEAD: usize = 16 * 1024;
const MAX_OPEN: usize = 64;
const HEAD_TIME: Duration = Duration::from_secs(10);
const REQUEST_TIME: Duration = Duration::from_secs(60);
const IDLE_TIME: Duration = Duration::from_secs(5); // between two requests of one connection
const WRITE_POLL: Duration = Duration::from_millis(100); // notice an explicit stop even during a blocked write
const LINGER: Duration = Duration::from_millis(500); // so that an answer is read before a connection is torn down
const METHODS: &[&str] = &["DELETE", "GET", "HEAD", "POST", "PUT", "OPTIONS", "TRACE", "COPY", "LOCK", "MKCOL", "MOVE", "PROPFIND", "PROPPATCH", "SEARCH", "UNLOCK", "BIND", "REBIND", "UNBIND", "ACL", "REPORT", "MKACTIVITY", "CHECKOUT", "MERGE", "M-SEARCH",
    "NOTIFY", "SUBSCRIBE", "UNSUBSCRIBE", "PATCH", "PURGE", "MKCALENDAR", "LINK", "UNLINK", "SOURCE", "QUERY"];

/// What is served, and where. `hooks`: also the calls that start workflows.
pub struct Serve<'a> { pub token: &'a str, pub routes: Routes, pub hooks: bool, pub host: &'a str, pub port: u16 }
impl<'a> Serve<'a> {
    pub fn new(token: &'a str, routes: Routes) -> Self { Self { token, routes, hooks: false, host: "127.0.0.1", port: 0 } }
}
enum Ask { Route(Found, Value, Query), /** Whether this secret starts anything, before a body is read. */ May(String, String), Hook(String, String, Value) }
struct Job { ask: Ask, reply: SyncSender<Answer> }
struct Answer { status: u16, body: Value, close: bool, allow: Option<&'static str> }
impl Answer {
    fn error(status: u16, why: &str) -> Self { Self { status, body: json!({ "error": why }), close: false, allow: None } }
    fn closing(self) -> Self { Self { close: true, ..self } }
}
/// A server that is listening. Dropping it, or `close`, ends every connection.
pub struct Server { port: u16, jobs: Option<Receiver<Job>>, shared: Arc<Shared>, listening: Option<JoinHandle<()>> }
struct Shared { token: String, routes: Routes, hooks: bool, port: u16, over: AtomicBool, open: Mutex<HashMap<u64, TcpStream>> }
impl Shared { fn open(&self) -> std::sync::MutexGuard<'_, HashMap<u64, TcpStream>> { self.open.lock().unwrap_or_else(PoisonError::into_inner) } }

/// Explicit service cancellation is not the normal HTTP response close. On Unix, a
/// pending caller must not receive a server FIN before its final descriptor closes:
/// a peer can acknowledge it and put the server port into TIME_WAIT despite joining
/// every thread. Abort the socket on its last close and wake its read side only.
fn cancel_socket(s: &TcpStream) {
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    if rustix::net::sockopt::set_socket_linger(s, Some(Duration::ZERO)).is_ok() {
        let _ = s.shutdown(Shutdown::Read);
        return;
    }
    let _ = s.shutdown(Shutdown::Both);
}

impl Server {
    pub fn open(what: &Serve<'_>) -> Res<Self> {
        if !["127.0.0.1", "::1", "localhost"].contains(&what.host) { fail!("The harness API only listens on this computer (127.0.0.1, ::1 or localhost)."); }
        if !hex64(what.token) { fail!("The harness API needs a token."); }
        // The name is looked up like any other, so what it means is checked as well.
        let Some(at) = (what.host, what.port).to_socket_addrs()?.find(|a| a.ip().is_loopback()) else { fail!("The harness API only listens on this computer (127.0.0.1, ::1 or localhost).") };
        let listener = TcpListener::bind(at)?;
        // An idle accept loop is stopped by its flag, not by making a TCP connection to itself.
        listener.set_nonblocking(true)?;
        let at = listener.local_addr()?;
        let shared = Arc::new(Shared { token: what.token.into(), routes: what.routes, hooks: what.hooks, port: at.port(), over: AtomicBool::new(false), open: Mutex::default() });
        let (send, jobs) = mpsc::channel();
        let own = shared.clone();
        let listening = std::thread::Builder::new().name("liminal-server".into()).spawn(move || {
            let mut calls: Vec<JoinHandle<()>> = Vec::new();
            let mut next_id = 0u64;
            while !own.over.load(Ordering::Acquire) {
                // Finished callers no longer need a join handle. Keep the live handles so
                // closing the service can also prove that its accepted sockets are gone.
                while let Some(i) = calls.iter().position(|call| call.is_finished()) {
                    let _ = calls.swap_remove(i).join();
                }
                if own.open().len() >= MAX_OPEN { std::thread::sleep(Duration::from_millis(10)); continue; }
                let s = match listener.accept() {
                    Ok((s, _)) => s,
                    Err(e) if e.kind() == ErrorKind::Interrupted => continue,
                    Err(_) => { std::thread::sleep(Duration::from_millis(10)); continue; }
                };
                if own.over.load(Ordering::Acquire) { cancel_socket(&s); break; }
                // Some platforms inherit the listener's nonblocking mode. Existing caller
                // deadlines and bounded HTTP parsing require blocking streams.
                if s.set_nonblocking(false).is_err() { continue; }
                let n = next_id; next_id = next_id.wrapping_add(1);
                let (shared, send) = (own.clone(), send.clone());
                let Ok(kept) = s.try_clone() else { continue };
                {
                    let mut open = own.open();
                    if own.over.load(Ordering::Acquire) { cancel_socket(&s); break; }
                    open.insert(n, kept);
                }
                let started = std::thread::Builder::new().name("liminal-call".into()).spawn(move || { let _ = Line { s, held: Vec::new(), shared: &shared, jobs: send }.serve(); shared.open().remove(&n); });
                match started { Ok(call) => calls.push(call), Err(_) => { own.open().remove(&n); } }
            }
            // The owner drops the jobs receiver before joining us. That releases callers
            // waiting for a route result; shutdown releases callers still reading a request.
            drop(listener);
            for s in own.open().values() { cancel_socket(s); }
            for call in calls { let _ = call.join(); }
            own.open().clear(); // also a socket accepted just as closing began
        })?;
        Ok(Self { port: at.port(), jobs: Some(jobs), shared, listening: Some(listening) })
    }
    pub fn port(&self) -> u16 { self.port }
    /// Answers what has come in, on the thread that owns the world, and waits up to `wait` for the first
    /// of it. Returns how many were answered. A call waits for as long as this is not called.
    pub fn answer(&self, api: &Api<'_, '_>, wait: Duration) -> usize {
        let mut n = 0;
        let Some(jobs) = &self.jobs else { return 0 };
        let mut next = match jobs.recv_timeout(wait) { Ok(j) => Some(j), Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => None };
        while let Some(Job { ask, reply }) = next {
            let _ = reply.send(answer(api, ask));
            n += 1;
            next = jobs.try_recv().ok();
        }
        n
    }
    pub fn close(self) {}
}
impl Drop for Server {
    fn drop(&mut self) {
        {
            // Keep the cloned descriptors alive while marking stop and configuring cancellation.
            // Otherwise dropping the reply queue can release a pending caller before it is marked.
            let open = self.shared.open();
            self.shared.over.store(true, Ordering::Release);
            for s in open.values() { cancel_socket(s); }
        }
        // Pending requests were not dispatched. Dropping the receiver drops their reply
        // senders and prevents another request from being queued while we join callers.
        drop(self.jobs.take());
        if let Some(l) = self.listening.take() { let _ = l.join(); }
    }
}
fn answer(api: &Api<'_, '_>, ask: Ask) -> Answer {
    let ok = |status, body| Answer { status, body, close: false, allow: None };
    // Every refusal has a status. Anything else is the harness failing: a sender repeats a call after a
    // 503, and not after an answer that calls it its own mistake.
    let refusal = |e: liminal_base::Fail| { let status = hook_status(&e); Answer::error(status, if status == 503 { "The harness could not note this call. Send it again." } else { &e.0 }).closing() };
    match ask {
        Ask::Route(at, body, query) => match api.run(&at, &body, &query) { Ok(v) => ok(200, v), Err(e) => Answer::error(if e.0 == NO_WORKERS { 501 } else { 400 }, &e.0) },
        Ask::May(id, secret) => api.harness.hook_check(&id, &secret).map_or_else(refusal, |()| ok(200, Value::Null)),
        Ask::Hook(id, secret, body) => api.harness.hook(&id, &secret, &body).map_or_else(refusal, |v| ok(202, v)),
    }
}

struct Head { method: String, target: String, old: bool, fields: Vec<(String, String)> }
impl Head {
    /// The first of a name: the fields asked for here are ones a request has once.
    fn get(&self, name: &str) -> Option<&str> { self.fields.iter().find(|f| f.0 == name).map(|f| f.1.as_str()) }
    fn read(raw: &[u8]) -> Option<Self> {
        let text: String = raw.iter().map(|b| *b as char).collect(); // Latin-1, as the original's library reads it
        let mut lines = text.split("\r\n");
        let mut first = lines.next()?.split(' ');
        let (method, target, version) = (first.next()?, first.next()?, first.next().unwrap_or("HTTP/0.9"));
        if first.next().is_some() || !METHODS.contains(&method) || !["HTTP/1.1", "HTTP/1.0", "HTTP/2.0", "HTTP/0.9"].contains(&version) { return None; }
        if !(target.starts_with('/') || target == "*" || target.contains("://")) || target.chars().any(|c| c <= ' ' || c == '\u{7f}') { return None; }
        let mut fields = Vec::new();
        for l in lines {
            let (name, value) = l.split_once(':')?;
            if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b)) || value.chars().any(|c| (c < ' ' && c != '\t') || c == '\u{7f}') { return None; }
            fields.push((name.to_ascii_lowercase(), value.trim_matches([' ', '\t']).to_owned()));
        }
        Some(Self { method: method.into(), target: target.into(), old: version != "HTTP/1.1", fields })
    }
}
/// How a body is sent.
#[derive(Clone, Copy, PartialEq)]
enum Size { None, Long(u64), Chunks }
/// Why a connection ends without an answer from a route.
enum End { /** The other side is gone. */ Gone, Bare(&'static str), /** Answered; nothing more is read. */ Said }
impl From<std::io::Error> for End { fn from(_: std::io::Error) -> Self { Self::Gone } }
const BAD: End = End::Bare("400 Bad Request");
const LATE: End = End::Bare("408 Request Timeout");

struct Line<'a> { s: TcpStream, held: Vec<u8>, shared: &'a Shared, jobs: mpsc::Sender<Job> }
impl Line<'_> {
    fn serve(&mut self) -> Result<(), End> {
        let _ = self.s.set_nodelay(true);
        self.s.set_write_timeout(Some(WRITE_POLL))?;
        let mut first = true;
        loop {
            match self.one(first) {
                Ok(true) => first = false,
                Ok(false) | Err(End::Said) => { self.part_ways(); return Ok(()); }
                Err(End::Bare(status)) => { self.write(format!("HTTP/1.1 {status}\r\nConnection: close\r\n\r\n").as_bytes())?; self.part_ways(); return Ok(()); }
                Err(End::Gone) => return Ok(()),
            }
        }
    }
    /// Preserve the bounded request deadline, but let an explicit service stop interrupt
    /// a caller which has stopped reading. A partial write advances, never retransmits.
    fn write(&mut self, mut bytes: &[u8]) -> Result<(), End> {
        let end = Instant::now() + REQUEST_TIME;
        while !bytes.is_empty() {
            if self.shared.over.load(Ordering::Acquire) || Instant::now() >= end { return Err(End::Gone); }
            match self.s.write(bytes) {
                Ok(0) => return Err(End::Gone),
                Ok(n) => bytes = &bytes[n..],
                Err(e) if matches!(e.kind(), ErrorKind::Interrupted | ErrorKind::WouldBlock | ErrorKind::TimedOut) => {}
                Err(e) => return Err(e.into()),
            }
        }
        Ok(())
    }
    /// The other side gets to read the answer before the connection goes: what it still sends is dropped.
    fn part_ways(&mut self) {
        {
            let _open = self.shared.open();
            if self.shared.over.load(Ordering::Acquire) { return; }
            let _ = self.s.shutdown(Shutdown::Write);
        }
        let end = Instant::now() + LINGER;
        self.held.clear();
        while self.more(end).is_ok_and(|n| n > 0) { self.held.clear(); }
        let _open = self.shared.open();
        if !self.shared.over.load(Ordering::Acquire) { let _ = self.s.shutdown(Shutdown::Both); }
    }
    fn more(&mut self, end: Instant) -> Result<usize, End> {
        let mut part = [0; 16 * 1024];
        loop {
            if self.shared.over.load(Ordering::Acquire) { return Err(End::Gone); }
            let left = end.checked_duration_since(Instant::now()).filter(|d| !d.is_zero()).ok_or(LATE)?;
            self.s.set_read_timeout(Some(left))?;
            match self.s.read(&mut part) {
                Ok(n) => { self.held.extend(&part[..n]); return Ok(n); }
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => return Err(LATE),
                Err(e) => return Err(e.into()),
            }
        }
    }
    /// One request and its answer. Whether another may follow on this connection.
    fn one(&mut self, first: bool) -> Result<bool, End> {
        let began = Instant::now();
        if !first && self.held.is_empty() { match self.more(began + IDLE_TIME) { Ok(0) | Err(_) => return Err(End::Gone), Ok(_) => {} } }
        let raw = loop {
            while self.held.starts_with(b"\r\n") { self.held.drain(..2); }
            if let Some(at) = self.held.windows(4).position(|w| w == b"\r\n\r\n") { if at > MAX_HEAD { return Err(End::Bare("431 Request Header Fields Too Large")); } let raw = self.held[..at].to_vec(); self.held.drain(..at + 4); break raw; }
            if self.held.len() > MAX_HEAD { return Err(End::Bare("431 Request Header Fields Too Large")); }
            // A line that can be no request is not waited for.
            if self.held.first().is_some_and(|b| !b.is_ascii_uppercase()) { return Err(BAD); }
            if self.more(began + HEAD_TIME)? == 0 { return Err(if self.held.is_empty() { End::Gone } else { BAD }); }
        };
        let head = Head::read(&raw).ok_or(BAD)?;
        let size = match (head.get("transfer-encoding"), head.get("content-length")) {
            (Some(t), None) if t.eq_ignore_ascii_case("chunked") => Size::Chunks,
            (None, Some(n)) if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) && head.fields.iter().filter(|f| f.0 == "content-length").count() == 1 => Size::Long(n.parse().map_err(|_| BAD)?),
            (None, None) => Size::None,
            _ => return Err(BAD),
        };
        if !head.old && head.get("host").is_none() { return Err(BAD); }
        if head.get("expect").is_some_and(|e| e.eq_ignore_ascii_case("100-continue")) { self.write(b"HTTP/1.1 100 Continue\r\n\r\n")?; }
        let connection = head.get("connection").unwrap_or("").to_ascii_lowercase();
        let keep = if head.old { connection.contains("keep-alive") } else { !connection.split(',').any(|c| c.trim() == "close") };
        let end = began + REQUEST_TIME;
        let mut rest = Body { size, got: 0, over: size == Size::None || size == Size::Long(0) };
        let said = self.answer(&head, &mut rest, end)?;
        // A body nobody read is dropped, so that the next request begins where it ends; a long one ends the connection.
        let next = keep && !said.close && (rest.over || self.body(&mut rest, end, 1 << 20, false).is_ok());
        self.say(&said, head.method == "HEAD", next)?;
        Ok(next)
    }
    fn say(&mut self, a: &Answer, bare: bool, next: bool) -> Result<(), End> {
        let (text, reason) = (js::stringify(&a.body), match a.status { 200 => "OK", 202 => "Accepted", 400 => "Bad Request", 401 => "Unauthorized", 403 => "Forbidden", 404 => "Not Found", 405 => "Method Not Allowed", 413 => "Payload Too Large", 415 => "Unsupported Media Type", 429 => "Too Many Requests", 501 => "Not Implemented", _ => "Service Unavailable" });
        let mut out = format!("HTTP/1.1 {} {reason}\r\ncontent-type: application/json; charset=utf-8\r\ncache-control: no-store\r\nx-content-type-options: nosniff\r\n", a.status);
        if let Some(m) = a.allow { out += &format!("allow: {m}\r\n"); }
        out += if next { "connection: keep-alive\r\n" } else { "connection: close\r\n" };
        out += &format!("content-length: {}\r\n\r\n", text.len());
        if !bare { out += &text; }
        self.write(out.as_bytes())
    }
    fn ask(&self, ask: Ask) -> Result<Answer, End> {
        if self.shared.over.load(Ordering::Acquire) { return Err(End::Gone); }
        let (reply, said) = mpsc::sync_channel(1);
        self.jobs.send(Job { ask, reply }).map_err(|_| End::Gone)?;
        said.recv().map_err(|_| End::Gone)
    }
    fn answer(&mut self, head: &Head, rest: &mut Body, end: Instant) -> Result<Answer, End> {
        let from = self.s.peer_addr()?.ip();
        if ![IpAddr::V4(Ipv4Addr::LOCALHOST), IpAddr::V6(Ipv6Addr::LOCALHOST), IpAddr::V6(Ipv4Addr::LOCALHOST.to_ipv6_mapped())].contains(&from) { return Ok(Answer::error(403, "Loopback only.")); }
        let (port, host) = (self.shared.port, head.get("host").unwrap_or(""));
        if ![format!("127.0.0.1:{port}"), format!("localhost:{port}"), format!("[::1]:{port}")].iter().any(|h| h == host) { return Ok(Answer::error(403, "Unexpected Host header.")); }
        if head.get("origin").is_some() || head.get("sec-fetch-site").is_some() { return Ok(Answer::error(403, "Browser requests are not accepted.")); }
        let address = head.target.split('?').next().unwrap_or("");
        if self.shared.hooks && (address == "/v1/hooks" || address.starts_with("/v1/hooks/")) { return self.hook(head, address, rest, end); }
        if !authorized(head.get("authorization"), &self.shared.token) { return Ok(Answer::error(401, "Missing or wrong token.")); }
        let Some((path, query)) = located(&head.target) else { return Ok(Answer::error(400, "Invalid URL")) };
        let Some(found) = api::find(self.shared.routes, &head.method, &path) else { return Ok(Answer::error(404, "No such endpoint.")) };
        let body = if head.method == "POST" { match self.json(head, rest, end, json!({}))? { Ok(b) => b, Err(no) => return Ok(no) } } else { Value::Null };
        self.ask(Ask::Route(found, body, query))
    }
    /// One call that starts a workflow. The address is matched as it was written, before anything decodes
    /// or tidies it: another spelling of it falls through to the token check and then to "no such
    /// endpoint". A refusal closes the connection, so a call that was sent behind it on the same connection
    /// gets no answer: that one is not noted. An id that cannot exist gets the same answer as one that does not.
    fn hook(&mut self, head: &Head, address: &str, rest: &mut Body, end: Instant) -> Result<Answer, End> {
        let id = address.strip_prefix("/v1/hooks/").filter(|i| ids::is_uuid(i)).unwrap_or("").to_owned();
        let secret = head.get("authorization").and_then(|h| h.strip_prefix("Bearer ")).filter(|s| !s.is_empty() && !s.contains(js::is_space)).unwrap_or("").to_owned();
        let may = self.ask(Ask::May(id.clone(), secret.clone()))?;
        if may.status != 200 { return Ok(may); }
        if head.method != "POST" { return Ok(Answer { allow: Some("POST"), ..Answer::error(405, "Send a POST.").closing() }); }
        // The secret is asked again with the body: the workflow may be off by the time it has arrived.
        match self.json(head, rest, end, Value::Null)? { Ok(body) => self.ask(Ask::Hook(id, secret, body)), Err(no) => Ok(no.closing()) }
    }
    fn json(&mut self, head: &Head, rest: &mut Body, end: Instant, empty: Value) -> Result<Result<Value, Answer>, End> {
        let json = head.get("content-type").and_then(|t| t.strip_prefix("application/json")).is_some_and(|t| !t.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_'));
        if !json { return Ok(Err(Answer::error(415, "Send JSON (content-type: application/json)."))); }
        let Ok(raw) = self.body(rest, end, MAX_BODY, true)? else { return Ok(Err(Answer::error(413, "Request body is too large.").closing())) };
        if raw.is_empty() { return Ok(Ok(empty)); }
        Ok(js::parse(&String::from_utf8_lossy(&raw)).ok_or_else(|| Answer::error(400, "Request body is not valid JSON.")))
    }
    /// The rest of a body, as it arrives. The inner error: it is longer than `max`, and what comes past that is not read.
    fn body(&mut self, b: &mut Body, end: Instant, max: usize, keep: bool) -> Result<Result<Vec<u8>, ()>, End> {
        let mut out = Vec::new();
        while !b.over {
            let left = match b.size { Size::Long(n) => n - b.got, Size::None => 0, Size::Chunks => { let line = self.line(end)?; u64::from_str_radix(line.split(';').next().unwrap_or("").trim(), 16).ok().filter(|_| line.starts_with(|c: char| c.is_ascii_hexdigit())).ok_or(BAD)? } };
            if b.size == Size::Chunks && left == 0 { while !self.line(end)?.is_empty() {} b.over = true; break; }
            let mut left = left;
            while left > 0 {
                if self.held.is_empty() && self.more(end)? == 0 { return Err(End::Gone); }
                let n = self.held.len().min(usize::try_from(left).unwrap_or(usize::MAX));
                b.got += n as u64; left -= n as u64;
                if b.got > max as u64 { return if keep { Ok(Err(())) } else { Err(End::Said) }; }
                if keep { out.extend(&self.held[..n]); }
                self.held.drain(..n);
            }
            if b.size == Size::Chunks { if !self.line(end)?.is_empty() { return Err(BAD); } } else { b.over = true; }
        }
        Ok(Ok(out))
    }
    fn line(&mut self, end: Instant) -> Result<String, End> {
        loop {
            if let Some(at) = self.held.windows(2).position(|w| w == b"\r\n") { let l = self.held[..at].iter().map(|b| *b as char).collect(); self.held.drain(..at + 2); return Ok(l); }
            if self.held.len() > MAX_HEAD { return Err(BAD); }
            if self.more(end)? == 0 { return Err(End::Gone); }
        }
    }
}
struct Body { size: Size, got: u64, over: bool }

/// The path and the query of an address as `new URL(…)` reads them, for the paths that a route can have.
fn located(target: &str) -> Option<(String, Query)> {
    let target = target.split('#').next()?;
    let (address, query) = target.split_once('?').unwrap_or((target, ""));
    let address = address.replace('\\', "/");
    let path = match address.split_once("://") {
        _ if address.starts_with('/') && !address.starts_with("//") => address,
        // Another machine named in the address is only a name: nothing is asked of it.
        on => {
            let on = on.filter(|_| !address.starts_with('/')).map_or_else(|| format!("http:{address}"), |_| address.clone());
            Address::read(&on)?;
            let rest = on.split_once(':')?.1.trim_start_matches('/');
            rest.find('/').map_or("/", |i| &rest[i..]).to_owned()
        }
    };
    let mut parts: Vec<&str> = Vec::new();
    let all: Vec<&str> = path.split('/').skip(1).collect();
    for (i, p) in all.iter().enumerate() {
        let last = i + 1 == all.len();
        match p.to_ascii_lowercase().replace("%2e", ".").as_str() { "." => if last { parts.push(""); }, ".." => { parts.pop(); if last { parts.push(""); } } _ => parts.push(p) }
    }
    Some((format!("/{}", parts.join("/")), Query::read(query)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repeatedly_stopping_an_idle_listener_releases_the_exact_port() {
        let token = "ab".repeat(32);
        for _ in 0..12 {
            let server = Server::open(&Serve::new(&token, Routes::Observer)).expect("opens");
            let port = server.port();
            server.close();
            let _rebound = TcpListener::bind(("127.0.0.1", port)).expect("idle API released its exact port");
        }
    }

    #[test]
    fn closing_joins_accepted_callers_and_drops_their_socket_copies() {
        let token = "ab".repeat(32);
        let server = Server::open(&Serve::new(&token, Routes::Observer)).expect("opens");
        let port = server.port();
        let shared = server.shared.clone();
        let mut callers = (0..3).map(|_| TcpStream::connect(("127.0.0.1", port)).expect("listens")).collect::<Vec<_>>();
        callers[0].write_all(format!("GET /v1/core-summary HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\n\r\n").as_bytes()).unwrap();
        callers[1].write_all(b"GET /v1/core-summary HTTP/1.1\r\n").unwrap();
        // Third caller is idle; none of these is served by the owner's answer loop.
        let end = Instant::now() + Duration::from_secs(3);
        while shared.open().len() != callers.len() {
            assert!(Instant::now() < end, "waiting for accepted callers");
            std::thread::sleep(Duration::from_millis(5));
        }
        // Configure read deadlines while connected: macOS may reject setsockopt after shutdown.
        for caller in &callers {
            caller.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        }
        server.close();
        assert!(shared.open().is_empty(), "all accepted sockets must be released by close");
        for mut caller in callers {
            match caller.read(&mut [0; 16]) {
                Ok(0) => {}
                Err(e) if matches!(e.kind(), ErrorKind::ConnectionReset | ErrorKind::ConnectionAborted | ErrorKind::NotConnected) => {}
                other => panic!("unanswered caller must be disconnected, not time out or receive data: {other:?}"),
            }
        }
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        let _rebound = TcpListener::bind(("127.0.0.1", port)).expect("all unanswered callers released the exact port immediately");
    }
}
