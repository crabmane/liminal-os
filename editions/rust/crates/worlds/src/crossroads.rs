//! crossroads.gd: a writing notebook. A draft never changes published canon, and each revision of the
//! canon names the characters of the story who know it. A branch takes the canon of a universe along
//! and can bring an entry home. Nothing leaves the profile.
use crate::{gd, gd::{same_name, whole}, profile::Profile, somnia::hash};
use liminal_base::{fail, json, Fail, Res, Value};

pub const MAX_UNIVERSES: usize = 8;
pub const MAX_CHARACTERS: usize = 24;
pub const MAX_ENTRIES: usize = 48;
pub const MAX_HISTORY: usize = 3;
const MAX_REVISIONS: i64 = 1_000_000;
pub const MAX_NAME: usize = 80;
pub const MAX_BODY: usize = 3000;
pub const MAX_STORE_BYTES: usize = 262_144;
pub const UNREADABLE: &str = "The saved CROSSROADS notebook uses a format this build cannot read. Nothing from it is listed, and nothing will be saved over it.";
const UNREAD: &str = "Could not read the CROSSROADS notebook; no changes made.";
const TAKEN: &str = "That universe title already exists.";
const FULL: &str = "The universe limit was reached.";
const NO_WORLD: &str = "Choose an existing universe.";
const NO_HOME: &str = "This universe has no recorded original.";
const REVISIONS: &str = "The revision limit was reached.";
const NO_DRAFT: &str = "Choose an entry with a pending draft.";

#[derive(Clone, Debug, PartialEq, Eq)]
struct Revision { number: i64, title: String, body: String, known: Vec<i64> }
#[derive(Clone, Debug)]
struct Entry { id: i64, draft: Option<Revision>, canon: Vec<Revision> }
/// For one shared entry, the two revisions of the canon that last agreed.
#[derive(Clone, Debug)]
struct Link { entry: i64, at: i64, home: i64, home_at: i64 }
#[derive(Clone, Debug)]
struct World { id: i64, title: String, cast: Vec<(i64, String)>, entries: Vec<Entry>, origin: Option<(i64, Vec<Link>)> }

impl Revision {
    fn told(&self) -> Value { json!({"revision": self.number, "title": self.title, "body": self.body, "characters": self.known}) }
    fn row(&self, id: i64, status: &str) -> Value { let mut r = self.told(); r["id"] = json!(id); r["status"] = json!(status); r }
}
impl World {
    fn told(&self) -> Value {
        let mut out = json!({"id": self.id, "title": self.title, "characters": self.cast_told(), "entries": self.entries.iter().map(|e| json!({"id": e.id, "draft": e.draft.as_ref().map_or(json!({}), Revision::told), "canon": e.canon.iter().map(Revision::told).collect::<Vec<_>>()})).collect::<Vec<_>>()});
        if let Some((home, links)) = &self.origin { out["origin"] = json!({"universe": home, "entries": links.iter().map(|l| json!({"entry": l.entry, "at": l.at, "home": l.home, "home_at": l.home_at})).collect::<Vec<_>>()}); }
        out
    }
    fn cast_told(&self) -> Vec<Value> { self.cast.iter().map(|(id, name)| json!({"id": id, "name": name})).collect() }
    fn entry(&self, id: i64) -> Option<&Entry> { self.entries.iter().find(|e| e.id == id) }
    fn name(&self, id: i64) -> &str { self.cast.iter().find(|c| c.0 == id).map_or("", |c| &c.1) }
    /// The one rule for which names are the same character: as they are compared when one is added.
    fn named(&self, name: &str) -> Option<i64> { self.cast.iter().find(|c| same_name(&c.1, name)).map(|c| c.0) }
    fn link(&self, entry: i64) -> Option<&Link> { self.origin.as_ref()?.1.iter().find(|l| l.entry == entry) }
    /// A revision with its audience by name, which is how two universes share a cast.
    fn by_name(&self, r: &Revision) -> Value { json!({"revision": r.number, "title": r.title, "body": r.body, "known_to": r.known.iter().map(|id| self.name(*id)).collect::<Vec<_>>()}) }
}
fn last(e: Option<&Entry>) -> Option<&Revision> { e?.canon.last() }
fn agree(world: &World, here: &Revision, home: &World, there: &Revision) -> bool {
    here.title == there.title && here.body == there.body && here.known.len() == there.known.len() && here.known.iter().all(|id| home.named(world.name(*id)).is_some_and(|n| there.known.contains(&n)))
}
/// Who changed an entry since the two last agreed: "same", "changed" (here only), "home" (the original
/// only), "both" or "new" (not in the original).
fn state(world: &World, home: &World, e: &Entry) -> &'static str {
    let Some(link) = world.link(e.id) else { return "new" };
    let (Some(here), Some(there)) = (e.canon.last(), last(home.entry(link.home))) else { return "new" };
    if agree(world, here, home, there) { "same" } else if here.number == link.at { "home" } else if there.number == link.home_at { "changed" } else { "both" }
}

