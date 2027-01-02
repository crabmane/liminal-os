//! The tools of the desk, one file each. To add one: write its file with a type that has `Tool`, and
//! add its id from `liminal_city::PANELS` to `make`. Nothing else in the window has to change.
//!
//! What a tool does to records is a plain function over `Desk`, which answers the sentence to show or
//! refuses with one. Drawing only calls those, so everything can be tested without a window.
mod academy;
mod approvals;
mod automation;
mod campaigns;
mod case;
mod chat;
mod city;
mod city_build;
mod colony;
mod command;
mod comms;
mod crew;
mod crm;
mod desktop;
mod ecosystem;
mod events;
mod expansion;
mod graph;
mod home;
mod hq;
mod hr;
mod intake;
mod lab;
mod layout;
mod ledger;
mod library;
mod maintenance;
mod market;
mod memory;
mod models;
mod office;
mod parts;
mod performance;
mod planning;
pub(crate) mod rail;
mod relay;
mod research;
mod rooms;
mod scout;
mod sealed;
mod security;
mod server;
mod settings;
mod shared;
mod sovereign;
mod sites;
mod staff;
mod station;
mod studio;
#[cfg(test)]
mod sovereign_tests;
#[cfg(test)]
mod office_tests;
#[cfg(test)]
mod studio_tests;
#[cfg(test)]
mod store_tests;
#[cfg(test)]
mod works_tests;
#[cfg(test)]
pub(crate) mod tests;
mod timemachine;
mod treasury;
mod weather;
mod workflow;
mod worlds;
use crate::theme::shade as ink;
use crate::session::{Desk, LOOK_ONLY};
use eframe::egui::{self, RichText, Ui};
use liminal_base::{Res, Value};
use liminal_city::PANELS;
use liminal_station::geo;
use std::collections::HashMap;

/// What a tool may use while it draws.
pub struct Ctx<'a> { pub desk: &'a mut Desk, /** The line shown above the desk: what was just done, or why not. */ pub say: &'a mut String, /** Set to open another tool. */ pub open: &'a mut Option<String>, /** What one tool leaves for another to begin with, by its id. */ pub hand: &'a mut HashMap<String, Value> }
impl Ctx<'_> {
    /// Does one thing and says how it went. True when it was done.
    pub fn act(&mut self, work: impl FnOnce(&mut Desk) -> Res<String>) -> bool {
        let done = self.desk.may().and_then(|()| work(self.desk));
        self.desk.touched();
        let ok = done.is_ok();
        *self.say = done.unwrap_or_else(|e| e.0);
        ok
    }
    /// Whether controls that change something can be pressed.
    pub fn can(&self) -> bool { !self.desk.look }
    /// A button that opens another tool.
    pub fn door(&mut self, ui: &mut Ui, label: &str, id: &str) { if ui.button(label).clicked() { *self.open = Some(id.into()); } }
}
impl Ctx<'_> {
    /// Opens another tool with something to begin with.
    pub fn send(&mut self, id: &str, what: Value) { self.hand.insert(id.into(), what); *self.open = Some(id.into()); }
}
pub trait Tool {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>);
    /// Another tool, or none, is on the screen now: what may be shown only once is forgotten here.
    fn left(&mut self) {}
}

