//! Your room in the window (src/ui/home/view.mjs): looking at it in 2D or 3D, walking about in it and
//! arranging it. What is saved, and what may be, is decided by `liminal_core::home` and kept by its
//! store; this file only asks for changes and draws what comes back. `tools.rs` is the desk beside the
//! room, `pc.rs` the PC that stands in it, and `apps.rs` and `chat.rs` its programs.
mod apps;
mod chat;
mod pc;
mod tools;
#[cfg(test)]
mod tests;
use crate::app::{ink, App, View, PAPER, QUIET};
use crate::gpu::{picture_size, Air, Gpu, Look, Set};
use crate::maps::edged;
use crate::session::Desk;
use crate::view3d::Eye;
use eframe::egui::{self, pos2, vec2, Align2, Color32, CursorIcon, FontId, Key, PointerButton, Pos2, Rect, Sense, TextureHandle};
use liminal_base::{js, json, Res, Value};
use liminal_core::home::{self, catalog::{self, Part, Sits}};
use liminal_core::home_store::HomeStore;
use liminal_home::pieces::ACCENTS;
use liminal_home::plan::{self, draw_plan, read_plan, rot_of, turn_back, turn_room, yaw_of, Owner, Plan, Pose, With, NONE, RISE};
use liminal_home::room::{Album, Level, Room, Size, Thing};
use liminal_home::scene::{self, between, build_owner, build_scene, camera_of, facing, hidden_walls, inside_of, pick_thing, place_at, Cam, Shot, HOME_CAM, INSIDE_FOV, TILT, ZOOM};
use std::f64::consts::PI;
use std::path::PathBuf;
use std::time::Duration;

/// Metres a second, turns a second, the grid of the hand, how near something is used, and how far in first person.
const WALK: f64 = 2.6;
const SPIN: f64 = 2.4;
const STEP: f64 = 0.1;
const NEAR: f64 = 1.5;
const REACH: f64 = 2.6;
/// Three ways to see it: from outside, flat, and through the owner's own eyes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Seen { #[default] Solid, Flat, First }
impl Seen {
    fn read(word: &str) -> Self { match word { "2d" => Self::Flat, "first" => Self::First, _ => Self::Solid } }
    fn word(self) -> &'static str { match self { Self::Solid => "3d", Self::Flat => "2d", Self::First => "first" } }
}
/// A thing from the catalogue in the hand: it follows the pointer until it is put down.
#[derive(Clone, Debug)]
struct Hand { part: &'static str, at: Option<Spot>, rot: u8, pic: Option<String> }
/// A place for a thing; only one on a wall has a height.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Spot { x: f64, z: f64, y: Option<f64>, rot: Option<u8> }
#[derive(Clone)]
struct Drag { thing: Option<String>, grip: [f64; 3], op: Option<Value>, look: (f64, f64), cam: Cam, pan: bool, from: Pos2 }
/// The walk of the eye to the PC's screen.
struct Seat { thing: String, at: f64, from: Option<Shot>, program: Option<&'static str> }
struct Painted { plan: Plan, image: TextureHandle, at: Rect, dot: f64, stamp: u64, area: Rect }
#[derive(Default)]
pub struct Home {
    /// The world and the profile the room was read from.
    whose: Option<(String, PathBuf)>, damaged: Option<String>, state: Value, raw: Value, room: Option<Room>, lv: Vec<Level>, album: Vec<Album>,
    seen: Seen, decorating: bool, tab: usize, group: usize, search: String, chosen: Option<String>, hand: Option<Hand>, drag: Option<Drag>, preview: Option<(Value, Room)>,
    cam: Option<Cam>, glide: Option<(f64, f64, f64)>, turn: u8, me: Owner, pitch: f64, path: Vec<(f64, f64)>, then: Option<String>, on: Option<String>, back: Option<(f64, f64)>, near: Option<String>,
    seat: Option<Seat>, pub(crate) pc: Option<pc::Pc>, night: apps::Night, stamp: u64, set: Set, built: Option<(u64, [bool; 4], bool)>, moved: f64, rough: bool, shot: Option<Shot>, flat: Option<Painted>, no_card: bool,
    say: Option<String>, leave: Option<Option<String>>, /** A colour or a line that is being chosen and is not saved yet. */ typed: Vec<(String, String)>, thumbs: Vec<(String, TextureHandle)>,
}
fn snap(v: f64, s: f64) -> f64 { js::round(v / s) * s }
fn num(v: f64) -> Value { js::num(v) }
fn part_of(id: &str) -> &'static Part { catalog::find(id).expect("a piece of the catalogue") }
/// What can be done with a thing, in the words of its button.
pub(crate) fn what(t: &Thing) -> Option<&'static str> {
    Some(match t.does() { "pc" => "Use the PC", "sit" => "Sit down", "lie" => "Lie down", "arcade" => "Play Night Floor", "cat" => "Say hello", "shelf" => "Look at the books", _ if t.part.switch.is_none() => return None, _ if t.on => "Switch off", _ => "Switch on" })
}
/// Names that are never the same twice: things of a kind are told apart by their numbers.
pub(crate) fn names(room: &Room) -> Vec<String> { room.things.iter().map(|t| if room.things.iter().filter(|o| o.part.id == t.part.id).count() > 1 { format!("{} ({})", t.part.name, t.id) } else { t.part.name.to_owned() }).collect() }

impl Home {
    fn cam(&self) -> Cam { self.cam.unwrap_or(HOME_CAM) }
    fn tell(&mut self, words: impl Into<String>) { self.say = Some(words.into()); }
    fn touch(&mut self) { self.stamp += 1; }
    fn desk(&self) -> &Value { &self.state["desk"] }
    fn thing(&self, id: &str) -> Option<&Thing> { self.room.as_ref()?.thing(id) }
    fn level(&self, id: &str) -> f64 { self.room.as_ref().and_then(|r| r.at(id)).map_or(0.0, |i| self.lv[i].y) }
    /// What the PC's screen looks like from across the room: the colour of its wallpaper.
    fn screen(&self) -> u32 {
        let d = self.desk();
        match d["paper"].as_str().unwrap_or("") { "skyline" => 0x6f94f0, "dunes" => 0xf0935a, "grid" => 0xd880e0, "rain" => 0x58c8d4, "static" => 0xa9b8c8, _ => ACCENTS.iter().find(|a| d["accent"] == a.0).map_or(ACCENTS[0].2, |a| a.2) }
    }

