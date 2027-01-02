//! The picture of the Service Concourse of Platform 13, a proposed place that is not canon. Ported shape
//! for shape from concourse.gd and concourse_art.gd: each piece of the kit is drawn the same way wherever
//! data/concourse.json puts it, from the back to the front, and only the walker moves.
//! Here x and y are metres on the walking grid and z is metres up.
use crate::rail_art::{c, cut, hex, v, Art, Brush, Words, C, R, V};
use liminal_base::Value;
use liminal_worlds::concourse::{area, Cell, Concourse};
use std::f32::consts::TAU;

/// Heights are drawn low, as in a cutaway model, so that no wall hides the floor behind it.
const RISE: f32 = 0.85;
/// A box on the floor: left, top, right and bottom.
type Area = [f32; 4];
struct Site { b: Brush, at: V, s: f32, ceramic: C, concrete: C, steel: C, tube: C, tactile: C, shadow: C }
fn level(a: V, b: V) -> bool { (a.y - b.y).abs() < 1e-4 }
fn fan(middle: V, reach: V) -> impl Iterator<Item = [V; 3]> { (0..20).map(move |i| [middle, middle + V::angled(TAU * i as f32 / 20.0) * reach, middle + V::angled(TAU * (i + 1) as f32 / 20.0) * reach]) }

