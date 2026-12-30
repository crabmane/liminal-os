//! Anomaly Patrol (src/core/anomaly-patrol.js): a loop in the manner of Exit 8, used as a real health
//! check. The caller supplies two flat maps, what the corridor should look like and what it looks like
//! now, and the player calls each round: go on when they agree, turn back when something is off.
//! Differences come only from what was supplied. A key that is gone is `missing`, never healthy, and
//! every round is kept, so that a missed one can be traced afterwards.
use liminal_base::{fail, js, json, Map, Res, Value};

pub const PLAYER_CALLS: [&str; 2] = ["proceed", "turn-back"];
pub struct Patrol { pub required_streak: i64, streak: i64, rounds: i64, correct: i64, escaped: bool, history: Vec<Value> }

fn map<'a>(v: &'a Value, name: &str) -> Res<&'a Map<String, Value>> { match v.as_object() { Some(m) => Ok(m), None => fail!("{name} must be a flat object mapping keys to values") } }
/// Equal whatever the order of their fields.
fn equal(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
        (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| equal(a, b)),
        (Value::Object(a), Value::Object(b)) => a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|w| equal(v, w))),
        (a, b) => a == b,
    }
}
/// The differences of `snapshot` from `baseline`, sorted by key: `changed`, `missing` (no `actual`) or
/// `appeared` (no `expected`).
pub fn observe(snapshot: &Value, baseline: &Value) -> Res<Vec<Value>> {
    let (now, was) = (map(snapshot, "snapshot")?, map(baseline, "baseline")?);
    let mut keys: Vec<&String> = was.keys().chain(now.keys().filter(|k| !was.contains_key(*k))).collect();
    keys.sort_by(|a, b| js::cmp(a, b));
    Ok(keys.into_iter().filter_map(|key| match (was.get(key), now.get(key)) {
        (Some(e), None) => Some(json!({"key": key, "expected": e, "kind": "missing"})),
        (None, Some(a)) => Some(json!({"key": key, "actual": a, "kind": "appeared"})),
        (Some(e), Some(a)) if !equal(e, a) => Some(json!({"key": key, "expected": e, "actual": a, "kind": "changed"})),
        _ => None,
    }).collect())
}
impl Patrol {
    /// `options` is `{requiredStreak}`: the right calls in a row that are needed to escape, 8 unless given.
    pub fn new(options: &Value) -> Res<Self> {
        let Value::Object(o) = options else { fail!("createPatrol options must be an object") };
        let required = o.get("requiredStreak").map_or(Some(8), js::safe_int).filter(|n| *n >= 1);
        let Some(required_streak) = required else { fail!("requiredStreak must be a positive integer") };
        Ok(Self { required_streak, streak: 0, rounds: 0, correct: 0, escaped: false, history: Vec::new() })
    }
    /// Judges one round, `{anomalies, playerCall}`. A right call lengthens the streak and a wrong one ends
    /// it. Once escaped, later rounds are still kept but cannot undo it.
    pub fn round(&mut self, input: &Value) -> Res<Value> {
        let Value::Object(o) = input else { fail!("round input must be an object {{ anomalies, playerCall }}") };
        let Some(anomalies) = o.get("anomalies").and_then(Value::as_array) else { fail!("anomalies must be an array (from observe())") };
        if !anomalies.iter().all(|a| a.is_object() && a["key"].as_str().is_some_and(|k| !k.is_empty())) { fail!("each anomaly must be an object with a non-empty string key"); }
        let Some(call) = PLAYER_CALLS.into_iter().find(|c| input["playerCall"] == *c) else { fail!("playerCall must be one of {}; got {}", PLAYER_CALLS.join(", "), o.get("playerCall").map_or("undefined".into(), js::stringify)) };
        let any = !anomalies.is_empty();
        let right = any == (call == "turn-back");
        let reason = match (any, right) { (true, true) => "anomaly-caught", (true, false) => "missed-anomaly", (false, true) => "clean-proceed", (false, false) => "false-alarm" };
        self.rounds += 1;
        if right { self.correct += 1; self.streak += 1; self.escaped |= self.streak >= self.required_streak; } else { self.streak = 0; }
        let keys: Vec<&Value> = anomalies.iter().map(|a| &a["key"]).collect();
        let kept: Vec<Value> = anomalies.iter().map(|a| ["key", "expected", "actual", "kind"].into_iter().filter_map(|k| Some((k.to_owned(), a.get(k)?.clone()))).collect::<Map<_, _>>().into()).collect();
        self.history.push(json!({"round": self.rounds, "playerCall": call, "correct": right, "reason": reason, "anomalyKeys": keys, "anomalies": kept, "streakAfter": self.streak, "escapedAfter": self.escaped}));
        Ok(json!({"correct": right, "outcome": if right { "correct" } else { "incorrect" }, "reason": reason, "playerCall": call, "hasAnomalies": any, "anomalyKeys": keys,
            "streak": self.streak, "rounds": self.rounds, "correctRounds": self.correct, "escaped": self.escaped}))
    }
    pub fn state(&self) -> Value { json!({"streak": self.streak, "rounds": self.rounds, "correct": self.correct, "escaped": self.escaped}) }
    /// Every round, oldest first.
    pub fn history(&self) -> &[Value] { &self.history }
    pub fn reset(&mut self) -> Value {
        *self = Self { required_streak: self.required_streak, streak: 0, rounds: 0, correct: 0, escaped: false, history: Vec::new() };
        self.state()
    }
}
