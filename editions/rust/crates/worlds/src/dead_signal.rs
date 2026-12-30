//! dead_signal.gd: counts fixed text patterns in one note or in up to eight texts somebody chose. A
//! report holds counts, line numbers, labels and hashes, never a word of the text, and a match is a
//! place to read, not a finding. `utc` is the time in UTC as the engine writes it. Choosing the files
//! (dead_signal_panel.gd, scoped_text.gd) is not here.
use crate::{gd, gd::{int, text, whole}, profile::Profile, somnia::hash};
use liminal_base::{fail, json, pattern::Pattern, Fail, Map, Res, Value};
use std::sync::LazyLock;

pub const NOTE_LIMIT: usize = 32768;
pub const PATH_LIMIT: usize = 160;
pub const SET_LIMIT: usize = 8;
const LONG_LINE: usize = 100;
const LINES_KEPT: usize = 40;
const CHECK_LINE_CAP: usize = 64;
pub const METRICS: [&str; 6] = ["line_count", "headings", "todos", "fixmes", "long_lines", "assignment_lines"];
const LOCATED: [&str; 5] = ["headings", "todos", "fixmes", "long_lines", "assignment_lines"];
/// The name of these four patterns in a saved report.
pub const CHECK_SET: &str = "dead-signal-defensive-v1";
pub const CHECKS: [(&str, &str); 4] = [("credential_like", "A secret-like name given a quoted value"), ("runs_commands", "Runs a command or evaluates text as code"), ("plain_http", "Address that starts with http:// (not this computer)"), ("tls_off", "Turns off certificate checking")];

struct Rules { todo: Pattern, fixme: Pattern, heading: Pattern, assignment: Pattern, checks: [Pattern; 4] }
/// The original's patterns. It may look back for a letter that is not there; here that is a start of
/// the line or a letter that is allowed.
static RULES: LazyLock<Rules> = LazyLock::new(|| {
    const CALL: &str = r"(?:eval|exec|execSync|execFile|system|popen|spawn|spawnSync)[ \t]*\(";
    Rules {
        todo: Pattern::any_case(r"\bTODO\b"), fixme: Pattern::any_case(r"\bFIXME\b"),
        heading: Pattern::new(r"^#{1,6}[ \t]+[^ \t\n\r\u000b\u000c]"), assignment: Pattern::new(r"^(?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*="),
        checks: [
            Pattern::any_case(r#"(?:password|passwd|secret|token|api_?key|private_?key)[A-Za-z0-9_]*["']?(?:[ \t]*:[ \t]*[A-Za-z_][A-Za-z0-9_.]*)?[ \t]*(?::=|=|:)[ \t]*["'][^"'\r\n]{4,}["']"#),
            Pattern::new(&format!(r"^{CALL}|(?<=[^.\w]){CALL}|\bos\.(?:system|popen|exec[a-z]*|spawn[a-z]*)[ \t]*\(|\bOS\.(?:execute|execute_with_pipe|create_process|shell_open)[ \t]*\(|\bsubprocess\.|\bchild_process\b|\bnew[ \t]+Function[ \t]*\(|shell[ \t]*=[ \t]*True")),
            Pattern::any_case(r"\bhttp://(?!localhost\b|127\.0\.0\.1\b|\[::1\]|0\.0\.0\.0\b|www\.w3\.org/)"),
            Pattern::any_case(r"verify[ \t]*=[ \t]*False|rejectUnauthorized[ \t]*:[ \t]*false|NODE_TLS_REJECT_UNAUTHORIZED|InsecureSkipVerify|CERT_NONE|_create_unverified_context|TLSOptions\.client_unsafe|check_hostname[ \t]*=[ \t]*False|--insecure\b"),
        ],
    }
});
fn lines(body: &str) -> impl Iterator<Item = &str> { body.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)) }

