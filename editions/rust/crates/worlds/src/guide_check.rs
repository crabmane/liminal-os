//! guide_check.gd: Closing Shift's sample documentation check, the desktop's `stage` in core/sample.rs.
//! What differs from the desktop: the three samples and the Academy's three examples are fixed texts in
//! this file, at most twelve checks are kept, only the sample and the chosen guide are saved, and a
//! guide that does not fit is an empty answer and no failure. A patch is only shown. Saving one as a file
//! is left out; `may_save_patch` is the check made before.
use crate::{exact_text::is_number, gd, gd::text, profile::Profile, workbench::Workbench};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const SECTION: &str = "guide_checks";
pub const LIMIT: usize = 12;
pub const FULL: &str = "12 checks are kept. Clear them before the next one.";
const UNREADABLE: &str = "The saved guide checks cannot be read by this build, so they are left as they are.";
const STARTED: &str = "# Getting Started\n\nWalk from the atrium to the shop.\n";
type Docs = Map<String, Value>;
struct Sample { id: &'static str, label: &'static str, missing: &'static str, docs: &'static [(&'static str, &'static str)] }
const SAMPLES: [Sample; 3] = [
    Sample { id: "single", label: "Relay Electronics", missing: "docs/start.md", docs: &[("docs/getting-started.md", STARTED)] },
    Sample { id: "two", label: "After Hours Annex", missing: "docs/start.md", docs: &[("docs/getting-started.md", STARTED), ("docs/quick-start.md", "# Quick Start\n\nOpen the directory to find Customer Service.\n")] },
    Sample { id: "varied", label: "Directory Workshop", missing: "docs/old-directory.md", docs: &[("docs/orientation.md", STARTED), ("docs/repair-notes.md", "# Maintenance Notes\n\nFor the facilities team only.\n")] },
];
/// An example: its ID and name, the text, its guides, and what the check must make of it: the whole text
/// it must propose, if any, its verdict and how many links lead nowhere.
type Example = (&'static str, &'static str, &'static str, &'static [(&'static str, &'static str)], Option<&'static str>, &'static str, usize);
const HOLDOUTS: [Example; 3] = [
    ("observatory-renamed-guide", "A renamed guide", "# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/retired.md)\n", &[("docs/status.md", "# Status\n"), ("docs/visitor-orientation.md", "# Quick Start\n")],
        Some("# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/visitor-orientation.md)\n"), "review", 1),
    ("greenhouse-ambiguous-guides", "Two guides that fit", "# Greenhouse\n\n[Entry](docs/retired.md)\n", &[("docs/house-a.md", "# Getting Started\n"), ("docs/house-b.md", "# Quick Start\n")], None, "choice", 1),
    ("weather-station-multiple-missing", "Two links that lead nowhere", "# Weather station\n\n[Reset](docs/retired-reset.md)\n[Prep](docs/retired-prep.md)\n", &[("docs/walkthrough.md", "# Getting Started\n")], None, "blocked", 2),
];
fn docs(of: &[(&str, &str)]) -> Docs { of.iter().map(|(k, v)| ((*k).into(), json!(v))).collect() }
fn sample(id: &str) -> Option<&'static Sample> { SAMPLES.iter().find(|s| s.id == id) }
pub fn is_sample(id: &str) -> bool { sample(id).is_some() }
pub fn label(id: &str) -> &'static str { sample(id).map_or("", |s| s.label) }
pub fn guides(id: &str) -> Docs { sample(id).map_or_else(Docs::new, |s| docs(s.docs)) }
pub fn readme(id: &str) -> String { format!("# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist]({})\n", sample(id).map_or("", |s| s.missing)) }

