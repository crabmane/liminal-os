//! The page about your room: what it is, and the way in (src/ui/home/panel.mjs).
use super::parts::*;
use super::{Ctx, Tool};
use eframe::egui::Ui;
use liminal_base::Value;

#[derive(Default)]
pub struct Page { kept: Kept<Value> }
impl Tool for Page {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        ui.label("A room of your own, in 2D or in 3D. Furnish it as you like, paint its walls, hang your own pictures, and sit down at the PC to chat with your AI agents. Nothing in the room starts work by itself.");
        c.door(ui, "Go to your room", "go:room");
        c.door(ui, "Straight to the PC", "go:pc");
        match self.kept.get(c.desk.stamp, || c.desk.stores().home.state()) {
            Ok(v) => {
                let (room, many) = (&v["room"], |k: &str, one: &str| { let n = list(v, k).len() as i64; plural(n, one, &format!("{one}s")) });
                quiet(ui, format!("{}: {} by {} m, {}, {} and {} of yours. It belongs to this world and is in its folder.", s(room, "name"), room["size"]["w"], room["size"]["d"], plural(list(room, "things").len() as i64, "thing", "things"), many("pictures", "picture"), many("notes", "note")));
            }
            Err(e) => { ui.label(&e.0); }
        }
    }
}
