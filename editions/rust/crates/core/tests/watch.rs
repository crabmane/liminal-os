//! Async Traces and the Watchtower against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Clock, Res, Value};
use liminal_core::traces::{redact_secrets, Traces, PHRASES};
use liminal_core::watchtower::{Watchtower, MONITOR_KINDS};

struct Trail(Clock, Traces);
impl Subject for Trail {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.clock.clone(), Traces::new(&json!({"baseTtlMs": 1000, "ratingTtlMs": 500, "maxFailuresPerLocation": 3}), None)?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let clock = |i: usize| (a.get(i) == Some(&true.into())).then(|| self.0.clone());
        let v = |i: usize| a.get(i).unwrap_or(&Value::Null);
        let t = &mut self.1;
        Ok(match op {
            "create" => { *t = Traces::new(&a[0], clock(1))?; Value::Null }
            "fromJSON" => { *t = Traces::from_json(&a[0], Some(v(1)).filter(|o| !o.is_null()).unwrap_or(&json!({})), clock(2))?; Value::Null }
            "again" => { *t = Traces::from_json(&liminal_base::js::stringify(&t.json()).into(), &json!({}), None)?; Value::Null }
            "phrases" => PHRASES.iter().map(|p| json!({"id": p.0, "text": p.1})).collect(),
            "redact" => redact_secrets(a[0].as_str().expect("text")).into(),
            "leave" => t.leave(&a[0])?,
            "rate" => t.rate(&a[0], v(1), a.get(2).and_then(|o| o.get("now")))?,
            "listWithReport" => { let l = t.list(&a[0], a.get(1))?; json!({"locationId": a[0], "traces": l.traces, "prunedCount": l.pruned, "expiredCount": l.pruned}) }
            "prune" => t.prune(a.first())?.into(),
            "get" => t.get(&a[0], a.get(1))?.unwrap_or_default(),
            "recordFailure" => t.record_failure(&a[0])?,
            "failuresAt" => t.failures_at(&a[0], a.get(1).and_then(|l| l.as_f64().or_else(|| l["limit"].as_f64())))?.into(),
            "toJSON" => t.json(),
            _ => panic!("no call {op}"),
        })
    }
}
struct Tower(Watchtower);
impl Subject for Tower {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(Watchtower::default())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let t = &mut self.0;
        Ok(match op {
            "kinds" => json!(MONITOR_KINDS),
            "addMonitor" => t.add_monitor(&a[0])?,
            "listMonitors" => t.monitors().into(),
            "record" => t.record(&a[0], &a[1])?,
            "lastCheck" => t.last_check(&a[0])?.unwrap_or_default(),
            "status" => t.status(&a[0], a.get(1), a.get(2).unwrap_or(&json!({})))?,
            "incidents" => t.incidents(&a[0], a.get(1))?.into(),
            "summary" => t.summary(a.first())?,
            "toJSON" => t.json(),
            "again" => { let kept = liminal_base::js::stringify(&t.json()); t.restore(&kept.into())?; Value::Null }
            "fresh" => { let mut fresh = Watchtower::default(); fresh.restore(&a[0])?; fresh.json() }
            "fromJSON" => { t.restore(&a[0])?; Value::Null }
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn traces_answer_as_recorded() { assert_eq!(run::<Trail>(include_str!("../../../cases/traces.json")), 11); }
#[test] fn the_watchtower_answers_as_recorded() { assert_eq!(run::<Tower>(include_str!("../../../cases/watchtower.json")), 8); }
/// Made here because a made-up key of full length may not be in a file.
#[test]
fn keys_of_full_length_are_taken_out() {
    let word = "Ab1_".repeat(6);
    for key in [format!("github_pat_{word}x"), format!("eyJ{word}.eyJ{word}.{word}x"), format!("sk-ant-{word}x"), format!("ghs_{}", "a1B2".repeat(9))] {
        assert_eq!(redact_secrets(&format!("use {key} here")), "use [REDACTED] here");
        assert_eq!(redact_secrets(&format!("x{key}")), format!("x{key}"), "only as a word of its own");
    }
}
