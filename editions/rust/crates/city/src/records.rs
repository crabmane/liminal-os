//! What the app has on record about one agent, as lines for the character's card (src/core/city/records.mjs).
//! Every line is read from an answer the app's own screens are drawn from; nothing is worked out that
//! those answers do not hold, and a part that was not read says so. No call, no clock.
use crate::scenes::{clean, grouped};
use liminal_base::js;
use serde_json::Value;

#[derive(Clone, Debug, PartialEq)]
pub struct Line { pub key: &'static str, pub label: &'static str, pub text: String }
#[derive(Clone, Debug, PartialEq)]
pub struct Record { pub id: String, pub name: String, pub lines: Vec<Line>, /** What could not be read. */ pub unread: Vec<&'static str> }
/// The answers a card is read from: the harness state, the HR files, the classes and the Treasury.
/// All but the first may be null, when a call failed.
#[derive(Clone, Copy)]
pub struct Sources<'a> { pub state: &'a Value, pub personnel: &'a Value, pub classes: &'a Value, pub treasury: &'a Value }

fn count(v: &Value) -> f64 { v.as_f64().filter(|n| *n >= 0.0).map_or(0.0, js::round) }
fn num(v: &Value) -> String { grouped(count(v)) }
fn many(v: &Value, one: &str) -> String { format!("{} {one}{}", num(v), if count(v) == 1.0 { "" } else { "s" }) }
fn list<'a>(v: &'a Value) -> &'a [Value] { v.as_array().map_or(&[], Vec::as_slice) }
fn or(text: String, other: &str) -> String { if text.is_empty() { other.to_owned() } else { text } }
fn by<'a>(all: &'a Value, key: &str, id: &Value) -> Option<&'a Value> { if id.is_null() { None } else { list(all).iter().find(|x| x[key] == *id) } }
fn every(l: &Value) -> Option<&'static str> { Some(match l["period"].as_str()? { "day" => "a day", "month" => "a month", "total" => "in all", _ => return None }) }

