//! What this computer says of itself, for the city's machine and server rooms (`serverRoom` and
//! `modelFit cards` of src/desktop/main.js). Every number is measured when it is asked for. What a system
//! does not tell is null, and the city then says "not reported" and leaves the windows as scenery.
use crate::session::Desk;
use liminal_base::{js, Res, Value};
use liminal_core::telemetry::{machine_telemetry, own_memory_mb, Readings};
use serde_json::json;
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

/// How often the computer is read while the city is open, and how often its graphics cards: asking those
/// can start a program (nvidia-smi).
const EVERY: Duration = Duration::from_secs(15);
const CARDS: Duration = Duration::from_secs(60);

/// Recorded model use of this world (`usage` of src/harness/desktop.js): what the providers reported, or
/// the harness estimated, from the model steps. A scripted step is not AI, so it is not counted.
fn usage(d: &Desk) -> Res<Value> {
    let r = d.harness().db().get("SELECT (SELECT COUNT(*) FROM tasks) AS tasks, COUNT(*) AS calls, COALESCE(SUM(json_extract(d,'$.tokensIn')),0) AS tokensIn,
      COALESCE(SUM(json_extract(d,'$.tokensOut')),0) AS tokensOut, COALESCE(MAX(json_extract(d,'$.estimated')),0) AS estimated, COALESCE(SUM(json_extract(d,'$.ms')),0) AS ms
      FROM (SELECT CASE WHEN json_valid(data) THEN data END AS d FROM events WHERE type='step.model') WHERE json_extract(d,'$.provider')<>'scripted'", &[])?.unwrap_or_default();
    let n = |k: &str| r.get(k).cloned().unwrap_or(Value::Null);
    Ok(json!({ "tasks": n("tasks"), "calls": n("calls"), "tokensIn": n("tokensIn"), "tokensOut": n("tokensOut"), "estimated": n("estimated") != 0, "modelSeconds": js::num(js::round(n("ms").as_f64().unwrap_or(0.0) / 100.0) / 10.0) }))
}
/// This moment's reading. `cards` is null until the cards were asked.
fn room(d: Option<&Desk>, now: i64, cards: Value) -> Value {
    let usage = d.and_then(|d| usage(d).ok()).unwrap_or(Value::Null);
    let mut m = machine_telemetry(&Readings::measure(), &[], &usage, now);
    // One process, and no figure where the system gives none: a sum over nothing would say 0.
    m["app"] = json!({ "memoryMB": own_memory_mb() });
    m["backups"] = d.and_then(|d| crate::keep::kept(d).ok()).unwrap_or(Value::Null);
    m["cards"] = cards;
    m
}
#[derive(Default)]
pub struct Measured { read: Option<Instant>, asked: Option<Instant>, out: Option<Receiver<Vec<Value>>>, cards: Option<Vec<Value>> }
impl Measured {
    /// Whether it is time to read again: the quarter minute is over, or the cards have answered.
    pub fn due(&mut self) -> bool {
        if let Some(list) = self.out.as_ref().and_then(|r| r.try_recv().ok()) { self.cards = Some(list); self.out = None; self.read = None; }
        self.read.is_none_or(|t| t.elapsed() >= EVERY)
    }
    /// `listed` is the PCI number of the maker of the card this window draws with. A driver may take
    /// seconds to answer, so the cards are asked on a thread of their own and nobody waits for them.
    pub fn take(&mut self, d: Option<&Desk>, now: i64, listed: Option<u32>) -> Value {
        self.read = Some(Instant::now());
        if self.asked.is_none_or(|t| t.elapsed() >= CARDS) {
            if self.asked.is_some_and(|t| t.elapsed() >= CARDS + EVERY) { self.cards = None; } // the city was closed for a while: that reading has grown old
            self.asked = Some(Instant::now());
            let (tell, hear) = channel();
            if std::thread::Builder::new().name("cards".into()).spawn(move || { let _ = tell.send(liminal_harness::graphics::graphics_cards(listed.as_slice())); }).is_ok() { self.out = Some(hear); }
        }
        room(d, now, self.cards.clone().map_or(Value::Null, Value::Array))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::clock::Clock;
    use liminal_city::live::{live_of, pulse_of};
    #[test]
    fn the_rooms_show_what_was_measured_and_nothing_else() {
        let d = Desk::throwaway(Clock::fixed(1_797_000_000_000)).unwrap();
        let state = crate::city_view::whole_record(&d).unwrap();
        let m = room(Some(&d), 1_797_000_000_000, Value::Null);
        let p = pulse_of(&state, &m, &m).unwrap();
        assert_eq!(p.graphics, None, "the cards were not asked yet");
        assert_eq!(p.backups.unwrap().0, 0.0);
        assert!(p.inference.as_ref().is_some_and(|i| i.calls == 0.0) && p.machine.as_ref().unwrap().cpus.is_some());
        let step = |data: &str| d.harness().db().run("INSERT INTO events(type,data,at) VALUES ('step.model',?,'2026-12-30T00:00:00.000Z')", &[data.into()]).unwrap();
        for s in [r#"{"provider":"scripted","tokensIn":9,"tokensOut":9,"ms":900}"#, r#"{"provider":"ollama","tokensIn":120,"tokensOut":30,"ms":1540,"estimated":true}"#, "not json"] { step(s); }
        assert_eq!(usage(&d).unwrap(), json!({ "tasks": 0, "calls": 1, "tokensIn": 120, "tokensOut": 30, "estimated": true, "modelSeconds": 1.5 }), "a scripted step is not AI");
        let machine = p.machine.unwrap();
        assert_eq!(machine.app_mb, own_memory_mb().map(|_| machine.app_mb.unwrap()), "no figure where the system gives none");
        assert_eq!(machine.load_share.is_some(), cfg!(target_os = "linux"));
        // Cards that say nothing of themselves are named, and their use is not made up.
        let m = room(Some(&d), 0, json!([{ "vendor": "Intel", "name": null, "totalMB": null, "usedMB": null, "busy": null }]));
        let p = pulse_of(&state, &m, &m).unwrap();
        let kind = liminal_city::types::types().iter().find(|t| t.1.live.as_deref() == Some("graphics")).unwrap().0.clone();
        let l = live_of(&kind, Some(&p)).unwrap();
        assert!(l.share.is_none() && l.state.is_none() && l.line.contains("Intel"), "{l:?}");
    }
    #[test]
    fn the_cards_are_asked_once_a_minute_and_nobody_waits() {
        let mut m = Measured::default();
        assert!(m.due());
        assert!(m.take(None, 0, None)["cards"].is_null() && m.asked.is_some());
        let end = Instant::now() + Duration::from_secs(20);
        while !m.due() { assert!(Instant::now() < end); std::thread::sleep(Duration::from_millis(10)); }
        let asked = m.asked;
        assert!(m.take(None, 0, None)["cards"].is_array() && m.asked == asked && m.out.is_none());
        assert!(!m.due());
    }
}
