//! A check of a project's guide links, done by a second party that trusts nothing it is sent. Rust
//! counterpart of `src/core/private-worker.js`. The owner approves one world and project; that makes a
//! grant with a secret of its own, which lives in memory for minutes. Each request and each result carries
//! a mark (HMAC-SHA-256) made with that secret; the secret itself is never sent. A request counts once,
//! and one that is late, changed, repeated or for anything else is refused with one sentence.
//!
//! The second party listens on 127.0.0.1 alone, for one address and one kind of body, while a check runs.
//! A header that is given twice is refused here, where the original's server keeps the first.
//! No screen starts a check yet: `workerCheck` of `src/desktop/main.js` says how the original does.
use crate::sample::{self, is_leaf, Docs};
use hmac::{Hmac, KeyInit, Mac};
use liminal_base::net_log::{self, Ended};
use liminal_base::{fail, ids, js, json, Clock, Map, Res, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

const GRANTS: usize = 16;
const JOBS: usize = 32;
const INBOUND: usize = 24 * 1024;
const OUTBOUND: usize = 64 * 1024;
const HEAD: usize = 4096;
const CONNECTIONS: usize = 4;
const PATH: &str = "/v1/check";
const MAX_TTL: i64 = 15 * 60_000;
const TTL: i64 = 5 * 60_000;
/// How long a check waits for its result.
pub const TIMEOUT: Duration = Duration::from_millis(1500);
const REFUSED: &str = "Private check denied before execution.";

fn shaped<'a>(v: &'a Value, keys: &[&str]) -> Option<&'a Map<String, Value>> { v.as_object().filter(|m| m.len() == keys.len() && keys.iter().all(|k| m.contains_key(*k))) }
fn uid(v: &str) -> bool { v.len() == 36 && v.bytes().enumerate().all(|(i, b)| match i { 8 | 13 | 18 | 23 => b == b'-', 14 => b == b'4', 19 => b"89ab".contains(&b), _ => matches!(b, b'0'..=b'9' | b'a'..=b'f') }) }
fn world(v: &str) -> bool { v == "default" || uid(v) }
fn tick(v: &Value) -> Option<i64> { js::safe_int(v).filter(|n| *n > 0) }
fn bytes_of(hex: &str) -> Option<[u8; 32]> {
    if hex.len() != 64 || !hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) { return None; }
    let mut out = [0; 32];
    for (i, o) in out.iter_mut().enumerate() { *o = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).ok()?; }
    Some(out)
}
fn keyed(secret: &[u8; 32], data: &Value) -> Hmac<sha2::Sha256> { let mut m = Hmac::<sha2::Sha256>::new_from_slice(secret).expect("a key of any length"); m.update(js::stringify(data).as_bytes()); m }
fn mark(secret: &[u8; 32], data: &Value) -> String { keyed(secret, data).finalize().into_bytes().iter().map(|b| format!("{b:02x}")).collect() }
/// Compared in a time that says nothing about where they differ.
fn proves(given: &Value, secret: &[u8; 32], data: &Value) -> bool { given.as_str().and_then(bytes_of).is_some_and(|g| keyed(secret, data).verify_slice(&g).is_ok()) }
/// A README of at most 16 KB and the names of at most 24 guides, in order.
fn sample_of(v: &Value) -> Res<Value> {
    let read = || {
        let m = shaped(v, &["readme", "files"])?;
        let readme = m["readme"].as_str().filter(|r| r.len() <= 16 * 1024 && !r.contains(['\0', '\r']))?;
        let mut files = m["files"].as_array().filter(|l| l.len() <= 24)?.iter().map(|f| f.as_str().filter(|f| is_leaf(f))).collect::<Option<Vec<_>>>()?;
        files.sort_unstable();
        (!files.windows(2).any(|w| w[0] == w[1])).then(|| json!({ "readme": readme, "files": files }))
    };
    match read() { Some(s) => Ok(s), None => fail!("Invalid bounded check sample.") }
}
fn job_data(j: &Value) -> Value { json!(["liminal-private-worker:request:v1", j["grantId"], j["worldId"], j["projectId"], j["sequence"], j["requestId"], "markdown-links", j["sample"]["readme"], j["sample"]["files"]]) }
fn outcome_data(o: &Value) -> Value { json!(["liminal-private-worker:result:v1", o["grantId"], o["worldId"], o["projectId"], o["sequence"], o["requestId"], o["count"], o["missing"]]) }

