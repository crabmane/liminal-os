//! Looks through one project's workspace for text that looks like a secret (src/core/secret-scan.js),
//! by the same rules as the file tools: links are not followed and .git is not read. A finding says
//! where and what kind, with at most the first three characters, and never the value.
use liminal_base::pattern::Pattern;
use liminal_base::plain::{listed, read_text, told};
use liminal_base::secrets::{secret_values, SECRETS};
use liminal_base::{files, js, json, Res, Value};
use std::path::Path;
use std::sync::LazyLock;

const PER_FILE: u64 = 1024 * 1024;
const MAX_FOUND: usize = 200;
const MAX_ENTRIES: usize = 20_000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Found { pub line: Option<usize>, pub kind: &'static str, pub hint: String }
/// `cut`: a limit stopped the look before the end. `unread`: files that were not read as text.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Scan { pub found: Vec<(String, Found)>, pub scanned: usize, pub unread: usize, pub cut: bool }
#[derive(Clone, Copy)]
pub struct Limits { pub files: usize, pub bytes: u64 }
impl Default for Limits { fn default() -> Self { Self { files: 2000, bytes: 20 * PER_FILE } } }
/// Never most of a short value.
fn hint(v: &str) -> String { js::cut(v, 3.min(js::len(v) / 3)) + "..." }

pub fn scan_text(text: &str) -> Vec<Found> {
    static HEADER: LazyLock<Pattern> = LazyLock::new(|| Pattern::new("-----BEGIN [A-Z ]*PRIVATE KEY-----"));
    let mut out = Vec::new();
    for (i, line) in text.split('\n').enumerate() {
        let had = out.len();
        let mut add = |kind, value: &str| out.push(Found { line: Some(i + 1), kind, hint: hint(value) });
        let all: Vec<char> = line.chars().collect();
        if HEADER.find(&all, 0).is_some() { add("private-key", "---"); continue; }
        for p in SECRETS.iter() { for f in p.all(&all) { add("key", &f.text(0, &all)); } }
        if out.len() > had { continue; }
        let start: Vec<char> = js::cut(line, 20_000).chars().collect();
        for (a, b) in secret_values(&start) { out.push(Found { line: Some(i + 1), kind: "assignment", hint: hint(&start[a..b].iter().collect::<String>()) }); }
    }
    out
}
struct Walk<'a> { base: &'a Path, limits: Limits, entries: usize, bytes: u64, out: Scan }
impl Walk<'_> {
    fn walk(&mut self, dir: &Path) {
        static KEPT_OUT: LazyLock<Pattern> = LazyLock::new(|| Pattern::any_case(r"^(\.env(\.(?!example$|sample$|template$).+)?|id_(rsa|dsa|ecdsa|ed25519)|.+\.(pem|pfx|p12)|credentials\.json)$"));
        let Ok(list) = listed(dir) else { self.out.unread += 1; return };
        for (name, kind) in list {
            if self.out.cut { return; }
            self.entries += 1;
            if self.entries > MAX_ENTRIES { self.out.cut = true; return; }
            if kind.is_symlink() || name == ".git" { continue; }
            let at = dir.join(&name);
            if kind.is_dir() { self.walk(&at); continue; }
            if !kind.is_file() { continue; }
            if self.out.scanned >= self.limits.files || self.bytes >= self.limits.bytes || self.out.found.len() >= MAX_FOUND { self.out.cut = true; return; }
            let file = at.strip_prefix(self.base).unwrap_or(&at).to_string_lossy().replace(std::path::MAIN_SEPARATOR, "/");
            if KEPT_OUT.test(&name) { self.out.found.push((file.clone(), Found { line: None, kind: "secret-file", hint: String::new() })); }
            self.out.scanned += 1;
            let Ok(r) = read_text(&at, PER_FILE.min(self.limits.bytes - self.bytes)) else { self.out.unread += 1; continue };
            self.bytes += r.size.min(PER_FILE);
            if r.cut { self.out.cut |= self.bytes >= self.limits.bytes; self.out.unread += 1; }
            for f in scan_text(&r.text) { if self.out.found.len() < MAX_FOUND { self.out.found.push((file.clone(), f)); } }
        }
    }
}
pub fn scan(root: &Path, limits: Limits) -> Res<Scan> {
    let base = files::real(root).map_err(|e| told(&e, "lstat", root.ancestors().take_while(|p| std::fs::symlink_metadata(p).is_err()).last().unwrap_or(root)))?; // the first part that is not there
    let mut w = Walk { base: &base, limits, entries: 0, bytes: 0, out: Scan::default() };
    w.walk(&base);
    Ok(w.out)
}
impl Scan {
    pub fn json(&self) -> Value {
        let found: Vec<Value> = self.found.iter().map(|(file, f)| json!({"file": file, "line": f.line, "kind": f.kind, "hint": f.hint})).collect();
        json!({"found": found, "scanned": self.scanned, "unread": self.unread, "cut": self.cut})
    }
}