/// A guide's address at the start of a text: how many letters it takes.
fn address(s: &[char]) -> Option<usize> {
    let rest = s.strip_prefix(&['d', 'o', 'c', 's', '/'][..])?;
    if !rest.first()?.is_ascii_lowercase() { return None; }
    let n = rest[1..].iter().take_while(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || **c == '-').count();
    (n <= 60 && rest[1 + n..].starts_with(&['.', 'm', 'd', ')'])).then_some(5 + 1 + n + 3)
}
/// Every link to a guide, with its line, whether the guide is there, and where its address starts. A
/// picture is no link.
pub fn links(text: &str, docs: &Docs) -> Vec<Value> {
    let mut out = vec![];
    for (i, line) in text.split('\n').enumerate() {
        let s: Vec<char> = line.chars().collect();
        let mut at = 0;
        while at < s.len() {
            let found = (s[at] == '[' && (at == 0 || s[at - 1] != '!')).then(|| s[at + 1..].iter().position(|c| *c == ']')).flatten()
                .filter(|n| *n > 0 && s.get(at + n + 2) == Some(&'(')).map(|n| at + n + 3).and_then(|from| Some((from, address(&s[from..])?)));
            let Some((from, n)) = found else { at += 1; continue };
            let target: String = s[from..from + n].iter().collect();
            out.push(json!({"line": i + 1, "target": target, "exists": docs.contains_key(&target), "offset": from}));
            at = from + n + 1;
        }
    }
    out
}
fn titled(guide: &Value) -> bool {
    let first = guide.as_str().unwrap_or("").split('\n').next().unwrap_or("");
    ["# Getting Started", "# Quick Start"].iter().any(|t| first.strip_prefix(t).is_some_and(|r| r.chars().all(|c| matches!(c, ' ' | '\t'..='\r'))))
}
fn gone(links: &[Value]) -> Vec<&Value> { links.iter().filter(|l| l["exists"] != true).collect() }
/// The verdict on one text and its guides: "review" with a patch, "choice" when several guides fit and
/// none was chosen, or "blocked". Nothing for a chosen guide that does not fit.
pub fn stage(text: &str, docs: &Docs, choice: Option<&str>) -> Option<Value> {
    let before = links(text, docs);
    let mut candidates: Vec<&String> = docs.iter().filter(|(_, d)| titled(d)).map(|(k, _)| k).collect();
    candidates.sort();
    let mut staged = json!({"before": before, "after": null, "candidates": candidates, "patch": null, "proposed": null, "status": "blocked"});
    let broken = gone(&before);
    if broken.len() != 1 || candidates.is_empty() { return Some(staged); }
    if choice.is_some_and(|c| !candidates.iter().any(|k| *k == c)) { return None; }
    if candidates.len() > 1 && choice.is_none() { staged["status"] = json!("choice"); return Some(staged); }
    let target = choice.unwrap_or(candidates[0]);
    let at = gd::int(&broken[0]["line"]) as usize - 1;
    let mut lines: Vec<String> = text.split('\n').map(String::from).collect();
    let old = lines[at].clone();
    let (from, n) = (gd::int(&broken[0]["offset"]) as usize, gd::len(gd::text(broken[0], "target")));
    lines[at] = old.chars().take(from).chain(target.chars()).chain(old.chars().skip(from + n)).collect();
    let proposed = lines.join("\n");
    let after = links(&proposed, docs);
    let whole = after.len() == before.len() && gone(&after).is_empty();
    staged["after"] = json!(after);
    if !whole { return Some(staged); }
    let lead = if at > 0 { format!(" {}\n", lines[at - 1]) } else { String::new() };
    let tail = if at + 1 < lines.len() - 1 { format!(" {}\n", lines[at + 1]) } else { String::new() };
    let above = usize::from(at > 0);
    let span = format!("{},{}", at + 1 - above, above + usize::from(!tail.is_empty()) + 1);
    staged["patch"] = json!(format!("diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -{span} +{span} @@\n{lead}-{old}\n+{}\n{tail}", lines[at]));
    staged["proposed"] = json!(proposed);
    staged["status"] = json!("review");
    Some(staged)
}
/// What the check makes of one of the three samples before anything is chosen.
pub fn sampled(id: &str, choice: Option<&str>) -> Option<Value> { stage(&readme(id), &guides(id), choice) }
/// The check itself, held to three examples whose answers are written above. Nothing is saved.
pub fn holdouts() -> Vec<Value> {
    HOLDOUTS.iter().map(|(id, label, text, guides, expected, status, missing)| {
        let made = stage(text, &docs(guides), None).unwrap_or_default();
        let ok = made["status"] == *status && made["before"].as_array().is_some_and(|b| gone(b).len() == *missing) && made["proposed"].as_str() == *expected && made["patch"].is_null() == expected.is_none();
        json!({"id": id, "label": label, "status": made["status"], "ok": ok})
    }).collect()
}