/// What the owner approved: checks of one project of one world, for some minutes.
#[derive(Clone)]
pub struct Grant { pub id: String, pub world: String, pub project: String, pub expires_at: i64, secret: [u8; 32] }
impl std::fmt::Debug for Grant { fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { write!(f, "Grant({}, the secret is not shown)", self.id) } }

/// One request, as it is sent.
pub fn envelope(g: &Grant, sequence: i64, sample: &Value, request: &str) -> Res<String> {
    if !js::safe_int(&sequence.into()).is_some_and(|n| n > 0) || !uid(request) { fail!("Invalid private-check grant or request."); }
    let mut job = json!({ "grantId": g.id, "worldId": g.world, "projectId": g.project, "sequence": sequence, "requestId": request, "kind": "markdown-links", "sample": sample_of(sample)? });
    job["mac"] = mark(&g.secret, &job_data(&job)).into();
    let text = js::stringify(&job);
    if text.len() > INBOUND { fail!("Encoded private check exceeds the request limit."); }
    Ok(text)
}

struct Held { grant: Grant, sequence: i64, requests: Vec<String> }
type Gate = Box<dyn Fn(&str, &str) -> bool + Send + Sync>;
/// The second party. `gate` says whether a world and project may be checked now; it is asked again for
/// every request.
pub struct PrivateWorker { gate: Gate, clock: Clock, grants: Mutex<HashMap<String, Held>> }
impl PrivateWorker {
    pub fn new(clock: Clock, gate: impl Fn(&str, &str) -> bool + Send + Sync + 'static) -> Self { Self { gate: Box::new(gate), clock, grants: Mutex::default() } }
    /// The grants that have not run out.
    fn held(&self) -> MutexGuard<'_, HashMap<String, Held>> {
        let (mut g, now) = (self.grants.lock().unwrap_or_else(|e| e.into_inner()), self.clock.now());
        g.retain(|_, h| h.grant.expires_at > now);
        g
    }
    /// A grant for five minutes, or for as long as `ttl_ms` says, at most fifteen.
    pub fn pair(&self, world_id: &str, project: &str, approved: bool, ttl_ms: Option<i64>) -> Res<Grant> {
        let ttl = ttl_ms.unwrap_or(TTL);
        if !approved || !world(world_id) || !uid(project) || !(1..=MAX_TTL).contains(&ttl) || !(self.gate)(world_id, project) { fail!("Approve a specific active world and project before pairing."); }
        let mut all = self.held();
        if all.len() >= GRANTS { fail!("Too many active private-worker grants."); }
        let g = Grant { id: ids::uuid(), world: world_id.into(), project: project.into(), expires_at: self.clock.now() + ttl, secret: bytes_of(&ids::hex(32)).expect("32 bytes") };
        all.insert(g.id.clone(), Held { grant: g.clone(), sequence: 0, requests: Vec::new() });
        Ok(g)
    }
    pub fn revoke(&self, grant: &str) -> bool { self.grants.lock().unwrap_or_else(|e| e.into_inner()).remove(grant).is_some() }
    pub fn revoke_all(&self) { self.grants.lock().unwrap_or_else(|e| e.into_inner()).clear(); }
    /// Does one check, or refuses it before anything is done.
    pub fn receive(&self, given: &str) -> Res<String> { self.done(given).ok_or_else(|| liminal_base::Fail::new(REFUSED)) }
    fn done(&self, given: &str) -> Option<String> {
        if given.len() > INBOUND { return None; }
        let job = js::parse(given)?;
        shaped(&job, &["grantId", "worldId", "projectId", "sequence", "requestId", "kind", "sample", "mac"])?;
        let part = |k: &str| job[k].as_str();
        let (id, sequence, request) = (part("grantId").filter(|v| uid(v))?, tick(&job["sequence"])?, part("requestId").filter(|v| uid(v))?);
        if job["kind"] != "markdown-links" { return None; }
        let mut all = self.held();
        let h = all.get_mut(id)?;
        if part("worldId") != Some(&h.grant.world) || part("projectId") != Some(&h.grant.project) || sequence <= h.sequence || h.requests.iter().any(|r| r == request) || h.requests.len() >= JOBS { return None; }
        let clean = sample_of(&job["sample"]).ok().filter(|c| c["files"] == job["sample"]["files"])?;
        if !proves(&job["mac"], &h.grant.secret, &job_data(&job)) || !(self.gate)(&h.grant.world, &h.grant.project) { return None; }
        // Used up before the check is done: even one that fails cannot be sent again.
        h.sequence = sequence;
        h.requests.push(request.into());
        let docs: Docs = clean["files"].as_array()?.iter().filter_map(|f| Some((f.as_str()?.to_owned(), String::new()))).collect();
        let links = sample::check(clean["readme"].as_str()?, &docs);
        let missing: Vec<Value> = links.iter().filter(|l| !l.exists).map(|l| json!({ "line": l.line, "target": l.target })).collect();
        let mut out = json!({ "grantId": h.grant.id, "worldId": h.grant.world, "projectId": h.grant.project, "sequence": sequence, "requestId": request, "count": links.len(), "missing": missing });
        out["mac"] = mark(&h.grant.secret, &outcome_data(&out)).into();
        Some(js::stringify(&out))
    }
}

