//! guide_flow.gd: workflows for the sample guide checks, the rules of core/workflow_graph.rs. What differs
//! from the desktop: only the three samples can be run, a recipe has 5 to 12 steps, at most 20 recipes and
//! 12 runs are kept, and a run keeps the person's decision alone, so everything else about it is worked
//! out again. No step runs a command, uses a model or the network, or changes a file. Saving a draft as a
//! file is left out; `may_save_draft` is the check made before.
use crate::{classes, gd, gd::text, guide_check as checks, guide_night as night, profile::Profile, workbench::Workbench};
use liminal_base::{fail, json, Fail, Map, Res, Value};
use std::collections::HashMap;

pub const SECTION: &str = "guide_flows";
const KINDS: [&str; 6] = ["check", "verify", "inspect", "review", "draft", "collect"];
const RECIPES: usize = 20;
const LIMIT: usize = 12;
const FEWEST: usize = 5;
const WAITS: usize = 8;
const UNREADABLE: &str = "The saved workflows cannot be read by this build, so they are left alone.";
const PAUSED: &str = "Dispatch is paused. Resume it on the task board first.";
const NO_VERSION: &str = "Graph version not found.";
const WAITING: &str = "Review the verified patch and approve the local draft.";
/// What a person can decide, how the review then stands, and why.
const DECISIONS: [(&str, &str, &str); 3] = [("approved", "done", "Owner approved the verified evidence."), ("declined", "denied", "Owner declined the draft."), ("changed", "failed", "The approved sample changed before review. Start a fresh run.")];
pub fn template() -> Value {
    json!({"name": "Documentation handoff", "steps": [
        {"id": "check-links", "kind": "check", "after": []}, {"id": "verify-patch", "kind": "verify", "after": ["check-links"]},
        {"id": "review-scope", "kind": "inspect", "after": ["check-links"]}, {"id": "owner-review", "kind": "review", "after": ["verify-patch", "review-scope"]},
        {"id": "handoff-draft", "kind": "draft", "after": ["owner-review"]}, {"id": "outbox", "kind": "collect", "after": ["handoff-draft"]}]})
}
fn list(v: &Value) -> &[Value] { v.as_array().map_or(&[], Vec::as_slice) }
fn ids(v: &Value) -> impl Iterator<Item = &str> { list(v).iter().filter_map(Value::as_str) }
fn waits(step: &Value, id: &str) -> bool { ids(&step["after"]).any(|a| a == id) }
fn is_id(v: Option<&Value>) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| s.len() <= 36 && s.starts_with(|c: char| c.is_ascii_lowercase()) && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'))
}