fn make(id: &str) -> Option<Box<dyn Tool>> {
    Some(match id {
        "command" => Box::<command::Command>::default(),
        "city" => Box::<city::Hall>::default(),
        "approvals" => Box::<approvals::Approvals>::default(),
        // Native-only, like the railway places: not in the generated PANELS contract,
        // which mirrors the desktop edition, so it is reached by a door, not a building.
        "sovereign" => Box::<sovereign::Sovereign>::default(),
        "automation" => Box::<automation::Automation>::default(),
        "workflows" => Box::<workflow::Workflow>::default(),
        "graphs" => Box::<graph::Graph>::default(),
        "lab" => Box::<lab::Lab>::default(),
        "security" => Box::<security::Security>::default(),
        "timemachine" => Box::<timemachine::Machine>::default(),
        "maintenance" => Box::<maintenance::Maintenance>::default(),
        "staff" => Box::<staff::Staff>::default(),
        "colony" => Box::<colony::ColonyDesk>::default(),
        "worlds" => Box::<worlds::Worlds>::default(),
        "layout" => Box::<layout::Studio>::default(),
        "home" => Box::<home::Page>::default(),
        "settings" => Box::<settings::Comfort>::default(),
        "hq" => Box::<hq::Hq>::default(),
        "hr" => Box::<hr::Hr>::default(),
        "planning" => Box::<planning::Planning>::default(),
        "treasury" => Box::<treasury::Treasury>::default(),
        "ledger" => Box::<ledger::Ledger>::default(),
        "crm" => Box::<crm::Crm>::default(),
        "campaigns" => Box::<campaigns::Campaigns>::default(),
        "web" => Box::<sites::Sites>::default(),
        "studio" => Box::<studio::Studio>::default(),
        "comms" => Box::<comms::Comms>::default(),
        "research" => Box::<research::Lab>::default(),
        "chat" => Box::<chat::Chat>::default(),
        "scout" => Box::<scout::Scout>::default(),
        "library" => Box::<library::Library>::default(),
        "memory" => Box::<memory::Memory>::default(),
        "academy" => Box::<academy::Academy>::default(),
        "office" => Box::<office::Office>::default(),
        "models" => Box::<models::Models>::default(),
        "crew" => Box::<crew::Crew>::default(),
        "market" => Box::<market::Market>::default(),
        "server" => Box::<server::Server>::default(),
        "relay" => Box::<relay::Relay>::default(),
        "station" => Box::<station::Station>::default(),
        "case" => Box::<case::Case>::default(),
        "ecosystem" => Box::<ecosystem::Ecosystem>::default(),
        "expansion" => Box::<expansion::Expansion>::default(),
        "desktop" => Box::<desktop::Launcher>::default(),
        "atrium" => Box::new(rooms::Room::Atrium),
        "shop" => Box::new(rooms::Room::Shop),
        "arcade" => Box::new(rooms::Room::Arcade),
        "outbox" => Box::new(rooms::Room::outbox()),
        _ => return rail::make(id),
    })
}
/// A tool of the directory, or a room of the mall with something to do in it.
pub fn known(id: &str) -> Option<&'static str> { PANELS.iter().find(|p| p.0 == id).map(|p| p.2).or_else(|| geo::room(id).filter(|_| has(id)).map(|r| r.label)).or_else(|| if id == "sovereign" { Some("Sovereign District") } else { rail::known(id) }) }
/// Whether a tool really works here.
pub fn has(id: &str) -> bool { make(id).is_some() }

/// The tools that were opened, with what was typed in them.
#[derive(Default)]
pub struct Panels { /** The world the tools below were opened in. */ world: String, made: HashMap<String, Box<dyn Tool>>, /** The tool on the screen. */ on: Option<String>, hand: HashMap<String, Value> }
impl Panels {
    /// Draws one tool. Without a desk, `why` says what keeps it closed. Answers false to go back.
    pub fn show(&mut self, ui: &mut Ui, id: &str, desk: Option<&mut Desk>, why: &str, say: &mut String, open: &mut Option<String>) -> bool {
        let mut stay = true;
        if self.on.as_deref() != Some(id) { self.leave(); self.on = Some(id.into()); }
        parts::title(ui, known(id).unwrap_or(id));
        if ui.button("Back to the desk").clicked() { stay = false; }
        ui.add_space(4.0);
        // What was typed or opened in one world, a passphrase or a code above all, is not carried into another.
        if let Some(d) = &desk { if d.world() != self.world { self.clear(); self.world = d.world().into(); } }
        if !self.made.contains_key(id) { if let Some(t) = make(id) { self.made.insert(id.into(), t); } }
        match (self.made.get_mut(id), desk) {
            (None, _) => { ui.label("This tool has not been moved into the native edition yet. It still works in the desktop edition."); }
            (_, None) => { ui.label(why); }
            (Some(t), Some(desk)) => {
                if desk.look { ui.label(RichText::new(LOOK_ONLY).color(ink(0xffd69f))); }
                ui.spacing_mut().item_spacing.y = 5.0;
                t.draw(ui, &mut Ctx { desk, say, open, hand: &mut self.hand });
            }
        }
        if !stay { self.leave(); }
        stay
    }
    /// Something one tool should know when it draws, for as long as it is so.
    pub fn tell(&mut self, id: &str, what: Value) { self.hand.insert(id.into(), what); }
    /// No tool is on the screen any more.
    pub fn leave(&mut self) { if let Some(t) = self.on.take().and_then(|id| self.made.get_mut(&id)) { t.left(); } }
    /// Another profile or world was opened: nothing typed or chosen before belongs to it.
    pub fn clear(&mut self) { self.made.clear(); self.hand.clear(); self.on = None; }
}
#[cfg(test)]
pub use automation::station_state;
pub use crew::{off_duty, off_duty_place};
pub use chat::REPLY as CHAT_REPLY;
pub use city_build::Here;
pub use shared::whole as typed_file;
pub use shared::save as save_new;
pub use station::seal_reading;
pub use settings::{calm, hold, light, sun};
/// The choices of Comfort and display that this window follows.
pub fn apply_display(ctx: &egui::Context, prefs: &liminal_base::Value) { settings::apply(ctx, prefs); }