/// Why no result came: refused on this side, or anything else, which says nothing about whether the check was done.
#[derive(Debug)]
pub enum Lost { Refused, Unknown }
/// Sends one check and reads its result. Nothing is ever sent twice: where the answer is late, missing or not proven, the
/// status is "unknown".
pub fn run_check(g: &Grant, sequence: i64, sample: &Value, request: Option<&str>, timeout: Duration, transport: impl FnOnce(&str) -> Result<String, Lost> + Send + 'static) -> Res<Value> {
    let request = request.map_or_else(ids::uuid, str::to_owned);
    if timeout.is_zero() || timeout > Duration::from_secs(30) { fail!("Invalid private transport configuration."); }
    let message = envelope(g, sequence, sample, &request)?;
    let (say, hear) = mpsc::channel();
    let _ = std::thread::Builder::new().name("private-check".into()).spawn(move || { let _ = say.send(transport(&message)); });
    let read = |text: String| -> Option<Value> {
        let r = js::parse(&text).filter(|_| text.len() <= OUTBOUND)?;
        shaped(&r, &["grantId", "worldId", "projectId", "sequence", "requestId", "count", "missing", "mac"])?;
        let same = r["grantId"] == g.id.as_str() && r["worldId"] == g.world.as_str() && r["projectId"] == g.project.as_str() && js::safe_int(&r["sequence"]) == Some(sequence) && r["requestId"] == request.as_str();
        let (count, missing) = (js::safe_int(&r["count"]).filter(|n| *n >= 0)?, r["missing"].as_array()?);
        let fair = missing.len() as i64 <= count && missing.iter().all(|x| shaped(x, &["line", "target"]).is_some_and(|x| tick(&x["line"]).is_some() && x["target"].as_str().is_some_and(is_leaf)));
        (same && fair && proves(&r["mac"], &g.secret, &outcome_data(&r))).then(|| json!({ "status": "complete", "requestId": request, "count": count, "missing": missing }))
    };
    Ok(match hear.recv_timeout(timeout) {
        Ok(Ok(text)) => read(text).unwrap_or_else(|| json!({ "status": "unknown", "requestId": request })),
        Ok(Err(Lost::Refused)) => json!({ "status": "rejected", "requestId": request }),
        _ => json!({ "status": "unknown", "requestId": request }),
    })
}

