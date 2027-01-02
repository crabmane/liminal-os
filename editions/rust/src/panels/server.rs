//! The Server Room: numbers measured on this computer. Nothing is estimated except the tokens that a
//! provider did not report, which the record marks. Counterpart of `src/ui/server-panel.mjs`.
//! Not moved: how much of the processor each process uses (this edition is one process), and disk
//! counters on Windows. What this edition cannot read is said, never guessed.
use super::parts::*;
use super::{Ctx, Tool};
use crate::local_models as local;
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{clock, js, json, Res, Value};
use liminal_core::telemetry::{machine_telemetry, own_memory_mb, Readings};
use std::collections::HashMap;

pub fn measure(d: &Desk) -> Res<Value> {
    let own: Vec<Value> = own_memory_mb().iter().map(|mb| json!({ "type": "LIMINAL OS", "memory": { "workingSetSize": mb * 1024.0 } })).collect();
    Ok(machine_telemetry(&Readings::measure(), &own, &used(d)?, d.clock.now()))
}
/// What the agents of this world used, from what each step recorded. As `usage` in `src/harness/desktop.js`.
fn used(d: &Desk) -> Res<Value> {
    let r = d.harness().db().all("SELECT (SELECT COUNT(*) FROM tasks) AS tasks, COALESCE(SUM(json_extract(d,'$.tokensIn')),0) AS a, COALESCE(SUM(json_extract(d,'$.tokensOut')),0) AS b, COALESCE(MAX(json_extract(d,'$.estimated')),0) AS e, COALESCE(SUM(json_extract(d,'$.ms')),0) AS ms
        FROM (SELECT CASE WHEN json_valid(data) THEN data END AS d FROM events WHERE type='step.model') WHERE json_extract(d,'$.provider')<>'scripted'", &[])?;
    let r = r.first().cloned().unwrap_or_default();
    Ok(json!({ "tasks": r["tasks"], "tokensIn": r["a"], "tokensOut": r["b"], "estimated": r["e"] != 0, "modelSeconds": js::num(js::round(r["ms"].as_f64().unwrap_or(0.0) / 100.0) / 10.0) }))
}
fn gb(mb: &Value) -> String { format!("{:.1} GB", mb.as_f64().unwrap_or(0.0) / 1024.0) }
fn tokens(v: &Value) -> String { format!("{} tokens", count(v.as_i64().unwrap_or(0))) }
fn verdict(v: &str) -> &str { match v {
    "graphics" => "Fits in the graphics memory that is free now.", "now" => "Fits in the memory that is free now.", "close" => "Fits only after other programs close.",
    "no" => "Needs more memory than this computer has.", _ => "Ollama did not report its size, or this computer’s memory could not be read.",
} }
pub fn card_line(c: &Value) -> String {
    let name = c["name"].as_str().map_or_else(|| format!("{} graphics card", s(c, "vendor")), str::to_owned);
    if c["totalMB"].is_null() { return format!("{name} · its driver reports no memory figure here"); }
    let used = if c["usedMB"].is_null() { format!("{} of graphics memory", gb(&c["totalMB"])) } else { format!("{} of {} of graphics memory in use", gb(&c["usedMB"]), gb(&c["totalMB"])) };
    format!("{name} · {used}{}", if c["busy"].is_null() { String::new() } else { format!(" · {}% busy", word(&c["busy"])) })
}
/// What is known of a model: what it is, whether it fits, and what was measured.
pub fn model_lines(m: &Value, loaded: Option<&Value>, speed: Option<(&Value, String)>) -> Vec<String> {
    let about: Vec<String> = [m["parameters"].as_str().filter(|p| !p.is_empty()).map(|p| format!("{p} parameters")), m["quantization"].as_str().filter(|q| !q.is_empty()).map(str::to_owned), (!m["sizeMB"].is_null()).then(|| format!("{} on disk", gb(&m["sizeMB"])))].into_iter().flatten().collect();
    let mut out = vec![about.join(" · ")];
    let context = |v: &Value| v.as_i64().filter(|n| *n > 0);
    if let Some(l) = loaded {
        out.push(format!("In memory now: {}{}{}.", gb(&l["sizeMB"]), if l["graphicsShare"].is_null() { String::new() } else { format!(", {}% of it in graphics memory", word(&l["graphicsShare"])) }, context(&l["context"]).map_or(String::new(), |_| format!(", {} of context", tokens(&l["context"])))));
    } else {
        let need = if m["needMB"].is_null() { String::new() } else { format!(" Estimate: {}{}", gb(&m["needMB"]), if context(&m["context"]).is_some() { format!(" with {} of context.", tokens(&m["context"])) } else { " for the weights alone; its layout is not reported.".into() }) };
        out.push(format!("{}{need}", verdict(s(m, "verdict"))));
        if context(&m["contextNow"]).is_some() { out.push(format!("Free memory leaves room for about {} of context.", tokens(&m["contextNow"]))); }
    }
    if let Some((x, at)) = speed {
        out.push(format!("Measured: {} tokens a second over {} tokens{}{} · {at}.", word(&x["tokensPerSecond"]), word(&x["tokens"]), if x["loadSeconds"].as_f64().is_none_or(|n| n == 0.0) { String::new() } else { format!(", after {} s of loading", word(&x["loadSeconds"])) }, if x["graphicsShare"].is_null() { String::new() } else { format!(", {}% in graphics memory", word(&x["graphicsShare"])) }));
    }
    out.retain(|l| !l.is_empty());
    out
}
fn at(c: &Ctx<'_>, v: &Value) -> String { v.as_i64().or_else(|| clock::from_iso(v.as_str()?)).map_or(String::new(), |ms| time(&c.desk.clock, ms)) }

/// What the last look found stays on the page until the next one; nothing of it is saved.
#[derive(Default)]
pub struct Server { now: Option<Res<Value>>, fit: Option<Value>, speeds: HashMap<String, Value>, /** Where Ollama is asked, if not at its usual place. */ port: Option<u16> }
impl Server {
    #[cfg(test)]
    pub fn on(port: u16) -> Self { Self { port: Some(port), ..Self::default() } }
    fn answers(&mut self, c: &mut Ctx<'_>) {
        if let Some(r) = c.desk.back(local::FIT) { match r { Ok(v) => self.fit = Some(v), Err(e) => *c.say = e.0 } }
        if let Some(r) = c.desk.back(local::SPEED) { match r {
            Ok(v) => { *c.say = format!("{} was measured.", s(&v, "model")); self.speeds.insert(s(&v, "model").into(), v); let _ = local::look(c.desk, self.port); }
            Err(e) => *c.say = e.0,
        } }
    }
    fn models(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        heading(ui, "Local models");
        quiet(ui, "Reads the graphics card, the profile filesystem and Ollama on this computer. It downloads nothing and changes no setting.");
        let (looking, timing) = (c.desk.out(local::FIT), c.desk.out(local::SPEED));
        let label = if self.fit.is_some() { "Check again" } else { "Check local models" };
        if button(ui, c.can() && !looking, label, "Check local models") { c.act(|d| local::look(d, self.port)); }
        if looking { ui.label("Looking."); }
        let Some(f) = &self.fit else { return };
        quiet(ui, format!("Checked {}.", at(c, &f["measuredAt"])));
        match (f["disk"]["freeGB"].as_f64(), f["disk"]["totalGB"].as_f64()) {
            (Some(free), Some(total)) => ui.label(format!("Disk that holds this app’s data: {free:.1} GB free of {total:.1} GB.")),
            _ => ui.label("Disk space: not reported."),
        };
        for card in list(f, "cards") { ui.label(card_line(card)); }
        if list(f, "cards").is_empty() { ui.label("No graphics card was reported."); }
        if let Some(p) = f["problem"].as_str() { ui.label(p); } else if list(f, "models").is_empty() { ui.label("Ollama is running and has no local model installed."); }
        let paused = c.desk.paused().unwrap_or(true);
        for m in list(f, "models") { card(ui, |ui| {
            let name = s(m, "name");
            let loaded = list(f, "loaded").iter().find(|l| l["name"] == name);
            ui.strong(name);
            for l in model_lines(m, loaded, self.speeds.get(name).map(|x| (x, at(c, &x["measuredAt"])))) { ui.label(l); }
            if m["canChat"] != false && (loaded.is_some() || m["verdict"] != "no") {
                let label = format!("Measure the speed of {name}");
                if button(ui, c.can() && !paused && !timing, &label, &label) { c.act(|d| local::speed(d, name, self.port)); }
            }
        }); }
        if !list(f, "models").is_empty() { quiet(ui, "Other work slows a measurement down, so measure while no agent is running."); }
    }
}
impl Tool for Server {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        self.answers(c);
        let now = self.now.get_or_insert_with(|| measure(c.desk));
        let v = match now { Ok(v) => v.clone(), Err(e) => { ui.label(format!("This computer could not be measured. {e}")); return; } };
        quiet(ui, format!("Measured {} on this computer. Not a simulation.", at(c, &v["measuredAt"])));
        if button(ui, true, "Measure again", "Measure again") { self.now = None; }
        let (x, app, h) = (&v["system"], &v["app"], &v["harness"]);
        card(ui, |ui| {
            ui.strong("This machine");
            ui.label(format!("{} · {}{}{}", s(x, "platform"), s(x, "arch"), x["cpus"].as_i64().map_or(String::new(), |n| format!(" · {n} CPU threads")), if x["uptimeHours"].is_null() { String::new() } else { format!(" · up {} h", word(&x["uptimeHours"])) }));
            match (x["totalMB"].as_i64(), x["freeMB"].as_i64()) {
                (Some(t), Some(f)) if t > 0 => ui.label(format!("Memory in use: {} of {t} MB ({}%)", t - f, ((t - f) * 200 + t) / (2 * t))),
                _ => ui.label("Memory in use: this edition reads it on Linux only so far."),
            };
            ui.label(x["load"].as_array().map_or("Load average: this edition reads it on Linux only so far.".into(), |l| format!("Load average (1, 5, 15 min): {}", l.iter().map(word).collect::<Vec<_>>().join(", "))));
        });
        self.models(ui, c);
        ui.add_space(4.0);
        card(ui, |ui| {
            ui.strong("This app");
            ui.label(if list(app, "processes").is_empty() { "One process. Its memory is read on Linux only so far.".into() } else { format!("One process · {} MB of memory", word(&app["memoryMB"])) });
        });
        card(ui, |ui| {
            ui.strong("AI agents");
            ui.label(format!("{} recorded · {} in · {} out{} · {} s waiting on models", plural(n(h, "tasks"), "task", "tasks"), tokens(&h["tokensIn"]), tokens(&h["tokensOut"]), if h["estimated"] == true { " (some estimated: a provider did not report usage)" } else { "" }, word(&h["modelSeconds"])));
            quiet(ui, "The scripted demo is not counted: it asks no model.");
        });
        c.door(ui, "Open the Relay Tower", "relay");
    }
    /// It is measured anew each time it is opened.
    fn left(&mut self) { self.now = None; }
}