fn selected<'a>(p: &'a Profile, title: &str) -> Res<&'a str> {
    let body = p.section("notes").get(title).filter(|_| !title.is_empty()).and_then(Value::as_str).ok_or(Fail::new("Choose one existing Archive note."))?;
    if body.len() > NOTE_LIMIT { fail!("Choose an Archive note up to 32 KiB."); }
    Ok(body)
}
pub const SCOPE: &str = "One Archive note. Count Markdown heading lines, TODO/FIXME markers, lines over 100 characters, and assignment-like lines. Save the counts, their line numbers and UTC time only.";
/// The fingerprint of a note as it is reviewed now.
pub fn preview(p: &Profile, title: &str) -> Res<String> { selected(p, title).map(|b| hash(json!(["dead-signal-text-review-v1", title, b]))) }
pub fn run(p: &mut Profile, title: &str, fingerprint: &str, utc: &str) -> Res<Value> {
    if fingerprint != preview(p, title)? { fail!("The selected note or its contents changed. Review a fresh preview."); }
    let report = count(selected(p, title)?, Some(utc));
    save(p, report)
}
/// A label is only a word of the report. It never opens a file.
fn label_fits(label: &str) -> bool {
    label.len() <= PATH_LIMIT && label.split('/').all(|part| !part.is_empty() && !part.starts_with('.') && !part.ends_with('.') && part.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)))
}
/// The hash of a chosen text and the fingerprint of this review.
pub fn preview_source(label: &str, body: &str) -> Res<(String, String)> {
    if !label_fits(label) { fail!("Enter a relative source label such as src/app.gd. No hidden folders, spaces or absolute paths."); }
    if body.is_empty() || body.len() > NOTE_LIMIT { fail!("Paste one nonempty text snapshot up to 32 KiB."); }
    let digest = gd::sha256(body);
    let proof = hash(json!(["dead-signal-source-v1", label, digest]));
    Ok((digest, proof))
}
pub fn run_source(p: &mut Profile, label: &str, body: &str, fingerprint: &str, utc: &str) -> Res<Value> {
    if fingerprint != preview_source(label, body)?.1 { fail!("The reviewed source label or snapshot changed. Preview it again."); }
    let mut report = count(body, Some(utc));
    checked(&mut report, label, body);
    save(p, report)
}
/// The fingerprint of several texts, each with its own label, approved together.
pub fn preview_set(files: &[(&str, &str)]) -> Res<String> {
    if files.is_empty() || files.len() > SET_LIMIT { fail!("Gather one to {SET_LIMIT} files."); }
    let mut parts = vec![json!("dead-signal-set-v1")];
    for (i, (label, body)) in files.iter().enumerate() {
        let (digest, _) = preview_source(label, body)?;
        if files[..i].iter().any(|f| f.0 == *label) { fail!("Two files have the label {label}. Give each its own."); }
        parts.push(json!([label, digest]));
    }
    Ok(hash(json!(parts)))
}
pub fn run_set(p: &mut Profile, files: &[(&str, &str)], fingerprint: &str, utc: &str) -> Res<Value> {
    if fingerprint != preview_set(files)? { fail!("The gathered files changed. Review the set again."); }
    let rows: Vec<Value> = files.iter().map(|(label, body)| { let mut r = count(body, None); checked(&mut r, label, body); r }).collect();
    let mut report = json!({"utc": format!("{utc}Z")});
    for key in METRICS { report[key] = json!(rows.iter().map(|r| int(&r[key])).sum::<i64>()); }
    report["files"] = json!(rows);
    save(p, report)
}
fn count(body: &str, utc: Option<&str>) -> Value {
    let mut sums = [0; 5];
    let mut places: [Vec<usize>; 5] = Default::default();
    let mut number = 0;
    if !body.is_empty() {
        for line in lines(body) {
            number += 1;
            let trimmed = gd::strip(line);
            let chars: Vec<char> = line.chars().collect();
            let found = [RULES.heading.test(trimmed) as usize, RULES.todo.all(&chars).len(), RULES.fixme.all(&chars).len(), (chars.len() > LONG_LINE) as usize, RULES.assignment.test(trimmed) as usize];
            for (i, n) in found.into_iter().enumerate() { sums[i] += n; if n > 0 && places[i].len() < LINES_KEPT { places[i].push(number); } }
        }
    }
    let mut report = json!({"line_count": number, "lines": LOCATED.iter().zip(&places).map(|(k, l)| (k.to_string(), json!(l))).collect::<Map<_, _>>()});
    for (k, n) in LOCATED.iter().zip(sums) { report[k] = json!(n); }
    if let Some(utc) = utc { report["utc"] = json!(format!("{utc}Z")); }
    report
}
/// Adds the label, the hash and the four patterns: line numbers only, none of the matched text.
fn checked(report: &mut Value, label: &str, body: &str) {
    let found: Map<String, Value> = CHECKS.iter().zip(&RULES.checks).map(|((id, _), rule)| {
        let at: Vec<usize> = lines(body).enumerate().filter(|(_, l)| rule.test(l)).map(|(i, _)| i + 1).collect();
        (id.to_string(), json!({"count": at.len(), "lines": at[..at.len().min(CHECK_LINE_CAP)]}))
    }).collect();
    report["source_label"] = json!(label);
    report["source_sha256"] = json!(gd::sha256(body));
    report["check_set"] = json!(CHECK_SET);
    report["checks"] = json!(found);
}
fn save(p: &mut Profile, report: Value) -> Res<Value> { p.set_value("dead_signal", "", report.clone()).map_err(|_| Fail::new("Could not save the DEAD SIGNAL report."))?; Ok(report) }

