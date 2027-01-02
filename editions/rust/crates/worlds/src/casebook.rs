//! casebook.gd: the optional case of the missing Platform 13, the desktop's of core/casebook.rs, from the
//! same words (data/platform13.json) and a few saved numbers. What differs from the desktop: the scene at the
//! end is shown whole and nothing in it is timed, June always lends the voice, the ending marks no map, and a
//! case that was never opened has no part in the profile at all.
use crate::{exact_text::is_number, gd, gd::text, profile::Profile};
use liminal_base::{fail, json, Fail, Res, Value};
use std::sync::OnceLock;

pub const SECTION: &str = "casebook";
const UNREADABLE: &str = "The saved case cannot be read by this build, so it is left as it is.";
const FOR_THE_TICKET: &str = "The directory lists twelve districts. The ticket is the size of the blank strip between Botanical and Hypernet.";
const FOR_THE_TRAIN: &str = "Three things are in the casebook: a map fragment, a time stamp and a punched ticket. The rain garden lookout is where it rains indoors.";
pub fn untouched() -> Value { json!({"ticket": "booth", "lead_where": 0, "lead_when": 0, "lead_how": 0, "rode": 0, "ending": null, "shelved": 0}) }
pub fn story() -> &'static Value { static STORY: OnceLock<Value> = OnceLock::new(); STORY.get_or_init(|| gd::parse(include_str!("data/platform13.json")).expect("the bundled case")) }
fn leads() -> &'static [Value] { story()["leads"].as_array().map_or(&[], Vec::as_slice) }
fn steps(lead: &Value) -> &[Value] { lead["steps"].as_array().map_or(&[], Vec::as_slice) }
fn field(lead: &Value) -> String { format!("lead_{}", text(lead, "id")) }

