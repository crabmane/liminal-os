//! Which places are open, from what was reported about them (src/core/mall-hours.js). A place nobody
//! reported on is unknown, and an old report is stale whatever it said.
use crate::quest_board::need;
use liminal_base::{fail, json, Fail, Res, Value};

struct Report { open: Option<bool>, at: i64, source: Option<String> }
struct Place { id: String, label: String, report: Option<Report> }
pub struct MallHours { max_age: f64, places: Vec<Place> }
impl MallHours {
    /// `max_age` is in milliseconds; None is a quarter of an hour.
    pub fn new(max_age: Option<f64>) -> Res<Self> {
        let max_age = max_age.unwrap_or(15.0 * 60_000.0);
        if max_age.is_nan() || max_age <= 0.0 { fail!("maxAgeMs must be a positive number"); }
        Ok(Self { max_age, places: Vec::new() })
    }
    pub fn register(&mut self, id: &str, label: Option<&str>) -> Res<Value> {
        need(id, "register: id")?;
        if !self.places.iter().any(|p| p.id == id) { self.places.push(Place { id: id.into(), label: label.unwrap_or(id).into(), report: None }); }
        Ok(self.view(id, None))
    }
    /// `open` is true, false, or null for a state that is not known.
    pub fn report(&mut self, id: &str, open: Option<&Value>, at: Option<i64>, source: Option<&str>) -> Res<Value> {
        need(id, "report: id")?;
        let open = match open { Some(Value::Null) => None, Some(Value::Bool(b)) => Some(*b), _ => fail!("report: open must be true, false, or null (unknown)") };
        let at = at.ok_or_else(|| Fail::new("report: at (ms) is required; report time is never fabricated"))?;
        self.register(id, None)?;
        if let Some(p) = self.places.iter_mut().find(|p| p.id == id) { p.report = Some(Report { open, at, source: source.map(str::to_owned) }); }
        Ok(self.view(id, Some(at)))
    }
    pub fn view(&self, id: &str, now: Option<i64>) -> Value {
        let Some(p) = self.places.iter().find(|p| p.id == id) else { return json!({"id": id, "state": "unknown", "open": null, "reportedAt": null, "source": null}) };
        let Some(r) = &p.report else { return json!({"id": id, "label": p.label, "state": "unknown", "open": null, "reportedAt": null, "source": null}) };
        let stale = now.is_some_and(|n| (n - r.at) as f64 > self.max_age);
        let state = if stale { "stale" } else { match r.open { None => "unknown", Some(true) => "open", Some(false) => "closed" } };
        json!({"id": id, "label": p.label, "state": state, "open": if stale { None } else { r.open }, "reportedAt": r.at, "source": r.source})
    }
    pub fn board(&self, now: i64) -> Vec<Value> { self.places.iter().map(|p| self.view(&p.id, Some(now))).collect() }
}
