//! Colony: a simulation layered on the real crew. Everything changed here is game state; it never
//! starts, stops or edits a real session. Counterpart of `src/ui/colony-panel.mjs`.
use super::parts::*;
use super::staff::project;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{self, Color32, Ui};
use liminal_base::{json, Res, Value};
use liminal_core::petition_court::{Actor, Court, Ruling};

fn duty(d: &str) -> &str { match d { "work" => "on a real session", "job" => "at their job", "rest" => "resting", "socialize" => "socializing", "wander" => "wandering", d => d } }
fn tone(v: i64) -> &'static str { if v >= 30 { "warm" } else if v <= -30 { "hostile" } else if v < 0 { "tense" } else { "neutral" } }

/// The colony as it stands now. Looking also runs the ticks that are owed, as in the original.
pub fn summary(d: &mut Desk) -> Res<Value> { let p = project(d)?; let staff = super::staff::summary(d)?; d.stores().colony.sync(p.as_str(), &staff) }
fn change(d: &mut Desk, work: impl FnOnce(&liminal_core::colony::Colony, &str, &Value) -> Res<Value>) -> Res<Value> {
    d.may()?;
    let p = project(d)?;
    let staff = super::staff::summary(d)?;
    work(&d.stores().colony, p.as_str().unwrap_or(""), &staff)
}
pub fn job(d: &mut Desk, staff: &str, job: &str) -> Res<()> { change(d, |c, p, all| c.assign_job(p, all, &json!({ "staff": staff, "job": job }))).map(|_| ()) }
pub fn join(d: &mut Desk, staff: &str, faction: &str) -> Res<()> { change(d, |c, p, all| c.assign_faction(p, all, &json!({ "staff": staff, "faction": faction }))).map(|_| ()) }
pub fn found(d: &mut Desk, name: &str, color: &str, motto: &str) -> Res<String> { change(d, |c, p, all| c.create_faction(p, all, &json!({ "name": name, "color": color, "motto": motto })))?; Ok(format!("{} founded (simulation).", name.trim())) }
pub fn truce(d: &mut Desk, a: &str, b: &str) -> Res<String> { change(d, |c, p, all| c.truce(p, all, &json!({ "a": a, "b": b })))?; Ok("Truce feast held (simulation).".into()) }

pub struct ColonyDesk { kept: Kept<Value>, read_at: i64, name: String, motto: String, color: [u8; 3], court: Court }
impl Default for ColonyDesk { fn default() -> Self { Self { kept: Kept::default(), read_at: 0, name: String::new(), motto: String::new(), color: [0x88, 0xc0, 0xa8], court: Court::new() } } }

