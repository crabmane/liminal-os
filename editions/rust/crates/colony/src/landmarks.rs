//! The twelve landmarks of src/ui/map3d/scene.mjs. Each draws one district with a pen that stands in the
//! middle of its island: buildings at the back, low things in front, and nothing in the south corner,
//! where the crew stands. The letters are the original's, so the two can be read side by side.
// 3.14 and 6.28 are lengths and turns the original wrote down, not pi.
#![allow(non_snake_case, clippy::approx_constant)]
use crate::js::{upto, steps};
use crate::pen::*;
use std::f64::consts::PI;

/// `S` is half the island's side; the stream of the Biome leaves it at `FALL`, a u on the south-west side.
pub struct Base { pub S: f64, pub ground: Mat, pub accent: Mat, pub rand: Rand }
pub const FALL: f64 = -3.4;
pub fn nexus(P: Pen, k: &Base) {
    let frame = paint(0xddd6fa); let glass = glow(0x5fc4ee, 0.62); let dome = paint(0x86c3ee); let dome_light = paint(0xb4e2fb); let step = paint(0x6d64ab); let floor = paint(0x9a90d6); let pillar = paint(0xa79fe0); let inlay = paint(0x6a61a6); let C = P.at(-1.2, 0.0, -1.2);
    // Paths from the rotunda to the four sides, and a ring walk around it.
    for i in upto(0.0, 4.0) { let W = C.at_t(0.0, 0.0, 0.0, i * Q); W.cube(0.0, 0.0, 8.6, 3.4, GROUND + 0.05, 7.6, inlay); for t in [-1.85, 1.85] { W.cube(t, 0.0, 8.6, 0.18, GROUND + 0.15, 7.6, k.accent); } }
    C.drum_t(0.0, 0.0, 0.0, 19.0, GROUND + 0.09, 19.0, inlay, Q / 4.0);
    C.drum_t(0.0, 0.0, 0.0, 15.4, 0.6, 15.4, step, Q / 4.0); C.drum_t(0.0, 0.0, 0.0, 14.0, 1.0, 14.0, tone(step, 1.18), Q / 4.0); C.drum_t(0.0, 0.0, 0.0, 13.0, 1.1, 13.0, CYAN, Q / 4.0); C.drum_t(0.0, 0.0, 0.0, 12.5, 1.22, 12.5, floor, Q / 4.0);
    for i in upto(0.0, 8.0) { // walls of light between eight columns, a cornice, and the ribs of the dome
        let W = C.at_t(0.0, 0.0, 0.0, i * Q / 2.0); let side = 4.2;
        W.cube(0.0, 1.2, 5.05, side - 0.3, 3.6, 0.3, glass); W.cube(0.0, 1.2, 5.3, 0.22, 3.6, 0.2, frame); W.cube(0.0, 2.9, 5.3, side - 0.4, 0.2, 0.2, frame);
        W.cube(0.0, 4.8, 5.15, side + 0.5, 0.75, 1.1, frame); W.cube(0.0, 5.0, 5.66, side, 0.28, 0.2, CYAN);
        let R = C.at_t(0.0, 0.0, 0.0, i * Q / 2.0 + Q / 4.0);
        R.drum(0.0, 1.2, 5.55, 0.75, 3.8, 0.75, frame); R.cube(0.0, 5.5, 5.3, 0.4, 0.5, 0.8, frame);
        for (at, h, tall) in [(4.35, 5.5, 1.6), (3.7, 6.7, 1.5), (2.7, 7.8, 1.3)] { R.cube(0.0, h, at, 0.32, tall, 1.2, frame); }
    }
    for (w, h, tall, m) in [(9.6, 5.5, 1.25, dome), (8.3, 6.7, 1.1, dome_light), (6.4, 7.75, 0.9, dome), (4.0, 8.6, 0.6, dome_light)] { C.drum_t(0.0, h, 0.0, w, tall, w, m, Q / 4.0); }
    C.drum_t(0.0, 9.2, 0.0, 2.6, 0.5, 2.6, frame, Q / 4.0); C.drum(0.0, 9.7, 0.0, 1.9, 0.35, 1.9, CYAN); C.spike(0.0, 11.1, 0.0, 0.9, 1.0, CYAN);
    for i in upto(0.0, 4.0) { // the four pillars, each with a crystal
        let W = C.at_t(0.0, 0.0, 0.0, i * Q).at(0.0, 0.0, 11.6);
        W.cube(0.0, 0.0, 0.0, 2.5, 0.7, 2.5, step); W.cube(0.0, 0.7, 0.0, 1.9, 0.4, 1.9, frame); W.cube(0.0, 1.1, 0.0, 1.25, 7.2, 1.25, pillar); W.cube(0.0, 2.0, 0.0, 1.4, 0.3, 1.4, CYAN); W.cube(0.0, 6.6, 0.0, 1.4, 0.3, 1.4, CYAN);
        W.cube(0.0, 8.3, 0.0, 1.9, 0.5, 1.9, frame); W.spike(0.0, 10.0, 0.0, 1.2, 1.1, CYAN); W.cone(0.0, 10.0, 0.0, 1.2, 1.5, 1.2, CYAN);
    }
    // Gardens in the three far corners.
    for (u, v) in [(-10.0, -10.0), (9.6, -9.6), (-9.6, 9.6)] {
        let G = P.at(u, 0.0, v); G.cube(0.0, 0.0, 0.0, 4.4, 0.5, 4.4, STONE); G.cube(0.0, 0.5, 0.0, 3.9, 0.12, 3.9, LEAF_DARK);
        tree(G, -0.8, -0.8, 4.6, LEAF, 0.3); tree(G, 1.0, 0.6, 3.4, LEAF_LIGHT, 1.0); bush(G.at(0.0, 0.5, 0.0), -0.9, 1.1, 1.3, LEAF, 0.0); bush(G.at(0.0, 0.5, 0.0), 1.1, -1.1, 1.0, LEAF_LIGHT, 0.0);
    }
    for (u, v) in [(-10.6, -4.2), (-10.6, 3.6), (-4.2, -10.6), (3.6, -10.6), (10.8, -5.2), (-5.2, 10.8), (4.2, 10.6), (10.6, 4.2)] { lamp(P, u, v, WARM, 3.4); }
    for (u, v, a) in [(-10.7, -0.2, Q), (-0.2, -10.7, 0.0), (10.7, -1.4, -Q), (-1.4, 10.7, 2.0 * Q)] { bench(P, u, v, a); }
    planter(P, 7.6, 10.8, 3.4, 1.0, LEAF_LIGHT, Some(PINK)); planter(P, 10.8, 7.6, 1.0, 3.4, LEAF_LIGHT, Some(PINK));
}

pub fn mall(P: Pen, k: &Base) {
    let wall = paint(0xd6cdf0); let trim = paint(0xf4effd); let roof = paint(0x63d2c8); let roof_light = paint(0x9aeee2); let bar = paint(0xeafffb); let tile = paint(0xa79dce); let sea = glow(0x3e8fd0, 0.8); let fish = paint(0xd6f3ff); let basin = paint(0xe2daf6);
    paving(P, -7.2, -0.9, 6.0, 3.0, 2.4, tile);
    shade(P, 0.0, -4.4, 14.0, 5.4, k.ground);
    P.cube(0.0, 0.0, -4.4, 14.5, 0.5, 6.0, tone(wall, 0.7)); P.cube(0.0, 0.5, -4.4, 14.0, 3.9, 5.4, wall);
    P.cube(0.0, 4.3, -4.4, 14.6, 0.5, 6.0, trim); P.cube(0.0, 4.42, -4.4, 14.75, 0.2, 6.15, k.accent);
    // The roof is glass between white bars; the dome stands in its middle.
    P.gable(0.0, 4.8, -4.4, 14.0, 2.5, 5.2, roof);
    for i in upto(-3.0, 3.0 + 1.0) { if i != 0.0 { P.gable(i * 2.25, 4.8, -4.4, 0.24, 2.68, 5.55, bar); } }
    P.cube(0.0, 7.2, -4.4, 14.1, 0.24, 0.4, bar);
    P.drum(0.0, 4.8, -4.4, 5.0, 2.1, 5.0, trim); P.drum(0.0, 5.9, -4.4, 5.14, 0.6, 5.14, k.accent); P.drum(0.0, 6.9, -4.4, 5.3, 0.3, 5.3, bar);
    P.drum(0.0, 7.2, -4.4, 4.7, 0.9, 4.7, roof_light); P.drum(0.0, 8.1, -4.4, 3.8, 0.8, 3.8, roof); P.cone(0.0, 8.9, -4.4, 2.9, 0.9, 2.9, roof_light); P.cube(0.0, 9.5, -4.4, 0.24, 1.5, 0.24, bar); P.cube(0.0, 10.6, -4.02, 0.12, 0.7, 0.9, glow(0xff7fc8, 1.0));
    // Shop fronts along the plaza: windows of different light, each under its own awning.
    for (i, shop) in [Some([0xffd79a, 0xff8fb8]), Some([0xa8f0ff, 0x5fd0c4]), None, Some([0xffc3ee, 0xffb86b]), Some([0xffe9b0, 0x8f9dff])].into_iter().enumerate() {
        let i = i as f64;
        let u = (i - 2.0) * 2.8;
        P.cube(u - 1.4, 0.5, -1.62, 0.36, 3.8, 0.4, trim);
        let Some(shop) = shop else { P.cube(u, 0.5, -1.66, 2.0, 3.2, 0.16, CREAM); P.cube(u, 0.5, -1.55, 0.14, 3.27, 0.12, wall); P.cube(u, 3.75, -1.5, 2.3, 0.3, 0.6, trim); continue; };
        P.cube(u, 0.95, -1.66, 2.1, 1.8, 0.16, glow(shop[0], 0.85)); P.gable(u, 2.95, -1.7, 2.5, 0.75, 1.9, paint(shop[1])); P.cube(u, 2.86, -1.05, 2.5, 0.16, 0.7, trim);
    }
    P.cube(7.0, 0.5, -1.62, 0.36, 3.8, 0.4, trim);
    for i in upto(0.0, 2.0) { P.cube(7.02, 1.0, -5.6 + i * 2.5, 0.14, 2.4, 1.7, glow(0xffd79a, 0.8)); P.cube(-7.02, 1.0, -5.6 + i * 2.5, 0.14, 2.4, 1.7, glow(0xffd79a, 0.8)); }
    // The dolphin billboard of the world design, on two posts at the east corner.
    let B = P.at_t(6.0, 0.0, 0.6, FRONT);
    B.cube(-1.5, 0.0, 0.0, 0.26, 3.4, 0.26, IRON); B.cube(1.5, 0.0, 0.0, 0.26, 3.4, 0.26, IRON); B.cube(0.0, 3.0, 0.0, 4.4, 2.7, 0.3, trim); B.cube(0.0, 3.2, 0.12, 4.0, 2.3, 0.2, sea); B.cube(0.0, 3.26, 0.2, 3.9, 0.5, 0.16, glow(0x7fe9ff, 0.8));
    B.cube(-0.15, 4.35, 0.26, 1.5, 0.5, 0.14, fish); B.cube(0.8, 4.2, 0.26, 0.6, 0.4, 0.14, fish); B.cube(1.2, 4.06, 0.26, 0.4, 0.22, 0.13, fish); B.cube(-1.0, 4.16, 0.26, 0.5, 0.36, 0.13, fish); B.cube(-1.36, 3.9, 0.26, 0.4, 0.3, 0.13, fish); B.cube(-0.1, 4.85, 0.26, 0.4, 0.3, 0.12, fish);
    // The fountain: two bowls and falling water.
    let F = P.at(-1.0, 0.0, 3.4);
    F.drum(0.0, 0.0, 0.0, 6.4, 0.24, 6.4, tone(basin, 0.75)); F.drum(0.0, 0.0, 0.0, 5.4, 0.8, 5.4, basin); F.drum(0.0, 0.0, 0.0, 4.7, 0.88, 4.7, water(0x4fb4dc));
    F.drum(0.0, 0.6, 0.0, 0.9, 1.7, 0.9, basin); F.spike(0.0, 2.55, 0.0, 2.7, 0.8, basin); F.drum(0.0, 2.45, 0.0, 2.2, 0.18, 2.2, water(0x7fd4ee)); F.cone(0.0, 2.6, 0.0, 0.7, 2.1, 0.7, glow(0xc8f4ff, 0.8));
    for i in upto(0.0, 6.0) { let J = F.at_t(0.0, 0.0, 0.0, i * PI / 3.0); J.cube(0.0, 0.86, 1.3, 0.2, 1.7, 0.2, glow(0xbdeeff, 0.7)); J.cone(0.0, 0.86, 1.3, 0.8, 0.3, 0.8, glow(0xe8fbff, 0.7)); }
    palm(P, -6.6, 1.4, 4.4, 0.3); palm(P, -5.4, 6.6, 3.8, 1.2); palm(P, 6.3, -1.0, 3.6, 0.8);
    planter(P, -6.8, 4.0, 0.9, 2.6, LEAF, Some(glow(0xff9fd0, 1.0))); planter(P, 1.9, 0.2, 2.8, 0.8, LEAF_LIGHT, Some(glow(0xffd27a, 1.0))); planter(P, -3.2, 0.2, 2.8, 0.8, LEAF_LIGHT, Some(glow(0xff9fd0, 1.0)));
    bench(P, -4.7, 3.4, Q); bench(P, -1.0, 7.0, 2.0 * Q); lamp(P, 3.2, 1.4, WARM, 3.2); lamp(P, -2.8, 6.9, WARM, 3.2);
}

