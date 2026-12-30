//! Geometry and walking rules (src/ui/expedition.mjs, world.mjs and the floor plan of map.mjs):
//! the hand-built atrium, and seeded wings tiled around it.
use crate::hood;
use liminal_base::js;
use std::cell::RefCell;
use std::collections::{HashMap, VecDeque};
use std::rc::Rc;

pub type Tile = (i32, i32);
pub const SIZE: i32 = 7;
pub const ATRIUM: i32 = 12;
pub const MAX_WING: i32 = 4096;
/// World tile of wing (0,0), local tile (0,0).
pub const ORIGIN: Tile = (12, 5);
pub const VIEW: (f64, f64) = (720.0, 460.0);
pub const NOOK: Tile = (3, 2);
pub const HOME: (f64, f64) = (39.0 / 7.0, 39.0 / 7.0);
pub const ZOOM: (f64, f64) = (0.6, 2.25);
const FOOT: (i32, i32, i32) = (4, 4, 2);
pub const FOOTPRINT: Tile = (FOOT.0, FOOT.1);
pub const FOOTPRINT_SIDE: i32 = FOOT.2;

pub fn iso(x: f64, y: f64, z: f64) -> (f64, f64) { (360.0 + 28.0 * (x - y), 74.0 + 14.0 * (x + y) - z) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Theme { pub id: &'static str, pub name: &'static str, pub a: u32, pub b: u32, pub wall: u32, pub lamp: u32 }
const fn t(id: &'static str, name: &'static str, a: u32, b: u32, wall: u32, lamp: u32) -> Theme { Theme { id, name, a, b, wall, lamp } }
pub const DISTRICTS: [Theme; 10] = [
    t("corridor", "Commercial Corridor", 0xad849a, 0x876583, 0x593e67, 0xffbcd4), t("tower", "Office Tower", 0x8394b4, 0x636786, 0x3c426f, 0xacd5f9),
    t("subway", "Subway Station", 0x8a8f8a, 0x6e746f, 0x3e4a48, 0xffe08a), t("servers", "Server Annex", 0x5f7a8f, 0x4d6578, 0x24364a, 0x7cf3ff),
    t("pool", "Swimming Pool", 0x7bb2b8, 0x5f98a3, 0x2f5866, 0xc8fbff), t("glasshouse", "Glasshouse Wing", 0x799c87, 0x587b70, 0x344f58, 0xc1f6c2),
    t("store", "Abandoned Department Store", 0x9a8a7a, 0x7e6f63, 0x4a3c3a, 0xf2c6a0), t("apartments", "Apartments", 0xb58e83, 0x916c78, 0x553651, 0xffd49d),
    t("plaza", "Plaza", 0xa3a07e, 0x878463, 0x4f4c3a, 0xfff1b8), t("brutalist", "Brutalist Research Facility", 0x8e8e94, 0x74747b, 0x3a3a42, 0xd6e0ff),
];
pub const HIDDEN: Theme = t("hidden", "Hidden Zone", 0x4e4a6e, 0x3e3a5c, 0x1d1b33, 0xff9df2);

#[derive(Clone, Debug)]
pub struct Wing { pub cx: i32, pub cy: i32, pub grid: [[bool; SIZE as usize]; SIZE as usize], pub theme: Theme, pub hub: bool, pub hood: bool }
impl Wing {
    pub fn open(&self, x: i32, y: i32) -> bool { self.grid[y as usize][x as usize] }
    /// A tile exists where it can be walked, and everywhere inside the rim.
    pub fn floored(&self, x: i32, y: i32) -> bool {
        (0..SIZE).contains(&x) && (0..SIZE).contains(&y) && (self.open(x, y) || (x > 0 && y > 0 && x < SIZE - 1 && y < SIZE - 1))
    }
}
fn sample(n: u32) -> u32 {
    let n = (n ^ (n >> 16)).wrapping_mul(0x7feb352d);
    let n = (n ^ (n >> 15)).wrapping_mul(0x846ca68b);
    n ^ (n >> 16)
}
/// The wing at (cx, cy): the same tiles and theme for the same seed and world, every time.
pub fn create_wing(seed: &str, cx: i32, cy: i32, world_id: &str) -> Wing {
    let key = js::stringify(&serde_json::json!([js::head(world_id, 80), js::head(seed, 80), cx, cy]));
    let mut buf = [0u16; 2];
    let world = key.chars().fold(0x811c9dc5u32, |n, c| (n ^ u32::from(c.encode_utf16(&mut buf)[0])).wrapping_mul(0x01000193));
    let intended = |x: i32, y: i32| x == 3 || y == 3
        || (x > 0 && x < SIZE - 1 && y > 0 && y < SIZE - 1 && sample(world.wrapping_add(((x + y * SIZE) as u32).wrapping_mul(0x9e3779b1))) % 10 > 2);
    let mut grid = [[false; SIZE as usize]; SIZE as usize];
    grid[3][3] = true;
    let mut q = VecDeque::from([(3, 3)]);
    while let Some((x, y)) = q.pop_front() {
        for (a, b) in [(x, y - 1), (x + 1, y), (x, y + 1), (x - 1, y)] {
            if (0..SIZE).contains(&a) && (0..SIZE).contains(&b) && !grid[b as usize][a as usize] && intended(a, b) { grid[b as usize][a as usize] = true; q.push_back((a, b)); }
        }
    }
    let pick = sample(world ^ 0x5bd1e995);
    let far = cx.abs().max(cy.abs()) >= 5;
    let theme = if far && pick % 31 == 0 { HIDDEN } else { DISTRICTS[pick as usize % DISTRICTS.len()] };
    Wing { cx, cy, grid, theme, hub: cx == 0 && cy == 0, hood: false }
}

pub struct Room { pub id: &'static str, pub label: &'static str, pub code: &'static str, pub at: Tile, pub tag: Tile, pub offset: (f64, f64), pub color: u32 }
const fn r(id: &'static str, label: &'static str, code: &'static str, at: Tile, tag: Tile, offset: (f64, f64), color: u32) -> Room { Room { id, label, code, at, tag, offset, color } }
pub const ROOMS: [Room; 9] = [
    r("atrium", "Atrium", "01", (5, 8), (4, 10), (0.0, 0.0), 0xffd69f), r("shop", "Storefront", "02", (3, 4), (1, 4), (0.0, 0.0), 0xfd9cdc),
    r("arcade", "Arcade QA", "03", (8, 4), (9, 2), (0.0, 0.0), 0xd8b4ff), r("outbox", "Customer Service", "04", (8, 8), (10, 8), (0.0, 0.0), 0xb6deff),
    r("garden", "Greenhouse", "05", (1, 6), (1, 7), (0.0, 0.0), 0xbaf4d1), r("archive", "Archive", "06", (5, 2), (5, 1), (0.0, 0.0), 0xffc996),
    r("transit", "Transit", "07", (11, 3), (11, 4), (0.0, 0.0), 0xa9e9f9), r("residence", "Residences", "08", (8, 11), (6, 11), (0.0, 0.0), 0xffb4be),
    r("passage", "Passage Gate", "09", (11, 8), (11, 9), (84.0, 16.0), 0xffcf8d),
];
pub fn room(id: &str) -> Option<&'static Room> { ROOMS.iter().find(|r| r.id == id) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { Wall, Shelf, Monitor, Plant, Pool, Blossom, Lift, Escalator, Archive, Gate, Crate }
#[derive(Clone, Copy, Debug)]
pub struct Fixture { pub x: i32, pub y: i32, pub h: f64, pub color: u32, pub kind: Kind }
pub const FIXTURES: &[(i32, i32, i32, u32, Kind)] = &{
    use Kind::*;
    [(1,1,35,0x53756d,Wall),(1,2,35,0x53756d,Wall),(1,3,35,0x53756d,Wall),(2,1,35,0x53756d,Wall),(3,1,35,0x53756d,Wall),(4,1,35,0x53756d,Wall),
     (2,2,18,0x7ca595,Shelf),(2,3,20,0x8bb6a8,Monitor),(4,2,17,0x7ca595,Shelf),
     (7,1,35,0x445067,Wall),(8,1,35,0x445067,Wall),(9,1,35,0x445067,Wall),(10,1,35,0x445067,Wall),
     (9,2,26,0x5771ac,Monitor),(10,2,26,0x4f697d,Monitor),(10,3,26,0x5771ac,Monitor),
     (9,7,24,0x987650,Monitor),(10,7,24,0x967755,Shelf),(10,8,22,0x967755,Shelf),
     (1,8,18,0x62806a,Plant),(1,9,15,0x638778,Plant),(2,10,15,0x638778,Plant),(10,10,17,0x638778,Plant),
     (5,6,10,0x639e99,Pool),(6,6,10,0x639e99,Pool),(5,7,10,0x639e99,Pool),(6,7,10,0x639e99,Pool),
     (4,6,20,0x5a719a,Blossom),(7,7,20,0x5a719a,Blossom),(11,5,58,0x769cc5,Lift),(3,8,14,0x796d9c,Escalator),(3,9,14,0x796d9c,Escalator),
     (2,6,10,0x9b805f,Shelf),(3,6,10,0x9b805f,Shelf),(8,10,12,0x9b805f,Shelf),
     (0,6,13,0x6a9888,Plant),(0,7,15,0x527577,Plant),
     (5,0,23,0x495461,Archive),(6,0,25,0x5b5d76,Archive),(6,1,22,0x495264,Archive),
     (11,2,42,0x738eb3,Gate),(11,6,20,0x606585,Monitor)]
};
/// The four places in the Residences that Housing furnishes.
pub const HOUSING_SLOTS: [(&str, Tile); 4] = [("a", (7, 10)), ("b", (9, 10)), ("c", (10, 11)), ("d", (11, 10))];
/// Whether an atrium tile can be walked.
pub fn accessible(x: i32, y: i32) -> bool {
    in_atrium(x, y) && !FIXTURES.iter().any(|f| (f.0, f.1) == (x, y)) && !HOUSING_SLOTS.iter().any(|(_, at)| *at == (x, y))
}
pub fn in_atrium(x: i32, y: i32) -> bool { (0..ATRIUM).contains(&x) && (0..ATRIUM).contains(&y) }
/// Wings never reach north-west of the atrium's far corner: the dome is drawn there.
pub fn wing_exists(cx: i32, cy: i32) -> bool { cx.abs() <= MAX_WING && cy.abs() <= MAX_WING && (cx >= 0 || cy >= 1) }
pub fn in_footprint(x: i32, y: i32) -> bool { x >= FOOT.0 && y >= FOOT.1 && x < FOOT.0 + FOOT.2 && y < FOOT.1 + FOOT.2 }
pub fn tile_of(cx: i32, cy: i32, x: i32, y: i32) -> Tile { (ORIGIN.0 + cx * SIZE + x, ORIGIN.1 + cy * SIZE + y) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Place { pub cx: i32, pub cy: i32, pub x: i32, pub y: i32, pub hub: bool, pub hood: bool }
pub fn locate(x: i32, y: i32) -> Option<Place> {
    if x < ATRIUM && y < ATRIUM { return None; }
    let (dx, dy) = (x.checked_sub(ORIGIN.0)?, y.checked_sub(ORIGIN.1)?);
    let (cx, cy) = (dx.div_euclid(SIZE), dy.div_euclid(SIZE));
    wing_exists(cx, cy).then(|| Place { cx, cy, x: dx.rem_euclid(SIZE), y: dy.rem_euclid(SIZE), hub: cx == 0 && cy == 0, hood: hood::in_hood(cx, cy) })
}

/// One walking surface: the atrium, the Crew Neighborhood and every seeded wing.
pub struct OpenWorld { pub seed: String, pub world_id: String, wings: RefCell<HashMap<Tile, Rc<Wing>>>, pub built: std::collections::HashSet<Tile> }
impl OpenWorld {
    pub fn new(seed: &str, world_id: &str) -> Self { Self { seed: seed.into(), world_id: world_id.into(), wings: RefCell::default(), built: Default::default() } }
    pub fn wing(&self, cx: i32, cy: i32) -> Rc<Wing> {
        let mut all = self.wings.borrow_mut();
        if all.len() >= 1024 { all.clear(); }
        all.entry((cx, cy)).or_insert_with(|| Rc::new(if hood::in_hood(cx, cy) { hood::wing(cx, cy) } else { create_wing(&self.seed, cx, cy, &self.world_id) })).clone()
    }
    pub fn walkable(&self, x: i32, y: i32) -> bool {
        if in_atrium(x, y) { return accessible(x, y); }
        let Some(at) = locate(x, y) else { return false };
        if !at.hub && !at.hood && in_footprint(at.x, at.y) && self.built.contains(&(at.cx, at.cy)) { return false; }
        self.wing(at.cx, at.cy).open(at.x, at.y)
    }
    /// The shortest four-way route: the steps after `from`, or nothing when there is none. The
    /// search stays inside a box round both ends, so one click never searches the whole station.
    pub fn path(&self, from: Tile, to: Tile) -> Vec<Tile> {
        let reach = 2 * SIZE;
        if !self.walkable(from.0, from.1) || !self.walkable(to.0, to.1) { return Vec::new(); }
        let (x0, y0) = (from.0.min(to.0) - reach, from.1.min(to.1) - reach);
        let (w, h) = (i64::from(from.0.abs_diff(to.0)) + i64::from(2 * reach) + 1, i64::from(from.1.abs_diff(to.1)) + i64::from(2 * reach) + 1);
        if w * h > 40_000 { return Vec::new(); }
        let mut came: HashMap<Tile, Tile> = HashMap::from([(from, from)]);
        let mut q = VecDeque::from([from]);
        while let Some(here) = q.pop_front() {
            if here == to {
                let (mut trail, mut at) = (Vec::new(), here);
                while at != from { trail.push(at); at = came[&at]; }
                trail.reverse();
                return trail;
            }
            let (x, y) = here;
            for next in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)] {
                let inside = next.0 >= x0 && next.1 >= y0 && i64::from(next.0 - x0) < w && i64::from(next.1 - y0) < h;
                if !inside || came.contains_key(&next) || !self.walkable(next.0, next.1) { continue; }
                came.insert(next, here);
                q.push_back(next);
            }
        }
        Vec::new()
    }
}

pub fn clamp_zoom(z: f64) -> f64 { (if z.is_finite() { z } else { 1.0 }).clamp(ZOOM.0, ZOOM.1) }
pub fn clamp_focus((x, y): (f64, f64)) -> (f64, f64) {
    let reach = f64::from(ORIGIN.0 + (MAX_WING + 1) * SIZE);
    let c = |v: f64| if v.is_nan() { 0.0 } else { v.clamp(-reach, reach) };
    (c(x), c(y))
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame { pub left: f64, pub top: f64, pub width: f64, pub height: f64 }
/// The overseer camera: a focus tile at the middle of the 720 by 460 frame, a zoom, and how many
/// frame pixels a larger window adds on each side.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Camera { pub focus: (f64, f64), pub zoom: f64, pub pad: (f64, f64) }
impl Default for Camera { fn default() -> Self { Self { focus: HOME, zoom: 1.0, pad: (0.0, 0.0) } } }
impl Camera {
    /// The world-pixel rectangle it shows.
    pub fn frame(&self) -> Frame {
        let z = clamp_zoom(self.zoom);
        let (a, b) = iso(self.focus.0, self.focus.1, 0.0);
        let (width, height) = ((VIEW.0 + 2.0 * self.pad.0) / z, (VIEW.1 + 2.0 * self.pad.1) / z);
        Frame { left: a - width / 2.0, top: b - height / 2.0, width, height }
    }
    /// Moves the picture by (dx, dy) frame pixels.
    pub fn pan(&mut self, dx: f64, dy: f64) {
        let z = clamp_zoom(self.zoom);
        let (d, s) = (-dx / z / 28.0, -dy / z / 14.0);
        self.focus = clamp_focus((self.focus.0 + (s + d) / 2.0, self.focus.1 + (s - d) / 2.0));
    }
    /// The tile under a point of the 720 by 460 frame.
    pub fn tile_at(&self, px: f64, py: f64) -> Tile {
        let z = clamp_zoom(self.zoom);
        let (a, b) = iso(self.focus.0, self.focus.1, 0.0);
        let (d, s) = ((a + (px - VIEW.0 / 2.0) / z - 360.0) / 28.0, (b + (py - VIEW.1 / 2.0) / z - 74.0) / 14.0);
        (((s + d) / 2.0).floor() as i32, ((s - d) / 2.0).floor() as i32)
    }
}
/// Wings whose diamond touches the frame grown by `margin` pixels, back to front.
pub fn wings_in_view(f: Frame, margin: f64) -> Vec<Tile> {
    let (left, right, top, bottom) = (f.left - margin, f.left + f.width + margin, f.top - margin, f.top + f.height + margin);
    let tile = |sx: f64, sy: f64| { let (d, s) = ((sx - 360.0) / 28.0, (sy - 74.0) / 14.0); ((s + d) / 2.0, (s - d) / 2.0) };
    let corners = [tile(left, top), tile(right, top), tile(left, bottom), tile(right, bottom)];
    let size = f64::from(SIZE);
    let span = |v: [f64; 4], o: i32| { let c = v.map(|v| ((v - f64::from(o)) / size).floor() as i32); (c.into_iter().min().unwrap_or(0), c.into_iter().max().unwrap_or(0)) };
    let (cols, rows) = (span(corners.map(|c| c.0), ORIGIN.0), span(corners.map(|c| c.1), ORIGIN.1));
    let mut found = Vec::new();
    for cy in rows.0..=rows.1 { for cx in cols.0..=cols.1 {
        if !wing_exists(cx, cy) { continue; }
        let (x, y) = tile_of(cx, cy, 0, 0);
        let (mx, my) = iso(f64::from(x) + size / 2.0, f64::from(y) + size / 2.0, 0.0);
        let (px, py) = (mx.min(right).max(left), my.min(bottom).max(top));
        if (px - mx).abs() / (size * 28.0) + (py - my).abs() / (size * 14.0) <= 1.0 { found.push((cx, cy)); }
    } }
    found.sort_by_key(|&(x, y)| (x + y, x));
    found
}
