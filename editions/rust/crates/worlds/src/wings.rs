//! wings.gd: the generated wings of the Passage Gate, drawn by the desktop's own rules in
//! `liminal_station::geo`. What differs from the desktop: one seed, `after-hours`, one wing is looked at at
//! a time, at most 256 nooks are furnished in all, nooks live inside the profile, and a seed is drawn only
//! when it is plain printable text. The walkable map is not in this edition. Looking saves nothing.
use crate::{gd, gd::text, profile::Profile};
use liminal_base::{fail, json, Fail, Map, Res, Value};
use liminal_station::{geo, hood};

pub const SECTION: &str = "wing_nooks";
/// What the newest bulk change replaced, in an optional part of the profile.
pub const BULK: &str = "wing_bulk";
pub const SEED: &str = "after-hours";
const WORLD: &str = "local";
const MAX_BULK: usize = 25;
const LIMIT: usize = 256;
const STEPS: [(&str, i64, i64); 4] = [("north", 0, -1), ("east", 1, 0), ("south", 0, 1), ("west", -1, 0)];
pub const ITEMS: [(&str, &str); 5] = [("empty", "Empty"), ("sofa", "Settee"), ("plant", "Fern"), ("terminal", "CRT terminal"), ("lamp", "Reading lamp")];
pub const UNREADABLE: &str = "The saved wing nooks use a format this build cannot read. Nothing was changed.";
pub const FULL: &str = "This world has 256 furnished wings. Clear an existing nook before adding another.";
pub const NO_WING: &str = "Choose a generated wing inside the supported passage.";
pub const HOOD: &str = "The Crew Neighborhood keeps no nook. Choose a generated wing inside the supported passage.";
pub const HUB: &str = "The passage hub keeps no nook.";
pub const NOT_LISTED: &str = "Choose a listed passage furnishing.";
const MANY: &str = "Choose 1 to 25 wings for one bulk change.";
const ONCE: &str = "Choose each wing once in a bulk change.";
pub const NO_UNDO: &str = "There is no bulk nook change to undo for this seed.";
type Nooks = Map<String, Value>;
/// What stood in each nook before a change and after it.
pub type Changes = Map<String, Value>;

/// A place on the supported map as the station's own numbers.
fn near(cx: i64, cy: i64) -> Option<(i32, i32)> { let one = |n: i64| i32::try_from(n).ok().filter(|n| n.abs() <= geo::MAX_WING); Some((one(cx)?, one(cy)?)) }
/// Wings never reach north-west of the atrium: the dome stands there.
pub fn exists(cx: i64, cy: i64) -> bool { near(cx, cy).is_some_and(|(x, y)| geo::wing_exists(x, y)) }
/// The four wing slots that hold the hand-built Crew Neighborhood.
pub fn in_hood(cx: i64, cy: i64) -> bool { near(cx, cy).is_some_and(|(x, y)| hood::in_hood(x, y)) }
/// A wing whose nook can be furnished: a generated wing that is not the passage hub.
pub fn furnishable(cx: i64, cy: i64) -> bool { exists(cx, cy) && !in_hood(cx, cy) && (cx, cy) != (0, 0) }
/// A seed this build can draw exactly as the desktop does: plain printable text that JSON writes as it stands.
fn plain(seed: &str) -> bool { (1..=80).contains(&seed.len()) && seed.bytes().all(|b| (0x20..=0x7e).contains(&b) && b != b'"' && b != b'\\') }
fn theme(t: &geo::Theme) -> Value { let ink = |c: u32| format!("#{c:06x}"); json!({"id": t.id, "name": t.name, "a": ink(t.a), "b": ink(t.b), "wall": ink(t.wall), "lamp": ink(t.lamp)}) }
/// The wing at a place: rows of "1" (open) and "0" (wall) from north to south, how many tiles are open, and
/// its district. Nothing for a place or a seed this build does not draw.
pub fn chunk(cx: i64, cy: i64, seed: &str) -> Option<Value> {
    let (x, y) = near(cx, cy).filter(|_| plain(seed))?;
    let wing = geo::create_wing(seed, x, y, WORLD);
    let rows: Vec<String> = wing.grid.iter().map(|r| r.iter().map(|open| if *open { '1' } else { '0' }).collect()).collect();
    Some(json!({"rows": rows, "open": wing.grid.iter().flatten().filter(|o| **o).count(), "district": wing.theme.id, "name": wing.theme.name, "theme": theme(&wing.theme)}))
}
/// The part of the Crew Neighborhood that a wing slot covers: its rows of letters, the numbers of the homes
/// in it, in the order the crew move in, and the names of its other places. Fiction, and saves nothing.
pub fn neighborhood(cx: i64, cy: i64) -> Option<Value> {
    let (cx, cy) = near(cx, cy).filter(|(x, y)| hood::in_hood(*x, *y))?;
    let (left, top) = (hood::X + (cx + 2) * geo::SIZE, hood::Y + (cy - 1) * geo::SIZE);
    let mut places: Vec<&str> = vec![];
    let rows: Vec<String> = (0..geo::SIZE).map(|y| (0..geo::SIZE).filter_map(|x| hood::kind(left + x, top + y)).map(|k| { if let Some(n) = hood::name(k).filter(|n| !places.contains(n)) { places.push(n); } char::from(k) }).collect()).collect();
    let homes: Vec<usize> = hood::HOMES.iter().enumerate().filter(|(_, ((x, y), _))| (left..left + geo::SIZE).contains(x) && (top..top + geo::SIZE).contains(y)).map(|(i, _)| i).collect();
    // Its colours are saved without a district of their own.
    let mut ink = theme(&hood::THEME);
    ink.as_object_mut().map(|t| t.shift_remove("id"));
    Some(json!({"rows": rows, "homes": homes, "places": places, "theme": ink, "all": hood::HOMES.len()}))
}
pub(crate) fn key(cx: i64, cy: i64) -> String { format!("{cx},{cy}") }
/// Whether a saved key is one this build writes for a wing whose nook can be furnished.
pub(crate) fn is_place(text: &str) -> bool {
    text.split_once(',').and_then(|(x, y)| Some((x.parse().ok()?, y.parse().ok()?))).is_some_and(|(x, y): (i64, i64)| key(x, y) == text && furnishable(x, y))
}
/// Every wing within `reach` of one that stands and keeps a nook, row by row.
pub fn around(cx: i64, cy: i64, reach: i64) -> Vec<(i64, i64)> { (cy - reach..=cy + reach).flat_map(|y| (cx - reach..=cx + reach).map(move |x| (x, y))).filter(|(x, y)| furnishable(*x, *y)).collect() }

