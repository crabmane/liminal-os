//! The 3D colony map: src/ui/map3d/scene.mjs. The twelve districts as floating islands, with their
//! bridges, rail lines and gates over a sea of cloud, as lists of instances for the station's renderer.
//! Who is here and what moves is handed to `build_live` by the caller: nothing here makes up a person, a
//! ride or an alert. Distances are metres, Y is up, and a point (x, y) of the flat map lies at
//! X = x / 4, Z = y / 2.
// 3.14 and 6.28 are lengths and turns the original wrote down, not pi.
#![allow(non_snake_case, clippy::approx_constant)]
use crate::data::{bridges, district, hex_color, number_of, pawn_badge, Door, Gate, Service, DISTRICTS, GATES, HIDDEN_DOORS, PAWN_MAX, SERVICES};
use crate::js::{hypot, lerp, round, sign, steps, upto};
use crate::landmarks::{landmark, Base, FALL};
use crate::pen::*;
use liminal_station::solid::{Mesh, Solids};
use std::f64::consts::{FRAC_1_SQRT_2, PI, SQRT_2};
use std::sync::OnceLock;

type V3 = [f64; 3];
type Id = &'static str;
// --- Where things stand
/// An island is a square standing on its corner.
const TURN: f64 = -PI / 4.0;
/// How high each island floats, in the order of DISTRICTS. The north lies a little higher, so it is not
/// hidden by the south, and no two joined islands are level.
const LEVEL: [f64; 12] = [0.0, -1.5, 1.7, 1.3, 3.2, -1.1, -1.3, -2.2, 0.8, 2.7, 2.5, -1.8];
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spot { pub x: f64, pub y: f64, pub z: f64, pub r: f64 }
pub fn spot(id: &str) -> Option<Spot> { DISTRICTS.iter().zip(LEVEL).find(|(d, _)| d.id == id).map(|(d, y)| Spot { x: d.at[0] / 4.0, y, z: d.at[1] / 2.0, r: if d.id == "nexus" { 19.0 } else { d.r * 2.0 * SQRT_2 } }) }
/// The spot of a district that the tables name.
fn isle(id: &str) -> Spot { spot(id).unwrap_or(Spot { x: 0.0, y: 0.0, z: 0.0, r: 19.0 }) }
/// Half the side of an island.
fn half(id: &str) -> f64 { isle(id).r / SQRT_2 }
const GATE_R: f64 = 7.2;
pub fn gate_spot(g: &Gate) -> V3 { [g.at[0] / 4.0, isle(g.from).y - 1.0, g.at[1] / 2.0] }
/// Where a hidden room's door stands: where the flat map draws it, at the height of its district.
pub fn door_spot(d: &Door) -> V3 { [d.at[0] * 0.25, isle(d.within).y - 1.0, d.at[1] * 0.5] }
/// The longest rock ends this far below its island; and where the cloud sea lies.
const DEEP: f64 = 21.0;
const SEA: f64 = -29.0;
/// x0, x1, y0, y1, z0, z1.
pub fn extent() -> [f64; 6] {
    let all: Vec<(V3, f64)> = DISTRICTS.iter().map(|d| { let s = isle(d.id); ([s.x, s.y, s.z], s.r + 4.0) }).chain(GATES.iter().map(|g| (gate_spot(g), GATE_R + 1.0))).collect();
    let low = |k: usize, reach: f64| all.iter().map(|(s, r)| s[k] - r * reach).fold(f64::INFINITY, f64::min);
    let high = |k: usize, reach: f64| all.iter().map(|(s, r)| s[k] + r * reach).fold(f64::NEG_INFINITY, f64::max);
    [low(0, 1.0), high(0, 1.0), low(1, 0.0) - DEEP, high(1, 0.0) + 16.0, low(2, 1.0), high(2, 1.0)]
}
/// A walk around an island, `out` metres outside its edge. q counts the corners: 0 north, 1 east, 2
/// south, 3 west, and what lies between them. The corners are cut off, so a train can turn.
const CORNERS: [[f64; 2]; 4] = [[0.0, -1.0], [1.0, 0.0], [0.0, 1.0], [-1.0, 0.0]];
const CUT: f64 = 2.6;
fn rim(id: &str, q: f64, out: f64) -> [f64; 2] {
    let s = isle(id);
    let R = s.r + out * SQRT_2;
    let (cut, n) = (CUT / (R * SQRT_2), round(q));
    let off = q - n;
    let raw = |t: f64| { let i = t.floor(); let (a, b, f) = (CORNERS[i.rem_euclid(4.0) as usize], CORNERS[(i + 1.0).rem_euclid(4.0) as usize], t - i); [s.x + lerp(a[0], b[0], f) * R, s.z + lerp(a[1], b[1], f) * R] };
    if off.abs() >= cut { return raw(q); }
    let (a, b, f) = (raw(n - cut), raw(n + cut), (off + cut) / (2.0 * cut));
    [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]
}
/// Where the line from island a to island b, moved `side` metres to its right, leaves a: as a q.
fn leaves(a: &str, b: &str, side: f64, out: f64) -> f64 {
    let (A, B) = (isle(a), isle(b));
    let (dx, dz) = (B.x - A.x, B.z - A.z);
    let l = hypot(&[dx, dz]);
    let (ux, uz, R) = (dx / l, dz / l, A.r + out * SQRT_2);
    let p = |t: f64| (ux * t - uz * side, uz * t + ux * side);
    let (mut lo, mut hi) = (0.0, R * 2.0);
    for _ in 0..40 { let m = (lo + hi) / 2.0; let (x, z) = p(m); if x.abs() + z.abs() < R { lo = m; } else { hi = m; } }
    let (x, z) = p(lo);
    let f = x.abs() / R;
    if x >= 0.0 { if z < 0.0 { f } else { 2.0 - f } } else if z > 0.0 { 2.0 + f } else { 4.0 - f }
}
/// A bridge is a straight deck between the edges of two islands.
fn landing(a: &str, b: &str) -> V3 { let [x, z] = rim(a, leaves(a, b, 0.0, 0.0), 0.0); [x, isle(a).y, z] }
pub fn bridge_ends(a: &str, b: &str) -> [V3; 2] { [landing(a, b), landing(b, a)] }
fn landings(id: &str) -> Vec<f64> { bridges().iter().filter(|b| b.0 == id || b.1 == id).map(|(a, b)| leaves(id, if *a == id { b } else { a }, 0.0, 0.0)).collect() }

