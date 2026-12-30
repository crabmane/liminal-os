//! The wire of the Model Context Protocol for a server that offers tools and nothing else: what a
//! message may be, which protocol version it speaks, and one message a line on two streams. It
//! knows no database, no harness and no window. What a tool does, and who may use which, is for
//! the caller's two functions: `tools` says what to list and `call` decides on every single call.
//!   2026-07-28  no handshake: each request names its version and abilities in params._meta
//!   2025-11-25  initialize, then notifications/initialized, then requests
//! One process may speak both at once; a request that names 2026-07-28 is held to it alone. The
//! version 2025-11-25 is only served after its handshake, also to a request that names it.
//! Everything a client sends is untrusted. What goes wrong inside is answered without a reason: the
//! error stream gets the kind of the error only, because the program that started this server can read
//! that stream. Rust counterpart of `src/harness/mcp-wire.js`.
//!
//! A call here is done before the next line is read, so none is ever under way when a line arrives:
//! there is nothing to cancel, and no id in use. The original refuses an id that is still in use and
//! drops a cancelled answer when such lines reach it in one piece.
use crate::comms::{NoAnswer, Said};
use crate::db::refused_write;
use crate::proposals::HALF;
use liminal_base::{js, json, Fail, Map, Res, Value};
use std::cell::{Cell, RefCell};
use std::io::{ErrorKind, Read, Write};

pub const VERSIONS: [&str; 2] = ["2026-07-28", "2025-11-25"];
const META: &str = "io.modelcontextprotocol/";
// The only error codes this side sends.
const PARSE: i64 = -32700;
const INVALID: i64 = -32600;
const METHOD: i64 = -32601;
const PARAMS: i64 = -32602;
const INTERNAL: i64 = -32603;
const VERSION: i64 = -32022;