/// The wing at a place with its saved nook and the ways on from it. Saves nothing.
pub fn view(p: &Profile, cx: i64, cy: i64) -> Res<Value> {
    let (seeds, total) = saved(p).ok_or(Fail::new(UNREADABLE))?;
    if !exists(cx, cy) { fail!("{NO_WING}"); }
    let nooks = nooks(&seeds);
    let walks: Vec<&str> = STEPS.iter().filter(|(_, x, y)| exists(cx + x, cy + y)).map(|s| s.0).collect();
    let hub = (cx, cy) == (0, 0);
    let mut here = json!({"cx": cx, "cy": cy, "hub": hub, "hood": in_hood(cx, cy), "walks": walks, "item": "empty", "furnished": nooks.len(), "total": total});
    if here["hood"] == true { return Ok(here); }
    for (k, v) in gd::map(&chunk(cx, cy, SEED).unwrap_or_default()) { here[k] = v.clone(); }
    if !hub { if let Some(item) = nooks.get(&key(cx, cy)) { here["item"] = item.clone(); } }
    Ok(here)
}
fn listed(item: &str) -> bool { ITEMS.iter().any(|i| i.0 == item) }
/// Puts a furnishing in the nook of a wing, or "empty" to clear it. The answer is whether that changed it.
pub fn furnish(p: &mut Profile, cx: i64, cy: i64, item: &str) -> Res<bool> {
    if !listed(item) { fail!("{NOT_LISTED}"); }
    if (cx, cy) == (0, 0) { fail!("{HUB}"); }
    if !exists(cx, cy) { fail!("{NO_WING}"); }
    if in_hood(cx, cy) { fail!("{HOOD}"); }
    let (seeds, total) = saved(p).ok_or(Fail::new(UNREADABLE))?;
    let now = nooks(&seeds);
    let place = key(cx, cy);
    let before = now.get(&place).and_then(Value::as_str).unwrap_or("empty").to_owned();
    if before == item { return Ok(false); }
    if item != "empty" && before == "empty" && total >= LIMIT { fail!("{FULL}"); }
    let seeds = changed(seeds, &Changes::from_iter([(place, json!([before, item]))]));
    p.set_value(SECTION, "", json!({"version": 1, "seeds": seeds})).map_err(|_| Fail::new("Could not save the wing nook."))?;
    Ok(true)
}
/// How many nooks the newest bulk change can still be asked to put back.
pub fn undoable(p: &Profile) -> usize { replaced(p).map_or(0, |k| k.len()) }
/// Puts one furnishing, or "empty", in every one of these nooks: all of it or none of it.
pub fn furnish_many(p: &mut Profile, list: &[(i64, i64)], item: &str) -> Res<Changes> {
    if !listed(item) { fail!("{NOT_LISTED}"); }
    if !(1..=MAX_BULK).contains(&list.len()) { fail!("{MANY}"); }
    let (seeds, total) = saved(p).ok_or(Fail::new(UNREADABLE))?;
    let now = nooks(&seeds);
    let mut changes = Changes::new();
    for (i, (x, y)) in list.iter().enumerate() {
        if in_hood(*x, *y) { fail!("{HOOD}"); }
        if !furnishable(*x, *y) { fail!("{NO_WING}"); }
        if list[..i].contains(&(*x, *y)) { fail!("{ONCE}"); }
        let prior = now.get(&key(*x, *y)).cloned().unwrap_or(json!("empty"));
        if prior != item { changes.insert(key(*x, *y), json!([prior, item])); }
    }
    bulk(p, seeds, total, changes, false)
}
/// Empties every nook of this seed.
pub fn clear(p: &mut Profile) -> Res<Changes> {
    let (seeds, total) = saved(p).ok_or(Fail::new(UNREADABLE))?;
    let changes = nooks(&seeds).into_iter().map(|(k, v)| (k, json!([v, "empty"]))).collect();
    bulk(p, seeds, total, changes, false)
}
/// Puts back what the newest bulk change replaced, except in a nook that was edited since: what changed, and
/// how many were left as they are.
pub fn undo(p: &mut Profile) -> Res<(Changes, usize)> {
    let ((seeds, total), kept) = saved(p).zip(replaced(p)).ok_or(Fail::new(UNREADABLE))?;
    if kept.is_empty() { fail!("{NO_UNDO}"); }
    let now = nooks(&seeds);
    let empty = json!("empty");
    let back: Changes = kept.iter().filter(|(k, v)| now.get(*k).unwrap_or(&empty) == &v[1]).map(|(k, v)| (k.clone(), json!([v[1], v[0]]))).collect();
    let skipped = kept.len() - back.len();
    Ok((bulk(p, seeds, total, back, true)?, skipped))
}
/// Saves the changes together with what can be undone afterwards. A furnishing that changes nothing saves
/// nothing and keeps the undo that is there; an undo is always used up.
fn bulk(p: &mut Profile, seeds: Nooks, total: usize, changes: Changes, undoing: bool) -> Res<Changes> {
    let added: i64 = changes.values().map(|c| i64::from(c[0] == "empty") - i64::from(c[1] == "empty")).sum();
    if added > 0 && total as i64 + added > LIMIT as i64 {
        let (what, advice) = if undoing { ("Undo", "Clear some nooks first.") } else { ("This change", "Clear some nooks or choose a smaller block.") };
        fail!("This world can hold {LIMIT} furnished wings and has {total}. {what} would add {added}. {advice}");
    }
    if changes.is_empty() && !undoing { return Ok(changes); }
    if replaced(p).is_none() { fail!("{UNREADABLE}"); }
    let kept = if undoing { json!({}) } else { json!({"seed": SEED, "nooks": changes}) };
    let sections = vec![(SECTION, json!({"version": 1, "seeds": changed(seeds, &changes)})), (BULK, kept)];
    p.set_values(sections).map_err(|_| Fail::new("Could not save the wing nooks."))?;
    Ok(changes)
}
fn nooks(seeds: &Nooks) -> Nooks { seeds.get(SEED).map(gd::map).cloned().unwrap_or_default() }
fn changed(mut seeds: Nooks, changes: &Changes) -> Nooks {
    let mut now = nooks(&seeds);
    for (place, c) in changes { if c[1] == "empty" { now.shift_remove(place); } else { now.insert(place.clone(), c[1].clone()); } }
    if now.is_empty() { seeds.shift_remove(SEED); } else { seeds.insert(SEED.into(), Value::Object(now)); }
    seeds
}
/// What the newest bulk change replaced, or nothing when that part is not exactly what this build writes.
fn replaced(p: &Profile) -> Option<Changes> {
    let Some(raw) = p.state.get(BULK) else { return Some(Changes::new()) };
    if raw.as_object()?.is_empty() { return Some(Changes::new()); }
    let nooks = raw.get("nooks")?.as_object()?;
    let pair = |v: &Value| v.as_array().is_some_and(|l| l.len() == 2 && l.iter().all(|i| i.as_str().is_some_and(listed)) && l[0] != l[1]);
    (gd::map(raw).len() == 2 && text(raw, "seed") == SEED && (1..=LIMIT).contains(&nooks.len()) && nooks.iter().all(|(k, v)| is_place(k) && pair(v))).then(|| nooks.clone())
}
/// Every saved nook by seed with their total, or nothing when the saved part is not exactly what this build
/// writes.
fn saved(p: &Profile) -> Option<(Nooks, usize)> {
    let Some(raw) = p.state.get(SECTION) else { return Some((Nooks::new(), 0)) };
    if raw.as_object()?.is_empty() { return Some((Nooks::new(), 0)); }
    let seeds = raw.get("seeds")?.as_object()?;
    if gd::map(raw).len() != 2 || raw.get("version")?.as_f64() != Some(1.0) { return None; }
    let mut total = 0;
    for (seed, kept) in seeds {
        let kept = kept.as_object().filter(|k| !k.is_empty() && plain(seed))?;
        if !kept.iter().all(|(place, item)| is_place(place) && item.as_str().is_some_and(|i| i != "empty" && listed(i))) { return None; }
        total += kept.len();
    }
    (total <= LIMIT).then(|| (seeds.clone(), total))
}
