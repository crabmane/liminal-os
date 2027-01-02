//! Relay Tower: the worker machines this world let in, and what they were asked. Everything shown is
//! read from the record. Counterpart of `src/ui/relay-panel.mjs`.
//! Not moved: the link itself, so nothing listens here, no worker can join or connect, and no agent's
//! question is sent to one. A key can still be refused for good, which also holds once the link is here.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{Res, Value};

fn job(k: &str) -> &str { match k { "queued" => "Queued", "leased" => "Running", "done" => "Done", "failed" => "Failed", "cancelled" => "Cancelled", "abandoned" => "Abandoned on restart", k => k } }
pub fn revoke(d: &mut Desk, id: &str) -> Res<String> { d.may()?; Ok(format!("{} is revoked. Its key no longer works.", s(&d.harness().revoke_worker(id)?, "name"))) }
pub fn forget(d: &mut Desk, id: &str, name: &str) -> Res<String> { d.may()?; d.harness().forget_worker(id)?; Ok(format!("{name} removed.")) }

struct View { status: Value, workers: Vec<Value>, jobs: Vec<Value> }
#[derive(Default)]
pub struct Relay { kept: Kept<View>, confirm: Option<String> }
impl Tool for Relay {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        quiet(ui, "Worker machines run model calls for agents: a Raspberry Pi or a second PC. Workers never run tools, read files or answer approvals: those stay on this computer.");
        let v = match self.kept.get(c.desk.stamp, || { let h = c.desk.harness(); Ok(View { status: h.workers_status()?, workers: h.workers()?, jobs: h.worker_jobs(20)? }) }) { Ok(v) => v, Err(e) => { ui.label(format!("The workers could not be read. {e}")); return; } };
        heading(ui, "Worker link");
        ui.label("The link to other computers has not been moved into the native edition yet. Nothing here listens for workers, none can join, and no agent’s question is sent to one. It still works in the desktop edition.");
        if let Some(p) = v.status["saved"]["port"].as_i64() { quiet(ui, format!("The desktop edition was set to {}:{p}.", s(&v.status["saved"], "host"))); }
        let clock = c.desk.clock.clone();
        let at = |x: &Value| x.as_i64().map_or(String::new(), |ms| when(&clock, ms));
        heading(ui, &format!("Workers ({})", v.workers.iter().filter(|w| w["status"] == "active").count()));
        if v.workers.is_empty() { quiet(ui, "No worker was enrolled in this world."); }
        // Two machines may share a name, and each card has the same controls.
        let named = name_all(v.workers.iter().map(|w| (s(w, "id"), s(w, "name"))), &[], |_| vec![]);
        for w in &v.workers { card(ui, |ui| {
            let (id, name, gone, about) = (s(w, "id"), s(w, "name"), w["status"] == "revoked", &named[s(w, "id")]);
            let many = |k: &str| list(w, k).iter().map(word).collect::<Vec<_>>().join(", ");
            ui.strong(format!("{name} · {}", if gone { "revoked" } else { "enrolled, not connected here" }));
            ui.label(format!("{} {} · offers {}{}", w["platform"]["os"].as_str().unwrap_or("unknown system"), s(&w["platform"], "arch"), if list(w, "offers").is_empty() { "nothing".into() } else { many("offers") }, if list(w, "models").is_empty() { String::new() } else { format!(" · Ollama models: {}", many("models")) }));
            quiet(ui, if gone { format!("Revoked {}. Its key no longer works.", at(&w["revokedAt"])) } else if w["lastSeenAt"].is_null() { "Never connected after joining.".into() } else { format!("Last seen {}{}", at(&w["lastSeenAt"]), w["address"].as_str().map_or(String::new(), |a| format!(" from {a}"))) });
            ui.horizontal(|ui| {
                if gone { if button(ui, c.can(), "Remove from the list", &format!("Remove from the list: {about}")) { c.act(|d| forget(d, id, name)); } }
                else if self.confirm.as_deref() == Some(id) {
                    if main_button(ui, c.can(), &format!("Revoke {name}"), &format!("Revoke {about}")) { self.confirm = None; c.act(|d| revoke(d, id)); }
                    if button(ui, true, "Keep it", &format!("Keep {about}")) { self.confirm = None; }
                } else if button(ui, c.can(), "Revoke…", &format!("Revoke… {about}")) { self.confirm = Some(id.into()); }
            });
        }); }
        heading(ui, "Recent worker jobs");
        if v.jobs.is_empty() { quiet(ui, "No worker was asked anything in this world."); }
        for j in &v.jobs { ui.label(format!("• {} · {} · {}{}{}{}{}", at(&j["createdAt"]), s(j, "offers"), job(s(j, "status")), j["worker"].as_str().map_or(String::new(), |w| format!(" on {w}")), if n(j, "attempts") > 1 { format!(" · try {}", n(j, "attempts")) } else { String::new() }, j["ms"].as_f64().map_or(String::new(), |ms| format!(" · {:.1} s", ms / 1000.0)), j["error"].as_str().map_or(String::new(), |e| format!(" · {}", super::shared::visible(e).0)))); }
    }
    fn left(&mut self) { self.confirm = None; }
}
