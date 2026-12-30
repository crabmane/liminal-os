//! AFTERHOURS (the operations floor of station.gd, afterhours.gd): who works in which of four
//! departments, a brief for each, and the handoffs between them. The tasks are those of the board that
//! came with a Godot profile, read only: linking one or handing it off starts nothing.
//! Not here, and said on the screen: queueing a follow-up, which that board would have to run, clearing
//! acknowledged handoffs, which needs a copy saved as a file, and the typed expenses (this app has the
//! Treasury and the Ledger). The HR and HQ offices of this app are another organization.
use super::*;
use crate::session::Desk;
use liminal_base::Res;
use liminal_worlds::{afterhours as store, exact_text};

pub fn assign(d: &mut Desk, who: &str, to: &str) -> Res<String> { railway::change(d, |p, _, _| store::assign(p, who, to))?; Ok("Crew assignment saved. Existing permissions are unchanged.".into()) }
pub fn brief(d: &mut Desk, to: &str, body: &str) -> Res<String> { railway::change(d, |p, _, _| store::save_brief(p, to, body))?; Ok("Department brief saved locally.".into()) }
pub fn link(d: &mut Desk, to: &str, id: i64, on: bool) -> Res<String> { railway::change(d, |p, _, _| { let b = railway::board(p); if on { store::link_task(p, &b, to, id) } else { store::unlink_task(p, &b, to, id) } })?; Ok(if on { "Task linked. It was not started." } else { "Link removed. The task is unchanged." }.into()) }
/// Only the task as it was reviewed.
pub fn hand_off(d: &mut Desk, from: &str, to: &str, id: i64, proof: &str) -> Res<String> { railway::change(d, |p, _, _| { let b = railway::board(p); store::create_handoff(p, &b, from, to, id, proof) })?; Ok("Handoff saved. It waits for the other department.".into()) }
pub fn receive(d: &mut Desk, at: &str, id: i64, revision: &str) -> Res<String> { let utc = railway::utc(d); railway::change(d, |p, _, _| { let b = railway::board(p); store::receive_handoff(p, &b, at, id, revision, &utc) })?; Ok("Handoff acknowledged.".into()) }
pub fn withdraw(d: &mut Desk, from: &str, id: i64) -> Res<String> { railway::change(d, |p, _, _| store::withdraw_handoff(p, from, id))?; Ok("Handoff withdrawn.".into()) }

fn name(id: &str) -> &'static str { store::DEPARTMENTS.iter().find(|x| x.0 == id).map_or("No department", |x| x.1) }
#[derive(Default)]
pub struct Afterhours { form: Form, asked: Option<(String, String, i64, store::Reviewed)>, report: Option<String> }
impl Tool for Afterhours {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        quiet(ui, "Puts the crew of the railway and the tasks that came with a Godot profile into departments. It starts no job and changes no permission.");
        let at = self.form.pick(ui, true, "Department", &options(store::DEPARTMENTS), "operations");
        let (odd, crew, was, linked, free, handed) = railway::read(c.desk, |p, _, _| {
            let b = railway::board(p);
            let crew: Vec<(String, String, String)> = store::crew_ids(p, false).into_iter().map(|i| { let a = store::assignment(p, &i); (i.clone(), if i.contains('-') { who(p, &i) } else { i }, a) }).collect();
            let linked = store::tasks(p, &b, &at);
            let free: Vec<_> = b.tasks().into_iter().filter(|t| store::assignment(p, s(t, "crew")) == at && !linked.iter().any(|l| n(l, "id") == n(t, "id"))).collect();
            (store::unreadable(p), crew, store::brief(p, &at), linked, free, store::handoffs(p, &b, &at))
        });
        if odd { ui.label("The saved department ledger uses a format this build cannot read. What could be read is shown and nothing will be saved over it."); }
        let can = can && !odd;
        let here: Vec<&str> = crew.iter().filter(|x| x.2 == at).map(|x| x.1.as_str()).collect();
        heading(ui, name(&at));
        ui.label(if here.is_empty() { "Nobody works here yet.".into() } else { here.join(", ") });
        let words = self.form.area(ui, can, &format!("Brief of {}", name(&at)), store::BRIEF_LIMIT, &was, "What this department is for");
        if button(ui, can && words != was, "Save the brief", "Save the brief") { c.act(|d| brief(d, &at, &words)); }

