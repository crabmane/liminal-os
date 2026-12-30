//! Every outside connection the runtime makes passes here once: the host and port, why, which part of
//! the app, and how it ended. Never a path, a query, a header or a body, so there is no key or prompt
//! to leak. With no log set, recording does nothing. Rust counterpart of `src/core/net-log.js`.
use crate::http::{Answer, Miss};
use liminal_base::{files, js, json, Clock, Res, Value};
use std::collections::VecDeque;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Instant;

pub const FILE: &str = "network-log.jsonl";
pub const OLDER: &str = "network-log.1.jsonl";
const OFF: &str = "network-log.off";
pub const MAX_FILE: u64 = 1024 * 1024;
const KEEP: usize = 500;
const DAY: i64 = 86_400_000;
pub const WHY: &[&str] = &["model", "embeddings", "weather", "discord", "worker-link", "update-check", "home-lab", "reader", "other"];
pub const BY: &[&str] = &["crew", "health", "local-models", "weather", "presence", "relay", "private-check", "security", "other"];
const RESULT: &[&str] = &["ok", "failed", "refused", "blocked"];
const UNREAD: &str = "A saved connection log could not be read and was left alone.";

fn is_code(c: &str) -> bool { (1..=40).contains(&c.len()) && c.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_') }
fn is_host(h: &str) -> bool { (1..=260).contains(&h.len()) && h.bytes().all(|b| b.is_ascii_alphanumeric() || b"._:[]%-".contains(&b)) }
/// This computer, with or without a port.
fn local(to: &str) -> bool {
    let to = to.to_ascii_lowercase();
    let four = |h: &str| h.strip_prefix("127.").is_some_and(|r| { let p: Vec<&str> = r.split('.').collect(); p.len() == 3 && p.iter().all(|n| (1..=3).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit())) });
    let plain = |h: &str| matches!(h, "localhost" | "discord-ipc" | "::1" | "[::1]" | "[::1" | "::1]") || four(h) || h.strip_prefix("::ffff:").is_some_and(four);
    plain(&to) || to.rsplit_once(':').is_some_and(|(h, p)| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()) && plain(h))
}
/// Only the host and port ever leave this function, whatever address it is handed.
pub fn target(to: &str) -> String {
    if matches!(to, "discord-ipc" | "claude-code") { return to.into(); }
    // Any address with a host is named; one that is not https counts as http, as the original has it.
    let url = match to.split_once("://") { Some((scheme, rest)) if scheme != "https" => format!("http://{rest}"), _ => to.into() };
    match crate::http::place(&url) { Some(p) if !p.name.is_empty() && !p.host.contains('@') => format!("{}:{}", if p.name.contains(':') { format!("[{}]", p.name) } else { p.name.into() }, p.port), _ => "unknown".into() }
}
fn known(list: &[&str], v: &Value) -> Option<String> { v.as_str().filter(|s| list.contains(s)).map(Into::into) }
fn count(v: &Value) -> Option<i64> { js::safe_int(v).filter(|n| *n >= 0) }
fn entry(at: i64, to: &str, why: String, by: String, result: String, e: &Value) -> Value {
    json!({ "at": at, "to": to, "why": why, "by": by, "result": result, "code": e["code"].as_str().filter(|c| is_code(c)), "ms": count(&e["ms"]), "bytesIn": count(&e["bytesIn"]), "bytesOut": count(&e["bytesOut"]), "local": local(to) })
}
fn clean(e: &Value, at: i64) -> Value {
    let or = |list, k: &str, or: &str| known(list, &e[k]).unwrap_or_else(|| or.into());
    entry(at, &target(e["to"].as_str().unwrap_or("")), or(WHY, "why", "other"), or(BY, "by", "other"), or(RESULT, "result", "failed"), e)
}
fn parse(line: &str) -> Option<Value> {
    let e = js::parse(line)?;
    let to = e["to"].as_str().filter(|t| is_host(t))?;
    Some(entry(js::safe_int(&e["at"])?, to, known(WHY, &e["why"])?, known(BY, &e["by"])?, known(RESULT, &e["result"])?, &e))
}