impl Site {
    fn p(&self, x: f32, y: f32, z: f32) -> V { self.at + v((x - y) * self.s * 0.5, (x + y) * self.s * 0.25 - z * RISE * self.s * 0.25) }
    /// A place on the wall from a to b: metres along it and metres up.
    fn on(&self, a: V, b: V, along: f32, z: f32) -> V { let q = a + (b - a).normalized() * along; self.p(q.x, q.y, z) }
    fn quad(&mut self, points: [V; 4], color: C) { self.b.draw_colored_polygon(points, color); }
    fn shade(&mut self, points: [V; 4], high: C, low: C) { self.b.draw_polygon(points, [high, high, low, low]); }
    fn ground(&mut self, x: [f32; 2], y: [f32; 2], z: f32, color: C) { let q = [self.p(x[0], y[0], z), self.p(x[1], y[0], z), self.p(x[1], y[1], z), self.p(x[0], y[1], z)]; self.quad(q, color); }
    fn face(&mut self, a: V, b: V, along: [f32; 2], up: [f32; 2], color: C) { let q = [self.on(a, b, along[0], up[1]), self.on(a, b, along[1], up[1]), self.on(a, b, along[1], up[0]), self.on(a, b, along[0], up[0])]; self.quad(q, color); }
    fn line(&mut self, a: V, b: V, color: C) { self.b.draw_line(a, b, color, 1.0); }
    fn beam(&mut self, a: V, b: V, color: C, width: f32) { self.b.draw_line(a, b, color, (self.s * width).max(1.0)); }
    fn oval(&mut self, at: V, r: f32, color: C) { self.b.draw_colored_polygon((0..16).map(|i| { let t = TAU * i as f32 / 16.0; at + v(t.cos(), t.sin() * 0.5) * r }).collect::<Vec<_>>(), color); }
    fn block(&mut self, [x0, y0, x1, y1]: Area, [z0, z1]: [f32; 2], color: C) {
        let near = [self.p(x0, y1, z1), self.p(x1, y1, z1), self.p(x1, y1, z0), self.p(x0, y1, z0)];
        let side = [self.p(x1, y1, z1), self.p(x1, y0, z1), self.p(x1, y0, z0), self.p(x1, y1, z0)];
        self.quad(near, color.darkened(0.28));
        self.quad(side, color.darkened(0.5));
        self.ground([x0, x1], [y0, y1], z1, color);
        let rim = [self.p(x0, y1, z1), self.p(x1, y1, z1), self.p(x1, y0, z1)];
        self.b.draw_polyline(rim, color.lightened(0.3), 1.0);
    }
    /// The track bed below the platform's edge. It runs on into the dark at both ends.
    fn track(&mut self, [x0, y0, x1, y1]: Area) {
        let low = -1.1;
        let ground = self.concrete.darkened(0.62);
        for [from, to, left, right] in [[x0 - 1.4, x0, 0.0, 1.0], [x0, x1, 1.0, 1.0], [x1, x1 + 1.8, 1.0, 0.0]] {
            let (l, r) = (ground.a(left), ground.a(right));
            let bed = [self.p(from, y0, low), self.p(to, y0, low), self.p(to, y1 - 0.5, low), self.p(from, y1 - 0.5, low)];
            self.b.draw_polygon(bed, [l, r, r, l]);
            let edge = [self.p(from, y1 - 0.5, low), self.p(to, y1 - 0.5, low), self.p(to, y1, low), self.p(from, y1, low)];
            self.b.draw_polygon(edge, [l, r, ground.a(0.0), ground.a(0.0)]);
        }
        let drop = [self.p(x0, y0, 0.0), self.p(x1, y0, 0.0), self.p(x1, y0, low), self.p(x0, y0, low)];
        self.shade(drop, self.concrete.darkened(0.45), self.shadow.darkened(0.3));
        for i in 0..150 {
            let (x, y) = (x0 + (i as f32 * 0.618034).fract() * (x1 - x0), y0 + 0.15 + (i as f32 * 0.7548).fract() * (y1 - y0 - 0.7));
            self.oval(self.p(x, y, low), self.s * 0.035, self.concrete.darkened(if i % 3 != 0 { 0.5 } else { 0.38 }));
        }
        for i in 0..((x1 - x0) / 0.8) as i32 { let x = x0 + 0.25 + i as f32 * 0.8; self.ground([x, x + 0.28], [y0 + 0.55, y0 + 2.45], low, self.concrete.darkened(0.74)); }
        for y in [y0 + 0.9, y0 + 2.1] {
            self.beam(self.p(x0 - 0.4, y, low), self.p(x1 + 0.5, y, low), self.shadow.darkened(0.4), 0.075);
            self.beam(self.p(x0 - 0.4, y, low + 0.12), self.p(x1 + 0.5, y, low + 0.12), self.steel.lightened(0.28), 0.04);
        }
    }
    /// The thickness of a floor below its two near edges.
    fn slab(&mut self, [x0, y0, x1, y1]: Area, deep: f32) {
        let near = [self.p(x0, y1, 0.0), self.p(x1, y1, 0.0), self.p(x1, y1, -deep), self.p(x0, y1, -deep)];
        let side = [self.p(x1, y1, 0.0), self.p(x1, y0, 0.0), self.p(x1, y0, -deep), self.p(x1, y1, -deep)];
        self.quad(near, self.concrete.darkened(0.55));
        self.quad(side, self.concrete.darkened(0.68));
    }
    fn floor_cell(&mut self, (x, y): Cell, base: C) {
        // Some slabs are older than others, always the same ones.
        let color = if ((x >> 1) + (y >> 1)) % 2 == 0 { base.lightened(0.06) } else { base }.darkened(0.018 * ((x * 7 + y * 13) % 5) as f32);
        let (x, y) = (x as f32, y as f32);
        self.ground([x, x + 1.0], [y, y + 1.0], 0.0, color);
        let seam = [self.p(x, y + 1.0, 0.0), self.p(x, y, 0.0), self.p(x + 1.0, y, 0.0)];
        self.b.draw_polyline(seam, base.darkened(0.16), 1.0);
    }
    /// The light of a tube inside a shape: it ends where the floor or the wall does.
    fn light(&mut self, middle: V, reach: V, within: [V; 4], strength: f32) {
        for slice in fan(middle, reach) {
            let part = cut(&slice, &within);
            if part.len() < 3 { continue; }
            let colors: Vec<C> = part.iter().map(|q| self.tube.a(strength * (1.0 - ((*q - middle) / reach).length()).clamp(0.0, 1.0))).collect();
            self.b.draw_polygon(part, colors);
        }
    }
    fn tactile_strip(&mut self, [x0, y0, x1, _]: Area) {
        self.ground([x0, x1], [y0 + 0.1, y0 + 0.78], 0.0, self.tactile);
        self.ground([x0, x1], [y0 + 0.84, y0 + 1.0], 0.0, self.ceramic.darkened(0.1));
        for i in 0..(x1 - x0) as i32 * 3 { for row in 0..2 {
            let spot = self.p(x0 + (i as f32 + 0.5) / 3.0, y0 + 0.29 + row as f32 * 0.3, 0.0);
            self.oval(spot + v(0.0, self.s * 0.008), self.s * 0.055, self.tactile.darkened(0.42));
            self.oval(spot, self.s * 0.042, self.tactile.lightened(0.22));
        } }
    }
    fn wall(&mut self, a: V, b: V, h: f32, tiled: bool) {
        let (long, flat) = ((b - a).length(), level(a, b));
        // The wall that runs down to the left is turned away from the light.
        let dim = if flat { 0.0 } else { 0.14 };
        let color = if tiled { self.ceramic.darkened(0.26) } else { self.concrete.darkened(0.24) }.darkened(dim);
        let whole = [self.on(a, b, 0.0, h), self.on(a, b, long, h), self.on(a, b, long, 0.0), self.on(a, b, 0.0, 0.0)];
        self.shade(whole, color, color.darkened(0.16));
        if tiled {
            for i in 1..(long * 2.0) as i32 { let x = i as f32 * 0.5; self.line(self.on(a, b, x, 0.0), self.on(a, b, x, h), color.darkened(0.12)); }
            for row in 1..(h / 0.6) as i32 { let z = row as f32 * 0.6; self.line(self.on(a, b, 0.0, z), self.on(a, b, long, z), color.darkened(0.12)); }
            self.face(a, b, [0.0, long], [1.2, 1.42], self.steel.darkened(dim));
            self.face(a, b, [0.0, long], [0.0, 0.2], color.darkened(0.45));
        } else {
            self.face(a, b, [0.0, long], [0.0, 1.0], self.steel.darkened(0.22 + dim));
            self.face(a, b, [0.0, long], [1.0, 1.08], self.ceramic.darkened(0.3 + dim));
            self.face(a, b, [0.0, long], [0.0, 0.14], self.shadow);
            for i in 1..(long / 2.0).ceil() as i32 { let x = i as f32 * 2.0; self.line(self.on(a, b, x, 1.08), self.on(a, b, x, h), color.darkened(0.24)); }
            for i in 0..long as i32 { for z in [1.5, 2.2] { let at = self.on(a, b, i as f32 + 0.5, z); self.b.draw_rect(R::at(at, V::splat((self.s * 0.03).max(1.0))), color.darkened(0.24)); } }
        }
        // The ceiling is cut away, so only its edge is drawn, along the top of the wall.
        let end = if flat { [self.p(b.x, b.y, h), self.p(b.x, b.y - 0.2, h), self.p(b.x, b.y - 0.2, 0.0), self.p(b.x, b.y, 0.0)] } else { [self.p(b.x - 0.2, b.y, h), self.p(b.x, b.y, h), self.p(b.x, b.y, 0.0), self.p(b.x - 0.2, b.y, 0.0)] };
        self.quad(end, color.darkened(0.45));
        let (back, corner) = if flat { (v(0.0, -0.2), 0.2) } else { (v(-0.2, 0.0), 0.0) };
        let top = [self.p(a.x + back.x - corner, a.y + back.y, h), self.p(b.x + back.x, b.y + back.y, h), self.p(b.x, b.y, h), self.p(a.x - corner, a.y, h)];
        self.quad(top, color.lightened(0.3));
    }
    /// `start` is where the wall behind it begins.
    fn fluorescent(&mut self, a: V, b: V, h: f32, start: f32) {
        let long = (b - a).length();
        let from = (start - a.x).max(-1.6);
        let wall = [self.on(a, b, from, h), self.on(a, b, long + 1.6, h), self.on(a, b, long + 1.6, 0.0), self.on(a, b, from, 0.0)];
        self.light(self.on(a, b, long / 2.0, h - 0.42), v(1.5, 0.95) * self.s, wall, 0.3);
        self.face(a, b, [-0.06, long + 0.06], [h - 0.6, h - 0.24], self.steel.darkened(0.35));
        self.face(a, b, [0.0, long], [h - 0.52, h - 0.32], self.tube.lightened(0.35));
    }
    fn fitting(&mut self, kind: &str, a: V, b: V) {
        let long = (b - a).length();
        let (ceramic, concrete, steel, tube, tactile, shadow) = (self.ceramic, self.concrete, self.steel, self.tube, self.tactile, self.shadow);
        match kind {
            "dw_doorway_01" => {
                self.face(a, b, [-0.14, long + 0.14], [0.0, 2.3], ceramic.darkened(0.2));
                self.face(a, b, [0.0, long], [0.0, 2.12], shadow.darkened(0.45));
                let beam = [self.on(a, b, long * 0.25, 1.9), self.on(a, b, long * 0.75, 1.9), self.on(a, b, long * 0.9, 0.0), self.on(a, b, long * 0.1, 0.0)];
                self.shade(beam, tube.a(0.0), tube.a(0.2));
            }
            "dw_directory_01" => {
                self.face(a, b, [-0.08, long + 0.08], [0.42, 2.12], ceramic.darkened(0.12));
                self.face(a, b, [0.0, long], [0.5, 2.04], shadow);
                // Twelve rows in two columns, as the sign lists them.
                for i in 0..12 {
                    let (x, z) = (0.12 + (i / 6) as f32 * long * 0.5, 1.86 - (i % 6) as f32 * 0.225);
                    self.face(a, b, [x, x + 0.14], [z - 0.1, z], tactile);
                    self.face(a, b, [x + 0.22, x + 0.5 + (i * 5 % 4) as f32 * 0.08], [z - 0.09, z - 0.01], tube);
                }
            }
            "dw_sign_service_01" => {
                self.face(a, b, [-0.05, long + 0.05], [0.95, 2.05], shadow);
                self.face(a, b, [0.0, long], [1.0, 2.0], tactile);
                self.face(a, b, [0.24, long - 0.55], [1.4, 1.6], shadow);
                let arrow = [self.on(a, b, long - 0.7, 1.86), self.on(a, b, long - 0.2, 1.5), self.on(a, b, long - 0.7, 1.14)];
                self.b.draw_colored_polygon(arrow, shadow);
            }
            "dw_shutter_01" => {
                self.face(a, b, [-0.12, long + 0.12], [0.0, 2.4], shadow);
                self.face(a, b, [0.0, long], [0.1, 2.4], steel);
                for i in 0..9 { let z = i as f32 * 0.25; self.face(a, b, [0.0, long], [0.16 + z, 0.23 + z], steel.darkened(0.32)); }
                self.face(a, b, [0.0, long], [0.0, 0.12], concrete);
                self.face(a, b, [-0.12, long + 0.12], [2.36, 2.72], steel.lightened(0.14));
                self.face(a, b, [long * 0.46, long * 0.54], [0.1, 0.34], tactile);
            }
            "dw_utility_box_01" => {
                self.beam(self.on(a, b, long * 0.5, 1.7), self.on(a, b, long * 0.5, 2.8), steel.lightened(0.1), 0.04);
                self.face(a, b, [0.0, long], [0.75, 1.75], shadow);
                self.face(a, b, [0.06, long - 0.06], [0.8, 1.7], steel.lightened(0.2));
                self.face(a, b, [long * 0.72, long * 0.8], [1.15, 1.4], shadow);
            }
            "dw_bench_01" => {
                // Both benches stand along the overlook's back wall, a little short of the columns.
                let (x0, x1, y, end) = (a.x + 0.3, b.x - 0.3, a.y, b.y + 0.5);
                self.ground([x0, x1], [y + 0.1, end + 0.12], 0.0, c(0).a(0.25));
                for t in [0.12, 0.82] { let x = x0 + (x1 - x0) * t; self.block([x, y + 0.1, x + 0.12, y + 0.45], [0.0, 0.4], steel.darkened(0.15)); }
                self.block([x0, y + 0.04, x1, end], [0.4, 0.52], ceramic);
                for i in 1..4 { let y = y + 0.04 + i as f32 * 0.115; self.line(self.p(x0, y, 0.52), self.p(x1, y, 0.52), ceramic.darkened(0.25)); }
            }
            "dw_railing_2m" => {
                for i in 0..=long as i32 { self.beam(self.on(a, b, i as f32, 0.0), self.on(a, b, i as f32, 1.1), steel.lightened(0.12), if i % 2 == 0 { 0.055 } else { 0.03 }); }
                for z in [0.4, 0.75] { self.beam(self.on(a, b, 0.0, z), self.on(a, b, long, z), steel.lightened(0.2), 0.03); }
                self.beam(self.on(a, b, 0.0, 1.1), self.on(a, b, long, 1.1), steel.lightened(0.42), 0.06);
            }
            _ => {}
        }
    }
    fn column(&mut self, x: f32, y: f32, h: f32) {
        // The one in the corner stands inside the room, and no shadow climbs a wall.
        let ring: Vec<V> = (0..16).map(|i| { let t = TAU * i as f32 / 16.0; self.p(x + 0.1, y + 0.3, 0.0) + v(t.cos(), t.sin() * 0.5) * self.s * 0.3 }).collect();
        let part = cut(&ring, &[self.p(0.0, y, 0.0), self.p(x + 1.0, y, 0.0), self.p(x + 1.0, y + 1.0, 0.0), self.p(0.0, y + 1.0, 0.0)]);
        if part.len() > 2 { self.b.draw_colored_polygon(part, c(0).a(0.22)); }
        self.block([(x - 0.2).max(0.0), y, x + 0.2, y + 0.3], [0.0, h], self.concrete.lightened(0.2));
        self.block([(x - 0.24).max(0.0), y, x + 0.24, y + 0.34], [0.0, 0.24], self.steel);
    }
}
fn number(x: &Value) -> f32 { x.as_f64().unwrap_or(0.0) as f32 }
fn spot(x: &Value) -> V { v(number(&x[0]), number(&x[1])) }
fn list<'a>(x: &'a Value, k: &str) -> &'a [Value] { x[k].as_array().map_or(&[], Vec::as_slice) }
fn floor(x: &Value) -> Area { let [l, t, w, h] = area(x).map(|n| n as f32); [l, t, l + w, t + h] }