fn bounded(v: Option<&Value>, limit: usize) -> Option<&str> { v.and_then(Value::as_str).filter(|s| s.len() <= limit && !gd::strip(s).is_empty()) }
fn number(v: Option<&Value>, limit: i64) -> Option<i64> { whole(v, 1, limit) }
fn audience(raw: &[i64], cast: &[(i64, String)]) -> Option<Vec<i64>> {
    if raw.len() > MAX_CHARACTERS || !raw.iter().all(|id| cast.iter().any(|c| c.0 == *id)) { return None; }
    let mut ids = raw.to_vec();
    ids.sort();
    ids.dedup();
    Some(ids)
}
fn revision(raw: &Value, cast: &[(i64, String)], previous: i64) -> Option<Revision> {
    let n = number(raw.get("revision"), MAX_REVISIONS).filter(|n| *n > previous)?;
    let known = raw.get("characters")?.as_array()?.iter().map(|v| number(Some(v), MAX_CHARACTERS as i64)).collect::<Option<Vec<_>>>()?;
    Some(Revision { number: n, title: bounded(raw.get("title"), MAX_NAME)?.into(), body: bounded(raw.get("body"), MAX_BODY)?.into(), known: audience(&known, cast)? })
}
fn restore(raw: &Value, expected: i64, earlier: &[World]) -> Option<World> {
    number(raw.get("id"), MAX_UNIVERSES as i64).filter(|id| *id == expected)?;
    let mut world = World { id: expected, title: bounded(raw.get("title"), MAX_NAME)?.into(), cast: vec![], entries: vec![], origin: None };
    for (i, actor) in raw.get("characters")?.as_array().filter(|a| a.len() <= MAX_CHARACTERS)?.iter().enumerate() {
        let id = number(actor.get("id"), MAX_CHARACTERS as i64).filter(|id| *id == i as i64 + 1)?;
        world.cast.push((id, bounded(actor.get("name"), MAX_NAME)?.into()));
    }
    for (i, item) in raw.get("entries")?.as_array().filter(|a| a.len() <= MAX_ENTRIES)?.iter().enumerate() {
        let id = number(item.get("id"), MAX_ENTRIES as i64).filter(|id| *id == i as i64 + 1)?;
        let draft = item.get("draft")?.as_object()?;
        let mut canon: Vec<Revision> = vec![];
        for r in item.get("canon")?.as_array().filter(|c| c.len() <= MAX_HISTORY)? { canon.push(revision(r, &world.cast, canon.last().map_or(0, |r| r.number))?); }
        let pending = if draft.is_empty() { None } else { Some(revision(&item["draft"], &world.cast, canon.last().map_or(0, |r| r.number))?) };
        if pending.is_none() && canon.is_empty() { return None; }
        world.entries.push(Entry { id, draft: pending, canon });
    }
    if let Some(origin) = raw.get("origin") { world.origin = Some(restore_origin(origin, &world, earlier)?); }
    Some(world)
}
fn restore_origin(raw: &Value, world: &World, earlier: &[World]) -> Option<(i64, Vec<Link>)> {
    let rows = raw.get("entries")?.as_array().filter(|r| !r.is_empty() && r.len() <= world.entries.len() && gd::map(raw).len() == 2)?;
    let from = number(raw.get("universe"), MAX_UNIVERSES as i64)?;
    let home = earlier.iter().find(|w| w.id == from)?;
    let mut links: Vec<Link> = vec![];
    for item in rows {
        let n = |k: &str, most: i64| number(item.get(k), most).filter(|_| gd::map(item).len() == 4);
        let l = Link { entry: n("entry", MAX_ENTRIES as i64)?, at: n("at", MAX_REVISIONS)?, home: n("home", MAX_ENTRIES as i64)?, home_at: n("home_at", MAX_REVISIONS)? };
        let (here, there) = (last(world.entry(l.entry))?, last(home.entry(l.home))?);
        if l.at > here.number || l.home_at > there.number || links.iter().any(|o| o.entry == l.entry || o.home == l.home) { return None; }
        links.push(l);
    }
    Some((from, links))
}
fn snapshot(p: &Profile) -> Option<Vec<World>> {
    let raw = p.section("crossroads");
    if raw.is_empty() { return Some(vec![]); }
    number(raw.get("version"), 1)?;
    let mut worlds = vec![];
    for item in raw.get("universes")?.as_array().filter(|w| w.len() <= MAX_UNIVERSES)? { worlds.push(restore(item, worlds.len() as i64 + 1, &worlds)?); }
    Some(worlds)
}
fn read(p: &Profile) -> Res<Vec<World>> { snapshot(p).ok_or(Fail::new(UNREAD)) }
fn find(worlds: &[World], id: i64) -> Option<&World> { worlds.iter().find(|w| w.id == id) }
fn world(p: &Profile, id: i64) -> Option<World> { snapshot(p)?.into_iter().find(|w| w.id == id) }
fn store(p: &mut Profile, mut worlds: Vec<World>) -> Res<()> {
    // For every branch, the revisions at which it and its original now agree, however they came to.
    for i in 0..worlds.len() {
        let Some((home, mut links)) = worlds[i].origin.clone() else { continue };
        for l in &mut links {
            let (Some(there), Some(here)) = (find(&worlds, home).and_then(|h| last(h.entry(l.home)).map(|r| (h, r))), last(worlds[i].entry(l.entry))) else { continue };
            if agree(&worlds[i], here, there.0, there.1) { l.at = here.number; l.home_at = there.1.number; }
        }
        worlds[i].origin = Some((home, links));
    }
    let data = json!({"universes": worlds.iter().map(World::told).collect::<Vec<_>>(), "version": 1});
    if gd::stringify(&data, "").len() > MAX_STORE_BYTES { fail!("The CROSSROADS local notebook storage limit was reached."); }
    p.set_value("crossroads", "", data).map_err(|_| Fail::new("Could not save CROSSROADS changes."))
}