// --- Rail
/// A train runs beside the bridge, goes round the rim of an island and leaves by its next bridge. The
/// two lines meet at the Archive and in Engineering, so the Glass Shuttle runs a floor higher.
const RAIL_OUT: f64 = 1.5;
const RAIL_SIDE: f64 = 3.3;
fn rail_up(s: Service) -> f64 { if s == Service::Violet { 3.4 } else { 6.9 } }
/// The lift's cable over the higher island, and its cabin under the cable.
const CABLE_UP: f64 = 10.8;
const HANG: f64 = 4.6;
/// The flat map keeps rail on one side of a bridge whichever way it is ridden: seen from the district
/// with the lower number, on the right.
fn side_of(a: &str, b: &str) -> f64 { if number_of(a) < number_of(b) { RAIL_SIDE } else { -RAIL_SIDE } }
/// The points of the rim from one q to another, corners included.
fn rim_run(id: &str, from: f64, to: f64) -> Vec<f64> {
    let cut = CUT / ((isle(id).r + RAIL_OUT * SQRT_2) * SQRT_2);
    let dir = if to < from { -1.0 } else { 1.0 };
    let mut qs = vec![from];
    let mut n = round(from);
    while (n - to) * dir <= 1.0 {
        for q in [n - dir * cut, n + dir * cut] { if (q - from) * dir > 1e-6 && (to - q) * dir > 1e-6 { qs.push(q); } }
        n += dir;
    }
    qs.push(to);
    qs
}
struct Stop { service: Service, id: Id, gate: Vec<(Id, f64)>, stop: f64, end: Option<f64> }
impl Stop { fn gate(&self, to: &str) -> f64 { self.gate.iter().find(|g| g.0 == to).map_or(self.stop, |g| g.1) } }
fn stops() -> &'static [Stop] {
    static STOPS: OnceLock<Vec<Stop>> = OnceLock::new();
    STOPS.get_or_init(|| [Service::Violet, Service::Glass].into_iter().flat_map(|s| { let all = s.stops(); (0..all.len()).map(|i| stop_at(s, &all, i)).collect::<Vec<_>>() }).collect())
}
fn stop_at(s: Service, all: &[Id], i: usize) -> Stop {
    let (id, n) = (all[i], all.len());
    let near: Vec<Id> = [(s.is_loop() || i > 0).then(|| all[(i + n - 1) % n]), (s.is_loop() || i < n - 1).then(|| all[(i + 1) % n])].into_iter().flatten().collect();
    let q: Vec<f64> = near.iter().map(|b| leaves(id, b, side_of(id, b), RAIL_OUT)).collect();
    let long = (isle(id).r + RAIL_OUT * SQRT_2) * SQRT_2;
    let from = q[0];
    let to = if q.len() > 1 {
        // Round the island the short way, but not past its south corner, where the crew stands, unless
        // the way round the back is very long.
        let way = ((q[1] - from) % 4.0 + 4.0) % 4.0;
        let cost = |w: f64| { let past = [2.0, 6.0, -2.0].iter().any(|k| (k - from) * sign(w) > 0.0 && (k - from) * sign(w) < w.abs()); w.abs() * long + if past { 28.0 } else { 0.0 } };
        from + if cost(way) <= cost(way - 4.0) { way } else { way - 4.0 }
    } else { // the end of a line: a short piece of rim towards the back
        let back = if (from - 4.0).abs() < from.abs() { 4.0 } else { 0.0 };
        from + sign(back - from) * 11.0 / long
    };
    // The stop keeps clear of the corners and of the bridges.
    let (run, lands) = (rim_run(id, from, to), landings(id));
    let mut best: Option<(f64, f64)> = None;
    for k in upto(1.0, 40.0) {
        let at = lerp(from, to, k / 40.0);
        let front = ((at % 4.0) + 4.0) % 4.0;
        let corner = run.iter().map(|e| (e - at).abs() * long).fold(7.0, f64::min);
        let bridge = lands.iter().map(|e| { let d = (e - at).abs() % 4.0; d.min(4.0 - d) * long }).fold(5.0, f64::min);
        let score = corner * 1.5 + bridge - if front > 1.5 && front < 2.5 { 6.0 } else { 0.0 };
        if best.is_none_or(|b| score > b.0) { best = Some((score, at)); }
    }
    Stop { service: s, id, gate: near.iter().enumerate().map(|(k, b)| (*b, if k > 0 { to } else { from })).collect(), stop: best.map_or(from, |b| b.1), end: (q.len() == 1).then_some(to) }
}
fn stop_of(s: Service, id: &str) -> Option<&'static Stop> { stops().iter().find(|x| x.service == s && x.id == id) }
fn rail_point(line: Service, id: &str, q: f64) -> V3 { let [x, z] = rim(id, q, RAIL_OUT); [x, isle(id).y + rail_up(line), z] }
/// The lift hangs from a level cable on the other side of its bridge, from mast to mast.
fn lift_ends(a: &str, b: &str) -> [V3; 2] {
    let y = isle(a).y.max(isle(b).y) + CABLE_UP - HANG;
    let end = |i: &str, j: &str| { let [x, z] = rim(i, leaves(i, j, -side_of(i, j), -1.5), -1.5); [x, y, z] };
    [end(a, b), end(b, a)]
}
/// The way a train takes between two neighbouring stops, or none when there is none.
pub fn track_of(s: Service, from: &str, to: &str) -> Option<Vec<V3>> {
    let all = s.stops();
    let (i, j, n) = (all.iter().position(|x| *x == from)?, all.iter().position(|x| *x == to)?, all.len());
    if !(i.abs_diff(j) == 1 || (s.is_loop() && i.abs_diff(j) == n - 1)) { return None; }
    if s == Service::Lift { return Some(lift_ends(from, to).to_vec()); }
    let (a, b) = (stop_of(s, from)?, stop_of(s, to)?);
    Some(rim_run(from, a.stop, a.gate(to)).into_iter().map(|q| rail_point(s, from, q)).chain(rim_run(to, b.gate(from), b.stop).into_iter().map(|q| rail_point(s, to, q))).collect())
}
/// The place `d` metres along a way, and the way's turn there. Before its beginning and past its end it
/// goes straight on, so the ends of a standing train lie on the track too.
fn along(points: &[V3], mut d: f64) -> (V3, f64) {
    let mut i = 1;
    loop {
        let (a, b) = (points[i - 1], points[i]);
        let l = hypot(&[b[0] - a[0], b[2] - a[2]]);
        if d <= l || i == points.len() - 1 { let t = if l != 0.0 { d / l } else { 0.0 }; return ([lerp(a[0], b[0], t), lerp(a[1], b[1], t.clamp(0.0, 1.0)), lerp(a[2], b[2], t)], (b[0] - a[0]).atan2(b[2] - a[2])); }
        d -= l;
        i += 1;
    }
}
fn length_of(points: &[V3]) -> f64 { points.windows(2).fold(0.0, |sum, w| sum + hypot(&[w[1][0] - w[0][0], w[1][2] - w[0][2]])) }

// --- An island
/// Railing on the edge of an island, from one corner to the next, with a gap at every bridge.
fn railing(P: Pen, S: f64, gaps: &[f64], m: Mat) {
    let inset = S - 0.32;
    for side in upto(0.0, 4.0) {
        let E = P.at_t(0.0, 0.0, 0.0, -side * PI / 2.0); // side 0 is the north-east one: its edge is v = -S
        let here = |q: f64| q > side - 0.12 && q < side + 1.12;
        let mut open: Vec<f64> = gaps.iter().filter(|q| here(**q) || here(*q - 4.0) || here(*q + 4.0)).map(|q| { let f = q - side; -S + 2.0 * S * if f > 2.0 { f - 4.0 } else if f < -2.0 { f + 4.0 } else { f } }).collect();
        open.sort_by(f64::total_cmp);
        let mut from = -inset;
        for end in open.into_iter().chain([f64::INFINITY]) {
            let to = inset.min(end - 1.75);
            if to - from > 0.9 {
                let n = 1f64.max(round((to - from) / 3.1));
                E.cube((from + to) / 2.0, 1.02, -inset, to - from, 0.16, 0.24, m); E.cube((from + to) / 2.0, 0.0, -inset, to - from, 0.42, 0.3, tone(m, 0.62));
                for i in upto(0.0, n + 1.0) { E.cube_t(lerp(from, to, i / n), 0.0, -inset, 0.24, 1.3, 0.26, tone(m, 0.85), 0.01); }
            }
            from = end + 1.75;
        }
    }
}
/// One island: kerb with its strip of light, promenade, paving in the district's ground colour.
fn island(P: Pen, d: &crate::data::District, rand: Rand, full: bool) -> Base {
    let S = half(d.id); let ground = paint(d.ground); let accent = glow(d.color, 0.95); let walk = blend(ground, STONE, 0.5); let I = S - 1.7;
    P.cube(0.0, -0.42, 0.0, S * 2.0, 0.42, S * 2.0, blend(walk, WHITE, 0.12));
    P.cube(0.0, -0.66, 0.0, S * 2.0 + 0.16, 0.24, S * 2.0 + 0.16, accent);
    P.cube(0.0, -1.1, 0.0, S * 2.0 - 0.2, 0.44, S * 2.0 - 0.2, blend(ground, DARK, 0.6));
    P.cube(0.0, 0.0, 0.0, I * 2.0 + 0.23, 0.1, I * 2.0 + 0.23, blend(ground, DARK, 0.35));
    P.cube(0.0, 0.0, 0.0, I * 2.0, GROUND, I * 2.0, ground);
    rock(P, S, blend(paint(0x6b5b8c), ground, 0.3), &rand, full);
    let mut gaps = landings(d.id);
    if d.id == "botanical" { gaps.push(2.0 + (S - FALL) / (2.0 * S)); }
    railing(P, S, &gaps, blend(paint(d.color), STONE, 0.6));
    Base { S, ground, accent, rand }
}

