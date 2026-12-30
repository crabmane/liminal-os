//! Workflow Graph: a recipe of local checks, evidence review and drafts, edited as steps or as JSON,
//! and its runs. Its steps can't run commands, use a model, publish or reach the network. Counterpart
//! of `src/ui/graph-panel.mjs` and `src/ui/graph-editor.mjs`.
use super::parts::*;
use super::shared;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, js, json, Res, Value};
use liminal_core::workflow_graph::WorkflowGraphs as Graphs;

const LABELS: [(&str, &str); 6] = [("check", "Check links"), ("verify", "Verify evidence"), ("inspect", "Inspect scope"), ("review", "Owner review"), ("draft", "Draft handoff"), ("collect", "Collect artifacts")];
fn label(kind: &str) -> &str { LABELS.iter().find(|l| l.0 == kind).map_or(kind, |l| l.1) }
const NO_ROOM: &str = "No room for another step on this branch. The recipe allows 12 steps and eight dependencies per step.";

// The recipe as it is edited. The store alone says whether one is accepted.

/// The recipe in the JSON, when the step controls can show it.
pub fn drawable(text: &str) -> Option<Value> {
    let v = js::parse(text)?;
    let steps = v["steps"].as_array().filter(|l| l.len() <= 12)?;
    let known = |x: &Value| x["id"].is_string() && LABELS.iter().any(|l| x["kind"] == l.0) && x["after"].as_array().is_some_and(|a| a.iter().all(Value::is_string));
    let unique = steps.iter().enumerate().all(|(i, x)| !steps[..i].iter().any(|o| o["id"] == x["id"]));
    (v["name"].is_string() && steps.iter().all(known) && unique).then_some(v)
}
fn upstream(steps: &[Value], id: &str, target: &str, seen: &mut Vec<String>) -> bool {
    if id == target { return true; }
    if seen.iter().any(|x| x == id) { return false; }
    seen.push(id.into());
    steps.iter().find(|x| x["id"] == id).is_some_and(|x| list(x, "after").iter().any(|a| upstream(steps, a.as_str().unwrap_or(""), target, seen)))
}
/// Which steps this one may wait for: never one that already waits for it.
fn choices(v: &Value, id: &str) -> Vec<(String, bool)> {
    let steps = list(v, "steps");
    let Some(x) = steps.iter().find(|x| x["id"] == id) else { return vec![] };
    steps.iter().filter(|o| o["id"] != id && o["kind"] != "collect").map(|o| (s(o, "id").to_owned(), list(x, "after").contains(&o["id"]))).filter(|(o, on)| *on || !upstream(steps, o, id, &mut vec![])).collect()
}
pub fn link(v: &mut Value, id: &str, to: &str, on: bool) -> Res<String> {
    let Some(x) = v["steps"].as_array_mut().and_then(|l| l.iter_mut().find(|x| x["id"] == id)) else { fail!("There is no such step.") };
    let mut after: Vec<Value> = list(x, "after").iter().filter(|a| **a != to).cloned().collect();
    if on { if after.len() >= 8 { fail!("A step can wait for at most eight steps."); } after.push(to.into()); }
    x["after"] = after.into();
    Ok("Dependency updated locally. Save to validate the recipe.".into())
}
pub fn add(v: &mut Value, kind: &str) -> Res<String> {
    let steps = list(v, "steps").to_vec();
    let of = |k: &str| steps.iter().position(|x| x["kind"] == k);
    let (Some(start), Some(target)) = (of(if kind == "draft" { "review" } else { "check" }), of(if kind == "draft" { "collect" } else { "review" })) else { fail!("{NO_ROOM}") };
    if steps.len() >= 12 || list(&steps[target], "after").len() >= 8 { fail!("{NO_ROOM}"); }
    let id = (1..).map(|i| if i == 1 { kind.to_owned() } else { format!("{kind}-{i}") }).find(|id| !steps.iter().any(|x| x["id"] == id.as_str())).unwrap_or_default();
    let said = format!("Added {id} before {}.", s(&steps[target], "id"));
    let from = steps[start]["id"].clone();
    if let Some(l) = v["steps"].as_array_mut() { if let Some(a) = l[target]["after"].as_array_mut() { a.push(id.as_str().into()); } l.push(json!({ "id": id, "kind": kind, "after": [from] })); }
    Ok(said)
}
/// What the others would wait for without this step, when it can go at all.
fn without(v: &Value, id: &str) -> Option<Vec<(String, Vec<Value>)>> {
    let steps = list(v, "steps");
    let x = steps.iter().find(|x| x["id"] == id).filter(|x| matches!(s(x, "kind"), "verify" | "inspect" | "draft"))?;
    let next: Vec<(String, Vec<Value>)> = steps.iter().filter(|o| o["id"] != id && list(o, "after").contains(&x["id"])).map(|o| {
        let mut all: Vec<Value> = vec![];
        for a in list(o, "after") { for b in if *a == x["id"] { list(x, "after") } else { std::slice::from_ref(a) } { if !all.contains(b) { all.push(b.clone()); } } }
        (s(o, "id").to_owned(), all)
    }).collect();
    (steps.len() > 5 && next.iter().all(|n| n.1.len() <= 8) && (x["kind"] == "inspect" || steps.iter().any(|o| o["id"] != id && o["kind"] == x["kind"]))).then_some(next)
}
pub fn remove(v: &mut Value, id: &str) -> Res<String> {
    let Some(next) = without(v, id) else { fail!("The recipe needs this step.") };
    if let Some(l) = v["steps"].as_array_mut() { l.retain(|x| x["id"] != id); for x in l { if let Some((_, a)) = next.iter().find(|n| x["id"] == n.0.as_str()) { x["after"] = a.clone().into(); } } }
    Ok(format!("Removed {id} and reconnected its dependents."))
}

