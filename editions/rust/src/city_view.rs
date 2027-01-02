//! The city in the window (src/ui/city/view.mjs, hud.mjs and map2d.mjs): its picture, its flat map,
//! names, the button for what is within reach, the travel list and a building's card. What happens on
//! a key or a press is decided in `city.rs` and `city_life.rs`; a building's tool is opened by `App::open_tool` alone.
use crate::app::{ink, App, PAPER, QUIET};
use crate::city::{chunk_of, closed_reason, flat_map, label_clear, missing, At, City, Goal, Mode, NATIVE_RASTER_FALLBACK};
use crate::cine::{Cine, FineSet, PrepStage, PrepTiming, Shot};
use crate::gpu::{picture_size, Air, Gpu, Look, Set};
use crate::maps::{edged, no_card};
use crate::safe_start::SAFE_CITY;
use crate::view3d::{city_eye, Eye};
use eframe::egui_wgpu::RenderState;
use eframe::egui::{self, TextureId, pos2, vec2, Align2, Color32, FontId, Key, Pos2, Rect, RichText, Sense};
use liminal_city::atmosphere::{CLOCKS, WEATHERS};
use liminal_city::live::Pulse;
use liminal_city::records::{record_of, Record, Sources};
use liminal_city::scenes::OVERLAYS;
use liminal_core::city_model::Mesh;
use liminal_core::city_prefs;
use liminal_core::city_store::CityStore;
use crate::city_life::now_ms;
use crate::session::Desk;
use liminal_city::districts::{district_bounds, districts, CHUNK};
use liminal_city::cine::{build::{fine_room, Made}, detail::{beat_of, draws_in_software, worth_trying, Detail}};
use liminal_city::scene::{build_room, preset, presets, AUTO};
use liminal_city::spaces::Space;
use liminal_city::transit::{monorail_stops, route_to, MONORAIL};
use liminal_city::types::{opens_of, type_of};
use liminal_city::walk::Input;
use liminal_core::reading::{text, Reading};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// How long one frame may spend on building blocks. At least one is built, so the city always arrives.
const BUILD: Duration = Duration::from_millis(6);
/// Opt-in, bounded CPU stage timing for a disposable interactive city session.
/// Does not time GPU completion, change budgets, force frames or write profile data.
struct CityTiming {
    start: Option<Instant>, frames: u32, preparing: u32, overlap: u32, overlap_over_16667: u32,
    fine_frames: u32, built: usize, max_prep_us: u128, max_build_us: u128,
    max_overlap_us: u128, sum_prep_us: u128, sum_build_us: u128,
    setup: PrepTiming,
}
impl CityTiming {
    fn requested() -> Option<Self> {
        if std::env::var_os("LIMINAL_CITY_TIMINGS").as_deref() != Some(std::ffi::OsStr::new("1")) || std::env::var_os("LIMINAL_NATIVE_PROFILE").is_none() { return None; }
        Some(Self::new())
    }
    fn new() -> Self {
        Self { start: None, frames: 0, preparing: 0, overlap: 0, overlap_over_16667: 0, fine_frames: 0, built: 0,
            max_prep_us: 0, max_build_us: 0, max_overlap_us: 0, sum_prep_us: 0, sum_build_us: 0, setup: PrepTiming::default() }
    }
    fn begin(&mut self, now: Instant) { self.start.get_or_insert(now); }
    fn sample(&mut self, preparing: bool, prep: Duration, built: usize, build: Duration, fine: bool) {
        self.frames += 1;
        self.preparing += preparing as u32;
        self.fine_frames += fine as u32;
        self.built += built;
        let (prep, build) = (prep.as_micros(), build.as_micros());
        self.sum_prep_us += prep; self.sum_build_us += build;
        self.max_prep_us = self.max_prep_us.max(prep); self.max_build_us = self.max_build_us.max(build);
        if preparing && built > 0 {
            self.overlap += 1;
            let sum = prep + build;
            self.max_overlap_us = self.max_overlap_us.max(sum);
            self.overlap_over_16667 += (sum > 16_667) as u32;
        }
    }
    fn finished(&self, now: Instant) -> bool { self.frames >= 240 || self.start.is_some_and(|start| now.saturating_duration_since(start) >= Duration::from_secs(45)) }
    fn report(&self, state: &RenderState, c: &City, rect: Rect, waiting: usize) {
        let a = state.adapter.get_info();
        println!("CITY_TIMINGS adapter={:?} backend={:?} device_type={:?} driver={:?} driver_info={:?} preset={} shown={} viewport_points={}x{} frames={} preparing={} overlap={} overlap_over_16667={} fine_frames={} blocks={} waiting={} max_prep_us={} max_build_us={} max_overlap_us={} sum_prep_us={} sum_build_us={}",
            a.name, a.backend, a.device_type, a.driver, a.driver_info, c.asked, c.preset.id, rect.width(), rect.height(),
            self.frames, self.preparing, self.overlap, self.overlap_over_16667, self.fine_frames, self.built, waiting, self.max_prep_us, self.max_build_us, self.max_overlap_us, self.sum_prep_us, self.sum_build_us);
        self.setup.report();
    }
}
/// The Cinematic look as it is made, drawn and judged here.
#[derive(Default)]
struct Fine { cine: Option<Cine>, set: FineSet, room: FineSet, detail: Option<Detail>, /** How long the last frames of a lighter look took. */ beats: Vec<f64>, waited: f64, told: bool, /** The frame before asked for this one at once, so the time between them says how fast this device is. */ ran: bool, /** Frames still to draw of a picture that stands still: it settles over a few. */ settle: u32, from: [f32; 16] }
pub struct CityView { fine: Fine, city: City, set: Set, room: Set, look: (&'static str, &'static str), read: Option<(usize, u64)>, /** The saved city drawn now: its world and revision. */ saved: Option<(String, i64)>, /** The triangles of the imported models that stand in it, until they are with the renderer. */ meshes: Option<Vec<(String, Mesh)>>, /** What is on record about the agent whose card is open. */ about: Option<(String, Record)>, /** The words of a layout that is walked and not kept, in place of the saved city. */ visit: Option<String>, measured: crate::measured::Measured, /** The PCI number of the maker of the card this window draws with. */ maker: Option<u32>, pub waiting: usize, timing: Option<CityTiming> }
impl Default for CityView { fn default() -> Self { Self { fine: Fine::default(), city: City::new(), set: Set::default(), room: Set::default(), look: ("", ""), read: None, saved: None, meshes: None, about: None, visit: None, measured: Default::default(), maker: None, waiting: 1, timing: CityTiming::requested() } } }

