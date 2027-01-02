//! Recorded events counted by zone (src/core/activity-heatmap.js). A zone nothing measures is unknown;
//! only a measured zone with no events is a zero.
use crate::quest_board::need;
use liminal_base::{fail, js, json, Fail, Res, Value};

#[derive(Clone, Debug)]
struct Zone { id: String, covered: bool, events: Vec<i64> }
#[derive(Clone, Debug, Default)]
pub struct Heatmap { zones: Vec<Zone> }
fn outside(t: i64, from: Option<i64>, to: Option<i64>) -> bool { from.is_some_and(|f| t < f) || to.is_some_and(|e| t >= e) }
impl Zone {
    fn count(&self, from: Option<i64>, to: Option<i64>) -> usize { self.events.iter().filter(|t| !outside(**t, from, to)).count() }
    fn json(&self, from: Option<i64>, to: Option<i64>, most: Option<usize>) -> Value {
        let n = self.count(from, to);
        if !self.covered { return json!({"zone": self.id, "covered": false, "count": null, "intensity": null, "state": "unknown", "uncoveredEvents": n}); }
        let intensity = most.map(|m| js::num(if m == 0 { 0.0 } else { n as f64 / m as f64 }));
        json!({"zone": self.id, "covered": true, "count": n, "intensity": intensity, "state": "measured"})
    }
}
impl Heatmap {
    /// `covered` of None leaves a known zone as it is, and a new one not covered.
    pub fn register_zone(&mut self, id: &str, covered: Option<bool>) -> Res<Value> {
        need(id, "registerZone: id")?;
        let at = self.zones.iter().position(|z| z.id == id).unwrap_or(self.zones.len());
        if at == self.zones.len() { self.zones.push(Zone { id: id.into(), covered: false, events: vec![] }); }
        if let Some(c) = covered { self.zones[at].covered = c; }
        Ok(self.zones[at].json(None, None, None))
    }
    pub fn record(&mut self, id: &str, at: Option<i64>) -> Res<Value> {
        need(id, "record: id")?;
        let at = at.ok_or_else(|| Fail::new("record: at (ms) is required; event time is never fabricated"))?;
        if !self.zones.iter().any(|z| z.id == id) { self.register_zone(id, None)?; }
        let Some(z) = self.zones.iter_mut().find(|z| z.id == id) else { fail!("No such zone.") };
        z.events.push(at);
        Ok(json!({"zone": id, "covered": z.covered}))
    }
    /// The zones from `from` up to but not including `to`; either end may be open.
    pub fn snapshot(&self, from: Option<i64>, to: Option<i64>) -> Res<Value> {
        if from.zip(to).is_some_and(|(f, t)| t <= f) { fail!("snapshot: to must be after from"); }
        let most = self.zones.iter().filter(|z| z.covered).map(|z| z.count(from, to)).max().unwrap_or(0);
        Ok(json!({"from": from, "to": to, "zones": self.zones.iter().map(|z| z.json(from, to, Some(most))).collect::<Vec<_>>(),
            "excludedOutsideWindow": self.zones.iter().flat_map(|z| &z.events).filter(|t| outside(**t, from, to)).count()}))
    }
}