/// A saved notebook this build cannot restore whole. An empty one is readable.
pub fn unreadable(p: &Profile) -> bool { snapshot(p).is_none() }
pub fn universes(p: &Profile) -> Vec<(i64, String)> { snapshot(p).unwrap_or_default().into_iter().map(|w| (w.id, w.title)).collect() }
fn new_title<'a>(worlds: &[World], title: &'a str) -> Res<&'a str> {
    if worlds.len() >= MAX_UNIVERSES { fail!("{FULL}"); }
    if worlds.iter().any(|w| same_name(&w.title, title)) { fail!("{TAKEN}"); }
    Ok(title)
}
fn name(s: &str) -> Option<&str> { let s = gd::strip(s); (!s.is_empty() && s.len() <= MAX_NAME).then_some(s) }
pub fn create_universe(p: &mut Profile, title: &str) -> Res<i64> {
    let title = name(title).ok_or(Fail::new("Enter a universe title up to 80 UTF-8 bytes."))?;
    let mut worlds = read(p)?;
    new_title(&worlds, title)?;
    let id = worlds.len() as i64 + 1;
    worlds.push(World { id, title: title.into(), cast: vec![], entries: vec![], origin: None });
    store(p, worlds)?;
    Ok(id)
}

/// A branch takes only the canon that can be seen now, never a draft or what was superseded.
fn branch(worlds: &[World], source: i64, title: &str) -> Res<(World, String)> {
    let title = new_title(worlds, title)?;
    let from = find(worlds, source).ok_or(Fail::new(NO_WORLD))?;
    let mut w = World { id: worlds.len() as i64 + 1, title: title.into(), cast: from.cast.clone(), entries: vec![], origin: None };
    let mut links = vec![];
    for e in &from.entries {
        let Some(now) = e.canon.last() else { continue };
        let id = w.entries.len() as i64 + 1;
        w.entries.push(Entry { id, draft: None, canon: vec![now.clone()] });
        links.push(Link { entry: id, at: now.number, home: e.id, home_at: now.number });
    }
    if links.is_empty() { fail!("Approve at least one canon entry before branching."); }
    w.origin = Some((source, links));
    let proof = hash(json!(["crossroads-branch-v1", source, w.told()]));
    Ok((w, proof))
}
fn branch_title(title: &str) -> Res<&str> { name(title).ok_or(Fail::new("Enter a branch title up to 80 UTF-8 bytes.")) }
/// The universe a branch would be, and the fingerprint of this review.
pub fn preview_branch(p: &Profile, source: i64, title: &str) -> Res<(Value, String)> { let title = branch_title(title)?; branch(&read(p)?, source, title).map(|(w, proof)| (w.told(), proof)) }
pub fn create_branch(p: &mut Profile, source: i64, title: &str, fingerprint: &str) -> Res<i64> {
    let title = branch_title(title)?;
    let mut worlds = read(p)?;
    let (w, proof) = branch(&worlds, source, title)?;
    if fingerprint != proof { fail!("The reviewed canon, cast or destination changed. Preview again."); }
    let id = w.id;
    worlds.push(w);
    store(p, worlds)?;
    Ok(id)
}
pub fn has_origin(p: &Profile, universe: i64) -> bool { world(p, universe).is_some_and(|w| w.origin.is_some()) }
fn pair(worlds: &[World], branch: i64) -> Res<(&World, &World)> {
    find(worlds, branch).and_then(|w| Some((w, find(worlds, w.origin.as_ref()?.0)?))).ok_or(Fail::new(NO_HOME))
}
/// The canon of a branch beside that of its original. Drafts on either side are not looked at.
pub fn compare_branch(p: &Profile, branch: i64) -> Res<Value> {
    let worlds = read(p)?;
    let (w, home) = pair(&worlds, branch)?;
    let mut rows = vec![];
    for e in &w.entries {
        let Some(now) = e.canon.last() else { continue };
        let mut row = now.row(e.id, "canon");
        row["state"] = json!(state(w, home, e));
        if let Some(there) = w.link(e.id).and_then(|l| last(home.entry(l.home))) { row["there"] = json!(there.number); }
        rows.push(row);
    }
    for e in home.entries.iter().filter(|e| !w.origin.iter().any(|o| o.1.iter().any(|l| l.home == e.id))) {
        let Some(now) = e.canon.last() else { continue };
        let mut row = now.row(e.id, "canon");
        row["state"] = json!("missing");
        rows.push(row);
    }
    Ok(json!({"ok": true, "title": w.title, "home": home.title, "rows": rows}))
}
/// What bringing an entry home would do, worked out on a copy.
fn bring(worlds: &mut [World], branch: i64, entry: i64) -> Res<(Value, i64)> {
    let (w, home) = pair(worlds, branch)?;
    let e = w.entry(entry).filter(|e| !e.canon.is_empty()).ok_or(Fail::new("Choose an entry with approved canon."))?;
    let state = state(w, home, e);
    if !matches!(state, "changed" | "both" | "new") { fail!("This branch has nothing newer for that entry."); }
    let now = e.canon[e.canon.len() - 1].clone();
    let names: Vec<String> = now.known.iter().map(|id| w.name(*id).to_owned()).collect();
    let (from, mut link) = (home.id, w.link(entry).cloned());
    let (branch_at, home_at) = ((w.id - 1) as usize, (home.id - 1) as usize);
    if link.is_none() {
        if home.entries.len() >= MAX_ENTRIES { fail!("The original's entry limit was reached."); }
        let new = Link { entry, at: now.number, home: home.entries.len() as i64 + 1, home_at: 1 };
        worlds[home_at].entries.push(Entry { id: new.home, draft: None, canon: vec![] });
        if let Some(o) = &mut worlds[branch_at].origin { o.1.push(new.clone()); }
        link = Some(new);
    }
    let Some(target) = link.map(|l| (l.home - 1) as usize) else { fail!("{NO_HOME}") };
    let home = &mut worlds[home_at];
    let before = home.entries[target].canon.last().map(|r| home.by_name(r));
    let (mut known, mut joins) = (vec![], vec![]);
    for name in names {
        let id = match home.named(&name) { Some(id) => id, None => {
            if home.cast.len() >= MAX_CHARACTERS { fail!("The original's character limit was reached."); }
            let id = home.cast.len() as i64 + 1;
            home.cast.push((id, name.clone()));
            joins.push(name);
            id
        } };
        known.push(id);
    }
    known.sort();
    let number = home.entries[target].canon.last().map_or(0, |r| r.number) + 1;
    // A pending draft in the original keeps its words. Its number has to stay above the canon's.
    let mut draft = json!({});
    let mut highest = number;
    if let Some(d) = home.entries[target].draft.as_mut().filter(|d| d.number <= number) {
        draft = json!({"from": d.number, "to": number + 1});
        d.number = number + 1;
        highest = number + 1;
    }
    if highest > MAX_REVISIONS { fail!("{REVISIONS}"); }
    let after = Revision { number, title: now.title, body: now.body, known };
    let mut plan = json!({"ok": true, "home": home.title, "state": state, "before": before.unwrap_or(json!({})), "after": home.by_name(&after), "joins": joins, "draft": draft});
    home.entries[target].canon.push(after);
    trim(&mut home.entries[target].canon);
    plan["fingerprint"] = json!(hash(json!(["crossroads-return-v1", branch, entry, from, now.number, plan])));
    Ok((plan, number))
}
fn trim(canon: &mut Vec<Revision>) { if canon.len() > MAX_HISTORY { canon.remove(0); } }
pub fn preview_return(p: &Profile, branch: i64, entry: i64) -> Res<Value> { bring(&mut read(p)?, branch, entry).map(|r| r.0) }
/// Makes the canon of a branch's entry the next revision of the original's. The branch keeps its own.
pub fn return_entry(p: &mut Profile, branch: i64, entry: i64, fingerprint: &str) -> Res<i64> {
    let mut worlds = read(p)?;
    let (plan, number) = bring(&mut worlds, branch, entry)?;
    if plan["fingerprint"] != fingerprint { fail!("The branch or the original changed. Review this entry again."); }
    store(p, worlds)?;
    Ok(number)
}

