//! What lives in the city view (the moving half of src/ui/city/view.mjs, with figure.mjs and folk.mjs):
//! agents walking between two recorded places, the folk of the streets, traffic that brakes, rides that
//! are watched, the lit signs of recorded work, and Lamp Round. Agents do only what the record says; the
//! rest is scenery and is called so. The sound is not here.
use crate::city::{chunk_of, City, Goal};
use liminal_base::Value;
use liminal_city::brakes::Brakes;
use liminal_city::cine::{build::{self as fine, Made, Wear}, materials::Mat, shapes::Fine};
use liminal_city::districts::{district, district_at, outer_name};
use liminal_city::folk::{folk_of, part_of_day, role_words, way_words, Actor, Air, Bird, Crowd, Dog, Facts, News, Street, GREET_REACH};
use liminal_city::generate::{directory, Building};
use liminal_city::interior::{More, Room, To};
use liminal_city::live::{pulse_of, Pulse};
use liminal_city::people::{people_of, Person, Place as Spot, Pose};
use liminal_city::rides::{riders_platform, train_ride, tunnel_lamps, tunnel_parts, Leg, Ride, Rider};
use liminal_city::scene::{hex_rgb, Lists};
use liminal_city::scenes::{overlay_of, scenes_at, scenes_of, Overlay, Scene, Scenes};
use liminal_city::spaces::{room_of, Place, Space};
use liminal_city::transit::{station_near, traffic, trip, Streets, Vehicle};
use liminal_city::walks::{walk_at, walk_between, walk_length, Ground, Leg as Stretch, WALK_PACE};
use std::collections::{HashMap, HashSet};

/// How far away people and traffic are drawn, in metres.
pub const SEE_PEOPLE: f64 = 140.0;
pub const SEE_TRAFFIC: f64 = 150.0;
/// The kinds of recorded work that light a sign over a door, and its colour.
const SIGNS: [(&str, &str); 5] = [("meeting", "#ffe7a8"), ("office", "#9bf6a5"), ("alert", "#ff6b6b"), ("archive", "#8fb8ff"), ("budget", "#ffd95a")];

