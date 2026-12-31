//! What the Server Room asks about local models. A look only reads: the cards, and Ollama on this
//! computer's own address. A speed check runs one short fixed prompt on one installed model, after its
//! button is pressed, and Stop All ends it. Counterpart of `src/desktop/local-models.js`.
//! Disk space is measured on the selected profile's filesystem where supported.
use crate::panels::CHAT_REPLY;
use crate::session::Desk;
use liminal_base::{clock, fail, js, json, Clock, Res, Value};
use liminal_core::model_fit::{fit_model, layout_of};
use liminal_core::telemetry::{DiskSpace, Readings};
use std::path::Path;
use liminal_harness::graphics::graphics_cards;
use liminal_harness::ollama::Ollama;
use liminal_harness::providers::Stop;

pub const FIT: &str = "models:fit";
pub const SPEED: &str = "models:speed";
const MB: f64 = 1_048_576.0;
fn ollama(port: Option<u16>) -> Ollama<'static> { port.map_or_else(Ollama::local, Ollama::on_port) }
fn mb(b: &Value) -> i64 { js::round(b.as_f64().unwrap_or(0.0) / MB) as i64 }
/// How much of a model is in graphics memory, in hundredths, or nothing where Ollama does not say.
fn share(m: &Value) -> Value { match (m["graphics"].as_f64(), m["size"].as_f64()) { (Some(g), Some(s)) if s > 0.0 => (js::round(g / s * 100.0) as i64).into(), _ => Value::Null } }

/// The cards, and each installed model with whether it fits.
fn measured(clock: &Clock, profile: &Path, port: Option<u16>, stop: &Stop) -> Value {
    let (cards, os, o) = (graphics_cards(&[]), Readings::measure(), ollama(port));
    let machine = json!({ "totalMB": os.total.map(|b| js::round(b / MB) as i64), "freeMB": os.free.map(|b| js::round(b / MB) as i64) });
    let mut out = json!({ "measuredAt": clock::iso(clock.now()), "disk": DiskSpace::measure(profile).map(DiskSpace::model_fit), "models": [], "loaded": [], "problem": null });
    match o.catalog(layout_of, stop).and_then(|m| Ok((m, o.loaded(stop)?))) {
        Ok((models, loaded)) => {
            out["models"] = models.iter().map(|m| fit_model(m, &machine, &cards)).collect();
            out["loaded"] = loaded.iter().map(|m| json!({ "name": m["name"], "sizeMB": mb(&m["size"]), "context": m["context"], "graphicsShare": share(m) })).collect();
        }
        Err(e) => out["problem"] = e.0.into(),
    }
    out["cards"] = cards.into();
    out
}
pub fn look(d: &mut Desk, port: Option<u16>) -> Res<String> {
    let (clock, profile) = (d.clock.clone(), d.root.clone());
    d.errand_until_stopped(FIT, move |stop| Ok(measured(&clock, &profile, port, stop)))?;
    Ok("Looking.".into())
}
pub fn speed(d: &mut Desk, model: &str, port: Option<u16>) -> Res<String> {
    d.may()?;
    d.not_when_safe()?;
    if d.paused()? { fail!("Dispatch is stopped. Resume it before running a model."); }
    if d.out(SPEED) || d.out(CHAT_REPLY) { fail!("A local model is already working. Wait for it to finish."); }
    let (clock, name) = (d.clock.clone(), model.to_owned());
    d.errand_until_stopped(SPEED, move |stop| {
        let o = ollama(port);
        let mut r = o.speed(&name, stop)?;
        let held = o.loaded(stop).unwrap_or_default().into_iter().find(|m| m["name"] == *name).unwrap_or_default();
        (r["measuredAt"], r["context"], r["graphicsShare"]) = (clock.now().into(), held["context"].clone(), share(&held));
        Ok(r)
    })?;
    Ok(format!("Measuring {model}. Stop All ends it."))
}