pub fn engineering(P: Pen, k: &Base) {
    let edge = paint(0xa9c2f2); let roof = paint(0x36456f); let unit = paint(0x8b9cc4); let solar = paint(0x27407e); let board = paint(0x141a36); let frame = glow(0x6fb0ff, 1.0); let text = glow(0xa9d8ff, 1.0); let tile = paint(0x47557f); let copper = glow(0x6fb0ff, 0.55);
    paving(P, -6.4, -6.4, 6.0, 6.0, 2.13, tile);
    // A tower: base, windows, corner piers, a parapet and a lit line under it.
    let tower = |u: f64, v: f64, m: Mat, tall: f64, base: f64| {
        let T = P.at(u, base, v);
        if base == 0.0 { shade(P, u, v, 6.0, 6.0, k.ground); T.cube(0.0, 0.0, 0.0, 6.6, 0.6, 6.6, roof); }
        T.cube(0.0, 0.0, 0.0, 6.0, tall, 6.0, m);
        for (a, b) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] { T.cube(a * 2.95, 0.0, b * 2.95, 0.42, tall + 0.2, 0.42, edge); }
        T.cube(0.0, tall, 0.0, 6.36, 0.62, 6.36, edge); T.cube(0.0, tall + 0.2, 0.0, 5.7, 0.5, 5.7, roof); T.cube(0.0, tall - 0.3, 0.0, 6.24, 0.2, 6.24, frame);
        P.at(u, base + tall + 0.7, v)
    };
    let A = tower(-3.5, -3.5, panes(0x5f82cc, 0.62, 1.0), 12.0, 0.0); let B = tower(3.5, -3.5, panes(0x4d6bb4, 0.55, 2.0), 8.0, 0.0); let C = tower(-3.5, 3.3, panes(0x6f8dd0, 0.7, 3.0), 4.0, 0.0);
    P.cube(-0.35, 0.5, -3.4, 1.5, 11.6, 1.7, copper); for i in upto(0.0, 5.0) { P.cube(-0.35, 2.4 + i * 2.0, -3.4, 1.66, 0.2, 1.86, edge); } // the glass lift between the towers
    A.cube(0.6, 0.0, 0.4, 3.0, 1.5, 3.0, unit); A.cube(0.6, 1.5, 0.4, 3.3, 0.22, 3.3, edge); A.cube(0.6, 1.7, 0.4, 0.26, 2.4, 0.26, edge); A.cube_t(0.6, 2.7, 0.4, 1.3, 0.14, 0.14, edge, 0.5); A.cube(0.6, 4.1, 0.4, 0.5, 0.42, 0.5, RED);
    A.cube(-1.8, 0.0, -1.6, 1.2, 0.9, 1.2, unit); A.drum(-1.8, 0.9, -1.6, 0.9, 0.12, 0.9, DARK); A.spike(-1.7, 1.5, 1.7, 1.5, 0.6, edge); A.cube(-1.7, 0.0, 1.7, 0.2, 1.0, 0.2, edge);
    for i in upto(0.0, 3.0) { B.gable(-1.6 + i * 1.7, 0.0, -1.0, 1.5, 0.7, 2.6, solar); B.cube(-1.6 + i * 1.7, 0.66, -1.0, 1.5, 0.1, 0.12, edge); } // solar roof
    B.cube(1.4, 0.0, 1.6, 1.7, 1.0, 1.5, unit); B.drum(1.4, 1.0, 1.6, 1.0, 0.14, 1.0, DARK); B.cube(-1.5, 0.0, 1.7, 2.2, 0.3, 1.4, LEAF_DARK);
    // "</>" in tubes of light, turned to the front.
    let N = C.at_t(-0.2, 0.0, 0.3, FRONT);
    for u in [-2.6, 0.0, 2.6] { N.cube(u, 0.0, -0.3, 0.24, 1.1, 0.24, IRON); }
    N.cube(0.0, 0.9, 0.0, 7.4, 3.5, 0.3, frame); N.cube(0.0, 1.08, 0.08, 7.04, 3.14, 0.34, board);
    let stroke = |u: f64, h: f64, run: f64, rise: f64, yaw: f64, deep: f64| slope(N.at_t(u, h, 0.36, yaw), run, rise, 0.24, deep, text);
    stroke(-2.9, 2.55, 1.5, 1.15, Q, 0.5); stroke(-1.4, 1.4, 1.5, 1.25, -Q, 0.5); stroke(-0.95, 1.35, 1.5, 2.45, Q, 0.8); stroke(2.9, 2.55, 1.5, 1.15, -Q, 0.5); stroke(1.4, 1.4, 1.5, 1.25, Q, 0.5);
    // Server racks, benches and a drone pad on the plaza.
    for i in upto(0.0, 3.0) { P.cube(5.9, 0.0, 0.6 + i * 1.0, 1.1, 2.3, 0.85, board); P.cube(5.32, 0.5, 0.6 + i * 1.0, 0.08, 0.16, 0.6, GREEN); P.cube(5.32, 1.1, 0.6 + i * 1.0, 0.08, 0.16, 0.6, GREEN); P.cube(5.32, 1.7, 0.6 + i * 1.0, 0.08, 0.16, 0.6, CYAN); }
    P.drum(1.5, 0.0, 1.7, 2.8, GROUND + 0.23, 2.8, roof); P.drum(1.5, 0.0, 1.7, 2.3, GROUND + 0.29, 2.3, frame); P.drum(1.5, 0.0, 1.7, 1.9, GROUND + 0.35, 1.9, roof);
    bench(P, 0.7, 5.8, 2.0 * Q); planter(P, 1.9, -0.05, 2.6, 0.7, LEAF, None); fir(P, -6.0, 6.1, 0.01 + 2.6, LEAF_DARK, 0.0); lamp(P, 0.4, 3.9, glow(0xa9d8ff, 1.0), 3.2); lamp(P, 3.6, 0.6, glow(0xa9d8ff, 1.0), 3.2);
}

