//! The Infinite City without a window (src/ui/city/world.mjs, camera.mjs and the rules of view.mjs):
//! which blocks are loaded and what is solid in them, where the walker is, what is within reach, going
//! into rooms, onto roofs and down to the trains, and the hour and the weather. `maps.rs` draws it.
use crate::view3d::{CityCamera, CITY_ZOOM};
/// Native-only fallback: full-resolution atmospheric raster, never the old PS2 pixel scale.
pub(crate) const NATIVE_RASTER_FALLBACK: &str = "modern";
use liminal_base::clock::Clock;
use liminal_city::atmosphere::{CLOCKS, WEATHERS, hours_of, season_of, sky_of, weathered, LiveWeather, Sky, When};
use liminal_city::cull::Bounds;
use liminal_city::districts::{district, district_at, outer_name, CHUNK, ROAD};
use liminal_city::generate::{block_of, directory, Block, Building, Origin, SPAWN};
use liminal_city::interior::{nearest, room_solid, Point, Room, Stand, To, More, REACH};
use liminal_city::kit::hits;
use liminal_city::people::{passer_at, passers_by, Person};
use liminal_city::rides::{bus_ride, lift_ride, monorail_ride};
use liminal_city::schema::Edits;
use crate::city_life::{solid, Dress, Life, Moving, Record, Riding, SEE_TRAFFIC, WALKER};
use liminal_city::game::Game;
use liminal_city::scenes::Overlay;
use liminal_city::live::{live_of, Pulse};
use liminal_city::looks::{look_of, theme};
use liminal_core::city_prefs;
use liminal_base::Value;
use liminal_city::registry::access_of;
use liminal_city::scene::{build_block, env_at, themed_env, hex_rgb, preset, put_drops, Draw, Lists, Preset, INDOOR, STRIDE};
use liminal_city::spaces::{arrival, roof_solid, space_at, Place, Space};
use liminal_city::transit::{bus_line, bus_line_name, bus_stop, monorail_cars, monorail_near, monorail_stops, monorail_words, station_near, stations_for, trip, BusStop, MonoStop, Station, MONORAIL};
use liminal_city::types::{opens_of, Opens};
use liminal_city::walk::{self, settle, step_free, step_walker, Flyer, Input, Walker};
use liminal_city::{atmosphere::{precipitation, strange_at, Strange}, cine::{build::{fine_block, Fineness, Made}, detail::worth_trying}, DEFAULT_SEED, PANELS};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

pub type At = (i64, i64);
/// Blocks kept in memory before the farthest are dropped.
const KEEP: usize = 160;
/// How near a door has to be to be used, and how near the buttons and cards find a building.
const DOOR: f64 = 4.5;
/// The longest single walking step, so nobody steps through a wall on a slow computer.
const MAX_STEP: f64 = 0.05;
/// The map key's own zoom: a few districts at once.
const MAP_ZOOM: f32 = 260.0;
pub fn chunk_of(v: f64) -> i64 { (v / CHUNK as f64).floor() as i64 }

/// The box a block's solids stand in, measured from the solids themselves, so nothing a block draws is
/// ever outside its own box.
pub fn bounds_of(lists: &[Vec<f32>], (cx, cz): At) -> Bounds {
    const PAD: f64 = 0.25;
    let mut b = Bounds { x0: f64::INFINITY, z0: f64::INFINITY, x1: f64::NEG_INFINITY, z1: f64::NEG_INFINITY, top: f64::NEG_INFINITY, low: f64::INFINITY };
    for i in lists.iter().flat_map(|l| l.chunks_exact(STRIDE)) {
        let v = |n: usize| f64::from(i[n]);
        let (c, s) = (v(9).cos().abs(), v(9).sin().abs());
        let (ex, ez) = ((c * v(3) + s * v(5)) / 2.0, (s * v(3) + c * v(5)) / 2.0);
        b.x0 = b.x0.min(v(0) - ex); b.x1 = b.x1.max(v(0) + ex); b.z0 = b.z0.min(v(2) - ez); b.z1 = b.z1.max(v(2) + ez);
        b.low = b.low.min(v(1)); b.top = b.top.max(v(1) + v(4));
    }
    if b.top == f64::NEG_INFINITY { let at = |n: i64| (n * CHUNK) as f64; return Bounds { x0: at(cx), z0: at(cz), x1: at(cx + 1), z1: at(cz + 1), top: 1.0, low: -1.0 }; }
    Bounds { x0: b.x0 - PAD, z0: b.z0 - PAD, x1: b.x1 + PAD, z1: b.z1 + PAD, top: b.top + PAD, low: b.low - PAD }
}
/// The blocks still to build around a point, the nearest first, and whether each is wanted in full: the
/// block under the camera and its eight neighbours are, the rest are simplified. `has` says which
/// version is loaded.
pub fn missing(has: impl Fn(At) -> Option<bool>, (cx, cz): At, radius: i64) -> Vec<(At, bool)> {
    let far = |(i, j): At| (i - cx).abs().max((j - cz).abs());
    let mut list: Vec<(At, bool)> = (cz - radius..=cz + radius).flat_map(|j| (cx - radius..=cx + radius).map(move |i| (i, j))).map(|at| (at, far(at) <= 1)).filter(|(at, full)| has(*at) != Some(*full)).collect();
    // What is not there at all comes before what is there in its other version.
    list.sort_by_key(|(at, _)| (has(*at).is_some(), far(*at), (at.0 - cx).pow(2) + (at.1 - cz).pow(2)));
    list
}
/// The generated blocks around the walker.
pub struct World { pub seed: String, /** What the owner changed, where a world is open. */ pub edits: Option<Edits>, /** The size of each imported model that stands in it. One this world does not have has none, and nothing is drawn for it. */ pub models: HashMap<String, [f64; 3]>, blocks: RefCell<HashMap<At, Rc<Block>>> }
impl World {
    pub fn new(seed: &str) -> Self { Self { seed: seed.to_owned(), edits: None, models: HashMap::new(), blocks: RefCell::default() } }
    pub fn saved(seed: &str, edits: Edits) -> Self { Self { edits: Some(edits), ..Self::new(seed) } }
    pub fn block(&self, cx: i64, cz: i64) -> Rc<Block> { self.blocks.borrow_mut().entry((cx, cz)).or_insert_with(|| Rc::new(block_of(&self.seed, cx, cz, self.edits.as_ref()))).clone() }
    pub fn under(&self, x: f64, z: f64) -> Rc<Block> { self.block(chunk_of(x), chunk_of(z)) }
    #[cfg(test)]
    pub fn loaded(&self) -> usize { self.blocks.borrow().len() }
    /// Drops the farthest blocks once too many are held.
    pub fn trim(&self, (cx, cz): At, keep: usize) {
        let keep = keep.max(KEEP);
        let mut blocks = self.blocks.borrow_mut();
        if blocks.len() <= keep { return; }
        let mut far: Vec<At> = blocks.keys().copied().collect();
        far.sort_by_key(|at| (at.0 - cx).abs() + (at.1 - cz).abs());
        for at in &far[keep * 3 / 4..] { blocks.remove(at); }
    }
    /// Whether a circle of radius r at (x, z) crosses a wall or something that stands in the street.
    pub fn solid(&self, x: f64, z: f64, r: f64) -> bool {
        let b = self.under(x, z);
        b.buildings.iter().any(|b| x + r > b.x as f64 && x - r < (b.x + b.w) as f64 && z + r > b.z as f64 && z - r < (b.z + b.d) as f64) || b.props.iter().any(|p| hits(p.part, (p.x as f64, p.z as f64), p.rot, (x, z), r))
    }
    /// An imported model stops the walker like a box of its own size.
    pub fn model_at(&self, x: f64, z: f64, r: f64) -> bool {
        self.edits.iter().flat_map(|e| &e.models).any(|m| self.models.get(&m.asset).is_some_and(|size| {
            let (k, turned) = (m.scale as f64 / 200.0, m.rot % 2 != 0);
            let (w, d) = if turned { (size[2] * k, size[0] * k) } else { (size[0] * k, size[2] * k) };
            x + r > m.x as f64 - w && x - r < m.x as f64 + w && z + r > m.z as f64 - d && z - r < m.z as f64 + d
        }))
    }
    /// Where each imported model stands, as the renderer takes it.
    pub fn models_stand(&self) -> std::collections::BTreeMap<String, Vec<[f32; STRIDE]>> {
        let mut out = std::collections::BTreeMap::<String, Vec<_>>::new();
        for m in self.edits.iter().flat_map(|e| &e.models).filter(|m| self.models.contains_key(&m.asset)) {
            let k = m.scale as f32 / 100.0;
            out.entry(m.asset.clone()).or_default().push([m.x as f32, 0.2, m.z as f32, k, k, k, 1.0, 1.0, 1.0, -(m.rot as f32) * std::f32::consts::FRAC_PI_2, 0.0, 0.0, 0.0, 0.0]);
        }
        out
    }
    fn around(&self, x: f64, z: f64, n: i64) -> Vec<Rc<Block>> { let (cx, cz) = (chunk_of(x), chunk_of(z)); (-n..=n).flat_map(|j| (-n..=n).map(move |i| (i, j))).map(|(i, j)| self.block(cx + i, cz + j)).collect() }
    /// The nearest door within reach, and how far it is.
    pub fn door(&self, x: f64, z: f64) -> Option<(Building, f64)> {
        let mut best: Option<(Building, f64)> = None;
        for block in self.around(x, z, 1) { for b in &block.buildings {
            let d = (b.door.0 as f64 - x).hypot(b.door.1 as f64 - z);
            if d <= DOOR && best.as_ref().is_none_or(|n| d < n.1) { best = Some((b.clone(), d)); }
        } }
        best
    }
    /// Buildings worth a name near a point: the ones that have one of their own. The nearest first.
    pub fn signs(&self, x: f64, z: f64, range: f64) -> Vec<Building> {
        let mut out: Vec<(f64, Building)> = self.around(x, z, (range / CHUNK as f64).ceil() as i64).iter().flat_map(|b| b.buildings.iter().filter(|b| b.origin != Origin::Generated || b.edited).map(|b| ((b.x as f64 + b.w as f64 / 2.0 - x).hypot(b.z as f64 + b.d as f64 / 2.0 - z), b.clone())).collect::<Vec<_>>()).filter(|s| s.0 <= range).collect();
        out.sort_by(|a, b| a.0.total_cmp(&b.0));
        out.into_iter().map(|s| s.1).collect()
    }
    /// The building at a place on the ground, or the nearest one within a few metres.
    pub fn pick(&self, x: f64, z: f64) -> Option<Building> {
        let mut best: Option<(f64, Building)> = None;
        for block in self.around(x, z, 1) { for b in &block.buildings {
            let gap = |at: f64, from: i64, size: i64| (from as f64 - at).max(0.0).max(at - (from + size) as f64);
            let d = gap(x, b.x, b.w).hypot(gap(z, b.z, b.d));
            if d < best.as_ref().map_or(6.0, |n| n.0) { best = Some((d, b.clone())); }
        } }
        best.map(|b| b.1)
    }
}
/// How the city is looked at, in the order the camera key goes round.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode { First, Third, Iso, Top, Free }
impl Mode {
    const ALL: [Self; 5] = [Self::First, Self::Third, Self::Iso, Self::Top, Self::Free];
    pub fn id(self) -> &'static str { walk::MODES[self as usize].0 }
    pub fn name(self) -> &'static str { walk::MODES[self as usize].1 }
    pub fn next(self) -> Self { Self::ALL[(self as usize + 1) % 5] }
    pub fn from_above(self) -> bool { matches!(self, Self::Iso | Self::Top) }
}
/// What the use key would do here.
#[derive(Clone, Debug, PartialEq)]
pub enum Near { /** Somebody of the street, who answers a greeting. */ Folk(String), /** An agent, whose record can be read. */ Agent(String), Door(Building), Stairs(Station), Bus(BusStop), Mono(MonoStop), Point(Point) }
/// Somewhere to go: a ride's end, or a line of the travel list.
#[derive(Clone, Debug, PartialEq)]
pub enum Goal { Building(Building), Station(Station), Platform(Station, String), Mono(MonoStop, Option<(String, f64)>), Bus(BusStop, String, /** Where it leaves from. */ (f64, f64)) }
/// A room, a roof or a platform, and where the street door leads back to.
pub struct Indoors { pub place: Place, back: Stand, /** Set once its solids are with the renderer. */ pub shown: Cell<bool> }
impl Indoors { pub fn room(&self) -> Option<&Room> { if let Space::Inside(r) = &self.place.space { Some(r) } else { None } } }