    // ---- reading and saving
    /// Reads the room of the world that is open. Another world means another room.
    pub(crate) fn read(&mut self, d: &Desk) {
        let now = Some((d.world().to_owned(), d.root.clone()));
        if self.whose == now { return; }
        let kept = (self.seen, std::mem::take(&mut self.thumbs), std::mem::take(&mut self.set));
        *self = Self { whose: now, seen: kept.0, thumbs: kept.1, set: kept.2, stamp: self.stamp + 1, ..Self::default() };
        match d.stores().home.state() { Ok(s) => { self.seen = Seen::read(s["desk"]["look"].as_str().unwrap_or("")); self.begin(s); } Err(e) => self.damaged = Some(e.0) }
    }
    fn begin(&mut self, state: Value) {
        self.damaged = None;
        self.take(state);
        if let Some(r) = &self.room { let (x, z) = r.free_near(r.size.w / 2.0, r.size.d * 0.72); self.me = Owner { x, z, ..Owner::default() }; self.pitch = 0.0; }
    }
    /// Takes over what the store answered: the whole state, or only the part that changed.
    fn take(&mut self, got: Value) {
        let Value::Object(got) = got else { return };
        if !self.state.is_object() { self.state = json!({}); }
        if let Some(s) = self.state.as_object_mut() { s.extend(got); }
        self.album = self.state["pictures"].as_array().into_iter().flatten().map(Album::read).collect();
        self.adopt(self.state["room"].clone());
    }
    fn adopt(&mut self, raw: Value) {
        match Room::read(&raw) {
            Ok(r) => {
                self.lv = r.levels();
                if self.chosen.as_ref().is_some_and(|c| r.at(c).is_none()) { self.chosen = None; }
                if self.on.as_ref().is_some_and(|c| r.at(c).is_none()) { self.on = None; self.me = Owner { y: 0.0, pose: Pose::Stand, ..self.me }; }
                let edge = home::WALKER;
                self.me.x = self.me.x.clamp(edge, r.size.w - edge); self.me.z = self.me.z.clamp(edge, r.size.d - edge);
                self.room = Some(r); self.raw = raw;
            }
            Err(e) => self.damaged = Some(e.0),
        }
        self.preview = None;
        self.touch();
    }
    /// Asks the store for something and takes over the answer. A refusal is shown as it is worded and changes nothing.
    fn act(&mut self, d: &mut Desk, work: impl FnOnce(&HomeStore) -> Res<Value>, done: &str) -> bool {
        match self.keep(d, work) {
            Ok(_) => { if !done.is_empty() { self.tell(done); } true }
            Err(e) => { self.preview = None; self.touch(); self.tell(e.0); false }
        }
    }
    fn keep(&mut self, d: &mut Desk, work: impl FnOnce(&HomeStore) -> Res<Value>) -> Res<Value> {
        d.may()?;
        let got = work(&d.stores().home)?;
        self.take(got.clone());
        d.touched();
        Ok(got)
    }
    fn ask(&mut self, d: &mut Desk, op: Value, done: &str) -> bool { self.act(d, |s| s.change(&op), done) }
    fn undo(&mut self, d: &mut Desk, back: bool) { if self.state[if back { "canUndo" } else { "canRedo" }] == true { self.act(d, |s| if back { s.undo() } else { s.redo() }, ""); } }
    /// Changes the PC's settings, which hold how the room is seen as well.
    fn set_desk(&mut self, d: &mut Desk, change: Value) -> Res<()> { d.may()?; let desk = d.stores().home.set_desk(&change)?; self.take(json!({ "desk": desk })); Ok(()) }

    // ---- looking
    fn look(&mut self, d: &mut Desk, to: Seen) {
        let to = if self.no_card { Seen::Flat } else { to };
        self.seen = to; self.glide = None; self.near = None;
        if to == Seen::First { self.pitch = -0.08; if self.me.pose == Pose::Stand { self.me.yaw = snap(self.me.yaw, PI / 2.0); } }
        if !d.look && self.desk()["look"] != to.word() { if let Err(e) = self.set_desk(d, json!({ "look": to.word() })) { self.tell(e.0); } }
        self.touch();
    }
    fn spin(&mut self, by: f64) {
        match self.seen { Seen::Flat => self.turn = (self.turn + if by > 0.0 { 1 } else { 3 }) % 4, Seen::First => self.me.yaw += by * PI / 4.0, Seen::Solid => { let yaw = self.cam().yaw; self.glide = Some((yaw, snap(yaw + by * PI / 4.0, PI / 8.0), 0.0)); } }
        self.touch();
    }
    fn zoom(&mut self, by: f64) { let c = self.cam(); self.cam = Some(Cam { zoom: (c.zoom * by).clamp(ZOOM.0, ZOOM.1), ..c }); }
    /// Which way the picture faces, in quarter turns: what is right and up on the screen.
    fn facing_turn(&self) -> u8 { match self.seen { Seen::Flat => self.turn, s => (js::round(if s == Seen::First { -self.me.yaw } else { self.cam().yaw } / (PI / 2.0)) as i64).rem_euclid(4) as u8 } }

