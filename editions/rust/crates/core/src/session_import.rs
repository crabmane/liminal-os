//! What a saved Claude Code or Codex output file holds, counted (src/core/session-import.js). Only
//! event types, counts and times are read out of it, never its text, and nothing in it is replayed.
use liminal_base::{clock, fail, files, js, json, Fail, Map, Res, Value};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

struct Format { id: &'static str, label: &'static str, types: &'static [&'static str], claude: bool }
const CODEX: Format = Format { id: "codex-exec-jsonl", label: "Codex", claude: false,
    types: &["thread.started", "turn.started", "turn.completed", "turn.failed", "item.started", "item.updated", "item.completed", "error"] };
const CLAUDE: Format = Format { id: "claude-stream-jsonl", label: "Claude Code", claude: true, types: &["system", "assistant", "user", "result", "stream_event"] };
fn format(provider: &Value) -> Res<&'static Format> {
    match provider.as_str() { Some("codex") => Ok(&CODEX), Some("claude") => Ok(&CLAUDE), _ => fail!("Choose Claude Code or Codex.") }
}
pub fn provider_label(provider: &Value) -> Res<&'static str> { Ok(format(provider)?.label) }

const MAX_BYTES: u64 = 1_048_576;
const MAX_LINE_BYTES: usize = 131_072;
const MAX_RECORDS: usize = 5_000;

/// `2026-01-31T10:20:30Z`, with up to three decimals. Other forms are not counted as times.
fn timestamp(v: &Value) -> Option<i64> {
    let text = v.as_str()?.strip_suffix('Z')?;
    let (seconds, decimals) = match text.split_once('.') { Some((s, d)) if (1..=3).contains(&d.len()) && d.bytes().all(|c| c.is_ascii_digit()) => (s, d), Some(_) => return None, None => (text, "") };
    clock::from_iso(&format!("{seconds}.{decimals:0<3}Z"))
}
fn aggregate(bytes: &[u8], format: &Format) -> Res<Value> {
    let mut events = Map::new();
    let (mut marker, mut good, mut bad, mut unknown, mut total) = (false, 0, 0, 0, 0);
    let mut times = Vec::new();
    let ended = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    for (i, line) in ended.split(|b| *b == b'\n').enumerate().filter(|_| !bytes.is_empty()) {
        let n = i + 1;
        if n > MAX_RECORDS || line.len() > MAX_LINE_BYTES { fail!("The transcript exceeds the line or record limit."); }
        let Ok(line) = std::str::from_utf8(line).map(js::trim) else { fail!("The transcript is not UTF-8 on line {n}.") };
        if line.is_empty() { continue; }
        let entry = js::parse(line).ok_or_else(|| Fail::new(format!("Invalid JSONL record on line {n}.")))?;
        let Some(kind) = entry.get("type").and_then(Value::as_str) else { fail!("Expected a typed JSONL event on line {n}.") };
        total += 1;
        if !format.types.contains(&kind) { unknown += 1; continue; }
        if format.claude && entry["session_id"].as_str().is_some_and(|s| !s.is_empty()) {
            let failed = entry["is_error"].as_bool().filter(|_| kind == "result");
            marker |= failed.is_some() || kind == "system" && entry["subtype"] == "init";
            match failed { Some(true) => bad += 1, Some(false) if entry["subtype"] == "success" => good += 1, _ => {} }
        }
        let count = events.get(kind).and_then(Value::as_i64).unwrap_or(0) + 1;
        events.insert(kind.into(), count.into());
        times.extend(timestamp(&entry["timestamp"]));
    }
    if events.is_empty() || format.claude && !marker { fail!("No supported {0} events found. Choose a {0} JSONL stdout capture.", format.label); }
    let mut out = json!({"format": format.id, "events": events, "unknownEvents": unknown, "totalEvents": total, "timestampCount": times.len()});
    if format.claude { out["successfulResults"] = good.into(); out["errorResults"] = bad.into(); }
    out["firstTimestamp"] = times.iter().min().map(|t| clock::iso(*t)).into();
    out["lastTimestamp"] = times.iter().max().map(|t| clock::iso(*t)).into();
    Ok(out)
}
fn is_jsonl(p: &Path) -> bool { p.extension().is_some_and(|e| e.eq_ignore_ascii_case("jsonl")) }
fn is_remote(p: &Path) -> bool { p.to_string_lossy().starts_with(['/', '\\']) && p.to_string_lossy()[1..].starts_with(['/', '\\']) }
#[cfg(unix)]
fn same_file(a: &fs::Metadata, b: &fs::Metadata) -> bool { use std::os::unix::fs::MetadataExt; (a.ino(), a.dev()) == (b.ino(), b.dev()) }
#[cfg(not(unix))]
fn same_file(_: &fs::Metadata, _: &fs::Metadata) -> bool { true }

fn read_picked(picked: &Path) -> Res<Vec<u8>> {
    let gone = |_| Fail::new("The selected transcript could not be read.");
    let source = fs::symlink_metadata(picked).map_err(gone)?;
    if !source.is_file() || files::links(&source) != 1 { fail!("Choose a regular local JSONL file."); }
    let real: PathBuf = files::real(picked).map_err(gone)?;
    if is_remote(&real) || !is_jsonl(&real) { fail!("Choose a regular local JSONL file."); }
    if source.len() > MAX_BYTES { fail!("The transcript exceeds the 1 MiB limit."); }
    let file = fs::File::open(&real).map_err(gone)?;
    let unchanged = |m: &fs::Metadata| m.is_file() && files::links(m) == 1 && same_file(&source, m) && m.len() == source.len() && m.modified().ok() == source.modified().ok();
    let before = unchanged(&file.metadata().map_err(gone)?);
    let mut bytes = Vec::new();
    if before { (&file).take(source.len() + 1).read_to_end(&mut bytes).map_err(gone)?; }
    if !before || bytes.len() as u64 != source.len() || !unchanged(&file.metadata().map_err(gone)?) { fail!("The selected transcript changed; try selecting it again."); }
    Ok(bytes)
}
/// Counts the file the person picked. `approved` must be true itself.
pub fn import(picked: &Value, approved: &Value, provider: &Value) -> Res<Value> {
    if *approved != true { fail!("Approve a metadata-only import first."); }
    let path = picked.as_str().filter(|p| !p.contains('\0')).map(Path::new).filter(|p| p.is_absolute() && !is_remote(p) && is_jsonl(p));
    let Some(path) = path else { fail!("Choose a local .jsonl transcript in the file picker.") };
    let bytes = read_picked(path)?;
    aggregate(&bytes, format(provider)?)
}
