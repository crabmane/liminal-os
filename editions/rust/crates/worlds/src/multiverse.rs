//! multiverse.gd: where each traveler is, their train journeys and the SOMNIA site journal. A ride
//! takes twelve seconds of real time. `now` is Unix time in seconds; `ticks`, in milliseconds and
//! counted from the start of the app, keeps a train moving when the clock is set.
use crate::{custom_crew, exact_text::is_number, gd, gd::text, profile::Profile, world_registry::Registry};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const MALL: &str = "mall";
pub const RIDERS: [&str; 4] = ["you", "june", "kit", "moss"];
pub const SITES: [&str; 3] = ["east-garden", "quiet-stack", "observatory"];
pub const OFF_STAFF: &str = "A sub-agent off staff boards no train. Rehire them in the HR Department first.";
pub const RIDE_SECONDS: f64 = 12.0;
pub const UNREADABLE: &str = "The saved travel record uses a format this build cannot read. Nothing was changed.";
const NOBODY: &str = "Unknown traveler or invalid system time.";

pub struct Multiverse {
    pub registry: Registry,
    pub visitors: Map<String, Value>, pub log: Vec<Value>, pub sites: Map<String, Value>,
    /// The profile holds a travel record in another format. It is never saved over.
    pub unreadable: bool,
    /// What the record says of travelers, sites and worlds this build does not know. Saved again as it was.
    others: (Map<String, Value>, Vec<Value>, Map<String, Value>),
    /// Where a known traveler stands here while the record has them in a place this build does not know.
    shown: Map<String, Value>,
    anchors: Vec<(String, i64, f64)>,
}
fn number(v: Option<&Value>) -> Option<f64> { v.and_then(Value::as_f64) }
fn time(now: f64) -> bool { now.is_finite() && now >= 0.0 }
fn riding(v: &Value) -> bool { !gd::map(&v["ride"]).is_empty() }

pub fn rider_ids(p: &Profile) -> Vec<String> { RIDERS.iter().map(|s| s.to_string()).chain(custom_crew::members(p).iter().map(|m| text(m, "id").to_owned())).collect() }
pub fn rider_label(p: &Profile, id: &str) -> String {
    match id {
        "you" => "You".into(), "june" => "June".into(), "kit" => "Kit".into(), "moss" => "Moss".into(),
        id => custom_crew::members(p).iter().find(|m| m["id"] == id).map_or("Unknown traveler".into(), |m| text(m, "name").into()),
    }
}
/// A sub-agent off staff keeps their place, their journeys and a train they are on, and boards no other.
pub fn may_board(p: &Profile, id: &str) -> bool { RIDERS.contains(&id) || custom_crew::on_staff(p, id) }

