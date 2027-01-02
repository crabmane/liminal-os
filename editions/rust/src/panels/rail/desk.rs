//! The carriage desk of ETERNAL TRANSIT (rail_desk.gd): a cabin, a page of words and one pinned task for
//! each traveler. It starts and moves no task; the tasks are those that came with a Godot profile.
use super::*;
use crate::session::Desk;
use liminal_base::Res;
use liminal_worlds::{multiverse, rail_desk};

pub fn save(d: &mut Desk, who: &str, mode: &str, notes: &str, task: i64, revision: &str) -> Res<String> {
    railway::change(d, |p, m, _| { let b = railway::board(p); rail_desk::save(p, m, &b, who, mode, notes, task, revision) })?;
    Ok("Carriage desk saved locally.".into())
}
#[derive(Default)]
pub struct Carriage { form: Form, rider: String, revision: String }
impl Tool for Carriage {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = begin(ui, c);
        quiet(ui, "A private notebook and a link to a task. You can finish saving after the train arrives. This desk never starts or moves a task.");
        let riders = railway::read(c.desk, |p, _, _| multiverse::rider_ids(p).iter().map(|i| (i.clone(), who(p, i))).collect::<Vec<_>>());
        let id = pick(ui, true, "Whose desk", &riders, if self.rider.is_empty() { "you" } else { &self.rider }).unwrap_or(if self.rider.is_empty() { "you".into() } else { self.rider.clone() });
        if id != self.rider { self.form.clear(); self.revision.clear(); self.rider = id.clone(); }
        let Some((now, tasks, odd)) = railway::read(c.desk, |p, _, _| {
            let b = railway::board(p);
            let mut tasks = vec![("0".to_owned(), "No pinned task".to_owned())];
            tasks.extend(b.tasks().iter().filter_map(|t| rail_desk::task_for(p, &b, &id, n(t, "id"))).map(|t| (n(&t, "id").to_string(), format!("#{} · {} · {}", n(&t, "id"), s(&t, "title"), s(&t, "state")))));
            Some((rail_desk::desk(p, &id)?, tasks, rail_desk::unreadable(p, &id)))
        }) else { return };
        if self.revision.is_empty() { self.revision = now.revision.clone(); }
        if odd { ui.label("This saved carriage desk uses a format this build cannot read. What could be read is shown and nothing will be saved over it."); }
        let mode = self.form.pick(ui, can, "Cabin", &options(rail_desk::MODES.map(|m| (m, m))), &now.mode);
        let notes = self.form.area(ui, can, "Notebook, up to 1,200 bytes", rail_desk::LIMIT, &now.notes, "Kept in this world");
        let mut task = now.task;
        if mode != rail_desk::MODES[2] {
            task = self.form.pick(ui, can, "Pinned task", &tasks, &now.task.to_string()).parse().unwrap_or(0);
            if tasks.len() == 1 { quiet(ui, "Only tasks that came with a Godot profile can be pinned. The tasks of this app are in Command Mode."); }
        }
        if main_button(ui, can && !odd, "Save the desk", "Save carriage desk") && c.act(|d| save(d, &id, &mode, &notes, task, &self.revision)) { self.form.clear(); self.revision.clear(); }
        if self.revision != now.revision && !self.revision.is_empty() { ui.label("This desk changed since you began typing, so saving is refused."); if button(ui, true, "Show the current one", "Show the current carriage desk") { self.form.clear(); self.revision.clear(); } }
    }
}
