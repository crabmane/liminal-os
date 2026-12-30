//! research.gd: the Research Lab, four experiments on fixed samples, the desktop's of core/colony_research.rs.
//! What differs from the desktop: only which result was made and which was kept is saved, inside the profile,
//! and the evidence is worked out again; no time is measured; and a kept transit layout is used in one place,
//! the garden shortcut. An experiment reads and writes nothing of the person's and starts no model or task.
use crate::{exact_text::is_number, gd, profile::Profile};
use liminal_base::{fail, ids, json, Fail, Map, Res, Value};

pub const SECTION: &str = "research_lab";
const VERSION: i64 = 1;
pub const UNREADABLE: &str = "The saved research uses a format this build cannot read. Nothing was changed.";
pub const CHANGED: &str = "The research result changed. Open the current result first.";
/// ID, title, what a kept result is, what the experiment touches, and words to copy.
const PROGRAMS: [(&str, &str, &str, &str, Option<&str>); 4] = [
    ("memory", "Memory retrieval", "Archive search preset", "Ten fixed questions against ten made-up lines, ranked by the words they share. Your Archive is not read.", None),
    ("automation", "Automation recovery", "Review-gated workflow recipe", "A scratch list meets missing, unapproved and repeated requests, and one interrupted after its effect. Nothing is sent.",
        Some("Manual trigger only. Review the requested input before work; after an interruption, inspect the receipt before retrying. Never repeat an external action automatically.")),
    ("transit", "Transit layout", "Botanical ⇄ Hypernet walking shortcut (simulation)", "The same six simulated trips on two layouts, by distance and by who passes through. The mall's own layout stays as it is.", None),
    ("crew", "Crew review", "Reviewer pairing checklist", "Fixed review tags check five made-up issues. These are checklists, not the work of an agent.",
        Some("Reviewer A: check both original and renamed links. Reviewer B: check heading order, table of contents and review ownership. Compare findings before accepting.")),
];
/// A line's name, its words, and what is asked about it.
const SOURCES: [(&str, &str, &str); 10] = [
    ("directory", "brass directory maps mall fountain", "brass directory"), ("plant", "violet orchid garden lamp", "violet orchid"), ("elevator", "freight elevator safety schedule", "freight elevator"),
    ("marker", "garden fountain afterhours switch", "garden fountain"), ("poster", "midnight cinema poster train", "midnight cinema"), ("manual", "elevator brass lock inspection", "brass lock"),
    ("dome", "planetarium skylight shutter wiring", "planetarium skylight"), ("tickets", "transit punched ticket silver", "punched ticket"), ("transfer", "glass shuttle transfer hours", "glass shuttle"), ("bridge", "service bridge west platform", "service bridge"),
];
const ISSUES: [(&str, &str, &str); 5] = [("link", "README contains a link to a removed guide", "links"), ("heading", "The guide skips an outline level", "structure"), ("owner", "A change has no designated reviewer", "ownership"), ("stale", "A cross-reference points to a renamed file", "links"), ("toc", "The index and outline disagree", "structure")];
type Way = (&'static str, &'static str, i64);
/// The last one is the garden shortcut.
const WALKS: [Way; 5] = [("residential", "nexus", 5), ("botanical", "nexus", 6), ("hypernet", "nexus", 5), ("residential", "botanical", 4), ("botanical", "hypernet", 3)];
const TRIPS: [(&str, &str); 6] = [("residential", "hypernet"), ("botanical", "hypernet"), ("botanical", "hypernet"), ("hypernet", "residential"), ("botanical", "nexus"), ("hypernet", "botanical")];

/// Every program with its current result and the kept one, each with its evidence. Saves nothing.
pub fn view(p: &Profile) -> Res<Vec<Value>> {
    let rows = rows(p).ok_or(Fail::new(UNREADABLE))?;
    Ok(PROGRAMS.iter().map(|(id, title, artifact, scope, copy)| {
        let mut program = json!({"title": title, "artifact": artifact, "scope": scope, "id": id, "report": {}, "kept": {}});
        if let Some(copy) = copy { program["copy"] = json!(copy); }
        for part in ["report", "kept"] {
            let Some(made) = rows.get(*id).and_then(|r| r.get(part)) else { continue };
            program[part] = evidence(id);
            for (k, v) in gd::map(made) { program[part][k] = v.clone(); }
        }
        program
    }).collect())
}
/// Where the garden shortcut leads from this district while the transit layout is kept, or nothing.
pub fn shortcut(p: &Profile, district: &str) -> &'static str {
    if !rows(p).is_some_and(|r| r.get("transit").is_some_and(|t| t.get("kept").is_some())) { return ""; }
    match district { "botanical" => "hypernet", "hypernet" => "botanical", _ => "" }
}
/// Makes a result. A kept one stays until it is rolled back or another is kept.
pub fn run(p: &mut Profile, id: &str) -> Res<()> { change(p, id, |row| { row.insert("report".into(), json!({"id": ids::hex(8), "version": VERSION})); true }) }
fn is(row: &Map<String, Value>, part: &str, result: &str) -> bool { row.get(part).is_some_and(|m| m["id"] == result) }
pub fn keep(p: &mut Profile, id: &str, result: &str) -> Res<()> { change(p, id, |row| { let here = is(row, "report", result); if here { let made = row["report"].clone(); row.insert("kept".into(), made); } here }) }
pub fn discard(p: &mut Profile, id: &str, result: &str) -> Res<()> { change(p, id, |row| is(row, "report", result) && row.shift_remove("report").is_some()) }
pub fn roll_back(p: &mut Profile, id: &str, result: &str) -> Res<()> { change(p, id, |row| is(row, "kept", result) && row.shift_remove("kept").is_some()) }