    // ---- walking and using
    fn go_to(&mut self, d: &mut Desk, x: f64, z: f64, then: Option<String>) {
        self.get_up();
        let Some(r) = &self.room else { return };
        self.path = r.route((self.me.x, self.me.z), x, z);
        self.then = then;
        if self.path.is_empty() { if let Some(id) = self.then.take() { self.do_with(d, &id); } }
    }
    fn get_up(&mut self) {
        if !matches!(self.me.pose, Pose::Sit | Pose::Lie) { return; }
        let (x, z) = self.back.take().unwrap_or_else(|| self.room.as_ref().map_or((self.me.x, self.me.z), |r| r.free_near(self.me.x, self.me.z)));
        self.me = Owner { x, z, y: 0.0, pose: Pose::Stand, ..self.me }; self.on = None;
        self.touch();
    }
    /// Moves the owner for a moment of the clock: `ahead` and `side` from the keys, else along the way they were sent.
    fn walk(&mut self, d: &mut Desk, dt: f64, ahead: f64, side: f64, fast: bool) -> bool {
        let (mut dx, mut dz, mut dt) = (0.0, 0.0, dt);
        if ahead != 0.0 || side != 0.0 {
            self.get_up(); self.path.clear(); self.then = None;
            (dx, dz) = match self.seen {
                Seen::First => { let (s, c) = self.me.yaw.sin_cos(); (s * ahead + c * side, -c * ahead + s * side) }
                Seen::Flat => turn_back(Size { w: 0.0, d: 0.0, h: 0.0 }, self.turn, side, -ahead),
                Seen::Solid => { let (s, c) = self.cam().yaw.sin_cos(); (c * side - s * ahead, -s * side - c * ahead) }
            };
        } else if let Some(&(x, z)) = self.path.first() {
            let far = (x - self.me.x).hypot(z - self.me.z);
            if far < 0.06 {
                self.path.remove(0);
                if self.path.is_empty() { self.me.pose = Pose::Stand; if let Some(id) = self.then.take() { self.do_with(d, &id); } }
                return true;
            }
            (dx, dz) = ((x - self.me.x) / far, (z - self.me.z) / far);
            dt = dt.min(far / WALK);
        }
        let n = dx.hypot(dz);
        let Some(r) = &self.room else { return false };
        if n == 0.0 { if self.me.pose == Pose::Walk { self.me.pose = Pose::Stand; return true; } return false; }
        let step = WALK * dt * if fast { 1.7 } else { 1.0 };
        let past = r.stuck_in(self.me.x, self.me.z);
        let (x, z) = (self.me.x + dx / n * step, self.me.z + dz / n * step);
        if r.free(x, self.me.z, &past) { self.me.x = x; }
        if r.free(self.me.x, z, &past) { self.me.z = z; }
        if self.seen != Seen::First { self.me.yaw = dx.atan2(-dz); }
        self.me.pose = Pose::Walk; self.me.stride += dt * 9.0;
        true
    }
    /// What the owner could use from where they are: the nearest thing, or in first person what they look at.
    fn nearest(&self) -> Option<String> {
        let r = self.room.as_ref()?;
        if self.decorating { return None; }
        let on = self.on.as_deref();
        if self.seen == Seen::First {
            let (ray, hidden) = (self.shot.as_ref()?.ray(0.0, 0.0), [false; 4]);
            if let Some((i, far)) = pick_thing(r, &self.lv, &ray, hidden, on) { if far <= REACH && what(&r.things[i]).is_some() { return Some(r.things[i].id.clone()); } }
            // Else what is closest to the middle of the picture, though never through a wall or a wardrobe.
            let (mut best, mut near) = (None, 0.965);
            for (i, t) in r.things.iter().enumerate() {
                if what(t).is_none() || Some(t.id.as_str()) == on { continue; }
                let v = [t.x - ray.from[0], self.lv[i].y + t.part.size[1] / 2.0 - ray.from[1], t.z - ray.from[2]];
                let far = v.iter().map(|c| c * c).sum::<f64>().sqrt();
                let k = (0..3).map(|n| v[n] * ray.dir[n]).sum::<f64>() / far.max(1e-9);
                if far > REACH || k <= near { continue; }
                let way = pick_thing(r, &self.lv, &scene::Ray { from: ray.from, dir: v.map(|c| c / far.max(1e-9)) }, hidden, on);
                if way.is_none_or(|(w, d)| w == i || d >= far || self.lv[i].under == Some(w) || self.lv[w].under == Some(i)) { best = Some(t.id.clone()); near = k; }
            }
            return best;
        }
        let (mut best, mut far) = (None, NEAR);
        for t in &r.things {
            if what(t).is_none() || Some(t.id.as_str()) == on { continue; }
            let d = gap(t, self.me.x, self.me.z);
            if d < far - if t.does() == "pc" { 0.0 } else { 0.25 } { best = Some(t.id.clone()); far = d; }
        }
        best
    }
    /// Where to stand to use a thing: before it, else beside it.
    fn before(&self, t: &Thing) -> (f64, f64) {
        let Some(r) = &self.room else { return (t.x, t.z) };
        let around = |t: &Thing| { let (hx, hz) = (t.part.size[0] / 2.0 + 0.38, t.part.size[2] / 2.0 + 0.38); (hx, hz) };
        let mut out = vec![];
        if let Some(host) = r.at(&t.id).and_then(|i| self.lv[i].under).map(|i| &r.things[i]) { let (hx, hz) = around(host); out.extend([(0.0, hz), (0.0, -hz), (hx, 0.0), (-hx, 0.0)].map(|(a, b)| host.spot(a, b))); }
        let (hx, hz) = around(t);
        out.extend([(0.0, hz), (hx, 0.0), (-hx, 0.0), (0.0, -hz)].map(|(a, b)| t.spot(a, b)));
        out.iter().copied().find(|(x, z)| r.free(*x, *z, &[])).unwrap_or(out[0])
    }
    /// Uses a thing, walking to it first unless it is near, on a wall or looked at.
    fn use_thing(&mut self, d: &mut Desk, id: &str) {
        let Some(t) = self.thing(id).cloned() else { return };
        if self.seen == Seen::First || gap(&t, self.me.x, self.me.z) < 1.1 || matches!(t.part.sits, Sits::Wall | Sits::Ceiling) { self.do_with(d, id); return; }
        let (x, z) = self.before(&t);
        self.go_to(d, x, z, Some(id.to_owned()));
    }
    fn do_with(&mut self, d: &mut Desk, id: &str) {
        let Some(t) = self.thing(id).cloned() else { return };
        let line = match t.does() {
            "pc" => return self.sit_at_pc(d, Some(id), None), "arcade" => return self.sit_at_pc(d, Some(id), Some("floor")), "sit" | "lie" => return self.settle_on(&t),
            "cat" if t.part.switch.is_some() => { self.tell("The little robot blinks twice."); return; }
            "cat" => { self.tell("The station cat opens one eye and goes back to sleep."); return; } "shelf" => { self.tell("You read the spines for a while. Your own notes are on the PC."); return; }
            "fish" => "The fish swim over to look at you.".to_owned(), "radio" if !t.on => "The radio glows. Dream Radio has not been moved into this edition, so it plays nothing.".into(),
            _ => format!("{} {}.", t.part.name, if t.on { "off" } else { "on" }),
        };
        if t.part.switch.is_some() { self.ask(d, json!({ "do": "change", "id": id, "on": !t.on }), &line); } else { self.tell(line); }
    }
    fn settle_on(&mut self, t: &Thing) {
        let [ox, oy, oz] = t.piece.seat.unwrap_or([0.0, t.part.size[1], 0.0]);
        let ((x, z), y) = (t.spot(ox, oz), self.level(&t.id));
        let free = self.room.as_ref().is_some_and(|r| r.free(self.me.x, self.me.z, &[]));
        self.back = Some(if free { (self.me.x, self.me.z) } else { let (x, z) = self.before(t); self.room.as_ref().map_or((x, z), |r| r.free_near(x, z)) });
        self.me = Owner { x, z, y: y + oy, yaw: yaw_of(t.rot), pose: if t.does() == "lie" { Pose::Lie } else { Pose::Sit }, stride: 0.0 };
        self.on = Some(t.id.clone()); self.path.clear();
        self.touch();
    }
    /// To the PC: the chair before it if there is one, then into its screen.
    fn sit_at_pc(&mut self, d: &mut Desk, id: Option<&str>, program: Option<&'static str>) {
        let Some(r) = &self.room else { return };
        let Some(t) = r.things.iter().find(|t| id.map_or(t.does() == "pc", |i| t.id == i)).cloned() else { self.tell("There is no PC in your room. Put one on a desk: Decorate, Screens and sound."); return };
        if self.decorating { self.decorate(false); }
        let (fx, fz) = t.spot(0.0, 0.75);
        let r = self.room.as_ref().expect("looked at above");
        let chair = r.things.iter().filter(|o| o.does() == "sit").map(|o| ((o.x - fx).hypot(o.z - fz), o)).reduce(|a, b| if b.0 < a.0 { b } else { a }).filter(|c| c.0 < 0.9).map(|c| c.1.clone());
        let ((x, z), stand) = { let at = self.before(&t); (at, r.free(at.0, at.1, &[])) };
        if t.part.switch.is_some() && !t.on && !d.look { self.ask(d, json!({ "do": "change", "id": t.id, "on": true }), ""); }
        if let Some(c) = chair { self.settle_on(&c); } else if stand { self.get_up(); self.me = Owner { x, z, yaw: (t.x - x).atan2(-(t.z - z)), ..self.me }; }
        self.path.clear();
        if self.seen == Seen::Flat || self.shot.is_none() { self.pc = Some(pc::Pc::new(program)); } else { self.seat = Some(Seat { thing: t.id, at: 0.0, from: None, program }); }
        self.touch();
    }
    /// Closes what is open on the PC, which saves a note that is being written, and stands up from it.
    fn leave_pc(&mut self, d: &mut Desk) { let mut n = std::mem::take(&mut self.night); n.close(self, d); self.night = n; self.stand_up(); }
    fn stand_up(&mut self) { self.pc = None; self.seat = None; self.get_up(); self.touch(); }