/// Every saved check, newest first, with its evidence.
pub fn view(p: &Profile) -> Res<Vec<Value>> {
    let rows = rows(p).ok_or(Fail::new(UNREADABLE))?;
    Ok(rows.iter().rev().map(|row| {
        let mut made = row.clone();
        for (k, v) in gd::map(&sampled(text(row, "sample"), row["choice"].as_str()).unwrap_or_default()) { made[k] = v.clone(); }
        made["chosen"] = rows.iter().rfind(|r| r["parent"] == row["id"]).map_or(Value::Null, |r| r["id"].clone());
        made
    }).collect())
}
pub fn run(p: &mut Profile, w: &Workbench, sample: &str) -> Res<i64> {
    if !is_sample(sample) { fail!("Choose one of the samples."); }
    add(p, w, sample, None)
}
/// A guide for a check that found several. Asking for the same one again changes nothing.
pub fn choose(p: &mut Profile, w: &Workbench, id: i64, guide: &str) -> Res<i64> {
    let checks = view(p)?;
    let Some(row) = checks.iter().find(|r| r["id"] == id && r["status"] == "choice" && r["candidates"].as_array().is_some_and(|c| c.iter().any(|g| g == guide))) else { fail!("That choice does not match this check.") };
    if let Some(later) = checks.iter().find(|r| r["parent"] == id) { if later["choice"] == guide { return Ok(gd::int(&later["id"])); } fail!("A different choice was already saved."); }
    let sample = text(row, "sample").to_owned();
    add(p, w, &sample, Some((id, guide)))
}
/// Whether a text is still exactly the patch of a saved check.
pub fn may_save_patch(p: &Profile, id: i64, reviewed: &str) -> Res<()> {
    if view(p)?.iter().any(|r| r["id"] == id && r["patch"] == reviewed) { Ok(()) } else { fail!("This patch is not the one of a saved check.") }
}
/// Clears the checks, together with other parts of the profile that name them.
pub fn clear(p: &mut Profile, mut others: Vec<(&str, Value)>) -> Res<()> {
    if rows(p).is_none() { fail!("{UNREADABLE}"); }
    others.push((SECTION, json!({"checks": []})));
    p.set_values(others).map_err(|_| Fail::new("Could not save the checks."))
}
fn add(p: &mut Profile, w: &Workbench, sample: &str, chosen: Option<(i64, &str)>) -> Res<i64> {
    if rows(p).is_some() && w.paused() { fail!("Dispatch is paused. Resume it on the task board first."); }
    let (id, made) = another(p, sample, chosen)?;
    p.set_value(SECTION, "", made).map_err(|_| Fail::new("Could not save the check."))?;
    Ok(id)
}
/// The checks with one more at their end, to be saved together with another part, and its number.
pub fn another(p: &Profile, sample: &str, chosen: Option<(i64, &str)>) -> Res<(i64, Value)> {
    let mut rows = rows(p).ok_or(Fail::new(UNREADABLE))?;
    if rows.len() >= LIMIT { fail!("{FULL}"); }
    let id = rows.len() as i64 + 1;
    rows.push(json!({"id": id, "sample": sample, "parent": chosen.map(|c| c.0), "choice": chosen.map(|c| c.1)}));
    Ok((id, json!({"checks": rows})))
}
/// A checked copy of what is saved, oldest first, or nothing when it cannot be read.
fn rows(p: &Profile) -> Option<Vec<Value>> {
    let Some(raw) = p.state.get(SECTION) else { return Some(vec![]) };
    let saved = raw.get("checks")?.as_array()?;
    if gd::map(raw).len() != 1 || saved.len() > LIMIT { return None; }
    let mut rows: Vec<Value> = vec![];
    for s in saved {
        let id = rows.len() as i64 + 1;
        let sample = text(s, "sample");
        if gd::map(s).len() != 4 || !is_number(s.get("id"), id) || !is_sample(sample) { return None; }
        let (parent, choice) = (s.get("parent")?, s.get("choice")?);
        let mut named = Value::Null;
        if !parent.is_null() || !choice.is_null() {
            named = rows.iter().find(|r| is_number(Some(parent), gd::int(&r["id"])) && r["sample"] == sample && r["parent"].is_null())?["id"].clone();
            if rows.iter().any(|r| r["parent"] == named) || sampled(sample, None)?["status"] != "choice" { return None; }
            sampled(sample, Some(choice.as_str()?))?;
        }
        rows.push(json!({"id": id, "sample": sample, "parent": named, "choice": choice}));
    }
    Some(rows)
}