/// Without an id where none could be read: the protocol has no null id.
fn failure(id: Option<&Value>, code: i64, message: &str) -> Value {
    let mut out = json!({ "jsonrpc": "2.0" });
    if let Some(id) = id { out["id"] = id.clone(); }
    out["error"] = json!({ "code": code, "message": message });
    out
}
type List<'a> = Box<dyn Fn() -> Res<Vec<Value>> + 'a>;
/// A tool's name, its arguments, and whether half a character was sent (see `text_of`).
type Call<'a> = Box<dyn Fn(&str, &Value, bool) -> Result<Said, NoAnswer> + 'a>;
pub struct Session<'a> { info: Value, instructions: String, tools: List<'a>, call: Call<'a>, begun: Cell<bool>, ready: Cell<bool>, /** Lines for a person, on the error stream. */ pub(crate) notes: RefCell<Vec<String>> }
impl<'a> Session<'a> {
    pub fn new(info: Value, instructions: &str, tools: impl Fn() -> Res<Vec<Value>> + 'a, call: impl Fn(&str, &Value, bool) -> Result<Said, NoAnswer> + 'a) -> Self {
        Self { info, instructions: instructions.into(), tools: Box::new(tools), call: Box::new(call), begun: Cell::new(false), ready: Cell::new(false), notes: RefCell::default() }
    }
    fn words(&self, mut to: Value) -> Value { if !self.instructions.is_empty() { to["instructions"] = self.instructions.as_str().into(); } to }
    fn broken(&self, id: &Value, e: &Fail) -> Value {
        self.notes.borrow_mut().push(format!("A request failed ({}).", if of_database(e) { "ERR_SQLITE_ERROR" } else { "Error" }));
        failure(Some(id), INTERNAL, "Internal error")
    }
    /// One parsed message in, one reply out, or nothing where there is nothing to say.
    pub fn route(&self, message: &Value) -> Option<Value> { self.route_as(message, false) }
    fn route_as(&self, message: &Value, half: bool) -> Option<Value> {
        let Value::Object(m) = message else { return Some(failure(None, INVALID, "Expected one JSON-RPC message, as an object")) };
        let (id, method, none) = (m.get("id"), m.get("method"), json!({}));
        // An answer to a question this side never asks. A reply would land on a request of the client.
        if method.is_none() && (m.contains_key("result") || m.contains_key("error")) { return None; }
        // A number that JSON cannot carry back unchanged is no id: the client would wait for ever.
        let good = |v: &Value| v.is_string() || js::safe_int(v).is_some();
        let (true, Some(method)) = (m.get("jsonrpc").is_some_and(|v| v == "2.0") && id.is_none_or(good), method.and_then(Value::as_str)) else { return Some(failure(id.filter(|i| good(i)), INVALID, "Invalid JSON-RPC request")) };
        let Some(id) = id else { if method == "notifications/initialized" { self.ready.set(self.begun.get()); } return None };
        let refuse = |code: i64, why: &str| Some(failure(Some(id), code, why));
        let Value::Object(params) = m.get("params").unwrap_or(&none) else { return refuse(PARAMS, "params must be an object") };
        let Value::Object(meta) = params.get("_meta").unwrap_or(&none) else { return refuse(PARAMS, "_meta must be an object") };
        let (asked, abilities) = (meta.get(&format!("{META}protocolVersion")), meta.get(&format!("{META}clientCapabilities")));
        if asked.is_some() || abilities.is_some() {
            let (Some(asked), true) = (asked.and_then(Value::as_str), abilities.is_some_and(Value::is_object)) else { return refuse(PARAMS, &format!("_meta must hold {META}protocolVersion, a string, and {META}clientCapabilities, an object")) };
            if !VERSIONS.contains(&asked) {
                let mut no = failure(Some(id), VERSION, "Unsupported protocol version");
                no["error"]["data"] = json!({ "supported": VERSIONS, "requested": asked });
                return Some(no);
            }
        }
        let modern = asked.is_some_and(|a| a == VERSIONS[0]);
        let answer = |result: Value| {
            let mut out = Map::new();
            if modern { out.insert("resultType".into(), "complete".into()); }
            if let Value::Object(r) = result { out.extend(r); }
            // What may be listed can change with the next request, so nobody may keep an answer.
            if modern { if method != "tools/call" { out.insert("ttlMs".into(), 0.into()); out.insert("cacheScope".into(), "private".into()); } out.insert("_meta".into(), json!({ format!("{META}serverInfo"): self.info })); }
            Some(json!({ "jsonrpc": "2.0", "id": id, "result": out }))
        };
        if !modern {
            if method == "initialize" {
                if self.begun.get() || !params.get("protocolVersion").is_some_and(Value::is_string) { return refuse(PARAMS, "Expected one initialize request, with a protocolVersion"); }
                self.begun.set(true);
                return answer(self.words(json!({ "protocolVersion": VERSIONS[1], "capabilities": { "tools": {} }, "serverInfo": self.info })));
            }
            if !self.begun.get() { return refuse(PARAMS, &format!("Name {META}protocolVersion and {META}clientCapabilities in _meta, or begin with initialize")); }
            if method == "ping" { return answer(json!({})); }
            if !self.ready.get() { return refuse(PARAMS, "Send notifications/initialized first"); }
        }
        if modern && method == "server/discover" { return answer(self.words(json!({ "supportedVersions": VERSIONS, "capabilities": { "tools": {} } }))); }
        if method == "tools/list" {
            if params.contains_key("cursor") { return refuse(PARAMS, "Invalid cursor"); } // there is one page
            return match (self.tools)() { Ok(l) => answer(json!({ "tools": l })), Err(e) => Some(self.broken(id, &e)) };
        }
        if method != "tools/call" { return refuse(METHOD, "Unknown method"); }
        let (Some(name), args) = (params.get("name").and_then(Value::as_str), params.get("arguments").unwrap_or(&none)) else { return refuse(PARAMS, "tools/call needs a name, and arguments as an object") };
        if !args.is_object() { return refuse(PARAMS, "tools/call needs a name, and arguments as an object"); }
        match (self.call)(name, args, half) {
            Ok(Said { text, is_error }) => { let mut r = json!({ "content": [{ "type": "text", "text": text }] }); if is_error { r["isError"] = true.into(); } answer(r) }
            // The same words for a tool that is not there and one this client may not use, and never
            // the name: which tools there are is not for a client to find out by asking.
            Err(NoAnswer::Unknown) => refuse(PARAMS, "Unknown tool"),
            Err(NoAnswer::Refused) => Some(self.broken(id, &Fail::new(""))),
            Err(NoAnswer::Failed(e)) => Some(self.broken(id, &e)),
        }
    }
    fn read(&self, bytes: &[u8]) -> Option<Value> {
        let read = std::str::from_utf8(bytes).ok().map(text_of).and_then(|(text, half)| Some((js::parse(&text)?, half)));
        match read { Some((message, half)) => self.route_as(&message, half), None => Some(failure(None, PARSE, "Invalid JSON")) }
    }
}
/// Whether SQLite said this. An error here is only its words, so SQLite's own are known by how they begin.
fn of_database(e: &Fail) -> bool { refused_write(e) || ["no such table: ", "no such column: ", "database ", "UNIQUE constraint ", "NOT NULL constraint ", "FOREIGN KEY constraint ", "CHECK constraint "].iter().any(|t| e.0.starts_with(t)) }
/// JSON can name half a character by its number, and text here cannot hold one: each is put as
/// `proposals::HALF`, which is no character either, and it is said that there was one.
fn text_of(raw: &str) -> (String, bool) {
    if !raw.contains("\\u") { return (raw.into(), false); }
    let (b, mut out, mut half, mut from, mut i) = (raw.as_bytes(), String::with_capacity(raw.len()), false, 0, 0);
    let unit = |i: usize| b.get(i..i + 6).filter(|x| x.starts_with(b"\\u")).and_then(|x| std::str::from_utf8(&x[2..]).ok()).filter(|x| x.bytes().all(|c| c.is_ascii_hexdigit())).and_then(|x| u16::from_str_radix(x, 16).ok());
    while i < b.len() {
        if b[i] != b'\\' { i += 1; continue; }
        match unit(i) {
            Some(0xd800..=0xdbff) if matches!(unit(i + 6), Some(0xdc00..=0xdfff)) => i += 12,
            Some(0xd800..=0xdfff) => { out += &raw[from..i]; out.push(HALF); half = true; i += 6; from = i; }
            _ => { i += 1; if i < b.len() { i += raw[i..].chars().next().map_or(1, char::len_utf8); } }
        }
    }
    (out + &raw[from..], half)
}