    // ---- arranging
    fn decorate(&mut self, on: bool) { self.decorating = on; self.hand = None; self.drag = None; self.preview = None; if on { self.get_up(); self.path.clear(); } else { self.chosen = None; } self.typed.clear(); self.touch(); }
    fn hold(&mut self, id: &'static str, pic: Option<String>) {
        self.hand = Some(Hand { part: id, at: None, rot: 0, pic }); self.chosen = None;
        self.tell(format!("{} is in your hand. Press where it goes. R turns it, Esc puts it back.", part_of(id).name));
        self.touch();
    }
    fn choose(&mut self, id: Option<String>) { self.chosen = id; self.hand = None; self.typed.clear(); self.touch(); }
    fn put_down(&mut self, d: &mut Desk, at: Spot, again: bool) {
        let Some(h) = self.hand.clone() else { return };
        let p = part_of(h.part);
        let mut op = json!({ "do": "add", "part": p.id, "x": num(at.x), "z": num(at.z), "rot": at.rot.unwrap_or(h.rot) });
        if p.sits == Sits::Wall { op["y"] = num(at.y.unwrap_or(p.y)); }
        if let Some(pic) = h.pic { op["pic"] = pic.into(); }
        if !again { self.hand = None; self.tell(""); }
        if self.ask(d, op, "") && !again { self.chosen = self.room.as_ref().and_then(|r| r.things.last()).map(|t| t.id.clone()); }
    }
    fn turn_it(&mut self, d: &mut Desk, by: u8) {
        if let Some(h) = &mut self.hand { h.rot = (h.at.and_then(|a| a.rot).unwrap_or(h.rot) + by) % 4; let rot = h.rot; if let Some(a) = &mut h.at { a.rot = Some(rot); } self.touch(); return; }
        let (Some(t), Some(r)) = (self.chosen.as_ref().and_then(|c| self.thing(c)), &self.room) else { return };
        let rot = (t.rot + by) % 4;
        let mut op = json!({ "do": "move", "id": t.id, "rot": rot });
        // A thing on a wall turns to the next wall, keeping its place along it.
        if t.part.sits == Sits::Wall { if rot % 2 == 1 { op["z"] = num(t.x / r.size.w * r.size.d); } else { op["x"] = num(t.z / r.size.d * r.size.w); } }
        self.ask(d, op, "");
    }
    /// One step in the directions of the screen: right and down.
    fn nudge(&mut self, d: &mut Desk, dx: f64, dy: f64, g: f64) {
        let Some(t) = self.chosen.as_ref().and_then(|c| self.thing(c)) else { return };
        let (x, z) = turn_back(Size { w: 0.0, d: 0.0, h: 0.0 }, self.facing_turn(), dx * g, dy * g);
        let mut op = json!({ "do": "move", "id": t.id });
        let or = |a: f64| if a.abs() > 1e-9 { a } else { dx * g };
        if t.part.sits == Sits::Wall {
            if dx != 0.0 { if t.rot % 2 == 1 { op["z"] = num(t.z + or(z)); } else { op["x"] = num(t.x + or(x)); } }
            if dy != 0.0 { op["y"] = num((t.y - dy * g).max(0.0)); }
        } else { op["x"] = num(t.x + x); op["z"] = num(t.z + z); }
        self.ask(d, op, "");
    }
    /// The same for the thing in the hand, which begins in the middle of the room.
    fn carry(&mut self, dx: f64, dy: f64, g: f64) {
        let (q, Some(r), Some(h)) = (self.facing_turn(), &self.room, &mut self.hand) else { return };
        let (p, (x, z)) = (part_of(h.part), turn_back(Size { w: 0.0, d: 0.0, h: 0.0 }, q, dx * g, dy * g));
        let mut a = h.at.unwrap_or(Spot { x: r.size.w / 2.0, z: r.size.d / 2.0, y: None, rot: Some(h.rot) });
        if p.sits == Sits::Wall {
            let rot = a.rot.unwrap_or(h.rot);
            if dx != 0.0 { let along = if (x + z).abs() > 1e-9 { x + z } else { dx * g }; if rot % 2 == 1 { a.z += along; } else { a.x += along; } }
            a = Spot { y: Some((a.y.unwrap_or(p.y) - dy * g).max(0.0)), rot: Some(rot), ..a };
        } else { a.x += x; a.z += z; }
        h.at = Some(a);
        // It never goes on beyond the wall unseen.
        if let Some(g) = self.ghost() { if let Some(a) = self.hand.as_mut().and_then(|h| h.at.as_mut()) { a.x = g.x; a.z = g.z; if p.sits == Sits::Wall { a.y = Some(g.y); } } }
        self.touch();
    }
    fn away(&mut self, d: &mut Desk) {
        let Some(t) = self.chosen.as_ref().and_then(|c| self.thing(c)) else { return };
        let (id, words) = (t.id.clone(), format!("{} put away. Undo brings it back.", t.part.name));
        self.ask(d, json!({ "do": "remove", "id": id }), &words);
    }
    /// The thing in the hand as it would stand, moved the least that keeps it in the room.
    fn ghost(&self) -> Option<Thing> {
        let (r, h) = (self.room.as_ref()?, self.hand.as_ref()?);
        let (a, p) = (h.at?, part_of(h.part));
        let mut op = json!({ "do": "add", "part": p.id, "x": num(a.x), "z": num(a.z), "rot": a.rot.unwrap_or(h.rot) });
        if p.sits == Sits::Wall { op["y"] = num(a.y.unwrap_or(p.y)); }
        if let Some(pic) = &h.pic { op["pic"] = pic.clone().into(); }
        // The core settles it, in a room of the same size with nothing else in it.
        let mut bare = home::empty_room();
        bare["size"] = json!({ "w": num(r.size.w), "d": num(r.size.d), "h": num(r.size.h) });
        let made = home::change(&bare, &op).ok()?;
        Thing::read(&made["things"][0]).ok()
    }

