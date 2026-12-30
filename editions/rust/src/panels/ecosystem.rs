//! The Ecosystem Wing: reviewed data packs, production studios tied to a storefront, and the evidence
//! desk that judges their receipts. Local records only: nothing installs code, changes a project or
//! publishes. Everything a pack holds is shown as plain text. Counterpart of `src/ui/ecosystem-panel.mjs`.
use super::parts::*;
use super::{shared, Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, json, Res, Value};
use liminal_core::ecosystem::TEMPLATES;
use std::collections::{HashMap, HashSet};

/// The records, the storefronts, and the newest receipt of each.
pub fn records(d: &mut Desk) -> Res<Value> {
    let newest = d.mall()?.summary()?;
    let mut v = d.stores().eco.summary()?;
    v["receipts"] = newest["receipts"].clone();
    Ok(v)
}
/// Reads a bundled pack (`sample:<version>`) or pasted JSON. Changes nothing.
pub fn preview(d: &Desk, source: &str, expected: &str) -> Res<Value> { d.stores().eco.preview(&source.into(), &maybe(expected.trim())) }
pub fn install(d: &mut Desk, source: &str, digest: &Value, allowed: &[String], reviewed: bool) -> Res<String> {
    d.may()?;
    if !reviewed { fail!("Confirm the manifest review first."); }
    d.stores().eco.install(&source.into(), digest, &json!(allowed))?;
    Ok("Local data pack installed.".into())
}
pub fn restore(d: &mut Desk, pack: &Value, version: &Value, allowed: &[String], sure: bool) -> Res<String> {
    d.may()?;
    if !sure { fail!("Confirm the rollback first."); }
    d.stores().eco.rollback(pack, version, &json!(allowed))?;
    Ok("Historical data pack restored.".into())
}
pub fn create(d: &mut Desk, template: &str, label: &str) -> Res<String> {
    d.may()?;
    let Some(project) = d.project.clone() else { fail!("Choose a sample storefront before creating a studio.") };
    let (mall, t) = d.both()?;
    t.eco.create_studio(mall, &template.into(), &label.into(), &project.into())?;
    Ok("Studio created for this storefront.".into())
}
pub fn link(d: &mut Desk, studio: &Value, receipt: &str) -> Res<String> { d.may()?; let (mall, t) = d.both()?; t.eco.link_receipt(mall, studio, &number(receipt))?; Ok("Closing Shift receipt linked.".into()) }
pub fn evaluate(d: &mut Desk, studio: &Value, receipt: &Value) -> Res<String> { d.may()?; let (mall, t) = d.both()?; let e = t.eco.evaluate(mall, studio, receipt)?; Ok(format!("Immutable evaluation recorded: {}.", word(&e["verdict"]))) }
pub fn enroll(d: &mut Desk, studio: &Value, sure: bool) -> Res<String> { d.may()?; d.stores().eco.enroll(studio, sure)?; Ok("Academy enrollment recorded.".into()) }
/// The press is the approval, as in the desktop edition: the samples are fixed and only read.
pub fn assess(d: &mut Desk, studio: &Value, evaluation: &Value) -> Res<String> { d.may()?; let (mall, t) = d.both()?; let e = t.eco.assess(mall, studio, evaluation, true)?; Ok(format!("Local synthetic holdouts: {}.", s(&e, "verdict"))) }
pub fn promote(d: &mut Desk, studio: &Value, evaluation: &Value, sure: bool) -> Res<String> {
    d.may()?;
    if !sure { fail!("Confirm this exact decision first."); }
    let (mall, t) = d.both()?;
    t.eco.promote(mall, studio, evaluation, true)?;
    Ok("Evaluation promoted locally.".into())
}
pub fn revert(d: &mut Desk, studio: &Value, evaluation: &Value, sure: bool) -> Res<String> {
    d.may()?;
    if !sure { fail!("Confirm this exact decision first."); }
    d.stores().eco.revert(studio, evaluation, true)?;
    Ok("Last promotion rolled back.".into())
}