pub fn archive(P: Pen, k: &Base) {
    let step = paint(0x8d83b3); let wall = paint(0x7f75a8); let column = paint(0xefe8ff); let frieze = paint(0xcfc4ee); let roof = paint(0x6f6699); let ridge = paint(0x9a8fc6); let door = glow(0xffcf8a, 0.8); let page = glow(0xfff2cf, 0.95); let ink = paint(0xa5875a); let cover = paint(0x7a4fc0); let gold = glow(0xffe3a1, 1.0); let crystal = glow(0x9ff0ff, 1.0); let tile = paint(0x6a6194); let H = P.at(-0.9, 0.0, -2.5);
    let post = |T: Pen, u: f64, v: f64| { T.cube(u, 1.35, v, 0.95, 0.3, 0.95, frieze); T.drum(u, 1.65, v, 0.72, 4.0, 0.72, column); T.cube(u, 5.65, v, 0.98, 0.36, 0.98, frieze); };
    paving(P, -6.4, 2.1, 6.0, 2.0, 2.13, tile);
    shade(P, -0.9, -2.5, 12.0, 8.0, k.ground);
    H.cube(0.0, 0.0, 0.0, 12.2, 0.45, 8.24, tone(step, 0.8)); H.cube(0.0, 0.0, 0.0, 11.5, 0.9, 7.7, tone(step, 0.95)); H.cube(0.0, 0.0, 0.0, 10.8, 1.35, 7.0, step);
    H.cube(0.0, 1.35, 0.0, 8.4, 4.6, 4.7, wall);
    for i in upto(0.0, 6.0) { for v in [-3.0, 3.0] { post(H, -4.9 + i * 1.96, v); } }
    for v in [-1.0, 1.0] { for u in [-4.9, 4.9] { post(H, u, v); } }
    H.cube(0.0, 6.0, 0.0, 11.0, 0.75, 7.2, frieze); H.cube(0.0, 6.25, 0.0, 11.12, 0.2, 7.32, k.accent); H.cube(0.0, 6.75, 0.0, 11.5, 0.3, 7.7, column);
    H.gable(0.0, 7.05, 0.0, 10.7, 2.5, 7.0, roof); H.gable(-5.4, 7.05, 0.0, 0.4, 2.75, 7.7, column); H.gable(5.4, 7.05, 0.0, 0.4, 2.75, 7.7, column); H.cube(0.0, 9.4, 0.0, 11.0, 0.3, 0.6, ridge);
    for i in upto(-2.0, 2.0 + 1.0) { H.gable(i * 1.9, 7.05, 0.0, 0.2, 2.62, 7.3, ridge); }
    H.drum(5.65, 7.6, 0.0, 0.16, 1.0, 1.0, gold); for u in [-5.4, 5.4] { H.cone(u, 9.75, 0.0, 0.8, 1.3, 0.8, crystal); H.spike(u, 9.8, 0.0, 0.8, 0.5, crystal); }
    H.cube(0.0, 1.35, 2.42, 2.4, 3.6, 0.2, door); H.cube(0.0, 1.35, 2.54, 0.16, 3.67, 0.1, wall); for u in [-3.0, 3.0] { H.cube(u, 2.4, 2.42, 1.1, 2.2, 0.2, door); }
    H.cube(4.27, 1.35, 0.0, 0.2, 3.4, 2.0, door);
    // Volumes as tall as a person, stacked between the hall and the edge.
    let spines = [0x8f5a7a, 0x4f7a9a, 0xb98a4a, 0x6a8f6a, 0x7a5fb0, 0xa5604f];
    for (u, v, n) in [(6.0, -5.7, 6.0), (6.1, -3.2, 4.0), (6.0, -0.8, 3.0)] { for i in upto(0.0, n) { let a = k.rand.of(-0.3, 0.3); let w = k.rand.of(1.3, 1.65); let B = P.at_t(u, i * 0.62, v, a); B.cube(0.0, 0.0, 0.0, w + 0.14, 0.56, w * 1.3 + 0.14, paint(spines[((i + n) % 6.0) as usize])); B.cube(0.12, 0.1, 0.0, w, 0.36, w * 1.3 + 0.2, column); } }
    // The book stands open on its lectern and shines; its pages face the south corner.
    let L = P.at_t(-3.6, 0.0, 4.7, FRONT);
    L.drum(0.0, 0.0, 0.0, 3.8, 0.4, 3.8, step); L.drum(0.0, 0.0, 0.0, 3.1, 0.75, 3.1, frieze); L.drum(0.0, 0.4, 0.0, 2.6, 0.46, 2.6, gold); L.drum(0.0, 0.7, 0.0, 0.9, 1.0, 0.9, column); L.cube(0.0, 1.6, 0.0, 2.6, 0.24, 1.0, frieze);
    for s in [-1.0, 1.0] {
        let G = L.at_t(s * 1.12, 1.84, 0.36, s * -0.42);
        G.cube(s * 0.06, 0.0, -0.16, 2.5, 3.0, 0.16, cover); G.cube(0.0, 0.14, 0.0, 2.2, 2.7, 0.24, page);
        for i in upto(0.0, 4.0) { G.cube(if i == 3.0 { -0.3 * s } else { 0.0 }, 0.6 + i * 0.5, 0.13, if i == 3.0 { 1.0 } else { 1.6 }, 0.13, 0.08, ink); }
    }
    L.cube(0.0, 1.84, -0.12, 0.3, 3.1, 0.3, cover); L.cube(0.4, 1.1, 0.95, 0.24, 1.7, 0.1, glow(0xff7f9a, 0.7));
    for (u, h, v) in [(-1.2, 5.6, 0.2), (0.5, 6.3, 0.1), (1.5, 5.4, 0.3)] { L.cone(u, h, v, 0.4, 0.45, 0.4, gold); L.spike(u, h + 0.02, v, 0.4, 0.45, gold); }
    lamp(P, 1.0, 3.2, WARM, 3.2); lamp(P, -6.2, 2.7, WARM, 3.2); bench(P, 0.9, 6.0, 2.0 * Q); planter(P, 4.8, 2.6, 0.8, 0.8, LEAF, None); fir(P, -6.1, 6.2, 3.0, LEAF_DARK, 0.0); fir(P, 6.0, 1.4, 3.0, LEAF_DARK, 1.0);
}

pub fn observatory(P: Pen, k: &Base) {
    let wall = paint(0x8895c4); let band = paint(0xc3cdf0); let dome = paint(0xe6ecfa); let slit = paint(0x2a2f55); let inside = glow(0xffb86b, 0.62); let pane = glow(0x8fb0ff, 0.55); let tube = paint(0x6d78ad); let ring = paint(0xdfe6fb); let lens = glow(0xbfe8ff, 1.0); let star = glow(0xdfeaff, 1.0); let sky = paint(0x20284f); let line = glow(0x7f95e0, 0.55); let H = P.at_t(-1.7, 0.0, -1.7, FRONT);
    shade(P, -1.7, -1.7, 9.6, 9.6, k.ground);
    let round = |y: f64, w: f64, tall: f64, m: Mat| H.drum_t(0.0, y, 0.0, w, tall, w, m, Q / 4.0); // turned so that a side, not an edge, looks out of each window
    round(0.0, 11.6, 0.5, tone(wall, 0.7)); round(0.0, 10.4, 3.6, wall); round(3.1, 10.6, 0.22, k.accent); round(3.6, 11.2, 0.5, band);
    for i in upto(0.0, 8.0) { let W = H.at_t(0.0, 0.0, 0.0, i * Q / 2.0); W.cube(0.0, 1.1, 4.8, 2.0, 1.6, 0.2, if i % 3.0 != 0.0 { pane } else { inside }); W.cube(0.0, 0.9, 4.86, 2.5, 0.22, 0.3, band); H.at_t(0.0, 0.0, 0.0, (i + 0.5) * Q / 2.0).cube(0.0, 0.5, 5.12, 0.36, 3.1, 0.3, band); }
    // The dome is a ball of nine rings. A slit runs up it on the side of the telescope: a warm gap
    // between two rails, wider than the tube.
    let D = H.at_t(0.0, 0.0, 0.0, Q / 2.0); let R = 5.15; let RINGS = 9.0; let foot = 4.1; let ball = |i: f64| (i / RINGS * Q).sin() * R; // D looks out of one side of the house
    for i in upto(0.0, RINGS) {
        let w = 2.0 * R * ((i + 0.35) / RINGS * Q).cos(); let y = foot + ball(i); let tall = ball(i + 1.0) - ball(i); let r = w / 2.0 * (Q / 4.0).cos();
        round(y, w, tall, dome);
        if i < 8.0 { D.cube(0.0, y, r / 2.0 + 0.1, 2.3, tall + 0.02, r, inside); for t in [-1.0, 1.0] { D.cube(t * 1.3, y, r / 2.0 + 0.24, 0.34, tall + 0.1, r, band); } }
    }
    round(foot + R, 1.6, 0.24, band);
    // The telescope is one slanting tube with thicker lengths round it. A length is `n` steps long and
    // `w` thick, begins `up` metres above the foot of the tube, and has the tube's own axis.
    let STEEP = 1.1; let length = |up: f64, n: f64, w: f64, wide: f64, m: Mat| slope(D.at(0.0, 5.0 + up, 1.9 + up / STEEP - w), (n + 2.0) * w, n * STEEP * w, wide, 2.0 * STEEP * w, m);
    length(0.0, 8.0, 0.82, 1.35, tube); length(1.9, 1.0, 1.05, 1.8, ring); length(4.6, 2.0, 1.14, 1.95, ring); length(4.9, 1.0, 1.24, 2.1, slit);
    D.cube(0.0, 5.0 + 4.6 + 2.0 * STEEP * 1.14, 1.9 + 4.6 / STEEP + 2.0 * 1.14, 1.5, 0.1, 1.7, lens);
    slope(D.at(0.95, 8.1, 3.5), 3.2, 2.6, 0.5, 0.9, slit); // the finder on its side
    // The control room, a dish, and a chart of stars laid in the floor.
    P.cube(4.9, 0.0, -5.0, 4.2, 0.4, 4.2, tone(wall, 0.7)); P.cube(4.9, 0.0, -5.0, 3.7, 3.0, 3.7, wall); P.cube(4.9, 3.0, -5.0, 4.1, 0.4, 4.1, band); P.cube(4.9, 1.3, -3.1, 2.6, 1.1, 0.14, WARM); P.cube(6.8, 1.3, -5.0, 0.14, 1.1, 2.6, WARM); P.cube(4.2, 3.4, -5.5, 1.2, 0.7, 1.2, tube);
    P.cube(5.8, 3.4, -4.4, 0.2, 1.7, 0.2, IRON); P.cube(5.8, 5.1, -4.4, 0.36, 0.36, 0.36, RED);
    let A = P.at(-5.4, 0.0, 5.1); A.drum(0.0, 0.0, 0.0, 1.6, 0.4, 1.6, band); A.drum(0.0, 0.4, 0.0, 0.5, 1.7, 0.5, tube); A.spike_t(0.0, 3.1, 0.0, 3.7, 1.2, ring, 0.3); A.cube(0.0, 2.6, 0.0, 0.16, 1.5, 0.16, tube); A.cube(0.0, 4.0, 0.0, 0.4, 0.36, 0.4, lens);
    P.drum(1.4, 0.0, 5.2, 3.6, GROUND + 0.21, 3.6, sky); P.drum(5.5, 0.0, 1.7, 3.2, GROUND + 0.21, 3.2, sky);
    for (u, v, w) in [(0.5, 4.6, 0.34), (1.3, 5.4, 0.26), (2.2, 5.2, 0.34), (1.9, 6.2, 0.24), (4.8, 1.1, 0.34), (5.5, 1.8, 0.26), (6.4, 1.6, 0.3), (6.0, 2.6, 0.24)] { P.cube_t(u, 0.0, v, w, GROUND + 0.31, w, star, 0.78); }
    for (u, v, l, a) in [(0.9, 5.0, 1.0, -0.78), (1.75, 5.3, 0.8, 0.22), (5.15, 1.45, 0.9, -0.78), (5.95, 1.7, 0.8, 0.2)] { P.cube_t(u, 0.0, v, l, GROUND + 0.27, 0.09, line, a); }
    lamp(P, 3.6, 4.2, glow(0xbcd0ff, 1.0), 3.2); lamp(P, -2.4, 6.4, glow(0xbcd0ff, 1.0), 3.2); fir(P, -6.3, -6.3, 4.0, LEAF_DARK, 0.0); fir(P, -6.6, 1.8, 3.2, LEAF_DARK, 1.0); fir(P, 1.4, -6.6, 3.4, LEAF_DARK, 2.0); bench(P, 3.4, 6.4, 2.0 * Q);
}