pub struct City {
    pub world: World, pub mode: Mode, pub flat: bool, pub me: Walker, pub pitch: f64, pub free: Flyer, pub free_pitch: f64, pub zoom: f32, pub back: f32, pub pan: (f64, f64), stride: f64,
    pub inside: Option<Indoors>, pub near: Option<(Near, String, bool)>, pub rides: Option<(String, Vec<(String, Goal)>)>, pub card: Option<Building>, pub travel: Option<String>,
    pub preset: &'static Preset, /** The look that was chosen; `preset` is the one that is drawn. */ pub asked: String, /** The Cinematic look is being drawn. */ pub fine: bool, /** Why it cannot be, once that is known. */ pub no_fine: Option<String>, /** The strange hours that were asked for, near the walker. */ pub strange: Vec<Strange>, pub clock: &'static str, pub weather: &'static str, /** The reading of the place that was chosen, if there is one. */ pub outside: Option<crate::sky::Air>, pub still: bool, /** Held still by the comfort choice, not by a press here. */ pub held: bool, pub traffic: bool, pub passers: bool, pub labels: bool, pub minimap: bool, pub reactions: bool, /** The owner's choice of street life, as a factor. */ pub life_factor: f64, pub fov: f64, pub look_speed: f64, pub invert: bool, pub sprint_switch: bool, pub sprinting: bool, pub season_choice: String, /** The question the map answers in colour. */ pub question: String,
    /** The choices as they are saved on this computer. */ pub prefs: Value, pub record: Record, pub life: Life, pub ride: Option<Riding>, pub game: Option<Game>, /** The agent whose card is open. */ pub who: Option<String>, /** An unmarked passage just found, for the saved city. */ pub found: Option<String>,
    pub people: Vec<Person>, pub say: Option<String>, /** A tool a building opened, for the app. */ pub tool: Option<String>, /** A room of the station a building leads to. */ pub floor: Option<String>,
    pub sky: Sky, pub hours: f64, pub season: &'static str, pub env: liminal_city::atmosphere::Env, sky_due: f64, places: Vec<(String, Goal)>,
}
impl City {
    pub fn new() -> Self { Self::at(DEFAULT_SEED, now()) }
    pub fn at(seed: &str, when: When) -> Self {
        let season = season_of("auto", when);
        let mut c = Self {
            world: World::new(seed), mode: Mode::First, flat: false, me: Walker { x: SPAWN.0, z: SPAWN.1, yaw: SPAWN.2 }, pitch: 0.0, free: Flyer { x: SPAWN.0, y: 70.0, z: SPAWN.1 + 90.0, yaw: 0.0 }, free_pitch: -0.55, zoom: 70.0, back: 6.0, pan: (0.0, 0.0), stride: 0.0,
            inside: None, outside: None, near: None, rides: None, card: None, travel: None, preset: preset(NATIVE_RASTER_FALLBACK).expect("the default look is one of the looks"), asked: String::new(), fine: false, no_fine: None, strange: vec![], clock: "local", weather: "auto", still: false, held: false, traffic: true, passers: true, labels: true, minimap: true, reactions: true, life_factor: 1.0, fov: 70.0, look_speed: 1.0, invert: false, sprint_switch: false, sprinting: false, season_choice: "auto".into(), question: "none".into(),
            prefs: city_prefs::defaults(), record: Record::default(), life: Life::default(), ride: None, game: None, who: None, found: None,
            people: vec![], say: None, tool: None, floor: None, sky: sky_of(seed, when, "auto", season, None), hours: 12.0, season, env: env_at(12.0), sky_due: 0.0, places: vec![],
        };
        c.air(when);
        c
    }
    /// Reads the hour, the season and the sky again. True when the season is another one, so that the
    /// leaves have to be drawn again.
    pub fn air(&mut self, when: When) -> bool {
        self.hours = hours_of(self.clock, when);
        let season = season_of(&self.season_choice, when);
        self.sky = sky_of(&self.world.seed, when, self.weather, season, self.outside.as_ref().map(|a| LiveWeather { fall: a.fall, mist: a.mist, strength: a.strength, clouds: a.clouds, drift: a.drift }));
        self.env = weathered(themed_env(env_at(self.hours), self.theme()), &self.sky);
        std::mem::replace(&mut self.season, season) != season
    }
    /// The hour and the sky every twenty seconds, and at once after a choice.
    pub fn air_due(&mut self, seconds: f64) -> bool { if seconds < self.sky_due { return false; } self.sky_due = seconds + 20.0; let when = now(); let changed = self.air(when); self.look_strange(when); changed }
    pub fn air_soon(&mut self) { self.sky_due = 0.0; }
    pub fn theme(&self) -> &'static liminal_city::looks::Theme { self.world.edits.as_ref().and_then(|e| theme(e.theme)).or_else(|| theme("standard")).expect("the standard theme") }
    /// Whether the Cinematic look is wanted here: asked for by name, or left to choose on a graphics card
    /// that says its name and is not a small one. Not once the device refused it.
    pub fn wants_fine(&self, card: &str) -> bool { !self.flat && self.no_fine.is_none() && (self.asked == "cine" || self.asked == liminal_city::scene::AUTO && worth_trying(card)) }
    /// The look that is drawn. The Cinematic one only while its renderer is there; until then, and where
    /// the device refuses it, the city keeps the usual look.
    pub fn settle_look(&mut self) { let id = if self.fine { "cine" } else { self.asked.as_str() }; self.preset = preset(id).filter(|p| self.fine || !p.fine).or_else(|| preset(NATIVE_RASTER_FALLBACK)).unwrap_or(self.preset); }
    /// Takes the choices saved on this computer.
    pub fn choose(&mut self, prefs: Value) {
        let (word, on) = (|k: &str| prefs[k].as_str().unwrap_or("").to_owned(), |k: &str| prefs[k] == true);
        let known = |list: &[&'static str], k: &str| list.iter().find(|w| prefs[k] == **w).copied();
        self.flat = prefs["preset"] == "flat";
        self.asked = word("preset");
        // Retain the stored legacy value for recovery; the active native look is automatic.
        self.asked = city_prefs::native_preset(&self.asked).into();
        self.no_fine = None; // asked for: tried again
        self.fine &= matches!(self.asked.as_str(), "cine" | liminal_city::scene::AUTO);
        self.settle_look();
        if let Some(m) = Mode::ALL.into_iter().find(|m| prefs["mode"] == m.id()) { if m != self.mode { self.mode = m; self.pan = (0.0, 0.0); } }
        self.clock = known(&CLOCKS, "clock").unwrap_or("local"); self.weather = known(&WEATHERS, "weather").unwrap_or("auto"); self.season_choice = word("season");
        (self.labels, self.minimap, self.traffic, self.passers, self.reactions, self.invert, self.sprint_switch) = (on("labels"), on("minimap"), on("traffic"), on("passersBy"), on("reactions"), on("invertY"), on("toggleSprint"));
        self.life_factor = city_prefs::STREET_LIFE.iter().find(|s| prefs["streetLife"] == s.0).map_or(1.0, |s| s.1);
        self.fov = prefs["fov"].as_f64().unwrap_or(70.0); self.look_speed = prefs["sensitivity"].as_f64().unwrap_or(5.0) / 5.0;
        if self.question != word("overlay") { self.question = word("overlay"); self.ask(); }
        if self.prefs["streetLife"] != prefs["streetLife"] { self.life.edition += 1; self.life.again(); }
        self.prefs = prefs;
        self.air_soon();
    }
    /// The owner's saved city: its seed and what was changed in it. The walker stays where it can stand.
    pub fn open_saved(&mut self, seed: &str, edits: Edits) {
        let other = self.world.seed != seed;
        let was = self.inside.take().filter(|_| !other);
        self.world = World::saved(seed, edits); self.places.clear(); self.ride = None; self.near = None; self.rides = None; self.card = None;
        self.forget();
        // Somebody indoors stays there, so a room can be furnished piece by piece: where they stood, unless something stands there now.
        // The depths have no link: they come from the seed alone and are as they were.
        let back = was.map(|i| {
            let now = i.place.link().map_or(Some(i.place), |to| space_at(&self.world.seed, self.world.edits.as_ref(), &to));
            if let Some(place) = now { self.inside = Some(Indoors { place, back: i.back, shown: Cell::new(false) }); }
            i.back
        });
        if let Some(i) = &self.inside { if self.solid(self.me.x, self.me.z, walk::RADIUS) { let at = arrival(&i.place.space, None); self.put(at.x, at.z, at.yaw); } }
        else if other { self.put_street(SPAWN.0, SPAWN.1, SPAWN.2); } else { let at = back.unwrap_or(Stand { x: self.me.x, z: self.me.z, yaw: self.me.yaw }); self.put_street(at.x, at.z, at.yaw); }
        self.air_soon();
    }
    /// Where the building tools put things. Indoors, underground or on a roof it is the street by that door.
    pub fn here(&self) -> crate::panels::Here {
        let (x, z, yaw) = (self.me.x, self.me.z, self.me.yaw);
        let ahead = |far: f64| (x + yaw.sin() * far, z - yaw.cos() * far);
        let half = |v: f64| liminal_base::js::round(v * 2.0) / 2.0;
        match &self.inside {
            Some(i) => crate::panels::Here { at: (i.back.x, i.back.z), ahead: (i.back.x, i.back.z), room: self.room_building().map(|b| { let a = ahead(1.5); (b.to_owned(), (half(a.0), half(a.1))) }) },
            None => crate::panels::Here { at: (x, z), ahead: ahead(3.0), room: None },
        }
    }
    pub fn on_roof(&self) -> bool { self.roof().is_some() }
    /// The building whose own room this is.
    pub fn room_building(&self) -> Option<&str> { self.inside.as_ref().filter(|i| i.place.kind() == "room").and_then(|i| i.place.building.as_ref()).map(|b| b.id.as_str()) }
    /// Another room around the rider, without going anywhere.
    pub fn show_room(&mut self, room: Room) { if let Some(i) = &mut self.inside { i.place.space = Space::Inside(room); i.shown.set(false); } }
    pub fn light(&self) -> &liminal_city::atmosphere::Env { if self.room().is_some() { &INDOOR } else { &self.env } }
    pub fn room(&self) -> Option<&Room> { self.inside.as_ref().and_then(Indoors::room) }
    fn roof(&self) -> Option<&liminal_city::spaces::Roof> { match self.inside.as_ref().map(|i| &i.place.space) { Some(Space::Roof(r)) => Some(r), _ => None } }
    /// The camera in use: indoors it is always the walker's own eyes.
    pub fn mode(&self) -> Mode { if self.flat { Mode::Top } else if self.room().is_some() || self.ride.is_some() { Mode::First } else { self.mode } }
    /// What stops the walker: the room's walls and furniture inside, a roof's edge, the city's buildings and props outside.
    pub fn solid(&self, x: f64, z: f64, r: f64) -> bool {
        match (self.room(), self.roof()) { (Some(room), _) => room_solid(room, x, z, r), (_, Some(roof)) => roof_solid(roof, x, z, r), _ => self.world.solid(x, z, r) || self.world.model_at(x, z, r) }
    }
    /// Time passed with these controls held. True when somebody moved.
    pub fn step(&mut self, held: Input, dt: f64) -> bool {
        self.life.felt = (0.0, 0.0);
        if self.ride.is_some() || self.game.is_some() { return false; }
        if self.mode() == Mode::Free { let was = self.free; step_free(&mut self.free, held, dt); return was != self.free; }
        let (mut me, was, mode, mut moved, mut left) = (self.me, self.me, self.mode().id(), 0.0, dt);
        while left > 1e-6 { moved += step_walker(&mut me, held, left.min(MAX_STEP), mode, |x, z, r| self.solid(x, z, r)); left -= MAX_STEP; }
        self.me = me;
        self.stride = if moved > 0.0 { self.pan = (0.0, 0.0); self.stride + moved * 2.4 } else { 0.0 };
        if dt > 0.0 { self.life.felt = ((me.x - was.x) / dt, (me.z - was.z) / dt); }
        self.life.still = if moved > 0.0 { 0.0 } else { self.life.still + dt };
        me != was
    }
    pub fn look(&mut self, yaw: f64, pitch: f64) {
        let (y, p) = if self.mode() == Mode::Free { (&mut self.free.yaw, &mut self.free_pitch) } else { (&mut self.me.yaw, &mut self.pitch) };
        *y += yaw * self.look_speed; *p = (*p + pitch * self.look_speed * if self.invert { -1.0 } else { 1.0 }).clamp(-1.2, 1.2);
    }
    pub fn closer(&mut self, by: f32) { if self.mode() == Mode::Third { self.back = (self.back * by).clamp(3.0, 16.0); } else { self.zoom = (self.zoom * by).clamp(CITY_ZOOM.0, CITY_ZOOM.1); } }
    /// The camera, the place it is over, and how many blocks around that have to be loaded.
    pub fn camera(&self, aspect: f32) -> (CityCamera, (f64, f64), i64) {
        let (yaw, pitch, base) = (self.me.yaw as f32, self.pitch as f32, self.ride.as_ref().map(|r| r.y).or_else(|| self.roof().map(|r| r.y)).unwrap_or(0.0) as f32);
        let (camera, at) = match self.mode() {
            Mode::First => (CityCamera::First { yaw, pitch, base }, (self.me.x, self.me.z)),
            Mode::Third => (CityCamera::Third { yaw, pitch, base, back: self.back }, (self.me.x, self.me.z)),
            Mode::Iso => (CityCamera::Iso { half: self.zoom }, (self.me.x + self.pan.0, self.me.z + self.pan.1)),
            Mode::Top => (CityCamera::Top { half: self.zoom }, (self.me.x + self.pan.0, self.me.z + self.pan.1)),
            Mode::Free => (CityCamera::Free { y: self.free.y as f32, yaw: self.free.yaw as f32, pitch: self.free_pitch as f32 }, (self.free.x, self.free.z)),
        };
        let wide = |k: f32| ((self.zoom * aspect.max(1.0) * k / CHUNK as f32).ceil() as i64 + 1).min(7);
        (camera, at, match camera { CityCamera::Top { .. } => wide(1.0), CityCamera::Iso { .. } => wide(1.5), _ => self.preset.radius })
    }
    /// The only live input of the static block builders. Keep the fallback in the builders;
    /// the retention check below compares that very same effective share for each style.
    fn live_window_share(kind: &str, pulse: Option<&Pulse>) -> Option<f64> {
        live_of(kind, pulse).and_then(|l| l.share)
    }
    /// On a record-only change, keep geometry when every building still takes the same
    /// light input. A short-lived per-kind cache serves both renderer caches, not the UI.
    pub(crate) fn block_lights_match(&self, at: At, before: Option<&Pulse>, shares: &mut HashMap<String, (Option<f64>, Option<f64>)>) -> bool {
        self.world.block(at.0, at.1).buildings.iter().all(|b| {
            let (old, new) = if let Some(value) = shares.get(b.kind.as_str()) {
                *value
            } else {
                let value = (
                    Self::live_window_share(&b.kind, before),
                    Self::live_window_share(&b.kind, self.record.pulse.as_ref()),
                );
                shares.insert(b.kind.clone(), value);
                value
            };
            let fallback = look_of(&b.style).lit;
            old.unwrap_or(fallback) == new.unwrap_or(fallback)
        })
    }
    /// The solids of one block as it is drawn now.
    pub fn build(&self, (cx, cz): At, full: bool) -> (Bounds, Lists) {
        let lists = build_block(&self.world.block(cx, cz), &Draw { season: self.season, theme: self.theme(), ..Draw::new(self.preset, full, &|b| Self::live_window_share(&b.kind, self.record.pulse.as_ref())) });
        (bounds_of(&lists, (cx, cz)), lists)
    }
    pub fn build_fine(&self, (cx, cz): At, full: bool) -> (Bounds, Made) {
        let made = fine_block(&self.world.block(cx, cz), &Fineness { lit: &|b| Self::live_window_share(&b.kind, self.record.pulse.as_ref()), full, theme: self.theme(), season: self.season, turf: 1.0 });
        (bounds_of(&made.lists, (cx, cz)), made)
    }
    pub fn place_name(&self) -> String {
        if let Some(r) = &self.ride { return r.words.clone(); }
        if let Some(i) = &self.inside { return match (&i.place.space, &i.place.building) { (Space::Inside(r), Some(b)) if r.more == More::Plain => format!("{} · {}", b.name, r.name), (Space::Inside(r), _) => r.name.clone(), (Space::Roof(r), _) => r.name.clone() }; }
        let at = district_at(chunk_of(self.me.x), chunk_of(self.me.z));
        district(&self.world.under(self.me.x, self.me.z).district_id).map_or_else(|| self.world.edits.as_ref().and_then(|e| e.districts.get(&at.id)).map_or_else(|| outer_name(&self.world.seed, at.grid.0, at.grid.1), |d| d.name.clone()), |d| format!("{} {}", d.n, d.name)) + if self.strange.is_empty() { "" } else { " · strange hours (fiction)" }
    }
    /// What is within reach: its words for the button, and whether it can be used.
    pub fn look_around(&mut self) {
        if self.ride.is_some() { self.near = None; return; }
        let (x, z) = (self.me.x, self.me.z);
        let points = self.room().map(|r| &r.points[..]).or_else(|| self.roof().map(|r| &r.points[..]));
        if let Some(points) = points {
            self.near = nearest(points, x, z, REACH).map(|p| {
                let why = self.inside.as_ref().filter(|_| p.kind == "app").and_then(|i| closed_reason(i.place.building.as_ref()?));
                (Near::Point(p.clone()), why.clone().unwrap_or_else(|| p.label.clone()), why.is_none())
            }).or_else(|| self.near_agent());
            return;
        }
        let (door, spot) = (self.world.door(x, z), self.street_spot(x, z));
        self.near = match (door, spot) {
            (door, Some((n, words, d))) if door.as_ref().is_none_or(|b| d < b.1) => Some((n, words, true)),
            (Some((b, _)), _) => { let why = closed_reason(&b); let words = why.as_ref().map_or_else(|| format!("Enter {}", b.name), |w| format!("{} · {w}", b.name)); Some((Near::Door(b), words, why.is_none())) }
            _ => self.near_agent().or_else(|| self.folk_near().map(|(id, role)| (Near::Folk(id), format!("Say hello to {role}"), true))),
        };
    }
    fn near_agent(&self) -> Option<(Near, String, bool)> { self.agent_near(2.6).map(|(p, _)| (Near::Agent(p.id.clone()), format!("About {}", p.name), true)) }
    /// The stairs of a subway station, a bus stop or a monorail lift within reach on the street.
    fn street_spot(&self, x: f64, z: f64) -> Option<(Near, String, f64)> {
        let (seed, block) = (&self.world.seed, self.world.under(x, z));
        if let Some((ex, ez)) = block.entrance {
            let d = (ex as f64 - x).hypot(ez as f64 + 5.0 - z);
            if d <= 4.0 { let st = station_near(seed, self.world.edits.as_ref(), x, z); let words = format!("Stairs down to {} station", st.name); return Some((Near::Stairs(st), words, d)); }
        }
        if block.props.iter().any(|p| p.part == "bus_stop" && !p.owner && (p.x as f64 - x).hypot(p.z as f64 - z) <= 3.5) {
            if let Some(s) = bus_stop(seed, self.world.edits.as_ref(), block.cx, block.cz).filter(|s| !s.closed) { let words = format!("Take {} from this stop", bus_line_name(s.line)); let d = (s.x as f64 - x).hypot(s.z as f64 - z); return Some((Near::Bus(s), words, d)); }
        }
        let m = monorail_near(seed, self.world.edits.as_ref(), x, z, 3.5)?;
        let (words, d) = (format!("Take the monorail from {}", m.name), (m.door().0 - x).hypot(m.door().1 - z));
        Some((Near::Mono(m), words, d))
    }
    fn put(&mut self, x: f64, z: f64, yaw: f64) { self.me = Walker { x, z, yaw }; self.pitch = 0.0; self.pan = (0.0, 0.0); self.near = None; }
    fn put_street(&mut self, x: f64, z: f64, yaw: f64) { self.inside = None; let (x, z) = settle(x, z, |x, z, r| self.world.solid(x, z, r)); self.put(x, z, yaw); }
    /// In front of a building's door, with the door behind.
    fn door_back(&self, b: &Building) -> Stand {
        let (x, z) = settle(b.door.0 as f64, b.door.1 as f64, |x, z, r| self.world.solid(x, z, r));
        Stand { x, z, yaw: toward(b, x, z) + std::f64::consts::PI }
    }
    pub fn station_door(&self, st: &Station) -> Stand {
        let (x, z) = st.entrance.map_or_else(|| settle((st.block.0 * CHUNK + 9) as f64, (st.block.1 * CHUNK + 30) as f64, |x, z, r| self.world.solid(x, z, r)), |e| (e.0 as f64, e.1 as f64 + 5.4));
        Stand { x, z, yaw: std::f64::consts::PI }
    }
    /// A clear place in front of or beside a monorail stop's lift, from where the lift is what is nearest.
    fn by_the_lift(&self, stop: &MonoStop) -> (f64, f64) {
        const TRY: [(f64, f64); 11] = [(0.0, 1.5), (0.0, 0.75), (0.0, 0.65), (-1.25, 0.75), (1.25, 0.75), (-1.25, 0.0), (1.25, 0.0), (-1.25, -0.5), (1.25, -0.5), (-1.5, 1.5), (1.5, 1.5)];
        let (dx, dz) = stop.door();
        TRY.iter().map(|(x, z)| (dx + x, dz + z)).find(|&(x, z)| {
            !self.world.solid(x, z, walk::RADIUS) && matches!(self.street_spot(x, z), Some((Near::Mono(m), _, d)) if m.id == stop.id && self.world.door(x, z).is_none_or(|b| d < b.1))
        }).unwrap_or((dx, dz + 1.5))
    }
    fn arrive(&mut self, place: Place, from: Option<&To>, back: Stand) {
        let at = arrival(&place.space, from);
        self.inside = Some(Indoors { place, back, shown: Cell::new(false) });
        self.put(at.x, at.z, at.yaw);
        self.rides = None; self.card = None;
    }
    /// Walks into a building: its room takes the street's place until the way out is used.
    pub fn enter(&mut self, b: &Building) {
        if self.flat { self.say = Some(format!("The 2D map has no interiors. Open {} from its card instead.", b.name)); return; }
        match space_at(&self.world.seed, self.world.edits.as_ref(), &To::Room(b.id.clone())) {
            Some(place) => { self.say = Some(format!("Inside {}: {}.", b.name, name_of(&place))); let back = self.door_back(b); self.arrive(place, None, back); }
            None => self.say = Some(format!("{} is a street terminal. It has no inside.", b.name)),
        }
    }
    pub fn leave(&mut self) -> bool {
        let Some(i) = self.inside.take() else { return false };
        self.put(i.back.x, i.back.z, i.back.yaw);
        self.say = Some(i.place.building.map_or("Back on the street.".into(), |b| format!("Back on the street by {}.", b.name)));
        true
    }
    /// The key that goes in and out.
    pub fn in_or_out(&mut self) {
        match (&self.inside, &self.near) {
            (Some(i), _) if !matches!(i.place.kind(), "room" | "roof") => self.say = Some("There is no street door here. Use a door of this place.".into()),
            (Some(_), _) => { self.leave(); }
            (None, Some((Near::Door(b), ..))) => { let b = b.clone(); self.enter(&b); }
            _ => {}
        }
    }
    /// What a building opens: a tool of the app, the map, the travel list, a room of the station.
    pub fn open(&mut self, b: &Building) {
        if let Some(why) = closed_reason(b) { self.say = Some(format!("{}: {why}", b.name)); return; }
        match opens_of(b) {
            Some(Opens::Panel { panel, .. }) => self.tool = Some(panel),
            Some(Opens::Action { action, .. }) if action == "map" => { self.leave(); self.mode = Mode::Top; self.zoom = MAP_ZOOM; }
            Some(Opens::Action { action, arg }) if action == "room" => self.floor = arg,
            Some(Opens::Action { .. }) => self.travel = Some(String::new()),
            None => {}
        }
    }
    pub fn use_near(&mut self) {
        // A ride takes one action: the use key skips to where it leads.
        if self.ride.is_some() { self.end_ride(); return; }
        let Some((near, _, true)) = self.near.clone() else { return };
        let seed = self.world.seed.clone();
        match near {
            Near::Door(b) => self.open(&b),
            Near::Folk(id) => self.say_hello(&id),
            Near::Agent(id) => { self.who = Some(id); self.card = None; }
            Near::Stairs(st) => {
                let from = st.entrance.map(|e| To::Street((e.0 as f64, e.1 as f64 + 5.4)));
                if self.flat { self.trains(&st, false); return; }
                if let Some(place) = space_at(&seed, self.world.edits.as_ref(), &To::Platform(st.grid)) { self.say = Some(format!("Down the stairs to {}.", name_of(&place))); let back = Stand { x: self.me.x, z: self.me.z, yaw: std::f64::consts::PI }; self.arrive(place, from.as_ref(), back); }
            }
            Near::Bus(here) => {
                let line: Vec<_> = bus_line(&seed, self.world.edits.as_ref(), here.block.0, here.block.1, liminal_city::transit::BUS_REACH).into_iter().filter(|s| s.id != here.id).map(|s| {
                    let n = s.block.1 - here.block.1;
                    let words = format!("{} {} {}", n.abs(), if n.abs() == 1 { "block" } else { "blocks" }, if n < 0 { "north" } else { "south" });
                    (format!("{} · {words}", s.name), Goal::Bus(s, format!("{}, {words}", bus_line_name(here.line)), (here.x as f64, here.z as f64)))
                }).collect();
                if line.is_empty() { self.say = Some(format!("{} has no other stop near here.", bus_line_name(here.line))); } else { self.rides = Some((bus_line_name(here.line), line)); }
            }
            Near::Mono(here) => {
                let mut stops: Vec<_> = monorail_stops(&seed, self.world.edits.as_ref(), here.grid).into_iter().filter(|s| s.id != here.id).collect();
                stops.sort_by_key(|s| ((s.grid - here.grid).abs(), s.grid));
                self.rides = Some(("Monorail".into(), stops.into_iter().map(|s| { let words = monorail_words(&here, &s); (format!("{} · {words}", s.name), Goal::Mono(s, Some((words, here.x)))) }).collect()));
            }
            Near::Point(p) => match p.kind {
                "exit" => { self.leave(); }
                "app" => if let Some(b) = self.inside.as_ref().and_then(|i| i.place.building.clone()) { self.open(&b); },
                "board" => if let Some(More::Platform(st)) = self.room().map(|r| r.more.clone()) { self.trains(&st, true); },
                "game" => self.play(),
                _ => self.follow(&p),
            },
        }
    }
    fn trains(&mut self, from: &Station, below: bool) {
        let mut list: Vec<_> = stations_for(&self.world.seed, self.world.edits.as_ref(), from.grid, 2).into_iter().filter(|s| s.id != from.id).map(|s| { let t = trip(from.grid, s.grid); (t.stops, s, t.words()) }).collect();
        list.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.name.cmp(&b.1.name)));
        self.rides = Some((format!("Trains from {}", from.name), list.into_iter().map(|(_, s, words)| (format!("{} · {words}", s.name), if below { Goal::Platform(s, words) } else { Goal::Station(s) })).collect()));
    }
    /// Through a door inside: to another room, a roof, a passage, the platforms or back to the street.
    fn follow(&mut self, p: &Point) {
        let Some(to) = &p.to else { return };
        if let To::Street((x, z)) = to { self.put_street(*x, *z, std::f64::consts::PI); self.say = Some("Up the stairs, back on the street.".into()); return; }
        let Some(here) = &self.inside else { return };
        let from = here.place.link().or_else(|| match here.room().map(|r| &r.more) { Some(More::Corridor { n }) => Some(To::Corridor(*n)), Some(More::Mall { n, .. }) => Some(To::Mall(*n)), _ => None });
        let Some(mut place) = space_at(&self.world.seed, self.world.edits.as_ref(), to) else { self.say = Some("That way is closed: what it led to is not there any more.".into()); return };
        let back = match (&place.building, &place.space) {
            (Some(b), _) => self.door_back(b),
            (_, Space::Inside(Room { more: More::Platform(st), .. })) => self.station_door(st),
            _ => here.back,
        };
        if place.building.is_none() && !matches!(place.kind(), "platform") { place.building = here.place.building.clone(); }
        let here_id = here.place.building.as_ref().filter(|_| here.place.kind() == "room").map(|b| b.id.clone());
        let name = name_of(&place);
        let of = place.building.as_ref().map_or(String::new(), |b| b.name.clone());
        self.say = Some(match place.kind() {
            "room" => format!("Inside {of}: {name}."), "roof" => format!("On the roof of {of}."), "platform" => format!("On the platforms of {name}."), "passage" => "An unmarked passage. It is not on the map.".into(),
            "corridor" | "mall" => format!("{name}. Fiction: nothing here is real, and nothing is saved."), _ => format!("On the {name}."),
        });
        if p.hidden { self.found = here_id; }
        // The lift runs on the face of the building, out in the city: up to the roof, or down from it.
        let (up, was) = (matches!(place.space, Space::Roof(_)), self.roof().map(|r| r.y));
        let height = match &place.space { Space::Roof(r) => Some(r.y), _ => was.filter(|_| place.kind() == "room") };
        if let (Some(h), Some(b)) = (height, place.building.clone()) {
            let (door, words) = (self.door_back(&b), self.say.take());
            self.inside = None;
            self.start_ride(lift_ride((door.x, door.z), (door.yaw.sin(), -door.yaw.cos()), h, up), format!("The lift {} the face of {}", if up { "up" } else { "down" }, b.name), Box::new(move |c| { c.arrive(place, from.as_ref(), back); c.say = words; }));
            return;
        }
        self.arrive(place, from.as_ref(), back);
    }
    /// Goes somewhere at once, by the travel list or a ride. A ride is a change of place; no time passes.
    pub fn go(&mut self, goal: &Goal) {
        let g = goal.clone();
        match goal {
            Goal::Platform(..) => { if !self.still && !self.flat && self.room().is_some() { self.start_train(g); return; } }
            Goal::Bus(s, _, from) => { let to = (s.x as f64, s.z as f64); self.start_ride(bus_ride(*from, to), format!("{} to {}", bus_line_name(s.line), s.name), Box::new(move |c| c.arrive_at(&g))); return; }
            Goal::Mono(s, Some((_, from))) => { let side = if s.x >= *from { MONORAIL.side } else { -MONORAIL.side }; self.start_ride(monorail_ride(*from, s.x, MONORAIL.z + side, MONORAIL.top), format!("Monorail to {}", s.name), Box::new(move |c| c.arrive_at(&g))); return; }
            _ => {}
        }
        self.arrive_at(goal);
    }
    /// A round of the Arcade's one game. Closing it forgets the round.
    pub fn play(&mut self) { self.game.get_or_insert_with(|| Game::start(liminal_city::game::lamp_round(&self.world.seed, 0))); }
    pub fn arrive_at(&mut self, goal: &Goal) {
        self.ride = None; self.who = None;
        self.rides = None; self.travel = None; self.card = None;
        if self.mode == Mode::Free { self.mode = Mode::First; }
        const NO_TIME: &str = "A ride is a change of place; no time passed.";
        self.say = Some(match goal {
            Goal::Building(b) => { self.put_street(b.door.0 as f64, b.door.1 as f64, 0.0); self.me.yaw = toward(b, self.me.x, self.me.z); format!("You are at {}.", b.name) }
            Goal::Station(st) => { let at = self.station_door(st); self.put_street(at.x, at.z, 0.0); format!("You are at the stairs of {} station.", st.name) }
            Goal::Mono(s, words) => { let (x, z) = self.by_the_lift(s); self.put_street(x, z, 0.0); words.as_ref().map_or_else(|| format!("You are at the lift of the {} monorail stop.", s.name), |(w, _)| format!("You rode the monorail {w} to {}. {NO_TIME}", s.name)) }
            Goal::Bus(s, words, _) => { self.put_street(s.x as f64, s.z as f64 + 3.0, 0.0); format!("You rode {words} to {}. {NO_TIME}", s.name) }
            Goal::Platform(st, words) => {
                let Some(place) = space_at(&self.world.seed, self.world.edits.as_ref(), &To::Platform(st.grid)) else { return };
                let back = self.station_door(st);
                self.arrive(place, None, back);
                format!("{words}: {} station. {NO_TIME}", st.name)
            }
        });
    }
    pub fn home(&mut self) { self.put_street(SPAWN.0, SPAWN.1, SPAWN.2); self.say = Some("Back on the Central plaza.".into()); }
    pub fn map(&mut self) {
        if self.room().is_some() { self.say = Some("The map is outside. Use the way out first.".into()); return; }
        if self.flat { self.zoom = if self.zoom == MAP_ZOOM { 70.0 } else { MAP_ZOOM }; return; }
        self.mode = if self.mode == Mode::Top { Mode::First } else { self.zoom = MAP_ZOOM; Mode::Top };
        self.pan = (0.0, 0.0);
    }
    pub fn next_camera(&mut self) {
        if self.room().is_some() { self.say = Some("Inside a building the camera stays in first person.".into()); return; }
        if self.flat { return; }
        self.mode = self.mode.next(); self.pan = (0.0, 0.0);
        if self.mode == Mode::Free { self.free = Flyer { x: self.me.x, y: 60.0, z: self.me.z + 70.0, yaw: 0.0 }; self.free_pitch = -0.6; }
    }
    /// The places a search finds, by name. The list is made when it is first asked for.
    pub fn find(&mut self, words: &str) -> Vec<(String, Goal)> {
        if self.places.is_empty() {
            let seed = &self.world.seed;
            self.places = directory(seed, self.world.edits.as_ref()).into_iter().map(|b| (b.name.clone(), Goal::Building(b))).collect();
            self.places.extend(liminal_city::transit::station_entries(seed, self.world.edits.as_ref()).into_iter().filter(|s| s.at.entrance.is_some()).map(|s| (s.label, Goal::Station(s.at))));
            self.places.extend(liminal_city::transit::monorail_entries(seed, self.world.edits.as_ref()).into_iter().map(|s| (s.label, Goal::Mono(s.at, None))));
        }
        let words = words.trim().to_lowercase();
        self.places.iter().filter(|p| p.0.to_lowercase().contains(&words)).take(40).cloned().collect()
    }
    /// What moves or is not part of a block: the walker, agents as their record last said, and scenery
    /// that is said to be scenery (passers-by, traffic, the monorail, rain and snow). `focus` is the
    /// place the camera is over, `eye` where it stands, `seconds` the scenery's clock.
    pub fn moving(&self, focus: (f64, f64), eye: [f64; 3], reach: f64, seconds: f64) -> Lists { self.all_moving(focus, eye, reach, seconds).lists() }
    pub fn all_moving(&self, focus: (f64, f64), eye: [f64; 3], reach: f64, seconds: f64) -> Moving {
        let (mut out, seed, t) = (Moving { fine: self.fine.then(Box::default), ..Moving::default() }, &self.world.seed, if self.still { 0.0 } else { seconds });
        if self.mode() != Mode::First { out.figure([self.me.x, self.roof().map_or(0.2, |r| r.y), self.me.z], self.me.yaw, &WALKER, self.stride, 1.0, None); }
        self.draw_life(&mut out, focus, t);
        if self.room().is_some() { return out.done(); }
        let (cx, cz) = (chunk_of(focus.0), chunk_of(focus.1));
        if self.passers && !self.reactions && self.preset.props {
            for (i, j) in (-1..=1).flat_map(|j| (-1..=1).map(move |i| (i, j))) { for p in passers_by(seed, cx + i, cz + j, self.life_factor) {
                let (x, z, yaw, stride) = passer_at(&p, t);
                let c = [[0.42, 0.43, 0.46], [0.36, 0.38, 0.42], [0.48, 0.46, 0.44], [0.33, 0.35, 0.38]][p.tone.rem_euclid(4) as usize];
                out.figure([x, 0.2, z], yaw, &Dress { skin: c, top: c, bottom: c.map(|v| v * 0.7), hair: c.map(|v| v * 0.6), hat: "none", hat_colour: c }, if self.still { 0.0 } else { stride }, 1.0, None);
            } }
        }
        let beams = (focus.1 - MONORAIL.z).abs() < 320.0;
        if beams { self.monorail(&mut out.plain, cx, ((reach / 64.0).ceil() as i64 + 1).clamp(2, 8)); }
        if self.traffic && self.preset.props && beams && self.ride.as_ref().is_none_or(|r| r.kind() != "monorail") { for c in monorail_cars(seed, focus.0, SEE_TRAFFIC + 100.0, t) { out.part("monorail_car", [c.x, c.y, c.z], c.rot, "#c9c4b5"); } }
        if self.preset.props { put_drops(&mut out.drops, &precipitation(&self.sky, eye, t, self.preset.drops.unwrap_or(260) as f64), self.sky.fall == "snow", if self.fine { 0.5 } else { 1.0 }); }
        self.oddities(&mut out, t);
        out.done()
    }
    /// Strange hours (fiction): a far figure that is gone when the walker comes near, a light that flickers
    /// over a door. Only where the owner switched them on.
    fn oddities(&self, out: &mut Moving, t: f64) {
        const SHADE: Dress = Dress { skin: [0.05, 0.05, 0.06], top: [0.04, 0.04, 0.05], bottom: [0.03, 0.03, 0.04], hair: [0.03; 3], hat: "none", hat_colour: [0.0; 3] };
        for e in &self.strange { match e {
            Strange::Figure { x, z, gone } => { let (x, z) = (*x as f64, *z as f64); if (x - self.me.x).hypot(z - self.me.z) > *gone as f64 { out.figure([x, 0.2, z], (self.me.x - x).atan2(-(self.me.z - z)), &SHADE, 0.0, 1.0, None); } }
            Strange::Flicker { building, rate } => if let Some(b) = self.world.under(self.me.x, self.me.z).buildings.iter().find(|b| b.id == *building) { if self.still || (t * *rate as f64 * 3.0).sin() > 0.2 { solid(&mut out.plain[0], [b.door.0 as f64, (b.h as f64).min(14.0), b.door.1 as f64], [1.4, 1.6, 1.4], [0.9, 0.86, 0.6], 0.0, true); } },
        } }
    }
    /// Looks again at what is strange near the walker.
    pub fn look_strange(&mut self, at: When) {
        self.strange.clear();
        if self.prefs["strange"] != true || self.inside.is_some() { return; }
        let (cx, cz, day) = (chunk_of(self.me.x), chunk_of(self.me.z), at.year * 372 + at.month * 31 + at.day);
        self.strange = (-1..=1).flat_map(|j| (-1..=1).map(move |i| (cx + i, cz + j))).filter_map(|(x, z)| strange_at(&self.world.seed, &self.world.block(x, z), self.hours, day)).collect();
    }
    /// The monorail: two beams on pillars over one street, a platform and a lift at each stop.
    fn monorail(&self, out: &mut Lists, c0: i64, reach: i64) {
        let m = &MONORAIL;
        let rgb = hex_rgb;
        let list = &mut out[0];
        for cx in c0 - reach..=c0 + reach {
            let x = (cx * CHUNK) as f64;
            for side in [-m.side, m.side] { solid(list, [x + 32.0, m.beam, m.z + side], [64.0, m.top - m.beam, 0.6], rgb("#8f97a3"), 0.0, false); }
            for px in [x + 4.0, x + 36.0] { solid(list, [px, 0.0, m.z], [0.6, m.beam, 0.6], rgb("#6b6b70"), 0.0, false); solid(list, [px, m.beam - 0.3, m.z], [0.8, 0.3, 2.0 * m.side + 0.8], rgb("#6b6b70"), 0.0, false); }
            if let Some(stop) = monorail_near(&self.world.seed, self.world.edits.as_ref(), x + 36.0, m.door_z, 1.0) {
                let (dx, dz) = stop.door();
                solid(list, [stop.x, m.beam - 0.6, m.z], [18.0, 0.3, 2.0 * m.side + 3.4], rgb("#55565a"), 0.0, false);
                solid(list, [dx, 0.0, dz - 0.4], [1.1, m.beam - 0.6, 1.1], rgb("#3f6f7a"), 0.0, false);
                solid(list, [dx, 2.2, dz + 0.16], [1.0, 0.45, 0.06], rgb("#c9a7ff"), 0.0, true);
            }
        }
    }
}
/// The part colours of a vehicle: its paint, and the kit's own colours for the rest.
pub fn slots(paint: &str) -> [(&'static str, [f64; 3]); 1] { [("$wall", hex_rgb(paint))] }
fn name_of(p: &Place) -> String { match &p.space { Space::Inside(r) => r.name.clone(), Space::Roof(r) => r.name.clone() } }
fn toward(b: &Building, x: f64, z: f64) -> f64 { (b.x as f64 + b.w as f64 / 2.0 - x).atan2(-(b.z as f64 + b.d as f64 / 2.0 - z)) }
/// Why a building opens nothing, in words.
pub fn closed_reason(b: &Building) -> Option<String> { access_of(b, |id| PANELS.iter().any(|p| p.0 == id)).reason }
/// This moment on the device's own calendar.
pub fn now() -> When { let c = Clock::system(); let t = c.local(c.now()); When { year: t.year().into(), month: i64::from(t.month()) - 1, day: t.day().into(), hour: t.hour().into(), minute: t.minute().into() } }

/// One rectangle of the flat map: west, north, width, depth in metres, and its colour.
pub type Tile = ([f64; 4], u32);
/// The city from above as rectangles (src/ui/city/map2d.mjs), for the flat view and the minimap. None
/// when it is zoomed out past what is worth drawing.
pub fn flat_map(world: &World, (x, z): (f64, f64), half: (f64, f64), selected: Option<&str>, overlay: Option<&Overlay>) -> Option<Vec<Tile>> {
    let (c0, c1) = ((chunk_of(x - half.0), chunk_of(z - half.1)), (chunk_of(x + half.0), chunk_of(z + half.1)));
    if (c1.0 - c0.0 + 1) * (c1.1 - c0.1 + 1) > 900 { return None; }
    let hex = |s: &str| u32::from_str_radix(s.trim_start_matches('#'), 16).unwrap_or(0);
    let mut out = vec![];
    for (cx, cz) in (c0.1..=c1.1).flat_map(|j| (c0.0..=c1.0).map(move |i| (i, j))) {
        let (block, side, road) = (world.block(cx, cz), CHUNK as f64, ROAD as f64);
        let (d, bx, bz) = (district(&block.district_id), cx as f64 * side, cz as f64 * side);
        out.push(([bx, bz, side, side], 0x22252b));
        out.push(([bx + road, bz + road, side - road, side - road], if block.pattern == "park" { 0x2f5238 } else { d.map_or(0x4a4b50, |d| hex(d.ground)) }));
        for b in &block.buildings {
            let asked = overlay.map(|o| o.entries.iter().find(|e| e.building == b.id).map_or(0x3b3e46, |e| hex(e.color)));
            let ink = if selected == Some(b.id.as_str()) { 0xffffff } else if let Some(c) = asked { c } else if opens_of(b).is_some() { d.map_or(0x9fb3e8, |d| hex(d.color)) } else { 0x5d6068 };
            out.push(([b.x as f64, b.z as f64, b.w as f64, b.d as f64], ink));
        }
    }
    Some(out)
}
/// Whether a building's name at (x, y) in a picture w by h stays clear of the corner with the place name
/// and the minimap and of the row of buttons along the bottom.
pub fn label_clear(x: f32, y: f32, h: f32, minimap: bool) -> bool { !(x < 290.0 && y < if minimap { 312.0 } else { 72.0 }) && y < h - 64.0 && y > 20.0 }

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_city::walk::RADIUS;
    const NOON: When = When { year: 2026, month: 5, day: 14, hour: 12, minute: 0 };
    fn city() -> City { City::at(DEFAULT_SEED, NOON) }
    #[test]
    fn blocks_are_built_nearest_first_and_only_once() {
        let mut have: HashMap<At, bool> = HashMap::new();
        let all = missing(|at| have.get(&at).copied(), (3, -2), 3);
        assert_eq!((all.len(), all[0]), (49, ((3, -2), true)));
        assert_eq!(all.iter().filter(|b| b.1).count(), 9, "the block under the camera and its neighbours are drawn in full");
        have.extend(all);
        assert!(missing(|at| have.get(&at).copied(), (3, -2), 3).is_empty());
        let next = missing(|at| have.get(&at).copied(), (4, -2), 3);
        assert_eq!(next.iter().filter(|b| !have.contains_key(&b.0)).count(), 7, "one block on, one new column");
        assert!(next[..7].iter().all(|b| !have.contains_key(&b.0)), "what is not there at all comes first");
    }
    #[test]
    fn far_blocks_are_dropped_behind_the_walker() {
        let w = World::new(DEFAULT_SEED);
        for i in 0..200 { w.block(i, 0); }
        w.trim((199, 0), 0);
        assert_eq!(w.loaded(), 120);
        assert!(w.blocks.borrow().contains_key(&(199, 0)) && !w.blocks.borrow().contains_key(&(0, 0)));
    }
    #[test]
    fn a_block_s_box_holds_all_it_draws() {
        let c = city();
        for at in [(0, 0), (1, 2), (-3, 5)] {
            let (b, lists) = c.build(at, true);
            let side = CHUNK as f64;
            assert!(b.x0 <= at.0 as f64 * side && b.x1 >= (at.0 + 1) as f64 * side && b.low < 0.0, "{b:?}");
            let tallest = lists.iter().flat_map(|l| l.chunks_exact(STRIDE)).map(|i| f64::from(i[1] + i[4])).fold(0.0, f64::max);
            assert!(b.top >= tallest);
        }
    }
    #[test]
    fn a_walker_never_ends_inside_a_wall() {
        let mut c = city();
        let start = (c.me.x, c.me.z);
        for i in 0..1500 { c.me.yaw = f64::from(i / 40) * 1.7; c.step(Input { forward: true, sprint: true, ..Input::default() }, 0.2); assert!(!c.solid(c.me.x, c.me.z, RADIUS), "inside something at {},{}", c.me.x, c.me.z); }
        assert!((c.me.x - start.0).hypot(c.me.z - start.1) > 5.0);
    }
    #[test]
    fn a_door_opens_its_tool_and_its_room_leads_back() {
        let mut c = city();
        let mut rooms = 0;
        for b in directory(DEFAULT_SEED, None) {
            c.go(&Goal::Building(b.clone()));
            assert!(!c.world.solid(c.me.x, c.me.z, RADIUS), "{} has no clear door", b.name);
            c.tool = None; c.travel = None; c.floor = None;
            c.open(&b);
            if let Some(id) = c.tool.take() { assert!(PANELS.iter().any(|p| p.0 == id), "{} opens {id}", b.name); }
            c.enter(&b);
            if c.room().is_some() {
                rooms += 1;
                assert!(!c.solid(c.me.x, c.me.z, RADIUS), "{} puts the walker in the furniture", b.name);
                assert_eq!(c.mode(), Mode::First);
                assert!(c.leave() && c.inside.is_none() && !c.world.solid(c.me.x, c.me.z, RADIUS));
            }
        }
        assert!(rooms > 10, "{rooms} rooms");
    }
    #[test]
    fn a_train_goes_from_the_stairs_to_another_platform() {
        let mut c = city();
        let Some((_, goal)) = c.find("station").into_iter().find(|p| matches!(p.1, Goal::Station(_))) else { panic!("no station with stairs") };
        c.go(&goal);
        c.look_around();
        assert!(matches!(&c.near, Some((Near::Stairs(_), ..))), "{:?}", c.near);
        c.use_near();
        let board = c.room().and_then(|r| { assert!(matches!(r.more, More::Platform(_))); r.points.iter().find(|p| p.kind == "board").cloned() }).expect("a platform has a place to board");
        (c.me.x, c.me.z) = (board.x, board.z);
        c.look_around(); c.use_near();
        let (_, list) = c.rides.take().expect("the trains");
        let was = c.place_name();
        // Some stations lie under a building and have no stairs of their own; this one has.
        let to = list.iter().find(|l| matches!(&l.1, Goal::Platform(s, _) if s.entrance.is_some())).expect("a station with stairs");
        c.go(&to.1);
        c.end_ride(); // the ride can be watched; the use key skips it
        assert!(c.room().is_some() && c.place_name() != was);
        let up = c.room().and_then(|r| r.points.iter().find(|p| matches!(p.to, Some(To::Street(_)))).cloned()).expect("stairs up");
        (c.me.x, c.me.z) = (up.x, up.z);
        c.look_around(); c.use_near();
        assert!(c.inside.is_none());
    }
    #[test]
    fn the_cinematic_look_is_drawn_only_once_it_is_there_and_never_after_a_refusal() {
        let mut c = city();
        let look = |c: &mut City, id: &str| { let p = city_prefs::merge(&c.prefs, &liminal_base::json!({ "preset": id })).unwrap(); c.choose(p); };
        look(&mut c, "auto");
        assert!(c.wants_fine("NVIDIA GeForce RTX 3060") && !c.wants_fine("llvmpipe (LLVM 15)") && !c.wants_fine("") && !c.wants_fine("V3D 4.2"));
        for retired in ["ps1", "ps2"] {
            // The original decoder still reads old files; the native chooser never renders them.
            c.choose(city_prefs::normalize_legacy(&liminal_base::json!({"preset": retired})));
            assert_eq!(c.asked, "auto");
            assert_eq!(c.preset.id, "modern");
            assert_eq!(c.prefs["preset"], retired);
        }
        look(&mut c, "cine");
        assert!(c.wants_fine("llvmpipe (LLVM 15)") && c.preset.id == "modern", "asked for by name it is tried anywhere, and the usual look stands in");
        c.fine = true; c.settle_look();
        assert_eq!(c.preset.id, "cine");
        c.fine = false; c.no_fine = Some("too many pictures".into()); c.settle_look();
        assert!(!c.wants_fine("NVIDIA GeForce RTX 3060") && c.preset.id == "modern");
        look(&mut c, "cine");
        assert!(c.wants_fine("llvmpipe"), "asked for again, it is tried again");
        c.flat = true;
        assert!(!c.wants_fine("NVIDIA"), "the 2D map needs none of it");
    }
    #[test]
    fn the_finer_street_holds_what_the_plain_one_does() {
        let mut c = city();
        c.clock = "night"; c.weather = "rain"; c.air(NOON); c.fine = true;
        let all = c.all_moving((c.me.x, c.me.z), [c.me.x, 1.7, c.me.z], 150.0, 4.0);
        let fine = all.fine.expect("the finer shapes");
        assert!(fine.lists.iter().any(|l| !l.is_empty()) && all.plain.iter().all(Vec::is_empty) && !all.drops.is_empty());
        assert!(!fine.lamps.is_empty(), "cars have their lamps on at night");
    }
    #[test]
    fn strange_hours_are_drawn_only_for_an_owner_who_asked_and_say_they_are_fiction() {
        let mut c = city();
        (c.me.x, c.me.z) = (-3.5 * CHUNK as f64, -3.5 * CHUNK as f64); c.clock = "night";
        let night = |day| When { day, ..NOON };
        c.air(NOON); c.look_strange(night(3));
        assert!(c.strange.is_empty() && !c.place_name().contains("strange"));
        c.prefs["strange"] = true.into();
        let (x, z, gone) = (1..28).find_map(|d| { c.look_strange(night(d)); c.strange.iter().find_map(|e| match e { Strange::Figure { x, z, gone } => Some((*x as f64, *z as f64, *gone as f64)), Strange::Flicker { .. } => None }) }).expect("a figure within a month");
        assert!(c.place_name().ends_with(" · strange hours (fiction)"));
        let drawn = |c: &City| { let mut m = Moving::default(); c.oddities(&mut m, 0.0); m.plain[0].len() };
        c.strange.retain(|e| matches!(e, Strange::Figure { .. })); c.strange.truncate(1);
        (c.me.x, c.me.z) = (x + gone + 1.0, z); assert!(drawn(&c) > 0);
        (c.me.x, c.me.z) = (x + gone - 1.0, z); assert_eq!(drawn(&c), 0, "gone when somebody comes near");
        c.clock = "noon"; c.air(NOON); c.look_strange(NOON);
        assert!(c.strange.is_empty());
    }
    #[test]
    fn the_monorail_sets_down_where_it_can_be_taken_again() {
        let mut c = city();
        for (name, goal) in c.find("monorail") { c.go(&goal); c.look_around(); assert!(matches!(&c.near, Some((Near::Mono(_), _, true))), "{name}: {:?}", c.near); }
    }
    #[test]
    fn the_hour_and_the_weather_change_the_light() {
        let mut c = city();
        c.clock = "night"; c.weather = "rain"; c.air(NOON);
        assert!(c.env.night > 0.9 && c.env.wet > 0.4 && c.sky.words.contains("chosen"));
        let moving = c.moving((c.me.x, c.me.z), [c.me.x, 1.7, c.me.z], 150.0, 4.0);
        c.clock = "noon"; c.weather = "clear"; c.air(NOON);
        assert!(c.env.night < 0.1 && c.env.wet == 0.0);
        assert!(moving[0].len() > c.moving((c.me.x, c.me.z), [c.me.x, 1.7, c.me.z], 150.0, 4.0)[0].len(), "rain falls");
    }
    fn record(state: &str, more: &str) -> Value { liminal_base::js::parse(&format!(r#"{{"agents":[{{"id":"ada","name":"Ada","profession":"Engineer","state":"{state}"}},{{"id":"bo","name":"Bo","profession":"Engineer","state":"working"}}],"projects":[{{"id":"p","name":"Atrium"}}],"tasks":[{{"id":"t","agentId":"bo","projectId":"p","status":"{more}","title":"Lamps"}}],"memories":3}}"#)).unwrap() }
    #[test]
    fn a_ride_is_watched_and_ends_where_it_leads() {
        let mut c = city();
        let (_, goal) = c.find("monorail").remove(0);
        c.go(&goal); c.look_around(); c.use_near();
        let to = c.rides.take().unwrap().1.remove(0);
        c.go(&to.1);
        assert!(c.ride.is_some() && c.say.take().is_some_and(|s| s.contains("skips the ride")));
        let at = (c.me.x, c.me.z);
        c.live(1.0, at, 1.0);
        assert!(c.ride.as_ref().is_some_and(|r| r.y > 6.0) && (c.me.x, c.me.z) != at && !c.step(Input { forward: true, ..Input::default() }, 1.0), "the rider is carried and does not walk");
        c.live(60.0, at, 60.0);
        assert!(c.ride.is_none() && c.say.take().is_some_and(|s| s.contains("no time passed")) && !c.solid(c.me.x, c.me.z, RADIUS));
        // With motion held still there is no ride to watch, only its end.
        c.still = true; c.look_around(); c.use_near();
        let back = c.rides.take().unwrap().1.remove(0);
        c.go(&back.1);
        assert!(c.ride.is_none());
    }
    #[test]
    fn a_train_and_a_lift_carry_the_walker_too() {
        let mut c = city();
        let to = c.find("station").into_iter().find(|p| matches!(p.1, Goal::Station(_))).unwrap();
        c.go(&to.1); c.look_around(); c.use_near();
        let Some(More::Platform(st)) = c.room().map(|r| r.more.clone()) else { panic!("a platform") };
        c.trains(&st, true);
        let next = c.rides.take().unwrap().1.remove(0);
        c.go(&next.1);
        let parts = |c: &City| c.room().unwrap().parts.iter().filter(|p| p.part == "train_carriage").count();
        assert!(c.ride.as_ref().is_some_and(|r| r.kind() == "train") && parts(&c) == 1, "the other carriage is the one the rider is in");
        let tunnel = |c: &City| c.moving((c.me.x, c.me.z), [0.0; 3], 100.0, 0.0)[0].len();
        assert!(tunnel(&c) > 1000);
        c.use_near();
        assert!(c.ride.is_none() && parts(&c) == 2 && c.room().is_some_and(|r| matches!(&r.more, More::Platform(s) if s.id != st.id)));
        let b = directory(DEFAULT_SEED, None).into_iter().find(|b| b.id == "central.admin-tower").unwrap();
        c.leave(); c.enter(&b);
        let up = c.room().unwrap().points.iter().find(|p| matches!(p.to, Some(To::Roof(_)))).cloned().unwrap();
        c.follow(&up);
        assert!(c.ride.as_ref().is_some_and(|r| r.kind() == "lift"));
        c.live(60.0, (0.0, 0.0), 1.0);
        assert!(c.on_roof() && c.ride.is_none());
    }
    #[test]
    fn an_agent_walks_only_when_its_record_changes() {
        let mut c = city();
        c.read(record("working", "running"), &Value::Null, 1000.0);
        let was = c.where_is(&c.people[0]);
        c.live(5.0, (c.me.x, c.me.z), 5.0);
        assert_eq!(c.where_is(&c.people[0]), was);
        c.read(record("idle", "running"), &Value::Null, 2000.0);
        let now = c.where_is(&c.people[0]);
        assert!((now.x, now.z) == (was.x, was.z) && now.inside, "it starts from its seat");
        c.live(3.0, (c.me.x, c.me.z), 8.0);
        assert!(c.where_is(&c.people[0]).stride > 0.0);
        c.live(500.0, (c.me.x, c.me.z), 9.0);
        let end = c.where_is(&c.people[0]);
        assert!(!end.inside && (end.x, end.z) == (c.people[0].place.x, c.people[0].place.z));
    }
    #[test]
    fn the_map_answers_a_question_and_a_sign_says_what_was_recorded() {
        let mut c = city();
        c.read(record("idle", "running"), &Value::Null, 1000.0);
        assert!(c.record.overlay.is_none());
        let mut p = c.prefs.clone(); p["overlay"] = "projects".into(); p["fov"] = 90.into(); p["preset"] = "cine".into();
        c.choose(p);
        assert_eq!((c.record.overlay.as_ref().map(|o| o.entries.len()), c.fov, c.preset.id), (Some(1), 90.0, "modern"));
        let lab = directory(DEFAULT_SEED, None).into_iter().find(|b| b.kind == "research_lab").unwrap();
        assert!(c.scenes(&lab).iter().any(|s| s.on && s.line == "Open tasks: Atrium (1)."));
        c.read(record("idle", "done"), &Value::Null, 2000.0);
        assert!(!c.scenes(&lab).iter().any(|s| s.on) && c.record.overlay.as_ref().is_some_and(|o| o.entries.is_empty()));
    }
    #[test]
    fn the_folk_answer_and_the_saved_city_is_drawn() {
        let mut c = city();
        for i in 0..40 { c.live(0.1, (c.me.x, c.me.z), f64::from(i) * 0.1); }
        assert!(c.life.crowd.people.len() > 5);
        let id = c.life.crowd.people[0].p.id.clone();
        c.say_hello(&id);
        assert!(c.say.take().is_some_and(|s| s.ends_with("(scenery: a written line)")));
        let edits = liminal_city::schema::valid_edits(Some(&liminal_base::json!({ "buildings": [], "overrides": { "central.city-hall": { "name": "Mine" } }, "removed": [], "theme": "noir" }))).unwrap();
        c.open_saved(DEFAULT_SEED, edits);
        assert!(c.find("mine").iter().any(|p| p.0 == "Mine") && c.life.crowd.people.is_empty());
        c.passers = false; c.live(0.1, (c.me.x, c.me.z), 9.0);
        assert!(c.life.crowd.people.is_empty());
    }
    #[test]
    fn nobody_is_drawn_as_an_agent_without_a_record() { assert!(city().people.is_empty() && city().people_names((SPAWN.0, SPAWN.1)).is_empty()); }
    #[test]
    fn the_flat_map_stops_when_it_is_too_far_out() {
        let w = World::new(DEFAULT_SEED);
        assert!(flat_map(&w, (0.0, 0.0), (200.0, 100.0), None, None).is_some_and(|t| t.len() > 60));
        assert!(flat_map(&w, (0.0, 0.0), (4000.0, 4000.0), None, None).is_none());
    }
}