type Before = HashMap<String, Option<Vec<String>>>;
/// The recipe with its steps in an order in which each comes after those it waits for, or why it is none.
pub fn normalize(raw: &Value) -> Res<Value> {
    let name = text(raw, "name");
    let given = raw.get("steps").and_then(Value::as_array).filter(|s| (FEWEST..=LIMIT).contains(&s.len()));
    let named = !gd::strip(name).is_empty() && name.encode_utf16().count() <= 90 && !name.chars().any(|c| classes::has(classes::CC, c) || classes::has(classes::CF, c));
    let Some(given) = given.filter(|_| gd::map(raw).len() == 2 && named) else { fail!("Use a name and 5–12 supported workflow steps.") };
    let mut steps: Vec<Value> = vec![];
    for s in given {
        let after = s.get("after").and_then(Value::as_array);
        let fits = gd::map(s).len() == 3 && is_id(s.get("id")) && !steps.iter().any(|o| o["id"] == s["id"]) && KINDS.contains(&text(s, "kind"))
            && after.is_some_and(|a| a.len() <= WAITS && a.iter().enumerate().all(|(i, id)| is_id(Some(id)) && *id != s["id"] && !a[..i].contains(id)));
        if !fits { fail!("Invalid step, dependency, or unsupported capability."); }
        steps.push(json!({"id": s["id"], "kind": s["kind"], "after": s["after"]}));
    }
    if steps.iter().any(|s| ids(&s["after"]).any(|a| !steps.iter().any(|o| o["id"] == a))) { fail!("Every dependency must name an existing step."); }
    let mut before = Before::new();
    let mut order: Vec<Value> = vec![];
    for s in &steps { if !visit(text(s, "id"), &steps, &mut before, &mut order) { fail!("Dependency cycle; steps must form an acyclic graph."); } }
    let count = |kind: &str| steps.iter().filter(|s| s["kind"] == kind).count();
    let first: Vec<&Value> = steps.iter().filter(|s| list(&s["after"]).is_empty()).collect();
    let last: Vec<&Value> = steps.iter().filter(|s| !steps.iter().any(|o| waits(o, text(s, "id")))).collect();
    if first.len() != 1 || first[0]["kind"] != "check" || last.len() != 1 || last[0]["kind"] != "collect" || ["check", "review", "collect"].iter().any(|k| count(k) != 1) || count("verify") == 0 || count("draft") == 0 {
        fail!("Use one starting check, one owner review, and one terminal collect, with verification and drafting.");
    }
    for s in &steps {
        let earlier = before[text(s, "id")].as_deref().unwrap_or_default();
        let follows = |kind: &str| earlier.iter().any(|id| steps.iter().any(|o| o["id"] == **id && o["kind"] == kind));
        if s["kind"] == "review" && !follows("verify") { fail!("Owner review must depend on verification."); }
        if s["kind"] == "draft" && !follows("review") { fail!("Every draft must wait for owner review."); }
        if s["kind"] == "collect" && earlier.len() != steps.len() - 1 { fail!("Collection must follow every branch."); }
    }
    Ok(json!({"name": gd::strip(name), "steps": order}))
}
/// Puts a step into `order` after all it waits for, and what comes before it into `before`; false for a
/// circle. A step on its way there holds nothing yet.
fn visit(id: &str, steps: &[Value], before: &mut Before, order: &mut Vec<Value>) -> bool {
    if let Some(known) = before.get(id) { return known.is_some(); }
    before.insert(id.into(), None);
    let Some(step) = steps.iter().find(|s| s["id"] == id) else { return false };
    let mut all: Vec<String> = vec![];
    for parent in ids(&step["after"]) {
        if !visit(parent, steps, before, order) { return false; }
        for earlier in before[parent].clone().unwrap_or_default().into_iter().chain([parent.to_owned()]) { if !all.contains(&earlier) { all.push(earlier); } }
    }
    before.insert(id.into(), Some(all));
    order.push(step.clone());
    true
}
/// The fingerprint of a recipe, which is the desktop's for the same one.
pub fn fingerprint(recipe: &Value) -> String {
    let steps: Vec<Value> = list(&recipe["steps"]).iter().map(|s| json!({"id": s["id"], "kind": s["kind"], "after": s["after"]})).collect();
    gd::sha256(&gd::written(&json!({"name": recipe["name"], "steps": steps}), "", false))
}
/// Whether `id` is `target` or has to come after it.
pub fn comes_after(steps: &[Value], id: &str, target: &str) -> bool {
    fn look<'a>(steps: &'a [Value], id: &'a str, target: &str, seen: &mut Vec<&'a str>) -> bool {
        if id == target { return true; }
        if seen.contains(&id) { return false; }
        seen.push(id);
        steps.iter().any(|s| s["id"] == id && ids(&s["after"]).any(|e| look(steps, e, target, seen)))
    }
    look(steps, id, target, &mut vec![])
}
fn find<'a>(steps: &'a [Value], id: &str) -> Option<&'a Value> { steps.iter().find(|s| s["id"] == id) }
/// The steps a step may be told to wait for.
pub fn choices(steps: &[Value], id: &str) -> Vec<String> {
    let Some(step) = find(steps, id).filter(|s| s["kind"] != "check") else { return vec![] };
    steps.iter().filter(|o| o["id"] != id && o["kind"] != "collect").map(|o| text(o, "id")).filter(|o| waits(step, o) || !comes_after(steps, o, id)).map(String::from).collect()
}
/// The three below change a recipe that is being edited; what comes of it is judged when it is saved.
pub fn turn(steps: &mut [Value], id: &str, earlier: &str) -> Res<()> {
    let Some(after) = steps.iter_mut().find(|s| s["id"] == id).and_then(|s| s["after"].as_array_mut()) else { return Ok(()) };
    match after.iter().position(|a| a == earlier) {
        Some(i) => { after.remove(i); }
        None if after.len() >= WAITS => fail!("A step can wait for at most eight steps."),
        None => after.push(json!(earlier)),
    }
    Ok(())
}
/// What waited for the step then waits for what the step waited for.
pub fn remove(steps: &mut Vec<Value>, id: &str) -> bool {
    let Some(step) = find(steps, id).cloned() else { return false };
    let kind = text(&step, "kind");
    let spare = kind == "inspect" || ["verify", "draft"].contains(&kind) && steps.iter().filter(|o| o["kind"] == kind).count() > 1;
    if steps.len() <= FEWEST || !spare { return false; }
    let mut next: Vec<(usize, Vec<Value>)> = vec![];
    for (i, other) in steps.iter().enumerate().filter(|(_, o)| waits(o, id)) {
        let mut now: Vec<Value> = vec![];
        for earlier in list(&other["after"]) { for one in if earlier == id { list(&step["after"]) } else { std::slice::from_ref(earlier) } { if !now.contains(one) { now.push(one.clone()); } } }
        if now.len() > WAITS { return false; }
        next.push((i, now));
    }
    for (i, now) in next { steps[i]["after"] = json!(now); }
    steps.retain(|s| s["id"] != id);
    true
}
pub fn removable(steps: &[Value], id: &str) -> bool { remove(&mut steps.to_vec(), id) }
/// Adds a step between the check and the review, or, for a draft, between the review and the collection.
/// Its name comes back, or nothing when there is no room.
pub fn add(steps: &mut Vec<Value>, kind: &str) -> Option<String> {
    let (from, to) = if kind == "draft" { ("review", "collect") } else { ("check", "review") };
    let from = steps.iter().find(|s| s["kind"] == from)?["id"].clone();
    let to = steps.iter().position(|s| s["kind"] == to)?;
    if steps.len() >= LIMIT || list(&steps[to]["after"]).len() >= WAITS { return None; }
    let id = std::iter::once(kind.to_owned()).chain((2..).map(|n| format!("{kind}-{n}"))).find(|id| find(steps, id).is_none())?;
    steps.push(json!({"id": id, "kind": kind, "after": [from]}));
    steps[to]["after"].as_array_mut()?.push(json!(id));
    Some(id)
}