struct Reviewed { source: String, seen: Res<Value> }
/// Boxes are ticked for one decision: once one is carried out, all of them are unticked.
#[derive(Default)]
pub struct Ecosystem { kept: Kept<Value>, ticked: HashSet<String>, done: bool, form: Form, review: Option<Reviewed> }
fn tick(ui: &mut Ui, can: bool, on: &mut HashSet<String>, shown: &str, heard: &str) -> bool {
    let mut now = on.contains(heard);
    let r = ui.add_enabled(can, egui::Checkbox::new(&mut now, shown));
    r.widget_info(|| egui::WidgetInfo::selected(egui::Role::CheckBox, can, now, heard));
    if r.changed() { if now { on.insert(heard.into()); } else { on.remove(heard); } }
    now
}
/// One box for each permission. Answers those that are ticked.
fn permissions(ui: &mut Ui, can: bool, on: &mut HashSet<String>, all: &Value, shown: &str, about: &str) -> Vec<String> {
    all.as_array().into_iter().flatten().map(word).filter(|p| tick(ui, can, on, &format!("{shown} {p}"), &format!("{shown} {p}{about}"))).collect()
}
fn check_name(k: &str) -> &str {
    match k { "patchReview" => "Patch review recorded", "validPatchFingerprint" => "Patch fingerprint present", "exactlyOneMissingBefore" => "Exactly one missing link before", "allLinksFoundAfter" => "All links present afterwards", "unchangedKnownLinks" => "Other links unchanged", k => k }
}
fn case_name(k: &str) -> &str { match k { "observatory-renamed-guide" => "Repair the renamed guide", "greenhouse-ambiguous-guides" => "Ask rather than guess between guides", "weather-station-multiple-missing" => "Block when multiple links are missing", k => k } }