pub fn industrial(P: Pen, k: &Base) {
    let brick = paint(0x8f6c5b); let dark = paint(0x6b4f47); let roof = paint(0xa9826b); let pane = glow(0xffcf8f, 0.7); let stack = paint(0x84706c); let red = paint(0xd9534f); let pale = paint(0xefd9c8); let silo = paint(0xa4adb8); let cap = paint(0x7a8593); let copper = paint(0xcf7c42); let bright = paint(0xefa463); let wood = paint(0xc98a4a); let slat = paint(0x8f5f34); let fire = glow(0xff8a3d, 0.95); let belt = paint(0x3a3236); let yellow = paint(0xf0b93f); let tile = paint(0x645650);
    paving(P, -7.2, 0.6, 6.0, 3.0, 2.4, tile);
    shade(P, -0.6, -2.6, 12.6, 6.4, k.ground);
    P.cube(-0.6, 0.0, -2.6, 12.9, 0.6, 6.7, dark); P.cube(-0.6, 0.6, -2.6, 12.4, 3.6, 6.2, brick); P.cube(-0.6, 4.2, -2.6, 12.8, 0.4, 6.6, dark);
    for i in upto(0.0, 4.0) { // the saw teeth: glass to the front, slate to the back
        let u = -5.25 + i * 3.1;
        P.gable_t(u, 4.6, -2.6, 6.1, 1.9, 2.7, roof, Q); P.gable_t(u, 4.6, 0.36, 0.3, 2.05, 3.0, pale, Q); P.gable_t(u, 4.6, 0.5, 0.2, 1.4, 2.0, pane, Q); P.gable_t(u, 4.6, -2.6, 0.3, 2.05, 3.0, pale, Q);
        P.cube(u, 0.6, 0.62, 0.5, 3.6, 0.36, dark);
    }
    for (u, m) in [(-3.7, pane), (2.5, pane)] { P.cube(u, 1.9, 0.54, 2.0, 1.5, 0.14, m); P.cube(u, 2.55, 0.62, 2.1, 0.14, 0.1, dark); P.cube(u, 1.86, 0.62, 0.14, 1.58, 0.1, dark); }
    // The furnace door and the loading dock with its yellow edge.
    P.cube(-0.6, 0.6, 0.56, 2.3, 2.7, 0.16, fire); P.cube(-0.6, 3.2, 0.7, 2.9, 0.4, 0.5, dark); for u in [-1.9, 0.7] { P.cube(u, 0.6, 0.7, 0.36, 2.7, 0.4, dark); }
    for i in upto(0.0, 2.0) { P.cube(5.66, 1.0, -4.1 + i * 2.7, 0.14, 2.4, 1.9, if i != 0.0 { pane } else { fire }); P.cube(5.8, 3.45, -4.1 + i * 2.7, 0.9, 0.24, 2.3, yellow); }
    P.cube(6.5, 0.0, -2.75, 1.5, 0.95, 5.4, dark); P.cube(7.2, 0.8, -2.75, 0.2, 0.22, 5.5, yellow);
    for (u, v, tall) in [(-5.3, -6.7, 13.2), (-1.6, -6.7, 11.0)] { // the chimneys, narrowing, with red and white bands
        P.cube(u, 0.0, v, 2.8, 1.5, 2.2, dark);
        for i in upto(0.0, 4.0) { P.drum_t(u, 1.5 + (tall - 1.5) * i / 4.0, v, 2.1 - i * 0.24, (tall - 1.5) / 4.0, 2.1 - i * 0.24, if i == 3.0 { stack } else { tone(stack, 0.92 + i * 0.05) }, 0.2); }
        P.drum_t(u, tall - 3.5, v, 1.72, 0.8, 1.72, red, 0.2); P.drum_t(u, tall - 2.0, v, 1.66, 0.6, 1.66, pale, 0.2); P.drum_t(u, tall - 0.9, v, 1.6, 0.8, 1.6, red, 0.2); P.drum_t(u, tall - 0.1, v, 1.8, 0.35, 1.8, dark, 0.2); P.drum_t(u, tall + 0.2, v, 1.1, 0.12, 1.1, fire, 0.2);
    }
    for u in [-3.45, 0.6, 3.6] { P.cube(u, 2.75, -5.74, 1.5, 1.1, 0.14, pane); P.cube(u, 2.55, -5.8, 1.9, 0.2, 0.3, pale); }
    P.cube(2.6, 0.0, -6.6, 3.0, 2.4, 1.8, brick); P.drum(4.9, 0.0, -6.7, 1.9, 3.6, 1.9, copper); P.cone(4.9, 3.6, -6.7, 1.9, 0.8, 1.9, bright); P.drum(4.9, 1.6, -6.7, 2.04, 0.3, 2.04, bright);
    for (u, v, tall) in [(-5.7, 5.9, 6.4), (-5.9, 2.7, 5.0)] { // the silos, on legs of their own, with hoops
        P.drum(u, 0.0, v, 3.2, 0.5, 3.2, dark); P.drum(u, 0.5, v, 2.8, tall, 2.8, silo); for i in upto(1.0, 4.0) { P.drum(u, 0.3 + tall * i / 4.0, v, 2.92, 0.18, 2.92, cap); }
        P.cone(u, tall + 0.5, v, 3.1, 1.2, 3.1, cap); P.drum(u, tall + 1.4, v, 0.6, 0.5, 0.6, pale); P.cube_t(u + 1.05, 0.5, v + 1.05, 0.5, tall, 0.12, pale, FRONT);
    }
    // Copper pipes from the silos along the works and over the dock, with a flange at every joint.
    let pipe = |u: f64, h: f64, v: f64, su: f64, sh: f64, sv: f64| P.cube(u, h, v, su, sh, sv, copper);
    pipe(-5.7, 7.2, 4.3, 0.44, 0.44, 3.2); pipe(-3.5, 5.0, 3.1, 0.44, 0.44, 0.44); pipe(-4.6, 5.0, 2.7, 2.6, 0.44, 0.44); pipe(-3.5, 3.6, 1.7, 0.44, 0.44, 2.4); pipe(-3.5, 3.6, 2.7, 0.44, 1.84, 0.44);
    pipe(1.2, 3.62, 1.1, 9.0, 0.44, 0.44); pipe(5.6, 0.0, 1.1, 0.44, 4.06, 0.44); pipe(3.4, 0.0, 1.35, 0.36, 3.7, 0.36); for u in [-2.4, 0.4, 2.2, 4.4] { P.cube(u, 3.5, 1.1, 0.24, 0.68, 0.68, bright); } for (u, h) in [(5.6, 1.0), (5.6, 2.8), (3.4, 1.6)] { P.cube(u, h, if u > 5.0 { 1.1 } else { 1.35 }, 0.66, 0.24, 0.66, bright); }
    P.drum(3.4, 1.9, 1.66, 0.7, 0.2, 0.7, red);
    // Crates, and a belt that carries them to the dock.
    let chest = |u: f64, h: f64, v: f64, w: f64, a: f64| { P.cube_t(u, h, v, w, w, w, wood, a); P.cube_t(u, h + w * 0.4, v, w + 0.08, w * 0.2, w + 0.08, slat, a); };
    P.cube(-1.4, 0.5, 3.7, 5.6, 0.36, 1.3, belt); P.cube(-1.4, 0.36, 3.7, 5.8, 0.24, 1.5, yellow); for u in [-3.8, -1.4, 1.0] { P.cube(u, 0.0, 3.7, 0.3, 0.5, 1.3, dark); } chest(-2.9, 0.86, 3.7, 0.95, 0.1); chest(-0.9, 0.86, 3.7, 0.95, -0.08); chest(0.7, 0.86, 3.7, 0.95, 0.05);
    chest(6.3, 0.0, 1.9 + 0.5, 1.4, 0.1); chest(6.5, 1.4, 2.3, 1.1, 0.5); chest(6.7, 0.0, 0.55, 1.1, -0.1); chest(6.2, 0.95, -4.4, 1.0, 0.2); chest(6.3, 0.95, -1.2, 0.9, -0.2);
    lamp(P, -2.6, 6.8, glow(0xffb070, 1.0), 3.6); lamp(P, 1.8, 5.2, glow(0xffb070, 1.0), 3.6);
}

