//! abyssal.gd: citations. A line of a note of the Archive is kept as its number and the hash of the
//! note, with the person's own judgement. Nothing here checks whether a claim is true. `utc` is the
//! time in UTC as the engine writes it. That edition writes a report into a new folder; here it is text.
use crate::{exact_text, gd, gd::{int, text, whole}, profile::Profile, somnia::hash};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const NOTE_LIMIT: usize = 32768;
pub const TITLE_LIMIT: usize = 240;
pub const CLAIM_LIMIT: usize = 2000;
pub const MAX_CITATIONS: usize = 64;
pub const MATCH_LIMIT: usize = 10;
pub const CLAIM_TYPES: [&str; 3] = ["unknown", "inferred", "confirmed_in_source"];
const MAX_ID: i64 = 2147483646;
pub const UNREADABLE: &str = "The saved ABYSSAL citations use a format this build cannot read. None of them is listed, and nothing will be saved over them.";
const UNREAD: &str = "Citation storage could not be read.";
const NO_NOTE: &str = "Choose an existing Archive note within 32 KiB.";

fn fits(s: &str, limit: usize) -> bool { !s.is_empty() && s.len() <= limit }
fn one_line(s: &str) -> bool { !s.contains(['\n', '\r']) }
fn note<'a>(p: &'a Profile, title: &str) -> Option<&'a str> { p.section("notes").get(title).filter(|_| fits(title, TITLE_LIMIT)).and_then(Value::as_str) }
fn body<'a>(p: &'a Profile, title: &str) -> Option<&'a str> { note(p, title).filter(|b| b.len() <= NOTE_LIMIT) }
fn digest(title: &str, body: &str) -> String { hash(json!(["abyssal-archive-revision-v1", title, body])) }
/// The next number and the rows.
fn snapshot(p: &Profile) -> Option<(i64, Vec<Value>)> {
    let stored = p.state.get("abyssal")?.as_object()?;
    if stored.is_empty() { return Some((1, vec![])); }
    if stored.keys().any(|k| k != "next_id" && k != "rows") { return None; }
    let next = whole(stored.get("next_id"), 1, MAX_ID + 1)?;
    let rows = stored.get("rows")?.as_array().filter(|r| r.len() <= MAX_CITATIONS)?;
    let mut last = 0;
    for row in rows {
        last = whole(row.get("id"), last + 1, next - 1)?;
        let judged = row.get("assessment").map_or(Some("unknown"), Value::as_str).filter(|a| CLAIM_TYPES.contains(a))?;
        let line = row.get("line").map_or(Some(0), |l| whole(Some(l), 0, NOTE_LIMIT as i64 + 1))?;
        let hex = |d: &str| d.len() == 64 && d.strip_prefix(['+', '-']).unwrap_or(d).bytes().all(|b| b.is_ascii_hexdigit());
        let whole = fits(text(row, "note"), TITLE_LIMIT) && fits(text(row, "claim"), CLAIM_LIMIT) && (judged == "unknown" || line > 0) && hex(text(row, "digest")) && gd::len(text(row, "utc")) == 20 && text(row, "utc").ends_with('Z');
        if !whole { return None; }
    }
    Some((next, rows.clone()))
}
/// Saved citations this build cannot read whole. No citations yet is readable.
pub fn unreadable(p: &Profile) -> bool { snapshot(p).is_none() }

/// A new note for the Archive: its title and the fingerprint of what was reviewed.
pub fn preview_import(p: &Profile, title: &str, body: &str) -> Res<(String, String)> {
    let name = gd::strip(title);
    if !fits(name, TITLE_LIMIT) || !one_line(name) { fail!("Enter a single-line source title within 240 bytes."); }
    if !fits(body, NOTE_LIMIT) || gd::strip(body).is_empty() { fail!("Paste nonempty plain text within 32 KiB."); }
    if p.section("notes").contains_key(name) { fail!("Choose a new Archive title. Existing notes are not overwritten."); }
    Ok((name.into(), hash(json!(["abyssal-import-v1", name, body]))))
}
pub fn save_import(p: &mut Profile, title: &str, body: &str, fingerprint: &str) -> Res<()> {
    let (name, current) = preview_import(p, title, body)?;
    if current != fingerprint { fail!("The source changed. Review the text again."); }
    p.set_value("notes", &name, json!(body)).map_err(|_| Fail::new("Could not save the source."))
}
fn needle(fragment: &str) -> Res<Vec<char>> {
    let n = gd::strip(fragment);
    if !fits(n, 240) || !one_line(n) { fail!("Enter one line of text within 240 bytes to find."); }
    Ok(n.chars().collect())
}
/// The lines that hold a text, whatever its case: the number and at most sixty characters around it.
fn lines_with(body: &str, needle: &[char], limit: usize) -> Vec<(usize, String)> {
    body.split('\n').enumerate().filter_map(|(i, line)| {
        let line: Vec<char> = line.chars().collect();
        let at = gd::findn(&line, needle)?;
        Some((i + 1, line[at.saturating_sub(60)..(at + needle.len() + 60).min(line.len())].iter().collect()))
    }).take(limit).collect()
}
/// The first ten lines of a note with a text, and whether there are more.
pub fn find_evidence(p: &Profile, title: &str, fragment: &str) -> Res<(Vec<(usize, String)>, bool)> {
    let n = needle(fragment)?;
    let mut rows = lines_with(body(p, title).ok_or(Fail::new(NO_NOTE))?, &n, MATCH_LIMIT + 1);
    let more = rows.len() > MATCH_LIMIT;
    rows.truncate(MATCH_LIMIT);
    Ok((rows, more))
}
/// The same search over the parts of a file that is held and not saved: each part's text and the line
/// of the file it begins with. Every part with the text is counted, only the first lines are listed.
pub fn find_in_parts(parts: &[(&str, i64)], fragment: &str) -> Res<Value> {
    let n = needle(fragment)?;
    let (mut rows, mut counts) = (vec![], Map::new());
    for (i, (part, first)) in parts.iter().enumerate() {
        let found = lines_with(part, &n, usize::MAX);
        if found.is_empty() { continue; }
        counts.insert(i.to_string(), json!(found.len()));
        for (line, excerpt) in found.into_iter().take(MATCH_LIMIT - rows.len()) { rows.push(json!({"part": i, "line": line, "file_line": first + line as i64 - 1, "excerpt": excerpt.strip_suffix('\r').unwrap_or(&excerpt)})); }
    }
    Ok(json!({"ok": true, "needle": n.iter().collect::<String>(), "matches": rows, "counts": counts}))
}

