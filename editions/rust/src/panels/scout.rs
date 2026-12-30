//! Scout tools: six small tools over their real core modules, kept in memory for this world only.
//! Counterpart of `src/ui/scout-panel.mjs` and of the part of `src/desktop/scout-api.js` that it uses.
//!
//! The original's screen has two buttons, and so has this one. Its other actions (starting a context
//! inspection, publishing a skill, adding a monitor and the rest) have no control there, so they are not
//! here either, and what only they could fill is shown as not set. Nothing is probed and no program is started.
use super::parts::*;
use super::{Ctx, Tool};
use eframe::egui::Ui;
use liminal_base::{json, Clock, Res, Value};
use liminal_core::anomaly_patrol::Patrol;
use liminal_core::budget_envelope::Envelope;

fn cents(v: &Value) -> String { v.as_f64().map_or("unknown".into(), |n| format!("${:.2}", n / 100.0)) }
/// What the budget says of itself. One that was never set is not a limit of nothing.
fn budget(r: Option<&Value>) -> Vec<String> {
    let Some(r) = r else { return vec!["Budget: no envelope set. Spend is not authorized by default.".into()] };
    let mut l = vec![if r["limitCents"] == 0 { "Budget kill switch is ON ($0 limit): every authorization is refused.".into() } else { format!("Budget: {} spent of {}; {} remains.", cents(&r["spentCents"]), cents(&r["limitCents"]), cents(&r["remainingCents"])) }];
    if r["overByCents"].as_f64().is_some_and(|n| n > 0.0) { l.push(format!("Over the limit by {} — recorded, not hidden.", cents(&r["overByCents"]))); }
    l.extend(list(r, "lines").iter().map(|x| format!("Receipt: {} — {}", s(x, "label"), cents(&x["actualCents"]))));
    l
}
fn patrol(p: Option<&Value>) -> String {
    match p.filter(|p| n(p, "rounds") > 0) { None => "Anomaly patrol: no rounds played yet.".into(), Some(p) => format!("Anomaly patrol: streak {}, {}/{} correct{}.", n(p, "streak"), n(p, "correct"), n(p, "rounds"), if p["escaped"] == true { " · escaped the loop" } else { "" }) }
}
#[derive(Default)]
pub struct Scout { envelope: Option<Envelope>, patrol: Option<Patrol> }
impl Scout {
    fn stop_spending(&mut self, clock: &Clock) -> Res<String> { self.envelope = Some(Envelope::new(&json!({ "id": "scout", "limitCents": 0, "now": clock.now() }))?); Ok("Kill switch on: budget limit is $0.".into()) }
}
impl Tool for Scout {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        // Stop All clears it, as in the original.
        if c.desk.paused().unwrap_or(false) { *self = Self::default(); }
        quiet(ui, "Six scout tools wired to their real core modules. State is in memory for this world only; nothing here is persisted or probed automatically.");
        let section = |ui: &mut Ui, title: &str, lines: &[String]| card(ui, |ui| { ui.strong(title); for l in lines { quiet(ui, l.as_str()); } });
        section(ui, "Context inspector", &["Context inspector: not started. No window size is set, so nothing is being counted.".into()]);
        section(ui, "Budget envelope", &budget(self.envelope.as_ref().and_then(|e| e.receipt(None).ok()).as_ref()));
        section(ui, "Skill registry", &["Skill registry: no skills published yet.".into()]);
        section(ui, "Anomaly patrol", &[patrol(self.patrol.as_ref().map(Patrol::state).as_ref())]);
        section(ui, "Watchtower", &["Watchtower: no monitors configured. Nothing is being watched, so nothing is shown as up.".into()]);
        quiet(ui, "As in the desktop edition, no screen starts an inspection, publishes a skill, plays a round or adds a monitor yet.");
        card(ui, |ui| {
            ui.strong("Budget kill switch");
            quiet(ui, "Setting a $0 envelope refuses every later authorization until you set a real limit. Nothing in this app asks this envelope before it spends, so the switch stops no agent and no model; Stop All does.");
            let can = c.can();
            ui.horizontal_wrapped(|ui| {
                if button(ui, can, "Turn kill switch on ($0)", "Turn kill switch on ($0)") { let clock = c.desk.clock.clone(); c.act(|_| self.stop_spending(&clock)); }
                if button(ui, can, "Reset patrol", "Reset patrol") { c.act(|_| { match &mut self.patrol { Some(p) => { p.reset(); } None => self.patrol = Some(Patrol::new(&json!({}))?) } Ok("Patrol reset.".into()) }); }
            });
        });
    }
}