/// The second party while it listens. Dropping it closes the port and takes every grant back.
pub struct Listening { pub port: u16, worker: Arc<PrivateWorker>, over: Arc<AtomicBool>, thread: Option<std::thread::JoinHandle<()>> }
impl Drop for Listening {
    fn drop(&mut self) {
        self.worker.revoke_all();
        self.over.store(true, Ordering::SeqCst);
        if let Some(t) = self.thread.take() { let _ = t.join(); }
    }
}
/// Listens on this computer alone, on a port the system picks.
pub fn listen(worker: Arc<PrivateWorker>, approved: bool) -> Res<Listening> {
    if !approved { fail!("Approve the local private worker before listening."); }
    let server = TcpListener::bind(("127.0.0.1", 0))?;
    server.set_nonblocking(true)?;
    let (port, over, busy) = (server.local_addr()?.port(), Arc::new(AtomicBool::new(false)), Arc::new(AtomicUsize::new(0)));
    let (w, stop) = (worker.clone(), over.clone());
    let thread = std::thread::Builder::new().name("private-worker".into()).spawn(move || while !stop.load(Ordering::SeqCst) {
        match server.accept() {
            Ok((line, from)) => {
                if !from.ip().is_loopback() || busy.load(Ordering::SeqCst) >= CONNECTIONS { continue; }
                busy.fetch_add(1, Ordering::SeqCst);
                let (w, busy) = (w.clone(), busy.clone());
                let one = std::thread::Builder::new().name("private-worker".into()).spawn({ let busy = busy.clone(); move || { let _ = serve(line, &w, port); busy.fetch_sub(1, Ordering::SeqCst); } });
                if one.is_err() { busy.fetch_sub(1, Ordering::SeqCst); }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(5)),
            Err(_) => { w.revoke_all(); return; } // closed rather than begun again
        }
    })?;
    Ok(Listening { port, worker, over, thread: Some(thread) })
}
/// Answers one request and closes.
fn serve(mut line: TcpStream, w: &PrivateWorker, port: u16) -> std::io::Result<()> {
    line.set_nonblocking(false)?;
    line.set_write_timeout(Some(Duration::from_secs(2)))?;
    let (status, body) = match asked(&mut line, port)? { Err(code) => (code, String::new()), Ok(text) => match w.receive(&text) { Ok(b) if b.len() <= OUTBOUND => (200, b), Ok(_) => (500, String::new()), Err(_) => (403, String::new()) } };
    let word = match status { 200 => "OK", 400 => "Bad Request", 403 => "Forbidden", 413 => "Payload Too Large", 417 => "Expectation Failed", 431 => "Request Header Fields Too Large", _ => "Internal Server Error" };
    let kind = if status == 200 { "Content-Type: application/json\r\n" } else { "" };
    line.write_all(format!("HTTP/1.1 {status} {word}\r\n{kind}Cache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes())?;
    line.shutdown(Shutdown::Write)?;
    // What is still coming is taken in for a moment, or the answer could be lost with it.
    line.set_read_timeout(Some(Duration::from_millis(100)))?;
    let mut rest = [0; 4096];
    for _ in 0..16 { if !matches!(line.read(&mut rest), Ok(n) if n > 0) { break; } }
    Ok(())
}
/// The body of a request that is exactly what this address takes, or the status that refuses it.
fn asked(line: &mut TcpStream, port: u16) -> std::io::Result<Result<String, u16>> {
    let until = Instant::now() + Duration::from_millis(2500);
    let mut got: Vec<u8> = Vec::new();
    let mut more = |got: &mut Vec<u8>| -> std::io::Result<()> {
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() { return Err(std::io::ErrorKind::TimedOut.into()); }
        line.set_read_timeout(Some(left))?;
        let mut piece = [0; 4096];
        match line.read(&mut piece)? { 0 => Err(std::io::ErrorKind::UnexpectedEof.into()), n => { got.extend(&piece[..n]); Ok(()) } }
    };
    let end = loop {
        if let Some(i) = got.windows(4).position(|w| w == b"\r\n\r\n") { break i; }
        if got.len() > HEAD { return Ok(Err(431)); }
        more(&mut got)?;
    };
    if end > HEAD { return Ok(Err(431)); }
    let Ok(head) = std::str::from_utf8(&got[..end]) else { return Ok(Err(400)) };
    let mut lines = head.split("\r\n");
    let first = lines.next().unwrap_or("");
    if !matches!(first.split(' ').collect::<Vec<_>>()[..], [m, p, "HTTP/1.0" | "HTTP/1.1"] if !m.is_empty() && !p.is_empty()) { return Ok(Err(400)); }
    let mut fields: Vec<(String, &str)> = Vec::new();
    for l in lines {
        match l.split_once(':') { Some((k, v)) if !k.is_empty() && !k.contains([' ', '\t']) => fields.push((k.to_ascii_lowercase(), v.trim_matches([' ', '\t']))), _ => return Ok(Err(400)) }
    }
    let field = |k: &str| fields.iter().find(|f| f.0 == k).map(|f| f.1);
    if field("expect").is_some() { return Ok(Err(417)); }
    let twice = ["host", "content-type", "content-length"].iter().any(|k| fields.iter().filter(|f| f.0 == *k).count() > 1);
    if first != format!("POST {PATH} HTTP/1.1") || field("host") != Some(&format!("127.0.0.1:{port}")) || twice || ["origin", "content-encoding", "transfer-encoding"].iter().any(|k| field(k).is_some_and(|v| !v.is_empty())) || field("content-type") != Some("application/json") { return Ok(Err(403)); }
    let Some(length) = field("content-length").filter(|l| (1..=5).contains(&l.len()) && l.bytes().all(|b| b.is_ascii_digit())).and_then(|l| l.parse::<usize>().ok()).filter(|n| (1..=INBOUND).contains(n)) else { return Ok(Err(413)) };
    let mut body = got.split_off(end + 4);
    while body.len() < length { more(&mut body)?; }
    body.truncate(length); // what follows belongs to no request: there is one for each connection
    Ok(Ok(String::from_utf8_lossy(&body).into_owned()))
}
/// Sends a request to the second party on this computer. It leaves one line in the connection log.
pub fn loopback(port: u16) -> impl FnOnce(&str) -> Result<String, Lost> + Send + 'static {
    move |wire: &str| {
        let ask = || -> std::io::Result<(u16, Vec<u8>)> {
            let mut line = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2))?;
            line.set_read_timeout(Some(Duration::from_secs(5)))?;
            line.write_all(format!("POST {PATH} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{wire}", wire.len()).as_bytes())?;
            let mut all = Vec::new();
            line.take((OUTBOUND + HEAD) as u64 + 1).read_to_end(&mut all)?;
            let end = all.windows(4).position(|w| w == b"\r\n\r\n").ok_or(std::io::ErrorKind::InvalidData)?;
            let status = std::str::from_utf8(&all[..end]).ok().and_then(|h| h.strip_prefix("HTTP/1.1 ")?.get(..3)?.parse().ok()).ok_or(std::io::ErrorKind::InvalidData)?;
            Ok((status, all.split_off(end + 4)))
        };
        let got = net_log::sent(&format!("127.0.0.1:{port}"), "other", "private-check", ask, |r| match r { Ok((status, body)) => Ended::Answer(*status, Some(body.len() as i64)), Err(e) => Ended::Failed(format!("{:?}", e.kind())) });
        match got { Ok((200, body)) if body.len() <= OUTBOUND => String::from_utf8(body).map_err(|_| Lost::Unknown), _ => Err(Lost::Unknown) }
    }
}