pub fn residential(mut P: Pen, _: &Base) {
    let wall = paint(0xf0e4d8); let base = paint(0xa08c94); let window = glow(0xffd98f, 0.85); let door = paint(0x7a4a3c); let flats = panes(0xe2c7b4, 0.7, 4.0); let trim = paint(0xfbf3ea); let path = paint(0xd9c9b8); let lawn = paint(0x5f9a6c); let pool = water(0x46b4e0); let edge = paint(0xeef2fb); let fence = paint(0xf3ece2); let towel = paint(0xff8fa8);
    P.cube(0.0, 0.0, 0.0, 14.4, GROUND + 0.05, 14.4, lawn); P.floor = Some(lawn);
    P.cube(1.9, 0.0, 0.0, 1.5, GROUND + 0.11, 14.2, path); P.cube(-3.3, 0.0, 1.6, 9.2, GROUND + 0.12, 1.3, path); P.cube(-3.3, 0.0, -3.55, 9.2, GROUND + 0.12, 1.1, path);
    // A gabled house of w by d metres; its door looks along v. `side` turns it a quarter.
    let house = |u: f64, v: f64, w: f64, d: f64, tall: f64, roof: u32, side: f64| {
        let H = P.at_t(u, 0.0, v, side); let r = paint(roof);
        H.cube(0.0, 0.0, 0.0, w + 0.3, 0.36, d + 0.3, base); H.cube(0.0, 0.36, 0.0, w, tall, d, wall);
        H.gable(0.0, tall + 0.36, 0.0, w + 0.05, d * 0.56, d + 0.02, wall); H.gable(0.0, tall + 0.5, 0.0, w - 0.5, d * 0.6, d + 1.0, r);
        for s in [-1.0, 1.0] { H.gable(s * (w / 2.0 + 0.12), tall + 0.42, 0.0, 0.42, d * 0.63, d + 1.1, tone(r, 1.22)); }
        H.cube(w * 0.26, tall + d * 0.3, -d * 0.2, 0.6, d * 0.42, 0.6, base); H.cube(w * 0.26, tall + d * 0.72, -d * 0.2, 0.74, 0.16, 0.74, trim);
        H.cube(-w * 0.24, 0.36, d / 2.0, 0.8, 1.6, 0.18, door); H.cube(-w * 0.24, 2.0, d / 2.0 + 0.2, 1.2, 0.14, 0.6, r); H.cube(w * 0.2, 1.0, d / 2.0, 1.3, 1.0, 0.16, window); H.cube(w * 0.2, 0.86, d / 2.0 + 0.06, 1.6, 0.14, 0.3, trim);
        for s in [-1.0, 1.0] { H.cube(s * w / 2.0, 1.0, 0.0, 0.16, 1.0, 1.2, window); H.cube(s * w / 2.0, tall + 0.75, 0.0, 0.3, 0.8, 0.7, window); }
    };
    house(-5.3, -5.4, 3.6, 3.0, 2.3, 0xc9665a, 0.0); house(-1.3, -5.65, 3.0, 2.7, 2.0, 0x5a86c9, 0.0); house(-5.5, -1.2, 3.2, 2.8, 2.0, 0x5aa87a, 0.0); house(-1.2, -1.1, 3.3, 2.9, 2.2, 0xb85a7a, 0.0); house(5.1, 0.1, 3.3, 2.9, 2.2, 0xc98a5a, Q);
    // The block of flats, with balconies and a garden on its roof.
    P.cube(4.8, 0.0, -4.9, 5.2, 0.5, 4.2, base); P.cube(4.8, 0.5, -4.9, 4.6, 8.0, 3.6, flats); P.cube(4.8, 8.5, -4.9, 5.0, 0.4, 4.0, trim); P.cube(4.8, 8.6, -4.9, 4.5, 0.5, 3.5, lawn);
    for i in upto(0.0, 3.0) { P.cube(4.8, 2.6 + i * 2.0, -2.85, 4.0, 0.18, 0.8, trim); P.cube(4.8, 2.7 + i * 2.0, -2.42, 3.9, 0.55, 0.12, if i % 2.0 != 0.0 { paint(0x5a86c9) } else { paint(0xc9665a) }); }
    P.cube(4.8, 0.5, -3.0, 1.3, 1.9, 0.2, CREAM); P.cube(6.0, 8.9, -5.8, 1.2, 1.2, 1.2, base); bush(P.at(0.0, 9.0, 0.0), 3.6, -4.4, 1.1, LEAF_LIGHT, 0.0); bush(P.at(0.0, 9.0, 0.0), 5.0, -5.6, 1.3, LEAF, 0.0);
    // The pool, with a board, two loungers and a parasol.
    P.cube(-4.2, 0.0, 4.9, 6.1, 0.36, 4.2, edge); P.cube(-4.2, 0.12, 4.9, 5.2, 0.3, 3.2, pool); P.cube(-4.2, 0.2, 4.9, 0.14, 0.26, 3.1, WHITE);
    P.cube(-7.0, 0.3, 4.9, 1.7, 0.2, 0.7, trim); P.cube(-7.3, 0.3, 4.4, 0.16, 1.0, 0.16, STEEL); P.cube(-7.3, 0.3, 5.4, 0.16, 1.0, 0.16, STEEL);
    for u in [-3.4, -2.0] { P.cube(u, 0.3, 7.3, 0.8, 0.3, 1.6, trim); P.cube(u, 0.6, 7.3, 0.7, 0.1, 1.5, towel); } P.cube(-4.7, 0.0, 7.3, 0.16, 2.3, 0.16, WOOD); P.cone(-4.7, 2.2, 7.3, 2.2, 0.7, 2.2, towel);
    // Front gardens: a picket fence, trees, hedges.
    for i in upto(0.0, 5.0) { P.cube(-6.6 + i * 0.95, 0.0, 2.55, 0.5, 0.8, 0.14, fence); } P.cube(-4.7, 0.36, 2.48, 4.6, 0.14, 0.1, fence);
    tree(P, -7.0, -3.4, 3.4, LEAF, 0.0); tree(P, 0.3, -3.6, 3.1, LEAF_LIGHT, 1.0); tree(P, 6.6, 3.2, 3.5, LEAF, 2.0); tree(P, 3.6, 3.1, 2.9, LEAF_LIGHT, 0.7); fir(P, -7.0, 1.9, 3.1, LEAF_DARK, 0.3); fir(P, 6.9, -1.9, 3.4, LEAF_DARK, 0.9);
    P.cube(0.7, 0.0, 3.0, 0.7, 0.8, 1.7, LEAF_DARK); P.cube(-0.5, 0.0, 4.4, 0.7, 0.8, 2.2, LEAF_DARK); lamp(P, 0.7, 0.9, WARM, 2.9); lamp(P, 3.1, -1.9, WARM, 2.9); lamp(P, 0.6, 6.2, WARM, 2.9);
}

pub fn botanical(mut P: Pen, k: &Base) {
    let base = paint(0xe3efe6); let glass = glow(0x8fe0b4, 0.5); let glass_light = glow(0xc2f5d6, 0.55); let rib = paint(0xf2fff6); let grass = paint(0x57a064); let moss = paint(0x3f7f55); let pond = water(0x3fa6c8); let stone = paint(0x9aa5a8); let fall = glow(0xa9ecff, 0.6); let foam = glow(0xe6fbff, 0.75); let cherry = paint(0xf39ac4); let pad = paint(0x7ccf74); let path = paint(0xcbbd9c); let S = k.S;
    P.cube(0.0, 0.0, 0.0, 14.5, GROUND + 0.05, 14.5, grass); P.floor = Some(grass);
    for (u, v, w) in [(-5.4, -5.6, 3.6), (5.4, 4.2, 3.2), (-6.0, 1.2, 2.8), (6.2, -2.4, 2.6)] { P.drum_t(u, 0.0, v, w, GROUND + 0.08, w, moss, u); }
    for i in upto(0.0, 8.0) { P.drum_t(1.9 + (i * 0.9).sin() * 0.5, 0.0, -1.1 + i * 1.05, 1.15, GROUND + 0.22 + i % 2.0 * 0.05, 1.15, path, i); } // stepping stones
    // The great glasshouse: a dome of eight panes a ring, with white ribs, palms of its own light inside.
    let D = P.at(-2.2, 0.0, -2.6); shade(P, -2.2, -2.6, 7.2, 7.2, grass);
    D.drum(0.0, 0.0, 0.0, 9.0, 0.6, 9.0, base); D.drum(0.0, 0.6, 0.0, 8.2, 2.5, 8.2, glass); D.drum(0.0, 3.1, 0.0, 8.6, 0.3, 8.6, rib);
    let RINGS = [(7.8, 1.5, glass_light), (6.9, 1.2, glass), (5.4, 1.0, glass_light), (3.5, 0.7, glass)]; let mut h = 3.4;
    for (w, tall, m) in RINGS { D.drum(0.0, h, 0.0, w, tall, w, m); D.drum(0.0, h + tall - 0.16, 0.0, w + 0.12, 0.2, w + 0.12, rib); h += tall; }
    D.drum(0.0, h, 0.0, 1.7, 0.7, 1.7, rib); D.cone(0.0, h + 0.7, 0.0, 2.0, 0.8, 2.0, base);
    for i in upto(0.0, 8.0) { let R = D.at_t(0.0, 0.0, 0.0, (i + 0.5) * Q / 2.0); R.cube(0.0, 0.6, 4.02, 0.3, 2.6, 0.5, rib); for (at, y, tall) in [(3.86, 3.4, 1.5), (3.4, 4.9, 1.2), (2.62, 6.1, 1.0)] { R.cube(0.0, y, at, 0.24, tall, 0.5, rib); } }
    let G = D.at_t(0.0, 0.0, 0.0, Q / 2.0); G.cube(0.0, 0.4, 4.3, 2.6, 2.6, 1.2, base); G.gable_t(0.0, 3.0, 4.3, 1.5, 1.0, 3.0, rib, Q); G.cube(0.0, 0.5, 4.92, 1.6, 2.0, 0.12, CREAM); // its porch looks to the crew
    // The long glasshouse at the east side.
    let L = P.at(5.0, 0.0, -5.1); L.cube(0.0, 0.0, 0.0, 5.0, 0.5, 3.6, base); L.cube(0.0, 0.5, 0.0, 4.6, 2.0, 3.2, glass_light); L.gable(0.0, 2.5, 0.0, 4.6, 1.7, 3.3, glass);
    for i in upto(-2.0, 2.0 + 1.0) { L.cube(i * 1.13, 0.5, 0.0, 0.18, 2.05, 3.36, rib); L.gable(i * 1.13, 2.5, 0.0, 0.18, 1.84, 3.6, rib); } L.cube(0.0, 4.15, 0.0, 4.8, 0.16, 0.3, rib); L.cube(0.0, 2.42, 0.0, 4.76, 0.16, 3.44, rib);
    // The pond, its stones and lilies; the stream runs out under a little bridge and falls.
    let F = P.at(FALL, 0.0, 5.0);
    F.drum(0.0, 0.0, 0.0, 6.0, GROUND + 0.22, 4.6, stone); F.drum_t(0.0, 0.0, 0.0, 5.3, GROUND + 0.27, 3.9, pond, 0.01); F.cube(0.0, 0.0, 2.3, 2.6, GROUND + 0.2, 3.4, stone); F.cube(0.0, 0.0, 2.35, 1.9, GROUND + 0.27, S - 5.0 - 1.96 - 0.1 + 2.0, pond);
    for (u, v, w) in [(-2.7, -1.0, 1.0), (2.5, -1.2, 1.3), (-2.4, 1.5, 1.2), (2.7, 0.9, 0.9), (-1.5, 2.7, 0.8), (1.5, 2.8, 0.9)] { F.drum_t(u, 0.0, v, w, w * 0.62, w, tone(stone, 0.8 + w * 0.2), u * 3.0); }
    for (u, v) in [(-1.3, -0.5), (1.0, 0.4), (0.2, -1.1)] { F.drum_t(u, GROUND + 0.2, v, 0.8, 0.14, 0.8, pad, u); F.cone(u + 0.1, GROUND + 0.33, v, 0.36, 0.3, 0.36, PINK); }
    // The fall itself, clear of the rock, breaking up on its way down.
    let W = P.at(FALL, 0.0, S); W.cube(0.0, -0.2, 0.18, 2.0, 0.52, 0.5, foam);
    for (u, w, y, tall, m, v) in [(-0.62, 0.62, -9.5, 9.6, fall, 0.36), (0.05, 0.7, -12.5, 12.6, foam, 0.42), (0.7, 0.54, -8.2, 8.3, fall, 0.36), (-0.3, 0.4, -14.8, 5.2, fall, 0.4), (0.5, 0.34, -13.2, 5.0, fall, 0.44), (-0.75, 0.24, -12.4, 2.4, foam, 0.42), (0.2, 0.3, -17.0, 2.0, foam, 0.42)] { W.cube(u, y, v, w, tall, 0.3, m); }
    // Trees, one of them in blossom, and flower beds.
    tree(P, 6.1, 1.0, 5.0, cherry, 0.4); tree(P, -6.6, -6.4, 4.6, LEAF, 0.2); tree(P, -7.0, -0.4, 3.8, LEAF_LIGHT, 1.0); tree(P, 2.1, -6.4, 4.0, LEAF, 2.0); fir(P, 6.8, -1.6, 4.0, LEAF_DARK, 1.0); fir(P, -6.9, 3.0, 3.2, LEAF_DARK, 0.4); bush(P, 4.9, 3.1, 1.5, LEAF_LIGHT, 0.0); bush(P, 0.5, 6.7, 1.2, LEAF_LIGHT, 1.0); bush(P, 3.4, -2.4, 1.4, LEAF, 2.0);
    for (c, u, v) in [(0xffd27a, 4.4, -0.9), (0xff8fb8, 3.6, 0.9), (0xc9a0ff, 0.2, 2.6)] { P.cube_t(u, 0.0, v, 1.7, 0.42, 1.0, SOIL, 0.5); for i in upto(-1.0, 2.0) { P.cube_t(u + i * 0.48, 0.42, v - i * 0.26, 0.36, 0.34, 0.6, paint(c), 0.5); } }
    lamp(P, 3.3, 2.6, WARM, 2.8); lamp(P, 0.6, 4.5, WARM, 2.8); bench(P, 6.6, 3.4, -Q);
}

