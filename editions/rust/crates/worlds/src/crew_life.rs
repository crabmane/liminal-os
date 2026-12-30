//! crew_life.gd: the story around the crew, the desktop's of core/crew_life.rs: a scene at home for two of
//! them, a decoration, a bench, and what somebody without open work is told to be doing at this hour. It is
//! fixed fiction. What differs from the desktop: only names are carried, at most sixty friendships are kept,
//! a scene is offered only to two who are on the crew now, a friendship with somebody who left is counted and
//! not shown, and the hour is the device's. Nothing here starts, delays, changes or approves work.
use crate::{colony::CREW, custom_crew as crew, gd, gd::text, profile::Profile, workbench::Workbench};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const SECTION: &str = "crew_life";
const PARTS: [(&str, [&str; 3]); 3] = [("scene", ["offered", "watched", "skipped"]), ("decoration", ["offered", "placed", "stored"]), ("bench", ["offered", "held", "skipped"])];
const LIMIT: usize = 60;
pub const UNREADABLE: &str = "The saved crew life cannot be read by this build, so it is left alone.";
pub const NOBODY: &str = "Name the two crew members.";
const INVALID: &str = "Invalid crew story choice.";
pub const NOTHING: &str = "Nothing has been offered to that pair.";
const FULL: &str = "Up to 60 friendships are kept. Forget one first.";
/// Title, the two lines, and what is left of it.
const SHARED: [(&str, [&str; 2], [&str; 2]); 3] = [
    ("Supper in the shared kitchen", ["{a} and {b} cook a late supper in the shared kitchen at shift change.", "They go back over the review until it is funny, then wash up in the wrong order."], ["Two mugs on the kitchen shelf", "One each. Nobody else uses them."]),
    ("The pool courtyard at shift change", ["{a} and {b} sit by the western pool courtyard while the lights change over.", "They trade the day’s small disasters and agree which ones were worth it."], ["A paper lantern from the courtyard", "Hung in the hall between the two apartments."]),
    ("A shelf between two doors", ["{a} and {b} put up a shelf in the corridor between their apartments.", "It is for things worth lending. It fills up in a day."], ["A lending shelf", "In the corridor, a little crooked."]),
];
const HOME: &str = "Asleep at home";
/// Morning, afternoon, evening and night of the three; everybody else has the last row.
const HOURS: [(&str, [&str; 4]); 4] = [
    ("june", ["Hunting old shop directories along the Infinite Mall", "Filing the day’s directories in the Archive", "At home, comparing two directories of the same floor", HOME]),
    ("kit", ["Sketching platforms at the Hypernet Transit Hub", "Building a tiny train station at the workbench", "At home, painting a tiny signal box", HOME]),
    ("moss", ["Asleep at home after the night round", "At home, reading garden notes", "Watering the conservatory beds", "Tending the night-blooming flowers"]),
    ("", ["At home, having breakfast", "Out for a walk around the Nexus", "At home for the evening", HOME]),
];
fn known(name: &str) -> String { gd::strip(name).chars().map(gd::lower).collect() }
/// What somebody does off duty at this hour of the device clock.
pub fn doing(name: &str, hour: i64) -> &'static str {
    let slot = match hour { 6..12 => 0, 12..18 => 1, 18..22 => 2, _ => 3 };
    let name = known(name);
    HOURS.iter().find(|h| h.0 == name).unwrap_or(&HOURS[3]).1[slot]
}
/// The fiction for a pair of `{id, name}`, the same whichever way it is named.
pub fn scene(a: &Value, b: &Value) -> Value {
    let two = if text(a, "id") < text(b, "id") { [a, b] } else { [b, a] }.map(|v| (text(v, "id"), text(v, "name")));
    let bench = json!(["A bench by the rain garden", format!("It faces the station lookout. {} and {} can come back to it.", two[0].1, two[1].1)]);
    let at = |name: &str| two.iter().position(|t| known(t.1) == name);
    if let (Some(june), Some(kit)) = (at("june"), at("kit")) {
        return json!({"title": "A miniature of the mall", "lines": [format!("{} lays the old shop directories out on the kitchen table and {} cuts card to match.", two[june].1, two[kit].1), "By the end of the evening the two have built a miniature of the mall, concourse by concourse.", "It has one more platform than the printed directory."],
            "decoration": ["Miniature mall", "A card model on the shelf at home. It has one more platform than the printed directory."], "bench": bench});
    }
    if let Some(moss) = at("moss") {
        return json!({"title": "Night flowers on the sill", "lines": [format!("{} brings a cutting from the conservatory and {} finds it a pot.", two[moss].1, two[1 - moss].1), "They wait up to see whether it opens. It does, a little after midnight."],
            "decoration": ["A pot of night-blooming flowers", "On the windowsill. It opens after dark."], "bench": bench});
    }
    let hash = format!("{}|{}", two[0].0, two[1].0).chars().fold(0x811c_9dc5_u32, |h, c| (h ^ c as u32).wrapping_mul(0x0100_0193));
    let (title, lines, left) = &SHARED[hash as usize % SHARED.len()];
    json!({"title": title, "lines": lines.map(|l| l.replace("{a}", two[0].1).replace("{b}", two[1].1)), "decoration": left, "bench": bench})
}
/// One choice of the person's, from the friendships before it to those after it, or why not.
pub fn act(bonds: &[Value], input: &Value) -> Res<Vec<Value>> {
    let (a, b) = (text(input, "a"), text(input, "b"));
    if a.is_empty() || b.is_empty() || a == b { fail!("{NOBODY}"); }
    let (first, second) = if a < b { (a, b) } else { (b, a) };
    let mut next = bonds.to_vec();
    let at = next.iter().position(|r| r["a"] == first && r["b"] == second);
    match text(input, "do") {
        "offer" => if at.is_none() { if next.len() >= LIMIT { fail!("{FULL}"); } next.push(json!({"a": first, "b": second, "scene": "offered", "decoration": "offered", "bench": "offered"})); },
        "choose" => {
            let (part, to) = (text(input, "part"), text(input, "to"));
            if to == "offered" || !PARTS.iter().any(|p| p.0 == part && p.1.contains(&to)) { fail!("{INVALID}"); }
            next[at.ok_or(Fail::new(NOTHING))?][part] = json!(to);
        }
        "forget" => { next.remove(at.ok_or(Fail::new(NOTHING))?); }
        _ => fail!("{INVALID}"),
    }
    Ok(next)
}
/// The crew, each with what they do now, and every friendship of two of them, oldest first.
pub fn view(p: &Profile, w: &Workbench, hour: i64) -> Res<Value> {
    let bonds = rows(p).ok_or(Fail::new(UNREADABLE))?;
    let tasks = w.tasks();
    let job = |who: &str| tasks.iter().find(|t| t["crew"] == who && (t["state"] == "queued" || t["state"] == "running")).cloned();
    let one = |id: &str, name: &str, who: &str| (id.to_owned(), json!({"id": id, "name": name, "job": job(who), "doing": doing(name, hour)}));
    let all: Map<String, Value> = CREW.iter().map(|c| one(c.0, c.1, c.1)).chain(crew::staff(p).iter().map(|r| one(text(r, "id"), text(r, "name"), text(r, "id")))).collect();
    let told: Vec<Value> = bonds.iter().filter_map(|r| {
        let (a, b) = (all.get(text(r, "a"))?, all.get(text(r, "b"))?);
        let mut row = r.clone();
        row["names"] = json!(format!("{} and {}", text(a, "name"), text(b, "name")));
        row["story"] = scene(a, b);
        Some(row)
    }).collect();
    Ok(json!({"crew": all.values().collect::<Vec<_>>(), "unknown": bonds.len() - told.len(), "bonds": told}))
}
/// Takes a choice and saves it: the friendships then. What changes nothing saves nothing.
pub fn choose(p: &mut Profile, input: &Value) -> Res<Vec<Value>> {
    let bonds = rows(p).ok_or(Fail::new(UNREADABLE))?;
    let here = |k: &str| { let id = text(input, k); CREW.iter().any(|c| c.0 == id) || crew::on_staff(p, id) };
    if text(input, "do") == "offer" && !(here("a") && here("b")) { fail!("{NOBODY}"); }
    let next = act(&bonds, input)?;
    if next != bonds { p.set_value(SECTION, "", json!({"bonds": next})).map_err(|_| Fail::new("Could not save the choice."))?; }
    Ok(next)
}
/// A checked copy of what is saved, or nothing when it cannot be read.
fn rows(p: &Profile) -> Option<Vec<Value>> {
    let Some(raw) = p.state.get(SECTION) else { return Some(vec![]) };
    let saved = raw.get("bonds")?.as_array()?;
    if gd::map(raw).len() != 1 || saved.len() > LIMIT { return None; }
    let mut rows: Vec<Value> = vec![];
    for r in saved {
        let (a, b) = (r.get("a")?.as_str()?, r.get("b")?.as_str()?);
        if gd::map(r).len() != 5 || a.is_empty() || a >= b || !PARTS.iter().all(|p| p.1.contains(&text(r, p.0))) || rows.iter().any(|o| o["a"] == a && o["b"] == b) { return None; }
        rows.push(r.clone());
    }
    Some(rows)
}