impl Ecosystem {
    fn exchange(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &Value) {
        let can = c.can();
        heading(ui, "Exchange · data packs");
        ui.label("Review an example or paste a manifest. Packs contain plain-text notes, never executable plug-ins.");
        let samples = options(list(v, "samples").iter().map(|m| (s(m, "id"), format!("{} · {}", s(m, "name"), s(m, "version")))));
        let first = samples.first().map_or("", |x| x.0.as_str());
        let known = self.form.pick(ui, true, "Bundled reference pack", &samples, first);
        let mut source = None;
        if button(ui, true, "Review bundled pack", "Review bundled pack") { source = Some(known); }
        let custom = self.form.area(ui, true, "Data-only manifest JSON", 32_768, "", "Paste a schema-1 data-only manifest");
        let expected = self.form.line(ui, true, "Expected SHA-256 (optional)", 64, "", "Expected SHA-256 (optional)");
        if button(ui, true, "Review pasted manifest", "Review pasted manifest") {
            // Pasted text is always a manifest here, never the name of a bundled one.
            source = Some(if custom.trim_start().starts_with("sample:") { "{".into() } else { custom });
        }
        if let Some(source) = source {
            self.ticked.clear();
            let seen = preview(c.desk, &source, &expected);
            *c.say = seen.as_ref().map_or_else(|e| e.0.clone(), |_| "Manifest reviewed locally. Nothing is installed yet.".into());
            self.review = Some(Reviewed { source, seen });
        }
        let mut done = false;
        if let Some(r) = &self.review { match &r.seen {
            Err(e) => { ui.label(&e.0); }
            Ok(x) => card(ui, |ui| {
                let m = &x["manifest"];
                ui.strong(format!("{} · {}", s(m, "name"), s(m, "version")));
                ui.label(s(m, "description"));
                ui.label(format!("SHA-256: {}", s(x, "digest")));
                quiet(ui, if x["matched"] == true { "Supplied digest verified." } else { "Computed locally; this is not a publisher signature." });
                let allowed = permissions(ui, can, &mut self.ticked, &m["permissions"], "Allow", "");
                let sure = tick(ui, can, &mut self.ticked, "Reviewed this manifest and SHA-256", "Reviewed this manifest and SHA-256");
                fold(ui, "eco assets", "Inspect plain-text assets", false, |ui| for a in list(m, "assets") { ui.strong(s(a, "path")); shared::text(ui, s(a, "text")); });
                if main_button(ui, can, "Install reviewed data pack", "Install reviewed data pack") { done = c.act(|d| install(d, &r.source, &x["digest"], &allowed, sure)); }
            }),
        } }
        if done { self.review = None; self.done = true; }
        let packs = list(v, "packs");
        if packs.is_empty() { quiet(ui, "No data pack is installed."); return; }
        ui.strong("Installed versions");
        let mut once: Vec<(&str, &str)> = Vec::new();
        for p in packs { if !once.iter().any(|x| x.0 == s(p, "id")) { once.push((s(p, "id"), s(p, "name"))); } }
        // A manifest may carry any name, so packs of one name are told apart by the whole of their ids.
        let named: HashMap<&str, String> = once.iter().map(|(id, name)| (*id, if once.iter().filter(|x| x.1.trim().to_lowercase() == name.trim().to_lowercase()).count() > 1 { format!("{name} ({id})") } else { (*name).to_owned() })).collect();
        for p in packs { card(ui, |ui| {
            let (name, version) = (&named[s(p, "id")], s(p, "version"));
            ui.label(format!("{name} · {version}{}", if p["active"] == true { " · Active" } else { " · Historical" }));
            quiet(ui, s(p, "digest"));
            if p["active"] == true { return; }
            let allowed = permissions(ui, can, &mut self.ticked, &p["permissions"], "Restore permission", &format!(" for {name} {version}"));
            let sure = tick(ui, can, &mut self.ticked, "Restore this prior version locally", &format!("Restore this prior version locally: {name} {version}"));
            if button(ui, can, &format!("Restore {version}"), &format!("Restore {version} of {name}")) { self.done |= c.act(|d| restore(d, &p["id"], &p["version"], &allowed, sure)); }
        }); }
        fold(ui, "eco history", "Exchange actions", false, |ui| for a in list(v, "exchangeHistory") { quiet(ui, format!("#{} {} · {} {}", word(&a["id"]), s(a, "kind"), s(a, "pack"), word(&a["version"]))); });
    }
    fn studios(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &Value, called: &HashMap<String, String>) {
        let can = c.can();
        heading(ui, "Studios · production rooms");
        ui.label(if c.desk.project.is_some() { "New studios attach to your current sample storefront." } else { "Choose a sample storefront before creating a studio." });
        let template = self.form.pick(ui, can, "Production studio template", &options(TEMPLATES.iter().map(|t| (t.0, t.1))), TEMPLATES[0].0);
        let label = self.form.line(ui, can, "Studio label", 64, "", "Studio name");
        if main_button(ui, can && c.desk.project.is_some(), "Create studio", "Create studio") && c.act(|d| create(d, &template, &label)) { self.form.set("Studio label", ""); self.done = true; }
        if c.desk.project.is_none() { c.door(ui, "Go to the sample storefronts", "shop"); }
        let studios = list(v, "studios");
        if studios.is_empty() { quiet(ui, "No local studios yet."); }
        for x in studios { card(ui, |ui| {
            let (about, t) = (called.get(s(x, "id")).map_or("", String::as_str), TEMPLATES.iter().find(|t| x["template"] == t.0));
            ui.strong(format!("{} · {}", s(x, "label"), t.map_or(s(x, "template"), |t| t.1)));
            quiet(ui, format!("Storefront {}", short(s(x, "project"))));
            for (i, step) in t.into_iter().flat_map(|t| t.2).enumerate() { ui.label(format!("{}. {step}", i + 1)); }
            let latest = list(v, "receipts").iter().find(|r| r["project"] == x["project"]).map_or(String::new(), |r| word(&r["id"]));
            let receipt = self.form.line(ui, can, &format!("Closing Shift receipt ID for {about}"), 15, &latest, "Receipt ID");
            if button(ui, can, "Link real receipt", &format!("Link real receipt to {about}")) { self.done |= c.act(|d| link(d, &x["id"], &receipt)); }
            for r in list(x, "links") { quiet(ui, format!("Receipt #{} · {} · {}", word(&r["receipt"]), s(r, "status"), s(r, "mode"))); }
        }); }
    }
    fn academy(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &Value, called: &HashMap<String, String>) {
        let can = c.can();
        heading(ui, "Academy · evidence desk");
        ui.label("Evaluations are immutable and cover the documentation handoff only. Promotion sets a local designation, not an agent upgrade or a release.");
        let studios = list(v, "studios");
        if studios.is_empty() { quiet(ui, "Create a studio and link a Closing Shift receipt first."); }
        for x in studios { card(ui, |ui| {
            let (about, id) = (called.get(s(x, "id")).map_or("", String::as_str), &x["id"]);
            ui.strong(s(x, "label"));
            let enrolled = !x["enrollment"].is_null();
            if enrolled { quiet(ui, "Documentation holdout track · Enrolled. New promotions require a passing holdout result."); } else {
                quiet(ui, "Receipt-only track. Existing promotions remain valid if you enroll.");
                let sure = tick(ui, can, &mut self.ticked, "Require synthetic holdouts before new promotions in this studio", &format!("Require synthetic holdouts before new promotions in {about}"));
                if button(ui, can, "Enroll in documentation holdouts", &format!("Enroll in documentation holdouts for {about}")) { self.done |= c.act(|d| enroll(d, id, sure)); }
            }
            let (links, evaluations) = (list(x, "links"), list(x, "evaluations"));
            if links.is_empty() { quiet(ui, "Link a real Closing Shift receipt in Studios."); }
            for r in links.iter().filter(|r| !evaluations.iter().any(|e| e["receipt"] == r["receipt"])) {
                let label = format!("Evaluate receipt #{}", word(&r["receipt"]));
                if button(ui, can, &label, &format!("{label} for {about}")) { self.done |= c.act(|d| evaluate(d, id, &r["receipt"])); }
            }
            for e in evaluations { self.evaluation(ui, c, x, e, enrolled); }
            let decisions = list(x, "decisions");
            if !decisions.is_empty() { fold(ui, ("eco decisions", s(x, "id")), format!("Decision history of {about}"), false, |ui| for a in decisions {
                quiet(ui, format!("#{} · {} · {}", word(&a["id"]), s(a, "kind"), if a["evaluation"].is_null() { "Unpromoted".into() } else { format!("Evaluation #{}", word(&a["evaluation"])) }));
            }); }
        }); }
    }
    fn evaluation(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, x: &Value, e: &Value, enrolled: bool) {
        // Evaluation numbers are unique across studios, so they are enough to tell these apart.
        let (can, number, pass, active) = (c.can(), word(&e["id"]), e["verdict"] == "pass", x["activeEvaluation"] == e["id"]);
        ui.separator();
        ui.label(format!("Evaluation #{number} · Receipt #{} · {}{}", word(&e["receipt"]), s(e, "verdict").to_uppercase(), if active { " · Current promotion" } else { "" }));
        fold(ui, ("eco checks", &number), format!("Checks for evaluation #{number}"), false, |ui| for (k, ok) in e["details"]["checks"].as_object().into_iter().flatten() { ui.label(format!("{}: {}", check_name(k), if *ok == true { "Pass" } else { "Fail" })); });
        let report = &e["academy"];
        if !report.is_null() {
            fold(ui, ("eco holdouts", &number), format!("Synthetic holdout results: {} for evaluation #{number}", s(report, "verdict").to_uppercase()), false, |ui| {
                quiet(ui, format!("Fixture SHA-256: {}", s(report, "fixtureDigest")));
                for r in list(report, "results") { ui.label(format!("{}: {} ({})", case_name(s(r, "id")), s(r, "verdict"), s(r, "status"))); }
            });
        } else if enrolled && pass {
            let label = format!("Run holdouts for evaluation #{number}");
            if button(ui, can, &label, &label) { self.done |= c.act(|d| assess(d, &x["id"], &e["id"])); }
        }
        if active { quiet(ui, "The verified release card is exported from the desktop edition; that part has not been moved into the native edition yet."); }
        if pass && (active || !enrolled || report["verdict"] == "pass") {
            let box_label = format!("{} evaluation #{number}", if active { "Confirm rollback of" } else { "Approve locally promoting" });
            let sure = tick(ui, can, &mut self.ticked, &box_label, &box_label);
            let (shown, heard) = if active { ("Roll back promotion", format!("Roll back promotion #{number}")) } else { ("Promote evaluation", format!("Promote evaluation #{number}")) };
            if button(ui, can, shown, &heard) { self.done |= c.act(|d| if active { revert(d, &x["id"], &e["id"], sure) } else { promote(d, &x["id"], &e["id"], sure) }); }
        }
    }
}
impl Tool for Ecosystem {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let v = match self.kept.get(c.desk.stamp, || records(c.desk)) { Ok(v) => v.clone(), Err(e) => { ui.label(format!("Local ecosystem unavailable. {e}")); return; } };
        quiet(ui, "Local records only. Nothing installs code, changes a project, or publishes externally.");
        let called = name_all(list(&v, "studios").iter().map(|x| (s(x, "id"), s(x, "label"))), &[], |_| vec![]);
        self.exchange(ui, c, &v);
        self.studios(ui, c, &v, &called);
        self.academy(ui, c, &v, &called);
        if std::mem::take(&mut self.done) { self.ticked.clear(); }
    }
}