/// Reads one message a line and writes one reply a line, until the input ends or the client is gone. A
/// client that does not read its answers is not read from meanwhile. Counts bytes, so a line that never
/// ends takes no memory. Nothing but messages is written to `output`.
pub fn serve_lines(session: &Session<'_>, mut input: impl Read, mut output: impl Write, mut error: impl Write, max: usize) {
    let (mut line, mut size, mut part) = (Vec::new(), 0, vec![0; 64 * 1024]);
    let mut say = |line: &mut Vec<u8>, size: &mut usize| -> std::io::Result<()> {
        let reply = if *size > max { Some(failure(None, PARSE, "Message exceeds limit")) } else { session.read(line) };
        line.clear(); *size = 0;
        for note in session.notes.take() { let _ = writeln!(error, "{note}"); } // nobody may read it any more; the answers still count
        let _ = error.flush();
        let Some(reply) = reply else { return Ok(()) };
        // JSON leaves these as they are, and some readers of lines end a line at them.
        let text = js::stringify(&reply).replace('\u{85}', "\\u0085").replace('\u{2028}', "\\u2028").replace('\u{2029}', "\\u2029");
        output.write_all(text.as_bytes())?;
        output.write_all(b"\n")?;
        output.flush()
    };
    loop {
        let n = match input.read(&mut part) { Ok(0) => break, Ok(n) => n, Err(e) if e.kind() == ErrorKind::Interrupted => continue, Err(_) => return };
        let mut rest = &part[..n];
        loop {
            let end = rest.iter().position(|b| *b == b'\n');
            let piece = &rest[..end.unwrap_or(rest.len())];
            size += piece.len();
            if size > max { line.clear(); } else { line.extend(piece); }
            let Some(end) = end else { break };
            if say(&mut line, &mut size).is_err() { return; } // the client is gone
            rest = &rest[end + 1..];
        }
    }
    if size > 0 { let _ = say(&mut line, &mut size); }
}
