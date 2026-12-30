//! How the owner looks at the 3D colony map: src/ui/map3d/view.mjs without its page. The camera, what
//! lies under the pointer, where the names go, the hand on the map, and how sharp the picture is on a
//! computer that can or cannot keep up. A press only says what was pressed; opening it is the app's.
use crate::data::{district, DISTRICTS, GATES, HIDDEN_DOORS, PAWN_MAX};
use crate::js::hypot;
use crate::scene::{door_spot, gate_spot, spot, Pawn, Spot};
use std::f64::consts::PI;

type V3 = [f64; 3];
/// A long lens: the colony keeps the proportions of the flat map.
const FOV: f64 = 26.0 * PI / 180.0;
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct State { pub yaw: f64, pub tilt: f64, pub zoom: f64, pub x: f64, pub z: f64 }
/// The flat map is drawn as if seen from 30 degrees up; from about there the 3D one lies the same way.
pub const HOME: State = State { yaw: 0.0, tilt: 0.5, zoom: 1.0, x: 0.0, z: 0.0 };
pub const TILT: (f64, f64) = (0.2, 1.35);
pub const ZOOM: (f64, f64) = (0.6, 6.0);
pub const PAN: f64 = 150.0;
/// How high a landmark stands over its island, for fitting and for pressing on it.
const TALL: f64 = 15.0;
/// How well this computer keeps up decides how the map is drawn: the drawn size against the window's,
/// at rest and while the camera moves. The last level is for a computer too slow for a moving picture:
/// a good still one, and a rough one while it is turned.
const LEVELS: [(f64, f64, bool); 4] = [(2.0, 2.0, false), (1.5, 1.5, false), (1.0, 1.0, false), (1.5, 0.66, true)];
const EVERY_MS: f64 = 33.0; // the lights and the cube move about 30 times a second
const SLOW_MS: f64 = 55.0; // this many pictures in a row that took so long go one level down
const SLOW_FRAMES: u32 = 6;
const RETRY_MS: f64 = 30000.0; // so long after a step down one level up is tried again, twice as long after each try that failed
const RETRY_MAX: f64 = 960000.0;
const GLIDE_MS: f64 = 90.0; // how fast the camera closes in on where it was sent
const SETTLE_MS: f64 = 260.0; // the camera has come to rest when it was not moved for this long
const CLOSE: f64 = 1.25; // from this near on, a district that is selected is brought to the middle
const NEAR: f64 = 1.7; // and from this near on, a gate's sign has room for its name