// --- Between the islands
/// Bridges and tracks are laid in level pieces about this long, each a small step on.
const PANEL: f64 = 7.0;
/// Calls draw(pen, length, i, n) for every piece of the way from a to b; the pen looks along the way.
fn pieces(lists: &Lists, k: f64, a: V3, b: V3, draw: impl Fn(Pen, f64, f64, f64)) {
    let (dx, dz) = (b[0] - a[0], b[2] - a[2]);
    let l = hypot(&[dx, dz]);
    let (n, yaw) = (1f64.max(round(l / PANEL)), dx.atan2(dz));
    for i in upto(0.0, n) { let t = (i + 0.5) / n; draw(pen(lists, lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), yaw, k), l / n, i, n); }
}
/// A walk bridge: a railed deck with a lit seam. A long one rests on a rock of its own half way. `rails`
/// are the tracks beside it: how far to the side, and how high.
fn bridge(lists: &Lists, k: f64, a: &str, b: &str, rails: &[(f64, f64)]) {
    let [p, q] = bridge_ends(a, b); let deck = paint(0x5f578f); let under = paint(0x352d66); let rail = paint(0x9d95c6); let post = paint(0x7a729f); let edge = glow(0x8f7dff, 0.5); let flow = glow(0x7fe9ff, 0.9); let pier = paint(0x6b5b8c);
    pieces(lists, k, p, q, |P, l, i, n| {
        P.cube(0.0, -0.34, 0.0, 2.7, 0.34, l + 0.02, deck); P.cube(0.0, -0.8, 0.0, 1.3, 0.5, l - 0.08, under); if i > 0.0 { P.cube(0.0, -0.58, -l / 2.0, 2.9, 0.26, 0.5, under); }
        P.cube(0.0, -0.2, 0.0, 2.86, 0.14, l * 0.62, edge); P.cube(0.0, 0.0, 0.0, 0.3, 0.05, l * 0.42, flow);
        for s in [-1.16, 1.16] { P.cube(s, 0.98, 0.0, 0.18, 0.2, l + 0.02, rail); P.cube(s, -0.1, -l / 2.0, 0.24, 1.54, 0.24, post); P.cube(s, -0.1, 0.0, 0.16, 1.1, 0.16, post); if i == n - 1.0 { P.cube(s, -0.1, l / 2.0, 0.24, 1.54, 0.24, post); } }
        if n > 6.0 && i == (n / 2.0).floor() {
            P.drum_t(0.0, -2.0, -l / 2.0, 4.6, 1.3, 4.6, pier, 0.3); P.drum_t(0.0, -4.0, -l / 2.0, 3.4, 2.1, 3.4, tone(pier, 0.8), 0.9); P.spike(0.0, -3.9, -l / 2.0, 3.2, 5.0, tone(pier, 0.66));
            for s in [-1.9, 1.9] { P.cube(s, -0.8, -l / 2.0, 0.24, 3.4, 0.24, IRON); P.drum(s, 2.6, -l / 2.0, 0.6, 0.5, 0.6, WARM); P.cone(s, 3.1, -l / 2.0, 0.9, 0.3, 0.9, IRON); }
        }
        // Every other piece carries the posts of the tracks that run beside it.
        if i % 2.0 == 1.0 || n < 3.0 { for &(side, up) in rails { P.cube(side / 2.0, -0.62, 0.0, side.abs() + 0.56, 0.3, 0.6, under); P.cube(side, -0.62, 0.0, 0.42, up - 0.02, 0.42, STEEL); P.cube(side, up - 1.2, 0.0, 1.1, 0.34, 0.6, STEEL); } }
    });
    for (end, other) in [(p, q), (q, p)] { let E = pen(lists, end[0], end[1], end[2], (other[0] - end[0]).atan2(other[2] - end[2]), k); E.keel(0.0, -0.7, 0.5, 2.3, 2.4, 3.6, tone(under, 1.25)); E.cube(0.0, -0.06, -0.38, 3.1, 0.12, 0.7, flow); }
}
/// The track of one service: a beam with a strip in the line's colour on top, where the train stands.
fn rails(lists: &Lists, k: f64, s: Service) {
    let line = glow(s.color(), 0.85); let beam = blend(paint(s.color()), DARK, 0.62); let joint = blend(beam, STEEL, 0.55); let up = rail_up(s);
    // How far the beam lies under its strip, and the two tops of the round piece where a track turns:
    // chosen so that no two colours meet at one height where a sloping track ends on a level one.
    let (sunk, beam_top, line_top) = if up > 5.0 { (0.1, -0.09, 0.0) } else { (0.145, -0.131, 0.015) };
    let lay = |a: V3, b: V3| pieces(lists, k, a, b, |P, l, i, n| {
        P.cube(0.0, -0.72, 0.0, 0.8, 0.72 - sunk, l + 0.02, beam); P.cube(0.0, -sunk - 0.02, 0.0, 0.46, sunk + 0.02, l + 0.02, line);
        let step = (a[1] - b[1]) / n; // where the track falls or climbs, a collar holds two pieces together
        if i > 0.0 && step.abs() > 0.03 { P.cube(0.0, 0f64.min(step) - 0.84, -l / 2.0, 1.0, step.abs() + 0.9, 0.5, joint); }
    });
    let node = |p: V3| { let N = pen(lists, p[0], p[1], p[2], 0.2, k); N.drum(0.0, -0.74, 0.0, 1.06, 0.74 + beam_top, 1.06, beam); N.drum(0.0, -0.14, 0.0, 0.62, 0.14 + line_top, 0.62, line); };
    let post = |id: &str, q: f64| {
        // Not on a bridge, and not in the lift of the other line's station.
        let apart = |o: f64| { let d = (o - q).abs() % 4.0; d.min(4.0 - d) * half(id) * 2.0 };
        if landings(id).into_iter().any(|l| apart(l) < 2.2) || stops().iter().any(|o| o.service != s && o.id == id && apart(o.stop) < 1.4) { return; }
        let E = edge_pen(lists, k, id, q); let (at, w, foot) = if up > 5.0 { (-1.15, 0.52, 0.97) } else { (-0.72, 0.42, 0.9) };
        E.cube(0.0, 0.0, at, w, up - 0.72, w, STEEL); E.cube(0.0, 0.0, at, foot, 0.34, foot, IRON); E.cube(0.0, up - 1.02, (1.5 + at) / 2.0, w - 0.1, 0.34, 1.5 - at + 0.5, STEEL);
    };
    let all = s.stops();
    for (i, id) in all.iter().enumerate() {
        let Some(here) = stop_of(s, id) else { continue };
        let run = rim_run(id, here.gate[0].1, here.gate.get(1).map_or(here.end.unwrap_or(here.stop), |g| g.1));
        let points: Vec<V3> = run.iter().map(|q| rail_point(s, id, *q)).collect();
        for (j, p) in points.iter().enumerate() { node(*p); if j > 0 { lay(points[j - 1], *p); } }
        if s.is_loop() || i < all.len() - 1 { let next = all[(i + 1) % all.len()]; if let Some(there) = stop_of(s, next) { lay(rail_point(s, id, here.gate(next)), rail_point(s, next, there.gate(id))); } }
        // Posts inside the kerb hold the piece that goes round the island.
        for (j, q) in run.iter().enumerate() {
            if j > 0 && (q - run[j - 1]).abs() > 0.12 { let mid = (q + run[j - 1]) / 2.0; post(id, if mid == here.stop { *q } else { mid }); }
            if (q - here.stop).abs() > 0.3 { post(id, *q); }
        }
        station(edge_pen(lists, k, id, here.stop), line, up, [1.0, 2.0].contains(&here.stop.floor().rem_euclid(4.0)));
        if here.end.is_some() { let (a, b) = (points[points.len() - 2], points[points.len() - 1]); let B = pen(lists, b[0], b[1], b[2], (b[0] - a[0]).atan2(b[2] - a[2]), k); B.cube(0.0, 0.0, 0.2, 1.3, 1.0, 0.5, STEEL); B.cube(0.0, 0.3, -0.1, 0.9, 0.34, 0.14, RED); }
    }
}
/// A pen on the edge of an island at q, with v pointing straight out over the side.
fn edge_pen<'a>(lists: &'a Lists, k: f64, id: &str, q: f64) -> Pen<'a> {
    let [x, z] = rim(id, q, 0.0);
    pen(lists, x, isle(id).y, z, [3.0, 1.0, -1.0, -3.0][q.floor().rem_euclid(4.0) as usize] * PI / 4.0, k)
}
/// The south lift: a gantry on each island and a cable between them. The cabin is drawn by `build_live`.
fn lift(lists: &Lists, k: f64) {
    let stops = Service::Lift.stops(); let ends = lift_ends(stops[0], stops[1]); let line = glow(Service::Lift.color(), 0.85); let (dx, dz) = (ends[1][0] - ends[0][0], ends[1][2] - ends[0][2]); let yaw = dx.atan2(dz); let l = hypot(&[dx, dz]);
    let floor = paint(0x8f86c4); let roof = paint(0xd8d0fa); let glass = glow(0x7fb8ea, 0.5);
    for (i, e) in ends.iter().enumerate() {
        let y = isle(stops[i]).y; let up = e[1] - y; let G = pen(lists, e[0], y, e[2], yaw + if i > 0 { PI } else { 0.0 }, k);
        for s in [-1.75, 1.75] { G.cube(s, 0.0, 0.0, 0.9, 0.4, 0.9, IRON); G.cube(s, 0.4, 0.0, 0.5, up + HANG - 0.2, 0.5, STEEL); G.cube(s, up * 0.5, 0.0, 0.62, 0.3, 0.62, line); G.cube(s, up + 1.3, 0.0, 0.62, 0.3, 0.62, line); }
        G.cube(0.0, up + HANG + 0.2, 0.0, 4.4, 0.6, 0.9, STEEL); G.cube(0.0, up + HANG + 0.34, 0.0, 4.5, 0.2, 1.0, line); G.cube(0.0, up + HANG + 0.8, 0.0, 0.44, 0.4, 0.44, RED);
        G.drum(0.0, up + HANG - 0.2, 0.0, 1.1, 0.4, 1.1, IRON);
        // Its landing, with a stair tower of glass behind.
        G.cube(0.0, up - 0.5, -0.35, 2.9, 0.42, 2.7, floor); G.cube(0.0, up - 0.36, -0.35, 3.0, 0.14, 2.8, line); G.cube(0.0, 0.0, -0.5, 1.3, up - 0.5, 1.3, glass); for n in upto(1.0, up / 1.5) { G.cube(0.0, n * 1.5, -0.5, 1.44, 0.16, 1.44, roof); }
        for s in [-1.36, 1.36] { G.cube(s, up - 0.08, -0.5, 0.12, 1.1, 2.2, STEEL); } G.cube(0.0, up - 0.08, -1.62, 2.7, 1.1, 0.12, STEEL);
    }
    let C = pen(lists, (ends[0][0] + ends[1][0]) / 2.0, ends[0][1] + HANG, (ends[0][2] + ends[1][2]) / 2.0, yaw, k);
    for s in [-0.5, 0.5] { C.cube(s, -0.06, 0.0, 0.13, 0.13, l, IRON); }
}
/// A stop on the side towards the front has only a small shelter, so it does not hide its island.
fn station(E: Pen, line: Mat, up: f64, front: bool) {
    let floor = paint(0x8f86c4); let roof = paint(0xd8d0fa); let glass = glow(0x7fb8ea, 0.5); let high = up > 5.0; let w = if high { 7.4 } else { 8.2 }; let c = if high { 3.1 } else { 3.5 }; let top = up + 0.25;
    E.cube(0.0, top - 0.42, -0.55, w, 0.42, 2.34, floor); E.cube(0.0, top, 0.5, w, 0.06, 0.2, line); E.cube(0.0, top - 0.3, -0.55, w + 0.16, 0.16, 2.5, line);
    for s in [-1.0, 1.0] { E.cube(s * c, 0.0, -1.02, 0.5, top - 0.42, 0.5, STEEL); E.cube(s * c, 0.0, -1.02, 0.96, 0.34, 0.96, IRON); if !front { E.cube(s * (c - 0.5), top, -1.3, 0.22, 2.5, 0.22, STEEL); } }
    E.cube(0.0, top + 1.0, -1.44, w - 0.3, 0.14, 0.12, roof);
    let tall = top + (if front { 1.7 } else { 2.3 });
    E.cube(0.0, 0.0, -1.02, 1.2, tall, 1.14, glass); for a in [-1.0, 1.0] { for b in [-1.0, 1.0] { E.cube(a * 0.6, 0.0, -1.02 + b * 0.585, 0.16, tall + 0.04, 0.16, roof); } } // the lift up to the platform
    if front { E.cube(0.0, tall, -0.75, 2.6, 0.16, 1.9, line); E.gable(0.0, tall + 0.16, -0.75, 2.5, 0.4, 1.9, roof); return; }
    E.gable(0.0, top + 2.5, -0.55, w - 0.4, 0.55, 2.7, roof); E.cube(0.0, top + 2.4, -0.55, w - 0.3, 0.14, 2.5, line); E.cube(c - 1.3, top + 1.55, 0.3, 1.5, 0.6, 0.18, line); E.cube(c - 1.3, top + 1.66, 0.4, 1.2, 0.38, 0.12, DARK);
}