pub fn characters(p: &Profile, universe: i64) -> Vec<(i64, String)> { world(p, universe).map_or(vec![], |w| w.cast) }
pub fn create_character(p: &mut Profile, universe: i64, who: &str) -> Res<i64> {
    let who = name(who).ok_or(Fail::new("Enter a character name up to 80 UTF-8 bytes."))?;
    let mut worlds = read(p)?;
    let w = worlds.iter_mut().find(|w| w.id == universe).ok_or(Fail::new(NO_WORLD))?;
    if w.cast.len() >= MAX_CHARACTERS { fail!("The character limit was reached."); }
    if w.named(who).is_some() { fail!("That character already exists in this universe."); }
    let id = w.cast.len() as i64 + 1;
    w.cast.push((id, who.into()));
    store(p, worlds)?;
    Ok(id)
}
/// The entries: for the person canon and drafts, for a character (not 0) only the canon they know.
pub fn entries(p: &Profile, universe: i64, character: i64) -> Vec<Value> {
    let Some(w) = world(p, universe).filter(|w| character == 0 || w.cast.iter().any(|c| c.0 == character)) else { return vec![] };
    let mut rows = vec![];
    for e in &w.entries {
        if let Some(now) = e.canon.last().filter(|r| character == 0 || r.known.contains(&character)) { rows.push(now.row(e.id, "canon")); }
        if let Some(d) = e.draft.as_ref().filter(|_| character == 0) { rows.push(d.row(e.id, "draft")); }
    }
    rows
}
/// Older revisions a character once knew. A draft, or what others were told, never shows.
pub fn knowledge_history(p: &Profile, universe: i64, character: i64) -> Vec<Value> {
    let Some(w) = world(p, universe).filter(|w| w.cast.iter().any(|c| c.0 == character)) else { return vec![] };
    w.entries.iter().flat_map(|e| e.canon.iter().rev().skip(1).rev().filter(|r| r.known.contains(&character)).map(|r| { let mut row = r.row(e.id, "superseded"); if let Some(m) = row.as_object_mut() { m.shift_remove("characters"); } row })).collect()
}
/// The canon of a universe, or what one character knows of it. No draft is in it.
pub fn export_canon(p: &Profile, universe: i64, character: i64) -> Option<Value> {
    let w = world(p, universe)?;
    let mut scope = json!({"version": 2, "universe": {"id": w.id, "title": w.title}});
    if character == 0 { scope["characters"] = json!(w.cast_told()); } else { let c = w.cast.iter().find(|c| c.0 == character)?; scope["character"] = json!({"id": c.0, "name": c.1}); }
    scope["canon"] = entries(p, universe, character).into_iter().filter(|r| r["status"] == "canon").map(|mut r| { if let Some(m) = r.as_object_mut().filter(|_| character != 0) { m.shift_remove("characters"); } r }).collect();
    Some(scope)
}
pub fn history(p: &Profile, universe: i64, entry: i64) -> Vec<Value> {
    let canon = world(p, universe).and_then(|w| w.entry(entry).map(|e| e.canon.clone())).unwrap_or_default();
    canon.iter().enumerate().map(|(i, r)| r.row(entry, if i + 1 == canon.len() { "canon" } else { "superseded" })).collect()
}
/// Saves a draft of a new entry (0) or of one that is there, and gives the entry and the revision.
pub fn save_draft(p: &mut Profile, universe: i64, title: &str, body: &str, known: &[i64], entry: i64) -> Res<(i64, i64)> {
    let (Some(title), Some(body)) = (name(title), Some(body).filter(|b| b.len() <= MAX_BODY && !gd::strip(b).is_empty())) else { fail!("Enter a title (80 UTF-8 bytes) and an entry body (3,000 UTF-8 bytes).") };
    let mut worlds = read(p)?;
    let w = worlds.iter_mut().find(|w| w.id == universe).ok_or(Fail::new(NO_WORLD))?;
    let known = audience(known, &w.cast).ok_or(Fail::new("Choose only characters from this universe."))?;
    if entry == 0 {
        if w.entries.len() >= MAX_ENTRIES { fail!("The universe entry limit was reached."); }
        w.entries.push(Entry { id: w.entries.len() as i64 + 1, draft: None, canon: vec![] });
    }
    let id = if entry == 0 { w.entries.len() as i64 } else { entry };
    let e = w.entries.iter_mut().find(|e| e.id == id).ok_or(Fail::new("Choose an existing entry from this universe."))?;
    let number = e.draft.as_ref().or(e.canon.last()).map_or(0, |r| r.number) + 1;
    if number > MAX_REVISIONS { fail!("{REVISIONS}"); }
    e.draft = Some(Revision { number, title: title.into(), body: body.into(), known });
    store(p, worlds)?;
    Ok((id, number))
}
fn proof(universe: i64, entry: i64, d: &Revision) -> String { hash(json!(["crossroads-canon-v1", universe, entry, d.number, d.title, d.body, d.known])) }
/// The pending draft of an entry with the fingerprint that approves it.
pub fn preview_canon(p: &Profile, universe: i64, entry: i64) -> Res<Value> {
    let d = world(p, universe).and_then(|w| w.entry(entry)?.draft.clone()).ok_or(Fail::new(NO_DRAFT))?;
    let mut row = d.row(entry, "draft");
    row["ok"] = json!(true);
    row["fingerprint"] = json!(proof(universe, entry, &d));
    Ok(row)
}
/// Publishes exactly the draft that was reviewed.
pub fn approve_canon(p: &mut Profile, universe: i64, entry: i64, fingerprint: &str) -> Res<i64> {
    let mut worlds = read(p)?;
    let e = worlds.iter_mut().find(|w| w.id == universe).and_then(|w| w.entries.iter_mut().find(|e| e.id == entry)).ok_or(Fail::new(NO_DRAFT))?;
    let d = e.draft.clone().ok_or(Fail::new(NO_DRAFT))?;
    if fingerprint != proof(universe, entry, &d) { fail!("The draft or its audience changed. Review the current draft before approval."); }
    let number = d.number;
    e.canon.push(d);
    trim(&mut e.canon);
    e.draft = None;
    store(p, worlds)?;
    Ok(number)
}