type Record = Map<String, Value>;
/// What each step of a run came to, in the order in which it was settled. `made` is what the sample check
/// found, and the decision is missing while the review waits.
pub fn settle(recipe: &Value, made: &Value, check: i64, run: i64, decision: Option<&str>) -> Record {
    let mut record = Record::new();
    advance(&mut record, recipe, made, check, run);
    let review = list(&recipe["steps"]).iter().find(|s| s["kind"] == "review").map_or("", |s| text(s, "id"));
    if let Some((_, status, reason)) = DECISIONS.iter().find(|d| decision == Some(d.0)).filter(|_| record.get(review).is_some_and(|r| r["status"] == "waiting")) {
        record.insert(review.into(), json!({"status": status, "reason": reason}));
        advance(&mut record, recipe, made, check, run);
    }
    record
}
fn advance(record: &mut Record, recipe: &Value, made: &Value, check: i64, run: i64) {
    let steps = list(&recipe["steps"]);
    for step in steps {
        let id = text(step, "id");
        if record.contains_key(id) { continue; }
        let states: Vec<&str> = ids(&step["after"]).map(|a| record.get(a).map_or("", |r| text(r, "status"))).collect();
        let came = |good: bool, reason: String| json!({"status": if good { "done" } else { "failed" }, "reason": reason});
        let row = if states.iter().any(|s| ["failed", "denied", "skipped"].contains(s)) { json!({"status": "skipped", "reason": "A dependency did not pass."}) }
            else if states.iter().any(|s| *s != "done") { continue }
            else { match text(step, "kind") {
                "check" => came(made["status"] == "review", format!("The check came to: {}.", text(made, "status"))),
                "inspect" => came(true, "Made-up sample only; no network, and nothing written to an original.".into()),
                "verify" => came(verified(made), "One missing link, all links there after the patch, and the others as they were.".into()),
                "review" => json!({"status": "waiting", "reason": WAITING}),
                "draft" => json!({"status": "done", "reason": "", "markdown": markdown(made, check, run)}),
                _ => came(true, format!("Drafts collected: {}", steps.iter().filter(|s| s["kind"] == "draft").map(|s| text(s, "id")).collect::<Vec<_>>().join(", "))),
            } };
        record.insert(id.into(), row);
    }
}
fn verified(made: &Value) -> bool {
    let (before, after) = (list(&made["before"]), list(&made["after"]));
    made["after"].is_array() && after.len() == before.len() && gd::len(text(made, "patch")) > 20
        && before.iter().filter(|l| l["exists"] != true).count() == 1 && after.iter().all(|l| l["exists"] == true)
        && before.iter().zip(after).all(|(b, a)| b["line"] == a["line"] && (b["exists"] != true || b["target"] == a["target"]))
}
fn markdown(made: &Value, check: i64, run: i64) -> String {
    format!("# Documentation handoff\n\nDraft for human review. No changes were applied.\n\n- Verified receipt #{check}\n- Broken documentation links before: {}\n- Links verified in the proposed copy: {}\n- Review approval recorded in workflow #{run}\n",
        list(&made["before"]).iter().filter(|l| l["exists"] != true).count(), list(&made["after"]).len())
}
/// How a run stands, from how its collection does.
pub fn standing(recipe: &Value, record: &Record) -> &'static str {
    match list(&recipe["steps"]).last().and_then(|s| record.get(text(s, "id"))).map_or("", |r| text(r, "status")) { "done" => "complete", "skipped" => "blocked", _ => "waiting" }
}

