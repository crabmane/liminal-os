//! How the city looks, as plain data: walls, roofs, themes and the words on a door (src/core/city/looks.mjs).
use crate::{data, types::Opens};
use std::sync::OnceLock;

#[derive(Debug)]
pub struct Look { pub wall: [&'static str; 4], pub roof: &'static str, pub windows: bool, pub lit: f64, pub crown: bool, pub canopy: bool, pub vents: bool, pub balcony: bool }
pub fn looks() -> &'static [(&'static str, Look)] {
    static LOOKS: OnceLock<Vec<(&'static str, Look)>> = OnceLock::new();
    LOOKS.get_or_init(|| data::map("looks").iter().map(|(id, l)| (id.as_str(), Look { wall: std::array::from_fn(|i| data::text(&l["wall"][i])), roof: data::text(&l["roof"]), windows: data::yes(&l["windows"]),
        lit: data::real(&l["lit"]), crown: data::yes(&l["crown"]), canopy: data::yes(&l["canopy"]), vents: data::yes(&l["vents"]), balcony: data::yes(&l["balcony"]) })).collect())
}
/// A style's look; one nobody knows is drawn as a plain concrete block.
pub fn look_of(style: &str) -> &'static Look { looks().iter().find(|l| l.0 == style).or_else(|| looks().iter().find(|l| l.0 == "brutalist")).map(|l| &l.1).expect("brutalist has a look") }
/// A colour of the city's palette as "#rrggbb".
pub fn paint(name: &str) -> Option<&'static str> { data::table("palette")[name].as_str() }
/// A city-wide look the owner can choose: a few multipliers over the same city, and the lamps' colour.
#[derive(Debug, PartialEq)]
pub struct Theme { pub id: &'static str, pub name: &'static str, pub about: &'static str, pub wall: [f64; 3], pub air: [f64; 3], pub glow: f64, pub lamp: &'static str }
pub fn themes() -> &'static [Theme] {
    static THEMES: OnceLock<Vec<Theme>> = OnceLock::new();
    THEMES.get_or_init(|| data::map("themes").iter().map(|(id, t)| Theme { id, name: data::text(&t["name"]), about: data::text(&t["about"]), wall: data::reals(&t["wall"]), air: data::reals(&t["air"]), glow: data::real(&t["glow"]), lamp: data::text(&t["lamp"]) }).collect())
}
pub fn theme(id: &str) -> Option<&'static Theme> { themes().iter().find(|t| t.id == id) }
/// "Command Mode", "the Station Finder": what a building opens, in words.
pub fn opens_label(opens: &Opens) -> &str {
    let (table, id) = match opens { Opens::Panel { panel, .. } => ("panels", panel), Opens::Action { action, .. } => ("actions", action) };
    data::table(table)[id.as_str()].as_str().unwrap_or(id)
}
