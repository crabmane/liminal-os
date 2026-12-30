//! The connection log (src/core/net-log.js). Every outside connection this app makes is written here
//! once: the host and port, why, which part of the app, and how it ended. Never a path, a query, a
//! header or a body, so there is no key or prompt to leak. With no sink set (`to`), `record` and `sent`
//! write nothing. One log may be shared between threads.
//! An address is read as a browser reads one, except that a name with letters outside ASCII or with
//! percent signs is not translated: it is written as `unknown`.
use crate::js::to_number;
use crate::pattern::Pattern;
use crate::{files, js, json, Clock, Res, Value};
use std::collections::VecDeque;
use std::fs;
use std::io::Write;
use std::net::Ipv6Addr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::Instant;

pub const FILE: &str = "network-log.jsonl";
pub const OLDER: &str = "network-log.1.jsonl";
const OFF: &str = "network-log.off";
pub const MAX_FILE: u64 = 1024 * 1024;
const KEEP: usize = 500;
const DAY: i64 = 86_400_000;
pub const WHY: [&str; 9] = ["model", "embeddings", "weather", "discord", "worker-link", "update-check", "home-lab", "reader", "other"];
pub const BY: [&str; 9] = ["crew", "health", "local-models", "weather", "presence", "relay", "private-check", "security", "other"];
pub const RESULT: [&str; 4] = ["ok", "failed", "refused", "blocked"];
struct Rules { code: Pattern, host: Pattern, loopback: Pattern }
static RULES: LazyLock<Rules> = LazyLock::new(|| Rules { code: Pattern::new("^[A-Z0-9_]{1,40}$"), host: Pattern::new(r"^[A-Za-z0-9._:\[\]%-]{1,260}$"),
    loopback: Pattern::any_case(r"^(localhost|127(\.\d{1,3}){3}|\[?::1\]?|::ffff:127(\.\d{1,3}){3}|discord-ipc)(:\d+)?$") });