/// The saved case, the untouched one when there is none, or nothing when it cannot be read.
pub fn row(p: &Profile) -> Option<Value> { p.state.get(SECTION).map_or_else(|| Some(untouched()), read) }
pub fn read(raw: &Value) -> Option<Value> {
    let ticket = text(raw, "ticket");
    if gd::map(raw).len() != 7 || !["booth", "taken", "placed"].contains(&ticket) { return None; }
    let whole = |key: &str, most: usize| (0..=most as i64).find(|n| is_number(raw.get(key), *n));
    let mut checked = json!({"ticket": ticket});
    for lead in leads() { checked[&field(lead)] = json!(whole(&field(lead), steps(lead).len())?); }
    for flag in ["rode", "shelved"] { checked[flag] = json!(whole(flag, 1)?); }
    let ending = raw.get("ending")?;
    if !ending.is_null() && !gd::map(&story()["endings"]).contains_key(ending.as_str()?) { return None; }
    checked["ending"] = ending.clone();
    Some(checked)
}
fn move_at(at: &str, lead: &Value, label: &str, prompt: &str, options: &Value) -> Value {
    let place = &story()["places"][at];
    json!({"at": at, "n": place[0], "place": place[1], "lead": lead, "label": label, "prompt": prompt, "options": options})
}
/// What can be done now, and in which district. A choice is listed without its answer.
pub fn open(now: &Value) -> Vec<Value> {
    const NONE: Value = Value::Null;
    if now["shelved"] != 0 { return vec![]; }
    match text(now, "ticket") {
        "booth" => return vec![move_at("hypernet", &NONE, "Take the ticket from the booth", "A ticket is waiting at the ticket booth.", &NONE)],
        "taken" => return vec![move_at("nexus", &NONE, "Place the ticket over the directory", FOR_THE_TICKET, &NONE)],
        _ => {}
    }
    let mut moves: Vec<Value> = leads().iter().filter_map(|l| { let s = steps(l).get(gd::int(&now[&field(l)]) as usize)?; Some(move_at(text(s, "at"), &l["id"], text(s, "label"), text(s, "prompt"), &s["options"])) }).collect();
    if moves.is_empty() { moves.push(move_at("botanical", &NONE, if now["rode"] != 0 { "Replay closing time again" } else { "Replay closing time" }, FOR_THE_TRAIN, &NONE)); }
    moves
}
/// One move in the case: the state then, and what is said. A wrong pick changes nothing and costs nothing.
pub fn step(now: &Value, input: &Value) -> Res<(Value, String)> {
    let to = |change: Value, said: &str| { let mut row = now.clone(); for (k, v) in gd::map(&change) { row[k] = v.clone(); } Ok((row, said.to_owned())) };
    let what = text(input, "do");
    match what {
        "shelve" => return to(json!({"shelved": 1}), "The case is put away. Nothing is lost; reopen it from the casebook."),
        "reopen" => return to(json!({"shelved": 0}), "The case is open again."),
        "reset" => return to(untouched(), "The case starts over. The ticket is back at the booth."),
        _ => {}
    }
    if now["shelved"] != 0 { fail!("The case is put away. Reopen it from the casebook first."); }
    if what == "end" {
        if now["rode"] == 0 { fail!("The stop is decided after the last train. Replay closing time first."); }
        let choice = text(input, "choice");
        let Some(ending) = gd::map(&story()["endings"]).get(choice) else { fail!("Choose the night market or the quiet garden.") };
        return to(json!({"ending": choice}), ending[1].as_str().unwrap_or(""));
    }
    if what != "act" { fail!("That is not part of the case."); }
    let at = text(input, "at");
    let Some(place) = gd::map(&story()["places"]).get(at) else { fail!("Name a district.") };
    let moves = open(now);
    let Some(here) = moves.iter().find(|m| m["at"] == at) else { fail!("Nothing in the case waits at {} right now.", place[1].as_str().unwrap_or("")) };
    match text(now, "ticket") {
        "booth" => return to(json!({"ticket": "taken"}), "You take the ticket from the booth. It is dated tomorrow. It is always dated tomorrow."),
        "taken" => return to(json!({"ticket": "placed"}), "You lay the ticket over the directory. The blank strip between Botanical and Hypernet turns silver. Three leads open: Where, When and How, in any order."),
        _ => {}
    }
    let Some(lead) = leads().iter().find(|l| l["id"] == here["lead"]) else { return to(json!({"rode": 1}), "Closing time replays at the rain garden lookout. The train toward 12 is boarding, and the scene is in the casebook.") };
    let done = gd::int(&now[&field(lead)]);
    let found = &steps(lead)[done as usize];
    if let Some(options) = found["options"].as_array() {
        let pick = input.get("pick").unwrap_or(&Value::Null);
        if !options.iter().any(|o| o["id"] == *pick) { fail!("Pick one of the choices shown."); }
        if *pick != found["answer"] { return to(json!({}), "Not that one. Nothing is lost; look again."); }
    }
    let mut said = text(found, "found").to_owned();
    if done as usize + 1 == steps(lead).len() { said += &format!(" In the casebook: {}.", lead["item"][0].as_str().unwrap_or("").chars().map(gd::lower).collect::<String>()); }
    let mut next = now.clone();
    next[&field(lead)] = json!(done + 1);
    Ok((next, said))
}
/// The scene at the end, whole.
pub fn scene() -> [&'static str; 6] {
    ["Closing time, replayed. The last train toward 12 pulls in at the rain garden lookout, where it rains indoors.", "You hold the ticket blank side up. The reader takes it.",
        "The cabin lights go out for 47 seconds of story time. None of yours: nothing is timed and nothing waits.", "You put a hand to the wet window. The doors open onto a food court.",
        "A woman in a paper crown lowers her sign. She has June’s voice.", "“You’re here. We’ve been waiting thirteen years.”"]
}
/// Takes the move and saves it. What changes nothing saves nothing.
pub fn act(p: &mut Profile, input: &Value) -> Res<(Value, String)> {
    let now = row(p).ok_or(Fail::new(UNREADABLE))?;
    let (next, said) = step(&now, input)?;
    if next != now { p.set_value(SECTION, "", next.clone()).map_err(|_| Fail::new("Could not save the case."))?; }
    Ok((next, said))
}