pub fn midnight(mut P: Pen, _: &Base) {
    let tower = panes(0x3a3370, 0.55, 5.0); let block = panes(0x33295c, 0.6, 6.0); let wall = paint(0x4a3578); let dark = paint(0x1a1533); let trim = paint(0x5d4a96); let screen = glow(0xffeec9, 0.95); let rose = glow(0xff6fd8, 0.9); let blue = glow(0x5fe4ff, 0.9); let violet = glow(0xa98bff, 0.8); let street = paint(0x201a3c); let wet = glow(0x6a3f8f, 0.35); let carpet = paint(0xb13468);
    P.cube(0.0, 0.0, 0.0, 12.4, GROUND + 0.06, 12.4, street); P.floor = Some(tone(street, 1.6));
    for i in upto(0.0, 6.0) { P.cube(-5.0 + i * 2.0, 0.0, 4.9 - i % 3.0 * 0.5, 0.36, GROUND + 0.12, 2.4 - i % 2.0, if i % 2.0 != 0.0 { wet } else { tone(wet, 1.4) }); } // neon on the wet street
    // The tall tower steps back twice; light runs up two of its corners.
    shade(P, -3.2, -3.3, 6.0, 6.0, street); P.cube(-3.2, 0.0, -3.3, 6.3, 0.6, 6.3, dark); P.cube(-3.2, 0.0, -3.3, 5.8, 8.0, 5.8, tower); P.cube(-3.2, 8.0, -3.3, 6.0, 0.4, 6.0, dark); P.cube(-3.2, 8.4, -3.3, 4.2, 4.0, 4.2, tower); P.cube(-3.2, 12.4, -3.3, 4.5, 0.4, 4.5, dark); P.cube(-3.2, 12.8, -3.3, 2.4, 1.3, 2.4, trim);
    P.cube(-3.2, 14.1, -3.3, 0.24, 2.4, 0.24, IRON); P.cube(-3.2, 16.5, -3.3, 0.5, 0.42, 0.5, RED);
    P.cube(-0.26, 0.6, -0.36, 0.3, 7.4, 0.3, rose); P.cube(-6.14, 0.6, -0.36, 0.3, 7.4, 0.3, blue); P.cube(-0.26, 0.6, -6.24, 0.3, 7.4, 0.3, blue); P.cube(-1.06, 8.4, -1.16, 0.28, 4.0, 0.28, blue); P.cube(-3.2, 7.7, -3.3, 6.1, 0.22, 6.1, rose); P.cube(-3.2, 12.1, -3.3, 4.44, 0.2, 4.44, blue);
    // The second tower with its upright sign.
    P.cube(3.7, 0.0, -4.0, 4.8, 0.6, 4.52, dark); P.cube(3.7, 0.0, -4.0, 4.4, 8.0, 4.0, block); P.cube(3.7, 8.0, -4.0, 4.7, 0.4, 4.3, dark); P.cube(3.7, 8.4, -4.0, 1.7, 1.0, 1.7, trim); P.drum(4.9, 8.4, -5.1, 1.1, 1.7, 1.1, trim); P.cone(4.9, 10.1, -5.1, 1.3, 0.5, 1.3, dark); P.cube(3.7, 7.7, -4.0, 4.56, 0.2, 4.16, violet);
    P.cube(2.3, 2.4, -1.76, 1.2, 5.4, 0.4, dark); P.cube(2.3, 2.5, -1.62, 1.06, 5.2, 0.24, rose); P.cube(2.3, 2.64, -1.54, 0.84, 4.92, 0.2, dark);
    for (i, m) in [blue, screen, rose, blue].into_iter().enumerate() { let i = i as f64; P.cube(2.3, 3.0 + i * 1.15, -1.44, 0.56, 0.2, 0.12, m); P.cube(2.3 + (if i % 2.0 != 0.0 { 0.18 } else { -0.18 }), 3.3 + i * 1.15, -1.44, 0.2, 0.5, 0.12, m); }
    P.cube(4.4, 0.7, -1.94, 2.2, 1.7, 0.16, blue); P.cube(4.4, 2.5, -1.7, 2.6, 0.2, 0.7, rose);
    // The cinema: a stepped front with a crown of light, a marquee with bulbs, doors, posters.
    let C = P.at(-2.7, 0.0, 2.3); C.cube(0.0, 0.0, 0.0, 7.4, 0.4, 4.2, dark); C.cube(0.0, 0.4, 0.0, 7.0, 3.5, 3.8, wall); C.cube(0.0, 3.9, 0.0, 7.3, 0.3, 4.1, trim);
    C.cube(0.0, 3.9, 1.72, 5.2, 1.5, 0.5, wall); C.cube(0.0, 5.4, 1.72, 3.2, 1.0, 0.5, wall); C.cube(0.0, 5.34, 1.72, 5.3, 0.18, 0.62, rose); C.cube(0.0, 6.34, 1.72, 3.3, 0.18, 0.62, blue);
    for s in [-1.0, 1.0] { C.cube(s * 2.5, 3.9, 2.02, 0.2, 1.5, 0.14, rose); C.cube(s * 1.5, 5.5, 2.02, 0.2, 0.9, 0.14, blue); C.cube(s * 0.62, 4.2, 2.02, 0.9, 0.9, 0.12, dark); C.cube_t(s * 0.62, 4.42, 2.06, 0.46, 0.46, 0.12, screen, 0.0); }
    C.cube(0.0, 5.62, 2.02, 1.6, 0.5, 0.14, screen);
    C.cube(0.0, 2.6, 2.5, 6.0, 1.05, 1.5, dark); C.cube(0.0, 2.72, 3.2, 5.7, 0.8, 0.18, screen); for i in upto(0.0, 5.0) { C.cube(-2.0 + i, 2.94, 3.27, [0.6, 0.36, 0.7, 0.44, 0.6][i as usize], 0.34, 0.12, dark); } C.cube(0.0, 2.5, 2.5, 6.14, 0.18, 1.64, rose); C.cube(0.0, 3.6, 2.5, 6.14, 0.18, 1.64, blue);
    C.cube(0.0, 0.4, 1.94, 2.6, 1.9, 0.14, screen); C.cube(0.0, 0.4, 2.0, 0.16, 1.96, 0.12, dark); for s in [-1.0, 1.0] { C.cube(s * 2.3, 0.8, 1.94, 1.1, 1.5, 0.12, if s < 0.0 { blue } else { rose }); C.cube(s * 2.3, 0.95, 1.98, 0.76, 1.2, 0.12, dark); }
    C.cube(0.0, 0.0, 3.1, 2.0, GROUND + 0.2, 2.6, carpet);
    // A reel of film over the ticket hall, lamps, and a street of small lights.
    C.drum(2.5, 4.2, -0.7, 2.1, 0.3, 2.1, violet); C.drum(2.5, 4.5, -0.7, 1.7, 0.18, 1.7, dark); C.drum(2.5, 4.62, -0.7, 0.6, 0.18, 0.6, violet);
    C.cube(-2.3, 4.2, -0.6, 1.6, 0.8, 1.4, trim); lamp(P, 1.9, 1.4, rose, 3.0); lamp(P, 2.3, 4.6, blue, 3.0); lamp(P, 5.6, 1.1, violet, 3.0); planter(P, 5.5, -0.4, 0.7, 1.4, LEAF_DARK, Some(rose)); bench(P, 4.0, 0.2, 0.0);
    P.cube(5.2, 0.0, 2.7, 1.2, 1.9, 1.2, trim); P.cube(5.2, 1.9, 2.7, 1.5, 0.24, 1.5, blue); P.cube(5.2, 0.8, 3.26, 0.9, 0.8, 0.14, screen); // a ticket booth
}

