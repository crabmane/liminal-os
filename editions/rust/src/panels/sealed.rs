//! Encrypted receipt files: a summary of one receipt, sealed under a code that is shown once, and
//! summaries from someone else, read after their code and kept after a second yes. The code is never
//! in a message, a record or a log. Counterparts: `src/ui/sealed-receipt-panel.mjs`,
//! `src/desktop/sealed-receipt-api.js`.
use super::parts::*;
use super::shared;
use super::Ctx;
use crate::session::Desk;
use eframe::egui::{self, Ui};
use liminal_base::{fail, js, json, Fail, Res, Value};
use liminal_core::sealed_receipt::{self as sealed, ReceiptInbox};

fn count(v: &Value) -> String { if v.is_null() { "not recorded".into() } else { format!("{} missing of {} checked", js::string(v.get("broken")), js::string(v.get("checked"))) } }
fn of(v: &Value) -> Value { v.as_array().map_or(Value::Null, |l| json!({ "checked": l.len(), "broken": l.iter().filter(|x| x["exists"] != true).count() })) }

/// Seals the summary of one receipt into a new file. Answers the code, which is kept nowhere.
pub fn export(d: &mut Desk, receipt: i64, path: &str) -> Res<String> {
    d.may()?;
    let m = d.mall()?;
    let made = sealed::seal_receipt(m, &receipt.into(), true)?;
    shared::save(path, &made.file, "save the encrypted receipt").map_err(|e| if e.0.starts_with("Choose a new file name") { Fail::new("Choose a new name; the existing file was not overwritten.") } else { e })?;
    Ok(made.code)
}
/// Opens a file with its code. Nothing is kept yet: the answer waits five minutes for a second yes.
pub fn preview(d: &mut Desk, inbox: &mut ReceiptInbox, project: &str, path: &str, code: &str) -> Res<Value> {
    d.may()?;
    let code = code.trim();
    if code.is_empty() { fail!("Enter the receipt code from the sender."); }
    if code.len() != 43 || !code.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') { fail!("Enter the 43-character receipt code."); }
    let file = sealed::read_receipt_file(&shared::whole(path)?)?;
    inbox.preview(d.mall()?, project, &file, code, true)
}
pub fn import(d: &mut Desk, inbox: &mut ReceiptInbox, project: &str, plan: &Value) -> Res<String> {
    d.may()?;
    Ok(if inbox.import(d.mall()?, project, s(plan, "token"), s(plan, "fingerprint"), true)? { "This file is already imported." } else { "External summary saved in this project." }.into())
}

/// The way out, below a receipt with a patch.
#[derive(Default)]
pub struct Source { path: String, code: Option<(i64, String)> }
impl Source {
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, r: &Value) {
        let id = n(r, "id");
        if self.code.as_ref().is_some_and(|x| x.0 != id) { self.code = None; }
        card(ui, |ui| {
            ui.strong("Encrypted receipt file");
            quiet(ui, format!("Export receipt #{id} · {} · {}. Before: {}. After: {}. No patch, paths, world name, or files.", s(r, "status"), when(&c.desk.clock, n(r, "created")), count(&of(&r["before"])), count(&of(&r["after"]))));
            quiet(ui, "The file is unreadable without its separate receipt code. Anyone who obtains both can open it.");
            line(ui, c.can(), "New encrypted receipt file", &mut self.path, 1000, &format!("/home/you/dreamworld-receipt-{id}.liminalreceipt"));
            if button(ui, c.can() && !self.path.trim().is_empty(), "Approve encrypted export", "Approve encrypted export") {
                let (path, mut code) = (self.path.clone(), None);
                if c.act(|d| { code = Some(export(d, id, &path)?); Ok("Encrypted file saved. Nothing was sent.".into()) }) { self.path.clear(); self.code = code.map(|x| (id, x)); }
            }
            let Some((_, code)) = &self.code else { return };
            quiet(ui, "Save this code securely before leaving. The app will not store it. Give it only to the intended recipient through a separate trusted channel.");
            let label = ui.label("New receipt code");
            ui.add(egui::TextEdit::singleline(&mut code.as_str()).font(egui::TextStyle::Monospace).desired_width(f32::INFINITY)).labelled_by(label.id);
            if ui.button("Hide receipt code").clicked() { self.code = None; }
        });
    }
}