/// A ring of light round the edge of the chosen island.
fn ring(lists: &Lists, k: f64, id: &str) {
    let s = isle(id); let S = half(id);
    for i in upto(0.0, 4.0) {
        let E = pen(lists, s.x, s.y, s.z, TURN + i * Q, k);
        E.cube(0.0, -1.36, S + 0.5, S * 2.0 + 1.5, 0.36, 0.5, CHOSEN); E.cube(0.0, 0.0, S - 0.66, S * 2.0 - 1.6, 0.1, 0.22, CHOSEN);
        E.cube(S + 0.5, -1.5, S + 0.5, 0.9, 0.7, 0.9, CHOSEN); E.cube(S + 0.5, -0.8, S + 0.5, 0.26, 3.0, 0.26, tone(CHOSEN, 0.8));
    }
}

fn beacon(lists: &Lists, k: f64, id: &str, beat: f64) {
    let s = isle(id); let S = half(id); let B = pen(lists, s.x, s.y, s.z, TURN, k * lerp(0.6, 1.25, beat)).at(-S + 1.15, 0.0, S - 1.15); let w = lerp(1.2, 1.5, beat);
    B.drum(0.0, 0.0, 0.0, 1.4, 0.4, 1.4, IRON); B.cube(0.0, 0.4, 0.0, 0.3, 5.4, 0.3, IRON); B.cube(0.0, 2.6, 0.0, 0.42, 0.4, 0.42, ALERT); B.cube(0.0, 4.0, 0.0, 0.42, 0.4, 0.42, ALERT);
    B.spike(0.0, 6.9, 0.0, w, w * 0.9, ALERT); B.cone(0.0, 6.9, 0.0, w, w * 0.9, w, ALERT);
}