pub fn dreamscape(mut P: Pen, _: &Base) {
    let puff = paint(0xf6c9e8); let light = paint(0xffe6f7); let deep = paint(0xd79fd6); let step = paint(0xf0dcff); let under = paint(0xb98ad6); let arch = glow(0xffa6e8, 0.8); let inner = glow(0x9ff0ff, 0.7); let moon = glow(0xfff0b8, 0.95); let door = paint(0xfff7fb); let pool = water(0xc08ae8); let glass = glow(0xd9b8ff, 0.7); let tile = paint(0xcfa6e0);
    paving(P, -7.2, -7.2, 6.0, 6.0, 2.4, tile); P.floor = Some(tone(tile, 0.9));
    // A cloud: a low wide drum with smaller ones leaning on it.
    let cloud = |u: f64, h: f64, v: f64, w: f64, a: f64| {
        let C = P.at_t(u, h, v, a);
        C.drum(0.0, 0.0, 0.0, w, w * 0.24, w * 0.74, deep); C.drum_t(0.0, w * 0.12, 0.0, w * 0.86, w * 0.26, w * 0.62, puff, 0.3); C.drum_t(-w * 0.22, w * 0.26, 0.05, w * 0.44, w * 0.24, w * 0.42, light, 0.5); C.cone(-w * 0.22, w * 0.5, 0.05, w * 0.36, w * 0.1, w * 0.34, light);
        C.drum_t(w * 0.18, w * 0.3, -0.05, w * 0.36, w * 0.14, w * 0.34, puff, 0.1); C.cone(w * 0.18, w * 0.44, -0.05, w * 0.3, w * 0.09, w * 0.28, light); C.drum_t(w * 0.38, w * 0.04, w * 0.1, w * 0.34, w * 0.225, w * 0.32, puff, 0.9); C.drum_t(-w * 0.4, w * 0.05, -w * 0.06, w * 0.32, w * 0.18, w * 0.3, light, 0.2);
    };
    cloud(-5.4, 0.0, -5.6, 5.0, 0.4); cloud(5.7, 0.0, -5.9, 4.2, -0.5); cloud(-6.1, 0.0, 4.3, 3.8, 1.2); cloud(1.4, 5.4, -5.4, 3.4, 0.2); cloud(-7.4, 6.6, -1.4, 3.0, 1.0); cloud(6.7, 0.0, 1.6, 2.6, 1.5);
    // The arch: a ring of blocks on two pillars, light inside it, and a floor of water under it.
    let A = P.at_t(1.9, 0.0, -1.6, FRONT); let N = 9.0; let R = 3.5;
    for s in [-1.0, 1.0] { A.cube(s * R, 0.0, 0.0, 1.7, 0.6, 1.9, under); A.cube(s * R, 0.6, 0.0, 1.15, 3.2, 1.3, step); A.cube(s * R, 3.6, 0.0, 1.4, 0.3, 1.5, arch); A.cube(s * (R - 0.66), 0.6, 0.0, 0.18, 3.1, 0.7, inner); }
    for i in upto(0.0, N) { let a = PI * (i + 0.5) / N; let c = a.cos(); let s = a.sin(); A.cube(c * R, 3.9 + s * R - 0.62, 0.0, 1.24 + 0.2 * s.abs(), 1.24, 1.1 + i % 2.0 * 0.16, if i % 2.0 != 0.0 { step } else { light }); A.cube(c * (R - 0.62), 3.9 + s * (R - 0.62) - 0.24, 0.0, 0.7, 0.48, 1.36, arch); }
    A.cube_t(0.0, 8.0, 0.0, 1.3, 1.3, 1.5, arch, 0.0); A.spike(0.0, 8.02, 0.0, 0.9, 1.3, inner);
    A.drum(0.0, 0.0, 0.4, 5.0, GROUND + 0.12, 5.0, under); A.drum(0.0, 0.0, 0.4, 4.4, GROUND + 0.2, 4.4, pool);
    // The stairway: steps that hang on a rail of their own, and at the top a door with no wall.
    let T = P.at_t(-5.2, 0.0, 1.9, 2.0 * Q); // it climbs towards the back
    for i in upto(0.0, 13.0) { T.cube(0.0, 0.36 + i * 0.62, -0.4 + i * 0.66, 2.5, 0.26, 0.86, if i % 3.0 != 0.0 { step } else { light }); if i % 2.0 != 0.0 { T.cube(1.16, 0.6 + i * 0.62, -0.4 + i * 0.66, 0.16, 1.2, 0.16, glass); } }
    slope(T.at(0.0, 0.1, -0.6), 8.8, 7.7, 0.7, 0.9, under); slope(T.at(1.16, 1.6, -0.5), 8.4, 7.4, 0.24, 0.62, glass);
    T.cube(0.0, 8.4, 9.1, 3.6, 0.36, 2.6, step); T.keel(0.0, 8.42, 9.1, 3.2, 1.5, 2.2, under); for s in [-1.0, 1.0] { T.cube(s * 0.95, 8.76, 9.2, 0.3, 3.0, 0.4, door); } T.cube(0.0, 11.7, 9.2, 2.5, 0.34, 0.5, door); T.cube(0.0, 8.76, 9.2, 1.5, 2.8, 0.16, glow(0xffd9a0, 0.9)); T.cube(-0.5, 10.0, 9.34, 0.2, 0.2, 0.2, paint(0xb98757));
    // A crescent moon on a thread of cloud, and shards that float.
    crescent(P.at_t(5.6, 9.6, -5.4, FRONT), moon);
    for (u, h, v, w) in [(-1.6, 5.2, 2.4, 0.9), (4.6, 4.2, 1.2, 0.7), (-2.6, 8.6, -3.4, 0.8), (6.7, 6.0, -1.6, 0.6), (0.2, 3.0, 4.4, 0.55)] { P.cone_t(u, h, v, w, w * 1.3, w, glass, u); P.spike_t(u, h + 0.01, v, w, w * 1.7, arch, u); }
    lamp(P, 3.8, 3.4, glow(0xffc3ee, 1.0), 3.0); lamp(P, -2.6, 5.4, glow(0xffc3ee, 1.0), 3.0); bench(P, 4.8, 0.2, Q); tree(P, 6.2, -2.4, 4.0, paint(0xf4a6d6), 0.4); tree(P, -1.4, -6.5, 3.8, paint(0xc3a6f4), 1.2);
}

pub fn backrooms(mut P: Pen, _: &Base) {
    let wall = paint(0xe9cf66); let dim = paint(0xc4a545); let top = paint(0xf7e6a0); let skirt = paint(0x8f7430); let carpet = paint(0xb09244); let pile = paint(0x9c803a); let light = glow(0xfffbe0, 0.95); let frame = paint(0xcfc79a); let exit = glow(0x3fd07f, 0.95); let hole = paint(0x3a2f16); let wire = paint(0x7a6a34); let chair = paint(0x8a5a3a); let duct = paint(0xa39a78);
    P.floor = Some(carpet); P.cube(0.0, 0.0, 0.0, 13.44, GROUND + 0.05, 13.44, carpet); for i in upto(0.0, 6.0) { for j in steps(i % 2.0, 6.0, 2.0) { P.cube(-5.5 + i * 2.2, 0.0, -5.5 + j * 2.2, 2.06, GROUND + 0.1, 2.06, pile); } }
    // A wall from one point to another, straight along u or v: skirting, paper with a stripe, a pale top.
    let run = |u0: f64, v0: f64, u1: f64, v1: f64, tall: f64| {
        // Walls along v are thinner, so where two meet no two papers lie in one plane.
        let along = (u1 - u0).abs() > (v1 - v0).abs(); let thick = if along { 0.6 } else { 0.4 }; let su = (u1 - u0).abs() + thick; let sv = (v1 - v0).abs() + thick; let u = (u0 + u1) / 2.0; let v = (v0 + v1) / 2.0;
        P.cube(u, 0.0, v, su, tall, sv, if along { wall } else { tone(wall, 0.93) }); P.cube(u, 0.0, v, su + 0.12, 0.42, sv + 0.12, skirt); P.cube(u, tall, v, su + 0.12, 0.22, sv + 0.12, top); P.cube(u, tall * 0.62, v, su + 0.06, 0.16, sv + 0.06, dim);
    };
    run(-6.2, -6.3, 6.2, -6.3, 7.4); run(-6.3, -5.6, -6.3, 5.4, 6.4); run(-3.0, -5.6, -3.0, -2.6, 6.0); run(-3.0, -2.6, 0.6, -2.6, 5.2); run(3.2, -5.6, 3.2, -3.6, 6.0); run(3.2, -0.6, 3.2, -2.0, 4.4); run(3.2, -0.6, 6.2, -0.6, 4.0); run(6.3, -5.6, 6.3, -3.4, 5.4);
    run(-5.6, 0.4, -3.6, 0.4, 4.4); run(-1.6, 0.6, 0.8, 0.6, 3.4); run(-1.6, 0.6, -1.6, 3.4, 3.2); run(-5.6, 4.4, -4.0, 4.4, 2.8); run(4.4, 1.9, 6.2, 1.9, 2.4); run(0.6, -2.6, 0.6, -1.4, 4.4);
    // A dark doorway in the back wall, one in the side wall, and the way out, which may not be one.
    P.cube(-4.6, 0.0, -5.96, 1.7, 3.4, 0.14, hole); P.cube(1.7, 0.0, -5.96, 1.7, 3.4, 0.14, hole); P.cube(4.9, 0.0, -5.96, 1.5, 3.2, 0.14, exit); P.cube(4.9, 0.0, -5.9, 1.1, 2.9, 0.12, hole); P.cube(4.9, 3.7, -5.8, 1.9, 0.75, 0.3, exit); P.cube(4.62, 3.92, -5.62, 0.9, 0.3, 0.12, top); P.cube(5.3, 3.88, -5.62, 0.3, 0.4, 0.12, top); P.cube(-5.96, 0.0, -1.6, 0.14, 3.2, 1.6, hole); P.cube(-5.96, 0.0, 2.4, 0.14, 3.0, 1.5, hole);
    // From outside: a post at the corner, a duct with its straps, vents, and doors that are painted shut.
    P.cube(-6.3, 0.0, -6.3, 1.1, 7.8, 1.1, tone(wall, 0.84)); P.cube(-6.3, 7.8, -6.3, 1.3, 0.24, 1.3, top);
    let N = P.at_t(0.0, 0.0, -6.6, 2.0 * Q); let O = P.at_t(-6.5, 0.0, 0.0, -Q);
    N.cube(-0.8, 5.3, 0.4, 8.6, 0.8, 0.7, duct); N.cube(3.9, 0.0, 0.42, 0.84, 6.1, 0.66, duct); for u in [-4.2, -1.4, 1.4] { N.cube(u, 5.2, 0.42, 0.3, 1.0, 0.8, frame); } N.cube(3.9, 2.4, 0.42, 1.0, 0.3, 0.8, frame);
    N.cube(-3.4, 0.0, 0.08, 2.1, 3.7, 0.2, frame); N.cube(-3.4, 0.0, 0.14, 1.6, 3.4, 0.2, hole); N.cube(-3.4, 3.95, 0.16, 1.4, 0.5, 0.3, exit);
    for (V, u) in [(N, 1.2), (O, -3.2), (O, 0.4)] { V.cube(u, 2.1, 0.08, 1.8, 1.3, 0.22, frame); V.cube(u, 2.26, 0.14, 1.44, 0.98, 0.22, hole); V.cube(u, 2.66, 0.2, 1.52, 0.18, 0.22, frame); }
    O.cube(3.6, 0.0, 0.08, 2.0, 3.4, 0.2, frame); O.cube(3.6, 0.0, 0.14, 1.5, 3.1, 0.2, hole);
    // The lights: panels in frames, hung from wires, in rows that run past the walls.
    for (i, (u, v, h)) in [(-4.7, -4.3, 7.0), (0.1, -4.4, 7.0), (4.8, -4.4, 6.6), (-4.4, -1.0, 6.1), (-0.6, -1.0, 5.7), (4.8, -2.4, 5.6), (-3.6, 2.3, 5.2), (1.4, 1.9, 4.6)].into_iter().enumerate() {
        let i = i as f64;
        P.cube(u, h + 0.12, v, 2.5, 0.2, 1.4, frame); P.cube(u, h, v, 2.2, 0.16, 1.1, if i == 4.0 { tone(light, 0.35) } else { light }); // one of them is failing
        P.cube(u - 1.0, h + 0.3, v, 0.12, 1.6, 0.12, wire); P.cube(u + 1.0, h + 0.3, v, 0.12, 1.6, 0.12, wire); P.cube(u, h + 1.9, v, 2.6, 0.2, 0.3, frame);
        P.cube(u, 0.0, v, 1.9, GROUND + 0.15, 1.1, tone(top, if i == 4.0 { 0.7 } else { 0.95 }));
    }
    // What people left: a chair, boxes, a column with a socket, a puddle in the carpet.
    let C = P.at_t(1.6, 0.0, 3.6, 0.7); C.cube(0.0, 0.7, 0.0, 0.9, 0.16, 0.9, chair); C.cube(0.0, 0.8, -0.4, 0.9, 1.0, 0.14, chair); for (a, b) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] { C.cube(a * 0.36, 0.0, b * 0.36, 0.14, 0.7, 0.14, skirt); }
    P.cube_t(5.4, 0.0, 3.6, 1.3, 1.1, 1.1, paint(0xb58a54), 0.2); P.cube_t(5.3, 1.1, 3.6, 0.9, 0.8, 0.8, paint(0xc79a62), -0.3); P.cube_t(4.3, 0.0, 4.2, 0.8, 0.7, 0.8, paint(0xa87c48), 0.6);
    P.cube(-2.6, 0.0, 5.3, 0.9, 3.4, 0.9, wall); P.cube(-2.6, 0.0, 5.3, 1.06, 0.36, 1.06, skirt); P.cube(-2.6, 3.4, 5.3, 1.1, 0.24, 1.1, top); P.drum(3.9, 0.0, 0.6, 1.5, GROUND + 0.17, 1.5, tone(carpet, 0.6)); lamp(P, -5.3, 6.1, light, 2.8);
}