struct Saved { last: i64, recipes: Vec<Value>, runs: Vec<Value> }
/// Every recipe and every run, newest first, each run with its steps.
pub fn view(p: &Profile) -> Res<(Vec<Value>, Vec<Value>)> {
    let now = saved(p).ok_or(Fail::new(UNREADABLE))?;
    let runs = now.runs.iter().rev().map(|r| told(&now, r)).collect();
    Ok((now.recipes.into_iter().rev().collect(), runs))
}
fn told(now: &Saved, row: &Value) -> Value {
    let recipe = &now.recipes[gd::int(&row["recipe"]) as usize - 1];
    let made = checks::sampled(text(row, "sample"), None).unwrap_or_default();
    let record = settle(recipe, &made, gd::int(&row["check"]), gd::int(&row["id"]), row["decision"].as_str());
    let mut out = row.clone();
    out["standing"] = json!(standing(recipe, &record));
    out["made"] = made;
    out["record"] = Value::Object(record);
    out
}
/// Saves a recipe as a new one, or as the next revision of `parent`: its number and its revision. No
/// saved recipe changes.
pub fn save(p: &mut Profile, raw: &Value, parent: Option<i64>) -> Res<(usize, i64)> {
    let mut now = saved(p).ok_or(Fail::new(UNREADABLE))?;
    let mut recipe = normalize(raw)?;
    if parent.is_some_and(|n| n < 1 || n > now.recipes.len() as i64) { fail!("{NO_VERSION}"); }
    if now.recipes.len() >= RECIPES { fail!("This world reached its graph version limit."); }
    let revision = parent.map_or(1, |n| gd::int(&now.recipes[n as usize - 1]["revision"]) + 1);
    let id = now.recipes.len() + 1;
    recipe["id"] = json!(id);
    recipe["parent"] = json!(parent);
    recipe["revision"] = json!(revision);
    now.recipes.push(recipe);
    if keep(p, &now, None) { Ok((id, revision)) } else { fail!("Could not save the recipe.") }
}
/// Runs a recipe once on one sample, up to the review. `reviewed` is the fingerprint of what was shown.
pub fn start(p: &mut Profile, w: &Workbench, id: i64, reviewed: &str, sample: &str) -> Res<i64> {
    let mut now = saved(p).ok_or(Fail::new(UNREADABLE))?;
    if w.paused() { fail!("{PAUSED}"); }
    let Some(recipe) = id.checked_sub(1).and_then(|i| usize::try_from(i).ok()).and_then(|i| now.recipes.get(i)) else { fail!("{NO_VERSION}") };
    if fingerprint(recipe) != reviewed { fail!("Preview and approve the exact workflow revision first."); }
    if !checks::is_sample(sample) { fail!("Choose one of the samples."); }
    let (check, made) = checks::another(p, sample, None)?;
    now.last += 1;
    now.runs.push(json!({"id": now.last, "recipe": id, "sample": sample, "digest": night::digest(sample), "check": check, "decision": null}));
    if keep(p, &now, Some(made)) { Ok(now.last) } else { fail!("Could not save the run.") }
}
/// The person's yes or no to the evidence of a run whose review waits: what was saved of it.
pub fn decide(p: &mut Profile, w: &Workbench, id: i64, approved: bool) -> Res<&'static str> {
    let mut now = saved(p).ok_or(Fail::new(UNREADABLE))?;
    if approved && w.paused() { fail!("{PAUSED}"); }
    let Some(at) = now.runs.iter().position(|r| r["id"] == id).filter(|i| told(&now, &now.runs[*i])["standing"] == "waiting") else { fail!("This review is no longer pending.") };
    let row = &mut now.runs[at];
    let decision = if row["digest"] != night::digest(text(row, "sample")) { "changed" } else if approved { "approved" } else { "declined" };
    row["decision"] = json!(decision);
    if keep(p, &now, None) { Ok(decision) } else { fail!("Could not save the decision.") }
}
/// Whether a text is still exactly a draft that this run collected.
pub fn may_save_draft(p: &Profile, id: i64, step: &str, reviewed: &str) -> Res<()> {
    if view(p)?.1.iter().any(|r| r["id"] == id && r["standing"] == "complete" && r["record"][step]["markdown"] == reviewed) { Ok(()) } else { fail!("Collect this run before exporting a draft.") }
}
pub fn clear(p: &mut Profile) -> Res<()> {
    let now = saved(p).ok_or(Fail::new(UNREADABLE))?;
    if keep(p, &Saved { last: now.last, recipes: vec![], runs: vec![] }, None) { Ok(()) } else { fail!("Could not save the workflows.") }
}
/// This part of the profile without its runs, which name saved checks; nothing where there is none.
pub fn cleared(p: &Profile) -> Vec<(&'static str, Value)> {
    saved(p).filter(|_| p.state.contains_key(SECTION)).map(|now| (SECTION, packed(&Saved { runs: vec![], ..now }))).into_iter().collect()
}
fn keep(p: &mut Profile, now: &Saved, made: Option<Value>) -> bool {
    let mut sections = vec![(SECTION, packed(now))];
    if let Some(made) = made { sections.push((checks::SECTION, made)); }
    p.set_values(sections).is_ok()
}
fn packed(now: &Saved) -> Value {
    json!({"last": now.last, "recipes": now.recipes.iter().map(|r| json!({"parent": r["parent"], "name": r["name"], "steps": r["steps"]})).collect::<Vec<_>>(), "runs": now.runs})
}
/// A checked copy of what is saved, oldest first, or nothing when it cannot be read.
fn saved(p: &Profile) -> Option<Saved> {
    let Some(raw) = p.state.get(SECTION) else { return Some(Saved { last: 0, recipes: vec![], runs: vec![] }) };
    let (given, ran) = (raw.get("recipes")?.as_array()?, raw.get("runs")?.as_array()?);
    if gd::map(raw).len() != 3 || given.len() > RECIPES || ran.len() > checks::LIMIT { return None; }
    let last = gd::whole(raw.get("last"), 0, 1_000_000_000)?;
    let mut recipes: Vec<Value> = vec![];
    for s in given {
        let parent = match s.get("parent")? { Value::Null => None, n => Some(gd::whole(Some(n), 1, recipes.len() as i64)?) };
        let mut recipe = normalize(&json!({"name": s.get("name"), "steps": s.get("steps")})).ok()?;
        if gd::map(s).len() != 3 || recipe["name"] != s["name"] || recipe["steps"] != s["steps"] { return None; }
        recipe["id"] = json!(recipes.len() + 1);
        recipe["parent"] = json!(parent);
        recipe["revision"] = json!(parent.map_or(1, |n| gd::int(&recipes[n as usize - 1]["revision"]) + 1));
        recipes.push(recipe);
    }
    let mut runs: Vec<Value> = vec![];
    for s in ran {
        let decision = s.get("decision")?;
        let id = gd::whole(s.get("id"), runs.last().map_or(0, |r| gd::int(&r["id"])) + 1, last)?;
        let recipe = gd::whole(s.get("recipe"), 1, recipes.len() as i64)?;
        let check = gd::whole(s.get("check"), 1, checks::LIMIT as i64)?;
        let known = decision.is_null() || DECISIONS.iter().any(|d| decision == d.0);
        if gd::map(s).len() != 6 || !checks::is_sample(text(s, "sample")) || !night::is_digest(s.get("digest")) || !known { return None; }
        runs.push(json!({"id": id, "recipe": recipe, "sample": s["sample"], "digest": s["digest"], "check": check, "decision": decision}));
    }
    Some(Saved { last, recipes, runs })
}