struct Kept { entries: VecDeque<Value>, refused: VecDeque<Value>, blocked: VecDeque<Value>, to_file: bool, problem: Option<&'static str> }
impl Kept {
    fn hold(&mut self, e: &Value) {
        let list = match e["result"].as_str() { Some("refused") => &mut self.refused, Some("blocked") => &mut self.blocked, _ => return };
        list.push_back(e.clone());
        if list.len() > KEEP { list.pop_front(); }
    }
}
/// The record of one profile's connections, in memory and in a file of bounded size.
pub struct NetLog { dir: PathBuf, clock: Clock, kept: Mutex<Kept> }
impl NetLog {
    pub fn open(dir: impl Into<PathBuf>, clock: Clock) -> Self {
        let dir = dir.into();
        let mut k = Kept { entries: VecDeque::new(), refused: VecDeque::new(), blocked: VecDeque::new(), to_file: !dir.join(OFF).exists(), problem: None };
        for name in [OLDER, FILE] {
            let f = dir.join(name);
            match fs::symlink_metadata(&f) {
                Err(e) if files::missing(&e) => continue,
                Ok(m) if m.is_file() && m.len() <= MAX_FILE * 2 => match fs::read(&f) {
                    Ok(b) => k.entries.extend(String::from_utf8_lossy(&b).split('\n').filter_map(parse)),
                    Err(_) => k.problem = Some(UNREAD),
                },
                _ => k.problem = Some(UNREAD),
            }
        }
        for e in k.entries.clone() { k.hold(&e); }
        while k.entries.len() > KEEP { k.entries.pop_front(); }
        Self { dir, clock, kept: Mutex::new(k) }
    }
    fn kept(&self) -> std::sync::MutexGuard<'_, Kept> { self.kept.lock().unwrap_or_else(PoisonError::into_inner) }
    pub fn record(&self, event: &Value) -> Value {
        let e = clean(event, self.clock.now());
        let mut k = self.kept();
        k.entries.push_back(e.clone());
        k.hold(&e);
        if k.entries.len() > KEEP { k.entries.pop_front(); }
        if k.to_file && self.write(&e).is_err() { k.problem = Some("The connection log could not be written, so it is kept in memory only."); }
        e
    }
    fn write(&self, e: &Value) -> Res<()> {
        let (file, line) = (self.dir.join(FILE), js::stringify(e) + "\n");
        let there = match fs::symlink_metadata(&file) { Ok(m) if m.is_file() => Some(m.len()), Ok(_) => liminal_base::fail!("not a file"), Err(e) if files::missing(&e) => None, Err(e) => return Err(e.into()) };
        fs::create_dir_all(&self.dir)?;
        if there.is_some_and(|n| n + line.len() as u64 > MAX_FILE) { fs::rename(&file, self.dir.join(OLDER))?; }
        let mut o = fs::OpenOptions::new();
        o.append(true).create(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
        Ok(o.open(&file)?.write_all(line.as_bytes())?)
    }
    /// The last connections, newest first.
    pub fn recent(&self, n: usize) -> Vec<Value> { self.kept().entries.iter().rev().take(n).cloned().collect() }
    pub fn all(&self) -> Vec<Value> { self.kept().entries.iter().cloned().collect() }
    /// Refused and blocked ones have their own bounded lists, which other traffic does not fill.
    pub fn problems(&self) -> Vec<Value> {
        let k = self.kept();
        let mut l: Vec<Value> = k.refused.iter().chain(&k.blocked).cloned().collect();
        l.sort_by_key(|e| e["at"].as_i64());
        l
    }
    /// Totals by host for the last day, from what is kept.
    pub fn totals(&self) -> Vec<Value> {
        let from = self.clock.now() - DAY;
        let mut hosts: Vec<(String, Value, i64, i64)> = Vec::new();
        for e in self.kept().entries.iter().filter(|e| e["at"].as_i64() >= Some(from)) {
            let to = e["to"].as_str().unwrap_or("");
            let i = hosts.iter().position(|h| h.0 == to).unwrap_or_else(|| { hosts.push((to.into(), e["local"].clone(), 0, 0)); hosts.len() - 1 });
            hosts[i].2 += 1;
            if e["result"] != "ok" { hosts[i].3 += 1; }
        }
        hosts.sort_by_key(|h| -h.2);
        hosts.into_iter().map(|(to, local, n, problems)| json!({ "to": to, "local": local, "count": n, "problems": problems })).collect()
    }
    pub fn clear(&self) -> Res<()> {
        let mut k = self.kept();
        (k.entries, k.refused, k.blocked) = Default::default();
        for name in [FILE, OLDER] { if let Err(e) = fs::remove_file(self.dir.join(name)) { if !files::missing(&e) { return Err(e.into()); } } }
        k.problem = None;
        Ok(())
    }
    /// Whether the record is also kept in a file.
    pub fn set_file(&self, on: bool) -> Res<()> {
        let off = self.dir.join(OFF);
        if on { if let Err(e) = fs::remove_file(off) { if !files::missing(&e) { return Err(e.into()); } } }
        else { fs::create_dir_all(&self.dir)?; if !off.exists() { files::create_private(&off)?; } }
        self.kept().to_file = on;
        Ok(())
    }
    pub fn status(&self) -> Value { let k = self.kept(); json!({ "file": k.to_file, "problem": k.problem, "kept": k.entries.len() }) }
}

type Sink = Arc<dyn Fn(&Value) + Send + Sync>;
static SINK: Mutex<Option<Sink>> = Mutex::new(None);
/// Where the senders below leave their lines: the app sets this once, `|e| { log.record(e); }`.
pub fn to(sink: Option<Sink>) { *SINK.lock().unwrap_or_else(PoisonError::into_inner) = sink; }
fn record(e: &Value) { let sink = SINK.lock().unwrap_or_else(PoisonError::into_inner).clone(); if let Some(s) = sink { s(e); } }

/// Makes one connection and leaves one line: when the answer arrives, or when none does.
pub(crate) fn sent<'a>(to: &str, why: &str, by: &str, send: impl FnOnce() -> Result<Answer<'a>, Miss>) -> Result<Answer<'a>, Miss> {
    let started = Instant::now();
    let got = send();
    let (result, code, bytes) = match &got {
        // As the original has it: a time limit and a stop have no code of their own there.
        Err(e) => ("failed", Some(match e { Miss::Failed(c) => (*c).to_owned(), _ => "ERROR".into() }), None),
        Ok(a) => {
            let result = match a.status { 200..=299 => "ok", 300..=399 => "blocked", 401 | 403 => "refused", _ => "failed" };
            (result, (result != "ok").then(|| format!("HTTP_{}", a.status)), a.length)
        }
    };
    record(&json!({ "to": to, "why": why, "by": by, "result": result, "code": code, "ms": started.elapsed().as_millis() as i64, "bytesIn": bytes }));
    got
}