pub fn hypernet(P: Pen, k: &Base) {
    let wall = paint(0x7f94c8); let frame = paint(0xdfe9ff); let glass = glow(0x6fa4f2, 0.5); let glass_light = glow(0xa8cbff, 0.55); let platform = paint(0x7685b4); let edge = glow(0xffd98f, 0.8); let bed = paint(0x232b4d); let steel = paint(0xaebbe0); let gate = glow(0x7fc4ff, 0.95); let deep = glow(0x3a3fa8, 0.7); let heart = glow(0xb79bff, 0.85); let core = glow(0xeaf6ff, 0.95); let train = paint(0xedf1ff); let window = glow(0x8fe0ff, 0.75); let stripe = glow(0x8fb8ff, 0.95); let board = paint(0x141a36); let tile = paint(0x50639a);
    paving(P, -7.2, 1.2, 6.0, 2.0, 2.4, tile);
    // The hall stands at the back: a barrel of glass between white ribs.
    let H = P.at(-0.2, 0.0, -5.4); shade(P, -0.2, -5.4, 13.8, 4.0, k.ground);
    H.cube(0.0, 0.0, 0.0, 14.4, 0.6, 4.2, tone(wall, 0.7)); H.cube(0.0, 0.6, 0.0, 14.0, 3.0, 3.8, glass); H.cube(0.0, 3.5, 0.0, 14.3, 0.3, 4.1, frame);
    H.cube(0.0, 3.8, 0.0, 14.0, 0.9, 3.5, glass_light); H.gable(0.0, 4.7, 0.0, 14.0, 1.8, 3.3, glass); H.cube(0.0, 4.62, 0.0, 14.1, 0.18, 3.62, frame);
    for i in upto(0.0, 7.0 + 1.0) { let u = -7.0 + i * 2.0; H.cube(u, 0.6, 0.0, 0.32, 3.0, 4.1, frame); H.cube(u, 3.7, 0.0, 0.3, 1.0, 3.8, frame); H.gable(u, 4.7, 0.0, 0.3, 1.96, 3.6, frame); }
    H.cube(0.0, 6.4, 0.0, 14.3, 0.24, 0.5, frame); H.cube(0.0, 2.6, 2.02, 13.6, 0.24, 0.16, stripe);
    // Its platform, one track, and a white train that waits there; it is part of the station.
    P.cube(-0.2, 0.0, -2.75, 14.6, 0.75, 1.3, platform); P.cube(-0.2, 0.68, -2.16, 14.7, 0.14, 0.2, edge); P.cube(-0.2, 0.0, -1.05, 14.82, GROUND + 0.07, 2.0, bed);
    for t in [-0.5, 0.5] { P.cube(-0.2, 0.0, -1.15 + t, 14.62, GROUND + 0.28, 0.16, steel); } for i in upto(0.0, 10.0) { P.cube(-6.7 + i * 1.45, 0.0, -1.15, 0.34, GROUND + 0.16, 1.5, tone(steel, 0.5)); }
    let car = |T: Pen, n: f64| { T.cube(0.0, 0.0, 0.0, 1.2, 0.4, n, bed); T.cube(0.0, 0.4, 0.0, 1.42, 1.35, n, train); T.cube(0.0, 1.75, 0.0, 1.1, 0.22, n - 0.2, frame); T.cube(0.0, 0.98, 0.0, 1.5, 0.46, n - 0.5, window); T.cube(0.0, 0.56, 0.0, 1.48, 0.14, n + 0.04, stripe); };
    for i in upto(0.0, 2.0) { car(P.at_t(-5.5 + i * 3.3, 0.36, -1.15, Q), 3.1); }
    P.cube(-7.16, 0.75, -1.15, 0.24, 0.9, 1.1, core); P.cube(-0.56, 0.75, -1.15, 0.14, 0.5, 1.0, core);
    // The portal looks at the crew: rings of light, one inside the other, in a white frame on steps.
    let G = P.at_t(0.3, 0.0, 1.9, FRONT); let at = 4.15;
    G.cube(0.0, 0.0, 0.0, 8.6, 0.5, 2.6, wall); G.cube(0.0, 0.0, 0.0, 7.6, 0.9, 2.1, frame);
    for (w, thick, m) in [(7.4, 1.1, frame), (6.5, 1.24, gate), (5.9, 1.36, deep), (4.7, 1.48, heart), (4.1, 1.6, deep), (2.5, 1.72, core)] { octagon(G, 0.0, at, 0.0, w, thick, m); }
    for t in [-1.0, 1.0] { G.cube(t * 3.85, 0.5, 0.0, 0.9, 4.6, 1.3, wall); G.cube(t * 3.85, 5.1, 0.0, 1.2, 0.4, 1.6, frame); G.cube(t * 3.85, 5.5, 0.0, 0.5, 0.9, 0.5, gate); G.cube(t * 3.85, 1.6, 0.68, 0.3, 2.8, 0.14, stripe); }
    G.cube(0.0, at + 3.8, 0.0, 2.2, 0.5, 1.3, frame); G.cone(0.0, at + 4.3, 0.0, 0.9, 1.2, 0.9, gate); // the crown over it
    // The nose of the arriving train, on a track that ends before the crew.
    G.cube(0.0, 0.0, 2.6, 2.6, GROUND + 0.1, 5.0, bed); for t in [-0.5, 0.5] { G.cube(t, 0.0, 2.6, 0.16, GROUND + 0.3, 4.8, steel); } for i in upto(0.0, 3.0) { G.cube(0.0, 0.0, 1.6 + i * 1.5, 1.7, GROUND + 0.2, 0.34, tone(steel, 0.5)); }
    let T = G.at(0.0, 0.9, 2.05); car(T, 2.7); T.gable(0.0, 0.44, 1.35, 1.38, 1.24, 1.5, train); T.cube(0.0, 0.7, 1.7, 1.0, 0.22, 0.4, core); G.cube(0.0, 0.36, 2.2, 0.9, 0.56, 2.6, tone(steel, 0.6));
    // The departures board, a signal and the mast that carries the network.
    let B = P.at_t(-5.4, 0.0, 4.2, FRONT / 2.0); for t in [-1.0, 1.0] { B.cube(t * 1.4, 0.0, 0.0, 0.24, 3.6, 0.24, IRON); } B.cube(0.0, 1.9, 0.0, 3.6, 1.9, 0.3, frame); B.cube(0.0, 2.02, 0.1, 3.3, 1.66, 0.24, board); for i in upto(0.0, 3.0) { B.cube(-0.5, 2.26 + i * 0.5, 0.19, 1.9, 0.18, 0.12, if i != 0.0 { CYAN } else { edge }); B.cube(1.15, 2.26 + i * 0.5, 0.19, 0.5, 0.18, 0.12, GREEN); }
    P.cube(6.9, 0.0, 1.5, 0.26, 3.6, 0.26, IRON); P.cube(6.9, 2.5, 1.5, 0.7, 1.4, 0.5, board); P.cube(6.9, 3.4, 1.76, 0.36, 0.34, 0.12, RED); P.cube(6.9, 2.7, 1.76, 0.36, 0.34, 0.12, GREEN);
    P.cube(6.7, 0.0, -6.9, 1.3, 1.2, 1.3, wall); for i in upto(0.0, 4.0) { P.cube(6.7, 1.2 + i * 2.5, -6.9, 0.7 - i * 0.12, 2.5, 0.7 - i * 0.12, if i % 2.0 != 0.0 { frame } else { steel }); } P.spike(6.7, 11.8, -6.9, 1.5, 0.7, frame); P.cube(6.7, 11.8, -6.9, 0.2, 1.2, 0.2, frame); P.cube(6.7, 13.0, -6.9, 0.5, 0.42, 0.5, CYAN); P.drum(6.7, 8.2, -6.9, 1.8, 0.22, 1.8, gate); P.drum(6.7, 5.7, -6.9, 2.2, 0.22, 2.2, gate);
    lamp(P, -3.2, 6.6, glow(0xbcd4ff, 1.0), 3.0); lamp(P, 6.4, 3.4, glow(0xbcd4ff, 1.0), 3.0); bench(P, -6.8, 1.6, Q); planter(P, -6.9, 6.2, 1.0, 1.8, LEAF, None); fir(P, 3.9, -0.4, 2.4, LEAF_DARK, 0.0);
}

pub fn landmark(id: &str, P: Pen, k: &Base) {
    match id {
        "nexus" => nexus(P, k), "mall" => mall(P, k), "engineering" => engineering(P, k), "archive" => archive(P, k), "observatory" => observatory(P, k), "industrial" => industrial(P, k),
        "residential" => residential(P, k), "botanical" => botanical(P, k), "midnight" => midnight(P, k), "dreamscape" => dreamscape(P, k), "backrooms" => backrooms(P, k), "hypernet" => hypernet(P, k),
        _ => {}
    }
}
