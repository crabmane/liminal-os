//! Rides you can watch (src/core/city/rides.mjs). Each is a short stretch of pure geometry: where the
//! rider is at each moment between leaving and arriving. A ride changes the place and nothing else.
//! With motion reduced, or on the 2D map, a ride is a cut.
use crate::{districts::CHUNK, interior::{Piece, Room}};
use std::f64::consts::{FRAC_PI_2, PI};

fn ease(t: f64) -> f64 { let s = t.clamp(0.0, 1.0); s * s * (3.0 - 2.0 * s) }
fn lerp(a: f64, b: f64, t: f64) -> f64 { a + (b - a) * t }
/// Which platform is around the rider of a train: the first one's space while it leaves and in the
/// tunnel, the second's when it arrives.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leg { Leave, Tunnel, Arrive }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rider { pub x: f64, pub z: f64, pub y: f64, pub yaw: f64, pub pitch: f64, pub leg: Option<Leg> }
#[derive(Clone, Copy, Debug, PartialEq)]
enum Way { Bus { lane: f64, from: f64, to: f64 }, Monorail { from: f64, to: f64, z: f64, y: f64 }, Lift { x: f64, z: f64, up: bool, yaw: f64 }, Train { mid: f64 } }
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ride { pub kind: &'static str, pub seconds: f64, /** For a train, the stops. */ pub metres: f64, way: Way }

/// A bus along its street, in the middle of the roadway beside its stops (the first eight metres of a block).
pub fn bus_ride(from: (f64, f64), to: (f64, f64)) -> Ride {
    let far = (to.1 - from.1).abs();
    Ride { kind: "bus", seconds: (far / 20.0).clamp(3.0, 9.0), metres: far, way: Way::Bus { lane: (from.0 / CHUNK as f64).floor() * CHUNK as f64 + 4.0, from: from.1, to: to.1 } }
}
/// A monorail car on its beam, between two stops of the line; z is the beam and y the height of its floor.
pub fn monorail_ride(from: f64, to: f64, z: f64, y: f64) -> Ride { let far = (to - from).abs(); Ride { kind: "monorail", seconds: (far / 32.0).clamp(4.0, 10.0), metres: far, way: Way::Monorail { from, to, z, y } } }
/// A lift on the face of a building, between the street at its door and its roof. `out` is the unit
/// direction away from the building.
pub fn lift_ride(door: (f64, f64), out: (f64, f64), height: f64, up: bool) -> Ride {
    Ride { kind: "lift", seconds: (height / 10.0).clamp(2.0, 6.0), metres: height, way: Way::Lift { x: door.0 + out.0 * 1.5, z: door.1 + out.1 * 1.5, up, yaw: out.0.atan2(-out.1) } }
}
/// Metres of tunnel shown on each side of a platform.
pub const TUNNEL: f64 = 70.0;
/// The west track of a platform (spaces.rs stands a carriage on it).
pub const TRACK_X: f64 = 2.0;
/// A train between two platforms, told in platform coordinates, since they share one plan: it pulls out
/// of the first, runs through the tunnel and pulls into the second. The rider looks down the track.
pub fn train_ride(depth: f64, stops: f64) -> Ride { Ride { kind: "train", seconds: (3.5 + stops * 0.6).clamp(4.0, 9.0), metres: stops, way: Way::Train { mid: depth / 2.0 } } }
impl Ride {
    pub fn at(&self, t: f64) -> Rider {
        let (s, p) = (ease(t / self.seconds), (t / self.seconds).clamp(0.0, 1.0));
        match self.way {
            Way::Bus { lane, from, to } => Rider { x: lane, z: lerp(from, to, s), y: 1.1, yaw: if to >= from { PI } else { 0.0 }, pitch: 0.0, leg: None },
            Way::Monorail { from, to, z, y } => Rider { x: lerp(from, to, s), z, y, yaw: if to >= from { FRAC_PI_2 } else { -FRAC_PI_2 }, pitch: -0.08, leg: None },
            Way::Lift { x, z, up, yaw } => Rider { x, z, y: if up { s } else { 1.0 - s } * self.metres, yaw, pitch: if up { -0.15 } else { -0.35 }, leg: None },
            Way::Train { mid } => {
                let (leg, z) = if p < 0.4 { let s = p / 0.4; (Leg::Leave, mid + s * s * TUNNEL) } else if p < 0.6 { (Leg::Tunnel, mid + TUNNEL + (p - 0.4) / 0.2 * TUNNEL) } else { let s = (p - 0.6) / 0.4; (Leg::Arrive, mid - (1.0 - s) * (1.0 - s) * TUNNEL) };
                Rider { x: TRACK_X, z, y: 0.3, yaw: PI, pitch: 0.0, leg: Some(leg) }
            }
        }
    }
}
/// A platform as a rider sees it from the train: without the carriage on the rider's track, because that
/// carriage is the train the rider is in.
pub fn riders_platform(plan: &Room) -> Room { let mut r = plan.clone(); r.parts.retain(|p: &Piece| !(p.part == "train_carriage" && p.x < plan.w / 2.0)); r }
fn every_eight(z: f64, reach: f64) -> impl Iterator<Item = f64> { let first = ((z - reach) / 8.0).ceil(); (0..).map(move |i| (first + f64::from(i)) * 8.0).take_while(move |at| *at <= z + reach) }
/// The tunnel's lamps near a rider at z, fixed to the tunnel, so they pass by. The platform has its own light.
pub fn tunnel_lamps((w, d): (f64, f64), z: f64, reach: f64) -> Vec<[f64; 3]> { every_eight(z, reach).filter(|at| !(*at > -2.0 && *at < d + 2.0)).flat_map(|at| [[0.3, 3.3, at], [w - 0.3, 3.3, at]]).collect() }
/// The tunnel itself near a rider at z, as boxes that stand on the centre of their base: x, y, z, the
/// three sizes and a tone (0 shell, 1 rib, 2 rail, 3 sleeper). Never over the platform, which is its own room.
pub fn tunnel_parts((w, d, h): (f64, f64, f64), z: f64, reach: f64) -> Vec<[f64; 7]> {
    let mut out = Vec::new();
    for at in every_eight(z, reach).filter(|at| *at <= -4.0 || *at >= d + 4.0) {
        out.extend([[w / 2.0, -0.06, at, w, 0.06, 8.0, 0.0], [w / 2.0, h, at, w, 0.06, 8.0, 0.0], [-0.05, 0.0, at, 0.1, h, 8.0, 0.0], [w + 0.05, 0.0, at, 0.1, h, 8.0, 0.0],
            [0.15, 0.0, at, 0.3, h, 0.5, 1.0], [w - 0.15, 0.0, at, 0.3, h, 0.5, 1.0], [w / 2.0, h - 0.3, at, w, 0.3, 0.5, 1.0],
            [TRACK_X - 0.72, 0.08, at, 0.1, 0.1, 8.0, 2.0], [TRACK_X + 0.72, 0.08, at, 0.1, 0.1, 8.0, 2.0]]);
        out.extend([-3.0, -1.0, 1.0, 3.0].map(|dz| [TRACK_X, 0.0, at + dz, 2.4, 0.08, 0.3, 3.0]));
    }
    out
}