impl CityView {
    /// The saved city is read again where there is one, else the city as it is generated.
    fn leave_layout(&mut self) { self.visit = None; self.saved = None; self.read = None; self.city.open_saved(liminal_city::DEFAULT_SEED, Default::default()); self.city.world.edits = None; self.rebuild(); }
    /** Where the walker of the saved city stands. In a layout that is only visited, nothing is placed. */ pub fn here(&self) -> Option<crate::panels::Here> { self.visit.is_none().then(|| self.city.here()) }
}
/// The models that stand in the saved city. Each is read and checked again from the stored file; one that
/// cannot be read, or that this world does not have, is not drawn.
fn models_of(d: &Desk, c: &mut City) -> Option<Vec<(String, Mesh)>> {
    let placed: std::collections::BTreeSet<String> = c.world.edits.iter().flat_map(|e| &e.models).map(|m| m.asset.clone()).collect();
    let store = CityStore::of(d.stores().layout.db(), d.clock.clone()).ok()?;
    let out: Vec<_> = placed.into_iter().filter_map(|id| { let m = store.model_mesh(&id.as_str().into()).ok()?; Some((id, m)) }).collect();
    c.world.models = out.iter().map(|(id, m)| (id.clone(), m.size)).collect();
    Some(out)
}
/// The world's own record as the city reads it: the harness state, with what the original adds to it.
pub(crate) fn whole_record(d: &Desk) -> liminal_base::Res<Value> {
    let h = d.harness();
    let mut state = h.state()?;
    state["professions"] = Value::Object(liminal_harness::avatar::PROFESSIONS.iter().map(|p| (p.0.to_owned(), json!(p.1))).collect());
    let off = h.db().all("SELECT id FROM agents WHERE suspended_at IS NOT NULL", &[])?;
    for a in state["agents"].as_array_mut().into_iter().flatten() { a["suspended"] = json!(off.iter().any(|o| o["id"] == a["id"])); }
    Ok(state)
}
/// What the card of an agent is read from. A part that could not be read is left null, and the card says so.
fn about(d: Option<&Desk>, state: &Value, id: &str) -> Option<Record> {
    let part = |f: fn(&liminal_harness::Harness) -> liminal_base::Res<Value>| d.and_then(|d| f(d.harness()).ok()).unwrap_or(Value::Null);
    let (personnel, classes) = (part(|h| Ok(json!({ "files": h.personnel_files()? }))), part(liminal_harness::Harness::classes));
    let treasury = part(|h| Ok(json!({ "limits": h.spend_limits()?, "report": h.treasury_report()? })));
    record_of(id, Sources { state, personnel: &personnel, classes: &classes, treasury: &treasury })
}
/// The agents of a reading as the city's own record of them. Nothing is added that is not in it.
fn record(r: &Reading) -> Value {
    let parsed = |s: &str| serde_json::from_str::<Value>(s).unwrap_or(Value::Null);
    let of = |r: &liminal_base::Map<String, Value>, k: &str| r.get(k).cloned().unwrap_or(Value::Null);
    json!({
        "agents": r.agents.iter().map(|a| json!({ "id": text(a, "id"), "name": text(a, "name"), "profession": text(a, "profession"), "state": text(a, "state"), "avatar": parsed(text(a, "avatar")), "scripted": liminal_harness::providers::is_scripted(&parsed(text(a, "provider"))), "suspended": a.get("suspended_at").is_some_and(|v| !v.is_null()) })).collect::<Vec<_>>(),
        "tasks": r.tasks.iter().map(|t| json!({ "agentId": of(t, "agent_id"), "status": of(t, "status"), "title": of(t, "title") })).collect::<Vec<_>>(),
    })
}
impl CityView {
    /// Every block is built again: its light, its look or the city itself changed.
    fn rebuild(&mut self) { self.set.drop_blocks(|_| false); self.fine.set.drop_blocks(|_| false); }
    /// A record changed, not the city. Only blocks whose effective facade light has changed
    /// are discarded. Geometry, rooms, models, quality and full invalidation are otherwise unchanged.
    fn relight(&mut self, before: Option<&Pulse>) {
        if before == self.city.record.pulse.as_ref() { return; }
        let shares = std::cell::RefCell::new(std::collections::HashMap::new());
        let city = &self.city;
        let keep = |at| city.block_lights_match(at, before, &mut shares.borrow_mut());
        self.set.drop_blocks(&keep);
        self.fine.set.drop_blocks(keep);
    }
    /// The Cinematic look gives back its largest pictures while something else is shown.
    pub(crate) fn rest(&mut self) { if let Some(c) = &mut self.fine.cine { c.rest(); } self.fine.ran = false; }
    /// Takes up the Cinematic look once it is made, and lets it go when another is chosen. A device may be
    /// slow to make it or not able to draw it at all: until it is ready, or for good, the city keeps the look it has.
    fn ready_look(&mut self, state: &RenderState, dt: f64, shot: bool) {
        let card = state.adapter.get_info().name;
        let want = self.city.wants_fine(&card);
        if want == self.city.fine { if !want && dt > 0.0 && self.fine.ran { self.fine.beats.push(dt); if self.fine.beats.len() > 48 { self.fine.beats.remove(0); } } return; }
        if want {
            let setup = if shot { None } else { self.timing.as_mut().map(|t| &mut t.setup) };
            let made = match &mut self.fine.cine {
                Some(c) => c.make(state, shot, setup),
                // A processor that draws everything itself gets smaller surfaces: they are made in seconds, not minutes.
                None => {
                    let began = setup.is_some().then(Instant::now);
                    let result = Cine::new(state, if draws_in_software(&card) == Some(false) { 1024 } else { 256 });
                    if let (Some(t), Some(began)) = (setup, began) { t.record(PrepStage::Initial, began.elapsed()); }
                    result.map(|c| { self.fine.cine = Some(c); false })
                }
            };
            match made {
                Ok(true) => self.fine.detail = Some(Detail::new(4, if worth_trying(&card) { 2 } else { 0 }, beat_of(&self.fine.beats).unwrap_or(1.0 / 60.0))),
                Ok(false) => {
                    self.fine.waited += dt;
                    if self.fine.waited > 5.0 && !self.fine.told { self.fine.told = true; self.city.say = Some("Cinematic is being made ready for this device. This can take a minute; the city stays as it is until then.".into()); }
                    return;
                }
                Err(e) => { self.refuse(e); return; }
            }
        } else { self.rest(); self.fine.beats.clear(); }
        self.city.fine = want;
        self.changed();
    }
    fn changed(&mut self) { self.city.settle_look(); self.rebuild(); self.fine.ran = false; if let Some(i) = &self.city.inside { i.shown.set(false); } }
    /// This device cannot draw it. Whoever asked for the look by name is told, with the reason it gave.
    fn refuse(&mut self, why: String) {
        self.fine.cine = None; self.city.fine = false;
        if self.city.asked != AUTO { self.city.say = Some(format!("The Cinematic look cannot be drawn on this device, so the city is drawn as {}. ({why})", preset(NATIVE_RASTER_FALLBACK).map_or("", |p| p.label))); }
        self.city.no_fine = Some(why);
        self.changed();
    }
    /// The Cinematic picture of this moment, or nothing where the device refused it halfway.
    fn draw_fine(&mut self, state: &RenderState, rect: Rect, ppp: f32, eye: &Eye, focus: (f64, f64), half: f64, seconds: f64, dt: f64, shot: bool) -> Option<TextureId> {
        let (c, f) = (&self.city, &mut self.fine);
        let level = if shot { 3 } else { f.detail.as_mut().map_or(0, |d| d.frame(if f.ran { dt } else { 0.0 })) };
        let moving = c.all_moving(focus, eye.at.map(f64::from), half, seconds);
        let none = Made::default();
        let made = moving.fine.as_deref().unwrap_or(&none);
        let (p, top) = (c.preset, c.mode() == Mode::Top);
        let scale = ppp.min(p.dpr.unwrap_or(1.0) as f32).min(p.lines as f32 / rect.height().max(1.0));
        let shot = Shot {
            eye, half: c.mode().from_above().then_some(half as f32), focus, aspect: rect.width() / rect.height().max(1.0), zoom: (0.5 / (c.fov * std::f64::consts::PI / 360.0).tan()) as f32,
            // The map from above is for reading, whatever the hour.
            hours: if top { c.hours.clamp(9.0, 16.0) } else { c.hours }, sky: (!top).then_some(&c.sky), theme: Some(c.theme()),
            indoor: c.room().map(|r| ([r.w as f32, r.h as f32, r.d as f32], r.wall)), lamps: &made.lamps, time: if c.still { 0.0 } else { seconds as f32 }, now: seconds, level,
        };
        let set = if c.room().is_some() { &mut f.room } else { &mut f.set };
        set.live(state, made, &moving.drops);
        let drawn = f.cine.as_mut()?.draw(state, set, picture_size((rect.width(), rect.height()), 0, scale), &shot);
        // A picture that stands still is drawn a few times more, until it has settled.
        let from = eye.flat();
        if from != f.from || self.waiting > 0 { f.from = from; f.settle = 24; } else { f.settle = f.settle.saturating_sub(1); }
        match drawn {
            Err(e) => { self.refuse(e); None }
            Ok(image) => {
                if self.city.asked == AUTO && f.detail.as_ref().is_some_and(Detail::too_much) {
                    let label = preset(NATIVE_RASTER_FALLBACK).map_or("", |p| p.label);
                    self.city.no_fine = Some("it was too slow".into()); // the next frame goes back
                    self.city.say = Some(format!("Cinematic was too slow on this device, so the city is drawn as {label} again."));
                }
                Some(image)
            }
        }
    }
}
impl App {
    pub(crate) fn city(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        let mut v = self.city.take().unwrap_or_default();
        v.maker = frame.wgpu_render_state().map(|s| s.adapter.get_info().vendor);
        self.city_read(&mut v);
        // A picture may begin at a building's door, or inside it.
        let place = self.start.city.as_mut().and_then(|c| c.as_object_mut()).and_then(|c| c.remove("inside").map(|b| (b, true)).or_else(|| c.remove("go").map(|b| (b, false))));
        if let Some((id, inside)) = place { match liminal_city::generate::building_by_id(&v.city.world.seed, v.city.world.edits.as_ref(), id.as_str().unwrap_or("")) { Some(b) => if inside { v.city.enter(&b); } else { v.city.go(&Goal::Building(b)); }, None => self.say = "That building is not in this city.".into() } }
        let seconds = ui.input(|i| i.time);
        if let Some(words) = v.visit.clone() { ui.horizontal_wrapped(|ui| { ui.label(RichText::new(words).color(ink(0xffc999))); if ui.button("Back to your own city").clicked() { v.leave_layout(); self.city_read(&mut v); } }); }
        if let Some(change) = bar(ui, &mut v.city) { self.city_choose(&mut v.city, &change); }
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        keys(ui, &mut v.city);
        if v.city.air_due(seconds) { v.rebuild(); }
        let focus = v.city.camera(1.0).1;
        v.city.live(ui.input(|i| f64::from(i.stable_dt.min(0.1))), focus, seconds);
        v.city.look_around();
        if v.city.flat { self.city_flat(ui, &mut v, rect, &r); } else { self.city_solid(ui, frame, &mut v, rect, &r, seconds); }
        if v.city.who.as_ref() != v.about.as_ref().map(|a| &a.0) { v.about = v.city.who.clone().and_then(|id| Some((id.clone(), about(self.desk.as_ref(), &v.city.record.state, &id)?))); }
        hud(ui, &mut v, rect);
        if let Some(id) = v.city.found.take() { if let Some(d) = self.desk.as_ref().filter(|d| !d.look && v.visit.is_none()) { if CityStore::of(d.stores().layout.db(), d.clock.clone()).and_then(|c| c.found(&id.into())).is_ok() { v.city.say = Some("You found an unmarked passage. It is kept with this world's city.".into()); } } }
        if let Some(words) = v.city.say.take() { self.say = words; }
        if let Some(id) = v.city.tool.take() { self.open_tool(&id); }
        if let Some(id) = v.city.floor.take() { self.go(&id); self.view = crate::app::View::Flat; }
        self.city = Some(v);
    }
    /// Walks a city layout as its file has it, for this visit: nothing is saved and the saved city stays as
    /// it is (city.gd of the Godot 3D edition). What the reader leaves out is said.
    pub(crate) fn visit_layout(&mut self, path: &str) -> liminal_base::Res<String> {
        let words = "Choose a city layout file under 512 KB. The city is unchanged.";
        let Some(bytes) = liminal_core::chosen_file::read_chosen(&crate::panels::typed_file(path)?, liminal_city::schema::limit("importBytes") as u64) else { liminal_base::fail!("{words}") };
        let Ok(text) = String::from_utf8(bytes) else { liminal_base::fail!("That file is not text. The city is unchanged.") };
        let read = liminal_worlds::city_gen::read_layout(&text).map_err(|e| liminal_base::Fail(format!("Layout not loaded: {e} The city is unchanged.")))?;
        let edits = read.drawn().map_err(|e| liminal_base::Fail(format!("Layout not loaded: {e} The city is unchanged.")))?;
        let left = read.skipped.iter().sum::<usize>();
        let words = format!("Layout “{}”, for this visit only: {} placed, {} changed, {} removed.{}", read.name, edits.buildings.len(), edits.overrides.len(), edits.removed.list().len(), if left == 0 { "" } else { " Models, workplaces, homes and outfits in it are not shown." });
        let mut v = self.city.take().unwrap_or_default();
        self.city_read(&mut v);
        v.city.world.models.clear(); v.meshes = Some(vec![]);
        v.city.open_saved(&read.seed, edits);
        v.rebuild();
        (v.saved, v.visit) = (None, Some(words.clone()));
        self.city = Some(v);
        Ok(words)
    }
    /// Reads the saved choices, the saved city and the record again when something may have changed.
    fn city_read(&mut self, v: &mut CityView) {
        let stamp = (self.revision, self.desk.as_ref().map_or(0, |d| d.stamp));
        // The record is read when it changed, and with the computer's own numbers every quarter minute.
        let due = v.measured.due();
        if v.read == Some(stamp) && !due { return; }
        v.read = Some(stamp);
        if let Some(d) = &self.desk {
            let mut prefs = city_prefs::load(&d.root);
            let asked = self.start.city.clone().map(|mut c| { if let Some(c) = c.as_object_mut() { c.remove("inside"); c.remove("go"); } c });
            if let Some(asked) = &asked { match city_prefs::merge(&prefs, asked) { Ok(p) => prefs = p, Err(e) => v.city.say = Some(e.0) } } // for a picture of it; never kept
            if d.safe { prefs["preset"] = "flat".into(); } // the lightest, and never saved
            if v.city.prefs != prefs { let still = v.city.still; v.city.choose(prefs); v.city.still = still; v.rebuild(); }
            if v.city.outside != d.sky.now { v.city.outside = d.sky.now; v.city.air_soon(); }
            if v.visit.is_none() { match CityStore::of(d.stores().layout.db(), d.clock.clone()).and_then(|c| c.read()) {
                Ok(s) => { let key = (d.world().to_owned(), s.revision); if v.saved.as_ref() != Some(&key) { v.saved = Some(key); v.city.open_saved(&s.seed, s.edits); v.rebuild(); v.meshes = models_of(d, &mut v.city); } }
                Err(e) => if v.saved.is_some() || v.city.world.edits.is_none() { v.city.say = Some(e.0); }
            } }
        }
        let state = match &self.desk { Some(d) => whole_record(d).unwrap_or(Value::Null), None => self.reading.as_ref().map_or(Value::Null, record) };
        let was = v.city.record.pulse.clone();
        let machine = v.measured.take(self.desk.as_ref(), now_ms() as i64, v.maker);
        v.city.read(state, &machine, now_ms());
        v.relight(was.as_ref()); // windows are lit by what was recorded
        v.about = None;
    }
    /// A choice made in the view: checked, shown at once and kept for this computer where there is a profile.
    fn city_choose(&mut self, c: &mut City, change: &Value) {
        let safe = self.desk.as_ref().is_some_and(|d| d.safe);
        if safe && !change["preset"].is_null() { c.say = Some(SAFE_CITY.into()); return; }
        match city_prefs::merge(&c.prefs, change) {
            Ok(next) => {
                let kept = match &self.desk { Some(d) if !d.look => { let mut n = next.clone(); if safe { n["preset"] = city_prefs::load(&d.root)["preset"].clone(); } city_prefs::save(&d.root, &n).map(|_| ()) } _ => Ok(()) };
                if let Err(e) = kept { c.say = Some(format!("Shown, but not kept: {e}")); }
                c.choose(next);
            }
            Err(e) => c.say = Some(e.0),
        }
    }
    /// Something City Hall asked the view for: "city:go:<building>", "city:open:<building>", "city:agent:<id>", "city:about:<id>", "city:play" or "city:".
    pub(crate) fn to_city(&mut self, what: &str) -> bool {
        let Some(what) = what.strip_prefix("city:") else { return false };
        let mut v = self.city.take().unwrap_or_default();
        self.city_read(&mut v);
        match what.split_once(':') {
            Some(("go", id)) => match liminal_city::generate::building_by_id(&v.city.world.seed, v.city.world.edits.as_ref(), id) { Some(b) => v.city.go(&Goal::Building(b)), None => self.say = "That building is not in this city.".into() },
            Some(("open", id)) => match liminal_city::generate::building_by_id(&v.city.world.seed, v.city.world.edits.as_ref(), id) { Some(b) => v.city.open(&b), None => self.say = "That building is not in this city.".into() },
            Some(("agent", id)) => v.city.go_to_agent(id),
            Some(("about", id)) => v.city.who = Some(id.into()),
            _ => if what == "play" { v.city.play(); },
        }
        if let Some(words) = v.city.say.take() { self.say = words; }
        self.city = Some(v);
        self.view = crate::app::View::City;
        true
    }
    fn city_solid(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame, v: &mut CityView, rect: Rect, r: &egui::Response, seconds: f64) {
        let Some(state) = frame.wgpu_render_state().cloned() else { v.city.flat = true; v.waiting = 0; no_card(ui, rect, "The city's 2D map still works."); return };
        let aspect = rect.width() / rect.height().max(1.0);
        let at = |p: Pos2| ((p.x - rect.center().x) / rect.width() * 2.0, (rect.center().y - p.y) / rect.height() * 2.0);
        let (dt, shot) = (ui.input(|i| f64::from(i.unstable_dt)), self.start.shot.is_some());
        // A screenshot deliberately takes another setup path and is never sampled.
        let measure = !shot && v.timing.is_some();
        let preparing = measure && !v.city.fine && v.city.wants_fine(&state.adapter.get_info().name);
        let prep_start = measure.then(Instant::now);
        if let (Some(t), Some(began)) = (&mut v.timing, prep_start) { t.begin(began); }
        v.ready_look(&state, dt, shot);
        let prep_time = prep_start.map_or(Duration::ZERO, |t| t.elapsed());
        let (mut measured_blocks, mut build_time) = (0, Duration::ZERO);
        let c = &mut v.city;
        let eye_of = |c: &City| { let (camera, focus, reach) = c.camera(aspect); let far = (reach as f32 + 1.5) * CHUNK as f32; (city_eye(camera, (focus.0 as f32, focus.1 as f32), aspect, if c.room().is_some() { 120.0 } else { far }, c.fov as f32), focus, reach) };
        if r.dragged() {
            let d = r.drag_delta();
            if c.mode().from_above() {
                // What was under the pointer stays under it.
                let eye = eye_of(c).0;
                if let Some(p) = r.interact_pointer_pos() { let (a, b) = (at(p - d), at(p)); if let (Some(a), Some(b)) = (eye.ground_at(a.0, a.1), eye.ground_at(b.0, b.1)) { c.pan.0 += f64::from(a.0 - b.0); c.pan.1 += f64::from(a.1 - b.1); } }
            } else { c.look(f64::from(d.x) * 0.005, f64::from(d.y) * -0.004); }
        }
        if r.hovered() { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { c.closer((-w / 300.0).exp()); } }
        let (mut eye, focus, reach) = eye_of(c);
        eye.fog_scale *= c.preset.fog as f32;
        if r.clicked() && c.mode().from_above() { if let Some((x, z)) = r.interact_pointer_pos().and_then(|p| { let (x, y) = at(p); eye.ground_at(x, y) }) { c.card = c.world.pick(f64::from(x), f64::from(z)); } }
        let gpu = self.gpu.get_or_insert_with(|| Gpu::new(&state.device));
        let indoors = c.room().is_some();
        let look = (c.preset.id, c.season);
        if v.look != look { v.rebuild(); v.look = look; }
        let c = &mut v.city;
        if let Some(i) = &c.inside { if let (Space::Inside(room), false) = (&i.place.space, i.shown.replace(true)) { if c.fine { v.fine.room.fix(&state.device, &fine_room(room)); } else { v.room.fix(&state.device, &build_room(room)); } } }
        if !indoors {
            // Blocks are built around the walker, the nearest first, a few a frame, and dropped behind.
            let middle: At = (chunk_of(focus.0), chunk_of(focus.1));
            let list = missing(|id| if c.fine { v.fine.set.has(id) } else { v.set.has(id) }, middle, reach);
            let (from, mut done) = (Instant::now(), 0);
            for (id, full) in &list {
                if done > 0 && from.elapsed() > BUILD { break; }
                if c.fine { let (bounds, made) = c.build_fine(*id, *full); v.fine.set.block(&state.device, *id, *full, bounds, &made); }
                else { let (bounds, lists) = c.build(*id, *full); v.set.block(&state.device, *id, *full, bounds, &lists); }
                done += 1;
            }
            if measure && done > 0 { measured_blocks = done; build_time = from.elapsed(); }
            v.waiting = list.len() - done;
            let near = |(x, z): At| (x - middle.0).abs().max((z - middle.1).abs()) <= reach + 1;
            v.set.drop_blocks(near);
            v.fine.set.drop_blocks(near);
            c.world.trim(middle, ((2 * reach + 3) * (2 * reach + 3)) as usize);
        } else { v.waiting = 0; }
        if let Some(list) = v.meshes.take() {
            for (id, m) in &list { v.set.models.add(&state.device, id, m); }
            v.set.models.stand(&state.device, &c.world.models_stand());
        }
        let half = if c.mode().from_above() { f64::from(c.zoom) } else { 150.0 };
        let ppp = ui.ctx().pixels_per_point();
        let image = if c.fine { v.draw_fine(&state, rect, ppp, &eye, focus, half, seconds, dt, shot) } else {
            let set = if indoors { &mut v.room } else { &mut v.set };
            set.live(&state, &c.moving(focus, eye.at.map(f64::from), half, seconds));
            let p = c.preset;
            let size = picture_size((rect.width(), rect.height()), p.height as u32, ppp.min(p.dpr.unwrap_or(1.0) as f32));
            Some(gpu.draw(&state, set, size, &eye, &Air::from(c.light()), Look { dither: p.dither, windows: p.windows, snap: p.snap, smooth: p.smooth }, if c.still { 0.0 } else { seconds as f32 }))
        };
        if shot && v.city.wants_fine(&state.adapter.get_info().name) && !v.city.fine { v.waiting = v.waiting.max(1); } // the picture waits for the look
        let c = &mut v.city;
        let p = c.preset;
        let paint = ui.painter().with_clip_rect(rect);
        if let Some(image) = image { paint.image(image, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE); }
        if c.labels {
            let page = |q: (f32, f32)| pos2(rect.center().x + q.0 * rect.width() / 2.0, rect.center().y - q.1 * rect.height() / 2.0);
            let seen = |q: [f32; 3]| eye.project(q).filter(|q| q.0.abs() < 1.0 && q.1.abs() < 1.0).map(page);
            for (at, words) in c.people_names(focus) { if let Some(q) = seen(at) { edged(&paint, q, Align2::CENTER_BOTTOM, &words, FontId::proportional(12.0), ink(0xbaf4d1)); } }
            for (at, words, near) in c.words() { if let Some(q) = seen(at) { edged(&paint, q, Align2::CENTER_BOTTOM, &words, FontId::proportional(if near { 15.0 } else { 12.0 }), ink(PAPER)); } }
            if !indoors {
                let mut taken: Vec<Rect> = vec![];
                for b in c.world.signs(focus.0, focus.1, if c.mode().from_above() { (half * 2.0).min(400.0) } else { 150.0 }).iter().take(p.labels as usize) {
                    let Some(q) = seen([(b.x as f64 + b.w as f64 / 2.0) as f32, b.h.min(30) as f32 + 3.0, (b.z as f64 + b.d as f64 / 2.0) as f32]) else { continue };
                    if !label_clear(q.x - rect.left(), q.y - rect.top(), rect.height(), true) { continue; }
                    let words = paint.layout_no_wrap(c.scenes(b).into_iter().filter(|s| s.on).find_map(|s| s.short).map_or_else(|| b.name.clone(), |s| format!("{} · {s}", b.name)), FontId::proportional(12.0), Color32::PLACEHOLDER);
                    let plate = Rect::from_center_size(q - vec2(0.0, words.size().y / 2.0), words.size() + vec2(10.0, 4.0));
                    // The nearer name is read; one that would lie over it is left out.
                    if taken.iter().any(|t| t.intersects(plate)) { continue; }
                    paint.rect_filled(plate, 4.0, Color32::from_rgba_unmultiplied(10, 12, 18, 200));
                    paint.galley(plate.min + vec2(5.0, 2.0), words, ink(if opens_of(b).is_some() { 0xffe7a8 } else { 0xc7cad3 }));
                    taken.push(plate);
                }
            }
        }
        if measure {
            if let Some(t) = &mut v.timing {
                t.sample(preparing, prep_time, measured_blocks, build_time, c.fine);
                if t.finished(Instant::now()) { t.report(&state, c, rect, v.waiting); v.timing = None; }
            }
        }
        v.fine.ran = !c.still;
        if v.waiting > 0 || !c.still || image.is_none() || c.fine && v.fine.settle > 0 || !c.fine && c.wants_fine(&state.adapter.get_info().name) { ui.ctx().request_repaint(); }
    }
    fn city_flat(&mut self, ui: &mut egui::Ui, v: &mut CityView, rect: Rect, r: &egui::Response) {
        v.waiting = 0;
        v.rest();
        let c = &mut v.city;
        let scale = f64::from((rect.height() / (2.0 * c.zoom)).clamp(0.3, 6.0));
        if r.dragged() { let d = r.drag_delta(); c.pan.0 -= f64::from(d.x) / scale; c.pan.1 -= f64::from(d.y) / scale; }
        if r.hovered() { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { c.closer((-w / 300.0).exp()); } }
        let middle = (c.me.x + c.pan.0, c.me.z + c.pan.1);
        if r.clicked() { if let Some(p) = r.interact_pointer_pos() { c.card = c.world.pick(middle.0 + f64::from(p.x - rect.center().x) / scale, middle.1 + f64::from(p.y - rect.center().y) / scale); } }
        draw_map(&ui.painter().with_clip_rect(rect), rect, c, middle, scale, true);
    }
}
/// The city from above: blocks, buildings, the monorail, the districts' names and the walker.
fn draw_map(p: &egui::Painter, rect: Rect, c: &City, (x, z): (f64, f64), scale: f64, names: bool) {
    p.rect_filled(rect, 0.0, ink(0x14161c));
    let half = (f64::from(rect.width()) / 2.0 / scale, f64::from(rect.height()) / 2.0 / scale);
    let to = |mx: f64, mz: f64| rect.center() + vec2(((mx - x) * scale) as f32, ((mz - z) * scale) as f32);
    let Some(tiles) = flat_map(&c.world, (x, z), half, c.card.as_ref().map(|b| b.id.as_str()), c.record.overlay.as_ref()) else { return };
    let mut mesh = egui::Mesh::default();
    for ([mx, mz, w, d], ink_) in tiles { let a = to(mx, mz); mesh.add_colored_rect(Rect::from_min_size(a, vec2(((w * scale) as f32).max(1.0), ((d * scale) as f32).max(1.0))), ink(ink_)); }
    let line = to(0.0, MONORAIL.z).y;
    if line > rect.top() - 4.0 && line < rect.bottom() + 4.0 {
        mesh.add_colored_rect(Rect::from_min_max(pos2(rect.left(), line - 1.0), pos2(rect.right(), line + 1.0)), ink(0xc9a7ff));
        let grid = liminal_city::districts::district_at(chunk_of(x), MONORAIL.cz).grid.0;
        for s in monorail_stops(&c.world.seed, c.world.edits.as_ref(), grid) { mesh.add_colored_rect(Rect::from_center_size(to(s.x, MONORAIL.z), vec2(6.0, 6.0)), ink(0xc9a7ff)); }
    }
    p.add(mesh);
    if names { for d in districts() {
        let b = district_bounds(d.grid);
        let (a, z) = (to(b.x0 as f64, b.z0 as f64), to(b.x1 as f64, b.z1 as f64));
        let (area, tone) = (Rect::from_min_max(a, z), u32::from_str_radix(d.color.trim_start_matches('#'), 16).unwrap_or(0xffffff));
        if !area.intersects(rect) { continue; }
        p.rect_stroke(area, 0.0, egui::Stroke::new(1.0, ink(tone)), egui::StrokeKind::Inside);
        let words = p.layout_no_wrap(d.name.to_owned(), FontId::proportional(12.0), ink(0xf4f1e6));
        let plate = Rect::from_center_size(area.center(), words.size() + vec2(10.0, 4.0));
        p.rect_filled(plate, 0.0, Color32::from_rgba_unmultiplied(10, 12, 18, 200));
        p.galley(plate.min + vec2(5.0, 2.0), words, Color32::WHITE);
    } }
    let (me, yaw) = (to(c.me.x, c.me.z), c.me.yaw as f32);
    let tip = |turn: f32, long: f32| me + vec2((yaw + turn).sin() * long, -(yaw + turn).cos() * long);
    p.add(egui::Shape::convex_polygon(vec![tip(0.0, 7.0), tip(2.5, 5.0), tip(-2.5, 5.0)], ink(0xffe7a8), egui::Stroke::new(1.0, Color32::BLACK)));
}
/// A key as the city's key map names it. A letter is its small letter, whatever the shift key does.
fn name_of(k: Key) -> Option<String> {
    Some(match k {
        Key::ArrowUp => "ArrowUp".into(), Key::ArrowDown => "ArrowDown".into(), Key::ArrowLeft => "ArrowLeft".into(), Key::ArrowRight => "ArrowRight".into(), Key::Enter => "Enter".into(), Key::Home => "Home".into(), Key::End => "End".into(), Key::PageUp => "PageUp".into(), Key::PageDown => "PageDown".into(), Key::Backspace => "Backspace".into(), Key::Delete => "Delete".into(), Key::Insert => "Insert".into(), Key::Space => " ".into(),
        Key::Plus => "+".into(), Key::Equals => "=".into(), Key::Minus => "-".into(), Key::Comma => ",".into(), Key::Period => ".".into(), Key::Slash => "/".into(), Key::Semicolon => ";".into(), Key::Quote => "'".into(), Key::Backslash => "\\".into(), Key::OpenBracket => "[".into(), Key::CloseBracket => "]".into(), Key::Backtick => "`".into(), Key::Colon => ":".into(),
        k if k.name().chars().count() == 1 => k.name().to_ascii_lowercase(), _ => return None,
    })
}
pub(crate) fn pressed_key(ui: &egui::Ui) -> Option<String> {
    ui.input(|i| i.events.iter().find_map(|e| match e { egui::Event::Key { key, pressed: true, .. } => name_of(*key), _ => None }).or_else(|| i.modifiers.shift.then(|| "Shift".into())))
}
fn keys(ui: &egui::Ui, c: &mut City) {
    if ui.ctx().egui_wants_keyboard_input() { return; }
    let map = c.prefs["keys"].clone();
    let action = |k: Key| name_of(k).and_then(|k| city_prefs::action_for(&map, &k));
    let (mut on, mut hit): (Vec<&str>, Vec<&str>) = ui.input(|i| (i.keys_down.iter().filter_map(|k| action(*k)).collect(), i.events.iter().filter_map(|e| match e { egui::Event::Key { key, pressed: true, repeat: false, .. } => action(*key), _ => None }).collect()));
    if ui.input(|i| i.modifiers.shift) { on.extend(city_prefs::action_for(&map, "Shift")); }
    if ui.input(|i| i.key_pressed(Key::Escape)) { c.travel = None; c.rides = None; c.card = None; c.who = None; c.game = None; }
    if let Some(g) = &mut c.game {
        // Keys pressed in the game stay in the game: the city under it does not walk.
        for (k, l, dir) in [(Key::ArrowUp, Key::W, "north"), (Key::ArrowDown, Key::S, "south"), (Key::ArrowLeft, Key::A, "west"), (Key::ArrowRight, Key::D, "east")] { if ui.input(|i| i.key_pressed(k) || i.key_pressed(l)) { g.step(dir); } }
        on.clear(); hit.clear();
    }
    let is = |a: &str| on.contains(&a);
    if c.sprint_switch { if hit.contains(&"sprint") || ui.input(|i| i.events.iter().any(|e| matches!(e, egui::Event::Key { key, pressed: true, repeat: false, .. } if action(*key) == Some("sprint")))) { c.sprinting = !c.sprinting; } if !is("forward") { c.sprinting = false; } }
    let held = Input { forward: is("forward"), back: is("back"), left: is("left"), right: is("right"), turn_left: is("turnLeft"), turn_right: is("turnRight"), sprint: if c.sprint_switch { c.sprinting || is("sprint") } else { is("sprint") }, rise: is("rise"), sink: is("sink") };
    if c.step(held, ui.input(|i| f64::from(i.stable_dt.min(0.25)))) { ui.ctx().request_repaint(); }
    for a in hit { match a {
        "use" => { c.look_around(); c.use_near(); }
        "enter" => if c.ride.is_some() { c.end_ride(); } else { c.look_around(); c.in_or_out(); },
        "camera" => c.next_camera(), "map" => c.map(), "home" => c.home(),
        "travel" => c.travel = if c.travel.is_some() { None } else { Some(String::new()) },
        "zoomIn" => c.closer(1.0 / 1.2), "zoomOut" => c.closer(1.2), _ => {}
    } }
}
/// The key of an action, for a hint.
fn key(c: &City, action: &str) -> String { c.prefs["keys"][action][0].as_str().map_or(String::new(), city_prefs::key_label) }
/// The row of controls over the picture. Answers a choice to keep.
fn bar(ui: &mut egui::Ui, c: &mut City) -> Option<Value> {
    let mut change = None;
    ui.horizontal_wrapped(|ui| {
        let steady = c.flat || c.room().is_some() || c.ride.is_some();
        ui.add_enabled_ui(!steady, |ui| ui.menu_button(format!("Camera: {}", c.mode().name()), |ui| for (id, name) in liminal_city::walk::MODES { if ui.selectable_label(c.mode.id() == id, name).clicked() { for _ in 0..5 { if c.mode.id() != id { c.next_camera(); } } change = Some(json!({ "mode": id })); ui.close(); } })).response.on_hover_text(key(c, "camera"));
        if ui.button("Map").on_hover_text(key(c, "map")).clicked() { c.map(); }
        if ui.button("Travel").on_hover_text(key(c, "travel")).clicked() { c.travel = Some(String::new()); }
        egui::ComboBox::from_id_salt("look").selected_text(if c.flat { "2D map" } else { c.preset.label }).show_ui(ui, |ui| {
            // What was asked for is marked, not what stands in for it.
            if ui.selectable_label(!c.flat && c.asked == AUTO, "Best for this device").clicked() { change = Some(json!({ "preset": AUTO })); }
            for p in presets().iter().filter(|p| city_prefs::PRESETS.contains(&p.id) && !matches!(p.id, "auto" | "flat")) { if ui.selectable_label(!c.flat && c.asked == p.id, p.label).clicked() { change = Some(json!({ "preset": p.id })); } }
            if ui.selectable_label(c.flat, "2D map (lightest)").clicked() { c.leave(); change = Some(json!({ "preset": "flat" })); }
        });
        let words = |w: &str| match w { "local" => "Local hour".to_owned(), "auto" => "Weather of the day".into(), "none" => "Map: no question".into(), w => { let mut s = w.to_owned(); s[..1].make_ascii_uppercase(); s } };
        for (id, list, now) in [("clock", &CLOCKS[..], c.clock), ("weather", &WEATHERS[..], c.weather), ("overlay", &OVERLAYS.map(|o| o.0)[..], c.question.as_str())] {
            egui::ComboBox::from_id_salt(id).selected_text(words(now)).show_ui(ui, |ui| for w in list { if ui.selectable_label(now == *w, words(w)).clicked() { change = Some(json!({ id: w })); } });
        }
        for (field, label, on, hint) in [("labels", "Names", c.labels, ""), ("traffic", "Traffic", c.traffic, "Scenery: it carries nobody."), ("passersBy", "Passers-by", c.passers, liminal_city::folk::NOTE)] {
            let mut on = on;
            if ui.checkbox(&mut on, label).on_hover_text(hint).changed() { change = Some(json!({ field: on })); }
        }
        let less = crate::panels::hold(ui.ctx(), &mut c.still, &mut c.held);
        ui.add_enabled(!less, egui::Checkbox::new(&mut c.still, "Hold still")).on_hover_text("Nothing moves by itself, and a ride is a cut.");
    });
    change
}
/// The place and the sky, the small map, what is within reach, and the lists and cards that are open.
fn hud(ui: &mut egui::Ui, v: &mut CityView, rect: Rect) {
    let (c, about) = (&mut v.city, &v.about);
    let p = ui.painter().with_clip_rect(rect);
    edged(&p, rect.min + vec2(12.0, 10.0), Align2::LEFT_TOP, &c.place_name(), FontId::proportional(18.0), ink(PAPER));
    edged(&p, rect.min + vec2(12.0, 33.0), Align2::LEFT_TOP, &c.sky.words, FontId::proportional(12.0), ink(QUIET));
    if c.minimap && c.ride.is_none() && c.room().is_none() && !c.flat && c.mode() != Mode::Top {
        let small = Rect::from_min_size(rect.min + vec2(12.0, 54.0), vec2(168.0, 168.0));
        draw_map(&p.with_clip_rect(small), small, c, (c.me.x, c.me.z), 0.42, false);
        p.rect_stroke(small, 0.0, egui::Stroke::new(1.0, ink(0x6b6f80)), egui::StrokeKind::Outside);
        if ui.interact(small, egui::Id::unique("minimap"), Sense::click()).on_hover_text("The map from above (M)").clicked() { c.map(); }
    }
    edged(&p, rect.left_bottom() + vec2(12.0, -8.0), Align2::LEFT_BOTTOM, &format!("{} {} {} {} walk · {} {} turn · {} uses · {} goes inside · {} camera · {} map · {} travel · traffic and passers-by are scenery", key(c, "forward"), key(c, "left"), key(c, "back"), key(c, "right"), key(c, "turnLeft"), key(c, "turnRight"), key(c, "use"), key(c, "enter"), key(c, "camera"), key(c, "map"), key(c, "travel")), FontId::proportional(12.0), ink(QUIET));
    if let Some(o) = &c.record.overlay {
        let mut y = rect.top() + 12.0;
        for (colour, words) in std::iter::once((None, o.title.to_owned())).chain(o.legend.iter().map(|l| (l.0, l.1.clone()))) {
            let galley = p.layout_no_wrap(words, FontId::proportional(12.0), ink(PAPER));
            let plate = Rect::from_min_size(pos2(rect.right() - galley.size().x - 40.0, y), galley.size() + vec2(28.0, 4.0));
            p.rect_filled(plate, 0.0, Color32::from_rgba_unmultiplied(10, 12, 18, 210));
            if let Some(c) = colour { p.rect_filled(Rect::from_min_size(plate.min + vec2(6.0, 5.0), vec2(10.0, 10.0)), 0.0, ink(u32::from_str_radix(c.trim_start_matches('#'), 16).unwrap_or(0))); }
            p.galley(plate.min + vec2(22.0, 2.0), galley, Color32::WHITE);
            y += plate.height();
        }
    }
    if c.ride.is_some() { c.near = Some((crate::city::Near::Folk(String::new()), "Skip the ride".into(), true)); }
    if let Some((_, words, can)) = c.near.clone() {
        let words = if can { format!("{} · {words}", key(c, "use")) } else { words };
        let wide = p.layout_no_wrap(words.clone(), FontId::proportional(15.0), Color32::WHITE).size().x + 28.0;
        let at = Rect::from_center_size(pos2(rect.center().x, rect.bottom() - 48.0), vec2(wide, 30.0));
        if ui.put(at, egui::Button::new(RichText::new(words).size(15.0).color(ink(if can { 0xffe7a8 } else { QUIET }))).fill(ink(0x1f1b38))).clicked() && can { c.use_near(); }
    }
    let mut go: Option<Goal> = None;
    let mut open = true;
    if let Some((title, list)) = &c.rides {
        egui::Window::new(title).id(egui::Id::unique("rides")).anchor(Align2::CENTER_CENTER, vec2(0.0, 0.0)).collapsible(false).open(&mut open).show(ui.ctx(), |ui| { ui.label(RichText::new("Where to?").color(ink(QUIET))); egui::ScrollArea::vertical().max_height(300.0).show(ui, |ui| for (words, goal) in list { if ui.button(words).clicked() { go = Some(goal.clone()); } }); });
        if !open { c.rides = None; }
    }
    if let Some(mut words) = c.travel.clone() {
        let (list, mut open) = (c.find(&words), true);
        egui::Window::new("Fast travel").anchor(Align2::CENTER_CENTER, vec2(0.0, 0.0)).collapsible(false).open(&mut open).show(ui.ctx(), |ui| {
            ui.add(egui::TextEdit::singleline(&mut words).hint_text("Building, station or stop"));
            egui::ScrollArea::vertical().max_height(300.0).min_scrolled_width(260.0).show(ui, |ui| for (name, goal) in &list { if ui.button(name).clicked() { go = Some(goal.clone()); } });
        });
        if open { c.travel = Some(words); } else { c.travel = None; }
    }
    if let Some(b) = c.card.clone() {
        let (mut open, mut act) = (true, None);
        egui::Window::new(&b.name).id(egui::Id::unique("building")).default_pos(rect.right_top() + vec2(-282.0, 10.0)).default_width(256.0).constrain_to(rect).resizable(false).open(&mut open).show(ui.ctx(), |ui| {
            if let Some(k) = type_of(&b.kind) { ui.label(RichText::new(format!("{} · {} floors{}", k.label, b.floors, if k.fiction { " · fiction" } else { "" })).color(ink(QUIET))); ui.label(&k.about); }
            let why = closed_reason(&b);
            if let Some(w) = &why { ui.label(w); }
            for s in c.scenes(&b) { ui.label(&s.line); }
            if let Some(e) = c.record.overlay.as_ref().and_then(|o| o.entries.iter().find(|e| e.building == b.id)) { ui.label(&e.line); }
            ui.horizontal_wrapped(|ui| {
                if why.is_none() && ui.button(opens_of(&b).map_or("Open".into(), |o| format!("Open {}", liminal_city::looks::opens_label(&o)))).clicked() { act = Some(0); }
                if ui.button("Go there").clicked() { act = Some(1); }
                if ui.add_enabled(!c.flat, egui::Button::new("Go inside")).clicked() { act = Some(2); }
            });
            ui.label(RichText::new(route_to(&c.world.seed, c.world.edits.as_ref(), (c.me.x, c.me.z), &b).words).small().color(ink(QUIET)));
        });
        match act { Some(0) => c.open(&b), Some(1) => go = Some(Goal::Building(b)), Some(2) => { c.leave(); c.enter(&b); } _ => if !open { c.card = None; } }
    }
    if let Some(p) = c.who.as_ref().and_then(|id| c.people.iter().find(|p| p.id == *id)).cloned() {
        let (mut open, mut there) = (true, false);
        egui::Window::new(if p.profession.is_empty() { p.name.clone() } else { format!("{} · {}", p.name, p.profession) }).id(egui::Id::unique("agent")).default_pos(rect.right_top() + vec2(-332.0, 10.0)).default_width(310.0).constrain_to(rect).open(&mut open).show(ui.ctx(), |ui| {
            ui.label(format!("Now: {}", p.line));
            let named = |id: &str| liminal_city::generate::building_by_id(&c.world.seed, c.world.edits.as_ref(), id).map_or("its workplace".into(), |b| b.name);
            let own = |yes: bool| if yes { " (your choice)" } else { "" };
            let placed = c.world.edits.as_ref().is_some_and(|e| e.posts.get(&p.id).is_some());
            ui.label(RichText::new(format!("Works at {}{}. Lives at {}{}.", named(&p.work_id), own(placed), named(&p.home_id), own(p.housed))).color(ink(QUIET)));
            egui::ScrollArea::vertical().max_height((rect.height() - 190.0).max(120.0)).show(ui, |ui| if let Some((_, r)) = about.as_ref().filter(|a| a.0 == p.id) {
                for l in &r.lines { ui.label(RichText::new(l.label).small().color(ink(0xffc999))); ui.label(&l.text); }
                if !r.unread.is_empty() { ui.label(RichText::new(format!("Not read here: {}.", r.unread.join(", "))).small().color(ink(QUIET))); }
            });
            ui.horizontal(|ui| { there = ui.button("Go there").clicked(); if ui.button("HR file").clicked() { c.tool = Some("hr".into()); } });
        });
        if there { c.go_to_agent(&p.id); } else if !open { c.who = None; }
    }
    if let Some(g) = &mut c.game {
        let (mut open, mut again) = (true, None);
        let (n, moves) = (g.round.round, g.moves);
        egui::Window::new("Lamp Round").anchor(Align2::CENTER_CENTER, vec2(0.0, 0.0)).collapsible(false).resizable(false).open(&mut open).show(ui.ctx(), |ui| {
            ui.set_width(340.0);
            ui.label(RichText::new(format!("Round {} of {} · {moves} {}", n + 1, liminal_city::game::LAMP_ROUNDS, if moves == 1 { "move" } else { "moves" })).strong());
            ui.label(RichText::new("A game. Walk onto a lamp to light it; a lit lamp burns for a number of moves. Light them all at once. It reads and changes nothing in this app, and keeps no score.").small().color(ink(QUIET)));
            let side = 34.0;
            let (at, _) = ui.allocate_exact_size(vec2(side * g.round.size as f32, side * g.round.size as f32), Sense::hover());
            let paint = ui.painter();
            for (x, y) in (0..g.round.size).flat_map(|y| (0..g.round.size).map(move |x| (x, y))) {
                let cell = Rect::from_min_size(at.min + vec2(x as f32 * side, y as f32 * side), vec2(side - 3.0, side - 3.0));
                let (lamp, here) = (g.round.lamps.iter().position(|l| *l == (x, y)), g.at == (x, y));
                let lit = lamp.is_some_and(|i| g.left[i] > 0);
                paint.rect_filled(cell, 3.0, ink(if lit { 0x8a6a1f } else if lamp.is_some() { 0x3a3350 } else { 0x1a1730 }));
                paint.text(cell.center(), Align2::CENTER_CENTER, if here { "@".into() } else { lamp.map_or("·".into(), |i| if lit { g.left[i].min(9).to_string() } else { "o".into() }) }, FontId::monospace(17.0), ink(if here { 0xffe7a8 } else { PAPER }));
            }
            ui.label(g.words());
            ui.horizontal(|ui| for (dir, ..) in liminal_city::game::LAMP_DIRS { let mut w = dir.to_owned(); w[..1].make_ascii_uppercase(); if ui.add_enabled(!g.won, egui::Button::new(w)).clicked() { g.step(dir); } });
            ui.horizontal(|ui| { if ui.button("Start this round again").clicked() { again = Some(n); } if ui.button("Another round").clicked() { again = Some(n + 1); } });
        });
        if let Some(n) = again { c.game = Some(liminal_city::game::Game::start(liminal_city::game::lamp_round(&c.world.seed, n))); }
        if !open { c.game = None; }
    }
    if let Some(goal) = go { c.go(&goal); ui.ctx().request_repaint(); }
}
#[cfg(test)]
mod tests {
    use super::*;
    use liminal_city::live::pulse_key;
    #[test]
    fn city_timing_counts_overlap_without_claiming_gpu_time() {
        let mut t = CityTiming::new();
        let ms = Duration::from_millis;
        let now = Instant::now();
        t.begin(now);
        t.sample(true, ms(12), 2, ms(6), false);
        t.sample(true, ms(3), 0, Duration::ZERO, false);
        t.sample(false, ms(1), 4, ms(6), true);
        assert_eq!((t.frames, t.preparing, t.overlap, t.overlap_over_16667, t.fine_frames, t.built), (3, 2, 1, 1, 1, 6));
        assert_eq!((t.max_prep_us, t.max_build_us, t.max_overlap_us, t.sum_prep_us, t.sum_build_us), (12_000, 6_000, 18_000, 16_000, 12_000));
        for _ in 3..240 { t.sample(false, Duration::ZERO, 0, Duration::ZERO, true); }
        assert!(t.finished(now));
    }
    #[test]
    fn city_timing_window_begins_at_first_render_not_construction() {
        let mut t = CityTiming::new();
        let first = Instant::now() + Duration::from_secs(60);
        assert!(!t.finished(first));
        t.begin(first);
        t.sample(true, Duration::from_millis(1), 0, Duration::ZERO, false);
        assert!(!t.finished(first + Duration::from_secs(44)));
        t.begin(first + Duration::from_secs(44));
        assert!(t.finished(first + Duration::from_secs(45)));
    }
    /// Fixed headless fixture: count geometry invalidation separately from GPU timing.
    /// Both render builders run against the same seeded city and exact state transitions.
    #[test]
    fn city_activity_rebuild_baseline_counts() {
        use liminal_city::atmosphere::When;
        let mut c = City::at(liminal_city::DEFAULT_SEED, When { year: 2026, month: 5, day: 14, hour: 23, minute: 0 });
        c.preset = preset("modern").unwrap();
        let approval = liminal_city::generate::directory(&c.world.seed, None).into_iter()
            .find(|b| type_of(&b.kind).is_some_and(|k| k.live.as_deref() == Some("approvals")))
            .expect("a real approval office is in the city");
        let middle = (chunk_of(approval.x as f64), chunk_of(approval.z as f64));
        let blocks = missing(|_| None, middle, 3);
        assert_eq!(blocks.len(), 49);
        let read = |c: &mut City, status: &str, approvals: i64| {
            c.read(json!({"agents": [], "tasks": [{"id":"fixture-task","status":status}], "approvals":approvals}), &Value::Null, 0.0);
        };
        type Frame = ((liminal_city::cull::Bounds, liminal_city::scene::Lists), (liminal_city::cull::Bounds, Made));
        let geometry = |c: &City| blocks.iter().map(|(at, full)| (c.build(*at, *full), c.build_fine(*at, *full))).collect::<Vec<Frame>>();
        let raster_bytes = |g: &[Frame]| -> usize { g.iter().map(|((_, lists), _)| lists.iter().map(|l: &Vec<f32>| l.len() * 4).sum::<usize>()).sum() };
        let fine_bytes = |g: &[Frame]| -> usize { g.iter().map(|(_, (_, made))| made.lists.iter().map(|l| l.len() * 4).sum::<usize>()).sum() };
        let invalidated = |c: &City, before: Option<&Pulse>| {
            let mut shares = std::collections::HashMap::new();
            blocks.iter().map(|(at, _)| !c.block_lights_match(*at, before, &mut shares)).collect::<Vec<_>>()
        };
        let same = |a: &Frame, b: &Frame| a.0 == b.0 && a.1.0 == b.1.0 && a.1.1.lists == b.1.1.lists && a.1.1.lamps == b.1.1.lamps;
        let verify = |a: &[Frame], b: &[Frame], dirty: &[bool]| {
            assert_eq!(a.len(), dirty.len());
            assert_eq!(a.len(), b.len());
            for ((old, new), changed) in a.iter().zip(b).zip(dirty) {
                assert!(*changed || same(old, new), "a retained block differs from a full rebuild");
            }
        };
        read(&mut c, "cancelled", 0);
        let start = geometry(&c);
        let first = c.record.pulse.clone();
        let first_key = pulse_key(first.as_ref());
        read(&mut c, "cancelled", 0);
        assert_eq!(first_key, pulse_key(c.record.pulse.as_ref()));
        let unchanged_dirty = invalidated(&c, first.as_ref());
        assert!(unchanged_dirty.iter().all(|dirty| !dirty));
        read(&mut c, "done", 0);
        let done_key = pulse_key(c.record.pulse.as_ref());
        assert_ne!(first_key, done_key, "the previous renderer invalidates every loaded block");
        let done = geometry(&c);
        let done_dirty = invalidated(&c, first.as_ref());
        verify(&start, &done, &done_dirty);
        assert!(done_dirty.iter().all(|dirty| !dirty));
        assert!(start.iter().zip(&done).all(|(a, b)| same(a, b)), "terminal-count-only update cannot change geometry");
        let before_approval = c.record.pulse.clone();
        read(&mut c, "done", 1);
        let active = geometry(&c);
        assert_ne!(done_key, pulse_key(c.record.pulse.as_ref()));
        let active_dirty = invalidated(&c, before_approval.as_ref());
        verify(&done, &active, &active_dirty);
        let n = active_dirty.iter().filter(|d| **d).count();
        assert_eq!(n, 1, "the measured fixture has only one block needing new geometry");
        assert_eq!(done.iter().zip(&active).filter(|(a, b)| a.0 != b.0).count(), 1);
        assert_eq!(done.iter().zip(&active).filter(|(a, b)| a.1.0 != b.1.0 || a.1.1.lists != b.1.1.lists || a.1.1.lamps != b.1.1.lamps).count(), 1);
        let selected = active.iter().zip(&active_dirty).filter_map(|(g, d)| d.then_some((*g).clone())).collect::<Vec<_>>();
        // Only the instance payload of the rebuilt blocks, not a GPU traffic measurement.
        let (active_raster, active_fine) = (raster_bytes(&selected), fine_bytes(&selected));
        let old_active = c.record.pulse.clone();
        read(&mut c, "done", 0);
        let cleared = geometry(&c);
        let cleared_dirty = invalidated(&c, old_active.as_ref());
        verify(&active, &cleared, &cleared_dirty);
        assert_eq!(cleared_dirty, active_dirty);
        assert!(done.iter().zip(&cleared).all(|(a, b)| same(a, b)), "clearing approval restores the previous geometry");
        // Run the same nearest-first streaming policy after selective retention: new blocks and
        // changes to near/far detail must still be requested, including when walking back.
        let mut have: std::collections::HashMap<At, bool> = blocks.iter().copied().collect();
        have.retain(|at, _| c.block_lights_match(*at, old_active.as_ref(), &mut std::collections::HashMap::new()));
        assert_eq!(missing(|at| have.get(&at).copied(), middle, 3).len(), 1);
        let next = (middle.0 + 1, middle.1);
        let arriving = missing(|at| have.get(&at).copied(), next, 3);
        assert!(arriving.iter().any(|(at, _)| !have.contains_key(at)));
        have.extend(arriving);
        have.retain(|at, _| (at.0 - next.0).abs().max((at.1 - next.1).abs()) <= 4);
        assert!(missing(|at| have.get(&at).copied(), middle, 3).iter().all(|(at, full)| have.get(at) != Some(full)));
        println!("CITY_CANDIDATE loaded={} unchanged={} terminal_change_discarded={} approval_discarded={} approval_clear_discarded={} full_modern_instance_bytes={} full_cinematic_instance_bytes={} approval_modern_instance_bytes={} approval_cinematic_instance_bytes={}", blocks.len(), unchanged_dirty.iter().filter(|d| **d).count(), done_dirty.iter().filter(|d| **d).count(), n, cleared_dirty.iter().filter(|d| **d).count(), raster_bytes(&done), fine_bytes(&done), active_raster, active_fine);
    }
    #[test]
    fn city_activity_relights_even_within_old_key_bucket_and_on_missing_reading() {
        use liminal_city::atmosphere::When;
        let mut c = City::at(liminal_city::DEFAULT_SEED, When { year: 2026, month: 5, day: 14, hour: 23, minute: 0 });
        c.preset = preset("modern").unwrap();
        let machine = liminal_city::generate::directory(&c.world.seed, None).into_iter()
            .find(|b| type_of(&b.kind).is_some_and(|k| k.live.as_deref() == Some("machine"))).expect("server room");
        let at = (chunk_of(machine.x as f64), chunk_of(machine.z as f64));
        let read = |c: &mut City, load: f64| c.read(json!({}), &json!({"system":{"cpus":4,"load":[load]}}), 0.0);
        read(&mut c, 1.04);
        let before = c.record.pulse.clone();
        let old = c.build(at, true);
        let old_fine = c.build_fine(at, true);
        read(&mut c, 1.16);
        assert_eq!(pulse_key(before.as_ref()), pulse_key(c.record.pulse.as_ref()), "legacy tenth bucket hid this change");
        assert!(!c.block_lights_match(at, before.as_ref(), &mut std::collections::HashMap::new()));
        assert_ne!(old, c.build(at, true));
        assert_ne!(old_fine.1.lists, c.build_fine(at, true).1.lists);
        let measured = c.record.pulse.clone();
        c.read(Value::Null, &Value::Null, 0.0);
        let missing = c.build(at, true);
        let missing_fine = c.build_fine(at, true);
        read(&mut c, 1.16);
        let reappeared = c.build(at, true);
        let reappeared_fine = c.build_fine(at, true);
        let mut shares = std::collections::HashMap::new();
        if missing != reappeared || missing_fine.1.lists != reappeared_fine.1.lists || missing_fine.1.lamps != reappeared_fine.1.lamps {
            assert!(!c.block_lights_match(at, None, &mut shares));
            c.read(Value::Null, &Value::Null, 0.0);
            assert!(!c.block_lights_match(at, measured.as_ref(), &mut std::collections::HashMap::new()));
            read(&mut c, 1.16);
        }
        assert!(c.block_lights_match(at, measured.as_ref(), &mut std::collections::HashMap::new()), "same lighting after a fresh read");
    }
    #[test]
    fn agents_stand_where_their_record_puts_them() {
        let row = |v: Value| if let Value::Object(m) = v { m } else { unreachable!() };
        let r = Reading { agents: vec![
            row(json!({ "id": "a", "name": "Ada", "profession": "Engineer", "state": "working", "avatar": "{\"skin\":\"#aa8866\"}", "provider": "{\"kind\":\"scripted\"}" })),
            row(json!({ "id": "b", "name": "Bo", "profession": "Archivist", "state": "approval", "avatar": "", "provider": "" })),
        ], tasks: vec![row(json!({ "agent_id": "a", "status": "working", "title": "Fix the lift" }))], ..Reading::default() };
        let mut c = City::new();
        c.read(record(&r), &Value::Null, 0.0);
        let (ada, bo) = (&c.people[0], &c.people[1]);
        assert!(ada.place.inside && ada.line.contains("Fix the lift"), "{}", ada.line);
        assert_eq!((bo.place.inside, bo.pose.words()), (false, "waiting for you"));
        assert_eq!(c.people_names((bo.place.x, bo.place.z)).len(), 1, "who works indoors is not seen from the street");
        assert!(record(&Reading::default())["agents"].as_array().is_some_and(Vec::is_empty));
    }
    #[test]
    fn a_layout_is_walked_for_one_visit_and_the_saved_city_stays() {
        let saved = crate::profile::tests::Saved::new();
        let ctx = egui::Context::default();
        let mut app = App::with(&ctx, crate::app::Start { profile: Some(saved.at.clone()), ..Default::default() });
        let dir = std::env::temp_dir().join(format!("liminal-layout-{}", liminal_base::ids::uuid()));
        std::fs::create_dir_all(&dir).unwrap();
        let (file, odd) = (dir.join("city.json"), dir.join("odd.json"));
        let example = &liminal_city::templates::examples()[0].layout;
        std::fs::write(&file, example.json().to_string()).unwrap();
        std::fs::write(&odd, "{}").unwrap();
        assert!(app.visit_layout(&odd.to_string_lossy()).unwrap_err().0.starts_with("Layout not loaded:") && app.city.is_none());
        let words = app.visit_layout(&file.to_string_lossy()).unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        assert!(words.starts_with(&format!("Layout “{}”, for this visit only", example.name)));
        let mut v = app.city.take().unwrap();
        assert!(v.here().is_none(), "nothing is placed in a city that is only visited");
        let theirs = v.city.world.edits.as_ref().map(|e| e.json());
        app.city_read(&mut v);
        assert_eq!(v.city.world.edits.as_ref().map(|e| e.json()), theirs, "it stays while it is visited");
        v.leave_layout();
        app.city_read(&mut v);
        assert!(v.here().is_some() && v.city.world.edits.as_ref().map(|e| e.json()) != theirs);
    }
}