/// A matrix by columns, in the renderer's own precision, with WebGL's depth range (-1 to 1).
pub type Mat = [f32; 16];
fn perspective(fovy: f64, aspect: f64, near: f64, far: f64) -> Mat {
    let (f, nf) = (1.0 / (fovy / 2.0).tan(), 1.0 / (near - far));
    let mut m = [0.0; 16];
    m[0] = (f / aspect) as f32; m[5] = f as f32; m[10] = ((far + near) * nf) as f32; m[11] = -1.0; m[14] = (2.0 * far * near * nf) as f32;
    m
}
fn look_at(eye: V3, target: V3) -> Mat {
    let up = [0.0, 1.0, 0.0];
    let unit = |v: V3| { let l = hypot(&v); v.map(|n| n / if l == 0.0 { 1.0 } else { l }) };
    let z = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
    let x = unit([up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]]);
    let y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    let back = |a: V3| -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    [x[0], y[0], z[0], 0.0, x[1], y[1], z[1], 0.0, x[2], y[2], z[2], 0.0, back(x), back(y), back(z), 1.0].map(|n| n as f32)
}
fn multiply(a: &Mat, b: &Mat) -> Mat {
    let n = |v: f32| f64::from(v);
    std::array::from_fn(|i| { let (c, r) = (i / 4 * 4, i % 4); (n(a[r]) * n(b[c]) + n(a[r + 4]) * n(b[c + 1]) + n(a[r + 8]) * n(b[c + 2]) + n(a[r + 12]) * n(b[c + 3])) as f32 })
}
/// A place of the colony in the picture (-1 to 1 each way, y upwards) and how far away it is. None behind
/// the camera.
pub fn project(m: &Mat, [x, y, z]: V3) -> Option<V3> {
    let row = |r: usize| f64::from(m[r]) * x + f64::from(m[r + 4]) * y + f64::from(m[r + 8]) * z + f64::from(m[r + 12]);
    let w = row(3);
    (w > 0.0001).then(|| [row(0) / w, row(1) / w, w])
}
/// The camera for a state: where it stands, and the matrix that takes a place to the picture. `pitch` is
/// the renderer's: it is set so that the haze begins where the cloud sea ends, however the camera is tilted.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shot { pub eye: V3, pub target: V3, pub view_proj: Mat, pub horizon: f64, pub pitch: f64 }
/// How far the camera stands at zoom 1, and the middle of the part of the picture that no window covers.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Fit { pub distance: f64, pub centre: [f64; 2] }
pub fn camera_of(s: &State, aspect: f64, fit: &Fit) -> Shot {
    let d = fit.distance / s.zoom;
    let (up, out, target) = (s.tilt.sin(), s.tilt.cos(), [s.x, 0.0, s.z]);
    let eye = [target[0] + s.yaw.sin() * out * d, up * d, target[2] + s.yaw.cos() * out * d];
    let mut proj = perspective(FOV, aspect, 1f64.max(d * 0.05), d * 4.0 + 600.0);
    proj[8] = -fit.centre[0] as f32; proj[9] = -fit.centre[1] as f32;
    let horizon = s.tilt.tan() / (FOV / 2.0).tan() + fit.centre[1];
    Shot { eye, target, view_proj: multiply(&proj, &look_at(eye, target)), horizon, pitch: (0.2 - 0.7 * (1.0 + horizon)) / 0.6 }
}
/// The corners an island and its landmark take up, for fitting and for pressing on it.
pub fn corners(at: Spot) -> Vec<V3> {
    [(at.r, 0.0), (-at.r, 0.0), (0.0, at.r), (0.0, -at.r)].into_iter().flat_map(|(dx, dz)| [[at.x + dx, at.y - 3.0, at.z + dz], [at.x + dx * 0.55, at.y + TALL, at.z + dz * 0.55]]).collect()
}
/// The part of the picture that no window covers, in -1..1, y upwards.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Free { pub x0: f64, pub x1: f64, pub y0: f64, pub y1: f64 }
/// How far the camera has to stand for the whole colony to lie inside the free part. The home view
/// decides it, so turning the colony never makes it jump nearer or farther.
pub fn fit_distance(aspect: f64, free: Free) -> Fit {
    let (centre, w, h) = ([(free.x0 + free.x1) / 2.0, (free.y0 + free.y1) / 2.0], (free.x1 - free.x0) / 2.0, (free.y1 - free.y0) / 2.0);
    let points: Vec<V3> = DISTRICTS.iter().filter_map(|d| spot(d.id)).flat_map(corners).collect();
    let (mut near, mut far) = (60.0, 1600.0);
    for _ in 0..24 {
        let mid = (near + far) / 2.0;
        let cam = camera_of(&HOME, aspect, &Fit { distance: mid, centre });
        if points.iter().all(|p| project(&cam.view_proj, *p).is_some_and(|s| (s[0] - centre[0]).abs() <= w && (s[1] - centre[1]).abs() <= h)) { far = mid; } else { near = mid; }
    }
    Fit { distance: far, centre }
}
/// Whether a point lies inside the outline of a set of points of the picture (their convex hull).
pub fn inside(points: &[[f64; 2]], x: f64, y: f64) -> bool {
    let turn = |a: [f64; 2], b: [f64; 2], c: [f64; 2]| (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let half = |list: &[[f64; 2]]| { let mut out: Vec<[f64; 2]> = vec![]; for q in list { while out.len() > 1 && turn(out[out.len() - 2], out[out.len() - 1], *q) <= 0.0 { out.pop(); } out.push(*q); } out.pop(); out };
    let mut p = points.to_vec();
    p.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    let mut hull = half(&p);
    p.reverse();
    hull.extend(half(&p));
    hull.len() > 2 && (0..hull.len()).all(|i| turn(hull[i], hull[(i + 1) % hull.len()], [x, y]) >= 0.0)
}

/// What was pressed, or lies under the pointer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Hit { Crew(String), District(&'static str) }
/// What the app says about this moment. `changed` is a new hour, other effects or layers.
#[derive(Clone, Copy, Debug, Default)]
pub struct Now { pub wanted: bool, pub still: bool, pub riding: bool, pub changed: bool }
/// A picture to draw: `seconds` drive the lights and the cube and are 0 when nothing may move; `sharp` is
/// the drawn size against the window's before `Effects::Low` holds it at 1; `calm` is `Live::still`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Picture { pub shot: Shot, pub seconds: f64, pub sharp: f64, pub calm: bool }
/// Where a name goes: the middle of its top edge, in the picture's own points. `behind` steps back for a
/// nearer one that lies over it.
#[derive(Clone, Debug, PartialEq)]
pub struct Tag { pub id: &'static str, pub at: [f64; 2], pub far: f64, pub behind: bool }
struct Drag { from: [f64; 2], cam: State, slide: bool, label: bool, moved: bool }
/// The map as someone has it in hand. `goal` is where the camera was sent, `cam` where it is on its way.
pub struct MapView {
    cam: State, goal: State, fit: Option<Fit>, size: (f64, f64), area: Option<[f64; 4]>, shot: Option<Shot>, drag: Option<Drag>,
    selected: Option<String>, pressed: Option<&'static str>,
    dirty: bool, last: f64, tick_at: f64, drew: bool, slow: u32, level: usize, moved_at: f64, rough: bool, changed_at: f64, retry: f64, climbed: bool,
}
impl Default for MapView { fn default() -> Self { Self::new() } }
impl MapView {
    pub fn new() -> Self {
        Self { cam: HOME, goal: HOME, fit: None, size: (0.0, 0.0), area: None, shot: None, drag: None, selected: None, pressed: None,
            dirty: true, last: 0.0, tick_at: 0.0, drew: false, slow: 0, level: 0, moved_at: f64::NEG_INFINITY, rough: false, changed_at: 0.0, retry: RETRY_MS, climbed: false }
    }
    /// The map comes up: where the camera was sent before is where it stands.
    pub fn show(&mut self) { *self = Self { goal: self.goal, cam: self.goal, area: self.area, selected: self.selected.take(), last: self.last, moved_at: self.moved_at, rough: self.rough, ..Self::new() }; }
    /// The picture's size, and the part of it no window covers: x0, x1, y0, y1 in its own points.
    pub fn place(&mut self, w: f64, h: f64, area: Option<[f64; 4]>) {
        if area != self.area { self.area = area; self.refit(); }
        if self.size != (w, h) { self.size = (w, h); self.fit = None; }
    }
    pub fn refit(&mut self) { self.fit = None; self.dirty = true; }
    /// Something handed to the scenery changed, so it has to be drawn again. A district selected anywhere
    /// but on the picture itself is brought to the middle.
    pub fn set(&mut self, selected: Option<&str>) {
        if selected != self.selected.as_deref() {
            if selected != self.pressed { if let Some(id) = selected { self.centre(id); } }
            self.pressed = None;
        }
        self.selected = selected.map(str::to_owned);
        self.dirty = true;
    }
    pub fn camera(&self) -> State { self.goal }
    pub fn level(&self) -> usize { self.level }
    pub fn rough(&self) -> bool { self.rough }
    /// Whether the gates' signs have room for their names.
    pub fn near(&self) -> bool { self.cam.zoom >= NEAR }
    fn fitted(&mut self) -> Option<Fit> {
        let (w, h) = self.size;
        if !(w > 0.0 && h > 0.0) { return None; }
        if self.fit.is_none() {
            let [x0, x1, y0, y1] = self.area.unwrap_or([0.0, w, 0.0, h]);
            // Labels hang under the front edge of an island, so the bottom keeps room for one.
            let free = Free { x0: x0 / w * 2.0 - 1.0, x1: x1 / w * 2.0 - 1.0, y0: 1.0 - (y1 - 34.0) / h * 2.0, y1: 1.0 - y0 / h * 2.0 };
            self.fit = Some(fit_distance(w / h, if free.x1 - free.x0 > 0.2 && free.y1 - free.y0 > 0.2 { free } else { Free { x0: -1.0, x1: 1.0, y0: -1.0, y1: 1.0 } }));
        }
        self.fit
    }
    /// Time passed. Gives the picture to draw, or none when the last one still stands. `ms` is any clock
    /// that only goes forward.
    pub fn tick(&mut self, ms: f64, now: Now) -> Option<Picture> {
        let step = if self.tick_at != 0.0 { ms - self.tick_at } else { 0.0 };
        self.tick_at = ms;
        if !now.wanted { self.drew = false; return None; }
        self.dirty |= now.changed;
        // A picture that kept the next moment waiting was a slow one. A computer that cannot keep up
        // gets a smaller picture before it gets a slow one.
        if self.drew {
            self.slow = if step > SLOW_MS { self.slow + 1 } else { 0 };
            if self.slow >= SLOW_FRAMES && self.level < LEVELS.len() - 1 { self.level += 1; self.slow = 0; self.dirty = true; self.changed_at = ms; if self.climbed { self.retry = RETRY_MAX.min(self.retry * 2.0); } self.climbed = false; }
        }
        // It may only have been busy for a moment, so the better picture is tried again after a while. A
        // try that lasted worked, and the next stall is a first one again.
        if self.climbed && ms - self.changed_at > RETRY_MS { self.climbed = false; self.retry = RETRY_MS; }
        if self.level > 0 && ms - self.changed_at > self.retry { self.level -= 1; self.slow = 0; self.dirty = true; self.changed_at = ms; self.climbed = true; }
        self.drew = false;
        let calm = now.still || LEVELS[self.level].2;
        self.glide(if now.still { f64::INFINITY } else { step }, ms);
        let rest = ms - self.moved_at > SETTLE_MS && !(LEVELS[self.level].2 && now.riding);
        if self.rough && rest { self.dirty = true; } // it came to rest: once more, sharp
        if !self.dirty && (calm || ms - self.last < EVERY_MS - 4.0) { return None; }
        self.rough = !rest; self.dirty = false; self.last = ms; self.drew = true;
        let fit = self.fitted()?;
        let shot = camera_of(&self.cam, self.size.0 / self.size.1, &fit);
        self.shot = Some(shot);
        Some(Picture { shot, seconds: if calm { 0.0 } else { ms / 1000.0 }, sharp: if self.rough { LEVELS[self.level].1 } else { LEVELS[self.level].0 }, calm })
    }
    /// The camera's way to where it was sent: quick at first, then slower.
    fn glide(&mut self, ms: f64, now: f64) {
        let k = if ms == f64::INFINITY { 1.0 } else { 1.0 - (-ms / GLIDE_MS).exp() };
        let mut far = false;
        let mut go = |from: f64, to: f64, small: f64, round: bool| {
            let mut gap = to - from;
            if round { gap = gap.sin().atan2(gap.cos()); } // the short way round
            if gap.abs() <= small { far |= gap != 0.0; to } else { far = true; if k == 1.0 { to } else { from + gap * k } }
        };
        let (c, g) = (self.cam, self.goal);
        let next = State { yaw: go(c.yaw, g.yaw, 0.002, true), tilt: go(c.tilt, g.tilt, 0.002, false), zoom: go(c.zoom, g.zoom, 0.002, false), x: go(c.x, g.x, 0.05, false), z: go(c.z, g.z, 0.05, false) };
        if far { self.cam = next; self.dirty = true; self.moved_at = now; }
    }
    /// A place of the colony in the last picture's own points, and how far away it is.
    pub fn to_page(&self, p: V3) -> Option<V3> { let s = project(&self.shot?.view_proj, p)?; Some([(s[0] + 1.0) / 2.0 * self.size.0, (1.0 - s[1]) / 2.0 * self.size.1, s[2]]) }
    /// Where the districts' names go. `size` gives a name's width and height.
    pub fn tags(&self, size: impl Fn(&str) -> (f64, f64)) -> Vec<Tag> {
        let mut put: Vec<Tag> = DISTRICTS.iter().filter_map(|d| {
            // Under the edge that faces the camera, wherever the colony was turned to.
            let s = spot(d.id)?;
            let p = self.to_page([s.x + self.cam.yaw.sin() * s.r * 0.98, s.y - 1.5, s.z + self.cam.yaw.cos() * s.r * 0.98])?;
            Some(Tag { id: d.id, at: [p[0], p[1]], far: p[2], behind: false })
        }).collect();
        // Where names would lie over each other, the nearer one is read and the farther one steps back.
        put.sort_by(|a, b| a.far.total_cmp(&b.far));
        for i in 0..put.len() {
            let (w, h) = size(put[i].id);
            put[i].behind = put[..i].iter().any(|b| { let (bw, bh) = size(b.id); (put[i].at[0] - b.at[0]).abs() < (w + bw) / 2.0 && (put[i].at[1] - b.at[1]).abs() < (h + bh) / 2.0 });
        }
        put
    }
    /// Where the signs of the gates (by side) and of the hidden doors (by id) go.
    pub fn signs(&self, hidden: bool) -> Vec<Tag> {
        let gates = GATES.iter().map(|g| (g.side, gate_spot(g), 9.0));
        let doors = HIDDEN_DOORS.iter().filter(|_| hidden).map(|d| (d.id, door_spot(d), 6.0));
        gates.chain(doors).filter_map(|(id, p, up)| self.to_page([p[0], p[1] + up, p[2]]).map(|s| Tag { id, at: [s[0], s[1] - 18.0], far: s[2], behind: false })).collect()
    }
    /// What lies under a point of the picture: a crew member first, then the nearest island.
    pub fn under(&self, pawns: &[Pawn], x: f64, y: f64) -> Option<Hit> {
        let mut best: Option<(f64, &str)> = None;
        for p in pawns {
            let Some(s) = self.to_page([p.at[0], p.at[1] + 1.6, p.at[2]]) else { continue };
            let d = hypot(&[s[0] - x, s[1] - y]);
            if d < 13.0 && best.is_none_or(|b| d < b.0) { best = Some((d, &p.id)); }
        }
        if let Some((_, id)) = best { return Some(Hit::Crew(id.to_owned())); }
        let mut isles: Vec<(f64, &'static str, Vec<[f64; 2]>)> = DISTRICTS.iter().filter_map(|d| {
            let points: Vec<V3> = corners(spot(d.id)?).into_iter().map(|p| self.to_page(p)).collect::<Option<_>>()?;
            Some((points.iter().map(|q| q[2]).fold(f64::INFINITY, f64::min), d.id, points.iter().map(|q| [q[0], q[1]]).collect()))
        }).collect();
        isles.sort_by(|a, b| a.0.total_cmp(&b.0));
        isles.iter().find(|i| inside(&i.2, x, y)).map(|i| Hit::District(i.1))
    }
    /// A press on a district of the picture or on its name: it is under the pointer, so the camera stays
    /// when the app selects it.
    pub fn press(&mut self, id: &str) { self.pressed = district(id).map(|d| d.id); }
    /// The hand goes down. `slide` is the other button or Shift: it moves the colony instead of turning it.
    pub fn grab(&mut self, x: f64, y: f64, slide: bool, label: bool) { self.goal = self.cam; self.drag = Some(Drag { from: [x, y], cam: self.cam, slide, label, moved: false }); }
    /// The hand moves. True while it turns or slides the map.
    pub fn drag(&mut self, x: f64, y: f64) -> bool {
        let Some(d) = &mut self.drag else { return false };
        let (dx, dy) = (x - d.from[0], y - d.from[1]);
        if !d.moved && hypot(&[dx, dy]) < 5.0 { return false; } // a press that hardly moves is still a press
        d.moved = true;
        let (cam, slide) = (d.cam, d.slide);
        if slide { self.goal = cam; self.slide(-dx, -dy); } else { self.turn_to(cam.yaw - dx * 0.006, cam.tilt + dy * 0.005); }
        self.cam = self.goal; // a hand on the map holds it: nothing lags behind
        true
    }
    /// The hand lets go. A press that did not move gives what it was on.
    pub fn release(&mut self, pawns: &[Pawn], x: f64, y: f64) -> Option<Hit> {
        let was = self.drag.take()?;
        if was.moved || was.slide || was.label { return None; }
        let hit = self.under(pawns, x, y);
        if let Some(Hit::District(id)) = hit { self.pressed = Some(id); }
        hit
    }
    /// The hand was taken away: nothing was pressed.
    pub fn let_go(&mut self) { self.drag = None; }
    fn send(&mut self, to: State) { self.goal = to; self.moved_at = self.tick_at; self.dirty = true; }
    fn turn_to(&mut self, yaw: f64, tilt: f64) { self.send(State { yaw: yaw.sin().atan2(yaw.cos()), tilt: tilt.clamp(TILT.0, TILT.1), ..self.goal }); }
    pub fn turn(&mut self, by: f64) { self.turn_to(self.goal.yaw + by, self.goal.tilt); }
    pub fn tilt(&mut self, by: f64) { self.turn_to(self.goal.yaw, self.goal.tilt + by); }
    pub fn reset(&mut self) { self.send(HOME); }
    /// Moves the colony by a distance of the picture, whichever way the camera looks.
    pub fn slide(&mut self, dx: f64, dy: f64) {
        let g = self.goal;
        let k = self.fit.map_or(0.3, |f| 2.0 * (FOV / 2.0).tan() * f.distance / g.zoom / 1f64.max(self.size.1));
        let (s, c, up) = (g.yaw.sin(), g.yaw.cos(), dy * k / g.tilt.sin());
        self.send(State { x: (g.x + dx * k * c + up * s).clamp(-PAN, PAN), z: (g.z - dx * k * s + up * c).clamp(-PAN, PAN), ..g });
    }
    /// Nearer or farther. With a point of the picture, what lies there stays there, as on the flat map.
    pub fn zoom(&mut self, by: f64, at: Option<[f64; 2]>) {
        let to = (self.goal.zoom * by).clamp(ZOOM.0, ZOOM.1);
        let r = to / self.goal.zoom;
        if let (Some([x, y]), Some(f)) = (at, self.fit) { if r != 1.0 { self.slide((x - (f.centre[0] + 1.0) / 2.0 * self.size.0) * (1.0 - 1.0 / r), (y - (1.0 - f.centre[1]) / 2.0 * self.size.1) * (1.0 - 1.0 / r)); } }
        self.send(State { zoom: to, ..self.goal });
    }
    /// The wheel, one notch at a point of the picture.
    pub fn wheel(&mut self, nearer: bool, x: f64, y: f64) { self.zoom(if nearer { 1.18 } else { 1.0 / 1.18 }, Some([x, y])); }
    /// Brings a district to the middle, when the camera is near enough for that to matter.
    pub fn centre(&mut self, id: &str) { if self.goal.zoom > CLOSE { if let Some(s) = spot(id) { self.send(State { x: s.x, z: s.z, ..self.goal }); } } }
    /// Which way on the flat map an arrow key points, seen from where the camera stands: for `data::neighbour`.
    pub fn way(&self, dx: f64, dy: f64) -> [f64; 2] {
        let (s, c) = (self.goal.yaw.sin(), self.goal.yaw.cos());
        let (x, y) = ((dx * c + dy * s) * 2.0, dy * c - dx * s);
        let n = hypot(&[x, y]);
        [x, y].map(|v| v / if n == 0.0 { 1.0 } else { n })
    }
}
/// A district's status on its label, on this map and on the flat one: 26 capitals at most, counted as
/// the original counts them.
pub fn short_status(words: &str) -> String { let mut n = 0; words.to_uppercase().chars().take_while(|c| { n += c.len_utf16(); n <= 26 }).collect() }
/// How many more stand on an island than are drawn.
pub fn more_crew(here: usize) -> Option<String> { (here > PAWN_MAX).then(|| format!("+{} crew", here - PAWN_MAX)) }
