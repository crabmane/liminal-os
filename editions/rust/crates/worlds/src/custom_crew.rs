//! custom_crew.gd: identity records only. Creating a member grants no model or tool access. Who
//! reports to a sub-agent is a section of its own, `crew_teams`, which a profile has once somebody does.
use crate::{exact_text::is_number, gd, gd::text, profile::Profile};
use liminal_base::{fail, ids, json, Fail, Map, Res, Value};

pub const LEADS: [&str; 3] = ["June", "Kit", "Moss"];
pub const LIMIT: usize = 16;
pub const TEAMS: &str = "crew_teams";
const NAME: &str = "Enter a single-line name up to 64 UTF-8 bytes.";
const UNREAD: &str = "The stored crew roster could not be read.";
const UNSAVED: &str = "Could not save the custom crew roster.";
/// Who each sub-agent on staff reports to, in the order of the roster.
pub type Leads = Map<String, Value>;

pub fn allows_id(id: Option<&Value>) -> bool {
    id.and_then(Value::as_str).and_then(|s| s.strip_prefix("crew-")).is_some_and(|h| h.len() == 32 && h.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
}
pub fn allows_name(name: Option<&Value>) -> bool {
    name.and_then(Value::as_str).is_some_and(|n| !n.is_empty() && n.len() <= 64 && gd::strip(n) == n
        && !n.chars().any(|c| c < ' ' || matches!(c, '\u{7f}'..='\u{9f}' | '\u{2028}' | '\u{2029}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')))
}
fn new_id() -> String { format!("crew-{}", ids::hex(16)) }
fn active(row: &Value) -> bool { row.get("active").is_none_or(|v| v == true) }
fn lead(leads: &Leads, id: &str) -> String { leads.get(id).and_then(Value::as_str).unwrap_or("").into() }

/// The roster, or nothing when its layout is not one this build reads.
fn snapshot(p: &Profile) -> Option<Vec<Value>> {
    let Some(raw) = p.state.get("custom_crew") else { return Some(vec![]) };
    let raw = raw.as_object()?;
    if raw.is_empty() { return Some(vec![]); }
    let rows = raw.get("members")?.as_array()?;
    if raw.len() != 2 || !is_number(raw.get("version"), 1) || rows.len() > LIMIT { return None; }
    for (i, row) in rows.iter().enumerate() {
        let fields = row.as_object()?;
        if !allows_id(fields.get("id")) || !allows_name(fields.get("name")) || rows[..i].iter().any(|r| r["id"] == row["id"]) { return None; }
        // Travelers created outside HR retain their original two-field schema.
        if fields.len() != 2 && (fields.len() != 5 || !LEADS.contains(&text(row, "lead")) || !fields.get("active").is_some_and(Value::is_boolean) || !allows_id(fields.get("revision"))) { return None; }
    }
    Some(rows.clone())
}
fn roster(rows: Vec<Value>) -> Value { json!({"version": 1, "members": rows}) }

pub fn members(p: &Profile) -> Vec<Value> { snapshot(p).unwrap_or_default() }
fn find(p: &Profile, id: &str) -> Option<Value> { members(p).into_iter().find(|r| r["id"] == id) }
pub fn has(p: &Profile, id: &str) -> bool { find(p, id).is_some() }
pub fn on_staff(p: &Profile, id: &str) -> bool { find(p, id).is_some_and(|r| active(&r)) }
pub fn staff(p: &Profile) -> Vec<Value> { members(p).into_iter().filter(active).collect() }
/// A roster in a layout this build cannot read. It is left as saved and nobody is listed from it.
pub fn unreadable(p: &Profile) -> bool { snapshot(p).is_none() }

pub fn create(p: &mut Profile, name: &str) -> Res<String> { add(p, name, "") }
pub fn hire(p: &mut Profile, name: &str, lead: &str) -> Res<String> {
    if !LEADS.contains(&lead) { fail!("Choose a lead from the original crew."); }
    add(p, name, lead)
}
fn checked(name: &str) -> Res<&str> { let n = gd::strip(name); if allows_name(Some(&json!(n))) { Ok(n) } else { fail!("{NAME}") } }
fn add(p: &mut Profile, name: &str, lead: &str) -> Res<String> {
    let name = checked(name)?;
    let mut rows = snapshot(p).ok_or(Fail::new(UNREAD))?;
    if rows.len() >= LIMIT { fail!("The custom crew limit was reached."); }
    for _ in 0..4 {
        let id = new_id();
        if rows.iter().any(|r| r["id"] == *id) { continue; }
        rows.push(if lead.is_empty() { json!({"id": id, "name": name}) } else { json!({"id": id, "name": name, "lead": lead, "active": true, "revision": id}) });
        store(p, rows)?;
        return Ok(id);
    }
    fail!("Could not generate a unique crew identity.")
}
fn store(p: &mut Profile, rows: Vec<Value>) -> Res<()> { p.set_value("custom_crew", "", roster(rows)).map_err(|_| Fail::new(UNSAVED)) }

/// Takes in an identity made elsewhere under the ID it already has. An ID this profile holds anything
/// under is refused, so that nothing once saved for it comes back to life with the newcomer.
pub fn adopt(p: &mut Profile, id: &str, name: &str) -> Res<()> {
    let clean = gd::strip(name);
    if !allows_id(Some(&json!(id))) { fail!("That identity's ID cannot be used here."); }
    checked(clean)?;
    let mut rows = snapshot(p).ok_or(Fail::new(UNREAD))?;
    if rows.iter().any(|r| r["id"] == id) { fail!("That identity is already on this roster."); }
    if gd::stringify(&Value::Object(p.state.clone()), "").contains(id) { fail!("This profile already holds records under that ID, so it was not added."); }
    if rows.len() >= LIMIT { fail!("The custom crew limit was reached."); }
    rows.push(json!({"id": id, "name": clean}));
    store(p, rows)
}
pub fn rename(p: &mut Profile, id: &str, name: &str) -> Res<()> {
    let name = checked(name)?;
    let mut rows = snapshot(p).ok_or(Fail::new(UNREAD))?;
    let Some(row) = rows.iter_mut().find(|r| r["id"] == id) else { fail!("Choose an existing custom crew identity.") };
    if row["name"] == name { return Ok(()); }
    row["name"] = json!(name);
    store(p, rows)
}
/// The sections to save when somebody is fired or rehired, or nothing when the staff file changed.
/// Somebody fired leaves their team to the lead they reported to themselves.
pub fn employment_change(p: &Profile, id: &str, revision: &str) -> Option<Vec<(&'static str, Value)>> {
    let mut rows = members(p);
    let at = rows.iter().position(|r| r["id"] == id)?;
    if rows[at].get("lead").is_none() || rows[at]["revision"] != revision { return None; }
    let mut leads = bosses(p);
    let mut moved = vec![id.to_owned()];
    let was = active(&rows[at]);
    if was {
        let up = leads.get(id).cloned().unwrap_or_default();
        for (other, l) in leads.iter_mut() { if *l == id { *l = up.clone(); moved.push(other.clone()); } }
        leads.shift_remove(id);
    } else { leads.insert(id.into(), rows[at]["lead"].clone()); }
    rows[at]["active"] = json!(!was);
    changed(p, rows, &leads, &moved)
}
/// Teams led by sub-agents in a layout this build cannot read. They are left as saved, and everybody
/// reports to the original lead on their staff file.
pub fn teams_unreadable(p: &Profile) -> bool { under(p).is_none() }
fn under(p: &Profile) -> Option<Map<String, Value>> {
    let Some(raw) = p.state.get(TEAMS) else { return Some(Map::new()) };
    let raw = raw.as_object()?;
    if raw.is_empty() { return Some(Map::new()); }
    let lines = raw.get("under")?.as_object()?;
    let whole = raw.len() == 2 && is_number(raw.get("version"), 1) && lines.len() <= LIMIT
        && lines.iter().all(|(id, l)| allows_id(Some(&json!(id))) && gd::map(l).len() == 2 && allows_id(l.get("lead")) && allows_id(l.get("revision")));
    whole.then(|| lines.clone())
}
/// Who each sub-agent on staff reports to: one of the original crew, or another sub-agent's ID. A saved
/// line counts only for the staff file it was written with. One that leads to nobody on staff, or round
/// in a circle, falls back to the lead on the file.
pub fn bosses(p: &Profile) -> Leads {
    let rows: Map<String, Value> = members(p).into_iter().filter(|r| r.get("lead").is_some() && active(r)).map(|r| (text(&r, "id").to_owned(), r)).collect();
    let under = under(p).unwrap_or_default();
    let mut result: Leads = rows.iter().map(|(id, row)| {
        let line = under.get(id).filter(|l| l["revision"] == row["revision"] && rows.contains_key(text(l, "lead")));
        (id.clone(), line.unwrap_or(row)["lead"].clone())
    }).collect();
    for id in rows.keys() {
        let mut path: Vec<String> = vec![];
        let mut at = id.clone();
        while !LEADS.contains(&at.as_str()) && !path.contains(&at) { path.push(at.clone()); at = lead(&result, &at); }
        if let Some(from) = path.iter().position(|x| *x == at) { for looped in &path[from..] { result[looped] = rows[looped]["lead"].clone(); } }
    }
    result
}
/// Everybody below a sub-agent, however many teams down.
pub fn below(p: &Profile, id: &str) -> Vec<String> {
    let leads = bosses(p);
    leads.keys().filter(|o| *o != id && chain(&leads, o).iter().any(|x| x == id)).cloned().collect()
}
/// Moves a sub-agent on staff to another lead; their own team stays with them. A lead grants nothing.
pub fn change_lead(p: &mut Profile, id: &str, revision: &str, to: &str) -> Res<()> {
    let rows = members(p);
    let row = rows.iter().find(|r| r["id"] == id && r.get("lead").is_some() && active(r)).ok_or(Fail::new("Only sub-agents on staff report to a lead."))?;
    if row["revision"] != revision { fail!("The staff file changed. Review it again."); }
    let mut leads = bosses(p);
    if !LEADS.contains(&to) && !leads.contains_key(to) { fail!("Choose a lead from the original crew or a sub-agent on staff."); }
    if teams_unreadable(p) { fail!("The saved teams could not be read, so nobody was moved."); }
    if leads[id] == to { fail!("They already report to this lead."); }
    if to == id || chain(&leads, to).iter().any(|x| x == id) { fail!("Nobody can report to themselves or to somebody on their own team."); }
    leads[id] = json!(to);
    let sections = changed(p, rows, &leads, &[id.to_owned()]).ok_or(Fail::new("Could not update this staff file."))?;
    p.set_values(sections).map_err(|_| Fail::new(UNSAVED))
}
/// The leads above somebody, nearest first, the original one last.
fn chain(leads: &Leads, id: &str) -> Vec<String> {
    let mut path = vec![];
    let mut at = id.to_owned();
    while leads.contains_key(&at) { at = lead(leads, &at); path.push(at.clone()); }
    path
}
/// The staff file keeps the original lead at the top, in the layout older builds read; who stands
/// between is saved beside it. Everybody whose lead changes gets a new revision, so that no earlier
/// review of them still stands.
fn changed(p: &Profile, mut rows: Vec<Value>, leads: &Leads, moved: &[String]) -> Option<Vec<(&'static str, Value)>> {
    let mut under = Map::new();
    for row in &mut rows {
        if row.get("lead").is_none() { continue; }
        let id = text(row, "id").to_owned();
        let top = chain(leads, &id).pop().unwrap_or_else(|| text(row, "lead").into());
        if moved.contains(&id) || row["lead"] != *top {
            let fresh = new_id();
            if row["revision"] == *fresh { return None; }
            row["lead"] = json!(top);
            row["revision"] = json!(fresh);
        }
        if let Some(l) = leads.get(&id).filter(|l| !LEADS.contains(&l.as_str().unwrap_or(""))) { under.insert(id, json!({"lead": l, "revision": row["revision"]})); }
    }
    let mut sections = vec![("custom_crew", roster(rows))];
    // A profile without such teams stays as it was, and teams that cannot be read are left alone.
    if !teams_unreadable(p) && (!under.is_empty() || !p.section(TEAMS).is_empty()) { sections.push((TEAMS, json!({"version": 1, "under": under}))); }
    Some(sections)
}