/// The way in, for the storefront that is selected.
pub struct Inbox { kept: Kept<Vec<Value>>, inbox: Option<ReceiptInbox>, path: String, code: String, plan: Option<(String, Value)> }
impl Default for Inbox { fn default() -> Self { Self { kept: Kept::default(), inbox: None, path: String::new(), code: String::new(), plan: None } } }
impl Inbox {
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        heading(ui, "Encrypted receipt files");
        let Some(project) = c.desk.project.clone() else { quiet(ui, "Claim a storefront before importing evidence."); return };
        let inbox = self.inbox.get_or_insert_with(|| ReceiptInbox::new(c.desk.clock.clone()));
        if self.plan.as_ref().is_some_and(|p| p.0 != project) { inbox.clear(); self.plan = None; }
        quiet(ui, "Open a file and code from someone you trust. Opening shows a preview; a separate approval saves only the summary in this project.");
        let can = c.can() && self.plan.is_none();
        line(ui, can, "Encrypted receipt file from sender", &mut self.path, 1000, "/home/you/receipt.liminalreceipt");
        let label = ui.label("Receipt code from sender");
        ui.scope(|ui| { ui.visuals_mut().widgets.inactive.bg_stroke = egui::Stroke::new(1.0, crate::theme::shade(0x6f678f)); ui.add_enabled(can, egui::TextEdit::singleline(&mut self.code).password(true).char_limit(43).hint_text("43-character receipt code").desired_width(f32::INFINITY)).labelled_by(label.id); });
        if button(ui, can && !self.path.trim().is_empty(), "Approve and open encrypted receipt", "Approve and open encrypted receipt") {
            let (path, code, mut plan) = (self.path.clone(), std::mem::take(&mut self.code), None);
            c.act(|d| { plan = Some(preview(d, inbox, &project, &path, &code)?); Ok("Review the external summary before importing.".into()) });
            self.plan = plan.map(|p| (project.clone(), p));
        }
        if let Some((_, plan)) = &self.plan {
            let (x, mut over) = (&plan["summary"], false);
            card(ui, |ui| {
                ui.label(format!("External receipt #{} · {} · {}", js::string(x.get("receipt")), s(x, "status"), when(&c.desk.clock, n(x, "checkedAt"))));
                quiet(ui, format!("Before: {}. After: {}. This is a supplied summary, not a locally verified receipt.", count(&x["before"]), count(&x["after"])));
                if main_button(ui, c.can(), "Approve encrypted summary import into this project", "Approve encrypted summary import into this project") { c.act(|d| import(d, inbox, &project, plan)); over = true; }
                if ui.button("Cancel encrypted receipt import").clicked() { over = true; *c.say = "Nothing was imported.".into(); }
            });
            if over { inbox.clear(); self.plan = None; self.path.clear(); self.kept.forget(); }
        }
        match self.kept.get(c.desk.stamp, || sealed::list_sealed_receipts(c.desk.mall()?, &project)) {
            Err(e) => { ui.label(&e.0); }
            Ok(all) => for x in all { card(ui, |ui| {
                let y = &x["summary"];
                ui.label(format!("Imported external summary · receipt #{} · {} · {}", js::string(y.get("receipt")), s(y, "status"), when(&c.desk.clock, n(y, "checkedAt"))));
                quiet(ui, format!("Before: {}. After: {}.", count(&y["before"]), count(&y["after"])));
                quiet(ui, format!("Stored fingerprint {}", s(x, "fingerprint")));
            }); }
        }
    }
}