/// One case: its name, where it comes from, what was expected, what came of it, and whether that is right.
struct Case { label: String, source: Option<&'static str>, expected: Option<&'static str>, hits: Vec<String>, ok: bool }
fn case(label: impl Into<String>, hits: Vec<String>, ok: bool) -> Case { Case { label: label.into(), source: None, expected: None, hits, ok } }
/// What an experiment finds: two ways of doing one thing, and every case of both.
pub fn evidence(id: &str) -> Value {
    match id {
        "memory" => compare("Top result", "Top three results", &retrieval(1), &retrieval(3)),
        "automation" => compare("Naive retry", "Reviewed + idempotent retry", &retries(false), &retries(true)),
        "transit" => compare("Original concourse", "Garden shortcut", &walks(&WALKS[..4]), &walks(&WALKS)),
        "crew" => {
            let (one, pair) = (review(&["links"]), review(&["links", "structure", "ownership"]));
            let mut found = compare("One reviewer: links", "Pair: links + structure + ownership", &one, &pair);
            let missed = |l: &[Case]| format!("{} issues missed", l.iter().filter(|c| !c.ok).count());
            let row = json!({"label": "Review effort (scripted)", "source": null, "expected": null, "baseline": ["5 criterion checks", missed(&one)], "variant": ["15 criterion checks across two roles", missed(&pair)], "baseline_ok": null, "variant_ok": null});
            if let Some(cases) = found["cases"].as_array_mut() { cases.push(row); }
            found
        }
        _ => json!({}),
    }
}
fn compare(baseline: &str, variant: &str, first: &[Case], second: &[Case]) -> Value {
    let passed = |l: &[Case]| l.iter().filter(|c| c.ok).count();
    let cases: Vec<Value> = first.iter().zip(second).map(|(a, b)| json!({"label": a.label, "source": a.source, "expected": a.expected, "baseline": a.hits, "variant": b.hits, "baseline_ok": a.ok, "variant_ok": b.ok})).collect();
    json!({"baseline": baseline, "variant": variant, "baseline_passed": passed(first), "variant_passed": passed(second), "cases": cases})
}
/// `is_equal_approx`.
fn close(a: f64, b: f64) -> bool { a == b || (a - b).abs() < (0.00001 * a.abs()).max(0.00001) }
/// The ten questions, each answered with at most `limit` of the ten lines. The rank is the one the desktop's
/// index gives (BM25 with k1 1.2 and b 0.75), and equal lines go by name.
fn retrieval(limit: usize) -> Vec<Case> {
    let n = SOURCES.len() as f64;
    let length = SOURCES.iter().map(|s| s.1.split(' ').count()).sum::<usize>() as f64 / n;
    SOURCES.iter().map(|(wanted, source, asked)| {
        let mut ranked: Vec<(f64, &str)> = vec![];
        for (name, line, _) in SOURCES {
            let words: Vec<&str> = line.split(' ').collect();
            let mut score = 0.0;
            for word in asked.split(' ') {
                let here = words.iter().filter(|w| **w == word).count() as f64;
                if here == 0.0 { continue; }
                let lines = SOURCES.iter().filter(|s| s.1.split(' ').any(|w| w == word)).count() as f64;
                let weight = ((n - lines + 0.5) / (lines + 0.5)).ln().max(0.000001);
                score += weight * here * 2.2 / (here + 1.2 * (0.25 + 0.75 * words.len() as f64 / length));
            }
            if score > 0.0 { ranked.push((score, name)); }
        }
        gd::sort(&mut ranked, |a, b| if close(a.0, b.0) { a.1 < b.1 } else { a.0 > b.0 });
        let hits: Vec<String> = ranked.iter().take(limit).map(|r| r.1.into()).collect();
        Case { label: (*asked).into(), source: Some(source), expected: Some(wanted), ok: hits.iter().any(|h| h == wanted), hits }
    }).collect()
}
/// Six requests against a scratch list of effects, that never leaves this function: what is asked for, the
/// input, whether it is approved, whether it is interrupted, and whether that is right.
fn retries(gated: bool) -> Vec<Case> {
    let mut effects: Vec<String> = vec![];
    let mut rows = vec![];
    for (label, input, approved, broken, ok) in [("Valid input", "a", true, false, true), ("Missing input", "", true, false, true), ("Unapproved input", "b", false, false, gated), ("Interrupted after simulated effect", "c", true, true, true), ("Retry same fixture", "c", true, false, true), ("Duplicate approval", "a", true, false, true)] {
        let mut said = if broken { "Interrupted after effect" } else { "Complete" };
        if input.is_empty() { said = "Invalid input: no effect"; }
        else if gated && !approved { said = "Held for review"; }
        else if !gated { effects.push(format!("{input}:{}", effects.len())); }
        else if !effects.iter().any(|e| e == input) { effects.push(input.into()); }
        rows.push(case(label, vec![said.into()], ok));
    }
    rows.push(case("Unique effects", vec![format!("{} writes total; expected 2", effects.len())], effects.len() == 2));
    rows
}
/// The six trips, each by its shortest way, in tiles.
fn walks(ways: &[Way]) -> Vec<Case> {
    let mut rows = vec![];
    let mut passed: Map<String, Value> = Map::new();
    let mut tiles = 0;
    for (from, to) in TRIPS {
        let mut open: Vec<(i64, Vec<&str>)> = vec![(0, vec![from])];
        let mut seen: Vec<&str> = vec![];
        while let Some(nearest) = (0..open.len()).min_by_key(|i| open[*i].0) {
            let (walked, path) = open.remove(nearest);
            let at = path[path.len() - 1];
            if seen.contains(&at) { continue; }
            seen.push(at);
            if at == to {
                for place in &path[1..path.len() - 1] { let n = passed.get(*place).map_or(0, gd::int); passed.insert((*place).into(), json!(n + 1)); }
                tiles += walked;
                rows.push(case(format!("{from} to {to}"), vec![path.join(" → "), format!("{walked} tiles")], true));
                break;
            }
            for (a, b, n) in ways { if let Some(next) = if at == *a { Some(*b) } else if at == *b { Some(*a) } else { None } { open.push((walked + n, [&path[..], &[next]].concat())); } }
        }
    }
    let most = passed.values().map(gd::int).max().unwrap_or(0);
    rows.push(case("Shift totals", vec![format!("{tiles} walking tiles"), format!("Peak intermediate footfall: {most}")], true));
    rows
}
fn review(kinds: &[&str]) -> Vec<Case> {
    ISSUES.iter().map(|(label, source, kind)| { let ok = kinds.contains(kind); Case { label: (*label).into(), source: Some(source), expected: Some(kind), hits: if ok { vec![(*kind).into()] } else { vec![] }, ok } }).collect()
}

