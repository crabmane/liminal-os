//! The flat colony map: the drawing half of src/ui/colony-map.mjs. `draw` gives the picture as a list of
//! shapes in the map's own units, in the order they are laid down, `view_colony` the camera over it,
//! `hit` what lies under a point, and `raster` paints the shapes into pixels. The movement the original
//! gives by style sheet (a glow, a bob, a train's dashes) is named by `Ink::class` and `Shape::float`.
#![allow(clippy::too_many_arguments)]
use crate::art::art;
use crate::data::{bridges, crew_tone, district, district_of, links, number_of, pawn_badge, Member, Service, BOUNDS, COLONY_ZOOM, DISTRICTS, GATES, HIDDEN_DOORS, LIFT, PAWN_MAX, RAIL};
pub use crate::data::Point;
use crate::js::{hypot, round, steps};
use crate::scene::{CaseMark, OnTrack};
use crate::view::short_status;
use liminal_station::canvas::{mix, Canvas, PX};
use std::cell::RefCell;

/// No fill.
pub const NONE: u32 = u32::MAX;
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ink { pub opacity: f64, pub fill_opacity: f64, pub stroke: Option<u32>, pub width: f64, pub dash: &'static str, pub class: &'static str }
pub const INK: Ink = Ink { opacity: 1.0, fill_opacity: 1.0, stroke: None, width: 1.0, dash: "", class: "" };
#[derive(Clone, Debug, PartialEq)]
pub enum Form {
    Poly(Vec<Point>), /** Separate straight lines. */ Lines(Vec<[Point; 2]>), Rect { at: Point, w: f64, h: f64, round: f64 }, Oval { at: Point, rx: f64, ry: f64 }, Line(Point, Point),
    /** A glass dome, its upper edge and the light on it: the middle of its foot, and how far it reaches. */ Dome(Point, f64), Rim(Point, f64), Gleam(Point, f64), Moon(Point),
    /** Where it stands from its foot: "start" or "middle". */ Words { at: Point, text: String, anchor: &'static str },
}
/// How a group of shapes is moved: not at all, grown about a place, or carried to one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Shift { None, About(Point, f64), To(Point, f64) }
/// `layer` is the original's name for the part of the picture; `owner` the district, gate, door or crew
/// member it belongs to; `float` bobs.
#[derive(Clone, Debug, PartialEq)]
pub struct Shape { pub layer: &'static str, pub owner: String, pub float: bool, pub shift: Shift, pub form: Form, pub fill: u32, pub ink: Ink }
#[derive(Clone)]
pub(crate) struct Sheet<'a> { shapes: &'a RefCell<Vec<Shape>>, layer: &'static str, owner: String, float: bool, shift: Shift }
impl<'a> Sheet<'a> {
    fn layer(shapes: &'a RefCell<Vec<Shape>>, layer: &'static str) -> Self { Sheet { shapes, layer, owner: String::new(), float: false, shift: Shift::None } }
    fn of(&self, owner: &str, shift: Shift) -> Self { Sheet { owner: owner.to_owned(), shift, ..self.clone() } }
    pub fn float(&self) -> Self { Sheet { float: true, ..self.clone() } }
    pub fn add(&self, form: Form, fill: u32, ink: Ink) { self.shapes.borrow_mut().push(Shape { layer: self.layer, owner: self.owner.clone(), float: self.float, shift: self.shift, form, fill, ink }); }
    pub fn words(&self, [x, y]: Point, text: &str, fill: u32, anchor: &'static str, class: &'static str) { self.add(Form::Words { at: [n1(x), n1(y)], text: text.to_owned(), anchor }, fill, Ink { class, ..INK }); }
}
/// A place an island stands: its middle, and half its side.
pub(crate) struct At { pub at: Point, pub r: f64 }
const U: f64 = 7.0;
pub fn n1(n: f64) -> f64 { round(n * 10.0) / 10.0 }
pub(crate) fn pt(d: &At, u: f64, v: f64, z: f64) -> Point { [d.at[0] + (u - v) * U, d.at[1] + (u + v) * U / 2.0 - z] }
pub(crate) fn lerp(a: Point, b: Point, t: f64) -> Point { [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
pub(crate) fn dark(c: u32, t: f64) -> u32 { mix(c, 0x080514, t) }
pub(crate) fn light(c: u32, t: f64) -> u32 { mix(c, 0xffffff, t) }
pub(crate) fn face<const N: usize>(g: &Sheet, points: [Point; N], fill: u32, ink: Ink) { g.add(Form::Poly(points.map(|p| p.map(n1)).to_vec()), fill, ink); }
pub(crate) fn rect(g: &Sheet, x: f64, y: f64, w: f64, h: f64, fill: u32, ink: Ink) { g.add(Form::Rect { at: [n1(x), n1(y)], w, h, round: 0.0 }, fill, ink); }
pub(crate) fn oval(g: &Sheet, x: f64, y: f64, rx: f64, ry: f64, fill: u32, ink: Ink) { g.add(Form::Oval { at: [n1(x), n1(y)], rx, ry }, fill, ink); }
pub(crate) fn stroke(g: &Sheet, a: Point, b: Point, color: u32, width: f64, ink: Ink) { g.add(Form::Line(a.map(n1), b.map(n1)), NONE, Ink { stroke: Some(color), width, ..ink }); }
/// The corners of a box's foot that carry its two visible walls (west to south, south to east), and the
/// middle of its roof.
pub(crate) struct Walls { pub w: Point, pub s: Point, pub e: Point, pub top: Point }
/// A box standing on the island: foot [u, u+w] x [v, v+l], h tall, raised z.
pub(crate) fn prism(g: &Sheet, d: &At, u: f64, v: f64, w: f64, l: f64, h: f64, color: u32, z: f64, roof: Option<u32>) -> Walls {
    let (a, b, c, e) = (pt(d, u, v, z), pt(d, u + w, v, z), pt(d, u + w, v + l, z), pt(d, u, v + l, z));
    let up = |p: Point| [p[0], p[1] - h];
    face(g, [e, c, up(c), up(e)], dark(color, 0.16), INK);
    face(g, [c, b, up(b), up(c)], dark(color, 0.36), INK);
    face(g, [up(a), up(b), up(c), up(e)], roof.unwrap_or(light(color, 0.1)), INK);
    Walls { w: e, s: c, e: b, top: pt(d, u + w / 2.0, v + l / 2.0, z + h) }
}
pub(crate) fn dome(g: &Sheet, c: Point, r: f64, fill: u32, rim: u32, opacity: f64) {
    oval(g, c[0], c[1], r, r / 2.0, dark(fill, 0.55), Ink { opacity: 0.55, ..INK });
    g.add(Form::Dome(c, r), fill, Ink { opacity, ..INK });
    g.add(Form::Rim(c, r), NONE, Ink { stroke: Some(rim), width: 1.2, ..INK });
    g.add(Form::Gleam(c, r), NONE, Ink { stroke: Some(0xffffff), width: 1.4, opacity: 0.55, ..INK });
}
pub(crate) fn tree(g: &Sheet, [x, y]: Point, leaf: u32, size: f64) {
    rect(g, x - 1.0, y - 6.0 * size, 2.0, 6.0 * size, 0x5a3f33, INK);
    oval(g, x, y - 9.0 * size, 6.0 * size, 5.0 * size, dark(leaf, 0.18), INK);
    oval(g, x - 1.0, y - 11.0 * size, 4.5 * size, 3.6 * size, leaf, INK);
    rect(g, x - 3.0 * size, y - 13.0 * size, 2.0, 2.0, light(leaf, 0.35), INK);
}
pub(crate) fn palm(g: &Sheet, [x, y]: Point) {
    rect(g, x - 1.0, y - 13.0, 2.0, 13.0, 0x7a5a3f, INK);
    for (dx, dy, w) in [(-8.0, -15.0, 8.0), (1.0, -16.0, 8.0), (-6.0, -18.0, 5.0), (2.0, -19.0, 5.0), (-2.0, -20.0, 4.0)] { rect(g, x + dx, y + dy, w, 2.0, if dx < 0.0 { 0x4fae6c } else { 0x3f9a5c }, INK); }
}
pub(crate) fn lamp(g: &Sheet, [x, y]: Point, color: u32, h: f64) {
    oval(g, x, y, 7.0, 3.5, color, Ink { opacity: 0.2, ..INK });
    rect(g, x - 0.5, y - h, 1.0, h, 0x8a90b8, INK);
    rect(g, x - 1.5, y - h - 2.0, 3.0, 2.0, color, Ink { class: "colony-glow", ..INK });
}
/// North, east, south, west.
fn corners(d: &At, r: f64) -> [Point; 4] { [pt(d, -r, -r, 0.0), pt(d, r, -r, 0.0), pt(d, r, r, 0.0), pt(d, -r, r, 0.0)] }
fn rock(g: &Sheet, d: &At, ground: u32, color: u32, i: usize) {
    let ([_, e, s, w], deep) = (corners(d, d.r), d.r * 9.0);
    let tip = [d.at[0] + ((i * 37 % 19) as f64 - 9.0), s[1] + deep];
    let base = mix(ground, 0x4a3a78, 0.55);
    oval(g, d.at[0], s[1] + deep * 0.55, d.r * U * 2.3, d.r * U * 0.85, color, Ink { opacity: 0.07, ..INK });
    let under = |p: Point, y: f64| [p[0], p[1] + y];
    let (left, right) = (under(lerp(w, s, 0.42), deep * 0.52), under(lerp(s, e, 0.6), deep * 0.46));
    face(g, [w, s, under(s, deep * 0.2), tip, left], dark(base, 0.08), INK);
    face(g, [s, e, right, tip, under(s, deep * 0.2)], dark(base, 0.36), INK);
    face(g, [w, s, under(s, 5.0), under(w, 5.0)], mix(ground, 0x1a1430, 0.3), INK);
    face(g, [s, e, under(e, 5.0), under(s, 5.0)], mix(ground, 0x1a1430, 0.5), INK);
    for (t, drop) in [(0.22, 9.0), (0.7, 12.0)] { let [x, y] = lerp(w, s, t); face(g, [[x - 4.0, y + 5.0], [x + 4.0, y + 7.0], [x, y + 7.0 + drop]], dark(base, 0.3), INK); }
    let [x, y] = lerp(s, e, 0.45);
    face(g, [[x - 4.0, y + 6.0], [x + 4.0, y + 4.0], [x + 1.0, y + 17.0]], dark(base, 0.5), INK);
}
fn top(g: &Sheet, d: &At, ground: u32) {
    let c = corners(d, d.r);
    face(g, c, ground, Ink { class: "isle-top", ..INK });
    let grid = steps((-d.r).ceil() + 1.0, d.r, 2.0).flat_map(|i| [[pt(d, i, -d.r, 0.0), pt(d, i, d.r, 0.0)], [pt(d, -d.r, i, 0.0), pt(d, d.r, i, 0.0)]]).map(|l| l.map(|p| p.map(n1))).collect();
    g.add(Form::Lines(grid), NONE, Ink { stroke: Some(light(ground, 0.5)), width: 0.6, opacity: 0.28, ..INK });
    face(g, c, NONE, Ink { stroke: Some(light(ground, 0.45)), width: 1.2, ..INK });
    face(g, corners(d, d.r + 0.55), NONE, Ink { class: "district-ring", stroke: Some(0xffe7a8), width: 2.4, ..INK });
}
/// The sky behind everything, from y -140 to y 620: how far down, and the colour there.
pub const SKY: ([f64; 2], [(f64, u32); 4]) = ([-140.0, 620.0], [(0.0, 0x090720), (0.42, 0x1d1444), (0.78, 0x43215f), (1.0, 0x6a2f73)]);
/// A deterministic scatter, so the sky is the same picture every launch.
fn scatter(mut s: u32) -> impl FnMut() -> f64 { move || { s = s.wrapping_mul(1664525).wrapping_add(1013904223); f64::from(s) / 4294967296.0 } }
fn heavens(g: &Sheet) {
    let mut rnd = scatter(41);
    for i in 0..90 {
        let (x, y, big) = (round((rnd() * 2.0 - 1.0) * 900.0), round((rnd() * 2.0 - 1.0) * 560.0), rnd() > 0.86);
        let s = if big { 3.0 } else { 2.0 };
        rect(g, x, y, s, s, [0xffffff, 0xcfe3ff, 0xffd9f3, 0xfff3c4][i % 4], Ink { opacity: n1(0.35 + rnd() * 0.55), class: if i % 5 == 0 { "colony-star" } else { "" }, ..INK });
    }
}
fn sea(g: &Sheet) {
    let mut rnd = scatter(7);
    for (x, y, rx, ry, c, opacity) in [(0.0, 250.0, 620.0, 170.0, 0x7a3f96, 0.22), (-330.0, 120.0, 330.0, 120.0, 0x5b3a8f, 0.2), (340.0, 130.0, 340.0, 120.0, 0x6a3a92, 0.2), (0.0, -170.0, 520.0, 130.0, 0x3b2a78, 0.22), (0.0, 40.0, 380.0, 150.0, 0x8a4fa8, 0.1)] { oval(g, x, y, rx, ry, c, Ink { opacity, ..INK }); }
    for _ in 0..34 {
        let (x, y, s) = (round((rnd() * 2.0 - 1.0) * 640.0), round(-250.0 + rnd() * 640.0), n1(0.7 + rnd() * 1.3));
        let tone = 4f64.min((rnd() * 3.0 + if y > 120.0 { 2.0 } else { 0.0 }).floor());
        let opacity = n1(0.16 + rnd() * 0.2);
        for (dx, dy, w, h) in [(-18.0, -9.0, 34.0, 5.0), (-30.0, -4.0, 62.0, 5.0), (-40.0, 1.0, 80.0, 6.0), (-27.0, 7.0, 52.0, 4.0)] { rect(g, x + dx * s, y + dy * s, round(w * s), 2f64.max(round(h * s)), [0x3b2a6b, 0x4a3380, 0x6a3f8f, 0x8a4fa0, 0xb86fbd][tone as usize], Ink { opacity, ..INK }); }
    }
}
fn edge(a: &str, b: &str) -> [Point; 2] { [a, b].map(|id| district(id).map_or([0.0; 2], |d| d.at)) }
fn concourse(g: &Sheet) {
    for (a, b) in bridges() {
        let [p, q] = edge(a, b);
        stroke(g, p, q, 0x120e2c, 8.0, Ink { opacity: 0.85, ..INK }); stroke(g, p, q, 0x3a3273, 5.5, INK); stroke(g, p, q, 0x5a50a0, 1.0, Ink { opacity: 0.7, ..INK });
        stroke(g, p, q, 0x7fe9ff, 1.4, Ink { class: "colony-flow", dash: "3 7", ..INK });
    }
}
/// The service deck hangs under each walkway: a pipe or a conduit, two hangers and a junction box.
fn service(g: &Sheet) {
    for (i, (a, b)) in bridges().into_iter().enumerate() {
        let [p, q] = edge(a, b);
        let (low, tone) = (|[x, y]: Point| [x, y + 7.0], if i % 2 == 1 { 0xff9d5c } else { 0x5ce0c6 });
        for t in [0.3, 0.7] { let h = lerp(p, q, t); stroke(g, h, low(h), 0x2a2350, 1.2, INK); }
        stroke(g, low(p), low(q), 0x0d0a22, 3.2, Ink { opacity: 0.85, ..INK });
        stroke(g, low(p), low(q), tone, 1.3, Ink { dash: "9 2", ..INK });
        let [x, y] = low(lerp(p, q, 0.5));
        rect(g, x - 2.5, y - 2.0, 5.0, 4.0, 0x1c1740, Ink { stroke: Some(tone), width: 0.8, ..INK });
    }
}
/// A hidden room floats off the public map: a dashed outline, a door, and a thread back to its district.
fn hidden(g: &Sheet) {
    for door in &HIDDEN_DOORS {
        let (g, [x, y]) = (&g.of(door.id, Shift::None), door.at);
        let from = edge(door.within, door.within)[0];
        stroke(g, from, door.at, door.color, 1.0, Ink { dash: "1.5 4", opacity: 0.6, ..INK });
        face(g, corners(&At { at: door.at, r: 2.0 }, 2.0), door.color, Ink { fill_opacity: 0.12, stroke: Some(door.color), width: 1.1, dash: "3 3", opacity: 0.9, ..INK });
        rect(g, x - 4.0, y - 13.0, 8.0, 13.0, 0x140f2c, Ink { stroke: Some(door.color), width: 1.2, ..INK });
        rect(g, x - 2.0, y - 11.0, 4.0, 9.0, door.color, Ink { opacity: 0.55, class: "colony-door", ..INK });
        rect(g, x + 1.0, y - 7.0, 1.0, 1.0, 0x140f2c, INK);
        g.words([x, y + 22.0], &door.name.to_uppercase(), door.color, "middle", "colony-plot");
    }
}
/// Rail runs beside the bridge it shares, so both stay readable.
fn beside([p, q]: [Point; 2], off: f64) -> [Point; 2] {
    let (dx, dy) = (q[0] - p[0], q[1] - p[1]);
    let n = match hypot(&[dx, dy]) { 0.0 => 1.0, n => n };
    let (ox, oy) = (-dy / n * off, dx / n * off);
    [[p[0] + ox, p[1] + oy], [q[0] + ox, q[1] + oy]]
}
fn transit(g: &Sheet) {
    for (i, path) in RAIL.iter().enumerate() { for (a, b) in links(&[path]) {
        let [p, q] = beside(edge(a, b), 4.6);
        stroke(g, p, q, 0x0d0a22, 4.0, Ink { opacity: 0.9, ..INK });
        stroke(g, p, q, [Service::Violet, Service::Glass][i].color(), 2.0, Ink { dash: if i > 0 { "7 3" } else { "" }, ..INK });
    } }
    for (a, b) in links(&LIFT) {
        let [p, q] = beside(edge(a, b), -4.6);
        stroke(g, p, q, 0x0d0a22, 3.4, Ink { opacity: 0.9, ..INK });
        stroke(g, p, q, 0xffd27a, 1.5, Ink { dash: "1.5 3", ..INK });
    }
}
/// Where the optional case's one mark stands, beside the 08-12 link. It is story scenery: it adds no
/// stop, no route and no door.
pub fn case_at() -> Point { let [a, b] = beside(edge("botanical", "hypernet"), -13.0); lerp(a, b, 0.5).map(n1) }
fn case_art(g: &Sheet, mark: CaseMark) {
    let at = case_at();
    let (d, [x, y]) = (&At { at, r: 1.7 }, at);
    if mark == CaseMark::Silver {
        // The blank strip of the directory, turned silver once the ticket is laid over it.
        let [p, q] = beside(edge("botanical", "hypernet"), -11.0);
        let (a, b) = (lerp(p, q, 0.4), lerp(p, q, 0.6));
        stroke(g, a, b, 0x0d0a22, 5.5, Ink { opacity: 0.9, ..INK }); stroke(g, a, b, 0xdfe6f5, 3.5, Ink { class: "colony-glow", ..INK }); stroke(g, a, b, 0xffffff, 1.0, Ink { opacity: 0.85, ..INK });
        return;
    }
    let slab = corners(d, d.r);
    face(g, slab.map(|p| [p[0], p[1] + 3.0]), 0x0d0a22, Ink { opacity: 0.75, ..INK });
    if mark == CaseMark::Market {
        // Restored as a night market: on the public transit map.
        face(g, slab, 0x3a3152, INK); face(g, corners(d, 1.35), 0x544a78, INK);
        for (u, v, color) in [(-1.2, -0.6, 0xff6fd8), (-0.2, -1.2, 0xffd27a), (0.4, 0.1, 0x7fe9ff)] { let stall = prism(g, d, u, v, 0.8, 0.8, 5.0, 0x2c2547, 0.0, Some(color)); rect(g, stall.top[0] - 1.0, stall.top[1] + 2.0, 2.0, 2.0, color, Ink { class: "colony-glow", ..INK }); }
        lamp(g, pt(d, -0.9, 1.0, 0.0), 0xffd27a, 9.0);
        g.words([x - 8.0, y - 17.0], "13 · NIGHT MARKET", 0xffe7a8, "start", "colony-plot");
    } else {
        // Kept as a quiet garden: off the public map, so it shows with the hidden rooms.
        face(g, slab, 0x3f9a62, Ink { fill_opacity: 0.3, stroke: Some(0x9fe0b4), width: 1.0, dash: "3 3", ..INK });
        tree(g, pt(d, -0.7, -0.1, 0.0), 0x3f9a62, 0.75); tree(g, pt(d, 0.6, -0.5, 0.0), 0x58b27a, 0.6);
        let [bx, by] = pt(d, 0.2, 0.9, 0.0);
        rect(g, bx - 4.0, by - 3.0, 8.0, 2.0, 0xb9a58a, INK); rect(g, bx - 4.0, by - 1.0, 1.0, 2.0, 0x7a6a55, INK); rect(g, bx + 3.0, by - 1.0, 1.0, 2.0, 0x7a6a55, INK);
        g.words([x - 8.0, y - 17.0], "PLATFORM 13 · GARDEN", 0xc8f5d6, "start", "colony-plot");
    }
}
/// The car a ride is drawn as. Its windows take the colour of the district ahead. It is a drawing of the
/// map's own selection: it carries no real work.
fn train(g: &Sheet, ride: &OnTrack) {
    let Some(ahead) = district(ride.ahead.as_deref().unwrap_or(&ride.to)) else { return };
    let (up, lift) = (number_of(&ride.from) < number_of(&ride.to), ride.service == Service::Lift);
    let [p, q] = beside(if up { edge(&ride.from, &ride.to) } else { edge(&ride.to, &ride.from) }, if lift { -4.6 } else { 4.6 });
    let at = if up { lerp(p, q, ride.p.clamp(0.0, 1.0)) } else { lerp(q, p, ride.p.clamp(0.0, 1.0)) };
    let (g, glass, color) = (&g.of("", Shift::To(at.map(n1), 1.25)), ahead.color, ride.service.color());
    let glow = Ink { class: "colony-glow", ..INK };
    if lift {
        oval(g, 0.0, 6.0, 5.0, 2.0, 0x05030f, Ink { opacity: 0.45, ..INK });
        rect(g, -4.0, -8.0, 8.0, 13.0, 0x0d0a22, INK); rect(g, -3.0, -7.0, 6.0, 11.0, 0x3a3152, INK); rect(g, -3.0, -7.0, 6.0, 2.0, color, INK);
        rect(g, -2.0, -4.0, 4.0, 5.0, glass, glow);
    } else {
        oval(g, 0.0, 6.0, 11.0, 2.4, 0x05030f, Ink { opacity: 0.45, ..INK });
        rect(g, -11.0, -6.0, 22.0, 11.0, 0x0d0a22, INK); rect(g, -10.0, -5.0, 20.0, 9.0, 0x2c2547, INK); rect(g, -10.0, -5.0, 20.0, 2.0, color, INK);
        for x in [-8.0, -2.0, 4.0] { rect(g, x, -2.0, 4.0, 3.0, glass, glow); }
        rect(g, -10.0, 3.0, 20.0, 1.0, dark(color, 0.35), INK);
    }
}
fn plots(g: &Sheet) {
    for gate in &GATES {
        stroke(g, edge(gate.from, gate.from)[0], gate.at, 0xb6a8f0, 1.2, Ink { dash: "2 5", opacity: 0.55, ..INK });
        face(g, corners(&At { at: gate.at, r: 2.6 }, 2.6), 0x8f7fd0, Ink { fill_opacity: 0.1, stroke: Some(0xb6a8f0), width: 1.2, dash: "5 4", opacity: 0.8, ..INK });
    }
}
const CHIP_H: f64 = 21.0;
/// A district's label. The box is sized from the character counts, for the words are of one width.
fn chip(g: &Sheet, d: &crate::data::District, status: &str, alert: bool) {
    let units = |s: &str| s.encode_utf16().count() as f64;
    let w = (units(d.short) * 4.5).max(units(status) * 3.45) + 31.0;
    let x = -w / 2.0;
    g.add(Form::Rect { at: [n1(x), 0.0], w: n1(w), h: CHIP_H, round: 3.0 }, 0x140f2c, Ink { fill_opacity: 0.94, stroke: Some(d.color), width: 1.1, class: "chip-box", ..INK });
    g.add(Form::Rect { at: [n1(x + 2.5), 2.5], w: 16.0, h: CHIP_H - 5.0, round: 2.0 }, d.color, Ink { class: "chip-badge", ..INK });
    g.words([x + 10.5, 13.6], d.n, 0x140f2c, "middle", "chip-num");
    g.words([x + 22.0, 9.4], d.short, 0xf3eeff, "start", "chip-name");
    g.words([x + 22.0, 17.4], status, d.color, "start", "chip-status");
    if alert { g.add(Form::Oval { at: [n1(-x - 1.0), 1.0], rx: 3.4, ry: 3.4 }, 0xffcc66, Ink { stroke: Some(0x140f2c), width: 1.0, class: "chip-alert", ..INK }); }
}
fn gate_chip(g: &Sheet, gate: &crate::data::Gate) {
    let text = format!("{} GATE · {}", gate.side, gate.name.to_uppercase());
    let w = text.chars().count() as f64 * 3.3 + 10.0;
    g.add(Form::Rect { at: [n1(-w / 2.0), 0.0], w: n1(w), h: 11.0, round: 2.0 }, 0x140f2c, Ink { fill_opacity: 0.8, stroke: Some(0xb6a8f0), width: 0.8, dash: "3 2", ..INK });
    g.words([0.0, 7.6], &text, 0xd8cffa, "middle", "colony-plot");
}
fn pawn(g: &Sheet, m: &Member, at: Point, picked: bool) {
    let (g, [x, y], tone) = (&g.of(&m.id, Shift::About(at, 1.35)), at, crew_tone(m));
    oval(g, x, y, 5.0, 2.2, 0x05030f, Ink { opacity: 0.5, ..INK });
    if picked { oval(g, x, y, 7.0, 3.2, NONE, Ink { stroke: Some(0xffe7a8), width: 1.4, class: "pick-ring", ..INK }); }
    rect(g, x - 2.0, y - 4.0, 2.0, 4.0, 0x2a2440, INK); rect(g, x, y - 4.0, 2.0, 4.0, 0x1d1830, INK);
    rect(g, x - 3.0, y - 10.0, 6.0, 6.0, tone, INK); rect(g, x - 3.0, y - 10.0, 6.0, 2.0, light(tone, 0.25), INK);
    rect(g, x - 2.0, y - 14.0, 4.0, 4.0, 0xf2c9a0, INK); rect(g, x - 2.0, y - 15.0, 4.0, 2.0, dark(tone, 0.45), INK);
    if let Some(badge) = pawn_badge(&m.status) { rect(g, x - 1.5, y - 20.0, 3.0, 3.0, badge, Ink { class: "colony-glow", ..INK }); }
    rect(g, x - 6.0, y - 21.0, 12.0, 22.0, 0x000000, Ink { fill_opacity: 0.0, class: "pawn-hit", ..INK });
}
/// What the flat map is handed. `status` is each district's recorded line and whether it needs someone;
/// `plain` leaves the stars and clouds out, for the low-power mode; `k` is `FlatView::k`, which decides
/// how large the labels are.
#[derive(Clone, Debug, Default)]
pub struct Flat { pub status: Vec<(String, String, bool)>, pub crew: Vec<Member>, pub picked: Option<String>, pub case_mark: Option<CaseMark>, pub ride: Option<OnTrack>, pub plain: bool, pub k: f64 }
/// The part of the picture that never changes, up to the lines between the islands. Keep it.
pub fn backdrop(plain: bool) -> Vec<Shape> {
    let shapes = RefCell::default();
    let on = |layer| Sheet::layer(&shapes, layer);
    if !plain { heavens(&on("stars")); sea(&on("clouds")); }
    plots(&on("expansion")); hidden(&on("hidden"));
    let rocks = on("rocks");
    for (i, d) in back_to_front().into_iter().enumerate() { rock(&rocks, &At { at: d.at, r: d.r }, d.ground, d.color, i); }
    service(&on("service")); concourse(&on("bridges")); transit(&on("transit"));
    shapes.into_inner()
}
/// The islands with their buildings. They never change either; the case's mark lies between them and the
/// backdrop.
pub fn islands() -> Vec<Shape> {
    let shapes = RefCell::default();
    for d in back_to_front() { let (g, at) = (Sheet::layer(&shapes, "districts").of(d.id, Shift::None), At { at: d.at, r: d.r }); top(&g, &at, d.ground); art(d.id, &g, &at); }
    shapes.into_inner()
}
fn back_to_front() -> Vec<&'static crate::data::District> { let mut all: Vec<_> = DISTRICTS.iter().collect(); all.sort_by(|a, b| a.at[1].total_cmp(&b.at[1])); all }
fn case_layer(mark: Option<CaseMark>) -> Vec<Shape> { let shapes = RefCell::default(); if let Some(m) = mark { case_art(&Sheet::layer(&shapes, "case"), m); } shapes.into_inner() }
/// What stands over the islands: the ride's car, the crew and the labels.
pub fn over(state: &Flat) -> Vec<Shape> {
    let shapes = RefCell::default();
    if let Some(ride) = &state.ride { train(&Sheet::layer(&shapes, "train"), ride); }
    let g = Sheet::layer(&shapes, "pawns");
    let mut at: Vec<(&str, Vec<&Member>)> = vec![];
    for m in &state.crew { let id = district_of(m); match at.iter_mut().find(|a| a.0 == id) { Some(a) => a.1.push(m), None => at.push((id, vec![m])) } }
    for (id, list) in at {
        let Some(d) = district(id) else { continue };
        let (n, base) = (list.len().min(PAWN_MAX), pt(&At { at: d.at, r: d.r }, d.r - 1.3, d.r - 1.3, 0.0));
        for (i, m) in list[..n].iter().enumerate() { pawn(&g, m, [base[0] + (i as f64 - (n as f64 - 1.0) / 2.0) * 10.0, base[1] - (i % 2) as f64 * 5.0], state.picked.as_ref() == Some(&m.id)); }
        if list.len() > n { g.words([base[0] + n as f64 * 5.0 + 8.0, base[1] - 4.0], &format!("+{}", list.len() - n), 0xf3eeff, "start", "colony-more"); }
    }
    let (g, s) = (Sheet::layer(&shapes, "labels"), label_scale(state.k));
    for d in back_to_front() {
        let (_, short, alert) = state.status.iter().find(|s| s.0 == d.id).cloned().unwrap_or_default();
        chip(&g.of(d.id, Shift::To([n1(d.at[0]), n1(d.at[1] + d.r * U + 7.0)], s)), d, &short_status(&short), alert);
    }
    for gate in &GATES { gate_chip(&g.of(gate.side, Shift::To([n1(gate.at[0]), n1(gate.at[1] + 21.0)], s)), gate); }
    shapes.into_inner()
}
/// The whole picture, back to front.
pub fn draw(state: &Flat) -> Vec<Shape> { [backdrop(state.plain), case_layer(state.case_mark), islands(), over(state)].concat() }
fn label_scale(k: f64) -> f64 { n1(0.75f64.max(1.5f64.min(1.0 / k)) * 100.0) / 100.0 }
/// Whether a part of the picture is switched on, by the system layers and the case's own ending.
pub fn shown(layer: &str, on: crate::scene::Layers, mark: Option<CaseMark>) -> bool {
    match layer { "bridges" => on.concourse, "transit" | "train" => on.transit, "service" => on.service, "hidden" => on.hidden, "case" => match mark { Some(CaseMark::Market) => on.transit, Some(CaseMark::Garden) => on.hidden, _ => true }, _ => true }
}

/// The camera over the flat map: `x` and `y` pan and `zoom` as they were let, `k` the size of the map, and
/// `mid` the middle of the free part. A place p of the map lies at `at + k * (p - centre)`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FlatView { pub x: f64, pub y: f64, pub zoom: f64, pub k: f64, pub mid: Point, pub at: Point, pub scale: f64 }
const CENTRE: Point = [(BOUNDS[0] + BOUNDS[1]) / 2.0, (BOUNDS[2] + BOUNDS[3]) / 2.0];
/// Fits the colony into the part of the picture no window covers: `area` is x0, x1, y0, y1 of a picture
/// of 720 by 460.
pub fn view_colony(x: f64, y: f64, zoom: f64, area: Option<[f64; 4]>) -> FlatView {
    let [x0, x1, y0, y1] = area.unwrap_or([0.0, 720.0, 0.0, 460.0]);
    let (w, h, wide, tall) = (120f64.max(x1 - x0), 90f64.max(y1 - y0), BOUNDS[1] - BOUNDS[0], BOUNDS[3] - BOUNDS[2]);
    let fit = 0.3f64.max(1.7f64.min(w / wide).min(h / tall));
    let zoom = zoom.clamp(COLONY_ZOOM.0, COLONY_ZOOM.1);
    let k = fit * zoom;
    let hold = |v: f64, span: f64| { let reach = 0f64.max(span * k / 2.0); v.clamp(-reach, reach) };
    let (x, y, mid) = (hold(x, wide), hold(y, tall), [(x0 + x1) / 2.0, (y0 + y1) / 2.0]);
    FlatView { x, y, zoom, k, mid, at: [n1(mid[0] + x), n1(mid[1] + y)], scale: round(k * 1000.0) / 1000.0 }
}
impl FlatView {
    pub fn to_picture(&self, p: Point) -> Point { [0, 1].map(|i| self.at[i] + self.scale * (p[i] - CENTRE[i])) }
    pub fn to_map(&self, p: Point) -> Point { [0, 1].map(|i| (p[i] - self.at[i]) / self.scale + CENTRE[i]) }
}
impl Shift {
    fn place(self, p: Point) -> Point { match self { Self::None => p, Self::About(c, s) => [0, 1].map(|i| n1(c[i]) + s * (p[i] + n1(-c[i]))), Self::To(c, s) => [0, 1].map(|i| c[i] + s * p[i]) } }
    fn scale(self) -> f64 { match self { Self::None => 1.0, Self::About(_, s) | Self::To(_, s) => s } }
}
/// The outline of a shape in the map's units, closed or not.
fn outline(s: &Shape) -> (Vec<Vec<Point>>, bool) {
    let arc = |c: Point, rx: f64, ry: f64, from: f64, to: f64| -> Vec<Point> { (0..=32).map(|i| { let a = (from + (to - from) * f64::from(i) / 32.0).to_radians(); [c[0] + a.cos() * rx, c[1] + a.sin() * ry] }).collect() };
    let (parts, closed) = match &s.form {
        Form::Poly(p) => (vec![p.clone()], true),
        Form::Lines(l) => (l.iter().map(|l| l.to_vec()).collect(), false),
        Form::Rect { at: [x, y], w, h, .. } => (vec![vec![[*x, *y], [x + w, *y], [x + w, y + h], [*x, y + h]]], true),
        Form::Oval { at, rx, ry } => (vec![arc(*at, *rx, *ry, 0.0, 360.0)], true),
        Form::Line(a, b) => (vec![vec![*a, *b]], false),
        Form::Dome(c, r) => (vec![[arc(*c, *r, r * 1.08, 180.0, 360.0), arc(*c, *r, r / 2.0, 0.0, 180.0)].concat()], true),
        Form::Rim(c, r) => (vec![arc(*c, *r, r * 1.08, 180.0, 360.0)], false),
        // Middles and turns of the original's arcs, worked out from their ends.
        Form::Gleam(c, r) => (vec![arc([c[0] + 0.134 * r, c[1] - 0.119 * r], r * 0.8, r * 0.9, 199.5, 253.0)], false),
        Form::Moon(m) => (vec![[arc([m[0] + 0.527, m[1] - 0.015], 9.0, 9.0, 266.6, 33.9), arc([m[0] + 4.0, m[1] - 2.0], 8.062, 8.062, 60.3, 240.3)].concat()], true),
        Form::Words { .. } => (vec![], false),
    };
    (parts.into_iter().map(|p| p.into_iter().map(|q| s.shift.place(q)).collect()).collect(), closed)
}
/// Words the picture leaves to the app, for it has no letters of its own: where, in the raster's pixels,
/// and how tall.
#[derive(Clone, Debug, PartialEq)]
pub struct Words { pub at: Point, pub size: f64, pub text: String, pub ink: u32, pub anchor: &'static str }
/// The letters' height in the map's units, from src/ui/style.css.
fn letters(class: &str) -> f64 { match class { "chip-num" => 7.6, "chip-status" => 5.3, "colony-plot" => 5.0, "isle-sign" => 7.5, _ => 6.4 } }
/// Paints shapes into a picture of `w` by `h` pixels, `density` pixels to one unit of the 720 by 460
/// picture. The ring of an island shows only for `selected`.
pub fn raster(shapes: &[Shape], view: &FlatView, w: usize, h: usize, density: f64, selected: Option<&str>) -> (Canvas, Vec<Words>) {
    let mut c = Canvas::new(w, h, (0.0, 0.0), SKY.1[0].1);
    for y in 0..h {
        let at = (view.to_map([0.0, (y as f64 + 0.5) / density])[1] - SKY.0[0]) / (SKY.0[1] - SKY.0[0]);
        let i = (1..3).find(|i| at < SKY.1[*i].0).unwrap_or(3);
        let ((a, from), (b, to)) = (SKY.1[i - 1], SKY.1[i]);
        c.square(0.0, y as f64 * PX, w as f64 * PX, PX, mix(from, to, ((at - a) / (b - a)).clamp(0.0, 1.0)));
    }
    // The canvas counts two units to a pixel.
    let place = |p: Point| { let q = view.to_picture(p); (q[0] * density * PX, q[1] * density * PX) };
    let mut words = vec![];
    for s in shapes {
        if s.ink.class == "district-ring" && selected != Some(&s.owner) { continue; }
        let size = view.scale * density * s.shift.scale();
        if let Form::Words { at, text, anchor } = &s.form {
            let (x, y) = place(s.shift.place(*at));
            if !text.is_empty() { words.push(Words { at: [x / PX, y / PX], size: letters(s.ink.class) * size, text: text.clone(), ink: s.fill, anchor }); }
            continue;
        }
        let (parts, closed) = outline(s);
        for part in &parts {
            let line: Vec<(f64, f64)> = part.iter().map(|p| place(*p)).collect();
            let see = s.ink.opacity * s.ink.fill_opacity;
            if s.fill != NONE && see > 0.0 { c.poly_a(s.fill, see, &line); }
            if let Some(ink) = s.ink.stroke { trace(&mut c, &line, closed, ink, s.ink.opacity, (s.ink.width * size).max(1.0) * PX, &dashes(s.ink.dash, size * PX)); }
        }
    }
    (c, words)
}
fn dashes(dash: &str, size: f64) -> Vec<f64> { dash.split(' ').filter_map(|n| n.parse::<f64>().ok()).map(|n| n * size).collect() }
fn trace(c: &mut Canvas, line: &[(f64, f64)], closed: bool, ink: u32, opacity: f64, width: f64, dash: &[f64]) {
    let ends = line.len() - usize::from(!closed);
    let mut walked = 0.0; // the dashes run on round a corner
    for i in 0..ends {
        let (a, b) = (line[i], line[(i + 1) % line.len()]);
        let l = hypot(&[b.0 - a.0, b.1 - a.1]);
        if l == 0.0 { continue; }
        let (ux, uy) = ((b.0 - a.0) / l, (b.1 - a.1) / l);
        let (nx, ny) = (-uy * width / 2.0, ux * width / 2.0);
        let mut piece = |from: f64, to: f64| { let (p, q) = ((a.0 + ux * from, a.1 + uy * from), (a.0 + ux * to, a.1 + uy * to)); c.poly_a(ink, opacity, &[(p.0 + nx, p.1 + ny), (q.0 + nx, q.1 + ny), (q.0 - nx, q.1 - ny), (p.0 - nx, p.1 - ny)]); };
        if let [on, off] = dash {
            let all = on + off;
            let mut from = -(walked % all);
            while from < l { if from + on > 0.0 { piece(from.max(0.0), (from + on).min(l)); } from += all; }
        } else { piece(0.0, l); }
        walked += l;
    }
}
/// What takes a press on the flat map.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FlatHit { Crew(String), District(&'static str) }
/// The topmost thing under a point of the 720 by 460 picture: a crew member, a label, a hidden door (it
/// selects its district) or an island's ground. `shapes` are the ones that are shown.
pub fn hit(shapes: &[Shape], view: &FlatView, x: f64, y: f64) -> Option<FlatHit> {
    let p = view.to_map([x, y]);
    let on = |s: &Shape| outline(s).0.iter().any(|o| { let mut within = false; for i in 0..o.len() { let (a, b) = (o[i], o[(i + 1) % o.len()]); if (a[1] <= p[1]) != (b[1] <= p[1]) && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) { within = !within; } } within });
    shapes.iter().rev().find_map(|s| {
        let owner = || district(&s.owner).map(|d| FlatHit::District(d.id));
        match (s.layer, s.ink.class) {
            ("pawns", "pawn-hit") if on(s) => Some(FlatHit::Crew(s.owner.clone())),
            ("labels", "chip-box") | ("districts", "isle-top") if on(s) => owner(),
            ("hidden", _) if s.fill != NONE && on(s) => HIDDEN_DOORS.iter().find(|d| d.id == s.owner).map(|d| FlatHit::District(d.within)),
            _ => None,
        }
    })
}
