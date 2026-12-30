//! somnia_life.gd: made-up daily life at the SOMNIA outpost: a routine for each room and three
//! supplies. A story with numbers that touches no task, permission or model and names nobody. A day
//! passes only when somebody asks for it, and looking saves nothing.
use crate::{gd, gd::{int, text, whole}, profile::Profile, somnia::{self, Outpost}};
use liminal_base::{fail, json, Fail, Map, Res, Value};

const SECTION: &str = "somnia_life";
pub const SUPPLIES: [(&str, &str); 3] = [("tea", "Moon tea"), ("oil", "Lamp oil"), ("thread", "Fog thread")];
const START: i64 = 3;
const GATHERED: i64 = 3;
const MADE: i64 = 2;
const FULL: i64 = 12;
pub const DAY_LIMIT: i64 = 9999;
pub const UNREADABLE: &str = "The saved outpost life uses a format this build cannot read. Nothing was changed.";
const NO_OUTPOST: &str = "Could not read the saved SOMNIA outpost.";
const NOT_HERE: &str = "The saved routine belongs to another outpost. Start this outpost's own first.";

/// What a room does in a day, the supply, and whether it makes or uses it.
fn routine(kind: &str) -> (&'static str, &'static str, bool) {
    match kind {
        "housing" => ("The beds are aired and the kettle is filled.", "tea", false),
        "commons" => ("Cups are set out under the slow clouds.", "tea", false),
        "archive" => ("Last night's dreams are read by lamplight and shelved.", "oil", false),
        "greenhouse" => ("The moon tea is watered and picked.", "tea", true),
        "lab" => ("A lamp is lit beside every sleeping instrument.", "oil", false),
        "studio" => ("Another hand's width of the long tapestry is woven.", "thread", false),
        "workshop" => ("Lamp oil is pressed and strained.", "oil", true),
        _ => ("Fog is combed from the railings and wound into thread.", "thread", true),
    }
}
fn supply(id: &str) -> Option<&'static str> { SUPPLIES.iter().find(|s| s.0 == id).map(|s| s.1) }
fn fresh(seed: &str) -> Value { json!({"version": 1, "seed": seed, "day": 0, "gathered": "", "stock": SUPPLIES.iter().map(|s| (s.0.to_string(), json!(START))).collect::<Map<_, _>>(), "quiet": []}) }
/// The rooms in the order of this day, which the seed and the day set.
fn order(o: &Outpost, day: i64) -> Vec<&'static str> {
    let mut l: Vec<_> = o.rooms.iter().map(|r| (somnia::hash(json!(["somnia-life-v1", o.seed, day, r.kind])), r.kind)).collect();
    l.sort();
    l.into_iter().map(|(_, k)| k).collect()
}
/// A record this build did not write the way it reads it is refused whole and left as saved.
fn snapshot(p: &Profile, here: &str) -> Option<Value> {
    let none = json!({});
    let raw = p.state.get(SECTION).unwrap_or(&none);
    let fields = raw.as_object()?;
    if fields.is_empty() { return Some(fresh(here)); }
    whole(raw.get("version"), 1, 1).filter(|_| fields.len() == 6)?;
    let day = whole(raw.get("day"), 0, DAY_LIMIT)?;
    let (seed, gathered) = (raw.get("seed")?.as_str()?, raw.get("gathered")?.as_str()?);
    let (stored, quiet) = (raw.get("stock")?.as_object().filter(|s| s.len() == SUPPLIES.len())?, raw.get("quiet")?.as_array()?);
    if !gathered.is_empty() && supply(gathered).is_none() || gathered.is_empty() != (day == 0) { return None; }
    let plan = somnia::layout_of(seed)?;
    let stock = SUPPLIES.iter().map(|s| Some((s.0.to_string(), json!(whole(stored.get(s.0), 0, FULL)?)))).collect::<Option<Map<_, _>>>()?;
    for (i, kind) in quiet.iter().enumerate() {
        if day == 0 || quiet[..i].contains(kind) || !plan.rooms.iter().any(|r| *kind == r.kind && !routine(r.kind).2) { return None; }
    }
    Some(json!({"version": 1, "seed": seed, "day": day, "gathered": gathered, "stock": stock, "quiet": quiet}))
}
fn here(p: &Profile) -> Res<(Outpost, Value)> {
    let o = somnia::layout(p).ok_or(Fail::new(NO_OUTPOST))?;
    let data = snapshot(p, &o.seed).ok_or(Fail::new(UNREADABLE))?;
    Ok((o, data))
}
fn store(p: &mut Profile, data: Value) -> Res<()> { p.set_value(SECTION, "", data).map_err(|_| Fail::new("Could not save the outpost's day.")) }

/// The routine as saved, or a first day not saved yet. `elsewhere` names the seed of another outpost
/// that the saved routine belongs to.
pub fn view(p: &Profile) -> Res<Value> {
    if !p.load_error.is_empty() { fail!("{}", p.load_error); }
    let (o, data) = here(p)?;
    if data["seed"] != o.seed { return Ok(json!({"ok": true, "elsewhere": data["seed"], "day": data["day"]})); }
    let day = int(&data["day"]);
    let rooms: Vec<Value> = if day == 0 { vec![] } else { order(&o, day) }.into_iter().filter_map(|kind| {
        let (line, uses, _) = routine(kind);
        let quiet = data["quiet"].as_array().is_some_and(|q| q.iter().any(|k| k == kind));
        let line = if quiet { format!("Quiet today: no {}.", supply(uses)?.to_lowercase()) } else { line.into() };
        Some(json!({"title": o.rooms.iter().find(|r| r.kind == kind)?.title, "quiet": quiet, "line": line}))
    }).collect();
    Ok(json!({"ok": true, "elsewhere": "", "day": day, "gathered": data["gathered"], "stock": data["stock"], "rooms": rooms}))
}
/// Lets one day pass after one supply was gathered. A room whose supply has run out has a quiet day
/// and loses nothing.
pub fn pass_day(p: &mut Profile, gather: &str) -> Res<()> {
    if supply(gather).is_none() { fail!("Choose a supply to gather."); }
    let (o, mut data) = here(p)?;
    if text(&data, "seed") != o.seed { fail!("{NOT_HERE}"); }
    let day = int(&data["day"]) + 1;
    if day > DAY_LIMIT { fail!("This outpost's story is full."); }
    let mut stock = gd::map(&data["stock"]).clone();
    let mut quiet = vec![];
    let mut more = |id: &str, by: i64| { let have = int(&stock[id]); if have + by < 0 { return false; } stock[id] = json!((have + by).min(FULL)); true };
    more(gather, GATHERED);
    for kind in order(&o, day) {
        let (_, what, makes) = routine(kind);
        if !more(what, if makes { MADE } else { -1 }) { quiet.push(kind); }
    }
    data["day"] = json!(day);
    data["gathered"] = json!(gather);
    data["stock"] = json!(stock);
    data["quiet"] = json!(quiet);
    store(p, data)
}
/// Replaces a routine saved for another outpost with the first day of this one.
pub fn start_here(p: &mut Profile) -> Res<()> {
    let (o, data) = here(p)?;
    if text(&data, "seed") == o.seed { Ok(()) } else { store(p, fresh(&o.seed)) }
}