fn change(p: &mut Profile, id: &str, act: impl FnOnce(&mut Map<String, Value>) -> bool) -> Res<()> {
    if !PROGRAMS.iter().any(|r| r.0 == id) { fail!("Choose a research program."); }
    let mut rows = rows(p).ok_or(Fail::new(UNREADABLE))?;
    let mut row = rows.get(id).map(gd::map).cloned().unwrap_or_default();
    if !act(&mut row) { fail!("{CHANGED}"); }
    if row.is_empty() { rows.shift_remove(id); } else { rows.insert(id.into(), Value::Object(row)); }
    p.set_value(SECTION, "", Value::Object(rows)).map_err(|_| Fail::new("Could not save the research."))
}
/// A checked copy of what is saved, or nothing when it cannot be read.
fn rows(p: &Profile) -> Option<Map<String, Value>> {
    let Some(raw) = p.state.get(SECTION) else { return Some(Map::new()) };
    let mut rows = Map::new();
    for (id, row) in raw.as_object()? {
        let row = row.as_object().filter(|r| !r.is_empty() && PROGRAMS.iter().any(|p| p.0 == id))?;
        let mut kept = Map::new();
        for (part, made) in row {
            let name = made.get("id")?.as_str()?;
            let hex = name.len() == 16 && name.strip_prefix(['+', '-']).unwrap_or(name).bytes().all(|b| b.is_ascii_hexdigit());
            if !["report", "kept"].contains(&part.as_str()) || gd::map(made).len() != 2 || !is_number(made.get("version"), VERSION) || !hex { return None; }
            kept.insert(part.clone(), json!({"id": name, "version": VERSION}));
        }
        rows.insert(id.clone(), Value::Object(kept));
    }
    Some(rows)
}