        heading(ui, "Linked tasks");
        if linked.is_empty() && free.is_empty() { quiet(ui, "No task of that board belongs to somebody here. The tasks of this app are in Command Mode."); }
        for t in &linked { card(ui, |ui| {
            let id = n(t, "id");
            ui.label(format!("#{id} · {} · {} · {}", s(t, "title"), s(t, "crew"), s(t, "state")));
            ui.horizontal_wrapped(|ui| {
                if button(ui, can, "Unlink", &format!("Unlink task {id}")) { c.act(|d| link(d, &at, id, false)); }
                if s(t, "state") == "done" { for (to, label) in store::DEPARTMENTS { if to != at && button(ui, can, &format!("Hand to {label}…"), &format!("Review handing task {id} to {label}")) { match railway::read(c.desk, |p, _, _| { let b = railway::board(p); store::preview_handoff(p, &b, &at, to, id) }) { Ok(r) => self.asked = Some((at.clone(), to.into(), id, r)), Err(e) => *c.say = e.0 } } } }
            });
        }); }
        for t in &free { let id = n(t, "id"); if button(ui, can, &format!("Link #{id} · {}", s(t, "title")), &format!("Link task {id}")) { c.act(|d| link(d, &at, id, true)); } }
        if let Some((from, to, id, r)) = self.asked.take() { card(ui, |ui| {
            ui.label(format!("Hand #{id} · {} from {} to {}. It waits there until it is acknowledged; no work starts.", r.title, name(&from), name(&to)));
            let mut keep = true;
            ui.horizontal_wrapped(|ui| {
                if main_button(ui, can, "Hand it off", "Confirm this handoff") { c.act(|d| hand_off(d, &from, &to, id, &r.proof)); keep = false; }
                if button(ui, true, "Keep it here", "Leave this handoff") { keep = false; }
            });
            if keep { self.asked = Some((from, to, id, r)); }
        }); }
        heading(ui, "Handoffs");
        if handed.is_empty() { quiet(ui, "None to or from this department."); }
        for h in &handed { card(ui, |ui| {
            let id = n(h, "id");
            let waits = s(h, "state") == "pending";
            ui.label(format!("#{id} · {} · {} to {} · {}{}", s(h, "title"), name(s(h, "source")), name(s(h, "destination")), if waits { "waiting for a receipt".into() } else { format!("received {}", at_utc(s(h, "received_utc"))) }, if h["current"] == false { " · the task changed since" } else { "" }));
            if waits && s(h, "destination") == at && button(ui, can && h["current"] == true, "Acknowledge it", &format!("Acknowledge handoff {id}")) { c.act(|d| receive(d, &at, id, s(h, "revision"))); }
            if waits && s(h, "source") == at && button(ui, can, "Withdraw it", &format!("Withdraw handoff {id}")) { c.act(|d| withdraw(d, &at, id)); }
        }); }
        quiet(ui, "Queueing a follow-up, clearing acknowledged handoffs and typed expenses stay in the Godot edition. Work is given out in Command Mode; costs are in the Treasury and the Ledger.");

        heading(ui, "Who works where");
        for (id, label, now) in &crew { if let Some(to) = pick(ui, can, &format!("Department of {label}"), &options(store::DEPARTMENTS), now) { c.act(|d| assign(d, id, &to)); } }

        heading(ui, "Operations report");
        quiet(ui, "Counts that profile measured, side by side. No title, name, prompt or answer is in it. Actual costs are not known here.");
        if button(ui, true, "Make the report", "Make the operations report") { match railway::read(c.desk, |p, _, _| { let b = railway::board(p); store::operations_report(p, &b) }) { Ok(v) => self.report = Some(exact_text::json(&v, "  ")), Err(e) => *c.say = e.0 } }
        if let Some(t) = self.report.take() { exact(ui, &t); if button(ui, true, "Copy it", "Copy the operations report") { match railway::read(c.desk, |p, _, _| { let b = railway::board(p); store::reviewed_report(p, &b, &t) }) { Ok(x) => { ui.ctx().copy_text(x); *c.say = "Operations report copied.".into(); } Err(e) => { *c.say = e.0; return; } } } self.report = Some(t); }
    }
}