/// The last report, if every part of it is as this build writes it.
pub fn latest(p: &Profile) -> Option<Value> {
    let stored = p.state.get("dead_signal")?;
    let utc = stored.get("utc")?.as_str().filter(|u| gd::len(u) == 20 && u.ends_with('Z'))?;
    let Some(files) = stored.get("files") else {
        let mut report = restore(stored, &["utc", "check_set", "checks"])?;
        report["utc"] = json!(utc);
        return Some(report);
    };
    let files = files.as_array().filter(|f| !f.is_empty() && f.len() <= SET_LIMIT && gd::map(stored).len() == METRICS.len() + 2)?;
    let mut rows: Vec<Value> = vec![];
    for item in files {
        let row = restore(item, &["check_set", "checks"])?;
        // A set has the four patterns on every file or, from before there were any, on none.
        let whole = row.get("source_label").is_some() && row.get("lines").is_some() && rows.iter().all(|r| r["source_label"] != row["source_label"] && r.get("checks").is_some() == row.get("checks").is_some());
        if !whole { return None; }
        rows.push(row);
    }
    let mut report = json!({"utc": utc});
    for key in METRICS {
        let sum: i64 = rows.iter().map(|r| int(&r[key])).sum();
        if stored.get(key)?.as_f64()? != sum as f64 { return None; }
        report[key] = json!(sum);
    }
    report["files"] = json!(rows);
    Some(report)
}
/// A saved report that `latest` refuses. The next review replaces it, as it replaces any report.
pub fn unreadable(p: &Profile) -> bool { p.state.get("dead_signal").is_some_and(|s| *s != json!({})) && latest(p).is_none() }
/// The counts of one text, with its label, hash and lines if it had them.
fn restore(stored: &Value, besides: &[&str]) -> Option<Value> {
    if stored.as_object()?.keys().any(|k| !METRICS.contains(&k.as_str()) && !["lines", "source_label", "source_sha256"].contains(&k.as_str()) && !besides.contains(&k.as_str())) { return None; }
    let mut report = json!({});
    for key in METRICS { report[key] = json!(whole(stored.get(key), 0, NOTE_LIMIT as i64 + 1)?); }
    let total = int(&report["line_count"]);
    if ["headings", "long_lines", "assignment_lines"].iter().any(|k| int(&report[k]) > total) { return None; }
    // Line numbers in order, each once.
    let rising = |raw: &Value| { let mut last = 0; raw.as_array()?.iter().map(|v| { last = whole(Some(v), last + 1, total)?; Some(last) }).collect::<Option<Vec<i64>>>() };
    if let Some(lines) = stored.get("lines") {
        if lines.as_object()?.len() != LOCATED.len() { return None; }
        let mut kept = Map::new();
        for key in LOCATED {
            let (places, most) = (rising(lines.get(key)?)?, (int(&report[key]) as usize).min(LINES_KEPT));
            // One line can hold several TODOs, so those may be fewer. The others are one to a line.
            if places.len() > most || places.len() != most && (!matches!(key, "todos" | "fixmes") || places.is_empty()) { return None; }
            kept.insert(key.into(), json!(places));
        }
        report["lines"] = json!(kept);
    }
    if stored.get("source_label").is_some() || stored.get("source_sha256").is_some() {
        let (label, digest) = (stored.get("source_label")?.as_str()?, stored.get("source_sha256")?.as_str()?);
        if !label_fits(label) || digest.len() != 64 || !digest.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) { return None; }
        report["source_label"] = json!(label);
        report["source_sha256"] = json!(digest);
    }
    if stored.get("check_set").is_some() || stored.get("checks").is_some() {
        let checks = stored.get("checks")?.as_object().filter(|c| c.len() == CHECKS.len())?;
        if report.get("source_label").is_none() || text(stored, "check_set") != CHECK_SET { return None; }
        let mut kept = Map::new();
        for (id, _) in CHECKS {
            let entry = checks.get(id).filter(|e| gd::map(e).len() == 2)?;
            let (n, at) = (whole(entry.get("count"), 0, total)?, rising(entry.get("lines")?)?);
            if at.len() != (n as usize).min(CHECK_LINE_CAP) { return None; }
            kept.insert(id.into(), json!({"count": n, "lines": at}));
        }
        report["check_set"] = json!(CHECK_SET);
        report["checks"] = json!(kept);
    }
    Some(report)
}
/// The texts a report covers; none for a note, which has no label or hash.
pub fn covered(report: &Value) -> Vec<Value> {
    report.get("files").and_then(Value::as_array).cloned().unwrap_or_else(|| report.get("source_label").map(|_| report.clone()).into_iter().collect())
}