/// One limit as a sentence: whose it is, how much, how much of it is used and left.
fn limit_line(l: &Value, whose: &str) -> String {
    format!("{whose}: {} tokens {}, {} used, {} left{}{}.", num(&l["tokens"]), every(l).unwrap_or(""), num(&l["used"]), num(&l["left"]),
        if l["reached"] == true { ". Reached: work under it waits" } else { "" }, if l["estimated"] == true { " (part estimated)" } else { "" })
}
/// None when the agent is not on staff.
pub fn record_of(id: &str, s: Sources) -> Option<Record> {
    let Sources { state, personnel, classes, treasury } = s;
    let (hr, known) = (js::truthy(personnel), js::truthy(treasury));
    let agents = list(&state["agents"]);
    let a = agents.iter().find(|x| x["id"] == id)?;
    let (mut lines, mut unread) = (Vec::new(), Vec::new());
    let mut add = |key, label, text| lines.push(Line { key, label, text });
    const NO_FILE: &str = "Not read: the HR file could not be read.";
    let unrecorded = |read: bool| if read { "Nothing on record." } else { NO_FILE }.to_owned();
    let name = or(clean(&a["name"], 40), "Unnamed agent");
    let focus = a["profession"].as_str().map_or(String::new(), |p| clean(&state["professions"][p], 160));
    let focus = focus.trim_end_matches(|c| c == '.' || js::is_space(c));
    add("state", "Profession", format!("{}{}.{}", or(clean(&a["profession"], 40), "None"), if focus.is_empty() { String::new() } else { format!(" ({focus})") },
        if a["scripted"] == true { " Scripted: its steps are written out, no model is asked.".into() } else if js::truthy(&a["providerLabel"]) { format!(" Runs on {}.", clean(&a["providerLabel"], 60)) } else { String::new() }));

    add("department", "Department", if a["departmentId"].is_null() { "In no department.".into() } else { by(&state["departments"], "id", &a["departmentId"]).map_or("A department that is no longer listed.".into(), |d| clean(&d["name"], 60)) });
    add("lead", "Lead", if a["leadId"].is_null() { "No lead on record: it answers to you.".into() } else {
        by(&state["agents"], "id", &a["leadId"]).map(|l| clean(&l["name"], 40)).or_else(|| by(&state["formerAgents"], "id", &a["leadId"]).map(|l| clean(&l["name"], 40) + " (no longer on staff)")).unwrap_or_else(|| "A lead that is no longer listed.".into())
    });
    let under: Vec<_> = agents.iter().filter(|x| x["leadId"] == id).map(|x| or(clean(&x["name"], 40), "Unnamed agent")).collect();
    if !under.is_empty() { add("leads", "Leads", format!("{}{}.", under[..under.len().min(6)].join(", "), if under.len() > 6 { format!(" and {} more", under.len() - 6) } else { String::new() })); }

    let file = Some(&personnel["files"][id]).filter(|f| js::truthy(f));
    if !hr { unread.push("the HR file"); }
    add("title", "Title and rank", match file {
        Some(f) => format!("{} · {}{}.", or(clean(&f["title"], 60), "No title"), or(clean(&f["rank"]["name"], 40), "no rank"),
            if f["next"]["short"].as_f64().is_some_and(|n| n > 0.0) { format!(". {} short of {}", many(&f["next"]["short"], "point"), clean(&f["next"]["name"], 40)) } else { String::new() }),
        None => if hr { "No HR file for this agent." } else { NO_FILE }.into(),
    });

    let picked = js::truthy(classes);
    let chosen = list(&classes["members"]).iter().find(|m| m["agentId"] == id).map(|m| &m["classId"]).filter(|c| js::truthy(c));
    let class = chosen.and_then(|c| by(&classes["catalog"], "id", c));
    if !picked { unread.push("the class list"); }
    add("class", "Class", if !picked { "Not read: the class list could not be read.".into() } else { class.map_or("No class chosen.".into(), |c| format!("{}. Set up for: {}.", clean(&c["name"], 60), clean(&c["title"], 80))) });

    let may = file.map(|f| &f["autonomy"]).filter(|m| js::truthy(m));
    add("may", "May", may.map_or_else(|| unrecorded(hr), |m| format!("Level {}, {}. {}{}", js::num_text(count(&m["level"])), clean(&m["name"], 60), clean(&m["allows"], 200), if m["suspended"] == true { " Suspended in HR: it is given no work." } else { "" })));

    let done = file.map(|f| &f["xp"]).filter(|x| js::truthy(&x["count"]));
    add("done", "Done on record", done.map_or_else(|| unrecorded(hr), |x| {
        let c = &x["count"];
        format!("{}, {}, {}, {}.{}", many(&c["tasks"], "task"), many(&c["subtasks"], "subtask"), many(&c["approvedWrites"], "approved write"), many(&c["passedChecks"], "passed check"),
            if count(&x["scriptedTasks"]) > 0.0 { format!(" {} beside these, not counted as work.", many(&x["scriptedTasks"], "scripted task")) } else { String::new() })
    }));

    let open: Vec<_> = list(&state["tasks"]).iter().filter(|t| t["agentId"] == id && !matches!(t["status"].as_str(), Some("done" | "failed" | "cancelled"))).collect();
    add("open", "Open now", if open.is_empty() { "No open task among the latest listed.".into() } else {
        format!("{} among the latest listed: {}{}.", many(&open.len().into(), "task"), open.iter().take(3).map(|t| format!("“{}”", clean(&t["title"], 60))).collect::<Vec<_>>().join(", "), if open.len() > 3 { " and more" } else { "" })
    });

    if !known { unread.push("the Treasury"); }
    const NO_TREASURY: &str = "Not read: the Treasury could not be read.";
    let periods = [("day", "today (UTC)"), ("month", "this month (UTC)"), ("total", "in all")];
    add("used", "Tokens used", match list(&treasury["report"]["agents"]).iter().find(|x| x["id"] == id) {
        Some(u) => format!("{}.{} No price is known to the app, so no money is shown.", periods.map(|(p, words)| format!("{} {words}", num(&u[p]["tokens"]))).join(", "), if periods.iter().any(|p| u[p.0]["estimated"] == true) { " Part of this is the app's estimate." } else { "" }),
        None => if known { "Nothing on record." } else { NO_TREASURY }.into(),
    });
    add("limits", "Spending limits", if known {
        let said: Vec<_> = list(&treasury["limits"]).iter().filter(|l| every(l).is_some()).filter_map(|l| Some(limit_line(l, match l["scope"].as_str()? {
            "agent" if l["ownerId"] == id => "Its own", "department" if !a["departmentId"].is_null() && l["ownerId"] == a["departmentId"] => "Its department's", "organization" => "The organization's", _ => return None,
        }))).take(6).collect();
        or(said.join(" "), "No limit covers this agent.")
    } else { NO_TREASURY.into() });
    Some(Record { id: id.into(), name, lines, unread })
}
/// What is left under the organization's spending limits, for the Treasury's board: one part per limit,
/// or None when it has none (or the Treasury was not read).
pub fn budget_line(treasury: &Value) -> Option<String> {
    let all: Vec<_> = list(&treasury["limits"]).iter().filter(|l| l["scope"] == "organization").filter_map(|l| Some((l, every(l)?))).take(3)
        .map(|(l, every)| format!("{} of {} tokens {every} used, {} left{}", num(&l["used"]), num(&l["tokens"]), num(&l["left"]), if l["reached"] == true { " (reached)" } else { "" })).collect();
    (!all.is_empty()).then(|| all.join("; ") + ".")
}