/// The Petition Court snapshot: recorded colony state only. Household balances are not
/// recorded per faction in this edition, so they are unknown (null), never zero; sites are
/// the recorded city districts.
fn court_snapshot(v: &Value) -> Value {
    json!({
        "tick": n(v, "tick"), "crew": v["crew"], "factions": v["factions"],
        "relations": v["relations"], "resources": v["resources"],
        "households": list(v, "factions").iter().map(|f| json!({ "id": s(f, "id"), "balanceCents": Value::Null })).collect::<Vec<_>>(),
        "sites": liminal_city::DISTRICTS.iter().map(|d| d.1).collect::<Vec<_>>(),
    })
}
impl Tool for ColonyDesk {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        quiet(ui, "Simulation. Needs, jobs, colony stock, events and factions are a game layered on your crew. Real sessions only nudge it: a finished session lifts that crew member’s mood, a blocked one lowers it, and a hand-off between factions warms them. Nothing here starts or changes real work.");
        if c.desk.project.is_none() { ui.label("Claim a storefront and hire crew in Staff Tower to found a colony."); c.door(ui, "Go to Storefront", "shop"); return; }
        let now = c.desk.clock.now();
        if now - self.read_at > 5_000 { self.read_at = now; self.kept.forget(); } // ticks pass while it is open
        ui.ctx().request_repaint_after(std::time::Duration::from_secs(5));
        let v = match self.kept.get(c.desk.stamp, || summary(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("The colony could not be read. {e}")); return; } };
        let (factions, r) = (list(v, "factions"), &v["resources"]);
        let faction = |id: &str| factions.iter().find(|f| s(f, "id") == id);
        let rations = n(r, "rations");
        card(ui, |ui| { ui.label(format!("Tick {} · one tick every {} s while the app is open", n(v, "tick"), n(v, "tickMs") / 1000)); ui.label(format!("Rations {rations} · Power {} · Parts {}", n(r, "power"), n(r, "parts"))); });
        heading(ui, "Crew");
        let crew = list(v, "crew");
        if crew.is_empty() { quiet(ui, "No crew yet. Hire staff in Staff Tower."); c.door(ui, "Open Staff Tower", "staff"); }
        let jobs = options(v["jobs"].as_object().into_iter().flatten().map(|(k, x)| (k.as_str(), x.as_str().unwrap_or(k))));
        let sides = options(factions.iter().map(|f| (s(f, "id"), s(f, "name"))));
        for m in crew {
            let (id, name) = (s(m, "id"), s(m, "label"));
            card(ui, |ui| {
                ui.horizontal(|ui| { swatch(ui, faction(s(m, "faction")).map_or("", |f| s(f, "color"))); ui.strong(format!("{name} · {}", s(m, "role"))); });
                ui.label(format!("{} · {}", faction(s(m, "faction")).map_or("No faction", |f| s(f, "name")), duty(s(m, "duty"))));
                ui.label(format!("Energy {} · Mood {} · Social {}", n(m, "energy"), n(m, "mood"), n(m, "social")));
                if let Some(x) = pick(ui, can, &format!("Job for {name}"), &jobs, s(m, "job")) { let says = format!("{name} now works {} (simulation).", s(&v["jobs"], &x)); c.act(|d| job(d, id, &x).map(|()| says)); }
                if let Some(x) = pick(ui, can, &format!("Faction for {name}"), &sides, s(m, "faction")) { let says = format!("{name} joined {} (simulation).", faction(&x).map_or("", |f| s(f, "name"))); c.act(|d| join(d, id, &x).map(|()| says)); }
            });
        }
        heading(ui, "Factions");
        for f in factions {
            ui.horizontal_wrapped(|ui| { swatch(ui, s(f, "color")); ui.strong(format!("{} · {}", s(f, "name"), plural(n(f, "members"), "member", "members"))); if !s(f, "motto").is_empty() { ui.label(format!("“{}”", s(f, "motto"))); } });
        }
        if !list(v, "relations").is_empty() { heading(ui, "Relations"); }
        for x in list(v, "relations") {
            let (Some(a), Some(b)) = (faction(s(x, "a")), faction(s(x, "b"))) else { continue };
            let (a, b, value) = (s(a, "name"), s(b, "name"), n(x, "value"));
            ui.horizontal_wrapped(|ui| {
                ui.label(format!("{a} and {b}: {value} ({})", tone(value)));
                if value < 30 && button(ui, can && rations >= 10, "Host a truce feast (10 rations)", &format!("Host a truce feast (10 rations) for {a} and {b}")) { c.act(|d| truce(d, s(x, "a"), s(x, "b"))); }
            });
        }
        if factions.len() < 6 {
            card(ui, |ui| {
                ui.strong("Found a faction");
                line(ui, can, "New faction name", &mut self.name, 40, "Faction name");
                ui.horizontal(|ui| {
                    ui.label("New faction color");
                    let mut now = Color32::from_rgb(self.color[0], self.color[1], self.color[2]);
                    ui.add_enabled_ui(can, |ui| { let r = ui.color_edit_button_srgba(&mut now); r.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Button, can, format!("New faction color: {}", hex(self.color)))); });
                    self.color = [now.r(), now.g(), now.b()];
                });
                line(ui, can, "New faction motto", &mut self.motto, 80, "Motto (optional)");
                if main_button(ui, can, "Found faction", "Found faction") { let (a, b, m) = (self.name.clone(), hex(self.color), self.motto.clone()); if c.act(|d| found(d, &a, &b, &m)) { self.name.clear(); self.motto.clear(); } }
            });
        }
        heading(ui, "Petition Court");
        quiet(ui, "Simulation. Inhabitants petition from recorded colony state; you rule yes, no or not yet. Approved petitions become court projects sited by the settlement — nothing here starts real work, grants a permission or moves real money. Court state is in memory for this sitting; household balances are not recorded per faction, so the levy shows them unknown, never zero. Cadence is manual convene only.");
        {
            let tick = n(v, "tick");
            let snapshot = court_snapshot(v);
            if button(ui, can, "Convene court (gather petitions)", "Convene court (gather petitions)") {
                let made = self.court.generate(&snapshot);
                c.act(|_| Ok(format!("Court convened: {made} new petition(s) from recorded state.")));
            }
            let state = self.court.state();
            ui.label(format!("Tier {} · standing {} · pressure {} (computed indicator)", s(&state["tier"], "tier"), n(&state, "standing"), n(&state["pressure"], "score")));
            let queue = list(&state, "queue").to_vec();
            if queue.is_empty() { quiet(ui, "No petitions."); }
            for p in &queue {
                let pid = s(p, "id").to_owned();
                card(ui, |ui| {
                    ui.strong(format!("{} · {}", s(p, "kind"), s(p, "title")));
                    for e in list(p, "evidence") { quiet(ui, e.as_str().unwrap_or("")); }
                    if p["costEstimateCents"].is_number() { quiet(ui, format!("Cost estimate: {} cents (estimate).", n(p, "costEstimateCents"))); }
                    if !s(p, "revisit").is_empty() { quiet(ui, s(p, "revisit")); }
                    if let Ok(a) = self.court.advisors(&pid) { quiet(ui, s(&a, "steward")); quiet(ui, s(&a, "chaplain")); }
                    ui.horizontal_wrapped(|ui| {
                        for (label, ruling) in [("Approve", Ruling::Approve), ("Deny", Ruling::Deny), ("Not yet", Ruling::Defer)] {
                            if button(ui, can, label, &format!("{label} {}", s(p, "title"))) {
                                let actor = Actor::Human("operator".into());
                                match self.court.rule(&actor, &pid, ruling, tick) {
                                    Ok(_) => { c.act(|_| Ok(format!("Ruled {} on {pid}.", ruling.id()))); }
                                    Err(e) => { c.act(|_| Err(e)); }
                                }
                            }
                        }
                    });
                });
            }
            for p in list(&state, "projects") {
                let pid = s(p, "id").to_owned();
                card(ui, |ui| {
                    ui.label(format!("Project {} · {} · {}", pid, s(p, "status"), s(p, "title")));
                    if !s(p, "site").is_empty() { quiet(ui, s(p, "siteReason")); }
                    if !s(p, "blockedReason").is_empty() { quiet(ui, format!("Blocked: {}", s(p, "blockedReason"))); }
                    if s(p, "status") == "queued" && button(ui, can, "Record completion", &format!("Record completion of {}", s(p, "title"))) {
                        let actor = Actor::Human("operator".into());
                        match self.court.complete_project(&actor, &pid, "operator recorded completion in the Colony panel", tick) {
                            Ok(_) => { c.act(|_| Ok(format!("{pid} complete on recorded evidence."))); }
                            Err(e) => { c.act(|_| Err(e)); }
                        }
                    }
                });
            }
            ui.horizontal_wrapped(|ui| {
                for (label, bps) in [("Levy 0%", 0), ("Levy 5%", 500), ("Levy 10%", 1000)] {
                    if button(ui, can, label, label) {
                        let actor = Actor::Human("operator".into());
                        match self.court.set_levy_rate(&actor, bps, tick) {
                            Ok(_) => { c.act(|_| Ok(format!("Levy rate set to {bps} basis points (simulation)."))); }
                            Err(e) => { c.act(|_| Err(e)); }
                        }
                    }
                }
                if button(ui, can, "Run levy cycle", "Run levy cycle") {
                    let actor = Actor::Human("operator".into());
                    match self.court.run_levy(&actor, tick) {
                        Ok(out) => { let msg = format!("Levy cycle {}: projected {} cents, collected {} cents, {} household(s) unknown.", n(&out, "cycle"), n(&out, "projectedCents"), n(&out, "collectedCents"), list(&out, "unknownHouseholds").len()); c.act(|_| Ok(msg)); }
                        Err(e) => { c.act(|_| Err(e)); }
                    }
                }
            });
            if !list(&state, "audit").is_empty() {
                heading(ui, "Court audit");
                for a in list(&state, "audit") { quiet(ui, format!("#{} tick {} · {} ({}) {} {}", n(a, "seq"), n(a, "tick"), s(a, "actor"), s(a, "actorKind"), s(a, "action"), s(a, "petitionId"))); }
            }
        }
        heading(ui, "Colony log");
        if list(v, "events").is_empty() { quiet(ui, "Quiet so far. Events arrive as ticks pass."); }
        for e in list(v, "events") { ui.label(format!("{} · {}", if e["kind"] == "real" { "REAL" } else { "SIM" }, s(e, "text"))); }
    }
}
fn hex(c: [u8; 3]) -> String { format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2]) }
