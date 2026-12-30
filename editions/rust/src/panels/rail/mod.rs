//! The railway and its worlds, which only the Godot 2D edition had: what they keep is one file of the
//! open world (`crate::railway`), and their rules are `liminal_worlds`. One file per world. A change is
//! a plain function over `Desk` that answers the sentence to show; drawing only calls those.
//!
//! Left out here and said on the screens: everything that would send, run or ask a model. The task board
//! of that edition is only read; work is given out in Command Mode, under this app's own approvals.
mod abyssal;
mod afterhours;
mod capture;
mod concourse;
mod crossroads;
mod dead_signal;
mod desk;
mod network;
mod poolnet;
mod rooms;
mod somnia;
#[cfg(test)]
mod tests;
use super::parts::*;
use super::{Ctx, Tool};
use crate::railway;
use eframe::egui::Ui;
use liminal_worlds::multiverse::rider_label;
use liminal_worlds::profile::Profile;

/// The screens: id, name, and the world whose picture goes with it.
pub const PLACES: [(&str, &str, &str); 11] = [
    ("railway", "Railway", ""),
    ("rail-desk", "ETERNAL TRANSIT · Carriage desk", "eternal-transit"),
    ("rail-poolnet", "POOLNET · Focus Sanctuary", "poolnet"),
    ("rail-somnia", "SOMNIA · Field Station", "somnia"),
    ("rail-crossroads", "CROSSROADS · Story Depot", "crossroads"),
    ("rail-dead-signal", "DEAD SIGNAL · Local Review", "dead-signal"),
    ("rail-abyssal", "ABYSSAL · Evidence Archive", "abyssal"),
    ("rail-afterhours", "AFTERHOURS · Operations Floor", "afterhours"),
    ("rail-rooms", "HYPERNET · Community Catalog", ""),
    ("rail-concourse", "Service concourse · Platform 13 approach", ""),
    ("rail-capture", "Count an exported session file", ""),
];
/// A saved time, such as 2027-01-15T08:01:05Z, in words.
fn at_utc(utc: &str) -> String { format!("{} UTC", utc.trim_end_matches('Z').replace('T', " ")) }
pub fn make(id: &str) -> Option<Box<dyn Tool>> {
    Some(match id {
        "railway" => Box::<network::Network>::default(),
        "rail-desk" => Box::<desk::Carriage>::default(),
        "rail-poolnet" => Box::<poolnet::Poolnet>::default(),
        "rail-somnia" => Box::<somnia::Somnia>::default(),
        "rail-crossroads" => Box::<crossroads::Crossroads>::default(),
        "rail-dead-signal" => Box::<dead_signal::DeadSignal>::default(),
        "rail-abyssal" => Box::<abyssal::Abyssal>::default(),
        "rail-afterhours" => Box::<afterhours::Afterhours>::default(),
        "rail-rooms" => Box::<rooms::Rooms>::default(),
        "rail-concourse" => Box::<concourse::Concourse>::default(),
        "rail-capture" => Box::<capture::Capture>::default(),
        _ => return None,
    })
}
pub fn known(id: &str) -> Option<&'static str> { PLACES.iter().find(|p| p.0 == id).map(|p| p.1) }

/// The way back to the railway, and why nothing here can be saved, if so. Answers whether it can.
fn begin(ui: &mut Ui, c: &mut Ctx<'_>) -> bool {
    c.door(ui, "Back to the railway", "railway");
    can(ui, c)
}
fn can(ui: &mut Ui, c: &mut Ctx<'_>) -> bool {
    let why = railway::trouble(c.desk);
    if let Some(w) = &why { ui.label(w); }
    c.can() && why.is_none()
}
/// What an ID of the crew is called.
fn who(p: &Profile, id: &str) -> String { rider_label(p, id) }