    // ---- where the pointer means
    fn ray(&self, p: Pos2, rect: Rect) -> Option<scene::Ray> { Some(self.shot.as_ref()?.ray(f64::from((p.x - rect.center().x) / rect.width() * 2.0), f64::from((rect.center().y - p.y) / rect.height() * 2.0))) }
    fn hidden(&self) -> [bool; 4] { match (&self.shot, &self.room) { (Some(s), Some(r)) if self.seen == Seen::Solid => hidden_walls(r.size, s.eye), _ => [false; 4] } }
    fn dot(&self, p: Pos2) -> Option<(f64, f64)> { let f = self.flat.as_ref()?; Some((f64::from(p.x - f.at.left()) / f.dot, f64::from(p.y - f.at.top()) / f.dot)) }
    fn under(&self, p: Pos2, rect: Rect) -> Option<String> {
        let r = self.room.as_ref()?;
        let i = if self.seen == Seen::Flat { let (x, y) = self.dot(p)?; read_plan(r, &self.flat.as_ref()?.plan, x, y).thing? } else { pick_thing(r, &self.lv, &self.ray(p, rect)?, self.hidden(), None)?.0 };
        r.things.get(i).map(|t| t.id.clone())
    }
    fn floor_under(&self, p: Pos2, rect: Rect) -> Option<(f64, f64)> {
        let r = self.room.as_ref()?;
        if self.seen == Seen::Flat { let (x, y) = self.dot(p)?; let u = read_plan(r, &self.flat.as_ref()?.plan, x, y); return (u.mark != NONE).then_some((u.x, u.z)); }
        let at = place_at(r, &self.lv, part_of("chair_wood"), &self.ray(p, rect)?, self.hidden(), None)?;
        Some((at.x, at.z))
    }
    /// Where the pointer means, for a piece. `g` is the grid it keeps to.
    fn point_at(&self, p: Pos2, rect: Rect, part: &Part, but: Option<&str>, g: f64) -> Option<Spot> {
        let r = self.room.as_ref()?;
        let at = if self.seen != Seen::Flat { let a = place_at(r, &self.lv, part, &self.ray(p, rect)?, self.hidden(), but)?; Spot { x: a.x, z: a.z, y: a.y, rot: a.rot } } else {
            let (plan, turn) = (&self.flat.as_ref()?.plan, self.turn);
            let (px, py) = self.dot(p)?;
            let (q, size, fz) = (read_plan(r, plan, px, py), turn_room(r.size, turn), (py - plan.oy) / plan.scale);
            if part.sits == Sits::Wall {
                // Near a side wall it hangs there; else on the wall one looks at, or the near one from the floor in front of it.
                let side = if q.across < 0.45 { 3u8 } else if q.across > size.w - 0.45 { 1 } else if fz > size.d - 0.45 { 2 } else { 0 };
                let up = if side == 0 && fz < 0.0 { -fz / RISE - part.size[1] / 2.0 } else { part.y };
                let (fx, fy) = match side { 0 => (q.across, 0.0), 2 => (q.across, size.d), s => (if s == 3 { 0.0 } else { size.w }, (fz + part.y * RISE).clamp(0.0, size.d)) };
                let (x, z) = turn_back(r.size, turn, fx, fy);
                Spot { x, z, y: Some(if part.y == 0.0 { 0.0 } else { up.max(0.0) }), rot: Some((side + 4 - turn) % 4) }
            } else {
                let mut at = (q.x, q.z);
                if part.sits == Sits::Ceiling { at = turn_back(r.size, turn, q.across, fz + r.size.h * RISE); }
                if part.sits == Sits::Top {
                    let mut top = 0.0;
                    for (i, t) in r.things.iter().enumerate() {
                        if but.is_some() && (Some(t.id.as_str()) == but || self.lv[i].under.is_some_and(|u| Some(r.things[u].id.as_str()) == but)) { continue; }
                        for [ox, oz, tw, td, th] in t.part.tops {
                            let h = self.lv[i].y + th;
                            if h <= top { continue; }
                            let ((x, z), (cx, cz)) = (turn_back(r.size, turn, q.across, fz + h * RISE), t.spot(*ox, *oz));
                            let (hx, hz) = if t.rot % 2 == 1 { (td / 2.0, tw / 2.0) } else { (tw / 2.0, td / 2.0) };
                            if (x - cx).abs() <= hx && (z - cz).abs() <= hz { top = h; at = (x, z); }
                        }
                    }
                }
                Spot { x: at.0, z: at.1, y: None, rot: None }
            }
        };
        Some(Spot { x: snap(at.x, g), z: snap(at.z, g), y: at.y.map(|y| snap(y, g)), ..at })
    }
    /// A thing dragged to where the pointer means. The core says what the room would be; a place it refuses keeps the thing where it was.
    fn drag_to(&mut self, p: Pos2, rect: Rect, g: f64) {
        let Some((id, grip)) = self.drag.as_ref().and_then(|d| d.thing.clone().map(|t| (t, d.grip))) else { return };
        let Some(t) = self.thing(&id) else { return };
        let (part, rot) = (t.part, t.rot);
        let Some(at) = self.point_at(p, rect, part, Some(&id), 0.01) else { return };
        let same = at.rot.is_none_or(|r| r == rot);
        let mut op = json!({ "do": "move", "id": id, "x": num(snap(at.x + if same { grip[0] } else { 0.0 }, g)), "z": num(snap(at.z + if same { grip[1] } else { 0.0 }, g)) });
        if let Some(r) = at.rot { op["rot"] = r.into(); op["y"] = num(snap(at.y.unwrap_or(0.0) + grip[2], g).max(0.0)); }
        if let Ok(raw) = home::change(&self.raw, &op) { if let Ok(room) = Room::read(&raw) { self.preview = Some((raw, room)); if let Some(d) = &mut self.drag { d.op = Some(op); } self.chosen = Some(id); self.touch(); } }
    }
}
/// How far a point of the floor is from the edge of a thing.
fn gap(t: &Thing, x: f64, z: f64) -> f64 { let [x0, z0, x1, z1] = t.footprint(); (x0 - x).max(x - x1).max(0.0).hypot((z0 - z).max(z - z1).max(0.0)) }

// ---- the window
impl App {
    /// The room in the middle of the window. `ask` is how the command line wants it seen.
    pub(crate) fn your_room(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        let mut h = self.room_view.take().unwrap_or_default();
        let asked = std::mem::replace(&mut self.view, View::Room);
        let Some(d) = self.desk.as_mut() else { ui.centered_and_justified(|ui| ui.label(&self.why)); self.room_view = Some(h); return };
        h.read(d);
        h.no_card = frame.wgpu_render_state().is_none();
        match asked { View::RoomFlat => h.seen = Seen::Flat, View::RoomSolid => h.seen = Seen::Solid, View::RoomPc => h.pc = Some(pc::Pc::on()), _ => {} }
        if h.no_card && h.seen != Seen::Flat { h.seen = Seen::Flat; h.tell("This computer cannot draw the room in 3D, so it is shown in 2D."); }
        if let Some(why) = h.damaged.clone() {
            ui.vertical_centered(|ui| {
                ui.add_space(60.0); ui.label(why);
                if ui.add_enabled(!d.look, egui::Button::new("Start over")).clicked() { match d.stores().home.start_over() { Ok(s) => h.begin(s), Err(e) => h.tell(e.0) } }
            });
        } else if h.pc.is_some() { pc::draw(ui, &mut h, d, self.reading.as_ref()); } else {
            egui::Frame::NONE.inner_margin(egui::Margin::symmetric(8, 3)).show(ui, |ui| h.bar(ui, d));
            let gpu = &mut self.gpu;
            h.stage(ui, frame, d, |s| gpu.get_or_insert_with(|| Gpu::new(&s.device)));
        }
        if let Some(words) = h.say.take() { self.say = words; }
        if let Some(to) = h.leave.take() { self.view = View::Flat; if let Some(id) = to { self.open_tool(&id); } }
        self.room_view = Some(h);
    }
    /// Goes to the room, or straight to its PC. Answers false for anything that is not a way there.
    pub(crate) fn to_room(&mut self, way: &str) -> bool {
        if !matches!(way, "go:room" | "go:pc") { return false; }
        self.view = if way == "go:pc" { View::RoomPc } else { View::Room }; self.panel = None;
        true
    }
}
/// The light a room is drawn under. Its lamps are in the colours already.
const AIR: Air = Air { sun: scene::SUN, sun_color: scene::SUN_COLOR, ambient: scene::AMBIENT, fog: scene::FOG, zenith: scene::ZENITH, density: 0.0, night: scene::NIGHT, wet: 0.0 };
impl Home {
    fn bar(&mut self, ui: &mut egui::Ui, d: &mut Desk) {
        let Some(name) = self.room.as_ref().map(|r| r.name.clone()) else { return };
        ui.horizontal_wrapped(|ui| {
            ui.label(egui::RichText::new(name).strong().color(ink(0xffc999)));
            ui.separator();
            for (to, words, hint) in [(Seen::Flat, "2D", "V"), (Seen::Solid, "3D", "V"), (Seen::First, "First person", "See the room through your own eyes (F)")] {
                if ui.add_enabled(to == Seen::Flat || !self.no_card, egui::Button::selectable(self.seen == to, words)).on_hover_text(hint).clicked() { self.look(d, to); }
            }
            for (glyph, heard, by) in [("⟲", "Turn the room left", -1.0), ("⟳", "Turn the room right", 1.0)] { if tools::button(ui, true, glyph, heard) { self.spin(by); } }
            ui.separator();
            // A copy that is only looked at keeps every control that would change it switched off, and says why.
            let can = !d.look;
            if ui.add_enabled(can, egui::Button::selectable(self.decorating, if self.decorating { "Done decorating" } else { "Decorate" })).on_hover_text("B").on_disabled_hover_text(crate::session::LOOK_ONLY).clicked() { self.decorate(!self.decorating); }
            if ui.add_enabled(can && self.state["canUndo"] == true, egui::Button::new("Undo")).on_hover_text("Ctrl+Z").clicked() { self.undo(d, true); }
            if ui.add_enabled(can && self.state["canRedo"] == true, egui::Button::new("Redo")).on_hover_text("Ctrl+Y").clicked() { self.undo(d, false); }
            ui.separator();
            if ui.button("Use the PC").clicked() { self.sit_at_pc(d, None, None); }
            if ui.button("Leave the room").clicked() { self.leave = Some(None); }
        });
    }
    fn help(&self) -> &'static str {
        match (self.hand.is_some(), self.decorating, self.seen == Seen::First) {
            (true, ..) => "Click where it goes · R turn · Shift keeps another in your hand · Esc puts it back",
            (_, true, true) => "Click a thing to choose it, drag it to move it · drag beside it to look round · WASD walk · R turn · Delete put away · Esc done",
            (_, true, _) => "Click a thing to choose it, drag it to move it · R turn · arrow keys nudge · Delete put away · Esc done",
            (_, _, true) => "Drag to look round · WASD walk · arrows turn · E uses what you look at · F see it from outside · B decorate · Esc leave",
            _ => "Click the floor to walk, or a thing to use it · WASD walk · E use · Q turn · V 2D or 3D · F first person · B decorate · Esc leave",
        }
    }
    fn stage<'a>(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame, d: &mut Desk, gpu: impl FnOnce(&eframe::egui_wgpu::RenderState) -> &'a mut Gpu) {
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        let about = self.room.as_ref().map_or(String::new(), |r| format!("{}, {} thing{}. {}", r.name, r.things.len(), if r.things.len() == 1 { "" } else { "s" }, self.help()));
        r.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Application, true, about.clone()));
        let dt = ui.input(|i| f64::from(i.stable_dt.min(0.1)));
        self.keys(ui, d, r.id, dt);
        self.hand_on(ui, d, rect, &r);
        if let Some((from, to, at)) = self.glide { let at = (at + dt * 3.4).min(1.0); let k = at * at * (3.0 - 2.0 * at); self.cam = Some(Cam { yaw: from + (to - from) * k, ..self.cam() }); self.glide = (at < 1.0).then_some((from, to, at)); ui.ctx().request_repaint(); }
        if let Some(s) = &mut self.seat { s.at = (s.at + dt * 1.9).min(1.0); if s.at >= 1.0 { self.pc = Some(pc::Pc::new(s.program)); self.seat = None; } ui.ctx().request_repaint(); }
        ui.painter().rect_filled(rect, 0.0, ink(0x0b0812));
        match frame.wgpu_render_state().cloned() { Some(state) if self.seen != Seen::Flat => self.solid(ui, &state, rect, gpu(&state)), _ => self.paint(ui, rect) }
        self.near = self.nearest();
        let p = ui.painter().with_clip_rect(rect);
        if self.seen == Seen::First && self.seat.is_none() && !self.decorating { p.circle(rect.center(), 3.0, if self.near.is_some() { ink(0xffe7a8) } else { ink(QUIET) }, egui::Stroke::new(1.0, Color32::BLACK)); }
        let fits = p.layout(self.help().to_owned(), FontId::proportional(12.0), ink(QUIET), rect.width() - 24.0);
        let at = rect.left_bottom() + vec2(12.0, -8.0 - fits.size().y);
        p.rect_filled(Rect::from_min_size(at, fits.size()).expand(4.0), 4.0, Color32::from_rgba_unmultiplied(11, 8, 18, 190));
        p.galley(at, fits, ink(QUIET));
        if r.has_focus() { p.rect_stroke(rect.shrink(1.0), 0.0, egui::Stroke::new(1.0, ink(0x6b5aa8)), egui::StrokeKind::Inside); }
        let words = match self.near.as_ref().and_then(|id| self.thing(id)) { Some(t) => what(t).map(|w| format!("E · {w}: {}", t.part.name)), None => self.on.is_some().then(|| "E · Get up".into()) };
        if let (Some(words), None) = (words, &self.seat) {
            let wide = p.layout_no_wrap(words.clone(), FontId::proportional(15.0), Color32::WHITE).size().x + 28.0;
            if ui.put(Rect::from_center_size(pos2(rect.center().x, rect.bottom() - 58.0), vec2(wide, 30.0)), egui::Button::new(egui::RichText::new(words).size(15.0).color(ink(0xffe7a8))).fill(ink(0x1f1b38))).clicked() { self.use_near(d); }
        }
        if let (Some(id), true) = (&self.chosen, self.decorating) { if let Some(t) = self.thing(id) { edged(&p, pos2(rect.center().x, rect.top() + 12.0), Align2::CENTER_TOP, t.part.name, FontId::proportional(14.0), ink(PAPER)); } }
    }
    fn use_near(&mut self, d: &mut Desk) { if let Some(id) = self.near.clone() { self.use_thing(d, &id); } else if self.on.is_some() { self.get_up(); } }
    fn solid(&mut self, ui: &mut egui::Ui, state: &eframe::egui_wgpu::RenderState, rect: Rect, gpu: &mut Gpu) {
        let Some(size) = self.room.as_ref().map(|r| r.size) else { return };
        let (aspect, inside, now) = (f64::from(rect.width() / rect.height().max(1.0)), self.seen == Seen::First, ui.input(|i| i.time));
        let mut shot = if inside {
            let rise = match self.me.pose { Pose::Sit => -0.75, Pose::Lie => -1.25, Pose::Walk => self.me.stride.sin() * 0.02, Pose::Stand => 0.0 };
            inside_of(&self.me, self.pitch, aspect, size, rise, INSIDE_FOV)
        } else { camera_of(self.cam(), aspect, size, 0.0) };
        if let Some(mut s) = self.seat.take() {
            let from = s.from.get_or_insert_with(|| self.shot.clone().unwrap_or_else(|| shot.clone()));
            if let Some(t) = self.thing(&s.thing) { shot = between(from, &facing(t, self.level(&s.thing), aspect), s.at); }
            self.seat = Some(s);
        }
        let hidden = hidden_walls(size, shot.eye);
        let same = self.shot.as_ref() == Some(&shot);
        self.shot = Some(shot);
        let (key, ghost) = ((self.stamp, hidden, inside), self.ghost());
        let fresh = self.built != Some(key);
        let shown = self.preview.as_ref().map(|p| &p.1).or(self.room.as_ref()).expect("a room is shown");
        let with = With { pictures: &self.album, screen: Some(self.screen()) };
        if fresh { let made = build_scene(shown, scene::Ask { with, hidden, roof: inside, ghost: ghost.as_ref(), chosen: self.chosen.as_deref().filter(|_| self.decorating) }); self.set.fix(&state.device, &made); self.built = Some(key); }
        let moving = !same || fresh || self.me.pose == Pose::Walk || !self.path.is_empty();
        if moving { self.moved = now; }
        // A computer that draws with its processor gets a quick picture while something moves, and a sharp one when it rests.
        let rest = now - self.moved > 0.16;
        if moving { self.rough = ui.input(|i| i.stable_dt) > 0.03; ui.ctx().request_repaint(); }
        if moving || self.set.last().is_none() || (self.rough && rest) {
            if !moving { self.rough = false; }
            let owner = if inside { Default::default() } else { build_owner(shown, &self.lv, &self.me, with.screen) };
            self.set.live(state, &owner);
            let s = self.shot.as_ref().expect("set above");
            let at = s.eye.map(|v| v as f32);
            gpu.draw(state, &mut self.set, picture_size((rect.width(), rect.height()), 0, if self.rough { 1.0 } else { 2.0 }), &Eye::from_matrix(s.view_proj, at, at, 1.0, 0.0), &AIR, Look { dither: false, windows: false, snap: false, smooth: true }, 0.0);
        } else if self.rough { ui.ctx().request_repaint_after(Duration::from_millis(60)); }
        if let Some(id) = self.set.last() { ui.painter().with_clip_rect(rect).image(id, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE); }
    }
    /// The room flat: a small picture of dots, each a whole number of the window's points wide.
    fn paint(&mut self, ui: &mut egui::Ui, area: Rect) {
        let Some(size) = self.room.as_ref().map(|r| r.size) else { return };
        if self.me.pose == Pose::Walk { self.touch(); }
        if self.flat.as_ref().is_none_or(|f| f.stamp != self.stamp || f.area != area) {
            let free = Rect::from_min_max(area.min + vec2(8.0, 8.0), area.max - vec2(8.0, 44.0));
            let turned = turn_room(size, self.turn);
            let (wide, tall) = (turned.w + 0.34, turned.d + 0.34 + turned.h * RISE);
            let fit = (f64::from(free.width()) / wide).min(f64::from(free.height()) / tall);
            let dot = js::round(fit / 34.0).max(2.0);
            let scale = (fit / dot).floor().max(10.0);
            let ghost = self.ghost();
            let shown = self.preview.as_ref().map(|p| &p.1).or(self.room.as_ref()).expect("a room is shown");
            let made = draw_plan(shown, plan::Ask { scale, turn: self.turn, with: With { pictures: &self.album, screen: Some(self.screen()) }, owner: Some(self.me), facing: rot_of(self.me.yaw), ghost: ghost.as_ref(), chosen: self.chosen.as_deref().filter(|_| self.decorating) });
            let image = egui::ColorImage::from_rgba_unmultiplied([made.w, made.h], &made.rgba);
            let image = match self.flat.take() { Some(mut f) => { f.image.set(image, egui::TextureOptions::NEAREST); f.image } None => ui.ctx().load_texture("room", image, egui::TextureOptions::NEAREST) };
            let (w, h) = (made.w as f32 * dot as f32, made.h as f32 * dot as f32);
            let at = Rect::from_min_size(pos2((free.center().x - w / 2.0).round(), (free.center().y - h / 2.0).round()), vec2(w, h));
            self.flat = Some(Painted { plan: made, image, at, dot, stamp: self.stamp, area });
        }
        if let Some(f) = &self.flat { ui.painter().with_clip_rect(area).image(f.image.id(), f.at, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE); }
        if self.me.pose == Pose::Walk || !self.path.is_empty() { ui.ctx().request_repaint(); }
    }
    /// The hand on the room: a press uses or chooses a thing, a drag moves it, turns the room or looks round.
    fn hand_on(&mut self, ui: &egui::Ui, d: &mut Desk, rect: Rect, r: &egui::Response) {
        if self.seat.is_some() || self.room.is_none() { return; }
        let (at, origin, keys, wheel, up) = ui.input(|i| (i.pointer.latest_pos(), i.pointer.press_origin(), i.modifiers, i.smooth_scroll_delta().y, i.pointer.primary_released()));
        let Some(p) = at else { return };
        let g = if keys.alt { 0.01 } else { STEP };
        if r.hovered() {
            if wheel != 0.0 && self.seen == Seen::Solid { self.zoom((f64::from(wheel) * 0.0024).exp()); ui.ctx().request_repaint(); }
            if let Some(h) = &self.hand { if let Some(a) = self.point_at(p, rect, part_of(h.part), None, g) { let rot = h.rot; let a = Spot { rot: Some(a.rot.unwrap_or(rot)), ..a }; if h.at != Some(a) { if let Some(h) = &mut self.hand { h.at = Some(a); } self.touch(); ui.ctx().request_repaint(); } } }
            else if self.drag.is_none() && self.under(p, rect).is_some() { ui.ctx().set_cursor_icon(CursorIcon::PointingHand); }
        }
        if r.drag_started() {
            r.request_focus();
            let from = origin.unwrap_or(p);
            let thing = if self.decorating && self.hand.is_none() && !d.look && r.drag_started_by(PointerButton::Primary) { self.under(from, rect) } else { None };
            let grip = thing.as_ref().and_then(|id| { let t = self.thing(id)?; let a = self.point_at(from, rect, t.part, Some(id), 0.01)?; Some([t.x - a.x, t.z - a.z, if t.part.sits == Sits::Wall { t.y - a.y.unwrap_or(0.0) } else { 0.0 }]) }).unwrap_or_default();
            self.drag = Some(Drag { thing, grip, op: None, look: (self.me.yaw, self.pitch), cam: self.cam(), pan: !r.drag_started_by(PointerButton::Primary) || keys.shift, from });
        }
        if let (Some(g_), true) = (self.drag.clone(), r.dragged()) {
            if g_.thing.is_some() { self.drag_to(p, rect, g); ui.ctx().request_repaint(); } else {
                let (dx, dy) = (f64::from(p.x - g_.from.x), f64::from(p.y - g_.from.y));
                let (w, h) = (f64::from(rect.width()), f64::from(rect.height()));
                match self.seen {
                    Seen::First => { self.me.yaw = g_.look.0 - dx / w * 2.4; self.pitch = (g_.look.1 + dy / h * 1.8).clamp(-1.1, 1.1); }
                    Seen::Solid if g_.pan => {
                        let (k, (s, c), size) = (9.0 / h / g_.cam.zoom, g_.cam.yaw.sin_cos(), self.room.as_ref().map_or(Size { w: 0.0, d: 0.0, h: 0.0 }, |r| r.size));
                        self.cam = Some(Cam { x: (g_.cam.x - (dx * c + dy * s) * k).clamp(-size.w / 2.0, size.w / 2.0), z: (g_.cam.z - (-dx * s + dy * c) * k).clamp(-size.d / 2.0, size.d / 2.0), ..self.cam() });
                    }
                    Seen::Solid => { self.glide = None; self.cam = Some(Cam { yaw: g_.cam.yaw - dx / w * 4.0, tilt: (g_.cam.tilt + dy / h * 2.4).clamp(TILT.0, TILT.1), ..self.cam() }); }
                    Seen::Flat => {}
                }
                ui.ctx().request_repaint();
            }
        }
        if r.drag_stopped() { if let Some(op) = self.drag.take().and_then(|d| d.op) { self.ask(d, op, ""); } }
        if r.secondary_clicked() && self.hand.is_some() { self.hand = None; self.touch(); }
        if r.clicked_by(PointerButton::Primary) && up {
            r.request_focus();
            if let Some(h) = &self.hand { if let Some(a) = self.point_at(p, rect, part_of(h.part), None, g).or(h.at) { self.put_down(d, Spot { rot: Some(a.rot.unwrap_or(h.rot)), ..a }, keys.shift || keys.command); } return; }
            let hit = self.under(p, rect);
            if self.decorating { self.choose(hit); return; }
            if let Some(id) = hit.as_ref().filter(|id| self.thing(id).is_some_and(|t| what(t).is_some())) { self.use_thing(d, id); }
            else if let (Some((x, z)), true, Some(s)) = (self.floor_under(p, rect), self.seen != Seen::First, self.room.as_ref().map(|r| r.size)) { self.go_to(d, x.clamp(0.3, s.w - 0.3), z.clamp(0.3, s.d - 0.3), None); }
            else if let Some(t) = hit.and_then(|id| self.thing(&id).cloned()) { self.tell(if t.text.is_empty() { format!("{}.", t.part.name) } else { format!("{}: “{}”.", t.part.name, t.text) }); }
            ui.ctx().request_repaint();
        }
    }
    fn keys(&mut self, ui: &egui::Ui, d: &mut Desk, stage: egui::Id, dt: f64) {
        // Every key is the room's while the room itself or nothing at all has the focus; a field or a button keeps its own.
        let focus = ui.memory(|m| m.focused());
        if focus.is_some_and(|f| f != stage) || self.room.is_none() || egui::Popup::is_any_open(ui.ctx()) { return; }
        ui.memory_mut(|m| m.set_focus_lock_filter(stage, egui::EventFilter { tab: false, horizontal_arrows: true, vertical_arrows: true, escape: true }));
        let (keys, down, hit) = (ui.input(|i| i.modifiers), |k: Key| ui.input(|i| i.key_down(k)), |k: Key| ui.input(|i| i.key_pressed(k)));
        if keys.command { if hit(Key::Z) { self.undo(d, !keys.shift); } if hit(Key::Y) { self.undo(d, false); } return; }
        if hit(Key::Escape) {
            if self.seat.take().is_some() || self.hand.take().is_some() { self.touch(); } else if self.chosen.is_some() { self.choose(None); } else if self.decorating { self.decorate(false); } else if self.on.is_some() { self.get_up(); } else { self.leave = Some(None); }
            return;
        }
        if self.seat.is_some() { return; }
        let arrows = [(Key::ArrowLeft, -1.0, 0.0), (Key::ArrowRight, 1.0, 0.0), (Key::ArrowUp, 0.0, -1.0), (Key::ArrowDown, 0.0, 1.0)];
        let holding = self.decorating && (self.hand.is_some() || self.chosen.is_some());
        if holding {
            if hit(Key::R) { self.turn_it(d, if keys.shift { 3 } else { 1 }); }
            let g = if keys.alt { 0.01 } else if keys.shift { 0.5 } else { STEP };
            for (k, dx, dy) in arrows { if hit(k) { if self.hand.is_some() { self.carry(dx, dy, g); } else { self.nudge(d, dx, dy, g); } } }
            if let (true, Some(h), Some(r)) = (hit(Key::Enter) || hit(Key::Space), &self.hand, &self.room) { let at = h.at.unwrap_or(Spot { x: r.size.w / 2.0, z: r.size.d / 2.0, y: None, rot: None }); self.put_down(d, at, keys.shift); return; }
            if hit(Key::Delete) || hit(Key::Backspace) { self.away(d); }
        }
        if hit(Key::Q) { self.spin(-1.0); }
        if hit(Key::E) { if self.decorating { self.spin(1.0); } else { self.use_near(d); } }
        if !self.decorating && (hit(Key::Enter) || hit(Key::Space)) { self.use_near(d); }
        if hit(Key::B) && !d.look { self.decorate(!self.decorating); }
        if hit(Key::V) { self.look(d, if self.seen == Seen::Flat { Seen::Solid } else { Seen::Flat }); }
        if hit(Key::F) { self.look(d, if self.seen == Seen::First { Seen::Solid } else { Seen::First }); }
        if self.seen == Seen::First { if hit(Key::PageUp) { self.pitch = (self.pitch + 0.15).min(1.2); } if hit(Key::PageDown) { self.pitch = (self.pitch - 0.15).max(-1.2); } }
        if hit(Key::Plus) || hit(Key::Equals) { self.zoom(1.15); } if hit(Key::Minus) { self.zoom(0.87); }
        let on = |b: bool| f64::from(u8::from(b));
        let arrow = |k: Key| !holding && down(k);
        let ahead = on(down(Key::W) || arrow(Key::ArrowUp)) - on(down(Key::S) || arrow(Key::ArrowDown));
        let (mut side, turn) = (on(down(Key::D)) - on(down(Key::A)), on(arrow(Key::ArrowRight)) - on(arrow(Key::ArrowLeft)));
        if self.seen == Seen::First { if turn != 0.0 { self.me.yaw += turn * SPIN * dt; ui.ctx().request_repaint(); } } else if side == 0.0 { side = turn; }
        if self.walk(d, dt, ahead, side, keys.shift) { ui.ctx().request_repaint(); }
    }
}
