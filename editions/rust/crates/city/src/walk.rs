//! Walking, without a window (src/ui/city/walk.mjs): where the walker goes for a set of pressed controls.
//! `solid` answers whether a circle of a radius at a place touches anything.
use crate::data::hypot;
use std::f64::consts::{FRAC_1_SQRT_2, PI};

pub const MODES: [(&str, &str); 5] = [("first", "First person"), ("third", "Third person"), ("iso", "Isometric"), ("top", "Top-down"), ("free", "Free camera")];
/// Metres a second, and radians for the turn.
pub const WALK: f64 = 4.5;
pub const SPRINT: f64 = 9.0;
pub const TURN: f64 = 2.2;
pub const FLY: f64 = 24.0;
pub const RADIUS: f64 = 0.45;
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Input { pub forward: bool, pub back: bool, pub left: bool, pub right: bool, pub turn_left: bool, pub turn_right: bool, pub sprint: bool, pub rise: bool, pub sink: bool }
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Walker { pub x: f64, pub z: f64, pub yaw: f64 }
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Flyer { pub x: f64, pub y: f64, pub z: f64, pub yaw: f64 }

/// One control against another: 1, 0 or -1.
fn axis(more: bool, less: bool) -> f64 { f64::from(u8::from(more)) - f64::from(u8::from(less)) }
/// Yaw 0 faces north (-z); a positive turn is clockwise seen from above.
pub fn forward_of(yaw: f64) -> (f64, f64) { (yaw.sin(), -yaw.cos()) }
/// One step for the walker. Returns the metres moved.
pub fn step_walker(p: &mut Walker, i: Input, dt: f64, mode: &str, solid: impl Fn(f64, f64, f64) -> bool) -> f64 {
    let (dx, dz) = if mode == "top" || mode == "iso" {
        // Screen-relative: up the screen is north in the top view, north-west in the isometric one.
        let (ax, ay) = (axis(i.right, i.left || i.turn_left) + axis(i.turn_right, false), axis(i.forward, i.back));
        let (dx, dz) = if mode == "top" { (ax, -ay) } else { ((ax - ay) * FRAC_1_SQRT_2, (-ax - ay) * FRAC_1_SQRT_2) };
        if dx != 0.0 || dz != 0.0 { p.yaw = dx.atan2(-dz); }
        (dx, dz)
    } else {
        p.yaw += axis(i.turn_right, i.turn_left) * TURN * dt;
        let ((fx, fz), f, s) = (forward_of(p.yaw), axis(i.forward, i.back), axis(i.right, i.left));
        (fx * f - fz * s, fz * f + fx * s)
    };
    let len = hypot(&[dx, dz]);
    if len == 0.0 { return 0.0; }
    let speed = if i.sprint { SPRINT } else { WALK };
    let (sx, sz, x0, z0) = (dx / len * speed * dt, dz / len * speed * dt, p.x, p.z);
    // Each axis is tried on its own, so the walker slides along a wall instead of sticking to it.
    if !solid(p.x + sx, p.z, RADIUS) { p.x += sx; }
    if !solid(p.x, p.z + sz, RADIUS) { p.z += sz; }
    hypot(&[p.x - x0, p.z - z0])
}
/// The free camera flies; it has no body and passes through walls.
pub fn step_free(c: &mut Flyer, i: Input, dt: f64) {
    c.yaw += axis(i.turn_right, i.turn_left) * TURN * dt;
    let ((fx, fz), f, s) = (forward_of(c.yaw), axis(i.forward, i.back), axis(i.right, i.left));
    let v = FLY * if i.sprint { 3.0 } else { 1.0 } * dt;
    c.x += (fx * f - fz * s) * v; c.z += (fz * f + fx * s) * v;
    c.y = (c.y + axis(i.rise, i.sink) * v).clamp(2.0, 600.0);
}
/// Open ground near a point: the point itself, or the nearest free spot around it.
pub fn settle(x: f64, z: f64, solid: impl Fn(f64, f64, f64) -> bool) -> (f64, f64) {
    if !solid(x, z, RADIUS) { return (x, z); }
    for r in 1..=40 { for a in 0..16 {
        let turn = f64::from(a) / 16.0 * PI * 2.0;
        let (px, pz) = (x + turn.cos() * f64::from(r), z + turn.sin() * f64::from(r));
        if !solid(px, pz, RADIUS) { return (px, pz); }
    } }
    (x, z)
}