/// The cube over the Nexus: a block of light held by a white frame.
fn cube(lists: &Lists, k: f64, time: f64) {
    let s = isle("nexus"); let u = -1.2; let v = -1.2; let h = 12.6; let size = 2.9; let C = pen(lists, s.x, s.y, s.z, TURN, k).at_t(u, h + (time * 0.7).sin() * 0.22, v, 0.5 + time * 0.3); let e = size / 2.0;
    C.cube(0.0, 0.0, 0.0, size, size, size, glow(0x7ff0ff, 0.9));
    for (a, b) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] { C.cube(a * e, -0.1, b * e, 0.36, size + 0.2, 0.36, WHITE); }
    for y in [-0.14, size - 0.2] { for t in [-1.0, 1.0] { C.cube(0.0, y, t * e, size - 0.3, 0.34, 0.34, WHITE); C.cube(t * e, y, 0.0, 0.34, 0.34, size - 0.3, WHITE); } }
}

fn gate(lists: &Lists, k: f64, g: &Gate) {
    let [x, y, z] = gate_spot(g); let from = isle(g.from); let P = pen(lists, x, y, z, TURN, k); let W = GATE_R / SQRT_2; let rand = random(&format!("gate {}", g.side)); let top = paint(0x2d2552); let mark = glow(0xb6a8f0, 0.62); let frame = paint(0x6f659f); let dark = paint(0x463c74);
    P.cube(0.0, -0.4, 0.0, W * 2.0, 0.4, W * 2.0, top); P.cube_t(0.0, -1.3, 0.0, W * 1.76, 0.96, W * 1.76, dark, 0.03); P.drum_t(0.0, -2.9, 0.0, W * 1.5, 1.8, W * 1.5, tone(dark, 0.8), 0.5); P.drum_t(0.0, -4.8, 0.0, W * 1.05, 2.1, W * 1.05, tone(dark, 0.66), 1.0); P.spike(0.0, -4.6, 0.0, W * 0.9, 5.4, tone(dark, 0.56));
    for _ in 0..3 { let t = rand.of(0.0, 6.28); P.spike_t(t.cos() * W * 0.55, -2.6, t.sin() * W * 0.55, 1.8, rand.of(2.4, 3.8), tone(dark, 0.7), t); }
    for i in upto(0.0, 4.0) { let E = P.at_t(0.0, 0.0, 0.0, i * Q); for t in [-0.62, 0.0, 0.62] { E.cube(t * W, 0.0, W - 0.4, W * 0.36, 0.09, 0.22, mark); } E.cube(W - 0.4, 0.0, W - 0.4, 0.3, 1.2, 0.3, frame); E.cube(W - 0.4, 1.2, W - 0.4, 0.4, 0.26, 0.4, mark); }
    let A = P.at_t(-0.9, 0.0, -0.9, FRONT); for t in [-1.0, 1.0] { A.cube(t * 2.1, 0.0, 0.0, 1.1, 0.4, 1.1, dark); A.cube(t * 2.1, 0.4, 0.0, 0.7, 4.2, 0.7, frame); } A.cube(0.0, 4.6, 0.0, 5.4, 0.7, 0.9, frame); A.gable(0.0, 5.3, 0.0, 5.4, 0.7, 0.9, dark); A.cube(0.0, 0.4, 0.0, 3.5, 4.2, 0.16, paint(0x1b1538)); A.cube(0.0, 0.0, 0.0, 3.5, 0.3, 1.3, dark);
    let dx = x - from.x; let dz = z - from.z; let l = dx.abs() + dz.abs(); let t0 = from.r / l + 0.02; let t1 = 1.0 - GATE_R / l - 0.02; let n = 1.0f64.max(round((t1 - t0) * hypot(&[dx, dz]) / 1.9));
    for i in upto(0.0, n + 1.0) { let t = lerp(t0, t1, if n != 0.0 { (i + 0.5) / (n + 1.0) } else { 0.5 }); pen(lists, from.x + dx * t, lerp(from.y, y, t) - 0.1, from.z + dz * t, dx.atan2(dz), k).cube(0.0, 0.0, 0.0, 0.34, 0.14, 0.9, mark); }
}

/// A door to a hidden room: a small floating step with a lit doorway, and dashes from its district.
fn hidden_door(lists: &Lists, k: f64, door: &Door) {
    let [x, y, z] = door_spot(door); let from = isle(door.within); let P = pen(lists, x, y, z, TURN, k); let m = glow(door.color, 1.0); let stone = paint(0x4b4378); let dark = paint(0x2c2650);
    P.cube(0.0, -0.4, 0.0, 5.0, 0.4, 5.0, stone); P.drum_t(0.0, -1.7, 0.0, 4.2, 1.3, 4.2, dark, 0.4); P.spike(0.0, -1.6, 0.0, 3.2, 3.8, tone(dark, 0.8));
    let D = P.at_t(-0.3, 0.0, -0.3, FRONT);
    for u in [-1.05, 1.05] { D.cube(u, 0.0, 0.0, 0.36, 3.6, 0.5, tone(paint(door.color), 0.7)); }
    D.cube(0.0, 3.6, 0.0, 2.5, 0.36, 0.6, tone(paint(door.color), 0.7)); D.cube(0.0, 0.1, 0.0, 1.7, 3.5, 0.14, m); D.cube(0.0, 0.0, 0.9, 1.7, 0.12, 1.2, stone); D.cube(0.5, 1.6, 0.12, 0.16, 0.16, 0.12, dark);
    let dx = x - from.x; let dz = z - from.z; let t0 = from.r / (dx.abs() + dz.abs()) + 0.03; let n = 6.0;
    for i in upto(0.0, n) { let t = lerp(t0, 0.86, (i + 0.5) / n); if t < 0.9 && t0 < 0.86 { pen(lists, from.x + dx * t, lerp(from.y, y, t) - 0.1, from.z + dz * t, dx.atan2(dz), k).cube(0.0, 0.0, 0.0, 0.24, 0.12, 0.6, m); } }
}

