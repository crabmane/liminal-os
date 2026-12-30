//! session_capture.gd: counts what is in one exported capture of Claude Code or Codex. The desktop's
//! own counter is core/session_import.rs. This one differs in what it says and in what the engine
//! reads as JSON (a comma behind the last entry, for one). Numbers, kinds and times come back, never a
//! prompt, an answer, a name, a path or an id. Neither program is started and nothing is kept.
use crate::{gd, scoped_text as files};
use liminal_base::{fail, json, Map, Res, Value};

/// The tool, the format's name, the program's name and the kinds of record it is known to write.
const FORMATS: [(&str, &str, &str, &[&str]); 2] = [
    ("claude", "claude-stream-jsonl", "Claude Code", &["system", "assistant", "user", "result", "stream_event"]),
    ("codex", "codex-exec-jsonl", "Codex", &["thread.started", "turn.started", "turn.completed", "turn.failed", "item.started", "item.updated", "item.completed", "error"]),
];
const MAX_BYTES: usize = 1 << 20;
const MAX_LINE: usize = 131072;
const MAX_RECORDS: usize = 5000;
const TOO_LARGE: &str = "The transcript exceeds the 1 MiB limit.";

pub fn read(path: &str, tool: &str) -> Res<Value> {
    if !files::absolute(path) || files::extension(path) != "jsonl" { fail!("Choose one local .jsonl file."); }
    if files::is_link(path) { fail!("This is a link to another file. Choose the file itself."); }
    let bytes = files::bytes(path, MAX_BYTES, TOO_LARGE)?;
    if bytes.len() > MAX_BYTES { fail!("{TOO_LARGE}"); }
    count(&bytes, tool)
}
/// The counts, or why there are none. What is wrong is told with its line number and none of its text.
pub fn count(bytes: &[u8], tool: &str) -> Res<Value> {
    let Some((_, format, label, types)) = FORMATS.iter().find(|f| f.0 == tool) else { fail!("Choose Claude Code or Codex.") };
    let claude = tool == "claude";
    let mut events = Map::new();
    let (mut total, mut unknown, mut timed, mut good, mut bad, mut marked) = (0, 0, 0, 0, 0, false);
    let (mut first, mut last): (Option<String>, Option<String>) = (None, None);
    let body = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    for (i, raw) in body.split(|b| *b == b'\n').enumerate().take_while(|_| !bytes.is_empty()) {
        let number = i + 1;
        if number > MAX_RECORDS || raw.len() > MAX_LINE { fail!("The transcript exceeds the line or record limit."); }
        // The mark that some editors put before UTF-8 text is not part of it.
        let raw = raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw);
        if raw.is_empty() { continue; }
        if raw.contains(&0) { fail!("Invalid JSONL record on line {number}."); }
        let Some(line) = gd::utf8(raw).map(gd::strip) else { fail!("The transcript is not UTF-8 on line {number}.") };
        if line.is_empty() { continue; }
        let Some(entry) = gd::parse(line) else { fail!("Invalid JSONL record on line {number}.") };
        let Some(kind) = entry.get("type").and_then(Value::as_str) else { fail!("Expected a typed JSONL event on line {number}.") };
        total += 1;
        if !types.contains(&kind) { unknown += 1; continue; }
        if claude && !gd::text(&entry, "session_id").is_empty() {
            let subtype = gd::text(&entry, "subtype");
            match (kind, entry.get("is_error").and_then(Value::as_bool)) {
                ("system", _) if subtype == "init" => marked = true,
                ("result", Some(wrong)) => { marked = true; if wrong { bad += 1; } else if subtype == "success" { good += 1; } }
                _ => {}
            }
        }
        let n = events.get(kind).and_then(Value::as_i64).unwrap_or(0);
        events.insert(kind.into(), json!(n + 1));
        let Some(time) = time(gd::text(&entry, "timestamp")) else { continue };
        timed += 1;
        // Written alike, times sort as text.
        if first.as_ref().is_none_or(|f| time < *f) { first = Some(time.clone()); }
        if last.as_ref().is_none_or(|l| time > *l) { last = Some(time); }
    }
    if events.is_empty() || claude && !marked { fail!("No supported {label} events found. Choose a {label} JSONL stdout capture."); }
    let mut found = json!({"format": format, "events": events, "unknownEvents": unknown, "totalEvents": total, "timestampCount": timed});
    if claude { found["successfulResults"] = json!(good); found["errorResults"] = json!(bad); }
    found["firstTimestamp"] = json!(first);
    found["lastTimestamp"] = json!(last);
    Ok(found)
}
/// A UTC time written out to the millisecond, or nothing when it is none.
fn time(s: &str) -> Option<String> {
    let b = s.as_bytes();
    if b.len() < 20 || !b[..19].iter().zip(b"0000-00-00T00:00:00").all(|(c, m)| if *m == b'0' { c.is_ascii_digit() } else { c == m }) { return None; }
    let part = s[19..].strip_suffix('Z')?;
    let ms = match part.strip_prefix('.') { Some(d) if (1..=3).contains(&d.len()) && d.bytes().all(|b| b.is_ascii_digit()) => d, None if part.is_empty() => "", _ => return None };
    let n = |from: usize, to: usize| s[from..to].parse::<u32>().unwrap_or(0);
    let (year, month, day) = (n(0, 4), n(5, 7), n(8, 10));
    let days = *[31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].get(month.checked_sub(1)? as usize)?;
    let leap = month == 2 && year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    (day >= 1 && day <= days + u32::from(leap) && n(11, 13) <= 23 && n(14, 16) <= 59 && n(17, 19) <= 59).then(|| format!("{}.{ms:0<3}Z", &s[..19]))
}