/// What the app has recorded, as the city reads it.
#[derive(Default)]
pub struct Record { pub state: Value, pub pulse: Option<Pulse>, pub scenes: Option<Scenes>, pub overlay: Option<Overlay> }
struct Walk { legs: Vec<Stretch>, metres: f64, gone: f64 }
/// Where somebody is now: at a recorded place, or on the way to it.
#[derive(Clone, Debug, PartialEq)]
pub struct Now { pub inside: bool, pub building: Option<String>, pub x: f64, pub z: f64, pub yaw: f64, pub seated: bool, pub stride: f64, pub waves: Option<f64> }
#[derive(Default)]
pub struct Life {
    pub crowd: Crowd, brakes: Brakes, /** Where a driver sounds the horn, and until when. */ honks: Vec<([f32; 3], f64)>, news: Vec<(News, f64)>, walks: HashMap<String, Walk>, places: HashMap<String, Spot>, turns: HashMap<String, f64>,
    unfinished: Option<HashSet<String>>, read_at: f64, /** Metres a second, and seconds stood still. */ pub felt: (f64, f64), pub still: f64, /** Seconds this view has been moving. */ moments: f64, folk_at: Option<(i64, i64)>, pub edition: i64,
}
/// What moves in a frame, as the look in use draws it: people as boxes and the kit's own parts, or the
/// finer shapes of the Cinematic look with the light of the lamps among them.
#[derive(Default)]
pub struct Moving { pub plain: Lists, pub fine: Option<Box<Made>>, /** Rain or snow. */ pub drops: Vec<f32> }
impl Moving {
    pub fn figure(&mut self, at: [f64; 3], yaw: f64, look: &Dress, stride: f64, s: f64, act: Option<Act>) { match &mut self.fine { Some(f) => fine::fine_figure(f, at, yaw, &look.wear(), stride, s, act.map(Act::fine)), None => figure(&mut self.plain[0], at, yaw, look, stride, s, act) } }
    pub fn seated(&mut self, at: [f64; 3], yaw: f64, look: &Dress, s: f64, act: Option<Act>) {
        // The fine arms rest on the lap for what the plain ones do in the air.
        match &mut self.fine { Some(f) => fine::fine_seated(f, at, yaw, &look.wear(), s, act.map(|a| if matches!(a.kind, "talk" | "hold") { Act { kind: "", ..a } } else { a }.fine())), None => seated(&mut self.plain[0], at, yaw, look, s, act) }
    }
    /// A light over somebody's head.
    fn badge(&mut self, at: [f64; 3], c: [f64; 3]) { match &mut self.fine { Some(f) => fine::fine_badge(f, at, c), None => solid(&mut self.plain[0], at, [0.16; 3], c, 0.0, true) } }
    /// Something carried, or a piece of something small and alive: across, up and forward of a point.
    #[allow(clippy::too_many_arguments)]
    fn bit(&mut self, mesh: Fine, at: [f64; 3], yaw: f64, o: [f64; 3], size: [f64; 3], c: [f64; 3], mat: Mat) {
        let glows = mat == Mat::Lit;
        match &mut self.fine { Some(f) => fine::fine_bit(f, mesh, at, yaw, o, size, c, mat, glows), None => { let (s, k) = yaw.sin_cos(); solid(&mut self.plain[mesh as usize], [at[0] + o[0] * k + o[2] * s, at[1] + o[1], at[2] + o[0] * s - o[2] * k], size, c, -yaw, glows); } }
    }
    /// A part of the kit that goes about, painted.
    pub fn part(&mut self, id: &str, at: [f64; 3], rot: i64, paint: &str) { match &mut self.fine { Some(f) => fine::put_fine(f, id, at, rot, &crate::city::slots(paint)), None => liminal_city::scene::put_part(&mut self.plain, id, at, rot, &crate::city::slots(paint)) } }
    /// Everything in one: the plain boxes of the street get their materials in the Cinematic look.
    pub fn done(mut self) -> Self { if let Some(f) = &mut self.fine { for (list, to) in self.plain.iter_mut().zip(&mut f.lists) { fine::dress(list); to.append(list); } } self }
    /// The four lists of the lighter looks, the rain last.
    pub fn lists(mut self) -> Lists { self.plain[0].append(&mut self.drops); self.plain }
}
type Then = Box<dyn FnOnce(&mut City)>;
/// A ride being watched. The rider may look about; the ride only carries.
pub struct Riding { ride: Ride, t: f64, pub y: f64, pub words: String, leg: Option<Leg>, /** The platform a train comes to. */ next: Option<Room>, then: Then }
impl Riding { pub fn kind(&self) -> &'static str { self.ride.kind } }

impl Life { /** The streets are looked at again: other people may be out. */ pub fn again(&mut self) { self.folk_at = None; } }
impl City {
    pub fn lively(&self) -> bool { self.passers && self.reactions && self.preset.props && !self.flat }
    /// A new reading of the record. Whoever's recorded place changed since the last one walks there, if
    /// the way is short enough to watch; a task seen to end is news on the street. `now` is in milliseconds.
    pub fn read(&mut self, state: Value, machine: &Value, now: f64) {
        let edits = self.world.edits.as_ref();
        let all = directory(&self.world.seed, edits);
        let pulse = pulse_of(&state, machine, machine); // the graphics cards are part of the machine's reading
        let people = if pulse.is_some() { people_of(&state, &all, edits) } else { vec![] };
        let (life, mut places) = (&mut self.life, HashMap::new());
        for p in &people {
            if let Some(was) = life.places.get(&p.id).filter(|w| **w != p.place) {
                let ground = Ground { building: &|id| all.iter().find(|b| b.id == id).cloned(), street: &|x, z| self.world.solid(x, z, 0.3), room: &|b| room_of(&self.world.seed, edits, b) };
                match if self.still { None } else { walk_between(was, &p.place, &ground) } { Some(legs) => { life.walks.insert(p.id.clone(), Walk { metres: walk_length(&legs), legs, gone: 0.0 }); } None => { life.walks.remove(&p.id); } }
            }
            places.insert(p.id.clone(), p.place.clone());
        }
        life.walks.retain(|id, _| places.contains_key(id));
        life.places = places;
        // Only work seen to end is news: not what ended while nobody looked.
        let fresh = now - life.read_at < 60_000.0;
        life.read_at = now;
        let tasks = state["tasks"].as_array().map_or(&[][..], Vec::as_slice);
        for t in tasks.iter().filter(|t| fresh && t["status"] == "done") {
            let Some(id) = t["id"].as_str().filter(|id| life.unfinished.as_ref().is_some_and(|u| u.contains(*id))) else { continue };
            let Some(b) = people.iter().find(|p| t["agentId"] == p.id.as_str()).and_then(|p| all.iter().find(|b| b.id == p.work_id)) else { continue };
            life.news.push((News { id: id.into(), x: b.door.0 as f64, z: b.door.1 as f64, name: b.name.clone() }, life.moments + 14.0));
        }
        life.unfinished = pulse.as_ref().map(|_| tasks.iter().filter(|t| t["status"] != "done").filter_map(|t| t["id"].as_str().map(str::to_owned)).collect());
        self.people = people;
        self.record = Record { scenes: scenes_of(&state, now), pulse, state, overlay: None };
        self.ask();
        if self.who.as_ref().is_some_and(|w| !self.people.iter().any(|p| p.id == *w)) { self.who = None; }
    }
    /// Answers the map's question again.
    pub fn ask(&mut self) { self.record.overlay = overlay_of(&self.question, self.record.scenes.as_ref(), self.record.pulse.as_ref(), &self.people, &directory(&self.world.seed, self.world.edits.as_ref())); }
    pub fn scenes(&self, b: &Building) -> Vec<Scene> { self.record.scenes.as_ref().map_or(vec![], |s| scenes_at(b, s, &self.people)) }
    /// Another world or another saved city: its streets, its work and its people are not these.
    pub fn forget(&mut self) { let edition = self.life.edition + 1; self.life = Life { edition, ..Life::default() }; }
    /// Where an agent is now. One on its feet who is not at work turns to a walker who comes near, and one
    /// that is waiting for the owner waves from further off: manners, not a state.
    pub fn where_is(&self, p: &Person) -> Now {
        if let Some(at) = self.life.walks.get(&p.id).and_then(|w| Some((walk_at(&w.legs, w.gone)?, w.gone))) { return Now { inside: at.0.room.is_some(), building: at.0.room.map(str::to_owned), x: at.0.x, z: at.0.z, yaw: at.0.yaw, seated: false, stride: at.1 * 2.4, waves: None }; }
        let a = &p.place;
        let turned = self.life.turns.get(&p.id);
        let far = (self.me.x - a.x).hypot(self.me.z - a.z);
        Now { inside: a.inside, building: Some(a.building_id.clone()), x: a.x, z: a.z, yaw: turned.copied().unwrap_or(a.yaw), seated: a.seated, stride: 0.0, waves: (turned.is_some() && p.pose == Pose::Waiting && far > 1.8 && far < 14.0).then_some(self.life.moments % 5.0).filter(|t| *t < 1.8) }
    }
    /// The nearest agent within reach, whose card can be opened.
    pub fn agent_near(&self, reach: f64) -> Option<(&Person, f64)> {
        let here = self.room_building();
        self.people.iter().map(|p| (p, self.where_is(p))).filter(|(_, n)| if self.room().is_some() { n.inside && n.building.as_deref() == here } else { !n.inside }).map(|(p, n)| (p, (n.x - self.me.x).hypot(n.z - self.me.z))).filter(|p| p.1 <= reach).min_by(|a, b| a.1.total_cmp(&b.1))
    }
    /// Somebody on the street who would answer a greeting, and what they are called.
    pub fn folk_near(&self) -> Option<(String, &'static str)> { if !self.lively() || self.inside.is_some() { return None; } self.life.crowd.near(self.me.x, self.me.z, GREET_REACH).map(|(a, _)| (a.p.id.clone(), role_words(a.p.role))) }
    pub fn say_hello(&mut self, id: &str) {
        let (seed, edits, (x, z)) = (&self.world.seed, self.world.edits.as_ref(), (self.me.x, self.me.z));
        let st = station_near(seed, edits, x, z);
        let door = self.station_door(&st);
        let busy = self.people.iter().find(|p| p.pose == Pose::Waiting).and_then(|p| directory(seed, edits).into_iter().find(|b| b.id == p.work_id)).map_or(String::new(), |b| b.name);
        let at = district_at(chunk_of(x), chunk_of(z));
        let place = district(&self.world.under(x, z).district_id).map(|d| d.name.to_owned()).or_else(|| edits.and_then(|e| e.districts.get(&at.id)).map(|d| d.name.clone())).unwrap_or_else(|| outer_name(seed, at.grid.0, at.grid.1));
        let (way, air) = (way_words(door.x - x, door.z - z), Air { fall: self.sky.fall, kind: self.sky.kind.id(), hours: self.hours });
        let role = self.life.crowd.people.iter().find(|a| a.p.id == id).map_or("", |a| role_words(a.p.role));
        if let Some(text) = self.life.crowd.talk(id, &Facts { air, station: &st.name, way: &way, waiting: &busy, place: &place }) { let mut who = role.to_owned(); if let Some(c) = who.get_mut(..1) { c.make_ascii_uppercase(); } self.say = Some(format!("{who}: “{text}” (scenery: a written line)")); }
    }
    fn vehicles(&self, focus: (f64, f64), t: f64) -> Vec<Vehicle> {
        let cz = chunk_of(focus.1);
        let bus = |cx: i64| (cz - 4..=cz + 4).any(|j| self.world.block(cx, j).props.iter().any(|p| p.part == "bus_stop" && !p.owner));
        traffic(&self.world.seed, focus.0, focus.1, SEE_TRAFFIC, t, &Streets { closed: &|i, j| self.world.block(i, j).walk, has_bus: &bus, density: self.life_factor, held: (self.reactions && !self.still).then_some(&self.life.brakes) })
    }
    /// One frame's time for everything that lives here. `seconds` is the scenery's clock.
    pub fn live(&mut self, dt: f64, focus: (f64, f64), seconds: f64) {
        self.ride_on(dt);
        self.life.moments += if self.still { 0.0 } else { dt };
        let ends: Vec<String> = self.life.walks.iter_mut().filter_map(|(id, w)| { w.gone += dt * WALK_PACE; (w.gone >= w.metres).then(|| id.clone()) }).collect();
        for id in ends { self.life.walks.remove(&id); }
        for p in &self.people {
            let (a, d) = (&p.place, (self.me.x - p.place.x).hypot(self.me.z - p.place.z));
            let idle = matches!(p.pose, Pose::Idle | Pose::Waiting | Pose::Held);
            if !self.reactions || self.still || a.seated || !idle || d > 20.0 || self.life.walks.contains_key(&p.id) || self.ride.is_some() || self.on_roof() { self.life.turns.remove(&p.id); continue; }
            let was = self.life.turns.get(&p.id).copied().unwrap_or(a.yaw);
            let to = if d < 4.5 || (p.pose == Pose::Waiting && d > 1.8 && d < 14.0) { (self.me.x - a.x).atan2(-(self.me.z - a.z)) } else { a.yaw };
            let turn = (to - was + std::f64::consts::PI).rem_euclid(std::f64::consts::TAU) - std::f64::consts::PI;
            self.life.turns.insert(p.id.clone(), was + turn * (dt * 6.0).min(1.0));
        }
        if self.room().is_some() { return; }
        let on_street = self.ride.is_none() && !self.on_roof();
        if self.lively() {
            let at = (chunk_of(focus.0), chunk_of(focus.1));
            let mut crowd = std::mem::take(&mut self.life.crowd);
            if self.life.folk_at.replace(at) != Some(at) {
                let near: Vec<_> = (-1..=1).flat_map(|j| (-1..=1).map(move |i| (at.0 + i, at.1 + j))).collect();
                crowd.visit(&near, |x, z| folk_of(&self.world.seed, &self.world.block(x, z), self.life_factor, self.hours), seconds, self.sky.fall == "rain", &part_of_day(self.hours).to_string(), self.life.edition);
            }
            let moments = self.life.moments;
            self.life.news.retain(|n| n.1 > moments);
            let news: Vec<News> = self.life.news.iter().map(|n| n.0.clone()).collect();
            crowd.step(dt, &Street { at: (self.me.x, self.me.z), yaw: self.me.yaw, v: self.life.felt, there: on_street, still: self.life.still, air: Air { fall: self.sky.fall, kind: self.sky.kind.id(), hours: self.hours },
                solid: &|x, z, r| self.world.solid(x, z, r), paved: &|x, z| self.world.under(x, z).walk, news: &news, calm: self.still });
            self.life.crowd = crowd;
        } else if !self.life.crowd.people.is_empty() { self.life.crowd.clear(); self.life.folk_at = None; }
        self.life.honks.retain(|h| h.1 > seconds);
        if !self.traffic || !self.preset.props || !self.reactions || self.still { self.life.brakes.clear(); return; }
        // Vehicles stop for the walker and for an agent on its way across, and the ones behind them queue.
        let mut feet: Vec<(f64, f64)> = if on_street { vec![(self.me.x, self.me.z)] } else { vec![] };
        feet.extend(self.people.iter().filter(|p| self.life.walks.contains_key(&p.id)).map(|p| self.where_is(p)).filter(|n| !n.inside).map(|n| (n.x, n.z)));
        let v = self.vehicles(focus, seconds);
        for i in self.life.brakes.step(dt, &v, &feet) { self.life.honks.push(([v[i].x as f32, if v[i].part == "bus" { 3.7 } else { 2.3 }, v[i].z as f32], seconds + 1.1)); }
    }
    /// Words over the street: what passers-by say (written lines), and a horn. The last is whether they are near.
    pub fn words(&self) -> Vec<([f32; 3], String, bool)> {
        if self.room().is_some() { return vec![]; }
        let said = self.life.crowd.talkers(3, 20.0).into_iter().map(|a| ([a.x as f32, if a.p.sits { 1.95 } else { 2.35 }, a.z as f32], a.say.clone(), a.away < 4.0));
        said.chain(self.life.honks.iter().map(|h| (h.0, "Beep!".into(), false))).collect()
    }

    // ---- rides you can watch ----
    /// Starts a ride. With motion held still, and on the 2D map, there is none to watch: only its end.
    pub fn start_ride(&mut self, ride: Ride, words: String, then: Then) {
        self.rides = None; self.travel = None; self.card = None; self.who = None; self.pan = (0.0, 0.0);
        if self.still || self.flat { then(self); return; }
        let at = ride.at(0.0);
        self.say = Some(format!("{words}. The use key skips the ride."));
        self.seat(at);
        self.me.yaw = at.yaw; self.pitch = at.pitch;
        self.ride = Some(Riding { ride, t: 0.0, y: at.y, words, leg: at.leg, next: None, then });
    }
    fn seat(&mut self, at: Rider) { self.me.x = at.x; self.me.z = at.z; }
    pub fn start_train(&mut self, to: Goal) {
        let Goal::Platform(st, _) = &to else { return };
        let (Some(here), Some(Place { space: Space::Inside(next), .. })) = (self.room().cloned(), liminal_city::spaces::space_at(&self.world.seed, self.world.edits.as_ref(), &To::Platform(st.grid))) else { self.arrive_at(&to); return };
        let from = if let More::Platform(s) = &here.more { s.grid } else { st.grid };
        let (ride, title) = (train_ride(here.d, trip(from, st.grid).stops as f64), format!("Train to {}", st.name));
        self.start_ride(ride, title, Box::new(move |c| c.arrive_at(&to)));
        // The carriage on the west track is the train: it leaves this platform with the rider.
        if let Some(r) = &mut self.ride { r.next = Some(riders_platform(&next)); self.show_room(riders_platform(&here)); }
    }
    fn ride_on(&mut self, dt: f64) {
        let Some(r) = &mut self.ride else { return };
        r.t += dt;
        if r.t >= r.ride.seconds { self.end_ride(); return; }
        let at = r.ride.at(r.t);
        r.y = at.y;
        let next = if at.leg == Some(Leg::Arrive) && r.leg != at.leg { r.next.take() } else { None };
        r.leg = at.leg;
        self.seat(at);
        if let Some(room) = next { self.show_room(room); }
    }
    /// The ride is over, or skipped: the walker is where it leads.
    pub fn end_ride(&mut self) { if let Some(r) = self.ride.take() { (r.then)(self); } }

    // ---- what is drawn ----
    pub fn draw_life(&self, out: &mut Moving, focus: (f64, f64), seconds: f64) {
        let here = self.room_building();
        for p in &self.people {
            let at = self.where_is(p);
            if !self.sees(&at, here, focus) { continue; }
            let top = hex_rgb(&p.look.top);
            let look = Dress { skin: hex_rgb(&p.look.skin), top, bottom: p.look.bottom.as_deref().map_or(top.map(|v| v * 0.45), hex_rgb), hair: hex_rgb(&p.look.hair), hat: &p.look.hat, hat_colour: top.map(|v| v * 0.7) };
            let (up, act) = (if at.inside { 0.0 } else { 0.2 }, at.waves.map(|t| Act { head: 0.0, kind: "wave", t, far: true }));
            if at.seated { out.seated([at.x, up, at.z], at.yaw, &look, 1.0, act); } else { out.figure([at.x, up, at.z], at.yaw, &look, at.stride, 1.0, act); }
            // A light over the head only for a state the app recorded.
            let light = match p.pose { Pose::Working => Some([0.45, 0.95, 0.6]), Pose::Waiting => Some([1.0, 0.82, 0.35]), Pose::Held => Some([1.0, 0.35, 0.3]), _ => None };
            if let Some(c) = light { out.badge([at.x, up + if at.seated { 1.72 } else { 2.02 }, at.z], c); }
        }
        if let (Some(r), Some(room)) = (self.ride.as_ref().filter(|r| r.kind() == "train"), self.room()) {
            const TONES: [[f64; 3]; 4] = [[0.13, 0.13, 0.15], [0.3, 0.31, 0.34], [0.52, 0.52, 0.55], [0.22, 0.18, 0.15]];
            let z = r.ride.at(r.t).z;
            for [x, y, z, w, h, d, tone] in tunnel_parts((room.w, room.d, room.h), z, 48.0) { solid(&mut out.plain[0], [x, y, z], [w, h, d], TONES[tone as usize], 0.0, false); }
            for at in tunnel_lamps((room.w, room.d), z, 48.0) { solid(&mut out.plain[0], at, [0.25, 0.25, 0.7], [0.98, 0.9, 0.66], 0.0, true); }
        }
        if self.room().is_some() { return; }
        // The city at work: a lit sign over the door of a building whose scene is on and, with a question
        // asked of the map, that building's colour laid on its roof. Steady lights: nothing blinks to look busy.
        let half = if self.mode().from_above() { (f64::from(self.zoom) * 2.0).min(400.0) } else { 150.0 };
        if self.record.scenes.is_some() || self.record.overlay.is_some() { for b in self.world.signs(focus.0, focus.1, half) {
            if let Some(c) = self.scenes(&b).iter().filter(|s| s.on).find_map(|s| SIGNS.iter().find(|k| k.0 == s.kind)) { solid(&mut out.plain[0], [b.door.0 as f64, 3.3, b.door.1 as f64], [2.4, 0.5, 0.5], hex_rgb(c.1), 0.0, true); }
            if let Some(e) = self.record.overlay.as_ref().and_then(|o| o.entries.iter().find(|e| e.building == b.id)) { solid(&mut out.plain[0], [b.x as f64 + b.w as f64 / 2.0, b.h as f64 + 0.2, b.z as f64 + b.d as f64 / 2.0], [b.w as f64 * 0.86, 0.5, b.d as f64 * 0.86], hex_rgb(e.color), 0.0, true); }
        } }
        if self.lively() { folk(out, &self.life.crowd, focus, self.env.night); }
        if self.traffic && self.preset.props { for v in self.vehicles(focus, seconds) {
            out.part(v.part, [v.x, 0.06, v.z], v.rot, v.paint);
            if let Some(f) = out.fine.as_mut().filter(|_| self.env.night > 0.2 && (v.x - focus.0).hypot(v.z - focus.1) < 90.0) { fine::car_lamps(&mut f.lamps, v.part, v.x, v.z, v.rot); }
        } }
    }
    pub fn sees(&self, n: &Now, here: Option<&str>, focus: (f64, f64)) -> bool {
        if self.room().is_some() { return n.inside && here.is_some() && here == n.building.as_deref(); }
        !n.inside && (n.x - focus.0).abs() <= SEE_PEOPLE && (n.z - focus.1).abs() <= SEE_PEOPLE
    }
    /// The agents in view, as where their name goes and what it says.
    pub fn people_names(&self, focus: (f64, f64)) -> Vec<([f32; 3], String)> {
        let here = self.room_building();
        self.people.iter().map(|p| (p, self.where_is(p))).filter(|(_, n)| self.sees(n, here, focus)).take(12).map(|(p, n)| ([n.x as f32, if n.seated { 1.9 } else { 2.4 }, n.z as f32], format!("{} · {}", p.name, p.pose.words()))).collect()
    }
    /// Beside an agent, wherever its record has it.
    pub fn go_to_agent(&mut self, id: &str) {
        let Some(p) = self.people.iter().find(|p| p.id == id).cloned() else { return };
        let Some(b) = directory(&self.world.seed, self.world.edits.as_ref()).into_iter().find(|b| b.id == p.place.building_id) else { return };
        self.go(&Goal::Building(b.clone()));
        if p.place.inside && !self.flat { self.enter(&b); }
        self.say = Some(if p.place.inside { format!("{} is inside {}.", p.name, b.name) } else { format!("{} is by the door of {}.", p.name, b.name) });
    }
}

// ---- people as boxes (src/ui/city/figure.mjs) ----------------------------------------------------------
pub struct Dress<'a> { pub skin: [f64; 3], pub top: [f64; 3], pub bottom: [f64; 3], pub hair: [f64; 3], pub hat: &'a str, pub hat_colour: [f64; 3] }
impl Dress<'_> { fn wear(&self) -> Wear<'_> { Wear { skin: self.skin, top: self.top, bottom: self.bottom, hair: self.hair, hat: Some(self.hat), hat_color: Some(self.hat_colour) } } }
pub const WALKER: Dress = Dress { skin: [0.86, 0.72, 0.6], top: [0.92, 0.82, 0.5], bottom: [0.2, 0.22, 0.3], hair: [0.16, 0.13, 0.12], hat: "none", hat_colour: [0.0; 3] };
/// The turn of the head, and what the arms do since `t` seconds. No eyes are drawn on somebody far away.
#[derive(Clone, Copy)]
pub struct Act { pub head: f64, pub kind: &'static str, pub t: f64, pub far: bool }
impl Act { fn fine(self) -> fine::Act<'static> { fine::Act { kind: Some(self.kind).filter(|k| !k.is_empty()), t: self.t, head: self.head } } }
pub fn solid(list: &mut Vec<f32>, [x, y, z]: [f64; 3], [w, h, d]: [f64; 3], c: [f64; 3], rot: f64, glow: bool) { list.extend([x, y, z, w, h, d, c[0], c[1], c[2], rot, if glow { 3.0 } else { 0.0 }, 0.0, 0.0, 0.0].map(|v| v as f32)); }
fn limb(list: &mut Vec<f32>, [x, y, z]: [f64; 3], yaw: f64, [ox, oy, oz]: [f64; 3], size: [f64; 3], c: [f64; 3]) { let (s, k) = yaw.sin_cos(); solid(list, [x + ox * k + oz * s, y + oy, z + ox * s - oz * k], size, c, -yaw, false); }
fn hat(list: &mut Vec<f32>, at: [f64; 3], yaw: f64, look: &Dress, top: f64, s: f64) {
    let c = if look.hat == "hard_hat" { [0.95, 0.76, 0.1] } else { look.hat_colour };
    let boxes: &[([f64; 2], [f64; 3])] = match look.hat {
        "cap" => &[([0.0, 0.0], [0.34, 0.1, 0.34]), ([0.0, 0.22], [0.3, 0.03, 0.14])], "beanie" => &[([0.0, 0.0], [0.35, 0.17, 0.35])],
        "hard_hat" => &[([0.0, 0.0], [0.36, 0.14, 0.36]), ([0.0, 0.0], [0.44, 0.03, 0.44])], "brim" => &[([0.0, 0.0], [0.54, 0.03, 0.54]), ([0.03, 0.0], [0.3, 0.13, 0.3])], _ => &[],
    };
    for (o, size) in boxes { limb(list, at, yaw, [0.0, top + o[0] * s, o[1] * s], size.map(|v| v * s), c); }
}
/// The head with what is on it. `up` is where it begins.
fn head(list: &mut Vec<f32>, at: [f64; 3], yaw: f64, look: &Dress, up: f64, s: f64, act: Option<Act>) {
    let yaw = yaw + act.map_or(0.0, |a| a.head);
    limb(list, at, yaw, [0.0, up * s, 0.0], [0.3 * s; 3], look.skin);
    limb(list, at, yaw, [0.0, (up + 0.3) * s, 0.0], [0.32 * s, 0.08 * s, 0.32 * s], look.hair);
    // Two dark dots, so it shows whom somebody is looking at.
    if act.is_some_and(|a| !a.far) { for side in [-0.075, 0.075] { limb(list, at, yaw, [side * s, (up + 0.14) * s, 0.155 * s], [0.05 * s, 0.06 * s, 0.02 * s], [0.07, 0.07, 0.09]); } }
    hat(list, at, yaw, look, (up + 0.36) * s, s);
}
pub fn figure(list: &mut Vec<f32>, at: [f64; 3], yaw: f64, look: &Dress, stride: f64, s: f64, act: Option<Act>) {
    let swing = stride.sin() * 0.22;
    let mut put = |o: [f64; 3], size: [f64; 3], c| limb(list, at, yaw, o.map(|v| v * s), size.map(|v| v * s), c);
    put([-0.14, 0.0, swing], [0.2, 0.8, 0.22], look.bottom); put([0.14, 0.0, -swing], [0.2, 0.8, 0.22], look.bottom);
    put([0.0, 0.8, 0.0], [0.52, 0.62, 0.28], look.top);
    let mut arm = |o, size| put(o, size, look.top);
    const REST: ([f64; 3], [f64; 3]) = ([-0.34, 0.82, 0.0], [0.14, 0.58, 0.16]);
    let beat = act.map_or(0.0, |a| (a.t * 11.0).sin());
    match act.map_or("", |a| a.kind) {
        "" => { arm([-0.34, 0.82, -swing], REST.1); arm([0.34, 0.82, swing], REST.1); }
        "startle" => for x in [-0.36, 0.36] { arm([x, 1.3, 0.06], [0.14, 0.52, 0.16]); },
        "clap" => for k in [-1.0, 1.0] { arm([k * (0.17 + 0.07 * beat), 1.08, 0.3], [0.13, 0.13, 0.46]); },
        "play" => { arm([-0.3, 1.02, 0.24], [0.13, 0.13, 0.44]); arm([0.24, 0.94 + 0.05 * beat, 0.26], [0.13, 0.13, 0.4]); }
        "wave" => { arm(REST.0, REST.1); arm([0.38 + 0.07 * beat, 1.32, 0.0], REST.1); }
        "talk" => { arm(REST.0, REST.1); arm([0.33, 1.02 + 0.06 * (act.map_or(0.0, |a| a.t) * 5.0).sin(), 0.22], [0.13, 0.13, 0.44]); }
        _ => { arm(REST.0, REST.1); arm([0.33, 1.1, 0.16], [0.13, 0.34, 0.3]); } // something held up
    }
    head(list, at, yaw, look, 1.44, s, act);
}
/// Seated at a desk or on a bench: thighs forward, shins down, torso lower.
pub fn seated(list: &mut Vec<f32>, at: [f64; 3], yaw: f64, look: &Dress, s: f64, act: Option<Act>) {
    let mut put = |o: [f64; 3], size: [f64; 3], c| limb(list, at, yaw, o.map(|v| v * s), size.map(|v| v * s), c);
    for x in [-0.14, 0.14] { put([x, 0.42, 0.2], [0.2, 0.2, 0.5], look.bottom); put([x, 0.0, 0.4], [0.18, 0.44, 0.2], look.bottom); }
    put([0.0, 0.5, 0.0], [0.52, 0.62, 0.28], look.top);
    let (kind, beat) = (act.map_or("", |a| a.kind), act.map_or(0.0, |a| (a.t * 11.0).sin()));
    let (inward, up) = if kind == "clap" { (0.13 - 0.07 * beat, 0.96) } else { (0.0, 0.86) };
    put([-0.3 + inward, up, 0.22], [0.14, 0.14, 0.5], look.top);
    if kind == "wave" { put([0.36 + 0.07 * beat, 1.02, 0.04], [0.14, 0.56, 0.16], look.top); } else { put([0.3 - inward, up, 0.22], [0.14, 0.14, 0.5], look.top); }
    head(list, at, yaw, look, 1.14, s, act);
}

// ---- the folk of the streets (src/ui/city/folk.mjs) -------------------------------------------------------
fn rgb(hex: &str) -> [f64; 3] { hex_rgb(hex) }
fn somebody(out: &mut Moving, a: &Actor, crowd: &Crowd, focus: (f64, f64), night: f64) {
    const CANOPIES: [&str; 5] = ["#8a3b35", "#2f3a55", "#3f5e5a", "#b08a4a", "#2a2a2e"];
    let (p, s, at, yaw) = (&a.p, a.p.height, [a.x, 0.2, a.z], a.yaw);
    let look = Dress { skin: rgb(p.look.skin), top: rgb(p.look.top), bottom: rgb(p.look.bottom), hair: rgb(p.look.hair), hat: p.look.hat, hat_colour: rgb(p.look.bottom) };
    let busker = p.role == "busker";
    let kind = if !a.act.is_empty() { a.act } else if busker { "play" } else if a.umbrella > 0.05 { "hold" } else { "" };
    let act = Some(Act { head: a.head, kind, t: if a.act.is_empty() { crowd.wing + p.turn as f64 } else { crowd.clock() - a.act_at }, far: (a.x - focus.0).hypot(a.z - focus.1) > 30.0 });
    if p.sits { out.seated(at, yaw, &look, s, act); } else { out.figure(at, yaw, &look, a.stride, s, act); }
    // What is held stands where the hand is, which is not the same place in the plain and in the fine figures.
    let rounded = out.fine.is_some();
    if busker { let z = if rounded { 0.27 } else { 0.24 } * s; out.bit(Fine::Box, at, yaw, [0.1 * s, 0.84 * s, z], [0.42, 0.32, 0.11], rgb("#a5672f"), Mat::Wood); out.bit(Fine::Box, at, yaw, [-0.32 * s, s, z], [0.5, 0.07, 0.05], rgb("#1f1a17"), Mat::Wood); }
    if a.umbrella > 0.05 {
        let (up, wide, o) = (if p.sits { 1.62 } else { 1.98 } * s, 0.25 + 1.05 * a.umbrella, if rounded { [0.22 * s, 0.36 * s] } else { [0.32 * s, 0.26 * s] });
        out.bit(Fine::Box, at, yaw, [o[0], up - 0.86, o[1]], [0.035, 0.98, 0.035], rgb("#2a2a2e"), Mat::Iron);
        out.bit(Fine::Cone, at, yaw, [o[0], up, o[1]], [wide, 0.7 - 0.38 * a.umbrella, wide], rgb(CANOPIES[p.turn as usize % 5]), Mat::Cloth);
    }
    // A lamp in the left hand after dark; it swings with the arm.
    if night > 0.5 && p.torch && !p.sits && !busker && a.umbrella < 0.05 && a.act.is_empty() {
        out.bit(Fine::Box, at, yaw, [if rounded { -0.218 } else { -0.34 } * s, 0.7 * s, if a.stride == 0.0 { 0.0 } else { -a.stride.sin() * 0.22 * s }], [0.09, 0.13, 0.09], [1.0, 0.88, 0.62], Mat::Lit);
        if let Some(f) = out.fine.as_mut().filter(|_| (a.x - focus.0).hypot(a.z - focus.1) < 45.0) { f.lamps.push(fine::hand_lamp([a.x, 0.95, a.z], a.yaw)); }
    }
    if let (Some(g), Some(coat)) = (&a.dog, p.coat) { dog(out, g, rgb(coat), crowd.wing + p.turn as f64); }
}
fn dog(out: &mut Moving, g: &Dog, coat: [f64; 3], t: f64) {
    let (at, yaw, dark) = ([g.x, 0.2, g.z], g.yaw, rgb("#1f1a17"));
    let (step, wag, low) = (if g.sits { 0.0 } else { g.stride.sin() * 0.09 }, (t * if g.glad { 16.0 } else { 5.0 }).sin() * if g.glad { 0.1 } else { 0.04 }, if g.sits { 0.1 } else { 0.0 });
    let mut bit = |o, size, c| out.bit(Fine::Box, at, yaw, o, size, c, Mat::Hair);
    bit([0.0, 0.26 - low, -0.02], [0.2, 0.2, if g.sits { 0.36 } else { 0.52 }], coat);
    if g.sits { for s in [-0.09, 0.09] { bit([s, 0.0, -0.1], [0.09, 0.2, 0.24], coat); } bit([0.0, 0.26, 0.12], [0.19, 0.26, 0.18], coat); }
    let (up, ahead) = if g.sits { (0.5, 0.18) } else { (0.42, 0.3) };
    bit([0.0, up, ahead], [0.2, 0.19, 0.2], coat); bit([0.0, up + 0.02, ahead + 0.14], [0.09, 0.09, 0.12], dark);
    for s in [-0.09, 0.09] { bit([s, up + 0.16, ahead - 0.02], [0.05, 0.09, 0.06], dark); }
    bit([wag, 0.4 - low, if g.sits { -0.24 } else { -0.32 }], [0.05, 0.05, 0.2], coat);
    for (x, z, k) in [(-0.07, 0.17, 1.0), (0.07, 0.17, -1.0), (-0.07, -0.2, -1.0), (0.07, -0.2, 1.0)] { if !g.sits || z > 0.0 { bit([x, 0.0, z + step * k], [0.06, 0.28, 0.07], coat); } }
}
fn pigeon(out: &mut Moving, b: &Bird, i: usize) {
    const FEATHERS: [&str; 4] = ["#8b929c", "#6f7682", "#a59d94", "#5c626d"];
    let (at, c, fly) = ([b.x, b.y, b.z], rgb(FEATHERS[i % 4]), b.wings.is_some());
    let mut bit = |o, size, c| out.bit(Fine::Box, at, b.yaw, o, size, c, Mat::Hair);
    bit([0.0, if fly { 0.0 } else { 0.07 }, 0.0], [0.12, 0.12, 0.25], c);
    bit([0.0, if fly { 0.04 } else if b.peck { 0.03 } else { 0.17 }, if b.peck { 0.17 } else { 0.12 }], [0.075, 0.08, 0.08], rgb(FEATHERS[(i + 1) % 4]));
    if let Some(w) = b.wings { for s in [-1.0, 1.0] { bit([s * 0.2, 0.07 + w * 0.07, 0.0], [0.3, 0.025, 0.15], c); } } else { bit([0.0, 0.0, 0.01], [0.06, 0.08, 0.04], rgb("#c98a4a")); }
}
fn folk(out: &mut Moving, crowd: &Crowd, focus: (f64, f64), night: f64) {
    for a in crowd.people.iter().filter(|a| (a.x - focus.0).abs() <= SEE_PEOPLE && (a.z - focus.1).abs() <= SEE_PEOPLE) { somebody(out, a, crowd, focus, night); }
    for (i, b) in crowd.birds().iter().enumerate().filter(|(_, b)| (b.x - focus.0).abs() < 70.0 && (b.z - focus.1).abs() < 70.0) { pigeon(out, b, i); }
}
/// The time a reading was made, in milliseconds.
pub fn now_ms() -> f64 { liminal_base::clock::Clock::system().now() as f64 }