fn service_deck(lists: &Lists, k: f64, a: &str, b: &str) {
    let [p, q] = bridge_ends(a, b); let dx = q[0] - p[0]; let dz = q[2] - p[2]; let l = hypot(&[dx, dz]); let n = 1.0f64.max(round(l / (PANEL * 2.0))); let yaw = dx.atan2(dz);
    for i in upto(0.0, n) {
        let t = (i + 0.5) / n; let long = l / n; let P = pen(lists, lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t), yaw, k);
        P.cube(-0.62, -2.3, 0.0, 0.52, 0.52, long + 0.02, PIPE); P.cube(0.62, -2.16, 0.0, 0.24, 0.24, long * 0.9, CONDUIT);
        P.cube(0.0, -1.86, -long / 2.0, 1.7, 0.2, 0.22, HANGER);
        for u in [-0.62, 0.62] { P.cube(u, -1.9, -long / 2.0, 0.12, 1.2, 0.12, HANGER); }
        if i == (n / 2.0).floor() { P.cube(0.0, -2.77, 0.0, 2.3, 0.9, 1.5, HANGER); P.cube(0.0, -2.5, 0.78, 1.2, 0.34, 0.06, CONDUIT); }
    }
}

/// The service deck under a walkway is scenery, like the flat map's: it says nothing about the work.
const PIPE: Mat = paint(0x3f8f86);
const CONDUIT: Mat = glow(0x5ce0c6, 0.55);
const HANGER: Mat = paint(0x5b5488);

// --- The whole map
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase { Night, Dawn, Day, Dusk }
impl Phase { /** Any word the original does not know is night. */ pub fn from_id(id: &str) -> Self { match id { "dawn" => Self::Dawn, "day" => Self::Day, "dusk" => Self::Dusk, _ => Self::Night } } }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Effects { Full, Balanced, Low }
/// The system layers that are drawn. As on the flat map, the service deck starts switched off.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Layers { pub concourse: bool, pub transit: bool, pub service: bool, pub hidden: bool }
impl Default for Layers { fn default() -> Self { Self { concourse: true, transit: true, service: false, hidden: true } } }