impl Multiverse {
    pub fn new(p: &Profile) -> Self {
        let registry = Registry::new();
        let riders = rider_ids(p);
        let mut m = Self { registry, visitors: riders.iter().map(|id| (id.clone(), json!({"world": MALL, "ride": {}}))).collect(), log: vec![], sites: Map::new(), unreadable: false, others: Default::default(), shown: Map::new(), anchors: vec![] };
        let old = p.section("multiverse");
        if !is_number(old.get("schema"), 1) { m.unreadable = !old.is_empty(); return m; }
        if let Some(rows) = old.get("visitors").and_then(Value::as_object) {
            for id in &riders {
                let Some((row, world)) = rows.get(id).and_then(|r| Some((r, r.get("world")?.as_str()?))) else { continue };
                if m.registry.world(world).is_none() { continue; }
                m.visitors[id]["world"] = json!(world);
                let ride = &row["ride"];
                if let (Some(to), Some(from), Some(due)) = (ride.get("to").and_then(Value::as_str), number(ride.get("started")), number(ride.get("arrives"))) {
                    if m.registry.can_travel(world, to) && (due - from - RIDE_SECONDS).abs() < 0.01 { m.visitors[id]["ride"] = json!({"to": to, "started": from, "arrives": due}); }
                }
            }
            for (id, row) in rows {
                match m.visitors.get(id) {
                    None => { m.others.0.insert(id.clone(), row.clone()); }
                    Some(here) if row.is_object() && row.get("world") == Some(&here["world"]) && row.get("ride").is_none_or(|r| r.is_object() && riding(row) == riding(here)) && (row.get("ride").is_some() || !riding(here)) => {}
                    Some(here) => { m.shown.insert(id.clone(), here.clone()); m.others.0.insert(id.clone(), row.clone()); }
                }
            }
        }
        if let Some(log) = old.get("log").and_then(Value::as_array) {
            for row in &log[log.len().saturating_sub(40)..] {
                let known = row.get("rider").and_then(Value::as_str).is_some_and(|r| riders.iter().any(|id| id == r)) && matches!(text(row, "name"), "departed" | "arrived" | "cancelled")
                    && m.registry.world(text(row, "world")).is_some() && number(row.get("at")).is_some();
                if known { m.log.push(row.clone()); } else { m.others.1.push(row.clone()); }
            }
        }
        if let Some(sites) = old.get("sites").and_then(Value::as_object) {
            for id in SITES { if let Some(v) = sites.get(id).filter(|v| v.as_str().is_some_and(|s| gd::len(s) <= 2000)) { m.sites.insert(id.into(), v.clone()); } }
            for (id, v) in sites { if !m.sites.contains_key(id) { m.others.2.insert(id.clone(), v.clone()); } }
        }
        m
    }
    pub fn visitor(&self, p: &Profile, id: &str) -> Option<Value> {
        self.visitors.get(id).cloned().or_else(|| custom_crew::has(p, id).then(|| json!({"world": MALL, "ride": {}})))
    }
    pub fn board(&mut self, p: &mut Profile, id: &str, to: &str, now: f64, ticks: Option<i64>) -> Res<()> {
        let rider = self.visitor(p, id).filter(|_| time(now)).ok_or(Fail::new(NOBODY))?;
        if !may_board(p, id) { fail!("{OFF_STAFF}"); }
        if riding(&rider) { fail!("This traveler already has a train journey."); }
        let world = text(&rider, "world");
        if !self.registry.can_travel(world, to) { fail!("Travel must use a registered connection."); }
        let mut next = self.copy();
        next.0.insert(id.into(), json!({"world": world, "ride": {"to": to, "started": now, "arrives": now + RIDE_SECONDS}}));
        event(&mut next.1, id, "departed", world, now);
        self.write(p, next)?;
        self.anchors.retain(|a| a.0 != id);
        if let Some(t) = ticks { self.anchors.push((id.into(), t, 0.0)); }
        Ok(())
    }
    /// Seconds until the train arrives.
    pub fn remaining(&mut self, p: &Profile, id: &str, now: f64, ticks: Option<i64>) -> f64 {
        let Some(rider) = self.visitor(p, id).filter(riding) else { return 0.0 };
        if !time(now) { return RIDE_SECONDS; }
        let mut elapsed = (now - rider["ride"]["started"].as_f64().unwrap_or(0.0)).clamp(0.0, RIDE_SECONDS);
        if let Some(t) = ticks {
            // The clock says once, after a restart, how long the ride has lasted; then the ticks do.
            if !self.anchors.iter().any(|a| a.0 == id) { self.anchors.push((id.into(), t, elapsed)); }
            if let Some(a) = self.anchors.iter().find(|a| a.0 == id) { elapsed = a.2 + (t - a.1).max(0) as f64 / 1000.0; }
        }
        (RIDE_SECONDS - elapsed).clamp(0.0, RIDE_SECONDS)
    }
    pub fn cancel(&mut self, p: &mut Profile, id: &str, started: f64, now: f64, ticks: Option<i64>) -> Res<()> {
        let rider = self.visitor(p, id).filter(|_| time(now)).ok_or(Fail::new(NOBODY))?;
        if !riding(&rider) || rider["ride"]["started"].as_f64() != Some(started) { fail!("The selected trip changed; open its current ticket."); }
        if self.remaining(p, id, now, ticks) <= 0.0 { fail!("This train is already due. Wait for arrival to finish saving."); }
        let mut next = self.copy();
        next.0[id]["ride"] = json!({});
        event(&mut next.1, id, "cancelled", text(&rider, "world"), now);
        self.write(p, next)?;
        self.anchors.retain(|a| a.0 != id);
        Ok(())
    }
    /// Lets every train that is due arrive, and says whose did.
    pub fn reconcile(&mut self, p: &mut Profile, now: f64, ticks: Option<i64>) -> Res<Vec<String>> {
        if !time(now) { fail!("Invalid system time."); }
        let mut arrived = vec![];
        for id in rider_ids(p) { if self.visitor(p, &id).is_some_and(|v| riding(&v)) && self.remaining(p, &id, now, ticks) <= 0.0 { arrived.push(id); } }
        if arrived.is_empty() { return Ok(arrived); }
        let mut next = self.copy();
        for id in &arrived {
            let ride = next.0[id]["ride"].take();
            next.0[id] = json!({"world": ride["to"], "ride": {}});
            event(&mut next.1, id, "arrived", text(&ride, "to"), if ticks.is_some() { now } else { ride["arrives"].as_f64().unwrap_or(now) });
        }
        self.write(p, next)?;
        self.anchors.retain(|a| !arrived.contains(&a.0));
        Ok(arrived)
    }
    pub fn record_site(&mut self, p: &mut Profile, site: &str, notes: &str) -> Res<()> {
        if !SITES.contains(&site) { fail!("Only a listed SOMNIA research site can be edited."); }
        if gd::len(notes) > 2000 { fail!("The journal limit is 2,000 characters."); }
        let mut next = self.copy();
        next.2.insert(site.into(), json!(notes));
        self.write(p, next)
    }
    fn copy(&self) -> Ledger { (self.visitors.clone(), self.log.clone(), self.sites.clone()) }
    fn write(&mut self, p: &mut Profile, next: Ledger) -> Res<()> {
        if self.unreadable { fail!("{UNREADABLE}"); }
        let (mut visitors, mut log, mut sites) = (next.0.clone(), vec![], next.2.clone());
        for (id, row) in &self.others.0 { if visitors.get(id).is_none_or(|v| self.shown.get(id) == Some(v)) { visitors.insert(id.clone(), row.clone()); } }
        for (id, v) in &self.others.2 { if !sites.contains_key(id) { sites.insert(id.clone(), v.clone()); } }
        let mut unknown = self.others.1.iter().peekable();
        for row in &next.1 {
            // A trip without a time that can be compared stays where it is, behind the one before it.
            while let Some(other) = unknown.next_if(|o| number(o.get("at")).is_none_or(|at| at <= row["at"].as_f64().unwrap_or(0.0))) { log.push(other.clone()); }
            log.push(row.clone());
        }
        log.extend(unknown.cloned());
        log.drain(..log.len().saturating_sub(40));
        p.set_value("multiverse", "", json!({"schema": 1, "visitors": visitors, "log": log, "sites": sites})).map_err(|e| Fail(format!("Could not save the travel ledger: {e}")))?;
        (self.visitors, self.log, self.sites) = next;
        let here = &self.visitors;
        self.shown.retain(|id, was| here.get(id) == Some(was));
        Ok(())
    }
}
type Ledger = (Map<String, Value>, Vec<Value>, Map<String, Value>);
fn event(log: &mut Vec<Value>, id: &str, action: &str, world: &str, at: f64) {
    log.push(json!({"rider": id, "name": action, "world": world, "at": at}));
    if log.len() > 40 { log.remove(0); }
}
