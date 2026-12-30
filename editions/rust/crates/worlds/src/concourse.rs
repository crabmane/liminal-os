//! concourse.gd: Platform 13 · Service Concourse, a proposed place to walk and not canon. Three zones on
//! a one metre grid above a railway void that cannot be entered. Walking and reading save nothing, start
//! no case, give no ticket and need no train. The drawing and the words hung in it are left out.
use crate::{atlas::Atlas, gd, gd::text};
use liminal_base::Value;
use std::collections::{HashMap, VecDeque};

pub const ENTRY: &str = "Service concourse · Platform 13 approach (optional)";
pub const NOTE: &str = "A proposed environment, not shipped canon: a service approach behind the Hypernet hub. It is optional. It starts no case, gives no ticket, needs no train, unlocks nothing and saves nothing. The story The missing Platform 13 still starts only at the ticket booth in 12 Hypernet, in the Electron edition's Casebook.";
pub const HELP: &str = "Walk with the arrow keys or the pointer. Enter, or the pointer on a sign, reads it. Escape goes back to the mall.";
/// The brief's fourteen pieces and the doorway back to the mall.
pub const KIT: [&str; 15] = ["dw_floor_2m", "dw_wall_concrete_2m", "dw_wall_tile_2m", "dw_ceiling_2m", "dw_column_01", "dw_fluorescent_01", "dw_directory_01", "dw_sign_service_01", "dw_shutter_01", "dw_railing_2m", "dw_bench_01", "dw_tactile_2m", "dw_rail_segment_2m", "dw_utility_box_01", "dw_doorway_01"];

pub type Cell = (i64, i64);
pub struct Concourse { pub data: Value, pub tile: Cell }
impl Default for Concourse { fn default() -> Self { Self::new() } }
pub fn cell(at: &Value) -> Cell { (gd::int(&at[0]), gd::int(&at[1])) }
/// Left, top, width and height.
pub fn area(rect: &Value) -> [i64; 4] { [0, 1, 2, 3].map(|i| gd::int(&rect[i])) }

impl Concourse {
    /// At the entry, as each time the concourse is opened.
    pub fn new() -> Self {
        let data = gd::parse(include_str!("data/concourse.json")).expect("the bundled concourse");
        Self { tile: cell(&data["entry"]), data }
    }
    fn signs(&self) -> impl Iterator<Item = (&str, Cell)> { gd::map(&self.data["interactions"]).iter().map(|(id, s)| (id.as_str(), cell(&s["stand"]))) }
    /// The zone a cell is in: nothing for walls, the void and everything outside.
    pub fn zone_at(&self, (x, y): Cell) -> Option<&Value> {
        self.data["zones"].as_array()?.iter().find(|z| { let [l, t, w, h] = area(&z["rect"]); (l..l + w).contains(&x) && (t..t + h).contains(&y) })
    }
    pub fn open(&self, at: Cell) -> bool { self.zone_at(at).is_some() }
    /// Where a sign is read from.
    pub fn stand(&self, id: &str) -> Option<Cell> { self.signs().find(|(i, _)| *i == id).map(|(_, c)| c) }
    /// The sign that can be read from a cell: one read from there or from a cell beside it.
    pub fn in_reach(&self, (x, y): Cell) -> &str { self.signs().find(|(_, (a, b))| (a - x).abs().max((b - y).abs()) <= 1).map_or("", |(id, _)| id) }
    /// The sign with the shortest way to it, walls left out of account; the first of several.
    pub fn nearest(&self, (x, y): Cell) -> &str { self.signs().min_by_key(|(_, (a, b))| (a - x).abs() + (b - y).abs()).map_or("", |(id, _)| id) }
    /// What a sign says. The directory lists the atlas's own districts.
    pub fn read(&self, id: &str, atlas: &Atlas) -> Vec<String> {
        match id {
            "directory" => {
                let rows: Vec<String> = atlas.data["districts"].as_array().into_iter().flatten().map(|d| format!("{}  {}", text(d, "n"), text(d, "name"))).collect();
                vec!["Directory · districts 01 to 12".into(), rows.join("\n"), "The list ends at 12.".into()]
            }
            "sign" => vec!["Maintenance sign".into(), text(&self.data["interactions"]["sign"], "label").into(), "The arrow points along the service bend to the platform overlook. The shutter at the far end is closed, and nothing here opens it.".into()],
            _ => vec![],
        }
    }
    /// The steps from where the walker stands, without that cell. Nothing for a closed cell.
    pub fn path(&self, goal: Cell) -> Vec<Cell> {
        if !self.open(goal) { return vec![]; }
        let mut queue = VecDeque::from([self.tile]);
        let mut previous = HashMap::from([(self.tile, self.tile)]);
        while let Some(at) = queue.pop_front() {
            if at == goal {
                let mut steps = vec![];
                let mut at = at;
                while at != self.tile { steps.push(at); at = previous[&at]; }
                steps.reverse();
                return steps;
            }
            for (dx, dy) in [(-1, 0), (1, 0), (0, -1), (0, 1)] {
                let next = (at.0 + dx, at.1 + dy);
                if self.open(next) && !previous.contains_key(&next) { previous.insert(next, at); queue.push_back(next); }
            }
        }
        vec![]
    }
}