/// The parts of an address that say where it leads. The port is left out when it is the usual one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Address { pub scheme: String, pub host: String, pub port: Option<u16> }
fn ipv4(host: &str) -> Option<Option<String>> {
    let host = host.strip_suffix('.').unwrap_or(host);
    let parts: Vec<&str> = host.split('.').collect();
    let number = |p: &str| -> Option<u64> {
        if let Some(h) = p.strip_prefix("0x") { return if h.is_empty() { Some(0) } else { u64::from_str_radix(h, 16).ok().filter(|_| !h.starts_with('+')) }; }
        if p.is_empty() || !p.bytes().all(|c| c.is_ascii_digit()) { return None; }
        if p.len() > 1 && p.starts_with('0') { u64::from_str_radix(p, 8).ok() } else { p.parse().ok() }
    };
    let last = parts.last()?;
    if number(last).is_none() && !(!last.is_empty() && last.bytes().all(|c| c.is_ascii_digit())) { return None; } // a name, not a number
    let all = parts.iter().map(|p| number(p)).collect::<Option<Vec<_>>>().filter(|l| l.len() <= 4);
    Some(all.and_then(|l| {
        let (end, first) = l.split_last()?;
        if first.iter().any(|n| *n > 255) || *end >= 256u64.pow(5 - l.len() as u32) { return None; }
        let ip = first.iter().enumerate().fold(*end, |ip, (i, n)| ip + (n << (8 * (3 - i))));
        Some((0..4).map(|i| (ip >> (24 - 8 * i) & 255).to_string()).collect::<Vec<_>>().join("."))
    }))
}
fn ipv6(text: &str) -> Option<String> {
    let s = text.parse::<Ipv6Addr>().ok()?.segments();
    let (mut from, mut most) = (0, 1);
    for i in 0..8 { let n = s[i..].iter().take_while(|x| **x == 0).count(); if n > most { (from, most) = (i, n); } }
    let hex = |l: &[u16]| l.iter().map(|x| format!("{x:x}")).collect::<Vec<_>>().join(":");
    Some(if most > 1 { format!("[{}::{}]", hex(&s[..from]), hex(&s[from + most..])) } else { format!("[{}]", hex(&s)) })
}
impl Address {
    pub fn read(text: &str) -> Option<Self> {
        let text: String = text.trim_matches(|c: char| c <= ' ').chars().filter(|c| !matches!(c, '\t' | '\n' | '\r')).collect();
        let (scheme, rest) = text.split_once(':')?;
        if !scheme.starts_with(|c: char| c.is_ascii_alphabetic()) || !scheme.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'-' | b'.')) { return None; }
        let scheme = scheme.to_ascii_lowercase();
        let usual = match scheme.as_str() { "http" | "ws" => Some(80), "https" | "wss" => Some(443), "ftp" => Some(21), _ => None };
        let ends: &[char] = if usual.is_some() { &['/', '\\', '?', '#'] } else { &['/', '?', '#'] };
        let rest = if usual.is_some() { rest.trim_start_matches(['/', '\\']) } else { rest.strip_prefix("//")? };
        let place = rest.split(ends).next()?;
        let place = place.rsplit_once('@').map_or(place, |p| p.1);
        let (host, port) = match place.strip_prefix('[') { Some(p) => { let (h, after) = p.split_once(']')?; (ipv6(h)?, if after.is_empty() { None } else { Some(after.strip_prefix(':')?) }) } None => place.split_once(':').map_or((place.to_owned(), None), |(h, p)| (h.to_owned(), Some(p))) };
        let port = match port { None | Some("") => None, Some(p) if p.bytes().all(|c| c.is_ascii_digit()) => Some(p.parse::<u16>().ok()?), _ => return None };
        let mut host = host;
        if !host.starts_with('[') {
            if host.is_empty() || !host.bytes().all(|c| c.is_ascii_graphic()) || host.contains(['%', '#', '/', ':', '<', '>', '?', '@', '[', '\\', ']', '^', '|']) { return None; }
            if usual.is_some() { host = host.to_ascii_lowercase(); if let Some(ip) = ipv4(&host) { host = ip?; } }
        }
        Some(Self { scheme, host, port: port.filter(|p| Some(*p) != usual) })
    }
    /// `url.host`.
    pub fn place(&self) -> String { self.port.map_or(self.host.clone(), |p| format!("{}:{p}", self.host)) }
}
/// Only the host and port ever leave this function, whatever it is handed: an address, or `{host, port}`.
pub fn target(to: &Value) -> String {
    if to.is_object() || to.is_array() {
        let host = Some(&to["host"]).filter(|h| js::truthy(h)).map_or("unknown".into(), |h| js::string(Some(h)));
        let port = Some(&to["port"]).filter(|p| js::truthy(p)).map_or(String::new(), |p| format!(":{}", js::num_text(to_number(p))));
        return (if host.contains(':') { format!("[{host}]") } else { host }) + &port;
    }
    if to == "discord-ipc" || to == "claude-code" { return js::string(Some(to)); }
    Address::read(&js::string(Some(to))).map_or("unknown".into(), |u| format!("{}:{}", u.host, u.port.unwrap_or(if u.scheme == "https" { 443 } else { 80 })))
}
fn row(at: Value, to: &str, e: &Value, [why, by, result]: [&str; 3]) -> Value {
    let count = |k: &str| js::safe_int(&e[k]).filter(|n| *n >= 0);
    let code = e["code"].as_str().filter(|c| RULES.code.test(c));
    json!({"at": at, "to": to, "why": why, "by": by, "result": result, "code": code, "ms": count("ms"), "bytesIn": count("bytesIn"), "bytesOut": count("bytesOut"), "local": RULES.loopback.test(to)})
}
fn one<'a>(list: &'a [&'a str], v: &Value) -> Option<&'a str> { list.iter().find(|w| v == **w).copied() }
fn clean(e: &Value, at: i64) -> Value { row(at.into(), &target(&e["to"]), e, [one(&WHY, &e["why"]).unwrap_or("other"), one(&BY, &e["by"]).unwrap_or("other"), one(&RESULT, &e["result"]).unwrap_or("failed")]) }
fn parse(line: &str) -> Option<Value> {
    let e = js::parse(line)?;
    let to = e["to"].as_str().filter(|t| RULES.host.test(t))?;
    Some(row(js::safe_int(&e["at"])?.into(), to, &e, [one(&WHY, &e["why"])?, one(&BY, &e["by"])?, one(&RESULT, &e["result"])?]))
}
/// How a connection that got an answer ended, from the answer's status: the result and its code.
pub fn outcome(status: Option<u16>) -> (&'static str, Option<String>) {
    match status {
        None | Some(200..=299) => ("ok", None),
        Some(s) => (match s { 300..=399 => "blocked", 401 | 403 => "refused", _ => "failed" }, Some(format!("HTTP_{s}"))),
    }
}

const NOT_READ: &str = "A saved connection log could not be read and was left alone.";
struct Kept { entries: VecDeque<Value>, refused: VecDeque<Value>, blocked: VecDeque<Value>, to_file: bool, problem: Option<&'static str> }
impl Kept {
    /// Refused and blocked ones have their own bounded lists, which other traffic does not fill.
    fn hold(&mut self, e: &Value) {
        let list = if e["result"] == "refused" { &mut self.refused } else if e["result"] == "blocked" { &mut self.blocked } else { return };
        list.push_back(e.clone());
        if list.len() > KEEP { list.pop_front(); }
    }
}
/// The record of one profile's connections, in memory and in a file of bounded size.
pub struct NetLog { dir: PathBuf, clock: Clock, kept: Mutex<Kept> }
/// Its size, nothing when there is none, and a refusal when it is no ordinary file.
fn regular(f: &Path) -> Res<Option<u64>> {
    match fs::symlink_metadata(f) { Ok(m) if m.is_file() => Ok(Some(m.len())), Ok(_) => crate::fail!("not a file"), Err(e) if files::missing(&e) => Ok(None), Err(e) => Err(e.into()) }
}
impl NetLog {
    /// A log that cannot be read is left alone, and `status` says so.
    pub fn open(dir: impl Into<PathBuf>, clock: Clock) -> Self {
        let dir = dir.into();
        let mut log = Kept { entries: VecDeque::new(), refused: VecDeque::new(), blocked: VecDeque::new(), to_file: !dir.join(OFF).exists(), problem: None };
        for name in [OLDER, FILE] {
            let file = dir.join(name);
            match regular(&file) {
                Ok(None) => {}
                Ok(Some(size)) if size <= MAX_FILE * 2 => match files::read_lossy(&file) {
                    Ok(text) => for e in text.split('\n').filter_map(parse) { log.hold(&e); log.entries.push_back(e); },
                    Err(_) => log.problem = Some(NOT_READ),
                },
                _ => log.problem = Some(NOT_READ),
            }
        }
        while log.entries.len() > KEEP { log.entries.pop_front(); }
        Self { dir, clock, kept: Mutex::new(log) }
    }
    fn kept(&self) -> MutexGuard<'_, Kept> { self.kept.lock().unwrap_or_else(PoisonError::into_inner) }
    /// `event` is `{to, why, by, result, code, ms, bytesIn, bytesOut}`. A failure to write never stops the
    /// connection it is about. Answers the line that was kept.
    pub fn record(&self, event: &Value) -> Value {
        let e = clean(event, self.clock.now());
        let mut k = self.kept();
        k.hold(&e);
        k.entries.push_back(e.clone());
        if k.entries.len() > KEEP { k.entries.pop_front(); }
        if k.to_file && self.append(&(js::stringify(&e) + "\n")).is_err() { k.problem = Some("The connection log could not be written, so it is kept in memory only."); }
        e
    }
    fn append(&self, line: &str) -> Res<()> {
        let file = self.dir.join(FILE);
        let size = regular(&file)?;
        fs::create_dir_all(&self.dir)?;
        if size.is_some_and(|s| s + line.len() as u64 > MAX_FILE) { fs::rename(&file, self.dir.join(OLDER))?; }
        let mut how = fs::OpenOptions::new();
        how.append(true).create(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut how, 0o600);
        Ok(how.open(&file)?.write_all(line.as_bytes())?)
    }
    /// The newest `n`, newest first.
    pub fn recent(&self, n: usize) -> Vec<Value> { self.kept().entries.iter().rev().take(if n == 0 { usize::MAX } else { n }).cloned().collect() }
    pub fn all(&self) -> Vec<Value> { self.kept().entries.iter().cloned().collect() }
    /// Refused and blocked connections, oldest first.
    pub fn problems(&self) -> Vec<Value> {
        let k = self.kept();
        let mut all: Vec<Value> = k.refused.iter().chain(&k.blocked).cloned().collect();
        all.sort_by_key(|e| e["at"].as_i64());
        all
    }
    /// By host over the last day, from what is kept.
    pub fn totals(&self) -> Vec<Value> { self.totals_over(DAY) }
    pub fn totals_over(&self, span: i64) -> Vec<Value> {
        let from = self.clock.now() - span;
        let k = self.kept();
        let mut hosts: Vec<(&Value, &Value, usize, usize)> = Vec::new();
        for e in k.entries.iter().filter(|e| e["at"].as_i64() >= Some(from)) {
            let i = hosts.iter().position(|h| *h.0 == e["to"]).unwrap_or_else(|| { hosts.push((&e["to"], &e["local"], 0, 0)); hosts.len() - 1 });
            hosts[i].2 += 1;
            hosts[i].3 += usize::from(e["result"] != "ok");
        }
        hosts.sort_by_key(|h| std::cmp::Reverse(h.2));
        hosts.into_iter().map(|(to, local, n, bad)| json!({"to": to, "local": local, "count": n, "problems": bad})).collect()
    }
    pub fn clear(&self) -> Res<()> {
        let mut k = self.kept();
        (k.entries, k.refused, k.blocked) = Default::default();
        for name in [FILE, OLDER] { gone(&self.dir.join(name))?; }
        k.problem = None;
        Ok(())
    }
    pub fn set_file(&self, on: bool) -> Res<()> {
        let off = self.dir.join(OFF);
        if on { gone(&off)?; } else {
            fs::create_dir_all(&self.dir)?;
            if off.exists() { fs::write(&off, "")?; } else { files::create_private(&off)?; }
        }
        self.kept().to_file = on;
        Ok(())
    }
    pub fn status(&self) -> Value { let k = self.kept(); json!({"file": k.to_file, "problem": k.problem, "kept": k.entries.len()}) }
}
fn gone(f: &Path) -> Res<()> { match fs::remove_file(f) { Err(e) if !files::missing(&e) => Err(e.into()), _ => Ok(()) } }

type Sink = Arc<dyn Fn(&Value) + Send + Sync>;
static SINK: Mutex<Option<Sink>> = Mutex::new(None);
/// Where `record` and `sent` leave their lines: the app sets this once, `|e| { log.record(e); }`.
pub fn to(sink: Option<Sink>) { *SINK.lock().unwrap_or_else(PoisonError::into_inner) = sink; }
pub fn record(e: &Value) { let sink = SINK.lock().unwrap_or_else(PoisonError::into_inner).clone(); if let Some(s) = sink { s(e); } }
/// How a connection ended: with an answer of this status and stated length, or with this code.
pub enum Ended { Answer(u16, Option<i64>), Failed(String) }
/// Makes one connection and leaves one line: when the answer arrives, or when none does.
pub fn sent<T>(to: &str, why: &str, by: &str, send: impl FnOnce() -> T, ended: impl FnOnce(&T) -> Ended) -> T {
    let started = Instant::now();
    let got = send();
    let ((result, code), bytes) = match ended(&got) { Ended::Failed(code) => (("failed", Some(code)), None), Ended::Answer(status, length) => (outcome(Some(status)), length) };
    record(&json!({ "to": to, "why": why, "by": by, "result": result, "code": code, "ms": started.elapsed().as_millis() as i64, "bytesIn": bytes }));
    got
}