/// What a citation would hold, the reviewed line, and the fingerprint of this review.
#[derive(Clone, Debug)]
pub struct Citation { pub claim: String, pub excerpt: String, pub fingerprint: String }
pub fn preview(p: &Profile, title: &str, claim: &str, assessment: &str, line: i64) -> Res<Citation> {
    let body = body(p, title).ok_or(Fail::new(NO_NOTE))?;
    let claim = gd::strip(claim);
    if !fits(claim, CLAIM_LIMIT) { fail!("Enter a claim between 1 and 2,000 bytes."); }
    if !CLAIM_TYPES.contains(&assessment) || line < 0 || line > NOTE_LIMIT as i64 + 1 { fail!("Choose an assessment and a valid source line."); }
    let excerpt = if line == 0 { "" } else { body.split('\n').nth(line as usize - 1).filter(|l| !gd::strip(l).is_empty()).ok_or(Fail::new("Choose an existing nonempty source line."))? };
    if assessment == "inferred" && line == 0 { fail!("An inference needs a supporting line number."); }
    if assessment == "confirmed_in_source" && (line == 0 || !excerpt.contains(claim)) { fail!("Confirmed in source requires the claim to be an exact quote on that line."); }
    Ok(Citation { claim: claim.into(), excerpt: excerpt.into(), fingerprint: hash(json!(["abyssal-citation-approval-v2", digest(title, body), claim, assessment, line])) })
}
pub fn save_citation(p: &mut Profile, title: &str, claim: &str, fingerprint: &str, assessment: &str, line: i64, utc: &str) -> Res<i64> {
    let c = preview(p, title, claim, assessment, line)?;
    if fingerprint != c.fingerprint { fail!("The source or claim changed. Review a fresh preview."); }
    let (id, mut rows) = snapshot(p).ok_or(Fail::new(UNREAD))?;
    if rows.len() >= MAX_CITATIONS || id > MAX_ID { fail!("Citation storage limit reached."); }
    rows.push(json!({"id": id, "note": title, "claim": c.claim, "assessment": assessment, "line": line, "digest": digest(title, body(p, title).unwrap_or("")), "utc": format!("{utc}Z")}));
    p.set_value("abyssal", "", json!({"next_id": id + 1, "rows": rows})).map_err(|_| Fail::new("Could not save the citation."))?;
    Ok(id)
}
/// The citations. A judgement stands only while the note is as it was reviewed; before that it is told
/// as the one that was `reviewed_assessment`.
pub fn citations(p: &Profile) -> Vec<Value> {
    snapshot(p).unwrap_or_default().1.iter().map(|row| {
        let title = text(row, "note");
        let status = match (note(p, title), body(p, title)) { (None, _) => "missing", (_, Some(b)) if digest(title, b) == text(row, "digest") => "current", _ => "changed" };
        let recorded = row.get("assessment").and_then(Value::as_str).unwrap_or("unknown");
        json!({"id": int(&row["id"]), "note": title, "claim": row["claim"], "utc": row["utc"], "status": status, "reviewed_assessment": recorded, "assessment": if status == "current" { recorded } else { "unknown" },
            "source_line": row.get("line").map_or(0, int), "source_revision_sha256": row["digest"]})
    }).collect()
}
pub fn report(p: &Profile) -> Value {
    let rows = citations(p);
    let of = |kind: &str| rows.iter().filter(|r| r["assessment"] == kind).cloned().collect::<Vec<_>>();
    json!({"version": 2, "verification": "Confirmed in source means the exact words appeared on the reviewed line, not that the claim is true. Inferred means a user interpretation. Changed and missing sources are reported as unknown.",
        "claims": {"confirmed_in_source": of("confirmed_in_source"), "inferred": of("inferred"), "unknown": of("unknown")}})
}
/// The text of the report, if it is still the one that was reviewed.
pub fn reviewed_report(p: &Profile, reviewed: &str) -> Res<String> {
    if p.read_only || !p.load_error.is_empty() { fail!("Only the writer of a readable profile can save a report."); }
    if unreadable(p) || exact_text::json(&report(p), "  ") != reviewed { fail!("Citations changed. Review a fresh report."); }
    Ok(reviewed.into())
}
pub fn remove_citation(p: &mut Profile, id: i64) -> Res<()> {
    let (next, mut rows) = snapshot(p).ok_or(Fail::new(UNREAD))?;
    let at = rows.iter().position(|r| int(&r["id"]) == id).ok_or(Fail::new("Citation not found."))?;
    rows.remove(at);
    p.set_value("abyssal", "", json!({"next_id": next, "rows": rows})).map_err(|_| Fail::new("Could not remove the citation."))
}
