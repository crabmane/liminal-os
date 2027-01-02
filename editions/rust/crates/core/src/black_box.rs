//! Commands that were run, searchable, with their exit codes (src/core/black-box.js). One without a
//! recorded exit code is unknown, never a success; secrets are taken out before anything is kept.
use crate::quest_board::need;
use liminal_base::{fail, js, json, Res, Value};
use std::collections::VecDeque;

fn word(c: Option<&u8>) -> bool { c.is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_') }
/// `label: value` with a label that promises a secret: how far it reaches, and how long the label is.
fn labelled(low: &str, from: usize) -> Option<(usize, usize)> {
    let rest = &low[from..];
    let key = rest.strip_prefix("api").map(|r| 3 + usize::from(r.starts_with(['_', '-']))).filter(|n| rest[*n..].starts_with("key")).map(|n| n + 3);
    let label = key.or_else(|| ["token", "secret", "password", "passwd", "authorization"].iter().find(|w| rest.starts_with(**w)).map(|w| w.len()))?;
    if word(rest.as_bytes().get(label)) { return None; }
    let value = rest[label..].trim_start_matches(js::is_space).strip_prefix([':', '='])?.trim_start_matches(js::is_space);
    let end = value.find(js::is_space).unwrap_or(value.len());
    (end > 0).then_some((rest.len() - value.len() + end, label))
}
fn bearer(low: &str, from: usize) -> Option<usize> {
    let rest = low[from..].strip_prefix("bearer")?;
    let value = rest.trim_start_matches(js::is_space);
    let n = value.bytes().take_while(|c| c.is_ascii_alphanumeric() || b"._~+/=-".contains(c)).count();
    (value.len() < rest.len() && n >= 8).then_some(low[from..].len() - value.len() + n)
}
/// Replaces what `find` recognizes at the start of a word. `find` answers its length and the text to put there.
fn replaced(text: &str, find: impl Fn(&str, usize) -> Option<(usize, String)>) -> String {
    let low = text.to_ascii_lowercase();
    let (mut out, mut at) = (String::with_capacity(text.len()), 0);
    while at < text.len() {
        let found = if at > 0 && word(low.as_bytes().get(at - 1)) { None } else { find(&low, at) };
        if let Some((n, put)) = found { out.push_str(&put); at += n; continue; }
        let n = text[at..].chars().next().map_or(1, char::len_utf8);
        out.push_str(&text[at..at + n]);
        at += n;
    }
    out
}
pub fn redact(text: &str) -> String {
    let text = replaced(text, |low, at| labelled(low, at).map(|(n, label)| (n, format!("{}=[redacted]", &text[at..at + label]))));
    replaced(&text, |low, at| bearer(low, at).map(|n| (n, "Bearer [redacted]".into())))
}
struct Entry { id: usize, command: String, exit: Option<i64>, session: Option<String>, at: Option<i64> }
impl Entry {
    fn outcome(&self) -> &'static str { match self.exit { None => "unknown", Some(0) => "success", Some(_) => "failure" } }
    fn json(&self) -> Value { json!({"id": self.id, "command": self.command, "exitCode": self.exit, "outcome": self.outcome(), "session": self.session, "at": self.at}) }
}
pub struct BlackBox { most: usize, entries: VecDeque<Entry>, dropped: usize }
impl BlackBox {
    /// Keeps the newest `most` commands; a thousand if None.
    pub fn new(most: Option<i64>) -> Res<Self> {
        let most = most.unwrap_or(1000);
        if most <= 0 { fail!("maxEntries must be a positive integer"); }
        Ok(Self { most: most as usize, entries: VecDeque::new(), dropped: 0 })
    }
    /// `exit` is a whole number, or null when none was recorded.
    pub fn record(&mut self, command: &str, exit: &Value, session: Option<&str>, at: Option<i64>) -> Res<Value> {
        let command = js::head(&redact(need(command, "record: command")?), 2000).to_owned();
        let exit = if exit.is_null() { None } else { match js::safe_int(exit) { None => fail!("record: exitCode must be an integer or null (unknown)"), n => n } };
        let e = Entry { id: self.dropped + self.entries.len() + 1, command, exit, session: session.map(str::to_owned), at };
        let told = e.json();
        self.entries.push_back(e);
        while self.entries.len() > self.most { self.entries.pop_front(); self.dropped += 1; }
        Ok(told)
    }
    pub fn search(&self, query: &str) -> Res<Vec<Value>> {
        let q = need(query, "search: query")?.to_lowercase();
        Ok(self.entries.iter().filter(|e| e.command.to_lowercase().contains(&q)).map(Entry::json).collect())
    }
    pub fn summary(&self) -> Value {
        let count = |outcome: &str| self.entries.iter().filter(|e| e.outcome() == outcome).count();
        json!({"total": self.entries.len(), "dropped": self.dropped, "success": count("success"), "failure": count("failure"), "unknown": count("unknown")})
    }
}