/// What a drawing answers beside its shapes: the words on it, and where the signs and the floor are.
pub struct Drawn { pub brush: Brush, pub words: Vec<Words>, pub tags: Vec<(String, R)>, pub origin: V, pub sx: f32 }
/// The concourse for a window of this size, the walker where they stand.
pub fn draw(place: &Concourse, size: V) -> Drawn {
    let d = &place.data;
    let k = (size.x / 470.0).min(size.y / 285.0);
    let (sx, sy) = (14.0 * k, 7.0 * k);
    let origin = v(size.x / 2.0 - 0.5 * sx, size.y / 2.0 - 12.5 * sy);
    let tone = |n: &str| hex(d["palette"][n].as_str().unwrap_or(""));
    let mut a = Site { b: Brush::default(), at: origin - v(0.0, sy), s: sx * 2.0, ceramic: tone("ceramic"), concrete: tone("concrete"), steel: tone("steel"), tube: tone("fluorescent"), tactile: tone("tactile"), shadow: tone("shadow") };
    a.shade([V::ZERO, v(size.x, 0.0), size, v(0.0, size.y)], a.shadow.darkened(0.3), a.shadow.lightened(0.03));
    let all = |kind: &'static str| list(d, "props").iter().filter(move |p| p["asset"] == kind);
    // From below to above and from the back to the front: the track, the floors, the light on them, the
    // walls and what hangs or stands at them, and the walker behind the railing.
    for p in all("dw_rail_segment_2m") { a.track(floor(&p["rect"])); }
    a.ground([1.0, 13.0], [4.0, 6.0], 0.0, a.concrete.darkened(0.6));
    for zone in list(d, "zones") {
        let [x0, y0, x1, y1] = floor(&zone["rect"]);
        // The corridor and the bend are a little brighter than the overlook.
        let base = if zone["id"] == "platform_overlook" { a.concrete.darkened(0.1) } else { a.concrete.lightened(0.13) };
        a.slab([x0, y0, x1, y1], 1.1);
        for y in y0 as i64..y1 as i64 { for x in x0 as i64..x1 as i64 { a.floor_cell((x, y), base); } }
        for p in all("dw_fluorescent_01") {
            let under = (spot(&p["a"]) + spot(&p["b"])) / 2.0 + v(0.0, 1.4);
            if (x0..x1).contains(&under.x) && (y0..y1).contains(&under.y) { let edge = [a.p(x0, y0, 0.0), a.p(x1, y0, 0.0), a.p(x1, y1, 0.0), a.p(x0, y1, 0.0)]; a.light(a.p(under.x, under.y, 0.0), v(2.2, 1.1) * a.s, edge, 0.34); }
        }
    }
    for p in all("dw_tactile_2m") { a.tactile_strip(floor(&p["rect"])); }
    for w in list(d, "walls") { a.wall(spot(&w["a"]), spot(&w["b"]), number(&w["h"]), w["asset"] == "dw_wall_tile_2m"); }
    for p in list(d, "props") {
        let (from, to) = (spot(&p["a"]), spot(&p["b"]));
        match p["asset"].as_str().unwrap_or("") {
            "dw_fluorescent_01" => { let start = place.zone_at((from.x as i64, from.y as i64)).map_or(0.0, |z| number(&z["rect"][0])); a.fluorescent(from, to, number(&p["h"]), start); }
            "dw_bench_01" | "dw_railing_2m" => {}
            kind => a.fitting(kind, from, to),
        }
    }
    // The walker and the mark on the floor are those of a community room.
    Art::new(&mut a.b, origin, sx).marker(place.tile);
    for p in all("dw_bench_01") { a.fitting("dw_bench_01", spot(&p["a"]), spot(&p["b"])); }
    for p in all("dw_column_01") { a.column(number(&p["at"][0]), number(&p["at"][1]), number(&p["h"])); }
    Art::new(&mut a.b, origin, sx).walker(place.tile);
    for p in all("dw_railing_2m") { a.fitting("dw_railing_2m", spot(&p["a"]), spot(&p["b"])); }

    // The words hang over the walls, clear of every floor and of each other, and a line leads to what they name.
    let mut hung: Vec<R> = vec![];
    let (mut words, mut tags) = (vec![], vec![]);
    let captions = list(d, "captions").iter().map(|x| ("", x, a.ceramic.darkened(0.2)));
    let signs = d["interactions"].as_object().into_iter().flatten().map(|(id, x)| (id.as_str(), x, a.tube));
    let every: Vec<_> = captions.chain(signs).collect();
    for (id, x, color) in every {
        let label = x["label"].as_str().unwrap_or("");
        let tag = spot(&x["tag"]);
        let target = a.p(tag.x, tag.y, number(&x["lift"]));
        let wide = label.chars().count() as f32 * 7.0 + 12.0;
        // Words over a wall that falls to the right start at what they name; over one that rises they end there.
        let left = if tag.y < 0.5 { target.x - 14.0 } else { target.x + 14.0 - wide }.clamp(2.0, (size.x - wide - 2.0).max(2.0));
        let mut top = target.y - 24.0;
        for w in list(d, "walls") {
            let (h, from, to) = (number(&w["h"]), spot(&w["a"]), spot(&w["b"]));
            let (p, q) = (a.p(from.x, from.y, h), a.p(to.x, to.y, h));
            for x in [left.max(p.x.min(q.x)), (left + wide).min(p.x.max(q.x))] { if x >= p.x.min(q.x) && x <= p.x.max(q.x) && x >= left && x <= left + wide { top = top.min((p.y + (q.y - p.y) * (x - p.x) / (q.x - p.x)).round() - sy * 0.4 - 24.0); } }
        }
        for o in &hung { if left - 3.0 < o.end.x && o.position.x < left + wide + 3.0 && top - 3.0 < o.end.y && o.position.y < top + 21.0 { top = o.position.y - 22.0; } }
        let plate = R::at(v(left, top.max(2.0)).round(), v(wide, 18.0));
        a.line(v(target.x, plate.end.y).round(), target.round(), color.darkened(0.25));
        a.b.draw_plate(plate, c(0x12161a), color);
        words.push(Words { at: plate.position + plate.size / 2.0, words: label.into(), size: 12.0, ink: color });
        hung.push(plate);
        if !id.is_empty() { tags.push((id.to_owned(), plate)); }
    }
    Drawn { brush: a.b, words, tags, origin, sx }
}