/// Clouds in the phase's colours: deep, low, mid, high, warm. They are kept below those of the islands,
/// so the islands stand out against them.
fn seas(phase: Phase) -> [Mat; 5] {
    match phase { Phase::Night => [0x2a1d55, 0x33255f, 0x3e2d6d, 0x4d3a80, 0x5b3f84], Phase::Dawn => [0x8f7cb8, 0xa48cc2, 0xbd9fcb, 0xd9b2cb, 0xefc4bd], Phase::Day => [0xa094d2, 0xaea3dc, 0xbcb1e6, 0xcfc5f0, 0xdcc8ec], Phase::Dusk => [0x4b50a2, 0x565ab0, 0x6864ba, 0x8074c2, 0xa586c2] }.map(paint)
}
fn sea(lists: &Lists, k: f64, phase: Phase, effects: Effects) {
    let [deep, low, mid, high, warm] = seas(phase); let rand = random("sea"); let P = pen(lists, 0.0, SEA, 0.0, 0.0, k);
    let STEP = match effects { Effects::Full => 68.0, Effects::Balanced => 82.0, Effects::Low => 104.0 }; let REACH = 380.0; let WIND = -0.3; let far = |r: f64| 1.0 + 1.1 * (r / REACH * (r / REACH));
    P.cube(0.0, -9.0, 0.0, 9000.0, 3.0, 9000.0, deep);
    // Banks of cloud drawn out by the wind, cut like paper: flat sheets in three heights. One height has
    // one colour, so sheets that overlap grow together. Some banks catch the light and lie a little higher.
    // Towards the horizon they grow and lie farther apart, so they reach the haze before they end; there
    // each is three sheets and not five, for nobody can tell.
    for (row, z) in steps(-REACH, REACH + 1e-9, STEP * 0.8).enumerate() { for x in steps(-REACH + (row % 2) as f64 * STEP / 2.0, REACH + 1e-9, STEP) {
        let r = hypot(&[x, z]);
        if r > REACH { continue; }
        let f = far(r); let w = f * STEP * rand.of(0.6, 1.05); let B = P.at_t(f * (x + rand.of(-0.35, 0.35) * STEP), -6.0, f * (z + rand.of(-0.35, 0.35) * STEP), WIND + rand.of(-0.12, 0.12)); let s = if rand.of(0.0, 1.0) < 0.5 { -1.0 } else { 1.0 }; let (top, m) = if rand.of(0.0, 1.0) < 0.25 { (3.0, warm) } else { (2.7, high) };
        B.drum(0.0, 0.0, 0.0, w * 2.1, 0.9, w * 0.62, low);
        B.drum(s * w * 0.36, 0.0, w * 0.1, w * 1.2, 1.8, w * 0.44, mid);
        if r < 290.0 { B.drum(-s * w * 0.34, 0.0, -w * 0.07, w * 1.3, 1.8, w * 0.32, mid); B.drum(s * w * 0.04, 0.0, w * 0.01, w * 0.66, top, w * 0.15, m); }
        B.drum(s * w * 0.3, 0.0, w * 0.11, w * 0.74, top, w * 0.22, m);
    } }
    // Rocks too small to carry anything, drifting between the islands.
    let drift = if effects == Effects::Low { 5 } else { 11 }; let stone = paint(0x6a5a94); let ways: Vec<[V3; 2]> = bridges().iter().map(|(a, b)| bridge_ends(a, b)).collect();
    let mut i = 0;
    for _ in 0..200 {
        if i >= drift { break; }
        let x = rand.of(-88.0, 88.0); let z = rand.of(-105.0, 118.0);
        if DISTRICTS.iter().map(|d| isle(d.id)).any(|s| hypot(&[s.x - x, s.z - z]) < s.r + 7.0) { continue; }
        if ways.iter().any(|[p, q]| { let (dx, dz) = (q[0] - p[0], q[2] - p[2]); let t = (((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz)).clamp(0.0, 1.0); hypot(&[x - lerp(p[0], q[0], t), z - lerp(p[2], q[2], t)]) < 9.0 }) { continue; }
        let w = rand.of(2.2, 5.0); let R = pen(lists, x, rand.of(-12.0, -4.0), z, rand.of(0.0, 6.0), k);
        R.drum(0.0, -w * 0.24, 0.0, w, w * 0.24, w, tone(stone, 1.12)); R.drum_t(0.0, -w * 0.6, 0.0, w * 0.74, w * 0.4, w * 0.74, tone(stone, 0.86), 0.5); R.spike(0.0, -w * 0.56, 0.0, w * 0.7, w * 0.9, tone(stone, 0.7)); R.drum_t(0.0, 0.0, 0.0, w * 0.8, 0.12, w * 0.8, LEAF_DARK, 0.3);
        if i % 2 == 1 { fir(R, w * 0.1, 0.0, w * 0.8, LEAF_DARK, 0.0); } else { bush(R, 0.0, 0.1, w * 0.4, LEAF, 0.0); }
        i += 1;
    }
}
fn finish(lists: Lists, names: Vec<([f32; 3], String, u32)>) -> Solids { Solids { mesh: lists.0.into_inner(), names } }
/// The scenery. It changes only with the clock's phase, the effects and the layers, so keep the result.
pub fn build_map(phase: Phase, effects: Effects, on: Layers) -> Solids {
    // The renderer brightens lights at night.
    let k = match phase { Phase::Night => 0.6, Phase::Dusk => 0.66, Phase::Dawn => 0.8, Phase::Day => 0.86 };
    let lists = Lists::default();
    sea(&lists, k, phase, effects);
    for d in &DISTRICTS {
        let s = isle(d.id);
        let mut P = pen(&lists, s.x, s.y, s.z, TURN, k);
        let base = island(P, d, random(d.id), effects != Effects::Low);
        P.floor = Some(base.ground); // what a lamp shines on; a landmark with a lawn or a carpet says so
        landmark(d.id, P, &base);
    }
    if on.concourse { for (a, b) in bridges() {
        let beside: Vec<(f64, f64)> = if on.transit { [Service::Violet, Service::Glass].into_iter().filter(|s| track_of(*s, a, b).is_some()).map(|s| (-side_of(a, b), rail_up(s))).collect() } else { vec![] };
        bridge(&lists, k, a, b, &beside);
    } }
    if on.service { for (a, b) in bridges() { service_deck(&lists, k, a, b); } }
    if on.transit { for s in SERVICES { if s == Service::Lift { lift(&lists, k); } else { rails(&lists, k, s); } } }
    if on.hidden { for d in &HIDDEN_DOORS { hidden_door(&lists, k, d); } }
    for g in &GATES { gate(&lists, k, g); }
    finish(lists, vec![])
}

// --- What moves or changes
/// The crew stands in two rows behind the south corner of its island, like pieces on a board.
const PLACES: [(f64, f64); PAWN_MAX] = [(4.6, 0.0), (4.6, -2.3), (4.6, 2.3), (6.9, 0.0), (6.9, -2.3), (6.9, 2.3)];
const CHOSEN: Mat = glow(0xffe7a8, 1.0);
const ALERT: Mat = glow(0xffc04d, 1.0);
/// Someone on the map: `status` is what the app recorded, `district` where `data::district_of` puts them.
#[derive(Clone, Debug, Default)]
pub struct Person { pub id: String, pub district: String, pub color: Option<String>, pub status: String }
/// A standing figure at the default pose of src/ui/city/figure.mjs: seven boxes.
fn stand(lists: &Lists, [x, y, z]: V3, top: V3, s: f64) {
    let (bottom, skin, hair) = (rgb(0x2c2750), rgb(0xf2c9a0), rgb(0x3b2a44));
    // The original's own sums, of a figure that is not turned: x + ox * 1 + oz * 0, z + ox * 0 - oz * 1.
    let part = |ox: f64, oy: f64, size: V3, c: V3| lists.0.borrow_mut()[Mesh::Box as usize].push([x + ox, y + oy, z, size[0], size[1], size[2], c[0], c[1], c[2], 0.0, 0.0, 0.0, 0.0, 0.0].map(|n| n as f32));
    for o in [-0.14, 0.14] { part(o * s, 0.0, [0.2 * s, 0.8 * s, 0.22 * s], bottom); }
    part(0.0, 0.8 * s, [0.52 * s, 0.62 * s, 0.28 * s], top);
    for o in [-0.34, 0.34] { part(o * s, 0.82 * s, [0.14 * s, 0.58 * s, 0.16 * s], top); }
    part(0.0, 1.44 * s, [0.3 * s, 0.3 * s, 0.3 * s], skin); part(0.0, 1.74 * s, [0.32 * s, 0.08 * s, 0.32 * s], hair);
}
fn pawn(lists: &Lists, k: f64, person: &Person, s: Spot, S: f64, i: usize, picked: bool) -> V3 {
    let (back, aside) = PLACES[i]; let c = FRAC_1_SQRT_2; let P = pen(lists, s.x, s.y, s.z, TURN, k); let u = S - (back - aside) * c; let v = S - (back + aside) * c;
    let at = [s.x + (u - v) * c, s.y + 0.34, s.z + (u + v) * c]; let top = rgb(person.color.as_deref().and_then(hex_color).unwrap_or(0x8f86c9)); let base = paint(0x3a3168);
    P.drum(u, 0.0, v, 1.5, 0.34, 1.5, if picked { CHOSEN } else { Mat { rgb: [0, 1, 2].map(|j| base.rgb[j] * 0.6 + top[j] * 0.3), ..base } });
    stand(lists, at, top, 1.7);
    // Someone at work, stuck, in review or waiting has the flat map's mark over the head; someone idle has
    // none. The marks are pale on the flat map; a light that pale is only white here, so it is made deeper.
    let mark = pawn_badge(&person.status);
    if let Some(ink) = mark { let m = glow(ink, 1.0); P.cube(u, 3.9, v, 0.85, 0.85, 0.85, Mat { rgb: m.rgb.map(|c| 0.72 * c.powf(2.6)), ..m }); }
    if picked { P.drum(u, 0.0, v, 2.3, 0.28, 2.3, tone(CHOSEN, 0.6)); P.spike(u, if mark.is_some() { 6.1 } else { 5.0 }, v, 0.9, 1.1, CHOSEN); }
    at
}
/// A ride the state holds: between two neighbouring stops, `p` of the way (0 to 1). `ahead` is the
/// district whose colour the windows take; `to` when none.
#[derive(Clone, Debug)]
pub struct OnTrack { pub service: Service, pub from: String, pub to: String, pub ahead: Option<String>, pub p: f64 }
const COUPLED: f64 = 3.9; // from the middle of one car to the middle of the next
/// The train of the ride: three cars on the rail, or the cabin under its cable.
fn train(lists: &Lists, k: f64, ride: &OnTrack) {
    let Some(way) = track_of(ride.service, &ride.from, &ride.to) else { return };
    let floor = paint(0x2b2550); let roof = paint(0xf3efff); let front = glow(0xfff3cf, 1.0); let back = glow(0xff6a6a, 0.8);
    let at = (if ride.p.is_finite() { ride.p } else { 0.0 }).clamp(0.0, 1.0) * length_of(&way); let line = paint(ride.service.color());
    let window = glow(ride.ahead.as_deref().and_then(district).or_else(|| district(&ride.to)).map_or(0, |d| d.color), 1.0);
    if ride.service == Service::Lift {
        let (p, yaw) = along(&way, at); let C = pen(lists, p[0], p[1], p[2], yaw, k);
        C.cube(0.0, 0.0, 0.0, 2.2, 0.3, 2.5, floor); C.cube(0.0, 0.3, 0.0, 2.1, 2.1, 2.4, line); C.cube(0.0, 1.05, 0.0, 2.2, 0.8, 2.1, window); C.cube(0.0, 1.05, 0.0, 1.8, 0.8, 2.5, window); C.cube(0.0, 2.4, 0.0, 2.3, 0.26, 2.6, roof); C.gable(0.0, 2.66, 0.0, 1.6, 0.4, 2.0, roof);
        C.cube(0.0, 3.0, 0.0, 0.24, HANG - 3.0, 0.24, IRON); C.cube(0.0, HANG - 0.1, 0.0, 1.4, 0.24, 0.9, floor); C.cube(0.0, 0.5, 1.22, 0.9, 0.22, 0.12, front);
        return;
    }
    for i in [-1.0, 0.0, 1.0] {
        let (p, yaw) = along(&way, at + i * COUPLED); let C = pen(lists, p[0], p[1], p[2], yaw, k);
        C.cube(0.0, 0.0, 0.0, 0.9, 0.42, 2.9, floor); C.cube(0.0, 0.36, 0.0, 1.6, 1.5, 3.5, line); C.cube(0.0, 1.0, 0.0, 1.68, 0.6, 3.1, window); C.cube(0.0, 0.52, 0.0, 1.66, 0.16, 3.54, roof); C.cube(0.0, 1.86, 0.0, 1.4, 0.24, 3.3, roof); C.cube(0.0, 2.1, 0.0, 0.7, 0.2, 1.3, floor);
        if i < 1.0 { C.cube(0.0, 0.5, COUPLED / 2.0, 1.1, 1.1, 0.8, floor); }
        if i == 1.0 { C.gable(0.0, 0.4, 1.75, 1.5, 1.2, 1.3, line); C.cube(0.0, 0.62, 2.0, 1.1, 0.24, 0.5, front); C.cube(0.0, 1.1, 1.74, 1.2, 0.5, 0.2, window); }
        if i == -1.0 { C.cube(0.0, 0.62, -1.76, 1.1, 0.22, 0.14, back); }
    }
}
/// What the case of the silver ticket, a fiction, leaves beside the southern bridge.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CaseMark { Silver, Market, Garden }
impl CaseMark { pub fn from_id(id: &str) -> Option<Self> { Some(match id { "silver" => Self::Silver, "market" => Self::Market, "garden" => Self::Garden, _ => return None }) } }
fn case_isle(lists: &Lists, k: f64, mark: CaseMark) {
    let (a, b, at) = (isle("botanical"), isle("hypernet"), crate::paint::case_at()); let yaw = (b.x - a.x).atan2(b.z - a.z); let P = pen(lists, at[0] / 4.0, (a.y + b.y) / 2.0 - 0.3, at[1] / 2.0, yaw, k); let dark = paint(0x3a3152);
    if mark == CaseMark::Silver { P.cube(0.0, -0.4, 0.0, 2.0, 0.4, 10.0, dark); P.cube(0.0, 0.0, 0.0, 1.4, 0.16, 9.6, glow(0xdfe6f5, 0.9)); P.cube(0.0, 0.1, 0.0, 0.4, 0.14, 9.2, glow(0xffffff, 1.0)); return; }
    let plot = mark == CaseMark::Garden; let T = P.at_t(0.0, 0.0, 0.0, TURN - yaw); let top = if plot { paint(0x3f9a62) } else { paint(0x544a78) };
    T.cube(0.0, -0.6, 0.0, 6.6, 0.6, 6.6, if plot { SOIL } else { dark }); T.cube(0.0, 0.0, 0.0, 6.0, 0.12, 6.0, top); T.drum_t(0.0, -2.2, 0.0, 5.4, 1.7, 5.4, tone(dark, 1.3), 0.3); T.spike(0.0, -2.1, 0.0, 4.4, 4.4, dark);
    for i in upto(0.0, 4.0) { T.at_t(0.0, 0.0, 0.0, i * Q).cube(0.0, 0.0, 3.12, 5.6, 0.14, 0.18, if plot { glow(0x9fe0b4, 1.0) } else { glow(0xff6fd8, 0.7) }); }
    if plot { tree(T, -1.5, -1.4, 3.6, LEAF, 0.0); tree(T, 1.6, -1.2, 3.0, LEAF_LIGHT, 1.0); bench(T, 0.6, 1.4, FRONT); bush(T, -1.8, 1.6, 1.1, LEAF_LIGHT, 0.0); return; }
    for (u, v, c) in [(-1.7, -0.6, 0xff6fd8), (0.4, -1.7, 0xffd27a), (1.6, 0.8, 0x7fe9ff)] { T.cube_t(u, 0.0, v, 1.7, 1.0, 1.1, WOOD, 0.1); T.cube_t(u, 1.0, v, 1.5, 0.24, 0.9, glow(c, 0.8), 0.1); T.gable_t(u, 2.1, v, 2.1, 0.6, 1.7, paint(c), 0.1); for t in [-0.85, 0.85] { T.cube_t(u + t, 0.0, v, 0.12, 2.1, 0.12, IRON, 0.1); } }
    lamp(T, -1.6, 1.9, WARM, 2.6);
}
/// What is handed to `build_live`. Every person, alert and ride in it is recorded state; `still` holds
/// the picture for whoever asked for less motion.
#[derive(Clone, Debug, Default)]
pub struct Live { pub crew: Vec<Person>, pub picked: Option<String>, pub selected: Option<String>, pub alerts: Vec<String>, pub ride: Option<OnTrack>, pub case_mark: Option<CaseMark>, pub time: f64, pub still: bool }
/// A crew member that was drawn, and where: for picking.
#[derive(Clone, Debug, PartialEq)]
pub struct Pawn { pub id: String, pub at: V3 }
pub fn build_live(state: &Live) -> (Solids, Vec<Pawn>) {
    let (lists, k, now) = (Lists::default(), 0.75, if state.still || !state.time.is_finite() { 0.0 } else { state.time });
    let (mut pawns, mut here) = (vec![], [0usize; 12]);
    for person in &state.crew {
        let Some(s) = spot(&person.district) else { continue };
        let i = &mut here[number_of(&person.district)];
        if *i >= PAWN_MAX { continue; }
        pawns.push(Pawn { id: person.id.clone(), at: pawn(&lists, k, person, s, half(&person.district), *i, state.picked.as_ref() == Some(&person.id)) });
        *i += 1;
    }
    if let Some(id) = state.selected.as_deref().filter(|id| spot(id).is_some()) { ring(&lists, k, id); }
    for (i, id) in state.alerts.iter().enumerate() { if spot(id).is_some() && !state.alerts[..i].contains(id) { beacon(&lists, k, id, if state.still { 1.0 } else { 0.5 + 0.5 * (now * 2.2).sin() }); } }
    cube(&lists, k, now);
    if let Some(ride) = &state.ride { train(&lists, k, ride); }
    if let Some(mark) = state.case_mark { case_isle(&lists, k, mark); }
    (finish(lists, vec![]), pawns)
}

// --- Light
/// A low warm sun from the front left and the violet of the sky from everywhere else. The fields are the
/// renderer's own.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sky { pub sun: V3, pub sun_color: V3, pub ambient: V3, pub fog: V3, pub zenith: V3, pub fog_density: f64, pub night: f64 }
pub fn sky_for(phase: Phase) -> Sky {
    let (sun, sun_color, ambient, fog, zenith, fog_density, night) = match phase {
        Phase::Night => ([-0.62, 0.66, 0.42], [0.5, 0.5, 0.74], [0.42, 0.38, 0.6], 0x2f2160, 0x0b0824, 0.00095, 1.0),
        Phase::Dawn => ([-0.72, 0.5, 0.4], [0.72, 0.52, 0.46], [0.5, 0.44, 0.58], 0xc79bb8, 0x5b5aa6, 0.0009, 0.3),
        Phase::Day => ([-0.55, 0.74, 0.4], [0.68, 0.62, 0.5], [0.5, 0.49, 0.62], 0xc3b3e8, 0x7b86d8, 0.0008, 0.06),
        Phase::Dusk => ([-0.8, 0.42, 0.42], [0.92, 0.54, 0.36], [0.44, 0.35, 0.5], 0x7c4a78, 0x2b1b52, 0.0009, 0.75),
    };
    let l = hypot(&sun);
    Sky { sun: sun.map(|c: f64| c / l), sun_color, ambient, fog: rgb(fog), zenith: rgb(zenith), fog_density, night }
}