// What a press does

fn on<T>(d: &mut Desk, work: impl FnOnce(&Graphs<'_>, &str) -> Res<T>) -> Res<T> {
    let Some(p) = d.project.clone() else { fail!("Claim a storefront first.") };
    work(&Graphs::of(d.mall()?)?, &p)
}
pub fn save(d: &mut Desk, text: &str, previous: Option<i64>) -> Res<i64> { d.may()?; on(d, |g, _| Ok(n(&g.save(&text.into(), &previous.into())?.into(), "id"))) }
pub fn preview(d: &mut Desk, version: i64) -> Res<Value> { on(d, |g, p| g.preview(p, &version.into())) }
pub fn start(d: &mut Desk, plan: &Value) -> Res<Value> { d.may()?; on(d, |g, p| { if plan["project"] != p { fail!("Preview this exact revision first."); } Ok(g.start(p, &plan["version"], &plan["sha"], true)?.into()) }) }
pub fn decide(d: &mut Desk, run: &Value, step: &str, yes: bool) -> Res<Value> { d.may()?; on(d, |g, p| Ok(g.decide(p, &json!({ "run": run, "step": step, "approved": yes }))?.into())) }
pub fn open(d: &mut Desk, run: i64) -> Res<Value> { on(d, |g, p| Ok(g.replay(p, &run.into())?.into())) }
pub fn export(d: &mut Desk, run: &Value, step: &str, path: &str) -> Res<String> { d.may()?; let x = on(d, |g, p| g.artifact(p, run, &step.into()))?; shared::save(path, s(&x, "markdown"), "save the draft")?; Ok("Workflow draft exported.".into()) }

#[derive(Default)]
pub struct Graph { kept: Kept<Value>, of: Option<String>, begun: bool, version: Option<i64>, editor: Option<String>, kind: String, preview: Option<Value>, run: Option<Value>, path: Form }
/// A version and the recipe it holds; without one, the recipe a new graph begins with.
fn text_of(v: &Value, version: Option<i64>) -> String { let x = version.and_then(|i| list(v, "versions").iter().find(|x| n(x, "id") == i)).map_or(&v["template"], |x| &x["definition"]); serde_json::to_string_pretty(x).unwrap_or_default() }
fn steps(ui: &mut Ui, l: &[Value], record: &[Value]) {
    for (i, x) in l.iter().enumerate() {
        let after = list(x, "after").iter().map(word).collect::<Vec<_>>().join(", ");
        let seen = record.iter().find(|r| r["step"] == x["id"]);
        ui.label(format!("{}. {} · {}{}", i + 1, label(s(x, "kind")), s(x, "id"), if after.is_empty() { " · start".into() } else { format!(" · after {after}") }));
        if let Some(r) = seen { quiet(ui, format!("{}{}", s(r, "status"), r["evidence"]["reason"].as_str().map_or(String::new(), |w| format!(" · {w}")))); } else if !record.is_empty() { quiet(ui, "Waiting for dependencies."); }
    }
}
impl Tool for Graph {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        if self.of != c.desk.project { *self = Self { of: c.desk.project.clone(), ..Self::default() }; }
        if self.of.is_none() { ui.label("Claim a storefront first."); c.door(ui, "Open Your storefront", "shop"); return; }
        let v = match self.kept.get(c.desk.stamp, || on(c.desk, |g, p| g.list(p))) { Ok(v) => v.clone(), Err(e) => { ui.label(format!("The graphs could not be read. {e}")); return; } };
        let versions = list(&v, "versions");
        if !self.begun { self.begun = true; self.version = versions.first().map(|x| n(x, "id")); }
        quiet(ui, "Connect local checks, evidence review and draft collection. These steps cannot run arbitrary commands, use a model, publish or contact the network.");
        heading(ui, "Recipe editor");
        let mut all = options([("", "New recipe")]);
        all.extend(versions.iter().map(|x| (word(&x["id"]), format!("{} · v{} (#{})", s(&x["definition"], "name"), word(&x["revision"]), word(&x["id"])))));
        if let Some(x) = pick(ui, true, "Graph version", &all, &self.version.map_or(String::new(), |i| i.to_string())) { self.version = x.parse().ok(); self.preview = None; self.editor = None; }
        let saved = text_of(&v, self.version);
        let mut text = self.editor.clone().unwrap_or_else(|| saved.clone());
        self.visual(ui, c, can, &mut text);
        fold(ui, "json", "Advanced JSON", false, |ui| { paragraph(ui, can, "Editable workflow definition", &mut text, 8192, "", 10); });
        self.editor = (text != saved).then(|| text.clone());
        if self.editor.is_some() { quiet(ui, "Changed here and not saved."); }
        let (mut keep, mut look) = (None, false);
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Save new graph", "Save new graph") { keep = Some(None); }
            if button(ui, can && self.version.is_some(), "Save new revision", "Save new revision") { keep = Some(self.version); }
            if ui.button("Preview scope").clicked() { look = true; }
        });
        if let Some(prev) = keep { let mut id = None; if c.act(|d| { let x = save(d, &text, prev)?; id = Some(x); Ok(format!("Saved immutable workflow revision #{x}.")) }) { self.version = id; self.editor = None; self.preview = None; } }
        if look { match self.version { None => *c.say = "Save this recipe first.".into(), Some(i) => match preview(c.desk, i) { Ok(x) => { self.preview = Some(x); *c.say = "Scope previewed. No check was run.".into(); } Err(e) => *c.say = e.0 } } }
        if let Some(plan) = self.preview.clone().filter(|p| self.version == Some(n(p, "version"))) { card(ui, |ui| {
            ui.strong("Reviewed dependency plan");
            steps(ui, list(&plan, "steps"), &[]);
            quiet(ui, format!("Scope: {}. Drafts wait for owner review.", list(&plan, "capabilities").iter().map(word).collect::<Vec<_>>().join(", ")));
            if self.editor.is_some() { ui.label("Save editor changes before running a revision."); }
            if main_button(ui, can && self.editor.is_none(), "Approve and run this graph", "Approve and run this graph") { let mut r = None; if c.act(|d| { let x = start(d, &plan)?; let said = format!("Graph run #{} · {}.", word(&x["id"]), s(&x, "status")); r = Some(x); Ok(said) }) { self.run = r; } }
        }); }
        let runs = list(&v, "runs");
        if !runs.is_empty() { heading(ui, "Run history"); ui.horizontal_wrapped(|ui| for r in runs.iter().take(8) { let id = n(r, "id"); if ui.button(format!("Open run #{id} ({})", s(r, "status"))).clicked() { match open(c.desk, id) { Ok(x) => { self.run = Some(x); *c.say = "Read-only run history loaded.".into(); } Err(e) => *c.say = e.0 } } }); }
        if let Some(r) = self.run.clone() { self.live(ui, c, can, &r); }
    }
}
impl Graph {
    fn visual(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, text: &mut String) {
        let Some(mut v) = drawable(text) else { ui.label("Fix the advanced JSON to restore visual controls."); return };
        let mut said: Option<Res<String>> = None;
        let mut name = s(&v, "name").to_owned();
        let named = line(ui, can, "Recipe name", &mut name, 90, "").changed();
        if named { v["name"] = name.into(); }
        for x in list(&v, "steps").to_vec() { card(ui, |ui| {
            let id = s(&x, "id");
            ui.strong(format!("{} · {id}", label(s(&x, "kind"))));
            if x["kind"] == "check" { quiet(ui, "Starting step."); return; }
            ui.horizontal_wrapped(|ui| {
                ui.label("Wait for");
                for (o, on) in choices(&v, id) {
                    let mut now = on;
                    let r = ui.add_enabled(can, egui::Checkbox::new(&mut now, &o));
                    r.widget_info(|| egui::WidgetInfo::selected(egui::Role::CheckBox, can, now, format!("{id} after {o}")));
                    if r.changed() { said = Some(link(&mut v, id, &o, now)); }
                }
            });
            if without(&v, id).is_some() && button(ui, can, "Remove", &format!("Remove {id}")) { said = Some(remove(&mut v, id)); }
        }); }
        ui.horizontal_wrapped(|ui| {
            if self.kind.is_empty() { self.kind = "inspect".into(); }
            if let Some(k) = pick(ui, can, "New step type", &options(["inspect", "verify", "draft"].map(|k| (k, label(k)))), &self.kind) { self.kind = k; }
            if button(ui, can, "Add step", "Add step") { said = Some(add(&mut v, &self.kind)); }
        });
        if named || said.is_some() { *text = serde_json::to_string_pretty(&v).unwrap_or_default(); }
        if let Some(x) = said { *c.say = x.unwrap_or_else(|e| e.0); }
    }
    fn live(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, can: bool, r: &Value) {
        let record = list(r, "steps");
        heading(ui, &format!("Run #{} · {}", word(&r["id"]), s(r, "status")));
        steps(ui, list(&r["definition"], "steps"), record);
        if let (true, Some(gate)) = (r["status"] == "waiting", record.iter().find(|x| x["status"] == "waiting")) { card(ui, |ui| {
            ui.label(format!("Review Outbox receipt #{} before approving the draft. The patch has not been applied.", word(&r["receipt"])));
            c.door(ui, "Open the Outbox", "outbox");
            let mut answer = None;
            ui.horizontal(|ui| { if main_button(ui, can, "Approve reviewed evidence", "Approve reviewed evidence") { answer = Some(true); } if button(ui, can, "Decline and skip draft", "Decline and skip draft") { answer = Some(false); } });
            if let Some(yes) = answer { let mut now = None; if c.act(|d| { let x = decide(d, &r["id"], s(gate, "step"), yes)?; let said = if x["status"] == "complete" { "Owner approved. Draft collected locally.".into() } else { format!("Run is {}.", s(&x, "status")) }; now = Some(x); Ok(said) }) { self.run = now; } }
        }); }
        for x in record {
            let (e, step) = (&x["evidence"], s(x, "step"));
            if let Some(t) = e["markdown"].as_str() { card(ui, |ui| {
                ui.strong(format!("{} · {step}", label("draft")));
                shared::text(ui, t);
                let path = self.path.line(ui, can, &format!("Export {step} to"), 1000, "", "/home/you/workflow-draft.md");
                if button(ui, can && !path.trim().is_empty(), "Export this draft", &format!("Export this draft: {step}")) { c.act(|d| export(d, &r["id"], step, &path)); }
            }); }
            if e["artifacts"].is_array() { card(ui, |ui| { ui.label(format!("Collected with Outbox receipt #{}", word(&e["receipt"]))); for a in list(e, "artifacts") { quiet(ui, format!("{} · SHA-256 {}", s(a, "step"), s(a, "sha256"))); } }); }
        }
    }
}
